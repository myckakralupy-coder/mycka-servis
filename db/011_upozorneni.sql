-- Upozornění z webu myckakralupy.cz (Michal 30. 11. 2026): nový firemní účet (firma), nový člen Myčka Klubu (klub)
-- a zkouška ze správy webu (test). Web je posílá funkcí upozornit – stačí veřejný klíč, stejně jako nahlasit_zavadu;
-- stejné externi_id (firma-N, klub-N) se uloží jen jednou. Kdo co dostává, má každý u sebe v osoba.upozorneni
-- a nastaví si to sám v appce (Více → Upozornění z webu). Zkoušku vidí správci. Starší než 90 dní se mažou.
-- Skript jde pustit znovu.

alter table public.osoba add column if not exists upozorneni text[] not null default '{}';

create table if not exists public.upozorneni (
  id uuid primary key default gen_random_uuid(),
  druh text not null check (druh in ('firma', 'klub', 'test')),
  nazev text not null check (length(trim(nazev)) between 1 and 200),
  popis text,
  odkaz text,
  externi_id text unique,
  vytvoreno timestamptz not null default now()
);
create index if not exists upozorneni_vytvoreno on public.upozorneni (vytvoreno desc);

alter table public.upozorneni enable row level security;
drop policy if exists upozorneni_cte on public.upozorneni;
create policy upozorneni_cte on public.upozorneni for select to authenticated using (
  public.je_clen() and (
    druh = any (coalesce((select o.upozorneni from public.osoba o where o.id = auth.uid()), '{}'))
    or (druh = 'test' and public.je_spravce())
  )
);
revoke all on public.upozorneni from anon;
revoke insert, update, delete on public.upozorneni from authenticated;
grant select on public.upozorneni to authenticated;

-- Web: nejvýš 30 upozornění za hodinu a 200 za den (kdyby veřejný klíč někdo zneužil)
create or replace function public.upozornit(
  druh text, nazev text, popis text default null, odkaz text default null, externi_id text default null
) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  d text := lower(trim(coalesce(druh, '')));
  n text := left(trim(regexp_replace(coalesce(nazev, ''), '\s+', ' ', 'g')), 200);
  ext text := nullif(left(trim(coalesce(externi_id, '')), 80), '');
  stary uuid;
  novy uuid;
begin
  if d not in ('firma', 'klub', 'test') then raise exception 'Neznámý druh upozornění.'; end if;
  if n = '' then raise exception 'Chybí název upozornění.'; end if;
  if ext is not null then
    select u.id into stary from public.upozorneni u where u.externi_id = ext;
    if stary is not null then return jsonb_build_object('ok', true, 'id', stary, 'sloučeno', true); end if;
  end if;
  if (select count(*) from public.upozorneni u where u.vytvoreno > now() - interval '1 hour') >= 30
     or (select count(*) from public.upozorneni u where u.vytvoreno > now() - interval '1 day') >= 200 then
    raise exception 'Upozornění je teď moc najednou. Zkuste to prosím později.';
  end if;
  delete from public.upozorneni u where u.vytvoreno < now() - interval '90 days';
  insert into public.upozorneni (druh, nazev, popis, odkaz, externi_id)
  values (d, n, nullif(left(trim(coalesce(popis, '')), 3000), ''), nullif(left(trim(coalesce(odkaz, '')), 300), ''), ext)
  returning id into novy;
  return jsonb_build_object('ok', true, 'id', novy);
end $$;
revoke all on function public.upozornit(text, text, text, text, text) from public;
grant execute on function public.upozornit(text, text, text, text, text) to anon, authenticated;

-- Každý si sám zapne, co mu má chodit (jen 'firma' a 'klub'; zkoušku vidí správci vždy)
create or replace function public.nastav_moje_upozorneni(druhy text[]) returns text[]
language plpgsql volatile security definer set search_path = '' as $$
declare
  v text[];
begin
  if not public.je_clen() then raise exception 'Upozornění si nastavuje jen člen týmu.'; end if;
  select coalesce(array_agg(distinct x order by x), '{}') into v
    from unnest(coalesce(druhy, '{}')) x where x in ('firma', 'klub');
  update public.osoba set upozorneni = v where id = auth.uid();
  return v;
end $$;
revoke all on function public.nastav_moje_upozorneni(text[]) from public, anon;
grant execute on function public.nastav_moje_upozorneni(text[]) to authenticated;

-- Výchozí nastavení (Michal 30. 11. 2026): správce dostává nové firmy i členy Klubu, Michala nové firmy.
-- Jen tomu, kdo ještě nic nastavené nemá, takže druhé spuštění nic nepřepíše.
update public.osoba set upozorneni = '{firma,klub}' where role = 'spravce' and upozorneni = '{}';
update public.osoba set upozorneni = '{firma}' where jmeno = 'Michala' and upozorneni = '{}';
