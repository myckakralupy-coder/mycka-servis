// Čtení faktury za energie od pronajímatele (PDF z účetního programu POHODA) z textu stránky.
// Bez závislostí, ať jde stejný kód pustit ve funkci vyuctovani (Deno) i v testech (Node): pdf.js dá kousky textu
// s polohou { s, x, y, w }, tady se z nich složí řádky a z řádků údaje faktury.

/** Kousky textu → řádky shora dolů (stejné y ± tolerance), v řádku zleva doprava. */
export function radkyZTextu(kousky, tolerance = 2.5) {
  const radky = [];
  for (const k of kousky) {
    if (!k || typeof k.s !== 'string' || !k.s.trim()) continue;
    let r = radky.find((x) => Math.abs(x.y - k.y) <= tolerance);
    if (!r) { r = { y: k.y, casti: [] }; radky.push(r); }
    r.casti.push({ s: k.s.trim(), x: Number(k.x) || 0, w: Number(k.w) || 0 });
  }
  radky.sort((a, b) => b.y - a.y);
  for (const r of radky) r.casti.sort((a, b) => a.x - b.x);
  return radky;
}

/** „12 345,67“ → 12345.67, „-0,38“ → -0.38, jinak null. */
export function cislo(s) {
  const t = String(s ?? '').replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : null;
}

const SAZBA = /^-?\d{1,2}\s?%$/;
const naDatum = (m) => (m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null);
const zaokrouhli = (n) => (n == null ? null : Math.round(n * 100) / 100);

// Druhy položek: podle názvu (a jednotky). Pořadí rozhoduje – „pronájem rozvodů vody“ není voda za m³.
// Jednorázové vyrovnání („vyúčtování tepla za rok 2025“, „přeplatek elektřiny“) není spotřeba toho měsíce – patří do ostatních.
const DRUHY = [
  ['ostatni', (n) => /vyúčtování|přeplat|nedoplat|doplat|dobropis|storno|oprava/i.test(n)],
  ['voda_sprava', (n) => /rozvod|odběrn/i.test(n)],
  ['elektrina_sprava', (n) => /zařízen|obsluh|pronájem el|sít/i.test(n)],
  ['elektrina', (n, j) => /elektř|elektric/i.test(n) || /kwh/i.test(j)],
  ['voda', (n, j) => /vod/i.test(n) || /^m3|m³/i.test(j)],
  ['teplo', (n, j) => /tepl/i.test(n) || /gj/i.test(j)],
];
export function druhPolozky(nazev, jednotka = '') {
  return DRUHY.find(([, test]) => test(nazev || '', jednotka || ''))?.[0] || 'ostatni';
}

/**
 * Údaje faktury z řádků. Vrátí { cislo, dodavatel, ic_dodavatele, vystaveno, splatnost, plneni, obdobi, popis,
 * polozky: [{ nazev, mnozstvi, jednotka, cena_j, zaklad, sazba, dph, celkem, druh }], zaklad_kc, dph_kc, celkem_kc,
 * zaokrouhleni_kc, k_uhrade_kc, energie, souhrn: { elektrina_kwh, elektrina_kc, … } }.
 */
export function ctiFakturu(radky) {
  const texty = radky.map((r) => r.casti.map((c) => c.s).join(' ').replace(/\s+/g, ' ').trim());
  const najdi = (re) => { for (const t of texty) { const m = t.match(re); if (m) return m; } return null; };
  const fakt = {
    cislo: najdi(/DOKLAD\s+č\.\s*([\w/-]+)/i)?.[1] || najdi(/Variabilní symbol:?\s*(\d+)/i)?.[1] || null,
    dodavatel: null,
    ic_dodavatele: najdi(/^IČ:\s*(\d{8})\b/)?.[1] || null,
    vystaveno: null,
    splatnost: null,
    plneni: null,
    obdobi: null,
    popis: null,
    polozky: [],
    zaklad_kc: null, dph_kc: null, celkem_kc: null, zaokrouhleni_kc: 0, k_uhrade_kc: null,
  };
  const datumZa = (navesti) => {
    const m = najdi(new RegExp(`${navesti}:?\\s*(\\d{1,2})\\.\\s?(\\d{1,2})\\.\\s?(\\d{4})`, 'i'));
    return m ? naDatum(m) : null;
  };
  fakt.vystaveno = datumZa('Datum vystavení');
  fakt.splatnost = datumZa('Datum splatnosti');
  fakt.plneni = datumZa('Datum uskutečnění plnění');
  // Dodavatel: první kousek prvního řádku (vlevo nahoře), jinak řádek pod „Dodavatel:“
  const prvni = radky[0]?.casti?.[0]?.s;
  if (prvni && !/FAKTURA/i.test(prvni)) fakt.dodavatel = prvni;
  const obdobi = najdi(/za\s+(?:období\s+)?(\d{1,2})\s?\/\s?(\d{4})/i);
  if (obdobi) fakt.obdobi = `${obdobi[2]}-${obdobi[1].padStart(2, '0')}-01`;
  fakt.popis = texty.find((t) => /^Fakturujeme/i.test(t)) || null;

  // Položky: od záhlaví „Označení dodávky“ po „Součet položek“
  const zahlavi = radky.findIndex((r) => r.casti.some((c) => /Označení dodávky/i.test(c.s)));
  const hraniceNazvu = (() => {
    const m = zahlavi >= 0 ? radky[zahlavi].casti.find((c) => /Množství/i.test(c.s)) : null;
    return m ? m.x - 12 : 180;
  })();
  for (let i = zahlavi + 1; zahlavi >= 0 && i < radky.length; i += 1) {
    const r = radky[i];
    const text = texty[i];
    if (/^Součet položek/i.test(text)) {
      const n = r.casti.map((c) => cislo(c.s)).filter((x) => x != null);
      [fakt.zaklad_kc, fakt.dph_kc, fakt.celkem_kc] = [n[0] ?? null, n[1] ?? null, n[2] ?? null];
      break;
    }
    if (/^Fakturujeme/i.test(text)) continue;
    const nazev = r.casti.filter((c) => c.x < hraniceNazvu).map((c) => c.s).join(' ').trim();
    const zbytek = r.casti.filter((c) => c.x >= hraniceNazvu);
    const iSazby = zbytek.findIndex((c) => SAZBA.test(c.s));
    if (iSazby < 1) {
      // pokračování názvu předchozí položky („el. zařízení“, „odběrné místo“)
      const posledni = fakt.polozky[fakt.polozky.length - 1];
      if (posledni && nazev && !zbytek.length) posledni.nazev = `${posledni.nazev} ${nazev}`.trim();
      continue;
    }
    const pred = zbytek.slice(0, iSazby);
    const po = zbytek.slice(iSazby + 1).map((c) => cislo(c.s)).filter((x) => x != null);
    const zaklad = cislo(pred[pred.length - 1]?.s);
    const cisla = pred.slice(0, -1).filter((c) => cislo(c.s) != null).map((c) => cislo(c.s));
    const jednotka = pred.slice(0, -1).find((c) => cislo(c.s) == null)?.s || null;
    fakt.polozky.push({
      nazev,
      mnozstvi: cisla[0] ?? null,
      jednotka: jednotka ? jednotka.replace(/^kwh$/i, 'kWh').replace(/^m3$/i, 'm³') : null,
      cena_j: cisla.length >= 2 ? cisla[1] : null,
      zaklad,
      sazba: Number(zbytek[iSazby].s.replace(/[\s%]/g, '')),
      dph: po[0] ?? null,
      celkem: po[1] ?? null,
    });
  }
  for (const p of fakt.polozky) p.druh = druhPolozky(p.nazev, p.jednotka || '');
  const zaokr = najdi(/^Zaokrouhlení\s+(-?[\d\s]+,\d+)/i);
  if (zaokr) fakt.zaokrouhleni_kc = cislo(zaokr[1]);
  const uhrada = najdi(/CELKEM K ÚHRADĚ\s+(-?[\d\s]+,\d+)/i);
  if (uhrada) fakt.k_uhrade_kc = cislo(uhrada[1]);

  // Souhrn podle druhů (Kč bez DPH)
  const soucet = (druh, pole) => {
    const p = fakt.polozky.filter((x) => x.druh === druh);
    return p.length ? zaokrouhli(p.reduce((s, x) => s + (Number(x[pole]) || 0), 0)) : null;
  };
  fakt.souhrn = {
    elektrina_kwh: soucet('elektrina', 'mnozstvi'),
    elektrina_kc: soucet('elektrina', 'zaklad'),
    elektrina_sprava_kc: soucet('elektrina_sprava', 'zaklad'),
    voda_m3: soucet('voda', 'mnozstvi'),
    voda_kc: soucet('voda', 'zaklad'),
    voda_sprava_kc: soucet('voda_sprava', 'zaklad'),
    teplo_gj: soucet('teplo', 'mnozstvi'),
    teplo_kc: soucet('teplo', 'zaklad'),
    ostatni_kc: soucet('ostatni', 'zaklad'),
  };
  fakt.energie = ['elektrina', 'voda', 'teplo'].some((d) => fakt.polozky.some((p) => p.druh === d));
  return fakt;
}

/** Kontrola, že se faktura přečetla celá: součet položek sedí na „Součet položek“ a k úhradě na celkem + zaokrouhlení. */
export function kontrolaFaktury(f) {
  const chyby = [];
  if (!f.cislo) chyby.push('chybí číslo faktury');
  if (!f.polozky.length) chyby.push('žádné položky');
  const zaklad = zaokrouhli(f.polozky.reduce((s, p) => s + (Number(p.zaklad) || 0), 0));
  const celkem = zaokrouhli(f.polozky.reduce((s, p) => s + (Number(p.celkem) || 0), 0));
  if (f.zaklad_kc != null && Math.abs(zaklad - f.zaklad_kc) > 0.02) chyby.push(`základ položek ${zaklad} ≠ ${f.zaklad_kc}`);
  if (f.celkem_kc != null && Math.abs(celkem - f.celkem_kc) > 0.02) chyby.push(`celkem položek ${celkem} ≠ ${f.celkem_kc}`);
  if (f.celkem_kc != null && f.k_uhrade_kc != null && Math.abs(f.celkem_kc + (f.zaokrouhleni_kc || 0) - f.k_uhrade_kc) > 0.02) {
    chyby.push('k úhradě nesedí na celkem a zaokrouhlení');
  }
  for (const p of f.polozky) {
    if (p.mnozstvi != null && p.cena_j != null && p.mnozstvi > 1 && Math.abs(p.mnozstvi * p.cena_j - p.zaklad) > Math.max(1, p.zaklad * 0.002)) {
      chyby.push(`${p.nazev}: ${p.mnozstvi} × ${p.cena_j} ≠ ${p.zaklad}`);
    }
  }
  return chyby;
}
