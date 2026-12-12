-- Záloha dat webu (Michal 12. 12. 2026: „Udělej to neprůstřelný i s daty“ a „A účty všech lidí a flotil s galeriemi“).
-- Server webu (Cloudflare, mycka-api 1.43) má svá data jen u Cloudflare (D1): členy Klubu a jejich účty, firmy, karty,
-- použití karet, vouchery, hlášení i fotky z galerií flotil. Funkce zaloha si je teď každou noc stáhne (jen čtení, klíč
-- propojení) a uloží mimo Cloudflare: do soukromého úložiště Supabase „zalohy“ (web/…, 30 dní) a na Google Disk
-- (Myčka – zálohy/Web myčky, 30 dní); fotky z galerií a závad jdou na Disk zvlášť, jen nové, a hodinu co hodinu se
-- dohání, co se v noci nestihlo. Naopak noční záloha servisní aplikace jde na server webu jako druhé místo vedle Disku.
-- Jen přidává (sloupce stavu, funkce, plánovač), nic nemaže. Obnova: README → Záloha a obnova (i webu).

-- 1) Stav záloh dat webu (jeden řádek zaloha_stav, vidí správce)
alter table public.zaloha_stav add column if not exists disk_verze int;              -- verze skriptu na Disku (2 = umí data webu)
alter table public.zaloha_stav add column if not exists web_data_pokus timestamptz;  -- poslední celá záloha dat webu (začátek)
alter table public.zaloha_stav add column if not exists web_data_uspech timestamptz; -- …uložená aspoň na jedno místo
alter table public.zaloha_stav add column if not exists web_data_chyba text;
alter table public.zaloha_stav add column if not exists web_data_disk timestamptz;   -- naposledy na Google Disku
alter table public.zaloha_stav add column if not exists web_data_supabase timestamptz; -- naposledy v úložišti Supabase
alter table public.zaloha_stav add column if not exists web_data_radku int;
alter table public.zaloha_stav add column if not exists web_data_tabulek int;
alter table public.zaloha_stav add column if not exists web_data_velikost bigint;
alter table public.zaloha_stav add column if not exists web_fotky int;               -- fotek na webu (galerie flotil, závady)
alter table public.zaloha_stav add column if not exists web_fotky_zbyva int;         -- kolik jich ještě není na Disku
alter table public.zaloha_stav add column if not exists web_fotky_chyba text;
alter table public.zaloha_stav add column if not exists web_server text;             -- verze serveru webu

-- Zápis stavu z funkce zaloha (jen povolené sloupce; nové pro data webu)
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
    disk_verze = case when p ? 'disk_verze' then (p ->> 'disk_verze')::int else z.disk_verze end,
    web_posledni = case when p ? 'web_posledni' then (p ->> 'web_posledni')::timestamptz else z.web_posledni end,
    web_chyba = case when p ? 'web_chyba' then left(p ->> 'web_chyba', 500) else z.web_chyba end,
    web_data_pokus = case when p ? 'web_data_pokus' then (p ->> 'web_data_pokus')::timestamptz else z.web_data_pokus end,
    web_data_uspech = case when p ? 'web_data_uspech' then (p ->> 'web_data_uspech')::timestamptz else z.web_data_uspech end,
    web_data_chyba = case when p ? 'web_data_chyba' then left(p ->> 'web_data_chyba', 500) else z.web_data_chyba end,
    web_data_disk = case when p ? 'web_data_disk' then (p ->> 'web_data_disk')::timestamptz else z.web_data_disk end,
    web_data_supabase = case when p ? 'web_data_supabase' then (p ->> 'web_data_supabase')::timestamptz else z.web_data_supabase end,
    web_data_radku = case when p ? 'web_data_radku' then (p ->> 'web_data_radku')::int else z.web_data_radku end,
    web_data_tabulek = case when p ? 'web_data_tabulek' then (p ->> 'web_data_tabulek')::int else z.web_data_tabulek end,
    web_data_velikost = case when p ? 'web_data_velikost' then (p ->> 'web_data_velikost')::bigint else z.web_data_velikost end,
    web_fotky = case when p ? 'web_fotky' then (p ->> 'web_fotky')::int else z.web_fotky end,
    web_fotky_zbyva = case when p ? 'web_fotky_zbyva' then (p ->> 'web_fotky_zbyva')::int else z.web_fotky_zbyva end,
    web_fotky_chyba = case when p ? 'web_fotky_chyba' then left(p ->> 'web_fotky_chyba', 500) else z.web_fotky_chyba end,
    web_server = case when p ? 'web_server' then left(p ->> 'web_server', 40) else z.web_server end
  where z.id = 1;
end $$;

-- 2) Soukromé úložiště na zálohy dat webu (jen funkce zaloha přes service_role; žádná pravidla pro appku)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('zalohy', 'zalohy', false, 52428800, array['application/gzip'])
on conflict (id) do nothing;

-- 3) Celá databáze do zálohy (jako v db/014): v seznamu souborů nejsou zálohy dat webu z úložiště „zalohy“ – ty mají
--    vlastní kopie, a kdyby šly i do zálohy servisu, zabraly by na Disku i na serveru webu místo dvakrát.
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
      from storage.objects o where o.name is not null and right(o.name, 1) <> '/' and o.bucket_id <> 'zalohy')
  );
end $$;

-- 4) Plánovač: celá záloha dat webu každou noc, a hodinu co hodinu dohánění – fotky, které se na Disk ještě nevešly,
--    a celá záloha znovu, když ta noční nevyšla (nejvýš jednou za 6 hodin). Když není co dohánět, nic se nevolá.
create or replace function public.zaloha_web_spust_planovane(p_dohnat boolean default false) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_klic text;
  s public.zaloha_stav;
begin
  select * into s from public.zaloha_stav z where z.id = 1;
  if p_dohnat then
    if s.web_data_pokus is not null and coalesce(s.web_data_uspech, '-infinity') < now() - interval '26 hours'
       and s.web_data_pokus < now() - interval '6 hours' then
      p_dohnat := false;
    elsif coalesce(s.web_fotky_zbyva, 0) <= 0 or coalesce(s.web_data_pokus, '-infinity') > now() - interval '30 minutes' then
      return null;
    end if;
  end if;
  select ds.decrypted_secret into v_klic from vault.decrypted_secrets ds where ds.name = 'zaloha_planovac';
  if v_klic is null then return null; end if; -- klíč plánovače vyrobí noční záloha servisu (db/014)
  return net.http_post(
    url := 'https://mylyuujwzcvfsenkhmal.supabase.co/functions/v1/zaloha',
    body := jsonb_build_object('akce', 'zalohuj_web', 'planovane', true, 'dohnat', p_dohnat),
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_klic),
    timeout_milliseconds := 150000);
end $$;

-- 5) Hlídač záloh jednou denně (ráno): co ze záloh nejde, v jednom upozornění správci (ať telefon nezahltí).
--    Noční zálohu servisu a Disk dál hlídá hlidac_kontrola (db/032); tady kopie servisu na serveru webu, data webu
--    a fotky z galerií.
create or replace function public.zaloha_kontrola(p_ted timestamptz default now()) returns int
language plpgsql volatile security definer set search_path = '' as $$
declare
  k public.zaloha_stav;
  v text[] := '{}';
  x text;
begin
  select * into k from public.zaloha_stav z where z.id = 1;
  if not found then return 0; end if;
  if k.web_chyba is not null and coalesce(k.posledni_pokus, '-infinity') > p_ted - interval '30 hours' then
    v := v || ('Kopie zálohy servisu na serveru webu: ' || k.web_chyba);
  end if;
  if k.web_data_pokus is not null then
    if coalesce(k.web_data_uspech, '-infinity') < p_ted - interval '30 hours' then
      v := v || ('Data webu (Klub, firmy, galerie) se nezálohují, poslední povedená '
        || coalesce(to_char(k.web_data_uspech at time zone 'Europe/Prague', 'FMDD. FMMM.'), 'nikdy') || '.');
    end if;
    foreach x in array array[k.web_data_chyba, k.web_fotky_chyba] loop
      if x is not null and not (x = any (v)) then v := v || x; end if;
    end loop;
  end if;
  if cardinality(v) = 0 then return 0; end if;
  if public.hlidac_ohlas('zaloha:denni', 'Zálohy: něco nejde', left(array_to_string(v, ' · '), 480), interval '20 hours') is null then
    return 0;
  end if;
  return 1;
end $$;

revoke all on function public.zaloha_zapis(jsonb) from public, anon, authenticated;
revoke all on function public.zaloha_data() from public, anon, authenticated;
revoke all on function public.zaloha_web_spust_planovane(boolean) from public, anon, authenticated, service_role;
revoke all on function public.zaloha_kontrola(timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.zaloha_zapis(jsonb) to service_role;
grant execute on function public.zaloha_data() to service_role;

-- Noční záloha dat webu ve 2:47 UTC (po záloze servisu ve 2:17), dohánění v :52 každou hodinu, kontrola v 7:41 UTC.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    execute 'create extension if not exists pg_cron with schema pg_catalog';
    perform cron.schedule('zaloha-web', '47 2 * * *', 'select public.zaloha_web_spust_planovane(false)');
    perform cron.schedule('zaloha-web-dohnat', '52 * * * *', 'select public.zaloha_web_spust_planovane(true)');
    perform cron.schedule('zaloha-kontrola', '41 7 * * *', 'select public.zaloha_kontrola()');
  end if;
end $$;
