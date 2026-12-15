-- Denní odečty v rutině (Michal 15. 12. 2026: „dodělej do rutin každý den zápis nebo focení elektroměru a vodoměru a
-- motohodin. Dej mi to do nastavení, komu to vypnout a komu ne. Dej to na první místo.“).
-- • Tři položky v nové části „Odečty měřidel“, první v pořadí. Odškrtnou se zápisem čísla (meridlo_odecet, odecet).
-- • Nastavení rutina_odecty: bez = id lidí, kterým se neukazují, vypnute = odečty, které nikdo nedělá (bouda, voda, mth),
--   od = první den (začíná se den po nasazení, ať se dnešek nikomu nepočítá jako vynechaný).
-- Jen data, žádná změna tabulek. Skript jde pustit znovu: co správce změnil, zůstane.
insert into public.rutina_polozka (id, sekce, nazev, poradi, napoveda) values
  ('odecet_elektro', 'odecty', 'Elektroměr v boudě', 1, 'Vyfoť displej a appka číslo přečte, nebo ho zapiš.'),
  ('odecet_voda', 'odecty', 'Vodoměr v šachtě', 2, 'Vyfoť kolečka a appka číslo přečte, nebo ho zapiš i s červenými litry.'),
  ('odecet_mth', 'odecty', 'Motohodiny boxů', 3, 'Na panelu SERVICE → OPH. Vyfoť obrazovku, nebo čísla opiš.')
on conflict (id) do nothing;

insert into public.nastaveni (klic, hodnota) values ('rutina_odecty',
  jsonb_build_object('bez', '[]'::jsonb, 'vypnute', '[]'::jsonb, 'od', to_char((now() at time zone 'Europe/Prague')::date + 1, 'YYYY-MM-DD')))
on conflict (klic) do nothing;
