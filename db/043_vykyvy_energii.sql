-- 043: Upozornění na nestandardní výkyvy energií (Michal 12. 12. 2026: „Udělej mi vývoj spotřeby a ceny za jednotku
-- a přehledy spolu s provozem, abych odhalil úniky. A upozornění na nestandardní výkyvy.“)
-- Když přijde nové vyúčtování (funkce vyuctovani z e-mailu nebo ručně) nebo se zapíše stav vodoměru, databáze ho
-- porovná s obvyklými hodnotami a nestandardní výkyv ohlásí hlídači (db/032): správce ho uvidí na úvodu appky
-- a dostane oznámení do telefonu. Stejné prahy počítá appka v rozboru (js/logika.js, VYKYVY):
--   - cena za jednotku proti minulému vyúčtování: silová elektřina +10 %, správa el. zařízení +5 %, voda a teplo +3 %,
--   - spotřeba na motohodinu boxů (kWh, l, MJ) proti stejnému měsíci loni, jinak proti mediánu stejné sezóny
--     (topná říjen–duben / mimo, aspoň 3 měsíce): víc než +25 %, nebo míň než −30 %; jen se změřenými motohodinami
--     (u ≥ 80 % boxů odečet nejvýš týden od začátku i konce měsíce),
--   - faktura proti vodoměru za stejný měsíc (odečty nejvýš týden od začátku i konce): rozdíl přes 10 m³ a 5 %,
--   - vodoměr mezi dvěma odečty: víc než 1,5× obvyklá spotřeba za den (medián předchozích, aspoň 2), nebo voda bez provozu.
-- Hlásí jen nejnovější vyúčtování (ne doplňování starších zpětně) a jen čerstvé odečty; stejný výkyv jen jednou.
-- Jen přidává (nic stávajícího nemaže ani nemění), jde pustit znovu.

-- Číslo česky: 6,16 / 905 (bez zbytečných nul)
create or replace function public.cislo_cs(p numeric, p_des int default 2) returns text
language sql immutable set search_path = '' as $$
  select case when p is null then '–' else replace(
    case when round(p, p_des)::text like '%.%' then rtrim(rtrim(round(p, p_des)::text, '0'), '.') else round(p, p_des)::text end, '.', ',') end
$$;

-- Topná sezóna (říjen–duben)
create or replace function public.topna_sezona(p date) returns boolean
language sql immutable set search_path = '' as $$
  select extract(month from p)::int in (10, 11, 12, 1, 2, 3, 4)
$$;

-- Motohodiny všech boxů mezi dvěma dny (od začátku prvního do začátku druhého) – jako mthMezi v appce.
create or replace function public.mth_mezi(p_od date, p_do date) returns numeric
language sql stable set search_path = '' as $$
  select case when count(*) = 0 then null else round(sum(y.b - y.a)) end
  from (select public.mth_k_datu(x.m, p_od) a, public.mth_k_datu(x.m, p_do) b
        from (select distinct o.misto_id m from public.odecet o) x) y
  where p_do > p_od and y.a is not null and y.b is not null and y.b >= y.a
$$;

-- Změřené motohodiny (u ≥ 80 % boxů odečet nejvýš týden od začátku i konce), nebo jen odhad z řídkých odečtů?
create or replace function public.mth_presne(p_od date, p_do date) returns boolean
language sql stable set search_path = '' as $$
  with b as (
    select o.misto_id, min(abs(o.datum - p_od)) d1, min(abs(o.datum - p_do)) d2, min(o.datum) prvni
    from public.odecet o group by o.misto_id)
  select count(*) > 0 and count(*) filter (where b.d1 <= 7 and b.d2 <= 7) >= 0.8 * count(*) from b where b.prvni <= p_od
$$;

-- Stav vodoměru k danému dni: mezi odečty poměrem, mimo ně nic (bez hádání) – jako stavMeridlaKDatu v appce.
create or replace function public.vodomer_k_datu(p_datum date) returns numeric
language plpgsql stable set search_path = '' as $$
declare
  a record;
  b record;
begin
  select o.datum, o.stav into a from public.meridlo_odecet o where o.meridlo = 'voda' and o.datum <= p_datum order by o.datum desc limit 1;
  if a.datum is null then return null; end if;
  if a.datum = p_datum then return a.stav; end if;
  select o.datum, o.stav into b from public.meridlo_odecet o where o.meridlo = 'voda' and o.datum > p_datum order by o.datum asc limit 1;
  if b.datum is null then return null; end if;
  return a.stav + (b.stav - a.stav) * (p_datum - a.datum) / (b.datum - a.datum);
end $$;

create or replace function public.vodomer_blizko(p_datum date) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.meridlo_odecet o where o.meridlo = 'voda' and abs(o.datum - p_datum) <= 7)
$$;

-- Výkyvy jednoho vyúčtování proti předchozím: [{ klic, nazev, text }]
create or replace function public.vykyvy_vyuctovani(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v public.vyuctovani;
  p public.vyuctovani;
  vysl jsonb := '[]';
  mesice text[] := array['leden', 'únor', 'březen', 'duben', 'květen', 'červen', 'červenec', 'srpen', 'září', 'říjen', 'listopad', 'prosinec'];
  nazev text;
  konec date;
  mth numeric;
  r record;
  zmena numeric;
  hodnota numeric;
  obvykle numeric;
  pocet int;
  srovnani text;
  a numeric;
  b numeric;
  rozdil numeric;
begin
  select * into v from public.vyuctovani x where x.id = p_id;
  if v.id is null then return vysl; end if;
  nazev := mesice[extract(month from v.obdobi)::int] || ' ' || extract(year from v.obdobi)::int;
  konec := (v.obdobi + interval '1 month')::date;

  -- 1) Cena za jednotku proti minulému vyúčtování (oznamuje se zdražení)
  select * into p from public.vyuctovani x where x.obdobi < v.obdobi order by x.obdobi desc limit 1;
  if p.id is not null then
    for r in select * from (values
        ('elektrina', '⚡ Silová elektřina', 'Kč/kWh', v.elektrina_kc / nullif(v.elektrina_kwh, 0), p.elektrina_kc / nullif(p.elektrina_kwh, 0), 0.10, 'zdražila'),
        ('sprava', '⚡ Správa el. zařízení', 'Kč/kWh', v.elektrina_sprava_kc / nullif(v.elektrina_kwh, 0), p.elektrina_sprava_kc / nullif(p.elektrina_kwh, 0), 0.05, 'zdražila'),
        ('voda', '💧 Voda', 'Kč/m³', v.voda_kc / nullif(v.voda_m3, 0), p.voda_kc / nullif(p.voda_m3, 0), 0.03, 'zdražila'),
        ('teplo', '🔥 Teplo', 'Kč/GJ', v.teplo_kc / nullif(v.teplo_gj, 0), p.teplo_kc / nullif(p.teplo_gj, 0), 0.03, 'zdražilo'))
      as t(klic, nazev, jednotka, nova, stara, prah, sloveso)
    loop
      if r.nova is null or r.stara is null or r.stara <= 0 then continue; end if;
      zmena := r.nova / r.stara - 1;
      if zmena <= r.prah then continue; end if;
      vysl := vysl || jsonb_build_object('klic', 'vykyv:cena:' || r.klic || ':' || v.obdobi,
        'nazev', r.nazev || ' ' || r.sloveso || ' o ' || round(zmena * 100) || ' %',
        'text', nazev || ': ' || public.cislo_cs(r.nova) || ' ' || r.jednotka || ', předtím ' || public.cislo_cs(r.stara) || ' ' || r.jednotka
          || '. Rozbor: Voda a energie → Rozbor.');
    end loop;
  end if;

  -- 2) Spotřeba na motohodinu: proti stejnému měsíci loni, jinak proti mediánu stejné sezóny (aspoň 3 měsíce)
  mth := public.mth_mezi(v.obdobi, konec);
  if mth > 0 and public.mth_presne(v.obdobi, konec) then
    for r in select * from (values
        ('kwh', '⚡ Elektřina', 'kWh/mth', v.elektrina_kwh, 1, 1, 'Běží něco i mimo mytí?'),
        ('l', '💧 Voda', 'l/mth', v.voda_m3, 1000, 0, 'Zkontroluj, jestli někde neteče voda.'),
        ('mj', '🔥 Teplo', 'MJ/mth', v.teplo_gj, 1000, 0, 'Zkontroluj topení a bojler.'))
      as t(klic, nazev, jednotka, mnozstvi, nasobek, des, rada)
    loop
      if r.mnozstvi is null then continue; end if;
      hodnota := r.mnozstvi * r.nasobek / mth;
      with ostatni as (
        select x.obdobi, (case r.klic when 'kwh' then x.elektrina_kwh when 'l' then x.voda_m3 else x.teplo_gj end) * r.nasobek mnozstvi,
          public.mth_mezi(x.obdobi, (x.obdobi + interval '1 month')::date) mth
        from public.vyuctovani x where x.id <> v.id and x.obdobi <> v.obdobi)
      select o.mnozstvi / o.mth into obvykle from ostatni o
       where o.obdobi = (v.obdobi - interval '1 year')::date and o.mnozstvi is not null and o.mth > 0 limit 1;
      if obvykle is not null then
        srovnani := 'loni ' || public.cislo_cs(obvykle, r.des) || ' ' || r.jednotka;
      else
        with ostatni as (
          select x.obdobi, (case r.klic when 'kwh' then x.elektrina_kwh when 'l' then x.voda_m3 else x.teplo_gj end) * r.nasobek mnozstvi,
            public.mth_mezi(x.obdobi, (x.obdobi + interval '1 month')::date) mth
          from public.vyuctovani x where x.id <> v.id and x.obdobi <> v.obdobi)
        select percentile_cont(0.5) within group (order by o.mnozstvi / o.mth), count(*) into obvykle, pocet from ostatni o
         where o.mnozstvi is not null and o.mth > 0 and public.topna_sezona(o.obdobi) = public.topna_sezona(v.obdobi);
        if pocet < 3 then obvykle := null; end if;
        srovnani := 'obvykle ' || public.cislo_cs(obvykle, r.des) || ' ' || r.jednotka;
      end if;
      if obvykle is null or obvykle <= 0 then continue; end if;
      zmena := hodnota / obvykle - 1;
      if zmena > 0.25 then
        vysl := vysl || jsonb_build_object('klic', 'vykyv:spotreba:' || r.klic || ':' || v.obdobi,
          'nazev', r.nazev || ': o ' || round(zmena * 100) || ' % víc na motohodinu',
          'text', nazev || ': ' || public.cislo_cs(hodnota, r.des) || ' ' || r.jednotka || ', ' || srovnani || '. ' || r.rada);
      elsif zmena < -0.3 then
        vysl := vysl || jsonb_build_object('klic', 'vykyv:spotreba:' || r.klic || ':' || v.obdobi,
          'nazev', r.nazev || ': o ' || round(-zmena * 100) || ' % míň na motohodinu',
          'text', nazev || ': ' || public.cislo_cs(hodnota, r.des) || ' ' || r.jednotka || ', ' || srovnani || '. Chyba odečtu, motohodin nebo faktury?');
      end if;
    end loop;
  end if;

  -- 3) Faktura proti vodoměru (jen když jsou odečty nejvýš týden od začátku i konce měsíce)
  if v.voda_m3 is not null and public.vodomer_blizko(v.obdobi) and public.vodomer_blizko(konec) then
    a := public.vodomer_k_datu(v.obdobi);
    b := public.vodomer_k_datu(konec);
    if a is not null and b is not null then
      rozdil := v.voda_m3 - round((b - a) * 10) / 10;
      if abs(rozdil) > greatest(10, v.voda_m3 * 0.05) then
        vysl := vysl || jsonb_build_object('klic', 'vykyv:vodomer:' || v.obdobi,
          'nazev', '💧 Faktura za vodu nesedí s vodoměrem',
          'text', nazev || ': fakturováno ' || public.cislo_cs(v.voda_m3, 1) || ' m³, vodoměr ' || public.cislo_cs((b - a), 1) || ' m³ (o '
            || public.cislo_cs(abs(rozdil), 1) || ' m³ ' || case when rozdil > 0 then 'víc' else 'míň' end || ').');
      end if;
    end if;
  end if;
  return vysl;
end $$;

-- Výkyvy nového odečtu vodoměru: spotřeba od minulého odečtu proti obvyklé, voda bez provozu.
create or replace function public.vykyvy_vodomer(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  o public.meridlo_odecet;
  p public.meridlo_odecet;
  vysl jsonb := '[]';
  dni int;
  m3 numeric;
  za_den numeric;
  mth numeric;
  obvykle numeric;
  pocet int;
  kdy text;
begin
  select * into o from public.meridlo_odecet x where x.id = p_id and x.meridlo = 'voda';
  if o.id is null then return vysl; end if;
  select * into p from public.meridlo_odecet x where x.meridlo = 'voda' and x.datum < o.datum order by x.datum desc limit 1;
  if p.id is null then return vysl; end if;
  dni := o.datum - p.datum;
  m3 := o.stav - p.stav;
  if dni < 1 or m3 < 0 then return vysl; end if;
  za_den := m3 / dni;
  kdy := extract(day from p.datum)::int || '. ' || extract(month from p.datum)::int || '. – ' || extract(day from o.datum)::int || '. '
    || extract(month from o.datum)::int || '. ' || extract(year from o.datum)::int;
  mth := public.mth_mezi(p.datum, o.datum);
  if mth is not null and mth < 1 and m3 >= 1 then
    return jsonb_build_array(jsonb_build_object('klic', 'vykyv:bezprovozu:' || o.datum, 'nazev', '🚨 Voda teče i bez provozu',
      'text', kdy || ': ' || public.cislo_cs(m3, 1) || ' m³, ale boxy neběžely. Hledej únik vody.'));
  end if;
  with r as (
    select x.datum, x.stav, lag(x.datum) over (order by x.datum) pd, lag(x.stav) over (order by x.datum) ps
    from public.meridlo_odecet x where x.meridlo = 'voda' and x.datum <= p.datum and x.datum >= o.datum - 400)
  select percentile_cont(0.5) within group (order by (r.stav - r.ps) / (r.datum - r.pd)), count(*) into obvykle, pocet
    from r where r.pd is not null and r.datum - r.pd >= 1 and r.stav >= r.ps;
  if pocet >= 2 and obvykle > 0 and za_den > obvykle * 1.5 then
    vysl := vysl || jsonb_build_object('klic', 'vykyv:interval:' || o.datum,
      'nazev', '💧 Vodoměr: ' || public.cislo_cs(za_den / obvykle, 1) || '× víc vody za den než obvykle',
      'text', kdy || ': ' || public.cislo_cs(za_den, 1) || ' m³ za den, obvykle ' || public.cislo_cs(obvykle, 1) || ' m³. Zkontroluj únik vody.');
  end if;
  return vysl;
end $$;

revoke all on function public.vykyvy_vyuctovani(uuid), public.vykyvy_vodomer(uuid), public.mth_mezi(date, date), public.mth_presne(date, date),
  public.vodomer_k_datu(date), public.vodomer_blizko(date) from public, anon, authenticated;

-- Hlásí hlídači (oznámení správci): nové nebo změněné nejnovější vyúčtování, ne doplňování starších zpětně.
create or replace function public.vykyvy_po_vyuctovani() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  x jsonb;
begin
  if tg_op = 'UPDATE' and (new.obdobi, new.elektrina_kwh, new.elektrina_kc, new.elektrina_sprava_kc, new.voda_m3, new.voda_kc, new.teplo_gj, new.teplo_kc)
     is not distinct from (old.obdobi, old.elektrina_kwh, old.elektrina_kc, old.elektrina_sprava_kc, old.voda_m3, old.voda_kc, old.teplo_gj, old.teplo_kc) then
    return null;
  end if;
  if new.obdobi < (select max(v.obdobi) from public.vyuctovani v) or new.obdobi < (date_trunc('month', now()) - interval '4 months')::date then
    return null;
  end if;
  for x in select value from jsonb_array_elements(public.vykyvy_vyuctovani(new.id)) loop
    perform public.hlidac_ohlas(x->>'klic', x->>'nazev', x->>'text', interval '400 days');
  end loop;
  return null;
exception when others then
  return null;   -- výkyv nesmí zastavit zápis vyúčtování
end $$;
create or replace trigger vyuctovani_vykyvy after insert or update on public.vyuctovani
  for each row execute function public.vykyvy_po_vyuctovani();

-- Čerstvý odečet vodoměru (nejvýš 14 dní starý).
create or replace function public.vykyvy_po_vodomeru() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  x jsonb;
begin
  if new.meridlo <> 'voda' or new.datum < current_date - 14 then return null; end if;
  if tg_op = 'UPDATE' and new.stav is not distinct from old.stav and new.datum = old.datum then return null; end if;
  for x in select value from jsonb_array_elements(public.vykyvy_vodomer(new.id)) loop
    perform public.hlidac_ohlas(x->>'klic', x->>'nazev', x->>'text', interval '400 days');
  end loop;
  return null;
exception when others then
  return null;
end $$;
create or replace trigger meridlo_odecet_vykyvy after insert or update on public.meridlo_odecet
  for each row execute function public.vykyvy_po_vodomeru();
revoke all on function public.vykyvy_po_vyuctovani(), public.vykyvy_po_vodomeru() from public, anon, authenticated;
