// Worker pro čtení čísel (vytváří scripts/ocr_knihovna.mjs, ručně neměnit).
// Tesseract.js chce jazyková data stáhnout jako eng.traineddata.gz; ten ale každý hosting neobslouží,
// proto je dostane z eng.traineddata.js (base64) a pak se spustí původní worker Tesseract.js.
self.fetch = ((puvodni) => async (adresa, ...dalsi) => {
  if (String(adresa).endsWith('/eng.traineddata.gz')) {
    if (!self.MYCKA_ENG) importScripts('eng.traineddata.js');
    const b = atob(self.MYCKA_ENG);
    const data = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i += 1) data[i] = b.charCodeAt(i);
    return new Response(data, { status: 200 });
  }
  return puvodni(adresa, ...dalsi);
})(self.fetch.bind(self));
importScripts('worker.min.js');
