-- Výplata pro každého a zálohy s datem; správce vidí a spravuje docházku všech (Michal 5. 12. 2026: „dodělej u výplat
-- i viditelný součet financí za své účtovací období, ať to každý vidí, i s možností dopsat tam zálohy s datumem,
-- a mně dodělej, ať já vidím všechny docházky a můžu je spravovat přehledně“).
-- • Kdo chodí do práce (zaměstnanec, brigádník i správce), vidí svou výplatu za své výplatní období (týden nebo měsíc
--   podle Správy → Lidé): odpracované hodiny, sazbu, mzdu, zálohy a kolik zbývá k výplatě. Proto vidí svou sazbu
--   a svoje úseky docházky od začátku minulého měsíce (opravit si je smí dál jen za posledních 7 dní, db/018).
--   Cizí docházku, sazby ani zálohy nevidí.
-- • Zálohy na výplatu (vyplata_zaloha): komu, kolik, kdy (datum) a poznámka. Zaměstnanec a brigádník si zálohu zapíše
--   jen sám sobě a s datem nejvýš 7 dní zpátky; svou zálohu opraví nebo smaže do 24 hodin od zápisu, dokud není
--   vyplacená. Správce zapíše, opraví a smaže cokoli. Kdo a kdy zálohu zapsal a změnil, doplní databáze.
-- • Vyplaceno: správce označí celé výplatní období člověka (úseky docházky i zálohy) najednou (vyplata_vyplaceno).
-- • Zálohy zapsané dřív u úseku docházky (dochazka.zaloha_kc) se převedou do vyplata_zaloha (datum = den úseku);
--   stejně se převede záloha, kterou by ještě zapsala starší verze appky.
-- Skript jde pustit znovu.

create table if not exists public.vyplata_zaloha (
  id uuid primary key default gen_random_uuid(),
  osoba_id uuid not null references public.osoba (id) on delete cascade,   -- komu záloha patří
  den date not null,                                                       -- kdy ji dostal (určí výplatní období)
  castka numeric(10, 2) not null check (castka > 0 and castka <= 1000000),
  poznamka text check (poznamka is null or length(poznamka) <= 200),
  vyplaceno boolean not null default false,                                -- výplatní období už je vyplacené
  zapsal uuid references public.osoba (id) on delete set null,
  zapsano timestamptz not null default now(),
  zmenil uuid references public.osoba (id) on delete set null,
  zmeneno timestamptz
);
create index if not exists vyplata_zaloha_osoba on public.vyplata_zaloha (osoba_id, den desc);
create index if not exists vyplata_zaloha_den on public.vyplata_zaloha (den);

-- Hlídání zápisů z appky (import, obnova a převod starších záloh běží bez přihlášení a projdou):
-- podpis kdo a kdy, uklizená poznámka, datum ne do budoucna; ostatní než správce jen sobě, nejvýš 7 dní zpátky,
-- a vlastní zálohu opraví nebo smažou jen do 24 hodin a jen nevyplacenou.
create or replace function public.vyplata_zaloha_hlidej() returns trigger
language plpgsql set search_path = '' as $$
declare
  ja uuid := auth.uid();
  spravce boolean;
begin
  if ja is null then return coalesce(new, old); end if;
  spravce := public.je_spravce();
  if tg_op <> 'INSERT' and not spravce then
    if old.osoba_id is distinct from ja or old.zapsal is distinct from ja then
      raise exception 'Tuhle zálohu může změnit jen Michal.';
    end if;
    if old.vyplaceno then raise exception 'Záloha už je vyplacená. Změnu udělá Michal.'; end if;
    if old.zapsano < now() - interval '24 hours' then
      raise exception 'Zálohu jde opravit nebo smazat jen do 24 hodin od zápisu. Pak už jen Michal.';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  new.poznamka := nullif(left(btrim(regexp_replace(coalesce(new.poznamka, ''), '\s+', ' ', 'g')), 200), '');
  if tg_op = 'INSERT' then
    new.zapsal := ja;
    new.zapsano := now();
    new.zmenil := null;
    new.zmeneno := null;
  else
    new.id := old.id;
    new.zapsal := old.zapsal;
    new.zapsano := old.zapsano;
    if (new.osoba_id, new.den, new.castka, new.poznamka) is distinct from (old.osoba_id, old.den, old.castka, old.poznamka) then
      new.zmenil := ja;
      new.zmeneno := now();
    else
      new.zmenil := old.zmenil;     -- jen vyplaceno (označí správce) není změna zálohy
      new.zmeneno := old.zmeneno;
    end if;
  end if;
  if new.den > public.dnes() then raise exception 'Datum zálohy nemůže být v budoucnosti.'; end if;
  if not spravce then
    if new.osoba_id is distinct from ja then raise exception 'Zálohu si zapíšeš jen sobě.'; end if;
    if new.vyplaceno then raise exception 'Vyplacení označí Michal.'; end if;
    if new.den < public.dnes() - 7 then
      raise exception 'Zálohu zapíšeš nejvýš 7 dní zpátky. Starší zapíše Michal.';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists vyplata_zaloha_hlidej on public.vyplata_zaloha;
create trigger vyplata_zaloha_hlidej before insert or update or delete on public.vyplata_zaloha
  for each row execute function public.vyplata_zaloha_hlidej();
revoke all on function public.vyplata_zaloha_hlidej() from public, anon, authenticated;

-- Kdo zálohy vidí a zapisuje: správce všechny, ostatní (kdo chodí do práce) jen svoje. Nahlížející ani člověk
-- s prošlým přístupem nic. Opravit a smazat jde jen vlastní zálohu, kterou člověk sám zapsal (24 hodin a nevyplacenou
-- hlídá vyplata_zaloha_hlidej, ať appka řekne proč).
alter table public.vyplata_zaloha enable row level security;
drop policy if exists vyplata_zaloha_cte on public.vyplata_zaloha;
create policy vyplata_zaloha_cte on public.vyplata_zaloha for select to authenticated
  using (public.je_spravce() or (osoba_id = auth.uid() and public.je_pracuje()));
drop policy if exists vyplata_zaloha_vklada on public.vyplata_zaloha;
create policy vyplata_zaloha_vklada on public.vyplata_zaloha for insert to authenticated
  with check (public.je_spravce() or (osoba_id = auth.uid() and public.je_pracuje()));
drop policy if exists vyplata_zaloha_meni on public.vyplata_zaloha;
create policy vyplata_zaloha_meni on public.vyplata_zaloha for update to authenticated
  using (public.je_spravce() or (osoba_id = auth.uid() and zapsal = auth.uid() and public.je_pracuje()))
  with check (public.je_spravce() or (osoba_id = auth.uid() and public.je_pracuje()));
drop policy if exists vyplata_zaloha_maze on public.vyplata_zaloha;
create policy vyplata_zaloha_maze on public.vyplata_zaloha for delete to authenticated
  using (public.je_spravce() or (osoba_id = auth.uid() and zapsal = auth.uid() and public.je_pracuje()));
revoke all on public.vyplata_zaloha from anon;
grant select, insert, update, delete on public.vyplata_zaloha to authenticated;

-- Vyplaceno / zrušit vyplaceno za celé výplatní období člověka: úseky docházky i zálohy najednou (jen správce).
create or replace function public.vyplata_vyplaceno(p_osoba uuid, p_od date, p_do date, p_vyplaceno boolean default true)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v boolean := coalesce(p_vyplaceno, true);
  n_useku int;
  n_zaloh int;
begin
  if not public.je_spravce() then raise exception 'Vyplacení označuje jen správce.'; end if;
  if p_osoba is null or p_od is null or p_do is null or p_do < p_od then
    raise exception 'Chybí člověk nebo výplatní období.';
  end if;
  if p_do - p_od > 31 then raise exception 'Výplatní období je nejvýš měsíc.'; end if;
  update public.dochazka d set vyplaceno = v
   where d.osoba_id = p_osoba and d.den between p_od and p_do and d.vyplaceno is distinct from v;
  get diagnostics n_useku = row_count;
  update public.vyplata_zaloha z set vyplaceno = v
   where z.osoba_id = p_osoba and z.den between p_od and p_do and z.vyplaceno is distinct from v;
  get diagnostics n_zaloh = row_count;
  return jsonb_build_object('useku', n_useku, 'zaloh', n_zaloh);
end $$;
revoke all on function public.vyplata_vyplaceno(uuid, date, date, boolean) from public, anon;
grant execute on function public.vyplata_vyplaceno(uuid, date, date, boolean) to authenticated;

-- Starší zálohy zapsané u úseku docházky → vyplata_zaloha (datum = den úseku, vyplacená jako úsek). Jen jednou:
-- potom je sloupec prázdný.
insert into public.vyplata_zaloha (osoba_id, den, castka, poznamka, vyplaceno)
select d.osoba_id, d.den, d.zaloha_kc, 'zapsáno u docházky', d.vyplaceno
  from public.dochazka d
 where d.zaloha_kc > 0;
update public.dochazka set zaloha_kc = null where zaloha_kc is not null;

-- Starší verze appky ještě může zálohu zapsat k úseku (dochazka.zaloha_kc): převede se do vyplata_zaloha.
create or replace function public.dochazka_zaloha_prevod() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.zaloha_kc > 0 then
    insert into public.vyplata_zaloha (osoba_id, den, castka, poznamka, vyplaceno)
    values (new.osoba_id, new.den, new.zaloha_kc, 'zapsáno u docházky', new.vyplaceno);
  end if;
  new.zaloha_kc := null;
  return new;
end $$;
drop trigger if exists dochazka_zaloha_prevod on public.dochazka;
create trigger dochazka_zaloha_prevod before insert or update of zaloha_kc on public.dochazka
  for each row when (new.zaloha_kc is not null) execute function public.dochazka_zaloha_prevod();
revoke all on function public.dochazka_zaloha_prevod() from public, anon, authenticated;

-- Od kdy člověk vidí svou docházku: od začátku minulého měsíce (výplata za toto i minulé období).
create or replace function public.dochazka_vidi_od() returns date
language sql stable set search_path = '' as $$
  select (date_trunc('month', public.dnes()::timestamp) - interval '1 month')::date
$$;
revoke all on function public.dochazka_vidi_od() from public, anon;
grant execute on function public.dochazka_vidi_od() to authenticated;

-- Docházka: kdo chodí do práce, vidí svoje úseky od začátku minulého měsíce a ten, který právě běží. Správce všechno.
drop policy if exists dochazka_cte on public.dochazka;
create policy dochazka_cte on public.dochazka for select to authenticated using (
  public.je_spravce()
  or (osoba_id = auth.uid() and public.je_pracuje()
      and (den >= public.dochazka_vidi_od() or (odchod is null and prichod > now() - interval '8 hours'))));

-- Sazba: každý vidí svou (k výpočtu výplaty), cizí ne. Mění jen správce (sazba_spravce v 001).
drop policy if exists sazba_vlastni on public.osoba_sazba;
create policy sazba_vlastni on public.osoba_sazba for select to authenticated
  using (osoba_id = auth.uid() and public.je_pracuje());
