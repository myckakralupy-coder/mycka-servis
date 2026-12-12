-- 044: Hlídání vody (Michal 12. 12.: „Někde se nám ztrácí voda, potřebuji to monitorovat co nejlépe a vidět nejasnosti.“)
-- 1) Test úniku (vodomer_test): stav vodoměru na začátku a na konci (i litry), mezitím nic nejede → kolik teče
--    za hodinu. Když teče (aspoň 3 l a 10 l za hodinu), hlídač (db/032) to hned ohlásí správci do telefonu.
-- 2) Odečty vodoměru proti provozu: voda za den = voda mimo mytí + voda na motohodinu × motohodiny za den – vážená
--    regrese z intervalů mezi odečty za posledních 90 dní (stejně jako modelVody / bilanceVody v appce, prahy VODA).
--    Nový odečet: voda bez provozu; víc vody, než odpovídá motohodinám (aspoň 3 m³ a o 40 %); bez motohodin skok
--    (2× obvyklá spotřeba za den a aspoň 5 m³ navíc). Robot čte motohodiny večer, proto se večer (pg_cron) odečty
--    posledních dní zkontrolují znovu a k tomu posledních 7–14 dní proti provozu (malý stálý únik, který jeden den
--    nepozná).
-- Jen přidává (vykyvy_vodomer z db/043 nahrazuje novou verzí, spouštěč odečtu zůstává), jde pustit znovu.

-- „14. 8.“ / „14. 8. 2026“
create or replace function public.datum_cs(p date, p_rok boolean default false) returns text
language sql immutable set search_path = '' as $$
  select extract(day from p)::int || '. ' || extract(month from p)::int || '.' || case when p_rok then ' ' || extract(year from p)::int else '' end
$$;

-- ---------------------------------------------------------------------
-- Test úniku
-- ---------------------------------------------------------------------
create table if not exists public.vodomer_test (
  id uuid primary key default gen_random_uuid(),
  zacatek timestamptz not null,
  stav_zacatek numeric not null check (stav_zacatek >= 0),
  konec timestamptz,
  stav_konec numeric check (stav_konec is null or stav_konec >= 0),
  boxy_staly boolean,              -- během testu nejel žádný box (potvrdí, kdo test dělá); false = někdo myl, test neplatí
  poznamka text check (poznamka is null or length(poznamka) <= 300),   -- co bylo zavřené / vypnuté
  zapsal uuid references public.osoba (id) on delete set null,
  ukoncil uuid references public.osoba (id) on delete set null,
  zapsano timestamptz not null default now(),
  constraint vodomer_test_konec check (konec is null or (stav_konec is not null and konec > zacatek and stav_konec >= stav_zacatek))
);
create index if not exists vodomer_test_zacatek on public.vodomer_test (zacatek desc);

-- Podpis: kdo test začal a kdo ho ukončil (čas zapíše telefon – test jde udělat i bez signálu).
create or replace function public.vodomer_test_podpis() returns trigger
language plpgsql set search_path = '' as $$
begin
  if public.z_appky() then
    if tg_op = 'INSERT' then
      new.zapsal := auth.uid();
      new.zapsano := now();
    else
      new.zapsal := old.zapsal;
      new.zapsano := old.zapsano;
    end if;
    if tg_op = 'UPDATE' and old.konec is not null then
      new.ukoncil := old.ukoncil;
    elsif new.konec is not null then
      new.ukoncil := auth.uid();
    else
      new.ukoncil := null;
    end if;
  end if;
  return new;
end $$;
create or replace trigger vodomer_test_podpis before insert or update on public.vodomer_test
  for each row execute function public.vodomer_test_podpis();

alter table public.vodomer_test enable row level security;
select public.pravidlo_kdyz_neni('public', 'vodomer_test', 'vodomer_test_cte',
  'for select to authenticated using (public.je_clen() or public.nahled_smi(''servis''))');
select public.pravidlo_kdyz_neni('public', 'vodomer_test', 'vodomer_test_vklada',
  'for insert to authenticated with check (public.je_clen())');
select public.pravidlo_kdyz_neni('public', 'vodomer_test', 'vodomer_test_meni',
  'for update to authenticated using (public.je_clen()) with check (public.je_clen())');
-- rozběhnutý test smí zrušit ten, kdo ho začal; hotové testy maže jen správce
select public.pravidlo_kdyz_neni('public', 'vodomer_test', 'vodomer_test_maze',
  'for delete to authenticated using (public.je_spravce() or (zapsal = auth.uid() and konec is null))');
grant select, insert, update, delete on public.vodomer_test to authenticated;
-- pojistka nahlížení a brigády (jako db/006)
create or replace trigger jen_cteni before insert or update or delete on public.vodomer_test
  for each row execute function public.jen_cteni_hlidej();

-- Když test ukáže, že teče, hlídač to hned ohlásí.
create or replace function public.vykyvy_po_testu() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  minut numeric;
  litru numeric;
  lh numeric;
  kdy text;
begin
  if new.konec is null or new.stav_konec is null or new.boxy_staly is not true then return null; end if;
  if tg_op = 'UPDATE' and old.konec is not null and old.boxy_staly is true
     and (old.zacatek, old.stav_zacatek, old.konec, old.stav_konec) is not distinct from (new.zacatek, new.stav_zacatek, new.konec, new.stav_konec) then
    return null;
  end if;
  minut := extract(epoch from (new.konec - new.zacatek)) / 60;
  litru := round((new.stav_konec - new.stav_zacatek) * 10000) / 10;
  if minut <= 0 then return null; end if;
  lh := litru * 60 / minut;
  if litru < 3 or lh < 10 then return null; end if;
  kdy := public.datum_cs((new.zacatek at time zone 'Europe/Prague')::date) || ' ' || to_char(new.zacatek at time zone 'Europe/Prague', 'HH24:MI')
    || '–' || to_char(new.konec at time zone 'Europe/Prague', 'HH24:MI');
  perform public.hlidac_ohlas('vykyv:test:' || new.id, '🚨 Test úniku: teče ' || public.cislo_cs(lh, 0) || ' l za hodinu',
    kdy || ': ' || public.cislo_cs(litru, 0) || ' l za ' || public.cislo_cs(minut, 0) || ' min, i když nic nejelo (≈ '
      || public.cislo_cs(lh * 24 / 1000, 1) || ' m³ za den).' || coalesce(' ' || nullif(btrim(new.poznamka), '') || '.', '')
      || ' Zavírej postupně části rozvodu a měř znovu – kde průtok přestane, tam teče.', interval '400 days');
  return null;
exception when others then
  return null;   -- hlášení nesmí zastavit zápis testu
end $$;
create or replace trigger vodomer_test_vykyvy after insert or update on public.vodomer_test
  for each row execute function public.vykyvy_po_testu();

-- ---------------------------------------------------------------------
-- Odečty vodoměru proti provozu
-- ---------------------------------------------------------------------
-- Motohodiny mezi dvěma dny změřené: u ≥ 80 % míst odečet nejpozději první den a nejdřív poslední den
-- (ne dopočítané za posledním odečtem podle tempa) – jako mthZmereno v appce.
create or replace function public.mth_zmereno(p_od date, p_do date) returns boolean
language sql stable set search_path = '' as $$
  with b as (select o.misto_id, min(o.datum) prvni, max(o.datum) posledni from public.odecet o group by o.misto_id)
  select count(*) > 0 and count(*) filter (where b.prvni <= p_od and b.posledni >= p_do) >= 0.8 * count(*) from b
$$;

-- Intervaly mezi po sobě jdoucími odečty vodoměru (začátek ≥ p_od, konec ≤ p_do) s motohodinami (jen změřenými).
create or replace function public.voda_intervaly(p_od date, p_do date)
returns table (zacatek date, konec date, dni int, m3 numeric, mth numeric)
language sql stable security definer set search_path = '' as $$
  select x.pd, x.datum, x.datum - x.pd, x.stav - x.ps,
    case when public.mth_zmereno(x.pd, x.datum) then public.mth_mezi(x.pd, x.datum) end
  from (select o.datum, o.stav, lag(o.datum) over (order by o.datum) pd, lag(o.stav) over (order by o.datum) ps
        from public.meridlo_odecet o where o.meridlo = 'voda') x
  where x.pd is not null and x.datum > x.pd and x.stav >= x.ps and x.pd >= p_od and x.datum <= p_do
$$;

-- Model vody z intervalů za p_dni dní před p_do: zaklad = voda mimo mytí (m³ za den), na_mth = m³ na motohodinu.
-- Vážená regrese (váha = dny); spolehlivý až ze 6 intervalů a 10 dní, s různě rušnými dny a rozumnými čísly.
create or replace function public.voda_model(p_do date, p_dni int default 90)
returns table (zaklad numeric, na_mth numeric, n int, dni int, spolehlive boolean)
language sql stable security definer set search_path = '' as $$
  with i as (select * from public.voda_intervaly(p_do - p_dni, p_do) v where v.mth is not null and v.dni >= 1),
  s as (select count(*)::int n, coalesce(sum(i.dni), 0)::int sd, sum(i.mth) sm, sum(i.m3) sw,
          sum(i.mth * i.mth / i.dni) smm, sum(i.mth * i.m3 / i.dni) smw from i),
  r as (select s.n, s.sd, s.sm, s.sw, s.smm - s.sm * s.sm / nullif(s.sd, 0) sxx, s.smw - s.sm * s.sw / nullif(s.sd, 0) sxy from s),
  k as (select r.*, case when r.sxx > 0.000000001 then r.sxy / r.sxx end b from r)
  select (k.sw - k.b * k.sm) / nullif(k.sd, 0), k.b, k.n, k.sd,
    coalesce(k.n >= 6 and k.sd >= 10 and k.b is not null and k.sxx / k.sd >= power(0.15 * k.sm / k.sd, 2) and k.b between 0.05 and 3, false)
  from k
$$;

-- Výkyvy nového odečtu vodoměru (nahrazuje db/043): voda bez provozu, víc vody, než odpovídá provozu, bez motohodin skok.
create or replace function public.vykyvy_vodomer(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  o public.meridlo_odecet;
  p public.meridlo_odecet;
  dni int;
  m3 numeric;
  za_den numeric;
  mth numeric;
  kdy text;
  md record;
  ocek numeric;
  obvykle numeric;
  pocet int;
  navic numeric;
begin
  select * into o from public.meridlo_odecet x where x.id = p_id and x.meridlo = 'voda';
  if o.id is null then return '[]'; end if;
  select * into p from public.meridlo_odecet x where x.meridlo = 'voda' and x.datum < o.datum order by x.datum desc limit 1;
  if p.id is null then return '[]'; end if;
  dni := o.datum - p.datum;
  m3 := o.stav - p.stav;
  if dni < 1 or m3 < 0 then return '[]'; end if;
  za_den := m3 / dni;
  kdy := public.datum_cs(p.datum) || ' – ' || public.datum_cs(o.datum, true);
  if public.mth_zmereno(p.datum, o.datum) then mth := public.mth_mezi(p.datum, o.datum); end if;

  -- 1) Voda bez provozu
  if mth is not null and mth < 1 and m3 >= 1 then
    return jsonb_build_array(jsonb_build_object('klic', 'vykyv:bezprovozu:' || o.datum, 'nazev', '🚨 Voda teče i bez provozu',
      'text', kdy || ': ' || public.cislo_cs(m3, 1) || ' m³, ale boxy neběžely. Hledej únik vody.'));
  end if;

  -- 2) Proti provozu: model z předchozích 90 dní, jinak obvyklé litry na motohodinu (aspoň 3 intervaly)
  if mth is not null then
    select * into md from public.voda_model(p.datum, 90);
    if md.spolehlive then
      ocek := greatest(md.zaklad, 0) * dni + md.na_mth * mth;
    else
      select percentile_cont(0.5) within group (order by i.m3 / i.mth), count(*) into obvykle, pocet
        from public.voda_intervaly(p.datum - 90, p.datum) i where i.mth > 0;
      if pocet >= 3 then ocek := obvykle * mth; end if;
    end if;
    if ocek is null then return '[]'; end if;
    navic := m3 - ocek;
    if navic > greatest(3, 0.4 * ocek) then
      return jsonb_build_array(jsonb_build_object('klic', 'vykyv:voda:' || o.datum,
        'nazev', '💧 Voda navíc: o ' || public.cislo_cs(navic, 1) || ' m³ víc, než odpovídá provozu',
        'text', kdy || ': ' || public.cislo_cs(m3, 1) || ' m³ při ' || public.cislo_cs(mth, 0) || ' mth, podle provozu by to mělo být '
          || public.cislo_cs(ocek, 1) || ' m³. Zkontroluj únik – v appce udělej test úniku (Voda a energie → Vodoměr).'));
    end if;
    return '[]';
  end if;

  -- 3) Bez motohodin: skok proti obvyklé spotřebě za den
  select percentile_cont(0.5) within group (order by i.m3 / i.dni), count(*) into obvykle, pocet
    from public.voda_intervaly(p.datum - 90, p.datum) i;
  if pocet >= 3 and obvykle > 0 and za_den > obvykle * 2 and m3 - obvykle * dni >= 5 then
    return jsonb_build_array(jsonb_build_object('klic', 'vykyv:interval:' || o.datum,
      'nazev', '💧 Vodoměr: ' || public.cislo_cs(za_den / obvykle, 1) || '× víc vody za den než obvykle',
      'text', kdy || ': ' || public.cislo_cs(za_den, 1) || ' m³ za den, obvykle ' || public.cislo_cs(obvykle, 1)
        || ' m³. Motohodiny za tu dobu chybí – zkontroluj únik.'));
  end if;
  return '[]';
end $$;

-- Večerní kontrola (pg_cron, po robotovi motohodin): odečty posledních 3 dní znovu (ráno k nim motohodiny ještě nebyly)
-- a posledních 7–14 dní proti provozu. Vrací počet nových hlášení.
create or replace function public.voda_kontrola() returns int
language plpgsql security definer set search_path = '' as $$
declare
  o record;
  x jsonb;
  n int := 0;
  r public.meridlo_odecet;
  s public.meridlo_odecet;
  md record;
  dni int;
  m3 numeric;
  mth numeric;
  ocek numeric;
  navic numeric;
begin
  for o in select y.id, y.datum from public.meridlo_odecet y where y.meridlo = 'voda' and y.datum >= current_date - 3 order by y.datum loop
    if exists (select 1 from public.hlidac h where h.klic in ('vykyv:voda:' || o.datum, 'vykyv:bezprovozu:' || o.datum, 'vykyv:interval:' || o.datum)
               and h.vytvoreno > now() - interval '30 days') then
      continue;
    end if;
    for x in select value from jsonb_array_elements(public.vykyvy_vodomer(o.id)) loop
      if public.hlidac_ohlas(x->>'klic', x->>'nazev', x->>'text', interval '400 days') is not null then n := n + 1; end if;
    end loop;
  end loop;

  select * into r from public.meridlo_odecet y where y.meridlo = 'voda' order by y.datum desc limit 1;
  if r.id is null or r.datum < current_date - 2 then return n; end if;
  select * into s from public.meridlo_odecet y where y.meridlo = 'voda' and y.datum <= r.datum - 6 and y.datum >= r.datum - 14
    order by y.datum desc limit 1;
  if s.id is null or not public.mth_zmereno(s.datum, r.datum) then return n; end if;
  dni := r.datum - s.datum;
  m3 := r.stav - s.stav;
  mth := public.mth_mezi(s.datum, r.datum);
  select * into md from public.voda_model(s.datum, 90);
  if mth is null or not md.spolehlive then return n; end if;
  ocek := greatest(md.zaklad, 0) * dni + md.na_mth * mth;
  navic := m3 - ocek;
  if navic > greatest(4, 0.15 * ocek) then
    if public.hlidac_ohlas('vykyv:tyden', '📈 Posledních ' || dni || ' dní teče o ' || public.cislo_cs(navic, 1) || ' m³ víc vody, než odpovídá provozu',
      public.datum_cs(s.datum) || ' – ' || public.datum_cs(r.datum, true) || ': ' || public.cislo_cs(m3, 1) || ' m³ při ' || public.cislo_cs(mth, 0)
        || ' mth, podle provozu ' || public.cislo_cs(ocek, 1) || ' m³ (≈ ' || public.cislo_cs(navic / dni, 1)
        || ' m³ za den navíc). Malý stálý únik – udělej test úniku.', interval '6 days') is not null then
      n := n + 1;
    end if;
  end if;
  return n;
exception when others then
  return n;
end $$;

revoke all on function public.vodomer_test_podpis(), public.vykyvy_po_testu(), public.mth_zmereno(date, date), public.voda_intervaly(date, date),
  public.voda_model(date, int), public.vykyvy_vodomer(uuid), public.voda_kontrola() from public, anon, authenticated;

-- Každý večer ve 21:37 UTC (22:37 v zimě, 23:37 v létě) – po robotovi motohodin, mimo ostatní plánovače.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    execute 'create extension if not exists pg_cron with schema pg_catalog';
    perform cron.schedule('voda-kontrola', '37 21 * * *', 'select public.voda_kontrola()');
  end if;
end $$;
