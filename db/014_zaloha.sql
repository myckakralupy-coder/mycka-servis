-- Záloha všech dat (Michal 1. 12. 2026: „Potřebuji mít všechna data zálohovaná proti chybě serveru“).
-- Supabase na bezplatném tarifu nezálohuje. Každou noc proto funkce zaloha (supabase/functions/zaloha) vezme celou
-- databázi (všechny tabulky, uživatele bez hesel, seznam souborů v úložišti) a uloží ji mimo Supabase: na Google Disk
-- účtu myckakralupy@gmail.com (skript Googlu google/zaloha.gs.txt) a na server webu (Cloudflare).
-- Fotky z úložiště se posílají jen nové. Obnova: scripts/obnova_zalohy.mjs (README → Záloha a obnova).
-- Hesla a klíče (trezor: token Fio, klíč webu, klíč Disku) do zálohy nejdou. Skript jde pustit znovu.

-- Stav záloh (jeden řádek): kdy proběhla poslední, jak dopadla na Disku a na serveru webu. Vidí ho správce.
create table if not exists public.zaloha_stav (
  id int primary key default 1 check (id = 1),
  posledni_pokus timestamptz,
  posledni_uspech timestamptz,
  chyba text,
  velikost bigint,            -- bajty souboru zálohy (gzip)
  radku int,
  tabulek int,
  souboru int,                -- souborů v úložišti (fotky)
  disk_pripojen timestamptz,  -- kdy se připojil Google Disk
  disk_slozka text,           -- odkaz na složku záloh na Disku
  disk_posledni timestamptz,
  disk_chyba text,
  web_posledni timestamptz,
  web_chyba text
);
insert into public.zaloha_stav (id) values (1) on conflict (id) do nothing;
alter table public.zaloha_stav enable row level security;
drop policy if exists zaloha_stav_cte on public.zaloha_stav;
create policy zaloha_stav_cte on public.zaloha_stav for select to authenticated using (public.je_spravce());
revoke insert, update, delete, truncate on public.zaloha_stav from anon, authenticated;

-- Celá databáze jako jeden JSON: všechny tabulky schématu public, uživatelé přihlášení (bez hesel), seznam souborů
-- v úložišti (obsah posílá funkce zaloha zvlášť) a které migrace jsou v databázi. Jen pro funkci zaloha (service_role).
create or replace function public.zaloha_data() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_tabulky jsonb := '{}';
  v_pocty jsonb := '{}';
  v_radky jsonb;
  v_n bigint;
  v_migrace jsonb := '[]';
  t record;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relispartition order by c.relname loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb), count(*) from public.%I x', t.relname)
      into v_radky, v_n;
    v_tabulky := v_tabulky || jsonb_build_object(t.relname, v_radky);
    v_pocty := v_pocty || jsonb_build_object(t.relname, v_n);
  end loop;
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    execute 'select coalesce(jsonb_agg(coalesce(m.name, m.version) order by m.version), ''[]'') from supabase_migrations.schema_migrations m'
      into v_migrace;
  end if;
  return jsonb_build_object(
    'format', 'mycka-zaloha',
    'verze', 1,
    'vytvoreno', now(),
    'migrace', v_migrace,
    'pocty', v_pocty,
    'tabulky', v_tabulky,
    -- přihlášení: jen údaje k obnově účtů, žádná hesla ani tokeny
    'uzivatele', (select coalesce(jsonb_agg(u.j order by u.j ->> 'email'), '[]') from (
      select (select jsonb_object_agg(e.key, e.value) from jsonb_each(to_jsonb(au)) e
              where e.key in ('id', 'email', 'phone', 'created_at', 'updated_at', 'email_confirmed_at', 'phone_confirmed_at',
                              'last_sign_in_at', 'raw_app_meta_data', 'raw_user_meta_data', 'banned_until', 'deleted_at',
                              'is_anonymous')) as j
      from auth.users au) u),
    -- soubory v úložišti: verze (eTag) pozná, co už v záloze je
    'soubory', (select coalesce(jsonb_agg(jsonb_build_object(
        'bucket', o.bucket_id,
        'cesta', o.name,
        'verze', coalesce(to_jsonb(o) -> 'metadata' ->> 'eTag', to_jsonb(o) ->> 'updated_at', to_jsonb(o) ->> 'created_at', ''),
        'velikost', nullif(to_jsonb(o) -> 'metadata' ->> 'size', '')::bigint,
        'typ', to_jsonb(o) -> 'metadata' ->> 'mimetype') order by o.bucket_id, o.name), '[]')
      from storage.objects o where o.name is not null and right(o.name, 1) <> '/')
  );
end $$;

-- Obnova jedné tabulky ze zálohy (scripts/obnova_zalohy.mjs ji volá pro každou tabulku). Vezme jen sloupce, které
-- tabulka pořád má (novější sloupce dostanou výchozí hodnotu). Pouští se pod vlastníkem databáze se
-- session_replication_role = replica, ať nevadí pořadí tabulek ani triggery. Nikdo jiný ji volat nesmí.
create or replace function public.zaloha_vloz_tabulku(p_tabulka text, p_radky jsonb, p_smazat boolean default true)
returns bigint language plpgsql set search_path = '' as $$
declare
  v_sloupce text;
  v_n bigint;
begin
  if to_regclass(format('public.%I', p_tabulka)) is null then
    raise notice 'Tabulka % v databázi není, přeskakuji.', p_tabulka;
    return 0;
  end if;
  if p_smazat then execute format('delete from public.%I', p_tabulka); end if;
  if jsonb_typeof(p_radky) <> 'array' or jsonb_array_length(p_radky) = 0 then return 0; end if;
  select string_agg(quote_ident(a.attname), ', ' order by a.attnum) into v_sloupce
    from pg_attribute a
    where a.attrelid = format('public.%I', p_tabulka)::regclass and a.attnum > 0 and not a.attisdropped
      and a.attgenerated = '' and (p_radky -> 0) ? a.attname;
  if v_sloupce is null then return 0; end if;
  execute format('insert into public.%I (%s) select %s from jsonb_populate_recordset(null::public.%I, $1)',
    p_tabulka, v_sloupce, v_sloupce, p_tabulka) using p_radky;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- Klíč plánovače (jako u Fio): pg_cron volá funkci zaloha s náhodným klíčem z trezoru.
create or replace function public.zaloha_planovac_plati(p_klic text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(length(p_klic), 0) >= 32 and exists (
    select 1 from vault.decrypted_secrets ds where ds.name = 'zaloha_planovac' and ds.decrypted_secret = p_klic)
$$;

-- Kam zálohu poslat: adresa a klíč skriptu na Google Disku, hlavička pro server webu. Jen pro funkci zaloha.
create or replace function public.zaloha_cile() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'disk_url', (select ds.decrypted_secret from vault.decrypted_secrets ds where ds.name = 'zaloha_disk_url'),
    'disk_klic', (select ds.decrypted_secret from vault.decrypted_secrets ds where ds.name = 'zaloha_disk_klic'),
    'web_hlavicka', (select ds.decrypted_secret from vault.decrypted_secrets ds where ds.name = 'web_servis_hlavicka'))
$$;

-- Připojení Google Disku: adresa webové aplikace skriptu a klíč, který skript vydal (null = odpojit).
create or replace function public.zaloha_nastav_disk(p_url text, p_klic text, p_slozka text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if p_url is null or p_klic is null then
    delete from vault.secrets where name in ('zaloha_disk_url', 'zaloha_disk_klic');
    update public.zaloha_stav set disk_pripojen = null, disk_slozka = null, disk_chyba = null where id = 1;
    return;
  end if;
  if p_url !~ '^https://script\.google\.com/macros/s/[A-Za-z0-9_-]{20,200}/exec$' then
    raise exception 'Tohle není adresa webové aplikace Google Apps Script (https://script.google.com/macros/s/…/exec).';
  end if;
  if p_klic !~ '^[A-Za-z0-9]{32,128}$' then raise exception 'Klíč od skriptu nevypadá správně.'; end if;
  select s.id into v_id from vault.secrets s where s.name = 'zaloha_disk_url';
  if v_id is null then perform vault.create_secret(p_url, 'zaloha_disk_url', 'Záloha: adresa skriptu na Google Disku');
  else perform vault.update_secret(v_id, p_url); end if;
  v_id := null;
  select s.id into v_id from vault.secrets s where s.name = 'zaloha_disk_klic';
  if v_id is null then perform vault.create_secret(p_klic, 'zaloha_disk_klic', 'Záloha: klíč skriptu na Google Disku');
  else perform vault.update_secret(v_id, p_klic); end if;
  update public.zaloha_stav set disk_pripojen = now(), disk_slozka = p_slozka, disk_chyba = null where id = 1;
end $$;

-- Zápis stavu z funkce zaloha (jen povolené sloupce).
create or replace function public.zaloha_zapis(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.zaloha_stav z set
    posledni_pokus = case when p ? 'posledni_pokus' then (p ->> 'posledni_pokus')::timestamptz else z.posledni_pokus end,
    posledni_uspech = case when p ? 'posledni_uspech' then (p ->> 'posledni_uspech')::timestamptz else z.posledni_uspech end,
    chyba = case when p ? 'chyba' then left(p ->> 'chyba', 500) else z.chyba end,
    velikost = case when p ? 'velikost' then (p ->> 'velikost')::bigint else z.velikost end,
    radku = case when p ? 'radku' then (p ->> 'radku')::int else z.radku end,
    tabulek = case when p ? 'tabulek' then (p ->> 'tabulek')::int else z.tabulek end,
    souboru = case when p ? 'souboru' then (p ->> 'souboru')::int else z.souboru end,
    disk_slozka = case when p ? 'disk_slozka' then left(p ->> 'disk_slozka', 300) else z.disk_slozka end,
    disk_posledni = case when p ? 'disk_posledni' then (p ->> 'disk_posledni')::timestamptz else z.disk_posledni end,
    disk_chyba = case when p ? 'disk_chyba' then left(p ->> 'disk_chyba', 500) else z.disk_chyba end,
    web_posledni = case when p ? 'web_posledni' then (p ->> 'web_posledni')::timestamptz else z.web_posledni end,
    web_chyba = case when p ? 'web_chyba' then left(p ->> 'web_chyba', 500) else z.web_chyba end
  where z.id = 1;
end $$;

-- Naplánovaná záloha: zavolá funkci zaloha s klíčem plánovače (klíč si při prvním spuštění vyrobí).
create or replace function public.zaloha_spust_planovane() returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_klic text;
begin
  select ds.decrypted_secret into v_klic from vault.decrypted_secrets ds where ds.name = 'zaloha_planovac';
  if v_klic is null then
    v_klic := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    perform vault.create_secret(v_klic, 'zaloha_planovac', 'Klíč naplánované zálohy (pg_cron → funkce zaloha)');
  end if;
  return net.http_post(
    url := 'https://mylyuujwzcvfsenkhmal.supabase.co/functions/v1/zaloha',
    body := jsonb_build_object('akce', 'zalohuj', 'planovane', true),
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_klic),
    timeout_milliseconds := 150000);
end $$;

revoke all on function public.zaloha_data() from public, anon, authenticated;
revoke all on function public.zaloha_vloz_tabulku(text, jsonb, boolean) from public, anon, authenticated, service_role;
revoke all on function public.zaloha_planovac_plati(text) from public, anon, authenticated;
revoke all on function public.zaloha_cile() from public, anon, authenticated;
revoke all on function public.zaloha_nastav_disk(text, text, text) from public, anon, authenticated;
revoke all on function public.zaloha_zapis(jsonb) from public, anon, authenticated;
revoke all on function public.zaloha_spust_planovane() from public, anon, authenticated, service_role;
grant execute on function public.zaloha_data() to service_role;
grant execute on function public.zaloha_planovac_plati(text) to service_role;
grant execute on function public.zaloha_cile() to service_role;
grant execute on function public.zaloha_nastav_disk(text, text, text) to service_role;
grant execute on function public.zaloha_zapis(jsonb) to service_role;

-- Záloha každou noc v 2:17 UTC (3:17 v zimě, 4:17 v létě). Jen tam, kde je pg_cron (Supabase, ne testy).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    execute 'create extension if not exists pg_cron with schema pg_catalog';
    perform cron.schedule('zaloha', '17 2 * * *', 'select public.zaloha_spust_planovane()');
  end if;
end $$;
