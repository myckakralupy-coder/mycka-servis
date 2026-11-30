// Vygeneruje sw.js: service worker, díky kterému se appka otevře i bez signálu (technická místnost).
// Seznam souborů appky a jejich otisk se berou z disku, takže po každé změně appky stačí pustit znovu:
// node scripts/generuj_sw.mjs   (nebo npm run sw)
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';

const koren = join(dirname(fileURLToPath(import.meta.url)), '..');
const projdi = (slozka) => readdirSync(join(koren, slozka)).flatMap((f) => {
  const cesta = join(slozka, f);
  return statSync(join(koren, cesta)).isDirectory() ? projdi(cesta) : [cesta];
});

// Jen to, co appka potřebuje ke spuštění. Čtení čísel z fotek (vendor/tesseract, 6 MB) se uloží až při prvním použití.
const soubory = ['index.html', 'styl.css', 'config.js', 'manifest.webmanifest', ...projdi('ikony'), ...projdi('js')]
  .map((f) => relative(koren, join(koren, f)).split('\\').join('/'))
  .filter((f) => !f.endsWith('.map'))
  .sort();

const otisk = createHash('sha256');
for (const f of soubory) otisk.update(f).update(readFileSync(join(koren, f)));
const verze = otisk.digest('hex').slice(0, 12);

const sw = `// Service worker servisní appky – appka se otevře i bez signálu. VYGENEROVÁNO scripts/generuj_sw.mjs, ručně neměnit.
// Soubory appky: nejdřív ze sítě (nejvýš 4 s), jinak uložená kopie. Data z Supabase, kamer a počasí se tu neukládají
// (appka si je drží sama a zápisy bez signálu čekají ve frontě v telefonu).
const VERZE = '${verze}';
const CACHE = \`mycka-app-\${VERZE}\`;
const SOUBORY = ${JSON.stringify(['./', ...soubory], null, 2)};
const adresa = (s) => new URL(s, self.registration.scope).href;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(SOUBORY.map((s) => new Request(adresa(s), { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  // Mazat jen staré verze appky; fotky návodů (mycka-navody) zůstávají.
  e.waitUntil(caches.keys()
    .then((klice) => Promise.all(klice.filter((k) => k.startsWith('mycka-app-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const url = new URL(r.url);
  if (url.origin !== self.location.origin) return; // Supabase, kamery a ČHMÚ jdou rovnou na síť

  // Vždy ověřit u serveru: GitHub Pages nechává soubory 10 minut v mezipaměti prohlížeče a appka by po nahrání
  // nové verze ještě chvíli běžela ze staré (Michal 30. 11.: „mám to pořád po hodinách“). Nezměněný soubor = rychlá 304.
  const zadost = r.mode === 'navigate' ? r : new Request(r.url, { cache: 'no-cache', credentials: 'same-origin' });
  const zeSite = fetch(zadost).then(async (odp) => {
    if (odp.status === 200) await (await caches.open(CACHE)).put(r, odp.clone());
    return odp;
  });
  e.waitUntil(zeSite.catch(() => {}));

  e.respondWith((async () => {
    try {
      const odp = await Promise.race([zeSite, new Promise((ok) => setTimeout(ok, 4000, null))]);
      if (odp) return odp;
    } catch { /* bez signálu */ }
    const ulozena = (await caches.match(r, { ignoreSearch: true }))
      || (r.mode === 'navigate' ? (await caches.match(adresa('index.html'))) || (await caches.match(adresa('./'))) : null);
    return ulozena || zeSite;
  })());
});
`;

writeFileSync(join(koren, 'sw.js'), sw);
console.log(`Zapsáno sw.js: ${soubory.length + 1} souborů, verze ${verze}.`);
