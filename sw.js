// Service worker servisní appky – appka se otevře i bez signálu. VYGENEROVÁNO scripts/generuj_sw.mjs, ručně neměnit.
// Soubory appky: nejdřív ze sítě (nejvýš 4 s), jinak uložená kopie. Data z Supabase, kamer a počasí se tu neukládají
// (appka si je drží sama a zápisy bez signálu čekají ve frontě v telefonu).
const VERZE = 'a4c18598d0ee';
const CACHE = `mycka-app-${VERZE}`;
const SOUBORY = [
  "./",
  "config.js",
  "ikony/apple-touch-icon.png",
  "ikony/ikona-192.png",
  "ikony/ikona-512.png",
  "ikony/ikona-maskable-512.png",
  "ikony/voucher-1000.webp",
  "ikony/voucher-500.webp",
  "index.html",
  "js/app.js",
  "js/cislice_sit.js",
  "js/cteni.js",
  "js/cteni_kolecek.js",
  "js/cteni_meridla.js",
  "js/cteni_panelu.js",
  "js/data.js",
  "js/fotky-fronta.js",
  "js/fotky-navodu.js",
  "js/grafy.js",
  "js/instalace.js",
  "js/lide.js",
  "js/logika.js",
  "js/naklady.js",
  "js/obrazovky/ai.js",
  "js/obrazovky/chat.js",
  "js/obrazovky/dnes.js",
  "js/obrazovky/dochazka.js",
  "js/obrazovky/dochazka_vsichni.js",
  "js/obrazovky/energie.js",
  "js/obrazovky/foto_meridla.js",
  "js/obrazovky/hlaseni.js",
  "js/obrazovky/hledat.js",
  "js/obrazovky/kalendar.js",
  "js/obrazovky/kontakty.js",
  "js/obrazovky/motohodiny.js",
  "js/obrazovky/naklady.js",
  "js/obrazovky/naklady_faktury.js",
  "js/obrazovky/naklady_lide.js",
  "js/obrazovky/naklady_spotreba.js",
  "js/obrazovky/navod-editor.js",
  "js/obrazovky/navody.js",
  "js/obrazovky/odecty.js",
  "js/obrazovky/odstavky.js",
  "js/obrazovky/panel.js",
  "js/obrazovky/pocasi.js",
  "js/obrazovky/podnety.js",
  "js/obrazovky/posyp.js",
  "js/obrazovky/prihlaseni.js",
  "js/obrazovky/pripojovani.js",
  "js/obrazovky/prodej.js",
  "js/obrazovky/provoz.js",
  "js/obrazovky/rim.js",
  "js/obrazovky/rim_sud.js",
  "js/obrazovky/rutina.js",
  "js/obrazovky/servis.js",
  "js/obrazovky/sklad.js",
  "js/obrazovky/spolecne.js",
  "js/obrazovky/sprava.js",
  "js/obrazovky/trzby.js",
  "js/obrazovky/trzby_banka.js",
  "js/obrazovky/trzby_flotily.js",
  "js/obrazovky/trzby_naklady.js",
  "js/obrazovky/trzby_pocitadla.js",
  "js/obrazovky/trzby_rozdeleni.js",
  "js/obrazovky/trzby_spolecne.js",
  "js/obrazovky/trzby_srovnani.js",
  "js/obrazovky/trzby_ucet.js",
  "js/obrazovky/upozorneni.js",
  "js/obrazovky/vice.js",
  "js/obrazovky/vyplaty.js",
  "js/obrazovky/zapisnik.js",
  "js/obrazovky/zarizeni.js",
  "js/obrazovky/zmeny_dochazky.js",
  "js/odklady.js",
  "js/oznameni.js",
  "js/spotreba.js",
  "js/supabase.js",
  "js/ui.js",
  "js/ukazka_naklady.js",
  "js/vychozi.js",
  "js/zima.js",
  "manifest.webmanifest",
  "styl.css"
];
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
