// Odečet motohodin (v pondělí a ve čtvrtek, zapsat jde kdykoli): jedno místo, odkud si je berou všechny plány.
import { h, toast, potvrd, panel } from '../ui.js';
import {
  BOXY, radyOdectu, kontrolaOdectu, neobvyklyOdecet, formatDatum, pridejDny, stavyPlanu, formatZbyva, nazevDne,
} from '../logika.js';
import { hlavicka, obrazovka, pruhUkazky, stitekStavu, fotkySNavodem, nahledFotek, nahrajFotkyBezpecne } from './spolecne.js';
import { nactiStavy } from './dnes.js';
import { odskrtniOdecet } from './odecty.js';

export async function obrazovkaMotohodiny(ctx) {
  const odecty = await ctx.data.odecty({ od: pridejDny(ctx.dnes, -120) });
  const rady = radyOdectu(odecty);
  let datum = ctx.dnes;

  const vstupy = new Map();
  // Fotky počítadel k dnešnímu odečtu (nepovinné): už uložené + nové.
  const fotkyKDatu = (d) => [...new Set(odecty.filter((o) => o.datum === d).flatMap((o) => (Array.isArray(o.fotky) ? o.fotky : [])))];
  const fotkyDne = fotkyKDatu(datum);
  const foto = fotkySNavodem('motohodiny', { popis: fotkyDne.length ? 'Přidat fotku displeje' : 'Vyfotit displej', galerie: true });
  const radkyBoxu = BOXY.map((b) => {
    const rada = rady.get(b) || [];
    const posl = rada[rada.length - 1];
    const dnesni = rada.find((o) => o.datum === datum);
    const vstup = h('input', {
      class: 'vstup velky', type: 'text', inputmode: 'numeric', pattern: '[0-9]*', autocomplete: 'off',
      'aria-label': `Motohodiny ${ctx.misto(b)}`, placeholder: posl ? String(posl.mth) : '',
      value: dnesni ? String(dnesni.mth) : '',
    });
    const hlaska = h('div');
    vstupy.set(b, { vstup, hlaska, rada });
    vstup.addEventListener('input', () => { vstup.value = vstup.value.replace(/\D/g, ''); zkontroluj(b); });
    return h('div', { class: 'pole' },
      h('div', { class: 'radek', style: { marginBottom: '6px' } },
        h('label', { class: 'hlavni', style: { fontWeight: 700, fontSize: '1.1rem', whiteSpace: 'nowrap', flex: '1 0 auto' } }, ctx.misto(b)),
        h('span', { class: 'tlumene', style: { fontSize: '.9rem', textAlign: 'right' } }, posl ? `minule ${posl.mth} (${formatDatum(posl.datum)}${posl.robot ? ', 🤖 z panelu' : ''})` : 'zatím bez odečtu')),
      vstup, hlaska);
  });

  function zkontroluj(b) {
    const { vstup, hlaska, rada } = vstupy.get(b);
    const hodnota = vstup.value ? Number(vstup.value) : null;
    vstup.classList.remove('chyba');
    hlaska.replaceChildren();
    if (hodnota == null) return true;
    const predchozi = rada.filter((o) => o.datum !== datum);
    const chyba = kontrolaOdectu(predchozi, datum, hodnota);
    if (chyba) {
      vstup.classList.add('chyba');
      hlaska.append(h('div', { class: 'chyba-text' }, chyba));
      return false;
    }
    const varovani = neobvyklyOdecet(predchozi, datum, hodnota);
    if (varovani) hlaska.append(h('div', { class: 'varovani-text' }, `⚠️ ${varovani}`));
    return true;
  }

  const ulozit = h('button', {
    class: 'tl plne velke',
    onclick: async () => {
      const radky = [];
      let vse = true;
      for (const [b, { vstup }] of vstupy) {
        if (!zkontroluj(b)) vse = false;
        if (vstup.value) radky.push({ misto_id: b, datum, mth: Number(vstup.value) });
      }
      if (!vse) { toast('Oprav červeně označená čísla.', 'chyba'); return; }
      if (!radky.length) { toast('Zadej aspoň jedno číslo.', 'chyba'); return; }
      if (radky.length < BOXY.length && !await potvrd('Uložit jen část?', `Vyplněno ${radky.length} z 5 boxů. Zbytek můžeš doplnit později.`, { ano: 'Uložit' })) return;
      ulozit.disabled = true;
      try {
        const nove = await nahrajFotkyBezpecne(ctx, foto.soubory(), 'motohodiny');
        // Fotky patří ke všem boxům odečtu; bez fotek se pole neposílá, aby se nepřepsaly dřív uložené.
        if (nove.length) for (const r of radky) r.fotky = [...fotkyDne, ...nove];
        const v = await ctx.data.ulozOdecty(radky);
        if (radky.length === BOXY.length) await odskrtniOdecet(ctx, 'mth', datum);
        toast(v?.vFronte ? 'Uloženo v telefonu, odešle se, až bude signál.' : 'Motohodiny uložené ✓');
        if (!v?.vFronte) vysledek.replaceChildren(await souhrn(ctx));
        else ulozit.disabled = false;
      } catch (e) { ctx.chyba(e); ulozit.disabled = false; }
    },
  }, 'Uložit motohodiny');

  const vysledek = h('div');
  const historie = tabulkaHistorie(ctx, rady, fotkyKDatu);

  return h('div', null,
    hlavicka(ctx, 'Motohodiny', { pod: `odečet ${nazevDne(datum)} ${formatDatum(datum)}`, zpet: true }),
    obrazovka(
      pruhUkazky(ctx),
      h('div', { class: 'pruh info' }, 'ℹ️', h('div', null, [...rady.values()].some((r) => r.some((o) => o.robot && o.datum >= pridejDny(ctx.dnes, -3)))
        ? 'Motohodiny čte každý večer ve 21:00 z panelu robot (🤖, i s fotkou obrazovky OPH). Ručně je opiš, jen když chybí: počítadlo motohodin (OPH) na panelu každého boxu, celé číslo, bez desetin.'
        : 'Opiš počítadlo motohodin (OPH) na panelu každého boxu. Celé číslo, bez desetin.')),
      h('section', { class: 'karta' }, radkyBoxu,
        h('div', { class: 'pole motohodiny-fotky' },
          h('div', { class: 'label' }, '📷 Fotka displeje s motohodinami (nepovinné)'),
          nahledFotek(ctx, fotkyDne, 'Fotka počítadla'),
          foto.uzel),
        ulozit),
      vysledek,
      historie));
}

async function souhrn(ctx) {
  const { stavy } = await nactiStavy(ctx);
  const mth = stavy.filter((s) => s.plan.typ === 'mth' && s.stav !== 'nezname').sort((a, b) => a.zbyvaMth - b.zbyvaMth);
  return h('section', { class: 'karta' },
    h('h2', null, '✓ Uloženo. Co z toho vychází:'),
    h('ul', { class: 'seznam' }, mth.slice(0, 6).map((s) => h('li', null, h('div', { class: 'radek' },
      h('div', { class: 'hlavni' },
        h('div', { class: 'nazev' }, `${s.plan.nazev} – ${ctx.misto(s.misto_id)}`),
        h('div', { class: 'vedlejsi' }, `zbývá ${s.zbyvaMth} mth · ${formatZbyva(s.zbyvaDni)}`)),
      stitekStavu(s))))),
    h('a', { class: 'tl svetle plne', href: '#/', style: { marginTop: '14px' } }, 'Hotovo'));
}

function tabulkaHistorie(ctx, rady, fotkyKDatu) {
  const data = [...new Set([...rady.values()].flat().map((o) => o.datum))].sort().slice(-5).reverse();
  if (!data.length) return null;
  return h('details', { class: 'karta sekce-rutiny' },
    h('summary', null, h('span', null, '📈 Poslední odečty')),
    h('div', { class: 'sekce-obsah', style: { overflowX: 'auto' } },
      h('table', { class: 'tabulka' },
        h('thead', null, h('tr', null, h('th', null, ''), data.map((d) => h('th', { class: 'cislo' }, formatDatum(d))))),
        h('tbody', null, BOXY.map((b) => h('tr', null,
          h('td', null, ctx.misto(b)),
          data.map((d) => {
            const o = (rady.get(b) || []).find((x) => x.datum === d);
            return h('td', { class: 'cislo', title: o?.robot ? 'Přečetl robot z panelu' : null }, o ? `${o.mth}${o.robot ? ' 🤖' : ''}` : '–');
          }))),
        h('tr', null, h('td', null, 'Fotky'), data.map((d) => {
          const cesty = fotkyKDatu(d);
          return h('td', { class: 'cislo' }, cesty.length ? h('button', {
            class: 'tl text', type: 'button', 'aria-label': `Fotky počítadel ${formatDatum(d)}`,
            onclick: () => panel({ titulek: `Fotky počítadel ${formatDatum(d)}`, obsah: () => nahledFotek(ctx, cesty, 'Fotka počítadla') }),
          }, `📷 ${cesty.length}`) : '–');
        }))))));
}
