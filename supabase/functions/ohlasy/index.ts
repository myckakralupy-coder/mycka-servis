// Supabase Edge Function „ohlasy“: komentáře, soukromé zprávy, označení, pozvánky ke spolupráci a recenze z Instagramu a Facebooku
// (Více → Instagram a Facebook, Michal 28. 12. 2026). Čte je přes oficiální rozhraní Mety (Graph API), Claude k nim napíše
// tři návrhy odpovědi a odejde jen to, co majitel v appce schválí.
//
// Tajemství vkládá majitel v appce, funkce je nejdřív vyzkouší a pak uloží do Supabase Vault (public.ohlasy_nastav_tajne);
// appka je zpátky nedostane: token systémového uživatele z firemního účtu Mety a klíč ke Claude. Klíč service_role dává
// Supabase sám.
//
// Jen majitel (public.ohlasy_majitel, přihlášení appky v hlavičce Authorization):
// POST { akce: 'pripojit', token, stranka? }   → ověří token, uloží ho a rovnou všechno stáhne; když token vidí víc stránek
//                                                s Instagramem, vrátí { vyber: [{ id, jmeno, ig }] } a appka pošle i stranka
// POST { akce: 'claude', klic }                → ověří a uloží klíč ke Claude (klic: null ho smaže)
// POST { akce: 'stahni' }                      → zkontroluje teď
// POST { akce: 'odpovedet', id, text, presto?, videl? } → odpověď na komentář (nebo pod příspěvek, kde nás autor zmínil
//                                                v popisku) nebo na soukromou zprávu; když tam mezitím naše odpověď už je,
//                                                neodejde a vrátí { jinde: true, text }. videl = poslední zpráva, kterou
//                                                majitel v appce vidí: když od té doby přibyla další, vrátí { pribylo, ohlas }
// POST { akce: 'pozvanka', id, prijmout }      → přijme nebo odmítne pozvánku ke spolupráci
// POST { akce: 'navrh', id, text?, prani? }    → tři nové návrhy: z toho, co majitel napsal nebo vybral (text, stačí i kousek),
//                                                a podle přání („kratší“, „víc vtipu“)
// POST { akce: 'odpojit' }                     → smaže token (stažené ohlasy zůstanou)
// Naplánované stažení (pg_cron → public.ohlasy_stahni_planovane): POST { akce: 'stahni', rychle } s klíčem plánovače.
//
// Rychlost: každou minutu se čte jen to, co se mění nejčastěji (počty komentářů, označení, stránka na Facebooku: tři dotazy),
// každou patnáctou minutu všechno. Komentáře se čtou jen u příspěvků, kde se změnil jejich počet (a jednou denně u těch
// z posledních 30 dní). Oznámení odejde hned, návrh se dopisuje na pozadí. Když se Meta blíží k limitu, funkce přibrzdí.
// Webhooky Mety se nepoužívají: komentáře by přes ně šly až po schválení aplikace (Advanced Access).
// Komentáře pod placenou reklamou Meta touhle cestou neposílá.
//
// Soukromé zprávy (Michal: „Proc nejdou zpravy co nam napisou?“): dva dotazy navíc, seznam konverzací na Instagramu
// a v Messengeru, a zprávy jen tam, kde něco přibylo. Odpověď z appky pustí Meta 24 hodin od poslední zprávy. Zmínka ve Story
// chodí taky jako zpráva. Jestli Meta zprávy nevydá (vypnutý přístup v Instagramu, chce aplikaci schválit), stahuje se zbytek
// dál a appka to řekne v Nastavení. Zprávy mají u Mety vlastní limit dotazů, proto i vlastní brzdu.
//
// Návrhy (ke každému vždy tři) píše vždy nejnovější Claude Opus s úsilím Extra (Michal: „At to dela vzdy nejnovejsi opus na extra pod timto uctem“)
// z kreditu na API, který je v ceně plánu Max. Jeho hlas a pravidla jsou v specialista.ts. Bez klíče appka funguje dál, jen bez
// návrhů. Claude dostane jen text ohlasu (u zprávy posledních pár zpráv) a co k němu napsal majitel, ne kdo to píše, a nemá
// žádné nástroje: umí jen vrátit text.
// verify_jwt vypnuté – přihlášení i klíč plánovače ověřuje funkce sama (jako fio).

import {
  casMety, chybaMety, komentareFb, komentareIg, kontrolaKomentaru, konverzaceMety, OKNO_MS, OPRAVNENI, oznaceniFb, oznaceniIg, PO_OKNU, pozvankyIg,
  pripravOdpoved, pripravZpravu, recenzeFb, vytizeniMety, type DruhChyby, type Konverzace, type Ohlas,
} from './meta.ts';
import { chybaClaude, POKYNY, TVAR, usiliPokusu, vyberOpus, zadaniNavrhu, zpracujNavrh, type DruhChybyClaude, type Navrhy } from './specialista.ts';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const GRAF = 'https://graph.facebook.com/v26.0';
const CLAUDE = 'https://api.anthropic.com/v1';
const CEKAT_MS = 20_000;
const NAJEDNOU = 5;              // kolik dotazů na Metu běží souběžně
const VZORU = 30;                // z kolika posledních odeslaných odpovědí se vybírá, na čem se Claude učí styl
const MEZI_STAZENIMI_MS = 20_000;
const PSANI_MS = 110_000;        // jak dlouho smí Claude psát (Supabase funkci po 150 s ukončí)
const PRIBRZDIT_OD = 80;         // procent limitu Mety, od kdy se na čtvrt hodiny přestane ptát každou minutu

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const odpoved = (telo: unknown, status = 200) =>
  new Response(JSON.stringify(telo), { status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } });
const chyba = (zprava: string, status = 400) => odpoved({ message: zprava }, status);

/** Chyba pro majitele (česky). nejiste = nevíme, jestli Meta odpověď přijala. */
class ChybaOhlasu extends Error {
  status: number;
  druh: DruhChyby;
  nejiste: boolean;
  constructor(zprava: string, status = 502, druh: DruhChyby = 'jina', nejiste = false) {
    super(zprava);
    this.status = status;
    this.druh = druh;
    this.nejiste = nejiste;
  }
}

async function rest(cesta: string, metoda = 'GET', telo?: unknown, prefer = 'return=representation') {
  const r = await fetch(`${URL_}/rest/v1/${cesta}`, {
    method: metoda,
    headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: prefer },
    // půlku smajlíku nebo nulový znak v cizím textu by databáze odmítla i s celým stažením
    body: telo === undefined ? undefined : JSON.stringify(telo, (_, v) => (typeof v === 'string' ? v.toWellFormed().replaceAll('\u0000', '') : v)),
  });
  const obsah = await r.text();
  const d = obsah ? JSON.parse(obsah) : null;
  if (!r.ok) throw new Error(d?.message || `databáze odpověděla ${r.status}`);
  return d;
}
/** Volání databázové funkce. Její „raise exception“ je věta pro člověka, proto se ukáže tak, jak je. */
async function rpc(nazev: string, args: Record<string, unknown> = {}) {
  try { return await rest(`rpc/${nazev}`, 'POST', args); } catch (e) { throw new ChybaOhlasu((e as Error).message, 400); }
}
const zapisNapojeni = (zmena: Record<string, unknown>) =>
  rest('ohlas_napojeni?on_conflict=id', 'POST', { id: 1, ...zmena }, 'resolution=merge-duplicates,return=minimal');
const ted = () => new Date().toISOString();

// ---------- Meta ----------
// deno-lint-ignore no-explicit-any
type Zaznam = Record<string, any>;

/** Nejvyšší vytížení limitů Mety během jednoho stažení. */
let limity = { procent: 0, cekat: 0 };

/** Jeden dotaz na Graph API. Adresa s tokenem se nikdy nikam nevypisuje. */
async function meta(token: string, cesta: string, parametry: Record<string, string | number | boolean> = {}, metoda: 'GET' | 'POST' = 'GET'): Promise<Zaznam> {
  const q = new URLSearchParams(Object.entries({ ...parametry, access_token: token }).map(([k, v]) => [k, String(v)]));
  let r: Response;
  try {
    r = await fetch(`${GRAF}/${cesta}${metoda === 'GET' ? `?${q}` : ''}`, {
      method: metoda,
      ...(metoda === 'POST' ? { headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: q.toString() } : {}),
      signal: AbortSignal.timeout(CEKAT_MS),
    });
  } catch {
    throw new ChybaOhlasu('Meta teď neodpovídá. Zkus to za chvíli.', 504, 'docasna', metoda === 'POST');
  }
  const u = vytizeniMety(r.headers);
  limity = { procent: Math.max(limity.procent, u.procent), cekat: Math.max(limity.cekat, u.cekat) };
  const d = await r.json().catch(() => null);
  if (r.ok && d && !d.error) return d;
  const ch = chybaMety(d, r.status);
  throw new ChybaOhlasu(ch.zprava, ch.druh === 'limit' ? 429 : ch.druh === 'docasna' ? 503 : 400, ch.druh, metoda === 'POST' && ch.druh === 'docasna');
}
/** Seznam po stránkách (kurzorem, adresu „next“ Meta u některých seznamů neposílá). */
async function seznam(token: string, cesta: string, parametry: Record<string, string | number>, stranek = 1): Promise<Zaznam[]> {
  const vse: Zaznam[] = [];
  let after = '';
  for (let i = 0; i < stranek; i += 1) {
    const d = await meta(token, cesta, after ? { ...parametry, after } : parametry);
    vse.push(...(Array.isArray(d.data) ? d.data : []));
    after = d.paging?.cursors?.after || '';
    if (!after || !d.data?.length || d.data.length < Number(parametry.limit || 25)) break;
  }
  return vse;
}
async function poSkupinach<T, V>(polozky: T[], fn: (x: T) => Promise<V>): Promise<V[]> {
  const ven: V[] = [];
  for (let i = 0; i < polozky.length; i += NAJEDNOU) ven.push(...await Promise.all(polozky.slice(i, i + NAJEDNOU).map(fn)));
  return ven;
}

type Stranka = { id: string; jmeno: string; token: string; ig_id: string | null; ig_jmeno: string | null };
const naStranku = (s: Zaznam): Stranka => ({ id: String(s.id), jmeno: String(s.name || 'Facebook'), token: String(s.access_token || ''),
  ig_id: s.instagram_business_account?.id ? String(s.instagram_business_account.id) : null, ig_jmeno: s.instagram_business_account?.username || null });
const POLE_STRANKY = 'id,name,access_token,instagram_business_account{id,username}';

let strankaPamet: { token: string; s: Stranka; kdy: number } | null = null;
/** Stránka, ke které je appka připojená, s tokenem stránky a s Instagramem, který k ní patří. Rychlé kontrole stačí hodinu stará. */
async function nactiStranku(token: string, n: Zaznam, zPameti = false): Promise<Stranka> {
  if (zPameti && strankaPamet?.token === token && strankaPamet.s.id === n.fb_id && Date.now() - strankaPamet.kdy < 3600_000) return strankaPamet.s;
  strankaPamet = null;
  let s: Stranka;
  try { s = naStranku(await meta(token, n.fb_id, { fields: POLE_STRANKY })); } catch (e) {
    if (e instanceof ChybaOhlasu && e.druh === 'neexistuje') throw new ChybaOhlasu(`Token už nevidí stránku ${n.fb_jmeno || ''}. Zkontroluj, že ji má systémový uživatel přiřazenou.`, 400, 'opravneni');
    throw e;
  }
  s = { ...s, ig_id: s.ig_id || n.ig_id || null, ig_jmeno: s.ig_jmeno || n.ig_jmeno || null };
  strankaPamet = { token, s, kdy: Date.now() };
  return s;
}
async function strankyTokenu(token: string): Promise<Stranka[]> {
  let radky = await seznam(token, 'me/accounts', { fields: POLE_STRANKY, limit: 100 });
  // systémovému uživateli Meta u některých tokenů ukáže stránky jen tady
  if (!radky.length) radky = await seznam(token, 'me/assigned_pages', { fields: POLE_STRANKY, limit: 100 }).catch(() => []);
  return radky.map(naStranku);
}

/** Do kdy token platí a co mu chybí. Jen pro informaci: když to Meta neřekne, nevadí. */
async function oTokenu(token: string): Promise<{ token_do: string | null; chybi: string[] }> {
  try {
    const { data } = await meta(token, 'debug_token', { input_token: token });
    const ma: string[] = data?.scopes || [];
    return { token_do: data?.expires_at ? new Date(data.expires_at * 1000).toISOString() : null,
      chybi: ma.length ? OPRAVNENI.filter((n) => !ma.includes(n)) : [] };
  } catch {
    return { token_do: null, chybi: [] };
  }
}

// ---------- Soukromé zprávy ----------
const DEN_MS = 24 * 3600_000;
const POLE_ZPRAV = ['id,created_time,from,to,message,is_unsupported,attachments,story,shares{type}', 'id,created_time,from,to,message'];
const poleZprav = { ig: 0, fb: 0 };   // když Meta některé pole u téhle sítě nezná, stačí samotný text
/** Jedna konverzace s posledními zprávami (Meta jich vydá nejvýš 20). */
async function nactiKonverzaci(strankaToken: string, sit: 'ig' | 'fb', id: string, my: { id: string | null; ucet: string }): Promise<Konverzace | null> {
  for (;;) {
    try {
      return konverzaceMety(await meta(strankaToken, id, { fields: `id,updated_time,participants,messages.limit(20){${POLE_ZPRAV[poleZprav[sit]]}}` }), sit, my);
    } catch (e) {
      if (!(e instanceof ChybaOhlasu) || e.druh !== 'jina' || poleZprav[sit] >= POLE_ZPRAV.length - 1) throw e;
      poleZprav[sit] += 1;
    }
  }
}
const NEVYDALA = {
  ig: 'Meta neposlala žádnou. V Instagramu myčky musí být zapnuté Zprávy a odpovědi na příběhy → Ovládací prvky zpráv → Povolit přístup ke zprávám a přijatá pozvánka v Aplikace a weby → Pozvánky pro testery. Když to nepomůže, chce Meta aplikaci nejdřív schválit.',
  fb: 'Meta neposlala žádnou. Jestli tam nějaké jsou, chce aplikaci nejdřív schválit.',
};
const BEZ_TEXTU = 'Meta ukázala konverzace, ale ne zprávy v nich. Nejspíš chce aplikaci nejdřív schválit.';
/** Nové zprávy z obou sítí. Co nejde, nezastaví zbytek stahování; proč, je ve stavu a appka to ukáže. */
async function stahniZpravy(n: Zaznam, stranka: Stranka, token: string, strankaToken: string, rychle: boolean) {
  const stav: Record<string, Zaznam> = { ...(n.zpravy || {}) };
  const konverzace: Konverzace[] = [];
  if (Date.parse(n.brzda_zprav_do) > Date.now()) return { konverzace, stav, brzda_do: n.brzda_zprav_do as string | null };
  const zname = new Map(((await rest('ohlas_konverzace?select=sit,konverzace_id,zmeneno&order=zmeneno.desc&limit=1000')) as Zaznam[])
    .map((k) => [`${k.sit}:${k.konverzace_id}`, Date.parse(k.zmeneno)]));
  const ostatni = limity;
  limity = { procent: 0, cekat: 0 };   // zprávy mají u Mety vlastní limit, ať kvůli nim nečekají komentáře
  let plno = false;
  for (const sit of (stranka.ig_id ? ['ig', 'fb'] : ['fb']) as ('ig' | 'fb')[]) {
    if (plno || (rychle && stav[sit]?.ok === false)) continue;   // naposledy je Meta nevydala: znovu se zkouší jen při velké kontrole
    const my = sit === 'ig' ? { id: stranka.ig_id, ucet: stranka.ig_jmeno || '' } : { id: stranka.id, ucet: '' };
    try {
      const dotaz = { platform: sit === 'ig' ? 'instagram' : 'messenger', fields: 'id,updated_time', limit: rychle ? 10 : 25 };
      let vse = await seznam(strankaToken, `${stranka.id}/conversations`, dotaz);
      let primo = false;   // novějším aplikacím dává Meta zprávy z Instagramu přímo od účtu, tokenem systémového uživatele (Unified Login)
      if (sit === 'ig' && !vse.length) {
        vse = await seznam(token, `${stranka.ig_id}/conversations`, dotaz).catch((e) => { if (e instanceof ChybaOhlasu && !['token', 'limit'].includes(e.druh)) return []; throw e; });
        primo = vse.length > 0;
      }
      const zmenene = vse.filter((k) => {
        const kdy = Date.parse(casMety(k.updated_time) || '');
        return k.id && kdy > Date.now() - 7 * DEN_MS && zname.get(`${sit}:${k.id}`) !== kdy;
      });
      let prazdnych = 0;
      for (let i = 0; i < zmenene.length; i += 2) {
        if (i) await new Promise((dal) => { setTimeout(dal, 1000); });   // Meta dovolí dva dotazy na konverzace za vteřinu
        await Promise.all(zmenene.slice(i, i + 2).map(async (z) => {
          let k: Konverzace | null = null;
          try { k = await nactiKonverzaci(primo ? token : strankaToken, sit, String(z.id), my); } catch (e) {
            if (!(e instanceof ChybaOhlasu) || ['token', 'limit', 'opravneni'].includes(e.druh)) throw e;
            if (e.druh === 'docasna') return;   // zkusí se příště
          }
          if (!k) prazdnych += 1;   // jen si zapamatovat, že se četla, ať se na ni neptá každou minutu
          konverzace.push(k ?? { sit, konverzace_id: String(z.id), zmeneno: casMety(z.updated_time), komu: null, autor: null, odkaz: null, konverzace: [],
            externi_id: null, text: null, kdy: null, uzavreno: false, nase_odpoved: null, nase_kdy: null });
        }));
      }
      stav[sit] = { ok: true, ...(primo ? { primo } : {}), konverzaci: vse.length, chyba: !vse.length ? NEVYDALA[sit]
        : zmenene.length ? (prazdnych === zmenene.length ? BEZ_TEXTU : null) : stav[sit]?.konverzaci ? stav[sit].chyba ?? null : null };
    } catch (e) {
      if (!(e instanceof ChybaOhlasu) || e.druh === 'token') throw e;
      if (e.druh === 'limit') { plno = true; continue; }
      if (e.druh !== 'docasna') stav[sit] = { ok: false, konverzaci: 0, chyba: e.message };
    }
  }
  const minut = plno ? Math.min(60, Math.max(15, limity.cekat)) : limity.procent >= PRIBRZDIT_OD ? 15 : limity.procent >= 60 ? 5 : 0;
  limity = ostatni;
  return { konverzace, stav, brzda_do: minut ? new Date(Date.now() + minut * 60_000).toISOString() : null };
}

// ---------- Stažení ----------
/** rychle = jen nové komentáře a označení (každou minutu); vse = první stažení po připojení (i starší příspěvky). */
async function stahni({ rychle = false, vse = false, chybi = [] as string[] } = {}) {
  const token = String(await rpc('ohlasy_tajne', { p_co: 'meta' }) || '');
  const [n] = await rest('ohlas_napojeni?select=*&id=eq.1');
  if (!token || !n?.pripojeno) throw new ChybaOhlasu('Instagram a Facebook ještě nejsou připojené.', 409);
  limity = { procent: 0, cekat: 0 };
  const stranka = await nactiStranku(token, n, rychle);
  const strankaToken = stranka.token || token;
  const ig = stranka.ig_id;
  const igJmeno = stranka.ig_jmeno || '';

  const zname = new Map<string, { komentaru: number; zkontrolovano: string }>(
    ((await rest('ohlas_prispevek?select=sit,prispevek_id,komentaru,zkontrolovano&limit=5000')) as Zaznam[])
      .map((p) => [`${p.sit}:${p.prispevek_id}`, { komentaru: p.komentaru, zkontrolovano: p.zkontrolovano }]));
  // odpověď, u které Meta neodpověděla: příspěvek se projde znovu, i když se počet komentářů nezměnil
  const nejiste = new Set(((await rest('ohlas?select=sit,prispevek_id&stav=eq.odesila&druh=eq.komentar')) as Zaznam[]).map((o) => `${o.sit}:${o.prispevek_id}`));

  const polozky: Ohlas[] = [];
  const prispevky: { sit: string; prispevek_id: string; komentaru: number }[] = [];
  const varovani: string[] = [];
  const souhrn: Record<string, number> = {};
  let pozvanky: string[] | null = null;
  let povedlo = 0;
  let posledni: ChybaOhlasu | null = null;
  /** Každý zdroj zvlášť: když jeden Meta nedá, ostatní se stáhnou. Neplatný token nebo limit skončí celé stažení. */
  const zdroj = async (nazev: string, fn: () => Promise<void>) => {
    try { await fn(); povedlo += 1; } catch (e) {
      if (!(e instanceof ChybaOhlasu)) throw e;
      if (e.druh === 'token' || e.druh === 'limit') throw e;
      posledni = e;
      varovani.push(`${nazev}: ${e.message}`);
    }
  };
  const den = DEN_MS;
  /**
   * Komentáře u příspěvků, kde se změnil počet. Jednou denně i u nových příspěvků beze změny: smazaný a hned nový komentář
   * počet nezmění. Co se nepovede, zůstane na příště (počet se nezapíše).
   */
  const komentare = async (sit: 'ig' | 'fb', seznamP: Zaznam[], v: {
    pocet: (p: Zaznam) => number; kdy: (p: Zaznam) => string; jeden: (id: string) => Promise<Zaznam>; nacti: (p: Zaznam) => Promise<{ ohlasy: Ohlas[]; prislo: number }>;
  }) => {
    const { pocet, nacti } = v;
    // příspěvek s nejistou odpovědí, který je tak starý, že už v seznamu není
    const chybejici = [...nejiste].filter((k) => k.startsWith(`${sit}:`) && !seznamP.some((p) => `${sit}:${p.id}` === k)).map((k) => k.slice(sit.length + 1));
    for (const id of chybejici) { try { seznamP = [...seznamP, await v.jeden(id)]; } catch (e) { if (!(e instanceof ChybaOhlasu)) throw e; } }
    const zmenene = seznamP.filter((p) => {
      const z = zname.get(`${sit}:${p.id}`);
      if (nejiste.has(`${sit}:${p.id}`)) return true;
      if (pocet(p) === 0) { if (z?.komentaru) prispevky.push({ sit, prispevek_id: String(p.id), komentaru: 0 }); return false; }
      return z?.komentaru !== pocet(p) || (Date.now() - Date.parse(z.zkontrolovano) > den && Date.now() - Date.parse(v.kdy(p)) < 30 * den);
    });
    let hlasi = 0; let prislo = 0; let chyb = 0;
    await poSkupinach(zmenene, async (p) => {
      try {
        const k = await nacti(p);
        polozky.push(...k.ohlasy);
        prispevky.push({ sit, prispevek_id: String(p.id), komentaru: pocet(p) });
        hlasi += pocet(p); prislo += k.prislo;
      } catch (e) {
        if (!(e instanceof ChybaOhlasu) || e.druh === 'token' || e.druh === 'limit') throw e;
        if (e.druh !== 'neexistuje') { chyb += 1; posledni = e; }
      }
    });
    souhrn[`komentaru_${sit}`] = prislo;
    if (chyb) varovani.push(`Komentáře na ${sit === 'ig' ? 'Instagramu' : 'Facebooku'}: ${posledni!.message}`);
    const nesedi = kontrolaKomentaru(sit === 'ig' ? 'Instagram' : 'Facebook', hlasi, prislo);
    if (nesedi) varovani.push(nesedi);
  };

  if (ig) {
    await zdroj('Komentáře na Instagramu', async () => {
      const pole = 'id,caption,permalink,timestamp,comments_count';
      const media = await seznam(token, `${ig}/media`, { fields: pole, limit: rychle ? 25 : 100 }, vse ? 3 : 1);
      souhrn.prispevku_ig = media.length;
      await komentare('ig', media, {
        pocet: (m) => Number(m.comments_count) || 0, kdy: (m) => String(m.timestamp), jeden: (id) => meta(token, id, { fields: pole }),
        nacti: async (m) => {
          const k = await seznam(token, `${m.id}/comments`, { fields: 'id,text,username,timestamp,replies.limit(50){id,text,username,timestamp}', limit: 50 }, 4);
          return { ohlasy: komentareIg(m, k, igJmeno), prislo: k.length };
        },
      });
    });
    await zdroj('Označení na Instagramu', async () => {
      const m = await seznam(token, `${ig}/tags`, { fields: 'id,caption,permalink,username,timestamp', limit: rychle ? 10 : 50 }, vse ? 4 : 1);
      const o = oznaceniIg(m, igJmeno);
      souhrn.oznaceni_ig = o.length;
      polozky.push(...o);
    });
    if (!rychle) await zdroj('Pozvánky ke spolupráci', async () => {
      const p = pozvankyIg(await seznam(token, `${ig}/collaboration_invites`, { limit: 50 }, 2));
      souhrn.pozvanek = p.length;
      pozvanky = p.map((x) => x.externi_id);
      polozky.push(...p);
    });
  }
  await zdroj('Komentáře na Facebooku', async () => {
    const pole = 'id,message,from,permalink_url,created_time,comments.filter(stream).limit(0).summary(total_count)';
    const feed = await seznam(strankaToken, `${stranka.id}/feed`, { fields: pole, limit: rychle ? 10 : 50 }, vse ? 3 : 1);
    souhrn.prispevku_fb = feed.length;
    polozky.push(...oznaceniFb(feed.filter((p) => p.from?.id), stranka.id, true));   // někdo nám napsal na stránku
    await komentare('fb', feed, {
      pocet: (p) => Number(p.comments?.summary?.total_count) || 0, kdy: (p) => String(p.created_time), jeden: (id) => meta(strankaToken, id, { fields: pole }),
      nacti: async (p) => {
        const k = await seznam(strankaToken, `${p.id}/comments`, { fields: 'id,message,from{id,name},created_time,permalink_url,parent{id}', filter: 'stream', limit: 100 }, 3);
        return { ohlasy: komentareFb(p, k, stranka.id), prislo: k.length };
      },
    });
  });
  if (!rychle) await zdroj('Označení na Facebooku', async () => {
    const o = oznaceniFb(await seznam(strankaToken, `${stranka.id}/tagged`, { fields: 'id,message,from,created_time,permalink_url', limit: 25 }), stranka.id);
    souhrn.oznaceni_fb = o.length;
    polozky.push(...o);
  });
  if (!rychle) await zdroj('Recenze na Facebooku', async () => {
    const r = recenzeFb(await seznam(strankaToken, `${stranka.id}/ratings`, { fields: 'created_time,recommendation_type,review_text,reviewer,open_graph_story{id}', limit: 25 }), stranka.id);
    souhrn.recenzi = r.length;
    polozky.push(...r);
  });
  if (!povedlo) throw posledni || new ChybaOhlasu('Meta nic neposlala. Zkus to za chvíli.');
  const zpravy = await stahniZpravy(n, stranka, token, strankaToken, rychle);
  souhrn.konverzaci_ig = zpravy.stav.ig?.konverzaci ?? 0;
  souhrn.konverzaci_fb = zpravy.stav.fb?.konverzaci ?? 0;
  if (!ig) varovani.push('Stránka nemá připojený Instagram, stahuje se jen Facebook.');
  if (chybi.length) varovani.push(`Tokenu chybí oprávnění: ${chybi.join(', ')}.`);

  let { novych } = await rpc('ohlasy_uloz', { p: { polozky, prispevky, pozvanky } });
  if (zpravy.konverzace.length) novych += (await rpc('ohlasy_uloz_zpravy', { p: { konverzace: zpravy.konverzace } })).novych;
  await zapisNapojeni({
    ig_id: ig, ig_jmeno: igJmeno || null, fb_jmeno: stranka.jmeno, posledni_uspech: ted(), chyba: null, chyb_v_rade: 0,
    brzda_do: limity.procent >= PRIBRZDIT_OD ? brzda() : null, zpravy: zpravy.stav, brzda_zprav_do: zpravy.brzda_do,
    // rychlá kontrola nečte všechno, tak o tom, co chybí, nerozhoduje
    ...(rychle ? {} : { varovani: varovani.length ? [...new Set(varovani)].join('\n').slice(0, 1500) : null }), ...(vse ? { souhrn } : {}),
  });
  await rpc('ohlasy_oznam');   // do telefonu hned, návrh se dopíše na pozadí
  await naPozadi(navrhniNove());
  return { ok: true, novych, varovani, souhrn };
}
/** Do kdy se Mety neptat: podle její odpovědi, nejmíň čtvrt hodiny a nejvýš hodinu. */
const brzda = () => new Date(Date.now() + Math.min(60, Math.max(15, limity.cekat)) * 60_000).toISOString();
/** Dopíše se až po odeslání odpovědi (Supabase funkci mezitím nevypne). Jinde, třeba v testech, se na to počká. */
async function naPozadi(prace: Promise<unknown>) {
  const p = prace.catch((e) => console.error('ohlasy: návrhy', (e as Error).message));   // bez návrhu jde odpovědět taky
  const beh = (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime;
  if (beh?.waitUntil) beh.waitUntil(p); else await p;
}

// ---------- Připojení ----------
async function pripojit(vstup: unknown, vybrana: unknown) {
  const token = String(vstup ?? '').replace(/\s+/g, '');
  if (!/^[!-~]{40,1000}$/.test(token)) throw new ChybaOhlasu('Tohle nevypadá jako token od Mety. Zkopíruj ho celý (začíná EAA).', 400);
  let stranky: Stranka[];
  try { stranky = await strankyTokenu(token); } catch (e) {
    if (e instanceof ChybaOhlasu && e.druh === 'token') throw new ChybaOhlasu('Meta tenhle token nepřijala. Zkontroluj, že je zkopírovaný celý, nebo vytvoř nový.', 400, 'token');
    throw e;
  }
  if (!stranky.length) {
    throw new ChybaOhlasu('Token nevidí žádnou facebookovou stránku. V nastavení firmy přiřaď systémovému uživateli stránku myčky i Instagram a token vytvoř znovu.', 400, 'opravneni');
  }
  const sIg = stranky.filter((s) => s.ig_id);
  if (!sIg.length) {
    throw new ChybaOhlasu(`Token vidí stránku ${stranky[0].jmeno}, ale ne její Instagram. Propoj Instagram se stránkou, přiřaď ho systémovému uživateli a u tokenu zaškrtni instagram_basic.`, 400, 'opravneni');
  }
  const s = sIg.length === 1 ? sIg[0] : sIg.find((x) => x.id === String(vybrana ?? ''));
  if (!s) return { vyber: sIg.map((x) => ({ id: x.id, jmeno: x.jmeno, ig: x.ig_jmeno })) };
  const { token_do, chybi } = await oTokenu(token);
  await rpc('ohlasy_nastav_tajne', { p_co: 'meta', p_hodnota: token });
  strankaPamet = null;
  await zapisNapojeni({ pripojeno: ted(), fb_id: s.id, fb_jmeno: s.jmeno, ig_id: s.ig_id, ig_jmeno: s.ig_jmeno, token_do,
    posledni_pokus: ted(), chyba: null, varovani: null, chyb_v_rade: 0, brzda_do: null, brzda_zprav_do: null, zpravy: null, chyba_ohlasena: null, souhrn: null });
  return { ...(await stahniAZapisChybu({ vse: true, chybi })), ig: s.ig_jmeno, fb: s.jmeno };
}
async function stahniAZapisChybu(volby: { rychle?: boolean; vse?: boolean; chybi?: string[] } = {}) {
  try { return await stahni(volby); } catch (e) {
    strankaPamet = null;
    if (e instanceof ChybaOhlasu && e.status !== 409) {
      if (e.druh === 'limit') await zapisNapojeni({ brzda_do: brzda() }).catch(() => {});
      await rpc('ohlasy_nevyslo', { p_chyba: e.message, p_vazna: e.druh === 'token' }).catch(() => {});
    }
    throw e;
  }
}

// ---------- Reakce ----------
/** Naše odpověď, která se u komentáře mezitím objevila přímo na síti. Když to nejde zjistit, odesílání to nezastaví. */
async function uzOdpovezeno(o: Zaznam, { token, strankaToken, stranka, igJmeno }: { token: string; strankaToken: string; stranka: string; igJmeno: string }) {
  if (o.druh !== 'komentar') return null;
  const od = Math.max(Date.parse(o.kdy) || 0, Date.parse(o.vraceno) || 0);
  try {
    const odpovedi: Zaznam[] = o.sit === 'ig'
      ? ((await meta(token, o.odpovedet_na, { fields: 'id,replies.limit(50){id,text,username,timestamp}' })).replies?.data || [])
        .filter((k: Zaznam) => String(k.username || '').toLowerCase() === igJmeno.toLowerCase()).map((k: Zaznam) => ({ text: k.text, kdy: casMety(k.timestamp) }))
      : (await seznam(strankaToken, `${o.odpovedet_na}/comments`, { fields: 'id,message,from{id},created_time', filter: 'stream', limit: 100 }))
        .filter((k) => String(k.from?.id || '') === stranka).map((k) => ({ text: k.message, kdy: casMety(k.created_time) }));
    return odpovedi.filter((k) => Date.parse(k.kdy) > od).sort((a, b) => Date.parse(a.kdy) - Date.parse(b.kdy))[0] ?? null;
  } catch (e) {
    if (e instanceof ChybaOhlasu && e.druh !== 'token') return null;
    throw e;
  }
}
/** Soukromá zpráva. Těsně před odesláním se konverzace načte znovu: neodpověděl už někdo a nepřibyla další zpráva? */
async function odpovedetZpravu(ja: string, puvodni: Zaznam, vstup: unknown, presto: boolean, videl: string) {
  const t = pripravZpravu(vstup, puvodni.sit);
  if ('chyba' in t) throw new ChybaOhlasu(t.chyba, 400);
  if (!puvodni.odpovedet_na) throw new ChybaOhlasu('Tady Meta neřekla, komu odpovědět. Odpověz přímo v Instagramu nebo v Messengeru.', 400);
  const { token, strankaToken, stranka, ig, igJmeno, primo } = await tokeny();
  const [klic, ucet] = puvodni.sit === 'ig' && primo ? [token, ig] : [strankaToken, stranka];
  let o = puvodni;
  if (o.stav === 'novy') {
    const k = await nactiKonverzaci(klic, o.sit, o.prispevek_id, o.sit === 'ig' ? { id: ig, ucet: igJmeno } : { id: stranka, ucet: '' })
      .catch((e) => { if (e instanceof ChybaOhlasu && e.druh !== 'token') return null; throw e; });   // když to nejde zjistit, odesílání to nezastaví
    if (k) await rpc('ohlasy_uloz_zpravy', { p: { konverzace: [k] } });
    [o] = await rest(`ohlas?select=*&id=eq.${o.id}`);
    if (o.stav === 'jinde' && !presto) return { ok: false, jinde: true, text: o.odpoved, kdy: o.vyrizeno };
    if (o.stav === 'novy' && videl && o.externi_id !== videl) {
      await rest(`ohlas?id=eq.${o.id}`, 'PATCH', { oznameno: ted() }, 'return=minimal');   // zrovna se na to dívá, telefon už rušit nemusí
      await naPozadi(navrhniNove());
      return { ok: false, pribylo: true, ohlas: o };
    }
  }
  if (Date.now() - Date.parse(o.kdy) > OKNO_MS) throw new ChybaOhlasu(PO_OKNU, 409, 'okno');
  await rpc('ohlasy_zamkni', { p_id: o.id, p_osoba: ja, p_text: t.text });
  return await odesli(o.id, async () => {
    const d = await meta(klic, `${ucet}/messages`, { recipient: JSON.stringify({ id: o.odpovedet_na }), message: JSON.stringify({ text: t.text }),
      ...(o.sit === 'fb' ? { messaging_type: 'RESPONSE' } : {}) }, 'POST');
    return { stav: 'odpovezeno', odpoved_id: String(d.message_id || '') || null };
  });
}
async function odpovedet(ja: string, id: string, vstup: unknown, presto: boolean, videl: string) {
  const [o] = await rest(`ohlas?select=*&id=eq.${encodeURIComponent(id)}`);
  if (!o) throw new ChybaOhlasu('Tenhle ohlas už tu není.', 404);
  if (o.druh === 'zprava') return await odpovedetZpravu(ja, o, vstup, presto, videl);
  if (!['komentar', 'oznaceni'].includes(o.druh) || !o.odpovedet_na) {
    throw new ChybaOhlasu('Na tohle Meta z appky odpovědět nedovolí. Odpověz přímo v Instagramu nebo na Facebooku.', 400);
  }
  const t = pripravOdpoved(vstup, o.oslovit);
  if ('chyba' in t) throw new ChybaOhlasu(t.chyba, 400);
  const pristup = await tokeny();
  const { token, strankaToken, ig } = pristup;
  if (o.stav === 'novy' && !presto) {
    const jina = await uzOdpovezeno(o, pristup);
    if (jina) {
      await rpc('ohlasy_jinde', { p_id: id, p_text: jina.text ?? null, p_kdy: jina.kdy });
      return { ok: false, jinde: true, text: jina.text ?? null, kdy: jina.kdy };
    }
  }
  await rpc('ohlasy_zamkni', { p_id: id, p_osoba: ja, p_text: t.text });
  return await odesli(id, async () => {
    const d = o.sit === 'fb' ? await meta(strankaToken, `${o.odpovedet_na}/comments`, { message: t.text }, 'POST')
      : o.druh === 'komentar' ? await meta(token, `${o.odpovedet_na}/replies`, { message: t.text }, 'POST')
        : await meta(token, `${ig}/mentions`, { media_id: o.odpovedet_na, message: t.text }, 'POST');
    return { stav: 'odpovezeno', odpoved_id: String(d.id || '') || null };
  }, { overitelne: o.druh === 'komentar' });
}
async function pozvanka(ja: string, id: string, prijmout: boolean) {
  const [o] = await rest(`ohlas?select=*&id=eq.${encodeURIComponent(id)}`);
  if (o?.druh !== 'pozvanka') throw new ChybaOhlasu('Tahle pozvánka už tu není.', 404);
  const { token, ig } = await tokeny();
  await rpc('ohlasy_zamkni', { p_id: id, p_osoba: ja, p_text: prijmout ? 'prijmout' : 'odmitnout' });
  return await odesli(id, async () => {
    const d = await meta(token, `${ig}/collaboration_invites`, { media_id: o.externi_id, accept: prijmout }, 'POST');
    if (d.success === false) throw new ChybaOhlasu('Instagram pozvánku nevyřídil. Zkus to v aplikaci Instagram.', 502);
    return { stav: prijmout ? 'prijato' : 'odmitnuto', odpoved_id: null };
  });
}
async function tokeny() {
  const token = String(await rpc('ohlasy_tajne', { p_co: 'meta' }) || '');
  const [n] = await rest('ohlas_napojeni?select=*&id=eq.1');
  if (!token || !n?.pripojeno) throw new ChybaOhlasu('Instagram a Facebook nejsou připojené. Vlož token ve Více → Instagram a Facebook.', 409);
  const s = await nactiStranku(token, n, true);
  return { token, strankaToken: s.token || token, stranka: s.id, ig: s.ig_id, igJmeno: s.ig_jmeno || '', primo: n.zpravy?.ig?.primo === true };
}
/**
 * Pošle Metě a zapíše výsledek. Když Meta neodpoví, nechá ohlas zamčený: stahování pak samo zjistí, jestli odpověď odešla
 * (overitelne: pod vlastním příspěvkem ji najde; pod cizím ne, tam se musí podívat majitel).
 */
async function odesli(id: string, fn: () => Promise<{ stav: string; odpoved_id: string | null }>, { overitelne = true } = {}) {
  let v: { stav: string; odpoved_id: string | null };
  try { v = await fn(); } catch (e) {
    if (e instanceof ChybaOhlasu && e.nejiste && !overitelne) {
      await rpc('ohlasy_vrat', { p_id: id });
      throw new ChybaOhlasu('Meta neodpověděla. Než to pošleš znovu, mrkni do Instagramu, jestli tam komentář není.', 504);
    }
    if (e instanceof ChybaOhlasu && e.nejiste) {
      throw new ChybaOhlasu('Meta neodpověděla, takže není jisté, jestli to odešlo. Appka to za pár minut sama ověří. Zatím to neposílej znovu.', 504);
    }
    if (e instanceof ChybaOhlasu && e.druh === 'neexistuje') {
      await rpc('ohlasy_odeslano', { p_id: id, p_stav: 'preskoceno' });
      throw new ChybaOhlasu(e.message, 410);
    }
    await rpc('ohlasy_vrat', { p_id: id });
    throw e;
  }
  await rpc('ohlasy_odeslano', { p_id: id, p_stav: v.stav, p_odpoved_id: v.odpoved_id });
  return { ok: true, stav: v.stav };
}

// ---------- Návrhy odpovědí (Claude) ----------
class ChybaPsani extends Error {
  druh: DruhChybyClaude;
  constructor(zprava: string, druh: DruhChybyClaude) { super(zprava); this.druh = druh; }
}
async function claude(klic: string, cesta: string, telo?: unknown, cekat = 20_000): Promise<Zaznam> {
  let r: Response;
  try {
    r = await fetch(`${CLAUDE}/${cesta}`, {
      method: telo === undefined ? 'GET' : 'POST',
      headers: { 'x-api-key': klic, 'anthropic-version': '2026-10-21', 'content-type': 'application/json' },
      body: telo === undefined ? undefined : JSON.stringify(telo), signal: AbortSignal.timeout(cekat),
    });
  } catch { throw new ChybaPsani('Claude to nestihl dopsat. Zkus to za chvíli.', 'docasna'); }
  const d = await r.json().catch(() => null);
  if (r.ok && d) return d;
  const ch = chybaClaude(d, r.status);
  throw new ChybaPsani(ch.zprava, ch.druh);
}
type Model = { id: string; jmeno: string; usili: string | null };
let opusPamet: { klic: string; modely: Model[]; kdy: number } | null = null;
/** Nejnovější Opus (a předchozí jako záloha). Nový model se začne používat sám, nejpozději do hodiny. */
async function opus(klic: string): Promise<Model[]> {
  if (opusPamet?.klic === klic && Date.now() - opusPamet.kdy < 3600_000) return opusPamet.modely;
  const modely = vyberOpus((await claude(klic, 'models?limit=100')).data);
  if (!modely.length) throw new ChybaPsani('Klíč ke Claude nevidí žádný model Opus.', 'model');
  opusPamet = { klic, modely, kdy: Date.now() };
  return modely;
}
/** Poslední odpovědi, které majitel odeslal, i s tím, co navrhl Claude: z rozdílu se učí, jak to majitel chce. */
const vzoryOdpovedi = () =>
  rest(`ohlas?select=druh,text,navrhy,odpoved,oslovit&stav=eq.odpovezeno&druh=in.(komentar,oznaceni,zprava)&order=vyrizeno.desc&limit=${VZORU}`) as Promise<Zaznam[]>;

async function napisNavrhy(klic: string, o: Zaznam, vzory: Zaznam[]): Promise<Navrhy> {
  let posledni: unknown = null;
  for (const m of await opus(klic)) {
    const usili = usiliPokusu(m.usili, o.navrh_pokusu);
    try {
      const v = zpracujNavrh(await claude(klic, 'messages', {
        model: m.id, max_tokens: 16_000, system: POKYNY, messages: [{ role: 'user', content: zadaniNavrhu(o, vzory) }],
        output_config: { ...(usili ? { effort: usili } : {}), format: TVAR },
      }, PSANI_MS));
      await zapisNapojeni({ claude_model: m.jmeno, claude_chyba: null });
      if (v) return v;
      throw new ChybaPsani('Claude návrhy nedopsal. Zkus to za chvíli, nebo odpověď napiš sám.', 'docasna');
    } catch (e) {
      posledni = e;
      if (!(e instanceof ChybaPsani) || e.druh !== 'model') break;   // nejnovější model klíč ještě nevidí → předchozí
    }
  }
  if (posledni instanceof ChybaPsani && (posledni.druh === 'klic' || posledni.druh === 'kredit')) await zapisNapojeni({ claude_chyba: posledni.message });
  throw posledni;
}
const klicClaude = async () => String(await rpc('ohlasy_tajne', { p_co: 'claude' }) || '');
/** Nové ohlasy bez návrhů: napsat, ať je z čeho vybírat, než si je majitel otevře. */
async function navrhniNove() {
  const klic = await klicClaude();
  if (!klic) return;
  const cekaji = await rpc('ohlasy_k_napsani') as Zaznam[];
  if (!cekaji.length) return;
  const vzory = await vzoryOdpovedi();
  const v = await Promise.allSettled(cekaji.map(async (o) => {
    try {
      const v = await napisNavrhy(klic, o, vzory);
      await rpc('ohlasy_uloz_navrh', { p_id: o.id, p_navrhy: v.navrhy, p_rada: v.rada });
    } catch (e) {
      // neplatný klíč nebo prázdný kredit není chyba návrhu: pokus se nepočítá a zkusí se to znovu za hodinu
      if (e instanceof ChybaPsani && (e.druh === 'klic' || e.druh === 'kredit')) {
        await rest(`ohlas?id=eq.${o.id}`, 'PATCH', { navrh_pokusu: o.navrh_pokusu - 1, navrh_od: new Date(Date.now() + 56 * 60_000).toISOString() }, 'return=minimal');
      }
      throw e;
    }
  }));
  const nevyslo = v.find((x) => x.status === 'rejected') as PromiseRejectedResult | undefined;
  if (nevyslo) throw nevyslo.reason;
}
/** Nové návrhy na přání. vstup = co má majitel v políčku: vybraný návrh, vlastní odpověď, nebo jen její kousek. */
async function noveNavrhy(id: string, vstup: unknown, prani: unknown) {
  const klic = await klicClaude();
  if (!klic) throw new ChybaOhlasu('Návrhy píše Claude. Vlož jeho klíč dole v Připojení.', 409);
  const [o] = await rpc('ohlasy_k_napsani', { p_id: id, p_prani: String(prani ?? '').slice(0, 300) || null }) as Zaznam[];
  if (!o) throw new ChybaOhlasu('Tenhle ohlas už nečeká na odpověď.', 409);
  try {
    const v = await napisNavrhy(klic, { ...o, rozepsano: String(vstup ?? '').slice(0, 1000) }, await vzoryOdpovedi());
    await rpc('ohlasy_uloz_navrh', { p_id: id, p_navrhy: v.navrhy, p_rada: v.rada });
    return { ok: true, ...v };
  } catch (e) {
    await rpc('ohlasy_uloz_navrh', { p_id: id, p_navrhy: o.navrhy, p_rada: o.rada }).catch(() => {});   // zpátky minulé návrhy
    if (e instanceof ChybaPsani) throw new ChybaOhlasu(e.message, 503);
    throw e;
  }
}
/** Klíč ke Claude: vyzkouší se jednou krátkou zprávou, ať je hned jasné, jestli je na čem psát. */
async function pripojClaude(vstup: unknown) {
  if (vstup === null) {
    await rpc('ohlasy_nastav_tajne', { p_co: 'claude', p_hodnota: null });
    await zapisNapojeni({ claude_model: null, claude_chyba: null });
    return { ok: true };
  }
  const klic = String(vstup ?? '').replace(/\s+/g, '');
  if (!/^sk-ant-(?!admin)[\w-]{30,300}$/.test(klic)) throw new ChybaOhlasu('Tohle nevypadá jako klíč ke Claude. Zkopíruj ho celý (začíná sk-ant-).', 400);
  opusPamet = null;
  let model: Model | null = null; let potiz: string | null = null;
  try {
    const modely = await opus(klic);
    for (const m of modely) {
      try {
        await claude(klic, 'messages', { model: m.id, max_tokens: 1000, messages: [{ role: 'user', content: 'Odpověz jedním slovem: ahoj' }],
          ...(m.usili ? { output_config: { effort: 'low' } } : {}) }, 60_000);
        model = m;
        break;
      } catch (e) {
        if (!(e instanceof ChybaPsani)) throw e;
        if (e.druh === 'model' && m !== modely.at(-1)) continue;   // nejnovější klíč ještě nevidí → předchozí
        if (e.druh !== 'kredit') throw e;
        potiz = e.message;   // klíč platí, jen není kredit: uložit, ať se po propojení kreditu nemusí vkládat znovu
        model = m;
        break;
      }
    }
  } catch (e) {
    throw e instanceof ChybaPsani ? new ChybaOhlasu(e.message, 400) : e;
  }
  await rpc('ohlasy_nastav_tajne', { p_co: 'claude', p_hodnota: klic });
  await zapisNapojeni({ claude_model: model!.jmeno, claude_chyba: potiz });
  if (!potiz) {
    await rest('ohlas?stav=eq.novy&navrhy=is.null&rada=is.null', 'PATCH', { navrh_pokusu: 0, navrh_od: null }, 'return=minimal');   // co čekalo bez klíče
    await naPozadi(navrhniNove());
  }
  return { ok: !potiz, model: model!.jmeno, ...(potiz ? { message: potiz } : {}) };
}

/** Kdo volá: majitel (přihlášení appky), naplánované stažení (klíč plánovače), nebo nikdo. */
async function kdo(req: Request): Promise<{ role: 'majitel' | 'planovac'; id: string } | { chyba: string; status: number }> {
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return { chyba: 'Přihlas se znovu.', status: 401 };
  if (!token.includes('.')) {
    return (await rpc('ohlasy_planovac_plati', { p_klic: token })) === true ? { role: 'planovac', id: '' } : { chyba: 'Neplatný klíč.', status: 401 };
  }
  const ja = await fetch(`${URL_}/auth/v1/user`, { headers: { apikey: SERVICE, Authorization: `Bearer ${token}` } })
    .then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!ja?.id) return { chyba: 'Přihlášení vypršelo, přihlas se znovu.', status: 401 };
  if (ja.id !== await rpc('ohlasy_majitel')) return { chyba: 'Na tohle nemáš oprávnění.', status: 403 };
  return { role: 'majitel', id: ja.id };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return chyba('Čekám POST.', 405);
  const telo = await req.json().catch(() => null);
  if (!telo || typeof telo !== 'object') return chyba('Čekám JSON.');
  try {
    const ja = await kdo(req);
    if ('chyba' in ja) return chyba(ja.chyba, ja.status);
    if (ja.role === 'planovac' && telo.akce !== 'stahni') return chyba('Plánovač smí jen stahovat.', 403);
    const id = String(telo.id ?? '');
    if (['odpovedet', 'pozvanka', 'navrh'].includes(telo.akce) && !/^[0-9a-f-]{36}$/i.test(id)) return chyba('Chybí, na co reagovat.');
    if (telo.akce === 'pripojit') return odpoved(await pripojit(telo.token, telo.stranka));
    if (telo.akce === 'stahni') {
      const [n] = await rest('ohlas_napojeni?select=posledni_pokus&id=eq.1');
      if (n?.posledni_pokus && Date.now() - Date.parse(n.posledni_pokus) < MEZI_STAZENIMI_MS) return odpoved({ ok: true, novych: 0, pred_chvili: true });
      await zapisNapojeni({ posledni_pokus: ted() });
      return odpoved(await stahniAZapisChybu({ rychle: ja.role === 'planovac' && telo.rychle === true }));
    }
    if (telo.akce === 'claude') return odpoved(await pripojClaude(telo.klic));
    if (telo.akce === 'odpovedet') return odpoved(await odpovedet(ja.id, id, telo.text, telo.presto === true, String(telo.videl ?? '')));
    if (telo.akce === 'pozvanka') return odpoved(await pozvanka(ja.id, id, telo.prijmout === true));
    if (telo.akce === 'navrh') return odpoved(await noveNavrhy(id, telo.text, telo.prani));
    if (telo.akce === 'odpojit') {
      await rpc('ohlasy_nastav_tajne', { p_co: 'meta', p_hodnota: null });
      strankaPamet = null;
      await zapisNapojeni({ pripojeno: null, chyba: null, varovani: null, chyb_v_rade: 0, token_do: null, brzda_do: null });
      return odpoved({ ok: true });
    }
    return chyba('Neznámá akce.');
  } catch (e) {
    if (e instanceof ChybaOhlasu) return chyba(e.message, e.status);
    console.error('ohlasy:', (e as Error).message);
    return chyba('Něco se pokazilo při práci s databází. Zkus to za chvíli.', 500);
  }
});
