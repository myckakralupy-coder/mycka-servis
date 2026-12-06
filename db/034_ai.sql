-- AI konektor (Michal 6. 12. 2026, 0:55): „Potřebuju, aby appku mohla ovládat AI, která do appky bude přistupovat
-- zvenku … a rád bych měl přístup do své AI přímo z aplikace, ale bez placené API.“ Zatím Grok a Claude (z jiného účtu).
--
-- Konektor je MCP server – funkce ai (supabase/functions/ai). Grok (grok.com/connectors → New Connector → Custom)
-- i Claude (Nastavení → Konektory → Přidat vlastní konektor) do něj vloží tajný odkaz …/functions/v1/ai/<klíč>.
-- Klíč vytvoří správce v appce (Správa → 🤖 AI); každá AI má svůj přístup, jde zvlášť zrušit a databáze drží jen otisk
-- klíče (sha256). AI jedná jménem správce, který přístup vytvořil (podpisy jako v appce), každý zápis nese značku
-- „🤖 AI (název přístupu)“ a každé volání se zapíše do ai_zaznam (90 dní).
-- Oprávnění (Michal na otázku neodpověděl, vzato doporučené „číst i zapisovat“): čte přehled, docházku, závady a úkoly,
-- servis, motohodiny, rutinu, zápisník, nákupy, sklad, kontakty, návody, tržby a stav robota panelu; zapisuje závady
-- a úkoly (i stav), servisní úkony, motohodiny, zápisník, nákupní seznam, docházku (přidat a upravit úsek, s důvodem –
-- zapíše se do záznamu změn), rutinu a posyp a pustí robota panelu na snímek nebo kontrolu. Mazat, vyplácet, měnit lidi,
-- nastavení, odstávky (web) a tržby nesmí – na to žádný nástroj není. Skript jde pustit znovu.

-- ---------------------------------------------------------------------
-- 1) Přístupy a záznam volání (vidí jen správce)
-- ---------------------------------------------------------------------
create table if not exists public.ai_pristup (
  id uuid primary key default gen_random_uuid(),
  nazev text not null check (char_length(btrim(nazev)) between 1 and 40),
  otisk text not null unique,                 -- sha256 klíče (hex); klíč sám se nikde neukládá
  zacatek text not null,                      -- prvních 10 znaků klíče, ať jde poznat, který odkaz je který
  vytvoril uuid not null references public.osoba (id) on delete cascade,
  vytvoreno timestamptz not null default now(),
  pouzito timestamptz,
  pouziti int not null default 0,
  zruseno timestamptz
);
alter table public.ai_pristup enable row level security;
drop policy if exists ai_pristup_cte on public.ai_pristup;
create policy ai_pristup_cte on public.ai_pristup for select to authenticated using (public.je_spravce());
revoke insert, update, delete, truncate on public.ai_pristup from anon, authenticated;

create table if not exists public.ai_zaznam (
  id bigserial primary key,
  pristup_id uuid references public.ai_pristup (id) on delete cascade,
  kdy timestamptz not null default now(),
  nastroj text not null,
  vstup jsonb,
  ok boolean not null,
  chyba text
);
create index if not exists ai_zaznam_pristup on public.ai_zaznam (pristup_id, kdy desc);
create index if not exists ai_zaznam_kdy on public.ai_zaznam (kdy);
alter table public.ai_zaznam enable row level security;
drop policy if exists ai_zaznam_cte on public.ai_zaznam;
create policy ai_zaznam_cte on public.ai_zaznam for select to authenticated using (public.je_spravce());
revoke insert, update, delete, truncate on public.ai_zaznam from anon, authenticated;

-- ---------------------------------------------------------------------
-- 2) Appka (správce): nový přístup (klíč se ukáže jen jednou), seznam, zrušit
-- ---------------------------------------------------------------------
create or replace function public.ai_pristup_novy(p_nazev text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_klic text;
  v_id uuid;
begin
  if not public.je_spravce() then raise exception 'Přístup pro AI vytváří jen správce.'; end if;
  if char_length(btrim(coalesce(p_nazev, ''))) not between 1 and 40 then raise exception 'Pojmenuj přístup (třeba Grok nebo Claude), nejvýš 40 znaků.'; end if;
  if (select count(*) from public.ai_pristup a where a.zruseno is null) >= 10 then raise exception 'Platných přístupů je už 10 – nejdřív nějaký zruš.'; end if;
  v_klic := 'mai_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into public.ai_pristup (nazev, otisk, zacatek, vytvoril)
  values (btrim(p_nazev), encode(sha256(convert_to(v_klic, 'UTF8')), 'hex'), left(v_klic, 10), auth.uid())
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'nazev', btrim(p_nazev), 'klic', v_klic);
end $$;

create or replace function public.ai_pristupy() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.je_spravce() then raise exception 'Přístupy pro AI vidí jen správce.'; end if;
  return jsonb_build_object(
    'pristupy', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'nazev', a.nazev, 'zacatek', a.zacatek, 'vytvoreno', a.vytvoreno,
        'vytvoril', a.vytvoril, 'pouzito', a.pouzito, 'pouziti', a.pouziti, 'zruseno', a.zruseno) order by a.zruseno nulls first, a.vytvoreno desc), '[]'::jsonb)
      from public.ai_pristup a),
    'zaznam', (select coalesce(jsonb_agg(jsonb_build_object('kdy', z.kdy, 'pristup', a.nazev, 'nastroj', z.nastroj, 'ok', z.ok, 'chyba', z.chyba) order by z.kdy desc), '[]'::jsonb)
      from (select * from public.ai_zaznam x order by x.kdy desc limit 40) z left join public.ai_pristup a on a.id = z.pristup_id));
end $$;

create or replace function public.ai_pristup_zrusit(p_id uuid) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.je_spravce() then raise exception 'Přístup pro AI ruší jen správce.'; end if;
  update public.ai_pristup a set zruseno = now() where a.id = p_id and a.zruseno is null;
  return found;
end $$;

-- ---------------------------------------------------------------------
-- 3) Pomocníci nástrojů
-- ---------------------------------------------------------------------
-- Podpis: AI jedná jménem správce (auth.uid() pro podpisy v databázi). bez_podpisu = zápis za někoho jiného.
create or replace function public.ai_podpis(p_osoba uuid) returns void
language plpgsql volatile set search_path = '' as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_osoba::text, ''), true);
  perform set_config('request.jwt.claims', case when p_osoba is null then '{}' else jsonb_build_object('sub', p_osoba, 'role', 'authenticated')::text end, true);
end $$;

create or replace function public.ai_znacka() returns text
language sql stable set search_path = '' as $$
  select '🤖 AI (' || coalesce(nullif(current_setting('mycka.ai', true), ''), 'AI') || ')'
$$;

create or replace function public.ai_bool(p text) returns boolean
language sql immutable set search_path = '' as $$
  select lower(btrim(coalesce(p, ''))) in ('true', 't', '1', 'ano', 'yes', 'y')
$$;

create or replace function public.ai_cislo(p text) returns numeric
language plpgsql immutable set search_path = '' as $$
begin
  if btrim(coalesce(p, '')) = '' then return null; end if;
  return replace(replace(btrim(p), ' ', ''), ',', '.')::numeric;
exception when others then
  raise exception 'Tohle není číslo: „%“.', p;
end $$;

create or replace function public.ai_den(p text) returns date
language plpgsql stable set search_path = '' as $$
declare
  x text := lower(btrim(coalesce(p, '')));
begin
  if x = '' then return null; end if;
  if x in ('dnes', 'today') then return public.dnes(); end if;
  if x in ('vcera', 'včera', 'yesterday') then return public.dnes() - 1; end if;
  return x::date;
exception when others then
  raise exception 'Nerozumím datu „%“. Pošli ho jako 2026-12-06.', p;
end $$;

-- Čas: „08:00“ (s dnem), ISO s časovým pásmem, nebo ISO bez pásma = pražský čas.
create or replace function public.ai_cas(p text, p_den date default null) returns timestamptz
language plpgsql stable set search_path = '' as $$
declare
  x text := btrim(coalesce(p, ''));
begin
  if x = '' then return null; end if;
  if x ~ '^\d{1,2}:\d{2}$' then
    return ((coalesce(p_den, public.dnes())::text || ' ' || x)::timestamp at time zone 'Europe/Prague');
  end if;
  if x ~ '\d{1,2}:\d{2}(:\d{2}(\.\d+)?)?\s*([Zz]|[+-]\d{2}(:?\d{2})?)$' then return x::timestamptz; end if;
  return x::timestamp at time zone 'Europe/Prague';
exception when others then
  raise exception 'Nerozumím času „%“. Pošli ho jako 2026-12-06T08:00 (pražský čas) nebo 08:00 a den.', p;
end $$;

-- Místo: box1–box5, vys1–vys4, mycka (i „Box 1“, „vysavač 2“, „celá myčka“).
create or replace function public.ai_misto(p text) returns text
language plpgsql stable set search_path = '' as $$
declare
  x text := regexp_replace(translate(lower(btrim(coalesce(p, ''))), 'áčďéěíňóřšťúůýž', 'acdeeinorstuuyz'), '\s+', ' ', 'g');
  m text;
begin
  if x in ('mycka', 'cela mycka', 'cela mycka/sdilene', 'sdilene', 'technika', 'technicka mistnost') then return 'mycka'; end if;
  if x ~ '^[1-5]$' then return 'box' || x; end if;
  m := substring(x from '^(?:box|wp|wash bay) ?([1-5])$');
  if m is not null then return 'box' || m; end if;
  m := substring(x from '^(?:vys|vysavac) ?([1-4])$');
  if m is not null then return 'vys' || m; end if;
  if exists (select 1 from public.misto mi where mi.id = x) then return x; end if;
  raise exception 'Neznámé místo „%“. Použij box1–box5, vys1–vys4 nebo mycka.', p;
end $$;

create or replace function public.ai_mista(p jsonb) returns text[]
language plpgsql stable set search_path = '' as $$
begin
  if p is null or jsonb_typeof(p) = 'null' then return '{}'; end if;
  if jsonb_typeof(p) = 'string' then return array[public.ai_misto(p #>> '{}')]; end if;
  if jsonb_typeof(p) = 'array' then
    return coalesce((select array_agg(distinct public.ai_misto(e)) from jsonb_array_elements_text(p) e), '{}');
  end if;
  raise exception 'Místa pošli jako seznam, třeba ["box1", "box2"].';
end $$;

-- Člověk podle jména (přesně, jinak začátek jména); nejasné nebo neznámé jméno = chyba se seznamem lidí.
create or replace function public.ai_osoba(p text) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  x text := translate(lower(btrim(coalesce(p, ''))), 'áčďéěíňóřšťúůýž', 'acdeeinorstuuyz');
  v_n int;
  v_id text;
begin
  if x = '' then return null; end if;
  -- přesně (bez ohledu na háčky a čárky), jinak jednoznačný začátek jména
  select count(*), min(o.id::text) into v_n, v_id from public.osoba o where o.aktivni and o.role <> 'nahled'
     and translate(lower(o.jmeno), 'áčďéěíňóřšťúůýž', 'acdeeinorstuuyz') = x;
  if v_n = 1 then return v_id::uuid; end if;
  select count(*), min(o.id::text) into v_n, v_id from public.osoba o where o.aktivni and o.role <> 'nahled'
     and translate(lower(o.jmeno), 'áčďéěíňóřšťúůýž', 'acdeeinorstuuyz') like x || '%';
  if v_n = 1 then return v_id::uuid; end if;
  raise exception 'Nevím, kdo je „%“. Lidé: %.', p,
    (select string_agg(o.jmeno, ', ' order by o.jmeno) from public.osoba o where o.aktivni and o.role <> 'nahled');
end $$;

create or replace function public.ai_jmeno(p uuid) returns text
language sql stable security definer set search_path = '' as $$
  select o.jmeno from public.osoba o where o.id = p
$$;

-- ---------------------------------------------------------------------
-- 4) Nástroje: čtení
-- ---------------------------------------------------------------------
create or replace function public.ai_n_prehled(v jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  d date := public.dnes();
  ja uuid := auth.uid();
begin
  return jsonb_build_object(
    'ted', to_char(now() at time zone 'Europe/Prague', 'YYYY-MM-DD HH24:MI'),
    'v_praci', (select coalesce(jsonb_agg(o.jmeno order by o.jmeno), '[]'::jsonb) from public.osoba o where o.id = any (public.posyp_v_praci(now()))),
    'dochazka_dnes', (select coalesce(jsonb_agg(jsonb_build_object('kdo', o.jmeno, 'od', to_char(x.prichod at time zone 'Europe/Prague', 'HH24:MI'),
        'do', to_char(x.odchod at time zone 'Europe/Prague', 'HH24:MI')) order by x.prichod), '[]'::jsonb)
      from public.dochazka x join public.osoba o on o.id = x.osoba_id where x.den = d),
    'posyp', jsonb_build_object(
      'vyzvy', (select coalesce(jsonb_object_agg(z.slot, jsonb_build_object('stav', z.stav, 'vznik', z.vznik, 'odlozeno_do', z.odlozeno_do,
          'vyrizeno', z.vyrizeno, 'vyridil', public.ai_jmeno(z.vyridil))), '{}'::jsonb) from public.posyp_vyzva z where z.den = d),
      'dnes', (select coalesce(jsonb_agg(jsonb_build_object('druh', p.druh, 'kdy', to_char(p.kdy at time zone 'Europe/Prague', 'HH24:MI'),
          'kdo', public.ai_jmeno(p.zapsal)) order by p.kdy), '[]'::jsonb)
        from public.posyp p where (p.kdy at time zone 'Europe/Prague')::date = d)),
    'zavady_a_ukoly', jsonb_build_object(
      'otevrenych', (select count(*) from public.ukol u where u.stav <> 'hotovo'),
      'urgentnich', (select count(*) from public.ukol u where u.stav <> 'hotovo' and u.urgentni),
      'nejnovejsi', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
        select u.id, u.nazev, u.druh, u.mista, u.urgentni, u.stav, (u.zalozeno at time zone 'Europe/Prague')::date as zalozeno
          from public.ukol u where u.stav <> 'hotovo' order by u.urgentni desc, u.zalozeno desc limit 10) x)),
    'odstavky', (select coalesce(jsonb_agg(jsonb_build_object('zarizeni', s.zarizeni, 'duvod', s.duvod, 'od', s.zacatek, 'do', s.konec,
        'planovana', s.zacatek > now()) order by s.zacatek), '[]'::jsonb)
      from public.odstavka s where s.ukonceno is null and coalesce(s.konec, 'infinity') > now() and s.zacatek <= now() + interval '7 days'),
    'chyby_panelu', (select coalesce(jsonb_agg(jsonb_build_object('pole', c.nazev, 'napis', c.text, 'od', c.zjisteno) order by c.zjisteno), '[]'::jsonb)
      from public.panel_chyba c where c.vyreseno is null),
    'rutina_dnes', (select jsonb_build_object('hotovo', r.hotovo, 'polozek', cardinality(r.polozky), 'problemu', r.problemu,
        'lide', (select coalesce(jsonb_agg(public.ai_jmeno(l)), '[]'::jsonb) from unnest(r.lide) l)) from public.rutina_den r where r.den = d),
    'motohodiny_posledni', (select coalesce(jsonb_object_agg(x.misto_id, jsonb_build_object('datum', x.datum, 'mth', x.mth)), '{}'::jsonb)
      from (select distinct on (o.misto_id) o.misto_id, o.datum, o.mth from public.odecet o order by o.misto_id, o.datum desc) x),
    'pripominky_dnes', (select coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'text', left(z.text, 200), 'kdy', z.pripomenout) order by z.pripomenout), '[]'::jsonb)
      from public.zapisnik z where z.hotovo is null and z.pripomenout is not null and (z.pripomenout at time zone 'Europe/Prague')::date = d
        and (z.osoba_id = ja or z.viditelnost = 'vsichni' or (z.viditelnost = 'vybrani' and ja = any (z.komu)))),
    'hlidac_nevideno', (select count(*) from public.hlidac h where h.videno is null and h.vytvoreno > now() - interval '7 days'));
end $$;

create or replace function public.ai_n_dochazka(v jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_od date := coalesce(public.ai_den(v ->> 'od'), date_trunc('month', public.dnes())::date);
  v_do date := coalesce(public.ai_den(v ->> 'do'), public.dnes());
  v_kdo uuid := public.ai_osoba(v ->> 'osoba');
begin
  if v_do < v_od then raise exception 'Do je dřív než od.'; end if;
  if v_do - v_od > 400 then raise exception 'Nejvýš rok najednou.'; end if;
  return jsonb_build_object('od', v_od, 'do', v_do, 'lide', (select coalesce(jsonb_agg(q.x order by q.jmeno), '[]'::jsonb) from (
    select o.jmeno, jsonb_build_object('kdo', o.jmeno,
      'hodin', round(sum(extract(epoch from (coalesce(d.odchod, least(now(), d.prichod + interval '16 hours')) - d.prichod))) / 3600.0, 2),
      'useky', jsonb_agg(jsonb_build_object('id', d.id, 'den', d.den, 'od', to_char(d.prichod at time zone 'Europe/Prague', 'HH24:MI'),
        'do', to_char(d.odchod at time zone 'Europe/Prague', 'HH24:MI'), 'vyplaceno', d.vyplaceno) order by d.prichod)) as x
      from public.dochazka d join public.osoba o on o.id = d.osoba_id
     where d.den between v_od and v_do and (v_kdo is null or d.osoba_id = v_kdo)
     group by o.jmeno) q));
end $$;

create or replace function public.ai_n_ukoly(v jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_stav text := coalesce(nullif(v ->> 'stav', ''), 'otevrene');
  v_druh text := nullif(v ->> 'druh', '');
  v_limit int := least(greatest(coalesce(public.ai_cislo(v ->> 'limit')::int, 50), 1), 200);
begin
  if v_stav not in ('otevrene', 'hotove', 'vse') then raise exception 'Stav je otevrene, hotove nebo vse.'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
    select u.id, u.nazev, u.druh, u.mista, u.urgentni, u.stav, left(u.popis, 600) as popis, u.od_zakaznika,
           (u.zalozeno at time zone 'Europe/Prague')::date as zalozeno, public.ai_jmeno(u.zalozil) as zalozil,
           (u.vyreseno at time zone 'Europe/Prague')::date as vyreseno, public.ai_jmeno(u.vyresil) as vyresil
      from public.ukol u
     where (v_stav = 'vse' or (v_stav = 'otevrene' and u.stav <> 'hotovo') or (v_stav = 'hotove' and u.stav = 'hotovo'))
       and (v_druh is null or u.druh = v_druh)
     order by (u.stav = 'hotovo'), u.urgentni desc, u.zalozeno desc limit v_limit) x);
end $$;

create or replace function public.ai_n_servis(v jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_dni int := least(greatest(coalesce(public.ai_cislo(v ->> 'dni')::int, 30), 1), 400);
begin
  return jsonb_build_object(
    'vysvetleni', 'Plány: typ mth = interval v motohodinách (na každém boxu zvlášť, soucet_boxu = součet všech boxů), dny = interval ve dnech, potreba = podle potřeby. posledni = poslední úkon na místě (datum, mth). Na řadě je, když od posledního uplynul interval.',
    'plany', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nazev', p.nazev, 'typ', p.typ, 'interval', p.interval_hodnota,
        'soucet_boxu', p.soucet_boxu, 'mista', p.mista, 'narocnost', p.narocnost,
        'posledni', (select coalesce(jsonb_agg(jsonb_build_object('misto', l.misto_id, 'datum', l.datum, 'mth', l.mth)), '[]'::jsonb)
          from public.plan_posledni l where l.plan_id = p.id)) order by p.poradi), '[]'::jsonb)
      from public.plan p where p.aktivni),
    'motohodiny_posledni', (select coalesce(jsonb_object_agg(x.misto_id, jsonb_build_object('datum', x.datum, 'mth', x.mth)), '{}'::jsonb)
      from (select distinct on (o.misto_id) o.misto_id, o.datum, o.mth from public.odecet o order by o.misto_id, o.datum desc) x),
    'zaznamy', (select coalesce(jsonb_agg(jsonb_build_object('datum', z.datum, 'plan', z.plan_id, 'nazev', coalesce(z.nazev, p.nazev), 'mista', z.mista,
        'mth', z.mth, 'naklady', z.naklady, 'poznamka', z.poznamka, 'provedl', public.ai_jmeno(z.provedl)) order by z.datum desc, z.zapsano desc), '[]'::jsonb)
      from public.zaznam z left join public.plan p on p.id = z.plan_id where z.datum >= public.dnes() - v_dni));
end $$;

create or replace function public.ai_n_motohodiny(v jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_od date := coalesce(public.ai_den(v ->> 'od'), public.dnes() - 60);
begin
  return (select coalesce(jsonb_object_agg(q.misto_id, q.x), '{}'::jsonb) from (
    select o.misto_id, jsonb_agg(jsonb_build_object('datum', o.datum, 'mth', o.mth, 'zdroj', o.zdroj) order by o.datum) as x
      from public.odecet o where o.datum >= v_od group by o.misto_id) q);
end $$;

create or replace function public.ai_n_rutina(v jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  d date := coalesce(public.ai_den(v ->> 'den'), public.dnes());
begin
  return jsonb_build_object(
    'den', d,
    'polozky', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nazev', p.nazev, 'sekce', p.sekce, 'pro_kazdy_box', p.pro_kazdy_box,
        'dny', p.dny, 'jen_zima', p.jen_zima, 'jednotka', p.jednotka, 'moznosti', p.moznosti, 'napoveda', left(p.napoveda, 400)) order by p.poradi), '[]'::jsonb)
      from public.rutina_polozka p where p.aktivni),
    'den_souhrn', (select jsonb_build_object('hotovo', r.hotovo, 'polozek', cardinality(r.polozky), 'problemu', r.problemu, 'cekaji', r.polozky)
      from public.rutina_den r where r.den = d),
    'zapsano', (select coalesce(jsonb_agg(jsonb_build_object('polozka', z.polozka_id, 'misto', z.misto_id, 'vysledek', z.vysledek, 'poznamka', z.poznamka,
        'kdo', public.ai_jmeno(z.zapsal), 'kdy', to_char(coalesce(z.odklik, z.zapsano) at time zone 'Europe/Prague', 'HH24:MI')) order by z.polozka_id, z.misto_id), '[]'::jsonb)
      from public.rutina_zapis z where z.den = d));
end $$;

create or replace function public.ai_n_zapisnik(v jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  ja uuid := auth.uid();
  vse boolean := public.ai_bool(v ->> 'vcetne_hotovych');
begin
  return (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
    select z.id, z.text, z.ukol, z.viditelnost, public.ai_jmeno(z.osoba_id) as autor, z.pripomenout, z.hotovo, z.vytvoreno
      from public.zapisnik z
     where (z.osoba_id = ja or z.viditelnost = 'vsichni' or (z.viditelnost = 'vybrani' and ja = any (z.komu)))
       and (vse or z.hotovo is null)
     order by z.vytvoreno desc limit 100) x);
end $$;

create or replace function public.ai_n_nakupy(v jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  return (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
    select n.id, n.co, n.kolik, n.kategorie, n.stav, n.urgentni, n.poznamka, (n.zalozeno at time zone 'Europe/Prague')::date as zalozeno,
           public.ai_jmeno(n.zalozil) as zalozil
      from public.nakup n where n.stav <> 'doruceno' or n.doruceno > now() - interval '30 days'
     order by (n.stav = 'doruceno'), n.urgentni desc, n.zalozeno desc limit 200) x);
end $$;

create or replace function public.ai_n_sklad(v jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  return (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
    select d.id, d.nazev, d.okruh, d.skladem, d.jednotka, d.min_zasoba, d.kriticnost, d.stav, d.posledni_vymena, left(d.poznamka, 300) as poznamka
      from public.dil d where d.aktivni order by d.okruh, d.nazev) x);
end $$;

create or replace function public.ai_n_kontakty(v jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  q text := lower(btrim(coalesce(v ->> 'hledat', '')));
begin
  return (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
    select k.nazev, k.kategorie, k.telefon, k.email, k.web, k.osoba, k.co_resi, k.dostupnost, k.havarie, left(k.poznamka, 300) as poznamka
      from public.kontakt k
     where q = '' or lower(concat_ws(' ', k.nazev, k.kategorie, k.co_resi, k.osoba, k.poznamka)) like '%' || q || '%'
     order by k.havarie desc, k.poradi, k.nazev limit 100) x);
end $$;

create or replace function public.ai_n_navody(v jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_id text := nullif(btrim(coalesce(v ->> 'id', '')), '');
begin
  if v_id is not null then
    return (select jsonb_build_object('id', n.id, 'nazev', n.nazev, 'kategorie', n.kategorie, 'obsah', n.obsah) from public.navod n where n.id = v_id);
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'nazev', n.nazev, 'kategorie', n.kategorie) order by n.kategorie, n.poradi), '[]'::jsonb)
    from public.navod n where n.aktivni);
end $$;

create or replace function public.ai_n_trzby(v jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_rok int := coalesce(public.ai_cislo(v ->> 'rok')::int, extract(year from public.dnes())::int);
begin
  return jsonb_build_object(
    'rok', v_rok,
    'vysvetleni', 'trzby = vstup z měsíční uzávěrky (počítadla a hotovost tak, jak je zapisuje appka, v Kč); naklady = součet nákladů po druzích (Kč).',
    'trzby', (select coalesce(jsonb_agg(jsonb_build_object('mesic', t.mesic, 'vstup', t.vstup) order by t.mesic), '[]'::jsonb) from public.trzba t where t.rok = v_rok),
    'naklady', (select coalesce(jsonb_agg(jsonb_build_object('mesic', q.mesic, 'druh', q.druh, 'kc', q.kc) order by q.mesic, q.druh), '[]'::jsonb) from (
      select n.mesic, n.druh, sum((select sum(case when btrim(c) ~ '^-?\d+(\.\d+)?$' then btrim(c)::numeric end) from unnest(string_to_array(replace(n.castka, ',', '.'), '+')) c)) as kc
        from public.naklad n where n.rok = v_rok group by n.mesic, n.druh) q));
end $$;

create or replace function public.ai_n_panel(v jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s jsonb := public.stav_robota();
begin
  return (s - 'token' - 'token_zmenen') || jsonb_build_object(
    'chyby_panelu', (select coalesce(jsonb_agg(jsonb_build_object('pole', c.nazev, 'napis', c.text, 'od', c.zjisteno, 'naposledy', c.naposledy) order by c.zjisteno), '[]'::jsonb)
      from public.panel_chyba c where c.vyreseno is null),
    'poznamka', 'MOTOVLOD na panelu není chyba (myčka nemá kotel) – nehlas ji.');
end $$;

create or replace function public.ai_n_lide(v jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('jmeno', o.jmeno, 'role', o.role) order by o.role, o.jmeno), '[]'::jsonb)
    from public.osoba o where o.aktivni and o.role <> 'nahled'
$$;

-- ---------------------------------------------------------------------
-- 5) Nástroje: zápisy (podpis jménem správce, značka 🤖 AI)
-- ---------------------------------------------------------------------
create or replace function public.ai_n_zalozit_ukol(v jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_nazev text := btrim(coalesce(v ->> 'nazev', ''));
  v_druh text := coalesce(nullif(v ->> 'druh', ''), 'zavada');
  r public.ukol;
begin
  if char_length(v_nazev) < 3 then raise exception 'Napiš název – co nefunguje nebo co je potřeba udělat.'; end if;
  if v_druh not in ('zavada', 'ukol') then raise exception 'Druh je zavada (něco nefunguje) nebo ukol (co je potřeba udělat).'; end if;
  insert into public.ukol (nazev, druh, mista, urgentni, popis)
  values (left(v_nazev, 200), v_druh, public.ai_mista(v -> 'mista'), public.ai_bool(v ->> 'urgentni'),
          btrim(coalesce(v ->> 'popis', '') || E'\n\n' || public.ai_znacka()))
  returning * into r;
  return jsonb_build_object('id', r.id, 'nazev', r.nazev, 'druh', r.druh, 'mista', r.mista, 'urgentni', r.urgentni, 'stav', r.stav);
end $$;

create or replace function public.ai_n_zmenit_ukol(v jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_stav text := nullif(v ->> 'stav', '');
  v_pozn text := nullif(btrim(coalesce(v ->> 'poznamka', '')), '');
  r public.ukol;
begin
  if v_stav is not null and v_stav not in ('otevreno', 'ceka_na_dily', 'hotovo') then raise exception 'Stav je otevreno, ceka_na_dily nebo hotovo.'; end if;
  if v_stav is null and v_pozn is null then raise exception 'Pošli stav nebo poznámku.'; end if;
  update public.ukol u
     set stav = coalesce(v_stav, u.stav),
         popis = case when v_pozn is null then u.popis
                      else btrim(coalesce(u.popis, '') || E'\n\n' || to_char(now() at time zone 'Europe/Prague', 'FMDD. FMMM. HH24:MI') || ' ' || public.ai_znacka() || ': ' || v_pozn) end
   where u.id = (v ->> 'id')::uuid
  returning * into r;
  if r.id is null then raise exception 'Takový úkol není – id vrátí nástroj ukoly.'; end if;
  return jsonb_build_object('id', r.id, 'nazev', r.nazev, 'stav', r.stav);
end $$;

create or replace function public.ai_n_zapsat_servis(v jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_plan text := nullif(btrim(coalesce(v ->> 'plan_id', '')), '');
  v_nazev text := nullif(btrim(coalesce(v ->> 'nazev', '')), '');
  v_mista text[] := public.ai_mista(v -> 'mista');
  v_datum date := coalesce(public.ai_den(v ->> 'datum'), public.dnes());
  v_ja uuid := auth.uid();
  v_kdo uuid := coalesce(public.ai_osoba(v ->> 'kdo'), auth.uid());
  r public.zaznam;
begin
  if v_plan is not null and not exists (select 1 from public.plan p where p.id = v_plan) then raise exception 'Neznámý plán „%“ – seznam plánů vrátí nástroj servis.', v_plan; end if;
  if v_plan is null and v_nazev is null then raise exception 'Pošli plan_id (úkon z plánu servisu) nebo nazev (úkon mimo plán).'; end if;
  if v_datum > public.dnes() then raise exception 'Datum úkonu nemůže být v budoucnosti.'; end if;
  if cardinality(v_mista) = 0 then v_mista := coalesce((select p.mista from public.plan p where p.id = v_plan), '{mycka}'); end if;
  if v_kdo <> v_ja then perform public.ai_podpis(null); end if;   -- úkon udělal někdo jiný: podepíše ho on
  insert into public.zaznam (plan_id, nazev, mista, datum, mth, naklady, poznamka, provedl)
  values (v_plan, v_nazev, v_mista, v_datum, public.ai_cislo(v ->> 'mth'), public.ai_cislo(v ->> 'naklady'),
          btrim(coalesce(v ->> 'poznamka', '') || ' ' || public.ai_znacka()), v_kdo)
  returning * into r;
  perform public.ai_podpis(v_ja);
  return jsonb_build_object('id', r.id, 'plan', r.plan_id, 'nazev', r.nazev, 'mista', r.mista, 'datum', r.datum, 'mth', r.mth, 'provedl', public.ai_jmeno(r.provedl));
end $$;

create or replace function public.ai_n_zapsat_motohodiny(v jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_misto text := public.ai_misto(v ->> 'box');
  v_mth numeric := public.ai_cislo(v ->> 'mth');
  v_datum date := coalesce(public.ai_den(v ->> 'datum'), public.dnes());
  r public.odecet;
begin
  if v_misto !~ '^box[1-5]$' then raise exception 'Motohodiny jsou jen u boxů 1–5.'; end if;
  if v_mth is null or v_mth < 0 then raise exception 'Pošli motohodiny (číslo z počítadla).'; end if;
  insert into public.odecet (misto_id, datum, mth, zdroj) values (v_misto, v_datum, v_mth, 'ai')
  on conflict (misto_id, datum) do update set mth = excluded.mth, zdroj = 'ai'
  returning * into r;
  return jsonb_build_object('box', r.misto_id, 'datum', r.datum, 'mth', r.mth);
end $$;

create or replace function public.ai_n_zapisnik_pridat(v jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_text text := btrim(coalesce(v ->> 'text', ''));
  r public.zapisnik;
begin
  if char_length(v_text) < 2 then raise exception 'Napiš text zápisu.'; end if;
  insert into public.zapisnik (osoba_id, text, ukol, viditelnost, pripomenout)
  values (auth.uid(), left('🤖 ' || v_text, 4000), coalesce(nullif(v ->> 'ukol', '')::boolean, true),
          case when public.ai_bool(coalesce(v ->> 'jen_pro_me', 'false')) then 'ja' else 'vsichni' end,
          public.ai_cas(v ->> 'pripomenout'))
  returning * into r;
  return jsonb_build_object('id', r.id, 'text', r.text, 'viditelnost', r.viditelnost, 'pripomenout', r.pripomenout);
end $$;

create or replace function public.ai_n_pridat_nakup(v jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_co text := btrim(coalesce(v ->> 'co', ''));
  v_kat text := coalesce(nullif(v ->> 'kategorie', ''), 'ostatni');
  r public.nakup;
begin
  if char_length(v_co) < 2 then raise exception 'Napiš, co koupit.'; end if;
  if v_kat not in ('dil', 'chemie', 'drogerie', 'ostatni') then raise exception 'Kategorie je dil, chemie, drogerie nebo ostatni.'; end if;
  insert into public.nakup (co, kolik, kategorie, urgentni, poznamka)
  values (left(v_co, 200), nullif(left(btrim(coalesce(v ->> 'kolik', '')), 60), ''), v_kat, public.ai_bool(v ->> 'urgentni'),
          btrim(coalesce(v ->> 'poznamka', '') || ' ' || public.ai_znacka()))
  returning * into r;
  return jsonb_build_object('id', r.id, 'co', r.co, 'kolik', r.kolik, 'stav', r.stav);
end $$;

create or replace function public.ai_n_dochazka_pridat(v jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_kdo uuid := public.ai_osoba(v ->> 'osoba');
  v_den date := public.ai_den(v ->> 'den');
  v_duvod text := btrim(coalesce(v ->> 'duvod', ''));
  r public.dochazka;
begin
  if v_kdo is null then raise exception 'Komu úsek patří? Pošli osoba (jméno).'; end if;
  if char_length(v_duvod) < 3 then raise exception 'Napiš důvod (proč se docházka doplňuje) – uvidí ho správce v záznamu změn.'; end if;
  r := public.dochazka_pridej(public.ai_cas(v ->> 'od', v_den), public.ai_cas(v ->> 'do', v_den), public.ai_znacka() || ': ' || v_duvod, v_kdo);
  return jsonb_build_object('id', r.id, 'kdo', public.ai_jmeno(r.osoba_id), 'den', r.den,
    'od', to_char(r.prichod at time zone 'Europe/Prague', 'HH24:MI'), 'do', to_char(r.odchod at time zone 'Europe/Prague', 'HH24:MI'));
end $$;

create or replace function public.ai_n_dochazka_upravit(v jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  u public.dochazka;
  v_duvod text := btrim(coalesce(v ->> 'duvod', ''));
  r public.dochazka;
begin
  select * into u from public.dochazka d where d.id = (v ->> 'id')::uuid;
  if u.id is null then raise exception 'Takový úsek není – id vrátí nástroj dochazka.'; end if;
  if u.vyplaceno then raise exception 'Úsek je vyplacený – měnit ho může jen správce v appce.'; end if;
  if char_length(v_duvod) < 3 then raise exception 'Napiš důvod opravy – uvidí ho správce v záznamu změn.'; end if;
  r := public.dochazka_uprav(u.id, coalesce(public.ai_cas(v ->> 'od', u.den), u.prichod),
    case when v ? 'do' then public.ai_cas(v ->> 'do', u.den) else u.odchod end, public.ai_znacka() || ': ' || v_duvod);
  return jsonb_build_object('id', r.id, 'kdo', public.ai_jmeno(r.osoba_id), 'den', r.den,
    'od', to_char(r.prichod at time zone 'Europe/Prague', 'HH24:MI'), 'do', to_char(r.odchod at time zone 'Europe/Prague', 'HH24:MI'));
end $$;

create or replace function public.ai_n_rutina_odskrtnout(v jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  d date := coalesce(public.ai_den(v ->> 'den'), public.dnes());
  z jsonb;
  p public.rutina_polozka;
  v_misto text;
  v_problem text;
  n int := 0;
begin
  if d > public.dnes() or d < public.dnes() - 7 then raise exception 'Rutinu jde odškrtnout jen za posledních 7 dní.'; end if;
  if jsonb_typeof(v -> 'zapisy') <> 'array' or jsonb_array_length(v -> 'zapisy') = 0 then
    raise exception 'Pošli zapisy: [{"polozka": "qr"}, {"polozka": "olej", "misto": "box1"}, …] – položky vrátí nástroj rutina.';
  end if;
  for z in select * from jsonb_array_elements(v -> 'zapisy') loop
    select * into p from public.rutina_polozka x where x.id = z ->> 'polozka' and x.aktivni;
    if p.id is null then raise exception 'Neznámá položka rutiny „%“.', z ->> 'polozka'; end if;
    if p.pro_kazdy_box and btrim(coalesce(z ->> 'misto', '')) = '' then
      raise exception 'Položka % se zapisuje pro každý box zvlášť – pošli misto box1–box5.', p.id;
    end if;
    v_misto := case when p.pro_kazdy_box then public.ai_misto(z ->> 'misto') else 'mycka' end;
    if p.pro_kazdy_box and v_misto !~ '^box[1-5]$' then raise exception 'Položka % se zapisuje pro každý box zvlášť (misto box1–box5).', p.id; end if;
    v_problem := nullif(btrim(coalesce(z ->> 'problem', '')), '');
    insert into public.rutina_zapis (den, polozka_id, misto_id, vysledek, poznamka, odklik)
    values (d, p.id, v_misto, case when v_problem is null then 'ok' else 'problem' end,
            concat_ws(' ', nullif(btrim(concat_ws(' ', nullif(btrim(coalesce(z ->> 'hodnota', '')), ''), case when nullif(btrim(coalesce(z ->> 'hodnota', '')), '') is not null then p.jednotka end)), ''),
                      v_problem, public.ai_znacka()), now())
    on conflict (den, polozka_id, misto_id) do update set vysledek = excluded.vysledek, poznamka = excluded.poznamka;
    n := n + 1;
  end loop;
  return jsonb_build_object('den', d, 'zapsano', n);
end $$;

create or replace function public.ai_n_posyp_zapsat(v jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_druh text := coalesce(nullif(v ->> 'druh', ''), 'posyp');
  r public.posyp;
begin
  if v_druh not in ('posyp', 'nesypat', 'odhrnuti') then raise exception 'Druh je posyp (posypáno), nesypat (není třeba sypat) nebo odhrnuti (odhrnutý sníh).'; end if;
  insert into public.posyp (druh, duvod) values (v_druh, 'mrzne') returning * into r;
  return jsonb_build_object('druh', r.druh, 'kdy', r.kdy,
    'vyzvy', (select coalesce(jsonb_object_agg(x.slot, x.stav), '{}'::jsonb) from public.posyp_vyzva x where x.den = public.dnes()));
end $$;

create or replace function public.ai_n_robot(v jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_prikaz text := coalesce(nullif(v ->> 'prikaz', ''), 'snimek');
begin
  if v_prikaz not in ('snimek', 'kontrola') then raise exception 'AI pustí robota jen na snimek (přehled panelu) nebo kontrola (chyby panelu).'; end if;
  return jsonb_build_object('beh', public.spustit_robota(v_prikaz),
    'pozn', 'Robot běží pár minut. Výsledek vrátí nástroj panel (snímek je obrázek v appce Servis → Panel).');
end $$;

-- ---------------------------------------------------------------------
-- 6) Vstup pro konektor (jen funkce ai se servisním klíčem)
-- ---------------------------------------------------------------------
create or replace function public.ai(p_klic text, p_nastroj text, p_vstup jsonb default '{}') returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_p public.ai_pristup;
  v_o public.osoba;
  v jsonb;
  v_vstup jsonb := case when jsonb_typeof(p_vstup) = 'object' then p_vstup else '{}'::jsonb end;
  v_nastroj text := lower(btrim(coalesce(p_nastroj, '')));
  v_zaznam jsonb;
begin
  select * into v_p from public.ai_pristup a
   where a.otisk = encode(sha256(convert_to(coalesce(p_klic, ''), 'UTF8')), 'hex') and a.zruseno is null;
  if v_p.id is null then
    return jsonb_build_object('ok', false, 'pristup', false, 'chyba', 'Neplatný nebo zrušený přístup. Nový vytvoří správce v appce: Správa → 🤖 AI.');
  end if;
  select * into v_o from public.osoba o where o.id = v_p.vytvoril and o.aktivni and o.role = 'spravce';
  if v_o.id is null then
    return jsonb_build_object('ok', false, 'pristup', false, 'chyba', 'Kdo přístup vytvořil, už není správce – přístup neplatí.');
  end if;
  if v_nastroj = '_over' then return jsonb_build_object('ok', true, 'pristup', v_p.nazev, 'jmenem', v_o.jmeno); end if;
  if (select count(*) from public.ai_zaznam z where z.pristup_id = v_p.id and z.kdy > now() - interval '1 minute') >= 60 then
    return jsonb_build_object('ok', false, 'chyba', 'Moc dotazů za minutu – chvíli počkej.');
  end if;
  perform public.ai_podpis(v_o.id);
  perform set_config('mycka.ai', v_p.nazev, true);
  update public.ai_pristup a set pouzito = now(), pouziti = a.pouziti + 1 where a.id = v_p.id;
  delete from public.ai_zaznam z where z.kdy < now() - interval '90 days';
  v_zaznam := case when length(v_vstup::text) > 2000 then jsonb_build_object('zkraceno', left(v_vstup::text, 2000)) else v_vstup end;
  begin
    v := case v_nastroj
      when 'prehled' then public.ai_n_prehled(v_vstup)
      when 'dochazka' then public.ai_n_dochazka(v_vstup)
      when 'ukoly' then public.ai_n_ukoly(v_vstup)
      when 'servis' then public.ai_n_servis(v_vstup)
      when 'motohodiny' then public.ai_n_motohodiny(v_vstup)
      when 'rutina' then public.ai_n_rutina(v_vstup)
      when 'zapisnik' then public.ai_n_zapisnik(v_vstup)
      when 'nakupy' then public.ai_n_nakupy(v_vstup)
      when 'sklad' then public.ai_n_sklad(v_vstup)
      when 'kontakty' then public.ai_n_kontakty(v_vstup)
      when 'navody' then public.ai_n_navody(v_vstup)
      when 'trzby' then public.ai_n_trzby(v_vstup)
      when 'panel' then public.ai_n_panel(v_vstup)
      when 'lide' then public.ai_n_lide(v_vstup)
      when 'zalozit_ukol' then public.ai_n_zalozit_ukol(v_vstup)
      when 'zmenit_ukol' then public.ai_n_zmenit_ukol(v_vstup)
      when 'zapsat_servis' then public.ai_n_zapsat_servis(v_vstup)
      when 'zapsat_motohodiny' then public.ai_n_zapsat_motohodiny(v_vstup)
      when 'zapisnik_pridat' then public.ai_n_zapisnik_pridat(v_vstup)
      when 'pridat_nakup' then public.ai_n_pridat_nakup(v_vstup)
      when 'dochazka_pridat' then public.ai_n_dochazka_pridat(v_vstup)
      when 'dochazka_upravit' then public.ai_n_dochazka_upravit(v_vstup)
      when 'rutina_odskrtnout' then public.ai_n_rutina_odskrtnout(v_vstup)
      when 'posyp_zapsat' then public.ai_n_posyp_zapsat(v_vstup)
      when 'robot' then public.ai_n_robot(v_vstup)
      else null end;
    if v is null and v_nastroj not in ('navody', 'rutina') then raise exception 'Neznámý nástroj „%“.', p_nastroj; end if;
    insert into public.ai_zaznam (pristup_id, nastroj, vstup, ok) values (v_p.id, left(v_nastroj, 40), v_zaznam, true);
    return jsonb_build_object('ok', true, 'vysledek', coalesce(v, 'null'::jsonb));
  exception when others then
    insert into public.ai_zaznam (pristup_id, nastroj, vstup, ok, chyba) values (v_p.id, left(v_nastroj, 40), v_zaznam, false, left(sqlerrm, 300));
    return jsonb_build_object('ok', false, 'chyba', sqlerrm);
  end;
end $$;

-- Práva: appka (správce) jen přístupy; konektor jen ai() se servisním klíčem; pomocníky a nástroje nikdo zvenku.
do $$
declare
  f record;
begin
  for f in select p.oid::regprocedure as fn from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and (p.proname like 'ai\_%' or p.proname = 'ai') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.fn);
  end loop;
end $$;
grant execute on function public.ai_pristup_novy(text), public.ai_pristupy(), public.ai_pristup_zrusit(uuid) to authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.ai(text, text, jsonb) to service_role';
  end if;
end $$;
