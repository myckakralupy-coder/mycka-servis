// Náklady a archiv faktur (Michal 15. 12. 2026): párování plateb z účtu s fakturami, náklady po měsících a kategoriích
// a podezřelosti (zaplaceno dvakrát, po splatnosti, skok ceny, chybějící faktura…). Lidi počítá js/lide.js. Čisté výpočty bez obrazovky – stejný
// kód používá appka (Více → Náklady), denní funkce trh i testy.
import { pridejDny, rozdilDni, median, nazevMesice, formatKc, formatDatum, cteniCisla, prehledEnergii, trzbaPodlePocitadel } from './logika.js';
import { seradNalezy, dalsiMesic, srovnaniSpotreby, meridlaProtiModelu, srovnaniTrhu, nalezyEnergii, trhMesice, promennaNebo } from './spotreba.js';
import { lidePoMesicich, polozkyLidi, nalezyLidi, dodavateleSLidmi } from './lide.js';

export const KATEGORIE = [
  { id: 'energie', nazev: 'Energie', ikona: '⚡' },
  { id: 'lide', nazev: 'Lidé a správa', ikona: '👷' },
  { id: 'najem', nazev: 'Nájem', ikona: '🏠' },
  { id: 'odpady', nazev: 'Odpady a kaly', ikona: '🗑️' },
  { id: 'chemie', nazev: 'Chemie', ikona: '🧴' },
  { id: 'servis', nazev: 'Servis a díly', ikona: '🔧' },
  { id: 'voda', nazev: 'Úprava vody (sůl, filtry)', ikona: '💧' },
  { id: 'sluzby', nazev: 'Internet, ostraha, programy', ikona: '📡' },
  { id: 'platby', nazev: 'Terminály a poplatky banky', ikona: '💳' },
  { id: 'pojisteni', nazev: 'Pojištění', ikona: '🛡️' },
  { id: 'vybaveni', nazev: 'Vybavení a nákupy', ikona: '🛒' },
  { id: 'reklama', nazev: 'Reklama', ikona: '📣' },
  { id: 'nezarazeno', nazev: 'Nezařazeno', ikona: '❓' },
  { id: 'neni_naklad', nazev: 'Není náklad (DPH, převody)', ikona: '🚫' },
];
export const kategorie = (id) => KATEGORIE.find((k) => k.id === id) || KATEGORIE.find((k) => k.id === 'nezarazeno');
const HOTOVOST = { obsluha: 'lide', rezie: 'vybaveni', pokladnicky: 'vybaveni', mimoradne: 'vybaveni', vratky: 'platby' };   // druhy hotových nákladů z výčetek

const cislice = (s) => String(s ?? '').replace(/\D/g, '').replace(/^0+/, '');
const blizko = (a, b, tol = 1.01) => a != null && b != null && Math.abs(Number(a) - Number(b)) <= tol;
export const mapaDodavatelu = (dodavatele) => new Map((dodavatele || []).map((d) => [d.klic, d]));
export const jmenoDodavatele = (f, mapa) => mapa?.get(f.dodavatel)?.nazev || f.dodavatel_nazev || 'Neznámý dodavatel';
export const kategorieFaktury = (f, mapa) => f.kategorie || mapa?.get(f.dodavatel)?.kategorie || 'nezarazeno';
/** Klíč proti dvojímu zápisu: dodavatel a číslo faktury bez mezer. */
export const klicDokladu = (dodavatel, cislo) => `${dodavatel || '?'}|${String(cislo || '').toUpperCase().replace(/\s+/g, '')}`;
const castkaPlatby = (f) => Number(f.k_uhrade) ? Number(f.k_uhrade) * Number(f.kurz || 1) : Number(f.celkem_kc);

/**
 * Počítá se faktura do nákladů? Vydané a vyřazené ne; záloha nebo doklad o platbě jen dokud nepřijde konečná faktura na
 * stejnou částku (jinak by byl náklad dvakrát).
 */
export function pocitaSe(f, faktury) {
  if (['vydana', 'jine'].includes(f.druh) || f.stav === 'vyrazeno' || f.celkem_kc == null) return false;
  if (!['zaloha', 'platba'].includes(f.druh)) return true;
  return !(faktury || []).some((x) => x.id !== f.id && x.dodavatel === f.dodavatel && x.stav !== 'vyrazeno' && blizko(x.celkem_kc, f.celkem_kc, 2)
    && x.vystaveno && f.vystaveno && (x.druh === 'faktura' || (x.druh === 'platba' && f.druh === 'zaloha')) && rozdilDni(f.vystaveno, x.vystaveno) >= -10 && rozdilDni(f.vystaveno, x.vystaveno) <= 150);
}

// ---------- Platby z účtu ----------
/**
 * Spáruje odchozí platby z účtu s fakturami: ruční zařazení → variabilní symbol nebo číslo faktury → stejná částka
 * na účet dodavatele → platba kartou se stejnou částkou. Vrátí { platby: Map fakturaId → [pohyby], bezFaktury: [pohyby] }.
 */
export function parujPlatby({ faktury = [], pohyby = [], zarazeni = [], dodavatele = [] } = {}) {
  const platby = new Map(faktury.map((f) => [f.id, []]));
  const rucni = new Map(zarazeni.map((z) => [String(z.pohyb_id), z]));
  const mapa = mapaDodavatelu(dodavatele);
  const bezFaktury = [];
  const kandidati = faktury.filter((f) => f.druh !== 'vydana' && f.druh !== 'jine' && f.stav !== 'vyrazeno' && f.celkem_kc != null && Number(f.celkem_kc) > 0);
  const casove = (f, p) => { const od = f.vystaveno || f.splatnost; if (!od) return true; const d = rozdilDni(od, p.datum); return d >= -45 && d <= 150; };
  const sedi = (f, kc) => blizko(castkaPlatby(f), kc) || blizko(f.celkem_kc, kc) || (f.mena !== 'CZK' && Math.abs(Number(f.celkem_kc) / kc - 1) < 0.04);
  for (const p of [...pohyby].filter((x) => Number(x.castka) < 0).sort((a, b) => (a.datum < b.datum ? -1 : 1))) {
    const kc = -Number(p.castka);
    const z = rucni.get(String(p.id));
    let f = z?.faktura_id ? faktury.find((x) => x.id === z.faktura_id) : null;
    if (!f && !z?.kategorie) {
      const vs = cislice(p.vs);
      const podleVs = vs.length >= 4 && !/kartou/i.test(p.typ || '') ? kandidati.filter((x) => [cislice(x.vs), cislice(x.cislo)].includes(vs) && casove(x, p)) : [];
      const volne = (seznam) => seznam.find((x) => !platby.get(x.id).length) || seznam[0];
      const naUcet = (x) => p.protiucet && (x.ucet === p.protiucet || (mapa.get(x.dodavatel)?.ucty || []).includes(p.protiucet));
      const text = textPlatby(p);
      const vTextu = (x) => (mapa.get(x.dodavatel)?.hledat || []).some((h) => h && text.includes(h.toLowerCase()));
      f = volne(podleVs.filter((x) => sedi(x, kc))) || volne(podleVs.filter((x) => naUcet(x) || kc > 1000))
        || kandidati.find((x) => !platby.get(x.id).length && sedi(x, kc) && casove(x, p) && (naUcet(x) || vTextu(x) || (/kartou/i.test(p.typ || '') && x.zaplaceno))) || null;
    }
    if (f) platby.get(f.id).push(p); else bezFaktury.push({ ...p, zarazeni: z || null });
  }
  return { platby, bezFaktury };
}

const textPlatby = (p) => [p.nazev_protiuctu, p.zprava, p.identifikace, p.komentar, p.typ].filter(Boolean).join(' ').toLowerCase();

/** Co je to za platbu bez faktury: ruční zařazení, jinak dodavatel podle účtu nebo textu. { nazev, kategorie, dodavatel } */
export function zaradPlatbu(p, dodavatele = []) {
  const text = textPlatby(p);
  const d = dodavatele.find((x) => p.protiucet && (x.ucty || []).includes(p.protiucet)) || dodavatele.find((x) => (x.hledat || []).some((h) => h && text.includes(h.toLowerCase())));
  const obchod = text.match(/nákup:\s*([^,]+)/)?.[1];
  const nazev = p.zarazeni?.nazev || d?.nazev || p.nazev_protiuctu || (obchod ? obchod.trim().replace(/^gopay\s*\*/, '').toUpperCase() : null) || p.zprava || p.typ || 'Platba';
  return { nazev: String(nazev).slice(0, 80), kategorie: p.zarazeni?.kategorie || d?.kategorie || 'nezarazeno', dodavatel: d?.klic || null };
}

/**
 * Stav zaplacení faktury. ucet = { historie_od, stazeno_do } (co je z účtu stažené). Vrátí { stav, text, dni?, platby }:
 * zaplaceno | dvakrat | jinak (jiná částka) | po_splatnosti | ceka | nevim (účet tak daleko stažený není) | neplati_se.
 */
export function stavPlatby(f, platby = [], { ucet = null, dnes, zaplacenaZaloha = false } = {}) {
  if (['vydana', 'jine', 'dobropis'].includes(f.druh)) return { stav: 'neplati_se', text: '', platby };
  const ma = castkaPlatby(f);
  const dal = platby.reduce((a, p) => a - Number(p.castka), 0);
  const kdy = platby.length ? formatDatum(platby[platby.length - 1].datum, true) : null;
  if (platby.length) {
    const presne = platby.filter((p) => blizko(-Number(p.castka), ma, Math.max(1.01, f.mena === 'CZK' ? 0 : ma * 0.04))).length;
    if (presne >= 2 || dal > ma * 1.5 + 1) return { stav: 'dvakrat', text: `zaplaceno ${platby.length}×: ${platby.map((p) => formatDatum(p.datum)).join(' a ')}`, platby, navicKc: dal - ma };
    if (Math.abs(dal - ma) > Math.max(1.01, f.mena === 'CZK' ? ma * 0.001 : ma * 0.05)) return { stav: 'jinak', text: `zaplaceno ${formatKc(dal)} místo ${formatKc(ma)}`, platby, navicKc: dal - ma };
    return { stav: 'zaplaceno', text: `zaplaceno ${kdy}`, platby };
  }
  if (Number(f.k_uhrade) === 0 && f.k_uhrade != null) return { stav: 'zaplaceno', text: 'zaplaceno předem', platby };
  if (f.zaplaceno || zaplacenaZaloha) return { stav: 'zaplaceno', text: zaplacenaZaloha ? 'zaplaceno zálohou' : 'zaplaceno podle faktury', platby };
  const splatnost = f.splatnost || f.vystaveno;
  if (!ucet?.historie_od || !splatnost || splatnost < pridejDny(ucet.historie_od, 14)) return { stav: 'nevim', text: 'platbu nevidím, účet je stažený až později', platby };
  const dni = rozdilDni(dnes, splatnost);
  if (dni < 0) return { stav: 'po_splatnosti', text: `${-dni} ${-dni === 1 ? 'den' : -dni < 5 ? 'dny' : 'dní'} po splatnosti`, dni, platby };
  return { stav: 'ceka', text: dni === 0 ? 'splatná dnes' : `splatná za ${dni} ${dni === 1 ? 'den' : dni < 5 ? 'dny' : 'dní'}`, dni, platby };
}

/** Faktury s dodavatelem, kategorií a stavem zaplacení (na archiv, přehled i hlídání). */
export function rozborFaktur({ faktury = [], pohyby = [], zarazeni = [], dodavatele = [], ucet = null, dnes } = {}) {
  const mapa = mapaDodavatelu(dodavatele);
  const { platby, bezFaktury } = parujPlatby({ faktury, pohyby, zarazeni, dodavatele });
  const radky = faktury.map((f) => {
    const zaloha = faktury.find((z) => ['zaloha', 'platba'].includes(z.druh) && z.id !== f.id && z.dodavatel === f.dodavatel && f.druh === 'faktura' && blizko(z.celkem_kc, f.celkem_kc, 2)
      && z.vystaveno && f.vystaveno && rozdilDni(z.vystaveno, f.vystaveno) >= -10 && rozdilDni(z.vystaveno, f.vystaveno) <= 150 && platby.get(z.id).length);
    return { ...f, jmeno: jmenoDodavatele(f, mapa), kat: kategorieFaktury(f, mapa), naklad: pocitaSe(f, faktury), platba: stavPlatby(f, platby.get(f.id), { ucet, dnes, zaplacenaZaloha: Boolean(zaloha) }) };
  });
  return { faktury: radky, bezFaktury: bezFaktury.map((p) => ({ ...p, ...zaradPlatbu(p, dodavatele) })), dodavatele: mapa };
}

// ---------- Náklady po měsících ----------
/**
 * Náklady po měsících a kategoriích bez DPH (firma je plátce): faktury podle období, platby z účtu bez faktury podle dne,
 * hotové náklady z výčetek a lidé (js/lide.js – podle měsíce práce, jejich faktury a platby se už jinde nepočítají).
 * Vrátí [{ mesic: 'YYYY-MM-01', celkem, kat: { energie: Kč… }, polozky }] od nejstaršího.
 */
export function nakladyPoMesicich({ faktury = [], bezFaktury = [], hotovost = [], lide = null } = {}) {
  const mesice = new Map();
  const pridej = (mesic, kat, kc, polozka) => {
    if (!mesic || !kc || kat === 'neni_naklad') return;
    if (!mesice.has(mesic)) mesice.set(mesic, { mesic, celkem: 0, kat: {}, polozky: [] });
    const m = mesice.get(mesic);
    m.celkem += kc;
    m.kat[kat] = (m.kat[kat] || 0) + kc;
    m.polozky.push({ ...polozka, kat, kc });
  };
  for (const { mesic, kc, ...p } of polozkyLidi(lide)) pridej(mesic, 'lide', kc, p);
  for (const f of faktury.filter((x) => x.naklad && !lide?.mimo.faktury.has(x.id))) {
    const n = Math.max(1, Number(f.mesicu) || 1);
    let m = f.obdobi || (f.vystaveno ? `${f.vystaveno.slice(0, 7)}-01` : null);
    for (let i = 0; i < n && m; i += 1) { pridej(m, f.kat, Number(f.zaklad_kc) / n, { zdroj: 'faktura', id: f.id, nazev: f.jmeno, datum: f.vystaveno, rozpocitano: n > 1 ? n : null }); m = dalsiMesic(m); }
  }
  for (const p of bezFaktury) if (!lide?.mimo.platby.has(p.id)) pridej(`${p.datum.slice(0, 7)}-01`, p.kategorie, -Number(p.castka), { zdroj: 'ucet', id: p.id, nazev: p.nazev, datum: p.datum });
  for (const n of hotovost) {
    if (lide?.mimo.hotovost.has(n.id)) continue;
    const c = cteniCisla(n.castka);
    if (!c.chyba) pridej(`${n.rok}-${String(n.mesic).padStart(2, '0')}-01`, HOTOVOST[n.druh] || 'vybaveni', c.hodnota, { zdroj: 'hotovost', id: n.id, nazev: [n.komu, n.popis].filter(Boolean).join(' – ') || 'Hotovost', datum: n.datum });
  }
  return [...mesice.values()].sort((a, b) => (a.mesic < b.mesic ? -1 : 1));
}

// ---------- Podezřelosti ve fakturách ----------
const cs = (x, des = 0) => new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: des }).format(x);
const stejnyNazev = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 40);

/**
 * Co je na fakturách a platbách divné: [{ klic, uroven, ikona, nazev, text, obdobi, kc, fakturaId? }], stejný tvar jako
 * nalezyEnergii. rozbor = rozborFaktur(…), limit = o kolik % vyšší faktura, než u dodavatele bývá. lide = lidePoMesicich:
 * jejich faktury hlídá nalezyLidi podle hodin, tady se u nich nehlásí „vyšší než obvykle“ ani „nepřišla“.
 */
export function nalezyFaktur(rozbor, { dnes, limit = 50, dni = 120, lide = null } = {}) {
  const v = [];
  // kdy = den, podle kterého se pozná, jestli je nález čerstvý (nezaplacená faktura je aktuální pořád, i když je za září)
  const pridej = (klic, uroven, ikona, nazev, text, obdobi, dalsi = {}) => v.push({ klic, skupina: 'faktury', uroven, ikona, nazev, text, obdobi: obdobi || `${dnes.slice(0, 7)}-01`, kc: null, ...dalsi });
  const placeno = (f) => f.platba.platby.map((p) => p.datum).sort().pop() || null;
  const od = pridejDny(dnes, -dni);
  const { faktury, bezFaktury, dodavatele } = rozbor;
  for (const f of faktury) {
    const popis = `${f.jmeno}, faktura ${f.cislo || 'bez čísla'}`;
    const cerstva = (f.vystaveno || f.prijato?.slice(0, 10) || '') >= od;
    if (f.stav === 'kontrola') pridej(`kontrola:${f.id}`, 'oranzova', '🧐', `Zkontroluj fakturu: ${f.jmeno}`, `${[...(f.chyby || [])].join(', ') || 'Nešla přečíst celá'}. Doplň, co chybí, a potvrď ji.`, f.obdobi, { kdy: dnes, fakturaId: f.id });
    if (f.stav === 'vyrazeno') continue;
    if (f.platba.stav === 'po_splatnosti') {
      pridej(`splatnost:${f.id}`, f.platba.dni < -3 ? 'cervena' : 'oranzova', '⏰', `${popis}: ${f.platba.text}`, `${formatKc(castkaPlatby(f))}, splatná ${formatDatum(f.splatnost || f.vystaveno, true)}. Platba na účtu není – jestli je zaplacená jinak, označ to u faktury.`, f.obdobi, { kdy: dnes, kc: castkaPlatby(f), fakturaId: f.id });
    }
    if (f.platba.stav === 'dvakrat' && f.platba.platby.some((p) => p.datum >= od)) pridej(`dvakrat:${f.id}`, 'cervena', '💸', `${popis}: zaplaceno dvakrát`, `${f.platba.text}. Navíc odešlo ${formatKc(f.platba.navicKc)} – požádej o vrácení.`, f.obdobi, { kdy: placeno(f), kc: f.platba.navicKc, fakturaId: f.id });
    const jinam = f.platba.platby.find((p) => p.datum >= od && p.protiucet && f.ucet && p.protiucet !== f.ucet && !(dodavatele.get(f.dodavatel)?.ucty || []).includes(p.protiucet));
    if (jinam) pridej(`jinam:${f.id}`, 'oranzova', '🏦', `${popis}: peníze šly na jiný účet`, `${formatDatum(jinam.datum, true)} odešlo ${formatKc(-Number(jinam.castka))} na ${jinam.protiucet}, na faktuře je ${f.ucet}.`, f.obdobi, { kdy: jinam.datum, fakturaId: f.id });
    if (f.platba.stav === 'jinak' && f.platba.platby.some((p) => p.datum >= od)) pridej(`castka:${f.id}`, 'oranzova', '💸', `${popis}: jiná částka`, `${f.platba.text}.`, f.obdobi, { kdy: placeno(f), kc: f.platba.navicKc, fakturaId: f.id });
    if (cerstva && f.upozorneni?.length && !['vydana', 'jine'].includes(f.druh)) pridej(`udaj:${f.id}`, 'info', 'ℹ️', popis, f.upozorneni.join(' '), f.obdobi, { kdy: f.vystaveno, fakturaId: f.id });
    if (!cerstva || f.druh !== 'faktura') continue;

    const starsi = faktury.filter((x) => x.id !== f.id && x.dodavatel && x.dodavatel === f.dodavatel && x.druh === 'faktura' && x.kat === f.kat && x.naklad && (x.vystaveno || '') < (f.vystaveno || ''));
    const dvoj = starsi.find((x) => x.cislo !== f.cislo && blizko(x.celkem_kc, f.celkem_kc, 0.01) && x.obdobi === f.obdobi && rozdilDni(x.vystaveno, f.vystaveno) <= 20 && Number(f.celkem_kc) > 300);
    if (dvoj) pridej(`stejna:${f.id}`, 'oranzova', '👯', `${f.jmeno}: dvě stejné faktury za ${nazevMesice(f.obdobi)}`, `Čísla ${dvoj.cislo} a ${f.cislo}, obě ${formatKc(f.celkem_kc)}. Není to jedna věc dvakrát?`, f.obdobi, { kc: Number(f.zaklad_kc), kdy: f.vystaveno, fakturaId: f.id });
    // Jiný účet než na dřívějších fakturách = nejčastější podvod s fakturami
    const ucty = [...new Set(starsi.map((x) => x.ucet).filter(Boolean))];
    if (f.ucet && ucty.length && !ucty.includes(f.ucet)) pridej(`ucet:${f.id}`, 'cervena', '🏦', `${f.jmeno}: jiný účet než dřív`, f.platba.platby.length || f.zaplaceno
      ? `Faktura ${f.cislo} se platila na ${f.ucet}, dřív to bylo ${ucty[ucty.length - 1]}. Ověř u dodavatele po telefonu, že účet opravdu změnil a peníze dostal.`
      : `Faktura ${f.cislo} chce platbu na ${f.ucet}, dřív to bylo ${ucty[ucty.length - 1]}. Než zaplatíš, ověř to u dodavatele po telefonu.`, f.obdobi, { kc: castkaPlatby(f), kdy: f.vystaveno, fakturaId: f.id });
    const obvykle = starsi.length >= 3 ? median(starsi.slice(-12).map((x) => Number(x.zaklad_kc))) : null;
    if (f.kat !== 'energie' && !lide?.mimo.faktury.has(f.id) && obvykle && Number(f.zaklad_kc) > obvykle * (1 + limit / 100) && Number(f.zaklad_kc) - obvykle > 1000) {
      pridej(`vyssi:${f.id}`, 'oranzova', '📈', `${f.jmeno}: faktura o ${cs((Number(f.zaklad_kc) / obvykle - 1) * 100)} % vyšší než obvykle`, `${formatKc(f.zaklad_kc)} bez DPH, obvykle kolem ${formatKc(obvykle)}.`, f.obdobi, { kc: Number(f.zaklad_kc) - obvykle, kdy: f.vystaveno, fakturaId: f.id });
    }
    // Stejná položka dražší než minule (cena za kus)
    for (const p of f.polozky || []) {
      if (!p.cena_j || !p.mnozstvi || f.kat === 'energie') continue;
      const minule = starsi.filter((x) => x.mena === f.mena).sort((a, b) => (a.vystaveno < b.vystaveno ? 1 : -1))
        .map((x) => ({ x, q: (x.polozky || []).find((q) => q.cena_j && stejnyNazev(q.nazev) === stejnyNazev(p.nazev)) })).find((y) => y.q);
      const zmena = minule ? Number(p.cena_j) / Number(minule.q.cena_j) - 1 : 0;
      const kc = minule ? (Number(p.cena_j) - Number(minule.q.cena_j)) * Number(p.mnozstvi) * Number(f.kurz || 1) : 0;
      if (zmena > 0.05 && kc > 50) pridej(`cena:${f.id}:${stejnyNazev(p.nazev).slice(0, 24)}`, zmena > 0.15 ? 'oranzova' : 'info', '🏷️', `${f.jmeno}: ${p.nazev.slice(0, 50)} zdražilo o ${cs(zmena * 100)} %`, `Z ${cs(minule.q.cena_j, 2)} na ${cs(p.cena_j, 2)} ${f.mena === 'CZK' ? 'Kč' : f.mena} za ${p.jednotka || 'kus'} (naposledy ${formatDatum(minule.x.vystaveno, true)}).`, f.obdobi, { kc, kdy: f.vystaveno, fakturaId: f.id });
    }
    if (!starsi.length && !faktury.some((x) => x.id !== f.id && x.dodavatel === f.dodavatel) && rozdilDni(f.vystaveno, dnes) <= 45) pridej(`novy:${f.dodavatel}`, 'info', '🆕', `Nový dodavatel: ${f.jmeno}`, `První faktura ${f.cislo || ''} na ${formatKc(f.celkem_kc)}${f.kat === 'nezarazeno' ? '. Zařaď ho do kategorie.' : '.'}`, f.obdobi, { fakturaId: f.id });
  }
  // Pravidelná faktura nepřišla: dodavatel posílá každý měsíc a za minulý měsíc nic není ani 20 dní po jeho konci
  const minuly = `${pridejDny(`${dnes.slice(0, 7)}-01`, -1).slice(0, 7)}-01`;
  if (Number(dnes.slice(8, 10)) >= 20) {
    for (const d of dodavatele.values()) {
      if (!d.pravidelne) continue;
      const jeho = faktury.filter((f) => f.dodavatel === d.klic && f.druh === 'faktura');
      if (jeho.some((f) => lide?.mimo.faktury.has(f.id))) continue;
      if (jeho.length >= 2 && !jeho.some((f) => f.obdobi >= minuly)) pridej(`chybi:${d.klic}:${minuly.slice(0, 7)}`, 'info', '📭', `${d.nazev}: za ${nazevMesice(minuly)} faktura nepřišla`, 'Obvykle chodí každý měsíc.', minuly);
    }
  }
  const neznamych = bezFaktury.filter((p) => p.kategorie === 'nezarazeno' && p.datum >= od);
  if (neznamych.length) {
    const kc = neznamych.reduce((a, p) => a - Number(p.castka), 0);
    pridej(`platby:${neznamych[neznamych.length - 1].id}`, 'info', '❓', `${neznamych.length} ${neznamych.length === 1 ? 'platba' : neznamych.length < 5 ? 'platby' : 'plateb'} z účtu bez faktury za ${formatKc(kc)}`, 'Zařaď je, ať náklady sedí (Náklady → Faktury → Platby bez faktury).', null, { kc });
  }
  return seradNalezy(v);
}

/** Týká se nález posledních dvou až tří měsíců? Starší jsou v appce schované pod „Starší“ a do telefonu nechodí. */
export const cerstvyNalez = (n, dnes) => rozdilDni(n.kdy || n.obdobi, dnes) <= 75;

/** Regulované ceny a ceníky se mění k 1. lednu. Když po 20. lednu letošní chybí, srovnání by běželo s loňskými – řekne si o ně. */
export function nalezyCeniku(ceny, dnes) {
  const rok = dnes.slice(0, 4);
  const stare = new Map();
  if (dnes < `${rok}-01-20`) return [];
  for (const c of ceny || []) if (c.klic !== 'el_dan' && c.plati_od <= dnes) stare.set(c.klic, { ...c, letos: Boolean(stare.get(c.klic)?.letos) || c.plati_od >= `${rok}-01-01` });
  const chybi = [...stare.values()].filter((c) => !c.letos).map((c) => c.nazev);
  if (!chybi.length) return [];
  return [{ klic: `cenik:${rok}`, skupina: 'energie', uroven: 'oranzova', ikona: '📋', nazev: `Ceník trhu je ještě loňský (${chybi.length} ${chybi.length === 1 ? 'cena' : chybi.length < 5 ? 'ceny' : 'cen'})`,
    text: `Doplň ceny pro rok ${rok}: ${chybi.join(', ')}. Náklady → Trh → Ceník, ťukni na cenu a dej „Nová cena od…“. Do té doby se srovnává se starými.`, obdobi: `${dnes.slice(0, 7)}-01`, kc: null }];
}

// ---------- Všechno dohromady ----------
/**
 * Celé vyhodnocení z tabulek databáze (appka i denní funkce trh): mesice (prehledEnergii), spotreba (faktury × model),
 * trh (faktury × trh), rozbor (faktury a platby), naklady po měsících, nalezy a odhad běžícího měsíce.
 */
export function vyhodnotNaklady({ vyuctovani = [], odecty = [], vodomer = [], bouda = [], vycetky = [], historie = {}, trhDny = [], ceny = [], radky = [], zaznamy = [],
  faktury = [], dodavatele: adresar = [], pohyby = [], zarazeni = [], ucet = null, hotovost = [], lide: kdo = null, nav = null, dnes }) {
  const trzby = {};
  const vstupy = {};
  for (const rok of new Set(vycetky.map((v) => Number(v.rok)))) {
    const jeho = vycetky.filter((v) => Number(v.rok) === rok);
    trzbaPodlePocitadel(jeho, historie?.[rok]).forEach((kc, i) => { if (kc) trzby[`${rok}-${String(i + 1).padStart(2, '0')}`] = kc; });
    for (const v of jeho) vstupy[`${rok}-${String(v.mesic).padStart(2, '0')}`] = v.vstup;
  }
  const trh = new Map(trhDny.map((d) => [d.den, d]));
  const mesice = prehledEnergii(vyuctovani, { vodomer, odecty, trzby, nav });
  const podklady = { radky, odecty, vstupy, trzby, trh, nav, zaznamy, bouda };
  const spotreba = srovnaniSpotreby(mesice, podklady);
  const srovnani = srovnaniTrhu(mesice, { trh, ceny, radky });
  // Lidé (Michal 15. 12.): hodiny z docházky × sazba a fix proti fakturám, platbám na účet a hotovosti. Docházka je stažená
  // jen kus zpátky (databáze vydá nejvýš 1000 řádků) – počítají se měsíce, za které je celá.
  const dodavatele = dodavateleSLidmi(adresar, kdo?.osoby, kdo?.nastaveni);
  const rozbor = rozborFaktur({ faktury, pohyby, zarazeni, dodavatele, ucet, dnes });
  const prvniDochazka = (kdo?.dochazka || []).reduce((a, u) => (a && a < u.den ? a : u.den), null);
  const lide = kdo?.nastaveni && prvniDochazka ? lidePoMesicich({ ...kdo, faktury: rozbor.faktury, bezFaktury: rozbor.bezFaktury, hotovost, dnes,
    od: kdo.dochazka.length >= 1000 ? dalsiMesic(`${prvniDochazka.slice(0, 7)}-01`) : `${prvniDochazka.slice(0, 7)}-01`, ucetOd: ucet?.historie_od || null }) : null;
  const nalezy = seradNalezy([...nalezyEnergii(spotreba, srovnani, { radky }), ...nalezyCeniku(ceny, dnes), ...nalezyLidi(lide, { dnes }),
    ...nalezyFaktur(rozbor, { dnes, limit: promennaNebo(radky, 'lim_faktura', 50), lide })]);

  // Odhad měsíců, za které faktura ještě nepřišla (i rozběhnutého): model × burza s poslední přirážkou a poslední ceny
  const odhady = [];
  const posledni = srovnani[srovnani.length - 1];
  for (let m = posledni ? dalsiMesic(posledni.obdobi) : null; m && m <= dnes && odhady.length < 3; m = dalsiMesic(m)) {
    const bezi = dalsiMesic(m) > dnes;
    if (bezi && rozdilDni(m, dnes) < 3) break;
    const [s] = srovnaniSpotreby([{ obdobi: m, ...(bezi ? { do_: dnes } : {}), ceny: {} }], podklady);
    const t = trhMesice(m, { trh, ceny });
    const ceny_ = { elektrina: t.spot == null ? posledni.celkem : t.spot + (posledni.prirazka ?? t.obvyklaPrirazka ?? 0) + (posledni.sprava || 0), teplo: posledni.teplo, voda: posledni.voda };
    const kc = { elektrina: s.model.elektrina * ceny_.elektrina, teplo: s.model.teplo * ceny_.teplo, voda: s.model.voda * ceny_.voda };
    odhady.push({ ...s, bezi, spot: t.spot, ceny: ceny_, kc, celkem: kc.elektrina + kc.teplo + kc.voda, celyMesic: bezi ? ((kc.elektrina + kc.teplo + kc.voda) / s.zaklady.dni) * rozdilDni(m, dalsiMesic(m)) : null });
  }
  const meridla = meridlaProtiModelu({ vodomer, bouda }, podklady);
  return { mesice, spotreba, meridla, trh: srovnani, rozbor, lide, nalezy, naklady: nakladyPoMesicich({ faktury: rozbor.faktury, bezFaktury: rozbor.bezFaktury, hotovost, lide }), odhady, trzby, trhDny: trh };
}
