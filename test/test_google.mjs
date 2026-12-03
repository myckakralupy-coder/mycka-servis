// Test skriptu Google tabulek (google/trzby.gs.txt) bez Googlu: kód skriptu běží nad napodobeninou tabulek.
// Hlídá, co Michal chce (3. 12. 2026): výčetka a náklady zůstávají jen v appce; do Srovnání let a Rozdělení financí
// jdou jen čísla do jeho stávajících řádků, a jen když se liší – mimo ten zápis se v tabulkách nic nemění (žádné
// nové listy ani řádky, jeho vzorce a vzhled zůstanou). Obousměrně jen Rozdělení financí: úprava tržby minus náklad
// a odečtu jde do appky a skript do tabulky nic nepíše.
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

// ---------- Napodobenina tabulky (vzorce se počítají: odkazy na buňky, SUM, +-*/) ----------
const sloupec = (pismena) => [...pismena].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
function bunkyA1(a1) {
  const [od, doB] = a1.split(':');
  const p = (x) => { const m = /^([A-Z]+)(\d+)$/.exec(x); return [Number(m[2]), sloupec(m[1])]; };
  const [r1, c1] = p(od);
  const [r2, c2] = doB ? p(doB) : [r1, c1];
  return [r1, c1, r2 - r1 + 1, c2 - c1 + 1];
}
const jeVzorec = (v) => typeof v === 'string' && v.startsWith('=');
class List {
  constructor(jmeno, kniha) { this.jmeno = jmeno; this.kniha = kniha; this.b = new Map(); this.f = new Map(); this.p = new Map(); }
  getName() { return this.jmeno; }
  getParent() { return this.kniha; }
  getRange(a, b, c, d) {
    const [r, s, nr, ns] = typeof a === 'string' ? bunkyA1(a) : [a, b, c ?? 1, d ?? 1];
    return new Rozsah(this, r, s, nr, ns);
  }
  getLastRow() { return Math.max(0, ...[...this.b.entries()].filter(([, v]) => v !== '').map(([k]) => Number(k.split(':')[0]))); }
  getLastColumn() { return Math.max(0, ...[...this.b.entries()].filter(([, v]) => v !== '').map(([k]) => Number(k.split(':')[1]))); }
  hodnota(r, c, hloubka = 0) {
    const v = this.b.get(`${r}:${c}`);
    if (v === undefined) return '';
    if (!jeVzorec(v)) return v;
    if (hloubka > 20) throw new Error('kruhový vzorec');
    let x = v.slice(1).replace(/\s/g, '').replace(/(\d+(?:\.\d+)?)%/g, '($1/100)');
    x = x.replace(/SUM\(([A-Z]+\d+):([A-Z]+\d+)\)/gi, (_, a, b) => {
      const [r1, c1, nr, nc] = bunkyA1(`${a}:${b}`);
      let s = 0;
      for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) s += Number(this.hodnota(r1 + i, c1 + j, hloubka + 1)) || 0;
      return `(${s})`;
    });
    x = x.replace(/([A-Z]+)(\d+)/g, (_, c, rr) => `(${Number(this.hodnota(Number(rr), sloupec(c), hloubka + 1)) || 0})`);
    return Function(`return (${x});`)();
  }
  snimek() { return JSON.stringify([[...this.b.entries()].sort(), [...this.f.entries()].sort(), [...this.p.entries()].sort()]); }
}
class Rozsah {
  constructor(list, r, c, nr, nc) { Object.assign(this, { list, r, c, nr, nc }); }
  getRow() { return this.r; }
  getLastRow() { return this.r + this.nr - 1; }
  getColumn() { return this.c; }
  getLastColumn() { return this.c + this.nc - 1; }
  getSheet() { return this.list; }
  mrizka(f) { return Array.from({ length: this.nr }, (_, i) => Array.from({ length: this.nc }, (__, j) => f(this.r + i, this.c + j))); }
  zapis(r, c, v) { this.list.kniha.zapisy.push(`${this.list.jmeno}!${String.fromCharCode(64 + c)}${r}`); this.list.b.set(`${r}:${c}`, v); }
  setValues(m) { m.forEach((radek, i) => radek.forEach((v, j) => this.zapis(this.r + i, this.c + j, v))); return this; }
  setValue(v) { this.zapis(this.r, this.c, v); return this; }
  setFormula(f) { this.zapis(this.r, this.c, f); return this; }
  getFormulas() { return this.mrizka((r, c) => { const v = this.list.b.get(`${r}:${c}`); return jeVzorec(v) ? v : ''; }); }
  getFormula() { return this.getFormulas()[0][0]; }
  getValues() { return this.mrizka((r, c) => this.list.hodnota(r, c)); }
  getValue() { return this.getValues()[0][0]; }
  getNumberFormats() { return this.mrizka((r, c) => this.list.f.get(`${r}:${c}`) || 'General'); }
  setNumberFormats(m) { m.forEach((radek, i) => radek.forEach((v, j) => this.list.f.set(`${this.r + i}:${this.c + j}`, v))); return this; }
  getNote() { return this.list.p.get(`${this.r}:${this.c}`) || ''; }
}
class Kniha {
  constructor(id, nazev) { this.id = id; this.nazev = nazev; this.listy = []; this.toasty = []; this.zapisy = []; }
  getId() { return this.id; }
  getName() { return this.nazev; }
  getSheetByName(j) { return this.listy.find((l) => l.jmeno === j) || null; }
  getSheets() { return this.listy; }
  pridejList(j) { const l = new List(j, this); this.listy.push(l); return l; }
  insertSheet() { throw new Error('skript nesmí přidávat listy'); }
  deleteSheet() { throw new Error('skript nesmí mazat listy'); }
  toast(t) { this.toasty.push(t); }
  snimek() { return this.listy.map((l) => l.jmeno + l.snimek()).join('|'); }
}
// zakázané zásahy do Michalových tabulek: vložené řádky, vzhled, poznámky, ochrana, ověření dat…
for (const f of ['insertRowsBefore', 'insertRowBefore', 'deleteRow', 'deleteRows', 'clear', 'clearContents', 'protect', 'setName', 'setColumnWidth', 'setColumnWidths']) {
  List.prototype[f] = function zakazano() { throw new Error(`skript nesmí volat ${f}`); };
}
for (const f of ['setNote', 'setNotes', 'clearContent', 'clearNote', 'clearNotes', 'setNumberFormat', 'setBackground', 'setFontWeight', 'setFontColor', 'breakApart', 'merge', 'setDataValidation', 'clearDataValidations']) {
  Rozsah.prototype[f] = function zakazano() { throw new Error(`skript nesmí volat ${f}`); };
}

// ---------- Michalovy tabulky (jak vypadají doopravdy) ----------
const srovnani = new Kniha('tabulka-srovnani', 'Tržby myčka – srovnání let');
const zapis = srovnani.pridejList('Zápis');
zapis.getRange('A1:A3').setValues([['Sem zapisuj Tržbu každý měsíc…'], ['Pořadí řádků je jedno…'], ['Rok']]);
zapis.getRange('B3:D3').setValues([['Měsíc (1–12)', 'Tržba', 'Poznámka']]);
zapis.getRange('A4:C6').setValues([[2026, 7, 549980], [2026, 8, 613357], [2026, 9, 433110]]);
zapis.getRange('A4:C6').setNumberFormats([['0', '0', '#,##0 "Kč"'], ['0', '0', '#,##0 "Kč"'], ['0', '0', '#,##0 "Kč"']]);

const rozd = new Kniha('tabulka-rozdeleni', 'Myčka rozdělení financí');
const rl = rozd.pridejList('2026');
rl.getRange('B2:E2').setValues([['Tržba minus naklad', 'Celkem', 'Jirka', 'Já']]);
const MESICE = ['Leden', 'Únor', 'Březen', 'Duben', 'Květen', 'Červen', 'Červenec', 'Srpen', 'Září', 'Říjen', 'Listopad', 'Prosinec'];
MESICE.forEach((m, i) => {
  const r = 3 + i;
  rl.getRange(`A${r}:E${r}`).setValues([[m, '', '', `=C${r}*0.1`, `=C${r}*0.9`]]);
});
rl.getRange('B3:C3').setValues([[405000, '=B3*0.15-10790']]);
rl.getRange('B4:C4').setValues([[679950, '=0.15*B4']]);   // Michalův vlastní zápis vzorce
rl.getRange('A15:C15').setValues([['Michala vyrovnání', '6.2.2026', 45300]]);
rl.getRange('A30:B30').setValues([['Do banky', '=SUM(B31:B45)']]);
rl.getRange('A31:B33').setValues([[new Date(2026, 0, 15), 70070], [new Date(2026, 0, 27), 16980], [new Date(2026, 1, 3), 28190]]);
rl.getRange('A31:B33').setNumberFormats([['d.M.yyyy', '#,##0'], ['d.M.yyyy', '#,##0'], ['d.M.yyyy', '#,##0']]);
rl.getRange('A40').setValue('Nanka');
rozd.pridejList('Cash+účet').getRange('A1').setValue('Hotovost');
rozd.zapisy.length = 0;
srovnani.zapisy.length = 0;

// ---------- Skript s doplněnými hodnotami (jako ho kopíruje appka) a napodobený Google ----------
const KLIC = 'tajny-klic-google-0123456789abcdef';
const odeslane = [];
const spoustece = [{ fn: 'priUprave', id: 'stara-tabulka', druh: 'upravy' }, { fn: 'priZmene', id: 'stara-tabulka', druh: 'zmeny' }];
let porucha = null;
const knihy = { 'tabulka-srovnani': srovnani, 'tabulka-rozdeleni': rozd };
const google = {
  SpreadsheetApp: {
    openById: (id) => { if (!knihy[id]) throw new Error('nenalezeno'); return knihy[id]; },
    create: () => { throw new Error('skript nesmí zakládat tabulky'); },
    flush: () => {},
  },
  LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
  ContentService: { createTextOutput: (t) => ({ setMimeType: () => t }), MimeType: { JSON: 'json' } },
  Logger: { log: () => {} },
  ScriptApp: {
    getProjectTriggers: () => spoustece.map((s) => ({ getHandlerFunction: () => s.fn, getTriggerSourceId: () => s.id, s })),
    deleteTrigger: (t) => spoustece.splice(spoustece.indexOf(t.s), 1),
    newTrigger: (fn) => ({ forSpreadsheet: (id) => ({ onEdit: () => ({ create: () => spoustece.push({ fn, id, druh: 'upravy' }) }) }) }),
  },
  UrlFetchApp: {
    fetch: (url, o) => {
      odeslane.push({ url, hlavicky: o.headers, telo: JSON.parse(o.payload) });
      if (porucha) return { getResponseCode: () => porucha.kod, getContentText: () => porucha.text };
      return { getResponseCode: () => 200, getContentText: () => '{"ok":true,"zmena":true}' };
    },
  },
};
const sablona = readFileSync(join(koren, 'google/trzby.gs.txt'), 'utf8');
over('šablona má místa pro klíč, tabulky i databázi', ["const KLIC = '__KLIC__'", 'const TABULKY = __TABULKY__;', 'const SUPABASE = __SUPABASE__;'].every((x) => sablona.includes(x)), true);
over('skript nemá nic, co by měnilo vzhled nebo rozložení tabulek', ['insertRows', 'insertSheet', 'deleteSheet', 'setNote', '.clear(', 'clearContent', 'setNumberFormat(', 'setBackground', 'protect(', 'setName(', 'moveActiveSheet', 'SpreadsheetApp.create']
  .filter((x) => sablona.includes(x)), []);
const kod = sablona.replace("'__KLIC__'", `'${KLIC}'`)
  .replace('__TABULKY__', JSON.stringify({ srovnani: 'tabulka-srovnani', rozdeleni: 'tabulka-rozdeleni' }))
  .replace('__SUPABASE__', JSON.stringify({ url: 'https://db.test/', klic: 'sb_publishable_test' }));
const skript = new Function(...Object.keys(google), `${kod}\nreturn { doPost, priUpraveRozdeleni, zapnoutObousmerne };`)(...Object.values(google));
const post = (data) => JSON.parse(skript.doPost({ postData: { contents: JSON.stringify({ klic: KLIC, ...data }) } }));

// ---------- Měsíc: jen Srovnání let a Rozdělení, a jen čísla, která se liší ----------
const pred = [srovnani.snimek(), rozd.snimek()];
const rozdeleniLeden = { zaklad: 405000, procentoPpm: 150000, odecet: 10790, pot: 49960, podily: [{ jmeno: 'Jirka', castka: 4996 }, { jmeno: 'Já', castka: 44964 }] };
let o = post({ akce: 'mesic', rok: 2026, mesic: 1, rozdeleni: rozdeleniLeden, srovnani: null,
  vstup: { bankovky: { 100: '5' } }, naklady: [{ druh: 'rezie', castka: '100' }] });   // starší appka: výčetka se ignoruje
over('stejné rozdělení: tabulka sedí, nic se nezapíše (ani výčetka ze starší appky)', [o.ok, o.kontrola, rozd.zapisy, rozd.snimek() === pred[1]], [true, { ok: true, rozdily: [] }, [], true]);
o = post({ akce: 'mesic', rok: 2026, mesic: 2, rozdeleni: { zaklad: 679950, procentoPpm: 150000, odecet: 0, pot: 101993, podily: [{ jmeno: 'Jirka', castka: 10199 }, { jmeno: 'Já', castka: 91793 }] } });
over('Michalův vlastní vzorec (=0.15*B4), který dává stejnou částku, zůstane', [o.kontrola.ok, rozd.zapisy, rl.getRange('C4').getFormula()], [true, [], '=0.15*B4']);
o = post({ akce: 'mesic', rok: 2026, mesic: 11, rozdeleni: { zaklad: 445400, procentoPpm: 150000, odecet: 500, pot: 66310, podily: [{ jmeno: 'Jirka', castka: 6631 }, { jmeno: 'Já', castka: 59679 }] },
  srovnani: { castka: 456800 } });
over('nový měsíc: v Rozdělení jen B a C řádku Listopad, ve Srovnání jen nový řádek dole', [o.kontrola, rozd.zapisy, srovnani.zapisy],
  [{ ok: true, rozdily: [] }, ['2026!B13', '2026!C13'], ['Zápis!A7', 'Zápis!B7', 'Zápis!C7']]);
over('zapsané hodnoty a vzorec ve tvaru, jaký Michal používá', [rl.getRange('B13').getValue(), rl.getRange('C13').getFormula(), zapis.getRange('A7:C7').getValues()[0]],
  [445400, '=B13*0.15-500', [2026, 11, 456800]]);
over('nový řádek Zápisu má formát čísel jako řádek nad ním', zapis.getRange('A7:C7').getNumberFormats()[0], ['0', '0', '#,##0 "Kč"']);
rozd.zapisy.length = 0; srovnani.zapisy.length = 0;
o = post({ akce: 'mesic', rok: 2026, mesic: 9, srovnani: { castka: 433500 } });
over('změněná tržba ve Srovnání: přepíše se jen ta jedna buňka', [o.kontrola.ok, srovnani.zapisy, zapis.getRange('C6').getValue()], [true, ['Zápis!C6'], 433500]);
o = post({ akce: 'mesic', rok: 2026, mesic: 9, srovnani: { castka: 433500 } });
over('podruhé stejně: nic', srovnani.zapisy.length, 1);
o = post({ akce: 'mesic', rok: 2026, mesic: 3, rozdeleni: { zaklad: 675000, procentoPpm: 150000, odecet: 0, pot: 101250, podily: [{ jmeno: 'Jirka', castka: 10125 }, { jmeno: 'Pepa', castka: 91125 }] } });
over('kontrola řekne, co v tabulce nesedí (sloupec chybí)', [o.kontrola.ok, o.kontrola.rozdily], [false, ['Rozdělení: v řádku 2 chybí sloupec „Pepa“']]);
const bezListu = post({ akce: 'mesic', rok: 2027, mesic: 1, rozdeleni: rozdeleniLeden });
over('chybí list roku: jen upozornění, žádný nový list', [bezListu.ok, bezListu.upozorneni], [true, ['Rozdělení financí: chybí list 2027 – zkopíruj loňský a přejmenuj ho, pak propiš znovu.']]);

// ---------- Do banky: jen seznam, bez vkládání řádků, Michalův součet zůstane ----------
rozd.zapisy.length = 0;
const odvozy = [{ datum: '2026-01-15', castka: 70070 }, { datum: '2026-01-27', castka: 16980 }, { datum: '2026-02-03', castka: 28190 }];
o = post({ akce: 'banka', rok: 2026, soucet: 115240, odvozy });
over('stejný seznam: nic se nezapíše, součet sedí', [o.kontrola, rozd.zapisy], [{ ok: true, rozdily: [] }, []]);
o = post({ akce: 'banka', rok: 2026, soucet: 135240, odvozy: [...odvozy, { datum: '2026-02-20', castka: 20000 }] });
over('nový odvoz: jen řádky seznamu, nový řádek s formátem jako nad ním', [o.kontrola.ok, rozd.zapisy.filter((x) => x.endsWith('34')), rl.getRange('A34:B34').getNumberFormats()[0], rl.getRange('B30').getFormula()],
  [true, ['2026!A34', '2026!B34'], ['d.M.yyyy', '#,##0'], '=SUM(B31:B45)']);
const mnoho = Array.from({ length: 12 }, (_, i) => ({ datum: `2026-03-${String(i + 1).padStart(2, '0')}`, castka: 1000 }));
const predBankou = rozd.snimek();
o = post({ akce: 'banka', rok: 2026, soucet: 12000, odvozy: mnoho });
over('seznam se nevejde nad další blok: nic se nezapíše ani nevloží, jen to řekne', [o.kontrola.ok, /místo jen na 9 řádků, odvozů je 12/.test(o.kontrola.rozdily[0]), rozd.snimek() === predBankou], [false, true, true]);
rl.getRange('B30').setValue('=SUM(B31:B32)');
o = post({ akce: 'banka', rok: 2026, soucet: 135240, odvozy: [...odvozy, { datum: '2026-02-20', castka: 20000 }] });
over('součet, který nepokrývá seznam, se nepřepíše – ukáže se rozdíl', [o.kontrola.ok, rl.getRange('B30').getFormula(), /Do banky: součet v tabulce 87 050 Kč, appka 135 240 Kč/.test(o.kontrola.rozdily[0])], [false, '=SUM(B31:B32)', true]);

// ---------- Obousměrně: Rozdělení financí → appka, do tabulky se nic nepíše ----------
const z = () => odeslane.filter((x) => x.url === 'https://db.test/rest/v1/rpc/trzba_z_google');
const uprav = (a1, list = rl) => skript.priUpraveRozdeleni({ range: list.getRange(a1), source: list.getParent() });
rozd.zapisy.length = 0;
rl.getRange('B13').setValue(452000);
const predUpravou = rozd.snimek();
uprav('B13');
over('tržba minus náklad z tabulky do appky (s klíčem, rok a měsíc)', z().map((x) => [x.hlavicky.apikey, x.telo.p_klic === KLIC, x.telo.p_rok, x.telo.p_mesic, x.telo.p_vstup]),
  [['sb_publishable_test', true, 2026, 11, { rozdeleni: { zaklad: '452000' } }]]);
over('tabulka potvrdí bublinou a sama se nezmění', [rozd.toasty.at(-1), rozd.snimek() === predUpravou, rozd.zapisy.length], ['Rozdělení (Listopad) je v appce ✓', true, 1]);
rl.getRange('C13').setFormula('=B13*0.15-800');
uprav('C13');
over('odečet ze vzorce 15 %', z().at(-1).telo.p_vstup, { rozdeleni: { odecet: '800' } });
rl.getRange('C13').setValue(7000);
const n = z().length;
uprav('C13');
over('číslo místo vzorce se nepošle, bublina řekne proč, žádná poznámka v tabulce', [z().length, /odečet jde do appky jen ze vzorce =B13\*0\.15/.test(rozd.toasty.at(-1)), rl.getRange('C13').getNote()], [n, true, '']);
rl.getRange('B13').setValue('abc');
uprav('B13');
over('text místo částky se nepošle', [z().length, /musí být celé číslo/.test(rozd.toasty.at(-1))], [n, true]);
rl.getRange('B12:C13').setValues([[48000, '=B12*0.15-100'], [51000, '=B13*0.15']]);
uprav('B12:C13');
over('úprava víc měsíců najednou', z().slice(-2).map((x) => [x.telo.p_mesic, x.telo.p_vstup.rozdeleni]), [[10, { zaklad: '48000', odecet: '100' }], [11, { zaklad: '51000', odecet: '' }]]);
const m = z().length;
uprav('D13');
uprav('A2');
uprav('B15');   // Michala vyrovnání – není měsíc
skript.priUpraveRozdeleni({ range: rozd.getSheetByName('Cash+účet').getRange('B3'), source: rozd });
over('podíly, nadpisy, jiné řádky a listy se neposílají', z().length, m);
porucha = { kod: 400, text: '{"message":"Měsíc 11/2026 v appce ještě není"}' };
uprav('B13');
porucha = null;
over('chyba appky jen v bublině', rozd.toasty.at(-1), 'Do appky se nepodařilo poslat: appka odpověděla 400: Měsíc 11/2026 v appce ještě není');

// ---------- Zapnutí a test spojení ----------
let test = post({ akce: 'test' });
over('bez spouštěče test spojení hlásí, že obousměrné propojení ještě není zapnuté', [test.ok, test.verze, test.obousmerne], [true, 4, false]);
over('test spojení zná jen dvě tabulky', test.tabulky, { srovnani: { id: 'tabulka-srovnani', nazev: 'Tržby myčka – srovnání let' }, rozdeleni: { id: 'tabulka-rozdeleni', nazev: 'Myčka rozdělení financí' } });
over('zapnoutObousmerne: spouštěč jen pro Rozdělení financí, staré spouštěče listů měsíců pryč',
  [skript.zapnoutObousmerne(), spoustece], ['Obousměrné propojení je zapnuté pro Rozdělení financí.', [{ fn: 'priUpraveRozdeleni', id: 'tabulka-rozdeleni', druh: 'upravy' }]]);
skript.zapnoutObousmerne();
over('podruhé se spouštěč nezdvojí', spoustece.length, 1);
test = post({ akce: 'test' });
over('pak test spojení hlásí obousměrné propojení', test.obousmerne, true);
over('špatný klíč', JSON.parse(skript.doPost({ postData: { contents: JSON.stringify({ klic: 'x', akce: 'test' }) } })), { ok: false, chyba: 'Špatný klíč.' });

console.log(`Testy Google tabulek: ${ok} v pořádku, ${chyby.length} chyb.`);
if (chyby.length) { console.log(chyby.join('\n')); process.exit(1); }
