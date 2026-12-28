// Testy výpočtů appky bez prohlížeče: náročnost úkonů a rozplánování servisu do směn.
import { smiNarocnost, hlidaniNarocnosti, rozplanujServis, pridejDny, kReseni, terminMth, odDne, zimaVRutine, zimaUzDnes, polozkyDne, namerenoCerstve, formatTeplotaPresne, smiOblast, skoncilPristup, datumPristupu, platnostDo, bezHesla, prodlouzit, denKonce, volbaProDen, konecPristupu, PLATNOSTI_BRIGADY } from '../js/logika.js';
import { RUTINA } from '../js/vychozi.js';
import { spojPanely, spojCteni } from '../js/cteni_panelu.js';
import { stavPosypu, jeOdhrnuti, ODHRNUTI_PLATI_H, jeNocniKlid } from '../js/logika.js';
import { pravidloPosypu, popisPravidlaPosypu, posyp as posypPotreba, vyzvaPosypu, odlozenoDo, POSYP_PRICHOD_H } from '../js/logika.js';
import { urovenProvozu as urovenOdhadu, silaProvozu, korekceProvozu, rysyHodiny, rysyPocasiDne, jeSvatek, jeVolno, velikonoce } from '../js/logika.js';
import { prehledUctu, zustatekKDni, formatHalere, naHalere, posledniDenMesice, popisPohybu } from '../js/logika.js';
import { stavFlotil, mesicZVs, splatnostFlotily } from '../js/logika.js';
import { trendTeploty } from '../js/logika.js';
import { INTERVALY_KONTROLY, textIntervalu, dalsiKontrola, dataKontrol } from '../js/logika.js';
import { stavyPlanu, zbyvaMthText, textOdkladu, prahyServisu } from '../js/logika.js';
import { VODA, mthZmereno, autZaDny, udalostiVody, testUniku, zaverTestu, modelVody, bilanceVody } from '../js/logika.js';
import { vidiZapis, textPripominky, volbyPripominky, roztridZapisnik, pripominkyKUkazani, klicPripominky, zapisnikNaDnes } from '../js/logika.js';
import { pripominkyPriPrichodu, pripominkyPriOdchodu, rozdelZapis, slozZapis } from '../js/logika.js';
import { castiChatu } from '../js/logika.js';

let chyb = 0;
let ok = 0;
const over = (popis, skutecnost, ocekavano) => {
  const a = JSON.stringify(skutecnost);
  const b = JSON.stringify(ocekavano);
  if (a === b) { ok += 1; return; }
  chyb += 1;
  console.log(`✗ ${popis}\n   je:     ${a}\n   má být: ${b}`);
};

// ---------- Náročnost ----------
const spravce = { id: 's', jmeno: 'Správce', role: 'spravce', opravneni: 'zelena', aktivni: true };
const oranzovy = { id: 'o', jmeno: 'Oranžový', role: 'zamestnanec', opravneni: 'oranzova', aktivni: true };
const zeleny = { id: 'z', jmeno: 'Zelený', role: 'zamestnanec', opravneni: 'zelena', aktivni: true };
over('správce smí červené', smiNarocnost(spravce, 'cervena'), true);
over('oranžový smí oranžové', smiNarocnost(oranzovy, 'oranzova'), true);
over('oranžový nesmí červené', smiNarocnost(oranzovy, 'cervena'), false);
over('bez oprávnění jen zelené', smiNarocnost({ role: 'zamestnanec' }, 'oranzova'), false);
over('úkon bez barvy je zelený', smiNarocnost(zeleny, null), true);
over('hlídání: výchozí upozornit', hlidaniNarocnosti(zeleny, 'cervena', {}), 'upozornit');
over('hlídání: blokovat', hlidaniNarocnosti(zeleny, 'cervena', { narocnost_hlidani: 'blokovat' }), 'blokovat');
over('hlídání: smí → nic', hlidaniNarocnosti(oranzovy, 'oranzova', { narocnost_hlidani: 'blokovat' }), null);

// ---------- Rozplánování servisu ----------
const dnes = '2026-12-01'; // úterý
const d = (n) => pridejDny(dnes, n);
const olej = { id: 'olej', nazev: 'Olej', typ: 'mth', narocnost: 'cervena', mista: ['box1', 'box2'], poradi: 10 };
const kloub = { id: 'kloub', nazev: 'Kloub', typ: 'dny', narocnost: 'oranzova', mista: ['box1', 'box2', 'box3'], poradi: 20 };
const prasek = { id: 'prasek', nazev: 'Prášek', typ: 'dny', narocnost: 'zelena', mista: ['box1', 'box2', 'box3'], poradi: 30 };
const osoby = [spravce, oranzovy, zeleny];
const stav = (plan, misto_id, zbyvaDni) => ({ plan, misto_id, zbyvaDni, stav: zbyvaDni < 0 ? 'po_terminu' : 'blizi_se' });
const smena = (osoba_id, den) => ({ osoba_id, den, zacatek: '08:00:00', konec: '16:00:00' });
const kratce = (r) => r.navrhy.map((n) => [n.plan.id, n.mista, n.den, n.osoba_id, n.posun, n.bezSmeny]);

over('zelený servis dnes → zelený, který má dnes směnu',
  kratce(rozplanujServis({ stavy: [stav(prasek, 'box1', 0)], smeny: [smena('z', d(0)), smena('o', d(1))], osoby, dnes })),
  [['prasek', ['box1'], d(0), 'z', 0, false]]);

over('oranžový servis: den nejblíž termínu (o den později je blíž než o 3 dny dřív)',
  kratce(rozplanujServis({ stavy: [stav(kloub, 'box2', 4)], smeny: [smena('o', d(1)), smena('o', d(5)), smena('z', d(4))], osoby, dnes })),
  [['kloub', ['box2'], d(5), 'o', 1, false]]);

over('shoda vzdálenosti od termínu → raději dřív (posun záporný)',
  kratce(rozplanujServis({ stavy: [stav(kloub, 'box1', 3)], smeny: [smena('o', d(1)), smena('o', d(5))], osoby, dnes })),
  [['kloub', ['box1'], d(1), 'o', -2, false]]);

over('oranžový servis: nikdo s oprávněním v okně (skluz max 2 dny) → správce v den termínu',
  kratce(rozplanujServis({ stavy: [stav(kloub, 'box2', 4)], smeny: [smena('o', d(7)), smena('z', d(4))], osoby, dnes })),
  [['kloub', ['box2'], d(4), 's', 0, true]]);

over('červený olej: správce bez směn → správce v den termínu',
  kratce(rozplanujServis({ stavy: [stav(olej, 'box1', 2)], smeny: [smena('o', d(2))], osoby, dnes })),
  [['olej', ['box1'], d(2), 's', 0, true]]);

over('po termínu: nejdřív možný den od dneška',
  kratce(rozplanujServis({ stavy: [stav(prasek, 'box3', -3)], smeny: [smena('z', d(1)), smena('z', d(2))], osoby, dnes })),
  [['prasek', ['box3'], d(1), 'z', 4, false]]);

over('už naplánovaný (nezapsaný) servis se přeskočí',
  kratce(rozplanujServis({
    stavy: [stav(prasek, 'box1', 0), stav(prasek, 'box2', 0)], smeny: [smena('z', d(0))], osoby, dnes,
    akce: [{ plan_id: 'prasek', mista: ['box1'], den: d(0), zalozeno: `${d(-1)}T10:00:00Z` }], posledni: [],
  })),
  [['prasek', ['box2'], d(0), 'z', 0, false]]);

over('okno až po poslední zadané směně → čeká na směny',
  rozplanujServis({ stavy: [stav(prasek, 'box1', 12)], smeny: [smena('z', d(3))], osoby, dnes }).cekaNaSmeny.map((s) => s.misto_id),
  ['box1']);

over('stejný plán, den a člověk → jeden návrh s více místy',
  kratce(rozplanujServis({ stavy: [stav(kloub, 'box3', 1), stav(kloub, 'box1', 1)], smeny: [smena('o', d(1))], osoby, dnes })),
  [['kloub', ['box1', 'box3'], d(1), 'o', 0, false]]);

over('práce se rozdělí: zelené úkony nejdřív zelenému, další tomu, kdo má míň',
  kratce(rozplanujServis({
    stavy: [stav(prasek, 'box1', 0), { ...stav({ ...prasek, id: 'vysavac', poradi: 40 }, 'box2', 0) }],
    smeny: [smena('z', d(0)), smena('o', d(0)), smena('s', d(0))], osoby, dnes,
  })),
  [['prasek', ['box1'], d(0), 'z', 0, false], ['vysavac', ['box2'], d(0), 'o', 0, false]]);

over('plán podle potřeby ani servis daleko v budoucnu se neplánuje',
  kratce(rozplanujServis({
    stavy: [{ ...stav({ ...prasek, typ: 'potreba' }, 'box1', null), zbyvaDni: null }, stav(prasek, 'box2', 30)],
    smeny: [smena('z', d(0))], osoby, dnes,
  })),
  []);

// ---------- K řešení a texty (Michal 29. 11.: „prošlé servisy se mi nezdají“) ----------
const sitko = { id: 'sitko_cerpadlo', typ: 'dny', mista: ['box1', 'box2', 'box5'] };
over('místa po termínu a místa „za pár dní“ jsou zvlášť (ne vše pod nejhorším stavem)',
  kReseni([{ plan: sitko, misto_id: 'box5', stav: 'po_terminu', zbyvaDni: -54 },
    { plan: sitko, misto_id: 'box1', stav: 'blizi_se', zbyvaDni: 2 }, { plan: sitko, misto_id: 'box2', stav: 'blizi_se', zbyvaDni: 2 }])
    .map((g) => [g.stav, g.polozky.map((p) => p.misto_id)]),
  [['po_terminu', ['box5']], ['blizi_se', ['box1', 'box2']]]);
over('motohodiny: „další při“ = kdy je úkon na řadě příště', terminMth({ plan: { typ: 'mth' }, zbyvaMth: 125, mthTed: 2692 }),
  'další při 2\u00a0817\u00a0mth (zbývá 125\u00a0mth)');
over('od čtvrtka (2. pád)', odDne('2026-11-26'), 'od čtvrtka');

// ---------- Zimní položky rutiny: jen když má do 24 h mrznout (Michal 30. 11.) ----------
const ted = new Date('2026-11-30T10:00:00Z');
const predpoved = (teploty) => ({
  vytvoreno: '2026-11-30T09:40:00Z',
  hodiny: teploty.map((t, i) => ({ cas: new Date(ted.getTime() + i * 3600000).toISOString(), t })),
});
const teplo = Array.from({ length: 30 }, () => 4);
over('teplo celých 24 h → bez zimních položek', zimaVRutine({ predpoved: predpoved(teplo), ted }).zima, false);
const vNoci = teplo.map((t, i) => (i === 14 ? -1.5 : t));
const z1 = zimaVRutine({ predpoved: predpoved(vNoci), ted });
over('v noci −1,5 °C → zimní položky už ráno', [z1.zima, z1.duvod, z1.min.t], [true, 'predpoved', -1.5]);
over('přesně 0 °C je mráz', zimaVRutine({ predpoved: predpoved(teplo.map((t, i) => (i === 3 ? 0 : t))), ted }).zima, true);
over('mráz až za 30 h se nepočítá', zimaVRutine({ predpoved: predpoved(teplo.map((t, i) => (i === 29 ? -3 : t))), ted }).zima, false);
over('kamery hlásí mráz teď → zimní položky i bez předpovědi', zimaVRutine({ kamery: { teplota: -0.1 }, ted }).duvod, 'kamery');
over('bez předpovědi v listopadu pro jistotu ano', zimaVRutine({ ted }), { zima: true, duvod: 'bez_dat', teplota: null });
over('bez předpovědi v červenci ne', zimaVRutine({ ted: new Date('2026-07-15T10:00:00Z') }).zima, false);
over('stará předpověď (zbývá 6 h, bez mrazu) se nebere', zimaVRutine({ predpoved: predpoved(teplo.slice(0, 6)), ted }).duvod, 'bez_dat');
over('správce: Nikdy', zimaVRutine({ rezim: 'nikdy', kamery: { teplota: -5 } }).zima, false);
over('správce: Vždy', zimaVRutine({ rezim: 'vzdy', predpoved: predpoved(teplo), ted }).zima, true);
over('zimní položky odkliknuté dnes zůstanou', zimaUzDnes({ polozky: RUTINA, zapisy: [{ polozka_id: 'posyp_boxy' }] }), true);
over('uložený seznam dne se zimní položkou', zimaUzDnes({ polozky: RUTINA, denZaznam: { polozky: ['kose|mycka', 'topeni|mycka'] } }), true);
over('bez zimních položek dnes', zimaUzDnes({ polozky: RUTINA, denZaznam: { polozky: ['kose|mycka'] }, zapisy: [{ polozka_id: 'kose' }] }), false);
const sNamerenim = (t, minutPred) => ({ ...predpoved(teplo), namereno: { stanice: 'Praha, Ruzyně', km: 16.6, cas: new Date(ted.getTime() - minutPred * 60000).toISOString(), t } });
over('naměřený mráz na stanici → zimní položky, i když předpověď mráz nemá', zimaVRutine({ predpoved: sNamerenim(-0.4, 20), ted }).duvod, 'namereno');
over('naměřeno nad nulou nic nemění', zimaVRutine({ predpoved: sNamerenim(1.2, 20), ted }).zima, false);
over('staré naměřené (3 h) se nebere', namerenoCerstve(sNamerenim(-3, 180), ted), null);
over('teplota na desetiny s pravým minusem', [formatTeplotaPresne(-0.44), formatTeplotaPresne(2), formatTeplotaPresne(-0.04)], ['−0,4 °C', '2,0 °C', '0,0 °C']);
const klice = (zima) => polozkyDne({ polozky: RUTINA, dnes: '2026-11-30', zimniProvoz: zima }).map((p) => p.polozka.id).filter((id) => /posyp|topeni/.test(id));
over('v zimě: topení a oba posypy', klice(true), ['topeni', 'posyp_box5', 'posyp_boxy']);
over('bez mrazu: nic zimního', klice(false), []);

// ---------- Nahlížecí a dočasné přístupy ----------
const nahled = { role: 'nahled', oblasti: ['servis', 'trzby'] };
over('nahlížející vidí vybranou oblast', smiOblast(nahled, 'servis'), true);
over('nahlížející nevidí nevybranou oblast', smiOblast(nahled, 'kalendar'), false);
over('zaměstnanec tržby nevidí', smiOblast(zeleny, 'trzby'), false);
over('zaměstnanec vidí servis', smiOblast(zeleny, 'servis'), true);
over('správce vidí tržby', smiOblast(spravce, 'trzby'), true);
over('nikdo nepřihlášený nevidí nic', smiOblast(null, 'servis'), false);
over('platnost v minulosti = konec', skoncilPristup({ role: 'nahled', platnost_do: '2026-11-01T10:00:00Z' }, Date.parse('2026-11-30T10:00:00Z')), true);
over('platnost v budoucnu = přístup platí', skoncilPristup({ role: 'nahled', platnost_do: '2026-12-07T22:59:00Z' }, Date.parse('2026-11-30T10:00:00Z')), false);
over('bez platnosti přístup neskončí', skoncilPristup({ role: 'zamestnanec', platnost_do: null }), false);
over('správci přístup časem nekončí', skoncilPristup({ role: 'spravce', platnost_do: '2020-01-01T00:00:00Z' }), false);
over('konec dne v Praze se ukáže jako ten den', datumPristupu('2026-12-07T22:59:00.000Z'), '7. 12. 2026');
over('jen dnes = do 23:59 dnešního dne v Praze', platnostDo('dnes', null, '2026-11-30'), '2026-11-30T22:59:00.000Z');
over('týden = do konce dne za 7 dní', platnostDo('tyden', null, '2026-11-30'), '2026-12-07T22:59:00.000Z');
over('měsíc = 30 dní, v létě letní čas', platnostDo('mesic', null, '2026-07-01'), '2026-07-31T21:59:00.000Z');
over('do data = konec toho dne', platnostDo('datum', '2027-01-15', '2026-11-30'), '2027-01-15T22:59:00.000Z');
over('do data bez data = bez omezení', platnostDo('datum', null, '2026-11-30'), null);
over('bez omezení = null', platnostDo('bez', null, '2026-11-30'), null);

// ---------- Brigáda ----------
const brigadnik = { role: 'brigada', email: null };
over('brigádník vidí servis, rutinu a provoz', ['servis', 'rutina', 'provoz'].map((o) => smiOblast(brigadnik, o)), [true, true, true]);
over('brigádník nevidí tržby, kalendář, sklad ani návody', ['trzby', 'kalendar', 'sklad', 'navody'].map((o) => smiOblast(brigadnik, o)), [false, false, false, false]);
over('brigádník bez e-mailu je bez hesla', bezHesla(brigadnik), true);
over('brigádník s e-mailem má heslo', bezHesla({ role: 'brigada', email: 'b@t.cz' }), false);
over('prodloužit platný přístup = o týden od jeho konce', prodlouzit('2026-12-07T22:59:00Z', 'tyden', '2026-12-01'), '2026-12-14T22:59:00.000Z');
over('prodloužit skončený přístup = týden od dneška', prodlouzit('2026-11-20T22:59:00Z', 'tyden', '2026-12-01'), '2026-12-08T22:59:00.000Z');
over('prodloužit bez platnosti = týden od dneška', prodlouzit(null, 'tyden', '2026-12-01'), '2026-12-08T22:59:00.000Z');
over('prodloužit o den od konce', prodlouzit('2026-12-07T22:59:00Z', '1den', '2026-12-01'), '2026-12-08T22:59:00.000Z');
over('prodloužit o 2 týdny od konce', prodlouzit('2026-12-07T22:59:00Z', '2tydny', '2026-12-01'), '2026-12-21T22:59:00.000Z');
over('prodloužit o měsíc skončený = 30 dní od dneška', prodlouzit('2026-11-20T22:59:00Z', 'mesic', '2026-12-01'), '2026-12-31T22:59:00.000Z');
over('brigáda na 2 týdny = konec dne za 14 dní', platnostDo('2tydny', null, '2026-11-30'), '2026-12-14T22:59:00.000Z');
over('délka ze žádosti: týden = den za 7 dní', denKonce('tyden', null, '2026-11-30'), '2026-12-07');
over('délka ze žádosti: jen dnes', denKonce('dnes', null, '2026-11-30'), '2026-11-30');
over('délka ze žádosti: datum', denKonce('datum', '2026-12-24', '2026-11-30'), '2026-12-24');
over('délka ze žádosti: datum v minulosti = nic', denKonce('datum', '2026-11-29', '2026-11-30'), null);
over('délka ze žádosti: nevybráno = nechá na Michalovi', denKonce(undefined, null, '2026-11-30'), null);
over('schválení se předvyplní volbou, která sedí', volbaProDen('2026-12-14', PLATNOSTI_BRIGADY, '2026-11-30'), '2tydny');
over('jiný den = Do data', volbaProDen('2026-12-24', PLATNOSTI_BRIGADY, '2026-11-30'), 'datum');
over('konec přístupu i se dnem v týdnu', konecPristupu('2026-12-07T22:59:00Z'), 'pondělí 7. 12. 2026');
over('den v týdnu po „do“ (středy)', konecPristupu('2026-12-09T22:59:00Z'), 'středy 9. 12. 2026');
over('den v týdnu podle Prahy, ne UTC', konecPristupu('2026-12-12T23:30:00Z'), 'neděle 13. 12. 2026');

// ---------- Bot tržeb: spojení čtení screenshotů (30. 11.) ----------
const cteni = (platba, hodnoty, { nejiste = [], kontrola = {}, reset = '2025-06-13T13:31', resetSedi = true } = {}) =>
  ({ platba, hodnoty, nejiste, kontrola, reset, resetSedi, nalezeno: Object.values(hodnoty).filter((x) => x != null).length });
const C = { h24: 2010, tyden: 15240, mesic: 108620, rok: 2100820, celkem: 1957330 };
const K = { h24: 7310, tyden: 30410, mesic: 191890, rok: 3541700, celkem: 7479270 };
let sp = spojPanely([cteni('cash', C), cteni('karta', K)]);
over('obě záložky, vše jisté → zapíše se samo', [sp.jiste, sp.hodnoty.cash.mesic, sp.hodnoty.karta.rok, sp.reset], [true, 108620, 3541700, '2025-06-13T13:31']);
sp = spojPanely([cteni('karta', K), cteni('cash', C)]);
over('pořadí obrázků nevadí', [sp.jiste, sp.hodnoty.cash.h24], [true, 2010]);
sp = spojPanely([cteni('cash', C, { nejiste: ['rok'] }), cteni('karta', K)]);
over('nejisté číslo → ke kontrole', [sp.jiste, sp.nejiste], [false, ['cash.rok']]);
sp = spojPanely([cteni('cash', C, { kontrola: { mesic: 'nesedi' } }), cteni('karta', K)]);
over('nesedí s průměrem → ke kontrole', [sp.jiste, sp.nejiste], [false, ['cash.mesic']]);
sp = spojPanely([cteni(null, C), cteni('karta', K)]);
over('nepoznaná záložka → do volného sloupce, ke kontrole', [sp.jiste, Boolean(sp.hodnoty.cash), sp.zpravy.length], [false, true, 1]);
sp = spojPanely([cteni('cash', C)]);
over('chybí karty → ke kontrole', [sp.jiste, sp.zpravy.some((z) => z.includes('CREDIT CARD'))], [false, true]);
sp = spojPanely([cteni('jine', C), cteni('cash', C), cteni('karta', K)]);
over('žetony se přeskočí', [sp.jiste, sp.zpravy.length], [true, 1]);
sp = spojPanely([cteni('cash', { ...C, celkem: null }), cteni('karta', K)]);
over('chybí číslo → ke kontrole', sp.jiste, false);
sp = spojPanely([{ nalezeno: 0 }, { chyba: 'obrázek nejde otevřít' }]);
over('nic nepřečteno → nic k zápisu', [sp.jiste, Object.keys(sp.hodnoty).length], [false, 0]);
let sc = spojCteni(cteni('cash', C), cteni('cash', C));
over('dvě stejná čtení → jisté', [sc.nejiste, sc.hodnoty.rok], [[], 2100820]);
sc = spojCteni(cteni('cash', C), cteni('cash', { ...C, rok: 2160820 }));
over('čtení se liší → číslo ke kontrole', sc.nejiste, ['rok']);
sc = spojCteni(cteni('cash', C, { nejiste: ['mesic'] }), cteni('cash', C));
over('shoda a jedno čtení jisté → jisté', sc.nejiste, []);
sc = spojCteni(cteni('cash', C, { nejiste: ['mesic'] }), cteni('cash', C, { nejiste: ['mesic'] }));
over('shoda, ale obě nejistá → ke kontrole', sc.nejiste, ['mesic']);
sc = spojCteni(cteni('cash', C), cteni('karta', C));
over('jiná záložka v každém čtení → nepoznaná', sc.platba, null);
sc = spojCteni(cteni('cash', C, { nejiste: ['tyden'] }), cteni('cash', { ...C, tyden: 15840 }));
over('liší se a první nejisté → vezme jisté druhé, ke kontrole', [sc.hodnoty.tyden, sc.nejiste], [15840, ['tyden']]);

// ---------- Sníh: odhrnutí platí 3 hodiny, posyp 6 (30. 11.) ----------
const tedS = new Date('2026-12-01T10:00:00Z');
const odhr = [{ id: 'o1', druh: 'odhrnuti', kdy: '2026-12-01T08:00:00Z' }, { id: 'p1', kdy: '2026-12-01T08:00:00Z' }];
over('odhrnutí pozná podle druhu, starý zápis bez druhu je posyp', odhr.map(jeOdhrnuti), [true, false]);
over('odhrnuté před 2 h platí (3 h)', stavPosypu({ potreba: true, posypy: odhr.filter(jeOdhrnuti), ted: tedS, platiH: ODHRNUTI_PLATI_H }).hotovo, true);
over('odhrnuté před 4 h už neplatí – sněží dál, hlásí se znovu',
  stavPosypu({ potreba: true, posypy: [{ ...odhr[0], kdy: '2026-12-01T06:00:00Z' }], ted: tedS, platiH: ODHRNUTI_PLATI_H }).hotovo, false);
over('posyp před 4 h pořád platí (6 h)', stavPosypu({ potreba: true, posypy: [{ ...odhr[1], kdy: '2026-12-01T06:00:00Z' }], ted: tedS }).hotovo, true);

// ---------- Noční klid: hlášky v noci nevyskakují (30. 11.) ----------
const K20 = { od: '20:00', do: '07:00' };
over('21:00 v zimě = klid', jeNocniKlid(K20, new Date('2026-11-30T20:00:00Z')), true);
over('6:59 = klid', jeNocniKlid(K20, new Date('2026-12-01T05:59:00Z')), true);
over('7:00 = už ne', jeNocniKlid(K20, new Date('2026-12-01T06:00:00Z')), false);
over('19:59 = ještě ne', jeNocniKlid(K20, new Date('2026-11-30T18:59:00Z')), false);
over('v létě podle letního času (20:30 SELČ)', jeNocniKlid(K20, new Date('2026-07-01T18:30:00Z')), true);
over('klid v rámci dne (13–14 h)', [jeNocniKlid({ od: '13:00', do: '14:00' }, new Date('2026-11-30T12:30:00Z')), jeNocniKlid({ od: '13:00', do: '14:00' }, new Date('2026-11-30T13:30:00Z'))], [true, false]);
over('stejné od a do / nesmysl = klid vypnutý', [jeNocniKlid({ od: '20:00', do: '20:00' }), jeNocniKlid(null), jeNocniKlid({ od: '8', do: 'x' })], [false, false, false]);

// ---------- Odhad provozu podle počasí ----------
function KAL_ZAKLAD() {
  return { vytvoreno: '2026-11-30T02:00:00Z', uroven: 74, meze: [0.05, 1.8], dest_plny_mm: 0.5, mlha_km: 5,
    koef: { volno: 0.2, dest: -1.37, dest2: -0.87, snih: -0.2, mlha: -0.93, jasno: 0.42 },
    stred: { volno: 0.483, dest: 0.05, dest2: 0.016, snih: 0.0003, mlha: 0.023, jasno: 0.281 },
    overeni: { dnu: 40, chyba_s: 10.3, chyba_bez: 16.3 } };
}
// 24 hodin předpovědi pražského dne (den v listopadu = SEČ, začíná ve 23:00 UTC předchozího dne)
const hodinyDne = (den, h) => Array.from({ length: 24 }, (_, i) => ({ cas: new Date(Date.UTC(2026, 10, den - 1, 23) + (i + 1) * 3600000).toISOString().replace('.000', ''), ...h }));
over('Velikonoce 2024, 2026', [velikonoce(2024), velikonoce(2026)], ['2024-03-31', '2026-04-05']);
over('svátky: Velký pátek, pondělí, 17. listopadu, obyčejný den', ['2026-04-03', '2026-04-06', '2026-11-17', '2026-11-30'].map(jeSvatek), [true, true, true, false]);
over('volno: pátek až neděle a svátek', ['2026-11-26', '2026-11-27', '2026-11-29', '2026-11-17'].map(jeVolno), [false, true, true, true]);
over('hodina: slabý déšť, zataženo', rysyHodiny({ srazky: 0.2, snih: 0, mraky: 100, vid: 20000 }), { dest: 0.4, snih: 0, mlha: 0, jasno: 0 });
over('hodina: sněžení není déšť, počítá se podle síly', rysyHodiny({ srazky: 0.4, snih: 0.3, mraky: 100 }), { dest: 0, snih: 0.8, mlha: 0, jasno: 0 });
const slabeSnezeni = korekceProvozu({ kalibrace: { ...KAL_ZAKLAD() }, pocasi: { hodiny: hodinyDne(30, { srazky: 0.1, snih: 0.1, mraky: 100 }) }, den: '2026-11-30', cas: '07:00', ted: new Date('2026-11-30T06:00:00Z') });
const slabyDest = korekceProvozu({ kalibrace: { ...KAL_ZAKLAD() }, pocasi: { hodiny: hodinyDne(30, { srazky: 0.1, snih: 0, mraky: 100 }) }, den: '2026-11-30', cas: '07:00', ted: new Date('2026-11-30T06:00:00Z') });
const silneSnezeni = korekceProvozu({ kalibrace: { ...KAL_ZAKLAD() }, pocasi: { hodiny: hodinyDne(30, { srazky: 1, snih: 1, mraky: 100 }) }, den: '2026-11-30', cas: '07:00', ted: new Date('2026-11-30T06:00:00Z') });
const silnyDest = korekceProvozu({ kalibrace: { ...KAL_ZAKLAD() }, pocasi: { hodiny: hodinyDne(30, { srazky: 1, snih: 0, mraky: 100 }) }, den: '2026-11-30', cas: '07:00', ted: new Date('2026-11-30T06:00:00Z') });
over('sníh ubere méně než déšť – slabý i silný', [slabeSnezeni.pocasiProcenta > slabyDest.pocasiProcenta, silneSnezeni.pocasiProcenta > silnyDest.pocasiProcenta], [true, true]);
over('hodina: mlha za sucha z dohlednosti', rysyHodiny({ srazky: 0, snih: 0, vid: 500, mraky: 25 }), { dest: 0, snih: 0, mlha: 0.9, jasno: 0.75 });
over('hodina: bez údajů null', rysyHodiny({ t: 3 }), { dest: null, snih: null, mlha: null, jasno: null });
const profil2 = Array(24).fill(0); profil2[9] = 1; profil2[13] = 1;
const predpovedDne = {
  probehle: [{ cas: '2026-11-30T09:00:00Z', srazky: 1, snih: 0, mraky: 100 }],                // 9–10 h SEČ
  hodiny: [{ cas: '2026-11-30T13:00:00Z', srazky: 0, snih: 0, mraky: 0, vid: 20000 },          // 13–14 h
    { cas: '2026-11-30T23:00:00Z', srazky: 5, snih: 0, mraky: 100 }],                           // už 1. 12.
};
over('rysy dne: ráno pršelo, odpoledne jasno', rysyPocasiDne(predpovedDne, profil2, '2026-11-30', '12:00'), {
  zatim: { dest: 1, snih: 0, mlha: 0, jasno: 0 }, zbytek: { dest: 0, snih: 0, mlha: 0, jasno: 1 }, den: { dest: 0.5, snih: 0, mlha: 0, jasno: 0.5 } });
over('rysy dne: bez předpovědi nic', rysyPocasiDne(null, profil2, '2026-11-30', '12:00'), { zatim: null, zbytek: null, den: null });
const KAL = KAL_ZAKLAD();
const TED_K = new Date('2026-11-30T11:00:00Z');
const bezPocasi = korekceProvozu({ kalibrace: KAL, pocasi: null, profil: profil2, den: '2026-11-30', cas: '12:00', ted: TED_K });
over('korekce bez předpovědi: jen všední den', [bezPocasi.zaklad, Math.round(bezPocasi.kDen * 1000), bezPocasi.kZatim === bezPocasi.kDen, bezPocasi.pocasi, bezPocasi.vlivy],
  [74, 908, true, false, [{ klic: 'volno', nazev: 'všední den', ikona: '📅', procenta: -9 }]]);
const celyDenPrsi = { hodiny: hodinyDne(30, { srazky: 1, snih: 0, mraky: 100 }) };
const desta = korekceProvozu({ kalibrace: KAL, pocasi: celyDenPrsi, profil: null, den: '2026-11-30', cas: '07:00', ted: TED_K });
over('celý den liják: skoro nikdo (kolem desetiny)', [Math.round(desta.kDen * 100), desta.vlivy.map((v) => `${v.nazev} ${v.procenta}`)],
  [10, ['všední den -9', 'déšť -88', 'bez sněhu 0', 'bez mlhy 2', 'zataženo -11']]);
over('celý den liják: počasí celkem', desta.pocasiProcenta, -90);
const pulDne = korekceProvozu({ kalibrace: KAL, pocasi: { hodiny: hodinyDne(30, { srazky: 1, snih: 0, mraky: 100 }).map((x, i) => (i < 12 ? { ...x, srazky: 0 } : x)) },
  profil: null, den: '2026-11-30', cas: '07:00', ted: TED_K });
over('půl dne liják: zhruba třetina až polovina aut', pulDne.kDen > 0.3 && pulDne.kDen < 0.55, true);
const jasny = korekceProvozu({ kalibrace: KAL, pocasi: { hodiny: hodinyDne(28, { srazky: 0, snih: 0, mraky: 0, vid: 30000 }) }, profil: null,
  den: '2026-11-28', cas: '07:00', ted: TED_K });
over('jasná sobota: víc aut', [Math.round(jasny.kDen * 100), jasny.vlivy.find((v) => v.klic === 'jasno').nazev, jasny.vlivy[0].nazev, jasny.pocasiProcenta],
  [166, 'jasno', 'pátek až neděle', 50]);
over('bez předpovědi počasí celkem neznámé', bezPocasi.pocasiProcenta, null);
const snezi = korekceProvozu({ kalibrace: KAL, pocasi: { hodiny: hodinyDne(30, { srazky: 1, snih: 1, mraky: 100 }) }, profil: null, den: '2026-11-30', cas: '07:00', ted: TED_K });
over('celý den silně sněží: auta celkem jezdí (sníh kolem −20 %)', snezi.vlivy.find((v) => v.klic === 'snih').procenta, -18);
const sPosunem = korekceProvozu({ kalibrace: { ...KAL, posun_predpovedi: { jasno: -0.2 } }, pocasi: { hodiny: hodinyDne(28, { srazky: 0, snih: 0, mraky: 0, vid: 30000 }) },
  profil: null, den: '2026-11-28', cas: '07:00', ted: TED_K });
over('posun předpovědi: model hlásí méně jasna, než bývá → jasno se opraví nahoru', sPosunem.vlivy.find((v) => v.klic === 'jasno').procenta,
  Math.round((Math.exp(0.42 * (1.2 - 0.281)) - 1) * 100));
over('starý model (přes 14 dní) se nepoužije', korekceProvozu({ kalibrace: KAL, den: '2026-12-20', cas: '07:00', ted: new Date('2026-12-20T06:00:00Z') }), null);
over('bez modelu žádná korekce', [korekceProvozu({ kalibrace: null, den: '2026-11-30' }), korekceProvozu({ kalibrace: { ...KAL, uroven: null }, den: '2026-11-30' })], [null, null]);
const rovne = Array(24).fill(1);
over('stupně provozu: hranice, velmi silný od 175', [60, 61, 100, 101, 140, 141, 174, 175, 186].map((n) => urovenOdhadu(n).stupen), [1, 2, 2, 3, 3, 4, 4, 5, 5]);
over('odhad bez korekce jako dřív (poledne)', silaProvozu({ aut: 40, cas: '12:00', hodiny: rovne, prumer: 78 }).dnes.odhad, 80);
over('odhad bez korekce ráno (mix s průměrem)', silaProvozu({ aut: 5, cas: '03:00', hodiny: rovne, prumer: 78 }).dnes, {
  aut: 5, odhad: 57, druh: 'odhad', podil: 0.125, hruby: true, uroven: urovenOdhadu(57), korekce: null });
over('s korekcí ráno: běžný den × počasí zbytku', silaProvozu({ aut: 0, cas: '00:00', hodiny: rovne, prumer: 78, korekce: { zaklad: 74, kZatim: 1, kZbytek: 0.5 } }).dnes.odhad, 37);
over('ráno pršelo, odpoledne jasno: tempo očištěné, zbytek nahoru',
  silaProvozu({ aut: 20, cas: '12:00', hodiny: rovne, prumer: 78, korekce: { zaklad: 74, kZatim: 0.5, kZbytek: 1.2 } }).dnes.odhad, 68);
over('celodenní liják z předpovědi: ráno odhad kolem desetiny běžného dne',
  silaProvozu({ aut: 1, cas: '07:00', hodiny: [0.42, 0.34, 0.37, 0.38, 0.31, 0.58, 0.98, 2.16, 3.1, 5.35, 6.24, 6.26, 6.85, 6.8, 6.71, 7.21, 6.37, 5.3, 4.47, 3.46, 2.51, 2.43, 1.58, 0.65], prumer: 78, korekce: desta }).dnes.odhad, 10);
over('pozdě večer skutečný počet i s korekcí', silaProvozu({ aut: 60, cas: '23:50', hodiny: rovne, prumer: 78, korekce: desta }).dnes, {
  aut: 60, odhad: 60, druh: 'den', podil: 23.833333333333332 / 24, hruby: false, uroven: urovenOdhadu(60), korekce: null });

// ---------- Bankovní účet Fio (1. 12.) ----------
over('haléře z textu z databáze', [naHalere('1234.50'), naHalere(-0.1), naHalere(0.3 - 0.1)], [123450, -10, 20]);
over('částky česky', [formatHalere(1234500), formatHalere(123450), formatHalere(-50000), formatHalere(50000, { znamenko: true }), formatHalere(-5, { znamenko: true }), formatHalere(null)],
  ['12 345 Kč', '1 234,50 Kč', '−500 Kč', '+500 Kč', '−0,05 Kč', '–']);
over('poslední den měsíce (i únor a prosinec)', [posledniDenMesice(2026, 2), posledniDenMesice(2024, 2), posledniDenMesice(2026, 12)], ['2026-02-28', '2024-02-29', '2026-12-31']);
// Staženo od 3. 9. (zůstatek 2. 9. = počáteční) do 1. 12.; každý den zůstatek, jak ho zapisuje funkce fio.
const zustatkyUctu = [];
for (let d = '2026-09-02', z = 100000; d <= '2026-12-01'; d = pridejDny(d, 1), z += 100) zustatkyUctu.push({ datum: d, zustatek: String(z) });
const mesiceUctu = [
  { mesic: '2026-12-01', prijmy: '100.00', vydaje: '0', saldo: '100.00', pocet: 1 },
  { mesic: '2026-11-01', prijmy: '4000.50', vydaje: '1000.50', saldo: '3000.00', pocet: 12 },
  { mesic: '2026-10-01', prijmy: '3500', vydaje: '400', saldo: '3100', pocet: 9 },
  { mesic: '2026-09-01', prijmy: '2900', vydaje: '0', saldo: '2900', pocet: 7 },
];
const prehled = prehledUctu({ rok: 2026, mesice: mesiceUctu, zustatky: zustatkyUctu, stav: { stazeno_do: '2026-12-01' }, dnes: '2026-12-01' });
over('měsíce od nejnovějšího, jen ty se staženými daty', prehled.mesice.map((m) => m.klic), ['2026-12', '2026-11', '2026-10', '2026-09']);
over('listopad: příjmy, výdaje, saldo v haléřích', [prehled.mesice[1].prijmy, prehled.mesice[1].vydaje, prehled.mesice[1].saldo, prehled.mesice[1].pocet], [400050, 100050, 300000, 12]);
over('listopad: zůstatek na začátku (31. 10.) a na konci (30. 11.)', [prehled.mesice[1].zustatekZacatek, prehled.mesice[1].zustatekKonec], [10590000, 10890000]);
over('září je stažené jen od 3. 9.', [prehled.mesice[3].cely, prehled.mesice[3].stazenoOd], [false, '2026-09-03']);
over('říjen a listopad celé', [prehled.mesice[2].cely, prehled.mesice[1].cely], [true, true]);
over('prosinec probíhá: konec = poslední stažení', [prehled.mesice[0].probiha, prehled.mesice[0].konecObdobi, prehled.mesice[0].zustatekKonec, prehled.mesice[0].cely], [true, '2026-12-01', 10900000, true]);
over('součet roku', prehled.rok, { prijmy: 1050050, vydaje: 140050, saldo: 910000, pocet: 29 });
over('starší rok bez dat: nic', prehledUctu({ rok: 2025, mesice: [], zustatky: zustatkyUctu, stav: { stazeno_do: '2026-12-01' }, dnes: '2026-12-01' }).mesice, []);
over('budoucí měsíce se nevypisují', prehledUctu({ rok: 2026, mesice: mesiceUctu, zustatky: zustatkyUctu, stav: { stazeno_do: '2026-10-15' }, dnes: '2026-10-15' }).mesice.map((m) => m.klic), ['2026-10', '2026-09']);
const mezera = zustatkyUctu.filter((z) => z.datum < '2026-10-10' || z.datum > '2026-10-20');
const sMezerou = prehledUctu({ rok: 2026, mesice: mesiceUctu, zustatky: mezera, stav: { stazeno_do: '2026-12-01' }, dnes: '2026-12-01' });
over('mezera v říjnu: měsíc není celý, zůstatek na konci ano', [sMezerou.mesice[2].cely, sMezerou.mesice[2].zustatekKonec], [false, 10590000]);
over('zůstatek k dni', [zustatekKDni(zustatkyUctu, '2026-11-30'), zustatekKDni(zustatkyUctu, '2026-08-01'), zustatekKDni([], '2026-11-30')], [10890000, null, null]);
over('popis pohybu: protiúčet, typ, zpráva, VS', popisPohybu({ nazev_protiuctu: 'ČEZ', typ: 'Bezhotovostní platba', zprava: 'Záloha elektřina', protiucet: '123/0800', vs: '77' }),
  { nazev: 'ČEZ', podrobnosti: 'Záloha elektřina · Bezhotovostní platba · účet 123/0800 · VS 77' });
over('popis pohybu bez protiúčtu: typ a zpráva', popisPohybu({ typ: 'Platba kartou', zprava: 'Nákup: MAKRO', komentar: 'Nákup: MAKRO' }), { nazev: 'Platba kartou', podrobnosti: 'Nákup: MAKRO' });


// ---------- Flotily: kdo zaplatil a kdo dluží ----------
over('VS faktury → měsíc', mesicZVs('120261005'), '2026-10');
over('VS faktury s mezerou', mesicZVs(' 120260814 '), '2026-08');
over('jiný VS není faktura', [mesicZVs('17757100'), mesicZVs(null), mesicZVs('120261305')], [null, null, null]);
over('splatnost: 21 dní po konci měsíce', splatnostFlotily('2026-10', 21), '2026-11-21');
{
  const data = {
    stav: { od: '2026-09-01', splatnost_dni: 21, tolerance_pct: 15 },
    karty: [
      { osobni: 'A1', firma: 'Synthos Kralupy a.s.', spz: '4SE 65-33', skupina: 'Firemní flotily fakturované no limit', klic: 'synthos kralupy' },
      { osobni: 'A2', firma: 'Synthos Kralupy a.s.', spz: '3SN 43-35', skupina: 'Firemní flotily fakturované no limit', klic: 'synthos kralupy' },
      { osobni: 'B1', firma: 'KREDAZ s.r.o.', spz: '1', skupina: 'Firemní flotily fakturované no limit', klic: 'kredaz' },
      { osobni: 'C1', firma: 'VEN s.r.o.', spz: '5SH 6946', skupina: 'Firemní flotily fakturované no limit', klic: 'ven' },
      { osobni: 'V1', firma: 'Voucher 11', spz: '11', skupina: 'Firemní flotily fakturované no limit', klic: 'vouchery' },
    ],
    utrata: [
      { osobni: 'A1', mesic: '2026-09-01', castka: 1500, pocet: 10 }, { osobni: 'A2', mesic: '2026-09-01', castka: 500, pocet: 3 },
      { osobni: 'A1', mesic: '2026-10-01', castka: 2000, pocet: 12 }, { osobni: 'A1', mesic: '2026-11-01', castka: 900, pocet: 6 },
      { osobni: 'A1', mesic: '2026-12-01', castka: 100, pocet: 1 },
      { osobni: 'B1', mesic: '2026-09-01', castka: 140, pocet: 1 }, { osobni: 'B1', mesic: '2026-10-01', castka: 140, pocet: 1 },
      { osobni: 'C1', mesic: '2026-10-01', castka: 1000, pocet: 7 },
      { osobni: 'V1', mesic: '2026-10-01', castka: 220, pocet: 1 },
      { osobni: 'X9', mesic: '2026-10-01', castka: 300, pocet: 2 },
    ],
    fakturovane: ['synthos kralupy', 'kredaz', 'ven'],
    firmy: [{ klic: 'vouchery', fakturovat: false, ucty: [] }],
    alias: {},
    platby: [
      { id: 1, datum: '2026-10-16', castka: 1746, vs: '120260917', firma: 'synthos kralupy', prirazeno: true },
      { id: 2, datum: '2026-11-18', castka: 2016, vs: '120261017', firma: 'synthos kralupy', prirazeno: true },
      { id: 3, datum: '2026-10-05', castka: 126, vs: '120260910', firma: 'kredaz', prirazeno: true },
      { id: 4, datum: '2026-09-15', castka: 2079, vs: '120260814', firma: 'synthos kralupy', prirazeno: true },
      { id: 5, datum: '2026-11-20', castka: 860, vs: null, firma: 'ven', prirazeno: true },
      { id: 6, datum: '2026-11-15', castka: 135, vs: '120261001', firma: null, prirazeno: false },
      { id: 7, datum: '2026-11-16', castka: 999, vs: '17757100', firma: null, prirazeno: false },
      { id: 8, datum: '2026-11-17', castka: 50, vs: null, firma: null, prirazeno: true, rucne: true },
    ],
    mesice: [],
  };
  let s = stavFlotil(data, '2026-12-01');
  const f = (k) => s.firmy.find((x) => x.klic === k);
  const st = (k) => f(k).mesice.map((m) => `${m.mesic}:${m.stav}`);
  over('Synthos: září a říjen zaplacené podle VS, listopad čeká, prosinec běží', st('synthos kralupy'), ['2026-09:zaplaceno', '2026-10:zaplaceno', '2026-11:ceka', '2026-12:bezi']);
  over('Synthos: 2 auta, jméno z A5', [f('synthos kralupy').aut, f('synthos kralupy').jmeno, f('synthos kralupy').stav], [2, 'Synthos Kralupy a.s.', 'ceka']);
  over('starší faktura (srpen) se nepočítá', f('synthos kralupy').mesice.some((m) => m.mesic === '2026-08'), false);
  over('KREDAZ: září zaplacené, říjen po splatnosti', st('kredaz'), ['2026-09:zaplaceno', '2026-10:dluzi']);
  over('KREDAZ dluží 140 Kč', [f('kredaz').stav, f('kredaz').dluh, f('kredaz').mesicuDluh], ['dluzi', 140, 1]);
  over('VEN: platba bez VS pokryje říjen (po slevě)', st('ven'), ['2026-10:zaplaceno']);
  over('vouchery se nefakturují', [f('vouchery').stav, f('vouchery').jmeno], ['nefakturuje', 'Vouchery']);
  over('dlužníci a součty', [s.dluznici.map((x) => x.klic), s.dluh, s.cekaji.map((x) => x.klic), s.ceka], [['kredaz'], 140, ['synthos kralupy'], 900]);
  over('neznámé osoby', [s.nezname.osob, s.nezname.utrata, s.nezname.karty], [1, 300, [{ osobni: 'X9', karta: null, utrata: 300, mesice: { '2026-10': 300 } }]]);
  over('nepřiřazené: nejdřív s VS faktury, „není od flotily“ ne', s.neprirazene.map((p) => p.id), [6, 7]);
  over('pořadí: dlužník první', s.firmy.map((x) => x.klic), ['kredaz', 'synthos kralupy', 'ven', 'vouchery']);
  // ručně zaplaceno a po splatnosti
  s = stavFlotil({ ...data, mesice: [{ firma: 'kredaz', mesic: '2026-10-01', stav: 'zaplaceno', poznamka: 'hotově' }] }, '2026-12-01');
  over('ručně zaplacený měsíc', s.firmy.find((x) => x.klic === 'kredaz').mesice.map((m) => m.stav), ['zaplaceno', 'rucne']);
  s = stavFlotil(data, '2026-12-22');
  over('po 21. prosinci je listopad dluh', s.firmy.find((x) => x.klic === 'synthos kralupy').mesice.map((m) => m.stav), ['zaplaceno', 'zaplaceno', 'dluzi', 'bezi']);
  // VEN zaplatil málo (bez VS): měsíc dál dluží
  s = stavFlotil({ ...data, platby: data.platby.map((p) => (p.id === 5 ? { ...p, castka: 500 } : p)) }, '2026-12-01');
  over('platba pod 85 % útraty nestačí', s.firmy.find((x) => x.klic === 'ven').mesice.map((m) => m.stav), ['dluzi']);
  // sloučená firma: platba na překlep jde k hlavní
  s = stavFlotil({ ...data, alias: { 'kredaz sro': 'kredaz' }, platby: [...data.platby, { id: 9, datum: '2026-11-20', castka: 126, vs: '120261009', firma: 'kredaz sro', prirazeno: true }] }, '2026-12-01');
  over('platba sloučené firmy', s.firmy.find((x) => x.klic === 'kredaz').mesice.map((m) => m.stav), ['zaplaceno', 'zaplaceno']);

  // druhy karet (db/029): zaměstnanci zdarma nejsou dlužníci, QR kódy soukromých osob zvlášť od firem
  const sDruhy = {
    ...data,
    karty: [...data.karty,
      { osobni: 'E1', firma: 'JANA Kralupy', spz: 'ŠKODA', skupina: 'Firemní flotily fakturované no limit', klic: 'jana kralupy' },
      { osobni: 'Q1', firma: 'Petr Gabčo', spz: 'auto', skupina: 'Firemní flotily fakturované no limit', klic: 'petr gabco' }],
    utrata: [...data.utrata,
      { osobni: 'E1', mesic: '2026-10-01', castka: 900, pocet: 9 }, { osobni: 'E1', mesic: '2026-11-01', castka: 390, pocet: 4 }, { osobni: 'E1', mesic: '2026-12-01', castka: 90, pocet: 1 },
      { osobni: 'Q1', mesic: '2026-10-01', castka: 800, pocet: 5 }],
    fakturovane: [...data.fakturovane, 'petr gabco'],
    druhy: { 'synthos kralupy': 'flotila', kredaz: 'flotila', ven: 'flotila', vouchery: 'flotila', 'jana kralupy': 'zdarma', 'petr gabco': 'qr' },
    firmy: [...data.firmy, { klic: 'jana kralupy', druh: 'zdarma', ucty: [] }, { klic: 'petr gabco', druh: 'qr', ucty: [] }],
  };
  s = stavFlotil(sDruhy, '2026-12-01');
  const fd = (k) => s.firmy.find((x) => x.klic === k);
  over('zaměstnankyně zdarma: žádný dluh, měsíce jen pro info', [fd('jana kralupy').stav, fd('jana kralupy').dluh, fd('jana kralupy').mesice.map((m) => m.stav)],
    ['zdarma', 0, ['zdarma', 'zdarma', 'bezi']]);
  over('zdarma: kolik umyli po měsících a teď', [s.zdarma.mesice, s.zdarma.ted, s.zdarma.firmy.length], [{ '2026-10': 900, '2026-11': 390, '2026-12': 90 }, 90, 1]);
  over('QR kód soukromé osoby dluží zvlášť, ne mezi flotilami', [s.dluznici.map((x) => x.klic), s.dluh, s.qr.dluznici.map((x) => x.klic), s.qr.dluh, s.qr.neproplaceno],
    [['kredaz'], 140, ['petr gabco'], 800, 800]);
  over('fakturovaných flotil (bez QR a zdarma)', s.flotil, 3);
  const { a5Mesice } = await import('../js/logika.js');
  const a5 = a5Mesice({ flotily: { ...sDruhy, stav: { ...sDruhy.stav, a5_dny_od: '2026-10-20' } }, dnes: '2026-12-01', dny: [
    { den: '2026-10-25', zarizeni: 'vys1', karta: 120, osobni: 20, pocet_karta: 6 }, { den: '2026-11-02', zarizeni: 'vys2', karta: 60, osobni: 0, pocet_karta: 3 },
    { den: '2026-11-03', zarizeni: 'vys1', karta: 40.5, osobni: 10 }, { den: '2026-11-03', zarizeni: 'box2', karta: 300, osobni: 50 }] });
  const rij = a5.get('2026-10');
  const lis = a5.get('2026-11');
  over('A5 po měsících: říjen – vysavače kartou (jen od 20. 10.), flotily, QR, zdarma, ostatní', [rij.vysavaceKarta, rij.castecne, rij.flotily, rij.qr, rij.zdarma, rij.ostatni],
    [120, true, 3140, 800, 900, 520]);
  over('A5 po měsících: listopad – vysavače kartou, boxy zvlášť', [lis.vysavaceKarta, lis.vysavaceOsobni, lis.boxyKarta, lis.castecne, lis.zdarma], [101, 10, 300, false, 390]);
}

// Zaměstnanci a mytí zdarma (db/030): pracovní QR kódy vlastní skupina, mytí po dnech, kdo byl píchnutý v docházce
{
  const { stavFlotil: sf, a5Mesice: a5m, mytiZPlateb, mytiPoDnech, zamestnanciQr, DRUHY_FLOTIL } = await import('../js/logika.js');
  const data = {
    stav: { od: '2026-10-01', splatnost_dni: 21, tolerance_pct: 15 },
    karty: [
      { osobni: 'E1', firma: 'JANA Kralupy', spz: 'ŠKODA', skupina: 'Firemní flotily fakturované no limit', klic: 'jana kralupy' },
      { osobni: 'E2', firma: 'MICHAL Kralupy', spz: 'TESLA', skupina: 'Firemní flotily fakturované no limit', klic: 'michal kralupy' },
      { osobni: 'Z1', firma: 'Erik Šrámek', spz: '1', skupina: 'Benefity', klic: 'erik sramek' },
      { osobni: 'F1', firma: 'Firma s.r.o.', spz: '1AB', skupina: 'Firemní flotily fakturované no limit', klic: 'firma' }],
    utrata: [{ osobni: 'E1', mesic: '2026-11-01', castka: 400, pocet: 5 }, { osobni: 'E2', mesic: '2026-11-01', castka: 120, pocet: 1 },
      { osobni: 'Z1', mesic: '2026-11-01', castka: 300, pocet: 3 }, { osobni: 'F1', mesic: '2026-11-01', castka: 1000, pocet: 10 }],
    fakturovane: ['jana kralupy', 'michal kralupy', 'firma'],
    druhy: { 'jana kralupy': 'zamestnanci', 'michal kralupy': 'zamestnanci', 'erik sramek': 'zdarma', firma: 'flotila' },
    firmy: [], platby: [], alias: {}, mesice: [],
  };
  const s = sf(data, '2026-12-10');
  const f = (k) => s.firmy.find((x) => x.klic === k);
  over('zaměstnanci: vlastní skupina, nikdy dluh ani faktura', [f('jana kralupy').stav, f('jana kralupy').fakturovat, f('jana kralupy').dluh, f('jana kralupy').mesice[0].stav, s.zamestnanci.firmy.length, s.zamestnanci.mesice['2026-11'], s.zamestnanci.osobni.sort()],
    ['zamestnanci', false, 0, 'zamestnanci', 2, 520, ['E1', 'E2']]);
  over('mytí zdarma zvlášť od zaměstnanců', [s.zdarma.firmy.map((x) => x.klic), s.zdarma.mesice['2026-11'], f('erik sramek').stav], [['erik sramek'], 300, 'zdarma']);
  over('dlužníci a čekající jen firmy', [s.cekaji.map((x) => x.klic), sf(data, '2026-12-22').dluznici.map((x) => x.klic), s.flotil], [['firma'], ['firma'], 1]);
  over('druhy v appce: zaměstnanci a mytí zdarma (Erikova skupina)', [DRUHY_FLOTIL.zamestnanci.kratce, DRUHY_FLOTIL.zdarma.nazev], ['zaměstnanci', 'Mytí zdarma (Erikova skupina)']);
  const a5 = a5m({ flotily: data, dnes: '2026-12-10' }).get('2026-11');
  over('A5 po měsících: zaměstnanci zvlášť od mytí zdarma', [a5.zamestnanci, a5.zdarma, a5.flotily], [520, 300, 1000]);

  // platby → mytí: stejná karta a místo do 20 minut = jedno mytí; jinde nebo později další
  const p = (id, cas, osobni, zarizeni, castka) => ({ id, cas, osobni, zarizeni, castka });
  const pouziti = [
    p(1, '2026-11-20T09:00:00Z', 'E1', 'box2', 40), p(2, '2026-11-20T09:12:00Z', 'e1', 'box2', 40),   // jedno mytí (10:00–10:12)
    p(3, '2026-11-20T09:40:00Z', 'E1', 'box2', 80),                                                    // za 28 min → další mytí
    p(4, '2026-11-20T09:13:00Z', 'E1', 'vys1', 20),                                                    // vysavač mezi tím
    p(5, '2026-11-20T21:30:00Z', 'E2', 'box4', 120),                                                   // 22:30, nikdo už v práci
    p(6, '2026-11-21T07:00:00Z', 'E1', 'box1', 60),                                                    // sobota 8:00, nikdo nepíchnutý
    p(7, '2026-11-22T10:00:00Z', 'Z1', 'box3', 100),
    p(8, '2026-11-20T15:50:00Z', 'E2', null, 50),                                                      // 16:50 – Jana odešla v 17:00
  ];
  const myti = mytiZPlateb(pouziti);
  over('platby → mytí', myti.map((m) => [m.osobni, m.zarizeni, m.castka, m.plateb]),
    [['E1', 'box2', 80, 2], ['E1', 'vys1', 20, 1], ['E1', 'box2', 80, 1], ['E2', null, 50, 1], ['E2', 'box4', 120, 1], ['E1', 'box1', 60, 1], ['Z1', 'box3', 100, 1]]);
  const dny = mytiPoDnech(pouziti, ['Z1', 'e1']);
  over('mytí po dnech (nejnovější první), jen vybrané karty', [...dny.get('2026-11')].map((d) => [d.den, d.pocet, d.castka]),
    [['2026-11-22', 1, 100], ['2026-11-21', 1, 60], ['2026-11-20', 3, 180]]);

  // docházka: 20. 11. Jana 8:00–17:00 a Radek 9:30–12:00 (Praha), 21. 11. nikdo
  const osoby = [{ id: 'j', jmeno: 'Jana' }, { id: 'r', jmeno: 'Radek' }];
  const dochazka = [
    { osoba_id: 'j', den: '2026-11-20', prichod: '2026-11-20T07:00:00Z', odchod: '2026-11-20T16:00:00Z' },
    { osoba_id: 'r', den: '2026-11-20', prichod: '2026-11-20T08:30:00Z', odchod: '2026-11-20T11:00:00Z' },
  ];
  const z = zamestnanciQr({ pouziti, osobni: ['E1', 'E2'], dochazka, osoby, ted: Date.parse('2026-12-10T12:00:00Z') });
  const pod = (cas) => z.myti.find((m) => m.od === cas);
  over('v 10:00 byli v práci Jana i Radek (přišel 9:30) → oba', [pod('2026-11-20T09:00:00Z').stav, pod('2026-11-20T09:00:00Z').kdo], ['smena', ['Jana', 'Radek']]);
  over('16:50: Jana ještě v práci', [pod('2026-11-20T15:50:00Z').stav, pod('2026-11-20T15:50:00Z').kdo], ['smena', ['Jana']]);
  over('22:30: mimo směnu – ten den píchnutí Jana a Radek', [pod('2026-11-20T21:30:00Z').stav, pod('2026-11-20T21:30:00Z').kdo], ['mimo', ['Jana', 'Radek']]);
  over('sobota 8:00: nikdo v práci', [pod('2026-11-21T07:00:00Z').stav, pod('2026-11-21T07:00:00Z').kdo], ['nikdo', []]);
  over('karta mimo skupinu se nepočítá', z.myti.some((m) => m.osobni === 'Z1'), false);
  const lis = z.mesice.get('2026-11');
  const jana = lis.lide.get('Jana');
  over('listopad: celkem, ve směně, mimo, nikdo', [lis.castka, lis.pocet, lis.smena.castka, lis.mimo.castka, lis.nikdo.castka], [410, 6, 230, 120, 60]);
  over('Jana: 4 mytí ve směně (3 s Radkem), 1 mimo směnu za 120 Kč', [jana.pocet, jana.castka, jana.spolu, jana.mimo, jana.mimoKc], [4, 230, 3, 1, 120]);
  over('Radek: 3 mytí ve směně, 1 mimo', [lis.lide.get('Radek').pocet, lis.lide.get('Radek').castka, lis.lide.get('Radek').mimo], [3, 180, 1]);
  const tol = zamestnanciQr({ pouziti: [p(9, '2026-11-20T06:50:00Z', 'E1', 'box1', 40)], osobni: ['E1'], dochazka, osoby });
  over('zkouška 10 minut před příchodem se počítá do směny', tol.myti[0].stav, 'smena');
  const otevreny = zamestnanciQr({ pouziti: [p(10, '2026-12-10T11:00:00Z', 'E1', 'box1', 40)], osobni: ['E1'], osoby,
    dochazka: [{ osoba_id: 'r', den: '2026-12-10', prichod: '2026-12-10T07:00:00Z', odchod: null }], ted: Date.parse('2026-12-10T12:00:00Z') });
  over('kdo je zrovna v práci (bez odchodu), má mytí ve směně', [otevreny.myti[0].stav, otevreny.myti[0].kdo], ['smena', ['Radek']]);
}

// Motohodiny čte robot každý večer (db/029): jeho odečet z večera před dnem odečtu stačí, ruční zápis se nechce
{
  const { chybejiciOdecty, radyOdectu } = await import('../js/logika.js');
  const odecty = (datum, zdroj, boxy = ['box1', 'box2', 'box3', 'box4', 'box5']) => boxy.map((b) => ({ misto_id: b, datum, mth: 100, zdroj }));
  // čtvrtek 10. 12. 2026 je den odečtu (po, čt)
  over('robot četl ve středu večer → ve čtvrtek nic nechybí', chybejiciOdecty(radyOdectu(odecty('2026-12-09', 'robot')), '2026-12-10', [1, 4]), []);
  over('ruční odečet ze středy nestačí (jako dřív)', chybejiciOdecty(radyOdectu(odecty('2026-12-09', null)), '2026-12-10', [1, 4]).length, 5);
  over('robot naposledy v úterý → ve čtvrtek chybí', chybejiciOdecty(radyOdectu(odecty('2026-12-08', 'robot')), '2026-12-10', [1, 4]).length, 5);
  over('robot nepřečetl box 3 → chybí jen box 3', chybejiciOdecty(radyOdectu([...odecty('2026-12-09', 'robot', ['box1', 'box2', 'box4', 'box5']), ...odecty('2026-12-01', null, ['box3'])]), '2026-12-10', [1, 4]), ['box3']);
}

// Výčetka bez 5, 2 a 1 Kč (Michal 1. 12.), starší uložené výčetky s nimi se pořád spočítají celé
{
  const { vypocetVycetky, VYCETKA_NOMINALY } = await import('../js/logika.js');
  over('výčetka nemá 5, 2 ani 1 Kč', VYCETKA_NOMINALY.includes(5) || VYCETKA_NOMINALY.includes(2) || VYCETKA_NOMINALY.includes(1), false);
  over('výčetka: bankovky a mince od 10 Kč', vypocetVycetky({ 1000: '2', 10: '3+2' }).celkem, 2050);
  over('stará výčetka s pětikorunami se spočítá celá', vypocetVycetky({ 100: '1', 5: '4', 1: '' }).celkem, 120);
}

// Hledání v celé appce a servisní kniha po místech (Michal 2. 12.)
{
  const { slovaHledani, skoreHledani, zaznamProMisto } = await import('../js/logika.js');
  const sitko = { nazev: 'Čištění sítka u čerpadla', text: 'Box 3 Michal' };
  over('„sítko box 3“ najde sítko u Boxu 3', skoreHledani(slovaHledani('sítko box 3'), sitko) > 0, true);
  over('„box3“ bez mezery taky', skoreHledani(slovaHledani('box3 sitko'), sitko) > 0, true);
  over('„sítko box 4“ ho nenajde', skoreHledani(slovaHledani('sítko box 4'), sitko), 0);
  over('„vysavač 2“ nenajde „Vysavače 1, 2“ bez názvů míst', skoreHledani(slovaHledani('vysavač 2'), { nazev: 'Praní filtru', text: 'Vysavače 1, 2' }), 0);
  over('…s názvy míst ano', skoreHledani(slovaHledani('vysavač 2'), { nazev: 'Praní filtru', text: 'Vysavač 1 Vysavač 2' }) > 0, true);
  over('shoda v názvu má přednost', skoreHledani(slovaHledani('olej'), { nazev: 'Výměna oleje' }) > skoreHledani(slovaHledani('olej'), { nazev: 'Servis', text: 'olej' }), true);
  over('prázdný dotaz nic nenajde', skoreHledani(slovaHledani('  '), sitko), 0);
  const z = { mista: ['box1', 'box3'] };
  over('kniha: konkrétní box', [zaznamProMisto(z, 'box3'), zaznamProMisto(z, 'box2'), zaznamProMisto(z, 'box'), zaznamProMisto(z, 'vys'), zaznamProMisto(z, 'vse')],
    [true, false, true, false, true]);
  over('kniha: konkrétní vysavač', [zaznamProMisto({ mista: ['vys1', 'vys2'] }, 'vys2'), zaznamProMisto({ mista: ['vys1'] }, 'vys2')], [true, false]);
}

// Denní rutina: tlak pěny a oplachu jako dva řádky (Michal 2. 12.)
{
  const ids = polozkyDne({ polozky: RUTINA, dnes: '2026-12-03', zimniProvoz: false }).filter((p) => p.misto_id === 'box4').map((p) => p.polozka.id);
  over('čtvrtek: Box 4 má tlak pěny i oplachu zvlášť', ['tlak_pena', 'tlak_oplach'].every((id) => ids.includes(id)) && !ids.includes('tlak'), true);
  over('pěna 140, oplach 117–130', [RUTINA.find((r) => r.id === 'tlak_pena').napoveda, RUTINA.find((r) => r.id === 'tlak_oplach').napoveda],
    ['Pěna 140 bar', 'Oplach 117–130 bar']);
  over('středa: tlak se neměří', polozkyDne({ polozky: RUTINA, dnes: '2026-12-02', zimniProvoz: false }).some((p) => p.polozka.id.startsWith('tlak')), false);
}

// Opravy docházky se záznamem změn (Michal 2. 12.)
{
  const { popisZmenyDochazky, smiOpravitUsek, okamzikVPraze } = await import('../js/logika.js');
  const t = (hhmm) => okamzikVPraze('2026-11-30', hhmm);
  over('úprava odchodu', popisZmenyDochazky({ akce: 'upraveno', puvodne: { prichod: t('07:30'), odchod: t('16:00') }, nove: { prichod: t('07:30'), odchod: t('17:30') } }),
    { den: '2026-11-30', text: 'odchod 16:00 → 17:30' });
  over('doplněný odchod', popisZmenyDochazky({ akce: 'upraveno', puvodne: { prichod: t('07:30'), odchod: null }, nove: { prichod: t('07:30'), odchod: t('15:00') } }).text,
    'doplněný odchod 15:00');
  over('příchod i odchod', popisZmenyDochazky({ akce: 'upraveno', puvodne: { prichod: t('08:00'), odchod: t('12:00') }, nove: { prichod: t('07:00'), odchod: t('12:30') } }).text,
    'příchod 8:00 → 7:00, odchod 12:00 → 12:30');
  over('přidaný a smazaný úsek', [popisZmenyDochazky({ akce: 'pridano', nove: { prichod: t('07:30'), odchod: t('12:00') } }).text,
    popisZmenyDochazky({ akce: 'smazano', puvodne: { prichod: t('07:30'), odchod: null } }).text], ['přidaný úsek 7:30 – 12:00', 'smazaný úsek 7:30 – …']);
  const u = { osoba_id: 'a', den: '2026-11-28', vyplaceno: false };
  over('zaměstnanec opraví svůj úsek z týdne', smiOpravitUsek(u, { ja: 'a', dnes: '2026-12-02' }), true);
  over('cizí, starší nebo vyplacený ne', [smiOpravitUsek(u, { ja: 'b', dnes: '2026-12-02' }), smiOpravitUsek(u, { ja: 'a', dnes: '2026-12-08' }),
    smiOpravitUsek({ ...u, vyplaceno: true }, { ja: 'a', dnes: '2026-12-02' })], [false, false, false]);
  over('správce opraví cokoli', smiOpravitUsek({ ...u, vyplaceno: true }, { ja: 'b', spravce: true, dnes: '2027-01-30' }), true);
}

// Hlášky na posyp jen směně podle rozpisu (Michal 2. 12.)
{
  const { naSmene, okamzikVPraze } = await import('../js/logika.js');
  const smeny = [{ osoba_id: 'a', den: '2026-12-02', zacatek: '07:00:00', konec: '15:00:00' }];
  const v = (hhmm, den = '2026-12-02') => new Date(okamzikVPraze(den, hhmm));
  over('na směně', [naSmene(smeny, 'a', v('07:00')), naSmene(smeny, 'a', v('14:59'))], [true, true]);
  over('před a po směně ne', [naSmene(smeny, 'a', v('06:59')), naSmene(smeny, 'a', v('15:00'))], [false, false]);
  over('jiný člověk nebo den ne', [naSmene(smeny, 'b', v('10:00')), naSmene(smeny, 'a', v('10:00', '2026-12-03'))], [false, false]);
}

// Co se nestihlo předchozí den (Michal 2. 12.)
{
  const { nestihnuteZDne } = await import('../js/logika.js');
  const zapisy = [{ polozka_id: 'kose', misto_id: 'mycka' }, { polozka_id: 'snek', misto_id: 'box1' }];
  over('nestihnuté z uloženého seznamu dne', nestihnuteZDne({ denZaznam: { polozky: ['kose|mycka', 'snek|box1', 'snek|box3', 'panel|mycka'] }, zapisy }),
    ['snek|box3', 'panel|mycka']);
  over('bez uloženého seznamu podle výchozích položek', nestihnuteZDne({ zapisy, vychozi: ['kose|mycka', 'olej|box2'] }), ['olej|box2']);
  over('i problém se počítá jako odkliknuté', nestihnuteZDne({ denZaznam: { polozky: ['kose|mycka'] }, zapisy: [{ polozka_id: 'kose', misto_id: 'mycka', vysledek: 'problem' }] }), []);
}

// Kolik dní po sobě se položka rutiny nedělá a kdo je největší hříšník (Michal 11. 12.)
{
  const { dnyRutiny, nedelaneDny, vPraciPoDnech, kdoVynechal, hrisniciPolozek, hrisniciRutiny, nejvetsiHrisnici } = await import('../js/logika.js');
  // Rutina z doby, kdy se data dělala: spáry a pistole ještě jako jedna položka pro celou myčku (po boxech od 13. 12.)
  const RUTINA_T = RUTINA.map((p) => (['spary', 'pistole'].includes(p.id) ? { ...p, pro_kazdy_box: false } : p));
  const seznam = ['kose|mycka', 'spary|mycka', 'tlak_pena|box1', 'olej|box1', 'olej|box2', 'panel|mycka'];
  const z = (den, klic, zapsal) => ({ den, polozka_id: klic.split('|')[0], misto_id: klic.split('|')[1], zapsal });
  const dny = [
    { den: '2026-12-10', polozky: seznam },                                          // čt: spáry, tlak a panel ne
    // st 9. 12.: rutinu nikdo neotevřel (bez záznamu i bez zápisů)
    { den: '2026-12-08', polozky: seznam },                                          // út: spáry, olej Box 2 a panel ne
    { den: '2026-12-07', polozky: ['kose|mycka', 'spary|mycka', 'tlak_pena|box1', 'panel|mycka'] },   // po: vše
  ];
  const zapisy = [
    z('2026-12-10', 'kose|mycka', 'a'), z('2026-12-10', 'olej|box1', 'b'), z('2026-12-10', 'olej|box2', 'b'),
    z('2026-12-08', 'kose|mycka', 'a'), z('2026-12-08', 'olej|box1', 'b'), z('2026-12-08', 'tlak_pena|box1', 'b'),
    z('2026-12-07', 'kose|mycka', 'a'), z('2026-12-07', 'spary|mycka', 'a'), z('2026-12-07', 'tlak_pena|box1', 'b'), z('2026-12-07', 'panel|mycka', 'a'),
    z('2026-12-11', 'spary|mycka', 'a'),   // dnešek se nepočítá
  ];
  const rutina = dnyRutiny({ dnes: '2026-12-11', polozky: RUTINA_T, dny, zapisy, prvni: '2026-12-07' });
  over('dny od včerejška po první den appky', rutina.dny.map((d) => d.den), ['2026-12-10', '2026-12-09', '2026-12-08', '2026-12-07']);
  over('den, kdy rutinu nikdo neotevřel', rutina.dny.map((d) => d.nikdo), [false, true, false, false]);
  over('bez uloženého seznamu výchozí položky (středa bez tlaku)', [rutina.dny[1].seznam.has('spary|mycka'), rutina.dny[1].seznam.has('tlak_pena|box1')], [true, false]);
  const n = nedelaneDny(['kose|mycka', 'spary|mycka', 'tlak_pena|box1', 'olej|box1', 'olej|box2', 'panel|mycka'], rutina);
  over('spáry 3 dny po sobě (i den, kdy nikdo nebyl)', n.get('spary|mycka'), { dni: 3, vcera: true, dny: ['2026-12-10', '2026-12-09', '2026-12-08'], vic: false });
  over('tlak: středa se přeskočí, úterý bylo hotové', n.get('tlak_pena|box1'), { dni: 1, vcera: true, dny: ['2026-12-10'], vic: false });
  over('včera hotové = nic', [n.has('kose|mycka'), n.has('olej|box1'), n.has('olej|box2')], [false, false, false]);
  over('panel 3 dny', n.get('panel|mycka').dni, 3);
  // Kratší okno: dál se nedá podívat → „a víc“
  const kratke = dnyRutiny({ dnes: '2026-12-11', polozky: RUTINA_T, dny, zapisy, prvni: '2026-12-07', nejvic: 2 });
  over('okno 2 dny: spáry 2 a víc', nedelaneDny(['spary|mycka'], kratke).get('spary|mycka'), { dni: 2, vcera: true, dny: ['2026-12-10', '2026-12-09'], vic: true });
  // Kopie v telefonu jen od 9. 12. (bez signálu): dál dozadu se nepočítá
  const kopie = dnyRutiny({ dnes: '2026-12-11', polozky: RUTINA_T, dny: dny.slice(0, 1), zapisy: zapisy.filter((x) => x.den >= '2026-12-09'), prvni: '2026-12-07' });
  over('kratší kopie dat: jen dny, o kterých něco víme', [kopie.dny.map((d) => d.den), kopie.dal], [['2026-12-10'], true]);
  over('bez prvního dne appky nic', dnyRutiny({ dnes: '2026-12-11', polozky: RUTINA_T, dny, zapisy, prvni: null }), { dny: [], dal: false });
  over('první den appky dnes = nic', dnyRutiny({ dnes: '2026-12-11', polozky: RUTINA_T, dny: [], zapisy: [], prvni: '2026-12-11' }).dny, []);

  // Kdo vynechal: stejná část rutiny → docházka (bez správce) → kdo dělal cokoli
  const vPraci = vPraciPoDnech([{ osoba_id: 'c', den: '2026-12-09' }, { osoba_id: 's', den: '2026-12-09' }, { osoba_id: 'c', den: '2026-12-09' }],
    [{ id: 's', role: 'spravce' }, { id: 'c', role: 'zamestnanec' }]);
  over('v práci bez správce', [...vPraci].map(([den, lide]) => [den, [...lide]]), [['2026-12-09', ['c']]]);
  const opts = { sekce: new Map(RUTINA_T.map((p) => [p.id, p.sekce])), vPraci };
  over('úklid vynechal ten, kdo ten den uklízel', kdoVynechal(rutina.dny[0], 'spary|mycka', opts), ['a']);
  over('kdo má položku vypnutou, ji nevynechal', [kdoVynechal(rutina.dny[0], 'spary|mycka', { ...opts, nema: (p, o) => p === 'spary' && o === 'a' }).includes('a'),
    kdoVynechal(rutina.dny[1], 'spary|mycka', { ...opts, nema: (p, o, d) => o === 'c' && d === rutina.dny[1].den })], [false, []]);
  over('tlak vynechal ten, kdo dělal boxy', kdoVynechal(rutina.dny[0], 'tlak_pena|box1', opts), ['b']);
  over('nikdo rutinu neotevřel → kdo byl v práci', kdoVynechal(rutina.dny[1], 'spary|mycka', opts), ['c']);
  over('panel (sám v části) bez docházky → kdo dělal cokoli', kdoVynechal(rutina.dny[0], 'panel|mycka', opts), ['a', 'b']);
  over('bez docházky a bez zápisů nikdo', kdoVynechal(rutina.dny[1], 'spary|mycka', { ...opts, vPraci: null }), []);
  // Správce na myčce odklikl koše: úklid pořád patří tomu, kdo byl v práci
  const sSpravcem = { ...rutina.dny[1], zapisy: [z('2026-12-09', 'kose|mycka', 's')] };
  over('správce se nepočítá, vynechal ten v práci', [kdoVynechal(sSpravcem, 'spary|mycka', { ...opts, bez: new Set(['s']) }),
    kdoVynechal(sSpravcem, 'spary|mycka', opts)], [['c'], ['s']]);
  over('hříšník u spár', hrisniciPolozek(rutina, n, ['spary|mycka'], opts), [{ osoba_id: 'a', pocet: 2 }, { osoba_id: 'c', pocet: 1 }]);
  const tyden = hrisniciRutiny(rutina, { dni: 7, ...opts });
  over('největší hříšník za týden', tyden.map((x) => [x.osoba_id, x.pocet]), [['c', 31], ['a', 4], ['b', 4]]);
  over('jen ti s nejvyšším počtem', [nejvetsiHrisnici(tyden).map((x) => x.osoba_id), nejvetsiHrisnici(tyden.slice(1)).map((x) => x.osoba_id), nejvetsiHrisnici([])],
    [['c'], ['a', 'b'], []]);
  over('za 1 den jen včerejšek', hrisniciRutiny(rutina, { dni: 1, ...opts }).map((x) => [x.osoba_id, x.pocet]), [['a', 2], ['b', 2]]);
  // Počítá se až od zadaného dne (Michal 12. 12.: „počítej to od pondělí“)
  over('od 10. 12. jen čtvrtek', hrisniciRutiny(rutina, { dni: 7, ...opts, od: '2026-12-10' }).map((x) => [x.osoba_id, x.pocet]), [['a', 2], ['b', 2]]);
  over('od zítřka nikdo', hrisniciRutiny(rutina, { dni: 7, ...opts, od: '2026-12-12' }), []);
  over('bez od jako dřív', hrisniciRutiny(rutina, { dni: 7, ...opts, od: null }).map((x) => x.pocet), [31, 4, 4]);
  over('hříšník u spár od 9. 12.', hrisniciPolozek(rutina, n, ['spary|mycka'], { ...opts, od: '2026-12-09' }), [{ osoba_id: 'a', pocet: 1 }, { osoba_id: 'c', pocet: 1 }]);
  over('hříšník u spár od zítřka nikdo', hrisniciPolozek(rutina, n, ['spary|mycka'], { ...opts, od: '2026-12-12' }), []);
  over('počty nedělaných dní se od-em nemění', nedelaneDny(['spary|mycka'], rutina).get('spary|mycka').dni, 3);
}


// Pistole a spáry po boxech vedle sebe (Michal 12. 12.: „K Umýt pistole přidej 5 boxů vedle sebe“, „spáry tady taky“)
{
  const { polozkyDne: pd } = await import('../js/logika.js');
  const dnes = pd({ polozky: RUTINA, dnes: '2026-12-13', zimniProvoz: false });
  over('pistole a spáry po boxech', ['pistole', 'spary'].map((id) => dnes.filter((p) => p.polozka.id === id).map((p) => p.klic)),
    [['pistole|box1', 'pistole|box2', 'pistole|box3', 'pistole|box4', 'pistole|box5'], ['spary|box1', 'spary|box2', 'spary|box3', 'spary|box4', 'spary|box5']]);
  over('v Úklidu pořád za plachtami', dnes.filter((p) => p.polozka.sekce === 'uklid').map((p) => p.polozka.id).filter((x, i, a) => a.indexOf(x) === i),
    ['kose', 'vajgly', 'ulicky', 'oklepavace', 'plachty', 'pistole', 'spary']);
  // Starší dny (jedna položka za celou myčku) platí pro všechny boxy: spáry odkliknuté = hotové na každém boxu,
  // pistole neumyté = neumyté na každém (❗ pokračuje), a „Dnes v rutině nejsou“ je nezmíní.
  const { dnyRutiny: dr, nedelaneDny: nd } = await import('../js/logika.js');
  const seznam = ['pistole|mycka', 'spary|mycka', 'kose|mycka'];
  const r = dr({ dnes: '2026-12-13', polozky: RUTINA, prvni: '2026-12-10',
    dny: [{ den: '2026-12-12', polozky: seznam }, { den: '2026-12-11', polozky: seznam }, { den: '2026-12-10', polozky: seznam }],
    zapisy: [{ den: '2026-12-12', polozka_id: 'spary', misto_id: 'mycka', zapsal: 'm' }, { den: '2026-12-12', polozka_id: 'kose', misto_id: 'mycka', zapsal: 'm' }] });
  over('včerejší spáry za celou myčku = hotové na všech boxech', ['spary|box1', 'spary|box5', 'spary|mycka'].map((k) => r.dny[0].hotove.has(k)), [true, true, false]);
  over('starší seznam po boxech', [r.dny[0].seznam.has('pistole|box3'), r.dny[0].seznam.has('pistole|mycka'), r.dny[0].seznam.has('kose|mycka')], [true, false, true]);
  over('neumyté pistole: ❗ pokračuje po boxech', nd(['pistole|box1', 'spary|box1'], r).get('pistole|box1')?.dni, 3);
  over('spáry včera hotové = nic', nd(['spary|box1'], r).has('spary|box1'), false);
  // Počet v pruhu jako tehdy v rutině (Michal 12. 12.: „koukni, jestli se něco nezdvojuje“ – hlásilo 13 místo 5)
  over('včera se nestihly jen pistole za celou myčku = 1 položka, ne 5', r.dny[0].nestihnute, ['pistole|mycka']);
  over('předevčírem nic = 3 položky', r.dny[1].nestihnute, ['pistole|mycka', 'spary|mycka', 'kose|mycka']);
  const den12 = dr({ dnes: '2026-12-13', polozky: RUTINA, prvni: '2026-12-12',
    dny: [{ den: '2026-12-12', polozky: [...['pistole', 'spary'].flatMap((id) => [1, 2, 3, 4, 5].map((b) => `${id}|box${b}`)), 'kose|mycka'] }],
    zapisy: [{ den: '2026-12-12', polozka_id: 'spary', misto_id: 'mycka', zapsal: 'm' }, { den: '2026-12-12', polozka_id: 'pistole', misto_id: 'box2', zapsal: 'm' }] });
  over('den už po boxech: každý box zvlášť, spáry za celou myčku platí na všech',
    den12.dny[0].nestihnute, ['pistole|box1', 'pistole|box3', 'pistole|box4', 'pistole|box5', 'kose|mycka']);
  const { klicePoBoxech: kpb } = await import('../js/logika.js');
  over('klíč za celou myčku na boxy', [kpb('pistole|mycka', new Set(['pistole'])).length, kpb('olej|box2', new Set(['olej'])), kpb('kose|mycka', new Set(['pistole']))],
    [5, ['olej|box2'], ['kose|mycka']]);
}


// ---------- Zápisník ----------
{
  const ted = new Date('2026-12-03T11:40:00Z');   // čt 3. 12. 12:40 v Praze
  over('vidí autor', vidiZapis({ osoba_id: 'a', viditelnost: 'ja' }, 'a'), true);
  over('soukromé nevidí jiný', vidiZapis({ osoba_id: 'a', viditelnost: 'ja', komu: ['b'] }, 'b'), false);
  over('vybraný vidí', vidiZapis({ osoba_id: 'a', viditelnost: 'vybrani', komu: ['b'] }, 'b'), true);
  over('pro všechny vidí každý', vidiZapis({ osoba_id: 'a', viditelnost: 'vsichni' }, 'c'), true);
  over('připomínka dnes', textPripominky('2026-12-03T13:30:00Z', ted), 'dnes 14:30');
  over('připomínka zítra', textPripominky('2026-12-04T07:00:00Z', ted), 'zítra 8:00');
  over('připomínka v týdnu', textPripominky('2026-12-07T08:00:00Z', ted), 'po 7. 12. 9:00');
  over('připomínka jiný rok', textPripominky('2027-01-10T08:00:00Z', ted), '10. 1. 2027 9:00');
  over('rychlé volby', volbyPripominky(ted).map(([k, , t]) => `${k} ${textPripominky(t, ted)}`),
    ['hodina dnes 13:40', 'odpoledne dnes 15:00', 'rano zítra 8:00', 'pondeli po 7. 12. 8:00']);
  // přednastavený čas 15:00 (Michal 10. 12.: „v šest už tam nikdo nebývá“) – dokud do něj zbývá aspoň půl hodiny
  over('odpoledne ve 14:25 ještě jde', volbyPripominky(new Date('2026-12-03T13:25:00Z')).map(([k]) => k).includes('odpoledne'), true);
  over('odpoledne po půl třetí už ne', volbyPripominky(new Date('2026-12-03T13:31:00Z')).map(([k]) => k).includes('odpoledne'), false);
  over('večer v 18:00 už v nabídce není', volbyPripominky(ted).some(([, popis]) => popis.includes('18:00')), false);
  over('v neděli večer bez odpoledne i bez pondělí', volbyPripominky(new Date('2026-12-06T17:00:00Z')).map(([k]) => k), ['hodina', 'rano']);
  const p = [
    { id: '1', osoba_id: 'a', ukol: true, hotovo: null, pripomenout: null, vytvoreno: '2026-12-03T08:00:00Z' },
    { id: '2', osoba_id: 'a', ukol: true, hotovo: null, pripomenout: '2026-12-03T15:00:00Z', vytvoreno: '2026-12-01T08:00:00Z' },
    { id: '3', osoba_id: 'a', ukol: true, hotovo: null, pripomenout: '2026-12-03T11:00:00Z', vytvoreno: '2026-12-02T08:00:00Z' },
    { id: '4', osoba_id: 'a', ukol: false, hotovo: null, pripomenout: null, vytvoreno: '2026-12-02T09:00:00Z' },
    { id: '5', osoba_id: 'a', ukol: true, hotovo: '2026-12-02T10:00:00Z', pripomenout: null, vytvoreno: '2026-12-01T09:00:00Z' },
    { id: '6', osoba_id: 'a', ukol: true, hotovo: '2026-10-01T10:00:00Z', pripomenout: null, vytvoreno: '2026-09-01T09:00:00Z' },
    { id: '7', osoba_id: 'b', ukol: true, hotovo: null, pripomenout: null, viditelnost: 'vybrani', komu: ['a'], vytvoreno: '2026-12-03T10:00:00Z' },
  ];
  const r = roztridZapisnik(p, ted);
  over('úkoly: nejdřív s připomínkou podle času, pak nejnovější', r.ukoly.map((z) => z.id), ['3', '2', '7', '1']);
  over('poznámky a hotové za 30 dní', [r.poznamky.map((z) => z.id), r.hotove.map((z) => z.id)], [['4'], ['5']]);
  over('appka ukáže zmeškanou připomínku jednou', pripominkyKUkazani(p, 'a', new Set(), ted).map((z) => z.id), ['3']);
  over('ukázaná už ne', pripominkyKUkazani(p, 'a', new Set([klicPripominky(p[2])]), ted).map((z) => z.id), []);
  over('starší než 6 hodin ne', pripominkyKUkazani([{ ...p[2], pripomenout: '2026-12-03T04:00:00Z' }], 'a', new Set(), ted).length, 0);
  over('cizí soukromá ne', pripominkyKUkazani([{ ...p[2], osoba_id: 'b', viditelnost: 'ja' }], 'a', new Set(), ted).length, 0);
  over('na úvod: dnešní připomínky a nový úkol od kolegy', zapisnikNaDnes(p, 'a', ted).map((z) => z.id), ['3', '2', '7']);

  // připomínky při příchodu do práce (Michal 7. 12.): co vidím, není hotové a ještě mi nevyskočilo; od nejstaršího
  const q = [
    { id: 'p1', osoba_id: 'a', ukol: true, hotovo: null, pri_prichodu: true, prichod_videli: [], viditelnost: 'ja', vytvoreno: '2026-12-05T08:00:00Z' },
    { id: 'p2', osoba_id: 'b', ukol: false, hotovo: null, pri_prichodu: true, prichod_videli: ['b'], viditelnost: 'vsichni', vytvoreno: '2026-12-04T08:00:00Z' },
    { id: 'p3', osoba_id: 'b', ukol: true, hotovo: null, pri_prichodu: true, prichod_videli: ['a'], viditelnost: 'vsichni', vytvoreno: '2026-12-03T08:00:00Z' },
    { id: 'p4', osoba_id: 'b', ukol: true, hotovo: '2026-12-06T08:00:00Z', pri_prichodu: true, prichod_videli: [], viditelnost: 'vsichni', vytvoreno: '2026-12-02T08:00:00Z' },
    { id: 'p5', osoba_id: 'b', ukol: true, hotovo: null, pri_prichodu: true, viditelnost: 'ja', vytvoreno: '2026-12-01T08:00:00Z' },
    { id: 'p6', osoba_id: 'c', ukol: true, hotovo: null, pri_prichodu: true, viditelnost: 'vybrani', komu: ['a'], vytvoreno: '2026-12-06T08:00:00Z' },
    { id: 'p7', osoba_id: 'a', ukol: true, hotovo: null, pri_prichodu: false, pripomenout: '2026-12-03T11:00:00Z', viditelnost: 'ja', vytvoreno: '2026-11-01T08:00:00Z' },
  ];
  over('při příchodu: moje i sdílené, bez hotových, už viděných a cizích soukromých', pripominkyPriPrichodu(q, 'a').map((z) => z.id), ['p2', 'p1', 'p6']);
  over('při příchodu: kolega vidí jen svoje nevyskočené', pripominkyPriPrichodu(q, 'b').map((z) => z.id), ['p5', 'p3']);
  over('při příchodu: bez seznamu nic', pripominkyPriPrichodu(null, 'a'), []);

  // připomínky při odchodu z práce (Michal 10. 12.): stejně jako při příchodu, jen s vlastním „vyskočilo“
  const o = q.map((z) => ({ ...z, pri_prichodu: false, pri_odchodu: z.pri_prichodu, odchod_videli: z.prichod_videli, prichod_videli: undefined }));
  over('při odchodu: moje i sdílené, bez hotových, už viděných a cizích soukromých', pripominkyPriOdchodu(o, 'a').map((z) => z.id), ['p2', 'p1', 'p6']);
  over('při odchodu: kolega vidí jen svoje nevyskočené', pripominkyPriOdchodu(o, 'b').map((z) => z.id), ['p5', 'p3']);
  over('při odchodu: bez seznamu nic', pripominkyPriOdchodu(null, 'a'), []);
  over('při odchodu: připomínka při příchodu se při odchodu neukáže', pripominkyPriOdchodu(q, 'a'), []);
  over('při příchodu: připomínka při odchodu se při příchodu neukáže', pripominkyPriPrichodu(o, 'a'), []);
  over('při odchodu: „vyskočilo při příchodu“ nevadí', pripominkyPriOdchodu([{ ...o[0], prichod_videli: ['a'] }], 'a').map((z) => z.id), ['p1']);

  // první řádek je nadpis (Michal 7. 12.)
  over('nadpis a podrobnosti', rozdelZapis('Objednat šampon\nOd Kärcheru,\n2 kanystry'), { nadpis: 'Objednat šampon', podrobnosti: 'Od Kärcheru,\n2 kanystry' });
  over('jen nadpis', rozdelZapis('  Koupit žárovky  '), { nadpis: 'Koupit žárovky', podrobnosti: '' });
  over('prázdný zápis', rozdelZapis(null), { nadpis: '', podrobnosti: '' });
  over('windowsové konce řádků', rozdelZapis('A\r\nB\r\nC'), { nadpis: 'A', podrobnosti: 'B\nC' });
  over('složit zpátky', slozZapis(' Objednat šampon ', '\nOd Kärcheru,\n2 kanystry\n'), 'Objednat šampon\nOd Kärcheru,\n2 kanystry');
  over('bez podrobností jen nadpis', slozZapis('Koupit žárovky', '  '), 'Koupit žárovky');
  over('bez nadpisu: nadpisem je první řádek podrobností', slozZapis('', 'Zavolat Kärcher\nkvůli boxu 3'), 'Zavolat Kärcher\nkvůli boxu 3');
  over('nadpis vždy na jednom řádku', slozZapis('Dva\nřádky', 'x'), 'Dva řádky\nx');
  over('rozdělit a složit = stejný text', slozZapis(...Object.values(rozdelZapis('Porada v 8:00\nProbereme směny.'))), 'Porada v 8:00\nProbereme směny.');
  // text odpovědi AI v chatu (Michal 7. 12.): odstavce, seznamy, tučně, odkazy jen do appky
  over('chat: odstavec s tučným a zalomením', castiChatu('Ahoj **Michale**,\nhotovo.'),
    [{ typ: 'odstavec', radky: [[{ t: 'text', v: 'Ahoj ' }, { t: 'tucne', v: 'Michale' }, { t: 'text', v: ',' }], [{ t: 'text', v: 'hotovo.' }]] }]);
  over('chat: seznam s odkazem do appky, cizí odkaz zůstane textem', castiChatu('Zapsal jsem:\n- olej na [boxu 2](#/servis/kniha)\n- [web](https://zly.cz)\n1. třetí'),
    [{ typ: 'odstavec', radky: [[{ t: 'text', v: 'Zapsal jsem:' }]] },
      { typ: 'seznam', radky: [[{ t: 'text', v: 'olej na ' }, { t: 'odkaz', v: 'boxu 2', kam: '#/servis/kniha' }], [{ t: 'text', v: '[web](https://zly.cz)' }], [{ t: 'text', v: 'třetí' }]] }]);
  over('chat: prázdný řádek dělí odstavce, nadpis bez mřížek', castiChatu('A\n\n## B\n\n\nC').map((b) => b.radky.map((r) => r.map((u) => u.v).join(''))),
    [['A'], ['B'], ['C']]);
  over('chat: nic', castiChatu(null), []);
  over('chat: odkaz javascript: ne', castiChatu('[x](javascript:alert(1))')[0].radky[0], [{ t: 'text', v: '[x](javascript:alert(1))' }]);
}


// ---------- Trend naměřené teploty ----------
over('teplota roste', trendTeploty({ zmena_1h: 0.5, zmena_3h: 2.2 }), { smer: 'roste', sipka: '↗', text: '+0,5 °C za hodinu · +2,2 °C za 3 h' });
over('teplota se drží', trendTeploty({ zmena_1h: -0.1, zmena_3h: -0.4 }), { smer: 'stala', sipka: '→', text: 'drží se (−0,1 °C za hodinu)' });
over('jen za 3 hodiny', trendTeploty({ zmena_1h: null, zmena_3h: -1.5 }), { smer: 'klesa', sipka: '↘', text: '−1,5 °C za 3 h' });
over('bez údajů nic', trendTeploty({ t: 1 }), null);


// ---------- Odklad servisního úkonu a zbývající motohodiny ----------
{
  const dnes = '2026-12-03';
  const plany = [
    { id: 'vf', typ: 'dny', interval_hodnota: 25, mista: ['vys1', 'vys2'] },
    { id: 'olej', typ: 'mth', interval_hodnota: 450, mista: ['box1'] },
  ];
  const odecty = [{ misto_id: 'box1', datum: '2026-11-23', mth: 1300 }, { misto_id: 'box1', datum: '2026-12-03', mth: 1400 }];
  const posledni = [
    { plan_id: 'vf', misto_id: 'vys1', datum: '2026-11-01', odlozeno_dni: 10, odklady: [{ o_dni: 7 }, { o_dni: 3 }] },
    { plan_id: 'vf', misto_id: 'vys2', datum: '2026-11-01' },
    { plan_id: 'olej', misto_id: 'box1', datum: '2026-11-01', mth: 1000, odlozeno_mth: 100, odklady: [{ o_mth: 100 }] },
  ];
  const st = stavyPlanu({ plany, posledni, odecty, dnes });
  const vys1 = st.find((x) => x.misto_id === 'vys1');
  const vys2 = st.find((x) => x.misto_id === 'vys2');
  const box1 = st.find((x) => x.misto_id === 'box1');
  over('odklad o dny posune termín', [vys1.zbyvaDni, vys1.stav, vys2.zbyvaDni, vys2.stav], [3, 'blizi_se', -7, 'po_terminu']);
  over('odklad je vidět', [textOdkladu(vys1), textOdkladu(vys2)], ['odloženo o 10 dní', '']);
  over('odklad o motohodiny: zbývá víc', [box1.zbyvaMth, zbyvaMthText(box1), textOdkladu(box1)], [150, 'zbývá 150 mth', 'odloženo o 100 mth']);
  over('po termínu v motohodinách', zbyvaMthText({ plan: { typ: 'mth' }, zbyvaMth: -80 }), '80 mth po termínu');
  over('plán na dny motohodiny nemá', zbyvaMthText(vys1), '');
  over('odklad o den', textOdkladu({ odlozeno: { dni: 1 } }), 'odloženo o 1 den');
}


// ---------- Předstih servisu v K řešení (dny i motohodiny dopředu) ----------
{
  over('výchozí předstih', prahyServisu({}), { bliziSeDni: 7, bliziSeMth: null });
  over('nastavený předstih', prahyServisu({ blizi_se_dni: '14', blizi_se_mth: 50 }), { bliziSeDni: 14, bliziSeMth: 50 });
  over('nesmysl = výchozí, motohodiny podle dní', prahyServisu({ blizi_se_dni: 'x', blizi_se_mth: '' }), { bliziSeDni: 7, bliziSeMth: null });
  const plany = [{ id: 'olej', typ: 'mth', interval_hodnota: 450, mista: ['box1', 'box2'] }];
  const odecty = [{ misto_id: 'box1', datum: '2026-11-23', mth: 1300 }, { misto_id: 'box1', datum: '2026-12-03', mth: 1400 },
    { misto_id: 'box2', datum: '2026-11-23', mth: 1300 }, { misto_id: 'box2', datum: '2026-12-03', mth: 1400 }];
  const posledni = [{ plan_id: 'olej', misto_id: 'box1', datum: '2026-11-01', mth: 1000 }, { plan_id: 'olej', misto_id: 'box2', datum: '2026-11-01', mth: 900 }];
  const st = (p) => stavyPlanu({ plany, posledni, odecty, dnes: '2026-12-03', ...p }).map((s) => [s.misto_id, s.zbyvaMth, s.stav]);
  over('podle motohodin: 50 zbývá → blíží se (práh 60)', st({ bliziSeDni: 1, bliziSeMth: 60 }), [['box1', 50, 'blizi_se'], ['box2', -50, 'po_terminu']]);
  over('podle motohodin: práh 30 → ještě v pořádku', st({ bliziSeDni: 30, bliziSeMth: 30 })[0], ['box1', 50, 'ok']);
  over('bez prahu motohodin podle dní (odhad z tempa)', st({ bliziSeDni: 7 })[0], ['box1', 50, 'blizi_se']);
}

// Výplata pro každého a zálohy s datem; docházka všech po dnech (Michal 5. 12.)
{
  const {
    souhrnVyplat, okamzikVPraze, pridejMesice, zacatekMinulehoMesice, smiUpravitZalohu, kontrolaZalohy, dochazkaPoDnech, souctyLidi,
  } = await import('../js/logika.js');
  over('měsíce dopředu a dozadu', [pridejMesice('2026-12-05', -1), pridejMesice('2026-01-31', -1), pridejMesice('2026-12-01', 1), pridejMesice('2026-03-15', -14)],
    ['2026-11-01', '2025-12-01', '2027-01-01', '2025-01-01']);
  over('svou docházku vidí každý od začátku minulého měsíce', [zacatekMinulehoMesice('2026-12-05'), zacatekMinulehoMesice('2027-01-01')], ['2026-11-01', '2026-12-01']);

  const usek = (den, od, do_, navic = {}) => ({ id: `${den}-${od}`, osoba_id: 'a', den, prichod: okamzikVPraze(den, od), odchod: do_ ? okamzikVPraze(den, do_) : null,
    vyplaceno: false, zaloha_kc: null, ...navic });
  const useky = [usek('2026-11-27', '08:00', '16:00', { vyplaceno: true }), usek('2026-11-28', '08:00', '12:30'), usek('2026-12-01', '07:00', '15:00')];
  const zalohy = [
    { id: 'z1', osoba_id: 'a', den: '2026-11-29', castka: 1000, vyplaceno: false, zapsal: 'a', zapsano: '2026-11-29T10:00:00Z' },
    { id: 'z2', osoba_id: 'a', den: '2026-11-20', castka: '500.00', vyplaceno: true, zapsal: 's', zapsano: '2026-11-20T10:00:00Z' },
  ];
  const mesice = souhrnVyplat(useky, { sazba: 200, obdobi: 'mesic', zalohy, dnes: '2026-12-05', ted: new Date('2026-12-05T12:00:00Z') });
  const listopad = mesice.find((t) => t.klic === '2026-11');
  over('měsíc: hodiny, mzda, zálohy a k výplatě', [listopad.minut, listopad.castka, listopad.zalohy, listopad.kProplaceni, listopad.zalohySeznam.map((z) => z.id)],
    [750, 2500, 1500, 1000, ['z2', 'z1']]);
  over('období není vyplacené, dokud je v něm něco nevyplaceného', [listopad.vyplaceno, mesice.map((t) => t.klic)], [false, ['2026-12', '2026-11']]);
  const vyplaceny = souhrnVyplat([useky[0]], { sazba: 200, obdobi: 'mesic', zalohy: [zalohy[1]], dnes: '2026-12-05' })[0];
  over('vyplacené období (úseky i zálohy)', [vyplaceny.vyplaceno, vyplaceny.kProplaceni], [true, 1100]);
  const tydny = souhrnVyplat(useky, { sazba: 200, obdobi: 'tyden', tydenKonci: 5, zalohy, dnes: '2026-12-05', vcetne: ['2026-12-05'] });
  over('týdny končí pátkem, záloha patří do týdne podle data', tydny.map((t) => [t.od, t.do, t.minut, t.zalohy, t.prazdne]),
    [['2026-12-05', '2026-12-11', 0, 0, true], ['2026-11-28', '2026-12-04', 750, 1000, false], ['2026-11-21', '2026-11-27', 480, 0, false],
      ['2026-11-14', '2026-11-20', 0, 500, false]]);
  over('prázdné období se neukáže jako vyplacené', [tydny[0].vyplaceno, tydny[0].kProplaceni, tydny[3].kProplaceni], [false, 0, -500]);
  const stara = souhrnVyplat([usek('2026-11-28', '08:00', '12:00', { zaloha_kc: '700' })], { sazba: 100, obdobi: 'mesic', dnes: '2026-12-05' })[0];
  over('starší záloha zapsaná u úseku se počítá taky', [stara.zalohy, stara.kProplaceni, stara.zalohySeznam[0].zUseku], [700, -300, true]);
  over('bez sazby jen hodiny', souhrnVyplat(useky, { obdobi: 'mesic', zalohy, dnes: '2026-12-05' }).map((t) => [t.castka, t.kProplaceni]), [[null, null], [null, null]]);

  const ted = new Date('2026-12-05T12:00:00Z');
  const z = { osoba_id: 'a', zapsal: 'a', vyplaceno: false, zapsano: '2026-12-05T08:00:00Z' };
  over('svou zálohu opraví do 24 hodin', smiUpravitZalohu(z, { ja: 'a', ted }), true);
  over('po 24 hodinách, vyplacenou, cizí nebo od Michala ne', [
    smiUpravitZalohu({ ...z, zapsano: '2026-12-04T11:00:00Z' }, { ja: 'a', ted }), smiUpravitZalohu({ ...z, vyplaceno: true }, { ja: 'a', ted }),
    smiUpravitZalohu(z, { ja: 'b', ted }), smiUpravitZalohu({ ...z, zapsal: 's' }, { ja: 'a', ted })], [false, false, false, false]);
  over('správce opraví cokoli, starší zálohu u úseku nikdo', [smiUpravitZalohu({ ...z, vyplaceno: true, zapsano: '2020-01-01T00:00:00Z' }, { ja: 's', spravce: true, ted }),
    smiUpravitZalohu({ ...z, zUseku: true }, { ja: 's', spravce: true, ted })], [true, false]);
  const k = (v, spravce = false) => kontrolaZalohy(v, { spravce, dnes: '2026-12-05' });
  over('kontrola zálohy', [k({ den: '2026-12-05', castka: 2000 }), k({ den: '2026-11-28', castka: 1 }), k({ den: '2026-11-27', castka: 2000 }),
    k({ den: '2026-11-27', castka: 2000 }, true), k({ den: '2026-12-06', castka: 2000 }, true), k({ den: '2026-12-05', castka: 0 }), k({ den: '', castka: 5 }),
    k({ den: '2026-12-05', castka: 2_000_000 }, true)],
  [null, null, 'Zálohu zapíšeš nejvýš 7 dní zpátky. Starší zapíše Michal.', null, 'Datum zálohy nemůže být v budoucnosti.', 'Napiš, kolik byla záloha.',
    'Vyplň datum zálohy.', 'Tolik to nebude – zkontroluj částku.']);

  const vsichni = [usek('2026-12-04', '07:00', '11:00'), usek('2026-12-04', '12:00', '15:30'), { ...usek('2026-12-04', '15:00', '20:00'), id: 'b1', osoba_id: 'b' },
    { ...usek('2026-12-03', '08:00', null), id: 'b2', osoba_id: 'b' }, { ...usek('2026-12-05', '11:00', null), id: 'b3', osoba_id: 'b' }];
  const dny = dochazkaPoDnech(vsichni, { dnes: '2026-12-05', ted: new Date(okamzikVPraze('2026-12-05', '13:00')) });
  over('docházka po dnech: nejnovější den první, lidé podle příchodu', dny.map((d) => [d.den, d.minut, d.lide.map((r) => [r.osoba_id, r.minut, r.chybiOdchod, r.beziId])]),
    [['2026-12-05', 120, [['b', 120, false, 'b3']]], ['2026-12-04', 750, [['a', 450, false, null], ['b', 300, false, null]]],
      ['2026-12-03', 0, [['b', 0, true, null]]]]);
  over('součty po lidech', souctyLidi(dny).map((r) => [r.osoba_id, r.dni, r.minut, r.chybiOdchod]), [['b', 3, 420, 1], ['a', 1, 450, 0]]);
}

// ---------- Odstávky s časem: za jak dlouho vypnout, na jak dlouho (Michal 5. 12.) ----------
{
  const { casyOdstavky, chybaOdstavky, prekryvOdstavky, odstavkaBezi, odstavkaNaplanovana, doKdyOdstavky, kdyOdstavky, delkaOdstavky,
    shrnutiOdstavky, okamzikVPraze } = await import('../js/logika.js');
  const P = (den, cas) => okamzikVPraze(den, cas);
  const ted = new Date(P('2026-12-05', '16:30'));
  const c = (x) => casyOdstavky({ ...x, ted });
  over('hned, do odvolání', c({}), { zacatek: P('2026-12-05', '16:30'), konec: null });
  over('za 30 min na 2 h', c({ kdy: 30, delka: 120 }), { zacatek: P('2026-12-05', '17:00'), konec: P('2026-12-05', '19:00') });
  over('zítra v 8:00 na 4 h', c({ kdy: { den: '2026-12-06', cas: '08:00' }, delka: 240 }), { zacatek: P('2026-12-06', '08:00'), konec: P('2026-12-06', '12:00') });
  over('hned do zadaného data a času', c({ delka: { den: '2026-12-08', cas: '12:00' } }), { zacatek: P('2026-12-05', '16:30'), konec: P('2026-12-08', '12:00') });
  over('běžící: na jak dlouho se počítá od teď', casyOdstavky({ kdy: { den: '2026-12-05', cas: '10:00' }, delka: 60, ted }).konec, P('2026-12-05', '17:30'));
  over('běžící se začátkem z databáze', casyOdstavky({ kdy: '2026-12-05T09:00:00+00:00', delka: 30, ted }), { zacatek: P('2026-12-05', '10:00'), konec: P('2026-12-05', '17:00') });
  over('přes změnu času (zimní → letní)', casyOdstavky({ kdy: 0, delka: 240, ted: new Date(P('2027-03-28', '00:30')) }).konec, P('2027-03-28', '05:30'));

  const ch = (x, o) => chybaOdstavky(c(x), { ted, ...o });
  over('kontrola času', [ch({}), ch({ kdy: 30, delka: 60 }), ch({ kdy: { den: '2026-12-05', cas: '10:00' } }),
    ch({ kdy: { den: '2026-12-05', cas: '10:00' }, delka: 60 }, { zacatekMenen: false }), ch({ delka: { den: '2026-12-05', cas: '12:00' } }),
    ch({ delka: { den: '2027-01-30', cas: '12:00' } }), ch({ kdy: { den: '2026-12-20', cas: '12:00' } }), chybaOdstavky({ zacatek: null }, { ted })],
  [null, null, 'Tenhle čas už byl. Vyber „Hned“ nebo pozdější čas.', null, 'Konec musí být po vypnutí.',
    'Nejvýš na 30 dní. Na déle vyber „Do odvolání“.', 'Vypnutí jde naplánovat nejvýš 7 dní dopředu.', 'Vyber, kdy se má vypnout.']);

  const o = (id, zarizeni, z, k = null) => ({ id, zarizeni, zacatek: P('2026-12-05', z), konec: k ? P('2026-12-05', k) : null });
  const seznam = [o('a', 'box2', '10:00'), o('b', 'box4', '18:00', '20:00'), o('c', 'box4', '12:00', '13:00'), o('d', 'box1', '17:00', '17:00')];
  over('stav odstávek v 16:30', seznam.map((x) => [odstavkaBezi(x, ted), odstavkaNaplanovana(x, ted)]),
    [[true, false], [false, true], [false, false], [false, false]]);
  const pr = (x) => prekryvOdstavky(seznam, x)?.id || null;
  over('překryv', [pr({ zarizeni: 'box2', ...c({ kdy: 600 }) }), pr({ zarizeni: 'box4', ...c({ delka: 60 }) }), pr({ zarizeni: 'box4', ...c({ delka: 120 }) }),
    pr({ zarizeni: 'box4', ...c({}) }), pr({ id: 'b', zarizeni: 'box4', zacatek: P('2026-12-05', '18:30'), konec: P('2026-12-05', '21:00') }),
    pr({ zarizeni: 'box1', ...c({ delka: 60 }) })],
  [ 'a', null, 'b', 'b', null, null]);

  over('kdy a do kdy', [kdyOdstavky(P('2026-12-05', '18:00'), ted), kdyOdstavky(P('2026-12-06', '08:00'), ted), kdyOdstavky(P('2026-12-08', '08:05'), ted),
    doKdyOdstavky(P('2026-12-05', '18:00'), ted), doKdyOdstavky(P('2026-12-06', '08:00'), ted), doKdyOdstavky(null, ted)],
  ['dnes 18:00', 'zítra 8:00', '8. 12. 8:05', 'do 18:00', 'do zítra 8:00', 'do odvolání']);
  over('délka', [delkaOdstavky(30 * 60e3), delkaOdstavky(120 * 60e3), delkaOdstavky(90 * 60e3), delkaOdstavky(3 * 86400e3)], ['30 min', '2 h', '1 h 30 min', '3 dny']);
  const sh = (x) => shrnutiOdstavky(c(x), ted);
  over('shrnutí v okně', [sh({ delka: 120 }), sh({ kdy: 30, delka: 90 }), sh({ kdy: { den: '2026-12-06', cas: '08:00' } }),
    shrnutiOdstavky({ zacatek: P('2026-12-05', '10:00'), konec: P('2026-12-05', '18:30') }, ted),
    shrnutiOdstavky({ zacatek: P('2026-12-05', '16:30'), konec: P('2026-12-05', '17:30') }, ted, { bezi: true })],
  ['Mimo provoz hned, na 2 h (do 18:30). Pak se to samo zapne.', 'Mimo provoz dnes od 17:00 (za 30 min), na 1 h 30 min (do 18:30). Pak se to samo zapne.',
    'Mimo provoz zítra od 8:00 (za 15 h 30 min), do odvolání – zapneš ručně.', 'Mimo provoz ještě 2 h (do 18:30). Pak se to samo zapne.',
    'Mimo provoz ještě 1 h (do 17:30). Pak se to samo zapne.']);
}

// ---------- Posyp dvakrát denně (Michal 6. 12.): −2 °C a méně a do 2 hodin se neoteplí nad nulu ----------
{
  const T = new Date('2026-12-06T07:10:00Z');   // 8:10 v Praze
  const hod = (pole) => pole.map(([h, t]) => ({ cas: `2026-12-06T${String(h).padStart(2, '0')}:00:00Z`, t }));
  const nam = (t) => ({ stanice: 'Kralupy nad Vltavou', cas: '2026-12-06T06:50:00Z', t, zmena_1h: 0 });
  let pr = pravidloPosypu({ namereno: nam(-2.7), hodiny: hod([[7, -2], [8, -3], [9, -3], [10, -2]]) }, { ted: T });
  over('příklad z obrázku (−2,7 °C, drží se, předpověď −2/−3): sypat', [pr.treba, pr.zdroj, pr.max, pr.otepli], [true, 'namereno', -2, false]);
  over('popis pravidla', popisPravidlaPosypu(pr), 'Mrzne (naměřeno −2,7 °C, do 2 hodin se neoteplí).');
  pr = pravidloPosypu({ namereno: nam(-2.0), hodiny: hod([[7, -1], [8, -1]]) }, { ted: T });
  over('přesně −2,0 °C se počítá', pr.treba, true);
  pr = pravidloPosypu({ namereno: nam(-1.9), hodiny: hod([[7, -3], [8, -4]]) }, { ted: T });
  over('−1,9 °C naměřeno: ještě ne (i když předpověď je chladnější)', pr.treba, false);
  pr = pravidloPosypu({ namereno: nam(-4), hodiny: hod([[7, -3], [8, -1], [9, 1.5], [10, 3]]) }, { ted: T });
  over('do 2 hodin se oteplí nad nulu: nesypat', [pr.treba, pr.otepli, pr.max], [false, true, 1.5]);
  pr = pravidloPosypu({ namereno: nam(-4), hodiny: hod([[7, -3], [8, -2], [9, -1], [10, 4]]) }, { ted: T });
  over('oteplení až za víc než 2 hodiny nevadí', pr.treba, true);
  pr = pravidloPosypu({ namereno: null, hodiny: hod([[7, -2.5], [8, -3]]) }, { ted: T });
  over('bez měření rozhodne předpověď na teď', [pr.treba, pr.zdroj], [true, 'predpoved']);
  over('popis podle předpovědi', popisPravidlaPosypu(pr), 'Mrzne (−2,5 °C podle předpovědi, do 2 hodin se neoteplí).');
  pr = pravidloPosypu(null, { kamery: { teplota: -2.4, snezi: false }, ted: T });
  over('bez počasí ČHMÚ jako poslední záloha teplota z kamer', [pr.treba, pr.zdroj, pr.max], [true, 'kamery', null]);
  over('bez dat nic', pravidloPosypu(null, { ted: T }), null);
  over('mírný mráz (−1 °C) posyp kvůli mrazu nechce', posypPotreba({ pravidlo: pravidloPosypu({ namereno: nam(-1), hodiny: [] }, { ted: T }) }), null);
  over('sníh chce posyp i bez mrazu', posypPotreba({ kamery: { snezi: true, snih: 0.5, teplota: 1 } })?.duvod, 'snezi');
  over('mráz podle pravidla', posypPotreba({ pravidlo: { treba: true, teplota: -3 } })?.duvod, 'mrzne');

  // výzvy: po příchodu založí appka toho, kdo je v práci; před odchodem má přednost
  const ano = { treba: true, teplota: -3 };
  const prichod = '2026-12-06T07:00:00Z';
  over('po příchodu: výzvu založit', vyzvaPosypu({ dnes: { sloty: {}, ja_v_praci: true, prvni_prichod: prichod }, pravidlo: ano, ted: T }), { slot: 'prichod', vyzva: null, zalozit: true });
  over('kdo není v práci, výzvu nezakládá', vyzvaPosypu({ dnes: { sloty: {}, ja_v_praci: false, prvni_prichod: prichod }, pravidlo: ano, ted: T }), null);
  over('bez mrazu nic', vyzvaPosypu({ dnes: { sloty: {}, ja_v_praci: true, prvni_prichod: prichod }, pravidlo: { treba: false }, ted: T }), null);
  over(`po příchodu jen do ${POSYP_PRICHOD_H} hodin od prvního příchodu`,
    vyzvaPosypu({ dnes: { sloty: {}, ja_v_praci: true, prvni_prichod: '2026-12-06T03:00:00Z' }, pravidlo: ano, ted: T }), null);
  const ceka = { stav: 'ceka', odlozeno_do: null };
  over('čekající výzva se ukáže i bez pravidla (počasí se nenačetlo)', vyzvaPosypu({ dnes: { sloty: { prichod: ceka } }, ted: T })?.slot, 'prichod');
  over('před odchodem má přednost', vyzvaPosypu({ dnes: { sloty: { prichod: ceka, odchod: ceka } }, ted: T })?.slot, 'odchod');
  over('vyřízená výzva už nic', vyzvaPosypu({ dnes: { sloty: { prichod: { stav: 'posypano' } }, ja_v_praci: true, prvni_prichod: prichod }, pravidlo: ano, ted: T }), null);
  over('odloženo do budoucna', odlozenoDo({ odlozeno_do: '2026-12-06T07:40:00Z' }, T)?.toISOString(), '2026-12-06T07:40:00.000Z');
  over('odklad vypršel', odlozenoDo({ odlozeno_do: '2026-12-06T07:00:00Z' }, T), null);
}

// ---------- Interval kontroly panelu (7. 12.) ----------
{
  over('interval kontroly slovy', [15, 30, 120, 7, '60'].map(textIntervalu),
    ['každých 15 minut', 'každou půlhodinu', 'každé 2 hodiny', 'každou půlhodinu', 'každou hodinu']);
  over('intervaly kontroly dělí den beze zbytku (mřížka od 0:07 sedí každý den)', INTERVALY_KONTROLY.every((n) => 1440 % n === 0), true);
  const hm = (d) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Prague', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
  over('další kontrola: 30 min, 11:38 → 12:07', hm(dalsiKontrola(30, new Date('2026-12-07T10:38:20Z'))), '12:07');
  over('další kontrola: přesně v okénku → teď', hm(dalsiKontrola(30, new Date('2026-12-07T11:07:00Z'))), '12:07');
  over('další kontrola: 15 min, 12:08 → 12:22', hm(dalsiKontrola(15, new Date('2026-12-07T11:08:00Z'))), '12:22');
  over('další kontrola: přes půlnoc', hm(dalsiKontrola(120, new Date('2026-12-07T22:30:00Z'))), '00:07');
  over('další kontrola: letní čas', hm(dalsiKontrola(60, new Date('2026-07-07T09:59:00Z'))), '12:07');
  over('další kontrola: 5 min (hlídač), 12:08 → 12:12', hm(dalsiKontrola(5, new Date('2026-12-07T11:08:30Z'))), '12:12');
  over('interval 5 minut slovy', textIntervalu(5), 'každých 5 minut');
  // data modemu za měsíc (Michal 15. 12.)
  over('data modemu: bez měření 3 MB na kontrolu', dataKontrol(120, [null, undefined]), { naJedno: 3, zmereno: false, zaMesic: 1080 });
  over('data modemu: podle skutečného průměru', dataKontrol(60, [{ bajtu: 10_000_000, spojeni: 5 }, null]), { naJedno: 2, zmereno: true, zaMesic: 1440 });
  over('data modemu: dvě spojení na průměr nestačí', dataKontrol(30, [{ bajtu: 90_000_000, spojeni: 2 }]).zmereno, false);
}

// ---------- Úprava návodů ----------
{
  const { idNavodu, konceptNavodu, navodZKonceptu, fotkyKeSmazani, idFotekNavodu } = await import('../js/logika.js');
  let n = 0;
  const nahoda = () => ['aaaa', 'aaaa', 'bbbb'][n++] || 'zzzz';
  over('id návodu z názvu bez diakritiky, obsazené přeskočí', idNavodu('Výměna těsnění – box 3!', ['vymena_tesneni_box_3_aaaa'], nahoda), 'vymena_tesneni_box_3_bbbb');
  over('id návodu z prázdného názvu', idNavodu('  ', [], () => 'x1y2'), 'navod_x1y2');
  const ulozeny = {
    id: 'kloub', nazev: 'Oprava kloubu', kategorie: 'pistole', aktivni: true, poradi: 1,
    obsah: { uvod: 'Kape kloub.', naradi: ['klíč 22', 'kleště'], varovani: ['Vypni box'], dil_skladem: 'dil1', fotka: 'k2',
      kroky: [{ text: 'Odpoj hadici.', fotky: [{ id: 'k1', popis: 'Kloub', w: 965, h: 542 }] }, { text: 'Vyměň těsnění.', varovani: true, fotky: [{ id: 'k2', popis: null, w: 10, h: 20 }] }],
      odkazy: [{ text: 'Výrobce', url: 'https://example.com/x' }] },
  };
  const k = konceptNavodu(ulozeny);
  over('koncept z návodu', [k.nazev, k.naradi, k.varovani, k.kroky.length, k.kroky[1].varovani, k.fotka, k.aktivni], ['Oprava kloubu', 'klíč 22\nkleště', 'Vypni box', 2, true, 'k2', true]);
  const serad = (x) => (Array.isArray(x) ? x.map(serad) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((q) => [q, serad(x[q])])) : x);
  over('beze změny zpátky stejný obsah', serad(navodZKonceptu(k, ulozeny).navod.obsah), serad(ulozeny.obsah));
  over('nový prázdný koncept', konceptNavodu(), { nazev: '', kategorie: 'ostatni', uvod: '', naradi: '', dily: '', varovani: '', kroky: [], odkazy: [], fotka: null, aktivni: true });
  // úpravy: smazat druhý krok, přidat prázdný krok a krok s fotkou, nářadí s prázdnými řádky, odkaz bez textu
  k.kroky.splice(1, 1);
  k.kroky.push({ text: '  ', fotky: [] }, { text: '', varovani: false, fotky: [{ id: 'nova1', popis: ' Nové ', w: 1280, h: 720, data: 'AAAA' }] });
  k.naradi = 'klíč 22\n\n  šroubovák  \n';
  k.odkazy = [{ text: '', url: 'https://www.ehrle.de/navod.pdf' }, { text: 'Prázdný', url: '' }];
  const v = navodZKonceptu(k, ulozeny).navod;
  over('prázdný krok pryč, fotka bez dat a s popisem', v.obsah.kroky, [{ text: 'Odpoj hadici.', fotky: [{ id: 'k1', popis: 'Kloub', w: 965, h: 542 }] },
    { text: '', fotky: [{ id: 'nova1', popis: 'Nové', w: 1280, h: 720 }] }]);
  over('seznam po řádcích', v.obsah.naradi, ['klíč 22', 'šroubovák']);
  over('odkaz bez textu dostane doménu, prázdný pryč', v.obsah.odkazy, [{ text: 'www.ehrle.de', url: 'https://www.ehrle.de/navod.pdf' }]);
  over('titulní fotka smazaná → první', v.obsah.fotka, 'k1');
  over('díl na skladě zůstane', v.obsah.dil_skladem, 'dil1');
  over('fotky ke smazání: jen nepoužívané', fotkyKeSmazani(ulozeny, { obsah: v.obsah }, [{ id: 'jiny', obsah: { kroky: [{ fotky: [{ id: 'k1' }] }] } }]), ['k2']);
  over('smazaný návod: fotky jiných zůstanou', fotkyKeSmazani(ulozeny, null, [{ id: 'jiny', obsah: { kroky: [{ fotky: [{ id: 'k2' }] }] } }]), ['k1']);
  over('id fotek i ze srovnání', idFotekNavodu({ obsah: { srovnani: [{ foto: { id: 's1' } }], kroky: [{ fotky: [{ id: 'p1' }] }] } }), ['s1', 'p1']);
  over('bez názvu chyba', navodZKonceptu({ ...konceptNavodu(), uvod: 'x' }).chyba, 'Napiš název návodu.');
  over('bez obsahu chyba', navodZKonceptu({ ...konceptNavodu(), nazev: 'X' }).chyba, 'Napiš aspoň úvod nebo jeden krok.');
  over('špatný odkaz chyba', navodZKonceptu({ ...konceptNavodu(), nazev: 'X', uvod: 'y', odkazy: [{ text: 'a', url: 'javascript:alert(1)' }] }).chyba,
    'Odkaz „javascript:alert(1)“ musí začínat http:// nebo https://.');
  const kalk = { id: 'rim', nazev: 'RIM', kategorie: 'pena', obsah: { kalkulacka: 'rim', uvod: 'Ředění' } };
  over('kalkulačka zůstane i bez kroků', navodZKonceptu({ ...konceptNavodu(kalk), uvod: '' }, kalk).navod.obsah, { kalkulacka: 'rim' });
  over('skrytý návod', navodZKonceptu({ ...konceptNavodu(ulozeny), aktivni: false }, ulozeny).navod.aktivni, false);
}

// ---------- Odložit ----------
{
  const { MOZNOSTI_ODKLADU, dobaOdkladu, pridejOdklad, platnyOdklad, splatneOdklady, uklidOdklady } = await import('../js/logika.js');
  over('možnosti odkladu slovy', MOZNOSTI_ODKLADU.map(dobaOdkladu), ['15 min', '30 min', '1 h', '2 h', '4 h']);
  const t = Date.UTC(2026, 11, 7, 18, 0);
  let m = pridejOdklad({ 'stary': t - 25 * 3600e3, 'vcera': t - 3600e3 }, 'posyp:2026-12-07', 30, t);
  over('odklad o 30 min, starší než den pryč', m, { vcera: t - 3600e3, 'posyp:2026-12-07': t + 30 * 60e3 });
  over('platný odklad', [platnyOdklad(m, 'posyp:2026-12-07', t), platnyOdklad(m, 'posyp:2026-12-07', t + 31 * 60e3), platnyOdklad(m, 'nic', t)], [t + 30 * 60e3, null, null]);
  m = { 'zapisnik:a': t - 60e3, 'zapisnik:b': t - 120e3, 'prichod:c': t - 30e3, 'zapisnik:budouci': t + 60e3, 'zapisnik:stary': t - 7 * 3600e3 };
  over('splatné odklady: nejstarší první, budoucí a staré ne', splatneOdklady(m, 'zapisnik:', t), ['zapisnik:b', 'zapisnik:a']);
  over('splatné s jinou předponou', splatneOdklady(m, 'prichod:', t), ['prichod:c']);
  over('nesmyslný odklad = 30 min, nejvýš den', [pridejOdklad({}, 'x', 'abc', t).x - t, pridejOdklad({}, 'x', 99999, t).x - t], [30 * 60e3, 24 * 3600e3]);
  over('úklid', uklidOdklady({ a: t - 2 * 86400e3, b: t }, t), { b: t });
}

// ---------- Sklad chemie, vodoměr, vyúčtování energií (Michal 12. 12.) ----------
{
  const { prehledChemie, textZasoby, radaVodomeru, stavMeridlaKDatu, kontrolaVodomeru, neobvyklyVodomer, konecMesice, nazevMesice, mthZaObdobi, rozborVyuctovani } = await import('../js/logika.js');
  const pena = { id: 'p', skladem: 46, min_zasoba: 7, jednotka: 'ks' };
  const pohyby = [
    { dil_id: 'p', zmena: 4, stav_po: 4, druh: 'inventura', zapsano: '2026-07-01T10:00:00Z' },
    { dil_id: 'p', zmena: 48, stav_po: 52, druh: 'prijem', zapsano: '2026-07-02T10:00:00Z' },
    { dil_id: 'p', zmena: -1, stav_po: 51, druh: 'vydej', zapsano: '2026-07-03T10:00:00Z' },
    { dil_id: 'p', zmena: -5, stav_po: 46, druh: 'inventura', zapsano: '2026-07-20T10:00:00Z' },
    { dil_id: 'jina', zmena: -10, stav_po: 0, druh: 'vydej', zapsano: '2026-07-05T10:00:00Z' },
  ];
  let p = prehledChemie(pena, pohyby, '2026-07-31');
  over('chemie: spotřeba z výdejů i rozdílu inventury, příjem ne', [p.spotrebaDen, p.dniZbyva, p.posledniInventura, p.spocitat, p.zasoba], [0.2, 230, '2026-07-20', false, 'ok']);
  p = prehledChemie(pena, pohyby, '2026-12-12');
  over('chemie: bez pohybu 60 dní spotřebu neznáme, chce spočítat', [p.spotrebaDen, p.dniZbyva, p.spocitat], [null, null, true]);
  p = prehledChemie(pena, pohyby.slice(0, 2), '2026-07-04');
  over('chemie: pár dní od začátku spotřebu neukáže', [p.spotrebaDen, p.spocitat], [null, false]);
  p = prehledChemie({ id: 'x', skladem: 0, min_zasoba: 2 }, [], '2026-12-12');
  over('chemie bez pohybů', [p.spotrebaDen, p.posledniInventura, p.spocitat, p.zasoba], [null, null, true, 'doslo']);
  p = prehledChemie({ id: 'p', skladem: 20, min_zasoba: 4 }, [
    { dil_id: 'p', zmena: 30, stav_po: 30, druh: 'inventura', zapsano: '2026-09-01T08:00:00Z' },
    { dil_id: 'p', zmena: -1, stav_po: 29, druh: 'vydej', zapsano: '2026-10-20T08:00:00Z' },
    { dil_id: 'p', zmena: 10, stav_po: 39, druh: 'prijem', zapsano: '2026-11-01T08:00:00Z' },
    { dil_id: 'p', zmena: -19, stav_po: 20, druh: 'inventura', zapsano: '2026-12-01T08:00:00Z' },
  ], '2026-12-12');
  over('chemie: stav před 60 dny + příjmy − stav teď', [Math.round(p.spotrebaDen * 1000) / 1000, p.dniZbyva], [0.333, 60]);
  p = prehledChemie({ id: 'p', skladem: 3 }, [{ dil_id: 'p', zmena: 5, stav_po: 5, druh: null, zapsano: '2026-11-01T08:00:00Z' }, { dil_id: 'p', zmena: -2, stav_po: 3, druh: null, zapsano: '2026-11-20T08:00:00Z' }], '2026-12-12');
  over('chemie: starší pohyby bez druhu (kladný = příjem)', Math.round(p.spotrebaDen * 1000) / 1000, Math.round(2 / 41 * 1000) / 1000);
  const { stavPoPohybu } = await import('../js/logika.js');
  over('stav po pohybu', [stavPoPohybu(5, { spocitano: 3 }), stavPoPohybu(5, { spocitano: '0' }), stavPoPohybu(5, { zmena: -2, druh: 'prijem' }), stavPoPohybu(5, { zmena: 2, druh: 'vydej' }), stavPoPohybu(5, { zmena: -2 }), stavPoPohybu('1.5', { zmena: 0.25 }), stavPoPohybu(1, { zmena: 3, druh: 'vydej' })], [3, 0, 7, 3, 3, 1.75, 0]);
  over('text zásoby', [textZasoby(null), textZasoby(0), textZasoby(1), textZasoby(12), textZasoby(200)], [null, 'dochází dnes', 'na 1 den', 'na 12 dní', 'na víc než 3 měsíce']);

  const vodomer = [{ datum: '2026-07-31', stav: '8381' }, { datum: '2026-07-28', stav: 8336 }, { datum: '2026-08-14', stav: 8585 }];
  const r = radaVodomeru(vodomer);
  over('vodoměr: seřazené a spotřeba mezi odečty', r.map((o) => [o.datum, o.stav, o.spotreba, o.dni]), [['2026-07-28', 8336, null, null], ['2026-07-31', 8381, 45, 3], ['2026-08-14', 8585, 204, 14]]);
  over('vodoměr: m³ za den', Math.round(r[2].zaDen * 100) / 100, 14.57);
  over('stav k datu: přesně, mezi odečty, mimo nic', [stavMeridlaKDatu(r, '2026-07-31'), stavMeridlaKDatu(r, '2026-08-07'), stavMeridlaKDatu(r, '2026-07-01'), stavMeridlaKDatu(r, '2026-09-01')], [8381, 8483, null, null]);
  over('kontrola vodoměru', [kontrolaVodomeru(vodomer, '2026-08-20', 8500), kontrolaVodomeru(vodomer, '2026-07-30', 8400), kontrolaVodomeru(vodomer, '2026-08-20', 8600), kontrolaVodomeru(vodomer, '2026-08-14', 8590), kontrolaVodomeru(vodomer, '2026-08-20', null)],
    ['Je to míň než 14. 8. (8\u00a0585 m³). Zkontroluj číslo.', 'Je to víc než 31. 7. (8\u00a0381 m³). Zkontroluj číslo.', null, null, 'Zadej stav vodoměru.']);
  over('neobvyklá spotřeba vody', [neobvyklyVodomer(vodomer, '2026-08-15', 8600), neobvyklyVodomer(vodomer, '2026-08-15', 8700)], [null, 'To je 115 m³ za den od 14. 8. – obvykle bývá kolem 15 m³. Zkontroluj číslo.']);

  const { vodaPoMesicich } = await import('../js/logika.js');
  over('neobvyklá spotřeba podle obvyklé', neobvyklyVodomer([{ datum: '2026-01-01', stav: 0 }, { datum: '2026-01-11', stav: 300 }], '2026-01-12', 400), null);
  over('neobvyklá spotřeba bez historie: jen nad 60 m³', [neobvyklyVodomer([{ datum: '2026-01-01', stav: 0 }], '2026-01-02', 61), neobvyklyVodomer([], '2026-01-02', 61)],
    ['To je 61 m³ za den od 1. 1.. Zkontroluj číslo.', null]);
  over('voda po měsících: jen celé pokryté měsíce, nejnovější první', vodaPoMesicich([{ datum: '2026-07-28', stav: 8336 }, { datum: '2026-09-15', stav: 8800 }, { datum: '2026-11-01', stav: 9400 }]),
    [{ mesic: '2026-10-01', m3: 395.7 }, { mesic: '2026-09-01', m3: 336.8 }, { mesic: '2026-08-01', m3: 293.6 }]);
  over('voda po měsících: málo odečtů', vodaPoMesicich([{ datum: '2026-07-28', stav: 8336 }]), []);
  over('konec a název měsíce', [konecMesice('2026-02-01'), konecMesice('2026-12-01'), nazevMesice('2026-10-01')], ['2026-02-28', '2026-12-31', 'říjen 2026']);
  const odecty = [
    { misto_id: 'box1', datum: '2026-09-25', mth: 1000 }, { misto_id: 'box1', datum: '2026-11-04', mth: 1400 },
    { misto_id: 'box2', datum: '2026-10-01', mth: 500 }, { misto_id: 'box2', datum: '2026-11-01', mth: 562 },
    { misto_id: 'box3', datum: '2026-10-15', mth: 10 }, { misto_id: 'box3', datum: '2026-11-15', mth: 50 },
  ];
  over('motohodiny boxů za měsíc (box s odečty až uprostřed měsíce se nepočítá)', mthZaObdobi(odecty, '2026-10-01', '2026-10-31'), 310 + 62);
  const v = { obdobi: '2026-08-01', elektrina_kwh: 4000, elektrina_kc: 24000, elektrina_sprava_kc: 7000, voda_m3: 300, voda_kc: 4000, voda_sprava_kc: 180, teplo_gj: 10, teplo_kc: 6100, zaklad_kc: 41280 };
  const vod = [{ datum: '2026-07-31', stav: 8381 }, { datum: '2026-08-14', stav: 8585 }, { datum: '2026-09-01', stav: 8700 }];
  const ro = rozborVyuctovani(v, { vodomer: vod, odecty: [{ misto_id: 'box1', datum: '2026-07-20', mth: 100 }, { misto_id: 'box1', datum: '2026-09-10', mth: 616 }] });
  over('rozbor vyúčtování', [ro.nazev, ro.do, ro.elektrinaKc, ro.vodaKc, ro.cenaKwh, Math.round(ro.cenaM3 * 100) / 100, ro.cenaGj, ro.vodaNamereno, ro.vodaRozdil, ro.mth, ro.kwhNaMth, ro.litruNaMth, Math.round(ro.kcNaMth * 100) / 100],
    ['srpen 2026', '2026-08-31', 31000, 4180, 7.75, 13.33, 610, 304.4, -4.4, 308, 4000 / 308, 300000 / 308, 134.03]);
  const prazdne = rozborVyuctovani({ obdobi: '2025-05-01', voda_m3: 403 });
  over('rozbor bez odečtů a bez elektřiny', [prazdne.elektrinaKc, prazdne.vodaNamereno, prazdne.vodaRozdil, prazdne.mth, prazdne.kcNaMth], [null, null, null, null, null]);
}

// ---------- Rozbor energií: vývoj spotřeby a cen s provozem, nestandardní výkyvy (Michal 12. 12.) ----------
{
  const { median, topnaSezona, mthMezi, mthPresne, rokPred, autZaMesic, prehledEnergii, intervalyVodomeru, vykyvyEnergii, VYKYVY } = await import('../js/logika.js');
  over('medián', [median([3, 1, 2]), median([4, 1, 3, 2]), median([]), median([null, 5, undefined])], [2, 2.5, null, 5]);
  over('topná sezóna a rok předtím', [topnaSezona('2026-10-01'), topnaSezona('2026-04-01'), topnaSezona('2026-05-01'), rokPred('2026-10-01')], [true, true, false, '2025-10-01']);
  const dvaBoxy = [
    { misto_id: 'box1', datum: '2026-09-01', mth: 100 }, { misto_id: 'box1', datum: '2026-10-01', mth: 400 }, { misto_id: 'box1', datum: '2026-11-01', mth: 700 },
    { misto_id: 'box2', datum: '2026-08-01', mth: 0 }, { misto_id: 'box2', datum: '2026-12-01', mth: 400 },
  ];
  over('motohodiny mezi dny a jestli jsou změřené', [mthMezi(dvaBoxy, '2026-10-01', '2026-11-01'), mthPresne(dvaBoxy, '2026-10-01', '2026-11-01'), mthPresne(dvaBoxy.slice(0, 3), '2026-10-01', '2026-11-01'), mthMezi(dvaBoxy, '2026-11-01', '2026-11-01')],
    [402, false, true, null]);

  // Jeden box odečtený vždy 1. v měsíci (100 mth za měsíc), v listopadu zavřeno 10.–12.
  const odecty = ['2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']
    .map((m, i) => ({ misto_id: 'box1', datum: `${m}-01`, mth: i * 100 }))
    .concat([{ misto_id: 'box1', datum: '2026-11-10', mth: 830 }, { misto_id: 'box1', datum: '2026-11-12', mth: 830 }]);
  const faktura = (obdobi, kwh, cenaKwh, m3) => ({ id: obdobi, cislo: `F${obdobi.slice(0, 7)}`, obdobi, elektrina_kwh: kwh, elektrina_kc: Math.round(kwh * cenaKwh * 100) / 100,
    elektrina_sprava_kc: Math.round(kwh * 1.75 * 100) / 100, voda_m3: m3, voda_kc: Math.round(m3 * 13.33 * 100) / 100, voda_sprava_kc: 180, teplo_gj: 3, teplo_kc: 1830 });
  const vyuctovani = [faktura('2026-10-01', 640, 5.16, 64), faktura('2026-05-01', 600, 4, 60), faktura('2026-06-01', 620, 4, 62), faktura('2026-07-01', 600, 4, 58),
    faktura('2026-08-01', 610, 4, 61), faktura('2026-09-01', 600, 4.3, 95)];
  const vodomer = [['2026-08-01', 1000], ['2026-09-01', 1100], ['2026-11-01', 1500], ['2026-11-08', 1570], ['2026-11-10', 1590], ['2026-11-12', 1592], ['2026-11-19', 1662], ['2026-11-26', 1872]]
    .map(([datum, stav]) => ({ datum, stav }));
  const nav = { aktualizovano: '2026-12-12T10:00:00', na_den: 80, hodiny: Array(24).fill(1),
    dny: Array.from({ length: 30 }, (_, i) => ({ den: `2026-09-${String(i + 1).padStart(2, '0')}`, cely: true, hodin: 24, aut: 80 })) };
  const mesice = prehledEnergii(vyuctovani, { vodomer, odecty, trzby: { '2026-09': 50000 }, nav });
  const zari = mesice.find((m) => m.obdobi === '2026-09-01');
  over('přehled: měsíce popořadě se spotřebou na motohodinu', mesice.map((m) => [m.obdobi.slice(0, 7), m.mth, m.mthPresne, Math.round(m.naMth.l)]),
    [['2026-05', 100, true, 600], ['2026-06', 100, true, 620], ['2026-07', 100, true, 580], ['2026-08', 100, true, 610], ['2026-09', 100, true, 950], ['2026-10', 100, true, 640]]);
  over('přehled září: ceny, auta, tržby', [zari.ceny.elektrina, zari.ceny.sprava, Math.round(zari.ceny.voda * 1000) / 1000, zari.ceny.teplo, zari.aut, Math.round(zari.naAuto.l * 100) / 100,
    Math.round(zari.podilTrzeb * 10000) / 10000, zari.dni], [4.3, 1.75, 13.33, 610, 2400, 39.58, Math.round((2580 + 1050 + Math.round(95 * 13.33 * 100) / 100 + 180 + 1830) / 50000 * 10000) / 10000, 30]);
  over('auta jen za celý měsíc z kamer', [autZaMesic(nav, '2026-09-01'), autZaMesic(nav, '2026-10-01'), autZaMesic(null, '2026-09-01')], [2400, null, null]);
  over('srpen: faktura proti změřenému vodoměru', [mesice[3].vodaNamereno, mesice[3].vodaPresne, mesice[3].vodaRozdil, mesice[4].vodaPresne], [100, true, -39, false]);
  const iv = intervalyVodomeru(vodomer, odecty);
  over('vodoměr mezi odečty s motohodinami', iv.map((x) => [x.do, x.dni, x.m3, Math.round(x.zaDen * 100) / 100, x.mth]),
    [['2026-09-01', 31, 100, 3.23, 100], ['2026-11-01', 61, 400, 6.56, 200], ['2026-11-08', 7, 70, 10, 23], ['2026-11-10', 2, 20, 10, 7], ['2026-11-12', 2, 2, 1, 0], ['2026-11-19', 7, 70, 10, 26], ['2026-11-26', 7, 210, 30, 26]]);
  const v = vykyvyEnergii(mesice, { vodomer, odecty, dnes: '2026-12-12' });
  over('výkyvy: nejvážnější a nejnovější první', v.map((x) => [x.id, x.uroven]), [
    ['voda:2026-11-26', 'cervena'], ['bezprovozu:2026-11-12', 'cervena'], ['spotreba:l:2026-09-01', 'cervena'],
    ['cena:elektrina:2026-10-01', 'oranzova'], ['trend:elektrina:2026-10-01', 'oranzova'], ['vodomer:2026-08-01', 'oranzova'], ['pripominka:vodomer', 'info']]);
  over('výkyvy: texty', v.slice(0, 6).map((x) => `${x.nazev} | ${x.text}`), [
    'Voda navíc: o 137,9 m³ víc, než odpovídá provozu | 19. 11. – 26. 11. 2026: 210 m³ při 26 mth (8\u00a0077 l na motohodinu), podle provozu by to mělo být 72,1 m³. Zkontroluj únik vody.',
    'Voda teče i bez provozu | 10. 11. – 12. 11. 2026: 2 m³, ale boxy neběžely. Hledej únik vody.',
    'Voda: o 57 % víc na motohodinu (září 2026) | 950 l/mth, obvykle 605 l/mth (mimo topnou sezónu). Zkontroluj, jestli někde neteče voda (ventily, hadice, osmóza, WC).',
    'Silová elektřina zdražila o 20 % (říjen 2026) | 5,16 Kč/kWh, předtím 4,3 Kč/kWh (září 2026).',
    'Silová elektřina za rok dražší o 29 % | květen 2026: 4 Kč/kWh → říjen 2026: 5,16 Kč/kWh. Zeptej se pronajímatele, podle čeho cenu účtuje.',
    'Voda: faktura nesedí s vodoměrem (srpen 2026) | Fakturováno 61 m³, vodoměr ukázal 100 m³ – o 39 m³ míň.']);
  over('připomínka vodoměru po týdnu bez odečtu', [vykyvyEnergii(mesice, { vodomer, odecty, dnes: '2026-12-03' }).some((x) => x.druh === 'pripominka'), VYKYVY.bezOdectuDni], [false, 8]);
  // Odhad motohodin z řídkých odečtů výkyvy nehlásí (jen změřené měsíce)
  const ridke = [{ misto_id: 'box1', datum: '2026-04-20', mth: 0 }, { misto_id: 'box1', datum: '2026-11-20', mth: 700 }];
  over('řídké odečty motohodin: žádné výkyvy spotřeby', vykyvyEnergii(prehledEnergii(vyuctovani, { odecty: ridke }), { odecty: ridke, dnes: '2026-12-12' }).filter((x) => x.druh === 'spotreba').length, 0);
  // Stejný měsíc loni má přednost před sezónou
  const loniOdecty = [['2025-11-01', 0], ['2025-12-01', 100], ['2026-11-01', 1000], ['2026-12-01', 1100]].map(([datum, mth]) => ({ misto_id: 'box1', datum, mth }));
  const loni = prehledEnergii([faktura('2025-11-01', 500, 4, 50), faktura('2026-11-01', 800, 4, 50)], { odecty: loniOdecty });
  over('proti loňsku', vykyvyEnergii(loni, { odecty: loniOdecty, dnes: '2026-12-12' }).map((x) => [x.id, x.uroven, x.text]), [
    ['spotreba:kwh:2026-11-01', 'cervena', '8 kWh/mth, loni (listopad 2025) 5 kWh/mth. Běží něco i mimo mytí (topení, čerpadlo, osvětlení)?'],
    ['pripominka:vodomer', 'info', 'Zatím žádný odečet. Zapisuj stav každý den ráno při příchodu – jinak únik vody nepoznáš včas.']]);
}


// ---------- Hlídání vody (Michal 12. 12.: „Někde se nám ztrácí voda, potřebuji to monitorovat co nejlépe a vidět nejasnosti.“) ----------
{
  // 20 dní denních odečtů: mytí 500 l na motohodinu, mimo mytí 1 m³ za den, od 16. 11. únik 4 m³ za den
  const den0 = '2026-11-01';
  const mthDen = [10, 20, 15, 25, 12, 18, 30, 8, 22, 16, 14, 26, 11, 19, 21, 13, 24, 17, 9, 23];
  const odecty = [{ misto_id: 'box1', datum: den0, mth: 1000, zdroj: 'robot' }];
  const vodomer = [{ id: 'v0', datum: den0, stav: 5000 }];
  let mth = 1000;
  let stav = 5000;
  mthDen.forEach((m, i) => {
    const datum = pridejDny(den0, i + 1);
    mth += m;
    stav += 1 + 0.5 * m + (i >= 14 ? 4 : 0);
    odecty.push({ misto_id: 'box1', datum, mth, zdroj: 'robot' });
    vodomer.push({ id: `v${i + 1}`, datum, stav });
  });
  const b = bilanceVody({ vodomer, odecty, dnes: '2026-11-22' });
  const zaokr = (x, d = 2) => (x == null ? null : Math.round(x * 10 ** d) / 10 ** d);
  const m14 = modelVody(b.intervaly.slice(0, 14));
  over('model: mimo mytí a na motohodinu z čistých dní', [m14.zaklad, m14.naMth, m14.spolehlive, m14.n, m14.dni].map((x) => (typeof x === 'number' ? zaokr(x, 6) : x)), [1, 0.5, true, 14, 14]);
  over('model: málo intervalů', modelVody(b.intervaly.slice(0, 5)).duvod, 'malo');
  over('model: pořád stejný provoz', modelVody([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(() => ({ dni: 1, m3: 10, mth: 15 }))).duvod, 'stejne');
  over('model: nesmyslná čísla', modelVody([10, 20, 15, 25, 12, 18, 30, 8].map((m) => ({ dni: 2, m3: 40 - m, mth: 2 * m }))).duvod, 'nesedi');
  over('model bez motohodin', modelVody([{ dni: 3, m3: 30, mth: null }]), { n: 0, dni: 0, zaklad: null, naMth: null, spolehlive: false, duvod: 'malo' });
  over('intervaly: motohodiny, voda podle provozu, navíc', b.intervaly.slice(13, 17).map((x) => [x.do, x.mth, x.m3, zaokr(x.ocekavano), zaokr(x.navic), x.vykyv?.druh || null]),
    [['2026-11-15', 19, 10.5, 10.5, 0, null], ['2026-11-16', 21, 15.5, 11.5, 4, null], ['2026-11-17', 13, 11.5, 7.66, 3.84, 'navic'], ['2026-11-18', 24, 17, 13.46, 3.54, null]]);
  over('voda mimo mytí po intervalech: před únikem a po něm', [zaokr(b.intervaly[13].mimoMyti, 1), zaokr(b.intervaly[14].mimoMyti, 1)], [0.9, 4.9]);
  over('posledních 7 dní proti provozu', [b.tyden.od, b.tyden.do, b.tyden.dni, b.tyden.m3, b.tyden.mth, zaokr(b.tyden.ocekavano), zaokr(b.tyden.navic), b.tyden.vykyv],
    ['2026-11-15', '2026-11-21', 6, 83.5, 107, 59.5, 24, true]);
  over('nejasnosti: týden, voda mimo mytí, dny navíc', b.nejasnosti.map((x) => [x.id, x.uroven]),
    [['tyden:2026-11-21', 'cervena'], ['mimomyti', 'oranzova'], ['voda:2026-11-20', 'oranzova'], ['voda:2026-11-17', 'oranzova']]);
  over('text týdne', b.nejasnosti[0].text, '15. 11. – 21. 11. 2026: 83,5 m³ při 107 mth, podle provozu 59,5 m³ (≈ 4 m³ za den navíc). Malý stálý únik – udělej test úniku.');
  over('text vody mimo mytí', b.nejasnosti[1].nazev, 'Mimo mytí teče asi 2,1 m³ za den');
  // Bez úniku nic
  const cisty = vodomer.map((o, i) => ({ ...o, stav: 5000 + mthDen.slice(0, i).reduce((a, m) => a + 1 + 0.5 * m, 0) }));
  over('bez úniku žádné nejasnosti', bilanceVody({ vodomer: cisty, odecty, dnes: '2026-11-22' }).nejasnosti.map((x) => x.id), []);
  // Chybí data: odečet bez motohodin, starý odečet
  const bezMth = bilanceVody({ vodomer: [...cisty, { id: 'x', datum: '2026-11-23', stav: cisty.at(-1).stav + 12 }], odecty, dnes: '2026-11-26' });
  over('chybí motohodiny a odečet', bezMth.nejasnosti.map((x) => [x.id, x.uroven, x.nazev]),
    [['bezmth', 'oranzova', 'Motohodiny chybí od 21. 11. 2026'], ['bezodectu', 'info', 'Zapiš stav vodoměru']]);
  over('poslední interval bez motohodin', [bezMth.intervaly.at(-1).mth, bezMth.intervaly.at(-1).ocekavano], [null, null]);
  over('motohodiny změřené jen mezi odečty', [mthZmereno(odecty, '2026-11-05', '2026-11-21'), mthZmereno(odecty, '2026-11-05', '2026-11-23'), mthZmereno([], '2026-11-05', '2026-11-06')], [true, false, false]);
  // Bez motohodin: skok proti obvyklé spotřebě za den
  const skoky = bilanceVody({ vodomer: [['2026-10-01', 100], ['2026-10-02', 110], ['2026-10-03', 120], ['2026-10-04', 130], ['2026-10-05', 160]].map(([datum, s_]) => ({ datum, stav: s_ })), odecty: [], dnes: '2026-10-05' });
  over('skok bez motohodin', skoky.intervaly.map((x) => x.vykyv?.druh || null), [null, null, null, 'skok']);
  over('text skoku', skoky.nejasnosti.find((x) => x.id === 'interval:2026-10-05')?.nazev, 'Vodoměr: 3× víc vody za den než obvykle');
  // Překlep: vysoko a hned skoro nic
  const preklep = bilanceVody({ vodomer: [['2026-10-01', 1000], ['2026-10-02', 1010], ['2026-10-03', 1020], ['2026-10-04', 1060], ['2026-10-05', 1062], ['2026-10-06', 1072], ['2026-10-07', 1082]].map(([datum, s_]) => ({ datum, stav: s_ })), dnes: '2026-10-07' });
  over('překlep v odečtu', preklep.intervaly.map((x) => x.vykyv?.druh || null), [null, null, 'preklep', null, null, null]);
  // Voda bez provozu
  const bezProvozu = bilanceVody({ vodomer: [{ datum: '2026-11-20', stav: 100 }, { datum: '2026-11-21', stav: 102 }], odecty: [{ misto_id: 'box1', datum: '2026-11-20', mth: 50 }, { misto_id: 'box1', datum: '2026-11-21', mth: 50 }], dnes: '2026-11-21' });
  over('voda bez provozu', bezProvozu.nejasnosti.map((x) => [x.id, x.uroven]), [['bezprovozu:2026-11-21', 'cervena'], ['model', 'info']]);

  // Test úniku
  const t = (zacatek, konec, a, z, staly = true) => testUniku({ id: 't', zacatek, konec, stav_zacatek: a, stav_konec: z, boxy_staly: staly });
  const tece = t('2026-12-12T21:00:00Z', '2026-12-12T21:30:00Z', 8000, 8000.025);
  over('test úniku: teče', [tece.verdikt, tece.minut, tece.litru, tece.lh, zaokr(tece.m3Den)], ['tece', 30, 25, 50, 1.2]);
  over('test úniku: neteče', t('2026-12-12T21:00:00Z', '2026-12-12T21:20:00Z', 8000.5, 8000.5).verdikt, 'netece');
  over('test úniku: kapka pod prahem', t('2026-12-12T21:00:00Z', '2026-12-12T22:00:00Z', 8000, 8000.002).verdikt, 'netece');
  over('test úniku: krátký', t('2026-12-12T21:00:00Z', '2026-12-12T21:05:00Z', 8000, 8000).verdikt, 'kratky');
  over('test úniku: někdo myl', t('2026-12-12T21:00:00Z', '2026-12-12T21:30:00Z', 8000, 8000.2, false).verdikt, 'neplatny');
  const [otevrene, beTeple, teceDal] = [['21:00', '21:30', 8000, 8000.1, 'všechno otevřené'], ['21:35', '22:05', 8000.1, 8000.1, 'odbočka do kotelny (teplá voda)'], ['21:35', '22:05', 8000.1, 8000.19, 'odbočka do kotelny (teplá voda)']]
    .map(([od, do_, a, z, poznamka]) => ({ ...t(`2026-12-12T${od}:00Z`, `2026-12-12T${do_}:00Z`, a, z), poznamka }));
  over('dva testy: se zavřenou odbočkou do kotelny přestalo téct = teplá voda', zaverTestu([beTeple, otevrene]), { co: 'tepla', lh: 200, m3Mesic: 144 });
  over('teče i se zavřenou odbočkou = studená; jeden test nic neřekne', [zaverTestu([teceDal, otevrene])?.co, zaverTestu([otevrene]), zaverTestu([beTeple]), zaverTestu([])], ['studena', null, null, null]);
  over('test úniku: běží', testUniku({ id: 't', zacatek: '2026-12-12T21:00:00Z', stav_zacatek: 8000 }).verdikt, 'bezi');
  const sTestem = bilanceVody({ vodomer: cisty, odecty, dnes: '2026-11-22',
    testy: [{ id: 'a1', zacatek: '2026-11-21T21:00:00Z', konec: '2026-11-21T21:30:00Z', stav_zacatek: 8000, stav_konec: 8000.025, boxy_staly: true, poznamka: 'zavřená osmóza' }] });
  over('nejasnost z testu úniku', sTestem.nejasnosti.map((x) => [x.id, x.uroven, x.nazev]), [['test:a1', 'cervena', 'Test úniku: teče 50 l za hodinu']]);
  over('text testu úniku', sTestem.nejasnosti[0].text,
    '21. 11. 22:00–22:30: 25 l za 30 min, i když nic nejelo (≈ 1,2 m³ za den). zavřená osmóza. Zavírej postupně části rozvodu a měř znovu – kde průtok přestane, tam teče.');

  // Voda mimo mytí po testu úniku v běžném stavu, který nic nenašel → jen info
  const poTestu = bilanceVody({ vodomer, odecty, dnes: '2026-11-22',
    testy: [{ id: 'b1', zacatek: '2026-11-21T21:00:00Z', konec: '2026-11-21T21:30:00Z', stav_zacatek: 8000, stav_konec: 8000, boxy_staly: true }] });
  over('voda mimo mytí po testu bez nálezu', poTestu.nejasnosti.filter((x) => x.id === 'mimomyti').map((x) => [x.uroven, x.nazev]),
    [['info', 'Mimo mytí asi 2,1 m³ za den, test úniku nic nenašel']]);
  const krokTestu = bilanceVody({ vodomer, odecty, dnes: '2026-11-22',
    testy: [{ id: 'b2', zacatek: '2026-11-21T21:00:00Z', konec: '2026-11-21T21:30:00Z', stav_zacatek: 8000, stav_konec: 8000, boxy_staly: true, poznamka: 'zavřená osmóza' }] });
  over('test se zavřenou částí rozvodu vodu mimo mytí neomlouvá', krokTestu.nejasnosti.find((x) => x.id === 'mimomyti')?.uroven, 'oranzova');

  // Faktura pronajímatele proti vodoměru: celý měsíc a část měsíce
  const mesic = bilanceVody({ vodomer: [{ datum: '2026-10-01', stav: 1000 }, { datum: '2026-11-01', stav: 1300 }], dnes: '2026-11-01', vyuctovani: [{ obdobi: '2026-10-01', voda_m3: 330 }] });
  over('faktura proti vodoměru za celý měsíc', mesic.nejasnosti.filter((x) => x.id.startsWith('faktura')).map((x) => [x.id, x.uroven, x.text]),
    [['faktura:2026-10-01', 'oranzova', 'Fakturováno 330 m³, vodoměr ukázal 300 m³ – o 30 m³ víc. Platíš za vodu, kterou tvůj vodoměr neviděl – teče někde před ním, nebo pronajímatel odečítá jiný vodoměr.']]);
  over('faktura sedí', bilanceVody({ vodomer: [{ datum: '2026-10-01', stav: 1000 }, { datum: '2026-11-01', stav: 1300 }], vyuctovani: [{ obdobi: '2026-10-01', voda_m3: 310 }], dnes: '2026-11-01' })
    .nejasnosti.filter((x) => x.id.startsWith('faktura')).length, 0);
  const cast = bilanceVody({ vodomer: [{ datum: '2026-07-31', stav: 1000 }, { datum: '2026-08-14', stav: 1210 }], dnes: '2026-08-15', vyuctovani: [{ obdobi: '2026-08-01', voda_m3: 250 }] });
  over('faktura proti části měsíce', cast.nejasnosti.filter((x) => x.id.startsWith('faktura')).map((x) => [x.uroven, x.text]),
    [['info', 'Vodoměr 31. 7. – 14. 8. 2026 ukazuje 15 m³ za den, faktura za srpen 2026 v průměru 8,1 m³ za den. Zjisti, jestli pronajímatel fakturuje podle stejného vodoměru a ke kterému dni ho odečítá. S denními odečty to appka porovná přesně.']]);

  // Servisní události k vodě a auta z kamer
  const udalosti = udalostiVody({
    zaznamy: [{ datum: '2026-11-10', nazev: 'Vyčištěný redukční ventil' }, { datum: '2026-11-11', nazev: 'Výměna stěrače' }, { datum: '2026-11-12', nazev: 'Čištění lapolu' }],
    ukoly: [{ zalozeno: '2026-11-13T09:00:00Z', nazev: 'Teče trubka nad bojlerem', stav: 'otevreno', mista: ['mycka'] }, { zalozeno: '2026-11-13T09:00:00Z', nazev: 'Nesvítí světlo', stav: 'otevreno' }] });
  over('události k vodě', udalosti.map((u) => [u.datum, u.druh, u.text]),
    [['2026-11-10', 'servis', 'Vyčištěný redukční ventil'], ['2026-11-12', 'servis', 'Čištění lapolu'], ['2026-11-13', 'zavada', 'Teče trubka nad bojlerem']]);
  const sVysavaci = udalostiVody({ zaznamy: [
    { datum: '2026-08-07', nazev: 'Vyčištěný elektromagnetický ventil oplach – Box 1', mista: ['box1'] },
    { datum: '2026-08-07', nazev: 'Vyčištěný elektromagnetický ventil oplach – Box 2', mista: ['box2'] },
    { datum: '2026-08-07', nazev: 'Praní filtru vysavače – Vysavač 3' }, { datum: '2026-08-07', nazev: 'Nová spojka na hadice-koš u vysavače 3' },
    { datum: '2026-08-07', nazev: 'Teče voda z hadice u vysavače' }] });
  over('vysavače k vodě nepatří, stejné záznamy se sečtou', sVysavaci.map((u) => [u.text, u.pocet, u.mista]),
    [['Vyčištěný elektromagnetický ventil oplach', 2, ['box1', 'box2']], ['Teče voda z hadice u vysavače', 1, []]]);
  over('události v intervalu', bilanceVody({ vodomer: cisty, odecty, udalosti, dnes: '2026-11-22' }).intervaly.filter((x) => x.udalosti.length).map((x) => [x.do, x.udalosti.length]),
    [['2026-11-10', 1], ['2026-11-12', 1], ['2026-11-13', 1]]);
  const nav = { dny: [{ den: '2026-11-01', cely: true, aut: 80 }, { den: '2026-11-02', cely: true, aut: 60 }, { den: '2026-11-03', cely: false, aut: 10 }] };
  over('auta z kamer za celé dny', [autZaDny(nav, '2026-11-01', '2026-11-03'), autZaDny(nav, '2026-11-01', '2026-11-04'), autZaDny(null, '2026-11-01', '2026-11-02')], [140, null, null]);
  over('prahy vody', [VODA.navicM3, VODA.testLh, VODA.bezOdectuDni], [3, 10, 2]);
}

// ---------- Připojování k panelu: vypínače (Michal 15. 12.) ----------
{
  const { PRIPOJENI_PANELU, stavPripojeni, zmenaVsechPripojeni, smiNaTlacitko } = await import('../js/logika.js');
  const { readFileSync } = await import('node:fs');
  over('připojování: výchozí stav', stavPripojeni({}), { robot_kontrola: false, robot_motohodiny: true, robot_ekonomika: true, robot_rucne: true });
  over('připojování: podle nastavení', [stavPripojeni({ robot_kontrola: true, robot_motohodiny: false }), smiNaTlacitko({ robot_rucne: false }), smiNaTlacitko(undefined)],
    [{ robot_kontrola: true, robot_motohodiny: false, robot_ekonomika: true, robot_rucne: true }, false, true]);
  const pred = { robot_kontrola: false, robot_motohodiny: true, robot_ekonomika: false };
  const vyp = zmenaVsechPripojeni(pred, false);
  over('připojování: vypnout všechno si pamatuje, co bylo zapnuté', vyp, { robot_predtim: { robot_kontrola: false, robot_motohodiny: true, robot_ekonomika: false, robot_rucne: true }, robot_kontrola: false, robot_motohodiny: false, robot_ekonomika: false, robot_rucne: false });
  over('připojování: druhé vypnutí paměť nepřepíše', 'robot_predtim' in zmenaVsechPripojeni({ ...pred, ...vyp }, false), false);
  over('připojování: zapnout vrátí, co bylo', zmenaVsechPripojeni({ ...pred, ...vyp }, true), { robot_kontrola: false, robot_motohodiny: true, robot_ekonomika: false, robot_rucne: true });
  over('připojování: bez paměti zapne všechno kromě pravidelné kontroly', zmenaVsechPripojeni({ robot_kontrola: false, robot_motohodiny: false, robot_ekonomika: false, robot_rucne: false }, true), { robot_kontrola: false, robot_motohodiny: true, robot_ekonomika: true, robot_rucne: true });
  // Funkce panel-bot (ptá se jí robot) má stejná nastavení i výchozí hodnoty
  const ts = readFileSync(new URL('../supabase/functions/panel-bot/index.ts', import.meta.url), 'utf8');
  over('připojování: panel-bot zná stejné vypínače', [...ts.matchAll(/^  \w+: \['(robot_\w+)', (true|false), /gm)].map((m) => [m[1], m[2] === 'true']).sort(), PRIPOJENI_PANELU.map((p) => [p.klic, p.vychozi]).sort());
}

// ---------- Denní odečty v rutině (Michal 15. 12.) ----------
{
  const { maOdecet, odectyTymu, pravidlaOdectu, SEKCE } = await import('../js/logika.js');
  const { dnesniOdecet } = await import('../js/obrazovky/odecty.js');
  const osoby = [{ id: 'm', role: 'spravce' }, { id: 'j', role: 'zamestnanec' }, { id: 'r', role: 'zamestnanec' }, { id: 'b', role: 'brigada' }, { id: 'x', role: 'zamestnanec', aktivni: false }];
  const n = { rutina_odecty: { bez: ['r'], vypnute: ['mth'], od: '2026-12-16' } };
  over('odečty: kdo je má', osoby.map((o) => maOdecet('odecet_voda', o, n, '2026-12-16')), [true, true, false, false, false]);
  over('odečty: vypnutý odečet nemá nikdo, před začátkem taky ne, jiné položky mají všichni',
    [maOdecet('odecet_mth', osoby[1], n, '2026-12-16'), maOdecet('odecet_voda', osoby[1], n, '2026-12-15'), maOdecet('kose', osoby[3], n, '2026-12-15'), maOdecet('odecet_voda', null, n, '2026-12-16')], [false, false, true, false]);
  over('odečty: bez nastavení je mají všichni hned', [maOdecet('odecet_mth', osoby[2], {}, '2020-01-01'), pravidlaOdectu(undefined)], [true, { bez: [], vypnute: [], od: null }]);
  const den = (nastaveni, d = '2026-12-16') => polozkyDne({ polozky: RUTINA, dnes: d, zimniProvoz: false, odecty: odectyTymu(osoby, nastaveni, d) }).map((p) => p.klic);
  over('odečty jsou v rutině první, v tomhle pořadí', [den({}).slice(0, 4), SEKCE[0].id], [['odecet_elektro|mycka', 'odecet_voda|mycka', 'odecet_mth|mycka', 'qr|mycka'], 'odecty']);
  over('odečty: seznam dne podle nastavení', [den(n).slice(0, 3), den(n, '2026-12-15')[0], den({ rutina_odecty: { bez: ['m', 'j', 'r'] } })[0]], [['odecet_elektro|mycka', 'odecet_voda|mycka', 'qr|mycka'], 'qr|mycka', 'qr|mycka']);
  over('odečty: bez pravidel (starší dny) v seznamu nejsou', polozkyDne({ polozky: RUTINA, dnes: '2026-12-16', zimniProvoz: false })[0].klic, 'qr|mycka');
  const mth = (d, x, zdroj) => [1, 2, 3, 4, 5].map((b) => ({ misto_id: `box${b}`, datum: d, mth: x + b, zdroj }));
  const o = { bouda: [{ datum: '2026-12-15', stav: 5120.4 }, { datum: '2026-12-16', stav: 5152.2, zapsal: 'j' }], voda: [{ datum: '2026-12-15', stav: 4310 }], mth: [...mth('2026-12-15', 2000), ...mth('2026-12-16', 2003, 'robot')] };
  const bezMezer = (x) => JSON.parse(JSON.stringify(x).replace(/[  ]/g, ' '));
  over('dnešní odečet elektroměru i s přírůstkem', bezMezer(dnesniOdecet('bouda', o, '2026-12-16')), { text: '5 152,2 kWh', navic: '+31,8', zapsal: 'j', robot: false, cely: true });
  over('vodoměr dnes ještě ne', dnesniOdecet('voda', o, '2026-12-16'), null);
  over('motohodiny od robota', bezMezer(dnesniOdecet('mth', o, '2026-12-16')), { text: '2 004 · 2 005 · 2 006 · 2 007 · 2 008', navic: '+15 h', zapsal: null, robot: true, cely: true });
  over('motohodiny jen části boxů nestačí', (({ text, cely }) => [text, cely])(dnesniOdecet('mth', { ...o, mth: o.mth.slice(0, 8) }, '2026-12-16')), ['zatím 3 z 5 boxů', false]);
}

// ---------- Proplácí se nejvýš 8 hodin za den, víc jen se schválením (Michal 19. 12., db/058) ----------
{
  const { pretazeniDne, prehledPretazeni, souhrnVyplat, dochazkaPoDnech, souctyLidi, neproplacenoZ, pretazeniZapnuto } = await import('../js/logika.js');
  const u = (osoba_id, den, od, do_, x = {}) => ({ id: `${osoba_id}${den}${od}`, osoba_id, den, prichod: `${den}T${od}:00+01:00`, odchod: do_ ? `${den}T${do_}:00+01:00` : null, vyplaceno: false, ...x });
  const kdo = (useky, limitMin) => [...pretazeniDne(useky, { limitMin })].map(([k, m]) => `${k}${Math.round(m * 100) / 100}`).sort().join(' ');
  const D = '2026-12-19';
  over('přetažení: stejně jako databáze (sám, po sobě, najednou, přesně 8 hodin, pár vteřin)', [
    kdo([u('a', D, '07:39', '16:07')]), kdo([u('a', D, '07:00', '12:00'), u('b', D, '12:00', '17:00')]), kdo([u('a', D, '08:00', '14:00'), u('b', D, '10:00', '14:00')]),
    kdo([u('a', D, '07:30', '11:30'), u('a', D, '12:00', '16:00')]), kdo([{ ...u('a', D, '07:00', '15:00'), odchod: `${D}T15:00:40+01:00` }]), kdo([u('a', D, '07:00', '17:00')], 600)],
    ['a28', 'b120', 'a60 b60', '', '', '']);
  const useky = [u('a', D, '07:39', '16:07'), u('a', '2026-12-18', '07:00', '17:00'), u('a', '2026-12-17', '06:00', '18:00'), u('sef', D, '00:00', '23:00')];
  const radky = (zaznamy, od = '2026-12-18') => prehledPretazeni(useky, zaznamy, { zamestnanci: new Set(['a', 'b']), od, dnes: D }).map((p) => [p.den, p.minut, p.proplatit, p.stav]);
  over('přehled: od začátku pravidla, správce se nepočítá, bez rozhodnutí čeká', radky([]), [[D, 28, 0, 'ceka'], ['2026-12-18', 120, 0, 'ceka']]);
  const z = (den, rozhodnuto_min, schvaleno_min) => ({ osoba_id: 'a', den, rozhodnuto_min, schvaleno_min });
  over('schváleno, neschváleno, zčásti, po schválení přibylo', [radky([z(D, 28, 28)])[0], radky([z(D, 28, 0)])[0], radky([z('2026-12-18', 120, 60)])[1], radky([z('2026-12-18', 60, 60)])[1]],
    [[D, 28, 28, 'schvaleno'], [D, 28, 0, 'neschvaleno'], ['2026-12-18', 120, 60, 'castecne'], ['2026-12-18', 120, 60, 'ceka']]);
  over('důvod napsaný dopředu, nic se nepřetáhlo', prehledPretazeni([u('a', D, '08:00', '10:00')], [{ ...z(D, null, 0), duvod: 'Budu déle' }], { zamestnanci: new Set(['a']), od: D, dnes: D }).map((p) => [p.stav, p.minut, p.duvod]), [['zadne', 0, 'Budu déle']]);
  const vyplata = (zaznamy) => { const t = souhrnVyplat(useky.filter((x) => x.osoba_id === 'a'), { sazba: 260, obdobi: 'mesic', dnes: D, pretazeni: prehledPretazeni(useky, zaznamy, { zamestnanci: new Set(['a']), od: '2026-12-18', dnes: D }) })[0]; return [Math.round(t.minut), Math.round(t.neproplaceno), t.castka]; };
  over('výplata: bez schválení jen strop, schválené se přičte, starší den celý', [vyplata([]), vyplata([z(D, 28, 28)]), vyplata([z(D, 28, 28), z('2026-12-18', 120, 120)])],
    [[1828, 148, Math.round((1680 / 60) * 260)], [1828, 120, Math.round((1708 / 60) * 260)], [1828, 0, Math.round((1828 / 60) * 260)]]);
  over('bez přehledu (starší databáze) se proplácí všechno jako dřív', souhrnVyplat(useky.filter((x) => x.osoba_id === 'a'), { sazba: 260, obdobi: 'mesic', dnes: D })[0].castka, Math.round((1828 / 60) * 260));
  const vsech = souctyLidi(dochazkaPoDnech(useky, { dnes: D, pretazeni: prehledPretazeni(useky, [], { zamestnanci: new Set(['a']), od: '2026-12-18', dnes: D }) })).find((x) => x.osoba_id === 'a');
  over('součty za měsíc znají neproplacený čas', [Math.round(vsech.minut), Math.round(vsech.neproplaceno)], [1828, 148]);
  over('drobnosti', [neproplacenoZ(null), neproplacenoZ({ minut: '28.00', proplatit: '10' }), pretazeniZapnuto({}), pretazeniZapnuto({ pretazeni_od: D })], [0, 18, false, true]);
}

// ---------- Podněty a prodej (Michal 19. 12.) ----------
{
  const { roztridPodnety, podnetyNaUvod, poradiNapadu, stavPodnetu, vyuctovaniLidi, nazevProdeje, kreditQr } = await import('../js/logika.js');
  const p = (id, stav, x = {}) => ({ id, stav, osoba_id: 'a', vytvoreno: `2026-12-1${id}T10:00:00Z`, vyrizeno: null, videl_autor: null, vyridil: null, ...x });
  const podnety = [p('3', 'novy'), p('1', 'novy', { osoba_id: 'sef' }), p('2', 'novy', { osoba_id: 'b' }), p('4', 'hotovo', { vyrizeno: '2026-12-18T10:00:00Z', vyridil: 'sef' }),
    p('5', 'ted_ne', { vyrizeno: '2026-12-19T10:00:00Z', vyridil: 'sef', videl_autor: '2026-12-19T11:00:00Z' }), p('6', 'resime', { vyrizeno: '2026-12-19T09:00:00Z', vyridil: 'sef' })];
  const r = roztridPodnety(podnety);
  over('podněty: nové od nejstaršího, vyřízené od posledního', [r.nove.map((x) => x.id), r.resime.map((x) => x.id), r.vyrizene.map((x) => x.id)], [['1', '2', '3'], ['6'], ['5', '4']]);
  over('na úvod: správci nové od ostatních', podnetyNaUvod(podnety, { id: 'sef', role: 'spravce' }).nove.map((x) => x.id), ['2', '3']);
  over('na úvod: autorovi odpovědi, které neviděl', podnetyNaUvod(podnety, { id: 'a', role: 'zamestnanec' }).odpovedi.map((x) => x.id), ['4', '6']);
  const osoby = [{ id: 'sef', role: 'spravce' }, { id: 'a', role: 'zamestnanec' }, { id: 'b', role: 'zamestnanec' }, { id: 'c', role: 'brigada' }, { id: 'e', role: 'zamestnanec' }];
  const soutez = [p('1', 'novy'), p('2', 'novy'), p('3', 'ted_ne'), p('4', 'hotovo', { osoba_id: 'b' }), p('5', 'novy', { osoba_id: 'c' }), p('6', 'resime', { osoba_id: 'e' }), p('7', 'hotovo', { osoba_id: 'sef' })];
  over('pořadí: jeden uskutečněný nápad je víc než tři napsané, shoda = stejné místo, správce nesoutěží',
    poradiNapadu(soutez, osoby).map((c) => [c.misto, c.osoba_id, c.napadu, c.hotovych]), [[1, 'b', 1, 1], [2, 'a', 3, 0], [3, 'c', 1, 0], [3, 'e', 1, 0]]);
  over('pořadí: soukromý podnět se nepočítá, ani když je hotový', poradiNapadu([p('1', 'novy'), p('2', 'hotovo', { osoba_id: 'b', soukromy: true }), p('3', 'novy', { soukromy: true })], osoby)
    .map((c) => [c.osoba_id, c.napadu, c.hotovych]), [['a', 1, 0]]);
  over('na úvod: soukromý podnět správce neztratí', podnetyNaUvod([p('1', 'novy', { soukromy: true })], { id: 'sef', role: 'spravce' }).nove.length, 1);
  const { jmenaSpravcu } = await import('../js/logika.js');
  over('kdo vidí soukromý podnět: všichni správci jménem, vypnutý ne', [jmenaSpravcu([{ jmeno: 'Michal', role: 'spravce' }, { jmeno: 'Áda', role: 'zamestnanec' }]),
    jmenaSpravcu([{ jmeno: 'Michal', role: 'spravce', aktivni: true }, { jmeno: 'Petr', role: 'spravce', aktivni: true }, { jmeno: 'Jan', role: 'spravce', aktivni: false }]), jmenaSpravcu()], ['Michal', 'Michal a Petr', 'správce']);
  over('neznámý stav podnětu nespadne', stavPodnetu('neco')[0], 'novy');
  const d = (id, osoba_id, castka, x = {}) => ({ id, osoba_id, druh: 'voucher500', kusu: 1, castka, platba: 'hotove', den: '2026-12-19', zapsano: `2026-12-19T1${id}:00:00Z`, vyuctovano: null, zruseno: null, ...x });
  const v = vyuctovaniLidi([d('1', 'a', 500), d('2', 'b', '1000.00'), d('3', 'a', 800, { platba: 'ucet', den: '2026-12-18' }), d('4', 'a', 500, { zruseno: 'x' }), d('5', 'b', 500, { vyuctovano: 'x' }), d('6', 'b', 500)]);
  over('k vyúčtování: po lidech, hotově zvlášť, bez zrušených a vyúčtovaných', v.map((o) => [o.osoba_id, o.hotove, o.ucet, o.prodeje.map((x) => x.id)]), [['b', 1500, 0, ['2', '6']], ['a', 500, 800, ['3', '1']]]);
  over('název prodeje', [nazevProdeje({ druh: 'voucher1000', kusu: 2 }), nazevProdeje({ druh: 'qr', kusu: 1 })], ['2× Voucher 1 000 Kč', 'Dobití QR']);
  const { cisloVoucheru, chybaCislaVoucheru, cislaProdeje } = await import('../js/logika.js');
  over('číslo voucheru: 012 = 12, dlouhé číslo a kód zůstane', [' 012 ', '7', '0012345678', 'mk-12', '', null].map(cisloVoucheru), ['12', '7', '0012345678', 'MK-12', '', '']);
  over('číslo musí sedět k hodnotě a nesmí být prodané', [chybaCislaVoucheru('12', 'voucher500'), chybaCislaVoucheru('64', 'voucher500'), chybaCislaVoucheru('050', 'voucher1000'), chybaCislaVoucheru('64', 'voucher1000', ['64']),
    chybaCislaVoucheru('100', 'voucher1000', ['64']), chybaCislaVoucheru('', 'voucher500', ['64']), chybaCislaVoucheru('150', 'voucher500')],
    [null, 'Číslo 64 má voucher za 1 000 Kč.', 'Číslo 50 má voucher za 500 Kč.', 'Voucher č. 64 už je zapsaný jako prodaný.', null, null, null]);
  over('čísla v přehledu', [{ druh: 'voucher500', kusu: 2, cisla: ['3', '4'] }, { druh: 'voucher500', kusu: 3, cisla: ['3'] }, { druh: 'voucher500', kusu: 1, cisla: null }, { druh: 'qr', kusu: 1 }].map(cislaProdeje),
    ['č. 3, 4', 'č. 3 (u 2 ks číslo chybí)', 'bez čísla', null]);
  const { prodejZapnuty } = await import('../js/logika.js');
  over('prodej se ukáže, až je v databázi', [prodejZapnuty({}), prodejZapnuty(undefined), prodejZapnuty({ vouchery_pocty: { voucher500: 50 } })], [false, false, true]);
  over('QR: 10 % navíc', [kreditQr(1000), kreditQr('600')], [1100, 660]);
}

// ---------- Kontrola appky 23. 12. 2026: hodiny bez „60 min“, den podle Prahy, úprava docházky po dnech ----------
{
  const { formatHodiny, denVPraze, zmenyDne, okamzikVPraze } = await import('../js/logika.js');
  over('hodiny: zaokrouhlí se celek, nikdy „60 min“', [239.6, 0, 59.7, 479.99, 125, null].map(formatHodiny),
    ['4 h 00 min', '0 h 00 min', '1 h 00 min', '8 h 00 min', '2 h 05 min', '0 h 00 min']);
  over('hodiny: záporné mají jedno mínus vpředu', [-30, -90.2, -0.2].map(formatHodiny), ['−0 h 30 min', '−1 h 30 min', '0 h 00 min']);
  over('den okamžiku podle Prahy, i těsně po půlnoci v zimě a v létě', [denVPraze('2026-12-22T23:30:00Z'), denVPraze('2026-07-01T22:15:00Z'), denVPraze('2026-12-22T22:59:00Z')],
    ['2026-12-23', '2026-07-02', '2026-12-22']);

  const den = '2026-12-10';
  const cas = (hhmm, d = den) => okamzikVPraze(d, hhmm);
  const u1 = { id: 'u1', osoba_id: 'J', den, prichod: '2026-12-10T07:13:42.000Z', odchod: '2026-12-10T11:00:05.000Z' };
  const u2 = { id: 'u2', osoba_id: 'J', den, prichod: cas('13:00'), odchod: cas('16:00') };
  const radek = (u, zmena = {}) => ({ u, den: u?.den || den, prichod: '', odchod: '', smazat: false,
    ...(u ? { prichod: '08:13', odchod: '12:00', ...(u === u2 ? { prichod: '13:00', odchod: '16:00' } : {}) } : {}), ...zmena });
  const co = (radky, volby = { dnes: '2026-12-23' }) => { const v = zmenyDne(radky, volby); return v.chyba ? [v.chyba, v.radek] : v.zmeny.map((z) => [z.akce, z.u?.id || null, z.prichod || null, z.odchod || null]); };
  over('úprava dne: beze změny není co ukládat', co([radek(u1), radek(u2)]), []);
  over('úprava dne: na příchod nikdo nesáhl, zůstane i se sekundami', co([radek(u1, { odchod: '12:30' })]), [['upravit', 'u1', u1.prichod, cas('12:30')]]);
  over('úprava dne: nový úsek a prázdný řádek navíc', co([radek(u1), radek(null, { prichod: '18:00', odchod: '19:00' }), radek(null)]), [['pridat', null, cas('18:00'), cas('19:00')]]);
  over('úprava dne: odchod po půlnoci je druhý den', co([radek(null, { prichod: '22:00', odchod: '01:30' })]), [['pridat', null, cas('22:00'), cas('01:30', '2026-12-11')]]);
  over('úprava dne: minulý den bez odchodu nejde', co([radek(null, { prichod: '08:00' })]), ['Vyplň i odchod, den už skončil.', 0]);
  over('úprava dne: dnes jde zapsat jen příchod', co([radek(null, { prichod: '08:00' })], { dnes: den, ted: Date.parse(cas('09:00')) }), [['pridat', null, cas('08:00'), null]]);
  over('úprava dne: starý úsek bez odchodu ostatním úpravám nevadí', co([radek({ ...u1, odchod: null }, { odchod: '' }), radek(u2, { odchod: '17:00' })]), [['upravit', 'u2', u2.prichod, cas('17:00')]]);
  over('úprava dne: chybí příchod', co([radek(u1), radek(null, { odchod: '19:00' })]), ['Vyplň čas příchodu.', 1]);
  over('úprava dne: dnes odchod před příchodem', co([radek(null, { prichod: '08:00', odchod: '07:00' })], { dnes: den, ted: Date.parse(cas('09:00')) }), ['Odchod je dřív než příchod.', 0]);
  over('úprava dne: čas v budoucnosti', co([radek(null, { prichod: '10:00' })], { dnes: den, ted: Date.parse(cas('09:00')) }), ['Čas nemůže být v budoucnosti.', 0]);
  over('úprava dne: křížící se časy ukáže u řádku, který se mění', co([radek(u1), radek(u2, { prichod: '11:30' })])[1], 1);
  over('úprava dne: smazaný úsek už nepřekáží', co([radek(u1, { smazat: true }), radek(u2, { prichod: '11:30' })]), [['smazat', 'u1', null, null], ['upravit', 'u2', cas('11:30'), u2.odchod]]);
  over('úprava dne: nejdelší úsek kvůli dotazu na překlep', zmenyDne([radek(null, { prichod: '08:00', odchod: '07:30' })], { dnes: '2026-12-23' }).nejdelsi, 23.5 * 60);
  over('úprava dne: úsek přes půlnoc beze změny zůstane', co([radek({ id: 'n', den, prichod: cas('22:00'), odchod: cas('02:00', '2026-12-11') }, { prichod: '22:00', odchod: '02:00' })]), []);
}

// ---------- Ohlasy z Instagramu a Facebooku (db/061) ----------
{
  const { roztridOhlasy, nazevOhlasu, claudePise, chybaOdpovedi, pocetNavrhu, pocetOhlasu, predChvili, vlastniOdpoved, zbyvaNaZpravu, zbyvaSlovy } = await import('../js/logika.js');
  const o = (id, stav, kdy, navic = {}) => ({ id, sit: 'ig', druh: 'komentar', stav, kdy, ...navic });
  const r = roztridOhlasy([o('a', 'novy', '2026-12-28T10:00:00Z'), o('b', 'odesila', '2026-12-28T11:00:00Z'), o('s', 'stary', '2026-10-01T10:00:00Z'),
    o('c', 'odpovezeno', '2026-12-20T10:00:00Z', { vyrizeno: '2026-12-21T10:00:00Z' }), o('d', 'jinde', '2026-12-27T10:00:00Z', { vyrizeno: '2026-12-27T11:00:00Z' })]);
  over('ohlasy: čekající od nejnovějšího, vyřízené podle vyřízení, staré nikde', [r.cekaji.map((x) => x.id), r.vyrizene.map((x) => x.id)], [['b', 'a'], ['d', 'c']]);
  over('ohlasy: zprávy', [nazevOhlasu({ sit: 'ig', druh: 'zprava' }), nazevOhlasu({ sit: 'fb', druh: 'zprava' })], ['Zpráva na Instagramu', 'Zpráva v Messengeru']);
  over('ohlasy: názvy', [nazevOhlasu({ sit: 'ig', druh: 'komentar' }), nazevOhlasu({ sit: 'fb', druh: 'recenze' }), pocetOhlasu(1), pocetOhlasu(3), pocetOhlasu(5)],
    ['Komentář na Instagramu', 'Recenze na Facebooku', '1 ohlas', '3 ohlasy', '5 ohlasů']);
  const ted = Date.parse('2026-12-28T12:00:00Z');
  const pred = (s) => new Date(ted - s * 1000).toISOString();
  over('Claude píše: jen chvíli, i když už minulé návrhy jsou', [{ navrh_od: pred(20) }, { navrh_od: pred(20), navrhy: ['x'] }, { navrh_od: pred(400) }, { navrh_od: pred(-3000) }, { navrhy: ['x'] }, {}]
    .map((x) => claudePise(x, ted)), [true, true, false, false, false, false]);
  over('vlastní odpověď je všechno kromě beze změny vybraného návrhu', ['', '  ', 'Díky!', ' Díky! ', 'Díky moc!', 'teplá voda'].map((t) => vlastniOdpoved({ navrhy: ['Díky!', 'a', 'b'] }, t)), [false, false, false, false, true, true]);
  over('počet návrhů', [pocetNavrhu(3), pocetNavrhu(5), vlastniOdpoved({ navrhy: null }, 'x')], ['3 návrhy', '5 návrhů', true]);
  const z = (h) => zbyvaNaZpravu({ druh: 'zprava', kdy: new Date(ted - h * 3600e3).toISOString() }, ted);
  over('zpráva: kolik zbývá z 24 hodin', [zbyvaSlovy(z(1)), zbyvaSlovy(z(23.5)), zbyvaSlovy(z(23.999)), z(25), zbyvaNaZpravu({ druh: 'komentar', kdy: 'x' }, ted)], ['23 h', '30 min', '1 min', 0, null]);
  over('zpráva v Instagramu nejvýš 1000 bajtů', [chybaOdpovedi('ě'.repeat(501), { druh: 'zprava', sit: 'ig' }), chybaOdpovedi('ě'.repeat(501), { druh: 'zprava', sit: 'fb' }), chybaOdpovedi('ě'.repeat(501), { druh: 'komentar', sit: 'ig' })].map(Boolean), [true, false, false]);
  over('odpověď: prázdná, nedoplněná a moc dlouhá neodejde', ['', ' ', 'Stojí [Doplň] Kč', 'x'.repeat(1001), 'Díky!'].map((x) => Boolean(chybaOdpovedi(x))), [true, true, true, true, false]);
  over('před chvílí', [pred(20), pred(180), pred(7300), pred(13 * 3600), pred(-60)].map((x) => predChvili(x, ted)), ['právě teď', 'před 3 min', 'před 2 h', null, null]);
}

console.log(chyb ? `Testy výpočtů: ${ok} v pořádku, ${chyb} chyb.` : `Testy výpočtů: ${ok} v pořádku, 0 chyb.`);
if (chyb) process.exitCode = 1;
