// Hledání v celé appce (Michal 2. 12.): jedno pole, výsledky ze servisu (plány, kniha, závady), Denní rutiny,
// návodů, kontaktů, skladu a nákupu i odkazy na obrazovky. Každý vidí jen oblasti, ke kterým má přístup.
// Dotaz je v adrese (…/hledat?q=sítko), takže se po návratu z výsledku zpátky ukáže totéž.
import { h, ikona, prazdne } from '../ui.js';
import { hlavicka, obrazovka, teckaNarocnosti } from './spolecne.js';
import { slovaHledani, skoreHledani, textHledani, formatDatum, denVPraze, formatKc, LIMIT_KNIHY, SEKCE, prodejZapnuty } from '../logika.js';
import { detailUkolu } from './servis.js';

const NA_ZACATKU = 5;   // v každé skupině se napřed ukáže jen pár nejlepších výsledků

// Obrazovky appky: cesta, název, další slova, kdo ji vidí.
const STRANKY = [
  ['/', 'Dnes', 'úvod domů přehled počasí provoz posyp', () => true],
  ['/rutina', 'Denní rutina', 'rutina kontrola odškrtnout', (c) => c.smi('rutina')],
  ['/rutina/historie', 'Historie rutiny', 'rutina kdo kdy hotová', (c) => c.spravce],
  ['/servis', 'Servis – K řešení', 'plány termíny po termínu olej motohodiny', (c) => c.smi('servis')],
  ['/servis/zavady', 'Servis – Závady a úkoly', 'závady úkoly porucha mimo provoz', (c) => c.smi('servis')],
  ['/servis/kniha', 'Servisní kniha', 'historie záznamy úkony údržba boxy vysavače', (c) => c.smi('servis')],
  ['/servis/zapsat', 'Zapsat úkon', 'servis zápis hotovo', (c) => c.smi('servis') && !c.nahled && !c.brigada],
  ['/servis/zavada', 'Nahlásit závadu', 'závada porucha úkol', (c) => c.smi('servis') && !c.nahled],
  ['/motohodiny', 'Motohodiny', 'odečet počítadla mth', (c) => c.smi('servis') && !c.brigada],
  ['/dochazka', 'Docházka', 'příchod odchod hodiny směna přetažení přesčas důvod schválit proplatit', (c) => !c.nahled],
  ['/dochazka/upravit', 'Upravit docházku', 'přepsat opravit doplnit chybí odchod příchod ostatní lidi zaměstnanci hodiny zpětně', (c) => c.spravce],
  ['/zapisnik', 'Zápisník / upomínky', 'zápisník úkolníček úkoly poznámky připomínka připomenout upomínka upomínky poznamenat příchod odchod', (c) => !c.nahled],
  ['/prodej', 'Prodej QR a voucherů', 'voucher poukaz vánoční dobití kredit prodat prodal vyúčtování vyúčtovat peníze hotovost', (c) => !c.nahled && prodejZapnuty(c.zaklad?.nastaveni)],
  ['/ohlasy', 'Instagram a Facebook', 'komentáře zprávy messenger odpovědět recenze označení sociální sítě marketing collab', (c) => c.data.majitel],
  ['/podnety', 'Podněty ke zlepšení, nápady', 'podnět nápad připomínka zlepšit návrh stížnost soukromě Michalovi', (c) => !c.nahled],
  ['/kalendar', 'Kalendář', 'směny akce plán servisu', (c) => c.smi('kalendar') && !c.brigada],
  ['/navody', 'Návody', 'jak na to postup fotky', (c) => c.smi('navody') && !c.brigada],
  ['/kontakty', 'Kontakty', 'telefon servis havárie', (c) => c.smi('navody') && !c.brigada],
  ['/sklad', 'Nákup a sklad', 'nákupní seznam objednat koupit', (c) => c.smi('sklad') && !c.brigada],
  ['/sklad/dily', 'Sklad dílů', 'díly zásoba skladem', (c) => c.smi('sklad') && !c.brigada],
  ['/sklad/chemie', 'Sklad chemie', 'chemie pěna vosk prášek kanystr inventura spočítat zásoba', (c) => c.smi('sklad') && !c.brigada],
  ['/zarizeni', 'Katalog zařízení', 'zařízení výrobce model výrobní číslo štítek čerpadlo kotel', (c) => c.smi('servis') && !c.brigada],
  ['/energie', 'Voda a energie', 'vodoměr odečet voda spotřeba m3 vyúčtování faktura elektřina teplo energie test úniku únik teče nejasnosti bilance mimo mytí', (c) => c.smi('servis') && !c.brigada],
  ['/energie/rozbor', 'Rozbor energií', 'vývoj spotřeby ceny za jednotku únik úniky výkyvy provoz motohodiny tržby', (c) => c.spravce],
  ['/naklady', 'Náklady', 'výdaje faktury podezřelosti kolik stojí zaplatit splatnost kategorie dodavatel', (c) => c.spravce],
  ['/naklady/faktury', 'Archiv faktur', 'faktura doklad účtenka dodavatel pdf platba po splatnosti', (c) => c.spravce],
  ['/naklady/spotreba', 'Spotřeba podle zařízení', 'model voda elektřina teplo osmóza teplá voda topení elektroměr bouda tesla průtok', (c) => c.spravce],
  ['/naklady/trh', 'Trh s energiemi', 'burza spot cena elektřiny parovod teplo řeka vltava přirážka pronajímatel', (c) => c.spravce],
  ['/naklady/promenne', 'Proměnné modelu spotřeby', 'nastavit průtok příkon procenta topítka světla štítek vzorec', (c) => c.spravce],
  ['/rim', 'Ředění RIMu', 'nemrzka kanystr sud refraktometr', (c) => c.smi('rutina') && !c.brigada],
  ['/upozorneni', 'Upozornění a oznámení v telefonu', 'notifikace oznámení závady firmy klub z webu', (c) => !c.nahled && !c.brigada],
  ['/trzby', 'Tržby', 'peníze měsíc', (c) => c.smi('trzby')],
  ['/trzby/pocitadla', 'Tržby – Počítadla', 'panel odečet bot', (c) => c.smi('trzby')],
  ['/trzby/naklady', 'Tržby – Náklady', 'výdaje proplatit', (c) => c.smi('trzby')],
  ['/trzby/rozdeleni', 'Tržby – Rozdělení', 'podíly', (c) => c.smi('trzby')],
  ['/trzby/vycetka', 'Tržby – Výčetka', 'hotovost mince bankovky', (c) => c.smi('trzby')],
  ['/trzby/banka', 'Tržby – Banka', 'účet fio zůstatek platby', (c) => c.smi('trzby')],
  ['/trzby/flotily', 'Tržby – Flotily', 'firmy faktury dluží', (c) => c.smi('trzby')],
  ['/trzby/srovnani', 'Tržby – Srovnání', 'roky měsíce', (c) => c.smi('trzby')],
  ['/sprava', 'Správa', 'nastavení lidé přístupy hesla záloha', (c) => c.spravce],
];

const nacti = (slib) => Promise.resolve().then(slib).catch(() => []);

/** Všechno, v čem se hledá, jako položky { skupina, nazev, text, popis, href | akce, stitek }. */
async function nactiPolozky(ctx) {
  const servis = ctx.smi('servis');
  const [zaznamy, ukoly, navody, kontakty, dily, nakup, zapisnik, zarizeni] = await Promise.all([
    servis ? nacti(() => ctx.data.zaznamy({ limit: LIMIT_KNIHY })) : [],
    servis ? nacti(() => ctx.data.ukoly({ vsechny: true })) : [],
    ctx.smi('navody') && !ctx.brigada ? nacti(() => ctx.data.navody()) : [],
    ctx.smi('navody') && !ctx.brigada ? nacti(() => ctx.data.kontakty()) : [],
    ctx.smi('sklad') && !ctx.brigada ? nacti(() => ctx.data.dily()) : [],
    ctx.smi('sklad') && !ctx.brigada ? nacti(() => ctx.data.nakup()) : [],
    ctx.nahled ? [] : nacti(() => ctx.data.zapisnik()),
    servis && !ctx.brigada ? nacti(() => ctx.data.zarizeni()) : [],
  ]);
  const mistaNazvy = (ids) => (ids || []).map((m) => ctx.misto(m)).join(' ');
  const plany = new Map(ctx.zaklad.plany.map((p) => [p.id, p]));
  const out = [];

  for (const [cesta, nazev, slova, vidi] of STRANKY) {
    if (vidi(ctx)) out.push({ skupina: 'Obrazovky', nazev, text: slova, href: `#${cesta}`, ikona: '📱' });
  }
  if (servis) {
    for (const m of ctx.zaklad.mista.filter((x) => x.id !== 'mycka')) {
      out.push({
        skupina: 'Boxy a vysavače', nazev: `${m.nazev} – celá údržba`, text: 'servisní kniha údržba historie',
        popis: 'Servisní kniha jen pro tohle místo', href: `#/servis/kniha?misto=${m.id}`, ikona: m.id.startsWith('vys') ? '🌀' : '🚿',
      });
    }
    for (const p of ctx.zaklad.plany.filter((x) => x.aktivni !== false)) {
      out.push({
        skupina: 'Plány servisu', nazev: p.nazev, text: `${mistaNazvy(p.mista)} ${p.postup || ''}`,
        popis: ctx.mistaText(p.mista), tecka: p.narocnost,
        href: ctx.nahled || ctx.brigada ? '#/servis' : `#/servis/zapsat?plan=${p.id}`,
        // „sítko box 3“: zápis rovnou s vybraným Boxem 3
        hrefPro: ctx.nahled || ctx.brigada ? null
          : (mista) => (p.mista.some((m) => mista.includes(m)) ? `#/servis/zapsat?plan=${p.id}&mista=${p.mista.filter((m) => mista.includes(m)).join(',')}` : null),
      });
    }
    for (const u of ukoly) {
      const hotovo = u.stav === 'hotovo';
      out.push({
        skupina: 'Závady a úkoly', nazev: u.nazev, text: `${mistaNazvy(u.mista)} ${u.popis || ''} ${u.druh === 'ukol' ? 'úkol' : 'závada'}`,
        popis: [ctx.mistaText(u.mista), formatDatum(denVPraze(u.zalozeno), true)].filter(Boolean).join(' · '),
        stitek: hotovo ? ['zeleny', 'vyřešeno'] : u.urgentni ? ['cerveny', 'urgentní'] : ['oranzovy', 'otevřená'],
        poradi: hotovo ? 1 : 0,
        ...(hotovo ? { href: u.mista?.[0] ? `#/servis/kniha?misto=${u.mista[0]}` : '#/servis/kniha' } : { akce: () => detailUkolu(ctx, u) }),
      });
    }
    for (const z of zaznamy) {
      const nazev = plany.get(z.plan_id)?.nazev || z.nazev || 'Úkon';
      out.push({
        skupina: 'Servisní kniha', nazev, text: `${z.nazev || ''} ${mistaNazvy(z.mista)} ${z.poznamka || ''} ${ctx.jmeno(z.provedl)}`,
        popis: [formatDatum(z.datum, true), ctx.mistaText(z.mista), ctx.jmeno(z.provedl), z.naklady ? formatKc(z.naklady) : null,
          z.poznamka].filter(Boolean).join(' · '),
        href: `#/servis/kniha${z.mista?.[0] ? `?misto=${z.mista[0]}` : ''}`,
      });
    }
  }
  if (ctx.smi('rutina')) {
    for (const p of ctx.zaklad.rutina.filter((x) => x.aktivni !== false)) {
      const sekce = SEKCE.find((s) => s.id === p.sekce);
      out.push({
        skupina: 'Denní rutina', nazev: p.nazev, text: `${sekce?.nazev || ''} ${p.napoveda || ''} ${p.pro_kazdy_box ? 'box1 box2 box3 box4 box5' : ''}`,
        popis: [sekce ? `${sekce.ikona} ${sekce.nazev}` : null, p.napoveda].filter(Boolean).join(' · '), href: '#/rutina',
      });
    }
  }
  for (const n of navody) {
    out.push({
      skupina: 'Návody', nazev: n.nazev,
      text: `${n.obsah?.uvod || ''} ${(n.obsah?.kroky || []).map((k) => k.text).join(' ')}`,
      popis: n.obsah?.uvod || '', href: n.obsah?.kalkulacka === 'rim' ? '#/rim' : `#/navody/${n.id}`, ikona: '📖',
    });
  }
  for (const k of kontakty) {
    out.push({
      skupina: 'Kontakty', nazev: k.nazev, text: `${k.co_resi || ''} ${k.osoba || ''} ${k.poznamka || ''} ${k.telefon || ''} ${k.email || ''}`,
      popis: [k.co_resi, k.osoba, k.telefon].filter(Boolean).join(' · '), href: '#/kontakty', ikona: '📇',
      telefon: k.telefon || null,
    });
  }
  for (const d of dily) {
    const chemie = d.okruh === 'chemie';
    out.push({
      skupina: 'Sklad a nákup', nazev: d.nazev,
      text: `${d.poznamka || ''} ${(d.nabidky || []).map((x) => `${x.dodavatel || ''} ${x.kod || ''}`).join(' ')} ${chemie ? 'chemie' : 'díl'} sklad`,
      popis: `skladem ${d.skladem ?? 0} ${d.jednotka || 'ks'}`, href: `#/sklad/${chemie ? 'chemie' : 'dily'}?dil=${d.id}`, ikona: chemie ? '🧪' : '📦',
    });
  }
  for (const z of zarizeni) {
    out.push({
      skupina: 'Katalog zařízení', nazev: z.nazev,
      text: [z.vyrobce, z.model, z.vyrobni_cislo, z.parametry, z.poznamka, ...(z.mista || []).map((m) => ctx.misto(m) || m), 'zařízení'].filter(Boolean).join(' '),
      popis: [[z.vyrobce, z.model].filter(Boolean).join(' '), z.vyrobni_cislo ? `v. č. ${z.vyrobni_cislo}` : null].filter(Boolean).join(' · '),
      href: `#/zarizeni?id=${z.id}`, ikona: '🔧',
    });
  }
  for (const n of nakup) {
    const stav = { k_nakupu: 'k nákupu', objednano: 'objednáno', doruceno: 'doručeno' }[n.stav] || n.stav;
    out.push({
      skupina: 'Sklad a nákup', nazev: n.nazev, text: `${n.poznamka || ''} nákup ${stav}`,
      popis: [stav, n.poznamka].filter(Boolean).join(' · '), href: '#/sklad', ikona: '🛒', poradi: n.stav === 'doruceno' ? 1 : 0,
    });
  }
  for (const z of zapisnik) {
    const [nadpis, ...zbytek] = String(z.text).split('\n');
    const cizi = z.osoba_id !== ctx.ja?.id;
    out.push({
      skupina: 'Zápisník / upomínky', nazev: nadpis, text: `${zbytek.join(' ')} ${z.ukol ? 'úkol' : 'poznámka'} ${cizi ? ctx.jmeno(z.osoba_id) : ''}`,
      popis: [zbytek.join(' ').trim(), cizi || z.viditelnost !== 'ja' ? `✍️ ${ctx.jmeno(z.osoba_id)}` : null].filter(Boolean).join(' · '),
      href: `#/zapisnik?polozka=${z.id}`, ikona: z.ukol ? (z.hotovo ? '✅' : '☐') : '📝', poradi: z.hotovo ? 1 : 0,
    });
  }
  return out;
}

const PORADI_SKUPIN = ['Obrazovky', 'Zápisník / upomínky', 'Boxy a vysavače', 'Závady a úkoly', 'Plány servisu', 'Denní rutina', 'Servisní kniha',
  'Návody', 'Kontakty', 'Sklad a nákup', 'Katalog zařízení'];

function radekVysledku(x, mistaVDotazu = []) {
  const href = (mistaVDotazu.length && x.hrefPro?.(mistaVDotazu)) || x.href;
  const obsah = [
    x.ikona ? h('span', { class: 'hledat-ikona', 'aria-hidden': 'true' }, x.ikona) : null,
    h('div', { class: 'hlavni' },
      h('div', { class: 'nazev' }, x.tecka ? teckaNarocnosti(x.tecka) : null, x.nazev),
      x.popis ? h('div', { class: 'vedlejsi' }, x.popis) : null),
    x.stitek ? h('span', { class: `stitek ${x.stitek[0]}` }, x.stitek[1]) : null,
    ikona('sipka', 20),
  ];
  const hlavni = x.akce
    ? h('button', { class: 'radek radek-tl karta-odkaz', type: 'button', onclick: x.akce }, obsah)
    : h('a', { class: 'radek karta-odkaz', href }, obsah);
  return h('li', { class: x.telefon ? 's-telefonem' : null }, hlavni,
    x.telefon ? h('a', { class: 'volat', href: `tel:${x.telefon.replace(/[^\d+]/g, '')}`, 'aria-label': `Zavolat: ${x.nazev}` }, '📞') : null);
}

export async function obrazovkaHledat(ctx) {
  const vysledky = h('div', { class: 'hledat-vysledky' });
  const pole = h('input', {
    class: 'vstup hledat hledat-velke', type: 'search', placeholder: '🔎 Hledat v celé appce…', 'aria-label': 'Hledat v celé appce',
    autocomplete: 'off', enterkeyhint: 'search', value: ctx.parametry().get('q') || '',
  });
  let polozky = null;
  const rozbalene = new Set();

  const vykresli = () => {
    const dotaz = pole.value.trim();
    try { history.replaceState(null, '', `#/hledat${dotaz ? `?q=${encodeURIComponent(dotaz)}` : ''}`); } catch { /* bez historie */ }
    if (!dotaz) {
      vysledky.replaceChildren(h('p', { class: 'tlumene hledat-napoveda' },
        'Napiš, co hledáš: úkon, box nebo vysavač, závadu, položku rutiny, díl, kontakt, návod nebo obrazovku. ',
        'Třeba „sítko box 3“, „olej“, „vysavač 2“ nebo „filtr“.'));
      return;
    }
    if (!polozky) { vysledky.replaceChildren(h('p', { class: 'tlumene hledat-napoveda' }, 'Načítám…')); return; }
    const slova = slovaHledani(dotaz);
    const mistaVDotazu = ctx.zaklad.mista.filter((m) => slova.includes(textHledani(m.nazev).replace(/ /g, ''))).map((m) => m.id);
    const nalezene = polozky.map((x) => ({ x, s: skoreHledani(slova, x) })).filter((v) => v.s > 0);
    if (!nalezene.length) {
      vysledky.replaceChildren(h('section', { class: 'karta' }, prazdne('🔎', `„${dotaz}“ jsem nikde nenašel. Zkus jiné slovo.`)));
      return;
    }
    const skupiny = PORADI_SKUPIN.map((s) => [s, nalezene.filter((v) => v.x.skupina === s)
      .sort((a, b) => (a.x.poradi || 0) - (b.x.poradi || 0) || b.s - a.s)]).filter(([, v]) => v.length);
    vysledky.replaceChildren(...skupiny.flatMap(([skupina, v]) => {
      const vse = rozbalene.has(skupina) || v.length <= NA_ZACATKU + 1;
      return [
        h('h2', { class: 'sekce-titulek' }, `${skupina} (${v.length})`),
        h('section', { class: 'karta' }, h('ul', { class: 'seznam hledat-seznam' }, (vse ? v : v.slice(0, NA_ZACATKU)).map(({ x }) => radekVysledku(x, mistaVDotazu))),
          vse ? null : h('button', {
            class: 'tl svetle plne', type: 'button', style: { marginTop: '10px' },
            onclick: () => { rozbalene.add(skupina); vykresli(); },
          }, `Ukázat všech ${v.length}`)),
      ];
    }));
  };
  pole.addEventListener('input', () => { rozbalene.clear(); vykresli(); });
  vykresli();
  nactiPolozky(ctx).then((x) => { polozky = x; vykresli(); });
  // Pole se zaměří, až je obrazovka vidět (v telefonu se rovnou ukáže klávesnice).
  setTimeout(() => {
    if (!pole.isConnected) return;
    pole.focus({ preventScroll: true });
    try { pole.setSelectionRange(pole.value.length, pole.value.length); } catch { /* pole bez výběru */ }
  }, 60);

  return h('div', null,
    hlavicka(ctx, 'Hledat', { pod: 'v celé appce', zpet: true, bezHledani: true }),
    obrazovka(h('div', { class: 'hledat-pole' }, pole), vysledky));
}
