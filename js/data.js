// Datová vrstva: Supabase (ostrý provoz) nebo ukázkový režim v telefonu.
// Zápisy bez signálu se uloží do fronty v telefonu a odešlou se, až bude signál.
import { klient, ChybaSite, ChybaApi } from './supabase.js';
import { MISTA, PLANY, RUTINA, NASTAVENI, KAMERY } from './vychozi.js';
import { fotkaNavodu as fotkaZDatabaze } from './fotky-navodu.js';
import { ulozFotku, fotkaZFronty, smazFotku } from './fotky-fronta.js';
import { vypnout as vypnoutOznameni } from './oznameni.js';
import {
  dnesISO, pridejDny, kontrolaOdectu, radyOdectu, mthKDatu, BOXY, denVTydnu, polozkyDne, probihajiciUsek, kontrolaUseku, formatCas,
  souhrnDneRutiny, limitDne, mistoZHlaseni, nazevZHlaseni, okamzikVPraze, pondeliTydne, hlidaniNarocnosti,
  skoncilPristup, datumPristupu, smiOblast, bezHesla, LIMIT_KNIHY, DNY_OPRAVY_DOCHAZKY,
  zacatekMinulehoMesice, kontrolaZalohy, smiUpravitZalohu, prekryvOdstavky, chybaOdstavky, NEDELANO_NEJVIC,
  stavPoPohybu, kontrolaVodomeru, radaVodomeru, stavMeridlaKDatu, DRUHY_PRODEJE, prodejZapnuty, cisloVoucheru, chybaCislaVoucheru,
  pretazeniZapnuto, prehledPretazeni,
} from './logika.js';

const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  }));

const uloz = (klic, hodnota) => { try { localStorage.setItem(klic, JSON.stringify(hodnota)); } catch { /* plné úložiště */ } };
const nacti = (klic, vychozi = null) => { try { return JSON.parse(localStorage.getItem(klic)) ?? vychozi; } catch { return vychozi; } };

export { ChybaSite, ChybaApi };
// Server webu a aplikace Myčka Klub: hlášení zákazníků k úkolům (odměna, Nebyla to závada)
export const WEB_HLASENI = 'https://api.myckakralupy.cz/api/servis/ukol';
// Oznámení v telefonu (Web Push): klíč serveru (GET) a zapnutí, vypnutí, zkouška (POST s tokenem)
export const WEB_OZNAMENI = 'https://api.myckakralupy.cz/api/servis/oznameni';
// Fotky z kamer k mytí na karty flotil, zaměstnanců a mytí zdarma (server webu 1.39, jen správce)
export const WEB_GALERIE = 'https://api.myckakralupy.cz/api/servis/galerie';

// Nahlížecí a dočasné přístupy: co říct na přihlášení, proč appka nepustí dál.
const ZPRAVA_CEKA = 'Tvoje žádost o přístup ještě čeká na schválení. Jakmile ji Michal schválí, přihlásíš se tady svým e-mailem a heslem.';
const zpravaKonec = (o) => `Tvůj přístup skončil ${datumPristupu(o.platnost_do)}. Jestli ho potřebuješ znovu, napiš Michalovi.`;
export const JEN_CTENI = 'Máš jen nahlížecí přístup – zapisovat nemůžeš.';
export const JEN_BRIGADA = 'Na brigádě tohle zapsat nemůžeš.';
// Brigádník smí jen docházku, Denní rutinu a nahlásit závadu (i s fotkou).
const BRIGADA_SMI = new Set(['dochazkaAkce', 'dochazkaDuvod', 'pretazeniDuvod', 'dochazkaUprav', 'dochazkaPridej', 'dochazkaSmaz', 'ulozRutinu', 'smazRutinu', 'ulozDenRutiny', 'ulozUkol', 'nahrajFotky',
  'ulozZapisnik', 'smazZapisnik', 'zapisnikHotovo', 'zapisnikPrichodVideno', 'zapisnikOdchodVideno', 'ulozZalohu', 'smazZalohu',
  'ulozPodnet', 'zmenPodnet', 'smazPodnet', 'podnetVideno', 'ulozProdej', 'zrusProdej']);
// Zápisy, které nahlížející nesmí: appka je odmítne hned (databáze by je odmítla taky) a nic nezařadí do fronty.
const ZAPISY = ['ulozPanelOdecet', 'smazPanelOdecet', 'ulozRimKalibraci', 'ulozRimMichani', 'smazRimKalibraci', 'smazRimMichani',
  'zapisPosyp', 'zrusPosyp', 'vypniZarizeni', 'zapniZarizeni', 'ulozKontakt', 'smazKontakt', 'ulozDil', 'skladPohyb', 'zmenNakup',
  'smazNakup', 'ulozSmenu', 'smazSmenu', 'ulozAkci', 'smazAkci', 'ulozTrzbu', 'oznacGoogle', 'ulozNaklad', 'smazNaklad', 'ulozOdvoz',
  'smazOdvoz', 'ulozOdecty', 'ulozZaznam', 'pridejNakup', 'ulozUkol', 'zmenUkol', 'ulozRutinu', 'smazRutinu', 'ulozDenRutiny',
  'dochazkaAkce', 'dochazkaDuvod', 'pretazeniDuvod', 'rozhodniPretazeni', 'upravDochazku', 'pridejUsek', 'smazUsek', 'dochazkaUprav', 'dochazkaPridej', 'dochazkaSmaz',
  'zmenyDochazkyVideno', 'ulozSazbu', 'ulozNastaveni', 'ulozNastaveniVic', 'nastavPropojeniWebu',
  'ulozPlan', 'upravOsobu', 'pridatOsobu', 'resetHesla', 'nahrajFotky', 'schvalitZadost', 'zamitnoutZadost',
  'novyKlicBota', 'vyridBota', 'smazBota', 'ulozZapisnik', 'smazZapisnik', 'zapisnikHotovo', 'zapisnikPrichodVideno', 'zapisnikOdchodVideno',
  'ulozPodnet', 'zmenPodnet', 'smazPodnet', 'podnetVideno', 'ulozProdej', 'zrusProdej', 'vyuctujProdeje',
  'pripojMetu', 'odpojMetu', 'klicClaude', 'stahniOhlasy', 'odpovedetOhlas', 'vyriditPozvanku', 'navrhOhlasu', 'vyridOhlas', 'ohlasyVNoci',
  'odlozitUkon', 'zrusitOdklad',
  'spustitRobota', 'nastavTokenRobota', 'ulozZalohu', 'smazZalohu', 'vyplataVyplaceno', 'flotilyDruh', 'flotilyPojmenuj', 'kontrolaPanelu', 'intervalKontroly', 'limitDatRobota',
  'hlidacVideno', 'vyzkousetUpozorneni', 'posypVyzvat', 'posypOdlozit', 'aiPristupNovy', 'aiPristupZrusit',
  'ulozNavod', 'smazNavod', 'ulozFotkuNavodu', 'smazFotkyNavodu',
  // Katalog zařízení, vodoměr a vyúčtování energií (db/041)
  'ulozZarizeni', 'smazZarizeni', 'ulozVodomer', 'smazVodomer', 'ulozVyuctovani', 'smazVyuctovani', 'nahrajVyuctovani', 'vyuctovaniKlic',
  'vyuctovaniOdesilatel',
  // Test úniku vody (db/044)
  'ulozTestUniku', 'smazTestUniku',
  // Náklady, faktury, model spotřeby a trh (db/049)
  'ulozFakturu', 'smazFakturu', 'nahrajFaktury', 'ulozDodavatele', 'smazDodavatele', 'ulozZarazeni', 'smazZarazeni', 'ulozSpotrebu', 'smazSpotrebu', 'ulozCenuTrhu',
  'smazCenuTrhu', 'ulozNalez', 'smazNalez', 'trhTed', 'ulozBoudu', 'smazBoudu'];
function hlidejZapisy(d) {
  for (const k of ZAPISY) {
    const f = d[k];
    if (typeof f !== 'function') continue;
    d[k] = (...a) => {
      if (d.ja?.role === 'nahled') return Promise.reject(new ChybaApi(JEN_CTENI, 403));
      if (d.ja?.role === 'brigada' && (!BRIGADA_SMI.has(k) || (k === 'ulozUkol' && a[0]?.druh !== 'zavada')
        || (k === 'nahrajFotky' && a[1] !== 'zavady'))) return Promise.reject(new ChybaApi(JEN_BRIGADA, 403));
      return f(...a);
    };
  }
  return d;
}

// Předpověď ČHMÚ leží vedle aplikace (pocasi.json, každou hodinu ji obnoví GitHub Actions). Bez signálu poslední uložená.
async function nactiPocasi() {
  try {
    const r = await fetch('pocasi.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error(String(r.status));
    const p = await r.json();
    uloz('mycka.cache.pocasi', p);
    return p;
  } catch {
    return nacti('mycka.cache.pocasi');
  }
}

// Návštěvnost z kamer po dnech (navstevnost.json, každou hodinu ji z MyckaCam připraví GitHub Actions) – pro spotřebu RIMu.
async function nactiNavstevnost() {
  try {
    const r = await fetch('navstevnost.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error(String(r.status));
    const n = await r.json();
    uloz('mycka.cache.navstevnost', n);
    return n;
  } catch {
    return nacti('mycka.cache.navstevnost');
  }
}

// Vliv počasí na provoz (provoz_pocasi.json, jednou denně ho z měření ČHMÚ a aut z kamer spočítá GitHub Actions).
// Appka z něj potřebuje jen model – seznam dnů s počasím se do zálohy neukládá.
async function nactiProvozPocasi() {
  try {
    const r = await fetch('provoz_pocasi.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error(String(r.status));
    const { dny, ...model } = await r.json();
    uloz('mycka.cache.provoz_pocasi', model);
    return model;
  } catch {
    return nacti('mycka.cache.provoz_pocasi');
  }
}

// Obsazenost z kamer – přes server webu (/api/kamery), ten ji bere z MyckaCam.
async function nactiProvoz() {
  const ctrl = new AbortController();
  const casovac = setTimeout(() => ctrl.abort(), 10000);
  try {
    const r = await fetch(KAMERY.stav, { cache: 'no-store', signal: ctrl.signal });
    if (!r.ok) throw new Error(`MyckaCam ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(casovac);
  }
}

// =====================================================================
// Ostrý provoz – Supabase
// =====================================================================
/** Vymyšlené flotily pro ukázku (Tržby → Flotily). */
function ukazkaFlotil(dnes) {
  const ym = (n) => { const d = new Date(Date.UTC(+dnes.slice(0, 4), +dnes.slice(5, 7) - 1 + n, 1)); return d.toISOString().slice(0, 10); };
  const vs = (n, i) => `1${ym(n).slice(0, 4)}${ym(n).slice(5, 7)}${String(i).padStart(2, '0')}`;
  const skupina = 'Firemní flotily fakturované no limit';
  const karty = [
    { osobni: 'U1', karta: '1001', firma: 'Doprava Vltava s.r.o.', spz: '1AB 2345', skupina, klic: 'doprava vltava' },
    { osobni: 'U2', karta: '1002', firma: 'Doprava Vltava s.r.o.', spz: '2CD 6789', skupina, klic: 'doprava vltava' },
    { osobni: 'U3', karta: '1003', firma: 'Stavby Kralupy a.s.', spz: '3EF 1111', skupina, klic: 'stavby kralupy' },
    { osobni: 'U4', karta: '1004', firma: 'Pekárna U Mostu', spz: '4GH 2222', skupina, klic: 'pekarna u mostu' },
    { osobni: 'U5', karta: '1005', firma: 'PETRA Kralupy', spz: 'ŠKODA', skupina, klic: 'petra kralupy' },
    { osobni: 'U6', karta: '1006', firma: 'Karel Novák', spz: 'auto', skupina, klic: 'karel novak' },
    { osobni: 'U7', karta: '1007', firma: 'Jan Dobrý', spz: '1', skupina: 'Erikova skupina', klic: 'jan dobry' },
    { osobni: '2026000123', karta: '2026000123', firma: null, spz: null, skupina: null, klic: null },
  ];
  const utrata = utrataUkazky(dnes);
  // pracovní QR kód a mytí zdarma: útrata po měsících z vymyšlených plateb jednotlivě (ať sedí s přehledem po dnech)
  const zPlateb = new Map();
  for (const x of ukazkaPouziti(dnes)) {
    if (x.osobni !== 'U5' && x.osobni !== 'U7') continue;
    const k = `${x.osobni}|${dnesISO(new Date(x.cas)).slice(0, 7)}-01`;
    const u = zPlateb.get(k) || { osobni: x.osobni, mesic: k.split('|')[1], castka: 0, pocet: 0 };
    u.castka += x.castka;
    u.pocet++;
    zPlateb.set(k, u);
  }
  utrata.push(...zPlateb.values());
  const den = (n, d) => `${ym(n).slice(0, 8)}${String(d).padStart(2, '0')}`;
  const platby = [
    { id: 1, datum: den(-2, 16), castka: 2790, vs: vs(-3, 1), nazev: 'DOPRAVA VLTAVA S.R.', firma: 'doprava vltava', prirazeno: true },
    { id: 2, datum: den(-1, 16), castka: 2880, vs: vs(-2, 1), nazev: 'DOPRAVA VLTAVA S.R.', firma: 'doprava vltava', prirazeno: true },
    { id: 3, datum: den(-2, 15), castka: 1080, vs: vs(-3, 2), nazev: 'STAVBY KRALUPY A.S.', firma: 'stavby kralupy', prirazeno: true },
    { id: 4, datum: den(-1, 18), castka: 324, vs: vs(-3, 3), nazev: 'Pekárna U Mostu', firma: 'pekarna u mostu', prirazeno: true },
    { id: 5, datum: den(-1, 18), castka: 324, vs: vs(-2, 3), nazev: 'Pekárna U Mostu', firma: 'pekarna u mostu', prirazeno: true },
    { id: 6, datum: den(0, 1), castka: 324, vs: vs(-1, 3), nazev: 'Pekárna U Mostu', firma: 'pekarna u mostu', prirazeno: true },
    { id: 7, datum: den(-1, 20), castka: 135, vs: vs(-2, 9), nazev: 'NOVAK JAN', firma: null, prirazeno: false },
  ];
  const ted = new Date().toISOString();
  return {
    stav: { od: ym(-3), splatnost_dni: 21, tolerance_pct: 15, a5_stazeno: ted, fio_stazeno: ted, osoby: 'ok', fio_pripojeno: true, pouziti_od: ym(-3) },
    karty, utrata, platby, fakturovane: ['doprava vltava', 'stavby kralupy', 'pekarna u mostu', 'karel novak'],
    firmy: [{ klic: 'petra kralupy', druh: 'zamestnanci', ucty: [] }, { klic: 'karel novak', druh: 'qr', ucty: [] }],
    druhy: { 'doprava vltava': 'flotila', 'stavby kralupy': 'flotila', 'pekarna u mostu': 'flotila', 'petra kralupy': 'zamestnanci', 'karel novak': 'qr', 'jan dobry': 'zdarma' },
    alias: {}, mesice: [],
  };
}

/** Útrata firem a QR kódů v ukázce po měsících (pracovní QR kód a mytí zdarma se počítají z plateb jednotlivě). */
function utrataUkazky(dnes) {
  const ym = (n) => { const d = new Date(Date.UTC(+dnes.slice(0, 4), +dnes.slice(5, 7) - 1 + n, 1)); return d.toISOString().slice(0, 10); };
  const utrata = [];
  for (const n of [-3, -2, -1, 0]) {
    utrata.push({ osobni: 'U1', mesic: ym(n), castka: 2400 + n * 100, pocet: 16 }, { osobni: 'U2', mesic: ym(n), castka: 900, pocet: 6 },
      { osobni: 'U3', mesic: ym(n), castka: 1200, pocet: 8 }, { osobni: 'U4', mesic: ym(n), castka: 360, pocet: 3 },
      { osobni: 'U6', mesic: ym(n), castka: n === -1 ? 640 : 0, pocet: n === -1 ? 4 : 0 },
      { osobni: '2026000123', mesic: ym(n), castka: 280, pocet: 2 });
  }
  return utrata;
}

/**
 * Vymyšlené platby jednotlivě pro ukázku: útrata firem rozložená do dnů, pracovní QR kód (zkoušky ve směnách ukázkové
 * docházky, jednou večer po směně, jednou v den, kdy nikdo nebyl v práci) a mytí zdarma jednou týdně.
 */
function ukazkaPouziti(dnes) {
  const out = [];
  let id = 1;
  const cas = (den, hhmm) => new Date(`${den}T${hhmm}:00+01:00`).toISOString();
  for (const [dny, hhmm, zarizeni, castka] of [[-2, '10:15', 'box2', 80], [-4, '11:40', 'box4', 120], [-6, '09:05', 'box1', 40],
    [-9, '14:20', 'box3', 80], [-3, '20:40', 'box5', 160], [-20, '06:30', 'box2', 80], [-33, '10:00', 'box1', 80], [-47, '13:10', 'box3', 120]]) {
    out.push({ id: id++, cas: cas(pridejDny(dnes, dny), hhmm), osobni: 'U5', zarizeni, castka });
  }
  for (let t = 3; t <= 100; t += 7) out.push({ id: id++, cas: cas(pridejDny(dnes, -t), '16:10'), osobni: 'U7', zarizeni: `box${1 + (t % 4)}`, castka: 120 });
  for (const u of utrataUkazky(dnes)) {
    const pocet = Number(u.pocet) || 0;
    if (!pocet) continue;
    const posledni = u.mesic.slice(0, 7) === dnes.slice(0, 7) ? Number(dnes.slice(8, 10)) : 28;
    let zbyva = u.castka;
    for (let i = 0; i < pocet; i++) {
      const den = `${u.mesic.slice(0, 8)}${String(Math.max(1, Math.min(posledni, 1 + Math.floor((i * posledni) / pocet)))).padStart(2, '0')}`;
      const minut = 8 * 60 + ((i * 137 + u.osobni.length * 41) % 600);
      const castka = i === pocet - 1 ? zbyva : Math.round(u.castka / pocet);
      zbyva -= castka;
      out.push({ id: id++, cas: cas(den, `${String(Math.floor(minut / 60)).padStart(2, '0')}:${String(minut % 60).padStart(2, '0')}`), osobni: u.osobni, zarizeni: `box${1 + ((i + u.osobni.length) % 5)}`, castka });
    }
  }
  return out.sort((a, b) => a.cas.localeCompare(b.cas));
}

/** Vymyšlené platby z A5 po dnech pro ukázku (Tržby: vysavače kartou). */
function ukazkaA5Dnu(dnes) {
  const out = [];
  const zacatek = new Date(`${dnes.slice(0, 7)}-01T12:00:00Z`);
  zacatek.setUTCMonth(zacatek.getUTCMonth() - 3);
  for (let d = new Date(zacatek); d.toISOString().slice(0, 10) <= dnes; d.setUTCDate(d.getUTCDate() + 1)) {
    const den = d.toISOString().slice(0, 10);
    const n = d.getUTCDate();
    for (const v of [1, 2, 3, 4]) out.push({ den, zarizeni: `vys${v}`, karta: 20 * ((n * v) % 5 + 1), osobni: v === 2 ? 20 : 0, pocet_karta: (n * v) % 5 + 1, pocet_osobni: v === 2 ? 1 : 0 });
  }
  return out;
}

function supabaseData({ url, klic }) {
  const sb = klient(url, klic);
  const d = { rezim: 'supabase', ja: nacti('mycka.ja') };
  const posluchaci = new Set();
  const oznam = () => posluchaci.forEach((f) => f());

  // ---------- Bez signálu (Michal 29. 11.: „udělej appku offline“) ----------
  // Každé čtení se uloží do telefonu pod klíčem dotazu. Pro „rodinu“ dotazů (část klíče před první tečkou)
  // se pamatuje posledních pár klíčů, takže bez signálu jde použít i kopie jiného rozsahu (směny z širšího stažení,
  // odečty od jiného dne…) vyfiltrovaná na to, co se chce. Zápisy čekající ve frontě se do výsledku hned promítnou.
  const MAX_KOPII = 8;
  // Velké rodiny drží méně kopií, ať se úložiště telefonu nezaplní (rutina za 30 dní: dnešní a včerejší rozsah).
  const MAX_KOPII_RODINY = { rutinaOdkliky: 2 };
  function ulozKopii(klic, v) {
    uloz(`mycka.cache.${klic}`, v);
    const index = nacti('mycka.cache.index', {});
    const rodina = klic.split('.')[0];
    const klice = [...(index[rodina] || []).filter((k) => k !== klic), klic];
    while (klice.length > (MAX_KOPII_RODINY[rodina] ?? MAX_KOPII)) {
      const stary = klice.shift();
      try { localStorage.removeItem(`mycka.cache.${stary}`); } catch { /* bez úložiště */ }
    }
    index[rodina] = klice;
    uloz('mycka.cache.index', index);
  }

  const mezi = (x, od, do_) => Boolean(x) && (!od || x >= od) && (!do_ || x <= do_);
  // Jak z jiné uložené kopie (stejné nebo příbuzné rodiny) odpovědět na dotaz, který v telefonu uložený není.
  const NAHRADY = {
    odecty: { z: ['odecty'], f: (v, [od]) => v.filter((r) => mezi(r.datum, od || null)) },
    zaznamy: { z: ['zaznamy'], f: (v) => v },
    zaznamyOd: { z: ['zaznamyOd', 'zaznamy'], f: (v, [od, do_]) => v.filter((r) => mezi(r.datum, od, do_)).sort((a, b) => (a.datum < b.datum ? -1 : 1)) },
    rutina: { z: ['rutinaOd'], f: (v, [den]) => v.filter((r) => r.den === den), prazdne: true },
    rutinaOd: { z: ['rutinaOd'], f: (v, [od, do_]) => v.filter((r) => mezi(r.den, od, do_)) },
    rutinaOdkliky: { z: ['rutinaOdkliky', 'rutinaOd'], f: (v, [od, do_]) => v.filter((r) => mezi(r.den, od, do_)) },
    rutinaDen: { z: ['rutinaDny'], f: (v, [den]) => v.filter((r) => r.den === den), prazdne: true },
    rutinaDny: { z: ['rutinaDny'], f: (v, [od, do_]) => v.filter((r) => mezi(r.den, od, do_)) },
    smeny: { z: ['smeny'], f: (v, [od, do_]) => v.filter((r) => mezi(r.den, od, do_)) },
    akce: { z: ['akce'], f: (v, [od, do_]) => v.filter((r) => mezi(r.den, od, do_)) },
    dochazka: { z: ['dochazka'], f: (v, [kdo, od, do_]) => v.filter((r) => (kdo === 'vse' || r.osoba_id === kdo) && mezi(r.den, od, do_)) },
    zalohy: { z: ['zalohy'], f: (v, [kdo, od, do_]) => v.filter((r) => (kdo === 'vse' || r.osoba_id === kdo) && mezi(r.den, od, do_)) },
    ukoly: { z: ['ukoly'], f: (v, [vsechny]) => (vsechny === 'true' ? v : v.filter((u) => u.stav !== 'hotovo')) },
    hlaseni: { prazdne: true },
    dochazkaZmeny: { prazdne: true },
    pretazeni: { prazdne: true },   // kopie jsou podle člověka (pretazeni.<id>…)
    zapisnik: { prazdne: true },   // kopie jsou podle člověka (zapisnik.<id>), cizí se nepoužije
    podnety: { prazdne: true },   // kopie jsou podle člověka (podnety.<id>)
    prodeje: { prazdne: true },   // taky podle člověka
    prodejeZbyva: { prazdne: true },
    voucheryProdane: { prazdne: true },
    pohyby: { prazdne: true },
    trzbaHistorie: { prazdne: true },
  };
  function nahrada(klic) {
    const [rodina, ...par] = klic.split('.');
    const n = NAHRADY[rodina];
    if (!n) return null;
    const index = nacti('mycka.cache.index', {});
    for (const zdroj of n.z || []) {
      for (const k of [...(index[zdroj] || [])].reverse()) {
        const v = nacti(`mycka.cache.${k}`);
        if (Array.isArray(v)) return n.f(v, par);
      }
    }
    return n.prazdne ? [] : null;
  }

  // Zápisy ve frontě se ukazují tak, jako by už prošly (s příznakem vFronte), dokud neodejdou.
  const ja = () => d.ja?.id || null;
  const zFronty = (fronta, typ) => fronta.filter((p) => p.typ === typ);
  const nahradRadek = (seznam, radek, shoda) => [...seznam.filter((x) => !shoda(x)), radek];
  const sestupne = (k) => (a, b) => (a[k] < b[k] ? 1 : a[k] > b[k] ? -1 : 0);
  const vzestupne = (k) => (a, b) => (a[k] < b[k] ? -1 : a[k] > b[k] ? 1 : 0);
  const zaznamyZFronty = (fronta) => zFronty(fronta, 'ulozZaznam').map((p) => ({
    plan_id: null, ukol_id: null, nazev: null, mista: [], mth: null, mth_odhad: false, naklady: null, poznamka: null, fotky: [],
    ...p.args, provedl: ja(), zapsano: p.cas, vFronte: true }));
  const podleId = (seznam, fronta, ulozit, smazat, novy, patri = () => true) => {
    let vysl = [...seznam];
    for (const p of fronta) {
      if (p.typ === ulozit && patri(p.args)) {
        const stary = vysl.find((x) => x.id === p.args.id);
        vysl = nahradRadek(vysl, { ...(stary || novy(p)), ...p.args, vFronte: true }, (x) => x.id === p.args.id);
      } else if (p.typ === smazat) vysl = vysl.filter((x) => x.id !== p.args.id);
    }
    return vysl;
  };
  function rutinaZFronty(v, fronta, patri) {
    let vysl = v;
    const shoda = (a) => (x) => x.den === a.den && x.polozka_id === a.polozka_id && (x.misto_id || 'mycka') === (a.misto_id || 'mycka');
    for (const p of fronta) {
      if (p.typ === 'ulozRutinu') {
        for (const r of [].concat(p.args)) {
          if (!patri(r)) continue;
          vysl = nahradRadek(vysl, { vysledek: 'ok', poznamka: null, ukol_id: null, misto_id: 'mycka', ...r,
            zapsal: ja(), zapsano: r.odklik || p.cas, vFronte: true }, shoda(r));
        }
      } else if (p.typ === 'smazRutinu' && patri(p.args)) {
        vysl = vysl.filter((x) => !shoda(p.args)(x));
      }
    }
    return vysl;
  }
  // Odklady úkonů čekající ve frontě (db/022): přičtou se k poslednímu úkonu, zrušené se odečtou.
  const odkladyZFronty = (v, fr) => {
    const nove = zFronty(fr, 'odlozitUkon').flatMap((p) => [].concat(p.args).map((o) => ({ ...o, id: o.id, kdo: ja(), kdy: p.cas })));
    const zrusene = new Set(zFronty(fr, 'zrusitOdklad').flatMap((p) => p.args.ids || []));
    if (!nove.length && !zrusene.size) return v;
    return v.map((p) => {
      const odklady = [...(p.odklady || []), ...nove.filter((o) => o.plan_id === p.plan_id && o.misto_id === p.misto_id)]
        .filter((o) => !zrusene.has(o.id));
      if (odklady.length === (p.odklady || []).length && odklady.every((o, i) => o === p.odklady[i])) return p;
      const soucet = (k) => odklady.reduce((a, o) => a + (Number(o[k]) || 0), 0) || null;
      return { ...p, odklady: odklady.length ? odklady : null, odlozeno_dni: soucet('o_dni'), odlozeno_mth: soucet('o_mth'), vFronte: true };
    });
  };
  // Odečty jednoho měřidla (vodoměr, elektroměr v boudě): co čeká ve frontě, se ukáže hned
  const meridloZFronty = (v, fr, ulozeni, smazani) => {
    let vysl = [...v];
    for (const p of fr) {
      if (p.typ === ulozeni) {
        const stary = vysl.find((o) => o.datum === p.args.datum);
        vysl = [...vysl.filter((o) => o !== stary), { ...(stary || { id: `fronta-${p.id}` }), ...p.args, zapsal: ja(), zapsano: p.cas, vFronte: true }];
      }
      if (smazani && p.typ === smazani) vysl = vysl.filter((o) => o.id !== p.args.id);
    }
    return vysl.sort(sestupne('datum'));
  };
  const PREKRYTI = {
    zaznamy: (v, fr) => [...zaznamyZFronty(fr).filter((z) => !v.some((x) => x.id === z.id)), ...v]
      .sort((a, b) => sestupne('datum')(a, b) || sestupne('zapsano')(a, b)),
    zaznamyOd: (v, fr, [od, do_]) => [...v, ...zaznamyZFronty(fr).filter((z) => mezi(z.datum, od, do_) && !v.some((x) => x.id === z.id))]
      .sort(vzestupne('datum')),
    posledni: (v, fr) => {
      let vysl = odkladyZFronty(v, fr);
      for (const z of zaznamyZFronty(fr)) {
        if (!z.plan_id) continue;
        for (const m of z.mista) {
          const stary = vysl.find((p) => p.plan_id === z.plan_id && p.misto_id === m);
          if (stary && stary.datum > z.datum) continue;
          vysl = nahradRadek(vysl, { plan_id: z.plan_id, misto_id: m, datum: z.datum, mth: z.mth, provedl: z.provedl, zaznam_id: z.id, vFronte: true },
            (p) => p.plan_id === z.plan_id && p.misto_id === m);
        }
      }
      return vysl;
    },
    odecty: (v, fr, [od]) => {
      let vysl = v;
      for (const p of zFronty(fr, 'ulozOdecty')) {
        for (const r of [].concat(p.args)) {
          if (od && r.datum < od) continue;
          vysl = nahradRadek(vysl, { fotky: [], ...r, zapsal: ja(), vFronte: true }, (x) => x.misto_id === r.misto_id && x.datum === r.datum);
        }
      }
      return vysl.sort(vzestupne('datum'));
    },
    ukoly: (v, fr, [vsechny]) => {
      let vysl = [...v];
      for (const p of fr) {
        if (p.typ === 'ulozUkol' && !vysl.some((u) => u.id === p.args.id)) {
          vysl.push({ stav: 'otevreno', druh: 'zavada', mista: [], fotky: [], urgentni: false, popis: null, od_zakaznika: false,
            ...p.args, zalozil: ja(), zalozeno: p.cas, vFronte: true });
        } else if (p.typ === 'zmenUkol') {
          vysl = vysl.map((u) => (u.id === p.args.id ? { ...u, ...p.args.zmeny, vFronte: true } : u));
        }
      }
      if (vsechny !== 'true') vysl = vysl.filter((u) => u.stav !== 'hotovo');
      return vysl.sort((a, b) => Number(Boolean(b.urgentni)) - Number(Boolean(a.urgentni)) || sestupne('zalozeno')(a, b));
    },
    rutina: (v, fr, [den]) => rutinaZFronty(v, fr, (r) => r.den === den),
    rutinaOd: (v, fr, [od, do_]) => rutinaZFronty(v, fr, (r) => mezi(r.den, od, do_)),
    rutinaOdkliky: (v, fr, [od, do_]) => rutinaZFronty(v, fr, (r) => mezi(r.den, od, do_)),
    rutinaDen: (v, fr, [den]) => {
      const r = zFronty(fr, 'ulozDenRutiny').map((p) => p.args).filter((x) => x.den === den).at(-1);
      return r ? [{ ...(v[0] || {}), ...r, vFronte: true }] : v;
    },
    rutinaDny: (v, fr, [od, do_]) => {
      let vysl = v;
      for (const r of zFronty(fr, 'ulozDenRutiny').map((p) => p.args).filter((x) => mezi(x.den, od, do_))) {
        vysl = nahradRadek(vysl, { ...(vysl.find((x) => x.den === r.den) || {}), ...r, vFronte: true }, (x) => x.den === r.den);
      }
      return vysl.sort(sestupne('den'));
    },
    nakup: (v, fr) => podleId(v, fr, 'pridejNakup', 'smazNakup', (p) => ({ stav: 'k_nakupu', kategorie: 'dil', urgentni: false, zalozil: ja(), zalozeno: p.cas }))
      .map((n) => {
        const zmeny = zFronty(fr, 'zmenNakup').filter((p) => p.args.id === n.id).map((p) => p.args.zmeny);
        return zmeny.length ? Object.assign({ ...n, vFronte: true }, ...zmeny) : n;
      })
      .sort(sestupne('zalozeno')),
    smeny: (v, fr, [od, do_]) => podleId(v, fr, 'ulozSmenu', 'smazSmenu', () => ({ poznamka: null }), (s) => mezi(s.den, od, do_))
      .sort((a, b) => vzestupne('den')(a, b) || vzestupne('zacatek')(a, b)),
    akce: (v, fr, [od, do_]) => podleId(v, fr, 'ulozAkci', 'smazAkci', (p) => ({ mista: [], plan_id: null, osoba_id: null, popis: null,
      zalozil: ja(), zalozeno: p.cas }), (a) => mezi(a.den, od, do_))
      .sort((a, b) => vzestupne('den')(a, b) || String(a.zacatek || '').localeCompare(String(b.zacatek || ''))),
    kontakty: (v, fr) => podleId(v, fr, 'ulozKontakt', 'smazKontakt', () => ({})),
    zapisnik: (v, fr) => podleId(v, fr, 'ulozZapisnik', 'smazZapisnik', (p) => ({ hotovo: null, hotovo_kdo: null, pripomenuto: null,
      pri_prichodu: false, prichod_videli: [], pri_odchodu: false, odchod_videli: [], vytvoreno: p.cas, upraveno: p.cas }))
      .map((z) => {
        const h = zFronty(fr, 'zapisnikHotovo').filter((p) => p.args.id === z.id).pop();
        return h ? { ...z, hotovo: h.args.hotovo ? (z.hotovo || h.args.kdy) : null, hotovo_kdo: h.args.hotovo ? (z.hotovo_kdo || ja()) : null, vFronte: true } : z;
      })
      // „vyskočilo při příchodu“ bez signálu: v telefonu hned, ať okno nevyskočí znovu (db/036)
      .map((z) => (z.pri_prichodu && !(z.prichod_videli || []).includes(ja())
        && zFronty(fr, 'zapisnikPrichodVideno').some((p) => (p.args.idy || []).includes(z.id))
        ? { ...z, prichod_videli: [...(z.prichod_videli || []), ja()] } : z))
      // „vyskočilo při odchodu“ bez signálu stejně (db/040)
      .map((z) => (z.pri_odchodu && !(z.odchod_videli || []).includes(ja())
        && zFronty(fr, 'zapisnikOdchodVideno').some((p) => (p.args.idy || []).includes(z.id))
        ? { ...z, odchod_videli: [...(z.odchod_videli || []), ja()] } : z)),
    // Prodej QR a voucherů (db/057): zapsané, zrušené i vyúčtované bez signálu se ukáže hned
    prodeje: (v, fr) => podleId(v, fr, 'ulozProdej', null, (p) => ({ osoba_id: ja(), komu: null, zapsal: ja(), zapsano: p.cas,
      vyuctovano: d.ja?.role === 'spravce' && (p.args.osoba_id || ja()) === ja() ? p.cas : null, vyuctoval: null, zruseno: null, zrusil: null }))
      .map((x) => {
        const z = zFronty(fr, 'zrusProdej').find((p) => p.args.id === x.id);
        const u = zFronty(fr, 'vyuctujProdeje').filter((p) => p.args.idy.includes(x.id)).at(-1);
        return { ...x, ...(z && !x.zruseno ? { zruseno: z.cas, zrusil: ja(), zruseno_proc: z.args.proc, vFronte: true } : {}),
          ...(u ? { vyuctovano: u.args.zpet ? null : u.cas, vyuctoval: u.args.zpet ? null : ja(), vFronte: true } : {}) };
      })
      .sort((a, b) => sestupne('den')(a, b) || sestupne('zapsano')(a, b)),
    voucheryProdane: (v, fr) => [...v, ...zFronty(fr, 'ulozProdej').flatMap((p) => (p.args.cisla || []).map((cislo) => ({ druh: p.args.druh, cislo })))],
    prodejeZbyva: (v, fr) => v.map((x) => ({ ...x, prodano: x.prodano + zFronty(fr, 'ulozProdej').filter((p) => p.args.druh === x.druh)
      .reduce((a, p) => a + (p.args.kusu || 1), 0) })),
    // Podněty (db/056): napsané bez signálu jsou hned vidět, stejně změna stavu a „odpověď viděl“
    podnety: (v, fr) => podleId(v, fr, 'ulozPodnet', 'smazPodnet', (p) => ({ osoba_id: ja(), soukromy: false, stav: 'novy', odpoved: null, vyridil: null,
      vyrizeno: null, videl_autor: null, vytvoreno: p.cas, upraveno: p.cas }))
      .map((x) => {
        const zmeny = zFronty(fr, 'zmenPodnet').filter((p) => p.args.id === x.id).map((p) => p.args.zmeny);
        return zmeny.length ? Object.assign({ ...x, vFronte: true }, ...zmeny) : x;
      })
      .map((x) => (x.osoba_id === ja() && x.vyrizeno && !x.videl_autor && zFronty(fr, 'podnetVideno').length
        ? { ...x, videl_autor: zFronty(fr, 'podnetVideno').at(-1).cas } : x))
      .sort(sestupne('vytvoreno')),
    dily: (v, fr) => podleId(v, fr, 'ulozDil', null, () => ({ aktivni: true }))
      .map((x) => {
        const moje = zFronty(fr, 'skladPohyb').filter((p) => p.args.dil === x.id);
        if (!moje.length) return x;
        return { ...x, skladem: moje.reduce((s, p) => stavPoPohybu(s, p.args), Number(x.skladem || 0)), vFronte: true };
      }),
    // Chemie (db/041): pohyby bez signálu se ukážou hned (přehled spotřeby i inventura)
    pohybyChemie: (v, fr) => [...zFronty(fr, 'skladPohyb').filter((p) => !v.some((x) => x.id === p.args.pohyb_id)).map((p) => ({
      id: p.args.pohyb_id, dil_id: p.args.dil, druh: p.args.druh || null, zmena: p.args.zmena ?? 0, stav_po: null, poznamka: p.args.poznamka,
      zapsal: ja(), zapsano: p.cas, vFronte: true })), ...v].sort(sestupne('zapsano')),
    zarizeni: (v, fr) => podleId(v, fr, 'ulozZarizeni', null, () => ({ aktivni: true })).filter((z) => z.aktivni !== false
      && !zFronty(fr, 'smazZarizeni').some((p) => p.args.id === z.id)),
    vodomer: (v, fr) => meridloZFronty(v, fr, 'ulozVodomer', 'smazVodomer'),
    bouda: (v, fr) => meridloZFronty(v, fr, 'ulozBoudu', null),
    posypy: (v, fr) => podleId(v, fr, 'zapisPosyp', 'zrusPosyp', () => ({ zapsal: ja() })).sort(sestupne('kdy')),
    // Test úniku vody (db/044): u vodoměru bývá slabý signál – rozběhnutý i hotový test se ukáže hned
    testyUniku: (v, fr) => podleId(v, fr, 'ulozTestUniku', 'smazTestUniku', () => ({ zapsal: ja(), ukoncil: null, boxy_staly: null, poznamka: null }))
      .sort(sestupne('zacatek')),
    dochazka: (v, fr, [kdo, od, do_]) => {
      if (kdo !== 'vse' && kdo !== ja()) return v;
      let vysl = [...v];
      for (const p of zFronty(fr, 'dochazkaAkce')) {
        const cas = p.args.cas;
        const den = dnesISO(new Date(cas));
        if ((od && den < od) || (do_ && den > do_)) continue;
        const otevreny = vysl.filter((u) => u.osoba_id === ja() && !u.odchod).sort(sestupne('prichod'))[0];
        if (p.args.akce === 'prichod' && !otevreny) {
          vysl.push({ id: `fronta-${p.id}`, osoba_id: ja(), den, prichod: cas, odchod: null, odeslano: {}, vFronte: true });
        } else if (p.args.akce === 'odchod' && otevreny) {
          vysl = vysl.map((u) => (u === otevreny ? { ...u, odchod: cas, vFronte: true } : u));
        }
      }
      return vysl.sort(sestupne('prichod'));
    },
    // Důvod přetažení (db/058) napsaný bez signálu je hned vidět.
    pretazeni: (v, fr) => v.map((x) => {
      const p = zFronty(fr, 'pretazeniDuvod').filter((y) => x.osoba_id === ja() && y.args.den === x.den).at(-1);
      return p ? { ...x, duvod: p.args.duvod, vFronte: true } : x;
    }),
    // Zálohy na výplatu (db/027) zapsané bez signálu se ukážou hned.
    zalohy: (v, fr, [kdo, od, do_]) => podleId(v, fr, 'ulozZalohu', 'smazZalohu',
      (p) => ({ poznamka: null, vyplaceno: false, zapsal: ja(), zapsano: p.cas, zmenil: null, zmeneno: null }),
      (z) => (kdo === 'vse' || z.osoba_id === kdo) && mezi(z.den, od, do_))
      .sort((a, b) => sestupne('den')(a, b) || sestupne('zapsano')(a, b)),
  };
  function prekryj(klic, v) {
    if (!Array.isArray(v)) return v;
    const fronta = nacti('mycka.fronta', []).filter((p) => !p.kdo || p.kdo === d.ja?.id);
    if (!fronta.length) return v;
    const [rodina, ...par] = klic.split('.');
    const f = PREKRYTI[rodina];
    return f ? f(v, fronta, par) : v;
  }

  // Otevření appky na slabém signálu (Michal 19. 12.: „trvalo to fakt hodně dlouho a na několikrát“): když databáze
  // neodpoví do 4 s a v telefonu je uložená kopie, první obrazovka se ukáže z kopie s pruhem „Bez signálu“. U dalších
  // čtení se pak čeká už jen krátce, ať se čekání nesčítá. Až opožděné odpovědi dorazí, uloží se a appka si obrazovku
  // načte znovu sama (priDohnani). Platí jen do první obrazovky: potom se na databázi čeká jako vždy, aby se po zápisu
  // (příchod, úkon…) neukázal starý stav.
  const VYPRSELO = Symbol('databáze neodpověděla včas');
  let pomaluDo = 0;
  let startuje = true;
  let opozdene = 0;         // kolik odpovědí ještě jde, i když je obrazovka už z kopie
  let dorazilo = false;     // aspoň jedna z nich dorazila
  let dohnat = null;
  const zkusDohnat = () => {
    if (startuje || opozdene || !dorazilo) return;
    dorazilo = false;
    dohnat?.();
  };
  d.priDohnani = (f) => { dohnat = f; };
  d.nastartovano = () => { if (startuje) { startuje = false; zkusDohnat(); } };
  function pozdeji(slib) {
    opozdene += 1;
    slib.then(() => { dorazilo = true; }, () => {}).finally(() => { opozdene -= 1; zkusDohnat(); });
  }
  async function doLimitu(slib) {
    if (!startuje) return slib;
    let casovac;
    const limit = new Promise((ok) => { casovac = setTimeout(ok, Date.now() < pomaluDo ? 700 : 4000, VYPRSELO); });
    try {
      const v = await Promise.race([slib, limit]);
      if (v === VYPRSELO) { pomaluDo = Date.now() + 30e3; slib.catch(() => {}); } else pomaluDo = 0;
      return v;
    } finally {
      clearTimeout(casovac);
    }
  }

  // Doplňkové čtení, které se do telefonu neukládá: když síť neodpoví včas, chová se jako bez signálu (nezdrží obrazovku).
  async function bezKopie(fn) {
    const slib = fn();
    const v = await doLimitu(slib);
    if (v === VYPRSELO) { pozdeji(slib); throw new ChybaSite(); }
    return v;
  }

  // Supabase vrátí najednou nejvýš 1000 řádků a nic neřekne. Co jich časem může mít víc (motohodiny a platby z A5 přibývají
  // každý den), se dočte po tisících – jinak by potichu chyběly nejnovější nebo nejstarší dny (kontrola 23. 12. 2026).
  // Dotaz musí mít jednoznačné řazení, ať se řádky mezi stránkami neopakují ani neztratí.
  async function vsechny(tabulka, dotaz) {
    const out = [];
    for (let posun = 0; posun < 50000; posun += 1000) {
      const davka = await sb.select(tabulka, `${dotaz}&limit=1000&offset=${posun}`);
      out.push(...(davka || []));
      if (!davka || davka.length < 1000) break;
    }
    return out;
  }

  // Čtení: ze sítě, bez signálu z uložené kopie (případně náhrady); čekající zápisy se promítnou vždy.
  let citac = 0;
  const ulozeno = new Map();   // klíč → kolikáté čtení je v telefonu uložené (pozdě došlá stará odpověď novější nepřepíše)
  async function cti(klic, fn) {
    let v;
    const kolikate = ++citac;
    const zeSite = (async () => {
      const x = await fn();
      if (kolikate > (ulozeno.get(klic) || 0)) { ulozeno.set(klic, kolikate); ulozKopii(klic, x); }
      return x;
    })();
    try {
      v = await doLimitu(zeSite);
      if (v === VYPRSELO) {
        const kopie = nacti(`mycka.cache.${klic}`) ?? nahrada(klic);
        if (kopie != null) { pozdeji(zeSite); d.offline = true; oznam(); return prekryj(klic, kopie); }
        v = await zeSite;   // v telefonu nic uloženého není: počkat na databázi
      }
      d.offline = false;
    } catch (e) {
      if (!(e instanceof ChybaSite)) throw e;
      d.offline = true;
      oznam();
      v = nacti(`mycka.cache.${klic}`) ?? nahrada(klic);
      if (v == null) throw e;
    }
    return prekryj(klic, v);
  }

  // Zápisy, které umí počkat na signál.
  const ZAPISY = {
    ulozOdecty: (radky) => sb.insert('odecet', radky, { upsert: true, naKonfliktu: 'misto_id,datum' }),
    ulozZaznam: (z) => sb.insert('zaznam', z, { upsert: true, naKonfliktu: 'id', ignorovat: true }),
    ulozUkol: (u) => sb.insert('ukol', u, { upsert: true, naKonfliktu: 'id', ignorovat: true }),
    zmenUkol: ({ id, zmeny }) => sb.update('ukol', `id=eq.${id}`, zmeny),
    ulozRutinu: (z) => sb.insert('rutina_zapis', z, { upsert: true, naKonfliktu: 'den,polozka_id,misto_id' }),
    ulozDenRutiny: (r) => sb.insert('rutina_den', r, { upsert: true, naKonfliktu: 'den' }),
    smazRutinu: ({ den, polozka_id, misto_id }) =>
      sb.delete('rutina_zapis', `den=eq.${den}&polozka_id=eq.${polozka_id}&misto_id=eq.${misto_id}`),
    dochazkaAkce: ({ akce, cas }) => sb.rpc('dochazka_akce', { akce, cas }),
    dochazkaDuvod: ({ duvod }) => sb.rpc('dochazka_duvod', { duvod }),   // jen zápisy čekající ze starší verze
    pretazeniDuvod: ({ den, duvod }) => sb.rpc('pretazeni_duvod', { p_den: den, p_duvod: duvod }),
    ulozZalohu: (z) => sb.insert('vyplata_zaloha', z, { upsert: true, naKonfliktu: 'id' }),
    smazZalohu: ({ id }) => sb.delete('vyplata_zaloha', `id=eq.${id}`),
    zapisPosyp: (p) => sb.insert('posyp', p, { upsert: true, naKonfliktu: 'id', ignorovat: true }),
    vypniZarizeni: (o) => sb.insert('odstavka', o, { upsert: true, naKonfliktu: 'id', ignorovat: true }),
    zapniZarizeni: ({ id, konec }) => sb.update('odstavka', `id=eq.${id}`, { konec }),
    upravOdstavku: ({ id, zmeny }) => sb.update('odstavka', `id=eq.${id}`, zmeny),
    pridejNakup: (n) => sb.insert('nakup', n, { upsert: true, naKonfliktu: 'id', ignorovat: true }),
    zmenNakup: ({ id, zmeny }) => sb.update('nakup', `id=eq.${id}`, zmeny),
    // sklad_zapis (db/041) umí i druh / spočítáno / cenu; starší zápisy ve frontě telefonů je nemají (= jako dřív)
    skladPohyb: ({ dil, zmena, poznamka, pohyb_id, druh, spocitano, cena }) => sb.rpc('sklad_zapis', {
      dil, zmena: zmena ?? null, poznamka, pohyb_id, ...(druh ? { druh } : {}), ...(spocitano != null ? { spocitano } : {}), ...(cena != null ? { cena } : {}) }),
    ulozZarizeni: (z) => sb.insert('zarizeni', z, { upsert: true, naKonfliktu: 'id' }),
    smazZarizeni: ({ id }) => sb.update('zarizeni', `id=eq.${id}`, { aktivni: false }),
    ulozVodomer: (o) => sb.insert('meridlo_odecet', o, { upsert: true, naKonfliktu: 'meridlo,datum' }),
    ulozBoudu: (o) => sb.insert('meridlo_odecet', o, { upsert: true, naKonfliktu: 'meridlo,datum' }),
    ulozTestUniku: (t) => sb.insert('vodomer_test', t, { upsert: true, naKonfliktu: 'id' }),
    smazTestUniku: ({ id }) => sb.delete('vodomer_test', `id=eq.${id}`),
    smazVodomer: ({ id }) => sb.delete('meridlo_odecet', `id=eq.${id}`),
    smazNakup: ({ id }) => sb.delete('nakup', `id=eq.${id}`),
    zrusPosyp: ({ id }) => sb.delete('posyp', `id=eq.${id}`),
    ulozKontakt: (k) => sb.insert('kontakt', k, { upsert: true, naKonfliktu: 'id' }),
    smazKontakt: ({ id }) => sb.delete('kontakt', `id=eq.${id}`),
    ulozZapisnik: (z) => sb.insert('zapisnik', z, { upsert: true, naKonfliktu: 'id' }),
    odlozitUkon: (radky) => sb.insert('odklad', radky, { upsert: true, naKonfliktu: 'id', ignorovat: true }),
    zrusitOdklad: ({ ids }) => sb.delete('odklad', `id=in.(${ids.join(',')})`),
    smazZapisnik: ({ id }) => sb.delete('zapisnik', `id=eq.${id}`),
    zapisnikHotovo: ({ id, hotovo, kdy }) => sb.rpc('zapisnik_hotovo', { p_id: id, p_hotovo: hotovo, p_kdy: kdy || null }),
    zapisnikPrichodVideno: ({ idy }) => sb.rpc('zapisnik_prichod_videno', { p_idy: idy }),
    zapisnikOdchodVideno: ({ idy }) => sb.rpc('zapisnik_odchod_videno', { p_idy: idy }),
    ulozPodnet: (p) => sb.insert('podnet', p, { upsert: true, naKonfliktu: 'id', ignorovat: true }),
    zmenPodnet: ({ id, zmeny }) => sb.update('podnet', `id=eq.${id}`, zmeny),
    smazPodnet: ({ id }) => sb.delete('podnet', `id=eq.${id}`),
    podnetVideno: () => sb.rpc('podnet_videno', {}),
    ulozProdej: (p) => sb.insert('prodej', p, { upsert: true, naKonfliktu: 'id', ignorovat: true }),
    zrusProdej: ({ id, proc }) => sb.rpc('prodej_zrus', { p_id: id, p_proc: proc || null }),
    vyuctujProdeje: ({ idy, zpet }) => sb.rpc('prodeje_vyuctuj', { p_idy: idy, p_zpet: !!zpet }),
    ulozDil: (x) => sb.insert('dil', x, { upsert: true, naKonfliktu: 'id' }),
    ulozSmenu: (s) => sb.insert('smena', s, { upsert: true, naKonfliktu: 'id' }),
    smazSmenu: ({ id }) => sb.delete('smena', `id=eq.${id}`),
    ulozAkci: (a) => sb.insert('akce', a, { upsert: true, naKonfliktu: 'id' }),
    smazAkci: ({ id }) => sb.delete('akce', `id=eq.${id}`),
    ulozTrzbu: (t) => sb.insert('trzba', t, { upsert: true, naKonfliktu: 'rok,mesic' }),
    ulozNaklad: (n) => sb.insert('naklad', n, { upsert: true, naKonfliktu: 'id' }),
    smazNaklad: ({ id }) => sb.delete('naklad', `id=eq.${id}`),
    ulozOdvoz: (o) => sb.insert('banka_odvoz', o, { upsert: true, naKonfliktu: 'id' }),
    smazOdvoz: ({ id }) => sb.delete('banka_odvoz', `id=eq.${id}`),
    ulozRimKalibraci: (k) => sb.insert('rim_kalibrace', k, { upsert: true, naKonfliktu: 'id', ignorovat: true }),
    ulozRimMichani: (m) => sb.insert('rim_michani', m, { upsert: true, naKonfliktu: 'id', ignorovat: true }),
    smazRimKalibraci: ({ id }) => sb.delete('rim_kalibrace', `id=eq.${id}`),
    smazRimMichani: ({ id }) => sb.delete('rim_michani', `id=eq.${id}`),
    ulozPanelOdecet: (o) => sb.insert('panel_odecet', o, { upsert: true, naKonfliktu: 'id' }),
    smazPanelOdecet: ({ id }) => sb.delete('panel_odecet', `id=eq.${id}`),
  };

  async function zapis(typ, args) {
    try {
      const v = await ZAPISY[typ](args);
      d.offline = false;
      return v;
    } catch (e) {
      if (!(e instanceof ChybaSite)) throw e;
      const fronta = nacti('mycka.fronta', []);
      fronta.push({ id: uuid(), typ, args, cas: new Date().toISOString(), kdo: d.ja?.id || null });
      uloz('mycka.fronta', fronta);
      d.offline = true;
      oznam();
      return { vFronte: true };
    }
  }

  // Čekající zápisy toho, kdo je přihlášený: na sdíleném telefonu se příchod jednoho člověka nesmí odeslat za druhého.
  const moje = (p) => !p.kdo || p.kdo === d.ja?.id;
  const mojeFronta = () => nacti('mycka.fronta', []).filter(moje);
  const SAMOCINNE = new Set(['ulozDenRutiny', 'podnetVideno', 'zapisnikPrichodVideno', 'zapisnikOdchodVideno']);   // nikdo je nedělal rukou
  const POKUSU = 20;   // chyba 500: zkouší se asi 10 minut, pak zápis přejde mezi nepřijaté a nezdržuje ostatní
  let synchronizuji = false;
  d.fronta = {
    pocet: () => mojeFronta().length + nacti('mycka.fronta.fotky', []).length,
    // Zápisy, které server nepřijal. Appka je ukáže nahoře (neodeslane.js), ať se žádný neztratí potichu.
    chyby: () => nacti('mycka.fronta.chyby', []).filter(moje),
    zahodChybu(id) { uloz('mycka.fronta.chyby', nacti('mycka.fronta.chyby', []).filter((p) => p.id !== id)); oznam(); },
    async zkusChybuZnovu(id) {
      const chyby = nacti('mycka.fronta.chyby', []);
      const p = chyby.find((x) => x.id === id);
      if (!p || !ZAPISY[p.typ]) return;
      const { chyba, pokusu, ...polozka } = p;
      uloz('mycka.fronta', [...nacti('mycka.fronta', []), polozka]);
      uloz('mycka.fronta.chyby', chyby.filter((x) => x.id !== id));
      await d.fronta.odesli();
    },
    async odesli() {
      if (synchronizuji || !d.ja) return;
      synchronizuji = true;
      try {
        // Nejdřív fotky pořízené bez signálu, ať zápisy, které na ně odkazují, mají hned obrázek.
        let fotky = nacti('mycka.fronta.fotky', []);
        while (fotky.length) {
          const cesta = fotky[0];
          const blob = await fotkaZFronty(cesta);
          if (blob) {
            try {
              await sb.nahraj('fotky', cesta, blob);
            } catch (e) {
              if (e instanceof ChybaSite) break;
              // Už nahraná (odpověď se předtím ztratila) není chyba.
              if (!/exist|duplicate/i.test(e.message)) {
                if (e.status === 401) break;   // přihlášení vypršelo: počká na nové přihlášení
                uloz('mycka.fronta.chyby', [...nacti('mycka.fronta.chyby', []),
                  { id: uuid(), typ: 'fotka', args: { cesta }, cas: new Date().toISOString(), kdo: d.ja?.id || null, chyba: e.message }]);
              }
            }
          }
          await smazFotku(cesta);
          fotky = nacti('mycka.fronta.fotky', []).filter((c) => c !== cesta);
          uloz('mycka.fronta.fotky', fotky);
        }
        if (fotky.length) { d.offline = true; return; }
        let fronta = mojeFronta();
        while (fronta.length) {
          const polozka = fronta[0];
          try {
            await ZAPISY[polozka.typ](polozka.args);
          } catch (e) {
            // Bez signálu, výpadek databáze nebo vypršelé přihlášení: zápis zůstane ve frontě a zkusí se znovu.
            if (e instanceof ChybaSite || e.status === 401) break;
            const pokusu = (polozka.pokusu || 0) + 1;
            if (e.status >= 500 && pokusu < POKUSU) {
              uloz('mycka.fronta', nacti('mycka.fronta', []).map((p) => (p.id === polozka.id ? { ...p, pokusu } : p)));
              break;
            }
            // Docházka už zapsaná (např. dvojí odeslání) není chyba.
            if (!/už je zapsan/i.test(e.message) && !SAMOCINNE.has(polozka.typ)) {
              uloz('mycka.fronta.chyby', [...nacti('mycka.fronta.chyby', []), { ...polozka, chyba: e.message }]);
            }
          }
          uloz('mycka.fronta', nacti('mycka.fronta', []).filter((p) => p.id !== polozka.id));
          fronta = mojeFronta();
        }
        d.offline = fronta.length > 0;
      } finally {
        synchronizuji = false;
        oznam();
      }
    },
  };
  d.priZmene = (f) => { posluchaci.add(f); return () => posluchaci.delete(f); };

  // ---------- Přihlášení ----------
  // d.zprava: proč přihlášený do appky nesmí (žádost čeká, přístup skončil) – ukáže se na přihlášení.
  // d.cekani: telefon brigádníka bez hesla čeká na schválení ({ stav: 'ceka', kod }) nebo na prodloužení
  // ({ stav: 'konec', platnost_do }) – přihlášení si nechá, appka se otevře sama, jakmile správce rozhodne.
  d.obnovit = async () => {
    const r = sb.relace();
    if (!r) { d.ja = null; d.cekani = null; return null; }
    const zeSite = obnovitZeSite(r);
    if (!d.ja) return zeSite;   // telefon ještě nikoho nezná: počkat na databázi
    const ja = await doLimitu(zeSite);
    if (ja !== VYPRSELO) return ja;
    pozdeji(zeSite);
    d.offline = true;
    return d.ja;
  };
  const obnovitZeSite = async (r) => {
    try {
      const [ja] = await sb.select('osoba', `select=id,jmeno,email,role,aktivni,heslo_zmeneno,opravneni,oblasti,platnost_do,upozorneni,ai_chat&id=eq.${r.user.id}`);
      d.zprava = null;
      d.cekani = null;
      if (ja?.aktivni && skoncilPristup(ja)) {
        if (bezHesla(ja)) d.cekani = { stav: 'konec', jmeno: ja.jmeno, platnost_do: ja.platnost_do };
        else d.zprava = zpravaKonec(ja);
      } else if (!ja) {
        const [z] = await sb.select('zadost', `select=typ,kod,jmeno,do_kdy&id=eq.${r.user.id}`);
        if (z?.typ === 'brigada') d.cekani = { stav: 'ceka', jmeno: z.jmeno, kod: z.kod, do_kdy: z.do_kdy };
        else if (z) d.zprava = ZPRAVA_CEKA;
      }
      d.ja = ja && ja.aktivni && !skoncilPristup(ja) ? ja : null;
      uloz('mycka.ja', d.ja);
      if (!d.ja && !d.cekani) await sb.odhlasit();
    } catch (e) {
      if (e instanceof ChybaSite) d.offline = true;
      else { d.ja = null; d.cekani = null; }
    }
    return d.ja;
  };
  // Přístup skončil během používání: telefon brigádníka bez hesla se neodhlásí, počká na prodloužení.
  d.cekatNaProdlouzeni = () => {
    d.cekani = { stav: 'konec', jmeno: d.ja?.jmeno, platnost_do: d.ja?.platnost_do };
    d.ja = null;
    uloz('mycka.ja', null);
  };
  // Brigáda bez hesla: server založí přihlášení jen pro tenhle telefon a pošle ho rovnou sem.
  d.pozadatBrigadu = async ({ jmeno, poznamka, do_kdy = null }) => {
    const v = await sb.funkce('sprava-lidi', { akce: 'brigada', jmeno, poznamka, do_kdy });
    sb.prijmiRelaci(v.relace);
    d.cekani = { stav: 'ceka', jmeno, kod: v.kod, do_kdy };
    return v;
  };
  d.prihlasit = async (email, heslo) => {
    await sb.prihlasit(email, heslo);
    const ja = await d.obnovit();
    if (!ja) { await sb.odhlasit(); throw new ChybaApi(d.zprava || 'Tenhle účet v aplikaci není. Ozvi se Michalovi.'); }
    return ja;
  };
  // Žádost o přístup (bez přihlášení): účet s vlastním heslem vznikne hned, do appky pustí až správce.
  d.poslatZadost = (z) => sb.funkce('sprava-lidi', { akce: 'zadost', ...z });
  // oznámení v telefonu patří odhlášenému – vypnout, dokud ještě platí přihlášení (ať nechodí dalšímu, kdo se tu přihlásí)
  d.odhlasit = async () => { await vypnoutOznameni(d).catch(() => {}); await sb.odhlasit(); d.ja = null; d.cekani = null; uloz('mycka.ja', null); };
  d.nastavitHeslo = async (heslo) => {
    await sb.zmenitHeslo(heslo);
    await sb.rpc('heslo_nastaveno');
    d.ja = { ...d.ja, heslo_zmeneno: true };
    uloz('mycka.ja', d.ja);
  };
  // Změna vlastního hesla kdykoli (Michal 29. 11.): nejdřív ověřit současné heslo, aby ho nezměnil kdokoli s odemčeným telefonem.
  d.zmenitHeslo = async (stare, nove) => {
    try {
      await sb.prihlasit(d.ja.email, stare);
    } catch (e) {
      if (e instanceof ChybaSite) throw e;
      throw new ChybaApi('Současné heslo nesedí.', 400);
    }
    await d.nastavitHeslo(nove);
  };

  // ---------- Čtení ----------
  d.zaklad = () => cti('zaklad', async () => {
    const [mista, plany, rutina, nastaveni, osoby] = await Promise.all([
      sb.select('misto', 'select=*&order=poradi'),
      sb.select('plan', 'select=*&order=poradi'),
      sb.select('rutina_polozka', 'select=*&order=poradi'),
      sb.select('nastaveni', 'select=*'),
      // Zaměstnanec dostane jen jména (podpisy), e-maily ostatních databáze vydá jen správci.
      d.ja?.role === 'spravce' ? sb.select('osoba', 'select=id,jmeno,role,aktivni,email,opravneni,oblasti,platnost_do,ai_chat&order=jmeno') : sb.rpc('lide'),
    ]);
    return { mista, plany, rutina, nastaveni: Object.fromEntries(nastaveni.map((n) => [n.klic, n.hodnota])), osoby };
  });
  d.odecty = ({ od } = {}) => cti(`odecty.${od || ''}`, () =>
    vsechny('odecet', `select=misto_id,datum,mth,zapsal,fotky,zdroj&order=datum,misto_id${od ? `&datum=gte.${od}` : ''}`));
  d.posledni = () => cti('posledni', () => sb.select('plan_posledni', 'select=*'));
  // Odložit servisní úkon na vybraných místech o dny / motohodiny (jen správce, db/022) a zrušit odklad.
  d.odlozitUkon = ({ plan_id, mista, o_dni = null, o_mth = null, duvod = null }) =>
    zapis('odlozitUkon', mista.map((misto_id) => ({ id: uuid(), plan_id, misto_id, o_dni, o_mth, duvod })));
  d.zrusitOdklad = (ids) => zapis('zrusitOdklad', { ids });
  d.zaznamy = ({ limit = 60 } = {}) => cti(`zaznamy.${limit}`, () =>
    sb.select('zaznam', `select=*&order=datum.desc,zapsano.desc&limit=${limit}`));
  d.ukoly = ({ vsechny = false } = {}) => cti(`ukoly.${vsechny}`, () =>
    sb.select('ukol', `select=*&order=urgentni.desc,zalozeno.desc${vsechny ? '&limit=200' : '&stav=neq.hotovo'}`));
  d.rutina = (den) => cti(`rutina.${den}`, () => sb.select('rutina_zapis', `select=*&den=eq.${den}`));
  d.rutinaOd = (od, do_ = dnesISO()) => cti(`rutinaOd.${od}.${do_}`, () =>
    sb.select('rutina_zapis', `select=*&den=gte.${od}&den=lte.${do_}&order=den.desc,zapsano.asc`));
  // Kdo co v rutině odklikl za víc dní – jen den, položka, místo a kdo (Michal 11. 12.: kolik dní se položka nedělá
  // a kdo ji vynechal). Supabase vrátí najednou nejvýš 1000 řádků: po 14 dnech naráz (rutina má kolem 40 položek
  // za den), a kdyby se úsek nevešel, po tisících.
  d.rutinaOdkliky = (od, do_) => cti(`rutinaOdkliky.${od}.${do_}`, async () => {
    const usek = async (a, b) => {
      const out = [];
      for (let posun = 0; posun < 20000; posun += 1000) {
        const davka = await sb.select('rutina_zapis',
          `select=den,polozka_id,misto_id,zapsal&den=gte.${a}&den=lte.${b}&order=den.desc,polozka_id,misto_id&limit=1000&offset=${posun}`);
        out.push(...davka);
        if (davka.length < 1000) break;
      }
      return out;
    };
    const useky = [];
    for (let b = do_; b >= od; b = pridejDny(b, -14)) useky.push(usek(pridejDny(b, -13) < od ? od : pridejDny(b, -13), b));
    const radky = new Map();
    for (const r of (await Promise.all(useky)).flat()) radky.set(`${r.den}|${r.polozka_id}|${r.misto_id}`, r);
    return [...radky.values()];
  });
  // Kdo z týmu byl který den v práci (jen den a člověk, db/045): rutina podle toho všem stejně ukáže, kdo co vynechal.
  d.rutinaVPraci = (od, do_) => cti(`rutinaVPraci.${od}.${do_}`, () => sb.rpc('rutina_v_praci', { p_od: od, p_do: do_ }));
  // Dny rutiny (záznam každého dne s razítkem dokončení).
  d.rutinaDny = (od, do_) => cti(`rutinaDny.${od}.${do_}`, () =>
    sb.select('rutina_den', `select=*&den=gte.${od}&den=lte.${do_}&order=den.desc`));
  d.rutinaDen = async (den) => (await cti(`rutinaDen.${den}`, () => sb.select('rutina_den', `select=*&den=eq.${den}`)))?.[0] ?? null;
  d.rutinaPrvniDen = async () => (await cti('rutinaPrvniDen', () => sb.select('rutina_den', 'select=den&order=den.asc&limit=1')))?.[0]?.den ?? null;
  d.dochazka = ({ osoba_id, od, do_ } = {}) => cti(`dochazka.${osoba_id || 'vse'}.${od}${do_ ? `.${do_}` : ''}`, () =>
    sb.select('dochazka', `select=*&den=gte.${od}${do_ ? `&den=lte.${do_}` : ''}&order=prichod.desc${osoba_id ? `&osoba_id=eq.${osoba_id}` : ''}`));
  // Sazby: správce všech, ostatní jen svou (výplata pro každého, db/027).
  d.sazby = () => cti('sazby', () => sb.select('osoba_sazba', 'select=*'));
  // Zálohy na výplatu s datem (db/027): správce všech, ostatní jen svoje.
  d.zalohyVyplaty = ({ osoba_id, od, do_ } = {}) => cti(`zalohy.${osoba_id || 'vse'}.${od || ''}.${do_ || ''}`, () =>
    sb.select('vyplata_zaloha', `select=*${od ? `&den=gte.${od}` : ''}${do_ ? `&den=lte.${do_}` : ''}`
      + `${osoba_id ? `&osoba_id=eq.${osoba_id}` : ''}&order=den.desc,zapsano.desc`));
  // Otevřené závady nahlášené zákazníky (veřejná aplikace volá nahlasit_zavadu). Bez signálu null – zkusí se příště.
  d.zakaznickaHlaseni = async () => {
    try {
      return await sb.select('ukol', 'select=*&od_zakaznika=is.true&stav=neq.hotovo&order=zalozeno.desc&limit=20');
    } catch {
      return null;
    }
  };
  // Upozornění z webu (nové firmy, noví členové Klubu): databáze vydá jen druhy, které má člověk zapnuté. Bez signálu null.
  d.upozorneni = async ({ dni = 3 } = {}) => {
    try {
      const od = new Date(Date.now() - dni * 86400000).toISOString();
      return await sb.select('upozorneni', `select=*&vytvoreno=gte.${od}&order=vytvoreno.desc&limit=100`);
    } catch {
      return null;
    }
  };
  // Co mi má chodit (každý sám za sebe): ['firma', 'klub'].
  d.nastavUpozorneni = async (druhy) => {
    const v = await sb.rpc('nastav_moje_upozorneni', { druhy });
    const nove = Array.isArray(v) ? v : druhy;
    if (d.ja) { d.ja = { ...d.ja, upozorneni: nove }; uloz('mycka.ja', d.ja); }
    return nove;
  };
  // Oznámení v telefonu (Michal 1. 12.: „zapínací podle směn i úplně“): server webu pošle upozornění i do telefonu
  // (Web Push), i při zavřené appce. Klíč serveru je veřejný; zapnutí, vypnutí a zkouška jdou s tokenem přihlášení.
  let klicOznameni = null;
  d.klicOznameni = async () => {
    if (klicOznameni) return klicOznameni;
    let r;
    try { r = await fetch(WEB_OZNAMENI, { cache: 'no-store' }); } catch { throw new ChybaSite(); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.klic) throw new ChybaApi(j.error || `Server webu neodpověděl (${r.status}).`, r.status);
    klicOznameni = j.klic;
    return klicOznameni;
  };
  d.oznameni = async (akce, dalsi = {}) => {
    const token = await sb.token();
    if (!token) throw new ChybaApi('Nejsi přihlášený.', 401);
    let r;
    try {
      r = await fetch(WEB_OZNAMENI, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ akce, ...dalsi }),
      });
    } catch { throw new ChybaSite(); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) throw new ChybaApi(j.error || `Server webu neodpověděl (${r.status}).`, r.status);
    return j;
  };
  // Původní hlášení s kontaktem na zákazníka – databáze ho vydá jen správci.
  d.hlaseniKUkolu = (ukol_id) => cti(`hlaseni.${ukol_id}`, () => sb.select('hlaseni', `select=*&ukol_id=eq.${ukol_id}&order=prijato`));
  d.pocasi = nactiPocasi;
  d.provoz = nactiProvoz;
  d.navstevnost = nactiNavstevnost;
  d.provozPocasi = nactiProvozPocasi;
  // Stav počítadel panelu myčky (jen správce – databáze ho nikomu jinému nevydá).
  d.panelOdecty = () => cti('panelOdecty', () => sb.select('panel_odecet', 'select=*&order=cas.desc&limit=500'));
  d.ulozPanelOdecet = (o) => zapis('ulozPanelOdecet', { ...o, id: o.id || uuid() });
  d.smazPanelOdecet = (id) => zapis('smazPanelOdecet', { id });
  // Sud RIMu: kalibrace refraktometrem a dolité kanystry (zapisuje každý ze směny, čas z telefonu – i bez signálu).
  // Zápisy, které čekají v telefonu na signál, se počítají hned (jinak by appka radila míchat znovu).
  const sRimFrontou = (seznam, ulozit, smazat) => {
    const fronta = nacti('mycka.fronta', []);
    const smazane = new Set(fronta.filter((p) => p.typ === smazat).map((p) => p.args.id));
    const ids = new Set(seznam.map((x) => x.id));
    const cekajici = fronta.filter((p) => p.typ === ulozit && !ids.has(p.args.id))
      .map((p) => ({ objem: null, stupne: null, poznamka: '', ...p.args, zapsal: d.ja?.id, zapsano: p.cas, vFronte: true }));
    return [...cekajici, ...seznam].filter((x) => !smazane.has(x.id));
  };
  d.rimKalibrace = () => cti('rimKalibrace', () => sb.select('rim_kalibrace', 'select=*&order=cas.desc&limit=60'))
    .catch((e) => { if (e instanceof ChybaSite) return []; throw e; })
    .then((x) => sRimFrontou(x, 'ulozRimKalibraci', 'smazRimKalibraci'));
  d.rimMichani = () => cti('rimMichani', () => sb.select('rim_michani', 'select=*&order=cas.desc&limit=200'))
    .catch((e) => { if (e instanceof ChybaSite) return []; throw e; })
    .then((x) => sRimFrontou(x, 'ulozRimMichani', 'smazRimMichani'));
  d.ulozRimKalibraci = (k) => zapis('ulozRimKalibraci', { cas: new Date().toISOString(), ...k, id: k.id || uuid() });
  d.ulozRimMichani = (m) => zapis('ulozRimMichani', { cas: new Date().toISOString(), doliti: 25, ...m, id: m.id || uuid() });
  d.smazRimKalibraci = (id) => zapis('smazRimKalibraci', { id });
  d.smazRimMichani = (id) => zapis('smazRimMichani', { id });

  // ---------- Posyp ----------
  d.posypy = (od) => cti('posypy', () => sb.select('posyp', `select=*&kdy=gte.${od}&order=kdy.desc&limit=30`));
  d.zapisPosyp = async (p) => {
    const s = { id: uuid(), kdy: new Date().toISOString(), ...p };
    const v = await zapis('zapisPosyp', s);
    return { ...s, zapsal: d.ja?.id, vFronte: Boolean(v?.vFronte) };
  };
  d.zrusPosyp = (id) => zapis('zrusPosyp', { id });
  // Posyp dvakrát denně (db/033): stav dne (výzvy po příchodu a před odchodem, kdo je v práci), založit výzvu,
  // odložit („Později“ – připomene se v appce i do telefonu). Bez signálu nic nečeká ve frontě: výzvu založí další ťuknutí.
  d.posypDnes = () => sb.rpc('posyp_dnes', {});
  d.posypVyzvat = (slot, { teplota = null, duvod = null } = {}) => sb.rpc('posyp_vyzvat', { p_slot: slot, p_teplota: teplota, p_duvod: duvod });
  d.posypOdlozit = (slot, minut = 30) => sb.rpc('posyp_odlozit', { p_slot: slot, p_minut: minut });

  // ---------- Odstávky zařízení (box, vysavač, měnička mimo provoz → web a Klub) ----------
  // Zápisy bez signálu čekají ve frontě; dokud neodejdou, ukazují se tak, jako by už prošly.
  // Odstávka může být naplánovaná (začátek dopředu) a mít konec předem (na jak dlouho), viz db/028.
  d.odstavky = async () => {
    const seznam = await cti('odstavky', () => sb.select('odstavka', 'select=*&order=zacatek.desc&limit=60'))
      .catch((e) => { if (e instanceof ChybaSite) return []; throw e; });
    let vysl = [...seznam];
    for (const z of nacti('mycka.fronta', [])) {
      if (z.typ === 'vypniZarizeni') {
        if (!vysl.some((x) => x.id === z.args.id)) vysl.unshift({ ...z.args, zalozil: d.ja?.id, vFronte: true });
      } else if (z.typ === 'zapniZarizeni' || z.typ === 'upravOdstavku') {
        vysl = vysl.map((o) => (o.id === z.args.id ? upravenaOdstavka(o, z.typ === 'zapniZarizeni' ? { konec: z.args.konec } : z.args.zmeny) : o));
      }
    }
    return vysl;
  };
  // Jak bude odstávka vypadat po čekající změně (stejně jako v databázi: konec před začátkem = zrušená naplánovaná).
  const upravenaOdstavka = (o, zmeny) => {
    const n = { ...o, ...zmeny, vFronte: true };
    if (n.konec && Date.parse(n.konec) <= Date.now() + 5 * 60e3 && 'konec' in zmeny) {
      if (Date.parse(n.konec) < Date.parse(n.zacatek)) n.zacatek = n.konec;
      n.ukoncil = d.ja?.id;
    }
    return n;
  };
  d.vypniZarizeni = async ({ zarizeni, duvod = null, ukol_id = null, zacatek = null, konec = null }) => {
    const o = { id: uuid(), zarizeni, duvod: duvod || null, ukol_id, zacatek: zacatek || new Date().toISOString(), konec: konec || null };
    const v = await zapis('vypniZarizeni', o);
    return { ...o, zalozil: d.ja?.id, vFronte: Boolean(v?.vFronte) };
  };
  // Úprava důvodu, konce (na jak dlouho) nebo začátku naplánované odstávky (db/028).
  d.upravOdstavku = async (id, zmeny) => {
    const v = await zapis('upravOdstavku', { id, zmeny });
    return { vFronte: Boolean(v?.vFronte) };
  };
  d.zapniZarizeni = (id) => zapis('zapniZarizeni', { id, konec: new Date().toISOString() });

  // ---------- Kontakty, sklad, nákup, návody ----------
  d.kontakty = () => cti('kontakty', () => sb.select('kontakt', 'select=*&order=poradi,nazev'));
  // Id se tvoří v telefonu, aby zápis z fronty (bez signálu) nic nezdvojil.
  d.ulozKontakt = (k) => zapis('ulozKontakt', { ...k, id: k.id || uuid() });
  d.smazKontakt = (id) => zapis('smazKontakt', { id });

  // ---------- Zápisník (Michal 3. 12.): moje úkoly a poznámky a co mi ukázali ostatní, s připomínkou ----------
  // Uložená kopie je podle člověka (na sdíleném telefonu se zápisky nesmíchají). Odškrtnutí jde zvlášť (smí i ten,
  // komu je úkol ukázaný), úprava nese jen to, co mění autor – cizí odškrtnutí tak nepřepíše.
  d.zapisnik = () => cti(`zapisnik.${ja() || 'nikdo'}`, () => sb.select('zapisnik', 'select=*&order=vytvoreno.desc&limit=1000'));
  d.ulozZapisnik = (z) => zapis('ulozZapisnik', { id: z.id || uuid(), osoba_id: ja(), text: z.text, ukol: z.ukol !== false,
    viditelnost: z.viditelnost || 'ja', komu: z.viditelnost === 'vybrani' ? z.komu || [] : [], pripomenout: z.pripomenout || null,
    pri_prichodu: !!z.pri_prichodu, pri_odchodu: !!z.pri_odchodu });
  d.smazZapisnik = (id) => zapis('smazZapisnik', { id });
  d.zapisnikHotovo = (id, hotovo) => zapis('zapisnikHotovo', { id, hotovo: !!hotovo, kdy: new Date().toISOString() });
  // Připomínky při příchodu (Michal 7. 12.): tyhle už mi po ťuknutí PŘÍCHOD vyskočily (db/036).
  d.zapisnikPrichodVideno = (idy) => zapis('zapisnikPrichodVideno', { idy: [...new Set(idy || [])] });
  // Připomínky při odchodu (Michal 10. 12.): tyhle už mi po ťuknutí ODCHOD vyskočily (db/040).
  d.zapisnikOdchodVideno = (idy) => zapis('zapisnikOdchodVideno', { idy: [...new Set(idy || [])] });

  // ---------- Podněty ke zlepšení a nápady (Michal 19. 12., db/056): píše i vidí každý z týmu, i kdo s čím přišel;
  // soukromý (soukromy) pošle databáze jen správci a autorovi ----------
  d.podnety = () => cti(`podnety.${ja() || 'nikdo'}`, () => sb.select('podnet', 'select=*&order=vytvoreno.desc&limit=500'));
  d.ulozPodnet = (text, { soukromy = false } = {}) => zapis('ulozPodnet', { id: uuid(), text: String(text).trim(), soukromy: Boolean(soukromy) });
  // zmeny: autor { text } (jen u nového), správce { stav, odpoved }
  d.zmenPodnet = (id, zmeny) => zapis('zmenPodnet', { id, zmeny });
  d.smazPodnet = (id) => zapis('smazPodnet', { id });
  d.podnetVideno = () => zapis('podnetVideno', {});

  // ---------- Ohlasy z Instagramu a Facebooku (Michal 28. 12., db/061): jen majitel ----------
  // Nikdo jiný se od databáze nic nedozví (RLS) a appka mu tu část vůbec neukáže. V telefonu proto nezůstává žádná kopie, jen
  // poznámka, komu databáze ohlasy vydala (ať je položka v menu hned). Bez signálu nejde nic odeslat, fronta by odpověď zdržela.
  const KLIC_MAJITEL = 'mycka.majitel';
  Object.defineProperty(d, 'majitel', { get: () => d.ja?.role === 'spravce' && nacti(KLIC_MAJITEL) === ja() });
  const ctiOhlasy = async (dotaz) => {
    if (d.ja?.role !== 'spravce') return null;
    const [[napojeni], seznam] = await bezKopie(() => Promise.all([sb.select('ohlas_napojeni', 'select=*'), sb.select('ohlas', dotaz)]));
    uloz(KLIC_MAJITEL, napojeni ? ja() : null);
    return napojeni ? { napojeni, seznam } : null;
  };
  d.ohlasy = () => ctiOhlasy('select=*&stav=neq.stary&order=kdy.desc&limit=300');
  d.ohlasyCekaji = () => ctiOhlasy('select=id,sit,druh,kdy,stav&stav=in.(novy,odesila)&order=kdy.desc&limit=100').catch(() => null);
  d.ohlas = async (id) => (await sb.select('ohlas', `select=*&id=eq.${id}`))[0] || null;
  d.pripojMetu = (token, stranka = null) => sb.funkce('ohlasy', { akce: 'pripojit', token, ...(stranka ? { stranka } : {}) });
  d.odpojMetu = () => sb.funkce('ohlasy', { akce: 'odpojit' });
  d.klicClaude = (klic) => sb.funkce('ohlasy', { akce: 'claude', klic });
  d.stahniOhlasy = () => sb.funkce('ohlasy', { akce: 'stahni' });
  // videl: poslední zpráva, kterou má majitel na obrazovce; když mezitím přibyla další, nic neodejde a vrátí se { pribylo, ohlas }
  d.odpovedetOhlas = (id, text, { presto = false, videl = null } = {}) => sb.funkce('ohlasy', { akce: 'odpovedet', id, text, presto, videl });
  d.vyriditPozvanku = (id, prijmout) => sb.funkce('ohlasy', { akce: 'pozvanka', id, prijmout });
  d.navrhOhlasu = (id, { text = null, prani = null } = {}) => sb.funkce('ohlasy', { akce: 'navrh', id, text, prani });   // text: co majitel napsal nebo vybral
  d.vyridOhlas = (id, stav) => sb.rpc('ohlas_vyrid', { p_id: id, p_stav: stav });   // rucne | preskoceno | novy
  d.ohlasyVNoci = (ano) => sb.rpc('ohlasy_v_noci', { p_ano: Boolean(ano) });

  // ---------- Prodej QR a voucherů (Michal 19. 12., db/057): zaměstnanec vidí svoje, správce všechny ----------
  d.prodeje = () => cti(`prodeje.${ja() || 'nikdo'}`, () => sb.select('prodej', 'select=*&order=den.desc,zapsano.desc&limit=1000'));
  d.prodejeZbyva = () => cti('prodejeZbyva', () => sb.rpc('prodeje_zbyva', {}));
  // castka jen u QR (vouchery počítá databáze, telefon ji posílá kvůli zobrazení bez signálu); osoba_id jen když správce zapisuje za jiného
  // Čísla voucherů, která už někdo prodal (celý tým, bez jmen) – ať appka na stejné číslo upozorní hned při psaní.
  d.voucheryProdane = () => cti('voucheryProdane', () => sb.rpc('vouchery_prodane', {}));
  d.ulozProdej = ({ druh, kusu = 1, castka, platba = 'hotove', komu = null, cisla = [], den, osoba_id = null }) => {
    const c = druh === 'qr' ? [] : cisla.map(cisloVoucheru).filter(Boolean);
    return zapis('ulozProdej', { id: uuid(), druh, kusu, castka: Number(castka), platba, komu: String(komu || '').trim() || null,
      cisla: c.length ? c : null, den: den || dnesISO(), osoba_id: osoba_id || ja() });
  };
  d.zrusProdej = (id, proc = null) => zapis('zrusProdej', { id, proc });
  d.vyuctujProdeje = (idy, zpet = false) => zapis('vyuctujProdeje', { idy, zpet });

  d.dily = () => cti('dily', () => sb.select('dil', 'select=*&aktivni=is.true&order=nazev'));
  d.ulozDil = (x) => zapis('ulozDil', { ...x, id: x.id || uuid() });
  d.pohybyDilu = (id) => cti(`pohyby.${id}`, () => sb.select('sklad_pohyb', `select=*&dil_id=eq.${id}&order=zapsano.desc&limit=15`));
  // Pohyb na skladě; u chemie s druhem (db/041): { druh: 'prijem' | 'vydej' | 'inventura', spocitano, cena } – inventura nastaví spočítané.
  d.skladPohyb = (dil, zmena, poznamka = null, { druh = null, spocitano = null, cena = null } = {}) =>
    zapis('skladPohyb', { dil, zmena: spocitano != null ? null : zmena, poznamka, pohyb_id: uuid(), druh: spocitano != null ? 'inventura' : druh, spocitano, cena });
  // Pohyby chemie za posledních 180 dní (přehled spotřeby, kdy se naposledy počítalo).
  d.pohybyChemie = () => cti('pohybyChemie', () => sb.select('sklad_pohyb',
    `select=id,dil_id,druh,zmena,stav_po,poznamka,zapsal,zapsano,dil!inner(okruh)&dil.okruh=eq.chemie&zapsano=gte.${pridejDny(dnesISO(), -180)}&order=zapsano.desc&limit=5000`));

  // ---------- Katalog zařízení, vodoměr, vyúčtování energií (db/041) ----------
  d.zarizeni = () => cti('zarizeni', () => sb.select('zarizeni', 'select=*&aktivni=is.true&order=okruh,poradi,nazev'));
  d.ulozZarizeni = (z) => zapis('ulozZarizeni', { ...z, id: z.id || uuid() });
  d.smazZarizeni = (id) => zapis('smazZarizeni', { id });
  d.vodomer = () => cti('vodomer', () => sb.select('meridlo_odecet', 'select=*&meridlo=eq.voda&order=datum.desc&limit=1000'));
  // fotky = cesty z nahrajFotky (js/obrazovky/foto_meridla.js); bez nové fotky zůstane ta, co u odečtu už je
  d.ulozVodomer = async ({ datum, stav, poznamka = null, fotky = [] }) => {
    const chybaStavu = kontrolaVodomeru(await d.vodomer().catch(() => []), datum, stav);
    if (chybaStavu) throw new ChybaApi(chybaStavu, 400);
    return zapis('ulozVodomer', { meridlo: 'voda', datum, stav: Number(stav), poznamka: poznamka || null, ...(fotky.length ? { fotky } : {}) });
  };
  d.smazVodomer = (id) => zapis('smazVodomer', { id });
  // Test úniku (db/044): čas začátku a konce zapíše telefon (jde to i bez signálu)
  d.testyUniku = () => cti('testyUniku', () => sb.select('vodomer_test', 'select=*&order=zacatek.desc&limit=100'));
  d.ulozTestUniku = (t) => zapis('ulozTestUniku', { ...t, id: t.id || uuid() });
  d.smazTestUniku = (id) => zapis('smazTestUniku', { id });
  d.vyuctovani = () => cti('vyuctovani', () => sb.select('vyuctovani', 'select=*&order=obdobi.desc,cislo.desc&limit=240'));
  d.ulozVyuctovani = (v) => sb.insert('vyuctovani', { ...v, id: v.id || uuid() }, { upsert: true, naKonfliktu: 'id' });
  d.smazVyuctovani = (id) => sb.delete('vyuctovani', `id=eq.${id}`);
  // Faktura v PDF ručně: přečte ji stejná funkce jako faktury z e-mailu (zapíše se i do archivu faktur).
  d.nahrajVyuctovani = (pdf, nazev) => sb.funkce('faktury', { soubory: [{ nazev, data: pdf }] });
  d.urlDokladu = (cesta) => sb.podepsanaUrl('doklady', cesta);
  d.vyuctovaniStav = () => sb.rpc('vyuctovani_stav', {});
  d.vyuctovaniKlic = () => sb.rpc('vyuctovani_novy_klic', {});
  // Od koho faktury chodí (db/042): bez argumentu jen přečte, s adresou uloží.
  d.vyuctovaniOdesilatel = (novy = null) => sb.rpc('vyuctovani_odesilatel', novy ? { p_novy: novy } : {});

  // ---------- Náklady, archiv faktur, model spotřeby a trh (db/049, Michal 15. 12.) – jen správce ----------
  // Všechno najednou: vyhodnotNaklady (js/naklady.js) z toho spočítá přehled, spotřebu, trh i podezřelosti. Text faktur ne.
  const FAKTURA = 'id,doklad,dodavatel,dodavatel_nazev,druh,kategorie,cislo,vs,ucet,vystaveno,splatnost,plneni,obdobi,mesicu,mena,kurz,zaklad,dph,celkem,k_uhrade,zaklad_kc,celkem_kc,zaplaceno,'
    + 'preneseni,sazby,polozky,stav,chyby,upozorneni,soubor,soubor_typ,soubor_nazev,email_id,email_od,email_predmet,odkaz,prijato,zdroj,rucne,poznamka,zmenil,zmeneno';
  d.nakladyPodklady = () => cti('nakladyPodklady', async () => {
    const od = `${Number(dnesISO().slice(0, 4)) - 2}-01-01`;
    const t = (tabulka, dotaz) => sb.select(tabulka, dotaz);
    const [vyuctovani, odecty, vodomer, bouda, vycetky, trhDny, ceny, radky, zaznamy, faktury, dodavatele, pohyby, zarazeni, ucet, hotovost, nalezy, trhStav, osoby, sazby, dochazka, pretazeni] = await Promise.all([
      t('vyuctovani', `select=*&obdobi=gte.${od}&order=obdobi`), vsechny('odecet', `select=misto_id,datum,mth&datum=gte.${od}&order=datum.desc,misto_id`),
      t('meridlo_odecet', 'select=datum,stav&meridlo=eq.voda&order=datum.desc&limit=1000'), t('meridlo_odecet', 'select=id,datum,stav,poznamka,zapsal,fotky&meridlo=eq.bouda&order=datum.desc&limit=1000'),
      t('trzba', 'select=rok,mesic,vstup'), vsechny('trh_den', `select=den,spot_kc,kurz,teploty&den=gte.${od}&order=den.desc`), t('trh_cena', 'select=*&order=klic,plati_od'), t('spotreba', 'select=*&order=poradi,nazev'),
      t('zaznam', 'select=nazev,datum&nazev=ilike.*zimn*provoz*'), t('faktura', `select=${FAKTURA}&order=vystaveno.desc.nullslast&limit=1000`), t('dodavatel', 'select=*&order=nazev'),
      vsechny('ucet_pohyb', `select=id,datum,castka,typ,protiucet,vs,nazev_protiuctu,zprava,identifikace,komentar&castka=lt.0&datum=gte.${od}&order=datum.desc,id.desc`), t('platba_zarazeni', 'select=*'),
      t('ucet_fio', 'select=historie_od,stazeno_do'), t('naklad', 'select=id,rok,mesic,datum,druh,castka,popis,komu'), t('nalez', 'select=*'), t('trh_stav', 'select=*'),
      t('osoba', 'select=id,jmeno,role,aktivni&order=jmeno'), t('osoba_sazba', 'select=osoba_id,sazba_kc_h'), vsechny('dochazka', `select=osoba_id,den,prichod,odchod&odchod=not.is.null&den=gte.${od}&order=den.desc,id`),
      pretazeniZapnuto(nacti('mycka.cache.zaklad')?.nastaveni) ? sb.rpc('pretazeni_prehled', { p_od: od, p_do: null }) : [],
    ]);
    return { vyuctovani, odecty, vodomer, bouda, vycetky, trhDny, ceny, radky, zaznamy, faktury, dodavatele, pohyby, zarazeni, ucet: ucet[0] || null, hotovost, nalezy, trhStav: trhStav[0] || null, lide: { osoby, sazby, dochazka, pretazeni } };
  });
  const bezDopoctu = ({ zaklad_kc, celkem_kc, zmenil, zmeneno, ...f }) => f;   // korunové částky počítá databáze
  d.ulozFakturu = (f) => sb.insert('faktura', { ...bezDopoctu(f), id: f.id || uuid() }, { upsert: true, naKonfliktu: 'id' });
  d.smazFakturu = (id) => sb.delete('faktura', `id=eq.${id}`);
  d.nahrajFaktury = (soubory) => sb.funkce('faktury', { soubory });
  d.fakturyStav = () => sb.rpc('faktury_stav', {});
  d.hledejVeFakturach = async (text) => (await sb.select('faktura', `select=id&text=ilike.${encodeURIComponent(`*${text.replace(/[%*,()]/g, ' ').trim()}*`)}&limit=300`)).map((x) => x.id);
  d.ulozDodavatele = (x) => sb.insert('dodavatel', x, { upsert: true, naKonfliktu: 'klic' });
  d.smazDodavatele = (klic) => sb.delete('dodavatel', `klic=eq.${encodeURIComponent(klic)}`);
  d.ulozZarazeni = (z) => sb.insert('platba_zarazeni', z, { upsert: true, naKonfliktu: 'pohyb_id' });
  d.smazZarazeni = (id) => sb.delete('platba_zarazeni', `pohyb_id=eq.${id}`);
  d.ulozSpotrebu = (x) => sb.insert('spotreba', x, { upsert: true, naKonfliktu: 'klic' });
  d.smazSpotrebu = (klic) => sb.delete('spotreba', `klic=eq.${encodeURIComponent(klic)}`);
  d.ulozCenuTrhu = (c) => sb.insert('trh_cena', c, { upsert: true, naKonfliktu: 'klic,plati_od' });
  d.smazCenuTrhu = ({ klic, plati_od }) => sb.delete('trh_cena', `klic=eq.${encodeURIComponent(klic)}&plati_od=eq.${plati_od}`);
  d.ulozNalez = (klic, stav = 'vim', poznamka = null) => sb.insert('nalez', { klic, stav, poznamka }, { upsert: true, naKonfliktu: 'klic' });
  d.smazNalez = (klic) => sb.delete('nalez', `klic=eq.${encodeURIComponent(klic)}`);
  d.trhTed = () => sb.rpc('trh_ted', {});
  // Elektroměr v boudě (topení a nabíjení auta) – stejná tabulka jako vodoměr; od 15. 12. ho odečítá celý tým v rutině
  d.bouda = () => cti('bouda', () => sb.select('meridlo_odecet', 'select=id,datum,stav,poznamka,zapsal,zapsano,fotky&meridlo=eq.bouda&order=datum.desc&limit=400'));
  d.ulozBoudu = ({ datum, stav, poznamka = null, fotky = [] }) => zapis('ulozBoudu', { meridlo: 'bouda', datum, stav: Number(stav), poznamka, ...(fotky.length ? { fotky } : {}) });
  d.smazBoudu = (id) => sb.delete('meridlo_odecet', `id=eq.${id}`);
  d.nakup = () => cti('nakup', () => sb.select('nakup',
    `select=*&or=(stav.neq.doruceno,doruceno.gte.${pridejDny(dnesISO(), -60)})&order=zalozeno.desc&limit=300`));
  d.zmenNakup = (id, zmeny) => zapis('zmenNakup', { id, zmeny });
  d.smazNakup = (id) => zapis('smazNakup', { id });
  d.navody = () => cti('navody', () => sb.select('navod', 'select=*&aktivni=is.true&order=poradi'));
  // Úprava návodů (jen správce, jen se signálem): i skryté, uložit, fotky (JPEG v base64), smazat.
  d.navodyVsechny = () => sb.select('navod', 'select=*&order=poradi');
  d.ulozNavod = (n) => sb.insert('navod', n, { upsert: true, naKonfliktu: 'id' });
  d.ulozFotkuNavodu = (id, data) => sb.insert('navod_foto', { id, data }, { upsert: true, naKonfliktu: 'id' });
  d.smazFotkyNavodu = (ids) => (ids.length ? sb.delete('navod_foto', `id=in.(${ids.map((x) => `"${encodeURIComponent(x)}"`).join(',')})`) : null);
  d.smazNavod = (id) => sb.delete('navod', `id=eq.${encodeURIComponent(id)}`);
  d.fotkaNavodu = (id) => fotkaZDatabaze(id, async () => {
    const [r] = await sb.select('navod_foto', `select=data&id=eq.${encodeURIComponent(id)}`);
    return r?.data;
  });

  // ---------- Kalendář: směny a akce (i naplánovaný servis) ----------
  d.smeny = (od, do_) => cti(`smeny.${od}.${do_}`, () => sb.select('smena', `select=*&den=gte.${od}&den=lte.${do_}&order=den,zacatek`));
  d.akce = (od, do_) => cti(`akce.${od}.${do_}`, () => sb.select('akce', `select=*&den=gte.${od}&den=lte.${do_}&order=den,zacatek`));
  d.zaznamyOd = (od, do_) => cti(`zaznamyOd.${od}.${do_}`, () =>
    sb.select('zaznam', `select=*&datum=gte.${od}&datum=lte.${do_}&order=datum`));
  d.ulozSmenu = (s) => zapis('ulozSmenu', { ...s, id: s.id || uuid() });
  d.smazSmenu = (id) => zapis('smazSmenu', { id });
  d.ulozAkci = (a) => zapis('ulozAkci', { ...a, id: a.id || uuid() });
  d.smazAkci = (id) => zapis('smazAkci', { id });

  // ---------- Tržby (databáze je vydá jen správci) ----------
  d.trzby = (rok) => cti(`trzby.${rok}`, () => sb.select('trzba', `select=*&rok=eq.${rok}&order=mesic`));
  d.ulozTrzbu = ({ rok, mesic, vstup }) => zapis('ulozTrzbu', { rok, mesic, vstup });
  d.oznacGoogle = ({ rok, mesic, kdy }) => sb.update('trzba', `rok=eq.${rok}&mesic=eq.${mesic}`, { google_odeslano: kdy });
  d.historieTrzby = (rok, mesic) => cti(`trzbaHistorie.${rok}.${mesic}`, () =>
    sb.select('trzba_historie', `select=*&rok=eq.${rok}&mesic=eq.${mesic}&order=nahrazeno.desc&limit=50`));
  // Náklady (výplaty, nákupy, …) a odvozy do banky – taky jen správce. Id se tvoří v telefonu (zápis bez signálu počká).
  d.naklady = (rok) => cti(`naklady.${rok}`, () => sb.select('naklad', `select=*&rok=eq.${rok}&order=mesic,datum`));
  d.nakladyKProplaceni = () => cti('naklady.dluh', () => sb.select('naklad', 'select=*&ze_svych=is.true&proplaceno=is.null&order=datum'));
  d.ulozNaklad = (n) => zapis('ulozNaklad', { ...n, id: n.id || uuid() });
  d.smazNaklad = (id) => zapis('smazNaklad', { id });
  d.odvozy = (rok) => cti(`odvozy.${rok}`, () => sb.select('banka_odvoz', `select=*&datum=gte.${rok}-01-01&datum=lte.${rok}-12-31&order=datum`));
  d.ulozOdvoz = (o) => zapis('ulozOdvoz', { ...o, id: o.id || uuid() });
  d.smazOdvoz = (id) => zapis('smazOdvoz', { id });
  // Bankovní účet Fio (Michal 1. 12.): pohyby a zůstatky stahuje funkce fio, appka je jen čte (správce, náhled tržeb).
  // Měsíce jdou ze součtů v databázi a pohyby se načtou až po rozbalení měsíce (účet má tisíce pohybů).
  d.ucet = (rok) => cti(`ucet.${rok}`, async () => {
    const [stav, mesice, zustatky, predRokem] = await Promise.all([
      sb.select('ucet_fio', 'select=*'),
      sb.select('ucet_mesic', `select=*&mesic=gte.${rok}-01-01&mesic=lte.${rok}-12-01&order=mesic.desc`),
      sb.select('ucet_zustatek', `select=datum,zustatek&datum=gte.${rok}-01-01&datum=lte.${rok}-12-31&order=datum`),
      sb.select('ucet_zustatek', `select=datum,zustatek&datum=lt.${rok}-01-01&order=datum.desc&limit=1`),
    ]);
    return { stav: stav[0] || null, mesice, zustatky: [...predRokem, ...zustatky] };
  });
  d.pohybyUctu = (od, do_) => cti(`ucetPohyby.${od}.${do_}`, () =>
    vsechny('ucet_pohyb', `select=*&datum=gte.${od}&datum=lte.${do_}&order=datum.desc,id.desc`));
  d.zustatekUctu = (den) => cti(`ucetZustatek.${den}`, async () =>
    (await sb.select('ucet_zustatek', `select=datum,zustatek&datum=eq.${den}`))[0] || null);
  d.pripojFio = (token) => sb.funkce('fio', { akce: 'pripojit', token });
  d.stahniFio = (od) => sb.funkce('fio', od ? { akce: 'stahni', od } : { akce: 'stahni' });
  d.odpojFio = () => sb.funkce('fio', { akce: 'odpojit' });
  // Záloha dat (Michal 1. 12.): každou noc celá databáze na Google Disk a na server webu (funkce zaloha). Appka jen
  // ukáže stav, spustí zálohu hned a připojí Disk; adresa a klíč skriptu jsou v trezoru, appka je zpátky nedostane.
  d.stavZalohy = async () => (await sb.select('zaloha_stav', 'select=*'))[0] || null;
  d.zalohujTed = () => sb.funkce('zaloha', { akce: 'zalohuj' });
  // Záloha dat webu (db/046): členové Klubu, firmy, vouchery a fotky z galerií na Disk a do Supabase.
  d.zalohujWebTed = () => sb.funkce('zaloha', { akce: 'zalohuj_web' });
  d.pripojDiskZalohy = (url) => sb.funkce('zaloha', { akce: 'pripojit_disk', url });
  d.odpojDiskZalohy = () => sb.funkce('zaloha', { akce: 'odpojit_disk' });
  // Flotily (Michal 1. 12.): útrata firemních karet z A5 (posílá server webu ve 20:00) a platby z Fio přiřazené k firmám.
  // Databáze vydá všechno najednou (správce a náhled tržeb), kdo zaplatil, spočítá logika.js (stavFlotil).
  d.flotily = () => cti('flotily', () => sb.rpc('flotily_data'));
  d.flotilyStahni = () => sb.rpc('flotily_stahni');
  d.flotilyPriradPlatbu = (pohyb, firma, auto = false) => sb.rpc('flotily_prirad_platbu', { p_pohyb: pohyb, p_firma: firma, p_auto: auto });
  d.flotilyMesic = (firma, mesic, stav, poznamka = null) => sb.rpc('flotily_mesic', { p_firma: firma, p_mesic: mesic, p_stav: stav, p_poznamka: poznamka });
  d.flotilyFakturovat = (firma, ano) => sb.rpc('flotily_fakturovat', { p_firma: firma, p_ano: ano });
  d.flotilySloucit = (klic, hlavni) => sb.rpc('flotily_sloucit', { p_klic: klic, p_hlavni: hlavni });
  d.flotilyNastav = ({ od = null, splatnost_dni = null, tolerance_pct = null } = {}) =>
    sb.rpc('flotily_nastav', { p_od: od, p_splatnost_dni: splatnost_dni, p_tolerance_pct: tolerance_pct });
  // Druh karty (db/029): 'flotila' | 'qr' | 'zdarma' | null (podle skupiny v A5); neznámá karta jde pojmenovat.
  d.flotilyDruh = (firma, druh) => sb.rpc('flotily_druh', { p_firma: firma, p_druh: druh });
  d.flotilyPojmenuj = (osobni, jmeno, druh = null) => sb.rpc('flotily_pojmenuj', { p_osobni: osobni, p_jmeno: jmeno, p_druh: druh });
  // Platby z A5 po dnech a zařízeních (vysavače kartou), posílá je server webu ve 20:00 s útratou karet (db/029).
  d.a5Dny = (od, doDne) => cti(`a5Dny.${od}.${doDne}`, () => vsechny('a5_den', `select=*&den=gte.${od}&den=lte.${doDne}&order=den,zarizeni`));
  // Platby kartami s osobním číslem jednotlivě (db/030, server webu 1.39): mytí po dnech, pracovní QR kódy vs. docházka.
  // Supabase vrátí najednou nejvýš 1000 řádků, proto po tisících.
  d.a5Pouziti = (od) => cti(`a5Pouziti.${od}`, async () => {
    const out = [];
    for (let posun = 0; posun < 40000; posun += 1000) {
      const davka = await sb.select('a5_pouziti', `select=id,cas,osobni,zarizeni,castka&cas=gte.${od}&order=cas,id&limit=1000&offset=${posun}`);
      out.push(...davka);
      if (davka.length < 1000) break;
    }
    return out;
  });

  // ---------- Zápisy ----------
  d.ulozOdecty = (radky) => zapis('ulozOdecty', radky);
  // Id se tvoří v telefonu, takže zápis jde bezpečně poslat znovu (po výpadku signálu).
  const sId = (typ) => async (radek) => {
    const s = { id: uuid(), ...radek };
    const v = await zapis(typ, s);
    return v?.vFronte ? [{ ...s, vFronte: true }] : v;
  };
  d.ulozZaznam = sId('ulozZaznam');
  d.pridejNakup = sId('pridejNakup');
  d.ulozUkol = sId('ulozUkol');
  d.zmenUkol = (id, zmeny) => zapis('zmenUkol', { id, zmeny });
  d.ulozRutinu = (z) => zapis('ulozRutinu', z);
  d.smazRutinu = (z) => zapis('smazRutinu', z);
  // Seznam dnešních položek rutiny se posílá jen při změně (jednou za den, nebo po změně nastavení).
  d.ulozDenRutiny = async (r) => {
    const klic = `mycka.rutinaDen.${r.den}`;
    const otisk = r.polozky.join(',');
    if (nacti(klic) === otisk) return null;
    const v = await zapis('ulozDenRutiny', r);
    uloz(klic, otisk);
    return v;
  };
  // Úseky bez odchodu bez ohledu na stáří (správce): staré v přehledu měsíce nejsou vidět a počítají se jako 0 h.
  d.dochazkaBezOdchodu = () => cti('dochazkaBezOdchodu', () => sb.select('dochazka', 'select=*&odchod=is.null&order=prichod.asc'));
  d.dochazkaAkce = (akce) => zapis('dochazkaAkce', { akce, cas: new Date().toISOString() });
  d.dochazkaDuvod = (duvod) => zapis('dochazkaDuvod', { duvod });
  // Denní limit pro všechny dohromady: jen součet a důvody, bez časů jednotlivých lidí. Bez signálu null.
  d.limitDne = async () => {
    try {
      const v = await sb.rpc('dochazka_limit_dnes', {});
      const r = Array.isArray(v) ? v[0] : v;
      return r ? { limitMin: r.limit_min, odpracovanoMin: r.odpracovano_min, zbyvaMin: r.zbyva_min, duvody: r.duvody || [] } : null;
    } catch { return null; }
  };
  // Přetažení přes denní strop (db/058): zaměstnanec vidí svoje, správce všechny. Bez rozsahu od začátku minulého měsíce.
  d.pretazeni = ({ od = null, do_ = null } = {}) => cti(`pretazeni.${ja() || 'nikdo'}.${od || ''}.${do_ || ''}`, () => sb.rpc('pretazeni_prehled', { p_od: od, p_do: do_ }));
  d.pretazeniDuvod = (den, duvod) => zapis('pretazeniDuvod', { den, duvod: String(duvod).trim() });
  // Peníze na signál nečekají: rozhodnutí se buď uloží hned, nebo se řekne, že není signál.
  d.rozhodniPretazeni = (osoba_id, den, proplatit) => sb.rpc('pretazeni_rozhodni', { p_osoba: osoba_id, p_den: den, p_proplatit: proplatit });
  d.upravDochazku = (id, zmeny) => sb.update('dochazka', `id=eq.${id}`, zmeny);
  d.pridejUsek = (u) => sb.insert('dochazka', u);
  d.smazUsek = (id) => sb.delete('dochazka', `id=eq.${id}`);
  // Opravy docházky se záznamem změn (db/018, Michal 2. 12.): zaměstnanec a brigádník svoje úseky za 7 dní
  // s důvodem, správce cokoli. Každá oprava se zapíše do dochazka_zmena; změny od ostatních čekají na správce.
  d.dochazkaUprav = ({ id, prichod, odchod, duvod }) =>
    sb.rpc('dochazka_uprav', { usek: id, prichod_cas: prichod, odchod_cas: odchod || null, duvod: duvod || null });
  d.dochazkaPridej = ({ osoba_id, prichod, odchod, duvod }) =>
    sb.rpc('dochazka_pridej', { prichod_cas: prichod, odchod_cas: odchod || null, duvod: duvod || null, osoba: osoba_id || null });
  d.dochazkaSmaz = ({ id, duvod }) => sb.rpc('dochazka_smaz', { usek: id, duvod: duvod || null });
  d.zmenyDochazky = ({ osoba_id, od, nevidene = false } = {}) => cti(`dochazkaZmeny.${osoba_id || 'vse'}.${od || ''}.${nevidene ? 'nove' : 'vse'}`,
    () => sb.select('dochazka_zmena', `select=*${osoba_id ? `&osoba_id=eq.${osoba_id}` : ''}${od ? `&kdy=gte.${od}` : ''}`
      + `${nevidene ? '&videno=is.null' : ''}&order=kdy.desc&limit=300`));
  d.zmenyDochazkyVideno = (ids) => sb.rpc('dochazka_zmeny_videno', { ids });
  // Zálohy (db/027): id se tvoří v telefonu, takže zápis bez signálu počká ve frontě a jde poslat znovu.
  d.ulozZalohu = async ({ id, osoba_id, den, castka, poznamka = null }) => {
    const z = { id: id || uuid(), osoba_id, den, castka, poznamka: poznamka || null };
    const v = await zapis('ulozZalohu', z);
    return v?.vFronte ? [{ ...z, vFronte: true }] : v;
  };
  d.smazZalohu = (id) => zapis('smazZalohu', { id });
  // Vyplaceno za celé výplatní období (úseky i zálohy najednou, jen správce).
  d.vyplataVyplaceno = ({ osoba_id, od, do_, vyplaceno = true }) =>
    sb.rpc('vyplata_vyplaceno', { p_osoba: osoba_id, p_od: od, p_do: do_, p_vyplaceno: vyplaceno });
  d.ulozSazbu = (osoba_id, { sazba_kc_h, vyplata = 'tyden' }) =>
    sb.insert('osoba_sazba', { osoba_id, sazba_kc_h, vyplata }, { upsert: true, naKonfliktu: 'osoba_id' });
  d.ulozNastaveni = (klic, hodnota) => sb.insert('nastaveni', { klic, hodnota }, { upsert: true, naKonfliktu: 'klic' });
  // Víc nastavení jedním zápisem (vypínače připojování k panelu): { klic: hodnota, … } – uloží se všechna, nebo žádné
  d.ulozNastaveniVic = (zmeny) => sb.insert('nastaveni', Object.entries(zmeny).map(([klic, hodnota]) => ({ klic, hodnota })), { upsert: true, naKonfliktu: 'klic' });
  // Propojení s webem: klíč se uloží do trezoru v databázi (Vault), appka ho zpátky nikdy nedostane.
  d.nastavPropojeniWebu = (hlavicka) => sb.rpc('nastav_propojeni_webu', { hlavicka });
  d.stavPropojeniWebu = () => sb.rpc('stav_propojeni_webu', {});
  // Bot tržeb (Michal 30. 11.): klíč (ukáže se jen jednou), stav a schránka se screenshoty panelu.
  d.novyKlicBota = () => sb.rpc('novy_klic_bota', {});
  d.stavBota = () => sb.rpc('stav_bota', {});
  d.panelOdBota = () => sb.select('panel_bot', 'select=*&order=prijato.desc&limit=20');
  d.vyridBota = (id, zmeny) => sb.update('panel_bot', `id=eq.${id}`, zmeny);
  d.smazBota = (id) => sb.delete('panel_bot', `id=eq.${id}`);
  // Robot tržeb (Michal 4. 12.): tlačítko spustí robota na GitHubu (přes databázi), stav běhů, token GitHubu do trezoru.
  // příkaz: 'ekonomika' (Tržby → Počítadla), 'motohodiny' a 'snimek' (Servis → Panel myčky), db/029
  d.spustitRobota = (prikaz = 'ekonomika') => sb.rpc('spustit_robota', { p_prikaz: prikaz });
  d.motohodinyVecer = (zapnuto) => d.ulozNastaveni('robot_motohodiny', Boolean(zapnuto));
  // Kontrola chyb panelu, když nikdo není v práci (db/031, Michal 5. 12.); interval 10 min – 6 h (db/035, Michal 7. 12.)
  d.kontrolaPanelu = (zapnuto) => d.ulozNastaveni('robot_kontrola', Boolean(zapnuto));
  d.intervalKontroly = (minut) => d.ulozNastaveni('robot_kontrola_interval', Number(minut));
  // Modem na myčce: je online, kolik dat ho robot tenhle měsíc stál a kolik smí pravidelná kontrola (db/053)
  d.stavModemu = () => sb.rpc('stav_modemu', {});
  d.limitDatRobota = (mb) => d.ulozNastaveni('robot_data_limit_mb', Math.round(Number(mb)));
  // Galerie panelu (db/035): záložky system, motohodiny, ekonomika; po stránkách (pred = čas nejstarší ukázané položky)
  d.galeriePanelu = (druh, pred = null, limit = 40) => sb.rpc('galerie_panelu', { p_druh: druh, p_pred: pred, p_limit: limit });
  // Odkazy na víc fotek najednou (galerie): { cesta: url }; když hromadné podepsání nejde, po jedné
  d.urlFotek = async (cesty) => {
    try {
      return await sb.podepsaneUrl('fotky', cesty);
    } catch {
      const out = {};
      for (const c of cesty) out[c] = await sb.podepsanaUrl('fotky', c).catch(() => null);
      return out;
    }
  };
  // Chyby, které na panelu teď svítí (vidí celý tým – úvodní obrazovka)
  d.panelChyby = () => bezKopie(() => sb.select('panel_chyba', 'select=id,nazev,text,fotka,zjisteno,naposledy,oznameno&vyreseno=is.null&order=zjisteno.desc&limit=10'));
  // Hlídač (db/032, Michal 5. 12.: „když jakékoliv oznámení nevyjde, nebo … automatická akce, ať vyskočí notifikace jen mně“)
  d.hlidac = ({ dni = 7 } = {}) => bezKopie(() => sb.select('hlidac', `select=*&vytvoreno=gte.${new Date(Date.now() - dni * 864e5).toISOString()}&order=vytvoreno.desc&limit=30`));
  d.hlidacVideno = (id = null) => sb.rpc('hlidac_videno', { p_id: id });
  // Zkouška upozornění: 'mne' = hlídač jen správci, 'vsem' = upozornění na chybu panelu všem (telefony i e-maily)
  d.vyzkousetUpozorneni = (komu) => sb.rpc('vyzkouset_upozorneni', { p_komu: komu });
  d.stavRobota = () => sb.rpc('stav_robota', {});
  // AI konektor (db/034, Michal 6. 12.): přístupy pro Grok a Claude – odkaz s klíčem se ukáže jen jednou
  d.aiPristupy = () => sb.rpc('ai_pristupy', {});
  d.aiPristupNovy = (nazev) => sb.rpc('ai_pristup_novy', { p_nazev: nazev });
  d.aiPristupZrusit = (id) => sb.rpc('ai_pristup_zrusit', { p_id: id });
  // 💬 Chat s AI v appce (db/037, funkce ai-chat): Gemini zdarma, klíč jen ve Vault
  d.aiChatStav = () => sb.rpc('ai_gemini_stav', {});
  d.aiChatKlic = (klic) => sb.funkce('ai-chat', { akce: 'klic', klic });
  d.aiChatOdpojit = () => sb.funkce('ai-chat', { akce: 'odpojit' });
  d.aiChat = (zpravy) => sb.funkce('ai-chat', { akce: 'chat', zpravy });
  d.nastavTokenRobota = (token) => sb.rpc('robot_nastav_token', { p_token: token });
  // Přihlášení do správy webu a Klubu bez hesla (Michal 30. 11.): server webu token ověří u Supabase a zeptá se je_spravce().
  // tokenHned vrací token jen bez čekání (do konce platnosti zbývá přes minutu), ať se okno otevře ještě v rámci klepnutí.
  d.tokenHned = () => {
    const r = sb.relace();
    return r && r.access_token && r.expires_at - 60 > Date.now() / 1000 ? r.access_token : null;
  };
  d.tokenProWeb = () => sb.token();
  // Hlášení zákazníka na serveru webu k úkolu: odkud, fotka a co bude s odměnou; akce „bez_zavady“ = Nebyla to závada
  // (Michal 30. 11.: „musí to být se servisem lépe provázané“). Server ověří token u Supabase, kontakt dá jen správci.
  d.hlaseniWebu = async (ukol, akce = null, dalsi = {}) => {
    const token = await sb.token();
    if (!token) throw new ChybaApi('Nejsi přihlášený.', 401);
    let r;
    try {
      r = await fetch(WEB_HLASENI, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ukol, ...(akce ? { akce } : {}), ...dalsi }),
      });
    } catch { throw new ChybaSite(); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) throw new ChybaApi(j.error || `Server webu neodpověděl (${r.status}).`, r.status);
    return j;
  };
  // Fotky z kamer k mytí na vybrané karty (Michal 5. 12.: „stejně jako přehled pro flotily s galerií fotek a otiskem“):
  // server webu vrátí mytí s výřezem z kamery (podepsaný odkaz), otiskem QR kódu, časem, místem a částkou. Jen správce.
  d.galerieWebu = async (karty, pred = null) => {
    const token = await sb.token();
    if (!token) throw new ChybaApi('Nejsi přihlášený.', 401);
    let r;
    try {
      r = await fetch(WEB_GALERIE, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ karty, ...(pred ? { pred } : {}) }),
      });
    } catch { throw new ChybaSite(); }
    const j = await r.json().catch(() => ({}));
    if (r.status === 404) throw new ChybaApi('Fotky z kamer umí server webu od verze 1.39 – na webu ještě běží starší.', 404);
    if (!r.ok || !j.ok) throw new ChybaApi(j.error || `Server webu neodpověděl (${r.status}).`, r.status);
    return j;
  };
  d.ulozPlan = (plan) => sb.insert('plan', plan, { upsert: true, naKonfliktu: 'id' });
  d.upravOsobu = (id, zmeny) => sb.update('osoba', `id=eq.${id}`, zmeny);
  d.pridatOsobu = (o) => sb.funkce('sprava-lidi', { akce: 'pridat', ...o });
  d.resetHesla = (osoba_id) => sb.funkce('sprava-lidi', { akce: 'reset', osoba_id });
  d.zadosti = () => sb.select('zadost', 'select=*&order=vytvoreno');
  d.schvalitZadost = (zadost_id, prava) => sb.funkce('sprava-lidi', { akce: 'schvalit', zadost_id, ...prava });
  d.zamitnoutZadost = (zadost_id) => sb.funkce('sprava-lidi', { akce: 'zamitnout', zadost_id });
  // Bez signálu se fotka uloží v telefonu a nahraje se při synchronizaci pod stejnou cestou (zápis ji má hned).
  d.nahrajFotky = async (bloby, slozka) => {
    const cesty = [];
    for (const b of bloby) {
      const cesta = `${slozka}/${dnesISO()}-${uuid()}.jpg`;
      try {
        cesty.push(await sb.nahraj('fotky', cesta, b));
      } catch (e) {
        if (!(e instanceof ChybaSite)) throw e;
        await ulozFotku(cesta, b);
        uloz('mycka.fronta.fotky', [...nacti('mycka.fronta.fotky', []), cesta]);
        d.offline = true;
        oznam();
        cesty.push(cesta);
      }
    }
    return cesty;
  };
  const nahledy = new Map();
  d.urlFotky = async (cesta) => {
    if (nacti('mycka.fronta.fotky', []).includes(cesta)) {
      const blob = await fotkaZFronty(cesta);
      if (blob) {
        if (!nahledy.has(cesta)) nahledy.set(cesta, URL.createObjectURL(blob));
        return nahledy.get(cesta);
      }
    }
    return sb.podepsanaUrl('fotky', cesta);
  };

  // Předem stáhnout, co je potřeba bez signálu (po startu se signálem, nejvýš jednou za 30 minut):
  // široké rozsahy, ze kterých se bez signálu odpoví i na užší dotazy obrazovek.
  d.pripravOffline = async () => {
    if (!d.ja || nacti('mycka.offline.pripraveno', 0) > Date.now() - 30 * 60e3) return;
    const dnes = dnesISO();
    const vysledky = await Promise.allSettled([
      d.zaklad(), d.posledni(), d.odecty({ od: pridejDny(dnes, -400) }), d.ukoly(), d.ukoly({ vsechny: true }),
      d.zaznamy({ limit: LIMIT_KNIHY }), d.zaznamyOd(pridejDny(dnes, -62), dnes),
      d.rutina(dnes), d.rutinaDen(dnes), d.rutinaOd(pridejDny(dnes, -31), dnes), d.rutinaDny(pridejDny(dnes, -62), dnes),
      d.rutinaOdkliky(pridejDny(dnes, -NEDELANO_NEJVIC), pridejDny(dnes, -1)),
      d.navody(), d.kontakty(), d.dily(), d.nakup(), d.odstavky(), d.posypy(pridejDny(dnes, -7)), d.pohybyChemie(), d.zarizeni(), d.vodomer(), d.bouda(),
      d.smeny(pridejDny(dnes, -14), pridejDny(dnes, 35)), d.akce(pridejDny(dnes, -60), pridejDny(dnes, 180)),
      d.dochazka({ osoba_id: d.ja.id, od: pridejDny(dnes, -62) }), d.rimKalibrace(), d.rimMichani(),
      ...(d.ja.role === 'nahled' ? [] : [d.zapisnik(), d.podnety(), ...(prodejZapnuty(nacti('mycka.cache.zaklad')?.nastaveni) ? [d.prodeje(), d.prodejeZbyva(), d.voucheryProdane()] : []), d.sazby(), d.zalohyVyplaty({ osoba_id: d.ja.id, od: zacatekMinulehoMesice(dnes) }),
        ...(pretazeniZapnuto(nacti('mycka.cache.zaklad')?.nastaveni) ? [d.pretazeni()] : [])]),
    ]);
    if (!d.offline && vysledky.every((r) => r.status === 'fulfilled')) uloz('mycka.offline.pripraveno', Date.now());
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => d.fronta.odesli());
    setInterval(() => { if (d.fronta.pocet()) d.fronta.odesli(); }, 30000);
  }
  return d;
}

// =====================================================================
// Ukázkový režim – vše v telefonu, nic se neodesílá
// =====================================================================
const VYCHOZI_LIDE = [
  { id: 'u-spravce', jmeno: 'Správce', role: 'spravce', aktivni: true, email: 'spravce@ukazka', opravneni: 'cervena' },
  { id: 'u-zam1', jmeno: 'Zaměstnanec 1', role: 'zamestnanec', aktivni: true, email: 'zam1@ukazka', opravneni: 'oranzova' },
  { id: 'u-zam2', jmeno: 'Zaměstnanec 2', role: 'zamestnanec', aktivni: true, email: 'zam2@ukazka', opravneni: 'zelena' },
];

// Ukázkové směny (vymyšlené): minulý a tento týden, dohromady do 8 h za den. Příští týden je prázdný,
// aby šlo vyzkoušet „Zkopírovat směny z minulého týdne“.
const VZOR_SMEN = [
  [1, 'u-zam1', '07:00', '11:00'], [1, 'u-zam2', '16:00', '20:00'],
  [2, 'u-zam1', '07:00', '11:00'], [2, 'u-zam3', '16:00', '20:00'],
  [3, 'u-zam1', '07:00', '11:00'], [3, 'u-zam2', '16:00', '20:00'],
  [4, 'u-zam1', '07:00', '11:00'], [4, 'u-zam3', '16:00', '20:00'],
  [5, 'u-zam1', '07:00', '11:00'], [5, 'u-zam2', '16:00', '20:00'],
  [6, 'u-zam4', '09:00', '13:00'], [6, 'u-zam3', '15:00', '19:00'],
  [7, 'u-zam4', '09:00', '13:00'],
];
function ukazkoveSmeny(osoby) {
  const ids = new Set(osoby.map((o) => o.id));
  const po = pondeliTydne(dnesISO());
  return [-7, 0].flatMap((posun) => VZOR_SMEN.filter(([, o]) => ids.has(o)).map(([d, osoba_id, od, do_]) => ({
    id: uuid(), osoba_id, den: pridejDny(po, posun + d - 1), zacatek: `${od}:00`, konec: `${do_}:00`, poznamka: null,
    zmenil: 'u-spravce', zmeneno: new Date().toISOString(),
  })));
}
// Vymyšlený bankovní účet pro ukázku (Tržby → Banka): platby kartou z terminálu, vklady hotovosti, energie, voda, chemie,
// výplaty, nájem a poplatky za posledních 8 měsíců. Pořád stejný (bez náhody), nikam se nepřipojuje.
function ukazkovyUcet(dnes) {
  const od = pridejDny(dnes, -240);
  const pohyby = [];
  let id = 2000000000;
  let semeno = 7;
  const nahodne = (min, max) => { semeno = (semeno * 48271) % 2147483647; return min + (semeno % (max - min + 1)); };
  const pridej = (datum, halere, typ, nazev, zprava = null, protiucet = null) => pohyby.push({
    id: ++id, datum, castka: halere / 100, mena: 'CZK', typ, nazev_protiuctu: nazev, protiucet, zprava, vs: null, komentar: null,
  });
  for (let d = pridejDny(od, 1); d <= dnes; d = pridejDny(d, 1)) {
    const den = Number(d.slice(8, 10));
    const tyden = denVTydnu(d);
    pridej(d, nahodne(1800_00, 9400_00) + nahodne(0, 99), 'Bezhotovostní příjem', 'Global Payments', 'Platby kartou z terminálu', '1234567/0300');
    if (tyden === 5) pridej(d, nahodne(12_000, 32_000) * 100, 'Vklad pokladnou', null, 'Vklad hotovosti z myčky');
    if (tyden === 2) pridej(d, -nahodne(250_00, 1900_00), 'Platba kartou', null, 'Nákup: MAKRO Praha');
    if (den === 5) pridej(d, -nahodne(9_000, 14_000) * 100, 'Bezhotovostní platba', 'ČEZ Prodej', 'Záloha elektřina', '35-4604330247/0100');
    if (den === 8) pridej(d, -nahodne(2_500, 4_500) * 100, 'Bezhotovostní platba', 'Vodárny Kladno-Mělník', 'Vodné a stočné', '2101115678/2010');
    if (den === 10) pridej(d, -38_000_00, 'Bezhotovostní platba', 'Pronajímatel areálu', 'Nájem', '19-2235210247/0100');
    if (den === 12) pridej(d, -nahodne(8_000, 22_000) * 100, 'Bezhotovostní platba', 'Chemie pro myčky s.r.o.', 'Faktura chemie', '2800123456/2010');
    if (den === 15) pridej(d, -nahodne(40_000, 52_000) * 100, 'Bezhotovostní platba', 'Výplaty', 'Mzdy', null);
    if (den === 20) pridej(d, -nahodne(90_000, 130_000) * 100, 'Bezhotovostní platba', 'Michal – osobní účet', 'Převod majiteli', '2400123456/2010');
    if (den === 28) pridej(d, -nahodne(150_00, 400_00), 'Poplatek', null, 'Poplatek za terminál');
  }
  // Zůstatek na konci každého dne jako ve funkci fio (od konce zpátky).
  const zaDen = new Map();
  for (const p of pohyby) zaDen.set(p.datum, (zaDen.get(p.datum) || 0) + Math.round(p.castka * 100));
  let z = 486_312_45;
  const zustatky = [];
  for (let d = dnes; d >= od; d = pridejDny(d, -1)) {
    zustatky.push({ datum: d, zustatek: z / 100 });
    z -= zaDen.get(d) || 0;
  }
  zustatky.reverse();
  pohyby.sort((a, b) => (a.datum < b.datum ? 1 : a.datum > b.datum ? -1 : b.id - a.id));
  const stav = {
    id: 1, ucet: '2900000000/2010', iban: 'CZ0020100000002900000000', mena: 'CZK', pripojeno: new Date().toISOString(),
    historie_od: od, stazeno_do: dnes, posledni_pokus: new Date().toISOString(), posledni_uspech: new Date().toISOString(), chyba: null,
  };
  return { pohyby, zustatky, stav };
}
function ukazkovaUpozorneni() {
  const pred = (min) => new Date(Date.now() - min * 60000).toISOString();
  return [
    { id: 'upoz-firma-1', druh: 'firma', nazev: 'Nový firemní účet: Stavby Kralupy s.r.o.', externi_id: 'firma-1', vytvoreno: pred(25),
      odkaz: 'https://api.myckakralupy.cz/admin#firmy',
      popis: 'Nová registrace firemního účtu z webu.\n\nStavby Kralupy s.r.o., IČO 12345678\nKontakt: Petr Novák, tel. 777 123 456, petr@stavby.cz\n3 auta · Dodávky · do 10 000 Kč měsíčně' },
    { id: 'upoz-klub-1', druh: 'klub', nazev: 'Nový člen Klubu: Jana Ukázková', externi_id: 'klub-1', vytvoreno: pred(26 * 60),
      odkaz: 'https://api.myckakralupy.cz/admin#klub',
      popis: 'Nový člen Myčka Klubu.\n\nJméno: Jana Ukázková\nE-mail: jana@example.com' },
  ];
}
// Ukázkový zápisník: správcův úkol s připomínkou, poznámka pro všechny a úkol, který zaměstnanec ukázal správci.
function ukazkovyZapisnik(osoby) {
  const spravce = osoby.find((o) => o.role === 'spravce')?.id;
  const zam = osoby.find((o) => o.role === 'zamestnanec')?.id;
  const ted = Date.now();
  const iso = (ms) => new Date(ms).toISOString();
  return [
    { id: 'zap-1', osoba_id: spravce, text: 'Zavolat Kärcher kvůli servisu boxu 3\nZeptat se i na cenu nového čerpadla', ukol: true, viditelnost: 'ja',
      komu: [], hotovo: null, hotovo_kdo: null, pripomenout: iso(ted + 20 * 3600e3), pripomenuto: null, vytvoreno: iso(ted - 2 * 3600e3), upraveno: iso(ted - 2 * 3600e3) },
    { id: 'zap-2', osoba_id: spravce, text: 'Porada v pondělí v 8:00\nProbereme zimní směny a posyp.', ukol: false, viditelnost: 'vsichni',
      komu: [], hotovo: null, hotovo_kdo: null, pripomenout: null, pripomenuto: null, vytvoreno: iso(ted - 26 * 3600e3), upraveno: iso(ted - 26 * 3600e3) },
    { id: 'zap-3', osoba_id: zam, text: 'Dokoupit utěrky z mikrovlákna', ukol: true, viditelnost: 'vybrani', komu: [spravce].filter(Boolean),
      hotovo: null, hotovo_kdo: null, pripomenout: null, pripomenuto: null, vytvoreno: iso(ted - 5 * 3600e3), upraveno: iso(ted - 5 * 3600e3) },
    { id: 'zap-4', osoba_id: spravce, text: 'Zkontrolovat sůl ve změkčovači\nKdyž je pod ryskou, doplnit 2 pytle.', ukol: true, viditelnost: 'vsichni',
      komu: [], hotovo: null, hotovo_kdo: null, pripomenout: null, pripomenuto: null, pri_prichodu: true, prichod_videli: [],
      vytvoreno: iso(ted - 3 * 3600e3), upraveno: iso(ted - 3 * 3600e3) },
    { id: 'zap-5', osoba_id: spravce, text: 'Zavřít okno v technické místnosti\nV noci mrzne.', ukol: true, viditelnost: 'vsichni',
      komu: [], hotovo: null, hotovo_kdo: null, pripomenout: null, pripomenuto: null, pri_odchodu: true, odchod_videli: [],
      vytvoreno: iso(ted - 4 * 3600e3), upraveno: iso(ted - 4 * 3600e3) },
  ].filter((z) => z.osoba_id);
}

// Ukázkové prodeje: dva nevyúčtované od zaměstnance a jeden vyúčtovaný.
function ukazkoveProdeje(osoby) {
  const spravce = osoby.find((o) => o.role === 'spravce')?.id;
  const zam = osoby.filter((o) => o.role === 'zamestnanec');
  const iso = (ms) => new Date(Date.now() - ms).toISOString();
  const radek = (id, osoba_id, h, x) => ({ id, osoba_id, kusu: 1, platba: 'hotove', komu: null, den: dnesISO(new Date(Date.now() - h * 3600e3)),
    zapsal: osoba_id, zapsano: iso(h * 3600e3), vyuctovano: null, vyuctoval: null, zruseno: null, zrusil: null, ...x });
  return zam.length ? [
    radek('pro-1', zam[0].id, 3, { druh: 'voucher1000', castka: 1000, cisla: ['61'] }),
    radek('pro-2', zam[0].id, 27, { druh: 'voucher500', kusu: 2, castka: 1000, cisla: ['3', '4'], komu: 'paní z lékárny' }),
    radek('pro-3', (zam[1] || zam[0]).id, 50, { druh: 'qr', castka: 1500, platba: 'ucet', komu: 'Jan Ukázka' }),
    radek('pro-4', zam[0].id, 120, { druh: 'qr', castka: 500, komu: 'Petr Ukázka', vyuctovano: iso(72 * 3600e3), vyuctoval: spravce }),
  ] : [];
}
// Ukázkové přetažení: den s důvodem (oprava čerpadla) čeká na správce, ostatní jsou bez důvodu.
function ukazkovePretazeni(st) {
  return st.dochazka.filter((u) => u.prescas_duvod).map((u) => ({ id: uuid(), osoba_id: u.osoba_id, den: u.den, duvod: u.prescas_duvod, duvod_kdy: u.odchod || u.prichod,
    rozhodnuto_min: null, schvaleno_min: 0, rozhodl: null, rozhodnuto: null }));
}
// Ukázkové podněty: nový od zaměstnance, vyřízený s odpovědí, soukromý (vidí ho jen on a správce) a dva od kolegy.
/** Vymyšlené ohlasy z Instagramu a Facebooku (účty neexistují). */
function ukazkoveOhlasy() {
  const pred = (minut) => new Date(Date.now() - minut * 60e3).toISOString();
  const zprava = (my, text, minut) => ({ my, text, kdy: pred(minut) });
  const o = (x) => ({ id: uuid(), sit: 'ig', druh: 'komentar', externi_id: uuid(), odpovedet_na: 'x', konverzace: null, oslovit: null, autor: null, text: null, prispevek: null, odkaz: 'https://www.instagram.com/ehrle_mycka_kralupy/',
    doporucuje: null, stav: 'novy', navrhy: null, navrh: null, rada: null, navrh_od: null, odpoved: null, vyridil: null, vyrizeno: null, ...x });
  return {
    napojeni: { id: 1, v_noci: true, pripojeno: pred(60 * 24 * 3), ig_jmeno: 'ehrle_mycka_kralupy', fb_jmeno: 'Ehrle myčka Kralupy', posledni_uspech: pred(1), chyba: null, varovani: null, zpravy: { ig: { ok: true, konverzaci: 12 }, fb: { ok: true, konverzaci: 3 } }, claude_model: 'Claude Opus 5.6', claude_chyba: null },
    seznam: [
      o({ autor: '@ukazka_octavia', text: 'Jede u vás teplá voda i v mrazu? Mám kola úplně bílá od soli 😅', prispevek: 'Sůl na podvozku nevidíš. Rez později jo.', kdy: pred(2),
        navrhy: ['Jede, teplá je ve všech pěti boxech i v mrazu. A na ta kola vem modrou pistoli, ta je přímo na disky 💦', 'Jede, ve všech pěti boxech 💦',
          'Jede a sůl z toho radost nemá 😄 Co to je za káru?'] }),
      o({ druh: 'zprava', autor: '@ukazka_karavan', text: 'Super, díky. A kolik to vyjde?\nMá 6 metrů.', kdy: pred(9), odkaz: 'https://www.instagram.com/direct/inbox/',
        konverzace: [zprava(false, 'Ahoj, umyju u vás karavan?', 64), zprava(true, 'Ahoj, jasně! Zajeď do boxu 5, má vjezd 4,5 metru.', 51), zprava(false, 'Super, díky. A kolik to vyjde?', 10), zprava(false, 'Má 6 metrů.', 9)],
        navrhy: ['Platíš jen čas: 100 Kč je skoro 6 minut. Celé auto i s pěnou a voskem vyjde kolem dvou stovek, na karavan počítej o něco víc 💦', 'Platí se čas, 100 Kč je 5:50 min.',
          'Záleží, jak dlouho si s ním budeš hrát 😄 100 Kč je skoro 6 minut a programy přepínáš, jak chceš. Kdy se chystáš?'] }),
      o({ sit: 'fb', autor: 'Pavel U.', text: 'Vejde se k vám Ducato s nástavbou? Má to 3,2 metru.', prispevek: 'Box 5 je i pro dodávky a kamiony', odkaz: 'https://www.facebook.com/', kdy: pred(38),
        navrhy: ['Vejde se v pohodě. Zajeď do boxu 5, vjezd má 4,5 metru na výšku a programy stojí stejně jako jinde.', 'Vejde, box 5 má vjezd 4,5 metru 💦',
          'Do boxu 5 se vejde i kamion, takže Ducato tam bude mít místa dost 😄 Je to obytňák?'] }),
      o({ druh: 'oznaceni', odpovedet_na: null, autor: '@ukazka_combi', text: 'Nedělní koupel 🫧', kdy: pred(60 * 5),
        navrhy: ['Tomu říkám správně strávená neděle 🔥 Kolik pěny padlo?', 'Nádhera 😍', 'A teď hlavně ať do pondělí neprší 😄 Dával jsi na konec vosk?'] }),
      o({ druh: 'pozvanka', odpovedet_na: null, autor: '@ukazka_detailing', text: 'Před a po. Myčka Kralupy a čtyři hodiny práce.', kdy: pred(60 * 26) }),
      o({ autor: '@ukazka_ucetni', text: 'Super příspěvek! Kdyby vás trápilo účetnictví, ozvěte se nám do zpráv 📊', prispevek: 'Dárkové poukazy', kdy: pred(60 * 30), rada: 'Reklama účetní firmy. Stačí to nechat být.',
        navrhy: ['Díky, účetnictví máme čisté stejně jako boxy 😄', 'Díky, máme vyřešeno.', 'Nabídku teď nepotřebujeme, ale auto vám umyjeme rádi 💦'] }),
      o({ autor: '@ukazka_fabie', text: '😍🔥🔥', prispevek: 'Růžová pěna ve všech boxech', kdy: pred(60 * 50), stav: 'odpovezeno', odpoved: 'Růžová ti sluší 😍', vyrizeno: pred(60 * 49) }),
      o({ autor: '@ukazka_superb', text: 'Kolik stojí vosk?', prispevek: 'Zimní mytí', kdy: pred(60 * 72), stav: 'jinde', odpoved: 'Jako všechno, platíš jen čas.', vyrizeno: pred(60 * 71) }),
    ],
  };
}
function ukazkovePodnety(osoby) {
  const spravce = osoby.find((o) => o.role === 'spravce')?.id;
  const [zam, kolega] = osoby.filter((o) => o.role === 'zamestnanec').map((o) => o.id);
  const iso = (ms) => new Date(Date.now() - ms).toISOString();
  if (!zam) return [];
  return [
    { id: 'pod-1', osoba_id: zam, text: 'Dát k vysavačům větší koš\nV sobotu odpoledne je vždycky plný a lidi to házejí vedle.', stav: 'novy',
      odpoved: null, vyridil: null, vyrizeno: null, videl_autor: null, vytvoreno: iso(5 * 3600e3), upraveno: iso(5 * 3600e3) },
    { id: 'pod-2', osoba_id: zam, text: 'Háček na hadici do technické místnosti', stav: 'hotovo', odpoved: 'Dobrý nápad, visí vedle kompresoru.',
      vyridil: spravce, vyrizeno: iso(20 * 3600e3), videl_autor: null, vytvoreno: iso(70 * 3600e3), upraveno: iso(70 * 3600e3) },
    { id: 'pod-5', osoba_id: zam, text: 'Šly by mi v lednu posunout směny? Radši bych to řešil jen s tebou.', soukromy: true, stav: 'novy',
      odpoved: null, vyridil: null, vyrizeno: null, videl_autor: null, vytvoreno: iso(3 * 3600e3), upraveno: iso(3 * 3600e3) },
    { id: 'pod-3', osoba_id: kolega, text: 'Cedule s návodem i k měničce', stav: 'resime', odpoved: null, vyridil: spravce, vyrizeno: iso(30 * 3600e3),
      videl_autor: iso(28 * 3600e3), vytvoreno: iso(50 * 3600e3), upraveno: iso(50 * 3600e3) },
    { id: 'pod-4', osoba_id: kolega, text: 'Zásoba žárovek do boxů', stav: 'ted_ne', odpoved: 'Teď stačí to, co je ve skladu.', vyridil: spravce, vyrizeno: iso(90 * 3600e3),
      videl_autor: iso(80 * 3600e3), vytvoreno: iso(120 * 3600e3), upraveno: iso(120 * 3600e3) },
  ].filter((p) => p.osoba_id);
}

function ukazkoveAkce(osoby) {
  const dnes = dnesISO();
  const vcera = new Date(Date.now() - 86400000).toISOString();
  const kdo = (id) => (osoby.some((o) => o.id === id) ? id : null);
  const akce = (den, nazev, navic = {}) => ({ id: uuid(), den, zacatek: null, konec: null, nazev, popis: null, plan_id: null, mista: [],
    osoba_id: null, zalozil: 'u-spravce', zalozeno: vcera, zmenil: 'u-spravce', zmeneno: vcera, ...navic });
  return [
    akce(pridejDny(dnes, 1), 'Čištění sítka u čerpadla', { plan_id: 'sitko_cerpadlo', mista: ['box5', 'box1'], osoba_id: kdo('u-zam1'),
      zacatek: '07:30:00', konec: '09:00:00', popis: 'Nejdřív Box 5 a Box 1, jsou nejdéle po termínu.' }),
    akce(pridejDny(dnes, 2), 'Dovoz chemie', { zacatek: '10:00:00', osoba_id: kdo('u-zam1'), popis: 'Převzít a uložit do technické místnosti.' }),
    akce(pridejDny(pondeliTydne(dnes), 8), 'Revize hasicích přístrojů', { zacatek: '09:00:00', konec: '10:00:00' }),
  ];
}

function vytvorUkazku(zdroj) {
  const dnes = dnesISO();
  const osoby = zdroj?.osoby || VYCHOZI_LIDE;
  let odecty = zdroj?.odecty;
  if (!odecty) {
    odecty = [];
    BOXY.forEach((b, i) => {
      for (let t = 10; t >= 1; t--) odecty.push({ misto_id: b, datum: pridejDny(dnes, -7 * t - (denVTydnu(dnes) - 1)), mth: 2400 + i * 200 + (10 - t) * 18 });
    });
  }
  const zaznamy = (zdroj?.zaznamy || []).map((z) => ({ id: uuid(), provedl: z.notion_autor === 'M' ? 'u-spravce' : null, zapsano: `${z.datum}T12:00:00Z`, fotky: [], ...z }));
  const ukoly = (zdroj?.ukoly || []).map((u) => ({ id: uuid(), stav: 'otevreno', fotky: [], zalozil: u.notion_autor === 'M' ? 'u-spravce' : null, ...u, zalozeno: `${u.zalozeno}T12:00:00Z` }));
  // Docházka za dva týdny podle pravidla 8 h za den pro všechny dohromady: většinou jeden člověk na 8 h,
  // někdy dva po 4 h. Jednou se přetáhlo kvůli opravě (s důvodem), jednou bez důvodu. Jeden zapomenutý odchod.
  const dochazka = [];
  const zam = osoby.filter((x) => x.role === 'zamestnanec');
  const iso = (den, hod) => new Date(`${den}T${String(Math.floor(hod)).padStart(2, '0')}:${hod % 1 ? '30' : '00'}:00+01:00`).toISOString();
  const usek = (o, den, t, od, do_, navic = {}) => ({ id: uuid(), osoba_id: o.id, den, prichod: iso(den, od), odchod: iso(den, do_),
    odeslano: {}, vyplaceno: t > 7, rucne_upraveno: false, zaloha_kc: null, prescas_duvod: null, ...navic });
  for (let t = 14; t >= 1 && zam.length; t--) {
    const den = pridejDny(dnes, -t);
    const a = zam[t % zam.length];
    const b = zam[(t + 2) % zam.length];
    if (t === 5) {
      dochazka.push(usek(a, den, t, 7.5, 12), usek(a, den, t, 12.5, 17, { prescas_duvod: 'Oprava čerpadla Box 2 – nešel tlak' }));
    } else if (t === 3 && a !== b) {
      dochazka.push(usek(a, den, t, 7.5, 12), usek(a, den, t, 12.5, 16), usek(b, den, t, 16, 17.5));
    } else if (t % 4 === 0 && a !== b) {
      dochazka.push(usek(a, den, t, 7, 11), usek(b, den, t, 12, 16));
    } else {
      dochazka.push(usek(a, den, t, 7.5, 12), usek(a, den, t, 12.5, 16));
    }
  }
  // Zapomenutý odchod: poslední úsek prvního zaměstnance, ať je vidět, jak ho správce doplní.
  const posledniPrvniho = dochazka.filter((u) => u.osoba_id === zam[0]?.id).at(-1);
  if (posledniPrvniho) posledniPrvniho.odchod = null;
  const sazby = zdroj?.sazby || osoby.filter((x) => x.role === 'zamestnanec').map((o) => ({ osoba_id: o.id, sazba_kc_h: 180, vyplata: 'tyden' }));
  // Zálohy na výplatu s datem (db/027): jedna od správce před 9 dny, jedna si zaměstnanec zapsal sám předevčírem.
  const zalohyVyplaty = zam.length ? [
    { id: uuid(), osoba_id: zam[9 % zam.length].id, den: pridejDny(dnes, -9), castka: 1000, poznamka: 'hotově', vyplaceno: true,
      zapsal: 'u-spravce', zapsano: `${pridejDny(dnes, -9)}T15:00:00Z`, zmenil: null, zmeneno: null },
    { id: uuid(), osoba_id: zam[0].id, den: pridejDny(dnes, -2), castka: 1500, poznamka: 'z pokladny', vyplaceno: false,
      zapsal: zam[0].id, zapsano: `${pridejDny(dnes, -2)}T16:10:00Z`, zmenil: null, zmeneno: null },
  ] : [];
  // Denní rutina za posledních 6 dní: kdo ji dělal a v kolik odklikl (ráno technika, úklid jiný člověk, večer panel).
  const rutina = [];
  const lide = osoby.filter((x) => x.role === 'zamestnanec');
  const cas = (den, min) => new Date(`${den}T${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}:00+01:00`).toISOString();
  for (let t = 6; t >= 1; t--) {
    const den = pridejDny(dnes, -t);
    const polozky = polozkyDne({ polozky: RUTINA, dnes: den, zimniProvoz: true });
    const rano = lide[t % lide.length];
    const uklid = lide[(t + 1) % lide.length];
    let minuta = 7 * 60 + 32 + (t % 3) * 9;
    const hotovych = t === 2 ? polozky.length - 7 : polozky.length;
    // Co se nestihlo i jindy (Michal 11. 12.: kolik dní se položka nedělá a kdo ji vynechal): bílé spáry už 3 dny,
    // oklepávače 2 dny, šneky v Boxu 2 jen včera.
    const vynechano = { 3: ['spary|mycka'], 1: ['spary|mycka', 'oklepavace|mycka', 'snek|box2'] }[t] || [];
    for (const p of polozky.slice(0, hotovych).filter((x) => !vynechano.includes(x.klic))) {
      minuta += p.polozka.sekce === 'uklid' ? 7 : 1 + ((minuta + t) % 3);
      const problem = t === 3 && p.polozka.id === 'funkce' && p.misto_id === 'box4';
      const kdy = cas(den, p.polozka.sekce === 'odchod' ? 17 * 60 + 4 + t : minuta);
      // Jeden den bez signálu v technické místnosti: odkliknuto ráno, odesláno až venku.
      const bezSignalu = t === 4 && p.polozka.sekce === 'technika';
      rutina.push({
        den, polozka_id: p.polozka.id, misto_id: p.misto_id, vysledek: problem ? 'problem' : 'ok',
        poznamka: problem ? 'RIM: slabý tlak' : null, ukol_id: null,
        zapsal: p.polozka.sekce === 'uklid' || p.polozka.sekce === 'odchod' ? uklid.id : rano.id,
        odklik: kdy, zapsano: bezSignalu ? cas(den, 8 * 60 + 52) : kdy,
      });
    }
  }
  // Dny rutiny se seznamem položek, jak ho posílá appka; počty a razítko jako v databázi.
  const rutinaDny = [...new Set(rutina.map((z) => z.den))].map((den) => souhrnDneRutiny({
    den, polozky: polozkyDne({ polozky: RUTINA, dnes: den, zimniProvoz: true }).map((p) => p.klic),
  }, rutina));
  return { verze: 6, osoby, odecty, zaznamy, ukoly, rutina, rutinaDny, dochazka, sazby, zalohyVyplaty, zalohy027: true,
    plany: structuredClone(PLANY), nastaveni: structuredClone(NASTAVENI) };
}

function ukazkaData(config) {
  // Náhled pro zaměstnance má vlastní klíč (nesmíchá se s Michalovou ukázkou) a jen vybrané lidi k přihlášení.
  const zdrojUkazky = typeof window !== 'undefined' ? window.MYCKA_UKAZKA : null;
  const KLIC = zdrojUkazky?.klic || 'mycka.ukazka.v6';
  const KLIC_JA = zdrojUkazky?.klic ? `${zdrojUkazky.klic}.ja` : 'mycka.ukazka.ja';
  const smiSe = (id) => !zdrojUkazky?.prihlaseni || zdrojUkazky.prihlaseni.includes(id);
  let st = nacti(KLIC);
  if (!st) { st = vytvorUkazku(zdrojUkazky); uloz(KLIC, st); }
  st.hlaseni ??= [];
  st.posypy ??= [];
  st.odstavky ??= [];
  st.pohyby ??= [];
  const zdroj = typeof window !== 'undefined' ? window.MYCKA_UKAZKA : null;
  for (const k of ['kontakty', 'dily', 'nakup', 'navody']) st[k] ??= structuredClone(zdroj?.[k] || []);
  st.smeny ??= ukazkoveSmeny(st.osoby);
  // Sud RIMu: Michalova kalibrace 27. 11. 2026 (120 l při 28 %), večer po zavření.
  st.rimKalibrace ??= [{ id: 'rim-kal-1', cas: '2026-11-27T20:00:00.000Z', objem: 120, podil: 0.28, stupne: null,
    poznamka: 'Kalibrace 27. 11.: 120 l při 28 %', zapsal: 'u-spravce', zapsano: '2026-11-27T20:00:00.000Z' }];
  st.rimMichani ??= [];
  st.panelOdecty ??= structuredClone(zdroj?.panelOdecty || []);
  st.akce ??= ukazkoveAkce(st.osoby);
  st.zadosti ??= [];
  st.zalohyVyplaty ??= [];
  // Chemie, katalog zařízení, vodoměr a vyúčtování (db/041) – vymyšlené hodnoty pro ukázku
  if (!st.ukazka041) {
    st.ukazka041 = true;
    const den = (n) => `${pridejDny(dnesISO(), n)}T09:00:00.000Z`;
    for (const [nazev, skladem, min, spotreba] of [['Aktivní pěna', 14, 7, 1], ['Vosk', 9, 4, 0.5], ['Prášek', 3, 8, 0.4], ['Finisher', 11, 4, 0.3]]) {
      const id = uuid();
      st.dily.push({ id, nazev, okruh: 'chemie', jednotka: 'ks', skladem, min_zasoba: min, cena_kc: null, nabidky: [], aktivni: true });
      st.pohyby.push({ id: uuid(), dil_id: id, druh: 'inventura', zmena: 0, stav_po: Math.round(skladem + spotreba * 20), poznamka: 'Inventura', zapsal: null, zapsano: den(-20) });
      st.pohyby.push({ id: uuid(), dil_id: id, druh: 'vydej', zmena: -Math.round(spotreba * 20), stav_po: skladem, poznamka: null, zapsal: null, zapsano: den(-2) });
    }
    st.zarizeni = [
      { id: uuid(), nazev: 'Vysokotlaké čerpadlo', okruh: 'vt_voda', vyrobce: 'Ukázka', model: 'VT 15', vyrobni_cislo: null, parametry: '15 l/min, 150 bar', rok: '2019', mista: ['box1'], overit: false, poznamka: null, fotky: [], poradi: 0, aktivni: true },
      { id: uuid(), nazev: 'Změkčovač vody', okruh: 'uprava_vody', vyrobce: 'Ukázka', model: 'ZM 2', vyrobni_cislo: null, parametry: null, rok: null, mista: ['technicka'], overit: true, poznamka: 'Ověřit model na štítku.', fotky: [], poradi: 0, aktivni: true },
      { id: uuid(), nazev: 'Vysavač', okruh: 'vysavace', vyrobce: 'Ukázka', model: 'V1', vyrobni_cislo: null, parametry: null, rok: null, mista: ['vys1', 'vys2'], overit: false, poznamka: null, fotky: [], poradi: 0, aktivni: true },
    ];
    st.vodomer = [[-45, 8100], [-31, 8310], [-17, 8520], [-3, 8735]].map(([n, stav]) => ({ id: uuid(), meridlo: 'voda', datum: pridejDny(dnesISO(), n), stav, poznamka: null, zapsal: null, zapsano: den(n) }));
    const minuly = `${pridejDny(`${dnesISO().slice(0, 7)}-01`, -1).slice(0, 7)}-01`;
    const gj = [11, 12, 1, 2, 3].includes(Number(minuly.slice(5, 7))) ? 36 : 15;   // v zimě hřeje i podlaha v boxech
    const zakladE = 36780 + gj * 610;
    st.vyuctovani = [{ id: uuid(), cislo: 'UKAZKA-1', dodavatel: 'Pronajímatel (ukázka)', obdobi: minuly, obdobi_do: null, elektrina_kwh: 4000, elektrina_kc: 24000,
      elektrina_sprava_kc: 7000, voda_m3: 420, voda_kc: 5600, voda_sprava_kc: 180, teplo_gj: gj, teplo_kc: gj * 610, ostatni_kc: null, zaklad_kc: zakladE,
      dph_kc: Math.round(zakladE * 21) / 100, celkem_kc: Math.round(zakladE * 121) / 100, k_uhrade_kc: Math.round(zakladE * 1.21), polozky: [], pdf: null, zdroj: 'rucne', poznamka: 'Vymyšlená faktura pro ukázku.' }];
  }
  st.zarizeni ??= [];
  st.vodomer ??= [];
  st.vyuctovani ??= [];
  st.testyUniku ??= [];
  // Rozbor energií (db/043): půl roku vymyšlených vyúčtování a týdenní odečty vodoměru s jedním únikem
  if (!st.ukazka043) {
    st.ukazka043 = true;
    const prvni = (n) => `${pridejDny(`${dnesISO().slice(0, 7)}-01`, -28 * n).slice(0, 7)}-01`;
    const mesicu = [6, 5, 4, 3, 2].map(prvni).filter((m, i, a) => a.indexOf(m) === i && !st.vyuctovani.some((v) => v.obdobi === m));
    mesicu.forEach((obdobi, i) => {
      const kwh = 3200 + i * 250;
      const cena = 3.6 + i * 0.35;
      const m3 = 300 + (i === 2 ? 140 : i * 8);
      st.vyuctovani.push({ id: uuid(), cislo: `UKAZKA-${i + 2}`, dodavatel: 'Pronajímatel (ukázka)', obdobi, obdobi_do: null, elektrina_kwh: kwh,
        elektrina_kc: Math.round(kwh * cena * 100) / 100, elektrina_sprava_kc: Math.round(kwh * 1.75 * 100) / 100, voda_m3: m3, voda_kc: Math.round(m3 * 13.33 * 100) / 100,
        voda_sprava_kc: 180, teplo_gj: 12 + i, teplo_kc: (12 + i) * 610, ostatni_kc: null, zaklad_kc: null, dph_kc: null, celkem_kc: null, k_uhrade_kc: null,
        polozky: [], pdf: null, zdroj: 'rucne', poznamka: 'Vymyšlená faktura pro ukázku.' });
    });
    if (st.vodomer.length < 6) {
      const zaklad = Number(st.vodomer.reduce((m, o) => Math.max(m, Number(o.stav) || 0), 0)) || 8000;
      st.vodomer = [];
      for (let t = 8, stav = zaklad; t >= 1; t--) {
        stav += t === 2 ? 190 : 98;   // předposlední týden únik
        st.vodomer.push({ id: uuid(), meridlo: 'voda', datum: pridejDny(dnesISO(), -7 * t), stav, poznamka: null, zapsal: null, zapsano: `${pridejDny(dnesISO(), -7 * t)}T08:00:00.000Z` });
      }
    }
  }
  // Hlídání vody (db/044): 4 týdny denních odečtů vodoměru a motohodin od robota, únik u osmózy (−9. až −4. den),
  // test úniku ho našel a plovák se vyměnil. Dnešní odečet chybí, ať je vidět výzva na úvodu.
  if (!st.ukazka044) {
    st.ukazka044 = true;
    const dnes = dnesISO();
    const od = pridejDny(dnes, -28);
    const rady = radyOdectu(st.odecty);
    const zacatky = new Map(BOXY.map((b) => [b, mthKDatu(rady.get(b), od) ?? 2400]));
    st.odecty = st.odecty.filter((o) => o.datum <= od);
    const vodaOd = Number(stavMeridlaKDatu(radaVodomeru(st.vodomer), od) ?? 8000);
    st.vodomer = [];   // starší týdenní odečty pryč – ukázka je o denních odečtech
    let stav = Math.round(vodaOd);
    st.vodomer.push({ id: uuid(), meridlo: 'voda', datum: od, stav, poznamka: null, zapsal: null, zapsano: `${od}T07:40:00.000Z` });
    const mth = new Map(zacatky);
    BOXY.forEach((b) => st.odecty.push({ misto_id: b, datum: od, mth: mth.get(b), zdroj: 'robot', zapsal: null, zapsano: `${od}T20:01:00.000Z` }));
    for (let k = 27; k >= 1; k--) {
      const den = pridejDny(dnes, -k);
      let celkem = 0;
      BOXY.forEach((b, i) => {
        const naDen = 1 + ((k * 7 + i * 3) % 5) + [0, 2, 4, 1, 3][k % 5];   // rušnější a klidnější dny (15–35 mth za den)
        celkem += naDen;
        mth.set(b, mth.get(b) + naDen);
        st.odecty.push({ misto_id: b, datum: den, mth: mth.get(b), zdroj: 'robot', zapsal: null, zapsano: `${den}T20:01:00.000Z` });
      });
      // mytí 450 l na motohodinu, mimo mytí 1,2 m³ za den; únik u osmózy 3 m³ za den od 9. do 4. dne zpátky
      stav = Math.round((stav + 1.2 + 0.45 * celkem + (k <= 9 && k >= 4 ? 3 : 0)) * 1000) / 1000;
      st.vodomer.push({ id: uuid(), meridlo: 'voda', datum: den, stav, poznamka: null, zapsal: null, zapsano: `${den}T07:40:00.000Z` });
    }
    const cas = (den, hhmm) => new Date(`${den}T${hhmm}:00+01:00`).toISOString();
    const den4 = pridejDny(dnes, -4);
    const s4 = Number(st.vodomer.find((o) => o.datum === den4)?.stav || stav);
    st.testyUniku.push(
      { id: uuid(), zacatek: cas(den4, '21:10'), stav_zacatek: s4 + 0.412, konec: cas(den4, '21:40'), stav_konec: s4 + 0.474, boxy_staly: true,
        poznamka: 'všechno otevřené', zapsal: null, ukoncil: null, zapsano: cas(den4, '21:10') },
      { id: uuid(), zacatek: cas(den4, '21:42'), stav_zacatek: s4 + 0.475, konec: cas(den4, '22:02'), stav_konec: s4 + 0.475, boxy_staly: true,
        poznamka: 'zavřený přívod do osmózy', zapsal: null, ukoncil: null, zapsano: cas(den4, '21:42') });
    st.zaznamy.push({ id: uuid(), plan_id: null, ukol_id: null, nazev: 'Vyměněný plovákový ventil v nádrži osmózy (přetékal)', mista: ['mycka'],
      datum: pridejDny(dnes, -3), mth: null, mth_odhad: false, naklady: 450, poznamka: null, fotky: [], provedl: 'u-spravce', zapsano: `${pridejDny(dnes, -3)}T10:00:00Z` });
  }
  if (!st.zalohy027) {
    for (const u of st.dochazka) {
      if (Number(u.zaloha_kc) > 0) {
        st.zalohyVyplaty.push({ id: uuid(), osoba_id: u.osoba_id, den: u.den, castka: Number(u.zaloha_kc), poznamka: 'zapsáno u docházky',
          vyplaceno: Boolean(u.vyplaceno), zapsal: null, zapsano: new Date().toISOString(), zmenil: null, zmeneno: null });
      }
      u.zaloha_kc = null;
    }
    st.zalohy027 = true;
  }
  // Upozornění z webu (30. 11.): správce dostává nové firmy i členy Klubu, ostatní si zapnou sami.
  // Od 3. 12. (jako db/019) správci i opravy docházky; závady od zákazníků chodí všem povinně (nejsou v přepínačích).
  st.upozorneni ??= ukazkovaUpozorneni();
  for (const o of st.osoby) o.upozorneni ??= o.role === 'spravce' ? ['dochazka', 'firma', 'klub'] : [];
  if (!st.oznameni019) {
    for (const o of st.osoby) if (o.role === 'spravce') o.upozorneni = [...new Set([...o.upozorneni, 'dochazka'])].sort();
    st.oznameni019 = true;
  }
  // Ukázka založená před 29. 11.: doplnit náročnost a návod k plánům a oprávnění lidem (jako v databázi).
  for (const p of st.plany) {
    const vychozi = PLANY.find((x) => x.id === p.id);
    p.narocnost ??= vychozi?.narocnost || 'zelena';
    if (p.navod_id === undefined) p.navod_id = vychozi?.navod_id ?? null;
  }
  for (const o of st.osoby) o.opravneni ??= [...(zdroj?.osoby || []), ...VYCHOZI_LIDE].find((x) => x.id === o.id)?.opravneni || 'zelena';
  // Tržby, náklady a odvozy z Michalových tabulek; při novém převodu (verze) se ukázka tržeb načte znovu.
  if (st.trzbyVerze !== 2) {
    st.trzby = structuredClone(zdroj?.trzby || []);
    st.trzbyHistorie = [];
    st.naklady = structuredClone(zdroj?.naklady || []);
    st.nakladyHistorie = [];
    st.odvozy = structuredClone(zdroj?.odvozy || []);
    st.nastaveni = { ...(st.nastaveni || {}), ...structuredClone(zdroj?.nastaveniTrzeb || {}) };
    st.trzbyVerze = 2;
  }
  const ulozit = () => uloz(KLIC, st);
  const KLIC_CEKANI = `${KLIC_JA}.cekani`;
  const d = { rezim: 'ukazka', ja: nacti(KLIC_JA), cekani: nacti(KLIC_CEKANI), offline: false };
  if (d.ja && !smiSe(d.ja.id)) d.ja = null;
  if (d.ja) d.ja.upozorneni = st.osoby.find((o) => o.id === d.ja.id)?.upozorneni || d.ja.upozorneni || [];
  const kdo = () => d.ja?.id;
  const ted = () => new Date().toISOString();
  const chyba = (text) => { throw new ChybaApi(text, 400); };

  d.fronta = { pocet: () => 0, chyby: () => [], zahodChybu() {}, async zkusChybuZnovu() {}, async odesli() {} };
  d.priZmene = () => () => {};
  d.osobyKVyberu = () => st.osoby.filter((o) => smiSe(o.id) && !skoncilPristup(o));
  d.obnovit = async () => {
    if (!d.cekani) return d.ja;
    const o = st.osoby.find((x) => x.id === d.cekani.id);
    if (o && o.aktivni && !skoncilPristup(o)) {
      d.ja = { ...o, heslo_zmeneno: true };
      d.cekani = null;
      uloz(KLIC_JA, d.ja);
    } else if (o) d.cekani = { ...d.cekani, stav: 'konec', platnost_do: o.platnost_do };
    uloz(KLIC_CEKANI, d.cekani);
    return d.ja;
  };
  d.cekatNaProdlouzeni = () => {
    d.cekani = { stav: 'konec', id: d.ja?.id, jmeno: d.ja?.jmeno, platnost_do: d.ja?.platnost_do };
    d.ja = null;
    uloz(KLIC_JA, null);
    uloz(KLIC_CEKANI, d.cekani);
  };
  const kodZadosti = () => {
    const znaky = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    const s = Array.from({ length: 6 }, () => znaky[Math.floor(Math.random() * znaky.length)]).join('');
    return `${s.slice(0, 3)}-${s.slice(3)}`;
  };
  d.pozadatBrigadu = async ({ jmeno, poznamka, do_kdy = null }) => {
    if (String(jmeno || '').trim().length < 2) chyba('Napiš své jméno a příjmení.');
    const z = { id: uuid(), jmeno: jmeno.trim().slice(0, 60), email: null, typ: 'brigada', kod: kodZadosti(),
      poznamka: String(poznamka || '').trim() || null, do_kdy: do_kdy && do_kdy >= dnesISO() ? do_kdy : null, vytvoreno: ted() };
    st.zadosti.push(z);
    ulozit();
    d.cekani = { stav: 'ceka', id: z.id, jmeno: z.jmeno, kod: z.kod, do_kdy: z.do_kdy };
    uloz(KLIC_CEKANI, d.cekani);
    return { ok: true, kod: z.kod };
  };
  d.prihlasit = async (id) => {
    if (!smiSe(id)) chyba('V tomhle náhledu se za tohohle člověka přihlásit nejde.');
    d.ja = { ...st.osoby.find((o) => o.id === id), heslo_zmeneno: true };
    uloz(KLIC_JA, d.ja);
    return d.ja;
  };
  d.odhlasit = async () => { await vypnoutOznameni(d).catch(() => {}); d.ja = null; d.cekani = null; uloz(KLIC_JA, null); uloz(KLIC_CEKANI, null); };
  d.nastavitHeslo = async () => {};
  d.pripravOffline = async () => {};
  d.zmenitHeslo = async () => {};
  d.reset = () => {
    try { localStorage.removeItem(KLIC); localStorage.removeItem(KLIC_JA); } catch { /* bez úložiště */ }
  };

  // Brigádník vidí jen zelené činnosti (jako pravidla v databázi).
  d.zaklad = async () => ({ mista: MISTA, plany: d.ja?.role === 'brigada' ? st.plany.filter((p) => (p.narocnost || 'zelena') === 'zelena') : st.plany,
    rutina: RUTINA, nastaveni: { ...NASTAVENI, vouchery_pocty: { voucher500: 50, voucher1000: 50 }, pretazeni_od: pridejDny(dnesISO(), -31), ...st.nastaveni }, osoby: st.osoby });
  // Žádosti o přístup (v ukázce bez účtů a hesel – schválený se objeví mezi lidmi k výběru).
  d.poslatZadost = async ({ jmeno, email, heslo, poznamka }) => {
    if (!String(jmeno || '').trim() || !/^\S+@\S+\.\S+$/.test(String(email || '').trim())) chyba('Vyplň jméno a platný e-mail.');
    if (String(heslo || '').length < 8) chyba('Heslo musí mít aspoň 8 znaků.');
    const e = email.trim().toLowerCase();
    if (st.osoby.some((o) => o.email === e) || st.zadosti.some((z) => z.email === e)) chyba('S tímhle e-mailem už účet nebo žádost je. Zkus se přihlásit, nebo napiš Michalovi.');
    const kod = kodZadosti();
    st.zadosti.push({ id: uuid(), jmeno: jmeno.trim().slice(0, 60), email: e, typ: 'ucet', kod, poznamka: String(poznamka || '').trim() || null, vytvoreno: ted() });
    ulozit();
    return { ok: true, kod };
  };
  d.zadosti = async () => (d.ja?.role === 'spravce' ? [...st.zadosti] : []);
  d.schvalitZadost = async (id, { role, oblasti = [], platnost_do = null, opravneni = 'zelena' }) => {
    const z = st.zadosti.find((x) => x.id === id);
    if (!z) chyba('Žádost už není – možná ji mezitím někdo vyřídil.');
    if (z.typ === 'brigada') role = 'brigada';
    if (role === 'nahled' && !oblasti.length) chyba('Vyber aspoň jednu oblast, kterou uvidí.');
    if (role === 'brigada' && !platnost_do) chyba('U brigády nastav, do kdy přístup platí.');
    st.osoby.push({ id, jmeno: z.jmeno, email: z.email, role, aktivni: true, opravneni: role === 'zamestnanec' ? opravneni : 'zelena',
      oblasti: role === 'nahled' ? oblasti : [], platnost_do });
    st.zadosti = st.zadosti.filter((x) => x.id !== id);
    ulozit();
    return { ok: true };
  };
  d.zamitnoutZadost = async (id) => { st.zadosti = st.zadosti.filter((x) => x.id !== id); ulozit(); return { ok: true }; };
  d.odecty = async ({ od } = {}) => st.odecty.filter((o) => !od || o.datum >= od);
  st.odklady ??= [];
  d.posledni = async () => {
    const out = new Map();
    for (const z of [...st.zaznamy].sort((a, b) => (a.datum + a.zapsano < b.datum + b.zapsano ? 1 : -1))) {
      if (!z.plan_id) continue;
      for (const m of z.mista) {
        const k = `${z.plan_id}|${m}`;
        if (!out.has(k)) out.set(k, { plan_id: z.plan_id, misto_id: m, datum: z.datum, mth: z.mth, provedl: z.provedl, zaznam_id: z.id });
      }
    }
    // odklady k poslednímu úkonu (jako pohled plan_posledni z db/022)
    return [...out.values()].map((p) => {
      const odklady = st.odklady.filter((o) => o.zaznam_id === p.zaznam_id && o.plan_id === p.plan_id && o.misto_id === p.misto_id)
        .sort((a, b) => (a.kdy < b.kdy ? -1 : 1));
      const soucet = (k) => odklady.reduce((a, o) => a + (Number(o[k]) || 0), 0) || null;
      return { ...p, odlozeno_dni: soucet('o_dni'), odlozeno_mth: soucet('o_mth'), odklady: odklady.length ? odklady : null };
    });
  };
  d.odlozitUkon = async ({ plan_id, mista, o_dni = null, o_mth = null, duvod = null }) => {
    jenSpravce();
    const plan = st.plany.find((p) => p.id === plan_id);
    if (!plan || plan.typ === 'potreba') chyba('Úkon „podle potřeby“ nemá termín, není co odložit.');
    if (plan.typ === 'dny' ? !(o_dni >= 1) : !(o_mth >= 1)) chyba(plan.typ === 'dny' ? 'Odlož ho aspoň o 1 den.' : 'Odlož ho aspoň o 1 motohodinu.');
    const posledni = await d.posledni();
    for (const misto_id of mista) {
      const p = posledni.find((x) => x.plan_id === plan_id && x.misto_id === misto_id);
      if (!p) chyba('Na tomhle místě ještě není žádný zápis úkonu – není od čeho odkládat.');
      st.odklady.push({ id: uuid(), plan_id, misto_id, zaznam_id: p.zaznam_id, o_dni: plan.typ === 'dny' ? o_dni : null,
        o_mth: plan.typ === 'mth' ? o_mth : null, duvod: String(duvod || '').trim() || null, kdo: kdo(), kdy: ted() });
    }
    ulozit();
  };
  d.zrusitOdklad = async (ids) => { jenSpravce(); st.odklady = st.odklady.filter((o) => !ids.includes(o.id)); ulozit(); };
  d.zaznamy = async ({ limit = 60 } = {}) => [...st.zaznamy]
    .sort((a, b) => (a.datum + a.zapsano < b.datum + b.zapsano ? 1 : -1)).slice(0, limit);
  d.ukoly = async ({ vsechny = false } = {}) => st.ukoly.filter((u) => vsechny || u.stav !== 'hotovo')
    .sort((a, b) => (b.urgentni - a.urgentni) || (a.zalozeno < b.zalozeno ? 1 : -1));
  d.rutina = async (den) => st.rutina.filter((r) => r.den === den);
  d.rutinaOd = async (od, do_ = dnesISO()) => st.rutina.filter((r) => r.den >= od && r.den <= do_);
  d.rutinaOdkliky = async (od, do_) => st.rutina.filter((r) => r.den >= od && r.den <= do_)
    .map(({ den, polozka_id, misto_id, zapsal }) => ({ den, polozka_id, misto_id, zapsal }));
  // Jako rutina_v_praci (db/045): den a člověk z docházky všech, bez časů – vidí každý z týmu.
  d.rutinaVPraci = async (od, do_) => [...new Map(st.dochazka.filter((u) => u.den >= od && u.den <= do_)
    .map((u) => [`${u.den}|${u.osoba_id}`, { den: u.den, osoba_id: u.osoba_id }])).values()];
  d.rutinaDny = async (od, do_) => st.rutinaDny.filter((r) => r.den >= od && r.den <= do_).sort((a, b) => (a.den < b.den ? 1 : -1));
  d.rutinaDen = async (den) => st.rutinaDny.find((r) => r.den === den) || null;
  d.rutinaPrvniDen = async () => st.rutinaDny.reduce((m, r) => (!m || r.den < m ? r.den : m), null);
  // Jako trigger v databázi: každá změna přepočítá svůj den (a založí ho, když chybí).
  const prepocitejDen = (den, polozky) => {
    const predtim = st.rutinaDny.find((r) => r.den === den);
    const novy = souhrnDneRutiny({ ...(predtim || { den, polozky: [] }), ...(polozky ? { polozky } : {}) }, st.rutina);
    st.rutinaDny = [...st.rutinaDny.filter((r) => r.den !== den), novy];
  };
  d.ulozDenRutiny = async ({ den, polozky }) => { prepocitejDen(den, polozky); ulozit(); };
  // Stejně jako v databázi (db/027): kdo chodí do práce, vidí svoje úseky od začátku minulého měsíce a ten, který
  // právě probíhá, a svou sazbu (výplata pro každého). Správce všechno.
  d.dochazka = async ({ osoba_id, od, do_ } = {}) => st.dochazka
    .filter((u) => u.den >= od && (!do_ || u.den <= do_) && (d.ja.role === 'spravce'
      ? !osoba_id || u.osoba_id === osoba_id
      : u.osoba_id === kdo()
        && (u.den >= zacatekMinulehoMesice(dnesISO()) || (!u.odchod && Date.now() - Date.parse(u.prichod) < 8 * 3600000))))
    .sort((a, b) => Date.parse(b.prichod) - Date.parse(a.prichod));
  d.sazby = async () => (d.ja.role === 'spravce' ? st.sazby : st.sazby.filter((s) => s.osoba_id === kdo()));
  // Zálohy na výplatu s datem – stejná pravidla jako v databázi (db/027).
  d.zalohyVyplaty = async ({ osoba_id, od, do_ } = {}) => st.zalohyVyplaty
    .filter((z) => (d.ja.role === 'spravce' || z.osoba_id === kdo()) && (!osoba_id || z.osoba_id === osoba_id)
      && (!od || z.den >= od) && (!do_ || z.den <= do_))
    .sort((a, b) => (a.den < b.den ? 1 : a.den > b.den ? -1 : String(b.zapsano).localeCompare(String(a.zapsano))));
  d.ulozZalohu = async ({ id, osoba_id, den, castka, poznamka = null }) => {
    const spravce = d.ja.role === 'spravce';
    const stara = id ? st.zalohyVyplaty.find((z) => z.id === id) : null;
    if (stara && !smiUpravitZalohu(stara, { ja: kdo(), spravce })) {
      chyba(stara.vyplaceno ? 'Záloha už je vyplacená. Změnu udělá Michal.' : 'Zálohu jde opravit jen do 24 hodin od zápisu. Pak už jen Michal.');
    }
    if (!spravce && osoba_id !== kdo()) chyba('Zálohu si zapíšeš jen sobě.');
    const problem = kontrolaZalohy({ den, castka }, { spravce, dnes: dnesISO() });
    if (problem) chyba(problem);
    const text = String(poznamka || '').replace(/\s+/g, ' ').trim().slice(0, 200) || null;
    const zmena = stara && (stara.osoba_id !== osoba_id || stara.den !== den || Number(stara.castka) !== Number(castka) || stara.poznamka !== text);
    const nova = { vyplaceno: false, zapsal: kdo(), zapsano: ted(), zmenil: null, zmeneno: null, ...stara,
      id: id || uuid(), osoba_id, den, castka: Number(castka), poznamka: text, ...(zmena ? { zmenil: kdo(), zmeneno: ted() } : {}) };
    st.zalohyVyplaty = [...st.zalohyVyplaty.filter((z) => z.id !== nova.id), nova];
    ulozit();
    return [nova];
  };
  d.smazZalohu = async (id) => {
    const z = st.zalohyVyplaty.find((x) => x.id === id);
    if (!z) return;
    if (!smiUpravitZalohu(z, { ja: kdo(), spravce: d.ja.role === 'spravce' })) {
      chyba(z.vyplaceno ? 'Záloha už je vyplacená. Změnu udělá Michal.' : 'Zálohu jde smazat jen do 24 hodin od zápisu. Pak už jen Michal.');
    }
    st.zalohyVyplaty = st.zalohyVyplaty.filter((x) => x.id !== id);
    ulozit();
  };
  d.vyplataVyplaceno = async ({ osoba_id, od, do_, vyplaceno = true }) => {
    if (d.ja.role !== 'spravce') chyba('Vyplacení označuje jen správce.');
    let useku = 0;
    let zaloh = 0;
    for (const u of st.dochazka) if (u.osoba_id === osoba_id && u.den >= od && u.den <= do_ && Boolean(u.vyplaceno) !== vyplaceno) { u.vyplaceno = vyplaceno; useku++; }
    for (const z of st.zalohyVyplaty) if (z.osoba_id === osoba_id && z.den >= od && z.den <= do_ && Boolean(z.vyplaceno) !== vyplaceno) { z.vyplaceno = vyplaceno; zaloh++; }
    ulozit();
    return { useku, zaloh };
  };

  d.ulozOdecty = async (radky) => {
    const rady = radyOdectu(st.odecty);
    for (const r of radky) {
      const problem = kontrolaOdectu((rady.get(r.misto_id) || []).filter((o) => o.datum !== r.datum), r.datum, r.mth);
      if (problem) chyba(`${MISTA.find((m) => m.id === r.misto_id).nazev}: ${problem}`);
    }
    for (const r of radky) {
      st.odecty = st.odecty.filter((o) => !(o.misto_id === r.misto_id && o.datum === r.datum));
      st.odecty.push({ ...r, zapsal: kdo(), zapsano: ted() });
    }
    // Zpřesnění odhadů u úkonů (jako trigger v databázi)
    const rady2 = radyOdectu(st.odecty);
    for (const z of st.zaznamy.filter((x) => x.mth_odhad)) {
      const plan = st.plany.find((p) => p.id === z.plan_id);
      if (plan?.soucet_boxu) z.mth = BOXY.reduce((s, b) => s + (mthKDatu(rady2.get(b), z.datum) || 0), 0);
      else if (z.mista.length === 1) z.mth = mthKDatu(rady2.get(z.mista[0]), z.datum);
    }
    ulozit();
  };
  d.ulozZaznam = async (z) => {
    const novy = { id: uuid(), fotky: [], ...z, provedl: kdo(), zapsano: ted(), mimo_opravneni: false };
    const plan = st.plany.find((p) => p.id === novy.plan_id);
    // Náročnost úkonu jako trigger v databázi: nad oprávnění buď odmítnout, nebo zapsat a označit pro správce.
    const hlidani = plan ? hlidaniNarocnosti(st.osoby.find((o) => o.id === kdo()) || d.ja, plan.narocnost,
      { ...NASTAVENI, ...st.nastaveni }) : null;
    if (hlidani === 'blokovat') {
      chyba(`Tenhle úkon je ${plan.narocnost === 'oranzova' ? 'oranžový' : 'červený'} – na ten ještě nemáš oprávnění. Ozvi se správci.`);
    }
    if (hlidani) novy.mimo_opravneni = true;
    if (plan?.typ === 'mth' && novy.mth == null) {
      const rady = radyOdectu(st.odecty);
      novy.mth = plan.soucet_boxu ? BOXY.reduce((s, b) => s + (mthKDatu(rady.get(b), novy.datum) || 0), 0)
        : novy.mista.length === 1 ? mthKDatu(rady.get(novy.mista[0]), novy.datum) : null;
      novy.mth_odhad = novy.mth != null;
    }
    st.zaznamy.push(novy);
    ulozit();
    return [novy];
  };
  d.ulozUkol = async (u) => {
    const novy = { id: uuid(), stav: 'otevreno', fotky: [], mista: [], ...u, zalozil: kdo(), zalozeno: ted() };
    st.ukoly.push(novy);
    ulozit();
    return [novy];
  };
  d.zmenUkol = async (id, zmeny) => {
    const u = st.ukoly.find((x) => x.id === id);
    Object.assign(u, zmeny);
    if (zmeny.stav === 'hotovo') Object.assign(u, { vyresil: kdo(), vyreseno: ted() });
    ulozit();
    return [u];
  };
  d.ulozRutinu = async (z) => {
    st.rutina = st.rutina.filter((r) => !(r.den === z.den && r.polozka_id === z.polozka_id && r.misto_id === z.misto_id));
    st.rutina.push({ ...z, zapsal: kdo(), zapsano: ted() });
    prepocitejDen(z.den);
    ulozit();
  };
  d.smazRutinu = async ({ den, polozka_id, misto_id }) => {
    st.rutina = st.rutina.filter((r) => !(r.den === den && r.polozka_id === polozka_id && r.misto_id === misto_id));
    prepocitejDen(den);
    ulozit();
  };
  // Tlačítka jako v databázi: PŘÍCHOD otevře úsek, ODCHOD ho uzavře.
  d.dochazkaBezOdchodu = async () => st.dochazka.filter((u) => !u.odchod && (d.ja.role === 'spravce' || u.osoba_id === kdo()))
    .sort((a, b) => Date.parse(a.prichod) - Date.parse(b.prichod));
  d.dochazkaAkce = async (akce) => {
    const bezi = probihajiciUsek(st.dochazka.filter((u) => u.osoba_id === kdo()), { dnes: dnesISO() });
    if (akce === 'prichod') {
      if (bezi) chyba(`Už jsi v práci od ${formatCas(bezi.prichod)}. Nejdřív ťukni ODCHOD.`);
      const u = { id: uuid(), osoba_id: kdo(), den: dnesISO(), prichod: ted(), odchod: null, odeslano: {},
        vyplaceno: false, rucne_upraveno: false, zaloha_kc: null };
      st.dochazka.push(u);
      ulozit();
      return u;
    }
    if (!bezi) chyba('Nejdřív zapiš příchod.');
    bezi.odchod = ted();
    ulozit();
    return bezi;
  };
  const casyUseku = (u, zmeny) => {
    const novy = { ...u, ...zmeny };
    novy.den = dnesISO(new Date(novy.prichod));
    const problem = kontrolaUseku(novy, st.dochazka);
    if (problem) chyba(problem);
    return novy;
  };
  d.upravDochazku = async (id, zmeny) => {
    const u = st.dochazka.find((x) => x.id === id);
    const casy = 'prichod' in zmeny || 'odchod' in zmeny;
    Object.assign(u, casy ? { ...casyUseku(u, zmeny), rucne_upraveno: true } : zmeny);
    ulozit();
    return [u];
  };
  d.pridejUsek = async (zadani) => {
    const novy = casyUseku({ id: uuid(), odeslano: {}, vyplaceno: false, zaloha_kc: null }, zadani);
    st.dochazka.push({ ...novy, rucne_upraveno: true });
    ulozit();
    return [novy];
  };
  d.smazUsek = async (id) => { st.dochazka = st.dochazka.filter((u) => u.id !== id); ulozit(); };
  // Opravy se záznamem změn – stejná pravidla jako v databázi (db/018).
  st.dochazkaZmeny ||= [];
  const zapisZmenu = (akce, pred, po, duvod) => {
    const spravce = d.ja.role === 'spravce';
    const casy = (x) => (x ? { prichod: x.prichod, odchod: x.odchod || null } : null);
    st.dochazkaZmeny.push({ id: uuid(), usek_id: (po || pred).id, osoba_id: (po || pred).osoba_id, kdo: kdo(), kdy: ted(), akce,
      puvodne: casy(pred), nove: casy(po), duvod: String(duvod || '').trim().slice(0, 300) || null,
      videno: spravce ? ted() : null, videl: spravce ? kdo() : null });
  };
  const hlidejOpravu = (osoba, vyplaceno, casy, duvod) => {
    if (d.ja.role === 'spravce') return;
    if (osoba !== kdo()) chyba('Opravit jde jen vlastní docházka.');
    if (vyplaceno) chyba('Tenhle úsek už je vyplacený. Opravu udělá Michal.');
    const hranice = Date.parse(okamzikVPraze(pridejDny(dnesISO(), -DNY_OPRAVY_DOCHAZKY), '00:00'));
    if (casy.some((c) => c && Date.parse(c) < hranice)) chyba('Opravit jde jen posledních 7 dní. Starší opravu udělá Michal.');
    if (String(duvod || '').trim().length < 3) chyba('Napiš, proč docházku opravuješ. Michal to uvidí.');
  };
  d.dochazkaUprav = async ({ id, prichod, odchod, duvod }) => {
    const u = st.dochazka.find((x) => x.id === id && (d.ja.role === 'spravce' || x.osoba_id === kdo()));
    if (!u) chyba('Úsek docházky se nenašel.');
    if (d.ja.role !== 'spravce' && u.odchod && !odchod) chyba('Vyplň čas odchodu.');
    hlidejOpravu(u.osoba_id, u.vyplaceno, [u.prichod, prichod, odchod], duvod);
    const pred = { ...u };
    Object.assign(u, casyUseku(u, { prichod, odchod: odchod || null }), { rucne_upraveno: true });
    zapisZmenu('upraveno', pred, u, duvod);
    ulozit();
    return [u];
  };
  d.dochazkaPridej = async ({ osoba_id, prichod, odchod, duvod }) => {
    const komu = d.ja.role === 'spravce' && osoba_id ? osoba_id : kdo();
    if (d.ja.role !== 'spravce' && !odchod) chyba('Vyplň čas odchodu. Když jsi teď v práci, ťukni PŘÍCHOD.');
    hlidejOpravu(komu, false, [prichod, odchod], duvod);
    const novy = { ...casyUseku({ id: uuid(), osoba_id: komu, odeslano: {}, vyplaceno: false, zaloha_kc: null }, { prichod, odchod: odchod || null }),
      rucne_upraveno: true };
    st.dochazka.push(novy);
    zapisZmenu('pridano', null, novy, duvod);
    ulozit();
    return [novy];
  };
  d.dochazkaSmaz = async ({ id, duvod }) => {
    const u = st.dochazka.find((x) => x.id === id && (d.ja.role === 'spravce' || x.osoba_id === kdo()));
    if (!u) chyba('Úsek docházky se nenašel.');
    hlidejOpravu(u.osoba_id, u.vyplaceno, [u.prichod], duvod);
    st.dochazka = st.dochazka.filter((x) => x.id !== id);
    zapisZmenu('smazano', u, null, duvod);
    ulozit();
    return { ok: true };
  };
  d.zmenyDochazky = async ({ osoba_id, od, nevidene = false } = {}) => st.dochazkaZmeny
    .filter((z) => (d.ja.role === 'spravce' || z.osoba_id === kdo()) && (!osoba_id || z.osoba_id === osoba_id)
      && (!od || z.kdy >= od) && (!nevidene || !z.videno))
    .sort((a, b) => (a.kdy < b.kdy ? 1 : -1));
  d.zmenyDochazkyVideno = async (ids) => {
    if (d.ja.role !== 'spravce') chyba('Změny docházky bere na vědomí správce.');
    let n = 0;
    for (const z of st.dochazkaZmeny) if (ids.includes(z.id) && !z.videno) { z.videno = ted(); z.videl = kdo(); n++; }
    ulozit();
    return n;
  };
  // Přetažení (stejná pravidla jako v databázi, db/058). V ukázce platí 31 dní zpátky, ať je co schvalovat.
  st.pretazeni ??= ukazkovePretazeni(st);
  const prehled = () => prehledPretazeni(st.dochazka, st.pretazeni, { zamestnanci: new Set(st.osoby.filter((o) => ['zamestnanec', 'brigada'].includes(o.role)).map((o) => o.id)),
    limitMin: Math.round(Number(st.nastaveni.limit_hodin_den ?? 8) * 60), od: pridejDny(dnesISO(), -31), dnes: dnesISO() });
  d.pretazeni = async ({ od = null, do_ = null } = {}) => (['spravce', 'zamestnanec', 'brigada'].includes(d.ja?.role) ? prehled() : [])
    .filter((p) => (d.ja.role === 'spravce' || p.osoba_id === kdo()) && p.den >= (od || zacatekMinulehoMesice(dnesISO())) && (!do_ || p.den <= do_));
  const zaznamPretazeni = (osoba_id, den) => {
    const z = st.pretazeni.find((x) => x.osoba_id === osoba_id && x.den === den) || { id: uuid(), osoba_id, den, duvod: null, duvod_kdy: null, rozhodnuto_min: null, schvaleno_min: 0, rozhodl: null, rozhodnuto: null };
    if (!st.pretazeni.includes(z)) st.pretazeni.push(z);
    return z;
  };
  d.pretazeniDuvod = async (den, duvod) => {
    pracuje();
    const text = String(duvod || '').replace(/\s+/g, ' ').trim().slice(0, 300);
    if (!text) chyba('Napiš, proč se přetáhlo.');
    if (den < pridejDny(dnesISO(), -7)) chyba('Důvod napíšeš nejvýš 7 dní zpátky. Starší vyřeš s Michalem.');
    if (!st.dochazka.some((u) => u.osoba_id === kdo() && u.den === den)) chyba('Ten den nemáš v docházce nic.');
    const p = prehled().find((x) => x.osoba_id === kdo() && x.den === den);
    if (den < dnesISO() && !p?.minut) chyba('Ten den se nepřetáhlo.');
    if (['schvaleno', 'castecne', 'neschvaleno'].includes(p?.stav)) chyba('Michal už o tom rozhodl. Když se to má změnit, domluv se s ním.');
    Object.assign(zaznamPretazeni(kdo(), den), { duvod: text, duvod_kdy: ted() });
    st.dochazka.filter((u) => u.osoba_id === kdo() && u.den === den).at(-1).prescas_duvod = text;
    ulozit();
  };
  d.rozhodniPretazeni = async (osoba_id, den, proplatit) => {
    jenSpravce();
    const p = prehled().find((x) => x.osoba_id === osoba_id && x.den === den);
    if (!p?.minut) chyba('Ten den se nepřetáhlo.');
    if (p.vyplaceno) chyba('Tohle období už je vyplacené. Nejdřív u něj zruš Vyplaceno.');
    const z = zaznamPretazeni(osoba_id, den);
    Object.assign(z, { rozhodnuto_min: proplatit == null ? null : p.minut, rozhodl: proplatit == null ? null : kdo(), rozhodnuto: proplatit == null ? null : ted(),
      schvaleno_min: proplatit === false && p.stav === 'ceka' ? z.schvaleno_min : proplatit ? p.minut : 0 });
    ulozit();
  };
  d.limitDne = async () => limitDne(st.dochazka, {
    zamestnanci: new Set(st.osoby.filter((o) => ['zamestnanec', 'brigada'].includes(o.role)).map((o) => o.id)),   // jako dochazka_limit_dnes()
    limitMin: Math.round(Number(st.nastaveni.limit_hodin_den ?? 8) * 60), dnes: dnesISO(),
  });
  d.dochazkaDuvod = async (duvod) => {
    const moje = st.dochazka.filter((u) => u.osoba_id === kdo() && (u.den === dnesISO() || !u.odchod))
      .sort((a, b) => Date.parse(b.prichod) - Date.parse(a.prichod));
    if (!moje.length) chyba('Nejdřív zapiš příchod.');
    moje[0].prescas_duvod = duvod.trim().slice(0, 300);
    ulozit();
    return moje[0];
  };
  d.ulozSazbu = async (osoba_id, { sazba_kc_h, vyplata = 'tyden' }) => {
    st.sazby = st.sazby.filter((s) => s.osoba_id !== osoba_id);
    st.sazby.push({ osoba_id, sazba_kc_h, vyplata });
    ulozit();
  };
  d.ulozNastaveni = async (klic, hodnota) => { st.nastaveni[klic] = hodnota; ulozit(); };
  d.ulozNastaveniVic = async (zmeny) => { jenSpravce(); Object.assign(st.nastaveni, zmeny); ulozit(); };
  d.nastavPropojeniWebu = async () => ({ poslano: 0, ukazka: true });
  d.stavPropojeniWebu = async () => ({ nastaveno: false, ukazka: true, odpovedi: [] });
  // Bot tržeb: v ukázce se klíč nevytváří a bot nic neposílá.
  d.novyKlicBota = async () => chyba('V ukázce se klíč bota nevytváří.');
  d.stavBota = async () => ({ klic: false, ukazka: true, ceka: 0, ke_kontrole: 0 });
  d.spustitRobota = async () => chyba('V ukázce robot k panelu nejde.');
  d.stavRobota = async () => ({ token: false, ukazka: true, behy: [], motohodiny_vecer: true, snimek: null, prehled_foto: null,
    kontrola: { zapnuto: true, interval: 30, posledni: null, posledni_ok: null, za_den: 0, nevyslo_za_den: 0, chyby: [], vyresene: [] } });
  d.motohodinyVecer = async () => chyba('V ukázce robot k panelu nejde.');
  d.kontrolaPanelu = async () => chyba('V ukázce robot k panelu nejde.');
  d.intervalKontroly = async () => chyba('V ukázce robot k panelu nejde.');
  d.stavModemu = async () => ({ modem: { stav: 'online', od: null, zjisteno: new Date(Date.now() - 50 * 60000).toISOString(), naposledy_online: null }, limit_mb: 1500,
    data: { mesic: `${dnesISO().slice(0, 7)}-01`, bajtu: 214_000_000, sekund: 3900, spojeni: 96 }, minuly: null });
  d.limitDatRobota = async () => chyba('V ukázce robot k panelu nejde.');
  d.galeriePanelu = async (druh) => ({ druh, polozky: [], dalsi: false, drzi: druh === 'ekonomika' ? null : 40, ukazka: true });
  d.urlFotek = async (cesty) => Object.fromEntries(cesty.map((c) => [c, c]));
  d.panelChyby = async () => [];
  d.hlidac = async () => [];
  d.hlidacVideno = async () => 0;
  d.vyzkousetUpozorneni = async () => chyba('V ukázce se upozornění neposílají.');
  d.nastavTokenRobota = async () => chyba('V ukázce se token neukládá.');
  d.aiPristupy = async () => ({ pristupy: [], zaznam: [], ukazka: true });
  d.aiPristupNovy = async () => chyba('V ukázce se přístup pro AI nevytváří.');
  d.aiPristupZrusit = async () => chyba('V ukázce se přístup pro AI neruší.');
  d.aiChatStav = async () => ({ pripojeno: true, ukazka: true });
  d.aiChatKlic = async () => chyba('V ukázce se klíč nevkládá.');
  d.aiChatOdpojit = async () => chyba('V ukázce se chat neodpojuje.');
  d.aiChat = async (zpravy) => {
    await new Promise((r) => setTimeout(r, 600));
    const otazka = String(zpravy?.[zpravy.length - 1]?.text || '');
    return {
      text: `V ukázce chat s AI jen předvádí, jak vypadá. V pravé appce by Gemini na „${otazka.slice(0, 80)}“ odpověděla podle dat `
        + 'z myčky, a když jí to zadáš, rovnou zapíše úkon, motohodiny, závadu nebo nákup. Kde co je, ví z návodu – třeba [zapsat úkon](#/servis/zapsat).',
      akce: [{ nastroj: 'prehled', nazev: 'Přehled teď', zapis: false, ok: true }],
      model: 'ukázka',
    };
  };
  d.panelOdBota = async () => { cteTrzby(); return [...(st.panelBot || [])].sort((a, b) => (a.prijato < b.prijato ? 1 : -1)); };
  d.vyridBota = async (id, zmeny) => {
    st.panelBot = (st.panelBot || []).map((p) => (p.id === id ? { ...p, ...zmeny } : p));
    ulozit();
    return { ok: true };
  };
  d.smazBota = async (id) => { st.panelBot = (st.panelBot || []).filter((p) => p.id !== id); ulozit(); return { ok: true }; };
  d.ulozPlan = async (plan) => {
    st.plany = [...st.plany.filter((p) => p.id !== plan.id), plan].sort((a, b) => (a.poradi || 0) - (b.poradi || 0));
    ulozit();
    return [plan];
  };
  d.upravOsobu = async (id, zmeny) => { Object.assign(st.osoby.find((o) => o.id === id), zmeny); ulozit(); };
  d.pridatOsobu = async ({ jmeno, email, role, opravneni = 'zelena' }) => {
    st.osoby.push({ id: uuid(), jmeno, email, role, aktivni: true, opravneni });
    ulozit();
    return { heslo: 'ukazka-123' };
  };
  d.resetHesla = async () => ({ heslo: 'ukazka-456' });
  d.nahrajFotky = async (bloby) => Promise.all(bloby.map((b) => new Promise((ok) => {
    const r = new FileReader();
    r.onload = () => ok(r.result);
    r.readAsDataURL(b);
  })));
  d.urlFotky = async (cesta) => cesta;

  // Upozornění z webu – stejná pravidla jako v databázi (každý vidí jen zapnuté druhy, zkoušku jen správce).
  d.upozorneni = async ({ dni = 3 } = {}) => {
    const moje = new Set(d.ja?.upozorneni || []);
    const od = Date.now() - dni * 86400000;
    return st.upozorneni.filter((u) => (moje.has(u.druh) || (u.druh === 'test' && d.ja?.role === 'spravce')) && Date.parse(u.vytvoreno) >= od)
      .sort((a, b) => (a.vytvoreno < b.vytvoreno ? 1 : -1));
  };
  d.nastavUpozorneni = async (druhy) => {
    const v = [...new Set(druhy)].filter((x) => ['firma', 'klub'].includes(x) || (x === 'dochazka' && d.ja?.role === 'spravce')).sort();
    d.ja = { ...d.ja, upozorneni: v };
    const o = st.osoby.find((x) => x.id === d.ja.id);
    if (o) o.upozorneni = v;
    ulozit();
    uloz(KLIC_JA, d.ja);
    return v;
  };
  // Oznámení v telefonu: v ukázce bez serveru webu (zapnutí se jen zapamatuje v telefonu).
  d.klicOznameni = async () => 'ukazka';
  d.oznameni = async (akce, dalsi = {}) => (akce === 'zapnout' ? { ok: true, rezim: dalsi.rezim === 'smena' ? 'smena' : 'vzdy' } : { ok: true });
  // Hlášení od zákazníků – stejná pravidla jako nahlasit_zavadu v databázi.
  d.zakaznickaHlaseni = async () => st.ukoly.filter((u) => u.od_zakaznika && u.stav !== 'hotovo')
    .sort((a, b) => (a.zalozeno < b.zalozeno ? 1 : -1));
  d.hlaseniKUkolu = async (id) => (d.ja?.role === 'spravce' ? st.hlaseni.filter((x) => x.ukol_id === id) : []);
  // Ukázka: jak vypadá hlášení zákazníka ze serveru webu (odměna, Nebyla to závada) – nic se nikam neposílá.
  d.hlaseniWebu = async (ukol, akce = null, dalsi = {}) => {
    const u = st.ukoly.find((x) => x.id === ukol);
    if (!u || !u.od_zakaznika) return { ok: true, hlaseni: [] };
    if (akce === 'bez_zavady') return { ok: true, rejected: 1, mailed: dalsi.poslat !== false ? 1 : 0 };
    if (akce === 'zprava') return { ok: true, saved: 1 };
    const sp = d.ja?.role === 'spravce';
    const co = u.nazev;
    return {
      ok: true,
      spravce: sp,
      email: true,
      rozhodnuto: false,
      odpoved: {
        ok: `Díky moc za nahlášení: ${co}.\n\nZkontrolovali jsme to a závada opravdu byla, takže nám tvoje hlášení hodně pomohlo. Už je to opravené.\n\nKdyby se ti na myčce zase něco nezdálo, klidně dej vědět.`,
        dily: `Díky moc za nahlášení: ${co}.\n\nZkontrolovali jsme to a závada opravdu byla, takže nám tvoje hlášení hodně pomohlo. Čekáme na náhradní díly, pak to hned opravíme.\n\nKdyby se ti na myčce zase něco nezdálo, klidně dej vědět.`,
        ne: `Díky za nahlášení: ${co}.\n\nHned jsme to zkontrolovali, ale závadu jsme nenašli, všechno fungovalo, jak má. Kdyby se to stalo znovu, napiš nám prosím, co přesně se dělo (klidně i s fotkou), a podíváme se na to znovu.\n\nOdměnu dáváme jen za závady, které opravdu najdeme, ale i tak moc děkujeme, že nám pomáháš.`,
      },
      hlaseni: [{
        id: 1, at: u.zalozeno, odkud: 'aplikace Klub', stav: 'Čeká na ověření', kdo: sp ? 'Jana Ukázková, ukazka@example.com' : '',
        clen: sp ? '000042' : '', foto: '', odmena: 'kupón na mytí 2:20 min se pošle sám, až dáš Vyřešeno nebo Čeká na díly', neovereno: true,
      }],
    };
  };
  d.nahlasitZavadu = async ({ popis, misto = null, kontakt = null }) => {
    const text = String(popis || '').replace(/[ \t]+/g, ' ').trim();
    if (text.length < 3) chyba('Napište prosím, co nefunguje.');
    const mistoId = mistoZHlaseni(misto, MISTA);
    const id = uuid();
    st.ukoly.push({
      id, nazev: nazevZHlaseni(text), druh: 'zavada', mista: mistoId ? [mistoId] : [], urgentni: false, stav: 'otevreno',
      popis: mistoId || !misto ? text : `${text}\nMísto: ${misto}`, fotky: [], zalozil: null, zalozeno: ted(), od_zakaznika: true,
    });
    st.hlaseni.push({ id: uuid(), ukol_id: id, misto, popis: text, kontakt, prijato: ted() });
    ulozit();
    return { ok: true, id };
  };
  d.pocasi = async () => ukazkovePocasi(new Date());
  d.navstevnost = nactiNavstevnost;
  d.provozPocasi = nactiProvozPocasi;
  // Sud RIMu jako v databázi: zapíše každý (podepsáno), smazat vlastní do 24 h nebo správce.
  const smiSmazatRim = (x) => d.ja?.role === 'spravce' || (x.zapsal === kdo() && Date.now() - Date.parse(x.zapsano) < 24 * 3600e3);
  d.rimKalibrace = async () => [...st.rimKalibrace].sort((a, b) => (a.cas < b.cas ? 1 : -1));
  d.rimMichani = async () => [...st.rimMichani].sort((a, b) => (a.cas < b.cas ? 1 : -1));
  d.ulozRimKalibraci = async (k) => {
    if (!(Number(k.podil) >= 0 && Number(k.podil) <= 1)) chyba('Podíl koncentrátu musí být 0–100 %.');
    if (k.objem != null && !(Number(k.objem) >= 0 && Number(k.objem) <= 200)) chyba('Objem sudu 0–200 l.');
    const novy = { cas: ted(), objem: null, stupne: null, poznamka: '', ...k, id: k.id || uuid(), zapsal: kdo(), zapsano: ted() };
    st.rimKalibrace.push(novy);
    ulozit();
    return [novy];
  };
  d.ulozRimMichani = async (m) => {
    if (!(Number(m.koncentrat) >= 0 && Number(m.koncentrat) <= 25)) chyba('Koncentrátu 0–25 l.');
    const novy = { cas: ted(), doliti: 25, poznamka: '', ...m, id: m.id || uuid(), zapsal: kdo(), zapsano: ted() };
    st.rimMichani.push(novy);
    ulozit();
    return [novy];
  };
  d.smazRimKalibraci = async (id) => {
    const x = st.rimKalibrace.find((k) => k.id === id);
    if (x && !smiSmazatRim(x)) chyba('Smazat jde jen vlastní zápis do 24 hodin.');
    st.rimKalibrace = st.rimKalibrace.filter((k) => k.id !== id);
    ulozit();
  };
  d.smazRimMichani = async (id) => {
    const x = st.rimMichani.find((k) => k.id === id);
    if (x && !smiSmazatRim(x)) chyba('Smazat jde jen vlastní zápis do 24 hodin.');
    st.rimMichani = st.rimMichani.filter((k) => k.id !== id);
    ulozit();
  };
  d.provoz = async () => {
    const snezi = (st.snehDo || 0) > Date.now();
    // Ukázka na vlastní adrese (ne v náhledu Claude, ten spojení jinam nepustí) může ukázat kamery naživo.
    if (config?.kameryVUkazce) {
      try {
        const s = await nactiProvoz();
        return snezi ? { ...s, pocasi: { ...(s.pocasi || {}), snezi: true, snih: Math.max(0.6, s.pocasi?.snih || 0) } } : s;
      } catch { /* bez spojení ukázková čísla */ }
    }
    return ukazkovyProvoz(new Date(), { snezi });
  };

  // ---------- Posyp ----------
  const jenSpravce = () => { if (d.ja?.role !== 'spravce') chyba('Tohle může jen správce.'); };
  const fotkyUkazky = new Map();   // fotky nových návodů v ukázce (jen v paměti, base64)
  // Číst peníze smí i nahlížející s oblastí tržby (jako pravidla v databázi), zapisovat jen správce.
  const cteTrzby = () => { if (!smiOblast(d.ja, 'trzby')) chyba('Tohle může jen správce.'); };
  d.posypy = async (od) => st.posypy.filter((p) => p.kdy >= od).sort((a, b) => (a.kdy < b.kdy ? 1 : -1));
  // Výzvy k posypu (db/033) – v ukázce stejná pravidla: „Posypáno“ / „Není třeba“ vyřídí dnešní čekající výzvy.
  st.posypVyzvy ??= [];
  const vyridVyzvy = (p) => {
    for (const v of st.posypVyzvy) {
      if (v.den === dnesISO(new Date(p.kdy)) && v.stav === 'ceka' && p.druh !== 'odhrnuti') {
        Object.assign(v, { stav: p.druh === 'nesypat' ? 'nesypat' : 'posypano', vyrizeno: p.kdy, vyridil: p.zapsal, posyp_id: p.id });
      }
    }
  };
  d.zapisPosyp = async (p) => {
    const s = { id: uuid(), ...p, kdy: ted(), zapsal: kdo(), zapsano: ted() };
    st.posypy.push(s);
    vyridVyzvy(s);
    ulozit();
    return s;
  };
  d.zrusPosyp = async (id) => {
    const p = st.posypy.find((x) => x.id === id);
    if (!p) return;
    if (d.ja?.role !== 'spravce' && (p.zapsal !== kdo() || Date.now() - Date.parse(p.zapsano) > 3600000)) chyba('Smazat jde jen vlastní posyp do hodiny.');
    st.posypy = st.posypy.filter((x) => x.id !== id);
    for (const v of st.posypVyzvy) if (v.posyp_id === id) Object.assign(v, { stav: 'ceka', vyrizeno: null, vyridil: null, posyp_id: null });
    ulozit();
  };
  d.posypDnes = async () => {
    const den = dnesISO();
    const vPraci = [...new Set(st.dochazka.filter((u) => !u.odchod && Date.now() - Date.parse(u.prichod) < 16 * 3600000).map((u) => u.osoba_id))];
    const dnesni = st.dochazka.filter((u) => u.den === den).map((u) => u.prichod).sort();
    const sloty = Object.fromEntries(st.posypVyzvy.filter((v) => v.den === den).map((v) => [v.slot, v]));
    const ja = vPraci.includes(kdo());
    return { den, sloty, v_praci: vPraci, prvni_prichod: dnesni[0] || null, ja_v_praci: ja, posledni: ja && vPraci.length === 1 };
  };
  d.posypVyzvat = async (slot, { teplota = null, duvod = null } = {}) => {
    const den = dnesISO();
    let v = st.posypVyzvy.find((x) => x.den === den && x.slot === slot);
    if (!v) {
      v = { den, slot, stav: 'ceka', vznik: ted(), zalozil: kdo(), teplota, duvod, odlozeno_do: null, upozorneni: 0, vyrizeno: null, vyridil: null };
      const nedavno = st.posypy.filter((p) => p.druh !== 'odhrnuti' && Date.now() - Date.parse(p.kdy) < 2 * 3600000).sort((a, b) => (a.kdy < b.kdy ? 1 : -1))[0];
      if (nedavno) Object.assign(v, { stav: nedavno.druh === 'nesypat' ? 'nesypat' : 'posypano', vyrizeno: nedavno.kdy, vyridil: nedavno.zapsal, posyp_id: nedavno.id });
      st.posypVyzvy.push(v);
      ulozit();
    }
    return v;
  };
  d.posypOdlozit = async (slot, minut = 30) => {
    const v = st.posypVyzvy.find((x) => x.den === dnesISO() && x.slot === slot && x.stav === 'ceka');
    if (!v) chyba('Tahle výzva k posypu už neplatí – někdo už posypal.');
    Object.assign(v, { odlozeno_do: new Date(Date.now() + Math.max(5, Math.min(240, minut)) * 60000).toISOString(), odlozil: kdo() });
    ulozit();
    return v;
  };

  // ---------- Odstávky zařízení (stejná pravidla jako v databázi, db/028) ----------
  d.odstavky = async () => [...st.odstavky].sort((a, b) => (a.zacatek < b.zacatek ? 1 : -1));
  const hlidejOdstavku = (o, { zacatekMenen = true } = {}) => {
    const c = chybaOdstavky(o, { zacatekMenen });
    if (c) chyba(c);
    if (prekryvOdstavky(st.odstavky, o)) chyba('Tohle zařízení je v tu dobu už mimo provoz.');
  };
  d.vypniZarizeni = async ({ zarizeni, duvod = null, ukol_id = null, zacatek = null, konec = null }) => {
    const z = zacatek && Date.parse(zacatek) > Date.now() ? zacatek : ted();
    const o = { id: uuid(), zarizeni, duvod: duvod || null, ukol_id, zacatek: z, konec: konec || null, zalozil: kdo(), zalozeno: ted() };
    hlidejOdstavku(o);
    st.odstavky.push(o);
    ulozit();
    return o;
  };
  d.upravOdstavku = async (id, zmeny) => {
    const o = st.odstavky.find((x) => x.id === id);
    if (!o) return {};
    if ('zacatek' in zmeny && zmeny.zacatek !== o.zacatek && Date.parse(o.zacatek) <= Date.now()) chyba('Začátek už běžící odstávky nejde změnit.');
    const n = { ...o, ...zmeny };
    if ('zacatek' in zmeny && Date.parse(n.zacatek) < Date.now()) n.zacatek = ted();
    hlidejOdstavku(n, { zacatekMenen: 'zacatek' in zmeny && zmeny.zacatek !== o.zacatek });
    Object.assign(o, n, n.konec ? {} : { ukoncil: null, ukonceno: null });
    ulozit();
    return {};
  };
  d.zapniZarizeni = async (id) => {
    const o = st.odstavky.find((x) => x.id === id);
    if (!o || (o.konec && Date.parse(o.konec) <= Date.now())) return;
    const k = ted();
    Object.assign(o, { konec: k, ukoncil: kdo(), ukonceno: k }, Date.parse(o.zacatek) > Date.parse(k) ? { zacatek: k } : {});
    ulozit();
  };

  // ---------- Kontakty, sklad, nákup, návody (stejná pravidla jako v databázi) ----------
  const upsert = (pole, x) => {
    const i = st[pole].findIndex((y) => y.id === x.id);
    const novy = { ...(i >= 0 ? st[pole][i] : {}), ...x, id: x.id || uuid(), zmenil: kdo(), zmeneno: ted() };
    if (i >= 0) st[pole][i] = novy; else st[pole].push(novy);
    ulozit();
    return [novy];
  };
  // Jako databáze: telefony lidí z myčky (kategorie lide) vidí jen správce.
  // ---------- Zápisník (stejná pravidla jako v databázi, db/020) ----------
  st.zapisnik ??= ukazkovyZapisnik(st.osoby);
  const vidimZapis = (z) => z.osoba_id === kdo() || z.viditelnost === 'vsichni' || (z.viditelnost === 'vybrani' && (z.komu || []).includes(kdo()));
  const pracuje = () => { if (!['spravce', 'zamestnanec', 'brigada'].includes(d.ja?.role)) chyba('Na tohle nemáš oprávnění.'); };
  d.zapisnik = async () => (['spravce', 'zamestnanec', 'brigada'].includes(d.ja?.role) ? st.zapisnik.filter(vidimZapis) : [])
    .map((z) => structuredClone(z)).sort((a, b) => (a.vytvoreno < b.vytvoreno ? 1 : -1));
  d.ulozZapisnik = async (z) => {
    pracuje();
    const text = String(z.text || '').trim();
    if (!text || text.length > 4000) chyba('Napiš text (nejvýš 4000 znaků).');
    const stary = st.zapisnik.find((x) => x.id === z.id);
    if (stary && stary.osoba_id !== kdo()) chyba('Upravit to může jen ten, kdo to napsal.');
    let viditelnost = ['ja', 'vybrani', 'vsichni'].includes(z.viditelnost) ? z.viditelnost : 'ja';
    const komu = viditelnost === 'vybrani' ? [...new Set((z.komu || []).filter((x) => x && x !== kdo()))] : [];
    if (viditelnost === 'vybrani' && !komu.length) viditelnost = 'ja';
    const ukol = z.ukol !== false;
    const novy = { hotovo: null, hotovo_kdo: null, vytvoreno: ted(), ...(stary || {}), id: z.id || uuid(), osoba_id: kdo(), text, ukol,
      viditelnost, komu, pripomenout: z.pripomenout || null, pri_prichodu: !!z.pri_prichodu, pri_odchodu: !!z.pri_odchodu, upraveno: ted() };
    novy.pripomenuto = stary && stary.pripomenout === novy.pripomenout ? stary.pripomenuto : null;
    novy.prichod_videli = stary?.pri_prichodu && novy.pri_prichodu ? [...(stary.prichod_videli || [])] : [];
    novy.odchod_videli = stary?.pri_odchodu && novy.pri_odchodu ? [...(stary.odchod_videli || [])] : [];
    if (!ukol) { novy.hotovo = null; novy.hotovo_kdo = null; }
    st.zapisnik = [...st.zapisnik.filter((x) => x.id !== novy.id), novy];
    ulozit();
    return [novy];
  };
  d.smazZapisnik = async (id) => {
    pracuje();
    const z = st.zapisnik.find((x) => x.id === id);
    if (z && z.osoba_id !== kdo()) chyba('Smazat to může jen ten, kdo to napsal.');
    st.zapisnik = st.zapisnik.filter((x) => x.id !== id);
    ulozit();
  };
  d.zapisnikHotovo = async (id, hotovo) => {
    pracuje();
    const z = st.zapisnik.find((x) => x.id === id);
    if (!z || !z.ukol || !vidimZapis(z)) chyba('Tenhle úkol už nevidíš (smazaný nebo už není sdílený).');
    z.hotovo = hotovo ? z.hotovo || ted() : null;
    z.hotovo_kdo = hotovo ? z.hotovo_kdo || kdo() : null;
    z.upraveno = ted();
    ulozit();
  };
  d.zapisnikPrichodVideno = async (idy) => {
    pracuje();
    let n = 0;
    for (const z of st.zapisnik) {
      if ((idy || []).includes(z.id) && z.pri_prichodu && vidimZapis(z) && !(z.prichod_videli || []).includes(kdo())) {
        z.prichod_videli = [...(z.prichod_videli || []), kdo()];
        n += 1;
      }
    }
    ulozit();
    return n;
  };
  d.zapisnikOdchodVideno = async (idy) => {
    pracuje();
    let n = 0;
    for (const z of st.zapisnik) {
      if ((idy || []).includes(z.id) && z.pri_odchodu && vidimZapis(z) && !(z.odchod_videli || []).includes(kdo())) {
        z.odchod_videli = [...(z.odchod_videli || []), kdo()];
        n += 1;
      }
    }
    ulozit();
    return n;
  };

  // ---------- Podněty (stejná pravidla jako v databázi, db/056) ----------
  st.podnety ??= ukazkovePodnety(st.osoby);
  const smimPodnet = (p) => d.ja?.role === 'spravce' || p.osoba_id === kdo();   // měnit a mazat; číst smí celý tým, soukromé ne
  d.podnety = async () => (['spravce', 'zamestnanec', 'brigada'].includes(d.ja?.role) ? st.podnety : [])
    .filter((p) => !p.soukromy || smimPodnet(p)).map((p) => structuredClone(p)).sort((a, b) => (a.vytvoreno < b.vytvoreno ? 1 : -1));
  d.ulozPodnet = async (text, { soukromy = false } = {}) => {
    pracuje();
    const t = String(text || '').trim();
    if (!t || t.length > 4000) chyba('Napiš text (nejvýš 4000 znaků).');
    const novy = { id: uuid(), osoba_id: kdo(), text: t, soukromy: Boolean(soukromy), stav: 'novy', odpoved: null, vyridil: null, vyrizeno: null, videl_autor: null,
      vytvoreno: ted(), upraveno: ted() };
    st.podnety.push(novy);
    ulozit();
    return [novy];
  };
  d.zmenPodnet = async (id, zmeny) => {
    pracuje();
    const p = st.podnety.find((x) => x.id === id && smimPodnet(x));
    if (!p) chyba('Tenhle podnět už tu není.');
    const text = zmeny.text != null ? zmeny.text.trim() : p.text;
    const soukromy = zmeny.soukromy ?? Boolean(p.soukromy);
    if (text !== p.text || soukromy !== Boolean(p.soukromy)) {
      if (p.osoba_id !== kdo()) chyba('Upravit podnět může jen ten, kdo ho napsal.');
      if (p.stav !== 'novy' || p.odpoved) chyba('Podnět už se řeší, upravit nejde. Napiš nový.');
      Object.assign(p, { text, soukromy, upraveno: ted() });
    }
    const stav = zmeny.stav ?? p.stav;
    const odpoved = 'odpoved' in zmeny ? String(zmeny.odpoved || '').trim() || null : p.odpoved;
    if (stav !== p.stav || odpoved !== p.odpoved) {
      jenSpravce();
      Object.assign(p, { stav, odpoved, vyridil: kdo(), vyrizeno: ted(), videl_autor: p.osoba_id === kdo() ? ted() : null });
    }
    ulozit();
    return [p];
  };
  d.smazPodnet = async (id) => {
    pracuje();
    const p = st.podnety.find((x) => x.id === id && smimPodnet(x));
    if (p && d.ja.role !== 'spravce' && (p.stav !== 'novy' || p.odpoved)) chyba('Podnět už se řeší, smazat ho může jen správce.');
    st.podnety = st.podnety.filter((x) => x.id !== id || !smimPodnet(x));
    ulozit();
  };
  d.podnetVideno = async () => {
    pracuje();
    for (const p of st.podnety) if (p.osoba_id === kdo() && p.vyrizeno && !p.videl_autor) p.videl_autor = ted();
    ulozit();
  };

  // ---------- Ohlasy z Instagramu a Facebooku (db/061) ----------
  // V ukázce je běžně nikdo nevidí, stejně jako v ostré appce každý kromě majitele. Zapnou se jen v tomhle prohlížeči:
  // localStorage.setItem('mycka.ukazka.ohlasy', '1')
  Object.defineProperty(d, 'majitel', { get: () => { try { return d.ja?.role === 'spravce' && localStorage.getItem('mycka.ukazka.ohlasy') === '1'; } catch { return false; } } });
  const mujOhlas = (id) => {
    if (!d.majitel) chyba('Na tohle nemáš oprávnění.');
    st.ohlasy ??= ukazkoveOhlasy();
    return st.ohlasy.seznam.find((o) => o.id === id) || (id && chyba('Tenhle ohlas už tu není.'));
  };
  const vyridUkazku = (o, zmeny) => { Object.assign(o, { vyridil: kdo(), vyrizeno: ted(), ...zmeny }); ulozit(); return { ok: true, stav: o.stav }; };
  d.ohlasy = async () => { if (!d.majitel) return null; mujOhlas(); return structuredClone(st.ohlasy); };
  d.ohlasyCekaji = async () => { const v = await d.ohlasy(); return v && { ...v, seznam: v.seznam.filter((o) => o.stav === 'novy' || o.stav === 'odesila') }; };
  d.ohlas = async (id) => structuredClone(mujOhlas(id));
  d.odpovedetOhlas = async (id, text, { presto = false } = {}) => {
    const o = mujOhlas(id);
    if (o.uz_odpovezeno && !presto) { vyridUkazku(o, { stav: 'jinde', odpoved: o.uz_odpovezeno, vyridil: null }); return { ok: false, jinde: true, text: o.uz_odpovezeno, kdy: ted() }; }
    return vyridUkazku(o, { stav: 'odpovezeno', odpoved: String(text).trim() });
  };
  d.vyriditPozvanku = async (id, prijmout) => vyridUkazku(mujOhlas(id), { stav: prijmout ? 'prijato' : 'odmitnuto' });
  d.navrhOhlasu = async (id, { text = '' } = {}) => {
    const o = mujOhlas(id);
    await new Promise((dal) => { setTimeout(dal, 1200); });   // ať je vidět, že Claude píše
    const t = String(text || '').trim();
    const veta = t && `${t[0].toUpperCase()}${t.slice(1).replace(/[.!]+$/, '')}`;
    o.navrhy = t && !o.navrhy?.includes(t) ? [`${veta}. Stav se, pěna čeká 🫧`, `${veta} 💦`, `${veta}. A co zrovna jezdíš? 😄`]
      : ['Díky, to nás těší! Co jsi zrovna myl? 🫧', 'Díky moc 💚', 'Tohle potěší víc než prázdný vysavač 😄'];
    o.rada = null;
    ulozit();
    return { ok: true, navrhy: o.navrhy, rada: null };
  };
  d.vyridOhlas = async (id, stav) => vyridUkazku(mujOhlas(id), stav === 'novy' ? { stav, vyridil: null, vyrizeno: null, odpoved: null } : { stav });
  d.ohlasyVNoci = async (ano) => { mujOhlas(); st.ohlasy.napojeni.v_noci = Boolean(ano); ulozit(); };
  d.stahniOhlasy = async () => ({ ok: true, novych: 0 });
  for (const f of ['pripojMetu', 'odpojMetu', 'klicClaude']) d[f] = async () => chyba('V ukázce se k Instagramu, Facebooku ani ke Claude nepřipojuje.');

  // ---------- Prodej QR a voucherů (stejná pravidla jako v databázi, db/057) ----------
  st.prodeje ??= ukazkoveProdeje(st.osoby);
  const vidimProdej = (p) => d.ja?.role === 'spravce' || p.osoba_id === kdo();
  d.prodeje = async () => (['spravce', 'zamestnanec', 'brigada'].includes(d.ja?.role) ? st.prodeje.filter(vidimProdej) : [])
    .map((p) => structuredClone(p)).sort((a, b) => (a.den + a.zapsano < b.den + b.zapsano ? 1 : -1));
  d.prodejeZbyva = async () => ['voucher500', 'voucher1000'].map((druh) => ({ druh,
    celkem: Number(st.nastaveni.vouchery_pocty?.[druh] ?? 50),
    prodano: st.prodeje.filter((p) => p.druh === druh && !p.zruseno).reduce((a, p) => a + p.kusu, 0) }));
  d.voucheryProdane = async () => st.prodeje.filter((p) => !p.zruseno).flatMap((p) => (p.cisla || []).map((cislo) => ({ druh: p.druh, cislo })));
  d.ulozProdej = async ({ druh, kusu = 1, castka, platba = 'hotove', komu = null, cisla = [], den, osoba_id = null }) => {
    pracuje();
    const prodal = osoba_id || kdo();
    if (prodal !== kdo()) jenSpravce();
    const k = druh === 'qr' ? 1 : Math.max(1, Math.min(50, Number(kusu) || 1));
    const c = DRUHY_PRODEJE[druh]?.cena ? DRUHY_PRODEJE[druh].cena * k : Number(castka);
    if (!(c >= 50)) chyba('Napiš, kolik zákazník zaplatil (aspoň 50 Kč).');
    if (druh === 'qr' && !String(komu || '').trim()) chyba('U QR napiš, komu ho dobíjíš: jméno nebo číslo QR.');
    const cis = druh === 'qr' ? [] : cisla.map(cisloVoucheru).filter(Boolean);
    if (cis.length > k) chyba('Čísel je víc než prodaných voucherů.');
    if (new Set(cis).size < cis.length) chyba('Stejné číslo voucheru je tam dvakrát.');
    const prodana = (await d.voucheryProdane()).map((x) => x.cislo);
    for (const x of cis) { const spatne = chybaCislaVoucheru(x, druh, prodana); if (spatne) chyba(spatne); }
    const spravcuv = st.osoby.find((o) => o.id === prodal)?.role === 'spravce';
    const novy = { id: uuid(), osoba_id: prodal, druh, kusu: k, cisla: cis.length ? cis : null, castka: c, platba, komu: String(komu || '').trim() || null, den: den || dnesISO(),
      zapsal: kdo(), zapsano: ted(), vyuctovano: spravcuv ? ted() : null, vyuctoval: spravcuv ? kdo() : null, zruseno: null, zrusil: null };
    st.prodeje.push(novy);
    ulozit();
    return [novy];
  };
  d.zrusProdej = async (id, proc = null) => {
    pracuje();
    const p = st.prodeje.find((x) => x.id === id && vidimProdej(x));
    if (!p) chyba('Tenhle prodej tu není.');
    if (p.vyuctovano && d.ja.role !== 'spravce') chyba('Prodej už je vyúčtovaný. Změnu udělá Michal.');
    if (!p.zruseno) Object.assign(p, { zruseno: ted(), zrusil: kdo(), zruseno_proc: proc });
    ulozit();
  };
  d.vyuctujProdeje = async (idy, zpet = false) => {
    jenSpravce();
    for (const p of st.prodeje) {
      if (idy.includes(p.id) && !p.zruseno) Object.assign(p, zpet ? { vyuctovano: null, vyuctoval: null } : { vyuctovano: p.vyuctovano || ted(), vyuctoval: p.vyuctoval || kdo() });
    }
    ulozit();
  };

  d.kontakty = async () => st.kontakty.filter((k) => d.ja?.role === 'spravce' || k.kategorie !== 'lide')
    .sort((a, b) => (a.poradi - b.poradi) || a.nazev.localeCompare(b.nazev, 'cs'));
  d.ulozKontakt = async (k) => { jenSpravce(); return upsert('kontakty', { havarie: false, poradi: 999, kategorie: 'ostatni', ...k }); };
  d.smazKontakt = async (id) => { jenSpravce(); st.kontakty = st.kontakty.filter((k) => k.id !== id); ulozit(); };
  d.dily = async () => st.dily.filter((x) => x.aktivni !== false).sort((a, b) => a.nazev.localeCompare(b.nazev, 'cs'));
  d.ulozDil = async (x) => { jenSpravce(); return upsert('dily', { nabidky: [], jednotka: 'ks', skladem: 0, ...x }); };
  d.pohybyDilu = async (id) => st.pohyby.filter((p) => p.dil_id === id).sort((a, b) => (a.zapsano < b.zapsano ? 1 : -1)).slice(0, 15);
  d.skladPohyb = async (dilId, zmena, poznamka = null, { druh = null, spocitano = null, cena = null } = {}) => {
    const x = st.dily.find((y) => y.id === dilId);
    if (!x) chyba('Díl nenalezen.');
    if (spocitano != null) {
      if (Number(spocitano) < 0) chyba('Spočítaný stav nemůže být záporný.');
      druh = 'inventura';
    } else {
      if (!zmena) chyba('Zadej, kolik kusů.');
      const z = druh === 'prijem' ? Math.abs(zmena) : druh === 'vydej' ? -Math.abs(zmena) : zmena;
      if (Number(x.skladem) + z < 0) chyba(`Na skladě tolik není – je tam ${x.skladem} ${x.jednotka}.`);
    }
    const pred = Number(x.skladem) || 0;
    x.skladem = stavPoPohybu(pred, { zmena, druh, spocitano });
    if (druh === 'prijem' && cena != null && Number(cena) >= 0) x.cena_kc = Number(cena);
    st.pohyby.push({ id: uuid(), dil_id: dilId, druh, zmena: Math.round((x.skladem - pred) * 1000) / 1000, stav_po: x.skladem,
      poznamka, cena_kc: cena ?? null, zapsal: kdo(), zapsano: ted() });
    ulozit();
    return x;
  };
  d.pohybyChemie = async () => {
    const chemie = new Set(st.dily.filter((x) => x.okruh === 'chemie').map((x) => x.id));
    const od = pridejDny(dnesISO(), -180);
    return st.pohyby.filter((p) => chemie.has(p.dil_id) && p.zapsano.slice(0, 10) >= od).sort((a, b) => (a.zapsano < b.zapsano ? 1 : -1));
  };

  // ---------- Katalog zařízení, vodoměr, vyúčtování energií (stejná pravidla jako db/041) ----------
  const jeClen = () => { if (!['spravce', 'zamestnanec'].includes(d.ja?.role)) chyba(d.ja?.role === 'nahled' ? JEN_CTENI : 'Na tohle nemáš oprávnění.'); };
  d.zarizeni = async () => (d.ja?.role === 'brigada' ? [] : st.zarizeni.filter((z) => z.aktivni !== false)
    .sort((a, b) => a.okruh.localeCompare(b.okruh) || (a.poradi || 0) - (b.poradi || 0) || a.nazev.localeCompare(b.nazev, 'cs')));
  d.ulozZarizeni = async (z) => { jenSpravce(); return upsert('zarizeni', { okruh: 'ostatni', mista: [], fotky: [], overit: false, aktivni: true, poradi: 0, ...z }); };
  d.smazZarizeni = async (id) => { jenSpravce(); const z = st.zarizeni.find((x) => x.id === id); if (z) z.aktivni = false; ulozit(); };
  d.vodomer = async () => (d.ja?.role === 'brigada' ? [] : [...st.vodomer].sort((a, b) => (a.datum < b.datum ? 1 : -1)));
  d.ulozVodomer = async ({ datum, stav, poznamka = null, fotky = [] }) => {
    jeClen();
    const chybaStavu = kontrolaVodomeru(st.vodomer, datum, stav);
    if (chybaStavu) chyba(chybaStavu);
    const stary = st.vodomer.find((o) => o.datum === datum);
    const novy = { ...(stary || { id: uuid(), meridlo: 'voda' }), datum, stav: Number(stav), poznamka: poznamka || null, zapsal: kdo(), zapsano: ted(), ...(fotky.length ? { fotky } : {}) };
    st.vodomer = [...st.vodomer.filter((o) => o !== stary), novy];
    ulozit();
    return [novy];
  };
  d.smazVodomer = async (id) => { jenSpravce(); st.vodomer = st.vodomer.filter((o) => o.id !== id); ulozit(); };
  d.testyUniku = async () => (d.ja?.role === 'brigada' ? [] : [...st.testyUniku].sort((a, b) => (a.zacatek < b.zacatek ? 1 : -1)));
  d.ulozTestUniku = async (t) => {
    jeClen();
    const stary = st.testyUniku.find((x) => x.id === t.id);
    if (t.konec && (Number(t.stav_konec) < Number(t.stav_zacatek) || !(t.konec > t.zacatek))) chyba('Konec testu nesedí se začátkem.');
    const novy = { zapsal: kdo(), zapsano: ted(), ukoncil: null, boxy_staly: null, poznamka: null, konec: null, stav_konec: null, ...(stary || {}), ...t,
      id: t.id || uuid(), ...(t.konec && !stary?.konec ? { ukoncil: kdo() } : {}) };
    st.testyUniku = [...st.testyUniku.filter((x) => x !== stary), novy];
    ulozit();
    return [novy];
  };
  d.smazTestUniku = async (id) => {
    const t = st.testyUniku.find((x) => x.id === id);
    if (d.ja?.role !== 'spravce' && !(t && !t.konec && t.zapsal === kdo())) chyba('Hotový test smaže jen správce.');
    st.testyUniku = st.testyUniku.filter((x) => x.id !== id);
    ulozit();
  };
  d.vyuctovani = async () => (d.ja?.role === 'spravce' ? [...st.vyuctovani].sort((a, b) => (a.obdobi < b.obdobi ? 1 : -1)) : []);
  d.ulozVyuctovani = async (v) => { jenSpravce(); return upsert('vyuctovani', { zdroj: 'rucne', polozky: [], ...v }); };
  d.smazVyuctovani = async (id) => { jenSpravce(); st.vyuctovani = st.vyuctovani.filter((v) => v.id !== id); ulozit(); };
  d.nahrajVyuctovani = async () => { jenSpravce(); chyba('V ukázce se faktury nečtou – v ostré appce ano.'); };
  d.urlDokladu = async () => chyba('V ukázce PDF faktur nejsou.');
  d.vyuctovaniStav = async () => { jenSpravce(); return { klic: false, ukazka: true, pocet: st.vyuctovani.length }; };
  d.vyuctovaniKlic = async () => { jenSpravce(); chyba('V ukázce se klíč pro e-maily nevytváří.'); };
  d.vyuctovaniOdesilatel = async () => { jenSpravce(); return null; };

  // ---------- Náklady, faktury, model spotřeby a trh (db/049) – vymyšlená data, vzniknou až při otevření ----------
  const naklady049 = async (tym = false) => {
    if (!tym) jenSpravce();
    if (!st.ukazka049) { const { ukazkaNakladu } = await import('./ukazka_naklady.js'); const { nastaveniLidi, ...u } = ukazkaNakladu(st, dnesISO()); Object.assign(st, { ukazka049: true, ...u }); st.nastaveni.spravce_lide_naklady ||= nastaveniLidi; ulozit(); }
    return st.n049;
  };
  d.nakladyPodklady = async () => {
    const n = await naklady049();
    const kc = (f) => ({ ...f, zaklad_kc: Math.round((f.zaklad ?? f.celkem ?? 0) * f.kurz * 100) / 100, celkem_kc: f.celkem == null ? null : Math.round(f.celkem * f.kurz * 100) / 100 });
    return structuredClone({ ...n, faktury: n.faktury.map(kc), vyuctovani: st.vyuctovani, odecty: st.odecty, vodomer: st.vodomer, vycetky: st.trzby, zaznamy: st.zaznamy.filter((z) => /zimní provoz/i.test(z.nazev || '')), hotovost: st.naklady,
      lide: { nastaveni: st.nastaveni.spravce_lide_naklady || null, osoby: st.osoby, sazby: [...st.sazby, { osoba_id: 'u-spravce', sazba_kc_h: 250 }], dochazka: [...(n.dochazka || []), ...st.dochazka.filter((u) => u.odchod && !(n.dochazka || []).some((x) => x.osoba_id === u.osoba_id && x.den === u.den))], pretazeni: prehled() } });
  };
  const zmen049 = async (fn) => { const n = await naklady049(); fn(n); ulozit(); return []; };
  const vloz049 = (pole, klic) => (x) => zmen049((n) => { const stejny = (y) => klic.every((k) => y[k] === x[k]); const stary = n[pole].find(stejny); n[pole] = [...n[pole].filter((y) => y !== stary), { ...(stary || {}), ...x }]; });
  const smaz049 = (pole, klic) => (x) => zmen049((n) => { n[pole] = n[pole].filter((y) => !klic.every((k) => y[k] === (typeof x === 'object' ? x[k] : x))); });
  d.ulozFakturu = (f) => vloz049('faktury', ['id'])({ sazby: [], polozky: [], chyby: [], upozorneni: [], mesicu: 1, mena: 'CZK', kurz: 1, druh: 'faktura', stav: 'ok', prijato: ted(), zdroj: 'rucne', ...f, id: f.id || uuid() });
  d.smazFakturu = smaz049('faktury', ['id']);
  d.nahrajFaktury = async () => { jenSpravce(); chyba('V ukázce se faktury nečtou – v ostré appce ano.'); };
  d.fakturyStav = async () => { const n = await naklady049(); return { klic: false, ukazka: true, pocet: n.faktury.length, kontrola: n.faktury.filter((f) => f.stav === 'kontrola').length, bez_souboru: 0, emailu: 0, neposlano: 0 }; };
  d.hledejVeFakturach = async () => [];
  d.ulozDodavatele = vloz049('dodavatele', ['klic']);
  d.smazDodavatele = smaz049('dodavatele', ['klic']);
  d.ulozZarazeni = vloz049('zarazeni', ['pohyb_id']);
  d.smazZarazeni = smaz049('zarazeni', ['pohyb_id']);
  d.ulozSpotrebu = vloz049('radky', ['klic']);
  d.smazSpotrebu = smaz049('radky', ['klic']);
  d.ulozCenuTrhu = vloz049('ceny', ['klic', 'plati_od']);
  d.smazCenuTrhu = smaz049('ceny', ['klic', 'plati_od']);
  d.ulozNalez = (klic, stav = 'vim', poznamka = null) => vloz049('nalezy', ['klic'])({ klic, stav, poznamka, zmeneno: ted() });
  d.smazNalez = smaz049('nalezy', ['klic']);
  d.trhTed = async () => { jenSpravce(); chyba('V ukázce se trh nestahuje.'); };
  // Elektroměr v boudě odečítá celý tým (odečty v rutině), zbytek nákladů je jen správce
  d.bouda = async () => (['spravce', 'zamestnanec'].includes(d.ja?.role) ? structuredClone((await naklady049(true)).bouda).sort((a, b) => (a.datum < b.datum ? 1 : -1)) : []);
  d.ulozBoudu = async ({ datum, stav, poznamka = null, fotky = [] }) => {
    jeClen();
    const n = await naklady049(true); const stary = n.bouda.find((o) => o.datum === datum);
    const novy = { ...(stary || { id: uuid() }), datum, stav: Number(stav), poznamka, zapsal: kdo(), zapsano: ted(), ...(fotky.length ? { fotky } : {}) };
    n.bouda = [...n.bouda.filter((o) => o !== stary), novy]; ulozit();
    return [novy];
  };
  d.smazBoudu = smaz049('bouda', ['id']);
  d.nakup = async () => {
    const hranice = pridejDny(dnesISO(), -60);
    return st.nakup.filter((n) => n.stav !== 'doruceno' || (n.doruceno || n.zalozeno) >= hranice)
      .sort((a, b) => (a.zalozeno < b.zalozeno ? 1 : -1));
  };
  d.pridejNakup = async (n) => {
    const novy = { id: uuid(), kategorie: 'dil', stav: 'k_nakupu', urgentni: false, kolik: null, poznamka: null, dil_id: null,
      ...n, zalozil: kdo(), zalozeno: ted(), objednal: null, objednano: null, prevzal: null, doruceno: null };
    st.nakup.push(novy);
    ulozit();
    return [novy];
  };
  d.zmenNakup = async (id, zmeny) => {
    const n = st.nakup.find((x) => x.id === id);
    if (!n) return [];
    if (zmeny.stav && zmeny.stav !== n.stav) {
      if (zmeny.stav === 'k_nakupu') Object.assign(n, { objednal: null, objednano: null, prevzal: null, doruceno: null });
      if (zmeny.stav === 'objednano') Object.assign(n, { objednal: kdo(), objednano: ted(), prevzal: null, doruceno: null });
      if (zmeny.stav === 'doruceno') Object.assign(n, { prevzal: kdo(), doruceno: ted() });
    }
    Object.assign(n, zmeny);
    ulozit();
    return [n];
  };
  d.smazNakup = async (id) => { jenSpravce(); st.nakup = st.nakup.filter((x) => x.id !== id); ulozit(); };
  d.navody = async () => st.navody.filter((n) => n.aktivni !== false).sort((a, b) => (a.poradi || 0) - (b.poradi || 0));
  d.navodyVsechny = async () => [...st.navody].sort((a, b) => (a.poradi || 0) - (b.poradi || 0));
  d.ulozNavod = async (n) => { jenSpravce(); st.navody = [...st.navody.filter((x) => x.id !== n.id), structuredClone(n)]; ulozit(); return [n]; };
  d.ulozFotkuNavodu = async (id, data) => { jenSpravce(); fotkyUkazky.set(id, data); };
  d.smazFotkyNavodu = async (ids) => { jenSpravce(); ids.forEach((id) => fotkyUkazky.delete(id)); };
  d.smazNavod = async (id) => { jenSpravce(); st.navody = st.navody.filter((n) => n.id !== id); ulozit(); };
  // Kalendář: směny plánuje správce; akci přidá každý, mění ji ten, kdo ji založil, a správce (jako v databázi).
  d.smeny = async (od, do_) => st.smeny.filter((s) => s.den >= od && s.den <= do_)
    .sort((a, b) => (a.den + a.zacatek < b.den + b.zacatek ? -1 : 1));
  d.akce = async (od, do_) => st.akce.filter((a) => a.den >= od && a.den <= do_);
  d.zaznamyOd = async (od, do_) => st.zaznamy.filter((z) => z.datum >= od && z.datum <= do_);
  const casDb = (t) => (t ? `${String(t).slice(0, 5)}:00` : null);
  d.ulozSmenu = async (s) => {
    jenSpravce();
    if (!(s.konec > s.zacatek)) chyba('Konec směny musí být po začátku.');
    return upsert('smeny', { ...s, zacatek: casDb(s.zacatek), konec: casDb(s.konec) });
  };
  d.smazSmenu = async (id) => { jenSpravce(); st.smeny = st.smeny.filter((x) => x.id !== id); ulozit(); };
  const smiAkci = (a) => d.ja?.role === 'spravce' || a.zalozil === kdo();
  d.ulozAkci = async (a) => {
    const puvodni = a.id ? st.akce.find((x) => x.id === a.id) : null;
    if (puvodni && !smiAkci(puvodni)) chyba('Upravit jde jen vlastní akci.');
    if (a.zacatek && a.konec && !(a.konec > a.zacatek)) chyba('Konec musí být po začátku.');
    const novy = { mista: [], plan_id: null, osoba_id: null, popis: null, ...puvodni, ...a, id: a.id || uuid(),
      zacatek: casDb(a.zacatek), konec: casDb(a.konec),
      zalozil: puvodni ? puvodni.zalozil : kdo(), zalozeno: puvodni ? puvodni.zalozeno : ted(), zmenil: kdo(), zmeneno: ted() };
    st.akce = [...st.akce.filter((x) => x.id !== novy.id), novy];
    ulozit();
    return [novy];
  };
  d.smazAkci = async (id) => {
    const a = st.akce.find((x) => x.id === id);
    if (a && !smiAkci(a)) chyba('Smazat jde jen vlastní akci.');
    st.akce = st.akce.filter((x) => x.id !== id);
    ulozit();
  };
  // Tržby: jen správce; každá změna nechá předchozí verzi v historii (jako trigger v databázi).
  d.trzby = async (rok) => { cteTrzby(); return st.trzby.filter((t) => t.rok === rok).sort((a, b) => a.mesic - b.mesic); };
  d.ulozTrzbu = async ({ rok, mesic, vstup }) => {
    jenSpravce();
    const puvodni = st.trzby.find((t) => t.rok === rok && t.mesic === mesic);
    if (puvodni && JSON.stringify(puvodni.vstup) === JSON.stringify(vstup)) return [puvodni];
    // jako databáze (db/023): rozepsaná výčetka stejného člověka do 15 minut = jedna verze v historii
    if (puvodni && !(puvodni.zmenil === kdo() && Date.now() - Date.parse(puvodni.zmeneno || 0) < 15 * 60e3)) {
      st.trzbyHistorie.push({ id: uuid(), rok, mesic, vstup: puvodni.vstup, zmenil: puvodni.zmenil, zmeneno: puvodni.zmeneno,
        z_google: Boolean(puvodni.z_google), nahrazeno: ted() });
    }
    const novy = { rok, mesic, vstup: structuredClone(vstup), google_odeslano: null, zmenil: kdo(), zmeneno: ted(), z_google: false };
    st.trzby = [...st.trzby.filter((t) => !(t.rok === rok && t.mesic === mesic)), novy];
    ulozit();
    return [novy];
  };
  d.oznacGoogle = async ({ rok, mesic, kdy }) => {
    const t = st.trzby.find((x) => x.rok === rok && x.mesic === mesic);
    if (t) { t.google_odeslano = kdy; ulozit(); }
  };
  d.historieTrzby = async (rok, mesic) => {
    cteTrzby();
    return st.trzbyHistorie.filter((x) => x.rok === rok && x.mesic === mesic).sort((a, b) => (a.nahrazeno < b.nahrazeno ? 1 : -1));
  };
  // Náklady a odvozy: stejná pravidla jako databáze (jen správce, kontrola částky, historie, měsíc znovu do Google).
  const poradiNakladu = (a, b) => a.mesic - b.mesic || String(a.datum || '').localeCompare(String(b.datum || ''));
  const mesicZnovuDoGoogle = (rok, mesic) => {
    const t = st.trzby.find((x) => x.rok === rok && x.mesic === mesic);
    if (t) t.google_odeslano = null;
  };
  d.naklady = async (rok) => { cteTrzby(); return st.naklady.filter((n) => n.rok === rok).sort(poradiNakladu); };
  d.nakladyKProplaceni = async () => { cteTrzby(); return st.naklady.filter((n) => n.ze_svych && !n.proplaceno); };
  d.ulozNaklad = async (n) => {
    jenSpravce();
    if (!/^[0-9]{1,9}(\+[0-9]{1,9}){0,29}$/.test(String(n.castka ?? ''))) chyba('Částka jen jako celá čísla, třeba 1150+1100.');
    if (!['obsluha', 'rezie', 'pokladnicky', 'mimoradne', 'vratky'].includes(n.druh)) chyba('Neznámý druh nákladu.');
    if (n.proplaceno && !n.ze_svych) chyba('Proplatit jde jen to, co jsi platil ze svého.');
    const puvodni = st.naklady.find((x) => x.id === n.id);
    if (puvodni) {
      st.nakladyHistorie.push({ naklad_id: puvodni.id, puvodni: structuredClone(puvodni), smazano: false, kdo: kdo(), kdy: ted() });
      mesicZnovuDoGoogle(puvodni.rok, puvodni.mesic);
    }
    const novy = { datum: null, popis: '', komu: '', ze_svych: false, proplaceno: null, ...n, id: n.id || uuid(), zmenil: kdo(), zmeneno: ted() };
    st.naklady = [...st.naklady.filter((x) => x.id !== novy.id), novy];
    mesicZnovuDoGoogle(novy.rok, novy.mesic);
    ulozit();
    return [novy];
  };
  d.smazNaklad = async (id) => {
    jenSpravce();
    const puvodni = st.naklady.find((x) => x.id === id);
    if (!puvodni) return;
    st.nakladyHistorie.push({ naklad_id: id, puvodni: structuredClone(puvodni), smazano: true, kdo: kdo(), kdy: ted() });
    st.naklady = st.naklady.filter((x) => x.id !== id);
    mesicZnovuDoGoogle(puvodni.rok, puvodni.mesic);
    ulozit();
  };
  d.odvozy = async (rok) => {
    cteTrzby();
    return st.odvozy.filter((o) => o.datum.startsWith(`${rok}-`)).sort((a, b) => a.datum.localeCompare(b.datum));
  };
  d.ulozOdvoz = async (o) => {
    jenSpravce();
    if (!(Number.isInteger(o.castka) && o.castka >= 1 && o.castka <= 100_000_000)) chyba('Částka odvozu musí být kladná.');
    const novy = { poznamka: '', vycetka: null, ...o, id: o.id || uuid(), zmenil: kdo(), zmeneno: ted() };
    st.odvozy = [...st.odvozy.filter((x) => x.id !== novy.id), novy];
    ulozit();
    return [novy];
  };
  d.smazOdvoz = async (id) => { jenSpravce(); st.odvozy = st.odvozy.filter((x) => x.id !== id); ulozit(); };
  // Bankovní účet: v ukázce vymyšlený (k bance se nepřipojuje), počítá se stejně jako z databáze.
  let ucetUkazky = null;
  const ucet = () => {
    cteTrzby();
    const dnes = dnesISO();
    if (ucetUkazky?.dnes !== dnes) ucetUkazky = { dnes, ...ukazkovyUcet(dnes) };
    return ucetUkazky;
  };
  d.ucet = async (rok) => {
    const u = ucet();
    const zRoku = u.pohyby.filter((p) => p.datum.startsWith(`${rok}-`));
    const mesice = new Map();
    for (const p of zRoku) {
      const k = `${p.datum.slice(0, 7)}-01`;
      const m = mesice.get(k) || { mesic: k, prijmy: 0, vydaje: 0, saldo: 0, pocet: 0 };
      const h = Math.round(p.castka * 100);
      if (h > 0) m.prijmy += h; else m.vydaje -= h;
      m.saldo += h;
      m.pocet += 1;
      mesice.set(k, m);
    }
    const predRokem = u.zustatky.filter((z) => z.datum < `${rok}-01-01`).slice(-1);
    return {
      stav: { ...u.stav },
      mesice: [...mesice.values()].map((m) => ({ ...m, prijmy: m.prijmy / 100, vydaje: m.vydaje / 100, saldo: m.saldo / 100 }))
        .sort((a, b) => (a.mesic < b.mesic ? 1 : -1)),
      zustatky: [...predRokem, ...u.zustatky.filter((z) => z.datum.startsWith(`${rok}-`))],
    };
  };
  d.pohybyUctu = async (od, do_) => ucet().pohyby.filter((p) => p.datum >= od && p.datum <= do_);
  d.zustatekUctu = async (den) => ucet().zustatky.find((z) => z.datum === den) || null;
  d.pripojFio = async () => { jenSpravce(); chyba('V ukázce se k bance nepřipojuje – ukazuji vymyšlený účet.'); };
  d.stahniFio = async () => { jenSpravce(); return { ok: true, pohybu: 0, novych: 0, ukazka: true }; };
  d.odpojFio = async () => { jenSpravce(); chyba('V ukázce se účet neodpojuje.'); };
  d.stavZalohy = async () => {
    jenSpravce();
    const dnes3 = new Date(`${dnesISO()}T03:17:00`).toISOString();
    const dnes347 = new Date(`${dnesISO()}T03:47:00`).toISOString();
    return {
      ukazka: true, posledni_pokus: dnes3, posledni_uspech: dnes3, chyba: null, velikost: 3_874_211, radku: 2417, tabulek: 39, souboru: 2,
      disk_pripojen: dnes3, disk_slozka: null, disk_posledni: dnes3, disk_chyba: null, web_posledni: dnes3, web_chyba: null, disk_verze: 2,
      web_data_pokus: dnes347, web_data_uspech: dnes347, web_data_disk: dnes347, web_data_supabase: dnes347, web_data_chyba: null,
      web_data_radku: 18_406, web_data_tabulek: 29, web_data_velikost: 1_204_331, web_fotky: 812, web_fotky_zbyva: 0, web_fotky_chyba: null, web_server: '1.43.0',
    };
  };
  d.zalohujTed = async () => { jenSpravce(); return { ok: true, ukazka: true }; };
  d.zalohujWebTed = async () => { jenSpravce(); return { ok: true, ukazka: true }; };
  d.pripojDiskZalohy = async () => { jenSpravce(); chyba('V ukázce se Google Disk nepřipojuje – v ostré appce ano.'); };
  d.odpojDiskZalohy = async () => { jenSpravce(); chyba('V ukázce se Disk neodpojuje.'); };
  // Flotily v ukázce: tři vymyšlené firmy za poslední tři měsíce (jedna dluží, jedna čeká, jedna zaplatila).
  d.flotily = async () => { cteTrzby(); return ukazkaFlotil(dnesISO()); };
  d.a5Dny = async (od, doDne) => { cteTrzby(); return ukazkaA5Dnu(dnesISO()).filter((x) => x.den >= od && x.den <= doDne); };
  d.a5Pouziti = async (od) => { cteTrzby(); return ukazkaPouziti(dnesISO()).filter((x) => x.cas >= od); };
  d.galerieWebu = async () => { jenSpravce(); chyba('V ukázce fotky z kamer nejsou – v ostré appce je uvidí správce.'); };
  d.flotilyStahni = async () => { jenSpravce(); return { ok: true, ukazka: true }; };
  for (const k of ['flotilyPriradPlatbu', 'flotilyMesic', 'flotilyFakturovat', 'flotilySloucit', 'flotilyNastav', 'flotilyDruh', 'flotilyPojmenuj']) {
    d[k] = async () => { jenSpravce(); chyba('V ukázce se flotily nemění – ukazuji vymyšlené firmy.'); };
  }
  d.panelOdecty = async () => { cteTrzby(); return [...st.panelOdecty].sort((a, b) => (a.cas < b.cas ? 1 : -1)); };
  d.ulozPanelOdecet = async (o) => {
    jenSpravce();
    if (!o.hodnoty || typeof o.hodnoty !== 'object' || Array.isArray(o.hodnoty)) chyba('Chybí čísla z panelu.');
    const novy = { reset: null, poznamka: '', ...o, id: o.id || uuid(), zmenil: kdo(), zmeneno: ted() };
    st.panelOdecty = [...st.panelOdecty.filter((x) => x.id !== novy.id), novy];
    ulozit();
    return [novy];
  };
  d.smazPanelOdecet = async (id) => { jenSpravce(); st.panelOdecty = st.panelOdecty.filter((x) => x.id !== id); ulozit(); };
  d.fotkaNavodu = async (id) => (fotkyUkazky.has(id) ? `data:image/jpeg;base64,${fotkyUkazky.get(id)}` : `navody/${id}.jpg`);
  // Ukázka: 15 minut „sněží“, aby šlo vyzkoušet upozornění na posyp.
  d.ukazkaSnezeni = () => { st.snehDo = Date.now() + 15 * 60000; ulozit(); };
  return d;
}

const casVPraze = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Prague', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
});
const hodinaVPraze = (ts) => Number(casVPraze.format(new Date(ts)).slice(11, 13));

/** Ukázková předpověď ve tvaru pocasi.json (skutečnou dělá scripts/pocasi.py z dat ČHMÚ). */
function ukazkovePocasi(ted) {
  const zacatek = Math.floor(ted.getTime() / 3600000) * 3600000 - 3600000;
  const hodiny = [];
  for (let i = 0; i < 32; i++) {
    const cas = zacatek + i * 3600000;
    const hod = hodinaVPraze(cas);
    const snezi = i >= 9 && i <= 12;
    hodiny.push({
      cas: new Date(cas).toISOString().replace('.000', ''),
      t: Math.round((3 + 2.4 * Math.sin(((hod - 8) / 24) * 2 * Math.PI) - (i > 20 ? 4 : 0)) * 10) / 10,
      srazky: snezi ? 0.3 : 0, snih: snezi ? 0.25 : 0,
      mraky: snezi ? 100 : i < 5 ? 90 : i > 16 ? 25 : 70,
      vitr: Math.round((2.4 + (i % 5) * 0.7) * 10) / 10, naraz: 6 + (i % 7),
    });
  }
  const dnes = dnesISO(ted);
  const zitra = pridejDny(dnes, 1);
  const v = (den, hhmm) => okamzikVPraze(den, hhmm).replace('.000', '');
  return {
    verze: 1, ukazka: true, vytvoreno: new Date(ted.getTime() - 20 * 60000).toISOString(),
    misto: { nazev: 'U Dýhárny 1162, Kralupy nad Vltavou', lat: 50.2416, lon: 14.3293 },
    zdroj: 'ČHMÚ', licence: 'CC BY 4.0', model: { nazev: 'ALADIN CZ 1 km', beh: v(dnes, '07:00'), bod_km: 0.4 },
    hodiny,
    text: [
      { druh: 'dnes', od: v(dnes, '06:00'), do: v(dnes, '22:00'), uvod: 'Večer od západu slabé sněžení.',
        pocasi: 'Zataženo až oblačno, k večeru místy slabé sněžení.', teplota: 'Nejvyšší teploty 0 až 3 °C.',
        vitr: 'Slabý západní vítr 2 až 5 m/s.', srazky: '0 až 2 mm' },
      { druh: 'noc', od: v(dnes, '22:00'), do: v(zitra, '07:00'), uvod: '',
        pocasi: 'Postupně ubývání oblačnosti, místy mlhy.', teplota: 'Nejnižší teploty −5 až −1 °C.',
        vitr: 'Slabý vítr do 3 m/s.', srazky: '0 mm' },
      { druh: 'zitra', od: v(zitra, '07:00'), do: v(zitra, '22:00'), uvod: '',
        pocasi: 'Skoro jasno až polojasno.', teplota: 'Nejvyšší teploty 0 až 4 °C.', vitr: 'Slabý vítr.', srazky: '0 mm' },
    ],
    namereno: (() => {
      // ukázka: posledních 6 hodin po půlhodinách, teplota stoupá z mrazu nad nulu (trend v kartě počasí)
      const posledni = Math.floor(ted.getTime() / 600000) * 600000 - 1200000;
      const iso = (ms) => new Date(ms).toISOString().replace('.000', '');
      const t = (h) => Math.round((0.6 - 0.45 * h + 0.05 * Math.sin(h * 3)) * 10) / 10;   // h = hodin zpátky
      const prubeh = [];
      for (let ms = Math.ceil((posledni - 6 * 3600e3) / 1800e3) * 1800e3; ms < posledni; ms += 1800e3) prubeh.push([iso(ms), t((posledni - ms) / 3600e3)]);
      prubeh.push([iso(posledni), 0.6]);
      return { stanice: 'Praha, Ruzyně', wsi: '0-20000-0-11518', km: 16.6, cas: iso(posledni), t: 0.6, zmena_1h: Math.round((0.6 - t(1)) * 10) / 10,
        zmena_3h: Math.round((0.6 - t(3)) * 10) / 10, prubeh };
    })(),
    vystrahy: [{
      udalost: 'Náledí', stupen: 'zluta', od: v(dnes, '22:00'), do: v(zitra, '09:00'),
      popis: 'Ukázka: na zmrzlý povrch může mrznout mrholení, kluzké plochy u boxů.',
      pokyny: 'Ukázka – skutečné výstrahy přebírá aplikace od ČHMÚ pro Kralupsko.',
    }],
  };
}

/** Ukázková obsazenost ve tvaru odpovědi MyckaCam /api/stav (mění se každých 5 minut). */
function ukazkovyProvoz(ted, { snezi = false } = {}) {
  const hod = hodinaVPraze(ted);
  const provoz = hod >= 7 && hod < 21;
  const kolo = Math.floor(ted.getTime() / 300000);
  const boxy = [1, 2, 3, 4, 5].map((n) => {
    const auto = provoz && (kolo * 7 + n * 3) % 5 < 2;
    return { jmeno: `Box ${n}/${n + 5}`, stav: auto ? 'auto' : 'prazdno', typ: auto ? (n === 4 && kolo % 3 === 0 ? 'dodavka' : 'osobni') : 'zadne' };
  });
  return {
    ukazka: true,
    aktualizovano: casVPraze.format(new Date(ted.getTime() - 90000)).replace(' ', 'T'),
    obsazeno: boxy.filter((b) => b.stav === 'auto').length,
    boxy,
    dnes: { prijezdy: provoz ? Math.round((hod - 7) * 6 + (kolo % 6)) : hod >= 21 ? 81 : 0, prumer_aut_den: 78.0, nejrusnejsi: 15 },
    vcera: { den: pridejDny(dnesISO(ted), -1), prijezdy: 74 },
    delky: { median: 11.5 },
    okoli: { vysavace: provoz ? kolo % 3 : 0, menicka: provoz && kolo % 4 === 0 },
    alarm: { stav: 'ok', online: true, poruch: 0 },
    pocasi: { cas: `${casVPraze.format(ted).slice(0, 13).replace(' ', 'T')}:00:00`, teplota: snezi ? -0.8 : 2.4,
      srazky: snezi ? 0.5 : 0, snih: snezi ? 0.6 : 0, snezi, prsi: false },
  };
}

export function vytvorData(config) {
  return hlidejZapisy(config?.supabaseUrl && config?.supabaseKlic
    ? supabaseData({ url: config.supabaseUrl, klic: config.supabaseKlic })
    : ukazkaData(config));
}
