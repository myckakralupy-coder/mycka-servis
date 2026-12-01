// Obnova ze zálohy (Michal 1. 12. 2026). Ze souboru zálohy mycka-zaloha-RRRR-MM-DD-HHMM.json.gz (Google Disk, složka
// „Myčka – zálohy“, nebo správa webu) udělá skripty SQL, které data nahrají do čisté databáze Supabase.
//
// Použití:  node scripts/obnova_zalohy.mjs <zaloha.json.gz> [složka]
// Vytvoří ve složce (výchozí obnova-<datum zálohy>):
//   1_tabulky.sql    data všech tabulek (každá tabulka zvlášť, velké po dávkách; každý blok jde pustit i samostatně)
//   2_uzivatele.sql  účty přihlášení (bez hesel) do auth.users a auth.identities
//   souhrn.txt       co v záloze je a jak postupovat
// Postup celé obnovy je v README (Záloha a obnova). Skripty SQL se pouštějí v Supabase pod vlastníkem databáze
// (SQL Editor nebo psql), až po migracích db/001… – potřebují funkci public.zaloha_vloz_tabulku z db/014_zaloha.sql.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

/** Přečte zálohu (gzip nebo čistý JSON) a ověří, že je to záloha servisní aplikace. */
export function nactiZalohu(bajty) {
  const b = Buffer.from(bajty);
  const text = (b[0] === 0x1f && b[1] === 0x8b ? gunzipSync(b) : b).toString('utf8');
  let z;
  try {
    z = JSON.parse(text);
  } catch {
    throw new Error('Soubor zálohy nejde přečíst (není to JSON).');
  }
  if (z?.format !== 'mycka-zaloha' || !z.tabulky || typeof z.tabulky !== 'object') {
    throw new Error('Tohle není záloha servisní aplikace (chybí „format: mycka-zaloha“).');
  }
  if (z.verze !== 1) throw new Error(`Neznámá verze zálohy (${z.verze}).`);
  return z;
}

const text = (s) => `'${String(s).replace(/'/g, "''")}'`;
/** Značka pro $…$, která se v datech nevyskytuje. */
function znacka(obsah) {
  let t = 'zaloha';
  while (obsah.includes(`$${t}$`)) t += Math.random().toString(36).slice(2, 6);
  return `$${t}$`;
}

/**
 * Příkazy SQL pro data tabulek: [{ tabulka, radku, sql }]. Každý příkaz si sám zapne session_replication_role = replica
 * (pořadí tabulek a triggery nevadí) a zase vypne. První dávka tabulky ji nejdřív vyprázdní (migrace vkládají výchozí data).
 */
export function prikazyTabulek(z, { davka = 1_000_000 } = {}) {
  const nazvy = Object.keys(z.tabulky).sort((a, b) => (a === 'osoba' ? -1 : b === 'osoba' ? 1 : a.localeCompare(b)));
  const prikazy = [];
  for (const t of nazvy) {
    if (!/^[a-z_][a-z0-9_]*$/.test(t)) throw new Error(`Divný název tabulky v záloze: ${t}`);
    const radky = Array.isArray(z.tabulky[t]) ? z.tabulky[t] : [];
    const casti = [];
    let cast = [];
    let velikost = 0;
    for (const r of radky) {
      const j = JSON.stringify(r);
      if (cast.length && velikost + j.length > davka) {
        casti.push(cast);
        cast = [];
        velikost = 0;
      }
      cast.push(j);
      velikost += j.length + 1;
    }
    if (cast.length || !casti.length) casti.push(cast);
    casti.forEach((c, i) => {
      const json = `[${c.join(',')}]`;
      const q = znacka(json);
      prikazy.push({
        tabulka: t,
        radku: c.length,
        sql: `set session_replication_role = replica;\nselect public.zaloha_vloz_tabulku(${text(t)}, ${q}${json}${q}::jsonb, ${i === 0});\nset session_replication_role = origin;`,
      });
    });
  }
  return prikazy;
}

/** Účty přihlášení bez hesel (Supabase Auth). Heslo pak dostane každý nové – viz souhrn. */
export function sqlUzivatelu(z) {
  const uzivatele = (Array.isArray(z.uzivatele) ? z.uzivatele : []).filter((u) => u && /^[0-9a-f-]{36}$/i.test(String(u.id || '')));
  if (!uzivatele.length) return '-- Záloha neobsahuje žádné účty přihlášení.\n';
  const json = JSON.stringify(uzivatele);
  const q = znacka(json);
  return `-- Účty přihlášení ze zálohy (${uzivatele.length}), bez hesel. Pustit v Supabase (SQL Editor) po 1_tabulky.sql.
-- Existující účty se stejným id se nepřepíšou.
insert into auth.users (instance_id, id, aud, role, email, phone, email_confirmed_at, phone_confirmed_at, created_at, updated_at,
  raw_app_meta_data, raw_user_meta_data, is_anonymous, encrypted_password, confirmation_token, recovery_token,
  email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email, nullif(u.phone, ''),
  u.email_confirmed_at, u.phone_confirmed_at, coalesce(u.created_at, now()), coalesce(u.updated_at, now()),
  coalesce(u.raw_app_meta_data, '{"provider": "email", "providers": ["email"]}'), coalesce(u.raw_user_meta_data, '{}'),
  coalesce(u.is_anonymous, false), '', '', '', '', ''
from jsonb_to_recordset(${q}${json}${q}::jsonb) as u(id uuid, email text, phone text, email_confirmed_at timestamptz,
  phone_confirmed_at timestamptz, created_at timestamptz, updated_at timestamptz, raw_app_meta_data jsonb,
  raw_user_meta_data jsonb, is_anonymous boolean)
on conflict (id) do nothing;

insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
select u.id::text, u.id, jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), 'email', now(), now()
from auth.users u
where u.email is not null and u.id = any (array[${uzivatele.map((u) => `${text(u.id)}::uuid`).join(', ')}])
  and not exists (select 1 from auth.identities i where i.user_id = u.id and i.provider = 'email');

-- Všichni si při prvním přihlášení nastaví nové heslo (appka je k tomu donutí).
update public.osoba set heslo_zmeneno = false where email is not null;
`;
}

/** Souhrn zálohy pro člověka: kdy, kolik čeho, co dělat. */
export function souhrn(z, prikazy) {
  const pocty = Object.entries(z.pocty || {}).sort(([a], [b]) => a.localeCompare(b));
  const radku = pocty.reduce((s, [, n]) => s + Number(n || 0), 0);
  const soubory = Array.isArray(z.soubory) ? z.soubory : [];
  return [
    `Záloha servisní aplikace Myčka Kralupy z ${new Date(z.vytvoreno).toLocaleString('cs-CZ', { timeZone: 'Europe/Prague' })}`,
    `Tabulek ${Object.keys(z.tabulky).length}, řádků ${radku}, účtů přihlášení ${(z.uzivatele || []).length}, souborů v úložišti ${soubory.length}.`,
    `Migrace v databázi při záloze: ${(z.migrace || []).join(', ') || '(neuvedeno)'}`,
    '',
    'Řádky po tabulkách:',
    ...pocty.map(([t, n]) => `  ${t.padEnd(22)} ${n}`),
    '',
    `1_tabulky.sql má ${prikazy.length} bloků (každý blok jde pustit zvlášť, třeba po částech v SQL Editoru).`,
    '',
    'Postup (podrobně v README, Záloha a obnova):',
    '  1. Čistý projekt Supabase: pustit migrace db/001 … db/014 (a novější) v pořadí.',
    '  2. Pustit 1_tabulky.sql, pak 2_uzivatele.sql (SQL Editor, vlastník databáze).',
    '  3. Fotky: složku „fotky“ ze zálohy na Disku nahrát do úložiště Supabase (bucket fotky) se stejnými cestami.',
    '  4. Správci nastavit heslo (Authentication → Users), ostatním pak dá nové heslo správce v appce (Lidé).',
    '  5. Znovu vložit klíče: token Fio (Tržby → Banka), připojit Google Disk (Správa → Záloha dat), klíč webu.',
    '',
  ].join('\n');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [soubor, cil] = process.argv.slice(2);
  if (!soubor) {
    console.error('Použití: node scripts/obnova_zalohy.mjs <mycka-zaloha-….json.gz> [složka]');
    process.exit(2);
  }
  const z = nactiZalohu(readFileSync(soubor));
  const slozka = cil || `obnova-${String(z.vytvoreno).slice(0, 10)}`;
  mkdirSync(slozka, { recursive: true });
  const prikazy = prikazyTabulek(z);
  writeFileSync(join(slozka, '1_tabulky.sql'), `-- Data ze zálohy ${z.vytvoreno}\n\n${prikazy.map((p) => `-- ${p.tabulka} (${p.radku} řádků)\n${p.sql}`).join('\n\n')}\n`);
  writeFileSync(join(slozka, '2_uzivatele.sql'), sqlUzivatelu(z));
  writeFileSync(join(slozka, 'souhrn.txt'), souhrn(z, prikazy));
  console.log(souhrn(z, prikazy));
  console.log(`Hotovo: ${slozka}/1_tabulky.sql, 2_uzivatele.sql, souhrn.txt`);
}
