// Celá funkce ohlasy proti opravdové databázi (PGlite s migracemi) a napodobené Metě a Claude: připojení, stahování,
// oznámení, návrhy, odeslání odpovědi, výpadky. Bez sítě a bez Dena: funkce je jen TypeScript bez překladu, Deno se napodobí.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';

const koren = join(dirname(fileURLToPath(import.meta.url)), '..');
let ok = 0;
const chyby = [];
const over = (podminka, popis, detail = '') => { if (podminka) ok += 1; else chyby.push(`✗ ${popis}${detail ? ` – ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`); };

// ---------- databáze ----------
const db = new PGlite();
const sql = (f) => readFileSync(join(koren, f), 'utf8');
await db.exec(sql('test/supabase_stub.sql'));
for (const f of ['001_schema', '002_data', '003_storage', '004_web', '006_pristupy', '011_upozorneni', '020_zapisnik', '032_hlidac', '061_ohlasy', '062_ohlasy_tri_navrhy', '063_ohlasy_zpravy']) {
  try { await db.exec(sql(`db/${f}.sql`)); } catch (e) { console.error(`Migrace ${f}: ${e.message}`); process.exit(1); }
}
const S = '00000000-0000-4000-8000-000000000001';
const Z = '00000000-0000-4000-8000-000000000002';
const S2 = '00000000-0000-4000-8000-000000000003';
for (const [id, jmeno, role] of [[S, 'Michal', 'spravce'], [Z, 'Áda', 'zamestnanec'], [S2, 'Druhý správce', 'spravce']]) {
  await db.query('insert into auth.users (id, email) values ($1, $2)', [id, `${id}@test`]);
  await db.query('insert into public.osoba (id, jmeno, email, role, aktivni) values ($1, $2, $3, $4, true)', [id, jmeno, `${id}@test`, role]);
}
await db.query('insert into public.ohlas_napojeni (id, majitel) values (1, $1) on conflict (id) do update set majitel = excluded.majitel', [S]);
await db.exec("update public.nastaveni set hodnota = '{\"od\":\"00:00\",\"do\":\"00:00\"}' where klic = 'nocni_klid'");   // testy běží i v noci
await db.query("select vault.create_secret('Bearer web', 'web_servis_hlavicka', '')");
const radek = async (id, druh = 'komentar') => (await db.query('select * from public.ohlas where externi_id = $1 and druh = $2', [id, druh])).rows[0];
const napojeni = async () => (await db.query('select * from public.ohlas_napojeni')).rows[0];
const oznameni = async () => (await db.query("select body->'record' r from net.odeslane where body->>'table' = 'zapisnik_pripominka' order by id")).rows.map((x) => x.r);

/** Malý PostgREST: jen to, co funkce ohlasy používá. */
async function postgrest(cesta, metoda, telo, prefer) {
  const [kam, dotaz = ''] = cesta.split('?');
  const q = new URLSearchParams(dotaz);
  return await db.transaction(async (tx) => {
    await tx.query('set local role service_role');
    if (kam.startsWith('rpc/')) {
      const klice = Object.keys(telo || {});
      if (kam === 'rpc/ohlasy_k_napsani') return (await tx.query(`select to_jsonb(x) v from public.ohlasy_k_napsani(${klice.map((k, i) => `${k} => $${i + 1}`).join(', ')}) x`, klice.map((k) => telo[k]))).rows.map((x) => x.v);
      const r = await tx.query(`select public.${kam.slice(4)}(${klice.map((k, i) => `${k} => $${i + 1}`).join(', ')}) v`, klice.map((k) => telo[k]));
      return r.rows[0].v === '' ? null : r.rows[0].v;
    }
    const par = [];
    const kde = [...q].filter(([k]) => !['select', 'order', 'limit', 'on_conflict'].includes(k)).map(([k, v]) => {
      if (v === 'is.null') return `${k} is null`;
      if (v.startsWith('in.(')) { par.push(v.slice(4, -1).split(',')); return `${k} = any($${par.length})`; }
      const [, op, h] = /^(eq|gt)\.(.*)$/s.exec(v);
      par.push(h);
      return `${k}::text ${op === 'eq' ? '=' : '>'} $${par.length}${op === 'gt' ? '::timestamptz' : ''}`.replace(/^(\w+)::text > /, '$1 > ');
    }).join(' and ');
    if (metoda === 'GET') {
      const razeni = q.get('order')?.replace(/\.(desc|asc)/g, ' $1');
      return (await tx.query(`select ${q.get('select')} from public.${kam}${kde ? ` where ${kde}` : ''}${razeni ? ` order by ${razeni}` : ''}${q.get('limit') ? ` limit ${Number(q.get('limit'))}` : ''}`, par)).rows;
    }
    const sloupce = Object.keys(telo);
    const hodnoty = sloupce.map((k) => (telo[k] && typeof telo[k] === 'object' ? JSON.stringify(telo[k]) : telo[k]));
    if (metoda === 'PATCH') {
      await tx.query(`update public.${kam} set ${sloupce.map((k, i) => `${k} = $${par.length + i + 1}`).join(', ')} where ${kde}`, [...par, ...hodnoty]);
      return null;
    }
    if (!/merge-duplicates/.test(prefer)) throw new Error(`neočekávané vložení ${cesta}`);
    await tx.query(`insert into public.${kam} (${sloupce}) values (${sloupce.map((_, i) => `$${i + 1}`)}) on conflict (${q.get('on_conflict')})
      do update set ${sloupce.map((k) => `${k} = excluded.${k}`)}`, hodnoty);
    return null;
  });
}

// ---------- napodobená Meta ----------
const TOKEN = `EAA${'dobry'.repeat(20)}`;
const VIC = `EAA${'dvestranky'.repeat(10)}`;
const PRAZDNY = `EAA${'nicnevidi'.repeat(10)}`;
const BEZ_IG = `EAA${'bezinstagramu'.repeat(8)}`;
const cas = (minut) => new Date(Date.now() - minut * 60e3).toISOString().replace(/\.\d+Z$/, '+0000');
const JA = 'ehrle_mycka_kralupy';
const svet = {
  ig: [
    { id: 'p1', caption: 'Zimní mytí a vosk', permalink: 'https://www.instagram.com/p/p1/', timestamp: cas(3000), komentare: [
      { id: 'k1', text: 'Super pěna!', username: 'ridic_a', timestamp: cas(200), replies: [] },
      { id: 'k2', text: 'Máte otevřeno?', username: 'ridic_b', timestamp: cas(300), replies: [
        { id: 'k2r', text: '@ridic_b pořád', username: JA, timestamp: cas(290) }, { id: 'k3', text: 'A kolik stojí vosk?', username: 'ridic_b', timestamp: cas(100) }] }] },
    { id: 'p2', caption: `Léto ${'a'.repeat(113)}🔵 a dál`, permalink: 'https://www.instagram.com/p/p2/', timestamp: cas(60 * 24 * 90), komentare: [{ id: 'k9', text: 'Starý komentář \ud83d', username: 'ridic_c', timestamp: cas(60 * 24 * 80), replies: [] }] },
    { id: 'p3', caption: 'Bez komentářů', permalink: 'https://www.instagram.com/p/p3/', timestamp: cas(9000), komentare: [] }],
  tagy: [{ id: 'm1', caption: 'Čisté jak nové, díky ehrle_mycka_kralupy', username: 'auto_a', permalink: 'https://www.instagram.com/p/m1/', timestamp: cas(500) },
    { id: 'm2', caption: 'Víkend', username: 'auto_b', permalink: 'https://www.instagram.com/p/m2/', timestamp: cas(600) }],
  pozvanky: [{ media_id: 'm5', media_owner_username: 'auto_c', caption: 'Společný příspěvek' }],
  fb: [{ id: 'S_1', message: 'Myjeme i v zimě', from: { id: 'S', name: 'Myčka' }, permalink_url: 'https://www.facebook.com/S_1', created_time: cas(4000), komentare: [
    { id: 'f1', message: 'Dá se platit kartou?', from: { id: 'u1', name: 'Alena' }, created_time: cas(50) }] }],
  recenze: [{ created_time: cas(700), recommendation_type: 'positive', review_text: 'Top myčka', reviewer: { id: 'u2', name: 'Eva' }, open_graph_story: { id: 'og1' } }],
};
// soukromé zprávy: u každé sítě jedna dávná konverzace, ať je vidět, že je Meta vydává
const [MY_IG, MY_FB] = [{ id: 'IG', username: JA }, { id: 'S', name: 'Myčka Kralupy' }];
const clovek = (sit, jmeno) => (sit === 'ig' ? { id: `ig-${jmeno}`, username: jmeno } : { id: `fb-${jmeno}`, name: jmeno });
let cisloZpravy = 0;
const zpr = (kdo, message, minut, navic = {}) => ({ id: `z${cisloZpravy += 1}`, from: kdo, to: { data: [] }, message, created_time: cas(minut), ...navic });
svet.konv = { ig: [{ id: 'kig0', s: clovek('ig', 'davny'), zpravy: [zpr(clovek('ig', 'davny'), 'Dávno', 60 * 24 * 30)] }],
  fb: [{ id: 'kfb0', s: clovek('fb', 'Dávný'), zpravy: [zpr(clovek('fb', 'Dávný'), 'Dávno', 60 * 24 * 30)] }] };
const zmenena = (k) => k.zpravy.at(-1).created_time;
let volani = [];
let porucha = () => null;   // (metoda, cesta, q) → odpověď místo Mety, nebo 'timeout'
const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'Content-Type': 'application/json' } });
const chybaMety = (code, message, status = 400, error_subcode) => json({ error: { code, message, error_subcode } }, status);
const pocetIg = (p) => p.komentare.reduce((n, k) => n + 1 + k.replies.length, 0);
function meta(metoda, cesta, q) {
  const t = q.get('access_token');
  volani.push({ metoda, cesta, q: Object.fromEntries([...q].filter(([k]) => k !== 'access_token')), token: t === 'STRANKA' ? 'stranka' : 'systemovy' });
  const jine = porucha(metoda, cesta, q);
  if (jine) return jine;
  if (![TOKEN, VIC, PRAZDNY, BEZ_IG, 'STRANKA'].includes(t)) return chybaMety(190, 'Invalid OAuth access token.', 400);
  const stranka = { id: 'S', name: 'Myčka Kralupy', access_token: 'STRANKA', ...(t === BEZ_IG ? {} : { instagram_business_account: { id: 'IG', username: JA } }) };
  const data = (d) => json({ data: d });
  if (metoda === 'POST') {
    if (/\/replies$/.test(cesta)) {
      const id = cesta.split('/')[0];
      const horni = svet.ig.flatMap((p) => p.komentare).find((k) => k.id === id);
      if (!horni) return chybaMety(100, "Unsupported post request. Object with ID does not exist", 400, 33);
      const novy = { id: `r${volani.length}`, text: q.get('message'), username: JA, timestamp: cas(0) };
      horni.replies.push(novy);
      return json({ id: novy.id });
    }
    if (cesta === 'IG/mentions') return json({ id: 'mention1' });
    if (cesta === 'S/messages') {
      if (t !== 'STRANKA') return chybaMety(200, '(#200) Requires a Page access token');
      const komu = JSON.parse(q.get('recipient')).id;
      const k = [...svet.konv.ig, ...svet.konv.fb].find((x) => x.s.id === komu);
      const m = zpr(svet.konv.ig.includes(k) ? MY_IG : MY_FB, JSON.parse(q.get('message')).text, 0);
      k.zpravy.push(m);
      return json({ recipient_id: komu, message_id: m.id });
    }
    if (cesta === 'IG/collaboration_invites') { svet.pozvanky = svet.pozvanky.filter((p) => p.media_id !== q.get('media_id')); return json({ success: true }); }
    if (/\/comments$/.test(cesta)) return t === 'STRANKA' ? json({ id: 'fr1' }) : chybaMety(200, '(#200) Requires a Page access token');
  }
  if (cesta === 'me/accounts') return data(t === PRAZDNY ? [] : t === VIC ? [stranka, { ...stranka, id: 'S2', name: 'Druhá firma', instagram_business_account: { id: 'IG2', username: 'druha' } }] : [stranka]);
  if (cesta === 'me/assigned_pages') return data([]);
  if (cesta === 'debug_token') return json({ data: { expires_at: 0, scopes: ['pages_show_list', 'pages_read_engagement', 'pages_read_user_content', 'pages_manage_engagement', 'instagram_basic', 'instagram_manage_comments', 'instagram_manage_messages', 'pages_messaging', 'pages_manage_metadata'] } });
  if (cesta === 'S' || cesta === 'S2') return json(stranka);
  if (cesta === 'IG/media') return data(svet.ig.map(({ komentare, ...p }) => ({ ...p, comments_count: pocetIg({ komentare }) })));
  if (cesta === 'IG/tags') return data(svet.tagy);
  if (cesta === 'IG/collaboration_invites') return data(svet.pozvanky);
  if (cesta === 'S/feed') return data(svet.fb.map(({ komentare, ...p }) => ({ ...p, comments: { data: [], summary: { total_count: komentare.length } } })));
  if (cesta === 'S/tagged') return data([]);
  if (cesta === 'S/ratings') return data(svet.recenze);
  if (cesta === 'S/conversations') {
    if (t !== 'STRANKA') return chybaMety(200, '(#200) Requires a Page access token');
    return data(svet.konv[q.get('platform') === 'instagram' ? 'ig' : 'fb'].map((k) => ({ id: k.id, updated_time: zmenena(k) })).slice(0, Number(q.get('limit'))));
  }
  const konv = [...svet.konv.ig, ...svet.konv.fb].find((k) => k.id === cesta);
  if (konv) return json({ id: cesta, updated_time: zmenena(konv), participants: { data: [svet.konv.ig.includes(konv) ? MY_IG : MY_FB, konv.s] }, messages: { data: [...konv.zpravy].reverse().slice(0, 20) } });
  const horni = svet.ig.flatMap((p) => p.komentare).find((k) => k.id === cesta);
  if (horni) return json({ id: cesta, replies: horni.replies.length ? { data: horni.replies } : undefined });
  const vsechnyFb = svet.fb.flatMap((p) => p.komentare);
  if (vsechnyFb.some((k) => `${k.id}/comments` === cesta)) return data(vsechnyFb.filter((k) => `${k.parent?.id}/comments` === cesta));
  const m = /^(.+)\/comments$/.exec(cesta);
  const ig = svet.ig.find((p) => p.id === m?.[1]);
  if (ig) return data(ig.komentare.map((k) => ({ ...k, replies: k.replies.length ? { data: k.replies } : undefined })));
  const fb = svet.fb.find((p) => p.id === m?.[1]);
  if (fb) return data(fb.komentare);
  return chybaMety(100, `neznámá cesta ${cesta}`);
}
const KLIC = `sk-ant-api03-${'k'.repeat(80)}`;
const model = (id, jmeno, line, created_at, navic = {}) => ({ type: 'model', id, display_name: jmeno, line, created_at, lifecycle: 'active', capabilities: { effort: { supported: true, xhigh: { supported: true } } }, ...navic });
let modely = [model('claude-sonnet-5-6', 'Claude Sonnet 5.6', 'sonnet', '2026-12-21T00:00:00Z'), model('claude-opus-5-5', 'Claude Opus 5.5', 'opus', '2026-09-21T00:00:00Z'),
  model('claude-opus-5-6', 'Claude Opus 5.6', 'opus', '2026-12-21T00:00:00Z'), model('claude-opus-4-5', 'Claude Opus 4.5', 'opus', '2027-01-01T00:00:00Z', { lifecycle: 'deprecated' })];
const doClaude = [];
const napsal = (navrhy, rada = '', stop_reason = 'end_turn') => json({ model: 'x', stop_reason, content: [{ type: 'thinking', thinking: '' },
  { type: 'text', text: JSON.stringify({ navrh_1: navrhy[0], navrh_2: navrhy[1], navrh_3: navrhy[2], rada }) }] });
const chybaClaude = (status, message, type = 'invalid_request_error') => json({ type: 'error', error: { type, message } }, status);
const VYCHOZI = (telo) => (telo.output_config?.format ? napsal(['„Díky, ať se blýská! ✨“', 'Díky 💚', 'Co jezdíš?']) : napsal(['ahoj']));
const PRVNI = 'Díky, ať se blýská! ✨';
let pise = VYCHOZI;   // (telo) → odpověď Claude, nebo 'timeout'
function claude(url, init) {
  if (init.headers['x-api-key'] !== KLIC) return chybaClaude(401, 'invalid x-api-key', 'authentication_error');
  if (init.headers['anthropic-version'] !== '2026-10-21') return chybaClaude(400, 'anthropic-version');
  if (url.includes('/v1/models')) return json({ data: modely, has_more: false });
  const telo = JSON.parse(init.body);
  doClaude.push(telo);
  return pise(telo);
}
globalThis.fetch = async (adresa, init = {}) => {
  const url = String(adresa);
  if (url.startsWith('https://projekt.test/rest/v1/')) {
    // skutečná databáze odmítne tělo s půlkou smajlíku i s celým stažením (první ostré stažení 28. 12.)
    if (/\\ud[89ab][0-9a-f]{2}(?!\\ud[c-f][0-9a-f]{2})|(?<!\\ud[89ab][0-9a-f]{2})\\ud[c-f][0-9a-f]{2}|\\u0000/i.test(init.body || '')) return json({ message: 'Empty or invalid json' }, 400);
    try { return json(await postgrest(url.slice('https://projekt.test/rest/v1/'.length), init.method || 'GET', init.body ? JSON.parse(init.body) : null, init.headers?.Prefer || '')); } catch (e) { return json({ message: e.message }, 400); }
  }
  if (url === 'https://projekt.test/auth/v1/user') {
    const kdo = { 'Bearer a.michal.b': S, 'Bearer a.ada.b': Z, 'Bearer a.druhy.b': S2 }[init.headers.Authorization];
    return kdo ? json({ id: kdo }) : json({ msg: 'ne' }, 401);
  }
  if (url.startsWith('https://graph.facebook.com/v')) {
    const u = new URL(url);
    const v = meta(init.method || 'GET', u.pathname.split('/').slice(2).join('/'), init.method === 'POST' ? new URLSearchParams(init.body) : u.searchParams);
    if (v === 'timeout') throw new DOMException('timeout', 'TimeoutError');
    return v;
  }
  if (url.startsWith('https://api.anthropic.com/v1/')) {
    const v = await claude(url, init);
    if (v === 'timeout') throw new DOMException('timeout', 'TimeoutError');
    return v;
  }
  throw new Error(`neočekávané volání ${url.split('?')[0]}`);
};

let obsluha;
globalThis.Deno = { env: { get: (k) => ({ SUPABASE_URL: 'https://projekt.test', SUPABASE_SERVICE_ROLE_KEY: 'servisni' })[k] }, serve: (f) => { obsluha = f; } };
await import('../supabase/functions/ohlasy/index.ts');
const posli = async (telo, kdo = 'a.michal.b') => {
  volani = [];
  const r = await obsluha(new Request('https://projekt.test/functions/v1/ohlasy', { method: 'POST', headers: { Authorization: `Bearer ${kdo}` }, body: JSON.stringify(telo) }));
  return { status: r.status, d: await r.json() };
};
const pustZnovu = () => db.exec("update public.ohlas_napojeni set posledni_pokus = now() - interval '1 hour'");

// ---------- kdo smí ----------
let r = await posli({ akce: 'stahni' }, 'a.nikdo.b');
over(r.status === 401, 'bez přihlášení nic');
for (const jiny of ['a.ada.b', 'a.druhy.b']) {
  r = await posli({ akce: 'pripojit', token: TOKEN }, jiny);
  over(r.status === 403 && r.d.message === 'Na tohle nemáš oprávnění.' && !volani.length, 'zaměstnanec ani druhý správce nic', r);
}
r = await posli({ akce: 'stahni' });
over(r.status === 409 && !volani.length, 'nepřipojené se neptá', r);

// ---------- připojení ----------
for (const [token, cekam] of [['krátký', 'nevypadá jako token'], [`EAA${'x'.repeat(100)}`, 'nepřijala'], [PRAZDNY, 'nevidí žádnou facebookovou stránku'], [BEZ_IG, 'ne její Instagram']]) {
  r = await posli({ akce: 'pripojit', token });
  over(r.status === 400 && r.d.message.includes(cekam) && !(await napojeni())?.pripojeno, `připojení: ${cekam}`, r);
}
// klíč ke Claude: špatný se neuloží, platný řekne model; bez kreditu se uloží a řekne proč
const klicVTrezoru = async () => (await db.query("select count(*)::int n from vault.secrets where name = 'ohlasy_claude'")).rows[0].n;
for (const [klic, cekam] of [['něco', 'nevypadá jako klíč'], [`sk-ant-admin01-${'a'.repeat(60)}`, 'nevypadá jako klíč'], [`sk-ant-api03-${'z'.repeat(80)}`, 'neplatí']]) {
  r = await posli({ akce: 'claude', klic });
  over(r.status === 400 && r.d.message.includes(cekam) && await klicVTrezoru() === 0, `klíč ke Claude: ${cekam}`, r);
}
pise = () => chybaClaude(400, 'Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.');
r = await posli({ akce: 'claude', klic: KLIC });
over(r.status === 200 && r.d.ok === false && r.d.message.includes('API credits') && await klicVTrezoru() === 1 && (await napojeni()).claude_chyba.includes('kredit'), 'klíč bez kreditu: uloží se a appka řekne, co s tím', r);
pise = VYCHOZI;
r = await posli({ akce: 'claude', klic: ` ${KLIC}\n` });
over(r.d.ok && r.d.model === 'Claude Opus 5.6' && (await napojeni()).claude_model === 'Claude Opus 5.6' && !(await napojeni()).claude_chyba, 'píše nejnovější Opus, vyřazený ne', r);
over((await posli({ akce: 'claude', klic: KLIC }, 'a.druhy.b')).status === 403, 'klíč vkládá jen majitel');
doClaude.length = 0;

r = await posli({ akce: 'pripojit', token: VIC });
over(r.d.vyber?.length === 2 && r.d.vyber[0].ig === JA && !(await napojeni())?.pripojeno, 'víc stránek: appka se zeptá, kterou', r);
r = await posli({ akce: 'pripojit', token: ` ${TOKEN.slice(0, 50)}\n${TOKEN.slice(50)} ` });
let n = await napojeni();
over(r.status === 200 && r.d.ig === JA && r.d.fb === 'Myčka Kralupy' && n.pripojeno && n.ig_id === 'IG' && n.fb_id === 'S' && !n.chyba && !n.varovani, 'připojeno', { r, n });
over(n.souhrn.prispevku_ig === 3 && n.souhrn.oznaceni_ig === 2 && n.souhrn.pozvanek === 1 && n.souhrn.recenzi === 1 && n.souhrn.komentaru_fb === 1, 'zkouška řekne, co Meta ukázala', n.souhrn);
over(r.d.novych === 7, 'nové: 2 komentáře na IG, 2 označení, pozvánka, komentář na FB a recenze', r.d);
over((await radek('k1')).stav === 'novy' && (await radek('k2')).stav === 'jinde' && (await radek('k3')).stav === 'novy' && (await radek('k9')).stav === 'stary', 'zodpovězené a staré nečekají');
over((await radek('k1')).navrhy?.join('|') === `${PRVNI}|Díky 💚|Co jezdíš?` && (await radek('k1')).navrh === null && (await radek('m5', 'pozvanka')).navrhy === null, 'tři návrhy odpovědi jsou připravené, u pozvánky nejsou', (await radek('k1')).navrhy);
const cekaNavrh = async () => (await db.query("select count(*)::int n from public.ohlas where stav = 'novy' and druh <> 'pozvanka' and navrhy is null")).rows[0].n;
over(doClaude.length === 5 && await cekaNavrh() === 1 && doClaude.every((x) => x.model === 'claude-opus-5-6' && x.output_config.effort === 'xhigh' && x.output_config.format.type === 'json_schema' && !('thinking' in x)), 'návrhy: nejnovější Opus na Extra, nejvýš pět najednou', doClaude.map((x) => x.model));
over(!/ridic_|auto_|Eva|Alena/.test(JSON.stringify(doClaude)) && !JSON.stringify(doClaude).includes('EAA'), 'Claude nedostane, kdo to napsal, ani žádný klíč');
let oz = await oznameni();
over(oz.length === 1 && oz[0].nazev === '7 nových ohlasů z Instagramu a Facebooku' && oz[0].osoby.join() === S, 'do telefonu jedna zpráva', oz);
const vsude = JSON.stringify([r, (await db.query('select * from public.ohlas')).rows, n, oz]);
over(!vsude.includes('EAA') && !vsude.includes('STRANKA') && !vsude.includes('sk-ant'), 'token ani klíč není v odpovědi, tabulkách ani v oznámení');

// ---------- pravidelná kontrola ----------
r = await posli({ akce: 'stahni' });
over(r.d.ok && r.d.pred_chvili && !volani.length, 'dvakrát hned po sobě se Mety neptá', r);
await db.query('select public.ohlasy_stahni_planovane()');
const klic = (await db.query("select headers from net.odeslane where url like '%/functions/v1/ohlasy' order by id desc limit 1")).rows[0].headers.Authorization.replace('Bearer ', '');
await pustZnovu();
r = await posli({ akce: 'stahni', planovane: true }, klic);
over(r.status === 200 && r.d.novych === 0 && !volani.some((v) => /\/comments$/.test(v.cesta)) && volani.length <= 10, 'beze změny jen pár dotazů, komentáře ani zprávy se znovu nečtou', volani.map((v) => v.cesta));
over(await cekaNavrh() === 0, 'co se nevešlo, dopíše se při další kontrole');
// každou minutu: tři dotazy, token stránky z paměti
await pustZnovu();
r = await posli({ akce: 'stahni', planovane: true, rychle: true }, klic);
over(r.status === 200 && volani.map((v) => v.cesta).join() === 'IG/media,IG/tags,S/feed,S/conversations,S/conversations' && volani[2].token === 'stranka', 'rychlá kontrola: pět dotazů', volani.map((v) => v.cesta));
over((await radek('m5', 'pozvanka')).stav === 'novy', 'rychlá kontrola pozvánky neodklízí');
over((await posli({ akce: 'odpojit' }, klic)).status === 403 && (await posli({ akce: 'stahni' }, 'x'.repeat(64))).status === 401, 'plánovač smí jen stahovat, cizí klíč nic');
svet.ig[0].komentare.push({ id: 'k7', text: 'Jede to i v mrazu?', username: 'ridic_d', timestamp: cas(1), replies: [] });
await pustZnovu();
r = await posli({ akce: 'stahni' }, klic);
oz = await oznameni();
over(r.d.novych === 1 && volani.filter((v) => /\/comments$/.test(v.cesta)).map((v) => v.cesta).join() === 'p1/comments', 'nový komentář: čte se jen příspěvek, kde přibyl', volani.map((v) => v.cesta));
over(oz.length === 2 && oz[1].nazev === 'Komentář na Instagramu' && oz[1].text === '@ridic_d: Jede to i v mrazu?', 'a přijde do telefonu', oz[1]);
over((await radek('k7')).navrhy.length === 3 && (await radek('k7')).navrh_od === null, 'a rovnou má tři návrhy');
await db.exec("update public.ohlas_prispevek set zkontrolovano = now() - interval '25 hours'");
await pustZnovu();
await posli({ akce: 'stahni' }, klic);
over(volani.filter((v) => /\/comments$/.test(v.cesta)).map((v) => v.cesta).sort().join() === 'S_1/comments,p1/comments', 'jednou denně se nové příspěvky projdou i beze změny počtu, staré ne', volani.map((v) => v.cesta));

// ---------- odpovědi ----------
const id = async (e, d) => (await radek(e, d)).id;
r = await posli({ akce: 'odpovedet', id: await id('k1'), text: ' Díky! ' });
over(r.status === 200 && volani.at(-1).cesta === 'k1/replies' && volani.at(-1).q.message === 'Díky!' && (await radek('k1')).stav === 'odpovezeno' && (await radek('k1')).vyridil === S, 'odpověď na Instagramu', { r, v: volani.at(-1) });
over(volani.map((v) => `${v.metoda} ${v.cesta}`).join() === 'GET k1,POST k1/replies', 'před odesláním se podívá, jestli už tam odpověď není', volani.map((v) => v.cesta));
r = await posli({ akce: 'odpovedet', id: await id('k1'), text: 'Znovu' });
over(r.status === 400 && r.d.message.includes('vyřízené') && !volani.some((v) => v.metoda === 'POST'), 'podruhé už ne', r);
r = await posli({ akce: 'odpovedet', id: await id('k3'), text: 'Napište nám, poradíme.' });
over(volani.at(-1).cesta === 'k2/replies' && volani.at(-1).q.message === '@ridic_b Napište nám, poradíme.', 'v diskusi pod horní komentář s oslovením', volani.at(-1));
r = await posli({ akce: 'odpovedet', id: await id('f1'), text: 'Ano, kartou i mobilem.' });
over(r.status === 200 && volani.at(-1).cesta === 'f1/comments' && volani.at(-1).token === 'stranka', 'na Facebooku odpovídá stránka', volani.at(-1));
r = await posli({ akce: 'odpovedet', id: await id('m1', 'oznaceni'), text: 'Sluší mu to!' });
over(r.status === 200 && volani.at(-1).cesta === 'IG/mentions' && volani.at(-1).q.media_id === 'm1', 'pod cizí příspěvek, kde nás zmínil v popisku', volani.at(-1));
r = await posli({ akce: 'odpovedet', id: await id('m2', 'oznaceni'), text: 'Hezké' });
over(r.status === 400 && r.d.message.includes('nedovolí') && !volani.length, 'jen označení na fotce: ručně v Instagramu', r);
r = await posli({ akce: 'odpovedet', id: await id('k7'), text: 'Jede do [doplň] °C' });
over(r.status === 400 && r.d.message.includes('[doplň]') && !volani.length && (await radek('k7')).stav === 'novy', 'nedoplněný návrh neodejde', r);
r = await posli({ akce: 'odpovedet', id: await id('k7'), text: 'Ahoj' }, 'a.ada.b');
over(r.status === 403 && !volani.length, 'zaměstnanec neodpoví');
r = await posli({ akce: 'odpovedet', id: "x' or 1=1", text: 'Ahoj' });
over(r.status === 400 && !volani.length, 'nesmyslné id');

// někdo z týmu odpověděl přímo na síti dřív: neodejdou dvě, majitel uvidí co a může poslat i svoji
svet.ig[0].komentare.push({ id: 'j1', text: 'Kolik stojí vosk?', username: 'ridic_x', timestamp: cas(5), replies: [] });
svet.fb[0].komentare.push({ id: 'jf', message: 'Máte teplou vodu?', from: { id: 'u9', name: 'Petr' }, created_time: cas(5) });
await pustZnovu();
await posli({ akce: 'stahni', rychle: true }, klic);
svet.ig[0].komentare.find((k) => k.id === 'j1').replies.push({ id: 'jr', text: 'Jako všechno, platíš čas.', username: JA.toUpperCase(), timestamp: cas(1) });
r = await posli({ akce: 'odpovedet', id: await id('j1'), text: 'Stejně jako ostatní.' });
over(r.status === 200 && r.d.jinde && r.d.text === 'Jako všechno, platíš čas.' && !volani.some((v) => v.metoda === 'POST') && (await radek('j1')).stav === 'jinde', 'odpověď už tam je: druhá neodejde', r);
await db.query("update public.ohlas set stav = 'novy', odpoved = null where externi_id = 'j1'");
r = await posli({ akce: 'odpovedet', id: await id('j1'), text: 'A k tomu osmóza.', presto: true });
over(r.d.stav === 'odpovezeno' && volani.at(-1).q.message === 'A k tomu osmóza.' && (await radek('j1')).stav === 'odpovezeno', 'když chce, pošle i svoji', r);
svet.fb[0].komentare.push({ id: 'jfr', message: 'Ano, ve všech boxech.', from: { id: 'S', name: 'Myčka' }, created_time: cas(1), parent: { id: 'jf' } });
r = await posli({ akce: 'odpovedet', id: await id('jf'), text: 'Jasně!' });
over(r.d.jinde && r.d.text === 'Ano, ve všech boxech.' && !volani.some((v) => v.metoda === 'POST'), 'na Facebooku taky', r);
svet.ig[0].komentare.push({ id: 'j2', text: '🔥', username: 'ridic_y', timestamp: cas(3), replies: [{ id: 'j2r', text: '🫶🏼', username: JA, timestamp: cas(2) }] });
await pustZnovu();
await posli({ akce: 'stahni', rychle: true }, klic);
over((await radek('j2')).stav === 'jinde' && (await radek('j2')).odpoved === '🫶🏼' && !(await oznameni()).some((x) => x.text.includes('ridic_y')), 'zodpovězený dřív, než si ho appka všimla, telefon neruší');

// Meta neodpověděla: odpověď možná odešla → zamčeno, další kontrola ji najde
porucha = (m, c) => {
  if (m !== 'POST') return null;
  svet.ig[0].komentare.find((k) => `${k.id}/replies` === c).replies.push({ id: 'rx', text: 'Jede.', username: JA, timestamp: cas(-1) });
  return 'timeout';
};
r = await posli({ akce: 'odpovedet', id: await id('k7'), text: 'Jede.' });
over(r.status === 504 && r.d.message.includes('neposílej znovu') && (await radek('k7')).stav === 'odesila', 'výpadek při odesílání: neví se, tak se čeká', r);
porucha = () => null;
over((await posli({ akce: 'odpovedet', id: await id('k7'), text: 'Jede.' })).d.message.includes('právě odesílá'), 'mezitím podruhé neodejde');
await pustZnovu();
await posli({ akce: 'stahni' }, klic);
over((await radek('k7')).stav === 'odpovezeno', 'kontrola odpověď našla');
// Meta odmítla → text zůstane rozepsaný
svet.ig[0].komentare.push({ id: 'k8', text: 'Pěkné', username: 'ridic_e', timestamp: cas(0), replies: [] });
await pustZnovu();
await posli({ akce: 'stahni' }, klic);
porucha = (m) => (m === 'POST' ? chybaMety(200, '(#200) Requires instagram_manage_comments permission', 403) : null);
r = await posli({ akce: 'odpovedet', id: await id('k8'), text: 'Díky moc' });
over(r.status === 400 && r.d.message === 'Tokenu chybí oprávnění instagram_manage_comments.' && (await radek('k8')).stav === 'novy' && (await radek('k8')).navrh === 'Díky moc', 'odmítnutá odpověď se vrátí k úpravě', r);
porucha = () => null;
svet.ig[0].komentare = svet.ig[0].komentare.filter((k) => k.id !== 'k8');
r = await posli({ akce: 'odpovedet', id: await id('k8'), text: 'Díky moc' });
over(r.status === 410 && r.d.message.includes('smazal') && (await radek('k8')).stav === 'preskoceno', 'smazaný komentář se odklidí', r);

// ---------- pozvánka ----------
r = await posli({ akce: 'pozvanka', id: await id('m5', 'pozvanka'), prijmout: true });
over(r.status === 200 && volani.at(-1).q.accept === 'true' && volani.at(-1).q.media_id === 'm5' && (await radek('m5', 'pozvanka')).stav === 'prijato', 'přijatá pozvánka', volani.at(-1));

// ---------- soukromé zprávy ----------
const zpravaOd = async (konv) => (await db.query("select * from public.ohlas where druh = 'zprava' and prispevek_id = $1 order by kdy desc", [konv])).rows;
const kontrola = async (rychle = true) => { await pustZnovu(); return await posli({ akce: 'stahni', rychle }, klic); };
const pis = (sit, konv, jmeno, ...texty) => {
  let k = svet.konv[sit].find((x) => x.id === konv);
  if (!k) svet.konv[sit].unshift(k = { id: konv, s: clovek(sit, jmeno), zpravy: [] });
  for (const t of texty) k.zpravy.push(typeof t === 'string' ? zpr(k.s, t, 2) : t);
  return k;
};
await kontrola();
doClaude.length = 0;
pis('ig', 'kig1', 'ridic_z', 'Ahoj, umyju u vás karavan?', 'Má 3 metry');
r = await kontrola();
let zp = (await zpravaOd('kig1'))[0];
over(r.d.novych === 1 && zp.stav === 'novy' && zp.text === 'Ahoj, umyju u vás karavan?\nMá 3 metry' && zp.odpovedet_na === 'ig-ridic_z' && zp.konverzace.length === 2 && zp.autor === '@ridic_z', 'nová zpráva na Instagramu', { r, zp });
over(volani.filter((v) => v.metoda === 'GET').map((v) => v.cesta).join() === 'IG/media,IG/tags,S/feed,S/conversations,kig1,S/conversations' && volani.slice(3).every((v) => v.token === 'stranka'), 'čte se jen konverzace, kde něco přibylo', volani.map((v) => v.cesta));
over((await oznameni()).at(-1).nazev === 'Zpráva na Instagramu' && zp.navrhy?.length === 3, 'ohlásí se a má tři návrhy', (await oznameni()).at(-1));
let doC = JSON.parse(doClaude.at(-1).messages[0].content);
over(doC.druh === 'soukromá zpráva' && doC.konverzace.length === 2 && doC.konverzace[0].kdo === 'zákazník' && !/ridic_z|ig-/.test(JSON.stringify(doClaude)) && doC.posledni_odpovedi.length === 0, 'Claude dostane text zprávy, ne kdo píše, a styl z komentářů se neplete', doC);
await kontrola();
over(volani.length === 5 && (await zpravaOd('kig1')).length === 1, 'beze změny se konverzace nečte');

// odeslání: před ním se konverzace načte znovu
r = await posli({ akce: 'odpovedet', id: zp.id, text: 'Umyješ, zajeď do boxu 5.', videl: zp.externi_id });
over(r.d.stav === 'odpovezeno' && volani.map((v) => `${v.metoda} ${v.cesta}`).join() === 'GET kig1,POST S/messages' && JSON.parse(volani[1].q.recipient).id === 'ig-ridic_z' && JSON.parse(volani[1].q.message).text === 'Umyješ, zajeď do boxu 5.'
  && !volani[1].q.messaging_type && volani[1].token === 'stranka', 'odpověď na zprávu', { r, volani });
r = await kontrola();
over(r.d.novych === 0 && (await zpravaOd('kig1')).length === 1 && (await zpravaOd('kig1'))[0].odpoved === 'Umyješ, zajeď do boxu 5.', 'vlastní odpověď se nehlásí');
pis('ig', 'kig1', '', zpr(clovek('ig', 'ridic_z'), 'Díky moc! 👍', -1));
r = await kontrola();
over(r.d.novych === 0 && (await zpravaOd('kig1'))[0].stav === 'preskoceno', 'poděkování telefon neruší', (await zpravaOd('kig1'))[0]);

// Messenger: mezitím přibyla další zpráva → ukáže se, než něco odejde
pis('fb', 'kfb1', 'Pavel Novák', 'Máte otevřeno na Silvestra?');
await kontrola();
zp = (await zpravaOd('kfb1'))[0];
over(zp.autor === 'Pavel Novák' && (await oznameni()).at(-1).nazev === 'Zpráva v Messengeru', 'nová zpráva v Messengeru', zp);
pis('fb', 'kfb1', '', zpr(clovek('fb', 'Pavel Novák'), 'A jde platit kartou?', 0));
const pushu = (await oznameni()).length;
r = await posli({ akce: 'odpovedet', id: zp.id, text: 'Jasně, nonstop.', videl: zp.externi_id });
over(r.status === 200 && r.d.pribylo && r.d.ohlas.text.endsWith('A jde platit kartou?') && !volani.some((v) => v.metoda === 'POST') && (await zpravaOd('kfb1')).length === 1, 'mezitím napsal ještě něco: neodejde a appka to ukáže', r);
await kontrola();
over((await oznameni()).length === pushu && (await zpravaOd('kfb1'))[0].navrhy?.length === 3, 'telefon to znovu nehlásí a návrhy jsou nové');
r = await posli({ akce: 'odpovedet', id: zp.id, text: 'Jasně, nonstop i kartou.', videl: r.d.ohlas?.externi_id ?? (await zpravaOd('kfb1'))[0].externi_id });
over(r.d.stav === 'odpovezeno' && volani.at(-1).q.messaging_type === 'RESPONSE', 'pak už odejde', r);

// někdo odpověděl dřív; automatická odpověď se nepočítá
pis('ig', 'kig2', 'ridic_y', 'Haló?');
svet.konv.ig[0].zpravy.push({ ...zpr(MY_IG, 'Děkujeme za zprávu, ozveme se.', 0), created_time: cas(2 - 2 / 60) });
await kontrola();
zp = (await zpravaOd('kig2'))[0];
over(zp?.stav === 'novy' && zp.konverzace.length === 2, 'automatická odpověď zprávu nevyřídí', zp);
svet.konv.ig[0].zpravy.push(zpr(MY_IG, 'Ahoj, jsme tu.', 0));
r = await posli({ akce: 'odpovedet', id: zp.id, text: 'Ahoj!', videl: zp.externi_id });
over(r.d.jinde && r.d.text === 'Ahoj, jsme tu.' && !volani.some((v) => v.metoda === 'POST') && (await zpravaOd('kig2'))[0].stav === 'jinde', 'někdo už odpověděl přímo v Instagramu', r);

// 24 hodin: appka to ví předem, a když to řekne až Meta, text zůstane
pis('ig', 'kig3', 'ridic_x', zpr(clovek('ig', 'ridic_x'), 'Kolik to stojí?', 60 * 25));
await kontrola();
zp = (await zpravaOd('kig3'))[0];
r = await posli({ akce: 'odpovedet', id: zp.id, text: 'Zhruba 200 Kč.', videl: zp.externi_id });
over(r.status === 409 && r.d.message.includes('24 hodin') && !volani.some((v) => v.metoda === 'POST'), 'po 24 hodinách to Meta z appky nepustí', r);
pis('ig', 'kig4', 'ridic_w', 'Kde vás najdu?');
await kontrola();
zp = (await zpravaOd('kig4'))[0];
porucha = (m) => (m === 'POST' ? chybaMety(10, '(#10) This message is sent outside of allowed window.', 400, 2534022) : null);
r = await posli({ akce: 'odpovedet', id: zp.id, text: 'U Dýhárny 1162.', videl: zp.externi_id });
over(r.d.message.includes('24 hodin') && (await zpravaOd('kig4'))[0].stav === 'novy' && (await zpravaOd('kig4'))[0].navrh === 'U Dýhárny 1162.', 'Meta odmítla: text zůstane rozepsaný', r);
porucha = (m) => { if (m !== 'POST') return null; svet.konv.ig.find((k) => k.id === 'kig4').zpravy.push(zpr(MY_IG, 'U Dýhárny 1162.', 0)); return 'timeout'; };
r = await posli({ akce: 'odpovedet', id: zp.id, text: 'U Dýhárny 1162.', videl: zp.externi_id });
porucha = () => null;
over(r.status === 504 && (await zpravaOd('kig4'))[0].stav === 'odesila', 'Meta neodpověděla: počká se na ověření', r);
await kontrola();
over((await zpravaOd('kig4'))[0].stav === 'odpovezeno', 'kontrola odeslanou zprávu našla');
r = await posli({ akce: 'odpovedet', id: (await zpravaOd('kig3'))[0].id, text: 'ě'.repeat(600) });
over(r.status === 400 && r.d.message.includes('Instagramu'), 'zpráva delší, než Instagram vezme');
over((await posli({ akce: 'odpovedet', id: (await zpravaOd('kig3'))[0].id, text: 'x' }, 'a.ada.b')).status === 403, 'na zprávy odpovídá jen majitel');

// Meta zprávy nevydá, omezí je, nebo nezná některé pole: zbytek běží dál
porucha = (m, c, q) => (c === 'S/conversations' && q.get('platform') === 'instagram' ? chybaMety(10, '(#10) Application does not have permission instagram_manage_messages') : null);
r = await kontrola(false);
n = await napojeni();
over(r.status === 200 && !n.chyba && n.zpravy.ig.ok === false && n.zpravy.fb.ok && n.zpravy.ig.chyba === 'Tokenu chybí oprávnění instagram_manage_messages.', 'bez oprávnění na zprávy běží zbytek dál a appka řekne proč', n);
await kontrola();
over(volani.filter((v) => v.cesta === 'S/conversations').map((v) => v.q.platform).join() === 'messenger', 'co Meta nevydala, zkouší se jen při velké kontrole', volani.map((v) => v.cesta));
porucha = (m, c) => (c === 'S/conversations' ? new Response(JSON.stringify({ error: { code: 80006, message: 'There have been too many messenger api calls' } }), { status: 400, headers: { 'x-business-use-case-usage': JSON.stringify({ 1: [{ type: 'messenger', call_count: 100, estimated_time_to_regain_access: 40 }] }) } }) : null);
r = await kontrola(false);
n = await napojeni();
over(r.status === 200 && n.brzda_do === null && Math.round((new Date(n.brzda_zprav_do) - Date.now()) / 60e3) === 40, 'limit na zprávy zastaví jen zprávy', n);
porucha = () => null;
await kontrola();
over(!volani.some((v) => v.cesta === 'S/conversations') && volani.length === 3, 'dokud brzda platí, na zprávy se neptá');
await db.exec('update public.ohlas_napojeni set brzda_zprav_do = null');
pis('fb', 'kfb2', 'Eva', zpr(clovek('fb', 'Eva'), '', 1, { attachments: { data: [{ image_data: { url: 'https://cdn/x.jpg' } }] } }));
porucha = (m, c, q) => (c === 'kfb2' && q.get('fields').includes('story') ? chybaMety(100, '(#100) Tried accessing nonexisting field (story)') : null);
r = await kontrola();
over(r.d.novych === 1 && (await zpravaOd('kfb2'))[0].text === '(fotka)' && volani.filter((v) => v.cesta === 'kfb2').length === 2, 'když Meta některé pole nezná, vezme aspoň zprávu', { r, z: await zpravaOd('kfb2') });
pis('fb', 'kfb3', 'Rozbitá', 'x'); pis('fb', 'kfb4', 'Celá', 'Slyšíme se?');
porucha = (m, c) => (c === 'kfb3' ? chybaMety(100, '(#100) The thread owner has archived or deleted this conversation', 400, 2534001) : null);
r = await kontrola();
over(r.d.novych === 1 && (await zpravaOd('kfb4')).length === 1 && !(await zpravaOd('kfb3')).length && (await napojeni()).zpravy.fb.chyba === null, 'jedna rozbitá konverzace ostatní nezdrží', r);
await kontrola();
over(!volani.some((v) => v.cesta === 'kfb3'), 'a neptá se na ni pořád dokola');
pis('fb', 'kfb5', 'Bez textu', 'x');
porucha = (m, c) => (c === 'kfb5' ? json({ id: 'kfb5', updated_time: cas(2), participants: { data: [] } }) : null);
await kontrola();
over((await napojeni()).zpravy.fb.chyba?.includes('ne zprávy v nich'), 'konverzace bez textu: appka řekne proč');
await kontrola();
over((await napojeni()).zpravy.fb.chyba?.includes('ne zprávy v nich') && !volani.some((v) => v.cesta === 'kfb5'), 'a upozornění zůstane, dokud nějaká nepřijde');
porucha = (m, c) => (c === 'S/conversations' ? json({ data: [] }) : null);
await kontrola(false);
n = await napojeni();
over(n.zpravy.ig.ok && n.zpravy.ig.konverzaci === 0 && n.zpravy.ig.chyba.includes('Povolit přístup ke zprávám'), 'žádná konverzace: appka řekne, co zapnout', n.zpravy);
porucha = () => null;
await kontrola(false);
over((await napojeni()).zpravy.ig.chyba === null, 'a když zprávy začnou chodit, upozornění zmizí');
// novější aplikace u Mety: stránka zprávy z Instagramu nevydá, účet tokenem systémového uživatele ano
pis('ig', 'kig8', 'ridic_p', 'Jede vysavač?');
porucha = (m, c, q) => (c === 'S/conversations' && q.get('platform') === 'instagram' ? json({ data: [] })
  : c === 'IG/conversations' ? json({ data: svet.konv.ig.map((k) => ({ id: k.id, updated_time: zmenena(k) })) }) : c === 'IG/messages' ? json({ message_id: 'mp1' }) : null);
await kontrola();
zp = (await zpravaOd('kig8'))[0];
over(zp?.text === 'Jede vysavač?' && (await napojeni()).zpravy.ig.primo && volani.find((v) => v.cesta === 'kig8').token === 'systemovy', 'zprávy z Instagramu přímo od účtu', { zp, volani: volani.map((v) => `${v.token} ${v.cesta}`) });
r = await posli({ akce: 'odpovedet', id: zp.id, text: 'Jede, nonstop.', videl: zp.externi_id });
over(r.d.stav === 'odpovezeno' && volani.map((v) => `${v.token} ${v.metoda} ${v.cesta}`).join() === 'systemovy GET kig8,systemovy POST IG/messages', 'a stejnou cestou jde i odpověď', { r, v: volani.map((v) => `${v.token} ${v.metoda} ${v.cesta}`) });
porucha = () => null;
await kontrola(false);
over(!(await napojeni()).zpravy.ig.primo, 'když je zase vydává stránka, jde se přes ni');

// ---------- něco Meta nedá ----------
porucha = (m, c) => (c === 'S/ratings' ? chybaMety(10, '(#10) This endpoint requires the pages_read_user_content permission') : c === 'IG/tags' ? json({ error: { code: 2, message: 'temporarily' } }, 500) : null);
await pustZnovu();
r = await posli({ akce: 'stahni' }, klic);
n = await napojeni();
over(r.status === 200 && n.varovani.includes('Recenze na Facebooku: Tokenu chybí oprávnění pages_read_user_content.') && n.varovani.includes('Označení na Instagramu: Meta teď neodpovídá') && !n.chyba, 'jeden zdroj nejde, ostatní ano', n.varovani);
porucha = (m, c) => (/^p\d\/comments$/.test(c) ? json({ data: [] }) : null);
await db.exec('delete from public.ohlas_prispevek');
await pustZnovu();
await posli({ akce: 'stahni' }, klic);
over((await napojeni()).varovani?.includes('není zveřejněná'), 'Meta hlásí komentáře, ale neposílá je: appka řekne proč', (await napojeni()).varovani);
porucha = () => chybaMety(190, 'Error validating access token: Session has expired');
await pustZnovu();
r = await posli({ akce: 'stahni' }, klic);
over(r.status === 400 && (await napojeni()).chyba.includes('token už neplatí') && (await oznameni()).at(-1).nazev === 'Instagram a Facebook se nestahují', 'neplatný token: chyba v appce a zpráva majiteli', r);
porucha = () => null;
await pustZnovu();
await posli({ akce: 'stahni' }, klic);
over(!(await napojeni()).chyba && (await napojeni()).chyb_v_rade === 0, 'po opravě chyba zmizí');
// limity Mety: včas přibrzdit, při překročení počkat, jak dlouho sama řekne
porucha = (m, c) => (c === 'IG/media' ? new Response(JSON.stringify({ data: [] }), { headers: { 'x-business-use-case-usage': JSON.stringify({ 1: [{ type: 'instagram', call_count: 85, total_time: 3, total_cputime: 2, estimated_time_to_regain_access: 0 }] }) } }) : null);
await pustZnovu();
await posli({ akce: 'stahni', rychle: true }, klic);
const zaMinut = async () => Math.round((new Date((await napojeni()).brzda_do) - Date.now()) / 60e3);
over(await zaMinut() === 15, 'blízko limitu Mety se na čtvrt hodiny přestane ptát', await zaMinut());
porucha = () => new Response(JSON.stringify({ error: { code: 80002, message: 'There have been too many calls' } }), { status: 400, headers: { 'x-business-use-case-usage': JSON.stringify({ 1: [{ call_count: 100, estimated_time_to_regain_access: 34 }] }) } });
await pustZnovu();
r = await posli({ akce: 'stahni', rychle: true }, klic);
over(r.status === 429 && await zaMinut() === 34, 'překročený limit: počká, jak dlouho Meta řekne', await zaMinut());
porucha = () => null;
await pustZnovu();
await posli({ akce: 'stahni', rychle: true }, klic);
over((await napojeni()).brzda_do === null, 'pak zase naplno');

// ---------- návrhy: styl, přání, výpadky ----------
const zadani = () => JSON.parse(doClaude.at(-1).messages[0].content);
pise = () => napsal(['Sluší mu to, co to je za auto? 🔥', 'Sluší 🔥', 'Co to je za krasavce?'], 'Je to tvůj známý?');
r = await posli({ akce: 'navrh', id: await id('m2', 'oznaceni'), prani: 'zeptej se na auto' });
over(r.status === 200 && r.d.navrhy.length === 3 && r.d.navrhy[0].startsWith('Sluší mu to') && r.d.rada === 'Je to tvůj známý?' && (await radek('m2', 'oznaceni')).navrhy.join() === r.d.navrhy.join(), 'nové návrhy na přání', r);
let zad = zadani();
over(zad.prani === 'zeptej se na auto' && zad.minule_navrhy.length === 3 && zad.posledni_odpovedi.some((x) => x.poslano === 'Napište nám, poradíme.' && x.navrhy[0] === PRVNI) && !JSON.stringify(zad).includes('ridic_b'), 'Claude vidí, co navrhl a co majitel opravdu poslal, jména lidí ne', zad);
r = await posli({ akce: 'navrh', id: await id('m2', 'oznaceni'), text: ' slusi mu to, co je to za karu ' });
zad = zadani();
over(r.d.navrhy.length === 3 && zad.od_michala === 'slusi mu to, co je to za karu' && !zad.vybral && !zad.prani && doClaude.at(-1).output_config.effort === 'xhigh', 'z kousku, který napsal majitel, tři celé odpovědi', zad);
r = await posli({ akce: 'navrh', id: await id('m2', 'oznaceni'), text: 'Sluší 🔥', prani: 'Vtipnější' });
zad = zadani();
over(r.status === 200 && zad.vybral === 'Sluší 🔥' && zad.prani === 'Vtipnější' && !zad.od_michala, 'vybraný návrh upraví podle přání', zad);
over((await posli({ akce: 'navrh', id: await id('m2', 'oznaceni'), text: 'x' }, 'a.ada.b')).status === 403, 'návrhy si píše jen majitel');
pise = () => napsal(['Díky, máme vyřešeno.', 'Ne, díky.', 'Účetní máme, auto vám umyjeme rádi 💦'], 'Reklama účetní firmy, nech to být.');
r = await posli({ akce: 'navrh', id: await id('m2', 'oznaceni') });
over(r.d.navrhy.length === 3 && r.d.rada.startsWith('Reklama'), 'na reklamu rada i tři návrhy', r);
pise = () => napsal(['Jeden', 'Dva', '']);
r = await posli({ akce: 'navrh', id: await id('m2', 'oznaceni') });
over(r.status === 503 && r.d.message.includes('nedopsal') && (await radek('m2', 'oznaceni')).navrhy[0] === 'Díky, máme vyřešeno.', 'méně než tři se nepočítá, zůstanou minulé', r);
const novyKomentar = async (kid, text) => {
  svet.ig[2].komentare.push({ id: kid, text, username: 'ridic_f', timestamp: cas(0), replies: [] });
  await pustZnovu();
  doClaude.length = 0;
  return await posli({ akce: 'stahni', rychle: true }, klic);
};
const zaPetMinut = () => db.exec("update public.ohlas set navrh_od = navrh_od - interval '5 minutes' where navrh_od is not null");
pise = () => 'timeout';
r = await novyKomentar('k10', 'Nový');
over(r.d.novych === 1 && (await radek('k10')).navrhy === null && (await oznameni()).at(-1).text === '@ridic_f: Nový', 'když Claude nestíhá, stahuje se i oznamuje dál, jen bez návrhu', r);
await zaPetMinut(); await pustZnovu();
pise = VYCHOZI;
await posli({ akce: 'stahni', rychle: true }, klic);
over(doClaude.at(-1).output_config.effort === 'high' && (await radek('k10')).navrhy, 'podruhé to zkusí s menším úsilím, ať návrhy vůbec jsou', doClaude.at(-1).output_config.effort);
pise = () => chybaClaude(401, 'invalid x-api-key', 'authentication_error');
await novyKomentar('k11', 'Další');
over((await radek('k11')).navrh_pokusu === 0 && new Date((await radek('k11')).navrh_od) > new Date(Date.now() + 50 * 60e3) && (await napojeni()).claude_chyba.includes('neplatí'), 'neplatný klíč: pokus se nepočítá, zkusí se za hodinu', await radek('k11'));
r = await posli({ akce: 'navrh', id: await id('k10') });
over(r.status === 503 && r.d.message.includes('neplatí') && (await radek('k10')).navrhy[0] === PRVNI, 'tlačítko řekne proč a minulé návrhy nechá', r);
pise = VYCHOZI;
modely = [...modely, model('claude-opus-6', 'Claude Opus 6', 'opus', '2027-02-01T00:00:00Z')];
r = await posli({ akce: 'claude', klic: KLIC });
over(r.d.model === 'Claude Opus 6' && (await radek('k11')).navrhy[0] === PRVNI, 'nový Opus se začne používat sám a co čekalo, dostane návrhy', r);
pise = (telo) => (telo.model === 'claude-opus-6' ? chybaClaude(404, 'model: claude-opus-6', 'not_found_error') : VYCHOZI(telo));
await novyKomentar('k12', 'Ještě jeden');
over(doClaude.map((x) => x.model).join() === 'claude-opus-6,claude-opus-5-6' && (await radek('k12')).navrhy, 'když ho klíč ještě nevidí, napíše to předchozí Opus', doClaude.map((x) => x.model));
r = await posli({ akce: 'claude', klic: KLIC });
over(r.d.ok && r.d.model === 'Claude Opus 5.6', 'a stejně se klíč dá i vložit', r);
pise = () => json({ stop_reason: 'refusal', content: [] });
r = await posli({ akce: 'navrh', id: await id('k12') });
over(r.d.navrhy === null && r.d.rada.includes('psát nechtěl'), 'odmítnutí: jen vysvětlení', r);
// v Supabase se návrh píše až po odpovědi (waitUntil), takže oznámení na něj nečeká
const pozadi = [];
globalThis.EdgeRuntime = { waitUntil: (p) => pozadi.push(p) };
let dopis;
pise = (telo) => new Promise((hotovo) => { dopis = () => hotovo(VYCHOZI(telo)); });
r = await novyKomentar('k14', 'Spěchá');
over(r.d.novych === 1 && pozadi.length === 1 && (await oznameni()).at(-1).text === '@ridic_f: Spěchá' && (await radek('k14')).navrhy === null, 'oznámení odejde hned, návrhy se píšou na pozadí', r);
for (let i = 0; i < 200 && !dopis; i += 1) await new Promise((x) => { setTimeout(x, 10); });
over((await radek('k14')).navrh_od !== null, 'appka ví, že Claude zrovna píše');
dopis();
await Promise.all(pozadi);
over((await radek('k14')).navrhy[0] === PRVNI, 'a pak se objeví');
delete globalThis.EdgeRuntime;
pise = VYCHOZI;
r = await posli({ akce: 'claude', klic: null });
over(r.d.ok && await klicVTrezoru() === 0 && !(await napojeni()).claude_model, 'klíč jde odebrat');
over((await posli({ akce: 'navrh', id: await id('k12') })).status === 409, 'bez klíče tlačítko řekne, kam ho vložit');
await novyKomentar('k13', 'Bez klíče');
over(!doClaude.length && (await radek('k13')).navrhy === null && (await radek('k13')).navrh_pokusu === 0, 'bez klíče se stahuje dál, jen bez návrhů');
r = await posli({ akce: 'odpojit' });
over(r.d.ok && !(await napojeni()).pripojeno && (await db.query("select count(*)::int n from vault.secrets where name = 'meta_token'")).rows[0].n === 0, 'odpojení smaže token');
over((await posli({ akce: 'odpovedet', id: await id('k10'), text: 'Ahoj' })).status === 409, 'odpojené neodpovídá');

console.log(`Testy funkce ohlasy: ${ok} v pořádku, ${chyby.length} chyb.`);
if (chyby.length) { console.log(chyby.join('\n')); process.exit(1); }
