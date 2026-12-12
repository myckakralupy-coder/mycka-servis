-- Denní rutina (Michal 12. 12. 2026): „K Umýt pistole přidej 5 boxů vedle sebe“ a „Práškem vyčistit bílé spáry mezi
-- panely tady taky“. Obě položky Úklidu se odškrtávají po boxech v jednom řádku vedle sebe (jako hladina oleje,
-- js/obrazovky/rutina.js V_RADE). Starší dny zůstávají, jak byly (pistole|mycka, spary|mycka): appka je při počítání,
-- co se nedělá, bere za všechny boxy (dnyRutiny v js/logika.js), takže neumyté pistole dál ukazují ❗ na všech boxech.
-- Dnešní odkliknutí za celou myčku (Michala dnes odklikla spáry ještě jako jednu položku) se zapíše i na každý box,
-- ať dnešní řádek ukazuje hotovo. Stejná změna je v 002 (z js/vychozi.js). Jde pustit znovu.

update public.rutina_polozka set pro_kazdy_box = true where id in ('pistole', 'spary') and not pro_kazdy_box;

insert into public.rutina_zapis (den, polozka_id, misto_id, vysledek, poznamka, zapsal, zapsano, odklik)
select z.den, z.polozka_id, b.misto, z.vysledek, z.poznamka, z.zapsal, z.zapsano, z.odklik
  from public.rutina_zapis z
  cross join unnest(array['box1', 'box2', 'box3', 'box4', 'box5']) as b (misto)
 where z.polozka_id in ('pistole', 'spary') and z.misto_id = 'mycka' and z.den = (now() at time zone 'Europe/Prague')::date
on conflict (den, polozka_id, misto_id) do nothing;

-- První verze téhle změny čekala na půlnoc (pg_cron), to už není potřeba.
do $$
begin
  if to_regclass('cron.job') is not null then
    execute 'select cron.unschedule(jobid) from cron.job where jobname = ''rutina-boxy-pistole-spary''';
  end if;
end $$;
