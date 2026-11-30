// Supabase Edge Function „sprava-lidi“: lidé a přístupy do appky.
// Klíč service_role je jen tady na serveru Supabase (proměnnou SUPABASE_SERVICE_ROLE_KEY dává Supabase sám),
// v appce ani v repozitáři není.
//
// Bez přihlášení (univerzální tlačítko „Požádat o přístup“ v appce):
// POST { akce: 'zadost', jmeno, email, heslo, poznamka? }  → { ok, kod }   člověk si zvolí vlastní heslo, čeká na schválení
// POST { akce: 'brigada', jmeno, poznamka?, do_kdy? }      → { ok, kod, relace }   brigáda bez hesla: účet je jen tenhle telefon;
//      do_kdy = den 'YYYY-MM-DD', do kdy tam bude (předvyplní schválení), nejdéle rok dopředu
// Jen správce (Více → Správa):
// POST { akce: 'pridat', jmeno, email, role, opravneni? }  → { heslo }   (opravneni: zelena | oranzova | cervena)
// POST { akce: 'reset', osoba_id }                          → { heslo }
// POST { akce: 'schvalit', zadost_id, role, oblasti?, platnost_do?, opravneni? } → { ok }
//      role: nahled (jen čte vybrané oblasti) | brigada | zamestnanec; platnost_do: ISO čas nebo nic (bez omezení);
//      žádost brigády jde schválit jen jako brigádu a vždy s koncem platnosti
// POST { akce: 'zamitnout', zadost_id }                     → { ok }   smaže žádost i přihlášení žadatele

const URL_ = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const OBLASTI = ['servis', 'provoz', 'rutina', 'kalendar', 'sklad', 'navody', 'trzby'];
// Čekajících žádostí najednou nejvýš tolik: kdyby odkaz našel někdo cizí, víc účtů nenadělá.
const MAX_ZADOSTI = 20;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const odpoved = (telo: unknown, status = 200) =>
  new Response(JSON.stringify(telo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const chyba = (zprava: string, status = 400) => odpoved({ message: zprava }, status);

// Dočasné heslo, které jde přečíst a opsat: bez 0/O, 1/l/I.
function docasneHeslo(): string {
  const znaky = 'abcdefghijkmnpqrstuvwxyz23456789';
  const bajty = crypto.getRandomValues(new Uint8Array(10));
  const s = [...bajty].map((b) => znaky[b % znaky.length]).join('');
  return `${s.slice(0, 5)}-${s.slice(5)}`;
}

// Kontrolní kód žádosti (např. K7M-42Q): žadatel ho ukáže nebo nadiktuje správci, ať ví, že žádost je opravdu od něj.
function kodZadosti(): string {
  const znaky = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const s = [...crypto.getRandomValues(new Uint8Array(6))].map((b) => znaky[b % znaky.length]).join('');
  return `${s.slice(0, 3)}-${s.slice(3)}`;
}

async function admin(cesta: string, metoda: string, telo?: unknown) {
  const r = await fetch(`${URL_}/auth/v1/admin/${cesta}`, {
    method: metoda,
    headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' },
    body: telo === undefined ? undefined : JSON.stringify(telo),
  });
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error(d?.msg || d?.message || d?.error_description || `Chyba ${r.status}`);
  return d;
}

async function rest(cesta: string, metoda: string, telo?: unknown, token = SERVICE) {
  const r = await fetch(`${URL_}/rest/v1/${cesta}`, {
    method: metoda,
    headers: {
      apikey: SERVICE, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Prefer: 'return=representation',
    },
    body: telo === undefined ? undefined : JSON.stringify(telo),
  });
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error(d?.message || `Chyba ${r.status}`);
  return d;
}

// Žádost o přístup bez přihlášení. Účet vznikne hned s heslem, které si člověk zvolil, ale do appky se dostane,
// až ho správce schválí (bez řádku v „osoba“ mu databáze neukáže nic kromě vlastní žádosti).
async function zadost(telo: Record<string, unknown>) {
  const jmeno = String(telo.jmeno || '').trim().slice(0, 60);
  const email = String(telo.email || '').trim().toLowerCase();
  const heslo = String(telo.heslo || '');
  const poznamka = String(telo.poznamka || '').trim().slice(0, 300) || null;
  if (!jmeno || email.length > 254 || !/^\S+@\S+\.\S+$/.test(email)) return chyba('Vyplň jméno a platný e-mail.');
  if (heslo.length < 8 || heslo.length > 72) return chyba('Heslo musí mít aspoň 8 znaků.');
  const cekajici = await rest('zadost?select=id', 'GET');
  if (cekajici.length >= MAX_ZADOSTI) return chyba('Teď nejde poslat další žádost. Ozvi se Michalovi.', 429);
  let uzivatel;
  try {
    uzivatel = await admin('users', 'POST', { email, password: heslo, email_confirm: true, user_metadata: { jmeno, zadost: true } });
  } catch (e) {
    const zprava = String((e as Error).message);
    if (/already|registered|exists/i.test(zprava)) return chyba('S tímhle e-mailem už účet nebo žádost je. Zkus se přihlásit, nebo napiš Michalovi.');
    if (/password/i.test(zprava)) return chyba('Heslo je moc slabé, zkus delší.');
    throw e;
  }
  const kod = kodZadosti();
  try {
    await rest('zadost', 'POST', { id: uzivatel.id, jmeno, email, poznamka, typ: 'ucet', kod });
  } catch (e) {
    await admin(`users/${uzivatel.id}`, 'DELETE').catch(() => {});
    throw e;
  }
  return odpoved({ ok: true, kod });
}

// Den v Praze ('YYYY-MM-DD') za tolik dní od dneška.
const denVPraze = (dni = 0) => new Date(Date.now() + dni * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' });

// Do kdy chce být brigádník na brigádě: platné datum od dneška nejvýš rok dopředu, jinak nic (rozhodne správce).
function doKdy(hodnota: unknown): string | null {
  const den = String(hodnota || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(den)) return null;
  const t = new Date(`${den}T12:00:00Z`);
  if (Number.isNaN(t.getTime()) || t.toISOString().slice(0, 10) !== den) return null;
  return den >= denVPraze() && den <= denVPraze(366) ? den : null;
}

// Brigáda bez hesla: přihlášení vznikne jen pro tenhle telefon (e-mail ani heslo nikdo nezná a nikam se neposílají),
// telefon ho dostane rovnou a čeká, až správce žádost schválí. Když si brigádník telefon vymaže, požádá znovu.
async function brigada(telo: Record<string, unknown>) {
  const jmeno = String(telo.jmeno || '').trim().slice(0, 60);
  const poznamka = String(telo.poznamka || '').trim().slice(0, 300) || null;
  if (jmeno.length < 2) return chyba('Napiš své jméno a příjmení.');
  const cekajici = await rest('zadost?select=id', 'GET');
  if (cekajici.length >= MAX_ZADOSTI) return chyba('Teď nejde poslat další žádost. Ozvi se Michalovi.', 429);
  const email = `brigada-${crypto.randomUUID()}@brigada.myckakralupy.cz`;
  const heslo = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const uzivatel = await admin('users', 'POST', { email, password: heslo, email_confirm: true, user_metadata: { jmeno, brigada: true } });
  const kod = kodZadosti();
  try {
    await rest('zadost', 'POST', { id: uzivatel.id, jmeno, email: null, poznamka, typ: 'brigada', kod, do_kdy: doKdy(telo.do_kdy) });
    const r = await fetch(`${URL_}/auth/v1/token?grant_type=password`, {
      method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: heslo }),
    });
    const relace = await r.json().catch(() => null);
    if (!r.ok || !relace?.access_token) throw new Error('Přihlášení telefonu se nepovedlo, zkus to znovu.');
    return odpoved({ ok: true, kod, relace });
  } catch (e) {
    await admin(`users/${uzivatel.id}`, 'DELETE').catch(() => {});
    throw e;
  }
}

// Práva ze schválení: role, oblasti (jen nahlížející, aspoň jedna), platnost (v budoucnu, nebo bez omezení).
function prava(telo: Record<string, unknown>) {
  const role = ['zamestnanec', 'nahled', 'brigada'].includes(String(telo.role)) ? String(telo.role) : null;
  if (!role) return 'Vyber, jestli bude jen nahlížet, na brigádě, nebo zaměstnanec.';
  const oblasti = role === 'nahled'
    ? [...new Set((Array.isArray(telo.oblasti) ? telo.oblasti : []).map(String))].filter((o) => OBLASTI.includes(o)) : [];
  if (role === 'nahled' && !oblasti.length) return 'Vyber aspoň jednu oblast, kterou uvidí.';
  let platnost_do = null;
  if (telo.platnost_do) {
    const t = Date.parse(String(telo.platnost_do));
    if (!Number.isFinite(t) || t <= Date.now()) return 'Platnost musí skončit v budoucnu.';
    platnost_do = new Date(t).toISOString();
  }
  if (role === 'brigada' && !platnost_do) return 'U brigády nastav, do kdy přístup platí.';
  const opravneni = role === 'zamestnanec' && ['zelena', 'oranzova', 'cervena'].includes(String(telo.opravneni))
    ? String(telo.opravneni) : 'zelena';
  return { role, oblasti, platnost_do, opravneni };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return chyba('Čekám POST.', 405);
  const telo = await req.json().catch(() => null);
  if (!telo || typeof telo !== 'object') return chyba('Čekám JSON.');

  try {
    if (telo.akce === 'zadost') return await zadost(telo);
    if (telo.akce === 'brigada') return await brigada(telo);

    // Ostatní jen aktivní správce.
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    if (!token) return chyba('Přihlas se znovu.', 401);
    const ja = await fetch(`${URL_}/auth/v1/user`, { headers: { apikey: SERVICE, Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (!ja?.id) return chyba('Přihlášení vypršelo, přihlas se znovu.', 401);
    const [osoba] = await rest(`osoba?select=role,aktivni&id=eq.${ja.id}`, 'GET');
    if (!osoba || !osoba.aktivni || osoba.role !== 'spravce') return chyba('Tohle může jen správce.', 403);

    if (telo.akce === 'pridat') {
      const jmeno = String(telo.jmeno || '').trim().slice(0, 60);
      const email = String(telo.email || '').trim().toLowerCase();
      const role = telo.role === 'spravce' ? 'spravce' : 'zamestnanec';
      // Náročnost servisních úkonů, které smí dělat (správce smí vždy vše).
      const opravneni = role === 'spravce' ? 'cervena'
        : ['zelena', 'oranzova', 'cervena'].includes(telo.opravneni) ? telo.opravneni : 'zelena';
      if (!jmeno || !/^\S+@\S+\.\S+$/.test(email)) return chyba('Vyplň jméno a platný e-mail.');
      const heslo = docasneHeslo();
      let uzivatel;
      try {
        uzivatel = await admin('users', 'POST', { email, password: heslo, email_confirm: true, user_metadata: { jmeno } });
      } catch (e) {
        if (/already|registered|exists/i.test(String((e as Error).message))) return chyba('Účet s tímhle e-mailem už existuje.');
        throw e;
      }
      try {
        await rest('osoba', 'POST', { id: uzivatel.id, jmeno, email, role, opravneni, aktivni: true, heslo_zmeneno: false });
      } catch (e) {
        await admin(`users/${uzivatel.id}`, 'DELETE').catch(() => {});
        throw e;
      }
      return odpoved({ heslo });
    }

    if (telo.akce === 'reset') {
      const id = String(telo.osoba_id || '');
      if (!UUID.test(id)) return chyba('Neznámý člověk.');
      if (id === ja.id) return chyba('Vlastní heslo si změň přes „Zapomněl jsem heslo“ v Supabase, ne tady.');
      const [o] = await rest(`osoba?select=id,email&id=eq.${id}`, 'GET');
      if (!o) return chyba('Neznámý člověk.');
      if (!o.email) return chyba('Brigádník bez hesla heslo nemá. Když přijde o přístup, požádá znovu ze svého telefonu.');
      const heslo = docasneHeslo();
      await admin(`users/${id}`, 'PUT', { password: heslo });
      await rest(`osoba?id=eq.${id}`, 'PATCH', { heslo_zmeneno: false });
      return odpoved({ heslo });
    }

    if (telo.akce === 'schvalit') {
      const id = String(telo.zadost_id || '');
      if (!UUID.test(id)) return chyba('Neznámá žádost.');
      const [z] = await rest(`zadost?select=*&id=eq.${id}`, 'GET');
      if (!z) return chyba('Žádost už není – možná ji mezitím někdo vyřídil.');
      const p = prava(z.typ === 'brigada' ? { ...telo, role: 'brigada' } : telo);
      if (typeof p === 'string') return chyba(p);
      // Heslo si zvolil sám, takže ho při prvním přihlášení měnit nemusí.
      await rest('osoba', 'POST', { id, jmeno: z.jmeno, email: z.email, ...p, aktivni: true, heslo_zmeneno: true });
      await rest(`zadost?id=eq.${id}`, 'DELETE');
      return odpoved({ ok: true });
    }

    if (telo.akce === 'zamitnout') {
      const id = String(telo.zadost_id || '');
      if (!UUID.test(id)) return chyba('Neznámá žádost.');
      const [z] = await rest(`zadost?select=id&id=eq.${id}`, 'GET');
      if (!z) return chyba('Žádost už není – možná ji mezitím někdo vyřídil.');
      const [o] = await rest(`osoba?select=id&id=eq.${id}`, 'GET');
      if (o) await rest(`zadost?id=eq.${id}`, 'DELETE'); // už je v appce: smaže se jen žádost
      else await admin(`users/${id}`, 'DELETE');          // přihlášení i žádost (on delete cascade)
      return odpoved({ ok: true });
    }

    return chyba('Neznámá akce.');
  } catch (e) {
    return chyba(String((e as Error).message || e), 500);
  }
});
