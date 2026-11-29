// Nákup a sklad: nákupní seznam (přidat, objednáno, doručeno → na sklad) a sklad náhradních dílů
// (kolik je, co dochází, kde koupit). Každý pohyb na skladě i v nákupu podepíše databáze.
import { h, panel, potvrd, toast, prazdne, vyber, nahrad } from '../ui.js';
import { hlavicka, obrazovka, pruhUkazky } from './spolecne.js';
import { OKRUHY_DILU, STAVY_DILU, KRITICNOST, KATEGORIE_NAKUPU } from '../vychozi.js';
import { cenaDilu, zasobaDilu, doplnitDil, formatKc, formatDatum, formatCas, bezDiakritiky, dnesISO } from '../logika.js';

const cz = (x) => new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 2 }).format(x);
const okruh = (id) => OKRUHY_DILU.find(([k]) => k === id) || OKRUHY_DILU[OKRUHY_DILU.length - 1];
const kdy = (ts) => { if (!ts) return ''; const den = dnesISO(new Date(ts)); return den === dnesISO() ? `dnes ${formatCas(ts)}` : formatDatum(den); };
const cisloZ = (text) => { const m = String(text || '').replace(',', '.').match(/\d+(\.\d+)?/); return m ? Number(m[0]) : null; };
const pref = (n) => (n?.preferovana ? 1 : 0);
const ZASOBA = { doslo: ['cerveny', 'došlo'], dochazi: ['oranzovy', 'dochází'], neni: ['', 'není skladem'] };

/** Preferovaná (nebo nejlevnější) nabídka dílu. */
function nejlepsiNabidka(d) {
  const n = [...(d?.nabidky || [])].sort((a, b) => (pref(b) - pref(a))
    || ((a.cena_kc ?? Infinity) / (a.baleni || 1)) - ((b.cena_kc ?? Infinity) / (b.baleni || 1)));
  return n[0] || null;
}

export async function obrazovkaSklad(ctx, zalozka = 'nakup') {
  const [nakup, dily] = await Promise.all([ctx.data.nakup(), ctx.data.dily()]);
  const obsah = zalozka === 'dily' ? skladDilu(ctx, dily, nakup) : nakupniSeznam(ctx, nakup, dily);
  const kNakupu = nakup.filter((n) => n.stav === 'k_nakupu').length;
  const dochazi = dily.filter((d) => ['doslo', 'dochazi'].includes(zasobaDilu(d))).length;
  const otevrit = ctx.parametry().get('dil');
  if (zalozka === 'dily' && otevrit) {
    const d = dily.find((x) => x.id === otevrit);
    if (d) setTimeout(() => detailDilu(ctx, d, nakup), 50);
  }
  return h('div', null,
    hlavicka(ctx, 'Nákup a sklad', { zpet: '/vice' }),
    obrazovka(
      pruhUkazky(ctx),
      h('nav', { class: 'zalozky' },
        h('a', { href: '#/sklad', class: zalozka !== 'dily' ? 'aktivni' : '' }, '🛒 Nákup', kNakupu ? h('span', { class: 'pocet' }, String(kNakupu)) : null),
        h('a', { href: '#/sklad/dily', class: zalozka === 'dily' ? 'aktivni' : '' }, '📦 Sklad', dochazi ? h('span', { class: 'pocet cerveny' }, String(dochazi)) : null)),
      obsah));
}

// =====================================================================
// Nákupní seznam
// =====================================================================
function nakupniSeznam(ctx, nakup, dily) {
  const dil = (id) => dily.find((d) => d.id === id);
  const radek = (n) => {
    const d = dil(n.dil_id);
    const nab = nejlepsiNabidka(d);
    const kdo = n.stav === 'objednano' ? (n.objednal ? `objednal ${ctx.jmeno(n.objednal)} ${kdy(n.objednano)}` : 'objednáno')
      : n.stav === 'doruceno' ? (n.prevzal ? `převzal ${ctx.jmeno(n.prevzal)} ${kdy(n.doruceno)}` : `doručeno ${kdy(n.doruceno)}`)
        : n.zalozil ? `přidal ${ctx.jmeno(n.zalozil)} ${kdy(n.zalozeno)}` : `z Notionu ${kdy(n.zalozeno)}`;
    return h('li', null, h('button', { class: `radek radek-tl nakup-radek ${n.stav}`, type: 'button', onclick: () => detailNakupu(ctx, n, d) },
      h('span', { class: 'nakup-ikona', 'aria-hidden': 'true' }, n.stav === 'doruceno' ? '✓' : n.stav === 'objednano' ? '📦' : n.urgentni ? '⚡' : '🛒'),
      h('div', { class: 'hlavni' },
        h('div', { class: 'nazev' }, n.co, n.kolik ? h('span', { class: 'kolik' }, n.kolik) : null),
        h('div', { class: 'vedlejsi' }, [nab ? `${nab.dodavatel}${nab.cena_kc != null ? ` · ${formatKc(nab.cena_kc)}` : ''}` : null, n.poznamka, kdo].filter(Boolean).join(' · '))),
      n.urgentni && n.stav !== 'doruceno' ? h('span', { class: 'stitek cerveny' }, 'urgentní') : null));
  };
  const kNakupu = nakup.filter((n) => n.stav === 'k_nakupu').sort((a, b) => (b.urgentni - a.urgentni) || (a.zalozeno < b.zalozeno ? 1 : -1));
  const objednano = nakup.filter((n) => n.stav === 'objednano');
  const doruceno = nakup.filter((n) => n.stav === 'doruceno').sort((a, b) => ((a.doruceno || a.zalozeno) < (b.doruceno || b.zalozeno) ? 1 : -1));
  return h('div', null,
    h('button', { class: 'tl plne velke', onclick: () => pridatDoNakupu(ctx, { dily }) }, '+ Přidat, co chybí'),
    h('div', { class: 'mezera' }),
    h('section', { class: 'karta' },
      h('h2', null, '🛒 K nákupu', h('span', { class: 'stitek' }, String(kNakupu.length))),
      kNakupu.length ? h('ul', { class: 'seznam' }, kNakupu.map(radek)) : prazdne('👍', 'Nic nechybí.')),
    objednano.length ? h('section', { class: 'karta' },
      h('h2', null, '📦 Objednáno', h('span', { class: 'stitek' }, String(objednano.length))),
      h('ul', { class: 'seznam' }, objednano.map(radek))) : null,
    doruceno.length ? h('details', { class: 'karta' },
      h('summary', null, `✓ Doručeno za posledních 60 dní (${doruceno.length})`),
      h('ul', { class: 'seznam' }, doruceno.map(radek))) : null);
}

/** Rychlé přidání do nákupního seznamu (i z úvodu „🛒 Co chybí“ a ze skladu u dílu). */
export async function pridatDoNakupu(ctx, { dily = null, dil = null } = {}) {
  const seznamDilu = dily || await ctx.data.dily().catch(() => []);
  const datalist = h('datalist', { id: 'dily-k-nakupu' }, seznamDilu.map((d) => h('option', { value: d.nazev })));
  const co = h('input', { class: 'vstup', list: 'dily-k-nakupu', value: dil?.nazev || '', placeholder: 'Co koupit…', 'aria-label': 'Co koupit', autocomplete: 'off' });
  const kolik = h('input', { class: 'vstup', value: dil ? `${cz(doplnitDil(dil))} ${dil.jednotka}` : '', placeholder: 'např. 2 ks, 5 l', 'aria-label': 'Kolik' });
  const kategorie = vyber(KATEGORIE_NAKUPU, { vybrane: ['dil'], jednaJedina: true });
  const urgentni = h('input', { type: 'checkbox', role: 'switch' });
  const poznamka = h('input', { class: 'vstup', placeholder: 'Poznámka (nepovinné)', 'aria-label': 'Poznámka' });
  const ok = await panel({
    titulek: '🛒 Co chybí?',
    podtitulek: 'Přidá se do nákupního seznamu, uvidí to všichni.',
    obsah: (zavrit) => h('div', null,
      h('div', { class: 'pole' }, co, datalist),
      h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Kolik'), kolik),
      h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Co to je'), kategorie.uzel),
      h('label', { class: 'prepinac' }, h('span', null, h('b', null, '⚡ Urgentní'), h('br'), h('span', { class: 'tlumene' }, 'Stojí kvůli tomu provoz')), urgentni),
      h('div', { class: 'pole', style: { marginTop: '10px' } }, poznamka),
      h('button', { class: 'tl plne velke', onclick: () => { if (co.value.trim()) zavrit(true); else co.classList.add('chyba'); } }, 'Přidat do nákupu')),
  });
  if (!ok) return null;
  const nazev = co.value.trim();
  const odpovida = dil || seznamDilu.find((d) => bezDiakritiky(d.nazev) === bezDiakritiky(nazev));
  try {
    await ctx.data.pridejNakup({
      stav: 'k_nakupu', co: nazev, kolik: kolik.value.trim() || null, kategorie: kategorie.hodnoty()[0] || 'dil',
      urgentni: urgentni.checked, poznamka: poznamka.value.trim() || null, dil_id: odpovida?.id || null,
    });
    toast('Přidáno do nákupu 🛒');
    ctx.obnov();
    return true;
  } catch (e) { ctx.chyba(e); return null; }
}

async function detailNakupu(ctx, n, d) {
  const nab = nejlepsiNabidka(d);
  const akce = await panel({
    titulek: n.co,
    podtitulek: [n.kolik, n.urgentni ? '⚡ urgentní' : null, KATEGORIE_NAKUPU.find(([k]) => k === n.kategorie)?.[1]].filter(Boolean).join(' · '),
    obsah: (zavrit) => h('div', null,
      n.poznamka ? h('p', { style: { marginTop: 0 } }, n.poznamka) : null,
      d ? h('a', { class: 'nakup-dil', href: `#/sklad/dily?dil=${d.id}`, onclick: () => zavrit(null) },
        `📦 Na skladě ${cz(d.skladem)} ${d.jednotka}${d.min_zasoba ? ` (min. ${cz(d.min_zasoba)})` : ''}`) : null,
      nab ? h('div', { class: 'nabidka' },
        h('b', null, nab.dodavatel, nab.preferovana ? ' ⭐' : ''),
        h('div', null, nab.nazev),
        h('div', { class: 'vedlejsi' }, [nab.cena_kc != null ? formatKc(nab.cena_kc) + (nab.baleni ? ` / ${nab.baleni} ${d.jednotka}` : '') : null,
          nab.kod ? `kód ${nab.kod}` : null, nab.lhuta ? `dodání ${nab.lhuta}` : null].filter(Boolean).join(' · ')),
        nab.odkaz ? h('a', { class: 'tl svetle plne', href: nab.odkaz, target: '_blank', rel: 'noopener', style: { marginTop: '8px' } }, 'Otevřít v e-shopu ↗') : null) : null,
      h('p', { class: 'vedlejsi nakup-podpisy' }, [
        n.zalozil ? `✍️ Přidal ${ctx.jmeno(n.zalozil)} ${kdy(n.zalozeno)}` : `✍️ Z Notionu ${kdy(n.zalozeno)}`,
        n.objednano ? `objednal ${n.objednal ? ctx.jmeno(n.objednal) : '–'} ${kdy(n.objednano)}` : null,
        n.doruceno ? `převzal ${n.prevzal ? ctx.jmeno(n.prevzal) : '–'} ${kdy(n.doruceno)}` : null].filter(Boolean).join(' · ')),
      h('div', { class: 'tlacitka' },
        n.stav === 'k_nakupu' ? h('button', { class: 'tl velke', onclick: () => zavrit('objednano') }, '📦 Objednáno') : null,
        n.stav !== 'doruceno' ? h('button', { class: 'tl velke zelene', onclick: () => zavrit('doruceno') }, '✓ Doručeno') : null,
        n.stav !== 'k_nakupu' ? h('button', { class: 'tl svetle', onclick: () => zavrit('k_nakupu') }, 'Vrátit do nákupu') : null),
      h('div', { class: 'mezera' }),
      h('div', { class: 'tlacitka' },
        n.stav !== 'doruceno' ? h('button', { class: 'tl svetle', onclick: () => zavrit('urgentni') }, n.urgentni ? 'Není urgentní' : '⚡ Urgentní') : null,
        ctx.spravce ? h('button', { class: 'tl svetle', style: { color: 'var(--cervena)' }, onclick: () => zavrit('smazat') }, 'Smazat') : null)),
  });
  try {
    if (akce === 'objednano' || akce === 'k_nakupu') await ctx.data.zmenNakup(n.id, { stav: akce });
    if (akce === 'urgentni') await ctx.data.zmenNakup(n.id, { urgentni: !n.urgentni });
    if (akce === 'smazat') {
      if (!await potvrd('Smazat z nákupu?', n.co, { ano: 'Smazat', nebezpecne: true })) return;
      await ctx.data.smazNakup(n.id);
    }
    if (akce === 'doruceno') {
      await ctx.data.zmenNakup(n.id, { stav: 'doruceno' });
      if (d) await naskladnit(ctx, d, cisloZ(n.kolik) ?? 1, `Doručeno: ${n.co}`);
    }
    if (akce) ctx.obnov();
  } catch (e) { ctx.chyba(e); }
}

/** Po doručení nabídne přičíst kusy na sklad. */
async function naskladnit(ctx, d, navrh, poznamka) {
  const pocet = h('input', { class: 'vstup velky', type: 'number', inputmode: 'decimal', min: '0', step: 'any', value: String(navrh), 'aria-label': 'Kolik přičíst na sklad' });
  const ok = await panel({
    titulek: '📦 Přičíst na sklad?',
    podtitulek: `${d.nazev} – teď ${cz(d.skladem)} ${d.jednotka}`,
    obsah: (zavrit) => h('div', null,
      h('div', { class: 'pole' }, pocet),
      h('div', { class: 'tlacitka' },
        h('button', { class: 'tl svetle velke', onclick: () => zavrit(false) }, 'Nepřičítat'),
        h('button', { class: 'tl velke zelene', onclick: () => zavrit(true) }, `Přičíst (${d.jednotka})`))),
  });
  const kolik = Number(String(pocet.value).replace(',', '.'));
  if (!ok || !(kolik > 0)) return;
  await ctx.data.skladPohyb(d.id, kolik, poznamka);
  toast(`Na skladě +${cz(kolik)} ${d.jednotka}`);
}

// =====================================================================
// Sklad dílů
// =====================================================================
function skladDilu(ctx, dily, nakup) {
  let hledat = '';
  const seznam = h('div');
  const vNakupu = (d) => nakup.some((n) => n.dil_id === d.id && n.stav !== 'doruceno');
  const dochazi = dily.filter((d) => ['doslo', 'dochazi'].includes(zasobaDilu(d)));
  const hodnota = dily.reduce((s, d) => s + (Number(d.skladem) || 0) * (cenaDilu(d) || 0), 0);

  const radek = (d) => {
    const zasoba = zasobaDilu(d);
    const [barva, text] = ZASOBA[zasoba] || [];
    const cena = cenaDilu(d);
    return h('li', null, h('button', { class: 'radek radek-tl dil-radek', type: 'button', onclick: () => detailDilu(ctx, d, nakup) },
      h('span', { class: `dil-pocet ${zasoba}` }, h('b', null, cz(d.skladem)), h('small', null, d.jednotka)),
      h('div', { class: 'hlavni' },
        h('div', { class: 'nazev' }, d.nazev),
        h('div', { class: 'vedlejsi' }, [d.min_zasoba ? `min. ${cz(d.min_zasoba)} ${d.jednotka}` : null,
          cena != null ? `${formatKc(cena)}/${d.jednotka}` : null].filter(Boolean).join(' · ')),
        h('div', { class: 'stitky' },
          text ? h('span', { class: `stitek ${barva}` }, text) : null,
          d.kriticnost === 'kriticky' ? h('span', { class: 'stitek cerveny' }, 'kritický') : null,
          d.stav && d.stav !== 'novy' ? h('span', { class: 'stitek' }, STAVY_DILU[d.stav]) : null,
          vNakupu(d) ? h('span', { class: 'stitek modry' }, 'v nákupu') : null))));
  };
  const vykresli = () => {
    const q = bezDiakritiky(hledat);
    const vybrane = dily.filter((d) => !q || bezDiakritiky(`${d.nazev} ${d.poznamka || ''} ${(d.nabidky || []).map((n) => `${n.dodavatel} ${n.kod || ''}`).join(' ')}`).includes(q));
    const skupiny = OKRUHY_DILU.map(([id, ikona, nazev]) => [ikona, nazev, vybrane.filter((d) => (d.okruh || 'ostatni') === id)]).filter(([, , x]) => x.length);
    nahrad(seznam, skupiny.length ? skupiny.map(([ikona, nazev, x]) => h('section', { class: 'karta' },
      h('h2', null, h('span', { 'aria-hidden': 'true' }, ikona), nazev, h('span', { class: 'pocet' }, String(x.length))),
      h('ul', { class: 'seznam' }, x.map(radek)))) : prazdne('🔎', 'Žádný takový díl.'));
  };
  vykresli();
  return h('div', null,
    dochazi.length ? h('section', { class: 'karta dochazi' },
      h('h2', null, '⚠️ Dochází', h('span', { class: 'stitek cerveny' }, String(dochazi.length))),
      h('ul', { class: 'seznam' }, dochazi.map((d) => h('li', { class: 'radek' },
        h('div', { class: 'hlavni' }, h('div', { class: 'nazev' }, d.nazev),
          h('div', { class: 'vedlejsi' }, `skladem ${cz(d.skladem)} ${d.jednotka}, minimum ${cz(d.min_zasoba)} ${d.jednotka}`)),
        vNakupu(d) ? h('span', { class: 'stitek modry' }, 'v nákupu ✓')
          : h('button', { class: 'tl svetle', onclick: () => pridatDoNakupu(ctx, { dily, dil: d }) }, '🛒 Do nákupu'))))) : null,
    h('p', { class: 'sklad-souhrn' }, `${dily.length} dílů · hodnota skladu ${formatKc(hodnota)}`),
    dily.length ? h('input', {
      class: 'vstup hledat', type: 'search', placeholder: '🔎 Hledat díl, dodavatele nebo kód…', 'aria-label': 'Hledat ve skladu',
      oninput: (e) => { hledat = e.target.value; vykresli(); },
    }) : null,
    dily.length ? seznam : prazdne('📦', 'Ve skladu zatím nic není.'),
    ctx.spravce ? h('button', { class: 'tl svetle plne', onclick: () => upravitDil(ctx, null) }, '+ Nový díl') : null);
}

async function detailDilu(ctx, d, nakup) {
  const historie = h('ul', { class: 'pohyby' }, h('li', { class: 'vedlejsi' }, 'Načítám…'));
  ctx.data.pohybyDilu(d.id).then((p) => nahrad(historie, p.length ? p.map((x) => h('li', null,
    h('b', { class: x.zmena < 0 ? 'minus' : 'plus' }, `${x.zmena > 0 ? '+' : '−'}${cz(Math.abs(x.zmena))}`),
    ` ${ctx.jmeno(x.zapsal)} · ${formatDatum(dnesISO(new Date(x.zapsano)))} ${formatCas(x.zapsano)}`,
    x.poznamka ? h('span', { class: 'vedlejsi' }, ` · ${x.poznamka}`) : null)) : h('li', { class: 'vedlejsi' }, 'Zatím žádný pohyb.'))).catch(() => nahrad(historie));
  const cena = cenaDilu(d);
  const [, ikona, nazevOkruhu] = okruh(d.okruh);
  const udaj = (nazev, hodnota) => (hodnota == null || hodnota === '' ? null : h('div', null, h('dt', null, nazev), h('dd', null, hodnota)));
  const vNakupu = nakup.some((n) => n.dil_id === d.id && n.stav !== 'doruceno');
  const akce = await panel({
    titulek: d.nazev,
    podtitulek: [`${ikona} ${nazevOkruhu}`, d.kriticnost ? `kritičnost: ${KRITICNOST[d.kriticnost]}` : null].filter(Boolean).join(' · '),
    obsah: (zavrit) => h('div', { class: 'dil-detail' },
      h('div', { class: `dil-stav ${zasobaDilu(d)}` },
        h('div', null, h('b', null, `${cz(d.skladem)} ${d.jednotka}`), h('span', null, d.min_zasoba ? `skladem · minimum ${cz(d.min_zasoba)}` : 'skladem')),
        h('div', { class: 'tlacitka' },
          h('button', { class: 'tl svetle', disabled: !(Number(d.skladem) > 0), onclick: () => zavrit('vzal') }, '− Vzal jsem'),
          h('button', { class: 'tl svetle', onclick: () => zavrit('pridal') }, '+ Přibylo'))),
      h('dl', { class: 'udaje' },
        udaj('Cena', cena != null ? `${formatKc(cena)} / ${d.jednotka}` : null),
        udaj('Hodnota na skladě', cena != null ? formatKc(cena * (Number(d.skladem) || 0)) : null),
        udaj('Stav', d.stav ? STAVY_DILU[d.stav] : null),
        udaj('Původ', d.puvod ? (d.puvod === 'original' ? 'originál' : 'druhovýroba') : null),
        udaj('Poslední výměna', d.posledni_vymena ? formatDatum(d.posledni_vymena, true) : null)),
      d.poznamka ? h('p', { class: 'poznamka-dilu' }, d.poznamka) : null,
      d.nabidky?.length ? h('div', null, h('h3', null, 'Kde koupit'),
        [...d.nabidky].sort((a, b) => pref(b) - pref(a)).map((n) => h('div', { class: `nabidka${n.preferovana ? ' preferovana' : ''}` },
          h('b', null, n.dodavatel || 'Dodavatel?', n.preferovana ? ' ⭐' : ''),
          h('div', null, n.nazev),
          h('div', { class: 'vedlejsi' }, [n.cena_kc != null ? formatKc(n.cena_kc) + (n.baleni ? ` za ${n.baleni} ${d.jednotka} (${formatKc(n.cena_kc / n.baleni)}/${d.jednotka})` : '') : null,
            n.kod ? `kód ${n.kod}` : null, n.lhuta ? `dodání ${n.lhuta}` : null, n.poznamka].filter(Boolean).join(' · ')),
          n.odkaz ? h('a', { href: n.odkaz, target: '_blank', rel: 'noopener' }, 'Otevřít ↗') : null))) : null,
      h('h3', null, 'Pohyby'),
      historie,
      h('div', { class: 'mezera' }),
      h('div', { class: 'tlacitka' },
        vNakupu ? h('span', { class: 'stitek modry' }, '🛒 už je v nákupu') : h('button', { class: 'tl plne', onclick: () => zavrit('nakup') }, '🛒 Do nákupu'),
        ctx.spravce ? h('button', { class: 'tl svetle', onclick: () => zavrit('upravit') }, 'Upravit díl') : null)),
  });
  try {
    if (akce === 'vzal' || akce === 'pridal') await pohyb(ctx, d, akce === 'vzal' ? -1 : 1);
    if (akce === 'nakup') await pridatDoNakupu(ctx, { dil: d });
    if (akce === 'upravit') await upravitDil(ctx, d);
  } catch (e) { ctx.chyba(e); }
}

async function pohyb(ctx, d, smer) {
  const pocet = h('input', { class: 'vstup velky', type: 'number', inputmode: 'decimal', min: '0', step: 'any', value: '1', 'aria-label': 'Kolik' });
  const poznamka = h('input', { class: 'vstup', placeholder: smer < 0 ? 'Na co (např. výměna Box 2)' : 'Odkud (např. nákup CWP)', 'aria-label': 'Poznámka' });
  const ok = await panel({
    titulek: smer < 0 ? `− Vzal jsem: ${d.nazev}` : `+ Přibylo: ${d.nazev}`,
    podtitulek: `Teď skladem ${cz(d.skladem)} ${d.jednotka}`,
    obsah: (zavrit) => h('div', null,
      h('div', { class: 'pole' }, pocet), h('div', { class: 'pole' }, poznamka),
      h('button', { class: `tl velke plne ${smer < 0 ? '' : 'zelene'}`, onclick: () => zavrit(true) }, `Zapsat (${d.jednotka})`)),
  });
  const kolik = Number(String(pocet.value).replace(',', '.'));
  if (!ok || !(kolik > 0)) return;
  const v = await ctx.data.skladPohyb(d.id, smer * kolik, poznamka.value.trim() || null);
  toast(v?.vFronte ? 'Zapsáno – odešle se, až bude signál.' : `Skladem ${smer < 0 ? '−' : '+'}${cz(kolik)} ${d.jednotka}`);
  ctx.obnov();
}

async function upravitDil(ctx, d) {
  const vstup = (klic, typ = 'text', extra = {}) => h('input', { class: 'vstup', type: typ, value: d?.[klic] ?? '', ...extra });
  const nazev = vstup('nazev', 'text', { 'aria-label': 'Název dílu' });
  const okruhVyber = h('select', { class: 'vstup', 'aria-label': 'Okruh' }, OKRUHY_DILU.map(([id, ik, n]) => h('option', { value: id, selected: (d?.okruh || 'ostatni') === id }, `${ik} ${n}`)));
  const jednotka = vyber([['ks', 'ks'], ['m', 'm'], ['l', 'l'], ['kg', 'kg']], { vybrane: [d?.jednotka || 'ks'], jednaJedina: true });
  const skladem = vstup('skladem', 'number', { inputmode: 'decimal', min: '0', step: 'any', 'aria-label': 'Skladem', disabled: Boolean(d) });
  const min = vstup('min_zasoba', 'number', { inputmode: 'decimal', min: '0', step: 'any', 'aria-label': 'Minimální zásoba' });
  const cena = vstup('cena_kc', 'number', { inputmode: 'decimal', min: '0', step: 'any', 'aria-label': 'Cena za jednotku' });
  const kriticnost = h('select', { class: 'vstup', 'aria-label': 'Kritičnost' },
    h('option', { value: '' }, '–'), Object.entries(KRITICNOST).map(([k, v]) => h('option', { value: k, selected: d?.kriticnost === k }, v)));
  const stav = h('select', { class: 'vstup', 'aria-label': 'Stav' },
    h('option', { value: '' }, '–'), Object.entries(STAVY_DILU).map(([k, v]) => h('option', { value: k, selected: d?.stav === k }, v)));
  const poznamka = h('textarea', { class: 'vstup', 'aria-label': 'Poznámka', value: d?.poznamka || '' });
  const pole = (popis, uzel, napoveda) => h('div', { class: 'pole' }, h('div', { class: 'label' }, popis), uzel, napoveda ? h('div', { class: 'napoveda' }, napoveda) : null);
  const ok = await panel({
    titulek: d ? 'Upravit díl' : 'Nový díl',
    obsah: (zavrit) => h('div', null,
      pole('Název *', nazev), pole('Okruh', okruhVyber), pole('Jednotka', jednotka.uzel),
      pole('Skladem', skladem, d ? 'Počet se mění tlačítky „Vzal jsem“ a „Přibylo“, aby byl vidět každý pohyb.' : null),
      pole('Minimální zásoba', min, 'Pod tímhle počtem díl svítí jako „dochází“.'),
      pole('Cena za jednotku (Kč)', cena), pole('Kritičnost', kriticnost), pole('Stav', stav), pole('Poznámka', poznamka),
      h('button', { class: 'tl plne velke', onclick: () => { if (nazev.value.trim()) zavrit(true); else nazev.classList.add('chyba'); } }, 'Uložit')),
  });
  if (!ok) return;
  const cislo = (i) => (i.value === '' ? null : Number(String(i.value).replace(',', '.')));
  try {
    await ctx.data.ulozDil({
      ...(d?.id ? { id: d.id } : { skladem: cislo(skladem) || 0, nabidky: [] }),
      nazev: nazev.value.trim(), okruh: okruhVyber.value, jednotka: jednotka.hodnoty()[0] || 'ks',
      min_zasoba: cislo(min), cena_kc: cislo(cena), kriticnost: kriticnost.value || null, stav: stav.value || null,
      poznamka: poznamka.value.trim() || null,
    });
    toast('Uloženo');
    ctx.obnov();
  } catch (e) { ctx.chyba(e); }
}
