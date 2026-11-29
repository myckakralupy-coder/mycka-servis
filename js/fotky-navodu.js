// Fotky návodů: v databázi jako JPEG v base64. Telefon si každou stáhne jednou a uloží do své mezipaměti,
// takže návody jdou otevřít i bez signálu (v technické místnosti).
const MEZIPAMET = 'mycka-navody';
const nactene = new Map();   // id → Promise<adresa obrázku>

function base64NaBlob(b64, typ) {
  const bin = atob(b64);
  const bajty = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bajty[i] = bin.charCodeAt(i);
  return new Blob([bajty], { type: typ });
}

/** Adresa obrázku pro <img>. stahni() vrátí base64 z databáze, když fotka v telefonu ještě není. */
export function fotkaNavodu(id, stahni) {
  if (nactene.has(id)) return nactene.get(id);
  const slib = (async () => {
    const klic = `navody-foto/${encodeURIComponent(id)}.jpg`;
    let blob = null;
    try {
      const odpoved = await (await caches.open(MEZIPAMET)).match(klic);
      if (odpoved) blob = await odpoved.blob();
    } catch { /* bez mezipaměti (soukromé okno) */ }
    if (!blob) {
      const b64 = await stahni();
      if (!b64) throw new Error('Fotka v databázi chybí.');
      blob = base64NaBlob(b64, 'image/jpeg');
      try {
        await (await caches.open(MEZIPAMET)).put(klic, new Response(blob, { headers: { 'Content-Type': 'image/jpeg' } }));
      } catch { /* bez mezipaměti */ }
    }
    return URL.createObjectURL(blob);
  })();
  nactene.set(id, slib);
  slib.catch(() => nactene.delete(id));
  return slib;
}
