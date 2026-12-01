-- Flotily (Michal 1. 12.): firemní karty z A5 a kdo zaplatil podle plateb na účtu Fio.
-- Každý den ve 20:00 (pražského času) si databáze řekne serveru webu (api.myckakralupy.cz), ať pošle útratu
-- firemních karet z A5 po měsících; zároveň stáhne nové platby z Fio. Server pozná, že ho volá opravdu tahle
-- databáze, podle jednorázové výzvy: vymyslí ji databáze, server ji ověří funkcí flotily_vyzva a s ní data zapíše
-- (flotily_z_a5). Bez platné výzvy nikdo nic nezapíše, i když má veřejný klíč. Žádný klíč se nikam nekopíruje.
-- Firma = jméno osoby v A5 (u flotil název firmy), auto = příjmení (SPZ). Platby z Fio se k firmě přiřadí samy
-- podle účtu, ze kterého firma už platila, jinak podle názvu plátce; co nejde poznat, přiřadí správce v appce.
-- Variabilní symbol faktury flotile je 1 + rok + měsíc + pořadí (120261005 = faktura za říjen 2026), appka podle něj
-- pozná, za který měsíc firma platí.
-- Kdo zaplatil, počítá appka (logika.js, stavFlotil): platby firmy pokryjí měsíce od nejstaršího. Vidí to správce
-- a nahlížející s oblastí „trzby“; měnit smí jen správce. Skript jde pustit znovu.

create table if not exists public.flotila_karta (
  osobni text primary key,              -- osobní číslo v A5 (osoba = auto; jedna karta může patřit dvěma osobám)
  karta text,                           -- číslo karty v A5 (= QR kód řidiče), bez úvodních nul
  firma text,                           -- jméno v A5 (u flotil název firmy)
  spz text,                             -- příjmení v A5 (u flotil SPZ nebo pořadí auta)
  skupina text,                         -- skupina v A5 (fleetová, např. „Firemní flotily fakturované limit“)
  zdroj text not null default 'a5' check (zdroj in ('a5', 'import')),
  zmeneno timestamptz not null default now()
);

-- Útrata karet po měsících (měsíc = první den měsíce), jak ji poslal server z plateb v A5.
create table if not exists public.flotila_utrata (
  osobni text not null,
  mesic date not null check (extract(day from mesic) = 1),
  castka numeric(12, 2) not null,
  pocet int not null default 0,
  primary key (osobni, mesic)
);

-- Firma (klíč = název bez diakritiky, interpunkce a s. r. o./a. s.): odkud platí a jestli se jí fakturuje.
create table if not exists public.flotila_firma (
  klic text primary key,
  ucty text[] not null default '{}',     -- účty, ze kterých firma platila (učí se samo i z ručního přiřazení)
  fakturovat boolean,                    -- null = podle skupiny v A5 (obsahuje „faktur“), jinak ručně
  poznamka text,
  zmeneno timestamptz not null default now()
);

-- Sloučení firem, které jsou v A5 napsané různě (překlep): klíč → hlavní klíč.
create table if not exists public.flotila_alias (
  klic text primary key,
  hlavni text not null check (hlavni <> klic)
);

-- Přiřazení příchozí platby k firmě. firma null = „tahle platba není od flotily“ (ručně).
create table if not exists public.flotila_platba (
  pohyb bigint primary key references public.ucet_pohyb (id) on delete cascade,
  firma text,
  rucne boolean not null default false,
  zmeneno timestamptz not null default now()
);

-- Ruční stav měsíce firmy: zaplaceno jinak (hotově, zápočtem) nebo se nefakturuje.
create table if not exists public.flotila_mesic (
  firma text not null,
  mesic date not null check (extract(day from mesic) = 1),
  stav text not null check (stav in ('zaplaceno', 'nefakturovat')),
  poznamka text,
  zmeneno timestamptz not null default now(),
  primary key (firma, mesic)
);

-- Nastavení a stav stahování (jediný řádek). Výzva pro server je tu jen jako otisk (sha256).
create table if not exists public.flotila_stav (
  id int primary key default 1 check (id = 1),
  od date not null default (date_trunc('month', now() at time zone 'Europe/Prague') - interval '3 months')::date
    check (extract(day from od) = 1),     -- sledovat měsíce od (starší se berou jako vyrovnané)
  splatnost_dni int not null default 21 check (splatnost_dni between 0 and 120), -- dní po konci měsíce
  tolerance_pct int not null default 15 check (tolerance_pct between 0 and 50),   -- sleva flotilám až 15 %
  a5_stazeno timestamptz,               -- kdy přišla data z A5 naposledy
  a5_od date,                           -- od kdy má server platby z A5 (historie)
  a5_karet int,
  a5_chyba text,
  osoby text,                           -- čtení osob v A5: ok | zakazano | castecne
  pozadano timestamptz,                 -- kdy databáze naposledy požádala server o data
  vyzva_otisk text,
  vyzva_do timestamptz
);
insert into public.flotila_stav (id) values (1) on conflict (id) do nothing;

alter table public.flotila_karta enable row level security;
alter table public.flotila_utrata enable row level security;
alter table public.flotila_firma enable row level security;
alter table public.flotila_alias enable row level security;
alter table public.flotila_platba enable row level security;
alter table public.flotila_mesic enable row level security;
alter table public.flotila_stav enable row level security;
-- Přímo z appky nikdo nic: čte se i zapisuje jen přes funkce níže (ty hlídají správce).
do $$
declare
  t text;
begin
  foreach t in array array['flotila_karta', 'flotila_utrata', 'flotila_firma', 'flotila_alias', 'flotila_platba', 'flotila_mesic', 'flotila_stav'] loop
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Pomocné: klíč firmy a slova z názvu plátce
-- ---------------------------------------------------------------------
-- „Synthos Kralupy, a.s.“ → „synthos kralupy“; „ELEKTROMONT s.r.o.“ → „elektromont“
create or replace function public.flotila_klic(p text) returns text
language sql immutable set search_path = '' as $$
  select nullif(trim(regexp_replace(regexp_replace(
    ' ' || regexp_replace(translate(lower(coalesce(p, '')), 'áäčďéěëíĺľňóôöŕřšťúůüýž', 'aacdeeeillnooorrstuuuyz'), '[^a-z0-9]+', ' ', 'g') || ' ',
    ' (s ?r ?o|spol|a ?s|s ?a|v ?o ?s|k ?s|z ?s|o ?p ?s|se|gmbh|ltd|inc|sp z o ?o)(?= )', ' ', 'g'), '\s+', ' ', 'g')), '')
$$;

create or replace function public.flotila_slova(p text) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(distinct w), '{}') from unnest(string_to_array(public.flotila_klic(p), ' ')) w where length(w) >= 2
$$;

-- Firma karty: klíč jména, vouchery („Voucher 123“) dohromady, překlepy sloučené (flotila_alias).
create or replace function public.flotila_firma_klic(p_firma text) returns text
language sql stable set search_path = '' as $$
  select coalesce(a.hlavni, x.k)
    from (select case when public.flotila_klic(p_firma) ~ '^voucher [0-9]+$' then 'vouchery' else public.flotila_klic(p_firma) end as k) x
    left join public.flotila_alias a on a.klic = x.k
$$;

-- Firmy, kterým se fakturuje: ručně, jinak podle skupiny v A5.
create or replace view public.flotila_fakturovane with (security_invoker = true) as
  select public.flotila_firma_klic(k.firma) as klic
    from public.flotila_karta k
    left join public.flotila_firma f on f.klic = public.flotila_firma_klic(k.firma)
   where public.flotila_firma_klic(k.firma) is not null
   group by public.flotila_firma_klic(k.firma), f.fakturovat
  having coalesce(f.fakturovat, bool_or(k.skupina ilike '%faktur%'));
-- Vouchery jsou předplacené (karta má i kredit v Dobíjecím kreditu) – nefakturovat, dokud to správce nezmění.
insert into public.flotila_firma (klic, fakturovat) values ('vouchery', false) on conflict (klic) do nothing;
revoke all on public.flotila_fakturovane from anon, authenticated;

-- ---------------------------------------------------------------------
-- Párování plateb z Fio k firmám (běží po každém příjmu dat a při otevření přehledu)
-- ---------------------------------------------------------------------
create or replace function public.flotily_paruj() returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_od date := (select s.od from public.flotila_stav s where s.id = 1);
  v_pocet int := 0;
  v_n int;
begin
  -- dvakrát: podruhé už s účty, které se firmy naučily v prvním kole
  for v_kolo in 1..2 loop
  -- Najednou pro všechny nepřiřazené příchozí platby (appka i server volají s limitem 3–8 s):
  -- 1) účet, ze kterého už platila právě jedna firma; 2) název plátce (nebo zpráva) obsahuje všechna slova firmy,
  -- vyhraje nejdelší shoda, remíza = nechat na správci; 3) Fio zkracuje název plátce na 20 znaků (a v A5 bývá překlep):
  -- stačí stejné první slovo, má-li aspoň 5 písmen a nemá-li ho žádná jiná firma („SALESIANER MIETTEX C“).
  with ff as materialized (
    select klic, public.flotila_slova(klic) as sl, split_part(klic, ' ', 1) as prvni from public.flotila_fakturovane
  ), uc as materialized (
    select f.klic, unnest(f.ucty) as ucet from public.flotila_firma f where f.klic in (select klic from ff)
  ), pp as materialized (
    select u.id, u.protiucet, public.flotila_slova(u.nazev_protiuctu) as ps, public.flotila_slova(u.zprava) as zs,
           split_part(public.flotila_klic(u.nazev_protiuctu), ' ', 1) as prvni
      from public.ucet_pohyb u
     where u.castka > 0 and u.datum >= v_od and not exists (select 1 from public.flotila_platba fp where fp.pohyb = u.id)
  ), r1 as (
    select pp.id, min(uc.klic) as klic from pp join uc on uc.ucet = pp.protiucet group by pp.id having count(distinct uc.klic) = 1
  ), s2 as (
    select pp.id, ff.klic, cardinality(ff.sl) as d, max(cardinality(ff.sl)) over (partition by pp.id) as m
      from pp join ff on cardinality(ff.sl) > 0 and (ff.sl <@ pp.ps or ff.sl <@ pp.zs)
     where pp.id not in (select id from r1)
  ), r2 as (
    select id, min(klic) as klic from s2 where d = m group by id having count(*) = 1
  ), r3 as (
    select pp.id, min(ff.klic) as klic from pp join ff on length(ff.prvni) >= 5 and ff.prvni = pp.prvni
     where pp.id not in (select id from r1) and pp.id not in (select id from r2)
     group by pp.id having count(*) = 1
  )
  insert into public.flotila_platba (pohyb, firma)
  select id, klic from r1 union all select id, klic from r2 union all select id, klic from r3
  on conflict (pohyb) do nothing;
  get diagnostics v_n = row_count;
  v_pocet := v_pocet + v_n;
  exit when v_n = 0;
  -- firma si pamatuje účty, ze kterých platila (příště se platba z nich přiřadí sama)
  if v_n > 0 then
    insert into public.flotila_firma (klic, ucty)
    select fp.firma, array_agg(distinct u.protiucet)
      from public.flotila_platba fp join public.ucet_pohyb u on u.id = fp.pohyb
     where fp.firma is not null and u.protiucet is not null
     group by fp.firma
    on conflict (klic) do update set
      ucty = (select array_agg(distinct x order by x) from unnest(public.flotila_firma.ucty || excluded.ucty) x), zmeneno = now()
    where not (excluded.ucty <@ public.flotila_firma.ucty);
  end if;
  end loop;
  return v_pocet;
end $$;

-- ---------------------------------------------------------------------
-- Server webu: výzva a příjem dat z A5 (veřejný klíč, ale jen s platnou výzvou od databáze)
-- ---------------------------------------------------------------------
create or replace function public.flotily_vyzva(p_vyzva text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  s public.flotila_stav;
begin
  select * into s from public.flotila_stav where id = 1;
  if coalesce(length(p_vyzva), 0) < 32 or s.vyzva_otisk is null or s.vyzva_do < now()
     or encode(sha256(convert_to(p_vyzva, 'UTF8')), 'hex') <> s.vyzva_otisk then
    return jsonb_build_object('ok', false);
  end if;
  return jsonb_build_object('ok', true, 'od', to_char(least(s.od, (date_trunc('month', now() at time zone 'Europe/Prague') - interval '1 month')::date), 'YYYY-MM-DD'));
end $$;

create or replace function public.flotily_z_a5(p_vyzva text, p_data jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_od date;
  v_karet int := 0;
  v_mesicu int := 0;
  v_par int;
begin
  if not (public.flotily_vyzva(p_vyzva) ->> 'ok')::boolean then raise exception 'Neplatná nebo prošlá výzva.'; end if;
  if jsonb_typeof(p_data) <> 'object' or length(p_data::text) > 1500000 then raise exception 'Data nemají správný tvar.'; end if;
  -- výzva platí jen jednou
  update public.flotila_stav set vyzva_otisk = null, vyzva_do = null where id = 1;
  v_od := nullif(p_data ->> 'od', '')::date;
  if v_od is null or extract(day from v_od) <> 1 then raise exception 'Chybí měsíc „od“.'; end if;

  -- karty: co A5 o osobě ví (prázdné hodnoty nepřepisují, co už je známé, třeba z importu)
  insert into public.flotila_karta (osobni, karta, firma, spz, skupina, zdroj, zmeneno)
  select upper(left(trim(k ->> 'osobni'), 40)), nullif(regexp_replace(left(trim(k ->> 'karta'), 40), '^0+(?=[0-9])', ''), ''),
         nullif(left(trim(k ->> 'jmeno'), 120), ''), nullif(left(trim(k ->> 'prijmeni'), 120), ''), nullif(left(trim(k ->> 'skupina'), 120), ''), 'a5', now()
    from jsonb_array_elements(coalesce(p_data -> 'karty', '[]')) k
   where nullif(trim(k ->> 'osobni'), '') is not null
  on conflict (osobni) do update set
    karta = coalesce(excluded.karta, public.flotila_karta.karta),
    firma = coalesce(excluded.firma, public.flotila_karta.firma),
    spz = coalesce(excluded.spz, public.flotila_karta.spz),
    skupina = coalesce(excluded.skupina, public.flotila_karta.skupina),
    zdroj = case when excluded.firma is not null then 'a5' else public.flotila_karta.zdroj end,
    zmeneno = now();
  get diagnostics v_karet = row_count;

  -- útrata: měsíce od v_od se nahradí tím, co poslal server (starší zůstanou)
  delete from public.flotila_utrata where mesic >= v_od;
  insert into public.flotila_utrata (osobni, mesic, castka, pocet)
  select upper(left(trim(u ->> 'osobni'), 40)), (u ->> 'mesic' || '-01')::date, round(sum((u ->> 'castka')::numeric), 2), sum(coalesce((u ->> 'pocet')::int, 0))
    from jsonb_array_elements(coalesce(p_data -> 'utrata', '[]')) u
   where (u ->> 'mesic') ~ '^\d{4}-\d{2}$' and (u ->> 'mesic' || '-01')::date >= v_od and nullif(trim(u ->> 'osobni'), '') is not null
   group by 1, 2
  on conflict (osobni, mesic) do update set castka = excluded.castka, pocet = excluded.pocet;
  get diagnostics v_mesicu = row_count;
  -- osoba, o které zatím nic nevíme (A5 nedovolí číst osoby), aspoň s číslem karty
  insert into public.flotila_karta (osobni, karta, zdroj)
  select distinct on (upper(trim(u ->> 'osobni'))) upper(left(trim(u ->> 'osobni'), 40)),
         nullif(regexp_replace(left(trim(u ->> 'karta'), 40), '^0+(?=[0-9])', ''), ''), 'a5'
    from jsonb_array_elements(coalesce(p_data -> 'utrata', '[]')) u
   where nullif(trim(u ->> 'osobni'), '') is not null
  on conflict (osobni) do nothing;

  update public.flotila_stav set
    a5_stazeno = now(),
    a5_od = nullif(p_data ->> 'historie_od', '')::date,
    a5_karet = (select count(distinct osobni) from public.flotila_utrata where mesic >= v_od),
    a5_chyba = nullif(left(p_data ->> 'chyba', 300), ''),
    osoby = nullif(left(p_data ->> 'osoby', 20), '')
  where id = 1;
  v_par := public.flotily_paruj();
  return jsonb_build_object('ok', true, 'karet', v_karet, 'radku', v_mesicu, 'sparovano', v_par);
end $$;

-- ---------------------------------------------------------------------
-- Požádat server o data (každý den ve 20:00 a tlačítkem v appce) a zároveň stáhnout platby z Fio
-- ---------------------------------------------------------------------
create or replace function public.flotily_pozadej() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_vyzva text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_fio bigint;
  v_web bigint;
begin
  update public.flotila_stav set
    vyzva_otisk = encode(sha256(convert_to(v_vyzva, 'UTF8')), 'hex'),
    vyzva_do = now() + interval '15 minutes',
    pozadano = now()
  where id = 1;
  begin
    v_fio := public.fio_stahni_planovane();
  exception when others then
    v_fio := null;
  end;
  v_web := net.http_post(
    url := 'https://api.myckakralupy.cz/api/servis/flotily',
    body := jsonb_build_object('vyzva', v_vyzva),
    headers := jsonb_build_object('Content-Type', 'application/json'),
    timeout_milliseconds := 30000);
  return jsonb_build_object('ok', true, 'fio', v_fio is not null, 'pozadano', now());
end $$;

-- Tlačítko „Stáhnout teď“ (jen správce, nejvýš jednou za minutu)
create or replace function public.flotily_stahni() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.je_spravce() then raise exception 'Stáhnout může jen správce.'; end if;
  if (select s.pozadano > now() - interval '1 minute' from public.flotila_stav s where s.id = 1) then
    raise exception 'Stahuje se, zkuste to za minutu.';
  end if;
  return public.flotily_pozadej();
end $$;

-- Plánovač: běží v 18:00 i 19:00 UTC, pokračuje jen tehdy, když je v Praze 20 hodin (zimní i letní čas).
create or replace function public.flotily_stahni_planovane() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  if extract(hour from now() at time zone 'Europe/Prague') <> 20 then return null; end if;
  return public.flotily_pozadej();
end $$;

-- ---------------------------------------------------------------------
-- Přehled pro appku: všechno najednou, appka z toho spočítá, kdo zaplatil (správce, náhled tržeb)
-- ---------------------------------------------------------------------
create or replace function public.flotily_data() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s public.flotila_stav;
begin
  if not (public.je_spravce() or public.nahled_smi('trzby')) then raise exception 'Flotily vidí jen správce.'; end if;
  if public.je_spravce() then perform public.flotily_paruj(); end if;
  select * into s from public.flotila_stav where id = 1;
  return jsonb_build_object(
    'stav', jsonb_build_object('od', s.od, 'splatnost_dni', s.splatnost_dni, 'tolerance_pct', s.tolerance_pct,
      'a5_stazeno', s.a5_stazeno, 'a5_od', s.a5_od, 'a5_karet', s.a5_karet, 'a5_chyba', s.a5_chyba, 'osoby', s.osoby,
      'pozadano', s.pozadano,
      'fio_stazeno', (select f.posledni_uspech from public.ucet_fio f where f.id = 1),
      'fio_do', (select f.stazeno_do from public.ucet_fio f where f.id = 1),
      'fio_chyba', (select f.chyba from public.ucet_fio f where f.id = 1),
      'fio_pripojeno', (select f.pripojeno is not null from public.ucet_fio f where f.id = 1)),
    'karty', coalesce((select jsonb_agg(jsonb_build_object('osobni', k.osobni, 'karta', k.karta, 'firma', k.firma, 'spz', k.spz,
        'skupina', k.skupina, 'klic', public.flotila_firma_klic(k.firma)) order by k.firma, k.spz)
      from public.flotila_karta k
     where exists (select 1 from public.flotila_utrata u where u.osobni = k.osobni and u.mesic >= s.od)), '[]'),
    'utrata', coalesce((select jsonb_agg(jsonb_build_object('osobni', u.osobni, 'mesic', u.mesic, 'castka', u.castka, 'pocet', u.pocet))
      from public.flotila_utrata u where u.mesic >= s.od), '[]'),
    'firmy', coalesce((select jsonb_agg(jsonb_build_object('klic', f.klic, 'ucty', f.ucty, 'fakturovat', f.fakturovat, 'poznamka', f.poznamka))
      from public.flotila_firma f), '[]'),
    'fakturovane', coalesce((select jsonb_agg(ff.klic) from public.flotila_fakturovane ff), '[]'),
    'alias', coalesce((select jsonb_object_agg(a.klic, a.hlavni) from public.flotila_alias a), '{}'),
    'platby', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'datum', u.datum, 'castka', u.castka, 'protiucet', u.protiucet,
        'nazev', u.nazev_protiuctu, 'vs', u.vs, 'zprava', u.zprava, 'firma', fp.firma, 'rucne', fp.rucne,
        'prirazeno', fp.pohyb is not null) order by u.datum desc, u.id desc)
      from public.ucet_pohyb u left join public.flotila_platba fp on fp.pohyb = u.id
     where u.castka > 0 and u.datum >= s.od), '[]'),
    'mesice', coalesce((select jsonb_agg(jsonb_build_object('firma', m.firma, 'mesic', m.mesic, 'stav', m.stav, 'poznamka', m.poznamka))
      from public.flotila_mesic m), '[]'));
end $$;

-- ---------------------------------------------------------------------
-- Ruční opravy (jen správce)
-- ---------------------------------------------------------------------
-- Platbu přiřadit firmě (p_firma = klíč), nebo označit „není od flotily“ (p_firma null), nebo vrátit automatice (p_auto).
create or replace function public.flotily_prirad_platbu(p_pohyb bigint, p_firma text, p_auto boolean default false) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_ucet text := (select u.protiucet from public.ucet_pohyb u where u.id = p_pohyb);
begin
  if not public.je_spravce() then raise exception 'Měnit může jen správce.'; end if;
  if not exists (select 1 from public.ucet_pohyb u where u.id = p_pohyb and u.castka > 0) then raise exception 'Platba nenalezena.'; end if;
  if p_auto then
    delete from public.flotila_platba where pohyb = p_pohyb;
    return;
  end if;
  if p_firma is not null and not exists (select 1 from public.flotila_karta k where public.flotila_firma_klic(k.firma) = p_firma) then
    raise exception 'Firma nenalezena.';
  end if;
  insert into public.flotila_platba (pohyb, firma, rucne, zmeneno) values (p_pohyb, p_firma, true, now())
  on conflict (pohyb) do update set firma = excluded.firma, rucne = true, zmeneno = now();
  -- příště se platba z tohohle účtu přiřadí sama
  if p_firma is not null and v_ucet is not null then
    insert into public.flotila_firma (klic, ucty) values (p_firma, array[v_ucet])
    on conflict (klic) do update set ucty = case when v_ucet = any (public.flotila_firma.ucty) then public.flotila_firma.ucty
      else public.flotila_firma.ucty || v_ucet end, zmeneno = now();
  end if;
end $$;

-- Ruční stav měsíce: 'zaplaceno', 'nefakturovat' nebo null (zrušit)
create or replace function public.flotily_mesic(p_firma text, p_mesic date, p_stav text, p_poznamka text default null) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.je_spravce() then raise exception 'Měnit může jen správce.'; end if;
  if p_stav is null then
    delete from public.flotila_mesic where firma = p_firma and mesic = date_trunc('month', p_mesic)::date;
    return;
  end if;
  insert into public.flotila_mesic (firma, mesic, stav, poznamka) values (p_firma, date_trunc('month', p_mesic)::date, p_stav, nullif(trim(p_poznamka), ''))
  on conflict (firma, mesic) do update set stav = excluded.stav, poznamka = excluded.poznamka, zmeneno = now();
end $$;

-- Fakturovat firmě: true / false / null (= podle skupiny v A5)
create or replace function public.flotily_fakturovat(p_firma text, p_ano boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.je_spravce() then raise exception 'Měnit může jen správce.'; end if;
  if p_firma is null or not exists (select 1 from public.flotila_karta k where public.flotila_firma_klic(k.firma) = p_firma) then
    raise exception 'Firma nenalezena.';
  end if;
  insert into public.flotila_firma (klic, fakturovat) values (p_firma, p_ano)
  on conflict (klic) do update set fakturovat = excluded.fakturovat, zmeneno = now();
end $$;

create or replace function public.flotily_nastav(p_od date, p_splatnost_dni int, p_tolerance_pct int) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.je_spravce() then raise exception 'Měnit může jen správce.'; end if;
  update public.flotila_stav set
    od = coalesce(date_trunc('month', p_od)::date, od),
    splatnost_dni = coalesce(p_splatnost_dni, splatnost_dni),
    tolerance_pct = coalesce(p_tolerance_pct, tolerance_pct)
  where id = 1;
end $$;

-- Import karet z exportu A5Web (Osoby → Export → Karty), jen správce. p_karty = [{osobni, karta, jmeno, prijmeni, skupina}]
create or replace function public.flotily_import(p_karty jsonb) returns int
language plpgsql volatile security definer set search_path = '' as $$
declare
  v int;
begin
  if not public.je_spravce() and current_user not in ('postgres', 'service_role') then raise exception 'Importovat může jen správce.'; end if;
  insert into public.flotila_karta (osobni, karta, firma, spz, skupina, zdroj, zmeneno)
  select upper(left(trim(k ->> 'osobni'), 40)), nullif(regexp_replace(left(trim(k ->> 'karta'), 40), '^0+(?=[0-9])', ''), ''),
         nullif(left(trim(k ->> 'jmeno'), 120), ''), nullif(left(trim(k ->> 'prijmeni'), 120), ''), nullif(left(trim(k ->> 'skupina'), 120), ''), 'import', now()
    from jsonb_array_elements(p_karty) k
   where nullif(trim(k ->> 'osobni'), '') is not null
  on conflict (osobni) do update set
    karta = coalesce(excluded.karta, public.flotila_karta.karta),
    firma = coalesce(excluded.firma, public.flotila_karta.firma),
    spz = coalesce(excluded.spz, public.flotila_karta.spz),
    skupina = coalesce(excluded.skupina, public.flotila_karta.skupina),
    zmeneno = now();
  get diagnostics v = row_count;
  return v;
end $$;

-- Sloučit firmu s jinou (překlep v A5): p_hlavni null = zrušit sloučení
create or replace function public.flotily_sloucit(p_klic text, p_hlavni text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.je_spravce() then raise exception 'Měnit může jen správce.'; end if;
  if p_hlavni is null then
    delete from public.flotila_alias where klic = p_klic;
    return;
  end if;
  if p_klic = p_hlavni then raise exception 'Firmu nejde sloučit samu se sebou.'; end if;
  if exists (select 1 from public.flotila_alias a where a.klic = p_hlavni) then raise exception 'Hlavní firma je sama sloučená s jinou.'; end if;
  insert into public.flotila_alias (klic, hlavni) values (p_klic, p_hlavni) on conflict (klic) do update set hlavni = excluded.hlavni;
  update public.flotila_alias set hlavni = p_hlavni where hlavni = p_klic;
  update public.flotila_platba set firma = p_hlavni where firma = p_klic;
end $$;

-- Kdo smí co volat: server webu jen výzvu a příjem dat; appka přehled a opravy (funkce samy hlídají správce)
revoke all on function public.flotila_klic(text), public.flotila_slova(text), public.flotila_firma_klic(text), public.flotily_paruj(), public.flotily_vyzva(text),
  public.flotily_z_a5(text, jsonb), public.flotily_pozadej(), public.flotily_stahni(), public.flotily_stahni_planovane(),
  public.flotily_data(), public.flotily_prirad_platbu(bigint, text, boolean), public.flotily_mesic(text, date, text, text),
  public.flotily_fakturovat(text, boolean), public.flotily_nastav(date, int, int), public.flotily_import(jsonb),
  public.flotily_sloucit(text, text) from public, anon, authenticated;
grant execute on function public.flotily_vyzva(text), public.flotily_z_a5(text, jsonb) to anon, authenticated;
grant execute on function public.flotily_stahni(), public.flotily_data(), public.flotily_prirad_platbu(bigint, text, boolean),
  public.flotily_mesic(text, date, text, text), public.flotily_fakturovat(text, boolean), public.flotily_nastav(date, int, int),
  public.flotily_import(jsonb), public.flotily_sloucit(text, text) to authenticated;

-- Každý den ve 20:00 v Praze (pg_cron jede v UTC: 18:00 v létě, 19:00 v zimě; funkce si hodinu ověří sama)
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    execute 'create extension if not exists pg_cron with schema pg_catalog';
    perform cron.schedule('flotily-20', '0 18,19 * * *', 'select public.flotily_stahni_planovane()');
  end if;
end $$;
