-- Tržby obousměrně i pro náklady a rozdělení (Michal 3. 12. 2026: „náklady a rozdělení taky oboustranně“).
-- Skript Google tabulky (google/trzby.gs.txt, verze 3) posílá jen to, co se v tabulce opravdu změnilo:
-- • trzba_z_google: změněná pole výčetky (a v Rozdělení financí „tržba minus náklad“ a odečet) – sloučí se do
--   výčetky měsíce pole po poli, zbytek zůstane, jak je v appce (i když tabulka zrovna nemá nejnovější stav).
-- • naklady_z_google: změněné a nové řádky nákladů (nové dostanou id, které si tabulka zapíše) a náklady, které
--   tabulka znala a už v ní nejsou (smazaný nebo vymazaný řádek). Náklad přidaný jen v appce tabulka smazat nemůže.
-- Obě funkce chrání tajný klíč Google tabulek z nastavení (spravce_trzby_google.klic).
-- Skript jde pustit znovu.

-- Klíč Google tabulek: jinak výjimka.
create or replace function public.google_trzby_over(p_klic text) returns void
language plpgsql stable security definer set search_path = '' as $$
declare
  ulozeny text;
begin
  select n.hodnota ->> 'klic' into ulozeny from public.nastaveni n where n.klic = 'spravce_trzby_google';
  if coalesce(ulozeny, '') = '' or char_length(ulozeny) < 16 or p_klic is distinct from ulozeny then
    raise exception 'Špatný klíč Google tabulek.';
  end if;
end $$;
revoke all on function public.google_trzby_over(text) from public, anon, authenticated;

-- Sloučení JSON pole po poli (objekty do hloubky, jinak vyhraje nová hodnota).
create or replace function public.jsonb_slouc(a jsonb, b jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  k text;
  v jsonb;
  vysledek jsonb;
begin
  if jsonb_typeof(a) is distinct from 'object' or jsonb_typeof(b) is distinct from 'object' then return b; end if;
  vysledek := a;
  for k, v in select * from jsonb_each(b) loop
    vysledek := jsonb_set(vysledek, array[k], case when vysledek ? k then public.jsonb_slouc(vysledek -> k, v) else v end, true);
  end loop;
  return vysledek;
end $$;

-- Změněná pole výčetky (a rozdělení) z Google tabulky → měsíc v appce.
create or replace function public.trzba_z_google(p_klic text, p_rok int, p_mesic int, p_vstup jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  prevzate jsonb;
  stary jsonb;
  novy jsonb;
begin
  perform public.google_trzby_over(p_klic);
  if p_rok is null or p_rok not between 2020 and 2100 or p_mesic is null or p_mesic not between 1 and 12 then
    raise exception 'Špatný měsíc.';
  end if;
  if p_vstup is null or jsonb_typeof(p_vstup) <> 'object' or char_length(p_vstup::text) > 20000 then
    raise exception 'Výčetka z tabulky nejde přečíst.';
  end if;
  -- jen pole výčetky a rozdělení, každé jako objekt (terminál a poznámka jako text)
  select coalesce(jsonb_object_agg(k, v), '{}') into prevzate
    from jsonb_each(p_vstup) as t (k, v)
   where (k in ('bankovky', 'trezor', 'vysavace', 'drobne', 'pocitadla', 'kasy', 'zasobniky', 'rozdeleni') and jsonb_typeof(v) = 'object')
      or (k in ('terminal', 'poznamka') and jsonb_typeof(v) in ('string', 'number'));
  if prevzate ? 'rozdeleni' then
    -- z Rozdělení financí jen „tržba minus náklad“ (celé číslo, i záporné) a odečet (celé číslo); prázdné = podle pravidla
    if coalesce(prevzate #>> '{rozdeleni,zaklad}', '') !~ '^(-?[0-9]{1,12})?$'
       or coalesce(prevzate #>> '{rozdeleni,odecet}', '') !~ '^([0-9]{1,12})?$' then
      raise exception 'Rozdělení: částka musí být celé číslo.';
    end if;
    prevzate := jsonb_set(prevzate, '{rozdeleni}', coalesce((select jsonb_object_agg(k, v) from jsonb_each(prevzate -> 'rozdeleni') as t (k, v)
      where k in ('zaklad', 'odecet') and jsonb_typeof(v) = 'string'), '{}'::jsonb));
    if prevzate -> 'rozdeleni' = '{}'::jsonb then prevzate := prevzate - 'rozdeleni'; end if;
  end if;
  if prevzate = '{}'::jsonb then raise exception 'V tabulce není nic z výčetky.'; end if;
  select t.vstup into stary from public.trzba t where t.rok = p_rok and t.mesic = p_mesic;
  -- samotné rozdělení nezakládá měsíc (řádky Rozdělení financí jsou na celý rok dopředu)
  if stary is null and (select array_agg(k) from jsonb_object_keys(prevzate) as k) = array['rozdeleni'] then
    raise exception 'Měsíc %/% v appce ještě není – rozdělení půjde upravit, až bude výčetka.', p_mesic, p_rok;
  end if;
  novy := public.jsonb_slouc(coalesce(stary, '{}'::jsonb), prevzate);
  if novy is not distinct from stary then
    return jsonb_build_object('ok', true, 'zmena', false);
  end if;
  insert into public.trzba as t (rok, mesic, vstup, zmenil, zmeneno, z_google) values (p_rok, p_mesic, novy, null, now(), true)
  on conflict (rok, mesic) do update set vstup = excluded.vstup, zmenil = null, zmeneno = now(), z_google = true;
  return jsonb_build_object('ok', true, 'zmena', true);
end $$;
revoke all on function public.trzba_z_google(text, int, int, jsonb) from public;
grant execute on function public.trzba_z_google(text, int, int, jsonb) to anon, authenticated;

-- Náklady z Google tabulky: změněné a nové řádky (vrátí id nových podle řádku) a smazané (jen ty, které tabulka znala).
create or replace function public.naklady_z_google(p_klic text, p_rok int, p_mesic int, p_polozky jsonb default '[]', p_smazat jsonb default '[]')
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  x jsonb;
  id_ uuid;
  nove jsonb := '[]';
  zmeneno int := 0;
  smazano int := 0;
  d date;
  dr text;
  ca text;
  po text;
  ko text;
  zs boolean;
  pr date;
begin
  perform public.google_trzby_over(p_klic);
  if p_rok is null or p_rok not between 2020 and 2100 or p_mesic is null or p_mesic not between 1 and 12 then
    raise exception 'Špatný měsíc.';
  end if;
  p_polozky := coalesce(p_polozky, '[]');
  p_smazat := coalesce(p_smazat, '[]');
  if jsonb_typeof(p_polozky) <> 'array' or jsonb_array_length(p_polozky) > 200
     or jsonb_typeof(p_smazat) <> 'array' or jsonb_array_length(p_smazat) > 200 then
    raise exception 'Náklady z tabulky nejdou přečíst.';
  end if;
  for x in select value from jsonb_array_elements(p_polozky) loop
    if jsonb_typeof(x) <> 'object' then continue; end if;
    dr := coalesce(nullif(x ->> 'druh', ''), 'mimoradne');
    if dr not in ('obsluha', 'rezie', 'pokladnicky', 'mimoradne', 'vratky') then dr := 'mimoradne'; end if;
    ca := regexp_replace(coalesce(x ->> 'castka', ''), '\s', '', 'g');
    if ca !~ '^[0-9]{1,9}(\+[0-9]{1,9}){0,29}$' then
      raise exception 'Náklad na řádku %: částka „%“ nejde přečíst.', coalesce(x ->> 'radek', '?'), left(ca, 30);
    end if;
    d := case when coalesce(x ->> 'datum', '') ~ '^\d{4}-\d{2}-\d{2}$' then (x ->> 'datum')::date end;
    po := left(btrim(coalesce(x ->> 'popis', '')), 300);
    ko := left(btrim(coalesce(x ->> 'komu', '')), 300);
    zs := coalesce(x ->> 'ze_svych', 'false') in ('true', 't', '1');
    pr := case when zs and coalesce(x ->> 'proplaceno', '') ~ '^\d{4}-\d{2}-\d{2}$' then (x ->> 'proplaceno')::date end;
    id_ := case when coalesce(x ->> 'id', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (x ->> 'id')::uuid end;
    if id_ is not null and exists (select 1 from public.naklad n where n.id = id_ and n.rok = p_rok and n.mesic = p_mesic) then
      update public.naklad n
         set datum = d, druh = dr, castka = ca, popis = po, komu = ko, ze_svych = zs, proplaceno = pr, zmenil = null, zmeneno = now()
       where n.id = id_ and (n.datum, n.druh, n.castka, n.popis, n.komu, n.ze_svych, n.proplaceno) is distinct from (d, dr, ca, po, ko, zs, pr);
      if found then zmeneno := zmeneno + 1; end if;
    else
      -- nový řádek (nebo zkopírovaný z jiného měsíce): nový náklad s vlastním id
      insert into public.naklad (rok, mesic, datum, druh, castka, popis, komu, ze_svych, proplaceno, zmenil, zmeneno)
      values (p_rok, p_mesic, d, dr, ca, po, ko, zs, pr, null, now())
      returning id into id_;
      nove := nove || jsonb_build_array(jsonb_build_object('radek', x -> 'radek', 'id', id_));
    end if;
  end loop;
  delete from public.naklad n
   where n.rok = p_rok and n.mesic = p_mesic
     and n.id::text in (select value from jsonb_array_elements_text(p_smazat));
  get diagnostics smazano = row_count;
  return jsonb_build_object('ok', true, 'nove', nove, 'zmeneno', zmeneno, 'smazano', smazano);
end $$;
revoke all on function public.naklady_z_google(text, int, int, jsonb, jsonb) from public;
grant execute on function public.naklady_z_google(text, int, int, jsonb, jsonb) to anon, authenticated;
