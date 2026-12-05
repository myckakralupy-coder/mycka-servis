// Testy robota tržeb (scripts/panel_robot.mjs) bez panelu a bez sítě: napodobený panel hlídá, že robot kliká jen
// na povolená místa, PIN zadá jen při 3 zbývajících pokusech a po špatném PINu to znovu nezkusí (panel se nezamkne),
// že se z jakékoli stránky dostane do hlavního menu jen přes BACK, Ekonomiku vždycky opustí (i po chybě) a nechá
// panel na SYSTEMS, a že pozná obrazovky podle textů, jaké z nich Tesseract skutečně přečetl (4. a 5. 12. 2026, M2Web).
// Použití: node test/test_robot.mjs
import { BODY, ZKONTROLUJ, udajeRobota, jePosledniDen, priprava, zpravaPoCteni, druhObrazovky, projdiPanel, zkusCestu, ChybaRobota } from '../scripts/panel_robot.mjs';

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

// ---------- Konec měsíce (pražský čas, léto i zima) a příprava před spuštěním ----------
over('poslední den v zimě ve 23:30', jePosledniDen(new Date('2026-12-31T22:30:00Z')), true);
over('poslední den v létě ve 23:30 (UTC 21:30)', jePosledniDen(new Date('2026-07-31T21:30:00Z')), true);
over('v létě 22:30 UTC je už 1. 8.', jePosledniDen(new Date('2026-07-31T22:30:00Z')), false);
over('předposlední den', jePosledniDen(new Date('2026-12-30T22:30:00Z')), false);
over('únor 28. v nepřestupném roce', jePosledniDen(new Date('2027-02-28T22:30:00Z')), true);
over('změna času: 31. 10. ve 23:30 (už zimní čas)', jePosledniDen(new Date('2026-10-31T22:30:00Z')), true);
const UDAJE = 'ucet=a\njmeno=b\nheslo=c\nvnc=d\npin=1234';
process.env.PANEL_BOT_KLIC = 'mkb_' + 'a'.repeat(64);
over('příprava: ručně kdykoli', priprava({ PANEL_ROBOT: UDAJE, PANEL_ROBOT_DUVOD: 'rucne' }, new Date('2026-12-05T10:00:00Z')), null);
over('příprava: konec měsíce opožděný po půlnoci → nefotí', Boolean(priprava({ PANEL_ROBOT: UDAJE, PANEL_ROBOT_DUVOD: 'konec_mesice' }, new Date('2027-01-01T00:20:00+01:00'))?.includes('až po půlnoci')), true);
over('příprava: konec měsíce včas', priprava({ PANEL_ROBOT: UDAJE, PANEL_ROBOT_DUVOD: 'konec_mesice' }, new Date('2026-12-31T23:31:00+01:00')), null);
over('příprava: chybí údaje', priprava({}, new Date()), 'Robot nemá přihlašovací údaje: na GitHubu chybí tajný údaj PANEL_ROBOT.');
over('příprava: špatný PIN v údajích', priprava({ PANEL_ROBOT: UDAJE.replace('1234', '12') }, new Date()), 'PIN v tajném údaji PANEL_ROBOT musí mít přesně 4 číslice.');
process.env.PANEL_BOT_KLIC = '';
over('příprava: chybí klíč bota', priprava({ PANEL_ROBOT: UDAJE }, new Date()), 'Na GitHubu chybí klíč bota (tajný údaj PANEL_BOT_KLIC).');
over('zpráva po čtení: zapsáno', zpravaPoCteni([{ cisel: 10, nejistych: 0, stav: 'precteno' }]), 'Hotovo: zapsáno do Počítadel i s fotkami (přečteno 10 z 10 čísel).');
over('zpráva po čtení: ke kontrole', zpravaPoCteni([{ cisel: 9, nejistych: 1, stav: 'zkontrolovat' }]), 'Vyfoceno – čísla čekají v Počítadlech na kontrolu (přečteno 9 z 10, nejistých 1).');
over('zpráva po čtení: nepřečteno', zpravaPoCteni([{ cisel: 0, nejistych: 0, stav: 'chyba' }]).startsWith('Vyfoceno, ale čísla se nepřečetla'), true);
over('zpráva po čtení: nic', zpravaPoCteni([]), 'Fotky jsou ve schránce – přečtou se při dalším čtení.');

// ---------- Poznání obrazovky z textů, jaké Tesseract na skutečném panelu přečetl (4. a 5. 12.) ----------
// zpet = nápis tlačítka, které robot našel v horní liště ('' = žádné BACK)
over('hlavní menu', druhObrazovky({ ekonomika: 'ECONOMICS', systemy: 'SYSTEMS', titulek: '', passcode: '', total: 'fT ge i i', cash: 'he', karta: 'Pen wmv mw ov www we', zpet: '' }), 'menu');
over('zadání PINu', druhObrazovky({ ekonomika: 'L', systemy: 'LL', titulek: 'passwo', passcode: 'Enter Passcode', total: 'D', cash: 'We', karta: 'oo', zpet: 'BACK' }), 'pin');
over('Ekonomika, CASH CZK', druhObrazovky({ ekonomika: 'CRY', systemy: '', titulek: '- ECO', passcode: '', total: '- TOTAL', cash: 'CASH czK', karta: 'CREDIT CARD', zpet: 'BACK' }), 'ekonomika');
over('Ekonomika, CREDIT CARD (Tesseract spolkl písmeno)', druhObrazovky({ ekonomika: 'I', systemy: '', titulek: '- ECO', passcode: '', total: '- TOTAL', cash: 'CASH CZK', karta: 'CREDT CARD', zpet: 'BACK' }), 'ekonomika');
over('SYSTEMS – GEN (5. 12.)', druhObrazovky({ ekonomika: 'rl', systemy: '', titulek: 'SYS', passcode: 'a', total: '- GEN', cash: 'om', karta: 'oo', zpet: 'BACK' }), 'systemy');
over('jiná stránka s BACK (třeba SETTINGS)', druhObrazovky({ ekonomika: 'PARAMETERS', systemy: '', titulek: 'SET', passcode: '', total: '- GEN', cash: '', karta: '', zpet: 'BACK' }), 'stranka');
over('černá obrazovka (ještě se nenačetla)', druhObrazovky({ ekonomika: '', systemy: '', titulek: '', passcode: '', total: '', cash: '', karta: '', zpet: '' }), 'jina');
over('stránka bez BACK (hlášení) – nic z toho', druhObrazovky({ ekonomika: 'PARAMETERS', systemy: 'SYSTEM', titulek: '', passcode: '', total: '', cash: '', karta: '', zpet: '' }), 'jina');
over('menu jen s BACK v liště není menu (robot by klepl na ECONOMICS jinde)', druhObrazovky({ ekonomika: 'ECONOMICS', systemy: 'SYSTEMS', titulek: '', passcode: '', total: '', cash: '', karta: '', zpet: 'BACK' }), 'stranka');
over('menu bez nápisu SYSTEMS není jisté', druhObrazovky({ ekonomika: 'ECONOMICS', systemy: '', titulek: '', passcode: '', total: '', cash: '', karta: '', zpet: '' }), 'jina');

// ---------- Průchod panelem (napodobený panel) ----------
// Stránky jako na skutečném panelu: kde je BACK (jak ho robot najde v liště) a kam vede.
const ZPET_LISTA = [1062, 28];   // BACK na SYSTEMS a v Ekonomice (5. 12.)
const STRANKY = {
  menu: { druh: 'menu', zpet: null },
  pin: { druh: 'pin', zpet: [1028, 28], nahoru: 'menu' },
  ekonomika: { druh: 'ekonomika', zpet: ZPET_LISTA, nahoru: 'menu' },
  systemy: { druh: 'systemy', zpet: ZPET_LISTA, nahoru: 'menu' },
  info: { druh: 'systemy', zpet: ZPET_LISTA, nahoru: 'menu' },        // SYSTEMS, jiná záložka
  nastaveni: { druh: 'stranka', zpet: [1040, 30], nahoru: 'menu' },   // třeba SETTINGS
  detail: { druh: 'stranka', zpet: [1050, 26], nahoru: 'nastaveni' }, // o úroveň hloub
  hlaseni: { druh: 'jina', zpet: null },                              // hlášení bez BACK
};
const vsechnyKliky = [];
function falesnyPanel({ start = 'systemy', pokusy = '3', pin = '4821', poEkonomice = 'pin', zalozkyFunguji = true, ztratit = {}, zasekle = [], poSystemech = 'systemy' } = {}) {
  const s = { obrazovka: start, zadano: '', pokusy, zalozka: null, kliky: [], zamceno: false };
  const ztracene = { ...ztratit };
  vsechnyKliky.push(s.kliky);
  const ted = () => ({ druh: STRANKY[s.obrazovka].druh, png: `png:${s.obrazovka}`, zpet: STRANKY[s.obrazovka].zpet });
  const jmeno = (bod) => {
    const j = JSON.stringify(bod);
    if (STRANKY[s.obrazovka].zpet && j === JSON.stringify(STRANKY[s.obrazovka].zpet)) return 'zpet';
    for (const [k, v] of Object.entries(BODY)) {
      if (k === 'klavesy') { for (const [c, b] of Object.entries(v)) if (JSON.stringify(b) === j) return c; } else if (k !== 'zpet' && JSON.stringify(v) === j) return k;
    }
    return `NEZNÁMÝ ${j}`;
  };
  return {
    s,
    async cekej() {},
    async cekejNa() { return ted(); },
    async cekejNaZmenu() { return ted(); },
    async pokusy() { return s.pokusy; },
    async snimekZalozky() { return zalozkyFunguji && s.obrazovka === 'ekonomika' ? `png:${s.zalozka}` : null; },
    async klikni(bod) {
      const k = jmeno(bod);
      s.kliky.push(k);
      if (ztracene[k] > 0) { ztracene[k] -= 1; return; }   // panel klepnutí nezaregistroval
      const o = s.obrazovka;
      if (k === 'zpet') { if (!zasekle.includes(o)) s.obrazovka = STRANKY[o].nahoru; } else if (o === 'menu' && k === 'ekonomika') s.obrazovka = poEkonomice;
      else if (o === 'menu' && k === 'systemy') s.obrazovka = poSystemech;
      else if (o === 'pin' && /^\d$/.test(k)) {
        s.zadano += k;
        if (s.zadano.length === 4) {
          if (s.zadano === pin) { s.obrazovka = 'ekonomika'; s.pokusy = '3'; s.zalozka = 'cash'; } else {
            s.pokusy = String(Number(s.pokusy) - 1);
            if (s.pokusy === '0') s.zamceno = true;
          }
          s.zadano = '';
        }
      } else if (o === 'ekonomika' && ['total', 'cash', 'karta'].includes(k)) { if (k !== 'total') s.zalozka = k; } else s.kliky.push(`NEČEKANÝ KLIK na ${k} (obrazovka ${o})`);
    },
  };
}
const projdi = async (p, pin = '4821') => {
  const log = [];
  try {
    const v = await projdiPanel(p, pin, { log: (t) => log.push(t) });
    return { obrazky: v.obrazky, varovani: v.varovani, chyba: null, log };
  } catch (e) { return { obrazky: null, chyba: e instanceof ChybaRobota ? e.message : `jiná chyba: ${e.message}`, log }; }
};
const BEZNE = ['ekonomika', '4', '8', '2', '1', 'total', 'cash', 'karta', 'zpet', 'systemy'];

let p = falesnyPanel();
let r = await projdi(p);
over('běžně ze SYSTEMS: BACK, ECONOMICS, PIN, TOTAL, obě záložky, BACK, SYSTEMS', [r.obrazky, r.varovani, p.s.kliky, p.s.obrazovka],
  [['png:cash', 'png:karta'], null, ['zpet', ...BEZNE], 'systemy']);

p = falesnyPanel({ start: 'menu' });
r = await projdi(p);
over('panel nechaný v hlavním menu: rovnou ECONOMICS, na konci SYSTEMS', [r.obrazky, p.s.kliky, p.s.obrazovka], [['png:cash', 'png:karta'], BEZNE, 'systemy']);

p = falesnyPanel({ start: 'info' });
r = await projdi(p);
over('SYSTEMS na jiné záložce (INFO): BACK a dál normálně', [r.obrazky, p.s.kliky, p.s.obrazovka], [['png:cash', 'png:karta'], ['zpet', ...BEZNE], 'systemy']);

p = falesnyPanel({ start: 'detail' });
r = await projdi(p);
over('panel o dvě úrovně hloub (třeba v nastavení): 2× BACK, pak normálně', [r.obrazky, p.s.kliky, p.s.obrazovka], [['png:cash', 'png:karta'], ['zpet', 'zpet', ...BEZNE], 'systemy']);

p = falesnyPanel({ start: 'pin' });
r = await projdi(p);
over('panel nechaný na zadávání PINu: BACK do menu, pak normálně', [r.obrazky, p.s.kliky, p.s.obrazovka], [['png:cash', 'png:karta'], ['zpet', ...BEZNE], 'systemy']);

p = falesnyPanel({ start: 'ekonomika' });
p.s.zalozka = 'karta';
r = await projdi(p);
over('Ekonomika už otevřená: bez PINu, obě záložky, BACK a SYSTEMS', [r.obrazky, p.s.kliky, p.s.obrazovka], [['png:cash', 'png:karta'], ['total', 'cash', 'karta', 'zpet', 'systemy'], 'systemy']);

p = falesnyPanel({ start: 'hlaseni' });
r = await projdi(p);
over('stránka bez BACK (hlášení na panelu): nic nezmáčkne', [Boolean(r.chyba?.includes('nic nezmáčkl')), p.s.kliky, p.s.obrazovka], [true, [], 'hlaseni']);

p = falesnyPanel({ ztratit: { zpet: 1 } });
r = await projdi(p);
over('první BACK se ztratí: zkusí ho znovu (jen protože tam BACK pořád vidí)', [r.obrazky, p.s.kliky.slice(0, 3)], [['png:cash', 'png:karta'], ['zpet', 'zpet', 'ekonomika']]);

p = falesnyPanel({ start: 'nastaveni', zasekle: ['nastaveni'] });
r = await projdi(p);
over('BACK nic nedělá: nejvýš 6×, pak chyba a upozornění, nic jiného nezmáčkne',
  [Boolean(r.chyba?.includes('Ani po 6× BACK')), Boolean(r.chyba?.endsWith(ZKONTROLUJ)), p.s.kliky.every((k) => k === 'zpet'), p.s.kliky.length <= 12],
  [true, true, true, true]);

p = falesnyPanel({ pokusy: '2' });
r = await projdi(p);
over('2 zbývající pokusy: PIN nezadá, BACK do menu, SYSTEMS a ohlásí', [Boolean(r.chyba?.includes('robot PIN nezadá')), p.s.kliky, p.s.pokusy, p.s.obrazovka],
  [true, ['zpet', 'ekonomika', 'zpet', 'systemy'], '2', 'systemy']);
p = falesnyPanel({ pokusy: '' });
r = await projdi(p);
over('nečitelný počet pokusů: PIN nezadá', [Boolean(r.chyba?.includes('neznámý počet')), p.s.kliky], [true, ['zpet', 'ekonomika', 'zpet', 'systemy']]);

p = falesnyPanel();
r = await projdi(p, '1111');
over('špatný PIN: jeden pokus, pak BACK, SYSTEMS a konec – nikdy znovu', [Boolean(r.chyba?.includes('PIN asi nesedí')), p.s.kliky, p.s.pokusy, p.s.zamceno, p.s.obrazovka],
  [true, ['zpet', 'ekonomika', '1', '1', '1', '1', 'zpet', 'systemy'], '2', false, 'systemy']);
for (let den = 2; den <= 5; den += 1) await projdi(p, '1111');   // další dny se špatným PINem
over('špatný PIN ani pět dní po sobě panel nezamkne (další dny už PIN nezadá)', [p.s.pokusy, p.s.zamceno, p.s.kliky.filter((k) => /^\d$/.test(k)).length, p.s.obrazovka], ['2', false, 4, 'systemy']);

p = falesnyPanel({ zalozkyFunguji: false });
r = await projdi(p);
over('záložka se nepřepne: Ekonomiku opustí (BACK), SYSTEMS a chyba', [Boolean(r.chyba?.includes('se nepřepnula')), p.s.kliky.slice(-2), p.s.obrazovka], [true, ['zpet', 'systemy'], 'systemy']);

p = falesnyPanel({ poEkonomice: 'hlaseni' });
r = await projdi(p);
over('po ECONOMICS stránka bez BACK: konec bez dalších kliků a upozornění', [Boolean(r.chyba?.includes('neukázal PIN ani Ekonomika')), Boolean(r.chyba?.endsWith(ZKONTROLUJ)), p.s.kliky],
  [true, true, ['zpet', 'ekonomika']]);

p = falesnyPanel({ ztratit: { ekonomika: 2 } });
r = await projdi(p);
over('ECONOMICS se 2× ztratí: konec, panel vrátí na SYSTEMS', [Boolean(r.chyba?.includes('neukázal PIN ani Ekonomika')), p.s.kliky, p.s.obrazovka],
  [true, ['zpet', 'ekonomika', 'ekonomika', 'systemy'], 'systemy']);
p = falesnyPanel({ ztratit: { ekonomika: 1 } });
r = await projdi(p);
over('první ECONOMICS se ztratí, druhé projde', [r.obrazky, p.s.kliky.slice(0, 4)], [['png:cash', 'png:karta'], ['zpet', 'ekonomika', 'ekonomika', '4']]);

p = falesnyPanel({ ztratit: { systemy: 1 } });
r = await projdi(p);
over('SYSTEMS na konci se ztratí: klepne ještě jednou', [r.obrazky, r.varovani, p.s.kliky.slice(-3), p.s.obrazovka], [['png:cash', 'png:karta'], null, ['zpet', 'systemy', 'systemy'], 'systemy']);
p = falesnyPanel({ poSystemech: 'menu' });
r = await projdi(p);
over('SYSTEMS se neotevře: Ekonomika je ale zavřená – bez upozornění', [r.obrazky, r.varovani, p.s.obrazovka], [['png:cash', 'png:karta'], null, 'menu']);

p = falesnyPanel({ zasekle: ['ekonomika'] });
r = await projdi(p);
over('z Ekonomiky nejde odejít: fotky jsou, ale s upozorněním do appky', [r.obrazky, r.varovani, p.s.obrazovka], [['png:cash', 'png:karta'], ZKONTROLUJ, 'ekonomika']);

// Zkouška cesty (duvod=zkouska): jen BACK do menu a SYSTEMS, Ekonomiky se nedotkne
const zkus = async (p) => { try { return { kde: await zkusCestu(p), chyba: null }; } catch (e) { return { kde: null, chyba: e.message }; } };
p = falesnyPanel();
let z = await zkus(p);
over('zkouška ze SYSTEMS: BACK, SYSTEMS – nic víc', [z.kde, p.s.kliky, p.s.obrazovka], ['systemy', ['zpet', 'systemy'], 'systemy']);
p = falesnyPanel({ start: 'detail' });
z = await zkus(p);
over('zkouška z hloubky: 2× BACK, SYSTEMS', [z.kde, p.s.kliky, p.s.obrazovka], ['systemy', ['zpet', 'zpet', 'systemy'], 'systemy']);
p = falesnyPanel({ start: 'ekonomika' });
z = await zkus(p);
over('zkouška z otevřené Ekonomiky: jen BACK a SYSTEMS, nic nefotí', [z.kde, p.s.kliky], ['systemy', ['zpet', 'systemy']]);
p = falesnyPanel({ start: 'hlaseni' });
z = await zkus(p);
over('zkouška na stránce bez BACK: nic nezmáčkne', [Boolean(z.chyba?.includes('nic nezmáčkl')), p.s.kliky], [true, []]);

const povolene = new Set(['ekonomika', 'systemy', 'zpet', 'total', 'cash', 'karta', ...'0123456789']);
over('ve všech průchodech kliká jen na povolená místa (BACK jen tam, kde je)', vsechnyKliky.flat().filter((k) => !povolene.has(k)), []);
over('ve výpisu nejsou žádné texty z panelu, jen názvy kroků', r.log.every((t) => !/png:|\d{3,}/.test(t)), true);

console.log(`Testy robota tržeb: ${ok} v pořádku, ${chyby.length} chyb.`);
if (chyby.length) { console.log(chyby.join('\n')); process.exit(1); }

