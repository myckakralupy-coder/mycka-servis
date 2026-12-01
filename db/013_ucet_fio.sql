-- Bankovní účet u Fio (Michal 1. 12.): výpis plateb po měsících, příjmy, výdaje a zůstatek k libovolnému dni.
-- Pohyby a zůstatky stahuje funkce „fio“ přes API Fio s tokenem „Pouze sledovat účet“ (s ním nejde nic zaplatit).
-- Token vkládá správce v appce (Tržby → Účet); funkce ho ověří u Fio a uloží do Supabase Vault – appka ho zpátky
-- nedostane, v kódu ani v repozitáři není. Pohyby appka jen čte: správce a nahlížející s oblastí „trzby“.
-- Stahuje se na žádost správce a dvakrát denně samo (pg_cron → fio_stahni_planovane → funkce fio).

create table if not exists public.ucet_pohyb (
  id bigint primary key,                -- ID pohybu u Fio (jedinečné)
  datum date not null,
  castka numeric(14, 2) not null,       -- + příjem, − výdaj
  mena text not null default 'CZK',
  typ text,                             -- Bezhotovostní příjem, Platba kartou, Vklad pokladnou…
  protiucet text,                       -- číslo účtu/kód banky
  nazev_protiuctu text,
  banka text,
  vs text,
  ks text,
  ss text,
  zprava text,                          -- zpráva pro příjemce
  identifikace text,                    -- uživatelská identifikace
  komentar text,
  provedl text,
  upresneni text,
  stazeno timestamptz not null default now()
);
create index if not exists ucet_pohyb_datum on public.ucet_pohyb (datum desc, id desc);

-- Zůstatek na konci dne podle Fio, pro každý stažený den (i bez pohybu). Funkce ho počítá z počátečního zůstatku
-- výpisu a pohybů a ověří, že sedí s konečným. Den, který tu chybí, stažený není (zůstatek k němu appka nezná).
create table if not exists public.ucet_zustatek (
  datum date primary key,
  zustatek numeric(14, 2) not null,
  zapsano timestamptz not null default now()
);

-- Stav napojení (jediný řádek): účet, dokdy jsou pohyby stažené, poslední stažení a chyba. Token sem nepatří.
create table if not exists public.ucet_fio (
  id int primary key default 1 check (id = 1),
  ucet text,
  iban text,
  mena text,
  pripojeno timestamptz,                -- null = token není vložený (nebo byl odpojen)
  historie_od date,                     -- nejstarší stažený den
  stazeno_do date,
  posledni_pokus timestamptz,           -- Fio pustí na jeden token jen jedno volání za 30 s
  posledni_uspech timestamptz,
  chyba text
);

-- Příjmy a výdaje po měsících (appka nenačítá tisíce pohybů najednou). Pravidla přístupu jako u pohybů.
create or replace view public.ucet_mesic with (security_invoker = true) as
  select date_trunc('month', p.datum)::date as mesic,
         coalesce(sum(p.castka) filter (where p.castka > 0), 0) as prijmy,
         coalesce(-sum(p.castka) filter (where p.castka < 0), 0) as vydaje,
         sum(p.castka) as saldo,
         count(*)::int as pocet
    from public.ucet_pohyb p
   group by 1;

alter table public.ucet_pohyb enable row level security;
alter table public.ucet_zustatek enable row level security;
alter table public.ucet_fio enable row level security;
-- Číst: správce a nahlížející s oblastí „trzby“. Zapisuje jen funkce fio (service_role), z appky nikdo.
do $$
declare
  t text;
begin
  foreach t in array array['ucet_pohyb', 'ucet_zustatek', 'ucet_fio'] loop
    execute format('drop policy if exists %1$s_cte on public.%1$s', t);
    execute format('create policy %1$s_cte on public.%1$s for select to authenticated
                    using (public.je_spravce() or public.nahled_smi(''trzby''))', t);
    execute format('revoke insert, update, delete, truncate on public.%I from anon, authenticated', t);
  end loop;
end $$;
revoke all on public.ucet_mesic from anon;

-- ---------------------------------------------------------------------
-- Token a klíč plánovače v Supabase Vault – jen pro funkci fio (service_role), appka k nim nemá přístup.
-- ---------------------------------------------------------------------
create or replace function public.fio_token() returns text
language sql stable security definer set search_path = '' as $$
  select ds.decrypted_secret from vault.decrypted_secrets ds where ds.name = 'fio_token'
$$;

-- Uloží token (null = smaže ho, účet se odpojí; stažené pohyby zůstanou).
create or replace function public.fio_nastav_token(p_token text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  select s.id into v_id from vault.secrets s where s.name = 'fio_token';
  if p_token is null then
    if v_id is not null then delete from vault.secrets s where s.id = v_id; end if;
    return;
  end if;
  if p_token !~ '^[!-~]{32,128}$' then raise exception 'Tohle nevypadá jako token Fio (64 znaků bez mezer).'; end if;
  if v_id is null then
    perform vault.create_secret(p_token, 'fio_token', 'Token Fio API (Pouze sledovat účet) pro Tržby → Účet');
  else
    perform vault.update_secret(v_id, p_token);
  end if;
end $$;

-- Klíč, kterým se ranní stažení hlásí funkci fio (vznikne sám při prvním naplánovaném stažení).
create or replace function public.fio_planovac_plati(p_klic text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(length(p_klic), 0) >= 32 and exists (
    select 1 from vault.decrypted_secrets ds where ds.name = 'fio_planovac' and ds.decrypted_secret = p_klic)
$$;

-- Naplánované stažení: zavolá funkci fio (jen když je token vložený).
create or replace function public.fio_stahni_planovane() returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_klic text;
begin
  if not exists (select 1 from vault.secrets s where s.name = 'fio_token') then return null; end if;
  select ds.decrypted_secret into v_klic from vault.decrypted_secrets ds where ds.name = 'fio_planovac';
  if v_klic is null then
    v_klic := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    perform vault.create_secret(v_klic, 'fio_planovac', 'Klíč naplánovaného stahování z Fio (pg_cron → funkce fio)');
  end if;
  return net.http_post(
    url := 'https://mylyuujwzcvfsenkhmal.supabase.co/functions/v1/fio',
    body := jsonb_build_object('akce', 'stahni', 'planovane', true),
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_klic),
    timeout_milliseconds := 60000);
end $$;

revoke all on function public.fio_token() from public, anon, authenticated;
revoke all on function public.fio_nastav_token(text) from public, anon, authenticated;
revoke all on function public.fio_planovac_plati(text) from public, anon, authenticated;
revoke all on function public.fio_stahni_planovane() from public, anon, authenticated;
grant execute on function public.fio_token() to service_role;
grant execute on function public.fio_nastav_token(text) to service_role;
grant execute on function public.fio_planovac_plati(text) to service_role;

-- Stahování dvakrát denně (UTC 4:23 a 16:23, tj. ráno a odpoledne). Jen tam, kde je pg_cron (Supabase, ne testy).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    execute 'create extension if not exists pg_cron with schema pg_catalog';
    perform cron.schedule('fio-stahni', '23 4,16 * * *', 'select public.fio_stahni_planovane()');
  end if;
end $$;
