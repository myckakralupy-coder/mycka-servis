// Fotky pořízené bez signálu (Michal 29. 11.: appka offline). Obrázek se uloží v telefonu (IndexedDB) pod cestou,
// pod kterou se později nahraje do Supabase. Zápis (úkon, závada, odečet…) má tu cestu v seznamu fotek hned,
// takže po nahrání se fotka ukáže všem. Bez IndexedDB (např. soukromé okno) se fotka drží jen v paměti, dokud je appka otevřená.
const DB = 'mycka-fotky';
const SKLAD = 'cekajici';
const pamet = new Map();
let otevreni = null;

function databaze() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  otevreni ??= new Promise((ok) => {
    try {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(SKLAD);
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ok(null);
      r.onblocked = () => ok(null);
    } catch { ok(null); }
  });
  return otevreni;
}

function transakce(db, rezim, fn) {
  return new Promise((ok, ko) => {
    const t = db.transaction(SKLAD, rezim);
    const pozadavek = fn(t.objectStore(SKLAD));
    t.oncomplete = () => ok(pozadavek?.result);
    t.onerror = () => ko(t.error);
    t.onabort = () => ko(t.error);
  });
}

export async function ulozFotku(cesta, blob) {
  const db = await databaze();
  if (!db) { pamet.set(cesta, blob); return; }
  try { await transakce(db, 'readwrite', (s) => s.put(blob, cesta)); } catch { pamet.set(cesta, blob); }
}

export async function fotkaZFronty(cesta) {
  if (pamet.has(cesta)) return pamet.get(cesta);
  const db = await databaze();
  if (!db) return null;
  try { return (await transakce(db, 'readonly', (s) => s.get(cesta))) ?? null; } catch { return null; }
}

export async function smazFotku(cesta) {
  pamet.delete(cesta);
  const db = await databaze();
  if (db) { try { await transakce(db, 'readwrite', (s) => s.delete(cesta)); } catch { /* nic */ } }
}
