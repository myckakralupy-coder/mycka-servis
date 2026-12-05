// Supabase Edge Function „panel-bot“: schránka pro bota tržeb (Michal 30. 11. 2026).
// Bot koncem měsíce pošle screenshot obrazovky panelu Ehrle (Ekonomika → TOTAL, záložky CASH CZK a CREDIT CARD).
// Skript scripts/panel_bot.mjs (GitHub Actions) obrázky přečte a pošle čísla zpátky; jistý výsledek se zapíše
// rovnou do Počítadel, nejistý čeká na Michala ke kontrole (v appce vedle obrázku). Obrázek zůstane u zápisu.
//
// Přihlášení: klíč bota (Správa → Nastavení → 🤖 Bot tržeb) v hlavičce „Authorization: Bearer mkb_…“.
// V databázi je jen jeho otisk (sha256), samotný klíč appka ukáže jen jednou při vytvoření.
//
// POST multipart/form-data: obrazek (1–4 soubory PNG/JPEG/WebP, každý do 8 MB), cas? (ISO, kdy obrazovka čísla ukazovala)
//                                                       → { ok, id, stav: 'ceka' }
// POST JSON { akce: 'test' }                            → { ok }   jen ověří klíč
// POST JSON { akce: 'pocet' }                           → { ceka } kolik obrázků čeká na přečtení
// POST JSON { akce: 'ke_cteni' }                        → { polozky: [{ id, cas, obrazky: [dočasný odkaz] }] }
// POST JSON { akce: 'vysledek', id, spojit?, hodnoty, reset?, nejiste?, zpravy?, jiste } → { ok, stav, odecet_id?, spojeno? }
//   spojit = další položky, které skript četl spolu s touhle (bot poslal záložky CASH a CREDIT CARD zvlášť ve stejnou
//   chvíli): jejich obrázky přejdou k téhle položce (nejvýš 4) a samy ze schránky zmizí – zápis je jeden.
//
// Robot panelu s příkazy (db/029, Michal 5. 12.): multipart s polem „akce“ a číslem běhu „beh“ (běh musí právě běžet):
//   akce=snimek      obrazek             → snímek obrazovky panelu pro appku (Servis → Panel myčky), jen správce ho vidí
//   akce=motohodiny  obrazek, hodnoty    → motohodiny všech boxů ({"box1": 2572, …}) + fotka obrazovky OPH k odečtu;
//                                           zapíše a ohlídá je databáze (robot_motohodiny)
//   akce=diagnostika obrazek (1–3)       → co robot viděl, když něco nevyšlo (u běhu v appce, jen správce)
//   akce=kontrola    vysledek, obrazek?  → kontrola chyb na přehledu SYSTEMS – GEN (Michal 5. 12. večer): co na panelu
//                                           svítí červeně ({"prehled": true, "chyby": [{x, y, w, h, nazev, text}], …});
//                                           obrázek (se zvýrazněnými chybami) jen když něco svítí – do složky panel/,
//                                           kterou vidí celý tým. Chyby si pohlídá a upozornění rozešle databáze
//                                           (robot_kontrola), MOTOVLOD přeskočí i ona.

const URL_ = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KLIC = /^mkb_[0-9a-f]{64}$/;
const MAX_VELIKOST = 8 * 1024 * 1024;
const MAX_CEKA = 10;      // nepřečtených najednou nejvýš tolik (kdyby klíč unikl, víc toho nenadělá)
const MAX_ZA_DEN = 30;
const PLATBY = ['cash', 'karta'];
const OBDOBI = ['h24', 'tyden', 'mesic', 'rok', 'celkem'];

// Bot může běžet i v prohlížeči (třeba rozšíření, které screenshot pořídí) – proto CORS.
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-bot-klic, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const odpoved = (telo: unknown, status = 200) =>
  new Response(JSON.stringify(telo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const chyba = (zprava: string, status = 400) => odpoved({ message: zprava }, status);

async function rest(cesta: string, metoda = 'GET', telo?: unknown) {
  const r = await fetch(`${URL_}/rest/v1/${cesta}`, {
    method: metoda,
    headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: telo === undefined ? undefined : JSON.stringify(telo),
  });
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error(d?.message || `Chyba databáze ${r.status}`);
  return d;
}

async function sha256(text: string) {
  const b = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

// Stejně dlouhé řetězce porovná vždy celé (z doby odpovědi nejde hádat, kolik znaků sedí).
function stejne(a: string, b: string) {
  if (a.length !== b.length) return false;
  let rozdil = 0;
  for (let i = 0; i < a.length; i += 1) rozdil |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return rozdil === 0;
}

async function overKlic(req: Request) {
  // Klíč bez okolních mezer, uvozovek a nadbytečného „Bearer“ (častá chyba při vkládání).
  const cisty = (t: string | null) => String(t || '').trim().replace(/^(bearer\s+)+/i, '').replace(/^["']|["']$/g, '').trim();
  const k = cisty(req.headers.get('Authorization')) || cisty(req.headers.get('x-bot-klic'));
  if (!KLIC.test(k)) return false;
  const [ulozeny] = await rest('bot_klic?select=hash&id=eq.panel');
  return Boolean(ulozeny?.hash) && stejne(await sha256(k), ulozeny.hash);
}

// Typ obrázku podle prvních bajtů (na příponě ani hlavičce od bota nezáleží).
function typObrazku(b: Uint8Array): [string, string] | null {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return ['image/png', 'png'];
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return ['image/jpeg', 'jpg'];
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return ['image/webp', 'webp'];
  return null;
}

const vPraze = (d: Date) => new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Prague', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
}).format(d).replace(' ', '-').replace(/:/g, '');

// ---------- Robot panelu: snímek, motohodiny a co viděl při chybě ----------
const SLOZKA_ROBOTA: Record<string, string> = {
  snimek: 'spravce/panel/snimek', diagnostika: 'spravce/panel/robot', motohodiny: 'motohodiny', kontrola: 'panel/chyby',
};
const DRZET_SNIMKU = 10;   // obrázky robota ve složce správce: jen u posledních 10 běhů (a vždy poslední snímek), starší se smažou
const DRZET_KONTROL = 48;  // obrázky chyb z kontrol: posledních 48 kontrol (den po půlhodinách) a ty u chyb v appce

async function smazObrazky(cesty: string[]) {
  if (!cesty.length) return;
  await fetch(`${URL_}/storage/v1/object/fotky`, {
    method: 'DELETE', headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prefixes: cesty }),
  }).catch(() => {});
}

async function prijmiOdRobota(akce: string, form: FormData) {
  const slozka = SLOZKA_ROBOTA[akce];
  if (!slozka) return chyba('Neznámá akce robota.');
  const beh = String(form.get('beh') || '').trim();
  if (!UUID.test(beh)) return chyba('Chybí číslo běhu robota (pole „beh“).');
  const [b] = await rest(`robot_beh?select=id,prikaz,stav&id=eq.${beh}`);
  if (!b || !['ceka', 'bezi'].includes(b.stav)) return chyba('Takový běh robota není (nebo už skončil).', 404);
  if (akce !== 'diagnostika' && b.prikaz !== akce) return chyba('Tenhle běh robota dělá něco jiného.');
  const soubory = form.getAll('obrazek').filter((v): v is File => v instanceof File && v.size > 0);
  if (akce === 'kontrola' ? soubory.length > 1 : !soubory.length || soubory.length > 3) {
    return chyba(akce === 'kontrola' ? 'Ke kontrole nejvýš 1 obrázek.' : 'Čekám 1–3 obrázky (pole „obrazek“).');
  }
  if (soubory.some((f) => f.size > MAX_VELIKOST)) return chyba('Obrázek je větší než 8 MB.', 413);
  let hodnoty: unknown = null;
  if (akce === 'motohodiny') {
    try { hodnoty = JSON.parse(String(form.get('hodnoty') || '')); } catch { hodnoty = null; }
    if (!hodnoty || typeof hodnoty !== 'object' || Array.isArray(hodnoty)) return chyba('Chybí motohodiny (pole „hodnoty“ jako JSON).');
  }
  let kontrola: unknown = null;
  if (akce === 'kontrola') {
    const text = String(form.get('vysledek') || '');
    if (text.length > 20000) return chyba('Výsledek kontroly je moc dlouhý.');
    try { kontrola = JSON.parse(text); } catch { kontrola = null; }
    if (!kontrola || typeof kontrola !== 'object' || Array.isArray(kontrola)) return chyba('Chybí výsledek kontroly (pole „vysledek“ jako JSON).');
  }
  const obrazky: [Uint8Array, [string, string]][] = [];
  for (let i = 0; i < soubory.length; i += 1) {
    const data = new Uint8Array(await soubory[i].arrayBuffer());
    const typ = typObrazku(data);
    if (!typ) return chyba(`Soubor ${i + 1} není obrázek PNG, JPEG ani WebP.`);
    obrazky.push([data, typ]);
  }
  const ted = new Date();
  const zaklad = `${slozka}/${akce === 'motohodiny' ? 'robot-' : ''}${vPraze(ted)}-${crypto.randomUUID().slice(0, 6)}`;
  const cesty: string[] = [];
  try {
    for (const [i, [data, typ]] of obrazky.entries()) {
      const cesta = `${zaklad}${obrazky.length > 1 ? `-${i + 1}` : ''}.${typ[1]}`;
      const r = await fetch(`${URL_}/storage/v1/object/fotky/${cesta}`, {
        method: 'POST', headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': typ[0], 'x-upsert': 'false' }, body: data,
      });
      if (!r.ok) throw new Error(`Obrázek se nepodařilo uložit (${r.status}).`);
      cesty.push(cesta);
    }
    await rest('bot_klic?id=eq.panel', 'PATCH', { naposledy: ted.toISOString() });
    if (akce === 'motohodiny') {
      const v = await rest('rpc/robot_motohodiny', 'POST', { p_beh: beh, p_hodnoty: hodnoty, p_fotka: cesty[0] });
      return odpoved({ ok: true, ...v, obrazky: cesty });
    }
    if (akce === 'kontrola') {
      const v = await rest('rpc/robot_kontrola', 'POST', { p_beh: beh, p_vysledek: kontrola, p_fotka: cesty[0] || null });
      await uklidKontrol().catch(() => {});
      return odpoved({ ok: true, ...v, obrazky: cesty });
    }
    await rest(`robot_beh?id=eq.${beh}`, 'PATCH', { obrazky: cesty, zmeneno: ted.toISOString() });
  } catch (e) {
    await smazObrazky(cesty);
    throw e;
  }
  // úklid: obrázky robota ve složce správce jen u posledních běhů (motohodiny zůstávají u odečtu, poslední snímek
  // přehledu taky – ať ho nevytlačí obrázky z nepovedených kontrol)
  const behy = await rest('robot_beh?select=id,prikaz,obrazky&order=spusteno.desc&limit=200').catch(() => []);
  const sObrazky = (behy as { id: string; prikaz: string; obrazky: string[] }[]).filter((x) => (x.obrazky || []).some((c) => c.startsWith('spravce/panel/')));
  const posledniSnimek = sObrazky.find((x) => x.prikaz === 'snimek')?.id;
  for (const x of sObrazky.slice(DRZET_SNIMKU).filter((y) => y.id !== posledniSnimek)) {
    await smazObrazky(x.obrazky.filter((c) => c.startsWith('spravce/panel/')));
    await rest(`robot_beh?id=eq.${x.id}`, 'PATCH', { obrazky: x.obrazky.filter((c) => !c.startsWith('spravce/panel/')) }).catch(() => {});
  }
  return odpoved({ ok: true, obrazky: cesty });
}

// Obrázky chyb z kontrol: jen u posledních kontrol a u chyb, které appka ukazuje (panel_chyba.fotka).
async function uklidKontrol() {
  const stare = await rest(`robot_beh?select=id,obrazky&prikaz=eq.kontrola&order=spusteno.desc&offset=${DRZET_KONTROL}&limit=200`);
  const pryc = (stare as { id: string; obrazky: string[] }[]).filter((x) => (x.obrazky || []).some((c) => c.startsWith('panel/')));
  if (!pryc.length) return;
  const drzet = new Set((await rest('panel_chyba?select=fotka&fotka=not.is.null&limit=1000') as { fotka: string }[]).map((x) => x.fotka));
  for (const x of pryc) {
    const smazat = x.obrazky.filter((c) => c.startsWith('panel/') && !drzet.has(c));
    if (!smazat.length) continue;
    await smazObrazky(smazat);
    await rest(`robot_beh?id=eq.${x.id}`, 'PATCH', { obrazky: x.obrazky.filter((c) => !smazat.includes(c)) });
  }
}

async function prijmi(req: Request) {
  const form = await req.formData().catch(() => null);
  if (!form) return chyba('Čekám multipart/form-data s obrázkem (pole „obrazek“).');
  const akce = String(form.get('akce') || '').trim();
  if (akce) return await prijmiOdRobota(akce, form);
  const soubory = [...form.values()].filter((v): v is File => v instanceof File && v.size > 0);
  if (!soubory.length) return chyba('Chybí obrázek (pole „obrazek“).');
  if (soubory.length > 4) return chyba('Nejvýš 4 obrázky najednou.');
  if (soubory.some((f) => f.size > MAX_VELIKOST)) return chyba('Obrázek je větší než 8 MB.', 413);
  const ted = new Date();
  let cas = ted;
  const casText = String(form.get('cas') || '').trim();
  if (casText) {
    const t = new Date(casText);
    if (Number.isNaN(t.getTime()) || Math.abs(t.getTime() - ted.getTime()) > 3 * 864e5) return chyba('Čas „cas“ musí být platný a nejvýš 3 dny od teď (ISO 8601).');
    cas = t;
  }
  // Nejdřív všechny obrázky zkontrolovat, ať se nic neuloží napůl.
  const obrazky: [Uint8Array, [string, string]][] = [];
  for (let i = 0; i < soubory.length; i += 1) {
    const data = new Uint8Array(await soubory[i].arrayBuffer());
    const typ = typObrazku(data);
    if (!typ) return chyba(`Soubor ${i + 1} není obrázek PNG, JPEG ani WebP.`);
    obrazky.push([data, typ]);
  }
  const ceka = await rest('panel_bot?select=id&stav=eq.ceka');
  if (ceka.length >= MAX_CEKA) return chyba('Ve schránce čeká moc nepřečtených obrázků. Zkus to později.', 429);
  const dnes = await rest(`panel_bot?select=id&prijato=gte.${new Date(ted.getTime() - 864e5).toISOString()}`);
  if (dnes.length >= MAX_ZA_DEN) return chyba('Za posledních 24 hodin už přišlo moc obrázků.', 429);

  const zaklad = `spravce/panel/bot/${vPraze(ted)}-${crypto.randomUUID().slice(0, 6)}`;
  const cesty: string[] = [];
  try {
    for (const [i, [data, typ]] of obrazky.entries()) {
      const cesta = `${zaklad}-${i + 1}.${typ[1]}`;
      const r = await fetch(`${URL_}/storage/v1/object/fotky/${cesta}`, {
        method: 'POST', headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': typ[0], 'x-upsert': 'false' }, body: data,
      });
      if (!r.ok) throw new Error(`Obrázek se nepodařilo uložit (${r.status}).`);
      cesty.push(cesta);
    }
    const [radek] = await rest('panel_bot', 'POST', { cas: cas.toISOString(), obrazky: cesty });
    await rest('bot_klic?id=eq.panel', 'PATCH', { naposledy: ted.toISOString() });
    return odpoved({ ok: true, id: radek.id, stav: 'ceka', zprava: 'Přijato. Skript obrázek přečte a zapíše do Počítadel.' });
  } catch (e) {
    if (cesty.length) {
      await fetch(`${URL_}/storage/v1/object/fotky`, {
        method: 'DELETE', headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefixes: cesty }),
      }).catch(() => {});
    }
    throw e;
  }
}

async function keCteni() {
  const radky = await rest('panel_bot?select=id,cas,obrazky&stav=eq.ceka&order=prijato&limit=10');
  const polozky = [];
  for (const r of radky) {
    const obrazky = [];
    for (const cesta of r.obrazky) {
      const s = await fetch(`${URL_}/storage/v1/object/sign/fotky/${cesta}`, {
        method: 'POST', headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ expiresIn: 3600 }),
      }).then((x) => x.json()).catch(() => null);
      if (s?.signedURL) obrazky.push(`${URL_}/storage/v1${s.signedURL}`);
    }
    polozky.push({ id: r.id, cas: r.cas, obrazky });
  }
  return odpoved({ polozky });
}

// Čísla od skriptu: jen celé koruny u známých počítadel (nic jiného se do databáze nedostane).
function cistaCisla(hodnoty: unknown) {
  const out: Record<string, Record<string, number>> = {};
  if (!hodnoty || typeof hodnoty !== 'object') return out;
  for (const p of PLATBY) {
    const x = (hodnoty as Record<string, Record<string, unknown>>)[p];
    if (!x || typeof x !== 'object') continue;
    const y: Record<string, number> = {};
    for (const o of OBDOBI) {
      const n = x[o];
      if (Number.isInteger(n) && (n as number) >= 0 && (n as number) < 1e10) y[o] = n as number;
    }
    if (Object.keys(y).length) out[p] = y;
  }
  return out;
}

async function vysledek(telo: Record<string, unknown>) {
  const id = String(telo.id || '');
  if (!UUID.test(id)) return chyba('Neznámá položka.');
  const [r] = await rest(`panel_bot?select=*&id=eq.${id}`);
  if (!r) return chyba('Položka už není.', 404);
  if (r.stav !== 'ceka') return odpoved({ ok: true, stav: r.stav, odecet_id: r.odecet_id }); // už vyřízená (skript běžel dvakrát)
  // Položky čtené spolu s touhle: jen čekající, obrázků dohromady nejvýš 4.
  const spojit = (Array.isArray(telo.spojit) ? telo.spojit : []).map(String).filter((x) => UUID.test(x) && x !== id).slice(0, 3);
  const dalsi = spojit.length ? await rest(`panel_bot?select=id,obrazky,stav&stav=eq.ceka&id=in.(${spojit.join(',')})`) : [];
  const obrazky: string[] = [...r.obrazky];
  const pripojene: string[] = [];
  for (const x of dalsi) {
    if (obrazky.length + x.obrazky.length > 4) continue;
    obrazky.push(...x.obrazky);
    pripojene.push(x.id);
  }
  const hodnoty = cistaCisla(telo.hodnoty);
  const resetT = telo.reset ? new Date(String(telo.reset)) : null;
  const reset = resetT && !Number.isNaN(resetT.getTime()) ? resetT.toISOString() : null;
  const nejiste = (Array.isArray(telo.nejiste) ? telo.nejiste : []).map(String).filter((x) => /^(cash|karta)\.(h24|tyden|mesic|rok|celkem)$/.test(x));
  const zpravy = (Array.isArray(telo.zpravy) ? telo.zpravy : []).map((x) => String(x).slice(0, 200)).slice(0, 8);
  const ted = new Date().toISOString();
  const vysl = { hodnoty, reset, nejiste, zpravy };
  const uplne = PLATBY.every((p) => hodnoty[p] && OBDOBI.every((o) => hodnoty[p][o] != null));
  // Připojené položky zmizí ze schránky až po zápisu téhle (jejich obrázky už má tahle položka).
  const uklid = async () => {
    if (pripojene.length) await rest(`panel_bot?id=in.(${pripojene.join(',')})&stav=eq.ceka`, 'DELETE');
  };
  if (telo.jiste === true && uplne && !nejiste.length) {
    const [odecet] = await rest('panel_odecet', 'POST', {
      cas: r.cas, hodnoty, reset, poznamka: '🤖 Obrazovka panelu od bota', fotky: obrazky,
    });
    await rest(`panel_bot?id=eq.${id}`, 'PATCH', { stav: 'precteno', vysledek: vysl, odecet_id: odecet.id, vyrizeno: ted, pokusu: r.pokusu + 1, obrazky });
    await uklid();
    return odpoved({ ok: true, stav: 'precteno', odecet_id: odecet.id, spojeno: pripojene.length });
  }
  const stav = Object.keys(hodnoty).length ? 'zkontrolovat' : 'chyba';
  await rest(`panel_bot?id=eq.${id}`, 'PATCH', {
    stav, vysledek: vysl, pokusu: r.pokusu + 1, obrazky,
    zprava: zpravy.join(' ') || (stav === 'chyba' ? 'Čísla se z obrázku přečíst nepodařilo.' : 'Některá čísla je potřeba zkontrolovat.'),
  });
  await uklid();
  return odpoved({ ok: true, stav, spojeno: pripojene.length });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return chyba('Čekám POST.', 405);
  try {
    if (!await overKlic(req)) return chyba('Neplatný klíč bota.', 401);
    const typ = req.headers.get('content-type') || '';
    if (typ.startsWith('multipart/form-data')) return await prijmi(req);
    const telo = await req.json().catch(() => null);
    if (!telo || typeof telo !== 'object') return chyba('Čekám obrázek (multipart/form-data) nebo JSON s akcí.');
    if (telo.akce === 'test') return odpoved({ ok: true });
    if (telo.akce === 'pocet') return odpoved({ ceka: (await rest('panel_bot?select=id&stav=eq.ceka')).length });
    if (telo.akce === 'ke_cteni') return await keCteni();
    if (telo.akce === 'vysledek') return await vysledek(telo);
    return chyba('Neznámá akce.');
  } catch (e) {
    return chyba(String((e as Error).message || e), 500);
  }
});
