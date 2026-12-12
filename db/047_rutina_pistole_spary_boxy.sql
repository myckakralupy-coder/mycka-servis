-- Denní rutina (Michal 12. 12. 2026): „K Umýt pistole přidej 5 boxů vedle sebe“ a „Práškem vyčistit bílé spáry mezi
-- panely tady taky“. Obě položky Úklidu se odškrtávají po boxech v jednom řádku vedle sebe (jako hladina oleje,
-- js/obrazovky/rutina.js V_RADE). Dosud odkliknuté dny zůstávají (pistole|mycka, spary|mycka).
-- Pistole hned (dnes je nikdo neodklikl). Spáry až o půlnoci (13. 12. v 0:05): dnešní seznam rutiny má spáry už
-- odkliknuté a zítra by se jinak ukázaly jako „včera se nestihlo“ po boxech. Bez pg_cron (testy), nebo když se
-- skript pouští až po půlnoci, hned. Stejná změna je v 002 (z js/vychozi.js). Jde pustit znovu.

update public.rutina_polozka set pro_kazdy_box = true where id = 'pistole' and not pro_kazdy_box;

do $$
begin
  if (now() at time zone 'Europe/Prague')::date >= date '2026-12-13'
     or not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    update public.rutina_polozka set pro_kazdy_box = true where id = 'spary' and not pro_kazdy_box;
  else
    execute 'create extension if not exists pg_cron with schema pg_catalog';
    perform cron.schedule('rutina-boxy-pistole-spary', '5 23 12 12 *',
      $j$update public.rutina_polozka set pro_kazdy_box = true where id in ('pistole', 'spary') and not pro_kazdy_box;
         select cron.unschedule('rutina-boxy-pistole-spary');$j$);
  end if;
end $$;
