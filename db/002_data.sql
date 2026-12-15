-- Výchozí data servisní aplikace. VYGENEROVÁNO scripts/generuj_sql.mjs z js/vychozi.js – ručně neměnit.
-- Skript jde pustit znovu: co už v databázi je (i se změnami ze správy), zůstane.

insert into public.misto (id, nazev, druh, poradi) values
  ('box1', 'Box 1', 'box', 1),
  ('box2', 'Box 2', 'box', 2),
  ('box3', 'Box 3', 'box', 3),
  ('box4', 'Box 4', 'box', 4),
  ('box5', 'Box 5', 'box', 5),
  ('vys1', 'Vysavač 1', 'vysavac', 11),
  ('vys2', 'Vysavač 2', 'vysavac', 12),
  ('vys3', 'Vysavač 3', 'vysavac', 13),
  ('vys4', 'Vysavač 4', 'vysavac', 14),
  ('mycka', 'Celá myčka', 'mycka', 20)
on conflict (id) do nothing;

insert into public.plan (id, nazev, typ, interval_hodnota, soucet_boxu, mista, poradi, aktivni, postup, narocnost, navod_id) values
  ('olej', 'Výměna oleje v čerpadle', 'mth', 450, false, array['box1', 'box2', 'box3', 'box4', 'box5']::text[], 10, true, 'Interpump i Ehrle. Limit výrobce je 500 mth, 450 je záměrná rezerva.', 'cervena', null),
  ('tryska', 'Výměna trysky červené pistole', 'mth', 900, false, array['box1', 'box2', 'box3', 'box4', 'box5']::text[], 20, true, 'Červená pistole = pistole hlavního mytí.', 'oranzova', null),
  ('osmoza', 'Výměna předfiltru osmózy 5 µm', 'mth', 1000, true, array['mycka']::text[], 30, true, 'Interval se počítá ze součtu motohodin všech 5 boxů. Filtr cca 100 Kč.', 'oranzova', null),
  ('ventil_oplach', 'Čištění elektromagnetického ventilu oplachu', 'dny', 120, false, array['box1', 'box2', 'box3', 'box4', 'box5']::text[], 40, true, 'Zanáší se špinou z vody.', 'oranzova', null),
  ('jimka_kontrola', 'Kontrola jímky', 'dny', 60, false, array['box1', 'box2', 'box3', 'box4', 'box5']::text[], 50, true, null, 'zelena', null),
  ('sitko_cerpadlo', 'Čištění sítka u čerpadla', 'dny', 60, false, array['box1', 'box2', 'box3', 'box4', 'box5']::text[], 60, true, null, 'oranzova', null),
  ('prasek', 'Čištění nádoby na prášek a šneků', 'dny', 65, false, array['box1', 'box2', 'box3', 'box4', 'box5']::text[], 70, true, 'Čištění dávkovačů je součást vážení prášku.', 'zelena', null),
  ('vys_kontrola', 'Kontrola vysavače', 'dny', 60, false, array['vys1', 'vys2', 'vys3', 'vys4']::text[], 80, false, null, 'zelena', null),
  ('vys_filtr', 'Praní filtru vysavače', 'dny', 25, false, array['vys1', 'vys2', 'vys3', 'vys4']::text[], 90, true, null, 'zelena', 'filtr_vysavace'),
  ('vys_kos', 'Vysypání koše vysavače', 'dny', 36, false, array['vys1', 'vys2', 'vys3', 'vys4']::text[], 100, true, null, 'zelena', null),
  ('lapol', 'Kontrola lapolu a sedimentační nádrže', 'dny', 182, false, array['mycka']::text[], 110, true, null, 'zelena', null),
  ('kloub', 'Repase kloubu červené pistole', 'potreba', null, false, array['box1', 'box2', 'box3', 'box4', 'box5']::text[], 200, true, 'Kloub červené pistole se nesmí míchat s RIM.', 'oranzova', 'kloub'),
  ('tlumic', 'Výměna tlumiče rázů / akumulátoru', 'potreba', null, false, array['box1', 'box2', 'box3', 'box4', 'box5']::text[], 210, true, null, 'cervena', null),
  ('jimka_vyvoz', 'Vyvezení / čištění jímky', 'potreba', null, false, array['box1', 'box2', 'box3', 'box4', 'box5']::text[], 220, true, null, 'cervena', null),
  ('tlak_ventil', 'Výměna tlakového ventilu', 'potreba', null, false, array['box1', 'box2', 'box3', 'box4', 'box5']::text[], 230, true, null, 'cervena', 'ventil_vrt3'),
  ('sitko_pena', 'Sítko pěny (zelená pistole)', 'potreba', null, false, array['box1', 'box2', 'box3', 'box4', 'box5']::text[], 240, true, null, 'zelena', 'pena'),
  ('vazeni_prasku', 'Vážení prášku', 'potreba', null, false, array['box1', 'box2', 'box3', 'box4', 'box5']::text[], 250, true, null, 'zelena', null),
  ('filtr_privod', 'Čištění filtru přívodu vody', 'potreba', null, false, array['mycka']::text[], 260, true, null, 'oranzova', null),
  ('filtr_vodomer', 'Čištění filtru u vodoměru', 'potreba', null, false, array['mycka']::text[], 270, true, null, 'oranzova', 'sitko_vodomer'),
  ('redukcni_ventil', 'Čištění redukčního ventilu', 'potreba', null, false, array['mycka']::text[], 280, true, null, 'oranzova', 'redukcni_ventil')
on conflict (id) do nothing;

insert into public.rutina_polozka (id, sekce, nazev, poradi, napoveda, napoveda_mista, pro_kazdy_box, dny, jen_zima, moznosti, jednotka, aktivni) values
  ('odecet_elektro', 'odecty', 'Elektroměr v boudě', 1, 'Vyfoť displej a appka číslo přečte, nebo ho zapiš.', '{}'::jsonb, false, array[1, 2, 3, 4, 5, 6, 7]::int[], false, null, null, true),
  ('odecet_voda', 'odecty', 'Vodoměr v šachtě', 2, 'Vyfoť kolečka a appka číslo přečte, nebo ho zapiš i s červenými litry.', '{}'::jsonb, false, array[1, 2, 3, 4, 5, 6, 7]::int[], false, null, null, true),
  ('odecet_mth', 'odecty', 'Motohodiny boxů', 3, 'Na panelu SERVICE → OPH. Vyfoť obrazovku, nebo čísla opiš.', '{}'::jsonb, false, array[1, 2, 3, 4, 5, 6, 7]::int[], false, null, null, true),
  ('qr', 'ctecky', 'QR čtečka + pětikoruna', 10, 'Všech 5 boxů a 4 vysavače. Načíst QR → bez chyby a ukáže částky = OK → šipka vlevo dole → zrušit načtení. Pak prohodit pětikorunu.', '{}'::jsonb, false, array[1, 2, 3, 4, 5, 6, 7]::int[], false, array['Box 1', 'Box 2', 'Box 3', 'Box 4', 'Box 5', 'Vysavač 1', 'Vysavač 2', 'Vysavač 3', 'Vysavač 4']::text[], null, true),
  ('funkce', 'boxy', 'Funkce pistolí', 20, 'Červená pistole, pěna, RIM', '{}'::jsonb, true, array[1, 2, 3, 4, 5, 6, 7]::int[], false, array['Červená pistole', 'Pěna', 'RIM']::text[], null, true),
  ('tlak', 'boxy', 'Tlak pěna / oplach', 21, 'Pěna 130–140 bar, oplach 117–130 bar', '{"box4":"Pěna 130–135 bar, oplach 125–130 bar ⚠️ Box 4 má užší rozsah"}'::jsonb, true, array[1, 2, 4, 5]::int[], false, array['Pěna', 'Oplach']::text[], 'bar', false),
  ('tlak_pena', 'boxy', 'Test tlaku pěny', 21, 'Pěna 140 bar', '{"box4":"Pěna 130–135 bar ⚠️ Box 4 má užší rozsah"}'::jsonb, true, array[1, 2, 4, 5]::int[], false, null, 'bar', true),
  ('tlak_oplach', 'boxy', 'Test tlaku oplachu', 22, 'Oplach 117–130 bar', '{"box4":"Oplach 125–130 bar ⚠️ Box 4 má užší rozsah"}'::jsonb, true, array[1, 2, 4, 5]::int[], false, null, 'bar', true),
  ('olej', 'boxy', 'Hladina oleje', 23, null, '{}'::jsonb, true, array[1, 2, 3, 4, 5, 6, 7]::int[], false, null, null, true),
  ('snek', 'boxy', 'Šneky se točí, padá prášek', 24, null, '{}'::jsonb, true, array[1, 2, 3, 4, 5, 6, 7]::int[], false, null, null, true),
  ('rim', 'technika', 'Tlak RIMu', 30, '5,8 bar bez zmáčknuté pistole, 4,3–4,8 bar se zmáčknutou. ⚠️ Ve vypnutém stavu nesmí kapalina padat z hadice zpět do barelu – hrozí zadření čerpadla!', '{}'::jsonb, false, array[1, 2, 3, 4, 5, 6, 7]::int[], false, null, 'bar', true),
  ('voda', 'technika', 'Tlak vody na přívodu', 31, 'Při mytí nesmí pod 1,5 bar. Jinak vyčistit filtr na vstupu a u vodoměru.', '{}'::jsonb, false, array[1, 2, 3, 4, 5, 6, 7]::int[], false, null, 'bar', true),
  ('tepla', 'technika', 'Teplota teplé vody', 32, '41–50 °C', '{}'::jsonb, false, array[1, 2, 3, 4, 5, 6, 7]::int[], false, null, '°C', true),
  ('osmoza_displej', 'technika', 'Svítí displej osmózy', 33, 'Když nesvítí, často hoří pojistka.', '{}'::jsonb, false, array[1, 2, 3, 4, 5, 6, 7]::int[], false, null, null, true),
  ('osmoza_vyroba', 'technika', 'Výroba osmózy', 34, 'Levý válec min. 120 l/h', '{}'::jsonb, false, array[1, 2, 3, 4, 5, 6, 7]::int[], false, null, 'l/h', true),
  ('chemie', 'technika', 'Doplnit chemii a pěnu u FUN boxů', 35, null, '{}'::jsonb, false, array[1, 2, 3, 4, 5, 6, 7]::int[], false, null, null, true),
  ('topeni', 'technika', 'Podlahové topení ❄️', 36, 'Modrá (výstup) 17–20 °C, červená (vstup) cca 42 °C', '{}'::jsonb, false, array[1, 2, 3, 4, 5, 6, 7]::int[], true, array['Modrá (výstup)', 'Červená (vstup)']::text[], '°C', true),
  ('vysavace', 'vysavace', 'Tah vysavačů 1–4', 40, null, '{}'::jsonb, false, array[1, 2, 3, 4, 5, 6, 7]::int[], false, array['Vysavač 1', 'Vysavač 2', 'Vysavač 3', 'Vysavač 4']::text[], null, true),
  ('posyp_box5', 'uklid', 'Posypat nevyhřívané části betonu u Boxu 5 ❄️', 48, null, '{}'::jsonb, false, array[1, 2, 3, 4, 5, 6, 7]::int[], true, null, null, true),
  ('posyp_boxy', 'uklid', 'Posypat kolem boxů ❄️', 49, null, '{}'::jsonb, false, array[1, 2, 3, 4, 5, 6, 7]::int[], true, null, null, true),
  ('kose', 'uklid', 'Vysypat koše', 50, null, '{}'::jsonb, false, array[1, 2, 3, 4, 5, 6, 7]::int[], false, null, null, true),
  ('vajgly', 'uklid', 'Zamést vajgly a nepořádek', 51, null, '{}'::jsonb, false, array[1, 2, 3, 4, 5, 6, 7]::int[], false, null, null, true),
  ('ulicky', 'uklid', 'Vyčistit uličky vedle technické', 52, null, '{}'::jsonb, false, array[1, 2, 3, 4, 5, 6, 7]::int[], false, null, null, true),
  ('oklepavace', 'uklid', 'Vyčistit oklepávače', 53, null, '{}'::jsonb, false, array[1, 2, 3, 4, 5, 6, 7]::int[], false, null, null, true),
  ('plachty', 'uklid', 'Umýt plachty (oplach wapkou)', 54, null, '{}'::jsonb, false, array[1, 2, 3, 4, 5, 6, 7]::int[], false, null, null, true),
  ('pistole', 'uklid', 'Umýt pistole', 55, null, '{}'::jsonb, true, array[1, 2, 3, 4, 5, 6, 7]::int[], false, null, null, true),
  ('spary', 'uklid', 'Práškem vyčistit bílé spáry mezi panely', 56, null, '{}'::jsonb, true, array[1, 2, 3, 4, 5, 6, 7]::int[], false, null, null, true),
  ('panel', 'odchod', 'Kontrola hlavního panelu', 60, 'Před odchodem domů.', '{}'::jsonb, false, array[1, 2, 3, 4, 5, 6, 7]::int[], false, null, null, true)
on conflict (id) do nothing;

insert into public.nastaveni (klic, hodnota) values
  ('zimni_rutina', '"auto"'::jsonb),
  ('vodomer_vyzva', '"spravce"'::jsonb),
  ('rutina_odecty', '{"bez":[],"vypnute":[]}'::jsonb),
  ('hrisnik_od', '"2026-12-14"'::jsonb),
  ('blizi_se_dni', '7'::jsonb),
  ('dny_odectu', '[1,4]'::jsonb),
  ('limit_hodin_den', '8'::jsonb),
  ('narocnost_hlidani', '"upozornit"'::jsonb),
  ('vyplata', '{"tyden_konci":5,"zaokrouhleni_min":0,"potvrzeno":true}'::jsonb),
  ('spravce_odkaz_report', '"https://myckacam.nextup.workers.dev/report"'::jsonb),
  ('nocni_klid', '{"od":"20:00","do":"07:00"}'::jsonb)
on conflict (klic) do nothing;
