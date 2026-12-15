// Archiv faktur (Michal 15. 12. 2026): čtení jakékoli faktury bez AI (supabase/functions/faktury/faktura.js), párování
// plateb a podezřelosti (js/naklady.js), skript Gmailu (google/faktury.gs.txt) nad napodobeninou a celá funkce přes Deno.
// Všechny faktury, jména i účty jsou vymyšlené. Použití: node test/test_faktury.mjs
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { radkyFaktury, radkyZHolehoTextu, ctiObecnouFakturu, castka, najdiDatum, platneIco, bezDiakritiky } from '../supabase/functions/faktury/faktura.js';
import { klicDokladu, pocitaSe, rozborFaktur, nakladyPoMesicich, nalezyFaktur, cerstvyNalez } from '../js/naklady.js';

const koren = join(dirname(fileURLToPath(import.meta.url)), '..');
let ok = 0;
const chyby = [];
const over = (popis, je, ma) => {
  const [a, b] = [JSON.stringify(je), JSON.stringify(ma)];
  if (a === b) ok += 1; else chyby.push(`✗ ${popis}\n   je:     ${a}\n   má být: ${b}`);
};

// ---------- Čísla, data, IČO ----------
over('částky v různých zápisech', ['25 890,19 Kč', '12 000.00 CZK', '€74.00', '- 1 636,37', '1.234.567,80', '1,234.50', '12.345', 'kus', ''].map(castka), [25890.19, 12000, 74, -1636.37, 1234567.8, 1234.5, 12345, null, null]);
over('data v různých zápisech', ['30.11.2099', '1. 2. 2099', '2099.11.27', '2099-01-05', '01.06.26', 'November 28, 2099', '99.99.2099', 'bez data'].map(najdiDatum),
  ['2099-11-30', '2099-02-01', '2099-11-27', '2099-01-05', '2026-06-01', '2099-11-28', null, null]);
over('kontrolní číslice IČO', ['12345679', '12345678', '00000000', '1234567'].map(platneIco), [true, false, false, false]);
over('bez diakritiky má stejnou délku', bezDiakritiky('Příliš žluťoučký KŮŇ').length, 'Příliš žluťoučký KŮŇ'.length);

// ---------- Faktura z PDF: kousky s polohou ----------
const k = (y, x, s) => ({ s, x, y, w: s.length * 4.6 });
const kousky = (seznam) => seznam.flatMap(([y, ...casti]) => casti.map(([x, s]) => k(y, x, s)));
const NASE = '17757100';
const FAKTURA = [
  [800, [40, 'Hadice Test s.r.o.'], [330, 'FAKTURA - DAŇOVÝ DOKLAD č. 2099001']],
  [780, [40, 'Dodavatel:'], [330, 'Odběratel:']], [768, [40, 'Hadice Test s.r.o.'], [330, 'Wash Technology 1 s.r.o.']],
  [756, [40, 'IČO: 12345679'], [330, `IČO: ${NASE}`]], [744, [40, 'DIČ: CZ12345679']],
  [720, [40, 'Číslo účtu:'], [120, '123456789 / 0100'], [330, 'Variabilní symbol:'], [450, '2099001']],
  [708, [330, 'Datum vystavení:'], [450, '05.04.2099']], [696, [330, 'Datum splatnosti:'], [450, '19.04.2099']], [684, [330, 'Datum uskutečnění plnění:'], [450, '31.03.2099']],
  [650, [40, 'Označení dodávky'], [280, 'Množství'], [340, 'J. cena'], [420, 'Cena'], [470, '% DPH'], [500, 'DPH'], [540, 'Celkem']],
  [635, [40, 'Hadice vysokotlaká 5 m'], [280, '2'], [310, 'ks'], [340, '500,00'], [420, '1 000,00'], [470, '21 %'], [500, '210,00'], [540, '1 210,00']],
  [623, [40, 'Doprava'], [280, '1'], [340, '100,00'], [420, '100,00'], [470, '21 %'], [500, '21,00'], [540, '121,00']],
  [600, [40, 'Součet položek'], [420, '1 100,00'], [500, '231,00'], [540, '1 331,00']],
  [580, [40, 'CELKEM K ÚHRADĚ'], [540, '1 331,00']],
];
const cti = (seznam, volby = {}) => ctiObecnouFakturu(radkyFaktury(kousky(seznam)), { vlastniIco: NASE, ...volby });
let f = cti(FAKTURA);
over('hlavička faktury', [f.druh, f.cislo, f.ico, f.klic, f.dic, f.dodavatel, f.vs, f.ucet, f.vystaveno, f.splatnost, f.plneni, f.obdobi, f.mena],
  ['faktura', '2099001', '12345679', '12345679', 'CZ12345679', 'Hadice Test s.r.o.', '2099001', '123456789/0100', '2099-04-05', '2099-04-19', '2099-03-31', '2099-03-01', 'CZK']);
over('částky, DPH a jistota', [f.zaklad, f.dph, f.celkem, f.k_uhrade, f.jistota, f.polozkySedi, f.chyby], [1100, 231, 1331, 1331, 'vysoka', true, []]);
over('položky', f.polozky.map((p) => [p.nazev, p.mnozstvi, p.jednotka, p.cena_j, p.zaklad, p.sazba, p.celkem]), [['Hadice vysokotlaká 5 m', 2, 'ks', 500, 1000, 21, 1210], ['Doprava', 1, null, 100, 100, 21, 121]]);
over('zpřeházené kousky dají totéž', ctiObecnouFakturu(radkyFaktury(kousky(FAKTURA).map((x, i) => ({ ...x, y: x.y + ((i % 3) - 1) * 0.7 })).reverse()), { vlastniIco: NASE }).celkem, 1331);

over('zaplaceno zálohou: k úhradě 0, náklad je celá částka', (({ celkem, k_uhrade, zaplaceno }) => [celkem, k_uhrade, zaplaceno])(cti([...FAKTURA.filter(([y]) => y !== 580), [590, [40, 'Uhrazené zálohy'], [540, '-1 331,00']], [580, [40, 'Celkem k úhradě'], [540, '0,00 Kč']]])), [1331, 0, true]);
over('zálohová faktura se pozná', cti(FAKTURA.map((r) => (r[0] === 800 ? [800, [330, 'ZÁLOHOVÁ FAKTURA č. 2099001']] : r))).druh, 'zaloha');
over('opravný doklad se pozná', cti([[820, [330, 'OPRAVNÝ DAŇOVÝ DOKLAD']], ...FAKTURA]).druh, 'dobropis');
f = cti([[800, [330, 'FAKTURA č. 2099500']], [780, [40, 'DODAVATEL'], [330, 'ODBĚRATEL']], [768, [40, 'Wash Technology 1 s.r.o.'], [330, 'Zákazník Test s.r.o.']], [756, [40, 'IČO'], [200, NASE], [330, 'IČO'], [500, '12345679']], [700, [330, 'Datum vystavení'], [450, '05.04.2099']], [600, [40, 'Celkem k úhradě'], [540, '2 000,00']]]);
over('vydaná faktura není náklad', [f.druh, f.ico], ['vydana', '12345679']);
over('překlep v našem IČO appka ohlásí', cti(FAKTURA.map((r) => (r[0] === 756 ? [756, [40, 'IČO: 12345679'], [330, 'IČO: 177571001']] : r))).upozorneni, ['Na faktuře je špatně naše IČO: 177571001 místo 17757100.']);
over('dohoda není faktura', cti([[800, [40, 'Dohoda o provedení práce']], [780, [40, 'Odměna bude vyplacena na účet, faktura se nevystavuje.']]]).druh, 'jine');
f = cti([[800, [40, 'Invoice']], [790, [40, 'Invoice number'], [120, 'AB12 0007']], [780, [40, 'Date of issue'], [120, 'November 28, 2099']], [770, [40, 'Test Software, Limited'], [300, 'Bill to']], [760, [40, 'IE VAT IE1234567AB']], [700, [40, 'Description'], [400, 'Qty'], [440, 'Unit price'], [550, 'Amount']],
  [690, [40, 'Program Plus'], [400, '1'], [440, '€18.00'], [550, '€18.00']], [650, [300, 'Total'], [550, '€18.00']], [640, [300, 'Amount due'], [550, '€18.00']], [600, [40, 'Reverse charge applies']]]);
over('zahraniční faktura v eurech', [f.cislo, f.klic, f.dodavatel, f.mena, f.celkem, f.dph, f.vystaveno, f.preneseni, f.chyby], ['AB12-0007', 'IE1234567AB', 'Test Software, Limited', 'EUR', 18, 0, '2099-11-28', true, []]);
f = ctiObecnouFakturu(radkyZHolehoTextu('FAKTURA - DOKLAD č. 209911\nDodavatel:\nJana Uklízečka\nIČO: 12345679\nneplátce DPH\nČíslo účtu: 115-1234567890/0100\nDatum vystavení: 01.12.2099\nCELKEM K ÚHRADĚ\n43 400 Kč'), { vlastniIco: NASE, zeSkenu: true, predmet: 'Faktura listopad 2099' });
over('text z fotky: částka na dalším řádku, měsíc z předmětu e-mailu', [f.cislo, f.ico, f.ucet, f.celkem, f.dph, f.obdobi], ['209911', '12345679', '115-1234567890/0100', 43400, 0, '2099-11-01']);

// ---------- Platby a náklady ----------
const F = (id, o) => ({ id, doklad: id, dodavatel: 'A', druh: 'faktura', cislo: `2099${id}`, vs: null, ucet: '1/0100', vystaveno: '2099-04-05', splatnost: '2099-04-19', obdobi: '2099-04-01', mesicu: 1, mena: 'CZK', kurz: 1, zaklad_kc: 1000, celkem_kc: 1210, k_uhrade: 1210, stav: 'ok', chyby: [], upozorneni: [], polozky: [], zaplaceno: false, ...o });
const dodavatele = [{ klic: 'A', nazev: 'Hadice Test', kategorie: 'servis', ucty: ['1/0100'], hledat: ['hadice'] }, { klic: 'N', nazev: 'Nájem Test', kategorie: 'najem', ucty: ['2/0300'], pravidelne: true }, { klic: 'platba:dph', nazev: 'DPH', kategorie: 'neni_naklad', ucty: ['7/0710'] }];
const faktury = [
  F('101', {}), F('102', { vystaveno: '2099-05-05', splatnost: '2099-05-19', obdobi: '2099-05-01' }), F('103', { vystaveno: '2099-05-20', splatnost: '2099-06-01', obdobi: '2099-05-01', celkem_kc: 605, k_uhrade: 605, zaklad_kc: 500 }),
  F('104', { druh: 'zaloha', vystaveno: '2099-05-25', celkem_kc: 2420, k_uhrade: 2420, zaklad_kc: 2000 }), F('105', { vystaveno: '2099-06-02', splatnost: '2099-06-02', obdobi: '2099-06-01', celkem_kc: 2420, k_uhrade: 0, zaklad_kc: 2000 }),
  F('106', { dodavatel: 'N', ucet: '2/0300', vystaveno: '2099-06-01', splatnost: '2099-06-10', obdobi: '2099-06-01', celkem_kc: 45000, k_uhrade: 45000, zaklad_kc: 37190.08 }),
  F('107', { mesicu: 12, vystaveno: '2099-06-01', splatnost: '2099-06-30', obdobi: '2099-06-01', celkem_kc: 1200, k_uhrade: 1200, zaklad_kc: 1200 }), F('108', { druh: 'vydana' }),
];
let idp = 0;
const P = (datum, castkaKc, o = {}) => { idp += 1; return { id: idp, datum, castka: -castkaKc, typ: 'Okamžitá odchozí platba', protiucet: null, vs: null, ...o }; };
const pohyby = [P('2099-04-10', 1210, { vs: '2099101' }), P('2099-05-12', 1210, { vs: '2099102', protiucet: '1/0100' }), P('2099-05-18', 1210, { vs: '2099102', protiucet: '1/0100' }), P('2099-05-26', 2420, { protiucet: '1/0100' }),
  P('2099-06-05', 333, { typ: 'Platba kartou', vs: '7790', komentar: 'Nákup: HADICE ESHOP, Praha, CZ' }), P('2099-06-20', 50000, { protiucet: '7/0710', vs: NASE }), P('2099-06-21', 999, {}), { id: 99, datum: '2099-06-22', castka: 5000, typ: 'Příjem' }];
const ucet = { historie_od: '2099-04-01', stazeno_do: '2099-06-25' };
const r = rozborFaktur({ faktury, pohyby, dodavatele, ucet, dnes: '2099-06-25' });
const stav = Object.fromEntries(r.faktury.map((x) => [x.id, x.platba.stav]));
over('stav zaplacení', stav, { 101: 'zaplaceno', 102: 'dvakrat', 103: 'po_splatnosti', 104: 'zaplaceno', 105: 'zaplaceno', 106: 'po_splatnosti', 107: 'ceka', 108: 'neplati_se' });
over('před stažením účtu se nehádá', rozborFaktur({ faktury: [F('1', {})], pohyby: [], dodavatele, ucet: { historie_od: '2099-06-01' }, dnes: '2099-06-25' }).faktury[0].platba.stav, 'nevim');
over('záloha se nepočítá, když přišla konečná faktura; vydaná nikdy', [pocitaSe(faktury[3], faktury), pocitaSe(faktury[3], [faktury[3]]), pocitaSe(faktury[7], faktury)], [false, true, false]);
over('platby bez faktury zařazené podle účtu a textu', r.bezFaktury.map((p) => [p.nazev, p.kategorie]), [['Hadice Test', 'servis'], ['DPH', 'neni_naklad'], ['Okamžitá odchozí platba', 'nezarazeno']]);
const mesice = nakladyPoMesicich({ faktury: r.faktury, bezFaktury: r.bezFaktury, hotovost: [{ id: 'h', rok: 2099, mesic: 6, druh: 'obsluha', castka: '800+200', komu: 'Petr' }] });
over('náklady za červen: bez DPH, bez převodů, pojištění rozpočítané', mesice.find((m) => m.mesic === '2099-06-01').kat, { servis: 2433, najem: 37190.08, nezarazeno: 999, lide: 1000 });
over('rozpočítaná faktura běží dál', mesice.find((m) => m.mesic === '2100-05-01').celkem, 100);
const nalezy = nalezyFaktur(r, { dnes: '2099-06-25' });
over('podezřelosti: dvojí platba, po splatnosti, nezařazená platba', ['dvakrat:102', 'splatnost:103', 'splatnost:106'].map((x) => nalezy.find((n) => n.klic === x)?.uroven), ['cervena', 'cervena', 'cervena']);
const zmeny = rozborFaktur({ dodavatele, ucet, pohyby: [P('2099-06-03', 1210, { vs: '2099203', protiucet: '9/0800' })], dnes: '2099-06-25', faktury: [
  F('201', { polozky: [{ nazev: 'Sůl 25 kg', mnozstvi: 10, jednotka: 'ks', cena_j: 100 }], zaplaceno: true, vystaveno: '2099-03-05' }), F('202', { zaplaceno: true, vystaveno: '2099-04-05' }),
  F('203', { vystaveno: '2099-06-01', ucet: '9/0800', polozky: [{ nazev: 'Sůl 25 kg', mnozstvi: 10, jednotka: 'ks', cena_j: 130 }] })] });
const n2 = nalezyFaktur(zmeny, { dnes: '2099-06-25' });
over('zdražená položka a změněný účet dodavatele', [n2.find((n) => n.klic.startsWith('cena:203'))?.kc, n2.find((n) => n.klic === 'ucet:203')?.uroven], [300, 'cervena']);
over('u zaplacené faktury na jiný účet radí ověřit, jestli peníze došly; u nezaplacené ověřit předem', [/opravdu změnil/.test(n2.find((n) => n.klic === 'ucet:203').text),
  /Než zaplatíš/.test(nalezyFaktur(rozborFaktur({ dodavatele, ucet, pohyby: [], dnes: '2099-06-25', faktury: [F('301', { zaplaceno: true, vystaveno: '2099-04-05' }), F('302', { vystaveno: '2099-06-01', splatnost: '2099-07-01', ucet: '9/0800' })] }), { dnes: '2099-06-25' }).find((n) => n.klic === 'ucet:302').text)], [true, true]);
over('nezaplacená faktura je čerstvá, i když je za dávný měsíc; zdražení z dávna už ne', [cerstvyNalez(nalezyFaktur(rozborFaktur({ dodavatele, ucet, pohyby: [], dnes: '2099-06-25', faktury: [F('401', { vystaveno: '2099-04-12', splatnost: '2099-04-20', obdobi: '2099-03-01' })] }), { dnes: '2099-06-25' }).find((n) => n.klic === 'splatnost:401'), '2099-06-25'),
  cerstvyNalez({ obdobi: '2099-03-01' }, '2099-06-25')], [true, false]);
over('klíč dokladu', [klicDokladu('1', ' 20 99/ab '), klicDokladu(null, '5')], ['1|2099/AB', '?|5']);

// ---------- Skript Gmailu nad napodobeninou ----------
const sablona = readFileSync(join(koren, 'google/faktury.gs.txt'), 'utf8');
over('šablona má místa pro klíč a adresu', ["const KLIC = '__KLIC__';", "const ADRESA = '__ADRESA__';"].every((x) => sablona.includes(x)), true);
over('v šabloně není žádná cizí e-mailová adresa', /[\w.-]+@[\w.-]+\.[a-z]{2,}/i.test(sablona.replace(/myckakralupy@gmail\.com/g, '')), false);
over('skript e-maily nemaže ani neposílá', ['moveToTrash', '.trash', 'sendEmail', 'GmailApp.send', 'deleteLabel', 'markRead', 'MailApp', '.reply', '.forward', 'DriveApp'].filter((x) => sablona.includes(x)), []);
const KLIC = `mkv_${'ab'.repeat(32)}`;
const ADRESA = 'https://db.test/functions/v1/faktury';
const kod = sablona.replace("'__KLIC__'", `'${KLIC}'`).replace("'__ADRESA__'", `'${ADRESA}'`);
const JA = 'mycka@test.cz';
function gmail({ zpravy, appka, drive = true, odkazy = {} }) {
  const stitky = new Map(); const spoustece = []; const pamet = new Map(); const poslano = []; const hledano = [];
  const blob = (obsah) => ({ getBytes: () => [...Buffer.from(obsah)], copyBlob: () => blob(obsah) });
  const vlakna = zpravy.map((z) => {
    const moje = new Set();
    const zprava = { getId: () => z.id, getFrom: () => z.od || 'Dodavatel <Faktury@dodavatel.test>', getTo: () => z.komu || JA, getDate: () => new Date(z.kdy || '2099-04-06T08:00:00Z'), getSubject: () => z.predmet || '', getPlainBody: () => z.text || '', getBody: () => z.text || '',
      getAttachments: () => (z.prilohy || []).map(([nazev, obsah, velikost]) => ({ getName: () => nazev, getContentType: () => 'application/octet-stream', getSize: () => velikost || obsah.length, copyBlob: () => blob(obsah) })) };
    return { getMessages: () => [zprava], addLabel: (l) => moje.add(l.getName()), _stitky: moje, _prilohy: Boolean(z.prilohy) };
  });
  const g = {
    GmailApp: { search: (q, start) => { hledano.push(q); return start ? [] : vlakna.filter((v) => v._prilohy === q.startsWith('has:attachment')); }, getUserLabelByName: (n) => stitky.get(n) || null, createLabel: (n) => { const l = { getName: () => n }; stitky.set(n, l); return l; } },
    UrlFetchApp: { fetch: (url, o) => {
      if (url !== ADRESA) { const x = odkazy[url]; return { getResponseCode: () => (x ? 200 : 404), getBlob: () => blob(x || ''), getContentText: () => x || '' }; }
      const telo = JSON.parse(o.payload); poslano.push(telo); const v = appka(telo, o);
      return { getResponseCode: () => v.kod || 200, getContentText: () => JSON.stringify(v.telo || v) };
    } },
    Utilities: { base64Encode: (b) => Buffer.from(b).toString('base64'), formatDate: () => '2099-06-25' },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    Session: { getEffectiveUser: () => ({ getEmail: () => JA }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (x) => pamet.get(x) ?? null, setProperty: (x, v) => pamet.set(x, v), deleteProperty: (x) => pamet.delete(x), deleteAllProperties: () => pamet.clear() }) },
    ScriptApp: { getProjectTriggers: () => spoustece.map((s) => ({ getHandlerFunction: () => s.fn, _s: s })), deleteTrigger: (t) => spoustece.splice(spoustece.indexOf(t._s), 1),
      newTrigger: (fn) => ({ timeBased: () => ({ everyHours: (hod) => ({ create: () => spoustece.push({ fn, hod }) }), after: (ms) => ({ create: () => spoustece.push({ fn, ms }) }) }) }) },
    Drive: drive ? { Files: { create: (n) => ({ id: 'dok', ...n }), remove: () => { g._smazano = (g._smazano || 0) + 1; } } } : undefined,
    DocumentApp: { openById: () => ({ getBody: () => ({ getText: () => 'FAKTURA č. 209904 …' }) }) }, Logger: { log: () => {} },
  };
  return { g, vlakna, poslano, spoustece, hledano, pamet };
}
const spust = (m, fn, k2 = kod) => new Function(...Object.keys(m.g), `${k2}\nreturn ${fn}();`)(...Object.values(m.g));
const mam = new Set();
const appka = (t) => {
  if (t.akce === 'nove') return { nove: t.ids.filter((x) => !mam.has(x)) };
  if (t.akce === 'preskocit') { t.ids.forEach((x) => mam.add(x)); return { ok: true }; }
  if (t.posledni !== false) mam.add(t.zprava.id);
  return { ok: true, vysledky: t.soubory.length ? t.soubory.map((s) => ({ nazev: s.nazev, stav: s.nazev === 'sken.pdf' && !s.text ? 'ocr' : 'zapsano' })) : [{ nazev: 'odkaz', stav: 'zapsano' }] };
};
let m = gmail({ appka, odkazy: { 'https://app.fakturoid.cz/test/p/x/2099-1.pdf': '%PDF-z-odkazu' }, zpravy: [
  { id: 'm1', predmet: 'Faktura 1', kdy: '2099-05-01T08:00:00Z', prilohy: [['Faktura.pdf', '%PDF-1'], ['Faktura.isdoc', '<Invoice'], ['logo.png', 'x', 4000]] },
  { id: 'm2', predmet: 'Faktura duben', kdy: '2099-04-01T08:00:00Z', prilohy: [['IMG_1.jpg', 'fotka', 900000]] },
  { id: 'm3', predmet: 'Fotky z dovolené', prilohy: [['IMG_2.jpg', 'moře', 900000]] },
  { id: 'm4', predmet: 'Re: Faktura', od: `Já <${JA}>`, komu: 'nekdo@test.cz', prilohy: [['Faktura.pdf', '%PDF-odeslana']] },
  { id: 'm5', predmet: 'Sken', prilohy: [['sken.pdf', '%PDF-sken']] },
  { id: 'm6', predmet: 'Faktura č. 2099-1', text: 'Odkaz https://app.fakturoid.cz/test/p/x/2099-1' }, { id: 'm7', predmet: 'Faktura č. 5', text: 'https://firma.ucetnictvi.uol.cz/p/n/abc?locale=cs' }] });
let v = spust(m, 'nastavit');
over('nastavení: spouštěč každou hodinu a hned celá pošta', [m.spoustece, v.emailu, v.zapsano, v.preskoceno, v.chyb, v.zbyva], [[{ fn: 'zkontrolovat', hod: 1 }], 6, 6, 1, 0, 0]);
over('hledá přílohy i odkazy od začátku roku 2025', m.hledano.map((q) => q.includes('after:2025/01/01')), [true, true]);
const zpravy = m.poslano.filter((t) => t.zprava);
over('nejstarší napřed, bez odeslaných a bez cizích fotek, logo ne', zpravy.map((t) => [t.zprava.id, t.soubory.map((s) => s.nazev)]), [['m2', ['IMG_1.jpg']], ['m5', ['sken.pdf']], ['m5', ['sken.pdf']], ['m6', ['Faktura z odkazu.pdf']], ['m7', []], ['m1', ['Faktura.pdf', 'Faktura.isdoc']]]);
over('fotka jde rovnou s textem, sken napodruhé, pracovní dokument se smaže', [Boolean(zpravy[0].soubory[0].text), zpravy[1].soubory[0].text ?? null, Boolean(zpravy[2].soubory[0].text), m.g._smazano], [true, null, true, 2]);
over('odkaz bez PDF pošle text e-mailu', [zpravy[4].zprava.odkaz, Boolean(zpravy[4].zprava.text)], ['https://firma.ucetnictvi.uol.cz/p/n/abc?locale=cs', true]);
over('vlákno s fakturou má štítek', m.vlakna.map((x) => [...x._stitky].length), [1, 1, 0, 0, 1, 1, 1]);
m.poslano.length = 0; m.hledano.length = 0;
v = spust(m, 'zkontrolovat');
over('podruhé už jen posledních 14 dní a nic znovu neposílá', [m.hledano.every((q) => q.includes('newer_than:14d')), m.poslano.length, v.emailu], [true, 1, 0]);
spust(m, 'vypnout');
over('vypnout zruší spouštěč', m.spoustece, []);

m = gmail({ zpravy: [{ id: 'x1', predmet: 'Faktura', prilohy: [['a.pdf', '%PDF']] }], appka: (t) => (t.akce === 'nove' ? { nove: t.ids } : t.akce ? { ok: true } : { kod: 503, telo: { message: 'nedostupné' } }) });
for (let i = 0; i < 3; i += 1) v = spust(m, 'zkontrolovat');
over('když e-mail ani napotřetí nejde, appka se to dozví a skript jde dál', [v.chyb, m.poslano.filter((t) => t.akce === 'preskocit').map((t) => [t.ids, t.chyba])], [1, [[['x1'], 'Appka neodpověděla (503): nedostupné']]]);
const chybaZ = (fn) => { try { fn(); return null; } catch (e) { return e.message; } };
over('neplatný klíč: srozumitelná chyba', chybaZ(() => spust(gmail({ zpravy: [{ id: 'x', prilohy: [['a.pdf', '%PDF']] }], appka: () => ({ kod: 401, telo: {} }) }), 'zkontrolovat')), 'Appka klíč nepřijala – vytvoř v appce nový a zkopíruj skript znovu.');
over('šablona bez klíče nic nepošle', chybaZ(() => spust(gmail({ zpravy: [], appka }), 'zkontrolovat', sablona)), 'Skript nemá klíč – zkopíruj ho z appky znovu (Správa → Nastavení → Faktury z e-mailu).');

// ---------- Celá funkce přes Deno (když je po ruce) ----------
if (spawnSync('deno', ['--version']).status === 0) {
  const d = spawnSync('deno', ['run', '--quiet', '--no-check', '--node-modules-dir=none', '--allow-env', '--allow-read', join(koren, 'test/test_faktury_funkce.ts')], { encoding: 'utf8', timeout: 180000 });
  process.stdout.write(d.stdout || '');
  if (d.status !== 0) chyby.push(`✗ funkce faktury: ${(d.stdout + d.stderr).slice(-800)}`);
} else console.log('(Deno není, funkce faktury se nezkoušela)');

for (const c of chyby) console.log(c);
console.log(`Testy faktur: ${ok} v pořádku, ${chyby.length} chyb.`);
if (chyby.length) process.exitCode = 1;
