// Logika servisní aplikace myčky: splatnost plánů, motohodiny, Denní rutina, docházka.
// Čisté funkce bez závislostí – používá je appka, testy i případná upozornění na serveru.

export const BOXY = ['box1', 'box2', 'box3', 'box4', 'box5'];
const DEN_MS = 86400000;

// ---------- Datumy (ISO „YYYY-MM-DD“, pražský čas) ----------
const fmtPraha = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Prague', year: 'numeric', month: '2-digit', day: '2-digit',
});
/** Den (YYYY-MM-DD) okamžiku v Praze. Ne z textu času – ten je světový a po půlnoci by dal včerejšek. */
export const denVPraze = (ts) => dnesISO(new Date(ts));
export function dnesISO(ted = new Date()) { return fmtPraha.format(ted); }
const utc = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
export function rozdilDni(od, do_) { return Math.round((utc(do_) - utc(od)) / DEN_MS); }
export function pridejDny(iso, n) { return new Date(utc(iso) + n * DEN_MS).toISOString().slice(0, 10); }
export function denVTydnu(iso) { const d = new Date(utc(iso)).getUTCDay(); return d === 0 ? 7 : d; } // 1 = po … 7 = ne
export function pondeliTydne(iso) { return pridejDny(iso, 1 - denVTydnu(iso)); }

// ---------- Motohodiny ----------
/** Odečty seskupené po boxech, seřazené podle data. */
export function radyOdectu(odecty) {
  const rady = new Map(BOXY.map((b) => [b, []]));
  for (const o of odecty) {
    if (!rady.has(o.misto_id)) rady.set(o.misto_id, []);
    rady.get(o.misto_id).push({ datum: o.datum, mth: Number(o.mth), ...(o.zdroj === 'robot' ? { robot: true } : {}) });
  }
  for (const r of rady.values()) r.sort((a, b) => (a.datum < b.datum ? -1 : 1));
  return rady;
}

/** Průměrné mth za den: poslední odečet proti odečtu aspoň 21 dní staršímu (jako v databázi). */
export function tempo(rada) {
  if (!rada || rada.length < 2) return null;
  const posl = rada[rada.length - 1];
  for (let i = rada.length - 2; i >= 0; i--) {
    const dni = rozdilDni(rada[i].datum, posl.datum);
    if (dni >= 21) return (posl.mth - rada[i].mth) / dni;
  }
  const prvni = rada[0];
  const dni = rozdilDni(prvni.datum, posl.datum);
  return dni >= 7 ? (posl.mth - prvni.mth) / dni : null;
}

/** Odhad stavu počítadla k danému dni: mezi odečty lineárně, za posledním podle tempa. */
export function mthKDatu(rada, datum) {
  if (!rada || rada.length === 0) return null;
  let a = null;
  let b = null;
  for (const o of rada) {
    if (o.datum <= datum) a = o;
    else { b = o; break; }
  }
  if (a && a.datum === datum) return a.mth;
  if (a && b) return Math.round(a.mth + (b.mth - a.mth) * rozdilDni(a.datum, datum) / rozdilDni(a.datum, b.datum));
  if (a) return Math.round(a.mth + (tempo(rada) ?? 0) * rozdilDni(a.datum, datum));
  return null;
}

/** Poslední den odečtu motohodin (dnes nebo dřív) podle dnů odečtu, např. pondělí a čtvrtek (1 = po … 7 = ne). */
export function posledniDenOdectu(dnes, dny = [1]) {
  for (let k = 0; k < 7; k += 1) {
    const d = pridejDny(dnes, -k);
    if (dny.includes(denVTydnu(d))) return d;
  }
  return pondeliTydne(dnes);
}

/**
 * Kterým boxům chybí odečet od posledního dne odečtu (pondělí, čtvrtek…). Robot čte motohodiny z panelu každý večer
 * (db/029), takže jeho odečet z večera před dnem odečtu stačí – ráno se nikoho neptáme. Když robot nečetl, hlásí se to
 * jako dřív a zapíše se ručně.
 */
export function chybejiciOdecty(rady, dnes, dny = [1]) {
  const od = posledniDenOdectu(dnes, dny);
  const odRobota = pridejDny(od, -1);
  return BOXY.filter((b) => {
    const r = rady.get(b) || [];
    const posl = r[r.length - 1];
    return !posl || (posl.datum < od && !(posl.robot && posl.datum >= odRobota));
  });
}

/** Kontrola nového odečtu ještě v telefonu (stejná pravidla jako databáze). */
export function kontrolaOdectu(rada, datum, mth) {
  if (!Number.isFinite(mth) || mth < 0) return 'Zadej číslo z počítadla.';
  const predtim = [...(rada || [])].reverse().find((o) => o.datum < datum);
  if (predtim) {
    if (mth < predtim.mth) return `Minule (${formatDatum(predtim.datum)}) bylo ${predtim.mth}. Nová hodnota nemůže být menší.`;
    const dni = rozdilDni(predtim.datum, datum);
    if (mth - predtim.mth > 24 * dni) return `Od ${formatDatum(predtim.datum)} by to bylo +${mth - predtim.mth} mth. To nejde – zkontroluj číslo.`;
  }
  return null;
}

/** Upozornění na nezvyklý odečet (nezastaví zápis): o hodně víc nebo míň než obvykle. */
export function neobvyklyOdecet(rada, datum, mth) {
  const predtim = [...(rada || [])].reverse().find((o) => o.datum < datum);
  const t = tempo(rada);
  if (!predtim || !t) return null;
  const dni = rozdilDni(predtim.datum, datum);
  const ocekavano = t * dni;
  const skutecne = mth - predtim.mth;
  if (ocekavano >= 10 && (skutecne > ocekavano * 2.5 || skutecne < ocekavano * 0.2)) {
    return `Obvykle přibude asi ${Math.round(ocekavano)} mth, teď ${skutecne}. Sedí to?`;
  }
  return null;
}

// ---------- Splatnost plánů ----------
/**
 * Stav každého plánu na každém místě.
 * @param plany     řádky tabulky plan
 * @param posledni  řádky pohledu plan_posledni {plan_id, misto_id, datum, mth}
 * @param odecty    řádky tabulky odecet {misto_id, datum, mth}
 */
export function stavyPlanu({ plany, posledni, odecty, dnes, bliziSeDni = 7, bliziSeMth = null }) {
  const rady = radyOdectu(odecty);
  const posl = new Map(posledni.map((p) => [`${p.plan_id}|${p.misto_id}`, p]));
  const vysledek = [];
  for (const plan of plany) {
    if (plan.aktivni === false) continue;
    for (const misto_id of plan.mista) {
      const p = posl.get(`${plan.id}|${misto_id}`) || null;
      const s = { plan, misto_id, posledni: p, stav: 'ok', zbyvaDni: null, zbyvaMth: null, dniOd: null, odlozeno: null };
      if (p) s.dniOd = rozdilDni(p.datum, dnes);
      // Odklad (db/022): o kolik dní / motohodin správce úkon od posledního zápisu odložil.
      const odlozenoDni = plan.typ === 'dny' ? Number(p?.odlozeno_dni) || 0 : 0;
      const odlozenoMth = plan.typ === 'mth' ? Number(p?.odlozeno_mth) || 0 : 0;
      if (odlozenoDni || odlozenoMth) s.odlozeno = { dni: odlozenoDni || null, mth: odlozenoMth || null, seznam: p.odklady || [] };
      if (plan.typ === 'potreba') {
        s.stav = 'potreba';
      } else if (!p) {
        s.stav = 'nezname';
      } else if (plan.typ === 'dny') {
        s.zbyvaDni = Number(plan.interval_hodnota) + odlozenoDni - s.dniOd;
      } else if (plan.typ === 'mth') {
        const boxy = plan.soucet_boxu ? BOXY : [misto_id];
        let ted = 0;
        let rychlost = 0;
        let datumOdectu = null;
        let posledniMth = p.mth == null ? 0 : Number(p.mth);
        for (const b of boxy) {
          const r = rady.get(b) || [];
          if (!r.length) { ted = null; break; }
          ted += r[r.length - 1].mth;
          rychlost += tempo(r) ?? 0;
          if (!datumOdectu || r[r.length - 1].datum < datumOdectu) datumOdectu = r[r.length - 1].datum;
          if (p.mth == null) posledniMth += mthKDatu(r, p.datum) ?? 0;
        }
        if (ted == null) {
          s.stav = 'nezname';
        } else {
          s.mthTed = ted;
          s.mthOd = ted - posledniMth;
          s.zbyvaMth = Math.round(Number(plan.interval_hodnota) + odlozenoMth - s.mthOd);
          s.tempo = rychlost;
          if (rychlost > 0) s.zbyvaDni = Math.floor(s.zbyvaMth / rychlost - rozdilDni(datumOdectu, dnes));
          if (s.zbyvaMth <= 0) s.zbyvaDni = Math.min(s.zbyvaDni ?? -1, -1);
        }
      }
      if (plan.typ === 'mth' && bliziSeMth != null && s.zbyvaMth != null && s.stav === 'ok') {
        // Michal 3. 12.: úkony na motohodiny se ukážou X motohodin dopředu (po termínu i podle odhadu z tempa)
        s.stav = s.zbyvaMth <= 0 || (s.zbyvaDni != null && s.zbyvaDni < 0) ? 'po_terminu' : s.zbyvaMth <= bliziSeMth ? 'blizi_se' : 'ok';
      } else if (s.zbyvaDni != null && s.stav === 'ok') {
        s.stav = s.zbyvaDni < 0 ? 'po_terminu' : s.zbyvaDni <= bliziSeDni ? 'blizi_se' : 'ok';
      }
      vysledek.push(s);
    }
  }
  return vysledek;
}

// Číslo a „mth“ drží pohromadě (nezlomitelná mezera), aby se nerozdělily na dva řádky.
const cisloMth = (n) => new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 0 }).format(Math.round(n));
const mth = (n) => `${cisloMth(n)}\u00a0mth`;

/**
 * Motohodinový termín k termínu ve dnech: „při 2 950 mth (zbývá 38)“ – stav počítadla, kdy je servis na řadě.
 * U osmózy (součet všech boxů) jen kolik zbývá ze součtu.
 */
export function terminMth(s) {
  if (s.plan.typ !== 'mth' || s.zbyvaMth == null) return '';
  const z = s.zbyvaMth;
  if (s.plan.soucet_boxu) return z >= 0 ? `zbývá ${mth(z)} (součet boxů)` : `${mth(-z)} po termínu (součet boxů)`;
  const cil = Number(s.mthTed) + z;
  // „další při“: počítadlo, při kterém je úkon na řadě příště (ne stav při posledním úkonu).
  return `další při ${mth(cil)} (${z >= 0 ? `zbývá ${mth(z)}` : `${mth(-z)} po termínu`})`;
}

/**
 * S jakým předstihem se servis ukáže v K řešení (na úvodu i v Servisu) – z nastavení správce:
 * úkony na dny X dní dopředu (výchozí 7), úkony na motohodiny X motohodin dopředu (bez nastavení podle odhadu dní).
 */
export function prahyServisu(nastaveni = {}) {
  const dni = Number(nastaveni.blizi_se_dni ?? 7);
  const mth = nastaveni.blizi_se_mth == null || nastaveni.blizi_se_mth === '' ? null : Number(nastaveni.blizi_se_mth);
  return {
    bliziSeDni: Number.isFinite(dni) ? Math.min(Math.max(Math.round(dni), 0), 365) : 7,
    bliziSeMth: mth != null && Number.isFinite(mth) ? Math.min(Math.max(Math.round(mth), 0), 100000) : null,
  };
}

/** Zbývající motohodiny krátce: „zbývá 340 mth“ / „80 mth po termínu“ (jen plány na motohodiny). */
export function zbyvaMthText(s) {
  if (s?.plan?.typ !== 'mth' || s.zbyvaMth == null) return '';
  return s.zbyvaMth >= 0 ? `zbývá ${mth(s.zbyvaMth)}` : `${mth(-s.zbyvaMth)} po termínu`;
}

/** Odklad krátce: „odloženo o 14 dní“ / „odloženo o 200 mth“. */
export function textOdkladu(s) {
  const o = s?.odlozeno;
  if (!o) return '';
  if (o.mth) return `odloženo o ${mth(o.mth)}`;
  return `odloženo o ${o.dni} ${o.dni === 1 ? 'den' : o.dni < 5 ? 'dny' : 'dní'}`;
}

/**
 * Co je potřeba udělat: plány po termínu nebo do týdne, seskupené podle plánu a stavu (nejnaléhavější nahoře).
 * Místa po termínu a místa, která jsou na řadě teprve za pár dní, jsou zvlášť – jinak by se např. 4 boxy,
 * které mají ještě 2 dny, ukázaly pod „54 dní po termínu“ jednoho boxu (Michal 29. 11.).
 */
export function kReseni(stavy) {
  const skupiny = new Map();
  for (const s of stavy) {
    if (s.stav !== 'po_terminu' && s.stav !== 'blizi_se') continue;
    const klic = `${s.plan.id}|${s.stav}`;
    if (!skupiny.has(klic)) skupiny.set(klic, { plan: s.plan, stav: s.stav, polozky: [] });
    skupiny.get(klic).polozky.push(s);
  }
  const vysl = [...skupiny.values()];
  for (const g of vysl) {
    g.polozky.sort((a, b) => a.zbyvaDni - b.zbyvaDni);
    g.nejdrive = g.polozky[0].zbyvaDni;
  }
  return vysl.sort((a, b) => a.nejdrive - b.nejdrive);
}

// ---------- Denní rutina ----------
export const SEKCE = [
  // Odečty první (Michal 15. 12.: „Dej to na první místo“)
  { id: 'odecty', nazev: 'Odečty měřidel', ikona: '📟' },
  { id: 'ctecky', nazev: 'Čtečky a mincovníky', ikona: '💰' },
  { id: 'boxy', nazev: 'Boxy a čerpadla', ikona: '⚙️' },
  { id: 'technika', nazev: 'Technika', ikona: '🔧' },
  { id: 'vysavace', nazev: 'Vysavače', ikona: '🌀' },
  { id: 'uklid', nazev: 'Úklid', ikona: '🧹' },
  { id: 'odchod', nazev: 'Před odchodem domů', ikona: '🏠' },
];

// Odečty v rutině (Michal 15. 12.: „Dodělej do rutin každý den zápis nebo focení elektroměru a vodoměru a motohodin. Dej mi
// to do nastavení, komu to vypnout a komu ne.“). Odškrtnou se zápisem čísla: id položky → co se odečítá.
export const ODECTY_RUTINY = { odecet_elektro: 'bouda', odecet_voda: 'voda', odecet_mth: 'mth' };
/** Nastavení rutina_odecty: bez = komu se odečty neukazují, vypnute = které odečty nikdo nedělá, od = od kterého dne platí. */
export function pravidlaOdectu(nastaveni) {
  const n = nastaveni?.rutina_odecty || {};
  return { bez: Array.isArray(n.bez) ? n.bez : [], vypnute: Array.isArray(n.vypnute) ? n.vypnute : [], od: n.od || null };
}
/** Má osoba { id, role } položku v rutině? Jiné položky než odečty mají všichni; odečty jen zaměstnanci a správce podle nastavení. */
export function maOdecet(polozkaId, osoba, nastaveni, den) {
  if (!(polozkaId in ODECTY_RUTINY)) return true;
  const p = pravidlaOdectu(nastaveni);
  return Boolean(osoba) && ['spravce', 'zamestnanec'].includes(osoba.role) && osoba.aktivni !== false && (!p.od || den >= p.od)
    && !p.vypnute.includes(ODECTY_RUTINY[polozkaId]) && !p.bez.includes(osoba.id);
}
/** Které odečty do dne patří (aspoň jeden člověk je má) – pro uložený seznam dne, ten je pro celý tým stejný. */
export const odectyTymu = (osoby, nastaveni, den) => (id) => (osoby || []).some((o) => maOdecet(id, o, nastaveni, den));

/** Položky rutiny pro daný den; „pro každý box“ se rozpadne na Box 1–5. odecty(id) = patří odečet do dne (bez něj žádný). */
export function polozkyDne({ polozky, dnes, zimniProvoz, odecty = () => false }) {
  const den = denVTydnu(dnes);
  const out = [];
  for (const p of [...polozky].sort((a, b) => a.poradi - b.poradi)) {
    if (p.aktivni === false || !p.dny.includes(den)) continue;
    if (p.id in ODECTY_RUTINY && !odecty(p.id)) continue;
    if (p.jen_zima && !zimniProvoz) continue;
    const mista = p.pro_kazdy_box ? BOXY : ['mycka'];
    for (const misto_id of mista) {
      out.push({
        klic: `${p.id}|${misto_id}`,
        polozka: p,
        misto_id,
        napoveda: (p.napoveda_mista && p.napoveda_mista[misto_id]) || p.napoveda || '',
        upozorneni: Boolean(p.napoveda_mista && p.napoveda_mista[misto_id]),
      });
    }
  }
  return out;
}

/**
 * Patří dnes do rutiny zimní položky (podlahové topení, posyp)? Michal 30. 11.: jen když má během příštích
 * 24 hodin mrznout. Mráz = 0 °C a méně (stejně jako karta počasí a posyp).
 * rezim: 'auto' (podle počasí), 'vzdy', 'nikdy' – nastavuje správce.
 * predpoved: pocasi.json (ČHMÚ po hodinách + naměřeno na stanici); kamery: pocasiZKamer(…) – teplota teď (model Open-Meteo).
 * Vrací { zima, duvod: 'vzdy' | 'nikdy' | 'kamery' | 'predpoved' | 'bez_dat', teplota?, min? }.
 * Bez použitelné předpovědi a bez mrazu na kamerách: v zimních měsících (listopad–březen) pro jistotu ano.
 */
export function zimaVRutine({ rezim = 'auto', predpoved = null, kamery = null, ted = new Date() } = {}) {
  if (rezim === 'vzdy') return { zima: true, duvod: 'vzdy' };
  if (rezim === 'nikdy') return { zima: false, duvod: 'nikdy' };
  const nam = namerenoCerstve(predpoved, ted);
  if (nam && nam.t <= 0) return { zima: true, duvod: 'namereno', teplota: nam.t, stanice: nam.stanice };
  const tKamery = Number.isFinite(kamery?.teplota) ? kamery.teplota : null;
  if (tKamery != null && tKamery <= 0) return { zima: true, duvod: 'kamery', teplota: tKamery };
  const v = pocasiNa24h(predpoved, ted);
  const hodiny = (v?.hodiny || []).slice(0, 24).filter((x) => Number.isFinite(x.t));
  const mraz = hodiny.find((x) => x.t <= 0);
  const min = hodiny.reduce((m, x) => (!m || x.t < m.t ? x : m), null);
  if (mraz) return { zima: true, duvod: 'predpoved', min, od: mraz.cas };
  // Předpověď musí pokrýt aspoň 18 hodin dopředu, jinak je zastaralá a mráz v noci by nemusela vidět.
  if (hodiny.length >= 18) return { zima: false, duvod: 'predpoved', min };
  const mesic = Number(dnesISO(ted).slice(5, 7));
  return { zima: mesic >= 11 || mesic <= 3, duvod: 'bez_dat', teplota: tKamery };
}

/** Zimní položky už dnes v rutině byly (uložený seznam dne nebo odkliknutá zimní položka) – zůstanou do konce dne. */
export function zimaUzDnes({ polozky = [], denZaznam = null, zapisy = [] } = {}) {
  const zimni = new Set(polozky.filter((p) => p.jen_zima).map((p) => p.id));
  if (!zimni.size) return false;
  return (denZaznam?.polozky || []).some((k) => zimni.has(String(k).split('|')[0]))
    || zapisy.some((z) => zimni.has(z.polozka_id));
}

/**
 * Co se v rutině předchozího dne nestihlo (Michal 2. 12.): klíče „polozka|misto“ ze seznamu toho dne, které nikdo
 * neodklikl. Seznam dne je uložený (rutina_den); bez něj se vezme `vychozi` (položky, které do dne patřily podle plánu).
 */
export function nestihnuteZDne({ denZaznam = null, zapisy = [], vychozi = [] } = {}) {
  const hotove = new Set(zapisy.map((z) => `${z.polozka_id}|${z.misto_id}`));
  const seznam = denZaznam?.polozky?.length ? denZaznam.polozky : vychozi;
  return [...new Set(seznam)].filter((k) => !hotove.has(k));
}

// ---------- Denní rutina: kolik dní se položka nedělá a kdo ji vynechal (Michal 11. 12.) ----------
// „Když někdo den neudělá a další den taky ne, aby se ukázalo, kolik dnů už ten úkon nebyl udělaný, s vykřičníkem,
// když to nebude udělané dva dny a více.“ A hned potom: „Ještě bych tam napsal, kdo je největší hříšník.“

/** Kolik dní dozadu rutina hledá, kdy byla položka naposledy hotová (déle = „30 a víc dní“). */
export const NEDELANO_NEJVIC = 30;
/** Od kolika dní po sobě má položka vykřičník. */
export const NEDELANO_VYKRICNIK = 2;
/** Za kolik posledních dní se počítá největší hříšník. */
export const HRISNIK_DNI = 7;

/**
 * Předchozí dny rutiny od včerejška dozadu: co do dne patřilo (uložený seznam dne, bez něj výchozí položky jako
 * u nestihnuteZDne) a co se odkliklo a kým. Nejvýš `nejvic` dní, ne před prvním dnem appky a ne před nejstarším dnem,
 * o kterém jsou data (bez signálu může být kopie v telefonu kratší). Den, kdy rutinu nikdo neotevřel (nikdo: true),
 * se počítá taky – položky ten den nikdo neudělal.
 * vstup: dnes, polozky (definice rutiny), dny (rutina_den), zapisy (rutina_zapis: den, polozka_id, misto_id, zapsal), prvni
 * vrací { dny: [{ den, seznam: Set, hotove: Set, zapisy, nikdo }] od včerejška, dal: data končí dřív než appka }
 */
export function dnyRutiny({ dnes, polozky = [], dny = [], zapisy = [], prvni = null, nejvic = NEDELANO_NEJVIC } = {}) {
  const vcera = pridejDny(dnes, -1);
  const poBoxech = new Set(polozky.filter((p) => p.pro_kazdy_box).map((p) => p.id));
  const ulozene = new Map(dny.filter((d) => d.den <= vcera).map((d) => [d.den, d.polozky]));
  const podleDne = new Map();
  for (const z of zapisy) {
    if (z.den > vcera) continue;
    if (!podleDne.has(z.den)) podleDne.set(z.den, []);
    podleDne.get(z.den).push(z);
  }
  const sDaty = [...ulozene.keys(), ...podleDne.keys()].sort();
  if (!prvni || !sDaty.length) return { dny: [], dal: false };
  const konec = [prvni, pridejDny(dnes, -nejvic), sDaty[0]].sort().at(-1);
  const out = [];
  for (let den = vcera; den >= konec; den = pridejDny(den, -1)) {
    const zDne = podleDne.get(den) || [];
    const ulozeny = ulozene.get(den);
    const seznam = ulozeny?.length ? ulozeny
      : polozkyDne({ polozky, dnes: den, zimniProvoz: zimaUzDnes({ polozky, zapisy: zDne }) }).map((p) => p.klic);
    const hotove = preved(zDne.map((z) => `${z.polozka_id}|${z.misto_id || 'mycka'}`));
    out.push({
      den, seznam: preved(seznam), zapisy: zDne, nikdo: !ulozeny?.length && !zDne.length, hotove,
      // Co se ten den nestihlo, jak to tehdy v rutině bylo: pistole za celou myčku je jedna položka, ne pět
      // (Michal 12. 12.: „koukni, jestli se něco v rutině nezdvojuje“ – pruh hlásil 13 místo 5).
      nestihnute: [...new Set(seznam)].filter((k) => klicePoBoxech(k, poBoxech).some((x) => !hotove.has(x))),
    });
  }
  return { dny: out, dal: konec > prvni };

  function preved(klice) {
    return new Set(klice.flatMap((k) => klicePoBoxech(k, poBoxech)));
  }
}

/**
 * Položka, která se dřív odškrtávala jednou za celou myčku a teď po boxech (Michal 12. 12.: pistole, spáry), platí
 * ve starších dnech pro všechny boxy: neudělaná = neudělaná na každém boxu, odkliknutá = hotová na každém.
 * poBoxech = id položek, které jsou teď „pro každý box“.
 */
export function klicePoBoxech(klic, poBoxech) {
  const [id, misto] = String(klic).split('|');
  return misto === 'mycka' && poBoxech.has(id) ? BOXY.map((b) => `${id}|${b}`) : [klic];
}

/**
 * Kolik dní po sobě se položky nedělaly: od včerejška dozadu se přičte každý den, kdy položka do rutiny patřila
 * a nikdo ji neodklikl (✓ i ! je odkliknuto); dny, kdy v rutině nebyla (tlak jen po, út, čt, pá; zimní položky),
 * se přeskočí; první den, kdy hotová byla, počítání ukončí.
 * vrací Map klic → { dni, vcera (nestihla se včera), dny: [den…] od nejnovějšího, vic (starší dny nejsou k dispozici) }
 */
export function nedelaneDny(klice, rutina) {
  const vysl = new Map();
  const otevrene = new Set(klice);
  for (const d of rutina.dny) {
    if (!otevrene.size) break;
    for (const k of otevrene) {
      if (d.hotove.has(k)) { otevrene.delete(k); continue; }
      if (!d.seznam.has(k)) continue;
      if (!vysl.has(k)) vysl.set(k, { dni: 0, vcera: false, dny: [], vic: false });
      const s = vysl.get(k);
      s.dni += 1;
      s.dny.push(d.den);
      if (d === rutina.dny[0]) s.vcera = true;
    }
  }
  if (rutina.dal) for (const k of otevrene) if (vysl.has(k)) vysl.get(k).vic = true;
  return vysl;
}

/** Kdo byl který den v práci podle docházky (Map den → Set osob). Správce ne – rutina je práce zaměstnanců. */
export function vPraciPoDnech(dochazka = [], osoby = []) {
  const spravci = new Set(osoby.filter((o) => o.role === 'spravce').map((o) => o.id));
  const m = new Map();
  for (const u of dochazka) {
    if (!u.osoba_id || !u.den || spravci.has(u.osoba_id)) continue;
    if (!m.has(u.den)) m.set(u.den, new Set());
    m.get(u.den).add(u.osoba_id);
  }
  return m;
}

/**
 * Kdo položku ten den vynechal: kdo dělal stejnou část rutiny (odklikl v ní něco jiného); když v ní nikdo nic,
 * tak kdo byl ten den v práci (docházka vidí jen správce); bez docházky kdo dělal cokoli z rutiny. Jinak nikdo.
 * Správce (bez) se nepočítá: rutina je práce zaměstnanců, a když správce na myčce něco odklikne, zbytek té části
 * pořád patří tomu, kdo byl v práci.
 * d: den z dnyRutiny; sekce: Map polozka_id → sekce; vPraci: z vPraciPoDnech (nebo null); bez: Set osob (správci);
 * nema(polozka_id, osoba_id, den) = člověk tu položku v rutině nemá (odečty vypnuté v nastavení), takže ji vynechat nemohl.
 */
export function kdoVynechal(d, klic, { sekce, vPraci = null, bez = null, nema = null }) {
  const id = klic.split('|')[0];
  const muze = (o) => o && !nema?.(id, o, d.den);
  const lide = (zapisy) => [...new Set(zapisy.map((z) => z.zapsal).filter((o) => !bez?.has(o) && muze(o)))];
  const s = sekce.get(id);
  const zeSekce = lide(d.zapisy.filter((z) => sekce.get(z.polozka_id) === s));
  if (zeSekce.length) return zeSekce;
  const vPraciDne = vPraci?.get(d.den);
  if (vPraciDne?.size) return [...vPraciDne].filter(muze);
  return lide(d.zapisy);
}

/** Hříšníci od nejhoršího: [{ osoba_id, pocet }] (pocet = kolik vynechaných položek). */
const seradHrisniky = (pocty) => [...pocty].map(([osoba_id, pocet]) => ({ osoba_id, pocet }))
  .sort((a, b) => b.pocet - a.pocet || (a.osoba_id < b.osoba_id ? -1 : 1));

/**
 * Kdo vynechal položky `klice` ve dnech, kdy se nedělaly (dny z nedelaneDny podle klíče). Dny před `opts.od`
 * se nepočítají (Michal 12. 12.: hříšníky vidí všichni a počítá se to od pondělí 14. 12.).
 */
export function hrisniciPolozek(rutina, nedelane, klice, opts = {}) {
  const pocty = new Map();
  for (const klic of klice) {
    const dny = new Set(nedelane.get(klic)?.dny || []);
    for (const d of rutina.dny) {
      if (!dny.has(d.den) || (opts.od && d.den < opts.od)) continue;
      for (const o of kdoVynechal(d, klic, opts)) pocty.set(o, (pocty.get(o) || 0) + 1);
    }
  }
  return seradHrisniky(pocty);
}

/** Největší hříšníci rutiny: kolik položek kdo vynechal za posledních `dni` dní (od včerejška), ne před dnem `od`. */
export function hrisniciRutiny(rutina, { dni = HRISNIK_DNI, ...opts } = {}) {
  const pocty = new Map();
  for (const d of rutina.dny.slice(0, dni)) {
    if (opts.od && d.den < opts.od) continue;
    for (const klic of d.seznam) {
      if (d.hotove.has(klic)) continue;
      for (const o of kdoVynechal(d, klic, opts)) pocty.set(o, (pocty.get(o) || 0) + 1);
    }
  }
  return seradHrisniky(pocty);
}

/** Ti s nejvyšším počtem (při shodě víc lidí). */
export const nejvetsiHrisnici = (seznam) => seznam.filter((x) => x.pocet === seznam[0]?.pocet);

export function postupRutiny(polozky, zapisy) {
  const podle = new Map(zapisy.map((z) => [`${z.polozka_id}|${z.misto_id}`, z]));
  let hotovo = 0;
  let problemy = 0;
  for (const p of polozky) {
    const z = podle.get(p.klic);
    if (z) { hotovo += 1; if (z.vysledek === 'problem') problemy += 1; }
  }
  return { hotovo, celkem: polozky.length, problemy };
}

/** Kdy byla položka odkliknutá (u zápisu bez signálu čas z telefonu). */
export const casOdklikuZ = (z) => z.odklik || z.zapsano;

/**
 * Den rutiny jako v databázi: z uloženého seznamu položek a zápisů dopočítá hotovo, problémy,
 * začátek, lidi a razítko dokončení. Razítko se po dokončení nemění, dokud den zase není neúplný.
 */
export function souhrnDneRutiny(den, zapisy) {
  const klice = new Set(den.polozky || []);
  const z = (zapisy || []).filter((x) => x.den === den.den)
    .sort((a, b) => Date.parse(casOdklikuZ(a)) - Date.parse(casOdklikuZ(b)));
  const hotovo = z.filter((x) => klice.has(`${x.polozka_id}|${x.misto_id}`)).length;
  const kompletni = klice.size > 0 && hotovo >= klice.size;
  const posledni = z.at(-1);
  return {
    ...den,
    hotovo,
    problemu: z.filter((x) => x.vysledek === 'problem').length,
    zacato: z[0] ? casOdklikuZ(z[0]) : null,
    lide: [...new Set(z.map((x) => x.zapsal).filter(Boolean))],
    dokonceno: kompletni ? den.dokonceno || casOdklikuZ(posledni) : null,
    dokoncil: kompletni ? (den.dokonceno ? den.dokoncil : posledni.zapsal) : null,
  };
}

// ---------- Docházka ----------
// Docházka jsou úseky v práci: příchod → odchod. Za den jich může být víc,
// přestávka je mezera mezi nimi a do odpracovaných hodin se nepočítá.
const minuty = (a, b) => (new Date(b) - new Date(a)) / 60000;
const PRES_PULNOC_MS = 8 * 3600000;
const podlePrichodu = (a, b) => Date.parse(a.prichod) - Date.parse(b.prichod);

/**
 * Má člověk právě teď směnu podle rozpisu (kalendář směn)? Směna je v jednom dni, začátek–konec v pražském čase
 * (stejně jako u oznámení v telefonu, funkce oznameni_prijemci). Michal 2. 12.: hlášky na sníh a posyp jen směně.
 */
export function naSmene(smeny, osobaId, ted = new Date()) {
  const dnes = dnesISO(ted);
  const cas = casPole(ted);
  return (smeny || []).some((s) => s.osoba_id === osobaId && s.den === dnes
    && cas >= String(s.zacatek).slice(0, 5) && cas < String(s.konec).slice(0, 5));
}

/** Úsek, který právě probíhá: bez odchodu a začal dnes, nebo před méně než 8 hodinami (práce přes půlnoc). */
export function probihajiciUsek(useky, { dnes = dnesISO(), ted = new Date() } = {}) {
  return (useky || []).filter((u) => !u.odchod && (u.den === dnes || ted - new Date(u.prichod) < PRES_PULNOC_MS))
    .sort(podlePrichodu).at(-1) || null;
}

/** Další krok docházky: ODCHOD, když člověk právě je v práci, jinak PŘÍCHOD. */
export function dalsiAkce(useky, moznosti) {
  return probihajiciUsek(useky, moznosti) ? 'odchod' : 'prichod';
}

/** Dnešní úseky včetně toho, který běží od včerejška (práce přes půlnoc). */
export function dnesniUseky(useky, dnes = dnesISO(), ted = new Date()) {
  const bezi = probihajiciUsek(useky, { dnes, ted });
  return (useky || []).filter((u) => u.den === dnes || u === bezi).sort(podlePrichodu);
}

/** Zapomenuté odchody: úseky bez odchodu, které už neprobíhají. Doplní je správce. */
export function chybiOdchod(useky, moznosti) {
  const bezi = probihajiciUsek(useky, moznosti);
  return (useky || []).filter((u) => !u.odchod && u !== bezi).sort(podlePrichodu);
}

/** Odpracované minuty za úseky. Probíhající úsek se počítá do „ted“, zapomenutý odchod se nepočítá. */
export function minutyUseku(useky, { zaokrouhleni = 0, ted = new Date(), dnes = dnesISO() } = {}) {
  const bezi = probihajiciUsek(useky, { dnes, ted });
  let m = 0;
  for (const u of useky || []) {
    if (u.odchod) m += minuty(u.prichod, u.odchod);
    else if (u === bezi) m += Math.max(0, minuty(u.prichod, ted));
  }
  if (zaokrouhleni > 0) m = Math.round(m / zaokrouhleni) * zaokrouhleni;
  return m;
}

/**
 * Úseky jednoho člověka po dnech, nejnovější den první: { den, useky, minut, pretazeni, neproplaceno, zalohy, vyplaceno }.
 * pretazeni = jeho řádky z přehledu přetažení (db/058); neproplaceno = kolik minut dne se neproplatí.
 */
export function dnyDochazky(useky, { zaokrouhleni = 0, ted, dnes, pretazeni = [] } = {}) {
  const dny = new Map();
  for (const u of useky || []) {
    if (!dny.has(u.den)) dny.set(u.den, []);
    dny.get(u.den).push(u);
  }
  return [...dny.entries()].map(([den, us]) => ({
    den,
    useky: us.sort(podlePrichodu),
    ...sPretazenim(minutyUseku(us, { zaokrouhleni, ted, dnes }), pretazeni?.find((p) => p.den === den)),
    zalohy: us.reduce((s, u) => s + Number(u.zaloha_kc || 0), 0),
    vyplaceno: us.every((u) => u.vyplaceno),
  })).sort((a, b) => (a.den < b.den ? 1 : -1));
}

/**
 * Denní limit pro všechny zaměstnance dohromady (správce se nepočítá) – jako dochazka_limit_dnes() v databázi.
 * zbyvaMin < 0 znamená, o kolik se přetahuje.
 */
export function limitDne(useky, { zamestnanci, limitMin = 480, dnes = dnesISO(), ted = new Date() }) {
  const dnesni = (useky || []).filter((u) => zamestnanci.has(u.osoba_id)
    && (u.den === dnes || (!u.odchod && ted - new Date(u.prichod) < PRES_PULNOC_MS)));
  const odpracovanoMin = Math.round(dnesni.reduce((s, u) => s + Math.max(0, minuty(u.prichod, u.odchod || ted)), 0));
  return { limitMin, odpracovanoMin, zbyvaMin: limitMin - odpracovanoMin,
    duvody: [...new Set(dnesni.map((u) => u.prescas_duvod).filter(Boolean))] };
}

/** Dny, kdy zaměstnanci dohromady přetáhli denní limit: kolik celkem, o kolik, kdo kolik a proč. */
export function dnyNadLimitem(useky, { zamestnanci, limitMin = 480, dnes = dnesISO(), ted = new Date() }) {
  const dny = new Map();
  for (const u of useky || []) {
    if (!zamestnanci.has(u.osoba_id)) continue;
    const bezi = !u.odchod && (u.den === dnes || ted - new Date(u.prichod) < PRES_PULNOC_MS);
    if (!u.odchod && !bezi) continue; // zapomenutý odchod se nepočítá
    if (!dny.has(u.den)) dny.set(u.den, { den: u.den, minut: 0, lide: new Map(), duvody: new Set() });
    const d = dny.get(u.den);
    const m = Math.max(0, minuty(u.prichod, u.odchod || ted));
    d.minut += m;
    d.lide.set(u.osoba_id, (d.lide.get(u.osoba_id) || 0) + m);
    if (u.prescas_duvod) d.duvody.add(u.prescas_duvod);
  }
  return [...dny.values()]
    .map((d) => ({ den: d.den, minut: Math.round(d.minut), prescas: Math.round(d.minut) - limitMin,
      lide: [...d.lide.entries()].map(([osoba_id, m]) => ({ osoba_id, minut: Math.round(m) })), duvody: [...d.duvody] }))
    .filter((d) => d.prescas > 0)
    .sort((a, b) => (a.den < b.den ? 1 : -1));
}

// ---------- Přetažení přes denní strop (Michal 19. 12., db/058) ----------
// Proplácí se nejvýš 8 hodin za den pro všechny dohromady, čas navíc jen když ho správce schválí. Kolik kdo přetáhl a co
// se proplatí, počítá databáze (pretazeni_prehled); zaměstnanec cizí docházku nevidí, sám by to nespočítal. Stejný
// výpočet tady je pro ukázku a pro funkci trh.
/** Platí pravidlo? Až je v databázi začátek (db/058 zakládá nastavení pretazeni_od). */
export const pretazeniZapnuto = (nastaveni) => Boolean(nastaveni?.pretazeni_od);
/** Od kolika minut se appka sama zeptá na důvod (pár minut kolem ťuknutí ODCHOD nikoho neruší, jen se neproplatí). */
export const PRETAZENI_PTAT_SE = 5;
export const STAVY_PRETAZENI = { ceka: ['⏳ čeká na schválení', 'oranzovy'], schvaleno: ['✅ proplatí se', 'zeleny'], castecne: ['✅ proplatí se zčásti', 'zeleny'], neschvaleno: ['✋ neproplatí se', ''] };
/** Kolik minut z přetažení se neproplatí (čeká, nebo neschválené). */
export const neproplacenoZ = (p) => Math.max(0, Number(p?.minut || 0) - Number(p?.proplatit || 0));
const sPretazenim = (minut, p) => ({ minut, pretazeni: p && Number(p.minut) > 0 ? p : null, neproplaceno: Math.min(minut, neproplacenoZ(p)) });

/** Kdo kolik minut přetáhl v jednom dni: čas všech se sčítá, jak šel; po vyčerpání stropu se každému počítá přetažení. Map osoba_id → minuty. */
export function pretazeniDne(useky, { limitMin = 480, ted = new Date() } = {}) {
  const u = (useky || []).map((x) => ({ kdo: x.osoba_id, od: Date.parse(x.prichod), do_: x.odchod ? Date.parse(x.odchod) : +ted })).filter((x) => x.do_ > x.od);
  const hranice = [...new Set(u.flatMap((x) => [x.od, x.do_]))].sort((a, b) => a - b);
  let zbyva = limitMin * 60000;
  let vycerpano = null;
  for (let i = 0; i + 1 < hranice.length && vycerpano == null; i++) {
    const trva = hranice[i + 1] - hranice[i];
    const lidi = u.filter((x) => x.od <= hranice[i] && x.do_ >= hranice[i + 1]).length;
    if (lidi * trva > zbyva) vycerpano = hranice[i] + zbyva / lidi;
    else zbyva -= lidi * trva;
  }
  const v = new Map();
  if (vycerpano != null) for (const x of u) v.set(x.kdo, (v.get(x.kdo) || 0) + Math.max(0, x.do_ - Math.max(x.od, vycerpano)) / 60000);
  return new Map([...v].filter(([, m]) => m >= 1));
}

/** Přehled jako z databáze (pretazeni_prehled): řádky { osoba_id, den, minut, proplatit, stav, duvod, … }. zaznamy = tabulka pretazeni. */
export function prehledPretazeni(useky, zaznamy, { zamestnanci, limitMin = 480, od, dnes = dnesISO(), ted = new Date() }) {
  const dny = new Map();
  for (const u of useky || []) {
    if (!od || u.den < od || !zamestnanci.has(u.osoba_id)) continue;
    if (!u.odchod && u.den !== dnes && ted - new Date(u.prichod) >= PRES_PULNOC_MS) continue;   // zapomenutý odchod
    dny.set(u.den, [...(dny.get(u.den) || []), u]);
  }
  const radky = [...dny].flatMap(([den, us]) => [...pretazeniDne(us, { limitMin, ted })].map(([osoba_id, m]) => ({ osoba_id, den, minut: Math.round(m * 100) / 100 })));
  for (const z of zaznamy || []) if (!radky.some((r) => r.osoba_id === z.osoba_id && r.den === z.den)) radky.push({ osoba_id: z.osoba_id, den: z.den, minut: 0 });
  return radky.map((r) => {
    const z = (zaznamy || []).find((x) => x.osoba_id === r.osoba_id && x.den === r.den);
    const schvaleno = Number(z?.schvaleno_min || 0);
    const rozhodnuto = z?.rozhodnuto_min == null ? null : Number(z.rozhodnuto_min);
    const proplatit = schvaleno > 0 && r.minut <= schvaleno + 1 ? r.minut : Math.min(r.minut, schvaleno);
    const stav = !r.minut ? 'zadne' : rozhodnuto == null || r.minut > rozhodnuto + 1 ? 'ceka' : proplatit >= r.minut ? 'schvaleno' : proplatit > 0 ? 'castecne' : 'neschvaleno';
    const u = (useky || []).filter((x) => x.osoba_id === r.osoba_id && x.den === r.den);
    return { id: z?.id ?? null, ...r, proplatit, stav, duvod: z?.duvod ?? null, duvod_kdy: z?.duvod_kdy ?? null, rozhodl: z?.rozhodl ?? null, rozhodnuto: z?.rozhodnuto ?? null,
      vyplaceno: u.length > 0 && u.every((x) => x.vyplaceno) };
  }).sort((a, b) => (a.den < b.den ? 1 : a.den > b.den ? -1 : 0));
}

// ---------- Opravy docházky se záznamem změn (Michal 2. 12.) ----------
/** Kolik dní zpátky si zaměstnanec a brigádník opraví docházku sami (stejně hlídá databáze, db/018). */
export const DNY_OPRAVY_DOCHAZKY = 7;

/** Smí člověk úsek opravit sám? Správce vždycky; ostatní vlastní nevyplacený úsek z posledních 7 dní. */
export function smiOpravitUsek(u, { ja, spravce = false, dnes = dnesISO() } = {}) {
  if (spravce) return true;
  return Boolean(u) && u.osoba_id === ja && !u.vyplaceno && u.den >= pridejDny(dnes, -DNY_OPRAVY_DOCHAZKY);
}

/**
 * Změna docházky jako text: den úseku a co se stalo – „odchod 16:00 → 17:30“, „přidaný úsek 7:30 – 12:00“,
 * „smazaný úsek 7:30 – 12:00“, „doplněný odchod 17:30“.
 */
export function popisZmenyDochazky(z) {
  const p = z.puvodne || {};
  const n = z.nove || {};
  const usek = (x) => `${formatCas(x.prichod)} – ${x.odchod ? formatCas(x.odchod) : '…'}`;
  const den = dnesISO(new Date((z.nove || z.puvodne || {}).prichod || z.kdy));
  if (z.akce === 'pridano') return { den, text: `přidaný úsek ${usek(n)}` };
  if (z.akce === 'smazano') return { den, text: `smazaný úsek ${usek(p)}` };
  const stejne = (a, b) => (a ? Date.parse(a) : null) === (b ? Date.parse(b) : null);
  const casti = [];
  if (!stejne(p.prichod, n.prichod)) casti.push(`příchod ${formatCas(p.prichod)} → ${formatCas(n.prichod)}`);
  if (!stejne(p.odchod, n.odchod)) {
    casti.push(!p.odchod ? `doplněný odchod ${formatCas(n.odchod)}`
      : !n.odchod ? `odchod ${formatCas(p.odchod)} smazaný` : `odchod ${formatCas(p.odchod)} → ${formatCas(n.odchod)}`);
  }
  return { den, text: casti.join(', ') || 'beze změny času' };
}

/** Kontrola úseku jako v databázi: odchod po příchodu, nejvýš 24 h, nekříží se s jinými. Vrátí text chyby, nebo null. */
export function kontrolaUseku(u, ostatni) {
  const p = Date.parse(u.prichod);
  const o = u.odchod ? Date.parse(u.odchod) : null;
  if (p > Date.now() + 5 * 60000 || (o != null && o > Date.now() + 5 * 60000)) return 'Čas nemůže být v budoucnosti.';
  if (o != null && o <= p) return 'Odchod musí být až po příchodu.';
  if (o != null && o - p > 24 * 3600000) return 'Úsek v práci je delší než 24 hodin. Zkontroluj časy.';
  for (const x of ostatni || []) {
    if (x.id === u.id || x.osoba_id !== u.osoba_id) continue;
    const a = Date.parse(x.prichod);
    const b = x.odchod ? Date.parse(x.odchod) : null;
    // Uzavřený úsek je [příchod, odchod), úsek bez odchodu jen okamžik příchodu.
    const kriz = o == null && b == null ? p === a
      : o == null ? p >= a && p < b
        : b == null ? a >= p && a < o
          : p < b && a < o;
    if (kriz) return `Časy se kříží s jiným úsekem (${formatDatum(x.den)} ${formatCas(x.prichod)} – ${b ? formatCas(x.odchod) : 'bez odchodu'}).`;
  }
  return null;
}

/**
 * Úprava docházky jednoho dne v políčkách (Michal 23. 12. 2026: „mít možnost přepisovat ostatním docházku“): porovná
 * políčka s uloženými úseky a řekne, co se má uložit.
 * radky: [{ u: uložený úsek nebo null, den, prichod: 'HH:MM', odchod: 'HH:MM' nebo '', smazat }]
 * Vrací { zmeny: [{ akce: 'smazat' | 'upravit' | 'pridat', u, prichod, odchod }], nejdelsi (min) }, nebo { chyba, radek }.
 * Čas, na který nikdo nesáhl, zůstane i se sekundami. Odchod dřív než příchod = odchod po půlnoci.
 */
export function zmenyDne(radky, { dnes = dnesISO(), ted = Date.now() } = {}) {
  const zmeny = [];
  const platne = [];
  let nejdelsi = 0;
  for (const [radek, r] of (radky || []).entries()) {
    const u = r.u || null;
    if (r.smazat) { if (u) zmeny.push({ akce: 'smazat', u }); continue; }
    if (!u && !r.prichod && !r.odchod) continue;   // prázdný nový řádek
    if (!r.prichod) return { chyba: 'Vyplň čas příchodu.', radek };
    const stejnyPrichod = Boolean(u) && r.prichod === casPole(u.prichod);
    const prichod = stejnyPrichod ? u.prichod : okamzikVPraze(r.den, r.prichod);
    const stejnyOdchod = Boolean(u) && (r.odchod || '') === casPole(u.odchod);
    let odchod = null;
    if (r.odchod) {
      odchod = stejnyOdchod && stejnyPrichod ? u.odchod : okamzikVPraze(r.den, r.odchod);
      if (Date.parse(odchod) <= Date.parse(prichod)) odchod = okamzikVPraze(pridejDny(r.den, 1), r.odchod);
    }
    const usek = { id: u?.id || `novy-${radek}`, osoba_id: 'kdo', den: r.den, prichod, odchod };
    if (stejnyPrichod && stejnyOdchod) { platne.push({ usek, radek, zmena: false }); continue; }
    if (!odchod && r.den < dnes) return { chyba: 'Vyplň i odchod, den už skončil.', radek };
    const budouci = (t) => Boolean(t) && Date.parse(t) > ted + 5 * 60000;
    if (budouci(prichod) || budouci(odchod)) return { chyba: !budouci(prichod) && r.odchod <= r.prichod ? 'Odchod je dřív než příchod.' : 'Čas nemůže být v budoucnosti.', radek };
    if (odchod) nejdelsi = Math.max(nejdelsi, (Date.parse(odchod) - Date.parse(prichod)) / 60000);
    platne.push({ usek, radek, zmena: true });
    zmeny.push({ akce: u ? 'upravit' : 'pridat', u, prichod, odchod });
  }
  for (const x of platne) {
    const chyba = x.zmena ? kontrolaUseku(x.usek, platne.map((y) => y.usek)) : null;
    if (chyba) return { chyba, radek: x.radek };
  }
  return { zmeny, nejdelsi };
}

/** Výplatní den pro daný den práce: nejbližší den v týdnu „tydenKonci“ (5 = pátek) od tohoto dne. */
export function vyplatniDen(den, tydenKonci = 5) {
  return pridejDny(den, (tydenKonci - denVTydnu(den) + 7) % 7);
}

const MESICE = ['leden', 'únor', 'březen', 'duben', 'květen', 'červen', 'červenec', 'srpen', 'září', 'říjen', 'listopad', 'prosinec'];

/** Výplatní období dne: týdně (končí výplatním dnem, 5 = pátek), nebo měsíčně (kalendářní měsíc). */
export function obdobiVyplaty(den, { obdobi = 'tyden', tydenKonci = 5 } = {}) {
  if (obdobi === 'mesic') {
    const [r, m] = [+den.slice(0, 4), +den.slice(5, 7)];
    const dalsi = m === 12 ? `${r + 1}-01-01` : `${r}-${String(m + 1).padStart(2, '0')}-01`;
    return { obdobi, klic: den.slice(0, 7), od: `${den.slice(0, 7)}-01`, do: pridejDny(dalsi, -1), nazev: `${MESICE[m - 1]} ${r}` };
  }
  const konec = vyplatniDen(den, tydenKonci);
  return { obdobi, klic: konec, od: pridejDny(konec, -6), do: konec, nazev: `${formatDatum(pridejDny(konec, -6))} – ${formatDatum(konec)}` };
}

/**
 * Souhrn po výplatních obdobích (týdnech nebo měsících) pro jednoho člověka: hodiny, mzda, zálohy a kolik zbývá
 * k výplatě (kProplaceni). Zálohy (db/027) patří do období podle svého data; starší zálohy zapsané u úseku docházky
 * (zaloha_kc) se počítají taky. Období je vyplacené, když jsou vyplacené všechny jeho úseky i zálohy.
 * vcetne: dny, jejichž období v souhrnu má být i bez docházky (třeba dnešek – „tento měsíc zatím nic“).
 * pretazeni: jeho přetažení (db/058) – neschválený čas se do mzdy nepočítá (neproplaceno = kolik minut období).
 */
export function souhrnVyplat(useky, { sazba = null, obdobi = 'tyden', tydenKonci = 5, zaokrouhleni = 0, ted, dnes, zalohy = [], vcetne = [], pretazeni = [] } = {}) {
  const tydny = new Map();
  const obdobiDne = (den) => {
    const o = obdobiVyplaty(den, { obdobi, tydenKonci });
    if (!tydny.has(o.klic)) tydny.set(o.klic, { ...o, vyplatniDen: o.do, minut: 0, neproplaceno: 0, zalohySeznam: [], dny: [], useky: [], vyplaceno: true });
    return tydny.get(o.klic);
  };
  for (const d of dnyDochazky(useky, { zaokrouhleni, ted, dnes, pretazeni })) {
    const t = obdobiDne(d.den);
    t.minut += d.minut;
    t.neproplaceno += d.neproplaceno;
    t.dny.push(d);
    t.useky.push(...d.useky);
    if (!d.vyplaceno) t.vyplaceno = false;
    for (const u of d.useky) {
      if (Number(u.zaloha_kc) > 0) {
        t.zalohySeznam.push({ id: `usek-${u.id}`, osoba_id: u.osoba_id, den: u.den, castka: Number(u.zaloha_kc),
          poznamka: 'zapsáno u docházky', vyplaceno: Boolean(u.vyplaceno), zapsal: null, zapsano: null, zUseku: true });
      }
    }
  }
  for (const z of zalohy || []) {
    if (!z?.den) continue;
    const t = obdobiDne(z.den);
    t.zalohySeznam.push(z);
    if (!z.vyplaceno) t.vyplaceno = false;
  }
  for (const den of vcetne || []) if (den) obdobiDne(den);
  return [...tydny.values()]
    .map((t) => {
      const zalohySeznam = [...t.zalohySeznam].sort((a, b) => (a.den < b.den ? -1 : a.den > b.den ? 1
        : String(a.zapsano || '').localeCompare(String(b.zapsano || ''))));
      const zalohySoucet = zalohySeznam.reduce((s, z) => s + Number(z.castka || 0), 0);
      const prazdne = !t.useky.length && !zalohySeznam.length;
      const castka = sazba == null ? null : Math.round(((t.minut - t.neproplaceno) / 60) * Number(sazba));
      return { ...t, zalohySeznam, zalohy: zalohySoucet, prazdne, vyplaceno: !prazdne && t.vyplaceno,
        hodin: t.minut / 60, castka, kProplaceni: castka == null ? null : castka - zalohySoucet };
    })
    .sort((a, b) => (a.klic < b.klic ? 1 : -1));
}

// ---------- Výplata pro každého a zálohy s datem (Michal 5. 12., db/027) ----------
/** První den měsíce posunutý o n měsíců: pridejMesice('2026-12-05', -1) = '2026-11-01'. */
export function pridejMesice(den, n) {
  const m = Number(den.slice(0, 4)) * 12 + Number(den.slice(5, 7)) - 1 + n;
  return `${Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, '0')}-01`;
}

/** Od kdy člověk vidí svou docházku a výplatu: začátek minulého měsíce (stejně hlídá databáze, dochazka_vidi_od). */
export function zacatekMinulehoMesice(dnes = dnesISO()) {
  return pridejMesice(dnes, -1);
}

/** Kolik dní zpátky si zaměstnanec zálohu zapíše sám a do kolika hodin ji opraví nebo smaže (jako db/027). */
export const DNY_ZALOHY = 7;
export const HODIN_OPRAVY_ZALOHY = 24;
export const MAX_ZALOHA = 1_000_000;

/** Smí člověk zálohu opravit nebo smazat? Správce vždycky; ostatní svou, kterou sami zapsali, nevyplacenou, do 24 hodin. */
export function smiUpravitZalohu(z, { ja, spravce = false, ted = new Date() } = {}) {
  if (!z || z.zUseku) return false;   // starší záloha zapsaná u úseku docházky
  if (spravce) return true;
  return z.osoba_id === ja && z.zapsal === ja && !z.vyplaceno && Boolean(z.zapsano)
    && ted - new Date(z.zapsano) < HODIN_OPRAVY_ZALOHY * 3600000;
}

/** Kontrola zálohy jako v databázi: datum a částka. Vrátí text chyby, nebo null. */
export function kontrolaZalohy({ den, castka }, { spravce = false, dnes = dnesISO() } = {}) {
  const c = Number(castka);
  if (!den) return 'Vyplň datum zálohy.';
  if (!Number.isFinite(c) || c <= 0) return 'Napiš, kolik byla záloha.';
  if (c > MAX_ZALOHA) return 'Tolik to nebude – zkontroluj částku.';
  if (den > dnes) return 'Datum zálohy nemůže být v budoucnosti.';
  if (!spravce && den < pridejDny(dnes, -DNY_ZALOHY)) return `Zálohu zapíšeš nejvýš ${DNY_ZALOHY} dní zpátky. Starší zapíše Michal.`;
  return null;
}

/**
 * Docházka všech po dnech (nejnovější den první) pro správce: kdo který den kdy byl a kolik hodin.
 * [{ den, minut, lide: [{ osoba_id, useky, minut, pretazeni, neproplaceno, beziId, chybiOdchod }] }], lidé ve dni podle
 * prvního příchodu. pretazeni = přehled přetažení všech (db/058).
 */
export function dochazkaPoDnech(useky, { zaokrouhleni = 0, ted = new Date(), dnes = dnesISO(), pretazeni = [] } = {}) {
  const dny = new Map();
  for (const u of useky || []) {
    if (!dny.has(u.den)) dny.set(u.den, new Map());
    const lide = dny.get(u.den);
    if (!lide.has(u.osoba_id)) lide.set(u.osoba_id, []);
    lide.get(u.osoba_id).push(u);
  }
  return [...dny.entries()].map(([den, lide]) => {
    const radky = [...lide.entries()].map(([osoba_id, us]) => {
      const serazene = [...us].sort(podlePrichodu);
      const bezi = probihajiciUsek(serazene, { dnes, ted });
      return { osoba_id, useky: serazene, ...sPretazenim(minutyUseku(serazene, { zaokrouhleni, ted, dnes }), pretazeni?.find((p) => p.den === den && p.osoba_id === osoba_id)),
        beziId: bezi?.id ?? null, chybiOdchod: serazene.some((u) => !u.odchod && u !== bezi) };
    }).sort((a, b) => podlePrichodu(a.useky[0], b.useky[0]));
    return { den, minut: radky.reduce((s, r) => s + r.minut, 0), lide: radky };
  }).sort((a, b) => (a.den < b.den ? 1 : -1));
}

/** Součty po lidech ze dnů dochazkaPoDnech: [{ osoba_id, dni, minut, neproplaceno, chybiOdchod }] (chybiOdchod = kolik dní). */
export function souctyLidi(dny) {
  const lide = new Map();
  for (const d of dny || []) {
    for (const r of d.lide) {
      const x = lide.get(r.osoba_id) || { osoba_id: r.osoba_id, dni: 0, minut: 0, neproplaceno: 0, chybiOdchod: 0 };
      x.dni += 1;
      x.minut += r.minut;
      x.neproplaceno += r.neproplaceno || 0;
      if (r.chybiOdchod) x.chybiOdchod += 1;
      lide.set(r.osoba_id, x);
    }
  }
  return [...lide.values()];
}

/** Čas „HH:MM“ v Praze pro políčko s časem. */
export function casPole(ts) {
  if (!ts) return '';
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Prague', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .format(new Date(ts));
}

/** Okamžik ze dne a času „HH:MM“ v Praze, nezávisle na časovém pásmu telefonu. */
export function okamzikVPraze(den, hhmm) {
  const [hod, min] = hhmm.split(':').map(Number);
  const odhad = Date.UTC(+den.slice(0, 4), +den.slice(5, 7) - 1, +den.slice(8, 10), hod, min);
  const c = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Prague', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(new Date(odhad)).map((x) => [x.type, x.value]));
  const vPraze = Date.UTC(+c.year, +c.month - 1, +c.day, +c.hour, +c.minute);
  return new Date(odhad - (vPraze - odhad)).toISOString();
}

// ---------- Odstávky s časem (Michal 5. 12.: „za jak dlouho se má vypnout a na jak dlouho“) ----------
// Odstávka má začátek (může být dopředu = naplánovaná) a konec (dopředu = na jak dlouho, pak je zařízení samo
// zase v provozu; v minulosti = skončila). Zrušená naplánovaná má konec = začátek a nikde se neukazuje.
// Stejná pravidla hlídá databáze (db/028): začátek nejvýš 7 dní dopředu, délka nejvýš 30 dní, bez překryvu.
const msOdstavky = (x) => (x ? new Date(x).getTime() : null);
const MIN_MS = 60e3;
export const ODSTAVKA_PLAN_DNI = 7;
export const ODSTAVKA_MAX_DNI = 30;
/** Platí odstávka teď? Začala a konec ještě nepřišel (nebo žádný není). */
export function odstavkaBezi(o, ted = Date.now()) {
  const z = msOdstavky(o?.zacatek);
  const k = msOdstavky(o?.konec);
  return z != null && z <= +ted && (k == null || k > +ted);
}
/** Naplánovaná: začne později a není zrušená. */
export function odstavkaNaplanovana(o, ted = Date.now()) {
  const z = msOdstavky(o?.zacatek);
  const k = msOdstavky(o?.konec);
  return z != null && z > +ted && (k == null || k > z);
}
/** Volby „Kdy vypnout“ (minuty od teď) a „Na jak dlouho“ (minuty od vypnutí, null = do odvolání). */
export const ODSTAVKA_KDY = [[0, 'Hned'], [15, 'Za 15 min'], [30, 'Za 30 min'], [60, 'Za hodinu'], [120, 'Za 2 h']];
export const ODSTAVKA_DELKA = [[null, 'Do odvolání'], [30, '30 min'], [60, '1 h'], [120, '2 h'], [240, '4 h']];
/**
 * Začátek a konec z voleb v okně Vypnout. kdy: minuty od teď, { den, cas } (pražský čas), nebo ISO (začátek
 * běžící odstávky); delka: minuty od vypnutí (u běžící odstávky od teď), { den, cas } (do kdy), nebo null (do odvolání).
 * Vrací { zacatek, konec } jako ISO, konec null = do odvolání.
 */
export function casyOdstavky({ kdy = 0, delka = null, ted = new Date() } = {}) {
  const t = +new Date(ted);
  const z = typeof kdy === 'string' ? new Date(kdy)
    : kdy && typeof kdy === 'object' ? new Date(okamzikVPraze(kdy.den, kdy.cas))
    : new Date(t + (Number(kdy) || 0) * MIN_MS);
  const od = Math.max(+z, t);
  let k = null;
  if (typeof delka === 'object' && delka) k = new Date(okamzikVPraze(delka.den, delka.cas));
  else if (Number(delka) > 0) k = new Date(od + Number(delka) * MIN_MS);
  return { zacatek: z.toISOString(), konec: k ? k.toISOString() : null };
}
/** Odstávka stejného zařízení, se kterou by se nová (nebo upravená) překrývala. Zrušené a skončené se nepočítají. */
export function prekryvOdstavky(seznam, { id = null, zarizeni, zacatek, konec = null }) {
  const z = msOdstavky(zacatek);
  const k = konec ? msOdstavky(konec) : Infinity;
  return (seznam || []).find((x) => x.id !== id && x.zarizeni === zarizeni
    && (x.konec == null || msOdstavky(x.konec) > msOdstavky(x.zacatek))
    && msOdstavky(x.zacatek) < k && (x.konec == null ? Infinity : msOdstavky(x.konec)) > z) || null;
}
/** Kontrola před uložením (stejně jako databáze). zacatekMenen: false u běžící odstávky (začátek se nemění). Vrací text chyby, nebo null. */
export function chybaOdstavky({ zacatek, konec = null }, { ted = new Date(), zacatekMenen = true } = {}) {
  const t = +new Date(ted);
  const z = msOdstavky(zacatek);
  if (z == null || Number.isNaN(z)) return 'Vyber, kdy se má vypnout.';
  if (zacatekMenen && z > t + ODSTAVKA_PLAN_DNI * 86400e3) return `Vypnutí jde naplánovat nejvýš ${ODSTAVKA_PLAN_DNI} dní dopředu.`;
  if (zacatekMenen && z < t - 2 * MIN_MS) return 'Tenhle čas už byl. Vyber „Hned“ nebo pozdější čas.';
  if (konec != null) {
    const k = msOdstavky(konec);
    if (Number.isNaN(k)) return 'Vyber, do kdy to má být mimo provoz.';
    if (k <= Math.max(z, t)) return 'Konec musí být po vypnutí.';
    if (k > Math.max(z, t) + ODSTAVKA_MAX_DNI * 86400e3) return `Nejvýš na ${ODSTAVKA_MAX_DNI} dní. Na déle vyber „Do odvolání“.`;
  }
  return null;
}
/** „dnes 18:00“, „zítra 8:00“, „8. 12. 8:00“ (pražský čas). */
export function kdyOdstavky(ts, ted = new Date()) {
  if (!ts) return '';
  const den = dnesISO(new Date(ts));
  const dnes = dnesISO(new Date(ted));
  return `${den === dnes ? 'dnes' : den === pridejDny(dnes, 1) ? 'zítra' : formatDatum(den)} ${formatCas(ts)}`;
}
/** Krátce, do kdy je mimo provoz: „do 18:00“, „do zítra 8:00“, „do 8. 12. 8:00“, bez konce „do odvolání“. */
export function doKdyOdstavky(konec, ted = new Date()) {
  if (!konec) return 'do odvolání';
  return `do ${kdyOdstavky(konec, ted).replace(/^dnes /, '')}`;
}
/** Délka česky: „30 min“, „2 h“, „1 h 30 min“, „3 dny“. */
export function delkaOdstavky(ms) {
  const m = Math.max(1, Math.round(ms / MIN_MS));
  if (m < 60) return `${m} min`;
  if (m < 48 * 60) { const h = Math.floor(m / 60); const r = m % 60; return r ? `${h} h ${r} min` : `${h} h`; }
  const d = Math.round(m / 1440);
  return `${d} ${sklonujDny(d)}`;
}
/**
 * Shrnutí v okně Vypnout: „Mimo provoz hned, na 2 h (do 18:30). Pak se to samo zapne.“
 * U běžící odstávky (zacatek už byl): „Mimo provoz ještě 2 h (do 18:30). Pak se to samo zapne.“
 */
export function shrnutiOdstavky({ zacatek, konec = null }, ted = new Date(), { bezi = null } = {}) {
  const t = +new Date(ted);
  const z = msOdstavky(zacatek);
  bezi ??= z < t - MIN_MS;
  const zac = bezi ? 'Mimo provoz' : z <= t + MIN_MS ? 'Mimo provoz hned,'
    : `Mimo provoz ${kdyOdstavky(zacatek, ted).replace(/ (\d+:\d+)$/, ' od $1')} (za ${delkaOdstavky(z - t)}),`;
  if (!konec) return `${zac} do odvolání – zapneš ručně.`;
  return `${zac} ${bezi ? 'ještě' : 'na'} ${delkaOdstavky(msOdstavky(konec) - Math.max(z, t))} (${doKdyOdstavky(konec, ted)}). Pak se to samo zapne.`;
}

// ---------- Česky ----------
export function sklonujDny(n) {
  const a = Math.abs(n);
  return a === 1 ? 'den' : a >= 2 && a <= 4 ? 'dny' : 'dní';
}
export function formatZbyva(dni) {
  if (dni == null) return '';
  if (dni < 0) return `${-dni} ${sklonujDny(dni)} po termínu`;
  if (dni === 0) return 'dnes';
  if (dni === 1) return 'zítra';
  return `za ${dni} ${sklonujDny(dni)}`;
}
export function formatPred(dni) {
  if (dni == null) return 'zatím nikdy';
  if (dni <= 0) return 'dnes';
  if (dni === 1) return 'včera';
  if (dni < 60) return `před ${dni} dny`;
  return `před ${Math.round(dni / 30.4)} měsíci`;
}
export function formatDatum(iso, sRokem = false) {
  if (!iso) return '';
  const [r, m, d] = iso.slice(0, 10).split('-').map(Number);
  return sRokem ? `${d}. ${m}. ${r}` : `${d}. ${m}.`;
}
export function formatCas(ts) {
  if (!ts) return '';
  return new Intl.DateTimeFormat('cs-CZ', { timeZone: 'Europe/Prague', hour: 'numeric', minute: '2-digit' }).format(new Date(ts));
}
export function formatHodiny(minut) {
  // Zaokrouhluje se celek, ne jen zbytek minut – jinak z 239,6 min vyšlo „3 h 60 min“ (23. 12. 2026).
  const celkem = Math.round(Math.abs(Number(minut) || 0));
  return `${minut < 0 && celkem ? '−' : ''}${Math.floor(celkem / 60)} h ${String(celkem % 60).padStart(2, '0')} min`;
}
export function formatKc(n) {
  return n == null ? '–' : `${new Intl.NumberFormat('cs-CZ').format(Math.round(n))} Kč`;
}
const DNY = ['', 'pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota', 'neděle'];
export function nazevDne(iso) { return DNY[denVTydnu(iso)]; }
// „od čtvrtka“ – 2. pád dne v týdnu do vět typu „od … ještě chybí“.
const OD_DNE = ['', 'od pondělí', 'od úterý', 'od středy', 'od čtvrtka', 'od pátku', 'od soboty', 'od neděle'];
export function odDne(iso) { return OD_DNE[denVTydnu(iso)]; }

// ---------- Počasí (pocasi.json z ČHMÚ, viz scripts/pocasi.py) ----------
const RAD = Math.PI / 180;
const MYCKA = { lat: 50.2416, lon: 14.3293 };

/** Výška slunce nad obzorem ve stupních (zjednodušený astronomický výpočet, přesnost na desetiny stupně). */
export function vyskaSlunce(ts, { lat = MYCKA.lat, lon = MYCKA.lon } = {}) {
  const dny = new Date(ts).getTime() / DEN_MS - 10957.5; // dny od J2000.0
  const g = (357.529 + 0.98560028 * dny) * RAD;
  const delka = (280.459 + 0.98564736 * dny + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const sklon = (23.439 - 0.00000036 * dny) * RAD;
  const deklinace = Math.asin(Math.sin(sklon) * Math.sin(delka));
  const rektascenze = Math.atan2(Math.cos(sklon) * Math.sin(delka), Math.cos(delka));
  const hvezdnyCas = (18.697374558 + 24.06570982441908 * dny) % 24;
  const hodinovyUhel = (hvezdnyCas * 15 + lon) * RAD - rektascenze;
  const sirka = lat * RAD;
  return Math.asin(Math.sin(sirka) * Math.sin(deklinace) + Math.cos(sirka) * Math.cos(deklinace) * Math.cos(hodinovyUhel)) / RAD;
}
export const jeNoc = (ts) => vyskaSlunce(ts) < -0.8;

/** Popis hodiny slovy a obrázkem: srážky (déšť/sníh), jinak oblačnost; v noci měsíc místo slunce. */
export function popisHodiny(hod) {
  const noc = jeNoc(hod.cas);
  const mm = hod.srazky ?? 0;
  const mraky = hod.mraky;
  if (mm >= 0.1) {
    const snih = (hod.snih ?? 0) / mm;
    const slabe = mm < 0.5;
    if (snih >= 0.6) return { symbol: '🌨️', text: slabe ? 'slabé sněžení' : 'sněžení' };
    if (snih > 0.2) return { symbol: '🌨️', text: 'déšť se sněhem' };
    return { symbol: mraky != null && mraky < 60 && !noc ? '🌦️' : '🌧️', text: slabe ? 'slabý déšť' : 'déšť' };
  }
  if (mraky == null || mraky < 20) return { symbol: noc ? '🌙' : '☀️', text: 'jasno' };
  if (mraky < 50) return { symbol: noc ? '🌙' : '🌤️', text: 'skoro jasno' };
  if (mraky < 85) return { symbol: noc ? '☁️' : '⛅', text: 'oblačno' };
  return { symbol: '☁️', text: 'zataženo' };
}

/**
 * Naměřená teplota ze stanice ČHMÚ (pocasi.json → namereno), jen čerstvá (do 2,5 h): { stanice, km, cas, t } nebo null.
 * Na rozdíl od předpovědi a počasí z přehledu kamer (model Open-Meteo) je to skutečné měření, jen ne přímo na myčce.
 */
export function namerenoCerstve(p, ted = new Date()) {
  const n = p?.namereno;
  if (!n || !Number.isFinite(n.t) || !n.cas) return null;
  const stari = (ted.getTime() - Date.parse(n.cas)) / 60000;
  return stari >= -10 && stari <= 150 ? n : null;
}

/** Teplota na desetiny s pravým minusem (−0,4 °C) – pro naměřené hodnoty. */
export function formatTeplotaPresne(t) {
  if (t == null || Number.isNaN(t)) return '–';
  const n = Math.round(t * 10) / 10;
  return `${n < 0 ? '−' : ''}${new Intl.NumberFormat('cs-CZ', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(Math.abs(n))} °C`;
}

/** Teplota zaokrouhlená na celé stupně s pravým minusem (−3°). */
export function formatTeplota(t) {
  if (t == null || Number.isNaN(t)) return '–';
  const n = Math.round(t);
  return `${n < 0 ? '−' : ''}${Math.abs(n)}°`;
}
export function formatMm(mm) {
  if (!mm) return '0 mm';
  return `${new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: mm < 10 ? 1 : 0 }).format(Math.max(0.1, mm))} mm`;
}

/**
 * Co ukázat na kartě: hodiny od teď na 24 h dopředu, souhrn, platné texty a výstrahy.
 * Vrací null, když předpověď chybí nebo je celá v minulosti.
 */
export function pocasiNa24h(p, ted = new Date()) {
  if (!p) return null;
  const t = ted.getTime();
  const hodiny = (p.hodiny || []).filter((h) => Date.parse(h.cas) >= t - 30 * 60000).slice(0, 25);
  const texty = (p.text || []).filter((x) => Date.parse(x.do) > t).sort((a, b) => (a.od < b.od ? -1 : 1));
  const vystrahy = (p.vystrahy || []).filter((v) => (!v.do || Date.parse(v.do) > t) && (!v.od || Date.parse(v.od) < t + DEN_MS));
  if (!hodiny.length && !texty.length) return null;
  let souhrn = null;
  if (hodiny.length) {
    const s = { min: hodiny[0], max: hodiny[0], srazky: 0, snih: 0, vitr: 0, naraz: 0, mrazOd: null };
    for (const h of hodiny.slice(0, 24)) {
      if (h.t < s.min.t) s.min = h;
      if (h.t > s.max.t) s.max = h;
      s.srazky += h.srazky || 0;
      s.snih += h.snih || 0;
      s.vitr = Math.max(s.vitr, h.vitr || 0);
      s.naraz = Math.max(s.naraz, h.naraz || 0);
      if (s.mrazOd == null && h.t <= 0) s.mrazOd = h.cas;
    }
    souhrn = s;
  }
  const vytvoreno = Date.parse(p.vytvoreno);
  return {
    ted: hodiny[0] || null, hodiny, souhrn, texty, vystrahy,
    stariMin: Number.isNaN(vytvoreno) ? null : Math.round((t - vytvoreno) / 60000),
  };
}

// ---------- Provoz z kamer (MyckaCam /api/stav) ----------
const SLOVA_BOXU = { prazdno: 'volno', nejisto: 'nejisté', vypadek: 'bez signálu' };
const VOZIDLA = { osobni: 'auto', dodavka: 'dodávka', kamion: 'kamion' };

/** Stav boxu slovy jako na přehledu kamer: volno / auto / dodávka / nejisté / bez signálu. */
export function stavBoxu(b) {
  if (b?.stav === 'auto') return { text: VOZIDLA[b.typ] || 'auto', trida: 'obsazeno' };
  return { text: SLOVA_BOXU[b?.stav] || 'bez dat', trida: b?.stav === 'prazdno' ? 'volno' : 'nejiste' };
}

/** Jak staré je poslední odečtení kamer (MyckaCam píše pražský čas bez pásma, např. 2026-11-29T00:49:46). */
export function stariOdectu(aktualizovano, ted = new Date()) {
  if (!aktualizovano) return null;
  const den = aktualizovano.slice(0, 10);
  const cas = aktualizovano.slice(11, 16);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(den) || !/^\d{2}:\d{2}$/.test(cas)) return null;
  const sekundy = Number(aktualizovano.slice(17, 19)) || 0;
  return Math.round((ted.getTime() - Date.parse(okamzikVPraze(den, cas)) - sekundy * 1000) / 60000);
}

// ---------- Hlášení závad od zákazníků (stejná pravidla jako nahlasit_zavadu v databázi) ----------
const bezMezer = (s) => String(s).toLowerCase().replace(/\s+/g, '');

/** Místo z hlášení zákazníka: „box2“, „Box 2“ nebo jen „2“ → id místa; jinak null (text zůstane v popisu). */
export function mistoZHlaseni(text, mista) {
  if (text == null || !String(text).trim()) return null;
  const t = bezMezer(text);
  const m = mista.find((x) => x.id.toLowerCase() === t || bezMezer(x.nazev) === t);
  if (m) return m.id;
  return /^\d+$/.test(t) ? mista.find((x) => x.id === `box${t}`)?.id ?? null : null;
}

/** Název závady z textu zákazníka: první řádek, nejvýš 80 znaků. */
export function nazevZHlaseni(popis) {
  const prvni = String(popis).trim().split('\n')[0].trim();
  return prvni.length > 80 ? `${prvni.slice(0, 79).trimEnd()}…` : prvni;
}

/**
 * Počasí z přehledu kamer (MyckaCam /api/stav → pocasi), jen čerstvé (do 3 h): { snezi, snih, teplota } nebo null.
 * Pozor: kamery nic neměří – MyckaCam bere počasí po hodinách z Open-Meteo (model pro Kralupy, ne stanice).
 */
export function pocasiZKamer(p, ted = new Date()) {
  if (!p || (p.cas && (stariOdectu(p.cas, ted) ?? 0) > 180)) return null;
  return { snezi: Boolean(p.snezi), snih: p.snih || 0, teplota: Number.isFinite(p.teplota) ? p.teplota : null };
}

// ---------- Posyp kvůli mrazu (Michal 6. 12.) ----------
// „Když bude naměřená teplota pod minus dva a níž a prognóza trend klesající s přihlédnutím na budoucí mráz (aby se
// za 2 hodiny nemělo zase razantně oteplovat), musí se sypat, když se přijde do práce a před odchodem z práce.“
export const POSYP_MEZ = -2;          // °C: naměřeno na stanici ČHMÚ (bez měření předpověď na teď) −2 °C a méně
export const POSYP_OKNO_H = 2;        // hodiny předpovědi dopředu, ve kterých se nesmí oteplit nad nulu
export const POSYP_ODLOZIT_MIN = 30;  // „Později“: za kolik minut se posyp připomene (i do telefonu)
export const POSYP_PRICHOD_H = 3;     // výzva „po příchodu“ jen do 3 hodin od prvního příchodu dne (pak až před odchodem)

/**
 * Platí pravidlo posypu? v = data z karty počasí: { namereno (čerstvé, stanice ČHMÚ), hodiny (předpověď od teď) };
 * kamery = pocasiZKamer(…) – teplota z modelu jen jako poslední záloha, když chybí měření i předpověď.
 * Vrací { treba, teplota, zdroj: 'namereno' | 'predpoved' | 'kamery', stanice, max, otepli, trend } nebo null (bez dat).
 * max = nejvyšší teplota předpovědi v příštích POSYP_OKNO_H hodinách; otepli = vyleze nad nulu (pak se nesype).
 */
export function pravidloPosypu(v, { kamery = null, ted = new Date() } = {}) {
  const t0 = ted.getTime();
  const hodiny = (v?.hodiny || []).filter((x) => Number.isFinite(x?.t) && Number.isFinite(Date.parse(x?.cas)));
  const nam = v?.namereno && Number.isFinite(v.namereno.t) ? v.namereno : null;
  const tedPredpoved = hodiny.find((x) => Math.abs(Date.parse(x.cas) - t0) <= 45 * 60000) || null;
  let teplota = null;
  let zdroj = null;
  if (nam) { teplota = nam.t; zdroj = 'namereno'; } else if (tedPredpoved) { teplota = tedPredpoved.t; zdroj = 'predpoved'; } else if (Number.isFinite(kamery?.teplota)) { teplota = kamery.teplota; zdroj = 'kamery'; }
  if (teplota == null) return null;
  const okno = hodiny.filter((x) => {
    const c = Date.parse(x.cas);
    return c > t0 - 30 * 60000 && c <= t0 + POSYP_OKNO_H * 3600000;
  });
  const max = okno.length ? Math.max(...okno.map((x) => x.t)) : null;
  const otepli = max != null && max > 0;
  return {
    treba: teplota <= POSYP_MEZ + 1e-9 && !otepli, teplota, zdroj, stanice: nam?.stanice || null, max, otepli,
    trend: Number.isFinite(nam?.zmena_1h) ? nam.zmena_1h : null,
  };
}

/** Pravidlo posypu jednou větou (karta, hláška, oznámení). */
export function popisPravidlaPosypu(pr) {
  if (!pr) return '';
  const kde = pr.zdroj === 'namereno' ? `naměřeno ${formatTeplotaPresne(pr.teplota)}` : `${formatTeplotaPresne(pr.teplota)} podle ${pr.zdroj === 'kamery' ? 'počasí z kamer' : 'předpovědi'}`;
  const dal = pr.max == null ? '' : pr.otepli ? `, do ${POSYP_OKNO_H} hodin se ale oteplí nad nulu` : `, do ${POSYP_OKNO_H} hodin se neoteplí`;
  return `Mrzne (${kde}${dal}).`;
}

/**
 * Je potřeba posypat? Když podle kamer sněží (napřed odhrnout, pak posypat – posyp platí 6 hodin), nebo když platí
 * pravidlo mrazu (pravidloPosypu) – to se sype dvakrát denně, po příchodu a před odchodem (výzvy v databázi, db/033).
 * Vrací { duvod: 'snezi' | 'mrzne', snih, mrzne, teplota, pravidlo } nebo null.
 */
export function posyp({ kamery = null, pravidlo = null } = {}) {
  const mrzne = Boolean(pravidlo?.treba);
  const teplota = pravidlo?.teplota ?? (Number.isFinite(kamery?.teplota) ? kamery.teplota : null);
  if (kamery?.snezi) return { duvod: 'snezi', snih: kamery.snih, mrzne, teplota, pravidlo };
  return mrzne ? { duvod: 'mrzne', snih: 0, mrzne, teplota, pravidlo } : null;
}

/**
 * Která výzva k posypu je teď na řadě (db/033)? dnes = posyp_dnes(): { sloty: { prichod, odchod }, prvni_prichod, ja_v_praci }.
 * Vrací { slot, vyzva, zalozit } – zalozit = výzva „po příchodu“ ještě není a appka ji má založit (platí pravidlo,
 * první příchod dne byl před méně než POSYP_PRICHOD_H hodinami a člověk je v práci); nebo null (nic).
 */
export function vyzvaPosypu({ dnes = null, pravidlo = null, ted = new Date() } = {}) {
  const sloty = dnes?.sloty || {};
  if (sloty.odchod?.stav === 'ceka') return { slot: 'odchod', vyzva: sloty.odchod, zalozit: false };
  if (sloty.prichod?.stav === 'ceka') return { slot: 'prichod', vyzva: sloty.prichod, zalozit: false };
  if (!sloty.prichod && pravidlo?.treba && dnes?.ja_v_praci && dnes.prvni_prichod
    && ted - new Date(dnes.prvni_prichod) < POSYP_PRICHOD_H * 3600000) {
    return { slot: 'prichod', vyzva: null, zalozit: true };
  }
  return null;
}

/** Je výzva odložená („Později“)? Vrací čas, do kdy, nebo null. */
export function odlozenoDo(vyzva, ted = new Date()) {
  const t = vyzva?.odlozeno_do ? new Date(vyzva.odlozeno_do) : null;
  return t && t > ted ? t : null;
}

// ---------- Kontrola panelu robotem (Michal 7. 12.: „potřeboval bych nastavování, po jakém intervalu“) ----------
// Stejná mřížka jako v databázi (db/035 robot_kontrola_plan): od 0:07 každých N minut, pražský čas.
export const INTERVALY_KONTROLY = [5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 360];   // 5 min s hlídačem (db/038)
const SLOVY_INTERVAL = {
  30: 'každou půlhodinu', 60: 'každou hodinu', 90: 'každou hodinu a půl', 120: 'každé 2 hodiny', 180: 'každé 3 hodiny',
  240: 'každé 4 hodiny', 360: 'každých 6 hodin',
};
/** „každých 15 minut“, „každou půlhodinu“, „každé 2 hodiny“ (neznámá hodnota = výchozích 30 minut jako v databázi). */
export function textIntervalu(min) {
  const m = INTERVALY_KONTROLY.includes(Number(min)) ? Number(min) : 30;
  return SLOVY_INTERVAL[m] || `každých ${m} minut`;
}
/** Kdy podle mřížky přijde další kontrola (Date), nejdřív teď. Kontrola začne, jen když nikdo není v práci. */
export function dalsiKontrola(interval, ted = new Date()) {
  const n = INTERVALY_KONTROLY.includes(Number(interval)) ? Number(interval) : 30;
  const [hod, min] = hodinyVPrazeKontrola.format(ted).split(':').map(Number);
  const nyni = hod * 60 + min;
  const dalsi = 7 + Math.ceil((nyni - 7) / n) * n;   // minuta dne (může přetéct přes půlnoc)
  const zaklad = new Date(ted.getTime() - (ted.getSeconds() * 1000 + ted.getMilliseconds()));
  return new Date(zaklad.getTime() + (dalsi - nyni) * 60000);
}
/**
 * Data modemu (Michal 15. 12.): kolik MB by pravidelná kontrola protáhla modemem za 30 dní. data = robot_data měsíců
 * ({ bajtu, spojeni }), ze kterých se vezme skutečný průměr na jedno otevření panelu; bez měření se počítá 3 MB.
 * Vrátí { naJedno, zaMesic, zmereno }.
 */
export function dataKontrol(interval, data = []) {
  const n = INTERVALY_KONTROLY.includes(Number(interval)) ? Number(interval) : 30;
  const [b, k] = (data || []).filter(Boolean).reduce(([x, y], d) => [x + Number(d.bajtu || 0), y + Number(d.spojeni || 0)], [0, 0]);
  const zmereno = k >= 3 && b > 0;
  const naJedno = zmereno ? b / k / 1e6 : 3;
  return { naJedno, zmereno, zaMesic: naJedno * ((30 * 24 * 60) / n) };
}
const hodinyVPrazeKontrola = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Prague', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

// ---------- Připojování k panelu (Michal 15. 12.: „Potřebuji mít vypínací a zapínací všechny připojování k panelu u sebe“) ----------
// Všechno, co se z appky samo nebo na tlačítko připojuje k panelu myčky. klic = nastavení, vychozi = když v databázi není
// (stejně v db/055, ve funkci panel-bot a u robota, který se před každým připojením zeptá).
export const PRIPOJENI_PANELU = [
  { klic: 'robot_kontrola', vychozi: false, ikona: '🚨', nazev: 'Kontrola chyb' },
  { klic: 'robot_motohodiny', vychozi: true, ikona: '⏱️', nazev: 'Motohodiny večer' },
  { klic: 'robot_ekonomika', vychozi: true, ikona: '💰', nazev: 'Tržby na konci měsíce' },
  { klic: 'robot_rucne', vychozi: true, ikona: '👆', nazev: 'Na tlačítko' },
];
/** Co je teď zapnuté: { robot_kontrola: true/false, … }. */
export function stavPripojeni(nastaveni) {
  return Object.fromEntries(PRIPOJENI_PANELU.map((p) => [p.klic, nastaveni?.[p.klic] == null ? p.vychozi : nastaveni[p.klic] === true]));
}
/** Smí se robot připojit, když ho někdo spustí tlačítkem (nebo AI)? */
export const smiNaTlacitko = (nastaveni) => stavPripojeni(nastaveni).robot_rucne;
/**
 * Vypnout nebo zapnout všechno najednou: co se má uložit do nastavení. Při vypnutí se zapamatuje, co bylo zapnuté
 * (robot_predtim), a zapnutí vrátí přesně to; když není co vracet, zapne se všechno kromě pravidelné kontroly (bere nejvíc dat).
 */
export function zmenaVsechPripojeni(nastaveni, zapnout) {
  const ted = stavPripojeni(nastaveni);
  if (!zapnout) return { ...(Object.values(ted).some(Boolean) ? { robot_predtim: ted } : {}), ...Object.fromEntries(PRIPOJENI_PANELU.map((p) => [p.klic, false])) };
  const predtim = nastaveni?.robot_predtim;
  const vratit = predtim && PRIPOJENI_PANELU.some((p) => predtim[p.klic] === true) ? predtim : Object.fromEntries(PRIPOJENI_PANELU.map((p) => [p.klic, p.vychozi]));
  return Object.fromEntries(PRIPOJENI_PANELU.map((p) => [p.klic, vratit[p.klic] === true]));
}

// ---------- Noční klid (Michal 30. 11.: hlášky nesmí v noci vyskakovat nahlas) ----------
const hodinyVPraze = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Prague', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/** Je teď noční klid? klid = { od: '20:00', do: '07:00' } (přes půlnoc i v rámci dne); stejné od a do = klid vypnutý. */
export function jeNocniKlid(klid, ted = new Date()) {
  const ok = (t) => /^\d{2}:\d{2}$/.test(String(t || ''));
  if (!ok(klid?.od) || !ok(klid?.do) || klid.od === klid.do) return false;
  const hm = hodinyVPraze.format(ted);
  return klid.od < klid.do ? hm >= klid.od && hm < klid.do : hm >= klid.od || hm < klid.do;
}

// ---------- Posyp (sníh a mráz) ----------
export const POSYP_PLATI_H = 6;   // jeden posyp platí 6 hodin, pak se při sněžení nebo mrazu hlásí znovu
// Odhrnutý sníh (Michal 30. 11.: když padá sníh, hodit hlášku, že se musí odhrnout) platí 3 hodiny –
// když pořád sněží, napadne další a appka se ozve znovu.
export const ODHRNUTI_PLATI_H = 3;
/** Zápis v tabulce posyp je odhrnutí sněhu (druh 'odhrnuti'); ostatní (i staré bez druhu) jsou posypy. */
export const jeOdhrnuti = (z) => z?.druh === 'odhrnuti';

/**
 * Je posypáno (odhrnuto)? Poslední ťuknutí platí `platiH` hodin (posyp 6, odhrnutí sněhu 3).
 * Vrací i dnešní zápisy (kdo a v kolik).
 */
export function stavPosypu({ potreba = false, posypy = [], ted = new Date(), platiH = POSYP_PLATI_H } = {}) {
  const serazene = [...posypy].sort((a, b) => (a.kdy < b.kdy ? 1 : -1));
  const posledni = serazene[0] || null;
  const platnyDo = posledni ? new Date(Date.parse(posledni.kdy) + platiH * 3600000) : null;
  const dnes = dnesISO(ted);
  return {
    potreba: Boolean(potreba),
    hotovo: Boolean(platnyDo && platnyDo > ted),
    posledni,
    platnyDo,
    dnesni: serazene.filter((p) => dnesISO(new Date(p.kdy)) === dnes),
  };
}

// ---------- Ředění RIMu nemrznoucí směsí (Notion, 14. 11. 2026) ----------
// Kanystr 25 l = 3 l MA-FRA Power Wheel + 2 l Ehrle CW WheelCleaner + 20 l vody; v zimě část vody nahradí koncentrát −80.
// Index = noční minimum bez znaménka (0 … 30 °C), hodnota = litry koncentrátu −80 na kanystr 25 l.
export const RIM_KONCENTRAT = [0.4, 0.9, 1.5, 2, 2.7, 3.3, 4, 4.5, 5, 5.3, 5.5, 5.8, 6, 6.3, 6.7, 7, 7.2, 7.3, 7.5, 7.7,
  7.8, 8, 8.3, 8.7, 9, 9.2, 9.3, 9.5, 9.7, 9.8, 10];
export const RIM_KANYSTR = 25;
export const RIM_SUD = 120;
const des = (x) => Math.round(x * 10) / 10;

/** Řádek tabulky pro noční minimum: nejbližší chladnější celý stupeň (−4,3 °C → do −5 °C). Striktně z tabulky, bez rezervy. */
export function radekRim(minTeplota) {
  const t = Math.max(-30, Math.min(0, Math.floor((Number(minTeplota) || 0) + 1e-9)));
  const koncentrat = RIM_KONCENTRAT[-t];
  return { teplota: t, koncentrat, voda: des(20 - koncentrat), podil: koncentrat / RIM_KANYSTR, sud: des((koncentrat * RIM_SUD) / RIM_KANYSTR) };
}

/** Kolik koncentrátu přilít do už namíchaného sudu, aby ho ve směsi byl daný podíl (přilitím objem přibude). */
export function pridatDoSudu({ objem, koncentrat = 0, podil }) {
  if (!(objem > 0) || !(podil > 0) || podil >= 1) return 0;
  return Math.max(0, des((podil * objem - koncentrat) / (1 - podil)));
}

/**
 * Nemrzka podle předpovědi ČHMÚ na 24 h (stejné okno jako karta počasí): nejnižší teplota → řádek tabulky.
 * Striktně z tabulky – jasná noc, celodenní mráz ani vítr řádek neposouvají (Michal 29. 11. 2026). Vrací { min, radek } nebo null.
 */
export function rimZPredpovedi(p, ted = new Date()) {
  const v = pocasiNa24h(p, ted);
  if (!v?.souhrn) return null;
  const { min } = v.souhrn;
  return { min, radek: radekRim(min.t) };
}

/** Do kolika stupňů směs s daným podílem koncentrátu vydrží (podle tabulky). null = ani na 0 °C. */
export function ochranaRim(podil) {
  let t = null;
  RIM_KONCENTRAT.forEach((k, i) => { if (k / RIM_KANYSTR <= podil + 1e-9) t = -i; });
  return t;
}

// ---------- Sklad dílů ----------
/** Cena za jednotku: u dílu, jinak z preferované (nebo nejlevnější) nabídky. */
export function cenaDilu(d) {
  if (d?.cena_kc != null) return Number(d.cena_kc);
  const s = (d?.nabidky || []).filter((n) => n.cena_kc != null)
    .map((n) => ({ ...n, zaJednotku: Number(n.cena_kc) / (Number(n.baleni) || 1) }))
    .sort((a, b) => (Number(Boolean(b.preferovana)) - Number(Boolean(a.preferovana))) || (a.zaJednotku - b.zaJednotku));
  return s.length ? Math.round(s[0].zaJednotku) : null;
}

/** Stav zásoby: došlo / dochází (pod minimem) / ok. */
export function zasobaDilu(d) {
  const skladem = Number(d?.skladem) || 0;
  const min = d?.min_zasoba == null ? null : Number(d.min_zasoba);
  if (min != null && min > 0 && skladem < min) return skladem <= 0 ? 'doslo' : 'dochazi';
  return skladem <= 0 ? 'neni' : 'ok';
}

/** Kolik koupit, aby byl díl zase nad minimem (aspoň 1). */
export function doplnitDil(d) {
  const min = Number(d?.min_zasoba) || 0;
  return Math.max(1, min * 2 - (Number(d?.skladem) || 0));
}

/** Text pro hledání: bez diakritiky a malými písmeny („Čištění“ najde i „cisteni“). */
export const bezDiakritiky = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// ---------- Hledání v celé appce (Michal 2. 12.) ----------
// Servisní kniha se načítá celá (stovky řádků), aby šla vyfiltrovat celá údržba jednoho boxu nebo vysavače.
export const LIMIT_KNIHY = 1000;

/** Text, ve kterém se hledá: bez diakritiky, „Box 3“ = „box3“, „Vysavač 2“ = „vysavac2“. */
export const textHledani = (s) => bezDiakritiky(s).replace(/([a-z])\s+(\d)/g, '$1$2').replace(/\s+/g, ' ');

/** Slova dotazu bez koncovek (od 5 písmen), ať „sítko“ najde i „sítka“ a „výměna“ i „výměny“. */
export function slovaHledani(dotaz) {
  return textHledani(dotaz).split(/[\s,.;:/()–-]+/).filter(Boolean)
    .map((w) => (w.length >= 5 ? w.replace(/[aeiouy]+$/, '') : w));
}

/**
 * Odpovídá položka dotazu? Vrací skóre (0 = ne): každé slovo dotazu musí být v textu;
 * víc bodů, když jsou slova přímo v názvu a když jimi začíná slovo názvu.
 */
export function skoreHledani(slova, { nazev = '', text = '' }) {
  if (!slova.length) return 0;
  const n = textHledani(nazev);
  const vse = `${n} ${textHledani(text)}`;
  if (!slova.every((w) => vse.includes(w))) return 0;
  let skore = 1;
  for (const w of slova) {
    if (n.includes(w)) skore += 2;
    if (n.startsWith(w) || n.includes(` ${w}`)) skore += 1;
  }
  return skore;
}

/** Záznam servisní knihy patří k místu: 'vse', druh ('box', 'vys', 'mycka') nebo konkrétní místo ('box3', 'vys2'). */
export function zaznamProMisto(z, misto) {
  if (!misto || misto === 'vse') return true;
  const mista = z.mista || [];
  return /\d$/.test(misto) ? mista.includes(misto) : mista.some((m) => m.startsWith(misto));
}

// ---------- Kalendář: směny, akce a servis ----------
const minutyCasu = (t) => (t ? Number(String(t).slice(0, 2)) * 60 + Number(String(t).slice(3, 5)) : null);
/** „7–11“, „7:30–15“ (časy z databáze jsou „07:00:00“). */
export function formatRozsah(od, do_) {
  const f = (t) => { const [hh, mm] = String(t).split(':'); return mm === '00' ? String(Number(hh)) : `${Number(hh)}:${mm}`; };
  if (!od) return '';
  return do_ ? `${f(od)}–${f(do_)}` : f(od);
}
/** Délka směny v minutách. */
export const minutySmeny = (s) => Math.max(0, minutyCasu(s.konec) - minutyCasu(s.zacatek));
/** Sedm dní týdne (po–ne), do kterého patří daný den. */
export function dnyTydne(den) {
  const po = pondeliTydne(den);
  return Array.from({ length: 7 }, (_, i) => pridejDny(po, i));
}

/**
 * Je naplánovaný servis hotový? Ano, když se úkon zapsal do servisní knihy v den naplánování nebo později,
 * a to na všech jeho místech. Nic se neodškrtává ručně. Vrací poslední záznam (kdy a kdo) nebo null.
 */
export function hotovyServis(akce, posledni) {
  if (!akce?.plan_id) return null;
  const od = dnesISO(new Date(akce.zalozeno || Date.now()));
  const mista = akce.mista?.length ? akce.mista : null;
  const zapsane = posledni.filter((p) => p.plan_id === akce.plan_id && p.datum >= od && (!mista || mista.includes(p.misto_id)));
  const hotovo = mista ? mista.every((m) => zapsane.some((p) => p.misto_id === m)) : zapsane.length > 0;
  return hotovo ? zapsane.reduce((a, p) => (p.datum > a.datum ? p : a)) : null;
}

/**
 * Kalendář po dnech: směny, akce, naplánovaný servis, termíny servisu spočítané z plánů a zapsané úkony.
 * - Termín servisu se ukáže v den, kdy je na řadě (po termínu dnes); naplánovaný (a ještě nehotový) servis ho nahradí.
 * - Akce se berou ze širšího okna, aby naplánovaný servis schoval termín i v jiném týdnu.
 * Vrací [{ den, smeny, polozky }], položka má druh 'akce' | 'servis' | 'termin' | 'zaznam'.
 */
export function kalendarDni({ dny, dnes, smeny = [], akce = [], stavy = [], posledni = [], zaznamy = [], plany = [] }) {
  const naplanovano = new Set();
  const polozky = [];
  for (const a of akce) {
    if (!a.plan_id) { polozky.push({ druh: 'akce', den: a.den, cas: a.zacatek, akce: a }); continue; }
    const hotovo = hotovyServis(a, posledni);
    const mista = a.mista?.length ? a.mista : plany.find((p) => p.id === a.plan_id)?.mista || [];
    if (!hotovo) mista.forEach((m) => naplanovano.add(`${a.plan_id}|${m}`));
    const termin = stavy.filter((s) => s.plan.id === a.plan_id && mista.includes(s.misto_id) && s.zbyvaDni != null)
      .reduce((min, s) => (min == null || s.zbyvaDni < min ? s.zbyvaDni : min), null);
    polozky.push({ druh: 'servis', den: a.den, cas: a.zacatek, akce: a, hotovo, mista,
      terminDen: termin == null ? null : pridejDny(dnes, termin) });
  }
  const terminy = new Map();
  for (const s of stavy) {
    if (s.zbyvaDni == null || !['po_terminu', 'blizi_se', 'ok'].includes(s.stav)) continue;
    if (naplanovano.has(`${s.plan.id}|${s.misto_id}`)) continue;
    const den = s.zbyvaDni < 0 ? dnes : pridejDny(dnes, s.zbyvaDni);
    const k = `${s.plan.id}|${den}`;
    if (!terminy.has(k)) terminy.set(k, { druh: 'termin', den, plan: s.plan, stavy: [] });
    terminy.get(k).stavy.push(s);
  }
  for (const t of terminy.values()) {
    t.stavy.sort((a, b) => a.zbyvaDni - b.zbyvaDni);
    t.mista = t.stavy.map((s) => s.misto_id);
    t.zbyvaDni = t.stavy[0].zbyvaDni;
    polozky.push(t);
  }
  const hotoveZaznamy = new Set(polozky.filter((p) => p.druh === 'servis' && p.hotovo).map((p) => `${p.den}|${p.hotovo.zaznam_id}`));
  for (const z of zaznamy) {
    if (z.datum > dnes || hotoveZaznamy.has(`${z.datum}|${z.id}`)) continue;
    polozky.push({ druh: 'zaznam', den: z.datum, zaznam: z });
  }
  const PORADI = { akce: 0, servis: 0, termin: 1, zaznam: 2 };
  return dny.map((den) => ({
    den,
    smeny: smeny.filter((s) => s.den === den).sort((a, b) => (a.zacatek < b.zacatek ? -1 : a.zacatek > b.zacatek ? 1 : 0)),
    polozky: polozky.filter((p) => p.den === den).sort((a, b) => (PORADI[a.druh] - PORADI[b.druh])
      || ((a.cas ? minutyCasu(a.cas) : 9999) - (b.cas ? minutyCasu(b.cas) : 9999))
      || ((a.zbyvaDni ?? 0) - (b.zbyvaDni ?? 0))),
  }));
}

// ---------- Tržby (jen správce): přesný výpočet v celých korunách ----------
// Stejné oddíly a vzorce jako Michalův Excel „Tržby myčka“, opravené:
//  - bankovky celkem počítají i 5000 Kč, „vysavače cash“ je ze spočítaných mincí (nebo z počítadla, když se vyplní),
//  - mince, které šly z trezoru do kasy nebo do měničky, se odečítají (píšou se kladně),
//  - jen celá čísla; když něco nejde přečíst, výpočet se neuloží a pole se ukáže.
export const TRZBY_BANKOVKY = [100, 200, 500, 1000, 2000, 5000];
export const TRZBY_MINCE = [10, 20, 50];
export const TRZBY_DROBNE = [100, 200, 500];
export const DRUHY_VYDAJU = [['vratky', 'Vratky zákazníkům'], ['rezie', 'Režie'], ['obsluha', 'Obsluha'], ['pokladnicky', 'Doplnění pokladniček'], ['mimoradne', 'Mimořádné výdaje']];
export const NAZVY_MESICU = ['leden', 'únor', 'březen', 'duben', 'květen', 'červen', 'červenec', 'srpen', 'září', 'říjen', 'listopad', 'prosinec'];
const MAX_CISLO = 100_000_000;   // víc v jednom políčku je skoro jistě překlep

/**
 * Číslo z políčka tak, jak ho Michal psal do Excelu: „47+4+44+22+125“ (i s „=“ a mezerami).
 * Jen celá čísla; se znaménkem jen tam, kde to dává smysl (zaporne). Vrací { hodnota, casti, chyba }.
 */
export function cteniCisla(text, { zaporne = false } = {}) {
  const s = String(text ?? '').replace(/[\s ]/g, '').replace(/[−–]/g, '-').replace(/^=/, '');
  if (!s) return { hodnota: 0, casti: [], chyba: null };
  if (!(zaporne ? /^[+-]?\d+([+-]\d+)*$/ : /^\d+(\+\d+)*$/).test(s)) {
    let chyba = zaporne ? 'Jen celá čísla spojená + nebo −.' : 'Jen celá čísla spojená +, třeba 47+4+44.';
    if (/\d[.,]\d/.test(s)) chyba = 'Jen celá čísla – bez desetin a bez teček.';
    else if (!zaporne && /-/.test(s)) chyba = 'Bez mínusu – odečte se samo.';
    return { hodnota: 0, casti: [], chyba };
  }
  const casti = s.match(/[+-]?\d+/g).map(Number);
  if (casti.some((c) => Math.abs(c) > MAX_CISLO)) return { hodnota: 0, casti: [], chyba: 'Moc velké číslo – překlep?' };
  return { hodnota: casti.reduce((a, c) => a + c, 0), casti, chyba: null };
}

/**
 * Výpočet jednoho měsíce. vstup je jako v databázi (texty z políček). Všechny částky jsou celé koruny.
 * Vrací výsledky po oddílech, celkové součty, chyby (výpočet neplatí) a varování (zkontrolovat).
 */
export function vypocetTrzby(vstup = {}, moznosti = {}) {
  vstup = vstup || {};
  const chyby = [];
  const varovani = [];
  const cti = (pole, text, moznosti) => {
    const r = cteniCisla(text, moznosti);
    if (r.chyba) chyby.push({ pole, text: r.chyba });
    return r.hodnota;
  };
  const soucet = (radky) => radky.reduce((a, r) => a + r.soucet, 0);

  const bankovky = TRZBY_BANKOVKY.map((n) => {
    const kusu = cti(`bankovky.${n}`, vstup.bankovky?.[n]);
    return { nominal: n, kusu, soucet: n * kusu };
  });
  const trezor = TRZBY_MINCE.map((n) => {
    const t = vstup.trezor?.[n] || {};
    const pocet = cti(`trezor.${n}.pocet`, t.pocet);
    const kasa = cti(`trezor.${n}.kasa`, t.kasa);
    const menicka = cti(`trezor.${n}.menicka`, t.menicka);
    const konecny = pocet - kasa - menicka;
    if (konecny < 0) {
      varovani.push({ pole: `trezor.${n}`, text: `Trezor ${n} Kč: do kasy a měničky šlo o ${-konecny} ks víc, než se vybralo – mince z minulého měsíce?` });
    }
    return { nominal: n, pocet, kasa, menicka, konecny, soucet: n * konecny };
  });
  const vysavace = TRZBY_MINCE.map((n) => {
    const t = vstup.vysavace?.[n] || {};
    const pocet = cti(`vysavace.${n}.pocet`, t.pocet);
    const kasa = cti(`vysavace.${n}.kasa`, t.kasa);
    const konecny = pocet - kasa;
    if (konecny < 0) varovani.push({ pole: `vysavace.${n}`, text: `Vysavače ${n} Kč: do měničky a kasy šlo o ${-konecny} ks víc, než se vybralo.` });
    return { nominal: n, pocet, kasa, konecny, soucet: n * konecny };
  });
  const drobne = TRZBY_DROBNE.map((n) => {
    const t = vstup.drobne?.[n] || {};
    const kasa = cti(`drobne.${n}.kasa`, t.kasa);
    const trezor_ = cti(`drobne.${n}.trezor`, t.trezor);
    const vys = cti(`drobne.${n}.vysavace`, t.vysavace);
    const poskozene = cti(`drobne.${n}.poskozene`, t.poskozene);
    const kusu = kasa + trezor_ + vys + poskozene;
    return { nominal: n, kasa, trezor: trezor_, vysavace: vys, poskozene, kusu, soucet: n * kusu };
  });
  const terminal = cti('terminal', vstup.terminal);

  const menickaCelkem = soucet(bankovky);
  const trezorCelkem = soucet(trezor);
  const vysavaceCelkem = soucet(vysavace);
  const drobneCelkem = soucet(drobne);
  const minceCelkem = trezorCelkem + vysavaceCelkem + drobneCelkem;
  const trzbaCelkem = menickaCelkem + trezorCelkem + vysavaceCelkem + drobneCelkem + terminal;

  // Výdaje měsíce: ze sekce Náklady (když je appka předá), jinak staré výdaje vepsané přímo ve výčetce (Excel).
  const zNakladu = Array.isArray(moznosti.naklady);
  const polozky = (zNakladu ? moznosti.naklady : (vstup.vydaje || [])).map((v, i) => ({
    id: v.id || null,
    druh: DRUHY_VYDAJU.some(([k]) => k === v.druh) ? v.druh : 'mimoradne',
    popis: v.popis || '', datum: v.datum || null, komu: v.komu || '',
    zeSvych: Boolean(v.ze_svych), proplaceno: v.proplaceno || null,
    castka: cti(zNakladu ? `naklad.${v.id || i}` : `vydaje.${i}`, v.castka),
  }));
  const podleDruhu = Object.fromEntries(DRUHY_VYDAJU.map(([k]) => [k, polozky.filter((p) => p.druh === k).reduce((a, p) => a + p.castka, 0)]));
  const vydajeCelkem = polozky.reduce((a, p) => a + p.castka, 0);

  const p = vstup.pocitadla || {};
  const cash = cti('pocitadla.cash', p.cash);
  const karty = cti('pocitadla.karty', p.karty);
  const vysavaceKarty = cti('pocitadla.vysavace_karty', p.vysavace_karty);
  const flotily = cti('pocitadla.flotily', p.flotily);
  // Vysavače cash: když není vyplněné počítadlo, platí spočítané mince z vysavačů (jako =E25 v Excelu).
  const vysavaceCashVyplneno = String(p.vysavace_cash ?? '').trim() !== '';
  const vysavaceCash = vysavaceCashVyplneno ? cti('pocitadla.vysavace_cash', p.vysavace_cash) : vysavaceCelkem;
  if (vysavaceCashVyplneno && vysavaceCash !== vysavaceCelkem) {
    varovani.push({ pole: 'pocitadla.vysavace_cash',
      text: `Vysavače cash: počítadlo ${vysavaceCash} Kč, spočítané mince ${vysavaceCelkem} Kč (rozdíl ${vysavaceCash - vysavaceCelkem} Kč).` });
  }
  const pocitadla = {
    cash, karty, mycka: cash + karty, vysavaceCash, vysavaceCashZMinci: !vysavaceCashVyplneno, vysavaceKarty, flotily,
    celkem: cash + karty + vysavaceCash + vysavaceKarty + flotily,
  };

  const kasa = (k) => {
    const x = vstup.kasy?.[k] || {};
    return {
      soucet: cti(`kasy.${k}.soucet`, x.soucet), utraty: cti(`kasy.${k}.utraty`, x.utraty),
      chybelo: cti(`kasy.${k}.chybelo`, x.chybelo, { zaporne: true }),
    };
  };
  const kasy = { kasa1: kasa('kasa1'), kasa2: kasa('kasa2') };
  kasy.celkem = kasy.kasa1.soucet + kasy.kasa2.soucet;
  const zasobniky = [20, 50].map((n) => {
    const kusu = cti(`zasobniky.${n}`, vstup.zasobniky?.[n]);
    return { nominal: n, kusu, soucet: n * kusu };
  });

  return {
    bankovky, trezor, vysavace, drobne, terminal,
    menickaCelkem, bankovkyCelkem: menickaCelkem, trezorCelkem, vysavaceCelkem, drobneCelkem, minceCelkem, trzbaCelkem,
    vydaje: { polozky, ...podleDruhu, celkem: vydajeCelkem },
    poVydajich: trzbaCelkem - vydajeCelkem,
    pocitadla, kasy, zasobniky: { radky: zasobniky, celkem: soucet(zasobniky) },
    chyby, varovani,
  };
}

/**
 * Rok po měsících: [{ mesic, vypocet | null }] a součty za rok (jen měsíce bez chyb).
 * naklady (volitelné) = všechny náklady roku ze sekce Náklady; každý měsíc pak počítá výdaje z nich.
 */
export function souhrnRokuTrzeb(radky, naklady = null) {
  const mesice = Array.from({ length: 12 }, (_, i) => {
    const r = radky.find((x) => Number(x.mesic) === i + 1);
    const moznosti = naklady ? { naklady: nakladyMesice(naklady, r?.rok, i + 1) } : {};
    return { mesic: i + 1, radek: r || null, vypocet: r ? vypocetTrzby(r.vstup, moznosti) : null };
  });
  const platne = mesice.filter((m) => m.vypocet && !m.vypocet.chyby.length);
  const secti = (f) => platne.reduce((a, m) => a + f(m.vypocet), 0);
  return {
    mesice,
    celkem: {
      menicka: secti((v) => v.menickaCelkem), mince: secti((v) => v.minceCelkem), trzba: secti((v) => v.trzbaCelkem),
      vydaje: secti((v) => v.vydaje.celkem), poVydajich: secti((v) => v.poVydajich),
      karty: secti((v) => v.pocitadla.karty), flotily: secti((v) => v.pocitadla.flotily), pocitadla: secti((v) => v.pocitadla.celkem),
      cash: secti((v) => v.pocitadla.cash), vysavaceCash: secti((v) => v.pocitadla.vysavaceCash), vysavaceKarty: secti((v) => v.pocitadla.vysavaceKarty),
    },
  };
}

// ---------- Náklady (jen správce): výplaty, nákupy a další výdaje, které se propíšou do výčetky měsíce ----------
// Druhy jsou stejné jako řádky VÝDAJE v Excelu (Obsluha, Režie, Mimořádné výdaje, Vratky zákazníkům),
// v appce se jmenují po lidsku. Každý náklad patří do jedné výčetky (rok + měsíc), datum je kdy se platilo.
export const DRUHY_NAKLADU = [
  { druh: 'obsluha', nazev: 'Výplata', ikona: '👷', napoveda: 'zaměstnanci z firemních peněz' },
  { druh: 'rezie', nazev: 'Nákup', ikona: '🛒', napoveda: 'materiál, chemie, drobnosti' },
  { druh: 'pokladnicky', nazev: 'Pokladnička', ikona: '👛', napoveda: 'doplnění pokladničky zaměstnanci' },
  { druh: 'mimoradne', nazev: 'Jiný náklad', ikona: '🧾', napoveda: 'opravy, služby, poplatky…' },
  { druh: 'vratky', nazev: 'Vratka zákazníkovi', ikona: '↩️', napoveda: 'peníze zpět zákazníkovi' },
];
export const druhNakladu = (druh) => DRUHY_NAKLADU.find((d) => d.druh === druh) || DRUHY_NAKLADU.find((d) => d.druh === 'mimoradne');

/** Náklady jedné výčetky (rok a měsíc, do kterého patří). */
export const nakladyMesice = (naklady, rok, mesic) =>
  (naklady || []).filter((n) => Number(n.rok) === Number(rok) && Number(n.mesic) === Number(mesic));

/** Co firma dluží Michalovi: náklady zaplacené z jeho peněz, které si ještě neproplatil. */
export function dluhFirmy(naklady) {
  const polozky = (naklady || []).filter((n) => n.ze_svych && !n.proplaceno)
    .map((n) => ({ ...n, castkaKc: cteniCisla(n.castka).hodnota }))
    .sort((a, b) => String(a.datum || '').localeCompare(String(b.datum || '')));
  return { polozky, celkem: polozky.reduce((a, n) => a + n.castkaKc, 0) };
}

// ---------- Rozdělení financí (jen správce) ----------
// Jako Michalova tabulka „Myčka rozdělení financí“: z „tržba minus náklad“ jde 15 % společníkům podle podílů.
// Tržba minus náklad = tržba podle počítadel − náklady měsíce ze sekce Náklady (rozhodnuto 29. 11. 2026),
// jde přepsat ručně s poznámkou (staré měsíce mají Michalova původní čísla). Z podílu jde ještě něco odečíst.
// Počítá se přesně v miliontinách koruny, na koruny se zaokrouhluje až výsledek – jako to ukáže tabulka.
export const VYCHOZI_ROZDELENI = { procento: '15', osoby: [] };
const MILION = 1_000_000n;
/** Kladné zaokrouhlení půlek nahoru, záporné dolů (jako tabulka). x a jednotka jsou BigInt. */
const zaokrouhliBig = (x, jednotka) => {
  const pul = jednotka / 2n;
  return x >= 0n ? (x + pul) / jednotka : -((-x + pul) / jednotka);
};

/** Procento „15“ nebo „26,6666“ (nejvýš 4 desetinná místa) → miliontiny (15 % = 150 000). */
export function cteniProcenta(text) {
  const s = String(text ?? '').replace(/[\s %]/g, '').replace(',', '.');
  if (!/^\d{1,3}(\.\d{1,4})?$/.test(s)) return { ppm: 0, chyba: 'Procento piš jako 15 nebo 26,6666.' };
  const [cele, des = ''] = s.split('.');
  const ppm = Number(cele) * 10_000 + Number(des.padEnd(4, '0'));
  if (ppm > 1_000_000) return { ppm: 0, chyba: 'Víc než 100 %.' };
  return { ppm, chyba: null };
}
/** Miliontiny jako procento k zobrazení: 266666 → „26,6666 %“. */
export const formatProcent = (ppm) => `${String(Number(ppm) / 10_000).replace('.', ',')} %`;

/**
 * Rozdělení jednoho měsíce. v = vypocetTrzby měsíce (s náklady), roz = vstup.rozdeleni ({ zaklad, odecet, poznamka }),
 * nastaveni = { procento: '15', osoby: [{ jmeno, podil: '10' }] }.
 * Vrací základ (pravidlo / ručně), podíl celkem (pot), podíly lidí v celých korunách a kontrolní součet jako tabulka.
 */
export function vypocetRozdeleni(v, roz = {}, nastaveni = VYCHOZI_ROZDELENI) {
  roz = roz || {};
  const chyby = [];
  const pravidlo = v && !v.chyby.length && v.pocitadla.celkem > 0 ? v.pocitadla.celkem - v.vydaje.celkem : null;
  const rucne = String(roz.zaklad ?? '').trim() !== '';
  let zaklad = pravidlo;
  if (rucne) {
    const x = cteniCisla(roz.zaklad, { zaporne: true });
    if (x.chyba) chyby.push({ pole: 'rozdeleni.zaklad', text: x.chyba });
    else zaklad = x.hodnota;
  }
  const od = cteniCisla(roz.odecet);
  if (od.chyba) chyby.push({ pole: 'rozdeleni.odecet', text: od.chyba });
  const odecet = od.chyba ? 0 : od.hodnota;
  const procento = cteniProcenta(nastaveni?.procento ?? '15');
  if (procento.chyba) chyby.push({ pole: 'procento', text: procento.chyba });
  const osoby = (nastaveni?.osoby || []).map((o, i) => {
    const p = cteniProcenta(o.podil);
    if (p.chyba) chyby.push({ pole: `osoby.${i}`, text: `${o.jmeno || 'Podíl'}: ${p.chyba}` });
    return { jmeno: o.jmeno, ppm: p.ppm };
  });
  const zaklad_ = { pravidlo, zaklad, rucne, odecet, procentoPpm: procento.ppm, poznamka: roz.poznamka || '', chyby };
  if (zaklad == null || chyby.length) {
    return { ...zaklad_, pot: null, podily: osoby.map((o) => ({ ...o, castka: null })), soucet: null, kontrolni: null, zbytek: null };
  }
  const potU = BigInt(zaklad) * BigInt(procento.ppm) - BigInt(odecet) * MILION;   // miliontiny koruny
  const pot = Number(zaokrouhliBig(potU, MILION));
  const podily = osoby.map((o) => ({ ...o, castka: Number(zaokrouhliBig(potU * BigInt(o.ppm), MILION * MILION)) }));
  const soucet = podily.reduce((a, p) => a + p.castka, 0);
  const kontrolni = Number(zaokrouhliBig(osoby.reduce((a, o) => a + potU * BigInt(o.ppm), 0n), MILION * MILION));
  return { ...zaklad_, pot, podily, soucet, kontrolni, zbytek: pot - soucet };
}

/** Rok rozdělení: měsíce a součty po lidech (jen měsíce, které jdou spočítat). */
export function souhrnRozdeleni(mesice, nastaveni = VYCHOZI_ROZDELENI) {
  const platne = mesice.filter((m) => m.rozdeleni?.pot != null);
  const osoby = (nastaveni?.osoby || []).map((o, i) => ({
    jmeno: o.jmeno, castka: platne.reduce((a, m) => a + (m.rozdeleni.podily[i]?.castka || 0), 0),
  }));
  return { osoby, pot: platne.reduce((a, m) => a + m.rozdeleni.pot, 0), mesicu: platne.length };
}

// ---------- Výčetka do banky: kusy × nominál (jako Michalova tabulka „Výčetka“) ----------
// Mince 5, 2 a 1 Kč se do banky nevozí (Michal 1. 12.); ve starších uložených výčetkách se ještě započítají.
export const VYCETKA_NOMINALY = [5000, 2000, 1000, 500, 200, 100, 50, 20, 10];
const VYCETKA_DRIVE = [5, 2, 1];
export function vypocetVycetky(kusy = {}) {
  const chyby = [];
  const nominaly = [...VYCETKA_NOMINALY, ...VYCETKA_DRIVE.filter((n) => String(kusy?.[n] ?? '').trim())];
  const radky = nominaly.map((n) => {
    const r = cteniCisla(kusy?.[n]);
    if (r.chyba) chyby.push({ pole: `vycetka.${n}`, text: r.chyba });
    return { nominal: n, kusu: r.hodnota, casti: r.casti, soucet: n * r.hodnota };
  });
  const bankovky = radky.filter((r) => r.nominal >= 100).reduce((a, r) => a + r.soucet, 0);
  const mince = radky.filter((r) => r.nominal < 100).reduce((a, r) => a + r.soucet, 0);
  return { radky, bankovky, mince, celkem: bankovky + mince, chyby };
}

// ---------- Bankovní účet Fio (Michal 1. 12.): výpis po měsících, příjmy, výdaje a zůstatek k dni ----------
// Pohyby a zůstatky stahuje funkce fio (ucet_pohyb, ucet_zustatek = zůstatek na konci každého staženého dne).
// Počítá se v haléřích (celá čísla), aby se součty nerozjely.
/** Haléře z částky z databáze (numeric přijde jako text nebo číslo). */
export const naHalere = (v) => Math.round(Number(v) * 100);
/** Částka v haléřích česky: „12 345 Kč“, „1 234,50 Kč“; se znaménkem „+1 234 Kč“ / „−500 Kč“. */
export function formatHalere(h, { znamenko = false } = {}) {
  if (h == null) return '–';
  const cislo = new Intl.NumberFormat('cs-CZ', { minimumFractionDigits: h % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(Math.abs(h) / 100);
  return `${h < 0 ? '−' : znamenko && h > 0 ? '+' : ''}${cislo} Kč`;
}
/** Poslední den měsíce („YYYY-MM-DD“). */
export function posledniDenMesice(rok, mesic) {
  return new Date(Date.UTC(rok, mesic, 0)).toISOString().slice(0, 10);
}

/** Zůstatek na konci dne v haléřích z řádků ucet_zustatek; null, když ten den stažený není. */
export function zustatekKDni(zustatky, den) {
  const z = (zustatky || []).find((x) => String(x.datum).slice(0, 10) === den);
  return z ? naHalere(z.zustatek) : null;
}

/**
 * Přehled účtu za rok: měsíce od nejnovějšího (příjmy, výdaje, saldo, počet pohybů, zůstatek na začátku a na konci,
 * jestli jsou pohyby celého měsíce stažené) a součet roku. Částky v haléřích.
 * Pohyby dne D jsou kompletní, když je známý zůstatek na konci D i D−1 (stáhly se spolu v jednom výpisu).
 * mesice: řádky ucet_mesic, zustatky: ucet_zustatek za rok (+ poslední den před rokem), stav: ucet_fio.
 */
export function prehledUctu({ rok, mesice = [], zustatky = [], stav = null, dnes }) {
  const zDne = new Map((zustatky || []).map((z) => [String(z.datum).slice(0, 10), naHalere(z.zustatek)]));
  const radky = new Map((mesice || []).map((m) => [String(m.mesic).slice(0, 7), m]));
  const stazenoDo = stav?.stazeno_do || null;
  const vysledek = [];
  for (let m = 12; m >= 1; m--) {
    const klic = `${rok}-${String(m).padStart(2, '0')}`;
    const prvni = `${klic}-01`;
    if (prvni > dnes) continue;
    const posledni = posledniDenMesice(rok, m);
    const konecObdobi = [posledni, dnes, stazenoDo].filter(Boolean).sort()[0];
    let dni = 0;
    let celych = 0;
    let stazenoOd = null;
    for (let d = prvni; d <= konecObdobi; d = pridejDny(d, 1)) {
      dni++;
      if (zDne.has(d) && zDne.has(pridejDny(d, -1))) {
        celych++;
        stazenoOd ??= d;
      }
    }
    const r = radky.get(klic);
    if (!r && !celych) continue;
    vysledek.push({
      klic, rok, mesic: m, od: prvni, do: posledni, konecObdobi,
      prijmy: naHalere(r?.prijmy || 0), vydaje: naHalere(r?.vydaje || 0), saldo: naHalere(r?.saldo || 0), pocet: Number(r?.pocet || 0),
      zustatekZacatek: zDne.get(pridejDny(prvni, -1)) ?? null,
      zustatekKonec: zDne.get(konecObdobi) ?? null,
      cely: dni > 0 && celych === dni,
      stazenoOd,
      probiha: posledni >= dnes,
    });
  }
  const soucet = (k) => vysledek.reduce((a, x) => a + x[k], 0);
  return { mesice: vysledek, rok: { prijmy: soucet('prijmy'), vydaje: soucet('vydaje'), saldo: soucet('saldo'), pocet: soucet('pocet') } };
}

/** Popis pohybu do seznamu: kdo/co (název protiúčtu, jinak typ) a podrobnosti (zpráva, protiúčet, VS). */
export function popisPohybu(p) {
  const nazev = p.nazev_protiuctu || p.typ || 'Pohyb';
  const zprava = [p.zprava, p.komentar].find((x) => x && x !== nazev) || null;
  const podrobnosti = [
    zprava,
    p.nazev_protiuctu && p.typ ? p.typ : null,
    p.protiucet ? `účet ${p.protiucet}` : null,
    p.vs ? `VS ${p.vs}` : null,
  ].filter(Boolean);
  return { nazev, podrobnosti: [...new Set(podrobnosti)].join(' · ') };
}

/** Odkdy jde stáhnout bez odemčení u Fio (90 dní zpět, s rezervou), pro nabídku starší historie. */
export const FIO_BEZ_ODEMCENI_DNI = 88;

// ---------- Srovnání let: tržba podle počítadel po měsících (jako tabulka „Tržby myčka – srovnání let“) ----------
/** 12 čísel (nebo null) za rok: ze spočítaných měsíců appky, jinak z historie (starší roky z Michalovy tabulky). */
export function trzbaPodlePocitadel(radky, historieRoku = {}) {
  return Array.from({ length: 12 }, (_, i) => {
    const r = (radky || []).find((x) => Number(x.mesic) === i + 1);
    const v = r ? vypocetTrzby(r.vstup) : null;
    if (v && !v.chyby.length && v.pocitadla.celkem > 0) return v.pocitadla.celkem;
    const h = historieRoku?.[i + 1] ?? historieRoku?.[String(i + 1)];
    return Number.isInteger(h) ? h : null;
  });
}
/** Poměr v promile zaokrouhlený na celé (24,5 % = 245), půlky od nuly. */
export function pomerPromile(citatel, jmenovatel) {
  const n = BigInt(citatel) * 1000n;
  const d = BigInt(jmenovatel);
  if (d === 0n) return null;
  const zaporne = (n < 0n) !== (d < 0n);
  const an = n < 0n ? -n : n;
  const ad = d < 0n ? -d : d;
  const q = (2n * an + ad) / (2n * ad);
  return Number(zaporne ? -q : q);
}
export const formatPromile = (p) => (p == null ? '' : `${p > 0 ? '+' : p < 0 ? '−' : ''}${(Math.abs(p) / 10).toFixed(1).replace('.', ',')}\u00a0%`);
export function srovnaniLet(ted, minule) {
  const radky = ted.map((a, i) => {
    const b = minule[i];
    const obe = a != null && b != null;
    return { mesic: i + 1, ted: a, minule: b, rozdil: obe ? a - b : null, promile: obe ? pomerPromile(a - b, b) : null };
  });
  const porovnatelne = radky.filter((r) => r.rozdil != null);
  const celkemTed = porovnatelne.reduce((s, r) => s + r.ted, 0);
  const celkemMinule = porovnatelne.reduce((s, r) => s + r.minule, 0);
  return {
    radky, pocet: porovnatelne.length, celkemTed, celkemMinule, rozdil: celkemTed - celkemMinule,
    promile: porovnatelne.length ? pomerPromile(celkemTed - celkemMinule, celkemMinule) : null,
  };
}

// ---------- Sud RIMu: kolik nemrzky přidat do dnešního kanystru (postup Michal 29. 11. 2026) ----------
// 1) Cíl: nejnižší teplota z předpovědi ČHMÚ na 24 h od míchání, dolů na celý stupeň (−4,8 °C → do −5 °C), bez rezervy;
//    podíl koncentrátu −80 je řádek tabulky / 25 l kanystru.
// 2) Stav sudu: od poslední kalibrace refraktometrem (objem a podíl) se odečítá spotřeba podle aut z kamer
//    (litry na auto × počet aut; podíl se odběrem nemění) a přičítají se dolité kanystry.
// 3) Kanystr 25 l jen když se vejde (V + 25 ≤ 120 l): koncentrátu A = cíl × (V + 25) − co v sudu je, 0 až 20 l,
//    k tomu 3 l MA-FRA + 2 l Ehrle a zbytek do 20 l voda.
export const RIM_MAFRA = 3;
export const RIM_EHRLE = 2;
export const RIM_VYCHOZI_SPOTREBA = { naAuto: 0.19 };   // ≈ 15 l za den při průměrných 79 autech
/** Podíl koncentrátu v řádku tabulky „do t °C“ (t = 0 … −30). */
export const rimPodilRadku = (t) => RIM_KONCENTRAT[Math.min(30, Math.max(0, -Math.round(t)))] / RIM_KANYSTR;

/** Cíl podle nejnižší teploty: dolů na celý stupeň, bez rezervy. Nad nulou nemrzka netřeba (podíl 0). */
export function rimCil(minTeplota) {
  const x = Number(minTeplota);
  if (minTeplota == null || !Number.isFinite(x)) return null;
  const t = Math.floor(x + 1e-9);
  if (t > 0) return { teplota: t, podil: 0, nadNulou: true };
  return { teplota: Math.max(-30, t), podil: rimPodilRadku(Math.max(-30, t)), mimoTabulku: t < -30 };
}

/** Bod tuhnutí ze stupnice refraktometru (°C) → podíl koncentrátu podle tabulky (mezi řádky lineárně). */
export function rimPodilZeStupnu(stupne) {
  const x = -Number(stupne);
  if (!Number.isFinite(x)) return null;
  if (x <= 0) return 0;
  if (x >= 30) return RIM_KONCENTRAT[30] / RIM_KANYSTR;
  const i = Math.floor(x);
  return (RIM_KONCENTRAT[i] + (x - i) * (RIM_KONCENTRAT[i + 1] - RIM_KONCENTRAT[i])) / RIM_KANYSTR;
}

/**
 * Kolik aut přijelo (odhadem) mezi dvěma okamžiky. nav = navstevnost.json z kamer: { na_den, hodiny[24], dny[{ den, cely, hodin, aut }],
 * aktualizovano (pražský čas) }. Auta dne se rozloží do hodin podle průměrného průběhu dne. Den s výpadkem kamer
 * (méně aut než průměr) a hodiny po posledním měření se počítají průměrem.
 */
export function autMezi(nav, od, do_, { naDen = null } = {}) {
  const t1 = new Date(od).getTime();
  const t2 = new Date(do_).getTime();
  if (!(t2 > t1)) return 0;
  const profil = Array.isArray(nav?.hodiny) && nav.hodiny.length === 24 && nav.hodiny.some((x) => x > 0) ? nav.hodiny.map(Number) : Array(24).fill(1);
  const soucetProfilu = profil.reduce((a, x) => a + x, 0);
  const prumer = Number(nav?.na_den) > 0 ? Number(nav.na_den) : (naDen ?? 79);
  const poDnech = new Map((nav?.dny || []).map((d) => [d.den, d]));
  const posledni = nav?.aktualizovano ? Date.parse(okamzikVPraze(nav.aktualizovano.slice(0, 10), nav.aktualizovano.slice(11, 16))) : null;
  const denPosledniho = nav?.aktualizovano ? nav.aktualizovano.slice(0, 10) : null;
  let soucet = 0;
  for (let den = dnesISO(new Date(t1)); den <= dnesISO(new Date(t2 - 1)); den = pridejDny(den, 1)) {
    const hranice = Array.from({ length: 25 }, (_, h) => Date.parse(h < 24
      ? okamzikVPraze(den, `${String(h).padStart(2, '0')}:00`) : okamzikVPraze(pridejDny(den, 1), '00:00')));
    const z = poDnech.get(den);
    const naHodinu = (h) => {
      const zacatek = hranice[h];
      if (den === denPosledniho && z && posledni != null) {
        // Den posledního měření: auta do teď rozložit do uplynulých hodin, zbytek dne odhadnout průměrem.
        const ubehlo = profil.reduce((a, x, i) => a + (hranice[i + 1] <= posledni ? x : hranice[i] < posledni ? x * (posledni - hranice[i]) / (hranice[i + 1] - hranice[i]) : 0), 0);
        if (zacatek < posledni) return ubehlo > 0 ? (z.aut * profil[h]) / ubehlo : 0;
        return (prumer * profil[h]) / soucetProfilu;
      }
      const aut = z ? (z.cely ? z.aut : Math.max(z.aut, prumer)) : prumer;
      return (aut * profil[h]) / soucetProfilu;
    };
    for (let h = 0; h < 24; h++) {
      const a = Math.max(t1, hranice[h]);
      const b = Math.min(t2, hranice[h + 1]);
      if (b > a) {
        // Hodina, ve které leží poslední měření, se počítá zvlášť před ním a po něm.
        if (den === denPosledniho && z && posledni != null && posledni > hranice[h] && posledni < hranice[h + 1]) {
          const ubehlo = profil.reduce((s, x, i) => s + (hranice[i + 1] <= posledni ? x : hranice[i] < posledni ? x * (posledni - hranice[i]) / (hranice[i + 1] - hranice[i]) : 0), 0);
          const pred = Math.max(0, Math.min(b, posledni) - a);
          const po = Math.max(0, b - Math.max(a, posledni));
          const delka = hranice[h + 1] - hranice[h];
          soucet += (ubehlo > 0 ? (z.aut * profil[h]) / ubehlo : 0) * (pred / delka) + ((prumer * profil[h]) / soucetProfilu) * (po / delka);
        } else {
          soucet += naHodinu(h) * ((b - a) / (hranice[h + 1] - hranice[h]));
        }
      }
    }
  }
  return soucet;
}

/**
 * Stav sudu k okamžiku `ted`: z kalibrací (cas, objem v l – může chybět, podil 0–1) a dolitých kanystrů (cas, koncentrat l, doliti l)
 * odečte spotřebu podle aut (spotreba.naAuto l na auto). Vrací null, dokud není kalibrace s objemem.
 */
export function rimStavSudu({ kalibrace = [], michani = [], navstevnost = null, spotreba = RIM_VYCHOZI_SPOTREBA, ted = new Date() } = {}) {
  const casMs = (x) => new Date(x.cas).getTime();
  const doTed = (xs) => xs.filter((x) => casMs(x) <= ted.getTime());
  const sObjemem = doTed(kalibrace).filter((k) => k.objem != null).sort((a, b) => casMs(a) - casMs(b));
  if (!sObjemem.length) return null;
  const zaklad = sObjemem.at(-1);
  const naAuto = Number(spotreba?.naAuto) > 0 ? Number(spotreba.naAuto) : RIM_VYCHOZI_SPOTREBA.naAuto;
  const udalosti = [
    ...doTed(kalibrace).filter((k) => casMs(k) > casMs(zaklad)).map((k) => ({ ...k, druh: 'kalibrace' })),
    ...doTed(michani).filter((m) => casMs(m) > casMs(zaklad)).map((m) => ({ ...m, druh: 'michani' })),
  ].sort((a, b) => casMs(a) - casMs(b));
  let objem = Number(zaklad.objem);
  let koncentrat = objem * Number(zaklad.podil);
  let aut = 0;
  let spotrebovano = 0;
  let dolito = 0;
  let cas = casMs(zaklad);
  const odeber = (doCasu) => {
    const a = autMezi(navstevnost, cas, doCasu);
    const litru = Math.min(objem, a * naAuto);
    if (objem > 0) koncentrat *= (objem - litru) / objem;
    objem -= litru;
    aut += a;
    spotrebovano += litru;
    cas = doCasu;
  };
  for (const u of udalosti) {
    odeber(casMs(u));
    if (u.druh === 'michani') {
      objem += Number(u.doliti ?? RIM_KANYSTR);
      koncentrat += Number(u.koncentrat) || 0;
      dolito += Number(u.doliti ?? RIM_KANYSTR);
    } else if (u.druh === 'kalibrace') {
      koncentrat = objem * Number(u.podil);   // změřen jen podíl, objem z odhadu
    }
  }
  odeber(ted.getTime());
  return {
    objem, koncentrat, podil: objem > 0 ? koncentrat / objem : 0, ochrana: ochranaRim(objem > 0 ? koncentrat / objem : 0),
    od: zaklad, aut, spotrebovano, dolito, naAuto, posledniUdalost: udalosti.at(-1) || zaklad,
  };
}

/** Dnešní kanystr podle stavu sudu a cíle. Vrací, jestli dolévat, kolik koncentrátu a vody, a co bude v sudu potom. */
export function rimRecept(stav, cil, { sud = RIM_SUD } = {}) {
  if (!stav || !cil) return null;
  const V = stav.objem;
  const Z = stav.koncentrat;
  const podilTed = V > 0 ? Z / V : 0;
  const nahoru = (x) => Math.ceil(x * 10 - 1e-9) / 10;
  if (V + RIM_KANYSTR > sud + 1e-9) {
    // Kanystr se nevejde. Když směs nestačí, dá se přilít čistý koncentrát (přilitím objem přibude).
    const prilit = cil.podil > podilTed ? nahoru(Math.max(0, (cil.podil * V - Z) / (1 - cil.podil))) : 0;
    return { dolevat: false, misto: sud - V, podilTed, ochranaTed: ochranaRim(podilTed), staci: cil.podil <= podilTed + 1e-9, prilit, prilitSeVejde: V + prilit <= sud + 1e-9 };
  }
  const F = V + RIM_KANYSTR;
  const potreba = F * cil.podil - Z;
  const koncentrat = Math.max(0, Math.min(RIM_KANYSTR - RIM_MAFRA - RIM_EHRLE, nahoru(Math.max(0, potreba))));
  const podilPo = (Z + koncentrat) / F;
  return {
    dolevat: true, objemPo: F, potrebaCelkem: F * cil.podil, vSudu: Z, koncentrat, voda: Math.round((20 - koncentrat) * 10) / 10,
    mafra: RIM_MAFRA, ehrle: RIM_EHRLE, podilTed, podilPo, ochranaPo: ochranaRim(podilPo), nestaci: potreba > 20 + 1e-9,
  };
}

/** Spotřeba na auto z posledních dvou kalibrací s objemem: (objem + dolito − změřeno) / auta mezi nimi. */
export function rimNavrhSpotreby({ kalibrace = [], michani = [], navstevnost = null } = {}) {
  const k = kalibrace.filter((x) => x.objem != null).sort((a, b) => new Date(a.cas) - new Date(b.cas));
  if (k.length < 2) return null;
  const [a, b] = k.slice(-2);
  const od = new Date(a.cas).getTime();
  const do_ = new Date(b.cas).getTime();
  const dolito = michani.filter((m) => new Date(m.cas).getTime() > od && new Date(m.cas).getTime() <= do_).reduce((s, m) => s + Number(m.doliti ?? RIM_KANYSTR), 0);
  const aut = autMezi(navstevnost, od, do_);
  const spotreba = Number(a.objem) + dolito - Number(b.objem);
  if (aut < 50 || spotreba <= 0) return null;   // aspoň ~2/3 dne provozu, jinak je to jen šum odečtu hladiny
  return { naAuto: Math.round((spotreba / aut) * 1000) / 1000, spotreba, aut, od: a.cas, do: b.cas };
}

// ---------- Síla provozu podle aut za celý den (Michal 29. 11. 2026, hranice zvednuté 23. 12. 2026) ----------
// Velmi silný je od 175 aut (Michal 23. 12. 2026, kdy jich přijelo 177).
export const UROVNE_PROVOZU = [
  { max: 60, stupen: 1, nazev: 'Velmi slabý provoz', kratce: 'Velmi slabý' },
  { max: 100, stupen: 2, nazev: 'Slabý provoz', kratce: 'Slabý' },
  { max: 140, stupen: 3, nazev: 'Střední provoz', kratce: 'Střední' },
  { max: 174, stupen: 4, nazev: 'Silný provoz', kratce: 'Silný' },
  { max: Infinity, stupen: 5, nazev: 'Velmi silný provoz', kratce: 'Velmi silný' },
];
/** Úroveň provozu pro počet aut za celý den (nebo průměr za den): do 60, 61–100, 101–140, 141–174, 175 a víc. */
export function urovenProvozu(aut) {
  const n = Math.round(Number(aut));
  if (aut == null || !Number.isFinite(n) || n < 0) return null;
  return UROVNE_PROVOZU.find((u) => n <= u.max);
}

/** Jaká část denního provozu (podle průměrného průběhu dne po hodinách) je za námi v čase 'HH:MM'. */
export function podilDneProvozu(hodiny, hhmm) {
  if (!Array.isArray(hodiny) || hodiny.length !== 24) return null;
  const celkem = hodiny.reduce((a, x) => a + (Number(x) || 0), 0);
  const [hh, mm] = String(hhmm || '').split(':').map(Number);
  if (!(celkem > 0) || !Number.isFinite(hh) || hh < 0 || hh > 23) return null;
  const ubehlo = hodiny.slice(0, hh).reduce((a, x) => a + (Number(x) || 0), 0) + (Number(hodiny[hh]) || 0) * ((mm || 0) / 60);
  return ubehlo / celkem;
}

// ---------- Odhad provozu podle počasí (model z scripts/provoz_pocasi.py → provoz_pocasi.json) ----------
const SVATKY = new Set(['01-01', '05-01', '05-08', '07-05', '07-06', '09-28', '10-28', '11-17', '12-24', '12-25', '12-26']);
/** Velikonoční neděle (gregoriánský kalendář) jako 'YYYY-MM-DD'. */
export function velikonoce(rok) {
  const a = rok % 19, b = Math.floor(rok / 100), c = rok % 100, d = Math.floor(b / 4), e = b % 4;
  const g = Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return `${rok}-${String(Math.floor(n / 31)).padStart(2, '0')}-${String((n % 31) + 1).padStart(2, '0')}`;
}
/** Státní svátek v Česku (i Velký pátek a Velikonoční pondělí). */
export function jeSvatek(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return false;
  if (SVATKY.has(iso.slice(5))) return true;
  const v = velikonoce(Number(iso.slice(0, 4)));
  return iso === pridejDny(v, -2) || iso === pridejDny(v, 1);
}
/** Pátek až neděle nebo svátek – takové dny myčka mívá víc aut. */
export function jeVolno(iso) { return denVTydnu(iso) >= 5 || jeSvatek(iso); }

const RYSY_POCASI = ['dest', 'snih', 'mlha', 'jasno'];
const fmtHodinaPraha = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Prague', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
});
function hodinaVPraze(ms) {
  const c = Object.fromEntries(fmtHodinaPraha.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { den: `${c.year}-${c.month}-${c.day}`, hodina: Number(c.hour) % 24 };
}
const cisloNeboNull = (x) => (x == null || x === '' || !Number.isFinite(Number(x)) ? null : Number(x));

/**
 * Rysy počasí jedné hodiny předpovědi (pocasi.json) – stejné jako u měření v kalibraci (scripts/provoz_pocasi.py):
 * síla srážek = min(1, srážky / 0,5 mm); když sněží (sníh aspoň polovina srážek), jde do sněhu, jinak do deště.
 * Mlha = za sucha 1 − dohlednost / 5 km, jasno = 1 − oblačnost. Co předpověď nemá, je null.
 */
export function rysyHodiny(h, { destPlnyMm = 0.5, mlhaKm = 5 } = {}) {
  const srazky = cisloNeboNull(h?.srazky);
  const snih = cisloNeboNull(h?.snih);
  const vid = cisloNeboNull(h?.vid);
  const mraky = cisloNeboNull(h?.mraky);
  const pada = (srazky ?? 0) >= 0.1;
  const snezi = pada && (snih ?? 0) >= 0.5 * srazky;
  const sila = srazky == null ? null : Math.min(1, Math.max(0, srazky) / (Number(destPlnyMm) || 0.5));
  return {
    dest: sila == null ? null : snezi ? 0 : sila,
    snih: sila == null ? null : snezi ? sila : 0,
    mlha: pada ? 0 : vid == null ? null : Math.max(0, 1 - vid / 1000 / (Number(mlhaKm) || 5)),
    jasno: mraky == null ? null : 1 - Math.min(100, Math.max(0, mraky)) / 100,
  };
}

/**
 * Rysy počasí dne `den` z předpovědi (pocasi.json: probehle + hodiny) jako průměry hodin vážené průběhem provozu,
 * zvlášť pro hodiny před 'HH:MM' (zatim), od ní (zbytek) a pro celý den. Hodina předpovědi s časem T je hodina od T − 1 h.
 * vrací { zatim, zbytek, den } – každé { dest, snih, mlha, jasno } (chybějící rys null) nebo null bez hodin.
 */
export function rysyPocasiDne(pocasi, profil, den, hhmm, param) {
  const vahy = Array.isArray(profil) && profil.length === 24 && profil.some((x) => Number(x) > 0)
    ? profil.map((x) => Math.max(0, Number(x) || 0)) : Array(24).fill(1);
  const hh = Number(String(hhmm || '').slice(0, 2));
  const soucty = { zatim: {}, zbytek: {}, den: {} };
  const videno = new Set();
  for (const x of [...(pocasi?.probehle || []), ...(pocasi?.hodiny || [])]) {
    const t = Date.parse(x?.cas);
    if (!Number.isFinite(t) || videno.has(t)) continue;
    videno.add(t);
    const m = hodinaVPraze(t - 3600000);
    if (m.den !== den) continue;
    const r = rysyHodiny(x, param);
    for (const cast of [Number.isFinite(hh) && m.hodina < hh ? 'zatim' : 'zbytek', 'den']) {
      for (const k of RYSY_POCASI) {
        if (r[k] == null) continue;
        const s = soucty[cast][k] || (soucty[cast][k] = [0, 0]);
        s[0] += vahy[m.hodina] * r[k];
        s[1] += vahy[m.hodina];
      }
    }
  }
  const prumer = (c) => {
    const o = Object.fromEntries(RYSY_POCASI.map((k) => [k, c[k] && c[k][1] > 0 ? c[k][0] / c[k][1] : null]));
    return RYSY_POCASI.some((k) => o[k] != null) ? o : null;
  };
  return { zatim: prumer(soucty.zatim), zbytek: prumer(soucty.zbytek), den: prumer(soucty.den) };
}

// Rys nad průměrem / pod průměrem dnů, ze kterých se model učil (proti běžnému dni).
const VLIVY = {
  dest: ['déšť', '🌧️', 'bez deště', '🌤️'], snih: ['sníh', '🌨️', 'bez sněhu', '🌤️'],
  mlha: ['mlha', '🌫️', 'bez mlhy', '🌤️'], jasno: ['jasno', '☀️', 'zataženo', '☁️'],
};
export const KALIBRACE_PLATI_DNI = 14;

/**
 * Korekce odhadu dne podle počasí z předpovědi a dne v týdnu (model z provoz_pocasi.json):
 *   faktor = exp(Σ koef·(rys − střed)) v mezích, kde rysy jsou volno (pátek až neděle, svátek), déšť, déšť², sníh,
 *   mlha, jasno. Déšť² dělá, že celodenní déšť ubere mnohem víc než půldenní (skoro nikdo nepřijede).
 * Rysy z předpovědi se nejdřív opraví o posun předpovědi proti měření (posun_predpovedi, když už je spočítaný).
 * Bez předpovědi se počítá s průměrným počasím. Starý model (víc než 14 dní) se nepoužije.
 * vrací { zaklad (aut za běžný den), kDen, kZatim, kZbytek, vlivy: [{ klic, nazev, ikona, procenta }],
 *         pocasiProcenta (počasí celkem proti běžnému dni), pocasi (je předpověď), chyba, chybaBez, dnuOvereni } nebo null.
 */
export function korekceProvozu({ kalibrace, pocasi, profil, den, cas, ted = new Date() } = {}) {
  const kal = kalibrace;
  if (!kal?.koef || !kal?.stred || !(Number(kal.uroven) > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(String(den || ''))) return null;
  const vytvoreno = Date.parse(kal.vytvoreno);
  if (Number.isFinite(vytvoreno) && ted.getTime() - vytvoreno > KALIBRACE_PLATI_DNI * DEN_MS) return null;
  const koef = (k) => Number(kal.koef[k]) || 0;
  const stred = (k) => Number(kal.stred[k]) || 0;
  const [dolni, horni] = Array.isArray(kal.meze) && kal.meze.length === 2 ? kal.meze.map(Number) : [0.05, 1.8];
  const volno = jeVolno(den) ? 1 : 0;
  const posun = (k) => Number(kal.posun_predpovedi?.[k]) || 0;
  const opravit = (r) => (r ? Object.fromEntries(RYSY_POCASI.map((k) => [k, r[k] == null ? null : r[k] - posun(k)])) : null);
  const surove = rysyPocasiDne(pocasi, profil, den, cas, { destPlnyMm: kal.dest_plny_mm, mlhaKm: kal.mlha_km });
  const rysy = { zatim: opravit(surove.zatim), zbytek: opravit(surove.zbytek), den: opravit(surove.den) };
  // Vliv jednoho rysu (chybí → průměrné počasí, vliv 0); u deště i jeho druhá mocnina.
  const vliv = (k, x) => (x == null ? 0 : koef(k) * (x - stred(k)) + (k === 'dest' ? koef('dest2') * (x * x - stred('dest2')) : 0));
  const ln = (r) => koef('volno') * (volno - stred('volno')) + RYSY_POCASI.reduce((a, k) => a + vliv(k, r?.[k]), 0);
  const faktor = (r) => Math.min(horni, Math.max(dolni, Math.exp(ln(r))));
  const kDen = faktor(rysy.den);
  const kZbytek = rysy.zbytek ? faktor(rysy.zbytek) : kDen;
  const kZatim = rysy.zatim ? faktor(rysy.zatim) : kZbytek;
  const procenta = (x) => Math.round((Math.exp(x) - 1) * 100);
  const vlivy = [{
    klic: 'volno', nazev: volno ? (jeSvatek(den) ? 'svátek' : 'pátek až neděle') : 'všední den', ikona: '📅',
    procenta: procenta(koef('volno') * (volno - stred('volno'))),
  }];
  let lnPocasi = 0;
  for (const k of RYSY_POCASI) {
    const x = rysy.den?.[k];
    if (x == null) continue;
    const [nazev, ikona, opak, ikonaOpak] = VLIVY[k];
    const pod = x < stred(k);
    lnPocasi += vliv(k, x);
    vlivy.push({ klic: k, nazev: pod ? opak : nazev, ikona: pod ? ikonaOpak : ikona, procenta: procenta(vliv(k, x)) });
  }
  return {
    zaklad: Number(kal.uroven), kDen, kZatim, kZbytek, vlivy, pocasi: Boolean(rysy.den),
    pocasiProcenta: rysy.den ? Math.round((Math.min(horni, Math.max(dolni, Math.exp(lnPocasi))) - 1) * 100) : null,
    chyba: kal.overeni?.chyba_s ?? null, chybaBez: kal.overeni?.chyba_bez ?? null, dnuOvereni: kal.overeni?.dnu ?? null,
  };
}

/**
 * Síla provozu dnes a včera (obojí vidět pořád). Dnešek je odhad celého dne: ráno vychází hlavně z běžného dne,
 * s přibývajícím dnem čím dál víc z dnešního tempa – od čtvrtiny denního provozu (zhruba 11:00) už jen z něj.
 * Pozdě večer (97 % dne) skutečný počet. Bez průměru se ráno (pod pětinu dne) neodhaduje.
 * S korekcí podle počasí (korekceProvozu): běžný den = úroveň z modelu, tempo se očistí o počasí hodin, které proběhly,
 * a zbytek dne se násobí faktorem počasí zbylých hodin (déšť odpoledne → méně aut, jasno → víc).
 * vstup: { aut (dnes zatím), cas 'HH:MM' (kdy napočítáno), hodiny (průběh dne), prumer (aut za průměrný den), vcera (aut včera), korekce }
 * vrací { dnes: { aut, odhad, druh: 'odhad'|'den'|'zatim', hruby, uroven, korekce }, vcera: { aut, uroven } | null } nebo null.
 */
export function silaProvozu({ aut, cas, hodiny, prumer = null, vcera = null, korekce = null } = {}) {
  const vceraUroven = vcera != null ? urovenProvozu(vcera) : null;
  const vysledek = { dnes: null, vcera: vceraUroven ? { aut: Number(vcera), uroven: vceraUroven } : null };
  const zatim = Number(aut);
  if (aut != null && Number.isFinite(zatim) && zatim >= 0) {
    const podil = podilDneProvozu(hodiny, cas);
    let odhad = null;
    let druh = 'zatim';
    let pouzitaKorekce = null;
    if (podil != null && podil >= 0.97) {
      odhad = zatim;
      druh = 'den';
    } else if (podil != null) {
      const k = Number(korekce?.zaklad) > 0 ? korekce : null;
      const zaklad = k ? Number(k.zaklad) : Number(prumer) > 0 ? Number(prumer) : null;
      const kZatim = Number(k?.kZatim) > 0 ? Number(k.kZatim) : 1;
      const kZbytek = Number(k?.kZbytek) > 0 ? Number(k.kZbytek) : 1;
      const tempo = podil > 0 ? zatim / podil / kZatim : 0;   // dnešní tempo očištěné o počasí hodin, které proběhly
      const vaha = Math.min(1, podil / 0.25);
      const den = zaklad != null ? vaha * tempo + (1 - vaha) * zaklad : podil >= 0.2 ? tempo : null;
      if (den != null) {
        odhad = Math.max(zatim, Math.round(zatim + (1 - podil) * den * kZbytek));
        druh = 'odhad';
        pouzitaKorekce = k;
      }
    }
    vysledek.dnes = {
      aut: zatim, odhad, druh, podil, hruby: druh === 'odhad' && podil < 0.2, uroven: odhad != null ? urovenProvozu(odhad) : null,
      korekce: pouzitaKorekce,
    };
  }
  return vysledek.dnes || vysledek.vcera ? vysledek : null;
}

/** Den se do statistiky počítá, když kamery měřily celý den (aspoň 20 hodin). */
export const platnyDenProvozu = (d) => Boolean(d) && d.aut != null && (Boolean(d.cely) || Number(d.hodin) >= 20);

/**
 * Trend provozu za posledních `dni` celých dnů (bez dneška) proti stejně dlouhému období před nimi.
 * Dny s výpadkem kamer se vynechají; období potřebuje aspoň 60 % platných dnů.
 * Vrací { dni, prumer, uroven, platnych, vynechano, predchozi: { prumer, platnych } | null, zmena } nebo null.
 */
export function trendProvozu(dny, dnes, dni) {
  const poDnech = new Map((dny || []).map((d) => [d.den, d]));
  const obdobi = (od) => {
    const platne = [];
    for (let i = od; i < od + dni; i++) {
      const d = poDnech.get(pridejDny(dnes, -i));
      if (platnyDenProvozu(d)) platne.push(Number(d.aut));
    }
    return { platnych: platne.length, prumer: platne.length ? platne.reduce((a, x) => a + x, 0) / platne.length : null };
  };
  const minimum = Math.ceil(dni * 0.6);
  const ted = obdobi(1);
  if (ted.platnych < minimum) return null;
  const pred = obdobi(1 + dni);
  const predchozi = pred.platnych >= minimum ? pred : null;
  return {
    dni, prumer: ted.prumer, uroven: urovenProvozu(ted.prumer), platnych: ted.platnych, vynechano: dni - ted.platnych,
    predchozi, zmena: predchozi ? ted.prumer / predchozi.prumer - 1 : null,
  };
}

/** Posledních `dni` celých dnů (bez dneška) pro graf, od nejstaršího: { den, aut | null, platny }. */
export function dnyProvozu(dny, dnes, dni = 30) {
  const poDnech = new Map((dny || []).map((d) => [d.den, d]));
  return Array.from({ length: dni }, (_, i) => {
    const den = pridejDny(dnes, -(dni - i));
    const d = poDnech.get(den);
    return { den, aut: d?.aut ?? null, platny: platnyDenProvozu(d) };
  });
}

// ---------- Panel myčky Ehrle: stav počítadel kdykoli, ne jen na konci měsíce (Michal 29. 11. 2026) ----------
// Ekonomika → TOTAL: sloupec ACTUAL – 24 H, WEEK, MONTH, YEAR (od začátku týdne/měsíce/roku) a TOTAL (od resetu panelu).
// Zapisuje se jen hotovost a kreditní karty (Michal 29. 11.); žetony a carwash klíč appka nesleduje.
export const PANEL_PLATBY = [
  { klic: 'cash', nazev: 'Hotově', panel: 'CASH CZK', hledat: /cash|hotov/i },
  { klic: 'karta', nazev: 'Kartou', panel: 'CREDIT CARD', hledat: /credit|card|kartou|karta|karty/i },
];
export const PANEL_OBDOBI = [
  { klic: 'h24', nazev: '24 h', panel: '24 H' },
  { klic: 'tyden', nazev: 'Týden', panel: 'WEEK' },
  { klic: 'mesic', nazev: 'Měsíc', panel: 'MONTH' },
  { klic: 'rok', nazev: 'Rok', panel: 'YEAR' },
  { klic: 'celkem', nazev: 'Celkem', panel: 'TOTAL' },
];
const OBDOBI_TEXT = { h24: /^24\s*h/i, tyden: /^(week|týden|tyden)/i, mesic: /^(month|měsíc|mesic)/i, rok: /^(year|rok)/i, celkem: /^(total|celkem)/i };

/** Číslo z panelu nebo od Groka: „1 234 567“, „1.234.567“, „5678,00“ → celé koruny; jinak null. */
function cisloPanelu(text) {
  let t = String(text ?? '').replace(/[\s  ]/g, '');
  if (!t) return null;
  t = t.replace(/[.,]\d{2}$/, (m) => (/^[.,]00$/.test(m) ? '' : m));
  if (/^\d{1,3}([.,]\d{3})+$/.test(t)) t = t.replace(/[.,]/g, '');
  return /^\d{1,10}$/.test(t) ? Number(t) : null;
}

/**
 * Přečte text od Groka (nebo opsaný z panelu): řádek pro každý druh platby se slovy 24H / WEEK / MONTH / YEAR / TOTAL
 * a čísly, nebo jen pět čísel v pořadí panelu. Řádek s datem = čas odečtu, řádek s „reset“ = datum resetu.
 * Vrací { hodnoty: { cash: { h24, tyden, mesic, rok, celkem }, … }, cas: 'YYYY-MM-DD HH:MM' | null, reset, nalezeno }.
 */
export function cteniPaneluZTextu(text) {
  const hodnoty = {};
  let cas = null;
  let reset = null;
  const datum = (r) => {
    const m = /(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4})(?:[\sT,]+(\d{1,2}):(\d{2}))?/.exec(r);
    return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}${m[4] ? ` ${m[4].padStart(2, '0')}:${m[5]}` : ''}` : null;
  };
  for (const radek of String(text || '').split(/\r?\n/)) {
    if (!radek.trim()) continue;
    if (/reset/i.test(radek)) { reset = datum(radek) || reset; continue; }
    const platba = PANEL_PLATBY.find((p) => p.hledat.test(radek));
    if (!platba) { cas = cas || datum(radek); continue; }
    const zbytek = radek.replace(platba.hledat, ' ').replace(/czk|kč|kc/gi, ' ');
    const vysledek = {};
    const vzor = /(24\s*h|week|týden|tyden|month|měsíc|mesic|year|rok|total|celkem)\s*[:=|]?\s*(\d[\d\s .,]*)/gi;
    let m;
    while ((m = vzor.exec(zbytek))) {
      const obdobi = Object.keys(OBDOBI_TEXT).find((k) => OBDOBI_TEXT[k].test(m[1]));
      const n = cisloPanelu(m[2]);
      if (obdobi && n != null) vysledek[obdobi] = n;
    }
    if (!Object.keys(vysledek).length) {
      // Tabulka bez popisků: pět čísel v pořadí panelu (24 H, WEEK, MONTH, YEAR, TOTAL).
      const cisla = (zbytek.match(/\d[\d .,]*(?:\s\d{3})*/g) || []).map(cisloPanelu).filter((n) => n != null);
      if (cisla.length === 5) PANEL_OBDOBI.forEach((o, i) => { vysledek[o.klic] = cisla[i]; });
    }
    if (Object.keys(vysledek).length) hodnoty[platba.klic] = { ...(hodnoty[platba.klic] || {}), ...vysledek };
  }
  return { hodnoty, cas, reset, nalezeno: Object.keys(hodnoty).length };
}

/** Kontrola jednoho odečtu (a proti předchozímu): co je divné, ať se to nepřepíše omylem. Vrací seznam textů. */
export function kontrolaPanelu(odecet, predchozi = null) {
  const varovani = [];
  const h = odecet?.hodnoty || {};
  for (const p of PANEL_PLATBY) {
    const x = h[p.klic];
    if (!x) continue;
    if (x.mesic != null && x.rok != null && x.mesic > x.rok) varovani.push(`${p.nazev}: měsíc je větší než rok – překlep?`);
    if (x.rok != null && x.celkem != null && x.rok > x.celkem) {
      varovani.push(`${p.nazev}: rok (${x.rok}) je větší než celkem od resetu (${x.celkem}) – počítadlo Celkem asi bylo vynulované zvlášť. Tržbu mezi zápisy beru z Roku.`);
    }
    const y = predchozi?.hodnoty?.[p.klic];
    if (y && new Date(predchozi.cas) < new Date(odecet.cas)) {
      const stejnyRok = dnesISO(new Date(predchozi.cas)).slice(0, 4) === dnesISO(new Date(odecet.cas)).slice(0, 4);
      if (stejnyRok && x.rok != null && y.rok != null && x.rok < y.rok) varovani.push(`${p.nazev}: rok je menší než při minulém zápisu (${y.rok}) – překlep?`);
      if (x.celkem != null && y.celkem != null && x.celkem < y.celkem) varovani.push(`${p.nazev}: celkem je menší než při minulém zápisu (${y.celkem}) – panel vynulovaný, nebo překlep?`);
    }
  }
  return varovani;
}

/**
 * Tržba mezi dvěma odečty: ve stejném roce rozdíl počítadla Rok (spolehlivé i když Celkem zlobí),
 * přes Nový rok rozdíl Celkem. Vrací { cash, karta, trzba (hotově + kartou), dni } – null tam, kde to nejde.
 */
export function rozdilPanelu(predchozi, odecet) {
  if (!predchozi || !odecet) return null;
  const od = new Date(predchozi.cas);
  const do_ = new Date(odecet.cas);
  if (!(do_ > od)) return null;
  const stejnyRok = dnesISO(od).slice(0, 4) === dnesISO(do_).slice(0, 4);
  const vysledek = { dni: (do_ - od) / 86400000 };
  for (const p of PANEL_PLATBY) {
    const a = predchozi.hodnoty?.[p.klic];
    const b = odecet.hodnoty?.[p.klic];
    let r = null;
    if (a && b && stejnyRok && a.rok != null && b.rok != null && b.rok >= a.rok) r = b.rok - a.rok;
    else if (a && b && a.celkem != null && b.celkem != null && b.celkem >= a.celkem) r = b.celkem - a.celkem;
    vysledek[p.klic] = r;
  }
  vysledek.trzba = vysledek.cash != null && vysledek.karta != null ? vysledek.cash + vysledek.karta : null;
  return vysledek;
}

/** Poslední odečet v daném měsíci (pražský čas) – jeho počítadlo Měsíc je tržba měsíce podle panelu k tomu okamžiku. */
export function panelZaMesic(odecty, rok, mesic) {
  const klic = `${rok}-${String(mesic).padStart(2, '0')}`;
  const vMesici = (odecty || []).filter((o) => dnesISO(new Date(o.cas)).slice(0, 7) === klic).sort((a, b) => new Date(b.cas) - new Date(a.cas));
  const o = vMesici[0];
  if (!o) return null;
  const cash = o.hodnoty?.cash?.mesic ?? null;
  const karta = o.hodnoty?.karta?.mesic ?? null;
  return { odecet: o, cash, karta, celkem: cash != null && karta != null ? cash + karta : null, posledniDen: dnesISO(new Date(o.cas)) === pridejDny(`${klic}-01`, new Date(rok, mesic, 0).getDate() - 1) };
}

// ---------- Náročnost servisních úkonů ----------
// 🟢 zelená = zvládne každý, 🟠 oranžová = po zaškolení, 🔴 červená = jen správce nebo technik.
// Každý člověk má oprávnění do určité barvy; správce smí vše. Stejné pravidlo hlídá databáze (smi_narocnost).
export const NAROCNOSTI = [
  { id: 'zelena', emoji: '🟢', nazev: 'Zelená', jaky: 'zelený', jake: 'zelené', popis: 'zvládne každý', opravneni: 'Jen zelené' },
  { id: 'oranzova', emoji: '🟠', nazev: 'Oranžová', jaky: 'oranžový', jake: 'oranžové', popis: 'po zaškolení', opravneni: 'Zelené a oranžové' },
  { id: 'cervena', emoji: '🔴', nazev: 'Červená', jaky: 'červený', jake: 'červené', popis: 'jen správce nebo technik', opravneni: 'Všechny' },
];
const UROVEN_NAROCNOSTI = { zelena: 0, oranzova: 1, cervena: 2 };
export const narocnost = (id) => NAROCNOSTI.find((n) => n.id === id) || NAROCNOSTI[0];

/** Smí člověk dělat úkon dané náročnosti? Správce vždy, ostatní podle svého oprávnění (výchozí jen zelené). */
export function smiNarocnost(osoba, narocnostUkonu) {
  if (!osoba) return false;
  if (osoba.role === 'spravce') return true;
  return (UROVEN_NAROCNOSTI[osoba.opravneni] ?? 0) >= (UROVEN_NAROCNOSTI[narocnostUkonu] ?? 0);
}

/** Co se stane, když člověk zapisuje úkon nad své oprávnění: null = smí, 'upozornit' = zapíše se a označí, 'blokovat' = nejde. */
export function hlidaniNarocnosti(osoba, narocnostUkonu, nastaveni = {}) {
  if (smiNarocnost(osoba, narocnostUkonu)) return null;
  return nastaveni.narocnost_hlidani === 'blokovat' ? 'blokovat' : 'upozornit';
}

// ---------- Rozplánování servisu do směn (Michal 29. 11.) ----------
/**
 * Navrhne, kdy a kdo udělá servis, který je po termínu nebo na řadě do `horizont` dní:
 * - den, kdy má směnu někdo s oprávněním na barvu úkonu, co nejblíž termínu (při shodě dřív),
 * - termín se smí posunout nejvýš o `skluz` dny („o den nebo dva nevadí“), dřív než `predem` dny před ním se neplánuje,
 * - ze stejného dne dostane servis zaměstnanec před správcem, pak ten, kdo má zatím nejmíň práce,
 * - když vhodný člověk v okně směnu nemá, dostane servis správce v den termínu (`bezSmeny`),
 * - servis, jehož okno začíná až po poslední zadané směně, se zatím neplánuje (`cekaNaSmeny`),
 * - už naplánovaný a nezapsaný servis se přeskočí.
 * Návrhy jsou po plánu, dni a člověku: { plan, mista, den, osoba_id, termin, posun, bezSmeny }.
 */
export function rozplanujServis({ stavy, smeny = [], osoby = [], akce = [], posledni = [], dnes, horizont = 14, predem = 3, skluz = 2 }) {
  const naplanovano = new Set();
  for (const a of akce) {
    if (!a.plan_id || hotovyServis(a, posledni)) continue;
    const mista = a.mista?.length ? a.mista : (stavy.find((s) => s.plan.id === a.plan_id)?.plan.mista || []);
    for (const m of mista) naplanovano.add(`${a.plan_id}|${m}`);
  }
  const lide = osoby.filter((o) => o.aktivni !== false);
  const spravce = lide.find((o) => o.role === 'spravce') || null;
  const smenyDne = new Map();
  for (const s of smeny) {
    if (!smenyDne.has(s.den)) smenyDne.set(s.den, new Set());
    smenyDne.get(s.den).add(s.osoba_id);
  }
  const posledniSmena = smeny.reduce((m, s) => (s.den > m ? s.den : m), '');
  const zatez = new Map();
  const navrhy = new Map();
  const cekaNaSmeny = [];
  const kandidati = stavy
    .filter((s) => s.plan.aktivni !== false && s.plan.typ !== 'potreba' && s.zbyvaDni != null && s.zbyvaDni <= horizont
      && !naplanovano.has(`${s.plan.id}|${s.misto_id}`))
    .sort((a, b) => a.zbyvaDni - b.zbyvaDni || (a.plan.poradi || 0) - (b.plan.poradi || 0));
  for (const s of kandidati) {
    const terminSkutecny = pridejDny(dnes, s.zbyvaDni);
    const termin = s.zbyvaDni < 0 ? dnes : terminSkutecny;
    const od = s.zbyvaDni < 0 ? dnes : [dnes, pridejDny(termin, -predem)].sort()[1];
    const doDne = pridejDny(termin, skluz);
    const smi = lide.filter((o) => smiNarocnost(o, s.plan.narocnost));
    const jenSpravce = smi.every((o) => o.role === 'spravce');
    if (!jenSpravce && od > posledniSmena) { cekaNaSmeny.push(s); continue; }
    let nejlepsi = null;
    for (let d = od; d <= doDne; d = pridejDny(d, 1)) {
      const kdo = smi.filter((o) => smenyDne.get(d)?.has(o.id));
      if (!kdo.length) continue;
      const vzdalenost = Math.abs(rozdilDni(termin, d));
      if (!nejlepsi || vzdalenost < nejlepsi.vzdalenost) nejlepsi = { den: d, kdo, vzdalenost };
    }
    let den = termin;
    let osoba = spravce;
    if (nejlepsi) {
      den = nejlepsi.den;
      osoba = [...nejlepsi.kdo].sort((a, b) => (a.role === 'spravce') - (b.role === 'spravce')
        || (zatez.get(a.id) || 0) - (zatez.get(b.id) || 0)
        || (UROVEN_NAROCNOSTI[a.opravneni] ?? 0) - (UROVEN_NAROCNOSTI[b.opravneni] ?? 0)
        || String(a.jmeno).localeCompare(String(b.jmeno), 'cs'))[0];
    }
    if (osoba) zatez.set(osoba.id, (zatez.get(osoba.id) || 0) + 1);
    const klic = `${s.plan.id}|${den}|${osoba?.id || ''}`;
    if (!navrhy.has(klic)) {
      navrhy.set(klic, { plan: s.plan, mista: [], den, osoba_id: osoba?.id || null, termin: terminSkutecny, posun: null, bezSmeny: !nejlepsi });
    }
    const n = navrhy.get(klic);
    n.mista.push(s.misto_id);
    if (terminSkutecny < n.termin) n.termin = terminSkutecny;
    // Posun proti termínu (kladný = po termínu, záporný = dřív); u více míst ten nejhorší.
    const posun = rozdilDni(terminSkutecny, den);
    n.posun = n.posun == null ? posun : Math.max(n.posun, posun);
  }
  const vysledek = [...navrhy.values()].sort((a, b) => (a.den < b.den ? -1 : a.den > b.den ? 1 : 0)
    || (a.plan.poradi || 0) - (b.plan.poradi || 0));
  for (const n of vysledek) n.mista.sort((a, b) => n.plan.mista.indexOf(a) - n.plan.mista.indexOf(b));
  return { navrhy: vysledek, cekaNaSmeny };
}

// ---------- Nahlížecí a dočasné přístupy (Michal 30. 11.) ----------
// Oblasti, které správce nahlížejícímu při schválení vybírá. Stejné názvy hlídá databáze (osoba.oblasti, nahled_smi).
export const OBLASTI = [
  ['servis', '🔧 Servis a motohodiny'], ['provoz', '📹 Provoz a počasí'], ['rutina', '✅ Rutina, posyp a RIM'],
  ['kalendar', '📅 Kalendář a směny'], ['sklad', '🛒 Sklad a nákup'], ['navody', '📖 Návody a kontakty'], ['trzby', '💰 Tržby'],
];
export const PLATNOSTI = [['dnes', 'Jen dnes'], ['tyden', 'Týden'], ['mesic', 'Měsíc'], ['datum', 'Do data…'], ['bez', 'Bez omezení']];

// Brigáda podle toho, jak dlouho tam kdo bude (Michal 30. 11.): vždy s koncem, nejdéle do zvoleného data.
export const PLATNOSTI_BRIGADY = [['dnes', 'Jen dnes'], ['tyden', 'Týden'], ['2tydny', '2 týdny'], ['mesic', 'Měsíc'], ['datum', 'Do data…']];
// Prodloužení jedním klepnutím: od konce přístupu (nebo od dneška, když už skončil).
export const PRODLOUZENI = [['1den', '+1 den'], ['tyden', '+týden'], ['2tydny', '+2 týdny'], ['mesic', '+měsíc']];
// Kolik dní od dneška (přístup platí do konce toho dne v Praze).
const DNY_PLATNOSTI = { dnes: 0, '1den': 1, tyden: 7, '2tydny': 14, mesic: 30 };

/**
 * Smí člověk vidět oblast appky? Správce vše, zaměstnanec vše kromě tržeb, nahlížející jen vybrané,
 * brigádník servis (zelené činnosti, jen číst), rutinu a provoz.
 */
export function smiOblast(o, oblast) {
  if (!o) return false;
  if (o.role === 'spravce') return true;
  if (o.role === 'nahled') return (o.oblasti || []).includes(oblast);
  if (o.role === 'brigada') return ['servis', 'rutina', 'provoz'].includes(oblast);
  return oblast !== 'trzby';
}

/** Brigádník bez hesla: účet je jen jeho schválený telefon (po konci přístupu se neodhlašuje, čeká na prodloužení). */
export function bezHesla(o) {
  return o?.role === 'brigada' && !o.email;
}

/** Prodloužit přístup (volba z PRODLOUZENI): od konce platnosti (nebo od dneška, když už skončil) do konce dne v Praze. */
export function prodlouzit(platnost_do, volba = 'tyden', dnes = dnesISO()) {
  const konec = platnost_do ? dnesISO(new Date(platnost_do)) : dnes;
  return okamzikVPraze(pridejDny(konec > dnes ? konec : dnes, DNY_PLATNOSTI[volba] ?? 7), '23:59');
}

/** Den, do kdy chce být brigádník na brigádě (ze žádosti): 'YYYY-MM-DD', nebo null = nechá to na Michalovi. */
export function denKonce(volba, datum = null, dnes = dnesISO()) {
  if (volba === 'datum') return datum && datum >= dnes ? datum : null;
  return volba in DNY_PLATNOSTI ? pridejDny(dnes, DNY_PLATNOSTI[volba]) : null;
}

/** Která volba délky odpovídá dni konce (ať se schválení předvyplní tím, o co brigádník žádal); jinak 'datum'. */
export function volbaProDen(den, volby, dnes = dnesISO()) {
  const v = volby.find(([k]) => k in DNY_PLATNOSTI && pridejDny(dnes, DNY_PLATNOSTI[k]) === den);
  return v ? v[0] : 'datum';
}

const DNY_PO_DO = ['neděle', 'pondělí', 'úterý', 'středy', 'čtvrtka', 'pátku', 'soboty'];
/** Konec přístupu po předložce „do“, i se dnem v týdnu: „pondělí 7. 12. 2026“, „středy 9. 12. 2026“. */
export function konecPristupu(ts) {
  if (!ts) return '';
  return `${DNY_PO_DO[new Date(`${dnesISO(new Date(ts))}T12:00:00Z`).getUTCDay()]} ${datumPristupu(ts)}`;
}

/** Skončil člověku přístup (platnost_do v minulosti)? Správci časem nekončí. */
export function skoncilPristup(o, ted = Date.now()) {
  return Boolean(o?.platnost_do) && o.role !== 'spravce' && Date.parse(o.platnost_do) <= ted;
}

/** Datum konce přístupu v Praze, např. „7. 12. 2026“. */
export function datumPristupu(ts) {
  return ts ? new Date(ts).toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'Europe/Prague' }) : '';
}

/** Konec platnosti z volby ve Správě (vždy do konce dne v Praze); 'bez' = bez omezení (null). */
export function platnostDo(volba, datum = null, dnes = dnesISO()) {
  const den = volba === 'datum' ? datum : volba in DNY_PLATNOSTI ? pridejDny(dnes, DNY_PLATNOSTI[volba]) : null;
  return volba === 'bez' || !den ? null : okamzikVPraze(den, '23:59');
}

// ---------- Flotily (Tržby → Flotily, Michal 1. 12.) ----------
// Útrata firemních karet z A5 po měsících a platby z Fio přiřazené k firmám (db/015_flotily.sql). Firma = jméno osoby
// v A5, fakturuje se firmám ve fakturované skupině (nebo ručně). Měsíc je zaplacený, když přišla platba s variabilním
// symbolem faktury za ten měsíc (1 + rok + měsíc + pořadí: 120261005 = říjen 2026). Platby bez takového VS pokryjí
// nejstarší nezaplacené měsíce, stačí (100 − tolerance) % útraty (faktura bývá po slevě až 15 %). Nezaplacený měsíc
// je po splatnosti `splatnost_dni` dní po konci měsíce → dluh. Běžící měsíc se ještě nefakturuje.
/** Měsíc faktury z variabilního symbolu („120261005“ → „2026-10“), jinak null. */
export function mesicZVs(vs) {
  const m = /^1(20\d\d)(0[1-9]|1[0-2])\d{2,3}$/.exec(String(vs ?? '').trim());
  return m ? `${m[1]}-${m[2]}` : null;
}
const ymPlus = (ym, n) => {
  const [r, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(r, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};
/** Poslední den splatnosti faktury za měsíc (konec měsíce + dní). */
export function splatnostFlotily(ym, dni) {
  return pridejDny(`${ymPlus(ym, 1)}-01`, Number(dni || 0) - 1);
}
const NAZEV_VOUCHERY = 'Vouchery';
/**
 * Přehled flotil z flotily_data: firmy s měsíci (útrata, platby, stav), dlužníci, nepřiřazené platby.
 * stav měsíce: zaplaceno | rucne (zaplaceno ručně) | ceka (do splatnosti) | dluzi | nefakturovat | bezi (tento měsíc)
 */
export function stavFlotil(data, dnes) {
  const stav = data?.stav || {};
  const od = String(stav.od || '').slice(0, 7);
  const ted = String(dnes).slice(0, 7);
  const tol = Math.min(50, Math.max(0, Number(stav.tolerance_pct ?? 15))) / 100;
  const alias = data?.alias || {};
  const fakturovane = new Set(data?.fakturovane || []);
  const nastaveni = new Map((data?.firmy || []).map((f) => [f.klic, f]));
  const druhy = data?.druhy || {};
  const kartyPodleOsoby = new Map((data?.karty || []).map((k) => [String(k.osobni).toUpperCase(), k]));
  const firmy = new Map();
  const firma = (klic) => {
    if (!firmy.has(klic)) {
      // druh (db/029, 030): flotila = firma, qr = QR kód soukromé osoby (platí zvlášť), zamestnanci = pracovní QR kódy,
      // zdarma = mytí zdarma (Erikova skupina); zaměstnanci a mytí zdarma nikdy dluh, jen kolik umyli
      const druh = DRUHY_FLOTIL[druhy[klic]] ? druhy[klic] : DRUHY_FLOTIL[nastaveni.get(klic)?.druh] ? nastaveni.get(klic).druh : 'flotila';
      firmy.set(klic, { klic, jmena: new Map(), auta: new Set(), skupiny: new Set(), mesice: new Map(), platby: [], druh, osobni: new Set(),
        rucneDruh: nastaveni.get(klic)?.druh ?? null,
        fakturovat: !BEZ_FAKTURY.has(druh) && fakturovane.has(klic), rucneFakturovat: nastaveni.get(klic)?.fakturovat ?? null, ucty: nastaveni.get(klic)?.ucty || [] });
    }
    return firmy.get(klic);
  };
  const mesic = (f, ym) => {
    if (!f.mesice.has(ym)) f.mesice.set(ym, { mesic: ym, utrata: 0, pocet: 0, auta: new Set(), platby: [], stav: null, zaplaceno: 0 });
    return f.mesice.get(ym);
  };
  const nezname = { osob: new Set(), utrata: 0, karty: new Map() };
  for (const u of data?.utrata || []) {
    const ym = String(u.mesic).slice(0, 7);
    const k = kartyPodleOsoby.get(String(u.osobni).toUpperCase());
    if (!k?.klic) {
      if (ym < ted) { nezname.osob.add(u.osobni); nezname.utrata += Number(u.castka) || 0; }
      const os = String(u.osobni).toUpperCase();
      if (!nezname.karty.has(os)) nezname.karty.set(os, { osobni: os, karta: k?.karta || u.karta || null, utrata: 0, mesice: {} });
      const x = nezname.karty.get(os);
      x.utrata += Number(u.castka) || 0;
      x.mesice[ym] = (x.mesice[ym] || 0) + (Number(u.castka) || 0);
      continue;
    }
    const f = firma(k.klic);
    f.jmena.set(k.firma, (f.jmena.get(k.firma) || 0) + 1);
    if (k.skupina) f.skupiny.add(k.skupina);
    const m = mesic(f, ym);
    m.utrata += Number(u.castka) || 0;
    m.pocet += Number(u.pocet) || 0;
    m.auta.add(k.spz || k.osobni);
    f.auta.add(k.osobni);
    f.osobni.add(String(k.osobni).toUpperCase());
  }
  const neprirazene = [];
  for (const p of data?.platby || []) {
    const castka = Number(p.castka) || 0;
    const platba = { ...p, castka, mesicVs: mesicZVs(p.vs) };
    if (!p.prirazeno) { neprirazene.push(platba); continue; }
    if (!p.firma) continue; // ručně „není od flotily“
    const klic = alias[p.firma] || p.firma;
    firma(klic).platby.push(platba);
  }
  const rucne = new Map((data?.mesice || []).map((m) => [`${alias[m.firma] || m.firma}|${String(m.mesic).slice(0, 7)}`, m]));

  const vysledek = [];
  for (const f of firmy.values()) {
    // platby s VS faktury jdou rovnou k měsíci, ostatní do společné hromádky
    let hromadka = 0;
    for (const p of [...f.platby].sort((a, b) => String(a.datum).localeCompare(String(b.datum)))) {
      if (p.mesicVs && p.mesicVs >= od && p.mesicVs < ted) {
        const m = mesic(f, p.mesicVs);
        m.platby.push(p);
        m.zaplaceno += p.castka;
      } else if (!p.mesicVs || p.mesicVs >= ted) hromadka += p.castka;
    }
    const mesice = [...f.mesice.values()].filter((m) => m.mesic >= od).sort((a, b) => a.mesic.localeCompare(b.mesic));
    let dluh = 0;
    let ceka = 0;
    for (const m of mesice) {
      const r = rucne.get(`${f.klic}|${m.mesic}`);
      m.splatnost = splatnostFlotily(m.mesic, stav.splatnost_dni ?? 21);
      m.poznamka = r?.poznamka || null;
      if (m.mesic >= ted) m.stav = 'bezi';
      else if (BEZ_FAKTURY.has(f.druh)) m.stav = f.druh;
      else if (r?.stav === 'nefakturovat') m.stav = 'nefakturovat';
      else if (r?.stav === 'zaplaceno') m.stav = 'rucne';
      else if (m.platby.length) m.stav = 'zaplaceno';
      else if (m.utrata <= 0) m.stav = 'nefakturovat';
      else {
        const treba = Math.round(m.utrata * (1 - tol));
        if (hromadka >= treba - 1) {
          hromadka -= treba;
          m.stav = 'zaplaceno';
          m.zHromadky = true;
        } else m.stav = String(dnes) > m.splatnost ? 'dluzi' : 'ceka';
      }
      if (m.stav === 'dluzi') dluh += m.utrata;
      if (m.stav === 'ceka') ceka += m.utrata;
      m.auta = m.auta.size;
    }
    const jmeno = f.klic === 'vouchery' ? NAZEV_VOUCHERY
      : [...f.jmena.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || f.platby[0]?.nazev || f.klic;
    const posledni = [...f.platby].sort((a, b) => String(b.datum).localeCompare(String(a.datum)))[0] || null;
    vysledek.push({
      klic: f.klic, jmeno, aut: f.auta.size, osobni: [...f.osobni], skupiny: [...f.skupiny], fakturovat: f.fakturovat, rucneFakturovat: f.rucneFakturovat,
      ucty: f.ucty, mesice, platby: f.platby, posledniPlatba: posledni,
      dluh: Math.round(dluh * 100) / 100, ceka: Math.round(ceka * 100) / 100,
      mesicuDluh: mesice.filter((m) => m.stav === 'dluzi').length,
      druh: f.druh, rucneDruh: f.rucneDruh,
      stav: BEZ_FAKTURY.has(f.druh) ? f.druh : !f.fakturovat ? 'nefakturuje' : dluh > 0 ? 'dluzi' : ceka > 0 ? 'ceka' : 'ok',
      utrataCelkem: mesice.reduce((a, m) => a + (m.stav === 'bezi' ? 0 : m.utrata), 0),
      utrataTed: mesice.find((m) => m.mesic === ted)?.utrata || 0,
    });
  }
  const poradi = { dluzi: 0, ceka: 1, ok: 2, nefakturuje: 3, zamestnanci: 4, zdarma: 5 };
  vysledek.sort((a, b) => poradi[a.stav] - poradi[b.stav] || b.dluh - a.dluh || b.ceka - a.ceka || b.utrataCelkem - a.utrataCelkem || a.jmeno.localeCompare(b.jmeno, 'cs'));
  // dlužníci a čekající jen mezi firmami (flotilami); QR kódy soukromých osob zvlášť, karty zdarma nikdy (jen kolik umyli)
  const fakt = vysledek.filter((f) => f.fakturovat && f.druh === 'flotila');
  const qr = vysledek.filter((f) => f.fakturovat && f.druh === 'qr');
  const skupina = (druh) => {
    const firmy = vysledek.filter((f) => f.druh === druh);
    const mesice = {};
    for (const f of firmy) for (const m of f.mesice) mesice[m.mesic] = (mesice[m.mesic] || 0) + m.utrata;
    return { firmy, mesice, ted: mesice[ted] || 0, osobni: firmy.flatMap((f) => f.osobni) };
  };
  return {
    firmy: vysledek,
    dluznici: fakt.filter((f) => f.stav === 'dluzi'),
    dluh: fakt.reduce((a, f) => a + f.dluh, 0),
    cekaji: fakt.filter((f) => f.stav === 'ceka'),
    ceka: fakt.reduce((a, f) => a + f.ceka, 0),
    cekajicich: fakt.filter((f) => f.ceka > 0).length,
    zaplatili: fakt.filter((f) => f.stav === 'ok' && f.mesice.some((m) => m.stav === 'zaplaceno' || m.stav === 'rucne')),
    flotil: fakt.length,
    qr: {
      firmy: qr,
      dluznici: qr.filter((f) => f.stav === 'dluzi'),
      dluh: qr.reduce((a, f) => a + f.dluh, 0),
      ceka: qr.reduce((a, f) => a + f.ceka, 0),
      neproplaceno: qr.reduce((a, f) => a + f.dluh + f.ceka, 0),
    },
    zamestnanci: skupina('zamestnanci'),
    zdarma: skupina('zdarma'),
    // nepřiřazené platby: nejdřív ty s VS faktury flotile (skoro jistě od firmy), pak ostatní
    neprirazene: neprirazene.sort((a, b) => (b.mesicVs ? 1 : 0) - (a.mesicVs ? 1 : 0) || String(b.datum).localeCompare(String(a.datum))),
    nezname: { osob: nezname.osob.size, utrata: Math.round(nezname.utrata), karty: [...nezname.karty.values()].sort((a, b) => b.utrata - a.utrata) },
    od, ted,
  };
}

/** Druhy karet ve flotilách (db/029, 030): jak se v appce jmenují. */
export const DRUHY_FLOTIL = {
  flotila: { nazev: 'Flotila (firma)', kratce: 'flotila' },
  qr: { nazev: 'QR kód (soukromá osoba)', kratce: 'QR kód' },
  zamestnanci: { nazev: 'Zaměstnanci – pracovní QR kód', kratce: 'zaměstnanci' },
  zdarma: { nazev: 'Mytí zdarma (Erikova skupina)', kratce: 'mytí zdarma' },
};
/** Druhy, které se nikdy nefakturují ani nejsou dluh – jen kolik umyli. */
const BEZ_FAKTURY = new Set(['zamestnanci', 'zdarma']);

/**
 * Platby z A5 po měsících pro Tržby (Michal 5. 12.: „v přehledu tržeb výpis, kolik dělaly platby kartou za vysavače
 * a za kolik promyli lidi, co to mají zdarma“): z plateb po dnech (a5_den) vysavače kartou a z útraty karet s osobním
 * číslem flotily, QR kódy, zdarma a ostatní (vouchery, kredit, neznámé karty). Vrací Map 'YYYY-MM' → součty.
 */
export function a5Mesice({ flotily = null, dny = [], dnes = dnesISO() } = {}) {
  const out = new Map();
  const odDnu = String(flotily?.stav?.a5_dny_od || '').slice(0, 10) || null;
  const mesic = (ym) => {
    if (!out.has(ym)) {
      out.set(ym, { mesic: ym, vysavaceKarta: 0, vysavaceOsobni: 0, vysavacuPlateb: 0, boxyKarta: 0, flotily: 0, qr: 0, zamestnanci: 0, zdarma: 0, ostatni: 0,
        dny: false, utrata: false, castecne: Boolean(odDnu && `${ym}-01` < odDnu && odDnu.slice(0, 7) === ym) });
    }
    return out.get(ym);
  };
  for (const d of dny || []) {
    const x = mesic(String(d.den).slice(0, 7));
    x.dny = true;
    if (/^vys/.test(d.zarizeni)) {
      x.vysavaceKarta += Number(d.karta) || 0;
      x.vysavaceOsobni += Number(d.osobni) || 0;
      x.vysavacuPlateb += Number(d.pocet_karta) || 0;
    } else if (/^box/.test(d.zarizeni)) x.boxyKarta += Number(d.karta) || 0;
  }
  if (flotily) {
    const p = stavFlotil(flotily, dnes);
    for (const f of p.firmy) {
      const k = BEZ_FAKTURY.has(f.druh) ? f.druh : !f.fakturovat ? 'ostatni' : f.druh === 'qr' ? 'qr' : 'flotily';
      for (const m of f.mesice) { const x = mesic(m.mesic); x[k] += m.utrata; x.utrata = true; }
    }
    for (const n of p.nezname.karty) for (const [ym, castka] of Object.entries(n.mesice)) { const x = mesic(ym); x.ostatni += castka; x.utrata = true; }
  }
  for (const x of out.values()) for (const k of ['vysavaceKarta', 'vysavaceOsobni', 'boxyKarta', 'flotily', 'qr', 'zamestnanci', 'zdarma', 'ostatni']) x[k] = Math.round(x[k]);
  return out;
}

// ---------- Mytí po dnech a pracovní QR kódy zaměstnanců (Michal 5. 12., db/030, server webu 1.39) ----------
/** Platby jedním QR kódem na stejném místě do 20 minut od předchozí = jedno mytí (stejně jako galerie na webu). */
export const MEZERA_MYTI_MIN = 20;
/** Kolik minut před příchodem a po odchodu se mytí ještě počítá do směny (zkouška těsně před píchnutím). */
export const TOLERANCE_SMENY_MIN = 15;

/**
 * Platby z A5 jednotlivě (a5_pouziti) seskupené do mytí: stejná karta, stejné místo (když ho server zná), mezera
 * nejvýš MEZERA_MYTI_MIN minut. Vrací mytí od nejstaršího: { osobni, od, do, zarizeni, castka, plateb, den }.
 */
export function mytiZPlateb(pouziti) {
  const serazene = (pouziti || []).filter((p) => p && p.cas && p.osobni)
    .map((p) => ({ ...p, osobni: String(p.osobni).toUpperCase(), t: Date.parse(p.cas) }))
    .filter((p) => Number.isFinite(p.t))
    .sort((a, b) => a.osobni.localeCompare(b.osobni) || a.t - b.t);
  const out = [];
  let cur = null;
  for (const p of serazene) {
    if (cur && cur.osobni === p.osobni && (cur.zarizeni || null) === (p.zarizeni || null) && p.t - cur.tDo <= MEZERA_MYTI_MIN * 60e3) {
      cur.tDo = p.t;
      cur.do = p.cas;
      cur.castka += Number(p.castka) || 0;
      cur.plateb++;
      continue;
    }
    cur = { osobni: p.osobni, od: p.cas, do: p.cas, tOd: p.t, tDo: p.t, zarizeni: p.zarizeni || null, castka: Number(p.castka) || 0, plateb: 1, den: dnesISO(new Date(p.t)) };
    out.push(cur);
  }
  return out.sort((a, b) => a.tOd - b.tOd);
}

/**
 * Mytí vybraných karet po měsících a dnech (nejnovější první): Map 'YYYY-MM' → [{ den, castka, pocet, myti: [...] }].
 * Pro rozbalovací přehled „po dnech“ u každé firmy, QR kódu, zaměstnanců i mytí zdarma.
 */
export function mytiPoDnech(pouziti, osobni) {
  const chci = new Set([...(osobni || [])].map((x) => String(x).toUpperCase()));
  const dny = new Map();
  for (const m of mytiZPlateb((pouziti || []).filter((p) => chci.has(String(p.osobni).toUpperCase())))) {
    if (!dny.has(m.den)) dny.set(m.den, { den: m.den, castka: 0, pocet: 0, myti: [] });
    const d = dny.get(m.den);
    d.castka += m.castka;
    d.pocet++;
    d.myti.push(m);
  }
  const mesice = new Map();
  for (const d of [...dny.values()].sort((a, b) => b.den.localeCompare(a.den))) {
    const ym = d.den.slice(0, 7);
    if (!mesice.has(ym)) mesice.set(ym, []);
    mesice.get(ym).push(d);
  }
  return mesice;
}

/** Úseky docházky po dnech: Map den → [{ kdo, od, do }] (ms). Otevřený úsek platí do konce dne, dnes do teď. */
export function usekyDochazky(dochazka = [], osoby = [], ted = Date.now()) {
  const jmeno = new Map((osoby || []).map((o) => [o.id, o.jmeno]));
  const konecDne = (den) => Date.parse(okamzikVPraze(pridejDny(den, 1), '00:00'));
  const useky = new Map();
  for (const u of dochazka || []) {
    if (!u?.prichod) continue;
    const od = Date.parse(u.prichod);
    if (!Number.isFinite(od)) continue;
    const den = u.den || dnesISO(new Date(od));
    const do_ = u.odchod ? Date.parse(u.odchod) : Math.min(ted, konecDne(den));
    if (!useky.has(den)) useky.set(den, []);
    useky.get(den).push({ kdo: jmeno.get(u.osoba_id) || 'někdo', od, do: Math.max(od, do_) });
  }
  return useky;
}

/**
 * Kdo byl v práci při mytí od tOd do tDo (ms): { stav: 'smena' | 'mimo' | 'nikdo', kdo: [jména] }. Ve směně = píchnutý
 * (± TOLERANCE_SMENY_MIN minut); mimo = ten den někdo píchnutý byl, ale ne v tu chvíli (kdo = ti, co si ten den píchli).
 */
export function kdoBylVPraci(useky, tOd, tDo = tOd) {
  const tol = TOLERANCE_SMENY_MIN * 60e3;
  const dne = (useky?.get(dnesISO(new Date(tOd))) || []);
  const vSmene = [...new Set(dne.filter((u) => u.od - tol <= tDo && tOd <= u.do + tol).map((u) => u.kdo))];
  return { stav: vSmene.length ? 'smena' : dne.length ? 'mimo' : 'nikdo', kdo: vSmene.length ? vSmene : [...new Set(dne.map((u) => u.kdo))] };
}

/**
 * Pracovní QR kódy zaměstnanců (Michal 5. 12.: „abych viděl, jestli ty QR kódy nepoužívají mimo své směny a kolik na
 * nich protočili; QR přiřazuj podle toho, kdo si ten den píchnul“). Každé mytí se přiřadí tomu, kdo byl v tu chvíli
 * píchnutý v docházce (± TOLERANCE_SMENY_MIN minut); když nikdo, tak tomu, kdo si ten den píchnul – to je „mimo směnu“;
 * a když ten den nikdo, „nikdo v práci“. Otevřený úsek docházky platí do konce dne (dnes do teď).
 * Vrací { myti (nejnovější první, s kdo/stav), mesice: Map ym → { castka, pocet, smena, mimo, nikdo, lide: Map jméno → {…} } }.
 */
export function zamestnanciQr({ pouziti = [], osobni = [], dochazka = [], osoby = [], ted = Date.now() } = {}) {
  const useky = usekyDochazky(dochazka, osoby, ted);
  const prazdne = () => ({ castka: 0, pocet: 0 });
  const mesice = new Map();
  const mesic = (ym) => {
    if (!mesice.has(ym)) mesice.set(ym, { castka: 0, pocet: 0, smena: prazdne(), mimo: prazdne(), nikdo: prazdne(), lide: new Map() });
    return mesice.get(ym);
  };
  const chci = new Set([...(osobni || [])].map((x) => String(x).toUpperCase()));
  const myti = mytiZPlateb((pouziti || []).filter((p) => chci.has(String(p.osobni).toUpperCase())));
  for (const m of myti) {
    Object.assign(m, kdoBylVPraci(useky, m.tOd, m.tDo));
    const x = mesic(m.den.slice(0, 7));
    x.castka += m.castka;
    x.pocet++;
    x[m.stav].castka += m.castka;
    x[m.stav].pocet++;
    for (const k of m.kdo) {
      if (!x.lide.has(k)) x.lide.set(k, { jmeno: k, castka: 0, pocet: 0, mimo: 0, mimoKc: 0, spolu: 0 });
      const l = x.lide.get(k);
      if (m.stav === 'smena') {
        l.castka += m.castka;
        l.pocet++;
        if (m.kdo.length > 1) l.spolu++;
      } else {
        l.mimo++;
        l.mimoKc += m.castka;
      }
    }
  }
  return { myti: myti.slice().reverse(), mesice };
}

// ---------- Zápisník (Michal 3. 12.: úkolníček a zápisník v jednom, s připomínkou, sdílený jen se mnou, s vybranými nebo se všemi) ----------
/** Starší připomínky (telefon dlouho bez signálu) se už neukazují ani neposílají – stejně jako v databázi. */
export const PRIPOMINKA_STARA_MS = 6 * 3600e3;
const KRATKE_DNY = ['', 'po', 'út', 'st', 'čt', 'pá', 'so', 'ne'];

/** Vidí člověk zápis? (stejně jako databáze) */
export function vidiZapis(z, osobaId) {
  return !!z && (z.osoba_id === osobaId || z.viditelnost === 'vsichni' || (z.viditelnost === 'vybrani' && (z.komu || []).includes(osobaId)));
}

/** Čas připomínky česky: „dnes 14:30“, „zítra 8:00“, „čt 10. 12. 9:00“, „10. 1. 2028 9:00“. */
export function textPripominky(ts, ted = new Date()) {
  if (!ts) return '';
  const den = dnesISO(new Date(ts));
  const dnes = dnesISO(ted);
  const r = rozdilDni(dnes, den);
  const cas = formatCas(ts);
  if (r === 0) return `dnes ${cas}`;
  if (r === 1) return `zítra ${cas}`;
  if (r === -1) return `včera ${cas}`;
  if (r > 1 && r < 7) return `${KRATKE_DNY[denVTydnu(den)]} ${formatDatum(den)} ${cas}`;
  return `${formatDatum(den, den.slice(0, 4) !== dnes.slice(0, 4))} ${cas}`;
}

/**
 * Rychlé volby připomínky: [klíč, popis, čas ISO]. Odpoledne v 15:00 (Michal 10. 12.: „v šest už tam nikdo nebývá“)
 * jen dokud je do něj aspoň půl hodiny; pondělí, když není zítra.
 */
export function volbyPripominky(ted = new Date()) {
  const dnes = dnesISO(ted);
  const out = [['hodina', 'Za hodinu', new Date(+ted + 3600e3).toISOString()]];
  const odpoledne = okamzikVPraze(dnes, '15:00');
  if (new Date(odpoledne) - ted > 30 * 60e3) out.push(['odpoledne', 'Dnes v 15:00', odpoledne]);
  out.push(['rano', 'Zítra v 8:00', okamzikVPraze(pridejDny(dnes, 1), '08:00')]);
  const doPondeli = (8 - denVTydnu(dnes)) % 7 || 7;
  if (doPondeli > 1) out.push(['pondeli', 'V pondělí v 8:00', okamzikVPraze(pridejDny(dnes, doPondeli), '08:00')]);
  return out;
}

// ---------- Prodej QR a voucherů s vyúčtováním (Michal 19. 12., db/057) ----------
export const DRUHY_PRODEJE = {
  voucher500: { nazev: 'Voucher 500 Kč', cena: 500, kredit: 550, obrazek: 'ikony/voucher-500.webp' },
  voucher1000: { nazev: 'Voucher 1 000 Kč', cena: 1000, kredit: 1100, obrazek: 'ikony/voucher-1000.webp' },
  qr: { nazev: 'Dobití QR', cena: null },
};
/** Sekce se ukáže, až je v databázi (db/057 zakládá i nastavení vouchery_pocty). Do té doby appka prodej nikde nenabízí. */
export const prodejZapnuty = (nastaveni) => Boolean(nastaveni?.vouchery_pocty);
/** Kolik nabít na QR při platbě hotově u obsluhy: 10 % navíc (web → Výhody). */
export const kreditQr = (castka) => Math.round(Number(castka) * 1.1);
/** Číslo voucheru jednotně: „012“ je „12“; delší čísla a kódy zůstanou, jak jsou (stejně db/057). */
export function cisloVoucheru(x) {
  const c = String(x ?? '').trim().toUpperCase();
  return /^\d{1,4}$/.test(c) ? String(Number(c)) : c;
}
/** Co je s číslem voucheru špatně, nebo null. Vánoční 2026: 1–50 za 500 Kč, 51–100 za 1 000 Kč. prodana = už prodaná čísla. */
export function chybaCislaVoucheru(cislo, druh, prodana = []) {
  const c = cisloVoucheru(cislo);
  const n = /^\d{1,3}$/.test(c) ? Number(c) : 0;
  if (druh === 'voucher500' && n >= 51 && n <= 100) return `Číslo ${c} má voucher za 1 000 Kč.`;
  if (druh === 'voucher1000' && n >= 1 && n <= 50) return `Číslo ${c} má voucher za 500 Kč.`;
  if (c && prodana.includes(c)) return `Voucher č. ${c} už je zapsaný jako prodaný.`;
  return null;
}
/** „č. 12, 13“, „č. 12 (u 2 ks číslo chybí)“, „bez čísla“; u QR null. */
export function cislaProdeje(p) {
  if (p.druh === 'qr') return null;
  const chybi = p.kusu - (p.cisla?.length || 0);
  if (!p.cisla?.length) return 'bez čísla';
  return `č. ${p.cisla.join(', ')}${chybi > 0 ? ` (u ${chybi} ks číslo chybí)` : ''}`;
}
/** „2× Voucher 500 Kč“, „Dobití QR“ */
export const nazevProdeje = (p) => `${p.kusu > 1 ? `${p.kusu}× ` : ''}${(DRUHY_PRODEJE[p.druh] || { nazev: p.druh }).nazev}`;
export const kVyuctovani = (p) => !p.zruseno && !p.vyuctovano;
const soucetPlatby = (prodeje, platba) => prodeje.filter((p) => p.platba === platba).reduce((a, p) => a + Number(p.castka), 0);
/** Nevyúčtované prodeje po lidech: kolik má kdo hotově u sebe a kolik šlo na účet. Nejvíc hotovosti první. */
export function vyuctovaniLidi(prodeje) {
  const lide = new Map();
  for (const p of prodeje.filter(kVyuctovani)) lide.set(p.osoba_id, [...(lide.get(p.osoba_id) || []), p]);
  return [...lide].map(([osoba_id, jeho]) => ({ osoba_id, prodeje: jeho.sort((a, b) => (a.den + a.zapsano < b.den + b.zapsano ? -1 : 1)),
    hotove: soucetPlatby(jeho, 'hotove'), ucet: soucetPlatby(jeho, 'ucet') }))
    .sort((a, b) => b.hotove - a.hotove || b.ucet - a.ucet);
}

// ---------- Podněty ke zlepšení a nápady (Michal 19. 12., db/056) ----------
export const STAVY_PODNETU = [['novy', '🆕 Nový', 'modry'], ['resime', '🔧 Řešíme', 'oranzovy'], ['hotovo', '✅ Hotovo', 'zeleny'], ['ted_ne', '✋ Teď ne', '']];
export const stavPodnetu = (stav) => STAVY_PODNETU.find(([k]) => k === stav) || STAVY_PODNETU[0];
/** Podněty podle stavu: nové od nejstaršího (ať žádný nezapadne), ostatní od nejnovějšího. */
export function roztridPodnety(podnety) {
  const podle = (pole, smer) => (a, b) => (a[pole] === b[pole] ? 0 : (a[pole] || '') < (b[pole] || '') ? -smer : smer);
  return {
    nove: podnety.filter((p) => p.stav === 'novy').sort(podle('vytvoreno', 1)),
    resime: podnety.filter((p) => p.stav === 'resime').sort(podle('vytvoreno', -1)),
    vyrizene: podnety.filter((p) => p.stav === 'hotovo' || p.stav === 'ted_ne').sort(podle('vyrizeno', -1)),
  };
}
/**
 * Kdo přišel s nejvíc nápady (Michal 19. 12.: „ať je vidět, kdo s čím přišel, ať se mohou předhánět“): nejdřív rozhodují
 * uskutečněné, pak všechny napsané. Správce o nápadech rozhoduje, proto v pořadí není. Stejný výsledek = stejné místo.
 * Soukromé se nepočítají: tým by z pořadí poznal, že někdo psal jen správci, a každý by viděl jiné pořadí.
 */
export function poradiNapadu(podnety, osoby = []) {
  const spravci = new Set(osoby.filter((o) => o.role === 'spravce').map((o) => o.id));
  const lide = new Map();
  for (const p of podnety) {
    if (!p.osoba_id || p.soukromy || spravci.has(p.osoba_id)) continue;
    const c = lide.get(p.osoba_id) || { osoba_id: p.osoba_id, napadu: 0, hotovych: 0 };
    c.napadu += 1;
    if (p.stav === 'hotovo') c.hotovych += 1;
    lide.set(p.osoba_id, c);
  }
  const poradi = [...lide.values()].sort((a, b) => b.hotovych - a.hotovych || b.napadu - a.napadu);
  poradi.forEach((c, i) => {
    const pred = poradi[i - 1];
    c.misto = pred && pred.hotovych === c.hotovych && pred.napadu === c.napadu ? pred.misto : i + 1;
  });
  return poradi;
}
export const textNapadu = (n) => `${n} ${n === 1 ? 'nápad' : n >= 2 && n <= 4 ? 'nápady' : 'nápadů'}`;
/** Kdo kromě autora uvidí soukromý podnět: jména správců („Michal“, „Michal a Petr“). Čte je každý správce (db/056). */
export function jmenaSpravcu(osoby = []) {
  const jmena = osoby.filter((o) => o.role === 'spravce' && o.aktivni !== false).map((o) => o.jmeno);
  return jmena.length > 1 ? `${jmena.slice(0, -1).join(', ')} a ${jmena.at(-1)}` : jmena[0] || 'správce';
}
/** Co má člověk vidět na úvodu: správce nové podněty od ostatních, autor odpovědi, které ještě neviděl. */
export function podnetyNaUvod(podnety, ja) {
  if (!ja) return { nove: [], odpovedi: [] };
  return {
    nove: ja.role === 'spravce' ? roztridPodnety(podnety).nove.filter((p) => p.osoba_id !== ja.id) : [],
    odpovedi: podnety.filter((p) => p.osoba_id === ja.id && p.vyrizeno && !p.videl_autor && p.vyridil !== ja.id),
  };
}

// ---------- Ohlasy z Instagramu a Facebooku (Michal 28. 12., db/061) ----------
export const DRUHY_OHLASU = { komentar: ['💬', 'Komentář'], zprava: ['✉️', 'Zpráva'], oznaceni: ['🏷️', 'Označení'], pozvanka: ['🤝', 'Pozvánka ke spolupráci'], recenze: ['⭐', 'Recenze'] };
export const SITE_OHLASU = { ig: ['Instagram', 'na Instagramu'], fb: ['Facebook', 'na Facebooku'] };
/** Vyřízené: štítek a barva. */
export const STAVY_OHLASU = { odpovezeno: ['✅ Odpovězeno', 'zeleny'], prijato: ['✅ Přijato', 'zeleny'], odmitnuto: ['Odmítnuto', ''], rucne: ['✅ Vyřízeno ručně', 'zeleny'],
  jinde: ['Odpovězeno mimo appku', 'modry'], preskoceno: ['Necháno být', ''] };
/** Kde to je: soukromá zpráva z Facebooku je v Messengeru. */
export const sitOhlasu = (o) => (o.sit === 'fb' && o.druh === 'zprava' ? ['Messenger', 'v Messengeru'] : SITE_OHLASU[o.sit] || ['', '']);
export const nazevOhlasu = (o) => `${(DRUHY_OHLASU[o.druh] || ['', 'Ohlas'])[1]} ${sitOhlasu(o)[1]}`.trim();
/** Kolik ms zbývá na odpověď z appky: na soukromou zprávu dá Meta 24 hodin od té poslední. null = tohle čas nemá. */
export const zbyvaNaZpravu = (o, ted = Date.now()) => (o.druh === 'zprava' ? Math.max(0, Date.parse(o.kdy) + 24 * 3600e3 - ted) : null);
export const zbyvaSlovy = (ms) => (ms >= 3600e3 ? `${Math.floor(ms / 3600e3)} h` : `${Math.max(1, Math.floor(ms / 60e3))} min`);
export const cekaOhlas = (o) => o.stav === 'novy' || o.stav === 'odesila';
/** Co čeká na reakci a co je vyřízené, obojí od nejnovějšího. Staré z prvního stažení se neukazují. */
export function roztridOhlasy(seznam) {
  const od = (pole) => (a, b) => ((a[pole] || '') < (b[pole] || '') ? 1 : -1);
  return {
    cekaji: seznam.filter(cekaOhlas).sort(od('kdy')),
    vyrizene: seznam.filter((o) => STAVY_OHLASU[o.stav]).sort(od('vyrizeno')),
  };
}
/** Claude zrovna píše návrhy (když to trvá moc dlouho, už se na ně nečeká). */
export const claudePise = (o, ted = Date.now()) => {
  const od = ted - Date.parse(o.navrh_od || '');
  return od > -60e3 && od < 3 * 60e3;
};
export const pocetNavrhu = (n) => `${n} ${n >= 2 && n <= 4 ? 'návrhy' : 'návrhů'}`;
/** Je v políčku něco majitelova, a ne beze změny vybraný návrh? Z toho pak Claude udělá tři celé odpovědi. */
export const vlastniOdpoved = (o, text) => Boolean(String(text || '').trim()) && !(o.navrhy || []).includes(String(text).trim());
const DOPLN_OHLAS = '[doplň]';
export const MAX_OHLAS = 1000;
/** Proč odpověď ještě nejde odeslat (stejná pravidla hlídá funkce ohlasy), nebo null. */
export function chybaOdpovedi(text, o = null) {
  const t = String(text || '').trim();
  if (!t) return 'Napiš odpověď.';
  if (t.length > MAX_OHLAS) return `Odpověď je moc dlouhá (nejvýš ${MAX_OHLAS} znaků).`;
  if (o?.druh === 'zprava' && o.sit === 'ig' && new TextEncoder().encode(t).length > 1000) return 'Na zprávu v Instagramu je to moc dlouhé (vejde se zhruba 850 znaků).';
  return t.toLowerCase().includes(DOPLN_OHLAS) ? `Doplň místo ${DOPLN_OHLAS} v textu, pak to pošli.` : null;
}
export const pocetOhlasu = (n) => `${n} ${n === 1 ? 'ohlas' : n >= 2 && n <= 4 ? 'ohlasy' : 'ohlasů'}`;
/** „před 3 min“, „před 2 h“, starší ne (volající ukáže datum). */
export function predChvili(kdy, ted = Date.now()) {
  const minut = Math.floor((ted - Date.parse(kdy)) / 60e3);
  if (!(minut >= 0 && minut < 12 * 60)) return null;
  return minut < 1 ? 'právě teď' : minut < 60 ? `před ${minut} min` : `před ${Math.floor(minut / 60)} h`;
}

/**
 * Zápisník po skupinách: otevřené úkoly (nejdřív s připomínkou podle času, pak nejnovější), poznámky (nejnovější),
 * hotové úkoly za posledních 30 dní (naposledy odškrtnuté nahoře, nejvýš 50).
 */
export function roztridZapisnik(polozky, ted = new Date()) {
  const poCase = (a, b) => (a.pripomenout && b.pripomenout ? (a.pripomenout < b.pripomenout ? -1 : 1)
    : a.pripomenout ? -1 : b.pripomenout ? 1 : (a.vytvoreno < b.vytvoreno ? 1 : -1));
  const mez = new Date(+ted - 30 * 86400e3).toISOString();
  return {
    ukoly: polozky.filter((z) => z.ukol && !z.hotovo).sort(poCase),
    poznamky: polozky.filter((z) => !z.ukol).sort((a, b) => (a.vytvoreno < b.vytvoreno ? 1 : -1)),
    hotove: polozky.filter((z) => z.ukol && z.hotovo && z.hotovo >= mez).sort((a, b) => (a.hotovo < b.hotovo ? 1 : -1)).slice(0, 50),
  };
}

/** Klíč ukázané připomínky: po přeplánování na jiný čas se ukáže znovu. */
export const klicPripominky = (z) => `${z.id}@${z.pripomenout}`;

/** Připomínky, které má otevřená appka ukázat: čas nastal (ne víc než před 6 h), úkol není hotový, ještě neukázaná. */
export function pripominkyKUkazani(polozky, osobaId, videne, ted = new Date()) {
  const t = +ted;
  return polozky.filter((z) => z.pripomenout && !z.hotovo && vidiZapis(z, osobaId) && !videne.has(klicPripominky(z))
    && +new Date(z.pripomenout) <= t && +new Date(z.pripomenout) > t - PRIPOMINKA_STARA_MS)
    .sort((a, b) => (a.pripomenout < b.pripomenout ? -1 : 1));
}

/** Úkoly na úvod: otevřené s připomínkou do konce dne (i zmeškané) a nové úkoly od ostatních za poslední 2 dny. */
export function zapisnikNaDnes(polozky, osobaId, ted = new Date()) {
  const dnes = dnesISO(ted);
  const nedavno = new Date(+ted - 2 * 86400e3).toISOString();
  return polozky.filter((z) => z.ukol && !z.hotovo && vidiZapis(z, osobaId)
    && ((z.pripomenout && dnesISO(new Date(z.pripomenout)) <= dnes) || (z.osoba_id !== osobaId && z.vytvoreno >= nedavno)))
    .sort((a, b) => String(a.pripomenout || '9').localeCompare(String(b.pripomenout || '9')) || (a.vytvoreno < b.vytvoreno ? 1 : -1));
}

/**
 * Připomínky při příchodu do práce (Michal 7. 12.: „Když si píchnu, vyskočí to na mě.“): co člověk vidí, má
 * „📍 Při příchodu do práce“, není hotové a při příchodu mu to ještě nevyskočilo (prichod_videli, db/036). Od nejstaršího.
 */
export function pripominkyPriPrichodu(polozky, osobaId) {
  return (polozky || []).filter((z) => z.pri_prichodu && !z.hotovo && vidiZapis(z, osobaId) && !(z.prichod_videli || []).includes(osobaId))
    .sort((a, b) => (a.vytvoreno < b.vytvoreno ? -1 : a.vytvoreno > b.vytvoreno ? 1 : 0));
}

/**
 * Připomínky při odchodu z práce (Michal 10. 12.: „přidej upozornění při odchodu z práce“): jako při příchodu, jen
 * s „🚪 Při odchodu z práce“ a vyskočí po ťuknutí ODCHOD (odchod_videli, db/040). Od nejstaršího.
 */
export function pripominkyPriOdchodu(polozky, osobaId) {
  return (polozky || []).filter((z) => z.pri_odchodu && !z.hotovo && vidiZapis(z, osobaId) && !(z.odchod_videli || []).includes(osobaId))
    .sort((a, b) => (a.vytvoreno < b.vytvoreno ? -1 : a.vytvoreno > b.vytvoreno ? 1 : 0));
}

/** Zápis po částech (Michal 7. 12.: první řádek je nadpis): { nadpis, podrobnosti }. */
export function rozdelZapis(text) {
  const t = String(text ?? '').replace(/\r\n?/g, '\n').trim();
  const i = t.indexOf('\n');
  return i < 0 ? { nadpis: t, podrobnosti: '' } : { nadpis: t.slice(0, i).trim(), podrobnosti: t.slice(i + 1).trim() };
}

/** Nadpis a podrobnosti zpátky do jednoho textu (nadpis na prvním řádku). Bez nadpisu je nadpisem první řádek podrobností. */
export function slozZapis(nadpis, podrobnosti) {
  return [String(nadpis ?? '').replace(/\s*[\r\n]+\s*/g, ' ').trim(), String(podrobnosti ?? '').replace(/\r\n?/g, '\n').trim()]
    .filter(Boolean).join('\n');
}

/**
 * Trend naměřené teploty (Michal 3. 12.): šipka a o kolik se změnila za hodinu (a za 3 hodiny, když je to víc vidět).
 * Pod 0,3 °C za hodinu je teplota stálá. Bez údaje o změně null.
 */
export function trendTeploty(n) {
  const z1 = Number.isFinite(n?.zmena_1h) ? n.zmena_1h : null;
  const z3 = Number.isFinite(n?.zmena_3h) ? n.zmena_3h : null;
  if (z1 == null && z3 == null) return null;
  const zmena = (z) => `${z > 0 ? '+' : z < 0 ? '−' : '±'}${Math.abs(z).toFixed(1).replace('.', ',')} °C`;
  const hlavni = z1 ?? z3 / 3;
  const smer = Math.abs(hlavni) < 0.3 ? 'stala' : hlavni > 0 ? 'roste' : 'klesa';
  const sipka = { stala: '→', roste: '↗', klesa: '↘' }[smer];
  const casti = [];
  if (z1 != null) casti.push(smer === 'stala' ? `drží se (${zmena(z1)} za hodinu)` : `${zmena(z1)} za hodinu`);
  if (z3 != null && (z1 == null || Math.abs(z3) >= 1)) casti.push(`${zmena(z3)} za 3 h`);
  return { smer, sipka, text: casti.join(' · ') };
}

/**
 * Text odpovědi AI v chatu (Michal 7. 12.) → bloky k vykreslení bez HTML: odstavce a seznamy, v nich tučně (**x**)
 * a odkazy do appky ([text](#/servis)). Jiné odkazy zůstanou textem. Vrací [{ typ: 'odstavec' | 'seznam', radky: [[úsek…]] }],
 * úsek = { t: 'text' | 'tucne' | 'odkaz', v, kam? }.
 */
export function castiChatu(text) {
  const useky = (radek) => {
    const vysledek = [];
    const re = /\*\*([^*]+)\*\*|\[([^\]]+)\]\((#\/[\w\-/?=&.%]*)\)/g;
    let posledni = 0;
    let m;
    while ((m = re.exec(radek))) {
      if (m.index > posledni) vysledek.push({ t: 'text', v: radek.slice(posledni, m.index) });
      vysledek.push(m[1] != null ? { t: 'tucne', v: m[1] } : { t: 'odkaz', v: m[2], kam: m[3] });
      posledni = re.lastIndex;
    }
    if (posledni < radek.length) vysledek.push({ t: 'text', v: radek.slice(posledni) });
    return vysledek;
  };
  const bloky = [];
  for (const radek of String(text ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    const r = radek.trimEnd();
    const polozka = /^\s*(?:[-•*]|\d+[.)])\s+(.*)$/.exec(r);
    const posledni = bloky[bloky.length - 1];
    if (!r.trim()) { if (posledni) posledni.konec = true; continue; }
    const obsah = polozka ? polozka[1] : r.replace(/^#{1,6}\s+/, '');
    const typ = polozka ? 'seznam' : 'odstavec';
    if (posledni && !posledni.konec && posledni.typ === typ) posledni.radky.push(useky(obsah));
    else bloky.push({ typ, radky: [useky(obsah)] });
  }
  return bloky.map(({ typ, radky }) => ({ typ, radky }));
}

// ---------- Úprava návodů (Michal 7. 12. 2026: „návody udělej editovací a ať můžu přidávat nové“) ----------
// Koncept = to, co se v editoru upravuje: { nazev, kategorie, uvod, naradi, dily, varovani (text po řádcích),
// kroky: [{ text, varovani, fotky: [{ id, popis, w, h, data? }] }], odkazy: [{ text, url }], fotka, aktivni }.
// Ostatní části obsahu (srovnání fotek, kalkulačka, kanystry, díl na skladě) editor nemění a zůstanou.
const radky = (t) => String(t || '').split('\n').map((x) => x.trim()).filter(Boolean);

/** Id nového návodu z názvu: bez diakritiky, malými, podtržítka, s krátkým náhodným koncem (nekoliduje). */
export function idNavodu(nazev, existujici = [], nahoda = () => Math.random().toString(36).slice(2, 6)) {
  const zaklad = bezDiakritiky(nazev).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30) || 'navod';
  const obsazeno = new Set(existujici);
  for (let i = 0; i < 20; i++) {
    const id = `${zaklad}_${nahoda()}`;
    if (!obsazeno.has(id) && id !== 'novy') return id;
  }
  return `${zaklad}_${Date.now().toString(36)}`;
}

/** Uložený návod → koncept pro editor. */
export function konceptNavodu(n = null) {
  const o = n?.obsah || {};
  return {
    nazev: n?.nazev || '',
    kategorie: n?.kategorie || 'ostatni',
    uvod: o.uvod || '',
    naradi: (o.naradi || []).join('\n'),
    dily: (o.dily || []).join('\n'),
    varovani: (o.varovani || []).join('\n'),
    kroky: (o.kroky || []).map((k) => ({ text: k.text || '', varovani: !!k.varovani, fotky: (k.fotky || []).map((f) => ({ ...f })) })),
    odkazy: (o.odkazy || []).map((x) => ({ text: x.text || '', url: x.url || '' })),
    fotka: o.fotka || null,
    aktivni: n ? n.aktivni !== false : true,
  };
}

/**
 * Koncept → { navod: { nazev, kategorie, aktivni, obsah }, chyba }. Prázdné kroky a odkazy vypadnou, seznamy po
 * řádcích, odkaz jen http(s). Titulní fotka musí být mezi fotkami (jinak první). Ostatní části obsahu zůstanou.
 */
export function navodZKonceptu(k, puvodni = null) {
  const nazev = String(k.nazev || '').trim().slice(0, 120);
  if (!nazev) return { chyba: 'Napiš název návodu.' };
  const kroky = (k.kroky || [])
    .map((x) => ({ text: String(x.text || '').trim(), varovani: !!x.varovani, fotky: (x.fotky || []).filter((f) => f?.id) }))
    .filter((x) => x.text || x.fotky.length)
    .map((x) => ({
      text: x.text,
      ...(x.varovani ? { varovani: true } : {}),
      ...(x.fotky.length ? { fotky: x.fotky.map((f) => ({ id: f.id, popis: String(f.popis || '').trim() || null, ...(f.w ? { w: f.w, h: f.h } : {}) })) } : {}),
    }));
  const odkazy = (k.odkazy || []).map((x) => ({ text: String(x.text || '').trim(), url: String(x.url || '').trim() }))
    .filter((x) => x.url);
  const spatny = odkazy.find((x) => !/^https?:\/\/\S+$/i.test(x.url));
  if (spatny) return { chyba: `Odkaz „${spatny.url}“ musí začínat http:// nebo https://.` };
  const stary = { ...(puvodni?.obsah || {}) };
  for (const klic of ['uvod', 'naradi', 'dily', 'varovani', 'kroky', 'odkazy', 'fotka']) delete stary[klic];
  const obsah = { ...stary };
  if (String(k.uvod || '').trim()) obsah.uvod = String(k.uvod).trim();
  if (radky(k.naradi).length) obsah.naradi = radky(k.naradi);
  if (radky(k.dily).length) obsah.dily = radky(k.dily);
  if (radky(k.varovani).length) obsah.varovani = radky(k.varovani);
  if (kroky.length) obsah.kroky = kroky;
  if (odkazy.length) obsah.odkazy = odkazy.map((x) => ({ text: x.text || x.url.replace(/^https?:\/\//i, '').split('/')[0], url: x.url }));
  const vsechnyFotky = [...(obsah.srovnani || []).map((s) => s.foto?.id), ...kroky.flatMap((x) => (x.fotky || []).map((f) => f.id))].filter(Boolean);
  const fotka = vsechnyFotky.includes(k.fotka) ? k.fotka : vsechnyFotky[0];
  if (fotka) obsah.fotka = fotka;
  if (!obsah.uvod && !kroky.length && !obsah.kalkulacka && !obsah.srovnani) return { chyba: 'Napiš aspoň úvod nebo jeden krok.' };
  return { navod: { nazev, kategorie: k.kategorie || 'ostatni', aktivni: k.aktivni !== false, obsah } };
}

/** Id všech fotek návodu (srovnání i kroky). */
export const idFotekNavodu = (n) => [...(n?.obsah?.srovnani || []).map((s) => s.foto?.id),
  ...(n?.obsah?.kroky || []).flatMap((k) => (k.fotky || []).map((f) => f.id))].filter(Boolean);

/** Fotky, které po uložení (nebo smazání) návodu nikdo nepoužívá – smazat z databáze. */
export function fotkyKeSmazani(stary, novy, ostatni = []) {
  const zustane = new Set([...idFotekNavodu(novy), ...ostatni.filter((n) => n.id !== stary?.id).flatMap(idFotekNavodu)]);
  return [...new Set(idFotekNavodu(stary))].filter((id) => !zustane.has(id));
}

// ---------- Odložit (Michal 7. 12. 2026: „Dej všude Odložit, ale chtělo by to víc možností odkladu“) ----------
// Na kolik minut jde odložit posyp, sníh a připomínky. Odklady, které nejdou do databáze (připomínka od někoho
// jiného, při příchodu, posyp a sníh bez výzvy), drží telefon: mapa { co: do kdy (ms) } – viz js/odklady.js.
export const MOZNOSTI_ODKLADU = [15, 30, 60, 120, 240];
export const dobaOdkladu = (minut) => (minut < 60 ? `${minut} min` : `${minut / 60} h`);
const ODKLAD_UKLID_MS = 24 * 3600e3;

/** Mapa odkladů s novým odkladem (staré nad den pryč). Vrací novou mapu. */
export function pridejOdklad(mapa, co, minut, ted = Date.now()) {
  const m = Math.max(1, Math.min(24 * 60, Number(minut) || 30));
  return { ...uklidOdklady(mapa, ted), [co]: ted + m * 60e3 };
}
/** Do kdy je odloženo (ms), nebo null, když odklad není nebo už vypršel. */
export function platnyOdklad(mapa, co, ted = Date.now()) {
  const d = Number(mapa?.[co]);
  return Number.isFinite(d) && d > ted ? d : null;
}
/** Odklady s předponou, kterým čas právě vypršel (ne víc než před `stari` ms) – co připomenout. Nejstarší první. */
export function splatneOdklady(mapa, predpona, ted = Date.now(), stari = 6 * 3600e3) {
  return Object.entries(mapa || {}).filter(([co, d]) => co.startsWith(predpona) && Number(d) <= ted && Number(d) > ted - stari)
    .sort((a, b) => a[1] - b[1]).map(([co]) => co);
}
/** Bez odkladů starších než den. */
export function uklidOdklady(mapa, ted = Date.now()) {
  return Object.fromEntries(Object.entries(mapa || {}).filter(([, d]) => Number(d) > ted - ODKLAD_UKLID_MS));
}

// ---------- Sklad chemie (db/041, Michal 12. 12.: „skladové hospodářství chemie co nejjednodušší funkční“) ----------
// Chemie je díl s okruhem „chemie“. Pohyby: prijem (přišlo), vydej (vzal jsem), inventura (spočítáno, zapsaný rozdíl).
export const CHEMIE_SPOTREBA_DNI = 60;     // spotřeba za den z posledních 60 dní
export const CHEMIE_INVENTURA_DNI = 30;    // po měsíci bez spočítání appka připomene inventuru

/** Je pohyb příjem? (starší pohyby bez druhu: kladný = příjem) */
const jePrijem = (p) => p.druh === 'prijem' || (p.druh == null && Number(p.zmena) > 0);

/**
 * Přehled jedné chemie: stav zásoby, spotřeba za den, na kolik dní zásoba vydrží, kdy se naposledy počítalo.
 * Spotřeba = stav na začátku posledních 60 dní + co přišlo − stav teď (výdeje i rozdíly inventur se tak počítají
 * samy, příjmy ne). Když pohyby začínají až uvnitř okna, měří se od prvního z nich (nejméně 7 dní, jinak nic).
 */
export function prehledChemie(dil, pohyby = [], dnes = dnesISO(), dni = CHEMIE_SPOTREBA_DNI) {
  const moje = pohyby.filter((p) => p.dil_id === dil.id).map((p) => ({ ...p, den: dnesISO(new Date(p.zapsano)) }))
    .sort((a, b) => (a.zapsano < b.zapsano ? -1 : 1));
  const skladem = Number(dil.skladem) || 0;
  const od = pridejDny(dnes, -dni);
  const pred = moje.filter((p) => p.den <= od);
  const zaklad = pred.length ? pred[pred.length - 1] : moje.find((p) => p.den > od && p.den <= dnes);
  let spotrebaDen = null;
  if (zaklad) {
    const zacatek = pred.length ? od : zaklad.den;
    const potom = moje.filter((p) => p.zapsano > zaklad.zapsano && p.den <= dnes);
    const prislo = potom.filter(jePrijem).reduce((s, p) => s + Math.abs(Number(p.zmena) || 0), 0);
    const odtok = Number(zaklad.stav_po) + prislo - skladem;
    const dniMereni = rozdilDni(zacatek, dnes);
    if (dniMereni >= 7 && odtok > 0) spotrebaDen = odtok / dniMereni;
  }
  const inventury = moje.filter((p) => p.druh === 'inventura');
  const posledniInventura = inventury.length ? inventury[inventury.length - 1].den : null;
  return {
    id: dil.id,
    skladem,
    zasoba: zasobaDilu(dil),
    spotrebaDen,
    dniZbyva: spotrebaDen ? Math.floor(skladem / spotrebaDen) : null,
    posledniInventura,
    spocitat: !posledniInventura || rozdilDni(posledniInventura, dnes) > CHEMIE_INVENTURA_DNI,
    posledniPohyb: moje.length ? moje[moje.length - 1] : null,
  };
}

/** Stav skladu po pohybu (jako databáze, db/041): inventura nastaví spočítané, příjem přičte, výdej odečte (nejvýš do nuly). */
export function stavPoPohybu(skladem, { zmena = null, druh = null, spocitano = null } = {}) {
  const s = Number(skladem) || 0;
  if (spocitano != null && spocitano !== '') return Math.max(0, Number(spocitano));
  const z = Number(zmena) || 0;
  const vysl = druh === 'prijem' ? s + Math.abs(z) : druh === 'vydej' ? s - Math.abs(z) : s + z;
  return Math.max(0, Math.round(vysl * 1000) / 1000);
}

/** „na 12 dní“, „na víc než 3 měsíce“, „dnes dojde“ – pro řádek chemie. */
export function textZasoby(dniZbyva) {
  if (dniZbyva == null) return null;
  if (dniZbyva <= 0) return 'dochází dnes';
  if (dniZbyva > 90) return 'na víc než 3 měsíce';
  if (dniZbyva === 1) return 'na 1 den';
  return `na ${dniZbyva} dní`;
}

// ---------- Vodoměr (db/041; elektroměr zatím ne – Michal 12. 12.) ----------
/** Odečty seřazené podle data a ke každému spotřeba od minulého odečtu (m³, dní, m³ za den). */
export function radaVodomeru(odecty) {
  const rada = [...(odecty || [])].map((o) => ({ ...o, stav: Number(o.stav) }))
    .sort((a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : 0));
  return rada.map((o, i) => {
    const pred = rada[i - 1];
    if (!pred) return { ...o, spotreba: null, dni: null, zaDen: null };
    const dni = rozdilDni(pred.datum, o.datum);
    const spotreba = Math.round((o.stav - pred.stav) * 1000) / 1000;
    return { ...o, spotreba, dni, zaDen: dni > 0 ? spotreba / dni : null };
  });
}

/** Stav měřidla k danému dni: mezi odečty lineárně; mimo rozsah odečtů nic (žádné hádání). */
export function stavMeridlaKDatu(rada, datum) {
  if (!rada?.length) return null;
  let a = null;
  let b = null;
  for (const o of rada) {
    if (o.datum <= datum) a = o;
    else { b = o; break; }
  }
  if (a && a.datum === datum) return Number(a.stav);
  if (a && b) return Number(a.stav) + (Number(b.stav) - Number(a.stav)) * rozdilDni(a.datum, datum) / rozdilDni(a.datum, b.datum);
  return null;
}

/** Kontrola nového odečtu vodoměru proti sousedním dnům: menší než dřív nebo víc než potom = překlep. */
export function kontrolaVodomeru(odecty, datum, stav, { ceho = 'vodoměru', jednotka = 'm³' } = {}) {
  if (stav == null || Number.isNaN(Number(stav))) return `Zadej stav ${ceho}.`;
  if (Number(stav) < 0) return 'Stav nemůže být záporný.';
  const rada = radaVodomeru((odecty || []).filter((o) => o.datum !== datum));
  const pred = [...rada].reverse().find((o) => o.datum < datum);
  const po = rada.find((o) => o.datum > datum);
  if (pred && Number(stav) < pred.stav) return `Je to míň než ${formatDatum(pred.datum)} (${new Intl.NumberFormat('cs-CZ').format(pred.stav)} ${jednotka}). Zkontroluj číslo.`;
  if (po && Number(stav) > po.stav) return `Je to víc než ${formatDatum(po.datum)} (${new Intl.NumberFormat('cs-CZ').format(po.stav)} ${jednotka}). Zkontroluj číslo.`;
  return null;
}

/** Neobvykle velká spotřeba od minulého odečtu (víc než 4× obvyklá a aspoň 60 m³ za den) – jen varování, zapsat jde. */
export function neobvyklyVodomer(odecty, datum, stav, { jednotka = 'm³', nejmin = 60 } = {}) {
  const rada = radaVodomeru((odecty || []).filter((o) => o.datum !== datum));
  const pred = [...rada].reverse().find((o) => o.datum < datum);
  if (!pred) return null;
  const dni = Math.max(1, rozdilDni(pred.datum, datum));
  const zaDen = (Number(stav) - pred.stav) / dni;
  const prumery = rada.filter((o) => o.zaDen != null).map((o) => o.zaDen).sort((a, b) => a - b);
  const obvykle = prumery.length ? prumery[Math.floor(prumery.length / 2)] : null;
  if (zaDen <= Math.max(nejmin, (obvykle || 0) * 4)) return null;
  return `To je ${Math.round(zaDen)} ${jednotka} za den od ${formatDatum(pred.datum)}${obvykle != null ? ` – obvykle bývá kolem ${Math.round(obvykle)} ${jednotka}` : ''}. Zkontroluj číslo.`;
}

/** Spotřeba vody po kalendářních měsících (z odečtů, mezi nimi lineárně) – jen měsíce, které odečty pokrývají celé. */
export function vodaPoMesicich(odecty) {
  const rada = radaVodomeru(odecty);
  if (rada.length < 2) return [];
  const vysl = [];
  let mesic = `${rada[0].datum.slice(0, 7)}-01`;
  while (mesic <= rada[rada.length - 1].datum) {
    const dalsi = pridejDny(konecMesice(mesic), 1);
    const a = stavMeridlaKDatu(rada, mesic);
    const b = stavMeridlaKDatu(rada, dalsi);
    if (a != null && b != null) vysl.push({ mesic, m3: Math.round((b - a) * 10) / 10 });
    mesic = dalsi;
  }
  return vysl.reverse();
}

// ---------- Vyúčtování energií (db/041) ----------
/** Poslední den měsíce, který začíná daným dnem (2026-10-01 → 2026-10-31). */
export function konecMesice(prvniDen) {
  const [r, m] = [+prvniDen.slice(0, 4), +prvniDen.slice(5, 7)];
  const dalsi = m === 12 ? `${r + 1}-01-01` : `${r}-${String(m + 1).padStart(2, '0')}-01`;
  return pridejDny(dalsi, -1);
}

/** „říjen 2026“ */
export function nazevMesice(prvniDen) {
  return `${MESICE[+prvniDen.slice(5, 7) - 1]} ${prvniDen.slice(0, 4)}`;
}

/** Motohodiny všech boxů za období (od začátku prvního do konce posledního dne), z odečtů. Bez odečtů null. */
export function mthZaObdobi(odecty, od, do_) {
  let soucet = 0;
  let boxu = 0;
  for (const rada of radyOdectu(odecty || []).values()) {
    if (!rada.length || rada[0].datum > od) continue;
    const a = mthKDatu(rada, od);
    const b = mthKDatu(rada, pridejDny(do_, 1));
    if (a == null || b == null || b < a) continue;
    soucet += b - a;
    boxu += 1;
  }
  return boxu ? Math.round(soucet) : null;
}

/**
 * Vyúčtování s kontrolou proti vlastním číslům: voda naměřená vodoměrem za stejný měsíc (rozdíl proti fakturované),
 * motohodiny boxů za měsíc a z nich spotřeba a náklady na jednu motohodinu (jako dřív v Notionu).
 */
export function rozborVyuctovani(v, { vodomer = [], odecty = [] } = {}) {
  const od = v.obdobi;
  const do_ = v.obdobi_do || konecMesice(v.obdobi);
  const rada = radaVodomeru(vodomer);
  const a = stavMeridlaKDatu(rada, od);
  const b = stavMeridlaKDatu(rada, pridejDny(do_, 1));
  const vodaNamereno = a != null && b != null ? Math.round((b - a) * 10) / 10 : null;
  // změřeno = odečet vodoměru nejvýš týden od začátku i od konce měsíce (jinak jen odhad mezi vzdálenými odečty)
  const blizko = (den) => rada.some((o) => Math.abs(rozdilDni(o.datum, den)) <= 7);
  const vodaPresne = vodaNamereno != null && blizko(od) && blizko(pridejDny(do_, 1));
  const mth = mthZaObdobi(odecty, od, do_);
  const n = (x) => (x == null ? null : Number(x));
  const elektrinaKc = (n(v.elektrina_kc) || 0) + (n(v.elektrina_sprava_kc) || 0);
  const vodaKc = (n(v.voda_kc) || 0) + (n(v.voda_sprava_kc) || 0);
  const naMth = (x) => (mth && x != null ? x / mth : null);
  return {
    od, do: do_, nazev: nazevMesice(od),
    elektrinaKc: v.elektrina_kc == null && v.elektrina_sprava_kc == null ? null : Math.round(elektrinaKc * 100) / 100,
    vodaKc: v.voda_kc == null && v.voda_sprava_kc == null ? null : Math.round(vodaKc * 100) / 100,
    cenaKwh: n(v.elektrina_kwh) ? elektrinaKc / n(v.elektrina_kwh) : null,
    cenaM3: n(v.voda_m3) ? n(v.voda_kc) / n(v.voda_m3) : null,
    cenaGj: n(v.teplo_gj) ? n(v.teplo_kc) / n(v.teplo_gj) : null,
    vodaNamereno,
    vodaPresne,
    vodaRozdil: vodaNamereno != null && n(v.voda_m3) != null ? Math.round((n(v.voda_m3) - vodaNamereno) * 10) / 10 : null,
    mth,
    kwhNaMth: naMth(n(v.elektrina_kwh)),
    litruNaMth: naMth(n(v.voda_m3) == null ? null : n(v.voda_m3) * 1000),
    kcNaMth: naMth(n(v.zaklad_kc)),
  };
}

// ---------- Rozbor energií: vývoj spotřeby a cen spolu s provozem, nestandardní výkyvy (Michal 12. 12.) ----------
// „Udělej mi vývoj spotřeby a ceny za jednotku a přehledy spolu s provozem, abych odhalil úniky.
//  A upozornění na nestandardní výkyvy.“ Stejné prahy hlídá databáze (db/043) a pošle oznámení správci.
export const VYKYVY = {
  spotreba: 0.25,          // spotřeba na motohodinu o víc než 25 % nad obvyklou (medián ostatních měsíců)
  spotrebaVysoko: 0.5,     // od +50 % červeně
  pokles: 0.3,             // o víc než 30 % pod obvyklou – chyba odečtu nebo fakturace?
  cenaElektriny: 0.10,     // silová elektřina proti minulému vyúčtování
  cenaElektrinyVysoko: 0.25,
  cenaSpravy: 0.05,        // správa el. zařízení (Kč/kWh)
  cenaPevna: 0.03,         // voda a teplo mají cenu za jednotku jinak stálou
  trendElektriny: 0.25,    // silová elektřina za posledních 12 měsíců
  vodomer: 0.05,           // faktura proti vodoměru: rozdíl víc než 5 % …
  vodomerM3: 10,           // … a zároveň víc než 10 m³
  bezOdectuDni: 8,         // vodoměr bez odečtu déle než týden → připomenout (únik se pozná jen z častých odečtů)
  presnostDni: 7,          // motohodiny i vodoměr odečtené nejvýš týden od začátku a konce měsíce = změřeno, jinak odhad
  minMesicu: 3,            // obvyklá hodnota až ze 3 měsíců
};

/** Medián čísel (prázdné hodnoty se přeskočí). */
export function median(cisla) {
  const c = (cisla || []).filter((x) => x != null && Number.isFinite(Number(x))).map(Number).sort((a, b) => a - b);
  if (!c.length) return null;
  const s = Math.floor(c.length / 2);
  return c.length % 2 ? c[s] : (c[s - 1] + c[s]) / 2;
}

/** Topná sezóna (říjen–duben): teplo se porovnává jen s měsíci stejné sezóny. */
export const topnaSezona = (obdobi) => [10, 11, 12, 1, 2, 3, 4].includes(Number(String(obdobi).slice(5, 7)));

/** Motohodiny všech boxů mezi dvěma dny (od začátku prvního do začátku druhého), z odečtů. Bez odečtů null. */
export function mthMezi(odecty, od, do_) {
  if (!(do_ > od)) return null;
  let soucet = 0;
  let boxu = 0;
  for (const rada of radyOdectu(odecty || []).values()) {
    if (!rada.length || rada[0].datum > od) continue;
    const a = mthKDatu(rada, od);
    const b = mthKDatu(rada, do_);
    if (a == null || b == null || b < a) continue;
    soucet += b - a;
    boxu += 1;
  }
  return boxu ? Math.round(soucet) : null;
}

/** Jsou motohodiny za dobu změřené (u ≥ 80 % boxů odečet nejvýš týden od začátku i konce), nebo jen odhad z řídkých odečtů? */
export function mthPresne(odecty, od, do_) {
  let boxu = 0;
  let presnych = 0;
  for (const rada of radyOdectu(odecty || []).values()) {
    if (!rada.length || rada[0].datum > od) continue;
    boxu += 1;
    const blizko = (den) => rada.some((o) => Math.abs(rozdilDni(o.datum, den)) <= VYKYVY.presnostDni);
    if (blizko(od) && blizko(do_)) presnych += 1;
  }
  return boxu > 0 && presnych >= 0.8 * boxu;
}

/** Stejný měsíc o rok dřív: 2026-10-01 → 2025-10-01. */
export const rokPred = (obdobi) => `${Number(obdobi.slice(0, 4)) - 1}${obdobi.slice(4)}`;

/** Auta z kamer za měsíc – jen když kamery měsíc pokrývají celý (jinak null). */
export function autZaMesic(nav, prvniDen) {
  if (!nav?.dny?.length) return null;
  const dny = new Set(nav.dny.map((d) => d.den));
  const konec = konecMesice(prvniDen);
  for (let d = prvniDen; d <= konec; d = pridejDny(d, 1)) if (!dny.has(d)) return null;
  return Math.round(autMezi(nav, okamzikVPraze(prvniDen, '00:00'), okamzikVPraze(pridejDny(konec, 1), '00:00')));
}

/**
 * Měsíční přehled energií spolu s provozem (vzestupně podle měsíce). Víc faktur za jeden měsíc se sečte.
 * trzby = { 'YYYY-MM': Kč } (tržba podle počítadel), nav = navstevnost.json z kamer.
 */
export function prehledEnergii(vyuctovani = [], { vodomer = [], odecty = [], trzby = {}, nav = null } = {}) {
  const n = (x) => (x == null || x === '' ? null : Number(x));
  const plus = (a, b) => (a == null && b == null ? null : (a || 0) + (b || 0));
  const POLE = ['elektrina_kwh', 'elektrina_kc', 'elektrina_sprava_kc', 'voda_m3', 'voda_kc', 'voda_sprava_kc', 'teplo_gj', 'teplo_kc', 'ostatni_kc', 'zaklad_kc'];
  const poMesicich = new Map();
  for (const v of vyuctovani || []) {
    if (!v?.obdobi) continue;
    const m = poMesicich.get(v.obdobi);
    if (!m) { poMesicich.set(v.obdobi, { ...v, faktury: [v.cislo] }); continue; }
    for (const p of POLE) m[p] = plus(n(m[p]), n(v[p]));
    m.faktury.push(v.cislo);
  }
  const podil = (a, b) => (a != null && b ? a / b : null);
  return [...poMesicich.values()].sort((a, b) => (a.obdobi < b.obdobi ? -1 : 1)).map((v) => {
    const r = rozborVyuctovani(v, { vodomer, odecty });
    const kwh = n(v.elektrina_kwh);
    const m3 = n(v.voda_m3);
    const gj = n(v.teplo_gj);
    const soucetSlozek = [v.elektrina_kc, v.elektrina_sprava_kc, v.voda_kc, v.voda_sprava_kc, v.teplo_kc, v.ostatni_kc].map(n).filter((x) => x != null);
    const kc = n(v.zaklad_kc) ?? (soucetSlozek.length ? soucetSlozek.reduce((a, x) => a + x, 0) : null);
    const aut = autZaMesic(nav, v.obdobi);
    const trzba = trzby?.[v.obdobi.slice(0, 7)] ?? null;
    const dni = rozdilDni(v.obdobi, pridejDny(konecMesice(v.obdobi), 1));
    return {
      obdobi: v.obdobi, nazev: r.nazev, faktury: v.faktury, kwh, m3, gj, kc, mth: r.mth, aut, trzba, dni,
      mthPresne: r.mth != null && mthPresne(odecty, v.obdobi, pridejDny(konecMesice(v.obdobi), 1)),
      ceny: { elektrina: podil(n(v.elektrina_kc), kwh), sprava: podil(n(v.elektrina_sprava_kc), kwh), elektrinaCelkem: r.cenaKwh, voda: r.cenaM3, teplo: r.cenaGj },
      naMth: { kwh: podil(kwh, r.mth), l: m3 == null ? null : podil(m3 * 1000, r.mth), mj: gj == null ? null : podil(gj * 1000, r.mth), kc: podil(kc, r.mth) },
      naAuto: { kwh: podil(kwh, aut), l: m3 == null ? null : podil(m3 * 1000, aut), kc: podil(kc, aut) },
      naDen: { kwh: podil(kwh, dni), m3: podil(m3, dni), gj: podil(gj, dni) },
      podilTrzeb: podil(kc, trzba),
      vodaNamereno: r.vodaNamereno, vodaPresne: r.vodaPresne, vodaRozdil: r.vodaRozdil,
    };
  });
}

/** Spotřeba vody mezi po sobě jdoucími odečty vodoměru, s motohodinami boxů za stejnou dobu. */
export function intervalyVodomeru(vodomer = [], odecty = []) {
  return radaVodomeru(vodomer).filter((o) => o.spotreba != null && o.dni > 0).map((o) => {
    const od = pridejDny(o.datum, -o.dni);
    const mth = mthMezi(odecty, od, o.datum);
    return { od, do: o.datum, dni: o.dni, m3: o.spotreba, zaDen: o.zaDen, mth, lNaMth: mth ? (o.spotreba * 1000) / mth : null };
  });
}

const POCTY = (x) => `${x > 0 ? '+' : '−'}${Math.round(Math.abs(x) * 100)} %`;
const cisloCs = (x, des = 2) => new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: des }).format(x);
const UROVNE = { cervena: 0, oranzova: 1, info: 2 };

/**
 * Nestandardní výkyvy z přehledu (prehledEnergii) a vodoměru. Vrací [{ id, druh, uroven, ikona, nazev, text, obdobi, klic? }],
 * nejvážnější a nejnovější první. Prahy viz VYKYVY.
 */
export function vykyvyEnergii(mesice = [], { vodomer = [], odecty = [], dnes = dnesISO() } = {}) {
  const V = VYKYVY;
  const out = [];
  // 1) Cena za jednotku proti minulému vyúčtování
  const CENY = [
    ['elektrina', '⚡', 'Silová elektřina', 'Kč/kWh', V.cenaElektriny, V.cenaElektrinyVysoko, ['zdražila', 'zlevnila']],
    ['sprava', '⚡', 'Správa el. zařízení', 'Kč/kWh', V.cenaSpravy, null, ['zdražila', 'zlevnila']],
    ['voda', '💧', 'Voda', 'Kč/m³', V.cenaPevna, null, ['zdražila', 'zlevnila']],
    ['teplo', '🔥', 'Teplo', 'Kč/GJ', V.cenaPevna, null, ['zdražilo', 'zlevnilo']],
  ];
  for (let i = 1; i < mesice.length; i += 1) {
    const m = mesice[i];
    const p = mesice[i - 1];
    for (const [klic, ikona, nazev, jednotka, prah, prahVysoko, [nahoru, dolu]] of CENY) {
      const a = p.ceny[klic];
      const b = m.ceny[klic];
      if (a == null || b == null || a <= 0) continue;
      const zmena = b / a - 1;
      if (Math.abs(zmena) <= prah) continue;
      out.push({
        id: `cena:${klic}:${m.obdobi}`, druh: 'cena', klic, obdobi: m.obdobi, ikona,
        uroven: zmena > 0 ? (prahVysoko && zmena > prahVysoko ? 'cervena' : 'oranzova') : 'info',
        nazev: `${nazev} ${zmena > 0 ? nahoru : dolu} o ${Math.round(Math.abs(zmena) * 100)} % (${m.nazev})`,
        text: `${cisloCs(b)} ${jednotka}, předtím ${cisloCs(a)} ${jednotka} (${p.nazev}).`,
      });
    }
  }
  // Silová elektřina dlouhodobě (posledních 12 měsíců): první proti poslednímu vyúčtování
  const posledni = mesice[mesice.length - 1];
  if (posledni) {
    const okno = mesice.filter((m) => m.obdobi > pridejDny(posledni.obdobi, -365) && m.ceny.elektrina != null);
    if (okno.length >= 3) {
      const a = okno[0];
      const b = okno[okno.length - 1];
      const zmena = b.ceny.elektrina / a.ceny.elektrina - 1;
      if (zmena > V.trendElektriny) {
        out.push({
          id: `trend:elektrina:${b.obdobi}`, druh: 'trend', klic: 'elektrina', obdobi: b.obdobi, ikona: '📈', uroven: 'oranzova',
          nazev: `Silová elektřina za rok dražší o ${Math.round(zmena * 100)} %`,
          text: `${a.nazev}: ${cisloCs(a.ceny.elektrina)} Kč/kWh → ${b.nazev}: ${cisloCs(b.ceny.elektrina)} Kč/kWh. Zeptej se pronajímatele, podle čeho cenu účtuje.`,
        });
      }
    }
  }
  // 2) Spotřeba na motohodinu proti obvyklé: stejný měsíc loni, jinak medián ostatních měsíců stejné sezóny
  //    (topná říjen–duben / mimo). Jen měsíce se změřenými motohodinami – odhad z řídkých odečtů by plašil.
  const SPOTREBA = [
    ['kwh', '⚡', 'Elektřina', 'kWh/mth', 1, 'Běží něco i mimo mytí (topení, čerpadlo, osvětlení)?'],
    ['l', '💧', 'Voda', 'l/mth', 0, 'Zkontroluj, jestli někde neteče voda (ventily, hadice, osmóza, WC).'],
    ['mj', '🔥', 'Teplo', 'MJ/mth', 0, 'Zkontroluj topení a bojler.'],
  ];
  for (const [klic, ikona, nazev, jednotka, des, rada] of SPOTREBA) {
    for (const m of mesice) {
      const hodnota = m.naMth[klic];
      if (hodnota == null || !m.mthPresne) continue;
      const loni = mesice.find((x) => x.obdobi === rokPred(m.obdobi) && x.naMth[klic] != null);
      let obvykle;
      let srovnani;
      if (loni) {
        obvykle = loni.naMth[klic];
        srovnani = `loni (${loni.nazev}) ${cisloCs(obvykle, des)} ${jednotka}`;
      } else {
        const ostatni = mesice.filter((x) => x !== m && x.naMth[klic] != null && topnaSezona(x.obdobi) === topnaSezona(m.obdobi));
        if (ostatni.length < V.minMesicu) continue;
        obvykle = median(ostatni.map((x) => x.naMth[klic]));
        srovnani = `obvykle ${cisloCs(obvykle, des)} ${jednotka} (${topnaSezona(m.obdobi) ? 'v topné sezóně' : 'mimo topnou sezónu'})`;
      }
      if (!obvykle) continue;
      const odchylka = hodnota / obvykle - 1;
      const zaklad = { druh: 'spotreba', klic, obdobi: m.obdobi, ikona, hodnota, obvykle, odchylka, id: `spotreba:${klic}:${m.obdobi}` };
      if (odchylka > V.spotreba) {
        out.push({ ...zaklad, uroven: odchylka > V.spotrebaVysoko ? 'cervena' : 'oranzova',
          nazev: `${nazev}: o ${Math.round(odchylka * 100)} % víc na motohodinu (${m.nazev})`,
          text: `${cisloCs(hodnota, des)} ${jednotka}, ${srovnani}. ${rada}` });
      } else if (odchylka < -V.pokles) {
        out.push({ ...zaklad, uroven: 'info',
          nazev: `${nazev}: o ${Math.round(-odchylka * 100)} % míň na motohodinu (${m.nazev})`,
          text: `${cisloCs(hodnota, des)} ${jednotka}, ${srovnani}. Podezřele málo – chyba odečtu, motohodin nebo faktury?` });
      }
    }
  }
  // 3) Faktura proti vodoměru za stejný měsíc
  for (const m of mesice) {
    if (m.vodaRozdil == null || m.m3 == null || !m.vodaPresne) continue;
    if (Math.abs(m.vodaRozdil) <= Math.max(V.vodomerM3, m.m3 * V.vodomer)) continue;
    out.push({
      id: `vodomer:${m.obdobi}`, druh: 'vodomer', obdobi: m.obdobi, ikona: '💧', uroven: 'oranzova',
      nazev: `Voda: faktura nesedí s vodoměrem (${m.nazev})`,
      text: `Fakturováno ${cisloCs(m.m3, 1)} m³, vodoměr ukázal ${cisloCs(m.vodaNamereno, 1)} m³ – o ${cisloCs(Math.abs(m.vodaRozdil), 1)} m³ ${m.vodaRozdil > 0 ? 'víc' : 'míň'}.`,
    });
  }
  // 4) Vodoměr mezi odečty – stejně jako Hlídání vody (bilanceVody, db/044): voda bez provozu, víc vody, než odpovídá
  //    provozu (model z předchozích odečtů), bez motohodin skok proti obvyklé spotřebě za den
  for (const iv of bilanceVody({ vodomer, odecty, dnes }).intervaly) {
    if (!iv.vykyv || iv.vykyv.druh === 'preklep') continue;
    const kdy = kdyIntervalu(iv);
    if (iv.vykyv.druh === 'bezprovozu') {
      out.push({ id: `bezprovozu:${iv.do}`, druh: 'unik', obdobi: iv.do, ikona: '🚨', uroven: 'cervena',
        nazev: 'Voda teče i bez provozu', text: `${kdy}: ${cisloCs(iv.m3, 1)} m³, ale boxy neběžely. Hledej únik vody.` });
    } else if (iv.vykyv.druh === 'navic') {
      out.push({ id: `voda:${iv.do}`, druh: 'unik', obdobi: iv.do, ikona: '💧', uroven: iv.vykyv.uroven,
        nazev: `Voda navíc: o ${cisloCs(iv.navic, 1)} m³ víc, než odpovídá provozu`,
        text: `${kdy}: ${cisloCs(iv.m3, 1)} m³ při ${cisloCs(iv.mth, 0)} mth (${cisloCs(iv.lNaMth, 0)} l na motohodinu), podle provozu by to mělo být ${cisloCs(iv.ocekavano, 1)} m³. Zkontroluj únik vody.` });
    } else {
      out.push({ id: `interval:${iv.do}`, druh: 'unik', obdobi: iv.do, ikona: '💧', uroven: 'oranzova',
        nazev: `Vodoměr: ${cisloCs(iv.zaDen / iv.vykyv.obvykle, 1)}× víc vody za den než obvykle`,
        text: `${kdy}: ${cisloCs(iv.zaDen, 1)} m³ za den, obvykle ${cisloCs(iv.vykyv.obvykle, 1)} m³. Zkontroluj únik vody.` });
    }
  }
  // 5) Bez odečtů vodoměru únik včas nepoznáš
  const posledniOdecet = radaVodomeru(vodomer).pop();
  if (!posledniOdecet || rozdilDni(posledniOdecet.datum, dnes) > V.bezOdectuDni) {
    out.push({ id: 'pripominka:vodomer', druh: 'pripominka', obdobi: dnes, ikona: '📟', uroven: 'info', nazev: 'Zapiš stav vodoměru',
      text: posledniOdecet ? `Naposledy ${formatDatum(posledniOdecet.datum, true)}. Zapisuj stav každý den ráno při příchodu – jinak únik vody nepoznáš včas.`
        : 'Zatím žádný odečet. Zapisuj stav každý den ráno při příchodu – jinak únik vody nepoznáš včas.' });
  }
  return out.sort((a, b) => (UROVNE[a.uroven] - UROVNE[b.uroven]) || (a.obdobi < b.obdobi ? 1 : a.obdobi > b.obdobi ? -1 : 0));
}

// ---------- Hlídání vody (Michal 12. 12.: „Někde se nám ztrácí voda, potřebuji to monitorovat co nejlépe a vidět nejasnosti.“) ----------
/**
 * Prahy hlídání vody – stejné jako v databázi (db/044), ať appka ukazuje totéž, co hlídač hlásí do telefonu.
 * Model: voda za den = voda mimo mytí (m³ za den) + voda na motohodinu × motohodiny za den, vážená regrese
 * z intervalů mezi odečty vodoměru (váha = počet dní).
 */
export const VODA = {
  modelDni: 90,               // model a obvyklé hodnoty z intervalů za posledních 90 dní
  minIntervalu: 6,            // model až ze 6 intervalů se změřenými motohodinami …
  minDni: 10,                 // … a aspoň 10 dní
  rozptyl: 0.15,              // motohodiny za den se musí lišit aspoň o 15 % (jinak mytí od zbytku nejde oddělit)
  naMthMin: 0.05,             // m³ na motohodinu: 50–3000 l, jinak model nesedí
  naMthMax: 3,
  minObvyklych: 3,            // bez modelu: obvyklé litry na motohodinu nebo m³ za den až ze 3 intervalů
  navicM3: 3,                 // interval: víc vody, než odpovídá provozu – aspoň 3 m³ …
  navicPodil: 0.4,            // … a o 40 % (nad 2× červeně)
  tydenNavicM3: 4,            // posledních 7–14 dní: aspoň 4 m³ …
  tydenNavicPodil: 0.15,      // … a o 15 % (malý stálý únik, který jeden den nepozná)
  skok: 2,                    // bez motohodin: 2× obvyklá spotřeba za den …
  skokM3: 5,                  // … a aspoň 5 m³ navíc
  preklep: 3,                 // odečet 3× nad obvyklou spotřebou a hned potom 3× pod ní = spíš překlep
  mimoMytiDen: 1,             // voda mimo mytí nad 1 m³ za den = nejasnost
  testLitru: 3,               // test úniku: teče, když za test proteklo aspoň 3 l …
  testLh: 10,                 // … a aspoň 10 l za hodinu
  testMinut: 10,              // kratší test bez průtoku = nejistý
  bezOdectuDni: 2,            // vodoměr se zapisuje každý den
  faktura: 0.05,              // faktura proti vodoměru za celý měsíc: rozdíl přes 5 % …
  fakturaM3: 5,               // … a přes 5 m³
  fakturaPomer: 1.4,          // z části měsíce (aspoň 7 dní): průměr za den víc než 1,4× jinak
  fakturaDni: 7,
  udalosti: /(vod|únik|unik|teče|tece|tekl|kape|kapa|ventil|hadic|potrub|trubk|bojler|topen|tepl|čerpad|cerpad|osmó|osmo|změkč|zmekc|zimní|zimni|mráz|mraz|nádr|nadr|nádob|nadob|plovák|plovak|lapol|filtr|sítk|sitk|výměník|vymenik|wc|záchod|zachod)/i,
};

const dniText = (n) => `${cisloCs(n, 0)} ${n === 1 ? 'den' : n >= 2 && n <= 4 ? 'dny' : 'dní'}`;
const kdyIntervalu = (iv) => `${formatDatum(iv.od)} – ${formatDatum(iv.do, true)}`;

/** Jsou motohodiny mezi dvěma dny změřené (u ≥ 80 % míst odečet nejpozději první den a nejdřív poslední den), ne dopočítané za posledním odečtem? */
export function mthZmereno(odecty, od, do_) {
  let mist = 0;
  let pokryto = 0;
  for (const rada of radyOdectu(odecty || []).values()) {
    if (!rada.length) continue;
    mist += 1;
    if (rada[0].datum <= od && rada[rada.length - 1].datum >= do_) pokryto += 1;
  }
  return mist > 0 && pokryto >= 0.8 * mist;
}

/** Auta z kamer za dny od (včetně) do (bez) – jen když kamery pokryly všechny ty dny celé, jinak null. */
export function autZaDny(nav, od, do_) {
  if (!nav?.dny?.length || !(do_ > od)) return null;
  const dny = new Map(nav.dny.map((d) => [d.den, d]));
  let soucet = 0;
  for (let d = od; d < do_; d = pridejDny(d, 1)) {
    const z = dny.get(d);
    if (!z || z.cely === false || z.aut == null) return null;
    soucet += Number(z.aut);
  }
  return soucet;
}

/**
 * Servisní záznamy a závady, které s vodou souvisí (filtry, ventily, hadice, bojler, osmóza, lapol…) – k intervalům
 * vodoměru. Vysavače s vodou nesouvisí (filtry, hadice), stejné záznamy téhož dne (třeba po boxech) se sečtou.
 */
export function udalostiVody({ zaznamy = [], ukoly = [] } = {}) {
  const kVode = (text) => VODA.udalosti.test(text) && !(/vysava/i.test(text) && !/(vod|únik|unik|teče|tece|kape|kapa)/i.test(text));
  const podleKlice = new Map();
  const pridej = (u) => {
    const klic = `${u.datum}|${u.druh}|${u.text.replace(/\s+[–-]\s+(Box|Vysavač)\s*\d.*$/i, '').trim()}`;
    const x = podleKlice.get(klic);
    if (x) { x.pocet += 1; x.mista = [...new Set([...x.mista, ...u.mista])]; return; }
    podleKlice.set(klic, { ...u, text: klic.split('|')[2], pocet: 1 });
  };
  for (const z of zaznamy || []) {
    const text = [z.nazev, z.poznamka].filter(Boolean).join(' – ');
    if (z.datum && kVode(text)) pridej({ datum: z.datum, druh: 'servis', text: z.nazev, mista: z.mista || [] });
  }
  for (const u of ukoly || []) {
    const den = u.zalozeno ? dnesISO(new Date(u.zalozeno)) : null;
    if (den && kVode([u.nazev, u.popis].filter(Boolean).join(' – '))) {
      pridej({ datum: den, druh: 'zavada', text: u.nazev, mista: u.mista || [], otevreno: u.stav !== 'hotovo' });
    }
  }
  return [...podleKlice.values()].sort((a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : 0));
}

/** Test úniku: kolik teklo za hodinu, když nic nejelo. verdikt: bezi / tece / netece / kratky (nejistý) / neplatny (někdo myl). */
export function testUniku(t) {
  if (!t) return null;
  if (!t.konec || t.stav_konec == null) return { ...t, verdikt: 'bezi', minut: null, litru: null, lh: null, m3Den: null };
  const minut = (Date.parse(t.konec) - Date.parse(t.zacatek)) / 60000;
  const litru = Math.round((Number(t.stav_konec) - Number(t.stav_zacatek)) * 10000) / 10;
  const lh = minut > 0 ? (litru * 60) / minut : null;
  let verdikt = 'netece';
  if (t.boxy_staly === false) verdikt = 'neplatny';
  else if (lh != null && litru >= VODA.testLitru && lh >= VODA.testLh) verdikt = 'tece';
  else if (minut < VODA.testMinut) verdikt = 'kratky';
  return { ...t, minut, litru, lh, m3Den: lh != null ? (lh * 24) / 1000 : null, verdikt };
}

/**
 * Dva testy úniku po sobě: poprvé teklo, podruhé se zavřenou odbočkou do kotelny skoro ne → utíká teplá voda (Michal 15. 12.:
 * „mám podezření na tu teplou“, studená jde přes vodoměr do kotelny a vrací se teplá). testy = hotové testy od nejnovějšího (výstup testUniku). Vrátí { co: 'tepla' | 'studena', lh, m3Mesic }, nebo null.
 */
export function zaverTestu(testy) {
  const tepla = (t) => /koteln|bojler|tepl/i.test(t.poznamka || '');
  const [b, ...starsi] = testy || [];
  if (!b || !tepla(b) || !['tece', 'netece'].includes(b.verdikt)) return null;
  const a = starsi.find((t) => t.verdikt === 'tece' && !tepla(t) && Math.abs(Date.parse(b.zacatek) - Date.parse(t.zacatek)) < 36 * 3600000);
  if (!a) return null;
  const co = b.verdikt === 'netece' || b.lh < a.lh * 0.3 ? 'tepla' : 'studena';
  const lh = co === 'tepla' ? a.lh : b.lh;
  return { co, lh, m3Mesic: (lh * 24 * 30) / 1000 };
}

/**
 * Model vody z intervalů [{ dni, m3, mth }]: voda za den = zaklad (voda mimo mytí, m³ za den) + naMth (m³ na motohodinu)
 * × motohodiny za den. Vážená regrese (váha = dny). spolehlive až s dost daty a různě rušnými dny; duvod: malo / stejne / nesedi.
 */
export function modelVody(intervaly) {
  const iv = (intervaly || []).filter((x) => x.mth != null && x.dni >= 1 && x.m3 != null);
  const n = iv.length;
  const sd = iv.reduce((a, x) => a + x.dni, 0);
  const vysl = { n, dni: sd, zaklad: null, naMth: null, spolehlive: false, duvod: 'malo' };
  if (!n || !sd) return vysl;
  const sm = iv.reduce((a, x) => a + x.mth, 0);
  const sw = iv.reduce((a, x) => a + x.m3, 0);
  const smm = iv.reduce((a, x) => a + (x.mth * x.mth) / x.dni, 0);
  const smw = iv.reduce((a, x) => a + (x.mth * x.m3) / x.dni, 0);
  const sxx = smm - (sm * sm) / sd;
  const sxy = smw - (sm * sw) / sd;
  if (!(sxx > 1e-9)) return { ...vysl, duvod: n < VODA.minIntervalu || sd < VODA.minDni ? 'malo' : 'stejne' };
  const b = sxy / sxx;
  const a = (sw - b * sm) / sd;
  let duvod = null;
  if (n < VODA.minIntervalu || sd < VODA.minDni) duvod = 'malo';
  else if (sxx / sd < (VODA.rozptyl * sm / sd) ** 2) duvod = 'stejne';
  else if (!(b >= VODA.naMthMin && b <= VODA.naMthMax)) duvod = 'nesedi';
  return { n, dni: sd, zaklad: a, naMth: b, spolehlive: !duvod, duvod };
}

/** Kolik vody by mělo za interval odtéct podle provozu – z modelu předchozích intervalů, jinak z obvyklých litrů na motohodinu. */
function ocekavanaVoda(iv, predtim) {
  if (iv.mth == null) return null;
  const model = modelVody(predtim);
  if (model.spolehlive) {
    return { m3: Math.max(model.zaklad, 0) * iv.dni + model.naMth * iv.mth, zdroj: 'model', model };
  }
  const sMth = predtim.filter((x) => x.mth > 0);
  if (sMth.length < VODA.minObvyklych) return null;
  return { m3: (median(sMth.map((x) => x.m3 / x.mth)) || 0) * iv.mth, zdroj: 'obvykle', model };
}

/**
 * Bilance vody z odečtů vodoměru (Michal 12. 12.). Vrací
 *  - intervaly mezi odečty (vzestupně): m³, motohodiny (jen změřené), auta z kamer, kolik by podle provozu mělo být
 *    (model z předchozích 90 dní), navíc, voda mimo mytí, servisní události, výkyv (bezprovozu / navic / skok / preklep),
 *  - model ze všech intervalů posledních 90 dní (voda mimo mytí a na motohodinu),
 *  - tyden: posledních 7–14 dní proti provozu,
 *  - testy úniku s výsledkem a
 *  - nejasnosti [{ id, uroven, ikona, nazev, text, kdy }] – co nesedí, nejvážnější první.
 * vyuctovani (jen správce) = faktury pronajímatele: voda za měsíc proti vodoměru.
 */
export function bilanceVody({ vodomer = [], odecty = [], nav = null, udalosti = [], testy = [], vyuctovani = null, dnes = dnesISO() } = {}) {
  const rada = radaVodomeru(vodomer);
  const intervaly = rada.filter((o) => o.spotreba != null && o.spotreba >= 0 && o.dni > 0).map((o) => {
    const od = pridejDny(o.datum, -o.dni);
    const mth = mthZmereno(odecty, od, o.datum) ? mthMezi(odecty, od, o.datum) : null;
    const aut = autZaDny(nav, od, o.datum);
    return {
      od, do: o.datum, dni: o.dni, m3: o.spotreba, zaDen: o.zaDen, mth, mthNaDen: mth != null ? mth / o.dni : null,
      lNaMth: mth ? (o.spotreba * 1000) / mth : null, aut, lNaAuto: aut ? (o.spotreba * 1000) / aut : null, odecet: o.id || null,
      udalosti: (udalosti || []).filter((u) => u.datum > od && u.datum <= o.datum),
      ocekavano: null, navic: null, mimoMyti: null, vykyv: null,
    };
  });

  // Každý interval proti předchozím (jako hlídač v databázi: vidí jen to, co bylo před ním)
  intervaly.forEach((iv, k) => {
    const predtim = intervaly.slice(0, k).filter((x) => x.do <= iv.od && x.od >= pridejDny(iv.od, -VODA.modelDni));
    if (iv.mth != null && iv.mth < 1 && iv.m3 >= 1) {
      iv.vykyv = { druh: 'bezprovozu', uroven: 'cervena' };
      return;
    }
    const ocek = ocekavanaVoda(iv, predtim);
    if (ocek) {
      iv.ocekavano = ocek.m3;
      iv.navic = iv.m3 - ocek.m3;
      if (iv.navic > Math.max(VODA.navicM3, VODA.navicPodil * ocek.m3)) {
        iv.vykyv = { druh: 'navic', uroven: iv.m3 > 2 * ocek.m3 ? 'cervena' : 'oranzova', zdroj: ocek.zdroj };
      }
      return;
    }
    if (iv.mth == null) {
      const zaDen = predtim.filter((x) => x.zaDen != null).map((x) => x.zaDen);
      const obvykle = zaDen.length >= VODA.minObvyklych ? median(zaDen) : null;
      if (obvykle > 0 && iv.zaDen > obvykle * VODA.skok && iv.m3 - obvykle * iv.dni >= VODA.skokM3) {
        iv.vykyv = { druh: 'skok', uroven: 'oranzova', obvykle };
      }
    }
  });
  // Překlep: odečet vysoko a hned další nízko (spotřeba se „vrátila“) – spíš chyba v čísle než únik
  const zaDenVse = intervaly.map((x) => x.zaDen).filter((x) => x != null);
  const obvykleZaDen = median(zaDenVse);
  for (let k = 0; k + 1 < intervaly.length && obvykleZaDen > 0; k += 1) {
    const a = intervaly[k];
    const b = intervaly[k + 1];
    if (a.zaDen > obvykleZaDen * VODA.preklep && b.zaDen < obvykleZaDen / VODA.preklep) {
      a.vykyv = { druh: 'preklep', uroven: 'oranzova', obvykle: obvykleZaDen };
    }
  }

  // Model ze všech intervalů posledních 90 dní: voda mimo mytí a na motohodinu
  const posledni = rada[rada.length - 1] || null;
  const okno = posledni ? intervaly.filter((x) => x.od >= pridejDny(posledni.datum, -VODA.modelDni)) : [];
  const model = modelVody(okno);
  if (model.spolehlive) {
    for (const iv of intervaly) if (iv.mth != null) iv.mimoMyti = (iv.m3 - model.naMth * iv.mth) / iv.dni;
  }

  // Posledních 7–14 dní proti provozu
  let tyden = null;
  if (posledni) {
    const start = [...rada].reverse().find((o) => o.datum <= pridejDny(posledni.datum, -6) && o.datum >= pridejDny(posledni.datum, -14));
    if (start) {
      const dni = rozdilDni(start.datum, posledni.datum);
      const mth = mthZmereno(odecty, start.datum, posledni.datum) ? mthMezi(odecty, start.datum, posledni.datum) : null;
      const predtim = intervaly.filter((x) => x.do <= start.datum && x.od >= pridejDny(start.datum, -VODA.modelDni));
      const m = modelVody(predtim);
      const m3 = Math.round((posledni.stav - start.stav) * 1000) / 1000;
      tyden = { od: start.datum, do: posledni.datum, dni, m3, mth, ocekavano: null, navic: null, vykyv: false };
      if (mth != null && m.spolehlive) {
        tyden.ocekavano = Math.max(m.zaklad, 0) * dni + m.naMth * mth;
        tyden.navic = m3 - tyden.ocekavano;
        tyden.vykyv = tyden.navic > Math.max(VODA.tydenNavicM3, VODA.tydenNavicPodil * tyden.ocekavano);
      }
    }
  }

  const testyVysl = [...(testy || [])].map(testUniku).filter(Boolean)
    .sort((a, b) => (a.zacatek < b.zacatek ? 1 : a.zacatek > b.zacatek ? -1 : 0));

  // ---------- Nejasnosti ----------
  const nej = [];
  const pridej = (x) => nej.push(x);
  // a) testy úniku za posledních 30 dní, kde teklo
  for (const t of testyVysl.filter((x) => x.verdikt === 'tece' && dnesISO(new Date(x.zacatek)) >= pridejDny(dnes, -30))) {
    const den = dnesISO(new Date(t.zacatek));
    pridej({ id: `test:${t.id}`, uroven: 'cervena', ikona: '🚨', kdy: den,
      nazev: `Test úniku: teče ${cisloCs(t.lh, 0)} l za hodinu`,
      text: `${formatDatum(den)} ${formatCas(t.zacatek)}–${formatCas(t.konec)}: ${cisloCs(t.litru, 0)} l za ${cisloCs(t.minut, 0)} min, i když nic nejelo`
        + ` (≈ ${cisloCs(t.m3Den, 1)} m³ za den).${t.poznamka ? ` ${t.poznamka}.` : ''} Zavírej postupně části rozvodu a měř znovu – kde průtok přestane, tam teče.` });
  }
  // b) výkyvy intervalů
  for (const iv of intervaly.filter((x) => x.vykyv)) {
    const v = iv.vykyv;
    const kdy = kdyIntervalu(iv);
    if (v.druh === 'bezprovozu') {
      pridej({ id: `bezprovozu:${iv.do}`, uroven: 'cervena', ikona: '🚨', kdy: iv.do, nazev: 'Voda teče i bez provozu',
        text: `${kdy}: ${cisloCs(iv.m3, 1)} m³, ale boxy neběžely. Hledej únik vody.` });
    } else if (v.druh === 'navic') {
      pridej({ id: `voda:${iv.do}`, uroven: v.uroven, ikona: '💧', kdy: iv.do,
        nazev: `Voda navíc: o ${cisloCs(iv.navic, 1)} m³ víc, než odpovídá provozu`,
        text: `${kdy}: ${cisloCs(iv.m3, 1)} m³ při ${cisloCs(iv.mth, 0)} mth, podle provozu by to mělo být ${cisloCs(iv.ocekavano, 1)} m³`
          + `${iv.udalosti.length ? ` (v servisu: ${iv.udalosti.map((u) => `${formatDatum(u.datum)} ${u.text}`).join('; ')})` : ''}. Zkontroluj únik – udělej test úniku.` });
    } else if (v.druh === 'skok') {
      pridej({ id: `interval:${iv.do}`, uroven: 'oranzova', ikona: '💧', kdy: iv.do,
        nazev: `Vodoměr: ${cisloCs(iv.zaDen / v.obvykle, 1)}× víc vody za den než obvykle`,
        text: `${kdy}: ${cisloCs(iv.zaDen, 1)} m³ za den, obvykle ${cisloCs(v.obvykle, 1)} m³. Motohodiny za tu dobu chybí, takže nevím, jestli to bylo mytím.` });
    } else if (v.druh === 'preklep') {
      pridej({ id: `preklep:${iv.do}`, uroven: 'oranzova', ikona: '🔢', kdy: iv.do, nazev: `Odečet ${formatDatum(iv.do, true)} vypadá jako překlep`,
        text: `Do ${formatDatum(iv.do)} ${cisloCs(iv.zaDen, 1)} m³ za den a hned potom skoro nic (obvykle ${cisloCs(v.obvykle, 1)} m³). Zkontroluj číslo (fotka?) a oprav ho.` });
    }
  }
  // c) posledních 7–14 dní
  if (tyden?.vykyv) {
    pridej({ id: `tyden:${tyden.do}`, uroven: tyden.navic > tyden.ocekavano * VODA.navicPodil ? 'cervena' : 'oranzova', ikona: '📈', kdy: tyden.do,
      nazev: `Posledních ${dniText(tyden.dni)}: o ${cisloCs(tyden.navic, 1)} m³ víc, než odpovídá provozu`,
      text: `${formatDatum(tyden.od)} – ${formatDatum(tyden.do, true)}: ${cisloCs(tyden.m3, 1)} m³ při ${cisloCs(tyden.mth, 0)} mth, podle provozu ${cisloCs(tyden.ocekavano, 1)} m³ `
        + `(≈ ${cisloCs(tyden.navic / tyden.dni, 1)} m³ za den navíc). Malý stálý únik – udělej test úniku.` });
  }
  // d) voda mimo mytí; když poslední test úniku v běžném stavu (nic nezavřené) za 14 dní nic nenašel, jde jen o info
  if (model.spolehlive && model.zaklad > VODA.mimoMytiDen) {
    const platne = testyVysl.filter((t) => ['tece', 'netece'].includes(t.verdikt) && dnesISO(new Date(t.zacatek)) >= pridejDny(dnes, -14));
    const cisty = platne[0]?.verdikt === 'netece' && !String(platne[0].poznamka || '').trim() ? platne[0] : null;
    pridej(cisty ? {
      id: 'mimomyti', uroven: 'info', ikona: '🕳️', kdy: posledni?.datum,
      nazev: `Mimo mytí asi ${cisloCs(model.zaklad, 1)} m³ za den, test úniku nic nenašel`,
      text: `Test ${formatDatum(dnesISO(new Date(cisty.zacatek)))} ${formatCas(cisty.zacatek)}: když nic nejelo, neteklo nic. Voda mimo mytí jde nejspíš na věci, `
        + 'které běží jen občas (zimní provoz, osmóza, změkčovač, WC). Kdyby číslo rostlo, udělej test znovu.',
    } : {
      id: 'mimomyti', uroven: 'oranzova', ikona: '🕳️', kdy: posledni?.datum,
      nazev: `Mimo mytí teče asi ${cisloCs(model.zaklad, 1)} m³ za den`,
      text: `To je ≈ ${cisloCs((model.zaklad * 1000) / 24, 0)} l za hodinu, i když nikdo nemyje (odhad z ${model.n} intervalů za ${dniText(model.dni)}). `
        + 'Část může být zimní provoz, osmóza nebo změkčovač, zbytek je únik. Test úniku ukáže, kolik teče, když nic nejede.',
    });
  }
  // e) faktura pronajímatele proti vodoměru
  for (const f of (vyuctovani || []).filter((x) => x?.obdobi && x.voda_m3 != null)) {
    const od = f.obdobi;
    const do_ = pridejDny(konecMesice(f.obdobi), 1);
    const fakturovano = Number(f.voda_m3);
    const blizko = (den) => rada.some((o) => Math.abs(rozdilDni(o.datum, den)) <= 1);
    if (blizko(od) && blizko(do_)) {
      const a = stavMeridlaKDatu(rada, od);
      const b = stavMeridlaKDatu(rada, do_);
      if (a == null || b == null) continue;
      const namereno = b - a;
      const rozdil = fakturovano - namereno;
      if (Math.abs(rozdil) > Math.max(VODA.fakturaM3, VODA.faktura * fakturovano)) {
        pridej({ id: `faktura:${od}`, uroven: 'oranzova', ikona: '🧾', kdy: od, nazev: `Faktura za vodu nesedí s vodoměrem (${nazevMesice(od)})`,
          text: `Fakturováno ${cisloCs(fakturovano, 1)} m³, vodoměr ukázal ${cisloCs(namereno, 1)} m³ – o ${cisloCs(Math.abs(rozdil), 1)} m³ ${rozdil > 0 ? 'víc' : 'míň'}. `
            + (rozdil > 0 ? 'Platíš za vodu, kterou tvůj vodoměr neviděl – teče někde před ním, nebo pronajímatel odečítá jiný vodoměr.'
              : 'Vodoměr ukazuje víc, než pronajímatel účtuje – odečítá jiný vodoměr, nebo k jinému dni?') });
      }
      continue;
    }
    // Z části měsíce: intervaly, které leží aspoň z 80 % v měsíci a mají dohromady aspoň 7 dní
    const vMesici = intervaly.filter((iv) => {
      const prekryv = rozdilDni(iv.od < od ? od : iv.od, iv.do > do_ ? do_ : iv.do);
      return prekryv > 0 && prekryv >= 0.8 * iv.dni;
    });
    const dni = vMesici.reduce((s, x) => s + x.dni, 0);
    if (dni < VODA.fakturaDni) continue;
    const zaDenVodomer = vMesici.reduce((s, x) => s + x.m3, 0) / dni;
    const zaDenFaktura = fakturovano / rozdilDni(od, do_);
    if (!(zaDenFaktura > 0)) continue;
    const pomer = zaDenVodomer / zaDenFaktura;
    if (pomer > VODA.fakturaPomer || pomer < 1 / VODA.fakturaPomer) {
      const obdobi = `${formatDatum(vMesici[0].od)} – ${formatDatum(vMesici[vMesici.length - 1].do, true)}`;
      pridej({ id: `faktura:${od}`, uroven: 'info', ikona: '🧾', kdy: od, nazev: `Faktura za vodu nesedí s vodoměrem (${nazevMesice(od)})`,
        text: `Vodoměr ${obdobi} ukazuje ${cisloCs(zaDenVodomer, 1)} m³ za den, faktura za ${nazevMesice(od)} v průměru ${cisloCs(zaDenFaktura, 1)} m³ za den. `
          + 'Zjisti, jestli pronajímatel fakturuje podle stejného vodoměru a ke kterému dni ho odečítá. S denními odečty to appka porovná přesně.' });
    }
  }
  // f) chybí data
  const stari = posledni ? rozdilDni(posledni.datum, dnes) : null;
  if (stari == null || stari >= VODA.bezOdectuDni) {
    pridej({ id: 'bezodectu', uroven: stari == null || stari >= 8 ? 'oranzova' : 'info', ikona: '📟', kdy: dnes, nazev: 'Zapiš stav vodoměru',
      text: posledni ? `Naposledy ${formatDatum(posledni.datum, true)} (před ${dniText(stari)}). Únik se pozná jen z denních odečtů – zapisuj každý den ráno při příchodu.`
        : 'Zatím žádný odečet. Únik se pozná jen z denních odečtů – zapisuj každý den ráno při příchodu.' });
  }
  const posledniMth = [...radyOdectu(odecty || []).values()].map((r) => r[r.length - 1]?.datum).filter(Boolean).sort().pop() || null;
  if (posledni && (!posledniMth || posledniMth < posledni.datum)) {
    const dniMth = posledniMth ? rozdilDni(posledniMth, dnes) : null;
    pridej({ id: 'bezmth', uroven: dniMth == null || dniMth >= 2 ? 'oranzova' : 'info', ikona: '⏱️', kdy: dnes,
      nazev: posledniMth ? `Motohodiny chybí od ${formatDatum(posledniMth, true)}` : 'Chybí motohodiny',
      text: 'Bez motohodin appka nepozná, kolik vody šlo na mytí a kolik jinam. Robot je čte z panelu každý večer – když nečte, zapiš je ručně v Servisu → Motohodiny.' });
  }
  if (!model.spolehlive && rada.length) {
    pridej({ id: 'model', uroven: 'info', ikona: '📐', kdy: dnes, nazev: 'Zatím nejde oddělit vodu na mytí od zbytku',
      text: model.duvod === 'stejne' ? 'Dny jsou si moc podobné – potřebuju odečty i v klidných a rušných dnech. Zapisuj každý den.'
        : model.duvod === 'nesedi' ? 'Čísla si odporují (překlep v odečtu, nebo odečty v různou denní dobu?). Zapisuj každý den ve stejnou dobu.'
          : `Potřebuju aspoň ${VODA.minIntervalu} odečtů za ${VODA.minDni} dní se změřenými motohodinami (teď ${model.n}). Zapisuj každý den ráno.` });
  }
  const PORADI = { cervena: 0, oranzova: 1, info: 2 };
  nej.sort((a, b) => (PORADI[a.uroven] - PORADI[b.uroven]) || (a.kdy < b.kdy ? 1 : a.kdy > b.kdy ? -1 : 0));
  return { intervaly, model, tyden, testy: testyVysl, nejasnosti: nej, posledni };
}
