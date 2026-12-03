// Hlášení závad od zákazníků: karta na úvodu a vyskakovací upozornění, když přijde nové.
// Zákazníci hlásí ve druhé (veřejné) aplikaci přes databázovou funkci nahlasit_zavadu – viz docs/hlaseni-zavad.md.
import { h, ikona, panel } from '../ui.js';
import { formatCas, formatDatum, dnesISO, pridejDny } from '../logika.js';
import { nocniKlid } from './posyp.js';
import { detailUkolu } from './servis.js';

const KLIC_VIDENA = 'mycka.hlaseni.videna';
const ROZESTUP_MS = 15 * 1000;            // častěji než jednou za 15 s se neptáme
let bezi = false;
let posledni = 0;
let posledniKdo = null;
let priPoctu = () => {};

// Co už kdo v tomhle telefonu viděl (kdyby se v jednom telefonu střídalo víc lidí).
const nactiVidena = (kdo) => { try { return new Set(JSON.parse(localStorage.getItem(`${KLIC_VIDENA}.${kdo}`)) || []); } catch { return new Set(); } };
const ulozVidena = (kdo, s) => { try { localStorage.setItem(`${KLIC_VIDENA}.${kdo}`, JSON.stringify([...s].slice(-200))); } catch { /* bez úložiště */ } };

/** „dnes 10:42“, „včera 18:05“, „27. 11. 9:10“ */
export function kdyNahlaseno(ts) {
  const den = dnesISO(new Date(ts));
  const dnes = dnesISO();
  if (den === dnes) return `dnes ${formatCas(ts)}`;
  if (den === pridejDny(dnes, -1)) return `včera ${formatCas(ts)}`;
  return `${formatDatum(den)} ${formatCas(ts)}`;
}

const zavad = (n) => (n === 1 ? 'závadu' : n >= 2 && n <= 4 ? 'závady' : 'závad');

/** Hlášení už člověk viděl (třeba po klepnutí na oznámení v telefonu) – v appce pak znovu nevyskočí. */
export function oznacHlaseniVidene(ctx, ukolId) {
  if (!ctx.ja || !ukolId) return;
  const videna = nactiVidena(ctx.ja.id);
  videna.add(ukolId);
  ulozVidena(ctx.ja.id, videna);
}

/** Počet otevřených hlášení pro odznak na záložce Servis. */
export function priZmenePoctu(fn) { priPoctu = fn; }

/** Karta na úvodu: otevřená hlášení od zákazníků (dokud je někdo nevyřeší). */
export function kartaHlaseni(ctx, ukoly) {
  const hlaseni = ukoly.filter((u) => u.od_zakaznika && u.stav !== 'hotovo');
  priPoctu(hlaseni.length);
  if (!hlaseni.length) return null;
  return h('section', { class: 'karta hlaseni' },
    h('h2', null, '🔔 Hlásí zákazníci', h('span', { class: 'stitek cerveny' }, String(hlaseni.length))),
    h('ul', { class: 'seznam' }, hlaseni.slice(0, 4).map((u) => h('li', null,
      h('button', { class: 'radek radek-tl', onclick: () => detailUkolu(ctx, u) },
        h('div', { class: 'hlavni' },
          h('div', { class: 'nazev' }, u.nazev),
          h('div', { class: 'vedlejsi' }, [ctx.mistaText(u.mista), kdyNahlaseno(u.zalozeno)].filter(Boolean).join(' · '))),
        ikona('sipka', 20))))),
    hlaseni.length > 4 ? h('a', { class: 'tl svetle plne', href: '#/servis/zavady', style: { marginTop: '10px' } },
      `Všechna hlášení (${hlaseni.length})`) : null);
}

/**
 * Podívá se, jestli zákazníci nenahlásili něco nového, a ukáže to (jednou v každém telefonu).
 * Volá se po každém přepnutí obrazovky, každou minutu a při návratu do aplikace.
 */
export async function zkontrolujHlaseni(ctx, { hned = false } = {}) {
  if (bezi || !ctx.ja || ctx.nahled || ctx.brigada) return;   // nahlížející a brigádník hlášení nevyřizují
  if (!hned && posledniKdo === ctx.ja.id && Date.now() - posledni < ROZESTUP_MS) return;   // po přihlášení hned
  bezi = true;
  posledni = Date.now();
  posledniKdo = ctx.ja.id;
  try {
    const hlaseni = await ctx.data.zakaznickaHlaseni();
    if (!hlaseni) return;
    priPoctu(hlaseni.length);
    const videna = nactiVidena(ctx.ja.id);
    const nova = hlaseni.filter((u) => !videna.has(u.id) && Date.now() - Date.parse(u.zalozeno) < 86400000);
    if (!nova.length || document.querySelector('.zaclona')) return;   // otevřený panel nepřebíjíme, ukáže se příště
    if (nocniKlid(ctx)) return;   // v noci nevyskakuje (Michal 30. 11.) – karta na úvodu svítí, hláška se ukáže ráno
    nova.forEach((u) => videna.add(u.id));
    ulozVidena(ctx.ja.id, videna);
    try { navigator.vibrate?.([200, 100, 200]); } catch { /* bez vibrací */ }
    await upozorneni(ctx, nova);
  } catch {
    /* bez signálu – zkusí se příště */
  } finally {
    bezi = false;
  }
}

async function upozorneni(ctx, nova) {
  const jedno = nova.length === 1 ? nova[0] : null;
  const akce = await panel({
    titulek: jedno ? '🔔 Zákazník hlásí závadu' : `🔔 Zákazníci hlásí ${nova.length} ${zavad(nova.length)}`,
    podtitulek: jedno ? [ctx.mistaText(jedno.mista), kdyNahlaseno(jedno.zalozeno)].filter(Boolean).join(' · ')
      : 'Nová hlášení z aplikace pro zákazníky',
    obsah: (zavrit) => h('div', { class: 'hlaseni-upozorneni' },
      jedno ? h('p', { class: 'hlaseni-text' }, jedno.popis || jedno.nazev)
        : h('ul', { class: 'seznam' }, nova.map((u) => h('li', null,
          h('div', { class: 'nazev' }, u.nazev),
          h('div', { class: 'vedlejsi' }, [ctx.mistaText(u.mista), kdyNahlaseno(u.zalozeno)].filter(Boolean).join(' · '))))),
      h('div', { class: 'mezera' }),
      h('div', { class: 'tlacitka' },
        h('button', { class: 'tl svetle velke', onclick: () => zavrit(null) }, 'Později'),
        h('button', { class: 'tl velke', onclick: () => zavrit('otevrit') }, jedno ? 'Otevřít závadu' : 'Zobrazit závady'))),
  });
  if (akce === 'otevrit' && !jedno) { ctx.prejdi('/servis/zavady'); return; }
  if (akce === 'otevrit') await detailUkolu(ctx, jedno);
  // Úvod a závady hned ukážou nové hlášení. Jiné obrazovky (rozepsaný formulář) se nepřekreslují.
  const cesta = (location.hash.slice(1) || '/').split('?')[0];
  if (cesta === '/' || cesta === '/servis' || cesta === '/servis/zavady') ctx.obnov();
}
