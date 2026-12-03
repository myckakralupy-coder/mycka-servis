// Test skriptu Google tabulek (google/trzby.gs.txt) bez Googlu: kód skriptu běží nad napodobeninou tabulky.
// Hlídá obousměrné propojení (Michal 3. 12.): co appka zapíše do listu měsíce, to skript po ruční úpravě přečte
// a pošle zpátky (stejná pole a stejné zápisy počtů jako v appce), mimo výčetku nic, jiný list nic.
// Použití: node test/test_google.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const koren = join(dirname(fileURLToPath(import.meta.url)), '..');
let ok = 0;
const chyby = [];
const over = (popis, je, ma) => {
  const a = JSON.stringify(je);
  const b = JSON.stringify(ma);
  if (a === b) ok++;
  else chyby.push(`✗ ${popis}\n   je:     ${a}\n   má být: ${b}`);
};

// ---------- Napodobenina tabulky ----------
const sloupec = (pismena) => [...pismena].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
function bunkyA1(a1) {
  const [od, doB] = a1.split(':');
  const p = (x) => { const m = /^([A-Z]+)(\d+)$/.exec(x); return [Number(m[2]), sloupec(m[1])]; };
  const [r1, c1] = p(od);
  const [r2, c2] = doB ? p(doB) : [r1, c1];
  return [r1, c1, r2 - r1 + 1, c2 - c1 + 1];
}
class List {
  constructor(jmeno, kniha) { this.jmeno = jmeno; this.kniha = kniha; this.b = new Map(); }
  getName() { return this.jmeno; }
  setName(j) { this.jmeno = j; }
  getIndex() { return this.kniha.listy.indexOf(this) + 1; }
  klic(r, c) { return `${r}:${c}`; }
  getRange(a, b, c, d) {
    const [r, s, nr, ns] = typeof a === 'string' ? bunkyA1(a) : [a, b, c ?? 1, d ?? 1];
    return new Rozsah(this, r, s, nr, ns);
  }
  getLastRow() { return Math.max(0, ...[...this.b.keys()].map((k) => Number(k.split(':')[0]))); }
  getMaxRows() { return Math.max(100, this.getLastRow()); }
  getMaxColumns() { return 26; }
  getProtections() { return []; }
  clear() { this.b.clear(); }
  clearConditionalFormatRules() {}
  setColumnWidth() {}
  setColumnWidths() {}
  protect() { return { setDescription: () => ({ setWarningOnly: () => {} }) }; }
}
class Rozsah {
  constructor(list, r, c, nr, nc) { Object.assign(this, { list, r, c, nr, nc }); }
  getRow() { return this.r; }
  getLastRow() { return this.r + this.nr - 1; }
  getColumn() { return this.c; }
  getSheet() { return this.list; }
  mrizka(f) { return Array.from({ length: this.nr }, (_, i) => Array.from({ length: this.nc }, (__, j) => f(this.r + i, this.c + j))); }
  setValues(m) { m.forEach((radek, i) => radek.forEach((v, j) => this.list.b.set(this.list.klic(this.r + i, this.c + j), v))); return this; }
  setValue(v) { this.list.b.set(this.list.klic(this.r, this.c), v); return this; }
  getFormulas() { return this.mrizka((r, c) => { const v = this.list.b.get(`${r}:${c}`); return typeof v === 'string' && v.startsWith('=') ? v : ''; }); }
  getValues() { return this.mrizka((r, c) => { const v = this.list.b.get(`${r}:${c}`); return v === undefined || (typeof v === 'string' && v.startsWith('=')) ? (v === undefined ? '' : 0) : v; }); }
  getValue() { return this.getValues()[0][0]; }
}
// vzhled a formáty: napodobenina jen vrací sama sebe
for (const f of ['breakApart', 'setFontWeight', 'setFontSize', 'setFontColor', 'setFontStyle', 'setBackground', 'setNumberFormat', 'setWrap']) {
  Rozsah.prototype[f] = function vzhled() { return this; };
}
class Kniha {
  constructor(id) { this.id = id; this.listy = []; }
  getId() { return this.id; }
  getName() { return 'Tržby'; }
  getSheetByName(j) { return this.listy.find((l) => l.jmeno === j) || null; }
  getSheets() { return this.listy; }
  insertSheet(j) { const l = new List(j, this); this.listy.push(l); return l; }
  deleteSheet(l) { this.listy = this.listy.filter((x) => x !== l); }
  setActiveSheet() {}
  moveActiveSheet() {}
}

// ---------- Skript s doplněnými hodnotami (jako ho kopíruje appka) a napodobený Google ----------
const KLIC = 'tajny-klic-google-0123456789abcdef';
const kniha = new Kniha('tabulka-2026');
const odeslane = [];
const spoustece = [];
const google = {
  SpreadsheetApp: { openById: () => kniha, create: () => kniha, flush: () => {}, ProtectionType: { SHEET: 'SHEET' } },
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty: () => {}, getProperties: () => ({}) }) },
  LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
  Utilities: { formatDate: () => '3. 12. 2026 14:00' },
  ContentService: { createTextOutput: (t) => ({ setMimeType: () => t }), MimeType: { JSON: 'json' } },
  Logger: { log: () => {} },
  ScriptApp: {
    getProjectTriggers: () => spoustece.map((s) => ({ getHandlerFunction: () => s.fn, getTriggerSourceId: () => s.id })),
    newTrigger: (fn) => ({ forSpreadsheet: (id) => ({ onEdit: () => ({ create: () => spoustece.push({ fn, id }) }) }) }),
  },
  UrlFetchApp: {
    fetch: (url, o) => {
      odeslane.push({ url, hlavicky: o.headers, telo: JSON.parse(o.payload) });
      return { getResponseCode: () => 200, getContentText: () => '{"ok":true,"zmena":true}' };
    },
  },
};
const sablona = readFileSync(join(koren, 'google/trzby.gs.txt'), 'utf8');
over('šablona má místa pro klíč, tabulky i databázi', ["const KLIC = '__KLIC__'", 'const TABULKY = __TABULKY__;', 'const SUPABASE = __SUPABASE__;'].every((x) => sablona.includes(x)), true);
const kod = sablona.replace("'__KLIC__'", `'${KLIC}'`)
  .replace('__TABULKY__', JSON.stringify({ mesice: { 2026: 'tabulka-2026' }, srovnani: '', rozdeleni: '' }))
  .replace('__SUPABASE__', JSON.stringify({ url: 'https://db.test/', klic: 'sb_publishable_test' }));
const skript = new Function(...Object.keys(google), `${kod}\nreturn { zapisMesic, ctiVycetku, priUprave, zapnoutObousmerne, doPost };`)(...Object.values(google));

// ---------- Appka zapíše měsíc ----------
const vstup = {
  bankovky: { 100: '47+4+44', 200: '12', 500: '', 1000: '3', 2000: '', 5000: '' },
  trezor: { 10: { pocet: '120+30', kasa: '20', menicka: '' }, 20: { pocet: '80', kasa: '', menicka: '10' }, 50: { pocet: '15', kasa: '', menicka: '' } },
  vysavace: { 10: { pocet: '40', kasa: '5' }, 20: { pocet: '22', kasa: '' }, 50: { pocet: '', kasa: '' } },
  terminal: '1500',
  drobne: { 100: { kasa: '1', trezor: '', vysavace: '', poskozene: '' }, 200: { kasa: '', trezor: '', vysavace: '', poskozene: '' },
    500: { kasa: '', trezor: '', vysavace: '', poskozene: '2' } },
  pocitadla: { cash: '125000', karty: '84000', vysavace_cash: '', vysavace_karty: '3200', flotily: '4100' },
  kasy: { kasa1: { soucet: '4200', utraty: '300', chybelo: '-50' }, kasa2: { soucet: '', utraty: '', chybelo: '' } },
  zasobniky: { 20: '150', 50: '40' },
  poznamka: 'Výměna drobných v pondělí',
  rozdeleni: { rucne: '1000' },
};
skript.zapisMesic(kniha, { rok: 2026, mesic: 11, vstup, naklady: [{ datum: '2026-11-05', druh: 'obsluha', popis: 'Výplata', komu: 'Radek', castka: '1150+1100' }], vysledek: {} }, []);
const list = kniha.getSheetByName('Listopad');
const { rozdeleni: _r, ...vycetka } = vstup;
const serad = (x) => (x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, serad(x[k])])) : x);
over('co appka zapíše, skript přečte stejně (bez rozdělení – to je jen v appce)', serad(skript.ctiVycetku(list)), serad(vycetka));
over('list měsíce už není zamčený a říká, že jde upravovat', String(list.getRange('H1').getValue()).includes('můžeš měnit tady i v appce'), true);

// ---------- Ruční úprava v tabulce → appka ----------
const uprava = (a1) => ({ range: list.getRange(a1), source: kniha });
list.getRange('B6').setValue('=12+3');   // 200 Kč: 12+3
list.getRange('B47').setValue(4300);    // kasa 1 součet
list.getRange('C49').setValue('=-20');  // kasa 2 chybělo
skript.priUprave(uprava('B6'));
over('úprava výčetky se pošle do appky (funkce trzba_z_google s klíčem, rok a měsíc)', odeslane.length === 1 && odeslane[0].url === 'https://db.test/rest/v1/rpc/trzba_z_google'
  && odeslane[0].hlavicky.apikey === 'sb_publishable_test' && odeslane[0].telo.p_klic === KLIC && odeslane[0].telo.p_rok === 2026 && odeslane[0].telo.p_mesic === 11, true);
const poslano = odeslane[0]?.telo.p_vstup || {};
over('poslaná čísla jako v appce', [poslano.bankovky?.[200], poslano.bankovky?.[100], poslano.kasy?.kasa1.soucet, poslano.kasy?.kasa2.chybelo],
  ['12+3', '47+4+44', '4300', '-20']);
over('v tabulce je vidět, že odešlo', String(list.getRange('H1').getValue()).startsWith('Výčetka poslaná do appky'), true);
const rPozn = [...list.b.entries()].find(([, v]) => v === 'POZNÁMKA')[0].split(':')[0];
list.getRange(`A${Number(rPozn) + 1}`).setValue('Opraveno v tabulce');
skript.priUprave(uprava(`A${Number(rPozn) + 1}`));
over('poznámka se pošle taky', odeslane.at(-1).telo.p_vstup.poznamka, 'Opraveno v tabulce');
const pred = odeslane.length;
skript.priUprave(uprava('I5'));     // souhrn vpravo
skript.priUprave(uprava('F59'));    // náklady
over('úprava souhrnu ani nákladů do appky nejde', odeslane.length, pred);
const jiny = kniha.insertSheet('Poznámky');
skript.priUprave({ range: jiny.getRange('B6'), source: kniha });
over('jiný list než měsíc nic', odeslane.length, pred);
const cizi = kniha.insertSheet('Prosinec');
cizi.getRange('A3').setValue('Něco jiného');
skript.priUprave({ range: cizi.getRange('B6'), source: kniha });
over('list s jiným rozložením (starý Excel) se nepošle', odeslane.length, pred);

// ---------- Zapnutí a test spojení ----------
over('zapnoutObousmerne založí spouštěč pro tabulku roku', [skript.zapnoutObousmerne().startsWith('Obousměrné propojení je zapnuté'), spoustece], [true, [{ fn: 'priUprave', id: 'tabulka-2026' }]]);
skript.zapnoutObousmerne();
over('podruhé se spouštěč nezdvojí', spoustece.length, 1);
const test = JSON.parse(skript.doPost({ postData: { contents: JSON.stringify({ klic: KLIC, akce: 'test' }) } }));
over('test spojení hlásí verzi skriptu a obousměrné propojení', [test.ok, test.verze, test.obousmerne], [true, 2, true]);

console.log(`Testy Google tabulek: ${ok} v pořádku, ${chyby.length} chyb.`);
if (chyby.length) { console.log(chyby.join('\n')); process.exit(1); }
