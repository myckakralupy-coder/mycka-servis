// Grafy nákladů, spotřeby a trhu (Michal 15. 12.: „všechna srovnání v grafech s upozorněním na nadstandardní ceny nebo
// spotřebu“). SVG bez knihoven. Barvy řad mají pevné pořadí (ověřené i pro barvoslepé), šedá = ostatní, červené šrafy =
// navíc proti modelu. Na telefonu není najetí myší, proto se měsíc vybírá ťuknutím a rozpad je vypsaný pod grafem.
import { h } from './ui.js';
import { nazevMesice } from './logika.js';

const SVG = 'http://www.w3.org/2000/svg';
export function s(tag, attrs = {}, ...deti) {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, String(v));
  }
  for (const d of deti.flat(3)) if (d != null) el.append(typeof d === 'string' ? document.createTextNode(d) : d);
  return el;
}
export const BARVY = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2'];
export const SEDA = '#9aa3ad';
const ZKRATKY = ['led', 'úno', 'bře', 'dub', 'kvě', 'čvn', 'čvc', 'srp', 'zář', 'říj', 'lis', 'pro'];
export const zkratka = (obdobi) => ZKRATKY[Number(obdobi.slice(5, 7)) - 1];
/** Popisky měsíců pod grafem: rok se připíše k prvnímu měsíci a ke každému lednu, když graf přesahuje jeden rok. */
const popisky = (body) => {
  const viceLet = new Set(body.map((b) => b.id.slice(0, 4))).size > 1;
  return body.map((b, i) => ({ mesic: b.popis || zkratka(b.id), rok: viceLet && (i === 0 || body[i - 1].id.slice(0, 4) !== b.id.slice(0, 4)) ? b.id.slice(0, 4) : null }));
};
// Písmo v grafech je v jednotkách obrázku (na telefonu ≈ px) a neroste se základem v rem, proto má velikost tady i v styl.css
// (Michal 28. 12.: „Zvetsi jeste pismo“, 9 → 12). Větší popisky se vedle sebe nevejdou všechny: ukáže se jen tolik, aby se nepřekryly.
export const PISMO = 12;
/** Odhad šířky textu v grafu (úzké znaky, zbytek jako číslice) – stačí na to, aby se popisky nepřekryly. */
export const sirkaTextu = (text, velikost = PISMO) => [...String(text)].reduce((a, z) => a + (/[\s.,il]/.test(z) ? 0.28 : /[tjfr]/.test(z) ? 0.38 : 0.62), 0) * velikost;
/** Střed popisku tak, aby se u pravého okraje obrázku neuřízl. */
export const uOkraje = (x, text, sirka, velikost = PISMO) => Math.min(x, sirka - 1 - sirkaTextu(text, velikost) / 2);
/** Kolikátý sloupec popsat, aby se popisky pod osou nepřekryly (1 = každý). */
export const krokPopisku = (texty, sirka, mezera = 4) => Math.max(1, Math.ceil((Math.max(...texty.map((t) => sirkaTextu(t))) + mezera) / sirka));
/** Z popisků [{ text, x, y, kotva? }] seřazených podle důležitosti nechá ty, které se nepřekryjí s důležitějšími. */
export function bezPrekryvu(popisky_, velikost = PISMO) {
  const dane = [];
  for (const p of popisky_) {
    const w = sirkaTextu(p.text, velikost);
    const od = p.kotva === 'start' ? p.x : p.x - w / 2;
    if (dane.every((d) => od >= d.do_ || od + w <= d.od || Math.abs(p.y - d.y) >= velikost * 0.95)) dane.push({ p, od, do_: od + w, y: p.y });
  }
  return new Set(dane.map((d) => d.p));
}
/** Popisky měsíců pod osou: při užších sloupcích každý druhý (poslední a vybraný vždy), rok jen tam, kde se vejde. */
function osaMesicu(body, sirka, xx, V, vybrany, trida = '') {
  const p = popisky(body);
  const krok = krokPopisku(p.map((x) => x.mesic), sirka, 2.5);
  const v = body.findIndex((b) => b.id === vybrany);
  const videt = (i) => i === v || ((body.length - 1 - i) % krok === 0 && (v < 0 || Math.abs(i - v) >= krok));
  const roky = p.map((x, i) => (x.rok ? i : -1)).filter((i) => i >= 0);
  return p.map((x, i) => {
    const t = `${trida} ${i === v ? 'vybrany' : ''}`.trim();
    const dalsi = roky.find((k) => k > i);
    return [videt(i) ? s('text', { x: xx(i), y: V - 17, 'text-anchor': 'middle', class: t }, x.mesic) : null,
      x.rok && !(dalsi && (dalsi - i) * sirka < 30) ? s('text', { x: xx(i), y: V - 5, 'text-anchor': 'middle', class: `rok ${t}` }, x.rok) : null];
  });
}
const cs = (v, des = 0) => new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: des }).format(v);
/** Krátké číslo do grafu: 84 381 → 84 tis. */
export const kratce = (v, des = 0) => (Math.abs(v) >= 10000 ? `${cs(v / 1000)} tis.` : cs(v, Math.abs(v) >= 100 ? 0 : des));

/** Hezký krok osy (1, 2, 5 × 10^n) a strop, ať jsou nejvýš 4–5 čar. */
function osa(max) {
  const surovy = (max || 1) / 4;
  const rad = 10 ** Math.floor(Math.log10(surovy));
  const krok = [1, 2, 2.5, 5, 10].map((k) => k * rad).find((k) => surovy <= k) || rad * 10;
  return { krok, strop: Math.ceil((max || 1) / krok - 1e-9) * krok };
}
export const legenda = (polozky) => h('p', { class: 'legenda' }, polozky.filter(Boolean).map((p) => h('span', null, h('i', { class: p.trida || '', style: p.barva ? { background: p.barva } : null }), p.nazev)));

const W = 360;
const L = 50;
const P = 8;
const T = 20;
const D = 32;
const mrizka = (strop, krok, y, des) => {
  const cary = [];
  for (let v = 0; v <= strop + 1e-9; v += krok) cary.push(s('line', { x1: L, x2: W - P, y1: y(v), y2: y(v), class: v ? 'mrizka' : 'zakladna' }), s('text', { x: L - 5, y: y(v) + 4.2, 'text-anchor': 'end' }, kratce(v, des)));
  return cary;
};
/** Klikací pruh přes celou výšku grafu (ťuknutí na měsíc). */
const zona = (b, i, sirka, V, vybrany, poVyberu, popis) => s('rect', { x: L + sirka * i, y: 2, width: sirka, height: V - 4, rx: 5, class: `zona ${b.id === vybrany ? 'vybrana' : ''}`, tabindex: poVyberu ? 0 : null, role: poVyberu ? 'button' : null, 'aria-label': popis,
  onclick: poVyberu ? () => poVyberu(b.id) : null, onkeydown: poVyberu ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); poVyberu(b.id); } } : null }, s('title', {}, popis));

let citac = 0;
/**
 * Skládané sloupce po měsících. body = [{ id: 'YYYY-MM-01', hodnoty: { klic: číslo }, faktura?, popis? }], rady = [{ klic, nazev,
 * barva }]. faktura = černá čárka; co je nad součtem řad, je červeně šrafované („navíc“). poVyberu(id) po ťuknutí.
 */
export function sloupce(body, rady, { jednotka = '', des = 0, vybrany = null, poVyberu = null, popisek = 'Vývoj po měsících', vyska = 218 } = {}) {
  const V = vyska;
  citac += 1;
  const vzor = `navic-${citac}`;
  const soucet = (b) => rady.reduce((a, r) => a + Math.max(0, b.hodnoty[r.klic] || 0), 0);
  const { krok, strop } = osa(Math.max(...body.map((b) => Math.max(soucet(b), b.faktura || 0)), 1e-9) * 1.06);
  const y = (v) => T + (V - T - D) * (1 - v / strop);
  const sirka = (W - L - P) / Math.max(body.length, 1);
  // Čísla nad sloupci: do sedmi měsíců všechna, jinak jen u vybraného; číslo patří k faktuře, ne k modelu nad ní
  const cisla = body.map((b, i) => {
    const horni = Math.max(soucet(b), b.faktura || 0);
    const text = kratce(b.faktura ?? soucet(b), des);
    return { id: b.id, text, x: uOkraje(L + sirka * i + sirka / 2, text, W, 11.5), y: y(b.faktura != null && y(b.faktura) - y(soucet(b)) > 16 ? b.faktura : horni) - 5 };
  });
  const cislaVidet = bezPrekryvu([...cisla].reverse().sort((a, b) => (b.id === vybrany) - (a.id === vybrany)).filter((c) => body.length <= 7 || c.id === vybrany), 11.5);
  return s('svg', { viewBox: `0 0 ${W} ${V}`, class: 'graf', role: 'img', 'aria-label': popisek },
    s('defs', {}, s('pattern', { id: vzor, width: 5, height: 5, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, s('rect', { width: 5, height: 5, fill: '#fdebed' }), s('rect', { width: 2, height: 5, fill: '#d0202e' }))),
    body.map((b, i) => zona(b, i, sirka, V, vybrany, poVyberu, `${nazevMesice(b.id)}: ${b.faktura != null ? `faktura ${cs(b.faktura, des)}, model ` : ''}${cs(soucet(b), des)} ${jednotka}`)),
    mrizka(strop, krok, y, des),
    body.map((b, i) => {
      const w = Math.min(sirka * 0.62, 30);
      const x = L + sirka * i + (sirka - w) / 2;
      const celkem = soucet(b);
      const horni = Math.max(celkem, b.faktura || 0);
      let dole = 0;
      const casti = rady.filter((r) => (b.hodnoty[r.klic] || 0) > strop / 400).map((r, k, vse) => {
        const v = b.hodnoty[r.klic];
        const vrch = k === vse.length - 1 && horni === celkem;
        const [y1, y2] = [y(dole + v), y(dole)];
        dole += v;
        const r_ = vrch ? Math.min(4, w / 2, y2 - y1) : 0;
        return s('path', { d: `M${x},${y2} V${y1 + r_} Q${x},${y1} ${x + r_},${y1} H${x + w - r_} Q${x + w},${y1} ${x + w},${y1 + r_} V${y2} Z`, fill: r.barva, class: 'dil' });
      });
      const navic = b.faktura != null && b.faktura - celkem > strop / 200
        ? s('rect', { x, y: y(b.faktura), width: w, height: y(celkem) - y(b.faktura), fill: `url(#${vzor})`, class: 'dil' }) : null;
      return s('g', { class: 'bez-mysi' }, casti, navic,
        b.faktura != null ? s('line', { x1: x - 3, x2: x + w + 3, y1: y(b.faktura), y2: y(b.faktura), class: 'faktura-cara' }) : null,
        cislaVidet.has(cisla[i]) ? s('text', { x: cisla[i].x, y: cisla[i].y, 'text-anchor': 'middle', class: 'hodnota' }, cisla[i].text) : null);
    }),
    s('g', { class: 'bez-mysi' }, osaMesicu(body, sirka, (i) => L + sirka * i + sirka / 2, V, vybrany)));
}

/** Čáry po měsících. rady = [{ klic, nazev, barva, carkovane? }], hodnoty chybějícího měsíce null = mezera. */
export function cary(body, rady, { jednotka = '', des = 1, vybrany = null, poVyberu = null, popisek = 'Vývoj cen', vyska = 198 } = {}) {
  const V = vyska;
  const vse = body.flatMap((b) => rady.map((r) => b.hodnoty[r.klic])).filter((x) => x != null);
  if (vse.length < 2) return h('p', { class: 'vedlejsi' }, 'Na graf je potřeba víc měsíců.');
  const { krok, strop } = osa(Math.max(...vse) * 1.08);
  const posledni = rady.map((r) => body.map((b) => b.hodnoty[r.klic]).findLast((v) => v != null)).filter((v) => v != null);
  const sirka = (W - L - P - Math.max(22, ...posledni.map((v) => sirkaTextu(cs(v, des))))) / Math.max(body.length, 1);   // vpravo místo na hodnotu na konci čáry
  const x = (i) => L + sirka * i + sirka / 2;
  const y = (v) => T + (V - T - D) * (1 - v / strop);
  // Hodnota na konci čáry jen tam, kde se popisky nepřekryjí (zbytek je v tabulce pod grafem)
  const konce = rady.map((r) => { const i = body.map((b) => b.hodnoty[r.klic]).findLastIndex((v) => v != null); return i < 0 ? null : { r, i, yy: y(body[i].hodnoty[r.klic]), v: body[i].hodnoty[r.klic] }; }).filter((k) => k && k.i === body.length - 1).sort((a, b) => a.yy - b.yy);
  const videt = konce.filter((k, i) => i === 0 || k.yy - konce[i - 1].yy >= 12);
  return s('svg', { viewBox: `0 0 ${W} ${V}`, class: 'graf', role: 'img', 'aria-label': popisek },
    body.map((b, i) => zona(b, i, sirka, V, vybrany, poVyberu, `${nazevMesice(b.id)}: ${rady.filter((r) => b.hodnoty[r.klic] != null).map((r) => `${r.nazev} ${cs(b.hodnoty[r.klic], 2)}`).join(', ')} ${jednotka}`)),
    mrizka(strop, krok, y, des),
    rady.map((r) => {
      const useky = [[]];
      body.forEach((b, i) => { const v = b.hodnoty[r.klic]; if (v == null) useky.push([]); else useky[useky.length - 1].push(`${x(i)},${y(v)}`); });
      return s('g', { class: 'bez-mysi' }, useky.filter((u) => u.length > 1).map((u) => s('polyline', { points: u.join(' '), class: `cara ${r.carkovane ? 'carkovane' : ''}`, stroke: r.barva })),
        r.carkovane ? null : body.map((b, i) => (b.hodnoty[r.klic] == null ? null : s('circle', { cx: x(i), cy: y(b.hodnoty[r.klic]), r: b.id === vybrany ? 4.6 : 3.6, fill: r.barva, class: 'bod' }))));
    }),
    videt.map((k) => s('text', { x: x(k.i) + 8, y: k.yy + 4.2, class: 'hodnota bez-mysi' }, cs(k.v, des))),
    osaMesicu(body, sirka, x, V, vybrany, 'bez-mysi'));
}
