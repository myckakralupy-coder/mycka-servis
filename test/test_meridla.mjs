// Čtení měřidel z fotky (js/cteni_meridla.js, Michal 15. 12. 2026). Displeje jsou nakreslené tady (žádné skutečné fotky),
// čísla vymyšlená. Použití: node test/test_meridla.mjs
import { vyrezFotky, najdiDisplej, prectiDisplej, prectiSegmenty, nejvysStav, stavZCislic, stavZKolecek, otocFotku, najdiRadkyCislic, ctiFotku, ctiRamecek, ctiMotohodiny, cisloVRozsahu } from '../js/cteni_meridla.js';
import * as kolecka from '../js/cteni_kolecek.js';

let ok = 0;
const chyby = [];
const over = (popis, je, ma) => {
  const [a, b] = [JSON.stringify(je), JSON.stringify(ma)];
  if (a === b) ok += 1; else chyby.push(`✗ ${popis}\n   je:     ${a}\n   má být: ${b}`);
};
let sem = 7;
const nahoda = () => { sem = (sem * 16807) % 2147483647; return sem / 2147483647; };

// ---------- Nakreslený elektroměr: šedá skříňka, modrý displej, tmavé segmenty ----------
const SVITI = { 0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
/** Leží bod (u, v) v číslici (u 0–1 šířka, v 0–1 výška) v některém svítícím segmentu? */
function vSegmentu(cislice, u, v) {
  const t = 0.12;
  const vodorovne = (stred) => Math.abs(v - stred) < t / 2 && u > 0.12 + Math.abs(v - stred) && u < 0.88 - Math.abs(v - stred);
  const svisle = (stred, od, do_) => Math.abs(u - stred) < 0.11 && v > od + 0.03 && v < do_ - 0.03;
  const je = { a: vodorovne(t / 2), g: vodorovne(0.5), d: vodorovne(1 - t / 2), f: svisle(0.11, 0.06, 0.5), b: svisle(0.89, 0.06, 0.5), e: svisle(0.11, 0.5, 0.94), c: svisle(0.89, 0.5, 0.94) };
  return [...SVITI[cislice]].some((s) => je[s]);
}
/** Fotka elektroměru: cislo „001234.56“, displej uprostřed, natočení ve stupních, šum, jas. */
function fotka(cislo, { w = 900, h = 600, uhel = 0, sum = 0, jas = 1, kontrast = 70, pozadi = [20, 5, 235], modry = true } = {}) {
  const cislice = cislo.replace('.', ''); const tecka = cislo.indexOf('.');
  const rgba = new Uint8ClampedArray(w * h * 4);
  const [DW, DH] = [600, 150]; const H = 100; const W = 52; const roztec = 72;
  const [cos, sin] = [Math.cos((uhel * Math.PI) / 180), Math.sin((uhel * Math.PI) / 180)];
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const dx = x - w / 2; const dy = y - h / 2;
      const X = dx * cos + dy * sin + DW / 2; const Y = -dx * sin + dy * cos + DH / 2;
      let b = [150 + x / 30, 150 + x / 30, 140 + x / 30];
      if (X >= 0 && X < DW && Y >= 0 && Y < DH) {
        b = modry ? pozadi : [190, 200, 180];
        const v = (Y - 25) / H; const nx = X - 14 - (1 - v) * H * 0.07;   // písmo mírně skloněné
        const i = Math.floor(nx / roztec);
        if (i >= 0 && i < cislice.length && v >= 0 && v <= 1 && vSegmentu(cislice[i], (nx - i * roztec) / W, v)) b = modry ? [pozadi[0] + 8, pozadi[1] + 5, pozadi[2] - kontrast] : [60, 65, 55];
        if (tecka > 0 && Math.hypot(nx - ((tecka - 1) * roztec + W + 9), (v - 0.95) * H) < 6) b = modry ? [pozadi[0] + 8, pozadi[1] + 5, pozadi[2] - kontrast] : [60, 65, 55];
      }
      const j = (y * w + x) * 4;
      for (let c = 0; c < 3; c += 1) rgba[j + c] = b[c] * jas + (nahoda() - 0.5) * 2 * sum;
      rgba[j + 3] = 255;
    }
  }
  return { rgba, w, h };
}
const cti = (f) => { const r = najdiDisplej(f.rgba, f.w, f.h); const v = r && prectiDisplej(vyrezFotky(f.rgba, f.w, f.h, r)); return v && [v.text, v.desetin]; };

over('displej: všechny číslice i tečka', ['012345.67', '890123.45', '111111.11', '777777.70', '004197.02', '999888.16'].map((c) => cti(fotka(c))),
  [['01234567', 2], ['89012345', 2], ['11111111', 2], ['77777770', 2], ['00419702', 2], ['99988816', 2]]);
over('displej na křivé fotce', [-7, -3, 4, 8].map((uhel) => cti(fotka('006291.48', { uhel }))), Array(4).fill(['00629148', 2]));
over('displej se šumem, tmavý, se slabými číslicemi', [cti(fotka('005306.92', { sum: 12 })), cti(fotka('005306.92', { jas: 0.5 })), cti(fotka('005306.92', { kontrast: 26 }))], Array(3).fill(['00530692', 2]));
const f0 = fotka('001234.56');
const r0 = najdiDisplej(f0.rgba, f0.w, f0.h);
over('displej se na fotce najde na pár pixelů', [Math.abs(r0.x - 150) < 4, Math.abs(r0.y - 225) < 4, Math.abs(r0.w - 600) < 8, Math.abs(r0.h - 150) < 8, Math.abs(r0.uhel) < 0.01], [true, true, true, true, true]);
over('fotka bez modrého displeje', najdiDisplej(fotka('001234.56', { modry: false }).rgba, 900, 600), null);
const sedy = fotka('004862.05', { modry: false });
over('displej bez podsvícení: stačí rámeček od ruky', (({ text, desetin }) => [text, desetin])(prectiDisplej(vyrezFotky(sedy.rgba, sedy.w, sedy.h, { x: 152, y: 227, w: 596, h: 146 }))), ['00486205', 2]);
over('prázdný displej nic neřekne', prectiDisplej(vyrezFotky(f0.rgba, f0.w, f0.h, { x: 10, y: 10, w: 120, h: 60 })), null);
over('jednolitý obrázek nic neřekne', prectiSegmenty(new Uint8Array(200 * 60).fill(200), 200, 60), null);
let spatne = 0;
for (let i = 0; i < 40; i += 1) {
  const c = String(Math.floor(nahoda() * 1e8)).padStart(8, '0');
  const v = cti(fotka(`${c.slice(0, 6)}.${c.slice(6)}`, { w: 760, h: 420, uhel: (nahoda() - 0.5) * 10, sum: nahoda() * 10, kontrast: 40 + nahoda() * 60 }));
  if (v?.[0] !== c || v[1] !== 2) spatne += 1;
}
over('40 náhodných čísel na různě zkažených fotkách', spatne, 0);

// ---------- Výřez ----------
over('výřez: velikost a barva', (() => { const v = vyrezFotky(f0.rgba, f0.w, f0.h, r0, 100); return [v.h, Math.abs(v.w - 400) < 8, v.rgba[2] > 200]; })(), [100, true, true]);
over('výřez moc malý nebo mimo', [vyrezFotky(f0.rgba, f0.w, f0.h, { x: 0, y: 0, w: 5, h: 5 }), vyrezFotky(f0.rgba, f0.w, f0.h, null)], [null, null]);

// ---------- Nakreslený vodoměr: bílý ciferník, kolečka s číslicemi tahem pera (žádné písmo), drobné výrobní číslo ----------
const oblouk = (sx, sy, rx, ry, od, do_, n = 14) => Array.from({ length: n + 1 }, (_, i) => { const a = ((od + ((do_ - od) * i) / n) * Math.PI) / 180; return [sx + rx * Math.cos(a), sy + ry * Math.sin(a)]; });
const TAHY = {   // x 0–0.6, y 0–1
  0: [oblouk(0.3, 0.5, 0.25, 0.45, 0, 360, 24)], 1: [[[0.12, 0.24], [0.34, 0.05], [0.34, 0.95]]],
  2: [[...oblouk(0.3, 0.31, 0.24, 0.26, 190, 375), [0.06, 0.95], [0.56, 0.95]]], 3: [[...oblouk(0.28, 0.28, 0.23, 0.23, 205, 440), ...oblouk(0.28, 0.71, 0.26, 0.24, 280, 515)]],
  4: [[[0.42, 0.95], [0.42, 0.05], [0.04, 0.7], [0.58, 0.7]]], 5: [[[0.52, 0.06], [0.14, 0.06], [0.1, 0.46], ...oblouk(0.29, 0.66, 0.25, 0.29, 225, 505)]],
  6: [[[0.46, 0.05], ...oblouk(0.3, 0.62, 0.25, 0.4, 235, 180), ...oblouk(0.3, 0.67, 0.25, 0.28, 180, 540, 24)]], 7: [[[0.05, 0.06], [0.55, 0.06], [0.22, 0.95]]],
  8: [oblouk(0.3, 0.27, 0.21, 0.22, 0, 360, 22), oblouk(0.3, 0.71, 0.25, 0.24, 0, 360, 22)], 9: [[[0.14, 0.95], ...oblouk(0.3, 0.38, 0.25, 0.4, 55, 0), ...oblouk(0.3, 0.33, 0.25, 0.28, 0, -360, 24)]],
};
const odUsecky = (px, py, [ax, ay], [bx, by]) => { const [vx, vy] = [bx - ax, by - ay]; const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy || 1))); return Math.hypot(px - ax - t * vx, py - ay - t * vy); };
const inkoust = (c, u, v, tl) => { let d = 9; for (const t of TAHY[c]) for (let i = 1; i < t.length; i += 1) d = Math.min(d, odUsecky(u, v, t[i - 1], t[i])); return Math.max(0, Math.min(1, (tl / 2 - d) / 0.05 + 0.5)); };
/** Vodoměr s číslem „01241|587“: černá kolečka, za svislítkem červená; posun = o kolik je pootočené poslední kolečko. */
function vodomer(cislo, { w = 760, h = 620, uhel = 0, sum = 4, bile = true, vyrobni = '70481236', posun = 0.1, H: V = 62 } = {}) {
  const cerna = cislo.indexOf('|') < 0 ? cislo.length : cislo.indexOf('|'); const t = cislo.replace('|', ''); const roz = V * 0.86; const [x0, y0] = [(-t.length * roz) / 2, -V * 1.2];
  const rgba = new Uint8ClampedArray(w * h * 4); const [cos, sin] = [Math.cos((uhel * Math.PI) / 180), Math.sin((uhel * Math.PI) / 180)]; const R = Math.min(w, h) * 0.45;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const [dx, dy] = [x - w / 2, y - h / 2]; const X = dx * cos + dy * sin; const Y = -dx * sin + dy * cos; const d = Math.hypot(X, Y);
      let b = d > R ? [92, 80, 66] : d > R * 0.9 ? [40, 70, 160] : [228, 228, 222];
      const i = Math.floor((X - x0) / roz); const radek = Y - y0;
      if (i >= 0 && i < t.length && Math.abs(radek) < V * 0.75) {
        const vx = (X - x0) / roz - i; const cerv = i >= cerna; const hrana = vx < 0.05 || vx > 0.95 || Math.abs(radek) > V * 0.7;
        const pozadi = hrana ? [70, 70, 70] : bile ? [244, 243, 238] : cerv ? [184, 30, 32] : [24, 24, 27]; const barva = bile ? (cerv ? [196, 26, 30] : [20, 20, 22]) : [246, 246, 243];
        let k = 0; if (!hrana) for (const o of [-1, 0, 1]) { const v = (radek - (o + (i === t.length - 1 ? posun : 0)) * V * 1.5) / V + 0.5; if (v > -0.1 && v < 1.1) k = Math.max(k, inkoust((Number(t[i]) + o + 10) % 10, (vx - 0.5) * (roz / V) + 0.3, v, 0.15)); }
        b = pozadi.map((p, c) => p * (1 - k) + barva[c] * k);
      }
      const j = Math.floor((X + vyrobni.length * 7) / 14); const vv = (Y + R * 0.68) / 20 + 0.5;   // výrobní číslo, číslice vysoké 20 bodů
      if (j >= 0 && j < vyrobni.length && vv > -0.1 && vv < 1.1) { const k = inkoust(vyrobni[j], ((X + vyrobni.length * 7) / 14 - j) * 0.7 - 0.05, vv, 0.14); b = b.map((p) => p * (1 - k) + 30 * k); }
      const q = (y * w + x) * 4; for (let c = 0; c < 3; c += 1) rgba[q + c] = b[c] * (0.75 + (0.4 * x) / w) + (nahoda() - 0.5) * 2 * sum;
      rgba[q + 3] = 255;
    }
  }
  return { rgba, w, h };
}
const k1 = { posledni: 1234, nejvys: 1400, nejmin: 4 };
const ctiVodu = async (f, k = k1) => { const v = await ctiFotku(f, 'voda', k, { kolecka }); return v.nej && [v.nej.stav, v.nej.sedi, v.krat]; };
const prvni = vodomer('01241|587');
over('vodoměr: černé číslice na bílých kolečkách i s litry', await ctiVodu(prvni), [1241.587, true, 0]);
over('vodoměr: světlé číslice na černých a červených kolečkách, fotka nakřivo', await ctiVodu(vodomer('01239|046', { bile: false, uhel: -7 })), [1239.046, true, 0]);
over('vodoměr: fotka na boku a vzhůru nohama se srovná', [await ctiVodu(otocFotku(prvni, 1)), await ctiVodu(otocFotku(prvni, 2)), await ctiVodu(otocFotku(prvni, 3))], [[1241.587, true, 3], [1241.587, true, 2], [1241.587, true, 1]]);
over('vodoměr: všechny číslice', [await ctiVodu(vodomer('01234|567')), await ctiVodu(vodomer('01289|310')), await ctiVodu(vodomer('01376|842'))].map((x) => x?.[0]), [1234.567, 1289.31, 1376.842]);
const jine = (await ctiFotku(vodomer('08643|215', { vyrobni: '12413052' }), 'voda', k1, { kolecka })).nej;
over('vodoměr: výrobní číslo, které náhodou sedí, není jisté', [jine?.stav, Boolean(jine?.jiste)], [1241.305, false]);
over('fotka bez vodoměru nic neřekne', await ctiVodu({ rgba: new Uint8ClampedArray(400 * 300 * 4).fill(140), w: 400, h: 300 }), null);
const rucne = await ctiRamecek(prvni, 'voda', { x: 120, y: 190, w: 520, h: 100, uhel: 0 }, k1, { odRuky: true, kolecka });
over('rámeček od ruky: přečte se a dosedne přesně na kolečka', [rucne.stav, Math.abs(rucne.r.x + rucne.r.w / 2 - 380) < 12, Math.abs(rucne.r.y + rucne.r.h / 2 - 235.6) < 13, rucne.r.w > 380 && rucne.r.w < 470], [1241.587, true, true, true]);
over('řada číslic se na fotce najde', najdiRadkyCislic(prvni.rgba, prvni.w, prvni.h).some((r) => Math.abs(r.x + r.w / 2 - 380) < 40 && Math.abs(r.y + r.h / 2 - 235.6) < 14), true);
over('otočení o čtvrt čtyřikrát dokola', (() => { let f = { rgba: new Uint8ClampedArray([1, 0, 0, 255, 2, 0, 0, 255, 3, 0, 0, 255, 4, 0, 0, 255, 5, 0, 0, 255, 6, 0, 0, 255]), w: 3, h: 2 }; const r = []; for (let i = 0; i < 4; i += 1) { f = otocFotku(f, 1); r.push([f.w, f.h, [...f.rgba].filter((_, j) => j % 4 === 0).join('')]); } return r; })(),
  [[2, 3, '415263'], [3, 2, '654321'], [2, 3, '362514'], [3, 2, '123456']]);

// ---------- Číslice → stav ----------
const voda = { posledni: 1234, nejvys: nejvysStav({ posledni: 1234, zaDen: 9, dni: 10 }), nejmin: 4 };
over('nejvýš, co může měřidlo ukazovat', [nejvysStav({ posledni: 1234, zaDen: 9, dni: 10 }), nejvysStav({ posledni: 100, zaDen: 1, dni: 1 }), nejvysStav({})], [1531, 150, null]);
over('vodoměr bez litrů i s litry', ['01241', '01241587', '1241', '0124158'].map((t) => stavZCislic(t, voda)), [{ stav: 1241, sedi: true, celych: 5 }, { stav: 1241.587, sedi: true, celych: 5 }, { stav: 1241, sedi: true, celych: 4 }, { stav: 1241.58, sedi: true, celych: 5 }]);
over('vodoměr: hrana rámečku přečtená jako jednička', stavZCislic('101241587', voda), { stav: 1241.587, sedi: true, celych: 6 });
over('číslo, které na minulý odečet nenavazuje', stavZCislic('09999', voda), { stav: 9999, sedi: false, celych: 5 });
over('málo číslic nebo nepoznaná číslice nic', [stavZCislic('12', voda), stavZCislic('0124?', voda), stavZCislic('', voda)], [null, null, null]);
over('elektroměr: čárka podle tečky na displeji, bez ní podle minulého odečtu', [stavZCislic('00612345', { posledni: 6000, nejvys: 7000, desetin: 2 }), stavZCislic('00612345', { posledni: 6000, nejvys: 7000, vychoziDesetin: 2 }), stavZCislic('00612345', { vychoziDesetin: 2 })],
  [{ stav: 6123.45, sedi: true, celych: 6 }, { stav: 6123.45, sedi: true, celych: 6 }, { stav: 6123.45, sedi: false, celych: 6 }]);
const kol = (text, slabe = {}) => ({ text, cislice: [...text].map((c, i) => ({ c: Number(c), p: 0.98, druha: 0, p2: 0.01, ...(slabe[i] || {}) })) });
over('kolečka: jisté jsou, když jsou jisté celé kubíky', [stavZKolecek(kol('01241587'), voda), stavZKolecek(kol('01241587', { 7: { p: 0.4 } }), voda), stavZKolecek(kol('01241587', { 4: { p: 0.5 } }), voda)].map((x) => [x.stav, x.sedi, x.jiste]), [[1241.587, true, true], [1241.587, true, true], [1241.587, true, false]]);
over('kolečka: napůl otočená číslice se zkusí i jako druhá možnost, ale jistá není', (({ stav, sedi, jiste }) => [stav, sedi, jiste])(stavZKolecek(kol('01841587', { 2: { p: 0.6, druha: 2, p2: 0.35 } }), voda)), [1241.587, true, false]);
over('kolečka: nic nesedí', [stavZKolecek(kol('08841587'), voda).sedi, stavZKolecek(null, voda)], [false, null]);

// ---------- Motohodiny: obrazovka panelu, pod sebou pět řádků s rámečky, dole datum ----------
function obrazovkaMth(cisla, { w = 1000, h = 700, uhel = 1.5, sum = 5, schovej = null } = {}) {
  const V = 26; const roz = 17; const rgba = new Uint8ClampedArray(w * h * 4); const [cos, sin] = [Math.cos((uhel * Math.PI) / 180), Math.sin((uhel * Math.PI) / 180)];
  const radky = [...cisla.map((c, i) => ({ t: String(c), x: 560, y: 120 + i * 90, ram: true })), { t: '2612026', x: 700, y: 640 }];
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const [dx, dy] = [x - w / 2, y - h / 2]; const X = dx * cos + dy * sin + w / 2; const Y = -dx * sin + dy * cos + h / 2; let k = 0;
      for (const [i, r] of radky.entries()) {
        if (Math.abs(Y - r.y) > 30 || X < r.x - 40 || X > r.x + 180 || schovej === i) continue;
        const j = Math.floor((X - r.x) / roz); const v = (Y - r.y) / V + 0.5;
        if (j >= 0 && j < r.t.length && v > -0.1 && v < 1.1) k = Math.max(k, inkoust(r.t[j], (((X - r.x) / roz) - j - 0.5) * (roz / V) + 0.3, v, 0.11));
        if (r.ram && X > r.x - 24 && X < r.x + 110 && Math.abs(Math.abs(Y - r.y) - 24) < 1.2) k = 1;
      }
      const q = (y * w + x) * 4; for (let c = 0; c < 3; c += 1) rgba[q + c] = [44, 62, 92][c] * (1 - k) + 226 * k + (nahoda() - 0.5) * 2 * sum;
      rgba[q + 3] = 255;
    }
  }
  return { rgba, w, h };
}
const rozsahy = [1582, 4326, 4315, 1720, 1528].map((od, i) => ({ box: `box${i + 1}`, od, do: od + 168 }));
const mth = async (f) => { const v = await ctiMotohodiny(f, { rozsahy, kolecka }); return [v.krat, ...rozsahy.map((r) => v.cisla[r.box]?.stav ?? null)]; };
const spravne = [1606, 4351, 4339, 1744, 1543];
over('motohodiny: pět boxů z fotky obrazovky, datum dole se nesplete', await mth(obrazovkaMth(spravne)), [0, ...spravne]);
over('motohodiny: fotka na boku', await mth(otocFotku(obrazovkaMth(spravne), 1)), [3, ...spravne]);
over('motohodiny: zakrytý řádek zůstane prázdný, ostatní sedí', await mth(obrazovkaMth(spravne, { schovej: 2 })), [0, 1606, 4351, null, 1744, 1543]);
over('motohodiny: číslo mimo rozsah (víc než 24 hodin za den) se nevezme', await mth(obrazovkaMth([1606, 4351, 4339, 1999, 1543])), [0, 1606, 4351, 4339, null, 1543]);
over('motohodiny: číslo schované mezi dalšími číslicemi', [cisloVRozsahu(kol('125824'), { od: 2500, do: 2600 })?.stav, cisloVRozsahu(kol('9999'), { od: 2500, do: 2600 })], [2582, null]);

console.log(`Testy čtení měřidel: ${ok} v pořádku, ${chyby.length} chyb.`);
if (chyby.length) { console.log(chyby.join('\n')); process.exit(1); }
