# Myčka Kralupy – servisní aplikace

Webová aplikace na plochu telefonu (PWA) pro obsluhu myčky Ehrle v Kralupech nad Vltavou:
Denní rutina, servis s motohodinami, závady, docházka, kalendář, sklad a nákup, návody, kontakty,
ředění RIMu a pro správce tržby. Data jsou v Supabase, v tomhle kódu nejsou.

- `index.html`, `js/`, `styl.css` – appka bez sestavování (čisté ES moduly).
- `config.js` – adresa Supabase a veřejný klíč. Prázdné = ukázkový režim (vše jen v telefonu).
- `db/` – databáze: `001_schema.sql` (tabulky, pravidla přístupu, výpočty), `002_data.sql`
  (výchozí místa, plány a rutina, generuje `npm run sql` z `js/vychozi.js`), `003_storage.sql` (fotky),
  `006_pristupy.sql` (nahlížecí a dočasné přístupy, žádosti o přístup), `007_brigada.sql` (brigáda bez hesla, kódy žádostí),
  `008_delka_brigady.sql` (do kdy chce brigádník být), `009_bot_panelu.sql` (schránka a klíč bota tržeb)
  – 006 až 009 doplní změny do běžící databáze.
- `supabase/functions/sprava-lidi` – přidání lidí s dočasným heslem a reset hesla (jen správce), žádost o přístup
  (bez přihlášení, z odkazu `…/#/zadost`) a její schválení nebo zamítnutí (jen správce).
- `supabase/functions/panel-bot` – schránka pro bota tržeb: přijme screenshoty obrazovky panelu (klíč bota),
  dá je skriptu ke čtení a jistý výsledek zapíše do Počítadel (verify_jwt vypnuté, klíč ověřuje sama).
- `scripts/panel_bot.mjs` + `.github/workflows/panel-bot.yml` – denně po 18. hodině a koncem měsíce po 23:30 přečte nové screenshoty od bota
  (stejně jako telefon, každý obrázek dvakrát v jiné velikosti; jisté je jen to, co se shodne). Potřebuje tajný údaj
  repozitáře `PANEL_BOT_KLIC`; do veřejného výpisu nepíše žádná čísla.
- `scripts/import_sql.mjs` – jednorázový převod dat z Notionu do SQL (výstup je soukromý, do repozitáře nepatří).
- `vendor/tesseract` – čtení čísel z fotek panelu přímo v telefonu (Apache 2.0).
- `sw.js` – appka se otevře i bez signálu. Po každé změně appky přegenerovat: `npm run sw`.
- `docs/` – [spuštění zkušebního provozu](docs/spusteni.md), [propojení s webem a Klubem](docs/hlaseni-zavad.md).

## Bezpečnost

Každý se přihlašuje vlastním e-mailem a heslem. Co kdo smí vidět a měnit, hlídá databáze
(Row Level Security), ne appka – zaměstnanec se k tržbám, sazbám ani docházce ostatních nedostane
ani přímým dotazem. Podpisy (kdo a kdy) doplňuje databáze sama.

Kdo účet nemá, požádá o přístup (tlačítko na přihlášení nebo odkaz ze Správy) a zvolí si vlastní heslo.
Správce žádost schválí jako zaměstnance, nebo jako „jen nahlížení“ s vybranými oblastmi (servis, provoz, rutina,
kalendář, sklad, návody, tržby) a platností. Nahlížející jen čte a po konci platnosti nevidí nic; zápisy mu databáze
odmítne pravidly i pojistkou na všech tabulkách (trigger `jen_cteni`), takže to platí i kdyby appku někdo obešel.

Brigádník požádá na svém telefonu jen jménem (bez hesla, odkaz `…/#/brigada`) a může napsat, jak dlouho na brigádě
bude (dnes, týden, 2 týdny, měsíc, do data); účet je jen ten telefon. Žádost má kontrolní kód, který správce při schválení
ověří. Délka se při schválení předvyplní podle žádosti a jde změnit; prodlužuje se ve Správě jedním klepnutím
(+1 den, +týden, +2 týdny, +měsíc, od konce přístupu). Brigádník smí:
úvod, vlastní docházku, Denní rutinu (i odškrtávat), zelené činnosti v servisu jen ke čtení a nahlásit závadu.

## Bot tržeb

Bot každý den v 18:00 a poslední den v měsíci ve 23:30 pošle screenshot obrazovky panelu (Ekonomika → TOTAL, záložky CASH CZK a CREDIT CARD)
na `https://mylyuujwzcvfsenkhmal.supabase.co/functions/v1/panel-bot` (POST multipart/form-data, pole `obrazek`,
nepovinně `cas`, hlavička `Authorization: Bearer <klíč>`). Klíč vytvoří správce ve Správě → Nastavení → 🤖 Bot tržeb
(ukáže se jen jednou, v databázi je jen otisk) a vloží ho do bota i do GitHubu jako `PANEL_BOT_KLIC`.
Jistý výsledek se zapíše do Tržeb → Počítadla sám i s obrázkem; nejistá čísla čekají v Počítadlech na kontrolu
vedle obrázku a co skript nepřečte, přečte telefon jedním klepnutím.

## Testy

```sh
npm install
npm test        # migrace a pravidla přístupu v PGlite (Postgres v procesu) a service worker
```
