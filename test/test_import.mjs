// Zkouška importu nanečisto: schéma + výchozí data + účet správce + import (SQL ze scripts/import_sql.mjs).
// Použití: node test/test_import.mjs <import.sql>
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';

const koren = join(dirname(fileURLToPath(import.meta.url)), '..');
const db = new PGlite();
for (const f of ['test/supabase_stub.sql', 'db/001_schema.sql', 'db/002_data.sql', 'db/003_storage.sql']) await db.exec(readFileSync(join(koren, f), 'utf8'));
await db.exec(`insert into auth.users (id, email) values ('00000000-0000-4000-8000-000000000001', 'spravce@test');
  insert into public.osoba (id, jmeno, email, role) values ('00000000-0000-4000-8000-000000000001', 'Správce', 'spravce@test', 'spravce');`);
const importSql = readFileSync(process.argv[2], 'utf8');
await db.exec(importSql);
await db.exec(importSql); // podruhé nic nezdvojí
const tabulky = ['odecet', 'ukol', 'zaznam', 'kontakt', 'dil', 'nakup', 'navod', 'trzba', 'naklad', 'banka_odvoz', 'panel_odecet', 'nastaveni'];
for (const t of tabulky) {
  const r = await db.query(`select count(*)::int as n from public.${t}`);
  console.log(`${t}: ${r.rows[0].n}`);
}
const odhad = await db.query("select count(*)::int as n from public.zaznam where provedl is not null");
console.log(`úkony podepsané správcem: ${odhad.rows[0].n}`);
const posledni = await db.query('select count(*)::int as n from public.plan_posledni');
console.log(`plán × místo s posledním úkonem: ${posledni.rows[0].n}`);
