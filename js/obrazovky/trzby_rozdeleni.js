// Rozdělení financí (jen správce): z „tržba minus náklad“ jde 15 % společníkům podle podílů – jako Michalova
// tabulka „Myčka rozdělení financí“. Tržba minus náklad = tržba podle počítadel − náklady měsíce; jde přepsat ručně
// (staré měsíce mají Michalova původní čísla) a z podílu jde ještě něco odečíst. Propisuje se do listu roku v tabulce.
import { h, panel, toast, nahrad } from '../ui.js';
import { hlavicka, obrazovka, pruhUkazky } from './spolecne.js';
import {
  vypocetTrzby, vypocetRozdeleni, souhrnRozdeleni, nakladyMesice, cteniCisla, cteniProcenta, formatProcent, NAZVY_MESICU,
} from '../logika.js';
import {
  kc, velke, nazevMesice, rokZAdresy, navigaceTrzeb, nastaveniRozdeleni, googlePripojeno, propsat, nactiKoncept, ulozKoncept,
} from './trzby_spolecne.js';

export async function obrazovkaRozdeleni(ctx) {
  const rok = rokZAdresy(ctx);
  const [radky, naklady] = await Promise.all([ctx.data.trzby(rok), ctx.data.naklady(rok)]);
  const nastaveni = nastaveniRozdeleni(ctx);
  const mesice = Array.from({ length: 12 }, (_, i) => {
    const radek = radky.find((r) => r.mesic === i + 1) || null;
    const v = radek ? vypocetTrzby(radek.vstup, { naklady: nakladyMesice(naklady, rok, i + 1) }) : null;
    return { mesic: i + 1, radek, v, rozdeleni: radek ? vypocetRozdeleni(v, radek.vstup.rozdeleni, nastaveni) : null };
  });
  const s = souhrnRozdeleni(mesice, nastaveni);
  const bezPodilu = !nastaveni.osoby?.length;
  const procento = cteniProcenta(nastaveni.procento);

  return h('div', null,
    hlavicka(ctx, 'Tržby', { pod: 'Rozdělení financí – jen pro tebe' }),
    obrazovka(
      pruhUkazky(ctx),
      navigaceTrzeb('rozdeleni', rok, `${procento.chyba ? '?' : formatProcent(procento.ppm)} z tržby minus náklady`),
      bezPodilu ? h('div', { class: 'pruh info' }, 'ℹ️', h('div', null, 'Nejdřív nastav společníky a jejich podíly.')) : null,
      h('section', { class: 'karta trzby-rozdeleni-rok' },
        h('div', { class: 'trzby-velke' },
          h('div', null, h('span', null, `Společníkům ${rok}`), h('b', null, kc(s.pot))),
          h('div', null, h('span', null, 'Spočítaných měsíců'), h('b', null, String(s.mesicu)))),
        s.osoby.length ? h('dl', { class: 'udaje' }, s.osoby.map((o) => h('div', null, h('dt', null, o.jmeno), h('dd', null, kc(o.castka))))) : null,
        h('button', { class: 'tl svetle', type: 'button', style: { marginTop: '10px' }, onclick: async () => { if (await nastavitPodily(ctx)) ctx.obnov(); } },
          bezPodilu ? 'Nastavit podíly' : 'Podíly a procento')),
      h('ul', { class: 'trzby-rozdeleni-mesice' }, mesice.filter((m) => m.radek).reverse().map((m) => kartaMesice(ctx, rok, m, nastaveni))),
      h('p', { class: 'vedlejsi trzby-poznamka-dole' },
        'Do tvé tabulky „Myčka rozdělení financí“ se propisuje „tržba minus náklad“ (sloupec B) a 15 % (sloupec C) – podíly spočítají její vzorce. ',
        'Ručně psané řádky (vyrovnání apod.) appka nemění.')));
}

function kartaMesice(ctx, rok, m, nastaveni) {
  const r = m.rozdeleni;
  const upravit = async () => { if (await upravitMesic(ctx, rok, m, nastaveni)) ctx.obnov(); };
  let obsah;
  if (r.pot == null) {
    obsah = h('p', { class: 'vedlejsi' }, r.chyby.length ? `⚠️ ${r.chyby[0].text}` : m.v.chyby.length ? '⚠️ Ve výčetce je chyba.' : 'Čeká na počítadla ve výčetce.');
  } else {
    const rozdil = r.rucne && r.pravidlo != null ? r.zaklad - r.pravidlo : 0;
    obsah = h('div', null,
      h('p', { class: 'trzby-rozdeleni-vypocet' }, r.rucne
        ? ['Ručně ', h('b', null, kc(r.zaklad)), r.pravidlo != null ? h('small', null, ` · podle pravidla ${kc(r.pravidlo)}${rozdil ? ` (${rozdil > 0 ? '+' : '−'}${kc(Math.abs(rozdil))})` : ''}`) : null]
        : [`Počítadla ${kc(m.v.pocitadla.celkem)} − náklady ${kc(m.v.vydaje.celkem)} = `, h('b', null, kc(r.zaklad))]),
      h('p', { class: 'trzby-rozdeleni-vypocet' }, `${formatProcent(r.procentoPpm)}${r.odecet ? ` − ${kc(r.odecet)}` : ''} = `, h('b', null, kc(r.pot))),
      h('div', { class: 'trzby-podily' }, r.podily.map((p) => h('span', null, p.jmeno, h('b', null, kc(p.castka))))),
      r.zbytek ? h('small', { class: 'vedlejsi' }, `Kontrolní součet ${kc(r.kontrolni)} · podíly jsou po zaokrouhlení dohromady o ${kc(Math.abs(r.zbytek))} ${r.zbytek > 0 ? 'menší' : 'větší'}`) : null,
      r.poznamka ? h('small', { class: 'vedlejsi trzby-rozdeleni-pozn' }, r.poznamka) : null);
  }
  return h('li', null, h('section', { class: 'karta trzby-rozdeleni-mesic' },
    h('div', { class: 'trzby-rozdeleni-hlava' },
      h('h3', null, velke(NAZVY_MESICU[m.mesic - 1])),
      r.rucne ? h('span', { class: 'stitek' }, 'ručně') : null,
      h('b', null, r.pot == null ? '' : kc(r.pot)),
      h('button', { class: 'tl svetle', type: 'button', 'aria-label': `Upravit rozdělení ${NAZVY_MESICU[m.mesic - 1]}`, onclick: upravit }, 'Upravit')),
    obsah));
}

/** Úprava rozdělení měsíce: podle pravidla nebo ručně, odečet z podílu, poznámka. Uloží se do výčetky měsíce. */
async function upravitMesic(ctx, rok, m, nastaveni) {
  const puvodni = m.radek.vstup.rozdeleni || {};
  let rucne = String(puvodni.zaklad ?? '').trim() !== '';
  const zaklad = h('input', { class: 'vstup trzby-vstup', inputmode: 'tel', value: puvodni.zaklad || '', 'aria-label': 'Tržba minus náklad ručně', 'data-pole': 'zaklad' });
  const odecet = h('input', { class: 'vstup trzby-vstup', inputmode: 'tel', value: puvodni.odecet || '', placeholder: '0', 'aria-label': 'Odečíst z podílu', 'data-pole': 'odecet' });
  const poznamka = h('input', { class: 'vstup', value: puvodni.poznamka || '', placeholder: 'Proč (nepovinné)', 'aria-label': 'Poznámka k rozdělení', maxlength: 200 });
  const volby = h('div', { class: 'trzby-druhy dva', role: 'radiogroup', 'aria-label': 'Jak počítat' });
  const nahled = h('div', { class: 'trzby-rozdeleni-nahled', 'aria-live': 'polite' });
  const zprava = h('div');
  const pravidloText = m.v.pocitadla.celkem > 0 && !m.v.chyby.length
    ? `Počítadla ${kc(m.v.pocitadla.celkem)} − náklady ${kc(m.v.vydaje.celkem)} = ${kc(m.v.pocitadla.celkem - m.v.vydaje.celkem)}`
    : 'Počítadla ve výčetce ještě nejsou vyplněná.';
  const roz = () => ({ zaklad: rucne ? zaklad.value.replace(/[\s ]/g, '') : '', odecet: odecet.value.replace(/[\s ]/g, ''), poznamka: poznamka.value.trim() });
  const prekresli = () => {
    nahrad(volby, [[false, 'Podle pravidla', pravidloText], [true, 'Ručně', 'Napíšeš „tržba minus náklad“ sám']].map(([hodnota, nazev, popis]) => h('button', {
      type: 'button', role: 'radio', 'aria-checked': String(rucne === hodnota), class: rucne === hodnota ? 'vybrany' : '',
      onclick: () => {
        rucne = hodnota;
        // Poznámka k převzatému ručnímu číslu („Z tabulky …“) po přepnutí na pravidlo už neplatí.
        if (!rucne && /^Z tabulky/.test(poznamka.value)) poznamka.value = '';
        prekresli();
        if (rucne) zaklad.focus();
      },
    }, h('b', null, nazev), h('small', null, popis))));
    zaklad.parentElement && (zaklad.parentElement.hidden = !rucne);
    const x = vypocetRozdeleni(m.v, roz(), nastaveni);
    for (const [pole, text] of [[zaklad, rucne ? zaklad.value : ''], [odecet, odecet.value]]) pole.classList.toggle('chyba', Boolean(cteniCisla(text, { zaporne: pole === zaklad }).chyba));
    nahrad(nahled, x.pot == null
      ? h('p', { class: 'vedlejsi' }, x.chyby[0]?.text || 'Zatím nejde spočítat.')
      : h('div', null,
        h('div', { class: 'trzby-radek-souhrn' }, h('span', null, 'Tržba minus náklad'), h('b', null, kc(x.zaklad))),
        h('div', { class: 'trzby-radek-souhrn celkem' }, h('span', null, `${formatProcent(x.procentoPpm)}${x.odecet ? ` − ${kc(x.odecet)}` : ''}`), h('b', null, kc(x.pot))),
        h('div', { class: 'trzby-podily' }, x.podily.map((p) => h('span', null, p.jmeno, h('b', null, kc(p.castka)))))));
  };
  for (const pole of [zaklad, odecet]) pole.addEventListener('input', prekresli);

  const ulozit = async (zavrit) => {
    const nove = roz();
    const x = vypocetRozdeleni(m.v, nove, nastaveni);
    if (x.chyby.length) { nahrad(zprava, h('p', { class: 'chyba-text' }, x.chyby[0].text)); return; }
    const vstup = structuredClone(m.radek.vstup);
    if (nove.zaklad || nove.odecet || nove.poznamka) vstup.rozdeleni = nove; else delete vstup.rozdeleni;
    try {
      await ctx.data.ulozTrzbu({ rok, mesic: m.mesic, vstup });
      // Rozpracovaná výčetka téhož měsíce v telefonu dostane nové rozdělení taky (aby ho pak nepřepsala).
      const koncept = nactiKoncept(rok, m.mesic);
      if (koncept) {
        const kv = { ...koncept.vstup };
        if (vstup.rozdeleni) kv.rozdeleni = vstup.rozdeleni; else delete kv.rozdeleni;
        ulozKoncept(rok, m.mesic, kv);
      }
      if (googlePripojeno(ctx) && ctx.data.rezim !== 'ukazka') {
        const naklady = await ctx.data.naklady(rok);
        try {
          await propsat(ctx, { rok, mesic: m.mesic, vstup }, naklady);
          toast('Uloženo a propsáno do Google tabulek ✓');
        } catch (e) { toast(`Uloženo v appce ✓ ${e.message}`, 'chyba'); }
      } else toast('Rozdělení uloženo ✓');
      zavrit(true);
    } catch (e) { nahrad(zprava, h('p', { class: 'chyba-text' }, e.message)); }
  };

  const obsah = (zavrit) => h('div', null,
    volby,
    h('label', { class: 'pole' }, h('span', null, 'Tržba minus náklad (Kč)'), zaklad),
    h('label', { class: 'pole' }, h('span', null, 'Odečíst z podílu (Kč, nepovinné)'), odecet),
    h('label', { class: 'pole' }, h('span', null, 'Poznámka'), poznamka),
    nahled, zprava,
    h('button', { class: 'tl zelene velke plne', type: 'button', onclick: () => ulozit(zavrit) }, 'Uložit'));
  const p = panel({ titulek: `Rozdělení – ${nazevMesice(rok, m.mesic)}`, podtitulek: 'Uloží se k výčetce měsíce a propíše do tvé tabulky.', obsah });
  prekresli();
  return Boolean(await p);
}

/** Společníci, jejich podíly a kolik procent z tržby minus náklad se rozděluje. */
async function nastavitPodily(ctx) {
  const n = structuredClone(nastaveniRozdeleni(ctx));
  n.osoby = n.osoby?.length ? n.osoby : [{ jmeno: '', podil: '' }];
  const procento = h('input', { class: 'vstup trzby-vstup', inputmode: 'decimal', value: n.procento || '15', 'aria-label': 'Kolik procent se rozděluje' });
  const seznam = h('div', { class: 'trzby-podily-nastaveni' });
  const soucet = h('p', { class: 'vedlejsi', 'aria-live': 'polite' });
  const zprava = h('div');
  const prepocitej = () => {
    const ppm = n.osoby.reduce((a, o) => a + cteniProcenta(o.podil).ppm, 0);
    soucet.textContent = `Dohromady ${formatProcent(ppm)}${ppm > 1_000_000 ? ' – víc než 100 %!' : ppm < 1_000_000 ? ' – zbytek zůstává ve firmě' : ''}`;
    soucet.classList.toggle('chyba-text', ppm > 1_000_000);
  };
  const vykresli = () => {
    nahrad(seznam, n.osoby.map((o, i) => {
      const jmeno = h('input', { class: 'vstup', value: o.jmeno, placeholder: 'Jméno', 'aria-label': `Společník ${i + 1} – jméno` });
      const podil = h('input', { class: 'vstup trzby-vstup', inputmode: 'decimal', value: o.podil, placeholder: '%', 'aria-label': `Společník ${i + 1} – podíl v %` });
      jmeno.addEventListener('input', () => { o.jmeno = jmeno.value; });
      podil.addEventListener('input', () => { o.podil = podil.value; podil.classList.toggle('chyba', Boolean(cteniProcenta(podil.value).chyba)); prepocitej(); });
      return h('div', { class: 'trzby-podil-radek' }, jmeno, podil, h('span', null, '%'),
        h('button', { class: 'trzby-smazat', type: 'button', 'aria-label': `Odebrat ${o.jmeno || 'společníka'}`, onclick: () => { n.osoby.splice(i, 1); vykresli(); } }, '✕'));
    }));
    prepocitej();
  };
  vykresli();
  return Boolean(await panel({
    titulek: 'Podíly společníků',
    podtitulek: 'Stejně jako řádek 1 a 2 v tvé tabulce. Když podíly změníš, změň je i tam – tabulka pak nahlásí, že jí vychází něco jiného.',
    obsah: (zavrit) => h('div', null,
      h('label', { class: 'pole' }, h('span', null, 'Kolik procent z „tržba minus náklad“ se rozděluje'), procento),
      seznam,
      h('button', { class: 'tl svetle', type: 'button', onclick: () => { n.osoby.push({ jmeno: '', podil: '' }); vykresli(); } }, '+ Přidat společníka'),
      soucet, zprava,
      h('button', {
        class: 'tl zelene velke plne', type: 'button',
        onclick: async () => {
          const nove = { procento: procento.value.trim(), osoby: n.osoby.filter((o) => o.jmeno.trim() || o.podil.trim()).map((o) => ({ jmeno: o.jmeno.trim(), podil: o.podil.trim() })) };
          const chyba = cteniProcenta(nove.procento).chyba || nove.osoby.map((o) => (!o.jmeno ? 'Doplň jméno.' : cteniProcenta(o.podil).chyba)).find(Boolean)
            || (nove.osoby.reduce((a, o) => a + cteniProcenta(o.podil).ppm, 0) > 1_000_000 ? 'Podíly dávají víc než 100 %.' : null);
          if (chyba) { nahrad(zprava, h('p', { class: 'chyba-text' }, chyba)); return; }
          try {
            await ctx.data.ulozNastaveni('spravce_rozdeleni', nove);
            ctx.zaklad.nastaveni.spravce_rozdeleni = nove;
            toast('Podíly uložené ✓');
            zavrit(true);
          } catch (e) { nahrad(zprava, h('p', { class: 'chyba-text' }, e.message)); }
        },
      }, 'Uložit')),
  }));
}
