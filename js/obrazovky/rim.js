// Ředění RIMu nemrznoucí směsí: kolik koncentrátu −80 do kanystru 25 l nebo do sudu podle noční teploty.
// Tabulka z Notionu (Michal, 14. 11. 2026), striktně z tabulky bez rezervy (29. 11.); noční minimum nabídne předpověď ČHMÚ.
import { h, nahrad } from '../ui.js';
import { hlavicka, obrazovka, pruhUkazky } from './spolecne.js';
import { kartaSudu } from './rim_sud.js';
import {
  radekRim, pridatDoSudu, ochranaRim, rimZPredpovedi, formatTeplota, formatCas, RIM_KONCENTRAT, RIM_KANYSTR, RIM_SUD,
  dnesISO, pridejDny, formatDatum,
} from '../logika.js';

const cz = (x, des = 1) => new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: des }).format(x);
const l = (x) => `${cz(x)} l`;
const VZPLANUTI = [[0.12, '~50 °C'], [0.28, '~37 °C'], [0.36, '~31 °C'], [0.5, '~27 °C'], [1, '~18–20 °C']];

function kdy(ts) {
  const den = dnesISO(new Date(ts));
  const dnes = dnesISO();
  if (den === dnes) return `dnes ${formatCas(ts)}`;
  if (den === pridejDny(dnes, 1)) return `zítra ${formatCas(ts)}`;
  return `${formatDatum(den)} ${formatCas(ts)}`;
}

export async function obrazovkaRim(ctx) {
  let teplota = -5;
  let rucne = false;
  let predpoved = null;

  const vysledek = h('div');
  const predpovedKarta = h('section', { class: 'karta rim-predpoved' }, h('p', { class: 'popis' }, 'Načítám předpověď ČHMÚ…'));
  const ukazatel = h('output', { class: 'rim-teplota', 'aria-live': 'polite' });
  const objem = h('input', { class: 'vstup', type: 'number', inputmode: 'decimal', min: '0', max: '200', step: '1', value: '100', 'aria-label': 'Kolik litrů je v sudu', oninput: () => vykresli() });
  const uzKonc = h('input', { class: 'vstup', type: 'number', inputmode: 'decimal', min: '0', max: '120', step: '0.5', value: '0', 'aria-label': 'Kolik koncentrátu už v sudu je', oninput: () => vykresli() });
  const sudVysledek = h('div', { class: 'rim-sud-vysledek', 'aria-live': 'polite' });
  const vzplanuti = h('table', { class: 'rim-tabulka male' });

  const nastav = (t) => { teplota = Math.max(-30, Math.min(0, t)); rucne = true; vykresli(); };

  function vykresli() {
    const r = radekRim(teplota);
    ukazatel.textContent = `${teplota === 0 ? '0' : `−${-teplota}`} °C`;
    const casti = [[3, 'mafra', 'MA-FRA Power Wheel'], [2, 'ehrle', 'Ehrle WheelCleaner'], [r.koncentrat, 'koncentrat', 'Koncentrát −80'], [r.voda, 'voda', 'Voda']];
    nahrad(vysledek,
      h('div', { class: 'rim-vysledek' },
        h('div', { class: 'rim-kanystr', 'aria-hidden': 'true' },
          h('div', { class: 'rim-kanystr-telo' }, casti.slice().reverse().map(([x, trida]) => h('div', { class: `rim-vrstva ${trida}`, style: { flexGrow: String(x) } }))),
          h('span', null, '25 l')),
        h('div', { class: 'rim-cisla' },
          h('p', { class: 'rim-hlavni' }, h('b', null, l(r.koncentrat)), ' koncentrátu −80'),
          h('p', { class: 'rim-podnadpis' }, `na kanystr 25 l · řádek „do ${r.teplota} °C“`.replace('do -', 'do −')),
          h('ul', { class: 'rim-slozeni' }, casti.map(([x, trida, nazev]) => h('li', null,
            h('i', { class: `rim-vrstva ${trida}` }), h('span', null, nazev), h('b', null, l(x))))),
          h('p', { class: 'rim-sud' }, 'Celý sud 120 l namíchat znovu: ', h('b', null, `${l(r.sud)} koncentrátu`)))));

    // Přilít do sudu, kde už směs je (přilitím objem přibude).
    const V = Number(String(objem.value).replace(',', '.')) || 0;
    const K = Number(String(uzKonc.value).replace(',', '.')) || 0;
    const ted = V > 0 ? Math.min(1, K / V) : 0;
    const vydrzi = ochranaRim(ted);
    const pridat = pridatDoSudu({ objem: V, koncentrat: K, podil: r.podil });
    nahrad(sudVysledek,
      V <= 0 ? h('p', { class: 'popis' }, 'Zadej, kolik litrů je v sudu.')
        : pridat > 0 ? h('p', { class: 'rim-pridat' }, 'Přilij ', h('b', null, `${l(pridat)} koncentrátu`), ` → v sudu bude ${l(V + pridat)}, vydrží do ${r.teplota} °C.`.replace('do -', 'do −'))
          : h('p', { class: 'rim-pridat ok' }, '✓ Stačí, nic nepřilévej.'),
      V > 0 ? h('p', { class: 'popis' }, `Teď: ${cz(ted * 100)} % koncentrátu → ${vydrzi == null ? 'nevydrží ani 0 °C (bez nemrzky mrzne kolem −1 °C)' : `vydrží do ${vydrzi} °C`.replace('do -', 'do −')}.`) : null);

    // Vzplanutí – zvýrazní řádek, kam spadá namíchaná směs.
    const radekVzp = VZPLANUTI.findIndex(([podil]) => r.podil <= podil + 1e-9);
    nahrad(vzplanuti,
      h('thead', null, h('tr', null, h('th', null, 'Koncentrátu ve směsi'), h('th', null, 'Bod vzplanutí (odhad)'))),
      h('tbody', null, VZPLANUTI.map(([podil, t], i) => h('tr', { class: i === radekVzp ? 'zvyraznit' : '' },
        h('td', null, podil === 1 ? 'čistý koncentrát −80' : `${cz(podil * 100, 0)} %`), h('td', null, t)))));

    vykresliPredpoved();
  }

  function vykresliPredpoved() {
    if (predpoved === undefined) { nahrad(predpovedKarta, h('p', { class: 'popis' }, 'Předpověď ČHMÚ teď není k dispozici – nastav teplotu ručně.')); return; }
    if (!predpoved) return;
    const { min, radek } = predpoved;
    const navrh = Math.max(-30, Math.min(0, Math.floor(min.t + 1e-9)));
    nahrad(predpovedKarta,
      h('div', { class: 'radek' },
        h('div', { class: 'rim-predpoved-ikona', 'aria-hidden': 'true' }, min.t <= 0 ? '🌡️' : '☀️'),
        h('div', { class: 'hlavni' },
          h('b', null, `Předpověď ČHMÚ na 24 h: nejníž ${formatTeplota(min.t)} (${kdy(min.cas)})`),
          h('p', { class: 'popis' }, min.t > 0
            ? 'Nemrzne – nemrzku přidávat nemusíš.'
            : `Řádek do ${radek.teplota} °C: ${l(radek.koncentrat)} na kanystr 25 l, v sudu 120 l ${l(radek.sud)}.`.replace(/do -/g, 'do −'))),
        min.t <= 0 && (rucne || teplota !== navrh)
          ? h('button', { class: 'tl svetle', onclick: () => { teplota = navrh; rucne = false; vykresli(); } }, 'Použít') : null));
  }

  ctx.data.pocasi().then((p) => {
    predpoved = rimZPredpovedi(p) || undefined;
    if (predpoved && !rucne) teplota = Math.max(-30, Math.min(0, Math.floor(predpoved.min.t + 1e-9)));
    vykresli();
  }).catch(() => { predpoved = undefined; vykresli(); });
  vykresli();

  const rychle = [0, -2, -5, -10, -15, -20];
  return h('div', null,
    hlavicka(ctx, 'Ředění RIMu', { zpet: '/vice', pod: 'Nemrznoucí směs – koncentrát −80' }),
    obrazovka(
      pruhUkazky(ctx),
      kartaSudu(ctx),
      h('h2', { class: 'sekce-titulek' }, 'Ruční výpočet podle teploty'),
      predpovedKarta,
      h('section', { class: 'karta rim-hlavni-karta' },
        h('div', { class: 'rim-volba' },
          h('span', { class: 'label' }, 'Noční minimum'),
          h('div', { class: 'rim-stepper' },
            h('button', { class: 'tl svetle', type: 'button', 'aria-label': 'Chladněji o 1 °C', onclick: () => nastav(teplota - 1) }, '−'),
            ukazatel,
            h('button', { class: 'tl svetle', type: 'button', 'aria-label': 'Tepleji o 1 °C', onclick: () => nastav(teplota + 1) }, '+'))),
        h('div', { class: 'filtry rychle-teploty' }, rychle.map((t) => h('button', { type: 'button', onclick: () => nastav(t) }, t === 0 ? '0 °C' : `−${-t} °C`))),
        vysledek),
      h('section', { class: 'karta' },
        h('h2', null, '🛢️ Přilít do sudu, kde už směs je'),
        h('div', { class: 'rim-sud-vstupy' },
          h('div', { class: 'pole' }, h('div', { class: 'label' }, 'V sudu je (l)'), objem),
          h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Z toho koncentrátu (l)'), uzKonc)),
        sudVysledek,
        h('p', { class: 'zdroj' }, 'Počítá i s tím, že přilitý koncentrát objem zvětší.')),
      h('section', { class: 'karta rim-tipy' },
        h('h2', null, '📌 Jak tabulku číst'),
        h('ul', null,
          h('li', null, h('b', null, 'Striktně podle tabulky, bez rezervy'), ' – počítá s tím, že vedení má stejnou teplotu jako vzduch (i za jasné noci a ve větru).'),
          h('li', null, 'Po přidání do sudu ', h('b', null, 'propláchni pistole, dokud nepoteče nová směs'), ' – ve vedení je jinak pořád ta stará.'),
          h('li', null, 'Je to výpočet (±1 °C) – po první mrazivé noci zkontroluj pistoli.'),
          h('li', null, 'Mrzne jen vedení venku a pistole. Bez nemrzky mrzne RIM kolem −1 °C.'),
          h('li', null, '7. 11. 2026: v sudu 2,5 l koncentrátu (≈ 2 %), venku −2,9 °C → RIM zamrzl.'))),
      h('section', { class: 'karta rim-pozor' },
        h('h2', null, '⚠️ Na co dát pozor'),
        h('ul', null,
          h('li', null, h('b', null, 'Kanystr koncentrátu'), ' hoří už při pokojové teplotě → zavřený, dál od relé a topení.'),
          h('li', null, 'Sud do ~30 % (≈ −18 °C) je v technické místnosti v pohodě.')),
        h('p', { class: 'popis' }, 'Bod vzplanutí = od jaké teploty kapaliny jdou páry zapálit jiskrou nebo plamenem. Samo to nechytne.'),
        vzplanuti),
      h('details', { class: 'karta rim-cela' },
        h('summary', null, 'Celá tabulka (kanystr 25 l a sud 120 l)'),
        h('table', { class: 'rim-tabulka' },
          h('thead', null, h('tr', null, h('th', null, 'Noční minimum'), h('th', null, 'Koncentrát'), h('th', null, 'Voda'), h('th', null, 'Ve směsi'), h('th', null, 'Sud 120 l'))),
          h('tbody', null, RIM_KONCENTRAT.map((k, i) => h('tr', null,
            h('td', null, i === 0 ? 'do 0 °C' : `do −${i} °C`), h('td', null, l(k)), h('td', null, l(20 - k)),
            h('td', null, `${cz((k / RIM_KANYSTR) * 100)} %`), h('td', null, l((k * RIM_SUD) / RIM_KANYSTR)))))),
        h('p', { class: 'zdroj' }, 'Základ na kanystr: 3 l MA-FRA Power Wheel P0604, 2 l Ehrle CW WheelCleaner a 20 l vody, v zimě část vody nahradí koncentrát −80. Tabulka je podle etikety Starline Screenwash −80 (jen s vodou: 1:1 → −30 °C, 1:2 → −15 °C, 1:3 → −8 °C) – poměr koncentrát : voda, Mafra a Ehrle se nepočítají. Složení: etanol.'))));
}
