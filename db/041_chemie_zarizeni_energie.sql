-- 041: Sklad chemie, katalog zařízení, odečty vodoměru a vyúčtování energií (Michal 12. 12. 2026: „Udělej skladové
-- hospodářství chemie co nejjednodušší funkční, udělej katalog zařízení a odečty. V odečtech vynech elektriku zatím
-- a udělej skript na čtení emailu a přijatého vyúčtování energií a zapisuj. Proveď i zpětně.“)
-- Doplní změny do běžící databáze a jde pustit znovu. Jen přidává: nic stávajícího nemaže ani nemění
-- (stará funkce sklad_pohyb zůstává pro starší verze appky, klíč skriptu má vlastní tabulku).

-- ---------------------------------------------------------------------
-- Sklad chemie
-- ---------------------------------------------------------------------
-- Chemie je ve skladu jako díl s okruhem „chemie“: stejné pohyby, minimum, nákup („Doručeno“ → přičíst na sklad).
-- Pohyb nově nese druh – prijem (přišlo), vydej (vzal jsem), inventura (spočítáno: zapíše se rozdíl proti stavu
-- v appce) – a u příjmu cenu za kus. Spotřeba za den a na kolik dní zásoba vydrží se počítá z výdejů a inventur.
alter table public.sklad_pohyb add column if not exists druh text
  check (druh is null or druh in ('prijem', 'vydej', 'inventura'));
alter table public.sklad_pohyb add column if not exists cena_kc numeric check (cena_kc is null or cena_kc >= 0);

-- „Vzal jsem“ / „Přišlo“ / „Spočítáno“ jako podepsaný pohyb; do mínusu to nepustí. Stejné pohyb_id se zapíše jen jednou
-- (i když ho předtím zapsala stará funkce sklad_pohyb). Bez druhu jako dřív: kladná změna = příjem, záporná = výdej.
-- Inventura (spocitano = kolik na skladě opravdu je) zapíše rozdíl – i nulový, ať je vidět, kdy se naposledy počítalo.
-- Příjem s cenou za kus ji uloží i k dílu (poslední nákupní cena).
create or replace function public.sklad_zapis(dil uuid, zmena numeric default null, poznamka text default null,
  pohyb_id uuid default null, druh text default null, spocitano numeric default null, cena numeric default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  d public.dil;
  v_druh text;
  v_zmena numeric;
  novy numeric;
begin
  if not public.je_clen() then raise exception 'Na tohle nemáš oprávnění.'; end if;
  if pohyb_id is not null and exists (select 1 from public.sklad_pohyb p where p.id = pohyb_id) then
    select * into d from public.dil x where x.id = dil;
    return to_jsonb(d);
  end if;
  select * into d from public.dil x where x.id = dil for update;
  if d.id is null then raise exception 'Díl nenalezen.'; end if;
  v_druh := coalesce(druh, case when spocitano is not null then 'inventura' when zmena > 0 then 'prijem' else 'vydej' end);
  if v_druh not in ('prijem', 'vydej', 'inventura') then raise exception 'Neznámý druh pohybu.'; end if;
  if v_druh = 'inventura' then
    if spocitano is null or spocitano < 0 then raise exception 'Zadej, kolik je na skladě.'; end if;
    novy := round(spocitano, 3);
    v_zmena := round(novy - d.skladem, 3);
  else
    if zmena is null or zmena = 0 then raise exception 'Zadej, kolik kusů.'; end if;
    v_zmena := case v_druh when 'prijem' then abs(zmena) else -abs(zmena) end;
    novy := round(d.skladem + v_zmena, 3);
    if novy < 0 then raise exception 'Na skladě tolik není – je tam % %.', d.skladem, d.jednotka; end if;
  end if;
  if cena is not null and cena < 0 then raise exception 'Cena nemůže být záporná.'; end if;
  update public.dil x set skladem = novy,
    cena_kc = case when v_druh = 'prijem' and cena is not null then cena else x.cena_kc end
    where x.id = d.id returning * into d;
  insert into public.sklad_pohyb (id, dil_id, zmena, stav_po, poznamka, zapsal, druh, cena_kc)
  values (coalesce(pohyb_id, gen_random_uuid()), d.id, v_zmena, novy, nullif(trim(coalesce(poznamka, '')), ''), auth.uid(),
          v_druh, case when v_druh = 'prijem' then cena end);
  return to_jsonb(d);
end $$;
revoke all on function public.sklad_zapis(uuid, numeric, text, uuid, text, numeric, numeric) from public, anon;
grant execute on function public.sklad_zapis(uuid, numeric, text, uuid, text, numeric, numeric) to authenticated;

-- Pravidla přístupu jen když ještě nejsou (migrace jde pustit znovu a nic stávajícího nemaže).
create or replace function public.pravidlo_kdyz_neni(p_schema text, p_tabulka text, p_nazev text, p_definice text) returns void
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from pg_policies p where p.schemaname = p_schema and p.tablename = p_tabulka and p.policyname = p_nazev) then
    execute format('create policy %I on %I.%I %s', p_nazev, p_schema, p_tabulka, p_definice);
  end if;
end $$;
revoke all on function public.pravidlo_kdyz_neni(text, text, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Katalog zařízení (údaje z výrobních štítků; dřív Notion ZAŘÍZENÍ)
-- ---------------------------------------------------------------------
create table if not exists public.zarizeni (
  id uuid primary key default gen_random_uuid(),
  nazev text not null check (length(trim(nazev)) between 1 and 200),
  okruh text not null default 'ostatni'
    check (okruh in ('vt_voda', 'uprava_vody', 'vytapeni', 'vysavace', 'chemie', 'platby', 'elektro', 'ostatni')),
  vyrobce text,
  model text,
  vyrobni_cislo text,
  parametry text,
  rok text,                                   -- text: některé štítky mají kód týdne (23W18)
  mista text[] not null default '{}',         -- box1 … box5, vys1 … vys4, technicka
  overit boolean not null default false,      -- něco ze štítku nepřečteno nebo podezřelé
  poznamka text,
  fotky text[] not null default '{}',
  poradi int not null default 999,
  aktivni boolean not null default true,
  notion_id text unique,
  zmenil uuid references public.osoba (id) on delete set null,
  zmeneno timestamptz not null default now()
);
alter table public.zarizeni enable row level security;
select public.pravidlo_kdyz_neni('public', 'zarizeni', 'zarizeni_cte',
  'for select to authenticated using (public.je_clen() or public.nahled_smi(''servis''))');
select public.pravidlo_kdyz_neni('public', 'zarizeni', 'zarizeni_meni',
  'for all to authenticated using (public.je_spravce()) with check (public.je_spravce())');
grant select, insert, update, delete on public.zarizeni to authenticated;
create or replace trigger zarizeni_podpis before insert or update on public.zarizeni for each row execute function public.podpis_zmeny();

-- ---------------------------------------------------------------------
-- Odečty měřidel – zatím jen vodoměr (elektroměr později, Michal 12. 12.)
-- ---------------------------------------------------------------------
create table if not exists public.meridlo_odecet (
  id uuid primary key default gen_random_uuid(),
  meridlo text not null default 'voda' check (meridlo in ('voda', 'elektrina')),
  datum date not null,
  stav numeric not null check (stav >= 0),
  poznamka text check (poznamka is null or length(poznamka) <= 300),
  fotky text[] not null default '{}',
  zapsal uuid references public.osoba (id) on delete set null,
  zapsano timestamptz not null default now(),
  notion_id text unique,
  unique (meridlo, datum)
);
create index if not exists meridlo_odecet_datum on public.meridlo_odecet (meridlo, datum desc);

-- Podpis: kdo a kdy zapsal (i při opravě stavu ten den).
create or replace function public.meridlo_odecet_podpis() returns trigger
language plpgsql set search_path = '' as $$
begin
  if public.z_appky() then
    new.zapsal := auth.uid();
    new.zapsano := now();
  end if;
  return new;
end $$;
create or replace trigger meridlo_odecet_podpis before insert or update on public.meridlo_odecet
  for each row execute function public.meridlo_odecet_podpis();

alter table public.meridlo_odecet enable row level security;
select public.pravidlo_kdyz_neni('public', 'meridlo_odecet', 'meridlo_odecet_cte',
  'for select to authenticated using (public.je_clen() or public.nahled_smi(''servis''))');
select public.pravidlo_kdyz_neni('public', 'meridlo_odecet', 'meridlo_odecet_vklada',
  'for insert to authenticated with check (public.je_clen())');
select public.pravidlo_kdyz_neni('public', 'meridlo_odecet', 'meridlo_odecet_meni',
  'for update to authenticated using (public.je_clen()) with check (public.je_clen())');
select public.pravidlo_kdyz_neni('public', 'meridlo_odecet', 'meridlo_odecet_maze',
  'for delete to authenticated using (public.je_spravce())');
grant select, insert, update, delete on public.meridlo_odecet to authenticated;

-- ---------------------------------------------------------------------
-- Vyúčtování energií od pronajímatele (elektřina, voda, teplo) – jen správce
-- ---------------------------------------------------------------------
-- Zapisuje ho funkce vyuctovani: PDF z e-mailu (skript google/vyuctovani.gs.txt v účtu myčky) nebo nahrané v appce.
-- Částky jsou bez DPH (jako dřív v Notionu), celkem a k úhradě s DPH; polozky = všechny řádky faktury.
create table if not exists public.vyuctovani (
  id uuid primary key default gen_random_uuid(),
  cislo text not null unique check (length(trim(cislo)) between 1 and 40),
  dodavatel text,
  obdobi date not null check (extract(day from obdobi) = 1),   -- první den vyúčtovaného měsíce
  obdobi_do date,
  vystaveno date,
  splatnost date,
  elektrina_kwh numeric,
  elektrina_kc numeric,
  elektrina_sprava_kc numeric,    -- pronájem, správa a technická obsluha el. zařízení (dřív „distribuce“)
  voda_m3 numeric,
  voda_kc numeric,
  voda_sprava_kc numeric,         -- pronájem rozvodů vody a služby za odběrné místo
  teplo_gj numeric,
  teplo_kc numeric,
  ostatni_kc numeric,
  zaklad_kc numeric,
  dph_kc numeric,
  celkem_kc numeric,
  k_uhrade_kc numeric,
  polozky jsonb not null default '[]',
  pdf text,                       -- cesta v úložišti „doklady“
  email_id text,
  zdroj text not null default 'rucne' check (zdroj in ('email', 'notion', 'rucne')),
  poznamka text check (poznamka is null or length(poznamka) <= 1000),
  prijato timestamptz not null default now(),
  zmenil uuid references public.osoba (id) on delete set null,
  zmeneno timestamptz not null default now()
);
create index if not exists vyuctovani_obdobi on public.vyuctovani (obdobi desc);
alter table public.vyuctovani enable row level security;
select public.pravidlo_kdyz_neni('public', 'vyuctovani', 'vyuctovani_spravce',
  'for all to authenticated using (public.je_spravce()) with check (public.je_spravce())');
grant select, insert, update, delete on public.vyuctovani to authenticated;
create or replace trigger vyuctovani_podpis before insert or update on public.vyuctovani for each row execute function public.podpis_zmeny();

-- PDF faktur: vlastní soukromé úložiště, jen pro správce (fotky do něj nejdou a faktury nejdou do fotek).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('doklady', 'doklady', false, 10485760, array['application/pdf'])
on conflict (id) do nothing;
select public.pravidlo_kdyz_neni('storage', 'objects', 'doklady_cte',
  'for select to authenticated using (bucket_id = ''doklady'' and public.je_spravce())');
select public.pravidlo_kdyz_neni('storage', 'objects', 'doklady_vklada',
  'for insert to authenticated with check (bucket_id = ''doklady'' and public.je_spravce())');
select public.pravidlo_kdyz_neni('storage', 'objects', 'doklady_maze',
  'for delete to authenticated using (bucket_id = ''doklady'' and public.je_spravce())');

-- Klíč skriptu, který čte e-maily (stejně jako klíč bota tržeb: v databázi jen otisk, ukáže se jen jednou).
-- Pravidla žádná, takže přes appku ani API ho nikdo nepřečte; čte ho jen funkce vyuctovani.
create table if not exists public.vyuctovani_klic (
  id text primary key default 'email' check (id = 'email'),
  hash text not null,
  vytvoreno timestamptz not null default now(),
  naposledy timestamptz
);
alter table public.vyuctovani_klic enable row level security;
revoke all on public.vyuctovani_klic from anon, authenticated;

create or replace function public.vyuctovani_novy_klic() returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  k text;
begin
  if not public.je_spravce() then raise exception 'Klíč pro vyúčtování vytváří jen správce.'; end if;
  k := 'mkv_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into public.vyuctovani_klic (id, hash, vytvoreno, naposledy)
  values ('email', encode(sha256(convert_to(k, 'UTF8')), 'hex'), now(), null)
  on conflict (id) do update set hash = excluded.hash, vytvoreno = excluded.vytvoreno, naposledy = null;
  return k;
end $$;

-- Stav pro správce: je klíč, kdy se skript naposledy ozval, poslední zapsané vyúčtování.
create or replace function public.vyuctovani_stav() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.je_spravce() then raise exception 'Vyúčtování vidí jen správce.'; end if;
  return jsonb_build_object(
    'klic', exists (select 1 from public.vyuctovani_klic k),
    'vytvoreno', (select k.vytvoreno from public.vyuctovani_klic k),
    'naposledy', (select k.naposledy from public.vyuctovani_klic k),
    'pocet', (select count(*) from public.vyuctovani),
    'posledni_obdobi', (select max(v.obdobi) from public.vyuctovani v),
    'posledni_prijato', (select max(v.prijato) from public.vyuctovani v where v.zdroj = 'email'));
end $$;
revoke all on function public.vyuctovani_novy_klic(), public.vyuctovani_stav() from public, anon;
grant execute on function public.vyuctovani_novy_klic(), public.vyuctovani_stav() to authenticated;

-- Pojistka nahlížení a brigády i na nových tabulkách (jako db/006).
do $$
declare
  t text;
begin
  foreach t in array array['zarizeni', 'meridlo_odecet', 'vyuctovani'] loop
    execute format('create or replace trigger jen_cteni before insert or update or delete on public.%I for each row execute function public.jen_cteni_hlidej()', t);
  end loop;
end $$;
