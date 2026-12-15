// Čtení jakékoli přijaté faktury (PDF s textem, text ze skenu nebo fotky, ISDOC) bez AI – jen pravidla a kontrolní součty.
// Bez závislostí, ať jde stejný kód pustit ve funkci faktury (Deno) i v testech (Node). pdf.js dá kousky textu s polohou
// { s, x, y, w }, tady se z nich složí řádky s buňkami a z nich údaje: číslo, IČO dodavatele, data, částky, DPH,
// položky a za jaký měsíc je. Co nesedí nebo chybí, vrátí v „chyby“ – taková faktura čeká v appce na kontrolu.
// Popisky se hledají bez diakritiky (buňka má vedle textu s i n = malá písmena bez háčků, stejně dlouhé), takže stejná
// pravidla platí i pro text přečtený ze skenu.

const MESICE = [['leden', 'ledna', 'january'], ['unor', 'unora', 'february'], ['brezen', 'brezna', 'march'], ['duben', 'dubna', 'april'],
  ['kveten', 'kvetna', 'may'], ['cerven', 'cervna', 'june'], ['cervenec', 'cervence', 'july'], ['srpen', 'srpna', 'august'],
  ['zari', 'zari', 'september'], ['rijen', 'rijna', 'october'], ['listopad', 'listopadu', 'november'], ['prosinec', 'prosince', 'december']];

// ---------- Text ----------
const uklid = (s) => String(s ?? '').replace(/\p{Cc}/gu, ' ').replace(/\s+/g, ' ').trim();
const BEZ = { ł: 'l', ø: 'o', đ: 'd', þ: 'c', ę: 'e', ą: 'a', ß: 's' };
/** Malá písmena bez diakritiky, stejný počet znaků (pozice se nepohnou). */
export function bezDiakritiky(s) {
  return [...String(s ?? '')].map((z) => {
    const m = z.toLowerCase();
    if (BEZ[m]) return BEZ[m];
    const n = m.normalize('NFD').replace(/\p{M}/gu, '');
    return n.length === z.length ? n : z;
  }).join('');
}
const bunka = (s, x) => { const t = uklid(s); return { s: t, n: bezDiakritiky(t), x }; };
const radek = (b) => ({ b, t: b.map((c) => c.s).join(' '), n: b.map((c) => c.n).join(' ') });

/**
 * Kousky textu → řádky shora dolů, v řádku buňky zleva doprava. Kousky, které na sebe navazují (písmena s háčkem z jiného
 * písma: „DA“ „Ň“ „OVÝ“), se spojí; větší mezera = nová buňka.
 */
export function radkyFaktury(kousky, tolerance = 2.5) {
  const radky = [];
  for (const k of kousky || []) {
    if (!k || typeof k.s !== 'string' || !k.s.trim()) continue;
    let r = radky.find((x) => Math.abs(x.y - k.y) <= tolerance);
    if (!r) { r = { y: k.y, k: [] }; radky.push(r); }
    r.k.push({ s: k.s, x: Number(k.x) || 0, w: Number(k.w) || 0 });
  }
  radky.sort((a, b) => b.y - a.y);
  return radky.map((r) => {
    const bunky = [];
    for (const k of r.k.sort((a, b) => a.x - b.x)) {
      const p = bunky[bunky.length - 1];
      const mezera = p ? k.x - p.konec : Infinity;
      if (p && mezera > -30 && mezera < 4.2) {
        p.s += mezera < 1.3 ? k.s : ` ${k.s}`;
        p.konec = Math.max(p.konec, k.x + k.w);
      } else bunky.push({ s: k.s, x: k.x, konec: k.x + k.w });
    }
    return radek(bunky.map((c) => bunka(c.s, c.x)).filter((c) => c.s));
  }).filter((r) => r.b.length);
}

/** Holý text (sken nebo fotka přečtená Googlem) → řádky; tabulátor, svislá čára nebo víc mezer = nová buňka. */
export function radkyZHolehoTextu(text) {
  return String(text || '').split(/\r?\n/).map((r) => {
    let x = 0;
    const b = [];
    for (const s of r.split(/\t|\s{3,}|\s*\|\s*/)) { const c = bunka(s, x); x += 60 + s.length * 5; if (c.s) b.push(c); }
    return radek(b);
  }).filter((r) => r.b.length);
}

// ---------- Čísla, data, IČO ----------
const MENA = /(kč|k[þèéeć6](?=\s*$)|czk|eur|pln|zł|€|,-+)/gi;
/** „25 890,19 Kč“ → 25890.19, „12 000.00 CZK“ → 12000, „€74.00“ → 74, „- 1 636,37“ → -1636.37; jinak null. */
export function castka(s) {
  let t = String(s ?? '').replace(MENA, '').replace(/[−–]/g, '-').replace(/\s/g, '');
  if (!/^-?[\d.,]+$/.test(t) || !/\d/.test(t)) return null;
  const c = t.lastIndexOf(',');
  const d = t.lastIndexOf('.');
  if (c >= 0 && d >= 0) t = c > d ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  else if (c >= 0) t = t.replace(',', '.');
  else if (d >= 0 && /^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');   // 12.345 = tisíce
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : null;
}
const kc = (n) => (n == null ? null : Math.round(n * 100) / 100 || 0);
const soucet = (pole, klic) => kc(pole.reduce((a, x) => a + (x[klic] || 0), 0));
const MA_MENU = /(kč|k[þè]|czk|eur|€)/i;
const JEN_MENA = /^(kč|k[þè]|czk|eur|€)$/i;

/** Všechny částky v řádku (s desetinnou částí nebo měnou), zleva. jenPenize = false vezme i holá celá čísla. */
function castkyRadku(r, jenPenize = true) {
  const vysl = [];
  r.b.forEach((c, i) => {
    if (najdiDatum(c.s) || /^\d{1,2}(?:[.,]\d+)?\s?%$/.test(c.s)) return;
    const cela = castka(c.s);
    if (cela != null) {
      if (!jenPenize || /[.,]\d{2,4}$/.test(c.s.trim()) || MA_MENU.test(c.s) || (r.b[i + 1] && JEN_MENA.test(r.b[i + 1].s))) vysl.push({ n: cela, x: c.x, i });
      return;
    }
    if (/\d\s?\/\s?\d{3,4}|\d{6,}-|[A-Z]{2}\d{2}\s/.test(c.s)) return;   // účty, IBAN
    for (const m of c.s.match(/-?\d{1,3}(?:\s\d{3})+(?:[.,]\d{1,4})?|-?\d+(?:[.,]\d{1,4})?/g) || []) if (/[.,]\d{2}$/.test(m)) vysl.push({ n: castka(m), x: c.x, i });
  });
  return vysl;
}

const p2 = (x) => String(x).padStart(2, '0');
const platneDatum = (r, m, d) => r >= 2015 && r <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31;
/** První datum v textu jako YYYY-MM-DD (30.11.2026 · 23. 12. 2026 · 2026.11.27 · 01.06.26 · November 28, 2026). */
export function najdiDatum(s) {
  const t = String(s ?? '');
  let m = t.match(/(?<!\d)(\d{1,2})\s?[.,]\s?(\d{1,2})\s?\.\s?(20\d{2})(?!\d)/);
  if (m && platneDatum(+m[3], +m[2], +m[1])) return `${m[3]}-${p2(m[2])}-${p2(m[1])}`;
  m = t.match(/(?<!\d)(20\d{2})[.-](\d{1,2})[.-](\d{1,2})(?!\d)/);
  if (m && platneDatum(+m[1], +m[2], +m[3])) return `${m[1]}-${p2(m[2])}-${p2(m[3])}`;
  m = t.match(/\b([A-Z][a-z]{2,8})\s+(\d{1,2}),\s*(20\d{2})/);
  if (m) {
    const i = MESICE.findIndex((x) => x[2].slice(0, 3) === m[1].slice(0, 3).toLowerCase());
    if (i >= 0) return `${m[3]}-${p2(i + 1)}-${p2(m[2])}`;
  }
  m = t.match(/(?<![\d.])(\d{1,2})\.(\d{1,2})\.(\d{2})(?![\d.])/);
  if (m && platneDatum(2000 + +m[3], +m[2], +m[1])) return `20${m[3]}-${p2(m[2])}-${p2(m[1])}`;
  return null;
}

/** Platné české IČO (8 číslic, kontrolní číslice modulo 11). */
export function platneIco(ico) {
  const t = String(ico ?? '');
  if (!/^\d{8}$/.test(t) || t === '00000000') return false;
  const z = [...t.slice(0, 7)].reduce((a, c, i) => a + Number(c) * (8 - i), 0) % 11;
  return Number(t[7]) === (z === 0 ? 1 : z === 1 ? 0 : 11 - z);
}

/** Liší se dvě čísla nejvýš o dvě vložené, vynechané nebo změněné číslice? */
function podobne(a, b) {
  if (Math.abs(a.length - b.length) > 2) return false;
  let pred = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const ted = [i];
    for (let j = 1; j <= b.length; j += 1) ted[j] = Math.min(pred[j] + 1, ted[j - 1] + 1, pred[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    pred = ted;
  }
  return pred[b.length] <= 2;
}

// ---------- Hledání podle popisků (výrazy bez diakritiky, hledá se v c.n) ----------
/** Hodnota za popiskem: zbytek buňky, další buňky v řádku, případně řádky pod ním. fn(text) vrátí hodnotu nebo null. */
function zaPopiskem(radky, re, fn, { dolu = 2, stop = null } = {}) {
  for (let i = 0; i < radky.length; i += 1) {
    for (let j = 0; j < radky[i].b.length; j += 1) {
      const c = radky[i].b[j];
      const m = c.n.match(re);
      if (!m) continue;
      const vlastni = fn(c.s.slice(m.index + m[0].length));
      if (vlastni != null) return vlastni;
      for (let k = j + 1; k < radky[i].b.length; k += 1) {
        if (stop && stop.test(radky[i].b[k].n)) break;
        const v = fn(radky[i].b[k].s);
        if (v != null) return v;
      }
      for (let d = 1; d <= dolu && radky[i + d]; d += 1) {
        const pod = radky[i + d].b.filter((x) => Math.abs(x.x - c.x) < 130).sort((a, b) => Math.abs(a.x - c.x) - Math.abs(b.x - c.x));
        for (const x of pod) { const v = fn(x.s); if (v != null) return v; }
      }
    }
  }
  return null;
}

const POPIS_DATA = /(vystaven|splatnost|plneni|uskutecn|odvodu|symbol|issue|due|payment|delivery|duzp|uzp|uhrad|^vs:)/;
const datum = (radky, re, v = {}) => zaPopiskem(radky, re, najdiDatum, { stop: POPIS_DATA, ...v });

/** Částka u popisku: poslední částka v řádku za popiskem, jinak v řádku pod ním. Platí poslední nález na faktuře. */
function castkaU(radky, re, vyjma = null) {
  let nalez = null;
  radky.forEach((r, i) => {
    if (vyjma && vyjma.test(r.n)) return;
    r.b.forEach((c, j) => {
      const m = c.n.match(re);
      if (!m) return;
      const zbytek = { b: [bunka(c.s.slice(m.index + m[0].length).replace(/^[\s:]+/, ''), c.x), ...r.b.slice(j + 1)].filter((x) => x.s) };
      let cs = castkyRadku(zbytek);
      if (!cs.length) cs = castkyRadku(zbytek, false).filter((x) => Math.abs(x.n) >= 100 || x.n === 0);
      if (!cs.length && radky[i + 1]) cs = castkyRadku(radky[i + 1]);
      if (cs.length) nalez = cs[cs.length - 1].n;
    });
  });
  return nalez;
}

// ---------- Rekapitulace DPH ----------
/** Základ × sazba = DPH (a základ + DPH = celkem). Pro každou sazbu největší základ = rekapitulace, kladný před odpočtem zálohy. */
function rekapitulace(radky) {
  const podle = new Map();
  const zkus = (sazba, z, d, c) => {
    if (!z || !d || Math.sign(z) !== Math.sign(d) || Math.abs((z * sazba) / 100 - d) > Math.max(0.06, Math.abs(z) * 0.0006)) return;
    const stary = podle.get(sazba);
    const vic = !stary || Math.abs(z) > Math.abs(stary.zaklad) + 0.01 || (z > 0 && stary.zaklad < 0 && z >= -stary.zaklad - 0.01);
    if (vic) podle.set(sazba, { sazba, zaklad: kc(z), dph: kc(d), celkem: kc(c != null && Math.abs(z + d - c) < 0.06 ? c : z + d) });
  };
  for (const r of radky) {
    const cs = castkyRadku(r).map((c) => c.n);
    for (let i = 0; i + 1 < cs.length; i += 1) for (const sazba of [21, 12]) zkus(sazba, cs[i], cs[i + 1], cs[i + 2]);
  }
  // Základ a DPH každý na svém řádku („Základ DPH 21%: 600,00“ a „DPH 21%: 126,00“; „bez DPH … 2 461,51“ a „Výše DPH … 516,92“)
  const castkyU = (re, vyjma) => radky.filter((r) => re.test(r.n) && !(vyjma && vyjma.test(r.n))).flatMap((r) => castkyRadku(r).map((c) => c.n)).filter(Boolean);
  const dane = castkyU(/dph/, /(zaklad|bez dph)/);
  for (const z of castkyU(/(zaklad|bez dph|subtotal)/)) for (const d of dane) for (const sazba of [21, 12]) zkus(sazba, z, d, null);
  return [...podle.values()].sort((a, b) => b.sazba - a.sazba);
}

// ---------- Číslo dokladu ----------
const jakoCislo = (s) => {
  const m = String(s ?? '').trim().match(/^[:\s#]*((?=[\w/-]*\d)[A-Za-z]{0,5}-?\d[\w/-]{2,24})(?![\w])/);
  return m && !najdiDatum(m[1]) && !/^\d{3}$/.test(m[1]) ? m[1].replace(/[/-]+$/, '') : null;
};
const CISLO_POPISKY = [
  /(?:faktura|doklad|dokladu|vyuctovani|invoice)[^\d]{0,28}?(?:c(?:islo)?\s?[.:]{1,2}|\bno\.?|\bnr\.?|\bnumber)\s*:?/,
  /^.?islo\s+(?:dokladu|faktury|vyuctovani)\s*:?/,
  /^cislo:/,
  /^(?:proforma\s+)?faktura\s*(?:[–-]\s*)?(?:danovy\s+doklad|vat)?\s*:?$/,
  /^faktura\s+(?:danovy\s+doklad\s+)?(?=[a-z]{0,4}\d)/,
];
const ODKAZ_JINAM = /(zalohov\S* faktu|k platbe|danovemu dokladu|uhrazen\S* zaloh|zaplacen\S* (?:zaloh|platb)|duvod opravy|prehled zaloh)/;
function cisloDokladu(radky, { predmet = '', soubor = '' } = {}) {
  for (const r of radky) {
    const j = r.b.findIndex((c) => /^invoice number/.test(c.n));
    if (j >= 0) return [r.b[j].s.slice(14), ...r.b.slice(j + 1).map((c) => c.s)].join('-').replace(/[^\w/-]+/g, '-').replace(/-{2,}/g, '-').replace(/^-|-$/g, '') || null;
  }
  const vlastni = radky.filter((r, i) => i < 6 && /zalohova faktura/.test(r.n) ? true : !ODKAZ_JINAM.test(r.n));
  for (const re of CISLO_POPISKY) {
    const c = zaPopiskem(vlastni, re, jakoCislo, { dolu: 2, stop: /symbol|odberatel|dodavatel/ });
    if (c) return c;
  }
  const z = `${predmet} ${soubor}`.match(/(?:faktur\p{L}*|invoice|fa|fv)[^\d]{0,14}?((?=[\w/-]*\d)[A-Z]{0,4}\d[\w/-]{3,20})/iu);
  return z ? z[1] : null;
}

// ---------- Položky ----------
const SAZBA = /^(\d{1,2})(?:[.,]0+)?\s?%$/;
const S_JEDNOTKOU = /^(-?[\d\s.,]+)\s?(ks|kus|kg|l|hod|j|m|kwh|m3|m³|gj|sada|rok|tuny|hodiny|kan|pc)\.?$/i;
const KONEC_POLOZEK = /^(soucet|celkem|mezisoucet|zaokrouhl|rekapitulace|rozpis dph|sazba|sumar|subtotal|total|zaklad|vystavil|fakturoval|castky v|cena celkem|k uhrade|razitko|qr|shrnuti|castka)/;
const NENI_POLOZKA = /^(?:-?[\d\s.,]+\s?)?(kc|czk|eur|zalohove listy|dodaci listy|objednavky|uhrazene zalohy|k zaplaceni|zaplacena|uplatneno|datovy provoz)(?![a-z])/;
const PLATBA_DOPRAVA = /(platb|google pay|apple pay|kartou|prevodem|doprav|dorucen|osobni|zasilk|odber)/;

/** Položky faktury: řádky mezi záhlavím tabulky a součtem, kde je název a aspoň jedna částka. */
function polozkyFaktury(radky) {
  const zahlavi = radky.findIndex((r) => r.b.length >= 2 && !castkyRadku(r).length && /(mnoz|pocet|\bqty\b|\bqt\b|cena|celkem|castka)/.test(r.n)
    && /(oznaceni|nazev|popis|poloz|predmet|\btext\b|description|cena za|j\.?\s?cena|\bmj\b)/.test(r.n));
  if (zahlavi < 0) return [];
  const vysl = [];
  for (let i = zahlavi + 1; i < radky.length && vysl.length < 80; i += 1) {
    const r = radky[i];
    if (KONEC_POLOZEK.test(r.n) || /celkem k uhrade/.test(r.n)) { if (vysl.length) break; continue; }
    const cs = castkyRadku(r);
    if (!cs.length || (cs.length === 1 && r.b.length < 2)) {
      const p = vysl[vysl.length - 1];   // druhý řádek názvu
      if (p && r.b.length === 1 && r.t.length < 90 && !/^(kod|fakturujeme|\.+$)/.test(r.n) && p.radku < 2) { p.nazev = `${p.nazev} ${r.t}`.slice(0, 200); p.radku += 1; }
      continue;
    }
    const prvniCislo = r.b.findIndex((c, k) => k > 0 && (castka(c.s) != null || S_JEDNOTKOU.test(c.s)));
    const konecNazvu = prvniCislo > 0 ? prvniCislo : r.b.length;
    const nazev = r.b.slice(0, konecNazvu).map((c) => c.s).join(' ').replace(/^\d{1,3}\s+(?=\D)/, '').trim();
    if (!/\p{L}{2}/u.test(nazev) || NENI_POLOZKA.test(bezDiakritiky(nazev))) continue;
    const cisla = r.b.slice(konecNazvu).map((c) => {
      const m = c.s.match(S_JEDNOTKOU);
      const s = c.s.match(SAZBA)?.[1];
      return m ? { n: castka(m[1]), j: m[2] } : s != null ? { sazba: Number(s) } : { n: castka(c.s), s: c.s };
    });
    const iJednotky = cisla.findIndex((c) => c.n == null && c.sazba == null && /^[a-zA-Z³]{1,7}\.?$/.test(c.s || ''));
    const jednotka = cisla.find((c) => c.j)?.j || cisla[iJednotky]?.s || null;
    const n = cisla.filter((c) => c.n != null).map((c) => c.n);
    const vProcentech = cisla.filter((c) => c.sazba != null).map((c) => c.sazba);
    const sazba = vProcentech.filter((x) => x === 21 || x === 12).pop() ?? n.slice(2).filter((x) => x === 21 || x === 12).pop() ?? (vProcentech.includes(0) ? 0 : null);
    const penize = cs.map((c) => c.n);
    // základ: částka, ke které v řádku sedí DPH; jinak množství × cena; jinak poslední částka
    let zaklad = null; let dph = null; let celkem = null;
    for (let a = 0; sazba && a < penize.length && zaklad == null; a += 1) {
      for (let b = a + 1; b < penize.length; b += 1) {
        if (Math.abs((penize[a] * sazba) / 100 - penize[b]) < Math.max(0.06, Math.abs(penize[a]) * 0.0006)) { zaklad = penize[a]; dph = penize[b]; celkem = kc(zaklad + dph); break; }
      }
    }
    let mnozstvi = n.length >= 2 ? n[0] : null;
    let cenaJ = n.length >= 2 ? n[1] : null;
    if (iJednotky === 2 && cisla[0].n != null && cisla[1].n != null) [mnozstvi, cenaJ] = [cisla[1].n, cisla[0].n];   // „cena · množství · MJ“
    if (zaklad == null) {
      const soucin = mnozstvi && cenaJ != null ? mnozstvi * cenaJ : null;
      zaklad = soucin != null && penize.some((x) => Math.abs(x - soucin) < Math.max(0.06, Math.abs(x) * 0.002)) ? soucin : penize[penize.length - 1];
    }
    if (cenaJ != null && mnozstvi && Math.abs(mnozstvi * cenaJ - zaklad) > Math.max(1, Math.abs(zaklad) * 0.02)) cenaJ = Math.round((zaklad / mnozstvi) * 10000) / 10000;
    if (!zaklad && PLATBA_DOPRAVA.test(bezDiakritiky(nazev))) continue;
    vysl.push({ nazev: nazev.slice(0, 200), mnozstvi: mnozstvi || null, jednotka, cena_j: mnozstvi ? cenaJ : null, zaklad: kc(zaklad), sazba, dph: kc(dph), celkem, radku: 0 });
  }
  return vysl.map(({ radku, ...p }) => p);
}

// ---------- Za jaký měsíc ----------
const mesicu = (a, b) => (Number(a.slice(0, 4)) - Number(b.slice(0, 4))) * 12 + Number(a.slice(5, 7)) - Number(b.slice(5, 7));
/** První den měsíce, za který faktura je: „za 11/2026“, „1. 11. – 30. 11. 2026“, číslo 202611, „Správa myčky Srpen“, jinak měsíc plnění. */
function obdobiFaktury(texty, { predmet = '', cislo = '', plneni = null, vystaveno = null } = {}) {
  const vse = [...texty, predmet].map(bezDiakritiky);
  const zaklad = plneni || vystaveno;
  const blizko = (o) => !zaklad || Math.abs(mesicu(o, zaklad)) <= 4;
  for (const t of vse) {
    const m = t.match(/(?:\bza\b|obdobi|mesic)[^\d]{0,30}(\d{1,2})\s?\/\s?(20\d{2})/);
    if (m && +m[1] >= 1 && +m[1] <= 12 && blizko(`${m[2]}-${p2(m[1])}-01`)) return `${m[2]}-${p2(m[1])}-01`;
  }
  for (const t of vse) {
    const m = t.match(/(\d{1,2})\.\s?(\d{1,2})\.\s?[–-]\s?(\d{1,2})\.\s?(\d{1,2})\.\s?(20\d{2})/);
    if (m && +m[2] === +m[4]) return `${m[5]}-${p2(m[2])}-01`;
  }
  if (/^20\d{2}(0[1-9]|1[0-2])$/.test(cislo) && blizko(`${cislo.slice(0, 4)}-${cislo.slice(4)}-01`)) return `${cislo.slice(0, 4)}-${cislo.slice(4)}-01`;
  for (const t of [bezDiakritiky(predmet), ...vse.filter((x) => /(sprava|udrzb|za mesic|pronajem|najem|sluzb|odmen|vyplat)/.test(x))]) {
    const i = MESICE.findIndex(([a, b]) => new RegExp(`(^|[^a-z])(${a}|${b})([^a-z]|$)`).test(t));
    if (i >= 0 && zaklad) {
      const rok = Number(t.match(/20\d{2}/)?.[0]) || Number(zaklad.slice(0, 4)) - (i + 1 > Number(zaklad.slice(5, 7)) + 1 ? 1 : 0);
      if (blizko(`${rok}-${p2(i + 1)}-01`)) return `${rok}-${p2(i + 1)}-01`;
    }
  }
  return zaklad ? `${zaklad.slice(0, 7)}-01` : null;
}

// ---------- Celá faktura ----------
export const DRUHY_DOKLADU = { faktura: 'faktura', dobropis: 'opravný doklad', zaloha: 'zálohová faktura', platba: 'doklad o platbě', vydana: 'vydaná faktura', jine: 'není faktura' };
const JINE_DOKLADY = /(priznani k dani|kontrolni hlaseni|dohoda o provedeni prace|dohoda o pracovni cinnosti|mzdovy list|vyplatni (?:paska|listek)|jmhz|jednotne mesicni hlaseni|vypis z uctu|platebni vymer|plna moc|najemni smlouva|dodaci list c)/;

function druhDokladu(radky) {
  const n = radky.map((r) => r.n);
  const vse = n.join('\n');
  const hlava = n.slice(0, 14).join(' ');
  if (!/(faktur|invoice|danovy\s+doklad|doklad\s+c|rechnung|vyuctovani\s+sluzeb|cislo\s+vyuctovani)/.test(vse)) return 'jine';
  const titul = n.findIndex((t) => JINE_DOKLADY.test(t));
  if (titul >= 0 && titul < 14 && !/faktura/.test(n.slice(0, titul + 1).join(' ')) && !n.slice(0, 14).some((t) => /^.{0,24}faktura/.test(t))) return 'jine';
  if (/(opravny danovy doklad|dobropis|credit note)/.test(hlava)) return 'dobropis';
  if (/(doklad o prijate platbe|danovy doklad k prijate platbe)/.test(hlava)) return 'platba';
  if (/(zalohova faktura|zaloha k uhrad|proforma|zalohovy list|neni danovy doklad)/.test(`${hlava} ${n.slice(-12).join(' ')}`)
    && !/(zuctovaci|uhrazen\S* zaloh|na zalohach zaplaceno|zaplaceno zalohov|vyuctovaci doklad)/.test(vse)) return 'zaloha';
  return 'faktura';
}

/**
 * Údaje faktury z řádků (radkyFaktury / radkyZHolehoTextu). vlastniIco = IČO provozovatele (odběratel).
 * Vrátí { druh, cislo, ico, dic, klic, dodavatel, vs, ucet, vystaveno, splatnost, plneni, obdobi, mena, zaklad, dph, celkem,
 * k_uhrade, zaplaceno, preneseni, sazby, polozky, polozkySedi, jistota, chyby, upozorneni, text }.
 */
export function ctiObecnouFakturu(radky, { vlastniIco = '', predmet = '', soubor = '', zeSkenu = false } = {}) {
  const vse = radky.map((r) => r.t).join('\n');
  const vseN = radky.map((r) => r.n).join('\n');
  const f = { druh: druhDokladu(radky), chyby: [], upozorneni: [], text: vse.slice(0, 20000) };
  if (f.druh === 'jine') return { ...f, jistota: 'vysoka', polozky: [], sazby: [] };

  // IČO: platná osmimístná čísla u popisku IČO; dodavatel je to, které není naše
  const ica = [];
  radky.forEach((r, i) => r.b.forEach((c, j) => {
    for (const m of c.s.matchAll(/(?<![\d/-])(\d{8})(?![\d/-])/g)) {
      if (!platneIco(m[1])) continue;
      const pred = `${r.b[j - 1]?.n || ''} ${c.n.slice(0, m.index)}`;
      const popisek = /(?:^|[^a-z])(?:[il|1t,][cy][o0q]?|cin|lgo|igo)(?![a-z])[^\d]{0,24}$/.test(pred) && !/d[il1][cy]/.test(pred);
      ica.push({ ico: m[1], popisek, i, x: popisek && m.index < 2 && j > 0 ? r.b[j - 1].x : c.x, dic: /cz\s?$/.test(pred) });
    }
  }));
  const cizi = ica.filter((x) => x.ico !== vlastniIco);
  f.ico = (cizi.find((x) => x.popisek) || cizi.find((x) => x.dic))?.ico || null;
  const dic = (vse.match(/\bCZ\s?\d{8,10}\b/gi) || []).map((d) => d.replace(/\s/g, '').toUpperCase()).filter((d) => d !== `CZ${vlastniIco}`);
  f.dic = dic.find((d) => f.ico && d.endsWith(f.ico)) || dic[0] || null;
  // Zahraniční dodavatel nemá IČO – pozná se podle VAT ID, jinak podle účtu IBAN
  const vat = f.ico ? null : vse.match(/\b(?:IE\d{7}[A-Z]{1,2}|PL\d{10}|DE\d{9}|SK\d{10}|ATU\d{8}|NL\d{9}B\d{2}|HU\d{8}|IT\d{11}|FR[A-Z\d]{2}\d{9}|ES[A-Z\d]\d{7}[A-Z\d]|EU\d{9})\b/)?.[0];
  const iban = f.ico ? null : vse.replace(/ /g, '').match(/(?<![A-Z])(?!CZ)[A-Z]{2}\d{2}[A-Z\d]{4}\d{8,24}/)?.[0];
  f.klic = f.ico || vat || iban || null;   // čím se dodavatel pozná v adresáři

  // Vydaná faktura: naše IČO stojí ve sloupci dodavatele
  const sloupec = (re) => { for (const r of radky) { const c = r.b.find((x) => re.test(x.n)); if (c) return c.x; } return null; };
  const [xDod, xOdb] = [sloupec(/^dodavatel/), sloupec(/^odberatel/)];
  const moje = ica.find((x) => x.ico === vlastniIco && x.popisek);
  if (moje && cizi.length && xDod != null && xOdb != null && Math.abs(xDod - xOdb) > 60 && Math.abs(moje.x - xDod) < Math.abs(moje.x - xOdb)
    && cizi.filter((c) => c.popisek).every((c) => Math.abs(c.x - xOdb) < Math.abs(c.x - xDod))) f.druh = 'vydana';
  // Překlep v našem IČO (účetní by fakturu vracela): číslo, které se od našeho liší nejvýš o dva znaky
  if (vlastniIco && !ica.some((x) => x.ico === vlastniIco)) {
    const spatne = (vse.match(/(?<![\d/-])\d{7,9}(?![\d/-])/g) || []).find((x) => x !== f.ico && x !== f.vs && podobne(x, vlastniIco));
    if (spatne) f.upozorneni.push(`Na faktuře je špatně naše IČO: ${spatne} místo ${vlastniIco}.`);
  }

  // Jméno dodavatele: řádek pod „Dodavatel“, jinak první řádek (definitivní jméno dá adresář podle IČO)
  const jmeno = (s) => {
    const n = bezDiakritiky(s);
    return /\p{L}{3}/u.test(String(s || '').replace(/^.{0,3}inc\b.*/i, '')) && !/(faktura|doklad|odberatel|dodavatel|symbol|adresa|obsah|cislo|datum|uvadejte|invoice|strona|banka|^.?[il1]?[cy]o?\b|^di[cy]\b)/.test(n) && !/wash\s?technology\s?1/.test(n) && !/\d{3}\s?\d{2}/.test(s) ? s.trim().slice(0, 80) : null;
  };
  const FIRMA = /(s\.\s?r\.\s?o|\ba\.\s?s\.|spol\.|sp\. z|limited|\bltd|gmbh|\binc\b|\bllc)/;
  f.dodavatel = zaPopiskem(radky, /^dodavatel\s*:?/, jmeno, { dolu: 3, stop: /odberatel|symbol/ })
    || radky.flatMap((r) => r.b).filter((c) => FIRMA.test(c.n)).map((c) => jmeno(c.s)).find(Boolean) || radky.slice(0, 5).map((r) => jmeno(r.b[0].s)).find(Boolean) || null;

  f.cislo = cisloDokladu(radky, { predmet, soubor });
  f.vs = zaPopiskem(radky, /(?:variabilni(?:\s+(?:symbol|s\.))?|var\.?\s?s(?:ymbol)?\.?|^vs)\s*:?/, (s) => s.trim().match(/^:?\s*(\d{3,10})\b/)?.[1] || null, { dolu: 3, stop: /(konstantn|specifick|^datum)/ });
  const bezNul = (u) => u.replace(/^0+(?=\d{2,})/, '');
  const ucet = vse.match(/(?<![\d-])((?:\d{2,6}-)?\d{6,10})\s?\/\s?(\d{4})(?!\d)/);
  f.ucet = ucet ? `${bezNul(ucet[1])}/${ucet[2]}` : null;
  for (const r of f.ucet ? [] : radky) {   // číslo účtu a kód banky ve dvou buňkách
    const j = r.b.findIndex((c) => /^cislo uctu/.test(c.n));
    const cisla = j >= 0 ? r.b.slice(j).map((c) => c.s.match(/((?:\d{2,6}-)?\d{4,10})$/)?.[1]).filter(Boolean) : [];
    const kod = cisla.slice(1).find((c) => /^\d{4}$/.test(c));
    if (cisla[0]?.length >= 6 && kod) { f.ucet = `${bezNul(cisla[0])}/${kod}`; break; }
  }
  f.vystaveno = datum(radky, /(datum\s+vystaveni(?:\s+(?:dokladu|danoveho dokladu))?|[vw][yv]?stav[e]?n[il]|place & date of issue|date of issue)\s*:?/);
  f.splatnost = datum(radky, /(datum\s+splatnosti|den\s+splatnosti|splatnosti?|date of payment|date due)\s*:?/);
  f.plneni = datum(radky, /(duzp|datum\s+uzp|uskutecneni(?:\s+zdanitelneho)?\s+plneni|zd(?:an)?(?:itelneho|\.)\s*plneni|datum\s+plneni|date of delivery\/date of service|datum uskute\S+)\s*:?/);
  if (!f.vystaveno) f.vystaveno = f.plneni;

  // Měna a částky
  f.mena = /(amount to pay|amount due|currency|total)[^\n]{0,40}(eur|€)/.test(vseN) || /€\d/.test(vseN) ? 'EUR' : /(amount to pay|do zaplaty)[^\n]{0,30}pln/.test(vseN) ? 'PLN' : 'CZK';
  const ZALOHY = /(uhrazen\S*\s+zaloh|na zalohach|zaplacen\S*\s+zalo|odpocet dph zaplacenych)/;
  const kUhrade = castkaU(radky, /((?:celkem|castka|pojistne|zaloha)\s+k\s+uhr\S*|amount to pay|amount due|obdobi zaplatite|celkem zaplatite)(?:\s+v\s+\S+)?\s*:?/);
  const sDph = castkaU(radky, /(celkem s dph|castka s dph|celkem vcetne dph|celkova castka|faktura celkem|total due|^total\s*:?|^sumar|^celkem\s*:?$|^soucet(?:\s+polozek)?\s*:?$|^soucet polozek)/, ZALOHY);
  f.sazby = rekapitulace(radky);
  const zDph = f.sazby.length ? soucet(f.sazby, 'celkem') : null;
  const blizko = (a, b, tol = 1.01) => a != null && b != null && Math.abs(a - b) <= tol;
  const vsechny = radky.flatMap((r) => castkyRadku(r).map((c) => c.n));
  const stoji = (n) => n != null && vsechny.some((x) => Math.abs(x - n) < 0.02);
  // Část bez DPH vedle služeb s DPH (splátka telefonu): celkem = základ + DPH + zbytek, který na faktuře stojí
  const nejvic = kUhrade || sDph;
  const bezDane = zDph != null && nejvic > zDph + 1.01 && stoji(kc(nejvic - zDph)) && stoji(zDph) ? kc(nejvic - zDph) : 0;
  let celkem = null;
  f.jistota = 'stredni';
  if (bezDane) { celkem = nejvic; f.jistota = 'vysoka'; }
  else if (zDph != null && kUhrade && blizko(zDph, kUhrade)) { celkem = kUhrade; f.jistota = 'vysoka'; }
  else if (zDph != null && blizko(zDph, sDph)) { celkem = sDph; f.jistota = 'vysoka'; }
  else if (kUhrade && blizko(kUhrade, sDph)) { celkem = kUhrade; f.jistota = 'vysoka'; }
  else if (!kUhrade && stoji(zDph)) { celkem = zDph; f.jistota = 'vysoka'; }
  else if (zDph != null && !kUhrade) celkem = zDph;
  else if (kUhrade) { celkem = kUhrade; if (zDph != null) f.jistota = 'nizka'; }
  else if (sDph != null) celkem = sDph;
  f.celkem = kc(celkem);
  f.k_uhrade = kc(kUhrade);
  const sazbySedi = zDph != null && blizko(zDph + bezDane, celkem);
  if (sazbySedi && bezDane) f.sazby.push({ sazba: 0, zaklad: bezDane, dph: 0, celkem: bezDane });
  f.dph = sazbySedi ? soucet(f.sazby, 'dph') : /(neplatce|neni platc|neobsahuje dph|reverse charge|dan odvede zakaznik)/.test(vseN) || f.mena !== 'CZK' ? 0 : null;
  f.zaklad = sazbySedi ? soucet(f.sazby, 'zaklad') : f.dph != null && f.celkem != null ? kc(f.celkem - f.dph) : null;
  if (!sazbySedi) f.sazby = [];
  f.preneseni = /(dan odvede zakaznik|prenesen\S* danov|reverse charge)/.test(vseN);
  f.zaplaceno = kUhrade === 0 || (/(uhrazeno|h ?r ?a ?z ?e ?n ?o|zaplaceno|neplat[ti]t?e?\b|neplatit|plat\.?\s?kart|forma uhrady\s*:?\s*kartou)/.test(vseN) && !/(nezaplaceno|neuhrazeno)/.test(vseN) && !/na zalohach zaplaceno\s+0,00/.test(vseN));

  f.polozky = polozkyFaktury(radky);
  const zakladPolozek = soucet(f.polozky, 'zaklad');
  const celkemPolozek = kc(f.polozky.reduce((a, p) => a + (p.celkem ?? p.zaklad ?? 0), 0));
  f.polozkySedi = f.polozky.length > 0 && [[zakladPolozek, f.zaklad], [zakladPolozek, f.celkem], [celkemPolozek, f.celkem]].some(([a, b]) => blizko(a, b, 1.5));
  if (f.polozkySedi && f.jistota === 'stredni') f.jistota = 'vysoka';
  if (f.dph == null && f.polozkySedi && blizko(zakladPolozek, f.celkem, 1.5) && f.polozky.every((p) => !p.sazba)) { f.dph = 0; f.zaklad = f.celkem; }   // neplátce

  f.obdobi = obdobiFaktury(radky.map((r) => r.t), { predmet, cislo: f.cislo || '', plneni: f.plneni, vystaveno: f.vystaveno });

  if (!f.cislo && f.vs) f.cislo = f.vs;
  if (!f.cislo) f.chyby.push('chybí číslo faktury');
  if (f.celkem == null) { f.chyby.push('chybí částka'); f.jistota = 'nizka'; } else if (f.jistota === 'nizka') f.chyby.push('částky na faktuře spolu nesedí');
  if (!f.vystaveno) f.chyby.push('chybí datum vystavení');
  if (!f.klic) f.chyby.push('chybí IČO dodavatele');
  if (zeSkenu && f.jistota === 'vysoka') f.jistota = 'stredni';
  return f;
}

// ---------- ISDOC (strojová faktura v XML) ----------
const znacka = (xml, t) => String(xml || '').match(new RegExp(`<(?:\\w+:)?${t}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${t}>`))?.[1] ?? null;
const bezEntit = (s) => (s == null ? null : uklid(s.replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')));
export const jeIsdoc = (xml) => /<(?:\w+:)?Invoice[\s>]/.test(xml || '') && /isdoc/i.test(String(xml || '').slice(0, 800));

export function ctiIsdoc(xml, { vlastniIco = '', predmet = '' } = {}) {
  const t = (blok, z) => bezEntit(znacka(blok, z)) || null;
  const n = (blok, z) => { const v = t(blok, z); return v == null ? null : Number(v); };
  const bloky = (z) => [...xml.matchAll(new RegExp(`<(?:\\w+:)?${z}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${z}>`, 'g'))].map((m) => m[1]);
  const [dod, odb] = [znacka(xml, 'AccountingSupplierParty'), znacka(xml, 'AccountingCustomerParty')];
  const ico = (b) => (t(znacka(b, 'PartyIdentification'), 'ID') || '').replace(/\D/g, '');
  const typ = Number(t(xml, 'DocumentType') || 1);
  const souhrn = znacka(xml, 'LegalMonetaryTotal');
  const platba = znacka(xml, 'PaymentMeans');
  const polozky = bloky('InvoiceLine').map((b) => ({
    nazev: (t(znacka(b, 'Item'), 'Description') || t(b, 'Note') || '').slice(0, 200), mnozstvi: n(b, 'InvoicedQuantity'),
    jednotka: b.match(/unitCode="([^"]+)"/)?.[1] || null, cena_j: n(b, 'UnitPrice'), zaklad: kc(n(b, 'LineExtensionAmount')),
    sazba: n(znacka(b, 'ClassifiedTaxCategory'), 'Percent'), dph: kc(n(b, 'LineExtensionTaxAmount')), celkem: kc(n(b, 'LineExtensionAmountTaxInclusive')),
  })).filter((p) => p.nazev && p.zaklad);
  const sazby = bloky('TaxSubTotal').map((b) => ({ sazba: n(znacka(b, 'TaxCategory'), 'Percent'), zaklad: kc(n(b, 'TaxableAmount')), dph: kc(n(b, 'TaxAmount')), celkem: kc(n(b, 'TaxInclusiveAmount')) })).filter((s) => s.zaklad);
  const [zaklad, celkem, uhrada] = ['TaxExclusiveAmount', 'TaxInclusiveAmount', 'PayableAmount'].map((z) => kc(n(souhrn, z)));
  const f = {
    druh: [2, 6].includes(typ) ? 'dobropis' : typ === 4 ? 'zaloha' : typ === 5 ? 'platba' : vlastniIco && ico(dod) === vlastniIco ? 'vydana' : 'faktura',
    cislo: t(xml, 'ID'), ico: ico(dod) ? ico(dod).padStart(8, '0') : null, klic: ico(dod) ? ico(dod).padStart(8, '0') : t(dod, 'CompanyID'), dic: t(dod, 'CompanyID'), dodavatel: t(dod, 'Name'),
    vs: t(platba, 'VariableSymbol'), ucet: t(platba, 'ID') && t(platba, 'BankCode') ? `${t(platba, 'ID')}/${t(platba, 'BankCode')}` : null,
    vystaveno: t(xml, 'IssueDate'), plneni: t(xml, 'TaxPointDate'), splatnost: t(platba, 'PaymentDueDate'), mena: t(xml, 'ForeignCurrencyCode') || t(xml, 'LocalCurrencyCode') || 'CZK',
    zaklad, dph: zaklad != null && celkem != null ? kc(celkem - zaklad) : null, celkem, k_uhrade: uhrada, zaplaceno: uhrada === 0, preneseni: /LocalReverseCharge>/i.test(xml),
    sazby, polozky, polozkySedi: true, jistota: 'vysoka', chyby: [], upozorneni: [], text: polozky.map((p) => p.nazev).join('\n'),
  };
  f.obdobi = obdobiFaktury(polozky.map((p) => p.nazev), { predmet, cislo: f.cislo || '', plneni: f.plneni, vystaveno: f.vystaveno });
  if (!f.cislo) f.chyby.push('chybí číslo faktury');
  if (f.celkem == null) { f.chyby.push('chybí částka'); f.jistota = 'nizka'; }
  if (vlastniIco && ico(odb) && ico(odb) !== vlastniIco && f.druh !== 'vydana') f.upozorneni.push(`Na faktuře je jiné IČO odběratele: ${ico(odb)}.`);
  return f;
}
