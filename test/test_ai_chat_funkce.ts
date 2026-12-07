// Funkce ai-chat celá, bez sítě: Gemini, Supabase i návod jsou podvržené (fetch). Pouští test/test_ai_chat.mjs přes Deno.
// deno run --allow-env --allow-read test/test_ai_chat_funkce.ts
Deno.env.set('SUPABASE_URL', 'https://projekt.test');
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'servisni');

type Obsluha = (req: Request) => Promise<Response>;
let obsluha: Obsluha | null = null;
// deno-lint-ignore no-explicit-any
(Deno as any).serve = (h: Obsluha) => { obsluha = h; return {}; };

let ok = 0;
const chyby: string[] = [];
const over = (podminka: unknown, popis: string, detail = '') => {
  if (podminka) ok++; else chyby.push(`${popis}${detail ? ` – ${detail}` : ''}`);
};

// ---------- podvržená síť ----------
const volaniGemini: { model: string; telo: Record<string, unknown> }[] = [];
const volaniNastroju: Record<string, unknown>[] = [];
let ulozenyKlic: string | null = 'AIzaPLATNYKLICPLATNYKLIC123';
const volaniZprav: string[] = [];
let zpravaSmi: Record<string, unknown> = { ok: true, role: 'spravce', zbyva: null };
const LIDE: Record<string, Record<string, unknown>> = {
  'spravce-id': { id: 'spravce-id', jmeno: 'Michal', role: 'spravce', aktivni: true, platnost_do: null },
  'zam-id': { id: 'zam-id', jmeno: 'Ráďa', role: 'zamestnanec', aktivni: true, platnost_do: null },
  'brig-id': { id: 'brig-id', jmeno: 'Péťa', role: 'brigada', aktivni: true, platnost_do: '2099-01-01T00:00:00Z' },
  'stara-id': { id: 'stara-id', jmeno: 'Jirka', role: 'brigada', aktivni: true, platnost_do: '2020-01-01T00:00:00Z' },
  'nahled-id': { id: 'nahled-id', jmeno: 'Účetní', role: 'nahled', aktivni: true, platnost_do: null },
  'vypnuty-id': { id: 'vypnuty-id', jmeno: 'Karel', role: 'zamestnanec', aktivni: false, platnost_do: null },
};
let scenar: (model: string, telo: Record<string, unknown>, poradi: number) => Response = () => new Response('{}');
const odp = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'Content-Type': 'application/json' } });
const MODELY = ['models/gemini-3.8-pro', 'models/gemini-3.8-flash', 'models/gemini-3.8-flash-lite', 'models/gemini-2.5-flash',
  'models/gemini-3.8-flash-image', 'models/text-embedding-004', 'models/gemini-3.8-flash-tts'];

globalThis.fetch = (async (vstup: string | URL | Request, init?: RequestInit) => {
  const url = String(vstup instanceof Request ? vstup.url : vstup);
  const telo = init?.body ? JSON.parse(String(init.body)) : null;
  const hlavicky = new Headers(init?.headers);
  if (url.startsWith('https://projekt.test/auth/v1/user')) {
    const t = hlavicky.get('Authorization');
    const kdo = /^Bearer a\.(\w+)\.b$/.exec(t || '')?.[1];
    return kdo ? odp({ id: `${kdo}-id` }) : odp({ msg: 'bad jwt' }, 401);
  }
  if (url.startsWith('https://projekt.test/rest/v1/osoba')) {
    const id = /id=eq\.([\w-]+)/.exec(url)?.[1];
    return odp([LIDE[id as string]].filter(Boolean));
  }
  if (url === 'https://projekt.test/rest/v1/rpc/ai_chat_zprava') { volaniZprav.push(telo.p_osoba); return odp(zpravaSmi); }
  if (url === 'https://projekt.test/rest/v1/rpc/ai_gemini_klic') return odp(ulozenyKlic);
  if (url === 'https://projekt.test/rest/v1/rpc/ai_gemini_nastav') { ulozenyKlic = telo.p_klic; return odp(null); }
  if (url === 'https://projekt.test/rest/v1/rpc/ai_chat') {
    volaniNastroju.push(telo);
    if (telo.p_nastroj === 'zapsat_servis') return odp({ ok: true, vysledek: { id: 'u1', nazev: 'Výměna oleje', mista: ['box2'] } });
    return odp({ ok: true, vysledek: { v_praci: [], ukoly: 2 } });
  }
  if (url.includes('github.io') && url.endsWith('navod.md')) return new Response('# Návod pro AI\n\n## 5. Části appky\nServis → Zapsat úkon (#/servis/zapsat)');
  if (url.startsWith('https://generativelanguage.googleapis.com/v1beta/models?')) {
    return hlavicky.get('x-goog-api-key')?.startsWith('AIzaPLATNY')
      ? odp({ models: MODELY.map((name) => ({ name, supportedGenerationMethods: ['generateContent'] })) })
      : odp({ error: { code: 400, message: 'API key not valid. Please pass a valid API key.' } }, 400);
  }
  const m = /models\/([\w.-]+):generateContent$/.exec(url);
  if (m) {
    volaniGemini.push({ model: m[1], telo });
    return scenar(m[1], telo, volaniGemini.length);
  }
  throw new Error(`neočekávané volání ${url}`);
}) as typeof fetch;

await import('../supabase/functions/ai-chat/index.ts');
const posli = (telo: unknown, token = 'a.spravce.b') => obsluha!(new Request('https://projekt.test/functions/v1/ai-chat', {
  method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(telo),
}));

// ---------- kdo smí ----------
let r = await posli({ akce: 'chat', zpravy: [{ role: 'ja', text: 'Ahoj' }] }, 'spatny');
over(r.status === 401, 'bez přihlášení nic');
for (const [token, popis] of [['a.nahled.b', 'nahlížející'], ['a.stara.b', 'brigádník po konci přístupu'], ['a.vypnuty.b', 'neaktivní']]) {
  r = await posli({ akce: 'chat', zpravy: [{ role: 'ja', text: 'Ahoj' }] }, token);
  over(r.status === 403 && (await r.json()).message.includes('tým myčky'), `${popis} chat nemá`);
}
r = await posli({ akce: 'klic', klic: 'AIzaPLATNYZAMESTNANEC12345' }, 'a.zam.b');
over(r.status === 403 && ulozenyKlic === 'AIzaPLATNYKLICPLATNYKLIC123', 'klíč mění jen správce');
r = await posli({ akce: 'odpojit' }, 'a.brig.b');
over(r.status === 403 && ulozenyKlic !== null, 'odpojit smí jen správce');

// ---------- Pro zdarma nejde (limit 0) → Flash; nástroj → odpověď ----------
scenar = (model, telo, n) => {
  if (model === 'gemini-3.8-pro') {
    return odp({ error: { code: 429, message: 'Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 0, model: gemini-3.8-pro' } }, 429);
  }
  const contents = telo.contents as { role: string; parts: Record<string, unknown>[] }[];
  const posledni = contents[contents.length - 1];
  if (posledni.parts.some((p) => p.functionResponse)) {
    return odp({ candidates: [{ content: { role: 'model', parts: [{ text: 'Myslím…', thought: true }, { text: 'Zapsáno: **výměna oleje** na boxu 2, dnes.' }] }, finishReason: 'STOP' }] });
  }
  return odp({ candidates: [{ content: { role: 'model', parts: [{ functionCall: { id: 'c1', name: 'zapsat_servis', args: { nazev: 'Výměna oleje', mista: ['box2'] } }, thoughtSignature: 'podpis' }] } }] });
};
r = await posli({ akce: 'chat', zpravy: [{ role: 'ai', text: 'Ahoj, co potřebuješ?' }, { role: 'ja', text: 'Zapiš výměnu oleje na boxu 2' }] });
let d = await r.json();
over(r.status === 200 && d.text === 'Zapsáno: **výměna oleje** na boxu 2, dnes.', 'odpověď bez myšlenek', JSON.stringify(d));
over(d.model === 'gemini-3.8-flash', 'Pro zdarma nejde → nejlepší Flash', d.model);
over(d.akce?.length === 1 && d.akce[0].nastroj === 'zapsat_servis' && d.akce[0].zapis === true && d.akce[0].ok && d.akce[0].nazev === 'Zapsat servisní úkon',
  'akce v odpovědi (zápis)', JSON.stringify(d.akce));
over(volaniNastroju.length === 1 && volaniNastroju[0].p_osoba === 'spravce-id' && (volaniNastroju[0].p_vstup as Record<string, unknown>).nazev === 'Výměna oleje',
  'nástroj jménem přihlášeného správce', JSON.stringify(volaniNastroju));
const prvni = volaniGemini.find((v) => v.model === 'gemini-3.8-flash')!.telo;
over(JSON.stringify(prvni.generationConfig) === JSON.stringify({ thinkingConfig: { thinkingLevel: 'HIGH' } }), 'nejvyšší myšlení', JSON.stringify(prvni.generationConfig));
const sys = JSON.stringify(prvni.systemInstruction);
over(sys.includes('Michal') && sys.includes('#/servis/zapsat') && sys.includes('pražský čas'), 'pokyny: kdo, návod, čas');
const contents1 = prvni.contents as { role: string }[];
over(contents1.length === 1 && contents1[0].role === 'user', 'rozhovor začíná člověkem (úvodní zpráva AI pryč)', JSON.stringify(contents1));
const decl = ((prvni.tools as Record<string, unknown>[])[0].functionDeclarations as Record<string, unknown>[]);
over(decl.length === 25 && !decl.some((x) => x.name === 'navod') && !JSON.stringify(decl).includes('additionalProperties'), 'nástroje pro Gemini', String(decl.length));
const druhe = volaniGemini.filter((v) => v.model === 'gemini-3.8-flash')[1]?.telo.contents as { role: string; parts: Record<string, unknown>[] }[];
over(druhe?.[1]?.parts?.[0]?.thoughtSignature === 'podpis' && (druhe?.[2]?.parts?.[0]?.functionResponse as Record<string, unknown>)?.id === 'c1',
  'tah modelu zpátky i s podpisem, odpověď nástroje s id', JSON.stringify(druhe).slice(0, 400));

// Pro je teď přeskočený (6 h) – další zpráva jde rovnou na Flash
const predtim = volaniGemini.length;
scenar = () => odp({ candidates: [{ content: { role: 'model', parts: [{ text: 'Dnes jsou 2 úkoly.' }] } }] });
r = await posli({ akce: 'chat', zpravy: [{ role: 'ja', text: 'Co je dnes?' }] });
d = await r.json();
over(d.text === 'Dnes jsou 2 úkoly.' && volaniGemini.slice(predtim).every((v) => v.model === 'gemini-3.8-flash'), 'přeskočený model se hned nezkouší', JSON.stringify(volaniGemini.slice(predtim).map((v) => v.model)));

// Model nedovolí nastavit myšlení → bez něj
scenar = (model, telo) => telo.generationConfig && (telo.generationConfig as Record<string, unknown>).thinkingConfig
  ? odp({ error: { code: 400, message: 'Thinking level is not supported for this model.' } }, 400)
  : odp({ candidates: [{ content: { role: 'model', parts: [{ text: 'OK bez myšlení.' }] } }] });
r = await posli({ akce: 'chat', zpravy: [{ role: 'ja', text: 'Test' }] });
d = await r.json();
over(d.text === 'OK bez myšlení.', 'bez myšlení, když ho model neumí', JSON.stringify(d));

// ---------- zaměstnanec a brigádník: svoje nástroje, rady, počítadlo zpráv ----------
scenar = () => odp({ candidates: [{ content: { role: 'model', parts: [{ text: 'Nejdřív posyp, pak rutina.' }] } }] });
zpravaSmi = { ok: true, role: 'zamestnanec', zbyva: 12 };
let pred = volaniGemini.length;
r = await posli({ akce: 'chat', zpravy: [{ role: 'ja', text: 'Co mám dnes udělat?' }] }, 'a.zam.b');
d = await r.json();
const zam = volaniGemini[pred]?.telo;
const zamNastroje = ((zam?.tools as Record<string, unknown>[])?.[0]?.functionDeclarations as { name: string }[] || []).map((x) => x.name);
over(r.status === 200 && d.text === 'Nejdřív posyp, pak rutina.' && d.zbyva === 12 && volaniZprav.at(-1) === 'zam-id', 'zaměstnanec chatuje, vrátí kolik zbývá', JSON.stringify(d));
over(zamNastroje.length === 20 && zamNastroje.includes('zapsat_servis') && !zamNastroje.some((n) => ['trzby', 'panel', 'dochazka_doplnit', 'velin'].includes(n)),
  'zaměstnanec jen svoje nástroje', zamNastroje.join(','));
const zamSys = JSON.stringify(zam?.systemInstruction);
over(zamSys.includes('Ráďa – zaměstnanec myčky') && zamSys.includes('raď, co má teď dělat') && zamSys.includes('za Michalem'), 'pokyny pro zaměstnance: radit, co dělat');
zpravaSmi = { ok: true, role: 'brigada', zbyva: 3 };
pred = volaniGemini.length;
r = await posli({ akce: 'chat', zpravy: [{ role: 'ja', text: 'Co mám dnes udělat?' }] }, 'a.brig.b');
d = await r.json();
const brig = volaniGemini[pred]?.telo;
const brigNastroje = ((brig?.tools as Record<string, unknown>[])?.[0]?.functionDeclarations as { name: string }[] || []).map((x) => x.name);
over(r.status === 200 && d.zbyva === 3 && brigNastroje.length === 12 && brigNastroje.includes('rutina_odskrtnout') && !brigNastroje.includes('zapsat_servis'),
  'brigádník: 12 nástrojů, servis nezapisuje', brigNastroje.join(','));
over(JSON.stringify(brig?.systemInstruction).includes('brigádník na myčce') && JSON.stringify(brig?.systemInstruction).includes('odkazy dávej jen tam'), 'pokyny pro brigádníka');
zpravaSmi = { ok: false, chyba: 'Na dnešek máš 30 zpráv pro AI vyčerpaných – zítra zase.' };
pred = volaniGemini.length;
r = await posli({ akce: 'chat', zpravy: [{ role: 'ja', text: 'Ještě jedna' }] }, 'a.brig.b');
d = await r.json();
over(r.status === 429 && d.message.includes('30 zpráv') && volaniGemini.length === pred, 'po 30 zprávách za den už se Gemini neptá', JSON.stringify(d));
zpravaSmi = { ok: true, role: 'spravce', zbyva: null };

// ---------- limity zdarma ----------
// minutový limit uprostřed: Google řekne „za 1 s“ → počkat a stejný model znovu
let poprve = true;
scenar = (model) => {
  if (poprve) {
    poprve = false;
    return odp({ error: { code: 429, message: 'Quota exceeded for metric: generate_content_free_tier_requests, limit: 5', details: [
      { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'GenerateRequestsPerMinutePerProjectPerModel-FreeTier' }] },
      { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '1s' }] } }, 429);
  }
  return odp({ candidates: [{ content: { role: 'model', parts: [{ text: `Hotovo (${model}).` }] } }] });
};
pred = volaniGemini.length;
const t0 = Date.now();
r = await posli({ akce: 'chat', zpravy: [{ role: 'ja', text: 'Test minuty' }] });
d = await r.json();
const modelyMinuty = volaniGemini.slice(pred).map((v) => v.model);
over(r.status === 200 && modelyMinuty.length === 2 && modelyMinuty[0] === modelyMinuty[1] && Date.now() - t0 >= 1000,
  'minutový limit: počká a zkusí stejný model', JSON.stringify(modelyMinuty));
// denní limit nejlepšího Flash → hned další model a ten Flash se dnes už nezkouší
scenar = (model) => model === 'gemini-3.8-flash'
  ? odp({ error: { code: 429, message: 'Quota exceeded', details: [{ '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] },
    { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '40s' }] } }, 429)
  : odp({ candidates: [{ content: { role: 'model', parts: [{ text: `Odpověď z ${model}.` }] } }] });
pred = volaniGemini.length;
r = await posli({ akce: 'chat', zpravy: [{ role: 'ja', text: 'Test dne' }] });
d = await r.json();
over(r.status === 200 && d.model === 'gemini-3.8-flash-lite' && volaniGemini.slice(pred).filter((v) => v.model === 'gemini-3.8-flash').length === 1,
  'denní limit: nečeká, jde na další model', JSON.stringify(volaniGemini.slice(pred).map((v) => v.model)));
pred = volaniGemini.length;
r = await posli({ akce: 'chat', zpravy: [{ role: 'ja', text: 'Znovu' }] });
over(volaniGemini.slice(pred).every((v) => v.model !== 'gemini-3.8-flash'), 'model s vyčerpaným dnem se do půlnoci nezkouší');

// ---------- všechno vyčerpané ----------
// Limit všude → srozumitelná chyba 429
scenar = () => odp({ error: { code: 429, message: 'Resource has been exhausted (e.g. check quota). limit: 10' } }, 429);
r = await posli({ akce: 'chat', zpravy: [{ role: 'ja', text: 'Test' }] });
d = await r.json();
over(r.status === 429 && d.message.includes('zkus to za chvíli'), 'limit všude → chyba pro člověka', JSON.stringify(d));

// ---------- klíč ----------
r = await posli({ akce: 'klic', klic: 'AIzaSPATNYSPATNYSPATNY1234' });
d = await r.json();
over(r.status === 400 && d.message.includes('neplatí') && ulozenyKlic === 'AIzaPLATNYKLICPLATNYKLIC123', 'neplatný klíč se neuloží', JSON.stringify(d));
r = await posli({ akce: 'klic', klic: 'AIzaPLATNYNOVYKLIC9999999' });
d = await r.json();
over(d.ok && ulozenyKlic === 'AIzaPLATNYNOVYKLIC9999999' && d.modely[0] === 'gemini-3.8-pro' && !d.modely.some((x: string) => /image|tts|embedding/.test(x)), 'platný klíč se uloží, modely bez obrázků a řeči', JSON.stringify(d));
r = await posli({ akce: 'odpojit' });
over((await r.json()).ok && ulozenyKlic === null, 'odpojit');
r = await posli({ akce: 'chat', zpravy: [{ role: 'ja', text: 'Ahoj' }] });
over(r.status === 409 && (await r.json()).message.includes('Moje AI'), 'bez klíče řekne, kam ho vložit');
r = await posli({ akce: 'chat', zpravy: [] }, 'a.spravce.b');
over(r.status === 409 || r.status === 400, 'prázdný rozhovor nic');

console.log(JSON.stringify({ ok, chyby }));
