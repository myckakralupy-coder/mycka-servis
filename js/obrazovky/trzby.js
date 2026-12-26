// Tržby – jen pro správce (databáze je nikomu jinému nevydá). Sekce: Měsíce (výčetka jako Michalův Excel),
// Náklady, Rozdělení financí, Výčetka (výčetka do banky a odvozy), Banka (bankovní účet Fio), Flotily (kdo zaplatil)
// a Srovnání let.
// Počítá se v celých korunách. Výčetka a náklady jsou jen v appce; do Michalových Google tabulek se propíše
// rozdělení a tržba do Srovnání let (tabulky počítají svými vzorci a vrátí, jestli jim vyšlo totéž).
// Rozpracované počítání se průběžně drží v telefonu, nic se neztratí.
import { h, panel, potvrd, toast, nahrad } from '../ui.js';
import { hlavicka, obrazovka, pruhUkazky } from './spolecne.js';
import {
  vypocetTrzby, souhrnRokuTrzeb, cteniCisla, vypocetRozdeleni, nakladyMesice, dluhFirmy, druhNakladu,
  TRZBY_BANKOVKY, TRZBY_MINCE, TRZBY_DROBNE, DRUHY_VYDAJU, NAZVY_MESICU, panelZaMesic, dnesISO, formatCas, a5Mesice, formatDatum,
} from '../logika.js';
import {
  kc, ks, velke, nazevMesice, kdy, datumKratce, rokZAdresy, navigaceTrzeb, nastaveniRozdeleni,
  googleNastaveni, googlePripojeno, ulozGoogle, poslat, propsat, nactiKoncept, ulozKoncept, smazKoncept,
} from './trzby_spolecne.js';
import { obrazovkaNakladu, formularNakladu } from './trzby_naklady.js';
import { obrazovkaRozdeleni } from './trzby_rozdeleni.js';
import { obrazovkaBanky } from './trzby_banka.js';
import { obrazovkaPocitadel } from './trzby_pocitadla.js';
import { obrazovkaSrovnani } from './trzby_srovnani.js';
import { obrazovkaUctu } from './trzby_ucet.js';
import { obrazovkaFlotil } from './trzby_flotily.js';

export function prazdnyVstup() {
  return {
    bankovky: Object.fromEntries(TRZBY_BANKOVKY.map((n) => [n, ''])),
    trezor: Object.fromEntries(TRZBY_MINCE.map((n) => [n, { pocet: '', kasa: '', menicka: '' }])),
    vysavace: Object.fromEntries(TRZBY_MINCE.map((n) => [n, { pocet: '', kasa: '' }])),
    drobne: Object.fromEntries(TRZBY_DROBNE.map((n) => [n, { kasa: '', trezor: '', vysavace: '', poskozene: '' }])),
    terminal: '',
    vydaje: [],
    pocitadla: { cash: '', karty: '', vysavace_cash: '', vysavace_karty: '', flotily: '' },
    kasy: { kasa1: { soucet: '', utraty: '', chybelo: '' }, kasa2: { soucet: '', utraty: '', chybelo: '' } },
    zasobniky: { 20: '', 50: '' },
    poznamka: '',
  };
}
/** Uložený vstup doplněný o chybějící políčka (aby formulář měl vše). */
function uplnyVstup(v) {
  const p = prazdnyVstup();
  const spoj = (a, b) => {
    if (Array.isArray(a)) return Array.isArray(b) ? structuredClone(b) : a;
    if (a && typeof a === 'object') return Object.fromEntries(Object.keys({ ...a, ...(b || {}) }).map((k) => [k, spoj(a[k], b?.[k])]));
    return b ?? a;
  };
  return spoj(p, v || {});
}
const cesta = (obj, p) => p.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
function nastavCestu(obj, p, hodnota) {
  const klice = p.split('.');
  let o = obj;
  for (const k of klice.slice(0, -1)) o = (o[k] ??= {});
  o[klice.at(-1)] = hodnota;
}

export async function obrazovkaTrzby(ctx, parametr) {
  // Tržby vidí správce a nahlížející s oblastí „trzby“ (jen čte – zápisy odmítne data.js i databáze).
  if (!ctx.smi('trzby')) return h('div', null, hlavicka(ctx, 'Tržby'), obrazovka(h('div', { class: 'pruh chyba' }, 'Tržby vidí jen správce.')));
  const m = /^(\d{4})-(\d{1,2})$/.exec(parametr || '');
  if (m) return mesicTrzeb(ctx, Number(m[1]), Number(m[2]));
  if (parametr === 'naklady') return obrazovkaNakladu(ctx);
  if (parametr === 'rozdeleni') return obrazovkaRozdeleni(ctx);
  // Michal 1. 12.: záložka Banka je bankovní účet Fio, výčetka a odvozy jsou ve Výčetce (stará adresa „ucet“ vede na Banku).
  if (parametr === 'vycetka') return obrazovkaBanky(ctx);
  if (parametr === 'banka' || parametr === 'ucet') return obrazovkaUctu(ctx);
  // Michal 1. 12.: flotily – kdo zaplatil a kdo dluží (útrata z A5, platby z Fio)
  if (parametr === 'flotily') return obrazovkaFlotil(ctx);
  if (parametr === 'pocitadla') return obrazovkaPocitadel(ctx);
  if (parametr === 'srovnani') return obrazovkaSrovnani(ctx);
  return rokTrzeb(ctx);
}

// =====================================================================
// Rok: přehled po měsících
// =====================================================================
async function rokTrzeb(ctx) {
  const rok = rokZAdresy(ctx);
  const [radky, naklady, kProplaceni, a5] = await Promise.all([
    ctx.data.trzby(rok), ctx.data.naklady(rok), ctx.data.nakladyKProplaceni().catch(() => []),
    nactiA5(ctx, `${rok}-01-01`, `${rok}-12-31`),
  ]);
  const s = souhrnRokuTrzeb(radky, naklady);
  const pripojeno = googlePripojeno(ctx);
  const cekaji = s.mesice.filter((x) => x.radek && !x.radek.google_odeslano && !x.vypocet.chyby.length);
  const maxTrzba = Math.max(1, ...s.mesice.map((x) => x.vypocet?.pocitadla.celkem || 0), ...s.mesice.map((x) => x.vypocet?.trzbaCelkem || 0));
  const letos = Number(ctx.dnes.slice(0, 4));
  const aktualni = Number(ctx.dnes.slice(5, 7));
  const dluh = dluhFirmy(kProplaceni);
  // Od nejnovějšího měsíce ke staršímu; měsíce, které teprve přijdou, až na konec.
  const jeBudouci = (x) => rok > letos || (rok === letos && x.mesic > aktualni);
  const poradiMesicu = [...s.mesice].sort((a, b) => (jeBudouci(a) - jeBudouci(b)) || b.mesic - a.mesic);

  return h('div', null,
    hlavicka(ctx, 'Tržby', { pod: 'Jen pro tebe – zaměstnanci je nevidí' }),
    obrazovka(
      pruhUkazky(ctx),
      navigaceTrzeb('', rok, `${s.mesice.filter((x) => x.radek).length} měsíců spočítaných`),
      dluh.celkem ? h('a', { class: 'pruh info trzby-dluh-pruh', href: `#/trzby/naklady?rok=${rok}` }, '💸',
        h('div', null, 'Firma ti dluží ', h('b', null, kc(dluh.celkem)), ' za nákupy ze tvých peněz →')) : null,
      h('section', { class: 'karta trzby-rok' },
        h('div', { class: 'trzby-velke' },
          h('div', null, h('span', null, 'Celková tržba (panel)'), h('b', null, kc(s.celkem.pocitadla))),
          h('div', null, h('span', null, 'Hotově spočítáno'), h('b', null, kc(s.celkem.trzba)))),
        h('dl', { class: 'udaje' },
          h('div', null, h('dt', null, 'Náklady'), h('dd', null, kc(s.celkem.vydaje))),
          h('div', null, h('dt', null, 'Hotově po nákladech'), h('dd', null, kc(s.celkem.poVydajich))))),
      s.celkem.pocitadla ? h('details', { class: 'karta trzby-oddil trzby-report' },
        h('summary', null, h('span', { 'aria-hidden': 'true' }, '📊'), h('span', { class: 'trzby-oddil-nazev' }, `Celková tržba ${rok} – z čeho je`), h('b', null, kc(s.celkem.pocitadla))),
        [['Myčka hotově (panel)', s.celkem.cash], ['Myčka kartami (panel)', s.celkem.karty], ['Vysavače hotově', s.celkem.vysavaceCash],
          ['Vysavače kartami', s.celkem.vysavaceKarty], ['Flotily', s.celkem.flotily]].map(([popis, castka]) => h('div', { class: 'trzby-radek-souhrn' },
          h('span', null, popis), h('b', null, kc(castka)), h('small', null, `${Math.round((1000 * castka) / s.celkem.pocitadla) / 10} %`.replace('.', ',')))),
        h('div', { class: 'trzby-radek-souhrn celkem hlavni' }, h('span', null, 'Celková tržba'), h('b', null, kc(s.celkem.pocitadla))),
        h('p', { class: 'vedlejsi' }, 'Jen měsíce, kde jsou vyplněná čísla z panelu.')) : null,
      h('ul', { class: 'trzby-mesice' }, poradiMesicu.map((x) => {
        const v = x.vypocet;
        const budouci = jeBudouci(x);
        return h('li', null, h('a', { class: `trzby-mesic${x.radek ? '' : ' prazdny'}${budouci ? ' budouci' : ''}`, href: `#/trzby/${rok}-${x.mesic}` },
          h('span', { class: 'trzby-mesic-nazev' }, velke(NAZVY_MESICU[x.mesic - 1])),
          v ? h('span', { class: 'trzby-mesic-cisla' },
            h('b', null, v.pocitadla.celkem ? kc(v.pocitadla.celkem) : `hotově ${kc(v.trzbaCelkem)}`),
            h('small', null, `${v.pocitadla.celkem ? `hotově ${kc(v.trzbaCelkem)} · ` : 'panel zatím nevyplněný · '}po nákladech ${kc(v.poVydajich)}`),
            h('span', { class: 'trzby-pruh', 'aria-hidden': 'true' },
              h('i', { style: { width: `${Math.max(0, (100 * v.trzbaCelkem) / maxTrzba)}%` } }),
              v.pocitadla.celkem ? h('i', { class: 'pocitadla', style: { width: `${(100 * v.pocitadla.celkem) / maxTrzba}%` } }) : null))
            : h('span', { class: 'trzby-mesic-cisla' }, h('small', null, budouci ? '' : 'zatím nespočítáno')),
          v ? h('span', { class: 'trzby-stav' },
            v.chyby.length ? h('span', { class: 'stitek cerveny' }, 'chyba')
              : v.varovani.length ? h('span', { class: 'stitek oranzovy' }, `⚠️ ${v.varovani.length}`) : null,
            pripojeno && !budouci ? (x.radek.google_odeslano ? h('span', { class: 'stitek zeleny', title: 'V Google tabulce' }, '☁️ ✓')
              : h('span', { class: 'stitek', title: 'Čeká na propsání do Google tabulky' }, '☁️ …')) : null) : null));
      })),
      h('p', { class: 'trzby-legenda' }, h('i', { class: 'pocitadla' }), ' celková tržba z panelu (i karty a flotily) ', h('i', null), ' spočítaná hotovost'),
      kartaA5(ctx, rok, a5),
      kartaGoogle(ctx, { rok, radky, naklady, cekaji, pripojeno }),
      autoPropsat(ctx, rok, cekaji, naklady)));
}

// ---------- Platby z A5 (Michal 5. 12.: „napojit z A5 flotily a vysavače karty“ a „v přehledu tržeb výpis, kolik
// dělaly platby kartou za vysavače a za kolik promyli lidi, co to mají zdarma“) ----------
// Server webu je posílá každý den ve 20:00 (db/029): vysavače kartou z plateb po dnech, flotily, QR kódy a zdarma
// z útraty karet s osobním číslem. Mince A5 nevidí. Když data nejsou (starší měsíce, chyba), karta se neukáže.
async function nactiA5(ctx, od, doDne) {
  try {
    const [flotily, dny] = await Promise.all([
      ctx.data.flotily ? ctx.data.flotily().catch(() => null) : null,
      ctx.data.a5Dny ? ctx.data.a5Dny(od, doDne).catch(() => []) : [],
    ]);
    return { mesice: a5Mesice({ flotily, dny: dny || [], dnes: ctx.dnes }), odDnu: flotily?.stav?.a5_dny_od || null, stazeno: flotily?.stav?.a5_stazeno || null };
  } catch {
    return null;
  }
}

function kartaA5(ctx, rok, a5) {
  const mesice = [...(a5?.mesice?.values() || [])].filter((x) => x.mesic.startsWith(`${rok}-`) && (x.dny || x.utrata))
    .sort((a, b) => b.mesic.localeCompare(a.mesic));
  if (!mesice.length) return null;
  const ted = ctx.dnes.slice(0, 7);
  const cislo = new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 0 });
  const bunka = (castka, ma = true) => h('td', null, ma ? cislo.format(castka) : '–');
  return h('details', { class: 'karta trzby-oddil trzby-a5', open: true },
    h('summary', null, h('span', { 'aria-hidden': 'true' }, '💳'), h('span', { class: 'trzby-oddil-nazev' }, 'Platby z A5 po měsících'),
      h('small', null, a5.stazeno ? `stav ${kdy(a5.stazeno)}` : '')),
    h('div', { class: 'tabulka-obal' }, h('table', { class: 'trzby-a5-tabulka' },
      h('thead', null, h('tr', null, h('th', null, 'Kč'), h('th', null, 'Vysavače kartou'), h('th', null, 'Flotily'), h('th', null, 'QR kódy'), h('th', null, 'Zaměst­nanci'), h('th', null, 'Mytí zdarma'))),
      h('tbody', null, mesice.map((x) => h('tr', { class: x.mesic === ted ? 'bezi' : '' },
        h('th', null, h('a', { href: `#/trzby/${rok}-${Number(x.mesic.slice(5, 7))}` }, velke(NAZVY_MESICU[Number(x.mesic.slice(5, 7)) - 1])),
          x.mesic === ted ? h('small', null, 'zatím') : x.castecne ? h('small', null, 'část') : null),
        bunka(x.vysavaceKarta, x.dny), bunka(x.flotily, x.utrata), bunka(x.qr, x.utrata), bunka(x.zamestnanci, x.utrata), bunka(x.zdarma, x.utrata)))))),
    h('p', { class: 'vedlejsi' }, 'Vysavače kartou = platební karty u vysavačů (mince A5 nevidí). Flotily a QR kódy = útrata karet s osobním číslem, '
      + 'zaměstnanci = pracovní QR kódy, mytí zdarma = Erikova skupina – obojí se do tržby nepočítá. Chodí to z A5 každý večer ve 20:00, '
      + `druhy karet jdou změnit ve Flotilách.${mesice.some((x) => x.castecne) && a5.odDnu ? ` „Část“ = vysavače až od ${formatDatum(String(a5.odDnu).slice(0, 10))}.` : ''}`));
}

// Měsíce, které čekají na propsání (upravené v Google tabulce, uložené bez signálu…), se propíšou samy při otevření
// přehledu roku – nejvýš jednou za 10 minut, ať chyba Googlu nezdržuje každé otevření.
let autoPropis = { bezi: false, kdy: 0 };
function autoPropsat(ctx, rok, cekaji, naklady) {
  if (!cekaji.length || !googlePripojeno(ctx) || ctx.data.rezim === 'ukazka' || autoPropis.bezi || Date.now() - autoPropis.kdy < 10 * 60e3) return null;
  autoPropis = { bezi: true, kdy: Date.now() };
  setTimeout(async () => {
    let hotovo = 0;
    try {
      for (const x of [...cekaji].sort((a, b) => a.mesic - b.mesic)) {
        await propsat(ctx, x.radek, naklady);
        hotovo += 1;
      }
      autoPropis.kdy = 0;
      toast(`Propsáno do Google tabulek: ${hotovo} ${hotovo === 1 ? 'měsíc' : hotovo < 5 ? 'měsíce' : 'měsíců'} ✓`);
    } catch (e) {
      toast(`Do Google se nepropsalo: ${e.message}`, 'chyba');
    } finally {
      autoPropis.bezi = false;
      if (hotovo && location.hash.startsWith('#/trzby') && !/\/trzby\/\d/.test(location.hash)) ctx.obnov();
    }
  }, 400);
  return null;
}

function kartaGoogle(ctx, { rok, radky, naklady, cekaji, pripojeno }) {
  const google = googleNastaveni(ctx);
  return h('section', { class: 'karta trzby-google' },
    h('h2', null, '☁️ Google tabulky', pripojeno ? h('span', { class: 'stitek zeleny' }, 'připojené') : h('span', { class: 'stitek' }, 'nepřipojené')),
    h('p', { class: 'popis' }, pripojeno
      ? 'Každé uložení se propíše do Rozdělení financí (tržba minus náklad, 15 %) a Srovnání let, odvozy do seznamu Do banky. Výčetka a náklady zůstávají jen v appce. Do tabulek jdou jen čísla, nic jiného se v nich nemění.'
      : 'Appka bude propisovat do tvých tabulek Rozdělení financí (tržba minus náklad, 15 %, odvozy do banky) a Srovnání let – jen čísla do tvých řádků. Výčetka a náklady zůstanou jen v appce.'),
    pripojeno && google.posledni ? h('p', { class: 'vedlejsi' }, `Naposledy propsáno ${kdy(google.posledni)}`) : null,
    pripojeno ? (google.obousmerne && Number(google.verze) >= 4
      ? h('p', { class: 'trzby-obousmerne' }, '↔️ Obousměrně: „tržbu minus náklad“ a odečet v Rozdělení financí můžeš přepsat přímo v tabulce – hned se propíše sem.')
      : h('p', { class: 'trzby-obousmerne vypnuto' }, '↔️ Úpravy v Rozdělení financí se zatím do appky nepropisují. V Nastavení zkopíruj nový kód skriptu, nasaď novou verzi a spusť funkci zapnoutObousmerne.')) : null,
    h('div', { class: 'tlacitka', style: { marginTop: '10px' } },
      pripojeno && radky.length ? h('button', {
        class: `tl ${cekaji.length ? 'plne' : 'svetle'}`, type: 'button',
        onclick: (e) => propsatVse(ctx, rok, radky, naklady, e.currentTarget),
      }, cekaji.length ? `Propsat ${cekaji.length} ${cekaji.length === 1 ? 'měsíc' : cekaji.length < 5 ? 'měsíce' : 'měsíců'}` : 'Propsat celý rok znovu') : null,
      h('button', { class: 'tl svetle', type: 'button', onclick: () => nastaveniGoogle(ctx) }, pripojeno ? 'Nastavení' : 'Připojit tabulky')));
}

async function propsatVse(ctx, rok, radky, naklady, tlacitko) {
  tlacitko.disabled = true;
  let hotovo = 0;
  try {
    for (const r of [...radky].sort((a, b) => a.mesic - b.mesic)) {
      if (vypocetTrzby(r.vstup, { naklady: nakladyMesice(naklady, rok, r.mesic) }).chyby.length) continue;
      tlacitko.textContent = `Propisuji ${NAZVY_MESICU[r.mesic - 1]}…`;
      await propsat(ctx, r, naklady);
      hotovo += 1;
    }
    toast(`Propsáno do Google tabulek: ${hotovo} ✓`);
  } catch (e) {
    toast(`${hotovo ? `Propsáno ${hotovo}, pak se to zastavilo. ` : ''}${e.message}`, 'chyba');
  }
  ctx.obnov();
}

// ---------- Nastavení Google tabulek ----------
function novyKlic() {
  const b = new Uint8Array(24);
  crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
const idTabulky = (text) => (/\/spreadsheets\/d\/([A-Za-z0-9_-]{20,})/.exec(text || '') || /^\s*([A-Za-z0-9_-]{25,})\s*$/.exec(text || '') || [])[1] || '';
const odkazTabulky = (id) => (id ? `https://docs.google.com/spreadsheets/d/${id}/edit` : '');

async function nastaveniGoogle(ctx) {
  const ulozene = googleNastaveni(ctx);
  const klic = ulozene.klic || novyKlic();
  const tab = ulozene.tabulky || {};
  const policko = (hodnota, popis, napoveda) => h('label', { class: 'pole' }, h('span', null, popis),
    h('input', { class: 'vstup', type: 'url', value: odkazTabulky(hodnota), placeholder: 'https://docs.google.com/spreadsheets/d/…', 'aria-label': popis }),
    napoveda ? h('small', { class: 'vedlejsi' }, napoveda) : null);
  const poleSrovnani = policko(tab.srovnani, 'Tržby myčka – srovnání let', 'Do listu Zápis zapíše tržbu z počítadel každého měsíce.');
  const poleRozdeleni = policko(tab.rozdeleni, 'Myčka rozdělení financí', 'Do listu roku zapíše „tržba minus náklad“ a 15 % každého měsíce a seznam Do banky – jen čísla do tvých řádků.');
  const hodnotaPole = (p) => p.querySelector('input').value;
  // výčetka zůstává jen v appce – tabulka tržeb po měsících se už nepropojuje
  const tabulky = () => ({ srovnani: idTabulky(hodnotaPole(poleSrovnani)), rozdeleni: idTabulky(hodnotaPole(poleRozdeleni)) });
  const adresa = h('input', { class: 'vstup', type: 'url', value: ulozene.url || '', placeholder: 'https://script.google.com/macros/s/…/exec', 'aria-label': 'Adresa webové aplikace' });
  const zprava = h('div', { class: 'popis', 'aria-live': 'polite' });
  const chybaZpravy = (text) => nahrad(zprava, h('span', { class: 'chyba-text' }, text));
  const kopirovat = async () => {
    const t = tabulky();
    if (!t.srovnani || !t.rozdeleni) { chybaZpravy('Nejdřív vlož odkazy na obě tabulky (nahoře).'); return; }
    try {
      const r = await fetch('google/trzby.gs.txt', { cache: 'no-store' });
      const sablona = r.ok ? await r.text() : '';
      if (!sablona.includes("const KLIC = '__KLIC__'") || !sablona.includes('const TABULKY = __TABULKY__;') || !sablona.includes('function doPost')
        || !sablona.includes('const SUPABASE = __SUPABASE__;')) {
        throw new Error('soubor se skriptem chybí (signál?)');
      }
      // obousměrně: skript posílá úpravy z tabulek do databáze appky (adresa a veřejný klíč – veřejné z principu)
      const db = { url: window.MYCKA_CONFIG?.supabaseUrl || '', klic: window.MYCKA_CONFIG?.supabaseKlic || '' };
      const kod = sablona.replace("'__KLIC__'", () => `'${klic}'`).replace('__TABULKY__', () => JSON.stringify(t))
        .replace('__SUPABASE__', () => JSON.stringify(db));
      await ulozGoogle(ctx, { klic, tabulky: t });
      try {
        await navigator.clipboard.writeText(kod);
        nahrad(zprava, '✓ Kód je ve schránce (už s tvým tajným klíčem a odkazy na tabulky). Vlož ho do Apps Scriptu.');
      } catch {
        nahrad(zprava, 'Zkopíruj kód ručně:', h('textarea', { class: 'vstup', readonly: true, style: { minHeight: '160px', fontFamily: 'monospace', fontSize: '.75rem' }, value: kod }));
      }
    } catch (e) { chybaZpravy(`Kód se nepodařilo načíst: ${e.message}`); }
  };
  const vyzkouset = async (zavrit) => {
    const url = adresa.value.trim();
    if (!/^https:\/\/script\.google(usercontent)?\.com\/.+/.test(url)) { chybaZpravy('Adresa má začínat https://script.google.com/…'); return; }
    nahrad(zprava, 'Zkouším spojení…');
    try {
      if (ctx.data.rezim === 'ukazka') throw new Error('v ukázce se do Google neposílá – funguje to v ostré appce');
      const odpoved = await poslat({ url, klic }, { akce: 'test' });
      const t = tabulky();
      const ve = odpoved.tabulky || {};
      const jine = (ve.srovnani?.id || '') !== t.srovnani || (ve.rozdeleni?.id || '') !== t.rozdeleni;
      if (jine) throw new Error('skript má jiné tabulky, než jsou tady nahoře – zkopíruj kód znovu a nasaď novou verzi.');
      await ulozGoogle(ctx, { url, klic, tabulky: t, verze: Number(odpoved.verze) || 1, obousmerne: odpoved.obousmerne === true });
      const nazvy = [ve.srovnani?.nazev, ve.rozdeleni?.nazev].filter(Boolean);
      toast(`Připojeno: ${nazvy.map((n) => `„${n}“`).join(', ')} ✓${odpoved.obousmerne ? ' · obousměrně' : ''}`);
      if (Number(odpoved.verze) < 4) toast('Skript je starší verze – zkopíruj nový kód, vlož ho a nasaď novou verzi.', 'chyba');
      else if (!odpoved.obousmerne) toast('Obousměrné propojení ještě neběží: ve skriptu spusť jednou funkci zapnoutObousmerne (▶).', 'chyba');
      zavrit(true);
    } catch (e) { chybaZpravy(`Nepovedlo se: ${e.message}`); }
  };
  const ok = await panel({
    titulek: '☁️ Připojit Google tabulky',
    podtitulek: 'Jednou, nejlépe na počítači. Appka pak bude sama propisovat čísla do Rozdělení financí a Srovnání let.',
    obsah: (zavrit) => h('div', { class: 'google-navod' },
      poleSrovnani, poleRozdeleni,
      h('ol', null,
        h('li', null, 'Otevři ', h('b', null, 'script.google.com'), ' (stejný Google účet, který má k tabulkám přístup) a dej ', h('b', null, 'Nový projekt'), '.'),
        h('li', null, 'Smaž, co tam je, a vlož kód: ',
          h('button', { class: 'tl svetle', type: 'button', onclick: kopirovat }, '📋 Zkopírovat kód skriptu')),
        h('li', null, h('b', null, 'Implementovat → Nová implementace'), ' (Deploy → New deployment), typ ', h('b', null, 'Webová aplikace'),
          '. Spustit jako: ', h('b', null, 'já'), ', kdo má přístup: ', h('b', null, 'kdokoli'), '. Povol přístup – Google se zeptá, je to tvůj skript.',
          h('br'), h('small', null, 'Skript už máš nasazený? Stačí vložit nový kód a dát ', h('b', null, 'Implementovat → Spravovat implementace → ✎ → Verze: Nová verze → Implementovat'),
            ' – adresa zůstane stejná.')),
        h('li', null, 'Obousměrně: v editoru skriptu nahoře vyber funkci ', h('b', null, 'zapnoutObousmerne'), ' a dej ', h('b', null, '▶ Spustit'),
          ' (jen jednou, Google se zeptá na povolení). Pak se úpravy „tržby minus náklad“ a odečtu v Rozdělení financí samy propíšou do appky.'),
        h('li', null, 'Zkopíruj adresu webové aplikace a vlož ji sem:')),
      h('div', { class: 'pole' }, adresa),
      zprava,
      h('div', { class: 'mezera' }),
      h('button', { class: 'tl plne velke', type: 'button', onclick: () => vyzkouset(zavrit) }, 'Uložit a vyzkoušet'),
      ulozene.url ? h('button', {
        class: 'tl text', type: 'button', style: { marginTop: '8px', color: 'var(--cervena)' },
        onclick: async () => {
          if (!await potvrd('Odpojit Google tabulky?', 'Appka do nich přestane propisovat. Tabulky samy zůstanou.', { ano: 'Odpojit', nebezpecne: true })) return;
          try {
            await ctx.data.ulozNastaveni('spravce_trzby_google', { tabulky: ulozene.tabulky || {} });
            ctx.zaklad.nastaveni.spravce_trzby_google = { tabulky: ulozene.tabulky || {} };
            zavrit(true);
          } catch (e) { ctx.chyba(e); }
        },
      }, 'Odpojit') : null),
  });
  if (ok) ctx.obnov();
}

// =====================================================================
// Měsíc: počítání (jako list v Excelu)
// =====================================================================
async function mesicTrzeb(ctx, rok, mesic) {
  if (mesic < 1 || mesic > 12) { ctx.prejdi('/trzby'); return h('div'); }
  const mm = String(mesic).padStart(2, '0');
  const [radky, naklady, panelOdecty, a5] = await Promise.all([
    ctx.data.trzby(rok), ctx.data.naklady(rok), ctx.data.panelOdecty ? ctx.data.panelOdecty().catch(() => []) : [],
    nactiA5(ctx, `${rok}-${mm}-01`, dnesISO(new Date(Date.UTC(rok, mesic, 0, 12)))),
  ]);
  const zPanelu = panelZaMesic(panelOdecty, rok, mesic);
  const zA5 = a5?.mesice?.get(`${rok}-${mm}`) || null;
  const mesicni = nakladyMesice(naklady, rok, mesic).sort((a, b) => String(a.datum || '').localeCompare(String(b.datum || '')));
  const ulozeny = radky.find((r) => r.mesic === mesic) || null;
  const puvodni = JSON.stringify(uplnyVstup(ulozeny?.vstup));
  const koncept = nactiKoncept(rok, mesic);
  // Rozpracované (neuložené) počítání z telefonu má přednost – nic se neztratí.
  const maKoncept = Boolean(koncept) && JSON.stringify(uplnyVstup(koncept.vstup)) !== puvodni;
  const stav = { vstup: uplnyVstup(maKoncept ? koncept.vstup : ulozeny?.vstup), zmena: () => {} };
  const vypocet = () => vypocetTrzby(stav.vstup, { naklady: mesicni });

  const vysledky = new Map();     // cesta → uzel s výsledkem řádku
  const reg = (klic, uzel) => { vysledky.set(klic, uzel); return uzel; };
  const souhrnUzly = {};
  // Automatické ukládání (Michal 3. 12.: „automatické ukládání hned po napsání“): chvilku po posledním ťuknutí se
  // výčetka uloží sama, o chvilku později se propíše i do Google tabulek. Tlačítko Uložit už není potřeba.
  const zmenyText = h('small', { class: 'trzby-zmeny', 'aria-live': 'polite' });
  const ulozitTl = h('button', { class: 'tl zelene', type: 'button', hidden: true }, 'Zkusit znovu');
  let posledniUlozene = puvodni;
  let ulozenoKdy = ulozeny?.zmeneno || null;
  let stavUlozeni = '';           // '' | 'cekam' | 'ukladam' | 'chyba'
  let vTelefonu = false;          // uloženo jen v telefonu (bez signálu), odejde samo
  let zGoogle = Boolean(ulozeny?.z_google);   // poslední změna přišla z Google tabulky (db/023)
  let konceptZMinula = maKoncept; // rozpracované z minula se samo neuloží – ulož nebo zahoď v pruhu nahoře
  const chybyUzel = h('div');

  const prepocitej = () => {
    const v = vypocet();
    for (const r of v.bankovky) nahrad(vysledky.get(`bankovky.${r.nominal}`), kc(r.soucet));
    for (const r of v.trezor) nahrad(vysledky.get(`trezor.${r.nominal}`), h('span', { class: r.konecny < 0 ? 'zaporne' : '' }, `zůstává ${ks(r.konecny)}`), h('b', null, kc(r.soucet)));
    for (const r of v.vysavace) nahrad(vysledky.get(`vysavace.${r.nominal}`), h('span', { class: r.konecny < 0 ? 'zaporne' : '' }, `zůstává ${ks(r.konecny)}`), h('b', null, kc(r.soucet)));
    for (const r of v.drobne) nahrad(vysledky.get(`drobne.${r.nominal}`), `${ks(r.kusu)} = `, h('b', null, kc(r.soucet)));
    nahrad(souhrnUzly.bankovky, kc(v.bankovkyCelkem));
    nahrad(souhrnUzly.trezor, kc(v.trezorCelkem));
    nahrad(souhrnUzly.vysavace, kc(v.vysavaceCelkem));
    nahrad(souhrnUzly.drobne, kc(v.drobneCelkem));
    const vc = cesta(stav.vstup, 'pocitadla.vysavace_cash');
    souhrnUzly.vysavaceCash.placeholder = `${new Intl.NumberFormat('cs-CZ').format(v.vysavaceCelkem)} Kč ze spočítaných mincí`;
    nahrad(souhrnUzly.pocitadla,
      h('div', { class: 'trzby-radek-souhrn' }, h('span', null, 'Myčka (hotově + kartami)'), h('b', null, kc(v.pocitadla.mycka))),
      h('div', { class: 'trzby-radek-souhrn' }, h('span', null, `Vysavače hotově${String(vc ?? '').trim() ? '' : ' (spočítané mince)'}`), h('b', null, kc(v.pocitadla.vysavaceCash))),
      h('div', { class: 'trzby-radek-souhrn celkem hlavni' }, h('span', null, 'Celková tržba'), h('b', null, kc(v.pocitadla.celkem))));
    nahrad(souhrnUzly.pokladny, `V pokladnách ${kc(v.kasy.celkem)} · v zásobnících měničky cca ${kc(v.zasobniky.celkem)}`);
    nahrad(souhrnUzly.celkem,
      h('h3', null, 'Celková tržba (panel myčky)'),
      radekCelkem('Myčka hotově', v.pocitadla.cash),
      radekCelkem('Myčka kartami', v.pocitadla.karty),
      radekCelkem(`Vysavače hotově${v.pocitadla.vysavaceCashZMinci ? ' (spočítané mince)' : ''}`, v.pocitadla.vysavaceCash),
      radekCelkem('Vysavače kartami', v.pocitadla.vysavaceKarty),
      radekCelkem('Flotily', v.pocitadla.flotily),
      radekCelkem('Celková tržba', v.pocitadla.celkem, 'hlavni'),
      h('h3', null, 'Spočítaná hotovost'),
      radekCelkem('Bankovky (měnička)', v.bankovkyCelkem),
      radekCelkem('Mince (trezor, vysavače, drobné)', v.minceCelkem),
      v.terminal ? radekCelkem('Dobíjecí terminál', v.terminal) : null,
      radekCelkem('Hotově celkem', v.trzbaCelkem, 'hlavni'),
      radekCelkem('Náklady celkem', -v.vydaje.celkem),
      radekCelkem('Hotově po nákladech', v.poVydajich, 'hlavni'));
    nahrad(souhrnUzly.panel, kc(v.pocitadla.celkem));
    const roz = vypocetRozdeleni(v, stav.vstup.rozdeleni, nastaveniRozdeleni(ctx));
    nahrad(souhrnUzly.rozdeleni, roz.pot == null
      ? h('p', { class: 'popis' }, roz.chyby.length ? roz.chyby[0].text : 'Spočítá se, až budou vyplněná počítadla.')
      : h('div', null,
        h('div', { class: 'trzby-radek-souhrn' }, h('span', null, roz.rucne ? 'Tržba minus náklad (ručně)' : 'Tržba minus náklad'), h('b', null, kc(roz.zaklad))),
        h('div', { class: 'trzby-radek-souhrn celkem' }, h('span', null, `Společníkům ${String(roz.procentoPpm / 10000).replace('.', ',')} %${roz.odecet ? ` − ${kc(roz.odecet)}` : ''}`), h('b', null, kc(roz.pot)))));
    nahrad(souhrnUzly.lista, h('span', null, 'Celková ', h('b', null, kc(v.pocitadla.celkem))), h('span', null, 'hotově po nákl. ', h('b', null, kc(v.poVydajich))));
    nahrad(chybyUzel,
      v.chyby.length ? h('div', { class: 'pruh chyba' }, '⛔', h('div', null, h('b', null, `${v.chyby.length} ${v.chyby.length === 1 ? 'políčko nejde přečíst' : 'políčka nejdou přečíst'}. `),
        'Oprav je (jsou červeně), jinak nejde uložit.')) : null,
      v.varovani.map((x) => h('div', { class: 'pruh varovani' }, '⚠️', h('div', null, x.text))));
    ukazStavUlozeni(v);
    return v;
  };
  stav.zmena = () => { konceptZMinula = false; ulozKoncept(rok, mesic, stav.vstup); prepocitej(); naplanujUlozeni(); };

  // Políčko s počtem (jako v Excelu: 47+4+44), pod ním součet, když je víc čísel.
  const pole = (cestaPole, popis, { jednotka = 'ks', zaporne = false, napoveda = null, siroke = false } = {}) => {
    const souhrn = h('small', { class: 'trzby-pole-souhrn' });
    const vstup = h('input', {
      class: 'vstup trzby-vstup', type: 'text', inputmode: zaporne ? 'text' : 'tel', autocomplete: 'off', spellcheck: false,
      value: cesta(stav.vstup, cestaPole) ?? '', placeholder: napoveda || '0', 'aria-label': popis, 'data-pole': cestaPole,
    });
    const ukaz = () => {
      const r = cteniCisla(vstup.value, { zaporne });
      vstup.classList.toggle('chyba', Boolean(r.chyba));
      souhrn.classList.toggle('chyba-text', Boolean(r.chyba));
      souhrn.textContent = r.chyba || (r.casti.length > 1 ? `= ${new Intl.NumberFormat('cs-CZ').format(r.hodnota)} ${jednotka}` : '');
    };
    vstup.addEventListener('input', () => { nastavCestu(stav.vstup, cestaPole, vstup.value); ukaz(); stav.zmena(); });
    ukaz();
    return h('label', { class: `trzby-pole${siroke ? ' siroke' : ''}` }, h('span', { class: 'trzby-pole-popis' }, popis), vstup, souhrn);
  };

  // ---------- Oddíly ----------
  const odd = (ikona, nazev, obsah, souhrnKlic, { otevreny = true, popis = null } = {}) => {
    souhrnUzly[souhrnKlic] = h('b');
    return h('details', { class: 'karta trzby-oddil', open: otevreny },
      h('summary', null, h('span', { 'aria-hidden': 'true' }, ikona), h('span', { class: 'trzby-oddil-nazev' }, nazev), souhrnUzly[souhrnKlic]),
      popis ? h('p', { class: 'popis' }, popis) : null,
      obsah);
  };
  const bankovky = odd('💵', 'Měnička – bankovky k odvozu', h('div', { class: 'trzby-tabulka' },
    TRZBY_BANKOVKY.map((n) => h('div', { class: 'trzby-radek' },
      h('span', { class: 'trzby-nominal' }, kc(n)),
      pole(`bankovky.${n}`, `${n} Kč – počet kusů`, { napoveda: 'ks' }),
      reg(`bankovky.${n}`, h('span', { class: 'trzby-vysledek' }))))), 'bankovky',
  { popis: 'Počet kusů. Víc výběrů piš jako v Excelu: 47+4+44.' });
  const minceRadek = (sekce, n, sloupce) => h('div', { class: 'trzby-mince' },
    h('div', { class: 'trzby-mince-hlava' }, h('span', { class: 'trzby-nominal' }, kc(n)), reg(`${sekce}.${n}`, h('span', { class: 'trzby-vysledek' }))),
    h('div', { class: 'trzby-mince-pole' }, sloupce.map(([klic, popis], i) => pole(`${sekce}.${n}.${klic}`, popis, { siroke: i === 0 && sekce !== 'drobne' }))));
  const trezor = odd('🪙', 'Trezor – mince z boxů', h('div', null,
    TRZBY_MINCE.map((n) => minceRadek('trezor', n, [['pocet', 'Vybráno'], ['kasa', 'Do kasy'], ['menicka', 'Do měničky']]))), 'trezor',
  { popis: 'Mince, které šly do kasy nebo zpátky do měničky, se odečtou (piš je kladně).' });
  const vysavace = odd('🌀', 'Vysavače', h('div', null,
    TRZBY_MINCE.map((n) => minceRadek('vysavace', n, [['pocet', 'Vybráno'], ['kasa', 'Do měničky / kasy']]))), 'vysavace');
  const drobne = odd('📦', 'Drobné a poškozené', h('div', null,
    TRZBY_DROBNE.map((n) => minceRadek('drobne', n, [['kasa', 'Kasa'], ['trezor', 'Trezor'], ['vysavace', 'Vysavače'], ['poskozene', 'Poškozené']]))), 'drobne',
  { otevreny: TRZBY_DROBNE.some((n) => Object.values(stav.vstup.drobne?.[n] || {}).some((x) => String(x).trim())) });
  const terminal = h('section', { class: 'karta trzby-oddil-jednoduchy' },
    h('div', { class: 'trzby-radek' }, h('span', { class: 'trzby-nominal' }, '🔌 Dobíjecí terminál'), pole('terminal', 'Dobíjecí terminál – tržba v Kč', { jednotka: 'Kč', napoveda: 'Kč' })));

  // Náklady měsíce: zapisují se v sekci Náklady (nebo tady) a do výčetky se propíšou samy.
  const v0 = vypocet();
  const novyNaklad = async () => { if (await formularNakladu(ctx, { rok, mesic })) ctx.obnov(); };
  const vydaje = h('details', { class: 'karta trzby-oddil', open: true },
    h('summary', null, h('span', { 'aria-hidden': 'true' }, '🧾'), h('span', { class: 'trzby-oddil-nazev' }, 'Náklady'), h('b', null, kc(v0.vydaje.celkem))),
    h('p', { class: 'popis' }, 'Výplaty, nákupy a další náklady tohohle měsíce ze sekce Náklady – do výčetky se propíšou samy.'),
    mesicni.length ? h('ul', { class: 'seznam trzby-naklady-seznam' }, mesicni.map((n) => {
      const d = druhNakladu(n.druh);
      const castka = cteniCisla(n.castka);
      return h('li', null, h('button', {
        class: 'radek trzby-naklad', type: 'button', 'aria-label': `Upravit náklad ${n.komu || n.popis || d.nazev}`,
        onclick: async () => { if (await formularNakladu(ctx, { naklad: n })) ctx.obnov(); },
      },
      h('span', { class: 'trzby-naklad-ikona', 'aria-hidden': 'true' }, d.ikona),
      h('span', { class: 'hlavni' },
        h('span', { class: 'nazev' }, [n.komu, n.popis].filter(Boolean).join(' – ') || d.nazev),
        h('span', { class: 'vedlejsi' }, [d.nazev, datumKratce(n.datum), n.ze_svych ? (n.proplaceno ? 'ze svého, proplaceno' : 'ze svého – k proplacení') : null].filter(Boolean).join(' · '))),
      h('b', { class: castka.chyba ? 'chyba-text' : '' }, castka.chyba ? '?' : kc(castka.hodnota))));
    })) : h('p', { class: 'vedlejsi' }, 'Zatím žádné náklady.'),
    DRUHY_VYDAJU.some(([k]) => v0.vydaje[k]) ? h('div', { class: 'trzby-vydaje-druhy' },
      DRUHY_VYDAJU.map(([k, nazev]) => (v0.vydaje[k] ? h('div', { class: 'trzby-radek-souhrn' }, h('span', null, nazev), h('b', null, kc(v0.vydaje[k]))) : null))) : null,
    h('button', { class: 'tl svetle plne', type: 'button', onclick: novyNaklad }, '+ Přidat náklad'));

  // Panel myčky: hotově a kartami z panelu + vysavače + flotily = celková tržba (jako blok Počítadla v Excelu)
  souhrnUzly.pocitadla = h('div');
  souhrnUzly.panel = h('b');
  const polePocitadla = pole('pocitadla.vysavace_cash', 'Vysavače hotově – počítadlo (nepovinné, jinak spočítané mince)', { jednotka: 'Kč', siroke: true });
  souhrnUzly.vysavaceCash = polePocitadla.querySelector('input');
  const pocitadla = h('details', { class: 'karta trzby-oddil trzby-panel', open: true },
    h('summary', null, h('span', { 'aria-hidden': 'true' }, '📟'), h('span', { class: 'trzby-oddil-nazev' }, 'Panel myčky – celková tržba'), souhrnUzly.panel),
    h('p', { class: 'popis' }, 'Hotově a kartami z panelu myčky, k tomu vysavače a flotily. Dohromady celková tržba měsíce.'),
    zPanelu && zPanelu.cash != null && zPanelu.karta != null ? h('div', { class: 'trzby-panel-prevzit' },
      h('span', null, `Stav panelu ${datumKratce(dnesISO(new Date(zPanelu.odecet.cas)))} ${formatCas(zPanelu.odecet.cas)}: měsíc hotově `,
        h('b', null, kc(zPanelu.cash)), ', kartou ', h('b', null, kc(zPanelu.karta)),
        zPanelu.posledniDen ? '' : ' (není z posledního dne měsíce)'),
      h('button', {
        class: 'tl svetle', type: 'button',
        onclick: (e) => {
          const oddil = e.target.closest('.trzby-panel');
          for (const [cestaPole, hodnota] of [['pocitadla.cash', zPanelu.cash], ['pocitadla.karty', zPanelu.karta]]) {
            const vstup = oddil.querySelector(`[data-pole="${cestaPole}"]`);
            vstup.value = String(hodnota);
            vstup.dispatchEvent(new Event('input'));
          }
          toast('Převzato z panelu – zkontroluj a ulož.');
        },
      }, 'Převzít')) : h('p', { class: 'vedlejsi' }, h('a', { href: `#/trzby/pocitadla?rok=${rok}` }, 'Stav panelu zapíšeš v Počítadlech →')),
    zA5 && (zA5.dny || zA5.utrata) ? h('div', { class: 'trzby-panel-prevzit trzby-a5-prevzit' },
      h('span', null, `Z A5${`${rok}-${mm}` === ctx.dnes.slice(0, 7) ? ' (měsíc ještě běží)' : ''}: vysavače kartou `, h('b', null, zA5.dny ? kc(zA5.vysavaceKarta) : '–'),
        zA5.castecne ? ' (jen část měsíce)' : '', ', flotily ', h('b', null, kc(zA5.flotily + zA5.qr)), zA5.qr ? ` (z toho QR kódy ${kc(zA5.qr)})` : '',
        zA5.zamestnanci ? [' · pracovní QR kódy ', h('b', null, kc(zA5.zamestnanci))] : '',
        zA5.zdarma ? [' · mytí zdarma ', h('b', null, kc(zA5.zdarma))] : '', zA5.zamestnanci || zA5.zdarma ? ' (nepočítá se)' : ''),
      h('button', {
        class: 'tl svetle', type: 'button',
        onclick: (e) => {
          const oddil = e.target.closest('.trzby-panel');
          const pole = [['pocitadla.flotily', zA5.flotily + zA5.qr]];
          if (zA5.dny) pole.push(['pocitadla.vysavace_karty', zA5.vysavaceKarta]);
          for (const [cestaPole, hodnota] of pole) {
            const vstup = oddil.querySelector(`[data-pole="${cestaPole}"]`);
            vstup.value = String(hodnota);
            vstup.dispatchEvent(new Event('input'));
          }
          toast('Převzato z A5 – zkontroluj a ulož.');
        },
      }, 'Převzít')) : null,
    h('div', { class: 'trzby-mince-pole' },
      pole('pocitadla.cash', 'Myčka hotově – z panelu (Kč)', { jednotka: 'Kč' }), pole('pocitadla.karty', 'Myčka kartami – z panelu (Kč)', { jednotka: 'Kč' }),
      polePocitadla, pole('pocitadla.vysavace_karty', 'Vysavače kartami (Kč)', { jednotka: 'Kč' }),
      pole('pocitadla.flotily', 'Flotily (Kč)', { jednotka: 'Kč' })),
    souhrnUzly.pocitadla);

  // Pokladny a zásobníky (jen pro přehled, do tržby se nepočítají)
  souhrnUzly.pokladny = h('p', { class: 'popis' });
  const doplneni = mesicni.filter((n) => n.druh === 'pokladnicky');
  const pokladny = h('details', { class: 'karta trzby-oddil', open: doplneni.length > 0 },
    h('summary', null, h('span', { 'aria-hidden': 'true' }, '👛'), h('span', { class: 'trzby-oddil-nazev' }, 'Pokladničky a zásobníky'), h('small', null, 'jen přehled')),
    h('p', { class: 'popis' }, doplneni.length
      ? `Doplnění pokladniček tento měsíc: ${doplneni.map((n) => `${n.komu || n.popis || 'pokladnička'} ${kc(cteniCisla(n.castka).hodnota)}`).join(', ')} (je v nákladech).`
      : 'Doplnění pokladniček zaměstnancům zapisuj v Nákladech jako „Pokladnička“ – propíše se do výdajů.'),
    souhrnUzly.pokladny,
    ['kasa1', 'kasa2'].map((k, i) => h('div', null, h('h3', null, `Kasa ${i + 1}`), h('div', { class: 'trzby-mince-pole' },
      pole(`kasy.${k}.soucet`, 'Součet (Kč)', { jednotka: 'Kč' }), pole(`kasy.${k}.utraty`, 'Útraty provozní (Kč)', { jednotka: 'Kč' }),
      pole(`kasy.${k}.chybelo`, 'Chybělo / přeplatek (Kč, manko s mínusem)', { jednotka: 'Kč', zaporne: true })))),
    h('h3', null, 'Zásobníky měničky (cca stav)'),
    h('div', { class: 'trzby-mince-pole' }, [20, 50].map((n) => pole(`zasobniky.${n}`, `${n} Kč (ks)`))));

  const poznamka = h('textarea', { class: 'vstup', value: stav.vstup.poznamka || '', placeholder: 'Vklady, výměna drobných, cokoli dalšího…', 'aria-label': 'Poznámka' });
  poznamka.addEventListener('input', () => { stav.vstup.poznamka = poznamka.value; stav.zmena(); });
  const poznamkaKarta = h('details', { class: 'karta trzby-oddil', open: Boolean(stav.vstup.poznamka) },
    h('summary', null, h('span', { 'aria-hidden': 'true' }, '📝'), h('span', { class: 'trzby-oddil-nazev' }, 'Poznámka')),
    h('p', { class: 'popis' }, 'Výplaty a nákupy sem nepiš – patří do Nákladů.'), poznamka);

  souhrnUzly.celkem = h('div');
  souhrnUzly.rozdeleni = h('div');
  souhrnUzly.lista = h('div', { class: 'trzby-lista-cisla' });

  function ukazStavUlozeni(v = vypocet()) {
    const zmeneno = JSON.stringify(stav.vstup) !== posledniUlozene;
    ulozitTl.hidden = stavUlozeni !== 'chyba';
    zmenyText.classList.toggle('chyba-text', v.chyby.length > 0 || stavUlozeni === 'chyba');
    zmenyText.textContent = v.chyby.length ? 'Oprav červená políčka – pak se to uloží samo'
      : stavUlozeni === 'chyba' ? 'Neuloženo'
        : stavUlozeni === 'ukladam' || (zmeneno && stavUlozeni === 'cekam') ? 'Ukládám…'
          : zmeneno && konceptZMinula ? 'Rozepsané z minula – ulož nebo zahoď nahoře'
            : zmeneno ? 'Rozepsané – uloží se samo'
              : vTelefonu ? 'Uloženo v telefonu – odešle se, až bude signál'
                : ulozenoKdy ? `${zGoogle ? 'Rozdělení upravené v Google tabulce' : 'Uloženo'} ${kdy(ulozenoKdy)} ✓` : 'Zatím nic';
  }
  let casovacUlozeni = null;
  let casovacGoogle = null;
  let ukladam = false;
  let znovu = false;
  const naplanujUlozeni = (zaMs = 1200) => {
    clearTimeout(casovacUlozeni);
    stavUlozeni = stavUlozeni === 'chyba' ? 'chyba' : 'cekam';
    casovacUlozeni = setTimeout(ulozit, zaMs);
  };
  const ulozit = async () => {
    clearTimeout(casovacUlozeni);
    casovacUlozeni = null;
    const v = vypocet();
    if (v.chyby.length) { stavUlozeni = ''; ukazStavUlozeni(v); return; }
    const json = JSON.stringify(stav.vstup);
    if (json === posledniUlozene) { stavUlozeni = ''; ukazStavUlozeni(v); return; }
    if (ukladam) { znovu = true; return; }
    ukladam = true;
    stavUlozeni = 'ukladam';
    ukazStavUlozeni(v);
    const vstup = JSON.parse(json);
    try {
      const r = await ctx.data.ulozTrzbu({ rok, mesic, vstup });
      posledniUlozene = json;
      ulozenoKdy = new Date().toISOString();
      konceptZMinula = false;
      zGoogle = false;
      if (JSON.stringify(stav.vstup) === json) smazKoncept(rok, mesic);
      stavUlozeni = '';
      vTelefonu = Boolean(r?.vFronte);
      if (!vTelefonu) naplanujGoogle(vstup);
    } catch (e) {
      // chyba serveru (bez signálu se ukládá do fronty v telefonu) – rozepsané zůstává v telefonu, tlačítko Zkusit znovu
      stavUlozeni = 'chyba';
      toast(`Neuloženo: ${e.message}`, 'chyba');
    } finally {
      ukladam = false;
      ukazStavUlozeni();
      if (znovu) { znovu = false; ulozit(); }
    }
  };
  ulozitTl.addEventListener('click', ulozit);
  // Do Google až chvilku po posledním uložení (propsání rozdělení a srovnání trvá pár sekund).
  const naplanujGoogle = (vstup) => {
    if (!googlePripojeno(ctx) || ctx.data.rezim === 'ukazka') return;
    clearTimeout(casovacGoogle);
    nahrad(googleStav, '☁️ Propíše se do Google tabulek za chvilku…');
    casovacGoogle = setTimeout(async () => {
      casovacGoogle = null;
      nahrad(googleStav, '☁️ Propisuji do Google tabulek…');
      try {
        await propsat(ctx, { rok, mesic, vstup }, naklady);
        nahrad(googleStav, `☁️ V Google tabulkách od ${kdy(new Date().toISOString())} – vzorce tabulek vyšly stejně ✓`);
      } catch (e) {
        nahrad(googleStav, h('span', { class: 'chyba-text' }, `☁️ Do Google se nepropsalo: ${e.message}`));
      }
    }, 6000);
  };
  // Při odchodu z obrazovky (jiná stránka, zavření appky) se rozepsané uloží hned a hned propíše.
  const hned = () => {
    if (!obsah.isConnected && !casovacUlozeni && !casovacGoogle) { odhlas(); return; }
    if (casovacUlozeni) ulozit();
    if (casovacGoogle) { clearTimeout(casovacGoogle); casovacGoogle = null; propsat(ctx, { rok, mesic, vstup: JSON.parse(posledniUlozene) }, naklady).catch(() => {}); }
  };
  const priSkryti = () => { if (document.visibilityState === 'hidden') hned(); };
  const odhlas = () => { window.removeEventListener('hashchange', hned); document.removeEventListener('visibilitychange', priSkryti); };
  window.addEventListener('hashchange', hned);
  document.addEventListener('visibilitychange', priSkryti);

  const historie = h('div');
  const nactiHistorii = async () => {
    const zaznamy = await ctx.data.historieTrzby(rok, mesic).catch(() => []);
    nahrad(historie, zaznamy.length ? h('details', { class: 'karta trzby-oddil' },
      h('summary', null, h('span', { 'aria-hidden': 'true' }, '🕘'), h('span', { class: 'trzby-oddil-nazev' }, `Předchozí verze (${zaznamy.length})`)),
      h('p', { class: 'popis' }, 'Předchozí stavy (rozepsané během jednoho počítání se slijí do jednoho). Načtená verze se uloží tlačítkem Uložit v pruhu nahoře.'),
      h('ul', { class: 'seznam' }, zaznamy.map((x) => {
        const v = vypocetTrzby(x.vstup, { naklady: mesicni });
        return h('li', { class: 'radek' },
          h('div', { class: 'hlavni' }, h('div', { class: 'nazev' }, `Tržba ${kc(v.trzbaCelkem)}`),
            h('div', { class: 'vedlejsi' }, `platila do ${kdy(x.nahrazeno)}${x.z_google ? ' · z Google tabulky' : x.zmenil ? ` · ${ctx.jmeno(x.zmenil)}` : ''}`)),
          h('button', {
            class: 'tl svetle', type: 'button',
            onclick: async () => {
              if (!await potvrd('Načíst tuhle verzi?', 'Formulář se přepíše touhle verzí. Uloží se tlačítkem Uložit v pruhu nahoře.', { ano: 'Načíst' })) return;
              ulozKoncept(rok, mesic, uplnyVstup(x.vstup));
              ctx.obnov();
            },
          }, 'Načíst'));
      }))) : null);
  };
  nactiHistorii();

  const googleStav = h('p', { class: 'trzby-google-stav', 'aria-live': 'polite', hidden: !googlePripojeno(ctx) },
    !ulozeny ? '' : ulozeny.google_odeslano
      ? `☁️ V Google tabulkách od ${kdy(ulozeny.google_odeslano)} – vzorce tabulek vyšly stejně ✓`
      : ulozeny.z_google ? '☁️ Rozdělení upravené v Google tabulce – kontrola se obnoví, až otevřeš přehled roku.' : '☁️ Čeká na propsání do Google tabulek.');

  const obsah = h('div', null,
    hlavicka(ctx, nazevMesice(rok, mesic), { zpet: `/trzby?rok=${rok}`, pod: 'Tržby – jen pro tebe' }),
    obrazovka(
      pruhUkazky(ctx),
      maKoncept ? h('div', { class: 'pruh info' }, '✏️', h('div', null, h('b', null, 'Rozpracované, neuložené '), `(${kdy(koncept.kdy)}). `,
        h('button', {
          class: 'tl text', type: 'button', style: { padding: 0, minHeight: 0, color: 'inherit', textDecoration: 'underline', marginRight: '12px' },
          onclick: (e) => { e.currentTarget.closest('.pruh').remove(); konceptZMinula = false; ulozit(); },
        }, 'Uložit'),
        h('button', {
          class: 'tl text', type: 'button', style: { padding: 0, minHeight: 0, color: 'inherit', textDecoration: 'underline' },
          onclick: () => { clearTimeout(casovacUlozeni); casovacUlozeni = null; smazKoncept(rok, mesic); ctx.obnov(); },
        }, 'Zahodit a vrátit uložené'))) : null,
      chybyUzel,
      pocitadla, bankovky, trezor, vysavace, terminal, drobne, vydaje, pokladny, poznamkaKarta,
      h('section', { class: 'karta trzby-celkem' }, h('h2', null, 'Celkem'), souhrnUzly.celkem),
      h('section', { class: 'karta trzby-rozdeleni-mini' },
        h('h2', null, '🤝 Rozdělení', h('a', { class: 'tl text', href: `#/trzby/rozdeleni?rok=${rok}` }, 'Upravit →')),
        souhrnUzly.rozdeleni),
      googleStav,
      historie,
      h('div', { class: 'trzby-lista' }, souhrnUzly.lista, h('div', { class: 'trzby-lista-akce' }, zmenyText, ulozitTl))));
  prepocitej();
  return obsah;
}

function radekCelkem(popis, hodnota, trida = '') {
  return h('div', { class: `trzby-radek-souhrn ${trida}` }, h('span', null, popis), h('b', { class: hodnota < 0 ? 'zaporne' : '' }, kc(hodnota)));
}
