-- Výčetka a náklady zůstávají jen v appce (Michal 3. 12. 2026: „výčetku nech jen v appce“ a „mimo ten zápis ať se
-- v originálu nic nezmění“). Do Google tabulek appka propisuje jen Rozdělení financí, Srovnání let a odvozy do banky;
-- zpátky z tabulky jde už jen Rozdělení financí: „tržba minus náklad“ a odečet.
-- • trzba_z_google přijme jen rozdeleni (zaklad, odecet) a jen u měsíce, který v appce už je – výčetku nepřevezme,
-- • naklady_z_google pryč (náklady v Google tabulkách nejsou).
-- Skript jde pustit znovu.

drop function if exists public.naklady_z_google(text, int, int, jsonb, jsonb);

create or replace function public.trzba_z_google(p_klic text, p_rok int, p_mesic int, p_vstup jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  roz jsonb;
  stary jsonb;
  novy jsonb;
begin
  perform public.google_trzby_over(p_klic);
  if p_rok is null or p_rok not between 2020 and 2100 or p_mesic is null or p_mesic not between 1 and 12 then
    raise exception 'Špatný měsíc.';
  end if;
  if p_vstup is null or jsonb_typeof(p_vstup) <> 'object' or char_length(p_vstup::text) > 2000
     or jsonb_typeof(p_vstup -> 'rozdeleni') is distinct from 'object'
     or exists (select 1 from jsonb_object_keys(p_vstup) as k where k <> 'rozdeleni') then
    raise exception 'Z tabulky jde do appky jen rozdělení (výčetka je jen v appce).';
  end if;
  -- „tržba minus náklad“ (celé číslo, i záporné) a odečet (celé číslo); prázdné = podle pravidla appky
  select coalesce(jsonb_object_agg(k, v), '{}') into roz
    from jsonb_each(p_vstup -> 'rozdeleni') as t (k, v)
   where k in ('zaklad', 'odecet') and jsonb_typeof(v) = 'string';
  if roz = '{}'::jsonb then raise exception 'Z tabulky nepřišlo nic z rozdělení.'; end if;
  if coalesce(roz ->> 'zaklad', '') !~ '^(-?[0-9]{1,12})?$' or coalesce(roz ->> 'odecet', '') !~ '^([0-9]{1,12})?$' then
    raise exception 'Rozdělení: částka musí být celé číslo.';
  end if;
  select t.vstup into stary from public.trzba t where t.rok = p_rok and t.mesic = p_mesic;
  if stary is null then
    raise exception 'Měsíc %/% v appce ještě není – rozdělení půjde upravit, až bude výčetka.', p_mesic, p_rok;
  end if;
  novy := public.jsonb_slouc(stary, jsonb_build_object('rozdeleni', roz));
  if novy is not distinct from stary then
    return jsonb_build_object('ok', true, 'zmena', false);
  end if;
  update public.trzba t set vstup = novy, zmenil = null, zmeneno = now(), z_google = true
   where t.rok = p_rok and t.mesic = p_mesic;
  return jsonb_build_object('ok', true, 'zmena', true);
end $$;
revoke all on function public.trzba_z_google(text, int, int, jsonb) from public;
grant execute on function public.trzba_z_google(text, int, int, jsonb) to anon, authenticated;
