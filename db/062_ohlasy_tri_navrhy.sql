-- Ohlasy z Instagramu a Facebooku: ke každému vždy aspoň tři návrhy odpovědi, z toho i podle textu, který napíše majitel
-- (Michal 28. 12. 2026: „Vzdy navrhnout aspon 3 odpovedi“ a „At muzu navrhnout odpoved nebo jen casti odpovedi“).
-- • navrhy = co navrhl Claude. Ukládají se najednou a méně než tři databáze nevezme.
-- • navrh = odpověď majitele, kterou se nepovedlo odeslat (ohlasy_vrat ji vrátí do políčka). Claude už do ní nepíše.
-- • Co majitel napíše do appky, celou odpověď nebo jen kousek, dostane rovnou funkce ohlasy; tady se to neukládá.
-- Navazuje na 061: po jejím případném puštění znovu se musí pustit i tenhle skript. Jde pustit znovu.

alter table public.ohlas add column if not exists navrhy text[];

-- Dřívější podoba s jediným návrhem.
drop function if exists public.ohlasy_uloz_navrh(uuid, text, text);

-- Uloží návrhy a radu. Nic neposílá. Používá ji funkce ohlasy a projekt „Marketing myčky“ v Claude (přes konektor Supabase).
-- false = ohlas už nečeká (mezitím ho někdo vyřídil). p_navrhy null = žádné návrhy (Claude odmítl psát, nebo se vrací stav předtím).
create or replace function public.ohlasy_uloz_navrh(p_id uuid, p_navrhy text[], p_rada text default null) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_navrhy text[];
begin
  select array_agg(x.t order by x.poradi) into v_navrhy from (
    select left(btrim(n.t, E' \n\r\t'), 1000) as t, min(n.poradi) as poradi
      from unnest(p_navrhy) with ordinality as n(t, poradi) group by 1) x where x.t <> '';
  if cardinality(v_navrhy) < 3 or (v_navrhy is null and cardinality(p_navrhy) > 0) then raise exception 'Návrhy musí být aspoň tři a každý jiný.'; end if;
  update public.ohlas o set navrhy = v_navrhy, rada = nullif(left(btrim(p_rada), 300), ''), navrh_od = null
   where o.id = p_id and o.stav = 'novy' and o.druh <> 'pozvanka';
  return found;
end $$;

-- Vybere, k čemu napsat návrhy, a označí to, ať to souběžná kontrola nepíše podruhé. p_id = nové návrhy na přání.
create or replace function public.ohlasy_k_napsani(p_id uuid default null, p_prani text default null, p_ted timestamptz default now())
returns setof public.ohlas
language sql volatile security definer set search_path = '' as $$
  update public.ohlas o set navrh_od = p_ted, navrh_pokusu = case when p_id is null then o.navrh_pokusu + 1 else 1 end,
         navrh_prani = left(nullif(btrim(p_prani), ''), 300)
   where o.id in (
     select x.id from public.ohlas x
      where x.stav = 'novy' and x.druh in ('komentar', 'oznaceni', 'recenze')
        and case when p_id is not null then x.id = p_id
                 else x.navrhy is null and x.rada is null and x.navrh_pokusu < 3 and (x.navrh_od is null or x.navrh_od < p_ted - interval '4 minutes') end
      order by x.kdy desc limit 5 for update skip locked)
  returning o.*
$$;

revoke all on function public.ohlasy_uloz_navrh(uuid, text[], text), public.ohlasy_k_napsani(uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function public.ohlasy_uloz_navrh(uuid, text[], text), public.ohlasy_k_napsani(uuid, text, timestamptz) to service_role;
