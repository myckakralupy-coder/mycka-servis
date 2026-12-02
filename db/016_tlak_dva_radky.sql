-- Denní rutina (2. 12. 2026, Michal): test tlaku pěny a test tlaku oplachu jsou dva řádky u každého boxu,
-- každý se odškrtává zvlášť (pěna 140 bar, oplach 117–130 bar; Box 4 má dál užší rozsah).
-- Stará společná položka „Tlak pěna / oplach“ se jen vypne, aby v historii rutiny šly dohledat dřívější dny.
-- Stejná změna je v 002 (z js/vychozi.js); tenhle skript ji doplní do běžící databáze a jde pustit znovu.

insert into public.rutina_polozka (id, sekce, nazev, poradi, napoveda, napoveda_mista, pro_kazdy_box, dny, jen_zima, moznosti, jednotka, aktivni) values
  ('tlak_pena', 'boxy', 'Test tlaku pěny', 21, 'Pěna 140 bar', '{"box4":"Pěna 130–135 bar ⚠️ Box 4 má užší rozsah"}'::jsonb, true, array[1, 2, 4, 5]::int[], false, null, 'bar', true),
  ('tlak_oplach', 'boxy', 'Test tlaku oplachu', 22, 'Oplach 117–130 bar', '{"box4":"Oplach 125–130 bar ⚠️ Box 4 má užší rozsah"}'::jsonb, true, array[1, 2, 4, 5]::int[], false, null, 'bar', true)
on conflict (id) do nothing;

update public.rutina_polozka set aktivni = false where id = 'tlak';
update public.rutina_polozka set poradi = 23 where id = 'olej' and poradi = 22;
update public.rutina_polozka set poradi = 24 where id = 'snek' and poradi = 23;
