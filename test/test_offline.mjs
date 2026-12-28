// Testy režimu bez signálu (ostrá datová vrstva proti falešnému Supabase): náhrady z kopií, čekající zápisy
// vidět hned v seznamech, fotky bez signálu ve frontě a jejich odeslání, úklid starých kopií.
const uloziste = new Map();
globalThis.localStorage = {
  getItem: (k) => (uloziste.has(k) ? uloziste.get(k) : null),
  setItem: (k, v) => uloziste.set(k, String(v)),
  removeItem: (k) => uloziste.delete(k),
  key: (i) => [...uloziste.keys()][i] ?? null,
  get length() { return uloziste.size; },
};

const JA = '00000000-0000-4000-8000-000000000007';
localStorage.setItem('mycka.relace', JSON.stringify({ access_token: 't', refresh_token: 'r', expires_at: Math.floor(Date.now() / 1000) + 36000, user: { id: JA, email: 'ja@test' } }));

// Falešný server: tabulky v paměti, filtry se ignorují (testy hlídají práci s kopiemi, ne PostgREST).
let signal = true;
let zaseknuto = false;   // signál ukazuje, ale nic neprojde
let zpozdeni = 0;        // za kolik ms server odpoví (obsah je z chvíle dotazu)
const tabulky = {
  osoba: [{ id: JA, jmeno: 'Já', email: 'ja@test', role: 'zamestnanec', aktivni: true, heslo_zmeneno: true, opravneni: 'zelena', upozorneni: ['firma', 'klub'] }],
  smena: [{ id: 's1', osoba_id: JA, den: '2026-11-30', zacatek: '08:00:00', konec: '16:00:00' },
    { id: 's2', osoba_id: JA, den: '2026-12-08', zacatek: '08:00:00', konec: '16:00:00' }],
  zaznam: [{ id: 'z1', plan_id: 'prasek', mista: ['box1'], datum: '2026-09-17', zapsano: '2026-09-17T12:00:00Z', fotky: [] }],
  plan_posledni: [{ plan_id: 'prasek', misto_id: 'box1', datum: '2026-09-17', mth: null, provedl: null, zaznam_id: 'z1' }],
  ukol: [{ id: 'u1', nazev: 'Stará závada', stav: 'otevreno', urgentni: false, zalozeno: '2026-11-01T10:00:00Z', mista: [] }],
  dochazka: [],
  rutina_zapis: [],
  upozorneni: [{ id: 'up1', druh: 'firma', nazev: 'Nový firemní účet: Test s.r.o.', popis: 'Kontakt: Petr', vytvoreno: '2026-11-30T20:00:00Z' }],
};
const prijato = [];
globalThis.fetch = async (adresa, moznosti = {}) => {
  if (!signal) throw new TypeError('Failed to fetch');
  if (zaseknuto) return new Promise(() => {});
  const u = new URL(adresa);
  const metoda = moznosti.method || 'GET';
  const za = zpozdeni;
  prijato.push(`${metoda} ${u.pathname}`);
  const odpoved = (telo, status = 200) => new Response(JSON.stringify(telo), { status, headers: { 'Content-Type': 'application/json' } });
  if (u.pathname.startsWith('/storage/v1/object/fotky/')) return odpoved({ Key: u.pathname });
  const m = u.pathname.match(/^\/rest\/v1\/(?:rpc\/)?(\w+)/);
  if (!m) return odpoved({ message: 'neznámé' }, 404);
  if (u.pathname.includes('/rpc/')) return odpoved(m[1] === 'dochazka_akce' ? { id: 'd-server', osoba_id: JA } : null);
  if (metoda === 'GET') {
    // výčet sloupců (select=id,jmeno) se dodrží, ať test pozná zapomenutý sloupec; jiné tvary vrátí celé řádky
    const sel = u.searchParams.get('select');
    const radky = structuredClone(tabulky[m[1]] || []);
    if (za) await new Promise((hotovo) => setTimeout(hotovo, za));
    return odpoved(sel && /^[\w,]+$/.test(sel) ? radky.map((r) => Object.fromEntries(sel.split(',').filter((k) => k in r).map((k) => [k, r[k]]))) : radky);
  }
  if (metoda === 'POST') {
    const radky = [].concat(JSON.parse(moznosti.body));
    tabulky[m[1]] = [...(tabulky[m[1]] || []), ...radky];
    return odpoved(radky);
  }
  return odpoved([]);
};

const { vytvorData } = await import('../js/data.js');
const d = vytvorData({ supabaseUrl: 'https://test.supabase.co', supabaseKlic: 'anon' });

let chyb = 0;
let ok = 0;
const over = (popis, je, ma) => {
  const a = JSON.stringify(je);
  const b = JSON.stringify(ma);
  if (a === b) { ok += 1; return; }
  chyb += 1;
  console.log(`✗ ${popis}\n   je:     ${a}\n   má být: ${b}`);
};

await d.obnovit();
over('přihlášený člověk', d.ja?.id, JA);
over('po obnovení appka ví, co mu má chodit (přepínače upozornění se nevypnou)', d.ja?.upozorneni, ['firma', 'klub']);

// 1) Se signálem se uloží široké kopie.
await d.smeny('2026-11-16', '2026-12-31');
await d.zaznamy({ limit: 120 });
await d.posledni();
await d.ukoly();
await d.dochazka({ osoba_id: JA, od: '2026-10-01' });

// 2) Bez signálu: jiný rozsah směn se vezme z širší kopie a vyfiltruje.
signal = false;
const smeny = await d.smeny('2026-11-30', '2026-12-06');
over('směny jiného týdne z širší kopie', smeny.map((s) => s.id), ['s1']);
over('bez signálu se to pozná', d.offline, true);
over('dnešní rutina bez kopie = zatím nic', await d.rutina('2026-11-30'), []);
let chyba = null;
try { await d.kontakty(); } catch (e) { chyba = e.name; }
over('kontakty bez jediné kopie → chyba sítě (obrazovka řekne, že nic uloženého není)', chyba, 'ChybaSite');

// 3) Zápis bez signálu je hned vidět v knize, v posledním úkonu (K řešení) i v rutině.
const [z] = await d.ulozZaznam({ plan_id: 'prasek', mista: ['box1', 'box2'], datum: '2026-11-29', nazev: null });
over('úkon čeká ve frontě', z.vFronte, true);
const kniha = await d.zaznamy({ limit: 120 });
over('úkon je hned v knize nahoře', [kniha[0].id === z.id, kniha[0].provedl === JA, kniha.length], [true, true, 2]);
const posl = await d.posledni();
over('K řešení počítá s novým úkonem', posl.filter((p) => p.plan_id === 'prasek').map((p) => [p.misto_id, p.datum]).sort(),
  [['box1', '2026-11-29'], ['box2', '2026-11-29']]);
await d.ulozRutinu({ den: '2026-11-30', polozka_id: 'tlak', misto_id: 'box1', vysledek: 'ok', poznamka: null, ukol_id: null, odklik: '2026-11-30T07:00:00Z' });
over('odškrtnutá rutina je vidět i po návratu na obrazovku', (await d.rutina('2026-11-30')).map((r) => [r.polozka_id, r.misto_id, r.vFronte]),
  [['tlak', 'box1', true]]);
await d.smazRutinu({ den: '2026-11-30', polozka_id: 'tlak', misto_id: 'box1' });
over('zrušené odškrtnutí zmizí', await d.rutina('2026-11-30'), []);

// 4) Závada bez signálu a její vyřešení.
const [u] = await d.ulozUkol({ nazev: 'Box 2 teče', druh: 'zavada', mista: ['box2'], urgentni: true, popis: null, fotky: [] });
over('nová závada je hned v seznamu (urgentní nahoře)', (await d.ukoly()).map((x) => x.nazev), ['Box 2 teče', 'Stará závada']);
await d.zmenUkol(u.id, { stav: 'hotovo' });
over('vyřešená zmizí z otevřených', (await d.ukoly()).map((x) => x.nazev), ['Stará závada']);

// 5) Docházka bez signálu.
await d.dochazkaAkce('prichod');
let useky = await d.dochazka({ osoba_id: JA, od: '2026-10-01' });
over('příchod bez signálu = běžící úsek', [useky.length, useky[0].odchod, useky[0].vFronte], [1, null, true]);
await d.dochazkaAkce('odchod');
useky = await d.dochazka({ osoba_id: JA, od: '2026-10-01' });
over('odchod bez signálu úsek uzavře', [useky.length, Boolean(useky[0].odchod)], [1, true]);

// 6) Fotka bez signálu: cesta hned, náhled z telefonu, nahraje se při synchronizaci.
const [cesta] = await d.nahrajFotky([new Blob(['jpeg'], { type: 'image/jpeg' })], 'servis');
over('fotka dostane cestu i bez signálu', /^servis\/\d{4}-\d{2}-\d{2}-[0-9a-f-]{36}\.jpg$/.test(cesta), true);
over('náhled fotky z telefonu', (await d.urlFotky(cesta)).startsWith('blob:'), true);
const cekaPred = d.fronta.pocet();
over('ve frontě čeká 7 zápisů a 1 fotka', cekaPred, 8);

// 7) Signál je zpět: fotky jdou první, pak zápisy; fronta je prázdná a nic se neztratilo.
signal = true;
prijato.length = 0;
await d.fronta.odesli();
over('fronta je prázdná', d.fronta.pocet(), 0);
over('nejdřív fotka, pak zápisy', prijato[0], `POST /storage/v1/object/fotky/${cesta}`);
over('úkon dorazil na server', tabulky.zaznam.some((x) => x.id === z.id), true);
over('bez chyb', d.fronta.chyby(), []);

// 8) Úklid: z jedné rodiny se drží nejvýš 8 kopií.
for (let i = 1; i <= 10; i++) await d.rutina(`2026-12-${String(i).padStart(2, '0')}`);
const kopie = [...uloziste.keys()].filter((k) => k.startsWith('mycka.cache.rutina.'));
over('nejvýš 8 kopií rutiny, nejstarší pryč', [kopie.length, kopie.includes('mycka.cache.rutina.2026-12-01'), kopie.includes('mycka.cache.rutina.2026-12-10')],
  [8, false, true]);

// 8b) Zápisník bez signálu: nový zápis i odškrtnutí jsou vidět hned; kopie je jen moje (cizí z telefonu se nepoužije).
{
  tabulky.zapisnik = [{ id: 'zp1', osoba_id: JA, text: 'Koupit žárovky', ukol: true, viditelnost: 'ja', komu: [], hotovo: null,
    pripomenout: null, vytvoreno: '2026-12-03T08:00:00Z', upraveno: '2026-12-03T08:00:00Z' }];
  localStorage.setItem('mycka.cache.zapisnik.00000000-0000-4000-8000-000000000099', JSON.stringify([{ id: 'cizi', text: 'Cizí tajná poznámka' }]));
  signal = true;
  await d.zapisnik();
  signal = false;
  const r = await d.ulozZapisnik({ text: 'Zavolat Kärcher', ukol: true, viditelnost: 'vsichni', pripomenout: '2026-12-04T07:00:00.000Z' });
  await d.zapisnikHotovo('zp1', true);
  const z = await d.zapisnik();
  over('zápis bez signálu čeká ve frontě', r, { vFronte: true });
  over('nový zápis je hned vidět, žádný cizí', z.map((x) => [x.text, x.viditelnost, !!x.vFronte]).sort(),
    [['Koupit žárovky', 'ja', true], ['Zavolat Kärcher', 'vsichni', true]]);
  over('odškrtnutí bez signálu je hned vidět', !!z.find((x) => x.id === 'zp1')?.hotovo, true);
  uloziste.delete(`mycka.cache.zapisnik.${JA}`);
  over('bez vlastní kopie prázdno (cizí kopie z telefonu se nevezme)', (await d.zapisnik()).filter((x) => !x.vFronte).map((x) => x.text), []);
  signal = true;
  prijato.length = 0;
  await d.fronta.odesli();
  over('po signálu: zápis do tabulky a odškrtnutí přes funkci', prijato, ['POST /rest/v1/zapisnik', 'POST /rest/v1/rpc/zapisnik_hotovo']);
  over('fronta zápisníku prázdná', d.fronta.pocet(), 0);
}

// 8b2) Připomínka při příchodu bez signálu (Michal 7. 12.): „vyskočilo“ je v telefonu hned, na server odejde po signálu.
{
  tabulky.zapisnik = [{ id: 'zp9', osoba_id: 'kolega', text: 'Zkontrolovat sůl', ukol: true, viditelnost: 'vsichni', komu: [], hotovo: null,
    pripomenout: null, pri_prichodu: true, prichod_videli: [], vytvoreno: '2026-12-07T08:00:00Z', upraveno: '2026-12-07T08:00:00Z' }];
  signal = true;
  await d.zapisnik();
  signal = false;
  const r = await d.zapisnikPrichodVideno(['zp9', 'zp9']);
  over('„vyskočilo“ bez signálu čeká ve frontě', r, { vFronte: true });
  over('v telefonu hned vyskočilo mně', (await d.zapisnik()).find((x) => x.id === 'zp9')?.prichod_videli, [JA]);
  const nova = await d.ulozZapisnik({ text: 'Vzít klíče\nod kompresoru', viditelnost: 'ja', pri_prichodu: true });
  over('nový zápis s připomínkou při příchodu je hned vidět', (await d.zapisnik()).filter((x) => x.pri_prichodu).map((x) => [x.text, x.prichod_videli]).sort(),
    [['Vzít klíče\nod kompresoru', []], ['Zkontrolovat sůl', [JA]]]);
  over('nový zápis čeká ve frontě', nova, { vFronte: true });
  signal = true;
  prijato.length = 0;
  await d.fronta.odesli();
  over('po signálu: „vyskočilo“ přes funkci, nový zápis do tabulky', prijato, ['POST /rest/v1/rpc/zapisnik_prichod_videno', 'POST /rest/v1/zapisnik']);
  over('zápis nese připomínku při příchodu', tabulky.zapisnik.find((x) => x.text === 'Vzít klíče\nod kompresoru')?.pri_prichodu, true);
  over('fronta prázdná', d.fronta.pocet(), 0);
}

// 8b3) Připomínka při odchodu bez signálu (Michal 10. 12.): stejně jako při příchodu, vlastní „vyskočilo“ (db/040).
{
  tabulky.zapisnik = [{ id: 'zo9', osoba_id: 'kolega', text: 'Zavřít okno v technické místnosti', ukol: true, viditelnost: 'vsichni', komu: [],
    hotovo: null, pripomenout: null, pri_prichodu: false, prichod_videli: [], pri_odchodu: true, odchod_videli: [],
    vytvoreno: '2026-12-10T08:00:00Z', upraveno: '2026-12-10T08:00:00Z' }];
  signal = true;
  await d.zapisnik();
  signal = false;
  const r = await d.zapisnikOdchodVideno(['zo9', 'zo9']);
  over('při odchodu: „vyskočilo“ bez signálu čeká ve frontě', r, { vFronte: true });
  const ted = (await d.zapisnik()).find((x) => x.id === 'zo9');
  over('při odchodu: v telefonu hned vyskočilo mně, příchod nedotčený', [ted?.odchod_videli, ted?.prichod_videli], [[JA], []]);
  const nova = await d.ulozZapisnik({ text: 'Zhasnout v kotelně', viditelnost: 'ja', pri_odchodu: true });
  over('při odchodu: nový zápis je hned vidět', (await d.zapisnik()).filter((x) => x.pri_odchodu).map((x) => [x.text, x.odchod_videli]).sort(),
    [['Zavřít okno v technické místnosti', [JA]], ['Zhasnout v kotelně', []]]);
  over('při odchodu: nový zápis čeká ve frontě', nova, { vFronte: true });
  signal = true;
  prijato.length = 0;
  await d.fronta.odesli();
  over('při odchodu: po signálu „vyskočilo“ přes funkci, nový zápis do tabulky', prijato, ['POST /rest/v1/rpc/zapisnik_odchod_videno', 'POST /rest/v1/zapisnik']);
  const ulozeny = tabulky.zapisnik.find((x) => x.text === 'Zhasnout v kotelně');
  over('při odchodu: zápis nese připomínku při odchodu, ne při příchodu', [ulozeny?.pri_odchodu, ulozeny?.pri_prichodu], [true, false]);
  over('při odchodu: fronta prázdná', d.fronta.pocet(), 0);
}

// 8c) Odklad úkonu bez signálu: hned se přičte k poslednímu úkonu, po signálu odejde do tabulky odklad.
{
  signal = true;
  await d.posledni();
  signal = false;
  await d.odlozitUkon({ plan_id: 'prasek', mista: ['box1'], o_dni: 14, duvod: 'Čeká se na díl' });
  const p = (await d.posledni()).find((x) => x.plan_id === 'prasek' && x.misto_id === 'box1');
  over('odklad bez signálu je hned vidět', [p.odlozeno_dni, p.odklady?.[0]?.duvod, !!p.vFronte], [14, 'Čeká se na díl', true]);
  signal = true;
  prijato.length = 0;
  await d.fronta.odesli();
  over('po signálu odklad do tabulky', prijato, ['POST /rest/v1/odklad']);
  over('fronta odkladu prázdná', d.fronta.pocet(), 0);
}

// 8d) Záloha bez signálu (db/027): hned je vidět u výplaty, po signálu odejde do tabulky vyplata_zaloha; smazání taky.
{
  tabulky.vyplata_zaloha = [{ id: 'zal1', osoba_id: JA, den: '2026-12-01', castka: 500, poznamka: null, vyplaceno: false, zapsal: JA, zapsano: '2026-12-01T10:00:00Z' }];
  signal = true;
  await d.zalohyVyplaty({ osoba_id: JA, od: '2026-11-01' });
  signal = false;
  const [nova] = await d.ulozZalohu({ osoba_id: JA, den: '2026-12-04', castka: 2000, poznamka: 'z pokladny' });
  over('záloha bez signálu čeká ve frontě', [nova.vFronte, nova.castka, nova.osoba_id, nova.poznamka], [true, 2000, JA, 'z pokladny']);
  let z = await d.zalohyVyplaty({ osoba_id: JA, od: '2026-11-15' });
  over('nová záloha je hned vidět (i v jiném rozsahu z uložené kopie)', z.map((x) => [x.den, x.castka, Boolean(x.vFronte)]),
    [['2026-12-04', 2000, true], ['2026-12-01', 500, false]]);
  await d.smazZalohu('zal1');
  z = await d.zalohyVyplaty({ osoba_id: JA, od: '2026-11-15' });
  over('smazaná záloha hned zmizí', z.map((x) => x.den), ['2026-12-04']);
  signal = true;
  prijato.length = 0;
  await d.fronta.odesli();
  over('po signálu záloha do tabulky, pak smazání', prijato, ['POST /rest/v1/vyplata_zaloha', 'DELETE /rest/v1/vyplata_zaloha']);
  over('fronta záloh prázdná', [d.fronta.pocet(), d.fronta.chyby()], [0, []]);
}

// 8c) Rutina za víc dní (Michal 11. 12.: kolik dní se položka nedělá a kdo ji vynechal): jen den, položka, místo a kdo;
// bez signálu z vlastní kopie, a když žádná není, z celých zápisů rutiny; čekající odškrtnutí je vidět hned.
{
  signal = true;
  tabulky.rutina_zapis = [{ den: '2026-12-09', polozka_id: 'kose', misto_id: 'mycka', vysledek: 'ok', poznamka: 'plné', zapsal: JA, zapsano: '2026-12-09T08:00:00Z' }];
  await d.rutinaOd('2026-11-09', '2026-12-10');
  signal = false;
  over('bez vlastní kopie z celých zápisů rutiny', (await d.rutinaOdkliky('2026-11-10', '2026-12-09')).map((r) => [r.den, r.polozka_id, r.zapsal]),
    [['2026-12-09', 'kose', JA]]);
  signal = true;
  const o = await d.rutinaOdkliky('2026-11-11', '2026-12-10');
  over('se signálem jen den, položka, místo a kdo', o, [{ den: '2026-12-09', polozka_id: 'kose', misto_id: 'mycka', zapsal: JA }]);
  signal = false;
  over('bez signálu stejná kopie', await d.rutinaOdkliky('2026-11-11', '2026-12-10'), o);
  await d.ulozRutinu({ den: '2026-12-10', polozka_id: 'spary', misto_id: 'mycka', vysledek: 'ok', poznamka: null, ukol_id: null, odklik: '2026-12-10T07:00:00Z' });
  over('čekající odškrtnutí je vidět', (await d.rutinaOdkliky('2026-11-11', '2026-12-10')).map((r) => [r.polozka_id, r.zapsal, Boolean(r.vFronte)]),
    [['kose', JA, false], ['spary', JA, true]]);
  signal = true;
  await d.fronta.odesli();
  over('fronta rutiny prázdná', [d.fronta.pocet(), d.fronta.chyby()], [0, []]);
  for (const den of ['10', '11', '12']) await d.rutinaOdkliky(`2026-11-${den}`, `2026-12-${den}`);
  const kopieOdkliku = [...uloziste.keys()].filter((k) => k.startsWith('mycka.cache.rutinaOdkliky.'));
  over('z rutiny za 30 dní se drží jen 2 kopie (velké)', kopieOdkliku.sort(),
    ['mycka.cache.rutinaOdkliky.2026-11-11.2026-12-11', 'mycka.cache.rutinaOdkliky.2026-11-12.2026-12-12']);
}

// 9) Hlášení zákazníka na serveru webu (odměna, Nebyla to závada): token v hlavičce, chyby serveru česky, bez signálu nic.
const puvodniFetch = globalThis.fetch;
const web = [];
let webOdpoved = { status: 200, telo: { ok: true, hlaseni: [{ id: 12 }] } };
globalThis.fetch = async (adresa, moznosti = {}) => {
  if (String(adresa).startsWith('https://api.myckakralupy.cz/')) {
    if (!signal) throw new TypeError('Failed to fetch');
    web.push({ adresa: String(adresa), auth: moznosti.headers?.Authorization, telo: JSON.parse(moznosti.body) });
    return new Response(JSON.stringify(webOdpoved.telo), { status: webOdpoved.status, headers: { 'Content-Type': 'application/json' } });
  }
  return puvodniFetch(adresa, moznosti);
};
const info = await d.hlaseniWebu('u1');
over('hlášení z webu: adresa, token a úkol', [web[0].adresa, web[0].auth, web[0].telo], ['https://api.myckakralupy.cz/api/servis/ukol', 'Bearer t', { ukol: 'u1' }]);
over('hlášení z webu: odpověď', info.hlaseni[0].id, 12);
webOdpoved = { status: 409, telo: { ok: false, error: 'Hlášení č. 3 už je potvrzené jako skutečná závada.' } };
let e9 = null;
try { await d.hlaseniWebu('u1', 'bez_zavady'); } catch (e) { e9 = [e.name, e.message, e.status]; }
over('Nebyla to závada u potvrzené: chyba serveru česky', e9, ['ChybaApi', 'Hlášení č. 3 už je potvrzené jako skutečná závada.', 409]);
over('Nebyla to závada: akce v těle', web[1].telo, { ukol: 'u1', akce: 'bez_zavady' });
webOdpoved = { status: 200, telo: { ok: true, saved: 1 } };
await d.hlaseniWebu('u1', 'zprava', { zprava: 'Díky, opraveno!', poslat: true });
over('zpráva zákazníkovi pro Vyřešeno: text a přepínač v těle', web[2].telo, { ukol: 'u1', akce: 'zprava', zprava: 'Díky, opraveno!', poslat: true });
signal = false;
e9 = null;
try { await d.hlaseniWebu('u1', 'bez_zavady'); } catch (e) { e9 = e.name; }
over('bez signálu Nebyla to závada nejde (úkol se nezavře)', e9, 'ChybaSite');
signal = true;
globalThis.fetch = puvodniFetch;

// Upozornění z webu: seznam z databáze, vlastní nastavení, bez signálu null (zkusí se příště).
over('upozornění z webu', (await d.upozorneni({ dni: 3 })).map((u) => u.id), ['up1']);
over('dotaz na upozornění za poslední dny', prijato.some((x) => x.startsWith('GET /rest/v1/upozorneni')), true);
over('nastavení upozornění: co si zapnu, to mám', await d.nastavUpozorneni(['firma']), ['firma']);
over('nastavení je hned u přihlášeného', d.ja.upozorneni, ['firma']);
over('nastavení jde funkcí v databázi', prijato.includes('POST /rest/v1/rpc/nastav_moje_upozorneni'), true);
signal = false;
over('upozornění bez signálu → null (zkusí se příště)', await d.upozorneni(), null);
signal = true;

// Odstávky s časem (db/028): na jak dlouho, naplánované, úprava důvodu a konce i bez signálu
{
  const { odstavkaBezi, odstavkaNaplanovana } = await import('../js/logika.js');
  const za = (min) => new Date(Date.now() + min * 60e3).toISOString();
  const box2 = await d.vypniZarizeni({ zarizeni: 'box2', duvod: 'Čerpadlo', konec: za(120) });
  over('vypnutí na 2 h odejde i s koncem', [tabulky.odstavka?.at(-1)?.zarizeni, Boolean(tabulky.odstavka?.at(-1)?.konec), box2.vFronte], ['box2', true, false]);
  await d.odstavky(); // kopie pro režim bez signálu
  signal = false;
  await d.upravOdstavku(box2.id, { duvod: 'Čekáme na díl', konec: za(240) });
  const plan = await d.vypniZarizeni({ zarizeni: 'box4', duvod: 'Servis', zacatek: za(60), konec: za(180) });
  let seznam = await d.odstavky();
  const b2 = seznam.find((o) => o.id === box2.id);
  const b4 = seznam.find((o) => o.id === plan.id);
  over('úprava bez signálu je vidět hned', [b2?.duvod, Date.parse(b2?.konec) > Date.now() + 230 * 60e3, b2?.vFronte, odstavkaBezi(b2)], ['Čekáme na díl', true, true, true]);
  over('naplánované vypnutí bez signálu je vidět hned', [odstavkaNaplanovana(b4), b4?.vFronte], [true, true]);
  await d.zapniZarizeni(plan.id);
  seznam = await d.odstavky();
  const zrusena = seznam.find((o) => o.id === plan.id);
  over('zrušení naplánované bez signálu: začátek = konec, nikde se neukáže', [odstavkaNaplanovana(zrusena), odstavkaBezi(zrusena), zrusena?.zacatek === zrusena?.konec], [false, false, true]);
  signal = true;
  prijato.length = 0;
  await d.fronta.odesli();
  over('po signálu odejde úprava, vypnutí i zrušení', [prijato.filter((x) => x === 'PATCH /rest/v1/odstavka').length, prijato.includes('POST /rest/v1/odstavka'), d.fronta.pocet()], [2, true, 0]);
}

// Oznámení v telefonu: klíč serveru webu, zapnutí s tokenem, odhlášení je v telefonu vypne
{
  const KLIC_SERVERU = 'B' + 'A'.repeat(86);
  const volani = [];
  const fetchPred = globalThis.fetch;
  globalThis.fetch = async (adresa, moznosti = {}) => {
    const u = new URL(adresa);
    if (u.host !== 'api.myckakralupy.cz') return fetchPred(adresa, moznosti);
    if (!signal) throw new TypeError('Failed to fetch');
    const telo = moznosti.body ? JSON.parse(moznosti.body) : null;
    volani.push({ metoda: moznosti.method || 'GET', cesta: u.pathname, auth: moznosti.headers?.Authorization || null, telo });
    if (!moznosti.method) return new Response(JSON.stringify({ ok: true, klic: KLIC_SERVERU }), { status: 200 });
    if (telo.akce === 'zkouska') return new Response(JSON.stringify({ ok: false, error: 'Na tomhle telefonu oznámení zapnutá nejsou.' }), { status: 404 });
    return new Response(JSON.stringify({ ok: true, rezim: telo.rezim }), { status: 200 });
  };
  over('klíč serveru pro oznámení', await d.klicOznameni(), KLIC_SERVERU);
  await d.klicOznameni();
  over('klíč se načte jen jednou', volani.filter((v) => v.metoda === 'GET').length, 1);
  const j = await d.oznameni('zapnout', { sub: { endpoint: 'https://fcm.googleapis.com/x' }, rezim: 'smena' });
  over('zapnutí jde na server webu s tokenem přihlášení', [j.rezim, volani.at(-1).cesta, volani.at(-1).auth, volani.at(-1).telo.akce], ['smena', '/api/servis/oznameni', 'Bearer t', 'zapnout']);
  let e10 = null;
  try { await d.oznameni('zkouska', { endpoint: 'x' }); } catch (e) { e10 = e.message; }
  over('chyba serveru webu se ukáže', e10, 'Na tomhle telefonu oznámení zapnutá nejsou.');
  signal = false;
  e10 = null;
  try { await d.oznameni('stav', {}); } catch (e) { e10 = e.name; }
  over('bez signálu oznámení nejdou nastavit', e10, 'ChybaSite');
  signal = true;
  localStorage.setItem('mycka.oznameni', JSON.stringify({ kdo: JA, rezim: 'vzdy', endpoint: 'https://fcm.googleapis.com/x', sync: Date.now() }));
  await d.odhlasit();
  over('odhlášení vypne oznámení v telefonu (ať nechodí dalšímu)', [volani.at(-1).telo?.akce, volani.at(-1).telo?.endpoint, localStorage.getItem('mycka.oznameni')], ['vypnout', 'https://fcm.googleapis.com/x', null]);
  globalThis.fetch = fetchPred;
}

// ---------- Oznámení, která prohlížeč vypnul (Michal 12. 12.: „Proč mi zrušil odběr?“) ----------
{
  const { stavTady, posledniRezim, rezimTady } = await import('../js/oznameni.js');
  const puvodniWindow = globalThis.window;
  globalThis.window = globalThis.window || {};
  const sPovolenim = (stav) => { globalThis.window.Notification = { permission: stav }; globalThis.Notification = globalThis.window.Notification; };
  localStorage.setItem('mycka.oznameni', JSON.stringify({ kdo: JA, rezim: 'smena', endpoint: 'https://fcm.googleapis.com/y', sync: Date.now() }));
  sPovolenim('granted');
  over('zapnutá a povolená oznámení chodí', [stavTady(JA), rezimTady(JA)], ['zapnuto', 'smena']);
  sPovolenim('default');
  over('prohlížeč vzal povolení → stačí klepnout', [stavTady(JA), posledniRezim(JA)], ['ztraceno', 'smena']);
  sPovolenim('denied');
  over('zakázané natrvalo → jen v nastavení telefonu', stavTady(JA), 'zakazano');
  over('jiný člověk v telefonu oznámení nemá', [stavTady('nekdo-jiny'), posledniRezim('nekdo-jiny')], ['vypnuto', 'vzdy']);
  localStorage.setItem('mycka.oznameni', JSON.stringify({ kdo: JA, rezim: 'vzdy', endpoint: 'ukazka', sync: Date.now() }));
  over('ukázka se za ztracená oznámení nepovažuje', stavTady(JA), 'zapnuto');
  localStorage.removeItem('mycka.oznameni');
  over('nezapnutá oznámení', stavTady(JA), 'vypnuto');
  delete globalThis.Notification;
  globalThis.window = puvodniWindow;
}

// Ostrá appka má v nastavení jen to, co je v databázi: začátek počítání hříšníků musí mít výchozí hodnotu (Michal 12. 12.)
{
  const { hrisnikOd } = await import('../js/obrazovky/rutina.js');
  over('hříšníci bez uloženého nastavení od pondělí 14. 12.', [hrisnikOd({}), hrisnikOd(undefined)], ['2026-12-14', '2026-12-14']);
  over('uložené nastavení má přednost', hrisnikOd({ hrisnik_od: '2026-12-21' }), '2026-12-21');
  over('prázdné nebo špatné = odjakživa', [hrisnikOd({ hrisnik_od: '' }), hrisnikOd({ hrisnik_od: 'pondělí' })], [null, null]);
}

// Podněty a prodej bez signálu (Michal 19. 12.): zápis je hned vidět, odejde po signálu a podruhé se nezdvojí.
{
  signal = true;
  localStorage.setItem('mycka.relace', JSON.stringify({ access_token: 't', refresh_token: 'r', expires_at: Math.floor(Date.now() / 1000) + 36000, user: { id: JA, email: 'ja@test' } }));
  const d3 = vytvorData({ supabaseUrl: 'https://test.supabase.co', supabaseKlic: 'anon' });
  await d3.obnovit();
  tabulky.podnet = [{ id: 'po1', osoba_id: JA, text: 'Starý podnět', stav: 'hotovo', odpoved: 'Hotovo', vyridil: 'sef', vyrizeno: '2026-12-18T10:00:00Z', videl_autor: null, vytvoreno: '2026-12-10T10:00:00Z' }];
  tabulky.prodej = [{ id: 'pr1', osoba_id: JA, druh: 'voucher500', kusu: 1, castka: 500, komu: null, platba: 'hotove', den: '2026-12-18', zapsano: '2026-12-18T10:00:00Z', vyuctovano: null, zruseno: null }];
  await d3.podnety(); await d3.prodeje();
  const predtim = d3.fronta.pocet();
  signal = false;
  const a = await d3.ulozPodnet('  Háček na hadici ');
  await d3.podnetVideno();
  await d3.ulozProdej({ druh: 'voucher1000', kusu: 2, castka: 2000, komu: ' Novák ', cisla: [' 064', ''], den: '2026-12-19' });
  over('číslo prodané bez signálu appka podruhé nenabídne', (await d3.voucheryProdane()).map((x) => [x.druh, x.cislo]), [['voucher1000', '64']]);
  await d3.zrusProdej('pr1', 'Omyl');
  over('bez signálu: podnět i prodej čekají ve frontě', [a, d3.fronta.pocet() - predtim], [{ vFronte: true }, 4]);
  over('podnět je hned vidět, odpověď už autor viděl', (await d3.podnety()).map((x) => [x.text, x.stav, !!x.videl_autor, !!x.vFronte]), [['Háček na hadici', 'novy', false, true], ['Starý podnět', 'hotovo', true, false]]);
  over('prodej je hned vidět jako nevyúčtovaný, zrušený jako zrušený', (await d3.prodeje()).map((x) => [x.druh, x.castka, x.komu, x.vyuctovano, !!x.zruseno]),
    [['voucher1000', 2000, 'Novák', null, false], ['voucher500', 500, null, null, true]]);
  prijato.length = 0;
  signal = true;
  await d3.fronta.odesli();
  over('po signálu: všechno odejde ve stejném pořadí', prijato.slice(-4), ['POST /rest/v1/podnet', 'POST /rest/v1/rpc/podnet_videno', 'POST /rest/v1/prodej', 'POST /rest/v1/rpc/prodej_zrus']);
  over('prodej nese člověka a den prodeje', tabulky.prodej.filter((x) => x.druh === 'voucher1000').map((x) => [x.osoba_id, x.den, x.kusu, x.platba, x.cisla]), [[JA, '2026-12-19', 2, 'hotove', ['64']]]);
}

// Soukromý podnět bez signálu (Michal 19. 12.: „aby to nikdo neviděl, jen mě“): volba se nesmí cestou ztratit.
{
  signal = true;
  tabulky.podnet = [];
  const d4 = vytvorData({ supabaseUrl: 'https://test.supabase.co', supabaseKlic: 'anon' });
  await d4.obnovit();
  await d4.podnety();
  signal = false;
  await d4.ulozPodnet('Jen pro Michala', { soukromy: true });
  await d4.ulozPodnet('Pro všechny');
  over('soukromý podnět čeká v telefonu jako soukromý', (await d4.podnety()).map((x) => [x.text, x.soukromy]).sort(), [['Jen pro Michala', true], ['Pro všechny', false]]);
  signal = true;
  await d4.fronta.odesli();
  over('po signálu odejde jako soukromý, ostatní jako veřejný', tabulky.podnet.map((x) => [x.text, x.soukromy]).sort(), [['Jen pro Michala', true], ['Pro všechny', false]]);
}

// Důvod přetažení bez signálu (db/058): je hned vidět a odejde po signálu; rozhodnutí správce na signál nečeká.
{
  signal = true;
  const d8 = vytvorData({ supabaseUrl: 'https://test.supabase.co', supabaseKlic: 'anon' });
  await d8.obnovit();
  const puvodni = globalThis.fetch;
  globalThis.fetch = async (adresa, m) => (String(adresa).includes('/rpc/pretazeni_prehled') && signal
    ? new Response(JSON.stringify([{ id: null, osoba_id: JA, den: '2026-12-19', minut: 28, proplatit: 0, stav: 'ceka', duvod: null }]), { status: 200, headers: { 'Content-Type': 'application/json' } }) : puvodni(adresa, m));
  await d8.pretazeni();
  signal = false;
  over('důvod bez signálu čeká v telefonu', await d8.pretazeniDuvod('2026-12-19', ' Servis kompresoru '), { vFronte: true });
  over('a v přehledu je hned vidět', (await d8.pretazeni()).map((x) => [x.den, x.duvod, x.vFronte]), [['2026-12-19', 'Servis kompresoru', true]]);
  let chyba = null;
  await d8.rozhodniPretazeni(JA, '2026-12-19', true).catch((e) => { chyba = e.name; });
  over('rozhodnutí o penězích do fronty nejde', chyba, 'ChybaSite');
  signal = true;
  prijato.length = 0;
  await d8.fronta.odesli();
  over('po signálu důvod odejde', prijato.filter((x) => x.includes('pretazeni')), ['POST /rest/v1/rpc/pretazeni_duvod']);
  globalThis.fetch = puvodni;
}

// Signál ukazuje, ale nic neprojde (Michal 19. 12.): appka po chvíli ukáže uloženou kopii a nečeká donekonečna.
{
  signal = true;
  const prihlas = () => localStorage.setItem('mycka.relace', JSON.stringify({ access_token: 't', refresh_token: 'r', expires_at: Math.floor(Date.now() / 1000) + 36000, user: { id: JA, email: 'ja@test' } }));
  const otevri = () => vytvorData({ supabaseUrl: 'https://test.supabase.co', supabaseKlic: 'anon' });   // nové otevření appky
  prihlas();
  const d1 = otevri();
  await d1.obnovit(); await d1.ukoly();
  const d2 = otevri();
  let dohnano = 0;
  d2.priDohnani(() => { dohnano += 1; });
  zaseknuto = true;
  let t0 = Date.now();
  const kdo = await d2.obnovit();
  over('zaseknutá síť: přihlášený člověk z telefonu nejpozději za 5 s', [kdo?.id, Date.now() - t0 < 5000, d2.offline], [JA, true, true]);
  t0 = Date.now();
  const v = await d2.ukoly();
  over('zaseknutá síť: další čtení už čeká jen krátce a dá uloženou kopii', [Array.isArray(v) && v.length > 0, Date.now() - t0 < 1500], [true, true]);
  d2.nastartovano();
  const pozde = await Promise.race([d2.ukoly(), new Promise((ok) => setTimeout(ok, 1500, 'čeká'))]);
  over('po otevření appky se na databázi čeká jako vždy (po zápisu se neukáže starý stav)', pozde, 'čeká');
  over('dokud nic nedorazilo, obrazovka se znovu nenačítá', dohnano, 0);
  zaseknuto = false;
  await d2.ukoly();
  over('jakmile síť odpoví, appka není bez signálu', d2.offline, false);

  // Databáze odpoví, ale až po 5 s: první obrazovka je z kopie a po příchodu odpovědí se má načíst znovu (právě jednou).
  const d5 = otevri();
  let znovu = 0;
  d5.priDohnani(() => { znovu += 1; });
  zpozdeni = 5000;
  const stary = tabulky.ukol;
  tabulky.ukol = [...stary, { ...stary[0], id: 'pozdni', nazev: 'Přišel pozdě' }];
  await d5.obnovit();
  const zKopie = await d5.ukoly();
  over('pomalá databáze: první obrazovka je z kopie', zKopie.some((x) => x.id === 'pozdni'), false);
  d5.nastartovano();
  over('obrazovka se nenačítá znovu, dokud odpovědi nedorazí', znovu, 0);
  await new Promise((ok) => setTimeout(ok, 6500));
  over('po příchodu odpovědí se obrazovka načte znovu, jen jednou', znovu, 1);
  zpozdeni = 0;
  signal = false;
  over('opožděná odpověď se uložila do telefonu', (await d5.ukoly()).some((x) => x.id === 'pozdni'), true);
  signal = true;

  // Stará odpověď, která dorazí až po novější, novější kopii nepřepíše.
  const d6 = otevri();
  await d6.obnovit(); d6.nastartovano();
  zpozdeni = 600;
  tabulky.ukol = stary;                         // server odpovídá stavem ve chvíli dotazu
  const prvni = d6.ukoly();
  await new Promise((ok) => setTimeout(ok, 50));
  zpozdeni = 0;
  tabulky.ukol = [...stary, { ...stary[0], id: 'novejsi', nazev: 'Novější' }];
  await d6.ukoly();
  await prvni;
  signal = false;
  over('pozdní stará odpověď nepřepíše novější kopii', (await d6.ukoly()).some((x) => x.id === 'novejsi'), true);
  signal = true;
  tabulky.ukol = stary;

  // Všechno dorazilo včas: žádné druhé načítání.
  const d7 = otevri();
  let zbytecne = 0;
  d7.priDohnani(() => { zbytecne += 1; });
  await d7.obnovit(); await d7.ukoly(); d7.nastartovano();
  await new Promise((ok) => setTimeout(ok, 50));
  over('rychlá databáze: obrazovka se podruhé nenačítá', zbytecne, 0);
}

// ---------- Kontrola appky 23. 12. 2026: výpadek databáze nesmí odhlásit ani ztratit zápis ----------
{
  const { klient, ChybaSite, ChybaApi } = await import('../js/supabase.js');
  const puvodniFetch = globalThis.fetch;
  let odpovedi = {};            // cesta → stav HTTP, který server vrátí místo skutečné odpovědi
  let telaAuth = [];
  globalThis.fetch = async (adresa, moznosti = {}) => {
    const { pathname } = new URL(adresa);
    const klic = Object.keys(odpovedi).find((k) => pathname.includes(k));
    if (pathname.includes('/auth/v1/token')) telaAuth.push(JSON.parse(moznosti.body));
    if (klic) {
      const [stav, telo] = [].concat(odpovedi[klic]);
      return new Response(JSON.stringify(telo || { message: `chyba ${stav}` }), { status: stav, headers: { 'Content-Type': 'application/json' } });
    }
    return puvodniFetch(adresa, moznosti);
  };
  const cekej = async (f) => { try { return await f(); } catch (e) { return e; } };
  const relace = (navic = {}) => ({ access_token: 'stary', refresh_token: 'r1', expires_at: Math.floor(Date.now() / 1000) - 10, user: { id: JA, email: 'ja@test' }, ...navic });
  const ulozena = () => JSON.parse(localStorage.getItem('mycka.relace') || 'null');
  const puvodniRelace = localStorage.getItem('mycka.relace');

  // a) vypršelý token a přihlašování zrovna nejede: zůstat přihlášený
  localStorage.setItem('mycka.relace', JSON.stringify(relace()));
  let k = klient('https://test.supabase.co', 'anon');
  odpovedi = { '/auth/v1/token': 503 };
  let e = await cekej(() => k.select('ukol'));
  over('výpadek přihlašování: chová se jako bez signálu', [e instanceof ChybaSite, ulozena()?.refresh_token], [true, 'r1']);
  odpovedi = { '/auth/v1/token': 429 };
  e = await cekej(() => k.select('ukol'));
  over('příliš mnoho dotazů na přihlášení neodhlásí', [e instanceof ChybaSite, ulozena()?.refresh_token], [true, 'r1']);
  // b) jiné okno appky mezitím přihlášení obnovilo: vezme se z telefonu, starý klíč se znovu nepoužije
  telaAuth = [];
  localStorage.setItem('mycka.relace', JSON.stringify(relace({ access_token: 'novy', refresh_token: 'r2', expires_at: Math.floor(Date.now() / 1000) + 3600 })));
  odpovedi = { '/auth/v1/token': [400, { msg: 'Invalid Refresh Token: Already Used' }] };
  over('obnovené v jiném okně: použije se novější přihlášení', [await k.token(), telaAuth.length], ['novy', 0]);
  // c) odmítnutý klíč opravdu odhlásí
  localStorage.setItem('mycka.relace', JSON.stringify(relace()));
  k = klient('https://test.supabase.co', 'anon');
  e = await cekej(() => k.token());
  over('odmítnutý klíč odhlásí a řekne proč', [e instanceof ChybaApi, e.status, e.message, ulozena()], [true, 401, 'Přihlášení vypršelo, přihlas se znovu.', null]);
  // d) nový veřejný klíč není JWT: bez přihlášení jen v hlavičce apikey, starý klíč jako dřív
  const hlavicky = [];
  const fetchTed = globalThis.fetch;
  globalThis.fetch = async (adresa, moznosti = {}) => { hlavicky.push([moznosti.headers.apikey, moznosti.headers.Authorization || null]); return fetchTed(adresa, moznosti); };
  odpovedi = {};
  await klient('https://test.supabase.co', 'sb_publishable_x').select('ukol');
  await klient('https://test.supabase.co', 'anon').select('ukol');
  over('klíč bez přihlášení: nový jen apikey, starý i Authorization', hlavicky, [['sb_publishable_x', null], ['anon', 'Bearer anon']]);
  globalThis.fetch = fetchTed;

  // e) databáze má výpadek (503): čtení z kopie, zápis do fronty, nikdo se neodhlásí
  localStorage.setItem('mycka.relace', puvodniRelace);
  for (const x of ['mycka.fronta', 'mycka.fronta.chyby']) localStorage.removeItem(x);
  const db = vytvorData({ supabaseUrl: 'https://test.supabase.co', supabaseKlic: 'anon' });
  await db.obnovit();
  await db.ukoly();
  odpovedi = { '/rest/v1/': 503 };
  over('výpadek databáze: přihlášený zůstane', (await db.obnovit())?.id, JA);
  over('výpadek databáze: seznam je z kopie', [(await db.ukoly()).length > 0, db.offline], [true, true]);
  over('výpadek databáze: příchod počká ve frontě', [await db.dochazkaAkce('prichod'), db.fronta.pocet()], [{ vFronte: true }, 1]);
  await db.fronta.odesli();
  over('dokud výpadek trvá, zápis zůstává ve frontě', [db.fronta.pocet(), db.fronta.chyby().length], [1, 0]);
  odpovedi = { '/rest/v1/': 401 };
  await db.fronta.odesli();
  over('vypršelé přihlášení zápis nezahodí', [db.fronta.pocet(), db.fronta.chyby().length], [1, 0]);
  odpovedi = { '/rpc/dochazka_akce': 500 };
  await db.fronta.odesli();
  over('chyba serveru 500: zkusí se to příště znovu', [db.fronta.pocet(), db.fronta.chyby().length], [1, 0]);
  odpovedi = { '/rpc/dochazka_akce': [400, { message: 'Čas je moc starý.' }] };
  await db.fronta.odesli();
  const [neprijaty] = db.fronta.chyby();
  over('server zápis odmítl: nezmizí, je mezi nepřijatými i s důvodem', [db.fronta.pocet(), neprijaty?.typ, neprijaty?.args.akce, neprijaty?.chyba], [0, 'dochazkaAkce', 'prichod', 'Čas je moc starý.']);
  const { popisZapisu, pocetNeodeslanych } = await import('../js/obrazovky/neodeslane.js');
  over('nepřijatý zápis je popsaný srozumitelně', [/^Příchod v \d{1,2}:\d{2}$/.test(popisZapisu(neprijaty)), popisZapisu({ typ: 'ulozUkol', args: { nazev: 'Box 3 kape' } }), popisZapisu({ typ: 'cosi' }),
    [1, 3, 5].map(pocetNeodeslanych)], [true, 'Závada: Box 3 kape', 'Zápis', ['1 zápis server nepřijal', '3 zápisy server nepřijal', '5 zápisů server nepřijal']]);
  odpovedi = {};
  await db.fronta.zkusChybuZnovu(neprijaty.id);
  over('„Zkusit znovu“ ho odešle', [db.fronta.pocet(), db.fronta.chyby().length], [0, 0]);
  // f) zápis bez signálu patří tomu, kdo ho udělal – po přihlášení někoho jiného se za něj neodešle
  signal = false;
  await db.dochazkaAkce('odchod');
  signal = true;
  const puvodniJa = db.ja;
  db.ja = { ...puvodniJa, id: '00000000-0000-4000-8000-000000000099' };
  await db.fronta.odesli();
  over('cizí čekající zápis se neodešle za jiného člověka', [db.fronta.pocet(), JSON.parse(localStorage.getItem('mycka.fronta')).length], [0, 1]);
  db.ja = puvodniJa;
  await db.fronta.odesli();
  over('odešle se, až je zpátky ten, kdo ho udělal', JSON.parse(localStorage.getItem('mycka.fronta')).length, 0);
  // g) oprava docházky do fronty nejde: bez signálu musí skončit chybou, ne tvářit se jako uložená
  signal = false;
  e = await cekej(() => db.dochazkaUprav({ id: 'u1', prichod: '2026-12-10T07:00:00Z', odchod: '2026-12-10T15:00:00Z' }));
  over('oprava docházky bez signálu je chyba a ve frontě nic není', [e instanceof ChybaSite, db.fronta.pocet()], [true, 0]);
  signal = true;
  globalThis.fetch = puvodniFetch;

  // h) víc než 1000 řádků: Supabase vrátí najednou nejvýš tisíc, zbytek se musí dočíst (motohodiny přibývají denně)
  const velka = Array.from({ length: 2300 }, (_, i) => ({ misto_id: `box${(i % 5) + 1}`, datum: `r${String(i).padStart(4, '0')}`, mth: i }));
  const dotazy = [];
  globalThis.fetch = async (adresa, moznosti = {}) => {
    const u = new URL(adresa);
    if (!u.pathname.endsWith('/odecet')) return puvodniFetch(adresa, moznosti);
    const posun = Number(u.searchParams.get('offset') || 0);
    dotazy.push(posun);
    return new Response(JSON.stringify(velka.slice(posun, posun + Math.min(1000, Number(u.searchParams.get('limit') || 1000)))), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const odecty = await db.odecty();
  over('motohodiny nad 1000 řádků: přečtou se všechny, i nejnovější', [odecty.length, odecty.at(-1).mth, dotazy], [2300, 2299, [0, 1000, 2000]]);
  globalThis.fetch = puvodniFetch;
}

// Ohlasy z Instagramu a Facebooku (db/061): zaměstnanec se na ně ani neptá, databáze je vydá jen majiteli a kopie nezůstane.
{
  signal = true;
  const puvodni = structuredClone(tabulky.osoba);
  const d5 = vytvorData({ supabaseUrl: 'https://test.supabase.co', supabaseKlic: 'anon' });
  await d5.obnovit();
  prijato.length = 0;
  over('ohlasy: zaměstnanec nedostane nic a databáze se to ani nedozví', [await d5.ohlasy(), await d5.ohlasyCekaji(), d5.majitel, prijato.length], [null, null, false, 0]);
  tabulky.osoba = [{ ...puvodni[0], role: 'spravce' }];
  await d5.obnovit();
  over('ohlasy: správce, který není majitel, taky ne', [await d5.ohlasy(), d5.majitel], [null, false]);
  tabulky.ohlas_napojeni = [{ id: 1, pripojeno: '2026-12-28T10:00:00Z' }];
  tabulky.ohlas = [{ id: 'oh1', stav: 'novy', text: 'Tajný komentář', kdy: '2026-12-28T10:00:00Z' }];
  over('ohlasy: majitel je dostane a menu si ho pamatuje', [(await d5.ohlasy()).seznam.length, d5.majitel], [1, true]);
  await d5.ohlasyCekaji();
  over('ohlasy: v telefonu nezůstane kopie', [...uloziste.values()].some((x) => x.includes('Tajný komentář')), false);
  signal = false;
  over('ohlasy: bez signálu úvod nespadne', await d5.ohlasyCekaji(), null);
  signal = true;
  tabulky.ohlas_napojeni = [];
  await d5.ohlasyCekaji();
  over('ohlasy: když přestane být majitelem, menu zmizí', d5.majitel, false);
  tabulky.osoba = puvodni;
}

console.log(chyb ? `Testy bez signálu: ${ok} v pořádku, ${chyb} chyb.` : `Testy bez signálu: ${ok} v pořádku, 0 chyb.`);
if (chyb) process.exitCode = 1;
