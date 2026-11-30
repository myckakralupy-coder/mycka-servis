// Upozornění z webu myckakralupy.cz (Michal 30. 11. 2026): nový firemní účet (firma), nový člen Myčka Klubu (klub)
// a zkouška ze správy webu (test, vidí jen správce). Web je posílá databázovou funkcí upozornit. Databáze každému
// vydá jen druhy, které má zapnuté (osoba.upozorneni); zapnout a vypnout si je může každý sám tady (Více → Upozornění).
// Nové upozornění vyskočí jednou v každém telefonu, stejně jako hlášení zákazníků; v noci počká do rána.
import { h, panel, toast, prazdne } from '../ui.js';
import { formatCas, formatDatum, dnesISO, pridejDny } from '../logika.js';
import { hlavicka, obrazovka, pruhUkazky } from './spolecne.js';
import { nocniKlid } from './posyp.js';
import { otevriSpravuKlubu } from './sprava.js';

const KLIC_VIDENA = 'mycka.upozorneni.videna';
const ROZESTUP_MS = 30 * 1000;   // častěji než jednou za 30 s se neptáme
let bezi = false;
let posledni = 0;
let posledniKdo = null;

export const DRUHY = {
  firma: { ikona: '🏢', nazev: 'Nové firemní účty', popis: 'Firma se registrovala na webu (firemní účet, flotila)' },
  klub: { ikona: '🎉', nazev: 'Noví členové Klubu', popis: 'Někdo se registroval do Myčka Klubu' },
  test: { ikona: '🔔', nazev: 'Zkouška', popis: 'Zkouška upozornění ze správy webu' },
};
const druh = (u) => DRUHY[u.druh] || DRUHY.test;

const nactiVidena = (kdo) => { try { return new Set(JSON.parse(localStorage.getItem(`${KLIC_VIDENA}.${kdo}`)) || []); } catch { return new Set(); } };
const ulozVidena = (kdo, s) => { try { localStorage.setItem(`${KLIC_VIDENA}.${kdo}`, JSON.stringify([...s].slice(-300))); } catch { /* bez úložiště */ } };

/** „dnes 10:42“, „včera 18:05“, „27. 11. 9:10“ */
export function kdy(ts) {
  const den = dnesISO(new Date(ts));
  const dnes = dnesISO();
  if (den === dnes) return `dnes ${formatCas(ts)}`;
  if (den === pridejDny(dnes, -1)) return `včera ${formatCas(ts)}`;
  return `${formatDatum(den)} ${formatCas(ts)}`;
}

// Odkaz do správy webu: správce rovnou přihlásí účtem z appky (stejně jako dlaždice Myčka Klub a web).
function tlacitkoSpravy(ctx, u, zavrit, trida = 'tl velke') {
  if (!u.odkaz || !ctx.spravce) return null;
  let next = '/admin';
  try {
    const url = new URL(u.odkaz);
    if (url.hostname === 'api.myckakralupy.cz') next = url.pathname + url.hash;
  } catch { /* odkaz bez adresy */ }
  return h('a', { class: trida, href: u.odkaz, target: '_blank', rel: 'noopener',
    onclick: (e) => { otevriSpravuKlubu(ctx, e, next); if (zavrit) zavrit(null); } }, 'Otevřít ve správě webu ↗');
}

/**
 * Podívá se, jestli z webu nepřišlo něco nového, a ukáže to (jednou v každém telefonu).
 * Volá se po hlášeních zákazníků: po přepnutí obrazovky, každou minutu a při návratu do aplikace.
 */
export async function zkontrolujUpozorneni(ctx, { hned = false } = {}) {
  if (bezi || !ctx.ja || ctx.nahled || ctx.brigada || !ctx.data.upozorneni) return;
  if (!hned && posledniKdo === ctx.ja.id && Date.now() - posledni < ROZESTUP_MS) return;
  bezi = true;
  posledni = Date.now();
  posledniKdo = ctx.ja.id;
  try {
    const seznam = await ctx.data.upozorneni({ dni: 1 });
    if (!seznam) return;
    const videna = nactiVidena(ctx.ja.id);
    const nova = seznam.filter((u) => !videna.has(u.id));
    if (!nova.length) return;
    // Obrazovka si hned po vykreslení může otevřít vlastní okno (připomínka motohodin naskočí za 0,3 s), proto chvilku počkat.
    await new Promise((r) => setTimeout(r, 800));
    if (document.querySelector('.zaclona')) { posledni = 0; return; }   // otevřený panel nepřebíjíme, zkusí se při dalším kroku
    if (nocniKlid(ctx)) return;
    nova.forEach((u) => videna.add(u.id));
    ulozVidena(ctx.ja.id, videna);
    try { navigator.vibrate?.([200, 100, 200]); } catch { /* bez vibrací */ }
    await ukaz(ctx, nova);
  } catch {
    /* bez signálu – zkusí se příště */
  } finally {
    bezi = false;
  }
}

async function ukaz(ctx, nova) {
  const jedno = nova.length === 1 ? nova[0] : null;
  const akce = await panel({
    titulek: jedno ? `${druh(jedno).ikona} ${jedno.nazev}` : `🔔 Z webu: ${nova.length} ${nova.length < 5 ? 'nová upozornění' : 'nových upozornění'}`,
    podtitulek: jedno ? `${druh(jedno).popis} · ${kdy(jedno.vytvoreno)}` : 'Nové firmy a členové Klubu',
    obsah: (zavrit) => h('div', { class: 'upozorneni-okno' },
      jedno ? h('p', { class: 'hlaseni-text' }, jedno.popis || jedno.nazev)
        : h('ul', { class: 'seznam' }, nova.map((u) => h('li', null,
          h('div', { class: 'nazev' }, `${druh(u).ikona} ${u.nazev}`),
          h('div', { class: 'vedlejsi' }, kdy(u.vytvoreno))))),
      h('div', { class: 'mezera' }),
      h('div', { class: 'tlacitka' },
        h('button', { class: 'tl svetle velke', onclick: () => zavrit(null) }, jedno ? 'Zavřít' : 'Později'),
        jedno ? tlacitkoSpravy(ctx, jedno, zavrit)
          : h('button', { class: 'tl velke', onclick: () => zavrit('vse') }, 'Zobrazit všechna'))),
  });
  if (akce === 'vse') ctx.prejdi('/upozorneni');
}

/** Obrazovka Více → Upozornění z webu: co mi chodí (přepínače) a upozornění za posledních 30 dní. */
export async function obrazovkaUpozorneni(ctx) {
  const seznam = (await ctx.data.upozorneni({ dni: 30 }).catch(() => null)) || [];
  const moje = new Set(ctx.ja?.upozorneni || []);
  const prepinace = ['firma', 'klub'].map((k) => {
    const vstup = h('input', { type: 'checkbox', checked: moje.has(k), 'aria-label': DRUHY[k].nazev });
    vstup.addEventListener('change', async () => {
      vstup.disabled = true;
      const chci = new Set(ctx.ja?.upozorneni || []);
      if (vstup.checked) chci.add(k); else chci.delete(k);
      try {
        await ctx.data.nastavUpozorneni([...chci]);
        toast(vstup.checked ? `Zapnuto: ${DRUHY[k].nazev.toLowerCase()}` : `Vypnuto: ${DRUHY[k].nazev.toLowerCase()}`);
      } catch (e) {
        vstup.checked = !vstup.checked;
        toast(e.message || 'Nepodařilo se uložit.', 'chyba');
      } finally {
        vstup.disabled = false;
      }
    });
    return h('label', { class: 'prepinac' }, h('span', null, h('b', null, `${DRUHY[k].ikona} ${DRUHY[k].nazev}`), h('br'),
      h('span', { class: 'tlumene' }, DRUHY[k].popis)), vstup);
  });
  return h('div', null,
    hlavicka(ctx, 'Upozornění z webu', { zpet: '/vice', pod: 'Nové firmy a členové Klubu' }),
    obrazovka(
      pruhUkazky(ctx),
      h('section', { class: 'karta' },
        h('h2', null, 'Co mi má chodit'),
        h('p', { class: 'tlumene' }, 'Když se na webu někdo zaregistruje, appka to ukáže vyskakovacím oknem. Každý si zapíná sám za sebe.'),
        ...prepinace),
      h('section', { class: 'karta' },
        h('h2', null, 'Posledních 30 dní'),
        seznam.length ? h('ul', { class: 'seznam' }, seznam.map((u) => h('li', null,
          h('details', { class: 'upozorneni-polozka' },
            h('summary', null,
              h('div', { class: 'nazev' }, `${druh(u).ikona} ${u.nazev}`),
              h('div', { class: 'vedlejsi' }, kdy(u.vytvoreno))),
            h('p', { class: 'hlaseni-text' }, u.popis || ''),
            tlacitkoSpravy(ctx, u, null, 'tl svetle'))))) : prazdne('🔕', 'Zatím nic. Zapni si nahoře, co ti má chodit.'))));
}
