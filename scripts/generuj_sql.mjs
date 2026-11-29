// Z výchozích dat appky (js/vychozi.js) vygeneruje db/002_data.sql: místa, plány servisu, Denní rutinu a nastavení.
// Jediný zdroj pravdy je js/vychozi.js – ten používá i ukázkový režim. Skript jde pustit znovu,
// co si správce v appce změnil (intervaly plánů, nastavení), se nepřepíše (on conflict do nothing).
// Použití: node scripts/generuj_sql.mjs
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { MISTA, PLANY, RUTINA, NASTAVENI } from '../js/vychozi.js';

const koren = join(dirname(fileURLToPath(import.meta.url)), '..');

const text = (v) => (v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
const cislo = (v) => (v == null ? 'null' : String(Number(v)));
const bool = (v) => (v ? 'true' : 'false');
const pole = (a) => (a == null ? 'null' : `array[${a.map(text).join(', ')}]::text[]`);
const cisla = (a) => `array[${a.map(cislo).join(', ')}]::int[]`;
const json = (v) => `${text(JSON.stringify(v))}::jsonb`;

const radky = [];
radky.push('-- Výchozí data servisní aplikace. VYGENEROVÁNO scripts/generuj_sql.mjs z js/vychozi.js – ručně neměnit.');
radky.push('-- Skript jde pustit znovu: co už v databázi je (i se změnami ze správy), zůstane.', '');

radky.push('insert into public.misto (id, nazev, druh, poradi) values');
radky.push(MISTA.map((m) => `  (${text(m.id)}, ${text(m.nazev)}, ${text(m.druh)}, ${cislo(m.poradi)})`).join(',\n'));
radky.push('on conflict (id) do nothing;', '');

radky.push('insert into public.plan (id, nazev, typ, interval_hodnota, soucet_boxu, mista, poradi, aktivni, postup, narocnost, navod_id) values');
radky.push(PLANY.map((p) => `  (${[text(p.id), text(p.nazev), text(p.typ), cislo(p.interval_hodnota), bool(p.soucet_boxu),
  pole(p.mista), cislo(p.poradi), bool(p.aktivni !== false), text(p.postup), text(p.narocnost || 'zelena'), text(p.navod_id)].join(', ')})`).join(',\n'));
radky.push('on conflict (id) do nothing;', '');

radky.push('insert into public.rutina_polozka (id, sekce, nazev, poradi, napoveda, napoveda_mista, pro_kazdy_box, dny, jen_zima, moznosti, jednotka, aktivni) values');
radky.push(RUTINA.map((r) => `  (${[text(r.id), text(r.sekce), text(r.nazev), cislo(r.poradi), text(r.napoveda), json(r.napoveda_mista || {}),
  bool(r.pro_kazdy_box), cisla(r.dny), bool(r.jen_zima), pole(r.moznosti), text(r.jednotka), bool(r.aktivni !== false)].join(', ')})`).join(',\n'));
radky.push('on conflict (id) do nothing;', '');

radky.push('insert into public.nastaveni (klic, hodnota) values');
radky.push(Object.entries(NASTAVENI).map(([k, v]) => `  (${text(k)}, ${json(v)})`).join(',\n'));
radky.push('on conflict (klic) do nothing;', '');

const cil = join(koren, 'db', '002_data.sql');
writeFileSync(cil, radky.join('\n'));
console.log(`Zapsáno ${cil}: ${MISTA.length} míst, ${PLANY.length} plánů, ${RUTINA.length} položek rutiny, ${Object.keys(NASTAVENI).length} nastavení.`);
