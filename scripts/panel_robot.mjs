// Robot panelu myčky – jeden robot s příkazy (PANEL_ROBOT_PRIKAZ, db/029):
//   ekonomika  (Michal 4. 12. 2026): „skript, který se připojí přes dvojí přihlášení k panelu na myčce, klikne
//              na Ekonomiku, vyťuká PIN, udělá screenshot dvou tabů – hotové platby a kreditky –, vyčte čísla a zapíše“,
//   motohodiny (Michal 5. 12.): „stejný skript jako na vyčítání ekonomiky, ale na motohodiny na každý den večer – je to
//              servis v hlavním menu a pak záložka OPH“: hlavní menu → SERVICE → OPH, přečte WASH BAY 1–5 dvakrát po sobě
//              (obě čtení se musí shodnout), pošle čísla i fotku obrazovky do schránky a databáze je zapíše do motohodin,
//   snimek     (Michal 5. 12.): „tlačítko zobrazit hlavní panel, abych viděl, že je vše OK“ – a večer: „bude ukazovat
//              vždy systém, kde je přehled funkčnosti“: dá panel na SYSTEMS, záložku GEN (přehled), a vyfotí ho,
//   kontrola   (Michal 5. 12.): „každou půlhodinu otevři systém hlavní přehled, zkontroluj chyby a kdyby se objevila
//              nějaká chyba, pošli to všem do aplikace jako alert i na osobní e-maily … jen když není nikdo v práci“:
//              SYSTEMS – GEN, na snímku najde červená pole (hlášky panelu svítí červeně), přečte je a pošle databázi;
//              upozornění rozešle databáze a server webu. „MOTOVLOD není chyba, nemáme kotel. Tuto hlášku úplně
//              ignoruj“ – MOTOVLOD (pole pod čerpadlem WSPMP) robot přeskočí vždycky.
// Tlačítka SERVICE, OPH a GEN robot najde podle nápisu na právě vyfocené obrazovce (přečte ho a teprve pak klepne).
// Když něco nevyjde, pošle do appky (jen správci) i obrázek obrazovky, kterou viděl.
//
// Cesta (ověřená 4. a 5. 12. v Michalově prohlížeči):
//   M2Web (Talk2M: účet, jméno, heslo) → zařízení Ehrle_PL_CZ_K_Kralupy → Touchpanel = vzdálená obrazovka
//   (VNC v prohlížeči přes Guacamole, heslo VNC) → stránka, na které panel zrovna je (obvykle SYSTEMS – GEN)
//   → BACK až do hlavního menu → ECONOMICS → Enter Passcode (PIN, 4 číslice, panel dovolí 3 pokusy) → ECO / TOTAL
//   → záložka CASH CZK a CREDIT CARD → BACK do hlavního menu → SYSTEMS.
// Panel reaguje pomalu: nová stránka naskočí 3–6 s po klepnutí (5. 12.), robot proto na každou změnu čeká až 15 s.
// Screenshoty jsou přesné pixely obrazovky panelu (1280 × 800). Robot je pošle do schránky panel-bot a hned je přečte
// stejný skript jako dřív (scripts/panel_bot.mjs, Tesseract): jisté čtení se zapíše do Tržby → Počítadla, nejisté
// počká v appce na kontrolu. Obrázky zůstanou v appce u zápisu.
//
// Bezpečnost panelu (je to řízení myčky):
//   - kliká jen na BACK vpravo nahoře, SYSTEMS, ECONOMICS a SERVICE v hlavním menu, číslice PINu, „- TOTAL“, CASH CZK,
//     CREDIT CARD a záložky OPH a GEN; BACK, SERVICE, OPH a GEN zmáčkne jen tam, kde nápis na právě vyfocené obrazovce
//     našel a přečetl; snímek a kontrola zmáčknou jen BACK, SYSTEMS a GEN (a když panel už je na SYSTEMS – GEN, nic),
//   - panel může být na jakékoli stránce (Michal 5. 12.: „hlavní panel nemusí být v systému, ale na jiné stránce –
//     skript by si to měl umět dát do hlavního menu, než bude spouštět ekonomiku“): do hlavního menu se dostane jen
//     přes BACK (nejvýš 6×); stránku bez BACK (třeba hlášení na panelu) nechá být, nic nezmáčkne a skončí,
//   - každou obrazovku nejdřív pozná (texty na známých místech, barva záložky); když po klepnutí nenaskočí ta, kterou
//     čeká, dál nepokračuje,
//   - PIN zadá jen tehdy, když panel ukazuje 3 zbývající pokusy, a nikdy ne znovu: když po PINu nenaskočí Ekonomika,
//     vrátí se BACK a skončí chybou – panel se kvůli robotovi nikdy nezamkne,
//   - na konci – i po chybě – vždycky opustí Ekonomiku i SERVICE: BACK do hlavního menu a pak SYSTEMS (Michal 5. 12.:
//     „je nutný vždy hlavně opustit ekonomiku zpět aspoň do menu, lépe na hlavní panel – system“). Když se to
//     nepovede, napíše to do appky, ať se na panel někdo podívá.
//
// Spouští ho databáze přes GitHub Actions (.github/workflows/panel-robot.yml, db/026_robot_trzeb.sql): tlačítkem
// v appce (Tržby → Počítadla) a vždy poslední den v měsíci ve 23:30 pražského času (Michal 4. 12.: „zápis vždy poslední
// den v měsíci v půl dvanácté večer“ a „tlačítko pro ruční spuštění zápisu s uložením fotek“). Číslo běhu dostane
// od databáze a průběžně hlásí appce, jak to jde (robot_stav, s klíčem bota). Potřebuje tajné údaje repozitáře:
//   PANEL_ROBOT     – víceřádkový text (Michal ho vloží sám, appka ani skript ho nikde nevypisují):
//                       ucet=…   (Talk2M Account)
//                       jmeno=…  (Talk2M Username)
//                       heslo=…  (Talk2M Password)
//                       vnc=…    (heslo VNC, druhé přihlášení)
//                       pin=…    (PIN Ekonomiky, 4 číslice)
//                       pin_servis=… (nepovinné: PIN pro SERVICE, kdyby ho panel chtěl; bez něj robot PIN nezadá)
//   PANEL_BOT_KLIC  – klíč bota ze Správy → Nastavení → 🤖 Bot tržeb (už nastavený kvůli čtení)
//   npm install --no-save playwright@1.65.2 tesseract.js@7.0.0 sharp@0.34 @tesseract.js-data/eng@1.0.0
//   npx playwright install --with-deps --only-shell chromium
// Repozitář je veřejný: do výpisu nejde žádné číslo, heslo, obrázek ani odkaz na obrázek.
import { pathToFileURL } from 'node:url';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

export const SIRKA = 1280;
export const VYSKA = 800;
const M2WEB = 'https://m2web.talk2m.com/';
const ZARIZENI = process.env.PANEL_ZARIZENI || 'Ehrle_PL_CZ_K_Kralupy';
const ADRESA = process.env.PANEL_BOT_ADRESA || 'https://mylyuujwzcvfsenkhmal.supabase.co/functions/v1/panel-bot';

/** Kam robot kliká (pixely obrazovky panelu 1280 × 800). Nic jiného nezmáčkne. */
export const BODY = {
  systemy: [400, 63],                    // hlavní menu: SYSTEMS
  ekonomika: [400, 183],                 // hlavní menu: ECONOMICS
  klavesy: {                             // Enter Passcode: klávesnice
    1: [518, 504], 2: [640, 504], 3: [761, 504],
    4: [518, 559], 5: [640, 559], 6: [761, 559],
    7: [518, 614], 8: [640, 614], 9: [761, 614],
    0: [640, 670],
  },
  zpet: [1045, 26],                      // BACK vpravo nahoře na obrazovce PINu a v Ekonomice (jinde ho robot hledá)
  total: [173, 25],                      // záložka „- TOTAL“
  cash: [350, 205],                      // záložka CASH CZK
  karta: [933, 205],                     // záložka CREDIT CARD
};

/** Kde jsou texty, podle kterých robot pozná obrazovku (výřezy pro Tesseract). */
export const OBLASTI = {
  systemy: { left: 322, top: 48, width: 156, height: 32 },      // „SYSTEMS“ v hlavním menu
  ekonomika: { left: 322, top: 168, width: 156, height: 32 },   // „ECONOMICS“ v hlavním menu
  titulek: { left: 8, top: 10, width: 100, height: 36 },        // první tlačítko lišty: „SYS“, „- ECO“, „PASSWORD“
  passcode: { left: 540, top: 182, width: 200, height: 38 },    // „Enter Passcode“
  pokusy: { left: 505, top: 396, width: 40, height: 34 },       // číslo v „3 : attempts remaining“
  total: { left: 128, top: 10, width: 96, height: 30 },         // „- TOTAL“ (na SYSTEMS tu je záložka „- GEN“, vybraná svítí zeleně)
  cash: { left: 280, top: 190, width: 140, height: 32 },        // „CASH CZK“ (zelená, když je vybraná)
  karta: { left: 860, top: 190, width: 146, height: 32 },       // „CREDIT CARD“
  lista: { left: 0, top: 6, width: 1280, height: 44 },          // horní lišta stránek: tlačítka (a v ní BACK)
  obsah: { left: 0, top: 90, width: 1280, height: 480 },        // SERVICE → OPH: řádky WASH BAY 1–5 s motohodinami
  cela: { left: 0, top: 0, width: 1280, height: 800 },          // celá obrazovka (hledání tlačítka SERVICE v menu)
};
const BOXY = ['box1', 'box2', 'box3', 'box4', 'box5'];
export const PRIKAZY = ['ekonomika', 'motohodiny', 'snimek', 'kontrola', 'hlidac'];
// Hlídač (db/038): zůstane přihlášený v M2Web a dělá běhy, které mu dá databáze; jak dlouho nejvýš (GitHub dovolí 6 h).
export const HLIDAC_MAX_MS = (5 * 60 + 45) * 60 * 1000;
export const HLIDAC_BEH_MAX_MS = 8 * 60 * 1000;   // jeden běh v hlídači (když se zasekne, hlídač ho ukončí a jede dál)
/** Záložka GEN v liště SYSTEMS („- GEN“, Tesseract občas „-GEN“). */
export const RE_GEN = /(^|[^A-Z])GEN([^A-Z]|$)/i;
/**
 * Pole pod WSPMP (čerpadlo okruhu kotle) na SYSTEMS – GEN, kde pořád svítí červeně MOTOVLOD (snímek 5. 12. 2026,
 * pixely panelu). Michal 5. 12.: „MOTOVLOD není chyba, nemáme kotel. Tuto hlášku úplně ignoruj.“ Robot ho přeskočí
 * vždycky – i když by se nápis nepřečetl; nápis MOTOVLOD přeskočí kdekoli na obrazovce.
 */
export const POLE_MOTOVLOD = { x: 442, y: 209, w: 110, h: 25 };

export class ChybaRobota extends Error {}

/**
 * Data modemu (Michal 15. 12.: „modem se vždy po několika přihlášeních deaktivuje“). Modem na myčce má SIM s daty na
 * měsíc (4 GB). Otevřená obrazovka panelu je žere pořád, i když se na ni nikdo nedívá – 7.–8. 12. ji robot držel
 * otevřenou 28 hodin a modem pak zůstal bez internetu. Proto se obrazovka otevře jen na chvíli, kolik přišlo dat se počítá
 * (robot_data) a když M2Web hlásí modem offline, robot se k panelu vůbec nesnaží.
 */
export const prenos = { bajtu: 0, ms: 0, spojeni: 0 };

/** Stav modemu z textu stránky zařízení v M2Web: { stav: 'offline' | 'online' | null, od } („Offline since 2026-12-08T20:46:00Z“). */
export function stavModemu(text) {
  const t = String(text || '').replace(/\s+/g, ' ');
  const od = /offline since:?\s*(\d{4}-\d\d-\d\dT[\d:.]+Z?)/i.exec(t)?.[1];
  const cas = od && !Number.isNaN(Date.parse(od)) ? new Date(od).toISOString() : null;
  if (cas || /\bOFFLINE\b/.test(t)) return { stav: 'offline', od: cas };
  if (/\bONLINE\b/.test(t) || /online since/i.test(t)) return { stav: 'online', od: null };
  return { stav: null, od: null };
}

const vPrazeCesky = (iso) => new Intl.DateTimeFormat('cs-CZ', { timeZone: 'Europe/Prague', day: 'numeric', month: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
/** Věta do appky, když je modem bez internetu. */
export const zpravaOffline = (od) => `Modem na myčce je bez internetu${od ? ` od ${vPrazeCesky(od)}` : ''} (M2Web ho hlásí jako offline), na panel se teď na dálku nedá podívat. Nejspíš došla data na jeho SIM, nebo měsíční limit účtu Talk2M.`;

/** Údaje z tajného údaje PANEL_ROBOT: řádky „klíč=hodnota“ (nebo „klíč: hodnota“), klíče i česky. PIN Ekonomiky jen pro ni. */
export function udajeRobota(text, { pin = true } = {}) {
  const klice = {
    ucet: 'ucet', 'účet': 'ucet', account: 'ucet',
    jmeno: 'jmeno', 'jméno': 'jmeno', username: 'jmeno', uzivatel: 'jmeno', 'uživatel': 'jmeno',
    heslo: 'heslo', password: 'heslo',
    vnc: 'vnc', heslo_vnc: 'vnc', vnc_heslo: 'vnc',
    pin: 'pin',
    pin_servis: 'pin_servis', pin_service: 'pin_servis', servis_pin: 'pin_servis',
  };
  const u = {};
  for (const radek of String(text || '').split(/\r?\n/)) {
    const m = /^\s*([^=:]+?)\s*[=:]\s*(.*?)\s*$/.exec(radek);
    const k = m && klice[m[1].toLowerCase().replace(/\s+/g, '_')];
    if (k && m[2] && !u[k]) u[k] = m[2];
  }
  const nazvy = { ucet: 'ucet (Talk2M Account)', jmeno: 'jmeno (Username)', heslo: 'heslo (Password)', vnc: 'vnc (heslo VNC)', pin: 'pin (PIN Ekonomiky)' };
  const chybi = Object.keys(nazvy).filter((k) => !u[k] && (k !== 'pin' || pin));
  if (chybi.length) throw new ChybaRobota(`V tajném údaji PANEL_ROBOT chybí: ${chybi.map((k) => nazvy[k]).join(', ')}.`);
  if ((pin || u.pin) && !/^\d{4}$/.test(u.pin)) throw new ChybaRobota('PIN v tajném údaji PANEL_ROBOT musí mít přesně 4 číslice.');
  if (u.pin_servis && !/^\d{4,8}$/.test(u.pin_servis)) throw new ChybaRobota('pin_servis v tajném údaji PANEL_ROBOT musí být jen číslice (4–8).');
  return u;
}

/** Je v Praze poslední den v měsíci? (Zápis konce měsíce, který se kvůli GitHubu opozdil až po půlnoci, nemá smysl.) */
export function jePosledniDen(ted = new Date()) {
  const zitra = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Prague', day: '2-digit' }).format(new Date(ted.getTime() + 24 * 3600 * 1000));
  return zitra === '01';
}

// ---------- Hlášení do appky (stav u tlačítka v Počítadlech) ----------
const ZNACKA = '/tmp/panel-robot-nahlaseno';   // chyba už je nahlášená – krok „spadl“ ji nepřepíše obecnou zprávou
const klicBota = () => String(process.env.PANEL_BOT_KLIC || '').replace(/[\s"]+/g, '').replace(/^(bearer)+/i, '');
function konfigurace() {
  const text = readFileSync(new URL('../config.js', import.meta.url), 'utf8');
  return { url: (/supabaseUrl:\s*'([^']+)'/.exec(text) || [])[1], klic: (/supabaseKlic:\s*'([^']+)'/.exec(text) || [])[1] };
}
/** Pošle appce stav běhu (bezi / hotovo / chyba). Když se to nepovede, robot pokračuje dál. */
export async function hlas(stav, zprava) {
  const beh = process.env.PANEL_ROBOT_BEH || '';
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(beh) || !klicBota()) return;
  if (stav === 'chyba') { try { writeFileSync(ZNACKA, '1'); } catch { /* jen značka */ } }
  try {
    const { url, klic } = konfigurace();
    const r = await fetch(`${url}/rest/v1/rpc/robot_stav`, {
      method: 'POST',
      headers: { apikey: klic, Authorization: `Bearer ${klic}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_klic: klicBota(), p_beh: beh, p_stav: stav, p_zprava: zprava, p_odkaz: process.env.PANEL_ROBOT_ODKAZ || null }),
    });
    if (!r.ok) console.log(`Hlášení do appky nevyšlo (HTTP ${r.status}).`);
  } catch (e) {
    console.log(`Hlášení do appky nevyšlo (${e.message}).`);
  }
}

/**
 * Která obrazovka panelu to je, podle textů na známých místech (a jestli robot v horní liště našel BACK – texty.zpet):
 * menu (hlavní menu), pin, ekonomika, systemy (SYSTEMS, kterákoli záložka), servis (SERVICE, kterákoli záložka),
 * stranka (jiná stránka s BACK), nebo jina.
 */
export function druhObrazovky(texty) {
  const t = (k) => String(texty[k] || '').toUpperCase().replace(/\s+/g, ' ');
  const zpet = /BACK/.test(t('zpet'));
  if (/PASS ?CODE/.test(t('passcode'))) return 'pin';
  if (/TOTAL/.test(t('total')) && (/CASH/.test(t('cash')) || /CRED|CARD/.test(t('karta')))) return 'ekonomika';
  if (!zpet && /ECONOM/.test(t('ekonomika')) && /SYSTEM/.test(t('systemy'))) return 'menu';
  if (zpet && /\bSYS\b/.test(t('titulek'))) return 'systemy';
  if (zpet && /\bSER(V|VI|VIS|VICE)?\b/.test(t('titulek'))) return 'servis';
  if (zpet) return 'stranka';
  return 'jina';
}

/** Jak robot obrazovky jmenuje ve výpisu (z panelu do výpisu nejde žádný text kromě nápisů tlačítek). */
const NAZVY = { menu: 'hlavní menu', pin: 'zadávání PINu', ekonomika: 'Ekonomika', systemy: 'SYSTEMS', servis: 'SERVICE', stranka: 'jiná stránka', jina: 'neznámá obrazovka' };
/** Obrazovky, ze kterých se robot umí dostat do hlavního menu (všechny mají BACK, menu je cíl). */
export const ZNAME = ['menu', 'pin', 'ekonomika', 'systemy', 'servis', 'stranka'];
/** Varování do appky, když robot panel nedostal zpátky do menu ani na SYSTEMS. */
export const ZKONTROLUJ = 'Pozor: robot nedostal panel zpátky do menu – podívej se na panel (M2Web), jestli nezůstal v Ekonomice.';

/**
 * Z jakékoli stránky do hlavního menu: jen tlačítkem BACK vpravo nahoře, které robot na právě vyfocené obrazovce
 * našel a přečetl (s.zpet), nejvýš `max`×. Nic jiného nezmáčkne. Vrací obrazovku hlavního menu, jinak vyhodí chybu.
 */
export async function doMenu(panel, s, { log = () => {}, max = 6 } = {}) {
  for (let stisku = 0; s.druh !== 'menu'; stisku += 1) {
    if (!s.zpet) throw new ChybaRobota(`Panel ukazuje ${NAZVY[s.druh] || NAZVY.jina} bez tlačítka BACK – robot tam nic nezmáčkl.`);
    if (stisku >= max) throw new ChybaRobota(`Ani po ${max}× BACK panel neukázal hlavní menu – robot dál nic nemačká.`);
    log(`Panel: ${NAZVY[s.druh]} → BACK`);
    await panel.klikni(s.zpet);
    s = await panel.cekejNaZmenu(s, ZNAME, 15000);
  }
  return s;
}

/** Z hlavního menu do Ekonomiky: ECONOMICS a PIN (jen při 3 zbývajících pokusech, nikdy podruhé). */
async function otevriEkonomiku(panel, s, pin, log) {
  log('Panel: hlavní menu → ECONOMICS.');
  await panel.klikni(BODY.ekonomika);
  s = await panel.cekejNaZmenu(s, ['pin', 'ekonomika'], 15000);
  if (s.druh === 'menu') {   // klepnutí se ztratilo (panel ho nezaregistroval) – ještě jednou, na stejné tlačítko
    log('Panel pořád ukazuje hlavní menu – klepnu na ECONOMICS ještě jednou.');
    await panel.klikni(BODY.ekonomika);
    s = await panel.cekejNaZmenu(s, ['pin', 'ekonomika'], 15000);
  }
  if (s.druh === 'ekonomika') return s;
  if (s.druh !== 'pin') throw new ChybaRobota('Po ECONOMICS se neukázal PIN ani Ekonomika – robot končí.');
  return zadejPin(panel, s, pin, ['ekonomika'], log,
    'Po PINu nenaskočila Ekonomika – PIN asi nesedí. Robot ho znovu nezkouší; oprav PIN v tajném údaji PANEL_ROBOT.');
}

/** PIN jen při 3 zbývajících pokusech a jen jednou – panel se kvůli robotovi nikdy nezamkne. */
async function zadejPin(panel, s, pin, cile, log, chybaPinu) {
  const pokusy = String(await panel.pokusy(s.png) || '').trim();
  if (pokusy !== '3') {
    throw new ChybaRobota(`Panel hlásí ${pokusy ? `${pokusy} zbývající pokusy` : 'neznámý počet pokusů'} na PIN – robot PIN nezadá, aby se panel nezamkl. `
      + 'Zadej PIN jednou ručně (pokusy se vrátí na 3), pak to robot zase zvládne.');
  }
  for (const c of pin) {
    await panel.klikni(BODY.klavesy[c]);
    await panel.cekej(450);
  }
  s = await panel.cekejNa(cile, 20000);
  if (!cile.includes(s.druh)) throw new ChybaRobota(chybaPinu);
  log('PIN přijat.');
  return s;
}

/** V Ekonomice: TOTAL a screenshoty záložek [CASH CZK, CREDIT CARD]. */
async function vyfotTotal(panel, log) {
  await panel.klikni(BODY.total);
  await panel.cekej(900);
  const obrazky = [];
  for (const [nazev, bod, oblast] of [['CASH CZK', BODY.cash, OBLASTI.cash], ['CREDIT CARD', BODY.karta, OBLASTI.karta]]) {
    await panel.klikni(bod);
    const png = await panel.snimekZalozky(oblast);
    if (!png) throw new ChybaRobota(`Záložka ${nazev} se nepřepnula – robot končí.`);
    obrazky.push(png);
    log(`Ekonomika → TOTAL → ${nazev} ✓`);
  }
  return obrazky;
}

/**
 * Z obrazovky `s` (známé, s BACK) do SYSTEMS: BACK do hlavního menu a SYSTEMS (když se klepnutí ztratí, ještě jednou).
 * Vrací obrazovku, kterou panel pak ukazuje; když BACK nejde, vyhodí chybu (doMenu).
 */
async function doSystemu(panel, s, log) {
  s = await doMenu(panel, s, { log });
  for (let pokus = 1; pokus <= 2 && s.druh === 'menu'; pokus += 1) {
    log(pokus === 1 ? 'Panel: hlavní menu → SYSTEMS.' : 'Panel pořád ukazuje hlavní menu – klepnu na SYSTEMS ještě jednou.');
    await panel.klikni(BODY.systemy);
    s = await panel.cekejNaZmenu(s, ['systemy', 'stranka'], 15000);
  }
  return s;
}

/**
 * Úklid na konci (i po chybě): pryč z Ekonomiky – BACK do hlavního menu – a SYSTEMS. Nikdy nevyhodí chybu.
 * Vrací, kde panel nechal: 'systemy', 'menu' (SYSTEMS se neotevřelo – Ekonomika je ale zavřená), nebo null.
 */
export async function nechNaSystemech(panel, { log = () => {} } = {}) {
  try {
    let s = await panel.cekejNa(ZNAME, 15000);
    if (s.druh === 'systemy') { log('Panel je na SYSTEMS ✓'); return 'systemy'; }
    s = await doSystemu(panel, s, log);
    if (s.druh === 'systemy') { log('Panel nechán na SYSTEMS ✓'); return 'systemy'; }
    if (s.druh === 'stranka') { log('Panel nechán na stránce za tlačítkem SYSTEMS (nápis SYS se nepřečetl) ✓'); return 'systemy'; }
    if (s.druh === 'menu') { log('SYSTEMS se neotevřelo – panel zůstal v hlavním menu (Ekonomika je zavřená).'); return 'menu'; }
    log(`Po SYSTEMS panel ukazuje ${NAZVY[s.druh] || NAZVY.jina} – zkontroluj ho.`);
    return null;
  } catch (e) {
    log(`Návrat panelu do menu nevyšel: ${e.message}`);
    return null;
  }
}

/**
 * Projde panel a vrátí { obrazky: [CASH CZK, CREDIT CARD], varovani }. `panel` umí:
 *   cekejNa(druhy, ms) → { druh, png, zpet }   (čeká, až panel ukáže jednu z obrazovek; jinak vrátí tu poslední;
 *                                              zpet = kam klepnout na BACK, null když na obrazovce není)
 *   cekejNaZmenu(predtim, druhy, ms) → totéž, ale počítá jen obrazovku, která se od `predtim` změnila (panel je pomalý)
 *   klikni([x, y]), cekej(ms), pokusy(png) → text čísla zbývajících pokusů,
 *   snimekZalozky(oblast) → png | null   (počká, až záložka svítí zeleně a obrazovka se přestane měnit)
 */
export async function projdiPanel(panel, pin, { log = () => {} } = {}) {
  let s = await panel.cekejNa(ZNAME, 40000);
  if (s.druh === 'jina') throw new ChybaRobota('Panel neukazuje žádnou stránku, kterou robot zná, ani tlačítko BACK (třeba hlášení na panelu) – robot nic nezmáčkl.');
  log(`Panel ukazuje: ${NAZVY[s.druh]}.`);
  let obrazky;
  try {
    if (s.druh !== 'ekonomika') {
      s = await doMenu(panel, s, { log });
      s = await otevriEkonomiku(panel, s, pin, log);
    }
    obrazky = await vyfotTotal(panel, log);
  } catch (e) {
    const kde = await nechNaSystemech(panel, { log });
    if (!kde) e.message = `${e.message} ${ZKONTROLUJ}`;
    throw e;
  }
  const kde = await nechNaSystemech(panel, { log });
  return { obrazky, varovani: kde ? null : ZKONTROLUJ };
}

/**
 * Zkouška cesty po panelu bez Ekonomiky (duvod=zkouska, spouští se ručně na GitHubu): z aktuální stránky přes BACK
 * do hlavního menu a zpátky na SYSTEMS. ECONOMICS ani PIN se nedotkne, nic nefotí ani nezapisuje.
 */
export async function zkusCestu(panel, { log = () => {} } = {}) {
  let s = await panel.cekejNa(ZNAME, 40000);
  if (s.druh === 'jina') throw new ChybaRobota('Panel neukazuje žádnou stránku, kterou robot zná, ani tlačítko BACK – robot nic nezmáčkl.');
  log(`Panel ukazuje: ${NAZVY[s.druh]}.`);
  s = await doMenu(panel, s, { log });
  log('Hlavní menu ✓ (Ekonomiku zkouška neotevírá).');
  const kde = await nechNaSystemech(panel, { log });
  if (!kde) throw new ChybaRobota(ZKONTROLUJ);
  return kde;
}

// ---------- Motohodiny: hlavní menu → SERVICE → OPH (Michal 5. 12.) ----------

/**
 * Motohodiny z řádků obrazovky OPH („WASH BAY 1   2572 h“): { box1: 2572, … }. Řádek bez čitelného čísla boxu se vezme
 * podle pořadí shora, jen když je takových řádků přesně pět (Tesseract občas přečte „BAY 1“ jako „BAY l“).
 */
export function motohodinyZRadku(radky) {
  const out = {};
  const bezCisla = [];
  for (const r of [...(radky || [])].sort((a, b) => (a.y ?? 0) - (b.y ?? 0))) {
    const t = String(r.text || '').replace(/[|]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!/BAY|WASH/i.test(t)) continue;
    const m = /BAY\s*([1-5])(?![0-9])\D*?(\d{1,3}(?:[ .,]\d{3})+|\d{1,7})(?:[.,]\d{1,2})?\s*h\b/i.exec(t)
      || /BAY\s*([1-5])(?![0-9])\D*?(\d{2,7})(?:[.,]\d{1,2})?\s*$/i.exec(t);
    if (m) {
      const box = `box${m[1]}`;
      if (!(box in out)) out[box] = Number(m[2].replace(/[ .,]/g, ''));
      continue;
    }
    const c = /(?:BAY|WASH)\D*?(\d{2,7})(?:[.,]\d{1,2})?\s*h\b/i.exec(t.replace(/BAY\s*\S/i, 'BAY '));
    bezCisla.push(c ? Number(c[1]) : null);
  }
  const radkuCelkem = Object.keys(out).length + bezCisla.length;
  if (radkuCelkem === 5 && Object.keys(out).length < 5) {
    // pořadí shora: chybějící boxy doplní řádky bez čitelného čísla boxu (jen když sedí počet)
    const volne = BOXY.filter((b) => !(b in out));
    if (volne.length === bezCisla.length) volne.forEach((b, i) => { if (Number.isFinite(bezCisla[i])) out[b] = bezCisla[i]; });
  }
  return Object.fromEntries(BOXY.filter((b) => Number.isFinite(out[b])).map((b) => [b, out[b]]));
}

/** Z hlavního menu do SERVICE: tlačítko robot najde podle nápisu na právě vyfocené obrazovce, jinam neklepne. */
async function otevriServis(panel, s, pinServis, log) {
  const bod = await panel.najdi(s.png, /^SERV[A-Z0-9]{0,4}$/i);   // SERVICE (Tesseract občas „SERVlCE“)
  if (!bod) {
    const videl = panel.napisy?.() || [];
    throw new ChybaRobota(`V hlavním menu jsem nenašel tlačítko SERVICE – robot nic nezmáčkl.${videl.length ? ` Přečetl jsem: ${videl.join(', ')}.` : ''}`);
  }
  log('Panel: hlavní menu → SERVICE.');
  await panel.klikni(bod);
  s = await panel.cekejNaZmenu(s, ['servis', 'pin', 'stranka'], 15000);
  if (s.druh === 'menu') {   // klepnutí se ztratilo
    log('Panel pořád ukazuje hlavní menu – klepnu na SERVICE ještě jednou.');
    await panel.klikni(bod);
    s = await panel.cekejNaZmenu(s, ['servis', 'pin', 'stranka'], 15000);
  }
  if (s.druh === 'pin') {
    if (!pinServis) {
      throw new ChybaRobota('SERVICE chce PIN a robot ho nezná – nic nezadal. Když má motohodiny číst robot, doplň do tajného údaje '
        + 'PANEL_ROBOT řádek pin_servis=… (nebo je zapisujte ručně jako dřív).');
    }
    s = await zadejPin(panel, s, pinServis, ['servis', 'stranka'], log,
      'Po PINu nenaskočil SERVICE – pin_servis asi nesedí. Robot ho znovu nezkouší; oprav ho v tajném údaji PANEL_ROBOT.');
  }
  if (s.druh !== 'servis' && s.druh !== 'stranka') throw new ChybaRobota('Po SERVICE nenaskočila stránka servisu – robot končí.');
  return s;
}

/** Na stránce SERVICE: záložka OPH (najde ji v horní liště podle nápisu) a dvě shodná čtení motohodin po sobě. */
async function prectiOph(panel, s, log) {
  const bod = await panel.najdiVListe(s.png, /(^|[^A-Z0-9])[O0Q]PH([^A-Z]|$)/i);   // „- OPH“ (i „0PH“)
  if (!bod) {
    const videl = panel.napisy?.() || [];
    throw new ChybaRobota(`Na stránce SERVICE jsem v horní liště nenašel záložku OPH – robot dál nic nemačká.${videl.length ? ` V liště jsem přečetl: ${videl.join(' | ')}.` : ''}`);
  }
  log('SERVICE → OPH.');
  await panel.klikni(bod);
  const po = await panel.cekejNaZmenu(s, ['servis', 'stranka'], 15000);
  if (po.zmena === false) {   // horní lišta se do 15 s nezměnila – klepnutí se asi ztratilo
    log('Záložka OPH se nepřepnula – klepnu ještě jednou.');
    await panel.klikni(bod);
  }
  const v = await panel.cekejNaMotohodiny(45000);
  if (!v || !Object.keys(v.hodnoty).length) throw new ChybaRobota('Na záložce OPH jsem motohodiny nepřečetl (dvě čtení po sobě se neshodla).');
  log(`OPH ✓ přečteno ${Object.keys(v.hodnoty).length} z 5 boxů.`);
  return v;
}

/**
 * Motohodiny (prikaz=motohodiny): z jakékoli stránky BACK do hlavního menu, SERVICE, OPH, přečíst – a vždycky zpátky
 * do menu a na SYSTEMS. Vrací { hodnoty: { box1: … }, png (obrazovka OPH), varovani }. `panel` umí navíc:
 *   najdi(png, re) → [x, y] | null          (nápis kdekoli na obrazovce, třeba SERVICE v hlavním menu)
 *   najdiVListe(png, re) → [x, y] | null    (tlačítko v horní liště podle nápisu, třeba OPH)
 *   cekejNaMotohodiny(ms) → { hodnoty, png } | null   (dvě čtení po sobě, platí jen shodná čísla)
 *   posledniSnimek() → png                  (co robot viděl naposledy – při chybě jde do appky)
 */
export async function projdiServis(panel, { pinServis = null, log = () => {} } = {}) {
  let s = await panel.cekejNa(ZNAME, 40000);
  if (s.druh === 'jina') {
    const e = new ChybaRobota('Panel neukazuje žádnou stránku, kterou robot zná, ani tlačítko BACK (třeba hlášení na panelu) – robot nic nezmáčkl.');
    e.obrazovka = s.png;
    throw e;
  }
  log(`Panel ukazuje: ${NAZVY[s.druh]}.`);
  let v;
  try {
    if (s.druh !== 'servis') {
      s = await doMenu(panel, s, { log });
      s = await otevriServis(panel, s, pinServis, log);
    }
    v = await prectiOph(panel, s, log);
  } catch (e) {
    e.obrazovka = panel.posledniSnimek?.() || null;   // co robot viděl, než panel vrátil na SYSTEMS
    const kde = await nechNaSystemech(panel, { log });
    if (!kde) e.message = `${e.message} ${ZKONTROLUJ}`;
    throw e;
  }
  const kde = await nechNaSystemech(panel, { log });
  return { hodnoty: v.hodnoty, png: v.png, nejiste: v.nejiste || {}, varovani: kde ? null : ZKONTROLUJ };
}

// ---------- Přehled SYSTEMS – GEN: snímek a kontrola chyb (Michal 5. 12. večer) ----------

/** Svítí na SYSTEMS záložka GEN (přehled)? Skutečný panel to pozná podle zeleně záložky (panel.jeGen). */
const jeGen = async (panel, s) => Boolean(s?.png) && (panel.jeGen ? Boolean(await panel.jeGen(s)) : s.druh === 'systemy');

/**
 * Hlavní přehled panelu – SYSTEMS, záložka GEN („přehled funkčnosti“: čerpadla, tlaky, teploty, hlášky). Z jakékoli
 * stránky přes BACK do hlavního menu a SYSTEMS (jako na konci každého příkazu); na SYSTEMS klepne na záložku GEN v liště,
 * jen když nesvítí (není vybraná). Když panel už je na SYSTEMS – GEN, nezmáčkne nic. Stránku bez BACK (třeba hlášení
 * na panelu) nechá být. Vrací { s, prehled: true } nebo { s, prehled: false, proc } – s = obrazovka, kterou panel ukazuje.
 */
export async function naPrehled(panel, { log = () => {} } = {}) {
  let s = await panel.cekejNa(ZNAME, 40000);
  if (s.druh === 'jina') {
    return { s, prehled: false, proc: 'Panel ukazuje obrazovku, kterou robot nezná, bez tlačítka BACK (třeba hlášení na panelu) – nic nezmáčkl.' };
  }
  log(`Panel ukazuje: ${NAZVY[s.druh]}.`);
  if (s.druh !== 'systemy') {
    try {
      s = await doSystemu(panel, s, log);
    } catch (e) {
      return { s: { ...s, png: panel.posledniSnimek?.() || s.png }, prehled: false, proc: e.message };
    }
    if (s.druh !== 'systemy' && s.druh !== 'stranka') {
      return { s, prehled: false, proc: s.druh === 'menu' ? 'SYSTEMS se z hlavního menu neotevřelo.' : `Po SYSTEMS panel ukazuje ${NAZVY[s.druh] || NAZVY.jina}.` };
    }
  }
  for (let pokus = 1; pokus <= 2 && !(await jeGen(panel, s)); pokus += 1) {
    const bod = await panel.najdiVListe(s.png, RE_GEN);
    if (!bod) {
      const videl = panel.napisy?.() || [];
      return { s, prehled: false, proc: `V horní liště SYSTEMS jsem nenašel záložku GEN – dál nic nemačkám.${videl.length ? ` V liště jsem přečetl: ${videl.join(' | ')}.` : ''}` };
    }
    log(pokus === 1 ? 'SYSTEMS → GEN.' : 'Záložka GEN se nepřepnula – klepnu ještě jednou.');
    await panel.klikni(bod);
    s = await panel.cekejNaZmenu(s, ['systemy', 'stranka'], 15000);
  }
  if (!(await jeGen(panel, s))) return { s, prehled: false, proc: 'Záložka GEN se ani na druhé klepnutí nepřepnula.' };
  log('Panel: SYSTEMS – GEN (přehled) ✓');
  return { s, prehled: true };
}

/**
 * Snímek panelu (prikaz=snimek): přehled SYSTEMS – GEN (počká, až se dokreslí). Když se tam robot nedostane, vyfotí,
 * co panel ukazuje. Vrací { png, druh, prehled, proc }.
 */
export async function snimekPanelu(panel, { log = () => {} } = {}) {
  const p = await naPrehled(panel, { log });
  if (!p.prehled) {
    log('Na přehled SYSTEMS – GEN se robot nedostal – vyfoceno, co panel ukazuje.');
    return { png: p.s.png, druh: p.s.druh, prehled: false, proc: p.proc };
  }
  await panel.cekej(2500);   // hodnoty a hlášky po přepnutí naskakují postupně
  const s = await panel.cekejNa(['systemy', 'stranka'], 10000);
  return { png: s.png || p.s.png, druh: 'systemy', prehled: true, proc: null };
}

// Nápisy na panelu pro porovnání: velká písmena, záměny Tesseractu (0/Q → O, 1/I/| → L, U/Y → V), jen písmena.
const pismena = (t) => String(t || '').toUpperCase().replace(/[0QØ]/g, 'O').replace(/[1I|!]/g, 'L').replace(/[UY]/g, 'V').replace(/[^A-Z]/g, '');
function vzdalenost(a, b) {   // Levenshtein: kolik písmen je jinak
  const d = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    let predtim = d[0];
    d[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const x = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, predtim + (a[i - 1] === b[j - 1] ? 0 : 1));
      predtim = x;
    }
  }
  return d[b.length];
}
/** Je to hláška MOTOVLOD – i jak ji Tesseract občas zkomolí („M0T0VL0D“, „OTOVLO“, „MOTOVL0O“)? */
export function jeMotovlod(text) {
  const t = pismena(text);
  if (t.length < 4) return false;
  if (/MOTOV|OVLOD|TOVLO/.test(t) || 'MOTOVLOD'.includes(t)) return true;
  return vzdalenost(t, 'MOTOVLOD') <= 2;
}
const blizko = (a, b, tol = 15) => Math.abs(a.x - b.x) <= tol && Math.abs(a.y - b.y) <= tol && Math.abs(a.w - b.w) <= tol && Math.abs(a.h - b.h) <= tol;

/** Jasně červená (hláška MOTOVLOD 223/0/8, čára pod lištou 226/2/0); oranžová, hnědá ani tmavě červené písmo ne. */
export const jeCervena = (r, g, b) => r > 140 && g < 100 && b < 100 && r - Math.max(g, b) > 80;

/**
 * Červená pole na obrazovce (hlášky panelu svítí červeně – 5. 12. MOTOVLOD pod WSPMP, 110 × 25 px): souvislé plochy
 * jasně červených pixelů aspoň 24 × 12 px, z poloviny a víc vyplněné (písmo uvnitř je díra). Červené oblouky budíků
 * (BOILER, FULL) a tenké čáry ne; horní lišta a červená čára pod ní (y < odY) se nepočítají.
 * px = surové pixely (RGB nebo RGBA). Vrací [{ x, y, w, h }] (levý horní roh, rozměr).
 */
export function cervenaPole(px, sirka, vyska, kanaly = 3, { odY = 66 } = {}) {
  const n = sirka * vyska;
  const cervena = new Uint8Array(n);
  for (let y = odY; y < vyska; y += 1) {
    for (let x = 0; x < sirka; x += 1) {
      const i = (y * sirka + x) * kanaly;
      if (jeCervena(px[i], px[i + 1], px[i + 2])) cervena[y * sirka + x] = 1;
    }
  }
  const videno = new Uint8Array(n);
  const zasobnik = new Int32Array(n);
  const pole = [];
  for (let start = 0; start < n; start += 1) {
    if (!cervena[start] || videno[start]) continue;
    let sp = 0;
    zasobnik[sp++] = start;
    videno[start] = 1;
    let pocet = 0; let x0 = sirka; let y0 = vyska; let x1 = -1; let y1 = -1;
    while (sp) {
      const j = zasobnik[--sp];
      pocet += 1;
      const x = j % sirka;
      const y = (j - x) / sirka;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      for (const k of [x > 0 ? j - 1 : -1, x < sirka - 1 ? j + 1 : -1, y > 0 ? j - sirka : -1, y < vyska - 1 ? j + sirka : -1]) {
        if (k >= 0 && cervena[k] && !videno[k]) { videno[k] = 1; zasobnik[sp++] = k; }
      }
    }
    const w = x1 - x0 + 1;
    const h = y1 - y0 + 1;
    if (w >= 24 && h >= 12 && pocet >= 0.5 * w * h) pole.push({ x: x0, y: y0, w, h });
  }
  return pole;
}

/** Pole, která jsou na obou snímcích (stejné místo a velikost ±15 px); nápisy z toho čtení, které je přečetlo. */
export function spolecnaPole(a, b) {
  return (b || []).flatMap((x) => {
    const y = (a || []).find((z) => blizko(x, z));
    return y ? [{ ...x, nazev: x.nazev || y.nazev || '', text: x.text || y.text || '' }] : [];
  });
}

/** Rozdělí červená pole na chyby a přeskočené (MOTOVLOD kdekoli, pole pod WSPMP vždycky). Chyb nejvýš 10. */
export function rozdelPole(pole) {
  const chyby = [];
  const preskoceno = [];
  for (const p of pole || []) {
    if (jeMotovlod(p.text) || jeMotovlod(p.nazev) || blizko(p, POLE_MOTOVLOD) || /SPMP/.test(pismena(p.nazev))) preskoceno.push(p);
    else if (chyby.length < 10) chyby.push(p);
  }
  return { chyby, preskoceno };
}

/**
 * Kontrola chyb (prikaz=kontrola): přehled SYSTEMS – GEN a na něm červená pole ze dvou snímků 3 s po sobě – platí
 * jen pole, která jsou na obou (panel po přepnutí dokresluje). MOTOVLOD (pole pod WSPMP) přeskočí. `panel` umí navíc
 *   chybyPanelu(png) → [{ x, y, w, h, nazev, text }]   (červená pole: nápis uvnitř a popisek nad polem)
 * Vrací { prehled, chyby, preskoceno, png, proc }.
 */
export async function kontrolaPanelu(panel, { log = () => {} } = {}) {
  const p = await naPrehled(panel, { log });
  if (!p.prehled) return { prehled: false, proc: p.proc, chyby: [], preskoceno: [], png: p.s?.png || null };
  const prvni = await panel.chybyPanelu(p.s.png);
  await panel.cekej(3000);
  const s = await panel.cekejNa(['systemy', 'stranka'], 10000);
  if (!(await jeGen(panel, s))) {
    return { prehled: false, proc: 'Panel během kontroly přestal ukazovat SYSTEMS – GEN (někdo na něm kliká?).', chyby: [], preskoceno: [], png: s.png };
  }
  const pole = spolecnaPole(prvni, await panel.chybyPanelu(s.png));
  const { chyby, preskoceno } = rozdelPole(pole);
  log(`Kontrola: červených polí ${pole.length}, přeskočeno ${preskoceno.length} (MOTOVLOD), chyb ${chyby.length}.`);
  return { prehled: true, chyby, preskoceno, png: s.png, proc: null };
}

/** Jak chybu jmenovat v appce a v upozornění: „WSWAT – LOW“ (popisek nad polem – nápis v poli). */
export const nazevChyby = (c) => [c?.nazev, c?.text].filter(Boolean).join(' – ') || 'červené pole na přehledu';

/** Shrnutí kontroly pro appku; d = odpověď databáze ({ nove, trvaji, vyreseno, zkouska }). */
export function zpravaKontroly(v, d = {}) {
  if (!v.prehled) return `Kontrola nevyšla: ${v.proc}`;
  const casti = [];
  if (!v.chyby.length) casti.push('Panel bez chyb.');
  else {
    casti.push(`Na panelu svítí červeně: ${v.chyby.map(nazevChyby).join(', ')}.`);
    if (d.zkouska) casti.push('Zkouška – upozornění se neposílá.');
    else casti.push(Number(d.nove) ? 'Nová chyba – upozornění odešlo všem (appka a e-maily).' : 'Hlášená už dřív – upozornění znovu nechodí.');
  }
  if (Number(d.vyreseno)) casti.push(`Zmizelo z panelu: ${d.vyreseno}.`);
  if (v.preskoceno.length) casti.push('MOTOVLOD přeskočeno (kotel nemáte).');
  return casti.join(' ');
}

/** Shrnutí motohodin pro appku z odpovědi databáze ({ ulozeno: ['box1', …], preskoceno: { box3: 'proč' } }). */
export function zpravaMotohodin(v) {
  const ulozeno = Array.isArray(v?.ulozeno) ? v.ulozeno : [];
  const preskoceno = Object.entries(v?.preskoceno || {});
  const jmeno = (b) => `Box ${String(b).replace('box', '')}`;
  if (ulozeno.length === 5) return 'Motohodiny všech 5 boxů zapsané i s fotkou obrazovky OPH.';
  const casti = [ulozeno.length ? `Zapsáno ${ulozeno.length} z 5 boxů.` : 'Motohodiny se nezapsaly.'];
  for (const [b, proc] of preskoceno) casti.push(`${jmeno(b)}: ${proc}.`);
  return casti.join(' ');
}

// ---------- Skutečný panel: Playwright + Tesseract ----------

export async function ocr() {
  const { createWorker } = await import('tesseract.js');
  const sharp = (await import('sharp')).default;
  const { createRequire } = await import('node:module');
  const { dirname, join } = await import('node:path');
  let data = null;
  try { data = join(dirname(createRequire(import.meta.url).resolve('@tesseract.js-data/eng/package.json')), '4.0.0_best_int'); } catch { /* stáhne si sám */ }
  const volby = data ? { langPath: data, cacheMethod: 'none', gzip: true } : {};
  const text = await createWorker('eng', 1, volby);
  await text.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 -:', user_defined_dpi: '300' });
  const cisla = await createWorker('eng', 1, volby);
  await cisla.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789', user_defined_dpi: '300' });
  // volné čtení (nápisy kdekoli na obrazovce, řádky motohodin): bez omezení znaků, rozložení stránky podle úlohy
  const volne = await createWorker('eng', 1, volby);
  await volne.setParameters({ user_defined_dpi: '300' });

  // Výřez → černé písmo na bílém (práh Otsu; písmo je to, čeho je méně – světlé na tmavém i tmavé na zeleném)
  const vyrez = async (png, o) => {
    const { data: px, info } = await sharp(png).extract(o).greyscale().raw().toBuffer({ resolveWithObject: true });
    const hist = new Array(256).fill(0);
    for (const v of px) hist[v] += 1;
    const n = px.length;
    let suma = 0;
    for (let i = 0; i < 256; i += 1) suma += i * hist[i];
    let sB = 0; let wB = 0; let nejlepsi = -1; let prah = 128;
    for (let t = 0; t < 256; t += 1) {
      wB += hist[t];
      if (!wB) continue;
      const wF = n - wB;
      if (!wF) break;
      sB += t * hist[t];
      const mezi = wB * wF * (sB / wB - (suma - sB) / wF) ** 2;
      if (mezi > nejlepsi) { nejlepsi = mezi; prah = t; }
    }
    let svetlych = 0;
    for (const v of px) if (v > prah) svetlych += 1;
    const svetlePismo = svetlych < n / 2;
    const ven = Buffer.alloc(n);
    for (let i = 0; i < n; i += 1) ven[i] = (svetlePismo ? px[i] > prah : px[i] <= prah) ? 0 : 255;
    return sharp(ven, { raw: { width: info.width, height: info.height, channels: 1 } })
      .resize({ width: info.width * 3, kernel: 'lanczos3' })
      .extend({ top: 20, bottom: 20, left: 20, right: 20, background: { r: 255, g: 255, b: 255 } }).png().toBuffer();
  };
  const prectiOblast = async (png, o, worker = text) => (await worker.recognize(await vyrez(png, o))).data.text.trim();
  const precti = (png, nazev, worker = text) => prectiOblast(png, OBLASTI[nazev], worker);

  // Světlé písmo (bílé a světle šedé nápisy panelu) jako černé na bílém, 2× zvětšené – pro hledání nápisů a čtení řádků
  const MERITKO = 2;
  // Rámečky kolem popisků a hodnot (SERVICE → OPH, 5. 12.) mají stejnou barvu jako písmo: dlouhé vodorovné a svislé
  // čáry se z masky vymažou (tahy písmen jsou kratší), jinak by Tesseract řádek nepřečetl.
  const bezCar = (ink, w, h) => {
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w;) {
        if (!ink[y * w + x]) { x += 1; continue; }
        let k = x;
        while (k < w && ink[y * w + k]) k += 1;
        if (k - x > 40) ink.fill(0, y * w + x, y * w + k);
        x = k;
      }
    }
    for (let x = 0; x < w; x += 1) {
      for (let y = 0; y < h;) {
        if (!ink[y * w + x]) { y += 1; continue; }
        let k = y;
        while (k < h && ink[k * w + x]) k += 1;
        if (k - y > 24) for (let j = y; j < k; j += 1) ink[j * w + x] = 0;
        y = k;
      }
    }
  };
  const maska = async (png, o, prah, { cary = false } = {}) => {
    const { data: px, info } = await sharp(png).extract(o).greyscale().raw().toBuffer({ resolveWithObject: true });
    const ink = new Uint8Array(px.length);
    for (let i = 0; i < px.length; i += 1) ink[i] = px[i] > prah ? 1 : 0;
    if (cary) bezCar(ink, info.width, info.height);
    const ven = Buffer.alloc(px.length);
    for (let i = 0; i < px.length; i += 1) ven[i] = ink[i] ? 0 : 255;
    return sharp(ven, { raw: { width: info.width, height: info.height, channels: 1 } })
      .resize({ width: info.width * MERITKO, kernel: 'lanczos3' })
      .extend({ top: 16, bottom: 16, left: 16, right: 16, background: { r: 255, g: 255, b: 255 } }).png().toBuffer();
  };
  const prectiMaskou = async (png, o, prah = 170) => {
    await volne.setParameters({ tessedit_pageseg_mode: '7' });
    return (await volne.recognize(await maska(png, o, prah))).data.text.trim();
  };
  // Písmo tlačítka proti jeho vlastnímu podkladu (medián jasu výřezu): na světlém podkladu (vybraná zelená záložka)
  // je písmo tmavé, na šedém světlé. Přechod barvy podkladu (tlačítka jsou nahoře světlejší) práh nesplete.
  const kontrast = async (png, o) => {
    const { data: px, info } = await sharp(png).extract(o).greyscale().raw().toBuffer({ resolveWithObject: true });
    const serazene = Uint8Array.from(px).sort();
    const median = serazene[Math.floor(serazene.length / 2)];
    const tmave = median > 140;
    const ven = Buffer.alloc(px.length);
    for (let i = 0; i < px.length; i += 1) ven[i] = (tmave ? px[i] < median - 60 : px[i] > median + 60) ? 0 : 255;
    return sharp(ven, { raw: { width: info.width, height: info.height, channels: 1 } })
      .resize({ width: info.width * 3, kernel: 'lanczos3' })
      .extend({ top: 20, bottom: 20, left: 20, right: 20, background: { r: 255, g: 255, b: 255 } }).png().toBuffer();
  };
  const prectiKontrastem = async (png, o) => {
    await volne.setParameters({ tessedit_pageseg_mode: '7' });
    return (await volne.recognize(await kontrast(png, o))).data.text.trim();
  };

  // Tlačítko v horní liště podle nápisu: lišta je černá s tlačítky, tlačítko = souvislý pruh sloupců, které skoro celé
  // nejsou černé. Každé tlačítko rozumné šířky (zprava, BACK bývá vpravo) robot přečte; vrátí střed toho s nápisem.
  // Na SYSTEMS i v Ekonomice je BACK v x 1019–1104, na PINu 986–1069 (5. 12.); hlavní menu lištu nemá.
  const najdiVListe = async (png, re) => {
    const o = OBLASTI.lista;
    const { data: px, info } = await sharp(png).extract(o).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const plne = [];
    for (let x = 0; x < info.width; x += 1) {
      let n = 0;
      for (let y = 0; y < info.height; y += 1) {
        const i = (y * info.width + x) * info.channels;
        if (Math.max(px[i], px[i + 1], px[i + 2]) > 45) n += 1;
      }
      // aspoň polovina sloupce není černá: tmavé písmo na zelené (vybrané) záložce tlačítko nerozdělí, černá mezera ano
      plne.push(n >= info.height * 0.5);
    }
    const tlacitka = [];
    for (let x = 0, od = -1; x <= info.width; x += 1) {
      if (x < info.width && plne[x]) { if (od < 0) od = x; } else if (od >= 0) { tlacitka.push([od, x]); od = -1; }
    }
    // Záložky stránek bývají těsně vedle sebe bez černé mezery (SERVICE 5. 12.: SER a MANON jako jeden pruh 224 px,
    // záložka má 112 px) – široký pruh se rozdělí na díly po zhruba 113 px.
    const dily = [];
    for (const [a, b] of tlacitka.reverse()) {
      if (b - a < 40) continue;
      const n = b - a > 200 ? Math.max(1, Math.round((b - a) / 113)) : 1;
      for (let i = n - 1; i >= 0; i -= 1) dily.push([a + Math.round(((b - a) * i) / n), a + Math.round(((b - a) * (i + 1)) / n)]);
    }
    const cisty = (t) => String(t || '').trim().replace(/^[\s-]+|[\s-]+$/g, '');
    napisyListy = [];
    for (const [a, b] of dily) {
      // jen vnitřek tlačítka (bez černých okrajů lišty): práh Otsu pak dělí jen písmo od podkladu – světlé písmo
      // na šedé záložce i tmavé na zelené (vybrané); ještě jednou maskou světlého písma
      const oblast = { left: o.left + a + 3, top: o.top + 4, width: Math.max(10, b - a - 6), height: o.height - 8 };
      const napisy = [cisty(await prectiOblast(png, oblast))];
      if (!re.test(napisy[0])) napisy.push(cisty(await prectiKontrastem(png, oblast)));
      if (!napisy.some((t) => re.test(t))) napisy.push(cisty(await prectiMaskou(png, oblast)));
      napisyListy.push(napisy.find((t) => /[A-Za-z]{2}/.test(t)) || '?');
      if (napisy.some((t) => re.test(t))) return [o.left + Math.round((a + b) / 2), o.top + Math.round(o.height / 2)];
    }
    return null;
  };
  let napisyListy = [];
  const najdiZpet = (png) => najdiVListe(png, /\bBACK\b/i);

  const naPanel = (b, o) => ({ x0: o.left + (b.x0 - 16) / MERITKO, y0: o.top + (b.y0 - 16) / MERITKO, x1: o.left + (b.x1 - 16) / MERITKO, y1: o.top + (b.y1 - 16) / MERITKO });
  // Řádky a slova s polohou na panelu (psm 11 = roztroušené nápisy, psm 6 = blok řádků)
  const radky = async (png, o, prah, psm, volby = {}) => {
    await volne.setParameters({ tessedit_pageseg_mode: psm });
    const r = await volne.recognize(await maska(png, o, prah, volby), {}, { blocks: true, text: true });
    const out = [];
    for (const b of r.data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) {
      out.push({ text: l.text.trim(), ...naPanel(l.bbox, o), y: o.top + ((l.bbox.y0 + l.bbox.y1) / 2 - 16) / MERITKO,
        slova: (l.words || []).map((w) => ({ text: w.text.trim(), conf: w.confidence, ...naPanel(w.bbox, o) })) });
    }
    return out;
  };
  /**
   * Nápis kdekoli v oblasti (třeba SERVICE v hlavním menu): střed nejjistějšího slova, které sedí na `re`. Když ho
   * maska světlého písma nenajde, přečte tlačítka hlavního menu jedno po druhém (mřížka: SYSTEMS 400/63, ECONOMICS
   * 400/183, sloupce i řádky po 120 a 240 px) prahem Otsu – ten zvládne světlé i tmavé písmo.
   */
  const MRIZKA_X = [160, 400, 640, 880, 1120];
  const MRIZKA_Y = [63, 183, 303, 423, 543, 663];
  const najdiSlovo = async (png, re, o = OBLASTI.cela) => {
    const videno = new Set();
    for (const [prah, cary] of [[170, true], [170, false], [120, true]]) {
      const vsechna = (await radky(png, o, prah, '11', { cary })).flatMap((r) => r.slova);
      for (const w of vsechna) { const t = w.text.replace(/[^A-Za-z]/g, ''); if (t.length >= 3) videno.add(t.toUpperCase()); }
      const w = vsechna.filter((x) => re.test(x.text.replace(/[^A-Za-z0-9]/g, ''))).sort((a, b) => b.conf - a.conf)[0];
      if (w) return [Math.round((w.x0 + w.x1) / 2), Math.round((w.y0 + w.y1) / 2)];
    }
    for (const y of MRIZKA_Y) {
      for (const x of MRIZKA_X) {
        const t = (await prectiOblast(png, { left: x - 78, top: Math.max(0, y - 16), width: 156, height: 32 })).replace(/[^A-Za-z0-9]/g, '');
        if (t.replace(/[^A-Za-z]/g, '').length >= 3) videno.add(t.replace(/[^A-Za-z]/g, '').toUpperCase());
        if (re.test(t)) return [x, y];
      }
    }
    napisyListy = [...videno].slice(0, 24);
    return null;
  };
  /**
   * Motohodiny ze stránky OPH: řádky „WASH BAY n … NNNN h“ (několik prahů jasu, než jsou všechny boxy), každé číslo
   * ještě jednou jiným čtením (výřez s Otsuovým prahem) – platí jen čísla, na kterých se obě čtení shodnou.
   */
  const motohodiny = async (png) => {
    // hlasy: box → hodnota → { pocet, radek } ze všech průchodů (s rámečky i bez, tři prahy jasu)
    const hlasy = {};
    const pridej = (box, mth, radek) => {
      const b = (hlasy[box] ||= new Map());
      const x = b.get(mth) || { pocet: 0, radek };
      x.pocet += 1;
      b.set(mth, x);
    };
    const jiste = () => BOXY.every((b) => [...(hlasy[b]?.values() || [])].some((x) => x.pocet >= 2));
    hledani: for (const cary of [true, false]) {
      for (const prah of [170, 120, 90]) {
        const r = await radky(png, OBLASTI.obsah, prah, '6', { cary });
        const zRadku = {};
        for (const radek of r) for (const [box, mth] of Object.entries(motohodinyZRadku([radek]))) { pridej(box, mth, radek); zRadku[box] = true; }
        // „BAY l“ podle pořadí (jen když je řádků přesně 5)
        for (const [box, mth] of Object.entries(motohodinyZRadku(r))) if (!zRadku[box]) pridej(box, mth, r.find((x) => /BAY|WASH/i.test(x.text) && String(x.text).includes(String(mth))) || null);
        if (jiste()) break hledani;
      }
    }
    // Ověření: číslo ještě jednou jinou cestou – výřez kolem slova s číslem prahem Otsu (písmena povolená, za číslem
    // bývá „h“, a jen číslice). Platí, když ověření sedí, nebo když stejné číslo daly aspoň 2 průchody (5. 12. na
    // skutečném panelu: „3319“ dvakrát stejně, výřez ho nepřečetl). Pak ho musí potvrdit ještě druhý snímek.
    const hodnoty = {};
    const nejiste = {};
    for (const box of BOXY) {
      const moznosti = [...(hlasy[box]?.entries() || [])].sort((a, b) => b[1].pocet - a[1].pocet);
      if (!moznosti.length) continue;
      const [mth, { pocet, radek }] = moznosti[0];
      let overeno = false;
      const slovo = radek?.slova?.find((w) => w.text.replace(/[^0-9]/g, '').startsWith(String(mth)));
      if (slovo) {
        const znaku = Math.max(1, slovo.text.replace(/\s/g, '').length);
        const cislic = Math.min(znaku, String(mth).length);
        const o = { left: Math.max(0, Math.floor(slovo.x0) - 6), top: Math.max(0, Math.floor(slovo.y0) - 6) };
        o.width = Math.min(SIRKA - o.left, Math.ceil(slovo.x1 - slovo.x0) + 12);
        o.height = Math.min(VYSKA - o.top, Math.ceil(slovo.y1 - slovo.y0) + 12);
        const cisla1 = Number((/\d{1,7}/.exec((await prectiOblast(png, o, text)).replace(/\s+/g, '')) || [])[0]);
        overeno = cisla1 === mth;
        if (!overeno) {
          const jenCislice = { ...o, width: Math.max(12, Math.ceil(((slovo.x1 - slovo.x0) * cislic) / znaku) + 10) };
          overeno = Number((await prectiOblast(png, jenCislice, cisla)).replace(/\D/g, '')) === mth;
        }
      }
      if (overeno || pocet >= 2) hodnoty[box] = mth;
      else nejiste[box] = moznosti.slice(0, 3).map(([v, x]) => `${v}×${x.pocet}`).join(', ');
    }
    return { hodnoty, nejiste };
  };

  // ---------- Červená pole na přehledu SYSTEMS – GEN (kontrola chyb) ----------
  const cistyNapis = (t) => String(t || '').replace(/[^\p{L}\p{N} .,:%°/>+-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  const STAVY = /^(OK|ON|OFF|PR|SV|TEMP|LTR|BAR|°C|C|%)$/i;   // nápisy buněk, které nejsou jméno zařízení
  // Nápis v červeném poli: písmo je všechno, co není červené (tmavé i světlé písmo), černé na bílém, 3× zvětšené.
  const napisVPoli = async (px, info, p) => {
    const o = { left: p.x + 2, top: p.y + 2, width: Math.max(4, p.w - 4), height: Math.max(4, p.h - 4) };
    const ven = Buffer.alloc(o.width * o.height, 255);
    for (let y = 0; y < o.height; y += 1) {
      for (let x = 0; x < o.width; x += 1) {
        const i = ((o.top + y) * info.width + o.left + x) * info.channels;
        if (!jeCervena(px[i], px[i + 1], px[i + 2])) ven[y * o.width + x] = 0;
      }
    }
    const obr = await sharp(ven, { raw: { width: o.width, height: o.height, channels: 1 } })
      .resize({ width: o.width * 3, kernel: 'lanczos3' })
      .extend({ top: 20, bottom: 20, left: 20, right: 20, background: { r: 255, g: 255, b: 255 } }).png().toBuffer();
    await volne.setParameters({ tessedit_pageseg_mode: p.h > 40 ? '6' : '7' });
    return cistyNapis((await volne.recognize(obr)).data.text);
  };
  // Popisek pole: buňka nad ním (WSPMP, ROWAT…, světlé písmo na černé). Když tam nic není (pole vpravo ve
  // víceřádkovém okénku jako FRWAT), hlavička okénka o řádek výš a nápis vlevo na stejném řádku („FRWAT PR15 bar“).
  const popisekPole = async (png, p) => {
    const horni = OBLASTI.lista.top + OBLASTI.lista.height + 12;
    const nad = { left: p.x + 3, top: Math.max(horni, p.y - 24), width: Math.max(10, p.w - 6) };
    nad.height = Math.min(21, p.y - 2 - nad.top);
    const hlavicka = { left: Math.max(0, p.x - 170), top: nad.top, width: Math.min(SIRKA, p.x + p.w) - Math.max(0, p.x - 170), height: nad.height };
    const vlevo = { left: Math.max(0, p.x - 170), top: p.y + 2, height: Math.max(8, p.h - 4) };
    vlevo.width = p.x - 4 - vlevo.left;
    const precti = async (o) => {
      if (o.height < 8 || o.width < 10) return '';
      for (const cti of [() => prectiOblast(png, o), () => prectiMaskou(png, o, 150)]) {
        const t = cistyNapis(await cti());
        if (/\p{L}{3}/u.test(t) && !STAVY.test(t)) return t;
      }
      return '';
    };
    const t = await precti(nad);
    if (t) return t;
    return [await precti(hlavicka), await precti(vlevo)].filter(Boolean).join(' ').slice(0, 60);
  };
  /** Červená pole na snímku (cervenaPole) s nápisem uvnitř a popiskem: [{ x, y, w, h, text, nazev }]. */
  const chybyPanelu = async (png) => {
    const { data: px, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const out = [];
    for (const p of cervenaPole(px, info.width, info.height, info.channels).slice(0, 12)) {
      out.push({ ...p, text: await napisVPoli(px, info, p), nazev: await popisekPole(png, p) });
    }
    return out;
  };
  /** Snímek se zvýrazněnými chybami (žlutý rámeček kolem každého pole) – ať je v appce hned vidět, co svítí. */
  const zvyrazni = async (png, pole) => {
    if (!pole?.length) return png;
    const ramy = pole.map((p) => `<rect x="${p.x - 6}" y="${p.y - 6}" width="${p.w + 12}" height="${p.h + 12}" rx="5" fill="none" stroke="#ffd400" stroke-width="4"/>`).join('');
    const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${SIRKA}" height="${VYSKA}">${ramy}</svg>`);
    return sharp(png).composite([{ input: svg, top: 0, left: 0 }]).png().toBuffer();
  };

  let posledniTexty = {};
  /** Která obrazovka to je ({ druh, zpet, texty }): texty na známých místech + BACK v liště (zpet = kam na něj klepnout). */
  const rozpoznej = async (png) => {
    const texty = {};
    for (const k of ['passcode', 'total', 'cash', 'karta', 'ekonomika', 'systemy', 'titulek']) texty[k] = await precti(png, k);
    const zpet = await najdiZpet(png);
    texty.zpet = zpet ? 'BACK' : '';
    posledniTexty = texty;
    const druh = druhObrazovky(texty);
    return { druh, zpet: zpet || (druh === 'pin' || druh === 'ekonomika' ? BODY.zpet : null), texty };
  };
  const druh = async (png) => (await rozpoznej(png)).druh;
  // Podpis stránky = horní lišta zmenšená na čtvrtinu (šedá). Podle ní robot pozná, že po klepnutí naskočila jiná
  // stránka – zbytek obrazovky se mění sám (teploty, hlášení na SYSTEMS).
  const lista = async (png) => sharp(png).extract({ left: 0, top: 0, width: SIRKA, height: 60 }).greyscale()
    .resize({ width: SIRKA / 4, height: 15, fit: 'fill' }).raw().toBuffer();
  const stejnaLista = (a, b) => {
    let jinych = 0;
    for (let i = 0; i < a.length; i += 1) if (Math.abs(a[i] - b[i]) > 40) jinych += 1;
    return jinych <= a.length * 0.01;
  };
  // Podíl jasně zelených pixelů ve výřezu (vybraná záložka svítí zeleně, ostatní jsou šedozelené)
  const zelena = async (png, o) => {
    const { data: px, info } = await sharp(png).extract(o).raw().toBuffer({ resolveWithObject: true });
    let z = 0;
    for (let i = 0; i < px.length; i += info.channels) if (px[i + 1] > 140 && px[i + 1] > px[i] + 30 && px[i + 1] > px[i + 2] + 60) z += 1;
    return z / (info.width * info.height);
  };
  const stejne = async (a, b) => {
    const [x, y] = await Promise.all([sharp(a).raw().toBuffer(), sharp(b).raw().toBuffer()]);
    return x.equals(y);
  };
  return {
    rozpoznej, druh, najdiZpet, najdiVListe, najdiSlovo, motohodiny, lista, stejnaLista, pokusy: (png) => precti(png, 'pokusy', cisla), zelena, stejne,
    chybyPanelu, zvyrazni,
    texty: () => posledniTexty,
    napisy: () => napisyListy,   // nápisy tlačítek, které robot přečetl při posledním hledání (jen písmena, do výpisu)
    konec: async () => { await text.terminate(); await cisla.terminate(); await volne.terminate(); },
  };
}

/** Prohlížeč pro robota (bez oken). */
async function spustProhlizec() {
  const { chromium } = await import('playwright');
  return chromium.launch({ headless: true });
}
const novyKontext = (prohlizec) => prohlizec.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'en-GB', timezoneId: 'Europe/Prague' });

/** 1. přihlášení: Talk2M M2Web (do kontextu prohlížeče – přihlášení si pamatuje, dokud ho M2Web nezruší). */
async function prihlasM2Web(kontext, u, log) {
  const stranka = await kontext.newPage();
  stranka.setDefaultTimeout(45000);
  try {
    await stranka.goto(M2WEB, { waitUntil: 'domcontentloaded' });
    await stranka.fill('#account', u.ucet);
    await stranka.fill('#username', u.jmeno);
    await stranka.fill('#password', u.heslo);
    await stranka.click('#connect');
    try {
      await stranka.waitForURL(/\/ui\/m2web/, { timeout: 60000 });
    } catch {
      const kod = await stranka.locator('input[type="text"]:visible, input[type="number"]:visible').count();
      throw new ChybaRobota(kod > 0 && !(await stranka.locator('#account:visible').count())
        ? 'M2Web po přihlášení chce ověřovací kód – to robot sám neumí.'
        : 'Přihlášení do M2Web nevyšlo – zkontroluj účet, jméno a heslo v tajném údaji PANEL_ROBOT.');
    }
    log('M2Web: přihlášeno ✓');
    return stranka;   // zůstane otevřená – M2Web na ní drží přihlášení
  } catch (e) {
    await stranka.close().catch(() => {});
    throw e;
  }
}

/**
 * Co M2Web ukazuje, když se obrazovka panelu neotevře (Michal 15. 12.: „zjisti, co může být za problém, že se modem vždy
 * po několika přihlášeních deaktivuje“): text stránky a obrázky – stránka s obrazovkou a stránka zařízení. Jdou jen do
 * appky správci (robot_beh), výpis na GitHubu je veřejný.
 */
async function coHlasiM2Web(stranka) {
  const obrazovky = [];
  const text = async () => (await stranka.evaluate(() => document.body?.innerText || '').catch(() => '')).replace(/\s+/g, ' ').trim();
  const vyfot = async () => { const png = await stranka.screenshot({ timeout: 15000 }).catch(() => null); if (png) obrazovky.push(png); };
  const texty = [await text()];
  await vyfot();
  await stranka.goto(`${M2WEB}ui/m2web/device/${encodeURIComponent(ZARIZENI)}`, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
  await stranka.waitForTimeout(6000).catch(() => {});
  texty.push(await text());
  await vyfot();
  return { obrazovky, texty };
}

/**
 * 2.–3. vzdálená obrazovka panelu v nové záložce (heslo VNC). Vrací { panel, zavri } – zavri zavře jen záložku
 * s obrazovkou (panel je pak zase volný pro lidi), přihlášení do M2Web zůstane. Když M2Web mezitím odhlásil, vrací null.
 */
async function otevriPanel(kontext, u, ctecka, log) {
  const stranka = await kontext.newPage();
  stranka.setDefaultTimeout(45000);
  // Kolik dat obrazovka panelu stála (jdou přes SIM modemu) a jak dlouho byla otevřená
  let otevreno = null;
  const velikost = ({ payload }) => (typeof payload === 'string' ? Buffer.byteLength(payload) : payload?.length || 0);
  const pricti = (r) => { otevreno ??= Date.now(); prenos.bajtu += velikost(r); };
  stranka.on('websocket', (ws) => { ws.on('framereceived', pricti); ws.on('framesent', pricti); });
  const zavri = async () => {
    if (otevreno) { prenos.ms += Date.now() - otevreno; prenos.spojeni += 1; otevreno = null; }
    if (stranka.isClosed()) return;
    // odejít ze stránky: M2Web spojení s panelem řádně ukončí (jinak by v modemu mohlo chvíli viset)
    await stranka.goto('about:blank', { timeout: 5000 }).catch(() => {});
    await stranka.close().catch(() => {});
  };
  try {
    // 2. zařízení → Touchpanel (odkaz na vzdálenou obrazovku); když M2Web mezitím odhlásil, je tu zase přihlašovací stránka
    await stranka.goto(`${M2WEB}ui/m2web/device/${encodeURIComponent(ZARIZENI)}`, { waitUntil: 'domcontentloaded' });
    const odkaz = stranka.locator('a[href*="/vnc/"]').first();
    const naskocilo = await Promise.race([
      odkaz.waitFor({ state: 'attached', timeout: 60000 }).then(() => 'odkaz', () => null),
      stranka.locator('#account').waitFor({ state: 'visible', timeout: 60000 }).then(() => 'prihlaseni', () => null),
    ]);
    if (naskocilo === 'prihlaseni') { await stranka.close().catch(() => {}); return null; }   // M2Web odhlásil
    // Je modem vůbec online? Stav naskočí chvilku po odkazu; když ho stránka nikdy neukáže, zkusí se to jako dřív.
    let modem = { stav: null, od: null };
    for (let i = 0; i < 12 && !(modem.stav === 'online' || modem.od); i += 1) {
      modem = stavModemu(await stranka.evaluate(() => document.body?.innerText || '').catch(() => ''));
      if (!(modem.stav === 'online' || modem.od)) await stranka.waitForTimeout(500);
    }
    if (modem.stav === 'offline') throw Object.assign(new ChybaRobota(zpravaOffline(modem.od)), { modem });
    if (naskocilo !== 'odkaz') throw new ChybaRobota(`V M2Web jsem u zařízení ${ZARIZENI} nenašel Touchpanel (je zařízení online?).`);
    await stranka.goto(await odkaz.getAttribute('href'), { waitUntil: 'domcontentloaded' });

    // 3. druhé přihlášení: heslo VNC (barvy nechá, jak je M2Web nabízí – na tom je čtení ověřené)
    const vnc = stranka.locator('input[name="vncpassword"]');
    if (!await vnc.waitFor({ timeout: 60000 }).then(() => true, () => false)) throw new ChybaRobota('Nenaskočilo zadání hesla VNC.');
    await vnc.fill(u.vnc);
    await stranka.click('#connect');
    const rozmer = await stranka.waitForFunction(() => {
      const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0];
      return c && c.width > 200 ? [c.width, c.height] : null;
    }, null, { timeout: 60000 }).then((h) => h.jsonValue()).catch(() => null);
    if (!rozmer) throw new ChybaRobota('Vzdálená obrazovka panelu se neotevřela (špatné heslo VNC, nebo panel neodpovídá).');
    if (rozmer[0] !== SIRKA || rozmer[1] !== VYSKA) throw new ChybaRobota(`Obrazovka panelu má ${rozmer[0]} × ${rozmer[1]} místo ${SIRKA} × ${VYSKA} – robot neví, kam klikat.`);
    log('Vzdálená obrazovka panelu: připojeno ✓');
    await stranka.waitForTimeout(3000);   // ať se spojení s panelem usadí, než robot poprvé klepne

    // Plátno Guacamole s obrazovkou panelu: přesné pixely (bez kurzoru, ten má vlastní malé plátno)
    const snimek = async () => {
      const url = await stranka.evaluate(([w, h]) => {
        const c = [...document.querySelectorAll('canvas')].find((x) => x.width === w && x.height === h);
        return c ? c.toDataURL('image/png') : null;
      }, [SIRKA, VYSKA]);
      if (!url) throw new ChybaRobota('Obrazovka panelu zmizela.');
      return Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
    };
    const cekej = (ms) => stranka.waitForTimeout(ms);
    let vypsano = false;
    const klepni = async (x, y) => {
      const r = await stranka.evaluate(([w, h]) => {
        const c = [...document.querySelectorAll('canvas')].find((p) => p.width === w && p.height === h);
        const b = c.getBoundingClientRect();
        return { x: b.left, y: b.top, w: b.width, h: b.height };
      }, [SIRKA, VYSKA]);
      if (!vypsano) { log(`Plátno panelu na stránce: ${Math.round(r.x)}, ${Math.round(r.y)}, ${Math.round(r.w)} × ${Math.round(r.h)}`); vypsano = true; }
      await stranka.mouse.move(r.x + (x * r.w) / SIRKA, r.y + (y * r.h) / VYSKA);
      await cekej(150);
      await stranka.mouse.down();
      await cekej(120);
      await stranka.mouse.up();
      await cekej(350);
    };
    const panel = vytvorPanel({ snimek, klepni, cekej, ctecka, log });
    return { panel, zavri };
  } catch (e) {
    if (e instanceof ChybaRobota && !e.modem && !stranka.isClosed()) e.m2web = await coHlasiM2Web(stranka).catch(() => null);
    await zavri();
    throw e;
  }
}

/** Jeden samostatný běh: přihlásit, otevřít panel; zavri zavře všechno (prohlížeč i čtení). */
async function pripojPanel(u, log) {
  const prohlizec = await spustProhlizec();
  let ctecka = null;
  try {
    const kontext = await novyKontext(prohlizec);
    await prihlasM2Web(kontext, u, log);
    ctecka = await ocr();
    const p = await otevriPanel(kontext, u, ctecka, log);
    if (!p) throw new ChybaRobota('M2Web hned po přihlášení odhlásil – zkus to za chvíli.');
    return { panel: p.panel, zavri: async () => { await p.zavri(); await ctecka.konec().catch(() => {}); await prohlizec.close(); } };
  } catch (e) {
    await ctecka?.konec().catch(() => {});
    await prohlizec.close();
    throw e;
  }
}

/**
 * Panel pro projdiPanel nad snímky obrazovky – bez prohlížeče, ať jde vyzkoušet i na uložených snímcích:
 *   snimek() → png 1280 × 800, klepni(x, y) v pixelech panelu, cekej(ms), ctecka = await ocr().
 */
export function vytvorPanel({ snimek: vyfot, klepni, cekej, ctecka, log = () => {} }) {
  let naposledy = null;   // poslední snímek obrazovky, na který se robot díval (při chybě jde do appky)
  const snimek = async () => (naposledy = await vyfot());
  return {
    cekej,
    klikni: ([x, y]) => klepni(x, y),
    posledniSnimek: () => naposledy,
    najdi: (png, re) => ctecka.najdiSlovo(png, re),
    najdiVListe: (png, re) => ctecka.najdiVListe(png, re),
    napisy: () => ctecka.napisy(),
    // SYSTEMS – záložka GEN svítí zeleně (vybraná); nápis GEN, nebo SYSTEMS poznané podle SYS v liště
    async jeGen(s) {
      if (!s?.png || !(RE_GEN.test(String(s.texty?.total || '')) || s.druh === 'systemy')) return false;
      return (await ctecka.zelena(s.png, OBLASTI.total)) >= 0.5;
    },
    chybyPanelu: (png) => ctecka.chybyPanelu(png),
    zvyrazni: (png, pole) => ctecka.zvyrazni(png, pole),
    // Dvě čtení motohodin po sobě z různých snímků (panel mezitím dokreslí): platí jen čísla, na kterých se shodnou.
    async cekejNaMotohodiny(ms) {
      // Čte znovu a znovu (panel mezitím dokreslí): box platí, když stejné číslo vyšlo ve dvou různých snímcích.
      const konec = Date.now() + ms;
      const videno = {};
      const potvrzeno = {};
      let nejiste = {};
      let png = null;
      do {
        await cekej(1500);
        png = await snimek();
        const v = await ctecka.motohodiny(png);
        nejiste = { ...nejiste, ...v.nejiste };
        for (const [box, mth] of Object.entries(v.hodnoty)) {
          const m = (videno[box] ||= new Map());
          m.set(mth, (m.get(mth) || 0) + 1);
          if (m.get(mth) >= 2 && !(box in potvrzeno)) potvrzeno[box] = mth;
        }
        if (Object.keys(potvrzeno).length === 5) break;
      } while (Date.now() < konec);
      if (!Object.keys(potvrzeno).length) return null;
      for (const box of Object.keys(potvrzeno)) delete nejiste[box];
      for (const [box, m] of Object.entries(videno)) {
        if (!(box in potvrzeno)) nejiste[box] = [...m.entries()].map(([x, n]) => `${x}×${n}`).join(', ') + (nejiste[box] ? `; ${nejiste[box]}` : '');
      }
      return { hodnoty: Object.fromEntries(BOXY.filter((b) => b in potvrzeno).map((b) => [b, potvrzeno[b]])), png, nejiste };
    },
    async cekejNa(druhy, ms) {
      const konec = Date.now() + ms;
      let posledni = { druh: 'jina', png: null, zpet: null };
      do {
        const png = await snimek();
        posledni = { ...(await ctecka.rozpoznej(png)), png };
        if (druhy.includes(posledni.druh)) return posledni;
        await cekej(800);
      } while (Date.now() < konec);
      // výpis pro hledání chyby: jen nápisy na tlačítkách (žádná čísla tržeb)
      log(`Čekal jsem na ${druhy.join('/')}, panel ukazuje ${posledni.druh} – nápisy: ${JSON.stringify(ctecka.texty())}`);
      return posledni;
    },
    // Po klepnutí: počítá se jen obrazovka, které se změnila horní lišta (jiná stránka) – panel na klepnutí
    // reaguje až za 3–6 s a do té doby ukazuje pořád tu starou. Když se do `ms` nic nezmění, vrátí aktuální
    // obrazovku (klepnutí se ztratilo – volající rozhodne, jestli to zkusí znovu).
    async cekejNaZmenu(predtim, druhy, ms) {
      const konec = Date.now() + ms;
      const puvodni = predtim.png ? await ctecka.lista(predtim.png) : null;
      let png = predtim.png;
      let zmena = !puvodni;
      let posledni = predtim;
      do {
        await cekej(700);
        png = await snimek();
        if (!zmena && ctecka.stejnaLista(await ctecka.lista(png), puvodni)) continue;
        zmena = true;
        posledni = { ...(await ctecka.rozpoznej(png)), png };
        if (druhy.includes(posledni.druh)) return posledni;
      } while (Date.now() < konec);
      if (!zmena) return { ...(await ctecka.rozpoznej(png)), png, zmena: false };
      log(`Čekal jsem na ${druhy.join('/')}, panel ukazuje ${posledni.druh} – nápisy: ${JSON.stringify(ctecka.texty())}`);
      return posledni;
    },
    pokusy: (png) => ctecka.pokusy(png),
    async snimekZalozky(oblast) {
      const konec = Date.now() + 15000;
      let dobry = null;
      while (Date.now() < konec) {
        await cekej(700);
        const a = await snimek();
        if ((await ctecka.druh(a)) !== 'ekonomika' || (await ctecka.zelena(a, oblast)) < 0.5) continue;
        dobry = a;
        await cekej(900);
        const b = await snimek();
        if (await ctecka.stejne(a, b)) return b;   // obrazovka se přestala měnit – čísla jsou dokreslená
        dobry = b;
      }
      return dobry;   // záložka svítí, jen se obrazovka pořád trochu mění – čtení si čísla stejně ověří
    },
  };
}

async function posliDoSchranky(obrazky, cas) {
  const klic = klicBota();
  if (!klic) throw new ChybaRobota('Chybí klíč bota (tajný údaj PANEL_BOT_KLIC).');
  const telo = new FormData();
  obrazky.forEach((b, i) => telo.append('obrazek', new Blob([b], { type: 'image/png' }), i ? 'credit-card.png' : 'cash-czk.png'));
  telo.append('cas', cas.toISOString());
  const r = await fetch(ADRESA, { method: 'POST', headers: { Authorization: `Bearer ${klic}` }, body: telo });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new ChybaRobota(`Schránka bota obrázky nepřijala (${d.message || `HTTP ${r.status}`}).`);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/**
 * Snímek, motohodiny nebo co robot viděl při chybě do schránky panel-bot (s číslem běhu z appky). Obrázky jako JPEG,
 * motohodiny jako JSON. Vrací odpověď schránky (u motohodin co databáze zapsala).
 */
async function posliRobotovi(akce, obrazky, pole = {}) {
  const klic = klicBota();
  const beh = process.env.PANEL_ROBOT_BEH || '';
  if (!klic) throw new ChybaRobota('Chybí klíč bota (tajný údaj PANEL_BOT_KLIC).');
  if (!UUID.test(beh)) throw new ChybaRobota('Robot nemá číslo běhu z appky – výsledek nemá kam poslat. Spusť ho z appky.');
  const sharp = (await import('sharp')).default;
  const telo = new FormData();
  telo.append('akce', akce);
  telo.append('beh', beh);
  for (const [k, v] of Object.entries(pole)) telo.append(k, typeof v === 'string' ? v : JSON.stringify(v));
  for (const [i, png] of obrazky.entries()) {
    telo.append('obrazek', new Blob([await sharp(png).jpeg({ quality: 85 }).toBuffer()], { type: 'image/jpeg' }), `panel-${i + 1}.jpg`);
  }
  const r = await fetch(ADRESA, { method: 'POST', headers: { Authorization: `Bearer ${klic}` }, body: telo });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new ChybaRobota(`Schránka robota ${akce === 'snimek' ? 'snímek' : 'výsledek'} nepřijala (${d.message || `HTTP ${r.status}`}).`);
  return d;
}

/** Kontrola před instalací prohlížeče: příkaz, údaje, čas (konec měsíce až po půlnoci nemá smysl). Vrací chybu nebo null. */
export function priprava(env = process.env, ted = new Date()) {
  const prikaz = env.PANEL_ROBOT_PRIKAZ || 'ekonomika';
  if (!PRIKAZY.includes(prikaz)) return `Robot neumí příkaz „${String(prikaz).slice(0, 30)}“.`;
  if (prikaz === 'hlidac' && !UUID.test(env.PANEL_ROBOT_BEH || '')) return 'Hlídače spouští databáze (plánovaná kontrola), ne ručně.';
  if (prikaz === 'ekonomika' && (env.PANEL_ROBOT_DUVOD || 'rucne') === 'konec_mesice' && !jePosledniDen(ted)) {
    return 'GitHub robota spustil až po půlnoci – zápis konce měsíce nevyšel. Udělej ho tlačítkem v Počítadlech (počítadlo Rok to dorovná).';
  }
  if (!env.PANEL_ROBOT) return 'Robot nemá přihlašovací údaje: na GitHubu chybí tajný údaj PANEL_ROBOT.';
  try {
    udajeRobota(env.PANEL_ROBOT, { pin: prikaz === 'ekonomika' });
  } catch (e) {
    return e.message;
  }
  if (!klicBota()) return 'Na GitHubu chybí klíč bota (tajný údaj PANEL_BOT_KLIC).';
  if (prikaz !== 'ekonomika' && !UUID.test(env.PANEL_ROBOT_BEH || '')) return 'Snímek, kontrola a motohodiny jdou spustit jen z appky (Servis → Panel myčky).';
  return null;
}

/** Shrnutí čtení pro appku (bez čísel). */
export function zpravaPoCteni(vysledky) {
  const v = vysledky.at(-1);
  if (!v) return 'Fotky jsou ve schránce – přečtou se při dalším čtení.';
  if (v.stav === 'precteno' || v.stav === 'zapsano') return `Hotovo: zapsáno do Počítadel i s fotkami (přečteno ${v.cisel} z 10 čísel).`;
  if (v.stav === 'zkontrolovat') return `Vyfoceno – čísla čekají v Počítadlech na kontrolu (přečteno ${v.cisel} z 10, nejistých ${v.nejistych}).`;
  return 'Vyfoceno, ale čísla se nepřečetla – fotky jsou v Počítadlech, přečti je v telefonu jedním klepnutím.';
}

/** Snímek přehledu panelu do appky: připojit, SYSTEMS – GEN, vyfotit, poslat. */
async function prikazSnimek(u, pripoj = () => pripojPanel(u, console.log)) {
  await hlas('bezi', 'Připojuji se k panelu (M2Web)…');
  const { panel, zavri } = await pripoj();
  let s;
  try {
    await hlas('bezi', 'Panel je otevřený – přepínám na přehled SYSTEMS – GEN…');
    s = await snimekPanelu(panel, { log: console.log });
  } finally {
    await zavri();
  }
  await posliRobotovi('snimek', [s.png]);
  console.log('Snímek poslaný do appky ✓');
  await hlas('hotovo', (s.prehled ? 'Přehled panelu (SYSTEMS – GEN) je v appce.'
    : `Na přehled SYSTEMS – GEN se robot nedostal – v appce je, co panel ukazoval (${NAZVY[s.druh] || NAZVY.jina}). ${s.proc || ''}`).trim().slice(0, 600));
}

/**
 * Fotka ke kontrole (Michal 7. 12.: „vidím poslední fotku panelu ve 23:29“ – galerie): přehled pokaždé, se svítící chybou
 * zvýrazněný (když zvýraznění nevyjde, aspoň holý přehled). Bez přehledu nic – co robot viděl, jde zvlášť jako diagnostika.
 */
export async function fotkaKontroly(v, zvyrazni) {
  if (!v?.prehled || !v.png) return null;
  if (!v.chyby?.length) return v.png;
  try {
    return (await zvyrazni(v.png, v.chyby)) || v.png;
  } catch {
    return v.png;
  }
}

/**
 * Kontrola chyb: připojit, SYSTEMS – GEN, najít červená pole a poslat je databázi i s fotkou přehledu (do galerie
 * panelu). Upozornění (appka, telefony, e-maily) rozešle databáze se serverem webu, jen u nové chyby. Do výpisu jdou jen počty.
 */
async function prikazKontrola(u, pripoj = () => pripojPanel(u, console.log)) {
  await hlas('bezi', 'Kontrola panelu: připojuji se (M2Web)…');
  const { panel, zavri } = await pripoj();
  let v;
  let obrazek = null;
  try {
    await hlas('bezi', 'Kontrola panelu: přehled SYSTEMS – GEN…');
    v = await kontrolaPanelu(panel, { log: console.log });
    obrazek = await fotkaKontroly(v, (png, chyby) => panel.zvyrazni(png, chyby));
  } finally {
    await zavri();
  }
  if (!v.prehled && v.png) await posliRobotovi('diagnostika', [v.png]).catch((x) => console.log(`Obrázek obrazovky se neposlal (${x.message}).`));
  const pole = (x) => ({ x: x.x, y: x.y, w: x.w, h: x.h, nazev: x.nazev || '', text: x.text || '' });
  const vysledek = { prehled: v.prehled, proc: v.proc || null, chyby: v.chyby.map(pole), preskoceno: v.preskoceno.map(pole) };
  const d = await posliRobotovi('kontrola', obrazek ? [obrazek] : [], { vysledek });
  console.log(v.prehled ? `Kontrola hotová: chyb ${v.chyby.length}, nových ${Number(d.nove) || 0}.` : 'Kontrola: na přehled SYSTEMS – GEN se robot nedostal.');
  await hlas(v.prehled ? 'hotovo' : 'chyba', zpravaKontroly(v, d).slice(0, 600));
}

/** Motohodiny: SERVICE → OPH, přečíst, poslat (zapíše databáze), panel zpátky na SYSTEMS. */
async function prikazMotohodiny(u, pripoj = () => pripojPanel(u, console.log)) {
  await hlas('bezi', 'Připojuji se k panelu (M2Web)…');
  const { panel, zavri } = await pripoj();
  let v;
  try {
    await hlas('bezi', 'Panel je otevřený – jdu do SERVICE → OPH…');
    v = await projdiServis(panel, { pinServis: u.pin_servis || null, log: console.log });
  } catch (e) {
    if (e.obrazovka) await posliRobotovi('diagnostika', [e.obrazovka]).catch((x) => console.log(`Obrázek chyby se neposlal (${x.message}).`));
    throw e;
  } finally {
    await zavri();
  }
  if (v.varovani) console.log(`::warning::${v.varovani}`);
  const d = await posliRobotovi('motohodiny', [v.png], { hodnoty: v.hodnoty });
  // nejistá čtení jen do appky (výpis na GitHubu je veřejný – žádná čísla)
  const nejiste = Object.entries(v.nejiste || {}).map(([b, t]) => `Box ${b.replace('box', '')} četl ${t}`).join('; ');
  const zprava = [zpravaMotohodin(d), nejiste ? `(Neshodná čtení: ${nejiste}.)` : null, v.varovani].filter(Boolean).join(' ');
  console.log(`Motohodiny: zapsáno ${(d.ulozeno || []).length} z 5 boxů.`);
  await hlas((d.ulozeno || []).length ? 'hotovo' : 'chyba', zprava.slice(0, 600));
}

/** Ekonomika: menu → ECONOMICS (PIN) → TOTAL, vyfotit dvě záložky, poslat do schránky, přečíst a zapsat. */
async function prikazEkonomika(u, duvod, pripoj = () => pripojPanel(u, console.log)) {
  if (!u.pin && duvod !== 'zkouska') throw new ChybaRobota('Robot nemá PIN Ekonomiky: v tajném údaji PANEL_ROBOT chybí pin=….');
  if (duvod === 'konec_mesice' && !jePosledniDen()) {
    throw new ChybaRobota('Zápis konce měsíce se dostal na řadu až po půlnoci – udělej ho tlačítkem v Počítadlech (počítadlo Rok to dorovná).');
  }
  console.log(`Robot tržeb: ${{ konec_mesice: 'konec měsíce', zkouska: 'zkouška cesty do menu a zpět na SYSTEMS (bez Ekonomiky)' }[duvod] || 'spuštěno ručně'}.`);
  await hlas('bezi', 'Připojuji se k panelu (M2Web)…');
  const { panel, zavri } = await pripoj();
  if (duvod === 'zkouska') {
    try {
      await zkusCestu(panel, { log: console.log });
    } finally {
      await zavri();
    }
    console.log('Zkouška hotová ✓');
    return;
  }
  await hlas('bezi', 'Panel je otevřený – jdu do menu a fotím Ekonomiku…');
  let vysledek;
  let cas;
  try {
    vysledek = await projdiPanel(panel, u.pin, { log: console.log });
    cas = new Date();
  } finally {
    await zavri();
  }
  if (vysledek.varovani) console.log(`::warning::${vysledek.varovani}`);
  await posliDoSchranky(vysledek.obrazky, cas);
  console.log('Schránka bota: 2 obrázky poslané ✓');
  await hlas('bezi', 'Fotky odeslané – čtu čísla…');
  const { prectiSchranku } = await import('./panel_bot.mjs');
  const zprava = zpravaPoCteni(await prectiSchranku());
  console.log(zprava.replace(/\s*\(.*\)/, ''));
  await hlas('hotovo', vysledek.varovani ? `${zprava} ${vysledek.varovani}` : zprava);
}

const NAZVY_PRIKAZU = { ekonomika: 'Ekonomika (tržby)', motohodiny: 'motohodiny (SERVICE → OPH)', snimek: 'snímek přehledu SYSTEMS – GEN',
  kontrola: 'kontrola chyb na přehledu SYSTEMS – GEN' };

/** Po každém příkazu: jestli byl modem online a kolik dat obrazovka panelu stála (db/053, robot_spojeni). */
async function nahlasSpojeni(modem = null) {
  const { bajtu, ms, spojeni } = prenos;
  Object.assign(prenos, { bajtu: 0, ms: 0, spojeni: 0 });
  const stav = modem?.stav || (spojeni && bajtu > 0 ? 'online' : null);
  if (!stav || !klicBota()) return;
  if (bajtu) console.log(`Přes modem prošlo asi ${Math.round(bajtu / 1e5) / 10} MB za ${Math.round(ms / 1000)} s.`);
  await rpcBota('robot_spojeni', { p_stav: stav, p_od: modem?.od || null, p_bajtu: bajtu, p_sekund: Math.round(ms / 1000) })
    .catch((x) => console.log(`Spotřeba dat se do appky nezapsala (${x.message}).`));
}

/**
 * Vypínače v appce (Michal 15. 12.: „Potřebuji mít vypínací a zapínací všechny připojování k panelu u sebe“): před každým
 * připojením se robot zeptá schránky, jestli smí. Vrací null (smí), nebo proč ne. Bez odpovědi serveru se nepřipojí.
 */
export async function procNesmi(duvod, zeptejSe = zeptejSeSchranky) {
  let d;
  try { d = await zeptejSe({ akce: 'smi', duvod: duvod || 'rucne' }); } catch (e) {
    throw new ChybaRobota(`Appka neodpověděla, jestli se smím k panelu připojit, tak jsem se nepřipojil (${e.message}).`);
  }
  return d?.smi === true ? null : String(d?.zprava || 'Nepřipojeno k panelu. Připojování je v appce vypnuté.');
}
async function zeptejSeSchranky(telo) {
  const r = await fetch(ADRESA, { method: 'POST', headers: { Authorization: `Bearer ${klicBota()}`, 'Content-Type': 'application/json' }, body: JSON.stringify(telo), signal: AbortSignal.timeout(20000) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.message || `HTTP ${r.status}`);
  return d;
}

async function udelejPrikaz(u, prikaz, duvod, pripoj) {
  const nesmi = await procNesmi(duvod);
  if (nesmi) { console.log(nesmi); await hlas('hotovo', nesmi); return null; }   // vypnuté schválně, není to chyba
  try {
    const v = await spustPrikaz(u, prikaz, duvod, pripoj);
    await nahlasSpojeni();
    return v;
  } catch (e) {
    await nahlasSpojeni(e.modem);
    if (e.m2web) {
      if (e.m2web.obrazovky.length) await posliRobotovi('diagnostika', e.m2web.obrazovky).catch((x) => console.log(`Obrázek M2Web se neposlal (${x.message}).`));
      // text stránky jen do appky (výpis na GitHubu je veřejný)
      const text = e.m2web.texty.filter(Boolean).map((t) => t.slice(0, 220)).join(' | ');
      if (text) e.proAppku = `${e.message} M2Web ukazuje: ${text}`;
    }
    throw e;
  }
}

function spustPrikaz(u, prikaz, duvod, pripoj) {
  if (prikaz === 'snimek') return prikazSnimek(u, pripoj);
  if (prikaz === 'kontrola') return prikazKontrola(u, pripoj);
  if (prikaz === 'motohodiny') return prikazMotohodiny(u, pripoj);
  if (prikaz === 'ekonomika') return prikazEkonomika(u, duvod || 'rucne', pripoj);
  return Promise.reject(new ChybaRobota(`Robot neumí příkaz „${String(prikaz).slice(0, 30)}“.`));
}

/** Volání databáze s klíčem bota (hlídač, db/038). */
async function rpcBota(nazev, telo = {}) {
  const { url, klic } = konfigurace();
  const r = await fetch(`${url}/rest/v1/rpc/${nazev}`, {
    method: 'POST',
    headers: { apikey: klic, Authorization: `Bearer ${klic}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_klic: klicBota(), ...telo }),
  });
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error(d?.message || `HTTP ${r.status}`);
  return d;
}
const spi = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Jeden běh v hlídači: jako samostatný běh (stejné příkazy, stejná hlášení do appky), jen se nepřihlašuje znovu –
 * otevře obrazovku panelu v přihlášeném M2Web a po běhu ji zavře. Zaseknutý běh po 8 minutách ukončí a jede dál.
 */
export async function behVHlidaci(d, { u, pripoj, hlidac, udelej = udelejPrikaz, hlasit = hlas, maxMs = HLIDAC_BEH_MAX_MS, log = console.log }) {
  process.env.PANEL_ROBOT_BEH = d.id;
  process.env.PANEL_ROBOT_PRIKAZ = d.prikaz;
  process.env.PANEL_ROBOT_DUVOD = d.duvod || 'rucne';
  log(`Hlídač: ${NAZVY_PRIKAZU[d.prikaz] || d.prikaz}.`);
  const otevrene = [];
  const pripojSledovane = async () => { const p = await pripoj(); otevrene.push(p.zavri); return p; };
  let casovac;
  try {
    const prace = udelej(u, d.prikaz, d.duvod, pripojSledovane);
    prace.catch(() => {});   // když běh dobíhá po vypršení času, jeho chyba už nikoho nezajímá
    await Promise.race([prace, new Promise((_, ne) => {
      casovac = setTimeout(() => ne(new ChybaRobota('Běh trval moc dlouho – hlídač ho ukončil. Podívej se na panel, jestli nezůstal v Ekonomice nebo SERVICE.')), maxMs);
    })]);
    return true;
  } catch (e) {
    const zprava = e instanceof ChybaRobota ? e.message : `Robot spadl: ${e.message}`;
    log(`::warning::${zprava}`);
    await hlasit('chyba', (e.proAppku || zprava).slice(0, 600));
    return false;
  } finally {
    clearTimeout(casovac);
    for (const zavri of otevrene) await zavri();   // obrazovka panelu je zase volná pro lidi
    process.env.PANEL_ROBOT_BEH = hlidac;
    process.env.PANEL_ROBOT_PRIKAZ = 'hlidac';
  }
}

/**
 * Hlídač (Michal 7. 12.: „robot by mohl zůstávat přihlášený kvůli zjednodušení a přihlašovat se jen, když bude
 * odhlášený“ – „myslím na panel a focení systému“): do M2Web se přihlásí jednou, pak se každých ~20 s ptá databáze, co
 * dělat (db/038, robot_hlidac_dalsi). Vzdálenou obrazovku panelu otevře na každý běh a hned zavře (dřív ji držel
 * otevřenou a modemu tím došla data, db/053). Spouští se jen při kontrole častější než jednou za hodinu.
 * Končí, když mu to databáze řekne (někdo je v práci, kontrola vypnutá, 5 h 40 min), nejpozději po 5 h 45 min.
 */
async function prikazHlidac(u) {
  const hlidac = process.env.PANEL_ROBOT_BEH;
  const zacatek = Date.now();
  const log = console.log;
  const prohlizec = await spustProhlizec();
  let kontext = null;
  let ctecka = null;
  let proc = 'Hlídač skončil.';
  const prihlas = async () => {
    if (kontext) await kontext.close().catch(() => {});
    kontext = await novyKontext(prohlizec);
    await prihlasM2Web(kontext, u, log);
  };
  // Přihlášený zůstává jen v M2Web (to modem nic nestojí). Obrazovku panelu otevře na každý běh zvlášť a hned ji zavře –
  // otevřená bere data SIM karty modemu pořád (Michal 15. 12.: modem po pár dnech zůstal offline).
  const pripoj = async () => {
    let p = await otevriPanel(kontext, u, ctecka, log);
    if (!p) {
      log('M2Web odhlásil – přihlašuji se znovu.');
      await prihlas();
      p = await otevriPanel(kontext, u, ctecka, log);
    }
    if (!p) throw new ChybaRobota('M2Web hned po přihlášení odhlásil – zkus to za chvíli.');
    return p;
  };
  try {
    await prihlas();
    ctecka = await ocr();
    log('Hlídač: přihlášený v M2Web, čekám na běhy z appky.');
    let chybSite = 0;
    let behu = 0;
    while (Date.now() - zacatek < HLIDAC_MAX_MS) {
      let d;
      try {
        d = await rpcBota('robot_hlidac_dalsi', { p_hlidac: hlidac });
        chybSite = 0;
      } catch (e) {
        if (++chybSite >= 10) { proc = `Hlídač ztratil spojení s appkou (${e.message}).`; break; }
        await spi(15000);
        continue;
      }
      if (d?.akce === 'konec') { proc = d.proc || proc; break; }
      if (d?.akce !== 'beh') { await spi(Math.min(60, Math.max(5, Number(d?.s) || 20)) * 1000); continue; }
      await behVHlidaci(d, { u, pripoj, hlidac });
      behu += 1;
    }
    if (Date.now() - zacatek >= HLIDAC_MAX_MS) proc = 'Čas na GitHubu vypršel – další kontrola spustí nového hlídače.';
    log(`Hlídač končí po ${behu} bězích: ${proc}`);
  } catch (e) {
    proc = (e instanceof ChybaRobota ? e.message : `Hlídač spadl: ${e.message}`).slice(0, 300);
    throw e;
  } finally {
    await rpcBota('robot_hlidac_konec', { p_hlidac: hlidac, p_zprava: proc }).catch((x) => log(`Konec hlídače se do appky nezapsal (${x.message}).`));
    await ctecka?.konec().catch(() => {});
    await prohlizec.close().catch(() => {});
  }
}

async function hlavni() {
  const chyba = priprava();
  if (chyba) throw new ChybaRobota(chyba);
  const prikaz = process.env.PANEL_ROBOT_PRIKAZ || 'ekonomika';
  const u = udajeRobota(process.env.PANEL_ROBOT, { pin: prikaz === 'ekonomika' });
  // GitHub tajné údaje skrývá, víceřádkové ale až po řádcích – pro jistotu každou hodnotu zvlášť
  if (process.env.GITHUB_ACTIONS) for (const v of Object.values(u)) console.log(`::add-mask::${v}`);
  if (prikaz === 'hlidac') { console.log('Robot panelu: hlídač – zůstane přihlášený a dělá běhy z appky.'); return prikazHlidac(u); }
  console.log(`Robot panelu: ${NAZVY_PRIKAZU[prikaz] || prikaz}.`);
  return udelejPrikaz(u, prikaz, process.env.PANEL_ROBOT_DUVOD || 'rucne');
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const konec = async (e) => {
    const zprava = e instanceof ChybaRobota ? e.message : `Robot spadl: ${e.message}`;
    console.error(`::error::${zprava}`);
    await hlas('chyba', (e.proAppku || zprava).slice(0, 600));
    process.exit(1);
  };
  const jeHlidac = process.env.PANEL_ROBOT_PRIKAZ === 'hlidac';
  if (process.argv.includes('--priprava')) {
    const chyba = priprava();
    if (chyba) await konec(new ChybaRobota(chyba));
    else if (!jeHlidac) await hlas('bezi', 'Robot startuje na GitHubu…');
  } else if (process.argv.includes('--spadl')) {
    if (jeHlidac) await rpcBota('robot_hlidac_konec', { p_hlidac: process.env.PANEL_ROBOT_BEH, p_zprava: 'Hlídač spadl – podrobnosti jsou na GitHubu.' }).catch(() => {});
    else if (!existsSync(ZNACKA)) await hlas('chyba', 'Robot spadl – podrobnosti jsou na GitHubu (odkaz).');
  } else {
    hlavni().catch(konec);
  }
}
