-- Velín (Michal 5. 12. 2026): „WEB, klub a servis by měly být co nejvíc provázané, ať se data neposílají napřeskáčku
-- sem tam a něco nevypadne. Servis je braný jako velín.“ Servisní databáze je jediné místo, odkud se řídí a kam se
-- sbíhá všechno o provozu; server webu je brána ven (A5, kamery, e-maily, oznámení) a s databází mluví třemi cestami:
--   1. databáze → web: události (odstávky, úkoly, připomínky, docházka) hned po změně, /api/servis/udalost (db/004),
--   2. web → databáze: hlášení zákazníků a upozornění (nahlasit_zavadu, upozornit), funkce databáze,
--   3. data z A5: databáze si každý den ve 20:00 (a tlačítkem) řekne serveru o souhrn a server pošle všechno najednou
--      jednou funkcí (flotily_z_a5): útratu karet s osobním číslem po měsících a nově platby po dnech a zařízeních
--      (vysavače kartou). Nic dalšího se mezi nimi neposílá.
-- Panel myčky má jednoho robota s příkazy (robot_beh.prikaz) a jednu schránku (funkce panel-bot):
--   ekonomika  – tržby z Ekonomiky (jako dřív: tlačítko v Počítadlech, poslední den v měsíci ve 23:30),
--   motohodiny – každý večer ve 21:00 SERVICE → OPH a zápis motohodin všech 5 boxů (Michal: „stejný skript jako na
--                ekonomiku, ale na motohodiny na každý den večer – je to servis v hlavním menu a pak záložka OPH“),
--   snimek     – „tlačítko zobrazit hlavní panel, abych viděl, že je vše OK“: jen snímek obrazovky, nic nezmáčkne.
-- K tomu: posyp „Není třeba sypat“, druhy karet ve flotilách (flotila / QR kód / zdarma – zaměstnanci nejsou dlužníci,
-- QR kódy zvlášť od firem, mytí zdarma jen pro informaci). Skript jde pustit znovu.

-- ---------------------------------------------------------------------
-- 1) Posyp: „Není třeba sypat“ (zkontroloval jsem, sypat se nemusí) – platí jako posyp, ozve se zase za 6 hodin
-- ---------------------------------------------------------------------
do $$
declare
  c text;
begin
  for c in select conname from pg_constraint where conrelid = 'public.posyp'::regclass and contype = 'c'
            and pg_get_constraintdef(oid) ilike '%druh%' loop
    execute format('alter table public.posyp drop constraint %I', c);
  end loop;
end $$;
alter table public.posyp add constraint posyp_druh_check check (druh in ('posyp', 'odhrnuti', 'nesypat'));

-- ---------------------------------------------------------------------
-- 2) Flotily: druh karty – flotila (firma, fakturuje se), QR kód (soukromá osoba, platí zvlášť), zdarma (zaměstnanci,
--    benefity: nikdy dluh, jen kolik umyli). Bez ručního nastavení podle skupiny v A5 (benefit/zdarma → zdarma).
-- ---------------------------------------------------------------------
alter table public.flotila_firma add column if not exists druh text;
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.flotila_firma'::regclass and conname = 'flotila_firma_druh_check') then
    alter table public.flotila_firma add constraint flotila_firma_druh_check check (druh is null or druh in ('flotila', 'qr', 'zdarma'));
  end if;
end $$;

-- karta bez jména v A5 jde pojmenovat ručně (zdroj 'rucne'; A5 ho pak nepřepíše)
do $$
declare
  c text;
begin
  for c in select conname from pg_constraint where conrelid = 'public.flotila_karta'::regclass and contype = 'c'
            and pg_get_constraintdef(oid) ilike '%zdroj%' loop
    execute format('alter table public.flotila_karta drop constraint %I', c);
  end loop;
end $$;
alter table public.flotila_karta add constraint flotila_karta_zdroj_check check (zdroj in ('a5', 'import', 'rucne'));

create or replace view public.flotila_druhy with (security_invoker = true) as
  select public.flotila_firma_klic(k.firma) as klic,
         coalesce(max(f.druh), case when bool_or(k.skupina ~* '(benefit|zdarma|zam[eě]stnan)') then 'zdarma'
                                    when bool_or(k.skupina ~* '(^|[^a-z])qr([^a-z]|$)') then 'qr' else 'flotila' end) as druh,
         max(f.druh) is not null as rucne
    from public.flotila_karta k
    left join public.flotila_firma f on f.klic = public.flotila_firma_klic(k.firma)
   where public.flotila_firma_klic(k.firma) is not null
   group by public.flotila_firma_klic(k.firma);
revoke all on public.flotila_druhy from anon, authenticated;

-- Fakturuje se: ručně, jinak podle skupiny v A5 – a nikdy kartám zdarma (platby z banky se k nim nepárují).
create or replace view public.flotila_fakturovane with (security_invoker = true) as
  select x.klic
    from (select public.flotila_firma_klic(k.firma) as klic, bool_or(k.skupina ilike '%faktur%') as podle_skupiny
            from public.flotila_karta k
           where public.flotila_firma_klic(k.firma) is not null
           group by public.flotila_firma_klic(k.firma)) x
    left join public.flotila_firma f on f.klic = x.klic
    left join public.flotila_druhy d on d.klic = x.klic
   where coalesce(f.fakturovat, x.podle_skupiny) and coalesce(d.druh, 'flotila') <> 'zdarma';
revoke all on public.flotila_fakturovane from anon, authenticated;

-- Druh ručně: 'flotila', 'qr', 'zdarma', nebo null = podle skupiny v A5 (jen správce)
create or replace function public.flotily_druh(p_firma text, p_druh text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.je_spravce() then raise exception 'Měnit může jen správce.'; end if;
  if p_druh is not null and p_druh not in ('flotila', 'qr', 'zdarma') then raise exception 'Neznámý druh karty.'; end if;
  if p_firma is null or not exists (select 1 from public.flotila_karta k where public.flotila_firma_klic(k.firma) = p_firma) then
    raise exception 'Firma nenalezena.';
  end if;
  insert into public.flotila_firma (klic, druh) values (p_firma, p_druh)
  on conflict (klic) do update set druh = excluded.druh, zmeneno = now();
end $$;

-- Karta, o které A5 nic neřeklo (jen osobní číslo): pojmenovat ji (třeba „ČENĚK Kralupy“) a rovnou určit druh.
create or replace function public.flotily_pojmenuj(p_osobni text, p_jmeno text, p_druh text default null) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_jmeno text := nullif(left(btrim(coalesce(p_jmeno, '')), 120), '');
  v_klic text;
begin
  if not public.je_spravce() then raise exception 'Měnit může jen správce.'; end if;
  if v_jmeno is null or public.flotila_klic(v_jmeno) is null then raise exception 'Napiš jméno (třeba „ČENĚK Kralupy“).'; end if;
  update public.flotila_karta set firma = v_jmeno, zdroj = 'rucne', zmeneno = now() where osobni = upper(btrim(coalesce(p_osobni, '')));
  if not found then raise exception 'Karta nenalezena.'; end if;
  v_klic := public.flotila_firma_klic(v_jmeno);
  if p_druh is not null then perform public.flotily_druh(v_klic, p_druh); end if;
  return v_klic;
end $$;

-- Výchozí druhy jednou (Michal 5. 12.: „vyřadit z nezaplacených zaměstnance – Jana, Michala, Michal, Čeněk a Radek“
-- a „neproplacené QR kódy nepřiřazovat k neproplaceným flotilám, ale rozlišit“): zaměstnanecké karty zdarma,
-- soukromé osoby (jméno místo firmy) jako QR kódy. Co správce změní v appce, už se nepřepíše.
do $$
begin
  if not exists (select 1 from public.nastaveni n where n.klic = 'flotily_druhy_029') then
    insert into public.flotila_firma (klic, druh)
    select x.klic, x.druh from (values
      ('jana kralupy', 'zdarma'), ('misa kralupy', 'zdarma'), ('michal kralupy', 'zdarma'),
      ('petr gabco', 'qr'), ('vladimir vaculcik', 'qr'), ('lukas', 'qr'), ('josef', 'qr'), ('roman', 'qr'), ('karel', 'qr'),
      ('veru', 'qr'), ('alexej eremias', 'qr'), ('michal meskan', 'qr'), ('tomas bialy', 'qr')) x (klic, druh)
    on conflict (klic) do update set druh = excluded.druh, zmeneno = now() where public.flotila_firma.druh is null;
    insert into public.nastaveni (klic, hodnota) values ('flotily_druhy_029', 'true'::jsonb);
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 3) Platby z A5 po dnech a zařízeních (vysavače kartou): posílá je server webu spolu s útratou karet (flotily_z_a5)
-- ---------------------------------------------------------------------
create table if not exists public.a5_den (
  den date not null,
  zarizeni text not null check (zarizeni ~ '^(box[1-5]|vys[1-4]?|jine)$'),
  karta numeric(12, 2) not null default 0 check (karta >= 0),       -- platební karta (terminál)
  osobni numeric(12, 2) not null default 0 check (osobni >= 0),     -- karta nebo QR kód s osobním číslem (flotily, QR, Klub, vouchery)
  pocet_karta int not null default 0 check (pocet_karta >= 0),
  pocet_osobni int not null default 0 check (pocet_osobni >= 0),
  primary key (den, zarizeni)
);
alter table public.a5_den enable row level security;
drop policy if exists a5_den_cte on public.a5_den;
create policy a5_den_cte on public.a5_den for select to authenticated using (public.je_spravce() or public.nahled_smi('trzby'));
revoke insert, update, delete, truncate on public.a5_den from anon, authenticated;
alter table public.flotila_stav add column if not exists a5_dny_od date;   -- od kdy má server platby po dnech

create or replace function public.flotily_z_a5(p_vyzva text, p_data jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_od date;
  v_karet int := 0;
  v_mesicu int := 0;
  v_dnu int := 0;
  v_dny_od date;
  v_par int;
begin
  if not (public.flotily_vyzva(p_vyzva) ->> 'ok')::boolean then raise exception 'Neplatná nebo prošlá výzva.'; end if;
  if jsonb_typeof(p_data) <> 'object' or length(p_data::text) > 1500000 then raise exception 'Data nemají správný tvar.'; end if;
  -- výzva platí jen jednou
  update public.flotila_stav set vyzva_otisk = null, vyzva_do = null where id = 1;
  v_od := nullif(p_data ->> 'od', '')::date;
  if v_od is null or extract(day from v_od) <> 1 then raise exception 'Chybí měsíc „od“.'; end if;

  -- karty: co A5 o osobě ví (prázdné hodnoty nepřepisují, co už je známé, třeba z importu; ruční jméno zůstane)
  insert into public.flotila_karta (osobni, karta, firma, spz, skupina, zdroj, zmeneno)
  select upper(left(trim(k ->> 'osobni'), 40)), nullif(regexp_replace(left(trim(k ->> 'karta'), 40), '^0+(?=[0-9])', ''), ''),
         nullif(left(trim(k ->> 'jmeno'), 120), ''), nullif(left(trim(k ->> 'prijmeni'), 120), ''), nullif(left(trim(k ->> 'skupina'), 120), ''), 'a5', now()
    from jsonb_array_elements(coalesce(p_data -> 'karty', '[]')) k
   where nullif(trim(k ->> 'osobni'), '') is not null
  on conflict (osobni) do update set
    karta = coalesce(excluded.karta, public.flotila_karta.karta),
    firma = case when public.flotila_karta.zdroj = 'rucne' then public.flotila_karta.firma else coalesce(excluded.firma, public.flotila_karta.firma) end,
    spz = coalesce(excluded.spz, public.flotila_karta.spz),
    skupina = coalesce(excluded.skupina, public.flotila_karta.skupina),
    zdroj = case when public.flotila_karta.zdroj = 'rucne' then 'rucne' when excluded.firma is not null then 'a5' else public.flotila_karta.zdroj end,
    zmeneno = now();
  get diagnostics v_karet = row_count;

  -- útrata: měsíce od v_od se nahradí tím, co poslal server (starší zůstanou)
  delete from public.flotila_utrata where mesic >= v_od;
  insert into public.flotila_utrata (osobni, mesic, castka, pocet)
  select upper(left(trim(u ->> 'osobni'), 40)), (u ->> 'mesic' || '-01')::date, round(sum((u ->> 'castka')::numeric), 2), sum(coalesce((u ->> 'pocet')::int, 0))
    from jsonb_array_elements(coalesce(p_data -> 'utrata', '[]')) u
   where (u ->> 'mesic') ~ '^\d{4}-\d{2}$' and (u ->> 'mesic' || '-01')::date >= v_od and nullif(trim(u ->> 'osobni'), '') is not null
   group by 1, 2
  on conflict (osobni, mesic) do update set castka = excluded.castka, pocet = excluded.pocet;
  get diagnostics v_mesicu = row_count;
  -- osoba, o které zatím nic nevíme (A5 nedovolí číst osoby), aspoň s číslem karty
  insert into public.flotila_karta (osobni, karta, zdroj)
  select distinct on (upper(trim(u ->> 'osobni'))) upper(left(trim(u ->> 'osobni'), 40)),
         nullif(regexp_replace(left(trim(u ->> 'karta'), 40), '^0+(?=[0-9])', ''), ''), 'a5'
    from jsonb_array_elements(coalesce(p_data -> 'utrata', '[]')) u
   where nullif(trim(u ->> 'osobni'), '') is not null
  on conflict (osobni) do nothing;

  -- platby po dnech a zařízeních (server od verze 1.38): dny od „dny_od“ se nahradí, starší zůstanou
  v_dny_od := case when (p_data ->> 'dny_od') ~ '^\d{4}-\d{2}-\d{2}$' then (p_data ->> 'dny_od')::date end;
  if v_dny_od is not null and jsonb_typeof(p_data -> 'dny') = 'array' then
    delete from public.a5_den where den >= v_dny_od;
    insert into public.a5_den (den, zarizeni, karta, osobni, pocet_karta, pocet_osobni)
    select (d ->> 'den')::date, d ->> 'zarizeni',
           round(sum(greatest(coalesce((d ->> 'karta')::numeric, 0), 0)), 2), round(sum(greatest(coalesce((d ->> 'osobni')::numeric, 0), 0)), 2),
           sum(greatest(coalesce((d ->> 'pocet_karta')::int, 0), 0)), sum(greatest(coalesce((d ->> 'pocet_osobni')::int, 0), 0))
      from jsonb_array_elements(p_data -> 'dny') d
     where (d ->> 'den') ~ '^\d{4}-\d{2}-\d{2}$' and (d ->> 'den')::date >= v_dny_od and (d ->> 'den')::date <= public.dnes()
       and (d ->> 'zarizeni') ~ '^(box[1-5]|vys[1-4]?|jine)$'
     group by 1, 2;
    get diagnostics v_dnu = row_count;
  end if;

  update public.flotila_stav set
    a5_stazeno = now(),
    a5_od = nullif(p_data ->> 'historie_od', '')::date,
    a5_dny_od = coalesce(least(a5_dny_od, v_dny_od), v_dny_od, a5_dny_od),
    a5_karet = (select count(distinct osobni) from public.flotila_utrata where mesic >= v_od),
    a5_chyba = nullif(left(p_data ->> 'chyba', 300), ''),
    osoby = nullif(left(p_data ->> 'osoby', 20), '')
  where id = 1;
  v_par := public.flotily_paruj();
  return jsonb_build_object('ok', true, 'karet', v_karet, 'radku', v_mesicu, 'dnu', v_dnu, 'sparovano', v_par);
end $$;

-- Přehled pro appku: navíc druh každé firmy (a jestli je ruční) a od kdy jsou platby po dnech
create or replace function public.flotily_data() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s public.flotila_stav;
begin
  if not (public.je_spravce() or public.nahled_smi('trzby')) then raise exception 'Flotily vidí jen správce.'; end if;
  if public.je_spravce() then perform public.flotily_paruj(); end if;
  select * into s from public.flotila_stav where id = 1;
  return jsonb_build_object(
    'stav', jsonb_build_object('od', s.od, 'splatnost_dni', s.splatnost_dni, 'tolerance_pct', s.tolerance_pct,
      'a5_stazeno', s.a5_stazeno, 'a5_od', s.a5_od, 'a5_dny_od', s.a5_dny_od, 'a5_karet', s.a5_karet, 'a5_chyba', s.a5_chyba, 'osoby', s.osoby,
      'pozadano', s.pozadano,
      'fio_stazeno', (select f.posledni_uspech from public.ucet_fio f where f.id = 1),
      'fio_do', (select f.stazeno_do from public.ucet_fio f where f.id = 1),
      'fio_chyba', (select f.chyba from public.ucet_fio f where f.id = 1),
      'fio_pripojeno', (select f.pripojeno is not null from public.ucet_fio f where f.id = 1)),
    'karty', coalesce((select jsonb_agg(jsonb_build_object('osobni', k.osobni, 'karta', k.karta, 'firma', k.firma, 'spz', k.spz,
        'skupina', k.skupina, 'zdroj', k.zdroj, 'klic', public.flotila_firma_klic(k.firma)) order by k.firma, k.spz)
      from public.flotila_karta k
     where exists (select 1 from public.flotila_utrata u where u.osobni = k.osobni and u.mesic >= s.od)), '[]'),
    'utrata', coalesce((select jsonb_agg(jsonb_build_object('osobni', u.osobni, 'mesic', u.mesic, 'castka', u.castka, 'pocet', u.pocet))
      from public.flotila_utrata u where u.mesic >= s.od), '[]'),
    'firmy', coalesce((select jsonb_agg(jsonb_build_object('klic', f.klic, 'ucty', f.ucty, 'fakturovat', f.fakturovat, 'druh', f.druh, 'poznamka', f.poznamka))
      from public.flotila_firma f), '[]'),
    'fakturovane', coalesce((select jsonb_agg(ff.klic) from public.flotila_fakturovane ff), '[]'),
    'druhy', coalesce((select jsonb_object_agg(d.klic, d.druh) from public.flotila_druhy d), '{}'),
    'alias', coalesce((select jsonb_object_agg(a.klic, a.hlavni) from public.flotila_alias a), '{}'),
    'platby', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'datum', u.datum, 'castka', u.castka, 'protiucet', u.protiucet,
        'nazev', u.nazev_protiuctu, 'vs', u.vs, 'zprava', u.zprava, 'firma', fp.firma, 'rucne', fp.rucne,
        'prirazeno', fp.pohyb is not null) order by u.datum desc, u.id desc)
      from public.ucet_pohyb u left join public.flotila_platba fp on fp.pohyb = u.id
     where u.castka > 0 and u.datum >= s.od), '[]'),
    'mesice', coalesce((select jsonb_agg(jsonb_build_object('firma', m.firma, 'mesic', m.mesic, 'stav', m.stav, 'poznamka', m.poznamka))
      from public.flotila_mesic m), '[]'));
end $$;

revoke all on function public.flotily_druh(text, text), public.flotily_pojmenuj(text, text, text), public.flotily_z_a5(text, jsonb),
  public.flotily_data() from public, anon, authenticated;
grant execute on function public.flotily_z_a5(text, jsonb) to anon, authenticated;
grant execute on function public.flotily_druh(text, text), public.flotily_pojmenuj(text, text, text), public.flotily_data() to authenticated;

-- ---------------------------------------------------------------------
-- 4) Robot panelu s příkazy: ekonomika (tržby), motohodiny (každý večer), snímek (jak panel teď vypadá)
-- ---------------------------------------------------------------------
alter table public.robot_beh add column if not exists prikaz text not null default 'ekonomika';
alter table public.robot_beh add column if not exists obrazky text[] not null default '{}';   -- cesty ve fotky/ (snímek, motohodiny, co robot viděl při chybě)
alter table public.robot_beh add column if not exists vysledek jsonb;                          -- motohodiny: přečtené a zapsané hodnoty
do $$
declare
  c text;
begin
  for c in select conname from pg_constraint where conrelid = 'public.robot_beh'::regclass and contype = 'c'
            and (pg_get_constraintdef(oid) ilike '%duvod%' or pg_get_constraintdef(oid) ilike '%prikaz%') loop
    execute format('alter table public.robot_beh drop constraint %I', c);
  end loop;
end $$;
alter table public.robot_beh add constraint robot_beh_duvod_check check (duvod in ('rucne', 'konec_mesice', 'denne'));
alter table public.robot_beh add constraint robot_beh_prikaz_check check (prikaz in ('ekonomika', 'motohodiny', 'snimek'));

-- Řekne GitHubu, ať robota spustí s příkazem. Bez tokenu jen zapíše, proč se nespustil.
drop function if exists public.robot_spust(text, uuid, timestamptz);
create or replace function public.robot_spust(p_duvod text, p_spustil uuid default null, p_ted timestamptz default now(),
  p_prikaz text default 'ekonomika') returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_token text;
  v_id uuid;
  v_pozadavek bigint;
begin
  select ds.decrypted_secret into v_token from vault.decrypted_secrets ds where ds.name = 'github_robot_token';
  insert into public.robot_beh (spusteno, duvod, prikaz, spustil, stav, zprava)
  values (p_ted, p_duvod, coalesce(p_prikaz, 'ekonomika'), p_spustil, case when v_token is null then 'chyba' else 'ceka' end,
          case when v_token is null then 'Robot se nespustil: chybí GitHub token (Správa → Nastavení → 🤖 Bot tržeb).' end)
  returning id into v_id;
  if v_token is null then return v_id; end if;
  v_pozadavek := net.http_post(
    url := 'https://api.github.com/repos/myckakralupy-coder/mycka-servis/actions/workflows/panel-robot.yml/dispatches',
    body := jsonb_build_object('ref', 'main', 'inputs', jsonb_build_object('beh', v_id::text, 'duvod', p_duvod, 'prikaz', coalesce(p_prikaz, 'ekonomika'))),
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_token, 'Accept', 'application/vnd.github+json',
      'X-GitHub-Api-Version', '2022-11-28', 'User-Agent', 'mycka-servis', 'Content-Type', 'application/json'),
    timeout_milliseconds := 20000);
  update public.robot_beh b set pozadavek = v_pozadavek where b.id = v_id;
  return v_id;
end $$;

-- Tlačítka v appce (jen správce): Tržby → Počítadla (ekonomika), Servis → Panel myčky (motohodiny, snímek).
-- Když robot zrovna běží, druhý se nespustí.
drop function if exists public.spustit_robota();
create or replace function public.spustit_robota(p_prikaz text default 'ekonomika') returns uuid
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.je_spravce() then raise exception 'Robota spouští jen správce.'; end if;
  if coalesce(p_prikaz, '') not in ('ekonomika', 'motohodiny', 'snimek') then raise exception 'Tohle robot neumí.'; end if;
  perform public.robot_dorovnej();
  if exists (select 1 from public.robot_beh b where b.stav in ('ceka', 'bezi')) then
    raise exception 'Robot už běží – výsledek bude do pár minut.';
  end if;
  return public.robot_spust('rucne', auth.uid(), now(), p_prikaz);
end $$;

-- Stav pro appku: je token, posledních 10 běhů (bez id požadavku), poslední snímek panelu a nastavení večerního čtení.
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
    'behy', coalesce((select jsonb_agg(to_jsonb(x) - 'pozadavek' order by x.spusteno desc)
                      from (select * from public.robot_beh r order by r.spusteno desc limit 10) x), '[]'::jsonb));
end $$;

-- Poslední den v měsíci ve 23:30 (a ve 23:45 ještě jednou) – jen tržby z Ekonomiky
create or replace function public.robot_konec_mesice(p_ted timestamptz default now()) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_ted timestamp := p_ted at time zone 'Europe/Prague';
begin
  if extract(day from v_ted + interval '1 day') <> 1 or v_ted::time < time '23:30' then return null; end if;
  perform public.robot_dorovnej();
  if exists (select 1 from public.robot_beh b where b.duvod = 'konec_mesice' and b.stav in ('ceka', 'bezi', 'hotovo')
             and (b.spusteno at time zone 'Europe/Prague')::date = v_ted::date) then
    return null;
  end if;
  return public.robot_spust('konec_mesice', null, p_ted, 'ekonomika');
end $$;

-- Každý večer ve 21:00 motohodiny (pg_cron každou čtvrthodinu mezi 21 a 22 h): když první pokus nedopadne, zkusí to
-- ještě jednou; když zrovna běží jiný příkaz, počká na další čtvrthodinu. Vypnout jde v appce (nastaveni.robot_motohodiny).
create or replace function public.robot_denne(p_ted timestamptz default now()) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_ted timestamp := p_ted at time zone 'Europe/Prague';
begin
  if v_ted::time < time '21:00' or v_ted::time >= time '22:00' then return null; end if;
  if not coalesce((select n.hodnota = 'true'::jsonb from public.nastaveni n where n.klic = 'robot_motohodiny'), true) then return null; end if;
  perform public.robot_dorovnej();
  if exists (select 1 from public.robot_beh b where b.prikaz = 'motohodiny' and b.stav in ('ceka', 'bezi', 'hotovo')
             and (b.spusteno at time zone 'Europe/Prague')::date = v_ted::date) then
    return null;
  end if;
  if (select count(*) from public.robot_beh b where b.prikaz = 'motohodiny' and b.duvod = 'denne'
        and (b.spusteno at time zone 'Europe/Prague')::date = v_ted::date) >= 2 then
    return null;
  end if;
  if exists (select 1 from public.robot_beh b where b.stav in ('ceka', 'bezi')) then return null; end if;
  return public.robot_spust('denne', null, p_ted, 'motohodiny');
end $$;

-- Motohodiny od robota (volá jen schránka panel-bot klíčem služby): zapíše odečet všech boxů s fotkou obrazovky OPH.
-- Hlídá to samé jako appka: menší než minule ani víc než 24 mth za den být nesmí. Odečet, který dnes zapsal člověk,
-- robot nepřepíše (ráno opsané počítadlo zůstane); robotův odečet člověk přepsat smí.
create or replace function public.robot_motohodiny(p_beh uuid, p_hodnoty jsonb, p_fotka text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_den date := public.dnes();
  b record;
  v_text text;
  v numeric;
  predtim record;
  v_dnes public.odecet;
  v_ulozeno text[] := '{}';
  v_preskoceno jsonb := '{}'::jsonb;
  v_fotky text[] := case when p_fotka ~ '^motohodiny/[A-Za-z0-9._-]+$' then array[p_fotka] else '{}'::text[] end;
begin
  if not exists (select 1 from public.robot_beh r where r.id = p_beh and r.prikaz = 'motohodiny' and r.stav in ('ceka', 'bezi')) then
    raise exception 'Takový běh robota není (nebo už skončil).';
  end if;
  if jsonb_typeof(p_hodnoty) <> 'object' then raise exception 'Motohodiny nemají správný tvar.'; end if;
  for b in select m.id, m.nazev from public.misto m where m.id in ('box1', 'box2', 'box3', 'box4', 'box5') order by m.id loop
    v_text := p_hodnoty ->> b.id;
    if v_text is null then
      v_preskoceno := v_preskoceno || jsonb_build_object(b.id, 'nepřečteno');
      continue;
    end if;
    if v_text !~ '^\d{1,7}(\.\d{1,2})?$' then
      v_preskoceno := v_preskoceno || jsonb_build_object(b.id, 'nesmyslné číslo');
      continue;
    end if;
    v := v_text::numeric;
    select o.datum, o.mth into predtim from public.odecet o where o.misto_id = b.id and o.datum < v_den order by o.datum desc limit 1;
    if found and (v < predtim.mth or v - predtim.mth > 24 * (v_den - predtim.datum)) then
      v_preskoceno := v_preskoceno || jsonb_build_object(b.id, format('nesedí s odečtem %s (%s)', to_char(predtim.datum, 'FMDD. FMMM.'), predtim.mth));
      continue;
    end if;
    select * into v_dnes from public.odecet o where o.misto_id = b.id and o.datum = v_den;
    if found and coalesce(v_dnes.zdroj, '') <> 'robot' then
      v_preskoceno := v_preskoceno || jsonb_build_object(b.id, 'dnes už zapsal člověk');
      continue;
    end if;
    insert into public.odecet (misto_id, datum, mth, zapsal, zapsano, fotky, zdroj)
    values (b.id, v_den, v, null, now(), v_fotky, 'robot')
    on conflict (misto_id, datum) do update set mth = excluded.mth, zapsal = null, zapsano = now(), fotky = excluded.fotky, zdroj = 'robot';
    v_ulozeno := v_ulozeno || b.id;
  end loop;
  update public.robot_beh r set
    vysledek = jsonb_build_object('den', v_den, 'hodnoty', p_hodnoty, 'ulozeno', to_jsonb(v_ulozeno), 'preskoceno', v_preskoceno),
    obrazky = case when cardinality(v_fotky) > 0 then v_fotky else r.obrazky end,
    zmeneno = now()
   where r.id = p_beh;
  return jsonb_build_object('ulozeno', to_jsonb(v_ulozeno), 'preskoceno', v_preskoceno);
end $$;

revoke all on function public.robot_spust(text, uuid, timestamptz, text), public.spustit_robota(text), public.stav_robota(),
  public.robot_konec_mesice(timestamptz), public.robot_denne(timestamptz), public.robot_motohodiny(uuid, jsonb, text)
  from public, anon, authenticated;
grant execute on function public.spustit_robota(text), public.stav_robota() to authenticated;
grant execute on function public.robot_motohodiny(uuid, jsonb, text) to service_role;

-- UTC 19:00–20:45 po čtvrthodinách: v zimě je to v Praze 20:00–21:45, v létě 21:00–22:45; funkce si 21. hodinu hlídá sama.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    execute 'create extension if not exists pg_cron with schema pg_catalog';
    perform cron.schedule('robot-motohodiny', '0,15,30,45 19,20 * * *', 'select public.robot_denne()');
  end if;
end $$;
