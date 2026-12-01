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
// Jen správce (přihlášení appky v hlavičce Authorization):
// POST { akce: 'zalohuj' }               → záloha hned
// POST { akce: 'pripojit_disk', url }    → adresa webové aplikace skriptu; funkce si od skriptu vyzvedne klíč, uloží
//                                          adresu i klíč do trezoru (appka je zpátky nedostane) a hned zálohuje
// POST { akce: 'odpojit_disk' }          → zapomene adresu a klíč Disku (zálohy na Disku zůstanou)
// Plánovač smí jen { akce: 'zalohuj' }. Hesla, klíče ani obsah trezoru do zálohy nejdou.

const URL_ = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const WEB = 'https://api.myckakralupy.cz/api/servis/zaloha';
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
    await naWeb(hlavicka, '/soubor', f.data, {
      'Content-Type': f.typ, 'X-Soubor-Nazev': encodeURIComponent(n), 'X-Soubor-Verze': encodeURIComponent(String(s.verze || '')),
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
      await naWeb(cile.web_hlavicka, '', gz, { 'Content-Type': 'application/gzip', 'X-Zaloha-Nazev': nazev, 'X-Zaloha-Sha256': sha, 'X-Zaloha-Info': info });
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
    if (ja.role === 'planovac' && telo.akce !== 'zalohuj') return chyba('Plánovač smí jen zálohovat.', 403);
    if (telo.akce === 'zalohuj') return odpoved(await zalohuj());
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
