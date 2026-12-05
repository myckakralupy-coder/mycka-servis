// Sníh a posyp na úvodu.
// Sníh (Michal 30. 11.): když podle přehledu kamer padá sníh, svítí všem „Padá sníh – odhrnout“ a vyskočí hláška,
// dokud někdo neťukne „✓ Odhrnuto“. Odhrnutí platí 3 hodiny, pak se při dalším sněžení hlásí znovu.
// Posyp: když sněží nebo mrzne, svítí „Je potřeba posypat“, dokud někdo neťukne „✓ Posypáno“ (platí 6 hodin).
// Michal 5. 12.: „přidat do sypání ‚není třeba sypat‘“ – kdo zkontroluje, že sypat není potřeba (suchý beton, sůl
// ještě drží), ťukne „Není třeba sypat“: platí stejně jako posyp (6 hodin) a razítko ukáže kdo a v kolik (druh 'nesypat').
// Obě ťuknutí podepíše databáze (kdo a v kolik, tabulka posyp, druh 'odhrnuti' / 'posyp') a razítko uvidí všichni.
// Hláška vyskočí každému nejvýš jednou za dobu platnosti. Dokud není odhrnuto, posyp se nehlásí (napřed odhrnout,
// pak posypat) – po ťuknutí „Odhrnuto“ se hned ozve posyp. V nočním klidu (Nastavení, výchozí 20–7 h) hláška
// nevyskočí ani nezavibruje; karty svítí dál potichu a hláška se ukáže, až klid skončí.
// U sněhu je pohled z kamery ven (Michal 30. 11.: ať je sníh vidět) – kamera Bouda/2, až ji MyckaCam zveřejní,
// do té doby výřez kamery u vysavačů z posledního snímku kamer.
// Hlášky (vyskakovací okna) dostane jen ten, kdo je v práci (Michal 2. 12.): má teď směnu podle rozpisu, nebo je
// píchnutý (běží mu docházka), i když v rozpisu směnu nemá. Karty na úvodu svítí dál všem.
import { h, nahrad, panel, potvrd, toast } from '../ui.js';
import {
  pocasiZKamer, posyp, stavPosypu, jeOdhrnuti, jeNocniKlid, formatTeplota, formatCas, POSYP_PLATI_H, ODHRNUTI_PLATI_H,
  naSmene, probihajiciUsek, dnesISO, pridejDny,
} from '../logika.js';
import { NASTAVENI, KAMERY } from '../vychozi.js';

const ZNOVU_MS = POSYP_PLATI_H * 60 * 60 * 1000;
const ZNOVU_SNIH_MS = ODHRNUTI_PLATI_H * 60 * 60 * 1000;
const DUVODY = ['snezi', 'mrzne'];
const klic = (ctx, duvod) => `mycka.hlaskaPosyp.${ctx.ja?.id}.${duvod}`;
const klicSnih = (ctx) => `mycka.hlaskaSnih.${ctx.ja?.id}`;
const stupne = (t) => formatTeplota(t).replace('°', ' °C');
const cislo = (x) => new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 1 }).format(x);

/** Pohled z kamery ven, ať je sníh vidět. Ťuknutí otevře přehled kamer. Když se snímek nenačte, nic se neukáže. */
export function pohledVen() {
  const t = Math.floor(Date.now() / 300000);   // kamery fotí zhruba po pěti minutách
  const bouda = Boolean(KAMERY.bouda);
  const obr = bouda
    ? h('img', { src: `${KAMERY.bouda}?t=${t}`, alt: 'Kamera Bouda/2 – pohled před boudu', class: 'kamera-cely' })
    : h('img', { src: `${KAMERY.snimek}?t=${t}`, alt: 'Kamera u vysavačů – pohled ven', class: 'kamera-mrizka', style: { left: '-100%', top: '-100%' } });
  const pohled = h('figure', { class: 'kamera-pohled' },
    h('a', { class: `kamera-vyrez${bouda ? ' cely' : ''}`, href: KAMERY.prehled, target: '_blank', rel: 'noopener', 'aria-label': 'Otevřít přehled kamer' }, obr),
    h('figcaption', null, bouda ? '📷 Kamera Bouda/2 · poslední snímek' : '📷 Kamera u vysavačů · poslední snímek'));
  obr.addEventListener('error', () => pohled.remove());
  return pohled;
}

/** Ukázka: aby upozornění šlo vyzkoušet znovu. */
export function zapomenHlaskyPosypu(ctx) {
  for (const k of [...DUVODY.map((d) => klic(ctx, d)), klicSnih(ctx)]) {
    try { localStorage.removeItem(k); } catch { /* bez úložiště */ }
  }
}

// Sníh a teplota z přehledu kamer nejsou měřené na myčce: MyckaCam je bere po hodinách z Open-Meteo
// (model pro Kralupy, ne stanice). Proto „podle počasí“, ne „podle kamer“ ani „venku je“.
function proc(p) {
  if (p.duvod === 'snezi') {
    return `Podle počasí sněží${p.snih ? ` (${cislo(p.snih)} cm/h)` : ''}${p.mrzne ? ` a mrzne, ${stupne(p.teplota)}` : ''}.`;
  }
  return `Podle počasí mrzne, ${stupne(p.teplota)}.`;
}
const procSnih = (k) => `Podle počasí padá sníh${k?.snih ? ` (${cislo(k.snih)} cm/h)` : ''}.`;
const CO_ODHRNOUT = 'Odhrň ho, ať se dá bezpečně zajet do boxů i chodit.';

/** Je člověk v práci? Má teď směnu podle rozpisu, nebo mu běží docházka (píchl si PŘÍCHOD). */
export async function jeVPraci(ctx) {
  if (!ctx.ja) return false;
  const dnes = dnesISO();
  const [smeny, useky] = await Promise.all([
    ctx.data.smeny(dnes, dnes).catch(() => []),
    ctx.data.dochazka({ osoba_id: ctx.ja.id, od: pridejDny(dnes, -1) }).catch(() => []),
  ]);
  const moje = (useky || []).filter((u) => u.osoba_id === ctx.ja.id);
  return naSmene(smeny, ctx.ja.id) || Boolean(probihajiciUsek(moje, { dnes }));
}

/** Data můžou dorazit dřív, než je úvod na obrazovce – upozornění počká (nejvýš 5 s), jinak se nezobrazí. */
function kdyzNaObrazovce(uzel, fn, pokusu = 20) {
  if (uzel.isConnected) fn();
  else if (pokusu > 0) setTimeout(() => kdyzNaObrazovce(uzel, fn, pokusu - 1), 250);
}

/**
 * Hlídání sněhu a posypu na úvodu. Karta kamer a karta počasí sem posílají svá data, jak dorazí.
 * Vrací místo pro karty a funkce pro obě karty.
 */
export function hlidaniPosypu(ctx, hlavicka) {
  const misto = h('div');
  let kamery = null;
  let teplotaChmu = null;
  let zapisy = [];             // posypy i odhrnutí sněhu (tabulka posyp)
  let zapisyNacteny = false;   // dokud nevíme, jestli už někdo posypal nebo odhrnul, nic se nehlásí
  let hotovo = false;
  let odhrnuto = false;
  let odesilam = false;
  // Hlášky jen tomu, kdo je v práci. Po ťuknutí PŘÍCHOD/ODCHOD (událost mycka:dochazka) se to zjistí znovu.
  let vPraci = null;
  const overVPraci = () => (vPraci ||= jeVPraci(ctx).catch(() => false));
  const poDochazce = () => {
    if (!misto.isConnected) { window.removeEventListener('mycka:dochazka', poDochazce); return; }
    vPraci = null;
    prepocitej();
  };
  window.addEventListener('mycka:dochazka', poDochazce);

  const kdo = (p) => (p.zapsal ? ctx.jmeno(p.zapsal) : '–');
  const razitko = (p) => `${formatCas(p.kdy)} · ${kdo(p)}${p.druh === 'nesypat' ? ' (není třeba)' : ''}`;
  const naposledy = (p) => (p.druh === 'nesypat' ? `Naposledy: není třeba sypat, ${formatCas(p.kdy)} · ${kdo(p)}` : `Naposledy posypáno: ${razitko(p)}`);
  const razitkoUzel = (p, nadpis = 'Posypáno') => h('div', {
    class: 'razitko-posyp', role: 'img', 'aria-label': `${nadpis} v ${formatCas(p.kdy)}, ${kdo(p)}`,
  }, h('small', null, nadpis), h('b', null, formatCas(p.kdy)), h('span', null, kdo(p)));
  const teplotaZapisu = (t) => (t == null ? null : Math.round(t * 10) / 10);

  const zapsat = async (zaznam, dik) => {
    if (odesilam) return;
    odesilam = true;
    try {
      const novy = await ctx.data.zapisPosyp(zaznam);
      zapisy = [novy, ...zapisy];
      toast(novy.vFronte ? `${dik} – odešle se, až bude signál.` : `${dik} ✓ Díky!`);
      prepocitej();
    } catch (e) { ctx.chyba(e); } finally { odesilam = false; }
  };
  const odkliknout = (p) => zapsat({ druh: 'posyp', duvod: p.duvod, teplota: teplotaZapisu(p.teplota) }, 'Posypáno');
  const nesypat = (p) => zapsat({ druh: 'nesypat', duvod: p.duvod, teplota: teplotaZapisu(p.teplota) }, 'Není třeba sypat');
  const odhrnout = () => zapsat({ druh: 'odhrnuti', duvod: 'snezi', teplota: teplotaZapisu(kamery?.teplota) }, 'Odhrnuto');

  const zrusit = async (x) => {
    const co = jeOdhrnuti(x) ? 'odhrnutí' : x.druh === 'nesypat' ? '„není třeba sypat“' : 'posyp';
    if (!await potvrd(`Zrušit ${co}?`, `Smaže se ťuknutí ${razitko(x)}. Hodí se jen při omylu.`, { ano: `Zrušit ${co}`, nebezpecne: true })) return;
    try {
      await ctx.data.zrusPosyp(x.id);
      zapisy = zapisy.filter((y) => y.id !== x.id);
      prepocitej();
    } catch (e) { ctx.chyba(e); }
  };
  const muzeZrusit = (x) => ctx.spravce || (x.zapsal === ctx.ja?.id && Date.now() - Date.parse(x.zapsano || x.kdy) < 3600000);

  // Karta „hotovo“ (posypáno / odhrnuto) – zelená s razítkem, kdo a v kolik.
  const kartaHotovo = ({ trida, ikona, nadpis, popis, s, razitkoNadpis, dnesNadpis }) => h('section', { class: `karta posyp ${trida} hotovo`, 'aria-live': 'polite' },
    h('div', { class: 'posyp-hlava' },
      h('div', { class: 'posyp-ikona', 'aria-hidden': 'true' }, ikona),
      h('div', { class: 'hlavni' }, h('h2', null, nadpis), h('p', { class: 'popis' }, popis)),
      razitkoUzel(s.posledni, razitkoNadpis)),
    s.dnesni.length > 1 ? h('ul', { class: 'posyp-dnes', 'aria-label': dnesNadpis },
      h('li', { class: 'posyp-dnes-nadpis' }, 'Dnes:'),
      s.dnesni.map((x) => h('li', null, razitko(x)))) : null,
    muzeZrusit(s.posledni) ? h('button', { class: 'tl text posyp-zrusit', onclick: () => zrusit(s.posledni) }, 'Zrušit (omyl)') : null);

  function prepocitej() {
    const p = posyp({ kamery, teplotaChmu });
    const snezi = Boolean(kamery?.snezi);
    const s = stavPosypu({ potreba: Boolean(p), posypy: zapisy.filter((z) => !jeOdhrnuti(z)) });
    const sn = stavPosypu({ potreba: snezi, posypy: zapisy.filter(jeOdhrnuti), platiH: ODHRNUTI_PLATI_H });
    hotovo = s.hotovo;
    odhrnuto = sn.hotovo;
    const stav = [];
    if (kamery) stav.push(snezi ? '🌨️ sněží' : 'nesněží');
    if (p?.mrzne) stav.push('🧊 mrzne');
    if (hlavicka) {
      nahrad(hlavicka, stav.length ? stav.join(' · ') : null,
        snezi && zapisyNacteny ? h('span', { class: `posyp-hlavicka${sn.hotovo ? ' hotovo' : ''}` }, sn.hotovo ? `✓ odhrnuto ${formatCas(sn.posledni.kdy)}` : '🌨️ odhrnout!') : null,
        p && zapisyNacteny ? h('span', { class: `posyp-hlavicka${s.hotovo ? ' hotovo' : ''}` }, s.hotovo
          ? (s.posledni.druh === 'nesypat' ? `✓ není třeba sypat (${formatCas(s.posledni.kdy)})` : `✓ posypáno ${formatCas(s.posledni.kdy)}`) : '🧂 posypat!') : null);
    }
    if (!zapisyNacteny || (!p && !snezi)) { nahrad(misto); return; }

    // Sníh: napřed odhrnout
    let kartaSnihu = null;
    if (snezi && sn.hotovo) {
      kartaSnihu = kartaHotovo({
        trida: 'snih', ikona: '🌨️', nadpis: 'Sníh je odhrnutý', s: sn, razitkoNadpis: 'Odhrnuto', dnesNadpis: 'Dnešní odhrnutí',
        popis: `Když bude pořád sněžit, ozve se znovu v ${formatCas(sn.platnyDo)}.`,
      });
    } else if (snezi) {
      kartaSnihu = h('section', { class: 'karta posyp snih', role: 'alert' },
        h('div', { class: 'posyp-hlava' },
          h('div', { class: 'posyp-ikona', 'aria-hidden': 'true' }, '🌨️'),
          h('div', { class: 'hlavni' },
            h('h2', null, 'Padá sníh – odhrnout'),
            h('p', { class: 'popis' }, `${procSnih(kamery)} ${CO_ODHRNOUT}`))),
        pohledVen(),
        h('button', { class: 'tl velke plne posyp-tl', onclick: odhrnout }, '✓ Odhrnuto'),
        h('p', { class: 'posyp-posledni' }, sn.posledni ? `Naposledy odhrnuto: ${razitko(sn.posledni)}` : 'Ťukni, až bude odhrnuto – ostatní uvidí kdo a v kolik.'));
    }

    // Posyp
    let kartaPosypu = null;
    if (p && s.hotovo && s.posledni.druh === 'nesypat') {
      kartaPosypu = kartaHotovo({
        trida: 'nesypat', ikona: '👌', nadpis: 'Sypat není potřeba', s, razitkoNadpis: 'Není třeba', dnesNadpis: 'Dnešní posypy',
        popis: `${kdo(s.posledni)} zkontroloval(a), že sypat není potřeba. Když bude pořád sněžit nebo mrznout, ozve se znovu v ${formatCas(s.platnyDo)}.`,
      });
    } else if (p && s.hotovo) {
      kartaPosypu = kartaHotovo({
        trida: '', ikona: '🧂', nadpis: 'Je posypáno', s, razitkoNadpis: 'Posypáno', dnesNadpis: 'Dnešní posypy',
        popis: `Když bude pořád sněžit nebo mrznout, ozve se znovu v ${formatCas(s.platnyDo)}.`,
      });
    } else if (p) {
      kartaPosypu = h('section', { class: 'karta posyp', role: snezi && !sn.hotovo ? null : 'alert' },
        h('div', { class: 'posyp-hlava' },
          h('div', { class: 'posyp-ikona', 'aria-hidden': 'true' }, p.duvod === 'snezi' ? '🌨️' : '🧊'),
          h('div', { class: 'hlavni' },
            h('h2', null, 'Je potřeba posypat'),
            h('p', { class: 'popis' }, snezi && !sn.hotovo ? `${proc(p)} Nejdřív odhrnout sníh, pak posypat.` : proc(p)))),
        h('button', { class: 'tl velke plne posyp-tl', onclick: () => odkliknout(p) }, '✓ Posypáno'),
        h('button', { class: 'tl svetle plne posyp-ne', onclick: () => nesypat(p) }, 'Není třeba sypat'),
        h('p', { class: 'posyp-posledni' }, s.posledni ? naposledy(s.posledni) : 'Ťukni, až bude posypáno – ostatní uvidí kdo a v kolik. Když sypat není potřeba, ťukni „Není třeba sypat“.'));
    }
    nahrad(misto, kartaSnihu, kartaPosypu);

    // Hláška: napřed sníh, posyp až po odhrnutí (nebo když nesněží). Mezitím mohl už někdo ťuknout – pak nevyskočí.
    // Jen tomu, kdo je v práci (směna podle rozpisu, nebo píchnutý).
    if (!(snezi && !odhrnuto) && !(p && !hotovo)) return;
    kdyzNaObrazovce(misto, async () => {
      if (!await overVPraci()) return;
      if (snezi && !odhrnuto) upozorniSnih(ctx, kamery, odhrnout);
      else if (p && !hotovo) upozorni(ctx, p, () => odkliknout(p), () => nesypat(p));
    });
  }

  ctx.data.posypy(new Date(Date.now() - 24 * 3600000).toISOString())
    .then((v) => { zapisy = v || []; })
    .catch(() => { /* bez signálu a bez uložené kopie: hlásí se, jako by nikdo neposypal ani neodhrnul */ })
    .finally(() => { zapisyNacteny = true; prepocitej(); });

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

/** Noční klid z Nastavení (správce ho mění ve Správě); dokud se nastavení nenačte, platí výchozí 20–7 h. */
export const nocniKlid = (ctx) => jeNocniKlid(ctx.zaklad?.nastaveni?.nocni_klid ?? NASTAVENI.nocni_klid);

// Hláška nejvýš jednou za `znovuMs` pro každého (v telefonu se pamatuje, kdy naposledy vyskočila).
// V nočním klidu nevyskočí vůbec (a nezapamatuje se, takže vyskočí, až klid skončí).
function smiHlasit(ctx, k, znovuMs) {
  if (nocniKlid(ctx)) return false;
  let posledni = 0;
  try { posledni = Number(localStorage.getItem(k)) || 0; } catch { /* bez úložiště */ }
  if (Date.now() - posledni < znovuMs || document.querySelector('.zaclona')) return false;
  try { localStorage.setItem(k, String(Date.now())); } catch { /* bez úložiště */ }
  try { navigator.vibrate?.([200, 100, 200]); } catch { /* bez vibrací */ }
  return true;
}

async function upozorniSnih(ctx, kamery, odhrnout) {
  if (!smiHlasit(ctx, klicSnih(ctx), ZNOVU_SNIH_MS)) return;
  const akce = await panel({
    titulek: '🌨️ Padá sníh – musí se odhrnout',
    podtitulek: `${procSnih(kamery)} ${CO_ODHRNOUT} Pak ťukni „Odhrnuto“ – ostatní uvidí, že je hotovo.`,
    obsah: (zavrit) => h('div', null,
      pohledVen(),
      h('div', { class: 'tlacitka' },
        h('button', { class: 'tl svetle velke', onclick: () => zavrit(null) }, 'Později'),
        h('button', { class: 'tl velke posyp-tl', onclick: () => zavrit('odhrnuto') }, '✓ Odhrnuto'))),
  });
  if (akce === 'odhrnuto') await odhrnout();
}

async function upozorni(ctx, p, odkliknout, nesypat) {
  if (!smiHlasit(ctx, klic(ctx, p.duvod), ZNOVU_MS)) return;
  const akce = await panel({
    titulek: p.duvod === 'snezi' ? '🌨️ Sněží – je potřeba posypat' : '🧊 Mrzne – je potřeba posypat',
    podtitulek: `${proc(p)} Posyp, ať nikdo neuklouzne. Pak ťukni „Posypáno“ – ostatní uvidí, že je hotovo. `
      + 'Když sypat není potřeba (třeba je sucho), ťukni „Není třeba sypat“.',
    obsah: (zavrit) => h('div', null,
      h('div', { class: 'tlacitka' },
        h('button', { class: 'tl svetle velke', onclick: () => zavrit(null) }, 'Později'),
        h('button', { class: 'tl velke posyp-tl', onclick: () => zavrit('posypano') }, '✓ Posypáno')),
      h('button', { class: 'tl text plne posyp-ne', onclick: () => zavrit('nesypat') }, 'Není třeba sypat')),
  });
  if (akce === 'posypano') await odkliknout();
  else if (akce === 'nesypat') await nesypat();
}
