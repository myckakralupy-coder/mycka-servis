// Supabase Edge Function „trh“: denní srovnání nákladů s trhem a hlídání podezřelostí (Michal 15. 12. 2026: „udělej
// skript, který to bude pravidelně porovnávat s trhem“, „ať to běží trvale bez tokenů“ – žádná AI, jen veřejná data).
// Každé ráno ji volá databáze (pg_cron → public.trh_spust). Co dělá:
//  1. doplní chybějící dny v public.trh_den: cena elektřiny na denním trhu (energy-charts.info, záloha OTE), kurz eura
//     (ECB přes frankfurter.dev, záloha ČNB) a hodinové teploty v Kralupech (otevřená data ČHMÚ),
//  2. fakturám, které chodí jen jako odkaz bez částky, doplní částku podle platby se stejným variabilním symbolem,
//  3. spustí stejné vyhodnocení jako appka (js/naklady.js) a nové podezřelosti pošle správci do telefonu (hlidac_ohlas).
//
// Přihlášení: klíč plánovače z Vaultu (trh_klic_plati) nebo přihlášený správce. Nic neposílá ven, jen čte veřejná data.
// POST JSON { od?: 'YYYY-MM-DD', bezHlaseni? } → { ok, dny, spot, kurz, teploty, nalezu, ohlaseno, chyby }

import { dnesISO, pridejDny, rozdilDni, prehledPretazeni } from '../../../js/logika.js';
import { vyhodnotNaklady, cerstvyNalez } from '../../../js/naklady.js';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const STANICE = '0-203-0-11510';            // ČHMÚ Kralupy nad Vltavou
const CHMU = 'https://opendata.chmi.cz/meteorology/climate/recent/data/10min';
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const odpoved = (telo: unknown, status = 200) => new Response(JSON.stringify(telo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

async function rest(cesta: string, metoda = 'GET', telo?: unknown, prefer = 'return=representation') {
  const r = await fetch(`${URL_}/rest/v1/${cesta}`, {
    method: metoda, headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: prefer },
    body: telo === undefined ? undefined : JSON.stringify(telo),
  });
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error(d?.message || `Chyba databáze ${r.status}`);
  return d;
}
const web = (adresa: string) => fetch(adresa, { signal: AbortSignal.timeout(25000), headers: { Accept: 'application/json, text/plain' } });

async function smi(req: Request): Promise<boolean> {
  const token = String(req.headers.get('Authorization') || '').replace(/^bearer\s+/i, '').trim();
  if (!token) return false;
  if (!token.includes('.')) return (await rest('rpc/trh_klic_plati', 'POST', { p_klic: token })) === true;
  const ja = await fetch(`${URL_}/auth/v1/user`, { headers: { apikey: SERVICE, Authorization: `Bearer ${token}` } }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!ja?.id) return false;
  const [osoba] = await rest(`osoba?select=role,aktivni&id=eq.${ja.id}`);
  return Boolean(osoba?.aktivni && osoba.role === 'spravce');
}

// ---------- 1. Veřejná data ----------
const prumer = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;
const mistni = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
/** Okamžik → [místní den, hodina]. */
const denHodina = (t: Date): [string, number] => { const s = mistni.format(t); return [s.slice(0, 10), Number(s.slice(11, 13))]; };

/** Průměrná cena dne na denním trhu v EUR/MWh po dnech. */
async function spotDny(od: string, do_: string): Promise<Map<string, number>> {
  const dny = new Map<string, number[]>();
  const d = await web(`https://api.energy-charts.info/price?bzn=CZ&start=${od}&end=${do_}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  (d?.unix_seconds || []).forEach((s: number, i: number) => {
    const c = d.price?.[i];
    if (c == null) return;
    const [den] = denHodina(new Date(s * 1000));
    dny.set(den, [...(dny.get(den) || []), Number(c)]);
  });
  const vysl = new Map([...dny].filter(([, x]) => x.length >= 23).map(([den, x]) => [den, prumer(x)]));
  // Záloha: operátor trhu, den po dni (jen pár posledních dní)
  for (let den = do_, n = 0; den >= od && n < 5; den = pridejDny(den, -1), n += 1) {
    if (vysl.has(den)) continue;
    const o = await web(`https://www.ote-cr.cz/cs/kratkodobe-trhy/elektrina/denni-trh/@@chart-data?report_date=${den}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const rada = (o?.data?.dataLine || []).find((x: { title?: string }) => /cena/i.test(x.title || '') && /eur/i.test(x.title || ''));
    const body = (rada?.point || []).map((p: { y: number }) => Number(p.y)).filter((x: number) => Number.isFinite(x));
    if (body.length >= 23) vysl.set(den, prumer(body));
  }
  return vysl;
}
/** Kurz eura po dnech; víkend a svátek má kurz posledního pracovního dne. */
async function kurzyDny(od: string, do_: string): Promise<Map<string, number>> {
  const zac = pridejDny(od, -10);
  const d = await web(`https://api.frankfurter.dev/v1/${zac}..${do_}?base=EUR&symbols=CZK`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const zname = new Map<string, number>(Object.entries(d?.rates || {}).map(([den, x]) => [den, Number((x as { CZK: number }).CZK)]));
  if (!zname.size) {
    const t = await web('https://www.cnb.cz/cs/financni-trhy/devizovy-trh/kurzy-devizoveho-trhu/kurzy-devizoveho-trhu/denni_kurz.txt').then((r) => (r.ok ? r.text() : '')).catch(() => '');
    const m = t.match(/\|EUR\|([\d,]+)/);
    if (m) zname.set(zac, Number(m[1].replace(',', '.')));
  }
  const vysl = new Map<string, number>();
  let posledni: number | null = null;
  for (let den = zac; den <= do_; den = pridejDny(den, 1)) { posledni = zname.get(den) ?? posledni; if (posledni && den >= od) vysl.set(den, posledni); }
  return vysl;
}
/** Hodinové teploty po dnech ze souborů ČHMÚ (minulé měsíce v jednom souboru, běžící po dnech). */
async function teplotyDny(dny: string[], dnes: string): Promise<Map<string, (number | null)[]>> {
  const hodiny = new Map<string, number[][]>();
  const soubory = new Set<string>();
  for (const den of dny.slice(0, 95)) {
    for (const d of [pridejDny(den, -1), den]) {   // den začíná v 22 nebo 23 hodin předchozího dne světového času
      const m = d.slice(0, 7).replace('-', '');
      soubory.add(d.slice(0, 7) < dnes.slice(0, 7) ? `${CHMU}/${d.slice(5, 7)}/10m-${STANICE}-${m}.json` : `${CHMU}/10m-${STANICE}-${d.replace(/-/g, '')}.json`);
    }
  }
  for (const adresa of [...soubory].slice(0, 35)) {
    const j = await web(adresa).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    for (const r of j?.data?.data?.values || []) {
      if (r[1] !== 'T' || r[3] == null || r[3] === '') continue;
      const [den, h] = denHodina(new Date(r[2]));
      if (!hodiny.has(den)) hodiny.set(den, Array.from({ length: 24 }, () => []));
      hodiny.get(den)![h].push(Number(r[3]));
    }
  }
  return new Map([...hodiny].map(([den, h]) => [den, h.map((x) => (x.length ? Math.round(prumer(x) * 10) / 10 : null))]));
}

async function doplnTrh(od: string, dnes: string, chyby: string[]) {
  const mam = new Map<string, { spot_eur: number | null; kurz: number | null; teploty: unknown }>((await rest(`trh_den?select=den,spot_eur,kurz,teploty&den=gte.${od}&order=den.desc&limit=1000`)).map((r: { den: string }) => [r.den, r]));
  const dny: string[] = [];
  for (let d = od; d <= dnes; d = pridejDny(d, 1)) dny.push(d);
  const bezSpotu = dny.filter((d) => mam.get(d)?.spot_eur == null || mam.get(d)?.kurz == null);
  const bezTeplot = dny.filter((d) => d < dnes && !mam.get(d)?.teploty).reverse();   // nejnovější napřed
  const [spot, kurzy] = bezSpotu.length ? await Promise.all([spotDny(bezSpotu[0], dnes), kurzyDny(bezSpotu[0], dnes)]) : [new Map<string, number>(), new Map<string, number>()];
  const teploty = bezTeplot.length ? await teplotyDny(bezTeplot, dnes) : new Map<string, (number | null)[]>();
  const radky = [];
  let [nSpot, nKurz, nTeplot] = [0, 0, 0];
  for (const den of new Set([...bezSpotu, ...bezTeplot])) {
    const stary = mam.get(den);
    const spot_eur = stary?.spot_eur ?? (spot.has(den) ? Math.round(spot.get(den)! * 100) / 100 : null);
    const kurz = stary?.kurz ?? kurzy.get(den) ?? null;
    const t = teploty.get(den);
    const tep = stary?.teploty ?? (t && t.filter((x) => x != null).length >= 20 ? t : null);
    if (stary?.spot_eur == null && spot_eur != null) nSpot += 1;
    if (stary?.kurz == null && kurz != null) nKurz += 1;
    if (!stary?.teploty && tep) nTeplot += 1;
    if (spot_eur == null && kurz == null && !tep) continue;
    radky.push({ den, spot_eur, kurz, spot_kc: spot_eur != null && kurz != null ? Math.round(spot_eur * kurz * 100) / 100 : null, teploty: tep, zapsano: new Date().toISOString() });
  }
  if (radky.length) await rest('trh_den?on_conflict=den', 'POST', radky, 'resolution=merge-duplicates,return=minimal');
  if (bezSpotu.length && !nSpot && bezSpotu.some((d) => d < dnes)) chyby.push('cenu z burzy se nepodařilo stáhnout');
  if (bezTeplot.some((d) => rozdilDni(d, dnes) > 2) && !nTeplot) chyby.push('teploty z ČHMÚ se nepodařilo stáhnout');
  return { dny: radky.length, spot: nSpot, kurz: nKurz, teploty: nTeplot };
}

// ---------- 2. Faktury z odkazu bez částky ----------
async function doplnCastky(): Promise<number> {
  const bez = await rest('faktura?select=id,vs,cislo,chyby&celkem=is.null&rucne=eq.false&odkaz=not.is.null&stav=eq.kontrola&limit=50');
  let n = 0;
  for (const f of bez) {
    const vs = String(f.vs || f.cislo || '').replace(/\D/g, '');
    if (vs.length < 5) continue;
    const p = await rest(`ucet_pohyb?select=castka,datum&vs=eq.${vs}&castka=lt.0&limit=2`);
    if (p.length !== 1) continue;
    const chyby = (f.chyby || []).filter((x: string) => x !== 'chybí částka');
    await rest(`faktura?id=eq.${f.id}`, 'PATCH', { celkem: -Number(p[0].castka), k_uhrade: -Number(p[0].castka), chyby, ...(chyby.length ? {} : { stav: 'ok' }), upozorneni: ['Faktura chodí jen jako odkaz, částka je doplněná podle platby z účtu.'] }, 'return=minimal');
    n += 1;
  }
  return n;
}

// ---------- 3. Vyhodnocení a hlášení ----------
async function vyhodnot(dnes: string) {   // databáze vydá nejvýš 1000 řádků, proto vždycky nejnovější napřed
  const rok = `${Number(dnes.slice(0, 4)) - 2}-01-01`;
  const [vyuctovani, odecty, bouda, vycetky, nastaveni, trhDny, ceny, radky, zaznamy, faktury, dodavatele, pohyby, zarazeni, ucet, hotovost, nalez, osoby, sazby, dochazka, pretazeni] = await Promise.all([
    rest(`vyuctovani?select=*&obdobi=gte.${rok}`), rest(`odecet?select=misto_id,datum,mth&datum=gte.${rok}&order=datum.desc&limit=1000`), rest('meridlo_odecet?select=datum,stav&meridlo=eq.bouda&order=datum.desc&limit=1000'), rest('trzba?select=rok,mesic,vstup'),
    rest('nastaveni?select=klic,hodnota&klic=in.(spravce_trzby_historie,spravce_lide_naklady,vyplata,limit_hodin_den,pretazeni_od)'), rest(`trh_den?select=den,spot_kc,teploty&den=gte.${rok}&order=den.desc&limit=1000`), rest('trh_cena?select=*'), rest('spotreba?select=*'),
    rest('zaznam?select=nazev,datum&nazev=ilike.*zimn*provoz*'), rest(`faktura?select=id,dodavatel,dodavatel_nazev,druh,kategorie,cislo,vs,ucet,vystaveno,splatnost,obdobi,mesicu,mena,kurz,zaklad_kc,celkem_kc,k_uhrade,zaplaceno,polozky,stav,chyby,upozorneni,prijato&order=vystaveno.desc.nullslast&limit=1000`),
    rest('dodavatel?select=*'), rest(`ucet_pohyb?select=id,datum,castka,typ,protiucet,vs,nazev_protiuctu,zprava,identifikace,komentar&castka=lt.0&datum=gte.${rok}&order=datum.desc&limit=1000`), rest('platba_zarazeni?select=*'), rest('ucet_fio?select=historie_od,stazeno_do'),
    rest('naklad?select=id,rok,mesic,datum,druh,castka,popis,komu'), rest('nalez?select=klic,stav'),
    rest('osoba?select=id,jmeno,role,aktivni'), rest('osoba_sazba?select=osoba_id,sazba_kc_h'), rest(`dochazka?select=osoba_id,den,prichod,odchod&odchod=not.is.null&den=gte.${rok}&order=den.desc&limit=1000`),
    rest(`pretazeni?select=osoba_id,den,rozhodnuto_min,schvaleno_min&den=gte.${rok}&order=den.desc&limit=1000`),
  ]);
  const hodnota = (klic: string) => nastaveni.find((n: { klic: string }) => n.klic === klic)?.hodnota;
  // Přetažení přes denní strop se proplácí jen schválené (db/058). pretazeni_prehled čte práva přihlášeného, proto výpočet tady.
  const prescasy = prehledPretazeni(dochazka, pretazeni, { zamestnanci: new Set(osoby.filter((o: { role: string }) => ['zamestnanec', 'brigada'].includes(o.role)).map((o: { id: string }) => o.id)),
    limitMin: Math.round(Number(hodnota('limit_hodin_den') ?? 8) * 60), od: hodnota('pretazeni_od'), dnes });
  const lide = { osoby, sazby, dochazka, pretazeni: prescasy, nastaveni: hodnota('spravce_lide_naklady') || null, zaokrouhleni: hodnota('vyplata')?.zaokrouhleni_min || 0 };
  const v = vyhodnotNaklady({ vyuctovani, odecty, bouda, vycetky, historie: hodnota('spravce_trzby_historie') || {}, trhDny, ceny, radky, zaznamy, faktury, dodavatele, pohyby, zarazeni, ucet: ucet[0] || null, hotovost, lide, dnes });
  const vim = new Set(nalez.map((n: { klic: string }) => n.klic));
  return v.nalezy.filter((n: { klic: string }) => !vim.has(n.klic));
}

/** Nové podezřelosti posledních dvou měsíců do telefonu: do tří každá zvlášť, víc najednou v jednom souhrnu. */
async function ohlas(nalezy: { klic: string; uroven: string; ikona: string; nazev: string; text: string; obdobi: string; kc: number | null }[], uz: string[], dnes: string) {
  const znam = new Set(uz);
  const nove = nalezy.filter((n) => n.uroven !== 'info' && !znam.has(n.klic) && cerstvyNalez(n, dnes));
  const posli = (klic: string, nazev: string, text: string) => rest('rpc/hlidac_ohlas', 'POST', { p_klic: klic.slice(0, 80), p_nazev: nazev.slice(0, 120), p_text: text.slice(0, 500), p_pauza: '20 hours' });
  if (nove.length && nove.length <= 3) for (const n of nove) await posli(`naklady:${n.klic}`, `${n.ikona} ${n.nazev}`, n.text);
  else if (nove.length) {
    const serazene = [...nove].sort((a, b) => (a.uroven === b.uroven ? (b.kc || 0) - (a.kc || 0) : a.uroven === 'cervena' ? -1 : 1));
    await posli(`naklady:souhrn:${dnes}`, `💸 Náklady: ${nove.length} nových podezřelostí`, `${serazene.slice(0, 3).map((n) => `${n.ikona} ${n.nazev}`).join(' · ')} · … Všechny jsou v appce: Více → Náklady.`);
  }
  return nove.map((n) => n.klic);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return odpoved({ message: 'Čekám POST.' }, 405);
  try {
    if (!await smi(req)) return odpoved({ message: 'Srovnání s trhem spouští jen správce.' }, 403);
    const telo = await req.json().catch(() => ({}));
    const dnes = dnesISO();
    const od = /^20\d{2}-\d{2}-\d{2}$/.test(telo?.od || '') ? telo.od : pridejDny(dnes, -45);
    const chyby: string[] = [];
    const [stav] = await rest('trh_stav?select=*&id=eq.1');
    const data = await doplnTrh(od, dnes, chyby).catch((e) => { chyby.push(String(e?.message || e)); return { dny: 0, spot: 0, kurz: 0, teploty: 0 }; });
    const castek = await doplnCastky().catch((e) => { chyby.push(String(e?.message || e)); return 0; });
    const uz: string[] = stav?.vysledek?.ohlaseno || [];
    let nalezy: Awaited<ReturnType<typeof vyhodnot>> = [];
    let nove: string[] = [];
    try { nalezy = await vyhodnot(dnes); if (telo?.bezHlaseni !== true) nove = await ohlas(nalezy, uz, dnes); } catch (e) { chyby.push(String((e as Error)?.message || e)); }
    const vysledek = { ...data, castek, nalezu: nalezy.length, vaznych: nalezy.filter((n: { uroven: string }) => n.uroven !== 'info').length, ohlaseno: [...new Set([...uz, ...nove])].slice(-400) };
    await rest('trh_stav?on_conflict=id', 'POST', { id: 1, naposledy: new Date().toISOString(), vysledek, chyba: chyby.join('; ').slice(0, 500) || null }, 'resolution=merge-duplicates,return=minimal');
    return odpoved({ ok: !chyby.length, ...vysledek, ohlaseno: nove, chyby });
  } catch (e) {
    return odpoved({ message: String((e as Error)?.message || e) }, 500);
  }
});
