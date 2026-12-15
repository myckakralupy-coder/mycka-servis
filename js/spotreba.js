// Model spotřeby: kolik vody, elektřiny a tepla by myčka měla spotřebovat podle motohodin, počasí a štítků zařízení,
// a porovnání faktur za energie s modelem i s trhem (Michal 15. 12. 2026). Čisté výpočty bez obrazovky – stejný kód
// používá appka (Náklady → Spotřeba, Trh, Proměnné), denní funkce trh i testy. Data modelu jsou v tabulce spotreba.
import {
  pridejDny, rozdilDni, konecMesice, nazevMesice, mthMezi, mthPresne, median, autZaDny, radaVodomeru, stavMeridlaKDatu, cteniCisla, formatKc,
} from './logika.js';

const cs = (x, des = 0) => new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: des }).format(x);
const proc = (x) => `${x >= 0 ? '+' : '−'}${cs(Math.abs(x) * 100)} %`;
export const dalsiMesic = (obdobi) => pridejDny(konecMesice(obdobi), 1);

export const SKUPINY_SPOTREBY = [
  { id: 'prutoky', nazev: 'Průtok a čas mytí', ikona: '🚿' },
  { id: 'programy', nazev: 'Programy – kolik vody v kterém teče', ikona: '🎛️' },
  { id: 'osmoza', nazev: 'Osmóza a změkčovač', ikona: '🫧' },
  { id: 'tepla', nazev: 'Teplá voda', ikona: '🔥' },
  { id: 'zima', nazev: 'Zimní provoz', ikona: '❄️' },
  { id: 'elektro', nazev: 'Motory, vysavače, světla', ikona: '⚡' },
  { id: 'bouda', nazev: 'Bouda a auto (vlastní elektroměr)', ikona: '🏠' },
  { id: 'ostatni', nazev: 'Ostatní a vlastní', ikona: '➕' },
  { id: 'hlidani', nazev: 'Kdy upozornit', ikona: '🔔' },
];
export const MEDIA = {
  voda: { nazev: 'Voda', ikona: '💧', jednotka: 'm³', des: 0, min: 15 },
  elektrina: { nazev: 'Elektřina', ikona: '⚡', jednotka: 'kWh', des: 0, min: 300 },
  teplo: { nazev: 'Teplo', ikona: '🔥', jednotka: 'GJ', des: 1, min: 3 },
};
/** Čím se spotřeba násobí. hodiny = základ je v hodinách (jen s ním dávají smysl kW a l/min). */
export const ZAKLADY = {
  mth: { nazev: 'motohodiny boxů', popis: 'zaplacený čas mytí', hodiny: true },
  vysavac: { nazev: 'hodiny vysavačů', popis: 'podle tržby vysavačů', hodiny: true },
  hodina: { nazev: 'pořád, 24 hodin denně', hodiny: true },
  zima: { nazev: 'celou dobu, co je zapnutý zimní provoz', hodiny: true },
  mraz: { nazev: 'hodiny, kdy je venku pod zadanou teplotou', hodiny: true, prah: true },
  stupne: { nazev: 'čím větší zima pod zadanou teplotou, tím víc', prah: true },
  tma: { nazev: 'hodiny tmy', popis: 'od západu do východu slunce', hodiny: true },
  den: { nazev: 'každý den' },
  auto: { nazev: 'každé auto z kamer' },
  nabiti: { nazev: 'každé nabití auta' },
  litr: { nazev: 'každý m³ vody z pistolí' },
  tepla: { nazev: 'každý m³ teplé vody' },
  osmoza: { nazev: 'každý m³ osmózy' },
  zmekcena: { nazev: 'každý m³ změkčené vody' },
};
/** Převod na m³, kWh a GJ; [násobek, musí být základ v hodinách]. */
export const JEDNOTKY = {
  voda: { 'l/min': [0.06, true], 'l/h': [0.001, true], l: [0.001], 'm³': [1] },
  elektrina: { kW: [1, true], W: [0.001, true], kWh: [1], 'W/°C': [0.001] },
  teplo: { kW: [0.0036, true], kWh: [0.0036], MJ: [0.001], GJ: [1], 'W/°C': [0.0000036] },
};
export const ZDROJE_HODNOT = { stitek: 'štítek', mereni: 'změřeno', odhad: 'odhad', faktura: 'z faktury', cenik: 'ceník', doplnit: 'doplň' };

// ---------- Vzorce a proměnné ----------
/** Vzorec z čísel, proměnných, + − * / a závorek (nic jiného neumí, žádný eval). Nesrozumitelný vyhodí chybu česky. */
export function spocitejVzorec(vzorec, hodnotaPromenne) {
  const t = String(vzorec ?? '').replace(/,(?=\d)/g, '.').replace(/[×·]/g, '*').replace(/[÷:]/g, '/').replace(/[−–]/g, '-');
  const z = t.match(/\d+(?:\.\d+)?|[a-z][a-z0-9_]*|\S/gi) || [];
  let i = 0;
  const chyba = (text) => { throw new Error(text); };
  const cinitel = () => {
    const x = z[i]; i += 1;
    if (x == null) return chyba('Vzorec není dopsaný.');
    if (x === '-') return -cinitel();
    if (x === '+') return cinitel();
    if (x === '(') { const v = soucet(); if (z[i] !== ')') chyba('Ve vzorci chybí pravá závorka.'); i += 1; return v; }
    if (/^\d/.test(x)) return Number(x);
    if (/^[a-z]/i.test(x)) return hodnotaPromenne(x.toLowerCase());
    return chyba(`Ve vzorci nerozumím „${x}“.`);
  };
  const soucin = () => {
    let v = cinitel();
    while (z[i] === '*' || z[i] === '/') {
      const deli = z[i] === '/'; i += 1;
      const b = cinitel();
      if (deli && b === 0) chyba('Vzorec dělí nulou.');
      v = deli ? v / b : v * b;
    }
    return v;
  };
  function soucet() {
    let v = soucin();
    while (z[i] === '+' || z[i] === '-') { const minus = z[i] === '-'; i += 1; const b = soucin(); v = minus ? v - b : v + b; }
    return v;
  }
  const v = soucet();
  if (i < z.length) chyba(`Ve vzorci nerozumím „${z[i]}“.`);
  return v;
}

/** Funkce klic → číslo pro daný měsíc (1–12): hodnota, hodnota podle měsíce nebo vzorec z jiných proměnných. */
export function ctiPromenne(radky, mesic = 1) {
  const podle = new Map((radky || []).map((r) => [r.klic, r]));
  const hotove = new Map();
  const prave = new Set();
  const cti = (klic) => {
    if (hotove.has(klic)) return hotove.get(klic);
    const r = podle.get(klic);
    if (!r) throw new Error(`Proměnná „${klic}“ není zadaná.`);
    if (prave.has(klic)) throw new Error(`Proměnná „${klic}“ se odkazuje sama na sebe.`);
    prave.add(klic);
    const v = Array.isArray(r.mesice) && r.mesice[mesic - 1] != null ? Number(r.mesice[mesic - 1]) : r.vzorec ? spocitejVzorec(r.vzorec, cti) : r.hodnota == null ? NaN : Number(r.hodnota);
    prave.delete(klic);
    if (!Number.isFinite(v)) throw new Error(`Proměnná „${r.nazev || klic}“ nemá hodnotu.`);
    hotove.set(klic, v);
    return v;
  };
  return cti;
}
/** Proměnná, nebo výchozí číslo, když chybí nebo je rozbitá. */
export function promennaNebo(radky, klic, vychozi, mesic = 1) {
  try { return ctiPromenne(radky, mesic)(klic); } catch { return vychozi; }
}

// ---------- Počasí a tma ----------
// Když teplota z ČHMÚ za den chybí: dlouhodobý průměr a rozptyl měsíce (Kralupy), ať model nespadne.
const NORMAL = [-0.3, 1, 4.9, 9.9, 14.4, 17.7, 19.4, 19, 14.3, 9.2, 4.2, 0.7];
const ROZPTYL = [5, 5, 5.5, 6, 5.8, 5.5, 5.5, 5.5, 5, 4.6, 4.2, 4.5];
const hustota = (z) => Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI);
function distribuce(z) {   // normální rozdělení (Abramowitz–Stegun 26.2.17)
  const k = 1 / (1 + 0.2316419 * Math.abs(z));
  const p = 1 - hustota(z) * k * (0.31938153 + k * (-0.356563782 + k * (1.781477937 + k * (-1.821255978 + k * 1.330274429))));
  return z >= 0 ? p : 1 - p;
}
/** Hodin pod prahem a stupňohodin pod prahem za jeden den; bez teplot odhad z dlouhodobého průměru. */
export function chladDne(den, teploty, prah) {
  const t = (teploty || []).filter((x) => x != null).map(Number);
  if (t.length >= 12) {
    const k = 24 / t.length;
    return { hodin: t.filter((x) => x < prah).length * k, stupnu: t.reduce((a, x) => a + Math.max(0, prah - x), 0) * k, mereno: true };
  }
  const m = Number(den.slice(5, 7)) - 1;
  const z = (prah - NORMAL[m]) / ROZPTYL[m];
  return { hodin: 24 * distribuce(z), stupnu: 24 * ((prah - NORMAL[m]) * distribuce(z) + ROZPTYL[m] * hustota(z)), mereno: false };
}
/** Kolik hodin je ten den tma (od západu do východu slunce, Kralupy). */
export function hodinTmy(den) {
  const n = rozdilDni(`${den.slice(0, 4)}-01-01`, den) + 1;
  const r = Math.PI / 180;
  const dekl = -23.44 * Math.cos((2 * Math.PI * (n + 10)) / 365) * r;
  const s = 50.25 * r;
  const x = (Math.sin(-0.833 * r) - Math.sin(s) * Math.sin(dekl)) / (Math.cos(s) * Math.cos(dekl));
  return 24 - (2 * Math.acos(Math.max(-1, Math.min(1, x)))) / r / 15;
}

// ---------- Z čeho se počítá: motohodiny, vysavače, zimní provoz ----------
/** Kč z vysavačů podle výčetky měsíce (mince po kusech + karty). */
export function vysavaceKc(vstup) {
  const n = (x) => { const r = cteniCisla(String(x ?? '')); return r.chyba ? 0 : r.hodnota || 0; };
  const mince = Object.entries(vstup?.vysavace || {}).reduce((a, [kus, v]) => a + (Number(kus) || 0) * n(v?.pocet), 0) || n(vstup?.pocitadla?.vysavace_cash);
  const karty = n(vstup?.pocitadla?.vysavace_karty) || n(vstup?.vysavace_karty);
  return mince + karty || null;
}

/**
 * Motohodiny za dobu od–do_ (do_ už ne). Když nejsou odečty od kraje i konce měsíce, spočítají se z tržby (cena mytí je
 * za čas). Vrátí { mth, zdroj: 'odecty' | 'trzba' | 'odhad', boxy }.
 */
export function motohodiny({ od, do_, odecty = [], trzbaKc = null, sekundZaKc = 3.5, pomer = 1 }) {
  const boxy = {};
  for (let b = 1; b <= 5; b += 1) { const m = mthMezi((odecty || []).filter((o) => o.misto_id === `box${b}`), od, do_); if (m != null) boxy[b] = m; }
  const mth = mthMezi(odecty, od, do_);
  if (mth != null && mthPresne(odecty, od, do_)) return { mth, zdroj: 'odecty', boxy };
  if (trzbaKc) {
    const zTrzby = Math.round((trzbaKc * sekundZaKc * pomer) / 3600);
    for (const b of Object.keys(boxy)) boxy[b] = mth ? (boxy[b] / mth) * zTrzby : boxy[b];
    return { mth: zTrzby, zdroj: 'trzba', boxy };
  }
  return { mth, zdroj: 'odhad', boxy };
}

/** Kdy byl zapnutý zimní provoz (záznamy servisu „Zapnout / Vypnout zimní provoz“); bez záznamu říjen–duben. */
export function zimniDny(zaznamy = []) {
  const zmeny = (zaznamy || []).filter((z) => /zimní(ho)? provoz/i.test(z.nazev || '') && /(zapn|vypn)/i.test(z.nazev))
    .map((z) => ({ den: z.datum, zap: /zapn/i.test(z.nazev) })).sort((a, b) => (a.den < b.den ? -1 : 1));
  return (den) => {
    const posledni = zmeny.filter((z) => z.den <= den).pop();
    if (posledni && rozdilDni(posledni.den, den) < 240) return posledni.zap;
    const dalsi = zmeny.find((z) => z.den > den);
    if (dalsi && rozdilDni(den, dalsi.den) < 150) return !dalsi.zap;
    return [10, 11, 12, 1, 2, 3, 4].includes(Number(den.slice(5, 7)));
  };
}

/** Základy za dobu od–do_ (do_ už ne): hodiny, dny, tma, chlad, motohodiny, vysavače, auta, nabití. */
export function zakladyObdobi({ od, do_, mth = null, boxy = {}, vysavacHodin = null, trh = new Map(), nav = null, zimni = zimniDny(), nabitiTydne = 2 }) {
  const dny = [];
  for (let d = od; d < do_; d = pridejDny(d, 1)) dny.push(d);
  const chlad = new Map();
  const chladPod = (prah) => {
    if (!chlad.has(prah)) {
      chlad.set(prah, dny.reduce((a, d) => {
        const x = chladDne(d, trh.get(d)?.teploty, prah);
        return { hodin: a.hodin + x.hodin, stupnu: a.stupnu + x.stupnu, mereno: a.mereno + (x.mereno ? 1 : 0) };
      }, { hodin: 0, stupnu: 0, mereno: 0 }));
    }
    return chlad.get(prah);
  };
  const teploty = dny.flatMap((d) => (trh.get(d)?.teploty || []).filter((x) => x != null).map(Number));
  return {
    od, do_, dni: dny.length, mth, boxy,
    vysavac: vysavacHodin, hodina: dny.length * 24, den: dny.length,
    zima: dny.filter((d) => zimni(d)).length * 24,
    tma: dny.reduce((a, d) => a + hodinTmy(d), 0),
    mraz: (prah) => chladPod(Number(prah) || 0).hodin, stupne: (prah) => chladPod(Number(prah) || 0).stupnu,
    teplota: teploty.length ? teploty.reduce((a, x) => a + x, 0) / teploty.length : null,
    pocasiZmereno: dny.length ? chladPod(2).mereno / dny.length : 0,
    auto: autZaDny(nav, od, do_), nabiti: (dny.length / 7) * nabitiTydne,
  };
}

// ---------- Model ----------
const PORADI_ZAKLADU = { litr: 1, tepla: 1, osmoza: 1, zmekcena: 2 };   // nejdřív voda na mytí, pak co z ní plyne
/** Je spotřebič v té době zapnutý (aktivní a v platnosti)? */
export const plati = (r, od, do_) => r.aktivni !== false && (!r.plati_od || r.plati_od < do_) && (!r.plati_do || r.plati_do >= od);

/**
 * Spotřeba za období podle modelu. Vrátí { polozky: [{ klic, nazev, skupina, medium, mnozstvi, chyba? }], voda, elektrina,
 * teplo (součty), druhy: { tepla, osmoza, studena, odpad, zmekcena } v m³, chyby }.
 */
export function spocitejSpotrebu(radky, zaklady) {
  const cti = ctiPromenne(radky, Number(zaklady.od.slice(5, 7)));
  const druhy = { litr: 0, tepla: 0, osmoza: 0, studena: 0, odpad: 0, zmekcena: 0 };
  const vysl = { polozky: [], voda: 0, elektrina: 0, teplo: 0, druhy, chyby: [] };
  const spotrebice = (radky || []).filter((r) => r.typ === 'spotrebic' && r.medium && plati(r, zaklady.od, zaklady.do_))
    .sort((a, b) => (PORADI_ZAKLADU[a.podle] || 0) - (PORADI_ZAKLADU[b.podle] || 0) || (a.poradi || 0) - (b.poradi || 0));
  for (const r of spotrebice) {
    const p = { klic: r.klic, nazev: r.nazev, skupina: r.skupina, medium: r.medium, zdroj: r.zdroj, mnozstvi: 0 };
    vysl.polozky.push(p);
    try {
      const prevod = JEDNOTKY[r.medium]?.[r.jednotka];
      const zaklad = ZAKLADY[r.podle];
      if (!prevod) throw new Error(`Jednotka „${r.jednotka || '?'}“ se k tomu nehodí.`);
      if (!zaklad) throw new Error('Není vybrané, čím se násobí.');
      if (prevod[1] && !zaklad.hodiny) throw new Error(`${r.jednotka} se musí násobit hodinami.`);
      const pocet = zaklad.prah ? zaklady[r.podle](r.prah) : r.podle in PORADI_ZAKLADU ? druhy[r.podle]
        : r.podle === 'mth' && r.boxy?.length ? r.boxy.reduce((a, b) => a + (zaklady.boxy?.[b] || 0), 0) : zaklady[r.podle];
      if (pocet == null) throw new Error(`Chybí údaj: ${zaklad.nazev}.`);
      const hodnota = r.vzorec ? spocitejVzorec(r.vzorec, cti) : Number(r.hodnota);
      if (r.hodnota == null && !r.vzorec) throw new Error('Není zadaná hodnota.');
      p.mnozstvi = hodnota * prevod[0] * Number(r.kusu ?? 1) * (Number(r.podil ?? 100) / 100) * pocet;
      if (!Number.isFinite(p.mnozstvi)) throw new Error('Nejde spočítat.');
    } catch (e) { p.chyba = e.message; p.mnozstvi = 0; vysl.chyby.push({ klic: r.klic, nazev: r.nazev, chyba: e.message }); continue; }
    vysl[r.medium] += p.mnozstvi;
    if (r.medium !== 'voda') continue;
    if (r.voda_druh) druhy[r.voda_druh] += p.mnozstvi;
    if (['studena', 'tepla', 'osmoza'].includes(r.voda_druh)) druhy.litr += p.mnozstvi;
    if (r.zmekcena) druhy.zmekcena += p.mnozstvi;
  }
  return vysl;
}

/** kWh z elektroměru v boudě za dobu od–do_ – jen když jsou odečty nejvýš týden od začátku i konce. */
export function boudaZmereno(odectyBoudy, od, do_) {
  const rada = radaVodomeru(odectyBoudy || []);
  const blizko = (den) => rada.some((o) => Math.abs(rozdilDni(o.datum, den)) <= 7);
  if (rada.length < 2 || !blizko(od) || !blizko(do_)) return null;
  const [a, b] = [stavMeridlaKDatu(rada, od), stavMeridlaKDatu(rada, do_)];
  return a != null && b != null && b >= a ? b - a : null;
}

/**
 * Faktury proti modelu po měsících (mesice = prehledEnergii z logika.js). Co je potřeba: radky (tabulka spotreba), odecty
 * motohodin, vystupy výčetek po měsících { 'YYYY-MM': vstup }, trzby { 'YYYY-MM': Kč }, trh (Map den → řádek), nav, zaznamy, bouda.
 */
export function srovnaniSpotreby(mesice, { radky = [], odecty = [], vstupy = {}, trzby = {}, trh = new Map(), nav = null, zaznamy = [], bouda = [] } = {}) {
  const sekund = promennaNebo(radky, 'mycka_sekund', 3.5);
  const minut = promennaNebo(radky, 'vysavac_minut', 3);
  const nabitiTydne = promennaNebo(radky, 'nabiti_tydne', 0);
  const limit = promennaNebo(radky, 'lim_spotreba', 20) / 100;
  const zimni = zimniDny(zaznamy);
  // Tržba → motohodiny: pomer z měsíců, kde jsou odečty (kalibrace ceny za čas), a kolik se vysává na hodinu mytí
  const znam = Object.keys({ ...trzby, ...vstupy }).map((m) => `${m}-01`).map((od) => ({ od, do_: dalsiMesic(od), kc: trzby[od.slice(0, 7)], vys: vysavaceKc(vstupy[od.slice(0, 7)]) }));
  const pomer = median(znam.filter((x) => x.kc && mthPresne(odecty, x.od, x.do_)).map((x) => (mthMezi(odecty, x.od, x.do_) * 3600) / (x.kc * sekund))) || 1;
  const mthOd = (od, do_) => motohodiny({ od, do_, odecty, trzbaKc: trzby[od.slice(0, 7)] || null, sekundZaKc: sekund, pomer });
  const vysNaMth = median(znam.filter((x) => x.vys).map((x) => { const m = mthOd(x.od, x.do_).mth; return m ? (x.vys / 10) * minut / 60 / m : null; })) || 0.2;
  return (mesice || []).map((m) => spocitejMesic(m.obdobi, m));

  function spocitejMesic(obdobi, faktura) {
    const do_ = faktura.do_ || dalsiMesic(obdobi);   // běžící měsíc jen do dneška
    const { mth, zdroj, boxy } = mthOd(obdobi, do_);
    const vys = vysavaceKc(vstupy[obdobi.slice(0, 7)]);
    const zaklady = zakladyObdobi({ od: obdobi, do_, mth, boxy, vysavacHodin: vys ? (vys / 10) * minut / 60 : mth == null ? null : mth * vysNaMth, trh, nav, zimni, nabitiTydne });
    const model = spocitejSpotrebu(radky, zaklady);
    // Bouda a auto mají vlastní elektroměr: když je odečtený, platí místo odhadu
    const zmereno = boudaZmereno(bouda, obdobi, do_);
    if (zmereno != null) {
      const jeji = model.polozky.filter((p) => p.skupina === 'bouda' && p.medium === 'elektrina');
      const odhad = jeji.reduce((a, p) => a + p.mnozstvi, 0);
      for (const p of jeji) { p.mnozstvi = odhad ? (p.mnozstvi / odhad) * zmereno : zmereno / jeji.length; p.zmereno = true; }
      model.elektrina += zmereno - odhad;
    }
    const ceny = { voda: faktura.ceny?.voda ?? null, elektrina: faktura.ceny?.elektrinaCelkem ?? null, teplo: faktura.ceny?.teplo ?? null };
    const media = {};
    for (const [k, fakt] of [['voda', faktura.m3], ['elektrina', faktura.kwh], ['teplo', faktura.gj]]) {
      const rozdil = fakt == null || mth == null ? null : fakt - model[k];
      const podil = rozdil == null || !model[k] ? null : rozdil / model[k];
      const velky = rozdil != null && Math.abs(rozdil) >= MEDIA[k].min;
      media[k] = { faktura: fakt ?? null, model: model[k], rozdil, podil, kc: rozdil == null || ceny[k] == null ? null : rozdil * ceny[k], cena: ceny[k],
        uroven: !velky || podil == null ? null : podil > 2 * limit ? 'cervena' : podil > limit ? 'oranzova' : podil < -limit ? 'info' : null };
    }
    return { obdobi, do_, nazev: nazevMesice(obdobi), mth, mthZdroj: zdroj, zaklady, model, media, ceny, boudaZmereno: zmereno,
      prikonNavic: media.elektrina.rozdil == null ? null : media.elektrina.rozdil / zaklady.hodina };
  }
}

/**
 * Vlastní měřidla proti modelu (Michal 15. 12.: opsal vodoměr i elektroměr v boudě): úseky mezi odečty aspoň minDni dlouhé,
 * od nejnovějšího. Vrátí { voda, bouda } = [{ od, do_, dni, mereno, model, podil, zaDen }] (m³ a kWh).
 */
export function meridlaProtiModelu({ vodomer = [], bouda = [] }, podklady, minDni = 14) {
  const useky = (odecty, kolik) => {
    const rada = radaVodomeru(odecty);
    const v = [];
    for (let b = rada.length - 1; b > 0 && v.length < 6;) {
      let a = b - 1;
      while (a >= 0 && rozdilDni(rada[a].datum, rada[b].datum) < minDni) a -= 1;
      if (a < 0) break;
      const [od, do_, dni, mereno] = [rada[a].datum, rada[b].datum, rozdilDni(rada[a].datum, rada[b].datum), rada[b].stav - rada[a].stav];
      const [s] = srovnaniSpotreby([{ obdobi: od, do_, ceny: {} }], { ...podklady, trzby: {}, vstupy: {}, bouda: [] });   // jen z odečtů motohodin, tržba je po měsících
      const model = kolik(s);
      if (mereno >= 0) v.push({ od, do_, dni, mereno, model, podil: model ? mereno / model - 1 : null, zaDen: mereno / dni });
      b = a;
    }
    return v;
  };
  return { voda: useky(vodomer, (s) => (s.mth == null ? null : s.model.voda)),
    bouda: useky(bouda, (s) => s.model.polozky.filter((p) => p.skupina === 'bouda' && p.medium === 'elektrina').reduce((a, p) => a + p.mnozstvi, 0)) };
}

/** Kolikrát delší období faktura pokrývá než kalendářní měsíc: podle vody na mytí, odečty nebývají přesně k prvnímu. */
export const delkaFaktury = (m) => (m.media.voda.podil == null ? 1 : Math.min(1.6, Math.max(0.7, 1 + m.media.voda.podil)));
const soucin = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
/** Nejmenší čtverce y = a·x + b·z, a i b nezáporné. Vrátí { a, b, vysvetli } (podíl vysvětlených rozdílů 0–1). */
function dvaVlivy(x, z, y) {
  const [xx, zz, xz, xy, zy] = [soucin(x, x), soucin(z, z), soucin(x, z), soucin(x, y), soucin(z, y)];
  const det = xx * zz - xz * xz;
  let [a, b] = det > 1e-9 * xx * zz ? [(xy * zz - zy * xz) / det, (zy * xx - xy * xz) / det] : [0, zz ? zy / zz : 0];
  if (a < 0) [a, b] = [0, zz ? zy / zz : 0];
  if (b < 0) [a, b] = [xx ? xy / xx : 0, 0];
  const prumer = y.reduce((s, v) => s + v, 0) / y.length;
  const celkem = y.reduce((s, v) => s + (v - prumer) ** 2, 0);
  const zbytek = y.reduce((s, v, i) => s + (v - a * x[i] - b * z[i]) ** 2, 0);
  return { a, b, vysvetli: celkem ? 1 - zbytek / celkem : 0 };
}
/**
 * Co vysvětlí elektřinu navíc: topení, které běží, kdykoli je venku pod nějakou teplotou (0–14 °C), a k tomu něco, co jede
 * pořád. Různě dlouhá období faktur se srovnají podle vody. Vrátí { prah, kw, stale (kW), vysvetli, mesicu }, nebo null,
 * když to na topení nevypadá. Potřebuje aspoň 5 měsíců.
 */
export function hledejTopeni(srovnani) {
  const body = (srovnani || []).filter((m) => m.media.elektrina.rozdil != null);
  if (body.length < 5) return null;
  const y = body.map((m) => m.media.elektrina.faktura - delkaFaktury(m) * m.model.elektrina);
  const porad = body.map((m) => delkaFaktury(m) * m.zaklady.hodina);
  let nej = null;
  for (let prah = 0; prah <= 14; prah += 1) {
    const { a, b, vysvetli } = dvaVlivy(porad, body.map((m) => delkaFaktury(m) * m.zaklady.mraz(prah)), y);
    if (b > 0 && (!nej || vysvetli > nej.vysvetli + 0.005)) nej = { prah, kw: b, stale: a, vysvetli };
  }
  return nej && nej.kw >= 0.5 && nej.vysvetli >= 0.7 ? { ...nej, mesicu: body.length } : null;
}
/**
 * Totéž pro teplo: kolik kW by muselo něco brát, kdykoli je venku pod 0–5 °C, aby to sedělo na faktury. Podlahovka z modelu
 * se přitom nepočítá, hledá se celá. Vrátí { prah, kw, vysvetli, mesicu, hodin (za poslední měsíc) }, nebo null.
 */
export function hledejMrazoveTeplo(srovnani) {
  const body = (srovnani || []).filter((m) => m.media.teplo.rozdil != null);
  if (body.length < 5) return null;
  const podlaha = (m) => m.model.polozky.find((p) => p.klic === 'podlaha')?.mnozstvi || 0;
  const y = body.map((m) => m.media.teplo.faktura - delkaFaktury(m) * (m.model.teplo - podlaha(m)));
  let nej = null;
  for (let prah = 0; prah <= 5; prah += 1) {
    const { b, vysvetli } = dvaVlivy(body.map(() => 0), body.map((m) => delkaFaktury(m) * m.zaklady.mraz(prah) * 0.0036), y);
    if (!nej || vysvetli > nej.vysvetli + 0.02) nej = { prah, kw: b, vysvetli };
  }
  return nej && nej.kw >= 3 && nej.vysvetli >= 0.6 ? { ...nej, mesicu: body.length, hodin: body[body.length - 1].zaklady.mraz(nej.prah) } : null;
}
/**
 * Jaká hodnota spotřebiče by nejlíp seděla na faktury, kdyby všechno ostatní v modelu platilo (metoda nejmenších čtverců).
 * Jen pro spotřebiče s číslem (ne vzorcem). Vrátí { hodnota, mesicu }, nebo null.
 */
export function dopocitejHodnotu(klic, radky, srovnani) {
  const r = (radky || []).find((x) => x.klic === klic);
  if (!r || r.typ !== 'spotrebic' || r.vzorec || !Number(r.hodnota)) return null;
  let [uu, ur, n] = [0, 0, 0];
  for (const m of srovnani || []) {
    const p = m.model.polozky.find((x) => x.klic === klic);
    const x = m.media[r.medium];
    if (!p || p.chyba || p.zmereno || x?.rozdil == null || vsechnoNaraz(m) || !p.mnozstvi) continue;
    const u = p.mnozstvi / Number(r.hodnota);
    uu += u * u; ur += u * (x.rozdil + p.mnozstvi); n += 1;
  }
  return n >= 2 && uu ? { hodnota: Math.max(0, ur / uu), mesicu: n } : null;
}
/** Voda, teplo i elektřina jsou naráz o hodně nad modelem → spíš delší odečtové období než porucha jednoho zařízení. */
export const vsechnoNaraz = (m) => ['voda', 'elektrina', 'teplo'].every((k) => m.media[k].podil != null && m.media[k].podil >= 0.25);

/**
 * Utíká teplá voda, studená, nebo jen teplo? (Michal 15. 12.: „voda se nám ztrácí a mám podezření na tu teplou“)
 * Uniklá teplá voda musí být vidět na obou fakturách: každý m³ odnese i teplo na ohřátí. Teplo navíc se proto přepočítá na
 * m³ teplé vody a porovná s vodou navíc. Platí, když teplá voda teče přes stejný vodoměr jako studená. m = řádek ze
 * srovnaniSpotreby, vrátí { zaver, voda, teplo (navíc), jakoVoda, gjNaM3, m3, kc }, nebo null.
 * zaver: sedi | tepla (uniklá teplá voda) | studena | teplo (mizí bez vody) | vse (obojího víc jako při mytí) | min | chladna
 */
export function bilanceTeple(m, limit = 0.15) {
  const { voda, teplo } = m.media;
  const { tepla } = m.model.druhy;
  const ohrev = m.model.polozky.find((p) => p.klic === 'ohrev')?.mnozstvi;
  if (voda.rozdil == null || teplo.rozdil == null || !(tepla > 0) || !(ohrev > 0)) return null;
  const gjNaM3 = ohrev / tepla;
  const jakoVoda = teplo.rozdil / gjNaM3;
  const [vic, mene] = [(x, min) => x.podil > limit && x.rozdil > min, (x, min) => x.podil < -limit && x.rozdil < -min];
  const [vodaVic, teploVic] = [vic(voda, 15), vic(teplo, 3)];
  const bezne = tepla / m.model.voda;               // kolik teplé připadá na m³ vody při mytí
  const pomer = jakoVoda / voda.rozdil;
  const zaver = vodaVic && teploVic ? (pomer > bezne * 1.6 ? 'tepla' : pomer < bezne * 0.5 ? 'studena' : 'vse')
    : teploVic ? 'teplo' : vodaVic ? 'studena' : mene(teplo, 3) ? (mene(voda, 15) ? 'min' : 'chladna') : 'sedi';
  const m3 = zaver === 'tepla' ? Math.min(voda.rozdil, jakoVoda) : zaver === 'studena' ? voda.rozdil : null;
  const kc = zaver === 'tepla' && m.ceny.voda != null && m.ceny.teplo != null ? m3 * (m.ceny.voda + gjNaM3 * m.ceny.teplo) : zaver === 'teplo' ? teplo.kc : zaver === 'studena' ? voda.kc : null;
  return { zaver, voda: voda.rozdil, teplo: teplo.rozdil, jakoVoda, gjNaM3, m3, kc };
}

/** Kolik GJ chybělo o měsíc dřív (posunutý odečet měřiče tepla přelije část spotřeby do další faktury), jinak 0. */
export function chybeloTepla(m, srovnani) {
  const pred = (srovnani || []).find((x) => dalsiMesic(x.obdobi) === m.obdobi);
  return pred?.media.teplo.rozdil < -3 ? -pred.media.teplo.rozdil : 0;
}

// ---------- Trh ----------
/** Cena z ceníku platná v daný den (poslední s platností do toho dne), jinak null. */
/**
 * Skutečný výkon podlahovky z průtokoměrů na rozdělovači a dvou teploměrů: litry za minutu × o kolik se směs ochladí.
 * 3,9 kJ/(l·K) platí pro nemrznoucí směs (čistá voda má 4,19).
 */
export const vykonTopeni = (litryMin, vstup, vystup, teplo = 3.9) => (Number(litryMin) / 60) * teplo * (Number(vstup) - Number(vystup));
/** Jak trubka z kotelny izoluje: o kolik po cestě vychladne tekoucí voda → W na metr a °C (rozdíl proti zemi). */
export const ztrataTrubky = (litryMin, vKotelne, uNas, metru, zeme) => (vykonTopeni(litryMin, vKotelne, uNas, 4.186) * 1000) / (Number(metru) * ((Number(vKotelne) + Number(uNas)) / 2 - Number(zeme)));

export function cenaKDni(ceny, klic, den) {
  const c = (ceny || []).filter((x) => x.klic === klic && x.plati_od <= den).sort((a, b) => (a.plati_od < b.plati_od ? -1 : 1)).pop();
  return c ? Number(c.hodnota) : null;
}
/** Trh za měsíc: burza (Kč/kWh, průměr dní), běžné ceny a kolik by stála elektřina přes vlastní přípojku. */
export function trhMesice(obdobi, { trh = new Map(), ceny = [] } = {}) {
  const konec = konecMesice(obdobi);
  const spoty = [];
  for (let d = obdobi; d <= konec; d = pridejDny(d, 1)) { const s = trh.get(d)?.spot_kc; if (s != null) spoty.push(Number(s)); }
  const c = (klic) => cenaKDni(ceny, klic, konec);
  const naKwh = ['el_silova', 'el_distribuce', 'el_sluzby', 'el_dan'].map(c);
  const mesicne = (c('el_jistic') || 0) + (c('el_odberne_misto') || 0);
  return {
    obdobi, spot: spoty.length ? spoty.reduce((a, x) => a + x, 0) / spoty.length / 1000 : null, spotDni: spoty.length, dni: rozdilDni(obdobi, pridejDny(konec, 1)),
    pripojka: (kwh) => (naKwh.some((x) => x == null) ? null : naKwh.reduce((a, x) => a + x, 0) + (kwh ? mesicne / kwh : 0)),
    obvyklaPrirazka: c('el_prirazka'), teplo: c('teplo_primar'), sekundar: c('teplo_sekundar'), voda: c('voda_ricni'),
  };
}
/** Faktury proti trhu po měsících: elektřina (burza, přirážka, vlastní přípojka), teplo, říční voda a teplá říční voda. */
export function srovnaniTrhu(mesice, { trh = new Map(), ceny = [], radky = [] } = {}) {
  return (mesice || []).map((m) => {
    const t = trhMesice(m.obdobi, { trh, ceny });
    const mesic = Number(m.obdobi.slice(5, 7));
    const { elektrina: silova, sprava, elektrinaCelkem: celkem, teplo, voda } = m.ceny;
    const pripojka = t.pripojka(m.kwh);
    const prirazka = silova != null && t.spot != null ? silova - t.spot : null;
    const gjNaM3 = ((promennaNebo(radky, 't_tepla', 46, mesic) - promennaNebo(radky, 't_reky', 10, mesic)) * 4.186) / 1000 / (promennaNebo(radky, 'ucinnost_tepla', 98, mesic) / 100);
    return {
      obdobi: m.obdobi, nazev: nazevMesice(m.obdobi), kwh: m.kwh, gj: m.gj, m3: m.m3, spot: t.spot, silova, sprava, celkem, prirazka, obvyklaPrirazka: t.obvyklaPrirazka,
      spravaKc: sprava != null && m.kwh ? sprava * m.kwh : null,
      navicPrirazkaKc: prirazka != null && t.obvyklaPrirazka != null && m.kwh ? (prirazka - t.obvyklaPrirazka) * m.kwh : null,
      pripojka, protiPripojce: celkem != null && pripojka ? celkem / pripojka - 1 : null, protiPripojceKc: celkem != null && pripojka && m.kwh ? (celkem - pripojka) * m.kwh : null,
      teplo, teploTrh: t.teplo, teploSekundar: t.sekundar, protiTeplu: teplo != null && t.teplo ? teplo / t.teplo - 1 : null, protiTepluKc: teplo != null && t.teplo && m.gj ? (teplo - t.teplo) * m.gj : null,
      voda, vodaTrh: t.voda, nasobekVody: voda != null && t.voda ? voda / t.voda : null,
      teplaVoda: voda != null && teplo != null ? voda + gjNaM3 * teplo : null, teplaVodaTrh: t.voda != null && t.teplo != null ? t.voda + gjNaM3 * t.teplo : null,
    };
  });
}

// ---------- Nálezy: co je nad trhem nebo nad normál ----------
/**
 * Podezřelosti v energiích: [{ klic, uroven: 'cervena' | 'oranzova' | 'info', ikona, nazev, text, obdobi, kc }], nejvážnější
 * první. Klíč je stálý, takže jde nález označit „vím o tom“ a telefon kvůli němu zavibruje jen jednou.
 */
export function nalezyEnergii(spotreba, trh, { radky = [] } = {}) {
  const v = [];
  const pridej = (klic, uroven, ikona, nazev, text, obdobi, kc = null) => v.push({ klic: `${klic}:${obdobi.slice(0, 7)}`, skupina: 'energie', uroven, ikona, nazev, text, obdobi, kc: kc == null ? null : Math.round(kc) });
  const lim = (k, d) => promennaNebo(radky, k, d);
  const [limPripojka, limPrirazka, limTeplo, limVoda] = [lim('lim_elektrina', 15) / 100, lim('lim_prirazka', 1.5), lim('lim_teplo', 3) / 100, lim('lim_voda', 10) / 100];

  for (const m of spotreba || []) {
    const mes = m.nazev;
    if (vsechnoNaraz(m)) {
      const navic = ['voda', 'elektrina', 'teplo'].reduce((a, k) => a + (m.media[k].kc || 0), 0);
      pridej('naraz', 'cervena', '📏', `${mes}: o hodně víc všeho najednou`,
        `Voda ${proc(m.media.voda.podil)}, teplo ${proc(m.media.teplo.podil)}, elektřina ${proc(m.media.elektrina.podil)} proti provozu. To neudělá jedno zařízení – spíš delší odečtové období nebo špatně opsaný stav. Vyžádej si počáteční a konečné stavy měřidel. Navíc asi ${formatKc(navic)}.`, m.obdobi, navic);
      continue;
    }
    for (const [k, medium] of Object.entries(MEDIA)) {
      const x = m.media[k];
      if (!x.uroven) continue;
      const cisla = `Faktura ${cs(x.faktura, medium.des)} ${medium.jednotka}, podle provozu ${cs(x.model, medium.des)} ${medium.jednotka}.`;
      if (x.uroven === 'info') {
        pridej(`malo-${k}`, 'info', medium.ikona, `${mes}: ${medium.nazev.toLowerCase()} o ${cs(-x.podil * 100)} % méně, než odpovídá provozu`,
          `${cisla} Nejspíš kratší odečtové období${k === 'teplo' ? ', studenější voda na mytí, nebo se ohřívalo elektřinou' : ''}. Zbytek může přijít na další faktuře.`, m.obdobi, x.kc);
        continue;
      }
      const navic = k === 'elektrina' ? ` To je, jako by něco bralo ${cs(m.prikonNavic, 1)} kW ve dne v noci.` : k === 'voda' ? ` To je ${cs((x.rozdil * 1000) / m.zaklady.hodina)} l za hodinu navíc, ve dne v noci.` : '';
      const b = k === 'elektrina' ? null : bilanceTeple(m);
      const kam = !b ? '' : b.zaver === 'teplo' && k === 'teplo' ? ` Jako uniklá teplá voda by to bylo ${cs(b.jakoVoda)} m³, vody ale ${b.voda > 1 ? `je navíc jen ${cs(b.voda)} m³` : 'navíc není'}. Teplo tedy mizí jinudy: podlahovka, trubka z kotelny, výměník.${chybeloTepla(m, spotreba) ? ` O měsíc dřív ale ${cs(chybeloTepla(m, spotreba), 1)} GJ chybělo, část může být jen posunutý odečet.` : ''}`
        : b.zaver === 'tepla' ? ` Vody i tepla je navíc, sedí to na uniklou teplou vodu (asi ${cs(b.m3)} m³).`
          : b.zaver === 'studena' && k === 'voda' ? ' Tepla navíc skoro není, takže je to studená voda.'
            : b.zaver === 'vse' ? ' Vody i tepla je víc ve stejném poměru jako při mytí, spíš tedy delší odečtové období.' : '';
      pridej(`spotreba-${k}`, x.uroven, medium.ikona, `${mes}: ${medium.nazev.toLowerCase()} o ${cs(x.rozdil, medium.des)} ${medium.jednotka} navíc (${proc(x.podil)})`,
        `${cisla}${navic}${kam}${x.kc ? ` Stojí to asi ${formatKc(x.kc)} bez DPH.` : ''}`, m.obdobi, x.kc);
    }
  }
  const topeni = hledejTopeni(spotreba);
  const posledni = (spotreba || [])[(spotreba || []).length - 1];
  if (topeni && posledni && posledni.media.elektrina.uroven && posledni.media.elektrina.uroven !== 'info') {
    const topitka = radky.find((r) => r.klic === 'topitka');
    const naKus = topitka && Number(topitka.kusu) > 1 ? ` Na topítka v totemech by vycházelo ${cs(Math.round((topeni.kw * 100) / Number(topitka.kusu)) * 10)} W na kus, podívej se na jejich štítek.` : '';
    pridej('topeni', 'cervena', '🔌', `Elektřina navíc vypadá na topení kolem ${cs(topeni.kw, 1)} kW`,
      `Spotřeba navíc se drží hodin, kdy je venku pod ${cs(topeni.prah)} °C (vysvětlí ${cs(topeni.vysvetli * 100)} % rozdílů za ${topeni.mesicu} měsíců).${naKus} Zkontroluj i termostaty a topná tělesa: zásobník zimního provozu, bojler, technická místnost.`,
      posledni.obdobi, posledni.media.elektrina.kc);
  }

  let predchozi = null;
  for (const t of trh || []) {
    const mes = t.nazev;
    if (t.prirazka != null && t.prirazka > limPrirazka) {
      pridej('prirazka', t.prirazka > limPrirazka * 1.2 ? 'cervena' : 'oranzova', '⚡', `${mes}: přirážka k burze ${cs(t.prirazka, 2)} Kč za kWh`,
        `Na burze stála elektřina ${cs(t.spot, 2)} Kč, na faktuře ${cs(t.silova, 2)} Kč. Obvyklá přirážka je kolem ${cs(t.obvyklaPrirazka, 2)} Kč, navíc je to asi ${formatKc(t.navicPrirazkaKc)}.`, t.obdobi, t.navicPrirazkaKc);
    }
    if (t.protiPripojce != null && t.protiPripojce > limPripojka) {
      pridej('pripojka', t.protiPripojce > 2 * limPripojka ? 'cervena' : 'oranzova', '⚡', `${mes}: elektřina o ${cs(t.protiPripojce * 100)} % dražší než vlastní přípojka`,
        `Platíš ${cs(t.celkem, 2)} Kč za kWh (z toho správa ${cs(t.sprava, 2)} Kč), běžná cena pro firmu je ${cs(t.pripojka, 2)} Kč. Rozdíl ${formatKc(t.protiPripojceKc)} bez DPH.`, t.obdobi, t.protiPripojceKc);
    }
    if (t.protiTeplu != null && t.protiTeplu > limTeplo) {
      pridej('teplo', t.protiTeplu > 0.15 ? 'cervena' : 'oranzova', '🔥', `${mes}: teplo o ${cs(t.protiTeplu * 100)} % nad ceníkem parovodu`,
        `Platíš ${cs(t.teplo)} Kč za GJ, ceník výrobce je ${cs(t.teploTrh)} Kč. Rozdíl ${formatKc(t.protiTepluKc)} bez DPH.`, t.obdobi, t.protiTepluKc);
    }
    if (predchozi) {
      const skok = (a, b) => (a != null && b ? a / b - 1 : null);
      const trhDolu = skok(t.teploTrh, predchozi.teploTrh);
      if (trhDolu != null && trhDolu < -0.01 && t.teplo != null && predchozi.teplo != null && t.teplo > predchozi.teplo * 0.995) {
        pridej('teplo-nezlevnilo', 'oranzova', '🔥', `${mes}: teplo na trhu zlevnilo, tobě ne`,
          `Ceník výrobce klesl z ${cs(predchozi.teploTrh)} na ${cs(t.teploTrh)} Kč za GJ, na faktuře zůstalo ${cs(t.teplo)} Kč.`, t.obdobi, (t.teplo - (predchozi.teplo + t.teploTrh - predchozi.teploTrh)) * (t.gj || 0));
      }
      for (const [k, nazev, ikona, jed, limit] of [['voda', 'voda', '💧', 'm³', limVoda], ['sprava', 'správa elektrického zařízení', '🧰', 'kWh', 0.03]]) {
        const s = skok(t[k], predchozi[k]);
        if (s != null && s > limit) pridej(`zdrazeni-${k}`, s > 2 * limit ? 'cervena' : 'oranzova', ikona, `${mes}: ${nazev} zdražila o ${cs(s * 100)} %`, `Z ${cs(predchozi[k], 2)} na ${cs(t[k], 2)} Kč za ${jed}.`, t.obdobi, (t[k] - predchozi[k]) * ((k === 'voda' ? t.m3 : t.kwh) || 0));
      }
    }
    predchozi = t;
  }
  return seradNalezy(v);
}
const UROVNE = { cervena: 0, oranzova: 1, info: 2 };
export const seradNalezy = (n) => [...n].sort((a, b) => (a.obdobi !== b.obdobi ? (a.obdobi < b.obdobi ? 1 : -1) : UROVNE[a.uroven] - UROVNE[b.uroven] || (b.kc || 0) - (a.kc || 0)));

// ---------- Osmóza a teplá voda po dnech ----------
/** Osmóza a teplá voda v průměrný a nejvytíženější den měsíce (m = řádek ze srovnaniSpotreby), doba výroby osmózy. */
export function vodaNaDen(m, radky, nav = null) {
  const { tepla, osmoza } = m.model.druhy;
  const dni = m.zaklady.dni;
  const vykon = promennaNebo(radky, 'osm_vykon', 300);
  const dny = (nav?.dny || []).filter((d) => d.den >= m.obdobi && d.den < m.do_ && d.aut != null && d.cely !== false).sort((a, b) => b.aut - a.aut);
  const soucet = dny.reduce((a, d) => a + Number(d.aut), 0);
  const nej = dny.length >= 10 && soucet ? { den: dny[0].den, aut: Number(dny[0].aut), podil: (Number(dny[0].aut) / soucet) * (dny.length / dni) } : null;
  const den = (podil) => ({ osmoza: osmoza * 1000 * podil, vyroba: (osmoza * 1000 * podil) / vykon, tepla: tepla * 1000 * podil });
  return { prumer: den(1 / dni), nejvic: nej ? { ...nej, ...den(nej.podil) } : null, nadrz: promennaNebo(radky, 'osm_nadrz', null), velkyDen: promennaNebo(radky, 'osm_velky_den', null), naAuto: m.zaklady.auto ? (osmoza * 1000) / m.zaklady.auto : null };
}

// ---------- Výchozí proměnné a spotřebiče ----------
const P = (klic, skupina, nazev, hodnota, jednotka, zdroj, poznamka = null, dalsi = {}) => ({ klic, typ: 'promenna', skupina, nazev, hodnota, jednotka, zdroj, poznamka, ...dalsi });
const S = (klic, skupina, nazev, medium, hodnota, jednotka, podle, zdroj, dalsi = {}) => ({
  klic, typ: 'spotrebic', skupina, nazev, medium, ...(typeof hodnota === 'string' ? { vzorec: hodnota } : { hodnota }), jednotka, podle, zdroj, ...dalsi });
/** Začátek modelu: štítky zařízení, zbytek odhady. Michal je mění a přidává v Náklady → Proměnné. */
export const VYCHOZI_SPOTREBA = [
  P('prutok', 'prutoky', 'Průtok pistole', 11, 'l/min', 'stitek', 'Čerpadlo 3HK1.15 při 950 otáčkách. Box 4 (WS201) dává asi 9,8.'),
  P('voda_tece', 'prutoky', 'Jakou část zaplaceného času voda teče', 85, '%', 'odhad', 'Zbytek je volba programu, obcházení auta a puštěná spoušť.'),
  P('mycka_sekund', 'prutoky', 'Kolik sekund mytí je za 1 Kč', 3.5, 's', 'cenik', 'Když chybí odečty motohodin, spočítají se z tržby.'),
  S('p_myti', 'programy', 'Hlavní mytí – teplá voda', 'voda', 'prutok * voda_tece / 100', 'l/min', 'mth', 'odhad', { podil: 34, voda_druh: 'tepla', zmekcena: true }),
  S('p_vosk', 'programy', 'Vosk – teplá voda', 'voda', 'prutok * voda_tece / 100', 'l/min', 'mth', 'odhad', { podil: 11, voda_druh: 'tepla', zmekcena: true }),
  S('p_oplach', 'programy', 'Oplach – studená voda', 'voda', 'prutok * voda_tece / 100', 'l/min', 'mth', 'odhad', { podil: 30, voda_druh: 'studena' }),
  S('p_pena', 'programy', 'Pěna a předmytí', 'voda', 'prutok * voda_tece / 100', 'l/min', 'mth', 'odhad', { podil: 13, voda_druh: 'studena', zmekcena: true }),
  S('p_osmoza', 'programy', 'Závěrečný oplach – osmóza', 'voda', 'prutok * voda_tece / 100', 'l/min', 'mth', 'odhad', { podil: 12, voda_druh: 'osmoza', zmekcena: true,
    poznamka: 'Neoplachuje každý. 12 % vychází na zhruba 1500 l ve velmi vytížený den.' }),
  P('osm_vykon', 'osmoza', 'Kolik osmózy se vyrobí za hodinu', 300, 'l/h', 'stitek', 'RO 300/450-BB.'),
  P('osm_prikon', 'osmoza', 'Příkon osmózy', 0.6, 'kW', 'stitek'),
  P('osm_vyteznost', 'osmoza', 'Kolik vody se v osmóze využije', 62, '%', 'odhad', 'Zbytek odteče do kanálu. Nová membrána využije víc.'),
  P('osm_nadrz', 'osmoza', 'Zásobník osmózy', 1530, 'l', 'stitek'),
  P('osm_velky_den', 'osmoza', 'Osmóza ve velmi vytížený den', 1500, 'l', 'odhad', 'Podle Michala. Appka s tím porovná, co vychází z modelu.'),
  S('osm_odpad', 'osmoza', 'Osmóza – voda, která při výrobě odteče', 'voda', '100 / osm_vyteznost - 1', 'm³', 'osmoza', 'odhad', { voda_druh: 'odpad', zmekcena: true }),
  S('osm_cerpadlo', 'osmoza', 'Čerpadlo osmózy', 'elektrina', 'osm_prikon / osm_vykon * 1000', 'kWh', 'osmoza', 'stitek'),
  P('tvrdost', 'osmoza', 'Tvrdost říční vody', 11, '°dH', 'odhad'),
  P('zmek_kapacita', 'osmoza', 'Změkčovač vydrží do regenerace', 200, 'm³·°dH', 'stitek'),
  P('regen_voda', 'osmoza', 'Voda na jednu regeneraci', 400, 'l', 'odhad'),
  P('regen_sul', 'osmoza', 'Sůl na jednu regeneraci', 5, 'kg', 'odhad'),
  S('regenerace', 'osmoza', 'Regenerace změkčovače', 'voda', 'tvrdost / zmek_kapacita * regen_voda', 'l', 'zmekcena', 'odhad', { voda_druh: 'odpad' }),
  P('t_tepla', 'tepla', 'Teplota teplé vody na mytí', 46, '°C', 'odhad'),
  P('t_reky', 'tepla', 'Teplota říční vody', null, '°C', 'odhad', 'Po měsících.', { mesice: [3, 3, 5.5, 9.5, 13.5, 17.5, 19.5, 19.5, 17, 13, 8.5, 4.5] }),
  P('ucinnost_tepla', 'tepla', 'Účinnost výměníku v kotelně', 98, '%', 'odhad', 'Ztráty trubky k nám se počítají zvlášť.'),
  S('ohrev', 'tepla', 'Ohřev vody na mytí', 'teplo', '(t_tepla - t_reky) * 4.186 / ucinnost_tepla * 100', 'MJ', 'tepla', 'odhad'),
  S('bojler', 'tepla', 'Ztráta bojleru', 'teplo', 2.3, 'kWh', 'den', 'stitek', { poznamka: 'Bojler Buderus 388 l: 2,3 kWh za den.' }),
  P('trubka_m', 'tepla', 'Délka trubky z kotelny', 100, 'm', 'odhad', 'Vede v zemi, asi 100 metrů (Michal 15. 12.).'),
  P('trubka_ztrata', 'tepla', 'Kolik trubka ztrácí na metr', 0.25, 'W/m·°C', 'odhad', 'Dobře izolovaná 0,2–0,3, stará kolem 0,5, mokrá nebo bez izolace 2 a víc. Jde změřit: Spotřeba → Změřit trubku z kotelny.'),
  S('ztraty_tepla', 'tepla', 'Ztráty trubky z kotelny', 'teplo', 'trubka_m * trubka_ztrata * (t_tepla - t_reky) / 1000', 'kW', 'hodina', 'odhad', { poznamka: 'Studená jde přes vodoměr do kotelny, tam se ohřeje a vrací se k nám trubkou v zemi (Michal 15. 12.). Země má podobnou teplotu jako řeka.' }),
  S('zima_voda', 'zima', 'Zimní okruh – doplňování zásobníku', 'voda', 10, 'l/h', 'mraz', 'odhad', { prah: 2, voda_druh: 'odpad', poznamka: 'Běží od 2 °C, zásobník se sám dopouští říční vodou.' }),
  S('zima_cerpadlo', 'zima', 'Čerpadlo zimního okruhu', 'elektrina', 0.55, 'kW', 'mraz', 'stitek', { prah: 2 }),
  S('topitka', 'zima', 'Topítka v totemech', 'elektrina', 10, 'W/°C', 'stupne', 'doplnit', { prah: 4, kusu: 5, poznamka: 'Drží asi 4 °C v malém prostoru. Až zjistíš příkon ze štítku, uprav.' }),
  S('podlaha', 'zima', 'Podlahové topení v boxech', 'teplo', 16, 'kW', 'mraz', 'odhad', { prah: -2, poznamka: 'Letos zima skoro nebyla a panely se skoro nevyhřívaly (Michal 15. 12.), proto počítám až s mrazem pod −2 °C. Výkon jde změřit: Spotřeba → Změřit podlahovku.' }),
  P('motor_prikon', 'elektro', 'Příkon motoru čerpadla', 2.98, 'kW', 'stitek', 'Motor 2,2 kW na hřídeli, 5,9 A.'),
  S('cerpadla', 'elektro', 'Vysokotlaká čerpadla při mytí', 'elektrina', 'motor_prikon * voda_tece / 100', 'kW', 'mth', 'stitek'),
  S('cerpadla_volno', 'elektro', 'Vysokotlaká čerpadla naprázdno', 'elektrina', 'motor_prikon * (100 - voda_tece) / 100', 'kW', 'mth', 'odhad', { podil: 40 }),
  P('vysavac_minut', 'elektro', 'Kolik minut vysává za 10 Kč', 3, 'min', 'cenik'),
  S('vysavace', 'elektro', 'Vysavače pro zákazníky', 'elektrina', 4.3, 'kW', 'vysavac', 'stitek'),
  S('vysavac_minci', 'elektro', 'Vysavač mincí do trezoru', 'elektrina', '4.3 * 10 / 60', 'kWh', 'den', 'odhad', { poznamka: 'Počítám 10 minut denně.' }),
  S('svetla', 'elektro', 'LED zářivky nad myčkou', 'elektrina', 400, 'W', 'tma', 'doplnit', { poznamka: 'Svítí celou noc. Spočítej zářivky × W a uprav.' }),
  S('kamery', 'elektro', 'Kamery a záznam', 'elektrina', 110, 'W', 'hodina', 'odhad'),
  S('terminaly', 'elektro', 'Platební terminály a mincovníky', 'elektrina', 90, 'W', 'hodina', 'odhad'),
  S('rizeni', 'elektro', 'Řízení myčky, panel, internet', 'elektrina', 120, 'W', 'hodina', 'odhad'),
  S('menicka', 'elektro', 'Měnička peněz', 'elektrina', 40, 'W', 'hodina', 'odhad'),
  S('obeh', 'elektro', 'Oběhová čerpadla topení a vody', 'elektrina', 100, 'W', 'hodina', 'odhad'),
  S('klimatizace', 'bouda', 'Klimatizace v boudě (topí)', 'elektrina', 40, 'W/°C', 'stupne', 'odhad', { prah: 18, podil: 30, poznamka: 'Topí se, jen když je někdo v práci, pak se vypíná (Michal 15. 12.). Podle docházky je to asi 200 hodin měsíčně. Zpřesní ji odečty elektroměru v boudě.' }),
  P('nabiti_tydne', 'bouda', 'Kolikrát týdně se auto nabíjí', 1.9, '×', 'odhad'),
  P('nabiti_km', 'bouda', 'Kolik km dojezdu se dobije', 260, 'km', 'odhad'),
  P('nabiti_spotreba', 'bouda', 'Spotřeba auta', 15, 'kWh/100 km', 'mereni'),
  P('nabiti_ucinnost', 'bouda', 'Účinnost nabíjení', 90, '%', 'odhad', 'Ztráty nabíječky a kabelu.'),
  S('nabiti', 'bouda', 'Nabíjení auta', 'elektrina', 'nabiti_km * nabiti_spotreba / nabiti_ucinnost', 'kWh', 'nabiti', 'odhad'),
  S('uklid', 'ostatni', 'WC, úklid a mytí boxů', 'voda', 150, 'l', 'den', 'odhad'),
  P('lim_spotreba', 'hlidani', 'Spotřeba nad model: upozornit od', 20, '%', 'odhad', 'Dvojnásobek už je červeně.'),
  P('lim_elektrina', 'hlidani', 'Elektřina dražší než vlastní přípojka: upozornit od', 15, '%', 'odhad'),
  P('lim_prirazka', 'hlidani', 'Přirážka pronajímatele k burze: upozornit nad', 1.5, 'Kč/kWh', 'odhad'),
  P('lim_teplo', 'hlidani', 'Teplo nad ceník parovodu: upozornit od', 3, '%', 'odhad'),
  P('lim_voda', 'hlidani', 'Zdražení vody: upozornit od', 10, '%', 'odhad'),
  P('lim_faktura', 'hlidani', 'Faktura vyšší, než u dodavatele bývá: upozornit od', 50, '%', 'odhad'),
].map((r, i) => ({ kusu: 1, podil: 100, zmekcena: false, aktivni: true, hodnota: null, vzorec: null, mesice: null, medium: null, podle: null, prah: null, boxy: null, voda_druh: null, plati_od: null, plati_do: null, poznamka: null, ...r, poradi: (i + 1) * 10 }));
