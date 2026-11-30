// Čtení čísel z fotky panelu myčky Ehrle bez AI – čisté výpočty nad pixely (bez prohlížeče, testy tests/test_cteni.mjs).
// Postup ověřený v Pythonu (scripts/ocr_panel.py) přepsaný do JS:
//   1. rámečky = světlé obdélníkové obrysy (práh jasu → souvislé oblasti → tvar rámečku),
//   2. rámečky se seřadí do řádků tabulky (i když je fotka trochu nakřivo),
//   3. v rámečku zůstanou jen jasné souvislé tvary výšky číslice – ty pak čte Tesseract jako jeden řádek číslic.
// Kontrola: číslo ≈ průměr za den × počet dní (panel ukazuje i průměry), u TOTAL dny po resetu.

/** RGBA (z canvasu) → jas 0–255. */
export function naSedou(rgba, w, h) {
  const s = new Uint8Array(w * h);
  for (let i = 0, j = 0; i < s.length; i += 1, j += 4) s[i] = (rgba[j] * 77 + rgba[j + 1] * 150 + rgba[j + 2] * 29) >> 8;
  return s;
}

/** Souvislé oblasti jedniček v bin (8 sousedů). Vrací { stitky, oblasti } – oblasti[i] = { id, x0, y0, x1, y1, w, h, n }. */
export function oznacOblasti(bin, w, h) {
  const stitky = new Int32Array(w * h);
  const zasobnik = new Int32Array(w * h);
  const oblasti = [];
  let id = 0;
  for (let i = 0; i < bin.length; i += 1) {
    if (!bin[i] || stitky[i]) continue;
    id += 1;
    let x0 = w; let y0 = h; let x1 = -1; let y1 = -1; let n = 0; let sp = 0;
    zasobnik[sp++] = i;
    stitky[i] = id;
    while (sp) {
      const p = zasobnik[--sp];
      const py = (p / w) | 0;
      const px = p - py * w;
      n += 1;
      if (px < x0) x0 = px;
      if (px > x1) x1 = px;
      if (py < y0) y0 = py;
      if (py > y1) y1 = py;
      const ya = py > 0 ? py - 1 : py;
      const yb = py < h - 1 ? py + 1 : py;
      const xa = px > 0 ? px - 1 : px;
      const xb = px < w - 1 ? px + 1 : px;
      for (let ny = ya; ny <= yb; ny += 1) {
        for (let nx = xa; nx <= xb; nx += 1) {
          const q = ny * w + nx;
          if (bin[q] && !stitky[q]) { stitky[q] = id; zasobnik[sp++] = q; }
        }
      }
    }
    oblasti.push({ id, x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1, n });
  }
  return { stitky, oblasti };
}

// Má oblast tvar rámečku? (i na fotce trochu nakřivo)
// Krajní sloupce: čára přes velkou část výšky. Vnitřní sloupce: čára nahoře a dole, mezi nimi prázdno
// (číslice uvnitř jsou jiné oblasti).
function jeObrys(stitky, w, o) {
  const pas = Math.max(2, Math.round(o.w * 0.06));
  const rozsah = (xa, xb) => {
    let ya = -1; let yb = -1;
    for (let y = o.y0; y <= o.y1; y += 1) {
      for (let x = xa; x <= xb; x += 1) if (stitky[y * w + x] === o.id) { if (ya < 0) ya = y; yb = y; break; }
    }
    return ya < 0 ? 0 : yb - ya + 1;
  };
  if (rozsah(o.x0, o.x0 + pas) < 0.3 * o.h || rozsah(o.x1 - pas, o.x1) < 0.3 * o.h) return false;
  let prstenu = 0;
  for (const f of [0.12, 0.25, 0.37, 0.5, 0.63, 0.75, 0.88]) {
    const x = Math.round(o.x0 + f * (o.w - 1));
    let n = 0; let ya = -1; let yb = -1;
    for (let y = o.y0; y <= o.y1; y += 1) if (stitky[y * w + x] === o.id) { n += 1; if (ya < 0) ya = y; yb = y; }
    const rozpeti = yb - ya + 1;
    if (n >= 2 && rozpeti >= 0.3 * o.h && n <= 0.5 * rozpeti) prstenu += 1;
  }
  return prstenu >= 4;
}

// Svislé čáry obrysu (levý a pravý okraj, u spojených rámečků i přepážky mezi nimi): sloupce, kde oblast
// vyplňuje skoro celé svoje svislé rozpětí. Bere se i sousední sloupec, ať čáru najde i na fotce nakřivo.
function svisleCary(stitky, w, o) {
  const cary = [];
  let zacatek = -1;
  const je = (x, y) => x >= o.x0 && x <= o.x1 && stitky[y * w + x] === o.id;
  for (let x = o.x0; x <= o.x1 + 1; x += 1) {
    let cara = false;
    if (x <= o.x1) {
      let n = 0; let ya = -1; let yb = -1;
      for (let y = o.y0; y <= o.y1; y += 1) {
        if (je(x - 1, y) || je(x, y) || je(x + 1, y)) { n += 1; if (ya < 0) ya = y; yb = y; }
      }
      const rozpeti = yb - ya + 1;
      cara = ya >= 0 && rozpeti >= 0.3 * o.h && n >= 0.75 * rozpeti;
    }
    if (cara && zacatek < 0) zacatek = x;
    if (!cara && zacatek >= 0) { cary.push([zacatek, x - 1]); zacatek = -1; }
  }
  return cary;
}

// Horní okraj části oblasti mezi xa a xb: skutečná výška a sklon (fotka nakřivo → každý rámeček je jinak vysoko).
function geometrie(stitky, w, o, xa, xb) {
  let ya = -1; let yb = -1;
  for (let y = o.y0; y <= o.y1; y += 1) {
    for (let x = xa; x <= xb; x += 1) if (stitky[y * w + x] === o.id) { if (ya < 0) ya = y; yb = y; break; }
  }
  if (ya < 0) { ya = o.y0; yb = o.y1; }
  const horni = (x) => { for (let y = ya; y <= yb; y += 1) if (stitky[y * w + x] === o.id) return y; return null; };
  const x1 = Math.round(xa + 0.2 * (xb - xa));
  const x2 = Math.round(xa + 0.8 * (xb - xa));
  const y1 = horni(x1);
  const y2 = horni(x2);
  const sklon = y1 != null && y2 != null && x2 > x1 ? (y2 - y1) / (x2 - x1) : 0;
  return { ya, yb, sklon };
}

/**
 * Rámečky tabulek na fotce: světlé obdélníkové obrysy rozumné velikosti.
 * Rámečky, které se dotýkají (řádek DATE OF RESET), se rozdělí podle svislých přepážek.
 * Vrací [{ x, y, w, h, sklon, vh }] seřazené shora dolů (vh = výška rámečku bez vlivu sklonu fotky).
 */
export function najdiRamecky(seda, w, h, prah = 170) {
  const bin = new Uint8Array(w * h);
  for (let i = 0; i < bin.length; i += 1) bin[i] = seda[i] >= prah ? 1 : 0;
  const { stitky, oblasti } = oznacOblasti(bin, w, h);
  const kratsi = Math.min(w, h);
  const minV = Math.max(10, kratsi * 0.016);
  const maxV = kratsi * 0.2;
  const out = [];
  const pridej = (o, xa, xb) => {
    const g = geometrie(stitky, w, o, xa, xb);
    const sirka = xb - xa + 1;
    const vyska = g.yb - g.ya + 1;
    const vh = Math.max(4, vyska - sirka * Math.abs(g.sklon));
    if (sirka >= vh * 1.3) out.push({ x: xa, y: g.ya, w: sirka, h: vyska, sklon: g.sklon, vh });
  };
  for (const o of oblasti) {
    if (o.h < minV || o.h > maxV) continue;
    if (o.w < o.h * 1.2 || o.w > o.h * 40) continue;
    if (o.n > o.w * o.h * 0.45) continue; // plná plocha (tlačítko, odlesk), ne obrys
    if (!jeObrys(stitky, w, o)) continue;
    const cary = svisleCary(stitky, w, o);
    if (cary.length >= 3) {
      for (let i = 0; i + 1 < cary.length; i += 1) pridej(o, cary[i][0], cary[i + 1][1]);
    } else pridej(o, o.x0, o.x1);
  }
  return out.filter((f) => f.w <= f.vh * 16).sort((a, b) => a.y - b.y || a.x - b.x);
}

const median = (pole) => {
  if (!pole.length) return null;
  const s = [...pole].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

/**
 * Rozložení panelu Ekonomika → TOTAL z nalezených rámečků:
 * vlevo ACTUAL (24 H, WEEK, MONTH, YEAR, TOTAL), vpravo ACTUAL AVERAGE PER DAY (WEEK…TOTAL), dole DATE OF RESET a DAYS AFTER RESET.
 * Vrací { hodnoty: { h24, tyden, mesic, rok, celkem }, prumery: { tyden, mesic, rok, celkem }, reset, dniPoResetu,
 *         tabulka: { x0, x1, y0 }, sklon, vyska } – rámečky { x, y, w, h, vh } nebo null. Null, když tabulku nepozná.
 */
export function rozlozeniPanelu(ramecky) {
  if (!ramecky || ramecky.length < 4) return null;
  const vys = (f) => f.vh ?? f.h;
  const H = median(ramecky.map(vys));
  const r = ramecky.filter((f) => vys(f) >= H * 0.6 && vys(f) <= H * 1.7).map((f) => ({ ...f, vh: vys(f), cx: f.x + f.w / 2, cy: f.y + f.h / 2 }));
  // Sklon fotky: medián sklonu horních okrajů dlouhých rámečků.
  const sklon = median(r.filter((f) => f.w >= 3 * H && Number.isFinite(f.sklon)).map((f) => f.sklon)) ?? 0;
  for (const f of r) f.yr = f.cy - sklon * f.cx;
  // Řádky podle srovnané výšky
  r.sort((x, y) => x.yr - y.yr);
  const radky = [];
  for (const f of r) {
    const posl = radky[radky.length - 1];
    if (posl && f.yr - posl.yr < 0.5 * H) {
      posl.prvky.push(f);
      posl.yr = posl.prvky.reduce((s, x) => s + x.yr, 0) / posl.prvky.length;
    } else radky.push({ yr: f.yr, prvky: [f] });
  }
  for (const rd of radky) rd.prvky.sort((x, y) => x.cx - y.cx);
  const siroky = (f) => f.w >= 7 * H; // hlavičky ACTUAL / AVERAGE a datum resetu
  const hodnotovy = (f) => f.w >= 3.6 * H && f.w < 7 * H; // číslo (24 H … TOTAL) nebo průměr
  const nejsirsi = (pole) => pole.reduce((x, y) => (!x || y.w > x.w ? y : x), null);
  // Hlavička: první řádek se dvěma širokými rámečky (ACTUAL a ACTUAL AVERAGE PER DAY)
  const iHlavicky = radky.findIndex((rd) => rd.prvky.filter(siroky).length >= 2);
  // Řádek resetu: nejnižší řádek se širokým rámečkem pod hlavičkou
  let iResetu = -1;
  for (let i = radky.length - 1; i > iHlavicky; i -= 1) {
    if (radky[i].prvky.some(siroky)) { iResetu = i; break; }
  }
  // Dělicí čára mezi levou a pravou tabulkou
  let deleni = null;
  if (iHlavicky >= 0) {
    const s = radky[iHlavicky].prvky.filter(siroky);
    deleni = (s[0].x + s[0].w + s[s.length - 1].x) / 2;
  } else {
    // bez hlavičky: největší vodorovná mezera mezi středy rámečků v datových řádcích
    const xs = r.filter((f) => !siroky(f)).map((f) => f.cx - sklon * 0).sort((x, y) => x - y);
    let nej = 0;
    for (let i = 1; i < xs.length; i += 1) if (xs[i] - xs[i - 1] > nej) { nej = xs[i] - xs[i - 1]; deleni = (xs[i] + xs[i - 1]) / 2; }
  }
  if (deleni == null) return null;
  const od = iHlavicky >= 0 ? iHlavicky + 1 : 0;
  const po = iResetu >= 0 ? iResetu : radky.length;
  const datove = [];
  const vTabulce = [];
  for (let i = od; i < po; i += 1) {
    const prvky = radky[i].prvky;
    if (prvky.some(siroky)) continue;
    const hodnota = nejsirsi(prvky.filter((f) => f.cx < deleni && hodnotovy(f)));
    const prumer = nejsirsi(prvky.filter((f) => f.cx > deleni && hodnotovy(f)));
    if (hodnota || prumer) { datove.push({ hodnota, prumer }); vTabulce.push(...prvky); }
  }
  if (!datove.length) return null;
  // 24 H je jediný řádek bez průměru a je nahoře. Pak WEEK, MONTH, YEAR, TOTAL.
  let rady = datove;
  let h24 = null;
  if (rady.length >= 5 || (rady[0].hodnota && !rady[0].prumer)) { h24 = rady[0].hodnota; rady = rady.slice(1); }
  rady = rady.slice(-4);
  const obdobi = ['tyden', 'mesic', 'rok', 'celkem'];
  const posun = 4 - rady.length;
  const hodnoty = { h24, tyden: null, mesic: null, rok: null, celkem: null };
  const prumery = { tyden: null, mesic: null, rok: null, celkem: null };
  rady.forEach((rd, i) => { hodnoty[obdobi[i + posun]] = rd.hodnota; prumery[obdobi[i + posun]] = rd.prumer; });
  let reset = null;
  let dniPoResetu = null;
  if (iResetu >= 0) {
    const prvky = radky[iResetu].prvky;
    reset = nejsirsi(prvky.filter(siroky));
    const vpravoOdData = prvky.filter((f) => reset && f.x > reset.x + reset.w * 0.9 && f.w < 3.6 * H);
    dniPoResetu = vpravoOdData.length ? vpravoOdData[vpravoOdData.length - 1] : null;
  }
  // Rozsah tabulky pro hledání zelené záložky nad ní
  const hlavicky = iHlavicky >= 0 ? radky[iHlavicky].prvky : [];
  const vse = [...hlavicky, ...vTabulce];
  const levy = vse.reduce((x, y) => (y.x < x.x ? y : x));
  const pravy = vse.reduce((x, y) => (y.x + y.w > x.x + x.w ? y : x));
  const horni = hlavicky.length ? hlavicky.reduce((x, y) => (y.yr < x.yr ? y : x)) : null;
  const tabulka = {
    x0: levy.x,
    x1: pravy.x + pravy.w,
    // horní okraj tabulky na jejím levém kraji (záložky jsou těsně nad ní)
    y0: horni ? horni.y + sklon * (levy.x - horni.x) : Math.min(...vTabulce.map((f) => f.y + sklon * (levy.x - f.x))) - 1.3 * H,
  };
  const bez = (f) => (f ? { x: f.x, y: f.y, w: f.w, h: f.h, vh: f.vh } : null);
  const mapuj = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, bez(v)]));
  return { hodnoty: mapuj(hodnoty), prumery: mapuj(prumery), reset: bez(reset), dniPoResetu: bez(dniPoResetu), tabulka, sklon, vyska: H };
}

/** Kolik čísel rozložení našlo (hodnoty + průměry). */
export function pocetPoli(rozlozeni) {
  if (!rozlozeni) return 0;
  return Object.values(rozlozeni.hodnoty).filter(Boolean).length + Object.values(rozlozeni.prumery).filter(Boolean).length;
}

// Jas v bodě (x, y) s dopočtem mezi pixely.
function jasMezi(seda, w, h, x, y) {
  const fx0 = x - 0.5;
  const fy0 = y - 0.5;
  const x0 = Math.floor(fx0);
  const y0 = Math.floor(fy0);
  const fx = fx0 - x0;
  const fy = fy0 - y0;
  const xa = x0 < 0 ? 0 : x0 >= w ? w - 1 : x0;
  const xb = x0 + 1 < 0 ? 0 : x0 + 1 >= w ? w - 1 : x0 + 1;
  const ya = y0 < 0 ? 0 : y0 >= h ? h - 1 : y0;
  const yb = y0 + 1 < 0 ? 0 : y0 + 1 >= h ? h - 1 : y0 + 1;
  const horni = seda[ya * w + xa] * (1 - fx) + seda[ya * w + xb] * fx;
  const dolni = seda[yb * w + xa] * (1 - fx) + seda[yb * w + xb] * fx;
  return horni * (1 - fy) + dolni * fy;
}

/**
 * Výřez jednoho rámečku: srovnaný (fotka nakřivo), bez okraje rámečku a zvětšený tak, aby měl asi cilVyska pixelů.
 * Vrací { vyrez (jas), w, h, p99, minPlocha } nebo null, když je rámeček moc malý.
 */
export function vyrezRamecku(seda, w, h, r, { sklon = 0, cilVyska = 72 } = {}) {
  const uhel = Math.atan(sklon || 0);
  const cos = Math.cos(uhel);
  const sin = Math.sin(uhel);
  const vyska = r.vh ?? r.h;
  const sirka = Math.max(8, (r.w - vyska * Math.abs(sin)) / cos);
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  const okrajY = Math.max(2, vyska * 0.15);
  const okrajX = Math.max(3, vyska * 0.21);
  const vw = sirka - 2 * okrajX;
  const vv = vyska - 2 * okrajY;
  if (vw < 8 || vv < 6) return null;
  const k = Math.max(1, cilVyska / vv);
  const cw = Math.round(vw * k);
  const ch = Math.round(vv * k);
  const vyrez = new Uint8Array(cw * ch);
  for (let v = 0; v < ch; v += 1) {
    const dv = (v + 0.5) / k - vv / 2;
    for (let u = 0; u < cw; u += 1) {
      const du = (u + 0.5) / k - vw / 2;
      vyrez[v * cw + u] = jasMezi(seda, w, h, cx + du * cos - dv * sin, cy + du * sin + dv * cos);
    }
  }
  const hist = new Uint32Array(256);
  for (let i = 0; i < vyrez.length; i += 1) hist[vyrez[i]] += 1;
  let p99 = 255;
  for (let v = 255, s = 0; v >= 0; v -= 1) { s += hist[v]; if (s >= vyrez.length * 0.01) { p99 = v; break; } }
  return { vyrez, w: cw, h: ch, p99, minPlocha: Math.max(6, Math.round(25 * ((vyska * k) / 65) ** 2)) };
}

/**
 * Maska pro Tesseract z výřezu: černé číslice na bílém s okrajem. Práh = p99 − odečet (bílé číslice jsou jasnější
 * než odrazy a šmouhy). S víc odečty vyhraje ten, u kterého je nejvíc celých číslic (samostatné tvary stejné výšky).
 * Nechají se jen tvary výšky číslice, které se nedotýkají okraje (ne zbytky rámečku ani odlesky).
 * Vrací { data (jas 0/255), w, h, tvaru, celych } nebo null, když v rámečku nic není.
 */
export function maskaZVyrezu(v, odecty = [60, 45, 75, 30, 90, 20]) {
  if (!v) return null;
  const { vyrez, w: cw, h: ch, p99, minPlocha } = v;
  const zkus = (prah) => {
    const bin = new Uint8Array(cw * ch);
    for (let i = 0; i < vyrez.length; i += 1) bin[i] = vyrez[i] >= prah ? 1 : 0;
    const { stitky, oblasti } = oznacOblasti(bin, cw, ch);
    const nechat = new Uint8Array(oblasti.length + 1);
    const vysky = [];
    for (const o of oblasti) {
      if (o.h >= 0.35 * ch && o.h <= 0.95 * ch && o.n >= minPlocha && o.y0 > 0 && o.y1 < ch - 1 && o.w <= 6.4 * o.h) {
        nechat[o.id] = 1;
        vysky.push(o.h);
      }
    }
    // celé číslice mají stejnou výšku; kousky rozpadlé číslice jsou nižší a nepočítají se
    const nejvyssi = Math.max(0, ...vysky);
    return { prah, stitky, nechat, tvaru: vysky.length, celych: vysky.filter((x) => x >= 0.8 * nejvyssi).length };
  };
  let nej = null;
  for (const odecet of odecty) {
    const prah = Math.max(130, Math.min(250, p99 - odecet));
    if (nej && prah === nej.prah) continue;
    const x = zkus(prah);
    if (!nej || x.celych > nej.celych) nej = x;
  }
  if (!nej || !nej.tvaru) return null;
  const pad = Math.round(ch * 0.4);
  const mw = cw + 2 * pad;
  const mh = ch + 2 * pad;
  const data = new Uint8Array(mw * mh).fill(255);
  for (let y = 0; y < ch; y += 1) {
    for (let x = 0; x < cw; x += 1) if (nej.nechat[nej.stitky[y * cw + x]]) data[(y + pad) * mw + x + pad] = 0;
  }
  return { data, w: mw, h: mh, tvaru: nej.tvaru, celych: nej.celych, prah: nej.prah };
}

/** Výřez + maska v jednom (pro jedno čtení). */
export function maskaCisla(seda, w, h, r, { sklon = 0, cilVyska = 72, odecty } = {}) {
  return maskaZVyrezu(vyrezRamecku(seda, w, h, r, { sklon, cilVyska }), odecty);
}

// Pořadí čtení jednoho rámečku: nejdřív dva nejlepší prahy; když se shodnou, je hotovo.
// Jinak se čte i s dalšími prahy a rozhodne hlasování (ověřeno na 270 číslech z 30 různě zkažených fotek).
export const PRVNI_CTENI = [[30], [45]];
export const DALSI_CTENI = [[20], [60, 45, 75, 30, 90, 20], [60], [75], [90]];

/**
 * Hlasování z několika čtení jednoho čísla: [{ cislo, jistota }] → { cislo, jiste }.
 * Jisté = první dvě čtení se shodla, nebo jasná většina (aspoň 4 hlasy a soupeř nejvýš 1).
 */
export function hlasovani(cteni) {
  const platna = cteni.filter((c) => c && c.cislo != null);
  if (platna.length >= 2 && cteni.length === 2 && platna[0].cislo === platna[1].cislo) return { cislo: platna[0].cislo, jiste: true };
  const pocty = new Map();
  for (const c of platna) {
    const x = pocty.get(c.cislo) || { cislo: c.cislo, hlasy: 0, jistota: 0 };
    x.hlasy += 1;
    x.jistota += c.jistota || 0;
    pocty.set(c.cislo, x);
  }
  const poradi = [...pocty.values()].sort((a, b) => b.hlasy - a.hlasy || b.jistota - a.jistota);
  if (!poradi.length) return { cislo: null, jiste: false };
  const [prvni, druhe] = poradi;
  return { cislo: prvni.cislo, jiste: prvni.hlasy >= 4 && (druhe?.hlasy ?? 0) <= 1 };
}

/** Text od Tesseractu → celé číslo (jen číslice), jinak null. */
export function cisloZTextu(text) {
  const t = String(text ?? '').replace(/\D/g, '');
  return t && t.length <= 10 ? Number(t) : null;
}

/** Datum resetu z číslic „13062025 1331“ (tečky a dvojtečky se v masce ztratí) → 'YYYY-MM-DDTHH:MM', jinak null. */
export function datumResetuZTextu(text) {
  const t = String(text ?? '').replace(/\D/g, '');
  const m = /^(\d{2})(\d{2})(\d{4})(\d{2})(\d{2})$/.exec(t) || /^(\d{2})(\d{2})(\d{4})()()$/.exec(t);
  if (!m) return null;
  const [, d, mo, y, hh, mi] = m;
  if (+d < 1 || +d > 31 || +mo < 1 || +mo > 12 || +y < 2000 || +y > 2100) return null;
  if (hh && (+hh > 23 || +mi > 59)) return null;
  return `${y}-${mo}-${d}${hh ? `T${hh}:${mi}` : ''}`;
}

/**
 * Která záložka platby svítí zeleně (nad tabulkou ACTUAL): CASH CZK vlevo, CREDIT CARD vpravo.
 * Vrací 'cash' | 'karta' | 'jine' (žetony, carwash klíč) | null (nepoznáno).
 */
export function zelenaZalozka(rgba, w, h, rozlozeni) {
  const t = rozlozeni?.tabulka;
  if (!t) return null;
  const H = rozlozeni.vyska;
  const sklon = rozlozeni.sklon || 0;
  let n = 0; let sx = 0;
  for (let x = Math.max(0, Math.round(t.x0)); x < Math.min(w, Math.round(t.x1)); x += 2) {
    const horni = t.y0 + sklon * (x - t.x0);
    const ya = Math.max(0, Math.round(horni - 2.4 * H));
    const yb = Math.min(h - 1, Math.round(horni - 0.15 * H));
    for (let y = ya; y <= yb; y += 2) {
      const i = (y * w + x) * 4;
      const rr = rgba[i]; const g = rgba[i + 1]; const b = rgba[i + 2];
      if (g > 140 && g > rr + 35 && g > b + 35) { n += 1; sx += x; }
    }
  }
  if (n < 30) return null;
  const poloha = (sx / n - t.x0) / (t.x1 - t.x0);
  if (poloha < 0.32) return 'cash';
  if (poloha > 0.68) return 'karta';
  return 'jine';
}

// Kolik celých dní uplynulo od začátku týdne / měsíce / roku k datu (YYYY-MM-DD).
function dnyOdZacatku(datum) {
  const [y, m, d] = datum.split('-').map(Number);
  const den = new Date(Date.UTC(y, m - 1, d));
  const tyden = (den.getUTCDay() + 6) % 7; // po = 0
  const rok = Math.round((den - Date.UTC(y, 0, 1)) / 86400000);
  return { tyden, mesic: d - 1, rok };
}

/**
 * Sedí přečtená čísla s průměry za den? Číslo ÷ průměr ≈ počet uplynulých dní (týden, měsíc, rok, dny po resetu).
 * Vrací { tyden, mesic, rok, celkem } – 'ok', 'nesedi', nebo null (nejde ověřit).
 */
export function kontrolaPrumeru(hodnoty, prumery, { datum, dniPoResetu = null } = {}) {
  const ocekavane = datum ? dnyOdZacatku(datum) : {};
  if (dniPoResetu != null) ocekavane.celkem = dniPoResetu;
  const out = {};
  for (const k of ['tyden', 'mesic', 'rok', 'celkem']) {
    const v = hodnoty?.[k];
    const p = prumery?.[k];
    const d = ocekavane[k];
    if (v == null || !p || d == null || d < 1) { out[k] = null; continue; }
    out[k] = Math.abs(v / p - d) <= Math.max(1.5, d * 0.01) ? 'ok' : 'nesedi';
  }
  return out;
}

/** Je datum resetu + dny po resetu ≈ datum fotky? (kontrola přečteného resetu) */
export function sediReset(reset, dniPoResetu, datum) {
  if (!reset || dniPoResetu == null || !datum) return null;
  const a = Date.UTC(...reset.slice(0, 10).split('-').map((x, i) => (i === 1 ? x - 1 : +x)));
  const b = Date.UTC(...datum.slice(0, 10).split('-').map((x, i) => (i === 1 ? x - 1 : +x)));
  return Math.abs((b - a) / 86400000 - dniPoResetu) <= 1;
}

/** Datum a čas pořízení z JPEG (EXIF DateTimeOriginal) → 'YYYY-MM-DDTHH:MM' (čas telefonu), jinak null. */
export function casZExif(buffer) {
  try {
    const v = new DataView(buffer instanceof ArrayBuffer ? buffer : buffer.buffer, buffer.byteOffset || 0, buffer.byteLength);
    if (v.getUint16(0) !== 0xffd8) return null;
    let o = 2;
    while (o + 4 < v.byteLength) {
      const znacka = v.getUint16(o);
      const delka = v.getUint16(o + 2);
      if (znacka === 0xffe1 && v.getUint32(o + 4) === 0x45786966) return casZTiff(v, o + 10);
      if ((znacka & 0xff00) !== 0xff00 || znacka === 0xffda) return null;
      o += 2 + delka;
    }
  } catch { /* poškozený soubor */ }
  return null;
}
function casZTiff(v, t) {
  const le = v.getUint16(t) === 0x4949;
  const u16 = (o) => v.getUint16(t + o, le);
  const u32 = (o) => v.getUint32(t + o, le);
  const text = (o, n) => { let s = ''; for (let i = 0; i < n; i += 1) { const c = v.getUint8(t + o + i); if (!c) break; s += String.fromCharCode(c); } return s; };
  const hledej = (ifd, tag) => {
    const n = u16(ifd);
    for (let i = 0; i < n; i += 1) {
      const e = ifd + 2 + i * 12;
      if (u16(e) === tag) return { typ: u16(e + 2), pocet: u32(e + 4), hodnota: u32(e + 8) };
    }
    return null;
  };
  const ifd0 = u32(4);
  const exif = hledej(ifd0, 0x8769);
  const zaznam = (exif && (hledej(exif.hodnota, 0x9003) || hledej(exif.hodnota, 0x9004))) || hledej(ifd0, 0x0132);
  if (!zaznam || zaznam.typ !== 2) return null;
  const m = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2})/.exec(text(zaznam.hodnota, Math.min(zaznam.pocet, 20)));
  return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}` : null;
}

/**
 * Výsledky čtení několika obrázků panelu (záložky CASH CZK a CREDIT CARD) → jeden zápis do Počítadel.
 * Stejná pravidla jako ve formuláři v telefonu: záložka podle zelené barvy, nepoznaná do volného sloupce (ke kontrole).
 * Vrací { hodnoty: { cash, karta }, reset, nejiste: ['cash.mesic', …], zpravy: [text], jiste }.
 * jiste = obě záložky, všech pět čísel u každé, nic nejistého a nic nesedí s průměry – zápis může vzniknout sám.
 */
export function spojPanely(vysledky) {
  const hodnoty = {};
  const nejiste = [];
  const zpravy = [];
  let reset = null;
  let uhodnuto = false;
  const obdobi = ['h24', 'tyden', 'mesic', 'rok', 'celkem'];
  (vysledky || []).forEach((r, i) => {
    const obr = `Obrázek ${i + 1}`;
    if (!r || r.chyba) { zpravy.push(`${obr}: ${r?.chyba || 'nejde přečíst'}`); return; }
    if (!r.nalezeno) { zpravy.push(`${obr}: tabulku Ekonomika → TOTAL jsem na něm nenašla.`); return; }
    if (r.platba === 'jine') { zpravy.push(`${obr}: záložka JETONS nebo CARWASH KEY – ty se nezapisují.`); return; }
    let klic = r.platba === 'cash' || r.platba === 'karta' ? r.platba : null;
    if (!klic || hodnoty[klic]) {
      const volny = ['cash', 'karta'].find((k) => !hodnoty[k]);
      if (!volny) { zpravy.push(`${obr}: hotovost i karty už jsou přečtené z jiných obrázků – tenhle vynechávám.`); return; }
      zpravy.push(`${obr}: nepoznala jsem záložku (CASH CZK / CREDIT CARD), dala jsem ji do ${volny === 'cash' ? 'hotovosti' : 'karet'}.`);
      klic = volny;
      uhodnuto = true;
    }
    const x = {};
    for (const o of obdobi) {
      if (r.hodnoty?.[o] != null) x[o] = r.hodnoty[o];
      if ((r.nejiste || []).includes(o) || r.kontrola?.[o] === 'nesedi') nejiste.push(`${klic}.${o}`);
    }
    hodnoty[klic] = x;
    if (r.reset && r.resetSedi !== false && !reset) reset = r.reset;
  });
  for (const k of ['cash', 'karta']) if (!hodnoty[k]) zpravy.push(`Chybí ${k === 'cash' ? 'hotovost (CASH CZK)' : 'karty (CREDIT CARD)'}.`);
  const uplne = ['cash', 'karta'].every((k) => hodnoty[k] && obdobi.every((o) => hodnoty[k][o] != null));
  return { hodnoty, reset, nejiste, zpravy, jiste: uplne && !uhodnuto && nejiste.length === 0 };
}

/**
 * Dvě čtení téhož obrázku (v různé velikosti) → jedno. Číslo je jisté, jen když se obě shodnou, aspoň jedno
 * je jisté a žádné nehlásí nesoulad s průměrem za den. Jinak se vezme jistější čtení a číslo se označí ke kontrole.
 */
export function spojCteni(a, b) {
  if (!b || b.chyba || !b.nalezeno) return a;
  if (!a || a.chyba || !a.nalezeno) return b;
  const hodnoty = {};
  const nejiste = [];
  const kontrola = {};
  for (const k of ['h24', 'tyden', 'mesic', 'rok', 'celkem']) {
    const va = a.hodnoty[k];
    const vb = b.hodnoty[k];
    const jisteA = va != null && !a.nejiste.includes(k);
    const jisteB = vb != null && !b.nejiste.includes(k);
    hodnoty[k] = va != null && (jisteA || vb == null) ? va : vb ?? va;
    const nesedi = a.kontrola?.[k] === 'nesedi' || b.kontrola?.[k] === 'nesedi';
    if (hodnoty[k] != null && (va !== vb || !(jisteA || jisteB) || nesedi)) nejiste.push(k);
    kontrola[k] = nesedi ? 'nesedi' : a.kontrola?.[k] ?? b.kontrola?.[k] ?? null;
  }
  return {
    ...a, hodnoty, nejiste, kontrola,
    platba: a.platba === b.platba ? a.platba : null,   // záložku nepoznal stejně → ke kontrole
    reset: a.reset === b.reset ? a.reset : (a.resetSedi ? a.reset : b.resetSedi ? b.reset : null),
    resetSedi: a.reset === b.reset ? a.resetSedi : (a.resetSedi || b.resetSedi ? true : null),
    nalezeno: Math.max(a.nalezeno, b.nalezeno),
  };
}
