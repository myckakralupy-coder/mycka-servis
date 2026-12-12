// Test vyúčtování energií (Michal 12. 12. 2026): čtení faktury z textu PDF (supabase/functions/vyuctovani/cteni.js)
// a skript Gmailu (google/vyuctovani.gs.txt) nad napodobeninou Gmailu a appky.
// Faktura je vymyšlená, ve stejném rozložení jako PDF z POHODY (skutečné faktury do repozitáře nepatří).
// Použití: node test/test_vyuctovani.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { radkyZTextu, cislo, druhPolozky, ctiFakturu, kontrolaFaktury } from '../supabase/functions/vyuctovani/cteni.js';

const koren = join(dirname(fileURLToPath(import.meta.url)), '..');
let ok = 0;
const chyby = [];
const over = (popis, je, ma) => {
  const a = JSON.stringify(je);
  const b = JSON.stringify(ma);
  if (a === b) ok++;
  else chyby.push(`✗ ${popis}\n   je:     ${a}\n   má být: ${b}`);
};

// ---------- Vymyšlená faktura: kousky textu s polohou jako z pdf.js ----------
const k = (y, x, s) => ({ s, x, y, w: s.length * 5 });
const radky = (seznam) => seznam.flatMap(([y, ...casti]) => casti.map(([x, s]) => k(y, x, s)));
const ZAHLAVI = [
  [801, [28, 'Dodavatel Test s.r.o.'], [332, 'FAKTURA - DAŇOVÝ DOKLAD č. 2099001']],
  [783, [43, 'Dodavatel:'], [326, 'Variabilní symbol:'], [518, '2099001']],
  [770, [43, 'Dodavatel Test s.r.o.'], [326, 'Konstantní symbol:'], [533, '0308']],
  [735, [326, 'Odběratel:'], [403, 'IČ:'], [513, '87654321']],
  [719, [43, 'IČ: 12345678']],
  [591, [43, 'Datum vystavení:'], [250, '05.04.2099']],
  [579, [43, 'Datum splatnosti:'], [250, '19.04.2099']],
  [567, [43, 'Datum uskutečnění plnění:'], [250, '31.03.2099']],
  [528, [43, 'Označení dodávky'], [192, 'Množství'], [277, 'J.cena'], [313, 'Sleva'], [378, 'Cena %DPH'], [472, 'DPH'], [514, 'Kč Celkem']],
];
const ENERGIE = [
  ...ZAHLAVI,
  [505, [43, 'Fakturujeme Vám za přenechání elektrické energie a za spotřebu vody za období 03/2099']],
  [489, [43, 'přenechání elektřiny'], [206, '1 000'], [227, 'kwh'], [282, '6,500'], [364, '6 500,00'], [411, '21%'], [460, '1 365,00'], [520, '7 865,00']],
  [478, [43, 'pronájem, správu a technickou obsluhu'], [220, '1'], [272, '2 000,00'], [368, '2 000,00'], [411, '21%'], [467, '420,00'], [524, '2 420,00']],
  [467, [43, 'el. zařízení']],
  [457, [43, 'říční voda'], [212, '100'], [227, 'm3'], [278, '12,000'], [368, '1 200,00'], [411, '12%'], [467, '144,00'], [524, '1 344,00']],
  [445, [43, 'pronájem rozvodů vody a služby za'], [220, '1'], [278, '150,00'], [374, '150,00'], [411, '21%'], [471, '31,50'], [530, '181,50']],
  [434, [43, 'odběrné místo']],
  [424, [43, 'teplo'], [216, '5'], [227, 'GJ'], [278, '600,00'], [368, '3 000,00'], [411, '21%'], [467, '630,00'], [524, '3 630,00']],
  [398, [43, 'Součet položek'], [364, '12 850,00'], [460, '2 590,50'], [520, '15 440,50']],
  [388, [43, 'Zaokrouhlení'], [536, '0,50']],
  [372, [43, 'CELKEM K ÚHRADĚ'], [509, '15 441,00']],
  [178, [150, 'Rekapitulace DPH v Kč:'], [332, 'Základ v Kč'], [380, 'Sazba'], [433, 'DPH v Kč'], [480, 'Celkem s DPH v Kč']],
  [155, [347, '1 200,00'], [389, '12%'], [445, '144,00'], [524, '1 344,00']],
];

over('čísla', [cislo('12 345,67'), cislo('-0,38'), cislo('1 000'), cislo('kwh'), cislo('')], [12345.67, -0.38, 1000, null, null]);
over('druh položky', ['přenechání elektřiny', 'pronájem, správu a technickou obsluhu el. zařízení', 'říční voda', 'pronájem rozvodů vody a služby za odběrné místo', 'teplo', 'nájem nebytových prostor']
  .map((n) => druhPolozky(n)), ['elektrina', 'elektrina_sprava', 'voda', 'voda_sprava', 'teplo', 'ostatni']);

// pdf.js dává kousky v libovolném pořadí a y se u kousků jednoho řádku liší o zlomky
const zamichane = radky(ENERGIE).map((x, i) => ({ ...x, y: x.y + ((i % 3) - 1) * 0.6 })).reverse();
const f = ctiFakturu(radkyZTextu(zamichane));
over('hlavička faktury', [f.cislo, f.dodavatel, f.ic_dodavatele, f.vystaveno, f.splatnost, f.plneni, f.obdobi, f.energie],
  ['2099001', 'Dodavatel Test s.r.o.', '12345678', '2099-04-05', '2099-04-19', '2099-03-31', '2099-03-01', true]);
over('položky (víceřádkové názvy spojené)', f.polozky.map((p) => [p.nazev, p.mnozstvi, p.jednotka, p.cena_j, p.zaklad, p.sazba, p.dph, p.celkem, p.druh]), [
  ['přenechání elektřiny', 1000, 'kWh', 6.5, 6500, 21, 1365, 7865, 'elektrina'],
  ['pronájem, správu a technickou obsluhu el. zařízení', 1, null, 2000, 2000, 21, 420, 2420, 'elektrina_sprava'],
  ['říční voda', 100, 'm³', 12, 1200, 12, 144, 1344, 'voda'],
  ['pronájem rozvodů vody a služby za odběrné místo', 1, null, 150, 150, 21, 31.5, 181.5, 'voda_sprava'],
  ['teplo', 5, 'GJ', 600, 3000, 21, 630, 3630, 'teplo'],
]);
over('součty a k úhradě', [f.zaklad_kc, f.dph_kc, f.celkem_kc, f.zaokrouhleni_kc, f.k_uhrade_kc], [12850, 2590.5, 15440.5, 0.5, 15441]);
over('souhrn podle druhů', f.souhrn, { elektrina_kwh: 1000, elektrina_kc: 6500, elektrina_sprava_kc: 2000, voda_m3: 100, voda_kc: 1200, voda_sprava_kc: 150,
  teplo_gj: 5, teplo_kc: 3000, ostatni_kc: null });
over('kontrola celé faktury', kontrolaFaktury(f), []);

// chybějící řádek položky → kontrola to pozná (nic se nezapíše napůl)
const bezVody = ctiFakturu(radkyZTextu(radky(ENERGIE.filter(([y]) => y !== 457))));
over('neúplná faktura neprojde kontrolou', kontrolaFaktury(bezVody), ['základ položek 11650 ≠ 12850', 'celkem položek 14096.5 ≠ 15440.5']);
// nájem: není za energie
const najem = ctiFakturu(radkyZTextu(radky([...ZAHLAVI.map((r) => (r[0] === 801 ? [801, [28, 'Dodavatel Test s.r.o.'], [332, 'FAKTURA - DAŇOVÝ DOKLAD č. 2099002']] : r)),
  [505, [43, 'Fakturujeme Vám nájemné za období 04/2099']],
  [489, [43, 'nájem nebytových prostor'], [220, '1'], [272, '30 000,00'], [364, '30 000,00'], [411, '21%'], [460, '6 300,00'], [520, '36 300,00']],
  [398, [43, 'Součet položek'], [364, '30 000,00'], [460, '6 300,00'], [520, '36 300,00']],
  [372, [43, 'CELKEM K ÚHRADĚ'], [509, '36 300,00']]])));
over('nájem se pozná (není za energie)', [najem.cislo, najem.energie, najem.obdobi, najem.souhrn.ostatni_kc, kontrolaFaktury(najem)], ['2099002', false, '2099-04-01', 30000, []]);

// ---------- Skript Gmailu nad napodobeninou ----------
const sablona = readFileSync(join(koren, 'google/vyuctovani.gs.txt'), 'utf8');
over('šablona má místa pro klíč, adresu a odesílatele', ["const KLIC = '__KLIC__';", "const ADRESA = '__ADRESA__';", "const OD = '__OD__';"].every((x) => sablona.includes(x)), true);
over('v šabloně není žádná cizí e-mailová adresa (adresu pronajímatele vloží appka z databáze)',
  /[\w.-]+@[\w.-]+\.[a-z]{2,}/i.test(sablona.replace(/myckakralupy@gmail\.com/g, '')), false);
over('skript nic nemaže ani neposílá e-maily', ['moveToTrash', '.trash', 'sendEmail', 'GmailApp.send', 'deleteLabel', 'markRead', 'MailApp'].filter((x) => sablona.includes(x)), []);
const KLIC = `mkv_${'ab'.repeat(32)}`;
const ADRESA = 'https://db.test/functions/v1/vyuctovani';

function gmail({ odpoved }) {
  const stitky = new Map();
  const poslano = [];
  const spoustece = [];
  const zprava = (id, od, datum, prilohy) => ({
    getId: () => id, getFrom: () => od, getDate: () => new Date(datum),
    getAttachments: () => prilohy.map(([nazev, typ, obsah]) => ({
      getName: () => nazev, getContentType: () => typ, getSize: () => obsah.length, getBytes: () => [...Buffer.from(obsah)],
    })),
  });
  const vlakno = (id, zpravy) => {
    const moje = new Set();
    return { id, getMessages: () => zpravy, getLabels: () => [...moje].map((n) => ({ getName: () => n })), addLabel: (l) => moje.add(l.getName()),
      getLastMessageDate: () => zpravy[zpravy.length - 1].getDate(), _stitky: moje };
  };
  const vlakna = [
    vlakno('t2', [zprava('m2', 'Dodavatel Test <Faktury@Dodavatel.test>', '2099-05-06T08:00:00Z', [['Faktura_2099002.pdf', 'application/pdf', '%PDF-najem']])]),
    vlakno('t1', [zprava('m1', 'Dodavatel Test <Faktury@Dodavatel.test>', '2099-04-06T08:00:00Z', [['Faktura_2099001.pdf', 'application/pdf', '%PDF-energie'], ['logo.png', 'image/png', 'PNG']]),
      zprava('m1b', 'Michal <myckakralupy@gmail.com>', '2099-04-07T08:00:00Z', [['Faktura_2099001.pdf', 'application/pdf', '%PDF-preposlano']])]),
    vlakno('t3', [zprava('m3', 'Dodavatel Test <Faktury@Dodavatel.test>', '2099-06-06T08:00:00Z', [['Faktura_2099003.pdf', 'application/pdf', '%PDF-necitelne']])]),
  ];
  const g = {
    GmailApp: {
      search: (q, start) => { g._hledano = q; return start ? [] : vlakna; },
      getUserLabelByName: (n) => stitky.get(n) || null,
      createLabel: (n) => { const l = { getName: () => n }; stitky.set(n, l); return l; },
    },
    UrlFetchApp: {
      fetch: (url, o) => {
        poslano.push({ url, hlavicka: o.headers.Authorization, telo: JSON.parse(o.payload) });
        const r = odpoved(JSON.parse(o.payload));
        return { getResponseCode: () => r.kod, getContentText: () => JSON.stringify(r.telo) };
      },
    },
    Utilities: { base64Encode: (b) => Buffer.from(b).toString('base64') },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    ScriptApp: {
      getProjectTriggers: () => spoustece.map((s) => ({ getHandlerFunction: () => s.fn, _s: s })),
      deleteTrigger: (t) => spoustece.splice(spoustece.indexOf(t._s), 1),
      newTrigger: (fn) => ({ timeBased: () => ({ everyHours: (hod) => ({ create: () => spoustece.push({ fn, hod }) }) }) }),
    },
    Logger: { log: () => {} },
  };
  return { g, vlakna, poslano, spoustece };
}
const spust = (kod, g, fn) => new Function(...Object.keys(g), `${kod}\nreturn ${fn}();`)(...Object.values(g));
const kod = sablona.replace("'__KLIC__'", `'${KLIC}'`).replace("'__ADRESA__'", `'${ADRESA}'`).replace("'__OD__'", "'faktury@dodavatel.test'");
const appka = (telo) => ({ kod: 200, telo: { ok: true, vysledky: telo.soubory.map((s) => {
  const obsah = Buffer.from(s.pdf, 'base64').toString();
  if (obsah === '%PDF-energie') return { nazev: s.nazev, stav: 'zapsano', cislo: '2099001', obdobi: '2099-03-01' };
  if (obsah === '%PDF-najem') return { nazev: s.nazev, stav: 'preskoceno', cislo: '2099002' };
  return { nazev: s.nazev, stav: 'chyba', zprava: 'Fakturu se nepodařilo přečíst celou' };
}) } });

let m = gmail({ odpoved: appka });
let v = spust(kod, m.g, 'nastavit');
over('nastavení: kontrola každou hodinu a hned i zpětně celá pošta', [m.spoustece, v.vlaken, v.souboru, v.zapsano, v.preskoceno, v.chyb],
  [[{ fn: 'zkontrolovat', hod: 1 }], 3, 3, 1, 1, 1]);
over('hledá jen poštu od pronajímatele s PDF', m.g._hledano, 'from:faktury@dodavatel.test has:attachment filename:pdf');
over('posílá jen PDF od pronajímatele (ne logo, ne přeposlané), nejstarší napřed, s klíčem', m.poslano.map((p) => [p.url, p.hlavicka, p.telo.soubory.map((s) => [s.nazev, s.email_id, s.prijato])]), [
  [ADRESA, `Bearer ${KLIC}`, [['Faktura_2099001.pdf', 'm1', '2099-04-06T08:00:00.000Z']]],
  [ADRESA, `Bearer ${KLIC}`, [['Faktura_2099002.pdf', 'm2', '2099-05-06T08:00:00.000Z']]],
  [ADRESA, `Bearer ${KLIC}`, [['Faktura_2099003.pdf', 'm3', '2099-06-06T08:00:00.000Z']]],
]);
over('štítky: hotové vlákno a nepřečtené zvlášť', m.vlakna.map((x) => [x.id, [...x._stitky]]),
  [['t2', ['Myčka/Vyúčtování']], ['t1', ['Myčka/Vyúčtování']], ['t3', ['Myčka/Vyúčtování – nepřečteno']]]);
v = spust(kod, m.g, 'zkontrolovat');
over('podruhé nic znovu neposílá', [v.vlaken, m.poslano.length], [0, 3]);
spust(kod, m.g, 'nastavit');
over('nastavit podruhé nezdvojí spouštěč', m.spoustece, [{ fn: 'zkontrolovat', hod: 1 }]);
spust(kod, m.g, 'vypnout');
over('vypnout zruší spouštěč', m.spoustece, []);

m = gmail({ odpoved: () => ({ kod: 503, telo: { message: 'nedostupné' } }) });
let chyba = null;
try { spust(kod, m.g, 'zkontrolovat'); } catch (e) { chyba = e.message; }
over('výpadek appky: chyba a vlákno bez štítku (zkusí se příští hodinu)', [chyba, m.vlakna.map((x) => x._stitky.size)], ['Appka neodpověděla (503): nedostupné', [0, 0, 0]]);
m = gmail({ odpoved: () => ({ kod: 401, telo: { message: 'Neplatný klíč.' } }) });
try { spust(kod, m.g, 'zkontrolovat'); } catch (e) { chyba = e.message; }
over('neplatný klíč: srozumitelná chyba', chyba, 'Appka klíč nepřijala – vytvoř v appce nový a zkopíruj skript znovu.');
try { spust(sablona, gmail({ odpoved: appka }).g, 'zkontrolovat'); chyba = null; } catch (e) { chyba = e.message; }
over('šablona bez klíče nic nepošle', chyba, 'Skript nemá klíč – zkopíruj ho z appky znovu (Správa → Nastavení → Vyúčtování energií).');
try { spust(sablona.replace("'__KLIC__'", `'${KLIC}'`).replace("'__ADRESA__'", `'${ADRESA}'`), gmail({ odpoved: appka }).g, 'zkontrolovat'); chyba = null; } catch (e) { chyba = e.message; }
over('bez odesílatele nic nehledá', chyba, 'Skript neví, od koho faktury chodí – zkopíruj ho z appky znovu.');

for (const c of chyby) console.log(c);
console.log(`Testy vyúčtování: ${ok} v pořádku, ${chyby.length} chyb.`);
if (chyby.length) process.exitCode = 1;
