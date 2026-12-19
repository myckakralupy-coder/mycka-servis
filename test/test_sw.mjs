// Zkouška service workeru (sw.js) s napodobeným prohlížečem: instalace uloží appku a ověří každý soubor, appka se
// otevírá z uložené kopie (se signálem i bez), data ze sítě. Použití: node test/test_sw.mjs
import { existsSync, readFileSync } from 'node:fs';
import { createHash, webcrypto } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const koren = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCOPE = 'https://myckakralupy.github.io/mycka-servis/';
let chyby = 0;
const over = (p, popis) => { if (!p) { chyby++; console.log(`✗ ${popis}`); } else console.log(`✓ ${popis}`); };

// --- napodobené úložiště a síť ---
const uloziste = new Map(); // název → Map(url → { telo, typ })
const klic = (r) => (typeof r === 'string' ? r : r.url).split('?')[0];
const cacheObjekt = (nazev) => {
  if (!uloziste.has(nazev)) uloziste.set(nazev, new Map());
  const m = uloziste.get(nazev);
  return {
    put: async (r, odp) => { m.set(klic(r), { telo: Buffer.from(await odp.arrayBuffer()), typ: odp.headers.get('content-type') }); },
    match: async (r) => { const x = m.get(klic(r)); return x ? new Response(x.telo, { status: 200, headers: x.typ ? { 'Content-Type': x.typ } : {} }) : undefined; },
  };
};
const caches = {
  open: async (n) => cacheObjekt(n),
  keys: async () => [...uloziste.keys()],
  delete: async (n) => uloziste.delete(n),
  match: async (r) => { for (const n of uloziste.keys()) { const o = await cacheObjekt(n).match(r); if (o) return o; } return undefined; },
};
let online = true;
const zeSite = [];
const rezimy = [];   // jak se ptal na server (cache: 'no-cache' = vždy ověřit novou verzi)
const naServeru = new Map();   // soubor → jiný obsah, než je na disku (nová nebo stará verze)
const obsahNaServeru = (f) => naServeru.get(f) ?? (existsSync(join(koren, f)) ? readFileSync(join(koren, f)) : Buffer.from(`obsah ${f}`));
async function fetchMock(r) {
  const url = typeof r === 'string' ? r : r.url;
  if (!online) throw new TypeError('Failed to fetch');
  zeSite.push(url);
  rezimy.push(typeof r === 'string' ? null : r.cache);
  const f = klic(url).replace(SCOPE, '') || 'index.html';
  return new Response(obsahNaServeru(f), { status: 200, headers: { 'Content-Type': f.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/plain' } });
}
const jeSoubor = async (odp, f) => Boolean(odp) && Buffer.from(await odp.arrayBuffer()).equals(readFileSync(join(koren, f)));

const posluchaci = {};
const self = {
  addEventListener: (t, f) => { posluchaci[t] = f; },
  registration: { scope: SCOPE },
  location: { origin: new URL(SCOPE).origin },
  skipWaiting: async () => {},
  clients: { claim: async () => {} },
};
const spust = (zdroj) => vm.runInNewContext(zdroj, {
  self, caches, fetch: fetchMock, Request, Response, URL, setTimeout, Promise, console, crypto: webcrypto,
});
const zdrojSw = readFileSync(join(koren, 'sw.js'), 'utf8');
spust(zdrojSw);

async function udalost(typ, data = {}) {
  const sliby = [];
  let odpoved = null;
  posluchaci[typ]({ ...data, waitUntil: (p) => sliby.push(p), respondWith: (p) => { odpoved = p; } });
  await Promise.all(sliby);
  return odpoved ? await odpoved : null;
}
const pozadavek = (cesta, mode = 'no-cors') => ({ method: 'GET', url: new URL(cesta, SCOPE).href, mode });

// sw.js musí sedět se soubory appky, jinak se změna do telefonů nedostane (appka se otevírá z uložené kopie)
{
  let sedi = true;
  try { execFileSync('node', [join(koren, 'scripts/generuj_sw.mjs'), '--kontrola'], { stdio: 'pipe' }); } catch { sedi = false; }
  over(sedi, 'sw.js odpovídá souborům appky (npm run sw)');
}

await udalost('install');
const appka = [...uloziste.values()][0];
const prvniInstalace = zeSite.length;
over(prvniInstalace === appka.size && zeSite.every((u) => /\?v=[0-9a-f]{16}$/.test(u)) && rezimy.every((x) => x === 'reload'), 'první instalace stáhne každý soubor jednou a obejde mezipaměti');
over(appka && appka.size >= 40, `instalace uložila appku (${appka?.size} souborů)`);
over(appka.has(`${SCOPE}index.html`) && appka.has(`${SCOPE}js/app.js`) && appka.has(`${SCOPE}config.js`), 'v kopii je index.html, app.js i config.js');
await udalost('activate');

const predSouborem = zeSite.length;
let odp = await udalost('fetch', { request: pozadavek('js/data.js') });
over(odp.headers.get('content-type').startsWith('text/javascript') && await jeSoubor(odp, 'js/data.js') && zeSite.length === predSouborem, 'soubor appky jde rovnou z telefonu, na síť se nečeká');
odp = await udalost('fetch', { request: pozadavek('', 'navigate') });
over(await jeSoubor(odp, 'index.html') && zeSite.length === predSouborem, 'otevření appky jde rovnou z telefonu');
odp = await udalost('fetch', { request: pozadavek('pocasi.json') });
over(await jeSoubor(odp, 'pocasi.json') && rezimy[rezimy.length - 1] === 'no-cache', 'počasí jde se signálem ze sítě a vždy se ověří u serveru');

online = false;
odp = await udalost('fetch', { request: pozadavek('js/logika.js') });
over(await jeSoubor(odp, 'js/logika.js'), 'bez signálu se soubor vezme z kopie');
odp = await udalost('fetch', { request: pozadavek('servis', 'navigate') });
over(await jeSoubor(odp, 'index.html'), 'bez signálu se appka otevře (index.html z kopie)');
odp = await udalost('fetch', { request: pozadavek('config.js?v=2') });
over(await jeSoubor(odp, 'config.js'), 'adresa s ?parametrem najde uloženou kopii');

// Nová verze: změnil se jeden soubor. Server chvíli dává ještě starý → nic se nesmí pomíchat; pak se stáhne jen ten jeden.
{
  online = true;
  const otisk = (x) => createHash('sha256').update(x).digest('hex').slice(0, 16);
  const novyObsah = Buffer.from('export const nova = true;');
  const stary = otisk(readFileSync(join(koren, 'js/data.js')));
  const verze = zdrojSw.match(/const VERZE = '([0-9a-f]+)'/)[1];
  const novySw = zdrojSw.replace(`"js/data.js": "${stary}"`, `"js/data.js": "${otisk(novyObsah)}"`).replace(verze, 'novaverze000');
  over(novySw !== zdrojSw && novySw.includes(otisk(novyObsah)), 'zkouška má novou verzi');
  const obsluhaStare = { ...posluchaci };
  let prepnuto = false;
  self.skipWaiting = async () => { prepnuto = true; };
  spust(novySw);
  let selhala = false;
  await udalost('install').catch(() => { selhala = true; });
  over(selhala && !prepnuto, 'server ještě dává starý soubor: nová verze se nenainstaluje (zkusí se znovu)');
  const obsluhaNove = { ...posluchaci };
  Object.assign(posluchaci, obsluhaStare);
  odp = await udalost('fetch', { request: pozadavek('js/data.js') });
  over(await jeSoubor(odp, 'js/data.js'), 'appka zatím běží dál ze staré verze');
  Object.assign(posluchaci, obsluhaNove);
  naServeru.set('js/data.js', novyObsah);
  const predNovou = zeSite.length;
  await udalost('install');
  over(prepnuto && zeSite.length === predNovou + 1 && zeSite.at(-1).includes('js/data.js?v='), 'nová verze stáhne jen změněný soubor, zbytek vezme z telefonu');
  await udalost('activate');
  odp = await udalost('fetch', { request: pozadavek('js/data.js') });
  over(Buffer.from(await odp.arrayBuffer()).equals(novyObsah) && uloziste.size === 1, 'po přepnutí běží nová verze a stará kopie je smazaná');
  online = false;
}

const pred = zeSite.length;
const cizi = await udalost('fetch', { request: { method: 'GET', url: 'https://abcd.supabase.co/rest/v1/ukol', mode: 'cors' } });
over(cizi === null && zeSite.length === pred, 'Supabase a jiné servery service worker nechá být');
const post = await udalost('fetch', { request: { method: 'POST', url: `${SCOPE}x`, mode: 'cors' } });
over(post === null, 'zápisy (POST) jdou mimo service worker');

// Oznámení v telefonu: zpráva od serveru webu se ukáže, klepnutí otevře appku na Upozornění z webu
const ukazana = [];
self.registration.showNotification = async (titulek, volby) => { ukazana.push({ titulek, volby }); };
await udalost('push', { data: { json: () => ({ title: '🏢 Nový firemní účet: Test s.r.o.', body: 'Petr, 602 000 111 · 3 auta', tag: 'firma-7', cesta: '#/upozorneni' }) } });
over(ukazana.length === 1 && ukazana[0].titulek === '🏢 Nový firemní účet: Test s.r.o.' && ukazana[0].volby.body.includes('602 000 111') && ukazana[0].volby.tag === 'firma-7'
  && ukazana[0].volby.icon === `${SCOPE}ikony/ikona-192.png`, 'oznámení z webu se ukáže s názvem, textem a ikonou');
await udalost('push', { data: { json: () => { throw new Error('není JSON'); }, text: () => 'jen text' } });
over(ukazana[1]?.titulek === 'Myčka Kralupy' && ukazana[1].volby.body === 'jen text', 'i zpráva bez JSONu se ukáže (iPhone vyžaduje oznámení u každé zprávy)');
await udalost('push', { data: { json: () => ({ title: 'x', cesta: 'https://zly.test/' }) } });
over(ukazana[2]?.volby.data.cesta === '#/upozorneni', 'cizí adresu ze zprávy neotevře');
// závada od zákazníka (server 1.30): odkaz rovnou na tu závadu
const zavada = '#/servis/zavady?ukol=aaaaaaaa-0000-4000-8000-000000000002';
await udalost('push', { data: { json: () => ({ title: '🔧 Box 3: Pěna nepění', body: 'Hlásí zákazník z webu.', tag: 'zavada-1', cesta: zavada }) } });
over(ukazana[3]?.volby.data.cesta === zavada, 'oznámení o závadě vede rovnou na závadu');
await udalost('push', { data: { json: () => ({ title: 'x', cesta: '#/servis/zavady?ukol=<script>' }) } });
await udalost('push', { data: { json: () => ({ title: 'x', cesta: '#/servis?x=1#//zly.test' }) } });
over(ukazana[4]?.volby.data.cesta === '#/upozorneni' && ukazana[5]?.volby.data.cesta === '#/upozorneni', 'podivný odkaz ze zprávy neotevře');

let otevreno = null;
let zavreno = false;
const navigovano = [];
self.clients.matchAll = async () => [];
self.clients.openWindow = async (u) => { otevreno = u; };
await udalost('notificationclick', { notification: { data: { cesta: '#/upozorneni' }, close: () => { zavreno = true; } } });
over(zavreno && otevreno === `${SCOPE}#/upozorneni`, 'klepnutí na oznámení otevře appku na Upozornění z webu');
let vepredu = false;
self.clients.matchAll = async () => [{ url: `${SCOPE}#/`, focus: async () => { vepredu = true; }, navigate: async (u) => { navigovano.push(u); } }];
otevreno = null;
await udalost('notificationclick', { notification: { data: { cesta: '#/upozorneni' }, close: () => {} } });
over(vepredu && navigovano[0] === `${SCOPE}#/upozorneni` && otevreno === null, 'otevřenou appku jen přepne (nové okno neotvírá)');

console.log(chyby ? `Service worker: ${chyby} chyb.` : 'Service worker: vše v pořádku.');
process.exit(chyby ? 1 : 0);
