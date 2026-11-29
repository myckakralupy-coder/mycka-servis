// Čtení čísel z fotek bez AI: Tesseract.js běží přímo v telefonu (soubory v app/vendor/tesseract, žádné CDN).
// Knihovna se stáhne až při prvním použití (asi 6 MB) a pak zůstane v telefonu.
// Výpočty nad pixely jsou v cteni_panelu.js (testy tests/test_cteni.mjs), tady je načtení fotky a Tesseract.
import {
  naSedou, najdiRamecky, rozlozeniPanelu, pocetPoli, vyrezRamecku, maskaZVyrezu, cisloZTextu, datumResetuZTextu,
  zelenaZalozka, kontrolaPrumeru, sediReset, casZExif, hlasovani, PRVNI_CTENI, DALSI_CTENI,
} from './cteni_panelu.js';

const PRAHY = [170, 150, 190, 130, 210]; // jas pro hledání rámečků – první, který najde celou tabulku, vyhrává
const MAX_ROZMER = 2600;                  // větší fotky se zmenší (rychlost, paměť telefonu)

/**
 * Jeden rámeček: nejdřív dvě čtení s různým prahem, a když se neshodnou, další čtení a hlasování.
 * rozpoznej(maska) → Promise<{ text, jistota }>; prevod(text) → hodnota nebo null (číslo, datum…).
 * Vrací { hodnota, jiste } nebo null, když v rámečku nic není.
 */
export async function prectiRamecek(seda, w, h, r, rozpoznej, { sklon = 0, prevod = cisloZTextu } = {}) {
  if (!r) return null;
  const vyrez = vyrezRamecku(seda, w, h, r, { sklon });
  if (!vyrez) return null;
  const cteni = [];
  const cti = async (odecty) => {
    const m = maskaZVyrezu(vyrez, odecty);
    if (!m) { cteni.push(null); return; }
    const v = await rozpoznej(m);
    cteni.push({ cislo: prevod(v?.text), jistota: v?.jistota ?? 0 });
  };
  for (const o of PRVNI_CTENI) await cti(o);
  let vysledek = hlasovani(cteni);
  if (!vysledek.jiste) {
    for (const o of DALSI_CTENI) await cti(o);
    vysledek = hlasovani(cteni);
  }
  return vysledek.cislo == null ? null : { hodnota: vysledek.cislo, jiste: vysledek.jiste };
}

/**
 * Přečte panel Ekonomika → TOTAL z pixelů fotky.
 * rozpoznej(maska) → Promise<{ text, jistota }> (Tesseract nad výřezem jednoho rámečku).
 * datum = den fotky (YYYY-MM-DD) pro kontrolu čísel proti průměrům.
 * Vrací { platba, hodnoty, prumery, nejiste: [klíče], kontrola, reset, dniPoResetu, resetSedi, nalezeno }.
 */
export async function prectiPanelZPixelu(rgba, w, h, rozpoznej, { datum = null, priPrubehu } = {}) {
  const seda = naSedou(rgba, w, h);
  let roz = null;
  for (const prah of PRAHY) {
    const l = rozlozeniPanelu(najdiRamecky(seda, w, h, prah));
    if (pocetPoli(l) > pocetPoli(roz)) roz = l;
    if (pocetPoli(roz) >= 9) break;
  }
  const vysledek = { platba: null, hodnoty: {}, prumery: {}, nejiste: [], kontrola: {}, reset: null, dniPoResetu: null, resetSedi: null, nalezeno: 0 };
  if (!roz) return vysledek;
  vysledek.platba = zelenaZalozka(rgba, w, h, roz);
  const pole = [
    ...Object.entries(roz.hodnoty).map(([k, r]) => ['hodnoty', k, r]),
    ...Object.entries(roz.prumery).map(([k, r]) => ['prumery', k, r]),
  ];
  let hotovo = 0;
  for (const [kam, k, r] of pole) {
    const v = await prectiRamecek(seda, w, h, r, rozpoznej, { sklon: roz.sklon });
    vysledek[kam][k] = v?.hodnota ?? null;
    if (v && !v.jiste && kam === 'hodnoty') vysledek.nejiste.push(k);
    hotovo += 1;
    priPrubehu?.(hotovo, pole.length + 2);
  }
  vysledek.reset = (await prectiRamecek(seda, w, h, roz.reset, rozpoznej, { sklon: roz.sklon, prevod: datumResetuZTextu }))?.hodnota ?? null;
  vysledek.dniPoResetu = (await prectiRamecek(seda, w, h, roz.dniPoResetu, rozpoznej, { sklon: roz.sklon }))?.hodnota ?? null;
  priPrubehu?.(pole.length + 2, pole.length + 2);
  vysledek.kontrola = kontrolaPrumeru(vysledek.hodnoty, vysledek.prumery, { datum, dniPoResetu: vysledek.dniPoResetu });
  vysledek.resetSedi = sediReset(vysledek.reset, vysledek.dniPoResetu, datum);
  vysledek.nalezeno = Object.values(vysledek.hodnoty).filter((v) => v != null).length;
  return vysledek;
}

// ---------- Prohlížeč ----------

// WebAssembly SIMD (stejný test jako wasm-feature-detect): rychlejší jádro Tesseractu, jinak záložní.
const SIMD = (() => {
  try {
    return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));
  } catch { return false; }
})();

let ctecka = null;
let pripravena = false;
/** Tesseract nastavený na jeden řádek číslic. Načte se při prvním čtení a zůstane připravený pro další fotky. */
function pripravCtecku() {
  if (!ctecka) {
    ctecka = (async () => {
      const zaklad = new URL('../vendor/tesseract/', import.meta.url).href;
      const Tesseract = (await import(`${zaklad}tesseract.esm.min.js`)).default;
      const worker = await Tesseract.createWorker('eng', 1, {
        workerPath: `${zaklad}cteni-worker.js`,   // obal workeru: jazyková data bere z eng.traineddata.js
        corePath: `${zaklad}${SIMD ? 'tesseract-core-simd-lstm.js' : 'tesseract-core-lstm.js'}`,
        langPath: zaklad.replace(/\/$/, ''),
        workerBlobURL: false,
        cacheMethod: 'none',
      });
      await worker.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789' });
      pripravena = true;
      return worker;
    })().catch((e) => {
      ctecka = null;
      throw new Error(`Čtení čísel se nepodařilo spustit (${e?.message || e}). Zkus to se signálem, nebo čísla opiš.`);
    });
  }
  return ctecka;
}

/** Ukončí Tesseract (uvolní paměť telefonu), třeba po zavření formuláře. */
export async function ukonciCtecku() {
  const c = ctecka;
  ctecka = null;
  pripravena = false;
  if (c) { try { await (await c).terminate(); } catch { /* nic */ } }
}

function maskaNaCanvas(m) {
  const c = document.createElement('canvas');
  c.width = m.w;
  c.height = m.h;
  const ctx = c.getContext('2d');
  const obr = ctx.createImageData(m.w, m.h);
  for (let i = 0, j = 0; i < m.data.length; i += 1, j += 4) {
    obr.data[j] = obr.data[j + 1] = obr.data[j + 2] = m.data[i];
    obr.data[j + 3] = 255;
  }
  ctx.putImageData(obr, 0, 0);
  return c;
}

async function obrazekZeSouboru(soubor) {
  try {
    return await createImageBitmap(soubor, { imageOrientation: 'from-image' });
  } catch {
    const url = URL.createObjectURL(soubor);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally { URL.revokeObjectURL(url); }
  }
}

/** Pixely fotky (zmenšené na nejvýš MAX_ROZMER) a čas pořízení z EXIF. */
export async function nactiFotku(soubor) {
  let cas = null;
  try { cas = casZExif(await soubor.slice(0, 256 * 1024).arrayBuffer()); } catch { /* bez EXIF */ }
  let obr;
  try { obr = await obrazekZeSouboru(soubor); } catch {
    throw new Error('Tuhle fotku appka neumí otevřít (formát HEIC?). Přepni fotoaparát na JPG, nebo čísla opiš.');
  }
  const sirka = obr.width || obr.naturalWidth;
  const vyska = obr.height || obr.naturalHeight;
  const k = Math.min(1, MAX_ROZMER / Math.max(sirka, vyska));
  const w = Math.round(sirka * k);
  const h = Math.round(vyska * k);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(obr, 0, 0, w, h);
  if (obr.close) obr.close();
  return { rgba: ctx.getImageData(0, 0, w, h).data, w, h, cas };
}

/**
 * Přečte panel z fotky v telefonu. priPrubehu(text) hlásí, co se děje (první načtení knihovny trvá déle).
 * Knihovna se načte, jen když je na fotce tabulka panelu. Vrací výsledek prectiPanelZPixelu + cas (z EXIF).
 */
export async function prectiPanelZFotky(soubor, { dnes, priPrubehu } = {}) {
  priPrubehu?.('Otevírám fotku…');
  const foto = await nactiFotku(soubor);
  let worker = null;
  const rozpoznej = async (m) => {
    if (!worker) {
      if (!pripravena) priPrubehu?.('Připravuji čtení čísel… (poprvé se stahuje asi 6 MB)');
      worker = await pripravCtecku();
    }
    const { data } = await worker.recognize(maskaNaCanvas(m));
    return { text: data.text, jistota: data.confidence };
  };
  const datum = (foto.cas || dnes || '').slice(0, 10) || null;
  const vysledek = await prectiPanelZPixelu(foto.rgba, foto.w, foto.h, rozpoznej, {
    datum,
    priPrubehu: (hotovo, celkem) => priPrubehu?.(`Čtu čísla… ${hotovo} z ${celkem}`),
  });
  return { ...vysledek, cas: foto.cas };
}
