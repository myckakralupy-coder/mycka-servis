// Srovnání let (jen správce): tržba podle počítadel (hotovost + karty + vysavače + flotily) po měsících,
// letos proti loňsku – jako Michalova tabulka „Tržby myčka – srovnání let“. Letošek bere ze spočítaných měsíců
// appky, starší roky z historie (čísla z Michalovy tabulky). Do listu Zápis se tržba propisuje s každým měsícem.
import { h } from '../ui.js';
import { hlavicka, obrazovka, pruhUkazky } from './spolecne.js';
import { trzbaPodlePocitadel, srovnaniLet, formatPromile, NAZVY_MESICU } from '../logika.js';
import { kc, velke, rokZAdresy, navigaceTrzeb } from './trzby_spolecne.js';

const SVG = 'http://www.w3.org/2000/svg';
function s(tag, attrs = {}, ...deti) {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, String(v));
  for (const d of deti.flat()) if (d != null) el.append(typeof d === 'string' ? document.createTextNode(d) : d);
  return el;
}
const ZKRATKY = ['led', 'úno', 'bře', 'dub', 'kvě', 'čvn', 'čvc', 'srp', 'zář', 'říj', 'lis', 'pro'];

/** Spojnicový graf dvou let (mezery tam, kde měsíc chybí). */
function graf(rok, ted, minule) {
  const S = 340; const V = 198; const L = 50; const P = 12; const T = 14; const D = 31;
  const max = Math.max(1, ...ted.filter((x) => x != null), ...minule.filter((x) => x != null));
  const krok = max > 400_000 ? 200_000 : max > 100_000 ? 100_000 : 50_000;
  const strop = Math.ceil(max / krok) * krok;
  const x = (i) => L + ((S - L - P) * i) / 11;
  const y = (h_) => T + (V - T - D) * (1 - h_ / strop);
  const rada = (hodnoty, trida) => {
    const useky = [];
    let usek = [];
    hodnoty.forEach((v, i) => { if (v == null) { if (usek.length) useky.push(usek); usek = []; } else usek.push([x(i), y(v)]); });
    if (usek.length) useky.push(usek);
    return s('g', { class: trida },
      useky.map((u) => s('polyline', { points: u.map((b) => b.join(',')).join(' ') })),
      hodnoty.map((v, i) => (v == null ? null : s('circle', { cx: x(i), cy: y(v), r: 3.5 }, s('title', {}, `${velke(NAZVY_MESICU[i])}: ${kc(v)}`)))));
  };
  const cary = [];
  for (let v = 0; v <= strop; v += krok) {
    cary.push(s('line', { x1: L, x2: S - P, y1: y(v), y2: y(v), class: 'mrizka' }),
      s('text', { x: L - 7, y: y(v) + 4.2, 'text-anchor': 'end' }, v ? `${v / 1000} tis.` : '0'));
  }
  return s('svg', { viewBox: `0 0 ${S} ${V}`, class: 'trzby-graf', role: 'img', 'aria-label': `Tržba podle počítadel ${rok} a ${rok - 1} po měsících` },
    cary,
    ZKRATKY.map((z, i) => s('text', { x: x(i), y: V - 11, 'text-anchor': 'middle' }, z)),
    rada(minule, 'rada minule'),
    rada(ted, 'rada ted'));
}

export async function obrazovkaSrovnani(ctx) {
  const rok = rokZAdresy(ctx);
  const [radky, radkyMinule] = await Promise.all([ctx.data.trzby(rok), ctx.data.trzby(rok - 1)]);
  const historie = ctx.zaklad.nastaveni.spravce_trzby_historie || {};
  const ted = trzbaPodlePocitadel(radky, historie[rok]);
  const minule = trzbaPodlePocitadel(radkyMinule, historie[rok - 1]);
  const sr = srovnaniLet(ted, minule);
  const sipka = (p) => (p == null ? '' : p > 0 ? 'nahoru' : p < 0 ? 'dolu' : '');

  return h('div', null,
    hlavicka(ctx, 'Tržby', { pod: 'Srovnání let – jen pro tebe' }),
    obrazovka(
      pruhUkazky(ctx),
      navigaceTrzeb('srovnani', rok, `${rok} proti ${rok - 1}`),
      h('section', { class: 'karta trzby-srovnani' },
        h('div', { class: 'trzby-velke' },
          h('div', null, h('span', null, `${rok} (porovnatelné měsíce)`), h('b', null, kc(sr.celkemTed))),
          h('div', null, h('span', null, `${rok - 1}`), h('b', null, kc(sr.celkemMinule)))),
        sr.pocet ? h('p', { class: `trzby-srovnani-rozdil ${sipka(sr.promile)}` },
          `${sr.rozdil >= 0 ? '+' : '−'}${kc(Math.abs(sr.rozdil))} (${formatPromile(sr.promile)}) za ${sr.pocet} ${sr.pocet === 1 ? 'měsíc' : sr.pocet < 5 ? 'měsíce' : 'měsíců'}`)
          : h('p', { class: 'vedlejsi' }, 'Zatím žádný měsíc, který by šel porovnat.'),
        h('div', { class: 'trzby-graf-obal' }, graf(rok, ted, minule)),
        h('p', { class: 'trzby-legenda' }, h('i', { class: 'ted' }), ` ${rok} `, h('i', { class: 'minule' }), ` ${rok - 1}`)),
      h('section', { class: 'karta' },
        h('table', { class: 'trzby-tabulka-srovnani' },
          h('thead', null, h('tr', null, h('th', null, 'Měsíc'), h('th', null, String(rok)), h('th', null, String(rok - 1)), h('th', null, 'Rozdíl'))),
          h('tbody', null, sr.radky.map((r) => h('tr', null,
            h('td', null, velke(NAZVY_MESICU[r.mesic - 1])),
            h('td', null, r.ted == null ? '–' : kc(r.ted)),
            h('td', null, r.minule == null ? '–' : kc(r.minule)),
            h('td', { class: sipka(r.promile) }, r.rozdil == null ? '' : formatPromile(r.promile))))),
          h('tfoot', null, h('tr', null, h('td', null, 'Porovnatelné'), h('td', null, kc(sr.celkemTed)), h('td', null, kc(sr.celkemMinule)),
            h('td', { class: sipka(sr.promile) }, formatPromile(sr.promile))))),
        h('p', { class: 'vedlejsi' }, 'Tržba podle počítadel = hotovost + karty + vysavače + flotily. ',
          `${rok - 1} ${Object.keys(historie[rok - 1] || {}).length ? 'je z tvé tabulky Srovnání let' : 'z appky'}; měsíce bez karet (leden–květen 2025) nejdou porovnat.`))));
}
