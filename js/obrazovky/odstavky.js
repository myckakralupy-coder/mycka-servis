// Odstávky zařízení: box, vysavač nebo měničku jde vypnout („Mimo provoz“) a zase zapnout.
// Jde vypnout i celek: celou myčku ('mycka') nebo všech 5 boxů najednou ('boxy', vysavače a měnička jedou dál).
// Zákazníci to hned vidí na webu myckakralupy.cz i v appce Myčka Klub (Database Webhook → server webu).
// Vypnout i zapnout může každý ze směny, podpis a čas doplní databáze.
import { h, panel, potvrd, toast, nahrad } from '../ui.js';
import { formatDatum, formatCas, dnesISO } from '../logika.js';

export const ZARIZENI = [
  ['box1', 'Box 1'], ['box2', 'Box 2'], ['box3', 'Box 3'], ['box4', 'Box 4'], ['box5', 'Box 5'],
  ['vys1', 'Vysavač 1'], ['vys2', 'Vysavač 2'], ['vys3', 'Vysavač 3'], ['vys4', 'Vysavač 4'],
  ['menicka', 'Měnička'],
];
// Celek: web pak ukáže „Myčka je teď mimo provoz“, resp. „Boxy mimo provoz · vysavače jedou“ (server webu 1.14.4+).
export const CELEK = [['mycka', 'Celá myčka'], ['boxy', 'Všechny boxy']];
const TEXTY = {
  mycka: {
    titulek: '⛔ Vypnout celou myčku?',
    podtitulek: 'Na webu a v appce Myčka Klub se hned ukáže „Myčka je teď mimo provoz“.',
    vypnout: 'Vypnout celou myčku',
    vypnuto: 'Celá myčka je na webu mimo provoz.',
    fronta: 'Celá myčka se vypne, až bude signál.',
    zapnout: 'Zapnout celou myčku',
    naWebu: 'Na webu a v Klubu bude myčka zase v provozu.',
    zapnuto: 'Myčka je zase v provozu ✓',
    rychle: ['Mrzne, myčka je zavřená.', 'Výpadek proudu.', 'Probíhá servis celé myčky.'],
  },
  boxy: {
    titulek: '⛔ Vypnout všechny boxy?',
    podtitulek: 'Vysavače a měnička pojedou dál. Na webu a v Klubu se hned ukáže „Boxy mimo provoz · vysavače jedou“.',
    vypnout: 'Vypnout všechny boxy',
    vypnuto: 'Boxy jsou na webu mimo provoz, vysavače jedou.',
    fronta: 'Boxy se vypnou, až bude signál.',
    zapnout: 'Zapnout boxy',
    naWebu: 'Na webu a v Klubu budou boxy zase v provozu.',
    zapnuto: 'Boxy jsou zase v provozu ✓',
    rychle: ['Mrzne, boxy jsou zavřené.', 'Výpadek vody.', 'Probíhá servis boxů.'],
  },
};
export const nazevZarizeni = (id) => [...ZARIZENI, ...CELEK].find(([k]) => k === id)?.[1] || id;
export const mimoProvoz = (odstavky) => (odstavky || []).filter((o) => !o.konec);
/** Týká se odstávka zařízení? Celá myčka vypíná všechno, „boxy“ všech 5 boxů. */
export const kryje = (o, id) => o.zarizeni === id || o.zarizeni === 'mycka' || (o.zarizeni === 'boxy' && String(id).startsWith('box'));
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
  const t = TEXTY[zarizeni]; // celá myčka nebo všechny boxy
  const rychle = t ? t.rychle : RYCHLE;
  const duvod = h('input', { class: 'vstup', maxlength: 200, placeholder: `např. ${rychle[0]}`, 'aria-label': 'Text pro zákazníky' });
  const ok = await panel({
    titulek: t ? t.titulek : `⛔ Vypnout ${nazev}?`,
    podtitulek: t ? t.podtitulek : 'Na webu a v appce Myčka Klub se hned ukáže „Mimo provoz“.',
    obsah: (zavrit) => h('div', null,
      h('div', { class: 'pole' },
        h('div', { class: 'label' }, 'Text pro zákazníky (nepovinné)'),
        duvod,
        h('div', { class: 'rychle-duvody' }, rychle.map((x) => h('button', { class: 'stitek', type: 'button', onclick: () => { duvod.value = x; } }, x)))),
      h('button', { class: 'tl cervene velke plne', type: 'button', onclick: () => zavrit(true) }, t ? t.vypnout : `Vypnout ${nazev}`)),
  });
  if (!ok) return false;
  try {
    const o = await ctx.data.vypniZarizeni({ zarizeni, duvod: duvod.value.trim() || null, ukol_id: ukol?.id || null });
    if (t) toast(o?.vFronte ? t.fronta : t.vypnuto);
    else toast(o?.vFronte ? `${nazev} se vypne, až bude signál.` : `${nazev} je na webu mimo provoz.`);
    return true;
  } catch (e) { ctx.chyba(e); return false; }
}

/** Zase zapnout. Vrací true, když se zapnulo. */
export async function zapnout(ctx, o) {
  const nazev = nazevZarizeni(o.zarizeni);
  const t = TEXTY[o.zarizeni];
  const ok = await potvrd(t ? `✓ ${t.zapnout}?` : `✓ Zapnout ${nazev}?`,
    `Mimo provoz od ${kdy(ctx, o.zacatek)}${o.duvod ? ` – ${o.duvod}` : ''}. ${t ? t.naWebu : 'Na webu a v Klubu bude zase v provozu.'}`, { ano: t ? t.zapnout : `Zapnout ${nazev}` });
  if (!ok) return false;
  try {
    await ctx.data.zapniZarizeni(o.id);
    toast(t ? t.zapnuto : `${nazev} je zase v provozu ✓`);
    return true;
  } catch (e) { ctx.chyba(e); return false; }
}

/** Karta se všemi zařízeními (Servis → Závady): zelené v provozu, červené mimo provoz. Ťuknutím vypnout / zapnout. */
export function kartaZarizeni(ctx, odstavky) {
  const karta = h('section', { class: 'karta zarizeni-karta' });
  const vykresli = (seznam) => {
    const mimo = mimoProvoz(seznam);
    const prepni = async (o, id) => {
      const zmeneno = o ? await zapnout(ctx, o) : await vypnout(ctx, id);
      if (zmeneno) vykresli(await ctx.data.odstavky());
    };
    const dlazdice = ([id, nazev]) => {
      const vlastni = mimo.find((x) => x.zarizeni === id);
      const celek = vlastni ? null : mimo.find((x) => kryje(x, id)); // vypnutá celá myčka nebo všechny boxy
      const o = vlastni || celek;
      return h('button', {
        class: `zarizeni-dlazdice${o ? ' mimo' : ''}`, type: 'button',
        'aria-label': `${nazev}: ${o ? `mimo provoz${celek ? ` (${nazevZarizeni(celek.zarizeni).toLowerCase()})` : ''}, ťukni pro zapnutí` : 'v provozu, ťukni pro vypnutí'}`,
        onclick: () => prepni(o, id),
      }, h('b', null, nazev), h('span', null, o ? `⛔ ${celek ? nazevZarizeni(celek.zarizeni).toLowerCase() : 'mimo provoz'}` : '✓ v provozu'));
    };
    const tlacitkoCelku = ([id]) => {
      const o = mimo.find((x) => x.zarizeni === id);
      return h('button', { class: `tl velke ${o ? 'svetle' : 'cervene'}`, type: 'button', onclick: () => prepni(o, id) },
        o ? `✓ ${TEXTY[id].zapnout}` : `⛔ ${TEXTY[id].vypnout}`);
    };
    nahrad(karta,
      h('h2', null, '🚦 Zařízení pro zákazníky', mimo.length ? h('span', { class: 'stitek cerveny' }, `${mimo.length} mimo provoz`) : null),
      h('p', { class: 'popis' }, 'Ťuknutím vypneš nebo zase zapneš. Zákazníci to hned uvidí na webu i v appce Myčka Klub.'),
      h('div', { class: 'tlacitka celek-tlacitka' }, CELEK.map(tlacitkoCelku)),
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
    h('span', { class: 'vedlejsi' }, 'Zákazníci to vidí na webu i v Klubu. Zapnout jde v Servisu → Závady nebo dole přes 🚦 Vypnout provoz.'));
}

/** Úvod: zástupce „🚦 Vypnout provoz“ – celá myčka, jen boxy (vysavače jedou), nebo jednotlivá zařízení. */
export async function panelVypnuti(ctx) {
  const mimo = mimoProvoz(await ctx.data.odstavky().catch(() => []));
  const volba = await panel({
    titulek: '🚦 Vypnout provoz',
    podtitulek: 'Zákazníci to hned uvidí na webu i v appce Myčka Klub.',
    obsah: (zavrit) => h('div', { class: 'celek-volby' },
      CELEK.map(([id]) => {
        const o = mimo.find((x) => x.zarizeni === id);
        return o
          ? h('button', { class: 'tl svetle velke plne', type: 'button', onclick: () => zavrit({ zapnout: o }) }, `✓ ${TEXTY[id].zapnout}`)
          : h('button', { class: 'tl cervene velke plne', type: 'button', onclick: () => zavrit({ vypnout: id }) },
            id === 'boxy' ? `⛔ ${TEXTY[id].vypnout} (vysavače jedou)` : `⛔ ${TEXTY[id].vypnout}`);
      }),
      h('a', { class: 'tl svetle velke plne', href: '#/servis/zavady', onclick: () => zavrit(null) }, 'Jednotlivé boxy a vysavače →')),
  });
  if (!volba) return false;
  const zmeneno = volba.vypnout ? await vypnout(ctx, volba.vypnout) : await zapnout(ctx, volba.zapnout);
  if (zmeneno) ctx.obnov();
  return zmeneno;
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
