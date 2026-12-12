// Záloha dat webu pro funkci zaloha (Michal 12. 12. 2026: „Udělej to neprůstřelný i s daty“ a „účty všech lidí
// a flotil s galeriemi“). Server webu (mycka-api 1.43) dává na /api/servis/zaloha-webu všechna data D1 jen ke čtení:
// přehled tabulek, řádky po stránkách a fotky (galerie flotil, fotky závad) po jedné. Tady je z toho záloha
// web-zaloha-RRRR-MM-DD-HHMM.json.gz (formát mycka-web-zaloha, fotky v ní jen odkazem) a seznam fotek, které jdou na
// Google Disk zvlášť (Web myčky/fleet_photos/12.jpg …). Čistý JavaScript bez závislostí: běží v Deno (Supabase)
// i v Node (test/test_zaloha_skript.mjs). Stejná pravidla (názvy fotek, formát) má scripts/zaloha_webu.mjs v mycka-api,
// kterým jde zálohu obnovit.

export const FORMAT_WEBU = 'mycka-web-zaloha';
export const NAZEV_WEBU = /^web-zaloha-(\d{4}-\d{2}-\d{2})-(\d{4})\.json\.gz$/;
const PRIPONY = { 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif', 'image/gif': 'gif' };
const TYPY = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif', gif: 'image/gif' };

/**
 * Název souboru fotky v záloze: „tabulka/klíč.přípona“. Klíč = hodnoty primárního klíče (fleet_photos/12.jpg),
 * bez klíče číslo řádku (r7). Přípona podle sloupce „<sloupec>_type“ (reports.photo_type), jinak jpg.
 */
export function souborBlobu(tabulka, struktura, radek, sloupec) {
  const cast = (v) => String(v ?? '').replace(/[^A-Za-z0-9_.@-]/g, '_').slice(0, 80) || '_';
  const klic = struktura.klic?.length ? struktura.klic.map((k) => cast(radek[k])).join('-') : `r${radek.$r}`;
  const pripona = PRIPONY[String(radek[`${sloupec}_type`] || '').toLowerCase()] || 'jpg';
  return `${tabulka}/${struktura.bloby.length > 1 ? `${klic}.${sloupec}` : klic}.${pripona}`;
}
export const typSouboru = (n) => TYPY[String(n).split('.').pop().toLowerCase()] || 'application/octet-stream';

/**
 * Data webu: přehled a všechny řádky po stránkách (víc tabulek v jednom dotazu). volej(telo) vrátí odpověď serveru
 * (a vyhodí chybu, když není ok). jenBloby = jen tabulky s fotkami (dohánění fotek bez nové zálohy).
 * Vrací { data (záloha bez fotek), bloby: [{ n, v, tabulka, sloupec, r, delka }], radku, tabulek, server, velikost }.
 * @param {(telo: any) => Promise<any>} volej
 * @param {{ jenBloby?: boolean, limit?: number, jeCas?: () => boolean }} [moznosti]
 */
export async function exportWebu(volej, { jenBloby = false, limit = 1500, jeCas = () => true } = {}) {
  const p = await volej({ akce: 'prehled' });
  if (p?.format !== FORMAT_WEBU || !Array.isArray(p.tabulky)) throw new Error('Server webu neposlal přehled dat k záloze.');
  const vybrane = jenBloby ? p.tabulky.filter((t) => t.bloby?.length) : p.tabulky;
  const struktura = new Map(vybrane.map((t) => [t.nazev, t]));
  const tabulky = Object.fromEntries(vybrane.map((t) => [t.nazev, []]));
  const bloby = [];
  let fronta = vybrane.map((t) => ({ tabulka: t.nazev, po: 0 }));
  let dotazu = 0;
  while (fronta.length) {
    if (!jeCas()) throw new Error('Data webu se nestihla stáhnout celá.');
    if (++dotazu > 5000) throw new Error('Data webu se stahují donekonečna.');
    const d = await volej({ akce: 'radky', dotazy: fronta.slice(0, 8), limit });
    const hotove = new Map((d.vysledky || []).map((v) => [v.tabulka, v]));
    if (!hotove.size) throw new Error('Server webu neposlal žádné řádky.');
    fronta = fronta.flatMap((q) => {
      const v = hotove.get(q.tabulka);
      if (!v) return [q];
      const s = struktura.get(q.tabulka);
      for (const r of v.radky) {
        for (const c of s.bloby || []) {
          const x = r[c];
          if (x && typeof x === 'object' && '$blob' in x && x.$blob > 0) {
            x.soubor = souborBlobu(q.tabulka, s, r, c);
            bloby.push({ n: x.soubor, v: String(x.$blob), tabulka: q.tabulka, sloupec: c, r: r.$r, delka: x.$blob });
          }
        }
        delete r.$r;
        tabulky[q.tabulka].push(r);
      }
      return v.dalsi == null ? [] : [{ tabulka: q.tabulka, po: v.dalsi }];
    });
  }
  const pocty = Object.fromEntries(Object.entries(tabulky).map(([t, r]) => [t, r.length]));
  const data = {
    format: FORMAT_WEBU, verze: 1, vytvoreno: p.vytvoreno, server: p.server, velikost_db: p.velikost,
    schema: vybrane.map(({ radku, ...t }) => t), ostatni: p.ostatni || [], sekvence: p.sekvence || [], pocty, tabulky,
  };
  return { data, bloby, radku: Object.values(pocty).reduce((a, b) => a + b, 0), tabulek: vybrane.length, server: p.server, velikost: p.velikost };
}

/**
 * Fotky webu na Google Disk (skript zálohy verze 2): které tam chybí (web_chybi; skript zároveň dá do koše ty, které
 * z webu zmizely), stáhne je ze serveru webu (po `soubezne` najednou) a pošle dávkami do `davka` bajtů (web_fotky).
 * Do konce času (jeCas); co se nestihne, dožene příští běh. naDisk(telo) → odpověď skriptu, stahni(blob) → bajty
 * (null = fotka mezitím zmizela), base64(bajty) → text.
 * Vrací { poslano, zbyva, chybelo, smazano, podezrele }.
 * @param {{ bloby: any[], naDisk: (telo: any) => Promise<any>, stahni: (b: any) => Promise<Uint8Array | null>,
 *   base64: (d: Uint8Array) => string, jeCas?: () => boolean, davka?: number, soubezne?: number }} moznosti
 */
export async function blobyNaDisk({ bloby, naDisk, stahni, base64, jeCas = () => true, davka = 6 * 1024 * 1024, soubezne = 4 }) {
  const odpoved = await naDisk({ akce: 'web_chybi', soubory: bloby.map((b) => ({ n: b.n, v: b.v })) });
  const podle = new Map(bloby.map((b) => [b.n, b]));
  const fronta = (odpoved.chybi || []).map((n) => podle.get(n)).filter(Boolean);
  let poslano = 0;
  let preskoceno = 0;
  let balik = [];
  let bajtu = 0;
  const odeslat = async () => {
    if (!balik.length) return;
    await naDisk({ akce: 'web_fotky', soubory: balik });
    poslano += balik.length;
    balik = [];
    bajtu = 0;
  };
  for (let i = 0; i < fronta.length && jeCas();) {
    const kus = fronta.slice(i, i + soubezne);
    i += kus.length;
    const data = await Promise.all(kus.map((b) => stahni(b)));
    for (let k = 0; k < kus.length; k++) {
      const b = kus[k];
      const d = data[k];
      if (!d) { preskoceno++; continue; } // mezitím smazaná (fotky se po 60 dnech mažou)
      if (d.length !== b.delka) throw new Error(`Fotka ${b.n} nedorazila celá.`);
      if (bajtu && bajtu + d.length > davka) await odeslat();
      balik.push({ n: b.n, v: b.v, typ: typSouboru(b.n), data: base64(d) });
      bajtu += d.length;
    }
  }
  await odeslat();
  return { poslano, zbyva: fronta.length - poslano - preskoceno, chybelo: fronta.length, smazano: Number(odpoved.doKose || 0), podezrele: Number(odpoved.podezrele || 0) };
}

/**
 * Které zálohy webu smazat: starší než `dni` dní, ale nejnovějších `nechat` zůstane vždycky (jako na Disku).
 * @param {string[]} nazvy
 * @param {string} dnes
 * @param {{ dni?: number, nechat?: number }} [moznosti]
 * @returns {string[]}
 */
export function zalohyKeSmazani(nazvy, dnes, { dni = 30, nechat = 5 } = {}) {
  const hranice = new Date(Date.parse(`${dnes}T12:00:00Z`) - dni * 864e5).toISOString().slice(0, 10);
  return nazvy.map((n) => [n, NAZEV_WEBU.exec(n)]).filter(([, m]) => m)
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .filter(([, m], i) => i >= nechat && m[1] < hranice)
    .map(([n]) => n);
}
