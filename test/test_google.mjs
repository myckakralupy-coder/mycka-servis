// Test skriptu Google tabulek (google/trzby.gs.txt) bez Googlu: kód skriptu běží nad napodobeninou tabulky.
// Hlídá obousměrné propojení (Michal 3. 12.): co appka zapíše do listu měsíce, to skript po ruční úpravě přečte
// a pošle zpátky (stejná pole a stejné zápisy počtů jako v appce) – výčetku, náklady (upravené, nové, vymazané
// i smazané řádky) a v Rozdělení financí „tržbu minus náklad“ a odečet. Jiný list a cizí rozložení nic.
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
  constructor(jmeno, kniha) { this.jmeno = jmeno; this.kniha = kniha; this.b = new Map(); this.p = new Map(); }
  posun(od, o) {   // řádky od `od` posune o `o` (vložení +1, smazání −1); poznámky jdou s buňkami jako v Google
    for (const m of [this.b, this.p]) {
      const nove = [...m.entries()].flatMap(([k, v]) => {
        const [r, c] = k.split(':').map(Number);
        if (o < 0 && r === od) return [];
        return [[`${r >= od + (o < 0 ? 1 : 0) ? r + o : r}:${c}`, v]];
      });
      m.clear();
      nove.forEach(([k, v]) => m.set(k, v));
    }
  }
  insertRowBefore(r) { this.posun(r, 1); }
  deleteRow(r) { this.posun(r, -1); }
  clearNotes() { this.p.clear(); }
  getLastColumn() { return Math.max(0, ...[...this.b.keys()].map((k) => Number(k.split(':')[1]))); }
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
  getLastColumn() { return this.c + this.nc - 1; }
  getNotes() { return this.mrizka((r, c) => this.list.p.get(`${r}:${c}`) || ''); }
  getNote() { return this.getNotes()[0][0]; }
  setNote(t) { this.mrizka((r, c) => (t ? this.list.p.set(`${r}:${c}`, t) : this.list.p.delete(`${r}:${c}`))); return this; }
  setNotes(m) { m.forEach((radek, i) => radek.forEach((t, j) => (t ? this.list.p.set(`${this.r + i}:${this.c + j}`, t) : this.list.p.delete(`${this.r + i}:${this.c + j}`)))); return this; }
  getFormula() { return this.getFormulas()[0][0]; }
  setFormula(f) { return this.setValue(f); }
  setDataValidation(p) { this.list.nabidky = [...(this.list.nabidky || []), [this.r, this.c, this.nr, p]]; return this; }
  clearDataValidations() { return this; }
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
  constructor(id) { this.id = id; this.listy = []; this.toasty = []; }
  getSpreadsheetTimeZone() { return 'Europe/Prague'; }
  getActiveSheet() { return this.aktivni; }
  toast(t) { this.toasty.push(t); }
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
let porucha = null;   // { kod, text }: appka odpoví chybou
let noveId = 0;
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const builder = () => {
  const b = { requireValueInList: (seznam) => { b.seznam = seznam; return b; }, setAllowInvalid: () => b, build: () => ({ seznam: b.seznam }) };
  return b;
};
const google = {
  SpreadsheetApp: { openById: () => kniha, create: () => kniha, flush: () => {}, ProtectionType: { SHEET: 'SHEET' }, newDataValidation: builder },
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty: () => {}, getProperties: () => ({}) }) },
  LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
  Utilities: {
    formatDate: (d, tz, f) => (f === 'yyyy-MM-dd'
      ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : '3. 12. 2026 14:00'),
  },
  ContentService: { createTextOutput: (t) => ({ setMimeType: () => t }), MimeType: { JSON: 'json' } },
  Logger: { log: () => {} },
  ScriptApp: {
    getProjectTriggers: () => spoustece.map((s) => ({ getHandlerFunction: () => s.fn, getTriggerSourceId: () => s.id })),
    newTrigger: (fn) => ({
      forSpreadsheet: (id) => ({
        onEdit: () => ({ create: () => spoustece.push({ fn, id, druh: 'upravy' }) }),
        onChange: () => ({ create: () => spoustece.push({ fn, id, druh: 'zmeny' }) }),
      }),
    }),
  },
  UrlFetchApp: {
    fetch: (url, o) => {
      const telo = JSON.parse(o.payload);
      odeslane.push({ url, hlavicky: o.headers, telo });
      if (porucha) return { getResponseCode: () => porucha.kod, getContentText: () => porucha.text };
      const odpoved = url.endsWith('/naklady_z_google')
        ? { ok: true, nove: telo.p_polozky.filter((x) => !x.id).map((x) => ({ radek: x.radek, id: uuid(++noveId) })), smazano: telo.p_smazat.length }
        : { ok: true, zmena: true };
      return { getResponseCode: () => 200, getContentText: () => JSON.stringify(odpoved) };
    },
  },
};
const sablona = readFileSync(join(koren, 'google/trzby.gs.txt'), 'utf8');
over('šablona má místa pro klíč, tabulky i databázi', ["const KLIC = '__KLIC__'", 'const TABULKY = __TABULKY__;', 'const SUPABASE = __SUPABASE__;'].every((x) => sablona.includes(x)), true);
const kod = sablona.replace("'__KLIC__'", `'${KLIC}'`)
  .replace('__TABULKY__', JSON.stringify({ mesice: { 2026: 'tabulka-2026' }, srovnani: '', rozdeleni: 'tabulka-rozdeleni' }))
  .replace('__SUPABASE__', JSON.stringify({ url: 'https://db.test/', klic: 'sb_publishable_test' }));
const skript = new Function(...Object.keys(google), `${kod}\nreturn { zapisMesic, ctiVycetku, ctiNaklady, priUprave, priZmene, priUpraveRozdeleni, zapnoutObousmerne, doPost };`)(...Object.values(google));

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
const ID_VYPLATA = '11111111-1111-4111-8111-111111111111';
const ID_HADICE = '22222222-2222-4222-8222-222222222222';
skript.zapisMesic(kniha, { rok: 2026, mesic: 11, vstup, vysledek: {}, naklady: [
  { id: ID_VYPLATA, datum: '2026-11-05', druh: 'obsluha', popis: 'Výplata', komu: 'Radek', castka: '1150+1100' },
  { id: ID_HADICE, datum: '2026-11-12', druh: 'mimoradne', popis: 'Hadice', komu: 'Michal', castka: '890', zeSvych: true },
] }, []);
const list = kniha.getSheetByName('Listopad');
const { rozdeleni: _r, ...vycetka } = vstup;
const serad = (x) => (x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, serad(x[k])])) : x);
over('co appka zapíše, skript přečte stejně (bez rozdělení – to je jen v appce)', serad(skript.ctiVycetku(list)), serad(vycetka));
over('list měsíce už není zamčený a říká, že jde upravovat', String(list.getRange('H1').getValue()).includes('výčetku i náklady můžeš měnit tady i v appce'), true);
over('u nákladů je jejich id z appky a nadpis ví, které náklady tabulka zná',
  [list.getRange('A59').getNote(), list.getRange('A60').getNote(), list.getRange('A57').getNote()], [`id:${ID_VYPLATA}`, `id:${ID_HADICE}`, `ids:${ID_VYPLATA},${ID_HADICE}`]);
over('součet nákladů sečte i řádky vložené nad „Náklady celkem“', [list.getRange('A61').getValue(), list.getRange('F61').getFormula(), list.getRange('I13').getFormula()],
  ['Náklady celkem', '=SUM(F59:INDEX(F:F,ROW()-1))', '=SUMIF(B59:B61,"Vratky zákazníkům",F59:F61)']);
over('u druhu nákladu je nabídka', (list.nabidky || []).map(([r, c, n, x]) => [r, c, n, x.seznam.length]), [[59, 2, 2, 5]]);
over('náklady skript přečte stejně, jak je appka zapsala', skript.ctiNaklady(list, 'Europe/Prague').radky.map(({ radek, chyba, ...x }) => x), [
  { id: ID_VYPLATA, datum: '2026-11-05', druh: 'obsluha', popis: 'Výplata', komu: 'Radek', castka: '1150+1100', ze_svych: false, proplaceno: null },
  { id: ID_HADICE, datum: '2026-11-12', druh: 'mimoradne', popis: 'Hadice', komu: 'Michal', castka: '890', ze_svych: true, proplaceno: null },
]);

// ---------- Ruční úprava v tabulce → appka ----------
const uprava = (a1) => ({ range: list.getRange(a1), source: kniha });
list.getRange('B6').setValue('=12+3');   // 200 Kč: 12+3
list.getRange('B47').setValue(4300);    // kasa 1 součet
list.getRange('C49').setValue('=-20');  // kasa 2 chybělo
skript.priUprave(uprava('B6'));
over('úprava výčetky se pošle do appky (funkce trzba_z_google s klíčem, rok a měsíc)', odeslane.length === 1 && odeslane[0].url === 'https://db.test/rest/v1/rpc/trzba_z_google'
  && odeslane[0].hlavicky.apikey === 'sb_publishable_test' && odeslane[0].telo.p_klic === KLIC && odeslane[0].telo.p_rok === 2026 && odeslane[0].telo.p_mesic === 11, true);
over('pošle se jen změněná buňka, zápisem jako v appce', odeslane[0]?.telo.p_vstup, { bankovky: { 200: '12+3' } });
over('v tabulce je vidět, že odešlo', String(list.getRange('H1').getValue()).startsWith('Do appky poslané (výčetka)'), true);
over('výčetka nepošle náklady', odeslane.length, 1);
skript.priUprave(uprava('B47'));
skript.priUprave(uprava('C49'));
over('další úpravy: zase jen to, co se změnilo (i záporné „chybělo“)', odeslane.slice(1).map((x) => x.telo.p_vstup),
  [{ kasy: { kasa1: { soucet: '4300' } } }, { kasy: { kasa2: { chybelo: '-20' } } }]);
list.getRange('B37:B38').setValues([[126000], ['=84000+500']]);
skript.priUprave(uprava('B37:B38'));
over('vložení víc buněk najednou', odeslane.at(-1).telo.p_vstup, { pocitadla: { cash: '126000', karty: '84000+500' } });
const rPozn = [...list.b.entries()].find(([, v]) => v === 'POZNÁMKA')[0].split(':')[0];
list.getRange(`A${Number(rPozn) + 1}`).setValue('Opraveno v tabulce');
skript.priUprave(uprava(`A${Number(rPozn) + 1}`));
over('poznámka se pošle taky', odeslane.at(-1).telo.p_vstup.poznamka, 'Opraveno v tabulce');
const pred = odeslane.length;
skript.priUprave(uprava('I5'));     // souhrn vpravo
over('úprava souhrnu do appky nejde', odeslane.length, pred);
const jiny = kniha.insertSheet('Poznámky');
skript.priUprave({ range: jiny.getRange('B6'), source: kniha });
over('jiný list než měsíc nic', odeslane.length, pred);
const cizi = kniha.insertSheet('Prosinec');
cizi.getRange('A3').setValue('Něco jiného');
skript.priUprave({ range: cizi.getRange('B6'), source: kniha });
over('list s jiným rozložením (starý Excel) se nepošle a skript do něj nic nepíše', [odeslane.length, cizi.getRange('H1').getValue()], [pred, '']);
skript.zapisMesic(kniha, { rok: 2026, mesic: 10, vstup, naklady: [], vysledek: {} }, []);
const rijen = kniha.getSheetByName('Říjen');
rijen.insertRowBefore(10);
skript.priUprave({ range: rijen.getRange('B6'), source: kniha });
over('list z appky s vloženým řádkem ve výčetce: nic se nepošle, v tabulce je proč', [odeslane.length, String(rijen.getRange('H1').getValue()).startsWith('⚠️ Ve výčetce přibyl nebo zmizel řádek')], [pred, true]);

// ---------- Náklady v tabulce → appka ----------
const naklady = () => odeslane.filter((x) => x.url.endsWith('/naklady_z_google'));
list.getRange('F59').setValue('=1150+1100+100');
skript.priUprave(uprava('F59'));
over('upravený náklad se pošle s id (jen ten řádek)', naklady().map((x) => [x.telo.p_rok, x.telo.p_mesic, x.telo.p_polozky.map((n) => [n.radek, n.id, n.castka, n.datum]), x.telo.p_smazat]),
  [[2026, 11, [[59, ID_VYPLATA, '1150+1100+100', '2026-11-05']], []]]);
list.getRange('E60').setValue('ze svého, proplaceno 7. 12. 2026');
skript.priUprave(uprava('E60'));
over('„ze svého, proplaceno“ jako v appce', [naklady().at(-1).telo.p_polozky[0].ze_svych, naklady().at(-1).telo.p_polozky[0].proplaceno], [true, '2026-12-07']);
over('v tabulce je vidět, že náklady odešly', String(list.getRange('H1').getValue()).startsWith('Do appky poslané (náklady)'), true);

// nový řádek nad „Náklady celkem“: pošle se, až má částku; pak dostane id
list.insertRowBefore(61);
let n = naklady().length;
list.getRange('A61').setValue(new Date(2026, 10, 20));
skript.priUprave(uprava('A61'));
list.getRange('B61').setValue('Režie');
skript.priUprave(uprava('B61'));
over('rozepsaný nový náklad bez částky se ještě nepošle, tabulka řekne proč', [naklady().length, list.getRange('H1').getValue()], [n, 'Náklad na řádku 61: doplň částku, pak se pošle do appky.']);
list.getRange('F61').setValue(450);
skript.priUprave(uprava('F61'));
const novy = naklady().at(-1)?.telo.p_polozky[0];
over('nový náklad se pošle bez id', [novy?.radek, novy?.id, novy?.druh, novy?.castka, novy?.datum, novy?.ze_svych], [61, null, 'rezie', '450', '2026-11-20', false]);
const ID_NOVY = uuid(noveId);
over('id nového nákladu z appky si tabulka zapíše', [list.getRange('A61').getNote(), list.getRange('A57').getNote()], [`id:${ID_NOVY}`, `ids:${ID_VYPLATA},${ID_HADICE},${ID_NOVY}`]);
list.getRange('C61').setValue('Šampon');
skript.priUprave(uprava('C61'));
over('další úprava nového řádku už jde k jeho id (nezaloží ho znovu)', [naklady().at(-1).telo.p_polozky.map((x) => [x.id, x.popis]), noveId], [[[ID_NOVY, 'Šampon']], 1]);

// zkopírovaný řádek (i s poznámkou) = nový náklad
list.insertRowBefore(62);
['A', 'B', 'C', 'D', 'E', 'F'].forEach((c) => list.getRange(`${c}62`).setValue(list.getRange(`${c}59`).getFormula() || list.b.get(`59:${sloupec(c)}`) || ''));
list.getRange('A62').setNote(list.getRange('A59').getNote());
skript.priUprave({ range: list.getRange('A62:F62'), source: kniha });
over('zkopírovaný řádek se založí jako nový náklad', [naklady().at(-1).telo.p_polozky.map((x) => [x.radek, x.id, x.castka]), list.getRange('A62').getNote()],
  [[[62, null, '1150+1100+100']], `id:${uuid(noveId)}`]);

// vymazaný řádek = smazat náklad v appce
const ID_KOPIE = uuid(noveId);
['B', 'C', 'D', 'E', 'F'].forEach((c) => list.getRange(`${c}62`).setValue(''));
list.getRange('A62').setValue('');
skript.priUprave({ range: list.getRange('A62:F62'), source: kniha });
over('vymazaný řádek nákladu se v appce smaže', [naklady().at(-1).telo.p_polozky, naklady().at(-1).telo.p_smazat, list.getRange('A62').getNote()], [[], [ID_KOPIE], '']);
over('tabulka smazaný náklad zapomene', list.getRange('A57').getNote(), `ids:${ID_VYPLATA},${ID_HADICE},${ID_NOVY}`);

// smazaný řádek (Smazat řádek) = smazat náklad v appce
kniha.aktivni = list;
list.deleteRow(60);
skript.priZmene({ changeType: 'REMOVE_ROW', source: kniha });
over('smazaný řádek nákladu se v appce smaže', [naklady().at(-1).telo.p_polozky, naklady().at(-1).telo.p_smazat], [[], [ID_HADICE]]);
over('a tabulka ho zapomene', list.getRange('A57').getNote(), `ids:${ID_VYPLATA},${ID_NOVY}`);
n = naklady().length;
skript.priZmene({ changeType: 'REMOVE_ROW', source: kniha });
skript.priZmene({ changeType: 'INSERT_ROW', source: kniha });
over('podruhé už nic nemaže, vložený řádek taky ne', naklady().length, n);
kniha.aktivni = rijen;
skript.priZmene({ changeType: 'REMOVE_ROW', source: kniha });
over('smazaný řádek v listu s rozbitým rozložením nic nepošle', naklady().length, n);
kniha.aktivni = list;

// nesmyslná částka a chyba appky: nic se nezapíše, tabulka řekne proč
list.getRange('F59').setValue('tisíc');
skript.priUprave(uprava('F59'));
over('nesmyslná částka se nepošle', [naklady().length, String(list.getRange('H1').getValue())],
  [n, '⚠️ Do appky se nepodařilo poslat: Náklad na řádku 59: částka musí být číslo (nebo součet jako 1150+1100).']);
list.getRange('F59').setValue(1150);
porucha = { kod: 400, text: '{"message":"Špatný klíč Google tabulek."}' };
skript.priUprave(uprava('F59'));
porucha = null;
over('chyba appky je vidět v tabulce', list.getRange('H1').getValue(), '⚠️ Do appky se nepodařilo poslat: appka odpověděla 400: Špatný klíč Google tabulek.');

// ---------- Rozdělení financí → appka ----------
const rozd = new Kniha('tabulka-rozdeleni');
const rl = rozd.insertSheet('2026');
rl.getRange('A2:E2').setValues([['Měsíc', 'Tržba minus náklad', '15 %', 'Michal', 'Radek']]);
['Leden', 'Únor', 'Březen', 'Duben', 'Květen', 'Červen', 'Červenec', 'Srpen', 'Září', 'Říjen', 'Listopad', 'Prosinec'].forEach((m, i) => rl.getRange(`A${3 + i}`).setValue(m));
rl.getRange('B13').setValue(52000);
rl.getRange('C13').setFormula('=B13*0.15-300');
const zRozdeleni = () => odeslane.filter((x) => x.url.endsWith('/trzba_z_google') && x.telo.p_vstup.rozdeleni);
const upravR = (a1) => skript.priUpraveRozdeleni({ range: rl.getRange(a1), source: rozd });
upravR('B13');
over('tržba minus náklad z Rozdělení financí jde do appky k měsíci', zRozdeleni().map((x) => [x.telo.p_rok, x.telo.p_mesic, x.telo.p_vstup]), [[2026, 11, { rozdeleni: { zaklad: '52000' } }]]);
over('a tabulka potvrdí, že odešlo', rozd.toasty, ['Rozdělení (Listopad) je v appce ✓']);
rl.getRange('C13').setFormula('=B13*0.15-500');
upravR('C13');
over('odečet ze vzorce 15 %', zRozdeleni().at(-1).telo.p_vstup, { rozdeleni: { odecet: '500' } });
rl.getRange('C13').setValue(7000);
upravR('C13');
over('číslo místo vzorce se nepošle, poznámka řekne proč', [zRozdeleni().length, String(rl.getRange('C13').getNote()).startsWith('⚠️ Do appky se odečet posílá jen ze vzorce =B13*0.15')], [2, true]);
rl.getRange('C13').setFormula('=B13*0.15');
upravR('C13');
over('vzorec bez odečtu = odečet smazat a upozornění zmizí', [zRozdeleni().at(-1).telo.p_vstup, rl.getRange('C13').getNote()], [{ rozdeleni: { odecet: '' } }, '']);
rl.getRange('B13').setValue('abc');
upravR('B13');
over('text místo částky se nepošle', [zRozdeleni().length, String(rl.getRange('B13').getNote()).startsWith('⚠️')], [3, true]);
rl.getRange('B13').setValue('');
upravR('B13');
over('smazaná částka = zpátky podle pravidla appky', zRozdeleni().at(-1).telo.p_vstup, { rozdeleni: { zaklad: '' } });
rl.getRange('B12:C13').setValues([[48000, '=B12*0.15-100'], [51000, '=B13*0.15']]);
upravR('B12:C13');
over('úprava víc měsíců najednou', zRozdeleni().slice(-2).map((x) => [x.telo.p_mesic, x.telo.p_vstup.rozdeleni]),
  [[10, { zaklad: '48000', odecet: '100' }], [11, { zaklad: '51000', odecet: '' }]]);
n = zRozdeleni().length;
upravR('D13');
upravR('A2');
skript.priUpraveRozdeleni({ range: rozd.insertSheet('Poznámky').getRange('B13'), source: rozd });
over('podíly, nadpisy a jiné listy se neposílají', zRozdeleni().length, n);

// ---------- Zapnutí a test spojení ----------
let test = JSON.parse(skript.doPost({ postData: { contents: JSON.stringify({ klic: KLIC, akce: 'test' }) } }));
over('bez spouštěčů test spojení hlásí, že obousměrné propojení ještě není zapnuté', [test.ok, test.obousmerne], [true, false]);
over('zapnoutObousmerne založí spouštěče pro tabulku roku i Rozdělení financí',
  [skript.zapnoutObousmerne(), spoustece], ['Obousměrné propojení je zapnuté pro 1 tabulku tržeb a Rozdělení financí.', [
    { fn: 'priUprave', id: 'tabulka-2026', druh: 'upravy' }, { fn: 'priZmene', id: 'tabulka-2026', druh: 'zmeny' },
    { fn: 'priUpraveRozdeleni', id: 'tabulka-rozdeleni', druh: 'upravy' }]]);
skript.zapnoutObousmerne();
over('podruhé se spouštěče nezdvojí', spoustece.length, 3);
test = JSON.parse(skript.doPost({ postData: { contents: JSON.stringify({ klic: KLIC, akce: 'test' }) } }));
over('test spojení hlásí verzi skriptu a obousměrné propojení', [test.ok, test.verze, test.obousmerne], [true, 3, true]);

console.log(`Testy Google tabulek: ${ok} v pořádku, ${chyby.length} chyb.`);
if (chyby.length) { console.log(chyby.join('\n')); process.exit(1); }
