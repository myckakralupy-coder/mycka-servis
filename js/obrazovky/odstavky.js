// Odstávky zařízení: box, vysavač nebo měničku jde vypnout („Mimo provoz“) a zase zapnout.
// Jde vypnout i celek: celou myčku ('mycka') nebo všech 5 boxů najednou ('boxy', vysavače a měnička jedou dál).
// Zákazníci to hned vidí na webu myckakralupy.cz i v appce Myčka Klub (Database Webhook → server webu).
// Vypnout i zapnout může každý ze směny, podpis a čas doplní databáze.
// Michal 5. 12.: vypnout jde hned nebo za chvíli (naplánovaně), na jak dlouho (pak je samo zase v provozu, web
// ukáže „mimo provoz do 18:00“) nebo do odvolání. Důvod i konec jde upravit i po vypnutí (db/028).
import { h, panel, potvrd, toast, nahrad } from '../ui.js';
import {
  dnesISO, pridejDny, casPole, okamzikVPraze, odstavkaBezi, odstavkaNaplanovana, ODSTAVKA_KDY, ODSTAVKA_DELKA, ODSTAVKA_PLAN_DNI,
  casyOdstavky, chybaOdstavky, prekryvOdstavky, kdyOdstavky, doKdyOdstavky, shrnutiOdstavky,
} from '../logika.js';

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
    podtitulek: 'Na webu a v appce Myčka Klub se ukáže „Myčka je mimo provoz“.',
    jeMimo: '⛔ Celá myčka je mimo provoz',
    sloveso: ['je', 'se vypne'],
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
    podtitulek: 'Vysavače a měnička pojedou dál. Na webu a v Klubu se ukáže „Boxy mimo provoz · vysavače jedou“.',
    jeMimo: '⛔ Všechny boxy jsou mimo provoz',
    sloveso: ['jsou', 'se vypnou'],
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
/** Právě mimo provoz (začala a konec ještě nepřišel). */
export const mimoProvoz = (odstavky) => (odstavky || []).filter((o) => odstavkaBezi(o));
/** Naplánovaná vypnutí (začnou později), nejbližší první. */
export const naplanovane = (odstavky) => (odstavky || []).filter((o) => odstavkaNaplanovana(o))
  .sort((a, b) => Date.parse(a.zacatek) - Date.parse(b.zacatek));
/** Týká se odstávka zařízení? Celá myčka vypíná všechno, „boxy“ všech 5 boxů. */
export const kryje = (o, id) => o.zarizeni === id || o.zarizeni === 'mycka' || (o.zarizeni === 'boxy' && String(id).startsWith('box'));
const RYCHLE = ['Čekáme na náhradní díl.', 'Probíhá oprava.', 'Probíhá servis.'];

const vCase = (ts) => kdyOdstavky(ts).replace(/ (\d+:\d+)$/, ' v $1');
/** „zítra 8:00–12:00“, „dnes 14:00 – zítra 8:00“, bez konce „zítra 8:00, do odvolání“. */
function rozsah(o) {
  if (!o.konec) return `${kdyOdstavky(o.zacatek)}, do odvolání`;
  return dnesISO(new Date(o.zacatek)) === dnesISO(new Date(o.konec))
    ? `${kdyOdstavky(o.zacatek)}–${kdyOdstavky(o.konec).split(' ').pop()}`
    : `${kdyOdstavky(o.zacatek)} – ${kdyOdstavky(o.konec)}`;
}
const celaHodina = (ms) => Math.ceil(ms / 3600e3) * 3600e3; // Praha má posun v celých hodinách
const stejnyCas = (a, b) => (a ? Date.parse(a) : null) === (b ? Date.parse(b) : null);

/** Zařízení, kterých se týká závada: boxy a vysavače z míst, měnička podle názvu („Měnička: …“ z webu). */
export function zarizeniZavady(u) {
  const z = (u.mista || []).filter((m) => ZARIZENI.some(([k]) => k === m));
  if (/^\s*měni[čc]ka/i.test(u.nazev || '')) z.push('menicka');
  return [...new Set(z)];
}

/** Řada voleb, vybraná jedna (jako jinde v appce). */
function volby(moznosti, vybrana, priZmene, popis) {
  const uzel = h('div', { class: 'vyber', role: 'group', 'aria-label': popis });
  const vykresli = () => uzel.replaceChildren(...moznosti.map(([k, text]) => h('button', {
    type: 'button', class: k === vybrana ? 'zapnuto' : '', 'aria-pressed': String(k === vybrana),
    onclick: () => { vybrana = k; vykresli(); priZmene(k); },
  }, text)));
  vykresli();
  return uzel;
}

/**
 * Okno odstávky: nové vypnutí (zarizeni), nebo úprava běžící či naplánované odstávky (o).
 * Kdy vypnout (hned / za chvíli / jindy), na jak dlouho (do odvolání / 30 min… / do data a času), text pro zákazníky.
 * U běžící: Zapnout teď, úprava důvodu a konce. U naplánované: posunout, upravit, zrušit. Vrací true, když se něco změnilo.
 */
export async function oknoOdstavky(ctx, { zarizeni = null, o = null, ukol = null, odstavky = null } = {}) {
  zarizeni = o?.zarizeni || zarizeni;
  const seznam = odstavky || await ctx.data.odstavky().catch(() => []);
  const nazev = nazevZarizeni(zarizeni);
  const t = TEXTY[zarizeni]; // celá myčka nebo všechny boxy
  const rychle = t ? t.rychle : RYCHLE;
  const [je, seVypne] = t ? t.sloveso : ['je', 'se vypne']; // „Všechny boxy jsou / se vypnou“
  const bezi = Boolean(o) && odstavkaBezi(o);
  const planovana = Boolean(o) && !bezi;
  const dnes = dnesISO();

  // Kdy vypnout: minuty od teď, nebo „jindy“ (den a čas). U běžící se začátek nemění.
  let kdy = planovana ? 'jindy' : 0;
  let sahlNaKdy = false;
  const zacJindy = planovana ? o.zacatek : new Date(celaHodina(Date.now() + 3600e3)).toISOString();
  const kdyDen = h('input', { class: 'vstup', type: 'date', min: dnes, max: pridejDny(dnes, ODSTAVKA_PLAN_DNI), value: dnesISO(new Date(zacJindy)), 'aria-label': 'Den vypnutí' });
  const kdyCas = h('input', { class: 'vstup', type: 'time', value: casPole(zacJindy), 'aria-label': 'Čas vypnutí' });
  const kdyJindy = h('div', { class: 'dva-sloupce odstavka-jindy', hidden: kdy !== 'jindy' }, kdyDen, kdyCas);

  // Na jak dlouho: do odvolání, minuty (od vypnutí, u běžící od teď), nebo „do“ (den a čas).
  let delka = o?.konec ? 'do' : null;
  let sahlNaDelku = false;
  const doDen = h('input', { class: 'vstup', type: 'date', min: dnes, value: o?.konec ? dnesISO(new Date(o.konec)) : '', 'aria-label': 'Den, kdy bude zase v provozu' });
  const doCas = h('input', { class: 'vstup', type: 'time', value: o?.konec ? casPole(o.konec) : '', 'aria-label': 'Čas, kdy bude zase v provozu' });
  const doJindy = h('div', { class: 'dva-sloupce odstavka-jindy', hidden: delka !== 'do' }, doDen, doCas);

  const duvod = h('input', { class: 'vstup', maxlength: 200, value: o?.duvod || '', placeholder: `např. ${rychle[0]}`, 'aria-label': 'Text pro zákazníky' });
  const shrnuti = h('p', { class: 'odstavka-shrnuti', 'aria-live': 'polite' });
  const chybaText = h('p', { class: 'chyba-text', role: 'alert', hidden: true });

  // Časy podle voleb; null a text chyby, když něco chybí nebo nedává smysl.
  const spocitej = () => {
    if (!bezi && kdy === 'jindy' && (!kdyDen.value || !kdyCas.value)) return { chyba: 'Vyber den a čas vypnutí.' };
    if (delka === 'do' && (!doDen.value || !doCas.value)) return { chyba: 'Vyber den a čas, kdy bude zase v provozu.' };
    const c = casyOdstavky({
      kdy: bezi ? o.zacatek : kdy === 'jindy' ? { den: kdyDen.value, cas: kdyCas.value } : kdy,
      delka: delka === 'do' ? { den: doDen.value, cas: doCas.value } : delka,
    });
    // u úpravy se nezměněné hodnoty berou z databáze (přesně, se sekundami)
    if (o && !sahlNaKdy) c.zacatek = o.zacatek;
    if (o && !sahlNaDelku) c.konec = o.konec || null;
    const zacatekMenen = !o || (planovana && sahlNaKdy);
    const ch = chybaOdstavky(c, { zacatekMenen });
    if (ch) return { ...c, chyba: ch };
    const jina = prekryvOdstavky(seznam, { id: o?.id || null, zarizeni, ...c });
    if (jina) return { ...c, chyba: `${nazev} je v tu dobu už mimo provoz (${rozsah(jina)}). Uprav nebo zruš tu odstávku.` };
    return c;
  };
  const obnov = () => {
    const c = spocitej();
    chybaText.hidden = !c.chyba;
    chybaText.textContent = c.chyba || '';
    shrnuti.hidden = Boolean(c.chyba);
    shrnuti.textContent = c.chyba ? '' : shrnutiOdstavky(c, new Date(), { bezi });
  };
  for (const pole of [kdyDen, kdyCas]) pole.addEventListener('input', () => { sahlNaKdy = true; obnov(); });
  for (const pole of [doDen, doCas]) pole.addEventListener('input', () => { sahlNaDelku = true; obnov(); });

  let hlavni = null; // Vypnout / Naplánovat / Uložit (text podle „Kdy vypnout“)
  const textHlavniho = () => (o ? 'Uložit změny' : kdy === 0 ? (t ? t.vypnout : `Vypnout ${nazev}`) : '🗓 Naplánovat vypnutí');
  const kdyVolby = volby([...ODSTAVKA_KDY, ['jindy', 'Jindy…']], kdy, (k) => {
    kdy = k; sahlNaKdy = true; kdyJindy.hidden = k !== 'jindy';
    if (hlavni) hlavni.textContent = textHlavniho();
    obnov();
  }, 'Kdy vypnout');
  const delkaVolby = volby([...ODSTAVKA_DELKA, ['do', 'Do…']], delka, (k) => {
    delka = k; sahlNaDelku = true; doJindy.hidden = k !== 'do';
    if (k === 'do' && (!doDen.value || !doCas.value)) {
      // předvyplnit: 2 hodiny po vypnutí, na celou hodinu
      const z = bezi || (o && !sahlNaKdy) ? o.zacatek
        : kdy === 'jindy' ? (kdyDen.value && kdyCas.value ? okamzikVPraze(kdyDen.value, kdyCas.value) : null)
          : new Date(Date.now() + kdy * 60e3).toISOString();
      const k2 = new Date(celaHodina(Math.max(z ? Date.parse(z) : 0, Date.now()) + 2 * 3600e3)).toISOString();
      doDen.value = dnesISO(new Date(k2));
      doCas.value = casPole(k2);
    }
    obnov();
  }, 'Na jak dlouho');
  obnov();

  const casti = (zavrit) => [
    bezi ? [
      h('button', { class: 'tl zelene velke plne odstavka-zapnout', type: 'button', onclick: () => zavrit('zapnout') },
        t ? `✓ ${t.zapnout} teď` : `✓ Zapnout ${nazev} teď`),
      h('p', { class: 'odstavka-oddelovac' }, 'nebo uprav důvod a konec:'),
    ] : null,
    bezi ? null : h('div', { class: 'pole odstavka-cas' },
      h('div', { class: 'label' }, 'Kdy vypnout'), kdyVolby, kdyJindy),
    h('div', { class: 'pole odstavka-cas' },
      h('div', { class: 'label' }, bezi ? 'Na jak dlouho (od teď)' : 'Na jak dlouho'), delkaVolby, doJindy),
    h('div', { class: 'pole' },
      h('div', { class: 'label' }, 'Text pro zákazníky (nepovinné)'),
      duvod,
      h('div', { class: 'rychle-duvody' }, rychle.map((x) => h('button', { class: 'stitek', type: 'button', onclick: () => { duvod.value = x; } }, x)))),
    shrnuti,
    chybaText,
    hlavni = h('button', {
      class: `tl velke plne ${o ? '' : 'cervene'}`, type: 'button',
      onclick: () => { const c = spocitej(); if (c.chyba) { obnov(); chybaText.scrollIntoView?.({ block: 'nearest' }); return; } zavrit({ ulozit: c }); },
    }, textHlavniho()),
    planovana ? [
      h('div', { class: 'mezera' }),
      h('button', { class: 'tl svetle plne odstavka-zrusit', type: 'button', onclick: () => zavrit('zrusit') }, 'Zrušit naplánované vypnutí'),
    ] : null,
  ];
  const volba = await panel({
    titulek: !o ? (t ? t.titulek : `⛔ Vypnout ${nazev}?`) : bezi ? (t ? t.jeMimo : `⛔ ${nazev} je mimo provoz`) : `🗓 ${nazev}: naplánované vypnutí`,
    podtitulek: !o ? (t ? t.podtitulek : 'Zákazníci uvidí „Mimo provoz“ na webu i v appce Myčka Klub, s koncem i do kdy.')
      : [bezi ? `Od ${kdyOdstavky(o.zacatek)}` : `Vypne se ${vCase(o.zacatek)}`, doKdyOdstavky(o.konec),
        o.zalozil ? ctx.jmeno(o.zalozil) : null, o.vFronte ? 'čeká na signál' : null].filter(Boolean).join(' · '),
    obsah: (zavrit) => {
      // Panel dá kurzor do prvního pole; datum a čas ne (v telefonu by vyskočil výběr a zakryl volby).
      setTimeout(() => { if ([kdyDen, kdyCas, doDen, doCas].includes(document.activeElement)) document.activeElement.blur(); }, 0);
      return h('div', { class: 'odstavka-okno' }, casti(zavrit));
    },
  });
  if (!volba) return false;
  try {
    if (volba === 'zapnout' || volba === 'zrusit') {
      await ctx.data.zapniZarizeni(o.id);
      toast(volba === 'zrusit' ? `Naplánované vypnutí (${nazev}) je zrušené.` : t ? t.zapnuto : `${nazev} je zase v provozu ✓`);
      return true;
    }
    const c = volba.ulozit;
    const text = duvod.value.trim() || null;
    if (!o) {
      const hned = kdy === 0;
      const v = await ctx.data.vypniZarizeni({ zarizeni, duvod: text, ukol_id: ukol?.id || null, zacatek: hned ? null : c.zacatek, konec: c.konec });
      if (v?.vFronte) toast(hned ? (t ? t.fronta : `${nazev} se vypne, až bude signál.`) : 'Naplánované vypnutí se uloží, až bude signál.');
      else if (!hned) toast(`${nazev} ${seVypne} ${vCase(c.zacatek)}${c.konec ? `, ${doKdyOdstavky(c.konec)}` : ''}.`);
      else if (c.konec) toast(`${nazev} ${je} na webu mimo provoz ${doKdyOdstavky(c.konec)}.`);
      else toast(t ? t.vypnuto : `${nazev} je na webu mimo provoz.`);
      return true;
    }
    const zmeny = {};
    if (text !== (o.duvod || null)) zmeny.duvod = text;
    if (planovana && sahlNaKdy && !stejnyCas(c.zacatek, o.zacatek)) zmeny.zacatek = c.zacatek;
    if (sahlNaDelku && !stejnyCas(c.konec, o.konec)) zmeny.konec = c.konec;
    if (!Object.keys(zmeny).length) { toast('Beze změny.'); return false; }
    const v = await ctx.data.upravOdstavku(o.id, zmeny);
    if (v?.vFronte) toast('Změna odejde, až bude signál.');
    else if (planovana && Date.parse(c.zacatek) > Date.now() + 60e3 && ('zacatek' in zmeny || 'konec' in zmeny)) {
      toast(`Uloženo ✓ ${nazev} ${seVypne} ${rozsah({ ...o, ...zmeny })}.`);
    } else if ('konec' in zmeny || 'zacatek' in zmeny) toast(`Uloženo ✓ ${nazev} ${je} mimo provoz ${doKdyOdstavky(c.konec)}.`);
    else toast('Uloženo ✓');
    return true;
  } catch (e) { ctx.chyba(e); return false; }
}

/** Vypnout zařízení (okno s časem a textem pro zákazníky). Vrací true, když se vypnulo nebo naplánovalo. */
export function vypnout(ctx, zarizeni, { ukol = null } = {}) {
  return oknoOdstavky(ctx, { zarizeni, ukol });
}

/** Zase zapnout (s potvrzením; z detailu závady a po vyřešení závady). Vrací true, když se zapnulo. */
export async function zapnout(ctx, o) {
  const nazev = nazevZarizeni(o.zarizeni);
  const t = TEXTY[o.zarizeni];
  const ok = await potvrd(t ? `✓ ${t.zapnout}?` : `✓ Zapnout ${nazev}?`,
    `Mimo provoz od ${kdyOdstavky(o.zacatek)}${o.konec ? `, ${doKdyOdstavky(o.konec)}` : ''}${o.duvod ? ` – ${o.duvod}` : ''}. ${t ? t.naWebu : 'Na webu a v Klubu bude zase v provozu.'}`,
    { ano: t ? t.zapnout : `Zapnout ${nazev}` });
  if (!ok) return false;
  try {
    await ctx.data.zapniZarizeni(o.id);
    toast(t ? t.zapnuto : `${nazev} je zase v provozu ✓`);
    return true;
  } catch (e) { ctx.chyba(e); return false; }
}

/** Řádek odstávky v seznamu (ťuknutím úprava). */
function radekOdstavky(ctx, o, otevri) {
  const bezi = odstavkaBezi(o);
  return h('li', null, h('button', { class: 'odstavka-radek', type: 'button', onclick: () => otevri(o) },
    h('b', null, nazevZarizeni(o.zarizeni)),
    bezi ? ` mimo provoz od ${kdyOdstavky(o.zacatek)} · ${doKdyOdstavky(o.konec)}` : ` 🗓 vypne se ${rozsah(o)}`,
    o.zalozil ? ` · ${ctx.jmeno(o.zalozil)}` : '',
    o.duvod ? ` · „${o.duvod}“` : '',
    o.vFronte ? ' · čeká na signál' : '',
    h('span', { class: 'upravit' }, ' · upravit ›')));
}

/** Karta se všemi zařízeními (Servis → Závady): zelené v provozu, červené mimo provoz. Ťuknutím vypnout / upravit. */
export function kartaZarizeni(ctx, odstavky) {
  const karta = h('section', { class: 'karta zarizeni-karta' });
  let posledni = odstavky;
  let podpis = '';
  // co právě platí (běží / naplánovaná / nic): když se to časem změní, karta se překreslí sama
  const stav = (seznam) => (seznam || []).map((o) => `${o.id}:${odstavkaBezi(o) ? 1 : odstavkaNaplanovana(o) ? 2 : 0}`).join();
  const vykresli = (seznam) => {
    posledni = seznam;
    podpis = stav(seznam);
    const mimo = mimoProvoz(seznam);
    const plan = naplanovane(seznam);
    const otevri = async (o, id = null) => {
      const zmeneno = await oknoOdstavky(ctx, { o, zarizeni: id, odstavky: seznam });
      if (zmeneno) vykresli(await ctx.data.odstavky());
    };
    const dlazdice = ([id, nazev]) => {
      const vlastni = mimo.find((x) => x.zarizeni === id);
      const celek = vlastni ? null : mimo.find((x) => kryje(x, id)); // vypnutá celá myčka nebo všechny boxy
      const o = vlastni || celek;
      const pristi = o ? null : plan.find((x) => x.zarizeni === id); // naplánovaný celek je na tlačítkách nahoře
      const popis = o ? `⛔ ${celek ? nazevZarizeni(celek.zarizeni).toLowerCase() : o.konec ? doKdyOdstavky(o.konec) : 'mimo provoz'}` : '✓ v provozu';
      return h('button', {
        class: `zarizeni-dlazdice${o ? ' mimo' : pristi ? ' planovano' : ''}`, type: 'button',
        'aria-label': `${nazev}: ${o ? `mimo provoz${celek ? ` (${nazevZarizeni(celek.zarizeni).toLowerCase()})` : ''} ${doKdyOdstavky(o.konec)}, ťukni pro zapnutí nebo úpravu`
          : `v provozu${pristi ? `, vypne se ${kdyOdstavky(pristi.zacatek)}` : ''}, ťukni pro ${pristi ? 'úpravu' : 'vypnutí'}`}`,
        onclick: () => otevri(o || pristi || null, id),
      }, h('b', null, nazev), h('span', null, popis),
      pristi ? h('span', { class: 'plan' }, `🗓 ${kdyOdstavky(pristi.zacatek).replace(/^dnes /, '')}`) : null);
    };
    const tlacitkoCelku = ([id]) => {
      const o = mimo.find((x) => x.zarizeni === id);
      const p = o ? null : plan.find((x) => x.zarizeni === id);
      return h('button', { class: `tl velke ${o || p ? 'svetle' : 'cervene'}`, type: 'button', onclick: () => otevri(o || p || null, id) },
        o ? `✓ ${TEXTY[id].zapnout}…` : p ? `🗓 ${nazevZarizeni(id)}: ${kdyOdstavky(p.zacatek)}` : `⛔ ${TEXTY[id].vypnout}`);
    };
    nahrad(karta,
      h('h2', null, '🚦 Zařízení pro zákazníky', mimo.length ? h('span', { class: 'stitek cerveny' }, `${mimo.length} mimo provoz`)
        : plan.length ? h('span', { class: 'stitek oranzovy' }, `${plan.length} naplánováno`) : null),
      h('p', { class: 'popis' }, 'Ťuknutím vypneš (hned, nebo za chvíli a na jak dlouho), zapneš nebo upravíš. Zákazníci to vidí na webu i v appce Myčka Klub.'),
      h('div', { class: 'tlacitka celek-tlacitka' }, CELEK.map(tlacitkoCelku)),
      h('div', { class: 'zarizeni-mrizka' }, ZARIZENI.map(dlazdice)),
      mimo.length || plan.length ? h('ul', { class: 'zarizeni-mimo' }, [...mimo, ...plan].map((o) => radekOdstavky(ctx, o, otevri))) : null);
  };
  vykresli(odstavky);
  const casovac = setInterval(() => {
    if (!karta.isConnected) { clearInterval(casovac); return; }
    if (stav(posledni) !== podpis) vykresli(posledni);
  }, 30e3);
  return karta;
}

/** Úvod: když je něco mimo provoz, červená karta pro všechny (ťuknutím do Servisu); naplánovaná vypnutí pod tím. */
export function kartaMimoProvoz(ctx, odstavky) {
  const mimo = mimoProvoz(odstavky);
  const plan = naplanovane(odstavky);
  if (!mimo.length && !plan.length) return null;
  const planText = plan.length ? `🗓 Naplánováno: ${plan.map((o) => `${nazevZarizeni(o.zarizeni)} ${rozsah(o)}`).join('; ')}` : null;
  if (!mimo.length) {
    return h('a', { class: 'karta mimo-provoz-karta planovane', href: '#/servis/zavady' },
      h('p', null, planText),
      h('span', { class: 'vedlejsi' }, 'Zákazníci to na webu a v Klubu uvidí až v ten čas. Upravit nebo zrušit jde v Servisu → Závady.'));
  }
  return h('a', { class: 'karta mimo-provoz-karta', href: '#/servis/zavady' },
    h('h2', null, '⛔ Mimo provoz'),
    h('p', null, mimo.map((o) => `${nazevZarizeni(o.zarizeni)} (od ${kdyOdstavky(o.zacatek)}${o.konec ? `, ${doKdyOdstavky(o.konec)}` : ''})`).join(', ')),
    planText ? h('p', { class: 'plan' }, planText) : null,
    h('span', { class: 'vedlejsi' }, 'Zákazníci to vidí na webu i v Klubu. Zapnout nebo upravit jde v Servisu → Závady nebo dole přes 🚦 Vypnout provoz.'));
}

/** Úvod: zástupce „🚦 Vypnout provoz“ – celá myčka, jen boxy (vysavače jedou), nebo jednotlivá zařízení. */
export async function panelVypnuti(ctx) {
  const seznam = await ctx.data.odstavky().catch(() => []);
  const mimo = mimoProvoz(seznam);
  const plan = naplanovane(seznam);
  const volba = await panel({
    titulek: '🚦 Vypnout provoz',
    podtitulek: 'Hned, nebo za chvíli a na jak dlouho. Zákazníci to uvidí na webu i v appce Myčka Klub.',
    obsah: (zavrit) => h('div', { class: 'celek-volby' },
      CELEK.map(([id]) => {
        const o = mimo.find((x) => x.zarizeni === id);
        const p = o ? null : plan.find((x) => x.zarizeni === id);
        if (o) return h('button', { class: 'tl svetle velke plne', type: 'button', onclick: () => zavrit({ o }) }, `✓ ${TEXTY[id].zapnout}…`);
        if (p) return h('button', { class: 'tl svetle velke plne', type: 'button', onclick: () => zavrit({ o: p }) }, `🗓 ${nazevZarizeni(id)}: vypne se ${kdyOdstavky(p.zacatek)}`);
        return h('button', { class: 'tl cervene velke plne', type: 'button', onclick: () => zavrit({ zarizeni: id }) },
          id === 'boxy' ? `⛔ ${TEXTY[id].vypnout} (vysavače jedou)` : `⛔ ${TEXTY[id].vypnout}`);
      }),
      h('a', { class: 'tl svetle velke plne', href: '#/servis/zavady', onclick: () => zavrit(null) }, 'Jednotlivé boxy a vysavače →')),
  });
  if (!volba) return false;
  const zmeneno = await oknoOdstavky(ctx, { ...volba, odstavky: seznam });
  if (zmeneno) ctx.obnov();
  return zmeneno;
}

/** V detailu závady: vypnout zařízení, kterých se týká, nebo upravit / zapnout jejich odstávku. */
export function tlacitkaZavady(ctx, u, odstavky, zavrit) {
  const zarizeni = zarizeniZavady(u);
  if (!zarizeni.length) return null;
  const mimo = mimoProvoz(odstavky);
  const plan = naplanovane(odstavky);
  return h('div', { class: 'tlacitka zavada-zarizeni' }, zarizeni.map((id) => {
    const o = mimo.find((x) => x.zarizeni === id);
    const p = o ? null : plan.find((x) => x.zarizeni === id);
    if (o) return h('button', { class: 'tl svetle', type: 'button', onclick: () => zavrit({ upravit: o }) }, `⛔ ${nazevZarizeni(id)} ${doKdyOdstavky(o.konec)}: zapnout / upravit`);
    if (p) return h('button', { class: 'tl svetle', type: 'button', onclick: () => zavrit({ upravit: p }) }, `🗓 ${nazevZarizeni(id)}: vypne se ${kdyOdstavky(p.zacatek)}`);
    return h('button', { class: 'tl svetle zavada-vypnout', type: 'button', onclick: () => zavrit({ vypnout: id }) }, `⛔ Vypnout ${nazevZarizeni(id)} na webu`);
  }));
}
