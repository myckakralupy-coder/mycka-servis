// Zkouška service workeru (sw.js) s napodobeným prohlížečem: instalace uloží appku,
// se signálem jde vše ze sítě, bez signálu se appka otevře z uložené kopie. Použití: node test/test_sw.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const koren = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCOPE = 'https://myckakralupy.github.io/mycka-servis/';
let chyby = 0;
const over = (p, popis) => { if (!p) { chyby++; console.log(`✗ ${popis}`); } else console.log(`✓ ${popis}`); };

// --- napodobené úložiště a síť ---
const uloziste = new Map(); // název → Map(url → {telo})
const klic = (r) => (typeof r === 'string' ? r : r.url).split('?')[0];
const cacheObjekt = (nazev) => {
  if (!uloziste.has(nazev)) uloziste.set(nazev, new Map());
  const m = uloziste.get(nazev);
  return {
    put: async (r, odp) => { m.set(klic(r), await odp.text()); },
    match: async (r) => (m.has(klic(r)) ? new Response(m.get(klic(r)), { status: 200 }) : undefined),
    addAll: async (pozadavky) => { for (const r of pozadavky) { const o = await fetchMock(r); m.set(klic(r), await o.text()); } },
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
async function fetchMock(r) {
  const url = typeof r === 'string' ? r : r.url;
  if (!online) throw new TypeError('Failed to fetch');
  zeSite.push(url);
  rezimy.push(typeof r === 'string' ? null : r.cache);
  return new Response(`obsah ${url.replace(SCOPE, '')}`, { status: 200 });
}

const posluchaci = {};
const self = {
  addEventListener: (t, f) => { posluchaci[t] = f; },
  registration: { scope: SCOPE },
  location: { origin: new URL(SCOPE).origin },
  skipWaiting: async () => {},
  clients: { claim: async () => {} },
};
vm.runInNewContext(readFileSync(join(koren, 'sw.js'), 'utf8'), {
  self, caches, fetch: fetchMock, Request, Response, URL, setTimeout, Promise, console,
});

async function udalost(typ, data = {}) {
  const sliby = [];
  let odpoved = null;
  posluchaci[typ]({ ...data, waitUntil: (p) => sliby.push(p), respondWith: (p) => { odpoved = p; } });
  await Promise.all(sliby);
  return odpoved ? await odpoved : null;
}
const pozadavek = (cesta, mode = 'no-cors') => ({ method: 'GET', url: new URL(cesta, SCOPE).href, mode });

await udalost('install');
const appka = [...uloziste.values()][0];
over(appka && appka.size >= 40, `instalace uložila appku (${appka?.size} souborů)`);
over(appka.has(`${SCOPE}index.html`) && appka.has(`${SCOPE}js/app.js`) && appka.has(`${SCOPE}config.js`), 'v kopii je index.html, app.js i config.js');
await udalost('activate');

let odp = await udalost('fetch', { request: pozadavek('js/data.js') });
over(odp && (await odp.text()) === 'obsah js/data.js', 'se signálem jde soubor ze sítě');
over(rezimy[rezimy.length - 1] === 'no-cache', 'soubor appky se vždy ověří u serveru (žádná stará verze z mezipaměti)');

online = false;
odp = await udalost('fetch', { request: pozadavek('js/logika.js') });
over(odp && (await odp.text()) === 'obsah js/logika.js', 'bez signálu se soubor vezme z kopie');
odp = await udalost('fetch', { request: pozadavek('servis', 'navigate') });
over(odp && (await odp.text()) === 'obsah index.html', 'bez signálu se appka otevře (index.html z kopie)');
odp = await udalost('fetch', { request: pozadavek('config.js?v=2') });
over(odp && (await odp.text()) === 'obsah config.js', 'adresa s ?parametrem najde uloženou kopii');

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
