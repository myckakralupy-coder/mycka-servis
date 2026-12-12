// Supabase Edge Function „zaloha“: záloha všech dat mimo Supabase (Michal 1. 12. 2026: „Potřebuji mít všechna data
// zálohovaná proti chybě serveru“). Supabase na bezplatném tarifu žádné zálohy nedělá.
//
// Každou noc (pg_cron → public.zaloha_spust_planovane, klíč plánovače z trezoru) a tlačítkem správce ve Správě:
//  1. vezme celou databázi (public.zaloha_data: všechny tabulky, uživatelé bez hesel, seznam souborů v úložišti),
//  2. zabalí ji gzipem (mycka-zaloha-RRRR-MM-DD-HHMM.json.gz) a pošle ji:
//     - na Google Disk: skript Googlu v účtu myckakralupy@gmail.com (google/zaloha.gs.txt), drží 30 dní dokola,
//     - na server webu (api.myckakralupy.cz, Cloudflare), drží posledních 7 dní,
//  3. fotky z úložiště pošle na obě místa zvlášť, a to jen ty, které tam ještě nejsou.
// Stav (kdy a jak to dopadlo) zapíše do public.zaloha_stav, appka ho ukáže ve Správě.
//
// Data webu (Michal 12. 12.: „Udělej to neprůstřelný i s daty“ a „účty všech lidí a flotil s galeriemi“, db/046):
// POST { akce: 'zalohuj_web' } každou noc (a hodinu co hodinu dohánění, { dohnat: true }) stáhne ze serveru webu
// všechna data D1 (členové Klubu, firmy, karty, použití, vouchery, hlášení…, web.js) a uloží je mimo Cloudflare:
// do Supabase (úložiště zalohy/web/…, 30 dní) a na Google Disk (Web myčky/…, 30 dní). Fotky z galerií flotil
// a fotky závad jdou na Disk zvlášť, jen nové; co se za běh nestihne, dožene další hodina.
//
// Jen správce (přihlášení appky v hlavičce Authorization):
// POST { akce: 'zalohuj' }               → záloha hned
// POST { akce: 'zalohuj_web' }           → záloha dat webu hned
// POST { akce: 'pripojit_disk', url }    → adresa webové aplikace skriptu; funkce si od skriptu vyzvedne klíč, uloží
//                                          adresu i klíč do trezoru (appka je zpátky nedostane) a hned zálohuje
// POST { akce: 'odpojit_disk' }          → zapomene adresu a klíč Disku (zálohy na Disku zůstanou)
// Plánovač smí jen { akce: 'zalohuj' } a { akce: 'zalohuj_web' }. Hesla, klíče ani obsah trezoru do zálohy nejdou.

import { exportWebu, blobyNaDisk, zalohyKeSmazani } from './web.js';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
// server webu (proměnná WEB_API jen pro zkoušku proti místnímu serveru; v Supabase není nastavená)
const API = (Deno.env.get('WEB_API') || 'https://api.myckakralupy.cz').replace(/\/$/, '');
const WEB = `${API}/api/servis/zaloha`;
const WEB_DATA = `${API}/api/servis/zaloha-webu`;
const KUS = 1_800_000; // znaků base64 v jednom kusu pro server webu (D1 bere řádek do 2 MB)
const ULOZISTE = 'zalohy'; // soukromé úložiště Supabase na zálohy dat webu (db/046)
const STARY_SKRIPT = 'Skript zálohy na Google Disku je starý – data webu a fotky z galerií na Disk zatím nejdou. Aktualizuj ho: Správa → Nastavení → Záloha dat → ☁️ Google Disk.';
const SKRIPT = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,200}\/exec$/;
const CAS_NA_BEH_MS = 105_000; // funkce smí běžet 150 s; fotky, které se nevejdou, se pošlou příště
const DAVKA_FOTEK = 6 * 1024 * 1024; // bajtů fotek v jednom odeslání na Disk
const NEJVETSI_SOUBOR = 25 * 1024 * 1024;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const odpoved = (telo: unknown, status = 200) =>
  new Response(JSON.stringify(telo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const chyba = (zprava: string, status = 400) => odpoved({ message: zprava }, status);

/** Chyba pro správce (česky, bez technických podrobností a bez adres a klíčů). */
class ChybaZalohy extends Error {
  constructor(zprava: string, public status = 502) { super(zprava); }
}
const zprava = (e: unknown) => (e instanceof ChybaZalohy ? e.message : 'Nečekaná chyba při záloze.');

async function rest(cesta: string, metoda = 'GET', telo?: unknown) {
  const r = await fetch(`${URL_}/rest/v1/${cesta}`, {
    method: metoda,
    headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' },
    body: telo === undefined ? undefined : JSON.stringify(telo),
  });
  const obsah = await r.text();
  const d = obsah ? JSON.parse(obsah) : null;
  if (!r.ok) throw new Error(d?.message || `databáze odpověděla ${r.status}`);
  return d;
}
const rpc = (nazev: string, args: Record<string, unknown> = {}) => rest(`rpc/${nazev}`, 'POST', args);
/** Celá databáze přesně tak, jak ji vydal Postgres (čísla i texty beze změny): text a z něj přečtená data. */
async function dataZalohy(): Promise<{ surovy: string; data: Record<string, any> }> {
  const r = await fetch(`${URL_}/rest/v1/rpc/zaloha_data`, {
    method: 'POST',
    headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' },
    body: '{}',
  });
  const surovy = await r.text();
  if (!r.ok) throw new ChybaZalohy('Databáze nevydala data k záloze.', 500);
  return { surovy, data: JSON.parse(surovy) };
}

// ---------- Balení ----------
async function gzip(data: Uint8Array): Promise<Uint8Array> {
  const proud = new Blob([data]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(proud).arrayBuffer());
}
async function sha256(data: Uint8Array): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return [...h].map((x) => x.toString(16).padStart(2, '0')).join('');
}
function base64(data: Uint8Array): string {
  let s = '';
  for (let i = 0; i < data.length; i += 0x8000) s += String.fromCharCode(...data.subarray(i, i + 0x8000));
  return btoa(s);
}
/** „2026-12-01-0317“ v pražském čase (název souboru zálohy). */
export function casNazvu(d: Date): string {
  const c: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Prague', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(d)) c[p.type] = p.value;
  return `${c.year}-${c.month}-${c.day}-${c.hour}${c.minute}`;
}

type Soubor = { bucket: string; cesta: string; verze?: string; velikost?: number | null; typ?: string | null };
const jmenoSouboru = (s: Soubor) => `${s.bucket}/${s.cesta}`;

async function stahniSoubor(s: Soubor): Promise<{ data: Uint8Array; typ: string }> {
  const cesta = s.cesta.split('/').map(encodeURIComponent).join('/');
  const r = await fetch(`${URL_}/storage/v1/object/authenticated/${encodeURIComponent(s.bucket)}/${cesta}`, {
    headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}` },
  });
  if (!r.ok) throw new ChybaZalohy(`Soubor z úložiště se nepodařilo načíst (${r.status}).`);
  return { data: new Uint8Array(await r.arrayBuffer()), typ: s.typ || r.headers.get('content-type') || 'application/octet-stream' };
}

// ---------- Google Disk (skript Googlu) ----------
// Skript odpovídá přesměrováním na script.googleusercontent.com, fetch ho sám následuje (POST → GET s výsledkem).
async function naDisk(url: string, telo: Record<string, unknown>, cekat = 100_000) {
  let r: Response;
  try {
    r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(telo), signal: AbortSignal.timeout(cekat) });
  } catch (e) {
    throw new ChybaZalohy((e as Error).name === 'TimeoutError' ? 'Google Disk neodpověděl včas.' : 'Google Disk teď není dostupný.');
  }
  const text = await r.text();
  let d: Record<string, unknown> | null = null;
  try { d = JSON.parse(text); } catch { /* HTML: přihlašovací stránka nebo chyba Googlu */ }
  if (!d) {
    throw new ChybaZalohy(r.status === 404
      ? 'Skript na Disku se nenašel – adresa už neplatí.'
      : 'Skript na Disku neodpověděl jako záloha. Je nasazený jako webová aplikace s přístupem „Kdokoli“?');
  }
  if (!d.ok) throw new ChybaZalohy(`Google Disk: ${String(d.chyba || 'nepovedlo se')}`);
  return d;
}

async function fotkyNaDisk(url: string, klic: string, soubory: Soubor[], start: number) {
  if (!soubory.length) return { poslano: 0, zbyva: 0 };
  const seznam = soubory.map((s) => ({ n: jmenoSouboru(s), v: String(s.verze || '') }));
  const { chybi = [] } = await naDisk(url, { akce: 'chybi', klic, soubory: seznam }) as { chybi?: string[] };
  let poslano = 0;
  let zbyva = 0;
  let davka: Record<string, unknown>[] = [];
  let bajtu = 0;
  const odeslat = async () => {
    if (!davka.length) return;
    await naDisk(url, { akce: 'fotky', klic, soubory: davka });
    poslano += davka.length;
    davka = [];
    bajtu = 0;
  };
  for (const n of chybi) {
    const s = soubory.find((x) => jmenoSouboru(x) === n);
    if (!s) continue;
    if (Date.now() - start > CAS_NA_BEH_MS) { zbyva++; continue; }
    const f = await stahniSoubor(s);
    if (f.data.length > NEJVETSI_SOUBOR) continue;
    if (bajtu && bajtu + f.data.length > DAVKA_FOTEK) await odeslat();
    davka.push({ n, v: String(s.verze || ''), typ: f.typ, data: base64(f.data) });
    bajtu += f.data.length;
  }
  await odeslat();
  return { poslano, zbyva };
}

// ---------- Server webu (Cloudflare) ----------
// Server webu bere data jako base64 po kusech do 1,8 MB (každý kus zvlášť) a pak jedno potvrzení s názvem a velikostí.
async function naWebKusy(hlavicka: string, data: Uint8Array): Promise<{ 'X-Kus-Id': string; 'X-Kusu': string }> {
  const text = base64(data);
  const id = `${Date.now().toString(36)}-${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  let kusu = 0;
  for (let i = 0; i < text.length; i += KUS) {
    await naWeb(hlavicka, '/kus', text.slice(i, i + KUS), { 'Content-Type': 'text/plain', 'X-Kus-Id': id, 'X-Kus': String(kusu) });
    kusu++;
  }
  return { 'X-Kus-Id': id, 'X-Kusu': String(kusu) };
}
async function naWeb(hlavicka: string, cesta: string, body: BodyInit, hlavicky: Record<string, string>) {
  let r: Response;
  try {
    r = await fetch(WEB + cesta, { method: 'POST', body, headers: { Authorization: hlavicka, ...hlavicky }, signal: AbortSignal.timeout(60_000) });
  } catch {
    throw new ChybaZalohy('Server webu teď neodpovídá.');
  }
  const d = await r.json().catch(() => null);
  if (r.status === 404) throw new ChybaZalohy('Server webu zálohy zatím nepřijímá (čeká se na novou verzi serveru).');
  if (!r.ok || !d?.ok) throw new ChybaZalohy(`Server webu: ${d?.error || `odpověděl ${r.status}`}`);
  return d;
}

async function fotkyNaWeb(hlavicka: string, soubory: Soubor[], start: number) {
  if (!soubory.length) return { poslano: 0, zbyva: 0 };
  const seznam = soubory.map((s) => ({ n: jmenoSouboru(s), v: String(s.verze || '') }));
  const { chybi = [] } = await naWeb(hlavicka, '/chybi', JSON.stringify({ soubory: seznam }), { 'Content-Type': 'application/json' });
  let poslano = 0;
  let zbyva = 0;
  for (const n of chybi as string[]) {
    const s = soubory.find((x) => jmenoSouboru(x) === n);
    if (!s) continue;
    if (Date.now() - start > CAS_NA_BEH_MS) { zbyva++; continue; }
    const f = await stahniSoubor(s);
    if (f.data.length > NEJVETSI_SOUBOR) continue;
    const kusy = await naWebKusy(hlavicka, f.data);
    await naWeb(hlavicka, '/soubor', '', {
      'X-Soubor-Nazev': encodeURIComponent(n), 'X-Soubor-Verze': encodeURIComponent(String(s.verze || '')),
      'X-Soubor-Typ': f.typ, 'X-Soubor-Velikost': String(f.data.length), ...kusy,
    });
    poslano++;
  }
  return { poslano, zbyva };
}

// ---------- Záloha ----------
type Vysledek = { ok: boolean; chyba?: string; slozka?: string; poslanoFotek?: number; zbyvaFotek?: number };

async function zalohuj() {
  const start = Date.now();
  await rpc('zaloha_zapis', { p: { posledni_pokus: new Date().toISOString() } });
  const { surovy, data } = await dataZalohy();
  if (data?.format !== 'mycka-zaloha' || !data.tabulky) throw new ChybaZalohy('Databáze nevydala data k záloze.', 500);
  const radku = Object.values(data.pocty || {}).reduce((a: number, b) => a + Number(b || 0), 0);
  const tabulek = Object.keys(data.tabulky).length;
  const soubory: Soubor[] = Array.isArray(data.soubory) ? data.soubory : [];
  const gz = await gzip(new TextEncoder().encode(surovy));
  const sha = await sha256(gz);
  const nazev = `mycka-zaloha-${casNazvu(new Date(data.vytvoreno || Date.now()))}.json.gz`;
  const popis = `${radku} řádků ve ${tabulek} tabulkách, ${soubory.length} souborů v úložišti`;
  const cile = (await rpc('zaloha_cile')) || {};
  const stav: Record<string, unknown> = { velikost: gz.length, radku, tabulek, souboru: soubory.length };

  let disk: Vysledek = { ok: false, chyba: 'Google Disk není připojený.' };
  if (cile.disk_url && cile.disk_klic) {
    try {
      const d = await naDisk(cile.disk_url, { akce: 'zaloha', klic: cile.disk_klic, nazev, data: base64(gz), velikost: gz.length, sha256: sha, popis });
      disk = { ok: true, slozka: String(d.slozka || '') || undefined };
      stav.disk_posledni = new Date().toISOString();
      stav.disk_verze = Number(d.verze) || 1; // verze 2 umí i data webu
      stav.disk_chyba = null;
      if (d.slozka) stav.disk_slozka = String(d.slozka);
      try {
        const f = await fotkyNaDisk(cile.disk_url, cile.disk_klic, soubory, start);
        disk.poslanoFotek = f.poslano;
        disk.zbyvaFotek = f.zbyva;
      } catch (e) {
        stav.disk_chyba = `Záloha je na Disku, fotky ne: ${zprava(e)}`;
      }
    } catch (e) {
      disk = { ok: false, chyba: zprava(e) };
      stav.disk_chyba = disk.chyba;
    }
  }

  let web: Vysledek = { ok: false, chyba: 'Server webu není propojený.' };
  if (cile.web_hlavicka) {
    try {
      const info = encodeURIComponent(JSON.stringify({ radku, tabulek, souboru: soubory.length, vytvoreno: data.vytvoreno }));
      const kusy = await naWebKusy(cile.web_hlavicka, gz);
      await naWeb(cile.web_hlavicka, '', '', { 'X-Zaloha-Nazev': nazev, 'X-Zaloha-Sha256': sha, 'X-Zaloha-Velikost': String(gz.length), 'X-Zaloha-Info': info, ...kusy });
      web = { ok: true };
      stav.web_posledni = new Date().toISOString();
      stav.web_chyba = null;
      try {
        const f = await fotkyNaWeb(cile.web_hlavicka, soubory, start);
        web.poslanoFotek = f.poslano;
        web.zbyvaFotek = f.zbyva;
      } catch (e) {
        stav.web_chyba = `Záloha je na serveru webu, fotky ne: ${zprava(e)}`;
      }
    } catch (e) {
      web = { ok: false, chyba: zprava(e) };
      stav.web_chyba = web.chyba;
    }
  }

  const ok = disk.ok || web.ok;
  if (ok) stav.posledni_uspech = new Date().toISOString();
  stav.chyba = ok ? null : [disk.chyba, web.chyba].filter(Boolean).join(' · ');
  await rpc('zaloha_zapis', { p: stav });
  return { ok, nazev, velikost: gz.length, radku, tabulek, souboru: soubory.length, disk, web };
}

async function pripojitDisk(url: string) {
  const adresa = url.trim();
  if (!SKRIPT.test(adresa)) {
    throw new ChybaZalohy('Adresa má vypadat takhle: https://script.google.com/macros/s/…/exec (Nasadit → Spravovat nasazení → Webová aplikace).', 400);
  }
  const d = await naDisk(adresa, { akce: 'pripojit' }, 60_000);
  const klic = String(d.klic || '');
  if (!/^[A-Za-z0-9]{32,128}$/.test(klic)) throw new ChybaZalohy('Skript nevydal klíč. Je v něm vložený celý kód zálohy?');
  await rpc('zaloha_nastav_disk', { p_url: adresa, p_klic: klic, p_slozka: d.slozka ? String(d.slozka) : null });
  const zaloha = await zalohuj();
  return { ok: zaloha.disk.ok, ucet: d.ucet ? String(d.ucet) : null, slozka: d.slozka ? String(d.slozka) : null, zaloha };
}

// ---------- Data webu (db/046) ----------
async function webData(hlavicka: string, telo: Record<string, unknown>) {
  let r: Response;
  try {
    r = await fetch(WEB_DATA, { method: 'POST', body: JSON.stringify(telo), headers: { Authorization: hlavicka, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(60_000) });
  } catch {
    throw new ChybaZalohy('Server webu teď neodpovídá.');
  }
  const d = await r.json().catch(() => null);
  if (r.status === 404) throw new ChybaZalohy('Server webu data k záloze zatím nevydává (čeká se na novou verzi serveru).');
  if (!r.ok || !d?.ok) throw new ChybaZalohy(`Server webu: ${d?.error || `odpověděl ${r.status}`}`);
  return d;
}
type Blob_ = { tabulka: string; sloupec: string; r: number };
async function webBlob(hlavicka: string, b: Blob_): Promise<Uint8Array | null> {
  for (let pokus = 0; ; pokus++) {
    try {
      const r = await fetch(WEB_DATA, {
        method: 'POST', body: JSON.stringify({ akce: 'blob', tabulka: b.tabulka, sloupec: b.sloupec, r: b.r }),
        headers: { Authorization: hlavicka, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(30_000),
      });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`server webu odpověděl ${r.status}`);
      return new Uint8Array(await r.arrayBuffer());
    } catch (e) {
      if (pokus >= 2) throw new ChybaZalohy(`Fotka z webu se nestáhla: ${(e as Error).message}`);
      await new Promise((ok) => setTimeout(ok, 1500 * (pokus + 1)));
    }
  }
}
async function doUloziste(cesta: string, data: Uint8Array) {
  const r = await fetch(`${URL_}/storage/v1/object/${ULOZISTE}/${cesta}`, {
    method: 'POST', body: data as unknown as BodyInit,
    headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/gzip', 'x-upsert': 'true' },
  });
  if (!r.ok) throw new ChybaZalohy(`úložiště zálohu nepřijalo (${r.status})`);
}
// Dokola jako na Disku: zálohy webu starší než 30 dní pryč, nejnovějších 5 zůstane vždycky.
async function promazUloziste() {
  const h = { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' };
  const r = await fetch(`${URL_}/storage/v1/object/list/${ULOZISTE}`, {
    method: 'POST', headers: h, body: JSON.stringify({ prefix: 'web/', limit: 1000, offset: 0, sortBy: { column: 'name', order: 'desc' } }),
  });
  if (!r.ok) return 0;
  const nazvy = ((await r.json()) as { name: string }[]).map((x) => String(x.name).replace(/^web\//, ''));
  const pryc = zalohyKeSmazani(nazvy, new Date().toISOString().slice(0, 10));
  if (!pryc.length) return 0;
  await fetch(`${URL_}/storage/v1/object/${ULOZISTE}`, { method: 'DELETE', headers: h, body: JSON.stringify({ prefixes: pryc.map((n: string) => `web/${n}`) }) });
  return pryc.length;
}
const jeStarySkript = (e: unknown) => /Neznámá akce/.test(zprava(e));

async function zalohujWeb(dohnat = false) {
  const start = Date.now();
  const ted = () => new Date().toISOString();
  const jeCas = () => Date.now() - start < CAS_NA_BEH_MS;
  if (!dohnat) await rpc('zaloha_zapis', { p: { web_data_pokus: ted() } });
  const cile = (await rpc('zaloha_cile')) || {};
  if (!cile.web_hlavicka) throw new ChybaZalohy('Server webu není propojený.');
  const [puvodni] = await rest('zaloha_stav?select=disk_verze&id=eq.1');
  const stav: Record<string, unknown> = {};
  const chyby: string[] = [];
  const disk = Boolean(cile.disk_url && cile.disk_klic);
  let diskVerze = Number(puvodni?.disk_verze || 1);
  let exp;
  try {
    exp = await exportWebu((telo: Record<string, unknown>) => webData(cile.web_hlavicka, telo), { jenBloby: dohnat, jeCas });
  } catch (e) {
    const chyba = e instanceof ChybaZalohy ? e.message : `Data webu se nestáhla: ${(e as Error).message}`;
    await rpc('zaloha_zapis', { p: dohnat ? { web_fotky_chyba: chyba } : { web_data_chyba: chyba } });
    throw new ChybaZalohy(chyba);
  }
  stav.web_server = exp.server;
  stav.web_fotky = exp.bloby.length;
  let nazev: string | null = null;
  let velikost = 0;
  if (!dohnat) {
    const gz = await gzip(new TextEncoder().encode(JSON.stringify(exp.data)));
    const sha = await sha256(gz);
    nazev = `web-zaloha-${casNazvu(new Date(exp.data.vytvoreno || Date.now()))}.json.gz`;
    velikost = gz.length;
    Object.assign(stav, { web_data_radku: exp.radku, web_data_tabulek: exp.tabulek, web_data_velikost: gz.length });
    let ulozeno = false;
    try {
      await doUloziste(`web/${nazev}`, gz);
      stav.web_data_supabase = ted();
      ulozeno = true;
      await promazUloziste().catch(() => 0);
    } catch (e) {
      chyby.push(`Supabase: ${zprava(e)}`);
    }
    if (disk) {
      try {
        const popis = `${exp.radku} řádků ve ${exp.tabulek} tabulkách, ${exp.bloby.length} fotek (server webu ${exp.server})`;
        const d = await naDisk(cile.disk_url, { akce: 'web_zaloha', klic: cile.disk_klic, nazev, data: base64(gz), velikost: gz.length, sha256: sha, popis });
        diskVerze = Number(d.verze) || 2;
        stav.web_data_disk = ted();
        ulozeno = true;
      } catch (e) {
        if (jeStarySkript(e)) diskVerze = 1;
        chyby.push(jeStarySkript(e) ? STARY_SKRIPT : zprava(e));
      }
    } else chyby.push('Google Disk není připojený.');
    if (ulozeno) stav.web_data_uspech = ted();
    stav.web_data_chyba = chyby.length ? chyby.join(' · ') : null;
  }
  // fotky z galerií a závad na Disk (jen skript verze 2), jen ty, které tam ještě nejsou
  let fotky = null;
  if (disk && diskVerze >= 2) {
    try {
      fotky = await blobyNaDisk({
        bloby: exp.bloby, base64, jeCas,
        naDisk: (telo: Record<string, unknown>) => naDisk(cile.disk_url, { ...telo, klic: cile.disk_klic }),
        stahni: (b: Blob_) => webBlob(cile.web_hlavicka, b),
      });
      stav.web_fotky_zbyva = fotky.zbyva;
      stav.web_fotky_chyba = fotky.podezrele
        ? `Z webu naráz zmizelo ${fotky.podezrele} fotek, které jsou na Disku. Pro jistotu se nic nemaže – zkontroluj, jestli je web v pořádku.`
        : null;
    } catch (e) {
      if (jeStarySkript(e)) diskVerze = 1;
      stav.web_fotky_chyba = jeStarySkript(e) ? STARY_SKRIPT : `Fotky na Disk: ${zprava(e)}`;
    }
  } else stav.web_fotky_chyba = disk ? STARY_SKRIPT : 'Google Disk není připojený, fotky z galerií jsou jen na webu.';
  if (disk) stav.disk_verze = diskVerze;
  await rpc('zaloha_zapis', { p: stav });
  return {
    ok: dohnat ? !stav.web_fotky_chyba : Boolean(stav.web_data_uspech), dohnat, nazev, velikost, radku: exp.radku, tabulek: exp.tabulek,
    fotek: exp.bloby.length, fotkyPoslano: fotky?.poslano ?? 0, fotkyZbyva: fotky?.zbyva ?? null,
    chyba: [...new Set([stav.web_data_chyba, stav.web_fotky_chyba].filter(Boolean))].join(' · ') || null,
  };
}

async function kdo(req: Request): Promise<{ role: 'spravce' | 'planovac' } | { chyba: string; status: number }> {
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return { chyba: 'Přihlas se znovu.', status: 401 };
  if (!token.includes('.')) {
    return (await rpc('zaloha_planovac_plati', { p_klic: token })) === true ? { role: 'planovac' } : { chyba: 'Neplatný klíč.', status: 401 };
  }
  const ja = await fetch(`${URL_}/auth/v1/user`, { headers: { apikey: SERVICE, Authorization: `Bearer ${token}` } })
    .then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!ja?.id) return { chyba: 'Přihlášení vypršelo, přihlas se znovu.', status: 401 };
  const [osoba] = await rest(`osoba?select=role,aktivni&id=eq.${ja.id}`);
  if (!osoba?.aktivni || osoba.role !== 'spravce') return { chyba: 'Zálohu spouští a nastavuje jen správce.', status: 403 };
  return { role: 'spravce' };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return chyba('Čekám POST.', 405);
  const telo = await req.json().catch(() => null);
  if (!telo || typeof telo !== 'object') return chyba('Čekám JSON.');
  try {
    const ja = await kdo(req);
    if ('chyba' in ja) return chyba(ja.chyba, ja.status);
    if (ja.role === 'planovac' && telo.akce !== 'zalohuj' && telo.akce !== 'zalohuj_web') return chyba('Plánovač smí jen zálohovat.', 403);
    if (telo.akce === 'zalohuj') return odpoved(await zalohuj());
    if (telo.akce === 'zalohuj_web') {
      // chyba dat webu se zapíše k datům webu, ne k noční záloze servisu (ta mohla dopadnout dobře)
      try {
        return odpoved(await zalohujWeb(telo.dohnat === true));
      } catch (e) {
        const z = e instanceof ChybaZalohy ? e.message : 'Záloha dat webu se nepovedla.';
        if (!(e instanceof ChybaZalohy)) console.error('zaloha web:', (e as Error).message);
        await rpc('zaloha_zapis', { p: telo.dohnat === true ? { web_fotky_chyba: z } : { web_data_chyba: z } }).catch(() => {});
        return odpoved({ ok: false, dohnat: telo.dohnat === true, chyba: z });
      }
    }
    if (telo.akce === 'pripojit_disk') return odpoved(await pripojitDisk(String(telo.url ?? '')));
    if (telo.akce === 'odpojit_disk') {
      await rpc('zaloha_nastav_disk', { p_url: null, p_klic: null, p_slozka: null });
      return odpoved({ ok: true });
    }
    return chyba('Neznámá akce.');
  } catch (e) {
    if (e instanceof ChybaZalohy) {
      await rpc('zaloha_zapis', { p: { chyba: e.message } }).catch(() => {});
      return chyba(e.message, e.status);
    }
    console.error('zaloha:', (e as Error).message);
    await rpc('zaloha_zapis', { p: { chyba: 'Záloha se nepovedla (chyba databáze).' } }).catch(() => {});
    return chyba('Záloha se nepovedla, zkuste to za chvíli.', 500);
  }
});
