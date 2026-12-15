-- 052: Model podle toho, jak to na myčce opravdu je (Michal 15. 12. 2026): „k nám teče studená přes vodoměr, z myčky zpět do
-- kotelny, tam se ohřeje a teče k nám zpět už teplá“, „trubka je v zemi a cca 100 metrů“ a „bouda se vytápí, jen když je někdo
-- v práci, pak se vypíná“. Co už Michal v Proměnných změnil, zůstane. Jde pustit znovu.
insert into public.spotreba (klic, typ, skupina, nazev, hodnota, jednotka, zdroj, poradi, poznamka) values
  ('trubka_m', 'promenna', 'tepla', 'Délka trubky z kotelny', 100, 'm', 'odhad', 252, 'Vede v zemi, asi 100 metrů (Michal 15. 12.).'),
  ('trubka_ztrata', 'promenna', 'tepla', 'Kolik trubka ztrácí na metr', 0.25, 'W/m·°C', 'odhad', 254, 'Dobře izolovaná 0,2–0,3, stará kolem 0,5, mokrá nebo bez izolace 2 a víc. Jde změřit: Spotřeba → Změřit trubku z kotelny.')
on conflict (klic) do nothing;
-- ztráty trubky místo odhadu podle teploty venku (země má podobnou teplotu jako řeka), výměník zvlášť
update public.spotreba set nazev = 'Ztráty trubky z kotelny', skupina = 'tepla', hodnota = null, vzorec = 'trubka_m * trubka_ztrata * (t_tepla - t_reky) / 1000', jednotka = 'kW', podle = 'hodina', prah = null, poradi = 256,
  poznamka = 'Studená jde přes vodoměr do kotelny, tam se ohřeje a vrací se k nám trubkou v zemi (Michal 15. 12.). Země má podobnou teplotu jako řeka.'
 where klic = 'ztraty_tepla' and vzorec is null and hodnota = 60 and zdroj = 'odhad';
update public.spotreba set nazev = 'Účinnost výměníku v kotelně', hodnota = 98, poznamka = 'Ztráty trubky k nám se počítají zvlášť.'
 where klic = 'ucinnost_tepla' and hodnota = 93 and zdroj = 'odhad';
-- klimatizace v boudě topí jen při směně
update public.spotreba set podil = 30, poznamka = 'Topí se, jen když je někdo v práci, pak se vypíná (Michal 15. 12.). Podle docházky je to asi 200 hodin měsíčně. Zpřesní ji odečty elektroměru v boudě.'
 where klic = 'klimatizace' and podil = 100 and hodnota = 40 and zdroj = 'odhad';
