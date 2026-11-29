// Odstávky zařízení: box, vysavač nebo měničku jde vypnout („Mimo provoz“) a zase zapnout.
// Zákazníci to hned vidí na webu myckakralupy.cz i v appce Myčka Klub (Database Webhook → server webu).
// Vypnout i zapnout může každý ze směny, podpis a čas doplní databáze.
import { h, panel, potvrd, toast, nahrad } from '../ui.js';
import { formatDatum, formatCas, dnesISO } from '../logika.js';

export const ZARIZENI = [
  ['box1', 'Box 1'], ['box2', 'Box 2'], ['box3', 'Box 3'], ['box4', 'Box 4'], ['box5', 'Box 5'],
  ['vys1', 'Vysavač 1'], ['vys2', 'Vysavač 2'], ['vys3', 'Vysavač 3'], ['vys4', 'Vysavač 4'],
  ['menicka', 'Měnička'],
];
export const nazevZarizeni = (id) => ZARIZENI.find(([k]) => k === id)?.[1] || id;
export const mimoProvoz = (odstavky) => (odstavky || []).filter((o) => !o.konec);
const RYCHLE = ['Čekáme na náhradní díl.', 'Probíhá oprava.', 'Probíhá servis.'];

function kdy(ctx, ts) {
  const den = dnesISO(new Date(ts));
  return `${den === ctx.dnes ? 'dnes' : formatDatum(den)} ${formatCas(ts)}`;
}

/** Zařízení, kterých se týká závada: boxy a vysavače z míst, měnička podle názvu („Měnička: …“ z webu). */
export function zarizeniZavady(u) {
  const z = (u.mista || []).filter((m) => ZARIZENI.some(([k]) => k === m));
  if (/^\s*měni[čc]ka/i.test(u.nazev || '')) z.push('menicka');
  return [...new Set(z)];
}

/** Vypnout zařízení: krátký text pro zákazníky je nepovinný. Vrací true, když se vypnulo. */
export async function vypnout(ctx, zarizeni, { ukol = null } = {}) {
  const nazev = nazevZarizeni(zarizeni);
  const duvod = h('input', { class: 'vstup', maxlength: 200, placeholder: 'např. Čekáme na náhradní díl.', 'aria-label': 'Text pro zákazníky' });
  const ok = await panel({
    titulek: `⛔ Vypnout ${nazev}?`,
    podtitulek: 'Na webu a v appce Myčka Klub se hned ukáže „Mimo provoz“.',
    obsah: (zavrit) => h('div', null,
      h('div', { class: 'pole' },
        h('div', { class: 'label' }, 'Text pro zákazníky (nepovinné)'),
        duvod,
        h('div', { class: 'rychle-duvody' }, RYCHLE.map((t) => h('button', { class: 'stitek', type: 'button', onclick: () => { duvod.value = t; } }, t)))),
      h('button', { class: 'tl cervene velke plne', type: 'button', onclick: () => zavrit(true) }, `Vypnout ${nazev}`)),
  });
  if (!ok) return false;
  try {
    const o = await ctx.data.vypniZarizeni({ zarizeni, duvod: duvod.value.trim() || null, ukol_id: ukol?.id || null });
    toast(o?.vFronte ? `${nazev} se vypne, až bude signál.` : `${nazev} je na webu mimo provoz.`);
    return true;
  } catch (e) { ctx.chyba(e); return false; }
}

/** Zase zapnout. Vrací true, když se zapnulo. */
export async function zapnout(ctx, o) {
  const nazev = nazevZarizeni(o.zarizeni);
  const ok = await potvrd(`✓ Zapnout ${nazev}?`,
    `Mimo provoz od ${kdy(ctx, o.zacatek)}${o.duvod ? ` – ${o.duvod}` : ''}. Na webu a v Klubu bude zase v provozu.`, { ano: `Zapnout ${nazev}` });
  if (!ok) return false;
  try {
    await ctx.data.zapniZarizeni(o.id);
    toast(`${nazev} je zase v provozu ✓`);
    return true;
  } catch (e) { ctx.chyba(e); return false; }
}

/** Karta se všemi zařízeními (Servis → Závady): zelené v provozu, červené mimo provoz. Ťuknutím vypnout / zapnout. */
export function kartaZarizeni(ctx, odstavky) {
  const karta = h('section', { class: 'karta zarizeni-karta' });
  const vykresli = (seznam) => {
    const mimo = mimoProvoz(seznam);
    const dlazdice = ([id, nazev]) => {
      const o = mimo.find((x) => x.zarizeni === id);
      return h('button', {
        class: `zarizeni-dlazdice${o ? ' mimo' : ''}`, type: 'button',
        'aria-label': `${nazev}: ${o ? 'mimo provoz, ťukni pro zapnutí' : 'v provozu, ťukni pro vypnutí'}`,
        onclick: async () => {
          const zmeneno = o ? await zapnout(ctx, o) : await vypnout(ctx, id);
          if (zmeneno) vykresli(await ctx.data.odstavky());
        },
      }, h('b', null, nazev), h('span', null, o ? '⛔ mimo provoz' : '✓ v provozu'));
    };
    nahrad(karta,
      h('h2', null, '🚦 Zařízení pro zákazníky', mimo.length ? h('span', { class: 'stitek cerveny' }, `${mimo.length} mimo provoz`) : null),
      h('p', { class: 'popis' }, 'Ťuknutím vypneš nebo zase zapneš. Zákazníci to hned uvidí na webu i v appce Myčka Klub.'),
      h('div', { class: 'zarizeni-mrizka' }, ZARIZENI.map(dlazdice)),
      mimo.length ? h('ul', { class: 'zarizeni-mimo' }, mimo.map((o) => h('li', null,
        h('b', null, nazevZarizeni(o.zarizeni)),
        ` mimo provoz od ${kdy(ctx, o.zacatek)}`,
        o.zalozil ? ` · ${ctx.jmeno(o.zalozil)}` : '',
        o.duvod ? ` · „${o.duvod}“` : '',
        o.vFronte ? ' · čeká na signál' : ''))) : null);
  };
  vykresli(odstavky);
  return karta;
}

/** Úvod: když je něco mimo provoz, červená karta pro všechny (ťuknutím do Servisu). */
export function kartaMimoProvoz(ctx, odstavky) {
  const mimo = mimoProvoz(odstavky);
  if (!mimo.length) return null;
  return h('a', { class: 'karta mimo-provoz-karta', href: '#/servis/zavady' },
    h('h2', null, '⛔ Mimo provoz'),
    h('p', null, mimo.map((o) => `${nazevZarizeni(o.zarizeni)} (od ${kdy(ctx, o.zacatek)})`).join(', ')),
    h('span', { class: 'vedlejsi' }, 'Zákazníci to vidí na webu i v Klubu. Zapnout jde v Servisu → Závady.'));
}

/** V detailu závady: vypnout / zapnout zařízení, kterých se týká. */
export function tlacitkaZavady(ctx, u, odstavky, zavrit) {
  const zarizeni = zarizeniZavady(u);
  if (!zarizeni.length) return null;
  const mimo = mimoProvoz(odstavky);
  return h('div', { class: 'tlacitka zavada-zarizeni' }, zarizeni.map((id) => {
    const o = mimo.find((x) => x.zarizeni === id);
    return o
      ? h('button', { class: 'tl svetle', type: 'button', onclick: () => zavrit({ zapnout: o }) }, `✓ Zapnout ${nazevZarizeni(id)}`)
      : h('button', { class: 'tl svetle zavada-vypnout', type: 'button', onclick: () => zavrit({ vypnout: id }) }, `⛔ Vypnout ${nazevZarizeni(id)} na webu`);
  }));
}
