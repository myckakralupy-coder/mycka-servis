// Testy robota tržeb (scripts/panel_robot.mjs) bez panelu a bez sítě: napodobený panel hlídá, že robot kliká jen
// na povolená místa, PIN zadá jen při 3 zbývajících pokusech a po špatném PINu to znovu nezkusí (panel se nezamkne),
// že se z jakékoli stránky dostane do hlavního menu jen přes BACK, Ekonomiku vždycky opustí (i po chybě) a nechá
// panel na SYSTEMS, a že pozná obrazovky podle textů, jaké z nich Tesseract skutečně přečetl (4. a 5. 12. 2026, M2Web).
// Použití: node test/test_robot.mjs
import {
  BODY, ZKONTROLUJ, udajeRobota, jePosledniDen, priprava, zpravaPoCteni, druhObrazovky, projdiPanel, zkusCestu, ChybaRobota,
  projdiServis, snimekPanelu, motohodinyZRadku, zpravaMotohodin, PRIKAZY,
  kontrolaPanelu, fotkaKontroly, cervenaPole, spolecnaPole, rozdelPole, jeMotovlod, zpravaKontroly, nazevChyby, POLE_MOTOVLOD, RE_GEN,
  behVHlidaci, HLIDAC_MAX_MS, stavModemu, zpravaOffline,
} from '../scripts/panel_robot.mjs';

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
  systemy: { druh: 'systemy', zpet: ZPET_LISTA, nahoru: 'menu' },     // SYSTEMS – GEN (přehled)
  info: { druh: 'systemy', zpet: ZPET_LISTA, nahoru: 'menu' },        // SYSTEMS, jiná záložka (INFO)
  nastaveni: { druh: 'stranka', zpet: [1040, 30], nahoru: 'menu' },   // třeba SETTINGS
  detail: { druh: 'stranka', zpet: [1050, 26], nahoru: 'nastaveni' }, // o úroveň hloub
  hlaseni: { druh: 'jina', zpet: null },                              // hlášení bez BACK
  servis: { druh: 'servis', zpet: ZPET_LISTA, nahoru: 'menu' },       // SERVICE (záložky v liště, mezi nimi OPH)
  pinServis: { druh: 'pin', zpet: [1028, 28], nahoru: 'menu' },       // kdyby SERVICE chtěl PIN
};
const SERVIS_BOD = [867, 64];   // kde robot v menu najde nápis SERVICE (jinak se tam neklepe)
const OPH_BOD = [623, 28];      // záložka OPH v liště stránky SERVICE (5. 12., Michalův snímek)
const GEN_BOD = [173, 28];      // záložka „- GEN“ v liště SYSTEMS (5. 12.: lišta 4–229 px = SYS a GEN)
const vsechnyKliky = [];
function falesnyPanel({
  start = 'systemy', pokusy = '3', pin = '4821', poEkonomice = 'pin', zalozkyFunguji = true, ztratit = {}, zasekle = [], poSystemech = 'systemy',
  servisVMenu = true, poServisu = 'servis', pinServisu = '5555', ophVListe = true, motohodiny = { box1: 2572, box2: 3319, box3: 3307, box4: 2714, box5: 2516 },
  genVListe = true, chyby = () => [],
} = {}) {
  const s = { obrazovka: start, zadano: '', pokusy, zalozka: null, kliky: [], zamceno: false, cteni: 0 };
  const ztracene = { ...ztratit };
  vsechnyKliky.push(s.kliky);
  const ted = () => ({ druh: STRANKY[s.obrazovka].druh, png: `png:${s.obrazovka}`, zpet: STRANKY[s.obrazovka].zpet, gen: s.obrazovka === 'systemy' });
  const jmeno = (bod) => {
    const j = JSON.stringify(bod);
    if (STRANKY[s.obrazovka].zpet && j === JSON.stringify(STRANKY[s.obrazovka].zpet)) return 'zpet';
    if (j === JSON.stringify(SERVIS_BOD)) return 'servis';
    if (j === JSON.stringify(OPH_BOD)) return 'oph';
    if (j === JSON.stringify(GEN_BOD)) return 'gen';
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
    posledniSnimek: () => `png:${s.obrazovka}`,
    async najdi(png, re) { return s.obrazovka === 'menu' && servisVMenu && re.test('SERVICE') ? SERVIS_BOD : null; },
    async najdiVListe(png, re) {
      if (s.obrazovka === 'servis' && ophVListe && re.test('- OPH')) return OPH_BOD;
      if (['systemy', 'info'].includes(s.obrazovka) && genVListe && re.test('- GEN')) return GEN_BOD;
      return null;
    },
    async jeGen(x) { return Boolean(x?.gen); },
    async chybyPanelu(png) { s.cteni += 1; return chyby(png, s.cteni, s); },
    async cekejNaMotohodiny() { return s.obrazovka === 'servis' && s.zalozka === 'oph' && motohodiny ? { hodnoty: motohodiny, png: 'png:oph' } : null; },
    async klikni(bod) {
      const k = jmeno(bod);
      s.kliky.push(k);
      if (ztracene[k] > 0) { ztracene[k] -= 1; return; }   // panel klepnutí nezaregistroval
      const o = s.obrazovka;
      if (k === 'zpet') { if (!zasekle.includes(o)) s.obrazovka = STRANKY[o].nahoru; } else if (o === 'menu' && k === 'ekonomika') s.obrazovka = poEkonomice;
      else if (o === 'menu' && k === 'systemy') s.obrazovka = poSystemech;
      else if (o === 'menu' && k === 'servis') { s.obrazovka = poServisu; s.zalozka = null; } else if (o === 'servis' && k === 'oph') s.zalozka = 'oph';
      else if (['systemy', 'info'].includes(o) && k === 'gen') s.obrazovka = 'systemy';
      else if (o === 'pinServis' && /^\d$/.test(k)) {
        s.zadano += k;
        if (s.zadano.length === pinServisu.length) {
          if (s.zadano === pinServisu) { s.obrazovka = 'servis'; s.pokusy = '3'; } else {
            s.pokusy = String(Number(s.pokusy) - 1);
            if (s.pokusy === '0') s.zamceno = true;
          }
          s.zadano = '';
        }
      } else if (o === 'pin' && /^\d$/.test(k)) {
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

// ---------- Motohodiny: hlavní menu → SERVICE → OPH (prikaz=motohodiny) ----------
const servisem = async (p, volby = {}) => {
  const log = [];
  try {
    const v = await projdiServis(p, { log: (t) => log.push(t), ...volby });
    return { hodnoty: v.hodnoty, png: v.png, varovani: v.varovani, chyba: null, obrazovka: null, log };
  } catch (e) { return { hodnoty: null, chyba: e instanceof ChybaRobota ? e.message : `jiná chyba: ${e.message}`, obrazovka: e.obrazovka ?? null, log }; }
};
const PET = { box1: 2572, box2: 3319, box3: 3307, box4: 2714, box5: 2516 };
p = falesnyPanel();
r = await servisem(p);
over('motohodiny ze SYSTEMS: BACK, SERVICE, OPH, přečíst, BACK, SYSTEMS', [r.hodnoty, r.png, r.varovani, p.s.kliky, p.s.obrazovka],
  [PET, 'png:oph', null, ['zpet', 'servis', 'oph', 'zpet', 'systemy'], 'systemy']);
p = falesnyPanel({ start: 'menu' });
r = await servisem(p);
over('motohodiny z hlavního menu: rovnou SERVICE', p.s.kliky, ['servis', 'oph', 'zpet', 'systemy']);
p = falesnyPanel({ start: 'servis' });
r = await servisem(p);
over('panel už je v SERVICE: jen OPH a zpátky', [r.hodnoty, p.s.kliky], [PET, ['oph', 'zpet', 'systemy']]);
p = falesnyPanel({ start: 'detail' });
r = await servisem(p);
over('motohodiny z hloubky: 2× BACK, pak SERVICE', p.s.kliky, ['zpet', 'zpet', 'servis', 'oph', 'zpet', 'systemy']);
p = falesnyPanel({ start: 'ekonomika' });
r = await servisem(p);
over('panel nechaný v Ekonomice: BACK, pak SERVICE (Ekonomiku nefotí)', [r.hodnoty, p.s.kliky], [PET, ['zpet', 'servis', 'oph', 'zpet', 'systemy']]);
p = falesnyPanel({ servisVMenu: false });
r = await servisem(p);
over('SERVICE v menu není: nic dalšího nezmáčkne, vrátí panel na SYSTEMS a pošle obrázek menu',
  [Boolean(r.chyba?.includes('nenašel tlačítko SERVICE')), p.s.kliky, p.s.obrazovka, r.obrazovka], [true, ['zpet', 'systemy'], 'systemy', 'png:menu']);
p = falesnyPanel({ ophVListe: false });
r = await servisem(p);
over('OPH v liště není: BACK, SYSTEMS a chyba', [Boolean(r.chyba?.includes('nenašel záložku OPH')), p.s.kliky, p.s.obrazovka, r.obrazovka],
  [true, ['zpet', 'servis', 'zpet', 'systemy'], 'systemy', 'png:servis']);
p = falesnyPanel({ motohodiny: null });
r = await servisem(p);
over('čtení se neshodla: nic nezapíše, panel zpátky na SYSTEMS', [Boolean(r.chyba?.includes('nepřečetl')), p.s.kliky.slice(-2), p.s.obrazovka], [true, ['zpet', 'systemy'], 'systemy']);
p = falesnyPanel({ poServisu: 'pinServis' });
r = await servisem(p);
over('SERVICE chce PIN a robot ho nemá: žádné číslo nezadá, BACK a SYSTEMS',
  [Boolean(r.chyba?.includes('SERVICE chce PIN')), p.s.kliky.filter((k) => /^\d$/.test(k)).length, p.s.kliky.slice(-2), p.s.pokusy, p.s.obrazovka],
  [true, 0, ['zpet', 'systemy'], '3', 'systemy']);
p = falesnyPanel({ poServisu: 'pinServis' });
r = await servisem(p, { pinServis: '5555' });
over('SERVICE s PINem z tajného údaje: zadá ho jednou a přečte motohodiny', [r.hodnoty, p.s.kliky], [PET, ['zpet', 'servis', '5', '5', '5', '5', 'oph', 'zpet', 'systemy']]);
p = falesnyPanel({ poServisu: 'pinServis' });
r = await servisem(p, { pinServis: '1234' });
over('špatný pin_servis: jeden pokus, nikdy znovu, panel na SYSTEMS', [Boolean(r.chyba?.includes('pin_servis asi nesedí')), p.s.pokusy, p.s.zamceno, p.s.obrazovka], [true, '2', false, 'systemy']);
p = falesnyPanel({ poServisu: 'pinServis', pokusy: '2' });
r = await servisem(p, { pinServis: '5555' });
over('PIN servisu při 2 zbývajících pokusech nezadá', [Boolean(r.chyba?.includes('robot PIN nezadá')), p.s.kliky.filter((k) => /^\d$/.test(k)).length], [true, 0]);
p = falesnyPanel({ start: 'hlaseni' });
r = await servisem(p);
over('motohodiny na stránce bez BACK: nic nezmáčkne, obrázek pro appku', [Boolean(r.chyba?.includes('nic nezmáčkl')), p.s.kliky, r.obrazovka], [true, [], 'png:hlaseni']);
p = falesnyPanel({ zasekle: ['servis'] });
r = await servisem(p);
over('ze SERVICE nejde odejít: motohodiny jsou, ale s upozorněním', [r.hodnoty, r.varovani], [PET, ZKONTROLUJ]);

// ---------- Snímek (prikaz=snimek): vždycky přehled SYSTEMS – GEN (Michal 5. 12. večer) ----------
const snimkem = async (volby) => {
  const p = falesnyPanel(volby);
  const log = [];
  const v = await snimekPanelu(p, { log: (t) => log.push(t) });
  return { p, v, log };
};
for (const [start, kliky, popis] of [
  ['systemy', [], 'panel už je na SYSTEMS – GEN: nic nezmáčkne'],
  ['info', ['gen'], 'SYSTEMS na záložce INFO: jen záložka GEN'],
  ['menu', ['systemy'], 'hlavní menu: SYSTEMS (otevře se na GEN)'],
  ['ekonomika', ['zpet', 'systemy'], 'panel nechaný v Ekonomice: BACK a SYSTEMS'],
  ['servis', ['zpet', 'systemy'], 'panel v SERVICE: BACK a SYSTEMS'],
  ['detail', ['zpet', 'zpet', 'systemy'], 'panel o dvě úrovně hloub: 2× BACK a SYSTEMS'],
]) {
  const { p, v } = await snimkem({ start });
  over(`snímek z ${start}: ${popis}`, [v.png, v.prehled, p.s.kliky, p.s.obrazovka], ['png:systemy', true, kliky, 'systemy']);
}
let sn = await snimkem({ start: 'hlaseni' });
over('snímek na stránce bez BACK (hlášení): nic nezmáčkne, vyfotí ji', [sn.v.png, sn.v.prehled, Boolean(sn.v.proc?.includes('nic nezmáčkl')), sn.p.s.kliky], ['png:hlaseni', false, true, []]);
sn = await snimkem({ start: 'info', genVListe: false });
over('GEN v liště není: nic nezmáčkne, vyfotí, co je', [sn.v.png, sn.v.prehled, Boolean(sn.v.proc?.includes('nenašel záložku GEN')), sn.p.s.kliky], ['png:info', false, true, []]);
sn = await snimkem({ start: 'info', ztratit: { gen: 1 } });
over('první klepnutí na GEN se ztratí: zkusí ho ještě jednou', [sn.v.png, sn.v.prehled, sn.p.s.kliky], ['png:systemy', true, ['gen', 'gen']]);
sn = await snimkem({ start: 'info', ztratit: { gen: 2 } });
over('GEN se nepřepne ani podruhé: víc nezkouší', [sn.v.prehled, Boolean(sn.v.proc?.includes('ani na druhé')), sn.p.s.kliky], [false, true, ['gen', 'gen']]);
sn = await snimkem({ start: 'nastaveni', zasekle: ['nastaveni'] });
over('BACK nic nedělá: nejvýš 6×, vyfotí, co je', [sn.v.prehled, Boolean(sn.v.proc?.includes('Ani po 6× BACK')), sn.p.s.kliky.every((k) => k === 'zpet'), sn.v.png],
  [false, true, true, 'png:nastaveni']);
sn = await snimkem({ start: 'ekonomika', poSystemech: 'menu' });
over('SYSTEMS se z menu neotevře: vyfotí menu a řekne proč', [sn.v.prehled, sn.v.proc, sn.v.png], [false, 'SYSTEMS se z hlavního menu neotevřelo.', 'png:menu']);
over('snímek: ve výpisu jen názvy kroků', sn.log.every((t) => !/png:|\d{3,}/.test(t)), true);

// ---------- Kontrola chyb (prikaz=kontrola): červená pole na SYSTEMS – GEN, MOTOVLOD přeskočit ----------
const MOTOVLOD = { ...POLE_MOTOVLOD, nazev: 'WSPMP', text: 'MOTOVLOD' };
const FRWAT = { x: 1226, y: 98, w: 52, h: 20, nazev: 'FRWAT', text: 'LOW' };
const kontrolou = async (volby) => {
  const p = falesnyPanel(volby);
  const log = [];
  const v = await kontrolaPanelu(p, { log: (t) => log.push(t) });
  return { p, v, log };
};
let k = await kontrolou({ chyby: () => [MOTOVLOD] });
over('kontrola: svítí jen MOTOVLOD → bez chyb, nic nezmáčkne', [k.v.prehled, k.v.chyby, k.v.preskoceno.length, k.p.s.kliky, k.p.s.cteni], [true, [], 1, [], 2]);
k = await kontrolou({ chyby: () => [MOTOVLOD, FRWAT] });
over('kontrola: nová červená hláška je chyba, MOTOVLOD ne', [k.v.chyby.map(nazevChyby), k.v.preskoceno.map(nazevChyby), k.v.png], [['FRWAT – LOW'], ['WSPMP – MOTOVLOD'], 'png:systemy']);
over('kontrola: ve výpisu jen počty (žádné nápisy z panelu)', k.log.every((t) => !/png:|\d{3,}|LOW|FRWAT|MOTOVLOD /.test(t)), true);
k = await kontrolou({ chyby: (png, n) => (n === 1 ? [MOTOVLOD] : [MOTOVLOD, FRWAT]) });
over('kontrola: pole jen na jednom ze dvou snímků (panel dokresluje) se nepočítá', k.v.chyby, []);
k = await kontrolou({ chyby: (png, n) => (n === 1 ? [{ ...FRWAT, text: '' }] : [{ ...FRWAT, x: 1227, nazev: '' }]) });
over('kontrola: stejné pole o pixel vedle je totéž, nápisy z obou čtení', k.v.chyby.map(nazevChyby), ['FRWAT – LOW']);
k = await kontrolou({ chyby: () => [{ ...POLE_MOTOVLOD, x: 443, y: 210, nazev: '', text: '' }] });
over('kontrola: pole pod WSPMP s nepřečteným nápisem se přeskočí (podle místa)', [k.v.chyby, k.v.preskoceno.length], [[], 1]);
k = await kontrolou({ chyby: () => [{ x: 700, y: 400, w: 110, h: 25, nazev: '', text: 'M0T0VL0D' }] });
over('kontrola: nápis MOTOVLOD jinde na obrazovce se přeskočí taky', [k.v.chyby, k.v.preskoceno.length], [[], 1]);
k = await kontrolou({ chyby: () => Array.from({ length: 14 }, (_, i) => ({ x: 100 + i * 60, y: 600, w: 50, h: 20, nazev: 'X', text: `E${i}` })) });
over('kontrola: chyb nejvýš 10', k.v.chyby.length, 10);
k = await kontrolou({ start: 'info', chyby: () => [FRWAT] });
over('kontrola ze záložky INFO: jen GEN a čte', [k.p.s.kliky, k.v.chyby.length], [['gen'], 1]);
k = await kontrolou({ start: 'ekonomika', chyby: () => [] });
over('kontrola z Ekonomiky: BACK, SYSTEMS a bez chyb', [k.p.s.kliky, k.v.prehled, k.v.chyby], [['zpet', 'systemy'], true, []]);
k = await kontrolou({ start: 'hlaseni', chyby: () => [FRWAT] });
over('kontrola na stránce bez BACK: nic nezmáčkne, chyby nehlásí, jen že se nepovedla', [k.v.prehled, k.v.chyby, k.p.s.kliky, k.p.s.cteni, k.v.png], [false, [], [], 0, 'png:hlaseni']);
k = await kontrolou({ chyby: (png, n, st) => { if (n === 1) st.obrazovka = 'info'; return [FRWAT]; } });
over('kontrola: někdo mezi snímky přepne záložku → nic nehlásí', [k.v.prehled, Boolean(k.v.proc?.includes('přestal ukazovat')), k.v.chyby], [false, true, []]);

// MOTOVLOD i zkomolený Tesseractem
for (const [t, je] of [['MOTOVLOD', true], ['M0T0VL0D', true], ['MOTOVL0O', true], ['OTOVLO', true], ['NOTOVLOD', true], ['motovlod ', true], ['MOTO VLOD', true],
  ['MOTOR', false], ['LOW', false], ['', false], ['WSPMP', false], ['OVERLOAD', false], ['TEMP HIGH', false]]) {
  over(`MOTOVLOD? „${t}“`, jeMotovlod(t), je);
}
over('rozdělení: popisek WSPMP se přeskočí i jinde', rozdelPole([{ x: 10, y: 300, w: 60, h: 20, nazev: 'WSPMP', text: 'ERR' }]).preskoceno.length, 1);
over('společná pole: jiná velikost není totéž pole', spolecnaPole([FRWAT], [{ ...FRWAT, w: 120 }]), []);
over('název chyby bez nápisů', nazevChyby({}), 'červené pole na přehledu');
over('záložka GEN: nápis s pomlčkou i bez', [RE_GEN.test('- GEN'), RE_GEN.test('-GEN'), RE_GEN.test('GENERAL'), RE_GEN.test('- TOTAL')], [true, true, false, false]);

// Zprávy do appky
const ok0 = { prehled: true, chyby: [], preskoceno: [MOTOVLOD] };
over('zpráva: bez chyb', zpravaKontroly(ok0, { nove: 0 }), 'Panel bez chyb. MOTOVLOD přeskočeno (kotel nemáte).');
over('zpráva: nová chyba', zpravaKontroly({ prehled: true, chyby: [FRWAT], preskoceno: [] }, { nove: 1 }), 'Na panelu svítí červeně: FRWAT – LOW. Nová chyba – upozornění odešlo všem (appka a e-maily).');
over('zpráva: trvající chyba', zpravaKontroly({ prehled: true, chyby: [FRWAT], preskoceno: [] }, { nove: 0, trvaji: 1 }), 'Na panelu svítí červeně: FRWAT – LOW. Hlášená už dřív – upozornění znovu nechodí.');
over('zpráva: zkouška', zpravaKontroly({ prehled: true, chyby: [FRWAT], preskoceno: [] }, { zkouska: true }), 'Na panelu svítí červeně: FRWAT – LOW. Zkouška – upozornění se neposílá.');
over('zpráva: zmizelo', zpravaKontroly(ok0, { vyreseno: 1 }), 'Panel bez chyb. Zmizelo z panelu: 1. MOTOVLOD přeskočeno (kotel nemáte).');
// fotka ke kontrole (7. 12.): přehled pokaždé, s chybou zvýrazněný, bez přehledu nic
{
  const zv = async (png, chyby) => `${png}+${chyby.length}`;
  over('fotka kontroly: bez chyby holý přehled', await fotkaKontroly({ prehled: true, png: 'P', chyby: [] }, zv), 'P');
  over('fotka kontroly: s chybou zvýrazněná', await fotkaKontroly({ prehled: true, png: 'P', chyby: [FRWAT] }, zv), 'P+1');
  over('fotka kontroly: zvýraznění nevyšlo → přehled', await fotkaKontroly({ prehled: true, png: 'P', chyby: [FRWAT] }, async () => { throw new Error('x'); }), 'P');
  over('fotka kontroly: bez přehledu nic', await fotkaKontroly({ prehled: false, png: 'P', chyby: [] }, zv), null);
}
over('zpráva: nepovedlo se', zpravaKontroly({ prehled: false, proc: 'Panel neodpovídá.' }), 'Kontrola nevyšla: Panel neodpovídá.');

// Červená pole ze surových pixelů (jako snímek SYSTEMS – GEN 5. 12.: čára pod lištou, pole MOTOVLOD s tmavým písmem,
// oblouk budíku, malá červená značka; navíc jedno nové pole)
{
  const W = 1280;
  const H = 800;
  const rgb = (kanaly) => {
    const px = new Uint8Array(W * H * kanaly);
    const bod = (x, y, [r, g, b]) => { const i = (y * W + x) * kanaly; px[i] = r; px[i + 1] = g; px[i + 2] = b; if (kanaly === 4) px[i + 3] = 255; };
    const obdelnik = (x0, y0, w, h, barva) => { for (let y = y0; y < y0 + h; y += 1) for (let x = x0; x < x0 + w; x += 1) bod(x, y, barva); };
    obdelnik(0, 53, W, 10, [226, 2, 0]);                         // čára pod lištou
    obdelnik(442, 209, 110, 25, [223, 0, 8]);                    // MOTOVLOD
    for (let i = 0; i < 8; i += 1) obdelnik(452 + i * 11, 215, 6, 13, [60, 0, 0]);   // písmena (tmavá)
    for (let a = 0; a < 90; a += 1) {                            // oblouk budíku BOILER (tloušťka 3 px)
      for (let r = 30; r < 33; r += 1) bod(Math.round(620 + r * Math.cos((Math.PI * (180 + a)) / 180)), Math.round(280 + r * Math.sin((Math.PI * (180 + a)) / 180)), [230, 20, 20]);
    }
    obdelnik(670, 262, 8, 22, [230, 20, 20]);                    // úzká značka
    obdelnik(1226, 98, 52, 20, [200, 10, 10]);                   // nové červené pole
    obdelnik(1236, 103, 30, 10, [255, 255, 255]);                // bílý nápis v něm
    obdelnik(300, 500, 60, 20, [200, 120, 40]);                  // oranžové pole – není červené
    return px;
  };
  over('červená pole z pixelů (RGB)', cervenaPole(rgb(3), W, H, 3), [{ x: 1226, y: 98, w: 52, h: 20 }, { x: 442, y: 209, w: 110, h: 25 }]);
  over('červená pole z pixelů (RGBA)', cervenaPole(rgb(4), W, H, 4).length, 2);
}

// Čtení řádků OPH (texty, jaké vrací Tesseract)
const radky = (...t) => t.map((text, y) => ({ text, y }));
over('řádky OPH', motohodinyZRadku(radky('WASH BAY 1 2572 h', 'WASH BAY 2 3319 h', 'WASH BAY 3 3307 h', 'WASH BAY 4 2714 h', 'WASH BAY 5 2516 h')), PET);
over('řádky OPH: oddělovač tisíců, svislá čára, h hned za číslem', motohodinyZRadku(radky('WASH BAY 1 | 2 572 h', 'WASH BAY2 3319h', 'WASH BAY 3 3,307 h')),
  { box1: 2572, box2: 3319, box3: 3307 });
over('řádky OPH: „BAY l“ podle pořadí, když je řádků přesně 5', motohodinyZRadku(radky('WASH BAY l 2572 h', 'WASH BAY 2 3319 h', 'WASH BAY 3 3307 h', 'WASH BAY 4 2714 h', 'WASH BAY 5 2516 h')), PET);
over('řádky OPH: bez čísla boxu a jen 4 řádky → nehádá', motohodinyZRadku(radky('WASH BAY l 2572 h', 'WASH BAY 2 3319 h', 'WASH BAY 3 3307 h', 'WASH BAY 4 2714 h')),
  { box2: 3319, box3: 3307, box4: 2714 });
over('řádky OPH: cizí čísla na stránce se nepočítají', motohodinyZRadku(radky('SERVICE INTERVAL 150 h', 'OPERATING HOURS', 'WASH BAY 1 2572 h')), { box1: 2572 });
over('řádky OPH: desetinné motohodiny jen celé', motohodinyZRadku(radky('WASH BAY 1 2572.5 h')), { box1: 2572 });
over('zpráva: všech 5', zpravaMotohodin({ ulozeno: ['box1', 'box2', 'box3', 'box4', 'box5'], preskoceno: {} }), 'Motohodiny všech 5 boxů zapsané i s fotkou obrazovky OPH.');
over('zpráva: 4 z 5 a proč', zpravaMotohodin({ ulozeno: ['box1', 'box2', 'box4', 'box5'], preskoceno: { box3: 'dnes už zapsal člověk' } }), 'Zapsáno 4 z 5 boxů. Box 3: dnes už zapsal člověk.');
over('zpráva: nic', zpravaMotohodin({ ulozeno: [], preskoceno: { box1: 'nepřečteno' } }), 'Motohodiny se nezapsaly. Box 1: nepřečteno.');

// Údaje a příprava pro další příkazy
over('motohodiny a snímek nepotřebují PIN Ekonomiky', udajeRobota('ucet=a\njmeno=b\nheslo=c\nvnc=d', { pin: false }), { ucet: 'a', jmeno: 'b', heslo: 'c', vnc: 'd' });
over('pin_servis nepovinně', udajeRobota('ucet=a\njmeno=b\nheslo=c\nvnc=d\npin=1234\npin_servis=987654').pin_servis, '987654');
over('pin_servis jen číslice', chyba(() => udajeRobota('ucet=a\njmeno=b\nheslo=c\nvnc=d\npin=1234\npin servis=12ab')), 'pin_servis v tajném údaji PANEL_ROBOT musí být jen číslice (4–8).');
process.env.PANEL_BOT_KLIC = 'mkb_' + 'a'.repeat(64);
const BEH = '11111111-2222-4333-8444-555555555555';
over('příprava: motohodiny bez PINu Ekonomiky', priprava({ PANEL_ROBOT: 'ucet=a\njmeno=b\nheslo=c\nvnc=d', PANEL_ROBOT_PRIKAZ: 'motohodiny', PANEL_ROBOT_BEH: BEH }), null);
over('příprava: snímek jen z appky (s číslem běhu)', priprava({ PANEL_ROBOT: UDAJE, PANEL_ROBOT_PRIKAZ: 'snimek' }), 'Snímek, kontrola a motohodiny jdou spustit jen z appky (Servis → Panel myčky).');
over('příprava: kontrola jen z appky (s číslem běhu)', priprava({ PANEL_ROBOT: UDAJE, PANEL_ROBOT_PRIKAZ: 'kontrola' }), 'Snímek, kontrola a motohodiny jdou spustit jen z appky (Servis → Panel myčky).');
over('příprava: kontrola bez PINu Ekonomiky', priprava({ PANEL_ROBOT: 'ucet=a\njmeno=b\nheslo=c\nvnc=d', PANEL_ROBOT_PRIKAZ: 'kontrola', PANEL_ROBOT_BEH: BEH, PANEL_ROBOT_DUVOD: 'kontrola' }), null);
over('robot umí kontrolu', PRIKAZY.includes('kontrola'), true);
over('příprava: neznámý příkaz', priprava({ PANEL_ROBOT: UDAJE, PANEL_ROBOT_PRIKAZ: 'smaz' }), 'Robot neumí příkaz „smaz“.');
over('příprava: motohodiny po půlnoci klidně (konec měsíce se týká jen Ekonomiky)', priprava({ PANEL_ROBOT: UDAJE, PANEL_ROBOT_PRIKAZ: 'motohodiny', PANEL_ROBOT_DUVOD: 'konec_mesice', PANEL_ROBOT_BEH: BEH }, new Date('2027-01-01T00:20:00+01:00')), null);
process.env.PANEL_BOT_KLIC = '';
over('SERVICE (nápis SER v liště)', druhObrazovky({ ekonomika: '', systemy: '', titulek: 'SER', passcode: '', total: '- GEN', cash: '', karta: '', zpet: 'BACK' }), 'servis');

const povolene = new Set(['ekonomika', 'systemy', 'servis', 'oph', 'gen', 'zpet', 'total', 'cash', 'karta', ...'0123456789']);
over('ve všech průchodech kliká jen na povolená místa (BACK jen tam, kde je)', vsechnyKliky.flat().filter((k) => !povolene.has(k)), []);
over('ve výpisu nejsou žádné texty z panelu, jen názvy kroků', r.log.every((t) => !/png:|\d{3,}/.test(t)), true);

// ---------- Hlídač (Michal 7. 12.: robot zůstává přihlášený, db/038) ----------
{
  const H = '11111111-2222-4333-8444-555555555555';
  const B = '99999999-8888-4777-8666-555555555555';
  process.env.PANEL_BOT_KLIC = 'mkb_' + 'a'.repeat(64);
  over('hlídač je mezi příkazy', PRIKAZY.includes('hlidac'), true);
  over('hlídač skončí před limitem GitHubu (6 h)', HLIDAC_MAX_MS < 6 * 3600 * 1000 && HLIDAC_MAX_MS > 5 * 3600 * 1000, true);
  over('příprava: hlídač s číslem od databáze, bez PINu', priprava({ PANEL_ROBOT: 'ucet=a\njmeno=b\nheslo=c\nvnc=d', PANEL_ROBOT_PRIKAZ: 'hlidac', PANEL_ROBOT_BEH: H }), null);
  over('příprava: hlídač ručně bez čísla ne', Boolean(priprava({ PANEL_ROBOT: UDAJE, PANEL_ROBOT_PRIKAZ: 'hlidac' })?.includes('databáze')), true);

  // běh v hlídači: obrazovka panelu se po běhu vždycky zavře, číslo běhu se vrátí hlídači
  const zaznam = [];
  const pripoj = async () => { zaznam.push('otevřeno'); return { panel: {}, zavri: async () => { zaznam.push('zavřeno'); } }; };
  const hlasit = async (stav, zprava) => { zaznam.push(`${stav}:${process.env.PANEL_ROBOT_BEH}:${zprava}`); };
  let behVidel = null;
  let r = await behVHlidaci({ id: B, prikaz: 'kontrola', duvod: 'kontrola' }, {
    u: {}, pripoj, hlidac: H, hlasit, log: () => {},
    udelej: async (u, prikaz, duvod, p) => { behVidel = [prikaz, duvod, process.env.PANEL_ROBOT_BEH]; await p(); },
  });
  over('hlídač: běh dostane svoje číslo a příkaz', [r, behVidel], [true, ['kontrola', 'kontrola', B]]);
  over('hlídač: obrazovka panelu se po běhu zavře, číslo zpátky hlídače', [zaznam, process.env.PANEL_ROBOT_BEH, process.env.PANEL_ROBOT_PRIKAZ],
    [['otevřeno', 'zavřeno'], H, 'hlidac']);
  zaznam.length = 0;
  r = await behVHlidaci({ id: B, prikaz: 'snimek' }, {
    u: {}, pripoj, hlidac: H, hlasit, log: () => {},
    udelej: async (u, prikaz, duvod, p) => { await p(); throw new ChybaRobota('Obrazovka panelu zmizela.'); },
  });
  over('hlídač: chyba běhu se nahlásí u běhu, hlídač jede dál', [r, zaznam], [false, ['otevřeno', `chyba:${B}:Obrazovka panelu zmizela.`, 'zavřeno']]);
  zaznam.length = 0;
  r = await behVHlidaci({ id: B, prikaz: 'motohodiny' }, {
    u: {}, pripoj, hlidac: H, hlasit, log: () => {}, maxMs: 50,
    udelej: async (u, prikaz, duvod, p) => { await p(); await new Promise((ok2) => setTimeout(ok2, 300)); throw new Error('pozdě'); },
  });
  await new Promise((ok2) => setTimeout(ok2, 350));   // dobíhající běh nesmí shodit proces
  over('hlídač: zaseknutý běh ukončí po čase a obrazovku zavře', [r, zaznam.length, zaznam[1]?.startsWith(`chyba:${B}:Běh trval moc dlouho`), zaznam[2]],
    [false, 3, true, 'zavřeno']);
  zaznam.length = 0;
  r = await behVHlidaci({ id: B, prikaz: 'kontrola' }, {
    u: {}, hlidac: H, hlasit, log: () => {}, pripoj: async () => { throw new ChybaRobota('M2Web hned po přihlášení odhlásil – zkus to za chvíli.'); },
    udelej: async (u, prikaz, duvod, p) => { await p(); },
  });
  over('hlídač: nepřipojí se → chyba u běhu, nic otevřeného', [r, zaznam], [false, [`chyba:${B}:M2Web hned po přihlášení odhlásil – zkus to za chvíli.`]]);
}

// ---------- Modem offline (Michal 15. 12., text stránky zařízení v M2Web z 15. 12. 2026) ----------
{
  const stranka = 'Device : Ehrle_PL_CZ_K_Kralupy MiMe DEVICES Alerts All Ehrle_PL_CZ_K_Kralupy 26.3.1-0 Ehrle_PL_CZ_K_Kralupy OFFLINE 4-Bay ModulLine, Sys 4, RIM, SLM, CM2 LTE Ewon Details Offline since 2026-12-08T20:46:00Z Serial number';
  over('modem offline i s časem', stavModemu(stranka), { stav: 'offline', od: '2026-12-08T20:46:00.000Z' });
  over('modem offline bez času', stavModemu('Ehrle_PL_CZ_K_Kralupy\nOFFLINE\nEwon'), { stav: 'offline', od: null });
  over('modem online', stavModemu('Ehrle_PL_CZ_K_Kralupy ONLINE Details Serial number'), { stav: 'online', od: null });
  over('stránka se ještě načítá', stavModemu('Talk2M DEVICES Alerts All'), { stav: null, od: null });
  over('zpráva do appky v pražském čase', zpravaOffline('2026-12-08T20:46:00Z').startsWith('Modem na myčce je bez internetu od 8. 12. 21:46 '), true);
  over('zpráva bez času', zpravaOffline(null).startsWith('Modem na myčce je bez internetu (M2Web'), true);
}

// ---------- Vypínače připojování k panelu (Michal 15. 12.): robot se zeptá před každým připojením ----------
{
  const { procNesmi } = await import('../scripts/panel_robot.mjs');
  const dotazy = [];
  over('vypínače: zapnuté → smí', [await procNesmi('denne', async (t) => { dotazy.push(t); return { smi: true }; }), dotazy], [null, [{ akce: 'smi', duvod: 'denne' }]]);
  over('vypínače: vypnuté → důvod do appky', await procNesmi('konec_mesice', async () => ({ smi: false, zprava: 'Nepřipojeno k panelu. Čtení tržeb na konci měsíce je vypnuté.' })), 'Nepřipojeno k panelu. Čtení tržeb na konci měsíce je vypnuté.');
  over('vypínače: bez důvodu je to tlačítko, divná odpověď = nesmí', [await procNesmi(null, async (t) => ({ smi: t.duvod === 'rucne' })), await procNesmi('rucne', async () => ({}))], [null, 'Nepřipojeno k panelu. Připojování je v appce vypnuté.']);
  const e = await procNesmi('rucne', async () => { throw new Error('HTTP 500'); }).then(() => null, (x) => x);
  over('vypínače: server neodpoví → nepřipojí se', [Boolean(e), e?.message.includes('HTTP 500') && e.message.includes('nepřipojil')], [true, true]);
}

console.log(`Testy robota tržeb: ${ok} v pořádku, ${chyby.length} chyb.`);
if (chyby.length) { console.log(chyby.join('\n')); process.exit(1); }

