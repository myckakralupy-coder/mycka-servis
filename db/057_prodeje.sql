-- Prodej QR a voucherů s vyúčtováním (Michal 19. 12. 2026: „dodělej sekci prodej QR a voucherů kvůli vyúčtování se
-- zaměstnanci, co prodají… Každý, kdo něco prodá, musí zapsat, ať je vidět, zda je to vyúčtováno“).
-- • Zapisuje každý, kdo v myčce pracuje, a jen svoje prodeje; správce i za jiného. Podpis a čas doplní databáze.
-- • Druhy: papírový voucher 500 Kč (kredit 550, č. 1–50) a 1 000 Kč (kredit 1 100, č. 51–100) a dobití QR kreditu.
--   Cenu voucherů počítá databáze (kusů × cena), telefon ji neurčuje.
-- • Platba hotově = peníze má prodávající u sebe, dokud je neodevzdá. Na účet = správce ověří v bance.
-- • Vyúčtování označí jen správce (prodeje_vyuctuj) a jde vrátit. Prodej správce je vyúčtovaný rovnou.
-- • Zápis nejde přepsat ani smazat: omyl se zruší (prodej_zrus) a správci zůstane vidět. Vyúčtovaný zruší jen správce.
-- • Kolik voucherů má zbývat, vidí celý tým (prodeje_zbyva): k prodeji celkem (nastavení vouchery_pocty) mínus prodané.
-- • Čísla prodaných voucherů (Michal 19. 12.: „dodělej číslo voucheru“): stejné číslo jde prodat jen jednou a musí sedět
--   k hodnotě (vánoční 2026: 1–50 za 500 Kč, 51–100 za 1 000 Kč). Bez čísla se prodej zapíše taky, ať se peníze neztratí.
-- Jen přidává, skript jde pustit znovu.

create table if not exists public.prodej (
  id uuid primary key default gen_random_uuid(),
  osoba_id uuid not null default auth.uid() references public.osoba (id) on delete restrict,   -- kdo prodal
  druh text not null check (druh in ('voucher500', 'voucher1000', 'qr')),
  kusu int not null default 1 check (kusu between 1 and 50),
  castka numeric(10, 2) not null check (castka > 0 and castka <= 100000),                      -- kolik zákazník zaplatil
  platba text not null default 'hotove' check (platba in ('hotove', 'ucet')),
  komu text check (komu is null or length(komu) <= 200),                                       -- zákazník, číslo QR nebo voucherů
  den date not null default public.dnes(),
  zapsal uuid references public.osoba (id) on delete set null,
  zapsano timestamptz not null default now(),
  vyuctovano timestamptz,
  vyuctoval uuid references public.osoba (id) on delete set null,
  zruseno timestamptz,
  zrusil uuid references public.osoba (id) on delete set null,
  zruseno_proc text check (zruseno_proc is null or length(zruseno_proc) <= 200)
);
alter table public.prodej add column if not exists cisla text[]   -- čísla prodaných voucherů
  check (cisla is null or cardinality(cisla) between 1 and 50);
create index if not exists prodej_osoba on public.prodej (osoba_id, den desc);
create index if not exists prodej_nevyuctovane on public.prodej (osoba_id) where vyuctovano is null and zruseno is null;

-- Kolik voucherů je k prodeji celkem (natištěno 50 + 50); správce počet upraví v appce.
insert into public.nastaveni (klic, hodnota) values ('vouchery_pocty', '{"voucher500": 50, "voucher1000": 50}'::jsonb)
on conflict (klic) do nothing;

-- Čísla voucherů, která už jsou prodaná (jen čísla, ne kdo je prodal), a kontrola, jestli mezi nimi některé není.
create or replace function public.vouchery_prodane() returns table (druh text, cislo text)
language sql stable security definer set search_path = '' as $$
  select distinct p.druh, c from public.prodej p, unnest(p.cisla) c where p.zruseno is null and public.je_pracuje()
$$;
revoke all on function public.vouchery_prodane() from public, anon;
grant execute on function public.vouchery_prodane() to authenticated;
create or replace function public.voucher_uz_prodany(p_cisla text[], p_krome uuid) returns text
language sql stable security definer set search_path = '' as $$
  select c from public.prodej p, unnest(p.cisla) c where p.zruseno is null and p.id <> p_krome and c = any (p_cisla) and public.je_pracuje() limit 1
$$;
revoke all on function public.voucher_uz_prodany(text[], uuid) from public, anon;
grant execute on function public.voucher_uz_prodany(text[], uuid) to authenticated;

create or replace function public.prodej_hlidej() returns trigger
language plpgsql set search_path = '' as $$
declare
  ja uuid := auth.uid();
  spravce boolean;
  spatne text;
begin
  if ja is null then return new; end if;   -- obnova zálohy a správa databáze, ne appka
  spravce := public.je_spravce();
  new.osoba_id := coalesce(new.osoba_id, ja);
  if new.osoba_id <> ja and not spravce then raise exception 'Zapsat můžeš jen svůj prodej.'; end if;
  new.komu := nullif(left(btrim(regexp_replace(coalesce(new.komu, ''), '\s+', ' ', 'g')), 200), '');
  new.kusu := case when new.druh = 'qr' then 1 else coalesce(new.kusu, 1) end;
  new.castka := case new.druh when 'voucher500' then 500 * new.kusu when 'voucher1000' then 1000 * new.kusu else new.castka end;
  new.den := coalesce(new.den, public.dnes());
  if new.druh = 'qr' and (new.castka is null or new.castka < 50) then raise exception 'Napiš, kolik zákazník zaplatil (aspoň 50 Kč).'; end if;
  if new.druh = 'qr' and new.komu is null then raise exception 'U QR napiš, komu ho dobíjíš: jméno nebo číslo QR.'; end if;
  if new.den > public.dnes() then raise exception 'Datum prodeje nemůže být v budoucnosti.'; end if;
  if not spravce and new.den < public.dnes() - 31 then raise exception 'Prodej zapíšeš nejvýš měsíc zpátky. Starší zapíše Michal.'; end if;
  -- „012“ a „12“ je totéž číslo; delší čísla a kódy zůstanou, jak jsou
  new.cisla := case when new.druh <> 'qr' then (select array_agg(case when x ~ '^[0-9]{1,4}$' then x::int::text else x end order by poradi)
    from (select upper(btrim(c)) as x, poradi from unnest(new.cisla) with ordinality u(c, poradi)) z where x <> '') end;
  if new.cisla is not null then
    if cardinality(new.cisla) > new.kusu then raise exception 'Čísel je víc než prodaných voucherů.'; end if;
    if (select count(distinct c) from unnest(new.cisla) c) < cardinality(new.cisla) then raise exception 'Stejné číslo voucheru je tam dvakrát.'; end if;
    if exists (select 1 from unnest(new.cisla) c where length(c) > 20) then raise exception 'Číslo voucheru je moc dlouhé.'; end if;
    select c into spatne from unnest(new.cisla) c where c ~ '^[0-9]{1,3}$'
      and ((new.druh = 'voucher500' and c::int between 51 and 100) or (new.druh = 'voucher1000' and c::int between 1 and 50)) limit 1;
    if spatne is not null then raise exception 'Číslo % má voucher za %.', spatne, case new.druh when 'voucher500' then '1 000 Kč' else '500 Kč' end; end if;
    perform pg_advisory_xact_lock(hashtext('prodej_cisla'));   -- dva prodeje téhož čísla ve stejnou chvíli
    spatne := public.voucher_uz_prodany(new.cisla, new.id);
    if spatne is not null then raise exception 'Voucher č. % už je zapsaný jako prodaný.', spatne; end if;
  end if;
  new.zapsal := ja;
  new.zapsano := now();
  new.zruseno := null;
  new.zrusil := null;
  new.zruseno_proc := null;
  if exists (select 1 from public.osoba o where o.id = new.osoba_id and o.role = 'spravce') then
    new.vyuctovano := now();   -- správce má peníze rovnou u sebe
    new.vyuctoval := ja;
  else
    new.vyuctovano := null;
    new.vyuctoval := null;
  end if;
  return new;
end $$;
revoke all on function public.prodej_hlidej() from public, anon, authenticated;
drop trigger if exists prodej_hlidej on public.prodej;
create trigger prodej_hlidej before insert on public.prodej for each row execute function public.prodej_hlidej();

alter table public.prodej enable row level security;
drop policy if exists prodej_cte on public.prodej;
create policy prodej_cte on public.prodej for select to authenticated
  using (public.je_spravce() or (public.je_pracuje() and osoba_id = auth.uid()));
drop policy if exists prodej_pise on public.prodej;
create policy prodej_pise on public.prodej for insert to authenticated
  with check (public.je_spravce() or (public.je_pracuje() and osoba_id = auth.uid()));
-- Změny jen přes funkce níž, nic se nemaže.
revoke all on public.prodej from anon, authenticated;
grant select, insert on public.prodej to authenticated;

-- Omyl: zápis se zruší, ale zůstane vidět správci.
create or replace function public.prodej_zrus(p_id uuid, p_proc text default null) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  p public.prodej;
begin
  select * into p from public.prodej x where x.id = p_id for update;
  if not found or not (public.je_spravce() or (public.je_pracuje() and p.osoba_id = auth.uid())) then
    raise exception 'Tenhle prodej tu není.';
  end if;
  if p.zruseno is not null then return; end if;
  if p.vyuctovano is not null and not public.je_spravce() then raise exception 'Prodej už je vyúčtovaný. Změnu udělá Michal.'; end if;
  update public.prodej x set zruseno = now(), zrusil = auth.uid(),
    zruseno_proc = nullif(left(btrim(coalesce(p_proc, '')), 200), '') where x.id = p_id;
end $$;
revoke all on function public.prodej_zrus(uuid, text) from public, anon;
grant execute on function public.prodej_zrus(uuid, text) to authenticated;

-- Správce převzal peníze (p_zpet = vrátit vyúčtování, když se splete). Vrací, kolika prodejů se to týkalo.
create or replace function public.prodeje_vyuctuj(p_idy uuid[], p_zpet boolean default false) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  n integer;
begin
  if not public.je_spravce() then raise exception 'Vyúčtovat prodej může jen Michal.'; end if;
  update public.prodej x
     set vyuctovano = case when p_zpet then null else now() end,
         vyuctoval = case when p_zpet then null else auth.uid() end
   where x.id = any (p_idy) and x.zruseno is null and (x.vyuctovano is not null) = coalesce(p_zpet, false);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.prodeje_vyuctuj(uuid[], boolean) from public, anon;
grant execute on function public.prodeje_vyuctuj(uuid[], boolean) to authenticated;

-- Kolik voucherů má zbývat: jen součty, ne kdo co prodal.
create or replace function public.prodeje_zbyva() returns table (druh text, celkem int, prodano int)
language sql stable security definer set search_path = '' as $$
  select d.druh,
    coalesce((select (n.hodnota ->> d.druh)::int from public.nastaveni n
      where n.klic = 'vouchery_pocty' and (n.hodnota ->> d.druh) ~ '^[0-9]{1,5}$'), 0),
    coalesce((select sum(p.kusu)::int from public.prodej p where p.druh = d.druh and p.zruseno is null), 0)
  from (values ('voucher500'), ('voucher1000')) d(druh)
  where public.je_pracuje()
$$;
revoke all on function public.prodeje_zbyva() from public, anon;
grant execute on function public.prodeje_zbyva() to authenticated;
