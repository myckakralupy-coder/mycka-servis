// Lidé v nákladech (Michal 15. 12. 2026): kolik který člověk za měsíc stál – hodiny z docházky × sazba a k tomu fix –
// a jestli na to sedí jeho faktura. Dodavatel se v archivu faktur může jmenovat jinak než člověk v docházce, fix může
// chodit samostatnou platbou a výplata může být i z pokladny (výčetka). Jak se kdo platí, je v nastavení
// spravce_lide_naklady, které vidí jen správce (repozitář je veřejný – žádná jména ani částky sem):
//   { lide: { osoba_id: [{ od: 'RRRR-MM', zpusob: 'faktura' | 'hotove' | 'nic', dodavatel, fix, ucet, ucetDodavatel, popis }] },
//     sazby: { osoba_id: [{ do: 'RRRR-MM-DD', kc }] } }
//   fix = co se na faktuře přičte k hodinám (i záporné), ucet = fix, který chodí samostatnou platbou, ucetDodavatel =
//   podle kterého záznamu v adresáři se ta platba pozná; sazby = starší sazby (dnešní je v tabulce osoba_sazba).
// Hodiny = co se proplácí: přetažení přes denní strop jen schválené (pretazeni = přehled z db/058).
// Čisté výpočty bez obrazovky – stejné běží v appce (Náklady → Lidé), v denní funkci trh i v testech.
import { dnyDochazky, pridejDny, rozdilDni, nazevMesice, formatKc, formatDatum, cteniCisla } from './logika.js';
import { dalsiMesic } from './spotreba.js';

const prvniDen = (den) => `${den.slice(0, 7)}-01`;
const predchozi = (mesic) => prvniDen(pridejDny(prvniDen(mesic), -1));
const bezHacku = (s) => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const cs = (x, des = 1) => new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: des }).format(x);

/** Jak se člověk platí v měsíci (RRRR-MM-01): poslední řádek, který už platí. */
export function pravidloOsoby(nastaveni, osobaId, mesic) {
  return [...(nastaveni?.lide?.[osobaId] || [])].filter((r) => r?.od && r.od <= mesic.slice(0, 7)).sort((a, b) => (a.od < b.od ? 1 : -1))[0] || null;
}

/** Sazba, která platila v ten den: starší z historie, jinak dnešní. */
export function sazbaDne(historie, dnesni, den) {
  const stara = [...(historie || [])].filter((x) => x?.do && den <= x.do).sort((a, b) => (a.do < b.do ? -1 : 1))[0];
  return stara ? Number(stara.kc) : dnesni == null ? null : Number(dnesni);
}

/** Nová sazba platí od začátku měsíce, ve kterém ji Michal změnil (tak se počítá i výplata); stará zůstane v historii. */
export function sazbaDoHistorie(nastaveni, osobaId, staraKc, dnes) {
  if (staraKc == null) return nastaveni || {};
  const doDne = pridejDny(prvniDen(dnes), -1);
  const jeho = nastaveni?.sazby?.[osobaId] || [];
  if (jeho.some((x) => x.do === doDne)) return nastaveni || {};   // druhá změna v jednom měsíci: platí sazba z minula
  return { ...(nastaveni || {}), sazby: { ...(nastaveni?.sazby || {}), [osobaId]: [...jeho, { do: doDne, kc: Number(staraKc) }] } };
}

/** Za který měsíc práce je faktura nebo platba: platí se zpětně, do 24. dne je to za minulý měsíc. */
export function mesicPrace(den, obdobi = null) {
  if (!den) return obdobi;
  return Number(den.slice(8, 10)) <= 24 ? predchozi(den) : obdobi || prvniDen(den);
}

/** Adresář dodavatelů se jmény lidí z docházky: „Petr (Firma Vzorová)“, ať je v přehledu vidět, čí faktura to je. */
export function dodavateleSLidmi(dodavatele, osoby, nastaveni) {
  const kdo = new Map();
  for (const o of osoby || []) for (const r of nastaveni?.lide?.[o.id] || []) if (r.dodavatel) kdo.set(r.dodavatel, o.jmeno);
  return (dodavatele || []).map((d) => {
    const jmeno = kdo.get(d.klic);
    return jmeno && !bezHacku(d.nazev).split(/[^a-z]+/).includes(bezHacku(jmeno)) ? { ...d, nazev: `${jmeno} (${d.nazev})` } : d;
  });
}

/**
 * Lidé po měsících. faktury a bezFaktury = z rozborFaktur, hotovost = hotové výdaje z výčetek, od = první měsíc, za který
 * je docházka celá. Vrátí { mesice: [{ mesic, celkem, lide: [řádek] }], mimo: { faktury, platby, hotovost } } – mimo jsou id
 * položek, které se tím už započítaly (v nákladech se nesmí objevit podruhé). Řádek:
 *   { osoba_id, jmeno, mesic, zpusob, hodin, sazba, hodinyKc, fix, ucet, popis, ocekavano, faktury, fakturaKc, rozdil, stav,
 *     platbyUctu, uctuKc, vyplaceno, naklad, odhad }
 * stav: sedi | vic | min | neodecteno (na faktuře chybí odečet fixu, který chodí samostatnou platbou) | ceka | chybi | bezi | hotove | hotove_jinak
 */
export function lidePoMesicich({ osoby = [], sazby = [], nastaveni = null, dochazka = [], pretazeni = [], faktury = [], bezFaktury = [], hotovost = [], zaokrouhleni = 0, dnes, od = null, ucetOd = null } = {}) {
  const ted = prvniDen(dnes);
  const minuly = predchozi(ted);
  const mimo = { faktury: new Set(), platby: new Set(), hotovost: new Set() };
  const mesice = new Map();
  for (const o of osoby) {
    const rady = (nastaveni?.lide?.[o.id] || []).filter((r) => r?.od);
    if (!rady.length) continue;
    const sazbaTed = sazby.find((s) => s.osoba_id === o.id)?.sazba_kc_h ?? null;
    const stareSazby = nastaveni?.sazby?.[o.id] || [];
    const dny = dnyDochazky(dochazka.filter((u) => u.osoba_id === o.id && u.odchod), { zaokrouhleni, dnes, pretazeni: (pretazeni || []).filter((p) => p.osoba_id === o.id) })
      .map((d) => ({ den: d.den, minut: d.minut - d.neproplaceno }));
    const dodavatele = new Set(rady.map((r) => r.dodavatel).filter(Boolean));
    const jeho = faktury.filter((f) => f.naklad && f.druh === 'faktura' && dodavatele.has(f.dodavatel)).map((f) => ({ f, mesic: f.rucne && f.obdobi ? f.obdobi : mesicPrace(f.vystaveno, f.obdobi) }));
    const prvni = `${rady.map((r) => r.od).sort()[0]}-01`;
    for (let m = od && od > prvni ? od : prvni; m <= ted; m = dalsiMesic(m)) {
      const p = pravidloOsoby(nastaveni, o.id, m);
      if (!p || p.zpusob === 'nic') continue;
      const vMesici = dny.filter((d) => d.den.startsWith(m.slice(0, 7)));
      const hodin = vMesici.reduce((a, d) => a + d.minut, 0) / 60;
      const sazba = sazbaDne(stareSazby, sazbaTed, pridejDny(dalsiMesic(m), -1));
      const hodinyKc = Math.round(vMesici.reduce((a, d) => a + (d.minut / 60) * (sazbaDne(stareSazby, sazbaTed, d.den) || 0), 0));
      const r = { osoba_id: o.id, jmeno: o.jmeno, mesic: m, zpusob: p.zpusob, hodin, sazba, hodinyKc, fix: 0, ucet: 0, popis: p.popis || null, ocekavano: null,
        faktury: [], fakturaKc: null, rozdil: null, platbyUctu: [], uctuKc: 0, vyplaceno: 0, naklad: 0, odhad: false, stav: 'bezi' };

      if (p.zpusob === 'hotove') {
        const jeji = hotovost.filter((n) => Number(n.rok) === Number(m.slice(0, 4)) && Number(n.mesic) === Number(m.slice(5, 7)) && n.druh === 'obsluha' && bezHacku(n.komu) === bezHacku(o.jmeno));
        r.vyplaceno = jeji.reduce((a, n) => { const c = cteniCisla(n.castka); return a + (c.chyba ? 0 : c.hodnota); }, 0);
        if (!hodin && !r.vyplaceno) continue;
        // Starší měsíce: co opravdu odešlo z kasy. Poslední dva ještě nemusí mít všechno ve výčetce, tam platí to vyšší.
        r.naklad = m >= minuly ? Math.max(r.vyplaceno, hodinyKc) : r.vyplaceno || hodinyKc;
        r.odhad = r.naklad !== r.vyplaceno;
        r.rozdil = r.vyplaceno ? r.vyplaceno - hodinyKc : null;
        r.stav = m === ted ? 'bezi' : r.vyplaceno && Math.abs(r.rozdil) > Math.max(500, hodinyKc * 0.15) ? 'hotove_jinak' : 'hotove';
        for (const n of jeji) mimo.hotovost.add(n.id);
      } else {
        r.fix = Number(p.fix) || 0;
        r.ucet = Number(p.ucet) || 0;
        r.ocekavano = hodinyKc + r.fix;
        r.faktury = jeho.filter((x) => x.mesic === m).map((x) => x.f);
        r.platbyUctu = p.ucetDodavatel ? bezFaktury.filter((x) => x.dodavatel === p.ucetDodavatel && mesicPrace(x.datum) === m) : [];
        if (!hodin && !r.faktury.length && !r.platbyUctu.length && !(r.fix > 0)) continue;
        for (const f of r.faktury) mimo.faktury.add(f.id);
        for (const x of r.platbyUctu) mimo.platby.add(x.id);
        r.uctuKc = r.platbyUctu.length ? r.platbyUctu.reduce((a, x) => a - Number(x.castka), 0) : r.ucet;
        if (r.faktury.length) {
          r.fakturaKc = r.faktury.reduce((a, f) => a + Number(f.zaklad_kc || 0), 0);
          r.rozdil = r.fakturaKc - r.ocekavano;
          const tolerance = Math.max(1.5 * (sazba || 0), Math.abs(r.ocekavano) * 0.02);
          r.stav = m === ted ? 'bezi' : Math.abs(r.rozdil) <= tolerance ? 'sedi' : r.ucet > 0 && r.fix < 0 && Math.abs(r.rozdil + r.fix) <= tolerance ? 'neodecteno' : r.rozdil > 0 ? 'vic' : 'min';
        } else {
          r.odhad = true;
          r.stav = m === ted ? 'bezi' : m === minuly && Number(dnes.slice(8, 10)) < 20 ? 'ceka' : 'chybi';
        }
        r.naklad = Math.max(0, r.fakturaKc ?? r.ocekavano) + r.uctuKc;
        // Platba fixu na účet: vidím, že neodešla? (jen když je účet stažený za celý další měsíc práce)
        r.uctuChybi = r.ucet > 0 && !r.platbyUctu.length && m < ted && Boolean(p.ucetDodavatel) && Boolean(ucetOd) && dalsiMesic(m) >= prvniDen(pridejDny(ucetOd, 5));
      }
      if (!mesice.has(m)) mesice.set(m, { mesic: m, celkem: 0, lide: [] });
      const x = mesice.get(m);
      x.lide.push(r);
      x.celkem += r.naklad;
    }
  }
  return { mesice: [...mesice.values()].sort((a, b) => (a.mesic < b.mesic ? -1 : 1)), mimo };
}

/** Položky do nákladů po měsících (kategorie Lidé): [{ mesic, kc, zdroj, id, nazev, datum, odhad }]. */
export function polozkyLidi(lide) {
  const v = [];
  for (const { mesic, lide: radky } of lide?.mesice || []) {
    for (const r of radky) {
      const pridej = (kc, polozka) => { if (kc > 0) v.push({ mesic, kc, osoba: r.jmeno, ...polozka }); };
      if (r.zpusob === 'hotove') { pridej(r.naklad, { zdroj: 'lide', nazev: `${r.jmeno} – hotově, ${cs(r.hodin)} h`, odhad: r.odhad }); continue; }
      if (r.faktury.length) for (const f of r.faktury) pridej(Number(f.zaklad_kc || 0), { zdroj: 'faktura', id: f.id, nazev: f.jmeno, datum: f.vystaveno });
      else pridej(Math.max(0, r.ocekavano), { zdroj: 'lide', nazev: `${r.jmeno} – podle hodin, faktura ${r.stav === 'bezi' ? 'přijde po konci měsíce' : 'ještě není'}`, odhad: true });
      if (r.platbyUctu.length) for (const x of r.platbyUctu) pridej(-Number(x.castka), { zdroj: 'ucet', id: x.id, nazev: `${r.jmeno} – fix na účet`, datum: x.datum });
      else if (r.ucet > 0) pridej(r.ucet, { zdroj: 'lide', nazev: `${r.jmeno} – fix na účet`, odhad: true });
    }
  }
  return v;
}

/** „50,1 h × 200 Kč = 10 020 Kč, fix +5 000 Kč“ – z čeho vychází, kolik má být na faktuře. */
export function popisVypoctu(r) {
  const casti = [`${cs(r.hodin)} h${r.sazba ? ` × ${formatKc(r.sazba)}` : ''} = ${formatKc(r.hodinyKc)}`];
  if (r.fix > 0) casti.push(`fix + ${formatKc(r.fix)}${r.popis ? ` (${r.popis})` : ''}`);
  if (r.fix < 0) casti.push(`mínus ${formatKc(-r.fix)}${r.ucet > 0 ? ', které chodí zvlášť na účet' : ''}`);
  return casti.join(', ');
}

/** Co na lidech nesedí: [{ klic, uroven, ikona, nazev, text, obdobi, kc, kdy, fakturaId }] jako nalezyFaktur. */
export function nalezyLidi(lide, { dnes } = {}) {
  const v = [];
  for (const { mesic, lide: radky } of lide?.mesice || []) {
    for (const r of radky) {
      const f = r.faktury[r.faktury.length - 1] || null;
      const za = nazevMesice(mesic);
      const pridej = (druh, uroven, ikona, nazev, text, kc = null, kdy = null) => v.push({ klic: `lide-${druh}:${r.osoba_id.slice(0, 8)}:${mesic.slice(0, 7)}`, skupina: 'lide', uroven, ikona, nazev, text, obdobi: mesic, kc, kdy: kdy || f?.vystaveno || mesic, fakturaId: f?.id || null });
      if (r.stav === 'neodecteno') {
        const kdy = r.platbyUctu[0]?.datum;
        pridej('neodecteno', 'oranzova', '💸', `${r.jmeno}: na faktuře za ${za} nejsou odečtené ${formatKc(-r.fix)}`, `Faktura je na ${formatKc(r.fakturaKc)}, to je celá výplata za hodiny (${cs(r.hodin)} h). ${kdy ? `Dalších ${formatKc(r.uctuKc)} šlo ${formatDatum(kdy, true)} zvlášť na účet.` : `Fix ${formatKc(r.ucet)} přitom chodí zvlášť na účet.`} Vyplatilo se tedy o ${formatKc(r.rozdil)} víc.`, r.rozdil);
      } else if (r.stav === 'vic') {
        pridej('vic', 'oranzova', '👷', `${r.jmeno}: faktura za ${za} je o ${formatKc(r.rozdil)} vyšší než hodiny`, `Na faktuře je ${formatKc(r.fakturaKc)}, z docházky vychází ${formatKc(r.ocekavano)}: ${popisVypoctu(r)}.${r.sazba ? ` Rozdíl je asi ${cs(r.rozdil / r.sazba, 0)} hodin.` : ''} Nechybí v docházce směny, nebo není na faktuře něco navíc?`, r.rozdil);
      } else if (r.stav === 'min') {
        pridej('min', 'info', '👷', `${r.jmeno}: faktura za ${za} je o ${formatKc(-r.rozdil)} nižší než hodiny`, `Na faktuře je ${formatKc(r.fakturaKc)}, z docházky vychází ${formatKc(r.ocekavano)}: ${popisVypoctu(r)}.`, null);
      } else if (r.stav === 'chybi') {
        pridej('chybi', 'info', '📭', `${r.jmeno}: faktura za ${za} není v archivu`, `Podle hodin má být na ${formatKc(r.ocekavano)} (${popisVypoctu(r)}). V nákladech s tím zatím počítám.`, null, rozdilDni(mesic, dnes) <= 60 ? dnes : mesic);
      } else if (r.stav === 'hotove_jinak') {
        pridej('hotove', 'info', '👷', `${r.jmeno}: za ${za} hotově ${formatKc(r.vyplaceno)}, hodiny dělají ${formatKc(r.hodinyKc)}`, r.rozdil > 0 ? 'Vyplatilo se víc, než je v docházce. Nechybí tam směny?' : 'Vyplatilo se míň, než je v docházce. Možná se část dala až další měsíc.', null, mesic);
      }
      // Fix na účet za minulý měsíc chodí kolem desátého; po dvacátém už je to divné
      if (r.uctuChybi && rozdilDni(dalsiMesic(mesic), dnes) >= 19) pridej('ucet', 'info', '🏦', `${r.jmeno}: fix ${formatKc(r.ucet)} za ${za} neodešel z účtu`, 'Chodí zvlášť na účet, ale platbu tam nevidím. Jestli jsi ji dal jinak, je to v pořádku.', null, rozdilDni(mesic, dnes) <= 75 ? dnes : mesic);
    }
  }
  return v;
}
