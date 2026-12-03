// Karta počasí na úvodní obrazovce: předpověď ČHMÚ pro U Dýhárny 1162 na 24 hodin.
// Data připravuje scripts/pocasi.py (GitHub Actions každou hodinu) do pocasi.json vedle aplikace.
import { h, nahrad, panel } from '../ui.js';
import {
  pocasiNa24h, popisHodiny, formatTeplota, formatMm, formatCas, dnesISO, pridejDny, formatDatum, rimZPredpovedi,
  namerenoCerstve, formatTeplotaPresne, trendTeploty,
} from '../logika.js';
import { nactiSud, kratkyRecept } from './rim_sud.js';

const STUPNE = { zluta: 'Žlutá', oranzova: 'Oranžová', cervena: 'Červená' };
const DRUHY = { dnes: 'Dnes', noc: 'V noci', zitra: 'Zítra' };

/** Karta se vykreslí hned a předpověď do ní doplní, až dorazí (úvod na počasí nečeká). */
export function kartaPocasi(ctx, { priPocasi } = {}) {
  const karta = h('section', { class: 'karta pocasi' },
    h('h2', null, '🌤️ Počasí'), h('p', { class: 'popis' }, 'Načítám předpověď…'));
  ctx.data.pocasi()
    .then((p) => {
      const v = vykresli(karta, p);
      priPocasi?.(v);
      // Když je sud zkalibrovaný, místo řádku tabulky ukázat dnešní kanystr podle stavu sudu.
      const odkaz = karta.querySelector('.pocasi-rim .hlavni');
      if (v && odkaz) {
        nactiSud(ctx, { pocasi: p }).then((sud) => {
          const recept = kratkyRecept(sud);
          if (recept) nahrad(odkaz, h('b', null, 'RIM: '), recept);
        }).catch(() => {});
      }
    })
    .catch(() => karta.remove());
  return karta;
}

/** „18:00“, „zítra 9:00“ nebo „1. 12. 9:00“ podle toho, kdy to je. */
export function kdy(ts) {
  if (!ts) return '';
  const den = dnesISO(new Date(ts));
  const dnes = dnesISO();
  if (den === dnes) return formatCas(ts);
  if (den === pridejDny(dnes, 1)) return `zítra ${formatCas(ts)}`;
  return `${formatDatum(den)} ${formatCas(ts)}`;
}

function vykresli(karta, p) {
  const v = pocasiNa24h(p);
  const namereno = namerenoCerstve(p);
  if (!v && !namereno) { karta.remove(); return null; }
  if (!v) {
    // Předpověď chybí, ale naměřená teplota je – karta ukáže aspoň ji.
    nahrad(karta,
      h('div', { class: 'pocasi-hlava' }, h('div', { class: 'hlavni' },
        h('h2', null, 'Počasí · U Dýhárny'), h('p', { class: 'popis' }, 'Předpověď se teď nepodařilo načíst.'))),
      radekNamereno(namereno),
      h('p', { class: 'zdroj' }, zdroj(p, { stariMin: null })));
    return { ted: null, hodiny: [], souhrn: null, texty: [], vystrahy: [], namereno };
  }
  const { ted, hodiny, souhrn, texty, vystrahy } = v;
  const rim = rimZPredpovedi(p);
  const popisTed = ted ? popisHodiny(ted) : null;
  const text = texty[0];
  nahrad(karta,
    h('div', { class: 'pocasi-hlava' },
      ted ? h('div', { class: 'pocasi-ted-sloupec' },
        h('div', { class: 'pocasi-ted', 'aria-label': `Teď podle předpovědi ${formatTeplota(ted.t)}, ${popisTed.text}` },
          h('span', { class: 'pocasi-symbol', 'aria-hidden': 'true' }, popisTed.symbol),
          h('span', { class: 'pocasi-teplota' }, formatTeplota(ted.t))),
        h('small', { class: 'pocasi-druh' }, 'předpověď')) : null,
      h('div', { class: 'hlavni' },
        h('h2', null, 'Počasí · U Dýhárny'),
        h('p', { class: 'popis' }, text ? (text.uvod || text.pocasi) : popisTed?.text))),
    namereno ? radekNamereno(namereno) : null,
    vystrahy.map((x) => h('button', { class: `vystraha ${x.stupen}`, onclick: () => detailVystrahy(x) },
      h('span', { 'aria-hidden': 'true' }, '⚠️'),
      h('span', { class: 'hlavni' }, h('b', null, x.udalost), ` · ${[x.od && `od ${kdy(x.od)}`, x.do && `do ${kdy(x.do)}`].filter(Boolean).join(' ')}`))),
    hodiny.length > 1 ? h('div', { class: 'pocasi-pas', role: 'list', 'aria-label': 'Předpověď po hodinách' },
      hodiny.map((x, i) => bunka(x, i === 0))) : null,
    souhrn ? h('p', { class: 'pocasi-souhrn' }, souhrnText(souhrn, ted)) : null,
    rim && rim.min.t <= 0 ? h('a', { class: 'pocasi-rim', href: '#/rim' },
      h('span', { 'aria-hidden': 'true' }, '🧪'),
      h('span', { class: 'hlavni' }, h('b', null, 'Nemrzka do RIMu: '),
        `${String(rim.radek.koncentrat).replace('.', ',')} l koncentrátu na kanystr (řádek do ${rim.radek.teplota} °C)`.replace('do -', 'do −')),
      h('span', { 'aria-hidden': 'true' }, '›')) : null,
    texty.length ? h('details', { class: 'pocasi-text' },
      h('summary', null, 'Předpověď ČHMÚ pro Středočeský kraj'),
      texty.map((t) => h('div', { class: 'pocasi-obdobi' },
        h('b', null, `${DRUHY[t.druh] || ''} ${kdy(t.od)} – ${kdy(t.do)}`),
        [t.pocasi, t.teplota, t.vitr, t.srazky && `Srážky: ${t.srazky}`].filter(Boolean).map((r) => h('p', null, r))))) : null,
    h('p', { class: 'zdroj' }, zdroj(p, v)));
  return { ...v, namereno };
}

/** Skutečně naměřená teplota (stanice ČHMÚ), zřetelně oddělená od předpovědi; s trendem za poslední hodiny. */
function radekNamereno(n) {
  const kde = `stanice ČHMÚ ${n.stanice}${n.km != null ? `, ${String(n.km).replace('.', ',')} km` : ''}`;
  const trend = trendTeploty(n);
  return h('div', { class: 'pocasi-namereno',
    'aria-label': `Naměřeno ${formatTeplotaPresne(n.t)} v ${formatCas(n.cas)}, ${kde}${trend ? `, ${trend.text}` : ''}` },
    h('span', { class: 'pocasi-namereno-ikona', 'aria-hidden': 'true' }, '🌡️'),
    h('span', { class: 'pocasi-namereno-text' },
      h('small', null, 'Naměřeno'),
      h('b', { class: n.t <= 0 ? 'mraz' : '' }, formatTeplotaPresne(n.t),
        trend ? h('span', { class: `pocasi-trend ${trend.smer}`, 'aria-hidden': 'true' }, ` ${trend.sipka}`) : null)),
    h('span', { class: 'pocasi-namereno-kde' },
      trend ? h('span', { class: `pocasi-trend-text ${trend.smer}` }, trend.text) : null,
      `v ${formatCas(n.cas)} · ${kde}`),
    grafPrubehu(n.prubeh));
}

/** Malý graf naměřené teploty za posledních 6 hodin; přerušovaná čára je 0 °C (když jí průběh prochází). */
function grafPrubehu(prubeh) {
  const body = (prubeh || []).filter((x) => Array.isArray(x) && Number.isFinite(x[1]));
  if (body.length < 3) return null;
  const W = 96;
  const H = 30;
  const od = Date.parse(body[0][0]);
  const do_ = Date.parse(body.at(-1)[0]);
  const t = body.map((x) => x[1]);
  const min = Math.min(...t, 0 < Math.min(...t) && Math.min(...t) < 1.5 ? 0 : Infinity);
  const max = Math.max(...t, -1.5 < Math.max(...t) && Math.max(...t) < 0 ? 0 : -Infinity);
  const rozsah = Math.max(max - min, 1);
  const x = (cas) => (do_ > od ? ((Date.parse(cas) - od) / (do_ - od)) * (W - 4) + 2 : W / 2);
  const y = (v) => H - 3 - ((v - min) / rozsah) * (H - 6);
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('class', 'pocasi-prubeh');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `Naměřená teplota za posledních ${Math.round((do_ - od) / 3600e3)} hodin: od ${formatTeplotaPresne(t[0])} do ${formatTeplotaPresne(t.at(-1))}`);
  const prvek = (tag, atributy) => {
    const el = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(atributy)) el.setAttribute(k, v);
    svg.append(el);
    return el;
  };
  if (min < 0 && max > 0) prvek('line', { x1: 0, x2: W, y1: y(0), y2: y(0), class: 'nula' });
  prvek('polyline', { points: body.map((b) => `${x(b[0]).toFixed(1)},${y(b[1]).toFixed(1)}`).join(' '), class: 'cara' });
  prvek('circle', { cx: x(body.at(-1)[0]).toFixed(1), cy: y(t.at(-1)).toFixed(1), r: 2.4, class: 'tecka' });
  const titulek = document.createElementNS(ns, 'title');
  titulek.textContent = 'Naměřeno za posledních 6 hodin';
  svg.prepend(titulek);
  return svg;
}

function bunka(x, prvni) {
  const { symbol, text } = popisHodiny(x);
  return h('div', { class: 'hodina', role: 'listitem', 'aria-label': `${prvni ? 'teď' : formatCas(x.cas)}: ${formatTeplota(x.t)}, ${text}` },
    h('span', { class: 'cas' }, prvni ? 'teď' : formatCas(x.cas)),
    h('span', { class: 'symbol', 'aria-hidden': 'true' }, symbol),
    h('b', { class: x.t <= 0 ? 'mraz' : '' }, formatTeplota(x.t)),
    h('span', { class: 'mm' }, (x.srazky ?? 0) >= 0.1 ? formatMm(x.srazky).replace(' mm', '') : ' '));
}

function souhrnText(s, ted) {
  const casti = [`${formatTeplota(s.min.t)} až ${formatTeplota(s.max.t)}`];
  if (s.srazky >= 0.1) casti.push(`srážky ${formatMm(s.srazky)}${s.snih >= s.srazky / 2 ? ' (sníh)' : s.snih >= 0.1 ? ' (i sníh)' : ''}`);
  else casti.push('bez srážek');
  if (s.vitr) casti.push(`vítr do ${Math.round(s.vitr)} m/s${s.naraz >= 10 ? `, nárazy ${Math.round(s.naraz)}` : ''}`);
  if (s.min.t <= 0) casti.push(ted && ted.t > 0 && s.mrazOd ? `❄️ mráz od ${kdy(s.mrazOd)}` : `❄️ mráz, nejníž ${formatTeplota(s.min.t)} (${kdy(s.min.cas)})`);
  return `Na 24 h: ${casti.join(' · ')}`;
}

function zdroj(p, v) {
  const casti = [];
  if (p.ukazka) casti.push('Ukázková data – skutečná předpověď se načte po spuštění na webu.');
  casti.push(h('span', null, 'Zdroj dat: ', h('a', { href: 'https://www.chmi.cz', target: '_blank', rel: 'noopener' }, 'ČHMÚ'),
    ' (', h('a', { href: 'https://creativecommons.org/licenses/by/4.0/deed.cs', target: '_blank', rel: 'noopener' }, 'CC BY 4.0'), ')'));
  if (p.model?.nazev) casti.push(`model ${p.model.nazev}`);
  if (p.vytvoreno) casti.push(`aktualizováno ${kdy(p.vytvoreno)}`);
  if (v.stariMin != null && v.stariMin > 180) casti.push('⚠️ předpověď se delší dobu neobnovila');
  return casti.flatMap((c, i) => (i ? [' · ', c] : [c]));
}

function detailVystrahy(x) {
  panel({
    titulek: `⚠️ ${x.udalost}`,
    podtitulek: `${STUPNE[x.stupen] || 'Žlutá'} výstraha ČHMÚ pro Kralupsko · ${[x.od && `od ${kdy(x.od)}`, x.do && `do ${kdy(x.do)}`].filter(Boolean).join(' ')}`,
    obsah: (zavrit) => h('div', null,
      x.popis ? h('p', null, x.popis) : null,
      x.pokyny ? h('p', null, h('b', null, 'Doporučení: '), x.pokyny) : null,
      h('p', { class: 'zdroj' }, 'Zdroj: ČHMÚ'),
      h('button', { class: 'tl svetle plne velke', onclick: () => zavrit() }, 'Zavřít')),
  });
}
