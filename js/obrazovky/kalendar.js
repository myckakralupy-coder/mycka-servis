// Kalendář: kdo má kdy směnu, naplánované akce a servis. Termíny servisu se propisují samy z plánů
// (dny i motohodiny podle tempa), servis jde naplánovat na den a člověka a hotový je, jakmile se zapíše
// do servisní knihy. Směny plánuje správce, akci přidá každý (mění ji ten, kdo ji založil, a správce).
import { h, panel, potvrd, toast, vyber, nahrad } from '../ui.js';
import { hlavicka, obrazovka, pruhUkazky, stitekStavu, teckaNarocnosti } from './spolecne.js';
import {
  dnyTydne, kalendarDni, hotovyServis, formatRozsah, minutySmeny, stavyPlanu, pridejDny, formatDatum, nazevDne, dnesISO,
  formatZbyva, terminMth, okamzikVPraze, narocnost, smiNarocnost, rozplanujServis,
} from '../logika.js';

const BARVY = ['#d0202e', '#1d4ed8', '#15803d', '#b45309', '#7c3aed', '#0e7490', '#be185d', '#4d7c0f'];
/** Barva člověka v kalendáři (stejná všude, podle id). */
export const barvaOsoby = (id) => BARVY[[...String(id)].reduce((a, c) => a + c.charCodeAt(0), 0) % BARVY.length];
const velke = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const DNY_KRATCE = { 'pondělí': 'po', 'úterý': 'út', 'středa': 'st', 'čtvrtek': 'čt', 'pátek': 'pá', 'sobota': 'so', 'neděle': 'ne' };
const hodin = (min) => { const h_ = Math.floor(min / 60); const m = min % 60; return m ? `${h_} h ${m} min` : `${h_} h`; };
const cas5 = (t) => (t ? String(t).slice(0, 5) : '');

/** „dnes“, „zítra“, „čt 3. 12.“ */
export function kdyDen(den, dnes = dnesISO()) {
  if (den === dnes) return 'dnes';
  if (den === pridejDny(dnes, 1)) return 'zítra';
  if (den === pridejDny(dnes, -1)) return 'včera';
  return `${DNY_KRATCE[nazevDne(den)]} ${formatDatum(den)}`;
}
const mistaText = (ctx, mista) => ctx.mistaText(mista || []);

async function nactiKalendar(ctx, dny) {
  const od = dny[0];
  const do_ = dny[dny.length - 1];
  // Akce ze širšího okna: naplánovaný servis schová termín, i když je v jiném týdnu.
  const sirsiOd = [od, pridejDny(ctx.dnes, -60)].sort()[0];
  const sirsiDo = [do_, pridejDny(ctx.dnes, 180)].sort()[1];
  const [smeny, akce, posledni, odecty, zaznamy] = await Promise.all([
    ctx.data.smeny(od, do_),
    ctx.data.akce(sirsiOd, sirsiDo),
    ctx.data.posledni(),
    ctx.data.odecty({ od: pridejDny(ctx.dnes, -120) }),
    od <= ctx.dnes ? ctx.data.zaznamyOd(od, do_ < ctx.dnes ? do_ : ctx.dnes) : [],
  ]);
  const stavy = stavyPlanu({
    plany: ctx.zaklad.plany, posledni, odecty, dnes: ctx.dnes, bliziSeDni: Number(ctx.zaklad.nastaveni.blizi_se_dni ?? 7),
  });
  return { smeny, akce, posledni, stavy, zaznamy };
}

export async function obrazovkaKalendar(ctx) {
  const par = ctx.parametry();
  const zvoleny = /^\d{4}-\d{2}-\d{2}$/.test(par.get('tyden') || '') ? par.get('tyden') : ctx.dnes;
  const dny = dnyTydne(zvoleny);
  const data = await nactiKalendar(ctx, dny);
  const kal = kalendarDni({ dny, dnes: ctx.dnes, plany: ctx.zaklad.plany, ...data });
  const limitMin = Math.round(Number(ctx.zaklad.nastaveni.limit_hodin_den ?? 8) * 60);
  const tentoTyden = dny.includes(ctx.dnes);
  let jenJa = false;
  const seznam = h('div', { class: 'kal-dny' });
  const vykresli = () => nahrad(seznam, kal.map((d) => kartaDne(ctx, d, { jenJa, limitMin, data })));
  const filtry = h('div', { class: 'filtry', role: 'group', 'aria-label': 'Koho ukázat' });
  const vykresliFiltry = () => nahrad(filtry,
    h('button', { class: jenJa ? '' : 'zapnuto', 'aria-pressed': String(!jenJa), onclick: () => { jenJa = false; vykresliFiltry(); vykresli(); } }, 'Všichni'),
    h('button', { class: jenJa ? 'zapnuto' : '', 'aria-pressed': String(jenJa), onclick: () => { jenJa = true; vykresliFiltry(); vykresli(); } }, 'Jen já'));
  vykresliFiltry();
  vykresli();
  if (tentoTyden) setTimeout(() => document.getElementById(`den-${ctx.dnes}`)?.scrollIntoView({ block: 'start', behavior: 'instant' }), 60);

  const minuly = pridejDny(dny[0], -7);
  return h('div', null,
    hlavicka(ctx, 'Kalendář', { zpet: '/vice', pod: 'Směny, akce a servis' }),
    obrazovka(
      pruhUkazky(ctx),
      h('nav', { class: 'tyden-prepinac', 'aria-label': 'Týden' },
        h('a', { class: 'tyden-sipka', href: `#/kalendar?tyden=${minuly}`, 'aria-label': 'Předchozí týden' }, '‹'),
        h('div', { class: 'tyden-text' },
          h('b', null, tentoTyden ? 'Tento týden' : dny[0] === pridejDny(dnyTydne(ctx.dnes)[0], 7) ? 'Příští týden' : `Týden od ${formatDatum(dny[0])}`),
          h('span', null, `${formatDatum(dny[0])} – ${formatDatum(dny[6], true)}`)),
        h('a', { class: 'tyden-sipka', href: `#/kalendar?tyden=${pridejDny(dny[0], 7)}`, 'aria-label': 'Další týden' }, '›')),
      h('div', { class: 'kal-lista' },
        filtry,
        tentoTyden ? null : h('a', { class: 'tl svetle', href: '#/kalendar' }, 'Dnes')),
      h('button', { class: 'tl plne velke', type: 'button', onclick: () => pridat(ctx, tentoTyden ? ctx.dnes : dny[0]) }, '+ Přidat do kalendáře'),
      ctx.spravce ? h('button', { class: 'tl svetle plne', type: 'button', style: { marginTop: '10px' }, onclick: () => rozplanovatServis(ctx) },
        '🔧 Rozplánovat servis do směn') : null,
      h('div', { class: 'mezera' }),
      seznam,
      ctx.spravce ? h('button', { class: 'tl svetle plne', type: 'button', onclick: () => kopirovatTyden(ctx, dny) },
        'Zkopírovat směny z minulého týdne') : null,
      h('p', { class: 'zdroj', style: { textAlign: 'center' } },
        'Termíny servisu se doplňují samy z plánů. Naplánovaný servis se odškrtne, jakmile se zapíše do servisní knihy.')));
}

function kartaDne(ctx, d, { jenJa, limitMin }) {
  const dnesni = d.den === ctx.dnes;
  const minuly = d.den < ctx.dnes;
  const ja = ctx.ja.id;
  const smeny = jenJa ? d.smeny.filter((s) => s.osoba_id === ja) : d.smeny;
  const polozky = jenJa ? d.polozky.filter((p) => p.akce?.osoba_id === ja || p.zaznam?.provedl === ja) : d.polozky;
  const osoby = ctx.zaklad.osoby;
  // Plán hodin dne vidí jen správce (limit platí pro všechny zaměstnance dohromady, správce se nepočítá).
  const planMin = ctx.spravce
    ? d.smeny.filter((s) => osoby.find((o) => o.id === s.osoba_id)?.role !== 'spravce').reduce((a, s) => a + minutySmeny(s), 0) : 0;
  const prazdny = !smeny.length && !polozky.length;
  return h('section', { class: `karta den-kal${dnesni ? ' dnes' : ''}${minuly ? ' minuly' : ''}${prazdny ? ' prazdny' : ''}`, id: `den-${d.den}` },
    h('div', { class: 'den-hlava' },
      h('div', { class: 'den-datum' }, h('b', null, velke(nazevDne(d.den))), h('span', null, formatDatum(d.den))),
      dnesni ? h('span', { class: 'stitek cerveny' }, 'dnes') : null,
      planMin ? h('span', { class: `den-hodiny${planMin > limitMin ? ' pres' : ''}`, title: 'Naplánované hodiny zaměstnanců' },
        planMin > limitMin ? `⚠️ ${hodin(planMin)} – nad limit ${hodin(limitMin)}` : hodin(planMin)) : null,
      minuly ? null : h('button', { class: 'den-plus', type: 'button', 'aria-label': `Přidat: ${nazevDne(d.den)} ${formatDatum(d.den)}`, onclick: () => pridat(ctx, d.den) }, '+')),
    smeny.length ? h('div', { class: 'smeny' }, smeny.map((s) => smenaChip(ctx, s))) : null,
    polozky.length ? h('ul', { class: 'kal-polozky' }, polozky.map((p) => h('li', null, polozka(ctx, p)))) : null,
    prazdny && !minuly ? h('p', { class: 'den-prazdny' }, jenJa ? 'Nic pro tebe.' : 'Nic naplánováno.') : null);
}

function smenaChip(ctx, s, { tlacitko = true } = {}) {
  const moje = s.osoba_id === ctx.ja.id;
  const obsah = [h('i', { 'aria-hidden': 'true' }), h('b', null, ctx.jmeno(s.osoba_id)), h('span', null, formatRozsah(s.zacatek, s.konec))];
  const vlastnosti = { class: `smena${moje ? ' moje' : ''}`, style: `--barva: ${barvaOsoby(s.osoba_id)}` };
  return tlacitko ? h('button', { ...vlastnosti, type: 'button', onclick: () => detailSmeny(ctx, s) }, obsah) : h('span', vlastnosti, obsah);
}

function polozka(ctx, p) {
  const tl = (trida, onclick, ...deti) => h('button', { class: `kal-polozka ${trida}`, type: 'button', onclick }, ...deti);
  if (p.druh === 'akce') {
    const a = p.akce;
    return tl('akce', () => detailAkce(ctx, p),
      h('span', { class: 'kal-cas' }, a.zacatek ? formatRozsah(a.zacatek, a.konec) : 'celý den'),
      h('span', { class: 'kal-text' }, h('b', null, `📌 ${a.nazev}`),
        a.osoba_id ? h('small', null, ctx.jmeno(a.osoba_id)) : null));
  }
  if (p.druh === 'servis') {
    const a = p.akce;
    const pozde = !p.hotovo && p.terminDen && p.terminDen < p.den;
    return tl(`servis${p.hotovo ? ' hotovo' : ''}`, () => detailServisu(ctx, p),
      h('span', { class: 'kal-cas' }, a.zacatek ? formatRozsah(a.zacatek, a.konec) : 'servis'),
      h('span', { class: 'kal-text' }, h('b', null, `🔧 ${a.nazev}`),
        h('small', null, [mistaText(ctx, p.mista), a.osoba_id ? ctx.jmeno(a.osoba_id) : null].filter(Boolean).join(' · ')),
        p.hotovo ? h('span', { class: 'stitek zeleny' }, `✓ hotovo ${kdyDen(p.hotovo.datum, ctx.dnes)}`)
          : pozde ? h('span', { class: 'stitek oranzovy' }, `termín byl ${kdyDen(p.terminDen, ctx.dnes)}`) : null));
  }
  if (p.druh === 'termin') {
    const s = p.stavy[0];
    return tl(`termin ${s.stav}`, () => detailTerminu(ctx, p),
      h('span', { class: 'kal-cas' }, 'termín'),
      h('span', { class: 'kal-text' }, h('b', null, `⏰ ${p.plan.nazev}`), h('small', null, mistaText(ctx, p.mista)),
        s.stav === 'po_terminu' ? stitekStavu(s) : null));
  }
  const z = p.zaznam;
  const plan = ctx.zaklad.plany.find((x) => x.id === z.plan_id);
  return h('div', { class: 'kal-polozka zaznam' },
    h('span', { class: 'kal-cas' }, 'hotovo'),
    h('span', { class: 'kal-text' }, h('b', null, `✓ ${plan?.nazev || z.nazev || 'Úkon'}`),
      h('small', null, [mistaText(ctx, z.mista), z.provedl ? ctx.jmeno(z.provedl) : null].filter(Boolean).join(' · '))));
}

// ---------- Detaily ----------
const smiMenit = (ctx, a) => ctx.spravce || a.zalozil === ctx.ja.id;
const udaj = (ikona, obsah) => (obsah ? h('div', { class: 'udaj' }, h('span', { 'aria-hidden': 'true' }, ikona), h('div', null, obsah)) : null);
const kdyText = (a, dnes) => `${velke(kdyDen(a.den, dnes))}${a.den === dnes || a.den === pridejDny(dnes, 1) ? ` ${formatDatum(a.den)}` : ''}`
  + `${a.zacatek ? ` · ${formatRozsah(a.zacatek, a.konec)}` : ''}`;

async function detailAkce(ctx, p) {
  const a = p.akce;
  const akce = await panel({
    titulek: `📌 ${a.nazev}`,
    podtitulek: kdyText(a, ctx.dnes),
    obsah: (zavrit) => h('div', { class: 'kontakt-detail' },
      udaj('👤', a.osoba_id ? `Má na starost: ${ctx.jmeno(a.osoba_id)}` : null),
      udaj('📝', a.popis),
      udaj('✍️', `Přidal ${a.zalozil ? ctx.jmeno(a.zalozil) : '–'} ${kdyDen(dnesISO(new Date(a.zalozeno)), ctx.dnes)}`),
      smiMenit(ctx, a) ? h('div', { class: 'tlacitka', style: { marginTop: '14px' } },
        h('button', { class: 'tl svetle', onclick: () => zavrit('upravit') }, 'Upravit'),
        h('button', { class: 'tl svetle', style: { color: 'var(--cervena)' }, onclick: () => zavrit('smazat') }, 'Smazat')) : null),
  });
  if (akce === 'upravit') await formularAkce(ctx, { akce: a });
  if (akce === 'smazat') await smazat(ctx, a, 'Smazat akci?');
}

async function detailServisu(ctx, p) {
  const a = p.akce;
  const zapsat = `#/servis/zapsat?plan=${a.plan_id}&mista=${p.mista.join(',')}&zpet=${encodeURIComponent(`/kalendar?tyden=${a.den}`)}`;
  const akce = await panel({
    titulek: `🔧 ${a.nazev}`,
    podtitulek: `Naplánováno: ${kdyText(a, ctx.dnes)}`,
    obsah: (zavrit) => h('div', { class: 'kontakt-detail' },
      p.hotovo ? h('div', { class: 'razitko velke' }, `✓ Zapsáno ${kdyDen(p.hotovo.datum, ctx.dnes)}${p.hotovo.provedl ? ` · ${ctx.jmeno(p.hotovo.provedl)}` : ''}`) : null,
      udaj('📍', mistaText(ctx, p.mista)),
      udaj('👤', a.osoba_id ? `Má na starost: ${ctx.jmeno(a.osoba_id)}` : 'Kdokoli ze směny'),
      udaj('⏰', !p.hotovo && p.terminDen ? `Termín podle plánu: ${kdyDen(p.terminDen, ctx.dnes)}${p.terminDen < a.den ? ' – naplánováno až po termínu' : ''}` : null),
      udaj('📝', a.popis),
      udaj('✍️', `Naplánoval ${a.zalozil ? ctx.jmeno(a.zalozil) : '–'} ${kdyDen(dnesISO(new Date(a.zalozeno)), ctx.dnes)}`),
      h('div', { class: 'mezera' }),
      p.hotovo ? null : h('a', { class: 'tl zelene plne velke', href: zapsat, onclick: () => zavrit(null) }, '✓ Hotovo – zapsat do servisní knihy'),
      smiMenit(ctx, a) ? h('div', { class: 'tlacitka', style: { marginTop: '10px' } },
        p.hotovo ? null : h('button', { class: 'tl svetle', onclick: () => zavrit('upravit') }, 'Přesunout / upravit'),
        h('button', { class: 'tl svetle', style: { color: 'var(--cervena)' }, onclick: () => zavrit('smazat') }, p.hotovo ? 'Smazat z kalendáře' : 'Zrušit plán')) : null),
  });
  if (akce === 'upravit') await formularAkce(ctx, { akce: a, servis: true });
  if (akce === 'smazat') await smazat(ctx, a, p.hotovo ? 'Smazat z kalendáře?' : 'Zrušit naplánovaný servis?');
}

async function detailTerminu(ctx, p) {
  const zapsat = `#/servis/zapsat?plan=${p.plan.id}&mista=${p.mista.join(',')}&zpet=${encodeURIComponent(`/kalendar?tyden=${p.den}`)}`;
  const akce = await panel({
    titulek: `⏰ ${p.plan.nazev}`,
    podtitulek: 'Termín podle plánu – spočítaný z poslední výměny',
    obsah: (zavrit) => h('div', null,
      h('ul', { class: 'seznam' }, p.stavy.map((s) => h('li', { class: 'radek' },
        h('div', { class: 'hlavni' }, h('div', { class: 'nazev' }, ctx.misto(s.misto_id)),
          h('div', { class: 'vedlejsi' }, [s.posledni ? `naposledy ${formatDatum(s.posledni.datum, true)}` : null, terminMth(s)].filter(Boolean).join(' · '))),
        stitekStavu(s)))),
      h('div', { class: 'mezera' }),
      h('button', { class: 'tl plne velke', onclick: () => zavrit('naplanovat') }, '📅 Naplánovat na den a člověka'),
      h('div', { class: 'mezera' }),
      h('a', { class: 'tl zelene plne', href: zapsat, onclick: () => zavrit(null) }, '✓ Už je hotovo – zapsat')),
  });
  if (akce === 'naplanovat') await naplanovatServis(ctx, { plan: p.plan, mista: p.mista, den: p.den });
}

async function detailSmeny(ctx, s) {
  const akce = await panel({
    titulek: `👷 ${ctx.jmeno(s.osoba_id)}`,
    podtitulek: `${velke(kdyDen(s.den, ctx.dnes))} ${formatDatum(s.den)} · ${formatRozsah(s.zacatek, s.konec)}`,
    obsah: (zavrit) => h('div', { class: 'kontakt-detail' },
      udaj('📝', s.poznamka),
      ctx.spravce ? h('div', { class: 'tlacitka', style: { marginTop: '14px' } },
        h('button', { class: 'tl svetle', onclick: () => zavrit('upravit') }, 'Upravit'),
        h('button', { class: 'tl svetle', style: { color: 'var(--cervena)' }, onclick: () => zavrit('smazat') }, 'Smazat'))
        : h('p', { class: 'tlumene' }, 'Směny plánuje Michal. Když potřebuješ výměnu, domluv se s ním.')),
  });
  if (akce === 'upravit') await formularSmeny(ctx, { smena: s });
  if (akce === 'smazat' && await potvrd('Smazat směnu?', `${ctx.jmeno(s.osoba_id)} ${formatDatum(s.den)} ${formatRozsah(s.zacatek, s.konec)}`, { ano: 'Smazat', nebezpecne: true })) {
    try { await ctx.data.smazSmenu(s.id); toast('Smazáno'); ctx.obnov(); } catch (e) { ctx.chyba(e); }
  }
}

async function smazat(ctx, a, titulek) {
  if (!await potvrd(titulek, `${a.nazev} · ${kdyText(a, ctx.dnes)}`, { ano: 'Smazat', nebezpecne: true })) return;
  try { await ctx.data.smazAkci(a.id); toast('Smazáno'); ctx.obnov(); } catch (e) { ctx.chyba(e); }
}

// ---------- Přidat a upravit ----------
async function pridat(ctx, den) {
  const volba = await panel({
    titulek: `Přidat: ${nazevDne(den)} ${formatDatum(den)}`,
    obsah: (zavrit) => h('div', { class: 'volby-pridat' },
      h('button', { class: 'volba-pridat', type: 'button', onclick: () => zavrit('akce') },
        h('span', { 'aria-hidden': 'true' }, '📌'), h('b', null, 'Akce'), h('small', null, 'Dovoz, návštěva technika, revize…')),
      h('button', { class: 'volba-pridat', type: 'button', onclick: () => zavrit('servis') },
        h('span', { 'aria-hidden': 'true' }, '🔧'), h('b', null, 'Servis'), h('small', null, 'Úkon z plánu na den a člověka')),
      ctx.spravce ? h('button', { class: 'volba-pridat', type: 'button', onclick: () => zavrit('smena') },
        h('span', { 'aria-hidden': 'true' }, '👷'), h('b', null, 'Směna'), h('small', null, 'Kdo má kdy službu')) : null),
  });
  if (volba === 'akce') await formularAkce(ctx, { den });
  if (volba === 'servis') await naplanovatServis(ctx, { den });
  if (volba === 'smena') await formularSmeny(ctx, { den });
}

const pole = (popis, uzel, napoveda) => h('div', { class: 'pole' }, h('div', { class: 'label' }, popis), uzel,
  napoveda ? h('div', { class: 'napoveda' }, napoveda) : null);
const lide = (ctx) => ctx.zaklad.osoby.filter((o) => o.aktivni !== false);

async function formularSmeny(ctx, { smena = null, den = ctx.dnes } = {}) {
  const kdo = vyber(lide(ctx).map((o) => [o.id, o.jmeno]), { vybrane: smena ? [smena.osoba_id] : [], jednaJedina: true });
  const datum = h('input', { class: 'vstup', type: 'date', value: smena?.den || den, 'aria-label': 'Den' });
  const od = h('input', { class: 'vstup', type: 'time', value: cas5(smena?.zacatek) || '07:00', 'aria-label': 'Od' });
  const do_ = h('input', { class: 'vstup', type: 'time', value: cas5(smena?.konec) || '11:00', 'aria-label': 'Do' });
  const poznamka = h('input', { class: 'vstup', value: smena?.poznamka || '', placeholder: 'Poznámka (nepovinné)', 'aria-label': 'Poznámka' });
  const chyba = h('div', { class: 'chyba-text' });
  const kontrola = () => (!kdo.hodnoty().length ? 'Vyber, kdo má směnu.' : !datum.value ? 'Vyber den.'
    : !(do_.value > od.value) ? 'Konec musí být po začátku.' : '');
  const ok = await panel({
    titulek: smena ? 'Upravit směnu' : '👷 Nová směna',
    obsah: (zavrit) => h('div', null,
      pole('Kdo', kdo.uzel), pole('Den', datum),
      h('div', { class: 'dva-sloupce' }, pole('Od', od), pole('Do', do_)),
      pole('Poznámka', poznamka), chyba,
      h('button', { class: 'tl plne velke', onclick: () => { chyba.textContent = kontrola(); if (!chyba.textContent) zavrit(true); } }, 'Uložit směnu')),
  });
  if (!ok) return;
  try {
    await ctx.data.ulozSmenu({
      ...(smena ? { id: smena.id } : {}), osoba_id: kdo.hodnoty()[0], den: datum.value, zacatek: od.value, konec: do_.value,
      poznamka: poznamka.value.trim() || null,
    });
    toast('Směna uložená');
    ctx.obnov();
  } catch (e) { ctx.chyba(e); }
}

/** Naplánovat servis z plánu na den a člověka (i z Servisu → K řešení). */
export async function naplanovatServis(ctx, { plan = null, mista = null, den = ctx.dnes } = {}) {
  return formularAkce(ctx, { servis: true, den, plan, mista });
}

async function formularAkce(ctx, { akce = null, den = ctx.dnes, servis = false, plan = null, mista = null } = {}) {
  const jeServis = servis || Boolean(akce?.plan_id);
  const plany = ctx.zaklad.plany.filter((p) => p.aktivni !== false);
  // Plány seřazené podle toho, co je na řadě (stejně jako K řešení).
  let stavy = [];
  if (jeServis) {
    try {
      const [posledni, odecty] = await Promise.all([ctx.data.posledni(), ctx.data.odecty({ od: pridejDny(ctx.dnes, -120) })]);
      stavy = stavyPlanu({ plany, posledni, odecty, dnes: ctx.dnes, bliziSeDni: Number(ctx.zaklad.nastaveni.blizi_se_dni ?? 7) });
    } catch { /* bez stavů se plány jen neseřadí */ }
  }
  const nejdriv = (p) => stavy.filter((s) => s.plan.id === p.id && s.zbyvaDni != null).reduce((m, s) => Math.min(m, s.zbyvaDni), Infinity);
  const serazene = [...plany].sort((a, b) => nejdriv(a) - nejdriv(b) || (a.poradi || 0) - (b.poradi || 0));
  const vybranyPlan = plan?.id || akce?.plan_id || '';
  const planVyber = jeServis ? h('select', { class: 'vstup', 'aria-label': 'Co za servis' },
    h('option', { value: '' }, '– vyber servis –'),
    serazene.map((p) => {
      const z = nejdriv(p);
      return h('option', { value: p.id, selected: p.id === vybranyPlan }, `${narocnost(p.narocnost).emoji} ${p.nazev}${z === Infinity ? '' : z < 0 ? ` (⚠️ ${formatZbyva(z)})` : ` (${formatZbyva(z)})`}`);
    })) : null;
  const mistaUzel = h('div');
  let mistaVyber = null;
  const vykresliMista = (predvyber) => {
    const p = plany.find((x) => x.id === planVyber?.value);
    if (!p) { nahrad(mistaUzel, h('p', { class: 'tlumene', style: { margin: 0 } }, 'Nejdřív vyber servis.')); mistaVyber = null; return; }
    // Předvybraná místa: ze zadání, jinak ta, kde je servis po termínu nebo do týdne.
    const naRade = stavy.filter((s) => s.plan.id === p.id && ['po_terminu', 'blizi_se'].includes(s.stav)).map((s) => s.misto_id);
    const vybrane = (predvyber || (naRade.length ? naRade : p.mista.length === 1 ? p.mista : [])).filter((m) => p.mista.includes(m));
    mistaVyber = vyber(p.mista.map((m) => [m, ctx.misto(m)]), { vybrane });
    nahrad(mistaUzel, mistaVyber.uzel);
  };
  if (planVyber) {
    vykresliMista(mista || akce?.mista || null);
    planVyber.addEventListener('change', () => vykresliMista(null));
  }
  const nazev = jeServis ? null : h('input', { class: 'vstup', value: akce?.nazev || '', placeholder: 'např. Dovoz chemie', 'aria-label': 'Co' });
  const datum = h('input', { class: 'vstup', type: 'date', value: akce?.den || den, 'aria-label': 'Den' });
  const od = h('input', { class: 'vstup', type: 'time', value: cas5(akce?.zacatek), 'aria-label': 'Od' });
  const do_ = h('input', { class: 'vstup', type: 'time', value: cas5(akce?.konec), 'aria-label': 'Do' });
  const kdo = vyber([['', 'Kdokoli'], ...lide(ctx).map((o) => [o.id, o.jmeno])], { vybrane: [akce?.osoba_id || ''], jednaJedina: true });
  // Náročnost servisu: upozornit, když má servis na starost někdo bez oprávnění na jeho barvu.
  const upozorneniKdo = h('span', { style: { color: 'var(--oranzova)', fontWeight: 600 } });
  const zkontrolujKdo = () => {
    const p = jeServis ? plany.find((x) => x.id === planVyber.value) : null;
    const o = lide(ctx).find((x) => x.id === kdo.hodnoty()[0]);
    const n = narocnost(p?.narocnost);
    upozorneniKdo.textContent = p && o && !smiNarocnost(o, n.id)
      ? `⚠️ ${o.jmeno} nemá oprávnění na ${n.jake} úkony (${n.popis}).` : '';
  };
  kdo.uzel.addEventListener('change', zkontrolujKdo);
  planVyber?.addEventListener('change', zkontrolujKdo);
  zkontrolujKdo();
  const popis = h('textarea', { class: 'vstup', value: akce?.popis || '', placeholder: 'Poznámka (nepovinné)', 'aria-label': 'Poznámka' });
  const chyba = h('div', { class: 'chyba-text' });
  const kontrola = () => {
    if (jeServis && !planVyber.value) return 'Vyber, jaký servis.';
    if (jeServis && !mistaVyber?.hodnoty().length) return 'Vyber, kde se to bude dělat.';
    if (!jeServis && !nazev.value.trim()) return 'Napiš, co se bude dít.';
    if (!datum.value) return 'Vyber den.';
    if (do_.value && !od.value) return 'Vyplň i začátek.';
    if (od.value && do_.value && !(do_.value > od.value)) return 'Konec musí být po začátku.';
    return '';
  };
  const ok = await panel({
    titulek: akce ? (jeServis ? 'Přesunout servis' : 'Upravit akci') : jeServis ? '🔧 Naplánovat servis' : '📌 Nová akce',
    podtitulek: jeServis ? 'Hotový bude, jakmile se zapíše do servisní knihy.' : null,
    obsah: (zavrit) => h('div', null,
      jeServis ? [pole('Co za servis', planVyber), pole('Kde', mistaUzel)] : pole('Co', nazev),
      pole('Kdy', datum),
      h('div', { class: 'dva-sloupce' }, pole('Od (nepovinné)', od), pole('Do (nepovinné)', do_)),
      pole('Kdo to má na starost', kdo.uzel, upozorneniKdo),
      pole('Poznámka', popis), chyba,
      h('button', { class: 'tl plne velke', onclick: () => { chyba.textContent = kontrola(); if (!chyba.textContent) zavrit(true); } },
        jeServis ? 'Naplánovat' : 'Uložit')),
  });
  if (!ok) return;
  const p = jeServis ? plany.find((x) => x.id === planVyber.value) : null;
  try {
    await ctx.data.ulozAkci({
      ...(akce ? { id: akce.id } : {}),
      den: datum.value, zacatek: od.value || null, konec: do_.value || null,
      nazev: p ? p.nazev : nazev.value.trim(), popis: popis.value.trim() || null,
      plan_id: p ? p.id : null, mista: p ? mistaVyber.hodnoty() : [], osoba_id: kdo.hodnoty()[0] || null,
    });
    toast(jeServis ? `Naplánováno na ${kdyDen(datum.value, ctx.dnes)} 📅` : 'Uloženo do kalendáře 📅');
    ctx.obnov();
  } catch (e) { ctx.chyba(e); }
}

// ---------- Rozplánovat servis do směn (jen správce, Michal 29. 11.) ----------
// Servis po termínu a do 14 dní dostane den, kdy má směnu někdo, kdo ho smí dělat. Termín se posune nejvýš o 2 dny.
const HORIZONT_ROZPLANOVANI = 14;
const pocetDni = (n) => `${n} ${n === 1 ? 'den' : n < 5 ? 'dny' : 'dní'}`;
function poznamkaNavrhu(n) {
  if (n.bezSmeny && narocnost(n.plan.narocnost).id !== 'cervena') return '⚠️ nikdo s oprávněním nemá v těch dnech směnu';
  if (n.posun > 0) return `o ${pocetDni(n.posun)} po termínu`;
  if (n.posun < 0) return `o ${pocetDni(-n.posun)} dřív`;
  return null;
}

export async function rozplanovatServis(ctx) {
  let vysledek;
  try {
    const [posledni, odecty, akce, smeny] = await Promise.all([
      ctx.data.posledni(), ctx.data.odecty({ od: pridejDny(ctx.dnes, -120) }),
      ctx.data.akce(pridejDny(ctx.dnes, -60), pridejDny(ctx.dnes, 180)),
      ctx.data.smeny(ctx.dnes, pridejDny(ctx.dnes, HORIZONT_ROZPLANOVANI + 2)),
    ]);
    const stavy = stavyPlanu({
      plany: ctx.zaklad.plany, posledni, odecty, dnes: ctx.dnes, bliziSeDni: Number(ctx.zaklad.nastaveni.blizi_se_dni ?? 7),
    });
    vysledek = rozplanujServis({
      stavy, smeny, osoby: ctx.zaklad.osoby, akce, posledni, dnes: ctx.dnes, horizont: HORIZONT_ROZPLANOVANI,
    });
  } catch (e) { ctx.chyba(e); return; }
  const { navrhy, cekaNaSmeny } = vysledek;
  const cekani = cekaNaSmeny.length
    ? `Dalších ${cekaNaSmeny.length} ${cekaNaSmeny.length === 1 ? 'servis čeká' : 'servisů čeká'}, až budou zadané směny na další dny.` : null;
  if (!navrhy.length) {
    toast(cekani || 'Není co plánovat – servis na příštích 14 dní už je naplánovaný.');
    return;
  }
  const zaskrtnuti = navrhy.map(() => h('input', { type: 'checkbox', checked: true, 'aria-label': 'Naplánovat' }));
  const ok = await panel({
    titulek: '🔧 Rozplánovat servis',
    podtitulek: 'Podle směn a toho, kdo co smí dělat. Termín se posune nejvýš o 2 dny.',
    obsah: (zavrit) => h('div', null,
      h('ul', { class: 'seznam rozplanovani' }, navrhy.map((n, i) => h('li', null, h('label', { class: 'radek' },
        zaskrtnuti[i],
        h('div', { class: 'hlavni' },
          h('div', { class: 'nazev' }, teckaNarocnosti(n.plan.narocnost), n.plan.nazev),
          h('div', { class: 'vedlejsi' }, [kdyDen(n.den, ctx.dnes), n.osoba_id ? ctx.jmeno(n.osoba_id) : 'kdokoli', ctx.mistaText(n.mista)].join(' · ')),
          poznamkaNavrhu(n) ? h('div', { class: 'vedlejsi', style: { color: 'var(--oranzova)', fontWeight: 600 } }, poznamkaNavrhu(n)) : null))))),
      cekani ? h('p', { class: 'tlumene', style: { fontSize: '.9rem' } }, cekani) : null,
      h('button', { class: 'tl plne velke', style: { width: '100%' }, onclick: () => zavrit(true) }, 'Naplánovat vybrané')),
  });
  if (!ok) return;
  const vybrane = navrhy.filter((_, i) => zaskrtnuti[i].checked);
  try {
    for (const n of vybrane) {
      await ctx.data.ulozAkci({
        den: n.den, zacatek: null, konec: null, nazev: n.plan.nazev, popis: null, plan_id: n.plan.id, mista: n.mista, osoba_id: n.osoba_id,
      });
    }
    toast(`Naplánováno: ${vybrane.length} 📅`);
    ctx.obnov();
  } catch (e) { ctx.chyba(e); }
}

async function kopirovatTyden(ctx, dny) {
  const odMinule = pridejDny(dny[0], -7);
  try {
    const [minule, ted] = await Promise.all([ctx.data.smeny(odMinule, pridejDny(dny[6], -7)), ctx.data.smeny(dny[0], dny[6])]);
    const nove = minule.filter((s) => !ted.some((t) => t.osoba_id === s.osoba_id && t.den === pridejDny(s.den, 7) && cas5(t.zacatek) === cas5(s.zacatek)));
    if (!nove.length) { toast(minule.length ? 'Směny z minulého týdne už tu jsou.' : 'Minulý týden žádné směny nemá.'); return; }
    if (!await potvrd('Zkopírovat směny?', `${nove.length} ${nove.length === 1 ? 'směna' : nove.length < 5 ? 'směny' : 'směn'} z týdne ${formatDatum(odMinule)} – ${formatDatum(pridejDny(odMinule, 6))} se přidá do týdne ${formatDatum(dny[0])} – ${formatDatum(dny[6])}.`, { ano: 'Zkopírovat' })) return;
    for (const s of nove) {
      await ctx.data.ulozSmenu({ osoba_id: s.osoba_id, den: pridejDny(s.den, 7), zacatek: cas5(s.zacatek), konec: cas5(s.konec), poznamka: s.poznamka || null });
    }
    toast(`Zkopírováno: ${nove.length}`);
    ctx.obnov();
  } catch (e) { ctx.chyba(e); }
}

// ---------- Úvod: kdo má dnes službu, moje další směna, co je dnes naplánované ----------
export function kartaKalendare(ctx) {
  const karta = h('a', { class: 'karta karta-odkaz kal-dnes', href: '#/kalendar', hidden: true });
  (async () => {
    const [smeny, akce, posledni] = await Promise.all([
      ctx.data.smeny(ctx.dnes, pridejDny(ctx.dnes, 14)), ctx.data.akce(ctx.dnes, ctx.dnes), ctx.data.posledni(),
    ]);
    const dnesni = smeny.filter((s) => s.den === ctx.dnes);
    const ted = Date.now();
    const konecSmeny = (s) => Date.parse(okamzikVPraze(s.den, cas5(s.konec)));
    const mojeDalsi = smeny.filter((s) => s.osoba_id === ctx.ja.id && konecSmeny(s) > ted && !(s.den === ctx.dnes))[0];
    const mamDnes = dnesni.some((s) => s.osoba_id === ctx.ja.id);
    const mojeNejdriv = (x) => (x.a.osoba_id === ctx.ja.id ? 0 : 1);
    const polozky = akce.map((a) => ({ a, hotovo: a.plan_id ? hotovyServis(a, posledni) : null }))
      .sort((x, y) => mojeNejdriv(x) - mojeNejdriv(y) || (cas5(x.a.zacatek) || '99').localeCompare(cas5(y.a.zacatek) || '99'));
    if (!dnesni.length && !polozky.length && !mojeDalsi) return;
    nahrad(karta,
      h('div', { class: 'radek' },
        h('h2', { style: { flex: 1 } }, '📅 Dnes ve službě'),
        h('span', { class: 'tl text' }, 'Kalendář ›')),
      dnesni.length ? h('div', { class: 'smeny' }, dnesni.map((s) => smenaChip(ctx, s, { tlacitko: false })))
        : h('p', { class: 'popis' }, 'Dnes nemá směnu nikdo.'),
      !mamDnes && mojeDalsi ? h('p', { class: 'kal-dalsi' }, 'Tvoje další směna: ',
        h('b', null, `${kdyDen(mojeDalsi.den, ctx.dnes)} ${formatRozsah(mojeDalsi.zacatek, mojeDalsi.konec)}`)) : null,
      polozky.length ? h('ul', { class: 'kal-dnes-polozky' }, polozky.slice(0, 4).map(({ a, hotovo }) => h('li', { class: hotovo ? 'hotovo' : '' },
        h('span', { class: 'kal-cas' }, a.zacatek ? formatRozsah(a.zacatek, a.konec) : ''),
        h('span', null, `${a.plan_id ? (hotovo ? '✓' : '🔧') : '📌'} ${a.nazev}${a.plan_id && a.mista?.length ? ` · ${ctx.mistaText(a.mista)}` : ''}`),
        a.osoba_id === ctx.ja.id && !hotovo ? h('span', { class: 'stitek modry' }, 'tobě')
          : a.osoba_id ? h('small', null, ctx.jmeno(a.osoba_id)) : null))) : null);
    karta.hidden = false;
  })().catch(() => {});
  return karta;
}
