-- Nahlížecí a dočasné přístupy (30. 11. 2026, Michal): univerzální tlačítko „Požádat o přístup“, správce žádost
-- schválí s rolí, oblastmi a platností. Nahlížející (role nahled) jen čte vybrané oblasti a jen do platnost_do,
-- nezapíše nic: členem týmu (je_clen) je jen zaměstnanec nebo správce, a na je_clen stojí všechny zápisy
-- i funkce databáze (docházka, sklad). Stejné změny jsou v 001_schema.sql a 003_storage.sql pro novou instalaci;
-- tenhle skript je doplní do běžící databáze a jde pustit znovu.

-- Lidé: role nahled, oblasti a platnost
alter table public.osoba drop constraint if exists osoba_role_check;
alter table public.osoba add constraint osoba_role_check check (role in ('spravce', 'zamestnanec', 'nahled', 'brigada'));
alter table public.osoba add column if not exists oblasti text[] not null default '{}';
alter table public.osoba add column if not exists platnost_do timestamptz;
alter table public.osoba drop constraint if exists osoba_oblasti_check;
alter table public.osoba add constraint osoba_oblasti_check
  check (oblasti <@ array['servis', 'provoz', 'rutina', 'kalendar', 'sklad', 'navody', 'trzby']::text[]);

create or replace function public.je_clen() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.osoba o where o.id = auth.uid() and o.aktivni
    and o.role in ('spravce', 'zamestnanec') and (o.role = 'spravce' or o.platnost_do is null or o.platnost_do > now()))
$$;

create or replace function public.nahled_smi(p_oblast text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.osoba o where o.id = auth.uid() and o.aktivni and o.role = 'nahled'
    and (o.platnost_do is null or o.platnost_do > now()) and p_oblast = any (o.oblasti))
$$;

create or replace function public.je_ctenar() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.je_clen() or exists (select 1 from public.osoba o where o.id = auth.uid() and o.aktivni
    and o.role = 'nahled' and (o.platnost_do is null or o.platnost_do > now()) and cardinality(o.oblasti) > 0)
$$;

revoke execute on function public.je_ctenar(), public.nahled_smi(text) from public, anon;
grant execute on function public.je_ctenar(), public.nahled_smi(text) to authenticated;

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

create or replace function public.lide()
returns table (id uuid, jmeno text, role text, aktivni boolean, opravneni text)
language sql stable security definer set search_path = '' as $$
  select o.id, o.jmeno, o.role, o.aktivni, o.opravneni from public.osoba o
  where public.je_ctenar()
  order by o.jmeno
$$;

-- Pojistka nezávislá na pravidlech přístupu: nahlížející a člověk s prošlým přístupem nezapíše do žádné tabulky
-- (ani přes funkce databáze jako docházka nebo sklad) – i kdyby pravidla nebo je_clen() někdy přepsala starší verze
-- skriptu. Hlídá jen zápisy z appky (přihlášený); import, údržba a funkce sprava-lidi běží bez přihlášení.
-- Lidi (osoba) a žádosti nehlídá: tam zapisuje jen správce a funkce sprava-lidi, nahlížející si jen nastaví heslo.
create or replace function public.jen_cteni_hlidej() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is not null and exists (select 1 from public.osoba o where o.id = auth.uid()
       and (o.role = 'nahled' or (o.role <> 'spravce' and o.platnost_do is not null and o.platnost_do <= now()))) then
    raise exception 'Máš jen nahlížecí přístup – zapisovat nemůžeš.';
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
    'naklad_historie', 'banka_odvoz', 'panel_odecet'
  ] loop
    execute format('drop trigger if exists jen_cteni on public.%I', t);
    execute format('create trigger jen_cteni before insert or update or delete on public.%I for each row execute function public.jen_cteni_hlidej()', t);
  end loop;
end $$;
revoke execute on function public.jen_cteni_hlidej() from public, anon, authenticated;

-- Žádosti o přístup
create table if not exists public.zadost (
  id uuid primary key references auth.users (id) on delete cascade,
  jmeno text not null check (length(trim(jmeno)) between 1 and 60),
  email text not null,
  poznamka text check (poznamka is null or length(poznamka) <= 300),
  vytvoreno timestamptz not null default now()
);
alter table public.zadost enable row level security;
revoke all on public.zadost from anon;
grant select, insert, update, delete on public.zadost to authenticated;
drop policy if exists zadost_spravce on public.zadost;
drop policy if exists zadost_vlastni on public.zadost;
create policy zadost_spravce on public.zadost for all to authenticated using (public.je_spravce()) with check (public.je_spravce());
create policy zadost_vlastni on public.zadost for select to authenticated using (id = auth.uid());

-- Čtení: základ appky pro každého čtenáře, ostatní tabulky podle oblastí nahlížejícího
do $$
declare
  p record;
begin
  for p in select * from (values
    ('misto', 'public.je_ctenar()'),
    ('plan', 'public.je_ctenar()'),
    ('rutina_polozka', 'public.je_ctenar()'),
    ('odecet', 'public.je_clen() or public.nahled_smi(''servis'')'),
    ('ukol', 'public.je_clen() or public.nahled_smi(''servis'')'),
    ('zaznam', 'public.je_clen() or public.nahled_smi(''servis'')'),
    ('rutina_zapis', 'public.je_clen() or public.nahled_smi(''rutina'')'),
    ('rutina_den', 'public.je_clen() or public.nahled_smi(''rutina'')'),
    ('smena', 'public.je_clen() or public.nahled_smi(''kalendar'')'),
    ('akce', 'public.je_clen() or public.nahled_smi(''kalendar'')'),
    ('posyp', 'public.je_clen() or public.nahled_smi(''rutina'')'),
    ('odstavka', 'public.je_clen() or public.nahled_smi(''servis'') or public.nahled_smi(''provoz'')'),
    ('dil', 'public.je_clen() or public.nahled_smi(''sklad'')'),
    ('sklad_pohyb', 'public.je_clen() or public.nahled_smi(''sklad'')'),
    ('nakup', 'public.je_clen() or public.nahled_smi(''sklad'')'),
    ('navod', 'public.je_clen() or public.nahled_smi(''navody'')'),
    ('navod_foto', 'public.je_clen() or public.nahled_smi(''navody'')'),
    ('rim_kalibrace', 'public.je_clen() or public.nahled_smi(''rutina'')'),
    ('rim_michani', 'public.je_clen() or public.nahled_smi(''rutina'')')
  ) as t(tabulka, podminka) loop
    execute format('drop policy if exists %I on public.%I', p.tabulka || '_cte', p.tabulka);
    execute format('create policy %I on public.%I for select to authenticated using (%s)', p.tabulka || '_cte', p.tabulka, p.podminka);
  end loop;
end $$;

drop policy if exists nastaveni_cte on public.nastaveni;
create policy nastaveni_cte on public.nastaveni for select to authenticated
  using (public.je_ctenar() and (klic not like 'spravce\_%' or public.je_spravce()));
drop policy if exists kontakt_cte on public.kontakt;
create policy kontakt_cte on public.kontakt for select to authenticated
  using ((public.je_clen() or public.nahled_smi('navody')) and (kategorie <> 'lide' or public.je_spravce()));

-- Peníze: nahlížející s oblastí „trzby“ jen čte
do $$
declare
  p record;
begin
  for p in select * from (values
    ('trzba_nahled', 'trzba'), ('trzba_historie_nahled', 'trzba_historie'), ('naklad_nahled', 'naklad'),
    ('naklad_historie_nahled', 'naklad_historie'), ('banka_nahled', 'banka_odvoz'), ('panel_nahled', 'panel_odecet')
  ) as t(nazev, tabulka) loop
    execute format('drop policy if exists %I on public.%I', p.nazev, p.tabulka);
    execute format('create policy %I on public.%I for select to authenticated using (public.nahled_smi(''trzby''))', p.nazev, p.tabulka);
  end loop;
end $$;

-- Fotky: nahlížející jako zaměstnanec, fotky panelu (složka spravce) jen s oblastí „trzby“
drop policy if exists fotky_cte on storage.objects;
create policy fotky_cte on storage.objects for select to authenticated using (
  bucket_id = 'fotky' and public.je_ctenar()
  and (coalesce((storage.foldername(name))[1], '') <> 'spravce' or public.je_spravce() or public.nahled_smi('trzby')));
