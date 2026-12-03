-- Tržby: automatické ukládání a obousměrné propojení s Google tabulkami (Michal 3. 12. 2026: „dodělat obousměrné
-- vkládání do tržeb Google a automatické ukládání hned po napsání“).
-- • Výčetka se v appce ukládá sama hned po napsání. Aby se historie verzí nezahltila rozepsanými mezistavy, další
--   uložení stejného člověka do 15 minut předchozí verzi do historie nepřidá (verze se slijí); po pauze, nebo když
--   měsíc změní někdo jiný (i Google tabulka), se předchozí verze uloží jako dřív.
-- • Google → appka: skript Google tabulky (google/trzby.gs.txt) po ruční úpravě listu měsíce zavolá funkci
--   trzba_z_google s tajným klíčem z nastavení Google tabulek (spravce_trzby_google.klic). Převezme se jen výčetka
--   (bankovky, trezor, vysavače, drobné, terminál, panel, pokladničky, zásobníky, poznámka); náklady a rozdělení dál
--   jen z appky. Měsíc se označí „čeká na propsání do Google“, appka ho pak propíše zpátky (spočítá kontrolu).
-- Skript jde pustit znovu.

-- Značka „tahle verze přišla z Google tabulky“ (appka to u měsíce i v historii verzí ukáže).
alter table public.trzba add column if not exists z_google boolean not null default false;
alter table public.trzba_historie add column if not exists z_google boolean not null default false;

create or replace function public.trzba_zmena() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  kdo uuid := case when public.z_appky() then auth.uid() end;
begin
  if tg_op = 'UPDATE' then
    if new.vstup is not distinct from old.vstup then
      new.zmenil := old.zmenil;     -- jen značka „propsáno do Google“, obsah stejný
      new.zmeneno := old.zmeneno;
      return new;
    end if;
    -- rozepsaná výčetka (automatické ukládání): stejný člověk do 15 minut = jedna verze
    if not (old.zmenil is not distinct from kdo and old.zmeneno > now() - interval '15 minutes') then
      insert into public.trzba_historie (rok, mesic, vstup, zmenil, zmeneno, z_google)
      values (old.rok, old.mesic, old.vstup, old.zmenil, old.zmeneno, old.z_google);
    end if;
    new.google_odeslano := null;
  end if;
  if public.z_appky() then
    new.zmenil := auth.uid();
    new.zmeneno := now();
    new.z_google := false;
  end if;
  return new;
end $$;

-- Úprava výčetky v Google tabulce → appka. Volá ji skript tabulky (veřejným klíčem Supabase); chrání ji tajný klíč.
create or replace function public.trzba_z_google(p_klic text, p_rok int, p_mesic int, p_vstup jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  ulozeny text;
  prevzate jsonb;
  stary jsonb;
  novy jsonb;
begin
  select n.hodnota ->> 'klic' into ulozeny from public.nastaveni n where n.klic = 'spravce_trzby_google';
  if coalesce(ulozeny, '') = '' or char_length(ulozeny) < 16 or p_klic is distinct from ulozeny then
    raise exception 'Špatný klíč Google tabulek.';
  end if;
  if p_rok is null or p_rok not between 2020 and 2100 or p_mesic is null or p_mesic not between 1 and 12 then
    raise exception 'Špatný měsíc.';
  end if;
  if p_vstup is null or jsonb_typeof(p_vstup) <> 'object' or char_length(p_vstup::text) > 20000 then
    raise exception 'Výčetka z tabulky nejde přečíst.';
  end if;
  -- jen pole výčetky, každé jako objekt čísel (nebo terminál a poznámka jako text)
  select coalesce(jsonb_object_agg(k, v), '{}') into prevzate
    from jsonb_each(p_vstup) as t (k, v)
   where (k in ('bankovky', 'trezor', 'vysavace', 'drobne', 'pocitadla', 'kasy', 'zasobniky') and jsonb_typeof(v) = 'object')
      or (k in ('terminal', 'poznamka') and jsonb_typeof(v) in ('string', 'number'));
  if prevzate = '{}'::jsonb then raise exception 'V tabulce není nic z výčetky.'; end if;
  select t.vstup into stary from public.trzba t where t.rok = p_rok and t.mesic = p_mesic;
  novy := coalesce(stary, '{}'::jsonb) || prevzate;
  if novy is not distinct from stary then
    return jsonb_build_object('ok', true, 'zmena', false);
  end if;
  insert into public.trzba as t (rok, mesic, vstup, zmenil, zmeneno, z_google) values (p_rok, p_mesic, novy, null, now(), true)
  on conflict (rok, mesic) do update set vstup = excluded.vstup, zmenil = null, zmeneno = now(), z_google = true;
  return jsonb_build_object('ok', true, 'zmena', true);
end $$;
revoke all on function public.trzba_z_google(text, int, int, jsonb) from public;
grant execute on function public.trzba_z_google(text, int, int, jsonb) to anon, authenticated;
