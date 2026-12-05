-- =====================================================================
-- Myčka Kralupy – servisní aplikace: databáze (Supabase / Postgres)
-- 001: tabulky, pravidla přístupu (Row Level Security), podpisy a výpočty.
--
-- Zásady:
--  * Každý se přihlašuje vlastním e-mailem a heslem. Podpis (kdo, kdy) doplňuje databáze sama
--    podle přihlášení, z telefonu ho nejde podvrhnout.
--  * Zaměstnanec vidí jen to, co mu patří. Tržby, náklady, banka, počítadla panelu, sazby, docházka
--    ostatních, kontakty na lidi a nastavení „spravce_…“ vidí jen správce. Hlídá to databáze, ne appka.
--  * Nahlížející (role nahled) jen čte oblasti, které mu správce při schválení vybral, a jen do konce
--    platnosti; nezapíše nic. Člen týmu (je_clen) je jen zaměstnanec nebo správce.
--  * Brigádník (role brigada, bez hesla – schválený telefon) vidí úvod, svou docházku, Denní rutinu (i odškrtává),
--    zelené činnosti v servisu jen ke čtení a smí nahlásit závadu. Nic dalšího nezapíše. Přístup má na čas.
--  * Pravidla jsou stejná jako v ukázkovém režimu appky (js/data.js), ať se appka chová v obou stejně.
--  * Skript jde pustit znovu (create … if not exists / or replace / drop policy if exists).
-- =====================================================================

set check_function_bodies = off;

-- ---------------------------------------------------------------------
-- Pomocné funkce
-- ---------------------------------------------------------------------

-- Dnešní datum v Praze (myčka jede podle českého času, ne UTC).
create or replace function public.dnes() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'Europe/Prague')::date
$$;

-- Volá to přihlášený člověk z appky? (Import a údržba běží bez přihlášení a podpisy nepřepisuje.)
create or replace function public.z_appky() returns boolean
language sql stable set search_path = '' as $$
  select auth.uid() is not null
$$;

-- Přímý zápis z appky do tabulky (ne přes funkci databáze, ne import). Jen tehdy se hlídají
-- sloupce, které appka měnit nesmí; funkce databáze (docházka, sklad…) běží pod vlastníkem.
create or replace function public.primy_zapis() returns boolean
language sql stable set search_path = '' as $$
  select current_user = 'authenticated'
$$;

-- Člen týmu (zaměstnanec nebo správce) s platným přístupem: zapisuje a vidí, co mu patří.
-- Nahlížející (role „nahled“) členem není, takže nezapíše nic – ani přes funkce databáze (docházka, sklad…).
create or replace function public.je_clen() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.osoba o where o.id = auth.uid() and o.aktivni
    and o.role in ('spravce', 'zamestnanec') and (o.role = 'spravce' or o.platnost_do is null or o.platnost_do > now()))
$$;

create or replace function public.je_spravce() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.osoba o where o.id = auth.uid() and o.aktivni and o.role = 'spravce')
$$;

-- Nahlížející s platným přístupem do dané oblasti appky (servis, provoz, rutina, kalendar, sklad, navody, trzby).
create or replace function public.nahled_smi(p_oblast text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.osoba o where o.id = auth.uid() and o.aktivni and o.role = 'nahled'
    and (o.platnost_do is null or o.platnost_do > now()) and p_oblast = any (o.oblasti))
$$;

-- Brigádník s platným přístupem (Michal 30. 11.): úvod, vlastní docházka, Denní rutina, zelené činnosti v servisu
-- jen ke čtení a nahlášení závady.
create or replace function public.je_brigada() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.osoba o where o.id = auth.uid() and o.aktivni and o.role = 'brigada'
    and (o.platnost_do is null or o.platnost_do > now()))
$$;

-- Kdo chodí do práce (docházka, Denní rutina): člen týmu nebo brigádník.
create or replace function public.je_pracuje() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.je_clen() or public.je_brigada()
$$;

-- Smí číst základ appky (místa, plány, rutinu, nastavení, jména): člen týmu, brigádník nebo platný nahlížející.
create or replace function public.je_ctenar() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.je_clen() or public.je_brigada() or exists (select 1 from public.osoba o where o.id = auth.uid() and o.aktivni
    and o.role = 'nahled' and (o.platnost_do is null or o.platnost_do > now()) and cardinality(o.oblasti) > 0)
$$;

-- Podpis při vložení: argumenty „sloupec:uid“ nebo „sloupec:now“. Jen u zápisů z appky.
create or replace function public.podpis_vlozeni() returns trigger
language plpgsql set search_path = '' as $$
declare
  a text;
  zmeny jsonb := '{}';
begin
  if not public.z_appky() then return new; end if;
  foreach a in array tg_argv loop
    zmeny := zmeny || jsonb_build_object(split_part(a, ':', 1),
      case split_part(a, ':', 2) when 'uid' then to_jsonb(auth.uid()) else to_jsonb(now()) end);
  end loop;
  return jsonb_populate_record(new, zmeny);
end $$;

-- ---------------------------------------------------------------------
-- Lidé
-- ---------------------------------------------------------------------
create table if not exists public.osoba (
  id uuid primary key references auth.users (id) on delete cascade,
  jmeno text not null check (length(trim(jmeno)) between 1 and 60),
  email text,
  -- nahled = jen čte vybrané oblasti (oblasti) a jen do platnost_do; nic nezapíše
  role text not null default 'zamestnanec' check (role in ('spravce', 'zamestnanec', 'nahled', 'brigada')),
  aktivni boolean not null default true,
  heslo_zmeneno boolean not null default false,
  -- nejvyšší náročnost servisních úkonů, kterou smí dělat (správce smí všechno)
  opravneni text not null default 'zelena' check (opravneni in ('zelena', 'oranzova', 'cervena')),
  vytvoreno timestamptz not null default now()
);
alter table public.osoba add column if not exists opravneni text not null default 'zelena'
  check (opravneni in ('zelena', 'oranzova', 'cervena'));
-- Dočasné a nahlížecí přístupy (30. 11. 2026): co nahlížející vidí a do kdy přístup platí (prázdné = bez omezení).
alter table public.osoba drop constraint if exists osoba_role_check;
alter table public.osoba add constraint osoba_role_check check (role in ('spravce', 'zamestnanec', 'nahled', 'brigada'));
alter table public.osoba add column if not exists oblasti text[] not null default '{}';
alter table public.osoba add column if not exists platnost_do timestamptz;
alter table public.osoba drop constraint if exists osoba_oblasti_check;
alter table public.osoba add constraint osoba_oblasti_check
  check (oblasti <@ array['servis', 'provoz', 'rutina', 'kalendar', 'sklad', 'navody', 'trzby']::text[]);

-- Správce si sám nevezme práva ani se nevypne (zamkl by se z appky).
-- Oblasti má jen nahlížející, platnost nikdy správce (nezamkl by se časem).
create or replace function public.osoba_kontrola() returns trigger
language plpgsql set search_path = '' as $$
begin
  if public.primy_zapis() then
    if old.id = auth.uid() and (new.role <> old.role or not new.aktivni) then
      raise exception 'Sám sobě práva správce vzít ani se vypnout nejde.';
    end if;
    new.id := old.id;
    new.email := old.email;          -- e-mail mění jen správa přihlášení (funkce sprava-lidi)
    new.heslo_zmeneno := old.heslo_zmeneno;
    new.vytvoreno := old.vytvoreno;
  end if;
  if new.role <> 'nahled' then new.oblasti := '{}'; end if;
  if new.role = 'spravce' then new.platnost_do := null; end if;
  return new;
end $$;
drop trigger if exists osoba_kontrola on public.osoba;
create trigger osoba_kontrola before update on public.osoba for each row execute function public.osoba_kontrola();

create table if not exists public.osoba_sazba (
  osoba_id uuid primary key references public.osoba (id) on delete cascade,
  sazba_kc_h numeric(10, 2) check (sazba_kc_h is null or sazba_kc_h >= 0),
  vyplata text not null default 'tyden' check (vyplata in ('tyden', 'mesic'))
);

-- Jména pro podpisy (bez e-mailů) – pro všechny ze směny i pro nahlížející.
drop function if exists public.lide();
create or replace function public.lide()
returns table (id uuid, jmeno text, role text, aktivni boolean, opravneni text)
language sql stable security definer set search_path = '' as $$
  select o.id, o.jmeno, o.role, o.aktivni, o.opravneni from public.osoba o
  where public.je_ctenar()
  order by o.jmeno
$$;

-- Žádosti o přístup (univerzální tlačítko „Požádat o přístup“): člověk si zvolí vlastní heslo, účet vznikne
-- ve funkci sprava-lidi a do appky se dostane, až ho správce schválí (role, oblasti, platnost).
create table if not exists public.zadost (
  id uuid primary key references auth.users (id) on delete cascade,
  jmeno text not null check (length(trim(jmeno)) between 1 and 60),
  email text,
  poznamka text check (poznamka is null or length(poznamka) <= 300),
  vytvoreno timestamptz not null default now()
);
-- Brigáda (bez hesla): žádost z telefonu, účet je jen ten telefon. Kód žadatel ukáže správci, ať ví, že je to on.
alter table public.zadost alter column email drop not null;
alter table public.zadost add column if not exists typ text not null default 'ucet' check (typ in ('ucet', 'brigada'));
alter table public.zadost add column if not exists kod text;
-- Do kdy chce být brigádník na brigádě (z žádosti; předvyplní schválení).
alter table public.zadost add column if not exists do_kdy date;

-- Po první změně dočasného hesla.
create or replace function public.heslo_nastaveno() returns void
language sql volatile security definer set search_path = '' as $$
  update public.osoba set heslo_zmeneno = true where id = auth.uid()
$$;

-- ---------------------------------------------------------------------
-- Číselníky: místa, plány servisu, Denní rutina, nastavení
-- ---------------------------------------------------------------------
create table if not exists public.misto (
  id text primary key,
  nazev text not null,
  druh text not null check (druh in ('box', 'vysavac', 'mycka')),
  poradi int not null default 0
);

create table if not exists public.plan (
  id text primary key,
  nazev text not null,
  typ text not null check (typ in ('mth', 'dny', 'potreba')),
  interval_hodnota numeric check (interval_hodnota is null or interval_hodnota > 0),
  soucet_boxu boolean not null default false,
  mista text[] not null default '{}',
  poradi int not null default 0,
  aktivni boolean not null default true,
  postup text,
  -- zelená = zvládne každý, oranžová = po zaškolení, červená = jen správce (nebo technik); kdo co smí, je u osoby
  narocnost text not null default 'zelena' check (narocnost in ('zelena', 'oranzova', 'cervena')),
  navod_id text,                    -- návod „Jak na to“ (tabulka navod); bez vazby, ať jde návod smazat i přidat později
  check (typ = 'potreba' or interval_hodnota is not null)
);
alter table public.plan add column if not exists narocnost text not null default 'zelena'
  check (narocnost in ('zelena', 'oranzova', 'cervena'));
alter table public.plan add column if not exists navod_id text;

create table if not exists public.rutina_polozka (
  id text primary key,
  sekce text not null,
  nazev text not null,
  poradi int not null default 0,
  napoveda text,
  napoveda_mista jsonb not null default '{}',
  pro_kazdy_box boolean not null default false,
  dny int[] not null default '{1,2,3,4,5,6,7}',
  jen_zima boolean not null default false,
  moznosti text[],
  jednotka text,
  aktivni boolean not null default true
);

create table if not exists public.nastaveni (
  klic text primary key,
  hodnota jsonb
);

-- ---------------------------------------------------------------------
-- Motohodiny (odečty po boxech)
-- ---------------------------------------------------------------------
create table if not exists public.odecet (
  misto_id text not null references public.misto (id),
  datum date not null,
  mth numeric not null check (mth >= 0),
  zapsal uuid references public.osoba (id) on delete set null,
  zapsano timestamptz not null default now(),
  fotky text[] not null default '{}',
  zdroj text,
  primary key (misto_id, datum)
);

-- Tempo boxu v mth za den (jako tempo() v appce): z posledního odečtu a odečtu aspoň 21 dní starého,
-- jinak z prvního, když je rozpětí aspoň 7 dní.
create or replace function public.tempo_mth(p_misto text) returns numeric
language plpgsql stable set search_path = '' as $$
declare
  posl record;
  r record;
  prvni record;
begin
  select datum, mth into posl from public.odecet where misto_id = p_misto order by datum desc limit 1;
  if posl is null then return null; end if;
  for r in select datum, mth from public.odecet where misto_id = p_misto and datum < posl.datum order by datum desc loop
    if posl.datum - r.datum >= 21 then return (posl.mth - r.mth) / (posl.datum - r.datum); end if;
  end loop;
  select datum, mth into prvni from public.odecet where misto_id = p_misto order by datum asc limit 1;
  if posl.datum - prvni.datum >= 7 then return (posl.mth - prvni.mth) / (posl.datum - prvni.datum); end if;
  return null;
end $$;

-- Stav počítadla boxu k datu (jako mthKDatu v appce): přesně, mezi odečty poměrem, po posledním odečtu podle tempa.
create or replace function public.mth_k_datu(p_misto text, p_datum date) returns numeric
language plpgsql stable set search_path = '' as $$
declare
  a record;
  b record;
begin
  select datum, mth into a from public.odecet where misto_id = p_misto and datum <= p_datum order by datum desc limit 1;
  if a is null then return null; end if;
  if a.datum = p_datum then return a.mth; end if;
  select datum, mth into b from public.odecet where misto_id = p_misto and datum > p_datum order by datum asc limit 1;
  if b is not null then
    return round(a.mth + (b.mth - a.mth) * (p_datum - a.datum) / (b.datum - a.datum));
  end if;
  return round(a.mth + coalesce(public.tempo_mth(p_misto), 0) * (p_datum - a.datum));
end $$;

-- Kontrola odečtu (jako kontrolaOdectu v appce) a podpis.
create or replace function public.odecet_kontrola() returns trigger
language plpgsql set search_path = '' as $$
declare
  predtim record;
  nazev text;
begin
  if public.z_appky() then
    new.zapsal := auth.uid();
    new.zapsano := now();
    select m.nazev into nazev from public.misto m where m.id = new.misto_id;
    select datum, mth into predtim from public.odecet
      where misto_id = new.misto_id and datum < new.datum order by datum desc limit 1;
    if predtim is not null then
      if new.mth < predtim.mth then
        raise exception '%: Minule (%) bylo %. Nová hodnota nemůže být menší.',
          nazev, to_char(predtim.datum, 'FMDD. FMMM.'), predtim.mth;
      end if;
      if new.mth - predtim.mth > 24 * (new.datum - predtim.datum) then
        raise exception '%: Od % by to bylo +% mth. To nejde – zkontroluj číslo.',
          nazev, to_char(predtim.datum, 'FMDD. FMMM.'), new.mth - predtim.mth;
      end if;
    end if;
    if new.datum > public.dnes() then raise exception 'Datum odečtu nemůže být v budoucnosti.'; end if;
  end if;
  return new;
end $$;
drop trigger if exists odecet_kontrola on public.odecet;
create trigger odecet_kontrola before insert or update on public.odecet for each row execute function public.odecet_kontrola();

-- ---------------------------------------------------------------------
-- Servis: úkoly a závady, servisní kniha
-- ---------------------------------------------------------------------
create table if not exists public.ukol (
  id uuid primary key default gen_random_uuid(),
  nazev text not null check (length(trim(nazev)) between 1 and 200),
  druh text not null default 'zavada' check (druh in ('zavada', 'ukol')),
  mista text[] not null default '{}',
  urgentni boolean not null default false,
  stav text not null default 'otevreno' check (stav in ('otevreno', 'ceka_na_dily', 'hotovo')),
  popis text,
  fotky text[] not null default '{}',
  zalozil uuid references public.osoba (id) on delete set null,
  zalozeno timestamptz not null default now(),
  vyresil uuid references public.osoba (id) on delete set null,
  vyreseno timestamptz,
  od_zakaznika boolean not null default false,
  externi_id text unique,
  notion_id text,
  notion_autor text
);
create index if not exists ukol_stav on public.ukol (stav, urgentni desc, zalozeno desc);

create or replace function public.ukol_zmena() returns trigger
language plpgsql set search_path = '' as $$
begin
  if public.primy_zapis() then
    -- kdo a odkud úkol založil, se nemění
    new.id := old.id;
    new.zalozil := old.zalozil;
    new.zalozeno := old.zalozeno;
    new.od_zakaznika := old.od_zakaznika;
    new.externi_id := old.externi_id;
  end if;
  if public.z_appky() then
    if new.stav = 'hotovo' and old.stav <> 'hotovo' then
      new.vyresil := auth.uid();
      new.vyreseno := now();
    elsif new.stav <> 'hotovo' then
      new.vyresil := null;
      new.vyreseno := null;
    else
      new.vyresil := old.vyresil;
      new.vyreseno := old.vyreseno;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists ukol_podpis on public.ukol;
create trigger ukol_podpis before insert on public.ukol
  for each row execute function public.podpis_vlozeni('zalozil:uid', 'zalozeno:now');
drop trigger if exists ukol_zmena on public.ukol;
create trigger ukol_zmena before update on public.ukol for each row execute function public.ukol_zmena();

create table if not exists public.zaznam (
  id uuid primary key default gen_random_uuid(),
  plan_id text references public.plan (id),
  ukol_id uuid references public.ukol (id) on delete set null,
  nazev text,
  mista text[] not null default '{}',
  datum date not null,
  mth numeric,
  mth_odhad boolean not null default false,
  naklady numeric,
  poznamka text,
  fotky text[] not null default '{}',
  provedl uuid references public.osoba (id) on delete set null,
  zapsano timestamptz not null default now(),
  notion_id text,
  notion_autor text,
  mimo_opravneni boolean not null default false,   -- úkon udělal někdo bez oprávnění na jeho náročnost
  check (plan_id is not null or nazev is not null)
);
alter table public.zaznam add column if not exists mimo_opravneni boolean not null default false;
create index if not exists zaznam_datum on public.zaznam (datum desc, zapsano desc);
create index if not exists zaznam_plan on public.zaznam (plan_id);

-- Odhad stavu počítadla u úkonu na motohodiny, když ho nikdo nezadal (zpřesní se po dalším odečtu).
create or replace function public.mth_zaznamu(p_plan text, p_mista text[], p_datum date) returns numeric
language plpgsql stable set search_path = '' as $$
declare
  pl record;
  soucet numeric := 0;
  hodnota numeric;
  b text;
begin
  select typ, soucet_boxu into pl from public.plan where id = p_plan;
  if pl is null or pl.typ <> 'mth' then return null; end if;
  if pl.soucet_boxu then
    foreach b in array array['box1', 'box2', 'box3', 'box4', 'box5'] loop
      soucet := soucet + coalesce(public.mth_k_datu(b, p_datum), 0);
    end loop;
    return soucet;
  end if;
  if cardinality(p_mista) = 1 then
    hodnota := public.mth_k_datu(p_mista[1], p_datum);
    return hodnota;
  end if;
  return null;
end $$;

-- Smí člověk dělat úkon dané náročnosti? Správce vždy, ostatní podle svého oprávnění.
create or replace function public.smi_narocnost(p_osoba uuid, p_narocnost text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select o.role = 'spravce'
        or array_position(array['zelena', 'oranzova', 'cervena'], o.opravneni)
           >= array_position(array['zelena', 'oranzova', 'cervena'], coalesce(p_narocnost, 'zelena'))
    from public.osoba o where o.id = p_osoba and o.aktivni), false)
$$;

create or replace function public.zaznam_vlozeni() returns trigger
language plpgsql set search_path = '' as $$
declare
  barva text;
  hlidani text;
begin
  if public.z_appky() then
    new.provedl := auth.uid();
    new.zapsano := now();
    new.mimo_opravneni := false;
    if new.datum > public.dnes() then raise exception 'Datum úkonu nemůže být v budoucnosti.'; end if;
    -- Náročnost: podle nastavení „narocnost_hlidani“ úkon bez oprávnění odmítne, nebo zapíše a označí pro správce.
    select p.narocnost into barva from public.plan p where p.id = new.plan_id;
    if barva is not null and not public.smi_narocnost(auth.uid(), barva) then
      select coalesce(n.hodnota #>> '{}', 'upozornit') into hlidani from public.nastaveni n where n.klic = 'narocnost_hlidani';
      if coalesce(hlidani, 'upozornit') = 'blokovat' then
        raise exception 'Tenhle úkon je % – na ten ještě nemáš oprávnění. Ozvi se správci.',
          case barva when 'oranzova' then 'oranžový' else 'červený' end;
      end if;
      new.mimo_opravneni := true;
    end if;
  end if;
  if new.mth is null and new.plan_id is not null then
    new.mth := public.mth_zaznamu(new.plan_id, new.mista, new.datum);
    new.mth_odhad := new.mth is not null;
  end if;
  return new;
end $$;
drop trigger if exists zaznam_vlozeni on public.zaznam;
create trigger zaznam_vlozeni before insert on public.zaznam for each row execute function public.zaznam_vlozeni();

-- Po novém odečtu se zpřesní odhadnuté stavy počítadel u úkonů.
create or replace function public.odecet_zpresni() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.zaznam z
     set mth = public.mth_zaznamu(z.plan_id, z.mista, z.datum)
   where z.mth_odhad
     and exists (select 1 from public.plan p where p.id = z.plan_id
                 and (p.soucet_boxu or new.misto_id = any (z.mista)));
  return null;
end $$;
drop trigger if exists odecet_zpresni on public.odecet;
create trigger odecet_zpresni after insert or update on public.odecet for each row execute function public.odecet_zpresni();

-- Poslední úkon každého plánu na každém místě (z toho appka počítá, co je na řadě).
-- Jen když ještě není: db/022 ho rozšířila o odklady úkonů a opakované spuštění tohohle skriptu ho nesmí vrátit.
do $$
begin
  if to_regclass('public.plan_posledni') is null then
    execute $v$
      create view public.plan_posledni with (security_invoker = true) as
      select distinct on (z.plan_id, m.misto_id)
        z.plan_id, m.misto_id, z.datum, z.mth, z.provedl, z.id as zaznam_id
      from public.zaznam z
      cross join lateral unnest(z.mista) as m (misto_id)
      where z.plan_id is not null
      order by z.plan_id, m.misto_id, z.datum desc, z.zapsano desc
    $v$;
  end if;
end $$;

-- Hlášení od zákazníků (kontakt vidí jen správce).
create table if not exists public.hlaseni (
  id uuid primary key default gen_random_uuid(),
  ukol_id uuid not null references public.ukol (id) on delete cascade,
  misto text,
  popis text not null,
  kontakt text,
  externi_id text,
  prijato timestamptz not null default now()
);
create index if not exists hlaseni_prijato on public.hlaseni (prijato desc);

-- Závada od zákazníka (web myčky a aplikace Klub přes server webu; stačí veřejný klíč).
-- Ochrana proti zahlcení: nejvýš 10 hlášení za 10 minut a 60 za den. Stejné externi_id (web-N)
-- nebo stejné hlášení do 10 minut se sloučí do jednoho úkolu.
create or replace function public.nahlasit_zavadu(
  popis text, misto text default null, kontakt text default null, externi_id text default null
) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  text_ text := trim(regexp_replace(coalesce(popis, ''), '[ \t]+', ' ', 'g'));
  misto_ text := nullif(trim(coalesce(misto, '')), '');
  kontakt_ text := nullif(left(trim(coalesce(kontakt, '')), 200), '');
  ext text := nullif(left(trim(coalesce(externi_id, '')), 80), '');
  misto_id text;
  prvni text;
  nazev_ text;
  stary uuid;
  novy uuid;
begin
  if length(text_) < 3 then raise exception 'Napište prosím, co nefunguje.'; end if;
  text_ := left(text_, 2000);
  if ext is not null then
    select h.ukol_id into stary from public.hlaseni h where h.externi_id = ext limit 1;
    if stary is not null then return jsonb_build_object('ok', true, 'id', stary, 'sloučeno', true); end if;
  end if;
  select h.ukol_id into stary from public.hlaseni h
    where h.popis = text_ and h.misto is not distinct from misto_ and h.prijato > now() - interval '10 minutes' limit 1;
  if stary is not null then return jsonb_build_object('ok', true, 'id', stary, 'sloučeno', true); end if;
  if (select count(*) from public.hlaseni h where h.prijato > now() - interval '10 minutes') >= 10
     or (select count(*) from public.hlaseni h where h.prijato > now() - interval '1 day') >= 60 then
    raise exception 'Hlášení je teď moc najednou. Zkuste to prosím za chvíli.';
  end if;
  -- místo: „box2“, „Box 2“ nebo jen „2“ → id místa; jinak zůstane v popisu
  if misto_ is not null then
    select m.id into misto_id from public.misto m
      where lower(m.id) = lower(replace(misto_, ' ', '')) or lower(replace(m.nazev, ' ', '')) = lower(replace(misto_, ' ', ''));
    if misto_id is null and misto_ ~ '^\s*\d+\s*$' then
      select m.id into misto_id from public.misto m where m.id = 'box' || trim(misto_);
    end if;
  end if;
  prvni := trim(split_part(text_, E'\n', 1));
  nazev_ := case when length(prvni) > 80 then rtrim(left(prvni, 79)) || '…' else prvni end;
  insert into public.ukol (nazev, druh, mista, urgentni, stav, popis, od_zakaznika, externi_id)
  values (nazev_, 'zavada', case when misto_id is null then '{}' else array[misto_id] end, false, 'otevreno',
          case when misto_id is not null or misto_ is null then text_ else text_ || E'\nMísto: ' || misto_ end,
          true, ext)
  returning id into novy;
  insert into public.hlaseni (ukol_id, misto, popis, kontakt, externi_id) values (novy, misto_, text_, kontakt_, ext);
  return jsonb_build_object('ok', true, 'id', novy);
end $$;

-- ---------------------------------------------------------------------
-- Denní rutina
-- ---------------------------------------------------------------------
create table if not exists public.rutina_zapis (
  den date not null,
  polozka_id text not null references public.rutina_polozka (id),
  misto_id text not null default 'mycka' references public.misto (id),
  vysledek text not null default 'ok' check (vysledek in ('ok', 'problem')),
  poznamka text,
  ukol_id uuid references public.ukol (id) on delete set null,
  zapsal uuid references public.osoba (id) on delete set null,
  odklik timestamptz,
  zapsano timestamptz not null default now(),
  primary key (den, polozka_id, misto_id)
);

create table if not exists public.rutina_den (
  den date primary key,
  polozky text[] not null default '{}',
  hotovo int not null default 0,
  problemu int not null default 0,
  zacato timestamptz,
  lide uuid[] not null default '{}',
  dokonceno timestamptz,
  dokoncil uuid references public.osoba (id) on delete set null
);

-- Souhrn dne (jako souhrnDneRutiny v appce): kolik je hotovo, problémy, kdo, kdy začato a razítko dokončení.
create or replace function public.rutina_spocitej(r public.rutina_den) returns public.rutina_den
language plpgsql stable set search_path = '' as $$
declare
  posledni record;
  kompletni boolean;
begin
  select count(*) filter (where (z.polozka_id || '|' || z.misto_id) = any (r.polozky)),
         count(*) filter (where z.vysledek = 'problem'),
         min(coalesce(z.odklik, z.zapsano)),
         coalesce(array_agg(distinct z.zapsal) filter (where z.zapsal is not null), '{}')
    into r.hotovo, r.problemu, r.zacato, r.lide
    from public.rutina_zapis z where z.den = r.den;
  kompletni := cardinality(r.polozky) > 0 and r.hotovo >= cardinality(r.polozky);
  if kompletni then
    if r.dokonceno is null then
      select coalesce(z.odklik, z.zapsano) as kdy, z.zapsal into posledni
        from public.rutina_zapis z where z.den = r.den order by coalesce(z.odklik, z.zapsano) desc limit 1;
      r.dokonceno := posledni.kdy;
      r.dokoncil := posledni.zapsal;
    end if;
  else
    r.dokonceno := null;
    r.dokoncil := null;
  end if;
  return r;
end $$;

create or replace function public.rutina_den_spocitej() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.dokonceno := null;
    new.dokoncil := null;
  elsif new.polozky is distinct from old.polozky then
    new.dokonceno := null;  -- jiný seznam položek → razítko se spočítá znovu
  else
    new.dokonceno := old.dokonceno;
    new.dokoncil := old.dokoncil;
  end if;
  return public.rutina_spocitej(new);
end $$;
drop trigger if exists rutina_den_spocitej on public.rutina_den;
create trigger rutina_den_spocitej before insert or update on public.rutina_den
  for each row execute function public.rutina_den_spocitej();

create or replace function public.rutina_zapis_podpis() returns trigger
language plpgsql set search_path = '' as $$
begin
  if public.z_appky() then
    new.zapsal := auth.uid();
    new.zapsano := now();
    -- čas odkliknutí z telefonu (i bez signálu), ne v budoucnosti a ne starší než den rutiny
    if new.odklik is null or new.odklik > now() + interval '5 minutes' or new.odklik < new.den - interval '1 day' then
      new.odklik := now();
    end if;
  end if;
  return new;
end $$;
drop trigger if exists rutina_zapis_podpis on public.rutina_zapis;
create trigger rutina_zapis_podpis before insert or update on public.rutina_zapis
  for each row execute function public.rutina_zapis_podpis();

-- Každá změna zápisu přepočítá svůj den (a založí ho, když chybí).
create or replace function public.rutina_zapis_den() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  d date;
begin
  if tg_op = 'DELETE' then d := old.den; else d := new.den; end if;
  insert into public.rutina_den (den) values (d) on conflict (den) do nothing;
  update public.rutina_den set den = den where den = d;  -- spustí přepočet
  if tg_op = 'UPDATE' then
    if old.den <> new.den then
      update public.rutina_den set den = den where den = old.den;
    end if;
  end if;
  return null;
end $$;
drop trigger if exists rutina_zapis_den on public.rutina_zapis;
create trigger rutina_zapis_den after insert or update or delete on public.rutina_zapis
  for each row execute function public.rutina_zapis_den();

-- ---------------------------------------------------------------------
-- Docházka
-- ---------------------------------------------------------------------
create table if not exists public.dochazka (
  id uuid primary key default gen_random_uuid(),
  osoba_id uuid not null references public.osoba (id) on delete cascade,
  den date not null,
  prichod timestamptz not null,
  odchod timestamptz,
  odeslano jsonb not null default '{}',     -- ťuknutí bez signálu: kdy zápis opravdu dorazil
  vyplaceno boolean not null default false,
  rucne_upraveno boolean not null default false,
  zaloha_kc numeric(10, 2),
  prescas_duvod text check (prescas_duvod is null or length(prescas_duvod) <= 300),
  migrace boolean not null default false
);
create index if not exists dochazka_osoba on public.dochazka (osoba_id, prichod desc);
create index if not exists dochazka_den on public.dochazka (den);

-- Kontrola úseku (jako kontrolaUseku v appce): časy, délka a překryv s jiným úsekem téhož člověka.
create or replace function public.dochazka_kontrola() returns trigger
language plpgsql set search_path = '' as $$
declare
  x record;
begin
  new.den := (new.prichod at time zone 'Europe/Prague')::date;
  if new.prichod > now() + interval '5 minutes' or new.odchod > now() + interval '5 minutes' then
    raise exception 'Čas nemůže být v budoucnosti.';
  end if;
  if new.odchod is not null and new.odchod <= new.prichod then raise exception 'Odchod musí být až po příchodu.'; end if;
  if new.odchod is not null and new.odchod - new.prichod > interval '24 hours' then
    raise exception 'Úsek v práci je delší než 24 hodin. Zkontroluj časy.';
  end if;
  for x in select * from public.dochazka d where d.osoba_id = new.osoba_id and d.id <> new.id loop
    if (new.odchod is null and x.odchod is null and new.prichod = x.prichod)
       or (new.odchod is null and x.odchod is not null and new.prichod >= x.prichod and new.prichod < x.odchod)
       or (new.odchod is not null and x.odchod is null and x.prichod >= new.prichod and x.prichod < new.odchod)
       or (new.odchod is not null and x.odchod is not null and new.prichod < x.odchod and x.prichod < new.odchod) then
      raise exception 'Časy se kříží s jiným úsekem (% % – %).',
        to_char(x.den, 'FMDD. FMMM.'), to_char(x.prichod at time zone 'Europe/Prague', 'HH24:MI'),
        coalesce(to_char(x.odchod at time zone 'Europe/Prague', 'HH24:MI'), 'bez odchodu');
    end if;
  end loop;
  -- ruční změna časů správcem se označí (tlačítka PŘÍCHOD/ODCHOD jdou přes funkci dochazka_akce)
  if public.primy_zapis() then
    if tg_op = 'INSERT' then
      new.rucne_upraveno := true;
    elsif new.prichod is distinct from old.prichod or new.odchod is distinct from old.odchod then
      new.rucne_upraveno := true;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists dochazka_kontrola on public.dochazka;
create trigger dochazka_kontrola before insert or update on public.dochazka
  for each row execute function public.dochazka_kontrola();

-- Tlačítka PŘÍCHOD a ODCHOD. Čas bere server; ťuknutí bez signálu (dorazí později z fronty v telefonu)
-- platí s časem z telefonu a poznamená se, kdy zápis dorazil. Dvojí odeslání téhož ťuknutí není chyba
-- („… už je zapsaný“ appka ve frontě přeskočí).
create or replace function public.dochazka_akce(akce text, cas timestamptz default null) returns public.dochazka
language plpgsql volatile security definer set search_path = '' as $$
declare
  ja uuid := auth.uid();
  t timestamptz := now();
  pozde boolean := false;
  bezi public.dochazka;
  posledni public.dochazka;
  vysledek public.dochazka;
begin
  if not public.je_pracuje() then raise exception 'Na tohle nemáš oprávnění.'; end if;
  if cas is not null and cas < now() - interval '2 minutes' and cas > now() - interval '12 hours' then
    t := cas;
    pozde := true;
  end if;
  select * into bezi from public.dochazka d
    where d.osoba_id = ja and d.odchod is null and (d.den = public.dnes() or d.prichod > now() - interval '8 hours')
    order by d.prichod desc limit 1;
  if akce = 'prichod' then
    if bezi.id is not null then
      if abs(extract(epoch from bezi.prichod - t)) < 90 then raise exception 'Příchod už je zapsaný.'; end if;
      raise exception 'Už jsi v práci od %. Nejdřív ťukni ODCHOD.', to_char(bezi.prichod at time zone 'Europe/Prague', 'HH24:MI');
    end if;
    insert into public.dochazka (osoba_id, den, prichod, odeslano)
    values (ja, (t at time zone 'Europe/Prague')::date, t,
            case when pozde then jsonb_build_object('prichod', now()) else '{}' end)
    returning * into vysledek;
  elsif akce = 'odchod' then
    if bezi.id is null then
      select * into posledni from public.dochazka d where d.osoba_id = ja and d.odchod is not null
        order by d.odchod desc limit 1;
      if posledni.id is not null and abs(extract(epoch from posledni.odchod - t)) < 90 then
        raise exception 'Odchod už je zapsaný.';
      end if;
      raise exception 'Nejdřív zapiš příchod.';
    end if;
    if t <= bezi.prichod then t := now(); end if;
    update public.dochazka set odchod = t,
      odeslano = case when pozde then odeslano || jsonb_build_object('odchod', now()) else odeslano end
      where id = bezi.id returning * into vysledek;
  else
    raise exception 'Neznámá akce docházky.';
  end if;
  return vysledek;
end $$;

-- Důvod, proč se přetahuje denní limit (k poslednímu dnešnímu nebo běžícímu úseku).
create or replace function public.dochazka_duvod(duvod text) returns public.dochazka
language plpgsql volatile security definer set search_path = '' as $$
declare
  u public.dochazka;
begin
  if not public.je_pracuje() then raise exception 'Na tohle nemáš oprávnění.'; end if;
  update public.dochazka set prescas_duvod = left(trim(duvod), 300)
   where id = (select d.id from public.dochazka d where d.osoba_id = auth.uid()
                 and (d.den = public.dnes() or d.odchod is null) order by d.prichod desc limit 1)
  returning * into u;
  if u.id is null then raise exception 'Nejdřív zapiš příchod.'; end if;
  return u;
end $$;

-- Denní limit pro všechny zaměstnance dohromady (správce se nepočítá): jen součet a důvody, bez časů lidí.
create or replace function public.dochazka_limit_dnes()
returns table (limit_min int, odpracovano_min int, zbyva_min int, duvody text[])
language plpgsql stable security definer set search_path = '' as $$
declare
  l int;
  o int;
  dv text[];
begin
  if not public.je_pracuje() then return; end if;
  select coalesce(round((select (n.hodnota #>> '{}')::numeric from public.nastaveni n where n.klic = 'limit_hodin_den') * 60), 480)
    into l;
  select coalesce(round(sum(greatest(0, extract(epoch from coalesce(d.odchod, now()) - d.prichod) / 60))), 0),
         coalesce(array_agg(distinct d.prescas_duvod) filter (where d.prescas_duvod is not null), '{}')
    into o, dv
    from public.dochazka d join public.osoba p on p.id = d.osoba_id
   where p.role in ('zamestnanec', 'brigada')
     and (d.den = public.dnes() or (d.odchod is null and d.prichod > now() - interval '8 hours'));
  return query select l, o, l - o, dv;
end $$;

-- ---------------------------------------------------------------------
-- Kalendář: směny a akce
-- ---------------------------------------------------------------------
create table if not exists public.smena (
  id uuid primary key default gen_random_uuid(),
  osoba_id uuid not null references public.osoba (id) on delete cascade,
  den date not null,
  zacatek time not null,
  konec time not null,
  poznamka text,
  zmenil uuid references public.osoba (id) on delete set null,
  zmeneno timestamptz not null default now(),
  check (konec > zacatek)
);
create index if not exists smena_den on public.smena (den);

create table if not exists public.akce (
  id uuid primary key default gen_random_uuid(),
  den date not null,
  zacatek time,
  konec time,
  nazev text not null check (length(trim(nazev)) between 1 and 200),
  popis text,
  plan_id text references public.plan (id),
  mista text[] not null default '{}',
  osoba_id uuid references public.osoba (id) on delete set null,
  zalozil uuid references public.osoba (id) on delete set null,
  zalozeno timestamptz not null default now(),
  zmenil uuid references public.osoba (id) on delete set null,
  zmeneno timestamptz not null default now(),
  check (zacatek is null or konec is null or konec > zacatek)
);
create index if not exists akce_den on public.akce (den);

-- ---------------------------------------------------------------------
-- Posyp, odstávky zařízení
-- ---------------------------------------------------------------------
create table if not exists public.posyp (
  id uuid primary key default gen_random_uuid(),
  kdy timestamptz not null default now(),
  duvod text,
  teplota numeric,
  zapsal uuid references public.osoba (id) on delete set null,
  zapsano timestamptz not null default now()
);
create index if not exists posyp_kdy on public.posyp (kdy desc);
-- Odhrnutý sníh (30. 11. 2026): když podle přehledu kamer padá sníh, ťuknutí „Odhrnuto“ je zápis druhu 'odhrnuti'.
alter table public.posyp add column if not exists druh text not null default 'posyp' check (druh in ('posyp', 'odhrnuti'));

create or replace function public.posyp_vlozeni() returns trigger
language plpgsql set search_path = '' as $$
begin
  if public.z_appky() then
    new.zapsal := auth.uid();
    new.zapsano := now();
    if new.kdy is null or new.kdy > now() + interval '5 minutes' or new.kdy < now() - interval '12 hours' then
      new.kdy := now();
    end if;
  end if;
  return new;
end $$;
drop trigger if exists posyp_vlozeni on public.posyp;
create trigger posyp_vlozeni before insert on public.posyp for each row execute function public.posyp_vlozeni();

create table if not exists public.odstavka (
  id uuid primary key default gen_random_uuid(),
  -- 'mycka' = celá myčka, 'boxy' = všech 5 boxů (vysavače a měnička jedou), viz 005_odstavky_celku.sql
  zarizeni text not null check (zarizeni in ('box1', 'box2', 'box3', 'box4', 'box5', 'vys1', 'vys2', 'vys3', 'vys4', 'menicka', 'mycka', 'boxy')),
  duvod text check (duvod is null or length(duvod) <= 200),
  ukol_id uuid references public.ukol (id) on delete set null,
  zacatek timestamptz not null default now(),
  konec timestamptz,
  zalozil uuid references public.osoba (id) on delete set null,
  zalozeno timestamptz not null default now(),
  ukoncil uuid references public.osoba (id) on delete set null,
  ukonceno timestamptz,
  check (konec is null or konec >= zacatek)
);
-- Jedno zařízení může mít jen jednu odstávku bez konce (appka chybu přeloží na „už je mimo provoz“). Odstávka může být
-- naplánovaná (začátek dopředu) a mít konec předem (na jak dlouho); překryv hlídá trigger odstavka_zmena (028).
create unique index if not exists odstavka_jedna_aktivni on public.odstavka (zarizeni) where konec is null;

create or replace function public.odstavka_zmena() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if public.z_appky() then
      new.zalozil := auth.uid();
      new.zalozeno := now();
      new.ukoncil := null;
      new.ukonceno := null;
      -- začátek: hned, nebo naplánovaný nejvýš 7 dní dopředu („za jak dlouho se má vypnout“, 028)
      if new.zacatek is null or new.zacatek < now() - interval '12 hours' then
        new.zacatek := now();
      elsif new.zacatek > now() + interval '7 days' then
        raise exception 'Odstávku jde naplánovat nejvýš 7 dní dopředu.';
      end if;
      -- konec rovnou při vypnutí = na jak dlouho (pak je samo zase v provozu), nejvýš 30 dní
      if new.konec is not null and (new.konec <= new.zacatek or new.konec > new.zacatek + interval '30 days') then
        raise exception 'Konec odstávky musí být po začátku, nejvýš 30 dní.';
      end if;
    end if;
  elsif public.z_appky() then
    -- směna smí upravit důvod a konec (na jak dlouho), začátek jen u naplánované, která ještě nezačala (028)
    if not public.je_spravce() then
      if (new.zarizeni, new.ukol_id) is distinct from (old.zarizeni, old.ukol_id) then
        raise exception 'Zařízení odstávky nejde změnit. Ukonči ji a vypni to správné.';
      end if;
      if new.zacatek is distinct from old.zacatek then
        if old.zacatek <= now() then raise exception 'Začátek už běžící odstávky nejde změnit.'; end if;
        if new.zacatek < now() then new.zacatek := now(); end if; -- naplánovaná „hned“
      end if;
    end if;
    if new.zacatek is distinct from old.zacatek and new.zacatek > now() + interval '7 days' then
      raise exception 'Odstávku jde naplánovat nejvýš 7 dní dopředu.';
    end if;
    new.zalozil := old.zalozil;
    new.zalozeno := old.zalozeno;
    if new.konec is null then
      new.ukoncil := null;
      new.ukonceno := null;
    elsif new.konec is not distinct from old.konec then
      new.ukoncil := old.ukoncil;
      new.ukonceno := old.ukonceno;
      if new.konec < new.zacatek then raise exception 'Konec odstávky musí být po začátku, nejvýš 30 dní.'; end if;
    elsif new.konec <= now() + interval '5 minutes' then
      -- Zase v provozu teď; naplánovaná, která ještě nezačala, se tím zruší (začátek = konec)
      if new.konec > now() then new.konec := now(); end if;
      if new.konec < new.zacatek then new.zacatek := new.konec; end if;
      new.ukoncil := auth.uid();
      new.ukonceno := now();
    else
      -- nový předpokládaný konec (na jak dlouho), nejvýš 30 dní
      if new.konec <= new.zacatek or new.konec > greatest(new.zacatek, now()) + interval '30 days' then
        raise exception 'Konec odstávky musí být po začátku, nejvýš 30 dní.';
      end if;
      new.ukoncil := null;
      new.ukonceno := null;
    end if;
  end if;
  -- jedno zařízení nesmí být ve stejnou dobu mimo provoz dvakrát (i naplánovaně, 028)
  if public.z_appky() and (new.konec is null or new.konec > new.zacatek) and exists (
    select 1 from public.odstavka x
    where x.zarizeni = new.zarizeni and x.id <> new.id and (x.konec is null or x.konec > x.zacatek)
      and x.zacatek < coalesce(new.konec, 'infinity'::timestamptz) and coalesce(x.konec, 'infinity'::timestamptz) > new.zacatek
  ) then
    raise exception 'Tohle zařízení je v tu dobu už mimo provoz.';
  end if;
  return new;
end $$;
drop trigger if exists odstavka_zmena on public.odstavka;
create trigger odstavka_zmena before insert or update on public.odstavka for each row execute function public.odstavka_zmena();

-- ---------------------------------------------------------------------
-- Kontakty, sklad dílů, nákup, návody
-- ---------------------------------------------------------------------
create table if not exists public.kontakt (
  id uuid primary key default gen_random_uuid(),
  nazev text not null,
  kategorie text not null default 'ostatni',
  telefon text,
  co_resi text,
  email text,
  web text,
  osoba text,
  dostupnost text,
  adresa text,
  cislo_smlouvy text,
  poznamka text,
  havarie boolean not null default false,
  poradi int not null default 999,
  notion_id text,
  zmenil uuid references public.osoba (id) on delete set null,
  zmeneno timestamptz not null default now()
);

create table if not exists public.dil (
  id uuid primary key default gen_random_uuid(),
  nazev text not null,
  okruh text not null default 'ostatni',
  jednotka text not null default 'ks',
  skladem numeric not null default 0 check (skladem >= 0),
  min_zasoba numeric,
  cena_kc numeric,
  kriticnost text check (kriticnost is null or kriticnost in ('kriticky', 'stredni', 'nizka')),
  stav text,
  puvod text,
  poznamka text,
  nabidky jsonb not null default '[]',
  posledni_vymena date,
  aktivni boolean not null default true,
  notion_id text,
  zmenil uuid references public.osoba (id) on delete set null,
  zmeneno timestamptz not null default now()
);

create table if not exists public.sklad_pohyb (
  id uuid primary key default gen_random_uuid(),
  dil_id uuid not null references public.dil (id) on delete cascade,
  zmena numeric not null,
  stav_po numeric not null,
  poznamka text,
  zapsal uuid references public.osoba (id) on delete set null,
  zapsano timestamptz not null default now()
);
create index if not exists sklad_pohyb_dil on public.sklad_pohyb (dil_id, zapsano desc);

-- „Vzal jsem“ / „Přibylo“ jako podepsaný pohyb; do mínusu to nepustí. Stejné pohyb_id se zapíše jen jednou.
create or replace function public.sklad_pohyb(dil uuid, zmena numeric, poznamka text default null, pohyb_id uuid default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  d public.dil;
  novy numeric;
begin
  if not public.je_clen() then raise exception 'Na tohle nemáš oprávnění.'; end if;
  if pohyb_id is not null and exists (select 1 from public.sklad_pohyb p where p.id = pohyb_id) then
    select * into d from public.dil x where x.id = dil;
    return to_jsonb(d);
  end if;
  select * into d from public.dil x where x.id = dil for update;
  if d.id is null then raise exception 'Díl nenalezen.'; end if;
  if zmena is null or zmena = 0 then raise exception 'Zadej, kolik kusů.'; end if;
  novy := round(d.skladem + zmena, 3);
  if novy < 0 then raise exception 'Na skladě tolik není – je tam % %.', d.skladem, d.jednotka; end if;
  update public.dil x set skladem = novy where x.id = d.id returning * into d;
  insert into public.sklad_pohyb (id, dil_id, zmena, stav_po, poznamka, zapsal)
  values (coalesce(pohyb_id, gen_random_uuid()), d.id, zmena, novy, nullif(trim(coalesce(poznamka, '')), ''), auth.uid());
  return to_jsonb(d);
end $$;

create table if not exists public.nakup (
  id uuid primary key default gen_random_uuid(),
  co text not null check (length(trim(co)) between 1 and 200),
  kolik text,
  kategorie text not null default 'dil' check (kategorie in ('dil', 'chemie', 'drogerie', 'ostatni')),
  stav text not null default 'k_nakupu' check (stav in ('k_nakupu', 'objednano', 'doruceno')),
  urgentni boolean not null default false,
  poznamka text,
  dil_id uuid references public.dil (id) on delete set null,
  zalozil uuid references public.osoba (id) on delete set null,
  zalozeno timestamptz not null default now(),
  objednal uuid references public.osoba (id) on delete set null,
  objednano timestamptz,
  prevzal uuid references public.osoba (id) on delete set null,
  doruceno timestamptz,
  notion_id text
);

-- U každého kroku nákupu kdo a kdy (jako v ukázkovém režimu).
create or replace function public.nakup_zmena() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not public.z_appky() then return new; end if;
  if tg_op = 'INSERT' then
    new.zalozil := auth.uid();
    new.zalozeno := now();
    new.objednal := null; new.objednano := null; new.prevzal := null; new.doruceno := null;
    if new.stav <> 'k_nakupu' then new.stav := 'k_nakupu'; end if;
    return new;
  end if;
  new.zalozil := old.zalozil;
  new.zalozeno := old.zalozeno;
  if new.stav is distinct from old.stav then
    if new.stav = 'k_nakupu' then
      new.objednal := null; new.objednano := null; new.prevzal := null; new.doruceno := null;
    elsif new.stav = 'objednano' then
      new.objednal := auth.uid(); new.objednano := now(); new.prevzal := null; new.doruceno := null;
    elsif new.stav = 'doruceno' then
      new.prevzal := auth.uid(); new.doruceno := now();
      new.objednal := old.objednal; new.objednano := old.objednano;
    end if;
  else
    new.objednal := old.objednal; new.objednano := old.objednano;
    new.prevzal := old.prevzal; new.doruceno := old.doruceno;
  end if;
  return new;
end $$;
drop trigger if exists nakup_zmena on public.nakup;
create trigger nakup_zmena before insert or update on public.nakup for each row execute function public.nakup_zmena();

create table if not exists public.navod (
  id text primary key,
  nazev text not null,
  kategorie text not null default 'ostatni',
  poradi int not null default 0,
  aktivni boolean not null default true,
  obsah jsonb not null default '{}'
);

-- Fotky návodů jako JPEG v base64 (nepovinné – bez nich appka vezme fotku ze svých souborů navody/).
create table if not exists public.navod_foto (
  id text primary key,
  data text not null
);

-- ---------------------------------------------------------------------
-- Sud RIMu
-- ---------------------------------------------------------------------
create table if not exists public.rim_kalibrace (
  id uuid primary key default gen_random_uuid(),
  cas timestamptz not null default now(),
  objem numeric check (objem is null or objem between 0 and 200),
  podil numeric not null check (podil between 0 and 1),
  stupne numeric,
  poznamka text not null default '',
  zapsal uuid references public.osoba (id) on delete set null,
  zapsano timestamptz not null default now()
);

create table if not exists public.rim_michani (
  id uuid primary key default gen_random_uuid(),
  cas timestamptz not null default now(),
  koncentrat numeric not null check (koncentrat between 0 and 25),
  doliti numeric not null default 25 check (doliti between 0 and 200),
  poznamka text not null default '',
  zapsal uuid references public.osoba (id) on delete set null,
  zapsano timestamptz not null default now()
);

create or replace function public.rim_vlozeni() returns trigger
language plpgsql set search_path = '' as $$
begin
  if public.z_appky() then
    new.zapsal := auth.uid();
    new.zapsano := now();
    if new.cas is null or new.cas > now() + interval '5 minutes' or new.cas < now() - interval '7 days' then
      new.cas := now();
    end if;
  end if;
  return new;
end $$;
drop trigger if exists rim_kalibrace_vlozeni on public.rim_kalibrace;
create trigger rim_kalibrace_vlozeni before insert on public.rim_kalibrace for each row execute function public.rim_vlozeni();
drop trigger if exists rim_michani_vlozeni on public.rim_michani;
create trigger rim_michani_vlozeni before insert on public.rim_michani for each row execute function public.rim_vlozeni();

-- ---------------------------------------------------------------------
-- Tržby, náklady, banka, počítadla panelu (jen správce)
-- ---------------------------------------------------------------------
create table if not exists public.trzba (
  rok int not null check (rok between 2000 and 2100),
  mesic int not null check (mesic between 1 and 12),
  vstup jsonb not null default '{}',
  google_odeslano timestamptz,
  zmenil uuid references public.osoba (id) on delete set null,
  zmeneno timestamptz not null default now(),
  primary key (rok, mesic)
);

create table if not exists public.trzba_historie (
  id uuid primary key default gen_random_uuid(),
  rok int not null,
  mesic int not null,
  vstup jsonb not null,
  zmenil uuid,
  zmeneno timestamptz,
  nahrazeno timestamptz not null default now()
);
create index if not exists trzba_historie_mesic on public.trzba_historie (rok, mesic, nahrazeno desc);

-- Každá změna měsíce nechá předchozí verzi v historii a měsíc se musí znovu propsat do Google.
create or replace function public.trzba_zmena() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.vstup is not distinct from old.vstup then
      new.zmenil := old.zmenil;     -- jen značka „propsáno do Google“, obsah stejný
      new.zmeneno := old.zmeneno;
      return new;
    end if;
    insert into public.trzba_historie (rok, mesic, vstup, zmenil, zmeneno)
    values (old.rok, old.mesic, old.vstup, old.zmenil, old.zmeneno);
    new.google_odeslano := null;
  end if;
  if public.z_appky() then
    new.zmenil := auth.uid();
    new.zmeneno := now();
  end if;
  return new;
end $$;
drop trigger if exists trzba_zmena on public.trzba;
create trigger trzba_zmena before insert or update on public.trzba for each row execute function public.trzba_zmena();

create table if not exists public.naklad (
  id uuid primary key default gen_random_uuid(),
  rok int not null check (rok between 2000 and 2100),
  mesic int not null check (mesic between 1 and 12),
  datum date,
  druh text not null check (druh in ('obsluha', 'rezie', 'pokladnicky', 'mimoradne', 'vratky')),
  castka text not null check (castka ~ '^[0-9]{1,9}(\+[0-9]{1,9}){0,29}$'),
  popis text not null default '',
  komu text not null default '',
  ze_svych boolean not null default false,
  proplaceno date,
  zmenil uuid references public.osoba (id) on delete set null,
  zmeneno timestamptz not null default now(),
  check (proplaceno is null or ze_svych)
);
create index if not exists naklad_mesic on public.naklad (rok, mesic);

create table if not exists public.naklad_historie (
  id uuid primary key default gen_random_uuid(),
  naklad_id uuid not null,
  puvodni jsonb not null,
  smazano boolean not null default false,
  kdo uuid,
  kdy timestamptz not null default now()
);

create or replace function public.naklad_podpis() returns trigger
language plpgsql set search_path = '' as $$
begin
  if public.z_appky() then
    new.zmenil := auth.uid();
    new.zmeneno := now();
  end if;
  return new;
end $$;
drop trigger if exists naklad_podpis on public.naklad;
create trigger naklad_podpis before insert or update on public.naklad for each row execute function public.naklad_podpis();

create or replace function public.naklad_historie_zapis() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    insert into public.naklad_historie (naklad_id, puvodni, smazano, kdo)
    values (old.id, to_jsonb(old), tg_op = 'DELETE', auth.uid());
    update public.trzba set google_odeslano = null where rok = old.rok and mesic = old.mesic;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    update public.trzba set google_odeslano = null where rok = new.rok and mesic = new.mesic;
  end if;
  return null;
end $$;
drop trigger if exists naklad_historie on public.naklad;
create trigger naklad_historie after insert or update or delete on public.naklad
  for each row execute function public.naklad_historie_zapis();

create table if not exists public.banka_odvoz (
  id uuid primary key default gen_random_uuid(),
  datum date not null,
  castka bigint not null check (castka between 1 and 100000000),
  poznamka text not null default '',
  vycetka jsonb,
  zmenil uuid references public.osoba (id) on delete set null,
  zmeneno timestamptz not null default now()
);

create table if not exists public.panel_odecet (
  id uuid primary key default gen_random_uuid(),
  cas timestamptz not null,
  reset timestamptz,
  poznamka text not null default '',
  hodnoty jsonb not null check (jsonb_typeof(hodnoty) = 'object'),
  fotky text[] not null default '{}',
  zmenil uuid references public.osoba (id) on delete set null,
  zmeneno timestamptz not null default now()
);

-- Bot tržeb (30. 11. 2026): bot pošle screenshot obrazovky panelu, skript scripts/panel_bot.mjs ho přečte do Počítadel.
-- Schránka: co bot poslal a jak dopadlo čtení.
create table if not exists public.panel_bot (
  id uuid primary key default gen_random_uuid(),
  prijato timestamptz not null default now(),
  cas timestamptz not null default now(),          -- kdy obrazovka čísla ukazovala (pošle bot, jinak čas přijetí)
  obrazky text[] not null check (cardinality(obrazky) between 1 and 4),
  stav text not null default 'ceka' check (stav in ('ceka', 'precteno', 'zkontrolovat', 'chyba', 'zapsano')),
  vysledek jsonb,                                  -- přečtená čísla, nejistá místa a zprávy skriptu
  zprava text,
  pokusu int not null default 0,
  odecet_id uuid references public.panel_odecet (id) on delete set null,
  vyrizeno timestamptz
);
create index if not exists panel_bot_stav on public.panel_bot (stav, prijato);

-- Klíč bota: jen otisk (sha256). Pravidla žádná, takže přes appku ani API ho nikdo nepřečte; čte ho jen funkce panel-bot.
create table if not exists public.bot_klic (
  id text primary key check (id = 'panel'),
  hash text not null,
  vytvoreno timestamptz not null default now(),
  naposledy timestamptz
);
alter table public.bot_klic enable row level security;
revoke all on public.bot_klic from anon, authenticated;

-- Nový klíč (starý tím přestane platit). Ukáže se jen teď – v databázi zůstane jen otisk.
create or replace function public.novy_klic_bota() returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  k text;
begin
  if not public.je_spravce() then raise exception 'Klíč bota vytváří jen správce.'; end if;
  k := 'mkb_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into public.bot_klic (id, hash, vytvoreno, naposledy)
  values ('panel', encode(sha256(convert_to(k, 'UTF8')), 'hex'), now(), null)
  on conflict (id) do update set hash = excluded.hash, vytvoreno = excluded.vytvoreno, naposledy = null;
  return k;
end $$;

-- Stav pro správce: je klíč, kdy bot naposledy poslal obrázek, kolik čeká.
create or replace function public.stav_bota() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.je_spravce() then raise exception 'Stav bota vidí jen správce.'; end if;
  return jsonb_build_object(
    'klic', exists (select 1 from public.bot_klic k where k.id = 'panel'),
    'vytvoreno', (select k.vytvoreno from public.bot_klic k where k.id = 'panel'),
    'naposledy', (select k.naposledy from public.bot_klic k where k.id = 'panel'),
    'ceka', (select count(*) from public.panel_bot b where b.stav = 'ceka'),
    'ke_kontrole', (select count(*) from public.panel_bot b where b.stav in ('zkontrolovat', 'chyba')));
end $$;
revoke all on function public.novy_klic_bota(), public.stav_bota() from public, anon;
grant execute on function public.novy_klic_bota(), public.stav_bota() to authenticated;

-- Podpis změn (kdo a kdy naposledy změnil) u tabulek, které spravuje hlavně správce.
create or replace function public.podpis_zmeny() returns trigger
language plpgsql set search_path = '' as $$
begin
  if public.z_appky() then
    new := jsonb_populate_record(new, jsonb_build_object('zmenil', auth.uid(), 'zmeneno', now()));
  end if;
  return new;
end $$;

do $$
declare
  t text;
begin
  foreach t in array array['kontakt', 'dil', 'smena', 'banka_odvoz', 'panel_odecet'] loop
    execute format('drop trigger if exists %1$s_podpis on public.%1$s', t);
    execute format('create trigger %1$s_podpis before insert or update on public.%1$s
                    for each row execute function public.podpis_zmeny()', t);
  end loop;
end $$;

-- Akce v kalendáři: kdo ji založil, se nemění; mění ji zakladatel nebo správce.
create or replace function public.akce_podpis() returns trigger
language plpgsql set search_path = '' as $$
begin
  if public.z_appky() then
    if tg_op = 'INSERT' then
      new.zalozil := auth.uid();
      new.zalozeno := now();
    else
      new.zalozil := old.zalozil;
      new.zalozeno := old.zalozeno;
    end if;
    new.zmenil := auth.uid();
    new.zmeneno := now();
  end if;
  return new;
end $$;
drop trigger if exists akce_podpis on public.akce;
create trigger akce_podpis before insert or update on public.akce for each row execute function public.akce_podpis();

-- Import z Notionu jde pustit znovu: každý řádek z Notionu se zapíše jen jednou.
create unique index if not exists ukol_notion on public.ukol (notion_id) where notion_id is not null;
create unique index if not exists zaznam_notion on public.zaznam (notion_id) where notion_id is not null;
create unique index if not exists kontakt_notion on public.kontakt (notion_id) where notion_id is not null;
create unique index if not exists dil_notion on public.dil (notion_id) where notion_id is not null;
create unique index if not exists nakup_notion on public.nakup (notion_id) where notion_id is not null;

-- =====================================================================
-- Pravidla přístupu (Row Level Security)
-- =====================================================================
do $$
declare
  t text;
begin
  foreach t in array array[
    'osoba', 'osoba_sazba', 'misto', 'plan', 'rutina_polozka', 'nastaveni', 'odecet', 'ukol', 'zaznam', 'hlaseni',
    'rutina_zapis', 'rutina_den', 'dochazka', 'smena', 'akce', 'posyp', 'odstavka', 'kontakt', 'dil', 'sklad_pohyb',
    'nakup', 'navod', 'navod_foto', 'rim_kalibrace', 'rim_michani', 'trzba', 'trzba_historie', 'naklad',
    'naklad_historie', 'banka_odvoz', 'panel_odecet', 'zadost', 'panel_bot'
  ] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Pojistka nezávislá na pravidlech přístupu: nahlížející a člověk s prošlým přístupem nezapíše do žádné tabulky
-- (ani přes funkce databáze jako docházka nebo sklad) – i kdyby pravidla nebo je_clen() někdy přepsala starší verze
-- skriptu. Hlídá jen zápisy z appky (přihlášený); import, údržba a funkce sprava-lidi běží bez přihlášení.
-- Lidi (osoba) a žádosti nehlídá: tam zapisuje jen správce a funkce sprava-lidi, nahlížející si jen nastaví heslo.
create or replace function public.jen_cteni_hlidej() returns trigger
language plpgsql set search_path = '' as $$
declare
  o record;
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  select x.role, x.platnost_do into o from public.osoba x where x.id = auth.uid();
  if not found then return coalesce(new, old); end if;
  if o.role <> 'spravce' and o.platnost_do is not null and o.platnost_do <= now() then
    raise exception 'Tvůj přístup skončil – zapisovat nemůžeš.';
  end if;
  if o.role = 'nahled' then raise exception 'Máš jen nahlížecí přístup – zapisovat nemůžeš.'; end if;
  -- Brigádník: docházka, Denní rutina a nová závada, nic dalšího.
  if o.role = 'brigada' and not (tg_table_name in ('dochazka', 'rutina_zapis', 'rutina_den')
       or (tg_table_name = 'ukol' and tg_op = 'INSERT' and to_jsonb(new) ->> 'druh' = 'zavada'
           and not coalesce((to_jsonb(new) ->> 'od_zakaznika')::boolean, false))) then
    raise exception 'Na brigádě tohle zapsat nemůžeš.';
  end if;
  return coalesce(new, old);
end $$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'osoba_sazba', 'misto', 'plan', 'rutina_polozka', 'nastaveni', 'odecet', 'ukol', 'zaznam', 'hlaseni',
    'rutina_zapis', 'rutina_den', 'dochazka', 'smena', 'akce', 'posyp', 'odstavka', 'kontakt', 'dil', 'sklad_pohyb',
    'nakup', 'navod', 'navod_foto', 'rim_kalibrace', 'rim_michani', 'trzba', 'trzba_historie', 'naklad',
    'naklad_historie', 'banka_odvoz', 'panel_odecet', 'panel_bot'
  ] loop
    execute format('drop trigger if exists jen_cteni on public.%I', t);
    execute format('create trigger jen_cteni before insert or update or delete on public.%I for each row execute function public.jen_cteni_hlidej()', t);
  end loop;
end $$;

do $$
declare
  p record;
begin
  for p in select policyname, tablename from pg_policies where schemaname = 'public' loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

-- Lidé
create policy osoba_cte on public.osoba for select to authenticated using (id = auth.uid() or public.je_spravce());
create policy osoba_meni on public.osoba for update to authenticated using (public.je_spravce()) with check (public.je_spravce());
create policy sazba_spravce on public.osoba_sazba for all to authenticated using (public.je_spravce()) with check (public.je_spravce());
-- Žádosti o přístup: vyřizuje správce, žadatel vidí jen tu svou (appka mu ukáže „čeká na schválení“)
create policy zadost_spravce on public.zadost for all to authenticated using (public.je_spravce()) with check (public.je_spravce());
create policy zadost_vlastni on public.zadost for select to authenticated using (id = auth.uid());

-- Číselníky: čte každý ze směny i nahlížející, mění správce
create policy misto_cte on public.misto for select to authenticated using (public.je_ctenar());
create policy misto_meni on public.misto for all to authenticated using (public.je_spravce()) with check (public.je_spravce());
-- Brigádník vidí jen zelené činnosti (zvládne každý)
create policy plan_cte on public.plan for select to authenticated using (public.je_ctenar() and (not public.je_brigada() or narocnost = 'zelena'));
create policy plan_meni on public.plan for all to authenticated using (public.je_spravce()) with check (public.je_spravce());
create policy rutina_polozka_cte on public.rutina_polozka for select to authenticated using (public.je_ctenar());
create policy rutina_polozka_meni on public.rutina_polozka for all to authenticated using (public.je_spravce()) with check (public.je_spravce());
create policy nastaveni_cte on public.nastaveni for select to authenticated
  using (public.je_ctenar() and (klic not like 'spravce\_%' or public.je_spravce()));
create policy nastaveni_meni on public.nastaveni for all to authenticated using (public.je_spravce()) with check (public.je_spravce());

-- Motohodiny: zapíše každý ze směny, smaže správce
create policy odecet_cte on public.odecet for select to authenticated using (public.je_clen() or public.nahled_smi('servis') or public.je_brigada());
create policy odecet_vklada on public.odecet for insert to authenticated with check (public.je_clen());
create policy odecet_meni on public.odecet for update to authenticated using (public.je_clen()) with check (public.je_clen());
create policy odecet_maze on public.odecet for delete to authenticated using (public.je_spravce());

-- Servis
create policy ukol_cte on public.ukol for select to authenticated using (public.je_clen() or public.nahled_smi('servis') or public.je_brigada());
create policy ukol_vklada on public.ukol for insert to authenticated with check (public.je_clen() and not od_zakaznika);
create policy ukol_brigada_vklada on public.ukol for insert to authenticated
  with check (public.je_brigada() and not od_zakaznika and druh = 'zavada');
create policy ukol_meni on public.ukol for update to authenticated using (public.je_clen()) with check (public.je_clen());
create policy ukol_maze on public.ukol for delete to authenticated using (public.je_spravce());
create policy zaznam_cte on public.zaznam for select to authenticated using (public.je_clen() or public.nahled_smi('servis')
  or (public.je_brigada() and (plan_id is null or exists (select 1 from public.plan p where p.id = plan_id and p.narocnost = 'zelena'))));
create policy zaznam_vklada on public.zaznam for insert to authenticated with check (public.je_clen());
create policy zaznam_meni on public.zaznam for update to authenticated using (public.je_spravce()) with check (public.je_spravce());
create policy zaznam_maze on public.zaznam for delete to authenticated using (public.je_spravce());
create policy hlaseni_cte on public.hlaseni for select to authenticated using (public.je_spravce());

-- Denní rutina
create policy rutina_zapis_cte on public.rutina_zapis for select to authenticated using (public.je_pracuje() or public.nahled_smi('rutina'));
create policy rutina_zapis_vklada on public.rutina_zapis for insert to authenticated with check (public.je_pracuje());
create policy rutina_zapis_meni on public.rutina_zapis for update to authenticated using (public.je_pracuje()) with check (public.je_pracuje());
create policy rutina_zapis_maze on public.rutina_zapis for delete to authenticated using (public.je_pracuje());
create policy rutina_den_cte on public.rutina_den for select to authenticated using (public.je_pracuje() or public.nahled_smi('rutina'));
create policy rutina_den_vklada on public.rutina_den for insert to authenticated with check (public.je_pracuje());
create policy rutina_den_meni on public.rutina_den for update to authenticated using (public.je_pracuje()) with check (public.je_pracuje());

-- Docházka: zaměstnanec vidí jen svoje dnešní úseky a ten, který právě běží; zapisuje tlačítky (dochazka_akce)
create policy dochazka_cte on public.dochazka for select to authenticated using (
  public.je_spravce()
  or (osoba_id = auth.uid() and public.je_pracuje()
      and (den = public.dnes() or (odchod is null and prichod > now() - interval '8 hours'))));
create policy dochazka_spravce on public.dochazka for all to authenticated using (public.je_spravce()) with check (public.je_spravce());

-- Kalendář
create policy smena_cte on public.smena for select to authenticated using (public.je_clen() or public.nahled_smi('kalendar'));
create policy smena_meni on public.smena for all to authenticated using (public.je_spravce()) with check (public.je_spravce());
create policy akce_cte on public.akce for select to authenticated using (public.je_clen() or public.nahled_smi('kalendar'));
create policy akce_vklada on public.akce for insert to authenticated with check (public.je_clen());
create policy akce_meni on public.akce for update to authenticated
  using (public.je_spravce() or (public.je_clen() and zalozil = auth.uid())) with check (public.je_clen());
create policy akce_maze on public.akce for delete to authenticated
  using (public.je_spravce() or (public.je_clen() and zalozil = auth.uid()));

-- Posyp: zapíše každý, smaže vlastní do hodiny nebo správce
create policy posyp_cte on public.posyp for select to authenticated using (public.je_pracuje() or public.nahled_smi('rutina'));
create policy posyp_vklada on public.posyp for insert to authenticated with check (public.je_clen());
create policy posyp_maze on public.posyp for delete to authenticated
  using (public.je_spravce() or (public.je_clen() and zapsal = auth.uid() and zapsano > now() - interval '1 hour'));

-- Odstávky: vypne a zapne každý ze směny, smaže jen správce
create policy odstavka_cte on public.odstavka for select to authenticated using (public.je_pracuje() or public.nahled_smi('servis') or public.nahled_smi('provoz'));
create policy odstavka_vklada on public.odstavka for insert to authenticated with check (public.je_clen());
create policy odstavka_meni on public.odstavka for update to authenticated using (public.je_clen()) with check (public.je_clen());
create policy odstavka_maze on public.odstavka for delete to authenticated using (public.je_spravce());

-- Kontakty: telefony lidí z myčky (kategorie lide) vidí jen správce
create policy kontakt_cte on public.kontakt for select to authenticated
  using ((public.je_clen() or public.nahled_smi('navody')) and (kategorie <> 'lide' or public.je_spravce()));
create policy kontakt_meni on public.kontakt for all to authenticated using (public.je_spravce()) with check (public.je_spravce());

-- Sklad a nákup
create policy dil_cte on public.dil for select to authenticated using (public.je_clen() or public.nahled_smi('sklad'));
create policy dil_meni on public.dil for all to authenticated using (public.je_spravce()) with check (public.je_spravce());
create policy sklad_pohyb_cte on public.sklad_pohyb for select to authenticated using (public.je_clen() or public.nahled_smi('sklad'));
create policy nakup_cte on public.nakup for select to authenticated using (public.je_clen() or public.nahled_smi('sklad'));
create policy nakup_vklada on public.nakup for insert to authenticated with check (public.je_clen());
create policy nakup_meni on public.nakup for update to authenticated using (public.je_clen()) with check (public.je_clen());
create policy nakup_maze on public.nakup for delete to authenticated using (public.je_spravce());

-- Návody
create policy navod_cte on public.navod for select to authenticated using (public.je_clen() or public.nahled_smi('navody'));
create policy navod_meni on public.navod for all to authenticated using (public.je_spravce()) with check (public.je_spravce());
create policy navod_foto_cte on public.navod_foto for select to authenticated using (public.je_clen() or public.nahled_smi('navody'));
create policy navod_foto_meni on public.navod_foto for all to authenticated using (public.je_spravce()) with check (public.je_spravce());

-- Sud RIMu: zapíše každý, smaže vlastní do 24 hodin nebo správce
create policy rim_kalibrace_cte on public.rim_kalibrace for select to authenticated using (public.je_clen() or public.nahled_smi('rutina'));
create policy rim_kalibrace_vklada on public.rim_kalibrace for insert to authenticated with check (public.je_clen());
create policy rim_kalibrace_maze on public.rim_kalibrace for delete to authenticated
  using (public.je_spravce() or (public.je_clen() and zapsal = auth.uid() and zapsano > now() - interval '24 hours'));
create policy rim_michani_cte on public.rim_michani for select to authenticated using (public.je_clen() or public.nahled_smi('rutina'));
create policy rim_michani_vklada on public.rim_michani for insert to authenticated with check (public.je_clen());
create policy rim_michani_maze on public.rim_michani for delete to authenticated
  using (public.je_spravce() or (public.je_clen() and zapsal = auth.uid() and zapsano > now() - interval '24 hours'));

-- Peníze: jen správce
create policy trzba_spravce on public.trzba for all to authenticated using (public.je_spravce()) with check (public.je_spravce());
create policy trzba_historie_spravce on public.trzba_historie for select to authenticated using (public.je_spravce());
create policy naklad_spravce on public.naklad for all to authenticated using (public.je_spravce()) with check (public.je_spravce());
create policy naklad_historie_spravce on public.naklad_historie for select to authenticated using (public.je_spravce());
create policy banka_spravce on public.banka_odvoz for all to authenticated using (public.je_spravce()) with check (public.je_spravce());
create policy panel_spravce on public.panel_odecet for all to authenticated using (public.je_spravce()) with check (public.je_spravce());
create policy panel_bot_spravce on public.panel_bot for all to authenticated using (public.je_spravce()) with check (public.je_spravce());
-- Nahlížející s oblastí „trzby“ (třeba spolumajitel) peníze jen čte
create policy trzba_nahled on public.trzba for select to authenticated using (public.nahled_smi('trzby'));
create policy trzba_historie_nahled on public.trzba_historie for select to authenticated using (public.nahled_smi('trzby'));
create policy naklad_nahled on public.naklad for select to authenticated using (public.nahled_smi('trzby'));
create policy naklad_historie_nahled on public.naklad_historie for select to authenticated using (public.nahled_smi('trzby'));
create policy banka_nahled on public.banka_odvoz for select to authenticated using (public.nahled_smi('trzby'));
create policy panel_nahled on public.panel_odecet for select to authenticated using (public.nahled_smi('trzby'));
create policy panel_bot_nahled on public.panel_bot for select to authenticated using (public.nahled_smi('trzby'));

-- =====================================================================
-- Oprávnění k funkcím: veřejný klíč smí jen nahlásit závadu, zbytek jen přihlášení
-- =====================================================================
revoke execute on all functions in schema public from public, anon;
grant execute on function public.nahlasit_zavadu(text, text, text, text) to anon, authenticated;
-- Přihlášení: funkce appky a pomocné funkce, které volají pravidla a triggery v jejich jménu.
grant execute on function
  public.lide(), public.heslo_nastaveno(), public.dochazka_akce(text, timestamptz), public.dochazka_duvod(text),
  public.dochazka_limit_dnes(), public.sklad_pohyb(uuid, numeric, text, uuid), public.je_clen(), public.je_spravce(),
  public.je_ctenar(), public.nahled_smi(text), public.je_brigada(), public.je_pracuje(),
  public.dnes(), public.z_appky(), public.primy_zapis(), public.mth_k_datu(text, date), public.tempo_mth(text),
  public.mth_zaznamu(text, text[], date), public.rutina_spocitej(public.rutina_den),
  public.smi_narocnost(uuid, text)
  to authenticated;

-- Tabulky: přímý přístup jen přihlášeným (pravidla výše); veřejný klíč nevidí nic.
revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;

-- Funkce triggerů se volají jen samy při zápisu (spuštění triggeru oprávnění nepotřebuje), přímo přes API je nevolá nikdo.
do $$
declare
  f record;
begin
  for f in select p.oid::regprocedure as fn from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prorettype = 'trigger'::regtype loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.fn);
  end loop;
end $$;
