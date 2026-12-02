// Záznam změn docházky a upozornění pro správce (Michal 2. 12.: „Dodělej možnost editování docházky se záznamem
// změn a ať se změnu dozvím já“). Každou ruční opravu zapíše databáze (db/018). Opravy, které neudělal správce,
// správci vyskočí v appce (jednou v každém telefonu), jsou na Dnes a v Docházce a u záložky Docházka je odznak,
// dokud je nevezme na vědomí.
import { h, panel, toast } from '../ui.js';
import { popisZmenyDochazky, nazevDne, formatDatum } from '../logika.js';
import { kdy } from './upozorneni.js';
import { nocniKlid } from './posyp.js';

const IKONA = { pridano: '➕', upraveno: '✎', smazano: '🗑️' };
const KLIC_UKAZANE = 'mycka.dochazkaZmeny.ukazane';
const ROZESTUP_MS = 30 * 1000;
let bezi = false;
let posledni = 0;
let posledniKdo = null;

// Odznak u záložky Docházka: kolik změn čeká na správce.
let pocet = 0;
const posluchaci = new Set();
export function priZmenePoctuZmen(f) { posluchaci.add(f); return () => posluchaci.delete(f); }
function nastavPocet(n) {
  if (n === pocet) return;
  pocet = n;
  posluchaci.forEach((f) => f(n));
}
export const pocetZmenDochazky = () => pocet;

const nactiUkazane = (kdo) => { try { return new Set(JSON.parse(localStorage.getItem(`${KLIC_UKAZANE}.${kdo}`)) || []); } catch { return new Set(); } };
const ulozUkazane = (kdo, s) => { try { localStorage.setItem(`${KLIC_UKAZANE}.${kdo}`, JSON.stringify([...s].slice(-300))); } catch { /* bez úložiště */ } };

/** „Áda · čt 26. 11. · odchod 16:00 → 17:30“, pod tím důvod a kdo to kdy zapsal. */
export function radekZmeny(ctx, z, { sJmenem = true } = {}) {
  const { den, text } = popisZmenyDochazky(z);
  return h('li', { class: `zmena-dochazky${z.videno ? '' : ' nova'}` },
    h('div', { class: 'radek', style: { alignItems: 'flex-start' } },
      h('span', { class: 'zmena-ikona', 'aria-hidden': 'true' }, IKONA[z.akce] || '✎'),
      h('div', { class: 'hlavni' },
        h('div', { class: 'nazev' }, [sJmenem ? ctx.jmeno(z.osoba_id) : null, `${nazevDne(den).slice(0, 2)} ${formatDatum(den)}`, text]
          .filter(Boolean).join(' · ')),
        z.duvod ? h('div', { class: 'zmena-duvod' }, `Proč: „${z.duvod}“`) : null,
        h('div', { class: 'vedlejsi' }, `${z.kdo ? ctx.jmeno(z.kdo) : 'Databáze'} · ${kdy(z.kdy)}`)),
      z.videno ? null : h('span', { class: 'stitek oranzovy' }, ctx.spravce ? 'nové' : 'Michal ještě neviděl')));
}

/** Správce vezme změny na vědomí. Vrátí true, když se to povedlo. */
export async function vzitNaVedomi(ctx, zmeny) {
  const ids = zmeny.filter((z) => !z.videno).map((z) => z.id);
  if (!ids.length) return true;
  try {
    await ctx.data.zmenyDochazkyVideno(ids);
    const ted = new Date().toISOString();
    zmeny.forEach((z) => { if (!z.videno) { z.videno = ted; z.videl = ctx.ja.id; } });
    nastavPocet(Math.max(0, pocet - ids.length));
    toast('Bereš na vědomí ✓');
    return true;
  } catch (e) { ctx.chyba(e); return false; }
}

/**
 * Karta nových změn docházky pro správce (Dnes, Docházka – všichni). Bez nových změn nic.
 * Po „Beru na vědomí“ karta zmizí.
 */
export function kartaNovychZmen(ctx, zmeny, { odkaz = true } = {}) {
  const nove = (zmeny || []).filter((z) => !z.videno);
  if (!ctx.spravce || !nove.length) return null;
  nastavPocet(nove.length);
  const karta = h('section', { class: 'karta zmeny-karta' },
    h('h2', null, '✎ Změny v docházce', h('span', { class: 'stitek oranzovy' }, String(nove.length))),
    h('p', { class: 'popis' }, 'Tohle si lidi v docházce opravili. Zkontroluj to a vezmi na vědomí.'),
    h('ul', { class: 'seznam' }, nove.slice(0, 6).map((z) => radekZmeny(ctx, z))),
    nove.length > 6 ? h('p', { class: 'tlumene' }, `… a ještě ${nove.length - 6}`) : null,
    h('div', { class: 'tlacitka', style: { marginTop: '10px' } },
      odkaz ? h('a', { class: 'tl svetle velke', href: '#/dochazka/vsichni' }, 'Docházka') : null,
      h('button', {
        class: 'tl velke', type: 'button',
        onclick: async () => { if (await vzitNaVedomi(ctx, nove)) karta.remove(); },
      }, 'Beru na vědomí')));
  return karta;
}

/**
 * Záznam změn (Docházka): všechny změny za období, nové nahoře zvýrazněné, správce je tu může vzít na vědomí.
 * sJmenem: u přehledu všech. Zavřený, když nic nového není.
 */
export function zaznamZmen(ctx, zmeny, { sJmenem = false, nadpis = '✎ Záznam změn', obdobi = '' } = {}) {
  const vse = zmeny || [];
  const nove = vse.filter((z) => !z.videno);
  const seznam = h('ul', { class: 'seznam' });
  let vsechny = false;
  const vykresli = () => {
    const ukazat = vsechny ? vse : vse.slice(0, 8);
    seznam.replaceChildren(...(ukazat.length ? ukazat.map((z) => radekZmeny(ctx, z, { sJmenem }))
      : [h('li', { class: 'tlumene', style: { padding: '8px 0' } }, `Žádné ruční změny${obdobi ? ` ${obdobi}` : ''}.`)]));
    if (!vsechny && vse.length > 8) {
      seznam.append(h('li', null, h('button', { class: 'tl svetle plne', type: 'button', onclick: () => { vsechny = true; vykresli(); } },
        `Ukázat všech ${vse.length}`)));
    }
  };
  vykresli();
  const potvrdit = ctx.spravce && nove.length ? h('button', {
    class: 'tl svetle plne', type: 'button', style: { marginTop: '10px' },
    onclick: async (e) => { if (await vzitNaVedomi(ctx, nove)) { e.target.remove(); vykresli(); } },
  }, `Beru na vědomí (${nove.length})`) : null;
  return h('details', { class: 'karta sekce-rutiny zaznam-zmen', open: ctx.spravce && nove.length > 0 },
    h('summary', null,
      h('div', null, h('div', null, nadpis),
        h('div', { class: 'tlumene', style: { fontWeight: 500, fontSize: '.9rem' } },
          `${vse.length ? `${vse.length} ${vse.length === 1 ? 'změna' : vse.length < 5 ? 'změny' : 'změn'}` : 'zatím nic'}${obdobi ? ` ${obdobi}` : ''}`)),
      h('span', { class: 'pocet' }, nove.length && ctx.spravce ? h('span', { class: 'stitek oranzovy' }, `${nove.length} nové`) : null)),
    h('div', { class: 'sekce-obsah' }, seznam, potvrdit));
}

/** Historie jednoho úseku (v okně úpravy). */
export function historieUseku(ctx, zmeny, usekId) {
  const moje = (zmeny || []).filter((z) => z.usek_id === usekId);
  if (!moje.length) return null;
  return h('div', { class: 'historie-useku' },
    h('div', { class: 'label' }, 'Historie změn'),
    h('ul', { class: 'seznam' }, moje.map((z) => radekZmeny(ctx, z, { sJmenem: false }))));
}

/**
 * Správci vyskočí nové změny docházky (jednou v každém telefonu). Volá se po hlášeních a upozorněních z webu:
 * po přepnutí obrazovky, každou minutu a při návratu do aplikace. Zároveň obnoví odznak u Docházky.
 */
export async function zkontrolujZmenyDochazky(ctx, { hned = false } = {}) {
  if (bezi || !ctx.ja || !ctx.spravce || !ctx.data.zmenyDochazky) return;
  if (!hned && posledniKdo === ctx.ja.id && Date.now() - posledni < ROZESTUP_MS) return;
  bezi = true;
  posledni = Date.now();
  posledniKdo = ctx.ja.id;
  try {
    const nove = (await ctx.data.zmenyDochazky({ nevidene: true })) || [];
    nastavPocet(nove.length);
    const ukazane = nactiUkazane(ctx.ja.id);
    const neukazane = nove.filter((z) => !ukazane.has(z.id));
    if (!neukazane.length) return;
    await new Promise((r) => setTimeout(r, 800));
    if (document.querySelector('.zaclona')) { posledni = 0; return; }   // otevřené okno nepřebíjíme
    if (nocniKlid(ctx)) return;
    neukazane.forEach((z) => ukazane.add(z.id));
    ulozUkazane(ctx.ja.id, ukazane);
    try { navigator.vibrate?.([200, 100, 200]); } catch { /* bez vibrací */ }
    await ukaz(ctx, nove);
  } catch {
    /* bez signálu – zkusí se příště */
  } finally {
    bezi = false;
  }
}

async function ukaz(ctx, nove) {
  const kdoVse = [...new Set(nove.map((z) => ctx.jmeno(z.kdo || z.osoba_id)))];
  const akce = await panel({
    titulek: nove.length === 1 ? '✎ Změna v docházce' : `✎ ${nove.length} ${nove.length < 5 ? 'změny' : 'změn'} v docházce`,
    podtitulek: `${kdoVse.join(', ')} ${nove.length === 1 ? 'si opravil/a docházku' : 'si opravili docházku'}.`,
    obsah: (zavrit) => h('div', { class: 'upozorneni-okno' },
      h('ul', { class: 'seznam' }, nove.slice(0, 6).map((z) => radekZmeny(ctx, z))),
      nove.length > 6 ? h('p', { class: 'tlumene' }, `… a ještě ${nove.length - 6}`) : null,
      h('div', { class: 'mezera' }),
      h('div', { class: 'tlacitka' },
        h('button', { class: 'tl svetle velke', onclick: () => zavrit('pozdeji') }, 'Později'),
        h('button', { class: 'tl velke', onclick: () => zavrit('vedomi') }, 'Beru na vědomí')),
      h('a', { class: 'tl text', href: '#/dochazka/vsichni', style: { width: '100%', marginTop: '6px' }, onclick: () => zavrit(null) },
        'Otevřít docházku')),
  });
  if (akce === 'vedomi' && await vzitNaVedomi(ctx, nove)) {
    // obrazovka, na které správce je, může změny ukazovat – překreslit
    if (/^#\/(dochazka|$)/.test(location.hash || '#/')) ctx.obnov();
  }
}

