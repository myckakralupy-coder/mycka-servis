-- Proplácí se nejvýš 8 hodin za den, víc jen se schválením (Michal 19. 12. 2026: „potřebuji mít, aby se proplácelo pouze
-- 8 hodin. A udělej tam, ať můžou zapsat důvod přetažení a já to buď odsouhlasím a čas se připíše do plusu, a nebo ne a čas
-- se neproplatí“ a „Strop je 8:00, ať je to kdokoliv. Docházka se sčítá“).
-- • Strop je nastavení limit_hodin_den, pro všechny zaměstnance a brigádníky dohromady (správce se nepočítá). Čas všech se
--   za den sčítá, jak šel. Kdo pracuje po vyčerpání stropu, tomu se ten čas počítá jako přetažení.
-- • Platí od nastavení pretazeni_od (19. 12. 2026). Starší dny se proplácejí celé jako dřív.
-- • Zaměstnanec napíše důvod (pretazeni_duvod, nejvýš 7 dní zpátky). Správce dá proplatit, nebo ne (pretazeni_rozhodni),
--   i když důvod chybí, a může to změnit, dokud období není vyplacené. Bez schválení se přetažení neproplatí.
-- • Rozhodnutí platí na tolik minut, kolik jich v tu chvíli bylo. Když se docházka potom prodlouží, přibylý čas čeká znovu.
-- • Do telefonu: důvod přijde správcům, rozhodnutí zaměstnanci (cestou připomínek ze zápisníku jako podněty, db/056).
-- Jen přidává, skript jde pustit znovu.

create table if not exists public.pretazeni (
  id uuid primary key default gen_random_uuid(),                                          -- pod ním chodí oznámení do telefonu
  osoba_id uuid not null references public.osoba (id) on delete cascade,
  den date not null,
  duvod text check (duvod is null or char_length(duvod) between 1 and 300),
  duvod_kdy timestamptz,
  rozhodnuto_min numeric(8, 2) check (rozhodnuto_min is null or rozhodnuto_min >= 0),      -- o kolika minutách správce rozhodl (null = ještě ne)
  schvaleno_min numeric(8, 2) not null default 0 check (schvaleno_min >= 0),               -- kolik z nich se proplatí
  rozhodl uuid references public.osoba (id) on delete set null,
  rozhodnuto timestamptz,
  unique (osoba_id, den)
);
alter table public.pretazeni enable row level security;
drop policy if exists pretazeni_cte on public.pretazeni;
create policy pretazeni_cte on public.pretazeni for select to authenticated
  using (public.je_spravce() or (public.je_pracuje() and osoba_id = auth.uid()));
-- Zapisuje se jen přes funkce níž.
revoke all on public.pretazeni from anon, authenticated;
grant select on public.pretazeni to authenticated;

insert into public.nastaveni (klic, hodnota) values ('pretazeni_od', '"2026-12-19"'::jsonb) on conflict (klic) do nothing;

-- Kolik minut kdo který den přetáhl. Stejně počítá appka v ukázce (logika.js pretazeniDne). Přetažení pod minutu se nepočítá.
create or replace function public.pretazeni_minuty(p_od date, p_do date) returns table (osoba_id uuid, den date, minut numeric)
language sql stable security definer set search_path = '' as $$
  with n as (
    select coalesce((select (x.hodnota #>> '{}')::numeric from public.nastaveni x where x.klic = 'limit_hodin_den'), 8) * 3600 as strop,
           coalesce((select (x.hodnota #>> '{}')::date from public.nastaveni x where x.klic = 'pretazeni_od' and (x.hodnota #>> '{}') ~ '^\d{4}-\d\d-\d\d$'), 'infinity'::date) as od
  ), u as (   -- úseky v práci; běžící do teď, zapomenutý odchod se nepočítá
    select d.den, d.osoba_id, d.prichod as od, coalesce(d.odchod, now()) as do_
      from public.dochazka d join public.osoba o on o.id = d.osoba_id cross join n
     where o.role in ('zamestnanec', 'brigada') and d.den between greatest(p_od, n.od) and p_do
       and (d.odchod is not null or d.den = public.dnes() or d.prichod > now() - interval '8 hours')
       and coalesce(d.odchod, now()) > d.prichod
  ), hranice as (
    select u.den, u.od as t from u union select u.den, u.do_ from u
  ), kusy as (
    select h.den, h.t as od, lead(h.t) over (partition by h.den order by h.t) as do_ from hranice h
  ), lidi as (   -- kolik lidí v každém kousku dne pracovalo
    select k.den, k.od, extract(epoch from k.do_ - k.od)::numeric as trval,
           (select count(*) from u where u.den = k.den and u.od <= k.od and u.do_ >= k.do_)::numeric as n
      from kusy k where k.do_ is not null
  ), soucet as (
    select l.*, coalesce(sum(l.n * l.trval) over (partition by l.den order by l.od rows between unbounded preceding and 1 preceding), 0) as pred from lidi l
  ), vycerpano as (   -- v kolik byl strop vyčerpaný
    select s.den, min(s.od + make_interval(secs => (greatest(0, n.strop - s.pred) / s.n)::double precision)) as t
      from soucet s cross join n where s.n > 0 and s.pred + s.n * s.trval > n.strop group by s.den
  ), vysledek as (
    select u.osoba_id, u.den, sum(greatest(0, extract(epoch from u.do_ - greatest(u.od, v.t))))::numeric / 60 as m
      from u join vycerpano v on v.den = u.den group by u.osoba_id, u.den
  )
  select r.osoba_id, r.den, round(r.m, 2) from vysledek r where r.m >= 1
$$;
revoke all on function public.pretazeni_minuty(date, date) from public, anon, authenticated;

-- Přehled: zaměstnanec vidí svoje (od začátku minulého měsíce jako docházku), správce všechny. stav: ceka | schvaleno |
-- castecne | neschvaleno | zadne (důvod je napsaný, ale nepřetáhlo se). proplatit = kolik minut z přetažení se proplatí.
create or replace function public.pretazeni_prehled(p_od date default null, p_do date default null)
returns table (id uuid, osoba_id uuid, den date, minut numeric, proplatit numeric, stav text, duvod text, duvod_kdy timestamptz,
  rozhodl uuid, rozhodnuto timestamptz, vyplaceno boolean)
language sql stable security definer set search_path = '' as $$
  with ja as (
    select public.je_spravce() as spravce, public.je_pracuje() as pracuje, auth.uid() as kdo
  ), rozsah as (
    select case when ja.spravce then coalesce(p_od, public.dochazka_vidi_od()) else greatest(p_od, public.dochazka_vidi_od()) end as od,
           coalesce(p_do, public.dnes()) as do_ from ja
  ), m as (
    select x.osoba_id, x.den, x.minut from rozsah r cross join lateral public.pretazeni_minuty(r.od, r.do_) x
  ), p as (
    select q.* from public.pretazeni q cross join rozsah r where q.den between r.od and r.do_
  ), vse as (
    select p.id, coalesce(m.osoba_id, p.osoba_id) as osoba_id, coalesce(m.den, p.den) as den, coalesce(m.minut, 0) as minut, p.rozhodnuto_min,
           case when p.schvaleno_min > 0 and m.minut <= p.schvaleno_min + 1 then m.minut else least(coalesce(m.minut, 0), coalesce(p.schvaleno_min, 0)) end as proplatit,
           p.duvod, p.duvod_kdy, p.rozhodl, p.rozhodnuto
      from m full join p on p.osoba_id = m.osoba_id and p.den = m.den
  )
  select v.id, v.osoba_id, v.den, v.minut, v.proplatit,
         case when v.minut = 0 then 'zadne' when v.rozhodnuto_min is null or v.minut > v.rozhodnuto_min + 1 then 'ceka'
              when v.proplatit >= v.minut then 'schvaleno' when v.proplatit > 0 then 'castecne' else 'neschvaleno' end,
         v.duvod, v.duvod_kdy, v.rozhodl, v.rozhodnuto,
         coalesce((select bool_and(d.vyplaceno) from public.dochazka d where d.osoba_id = v.osoba_id and d.den = v.den), false)
    from vse v cross join ja
   where ja.pracuje and (ja.spravce or v.osoba_id = ja.kdo)
   order by v.den desc, v.osoba_id
$$;
revoke all on function public.pretazeni_prehled(date, date) from public, anon;
grant execute on function public.pretazeni_prehled(date, date) to authenticated;

-- Zaměstnanec nebo brigádník napíše, proč přetáhl: svůj den, nejvýš 7 dní zpátky, dokud správce nerozhodl.
-- Dnešek jde napsat i dopředu (ví, že bude déle).
create or replace function public.pretazeni_duvod(p_den date, p_duvod text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  ja uuid := auth.uid();
  v_den date := coalesce(p_den, public.dnes());
  v_duvod text := nullif(left(btrim(regexp_replace(coalesce(p_duvod, ''), '\s+', ' ', 'g')), 300), '');
  r record;
begin
  if not public.je_pracuje() then raise exception 'Na tohle nemáš oprávnění.'; end if;
  if public.je_spravce() then raise exception 'Důvod píše zaměstnanec, ty přetažení schvaluješ.'; end if;
  if v_duvod is null then raise exception 'Napiš, proč se přetáhlo.'; end if;
  if v_den > public.dnes() then raise exception 'Datum nemůže být v budoucnosti.'; end if;
  if v_den < public.dnes() - 7 then raise exception 'Důvod napíšeš nejvýš 7 dní zpátky. Starší vyřeš s Michalem.'; end if;
  if not exists (select 1 from public.dochazka d where d.osoba_id = ja and d.den = v_den) then raise exception 'Ten den nemáš v docházce nic.'; end if;
  select * into r from public.pretazeni_prehled(v_den, v_den) x where x.osoba_id = ja and x.den = v_den;
  if v_den < public.dnes() and coalesce(r.minut, 0) = 0 then raise exception 'Ten den se nepřetáhlo.'; end if;
  if r.vyplaceno then raise exception 'Ten den už je vyplacený. Vyřeš to s Michalem.'; end if;
  if r.stav in ('schvaleno', 'castecne', 'neschvaleno') then raise exception 'Michal už o tom rozhodl. Když se to má změnit, domluv se s ním.'; end if;
  insert into public.pretazeni as p (osoba_id, den, duvod, duvod_kdy) values (ja, v_den, v_duvod, now())
    on conflict (osoba_id, den) do update set duvod = excluded.duvod, duvod_kdy = excluded.duvod_kdy where p.duvod is distinct from excluded.duvod;
  -- i k docházce: odtud ho čte řádek o denním limitu a starší verze appky
  update public.dochazka set prescas_duvod = v_duvod
   where id = (select d.id from public.dochazka d where d.osoba_id = ja and d.den = v_den order by d.prichod desc limit 1);
end $$;
revoke all on function public.pretazeni_duvod(date, text) from public, anon;
grant execute on function public.pretazeni_duvod(date, text) to authenticated;

-- Starší verze appky a zápisy čekající v telefonech píšou důvod touhle funkcí: zapíše se stejně.
create or replace function public.dochazka_duvod(duvod text) returns public.dochazka
language plpgsql volatile security definer set search_path = '' as $$
declare
  u public.dochazka;
begin
  if not public.je_pracuje() then raise exception 'Na tohle nemáš oprávnění.'; end if;
  select * into u from public.dochazka d where d.osoba_id = auth.uid() and (d.den = public.dnes() or d.odchod is null) order by d.prichod desc limit 1;
  if u.id is null then raise exception 'Nejdřív zapiš příchod.'; end if;
  if public.je_spravce() then
    update public.dochazka set prescas_duvod = left(trim(duvod), 300) where id = u.id;
  else
    perform public.pretazeni_duvod(u.den, duvod);
  end if;
  select * into u from public.dochazka d where d.id = u.id;
  return u;
end $$;
revoke all on function public.dochazka_duvod(text) from public, anon;
grant execute on function public.dochazka_duvod(text) to authenticated;

-- Správce rozhodne: true = proplatit, false = neproplatit, null = vrátit mezi nevyřízené.
create or replace function public.pretazeni_rozhodni(p_osoba uuid, p_den date, p_proplatit boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  r record;
begin
  if not public.je_spravce() then raise exception 'Přetažení schvaluje jen Michal.'; end if;
  select * into r from public.pretazeni_prehled(p_den, p_den) x where x.osoba_id = p_osoba and x.den = p_den;
  if coalesce(r.minut, 0) = 0 then raise exception 'Ten den se nepřetáhlo.'; end if;
  if r.vyplaceno then raise exception 'Tohle období už je vyplacené. Nejdřív u něj zruš Vyplaceno.'; end if;
  insert into public.pretazeni as p (osoba_id, den, rozhodnuto_min, schvaleno_min, rozhodl, rozhodnuto)
  values (p_osoba, p_den, case when p_proplatit is not null then r.minut end, case when p_proplatit then r.minut else 0 end,
    case when p_proplatit is not null then auth.uid() end, case when p_proplatit is not null then now() end)
  on conflict (osoba_id, den) do update set rozhodnuto_min = excluded.rozhodnuto_min, rozhodl = excluded.rozhodl, rozhodnuto = excluded.rozhodnuto,
    -- Neproplatit jen čas, který přibyl po dřívějším schválení: co už bylo schválené, platí dál.
    schvaleno_min = case when p_proplatit is false and r.stav = 'ceka' then p.schvaleno_min else excluded.schvaleno_min end;
end $$;
revoke all on function public.pretazeni_rozhodni(uuid, date, boolean) from public, anon;
grant execute on function public.pretazeni_rozhodni(uuid, date, boolean) to authenticated;

-- „28 min“, „1 h 5 min“, „2 h“
create or replace function public.pretazeni_cas(m numeric) returns text
language sql immutable set search_path = '' as $$
  select case when round(m) < 60 then round(m) || ' min' when mod(round(m), 60) = 0 then (round(m) / 60)::int || ' h'
    else floor(round(m) / 60)::int || ' h ' || mod(round(m), 60)::int || ' min' end
$$;
revoke all on function public.pretazeni_cas(numeric) from public, anon, authenticated;

-- Oznámení do telefonu. Chyba oznámení nikdy nezablokuje zápis důvodu ani rozhodnutí.
create or replace function public.pretazeni_oznam() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  osoby uuid[];
  nadpis text;
  zprava text;
  m numeric;
begin
  if new.duvod is not null and new.duvod_kdy is distinct from old.duvod_kdy then
    select coalesce(array_agg(o.id), '{}') into osoby from public.osoba o where o.role = 'spravce' and o.aktivni;
    select x.minut into m from public.pretazeni_minuty(new.den, new.den) x where x.osoba_id = new.osoba_id;
    nadpis := 'Přetažení: ' || coalesce((select o.jmeno from public.osoba o where o.id = new.osoba_id), '?')
      || case when m is not null then ' +' || public.pretazeni_cas(m) else '' end;
    zprava := new.duvod;
  elsif new.rozhodnuto is not null and new.rozhodnuto is distinct from old.rozhodnuto then
    select coalesce(array_agg(o.id), '{}') into osoby from public.osoba o where o.id = new.osoba_id and public.osoba_pracuje(o);
    nadpis := case when new.schvaleno_min >= new.rozhodnuto_min then 'Přetažení se proplatí' when new.schvaleno_min > 0 then 'Přetažení se proplatí zčásti'
      else 'Přetažení se neproplatí' end;
    zprava := to_char(new.den, 'FMDD. FMMM.') || ': ' || case when new.schvaleno_min between 0.01 and new.rozhodnuto_min - 0.01
      then public.pretazeni_cas(new.schvaleno_min) || ' z ' || public.pretazeni_cas(new.rozhodnuto_min) else public.pretazeni_cas(new.rozhodnuto_min) end;
  end if;
  if coalesce(cardinality(osoby), 0) = 0 then return null; end if;
  begin
    perform public.web_poslat('INSERT', 'zapisnik_pripominka', jsonb_build_object(
      'id', new.id,
      'klic', new.id::text || '@' || floor(extract(epoch from clock_timestamp()))::bigint,
      'osoby', to_jsonb(osoby[1:100]),
      'nazev', left(nadpis, 120),
      'text', left(zprava, 300)), null);
  exception when others then
    null;
  end;
  return null;
end $$;
revoke all on function public.pretazeni_oznam() from public, anon, authenticated;
drop trigger if exists pretazeni_oznam on public.pretazeni;
create trigger pretazeni_oznam after insert or update on public.pretazeni
  for each row execute function public.pretazeni_oznam();
