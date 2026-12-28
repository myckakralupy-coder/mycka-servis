// Service worker servisní appky – appka se otevře i bez signálu. VYGENEROVÁNO scripts/generuj_sw.mjs, ručně neměnit.
// Soubory appky: rovnou z telefonu (uložené už při instalaci téhle verze), takže se appka otevře hned i na slabém signálu.
// Ostatní soubory (počasí, návštěvnost): nejdřív ze sítě (nejvýš 4 s), jinak uložená kopie. Data z Supabase a kamer se tu
// neukládají (appka si je drží sama a zápisy bez signálu čekají ve frontě v telefonu).
const VERZE = '196790ab5bdd';
const CACHE = `mycka-app-${VERZE}`;
// Soubor → otisk obsahu. Appka se otevírá z téhle kopie, takže se při instalaci ověří každý soubor: kdyby server po
// nahrání chvíli dával starý soubor k nové verzi, instalace se nepovede, telefon zůstane u staré a zkusí to znovu.
const SOUBORY = {
  "config.js": "1e1f5dc8c4265eca",
  "ikony/apple-touch-icon.png": "b57933ff16e5d10b",
  "ikony/ikona-192.png": "ab39c912b5b11a6c",
  "ikony/ikona-512.png": "cc738c8879e991c9",
  "ikony/ikona-maskable-512.png": "3f6d12f1e2727c50",
  "ikony/voucher-1000.webp": "9cc7c9a5a8d50551",
  "ikony/voucher-500.webp": "106318d95614845d",
  "index.html": "2787a4b76011b787",
  "js/app.js": "524c34fd2266fbca",
  "js/cislice_sit.js": "7a932c042fd56716",
  "js/cteni.js": "685ead5f33b76d53",
  "js/cteni_kolecek.js": "2212783f65dcd610",
  "js/cteni_meridla.js": "7d5071f50f20e5f8",
  "js/cteni_panelu.js": "9cff9a0d7f90608f",
  "js/data.js": "085bdc23e1bd9db9",
  "js/fotky-fronta.js": "9e4d48048ef046bd",
  "js/fotky-navodu.js": "22e1bb0d4dda6cb7",
  "js/grafy.js": "b4aed4e371040fbc",
  "js/instalace.js": "ed86190fbd282cdc",
  "js/lide.js": "e0838efa82da2aab",
  "js/logika.js": "d88e66c7d63a2158",
  "js/naklady.js": "8cbd850b2cdb597a",
  "js/obrazovky/ai.js": "97ab330a75c5606a",
  "js/obrazovky/chat.js": "de00ead6d7a948d7",
  "js/obrazovky/dnes.js": "c0dbcbd3a70f2c40",
  "js/obrazovky/dochazka.js": "ab3e4dfffcf08d66",
  "js/obrazovky/dochazka_uprava.js": "0d4a174265470284",
  "js/obrazovky/dochazka_vsichni.js": "0c9434ef6f585168",
  "js/obrazovky/energie.js": "936665a4f951d4cd",
  "js/obrazovky/foto_meridla.js": "f3180c1e71392fc5",
  "js/obrazovky/hlaseni.js": "5deae3c6183adc1a",
  "js/obrazovky/hledat.js": "1242acc2ce2ef148",
  "js/obrazovky/kalendar.js": "9e80e692a37ca0c3",
  "js/obrazovky/kontakty.js": "9bf12945fdccb858",
  "js/obrazovky/motohodiny.js": "a09f07ce6723f3aa",
  "js/obrazovky/naklady.js": "e3ec627a9b9023ab",
  "js/obrazovky/naklady_faktury.js": "01d5115c04dc3fb5",
  "js/obrazovky/naklady_lide.js": "8331d090c2f60ff5",
  "js/obrazovky/naklady_spotreba.js": "f6f6868729eeaf49",
  "js/obrazovky/navod-editor.js": "63074152137c5854",
  "js/obrazovky/navody.js": "7e63a5a5e7d3fcd4",
  "js/obrazovky/neodeslane.js": "b034fe34d3248f31",
  "js/obrazovky/odecty.js": "2e9fabcabf6c0760",
  "js/obrazovky/odstavky.js": "42551a477cb48e52",
  "js/obrazovky/ohlasy.js": "a549f018949fb3f3",
  "js/obrazovky/panel.js": "dc76f052a3524e2a",
  "js/obrazovky/pocasi.js": "1575de0f619c530b",
  "js/obrazovky/podnety.js": "3fd7740fd631738d",
  "js/obrazovky/posyp.js": "821682fa684c2019",
  "js/obrazovky/pretazeni.js": "46438763d21ef5e6",
  "js/obrazovky/prihlaseni.js": "1096b0ef372a916e",
  "js/obrazovky/pripojovani.js": "be4f88e324cc33a2",
  "js/obrazovky/prodej.js": "9b8bbd383e963927",
  "js/obrazovky/provoz.js": "d41b580e9e8dc1cf",
  "js/obrazovky/rim.js": "5444ca9c1580f6a7",
  "js/obrazovky/rim_sud.js": "d207a2ed9faa65f4",
  "js/obrazovky/rutina.js": "e358a6dd16106fcc",
  "js/obrazovky/servis.js": "456eede6fd21665e",
  "js/obrazovky/sklad.js": "a6ae6eae216ad4cd",
  "js/obrazovky/spolecne.js": "338e4e579410ba3c",
  "js/obrazovky/sprava.js": "165f5d79b8ec61c7",
  "js/obrazovky/trzby.js": "ef992972d4d3972a",
  "js/obrazovky/trzby_banka.js": "baec9d39014c5603",
  "js/obrazovky/trzby_flotily.js": "acb933cabb2ad92e",
  "js/obrazovky/trzby_naklady.js": "d75bdb0f06a5ccf9",
  "js/obrazovky/trzby_pocitadla.js": "55aaeca191246ccc",
  "js/obrazovky/trzby_rozdeleni.js": "dd13bdbb6856b97d",
  "js/obrazovky/trzby_spolecne.js": "52089650a9e1d2b3",
  "js/obrazovky/trzby_srovnani.js": "e3a0a33f0487bd2c",
  "js/obrazovky/trzby_ucet.js": "c430ef2cd2568bc5",
  "js/obrazovky/upozorneni.js": "e064aaee5c5f06f2",
  "js/obrazovky/vice.js": "8489fcbfa4a9cfcd",
  "js/obrazovky/vyplaty.js": "2af84f98f136deb7",
  "js/obrazovky/zapisnik.js": "79e73c71f2aa9169",
  "js/obrazovky/zarizeni.js": "94aa62cbd706cf00",
  "js/obrazovky/zmeny_dochazky.js": "1040bee1696f3e3b",
  "js/odklady.js": "7cbb04da793d5750",
  "js/oznameni.js": "ebe3288d350c88f6",
  "js/spotreba.js": "7d36cc683169751d",
  "js/supabase.js": "e639bd7937fd0df7",
  "js/ui.js": "b4e2cdd208493fda",
  "js/ukazka_naklady.js": "08ccd6b8818c4e33",
  "js/vychozi.js": "88665b40df86b8fb",
  "js/zima.js": "5e6ace68207311d7",
  "manifest.webmanifest": "1cd07c86c952c07f",
  "styl.css": "7a91b401c4bd6581"
};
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
  const odp = await fetch(new Request(`${url}?v=${ma}`, { cache: 'reload' }));
  const obsah = await odp.arrayBuffer();
  if (!odp.ok || await otisk(obsah) !== ma) throw new Error(`Server zatím nemá novou verzi souboru ${soubor}`);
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
const cestaAppky = (c) => (/^#\/[a-z0-9/_-]*(\?[a-z0-9=&_.-]*)?$/i.test(String(c || '')) ? c : '#/upozorneni');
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
