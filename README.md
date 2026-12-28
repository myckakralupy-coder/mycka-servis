# Myčka Kralupy – servisní aplikace

Webová aplikace na plochu telefonu (PWA) pro obsluhu myčky Ehrle v Kralupech nad Vltavou:
Denní rutina, servis s motohodinami, závady, docházka, kalendář, sklad a nákup, návody, kontakty,
ředění RIMu a pro správce tržby. Data jsou v Supabase, v tomhle kódu nejsou.

Návody upravuje a přidává správce přímo v appce (Více → Návody → ➕ Nový návod, v návodu ✏️ Upravit;
`js/obrazovky/navod-editor.js`): kroky s fotkami (zmenšené na 1280 px, JPEG v `navod_foto`), nářadí, díly, upozornění,
odkazy, skrytí i smazání; nepoužívané fotky se po uložení smažou. Zapisovat do `navod`/`navod_foto` smí jen správce (RLS).

- `index.html`, `js/`, `styl.css` – appka bez sestavování (čisté ES moduly).
- `config.js` – adresa Supabase a veřejný klíč. Prázdné = ukázkový režim (vše jen v telefonu).
- `db/` – databáze: `001_schema.sql` (tabulky, pravidla přístupu, výpočty), `002_data.sql`
  (výchozí místa, plány a rutina, generuje `npm run sql` z `js/vychozi.js`), `003_storage.sql` (fotky),
  `006_pristupy.sql` (nahlížecí a dočasné přístupy, žádosti o přístup), `007_brigada.sql` (brigáda bez hesla, kódy žádostí),
  `008_delka_brigady.sql` (do kdy chce brigádník být), `009_bot_panelu.sql` (schránka a klíč bota tržeb),
  `014_zaloha.sql` (záloha všech dat),
  `015_flotily.sql` (flotily: útrata z A5, platby z Fio, kdo dluží),
  `016_tlak_dva_radky.sql` (tlak pěny a oplachu v rutině jako dva řádky), `017_tlak_rimu.sql` (tlak RIMu 5,8 bar),
  `018_dochazka_zmeny.sql` (opravy docházky se záznamem změn, upozornění pro správce),
  `019_oznameni_zavady.sql` (oznámení do telefonu: závady od zákazníků celému týmu i mimo směnu, opravy docházky správci),
  `020_zapisnik.sql` (zápisník: úkoly a poznámky každého, sdílení s vybranými nebo se všemi, připomínky každou minutu přes pg_cron),
  `021_zapisnik_otisk.sql` (otisk kdo a kdy zadal sdílenou položku i v oznámení do telefonu),
  `022_odklad_servisu.sql` (odložení servisního úkonu o dny / motohodiny, plan_posledni nese odklady),
  `023_trzby_google.sql` (výčetka se ukládá sama – verze se slijí; úpravy výčetky v Google tabulce zpátky do appky),
  `024_trzby_google_naklady.sql` (z Google tabulek i náklady a rozdělení; posílá se jen změněné pole, sloučí se do hloubky),
  `025_trzby_google_jen_rozdeleni.sql` (výčetka a náklady jen v appce; z Google tabulky jen Rozdělení financí),
  `026_robot_trzeb.sql` (robot tržeb: tlačítko v appce, poslední den v měsíci ve 23:30 přes pg_cron, token GitHubu ve Vaultu),
  `027_vyplaty_zalohy.sql` (výplata pro každého: vlastní sazba a docházka od začátku minulého měsíce; zálohy s datem;
  vyplaceno za celé výplatní období najednou),
  `028_odstavky_cas.sql` (odstávka s časem: vypnout za chvíli – naplánovaně až 7 dní dopředu – a na jak dlouho, pak je
  zařízení samo zase v provozu; důvod a konec jde upravit i po vypnutí; bez překryvu u jednoho zařízení),
  `029_velin.sql` (velín: robot panelu s příkazy – snímek panelu a motohodiny každý večer ve 21:00; platby z A5 po dnech
  – vysavače kartou; druhy karet ve flotilách – flotila, QR kód, zdarma; posyp „Není třeba sypat“),
  `030_zamestnanci_zdarma.sql` (zaměstnanci – pracovní QR kódy – jako vlastní druh vedle mytí zdarma (Erikova skupina);
  platby z A5 jednotlivě `a5_pouziti` pro mytí po dnech; výzva pro server nese karty obou skupin kvůli fotkám z kamer),
  `031_kontrola_panelu.sql` (kontrola chyb panelu: robot každou půlhodinu, když nikdo není v práci, na přehledu SYSTEMS –
  GEN hledá červené hlášky – MOTOVLOD ne; nová chyba `panel_chyba` všem do appky, do telefonů a na osobní e-maily),
  `032_hlidac.sql` (hlídač: co se z automatických akcí nebo upozornění nepovede, jde do telefonu jen správci – pg_cron,
  robot, události pro web, Fio, data z A5, záloha; `hlidac`, `hlidac_kontrola` každých 10 minut, zkouška upozornění),
  `033_posyp_dvakrat.sql` (posyp dvakrát denně: výzvy `posyp_vyzva` po příchodu a před odchodem, „Později“,
  připomínky do telefonu tomu, kdo je v práci – `posyp_pripominky` po 5 minutách),
  `034_ai.sql` (AI konektor: přístupy `ai_pristup` s otiskem klíče, záznam volání `ai_zaznam`, nástroje `ai_n_*`
  a vstup `ai(klíč, nástroj, vstup)` jen pro funkci `ai`),
  `035_galerie_panelu.sql` (galerie panelu `galerie_panelu`, úklid fotek robota `robot_galerie_uklid`, interval
  kontroly `robot_kontrola_interval`, fotka přehledu z každé kontroly),
  `036_zapisnik_prichod.sql` (zápisník: připomínka „📍 Při příchodu do práce“ – po ťuknutí PŘÍCHOD vyskočí v appce
  každému, kdo položku vidí, jednou; komu už vyskočila, drží `prichod_videli` a zapisuje jen `zapisnik_prichod_videno`;
  umí ji i AI konektor `zapisnik_pridat`),
  `037_ai_chat.sql` (💬 chat s AI v appce: klíč Gemini ve Vault `ai_gemini_nastav`/`ai_gemini_stav`, nástroje jménem
  přihlášeného správce `ai_chat`, společný rozdělovač nástrojů `ai_proved`, záznam chatu v `ai_zaznam.osoba_id`),
  `038_robot_hlidac.sql` (hlídač: robot zůstává přihlášený v M2Web a dělá běhy z databáze `robot_hlidac_dalsi`,
  `robot_spust` dává běhy živému hlídači, interval kontroly i 5 minut),
  `039_ai_chat_vsichni.sql` (💬 chat pro zaměstnance a brigádníky: `ai_chat_nastroje` = co kdo smí, `ai_chat` hlídá
  role a svoji docházku, `ai_chat_zprava` počítá zprávy – nejvýš 30 za den, správce bez limitu; `osoba.ai_chat` =
  správce chat člověku zapíná a vypíná),
  `040_zapisnik_odchod.sql` (zápisník: připomínka „🚪 Při odchodu z práce“ – po ťuknutí ODCHOD vyskočí v appce ještě
  před zápisem odchodu každému, kdo položku vidí, jednou; komu už vyskočila, drží `odchod_videli` a zapisuje jen
  `zapisnik_odchod_videno`),
  `041_chemie_zarizeni_energie.sql` (jen přidává: sklad chemie – pohyby s druhem příjem / výdej / inventura a cenou,
  funkce `sklad_zapis` se `spocitano` = inventura, stará `sklad_pohyb` zůstává pro starší verze appky; katalog
  `zarizeni`; vodoměr `meridlo_odecet` (elektroměr zatím ne); `vyuctovani` energií jen pro správce, PDF faktur
  v soukromém úložišti `doklady`; klíč skriptu Gmailu v `vyuctovani_klic` (jen otisk), `vyuctovani_novy_klic` / `vyuctovani_stav`),
  `042_vyuctovani_odesilatel.sql` (od koho faktury za energie chodí – adresa pronajímatele jen v databázi, ne v repozitáři;
  `vyuctovani_odesilatel` přečte / uloží, jen správce),
  `043_vykyvy_energii.sql` (jen přidává: nestandardní výkyvy energií – nové nejnovější vyúčtování a čerstvý odečet
  vodoměru databáze porovná s obvyklými hodnotami (`vykyvy_vyuctovani`, `vykyvy_vodomer`, stejné prahy jako `VYKYVY`
  v `js/logika.js`) a výkyv ohlásí hlídači `hlidac_ohlas` s klíčem `vykyv:…` – oznámení do telefonu správci),
  `044_hlidani_vody.sql` (jen přidává: test úniku `vodomer_test` – kdo z týmu ho začne a ukončí, podpis, hlídač hned
  hlásí průtok aspoň 10 l za hodinu; odečty vodoměru proti provozu – `voda_intervaly`, `voda_model` (voda mimo mytí
  + na motohodinu, jako `modelVody` v appce), nová `vykyvy_vodomer`, večerní `voda_kontrola` přes pg_cron ve 21:37 UTC
  po robotovi motohodin, i posledních 7–14 dní),
  `045_rutina_hrisnici_vsem.sql` (jen přidává: `rutina_v_praci` – kdo byl který den v práci, jen den a člověk, pro
  hříšníky rutiny, které teď vidí celý tým),
  `046_zaloha_webu.sql` (jen přidává: záloha dat webu – stav v `zaloha_stav`, soukromé úložiště `zalohy`, plánovač
  `zaloha_web_spust_planovane` v noci a dohánění každou hodinu, denní `zaloha_kontrola` pro hlídač; `zaloha_data`
  bez souborů z `zalohy`),
  `047_rutina_pistole_spary_boxy.sql` (Umýt pistole a Práškem vyčistit spáry po boxech v jednom řádku vedle sebe;
  dnešní odkliknutí za celou myčku se zapíše i na každý box, starší dny bere appka za všechny boxy),
  `048_rutina_posyp_jednou.sql` (posyp jen jednou: „✓ Posypáno“ na kartě odklikne v rutině „Posypat kolem boxů“ a
  odkliknutí v rutině zapíše posyp a vyřídí výzvu; zrušení jednoho zruší i druhé),
  `049_naklady_faktury.sql` (náklady: archiv faktur `faktura`, `dodavatel`, `faktura_posta`, zařazení plateb
  `platba_zarazeni`, proměnné a spotřebiče `spotreba`, burza a teploty `trh_den`, ceny trhu `trh_cena`, `trh_stav`,
  odkliknuté podezřelosti `nalez`; vše jen pro správce; elektroměr v boudě v `meridlo_odecet`; denní `trh_spust`
  přes pg_cron v 5:37 UTC s klíčem ve Vaultu),
  `050_ztraty_tepla.sql` (ztráty teplé vody v zimě zvlášť od podlahovky),
  `051_podlahovka_mraz.sql` (podlahovka se v modelu počítá až s mrazem pod −2 °C),
  `052_trubka_z_kotelny.sql` (ztráty 100 m trubky z kotelny v zemi, klimatizace v boudě jen při směně),
  `053_modem_data.sql` (modem na myčce: `robot_modem` = online/offline, `robot_data` = kolik dat robot za měsíc protáhl;
  při výpadku jen jeden pokus za 6 hodin a jedno oznámení, měsíční příděl dat pro pravidelnou kontrolu),
  `056_podnety.sql` (jen přidává: podněty ke zlepšení a nápady `podnet` – píše i vidí každý z týmu, i kdo s čím přišel,
  `soukromy` = vidí jen správce a autor;
  stav a odpověď dává správce; oznámení do telefonu jde cestou připomínek ze zápisníku `zapisnik_pripominka`),
  `057_prodeje.sql` (jen přidává: prodej voucherů a dobití QR `prodej` s vyúčtováním – cenu voucherů počítá databáze,
  zápis nejde přepsat ani smazat, jen zrušit `prodej_zrus`; vyúčtuje správce `prodeje_vyuctuj`; kolik voucherů má zbývat
  `prodeje_zbyva` = nastavení `vouchery_pocty` mínus prodané; čísla prodaných voucherů `cisla`, `vouchery_prodane`),
  `058_pretazeni.sql` (přetažení přes denní strop: proplácí se nejvýš `limit_hodin_den` hodin za den pro všechny
  dohromady od `pretazeni_od`, víc jen schválené – výpočet `pretazeni_minuty`, přehled `pretazeni_prehled`, důvod
  `pretazeni_duvod`, rozhodnutí `pretazeni_rozhodni`; `dochazka_duvod` píše důvod stejně),
  `059_a5_prohozene_boxy.sql` (A5 má prohozené názvy Boxu 4 a 5: `flotily_z_a5` data srovná podle uložené historie;
  v ostré databázi je od 18. 12. 2026, po případném puštění 030 pustit znovu),
  `061_ohlasy.sql` (jen přidává: ohlasy z Instagramu a Facebooku `ohlas`, `ohlas_prispevek`, `ohlas_napojeni` jen pro
  majitele, kontrola každou minutu, oznámení, zámek odesílání; noční záloha `zaloha_data` je vynechává),
  `062_ohlasy_tri_navrhy.sql` (ke každému ohlasu tři návrhy `ohlas.navrhy`),
  `063_ohlasy_zpravy.sql` (soukromé zprávy z Instagramu a Messengeru, připomínka před koncem 24 hodin; po případném puštění
  061 pustit znovu i 062 a 063)
  – 006 a novější doplní změny do běžící databáze.
- `supabase/functions/ohlasy` – Instagram a Facebook: čte ohlasy z Mety, píše návrhy přes Claude (ke každému tři) a posílá schválené odpovědi
  (jen majitel, viz Ohlasy z Instagramu a Facebooku). Nasadit s vypnutým ověřením JWT.
- `supabase/functions/sprava-lidi` – přidání lidí s dočasným heslem a reset hesla (jen správce), žádost o přístup
  (bez přihlášení, z odkazu `…/#/zadost`) a její schválení nebo zamítnutí (jen správce).
- `supabase/functions/ai` – konektor pro AI (MCP přes HTTP): Grok a Claude do něj vloží odkaz `…/functions/v1/ai/<klíč>`
  ze Správy → 🤖 AI; nástroje provede databáze (`db/034`). Nasadit s vypnutým ověřením JWT (klíč ověřuje databáze).
- `supabase/functions/ai-chat` – 💬 chat s AI přímo v appce (tlačítko 💬 vpravo dole na každé stránce, nebo Více → Chat s AI; správce, zaměstnanci a brigádníci se zapnutým chatem, každý jen se svými nástroji podle `NASTROJE_ROLE` = `db/039`): Gemini zdarma (klíč vloží
  správce v Moje AI, funkce ho ověří a uloží do Vault), sama vybere nejlepší model, který klíč zdarma smí, s nejvyšším
  myšlením; při minutovém limitu počká, kolik Google řekne, a zkusí stejný model, při denním limitu model přeskočí do
  půlnoci v Kalifornii (tehdy se limity obnovují) a vezme další; pokyny = pravidla + celý `ai/navod.md`; nástroje (`nastroje.ts`) jsou stejné jako
  konektor `ai` a provádí je databáze (`db/037`). Nasadit s vypnutým ověřením JWT (přihlášení ověřuje sama). Testy:
  `test/test_ai_chat.mjs` (s Deno i celá funkce bez sítě).
- `supabase/functions/zaloha` – noční záloha celé databáze a fotek na Google Disk a na server webu (viz Záloha a obnova).
- `supabase/functions/panel-bot` – schránka pro bota tržeb: přijme screenshoty obrazovky panelu (klíč bota),
  dá je skriptu ke čtení a jistý výsledek zapíše do Počítadel (verify_jwt vypnuté, klíč ověřuje sama).
- `supabase/functions/faktury` – archiv všech faktur: od skriptu Gmailu (klíč `mkv_…`) nebo od správce z appky přijme
  PDF, strojovou fakturu ISDOC nebo text z fotky, přečte ji (`npm:unpdf@2.2.3`, univerzální čtečka `faktura.js`, žádná
  AI; testy `test/test_faktury.mjs` a `test_faktury_funkce.ts`) a zapíše do `faktura` i se souborem v úložišti
  `doklady`. Faktury za energie zapíše i do `vyuctovani` (`vyuctovani/cteni.js`, `test/test_vyuctovani.mjs`). Co nejde
  přečíst celé, má stav `kontrola`; ručně opravenou fakturu nepřepíše (verify_jwt vypnuté, klíč i přihlášení ověřuje sama).
  Starší funkce `vyuctovani` uměla jen faktury za energie, zůstává kvůli starším verzím appky.
- `supabase/functions/trh` – každé ráno doplní burzovní cenu elektřiny (energy-charts.info, záloha OTE), kurz eura
  a teploty v Kralupech (otevřená data ČHMÚ), dopočte faktury, které chodí jen jako odkaz, spustí stejné vyhodnocení
  jako appka (`js/naklady.js`, `js/spotreba.js`) a nové podezřelosti pošle správci do telefonu. Žádná AI, jen veřejná
  data (verify_jwt vypnuté, klíč z Vaultu ověřuje sama; testy `test/test_spotreba.mjs`, `test_lide.mjs`, `test_trh_funkce.ts`).
- **Nasazení funkcí `faktury` a `trh`:** v Supabase je jen `index.ts` s jedním řádkem, který načte přesnou verzi
  z tohoto repozitáře podle commitu: `import 'https://raw.githubusercontent.com/myckakralupy-coder/mycka-servis/<commit>/supabase/functions/<funkce>/index.ts';`
  Po změně funkce, `js/naklady.js`, `js/lide.js`, `js/spotreba.js` nebo `js/logika.js` se nasadí znovu s novým commitem.
- `google/faktury.gs.txt` – skript Gmailu (účet myckakralupy@gmail.com): každou hodinu najde nové e-maily s fakturou
  (PDF, ISDOC, fotka, odkaz) a pošle je funkci `faktury`; fotky a skeny převede na text Google zdarma (služba Drive API).
  Appka ho zkopíruje i s klíčem (Správa → Nastavení → 🧾 Faktury z e-mailu), funkce `nastavit` projde poštu od roku 2025
  a zapne hodinovou kontrolu; vlákna dostanou štítek „Myčka/Faktury“.
- `scripts/panel_bot.mjs` + `.github/workflows/panel-bot.yml` – denně po 18. hodině a koncem měsíce po 23:30 přečte nové screenshoty od bota
  (stejně jako telefon, každý obrázek dvakrát v jiné velikosti; jisté je jen to, co se shodne). Potřebuje tajný údaj
  repozitáře `PANEL_BOT_KLIC`; do veřejného výpisu nepíše žádná čísla.
- `scripts/panel_robot.mjs` + `.github/workflows/panel-robot.yml` – robot panelu: přihlásí se do M2Web a na vzdálenou
  obrazovku panelu a udělá příkaz – Ekonomika (tržby do Počítadel), motohodiny (SERVICE → OPH), snímek přehledu
  SYSTEMS – GEN a kontrola chyb na něm (viz Bot tržeb a Velín). Spouští ho databáze tlačítky v appce, Ekonomiku poslední
  den v měsíci ve 23:30, motohodiny každý večer ve 21:00 a kontrolu v nastaveném intervalu (výchozí půl hodiny), když
  nikdo není v práci.
  Potřebuje tajný údaj `PANEL_ROBOT` a v appce GitHub token.
- `scripts/pocasi.py`, `scripts/navstevnost.py`, `scripts/provoz_pocasi.py` + `.github/workflows/data.yml` – každou hodinu
  předpověď ČHMÚ (`pocasi.json`) a auta z kamer (`navstevnost.json`), jednou denně vliv počasí na provoz (`provoz_pocasi.json`).
  Kamery (MyckaCam) pouští jen s přístupem: adresa s klíčem je v tajném údaji `MYCKACAM_STAV`, do kódu nepatří.
- `scripts/import_sql.mjs` – jednorázový převod dat z Notionu do SQL (výstup je soukromý, do repozitáře nepatří).
- `vendor/tesseract` – čtení čísel z fotek panelu přímo v telefonu (Apache 2.0).
- `js/data.js` – zápisy bez signálu čekají ve frontě telefonu. Výpadek databáze (502, 503, 504, 429…) se bere stejně jako
  chybějící signál: čte se z kopie, zápis počká a nikdo se neodhlásí. Co server po odeslání odmítne, ukáže červený pruh
  nahoře (`js/obrazovky/neodeslane.js`) i s důvodem, jde to zkusit znovu, nebo zahodit.
- `sw.js` – appka se otevírá rovnou z kopie v telefonu, i bez signálu nebo na slabém. Po každé změně appky přegenerovat:
  `npm run sw` (jinak se změna do telefonů nedostane; hlídá to `test/test_sw.mjs`).
- `docs/` – [spuštění zkušebního provozu](docs/spusteni.md), [propojení s webem a Klubem](docs/hlaseni-zavad.md).

## Denní rutina: co se nedělá a kdo je hříšník

Hladina oleje, šneky, umýt pistole a spáry mezi panely se odškrtávají po boxech v jednom řádku vedle sebe (`V_RADE`
v `js/obrazovky/rutina.js`; v Boxech nahoře, v Úklidu na svém místě). Nahoře v rutině a u položek je vidět, co se v předchozích dnech nestihlo (`js/obrazovky/rutina.js`, výpočty
`dnyRutiny`, `nedelaneDny`, `kdoVynechal`, `hrisniciRutiny` v `js/logika.js`). Appka stáhne za posledních 30 dní jen to,
kdo co odklikl (`rutinaOdkliky`, po tisících řádcích), a uložené seznamy dnů. Od včerejška dozadu počítá dny, kdy položka
do rutiny patřila a nikdo ji neodklikl (✓ i ! je odkliknuto); dny, kdy v rutině nebyla (tlak jen po, út, čt, pá, zimní
položky), přeskočí, a den, kdy rutinu nikdo neotevřel, se počítá taky. Jen včera = ⏰ „včera se nestihlo“, 2 a víc dní
po sobě = ❗ „3 dny neuděláno“ (Michal 11. 12.). U položek je i 😈 kdo to vynechal: kdo ten den dělal stejnou část
rutiny, jinak kdo byl v práci, jinak kdo dělal cokoli z rutiny – správce sám se nepočítá. Nahoře je největší hříšník za
posledních 7 dní (kolik vynechaných úkonů). Hříšníky vidí celý tým stejně (Michal 12. 12.: „Ať vidí všichni všechno
a počítej to od pondělí“): kdo byl který den v práci, dává všem funkce `rutina_v_praci` (`db/045`, jen den a člověk
z docházky, bez časů, nejvýš 40 dní dozadu). Dny před nastavením `hrisnik_od` (výchozí 14. 12. 2026, `js/vychozi.js`) se
do hříšníků nepočítají; do toho dne je v rutině nahoře 📣 upozornění, že se to bude počítat a uvidí to všichni (i s varováním,
že když se bude švindlovat a odklikávat bez kontroly, přibude před každým úkonem odklikávání startu a AI kontrola z kamer), a dokud
se nepočítá celý týden, stojí tam „od pondělí 14. 12.“ místo „za 7 dní“. ⏰ a ❗ s počtem dní se počítají dál jako dřív.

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

## Docházka a výplaty

Každý, kdo chodí do práce, vidí v Docházce svou výplatu za své výplatní období (týden končící výplatním dnem, nebo
kalendářní měsíc – nastavuje se u člověka ve Správě → Lidé): odpracované hodiny, sazbu, mzdu, zálohy s datem a kolik
zbývá k výplatě; toto a minulé období. Zálohu si zapíše sám (datum nejvýš 7 dní zpátky, opravit nebo smazat ji jde
24 hodin, vyplacenou už ne); záloha se odečte v tom období, kam patří její datum. Cizí docházku, sazby ani zálohy
nevidí – hlídá to databáze (`db/027`).

**⏱️ Přetažení přes 8 hodin** (Michal 19. 12.: „potřebuji mít, aby se proplácelo pouze 8 hodin… zapsat důvod přetažení a já
to buď odsouhlasím a čas se připíše do plusu, a nebo ne a čas se neproplatí“, „Strop je 8:00, ať je to kdokoliv. Docházka se
sčítá“; `js/obrazovky/pretazeni.js`, `db/058`): čas všech zaměstnanců a brigádníků se za den sčítá, jak šel. Kdo pracuje po
vyčerpání stropu, má přetažení a to se proplatí, jen když ho správce schválí. Po ODCHODU se appka zeptá na důvod (od 5 minut),
dopsat jde 7 dní. Správce rozhoduje na úvodu nebo v Docházka → Všichni, i bez důvodu, a může to změnit, dokud období není
Vyplaceno. Platí od nastavení `pretazeni_od`; změna stropu v Nastavení přepočítá i dny od tohohle data. Stejně se počítají i
Náklady → Lidé a funkce `trh`. Sekce se v appce objeví, až je migrace v databázi.

Správce má Docházka → Všichni (`#/dochazka/vsichni`): výplaty všech (minulé a toto období, kolik vyplatit, Vyplaceno
jedním ťuknutím za celé období – úseky i zálohy), zálohy, které si lidi zapsali, docházku všech po dnech za libovolný
měsíc (filtr na člověka, ťuknutím na úsek oprava nebo smazání, přidání úseku komukoli, součty za měsíc, chybějící
odchody a dny nad denním limitem). U každého člověka jsou všechna výplatní období i starší („Starší období“).

**Upravit docházku komukoli** (`#/dochazka/upravit?osoba=…&den=…`, `js/obrazovky/dochazka_uprava.js`, jen správce;
Michal 23. 12.: „potřebuju ještě mít možnost přepisovat ostatním docházku“): vybere člověka a den a časy přepíše rovnou
v políčkách, přidá nebo smaže úsek, změní mu den, dnes zapíše příchod nebo odchod za něj. Co se má uložit, spočítá
`zmenyDne` (logika.js); ukládá se přes `dochazka_uprav/pridej/smaz` (db/018), takže každá změna je v záznamu změn. Vede sem
tlačítko na úvodu, v Docházce, u člověka i v přehledu všech. Karta „Chybí odchod“ ukazuje úseky bez odchodu všech lidí bez
ohledu na stáří (`dochazkaBezOdchodu`), protože se počítají jako 0 h; upozorní na ně i „Vyplaceno“. Bez signálu se oprava
neuloží (do fronty nejde) a appka to řekne.

Po ťuknutí PŘÍCHOD vyskočí okno se zápisníkem „📍 Při příchodu do práce“ (Michal 7. 12.: „Když si píchnu, vyskočí to
na mě.“): úkoly a poznámky, které ten člověk vidí, nejsou hotové a ještě mu nevyskočily. Úkol jde v okně rovnou
odškrtnout, „Připomenout i příště“ ho nechá na další příchod; ostatní se zapamatují v databázi (`db/036`), takže na
jiném telefonu znovu nevyskočí. Bez signálu se vezme kopie v telefonu. V zápisníku je nadpis (první řádek) a podrobnosti
pod ním ve dvou polích jednoho rámečku.

Stejně funguje „🚪 Při odchodu z práce“ (Michal 10. 12.: „přidej upozornění při odchodu z práce“): po ťuknutí ODCHOD
a potvrzení (a po posypu, když je potřeba) vyskočí okno „🚪 Než odejdeš“ ještě před zápisem odchodu. Úkol jde odškrtnout,
„Připomenout i příště“ ho nechá na další odchod, „Odejít“ zapíše odchod a zbytek se zapamatuje v databázi (`db/040`);
„Zpět – ještě neodcházím“ odchod nezapíše a okno vyskočí při dalším ťuknutí ODCHOD znovu. Okno odchod nikdy nezablokuje
(bez signálu a bez kopie v telefonu se odchod zapíše bez něj). V menu se zápisník jmenuje „Zápisník / upomínky“ a rychlá
volba připomínky je „Dnes v 15:00“ (dřív 18:00 – Michal 10. 12.: „v šest už tam nikdo nebývá“).

## Bot tržeb

Bot (tlačítkem v appce a poslední den v měsíci ve 23:30) pošle screenshot obrazovky panelu (Ekonomika → TOTAL, záložky CASH CZK a CREDIT CARD)
na `https://mylyuujwzcvfsenkhmal.supabase.co/functions/v1/panel-bot` (POST multipart/form-data, pole `obrazek`,
nepovinně `cas`, hlavička `Authorization: Bearer <klíč>`). Klíč vytvoří správce ve Správě → Nastavení → 🤖 Bot tržeb
(ukáže se jen jednou, v databázi je jen otisk) a vloží ho do bota i do GitHubu jako `PANEL_BOT_KLIC`.
Jistý výsledek se zapíše do Tržeb → Počítadla sám i s obrázkem; nejistá čísla čekají v Počítadlech na kontrolu
vedle obrázku a co skript nepřečte, přečte telefon jedním klepnutím.

Botem je robot na GitHubu (`scripts/panel_robot.mjs`, Michal 4. a 5. 12. 2026). Cesta: M2Web (Talk2M: účet, jméno, heslo) →
zařízení Ehrle_PL_CZ_K_Kralupy → Touchpanel (VNC v prohlížeči, heslo VNC) → stránka, na které panel zrovna je (obvykle
SYSTEMS – GEN) → BACK až do hlavního menu → ECONOMICS → PIN → ECO / TOTAL → záložky CASH CZK a CREDIT CARD → BACK
do hlavního menu → SYSTEMS (obrazovka 1280 × 800, robot bere přesné pixely). Kliká jen na tato místa; BACK zmáčkne jen
tam, kde ho na obrazovce našel a přečetl (nejvýš 6× za sebou), a stránku bez BACK nechá být. Každou obrazovku nejdřív
pozná (Tesseract) a když po klepnutí nenaskočí ta očekávaná, dál nepokračuje (panel reaguje až za 3–6 s, robot čeká až 15 s).
PIN zadá jen při 3 zbývajících pokusech a po špatném PINu to znovu nezkouší, takže panel nikdy nezamkne. Na konci –
i po chybě – vždycky opustí Ekonomiku a nechá panel na SYSTEMS; když se to nepovede, napíše to do appky.
Zkouška bez Ekonomiky: na GitHubu Actions → Robot tržeb → Run workflow s `duvod` = `zkouska` (jen cesta do menu a zpět
na SYSTEMS, nic nefotí ani nezapisuje). Údaje jsou v tajném údaji repozitáře `PANEL_ROBOT`
(víceřádkový text `ucet=…`, `jmeno=…`, `heslo=…`, `vnc=…`, `pin=…`).
Spouští ho databáze (`db/026_robot_trzeb.sql`) přes GitHub API workflow_dispatch: tlačítkem „🤖 Vyfotit panel a zapsat“
v Tržby → Počítadla a vždy poslední den v měsíci ve 23:30 pražského času (pg_cron na minutu přesně, ve 23:45 ještě
jednou, když první běh nedopadl). Token GitHubu (fine-grained, jen mycka-servis, Actions: Read and write) vloží správce
ve Správě → Nastavení → 🤖 Bot tržeb; uloží se do Vaultu a zpátky se neukáže. Robot hlásí průběh (`robot_stav`
s klíčem bota) a appka ho ukazuje u tlačítka.

## Velín: servis, web a Klub dohromady

Servisní aplikace je velín (Michal 5. 12. 2026: „WEB, klub a servis by měly být co nejvíc provázané, ať se data neposílají
napřeskáčku sem tam a něco nevypadne“). Všechno o provozu se řídí a sbíhá v servisní databázi; server webu
(`api.myckakralupy.cz`, repozitář mycka-api) je brána ven – A5, kamery, e-maily, oznámení do telefonů, web a aplikace
Klub. Mezi nimi vedou jen tři cesty:

1. **databáze → web: události** hned po změně (odstávky, úkoly a závady, připomínky ze zápisníku, opravy docházky) –
   jeden endpoint `/api/servis/udalost` (`db/004`),
2. **web → databáze: hlášení a upozornění** od zákazníků a z webu (`nahlasit_zavadu`, `upozornit`),
3. **data z A5**: databáze si každý den ve 20:00 (a tlačítkem Stáhnout teď ve Flotilách) řekne serveru o souhrn
   a server pošle všechno najednou jednou funkcí `flotily_z_a5`: útratu karet s osobním číslem po měsících a od verze
   serveru 1.38 i platby po dnech a zařízeních (`a5_den`: platební karta zvlášť od karet a QR kódů s osobním číslem).

Panel myčky má jednoho robota s příkazy (`robot_beh.prikaz`) a jednu schránku (`panel-bot`): Ekonomika (tržby,
Tržby → Počítadla), motohodiny, přehled panelu a kontrola chyb (Servis → 📟 Panel, jen správce). Další příkazy přibudou stejnou cestou:
nový příkaz v `robot_beh`, větev v `scripts/panel_robot.mjs` a tlačítko v Servis → Panel.

**Servis → 📟 Panel** (`js/obrazovky/panel.js`): „📺 Zobrazit přehled teď“ – robot se přihlásí, dá panel na SYSTEMS –
záložku GEN (Michal 5. 12. večer: „bude ukazovat vždy systém, kde je přehled funkčnosti“) a vyfotí ho; zmáčkne jen BACK,
SYSTEMS a záložku GEN (najde ji podle nápisu, a jen když nesvítí), a když už panel na přehledu je, nic. Stránku bez BACK
(hlášení) vyfotí, jak je. „🚨 Kontrola chyb na panelu“ (`db/031`, Michal: „každou půlhodinu otevři systém hlavní
přehled, zkontroluj chyby a kdyby se objevila nějaká chyba, pošli to všem do aplikace jako alert i na osobní e-maily
… jen když není nikdo v práci“): pg_cron po 5 minutách zavolá plán a ten spustí robota v mřížce od 0:07 podle
intervalu z Panelu (`db/035`, Michal 7. 12.: „potřeboval bych nastavování, po jakém intervalu“ – 10 min až 6 h, výchozí
30 min = 7. a 37. minuta), když je kontrola zapnutá, nikdo nemá otevřenou docházku a robot nedělá nic jiného; kolem
večerních motohodin (20:50–21:30) a Ekonomiky poslední den v měsíci (po 23:20) nezačne. Tlačítko „Zkontrolovat teď“
kdykoli. Fotku přehledu robot pošle při každé kontrole (Michal 7. 12.: „vidím poslední fotku panelu ve 23:29“) – bez
chyby do `spravce/panel/system/` (jen správce), se zvýrazněnou chybou do `panel/chyby/` (tým u chyby); v Panelu je
vždy ta nejnovější. Robot na přehledu
najde červená pole (hlášky panelu svítí červeně: souvislá červená plocha aspoň 24 × 12 px, z poloviny vyplněná –
oblouky budíků a čára pod lištou se nepočítají), dvakrát ze dvou snímků 3 s po sobě, přečte nápis v poli a popisek
nad ním (WSPMP, FRWAT…). MOTOVLOD („není chyba, nemáme kotel – tuto hlášku úplně ignoruj“) přeskočí: nápis kdekoli
i celé pole pod čerpadlem WSPMP (x 442 / y 209), robot i databáze. Nová chyba = řádek `panel_chyba` (vidí ho celý tým
na úvodní obrazovce – červená karta s fotkou přehledu, kde je chyba žlutě orámovaná, a jednou vyskakovací okno)
a jedna událost pro server webu za kontrolu: oznámení do telefonů celému týmu (jako závady – i mimo směnu) a e-mail
na osobní adresu každého člena týmu. Chyba, která svítí dál, se znovu nehlásí; když zmizí, zmizí i z appky (vrátí-li
se do 2 hodin, znovu se nehlásí). Do veřejného výpisu na GitHubu jdou jen počty. „📣 Vyzkoušet upozornění všem“
pošle celému týmu zkoušku (označenou ZKOUŠKA, nejvýš jednou za 10 minut).

**🟢 Hlídač – robot zůstává přihlášený** (`db/038`, Michal 7. 12.: „robot by mohl zůstávat přihlášený kvůli
zjednodušení a přihlašovat se jen, když bude odhlášený“ – „myslím na panel a focení systému“ – „kdyby zůstával
přihlášený, udělej ještě po 5 minutách do výběru“): plánovaná kontrola spustí jeden běh robota s příkazem `hlidac`,
který se do M2Web přihlásí jednou a pak se každých ~20 s ptá databáze, co dělat (`robot_hlidac_dalsi`). Každý běh
(kontrola, snímek, motohodiny, Ekonomika – i tlačítka z appky) udělá hned. Obrazovku panelu otevře na každý běh zvlášť a
hned ji zavře (viz Modem níž). Spouští se jen při kontrole častější než jednou za hodinu. Skončí sám, když je někdo v práci, kontrola je vypnutá, nebo po
5 h 40 min (GitHub dovolí 6 h) – další kontrola spustí nového; zaseknutý běh po 8 minutách ukončí. Když hlídač neběží,
všechno jde jako dřív samostatným během. Interval kontroly jde nově i na 5 minut. Vypnout hlídače: `nastaveni.robot_hlidac
= false`. Instalace prohlížeče a čtení se pamatuje mezi běhy (`actions/cache`), systémové knihovny se stahují jen když
chybí – samostatný běh tak trvá místo ~4 minut asi minutu.

**🔌 Připojování k panelu** (`db/055`, Michal 15. 12.: „Potřebuji mít vypínací a zapínací všechny připojování k panelu u
sebe.“): karta s vypínači nahoře v Servis → Panel a ve Správa → Nastavení – pravidelná kontrola chyb (`robot_kontrola`), večerní
motohodiny (`robot_motohodiny`), tržby na konci měsíce (`robot_ekonomika`), tlačítka a AI (`robot_rucne`) a jeden na všechno
najednou (co bylo zapnuté, se pamatuje v `robot_predtim`). Robot se před každým připojením zeptá funkce `panel-bot` (akce `smi`)
a bez svolení se nepřipojí; databáze vypnutý běh na GitHubu ani nespustí (`robot_smi`). Seznam je `PRIPOJENI_PANELU`
v `js/logika.js`, karta `js/obrazovky/pripojovani.js`. Lidi v M2Web a eCatcheru appka nevypne.

**📶 Modem a jeho data** (`db/053`, Michal 15. 12.: „Zjisti co může být za problém že se modem vždy po několika
přihlášeních deaktivuje.“): modem Ewon v panelu jede přes LTE a SIM s daty na měsíc. Sám bere asi 100 MB měsíčně, ale
otevřená obrazovka panelu bere data pořád. Robot ji 7.–8. 12. držel otevřenou 28 hodin a modem pak zůstal bez internetu
(M2Web: OFFLINE). Proto teď: obrazovka jen na chvíli, po každém běhu se zapíše, kolik dat přišlo (`robot_spojeni` →
`robot_data`), pravidelná kontrola má měsíční příděl (`nastaveni.robot_data_limit_mb`, výchozí 1500 MB, 0 = bez limitu).
Když M2Web hlásí modem offline, robot se k panelu nesnaží, zkusí to znovu za 6 hodin (motohodiny jednou večer), správci
přijde jedno oznámení a druhé, až modem naskočí. Servis → Panel → 📶 Modem na myčce. Když se obrazovka neotevře z jiného
důvodu, pošle robot do appky snímek toho, co M2Web ukazuje. Číslo SIM: `nastaveni.spravce_modem_sim` (jen text do rady).
Stropy jsou dva a oba po měsících: data SIM a účet Talk2M (verze zdarma 3 GB přenosů za celý účet, po překročení se do konce
měsíce nikdo nepřipojí). Kabel z modemu do routeru na myčce vyřeší jen SIM, příděl pro robota má smysl i pak.

**🖼️ Galerie panelu** (`db/035`, Michal 7. 12.: „galerii chci mít sdruženou pro všechna čtení panelu oddělené záložkami
systém (uchovat posledních 40 obrázků, zbytek mazat), motohodiny (taky 40 obr.) a … ekonomiky, tu nemazat“): v Servis →
Panel rozbalovací karta se záložkami **Systém** (přehled z kontrol a snímků, chyba červeně orámovaná), **Motohodiny**
(obrazovka OPH s přečtenými čísly) a **Ekonomika** (obrazovky z Ekonomiky v Počítadlech – od robota i z telefonu – a co
ještě čeká ve schránce bota), po 20 fotkách s „Starší fotky“. Úklid dělá schránka `panel-bot` po každém obrázku od
robota (`robot_galerie_uklid`): Systém a Motohodiny drží 40 posledních fotek (fotka chyby, která v appce ještě svítí,
zůstane; smazaná fotka zmizí i od odečtu motohodin), „co robot viděl, když něco nevyšlo“ u 10 posledních běhů,
Ekonomiku nemaže nikdy.

**🧂 Posyp dvakrát denně** (`db/033`, Michal 6. 12.: „když bude naměřená teplota pod minus dva a níž a prognóza trend
klesající … musí se sypat, když se přijde do práce a před odchodem z práce. Upozorňovat toho, kdo je na směně.“):
pravidlo počítá appka z `pocasi.json` (`logika.js` → `pravidloPosypu`): stanice ČHMÚ Kralupy naměří −2 °C a méně
(bez měření předpověď na teď) a podle předpovědi ALADIN se v příštích 2 hodinách neoteplí nad nulu. Pak appka toho,
kdo je v práci, po prvním příchodu dne založí výzvu „po příchodu“ (do 3 hodin od příchodu) a tomu, kdo odchází
poslední, se při ťuknutí ODCHOD ozve „Než odejdeš: posyp“ (✓ Posypáno – odcházím / Není třeba sypat / Zpět). Karta
na úvodu má ✓ Posypáno, ⏰ Odložit (15 min · 30 min · 1 h · 2 h · 4 h – databáze to připomene i do telefonu) a Není třeba sypat;
stejné ⏰ Odložit mají hlášky, odhrnutí sněhu a připomínky ze zápisníku (odklad bez výzvy v databázi drží telefon, `js/odklady.js`); posyp do
2 hodin předtím výzvu vyřídí hned. Oznámení do telefonu (`posyp_pripominky`, pg_cron po 5 minutách, přes server webu
1.42 – událost `posyp_vyzva`) dostane jen ten, kdo je v práci (běží mu docházka, nebo má podle rozpisu směnu):
10 minut po vzniku výzvy, pak po 30 minutách (nejvýš 6×), po odkladu hned; v nočním klidu nic. Při sněžení zůstává
odhrnout → posypat (posyp platí 6 hodin); bez výzev (bez signálu, starší databáze) se při mrazu posype jako dřív.
Posyp se nezapisuje dvakrát (`db/048`, Michal 12. 12.: „koukni, jestli se něco v rutině nezdvojuje“): posyp z karty
odklikne v dnešní rutině „Posypat kolem boxů ❄️“ (poznámka „Posypáno na kartě Posyp“) a odkliknutí té položky v rutině
zapíše posyp s důvodem `rutina` (když za poslední 2 hodiny žádný není) – vyřídí tím výzvu a razítko na kartě uvidí
všichni. „Posypat nevyhřívané části betonu u Boxu 5“ zůstává zvlášť. Pruh nahoře v rutině počítá, co se včera
nestihlo, jak to tehdy v rutině bylo: po přepnutí položky na boxy (pistole, spáry) je včerejší jedna položka
za celou myčku pořád jedna, ne pět (`nestihnute` v `dnyRutiny`).

**🤖 AI ovládá appku** (`db/034`, `supabase/functions/ai`, `ai/navod.md`, Michal 6. 12.: „potřebuju, aby appku mohla
ovládat AI, která do appky bude přistupovat zvenku … a rád bych měl přístup do své AI přímo z aplikace, ale bez placené
API“): správce ve **Správě → 🤖 AI** (i Více → Moje AI) vytvoří pro každou AI odkaz – konektor MCP, který si vloží do
Groku (grok.com/connectors → New Connector → Custom) nebo Clauda (Nastavení → Konektory → Přidat vlastní konektor).
Odkaz se ukáže jen jednou (v databázi je otisk), jde kdykoli zrušit, nejvýš 10 platných a 60 volání za minutu. AI jedná
jménem správce, který odkaz vytvořil (podpisy jako v appce), zápisy nesou „🤖 AI (název)“ a každé volání je v záznamu
(90 dní). Čte přehled, docházku, závady a úkoly, servis, motohodiny, rutinu, zápisník, nákupy, sklad, kontakty, návody,
tržby, panel a lidi; zapisuje závady a úkoly, servisní úkony, motohodiny, zápisník, nákupy, docházku (jen s důvodem –
jde do záznamu změn), rutinu a posyp a pouští robota panelu (snímek, kontrola). Mazat, vyplácet, měnit lidi, nastavení,
odstávky a tržby nemůže. Úplný návod pro AI je veřejně v `ai/navod.md` (bez jmen, čísel a klíčů) – nástroj `navod`.
Karta „Zeptat se AI“ otevře Grok nebo Claude s předvyplněnou otázkou (grok.com/?q=…, claude.ai/new?q=…) – běží
v předplatném, žádné API.

**🛡️ Hlídač** (`db/032`, Michal 5. 12.: „když jakékoliv oznámení nevyjde, nebo nějak ta kontrola nebo automatická akce,
ať vyskočí notifikace jen mně“): co se nepovede, zapíše se do `hlidac` a server webu pošle oznámení do telefonu jen
správci (bez jeho telefonu e-mailem majiteli), stejný problém nejvýš jednou za pár hodin. Databáze se každých
10 minut (`hlidac_kontrola`, pg_cron) podívá na: automatické akce pg_cron, které spadly; večerní motohodiny a tržby
konce měsíce, které nevyšly; kontrolu panelu, která nevyšla dvakrát po sobě; události a upozornění pro server webu,
které se tam nedostaly (`web_poslat` si zapisuje, co poslal – `web_odeslano`); Fio, data z A5 a noční zálohu (chyba,
nebo dlouho nic). Server webu hlídá svou stranu (upozornění, které se ani na třetí pokus nedoručilo, telefon, který
zrušil odběr, jeho automatické akce) a zapíše to sem (`hlidac_z_webu`). Zrušený odběr (Michal 12. 12.: „Proč mi
zrušil odběr? … zaměstnanci to nebudou pořád dělat.“): Chrome od podzimu 2025 sám bere povolení oznámení webům, které
posílají hodně oznámení bez klepnutí (nainstalovaným appkám ne). Appka proto při každém otevření zkontroluje odběr
v telefonu: zmizel-li nebo ho prohlížeč vyměnil a povolení zůstalo, udělá nový a pošle ho serveru sama (`obnovit`
v `js/oznameni.js`); když prohlížeč vzal i povolení (`stavTady` = ztraceno), ukáže na úvodu kartu „Oznámení ti přestala
chodit“ se Zapnout znovu (jedno klepnutí) a radou dát si appku na plochu. V Servis → Panel je seznam za týden
a „Vyzkoušet (jen mně)“, na úvodní obrazovce správce karta s tím, co ještě nevzal na vědomí. „⏱️ Motohodiny z panelu“ – každý večer ve 21:00 (vypnout jde tamtéž,
když první pokus nevyjde, zkusí to ve 21:15 znovu) a tlačítkem Přečíst teď. Robot jde z jakékoli stránky přes BACK
do hlavního menu → SERVICE → záložka OPH (obě tlačítka najde podle nápisu na obrazovce), přečte WASH BAY 1–5 dvakrát
po sobě z různých snímků (platí jen shodná čísla, každé ještě jednou jiným čtením) a vrátí panel na SYSTEMS. Databáze
(`robot_motohodiny`) zapíše jen to, co sedí jako v appce (ne míň než minule, ne víc než 24 mth za den), ruční dnešní
odečet nepřepíše a k odečtu přidá fotku obrazovky OPH. Kdyby SERVICE chtěl PIN, robot žádný nezadá a ohlásí to
(PIN pro SERVICE jde doplnit do `PANEL_ROBOT` jako `pin_servis=…`). Když něco nevyjde, pošle do appky i obrázek
obrazovky, kterou viděl (jen správce, drží se u posledních 10 běhů). Večerní odečet robota stačí na den odečtu – ráno
se nikdo nemusí ptát. Na úvodu (Dnes) zapisování motohodin není (Michal 7. 12.), ručně jdou zapsat v Servisu → ⏱️ Motohodiny.

## Sklad chemie, katalog zařízení, voda a energie (Michal 12. 12.)

**🧪 Chemie** (Nákup a sklad → Chemie): chemie je díl s okruhem `chemie`, ve skladu dílů není. Vzít kanystr = ťuknout
na **−1** u položky. V detailu **+ Přišlo** (s cenou za kus – uloží se k položce), **− Vzal jsem** a **📋 Spočítat**;
tlačítko **📋 Inventura** projde všechno najednou (zapíše se jen vyplněné, rozdíl proti appce jako pohyb). Appka
z pohybů spočítá spotřebu za den (stav před 60 dny + co přišlo − stav teď) a na kolik dní zásoba vydrží; po 30 dnech
bez spočítání připomene inventuru. Doručený nákup chemie se naskladní jako příjem. Pohyby z Notionu (od 1. 7. 2026)
jsou převzaté s původními daty.

**🔧 Katalog zařízení** (Více → Katalog zařízení): převzatý z Notionu „Zařízení“ – výrobce, model, výrobní číslo,
parametry, rok a místa (boxy, vysavače, technická místnost). Hledání a filtr podle místa; „ověřit na štítku“ u údajů,
které nejsou jisté. Upravuje správce (i fotky štítků).

**💧 Voda a energie** (Více → Voda a energie): stav vodoměru zapíše kdokoli z týmu (den jen jednou, oprava = zapsat
znovu, kontrola proti sousedním odečtům a varování při neobvyklé spotřebě); appka ukáže spotřebu mezi odečty a po
měsících. **🧾 Vyúčtování** (jen správce): faktury za energie od pronajímatele chodí e-mailem jako
PDF – skript Gmailu je pošle funkci `faktury`, ta je přečte a zapíše (kWh, m³, GJ, Kč bez DPH, položky, PDF).
U vyúčtování appka porovná vodu s vodoměrem za stejný měsíc a spočítá kWh, litry a Kč na motohodinu boxů. PDF jde
nahrát i ručně, vyúčtování jde zapsat a opravit ručně. Faktury 05/2025 a 02/2026 jsou převzaté z Notionu.

**📈 Rozbor** (Voda a energie → Rozbor, jen správce; Michal 12. 12.: „vývoj spotřeby a ceny za jednotku, přehledy spolu
s provozem, abych odhalil úniky, a upozornění na nestandardní výkyvy“): po měsících z vyúčtování spojí spotřebu
s provozem – motohodiny boxů, auta z kamer (jen celé měsíce, od 25. 9. 2026), tržby – a ukáže graf vybrané veličiny
(l, kWh, MJ a Kč na motohodinu, m³, kWh, GJ, motohodiny, energie v % z tržeb) s čárkovanou obvyklou hodnotou (medián), vývoj cen za jednotku
(silová elektřina, s ní i správa el. zařízení, voda, teplo), tabulku měsíců s provozem a vodoměr mezi odečty.
Měsíce, kde motohodiny jen odhaduje z řídkých odečtů, jsou v grafu bledé a výkyvy spotřeby se u nich nehlásí
(změřené = u ≥ 80 % boxů odečet nejvýš týden od začátku i konce měsíce, prakticky od srpna 2026).

Nahoře karta **⚠️ Nestandardní výkyvy** (prahy `VYKYVY` v `js/logika.js`): cena za jednotku proti minulému vyúčtování
(silová elektřina nad 10 % = oranžová, nad 25 % červená; správa nad 5 %; voda a teplo nad 3 %; za rok elektřina nad 25 %),
spotřeba na motohodinu proti stejnému měsíci loni, jinak proti mediánu stejné sezóny (topná říjen–duben, aspoň 3 měsíce):
víc než +25 % (nad +50 % červená) nebo podezřele míň než −30 %; faktura proti vodoměru (odečty nejvýš týden od začátku
i konce měsíce, rozdíl přes 10 m³ a 5 %); vodoměr mezi odečty stejně jako Hlídání vody níž (víc vody, než odpovídá
motohodinám, nebo voda bez provozu boxů); připomínka odečtu vodoměru po 8 dnech. Nové výkyvy hlásí databáze sama (`db/043`):
po zápisu nejnovějšího vyúčtování (z e-mailu i ručně) a čerstvého odečtu vodoměru přijde správci oznámení do telefonu
a na úvodu (Dnes) se ukáže karta s odkazem do rozboru; doplňování starších vyúčtování zpětně ani opakované poslání
stejné faktury nic nehlásí.

**📷 Foto měřidla** (Michal 15. 12.: „Udělej k odečtům možnost focení vodoměrů i elektroměru a převod na čísla.“): u stavu
vodoměru, elektroměru v boudě i u testu úniku je tlačítko Vyfotit. Appka na fotce najde číslice, přečte je přímo v telefonu
(bez AI a bez signálu), vyplní políčko a ukáže zvětšený výřez; fotku na boku nebo vzhůru nohama srovná. Číslo potvrdí člověk
a fotka zůstane u odečtu (`meridlo_odecet.fotky`, úložiště `meridla/…`). Když číslo nenavazuje na minulý odečet, do políčka
se nezapíše a jde posunout rámeček. Displej elektroměru čte `prectiSegmenty` (sedm segmentů), kolečka vodoměru malá síť
(`js/cteni_kolecek.js`, váhy `js/cislice_sit.js` 27 kB, naučená `scripts/sit_cislic.py` jen na kreslených číslicích),
hledání řady a kontrola `js/cteni_meridla.js`, obrazovka `js/obrazovky/foto_meridla.js`, testy `test/test_meridla.mjs`.

**📟 Odečty v Denní rutině** (Michal 15. 12.: „Dodělej do rutin každý den zápis nebo focení elektroměru a vodoměru a
motohodin. Dej mi to do nastavení, komu to vypnout a komu ne. Dej to na první místo.“): první část rutiny jsou tři odečty –
elektroměr v boudě, vodoměr v šachtě a motohodiny boxů. Místo ✓ mají tlačítka Vyfotit a Zapsat a odškrtnou se zápisem čísla
(i bez signálu); když číslo ten den zapsal někdo jinde v appce nebo ho přečetl robot, odškrtnou se taky. U motohodin stačí
vyfotit obrazovku OPH: čísla se k boxům přiřadí podle minulého odečtu (za den nejvýš 24 hodin) a pořadí pod sebou
(`ctiMotohodiny`). **Správa → Nastavení → 📟 Odečty v Denní rutině** (první karta): přepínač u každého člověka a u každého
odečtu, uložené v `nastaveni.rutina_odecty` (`bez`, `vypnute`, `od`). Komu jsou vypnuté, ten je v rutině nevidí a nepočítají
se mu jako vynechané (`maOdecet` v `js/logika.js`); seznam dne (`rutina_den`) je pro celý tým stejný. Brigádník a nahlížející
odečty nemají. Zápis `js/obrazovky/odecty.js`, položky v databázi `db/054_rutina_odecty.sql`.

**💧 Hlídání vody** (Voda a energie → Vodoměr; Michal 12. 12.: „Někde se nám ztrácí voda, potřebuji to monitorovat
co nejlépe a vidět nejasnosti.“): stav vodoměru se zapisuje **každý den ráno** – na úvodu (Dnes) je výzva, dokud ho
dnes nikdo nezapíše (i litry za čárkou); zatím jen správci (Michal 12. 12.: „vodoměr dej jen mně upozornění, zatím“),
v Nastavení → Provoz jde zapnout celému týmu (`vodomer_vyzva`). Robot večer přečte motohodiny boxů. Z intervalů mezi odečty appka spočítá
model `voda za den = voda mimo mytí + litry na motohodinu × motohodiny` (vážená regrese za 90 dní, `modelVody`,
prahy `VODA` v `js/logika.js`; spolehlivý od 6 odečtů za 10 dní s různě rušnými dny) a ukáže:
- **❓ Nejasnosti** – co nesedí: test úniku, kde teklo; den s o 3 m³ a 40 % víc vody, než odpovídá motohodinám (model
  z předchozích dní); posledních 7–14 dní o 4 m³ a 15 % víc (malý stálý únik); voda bez provozu; bez motohodin skok
  2× obvyklé spotřeby za den; odečet jako překlep; voda mimo mytí nad 1 m³ za den (po testu úniku v běžném stavu bez
  nálezu jen info); faktura pronajímatele proti vodoměru (celý měsíc ±1 den, nebo průměr za den z aspoň 7 dní; jen
  správce); chybí odečet nebo motohodiny.
- **🔍 Test úniku** – stav i s litry, aspoň 15 minut nic nepouštět, stav znovu → litry za hodinu. Kamery hlídají, jestli
  někdo myje; když teče, zavírají se postupně části rozvodu a navazuje se dalším krokem (poznámka = co je zavřené).
  Jde i bez signálu (čas zapíše telefon). Rozběhnutý test je vidět na úvodu.
- **⚖️ Kam teče voda** – litry na motohodinu mytí a m³ za den mimo mytí, graf po odečtech (mytí / mimo mytí) a tabulka
  se servisními záznamy a závadami k vodě (filtry, ventily, hadice, bojler, osmóza, lapol…).
Do telefonu to samé hlásí hlídač (`db/044`): test úniku hned, nový odečet hned (když už jsou motohodiny), jinak večer
po robotovi.

## 💸 Náklady, faktury, spotřeba a trh (Michal 15. 12.)

Více → Náklady, jen správce. Všechno počítá appka a dvě funkce bez AI, žádné tokeny.

- **📊 Přehled** – náklady po měsících podle kategorií (faktury bez DPH za měsíc, ke kterému patří, platby z účtu bez
  faktury, hotové výplaty z výčetek), co zbývá zaplatit, odhad energií běžícího měsíce a **⚠️ Podezřelosti**. Podezřelost
  jde odkliknout („Vím o tom“), víc už se neukáže.
- **🧾 Faktury** – archiv s hledáním i v položkách, PDF, splatností a spárováním s platbami z účtu (`parujPlatby`:
  variabilní symbol, účet, částka, i jedna platba za víc faktur). Platby bez faktury se zařadí ťuknutím, stejná příště sama.
- **👷 Lidé** – kolik který člověk za měsíc stál a jestli jeho faktura sedí s docházkou (`js/lide.js`): hodiny × sazba a fix
  proti faktuře, samostatné platbě a výčetce. Počítá se podle měsíce, kdy se pracovalo; dokud faktura nepřijde, platí
  hodiny. Faktury, platby a výplaty lidí se pak v nákladech nepočítají podruhé. Jak se kdo platí, je jen v databázi
  (`nastaveni.spravce_lide_naklady`, vidí správce) a mění se na téže záložce s měsícem, od kdy to platí. Když správce
  změní sazbu, stará zůstane v historii (`sazbaDoHistorie`) a starší měsíce se nepřepočítají.
- **🔬 Spotřeba** – kolik vody, elektřiny a tepla má myčka spotřebovat podle motohodin, průtoků, štítků, počasí a směn
  (`js/spotreba.js`), proti faktuře; co je navíc, je červeně šrafované. Když se rozdíl chová jako zapomenuté topení,
  řekne kolik kW a od jaké teploty (`hledejTopeni`). Elektroměr v boudě (klimatizace + Tesla) se zapisuje tady (i vyfocením), jde tu
  změřit i průtok pistole a výkon podlahovky (průtokoměry na rozdělovači × rozdíl teplot, `vykonTopeni`).
  **🔥💧 Utíká teplá voda?** (`bilanceTeple`, Michal 15. 12.: „voda se nám ztrácí a mám podezření na tu teplou“): každý m³
  uniklé teplé vody odnese i teplo, proto se teplo navíc přepočítá na m³ teplé vody a porovná s vodou navíc – pozná, jestli
  mizí teplá voda, studená, jen teplo, nebo je delší odečtové období. Všechna voda jde přes vodoměr, teplá se ohřeje
  v kotelně a vrací se 100 m trubkou v zemi. Teplo, které se drží mrazu, najde `hledejMrazoveTeplo` (kolik kW pod 0 °C).
  Test úniku (Voda a energie) má kroky s ťuknutím a po druhém kroku se zavřenou odbočkou do kotelny řekne, jestli utíká
  teplá (`zaverTestu`). Ztrátu trubky jde změřit ze dvou teplot (`ztrataTrubky`). Vlastní vodoměr a elektroměr v boudě se mezi
  odečty porovnávají s modelem (`meridlaProtiModelu`), starší odečty jsou převzaté z Notionu („Odečty měřidel“).
- **📉 Trh** – co platíme proti burze, fixaci, distribuci, teplu z parovodu a vodě z řeky (`trh_cena` jde upravit).
- **🎛️ Proměnné** – čísla modelu (`spotreba`): měnit, vypnout, přidat vlastní proměnnou nebo spotřebič. Místo čísla jde
  napsat vzorec z jiných proměnných (`prutok * vyuziti / 100`). Zdroj štítek / odhad / ceník / změřeno / doplň. Hodnotu
  jde dopočítat z faktur (`dopocitejHodnotu`). Model se přepočítá i zpětně.

Podezřelosti: spotřeba nad model, cena nad trh nebo skok ceny, dvojí platba, po splatnosti, jiný účet než dřív,
dvakrát stejná faktura, faktura výrazně vyšší než obvykle, zdražená položka, nový dodavatel, chybějící pravidelná faktura,
faktura člověka, která nesedí s hodinami,
a po 20. lednu ceník trhu, který je ještě loňský (voda z Vltavy, distribuce, teplo – mění se k 1. lednu, zadává se ručně).
Vážné pošle funkce `trh` ráno do telefonu, každou jen jednou.

## Podněty a prodej QR a voucherů (Michal 19. 12.)

**💡 Podněty ke zlepšení, nápady** (`js/obrazovky/podnety.js`, `db/056`): zaměstnanec nebo brigádník napíše, co by šlo
dělat líp. Vidí to celý tým i se jménem (Michal: „ať je vidět, kdo s čím přišel, ať se mohou předhánět“), nahoře je pořadí
`poradiNapadu`: nejdřív podle uskutečněných nápadů, pak podle všech napsaných. Správce dá stav (nový, řešíme, hotovo,
teď ne) a může odpovědět.
Na úvodu má celý tým kartu 🏆 Nápady týmu (`kartaNapaduTymu`, Michal: „dej to viditelně“): kdo vede a poslední dva nápady.
**🔒 Jen Michal** (Michal: „možnost dát podnět tak, aby to nikdo neviděl, jen mě“): soukromý podnět (`podnet.soukromy`)
pošle databáze jen správci a autorovi, do pořadí se nepočítá. Viditelnost mění jen autor, dokud je podnět nový. Oznámení
do telefonu ani karta na úvodu neukážou jméno ani text – přečetl by je každý, kdo stojí vedle.

**🎟️ Prodej QR a voucherů** (`js/obrazovky/prodej.js`, `db/057`): kdo prodá papírový voucher (500 Kč s kreditem 550,
č. 1–50; 1 000 Kč s kreditem 1 100, č. 51–100) nebo dobije QR, zapíše to. Hotové peníze má u sebe, dokud je Michal
nepřevezme tlačítkem Vyúčtovat. Vlastní prodej správce je vyúčtovaný hned. U voucheru se píše jeho číslo (`prodej.cisla`):
stejné podruhé nejde a musí sedět k hodnotě, bez čísla se prodej zapíše až na druhé ťuknutí. Kolik voucherů je k prodeji,
mění správce v appce (Upravit počty; 19. 12. spočítáno 47 + 44). Náhledy voucherů `ikony/voucher-*.webp` mají
QR kód zakrytý – repozitář je veřejný, skutečný kód sem nepatří.

## Ohlasy z Instagramu a Facebooku (Michal 28. 12. 2026)

**📸 Instagram a Facebook** (`js/obrazovky/ohlasy.js`, `db/061_ohlasy.sql`, `062_ohlasy_tri_navrhy.sql`,
`063_ohlasy_zpravy.sql`, funkce `ohlasy`): komentáře, soukromé zprávy, označení, pozvánky ke spolupráci (collab) a recenze
v jednom seznamu „Čeká na reakci“. Ke každému napíše Claude tři návrhy (ten, který by poslal, nejkratší a z jiného konce),
odejde jen to, co majitel sám odešle. Pracuje s tím jen majitel (`ohlas_napojeni.majitel`): hlídá to databáze (RLS,
`ohlasy_jsem_majitel`) i funkce, tabulky `ohlas*` nejdou do noční zálohy a v telefonu nezůstává kopie. V ukázce se část zapne
jen v jednom prohlížeči: `localStorage.setItem('mycka.ukazka.ohlasy', '1')`.

- **Čtení**: pg_cron volá funkci každou minutu. Rychlá kontrola je pět dotazů na Metu (počty komentářů, označení, stránka
  a konverzace na Instagramu a v Messengeru), každou 15. minutu se čte všechno, od 23 do 6 h stačí po 5 minutách. Když se
  Meta blíží k limitu, funkce přibrzdí (`brzda_do`, zprávy mají vlastní limit a `brzda_zprav_do`).
- **Odpovídání**: na komentář a pod příspěvek, kde nás autor zmínil v popisku. U pouhého označení na fotce to Meta z appky
  nedovolí, text se zkopíruje a vloží ručně. Těsně před odesláním se funkce podívá, jestli tam naše odpověď mezitím není.
- **Soukromé zprávy**: jedna konverzace je nejvýš jeden čekající ohlas (všechno od naší poslední odpovědi). Z appky na ni pustí Meta
  odpověď jen 24 hodin od jeho poslední zprávy; před koncem přijde připomínka, potom se text zkopíruje a vloží v Instagramu.
  Automatická odpověď (do 4 vteřin) zprávu nevyřídí, „díky“ po naší odpovědi telefon neruší. Když mezi otevřením a odesláním
  přibude další zpráva, appka ji nejdřív ukáže. Zmínka ve Story chodí taky jako zpráva. Vyřízené zprávy se po 90 dnech mažou.
  Jestli je Meta vydává, je v `ohlas_napojeni.zpravy`: potřebuje zapnuté Povolit přístup ke zprávám v Instagramu a možná i
  schválení aplikace (její návody si v tom u aplikace jen pro vlastní firmu protiřečí).
- **Oznámení** jdou cestou připomínek ze zápisníku (`zapisnik_pripominka`), hned a i v nočním klidu (jde vypnout v Nastavení).
- **Odpověď od majitele**: do políčka jde napsat celou odpověď nebo jen kousek („teplá voda, modrá pistole“). ✨ Dopsat z toho udělá
  tři celé odpovědi, Kratší / Vtipnější / Vážnější / Jiné přepíše vybraný návrh. Rozepsaný text zůstává jen v paměti otevřené appky.
- **Návrhy** píše vždy nejnovější Claude Opus s úsilím Extra (`output_config.effort: xhigh`, model vybírá `vyberOpus` ze
  seznamu modelů). Platí je kredit na API, který je v ceně plánu Max (Settings → Billing → API credits), kartu nechce. Hlas,
  pravidla a fakta o myčce jsou v `specialista.ts`; když se na webu změní ceny nebo programy, upravit je i tam. Claude dostane
  jen text ohlasu (u zprávy posledních deset zpráv), co k němu napsal majitel, a posledních 12 odeslaných odpovědí stejného
  druhu (co navrhl a co majitel poslal), ne kdo ohlas napsal, a nemá žádné nástroje. Méně než tři různé návrhy databáze neuloží.
- **Klíče** vkládá majitel v appce, uloží se do Supabase Vault (`meta_token`, `ohlasy_claude`). Token Mety: aplikace na
  developers.facebook.com (Publish), systémový uživatel ve firemním nastavení s aplikací, stránkou a Instagramem, token bez
  konce platnosti s oprávněními business_management, pages_show_list, pages_read_engagement, pages_read_user_content,
  pages_manage_engagement, pages_manage_metadata, pages_messaging, instagram_basic, instagram_manage_comments,
  instagram_manage_messages, ads_read. V aplikaci u Mety zaškrtnout tři použití: Manage everything on your Page, Manage messaging &
  content on Instagram, Engage with customers on Messenger from Meta.

Funkce se nasazuje bez ověření JWT (přihlášení i klíč plánovače ověřuje sama).

## Flotily (kdo zaplatil a kdo dluží)

Tržby → Flotily ukazuje firmy z A5 (firma = jméno osoby, auto = příjmení), jejich útratu po měsících a platby z účtu Fio.
Každý den ve 20:00 si databáze (pg_cron, `db/015_flotily.sql`) řekne serveru webu o útratu firemních karet z A5 a zároveň
stáhne platby z Fio. Server pozná, že ho volá opravdu tahle databáze, podle jednorázové výzvy (`flotily_vyzva`), a data
zapíše funkcí `flotily_z_a5` – žádný další klíč se nikam nekopíruje. Platby se k firmě přiřadí samy (účet, ze kterého firma
už platila, název plátce, u zkráceného názvu první slovo); co nejde poznat, přiřadí správce v appce a příště to pozná sama.
Měsíc je zaplacený, když přišla platba s variabilním symbolem faktury za ten měsíc (1 + rok + měsíc + pořadí, 120261005 =
říjen 2026); platby bez takového VS pokryjí nejstarší měsíce, stačí útrata po slevě (nastavení, 15 %). Nezaplacený měsíc
je po splatnosti (21 dní po konci měsíce) dluh. Firmy mimo fakturovanou skupinu (kredit, vouchery) se nefakturují, jde to
přepnout; překlepy v názvu firmy v A5 jdou sloučit. Když A5 nedovolí serveru číst osoby, firmy jsou z exportu karet
z A5Web (`flotily_import`).

Druhy karet (Michal 5. 12., `db/029`, `db/030`): **flotila** (firma, dlužníci a čekající jsou jen mezi firmami), **QR kód**
(soukromá osoba – neproplacené zvlášť v sekci QR kódy, platby z banky se k nim přiřazují stejně), **zaměstnanci**
(pracovní QR kódy) a **mytí zdarma** (Erikova skupina) – poslední dva nikdy dluh, jen kolik umyli; platby z banky se k nim
nepárují. Bez ručního nastavení podle skupiny v A5 (zaměstnanci → zaměstnanci, Erik / zdarma → mytí zdarma), jinak
flotila; mění se u firmy výběrem. Karta, o které A5 nic
neřeklo (neznámá, jen osobní číslo), jde pojmenovat a zařadit (třeba „ČENĚK Kralupy“ → zdarma); A5 ruční jméno
nepřepíše. V Tržbách je karta **Platby z A5 po měsících** (vysavače kartou, flotily, QR kódy, zdarma) a ve výčetce
měsíce nabídka „Převzít“ pro Vysavače kartami a Flotily (flotily i QR kódy; zdarma se do tržby nepočítá).

Zaměstnanci a mytí zdarma (Michal 5. 12., `db/030`, server webu 1.39): **zaměstnanci** jsou pracovní QR kódy na zkoušení
(Jana, Míša, Michal a další, kdo se zařadí) – nikdy dluh. Každé mytí na ně appka přiřadí tomu, kdo byl v tu chvíli
píchnutý v docházce (± 15 minut); když nikdo, je to **mimo směnu** a u mytí je, kdo si ten den píchnul, případně že ten
den nikdo v práci nebyl. Po měsících je tabulka kdo kolik ve směně a mimo ni a pod ní každé mytí. **Mytí zdarma** je
Erikova skupina (v A5 vlastní skupina – název s „Erik“ nebo „zdarma“ se zařadí sám; Benefity to nejsou, kdo není
v Erikově skupině, zůstane nezařazený) – u každého člověka kolik promyl po měsících a po dnech. Mytí po dnech mají všechny
skupiny (firmy, QR kódy, zaměstnanci, mytí zdarma): server webu posílá ve 20:00 i platby jednotlivě (`a5_pouziti`: čas,
zařízení, částka; jedno mytí = platby jedním QR kódem na stejném místě do 20 minut). Správce má u každé firmy, QR kódu
i obou skupin tlačítko **📷 Fotky z kamer**: galerie jako v aplikaci Klub (výřez boxu z kamery, otisk QR kódu, čas, místo,
částka, u zaměstnanců kdo byl v práci), appka si ji bere ze serveru webu (`/api/servis/galerie`, ověří token a správce).
Zaměstnance a mytí zdarma vede server webu jako dvě interní firmy, takže k jejich mytím fotí kamery od verze 1.39 a jsou
vidět i v aplikaci Klub → Menu → Galerie flotil (provozovatel přihlášený do správy webu).

## Bankovní účet Fio

Tržby → Banka ukazuje zůstatek k libovolnému dni, měsíce od nejnovějšího (příjmy, výdaje, zůstatek na začátku a konci)
a po rozbalení jednotlivé platby. Pohyby stahuje funkce `fio` přes API Fio s tokenem „Pouze sledovat účet“ (s ním jde
jen číst): správce ho vytvoří v internetbankingu (Nastavení → API → Přidat token, platnost 180 dní s automatickým
prodlužováním) a vloží v appce. Funkce ho ověří u Fio a uloží do Supabase Vault, appka ho zpátky nedostane.
Stahuje se při otevření Účtu (je-li poslední stažení starší než hodinu) a dvakrát denně samo (pg_cron, `db/013_ucet_fio.sql`).
Ukládá se zůstatek na konci každého staženého dne, takže zůstatek k dni je přesný a chybějící dny jsou poznat.
Fio pustí bez odemčení jen 90 dní zpět; starší historie jde stáhnout 10 minut po odemčení zámku u tokenu.

## Záloha a obnova

Supabase na bezplatném tarifu nezálohuje, proto se zálohuje sama appka (`db/014_zaloha.sql`, funkce `zaloha`).
Každou noc (pg_cron, 2:17 UTC) a tlačítkem ve Správě → Nastavení → 💾 Záloha dat vezme celou databázi
(všechny tabulky kromě `ohlas*`, účty přihlášení bez hesel, seznam souborů v úložišti) jako jeden soubor
`mycka-zaloha-RRRR-MM-DD-HHMM.json.gz` a pošle ho:

- na **Google Disk** účtu myckakralupy@gmail.com: skript `google/zaloha.gs.txt` nasazený jako webová aplikace
  (Spustit jako: já, Přístup: kdokoli). Adresu vloží správce v appce, funkce si od skriptu jednou vyzvedne klíč
  (vyrobí ho skript, pak ho už nikomu nevydá) a uloží adresu i klíč do Supabase Vault. Na Disku ve složce
  „Myčka – zálohy“ drží 30 dní dokola (starší jdou do koše, nejnovějších 5 zůstane vždycky), fotky ve stejných
  složkách jako v appce (posílají se jen nové a změněné). Když záloha 48 hodin nepřijde, skript pošle e-mail.
- na **server webu** (Cloudflare, mycka-api od verze 1.43): drží posledních 7 nocí a kopie souborů z úložiště.
  Posílá se jako base64 po kusech do 1,8 MB (`/api/servis/zaloha/kus`, pak potvrzení s názvem, velikostí
  a kontrolním součtem), soubory stejně (`/soubor`); co ze servisu zmizí, smaže server po 30 dnech.

Hesla, tokeny a obsah trezoru (token Fio, klíč webu, klíč Disku) v záloze nejsou. Stav poslední zálohy vidí
správce v appce.

### Data webu (Michal 12. 12.: „Udělej to neprůstřelný i s daty“ a „účty všech lidí a flotil s galeriemi“)

Server webu má svá data jen u Cloudflare (D1): členy Klubu a jejich účty, firmy, karty a použití karet, vouchery,
hlášení, nastavení i fotky z galerií flotil a fotky závad. `db/046_zaloha_webu.sql` a funkce `zaloha`
(`{ akce: 'zalohuj_web' }`, logika v `supabase/functions/zaloha/web.js`) je každou noc ve 2:47 UTC stáhnou přes
`/api/servis/zaloha-webu` (jen čtení, klíč propojení; tabulky po stránkách, fotky po jedné) a uloží mimo Cloudflare:

- jako `web-zaloha-RRRR-MM-DD-HHMM.json.gz` (formát `mycka-web-zaloha`, fotky v něm jen odkazem) do soukromého
  úložiště Supabase `zalohy/web/…` a na Google Disk do „Myčka – zálohy/Web myčky“ – obojí 30 dní dokola,
  nejnovějších 5 zůstane vždycky;
- fotky na Disk zvlášť do „Web myčky/fleet_photos/12.jpg“, „reports/45.jpg“ (jen nové; seznam toho, co na Disku je,
  drží skript v `seznam-fotek.json` a jednou za týden ho sestaví znovu podle složek). Co se za noc nestihne, dožene
  plánovač každou hodinu v :52 (`zaloha_web_spust_planovane(true)` – volá se, jen když je co dohánět; když noční
  záloha nevyšla, zkusí ji celou znovu nejdřív po 6 hodinách). Fotka, která z webu zmizela (k flotilám se po 60 dnech
  mažou, firmám to slibujeme), jde na Disku do koše hned další noc; když jich zmizí naráz moc (víc než třetina),
  nic se nemaže a hlídač to ohlásí.

Do zálohy webu nejdou počítadla pokusů, přihlašovací kódy (platí hodinu), výřezy fotek (server je z fotky udělá
znovu) a zálohy servisu, které na serveru webu leží. Záloha webu obsahuje i klíče serveru (podpisy odkazů, oznámení
do telefonů, klíč propojení) – po obnově tak všechno funguje jako dřív; drží se jen na Disku myčky a v Supabase.

Skript na Disku musí být verze 2 (`google/zaloha.gs.txt`): starý data webu nezná a appka ve Správě ukáže, jak ho
aktualizovat (stejný projekt, nový kód, Implementovat → Spravovat implementace → ✏️ → Nová verze; adresa zůstane).
Hlídání: hlídač servisu (`zaloha_kontrola`, 7:41 UTC) jednou denně jedním upozorněním ohlásí, co ze záloh nejde
(kopie na server webu, data webu, fotky), skript na Disku pošle e-mail, když 48 hodin nepřijde záloha servisu nebo
dat webu, a server webu sám ozve správci do telefonu, když mu dva dny nepřišla záloha servisu nebo si servis nestáhl
data (i když je Supabase mimo provoz). Testy: `test/test_zaloha_skript.mjs` (skript Disku nad napodobeninou Googlu
`test/gas_mock.mjs`, stažení dat webu, dávky fotek), `test/test_db.mjs` (046), v mycka-api `test/zalohy.mjs`.

Obnova do čisté databáze (třeba nový projekt Supabase):

1. Pustit migrace `db/001_schema.sql` … `db/014_zaloha.sql` (a novější) v pořadí.
2. `node scripts/obnova_zalohy.mjs mycka-zaloha-….json.gz` → složka `obnova-…` s `1_tabulky.sql`,
   `2_uzivatele.sql` a `souhrn.txt`.
3. V Supabase (SQL Editor, vlastník databáze) pustit `1_tabulky.sql` (bloky jdou pustit i po částech), pak
   `2_uzivatele.sql` (účty bez hesel).
4. Fotky: složku `fotky` ze zálohy na Disku nahrát do úložiště (bucket `fotky`) se stejnými cestami.
5. Správci nastavit heslo (Authentication → Users), ostatním dá nové heslo správce v appce (Správa → Lidé).
6. Znovu vložit klíče: token Fio, připojit Google Disk, klíč webu, klíč bota tržeb; nasadit funkce
   `supabase/functions/*` a upravit `config.js`.

Obnovu testuje `test/test_db.mjs`: záloha se nahraje do čisté databáze po migracích a porovná se obsah všech tabulek.
Ohlasy z Instagramu a Facebooku v záloze nejsou, po vložení tokenu se stáhnou znovu.

Když není Google Disk, je záloha servisu i na serveru webu (posledních 7 nocí):
`ADMIN_HESLO=… node scripts/stahni_zalohu_z_webu.mjs [složka]` (heslo správy webu; `--seznam` jen vypíše, `--zaloha …`
vybere starší) ji stáhne i se soubory do složky ve stejném tvaru jako na Disku a ověří kontrolní součet; dál bod 2.

Obnova dat webu (nová D1, když se data u Cloudflare ztratí): v mycka-api README → Záloha a obnova webu –
`ADMIN_HESLO=… node scripts/zaloha_webu.mjs obnov web-zaloha-….json.gz` se složkou „Web myčky“ stáhnutou z Disku
(nebo zálohou z úložiště Supabase `zalohy/web/…`; fotky jsou jen na Disku). Pro rychlý návrat o pár dní zpátky má
Cloudflare D1 i vlastní Time Travel (posledních 7 dní zdarma, 30 dní s placeným Workers).

## Odhad provozu podle počasí

Karta Provoz odhaduje, kolik aut dnes přijede. Ráno vychází z běžného dne, během dne čím dál víc z dnešního tempa
(od čtvrtiny denního provozu už jen z něj). Obojí upravuje počasí z předpovědi ČHMÚ a den v týdnu:

    odhad dne = úroveň × exp(b_volno·(volno − v̄) + b_dest·(déšť − d̄) + b_snih·(sníh − s̄) + b_mlha·(mlha − m̄) + b_jasno·(jasno − j̄))

- déšť = průměr hodin min(1, srážky / 0,5 mm), sníh = totéž v hodinách, kdy sněží (při stejné síle sníh nikdy neubere
  víc než déšť), mlha = za sucha 1 − dohlednost / 5 km, jasno = 1 − oblačnost; hodiny váží podle toho, kolik aut
  v kterou hodinu obvykle přijede. Volno = pátek až neděle nebo svátek.
- Pruhy (v̄, d̄ …) jsou průměry rysů ve dnech, ze kterých se model učil; úroveň = auta za běžný den z posledních 28 dnů
  očištěných o počasí. Faktor je omezený na 0,2–1,8.
- Během dne se dosavadní tempo vydělí faktorem počasí hodin, které proběhly, a zbytek dne se násobí faktorem zbylých hodin
  (ráno pršelo a odpoledne bude jasno → zbytek dne nahoru).
- `scripts/provoz_pocasi.py` koeficienty každý den přepočítá z hodinových měření ČHMÚ (srážky Kralupy, jev, dohlednost
  a oblačnost Ruzyně) a aut z kamer. Výchozí odhady (déšť ubírá nejvíc, sníh méně než déšť, mlha trochu, jasno přidává)
  data postupně přepíšou; znaménka se hlídají. Ověření: každý z posledních dnů se odhadne jen z dnů před ním.
- Jasno se neučí jen z dat: koeficient se dopočítá tak, aby celý jasný den bez srážek a mlhy byl +30 % proti běžnému dni
  (Michal 30. 11.; samotná data dávala kolem +50 %). Změní se v `JASNY_DEN`, `None` = učit z dat.
- Ke každému dni se uloží i rysy z předpovědi ALADIN (proběhlé hodiny v `pocasi.json`). Od 14 dnů se spočítá, o kolik
  předpověď proti měření v průměru ujíždí (třeba víc mraků), a appka o to rysy z předpovědi opraví.

Koeficienty a ověření jsou v `provoz_pocasi.json` (koef, overeni), přepočítávají se každý den.

## Testy

```sh
npm install
npm test        # migrace a pravidla přístupu v PGlite (Postgres v procesu) a service worker
```
