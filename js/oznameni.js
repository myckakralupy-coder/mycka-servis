// Oznámení v telefonu (Michal 1. 12. 2026: „udělej to zapínací podle směn i úplně“). Upozornění z webu (nové firmy,
// členové Klubu, zkouška ze správy) přijdou jako oznámení i při zavřené appce: pošle je server webu
// (api.myckakralupy.cz) přes Web Push. Každý telefon zvlášť: vypnuto, jen na směně (podle kalendáře směn), nebo vždycky.
// Co chodí, řídí přepínače v Upozornění z webu. Na iPhonu jen v appce přidané na plochu (iOS 16.4 a novější).
const KLIC = 'mycka.oznameni';
const OBNOVA_MS = 20 * 3600 * 1000;   // odběr se u serveru obnoví nejvýš jednou za 20 hodin

export const REZIMY = { vypnuto: 'Vypnuto', smena: 'Jen na směně', vzdy: 'Vždycky' };

const nacti = () => { try { return JSON.parse(localStorage.getItem(KLIC)) || null; } catch { return null; } };
const uloz = (v) => { try { if (v) localStorage.setItem(KLIC, JSON.stringify(v)); else localStorage.removeItem(KLIC); } catch { /* bez úložiště */ } };
const cekej = (ms) => new Promise((ok) => setTimeout(ok, ms, null));

const jeIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const zPlochy = () => !!(navigator.standalone || window.matchMedia?.('(display-mode: standalone)').matches);

/** Umí to tenhle telefon? { ok: true }, nebo { ok: false, duvod: 'plocha' | 'prohlizec' | 'zakazano' } */
export function podpora() {
  const api = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (!api) return { ok: false, duvod: jeIos() && !zPlochy() ? 'plocha' : 'prohlizec' };
  if (Notification.permission === 'denied') return { ok: false, duvod: 'zakazano' };
  return { ok: true };
}

export function textDuvodu(duvod) {
  if (duvod === 'plocha') return 'Na iPhonu oznámení fungují jen v appce přidané na plochu: v Safari Sdílet → Přidat na plochu, pak appku otevři z plochy a zapni je tady.';
  if (duvod === 'zakazano') {
    return jeIos() ? 'Telefon má oznámení pro appku zakázaná: povol je v Nastavení → Oznámení → Myčka a zapni je tady znovu.'
      : 'Prohlížeč má oznámení pro appku zakázaná: povol je v nastavení webu (zámek vedle adresy → Oznámení) a zapni je tady znovu.';
  }
  return 'Tenhle prohlížeč oznámení neumí. Zkus Chrome, nebo na iPhonu appku z plochy.';
}

/** Jak je to v tomhle telefonu zapnuté pro daného člověka: 'vypnuto' | 'smena' | 'vzdy'. */
export function rezimTady(kdo) {
  const s = nacti();
  return s && kdo && s.kdo === kdo && (s.rezim === 'smena' || s.rezim === 'vzdy') ? s.rezim : 'vypnuto';
}

/**
 * Chodí oznámení opravdu? (Michal 12. 12.: „Proč mi zrušil odběr? … zaměstnanci to nebudou pořád dělat.“)
 * 'vypnuto' = tady nezapnutá; 'zapnuto'; 'ztraceno' = zapnutá, ale prohlížeč povolení vzal (Chrome to od podzimu 2025
 * dělá sám u webů, které posílají hodně oznámení – nainstalovaným appkám ne) → stačí jedno klepnutí;
 * 'zakazano' = povolení je zakázané natrvalo → jen v nastavení telefonu.
 */
export function stavTady(kdo) {
  const rezim = rezimTady(kdo);
  if (rezim === 'vypnuto') return 'vypnuto';
  if (nacti()?.endpoint === 'ukazka' || !('Notification' in window)) return 'zapnuto';
  if (Notification.permission === 'granted') return 'zapnuto';
  return Notification.permission === 'denied' ? 'zakazano' : 'ztraceno';
}

/** Režim, který měl člověk v tomhle telefonu zapnutý (i když ho prohlížeč mezitím vypnul) – pro „Zapnout znovu“. */
export function posledniRezim(kdo) {
  const s = nacti();
  return s && s.kdo === kdo && (s.rezim === 'smena' || s.rezim === 'vzdy') ? s.rezim : 'vzdy';
}

const naBajty = (b64u) => {
  const t = String(b64u).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(t + '='.repeat((4 - (t.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};
// odběr udělaný s jiným klíčem serveru (třeba po výměně klíčů) je potřeba udělat znovu
const stejnyKlic = (sub, klic) => {
  try {
    const k = sub.options?.applicationServerKey;
    if (!k) return true;
    const a = new Uint8Array(k);
    const b = naBajty(klic);
    return a.length === b.length && a.every((x, i) => x === b[i]);
  } catch { return true; }
};

/** Krátký popis telefonu pro přehled ve správě webu („iPhone“, „Android“). */
export function popisZarizeni() {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'iPad';
  if (/Android/.test(ua)) return 'Android';
  if (/Windows/.test(ua)) return 'počítač s Windows';
  if (/Macintosh/.test(ua)) return 'Mac';
  return 'prohlížeč';
}

async function odber(data, klic) {
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (sub && !stejnyKlic(sub, klic)) { await sub.unsubscribe().catch(() => {}); sub = null; }
  return sub || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: naBajty(klic) });
}

/**
 * Zapnout, nebo změnit režim ('smena' | 'vzdy'). Volat rovnou z klepnutí: iPhone se na povolení zeptá jen po klepnutí.
 * V ukázce (bez serveru) se jen zapamatuje.
 */
export async function zapnout(data, ja, rezim) {
  if (data.rezim === 'ukazka') {
    uloz({ kdo: ja.id, rezim, endpoint: 'ukazka', sync: Date.now() });
    return rezim;
  }
  const p = podpora();
  if (!p.ok) throw new Error(textDuvodu(p.duvod));
  const klicP = data.klicOznameni();
  klicP.catch(() => {});
  const povoleni = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (povoleni !== 'granted') throw new Error(povoleni === 'denied' ? textDuvodu('zakazano') : 'Oznámení zůstala vypnutá: telefon je nepovolil.');
  const sub = await odber(data, await klicP);
  const j = await data.oznameni('zapnout', { sub: sub.toJSON(), rezim, jmeno: ja.jmeno, zarizeni: popisZarizeni() });
  const r = j.rezim || rezim;
  uloz({ kdo: ja.id, rezim: r, endpoint: sub.endpoint, sync: Date.now() });
  return r;
}

/** Vypnout v tomhle telefonu (i při odhlášení, ať oznámení nechodí dalšímu, kdo se tu přihlásí). */
export async function vypnout(data) {
  const s = nacti();
  uloz(null);
  if (data.rezim === 'ukazka' || !s) return;
  let sub = null;
  try {
    const reg = await Promise.race([navigator.serviceWorker?.ready, cekej(3000)]);
    sub = reg ? await reg.pushManager.getSubscription() : null;
  } catch { /* bez service workeru */ }
  const endpoint = sub?.endpoint || s.endpoint;
  // když server nedostane zprávu (bez signálu), odběr smaže sám, až mu služba ohlásí, že ho telefon zrušil
  if (endpoint) await Promise.race([data.oznameni('vypnout', { endpoint }).catch(() => {}), cekej(5000)]);
  if (sub) await sub.unsubscribe().catch(() => {});
}

/** Zkušební oznámení do tohohle telefonu. */
export async function vyzkouset(data) {
  if (data.rezim === 'ukazka') {
    if ('Notification' in window && Notification.permission === 'granted') {
      const reg = await Promise.race([navigator.serviceWorker?.ready, cekej(3000)]);
      await reg?.showNotification('🔔 Oznámení fungují', { body: 'V ukázce se oznámení jen napodobí.', tag: 'zkouska' });
    }
    return;
  }
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (!sub) throw new Error('Na tomhle telefonu oznámení zapnutá nejsou. Zapni je znovu.');
  await data.oznameni('zkouska', { endpoint: sub.endpoint });
}

/**
 * Odběr u serveru obnovit – tiše, bez klepnutí. Jednou za den vždycky; hned, když odběr v telefonu zmizel nebo ho
 * prohlížeč vyměnil (pak by oznámení přestala chodit, dokud si je člověk nezapne znovu). Když prohlížeč vzal
 * i povolení, bez klepnutí to nejde – appka ukáže kartu „Oznámení ti přestala chodit“ (stavTady).
 */
let posledniOprava = 0;
const OPRAVA_ZNOVU_MS = 10 * 60 * 1000;
export async function obnovit(data, ja) {
  const s = nacti();
  if (!s || !ja || s.kdo !== ja.id || data.rezim === 'ukazka' || rezimTady(ja.id) === 'vypnuto') return;
  const p = podpora();
  if (!p.ok || Notification.permission !== 'granted') return;
  let zmena = false;
  if (Date.now() - posledniOprava > OPRAVA_ZNOVU_MS) {
    try {
      const reg = await Promise.race([navigator.serviceWorker.ready, cekej(3000)]);
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      zmena = Boolean(reg) && (!sub || sub.endpoint !== s.endpoint);
    } catch { /* bez service workeru */ }
  }
  if (!zmena && Date.now() - (s.sync || 0) < OBNOVA_MS) return;
  if (zmena) posledniOprava = Date.now();
  uloz({ ...s, sync: Date.now() });   // i když se to nepovede, zkusí se to až zítra (nebo při další změně)
  const sub = await odber(data, await data.klicOznameni());
  const j = await data.oznameni('zapnout', { sub: sub.toJSON(), rezim: s.rezim, jmeno: ja.jmeno, zarizeni: popisZarizeni() });
  uloz({ ...s, rezim: j.rezim || s.rezim, endpoint: sub.endpoint, sync: Date.now() });
}
