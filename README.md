# Myčka Kralupy – servisní aplikace

Webová aplikace na plochu telefonu (PWA) pro obsluhu myčky Ehrle v Kralupech nad Vltavou:
Denní rutina, servis s motohodinami, závady, docházka, kalendář, sklad a nákup, návody, kontakty,
ředění RIMu a pro správce tržby. Data jsou v Supabase, v tomhle kódu nejsou.

- `index.html`, `js/`, `styl.css` – appka bez sestavování (čisté ES moduly).
- `config.js` – adresa Supabase a veřejný klíč. Prázdné = ukázkový režim (vše jen v telefonu).
- `db/` – databáze: `001_schema.sql` (tabulky, pravidla přístupu, výpočty), `002_data.sql`
  (výchozí místa, plány a rutina, generuje `npm run sql` z `js/vychozi.js`), `003_storage.sql` (fotky).
- `supabase/functions/sprava-lidi` – přidání lidí s dočasným heslem a reset hesla (jen správce).
- `scripts/import_sql.mjs` – jednorázový převod dat z Notionu do SQL (výstup je soukromý, do repozitáře nepatří).
- `vendor/tesseract` – čtení čísel z fotek panelu přímo v telefonu (Apache 2.0).
- `sw.js` – appka se otevře i bez signálu. Po každé změně appky přegenerovat: `npm run sw`.
- `docs/` – [spuštění zkušebního provozu](docs/spusteni.md), [propojení s webem a Klubem](docs/hlaseni-zavad.md).

## Bezpečnost

Každý se přihlašuje vlastním e-mailem a heslem. Co kdo smí vidět a měnit, hlídá databáze
(Row Level Security), ne appka – zaměstnanec se k tržbám, sazbám ani docházce ostatních nedostane
ani přímým dotazem. Podpisy (kdo a kdy) doplňuje databáze sama.

## Testy

```sh
npm install
npm test        # migrace a pravidla přístupu v PGlite (Postgres v procesu) a service worker
```
