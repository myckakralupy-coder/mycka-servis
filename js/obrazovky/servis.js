// Servis: co je k řešení, závady a úkoly, servisní kniha, plány. Zápis úkonu a nahlášení závady.
import { h, ikona, panel, toast, vyber, fotky, prazdne, potvrd } from '../ui.js';
import {
  kReseni, bezDiakritiky, formatDatum, formatPred, rozdilDni, pridejDny, formatKc, BOXY, terminMth, radyOdectu, chybejiciOdecty,
  posledniDenOdectu, odDne, formatCas, hotovyServis, formatRozsah, NAROCNOSTI, narocnost, hlidaniNarocnosti, dnesISO,
  LIMIT_KNIHY, zaznamProMisto, zbyvaMthText, textOdkladu, formatZbyva, denVPraze,
} from '../logika.js';
import {
  hlavicka, obrazovka, stitekStavu, pruhUkazky, dnyOdectu, teckaNarocnosti, stitekNarocnosti, odkazNavodu,
} from './spolecne.js';
import { nactiStavy } from './dnes.js';
import { oznacHlaseniVidene } from './hlaseni.js';
import { naplanovatServis, kdyDen, rozplanovatServis } from './kalendar.js';
import { kartaZarizeni, tlacitkaZavady, vypnout, zapnout, mimoProvoz, zarizeniZavady, oknoOdstavky } from './odstavky.js';
import { obrazovkaPanelu } from './panel.js';

const ZALOZKY = [['reseni', 'K řešení'], ['zavady', 'Závady'], ['kniha', 'Kniha']];
// Panel myčky (db/029): robot panelu – snímek obrazovky a motohodiny; jen správce
const ZALOZKA_PANELU = ['panel', '📟 Panel'];

export async function obrazovkaServis(ctx, zalozka = 'reseni') {
  const zalozky = ctx.spravce ? [...ZALOZKY, ZALOZKA_PANELU] : ZALOZKY;
  // Plány jsou od 29. 11. součástí K řešení (jedna tabulka); stará adresa vede tam.
  if (!zalozky.some(([z]) => z === zalozka)) zalozka = 'reseni';
  const obsah = zalozka === 'panel' ? obrazovkaPanelu(ctx) : await { reseni: kResenu, zavady, kniha }[zalozka](ctx);
  return h('div', null,
    hlavicka(ctx, 'Servis'),
    obrazovka(
      pruhUkazky(ctx),
      // Tlačítka těsně nad záložkami (Michal 13. 12.: „zapsat závadu a zapsat úkon dej těsně nad K řešení“).
      // Nahlížející jen čte, brigádník smí jen nahlásit závadu.
      ctx.nahled ? null : h('div', { class: 'tlacitka', style: { marginBottom: '8px' } },
        ctx.brigada ? null : h('a', { class: 'tl velke', href: '#/servis/zapsat' }, ikona('plus', 20), 'Zapsat úkon'),
        h('a', { class: 'tl svetle velke', href: '#/servis/zavada' }, '⚠️ Závada')),
      h('nav', { class: 'zalozky' }, zalozky.map(([z, text]) =>
        h('a', { href: `#/servis/${z}`, class: z === zalozka ? 'aktivni' : '' }, text))),
      obsah));
}

// ---------- K řešení: všechny opakované servisy v jedné tabulce ----------
// Olej a ostatní servisy na motohodiny jsou ve stejné tabulce jako servisy na dny.
// Nahoře je to, co je na řadě; plány v pořádku a podle potřeby jsou sbalené do jednoho řádku.
const PORADI_STAVU = { po_terminu: 0, blizi_se: 1, nezname: 2, ok: 3, potreba: 4 };
const SKUPINY_PLANU = [['po_terminu', 'Po termínu'], ['blizi_se', 'Blíží se'], ['nezname', 'Bez záznamu'],
  ['ok', 'V pořádku'], ['potreba', 'Podle potřeby']];
const NA_RADE = ['po_terminu', 'blizi_se'];
const popisIntervalu = (p) => (p.typ === 'mth' ? `každých ${p.interval_hodnota} mth${p.soucet_boxu ? ' (součet boxů)' : ''}`
  : p.typ === 'dny' ? `každých ${p.interval_hodnota} dní` : 'podle potřeby');
const cislo = (n) => new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 0 }).format(Number(n));

async function kResenu(ctx) {
  const { stavy, odecty, posledni } = await nactiStavy(ctx);
  // Naplánovaný servis z kalendáře (ještě nezapsaný) – u plánu je vidět, na kdy a komu.
  const akce = await ctx.data.akce(pridejDny(ctx.dnes, -60), pridejDny(ctx.dnes, 180)).catch(() => []);
  const naplanovane = akce.filter((a) => a.plan_id && !hotovyServis(a, posledni)).sort((a, b) => (a.den < b.den ? -1 : 1));
  const podlePlanu = new Map();
  for (const s of stavy) {
    if (!podlePlanu.has(s.plan.id)) podlePlanu.set(s.plan.id, []);
    podlePlanu.get(s.plan.id).push(s);
  }
  for (const seznam of podlePlanu.values()) {
    seznam.sort((a, b) => (PORADI_STAVU[a.stav] ?? 3) - (PORADI_STAVU[b.stav] ?? 3) || (a.zbyvaDni ?? 99999) - (b.zbyvaDni ?? 99999));
  }
  // Plán se řadí podle svého nejnaléhavějšího místa.
  const nejhorsi = (p) => {
    const s = (podlePlanu.get(p.id) || [])[0];
    return s ? { stav: s.stav, r: PORADI_STAVU[s.stav] ?? 3, d: s.zbyvaDni ?? 99999 } : { stav: p.typ === 'potreba' ? 'potreba' : 'ok', r: 9, d: 99999 };
  };
  const zapnute = ctx.zaklad.plany.filter((p) => p.aktivni !== false).map((p) => ({ p, n: nejhorsi(p) }))
    .sort((a, b) => a.n.r - b.n.r || a.n.d - b.n.d || (a.p.poradi || 0) - (b.p.poradi || 0));
  const vypnute = ctx.zaklad.plany.filter((p) => p.aktivni === false);
  const nicNaRade = !zapnute.some((x) => NA_RADE.includes(x.n.stav));
  return h('div', null,
    ctx.brigada ? null : kartaMotohodin(ctx, odecty),
    h('p', { class: 'tlumene', style: { margin: '0 4px 8px', fontSize: '.9rem' } },
      'Všechny opakované servisy v jedné tabulce, i olej a další na motohodiny. Nahoře je to, co je na řadě.'),
    ctx.spravce ? h('button', { class: 'tl svetle plne', type: 'button', style: { marginBottom: '12px' }, onclick: () => rozplanovatServis(ctx) },
      '🔧 Rozplánovat servis do směn') : null,
    nicNaRade ? h('section', { class: 'karta' }, prazdne('👍', 'Nic není po termínu ani na tento týden.')) : null,
    SKUPINY_PLANU.map(([stav, nazev]) => {
      const vSkupine = zapnute.filter((x) => x.n.stav === stav);
      const otevrena = [...NA_RADE, 'nezname'].includes(stav);
      return vSkupine.length
        ? [h('h2', { class: 'sekce-titulek' }, nazev), vSkupine.map(({ p }) => kartaPlanu(ctx, p, podlePlanu.get(p.id) || [], otevrena,
          naplanovane.filter((a) => a.plan_id === p.id)))] : null;
    }),
    ctx.spravce && vypnute.length ? [h('h2', { class: 'sekce-titulek' }, 'Vypnuté'), vypnute.map((p) => kartaPlanu(ctx, p, [], false))] : null,
    ctx.spravce ? h('button', { class: 'tl svetle', style: { width: '100%', marginTop: '6px' }, onclick: () => upravPlan(ctx, null) },
      '+ Nový plán') : null);
}

/** Motohodiny: poslední odečet všech boxů a tlačítko na nový – zapsat jde kdykoli, nejen v den odečtu. */
function kartaMotohodin(ctx, odecty) {
  const rady = radyOdectu(odecty);
  const posledni = BOXY.map((b) => ({ b, o: (rady.get(b) || []).at(-1) })).filter((x) => x.o);
  const datum = posledni.map((x) => x.o.datum).sort().at(-1);
  const robot = posledni.some((x) => x.o.datum === datum && x.o.robot);
  const denOdectu = posledniDenOdectu(ctx.dnes, dnyOdectu(ctx));
  const chybi = chybejiciOdecty(rady, ctx.dnes, dnyOdectu(ctx)).length > 0;
  return h('a', { class: 'karta karta-odkaz', href: '#/motohodiny' },
    h('div', { class: 'radek' },
      h('div', { class: 'hlavni' },
        h('h2', null, '⏱️ Motohodiny'),
        h('p', { class: 'popis' }, datum ? `naposledy ${formatDatum(datum)}${robot ? ' · 🤖 z panelu (robot čte každý večer)' : ''}` : 'zatím žádný odečet',
          chybi ? h('span', { style: { color: 'var(--oranzova)', fontWeight: 600 } },
            denOdectu === ctx.dnes ? ' · dnes je den odečtu' : ` · ${odDne(denOdectu)} ještě chybí`) : null)),
      h('span', { class: 'tl svetle' }, 'Zapsat')),
    posledni.length ? h('div', { class: 'stitky', style: { marginTop: '8px' } },
      posledni.map((x) => h('span', { class: 'stitek' }, `${ctx.misto(x.b)}: ${cislo(x.o.mth)}`))) : null);
}

/** Úkon nad oprávnění: upozornění pro zaměstnance (správce smí vše). */
function pruhOpravneni(hlidani, narocnostUkonu) {
  if (!hlidani) return null;
  const barva = narocnost(narocnostUkonu).jaky;
  return hlidani === 'blokovat'
    ? h('div', { class: 'pruh chyba' }, '🔒', h('div', null, h('b', null, `Tenhle úkon je ${barva}.`),
      ' Na ten ještě nemáš oprávnění – udělá ho správce nebo zaškolený kolega.'))
    : h('div', { class: 'pruh varovani' }, '⚠️', h('div', null, h('b', null, `Tenhle úkon je ${barva} a nemáš na něj zaškolení.`),
      ' Když ho přesto uděláš, zápis se uloží a správce uvidí, že ho dělal někdo bez zaškolení.'));
}

function kartaPlanu(ctx, p, stavy, otevrena, naplanovane = []) {
  const nejnalehavejsi = stavy[0];
  const naRade = stavy.filter((s) => NA_RADE.includes(s.stav));
  const hlidani = hlidaniNarocnosti(ctx.ja, p.narocnost, ctx.zaklad.nastaveni);
  const zapsat = `#/servis/zapsat?plan=${p.id}&mista=${(naRade.length ? naRade : stavy).map((s) => s.misto_id).join(',')}`;
  return h('details', { class: `karta sekce-rutiny plan${p.aktivni === false ? ' vypnuty' : ''}`, open: otevrena },
    h('summary', null,
      h('div', { class: 'plan-nazev' },
        h('div', null, teckaNarocnosti(p.narocnost), p.nazev),
        h('div', { class: 'tlumene', style: { fontWeight: 500, fontSize: '.88rem' } },
          p.aktivni === false ? 'vypnutý' : `${popisIntervalu(p)} · ${stavy.length} ${stavy.length === 1 ? 'místo' : stavy.length < 5 ? 'místa' : 'míst'}`),
        naplanovane.length ? h('div', { class: 'naplanovano-radek' }, `📅 naplánováno ${kdyDen(naplanovane[0].den, ctx.dnes)}`
          + `${naplanovane[0].osoba_id ? ` · ${ctx.jmeno(naplanovane[0].osoba_id)}` : ''}`) : null,
        // Michal 3. 12.: v tabulce K řešení i kolik zbývá motohodin (u nejnaléhavějšího místa) a o kolik je úkon odložený
        souhrnMth(ctx, stavy), souhrnOdkladu(ctx, stavy)),
      nejnalehavejsi ? h('span', { class: 'pocet' }, stitekStavu(nejnalehavejsi)) : null),
    h('div', { class: 'sekce-obsah' },
      h('div', { class: 'narocnost-radek' }, stitekNarocnosti(p.narocnost), odkazNavodu(p)),
      p.postup ? h('p', { class: 'popis', style: { marginBottom: '6px' } }, p.postup) : null,
      pruhOpravneni(hlidani, p.narocnost),
      naplanovane.map((a) => h('a', { class: 'naplanovano', href: `#/kalendar?tyden=${a.den}` },
        h('span', { 'aria-hidden': 'true' }, '📅'),
        h('span', null, h('b', null, `Naplánováno ${kdyDen(a.den, ctx.dnes)}${a.zacatek ? ` ${formatRozsah(a.zacatek, a.konec)}` : ''}`),
          ` · ${ctx.mistaText(a.mista)}${a.osoba_id ? ` · ${ctx.jmeno(a.osoba_id)}` : ''}`))),
      kartaMist(ctx, stavy),
      ctx.nahled || ctx.brigada ? null : h('div', { class: 'tlacitka', style: { marginTop: '10px' } },
        p.aktivni === false || hlidani === 'blokovat' ? null : naRade.length
          ? h('a', { class: 'tl zelene', href: zapsat }, '✓ Hotovo – zapsat')
          : h('a', { class: 'tl svetle', href: zapsat }, 'Zapsat úkon'),
        p.aktivni === false ? null : h('button', {
          class: 'tl svetle', type: 'button',
          onclick: () => naplanovatServis(ctx, { plan: p, mista: (naRade.length ? naRade : []).map((s) => s.misto_id), den: ctx.dnes }),
        }, '📅 Naplánovat'),
        ctx.spravce && p.aktivni !== false && p.typ !== 'potreba' && stavy.some((s) => s.posledni)
          ? h('button', { class: 'tl svetle', type: 'button', onclick: () => odlozitUkon(ctx, p, stavy) }, '⏸️ Odložit') : null,
        ctx.spravce && p.typ !== 'potreba' ? h('button', { class: 'tl svetle', type: 'button', onclick: () => zmenitInterval(ctx, p) }, '✎ Interval') : null,
        ctx.spravce ? h('button', { class: 'tl svetle', onclick: () => upravPlan(ctx, p) }, 'Upravit plán') : null)));
}

/** Souhrn plánu na motohodiny: kolik zbývá u nejnaléhavějšího místa (u více míst i které). */
function souhrnMth(ctx, stavy) {
  const s = stavy.filter((x) => x.plan.typ === 'mth' && x.zbyvaMth != null).sort((a, b) => a.zbyvaMth - b.zbyvaMth)[0];
  if (!s) return null;
  return h('div', { class: `zbyva-mth${s.zbyvaMth < 0 ? ' po-terminu' : ''}` },
    `⏱️ ${stavy.length > 1 ? `${ctx.misto(s.misto_id)}: ` : ''}${zbyvaMthText(s)}${s.plan.soucet_boxu ? ' (součet boxů)' : ''}`);
}

/** Odklad v souhrnu plánu: „⏸️ odloženo o 14 dní“, u různých míst po místech. */
function souhrnOdkladu(ctx, stavy) {
  const odlozene = stavy.filter((s) => s.odlozeno);
  if (!odlozene.length) return null;
  const vsudeStejne = odlozene.length === stavy.length && new Set(odlozene.map((s) => textOdkladu(s))).size === 1;
  const text = vsudeStejne ? textOdkladu(odlozene[0])
    : `odloženo: ${odlozene.map((s) => `${ctx.misto(s.misto_id)} ${textOdkladu(s).replace('odloženo ', '')}`).join(', ')}`;
  return h('div', { class: 'odlozeno-radek' }, `⏸️ ${text}`);
}

/** Kdo, kdy, o kolik a proč odložil (řádky pod místem). */
function detailOdkladu(ctx, s) {
  if (!s.odlozeno) return null;
  const jednotka = (o) => (o.o_mth ? `${cislo(o.o_mth)} mth` : `${o.o_dni} ${o.o_dni === 1 ? 'den' : o.o_dni < 5 ? 'dny' : 'dní'}`);
  return h('div', { class: 'odklad-detail' }, `⏸️ ${textOdkladu(s)}`,
    (s.odlozeno.seznam || []).map((o) => h('div', { class: 'odklad-polozka' },
      `+${jednotka(o)} · ${ctx.jmeno(o.kdo)} ${o.kdy ? formatDatum(dnesISO(new Date(o.kdy))) : ''}${o.duvod ? ` · „${o.duvod}“` : ''}`)));
}

/**
 * Odložit úkon (Michal 3. 12.): na vybraných místech o X dní, u plánů na motohodiny o X motohodin. Platí do dalšího zápisu
 * úkonu; víc odkladů se sčítá. Tady jde odklad i zrušit. Jen správce (databáze to hlídá taky).
 */
async function odlozitUkon(ctx, p, stavy) {
  const naMth = p.typ === 'mth';
  const jednotka = (n) => (naMth ? 'mth' : n === 1 ? 'den' : n >= 2 && n <= 4 ? 'dny' : 'dní');
  const sZapisem = stavy.filter((s) => s.posledni);
  const naRade = sZapisem.filter((s) => NA_RADE.includes(s.stav));
  // předvybraná místa na řadě, jinak to nejnaléhavější (stavy jsou seřazené od nejnaléhavějšího)
  const mista = vyber(sZapisem.map((s) => [s.misto_id, ctx.misto(s.misto_id)]),
    { vybrane: (naRade.length ? naRade : sZapisem.slice(0, 1)).map((s) => s.misto_id) });
  const rychle = naMth ? [50, 100, 200] : [7, 14, 30];
  const kolik = h('input', { class: 'vstup velky', type: 'number', inputmode: 'numeric', min: '1', value: String(rychle[0]), 'aria-label': `O kolik ${naMth ? 'motohodin' : 'dní'}` });
  const volby = vyber(rychle.map((n) => [String(n), `${n} ${jednotka(n)}`]), { vybrane: [String(rychle[0])], jednaJedina: true });
  volby.uzel.addEventListener('change', () => { kolik.value = volby.hodnoty()[0]; nahled(); });
  const duvod = h('input', { class: 'vstup', type: 'text', maxlength: 300, placeholder: 'Proč (nepovinné), např. filtr je ještě čistý' });
  const nahledText = h('p', { class: 'napoveda' });
  const chyba = h('div', { class: 'chyba-text' });
  function nahled() {
    const n = Math.round(Number(kolik.value));
    const vybrana = new Set(mista.hodnoty());
    nahledText.textContent = n >= 1 && vybrana.size ? `Nový termín: ${sZapisem.filter((s) => vybrana.has(s.misto_id)).map((s) => {
      if (naMth) return `${ctx.misto(s.misto_id)} ${s.zbyvaMth != null ? (s.zbyvaMth + n >= 0 ? `zbývá ${cislo(s.zbyvaMth + n)} mth` : `${cislo(-(s.zbyvaMth + n))} mth po termínu`) : `+${n} mth`}`;
      return `${ctx.misto(s.misto_id)} ${s.zbyvaDni != null ? formatZbyva(s.zbyvaDni + n) : `+${n} ${jednotka(n)}`}`;
    }).join(', ')}.` : '';
  }
  kolik.addEventListener('input', nahled);
  mista.uzel.addEventListener('change', nahled);
  nahled();
  const aktivni = sZapisem.filter((s) => s.odlozeno);
  const vysledek = await panel({
    titulek: `⏸️ Odložit: ${p.nazev}`,
    podtitulek: `Termín se posune o zadaný počet ${naMth ? 'motohodin' : 'dní'}. Platí do dalšího zápisu úkonu, pak se počítá zase od něj.`,
    obsah: (zavrit) => h('div', null,
      aktivni.length ? h('div', { class: 'pruh info odklad-aktivni' }, '⏸️', h('div', null,
        h('b', null, 'Už odloženo:'), aktivni.map((s) => h('div', null, `${ctx.misto(s.misto_id)} – `, detailOdkladu(ctx, s))),
        h('button', { class: 'tl svetle', type: 'button', style: { marginTop: '8px' }, onclick: () => zavrit({ zrusit: true }) }, 'Zrušit odklad'))) : null,
      sZapisem.length > 1 ? h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Kde'), mista.uzel) : null,
      h('div', { class: 'pole' }, h('div', { class: 'label' }, `O kolik ${naMth ? 'motohodin' : 'dní'}`), volby.uzel,
        h('div', { class: 'radek-vstup', style: { marginTop: '10px' } }, kolik, h('span', { class: 'jednotka' }, naMth ? 'mth' : 'dní')), nahledText),
      h('div', { class: 'pole' }, duvod),
      chyba,
      h('button', { class: 'tl plne velke', type: 'button', style: { width: '100%' }, onclick: () => {
        const n = Math.round(Number(kolik.value));
        if (!mista.hodnoty().length) { chyba.textContent = 'Vyber, kde úkon odložit.'; return; }
        if (!(n >= 1) || n > (naMth ? 100000 : 3650)) { chyba.textContent = `Zadej, o kolik ${naMth ? 'motohodin' : 'dní'} (aspoň 1).`; return; }
        zavrit({ n, mista: mista.hodnoty(), duvod: duvod.value.trim() || null });
      } }, 'Odložit')),
  });
  if (!vysledek) return;
  try {
    if (vysledek.zrusit) {
      if (!await potvrd('Zrušit odklad?', `Termíny se zase budou počítat od posledního zápisu úkonu (${p.nazev}).`, { ano: 'Zrušit odklad' })) return;
      await ctx.data.zrusitOdklad(aktivni.flatMap((s) => (s.odlozeno.seznam || []).map((o) => o.id)).filter(Boolean));
      toast('Odklad zrušen');
    } else {
      const r = await ctx.data.odlozitUkon({ plan_id: p.id, mista: vysledek.mista, o_dni: naMth ? null : vysledek.n, o_mth: naMth ? vysledek.n : null,
        duvod: vysledek.duvod });
      toast(r?.vFronte ? 'Uloženo v telefonu, odešle se, až bude signál.' : `Odloženo o ${naMth ? cislo(vysledek.n) : vysledek.n} ${jednotka(vysledek.n)}`);
    }
    ctx.obnov();
  } catch (e) { ctx.chyba(e); }
}

/** Rychlá změna intervalu plánu (jinak celé „Upravit plán“). Termíny se přepočítají z posledního záznamu. */
async function zmenitInterval(ctx, p) {
  const naMth = p.typ === 'mth';
  const pole = h('input', { class: 'vstup velky', type: 'number', inputmode: 'numeric', min: '1', value: String(p.interval_hodnota ?? ''),
    'aria-label': 'Nový interval' });
  const chyba = h('div', { class: 'chyba-text' });
  const hodnota = await panel({
    titulek: `✎ Interval: ${p.nazev}`,
    podtitulek: `Teď ${popisIntervalu(p)}. Termíny se po uložení přepočítají z posledního záznamu.`,
    obsah: (zavrit) => h('div', null,
      h('div', { class: 'pole' }, h('div', { class: 'radek-vstup' }, h('span', { class: 'jednotka' }, 'každých'), pole,
        h('span', { class: 'jednotka' }, naMth ? `mth${p.soucet_boxu ? ' (součet boxů)' : ''}` : 'dní'))),
      chyba,
      h('button', { class: 'tl plne velke', type: 'button', style: { width: '100%' }, onclick: () => {
        const n = Math.round(Number(pole.value));
        if (!(n >= 1)) { chyba.textContent = 'Zadej číslo větší než 0.'; return; }
        zavrit(n);
      } }, 'Uložit')),
  });
  if (!hodnota || hodnota === Number(p.interval_hodnota)) return;
  const ulozeny = { ...p, interval_hodnota: hodnota };
  try {
    await ctx.data.ulozPlan(ulozeny);
    ctx.zaklad.plany = ctx.zaklad.plany.map((x) => (x.id === p.id ? ulozeny : x));
    toast(`Interval: každých ${cislo(hodnota)} ${naMth ? 'mth' : 'dní'}`);
    ctx.obnov();
  } catch (e) { ctx.chyba(e); }
}

function kartaMist(ctx, stavy) {
  return stavy.length ? h('ul', { class: 'seznam' }, stavy.map((s) => h('li', null, h('div', { class: 'radek' },
    h('div', { class: 'hlavni' },
      h('div', { class: 'nazev' }, ctx.misto(s.misto_id)),
      h('div', { class: 'vedlejsi' }, s.posledni
        ? [`naposledy ${formatDatum(s.posledni.datum, true)}${s.plan.typ === 'mth' && !s.plan.soucet_boxu && s.posledni.mth != null
          ? ` při ${cislo(s.posledni.mth)} mth` : ''}`, terminMth(s)].filter(Boolean).join(' · ')
        : 'zatím bez záznamu'),
      detailOdkladu(ctx, s)),
    s.stav === 'nezname' && ctx.spravce
      ? h('button', { class: 'tl svetle', onclick: () => vychoziStav(ctx, s) }, 'Zadat')
      : h('div', { class: 'stitky-stavu' }, stitekStavu(s),
        s.plan.typ === 'mth' && s.zbyvaMth != null ? h('span', { class: `stitek ${s.zbyvaMth < 0 ? 'cerveny' : 'modry'}` }, zbyvaMthText(s)) : null))))) : null;
}

// ---------- Závady a úkoly ----------
async function zavady(ctx) {
  const [ukoly, odstavky] = await Promise.all([ctx.data.ukoly(), ctx.data.odstavky().catch(() => [])]);
  // Klepnutí na oznámení v telefonu (závada od zákazníka) otevře rovnou tu závadu: #/servis/zavady?ukol=…
  const otevrit = ctx.parametry().get('ukol');
  if (otevrit) {
    try { history.replaceState(null, '', '#/servis/zavady'); } catch { /* bez historie */ }
    oznacHlaseniVidene(ctx, otevrit);
    setTimeout(async () => {
      let u = ukoly.find((x) => x.id === otevrit);
      if (!u) u = (await ctx.data.ukoly({ vsechny: true }).catch(() => [])).find((x) => x.id === otevrit);
      // okno „Zákazník hlásí závadu“ (když byla appka otevřená) je teď zbytečné – jsou v něm jen tlačítka
      document.querySelector('.hlaseni-upozorneni')?.closest('.zaclona')?.click();
      if (u) detailUkolu(ctx, u);
      else toast('Tahle závada už v appce není (vyřešená nebo smazaná).');
    }, 300);
  }
  const zarizeni = kartaZarizeni(ctx, odstavky);
  if (!ukoly.length) return h('div', null, zarizeni, h('section', { class: 'karta' }, prazdne('👍', 'Žádné otevřené závady ani úkoly.')));
  return h('div', null, zarizeni, h('section', { class: 'karta' }, h('ul', { class: 'seznam' }, ukoly.map((u) => h('li', null,
    h('button', { class: 'radek radek-tl', onclick: () => detailUkolu(ctx, u) },
      h('div', { class: 'hlavni' },
        h('div', { class: 'nazev' }, u.nazev),
        h('div', { class: 'vedlejsi' }, [ctx.mistaText(u.mista), formatPred(rozdilDni(denVPraze(u.zalozeno), ctx.dnes)),
          u.od_zakaznika ? 'zákazník' : u.zalozil ? ctx.jmeno(u.zalozil) : null].filter(Boolean).join(' · ')),
        h('div', { class: 'stitky', style: { marginTop: '6px' } },
          u.od_zakaznika ? h('span', { class: 'stitek zakaznik' }, '🔔 od zákazníka') : null,
          u.urgentni ? h('span', { class: 'stitek cerveny' }, 'urgentní') : null,
          u.stav === 'ceka_na_dily' ? h('span', { class: 'stitek oranzovy' }, 'čeká na díly') : null,
          u.druh === 'ukol' ? h('span', { class: 'stitek modry' }, 'úkol') : null,
          zarizeniZavady(u).some((z) => mimoProvoz(odstavky).some((o) => o.zarizeni === z)) ? h('span', { class: 'stitek cerveny' }, '⛔ mimo provoz') : null)),
      ikona('sipka', 20)))))));
}

/** Kontakt na zákazníka jako odkaz: telefon → zavolat, e-mail → napsat. */
function odkazKontaktu(kontakt) {
  const cisla = kontakt.replace(/[^\d+]/g, '');
  if (/^\S+@\S+\.\S+$/.test(kontakt)) return h('a', { href: `mailto:${kontakt}` }, kontakt);
  if (/^\+?\d{9,15}$/.test(cisla)) return h('a', { href: `tel:${cisla}` }, kontakt);
  return kontakt;
}

/** Původní hlášení zákazníka s kontaktem – jen pro správce (databáze ho nikomu jinému nevydá). */
function hlaseniZakaznika(ctx, u) {
  const blok = h('div', { class: 'hlaseni-kontakt' });
  if (!u.od_zakaznika || !ctx.spravce) return null;
  ctx.data.hlaseniKUkolu(u.id).then((hlaseni) => {
    for (const x of hlaseni || []) {
      blok.append(h('p', null,
        h('b', null, `Nahlásil zákazník ${formatDatum(denVPraze(x.prijato))} v ${formatCas(x.prijato)}`),
        x.misto ? ` · místo: ${x.misto}` : null, h('br'),
        x.kontakt ? ['Kontakt: ', odkazKontaktu(x.kontakt)] : 'Kontakt nenechal.'));
    }
  }).catch(() => {});
  return blok;
}

/**
 * Hlášení zákazníka na serveru webu (aplikace Klub nebo web): odkud, fotka a co bude s odměnou.
 * Odměna (kupón) jde zákazníkovi sama, když úkol dáš Vyřešeno nebo Čeká na díly; „Nebyla to závada“ ji zruší.
 */
function hlaseniNaWebu(ctx, u, infoP) {
  if (!infoP) return null;
  const blok = h('div', { class: 'hlaseni-web' }, h('p', { class: 'vedlejsi' }, 'Načítám hlášení z webu…'));
  const kdy = (ts) => `${formatDatum(dnesISO(new Date(ts)))} v ${formatCas(ts)}`;
  infoP.then((j) => {
    if (j.chyba) throw j.chyba;
    const xs = j.hlaseni || [];
    if (!xs.length) { blok.remove(); return; }
    blok.replaceChildren(...xs.map((x) => h('p', null,
      h('b', null, `Hlášení č. ${x.id}`), ` · ${x.odkud} · ${kdy(x.at)}`, h('br'),
      x.kdo ? [x.kdo, x.clen ? ` · člen Klubu č. ${x.clen}` : '', h('br')] : null,
      x.foto ? [h('a', { href: x.foto, target: '_blank', rel: 'noopener' }, '📷 Fotka od zákazníka'), h('br')] : null,
      h('span', { class: 'odmena' }, `🎁 Odměna: ${x.odmena}`))));
  }).catch((e) => blok.replaceChildren(h('p', { class: 'vedlejsi' }, `Hlášení z webu se nenačetlo: ${e.message || e}`)));
  return blok;
}

/**
 * Zpráva zákazníkovi při rozhodnutí (Michal 30. 11.: „přednastavené přátelské texty… ať můžu text i upravit“).
 * Text připraví server webu podle šablony ze správy; kupón, když ho zákazník dostane, připojí sám.
 */
function zpravaZakaznikovi(info, druh) {
  if (!info || info.chyba || !info.odpoved || info.rozhodnuto) return null;
  if (!info.email) {
    return { uzel: h('p', { class: 'vedlejsi' }, 'Zákazník nenechal e-mail. Odpověď uvidí na stránce se stavem hlášení.'), hodnota: () => ({}) };
  }
  const poslat = h('input', { type: 'checkbox', role: 'switch', checked: true });
  const text = h('textarea', { class: 'vstup', rows: 7, 'aria-label': 'Zpráva zákazníkovi' });
  text.value = info.odpoved[druh] || '';
  poslat.addEventListener('change', () => { text.disabled = !poslat.checked; });
  return {
    uzel: h('div', { class: 'pole zprava-zakaznikovi' },
      h('label', { class: 'prepinac' },
        h('span', null, h('b', null, '✉️ Poslat zákazníkovi zprávu'), h('br'),
          h('span', { class: 'tlumene' }, druh === 'ne' ? 'Text můžeš upravit.' : 'Text můžeš upravit. Kupón, když ho dostane, připojíme sami.')),
        poslat),
      text),
    hodnota: () => ({ zprava: text.value, poslat: poslat.checked }),
  };
}

export async function detailUkolu(ctx, u) {
  const odstavky = await ctx.data.odstavky().catch(() => []);
  // hlášení zákazníka ze serveru webu: jednou pro detail, odpověď i Vyřešeno
  const infoP = u.od_zakaznika && !ctx.nahled && ctx.data.hlaseniWebu ? ctx.data.hlaseniWebu(u.id).catch((e) => ({ chyba: e })) : null;
  const nahledy = h('div', { class: 'foto-nahled' });
  for (const c of u.fotky || []) {
    ctx.data.urlFotky(c).then((url) => nahledy.append(h('a', { href: url, target: '_blank' }, h('img', { src: url, alt: 'Fotka závady' })))).catch(() => {});
  }
  const akce = await panel({
    titulek: u.nazev,
    podtitulek: [ctx.mistaText(u.mista), `zapsáno ${formatDatum(denVPraze(u.zalozeno), true)}`,
      u.od_zakaznika ? 'od zákazníka' : u.zalozil ? ctx.jmeno(u.zalozil) : 'z Notionu'].filter(Boolean).join(' · '),
    obsah: (zavrit) => h('div', null,
      u.popis ? h('p', { style: { whiteSpace: 'pre-wrap', marginTop: 0 } }, u.popis) : null,
      hlaseniZakaznika(ctx, u),
      hlaseniNaWebu(ctx, u, infoP),
      nahledy,
      tlacitkaZavady(ctx, u, odstavky, zavrit),
      h('div', { class: 'mezera' }),
      h('button', { class: 'tl zelene plne velke', onclick: () => zavrit('vyreseno') }, '✓ Vyřešeno'),
      h('div', { class: 'mezera' }),
      h('div', { class: 'tlacitka' },
        h('button', { class: 'tl svetle', onclick: () => zavrit('dily') }, u.stav === 'ceka_na_dily' ? 'Díly dorazily' : 'Čeká na díly'),
        h('button', { class: 'tl svetle', onclick: () => zavrit('urgentni') }, u.urgentni ? 'Není urgentní' : 'Urgentní')),
      u.od_zakaznika && !ctx.nahled && ctx.data.hlaseniWebu && u.stav !== 'hotovo' ? [
        h('div', { class: 'mezera' }),
        h('button', { class: 'tl svetle plne', onclick: () => zavrit('bez_zavady') }, '🚫 Nebyla to závada'),
      ] : null),
  });
  try {
    if (akce?.vypnout) { if (await vypnout(ctx, akce.vypnout, { ukol: u })) ctx.obnov(); return; }
    if (akce?.zapnout) { if (await zapnout(ctx, akce.zapnout)) ctx.obnov(); return; }
    if (akce?.upravit) { if (await oknoOdstavky(ctx, { o: akce.upravit, odstavky })) ctx.obnov(); return; }
    if (akce === 'dily') await ctx.data.zmenUkol(u.id, { stav: u.stav === 'ceka_na_dily' ? 'otevreno' : 'ceka_na_dily' });
    if (akce === 'urgentni') await ctx.data.zmenUkol(u.id, { urgentni: !u.urgentni });
    if (akce === 'bez_zavady') {
      const zprava = zpravaZakaznikovi(infoP ? await infoP : null, 'ne');
      const ano = await panel({
        titulek: 'Nebyla to závada?',
        podtitulek: 'Hlášení zákazníka se uzavře bez odměny a úkol se zavře. Na webu se neukáže jako závada.',
        obsah: (zavrit) => h('div', null,
          zprava?.uzel,
          h('div', { class: 'tlacitka' },
            h('button', { class: 'tl svetle velke', onclick: () => zavrit(false) }, 'Zpět'),
            h('button', { class: 'tl velke cervene', onclick: () => zavrit(true) }, 'Nebyla to závada'))),
      });
      if (!ano) return;
      // nejdřív web (bez signálu nebo u potvrzené závady skončí chybou a úkol zůstane otevřený)
      const vysl = await ctx.data.hlaseniWebu(u.id, 'bez_zavady', zprava ? zprava.hodnota() : {});
      await ctx.data.zmenUkol(u.id, { stav: 'hotovo' });
      toast(vysl?.mailed ? 'Zavřeno, zákazníkovi odešla zpráva.' : 'Zavřeno: nebyla to závada, zákazník odměnu nedostane.');
    }
    if (akce === 'vyreseno') {
      if (!await vyresit(ctx, u, infoP)) return;
      // Vyřešená závada: zařízení, které kvůli ní bylo mimo provoz, rovnou zapnout.
      const zarizeni = zarizeniZavady(u);
      for (const o of mimoProvoz(odstavky).filter((x) => x.ukol_id === u.id || zarizeni.includes(x.zarizeni))) await zapnout(ctx, o);
    }
    if (akce) ctx.obnov();
  } catch (e) { ctx.chyba(e); }
}

async function vyresit(ctx, u, infoP = null) {
  const poznamka = h('textarea', { class: 'vstup', placeholder: 'Co se udělalo? (nepovinné)' });
  const naklady = h('input', { class: 'vstup', type: 'text', inputmode: 'numeric', placeholder: 'Kč' });
  const foto = fotky();
  const info = infoP ? await infoP : null;
  const zprava = zpravaZakaznikovi(info, 'ok');
  const ok = await panel({
    titulek: 'Vyřešeno',
    podtitulek: u.nazev,
    obsah: (zavrit) => h('div', null,
      h('div', { class: 'pole' }, poznamka),
      h('div', { class: 'pole' }, h('label', null, 'Náklady (nepovinné)'), naklady),
      h('div', { class: 'pole' }, foto.uzel),
      zprava?.uzel,
      h('button', { class: 'tl zelene plne velke', onclick: () => zavrit(true) }, 'Uložit')),
  });
  if (!ok) return false;
  // zprávu zákazníkovi pošle server webu (i s kupónem), až k němu dorazí stav Vyřešeno; bez signálu dostane obvyklý text
  if (zprava && info.email) {
    await ctx.data.hlaseniWebu(u.id, 'zprava', zprava.hodnota())
      .catch(() => toast('Upravenou zprávu se nepodařilo uložit, zákazník dostane obvyklý text.', 'chyba'));
  }
  const cesty = await nahrajFotky(ctx, foto.soubory(), 'servis');
  await ctx.data.zmenUkol(u.id, { stav: 'hotovo' });
  await ctx.data.ulozZaznam({
    ukol_id: u.id, nazev: u.nazev, mista: u.mista, datum: ctx.dnes,
    naklady: naklady.value ? Number(naklady.value.replace(/\D/g, '')) : null,
    poznamka: poznamka.value.trim() || null, fotky: cesty,
  });
  toast('Vyřešeno a zapsáno do servisní knihy ✓');
  return true;
}

async function nahrajFotky(ctx, soubory, slozka) {
  if (!soubory.length) return [];
  try { return await ctx.data.nahrajFotky(soubory, slozka); } catch {
    toast('Fotku se nepodařilo nahrát (signál?). Zápis se uloží bez ní.', 'chyba');
    return [];
  }
}

// ---------- Servisní kniha ----------
// Michal 2. 12.: u Boxů jde vybrat konkrétní box, u Vysavačů konkrétní vysavač – a je vidět celá jeho údržba.
// Výběr je v adrese (…/servis/kniha?misto=box3), takže na něj vede i hledání a zpět se vrátí na stejný výběr.
async function kniha(ctx) {
  const zaznamy = await ctx.data.zaznamy({ limit: LIMIT_KNIHY });
  const plany = new Map(ctx.zaklad.plany.map((p) => [p.id, p]));
  const boxy = ctx.zaklad.mista.filter((m) => m.id.startsWith('box'));
  const vysavace = ctx.zaklad.mista.filter((m) => m.id.startsWith('vys'));
  const zAdresy = ctx.parametry().get('misto') || '';
  const druhZAdresy = ['box', 'vys', 'mycka'].find((d) => zAdresy.startsWith(d)) || 'vse';
  const seznam = h('ul', { class: 'seznam' });
  const souhrn = h('div');
  const podvyber = h('div', { class: 'podvyber' });
  const filtry = vyber([['vse', 'Vše'], ['box', 'Boxy'], ['vys', 'Vysavače'], ['mycka', 'Myčka']], { vybrane: [druhZAdresy], jednaJedina: true });
  const vyberBoxu = vyber([['box', 'Všechny boxy'], ...boxy.map((m) => [m.id, m.nazev])],
    { vybrane: [zAdresy.startsWith('box') && boxy.some((m) => m.id === zAdresy) ? zAdresy : 'box'], jednaJedina: true });
  const vyberVysavacu = vyber([['vys', 'Všechny vysavače'], ...vysavace.map((m) => [m.id, m.nazev])],
    { vybrane: [zAdresy.startsWith('vys') && vysavace.some((m) => m.id === zAdresy) ? zAdresy : 'vys'], jednaJedina: true });
  const rokTed = ctx.dnes.slice(0, 4);
  const vykresli = () => {
    const f = filtry.hodnoty()[0];
    const misto = f === 'box' ? vyberBoxu.hodnoty()[0] : f === 'vys' ? vyberVysavacu.hodnoty()[0] : f;
    podvyber.replaceChildren(...(f === 'box' ? [vyberBoxu.uzel] : f === 'vys' ? [vyberVysavacu.uzel] : []));
    try { history.replaceState(null, '', `#/servis/kniha${misto === 'vse' ? '' : `?misto=${misto}`}`); } catch { /* bez historie */ }
    const vybrane = zaznamy.filter((z) => zaznamProMisto(z, misto));
    souhrn.replaceChildren(...(/\d$/.test(misto) ? [souhrnMista(ctx, misto, vybrane)] : []));
    seznam.replaceChildren(...vybrane.map((z) => h('li', null, h('div', { class: 'radek', style: { alignItems: 'flex-start' } },
      h('div', { class: 'kniha-datum' }, formatDatum(z.datum, z.datum.slice(0, 4) !== rokTed)),
      h('div', { class: 'hlavni' },
        h('div', { class: 'nazev' }, plany.get(z.plan_id)?.nazev || z.nazev),
        plany.get(z.plan_id) && z.nazev && !/–/.test(z.nazev) ? h('div', { class: 'vedlejsi' }, z.nazev) : null,
        h('div', { class: 'vedlejsi' }, [ctx.mistaText(z.mista), ctx.jmeno(z.provedl),
          z.mth != null && plany.get(z.plan_id)?.typ === 'mth' ? `${Math.round(z.mth)} mth${z.mth_odhad ? ' (odhad)' : ''}` : null].filter(Boolean).join(' · ')),
        z.poznamka ? h('div', { class: 'vedlejsi', style: { fontStyle: 'italic' } }, z.poznamka) : null,
        z.mimo_opravneni && ctx.spravce ? h('div', { class: 'stitky', style: { marginTop: '4px' } },
          h('span', { class: 'stitek oranzovy' }, `⚠️ ${narocnost(plany.get(z.plan_id)?.narocnost).jaky} úkon bez zaškolení`)) : null),
      z.naklady ? h('span', { class: 'stitek' }, formatKc(z.naklady)) : null))));
    if (!vybrane.length) seznam.replaceChildren(h('li', null, prazdne('📖', 'Nic tu není.')));
  };
  for (const v of [filtry, vyberBoxu, vyberVysavacu]) v.uzel.addEventListener('change', vykresli);
  vykresli();
  return h('div', null, h('div', { style: { marginBottom: '12px' } }, filtry.uzel, podvyber), souhrn,
    h('section', { class: 'karta' }, seznam));
}

/**
 * Celá údržba jednoho boxu nebo vysavače: kolik úkonů a za kolik, otevřené závady a stav všech plánů servisu
 * pro to místo (stav plánů se dotáhne, až je k dispozici).
 */
function souhrnMista(ctx, misto, zaznamy) {
  const naklady = zaznamy.reduce((s, z) => s + (Number(z.naklady) || 0), 0);
  const nejstarsi = zaznamy.at(-1)?.datum;
  const zavady = h('div');
  const planyMista = h('div');
  ctx.data.ukoly().then((ukoly) => {
    const otevrene = ukoly.filter((u) => u.stav !== 'hotovo' && (u.mista || []).includes(misto));
    if (!otevrene.length) return;
    zavady.replaceChildren(h('div', { class: 'souhrn-zavady' },
      h('b', null, `⚠️ Otevřené závady (${otevrene.length})`),
      h('ul', { class: 'seznam' }, otevrene.map((u) => h('li', null, h('button', { class: 'radek radek-tl', type: 'button', onclick: () => detailUkolu(ctx, u) },
        h('div', { class: 'hlavni' }, h('div', { class: 'nazev' }, u.nazev),
          h('div', { class: 'vedlejsi' }, formatPred(rozdilDni(denVPraze(u.zalozeno), ctx.dnes)))),
        u.urgentni ? h('span', { class: 'stitek cerveny' }, 'urgentní') : null, ikona('sipka', 20)))))));
  }).catch(() => {});
  nactiStavy(ctx).then(({ stavy }) => {
    const mista = stavy.filter((s) => s.misto_id === misto && s.plan.aktivni !== false)
      .sort((a, b) => (PORADI_STAVU[a.stav] ?? 3) - (PORADI_STAVU[b.stav] ?? 3) || (a.zbyvaDni ?? 99999) - (b.zbyvaDni ?? 99999));
    if (!mista.length) return;
    const naRade = mista.filter((s) => NA_RADE.includes(s.stav)).length;
    planyMista.replaceChildren(h('details', { class: 'souhrn-plany' },
      h('summary', null, `🔧 Plány servisu (${mista.length})`,
        naRade ? h('span', { class: 'stitek oranzovy', style: { marginLeft: '8px' } }, `${naRade} na řadě`) : null),
      h('ul', { class: 'seznam' }, mista.map((s) => h('li', null, h('div', { class: 'radek' },
        h('div', { class: 'hlavni' },
          h('div', { class: 'nazev' }, teckaNarocnosti(s.plan.narocnost), s.plan.nazev),
          h('div', { class: 'vedlejsi' }, s.posledni
            ? [`naposledy ${formatDatum(s.posledni.datum, true)}`, terminMth(s)].filter(Boolean).join(' · ')
            : 'zatím bez záznamu')),
        stitekStavu(s)))))));
  }).catch(() => {});
  return h('section', { class: 'karta souhrn-mista' },
    h('h2', null, `${misto.startsWith('vys') ? '🌀' : '🚿'} ${ctx.misto(misto)} – celá údržba`),
    h('p', { class: 'popis' }, [
      `${zaznamy.length} ${zaznamy.length === 1 ? 'záznam' : zaznamy.length >= 2 && zaznamy.length <= 4 ? 'záznamy' : 'záznamů'}`,
      naklady ? `náklady ${formatKc(naklady)}` : null,
      nejstarsi ? `od ${formatDatum(nejstarsi, true)}` : null,
    ].filter(Boolean).join(' · ')),
    zavady, planyMista);
}

const noveIdPlanu = (nazev) => `${nazev.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 24) || 'plan'}_${Math.random().toString(36).slice(2, 6)}`;

/** Úprava nebo nový plán (jen správce): podle čeho se počítá, jak často, pro která místa. */
async function upravPlan(ctx, plan) {
  const novy = !plan;
  const navody = await ctx.data.navody().catch(() => []);
  const nazev = h('input', { class: 'vstup', type: 'text', value: plan?.nazev || '', placeholder: 'např. Výměna filtru' });
  const typ = vyber([['mth', 'Motohodiny'], ['dny', 'Dny'], ['potreba', 'Podle potřeby']], { vybrane: [plan?.typ || 'dny'], jednaJedina: true });
  const interval = h('input', { class: 'vstup velky', type: 'number', inputmode: 'numeric', min: '1', value: plan?.interval_hodnota ?? '' });
  const jednotka = h('span', { class: 'jednotka' });
  const mista = vyber(ctx.zaklad.mista.map((m) => [m.id, m.nazev]), { vybrane: plan?.mista || [] });
  const soucet = h('input', { type: 'checkbox', role: 'switch', checked: Boolean(plan?.soucet_boxu) });
  const postup = h('textarea', { class: 'vstup', placeholder: 'Postup nebo poznámka (nepovinné)' }, plan?.postup || '');
  const zapnuty = h('input', { type: 'checkbox', role: 'switch', checked: plan ? plan.aktivni !== false : true });
  const narocnostVyber = vyber(NAROCNOSTI.map((n) => [n.id, `${n.emoji} ${n.nazev}`]),
    { vybrane: [narocnost(plan?.narocnost).id], jednaJedina: true });
  const narocnostPopis = h('div', { class: 'napoveda' });
  const popisNarocnosti = () => { const n = narocnost(narocnostVyber.hodnoty()[0]); narocnostPopis.textContent = `${n.nazev}: ${n.popis}.`; };
  narocnostVyber.uzel.addEventListener('change', popisNarocnosti);
  popisNarocnosti();
  const navodVyber = h('select', { class: 'vstup', 'aria-label': 'Návod k úkonu' },
    h('option', { value: '' }, '– bez návodu –'),
    navody.map((n) => h('option', { value: n.id, selected: n.id === plan?.navod_id }, n.nazev)),
    plan?.navod_id && !navody.some((n) => n.id === plan.navod_id)
      ? h('option', { value: plan.navod_id, selected: true }, `${plan.navod_id} (návod je skrytý)`) : null);
  const chyba = h('div', { class: 'chyba-text' });
  const poleIntervalu = h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Jak často'),
    h('div', { class: 'radek-vstup' }, h('span', { class: 'jednotka' }, 'každých'), interval, jednotka));
  const poleSouctu = h('label', { class: 'prepinac pole' },
    h('span', null, h('b', null, 'Součet motohodin všech boxů'), h('br'),
      h('span', { class: 'tlumene' }, 'Jako u osmózy: počítá se z motohodin všech 5 boxů dohromady.')), soucet);
  const poleMist = h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Pro která místa'), mista.uzel);
  const prepni = () => {
    const t = typ.hodnoty()[0];
    poleIntervalu.hidden = t === 'potreba';
    jednotka.textContent = t === 'mth' ? 'mth' : 'dní';
    poleSouctu.hidden = t !== 'mth';
    poleMist.hidden = t === 'mth' && soucet.checked;
  };
  typ.uzel.addEventListener('change', prepni);
  soucet.addEventListener('change', prepni);
  prepni();
  const vysledek = await panel({
    titulek: novy ? 'Nový plán servisu' : 'Upravit plán',
    podtitulek: 'Termíny se po uložení přepočítají z posledního záznamu.',
    obsah: (zavrit) => h('div', null,
      h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Název'), nazev),
      h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Počítá se podle'), typ.uzel),
      poleIntervalu, poleSouctu, poleMist,
      h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Náročnost – kdo ho smí dělat'), narocnostVyber.uzel, narocnostPopis),
      h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Návod „Jak na to“'), navodVyber),
      h('div', { class: 'pole' }, postup),
      novy ? null : h('label', { class: 'prepinac pole' },
        h('span', null, h('b', null, 'Plán je zapnutý'), h('br'), h('span', { class: 'tlumene' }, 'Vypnutý plán se nehlídá, záznamy zůstanou.')), zapnuty),
      chyba,
      h('button', {
        class: 'tl plne velke', style: { width: '100%' },
        onclick: () => {
          const t = typ.hodnoty()[0];
          const hodnota = Number(interval.value);
          const zSouctu = t === 'mth' && soucet.checked;
          const vybrana = zSouctu ? ['mycka'] : mista.hodnoty();
          const problem = !nazev.value.trim() ? 'Napiš název.'
            : t !== 'potreba' && !(hodnota > 0) ? 'Zadej, jak často (číslo větší než 0).'
              : !vybrana.length ? 'Vyber aspoň jedno místo.'
                : t === 'mth' && !zSouctu && vybrana.some((m) => !BOXY.includes(m))
                  ? 'Motohodiny mají jen boxy. Pro vysavače a celou myčku zvol dny.' : null;
          if (problem) { chyba.textContent = problem; return; }
          zavrit({
            nazev: nazev.value.trim(), typ: t, interval_hodnota: t === 'potreba' ? null : hodnota, soucet_boxu: zSouctu,
            mista: vybrana, postup: postup.value.trim() || null, aktivni: novy ? true : zapnuty.checked,
            narocnost: narocnostVyber.hodnoty()[0] || 'zelena', navod_id: navodVyber.value || null,
          });
        },
      }, 'Uložit')),
  });
  if (!vysledek) return;
  const poradi = Math.max(0, ...ctx.zaklad.plany.map((p) => p.poradi || 0)) + 10;
  const ulozeny = { ...(plan || { id: noveIdPlanu(vysledek.nazev), poradi }), ...vysledek };
  try {
    await ctx.data.ulozPlan(ulozeny);
    ctx.zaklad.plany = [...ctx.zaklad.plany.filter((p) => p.id !== ulozeny.id), ulozeny]
      .sort((a, b) => (a.poradi || 0) - (b.poradi || 0));
    toast('Plán uložen');
    ctx.obnov();
  } catch (e) { ctx.chyba(e); }
}

async function vychoziStav(ctx, s) {
  const datum = h('input', { class: 'vstup', type: 'date', max: ctx.dnes, value: ctx.dnes });
  const ok = await panel({
    titulek: `${s.plan.nazev} – ${ctx.misto(s.misto_id)}`,
    podtitulek: 'Kdy se to dělalo naposledy? Od toho se začne počítat termín.',
    obsah: (zavrit) => h('div', null, h('div', { class: 'pole' }, datum),
      h('button', { class: 'tl plne velke', onclick: () => zavrit(true) }, 'Uložit')),
  });
  if (!ok || !datum.value) return;
  try {
    await ctx.data.ulozZaznam({ plan_id: s.plan.id, mista: [s.misto_id], datum: datum.value, poznamka: 'Výchozí stav zadaný ručně.' });
    ctx.obnov();
  } catch (e) { ctx.chyba(e); }
}

// ---------- Zapsat úkon ----------
export async function obrazovkaZapsat(ctx) {
  const par = ctx.parametry();
  const planId = par.get('plan');
  if (!planId) return vyberUkonu(ctx);
  const jiny = planId === 'jiny';
  const plan = ctx.zaklad.plany.find((p) => p.id === planId);
  if (!plan && !jiny) return vyberUkonu(ctx);

  const mistaPlanu = jiny ? ctx.zaklad.mista.map((m) => m.id) : plan.mista;
  const predvybrano = par.get('mista') ? par.get('mista').split(',') : mistaPlanu.length === 1 ? mistaPlanu : [];
  const mista = vyber(mistaPlanu.map((m) => [m, ctx.misto(m)]), { vybrane: predvybrano });
  const nazev = jiny ? h('input', { class: 'vstup', type: 'text', placeholder: 'např. Výměna zelené hadice', value: par.get('nazev') || '' }) : null;
  const vcera = pridejDny(ctx.dnes, -1);
  const datumVolba = vyber([[ctx.dnes, 'Dnes'], [vcera, 'Včera'], ['jiny', 'Jiný den']], { vybrane: [ctx.dnes], jednaJedina: true });
  const datumVstup = h('input', { class: 'vstup skryte', type: 'date', max: ctx.dnes, value: pridejDny(ctx.dnes, -2), style: { marginTop: '10px' } });
  datumVolba.uzel.addEventListener('change', () => datumVstup.classList.toggle('skryte', datumVolba.hodnoty()[0] !== 'jiny'));
  const mth = plan?.typ === 'mth' && !plan.soucet_boxu
    ? h('input', { class: 'vstup', type: 'text', inputmode: 'numeric', placeholder: 'nepovinné' }) : null;
  const naklady = h('input', { class: 'vstup', type: 'text', inputmode: 'numeric', placeholder: 'Kč (nepovinné)' });
  const poznamka = h('textarea', { class: 'vstup', placeholder: 'Poznámka (nepovinné)' });
  const foto = fotky();
  const chyba = h('div', { class: 'chyba-text' });
  const hlidani = plan ? hlidaniNarocnosti(ctx.ja, plan.narocnost, ctx.zaklad.nastaveni) : null;

  const ulozit = h('button', {
    class: 'tl zelene plne velke',
    disabled: hlidani === 'blokovat',
    onclick: async () => {
      chyba.textContent = '';
      if (hlidani === 'blokovat') { chyba.textContent = 'Na tenhle úkon ještě nemáš oprávnění. Ozvi se správci.'; return; }
      const vybrana = mista.hodnoty();
      const datum = datumVolba.hodnoty()[0] === 'jiny' ? datumVstup.value : datumVolba.hodnoty()[0];
      if (!vybrana.length) { chyba.textContent = 'Vyber, kde se to dělalo.'; return; }
      if (jiny && !nazev.value.trim()) { chyba.textContent = 'Napiš, co se dělalo.'; return; }
      if (!datum || datum > ctx.dnes) { chyba.textContent = 'Vyber platné datum.'; return; }
      if (mth?.value && vybrana.length > 1) { chyba.textContent = 'Stav počítadla jde zadat jen pro jeden box.'; return; }
      ulozit.disabled = true;
      try {
        const cesty = await nahrajFotky(ctx, foto.soubory(), 'servis');
        const spolecne = {
          plan_id: jiny ? null : plan.id, nazev: jiny ? nazev.value.trim() : null, datum,
          naklady: naklady.value ? Number(naklady.value.replace(/\D/g, '')) : null,
          poznamka: poznamka.value.trim() || null, fotky: cesty,
        };
        // Úkon na motohodiny se zapisuje po boxech, aby každý box měl svůj stav počítadla.
        const davky = plan?.typ === 'mth' && !plan.soucet_boxu ? vybrana.map((m) => [m]) : [vybrana];
        let vFronte = false;
        for (const m of davky) {
          const v = await ctx.data.ulozZaznam({ ...spolecne, mista: m, mth: mth?.value ? Number(mth.value) : null });
          if (v?.[0]?.vFronte) vFronte = true;
        }
        toast(vFronte ? 'Uloženo v telefonu, odešle se, až bude signál.' : 'Zapsáno do servisní knihy ✓');
        // Ze zápisu otevřeného z kalendáře zpět do kalendáře (naplánovaný servis se tam odškrtne sám).
        const zpet = par.get('zpet');
        ctx.prejdi(zpet && zpet.startsWith('/kalendar') ? zpet : '/servis');
      } catch (e) { ctx.chyba(e); ulozit.disabled = false; }
    },
  }, 'Uložit');

  return h('div', null,
    hlavicka(ctx, jiny ? 'Ruční zápis' : plan.nazev, { pod: 'zápis do servisní knihy', zpet: true }),
    obrazovka(
      pruhUkazky(ctx),
      plan ? h('div', { class: 'narocnost-radek' }, stitekNarocnosti(plan.narocnost), odkazNavodu(plan)) : null,
      plan ? pruhOpravneni(hlidani, plan.narocnost) : null,
      plan?.postup ? h('div', { class: 'pruh info' }, 'ℹ️', h('div', null, plan.postup)) : null,
      h('section', { class: 'karta' },
        jiny ? h('div', { class: 'pole' }, h('label', null, 'Co se dělalo?'), nazev) : null,
        h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Kde?'), mista.uzel),
        h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Kdy?'), datumVolba.uzel, datumVstup),
        mth ? h('div', { class: 'pole' }, h('label', null, 'Stav počítadla motohodin'), mth,
          h('div', { class: 'napoveda' }, 'Když nevyplníš, dopočítá se z odečtů motohodin.')) : null,
        h('div', { class: 'pole' }, h('label', null, 'Náklady'), naklady),
        h('div', { class: 'pole' }, poznamka),
        h('div', { class: 'pole' }, foto.uzel),
        chyba, ulozit),
      h('p', { class: 'tlumene', style: { textAlign: 'center', fontSize: '.9rem' } }, `Zápis podepíše ${ctx.ja.jmeno}.`)));
}

async function vyberUkonu(ctx) {
  const { stavy } = await nactiStavy(ctx);
  const skupiny = kReseni(stavy);
  const naRade = new Set(skupiny.map((g) => g.plan.id));
  const rucneOdkaz = (text) => `#/servis/zapsat?plan=jiny${text ? `&nazev=${encodeURIComponent(text)}` : ''}`;
  // Každá položka si pamatuje text, podle kterého se hledá (název úkonu i místa, např. „sítko box 5“).
  const polozka = (p, mista, stitek) => {
    const li = h('li', null, h('a', {
      class: 'radek karta-odkaz', href: `#/servis/zapsat?plan=${p.id}${mista ? `&mista=${mista.join(',')}` : ''}`,
    }, h('div', { class: 'hlavni' }, h('div', { class: 'nazev' }, teckaNarocnosti(p.narocnost), p.nazev),
      h('div', { class: 'vedlejsi' }, ctx.mistaText(mista || p.mista))),
    hlidaniNarocnosti(ctx.ja, p.narocnost, ctx.zaklad.nastaveni) === 'blokovat'
      ? h('span', { class: 'stitek', title: 'Na tenhle úkon nemáš oprávnění' }, '🔒') : stitek,
    ikona('sipka', 20)));
    li.dataset.hledat = bezDiakritiky(`${p.nazev} ${ctx.mistaText(mista || p.mista)}`);
    return li;
  };
  const sekce = (titulek, polozky) => {
    const nadpis = h('h2', { class: 'sekce-titulek' }, titulek);
    const karta = h('section', { class: 'karta' }, h('ul', { class: 'seznam' }, polozky));
    return { polozky, uzly: [nadpis, karta], ukaz: (ano) => { nadpis.hidden = !ano; karta.hidden = !ano; } };
  };
  const sekce1 = sekce('Na řadě', skupiny.map((g) => polozka(g.plan, g.polozky.map((s) => s.misto_id), stitekStavu(g.polozky[0]))));
  const sekce2 = sekce('Všechny úkony', ctx.zaklad.plany.filter((p) => p.aktivni !== false && !naRade.has(p.id)).map((p) => polozka(p)));

  const rucneTlacitko = h('a', { class: 'tl svetle plne', href: rucneOdkaz('') }, '✍️ Zapsat ručně');
  const nic = prazdne('🔎', '');
  nic.hidden = true;
  const nicText = h('span');
  nic.append(nicText);
  const filtruj = (hodnota) => {
    // Bez koncovek, ať „sítko“ najde i „sítka“ a „výměna“ i „výměny“.
    const slova = bezDiakritiky(hodnota).split(/\s+/).filter(Boolean)
      .map((w) => (w.length >= 5 ? w.replace(/[aeiouy]+$/, '') : w));
    let nalezeno = 0;
    for (const s of [sekce1, sekce2]) {
      let vSekci = 0;
      for (const li of s.polozky) {
        const ano = slova.every((w) => li.dataset.hledat.includes(w));
        li.hidden = !ano;
        if (ano) vSekci += 1;
      }
      s.ukaz(vSekci > 0);
      nalezeno += vSekci;
    }
    const text = hodnota.trim();
    rucneTlacitko.href = rucneOdkaz(text);
    rucneTlacitko.textContent = text ? `✍️ Zapsat ručně „${text}“` : '✍️ Zapsat ručně';
    nic.hidden = nalezeno > 0;
    nicText.textContent = `„${text}“ v seznamu úkonů není. Zapiš to ručně.`;
  };
  const hledani = h('input', {
    class: 'vstup hledat', type: 'search', placeholder: '🔎 Hledat úkon nebo box…', 'aria-label': 'Hledat úkon',
    oninput: (e) => filtruj(e.target.value),
  });
  filtruj('');

  return h('div', null,
    hlavicka(ctx, 'Zapsat úkon', { pod: 'Co se udělalo?', zpet: true }),
    obrazovka(
      h('div', { class: 'hledani-ukonu' }, hledani, rucneTlacitko),
      nic,
      ...(sekce1.polozky.length ? sekce1.uzly : []),
      ...sekce2.uzly));
}

// ---------- Nahlásit závadu ----------
export async function obrazovkaZavada(ctx) {
  const nazev = h('input', { class: 'vstup', type: 'text', placeholder: 'např. Box 3 – nízký tlak pěny' });
  const druh = vyber([['zavada', 'Závada'], ['ukol', 'Úkol']], { vybrane: ['zavada'], jednaJedina: true });
  const mista = vyber(ctx.zaklad.mista.map((m) => [m.id, m.nazev]));
  const urgentni = h('input', { type: 'checkbox', role: 'switch', 'aria-label': 'Urgentní – stojí to provoz' });
  const popis = h('textarea', { class: 'vstup', placeholder: 'Podrobnosti (nepovinné)' });
  const foto = fotky();
  const chyba = h('div', { class: 'chyba-text' });
  const ulozit = h('button', {
    class: 'tl cervene plne velke',
    onclick: async () => {
      if (!nazev.value.trim()) { chyba.textContent = 'Napiš, co se stalo.'; return; }
      ulozit.disabled = true;
      try {
        const cesty = await nahrajFotky(ctx, foto.soubory(), 'zavady');
        const v = await ctx.data.ulozUkol({
          nazev: nazev.value.trim(), druh: druh.hodnoty()[0], mista: mista.hodnoty(), urgentni: urgentni.checked,
          popis: popis.value.trim() || null, fotky: cesty,
        });
        toast(v?.[0]?.vFronte ? 'Uloženo v telefonu, odešle se, až bude signál.' : 'Zapsáno ✓');
        ctx.prejdi('/servis/zavady');
      } catch (e) { ctx.chyba(e); ulozit.disabled = false; }
    },
  }, 'Nahlásit');
  return h('div', null,
    hlavicka(ctx, 'Nahlásit závadu', { pod: 'nebo úkol', zpet: true }),
    obrazovka(
      pruhUkazky(ctx),
      h('section', { class: 'karta' },
        h('div', { class: 'pole' }, h('label', null, 'Co se stalo?'), nazev),
        ctx.brigada ? null : h('div', { class: 'pole' }, druh.uzel),   // brigádník hlásí jen závadu
        h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Kde? (nepovinné)'), mista.uzel),
        h('label', { class: 'prepinac pole' }, h('span', null, h('b', null, 'Urgentní'), h('br'), h('span', { class: 'tlumene' }, 'Stojí to provoz?')), urgentni),
        h('div', { class: 'pole' }, popis),
        h('div', { class: 'pole' }, foto.uzel),
        chyba, ulozit)));
}
