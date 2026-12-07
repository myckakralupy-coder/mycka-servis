// Minimální klient pro Supabase (přihlášení, REST, RPC, úložiště fotek) bez knihoven.

const KLIC_RELACE = 'mycka.relace';

export class ChybaSite extends Error {
  constructor() { super('Není signál. Zkus to za chvíli.'); this.name = 'ChybaSite'; }
}
export class ChybaApi extends Error {
  constructor(zprava, status, kod) { super(zprava); this.name = 'ChybaApi'; this.status = status; this.kod = kod; }
}

const PREKLADY = [
  [/invalid login credentials/i, 'Špatný e-mail nebo heslo.'],
  [/email not confirmed/i, 'E-mail ještě není potvrzený. Ozvi se Michalovi.'],
  [/password should be at least/i, 'Heslo musí mít aspoň 6 znaků.'],
  [/new password should be different/i, 'Nové heslo musí být jiné než to současné.'],
  [/reauthentication/i, 'Kvůli bezpečnosti se odhlas, znovu přihlas a pak heslo změň.'],
  [/row-level security|permission denied/i, 'Na tohle nemáš oprávnění.'],
  [/jwt expired/i, 'Přihlášení vypršelo, přihlas se znovu.'],
  [/odstavka_jedna_aktivni/i, 'Tohle zařízení už je mimo provoz.'],
];
function prelozit(zprava) {
  for (const [re, cz] of PREKLADY) if (re.test(zprava)) return cz;
  return zprava;
}

function nactiRelaci() {
  try { return JSON.parse(localStorage.getItem(KLIC_RELACE)) || null; } catch { return null; }
}
function ulozRelaci(r) {
  try { if (r) localStorage.setItem(KLIC_RELACE, JSON.stringify(r)); else localStorage.removeItem(KLIC_RELACE); } catch { /* soukromý režim */ }
}

export function klient(url, klic) {
  let relace = nactiRelaci();

  async function fetchSit(adresa, moznosti) {
    try {
      return await fetch(adresa, moznosti);
    } catch {
      throw new ChybaSite();
    }
  }

  async function vysledek(res) {
    const text = await res.text();
    let telo = null;
    try { telo = text ? JSON.parse(text) : null; } catch { telo = text; }
    if (!res.ok) {
      const zprava = telo?.message || telo?.msg || telo?.error_description || telo?.error || `Chyba ${res.status}`;
      throw new ChybaApi(prelozit(String(zprava)), res.status, telo?.code || telo?.error_code);
    }
    return telo;
  }

  async function auth(cesta, telo, token) {
    const res = await fetchSit(`${url}/auth/v1/${cesta}`, {
      method: cesta === 'user' ? 'PUT' : 'POST',
      headers: { apikey: klic, 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(telo),
    });
    return vysledek(res);
  }

  function nastavRelaci(data) {
    relace = {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: data.expires_at || Math.floor(Date.now() / 1000) + (data.expires_in || 3600),
      user: data.user ? { id: data.user.id, email: data.user.email } : relace?.user,
    };
    ulozRelaci(relace);
  }

  let obnova = null;
  async function token() {
    if (!relace) return null;
    if (relace.expires_at - 60 > Date.now() / 1000) return relace.access_token;
    if (!obnova) {
      obnova = auth('token?grant_type=refresh_token', { refresh_token: relace.refresh_token })
        .then(nastavRelaci)
        .catch((e) => {
          if (e instanceof ChybaApi) { relace = null; ulozRelaci(null); }
          throw e;
        })
        .finally(() => { obnova = null; });
    }
    await obnova;
    return relace?.access_token;
  }

  async function rest(cesta, { metoda = 'GET', telo, prefer } = {}) {
    const t = await token();
    const res = await fetchSit(`${url}/rest/v1/${cesta}`, {
      method: metoda,
      headers: {
        apikey: klic,
        Authorization: `Bearer ${t || klic}`,
        'Content-Type': 'application/json',
        ...(prefer ? { Prefer: prefer } : {}),
      },
      body: telo === undefined ? undefined : JSON.stringify(telo),
    });
    return vysledek(res);
  }

  return {
    relace: () => relace,
    token: () => token(), // platný přihlašovací token (případně obnovený), např. pro přihlášení do správy webu
    // Přihlášení, které poslal server (brigáda bez hesla: účet je jen tenhle telefon).
    prijmiRelaci: (data) => nastavRelaci(data),
    async prihlasit(email, heslo) {
      nastavRelaci(await auth('token?grant_type=password', { email: email.trim().toLowerCase(), password: heslo }));
      return relace.user;
    },
    async zmenitHeslo(heslo) {
      await auth('user', { password: heslo }, await token());
    },
    async odhlasit() {
      const t = relace?.access_token;
      relace = null;
      ulozRelaci(null);
      if (t) await fetchSit(`${url}/auth/v1/logout`, { method: 'POST', headers: { apikey: klic, Authorization: `Bearer ${t}` } }).catch(() => {});
    },
    select: (tabulka, dotaz = '') => rest(`${tabulka}?${dotaz}`),
    insert: (tabulka, data, { upsert = false, naKonfliktu, ignorovat = false } = {}) =>
      rest(`${tabulka}${naKonfliktu ? `?on_conflict=${naKonfliktu}` : ''}`, {
        metoda: 'POST', telo: data,
        prefer: ['return=representation', upsert ? `resolution=${ignorovat ? 'ignore' : 'merge'}-duplicates` : null].filter(Boolean).join(','),
      }),
    update: (tabulka, filtr, data) => rest(`${tabulka}?${filtr}`, { metoda: 'PATCH', telo: data, prefer: 'return=representation' }),
    delete: (tabulka, filtr) => rest(`${tabulka}?${filtr}`, { metoda: 'DELETE' }),
    rpc: (funkce, args = {}) => rest(`rpc/${funkce}`, { metoda: 'POST', telo: args }),
    async nahraj(bucket, cesta, blob) {
      const t = await token();
      const res = await fetchSit(`${url}/storage/v1/object/${bucket}/${cesta}`, {
        method: 'POST',
        headers: { apikey: klic, Authorization: `Bearer ${t}`, 'Content-Type': blob.type || 'image/jpeg' },
        body: blob,
      });
      await vysledek(res);
      return cesta;
    },
    async podepsanaUrl(bucket, cesta, sekund = 3600) {
      const t = await token();
      const res = await fetchSit(`${url}/storage/v1/object/sign/${bucket}/${cesta}`, {
        method: 'POST',
        headers: { apikey: klic, Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ expiresIn: sekund }),
      });
      const d = await vysledek(res);
      return `${url}/storage/v1${d.signedURL}`;
    },
    /** Víc podepsaných odkazů jedním dotazem (galerie): { cesta: url }. */
    async podepsaneUrl(bucket, cesty, sekund = 3600) {
      if (!cesty?.length) return {};
      const t = await token();
      const res = await fetchSit(`${url}/storage/v1/object/sign/${bucket}`, {
        method: 'POST',
        headers: { apikey: klic, Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ expiresIn: sekund, paths: cesty }),
      });
      const d = await vysledek(res);
      return Object.fromEntries((Array.isArray(d) ? d : []).filter((x) => x?.signedURL && x.path).map((x) => [x.path, `${url}/storage/v1${x.signedURL}`]));
    },
    async funkce(nazev, telo) {
      const t = await token();
      // Bez přihlášení (žádost o přístup) jde veřejný klíč – funkce si sama hlídá, co smí kdo.
      const res = await fetchSit(`${url}/functions/v1/${nazev}`, {
        method: 'POST',
        headers: { apikey: klic, Authorization: `Bearer ${t || klic}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(telo),
      });
      return vysledek(res);
    },
  };
}
