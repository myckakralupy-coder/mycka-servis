-- Úpravy docházky se záznamem změn (Michal 2. 12. 2026: „Dodělej možnost editování docházky se záznamem změn
-- a ať se změnu dozvím já“).
-- • Kdo docházku ťuká (zaměstnanec, brigádník), si sám opraví svoje úseky z posledních 7 dní: upraví čas, doplní
--   zapomenutý odchod, přidá zapomenutý úsek nebo smaže omylem ťuknutý. Vždycky s důvodem; vyplacený úsek ne.
--   Správce opraví cokoli (důvod nepovinný). Opravy jdou funkcemi dochazka_uprav, dochazka_pridej a dochazka_smaz.
-- • Každá ruční změna časů (i správcova a i přímý zápis ze starší verze appky) se zapíše do dochazka_zmena:
--   čí úsek, kdo a kdy ho změnil, co bylo předtím a potom a proč. Tlačítka PŘÍCHOD/ODCHOD se nezapisují.
-- • Změny, které neudělal správce, čekají, až je správce v appce vezme na vědomí (videno). Appka je ukáže na Dnes,
--   vyskakovacím oknem a odznakem u Docházky (dochazka_zmeny_videno je potvrdí).
-- • Zaměstnanec vidí svoje úseky za posledních 7 dní (jen časy; hodiny a výplatu dál vidí jen správce).
-- Skript jde pustit znovu.

create table if not exists public.dochazka_zmena (
  id uuid primary key default gen_random_uuid(),
  usek_id uuid not null,                                                   -- úsek docházky (smazaný už neexistuje)
  osoba_id uuid not null references public.osoba (id) on delete cascade,   -- čí docházka
  kdo uuid references public.osoba (id) on delete set null,                -- kdo ji změnil
  kdy timestamptz not null default now(),
  akce text not null check (akce in ('pridano', 'upraveno', 'smazano')),
  puvodne jsonb,                                                           -- {prichod, odchod} před změnou
  nove jsonb,                                                              -- {prichod, odchod} po změně
  duvod text check (duvod is null or length(duvod) <= 300),
  videno timestamptz,                                                      -- kdy to správce vzal na vědomí
  videl uuid references public.osoba (id) on delete set null
);
create index if not exists dochazka_zmena_osoba on public.dochazka_zmena (osoba_id, kdy desc);
create index if not exists dochazka_zmena_usek on public.dochazka_zmena (usek_id);
create index if not exists dochazka_zmena_nevidene on public.dochazka_zmena (kdy desc) where videno is null;

alter table public.dochazka_zmena enable row level security;
drop policy if exists dochazka_zmena_cte on public.dochazka_zmena;
create policy dochazka_zmena_cte on public.dochazka_zmena for select to authenticated using (
  public.je_spravce() or (osoba_id = auth.uid() and public.je_pracuje()));
revoke all on public.dochazka_zmena from anon;
revoke insert, update, delete, truncate on public.dochazka_zmena from authenticated;
grant select on public.dochazka_zmena to authenticated;

-- Je tenhle zápis do docházky ruční změna? Přímý zápis z appky (správce), nebo oprava přes funkce níž (ty si to
-- poznamenají v nastavení transakce). Tlačítka PŘÍCHOD/ODCHOD (dochazka_akce) ruční změna nejsou.
create or replace function public.dochazka_rucne() returns boolean
language sql stable set search_path = '' as $$
  select public.primy_zapis() or coalesce(current_setting('mycka.dochazka_rucne', true), '') = '1'
$$;
revoke all on function public.dochazka_rucne() from public, anon;
grant execute on function public.dochazka_rucne() to authenticated;   -- volá ji kontrola úseku i při přímém zápisu

-- Kontrola úseku – stejná jako v 001, jen ruční změnu pozná i u oprav přes funkce.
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
  -- ruční změna časů se označí (tlačítka PŘÍCHOD/ODCHOD jdou přes funkci dochazka_akce)
  if public.dochazka_rucne() then
    if tg_op = 'INSERT' then
      new.rucne_upraveno := true;
    elsif new.prichod is distinct from old.prichod or new.odchod is distinct from old.odchod then
      new.rucne_upraveno := true;
    end if;
  end if;
  return new;
end $$;

-- Přímý zápis z appky (správce, i starší verze appky) si poznamená, že jde o ruční změnu – zápis změny níž
-- běží pod vlastníkem a sám by to už nepoznal.
create or replace function public.dochazka_rucne_znacka() returns trigger
language plpgsql set search_path = '' as $$
begin
  if public.primy_zapis() then perform set_config('mycka.dochazka_rucne', '1', true); end if;
  return coalesce(new, old);
end $$;
drop trigger if exists dochazka_0_rucne on public.dochazka;
create trigger dochazka_0_rucne before insert or update or delete on public.dochazka
  for each row execute function public.dochazka_rucne_znacka();

-- Zápis změny do záznamu. Změny od správce jsou rovnou „viděné“, ostatní čekají na správce.
create or replace function public.dochazka_zmena_zapis() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  ja uuid := auth.uid();
  spravce boolean;
  v_akce text;
  v_usek uuid;
  v_osoba uuid;
  pred jsonb;
  po jsonb;
begin
  if coalesce(current_setting('mycka.dochazka_rucne', true), '') <> '1' then return null; end if;
  if tg_op = 'INSERT' then
    v_akce := 'pridano'; v_usek := new.id; v_osoba := new.osoba_id;
    po := jsonb_build_object('prichod', new.prichod, 'odchod', new.odchod);
  elsif tg_op = 'UPDATE' then
    if new.prichod is not distinct from old.prichod and new.odchod is not distinct from old.odchod then return null; end if;
    v_akce := 'upraveno'; v_usek := new.id; v_osoba := new.osoba_id;
    pred := jsonb_build_object('prichod', old.prichod, 'odchod', old.odchod);
    po := jsonb_build_object('prichod', new.prichod, 'odchod', new.odchod);
  else
    v_akce := 'smazano'; v_usek := old.id; v_osoba := old.osoba_id;
    pred := jsonb_build_object('prichod', old.prichod, 'odchod', old.odchod);
  end if;
  if not exists (select 1 from public.osoba o where o.id = v_osoba) then return null; end if;   -- maže se celý člověk
  spravce := ja is not null and exists (select 1 from public.osoba o where o.id = ja and o.role = 'spravce');
  insert into public.dochazka_zmena (usek_id, osoba_id, kdo, akce, puvodne, nove, duvod, videno, videl)
  values (v_usek, v_osoba, ja, v_akce, pred, po,
          nullif(left(trim(coalesce(current_setting('mycka.dochazka_duvod', true), '')), 300), ''),
          case when spravce or ja is null then now() end, case when spravce then ja end);
  return null;
end $$;
drop trigger if exists dochazka_zmena_zapis on public.dochazka;
create trigger dochazka_zmena_zapis after insert or update or delete on public.dochazka
  for each row execute function public.dochazka_zmena_zapis();
revoke all on function public.dochazka_zmena_zapis() from public, anon, authenticated;
revoke all on function public.dochazka_rucne_znacka() from public, anon, authenticated;

-- Kdo smí opravu udělat. Správce cokoli; ostatní jen svůj nevyplacený úsek z posledních 7 dní a s důvodem.
-- Vrací uklizený důvod.
create or replace function public.dochazka_hlidej_opravu(p_osoba uuid, p_vyplaceno boolean, p_casy timestamptz[], p_duvod text)
returns text
language plpgsql stable set search_path = '' as $$
declare
  d text := nullif(left(trim(regexp_replace(coalesce(p_duvod, ''), '\s+', ' ', 'g')), 300), '');
begin
  if not public.je_pracuje() then raise exception 'Na tohle nemáš oprávnění.'; end if;
  if public.je_spravce() then return d; end if;
  if p_osoba is distinct from auth.uid() then raise exception 'Opravit jde jen vlastní docházka.'; end if;
  if p_vyplaceno then raise exception 'Tenhle úsek už je vyplacený. Opravu udělá Michal.'; end if;
  if exists (select 1 from unnest(p_casy) c where c is not null and c < ((public.dnes() - 7)::timestamp at time zone 'Europe/Prague')) then
    raise exception 'Opravit jde jen posledních 7 dní. Starší opravu udělá Michal.';
  end if;
  if d is null or length(d) < 3 then raise exception 'Napiš, proč docházku opravuješ. Michal to uvidí.'; end if;
  return d;
end $$;
revoke all on function public.dochazka_hlidej_opravu(uuid, boolean, timestamptz[], text) from public, anon, authenticated;

create or replace function public.dochazka_uprav(usek uuid, prichod_cas timestamptz, odchod_cas timestamptz, duvod text default null)
returns public.dochazka
language plpgsql volatile security definer set search_path = '' as $$
declare
  u public.dochazka;
  d text;
  vysledek public.dochazka;
begin
  if not public.je_pracuje() then raise exception 'Na tohle nemáš oprávnění.'; end if;
  select * into u from public.dochazka x where x.id = usek;
  if u.id is null or not (public.je_spravce() or u.osoba_id = auth.uid()) then raise exception 'Úsek docházky se nenašel.'; end if;
  if prichod_cas is null then raise exception 'Chybí čas příchodu.'; end if;
  if not public.je_spravce() and u.odchod is not null and odchod_cas is null then raise exception 'Vyplň čas odchodu.'; end if;
  d := public.dochazka_hlidej_opravu(u.osoba_id, u.vyplaceno, array[u.prichod, prichod_cas, odchod_cas], duvod);
  perform set_config('mycka.dochazka_rucne', '1', true);
  perform set_config('mycka.dochazka_duvod', coalesce(d, ''), true);
  update public.dochazka x set prichod = prichod_cas, odchod = odchod_cas where x.id = usek returning * into vysledek;
  return vysledek;
end $$;

create or replace function public.dochazka_pridej(prichod_cas timestamptz, odchod_cas timestamptz, duvod text default null, osoba uuid default null)
returns public.dochazka
language plpgsql volatile security definer set search_path = '' as $$
declare
  komu uuid := auth.uid();
  d text;
  vysledek public.dochazka;
begin
  if not public.je_pracuje() then raise exception 'Na tohle nemáš oprávnění.'; end if;
  if public.je_spravce() and osoba is not null then komu := osoba; end if;   -- ostatní přidávají jen sobě
  if prichod_cas is null then raise exception 'Chybí čas příchodu.'; end if;
  if not public.je_spravce() and odchod_cas is null then
    raise exception 'Vyplň čas odchodu. Když jsi teď v práci, ťukni PŘÍCHOD.';
  end if;
  d := public.dochazka_hlidej_opravu(komu, false, array[prichod_cas, odchod_cas], duvod);
  perform set_config('mycka.dochazka_rucne', '1', true);
  perform set_config('mycka.dochazka_duvod', coalesce(d, ''), true);
  insert into public.dochazka (osoba_id, den, prichod, odchod)
  values (komu, (prichod_cas at time zone 'Europe/Prague')::date, prichod_cas, odchod_cas)
  returning * into vysledek;
  return vysledek;
end $$;

create or replace function public.dochazka_smaz(usek uuid, duvod text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  u public.dochazka;
  d text;
begin
  if not public.je_pracuje() then raise exception 'Na tohle nemáš oprávnění.'; end if;
  select * into u from public.dochazka x where x.id = usek;
  if u.id is null or not (public.je_spravce() or u.osoba_id = auth.uid()) then raise exception 'Úsek docházky se nenašel.'; end if;
  d := public.dochazka_hlidej_opravu(u.osoba_id, u.vyplaceno, array[u.prichod], duvod);
  perform set_config('mycka.dochazka_rucne', '1', true);
  perform set_config('mycka.dochazka_duvod', coalesce(d, ''), true);
  delete from public.dochazka x where x.id = usek;
  return jsonb_build_object('ok', true);
end $$;

-- Správce vezme změny na vědomí (zmizí z Dnes a odznaku).
create or replace function public.dochazka_zmeny_videno(ids uuid[]) returns int
language plpgsql volatile security definer set search_path = '' as $$
declare
  n int;
begin
  if not public.je_spravce() then raise exception 'Změny docházky bere na vědomí správce.'; end if;
  update public.dochazka_zmena z set videno = now(), videl = auth.uid()
   where z.id = any (coalesce(ids, '{}')) and z.videno is null;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.dochazka_uprav(uuid, timestamptz, timestamptz, text) from public, anon;
revoke all on function public.dochazka_pridej(timestamptz, timestamptz, text, uuid) from public, anon;
revoke all on function public.dochazka_smaz(uuid, text) from public, anon;
revoke all on function public.dochazka_zmeny_videno(uuid[]) from public, anon;
grant execute on function public.dochazka_uprav(uuid, timestamptz, timestamptz, text) to authenticated;
grant execute on function public.dochazka_pridej(timestamptz, timestamptz, text, uuid) to authenticated;
grant execute on function public.dochazka_smaz(uuid, text) to authenticated;
grant execute on function public.dochazka_zmeny_videno(uuid[]) to authenticated;

-- Zaměstnanec a brigádník vidí svoje úseky za posledních 7 dní (aby si je mohli opravit) a ten, který právě běží.
drop policy if exists dochazka_cte on public.dochazka;
create policy dochazka_cte on public.dochazka for select to authenticated using (
  public.je_spravce()
  or (osoba_id = auth.uid() and public.je_pracuje()
      and (den >= public.dnes() - 7 or (odchod is null and prichod > now() - interval '8 hours'))));
