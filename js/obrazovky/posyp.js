// Posyp: když podle kamer sněží nebo když mrzne, svítí na úvodu všem „Je potřeba posypat“, dokud někdo neťukne
// „✓ Posypáno“. Ťuknutí podepíše databáze (kdo a v kolik) a razítko uvidí všichni. Posyp platí 6 hodin,
// pak se při dalším sněžení nebo mrazu hlásí znovu. Vyskakovací upozornění dostane každý nejvýš jednou za 6 hodin.
import { h, nahrad, panel, potvrd, toast } from '../ui.js';
import { pocasiZKamer, posyp, stavPosypu, formatTeplota, formatCas, POSYP_PLATI_H } from '../logika.js';

const ZNOVU_MS = POSYP_PLATI_H * 60 * 60 * 1000;
const DUVODY = ['snezi', 'mrzne'];
const klic = (ctx, duvod) => `mycka.hlaskaPosyp.${ctx.ja?.id}.${duvod}`;
const stupne = (t) => formatTeplota(t).replace('°', ' °C');
const cislo = (x) => new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 1 }).format(x);

/** Ukázka: aby upozornění šlo vyzkoušet znovu. */
export function zapomenHlaskyPosypu(ctx) {
  for (const d of DUVODY) { try { localStorage.removeItem(klic(ctx, d)); } catch { /* bez úložiště */ } }
}

// Sníh a teplota z přehledu kamer nejsou měřené na myčce: MyckaCam je bere po hodinách z Open-Meteo
// (model pro Kralupy, ne stanice). Proto „podle počasí“, ne „podle kamer“ ani „venku je“.
function proc(p) {
  if (p.duvod === 'snezi') {
    return `Podle počasí sněží${p.snih ? ` (${cislo(p.snih)} cm/h)` : ''}${p.mrzne ? ` a mrzne, ${stupne(p.teplota)}` : ''}.`;
  }
  return `Podle počasí mrzne, ${stupne(p.teplota)}.`;
}

/** Data můžou dorazit dřív, než je úvod na obrazovce – upozornění počká (nejvýš 5 s), jinak se nezobrazí. */
function kdyzNaObrazovce(uzel, fn, pokusu = 20) {
  if (uzel.isConnected) fn();
  else if (pokusu > 0) setTimeout(() => kdyzNaObrazovce(uzel, fn, pokusu - 1), 250);
}

/**
 * Hlídání posypu na úvodu. Karta kamer a karta počasí sem posílají svá data, jak dorazí.
 * Vrací místo pro kartu posypu a funkce pro obě karty.
 */
export function hlidaniPosypu(ctx, hlavicka) {
  const misto = h('div');
  let kamery = null;
  let teplotaChmu = null;
  let posypy = [];
  let posypyNacteny = false;   // dokud nevíme, jestli už někdo posypal, nic se nehlásí
  let hotovo = false;
  let odesilam = false;

  const kdo = (p) => (p.zapsal ? ctx.jmeno(p.zapsal) : '–');
  const razitko = (p) => `${formatCas(p.kdy)} · ${kdo(p)}`;
  const razitkoUzel = (p) => h('div', { class: 'razitko-posyp', role: 'img', 'aria-label': `Posypáno v ${formatCas(p.kdy)}, ${kdo(p)}` },
    h('small', null, 'Posypáno'), h('b', null, formatCas(p.kdy)), h('span', null, kdo(p)));

  const odkliknout = async (p) => {
    if (odesilam) return;
    odesilam = true;
    try {
      const novy = await ctx.data.zapisPosyp({ duvod: p.duvod, teplota: p.teplota == null ? null : Math.round(p.teplota * 10) / 10 });
      posypy = [novy, ...posypy];
      toast(novy.vFronte ? 'Posypáno – odešle se, až bude signál.' : 'Posypáno ✓ Díky!');
      prepocitej();
    } catch (e) { ctx.chyba(e); } finally { odesilam = false; }
  };

  const zrusit = async (x) => {
    if (!await potvrd('Zrušit posyp?', `Smaže se ťuknutí ${razitko(x)}. Hodí se jen při omylu.`, { ano: 'Zrušit posyp', nebezpecne: true })) return;
    try {
      await ctx.data.zrusPosyp(x.id);
      posypy = posypy.filter((y) => y.id !== x.id);
      prepocitej();
    } catch (e) { ctx.chyba(e); }
  };

  function prepocitej() {
    const p = posyp({ kamery, teplotaChmu });
    const s = stavPosypu({ potreba: Boolean(p), posypy });
    hotovo = s.hotovo;
    const stav = [];
    if (kamery) stav.push(kamery.snezi ? '🌨️ sněží' : 'nesněží');
    if (p?.mrzne) stav.push('🧊 mrzne');
    if (hlavicka) {
      nahrad(hlavicka, stav.length ? stav.join(' · ') : null,
        p && posypyNacteny ? h('span', { class: `posyp-hlavicka${s.hotovo ? ' hotovo' : ''}` }, s.hotovo ? `✓ posypáno ${formatCas(s.posledni.kdy)}` : '🧂 posypat!') : null);
    }
    if (!p || !posypyNacteny) { nahrad(misto); return; }

    if (s.hotovo) {
      const muzeZrusit = (x) => ctx.spravce || (x.zapsal === ctx.ja?.id && Date.now() - Date.parse(x.zapsano || x.kdy) < 3600000);
      nahrad(misto, h('section', { class: 'karta posyp hotovo', 'aria-live': 'polite' },
        h('div', { class: 'posyp-hlava' },
          h('div', { class: 'posyp-ikona', 'aria-hidden': 'true' }, '🧂'),
          h('div', { class: 'hlavni' },
            h('h2', null, 'Je posypáno'),
            h('p', { class: 'popis' }, `Když bude pořád sněžit nebo mrznout, ozve se znovu v ${formatCas(s.platnyDo)}.`)),
          razitkoUzel(s.posledni)),
        s.dnesni.length > 1 ? h('ul', { class: 'posyp-dnes', 'aria-label': 'Dnešní posypy' },
          h('li', { class: 'posyp-dnes-nadpis' }, 'Dnes:'),
          s.dnesni.map((x) => h('li', null, razitko(x)))) : null,
        muzeZrusit(s.posledni) ? h('button', { class: 'tl text posyp-zrusit', onclick: () => zrusit(s.posledni) }, 'Zrušit (omyl)') : null));
      return;
    }

    nahrad(misto, h('section', { class: 'karta posyp', role: 'alert' },
      h('div', { class: 'posyp-hlava' },
        h('div', { class: 'posyp-ikona', 'aria-hidden': 'true' }, p.duvod === 'snezi' ? '🌨️' : '🧊'),
        h('div', { class: 'hlavni' },
          h('h2', null, 'Je potřeba posypat'),
          h('p', { class: 'popis' }, proc(p)))),
      h('button', { class: 'tl velke plne posyp-tl', onclick: () => odkliknout(p) }, '✓ Posypáno'),
      h('p', { class: 'posyp-posledni' }, s.posledni ? `Naposledy posypáno: ${razitko(s.posledni)}` : 'Ťukni, až bude posypáno – ostatní uvidí kdo a v kolik.')));
    // Než se upozornění ukáže, mohl už někdo ťuknout „Posypáno“ – pak nevyskočí.
    kdyzNaObrazovce(misto, () => { if (!hotovo) upozorni(ctx, p, () => odkliknout(p)); });
  }

  ctx.data.posypy(new Date(Date.now() - 24 * 3600000).toISOString())
    .then((v) => { posypy = v || []; })
    .catch(() => { /* bez signálu a bez uložené kopie: hlásí se, jako by nikdo neposypal */ })
    .finally(() => { posypyNacteny = true; prepocitej(); });

  return {
    misto,
    priKamerach: (stavKamer) => { kamery = pocasiZKamer(stavKamer?.pocasi); prepocitej(); },
    // Předpověď teď a naměřeno na stanici ČHMÚ – platí nižší z obou, ať se raději posype.
    priPocasi: (v) => {
      const t = [v?.ted?.t, v?.namereno?.t].filter((x) => Number.isFinite(x));
      teplotaChmu = t.length ? Math.min(...t) : null;
      prepocitej();
    },
  };
}

async function upozorni(ctx, p, odkliknout) {
  let posledni = 0;
  try { posledni = Number(localStorage.getItem(klic(ctx, p.duvod))) || 0; } catch { /* bez úložiště */ }
  if (Date.now() - posledni < ZNOVU_MS || document.querySelector('.zaclona')) return;
  try { localStorage.setItem(klic(ctx, p.duvod), String(Date.now())); } catch { /* bez úložiště */ }
  try { navigator.vibrate?.([200, 100, 200]); } catch { /* bez vibrací */ }
  const akce = await panel({
    titulek: p.duvod === 'snezi' ? '🌨️ Sněží – je potřeba posypat' : '🧊 Mrzne – je potřeba posypat',
    podtitulek: `${proc(p)} Posyp, ať nikdo neuklouzne. Pak ťukni „Posypáno“ – ostatní uvidí, že je hotovo.`,
    obsah: (zavrit) => h('div', { class: 'tlacitka' },
      h('button', { class: 'tl svetle velke', onclick: () => zavrit(null) }, 'Později'),
      h('button', { class: 'tl velke posyp-tl', onclick: () => zavrit('posypano') }, '✓ Posypáno')),
  });
  if (akce === 'posypano') await odkliknout();
}
