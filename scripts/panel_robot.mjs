// Robot tržeb (Michal 4. 12. 2026): „skript, který se připojí přes dvojí přihlášení k panelu na myčce, klikne
// na Ekonomiku, vyťuká PIN, udělá screenshot dvou tabů – hotové platby a kreditky –, vyčte čísla a zapíše“.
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
//   - kliká jen na BACK vpravo nahoře, SYSTEMS a ECONOMICS v hlavním menu, číslice PINu, „- TOTAL“, CASH CZK
//     a CREDIT CARD; BACK zmáčkne jen tam, kde ho na právě vyfocené obrazovce našel a přečetl,
//   - panel může být na jakékoli stránce (Michal 5. 12.: „hlavní panel nemusí být v systému, ale na jiné stránce –
//     skript by si to měl umět dát do hlavního menu, než bude spouštět ekonomiku“): do hlavního menu se dostane jen
//     přes BACK (nejvýš 6×); stránku bez BACK (třeba hlášení na panelu) nechá být, nic nezmáčkne a skončí,
//   - každou obrazovku nejdřív pozná (texty na známých místech, barva záložky); když po klepnutí nenaskočí ta, kterou
//     čeká, dál nepokračuje,
//   - PIN zadá jen tehdy, když panel ukazuje 3 zbývající pokusy, a nikdy ne znovu: když po PINu nenaskočí Ekonomika,
//     vrátí se BACK a skončí chybou – panel se kvůli robotovi nikdy nezamkne,
//   - na konci – i po chybě – vždycky opustí Ekonomiku: BACK do hlavního menu a pak SYSTEMS (Michal 5. 12.: „je nutný
//     vždy hlavně opustit ekonomiku zpět aspoň do menu, lépe na hlavní panel – system“). Když se to nepovede,
//     napíše to do appky, ať se na panel někdo podívá.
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
  total: { left: 128, top: 10, width: 96, height: 30 },         // „- TOTAL“
  cash: { left: 280, top: 190, width: 140, height: 32 },        // „CASH CZK“ (zelená, když je vybraná)
  karta: { left: 860, top: 190, width: 146, height: 32 },       // „CREDIT CARD“
  lista: { left: 0, top: 6, width: 1280, height: 44 },          // horní lišta stránek: tlačítka (a v ní BACK)
};

export class ChybaRobota extends Error {}

/** Údaje z tajného údaje PANEL_ROBOT: řádky „klíč=hodnota“ (nebo „klíč: hodnota“), klíče i česky. */
export function udajeRobota(text) {
  const klice = {
    ucet: 'ucet', 'účet': 'ucet', account: 'ucet',
    jmeno: 'jmeno', 'jméno': 'jmeno', username: 'jmeno', uzivatel: 'jmeno', 'uživatel': 'jmeno',
    heslo: 'heslo', password: 'heslo',
    vnc: 'vnc', heslo_vnc: 'vnc', vnc_heslo: 'vnc',
    pin: 'pin',
  };
  const u = {};
  for (const radek of String(text || '').split(/\r?\n/)) {
    const m = /^\s*([^=:]+?)\s*[=:]\s*(.*?)\s*$/.exec(radek);
    const k = m && klice[m[1].toLowerCase().replace(/\s+/g, '_')];
    if (k && m[2] && !u[k]) u[k] = m[2];
  }
  const nazvy = { ucet: 'ucet (Talk2M Account)', jmeno: 'jmeno (Username)', heslo: 'heslo (Password)', vnc: 'vnc (heslo VNC)', pin: 'pin (PIN Ekonomiky)' };
  const chybi = Object.keys(nazvy).filter((k) => !u[k]);
  if (chybi.length) throw new ChybaRobota(`V tajném údaji PANEL_ROBOT chybí: ${chybi.map((k) => nazvy[k]).join(', ')}.`);
  if (!/^\d{4}$/.test(u.pin)) throw new ChybaRobota('PIN v tajném údaji PANEL_ROBOT musí mít přesně 4 číslice.');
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
 * menu (hlavní menu), pin, ekonomika, systemy (SYSTEMS, kterákoli záložka), stranka (jiná stránka s BACK), nebo jina.
 */
export function druhObrazovky(texty) {
  const t = (k) => String(texty[k] || '').toUpperCase().replace(/\s+/g, ' ');
  const zpet = /BACK/.test(t('zpet'));
  if (/PASS ?CODE/.test(t('passcode'))) return 'pin';
  if (/TOTAL/.test(t('total')) && (/CASH/.test(t('cash')) || /CRED|CARD/.test(t('karta')))) return 'ekonomika';
  if (!zpet && /ECONOM/.test(t('ekonomika')) && /SYSTEM/.test(t('systemy'))) return 'menu';
  if (zpet && /\bSYS\b/.test(t('titulek'))) return 'systemy';
  if (zpet) return 'stranka';
  return 'jina';
}

/** Jak robot obrazovky jmenuje ve výpisu (z panelu do výpisu nejde žádný text kromě nápisů tlačítek). */
const NAZVY = { menu: 'hlavní menu', pin: 'zadávání PINu', ekonomika: 'Ekonomika', systemy: 'SYSTEMS', stranka: 'jiná stránka', jina: 'neznámá obrazovka' };
/** Obrazovky, ze kterých se robot umí dostat do hlavního menu (všechny mají BACK, menu je cíl). */
export const ZNAME = ['menu', 'pin', 'ekonomika', 'systemy', 'stranka'];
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
  const pokusy = String(await panel.pokusy(s.png) || '').trim();
  if (pokusy !== '3') {
    throw new ChybaRobota(`Panel hlásí ${pokusy ? `${pokusy} zbývající pokusy` : 'neznámý počet pokusů'} na PIN – robot PIN nezadá, aby se panel nezamkl. `
      + 'Zadej PIN jednou ručně (pokusy se vrátí na 3), pak to robot zase zvládne.');
  }
  for (const c of pin) {
    await panel.klikni(BODY.klavesy[c]);
    await panel.cekej(450);
  }
  s = await panel.cekejNa(['ekonomika'], 20000);
  if (s.druh !== 'ekonomika') throw new ChybaRobota('Po PINu nenaskočila Ekonomika – PIN asi nesedí. Robot ho znovu nezkouší; oprav PIN v tajném údaji PANEL_ROBOT.');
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
 * Úklid na konci (i po chybě): pryč z Ekonomiky – BACK do hlavního menu – a SYSTEMS. Nikdy nevyhodí chybu.
 * Vrací, kde panel nechal: 'systemy', 'menu' (SYSTEMS se neotevřelo – Ekonomika je ale zavřená), nebo null.
 */
export async function nechNaSystemech(panel, { log = () => {} } = {}) {
  try {
    let s = await panel.cekejNa(ZNAME, 15000);
    if (s.druh === 'systemy') { log('Panel je na SYSTEMS ✓'); return 'systemy'; }
    s = await doMenu(panel, s, { log });
    for (let pokus = 1; pokus <= 2 && s.druh === 'menu'; pokus += 1) {
      log(pokus === 1 ? 'Panel: hlavní menu → SYSTEMS.' : 'Panel pořád ukazuje hlavní menu – klepnu na SYSTEMS ještě jednou.');
      await panel.klikni(BODY.systemy);
      s = await panel.cekejNaZmenu(s, ['systemy', 'stranka'], 15000);
    }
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

  // BACK v horní liště: lišta je černá s tlačítky, tlačítko = souvislý pruh sloupců, které skoro celé nejsou černé.
  // Každé tlačítko rozumné šířky (zprava, BACK bývá vpravo) robot přečte; vrátí střed toho s nápisem BACK.
  // Na SYSTEMS i v Ekonomice je BACK v x 1019–1104, na PINu 986–1069 (5. 12.); hlavní menu lištu nemá.
  const najdiZpet = async (png) => {
    const o = OBLASTI.lista;
    const { data: px, info } = await sharp(png).extract(o).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const plne = [];
    for (let x = 0; x < info.width; x += 1) {
      let n = 0;
      for (let y = 0; y < info.height; y += 1) {
        const i = (y * info.width + x) * info.channels;
        if (Math.max(px[i], px[i + 1], px[i + 2]) > 45) n += 1;
      }
      plne.push(n >= info.height * 0.7);
    }
    const tlacitka = [];
    for (let x = 0, od = -1; x <= info.width; x += 1) {
      if (x < info.width && plne[x]) { if (od < 0) od = x; } else if (od >= 0) { tlacitka.push([od, x]); od = -1; }
    }
    for (const [a, b] of tlacitka.reverse()) {
      if (b - a < 40 || b - a > 260) continue;
      if (/\bBACK\b/i.test(await prectiOblast(png, { left: o.left + a, top: o.top, width: b - a, height: o.height }))) {
        return [o.left + Math.round((a + b) / 2), o.top + Math.round(o.height / 2)];
      }
    }
    return null;
  };

  let posledniTexty = {};
  /** Která obrazovka to je ({ druh, zpet }): texty na známých místech + BACK v liště (zpet = kam na něj klepnout). */
  const rozpoznej = async (png) => {
    const texty = {};
    for (const k of ['passcode', 'total', 'cash', 'karta', 'ekonomika', 'systemy', 'titulek']) texty[k] = await precti(png, k);
    const zpet = await najdiZpet(png);
    texty.zpet = zpet ? 'BACK' : '';
    posledniTexty = texty;
    const druh = druhObrazovky(texty);
    return { druh, zpet: zpet || (druh === 'pin' || druh === 'ekonomika' ? BODY.zpet : null) };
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
    rozpoznej, druh, najdiZpet, lista, stejnaLista, pokusy: (png) => precti(png, 'pokusy', cisla), zelena, stejne,
    texty: () => posledniTexty,
    konec: async () => { await text.terminate(); await cisla.terminate(); },
  };
}

async function pripojPanel(u, log) {
  const { chromium } = await import('playwright');
  const prohlizec = await chromium.launch({ headless: true });
  try {
    const kontext = await prohlizec.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'en-GB', timezoneId: 'Europe/Prague' });
    const stranka = await kontext.newPage();
    stranka.setDefaultTimeout(45000);

    // 1. přihlášení: Talk2M M2Web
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

    // 2. zařízení → Touchpanel (odkaz na vzdálenou obrazovku)
    await stranka.goto(`${M2WEB}ui/m2web/device/${encodeURIComponent(ZARIZENI)}`, { waitUntil: 'domcontentloaded' });
    const odkaz = stranka.locator('a[href*="/vnc/"]').first();
    await odkaz.waitFor({ state: 'attached', timeout: 60000 }).catch(() => {
      throw new ChybaRobota(`V M2Web jsem u zařízení ${ZARIZENI} nenašel Touchpanel (je zařízení online?).`);
    });
    await stranka.goto(await odkaz.getAttribute('href'), { waitUntil: 'domcontentloaded' });

    // 3. druhé přihlášení: heslo VNC (barvy nechá, jak je M2Web nabízí – na tom je čtení ověřené)
    const vnc = stranka.locator('input[name="vncpassword"]');
    await vnc.waitFor({ timeout: 60000 }).catch(() => { throw new ChybaRobota('Nenaskočilo zadání hesla VNC.'); });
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

    const ctecka = await ocr();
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
    return { panel, zavri: async () => { await ctecka.konec().catch(() => {}); await prohlizec.close(); } };
  } catch (e) {
    await prohlizec.close();
    throw e;
  }
}

/**
 * Panel pro projdiPanel nad snímky obrazovky – bez prohlížeče, ať jde vyzkoušet i na uložených snímcích:
 *   snimek() → png 1280 × 800, klepni(x, y) v pixelech panelu, cekej(ms), ctecka = await ocr().
 */
export function vytvorPanel({ snimek, klepni, cekej, ctecka, log = () => {} }) {
  return {
    cekej,
    klikni: ([x, y]) => klepni(x, y),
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
      if (!zmena) return { ...(await ctecka.rozpoznej(png)), png };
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

/** Kontrola před instalací prohlížeče: údaje, čas (konec měsíce až po půlnoci nemá smysl). Vrací chybu nebo null. */
export function priprava(env = process.env, ted = new Date()) {
  if ((env.PANEL_ROBOT_DUVOD || 'rucne') === 'konec_mesice' && !jePosledniDen(ted)) {
    return 'GitHub robota spustil až po půlnoci – zápis konce měsíce nevyšel. Udělej ho tlačítkem v Počítadlech (počítadlo Rok to dorovná).';
  }
  if (!env.PANEL_ROBOT) return 'Robot nemá přihlašovací údaje: na GitHubu chybí tajný údaj PANEL_ROBOT.';
  try {
    udajeRobota(env.PANEL_ROBOT);
  } catch (e) {
    return e.message;
  }
  if (!klicBota()) return 'Na GitHubu chybí klíč bota (tajný údaj PANEL_BOT_KLIC).';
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

async function hlavni() {
  const chyba = priprava();
  if (chyba) throw new ChybaRobota(chyba);
  const u = udajeRobota(process.env.PANEL_ROBOT);
  // GitHub tajné údaje skrývá, víceřádkové ale až po řádcích – pro jistotu každou hodnotu zvlášť
  if (process.env.GITHUB_ACTIONS) for (const v of Object.values(u)) console.log(`::add-mask::${v}`);
  const duvod = process.env.PANEL_ROBOT_DUVOD || 'rucne';
  console.log(`Robot tržeb: ${{ konec_mesice: 'konec měsíce', zkouska: 'zkouška cesty do menu a zpět na SYSTEMS (bez Ekonomiky)' }[duvod] || 'spuštěno ručně'}.`);
  await hlas('bezi', 'Přihlašuji se k panelu (M2Web)…');
  const { panel, zavri } = await pripojPanel(u, console.log);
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

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const konec = async (e) => {
    const zprava = e instanceof ChybaRobota ? e.message : `Robot spadl: ${e.message}`;
    console.error(`::error::${zprava}`);
    await hlas('chyba', zprava.slice(0, 600));
    process.exit(1);
  };
  if (process.argv.includes('--priprava')) {
    const chyba = priprava();
    if (chyba) await konec(new ChybaRobota(chyba));
    else await hlas('bezi', 'Robot startuje na GitHubu…');
  } else if (process.argv.includes('--spadl')) {
    if (!existsSync(ZNACKA)) await hlas('chyba', 'Robot spadl – podrobnosti jsou na GitHubu (odkaz).');
  } else {
    hlavni().catch(konec);
  }
}
