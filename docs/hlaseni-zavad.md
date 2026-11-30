# Propojení servisní appky s webem a Klubem

Servisní appka (Supabase) a server webu myčky (Cloudflare Worker `mycka-api`, od verze 1.8.1 / 1.11.2) si posílají:

| Co | Směr | Jak |
| --- | --- | --- |
| Závada od zákazníka (web, aplikace Klub) | web → servis | server volá funkci `nahlasit_zavadu` veřejným klíčem |
| Stav závady (otevřeno / čeká na díly / hotovo) | servis → web | Database Webhook `web-stav-zavady` |
| Zařízení mimo provoz (box, vysavač, měnička, celá myčka `mycka`, všechny boxy `boxy`) | servis → web a Klub | Database Webhook `web-odstavky` |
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

## 3. Database Webhooks v Supabase

Supabase → Database → Webhooks → *Create a new hook*, typ HTTP Request, metoda POST:

| Název | Tabulka | Události | Adresa |
| --- | --- | --- | --- |
| `web-stav-zavady` | `ukol` | Update | `https://api.myckakralupy.cz/api/servis/udalost` |
| `web-odstavky` | `odstavka` | Insert, Update, Delete | `https://api.myckakralupy.cz/api/servis/udalost` |

Hlavička `Authorization: Bearer <klíč>` – klíč je ve správě webu → Systém (adresa webhooku je tam taky).
Klíč patří jen do nastavení webhooku v Supabase, ne do kódu ani do repozitáře. Timeout 5000 ms.

## 4. Kamery

Appka čte stav kamer přes server webu (`/api/kamery`), protože MyckaCam čtení z jiné stránky nedovolí.
Server pošle jen boxy, auta dnes a včera, délku mytí, vysavače, měničku, počasí a alarm (bez nákladů a historie).
