// Návody: postupy po krocích s fotkami (z Notionu). Fotky se otevřou přes celou obrazovku, listuje se tažením.
// Správce je upravuje a přidává nové (navod-editor.js) a vidí i skryté.
import { h, prazdne, hlidejZavreni } from '../ui.js';
import { hlavicka, obrazovka, pruhUkazky } from './spolecne.js';
import { KATEGORIE_NAVODU } from '../vychozi.js';
import { bezDiakritiky } from '../logika.js';

const kategorie = (id) => KATEGORIE_NAVODU.find(([k]) => k === id) || KATEGORIE_NAVODU[KATEGORIE_NAVODU.length - 1];
const kroku = (n) => (n === 1 ? 'krok' : n >= 2 && n <= 4 ? 'kroky' : 'kroků');
const fotek = (n) => (n === 1 ? 'fotka' : n >= 2 && n <= 4 ? 'fotky' : 'fotek');

/** Všechny fotky návodu v pořadí, jak jdou po sobě (pro listování přes celou obrazovku). */
export function fotkyNavodu(n) {
  const o = n.obsah || {};
  return [...(o.srovnani || []).map((s) => s.foto), ...(o.kroky || []).flatMap((k) => k.fotky || [])];
}

export async function obrazovkaNavody(ctx, id) {
  const navody = ctx.spravce ? await ctx.data.navodyVsechny().catch(() => ctx.data.navody()) : await ctx.data.navody();
  const navod = id && navody.find((n) => n.id === id);
  return navod ? detail(ctx, navod) : seznam(ctx, navody);
}

/** Obrázek, který si data stáhne až při zobrazení (v ostrém provozu z databáze, pak z paměti telefonu). */
function foto(ctx, f, trida = '') {
  const img = h('img', { class: `foto-navodu ${trida}`, alt: f.popis || '', width: f.w || null, height: f.h || null });
  ctx.data.fotkaNavodu(f.id).then((url) => { img.src = url; }).catch(() => img.classList.add('chybi'));
  return img;
}

function seznam(ctx, navody) {
  let filtr = null;
  let hledat = '';
  const vysledek = h('div', { class: 'navody-seznam' });
  const vykresli = () => {
    const q = bezDiakritiky(hledat);
    const vybrane = navody.filter((n) => (!filtr || n.kategorie === filtr)
      && (!q || bezDiakritiky(`${n.nazev} ${n.obsah?.uvod || ''} ${(n.obsah?.kroky || []).map((k) => k.text).join(' ')}`).includes(q)));
    vysledek.replaceChildren(...(vybrane.length ? vybrane.map((n) => {
      const [, ikona, nazevKat] = kategorie(n.kategorie);
      const pocetKroku = (n.obsah?.kroky || []).length;
      const pocetFotek = fotkyNavodu(n).length;
      const titulni = n.obsah?.fotka ? fotkyNavodu(n).find((f) => f.id === n.obsah.fotka) || { id: n.obsah.fotka } : fotkyNavodu(n)[0];
      return h('a', { class: `navod-karta${n.aktivni === false ? ' skryty' : ''}`, href: n.obsah?.kalkulacka === 'rim' ? '#/rim' : `#/navody/${n.id}` },
        titulni ? foto(ctx, titulni, 'navod-nahled') : h('span', { class: 'navod-nahled ikona-misto', 'aria-hidden': 'true' }, n.obsah?.kalkulacka ? '🧪' : ikona),
        h('span', { class: 'navod-text' },
          h('b', null, n.nazev),
          h('span', { class: 'vedlejsi' }, [n.aktivni === false ? '🙈 skrytý' : null, `${ikona} ${nazevKat}`,
            n.obsah?.kalkulacka ? 'kalkulačka' : pocetKroku ? `${pocetKroku} ${kroku(pocetKroku)}` : null,
            pocetFotek ? `${pocetFotek} ${fotek(pocetFotek)}` : null].filter(Boolean).join(' · '))));
    }) : [prazdne('🔎', 'Nic takového tu není.')]));
  };
  const kategoriePouzite = KATEGORIE_NAVODU.filter(([k]) => navody.some((n) => n.kategorie === k));
  const filtry = h('div', { class: 'filtry', role: 'group', 'aria-label': 'Kategorie' });
  const vykresliFiltry = () => filtry.replaceChildren(
    h('button', { class: filtr ? '' : 'zapnuto', 'aria-pressed': String(!filtr), onclick: () => { filtr = null; vykresliFiltry(); vykresli(); } }, 'Vše'),
    ...kategoriePouzite.map(([k, ikona, nazev]) => h('button', {
      class: filtr === k ? 'zapnuto' : '', 'aria-pressed': String(filtr === k),
      onclick: () => { filtr = filtr === k ? null : k; vykresliFiltry(); vykresli(); },
    }, `${ikona} ${nazev}`)));
  vykresliFiltry();
  vykresli();
  return h('div', null,
    hlavicka(ctx, 'Návody', { zpet: '/vice', pod: 'Postupy po krocích s fotkami' }),
    obrazovka(
      pruhUkazky(ctx),
      ctx.spravce ? h('div', { class: 'navod-upravit' }, h('a', { class: 'tl plne', href: '#/navody/novy' }, '➕ Nový návod')) : null,
      navody.length ? h('input', {
        class: 'vstup hledat', type: 'search', placeholder: '🔎 Hledat v návodech…', 'aria-label': 'Hledat v návodech',
        oninput: (e) => { hledat = e.target.value; vykresli(); },
      }) : null,
      navody.length > 3 ? filtry : null,
      navody.length ? vysledek : prazdne('📖', 'Zatím tu nejsou žádné návody.')));
}

function detail(ctx, n) {
  const o = n.obsah || {};
  const vsechny = fotkyNavodu(n);
  const otevri = (f) => prohlizec(ctx, vsechny, Math.max(0, vsechny.findIndex((x) => x.id === f.id)));
  const dlazdiceFotek = (fotky) => h('div', { class: `fotky-kroku pocet-${Math.min(fotky.length, 3)}` },
    fotky.map((f) => h('figure', null,
      h('button', { class: 'foto-tl', type: 'button', onclick: () => otevri(f), 'aria-label': f.popis ? `Zvětšit: ${f.popis}` : 'Zvětšit fotku' },
        foto(ctx, f)),
      f.popis ? h('figcaption', null, f.popis) : null)));
  const [, ikona, nazevKat] = kategorie(n.kategorie);
  const skladem = h('span');
  if (o.dil_skladem) {
    ctx.data.dily().then((dily) => {
      const d = dily.find((x) => x.id === o.dil_skladem);
      if (d) skladem.replaceChildren(h('a', { class: 'stitek zeleny', href: `#/sklad/dily?dil=${d.id}` }, `📦 Skladem ${String(d.skladem).replace('.', ',')} ${d.jednotka}`));
    }).catch(() => {});
  }
  const titulni = !o.srovnani && (vsechny.find((f) => f.id === o.fotka) || vsechny[0]);

  return h('div', null,
    hlavicka(ctx, n.nazev, { zpet: '/navody' }),
    obrazovka(
      n.aktivni === false ? h('p', { class: 'tlumene' }, '🙈 Skrytý návod – vidíš ho jen ty. Zapneš ho v úpravě.') : null,
      o.srovnani ? h('div', { class: 'srovnani' }, o.srovnani.map((s) => h('figure', { class: s.spatne ? 'spatne' : 'dobre' },
        h('button', { class: 'foto-tl', type: 'button', onclick: () => otevri(s.foto), 'aria-label': `Zvětšit: ${s.foto.popis || ''}` }, foto(ctx, s.foto)),
        h('figcaption', null, h('span', { class: 'znacka', 'aria-hidden': 'true' }, s.spatne ? '✗' : '✓'), s.foto.popis)))) : null,
      titulni ? h('button', { class: 'foto-tl navod-hero', type: 'button', onclick: () => otevri(titulni), 'aria-label': 'Zvětšit fotku' },
        foto(ctx, titulni)) : null,
      h('section', { class: 'karta navod-uvod' },
        h('div', { class: 'stitky' }, h('span', { class: 'stitek' }, `${ikona} ${nazevKat}`),
          o.kroky?.length ? h('span', { class: 'stitek' }, `${o.kroky.length} ${kroku(o.kroky.length)}`) : null, skladem),
        o.uvod ? h('p', null, o.uvod) : null,
        o.naradi?.length || o.dily?.length ? h('div', { class: 'potreba' },
          (o.naradi || []).map((x) => h('span', { class: 'stitek modry' }, `🔧 ${x}`)),
          (o.dily || []).map((x) => h('span', { class: 'stitek oranzovy' }, `🧩 ${x}`))) : null,
        o.varovani?.length ? h('div', { class: 'varovani-navodu', role: 'note' },
          o.varovani.map((x) => h('p', null, h('span', { 'aria-hidden': 'true' }, '⚠️ '), x))) : null,
        o.kalkulacka === 'rim' ? h('a', { class: 'tl plne velke', href: '#/rim', style: { marginTop: '12px' } }, '🧪 Otevřít kalkulačku') : null),
      o.kanystry ? kanystryPeny() : null,
      o.kroky?.length ? h('ol', { class: 'kroky' }, o.kroky.map((k, i) => h('li', { class: `krok${k.varovani ? ' varovani' : ''}` },
        h('span', { class: 'krok-cislo', 'aria-hidden': 'true' }, String(i + 1)),
        h('div', { class: 'krok-obsah' },
          h('p', null, k.varovani ? h('b', null, '⚠️ ') : null, k.text),
          k.fotky?.length ? dlazdiceFotek(k.fotky) : null)))) : null,
      o.odkazy?.length ? h('section', { class: 'karta' },
        h('h2', null, '🔗 Odkazy'),
        h('div', { class: 'odkazy' }, o.odkazy.map((x) => h('a', { class: 'tl svetle plne', href: x.url, target: '_blank', rel: 'noopener' }, `${x.text} ↗`)))) : null,
      ctx.spravce ? h('div', { class: 'navod-upravit' }, h('a', { class: 'tl svetle', href: `#/navody/${n.id}/upravit` }, '✏️ Upravit návod')) : null));
}

/** Ředění barevné pěny jako obrázek: z 1 kanystru 2, ze 2 pak 4. */
function kanystryPeny() {
  const kanystr = (vrstvy) => {
    const celkem = vrstvy.reduce((s, [l]) => s + l, 0);
    return h('div', { class: 'kanystr', 'aria-hidden': 'true' },
      h('div', { class: 'kanystr-telo' },
        h('div', { class: 'kanystr-napln', style: { height: `${Math.min(100, (celkem / 25) * 100)}%` } },
          vrstvy.map(([l, trida]) => h('div', { class: `vrstva ${trida}`, style: { flexGrow: String(l) } })))));
  };
  const radek = (pocet, vrstvy, popis) => h('div', { class: 'kanystry-radek' },
    h('div', { class: 'kanystry-ikony' }, Array.from({ length: pocet }, () => kanystr(vrstvy))),
    h('p', null, popis));
  return h('section', { class: 'karta kanystry' },
    h('h2', null, 'Jak se to ředí'),
    radek(1, [[25, 'zluta']], h('span', null, h('b', null, '25 l'), ' neředěné 🍌 pěny')),
    h('div', { class: 'sipka-dolu', 'aria-hidden': 'true' }, '↓ rozdělit do 2 a dolít vodu'),
    radek(2, [[12.5, 'zluta'], [12, 'voda']], h('span', null, h('b', null, '2×'), ' 12,5 l 🍌 + 12 l vody 💦')),
    h('div', { class: 'sipka-dolu', 'aria-hidden': 'true' }, '↓ každý znovu rozdělit do 2 a přidat zelenou'),
    radek(4, [[6.25, 'zluta'], [6, 'voda'], [8, 'zelena']], h('span', null, h('b', null, '4×'), ' 6,25 l 🍌 + 6 l 💦 + 8 l zelené 💚 ≈ 20 l')),
    h('div', { class: 'legenda' },
      h('span', null, h('i', { class: 'vrstva zluta' }), '🍌 pěna'),
      h('span', null, h('i', { class: 'vrstva voda' }), 'voda'),
      h('span', null, h('i', { class: 'vrstva zelena' }), 'zelená pěna')));
}

/** Prohlížeč fotek přes celou obrazovku: šipky, tažení prstem, Esc. */
export function prohlizec(ctx, fotky, index = 0) {
  if (!fotky.length) return;
  let i = index;
  let x0 = null;
  const img = h('img', { class: 'prohlizec-foto', alt: '' });
  const popis = h('p', { class: 'prohlizec-popis' });
  const pocet = h('span', { class: 'prohlizec-pocet' });
  const ukaz = () => {
    const f = fotky[i];
    img.removeAttribute('src');
    img.alt = f.popis || 'Fotka návodu';
    ctx.data.fotkaNavodu(f.id).then((url) => { if (fotky[i] === f) img.src = url; }).catch(() => {});
    popis.textContent = f.popis || '';
    pocet.textContent = fotky.length > 1 ? `${i + 1} / ${fotky.length}` : '';
  };
  const posun = (k) => { i = (i + k + fotky.length) % fotky.length; ukaz(); };
  const klavesy = (e) => {
    if (e.key === 'ArrowRight') posun(1);
    else if (e.key === 'ArrowLeft') posun(-1);
  };
  const okno = h('div', {
    class: 'prohlizec', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Fotky návodu',
    ontouchstart: (e) => { x0 = e.touches[0].clientX; },
    ontouchend: (e) => {
      if (x0 == null) return;
      const dx = e.changedTouches[0].clientX - x0;
      x0 = null;
      if (Math.abs(dx) > 50) posun(dx < 0 ? 1 : -1);
    },
  },
  h('button', { class: 'prohlizec-zavrit', type: 'button', 'aria-label': 'Zavřít', onclick: () => zavrit() }, '✕'),
  img,
  h('div', { class: 'prohlizec-spodek' },
    fotky.length > 1 ? h('button', { class: 'prohlizec-sipka', type: 'button', 'aria-label': 'Předchozí fotka', onclick: () => posun(-1) }, '‹') : null,
    h('div', { class: 'prohlizec-info' }, pocet, popis),
    fotky.length > 1 ? h('button', { class: 'prohlizec-sipka', type: 'button', 'aria-label': 'Další fotka', onclick: () => posun(1) }, '›') : null));
  function zavrit() {
    prestanHlidat();
    okno.remove();
    document.removeEventListener('keydown', klavesy);
    document.body.style.overflow = '';
  }
  document.addEventListener('keydown', klavesy);
  document.body.style.overflow = 'hidden';
  document.body.append(okno);
  const prestanHlidat = hlidejZavreni(okno, zavrit);   // Esc a Zpět v telefonu
  ukaz();
}
