// Výchozí data aplikace: místa, plány servisu, Denní rutina, nastavení.
// Jediný zdroj – z něj se generuje db/002_data.sql (scripts/generuj_sql.mjs) a používá ho ukázkový režim.
// Zjednodušeno proti Notionu: 66 řádků plánů → 20 plánů (každý platí pro víc míst),
// Denní rutina 50 → 37 ťuknutí (funkce pistolí a vysavače jako jedna položka).

export const MISTA = [
  { id: 'box1', nazev: 'Box 1', druh: 'box', poradi: 1 },
  { id: 'box2', nazev: 'Box 2', druh: 'box', poradi: 2 },
  { id: 'box3', nazev: 'Box 3', druh: 'box', poradi: 3 },
  { id: 'box4', nazev: 'Box 4', druh: 'box', poradi: 4 },
  { id: 'box5', nazev: 'Box 5', druh: 'box', poradi: 5 },
  { id: 'vys1', nazev: 'Vysavač 1', druh: 'vysavac', poradi: 11 },
  { id: 'vys2', nazev: 'Vysavač 2', druh: 'vysavac', poradi: 12 },
  { id: 'vys3', nazev: 'Vysavač 3', druh: 'vysavac', poradi: 13 },
  { id: 'vys4', nazev: 'Vysavač 4', druh: 'vysavac', poradi: 14 },
  { id: 'mycka', nazev: 'Celá myčka', druh: 'mycka', poradi: 20 },
];

export const NASTAVENI = {
  // Zimní položky Denní rutiny (topení, posyp): 'auto' = když má do 24 h mrznout, 'vzdy', 'nikdy' (Michal 30. 11.).
  zimni_rutina: 'auto',
  // Výzva k dennímu odečtu vodoměru na úvodu (db/044): 'spravce' = jen správci (Michal 12. 12.: „zatím jen mně“), 'tym' = celému týmu.
  vodomer_vyzva: 'spravce',
  // Denní odečty v rutině (Michal 15. 12.): bez = id lidí, kterým se neukazují, vypnute = odečty, které nikdo nedělá
  // (bouda, voda, mth), od = první den (jinak hned).
  rutina_odecty: { bez: [], vypnute: [] },
  // Od kdy se v rutině počítá, kdo co vynechal (Michal 12. 12.: „Ať vidí všichni všechno a počítej to od pondělí“).
  // Hříšníky vidí celý tým; do toho dne je v rutině jen upozornění, že se to bude počítat.
  hrisnik_od: '2026-12-14',
  blizi_se_dni: 7,
  // Odečet motohodin v pondělí a ve čtvrtek (1 = po … 7 = ne).
  dny_odectu: [1, 4],
  // Za den nejvýš 8 hodin pro všechny zaměstnance dohromady (správce se nepočítá), pokud se neřeší problém.
  limit_hodin_den: 8,
  // Náročnost servisních úkonů: 'upozornit' = úkon nad oprávnění se zapíše a označí pro správce, 'blokovat' = nejde zapsat.
  narocnost_hlidani: 'upozornit',
  // Pravidla výplaty (Michal 28. 11.): týden končí pátkem, nezaokrouhluje se. Sazba a týdně/měsíčně je u každého člověka.
  vyplata: { tyden_konci: 5, zaokrouhleni_min: 0, potvrzeno: true },
  // Nastavení s názvem „spravce_…“ vidí jen správce (hlídá databáze). Report provozu z kamer je jen pro Michala.
  spravce_odkaz_report: 'https://myckacam.nextup.workers.dev/report',
  // Noční klid (Michal 30. 11.: hlášky nesmí v noci vyskakovat nahlas): od–do nevyskočí hláška o sněhu, posypu
  // ani hlášení zákazníků a telefon nezavibruje; karty na úvodu svítí dál potichu, hláška se ukáže ráno.
  nocni_klid: { od: '20:00', do: '07:00' },
};

// Počítání aut z kamer (MyckaCam). Přehled obsazenosti vidí všichni.
// Stav se čte přes server webu: MyckaCam sama nedovolí jiné stránce svá data číst (chybí hlavička CORS)
// a server navíc vynechá náklady na rozpoznávání a historii (od verze serveru 1.8.1).
export const KAMERY = {
  prehled: 'https://myckacam.nextup.workers.dev/',
  stav: 'https://api.myckakralupy.cz/api/kamery',
  // Poslední snímek všech kamer (JPEG po ~5 min, mřížka 4 × 2: nahoře Box 1–4, dole Box 5, Vysavače 1/4, Vysavače 2/5,
  // Měnička). Obrázek z jiné stránky se ukázat smí, hlavička CORS je potřeba jen ke čtení dat.
  snimek: 'https://myckacam.nextup.workers.dev/api/snimek',
  // Kamera Bouda/2 (pohled před boudu): MyckaCam ji zatím jen vyhodnocuje kvůli frontě, obrázek z ní nezveřejňuje.
  // Až ho zveřejní (třeba /api/snimek/bouda), stačí sem dát adresu a u sněhu se ukáže místo kamery u vysavačů.
  bouda: null,
};

const B = ['box1', 'box2', 'box3', 'box4', 'box5'];
const V = ['vys1', 'vys2', 'vys3', 'vys4'];
// Náročnost úkonu (návrh 29. 11., čeká na potvrzení Michalem): zelená = zvládne každý po krátkém ukázání,
// oranžová = po zaškolení (rozebírá se vodní nebo tlaková cesta), červená = jen správce nebo technik
// (vysoký tlak, drahá oprava, hrozí škoda). Co není v seznamu, je zelené.
export const NAROCNOST_PLANU = {
  olej: 'cervena', tlumic: 'cervena', tlak_ventil: 'cervena', jimka_vyvoz: 'cervena',
  tryska: 'oranzova', osmoza: 'oranzova', ventil_oplach: 'oranzova', sitko_cerpadlo: 'oranzova', kloub: 'oranzova',
  filtr_privod: 'oranzova', filtr_vodomer: 'oranzova', redukcni_ventil: 'oranzova',
};
// Návod „Jak na to“ u plánu (id z návodů převzatých z Notionu). Další přiřadí správce v Servisu u plánu.
export const NAVOD_PLANU = {
  vys_filtr: 'filtr_vysavace', kloub: 'kloub', tlak_ventil: 'ventil_vrt3', sitko_pena: 'pena',
  filtr_vodomer: 'sitko_vodomer', redukcni_ventil: 'redukcni_ventil',
};

const p = (id, nazev, typ, interval_hodnota, mista, poradi, postup = null, soucet_boxu = false) =>
  ({ id, nazev, typ, interval_hodnota, soucet_boxu, mista, poradi, aktivni: true, postup,
     narocnost: NAROCNOST_PLANU[id] || 'zelena', navod_id: NAVOD_PLANU[id] || null });

export const PLANY = [
  p('olej', 'Výměna oleje v čerpadle', 'mth', 450, B, 10, 'Interpump i Ehrle. Limit výrobce je 500 mth, 450 je záměrná rezerva.'),
  p('tryska', 'Výměna trysky červené pistole', 'mth', 900, B, 20, 'Červená pistole = pistole hlavního mytí.'),
  p('osmoza', 'Výměna předfiltru osmózy 5 µm', 'mth', 1000, ['mycka'], 30, 'Interval se počítá ze součtu motohodin všech 5 boxů. Filtr cca 100 Kč.', true),
  p('ventil_oplach', 'Čištění elektromagnetického ventilu oplachu', 'dny', 120, B, 40, 'Zanáší se špinou z vody.'),
  p('jimka_kontrola', 'Kontrola jímky', 'dny', 60, B, 50),
  p('sitko_cerpadlo', 'Čištění sítka u čerpadla', 'dny', 60, B, 60),
  p('prasek', 'Čištění nádoby na prášek a šneků', 'dny', 65, B, 70, 'Čištění dávkovačů je součást vážení prášku.'),
  // Vypnuto Michalem 29. 11. 2026 (zmizí z K řešení, zápisy v servisní knize zůstanou; jde zase zapnout ve Správě plánu).
  { ...p('vys_kontrola', 'Kontrola vysavače', 'dny', 60, V, 80), aktivni: false },
  p('vys_filtr', 'Praní filtru vysavače', 'dny', 25, V, 90),
  p('vys_kos', 'Vysypání koše vysavače', 'dny', 36, V, 100),
  p('lapol', 'Kontrola lapolu a sedimentační nádrže', 'dny', 182, ['mycka'], 110),
  p('kloub', 'Repase kloubu červené pistole', 'potreba', null, B, 200, 'Kloub červené pistole se nesmí míchat s RIM.'),
  p('tlumic', 'Výměna tlumiče rázů / akumulátoru', 'potreba', null, B, 210),
  p('jimka_vyvoz', 'Vyvezení / čištění jímky', 'potreba', null, B, 220),
  p('tlak_ventil', 'Výměna tlakového ventilu', 'potreba', null, B, 230),
  p('sitko_pena', 'Sítko pěny (zelená pistole)', 'potreba', null, B, 240),
  p('vazeni_prasku', 'Vážení prášku', 'potreba', null, B, 250),
  p('filtr_privod', 'Čištění filtru přívodu vody', 'potreba', null, ['mycka'], 260),
  p('filtr_vodomer', 'Čištění filtru u vodoměru', 'potreba', null, ['mycka'], 270),
  p('redukcni_ventil', 'Čištění redukčního ventilu', 'potreba', null, ['mycka'], 280),
];

const VSECHNY_DNY = [1, 2, 3, 4, 5, 6, 7];
const r = (id, sekce, nazev, poradi, o = {}) => ({
  id, sekce, nazev, poradi, napoveda: null, napoveda_mista: {}, pro_kazdy_box: false,
  dny: VSECHNY_DNY, jen_zima: false, moznosti: null, jednotka: null, aktivni: true, ...o,
});

export const RUTINA = [
  // Odečty měřidel (Michal 15. 12.: „dodělej do rutin každý den zápis nebo focení elektroměru a vodoměru a motohodin… Dej to
  // na první místo“). Odškrtnou se zápisem čísla (js/obrazovky/odecty.js); v běžící databázi db/054.
  r('odecet_elektro', 'odecty', 'Elektroměr v boudě', 1, { napoveda: 'Vyfoť displej a appka číslo přečte, nebo ho zapiš.' }),
  r('odecet_voda', 'odecty', 'Vodoměr v šachtě', 2, { napoveda: 'Vyfoť kolečka a appka číslo přečte, nebo ho zapiš i s červenými litry.' }),
  r('odecet_mth', 'odecty', 'Motohodiny boxů', 3, { napoveda: 'Na panelu SERVICE → OPH. Vyfoť obrazovku, nebo čísla opiš.' }),
  r('qr', 'ctecky', 'QR čtečka + pětikoruna', 10, {
    napoveda: 'Všech 5 boxů a 4 vysavače. Načíst QR → bez chyby a ukáže částky = OK → šipka vlevo dole → zrušit načtení. Pak prohodit pětikorunu.',
    moznosti: ['Box 1', 'Box 2', 'Box 3', 'Box 4', 'Box 5', 'Vysavač 1', 'Vysavač 2', 'Vysavač 3', 'Vysavač 4'],
  }),
  r('funkce', 'boxy', 'Funkce pistolí', 20, {
    napoveda: 'Červená pistole, pěna, RIM', pro_kazdy_box: true, moznosti: ['Červená pistole', 'Pěna', 'RIM'],
  }),
  // Tlak pěny a oplachu (Michal 2. 12.): dva řádky, každý se odškrtává zvlášť. Stará společná položka zůstává
  // vypnutá, aby v historii rutiny šly dohledat dřívější dny.
  r('tlak', 'boxy', 'Tlak pěna / oplach', 21, {
    napoveda: 'Pěna 130–140 bar, oplach 117–130 bar',
    napoveda_mista: { box4: 'Pěna 130–135 bar, oplach 125–130 bar ⚠️ Box 4 má užší rozsah' },
    pro_kazdy_box: true, dny: [1, 2, 4, 5], moznosti: ['Pěna', 'Oplach'], jednotka: 'bar', aktivni: false,
  }),
  r('tlak_pena', 'boxy', 'Test tlaku pěny', 21, {
    napoveda: 'Pěna 140 bar',
    napoveda_mista: { box4: 'Pěna 130–135 bar ⚠️ Box 4 má užší rozsah' },
    pro_kazdy_box: true, dny: [1, 2, 4, 5], jednotka: 'bar',
  }),
  r('tlak_oplach', 'boxy', 'Test tlaku oplachu', 22, {
    napoveda: 'Oplach 117–130 bar',
    napoveda_mista: { box4: 'Oplach 125–130 bar ⚠️ Box 4 má užší rozsah' },
    pro_kazdy_box: true, dny: [1, 2, 4, 5], jednotka: 'bar',
  }),
  r('olej', 'boxy', 'Hladina oleje', 23, { pro_kazdy_box: true }),
  r('snek', 'boxy', 'Šneky se točí, padá prášek', 24, { pro_kazdy_box: true }),
  r('rim', 'technika', 'Tlak RIMu', 30, {
    napoveda: '5,8 bar bez zmáčknuté pistole, 4,3–4,8 bar se zmáčknutou. ⚠️ Ve vypnutém stavu nesmí kapalina padat z hadice zpět do barelu – hrozí zadření čerpadla!',
    jednotka: 'bar',
  }),
  r('voda', 'technika', 'Tlak vody na přívodu', 31, {
    napoveda: 'Při mytí nesmí pod 1,5 bar. Jinak vyčistit filtr na vstupu a u vodoměru.', jednotka: 'bar',
  }),
  r('tepla', 'technika', 'Teplota teplé vody', 32, { napoveda: '41–50 °C', jednotka: '°C' }),
  r('osmoza_displej', 'technika', 'Svítí displej osmózy', 33, { napoveda: 'Když nesvítí, často hoří pojistka.' }),
  r('osmoza_vyroba', 'technika', 'Výroba osmózy', 34, { napoveda: 'Levý válec min. 120 l/h', jednotka: 'l/h' }),
  r('chemie', 'technika', 'Doplnit chemii a pěnu u FUN boxů', 35),
  r('topeni', 'technika', 'Podlahové topení ❄️', 36, {
    napoveda: 'Modrá (výstup) 17–20 °C, červená (vstup) cca 42 °C', jen_zima: true,
    moznosti: ['Modrá (výstup)', 'Červená (vstup)'], jednotka: '°C',
  }),
  r('vysavace', 'vysavace', 'Tah vysavačů 1–4', 40, { moznosti: ['Vysavač 1', 'Vysavač 2', 'Vysavač 3', 'Vysavač 4'] }),
  // Posyp (Michal 30. 11.): jen když má mrznout, první v Úklidu.
  r('posyp_box5', 'uklid', 'Posypat nevyhřívané části betonu u Boxu 5 ❄️', 48, { jen_zima: true }),
  r('posyp_boxy', 'uklid', 'Posypat kolem boxů ❄️', 49, { jen_zima: true }),
  r('kose', 'uklid', 'Vysypat koše', 50),
  r('vajgly', 'uklid', 'Zamést vajgly a nepořádek', 51),
  r('ulicky', 'uklid', 'Vyčistit uličky vedle technické', 52),
  r('oklepavace', 'uklid', 'Vyčistit oklepávače', 53),
  r('plachty', 'uklid', 'Umýt plachty (oplach wapkou)', 54),
  // Pistole a spáry po boxech v jednom řádku vedle sebe (Michal 12. 12.: „K Umýt pistole přidej 5 boxů vedle sebe“,
  // „Práškem vyčistit bílé spáry mezi panely tady taky“; v běžící databázi db/047).
  r('pistole', 'uklid', 'Umýt pistole', 55, { pro_kazdy_box: true }),
  r('spary', 'uklid', 'Práškem vyčistit bílé spáry mezi panely', 56, { pro_kazdy_box: true }),
  r('panel', 'odchod', 'Kontrola hlavního panelu', 60, { napoveda: 'Před odchodem domů.' }),
];

// Kontakty: kategorie v pořadí, jak se ukazují. Samotné kontakty jsou v databázi (nejsou ve veřejném kódu).
export const KATEGORIE_KONTAKTU = [
  ['vedeni', '💼', 'Vedení'],
  ['lide', '👷', 'Lidé na myčce'],
  ['servis', '🛠️', 'Servis myčky'],
  ['voda', '💧', 'Voda a kanalizace'],
  ['elektro', '⚡', 'Elektro a energie'],
  ['platby', '💳', 'Platby, terminál, měnička'],
  ['it', '🖥️', 'Internet a kamery'],
  ['chemie', '🧪', 'Chemie'],
  ['dodavatele', '🚚', 'Dodavatelé dílů'],
  ['odpady', '🗑️', 'Odpady a jímky'],
  ['objekt', '🏢', 'Objekt a pronajímatel'],
  ['urady', '📋', 'Úřady'],
  ['ucetni', '💰', 'Účetní, banka, pojištění'],
  ['ostatni', '📇', 'Ostatní'],
];
export const TISNOVE_LINKY = [['112', 'Tísňová linka'], ['150', 'Hasiči'], ['155', 'Záchranka'], ['158', 'Policie']];

// Sklad: okruhy dílů a další číselníky.
export const OKRUHY_DILU = [
  ['pistole', '🔫', 'Pistole a hadice'],
  ['cerpadlo', '⚙️', 'Čerpadla a ventily'],
  ['vysavac', '🌀', 'Vysavače'],
  ['rim', '🛞', 'RIM'],
  ['voda', '💧', 'Voda a filtrace'],
  ['platby', '🪙', 'Mincovník a platby'],
  ['elektro', '🔌', 'Elektronika a senzory'],
  ['ostatni', '📦', 'Ostatní'],
  ['chemie', '🧪', 'Chemie'],   // vlastní záložka ve skladu (db/041)
];
export const STAVY_DILU = { novy: 'nový', repasovany: 'repasovaný', pouzity: 'použitý', nekompletni: 'nekompletní', nefunkcni: 'nefunkční', k_prodeji: 'k prodeji' };
export const KRITICNOST = { kriticky: 'kritický – stojí provoz', stredni: 'střední', nizka: 'nízká' };
export const KATEGORIE_NAKUPU = [['dil', 'Díl / nářadí'], ['chemie', 'Chemie'], ['drogerie', 'Drogerie / kancelář'], ['ostatni', 'Ostatní']];

// Návody: kategorie (návody samotné jsou v databázi).
export const KATEGORIE_NAVODU = [
  ['pistole', '🔫', 'Pistole a hadice'],
  ['pena', '🫧', 'Pěna a chemie'],
  ['vysavac', '🌀', 'Vysavače'],
  ['voda', '💧', 'Voda a osmóza'],
  ['cerpadla', '⚙️', 'Čerpadla a ventily'],
  ['platby', '🪙', 'Totem a platby'],
  ['ostatni', '📖', 'Ostatní'],
];

// Katalog zařízení (db/041, z Notionu „Zařízení“): okruhy a místa, kde zařízení je.
export const OKRUHY_ZARIZENI = [
  ['vt_voda', '💦', 'Vysokotlaká voda'],
  ['uprava_vody', '💧', 'Úprava vody'],
  ['vytapeni', '🔥', 'Vytápění'],
  ['vysavace', '🌀', 'Vysavače'],
  ['chemie', '🧪', 'Chemie'],
  ['platby', '🪙', 'Platby'],
  ['elektro', '🔌', 'Elektro'],
  ['ostatni', '📦', 'Ostatní'],
];
export const MISTA_ZARIZENI = [
  ['box1', 'Box 1'], ['box2', 'Box 2'], ['box3', 'Box 3'], ['box4', 'Box 4'], ['box5', 'Box 5'],
  ['vys1', 'Vysavač 1'], ['vys2', 'Vysavač 2'], ['vys3', 'Vysavač 3'], ['vys4', 'Vysavač 4'], ['technicka', 'Technická místnost'],
];
