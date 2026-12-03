// Společné kousky záložky Tržby (jen správce): formáty, přepínání sekcí a propisování do Google tabulek.
// Do Google posílá měsíc (výčetka + náklady), rozdělení a srovnání let, a zvlášť odvozy do banky. Obousměrně
// (Michal 3. 12.): výčetku, náklady a rozdělení jde přepsat i v tabulce – skript tabulky pošle změny do appky.
// Každá tabulka si čísla spočítá vlastními vzorci a vrátí, jestli jí vyšlo totéž (kontrola).
import { h, toast } from '../ui.js';
import {
  vypocetTrzby, vypocetRozdeleni, nakladyMesice, VYCHOZI_ROZDELENI, NAZVY_MESICU, formatDatum, formatCas, dnesISO,
} from '../logika.js';

export const kc = (n) => `${new Intl.NumberFormat('cs-CZ').format(n)} Kč`;
export const ks = (n) => `${new Intl.NumberFormat('cs-CZ').format(n)} ks`;
export const cislo = (n) => new Intl.NumberFormat('cs-CZ').format(n);
export const velke = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const nazevMesice = (rok, mesic) => `${velke(NAZVY_MESICU[mesic - 1])} ${rok}`;
export const kdy = (ts) => (ts ? `${formatDatum(dnesISO(new Date(ts)))} ${formatCas(ts)}` : '');
export const datumKratce = (iso) => (iso ? `${Number(iso.slice(8, 10))}. ${Number(iso.slice(5, 7))}.` : '');

/** Rok z adresy (?rok=2026), jinak letošek. */
export function rokZAdresy(ctx) {
  const r = Number(ctx.parametry().get('rok'));
  return r >= 2020 && r <= 2100 ? r : Number(ctx.dnes.slice(0, 4));
}

export const SEKCE_TRZEB = [
  ['', 'Měsíce'], ['naklady', 'Náklady'], ['pocitadla', 'Počítadla'], ['rozdeleni', 'Rozdělení'], ['vycetka', 'Výčetka'], ['banka', 'Banka'],
  ['flotily', 'Flotily'], ['srovnani', 'Srovnání'],
];
/** Přepínač sekcí a roku nahoře v Tržbách. */
export function navigaceTrzeb(aktivni, rok, popisRoku) {
  const adresa = (sekce, r) => `#/trzby${sekce ? `/${sekce}` : ''}?rok=${r}`;
  return h('div', null,
    h('nav', { class: 'trzby-sekce', 'aria-label': 'Sekce tržeb' }, SEKCE_TRZEB.map(([klic, nazev]) => h('a', {
      class: klic === aktivni ? 'aktivni' : '', href: adresa(klic, rok), 'aria-current': klic === aktivni ? 'page' : null,
    }, nazev))),
    h('nav', { class: 'tyden-prepinac', 'aria-label': 'Rok' },
      h('a', { class: 'tyden-sipka', href: adresa(aktivni, rok - 1), 'aria-label': 'Předchozí rok' }, '‹'),
      h('div', { class: 'tyden-text' }, h('b', null, `Rok ${rok}`), popisRoku ? h('span', null, popisRoku) : null),
      h('a', { class: 'tyden-sipka', href: adresa(aktivni, rok + 1), 'aria-label': 'Další rok' }, '›')));
}

export const nastaveniRozdeleni = (ctx) => ctx.zaklad.nastaveni.spravce_rozdeleni || VYCHOZI_ROZDELENI;

// Rozpracovaná (neuložená) výčetka měsíce v telefonu.
const KLIC_KONCEPTU = (rok, mesic) => `mycka.trzby.koncept.${rok}-${mesic}`;
export function nactiKoncept(rok, mesic) { try { return JSON.parse(localStorage.getItem(KLIC_KONCEPTU(rok, mesic))); } catch { return null; } }
export function ulozKoncept(rok, mesic, vstup) { try { localStorage.setItem(KLIC_KONCEPTU(rok, mesic), JSON.stringify({ vstup, kdy: new Date().toISOString() })); } catch { /* bez úložiště */ } }
export function smazKoncept(rok, mesic) { try { localStorage.removeItem(KLIC_KONCEPTU(rok, mesic)); } catch { /* bez úložiště */ } }

// ---------- Google tabulky ----------
export const googleNastaveni = (ctx) => ctx.zaklad.nastaveni.spravce_trzby_google || {};
export const googlePripojeno = (ctx) => Boolean(googleNastaveni(ctx).url && googleNastaveni(ctx).klic);
/** Uloží změnu nastavení Google (sloučí s tím, co už je). */
export async function ulozGoogle(ctx, zmena) {
  const nove = { ...googleNastaveni(ctx), ...zmena };
  await ctx.data.ulozNastaveni('spravce_trzby_google', nove);
  ctx.zaklad.nastaveni.spravce_trzby_google = nove;
  return nove;
}

export async function poslat(google, telo) {
  if (!google?.url || !google?.klic) throw new Error('Google tabulka není připojená.');
  let r;
  try {
    // text/plain = jednoduchý požadavek, Google Apps Script ho přijme bez dalšího ověřování prohlížečem
    r = await fetch(google.url, { method: 'POST', body: JSON.stringify({ klic: google.klic, ...telo }), headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow' });
  } catch {
    throw new Error('Google tabulka teď neodpovídá (signál?) – propíšeš ji pak z přehledu roku.');
  }
  const odpoved = await r.json().catch(() => null);
  if (!r.ok || !odpoved?.ok) throw new Error(odpoved?.chyba || `Google odpověděl ${r.status}.`);
  return odpoved;
}

/** Co se o měsíci posílá do Google: výčetka, její náklady, výsledky appky, rozdělení a tržba pro srovnání let. */
export function teloMesice(ctx, radek, naklady) {
  const { rok, mesic, vstup } = radek;
  const mesicni = nakladyMesice(naklady, rok, mesic)
    .sort((a, b) => String(a.datum || '').localeCompare(String(b.datum || '')));
  const v = vypocetTrzby(vstup, { naklady: mesicni });
  const roz = vypocetRozdeleni(v, vstup.rozdeleni, nastaveniRozdeleni(ctx));
  const { vydaje: _stare, rozdeleni: _roz, ...vycetka } = vstup || {};
  return {
    v,
    telo: {
      akce: 'mesic', rok, mesic, nazev: nazevMesice(rok, mesic), vstup: vycetka,
      naklady: mesicni.map((n) => ({
        id: n.id || null,   // obousměrně: tabulka si id pamatuje a úpravu řádku pošle zpátky k tomu správnému nákladu
        datum: n.datum || null, druh: n.druh, popis: n.popis || '', komu: n.komu || '', castka: n.castka,
        zeSvych: Boolean(n.ze_svych), proplaceno: n.proplaceno || null,
      })),
      vysledek: {
        bankovky: v.bankovkyCelkem, mince: v.minceCelkem, trzba: v.trzbaCelkem, vydaje: v.vydaje.celkem,
        poVydajich: v.poVydajich, pocitadla: v.pocitadla.celkem, karty: v.pocitadla.karty, flotily: v.pocitadla.flotily,
      },
      rozdeleni: roz.pot == null ? null : {
        zaklad: roz.zaklad, procentoPpm: roz.procentoPpm, odecet: roz.odecet, pot: roz.pot,
        podily: roz.podily.map((p) => ({ jmeno: p.jmeno, castka: p.castka })),
      },
      srovnani: v.pocitadla.celkem > 0 ? { castka: v.pocitadla.celkem } : null,
    },
  };
}

/** Pošle měsíc do Google tabulek. Tabulky vrátí, jestli jim vzorce vyšly stejně – když ne, je to chyba. */
export async function propsat(ctx, radek, naklady) {
  if (ctx.data.rezim === 'ukazka') throw new Error('v ukázce se do Google neposílá');
  const { v, telo } = teloMesice(ctx, radek, naklady);
  if (v.chyby.length) throw new Error(`${telo.nazev}: ve výčetce je políčko, které nejde přečíst.`);
  const odpoved = await poslat(googleNastaveni(ctx), telo);
  if (!odpoved.kontrola?.ok) {
    throw new Error(`Pozor, Google tabulka spočítala něco jinak (${(odpoved.kontrola?.rozdily || []).join(', ') || 'neznámý rozdíl'}).`);
  }
  const ted = new Date().toISOString();
  await ctx.data.oznacGoogle({ rok: radek.rok, mesic: radek.mesic, kdy: ted });
  await ulozGoogle(ctx, { posledni: ted });
  if (odpoved.upozorneni?.length) toast(odpoved.upozorneni.join(' '));
  return odpoved;
}

/** Po změně nákladů pošle dotčené měsíce znovu (jen spočítané a jen s připojenou tabulkou). */
export async function poZmeneNakladu(ctx, mesice) {
  if (!googlePripojeno(ctx) || ctx.data.rezim === 'ukazka') return;
  const unikatni = [...new Map(mesice.map((m) => [`${m.rok}-${m.mesic}`, m])).values()];
  for (const rok of [...new Set(unikatni.map((m) => m.rok))]) {
    const [radky, naklady] = await Promise.all([ctx.data.trzby(rok), ctx.data.naklady(rok)]).catch(() => [[], []]);
    for (const m of unikatni.filter((x) => x.rok === rok)) {
      const radek = radky.find((x) => x.mesic === m.mesic);
      if (!radek) continue;
      try {
        await propsat(ctx, radek, naklady);
        toast(`${nazevMesice(rok, m.mesic)} propsán do Google ✓`);
      } catch (e) { toast(`Uloženo v appce ✓ ${e.message}`, 'chyba'); }
    }
  }
}

/** Odvozy roku do seznamu „Do banky“ v tabulce Rozdělení financí. */
export async function propsatBanku(ctx, rok, { tise = false } = {}) {
  if (!googlePripojeno(ctx) || ctx.data.rezim === 'ukazka') return false;
  const ceka = { ...(googleNastaveni(ctx).bankaCeka || {}), [rok]: true };
  await ulozGoogle(ctx, { bankaCeka: ceka });
  try {
    const odvozy = await ctx.data.odvozy(rok);
    const soucet = odvozy.reduce((a, o) => a + o.castka, 0);
    const odpoved = await poslat(googleNastaveni(ctx), {
      akce: 'banka', rok, soucet, odvozy: odvozy.map((o) => ({ datum: o.datum, castka: o.castka, poznamka: o.poznamka || '' })),
    });
    if (!odpoved.kontrola?.ok) throw new Error(`Pozor, Google tabulka spočítala něco jinak (${(odpoved.kontrola?.rozdily || []).join(', ')}).`);
    const hotovo = { ...(googleNastaveni(ctx).bankaCeka || {}) };
    delete hotovo[rok];
    await ulozGoogle(ctx, { bankaCeka: hotovo, banka: { ...(googleNastaveni(ctx).banka || {}), [rok]: new Date().toISOString() } });
    if (!tise) toast('Odvozy propsané do Rozdělení financí ✓');
    return true;
  } catch (e) {
    if (!tise) toast(`Uloženo v appce ✓ ${e.message}`, 'chyba');
    return false;
  }
}
