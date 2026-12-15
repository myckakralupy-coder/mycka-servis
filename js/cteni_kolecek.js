// Čtení číselných koleček (vodoměr) z výřezu fotky: malá síť projede výřez oknem 28 × 20 bodů a u každého místa řekne, která
// číslice tam je, nebo že tam žádná není. Z toho se složí řada číslic v pravidelných rozestupech. Běží v telefonu i bez
// signálu, nic se nikam neposílá. Síť se učila na kreslených kolečkách (scripts/sit_cislic.py), váhy jsou v js/cislice_sit.js.
import { VRSTVY, VAHY } from './cislice_sit.js';
import { naSedou } from './cteni_panelu.js';

const [H, W, V] = [28, 20, 20];   // okno a výška číslice v něm
let sit = null;
function vahy() {
  if (sit) return sit;
  const bajty = Uint8Array.from(atob(VAHY), (z) => z.charCodeAt(0)); const cela = new Int8Array(bajty.buffer); sit = {};
  let od = 0;
  for (const [jmeno, tvar, cisla] of VRSTVY) {
    if (!'cd'.includes(jmeno[0])) { sit[jmeno] = Float32Array.from(cisla); continue; }
    const n = tvar.reduce((a, b) => a * b, 1); const k = cisla.length; const v = new Float32Array(n);
    for (let i = 0; i < n; i += 1) v[i] = cela[od + i] * cisla[i % k];
    sit[jmeno] = v; od += n;
  }
  return sit;
}

/** Konvoluce bez okrajů + ReLU; x má tvar výška × šířka × kanály. */
function konvoluce(x, h, w, k, vaha, posun, r, krok, ven) {
  const K = posun.length; const vh = Math.floor((h - r) / krok) + 1; const vw = Math.floor((w - r) / krok) + 1;
  for (let y = 0, o = 0; y < vh; y += 1) {
    for (let a = 0; a < vw; a += 1, o += K) {
      for (let c = 0; c < K; c += 1) ven[o + c] = posun[c];
      for (let i = 0; i < r; i += 1) {
        for (let j = 0; j < r; j += 1) {
          let p = ((y * krok + i) * w + a * krok + j) * k; let q = (i * r + j) * k * K;
          for (let z = 0; z < k; z += 1, p += 1, q += K) { const v = x[p]; if (v !== 0) for (let c = 0; c < K; c += 1) ven[o + c] += v * vaha[q + c]; }
        }
      }
      for (let c = 0; c < K; c += 1) if (ven[o + c] < 0) ven[o + c] = 0;
    }
  }
  return ven;
}
const [A0, A1, A2, A3, A4] = [new Float32Array(H * W), new Float32Array(12 * 8 * 10), new Float32Array(10 * 6 * 20), new Float32Array(4 * 2 * 32), new Float32Array(40)];

/** Co je v okně se středem cx, cy: 11 pravděpodobností (0–9 a „nic“) do ven od indexu od. */
export function poznejOkno(s, w, h, cx, cy, ven = new Float32Array(11), od = 0) {
  const n = vahy(); const x0 = cx - W / 2; const y0 = cy - H / 2; const xa = Math.floor(x0); const ya = Math.floor(y0); const [fx, fy] = [x0 - xa, y0 - ya];
  let m = 0;
  for (let y = 0, i = 0; y < H; y += 1) {
    const r1 = Math.max(0, Math.min(h - 1, ya + y)) * w; const r2 = Math.max(0, Math.min(h - 1, ya + y + 1)) * w;
    for (let x = 0; x < W; x += 1, i += 1) {
      const c1 = Math.max(0, Math.min(w - 1, xa + x)); const c2 = Math.max(0, Math.min(w - 1, xa + x + 1));
      const v = (s[r1 + c1] * (1 - fx) + s[r1 + c2] * fx) * (1 - fy) + (s[r2 + c1] * (1 - fx) + s[r2 + c2] * fx) * fy;
      A0[i] = v; m += v;
    }
  }
  m /= A0.length; let o = 0;
  for (let i = 0; i < A0.length; i += 1) { A0[i] -= m; o += A0[i] * A0[i]; }
  o = Math.sqrt(o / A0.length);
  if (o < 3) { ven.fill(0, od, od + 10); ven[od + 10] = 1; return ven; }   // jednolitá plocha
  for (let i = 0; i < A0.length; i += 1) A0[i] /= o + 6;
  konvoluce(A0, H, W, 1, n.c1, n.b1, 5, 2, A1); konvoluce(A1, 12, 8, 10, n.c2, n.b2, 3, 1, A2); konvoluce(A2, 10, 6, 20, n.c3, n.b3, 3, 2, A3);
  A4.set(n.e1);
  for (let i = 0; i < A3.length; i += 1) { const v = A3[i]; if (v !== 0) for (let j = 0, q = i * 40; j < 40; j += 1, q += 1) A4[j] += v * n.d1[q]; }
  let nej = -Infinity;
  for (let c = 0; c < 11; c += 1) { let v = n.e2[c]; for (let j = 0; j < 40; j += 1) if (A4[j] > 0) v += A4[j] * n.d2[j * 11 + c]; ven[od + c] = v; if (v > nej) nej = v; }
  let suma = 0;
  for (let c = 0; c < 11; c += 1) { ven[od + c] = Math.exp(ven[od + c] - nej); suma += ven[od + c]; }
  for (let c = 0; c < 11; c += 1) ven[od + c] /= suma;
  return ven;
}

/** Zmenšený nebo zvětšený šedý obraz (průměr při zmenšení, jinak lineárně). */
function zmen(s, w, h, k) {
  const nw = Math.max(1, Math.round(w * k)); const nh = Math.max(1, Math.round(h * k)); const v = new Float32Array(nw * nh); const n = Math.max(1, Math.min(6, Math.round(1.4 / k)));
  for (let y = 0; y < nh; y += 1) {
    for (let x = 0; x < nw; x += 1) {
      let c = 0;
      for (let b = 0; b < n; b += 1) {
        const fy = Math.max(0, Math.min(h - 1.001, ((y + (b + 0.5) / n) * h) / nh - 0.5)); const ya = Math.floor(fy); const py = fy - ya;
        for (let a = 0; a < n; a += 1) {
          const fx = Math.max(0, Math.min(w - 1.001, ((x + (a + 0.5) / n) * w) / nw - 0.5)); const xa = Math.floor(fx); const px = fx - xa; const i = ya * w + xa;
          c += (s[i] * (1 - px) + s[i + 1] * px) * (1 - py) + (s[i + w] * (1 - px) + s[i + w + 1] * px) * py;
        }
      }
      v[y * nw + x] = c / (n * n);
    }
  }
  return { s: v, w: nw, h: nh };
}

export const VYSKY = [0.36, 0.43, 0.52, 0.62, 0.74, 0.88];   // výška číslice proti výšce výřezu (rámeček od ruky)
export const VYSKY_RADKU = [0.41, 0.48, 0.57, 0.67];         // výřez z najdiRadkyCislic je na číslice už zhruba napasovaný
const KROK_X = 3; const KROK_Y = 4;
/** Jak moc okno vypadá na číslici: logaritmus poměru nejlepší číslice proti „nic“, oříznutý. */
const dukaz = (P, o) => { let a = 0; for (let c = 0; c < 10; c += 1) if (P[o + c] > a) a = P[o + c]; return Math.max(-4, Math.min(4, Math.log((a + 1e-4) / (P[o + 10] + 1e-4)))); };

/** Nejlepší řada v mřížce důkazů jednoho měřítka: rozteč, začátek, počet a sklon. */
function najdiRadu(D, nx, ny, sirka) {
  let nej = null;
  for (const sklon of [0, 0.04, -0.04, 0.08, -0.08, 0.13, -0.13]) {
    for (let y0 = 0; y0 < ny; y0 += 1) {
      for (let p = 10; p <= 36; p += 0.5) {
        for (let f = 0; f < p; f += 1.5) {
          let soucet = 0; let od = 0; let i = 0;
          for (let x = f; x < sirka; x += p, i += 1) {
            const ix = Math.round(x / KROK_X); const iy = Math.round(y0 + ((x - sirka / 2) * sklon) / KROK_Y);
            const d = ix < nx && iy >= 0 && iy < ny ? D[iy * nx + ix] : -4;
            if (soucet <= 0) { soucet = 0; od = i; }
            soucet += d;
            const n = i - od + 1;
            if (n >= 4 && n <= 10 && d > 0 && (!nej || soucet > nej.soucet)) nej = { soucet, p, x: f + od * p, n, sklon, y: y0 };
          }
        }
      }
    }
  }
  return nej;
}

/**
 * Přečte řadu koleček z výřezu { rgba, w, h } (výřez je srovnaný, řada zhruba vodorovně). Vrací null, nebo
 * { text, cislice: [{ c, p, druha, p2 }], skore, rada } – c = číslice, p = jistota 0–1, druha = druhá možnost s jistotou p2,
 * rada = kde ve výřezu číslice jsou { x, y (střed), w, h, uhel }. stred = řada je jistě uprostřed výšky, jinde se nehledá.
 */
export function prectiKolecka(vyrez, vysky = VYSKY, { stred = false } = {}) {
  if (!vyrez || vyrez.h < 12) return null;
  const s = naSedou(vyrez.rgba, vyrez.w, vyrez.h); const kandidati = [];
  for (const f of vysky) {
    const m = zmen(s, vyrez.w, vyrez.h, V / (f * vyrez.h));
    if (m.w > 900) continue;
    const nx = Math.floor((m.w - 1) / KROK_X) + 1; const y1 = stred ? Math.max(m.h / 2 - KROK_Y, 0) : Math.min(V * 0.45, m.h / 2); const ny = stred ? 3 : Math.max(1, Math.floor((m.h - 2 * y1) / KROK_Y) + 1);
    const D = new Float32Array(nx * ny); const P = new Float32Array(11);
    for (let j = 0; j < ny; j += 1) for (let i = 0; i < nx; i += 1) D[j * nx + i] = dukaz(poznejOkno(m.s, m.w, m.h, i * KROK_X, y1 + j * KROK_Y, P), 0);
    const r = najdiRadu(D, nx, ny, m.w);
    if (r) kandidati.push({ ...r, m, f, y: y1 + r.y * KROK_Y });
  }
  let nej = null;
  for (const k of kandidati.sort((a, b) => b.soucet - a.soucet).slice(0, 3)) {
    const v = dopresni(k, s, vyrez.w, vyrez.h); if (v && (!nej || v.skore > nej.skore)) nej = v;
    if (nej && nej.cislice.every((c) => c.p > 0.85)) break;   // jistější to být nemůže
  }
  return nej;
}

/** Řada z mřížky → přesné měřítko a místa číslic, pak čtení: u každé číslice se zprůměruje několik pohledů kousek vedle sebe. */
function dopresni(k, s, w, h) {
  const P = new Float32Array(11); const obrazy = new Map();
  const obraz = (f) => { if (!obrazy.has(f)) obrazy.set(f, zmen(s, w, h, V / (f * h))); return obrazy.get(f); };
  obrazy.set(k.f, k.m);
  // Místa v bodech výřezu, ať jde měřítko měnit
  const z0 = k.m.w / w; let f = k.f;
  let mista = Array.from({ length: k.n }, (_, i) => { const x = k.x + i * k.p; return { x: x / z0, y: (k.y + (x - k.m.w / 2) * k.sklon) / z0 }; });
  const srovnej = () => {   // těžiště míst, kde je číslice nejjistější, proložená přímkou s pravidelnými rozestupy
    const m = obraz(f); const z = m.w / w;
    const dal = mista.map(({ x, y }) => {
      let [sx, sy, sv] = [0, 0, 0];
      for (let dy = -3.5; dy <= 3.5; dy += 3.5) for (let dx = -2.5; dx <= 2.5; dx += 2.5) { poznejOkno(m.s, m.w, m.h, x * z + dx, y * z + dy, P); const v = (1 - P[10]) ** 2; sx += v * dx; sy += v * dy; sv += v; }
      return sv > 0.3 ? { x: x + sx / sv / z, y: y + sy / sv / z, v: sv } : { x, y, v: 0.05 };
    });
    const suma = dal.reduce((a, d) => a + d.v, 0); const mi = dal.reduce((a, d, i) => a + i * d.v, 0) / suma;
    const primka = (c) => {
      const mc = dal.reduce((a, d) => a + d[c] * d.v, 0) / suma; let [q, r] = [0, 0];
      dal.forEach((d, i) => { q += d.v * (i - mi) * (d[c] - mc); r += d.v * (i - mi) ** 2; });
      return (i) => mc + (r ? q / r : 0) * (i - mi);
    };
    const [fx, fy] = [primka('x'), primka('y')]; mista = mista.map((_, i) => ({ x: fx(i), y: fy(i) }));
  };
  srovnej();
  let nejlepsi = -1;
  for (const q of [0.82, 0.88, 0.94, 1, 1.07, 1.14, 1.22]) {   // výška číslic přesněji, než jdou kroky mřížky
    const m = obraz(k.f * q); const z = m.w / w; let soucet = 0;
    for (const { x, y } of mista) for (const [dx, dy] of [[0, 0], [1.5, 2], [-1.5, -2]]) { poznejOkno(m.s, m.w, m.h, x * z + dx, y * z + dy, P); let a = 0; for (let c = 0; c < 10; c += 1) if (P[c] > a) a = P[c]; soucet += a; }
    if (soucet > nejlepsi) { nejlepsi = soucet; f = k.f * q; }
  }
  srovnej();
  const m = obraz(f); const z = m.w / w;
  const cti = ({ x, y }) => {
    const L = new Float32Array(11); let n = 0;
    for (const [dx, dy, vaha] of [[0, 0, 2], [1, 0, 1], [-1, 0, 1], [0, 1.5, 1], [0, -1.5, 1], [1.5, 2, 0.5], [-1.5, 2, 0.5], [1.5, -2, 0.5], [-1.5, -2, 0.5]]) { poznejOkno(m.s, m.w, m.h, x * z + dx, y * z + dy, P); for (let c = 0; c < 11; c += 1) L[c] += P[c] * vaha; n += vaha; }
    for (let c = 0; c < 11; c += 1) L[c] /= n;
    const poradi = [...L.slice(0, 10)].map((p, c) => ({ p, c })).sort((a, b) => b.p - a.p);
    return { c: poradi[0].c, p: poradi[0].p, druha: poradi[1].c, p2: poradi[1].p, nic: L[10] };
  };
  let cislice = mista.map(cti);
  // Přidat kolečka na krajích, která mřížka minula, a ubrat kraje, kde nic není
  const krok = { x: mista[1].x - mista[0].x, y: mista[1].y - mista[0].y };
  for (const smer of [-1, 1]) {
    while (cislice.length < 10) {
      const a = smer < 0 ? mista[0] : mista[mista.length - 1]; const b = { x: a.x + smer * krok.x, y: a.y + smer * krok.y };
      if (b.x < 0.1 * f * h || b.x > w - 0.1 * f * h) break;
      let c = cti(b);
      if (c.p < 0.6 && smer > 0 && !cislice[cislice.length - 1].tocise) {   // poslední kolečko se pořád točí: číslice je kus nad nebo pod
        let nej = null;
        for (const dy of [-5, 5, -8, 8, -11, 11, -14, 14]) { const e = cti({ x: b.x, y: b.y + dy / z }); if (e.p > 0.7 && (!nej || e.p > nej.p)) nej = e; }
        if (nej) c = { ...nej, p: nej.p * 0.7, tocise: true };
      }
      if (c.p < (c.tocise ? 0.45 : 0.6)) break;
      if (smer < 0) { mista.unshift(b); cislice.unshift(c); } else { mista.push(b); cislice.push(c); }
    }
  }
  while (cislice.length && cislice[0].nic > 0.6) { cislice = cislice.slice(1); mista = mista.slice(1); }
  while (cislice.length && cislice[cislice.length - 1].nic > 0.6) { cislice = cislice.slice(0, -1); mista = mista.slice(0, -1); }
  if (cislice.length < 4) return null;
  const [a, b] = [mista[0], mista[mista.length - 1]]; const delka = Math.hypot(b.x - a.x, b.y - a.y); const roztec = delka / (mista.length - 1);
  return {
    text: cislice.map((c) => c.c).join(''), cislice, skore: cislice.reduce((x, c) => x + c.p - 0.5, 0),
    rada: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, w: delka + roztec * 1.3, h: f * h * 1.6, uhel: Math.atan2(b.y - a.y, b.x - a.x) },
  };
}
