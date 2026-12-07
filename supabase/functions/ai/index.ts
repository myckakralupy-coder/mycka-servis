// Supabase Edge Function „ai“: konektor (MCP server) pro AI – Grok a Claude (Michal 6. 12. 2026: „Potřebuju, aby appku
// mohla ovládat AI, která do appky bude přistupovat zvenku … bez placené API“).
//
// Adresa pro AI: https://<projekt>.supabase.co/functions/v1/ai/<klíč>  (klíč vytvoří správce v appce: Správa → 🤖 AI).
//   Grok:   grok.com/connectors → New Connector → Custom → vložit adresu.
//   Claude: Nastavení → Konektory → Přidat vlastní konektor → vložit adresu (bez OAuth).
// Klíč jde poslat i v hlavičce „Authorization: Bearer mai_…“. V databázi je jen jeho otisk (sha256).
//
// Protokol: MCP přes HTTP (Streamable HTTP, JSON odpovědi bez SSE): initialize, ping, tools/list, tools/call;
// GET = 405 (server nic sám neposílá). Nástroje provede databáze – funkce public.ai(klíč, nástroj, vstup)
// (db/034): ověří klíč, jedná jménem správce, který přístup vytvořil, zápisy označí „🤖 AI (název přístupu)“
// a každé volání zapíše do ai_zaznam. Úplný návod pro AI je v appce: /ai/navod.md (nástroj „navod“ ho vrátí).
// verify_jwt vypnuté – klíč ověřuje databáze.

const URL_ = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const NAVOD_URL = 'https://myckakralupy-coder.github.io/mycka-servis/ai/navod.md';
const KLIC = /^mai_[0-9a-f]{64}$/;
const VERZE_PROTOKOLU = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const MAX_TEXT = 120_000;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, accept, mcp-session-id, mcp-protocol-version, last-event-id',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS, DELETE',
  'Access-Control-Expose-Headers': 'mcp-session-id',
};
const json = (telo: unknown, status = 200) =>
  new Response(JSON.stringify(telo), { status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } });

const INSTRUKCE = `Konektor servisní aplikace samoobslužné myčky aut Myčka Kralupy (Kralupy nad Vltavou) (5 mycích boxů, 4 vysavače).
Jednáš jménem správce, který ti přístup vytvořil; co zapíšeš, ponese značku 🤖 AI a název přístupu.
Pravidla:
- Časy jsou v pražském čase (Europe/Prague). Data posílej jako 2026-12-06, časy jako 08:00 nebo 2026-12-06T08:00.
- Místa: box1–box5 (mycí boxy), vys1–vys4 (vysavače), mycka (celá myčka / technika).
- Než něco zapíšeš (závada, úkol, servis, motohodiny, docházka, rutina, posyp, zápisník, nákup, robot), řekni uživateli, co přesně zapíšeš, a počkej na souhlas – pokud ti to výslovně nezadal přesně takhle.
- Nic si nevymýšlej: čísla, jména a stavy ber jen z nástrojů. Když nástroj vrátí chybu, řekni ji a nezkoušej to obejít.
- Mazat, vyplácet, měnit lidi, nastavení, odstávky na webu a tržby nesmíš – na to nástroj není; pošli uživatele do appky.
- MOTOVLOD na panelu myčky není chyba (myčka nemá kotel) – nehlas ji.
- Začni nástrojem prehled (co je teď v myčce). Úplný návod (pojmy, kde co je, postupy) vrátí nástroj navod.`;

type Nastroj = { name: string; title: string; description: string; inputSchema: Record<string, unknown>; annotations: Record<string, unknown> };
const cteni = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const zapis = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
const objekt = (vlastnosti: Record<string, unknown> = {}, povinne: string[] = []) =>
  ({ type: 'object', properties: vlastnosti, ...(povinne.length ? { required: povinne } : {}), additionalProperties: false });
const text = (popis: string) => ({ type: 'string', description: popis });
const den = (popis: string) => ({ type: 'string', description: `${popis} (YYYY-MM-DD, nebo „dnes“, „vcera“)` });
const MISTA = { type: 'array', items: { type: 'string' }, description: 'Místa: box1–box5, vys1–vys4, mycka' };

const NASTROJE: Nastroj[] = [
  { name: 'navod', title: 'Návod pro AI', description: 'Úplný návod k myčce a appce: pojmy, kde co je, postupy a pravidla. Přečti si ho, když si nevíš rady.', inputSchema: objekt(), annotations: cteni },
  { name: 'prehled', title: 'Přehled teď', description: 'Co je teď v myčce: kdo je v práci, dnešní docházka, posyp (výzvy po příchodu / před odchodem), otevřené závady a úkoly, odstávky, chyby panelu, dnešní rutina, poslední motohodiny, dnešní připomínky ze zápisníku, nepřečtený hlídač.', inputSchema: objekt(), annotations: cteni },
  { name: 'dochazka', title: 'Docházka', description: 'Úseky docházky (příchod–odchod) a součet hodin po lidech za období. Výchozí: od začátku měsíce do dneška, všichni.', inputSchema: objekt({ od: den('Od'), do: den('Do'), osoba: text('Jméno člověka (bez něj všichni)') }), annotations: cteni },
  { name: 'ukoly', title: 'Závady a úkoly', description: 'Seznam závad (něco nefunguje) a úkolů (co je potřeba udělat) s id, místy, stavem a popisem.', inputSchema: objekt({ stav: { type: 'string', enum: ['otevrene', 'hotove', 'vse'], description: 'Výchozí otevrene' }, druh: { type: 'string', enum: ['zavada', 'ukol'] }, limit: { type: 'integer', minimum: 1, maximum: 200 } }), annotations: cteni },
  { name: 'servis', title: 'Servis', description: 'Plány servisu (intervaly v motohodinách nebo dnech), poslední provedení na každém místě, poslední motohodiny a úkony za posledních N dní. Z toho poznáš, co je na řadě.', inputSchema: objekt({ dni: { type: 'integer', minimum: 1, maximum: 400, description: 'Úkony za posledních N dní, výchozí 30' } }), annotations: cteni },
  { name: 'motohodiny', title: 'Motohodiny', description: 'Odečty motohodin (OPH) čerpadel boxů 1–5 od data (výchozí posledních 60 dní).', inputSchema: objekt({ od: den('Od') }), annotations: cteni },
  { name: 'rutina', title: 'Denní rutina', description: 'Položky denní kontroly (id, sekce, jestli pro každý box) a co je ke dni odškrtnuté.', inputSchema: objekt({ den: den('Den, výchozí dnes') }), annotations: cteni },
  { name: 'zapisnik', title: 'Zápisník', description: 'Zápisník a připomínky (sdílené a správcovy vlastní), výchozí jen nehotové.', inputSchema: objekt({ vcetne_hotovych: { type: 'boolean' } }), annotations: cteni },
  { name: 'nakupy', title: 'Nákupní seznam', description: 'Co koupit, co je objednané a co dorazilo za posledních 30 dní.', inputSchema: objekt(), annotations: cteni },
  { name: 'sklad', title: 'Sklad dílů', description: 'Náhradní díly: kolik je skladem, minimální zásoba, kritičnost.', inputSchema: objekt(), annotations: cteni },
  { name: 'kontakty', title: 'Kontakty', description: 'Důležité kontakty (servis, dodavatelé, havárie) s telefonem a čím se zabývají.', inputSchema: objekt({ hledat: text('Hledat v názvu, kategorii, čím se zabývá') }), annotations: cteni },
  { name: 'navody', title: 'Návody v appce', description: 'Návody „Jak na to“ z appky: bez id seznam, s id celý návod.', inputSchema: objekt({ id: text('Id návodu ze seznamu') }), annotations: cteni },
  { name: 'trzby', title: 'Tržby a náklady', description: 'Měsíční tržby (vstup z uzávěrky) a náklady po druzích za rok.', inputSchema: objekt({ rok: { type: 'integer', minimum: 2020, maximum: 2100 } }), annotations: cteni },
  { name: 'panel', title: 'Panel myčky a robot', description: 'Stav robota, který čte panel myčky přes vzdálený přístup: poslední snímek, kontrola chyb, běhy a chyby, které teď na panelu svítí.', inputSchema: objekt(), annotations: cteni },
  { name: 'lide', title: 'Lidé', description: 'Kdo v myčce pracuje (jméno a role).', inputSchema: objekt(), annotations: cteni },
  { name: 'zalozit_ukol', title: 'Založit závadu nebo úkol', description: 'Nová závada (něco nefunguje) nebo úkol (co je potřeba udělat). Uvidí ji celý tým v appce.', inputSchema: objekt({ nazev: text('Krátce co a kde, třeba „Box 3 – červená pistole kape“'), popis: text('Podrobnosti'), druh: { type: 'string', enum: ['zavada', 'ukol'], description: 'Výchozí zavada' }, mista: MISTA, urgentni: { type: 'boolean', description: 'Stojí kvůli tomu provoz?' } }, ['nazev']), annotations: zapis },
  { name: 'zmenit_ukol', title: 'Změnit závadu nebo úkol', description: 'Změní stav (otevreno, ceka_na_dily, hotovo) nebo připíše poznámku. Id vrátí ukoly.', inputSchema: objekt({ id: text('Id závady/úkolu'), stav: { type: 'string', enum: ['otevreno', 'ceka_na_dily', 'hotovo'] }, poznamka: text('Co se udělalo / proč') }, ['id']), annotations: zapis },
  { name: 'zapsat_servis', title: 'Zapsat servisní úkon', description: 'Zapíše provedený úkon: z plánu servisu (plan_id ze servis) nebo mimo plán (nazev). Motohodiny se dopočítají samy, když je nepošleš.', inputSchema: objekt({ plan_id: text('Id plánu ze servis'), nazev: text('Úkon mimo plán'), mista: MISTA, datum: den('Kdy, výchozí dnes'), mth: { type: 'number' }, naklady: { type: 'number', description: 'Kč' }, poznamka: text('Poznámka'), kdo: text('Kdo úkon udělal (jméno), výchozí správce') }), annotations: zapis },
  { name: 'zapsat_motohodiny', title: 'Zapsat motohodiny', description: 'Odečet motohodin (OPH) jednoho boxu. Databáze odmítne menší číslo než minule nebo víc než 24 mth za den.', inputSchema: objekt({ box: text('box1–box5'), mth: { type: 'number' }, datum: den('Výchozí dnes') }, ['box', 'mth']), annotations: zapis },
  { name: 'zapisnik_pridat', title: 'Přidat do zápisníku', description: 'Zápis nebo úkol do zápisníku, s připomínkou (do telefonu) v daný čas, nebo při příchodu do práce (vyskočí v appce po ťuknutí PŘÍCHOD). Výchozí vidí všichni. První řádek textu je nadpis.', inputSchema: objekt({ text: text('Text (první řádek je nadpis)'), pripomenout: text('Kdy připomenout (2026-12-06T08:00, pražský čas)'), pri_prichodu: { type: 'boolean', description: 'Připomenout při příchodu do práce – každému, kdo to vidí, jednou (místo času, ne obojí)' }, jen_pro_me: { type: 'boolean', description: 'Uvidí jen správce' }, ukol: { type: 'boolean', description: 'Odškrtávací úkol (výchozí ano)' } }, ['text']), annotations: zapis },
  { name: 'pridat_nakup', title: 'Přidat na nákupní seznam', description: 'Položka na nákupní seznam.', inputSchema: objekt({ co: text('Co koupit'), kolik: text('Kolik, třeba „2 ks“'), kategorie: { type: 'string', enum: ['dil', 'chemie', 'drogerie', 'ostatni'] }, urgentni: { type: 'boolean' }, poznamka: text('Poznámka') }, ['co']), annotations: zapis },
  { name: 'dochazka_pridat', title: 'Doplnit docházku', description: 'Doplní úsek docházky (příchod–odchod) člověku. Vždy s důvodem – zapíše se do záznamu změn.', inputSchema: objekt({ osoba: text('Jméno'), den: den('Den'), od: text('Příchod 08:00 (s dnem) nebo ISO'), do: text('Odchod 16:30 nebo ISO'), duvod: text('Proč se doplňuje') }, ['osoba', 'od', 'do', 'duvod']), annotations: zapis },
  { name: 'dochazka_upravit', title: 'Opravit docházku', description: 'Opraví příchod nebo odchod úseku (id z dochazka). Vyplacené úseky ne. Vždy s důvodem.', inputSchema: objekt({ id: text('Id úseku'), od: text('Nový příchod'), do: text('Nový odchod'), duvod: text('Proč') }, ['id', 'duvod']), annotations: zapis },
  { name: 'rutina_odskrtnout', title: 'Odškrtnout rutinu', description: 'Odškrtne položky denní rutiny (za posledních 7 dní). Položky vrátí rutina; u položek „pro každý box“ pošli i misto.', inputSchema: objekt({ den: den('Výchozí dnes'), zapisy: { type: 'array', items: { type: 'object', properties: { polozka: { type: 'string' }, misto: { type: 'string' }, hodnota: { type: 'string', description: 'Naměřená hodnota u položek s jednotkou (třeba tlak)' }, problem: { type: 'string', description: 'Když něco nebylo v pořádku' } }, required: ['polozka'] } } }, ['zapisy']), annotations: zapis },
  { name: 'posyp_zapsat', title: 'Zapsat posyp', description: 'Posypáno, není třeba sypat, nebo odhrnutý sníh. Posyp a „není třeba“ vyřídí dnešní výzvu k posypu.', inputSchema: objekt({ druh: { type: 'string', enum: ['posyp', 'nesypat', 'odhrnuti'], description: 'Výchozí posyp' } }), annotations: zapis },
  { name: 'robot', title: 'Pustit robota panelu', description: 'Robot se přihlásí k panelu myčky: snimek = vyfotí přehled, kontrola = zkontroluje červené chyby. Trvá pár minut, výsledek vrátí panel.', inputSchema: objekt({ prikaz: { type: 'string', enum: ['snimek', 'kontrola'] } }), annotations: { ...zapis, openWorldHint: true } },
];

// Ověření klíče (ať se databáze neptá u každé zprávy): pamatuje se minutu.
const overene = new Map<string, number>();
async function rpc(klic: string, nastroj: string, vstup: unknown) {
  const r = await fetch(`${URL_}/rest/v1/rpc/ai`, {
    method: 'POST',
    headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_klic: klic, p_nastroj: nastroj, p_vstup: vstup && typeof vstup === 'object' ? vstup : {} }),
  });
  const telo = await r.json().catch(() => null);
  if (!r.ok) return { ok: false, chyba: telo?.message || `Databáze odpověděla ${r.status}.` };
  return telo as { ok: boolean; vysledek?: unknown; chyba?: string; pristup?: boolean };
}
async function overKlic(klic: string) {
  const do_ = overene.get(klic);
  if (do_ && do_ > Date.now()) return true;
  const v = await rpc(klic, '_over', {});
  if (v?.ok) overene.set(klic, Date.now() + 60_000);
  return Boolean(v?.ok);
}

let navodPamet: { text: string; kdy: number } | null = null;
async function navod() {
  if (navodPamet && Date.now() - navodPamet.kdy < 10 * 60_000) return navodPamet.text;
  try {
    const r = await fetch(NAVOD_URL, { headers: { 'Cache-Control': 'no-cache' } });
    if (r.ok) {
      navodPamet = { text: await r.text(), kdy: Date.now() };
      return navodPamet.text;
    }
  } catch { /* bez návodu odpoví aspoň instrukcemi */ }
  return navodPamet?.text || `${INSTRUKCE}\n\n(Úplný návod je na ${NAVOD_URL}, teď se ho nepodařilo načíst.)`;
}

const vysledekText = (t: string, chyba = false) => ({ content: [{ type: 'text', text: t.length > MAX_TEXT ? `${t.slice(0, MAX_TEXT)}\n… (zkráceno)` : t }], isError: chyba });

async function zprava(klic: string, m: Record<string, unknown>) {
  const id = m.id;
  const metoda = String(m.method || '');
  const params = (m.params && typeof m.params === 'object' ? m.params : {}) as Record<string, unknown>;
  const ok = (result: unknown) => ({ jsonrpc: '2.0', id, result });
  const err = (code: number, message: string) => ({ jsonrpc: '2.0', id, error: { code, message } });
  if (id === undefined || id === null) return null;   // oznámení (notifications/…): bez odpovědi
  if (metoda === 'ping') return ok({});
  if (!(await overKlic(klic))) return err(-32001, 'Neplatný nebo zrušený přístup. Nový odkaz vytvoří správce v appce: Správa → 🤖 AI.');
  if (metoda === 'initialize') {
    const chce = String(params.protocolVersion || '');
    return ok({
      protocolVersion: VERZE_PROTOKOLU.includes(chce) ? chce : VERZE_PROTOKOLU[1],
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: 'mycka-kralupy', title: 'Myčka Kralupy – servisní appka', version: '1.0.0' },
      instructions: INSTRUKCE,
    });
  }
  if (metoda === 'tools/list') return ok({ tools: NASTROJE });
  if (metoda === 'resources/list') return ok({ resources: [] });
  if (metoda === 'resources/templates/list') return ok({ resourceTemplates: [] });
  if (metoda === 'prompts/list') return ok({ prompts: [] });
  if (metoda === 'tools/call') {
    const nazev = String(params.name || '');
    if (!NASTROJE.some((n) => n.name === nazev)) return ok(vysledekText(`Neznámý nástroj „${nazev}“.`, true));
    if (nazev === 'navod') return ok(vysledekText(await navod()));
    const v = await rpc(klic, nazev, params.arguments ?? {});
    if (v?.pristup === false) overene.delete(klic);
    if (!v?.ok) return ok(vysledekText(`Chyba: ${v?.chyba || 'neznámá chyba'}`, true));
    return ok(vysledekText(JSON.stringify(v.vysledek ?? null, null, 1)));
  }
  return err(-32601, `Metodu ${metoda} konektor nezná.`);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const cesta = new URL(req.url).pathname.split('/').filter(Boolean);
  const zCesty = cesta.find((x) => KLIC.test(x)) || '';
  const zHlavicky = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
  const klic = KLIC.test(zCesty) ? zCesty : KLIC.test(zHlavicky) ? zHlavicky : '';
  if (req.method === 'GET' || req.method === 'DELETE') {
    // Server nic sám neposílá (žádný SSE proud) a nedrží relace.
    return new Response(req.method === 'DELETE' ? null : 'Konektor Myčka Kralupy (MCP): posílej zprávy metodou POST.', {
      status: req.method === 'DELETE' ? 204 : 405, headers: { ...CORS, Allow: 'POST, OPTIONS', 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
  if (req.method !== 'POST') return json({ error: 'Jen POST.' }, 405);
  if (!klic) return json({ jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Chybí klíč – adresu konektoru vytvoří správce v appce: Správa → 🤖 AI.' } }, 401);
  const telo = await req.json().catch(() => undefined);
  if (telo === undefined) return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Čekám JSON.' } }, 400);
  const zpravy = Array.isArray(telo) ? telo : [telo];
  if (!zpravy.length || zpravy.length > 20) return json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Prázdná nebo moc velká dávka.' } }, 400);
  const odpovedi = [];
  for (const m of zpravy) {
    if (!m || typeof m !== 'object') { odpovedi.push({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Neplatná zpráva.' } }); continue; }
    try {
      const o = await zprava(klic, m as Record<string, unknown>);
      if (o) odpovedi.push(o);
    } catch (e) {
      odpovedi.push({ jsonrpc: '2.0', id: (m as Record<string, unknown>).id ?? null, error: { code: -32603, message: `Konektor spadl: ${e instanceof Error ? e.message : e}` } });
    }
  }
  if (!odpovedi.length) return new Response(null, { status: 202, headers: CORS });
  return json(Array.isArray(telo) ? odpovedi : odpovedi[0]);
});
