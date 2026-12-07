// Supabase Edge Function „ai-chat“: 💬 Chat s AI přímo v appce (Michal 7. 12. 2026: „Potřebuju mít v servisní aplikaci
// chat s AI, abych mohl zadávat úkony atd.“ – „dej Gemini na maximální myšlení, co je zdarma, a naplň ji vědomostmi
// o aplikaci, ať ví, co kde je a jak se dělá“).
//
// Jen správce (přihlášení appky v hlavičce Authorization):
// POST { akce: 'chat', zpravy: [{ role: 'ja' | 'ai', text }] } → { text, akce: [{ nastroj, nazev, zapis, ok, chyba? }], model }
// POST { akce: 'klic', klic }   → ověří klíč u Gemini a uloží ho do Supabase Vault (db/037) → { ok, modely }
// POST { akce: 'odpojit' }      → smaže klíč
//
// AI: Gemini API zdarma (klíč z Google AI Studio). Funkce si sama vybere nejlepší model, který klíč zdarma smí
// (pomocnici.ts → seradModely), s nejvyšším myšlením; když narazí na limit, zkusí další model. Pokyny = pravidla
// + celý návod k appce (ai/navod.md z GitHub Pages). Nástroje jsou stejné jako konektor pro Grok a Clauda
// (nastroje.ts) a provádí je databáze jménem přihlášeného správce (public.ai_chat, db/037).
// verify_jwt vypnuté – přihlášení ověřuje funkce sama (jako fio).

import { deklaraceNastroju, jeZapis, mysleni, nazevNastroje, pokyny, rozhovor, seradModely, textOdpovedi, vysledekProGemini } from './pomocnici.ts';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const GEMINI = 'https://generativelanguage.googleapis.com/v1beta';
const NAVOD_URL = 'https://myckakralupy-coder.github.io/mycka-servis/ai/navod.md';
const MAX_KOL = 8;            // kolik kol „nástroje → Gemini“ na jednu zprávu
const CASOVY_LIMIT_MS = 110_000; // funkce smí běžet 150 s – rezerva na odpověď

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const odpoved = (telo: unknown, status = 200) =>
  new Response(JSON.stringify(telo), { status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } });
const chyba = (zprava: string, status = 400) => odpoved({ message: zprava }, status);

async function rest(cesta: string, metoda = 'GET', telo?: unknown) {
  const r = await fetch(`${URL_}/rest/v1/${cesta}`, {
    method: metoda,
    headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' },
    body: telo === undefined ? undefined : JSON.stringify(telo),
  });
  const obsah = await r.text();
  const d = obsah ? JSON.parse(obsah) : null;
  if (!r.ok) throw new Error(d?.message || `databáze odpověděla ${r.status}`);
  return d;
}
const rpc = (nazev: string, args: Record<string, unknown> = {}) => rest(`rpc/${nazev}`, 'POST', args);

/** Kdo volá: aktivní správce (přihlášení appky). */
async function kdo(req: Request): Promise<{ id: string; jmeno: string } | { chyba: string; status: number }> {
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!token || !token.includes('.')) return { chyba: 'Přihlas se znovu.', status: 401 };
  const ja = await fetch(`${URL_}/auth/v1/user`, { headers: { apikey: SERVICE, Authorization: `Bearer ${token}` } })
    .then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!ja?.id) return { chyba: 'Přihlášení vypršelo, přihlas se znovu.', status: 401 };
  const [osoba] = await rest(`osoba?select=id,jmeno,role,aktivni&id=eq.${ja.id}`);
  if (!osoba?.aktivni || osoba.role !== 'spravce') return { chyba: 'Chat s AI zatím má jen správce.', status: 403 };
  return { id: osoba.id, jmeno: osoba.jmeno || 'správce' };
}

// ---------- Gemini ----------
class ChybaGemini extends Error {
  constructor(zprava: string, public status = 502, public preskocit = false, public naDlouho = false) { super(zprava); }
}

async function gemini(klic: string, cesta: string, telo?: unknown) {
  const r = await fetch(`${GEMINI}/${cesta}`, {
    method: telo === undefined ? 'GET' : 'POST',
    headers: { 'x-goog-api-key': klic, 'Content-Type': 'application/json' },
    body: telo === undefined ? undefined : JSON.stringify(telo),
  });
  const obsah = await r.text();
  let d: Record<string, unknown> | null = null;
  try { d = obsah ? JSON.parse(obsah) : null; } catch { d = null; }
  if (r.ok) return d || {};
  const zprava = String((d?.error as Record<string, unknown>)?.message || obsah || r.status).slice(0, 400);
  if (/api key|API_KEY|unregistered callers/i.test(zprava) && [400, 401, 403].includes(r.status)) {
    throw new ChybaGemini('Klíč Gemini neplatí – vlož nový v Moje AI.', 400);
  }
  // 401/403 bez řeči o klíči = model pro tenhle klíč není (třeba jen placený) – zkusit další model
  if (r.status === 401 || r.status === 403) throw new ChybaGemini(`Gemini: ${zprava}`, 403, true, true);
  // 429: limit zdarma; „limit: 0“ = model zdarma vůbec nejde (jen placený) → přeskočit na dlouho
  if (r.status === 429) throw new ChybaGemini('Gemini zdarma má teď vyčerpaný limit – zkus to za chvíli.', 429, true, /limit: 0\b/.test(zprava));
  if (r.status === 404) throw new ChybaGemini(`Model Gemini není k dispozici: ${zprava}`, 404, true, true);
  if (r.status === 400 && /thinking/i.test(zprava)) throw new ChybaGemini(`Gemini: ${zprava}`, 400, false, false);
  if (r.status >= 500) throw new ChybaGemini('Gemini teď nejede – zkus to za chvíli.', 503, true, false);
  throw new ChybaGemini(`Gemini: ${zprava}`, 502);
}

// Které modely klíč smí (pamatuje se hodinu) a které teď nejdou (limit, jen placené).
let modelyPamet: { klic: string; modely: string[]; kdy: number } | null = null;
const nejdeDo = new Map<string, number>();
const bezMysleni = new Set<string>();

async function modely(klic: string, obnovit = false): Promise<string[]> {
  if (!obnovit && modelyPamet && modelyPamet.klic === klic && Date.now() - modelyPamet.kdy < 3600_000) return modelyPamet.modely;
  const d = await gemini(klic, 'models?pageSize=1000');
  const nazvy = ((d.models as Record<string, unknown>[]) || [])
    .filter((m) => ((m.supportedGenerationMethods as string[]) || []).includes('generateContent'))
    .map((m) => String(m.name || ''));
  const serazene = seradModely(nazvy);
  if (!serazene.length) throw new ChybaGemini('Klíč Gemini nemá žádný model na chat.', 502);
  modelyPamet = { klic, modely: serazene, kdy: Date.now() };
  return serazene;
}

let navodPamet: { text: string; kdy: number } | null = null;
async function navod(): Promise<string> {
  if (navodPamet && Date.now() - navodPamet.kdy < 10 * 60_000) return navodPamet.text;
  try {
    const r = await fetch(NAVOD_URL, { headers: { 'Cache-Control': 'no-cache' } });
    if (r.ok) {
      navodPamet = { text: await r.text(), kdy: Date.now() };
      return navodPamet.text;
    }
  } catch { /* bez návodu aspoň pravidla */ }
  return navodPamet?.text || '(Návod se teď nepodařilo načíst – drž se nástrojů a zeptej se, když si nevíš rady.)';
}

type Akce = { nastroj: string; nazev: string; zapis: boolean; ok: boolean; chyba?: string };

/** Jedna zpráva: Gemini ↔ nástroje, dokud Gemini neodpoví textem. */
async function chat(klic: string, ja: { id: string; jmeno: string }, zpravy: unknown) {
  const contents: Record<string, unknown>[] = rozhovor(zpravy);
  if (!contents.length) throw new ChybaGemini('Napiš, co potřebuješ.', 400);
  const zacatek = Date.now();
  const system = pokyny({ jmeno: ja.jmeno, navod: await navod() });
  const tools = [{ functionDeclarations: deklaraceNastroju() }];
  const akce: Akce[] = [];
  const seznam = await modely(klic);
  let posledniChyba: ChybaGemini | null = null;

  for (const model of seznam) {
    if ((nejdeDo.get(model) || 0) > Date.now()) continue;
    const historie = contents.map((c) => ({ ...c }));
    try {
      for (let kolo = 0; kolo < MAX_KOL; kolo++) {
        if (Date.now() - zacatek > CASOVY_LIMIT_MS) {
          return { text: 'Nestihl jsem to celé dodělat – co jsem udělal, je níž. Napiš „pokračuj“.', akce, model };
        }
        const telo = {
          systemInstruction: { parts: [{ text: system }] },
          contents: historie,
          tools,
          toolConfig: { functionCallingConfig: { mode: 'AUTO' } },
          generationConfig: bezMysleni.has(model) ? {} : { thinkingConfig: mysleni(model) },
        };
        let d: Record<string, unknown>;
        try {
          d = await gemini(klic, `models/${model}:generateContent`, telo);
        } catch (e) {
          if (e instanceof ChybaGemini && e.status === 400 && /thinking/i.test(e.message) && !bezMysleni.has(model)) {
            bezMysleni.add(model);   // model myšlení nastavit nedovolí – bez něj
            kolo--;
            continue;
          }
          throw e;
        }
        const kandidat = ((d.candidates as Record<string, unknown>[]) || [])[0];
        const obsah = (kandidat?.content || {}) as { role?: string; parts?: Record<string, unknown>[] };
        const casti = obsah.parts || [];
        const volani = casti.filter((c) => c.functionCall);
        if (!volani.length) {
          const text = textOdpovedi(casti);
          if (!text) {
            const duvod = String(kandidat?.finishReason || (d.promptFeedback as Record<string, unknown>)?.blockReason || '');
            return { text: duvod && duvod !== 'STOP' ? `AI neodpověděla (${duvod}). Zkus to napsat jinak.` : 'AI neodpověděla – zkus to znovu.', akce, model };
          }
          return { text, akce, model };
        }
        // Tah modelu zpátky celý (i s podpisy myšlenek), pak výsledky nástrojů.
        historie.push({ role: 'model', parts: casti });
        const odpovedi = [];
        for (const c of volani) {
          const fc = c.functionCall as { name?: string; args?: Record<string, unknown>; id?: string };
          const nazev = String(fc.name || '');
          let v: { ok?: boolean; vysledek?: unknown; chyba?: string } | null;
          try {
            v = await rpc('ai_chat', { p_osoba: ja.id, p_nastroj: nazev, p_vstup: fc.args && typeof fc.args === 'object' ? fc.args : {} });
          } catch (e) {
            v = { ok: false, chyba: e instanceof Error ? e.message : String(e) };
          }
          akce.push({ nastroj: nazev, nazev: nazevNastroje(nazev), zapis: jeZapis(nazev), ok: !!v?.ok, ...(v?.ok ? {} : { chyba: v?.chyba || 'chyba' }) });
          odpovedi.push({ functionResponse: { ...(fc.id ? { id: fc.id } : {}), name: nazev, response: vysledekProGemini(v) } });
        }
        historie.push({ role: 'user', parts: odpovedi });
      }
      return { text: 'Bylo toho na mě moc najednou – co jsem udělal, je níž. Napiš, co dál.', akce, model };
    } catch (e) {
      if (!(e instanceof ChybaGemini) || !e.preskocit) throw e;
      posledniChyba = e;
      nejdeDo.set(model, Date.now() + (e.naDlouho ? 6 * 3600_000 : 10 * 60_000));
      console.error(`ai-chat: model ${model} přeskočen: ${e.message}`);
      if (akce.length) {
        // něco už se zapsalo – jiný model by to mohl udělat znovu; radši skončit
        return { text: `${e.message} Co jsem stihl, je níž.`, akce, model };
      }
    }
  }
  throw posledniChyba || new ChybaGemini('Gemini zdarma má teď vyčerpaný limit – zkus to za chvíli.', 429);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return chyba('Čekám POST.', 405);
  const telo = await req.json().catch(() => null);
  if (!telo || typeof telo !== 'object') return chyba('Čekám JSON.');
  try {
    const ja = await kdo(req);
    if ('chyba' in ja) return chyba(ja.chyba, ja.status);

    if (telo.akce === 'klic') {
      const klic = String(telo.klic ?? '').trim();
      if (!/^[!-~]{20,200}$/.test(klic)) return chyba('Tohle nevypadá jako klíč Gemini – zkopíruj ho celý.');
      const seznam = await modely(klic, true);
      await rpc('ai_gemini_nastav', { p_klic: klic });
      nejdeDo.clear();
      bezMysleni.clear();
      return odpoved({ ok: true, modely: seznam });
    }
    if (telo.akce === 'odpojit') {
      await rpc('ai_gemini_nastav', { p_klic: null });
      modelyPamet = null;
      return odpoved({ ok: true });
    }
    if (telo.akce === 'chat') {
      const klic = await rpc('ai_gemini_klic');
      if (!klic) return chyba('Chat ještě není připojený – vlož klíč Gemini v Moje AI.', 409);
      return odpoved(await chat(String(klic), ja, telo.zpravy));
    }
    return chyba('Neznámá akce.');
  } catch (e) {
    if (e instanceof ChybaGemini) return chyba(e.message, e.status >= 400 && e.status < 600 ? e.status : 502);
    console.error('ai-chat:', e);
    return chyba(`Chat spadl: ${e instanceof Error ? e.message : e}`, 500);
  }
});
