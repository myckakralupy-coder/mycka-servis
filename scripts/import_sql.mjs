// Převod dat z Notionu (soubor ve tvaru ukázkových dat: { odecty, zaznamy, ukoly, kontakty, dily, nakup, navody,
// trzby, naklady, odvozy, nastaveniTrzeb, panelOdecty }) na SQL pro jednorázový import do Supabase.
// Výstup obsahuje tržby a kontakty – patří jen do soukromé složky, NIKDY do repozitáře (.gitignore: soukrome/).
// Import jde pustit znovu, co už v databázi je, se nezdvojí. Pustit až po založení účtu správce
// (úkony a úkoly od „M“ v Notionu se podepíšou jeho jménem).
// Použití: node scripts/import_sql.mjs <data.js|data.json> <vystup.sql>
import { readFileSync, writeFileSync } from 'node:fs';

const [vstup, vystup] = process.argv.slice(2);
if (!vstup || !vystup) { console.error('Použití: node scripts/import_sql.mjs <data> <vystup.sql>'); process.exit(1); }
const text = readFileSync(vstup, 'utf8');
const d = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));

const t = (v) => (v == null || v === '' ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
const n = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? 'null' : String(Number(v)));
const b = (v) => (v ? 'true' : 'false');
const pole = (a) => `array[${(a || []).map(t).join(', ')}]::text[]`;
const j = (v) => (v == null ? 'null' : `${t(JSON.stringify(v))}::jsonb`);
const tp = (v) => (v == null ? "''" : `'${String(v).replace(/'/g, "''")}'`); // povinný text, prázdný = ''
const den = (v) => (v ? `${t(v)}::date` : 'null');
const cas = (v) => (v ? `${t(/^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T12:00:00Z` : v)}::timestamptz` : 'null');
const SPRAVCE = "(select o.id from public.osoba o where o.role = 'spravce' and o.aktivni order by o.vytvoreno limit 1)";
const autor = (a) => (a === 'M' ? SPRAVCE : 'null');

const casti = [];
const blok = (nazev, hlavicka, radky, konflikt) => {
  if (!radky.length) return;
  casti.push(`-- ${nazev}: ${radky.length}\n${hlavicka} values\n${radky.map((r) => `  (${r.join(', ')})`).join(',\n')}\n${konflikt};\n`);
};

blok('motohodiny', 'insert into public.odecet (misto_id, datum, mth, zdroj)',
  (d.odecty || []).map((o) => [t(o.misto_id), den(o.datum), n(o.mth), t(o.zdroj || 'notion')]),
  'on conflict (misto_id, datum) do nothing');

blok('úkoly a závady', 'insert into public.ukol (nazev, druh, mista, urgentni, stav, popis, zalozil, zalozeno, notion_id, notion_autor)',
  (d.ukoly || []).map((u) => [t(u.nazev), t(u.druh || 'zavada'), pole(u.mista), b(u.urgentni), t(u.stav || 'otevreno'), t(u.popis),
    autor(u.notion_autor), cas(u.zalozeno), t(u.notion_id), t(u.notion_autor)]),
  'on conflict (notion_id) where notion_id is not null do nothing');

blok('servisní kniha', 'insert into public.zaznam (plan_id, nazev, mista, datum, mth, mth_odhad, naklady, poznamka, provedl, zapsano, notion_id, notion_autor)',
  (d.zaznamy || []).map((z) => [t(z.plan_id), t(z.nazev), pole(z.mista), den(z.datum), n(z.mth), b(z.mth_odhad), n(z.naklady), t(z.poznamka),
    autor(z.notion_autor), cas(z.datum), t(z.notion_id), t(z.notion_autor)]),
  'on conflict (notion_id) where notion_id is not null do nothing');

blok('kontakty', 'insert into public.kontakt (id, nazev, kategorie, telefon, co_resi, email, web, osoba, dostupnost, adresa, cislo_smlouvy, poznamka, havarie, poradi, notion_id)',
  (d.kontakty || []).map((k) => [`${t(k.id)}::uuid`, t(k.nazev), t(k.kategorie || 'ostatni'), t(k.telefon), t(k.co_resi), t(k.email), t(k.web),
    t(k.osoba), t(k.dostupnost), t(k.adresa), t(k.cislo_smlouvy), t(k.poznamka), b(k.havarie), n(k.poradi ?? 999), t(k.notion_id)]),
  'on conflict do nothing');

blok('díly', 'insert into public.dil (id, nazev, okruh, jednotka, skladem, min_zasoba, cena_kc, kriticnost, stav, puvod, poznamka, nabidky, posledni_vymena, aktivni, notion_id)',
  (d.dily || []).map((x) => [`${t(x.id)}::uuid`, t(x.nazev), t(x.okruh || 'ostatni'), t(x.jednotka || 'ks'), n(Math.max(0, Number(x.skladem) || 0)),
    n(x.min_zasoba), n(x.cena_kc), t(x.kriticnost), t(x.stav), t(x.puvod), t(x.poznamka), j(x.nabidky || []), den(x.posledni_vymena),
    b(x.aktivni !== false), t(x.notion_id)]),
  'on conflict do nothing');

blok('nákupní seznam', 'insert into public.nakup (id, co, kolik, kategorie, stav, urgentni, poznamka, dil_id, zalozeno, doruceno, notion_id)',
  (d.nakup || []).map((x) => [`${t(x.id)}::uuid`, t(x.co), t(x.kolik), t(x.kategorie || 'ostatni'), t(x.stav || 'k_nakupu'), b(x.urgentni),
    t(x.poznamka), x.dil_id ? `${t(x.dil_id)}::uuid` : 'null', cas(x.zalozeno), cas(x.doruceno), t(x.notion_id)]),
  'on conflict do nothing');

blok('návody', 'insert into public.navod (id, nazev, kategorie, poradi, aktivni, obsah)',
  (d.navody || []).map((x) => [t(x.id), t(x.nazev), t(x.kategorie || 'ostatni'), n(x.poradi ?? 0), b(x.aktivni !== false), j(x.obsah || {})]),
  'on conflict (id) do nothing');

blok('tržby', 'insert into public.trzba (rok, mesic, vstup)',
  (d.trzby || []).map((x) => [n(x.rok), n(x.mesic), j(x.vstup || {})]),
  'on conflict (rok, mesic) do nothing');

blok('náklady', 'insert into public.naklad (id, rok, mesic, datum, druh, castka, popis, komu, ze_svych, proplaceno)',
  (d.naklady || []).map((x) => [`${t(x.id)}::uuid`, n(x.rok), n(x.mesic), den(x.datum), t(x.druh), t(String(x.castka)), tp(x.popis),
    tp(x.komu), b(x.ze_svych), den(x.proplaceno)]),
  'on conflict do nothing');

blok('odvozy do banky', 'insert into public.banka_odvoz (id, datum, castka, poznamka, vycetka)',
  (d.odvozy || []).map((x) => [`${t(x.id)}::uuid`, den(x.datum), n(x.castka), tp(x.poznamka), j(x.vycetka)]),
  'on conflict do nothing');

blok('počítadla panelu', 'insert into public.panel_odecet (id, cas, reset, poznamka, hodnoty)',
  (d.panelOdecty || []).map((x) => [`${t(x.id)}::uuid`, cas(x.cas), cas(x.reset), tp(x.poznamka), j(x.hodnoty)]),
  'on conflict do nothing');

blok('nastavení tržeb', 'insert into public.nastaveni (klic, hodnota)',
  Object.entries(d.nastaveniTrzeb || {}).map(([k, v]) => [t(k), j(v)]),
  'on conflict (klic) do nothing');

// Import měsíců tržeb se do Google znovu neposílá (v tabulkách už jsou).
casti.push("update public.trzba set google_odeslano = now() where google_odeslano is null and zmenil is null;\n");

writeFileSync(vystup, `-- Import dat z Notionu – SOUKROMÉ (tržby, kontakty), do repozitáře nepatří.\nbegin;\n\n${casti.join('\n')}\ncommit;\n`);
console.log(`Zapsáno ${vystup}`);
