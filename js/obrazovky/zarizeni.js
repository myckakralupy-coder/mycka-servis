// Katalog zařízení (Michal 12. 12., převzato z Notionu „Zařízení“): co na myčce je – výrobce, model,
// výrobní číslo, parametry a kde to stojí. Číst může celý tým (a nahlížející se servisem), upravovat správce.
import { h, panel, potvrd, toast, prazdne, vyber, nahrad, fotky } from '../ui.js';
import { hlavicka, obrazovka, pruhUkazky, nahledFotek, nahrajFotkyBezpecne } from './spolecne.js';
import { OKRUHY_ZARIZENI, MISTA_ZARIZENI } from '../vychozi.js';
import { bezDiakritiky } from '../logika.js';

const okruh = (id) => OKRUHY_ZARIZENI.find(([k]) => k === id) || OKRUHY_ZARIZENI[OKRUHY_ZARIZENI.length - 1];
const nazevMista = (id) => MISTA_ZARIZENI.find(([k]) => k === id)?.[1] || id;
const mistaText = (z) => (z.mista || []).map(nazevMista).join(', ');

export async function obrazovkaZarizeni(ctx) {
  const zarizeni = await ctx.data.zarizeni();
  let hledat = '';
  let misto = '';
  const seznam = h('div');
  const otevrit = ctx.parametry().get('id');
  if (otevrit) {
    const z = zarizeni.find((x) => x.id === otevrit);
    if (z) setTimeout(() => detailZarizeni(ctx, z), 50);
  }

  const radek = (z) => h('li', null, h('button', { class: 'radek radek-tl', type: 'button', onclick: () => detailZarizeni(ctx, z) },
    h('div', { class: 'hlavni' },
      h('div', { class: 'nazev' }, z.nazev),
      h('div', { class: 'vedlejsi' }, [[z.vyrobce, z.model].filter(Boolean).join(' '), mistaText(z)].filter(Boolean).join(' · ')),
      z.overit || z.fotky?.length ? h('div', { class: 'stitky' },
        z.overit ? h('span', { class: 'stitek oranzovy' }, 'ověřit na štítku') : null,
        z.fotky?.length ? h('span', { class: 'stitek' }, `📷 ${z.fotky.length}`) : null) : null)));

  const vykresli = () => {
    const q = bezDiakritiky(hledat);
    const vybrane = zarizeni.filter((z) => (!misto || (misto === 'nikde' ? !(z.mista || []).length : (z.mista || []).includes(misto)))
      && (!q || bezDiakritiky([z.nazev, z.vyrobce, z.model, z.vyrobni_cislo, z.parametry, z.poznamka, mistaText(z)].filter(Boolean).join(' ')).includes(q)));
    const skupiny = OKRUHY_ZARIZENI.map(([id, ikona, nazev]) => [ikona, nazev, vybrane.filter((z) => (z.okruh || 'ostatni') === id)]).filter(([, , x]) => x.length);
    nahrad(seznam, skupiny.length ? skupiny.map(([ikona, nazev, x]) => h('section', { class: 'karta' },
      h('h2', null, h('span', { 'aria-hidden': 'true' }, ikona), nazev, h('span', { class: 'pocet' }, String(x.length))),
      h('ul', { class: 'seznam' }, x.map(radek)))) : prazdne('🔎', 'Nic takového v katalogu není.'));
  };
  vykresli();
  const overit = zarizeni.filter((z) => z.overit).length;
  const mistaVyber = h('select', { class: 'vstup', 'aria-label': 'Kde', onchange: (e) => { misto = e.target.value; vykresli(); } },
    h('option', { value: '' }, '📍 Všude'), MISTA_ZARIZENI.map(([id, n]) => h('option', { value: id }, n)), h('option', { value: 'nikde' }, 'Nepřiřazené'));

  return h('div', null,
    hlavicka(ctx, 'Katalog zařízení', { zpet: '/vice' }),
    obrazovka(
      pruhUkazky(ctx),
      zarizeni.length ? h('p', { class: 'sklad-souhrn' }, `${zarizeni.length} zařízení`,
        overit ? ` · ${overit} ${overit === 1 ? 'údaj' : overit < 5 ? 'údaje' : 'údajů'} ověřit na štítku` : '') : null,
      zarizeni.length ? h('div', { class: 'filtr-zarizeni' },
        h('input', { class: 'vstup hledat', type: 'search', placeholder: '🔎 Název, výrobce, číslo…', 'aria-label': 'Hledat v katalogu',
          oninput: (e) => { hledat = e.target.value; vykresli(); } }),
        mistaVyber) : null,
      zarizeni.length ? seznam : prazdne('🔧', 'Katalog je zatím prázdný.'),
      ctx.spravce ? h('button', { class: 'tl svetle plne', onclick: () => upravitZarizeni(ctx, null) }, '+ Nové zařízení') : null));
}

async function detailZarizeni(ctx, z) {
  const [, ikona, nazevOkruhu] = okruh(z.okruh);
  const udaj = (nazev, hodnota) => (hodnota == null || hodnota === '' ? null : h('div', null, h('dt', null, nazev), h('dd', null, hodnota)));
  const akce = await panel({
    titulek: z.nazev,
    podtitulek: `${ikona} ${nazevOkruhu}`,
    obsah: (zavrit) => h('div', { class: 'dil-detail' },
      z.overit ? h('p', { class: 'upozorneni-radek' }, '⚠️ Údaje je potřeba ověřit na štítku – vyfoť ho, až budeš u toho.') : null,
      h('dl', { class: 'udaje' },
        udaj('Výrobce', z.vyrobce), udaj('Model / typ', z.model), udaj('Výrobní číslo', z.vyrobni_cislo),
        udaj('Parametry', z.parametry), udaj('Rok', z.rok), udaj('Kde', mistaText(z) || 'nepřiřazeno')),
      z.poznamka ? h('p', { class: 'poznamka-dilu' }, z.poznamka) : null,
      nahledFotek(ctx, z.fotky, `Fotka: ${z.nazev}`),
      ctx.spravce ? h('div', { class: 'tlacitka', style: { marginTop: '12px' } },
        h('button', { class: 'tl plne', onclick: () => zavrit('upravit') }, 'Upravit'),
        h('button', { class: 'tl svetle', style: { color: 'var(--cervena)' }, onclick: () => zavrit('smazat') }, 'Vyřadit')) : null),
  });
  try {
    if (akce === 'upravit') await upravitZarizeni(ctx, z);
    if (akce === 'smazat') {
      if (!await potvrd('Vyřadit z katalogu?', `${z.nazev} zmizí ze seznamu (v databázi zůstane).`, { ano: 'Vyřadit', nebezpecne: true })) return;
      await ctx.data.smazZarizeni(z.id);
      toast('Vyřazeno');
      ctx.obnov();
    }
  } catch (e) { ctx.chyba(e); }
}

async function upravitZarizeni(ctx, z) {
  const vstup = (klic, popis) => h('input', { class: 'vstup', value: z?.[klic] ?? '', 'aria-label': popis });
  const nazev = vstup('nazev', 'Název');
  const okruhVyber = h('select', { class: 'vstup', 'aria-label': 'Okruh' },
    OKRUHY_ZARIZENI.map(([id, ik, n]) => h('option', { value: id, selected: (z?.okruh || 'ostatni') === id }, `${ik} ${n}`)));
  const vyrobce = vstup('vyrobce', 'Výrobce');
  const model = vstup('model', 'Model nebo typ');
  const cislo = vstup('vyrobni_cislo', 'Výrobní číslo');
  const parametry = h('textarea', { class: 'vstup', 'aria-label': 'Parametry', value: z?.parametry || '' });
  const rok = vstup('rok', 'Rok výroby nebo instalace');
  const mista = vyber(MISTA_ZARIZENI, { vybrane: z?.mista || [] });
  const overit = h('input', { type: 'checkbox', role: 'switch', checked: Boolean(z?.overit) });
  const poznamka = h('textarea', { class: 'vstup', 'aria-label': 'Poznámka', value: z?.poznamka || '' });
  const foto = fotky({ popis: 'Vyfotit štítek', galerie: true });
  const pole = (popis, uzel) => h('div', { class: 'pole' }, h('div', { class: 'label' }, popis), uzel);
  const ok = await panel({
    titulek: z ? 'Upravit zařízení' : 'Nové zařízení',
    obsah: (zavrit) => h('div', null,
      pole('Název *', nazev), pole('Okruh', okruhVyber), pole('Výrobce', vyrobce), pole('Model / typ', model),
      pole('Výrobní číslo', cislo), pole('Parametry', parametry), pole('Rok', rok), pole('Kde je', mista.uzel),
      h('label', { class: 'prepinac' }, h('span', null, h('b', null, 'Ověřit na štítku'), h('br'), h('span', { class: 'tlumene' }, 'Údaje nejsou jisté')), overit),
      pole('Poznámka', poznamka), pole('Fotky (štítek, celé zařízení)', foto.uzel),
      h('button', { class: 'tl plne velke', onclick: () => { if (nazev.value.trim()) zavrit(true); else nazev.classList.add('chyba'); } }, 'Uložit')),
  });
  if (!ok) return;
  const text = (i) => i.value.trim() || null;
  try {
    const nove = await nahrajFotkyBezpecne(ctx, foto.soubory(), 'zarizeni');
    await ctx.data.ulozZarizeni({
      ...(z?.id ? { id: z.id, poradi: z.poradi ?? 0, aktivni: true, notion_id: z.notion_id ?? null } : { poradi: 0, aktivni: true }),
      nazev: nazev.value.trim(), okruh: okruhVyber.value, vyrobce: text(vyrobce), model: text(model), vyrobni_cislo: text(cislo),
      parametry: text(parametry), rok: text(rok), mista: mista.hodnoty(), overit: overit.checked, poznamka: text(poznamka),
      fotky: [...(z?.fotky || []), ...nove],
    });
    toast('Uloženo');
    ctx.obnov();
  } catch (e) { ctx.chyba(e); }
}
