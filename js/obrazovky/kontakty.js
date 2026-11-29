// Kontakty: komu volat. Nahoře „Při havárii“ a tísňové linky, pod tím kategorie. Upravuje jen správce.
import { h, panel, potvrd, toast, prazdne } from '../ui.js';
import { hlavicka, obrazovka, pruhUkazky } from './spolecne.js';
import { KATEGORIE_KONTAKTU, TISNOVE_LINKY } from '../vychozi.js';
import { bezDiakritiky } from '../logika.js';

const telOdkaz = (t) => `tel:${String(t).replace(/[^\d+]/g, '')}`;
const inicialy = (nazev) => nazev.replace(/[()–-]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase();
const BARVY = ['#d0202e', '#1d4ed8', '#15803d', '#b45309', '#7c3aed', '#0e7490', '#be185d', '#4d7c0f'];
const barva = (s) => BARVY[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % BARVY.length];
const webOdkaz = (w) => (/^https?:\/\//.test(w) ? w : `https://${w}`);

export async function obrazovkaKontakty(ctx) {
  const kontakty = await ctx.data.kontakty();
  let hledat = '';
  const vysledek = h('div');
  const havarie = kontakty.filter((k) => k.havarie && k.telefon);

  const vykresli = () => {
    const q = bezDiakritiky(hledat);
    const vybrane = kontakty.filter((k) => !q || bezDiakritiky(
      `${k.nazev} ${k.co_resi || ''} ${k.osoba || ''} ${k.poznamka || ''} ${k.telefon || ''}`).includes(q));
    const skupiny = KATEGORIE_KONTAKTU.map(([id, ikona, nazev]) => [ikona, nazev, vybrane.filter((k) =>
      (k.kategorie || 'ostatni') === id || (id === 'ostatni' && !KATEGORIE_KONTAKTU.some(([x]) => x === k.kategorie)))])
      .filter(([, , seznam]) => seznam.length);
    vysledek.replaceChildren(...(skupiny.length ? skupiny.map(([ikona, nazev, seznam]) => h('section', { class: 'karta kontakty-skupina' },
      h('h2', null, h('span', { 'aria-hidden': 'true' }, ikona), nazev, h('span', { class: 'pocet' }, String(seznam.length))),
      h('ul', { class: 'seznam' }, seznam.map((k) => h('li', null, radekKontaktu(ctx, k)))))) : [prazdne('🔎', 'Nikoho takového nemáme.')]));
  };
  vykresli();

  return h('div', null,
    hlavicka(ctx, 'Kontakty', { zpet: '/vice', pod: 'Komu volat' }),
    obrazovka(
      pruhUkazky(ctx),
      h('section', { class: 'karta havarie' },
        h('h2', null, '🚨 Při havárii'),
        havarie.length ? h('div', { class: 'havarie-hlavni' }, havarie.map((k) => h('a', { class: 'tl velke havarie-tl', href: telOdkaz(k.telefon) },
          h('span', null, `📞 ${k.nazev}`), h('small', null, k.telefon)))) : null,
        h('div', { class: 'tisnove' }, TISNOVE_LINKY.map(([cislo, nazev]) => h('a', { class: 'tisnova', href: `tel:${cislo}` },
          h('b', null, cislo), h('span', null, nazev))))),
      kontakty.length ? h('input', {
        class: 'vstup hledat', type: 'search', placeholder: '🔎 Hledat jméno nebo co řeší…', 'aria-label': 'Hledat v kontaktech',
        oninput: (e) => { hledat = e.target.value; vykresli(); },
      }) : null,
      kontakty.length ? vysledek : prazdne('📇', 'Zatím tu nejsou žádné kontakty.'),
      ctx.spravce ? h('button', { class: 'tl svetle plne', onclick: () => upravit(ctx, null) }, '+ Přidat kontakt') : null));
}

function radekKontaktu(ctx, k) {
  return h('div', { class: 'kontakt' },
    h('button', { class: 'kontakt-hlavni', type: 'button', onclick: () => detailKontaktu(ctx, k) },
      h('span', { class: 'avatar', style: { background: barva(k.nazev) }, 'aria-hidden': 'true' }, inicialy(k.nazev)),
      h('span', { class: 'kontakt-text' },
        h('b', null, k.nazev, k.havarie ? h('span', { class: 'stitek cerveny', style: { marginLeft: '6px' } }, 'havárie') : null),
        h('span', { class: 'vedlejsi' }, [k.co_resi, k.dostupnost].filter(Boolean).join(' · ') || k.telefon || k.web || ''))),
    k.telefon ? h('a', { class: 'volat', href: telOdkaz(k.telefon), 'aria-label': `Zavolat: ${k.nazev}` }, '📞')
      : k.web ? h('a', { class: 'volat web', href: webOdkaz(k.web), target: '_blank', rel: 'noopener', 'aria-label': `Web: ${k.nazev}` }, '🌐') : null);
}

async function detailKontaktu(ctx, k) {
  const radek = (ikona, obsah) => (obsah ? h('div', { class: 'udaj' }, h('span', { 'aria-hidden': 'true' }, ikona), h('div', null, obsah)) : null);
  const akce = await panel({
    titulek: k.nazev,
    podtitulek: [k.co_resi, k.osoba].filter(Boolean).join(' · '),
    obsah: (zavrit) => h('div', { class: 'kontakt-detail' },
      k.telefon ? h('a', { class: 'tl velke zelene plne', href: telOdkaz(k.telefon) }, `📞 Zavolat ${k.telefon}`) : null,
      h('div', { class: 'mezera' }),
      radek('✉️', k.email ? h('a', { href: `mailto:${k.email}` }, k.email) : null),
      radek('🌐', k.web ? h('a', { href: webOdkaz(k.web), target: '_blank', rel: 'noopener' }, k.web.replace(/^https?:\/\//, '').replace(/\/$/, '')) : null),
      radek('📍', k.adresa ? h('a', { href: `https://mapy.com/zakladni?q=${encodeURIComponent(k.adresa)}`, target: '_blank', rel: 'noopener' }, k.adresa) : null),
      radek('🕘', k.dostupnost),
      radek('📄', k.cislo_smlouvy ? `Zákaznické / smluvní č.: ${k.cislo_smlouvy}` : null),
      radek('📝', k.poznamka),
      ctx.spravce ? h('div', { class: 'tlacitka', style: { marginTop: '14px' } },
        h('button', { class: 'tl svetle', onclick: () => zavrit('upravit') }, 'Upravit'),
        h('button', { class: 'tl svetle', style: { color: 'var(--cervena)' }, onclick: () => zavrit('smazat') }, 'Smazat')) : null),
  });
  if (akce === 'upravit') upravit(ctx, k);
  if (akce === 'smazat' && await potvrd('Smazat kontakt?', `${k.nazev} zmizí z kontaktů pro všechny.`, { ano: 'Smazat', nebezpecne: true })) {
    try { await ctx.data.smazKontakt(k.id); toast('Smazáno'); ctx.obnov(); } catch (e) { ctx.chyba(e); }
  }
}

async function upravit(ctx, k) {
  const pole = (nazev, klic, typ = 'text', napoveda = '') => {
    const vstup = h(typ === 'textarea' ? 'textarea' : 'input', {
      class: 'vstup', name: klic, type: typ === 'textarea' ? null : typ, value: k?.[klic] || '', placeholder: napoveda, 'aria-label': nazev,
    });
    return [h('div', { class: 'pole' }, h('div', { class: 'label' }, nazev), vstup), vstup];
  };
  const [pNazev, iNazev] = pole('Jméno / firma *', 'nazev');
  const kategorie = h('select', { class: 'vstup', name: 'kategorie', 'aria-label': 'Kategorie' },
    KATEGORIE_KONTAKTU.map(([id, ikona, nazev]) => h('option', { value: id, selected: (k?.kategorie || 'ostatni') === id }, `${ikona} ${nazev}`)));
  const [pTel, iTel] = pole('Telefon', 'telefon', 'tel', '+420 …');
  const [pCo, iCo] = pole('Co řeší', 'co_resi');
  const [pEmail, iEmail] = pole('E-mail', 'email', 'email');
  const [pWeb, iWeb] = pole('Web', 'web', 'url');
  const [pOsoba, iOsoba] = pole('Kontaktní osoba', 'osoba');
  const [pDost, iDost] = pole('Dostupnost', 'dostupnost', 'text', 'např. Po–Pá 7–16');
  const [pAdr, iAdr] = pole('Adresa', 'adresa');
  const [pCislo, iCislo] = pole('Zákaznické / smluvní číslo', 'cislo_smlouvy');
  const [pPozn, iPozn] = pole('Poznámka', 'poznamka', 'textarea');
  const havarie = h('input', { type: 'checkbox', role: 'switch', checked: Boolean(k?.havarie) });
  const ulozit = await panel({
    titulek: k ? 'Upravit kontakt' : 'Nový kontakt',
    obsah: (zavrit) => h('div', null,
      pNazev, h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Kategorie'), kategorie), pTel, pCo, pEmail, pWeb, pOsoba, pDost, pAdr, pCislo, pPozn,
      h('label', { class: 'prepinac' }, h('span', null, h('b', null, '🚨 Volat při havárii'), h('br'),
        h('span', { class: 'tlumene' }, 'Ukáže se nahoře velkým tlačítkem')), havarie),
      h('div', { class: 'mezera' }),
      h('button', { class: 'tl plne velke', onclick: () => { if (iNazev.value.trim()) zavrit(true); else iNazev.classList.add('chyba'); } }, 'Uložit')),
  });
  if (!ulozit) return;
  const hodnota = (i) => i.value.trim() || null;
  try {
    await ctx.data.ulozKontakt({
      ...(k?.id ? { id: k.id } : {}),
      nazev: iNazev.value.trim(), kategorie: kategorie.value, telefon: hodnota(iTel), co_resi: hodnota(iCo), email: hodnota(iEmail),
      web: hodnota(iWeb), osoba: hodnota(iOsoba), dostupnost: hodnota(iDost), adresa: hodnota(iAdr), cislo_smlouvy: hodnota(iCislo),
      poznamka: hodnota(iPozn), havarie: havarie.checked,
    });
    toast('Uloženo');
    ctx.obnov();
  } catch (e) { ctx.chyba(e); }
}
