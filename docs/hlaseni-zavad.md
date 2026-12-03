# Propojení servisní appky s webem a Klubem

Servisní appka (Supabase) a server webu myčky (Cloudflare Worker `mycka-api`, od verze 1.8.1 / 1.11.2) si posílají:

| Co | Směr | Jak |
| --- | --- | --- |
| Závada od zákazníka (web, aplikace Klub) | web → servis | server volá funkci `nahlasit_zavadu` veřejným klíčem |
| Stav závady (otevřeno / čeká na díly / hotovo) | servis → web | trigger `web_stav_zavady` (db/004_web.sql) |
| Zařízení mimo provoz (box, vysavač, měnička, celá myčka `mycka`, všechny boxy `boxy`) | servis → web a Klub | trigger `web_odstavky` (db/004_web.sql) |
| Obsazenost z kamer | web → servis | appka čte `https://api.myckakralupy.cz/api/kamery` |

## 1. Server webu: proměnné Workeru

V Cloudflare → Workers → `mycka-api` → Settings → Variables and Secrets:

- `SERVIS_URL` (proměnná) = adresa projektu Supabase, např. `https://abcd.supabase.co`
- `SERVIS_KEY` (tajná) = **veřejný** klíč projektu (publishable nebo anon). Nikdy ne `service_role`.

Pak ve správě webu → Systém → *Otestovat spojení*. Má hlásit, že funkce `nahlasit_zavadu` je připravená i s `externi_id`.

## 2. Funkce `nahlasit_zavadu`

`nahlasit_zavadu(popis, misto, kontakt, externi_id)` – jediné, co smí veřejný klíč. Založí úkol „od zákazníka“
a uloží hlášení s kontaktem (kontakt vidí jen správce).

- `misto`: `box1`–`box5`, `vys1`–`vys4` nebo `mycka` (jinak zůstane v popisu).
- Stejné `externi_id` (`web-N`) nebo stejné hlášení do 10 minut se sloučí – opakované odeslání po výpadku nic nezdvojí.
- Ochrana proti zahlcení: nejvýš 10 hlášení za 10 minut a 60 za den.
- Vrací `{ ok: true, id }` (id úkolu).

## 3. Servis → web: triggery v databázi a klíč v appce

Od 30. 11. 2026 se nepoužívají Database Webhooks z dashboardu Supabase. Posílají to dva triggery z `db/004_web.sql`:

| Trigger | Tabulka | Události | Adresa |
| --- | --- | --- | --- |
| `web_stav_zavady` | `ukol` | Update | `https://api.myckakralupy.cz/api/servis/udalost` |
| `web_odstavky` | `odstavka` | Insert, Update, Delete | `https://api.myckakralupy.cz/api/servis/udalost` |

Zpráva má stejný tvar jako Supabase webhook (`{type, table, schema, record, old_record}`), metoda POST, timeout 5000 ms.

**Klíč (hlavička Authorization) vkládá správce v appce:** ve správě webu → Systém → *Zkopírovat hlavičku*, pak
v servisní appce **Správa → Nastavení → 🌐 Propojení s webem** → vložit → *Uložit a vyzkoušet*. Appka přijme
„Authorization: Bearer …“, „Bearer …“ i samotný klíč. Klíč se uloží do Supabase Vault (`web_servis_hlavicka`),
appka ho nikomu neukáže a v kódu ani v repozitáři není. Po uložení se webu hned pošlou všechna právě vypnutá
zařízení. Karta ukazuje odpověď webu na poslední zprávy (✅ přijato / ❌ odmítnuto).

Dokud klíč není vložený, nic se neposílá. Chyba webu nikdy nezablokuje zápis v appce.

## 4. Kamery

Appka čte stav kamer přes server webu (`/api/kamery`), protože MyckaCam čtení z jiné stránky nedovolí.
Server pošle jen boxy, auta dnes a včera, délku mytí, vysavače, měničku, počasí a alarm (bez nákladů a historie).

## 5. Oznámení do telefonů (server 1.30, db/019)

Když se ze závady od zákazníka v servisní appce založí nový úkol, server webu pošle oznámení do telefonů celému týmu
(správce a zaměstnanci, ne brigádníci), povinně a i mimo směnu (Michal 3. 12.: „ať chodí všem, i když nemají směnu“).
Stejná závada, která se jen připojí k otevřenému úkolu, znovu nezvoní. Klepnutí na oznámení otevře tu závadu v appce
(`#/servis/zavady?ukol=…`).

Každý si oznámení zapne ve svém telefonu sám (Upozornění → Oznámení v telefonu, nebo karta na úvodu). Volba **jen na
směně** platí pro ostatní upozornění (nové firmy, Klub), závady přijdou i tak. Na iPhonu jen v appce přidané na plochu.

Opravy docházky od zaměstnanců jdou stejnou cestou jen Michalovi (správci, který je má zapnuté; nový správce je
zapnuté nemá): trigger `dochazka_zmena_web` pošle na
`/api/servis/udalost` (`table: dochazka_zmena`) hotový krátký text (kdo, který den, co a proč), nic dalšího.
Komu co poslat, rozhoduje funkce `oznameni_prijemci` (druhy `zavada` a `dochazka`).
