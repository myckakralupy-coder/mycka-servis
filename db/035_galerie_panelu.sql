-- Galerie panelu a interval kontroly (Michal 7. 12. 2026): „Já vidím poslední fotku panelu ve 23:29, něco nefunguje,
-- když má dělat prohlídku každých 30 min … Galerii chci mít sdruženou pro všechna čtení panelu oddělené záložkami systém
-- (uchovat posledních 40 obrázků, zbytek mazat), motohodiny (taky 40 obr.) a někde je už galerie ekonomiky, tu nemazat.
-- Nechává se vše. A potřeboval bych nastavování, po jakém intervalu má robot dělat kontrolu panelu.“
--
-- 1) Kontrola fotí přehled SYSTEMS – GEN pokaždé (dosud jen při chybě): bez chyby do spravce/panel/system/ (vidí správce),
--    s chybou do panel/chyby/ jako dosud (vidí tým u chyby). Fotka je u běhu (robot_beh.obrazky).
-- 2) Interval kontroly (Servis → Panel): 10 min až 6 h, výchozí 30 min. Kontroly jdou v mřížce od 0:07 (30 min = 7. a 37.
--    minuta jako dosud), pg_cron po 5 minutách. Kolem večerních motohodin (20:50–21:30) a Ekonomiky na konci měsíce
--    (23:20–24:00) kontrola nezačne, ať robotovi nevezme panel.
-- 3) Galerie (galerie_panelu): záložky Systém (snímky a kontroly), Motohodiny (obrazovka OPH od robota) a Ekonomika
--    (fotky v Počítadlech a ve schránce bota). Úklid (robot_galerie_uklid, volá schránka panel-bot po každém obrázku od
--    robota): Systém a Motohodiny po 40 posledních fotkách (fotka chyby, která v appce ještě svítí, zůstane), obrázky
--    „co robot viděl, když něco nevyšlo“ u posledních 10 běhů; Ekonomika se nemaže nikdy.
-- 4) stav_robota: interval kontroly a nejnovější fotka přehledu (ze snímku i z kontroly).
-- Skript jde pustit znovu.

-- ---------------------------------------------------------------------
-- 1) Interval kontroly
-- ---------------------------------------------------------------------
create or replace function public.robot_kontrola_interval() returns int
language plpgsql stable security definer set search_path = '' as $$
declare
  v numeric;
begin
  select (n.hodnota #>> '{}')::numeric into v from public.nastaveni n where n.klic = 'robot_kontrola_interval';
  if v in (10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 360) then return v::int; end if;
  return 30;
exception when others then
  return 30;
end $$;

-- Plán: volá pg_cron po 5 minutách (2., 7., 12. … minuta). Kontrola začne v mřížce od 0:07 po N minutách (do 4 minut
-- od začátku okénka, jednou za okénko), jen když je zapnutá, robot má token, nikdo není v práci a robot nic nedělá.
create or replace function public.robot_kontrola_plan(p_ted timestamptz default now()) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_ted timestamp := p_ted at time zone 'Europe/Prague';
  v_interval int := public.robot_kontrola_interval();
  v_minuta int := extract(hour from v_ted)::int * 60 + extract(minute from v_ted)::int;
  v_posun int;
begin
  if not coalesce((select n.hodnota = 'true'::jsonb from public.nastaveni n where n.klic = 'robot_kontrola'), false) then return null; end if;
  v_posun := ((v_minuta - 7) % v_interval + v_interval) % v_interval;
  if v_posun > 4 then return null; end if;
  -- večerní motohodiny (21:00, druhý pokus 21:15) a Ekonomika poslední den v měsíci (23:30, 23:45) mají přednost
  if coalesce((select n.hodnota = 'true'::jsonb from public.nastaveni n where n.klic = 'robot_motohodiny'), true)
     and v_ted::time >= time '20:50' and v_ted::time < time '21:30' then
    return null;
  end if;
  if extract(day from v_ted + interval '1 day') = 1 and v_ted::time >= time '23:20' then return null; end if;
  if not exists (select 1 from vault.secrets s where s.name = 'github_robot_token') then return null; end if;
  -- někdo je v práci (otevřená docházka jako v appce: příchod dnes, nebo za posledních 8 hodin bez odchodu) → nic
  if exists (select 1 from public.dochazka d
              where d.odchod is null and (d.den = v_ted::date or d.prichod > p_ted - interval '8 hours')) then
    return null;
  end if;
  perform public.robot_dorovnej();
  if exists (select 1 from public.robot_beh b where b.stav in ('ceka', 'bezi')) then return null; end if;
  -- v tomhle okénku už kontrola šla (pg_cron by se mohl ozvat dvakrát)
  if exists (select 1 from public.robot_beh b where b.prikaz = 'kontrola' and b.duvod = 'kontrola'
              and b.spusteno > p_ted - make_interval(mins => v_posun + 1) and b.spusteno <= p_ted + interval '1 minute') then
    return null;
  end if;
  -- úklid: plánované kontroly starší než 14 dní (bez fotek – fotky maže úklid galerie a pak i tady řádek zmizí)
  delete from public.robot_beh b where b.prikaz = 'kontrola' and b.duvod = 'kontrola' and b.spusteno < p_ted - interval '14 days'
    and cardinality(b.obrazky) = 0;
  return public.robot_spust('kontrola', null, p_ted, 'kontrola');
end $$;

-- ---------------------------------------------------------------------
-- 2) Výsledek kontroly: fotka přehledu i bez chyby
-- ---------------------------------------------------------------------
create or replace function public.robot_kontrola(p_beh uuid, p_vysledek jsonb, p_fotka text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  b public.robot_beh;
  v_fotka text := case when p_fotka ~ '^panel/chyby/[A-Za-z0-9._-]+$' then p_fotka end;   -- k chybám v appce (vidí tým)
  v_obrazek text := case when p_fotka ~ '^(panel/chyby|spravce/panel/system)/[A-Za-z0-9._-]+$' then p_fotka end;   -- do galerie
  v_zkouska boolean;
  p jsonb;
  v_x int; v_y int; v_w int; v_h int;
  v_nazev text; v_text text;
  c public.panel_chyba;
  v_videne uuid[] := '{}';
  v_chyby jsonb := '[]';
  v_nove jsonb := '[]';
  v_nove_id uuid[] := '{}';
  v_trvaji int := 0;
  v_vyreseno int := 0;
  v_preskoceno int := 0;
  v_emaily jsonb;
  v_pozadavek bigint;
begin
  select * into b from public.robot_beh r where r.id = p_beh;
  if b.id is null or b.prikaz <> 'kontrola' or b.stav not in ('ceka', 'bezi') then
    raise exception 'Takový běh robota není (nebo už skončil).';
  end if;
  if p_vysledek is null or jsonb_typeof(p_vysledek) <> 'object' then raise exception 'Výsledek kontroly nemá správný tvar.'; end if;
  v_zkouska := b.duvod = 'zkouska';
  if jsonb_typeof(p_vysledek -> 'preskoceno') = 'array' then v_preskoceno := jsonb_array_length(p_vysledek -> 'preskoceno'); end if;

  -- robot se na přehled nedostal: nic nehlásí, chyby v appce zůstávají, jak byly
  if coalesce(p_vysledek ->> 'prehled', '') <> 'true' then
    update public.robot_beh r
       set vysledek = jsonb_build_object('prehled', false, 'proc', left(regexp_replace(coalesce(p_vysledek ->> 'proc', ''), '[[:cntrl:]]+', ' ', 'g'), 300),
                                         'zkouska', v_zkouska),
           zmeneno = now()
     where r.id = p_beh;
    return jsonb_build_object('prehled', false, 'nove', 0, 'trvaji', 0, 'vyreseno', 0, 'zkouska', v_zkouska);
  end if;

  for p in select x from jsonb_array_elements(case when jsonb_typeof(p_vysledek -> 'chyby') = 'array' then p_vysledek -> 'chyby' else '[]'::jsonb end) x limit 10 loop
    if jsonb_typeof(p) <> 'object' or coalesce(p ->> 'x', '') !~ '^\d{1,4}$' or coalesce(p ->> 'y', '') !~ '^\d{1,4}$'
       or coalesce(p ->> 'w', '') !~ '^\d{1,4}$' or coalesce(p ->> 'h', '') !~ '^\d{1,4}$' then
      continue;
    end if;
    v_x := (p ->> 'x')::int; v_y := (p ->> 'y')::int; v_w := (p ->> 'w')::int; v_h := (p ->> 'h')::int;
    if v_x > 1280 or v_y > 800 or v_w < 1 or v_w > 1280 or v_h < 1 or v_h > 800 then continue; end if;
    v_nazev := public.panel_napis(p ->> 'nazev');
    v_text := public.panel_napis(p ->> 'text');
    if public.panel_ignorovat(v_nazev, v_text, v_x, v_y) then
      v_preskoceno := v_preskoceno + 1;
      continue;
    end if;
    v_chyby := v_chyby || jsonb_build_object('nazev', v_nazev, 'text', v_text, 'x', v_x, 'y', v_y, 'w', v_w, 'h', v_h);
    if v_zkouska then continue; end if;

    -- stejné pole (±15 px), které v appce už svítí → trvá, znovu se nehlásí
    select * into c from public.panel_chyba k
     where k.vyreseno is null and not (k.id = any (v_videne))
       and abs(k.x - v_x) <= 15 and abs(k.y - v_y) <= 15 and abs(k.w - v_w) <= 15 and abs(k.h - v_h) <= 15
     order by k.zjisteno limit 1;
    if c.id is null then
      -- zmizela a do 2 hodin je zpátky → zase svítí, ale znovu se nehlásí
      select * into c from public.panel_chyba k
       where k.vyreseno > now() - interval '2 hours' and not (k.id = any (v_videne))
         and abs(k.x - v_x) <= 15 and abs(k.y - v_y) <= 15 and abs(k.w - v_w) <= 15 and abs(k.h - v_h) <= 15
       order by k.vyreseno desc limit 1;
    end if;
    if c.id is not null then
      update public.panel_chyba k
         set vyreseno = null, naposledy = now(), beh = p_beh, fotka = coalesce(v_fotka, k.fotka),
             nazev = case when v_nazev <> '' then v_nazev else k.nazev end, text = case when v_text <> '' then v_text else k.text end
       where k.id = c.id;
      v_videne := v_videne || c.id;
      v_trvaji := v_trvaji + 1;
      continue;
    end if;
    insert into public.panel_chyba (x, y, w, h, nazev, text, fotka, beh)
    values (v_x, v_y, v_w, v_h, v_nazev, v_text, v_fotka, p_beh)
    returning * into c;
    v_videne := v_videne || c.id;
    v_nove_id := v_nove_id || c.id;
    v_nove := v_nove || to_jsonb(public.panel_chyba_nazev(c.nazev, c.text));
  end loop;

  if not v_zkouska then
    -- co v appce svítí, ale na panelu už není → vyřešeno
    update public.panel_chyba k set vyreseno = now() where k.vyreseno is null and not (k.id = any (v_videne));
    get diagnostics v_vyreseno = row_count;
    -- nové chyby: jedna zpráva za kontrolu – server webu ji pošle do telefonů všem a e-mailem na osobní adresy
    if jsonb_array_length(v_nove) > 0 then
      select coalesce(jsonb_agg(distinct lower(btrim(o.email))), '[]'::jsonb) into v_emaily
        from public.osoba o
       where o.aktivni and o.role in ('spravce', 'zamestnanec') and (o.role = 'spravce' or o.platnost_do is null or o.platnost_do > now())
         and btrim(coalesce(o.email, '')) ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$';
      begin
        v_pozadavek := public.web_poslat('INSERT', 'panel_chyba', jsonb_build_object(
          'id', p_beh, 'chyby', v_nove, 'zjisteno', now(), 'emaily', v_emaily,
          'odkaz', coalesce((select n.hodnota #>> '{}' from public.nastaveni n where n.klic = 'adresa_appky'), 'https://myckakralupy-coder.github.io/mycka-servis/')),
          null);
      exception when others then
        raise warning 'robot_kontrola: upozornění neodešlo: %', sqlerrm;
        v_pozadavek := null;
      end;
      update public.panel_chyba k set oznameno = v_pozadavek is not null where k.id = any (v_nove_id);
    end if;
  end if;

  update public.robot_beh r
     set vysledek = jsonb_build_object('prehled', true, 'chyby', v_chyby, 'preskoceno', v_preskoceno, 'nove', jsonb_array_length(v_nove),
                                       'trvaji', v_trvaji, 'vyreseno', v_vyreseno, 'zkouska', v_zkouska),
         obrazky = case when v_obrazek is not null then array[v_obrazek] else r.obrazky end,
         zmeneno = now()
   where r.id = p_beh;
  return jsonb_build_object('prehled', true, 'nove', jsonb_array_length(v_nove), 'trvaji', v_trvaji, 'vyreseno', v_vyreseno,
                            'preskoceno', v_preskoceno, 'zkouska', v_zkouska);
end $$;

-- ---------------------------------------------------------------------
-- 3) Stav pro appku: + interval kontroly a nejnovější fotka přehledu (snímek i kontrola)
-- ---------------------------------------------------------------------
create or replace function public.stav_robota() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not (public.je_spravce() or public.nahled_smi('trzby')) then raise exception 'Stav robota vidí jen správce.'; end if;
  perform public.robot_dorovnej();
  return jsonb_build_object(
    'token', exists (select 1 from vault.secrets s where s.name = 'github_robot_token'),
    'token_zmenen', (select s.updated_at from vault.secrets s where s.name = 'github_robot_token'),
    'motohodiny_vecer', coalesce((select n.hodnota = 'true'::jsonb from public.nastaveni n where n.klic = 'robot_motohodiny'), true),
    'snimek', (select to_jsonb(x) - 'pozadavek' from (select * from public.robot_beh r
                where r.prikaz = 'snimek' and r.stav = 'hotovo' and cardinality(r.obrazky) > 0 order by r.spusteno desc limit 1) x),
    'prehled_foto', (select jsonb_build_object('id', r.id, 'prikaz', r.prikaz, 'duvod', r.duvod, 'spusteno', r.spusteno, 'zprava', r.zprava,
                       'obrazky', to_jsonb(array(select c from unnest(r.obrazky) c where c ~ '^(spravce/panel/(snimek|system)|panel/chyby)/')))
                     from public.robot_beh r
                    where r.prikaz in ('snimek', 'kontrola') and r.stav = 'hotovo'
                      and exists (select 1 from unnest(r.obrazky) c where c ~ '^(spravce/panel/(snimek|system)|panel/chyby)/')
                    order by r.spusteno desc limit 1),
    'kontrola', jsonb_build_object(
      'zapnuto', coalesce((select n.hodnota = 'true'::jsonb from public.nastaveni n where n.klic = 'robot_kontrola'), false),
      'interval', public.robot_kontrola_interval(),
      'posledni', (select to_jsonb(x) - 'pozadavek' from (select * from public.robot_beh r where r.prikaz = 'kontrola' and r.duvod <> 'zkouska'
                    order by r.spusteno desc limit 1) x),
      'posledni_ok', (select max(r.spusteno) from public.robot_beh r where r.prikaz = 'kontrola' and r.stav = 'hotovo'
                       and coalesce(r.vysledek ->> 'prehled', '') = 'true'),
      'za_den', (select count(*) from public.robot_beh r where r.prikaz = 'kontrola' and r.duvod <> 'zkouska' and r.spusteno > now() - interval '24 hours'),
      'nevyslo_za_den', (select count(*) from public.robot_beh r where r.prikaz = 'kontrola' and r.duvod <> 'zkouska' and r.spusteno > now() - interval '24 hours'
                          and (r.stav = 'chyba' or coalesce(r.vysledek ->> 'prehled', 'true') = 'false')),
      'chyby', coalesce((select jsonb_agg(to_jsonb(c) order by c.zjisteno desc) from public.panel_chyba c where c.vyreseno is null), '[]'::jsonb),
      'vyresene', coalesce((select jsonb_agg(to_jsonb(c) order by c.vyreseno desc) from (select * from public.panel_chyba c
                    where c.vyreseno > now() - interval '7 days' order by c.vyreseno desc limit 5) c), '[]'::jsonb)),
    'behy', coalesce((select jsonb_agg(to_jsonb(x) - 'pozadavek' order by x.spusteno desc)
                      from (select * from public.robot_beh r where not (r.prikaz = 'kontrola' and r.duvod in ('kontrola', 'zkouska'))
                             order by r.spusteno desc limit 10) x), '[]'::jsonb));
end $$;

-- ---------------------------------------------------------------------
-- 4) Galerie panelu: system | motohodiny | ekonomika, po stránkách (p_pred = čas nejstarší ukázané položky)
-- ---------------------------------------------------------------------
create or replace function public.galerie_panelu(p_druh text, p_pred timestamptz default null, p_limit int default 40) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_limit int := least(greatest(coalesce(p_limit, 40), 1), 100);
  v jsonb;
begin
  if not (public.je_spravce() or public.nahled_smi('trzby')) then raise exception 'Galerii panelu vidí jen správce.'; end if;
  if p_druh = 'system' then
    select coalesce(jsonb_agg(to_jsonb(q) order by q.cas desc), '[]'::jsonb) into v from (
      select b.id, b.spusteno as cas, b.prikaz, b.duvod, b.zprava,
             array(select c from unnest(b.obrazky) c where c ~ '^(spravce/panel/(snimek|system)|panel/chyby)/') as obrazky,
             coalesce(b.vysledek -> 'chyby', '[]'::jsonb) as chyby
        from public.robot_beh b
       where b.prikaz in ('snimek', 'kontrola') and b.stav = 'hotovo'
         and exists (select 1 from unnest(b.obrazky) c where c ~ '^(spravce/panel/(snimek|system)|panel/chyby)/')
         and (p_pred is null or b.spusteno < p_pred)
       order by b.spusteno desc limit v_limit + 1) q;
  elsif p_druh = 'motohodiny' then
    select coalesce(jsonb_agg(to_jsonb(q) order by q.cas desc), '[]'::jsonb) into v from (
      select b.id, b.spusteno as cas, b.prikaz, b.duvod, b.zprava,
             array(select c from unnest(b.obrazky) c where c ~ '^motohodiny/') as obrazky,
             b.vysledek -> 'hodnoty' as hodnoty, b.vysledek -> 'ulozeno' as ulozeno, b.vysledek -> 'preskoceno' as preskoceno
        from public.robot_beh b
       where b.prikaz = 'motohodiny' and b.stav = 'hotovo'
         and exists (select 1 from unnest(b.obrazky) c where c ~ '^motohodiny/')
         and (p_pred is null or b.spusteno < p_pred)
       order by b.spusteno desc limit v_limit + 1) q;
  elsif p_druh = 'ekonomika' then
    -- fotky v Počítadlech (od robota i z telefonu) a ve schránce bota, které v Počítadlech nejsou (čeká, nevyšlo, opsané ručně)
    select coalesce(jsonb_agg(to_jsonb(q) order by q.cas desc), '[]'::jsonb) into v from (
      select * from (
        select o.id, o.cas, 'pocitadla'::text as prikaz, null::text as duvod, nullif(o.poznamka, '') as zprava, o.fotky as obrazky,
               o.hodnoty, o.poznamka like '🤖%' as robot, null::text as stav
          from public.panel_odecet o where cardinality(o.fotky) > 0
        union all
        select pb.id, pb.cas, 'schranka', null, pb.zprava, pb.obrazky, pb.vysledek -> 'hodnoty', true, pb.stav
          from public.panel_bot pb
         where pb.odecet_id is null and not exists (select 1 from public.panel_odecet o where o.fotky && pb.obrazky)
      ) x
       where p_pred is null or x.cas < p_pred
       order by x.cas desc limit v_limit + 1) q;
  else
    raise exception 'Galerie má záložky system, motohodiny a ekonomika.';
  end if;
  return jsonb_build_object('druh', p_druh, 'polozky', coalesce((select jsonb_agg(e order by ord) from jsonb_array_elements(v) with ordinality t(e, ord) where ord <= v_limit), '[]'::jsonb),
                            'dalsi', jsonb_array_length(v) > v_limit,
                            'drzi', case when p_druh = 'ekonomika' then null else 40 end);
end $$;

-- ---------------------------------------------------------------------
-- 5) Úklid fotek robota (volá schránka panel-bot klíčem služby): vrátí cesty, které má smazat z úložiště, a odebere
--    na ně odkazy (u běhů, u odečtů motohodin a u vyřešených chyb). Ekonomiku nemaže nikdy.
-- ---------------------------------------------------------------------
create or replace function public.robot_galerie_uklid(p_drzet int default 40) returns text[]
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_drzet int := least(greatest(coalesce(p_drzet, 40), 5), 500);
  v_svitici text[] := array(select k.fotka from public.panel_chyba k where k.vyreseno is null and k.fotka is not null);
  v_system text[];
  v_mth text[];
  v_diag text[];
  v_vse text[];
begin
  -- Systém: snímky a kontroly, posledních N fotek (fotka chyby, která v appce ještě svítí, zůstane)
  select coalesce(array_agg(f.cesta), '{}') into v_system from (
    select c.cesta, row_number() over (order by b.spusteno desc, c.cesta desc) as poradi
      from public.robot_beh b cross join lateral unnest(b.obrazky) as c(cesta)
     where b.prikaz in ('snimek', 'kontrola') and c.cesta ~ '^(spravce/panel/(snimek|system)|panel/chyby)/'
  ) f where f.poradi > v_drzet and not (f.cesta = any (v_svitici));
  -- Motohodiny: obrazovka OPH od robota, posledních N fotek
  select coalesce(array_agg(f.cesta), '{}') into v_mth from (
    select c.cesta, row_number() over (order by b.spusteno desc, c.cesta desc) as poradi
      from public.robot_beh b cross join lateral unnest(b.obrazky) as c(cesta)
     where b.prikaz = 'motohodiny' and c.cesta ~ '^motohodiny/'
  ) f where f.poradi > v_drzet;
  -- Co robot viděl, když něco nevyšlo: jen u posledních 10 běhů
  select coalesce(array_agg(c.cesta), '{}') into v_diag from (
    select b.id, b.obrazky, row_number() over (order by b.spusteno desc) as poradi
      from public.robot_beh b where exists (select 1 from unnest(b.obrazky) x where x like 'spravce/panel/robot/%')
  ) r cross join lateral unnest(r.obrazky) as c(cesta)
   where r.poradi > 10 and c.cesta like 'spravce/panel/robot/%';

  v_vse := v_system || v_mth || v_diag;
  if cardinality(v_vse) = 0 then return '{}'; end if;
  update public.robot_beh b set obrazky = array(select c from unnest(b.obrazky) c where not (c = any (v_vse)))
   where b.obrazky && v_vse;
  update public.odecet o set fotky = array(select c from unnest(o.fotky) c where not (c = any (v_vse)))
   where o.fotky && v_vse;
  update public.panel_chyba k set fotka = null where k.fotka = any (v_vse);
  return v_vse;
end $$;

revoke all on function public.robot_kontrola_interval(), public.robot_kontrola_plan(timestamptz), public.robot_kontrola(uuid, jsonb, text),
  public.stav_robota(), public.galerie_panelu(text, timestamptz, int), public.robot_galerie_uklid(int)
  from public, anon, authenticated;
grant execute on function public.stav_robota(), public.galerie_panelu(text, timestamptz, int) to authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.robot_kontrola(uuid, jsonb, text), public.robot_galerie_uklid(int) to service_role';
  end if;
end $$;

-- pg_cron po 5 minutách (2., 7., 12. … minuta); kdy kontrola opravdu začne, řídí interval v robot_kontrola_plan
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    execute 'create extension if not exists pg_cron with schema pg_catalog';
    perform cron.schedule('robot-kontrola', '2-59/5 * * * *', 'select public.robot_kontrola_plan()');
  end if;
end $$;
