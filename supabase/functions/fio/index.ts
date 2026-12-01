// Supabase Edge Function „fio“: bankovní účet u Fio jen ke čtení (Tržby → Banka, Michal 1. 12.).
// Token (64 znaků; internetbanking Fio → Nastavení → API → Přidat token, práva „Pouze sledovat účet“) vkládá
// správce v appce. Funkce ho nejdřív ověří u Fio, pak ho uloží do Supabase Vault (public.fio_nastav_token) –
// appka ho zpátky nedostane. Klíč service_role dává Supabase sám (SUPABASE_SERVICE_ROLE_KEY), v repozitáři není.
//
// Jen správce (přihlášení appky v hlavičce Authorization):
// POST { akce: 'pripojit', token } → ověří token u Fio, uloží ho a rovnou stáhne posledních 88 dní
// POST { akce: 'stahni', od? }      → pohyby od posledního stažení do dneška; od = starší historie (Fio ji pustí
//                                    10 minut po odemčení zámku u tokenu v internetbankingu)
// POST { akce: 'odpojit' }          → smaže token (stažené pohyby zůstanou)
// Naplánované stažení (pg_cron → public.fio_stahni_planovane): POST { akce: 'stahni' } s klíčem plánovače.
//
// Ukládá pohyby (ucet_pohyb), zůstatek na konci každého staženého dne (ucet_zustatek, z konečného zůstatku
// výpisu a pohybů, s kontrolou proti počátečnímu) a stav napojení (ucet_fio).
// Fio: jedno volání za 30 s na token (jinak 409), bez odemčení jen 90 dní zpět (jinak 422), neplatný token 500.

const URL_ = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const FIO = 'https://fioapi.fio.cz/v1/rest';
const BEZ_ODEMCENI_DNI = 88; // Fio pustí bez odemčení 90 dní zpět; rezerva na časová pásma
const ZPET_DNI = 7; // běžné stažení vezme i týden zpátky (pozdě zaúčtované pohyby se doplní)
const MEZI_VOLANIMI_MS = 31_000;
const CEKAT_NA_FIO_MS = 60_000;
const DAVKA = 500;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const odpoved = (telo: unknown, status = 200) =>
  new Response(JSON.stringify(telo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const chyba = (zprava: string, status = 400) => odpoved({ message: zprava }, status);

/** Chyba pro správce (česky, bez technických podrobností). ulozit = zapsat do stavu napojení, ať ji appka ukáže. */
class ChybaFio extends Error {
  constructor(zprava: string, public status = 502, public ulozit = true) { super(zprava); }
}

async function rest(cesta: string, metoda = 'GET', telo?: unknown, prefer = 'return=representation') {
  const r = await fetch(`${URL_}/rest/v1/${cesta}`, {
    method: metoda,
    headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: prefer },
    body: telo === undefined ? undefined : JSON.stringify(telo),
  });
  const obsah = await r.text();
  const d = obsah ? JSON.parse(obsah) : null;
  if (!r.ok) throw new Error(d?.message || `databáze odpověděla ${r.status}`);
  return d;
}
const rpc = (nazev: string, args: Record<string, unknown> = {}) => rest(`rpc/${nazev}`, 'POST', args);
async function pocet(cesta: string): Promise<number> {
  const r = await fetch(`${URL_}/rest/v1/${cesta}`, {
    method: 'HEAD', headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, Prefer: 'count=exact' },
  });
  return Number((r.headers.get('content-range') || '').split('/')[1]) || 0;
}
async function vlozPoDavkach(tabulka: string, klic: string, radky: Record<string, unknown>[]) {
  for (let i = 0; i < radky.length; i += DAVKA) {
    await rest(`${tabulka}?on_conflict=${klic}`, 'POST', radky.slice(i, i + DAVKA), 'resolution=merge-duplicates,return=minimal');
  }
}

const denPraha = (d = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague' }).format(d);
const posun = (den: string, dni: number) => {
  const d = new Date(`${den}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dni);
  return d.toISOString().slice(0, 10);
};
/** Den z Fio: v JSON „2026-11-30+0100“, pro jistotu i milisekundy. */
function denFio(v: unknown): string | null {
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
  if (typeof v === 'number' && Number.isFinite(v)) return denPraha(new Date(v));
  return null;
}
type Radek = Record<string, { value?: unknown } | null | undefined>;
const hodnota = (t: Radek, n: number) => t?.[`column${n}`]?.value ?? null;
const text = (v: unknown) => (v == null || String(v).trim() === '' ? null : String(v).trim().slice(0, 500));
const halere = (v: unknown) => Math.round(Number(v) * 100);
const kc = (h: number) => `${new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 2 }).format(h / 100)} Kč`;

// ---------- Fio ----------
async function zFio(token: string, od: string, do_: string, novyToken = false) {
  let r: Response;
  try {
    // Neplatný (nepotvrzený) token Fio schválně zdrží asi 30 s a pak vrátí 500 – proto čekat déle.
    r = await fetch(`${FIO}/periods/${encodeURIComponent(token)}/${od}/${do_}/transactions.json`, { signal: AbortSignal.timeout(CEKAT_NA_FIO_MS) });
  } catch (e) {
    const nazev = (e as Error)?.name || '';
    console.error('fio: spojení s Fio selhalo:', nazev, String((e as Error)?.message || '').split(token).join('***').slice(0, 200));
    throw new ChybaFio(nazev === 'TimeoutError' || nazev === 'AbortError'
      ? 'Fio do minuty neodpověděl. Zkuste to za chvíli.' : 'Spojení s Fio se nepovedlo. Zkuste to za chvíli.', 504);
  }
  if (r.status === 409) throw new ChybaFio('Fio dovoluje jedno stažení za 30 sekund. Zkuste to za chvíli.', 429, false);
  if (r.status === 422) {
    throw new ChybaFio('Fio bez odemčení pustí jen posledních 90 dní. V internetbankingu (Nastavení → API) klikněte u tokenu '
      + 'na zámek, potvrďte a do 10 minut to zkuste znovu.', 422, false);
  }
  if (r.status === 413) throw new ChybaFio('Na jedno stažení je to moc pohybů. Zkraťte období.', 413, false);
  if ([401, 403, 404, 500].includes(r.status)) {
    throw new ChybaFio(novyToken
      ? 'Fio tenhle token nepřijal. Token musí být v internetbankingu potvrzený (autorizovaný) a funguje až 5 minut '
        + 'po potvrzení – pak ho vložte znovu. Zkontrolujte taky, že je zkopírovaný celý.'
      : 'Fio token nepřijal – nejspíš vypršel nebo byl zrušen. V internetbankingu vytvořte nový (Pouze sledovat účet) '
        + 'a vložte ho v Tržby → Banka.', 400, !novyToken);
  }
  if (!r.ok) throw new ChybaFio(`Fio vrátil chybu ${r.status}. Zkuste to později.`);
  const d = await r.json().catch(() => null);
  if (!d?.accountStatement?.info) throw new ChybaFio('Fio poslal odpověď, které nerozumím.');
  return d.accountStatement;
}

/** Výpis z Fio → pohyby, zůstatek na konci každého dne období a kontrola počátečního zůstatku. */
// deno-lint-ignore no-explicit-any
export function rozeberVypis(vypis: any) {
  const info = vypis.info;
  const od = denFio(info.dateStart);
  const do_ = denFio(info.dateEnd);
  const pocatek = halere(info.openingBalance);
  const konec = halere(info.closingBalance);
  if (!od || !do_ || od > do_ || !Number.isFinite(pocatek) || !Number.isFinite(konec)) {
    throw new ChybaFio('Ve výpisu z Fio chybí období nebo zůstatek.');
  }
  const stazeno = new Date().toISOString();
  const pohyby = ((vypis.transactionList?.transaction || []) as Radek[]).map((t) => ({
    id: Number(hodnota(t, 22)),
    datum: denFio(hodnota(t, 0)),
    castka: Number(hodnota(t, 1)),
    mena: text(hodnota(t, 14)) || info.currency || 'CZK',
    typ: text(hodnota(t, 8)),
    protiucet: [hodnota(t, 2), hodnota(t, 3)].map(text).filter(Boolean).join('/') || null,
    nazev_protiuctu: text(hodnota(t, 10)),
    banka: text(hodnota(t, 12)),
    ks: text(hodnota(t, 4)),
    vs: text(hodnota(t, 5)),
    ss: text(hodnota(t, 6)),
    identifikace: text(hodnota(t, 7)),
    zprava: text(hodnota(t, 16)),
    provedl: text(hodnota(t, 9)),
    upresneni: text(hodnota(t, 18)),
    komentar: text(hodnota(t, 25)),
    stazeno,
  }));
  if (pohyby.some((p) => !Number.isSafeInteger(p.id) || !p.datum || p.datum < od || p.datum > do_ || !Number.isFinite(p.castka))) {
    throw new ChybaFio('Ve výpisu z Fio je pohyb bez čísla, data nebo částky.');
  }
  // Zůstatek na konci každého dne: od konečného zůstatku zpátky (ten je nejčerstvější), kontrola s počátečním.
  const zaDen = new Map<string, number>();
  for (const p of pohyby) zaDen.set(p.datum!, (zaDen.get(p.datum!) || 0) + halere(p.castka));
  const zustatky: { datum: string; zustatek: number }[] = [];
  let z = konec;
  for (let den = do_; den >= od; den = posun(den, -1)) {
    zustatky.push({ datum: den, zustatek: z / 100 });
    z -= zaDen.get(den) || 0;
  }
  zustatky.push({ datum: posun(od, -1), zustatek: z / 100 });
  const nesedi = z !== pocatek
    ? `Pozor: výpis z Fio nesedí – z pohybů vychází počáteční zůstatek ${kc(z)}, Fio uvádí ${kc(pocatek)}. Napište mi to.`
    : null;
  return { info, od, do: do_, konec, pohyby, zustatky, nesedi };
}

// ---------- Stav napojení ----------
async function stavNapojeni() {
  const [s] = await rest('ucet_fio?select=*&id=eq.1');
  return s || null;
}
const zapisStav = (zmena: Record<string, unknown>) =>
  rest('ucet_fio?on_conflict=id', 'POST', { id: 1, ...zmena }, 'resolution=merge-duplicates,return=minimal');

/** Na jeden token jen jedno volání za 30 s (jinak Fio vrátí 409 a stažení se nepovede). */
async function hlidejLimit(stav: { posledni_pokus?: string } | null) {
  const minule = stav?.posledni_pokus ? Date.parse(stav.posledni_pokus) : 0;
  const zbyva = Math.ceil((minule + MEZI_VOLANIMI_MS - Date.now()) / 1000);
  if (zbyva > 0) throw new ChybaFio(`Fio dovoluje jedno stažení za 30 sekund. Zkuste to za ${zbyva} s.`, 429, false);
  await zapisStav({ posledni_pokus: new Date().toISOString() });
}

// deno-lint-ignore no-explicit-any
async function uloz(vypis: any, stav: any, zmena: Record<string, unknown> = {}) {
  const v = rozeberVypis(vypis);
  const rozsah = `datum=gte.${posun(v.od, -1)}&datum=lte.${v.do}`;
  const predtim = await pocet(`ucet_pohyb?select=id&${rozsah}`);
  await vlozPoDavkach('ucet_pohyb', 'id', v.pohyby);
  await vlozPoDavkach('ucet_zustatek', 'datum', v.zustatky.map((x) => ({ ...x, zapsano: new Date().toISOString() })));
  const potom = await pocet(`ucet_pohyb?select=id&${rozsah}`);
  const od = posun(v.od, -1);
  await zapisStav({
    ...zmena,
    ucet: v.info.accountId ? `${v.info.accountId}/${v.info.bankId || ''}` : stav?.ucet ?? null,
    iban: v.info.iban || stav?.iban || null,
    mena: v.info.currency || stav?.mena || 'CZK',
    historie_od: stav?.historie_od && stav.historie_od < od ? stav.historie_od : od,
    stazeno_do: stav?.stazeno_do && stav.stazeno_do > v.do ? stav.stazeno_do : v.do,
    posledni_uspech: new Date().toISOString(),
    chyba: v.nesedi,
  });
  return { ok: true, od: v.od, do: v.do, pohybu: v.pohyby.length, novych: Math.max(0, potom - predtim), zustatek: v.konec / 100, nesedi: v.nesedi };
}

async function pripojit(token: string) {
  const t = token.replace(/\s+/g, '');
  if (!/^[!-~]{32,128}$/.test(t)) {
    throw new ChybaFio('Tohle nevypadá jako token Fio (64 znaků). Zkopírujte ho z internetbankingu celý.', 400, false);
  }
  const stav = await stavNapojeni();
  await zapisStav({ posledni_pokus: new Date().toISOString(), chyba: null });
  const dnes = denPraha();
  const vypis = await zFio(t, posun(dnes, -BEZ_ODEMCENI_DNI), dnes, true); // ověří token a rovnou stáhne
  await rpc('fio_nastav_token', { p_token: t });
  return await uloz(vypis, stav, { pripojeno: new Date().toISOString() });
}

async function stahni(od?: unknown) {
  const token = await rpc('fio_token');
  if (!token) throw new ChybaFio('Účet Fio není připojený. Vložte token v Tržby → Banka.', 400, false);
  const stav = await stavNapojeni();
  const dnes = denPraha();
  const nejstarsi = posun(dnes, -BEZ_ODEMCENI_DNI);
  let zacatek: string;
  if (od != null) {
    if (typeof od !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(od) || od > dnes || od < '2000-01-01') {
      throw new ChybaFio('Den, od kterého stáhnout, nedává smysl.', 400, false);
    }
    zacatek = od;
  } else {
    // Od posledního stažení (s týdnem rezervy); mezeru starší než 90 dní jde doplnit jen s odemčením („od“).
    zacatek = stav?.stazeno_do ? posun(stav.stazeno_do, -ZPET_DNI) : nejstarsi;
    if (zacatek < nejstarsi) zacatek = nejstarsi;
  }
  await hlidejLimit(stav);
  const vypis = await zFio(String(token), zacatek, dnes);
  return await uloz(vypis, stav);
}

/** Kdo volá: aktivní správce (přihlášení appky), naplánované stažení (klíč plánovače), nebo nikdo. */
async function kdo(req: Request): Promise<{ role: 'spravce' | 'planovac' } | { chyba: string; status: number }> {
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return { chyba: 'Přihlas se znovu.', status: 401 };
  if (!token.includes('.')) {
    return (await rpc('fio_planovac_plati', { p_klic: token })) === true ? { role: 'planovac' } : { chyba: 'Neplatný klíč.', status: 401 };
  }
  const ja = await fetch(`${URL_}/auth/v1/user`, { headers: { apikey: SERVICE, Authorization: `Bearer ${token}` } })
    .then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!ja?.id) return { chyba: 'Přihlášení vypršelo, přihlas se znovu.', status: 401 };
  const [osoba] = await rest(`osoba?select=role,aktivni&id=eq.${ja.id}`);
  if (!osoba?.aktivni || osoba.role !== 'spravce') return { chyba: 'Bankovní účet připojuje a stahuje jen správce.', status: 403 };
  return { role: 'spravce' };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return chyba('Čekám POST.', 405);
  const telo = await req.json().catch(() => null);
  if (!telo || typeof telo !== 'object') return chyba('Čekám JSON.');
  try {
    const ja = await kdo(req);
    if ('chyba' in ja) return chyba(ja.chyba, ja.status);
    if (ja.role === 'planovac' && (telo.akce !== 'stahni' || telo.od != null)) return chyba('Plánovač smí jen stahovat.', 403);
    try {
      if (telo.akce === 'pripojit') return odpoved(await pripojit(String(telo.token ?? '')));
      if (telo.akce === 'stahni') return odpoved(await stahni(telo.od));
      if (telo.akce === 'odpojit') {
        await rpc('fio_nastav_token', { p_token: null });
        await zapisStav({ pripojeno: null, chyba: null });
        return odpoved({ ok: true });
      }
      return chyba('Neznámá akce.');
    } catch (e) {
      if (e instanceof ChybaFio && e.ulozit && telo.od == null) {
        await zapisStav({ chyba: e.message }).catch(() => {});
      }
      throw e;
    }
  } catch (e) {
    if (e instanceof ChybaFio) return chyba(e.message, e.status);
    console.error('fio:', (e as Error).message);
    return chyba('Něco se pokazilo při práci s databází. Zkuste to za chvíli.', 500);
  }
});
