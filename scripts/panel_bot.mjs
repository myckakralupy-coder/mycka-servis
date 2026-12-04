// Čtení screenshotů od bota tržeb (Michal 30. 11. 2026): stáhne ze schránky panel-bot nové obrázky obrazovky panelu
// Ehrle (Ekonomika → TOTAL), přečte je stejným postupem jako appka v telefonu (js/cteni.js + Tesseract, bez AI)
// a pošle čísla zpátky. Jistý výsledek se zapíše rovnou do Počítadel, nejistý čeká v appce na kontrolu vedle obrázku.
//
// Spouští GitHub Actions (.github/workflows/panel-bot.yml). Potřebuje:
//   PANEL_BOT_KLIC   – klíč bota ze Správy → Nastavení → 🤖 Bot tržeb (v GitHubu jako tajný údaj repozitáře)
//   PANEL_BOT_ADRESA – adresa funkce panel-bot (výchozí je ostrá)
//   npm install --no-save tesseract.js@7.0.0 sharp@0.34 @tesseract.js-data/eng@1.0.0
//   (jazyková data jako v telefonu: 4.0.0_best_int; bez balíčku je Tesseract stáhne sám z CDN)
// Repozitář je veřejný: do výpisu nepíše žádná čísla ani odkazy, jen kolik čeho přečetl.
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { createWorker } from 'tesseract.js';
import sharp from 'sharp';
import { prectiPanelZPixelu } from '../js/cteni.js';
import { spojPanely, spojCteni } from '../js/cteni_panelu.js';
import { okamzikVPraze } from '../js/logika.js';

const ADRESA = process.env.PANEL_BOT_ADRESA || 'https://mylyuujwzcvfsenkhmal.supabase.co/functions/v1/panel-bot';
const KLIC = process.env.PANEL_BOT_KLIC || '';
// Každý obrázek se čte dvakrát v jiné velikosti (delší strana v pixelech). Screenshot panelu je malý (800×480),
// zvětšený se čte líp; číslo je jisté, jen když obě čtení dají totéž (chybné čtení se v jiné velikosti neopakuje).
const VELIKOSTI = [1600, 2400];

async function volej(telo) {
  const r = await fetch(ADRESA, {
    method: 'POST', headers: { Authorization: `Bearer ${KLIC}`, 'Content-Type': 'application/json' }, body: JSON.stringify(telo),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.message || `Funkce panel-bot odpověděla ${r.status}`);
  return d;
}

/** Obrázek (PNG/JPEG/WebP) → RGBA pixely, delší strana přesně `rozmer` (malý screenshot se zvětší, velká fotka zmenší). */
export async function pixely(buffer, rozmer = VELIKOSTI[0]) {
  const { data, info } = await sharp(buffer).rotate()
    .resize({ width: rozmer, height: rozmer, fit: 'inside', kernel: 'lanczos3' })
    .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { rgba: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), w: info.width, h: info.height };
}

// Jazyková data z balíčku @tesseract.js-data/eng (stejná jako v telefonu), když je nainstalovaný.
function jazykovaData() {
  try {
    return join(dirname(createRequire(import.meta.url).resolve('@tesseract.js-data/eng/package.json')), '4.0.0_best_int');
  } catch { return null; }
}

/** Tesseract nastavený stejně jako v telefonu: jeden řádek, jen číslice. */
export async function ctecka() {
  const data = jazykovaData();
  const worker = await createWorker('eng', 1, data ? { langPath: data, cacheMethod: 'none', gzip: true } : {});
  // user_defined_dpi jen ztiší hlášku „Invalid resolution“ (výřezy nemají DPI); čtení to nemění
  await worker.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789', user_defined_dpi: '300' });
  const rozpoznej = async (m) => {
    const png = await sharp(Buffer.from(m.data), { raw: { width: m.w, height: m.h, channels: 1 } }).png().toBuffer();
    const { data } = await worker.recognize(png);
    return { text: data.text, jistota: data.confidence };
  };
  return { rozpoznej, konec: () => worker.terminate() };
}

/** Přečte obrázky jedné zprávy bota → { hodnoty, reset (ISO), nejiste, zpravy, jiste }. datum = den v Praze. */
export async function prectiObrazky(buffery, rozpoznej, datum) {
  const vysledky = [];
  for (const b of buffery) {
    try {
      const cteni = [];
      for (const rozmer of VELIKOSTI) {
        const { rgba, w, h } = await pixely(b, rozmer);
        cteni.push(await prectiPanelZPixelu(rgba, w, h, rozpoznej, { datum }));
      }
      vysledky.push(cteni.reduce((x, y) => spojCteni(x, y)));
    } catch (e) {
      vysledky.push({ chyba: `obrázek nejde otevřít (${e.message})` });
    }
  }
  const s = spojPanely(vysledky);
  const reset = s.reset ? okamzikVPraze(s.reset.slice(0, 10), s.reset.length > 10 ? s.reset.slice(11, 16) : '00:00') : null;
  return { ...s, reset };
}

const denVPraze = (iso) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' });

// Bot může poslat záložky CASH a CREDIT CARD zvlášť (Michal 30. 11.: dvě zprávy 2 s po sobě). Položky do 3 minut
// od sebe se proto čtou spolu jako jedna obrazovka (obrázků dohromady nejvýš 4) a zapíšou se jedním zápisem.
const SPOLU_MS = 3 * 60 * 1000;
export function skupiny(polozky) {
  const vysledek = [];
  for (const p of [...polozky].sort((a, b) => Date.parse(a.cas) - Date.parse(b.cas))) {
    const posledni = vysledek.at(-1);
    const obrazku = posledni ? posledni.reduce((s, x) => s + x.obrazky.length, 0) : 0;
    if (posledni && Date.parse(p.cas) - Date.parse(posledni.at(-1).cas) <= SPOLU_MS && obrazku + p.obrazky.length <= 4) posledni.push(p);
    else vysledek.push([p]);
  }
  return vysledek;
}

/** Přečte všechno, co čeká ve schránce, a výsledky pošle zpátky (volá i robot tržeb hned po odeslání screenshotů). */
export async function prectiSchranku() {
  if (!KLIC) { console.log('Klíč bota (PANEL_BOT_KLIC) není nastavený – nic nedělám.'); return []; }
  const { polozky } = await volej({ akce: 'ke_cteni' });
  if (!polozky?.length) { console.log('Ve schránce nic nového.'); return []; }
  const vysledky = [];
  console.log(`Ke čtení: ${polozky.length}`);
  const { rozpoznej, konec } = await ctecka();
  try {
    for (const [i, skupina] of skupiny(polozky).entries()) {
      const [p, ...dalsi] = skupina;
      const buffery = [];
      for (const url of skupina.flatMap((x) => x.obrazky)) {
        const r = await fetch(url);
        if (r.ok) buffery.push(Buffer.from(await r.arrayBuffer()));
      }
      const v = buffery.length
        ? await prectiObrazky(buffery, rozpoznej, denVPraze(p.cas))
        : { hodnoty: {}, reset: null, nejiste: [], zpravy: ['Obrázky se nepodařilo stáhnout.'], jiste: false };
      const odpoved = await volej({ akce: 'vysledek', id: p.id, spojit: dalsi.map((x) => x.id), ...v });
      const cisel = Object.values(v.hodnoty).reduce((s, x) => s + Object.keys(x).length, 0);
      console.log(`Položka ${i + 1}${dalsi.length ? ` (${skupina.length} zprávy spolu)` : ''}: přečteno ${cisel} z 10 čísel, nejistých ${v.nejiste.length} → ${odpoved.stav}`);
      vysledky.push({ cisel, nejistych: v.nejiste.length, stav: odpoved.stav });
    }
  } finally {
    await konec();
  }
  return vysledky;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  prectiSchranku().catch((e) => { console.error(`Chyba: ${e.message}`); process.exit(1); });
}
