// Čtení měřidel z fotky bez AI (Michal 15. 12. 2026: „Udělej k odečtům možnost focení vodoměrů i elektroměru a převod na
// čísla.“). Čisté výpočty nad pixely – běží v telefonu i v testech (test/test_meridla.mjs).
//   • Elektroměr s displejem (číslice ze sedmi segmentů): najde se displej (modré podsvícení), vybere se barevná složka,
//     ve které jsou segmenty nejlíp vidět, číslice se rozdělí po pravidelné mřížce a u každé se změří sedm segmentů.
//   • Vodoměr (číselná kolečka): tady se na fotce najde řada číslic, přečte ji malá síť (js/cteni_kolecek.js).
//   • Přečtené číslice se porovnají s minulým odečtem: kde je desetinná čárka a jestli číslo může být pravda.
import { naSedou, oznacOblasti } from './cteni_panelu.js';

// ---------- Výřez ----------
/**
 * Výřez r = { x, y, w, h, uhel? } (uhel v radiánech kolem středu, kladný po směru hodin) na výšku cil, nejvýš 3× zvětšený.
 * Srovná i pootočenou fotku. Vrací { rgba, w, h } nebo null, když je výřez moc malý.
 */
export function vyrezFotky(rgba, w, h, r, cil = 180) {
  if (!r || r.w < 8 || r.h < 8) return null;
  const k = Math.min(3, cil / r.h);
  const dw = Math.max(1, Math.round(r.w * k)); const dh = Math.max(1, Math.round(r.h * k));
  if (dw > 4000 || dh < 8) return null;
  const v = new Uint8ClampedArray(dw * dh * 4);
  const [cos, sin] = [Math.cos(r.uhel || 0), Math.sin(r.uhel || 0)];
  const [cx, cy] = [r.x + r.w / 2, r.y + r.h / 2];
  const n = Math.max(1, Math.min(4, Math.ceil(1 / k)));   // při zmenšení průměr n × n bodů
  for (let y = 0; y < dh; y += 1) {
    for (let x = 0; x < dw; x += 1) {
      let [cr, cg, cb] = [0, 0, 0];
      for (let b = 0; b < n; b += 1) {
        for (let a = 0; a < n; a += 1) {
          const du = (x + (a + 0.5) / n) / k - r.w / 2; const dv = (y + (b + 0.5) / n) / k - r.h / 2;
          const fx = Math.max(0, Math.min(w - 1, cx + du * cos - dv * sin - 0.5)); const fy = Math.max(0, Math.min(h - 1, cy + du * sin + dv * cos - 0.5));
          const xa = Math.floor(fx); const ya = Math.floor(fy); const xb = Math.min(w - 1, xa + 1); const yb = Math.min(h - 1, ya + 1);
          const [px, py] = [fx - xa, fy - ya];
          const [i, j, l, m] = [(ya * w + xa) * 4, (ya * w + xb) * 4, (yb * w + xa) * 4, (yb * w + xb) * 4];
          const [A, B, C, D] = [(1 - px) * (1 - py), px * (1 - py), (1 - px) * py, px * py];
          cr += rgba[i] * A + rgba[j] * B + rgba[l] * C + rgba[m] * D;
          cg += rgba[i + 1] * A + rgba[j + 1] * B + rgba[l + 1] * C + rgba[m + 1] * D;
          cb += rgba[i + 2] * A + rgba[j + 2] * B + rgba[l + 2] * C + rgba[m + 2] * D;
        }
      }
      const q = (y * dw + x) * 4;
      v[q] = cr / (n * n); v[q + 1] = cg / (n * n); v[q + 2] = cb / (n * n); v[q + 3] = 255;
    }
  }
  return { rgba: v, w: dw, h: dh };
}

const slozka = (rgba, n, c) => { const s = new Uint8Array(n); for (let i = 0, j = c; i < n; i += 1, j += 4) s[i] = rgba[j]; return s; };
const naruby = (s) => { const v = new Uint8Array(s.length); for (let i = 0; i < s.length; i += 1) v[i] = 255 - s[i]; return v; };
/** Hodnota, pod kterou je podíl p pixelů. */
function percentil(s, p) {
  const hist = new Uint32Array(256);
  for (let i = 0; i < s.length; i += 1) hist[s[i]] += 1;
  for (let v = 0, n = 0; v < 256; v += 1) { n += hist[v]; if (n >= s.length * p) return v; }
  return 255;
}
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };

// ---------- Displej elektroměru ----------
/**
 * Modře podsvícený displej na fotce: největší modrá plocha ve tvaru ležatého obdélníku. Natočení fotky se pozná z rozložení
 * modrých bodů (hlavní osa). Vrací { x, y, w, h, uhel } nebo null.
 */
export function najdiDisplej(rgba, w, h) {
  const k = Math.max(1, Math.round(Math.max(w, h) / 700));   // na hledání stačí menší obrázek
  const [mw, mh] = [Math.floor(w / k), Math.floor(h / k)];
  const bin = new Uint8Array(mw * mh);
  for (let y = 0; y < mh; y += 1) for (let x = 0; x < mw; x += 1) { const i = (y * k * w + x * k) * 4; if (rgba[i + 2] > 70 && rgba[i + 2] - rgba[i] > 0.3 * rgba[i + 2] && rgba[i + 2] - rgba[i + 1] > 0.3 * rgba[i + 2] && rgba[i + 2] - rgba[i] > 45) bin[y * mw + x] = 1; }
  const { stitky, oblasti } = oznacOblasti(bin, mw, mh);
  for (const o of oblasti.sort((a, b) => b.n - a.n).slice(0, 6)) {
    if (o.w < 0.1 * mw || o.n < 200) continue;
    let [sx, sy] = [0, 0];
    for (let y = o.y0; y <= o.y1; y += 1) for (let x = o.x0; x <= o.x1; x += 1) if (stitky[y * mw + x] === o.id) { sx += x; sy += y; }
    const [cx, cy] = [sx / o.n, sy / o.n];
    let [xx, yy, xy] = [0, 0, 0];
    for (let y = o.y0; y <= o.y1; y += 1) for (let x = o.x0; x <= o.x1; x += 1) if (stitky[y * mw + x] === o.id) { const [a, b] = [x - cx, y - cy]; xx += a * a; yy += b * b; xy += a * b; }
    xx /= o.n; yy /= o.n; xy /= o.n;
    const uhel = 0.5 * Math.atan2(2 * xy, xx - yy);
    const rozdil = Math.sqrt(((xx - yy) / 2) ** 2 + xy * xy);
    const [dw, dh] = [Math.sqrt(12 * ((xx + yy) / 2 + rozdil)), Math.sqrt(12 * Math.max(0.1, (xx + yy) / 2 - rozdil))];   // rozměry plného obdélníku
    if (Math.abs(uhel) > 0.5 || dw / dh < 2 || dw / dh > 8 || o.n < 0.6 * dw * dh) continue;
    return { x: (cx + 0.5 - dw / 2) * k, y: (cy + 0.5 - dh / 2) * k, w: dw * k, h: dh * k, uhel };
  }
  return null;
}

const SEGMENTY = { abcdef: 0, bc: 1, abdeg: 2, abcdg: 3, bcfg: 4, acdfg: 5, acdefg: 6, cdefg: 6, abc: 7, abcf: 7, abcdefg: 8, abcdfg: 9, abcfg: 9 };
// Kde segment v číslici leží (podíl šířky a výšky): jen prostředek čáry, ať nevadí mezery v rozích a mírné naklonění
const MISTA = { a: [0.3, 0.7, 0, 0.13], d: [0.3, 0.7, 0.87, 1], g: [0.3, 0.7, 0.435, 0.565], f: [0, 0.24, 0.15, 0.4], b: [0.76, 1, 0.15, 0.4], e: [0, 0.24, 0.6, 0.85], c: [0.76, 1, 0.6, 0.85] };

/**
 * Číslice ze sedmi segmentů: tmavé na světlém (obraz s = jas w × h). Vrací { text, desetin, jistota } nebo null.
 * jistota 0–1 = jak jasně se u nejhorší číslice pozná, které segmenty svítí.
 */
export function prectiSegmenty(s, w, h) {
  const pozadi = percentil(s, 0.6);
  const tma = percentil(s, 0.03);
  if (pozadi - tma < 10) return null;
  const prah = Math.max(5, (pozadi - tma) * 0.3);
  const bin = new Uint8Array(w * h);
  for (let i = 0; i < s.length; i += 1) if (s[i] < pozadi - prah) bin[i] = 1;
  const { stitky, oblasti } = oznacOblasti(bin, w, h);
  // Rámeček displeje se dotýká okraje výřezu, šmouhy jsou drobné
  const dobre = oblasti.filter((o) => o.x0 > 0 && o.y0 > 0 && o.x1 < w - 1 && o.y1 < h - 1 && o.n >= Math.max(12, w * h * 0.0006) && o.h < 0.95 * h && o.w < 0.3 * w);
  if (dobre.length < 4) return null;
  // Řádek číslic: kde jich je nejvíc pod sebou
  const radky = new Float64Array(h);
  for (const o of dobre) for (let y = o.y0; y <= o.y1; y += 1) radky[y] += o.n / o.h;
  let [y0, y1] = [0, h - 1];
  const dost = Math.max(...radky) * 0.08;
  let nej = 0;
  for (let y = 0; y < h;) {
    if (radky[y] <= dost) { y += 1; continue; }
    let k = y; let mezera = 0;
    for (let z = y; z < h && mezera < h * 0.05; z += 1) { if (radky[z] > dost) { k = z; mezera = 0; } else mezera += 1; }
    if (k - y > nej) { nej = k - y; [y0, y1] = [y, k]; }
    y = k + 1;
  }
  const H = y1 - y0 + 1;
  if (H < 0.25 * h) return null;
  const maska = new Uint8Array(w * h);
  const nechat = new Set(dobre.filter((o) => o.y1 >= y0 && o.y0 <= y1).map((o) => o.id));
  for (let i = 0; i < stitky.length; i += 1) if (stitky[i] && nechat.has(stitky[i])) maska[i] = 1;

  // Narovnat skloněné písmo: při správném sklonu se svislé čáry sečtou do nejostřejších sloupců
  const stredY = (y0 + y1) / 2;
  const rozloz = (naklon) => {
    const sloupce = new Uint16Array(w);
    for (let y = Math.max(0, y0 - 8); y <= Math.min(h - 1, y1 + 8); y += 1) {
      for (let x = 0; x < w; x += 1) {
        if (!maska[y * w + x]) continue;
        const nx = Math.round(x + (y - stredY) * naklon);
        if (nx >= 0 && nx < w) sloupce[nx] += 1;
      }
    }
    return sloupce;
  };
  let vyber = null;
  for (let st = -6; st <= 16; st += 1) {
    const naklon = Math.tan((st * Math.PI) / 180);
    const sloupce = rozloz(naklon);
    const ostrost = sloupce.reduce((a, x) => a + x * x, 0);
    if (!vyber || ostrost > vyber.ostrost) vyber = { naklon, sloupce, ostrost };
  }
  vyber.a = 0; while (vyber.a < w && vyber.sloupce[vyber.a] <= 1) vyber.a += 1;
  vyber.b = w - 1; while (vyber.b > vyber.a && vyber.sloupce[vyber.b] <= 1) vyber.b -= 1;
  // Číslice = souvislé úseky sloupců; tečka je nízká a dole, jednička úzká (a přisazená vpravo)
  const { sloupce, naklon } = vyber;
  const useky = [];
  for (let x = vyber.a; x <= vyber.b;) {
    if (sloupce[x] <= 1) { x += 1; continue; }
    let k = x; while (k + 1 <= vyber.b && sloupce[k + 1] > 1) k += 1;
    let [ya, yb, n] = [h, -1, 0];
    for (let y = 0; y < h; y += 1) {
      for (let xx = x; xx <= k; xx += 1) { const ox = Math.round(xx - (y - stredY) * naklon); if (ox >= 0 && ox < w && maska[y * w + ox]) { n += 1; if (y < ya) ya = y; if (y > yb) yb = y; } }
    }
    useky.push({ a: x, b: k, w: k - x + 1, ya, yb, h: yb - ya + 1, n });
    x = k + 1;
  }
  const tecky = useky.filter((u) => u.h < 0.3 * H && u.w < 0.3 * H && u.ya > y0 + 0.55 * H);
  const cisla = useky.filter((u) => !tecky.includes(u) && u.h >= 0.5 * H);
  if (cisla.length < 3) return null;
  const siroke = cisla.filter((u) => u.w >= 0.3 * H && u.w <= 0.85 * H);
  const sirka = siroke.length ? median(siroke.map((u) => u.w)) : 0.52 * H;   // samé jedničky
  // Rozteč číslic podle pravých okrajů (i jednička je vpravo); mřížka pak platí pro všechny
  const okraje = cisla.map((u) => u.b);
  const rozdily = okraje.slice(1).map((x, i) => x - okraje[i]).filter((d) => d >= 0.8 * sirka);
  if (!rozdily.length) return null;
  const nejmensi = Math.min(...rozdily);
  const roztec = median(rozdily.map((d) => d / Math.max(1, Math.round(d / nejmensi))));
  const prvni = okraje[0];
  const pocet = Math.round((okraje[okraje.length - 1] - prvni) / roztec) + 1;
  if (pocet < 3 || pocet > 12) return null;
  // Horní a dolní hrana přes celé číslo (fotka bývá maličko pootočená): přímka přes vysoké číslice
  const vysoke = cisla.filter((u) => u.h >= 0.92 * Math.max(...cisla.map((x) => x.h)));
  const primka = (f) => {
    const n = vysoke.length; const mx = vysoke.reduce((a, u) => a + (u.a + u.b) / 2, 0) / n; const my = vysoke.reduce((a, u) => a + f(u), 0) / n;
    const c = vysoke.reduce((a, u) => a + ((u.a + u.b) / 2 - mx) ** 2, 0);
    const b = n >= 3 && c > 0 ? vysoke.reduce((a, u) => a + ((u.a + u.b) / 2 - mx) * (f(u) - my), 0) / c : 0;
    return (x) => my + b * (x - mx);
  };
  const horni = primka((u) => u.ya); const dolni = primka((u) => u.yb);
  let text = '';
  let jistota = 1;
  for (let i = 0; i < pocet; i += 1) {
    // skutečný pravý okraj číslice, když tu nějaká je; jinak podle mřížky
    const cil = prvni + i * roztec;
    const u = cisla.reduce((a, x) => (!a || Math.abs(x.b - cil) < Math.abs(a.b - cil) ? x : a), null);
    const pravy = u && Math.abs(u.b - cil) < 0.25 * roztec ? u.b : cil;
    const levy = u && Math.abs(u.b - cil) < 0.25 * roztec && u.w > 0.7 * sirka && u.w < 1.3 * sirka ? u.a : pravy - sirka + 1;
    const [t, d] = [horni((levy + pravy) / 2), dolni((levy + pravy) / 2)];
    let klic = '';
    for (const [seg, [xa, xb, ya, yb]] of Object.entries(MISTA).sort()) {
      // čára může být posunutá o kousek: nejplnější poloha v malém okolí
      let plne = 0;
      const posuny = seg === 'a' || seg === 'd' || seg === 'g' ? [[0, 0], [0, -0.04], [0, 0.04]] : [[0, 0], [-0.07, 0], [0.07, 0]];
      for (const [dx, dy] of posuny) {
        let [n, ano] = [0, 0];
        for (let y = Math.round(t + (ya + dy) * (d - t)); y <= t + (yb + dy) * (d - t); y += 1) {
          if (y < 0 || y >= h) continue;
          for (let x = Math.round(levy + (xa + dx) * (pravy - levy)); x <= levy + (xb + dx) * (pravy - levy); x += 1) {
            const ox = Math.round(x - (y - stredY) * naklon);
            if (ox < 0 || ox >= w) continue;
            n += 1;
            ano += maska[y * w + ox];
          }
        }
        if (n) plne = Math.max(plne, ano / n);
      }
      if (plne >= 0.42) klic += seg;
      jistota = Math.min(jistota, Math.min(1, Math.abs(plne - 0.42) / 0.3));
    }
    if (!(klic in SEGMENTY)) { text += '?'; jistota = 0; } else text += SEGMENTY[klic];
  }
  // Desetinná tečka: kolik číslic je za ní
  const tecka = tecky.filter((u) => u.n >= 0.002 * H * H).sort((a, b) => b.n - a.n)[0];
  const desetin = tecka ? Math.round((okraje[okraje.length - 1] - tecka.b) / roztec + 0.2) : null;
  return { text, desetin: desetin != null && desetin > 0 && desetin < pocet ? desetin : null, jistota };
}

/** Displej z výřezu fotky: zkusí všechny barevné složky i obráceně (světlé číslice) a vezme nejjistější čtení. */
export function prectiDisplej(vyrez) {
  if (!vyrez) return null;
  const { rgba, w, h } = vyrez;
  const obrazy = [slozka(rgba, w * h, 2), naSedou(rgba, w, h), slozka(rgba, w * h, 0), slozka(rgba, w * h, 1)];
  let nej = null;
  for (const o of [...obrazy, ...obrazy.map(naruby)]) {
    const v = prectiSegmenty(o, w, h);
    if (!v) continue;
    const body = (v.text.includes('?') ? -1 : 0) + v.jistota + Math.min(8, v.text.length) * 0.05;
    if (!nej || body > nej.body) nej = { ...v, body };
    if (nej.body > 1.2) break;
  }
  return nej;
}

// ---------- Vodoměr: kde jsou kolečka ----------
/**
 * Kde na fotce může být řada číslic: souvislé tvary podobné výšky vedle sebe v pravidelných rozestupech (tmavé na světlém i
 * naopak). Vrací nejvýš max výřezů { x, y, w, h, uhel, n (kolik tvarů) } od nejlepšího. Který je ten pravý, řekne až čtení a minulý odečet.
 */
export function najdiRadkyCislic(rgba, w, h, { max = 4, okoli = [[14, 0.35], [30, 0.7]], rozmer = 1000 } = {}) {
  const k = Math.max(1, Math.max(w, h) / rozmer);
  const m = vyrezFotky(rgba, w, h, { x: 0, y: 0, w, h }, Math.round(h / k));
  if (!m) return [];
  const s = naSedou(m.rgba, m.w, m.h);
  const [W, H] = [m.w, m.h];
  // Součty jasů a jejich druhých mocnin: průměr a rozptyl libovolného okolí na pár sečtení
  const I = new Float64Array((W + 1) * (H + 1)); const J = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y += 1) {
    for (let x = 0, a = 0, b = 0; x < W; x += 1) {
      const v = s[y * W + x]; a += v; b += v * v;
      const i = (y + 1) * (W + 1) + x + 1; I[i] = I[i - W - 1] + a; J[i] = J[i - W - 1] + b;
    }
  }
  const rady = [];
  for (const [r, ostrost] of okoli) {   // okolí pro menší a větší číslice; větší ostrost oddělí číslice nalepené na rámeček
    const masky = [new Uint8Array(W * H), new Uint8Array(W * H)];   // tmavší a světlejší než okolí
    for (let y = 0; y < H; y += 1) {
      const ya = Math.max(0, y - r) * (W + 1); const yb = Math.min(H, y + r + 1) * (W + 1);
      for (let x = 0; x < W; x += 1) {
        const xa = Math.max(0, x - r); const xb = Math.min(W, x + r + 1); const n = ((xb - xa) * (yb - ya)) / (W + 1);
        const prumer = (I[yb + xb] - I[ya + xb] - I[yb + xa] + I[ya + xa]) / n; const d = s[y * W + x] - prumer;
        if (d > -7 && d < 7) continue;
        const rozptyl = (J[yb + xb] - J[ya + xb] - J[yb + xa] + J[ya + xa]) / n - prumer * prumer;
        if (d * d > ostrost * ostrost * rozptyl) masky[d < 0 ? 0 : 1][y * W + x] = 1;   // kde je kontrast velký, chce to víc
      }
    }
    for (const bin of masky) {
      const tvary = oznacOblasti(bin, W, H).oblasti
        .filter((o) => o.h >= 12 && o.h <= 130 && o.w <= 0.95 * o.h && o.w >= 0.12 * o.h && o.n >= 0.14 * o.w * o.h && o.n <= 0.9 * o.w * o.h)
        .map((o) => ({ ...o, cx: (o.x0 + o.x1) / 2, cy: (o.y0 + o.y1) / 2 })).sort((a, b) => a.cx - b.cx).slice(0, 1500);
      const pouzite = new Set();
      for (const zacatek of tvary) {
        if (pouzite.has(zacatek.id)) continue;
        const rada = [zacatek];
        for (;;) {
          const a = rada[rada.length - 1];
          const minuly = rada.length > 1 ? a.cx - rada[rada.length - 2].cx : null;
          let dalsi = null;
          for (const o of tvary) {
            const dx = o.cx - a.cx;
            if (dx <= 0.35 * a.h) continue;
            if (dx > 2.3 * a.h) break;
            if (Math.abs(o.h - a.h) > 0.28 * a.h || Math.abs(o.cy - a.cy) > 0.25 * a.h + 0.1 * dx) continue;
            if (minuly && (dx < 0.6 * minuly || dx > 1.6 * minuly)) continue;
            dalsi = o; break;
          }
          if (!dalsi) break;
          rada.push(dalsi);
        }
        if (rada.length < 4 || rada.length > 14) continue;
        for (const o of rada) pouzite.add(o.id);
        const vyska = median(rada.map((o) => o.h));
        const [a, b] = [rada[0], rada[rada.length - 1]];
        const n = rada.length; const mx = rada.reduce((c, o) => c + o.cx, 0) / n; const my = rada.reduce((c, o) => c + o.cy, 0) / n;
        const sklon = rada.reduce((c, o) => c + (o.cx - mx) * (o.cy - my), 0) / Math.max(1, rada.reduce((c, o) => c + (o.cx - mx) ** 2, 0));
        const uhel = Math.atan(sklon);
        const sirka = (b.x1 - a.x0) / Math.cos(uhel) + 1.1 * vyska;
        const vy = 1.75 * vyska;
        const stred = (a.x0 + b.x1) / 2;
        rady.push({ x: (stred - sirka / 2) * (w / W), y: (my + (stred - mx) * sklon - vy / 2) * (h / H), w: sirka * (w / W), h: vy * (h / H), uhel, n, body: Math.min(n, 8) * vyska ** 0.5 });
      }
    }
  }
  const out = [];
  for (const r of rady.sort((a, b) => b.body - a.body)) {
    if (out.length >= max) break;
    if (!out.some((o) => Math.abs(o.x + o.w / 2 - r.x - r.w / 2) < 0.4 * r.w && Math.abs(o.y + o.h / 2 - r.y - r.h / 2) < 0.5 * r.h)) out.push(r);
  }
  return out;
}

// ---------- Z číslic číslo ----------
/** Kolik může měřidlo nejvýš ukazovat: minulý stav + trojnásobek obvyklé spotřeby (a vždycky aspoň rezerva). */
export function nejvysStav({ posledni = null, zaDen = null, dni = null, rezerva = 50 } = {}) {
  if (posledni == null) return Infinity;
  return Number(posledni) + Math.max(rezerva, 3 * (Number(zaDen) || 0) * (Math.max(1, Number(dni) || 1) + 1));
}

/**
 * Číslice z měřidla → stav. Desetinná čárka na fotce vidět nemusí (nebo jsou to červená kolečka), proto se zkusí všechna
 * místa a platí číslo, které navazuje na minulý odečet. desetin = kolik desetin je na měřidle vidět (z tečky displeje).
 * Vrací { stav, sedi, celych } – sedi = navazuje na minulý odečet, celych = kolik číslic textu je před desetinnou čárkou – nebo null.
 */
export function stavZCislic(text, { posledni = null, nejvys = Infinity, desetin = null, nejmin = 4, vychoziDesetin = 0 } = {}) {
  if (/\?/.test(String(text ?? ''))) return null;   // některá číslice se nepoznala
  const t = String(text ?? '').replace(/\D/g, '');
  if (t.length < nejmin) return null;
  const vRozsahu = (x) => posledni != null && x >= Number(posledni) - 1e-9 && x <= nejvys;
  const jako = (cislice, d) => Number(cislice) / 10 ** d;
  if (desetin != null) { const x = jako(t, desetin); return { stav: x, sedi: vRozsahu(x), celych: t.length - desetin }; }
  if (posledni != null) {
    // celé číslo s různým počtem desetin, pak i bez přečtené čárky nebo rámečku navíc na kraji
    for (const [od, do_] of [[0, t.length], [1, t.length], [0, t.length - 1], [1, t.length - 1]]) {
      const c = t.slice(od, do_);
      if (c.length < nejmin) continue;
      for (const d of [vychoziDesetin, 0, 1, 2, 3].filter((x, i, a) => a.indexOf(x) === i && x < c.length - 1)) { const x = jako(c, d); if (vRozsahu(x)) return { stav: x, sedi: true, celych: od + c.length - d }; }
    }
  }
  return { stav: jako(t, vychoziDesetin), sedi: false, celych: t.length - vychoziDesetin };
}

/**
 * Kolečka z js/cteni_kolecek.js → stav: { stav, sedi, jiste } nebo null. Když číslo na minulý odečet nesedí, zkusí se u nejméně
 * jistých číslic druhá možnost (napůl otočené kolečko). jiste = celé kubíky jsou přečtené jistě a číslo sedí; desetiny (červená
 * kolečka, poslední se pořád točí) jisté být nemusí.
 */
export function stavZKolecek(v, k = {}) {
  if (!v) return null;
  const s = stavZCislic(v.text, k);
  if (!s) return null;
  if (s.sedi) return { ...s, jiste: v.cislice.slice(0, s.celych).every((c) => c.p >= 0.8) };
  const slabe = v.cislice.map((c, i) => ({ ...c, i })).filter((c) => c.p2 >= 0.12).sort((a, b) => b.p2 - a.p2).slice(0, 3);
  for (const ktere of [...slabe.map((c) => [c]), ...slabe.flatMap((c, i) => slabe.slice(i + 1).map((d) => [c, d]))]) {
    const t = [...v.text]; for (const c of ktere) t[c.i] = String(c.druha);
    const jine = stavZCislic(t.join(''), k);
    if (jine?.sedi) return { ...jine, jiste: false };
  }
  return { ...s, jiste: false };
}

// ---------- Otočení a rámeček ----------
/** Fotka otočená o krat × 90° po směru hodin. */
export function otocFotku({ rgba, w, h }, krat) {
  const n = ((krat % 4) + 4) % 4;
  if (!n) return { rgba, w, h };
  const z = new Uint32Array(rgba.buffer, rgba.byteOffset, w * h); const [W, H] = n === 2 ? [w, h] : [h, w]; const v = new Uint32Array(w * h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const [X, Y] = n === 1 ? [h - 1 - y, x] : n === 2 ? [w - 1 - x, h - 1 - y] : [y, w - 1 - x];
      v[Y * W + X] = z[y * w + x];
    }
  }
  return { rgba: new Uint8ClampedArray(v.buffer), w: W, h: H };
}

/** Místo { x, y, w, h, uhel } (střed x, y) ve výřezu vw × vh → rámeček na fotce; r = rámeček výřezu, levý horní roh + uhel. */
export function zVyrezu(r, vh, vw, m) {
  const k = r.h / vh; const u = r.uhel || 0; const [dx, dy] = [(m.x - vw / 2) * k, (m.y - vh / 2) * k];
  const cx = r.x + r.w / 2 + dx * Math.cos(u) - dy * Math.sin(u); const cy = r.y + r.h / 2 + dx * Math.sin(u) + dy * Math.cos(u);
  const [w, h] = [m.w * k, m.h * k];
  return { x: cx - w / 2, y: cy - h / 2, w, h, uhel: u + (m.uhel || 0) };
}

// ---------- Celé čtení ----------
const oddych = () => new Promise((ok) => setTimeout(ok, 0));   // ať telefon mezi čtením stihne překreslit obrazovku

/** Která ze dvou čtení je lepší: hlavně ta, co navazuje na minulý odečet, pak jistější. */
const lepsi = (a, b) => !b || (a.sedi ? 4 : 0) + (a.jiste ? 2 : 0) + a.body > (b.sedi ? 4 : 0) + (b.jiste ? 2 : 0) + b.body;

/**
 * Přečte jeden rámeček. druh = 'voda' (kolečka) nebo 'bouda' (displej elektroměru), k = { posledni, nejvys, … } pro stavZCislic,
 * odRuky = rámeček posadil člověk (číslice v něm můžou být různě velké), kolecka = modul js/cteni_kolecek.js (jen pro vodoměr).
 * Vrací { stav, sedi, jiste, body, r } nebo null; r = rámeček přesně kolem přečtených číslic.
 */
export async function ctiRamecek(foto, druh, r, k, { odRuky = false, kolecka } = {}) {
  if (druh === 'bouda') {
    let nej = null;
    for (const uhel of [r.uhel || 0, ...(odRuky ? [(r.uhel || 0) - 0.05, (r.uhel || 0) + 0.05] : [])]) {
      const v = prectiDisplej(vyrezFotky(foto.rgba, foto.w, foto.h, { ...r, uhel }));
      const s = v && stavZCislic(v.text, { ...k, desetin: v.desetin });
      const c = s && { stav: s.stav, sedi: s.sedi, jiste: s.sedi && v.jistota > 0.1, body: Math.min(1, v.jistota), r };
      if (c && lepsi(c, nej)) nej = c;
      if (nej?.jiste) break;
    }
    return nej;
  }
  // Řada se v rámečku nejdřív zkusí najít přesně (i s natočením), pak se přečte celý, jak je
  const { prectiKolecka, VYSKY, VYSKY_RADKU } = kolecka; const mista = []; let nej = null;
  const okno = { ...r, x: r.x - 0.1 * r.w, w: 1.2 * r.w, y: r.y - 0.4 * r.h, h: 1.8 * r.h }; const o = vyrezFotky(foto.rgba, foto.w, foto.h, okno, Math.min(360, 3 * okno.h));
  if (o) for (const q of najdiRadkyCislic(o.rgba, o.w, o.h, { max: 2 })) mista.push({ r: zVyrezu(okno, o.h, o.w, { ...q, x: q.x + q.w / 2, y: q.y + q.h / 2 }), vysky: VYSKY_RADKU, stred: true });
  mista.push({ r, vysky: VYSKY, stred: false });
  for (const m of mista) {
    const s = { ...m.r, x: m.r.x - 1.2 * m.r.h, w: m.r.w + 2.4 * m.r.h };   // o dvě kolečka na každou stranu víc, kraj se snadno mine
    const v = vyrezFotky(foto.rgba, foto.w, foto.h, s, 60);
    const c = v && prectiKolecka(v, m.vysky, { stred: m.stred });
    const z = c && stavZKolecek(c, k);
    if (z) { const o = { stav: z.stav, sedi: z.sedi, jiste: z.jiste, body: Math.min(1, c.skore / 4), r: zVyrezu(s, v.h, v.w, c.rada) }; if (lepsi(o, nej)) nej = o; }
    if (nej?.jiste) break;
    await oddych();
  }
  return nej;
}

/** Řada koleček { krat, f (otočená fotka), r (rámeček) } přečtená tak, jak je, i vzhůru nohama. Vrací lepší čtení nebo null. */
function ctiRadu({ f, krat, r }, k, { prectiKolecka, VYSKY_RADKU }) {
  const s = { ...r, x: r.x - 1.2 * r.h, w: r.w + 2.4 * r.h };   // o dvě kolečka na každou stranu víc, kraj se snadno mine
  const v = vyrezFotky(f.rgba, f.w, f.h, s, 60);
  const cti = (obracene) => {
    const c = v && prectiKolecka(obracene ? otocFotku(v, 2) : v, VYSKY_RADKU, { stred: true });
    const z = c && stavZKolecek(c, k);
    if (!z) return null;
    const misto = obracene ? { ...s, x: f.w - s.x - s.w, y: f.h - s.y - s.h } : s;
    return { stav: z.stav, sedi: z.sedi, jiste: z.jiste, body: Math.min(1, c.skore / 4), text: c.text, skore: c.skore, krat: krat + (obracene ? 2 : 0), r: zVyrezu(misto, v.h, v.w, c.rada) };
  };
  const rovne = cti(false);
  if (rovne?.jiste && /[347]/.test(rovne.text)) return rovne;   // trojka, čtyřka a sedmička vzhůru nohama na číslici nevypadají
  const naruby_ = cti(true);
  if (!rovne || !naruby_) return rovne || naruby_;
  return (naruby_.sedi === rovne.sedi ? naruby_.skore > rovne.skore : naruby_.sedi) ? naruby_ : rovne;
}

/**
 * Celá fotka: najde číslice a přečte je, i když je fotka na boku nebo vzhůru nohama. navic = rámeček, který se zkusí nakonec,
 * jenTak = fotku neotáčet (otočil ji člověk). Vrací { foto (srovnaná), krat (o kolik × 90° se otočila), nej (čtení nebo null) }.
 */
export async function ctiFotku(puvodni, druh, k, { jenTak = false, navic = null, kolecka, zruseno = () => false } = {}) {
  let nej = null;
  if (druh === 'bouda') {
    for (const krat of jenTak ? [0] : [0, 2, 1, 3]) {
      const f = otocFotku(puvodni, krat); const r = najdiDisplej(f.rgba, f.w, f.h);
      const v = r && await ctiRamecek(f, druh, r, k);
      if (v && lepsi(v, nej)) nej = { ...v, krat };
      await oddych();
      if (zruseno()) return null;
      if (nej?.jiste) break;
    }
  } else {
    const rady = [];
    for (const krat of jenTak ? [0] : [0, 1]) { const f = otocFotku(puvodni, krat); for (const r of najdiRadkyCislic(f.rgba, f.w, f.h)) rady.push({ krat, f, r }); await oddych(); }
    rady.sort((a, b) => b.r.h - a.r.h);   // kolečka bývají na měřidle největší číslice; výrobní číslo a popisky jsou menší
    let vetsi = 0;                        // výška řady, kde jsou jasné číslice, ale na minulý odečet nenavazují
    for (const q of rady) {
      const v = ctiRadu(q, k, kolecka);
      await oddych();
      if (zruseno()) return null;
      if (!v) continue;
      if (v.sedi && q.r.h < 0.8 * vetsi) v.jiste = false;   // menší číslice můžou sedět jen náhodou
      if (!v.sedi && v.body > 0.4) vetsi = Math.max(vetsi, q.r.h);
      if (lepsi(v, nej)) nej = v;
      if (nej?.jiste) break;
    }
  }
  if (!nej?.sedi && navic) { const v = await ctiRamecek(puvodni, druh, navic, k, { odRuky: true, kolecka }); if (v && lepsi(v, nej)) nej = { ...v, krat: 0 }; }
  const krat = (nej?.krat || 0) % 4;
  return { foto: otocFotku(puvodni, krat), krat, nej };
}

// ---------- Motohodiny: obrazovka panelu se seznamem čísel ----------
/**
 * Číslo boxu schované v přečtených číslicích: rozsah { od, do } je úzký (minulý odečet a nejvýš 24 hodin za den), takže stačí
 * najít část textu, která do něj padne (na krajích bývá přečtené „h“ nebo rámeček). Vrací { stav, p } nebo null.
 */
export function cisloVRozsahu(cteni, { od, do: do_ }) {
  for (let n = String(do_).length; n >= String(od).length; n -= 1) {
    for (let i = 0; i + n <= cteni.text.length; i += 1) {
      const x = Number(cteni.text.slice(i, i + n));
      if (x >= od && x <= do_) return { stav: x, p: Math.min(...cteni.cislice.slice(i, i + n).map((c) => c.p)) };
    }
  }
  return null;
}

/**
 * Nejlepší sloupec čísel: boxy jdou na obrazovce pod sebou ve stejných rozestupech, takže datum ani jiné číslo, které do
 * rozsahu padne náhodou, do sloupce nezapadne. nalezy = [{ i (pořadí boxu), x, y, h, p, stav }]. Vrací { radky, misto(i) } nebo null.
 */
function sloupecCisel(nalezy, pocet) {
  let nej = null;
  for (const a of nalezy) {
    for (const b of nalezy) {
      const n = b.i - a.i; const [dx, dy] = [(b.x - a.x) / n, (b.y - a.y) / n];
      if (n < 1 || dy < 0.9 * a.h || Math.abs(dx) > 0.35 * dy || Math.abs(b.h - a.h) > 0.45 * a.h) continue;
      const misto = (i) => ({ x: a.x + dx * (i - a.i), y: a.y + dy * (i - a.i) }); const radky = [];
      for (let i = 0; i < pocet; i += 1) {
        const m = misto(i);
        const c = nalezy.filter((q) => q.i === i && Math.abs(q.y - m.y) < 0.22 * dy && Math.abs(q.x - m.x) < Math.max(1.6 * q.h, 0.3 * dy)).sort((q, r) => r.p - q.p)[0];
        if (c) radky.push(c);
      }
      const body = radky.length + radky.reduce((s, q) => s + q.p, 0) / 10;
      if (!nej || body > nej.body) nej = { body, radky, misto };
    }
  }
  return nej;
}

/**
 * Fotka obrazovky s motohodinami: přečte čísla a přiřadí je boxům podle rozsahů [{ box, od, do }] (v pořadí, jak jdou na
 * obrazovce pod sebou). Co se nenašlo, zkusí přečíst tam, kde má podle ostatních být. Vrací { krat, foto, cisla: { box1:
 * { stav, jiste } } }; zruseno() → null.
 */
export async function ctiMotohodiny(puvodni, { rozsahy, kolecka, zruseno = () => false }) {
  const { prectiKolecka, VYSKY_RADKU } = kolecka; let nej = null;
  const precti = (f, r, vysky) => prectiKolecka(vyrezFotky(f.rgba, f.w, f.h, { ...r, x: r.x - 0.5 * r.h, w: r.w + r.h }, 60), vysky, { stred: true });
  for (const krat of [0, 1, 3, 2]) {
    const f = otocFotku(puvodni, krat); const nalezy = []; const stred = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
    for (const r of najdiRadkyCislic(f.rgba, f.w, f.h, { max: 30, rozmer: 1600, okoli: [[10, 0.35], [20, 0.6]] }).filter((q) => q.n <= 8)) {
      await oddych();
      if (zruseno()) return null;
      const c = precti(f, r, [0.5, 0.6]);
      if (c) rozsahy.forEach((q, i) => { const x = cisloVRozsahu(c, q); if (x) nalezy.push({ ...x, ...stred(r), i, w: r.w, h: r.h, uhel: r.uhel }); });
    }
    const s = sloupecCisel(nalezy, rozsahy.length); const cisla = {};
    if (s && s.radky.length >= 2) {
      for (const q of s.radky) cisla[rozsahy[q.i].box] = { stav: q.stav, jiste: q.p >= 0.8 };
      const vzor = [...s.radky].sort((a, b) => a.w - b.w)[s.radky.length >> 1];
      for (let i = 0; i < rozsahy.length; i += 1) {
        if (rozsahy[i].box in cisla) continue;
        const m = s.misto(i); const c = precti(f, { x: m.x - vzor.w / 2, y: m.y - vzor.h / 2, w: vzor.w, h: vzor.h, uhel: vzor.uhel }, VYSKY_RADKU); const x = c && cisloVRozsahu(c, rozsahy[i]);
        if (x) cisla[rozsahy[i].box] = { stav: x.stav, jiste: x.p >= 0.8 };
        await oddych();
        if (zruseno()) return null;
      }
    }
    const n = Object.keys(cisla).length;
    if (!nej || n > Object.keys(nej.cisla).length) nej = { krat, foto: f, cisla };
    if (n >= Math.min(3, rozsahy.length)) break;   // fotka je takhle správně
  }
  return nej;
}
