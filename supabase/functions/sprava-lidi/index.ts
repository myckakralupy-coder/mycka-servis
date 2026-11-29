// Supabase Edge Function „sprava-lidi“: přidání člověka s dočasným heslem a reset hesla.
// Volá ji jen správce z appky (Více → Správa). Klíč service_role je jen tady na serveru Supabase
// (proměnná SUPABASE_SERVICE_ROLE_KEY ji Supabase dává sám), v appce ani v repozitáři není.
//
// POST { akce: 'pridat', jmeno, email, role, opravneni? }  → { heslo }   (opravneni: zelena | oranzova | cervena)
// POST { akce: 'reset', osoba_id }              → { heslo }

const URL_ = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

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

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return chyba('Čekám POST.', 405);

  // Kdo volá? Jen aktivní správce.
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return chyba('Přihlas se znovu.', 401);
  const ja = await fetch(`${URL_}/auth/v1/user`, { headers: { apikey: SERVICE, Authorization: `Bearer ${token}` } })
    .then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!ja?.id) return chyba('Přihlášení vypršelo, přihlas se znovu.', 401);
  const [osoba] = await rest(`osoba?select=role,aktivni&id=eq.${ja.id}`, 'GET');
  if (!osoba || !osoba.aktivni || osoba.role !== 'spravce') return chyba('Tohle může jen správce.', 403);

  const telo = await req.json().catch(() => null);
  if (!telo || typeof telo !== 'object') return chyba('Čekám JSON.');

  try {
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
      if (!/^[0-9a-f-]{36}$/i.test(id)) return chyba('Neznámý člověk.');
      if (id === ja.id) return chyba('Vlastní heslo si změň přes „Zapomněl jsem heslo“ v Supabase, ne tady.');
      const [o] = await rest(`osoba?select=id&id=eq.${id}`, 'GET');
      if (!o) return chyba('Neznámý člověk.');
      const heslo = docasneHeslo();
      await admin(`users/${id}`, 'PUT', { password: heslo });
      await rest(`osoba?id=eq.${id}`, 'PATCH', { heslo_zmeneno: false });
      return odpoved({ heslo });
    }

    return chyba('Neznámá akce.');
  } catch (e) {
    return chyba(String((e as Error).message || e), 500);
  }
});
