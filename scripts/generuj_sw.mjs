// Vygeneruje sw.js: service worker, díky kterému se appka otevře i bez signálu (technická místnost).
// Seznam souborů appky a jejich otisk se berou z disku, takže po každé změně appky stačí pustit znovu:
// node scripts/generuj_sw.mjs   (nebo npm run sw); s --kontrola jen ověří, že sw.js sedí, a nic nezapíše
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

const otisk = (x) => createHash('sha256').update(x).digest('hex').slice(0, 16);
const otisky = Object.fromEntries(soubory.map((f) => [f, otisk(readFileSync(join(koren, f)))]));
const verze = otisk(JSON.stringify(otisky)).slice(0, 12);

const sw = `// Service worker servisní appky – appka se otevře i bez signálu. VYGENEROVÁNO scripts/generuj_sw.mjs, ručně neměnit.
// Soubory appky: rovnou z telefonu (uložené už při instalaci téhle verze), takže se appka otevře hned i na slabém signálu.
// Ostatní soubory (počasí, návštěvnost): nejdřív ze sítě (nejvýš 4 s), jinak uložená kopie. Data z Supabase a kamer se tu
// neukládají (appka si je drží sama a zápisy bez signálu čekají ve frontě v telefonu).
const VERZE = '${verze}';
const CACHE = \`mycka-app-\${VERZE}\`;
// Soubor → otisk obsahu. Appka se otevírá z téhle kopie, takže se při instalaci ověří každý soubor: kdyby server po
// nahrání chvíli dával starý soubor k nové verzi, instalace se nepovede, telefon zůstane u staré a zkusí to znovu.
const SOUBORY = ${JSON.stringify(otisky, null, 2)};
const adresa = (s) => new URL(s, self.registration.scope).href;
const APPKA = new Set(Object.keys(SOUBORY).map(adresa));

const otisk = async (obsah) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', obsah))]
  .map((x) => x.toString(16).padStart(2, '0')).join('').slice(0, 16);
const ulozDo = (kopie, url, obsah, odp) => kopie.put(url, new Response(obsah, { headers: { 'Content-Type': odp.headers.get('Content-Type') || 'application/octet-stream' } }));
async function ulozSoubor(kopie, soubor, ma) {
  const url = adresa(soubor);
  // Co se od minulé verze nezměnilo, vezme se z telefonu a znovu se nestahuje.
  for (const k of (await caches.keys()).filter((x) => x.startsWith('mycka-app-'))) {
    const stara = await (await caches.open(k)).match(url);
    const obsah = stara && await stara.arrayBuffer();
    if (obsah && await otisk(obsah) === ma) return ulozDo(kopie, url, obsah, stara);
  }
  const odp = await fetch(new Request(\`\${url}?v=\${ma}\`, { cache: 'reload' }));
  const obsah = await odp.arrayBuffer();
  if (!odp.ok || await otisk(obsah) !== ma) throw new Error(\`Server zatím nemá novou verzi souboru \${soubor}\`);
  return ulozDo(kopie, url, obsah, odp);
}

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => Promise.all(Object.entries(SOUBORY).map(([soubor, ma]) => ulozSoubor(c, soubor, ma))))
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

  // Soubory appky rovnou z kopie téhle verze. Dřív se u každého kola souborů čekalo na síť až 4 s a na slabém signálu
  // bylo po otevření 20 s prázdno (Michal 19. 12.). Novou verzi najde prohlížeč přes sw.js: stáhne ji celou na pozadí
  // a appka nahoře ukáže „Je nová verze“. Proto se po každé změně appky musí přegenerovat sw.js (npm run sw).
  const cista = url.origin + url.pathname;
  const soubor = cista === adresa('./') ? adresa('index.html') : cista;
  if (APPKA.has(soubor)) {
    e.respondWith(caches.open(CACHE).then((c) => c.match(soubor)).then((u) => u || fetch(r)));
    return;
  }

  // Ostatní vždy ověřit u serveru: GitHub Pages nechává soubory 10 minut v mezipaměti prohlížeče a appka by po nahrání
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
      || (r.mode === 'navigate' ? await caches.match(adresa('index.html')) : null);
    return ulozena || zeSite;
  })());
});

// Oznámení v telefonu (i při zavřené appce): zprávu pošle server webu, tady se jen ukáže. Klepnutí otevře appku
// tam, kam zpráva ukazuje (závada od zákazníka rovnou otevřená: #/servis/zavady?ukol=…), jinak na Upozornění.
const cestaAppky = (c) => (/^#\\/[a-z0-9/_-]*(\\?[a-z0-9=&_.-]*)?$/i.test(String(c || '')) ? c : '#/upozorneni');
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(String(d.title || 'Myčka Kralupy'), {
    body: String(d.body || ''),
    tag: d.tag ? String(d.tag) : undefined,
    icon: adresa('ikony/ikona-192.png'),
    data: { cesta: cestaAppky(d.cesta) },
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const cil = adresa('./') + cestaAppky(e.notification.data && e.notification.data.cesta);
  e.waitUntil((async () => {
    const okna = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const okno = okna.find((o) => o.url.startsWith(self.registration.scope));
    if (okno) {
      await okno.focus();
      try { await okno.navigate(cil); } catch { /* okno bez service workeru: aspoň je vepředu */ }
      return;
    }
    await self.clients.openWindow(cil);
  })());
});
`;

if (process.argv.includes('--kontrola')) {
  const sedi = readFileSync(join(koren, 'sw.js'), 'utf8') === sw;
  console.log(sedi ? `sw.js odpovídá souborům appky (verze ${verze}).` : 'sw.js neodpovídá souborům appky. Pusť npm run sw, jinak se změna do telefonů nedostane.');
  process.exit(sedi ? 0 : 1);
}
writeFileSync(join(koren, 'sw.js'), sw);
console.log(`Zapsáno sw.js: ${soubory.length} souborů, verze ${verze}.`);
