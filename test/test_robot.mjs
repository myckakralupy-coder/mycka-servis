// Testy robota tržeb (scripts/panel_robot.mjs) bez panelu a bez sítě: napodobený panel hlídá, že robot kliká jen
// na povolená místa, PIN zadá jen při 3 zbývajících pokusech a po špatném PINu to znovu nezkusí (panel se nezamkne),
// a že pozná obrazovky podle textů, jaké z nich Tesseract skutečně přečetl (4. 12. 2026, M2Web).
// Použití: node test/test_robot.mjs
import { BODY, udajeRobota, jeCasFotit, druhObrazovky, projdiPanel, ChybaRobota } from '../scripts/panel_robot.mjs';

let ok = 0;
const chyby = [];
const over = (popis, je, ma) => {
  const a = JSON.stringify(je);
  const b = JSON.stringify(ma);
  if (a === b) ok++;
  else chyby.push(`✗ ${popis}\n   je:     ${a}\n   má být: ${b}`);
};

// ---------- Údaje z tajného údaje PANEL_ROBOT ----------
over('údaje: klíč=hodnota', udajeRobota('ucet=Ehrle\njmeno=m.test\nheslo=Ab=c:d 1\nvnc=123456\npin=0420'),
  { ucet: 'Ehrle', jmeno: 'm.test', heslo: 'Ab=c:d 1', vnc: '123456', pin: '0420' });
over('údaje: česky, dvojtečky, mezery a Windows konce řádků', udajeRobota('  Účet : Ehrle \r\nJméno: m.test\r\nHeslo: tajne\r\nheslo vnc = 99\r\nPIN: 1234\r\n'),
  { ucet: 'Ehrle', jmeno: 'm.test', heslo: 'tajne', vnc: '99', pin: '1234' });
const chyba = (f) => { try { f(); return null; } catch (e) { return e instanceof ChybaRobota ? e.message : `jiná chyba: ${e.message}`; } };
over('údaje: co chybí, řekne jménem (bez hodnot)', chyba(() => udajeRobota('ucet=Ehrle\nheslo=x\npin=1234')), 'V tajném údaji PANEL_ROBOT chybí: jmeno (Username), vnc (heslo VNC).');
over('údaje: PIN jen 4 číslice', chyba(() => udajeRobota('ucet=a\njmeno=b\nheslo=c\nvnc=d\npin=12345')), 'PIN v tajném údaji PANEL_ROBOT musí mít přesně 4 číslice.');
over('údaje: prázdné', chyba(() => udajeRobota('')), 'V tajném údaji PANEL_ROBOT chybí: ucet (Talk2M Account), jmeno (Username), heslo (Password), vnc (heslo VNC), pin (PIN Ekonomiky).');

// ---------- Kdy fotit (pražský čas, léto i zima) ----------
over('zima 18:05 → denní', jeCasFotit(new Date('2026-12-04T17:05:00Z')), 'den');
over('zima 17:05 → nic', jeCasFotit(new Date('2026-12-04T16:05:00Z')), null);
over('léto 18:05 → denní', jeCasFotit(new Date('2026-07-15T16:05:00Z')), 'den');
over('léto 19:05 → nic', jeCasFotit(new Date('2026-07-15T17:05:00Z')), null);
over('poslední den v zimě 23:10 → konec měsíce', jeCasFotit(new Date('2026-12-31T22:10:00Z')), 'konec-mesice');
over('poslední den v létě 23:40 → konec měsíce', jeCasFotit(new Date('2026-07-31T21:40:00Z')), 'konec-mesice');
over('v létě 22:40 UTC je už 1. den dalšího měsíce → nic', jeCasFotit(new Date('2026-07-31T22:40:00Z')), null);
over('23 h, ale ne poslední den → nic', jeCasFotit(new Date('2026-12-30T22:10:00Z')), null);
over('únor 28. v nepřestupném roce je poslední', jeCasFotit(new Date('2027-02-28T22:10:00Z')), 'konec-mesice');
over('změna času: 31. 10. ve 23:30 (už zimní čas)', jeCasFotit(new Date('2026-10-31T22:30:00Z')), 'konec-mesice');

// ---------- Poznání obrazovky z textů, jaké Tesseract na skutečném panelu přečetl ----------
over('hlavní obrazovka', druhObrazovky({ ekonomika: 'ECONOMICS', passcode: '', total: 'fT ge i i', cash: 'he', karta: 'Pen wmv mw ov www we' }), 'menu');
over('zadání PINu', druhObrazovky({ ekonomika: 'L', passcode: 'Enter Passcode', total: 'D', cash: 'We', karta: 'oo' }), 'pin');
over('Ekonomika, CASH CZK', druhObrazovky({ ekonomika: 'CRY', passcode: '', total: '- TOTAL', cash: 'CASH czK', karta: 'CREDIT CARD' }), 'ekonomika');
over('Ekonomika, CREDIT CARD (Tesseract spolkl písmeno)', druhObrazovky({ ekonomika: 'I', passcode: '', total: '- TOTAL', cash: 'CASH CZK', karta: 'CREDT CARD' }), 'ekonomika');
over('černá obrazovka (ještě se nenačetla)', druhObrazovky({ ekonomika: '', passcode: '', total: '', cash: '', karta: '' }), 'jina');
over('jiná obrazovka (třeba SETTINGS) – nic z toho', druhObrazovky({ ekonomika: 'PARAMETERS', passcode: '', total: 'SYSTEM', cash: '', karta: '' }), 'jina');

// ---------- Průchod panelem (napodobený panel) ----------
const jmenoBodu = (bod) => {
  for (const [k, v] of Object.entries(BODY)) {
    if (k === 'klavesy') { for (const [c, b] of Object.entries(v)) if (b === bod) return c; } else if (v === bod) return k;
  }
  return `NEZNÁMÝ ${JSON.stringify(bod)}`;
};
const vsechnyKliky = [];
function falesnyPanel({ start = 'menu', pokusy = '3', pin = '4821', poZpet = 'menu', zalozkyFunguji = true, poEkonomice = 'pin' } = {}) {
  const s = { obrazovka: start, zadano: '', pokusy, zalozka: null, kliky: [], zamceno: false };
  vsechnyKliky.push(s.kliky);
  return {
    s,
    async cekej() {},
    async cekejNa(druhy) { return { druh: s.obrazovka, png: `png:${s.obrazovka}` }; },
    async pokusy() { return s.pokusy; },
    async snimekZalozky() { return zalozkyFunguji && s.obrazovka === 'ekonomika' ? `png:${s.zalozka}` : null; },
    async klikni(bod) {
      const k = jmenoBodu(bod);
      s.kliky.push(k);
      if (s.obrazovka === 'menu' && k === 'ekonomika') s.obrazovka = poEkonomice;
      else if (s.obrazovka === 'pin' && /^\d$/.test(k)) {
        s.zadano += k;
        if (s.zadano.length === 4) {
          if (s.zadano === pin) { s.obrazovka = 'ekonomika'; s.pokusy = '3'; s.zalozka = 'cash'; } else {
            s.pokusy = String(Number(s.pokusy) - 1);
            if (s.pokusy === '0') s.zamceno = true;
          }
          s.zadano = '';
        }
      } else if (s.obrazovka === 'pin' && k === 'zpet') s.obrazovka = 'menu';
      else if (s.obrazovka === 'ekonomika' && ['total', 'cash', 'karta'].includes(k)) { if (k !== 'total') s.zalozka = k; } else if (s.obrazovka === 'ekonomika' && k === 'zpet') s.obrazovka = poZpet;
      else s.kliky.push(`NEČEKANÝ KLIK na ${k} (obrazovka ${s.obrazovka})`);
    },
  };
}
const projdi = async (p, pin = '4821') => {
  try { return { obrazky: await projdiPanel(p, pin), chyba: null }; } catch (e) { return { obrazky: null, chyba: e instanceof ChybaRobota ? e.message : `jiná chyba: ${e.message}` }; }
};

let p = falesnyPanel();
let r = await projdi(p);
over('běžně: ECONOMICS, PIN, TOTAL, obě záložky, BACK', [r.obrazky, p.s.kliky, p.s.obrazovka],
  [['png:cash', 'png:karta'], ['ekonomika', '4', '8', '2', '1', 'total', 'cash', 'karta', 'zpet'], 'menu']);

p = falesnyPanel({ pokusy: '2' });
r = await projdi(p);
over('2 zbývající pokusy: PIN nezadá, vrátí se a ohlásí', [Boolean(r.chyba?.includes('robot PIN nezadá')), p.s.kliky, p.s.pokusy], [true, ['ekonomika', 'zpet'], '2']);
p = falesnyPanel({ pokusy: '' });
r = await projdi(p);
over('nečitelný počet pokusů: PIN nezadá', [Boolean(r.chyba?.includes('neznámý počet')), p.s.kliky], [true, ['ekonomika', 'zpet']]);

p = falesnyPanel();
r = await projdi(p, '1111');
over('špatný PIN: jeden pokus, pak BACK a konec – nikdy znovu', [Boolean(r.chyba?.includes('PIN asi nesedí')), p.s.kliky, p.s.pokusy, p.s.zamceno],
  [true, ['ekonomika', '1', '1', '1', '1', 'zpet'], '2', false]);
for (let den = 2; den <= 5; den += 1) await projdi(p, '1111');   // další dny se špatným PINem
over('špatný PIN ani pět dní po sobě panel nezamkne (další dny už PIN nezadá)', [p.s.pokusy, p.s.zamceno, p.s.kliky.filter((k) => /^\d$/.test(k)).length], ['2', false, 4]);

p = falesnyPanel({ start: 'pin' });
r = await projdi(p);
over('panel nechaný na zadávání PINu: nejdřív zpět, pak normálně', [r.obrazky, p.s.kliky.slice(0, 2)], [['png:cash', 'png:karta'], ['zpet', 'ekonomika']]);

p = falesnyPanel({ start: 'ekonomika' });
p.s.zalozka = 'karta';
r = await projdi(p);
over('Ekonomika už otevřená: bez PINu, obě záložky a zpět', [r.obrazky, p.s.kliky], [['png:cash', 'png:karta'], ['total', 'cash', 'karta', 'zpet']]);

p = falesnyPanel({ start: 'jina' });
r = await projdi(p);
over('neznámá obrazovka (někdo na panelu pracuje): nic nezmáčkne', [Boolean(r.chyba?.includes('nic nezmáčkl')), p.s.kliky], [true, []]);

p = falesnyPanel({ zalozkyFunguji: false });
r = await projdi(p);
over('záložka se nepřepne: BACK a konec', [Boolean(r.chyba?.includes('se nepřepnula')), p.s.kliky.at(-1), p.s.obrazovka], [true, 'zpet', 'menu']);

p = falesnyPanel({ poEkonomice: 'jina' });
r = await projdi(p);
over('po ECONOMICS nic známého: konec bez dalších kliků', [Boolean(r.chyba?.includes('neukázal PIN ani Ekonomika')), p.s.kliky], [true, ['ekonomika']]);

const povolene = new Set(['ekonomika', 'zpet', 'total', 'cash', 'karta', ...'0123456789']);
over('ve všech průchodech kliká jen na povolená místa', vsechnyKliky.flat().filter((k) => !povolene.has(k)), []);

console.log(`Testy robota tržeb: ${ok} v pořádku, ${chyby.length} chyb.`);
if (chyby.length) { console.log(chyby.join('\n')); process.exit(1); }
