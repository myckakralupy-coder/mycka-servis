// Upravit docházku komukoli (Michal 23. 12. 2026: „Potřebuju ještě mít možnost přepisovat ostatním docházku“).
// Jen správce: vybere člověka a den, časy přepíše rovnou v políčkách, přidá nebo smaže úsek, zapíše příchod nebo odchod
// za někoho a doplní chybějící odchody – i staré, které v přehledu měsíce nejsou vidět. Co smí, hlídá databáze (db/018):
// správce cokoli komukoli, každá změna jde do záznamu změn a u úseku zůstane „upraveno“.
import { h, nahrad, potvrd, toast, vyber } from '../ui.js';
import {
  casPole, chybiOdchod, dnesniUseky, formatCas, formatDatum, formatHodiny, minutyUseku, nazevDne, okamzikVPraze, pridejDny,
  probihajiciUsek, zmenyDne,
} from '../logika.js';
import { hlavicka, obrazovka, pruhUkazky } from './spolecne.js';
import { obrazovkaDochazka, rozsah, upravUsek } from './dochazka.js';
import { zaznamZmen } from './zmeny_dochazky.js';

const DLOUHY_USEK_MIN = 14 * 60;   // delší úsek je spíš překlep (odchod po půlnoci) – appka se zeptá
const JE_DEN = /^\d{4}-\d{2}-\d{2}$/;

/** Kdo chodí do práce: aktivní lidé kromě nahlížejících, podle jména. */
export const lideDochazky = (ctx) => ctx.zaklad.osoby.filter((o) => o.aktivni !== false && o.role !== 'nahled')
  .sort((a, b) => a.jmeno.localeCompare(b.jmeno, 'cs'));

/** Adresa úpravy: konkrétní člověk a den. */
export const adresaUpravy = (osobaId = '', den = '') => {
  const q = new URLSearchParams();
  if (osobaId) q.set('osoba', osobaId);
  if (den) q.set('den', den);
  return `#/dochazka/upravit${q.toString() ? `?${q}` : ''}`;
};

/** Chybějící odchody po lidech (úsek, který právě běží, nechybí). Nejstarší první. */
export function chybejiciOdchody(ctx, useky) {
  const poLidech = new Map();
  for (const u of useky || []) poLidech.set(u.osoba_id, [...(poLidech.get(u.osoba_id) || []), u]);
  return [...poLidech.values()].flatMap((jeho) => chybiOdchod(jeho, { dnes: ctx.dnes })).sort((a, b) => (a.prichod < b.prichod ? -1 : 1));
}

/** Karta „Chybí odchod“ s tlačítkem Doplnit; když nikomu nechybí, nic. */
export function kartaChybejicich(ctx, chybi) {
  if (!chybi.length) return null;
  return h('section', { class: 'karta chybi-odchod' },
    h('h2', null, '⚠️ Chybí odchod', h('span', { class: 'stitek cerveny' }, String(chybi.length))),
    h('p', { class: 'popis' }, 'Bez odchodu se úsek počítá jako 0 h. Doplň, kdy odešli.'),
    h('ul', { class: 'seznam' }, chybi.map((u) => h('li', null, h('div', { class: 'radek' },
      h('div', { class: 'hlavni' },
        h('div', { class: 'nazev' }, ctx.jmeno(u.osoba_id)),
        h('div', { class: 'vedlejsi' }, `${nazevDne(u.den)} ${formatDatum(u.den, u.den.slice(0, 4) !== ctx.dnes.slice(0, 4))} · příchod ${formatCas(u.prichod)}`)),
      h('button', { class: 'tl svetle', type: 'button', onclick: () => upravUsek(ctx, { den: u.den, osobaId: u.osoba_id, u, jenOdchod: true }) }, 'Doplnit'))))));
}

/** Co dnes kdo: „v práci od 8:00“, „7:30 – 11:45, 12:10 – 15:00“, „dnes nic“. */
export function stavCloveka(useky, dnes) {
  const dnesni = dnesniUseky(useky, dnes);
  const bezi = probihajiciUsek(dnesni, { dnes });
  return { bezi, text: dnesni.length ? dnesni.map(rozsah).join(', ') : 'dnes nic', minut: minutyUseku(dnesni, { dnes }) };
}

/** Karta na Docházce správce: kdo je dnes v práci a ✎ u každého. */
export function kartaOstatnich(ctx, useky) {
  return h('section', { class: 'karta ostatni-dnes' },
    h('h2', null, '👥 Ostatní dnes'),
    h('ul', { class: 'seznam' }, lideDochazky(ctx).filter((o) => o.id !== ctx.ja.id).map((o) => {
      const s = stavCloveka(useky.filter((u) => u.osoba_id === o.id), ctx.dnes);
      return h('li', null, h('div', { class: 'radek' },
        h('a', { class: 'hlavni karta-odkaz', href: `#/dochazka/${o.id}` },
          h('div', { class: 'nazev' }, o.jmeno, s.bezi ? h('span', { class: 'stitek zeleny' }, 'v práci') : null),
          h('div', { class: 'vedlejsi' }, s.text, s.minut ? ` · ${formatHodiny(s.minut)}` : '')),
        h('a', { class: 'tl svetle', href: adresaUpravy(o.id, ctx.dnes), 'aria-label': `Upravit docházku: ${o.jmeno}` }, '✎ Upravit')));
    })),
    h('a', { class: 'tl svetle plne', href: '#/dochazka/vsichni', style: { marginTop: '12px' } }, 'Výplaty a celý měsíc ›'));
}

export async function obrazovkaUpravDochazku(ctx) {
  if (!ctx.spravce) return obrazovkaDochazka(ctx);
  const lide = lideDochazky(ctx);
  const q = ctx.parametry();
  const stav = {
    osoba: ctx.zaklad.osoby.some((o) => o.id === q.get('osoba')) ? q.get('osoba') : '',
    den: JE_DEN.test(q.get('den') || '') && q.get('den') <= ctx.dnes ? q.get('den') : ctx.dnes,
  };
  // Vypnutý člověk (odkaz ze staršího období) se mezi volby přidá, ať jde opravit i jeho docházka.
  if (stav.osoba && !lide.some((o) => o.id === stav.osoba)) lide.push(ctx.zaklad.osoby.find((o) => o.id === stav.osoba));
  const chybi = chybejiciOdchody(ctx, await ctx.data.dochazkaBezOdchodu().catch(() => []));

  const volba = h('section', { class: 'karta uprava-volba' });
  const telo = h('div');
  let rozdelano = () => false;
  let poradi = 0;

  /** Přepne člověka nebo den; rozepsané časy nezahodí bez zeptání. */
  const prepni = async (zmena) => {
    if (rozdelano() && !await potvrd('Zahodit rozepsané změny?', 'Časy, které jsi přepsal/a, ještě nejsou uložené.', { ano: 'Zahodit', nebezpecne: true })) {
      vykresliVolbu();
      return;
    }
    Object.assign(stav, zmena);
    history.replaceState(history.state, '', adresaUpravy(stav.osoba, stav.den));
    vykresliVolbu();
    await vykresliDen();
  };

  // Políčko s datem zůstává pořád stejné, jinak by se při psaní data na počítači po každém čísle ztratil kurzor.
  const komu = h('div');
  const popisDne = h('div', { class: 'uprava-den-popis' });
  const datum = h('input', { class: 'vstup', type: 'date', max: ctx.dnes, 'aria-label': 'Den' });
  datum.addEventListener('change', () => { if (JE_DEN.test(datum.value) && datum.value <= ctx.dnes && datum.value !== stav.den) prepni({ den: datum.value }); });
  const dalsi = h('button', { type: 'button', class: 'tl svetle', 'aria-label': 'Další den', onclick: () => prepni({ den: pridejDny(stav.den, 1) }) }, '›');
  volba.append(
    h('div', { class: 'label' }, 'Komu'), komu,
    h('div', { class: 'label', style: { marginTop: '14px' } }, 'Den'),
    h('div', { class: 'uprava-den' },
      h('button', { type: 'button', class: 'tl svetle', 'aria-label': 'Předchozí den', onclick: () => prepni({ den: pridejDny(stav.den, -1) }) }, '‹'), datum, dalsi),
    popisDne);
  function vykresliVolbu() {
    const kdo = vyber(lide.map((o) => [o.id, o.jmeno]), { vybrane: [stav.osoba], jednaJedina: true });
    kdo.uzel.addEventListener('change', () => prepni({ osoba: kdo.hodnoty()[0] || '' }));
    nahrad(komu, kdo.uzel);
    if (datum.value !== stav.den) datum.value = stav.den;
    dalsi.disabled = stav.den >= ctx.dnes;
    nahrad(popisDne, `${nazevDne(stav.den)} ${formatDatum(stav.den, true)}`,
      stav.den === ctx.dnes ? h('b', null, ' · dnes') : h('button', { type: 'button', class: 'odkaz-jmeno', onclick: () => prepni({ den: ctx.dnes }) }, 'zpět na dnešek'));
  }

  async function vykresliDen() {
    const moje = ++poradi;
    let useky;
    let zmeny = [];
    try {
      // Od včerejška: úsek přes půlnoc patří dni, kdy začal, a dnes ještě může běžet.
      [useky, zmeny] = await Promise.all([
        ctx.data.dochazka({ od: pridejDny(stav.den, -1), do_: stav.den }),
        stav.osoba ? ctx.data.zmenyDochazky({ osoba_id: stav.osoba, od: pridejDny(ctx.dnes, -60) }).catch(() => []) : [],
      ]);
    } catch (e) {
      if (moje === poradi) { rozdelano = () => false; nahrad(telo, h('div', { class: 'pruh chyba' }, e.message)); }
      return;
    }
    if (moje !== poradi) return;
    const dne = (id) => {
      const jeho = useky.filter((u) => u.osoba_id === id);
      return stav.den === ctx.dnes ? dnesniUseky(jeho, ctx.dnes) : jeho.filter((u) => u.den === stav.den).sort((a, b) => Date.parse(a.prichod) - Date.parse(b.prichod));
    };
    const editor = stav.osoba ? kartaDne(ctx, { osobaId: stav.osoba, den: stav.den, useky: dne(stav.osoba), zmeny }) : null;
    rozdelano = editor ? editor.rozdelano : () => false;
    const kdoByl = lide.filter((o) => o.id !== stav.osoba && dne(o.id).length);
    nahrad(telo,
      editor ? editor.uzel : h('p', { class: 'pruh info' }, 'Vyber člověka a ukážou se jeho časy.'),
      kdoByl.length || !stav.osoba ? h('section', { class: 'karta' },
        h('h2', null, stav.osoba ? 'Kdo další ten den byl' : 'Kdo ten den byl'),
        kdoByl.length ? h('ul', { class: 'seznam' }, kdoByl.map((o) => h('li', null,
          h('button', { type: 'button', class: 'radek radek-tl', onclick: () => prepni({ osoba: o.id }) },
            h('div', { class: 'hlavni' },
              h('div', { class: 'nazev' }, o.jmeno),
              h('div', { class: 'vedlejsi' }, dne(o.id).map(rozsah).join(', '))),
            h('span', { class: 'sipka-odkaz', 'aria-hidden': 'true' }, '›')))))
          : h('p', { class: 'tlumene' }, 'Ten den v docházce nikdo není.')) : null,
      stav.osoba ? zaznamZmen(ctx, zmeny, { obdobi: 'za 60 dní' }) : null,
      stav.osoba ? h('a', { class: 'tl svetle plne', style: { marginBottom: '10px' }, href: `#/dochazka/${stav.osoba}` }, `${ctx.jmeno(stav.osoba)}: výplata a zálohy ›`) : null);
  }

  vykresliVolbu();
  await vykresliDen();
  return h('div', null,
    hlavicka(ctx, 'Upravit docházku', { pod: 'komukoli, i zpětně', zpet: '/dochazka' }),
    obrazovka(pruhUkazky(ctx), volba, telo, kartaChybejicich(ctx, chybi)));
}

/**
 * Úseky jednoho člověka za den v políčkách. Vrací { uzel, rozdelano() }.
 * Uložení jde po úsecích: napřed smazané, pak upravené a přidané; co by se křížilo s ještě neuloženou změnou, zkusí se znovu.
 */
function kartaDne(ctx, { osobaId, den, useky, zmeny }) {
  const jmeno = ctx.jmeno(osobaId);
  const dnes = den === ctx.dnes;
  const novyRadek = () => ({ u: null, den, prichod: '', odchod: '', smazat: false });
  const radky = useky.map((u) => ({ u, den: u.den, prichod: casPole(u.prichod), odchod: casPole(u.odchod), smazat: false }));
  if (!radky.length) radky.push(novyRadek());

  const uzel = h('section', { class: 'karta uprava-dne' });
  const seznam = h('div', { class: 'uprava-radky' });
  const soucet = h('span', { class: 'stitek' });
  const duvod = h('input', { class: 'vstup', type: 'text', maxlength: 300, placeholder: 'Např. zapomněl ťuknout odchod', 'aria-label': 'Poznámka ke změně' });
  const chyba = h('div', { class: 'chyba-text', role: 'alert' });
  const ulozit = h('button', { class: 'tl plne velke', type: 'button', onclick: () => uloz() }, 'Uložit');

  const delka = (r) => {
    if (r.smazat || !r.prichod || !r.odchod) return null;
    const p = Date.parse(okamzikVPraze(r.den, r.prichod));
    let o = Date.parse(okamzikVPraze(r.den, r.odchod));
    if (o <= p) o = Date.parse(okamzikVPraze(pridejDny(r.den, 1), r.odchod));
    return (o - p) / 60000;
  };
  const aktualizuj = () => {
    const v = zmenyDne(radky, { dnes: ctx.dnes });
    const n = v.zmeny?.length || 0;
    ulozit.disabled = !v.chyba && !n;
    ulozit.textContent = n > 1 ? `Uložit ${n} ${n < 5 ? 'změny' : 'změn'}` : 'Uložit';
    chyba.textContent = '';
    soucet.textContent = formatHodiny(radky.reduce((s, r) => s + (delka(r) || 0), 0));
  };

  function vykresliRadky() {
    nahrad(seznam, radky.map((r) => {
      const { u } = r;
      const info = h('span', { class: 'uprava-delka' });
      const ukazDelku = () => { const m = delka(r); info.textContent = m == null ? (u && !u.odchod && !r.odchod && !r.smazat ? (u.den < ctx.dnes ? 'bez odchodu' : 'právě v práci') : '') : formatHodiny(m); };
      const policko = (klic, popis) => {
        const vstup = h('input', { class: 'vstup', type: 'time', value: r[klic], disabled: r.smazat, 'aria-label': `${popis}, ${jmeno}` });
        vstup.addEventListener('input', () => { r[klic] = vstup.value; ukazDelku(); aktualizuj(); });
        return h('label', null, h('span', null, popis), vstup);
      };
      ukazDelku();
      return h('div', { class: `uprava-radek${r.smazat ? ' smazat' : ''}${u && !u.odchod && u.den < ctx.dnes ? ' chybi' : ''}` },
        policko('prichod', 'Příchod'), policko('odchod', 'Odchod'),
        h('button', {
          type: 'button', class: 'uprava-smazat', 'aria-label': r.smazat ? 'Nemazat úsek' : 'Smazat úsek', title: r.smazat ? 'Nemazat' : 'Smazat',
          onclick: () => {
            if (u) r.smazat = !r.smazat;
            else { radky.splice(radky.indexOf(r), 1); if (!radky.length) radky.push(novyRadek()); }
            vykresliRadky();
            aktualizuj();
          },
        }, r.smazat ? '↩' : '✕'),
        h('div', { class: 'uprava-info' }, r.smazat ? h('b', null, 'smaže se') : info,
          r.den !== den ? h('span', { class: 'stitek' }, `od ${nazevDne(r.den)}`) : null,
          u?.rucne_upraveno ? h('span', { class: 'stitek oranzovy' }, 'upraveno') : null,
          u?.vyplaceno ? h('span', { class: 'stitek zeleny' }, 'vyplaceno') : null,
          u && !r.smazat ? h('button', { type: 'button', class: 'odkaz-jmeno', onclick: () => upravUsek(ctx, { den: u.den, osobaId, u, zmeny }) }, 'změnit den') : null));
    }));
  }

  async function uloz() {
    const v = zmenyDne(radky, { dnes: ctx.dnes });
    if (v.chyba) { chyba.textContent = v.chyba; seznam.children[v.radek]?.querySelector('input')?.focus(); return; }
    if (!v.zmeny.length) return;
    if (v.zmeny.some((z) => z.u?.vyplaceno)
      && !await potvrd('Už je to vyplacené', `${jmeno} má tenhle den vyplacený. Změnou se přepočítá i vyplacené období. Přepsat?`, { ano: 'Přepsat' })) return;
    if (v.nejdelsi > DLOUHY_USEK_MIN
      && !await potvrd(`Opravdu ${formatHodiny(v.nejdelsi)}?`, 'Odchod je dřív než příchod, takže se počítá až druhý den. Zkontroluj časy.', { ano: 'Ano, uložit' })) return;
    ulozit.disabled = true;
    const proc = duvod.value.trim() || null;
    const RADOVE = { smazat: 0, upravit: 1, pridat: 2 };
    let zbyva = [...v.zmeny].sort((a, b) => RADOVE[a.akce] - RADOVE[b.akce]);
    let ulozeno = 0;
    try {
      while (zbyva.length) {
        const znovu = [];
        let kriz = null;
        for (const z of zbyva) {
          try {
            if (z.akce === 'smazat') await ctx.data.dochazkaSmaz({ id: z.u.id, duvod: proc });
            else if (z.akce === 'upravit') await ctx.data.dochazkaUprav({ id: z.u.id, prichod: z.prichod, odchod: z.odchod, duvod: proc });
            else await ctx.data.dochazkaPridej({ osoba_id: osobaId, prichod: z.prichod, odchod: z.odchod, duvod: proc });
            ulozeno += 1;
          } catch (e) {
            if (!/kříží/.test(e.message)) throw e;
            znovu.push(z);
            kriz = e;
          }
        }
        if (znovu.length === zbyva.length) throw kriz;
        zbyva = znovu;
      }
      toast(`${jmeno}: uloženo ✓`);
      ctx.obnov();
    } catch (e) {
      ctx.chyba(e);
      if (ulozeno) ctx.obnov();   // část už v databázi je: ukázat, jak to je doopravdy
      else ulozit.disabled = false;
    }
  }

  /** Příchod nebo odchod za člověka, který si zapomněl ťuknout a právě přišel nebo odchází. */
  async function zapisTed() {
    if (rozdelano()) { chyba.textContent = 'Nejdřív ulož rozepsané změny.'; return; }
    const bezi = probihajiciUsek(useky, { dnes: ctx.dnes });
    const ted = new Date().toISOString();
    try {
      if (bezi) await ctx.data.dochazkaUprav({ id: bezi.id, prichod: bezi.prichod, odchod: ted, duvod: duvod.value.trim() || null });
      else await ctx.data.dochazkaPridej({ osoba_id: osobaId, prichod: ted, odchod: null, duvod: duvod.value.trim() || null });
      toast(`${jmeno}: ${bezi ? 'odchod' : 'příchod'} v ${formatCas(ted)} ✓`);
      ctx.obnov();
    } catch (e) { ctx.chyba(e); }
  }
  const rozdelano = () => { const v = zmenyDne(radky, { dnes: ctx.dnes }); return Boolean(v.chyba || v.zmeny.length); };

  vykresliRadky();
  aktualizuj();
  nahrad(uzel,
    h('div', { class: 'uprava-hlava' }, h('h2', null, jmeno), soucet),
    seznam,
    h('div', { class: 'tlacitka', style: { margin: '10px 0 14px' } },
      h('button', { type: 'button', class: 'tl svetle', onclick: () => { radky.push(novyRadek()); vykresliRadky(); aktualizuj(); seznam.lastElementChild.querySelector('input').focus(); } }, '+ Další úsek'),
      dnes ? h('button', { type: 'button', class: 'tl svetle', onclick: zapisTed }, probihajiciUsek(useky, { dnes: ctx.dnes }) ? 'Odchod teď' : 'Příchod teď') : null),
    h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Poznámka (nepovinné)'), duvod),
    chyba, ulozit);
  return { uzel, rozdelano };
}
