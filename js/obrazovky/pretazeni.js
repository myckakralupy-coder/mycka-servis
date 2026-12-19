// Přetažení přes denní strop (Michal 19. 12. 2026: „potřebuji mít, aby se proplácelo pouze 8 hodin. A udělej tam, ať můžou
// zapsat důvod přetažení a já to buď odsouhlasím a čas se připíše do plusu, a nebo ne a čas se neproplatí“ a „Strop je 8:00,
// ať je to kdokoliv. Docházka se sčítá“). Kolik kdo přetáhl a co se proplatí, počítá databáze (db/058). Zaměstnanec tu napíše
// důvod a vidí, jak to dopadlo; správce dá Proplatit, nebo Neproplatit.
import { h, panel, toast } from '../ui.js';
import { DNY_OPRAVY_DOCHAZKY, PRETAZENI_PTAT_SE, STAVY_PRETAZENI, formatDatum, formatHodiny, formatKc, nazevDne, neproplacenoZ, pretazeniZapnuto, pridejDny } from '../logika.js';

/** „28 min“, „1 h 28 min“ */
export const delkaPretazeni = (m) => (Math.round(m) < 60 ? `${Math.round(m)} min` : formatHodiny(Math.round(m)));
const denText = (den) => `${nazevDne(den).slice(0, 2)} ${formatDatum(den)}`;
const stropText = (ctx) => { const m = Math.round(Number(ctx.zaklad.nastaveni.limit_hodin_den ?? 8) * 60); return m % 60 ? formatHodiny(m) : `${m / 60} hodin`; };

/** Přetažení, když pravidlo platí; jinak prázdné (starší databáze). Chyba sítě obrazovku nezastaví. */
export const nactiPretazeni = (ctx, rozsah = {}) => (ctx.nahled || !pretazeniZapnuto(ctx.zaklad?.nastaveni) ? Promise.resolve([]) : ctx.data.pretazeni(rozsah).catch(() => []));

export function stitekPretazeni(p) {
  const [text, barva] = STAVY_PRETAZENI[p.stav] || STAVY_PRETAZENI.ceka;
  return h('span', { class: `stitek ${barva}` }, p.stav === 'castecne' ? `✅ proplatí se ${delkaPretazeni(p.proplatit)}`
    : p.stav === 'ceka' && p.proplatit > 0 ? `⏳ ${delkaPretazeni(p.proplatit)} schváleno, zbytek čeká` : text);
}

/** Zaměstnanec napíše, proč přetáhl. Vrátí true, když se důvod zapsal. teprve = ještě je v práci. */
export async function napisDuvod(ctx, { den = ctx.dnes, minut = 0, duvod = '', teprve = false } = {}) {
  const text = h('textarea', { class: 'vstup', rows: 3, maxlength: 300, 'aria-label': 'Důvod přetažení', placeholder: 'Např. čekal/a jsem na servis kompresoru' });
  text.value = duvod || '';
  const chyba = h('div', { class: 'chyba-text', role: 'alert' });
  const v = await panel({
    titulek: minut ? `⏱️ Přetaženo o ${delkaPretazeni(minut)}` : '⏱️ Proč budeš déle?',
    podtitulek: `${den === ctx.dnes ? '' : `${denText(den)} `}Za den se proplácí ${stropText(ctx)} pro všechny dohromady. Čas navíc jen, když ho Michal schválí, tak napiš proč.`.replace(/^./, (z) => z.toUpperCase()),
    obsah: (zavrit) => h('div', null, h('div', { class: 'pole' }, text), chyba,
      h('div', { class: 'tlacitka' },
        h('button', { class: 'tl svetle velke', type: 'button', onclick: () => zavrit(null) }, teprve ? 'Rozumím' : 'Teď ne'),
        h('button', { class: 'tl velke', type: 'button', onclick: () => (text.value.trim() ? zavrit(text.value.trim()) : (chyba.textContent = 'Napiš, proč se přetáhlo.')) }, 'Poslat Michalovi'))),
  });
  if (!v) return false;
  try {
    const r = await ctx.data.pretazeniDuvod(den, v);
    toast(r?.vFronte ? 'Uloženo v telefonu, odešle se, až bude signál.' : 'Důvod má Michal');
    return true;
  } catch (e) { ctx.chyba(e); return false; }
}

/** Po odchodu: když člověk přetáhl aspoň o pár minut a důvod ještě nenapsal, appka se zeptá. */
export async function zeptejSePoOdchodu(ctx) {
  const p = (await nactiPretazeni(ctx)).find((x) => x.osoba_id === ctx.ja.id && x.den === ctx.dnes);
  if (!p || p.stav !== 'ceka' || p.duvod || p.minut < PRETAZENI_PTAT_SE) return false;
  return napisDuvod(ctx, { minut: p.minut });
}

// ---------- Zaměstnanec: moje přetažení ----------
/** Karta v Docházce: přetažení za poslední měsíc, u nevyřízených z posledních 7 dní důvod. Bez přetažení nic. */
export function kartaMehoPretazeni(ctx, rady, poZmene) {
  const moje = rady.filter((p) => p.osoba_id === ctx.ja.id && p.minut > 0 && p.den >= pridejDny(ctx.dnes, -31));
  if (!moje.length) return null;
  return h('section', { class: 'karta' },
    h('h2', null, '⏱️ Přetažení'),
    h('p', { class: 'popis' }, `Za den se proplácí ${stropText(ctx)} pro všechny dohromady. Čas navíc jen, když ho Michal schválí.`),
    h('ul', { class: 'seznam' }, moje.map((p) => radekMeho(ctx, p, poZmene))));
}
function radekMeho(ctx, p, poZmene) {
  const jdePsat = p.stav === 'ceka' && !p.vyplaceno && p.den >= pridejDny(ctx.dnes, -DNY_OPRAVY_DOCHAZKY);
  return h('li', { class: 'pretazeni' },
    h('div', { class: 'radek' },
      h('div', { class: 'hlavni' }, h('div', { class: 'nazev' }, `${p.den === ctx.dnes ? 'Dnes' : denText(p.den)} · +${delkaPretazeni(p.minut)}`),
        p.duvod ? h('div', { class: 'vedlejsi' }, `„${p.duvod}“`) : null),
      p.stav === 'ceka' && !p.duvod && !p.proplatit ? h('span', { class: 'stitek oranzovy' }, jdePsat ? 'chybí důvod' : 'neproplatí se') : stitekPretazeni(p)),
    jdePsat ? h('button', { type: 'button', class: `tl ${p.duvod ? 'svetle' : ''} male`, onclick: async () => { if (await napisDuvod(ctx, p)) poZmene(); } }, p.duvod ? 'Upravit důvod' : '✍️ Napsat důvod') : null);
}

// ---------- Správce: schválit, nebo ne ----------
async function rozhodni(ctx, p, proplatit, poZmene) {
  try {
    await ctx.data.rozhodniPretazeni(p.osoba_id, p.den, proplatit);
    toast(proplatit == null ? 'Vráceno mezi nevyřízené' : proplatit ? `✓ ${ctx.jmeno(p.osoba_id)}: ${delkaPretazeni(p.minut)} se proplatí` : `${ctx.jmeno(p.osoba_id)}: ${delkaPretazeni(neproplacenoZ(p) || p.minut)} se neproplatí`);
    poZmene();
  } catch (e) {
    if (e?.name === 'ChybaSite') toast('Není signál, rozhodnutí se neuložilo. Zkus to znovu.', 'chyba');
    else ctx.chyba(e);
  }
}
const castkaZa = (sazba, minut) => (sazba == null ? null : formatKc(Math.round((minut / 60) * Number(sazba))));

/** Řádek ke schválení: kdo, kdy, o kolik, důvod a dvě tlačítka. */
function radekKeSchvaleni(ctx, p, poZmene, sazba = null) {
  const ceka = neproplacenoZ(p);
  return h('li', { class: 'pretazeni' },
    h('div', { class: 'hlavni' },
      h('div', { class: 'nazev' }, `${ctx.jmeno(p.osoba_id)} · +${delkaPretazeni(ceka)}`),
      h('div', { class: 'vedlejsi' }, [p.den === ctx.dnes ? 'dnes' : denText(p.den), castkaZa(sazba, ceka), p.proplatit > 0 ? `${delkaPretazeni(p.proplatit)} už je schváleno` : null].filter(Boolean).join(' · ')),
      h('div', { class: p.duvod ? 'pretazeni-duvod' : 'vedlejsi' }, p.duvod ? `„${p.duvod}“` : 'Důvod zatím nenapsal/a.')),
    h('div', { class: 'tlacitka' },
      h('button', { type: 'button', class: 'tl svetle', onclick: () => rozhodni(ctx, p, false, poZmene) }, 'Neproplatit'),
      h('button', { type: 'button', class: 'tl zelene', onclick: () => rozhodni(ctx, p, true, poZmene) }, '✓ Proplatit')));
}

/** Úvod: správce vidí přetažení s důvodem, zaměstnanec co má dopsat nebo jak to za poslední dva dny dopadlo. Jinak nic. */
export function kartaPretazeniUvod(ctx, rady, poZmene) {
  if (ctx.spravce) {
    const kRozhodnuti = rady.filter((p) => p.stav === 'ceka' && p.duvod && !p.vyplaceno);
    return kRozhodnuti.length ? h('section', { class: 'karta pretazeni-karta' },
      h('h2', null, '⏱️ Přetažení ke schválení', h('span', { class: 'pocet' }, String(kRozhodnuti.length))),
      h('ul', { class: 'seznam' }, kRozhodnuti.map((p) => radekKeSchvaleni(ctx, p, poZmene)))) : null;
  }
  const dopsat = rady.filter((p) => p.stav === 'ceka' && !p.duvod && !p.vyplaceno && p.minut >= PRETAZENI_PTAT_SE && p.den >= pridejDny(ctx.dnes, -DNY_OPRAVY_DOCHAZKY));
  const nove = rady.filter((p) => p.rozhodnuto && p.minut > 0 && p.stav !== 'ceka' && Date.now() - Date.parse(p.rozhodnuto) < 48 * 3600e3);
  return dopsat.length || nove.length ? h('section', { class: 'karta pretazeni-karta' },
    h('h2', null, '⏱️ Přetažení'),
    h('ul', { class: 'seznam' }, [...dopsat, ...nove].map((p) => radekMeho(ctx, p, poZmene)))) : null;
}

/** Docházka → Všichni: co čeká (i bez důvodu) a co už je vyřízené; rozhodnutí jde změnit. */
export function kartaPretazeniVsech(ctx, rady, { sazby = [], poZmene }) {
  const sazba = (id) => sazby.find((s) => s.osoba_id === id)?.sazba_kc_h ?? null;
  const ceka = rady.filter((p) => p.stav === 'ceka' && !p.vyplaceno);
  const hotove = rady.filter((p) => p.minut > 0 && !ceka.includes(p));
  return h('section', { class: 'karta pretazeni-karta' },
    h('h2', null, `⏱️ Přetažení přes ${stropText(ctx)}`, ceka.length ? h('span', { class: 'pocet' }, String(ceka.length)) : null),
    h('p', { class: 'popis' }, `Za den se proplácí ${stropText(ctx)} pro všechny dohromady. Čas navíc se přičte do výplaty, jen když dáš Proplatit.`),
    ceka.length ? h('ul', { class: 'seznam' }, ceka.map((p) => radekKeSchvaleni(ctx, p, poZmene, sazba(p.osoba_id)))) : h('p', { class: 'tlumene' }, 'Nic nečeká na schválení.'),
    hotove.length ? h('details', { class: 'pretazeni-hotove' }, h('summary', null, `Vyřízené (${hotove.length})`),
      h('ul', { class: 'seznam' }, hotove.map((p) => h('li', null, h('button', { type: 'button', class: 'radek radek-tl', onclick: () => zmenRozhodnuti(ctx, p, poZmene) },
        h('div', { class: 'hlavni' }, h('div', { class: 'nazev' }, `${ctx.jmeno(p.osoba_id)} · +${delkaPretazeni(p.minut)}`),
          h('div', { class: 'vedlejsi' }, [denText(p.den), p.duvod ? `„${p.duvod}“` : null].filter(Boolean).join(' · '))),
        stitekPretazeni(p)))))) : null);
}

/** Správce: detail jednoho přetažení, rozhodnout nebo rozhodnutí změnit. */
export async function zmenRozhodnuti(ctx, p, poZmene) {
  const volba = await panel({
    titulek: `⏱️ ${ctx.jmeno(p.osoba_id)} · +${delkaPretazeni(p.minut)}`,
    podtitulek: `${denText(p.den)}${p.duvod ? ` · „${p.duvod}“` : ' · bez důvodu'}`,
    obsah: (zavrit) => h('div', null, h('p', null, stitekPretazeni(p)),
      p.vyplaceno ? h('p', { class: 'napoveda' }, 'Období už je vyplacené. Nejdřív u něj zruš Vyplaceno.') : h('div', { class: 'tlacitka' },
        p.stav === 'neschvaleno' ? null : h('button', { type: 'button', class: 'tl svetle velke', onclick: () => zavrit({ v: false }) }, 'Neproplatit'),
        p.stav === 'schvaleno' ? null : h('button', { type: 'button', class: 'tl zelene velke', onclick: () => zavrit({ v: true }) }, '✓ Proplatit'),
        p.stav === 'ceka' ? null : h('button', { type: 'button', class: 'tl text', onclick: () => zavrit({ v: null }) }, 'Rozhodnu později'))),
  });
  if (volba) await rozhodni(ctx, p, volba.v, poZmene);
}
