-- Modem na myčce a jeho data (Michal 15. 12. 2026: „Zjisti co může být za problém že se modem vždy po několika
-- přihlášeních deaktivuje.“).
--
-- Co se stalo: modem Ewon (LTE, SIM s daty na měsíc) drží spojení s Talk2M. Běžně spotřebuje asi 100 MB měsíčně, ale
-- otevřená vzdálená obrazovka panelu bere data pořád. Robot ji od 7. 12. držel otevřenou 28 hodin v kuse a modem pak
-- zůstal bez internetu (M2Web: „Offline since 2026-12-08T20:46Z“). Robot to potom zkoušel dál každou půlhodinu.
--
-- • Robot po každém běhu hlásí, jestli byl modem online a kolik dat obrazovka panelu stála (robot_spojeni).
-- • Když je modem offline, pravidelná kontrola to zkusí jen jednou za 6 hodin a večerní motohodiny jednou. Správci přijde
--   jedno oznámení o výpadku (ne každé čtení zvlášť) a jedno, až modem zase naskočí.
-- • Pravidelná kontrola má měsíční příděl dat (nastavení robot_data_limit_mb, výchozí 1500 MB, 0 = bez limitu). Když
--   dojde, do konce měsíce se přestane – motohodiny, tržby konce měsíce a tlačítka jedou dál.
-- • Hlídač (robot trvale přihlášený v M2Web, db/038) se spouští jen při kontrole častější než jednou za hodinu a obrazovku
--   panelu otevírá jen na jeden běh.
-- Skript jde pustit znovu.

create table if not exists public.robot_modem (
  id int primary key default 1 check (id = 1),
  stav text check (stav in ('online', 'offline')),
  od timestamptz,                -- offline od (podle M2Web)
  zjisteno timestamptz,          -- kdy to robot naposledy viděl
  naposledy_online timestamptz
);
insert into public.robot_modem (id) values (1) on conflict (id) do nothing;
alter table public.robot_modem enable row level security;
drop policy if exists robot_modem_cteni on public.robot_modem;
create policy robot_modem_cteni on public.robot_modem for select to authenticated using (public.je_spravce());
revoke insert, update, delete, truncate on public.robot_modem from anon, authenticated;

-- Data za měsíc (samostatně, protože běhy robota se po 14 dnech mažou)
create table if not exists public.robot_data (
  mesic date primary key check (extract(day from mesic) = 1),
  bajtu bigint not null default 0 check (bajtu >= 0),
  sekund int not null default 0 check (sekund >= 0),
  spojeni int not null default 0 check (spojeni >= 0)
);
alter table public.robot_data enable row level security;
drop policy if exists robot_data_cteni on public.robot_data;
create policy robot_data_cteni on public.robot_data for select to authenticated using (public.je_spravce());
revoke insert, update, delete, truncate on public.robot_data from anon, authenticated;

-- Měsíční příděl dat pro pravidelnou kontrolu v MB (0 = bez limitu).
create or replace function public.robot_data_limit_mb() returns int
language plpgsql stable security definer set search_path = '' as $$
declare
  v numeric;
begin
  select (n.hodnota #>> '{}')::numeric into v from public.nastaveni n where n.klic = 'robot_data_limit_mb';
  return case when v is null then 1500 else least(greatest(v, 0), 1000000)::int end;
exception when others then
  return 1500;
end $$;

create or replace function public.robot_data_dosla(p_ted timestamptz default now()) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.robot_data_limit_mb() > 0 and coalesce((select d.bajtu from public.robot_data d
    where d.mesic = date_trunc('month', p_ted at time zone 'Europe/Prague')::date), 0) >= public.robot_data_limit_mb()::bigint * 1000000
$$;

-- Robot hlásí, jak dopadlo spojení s panelem (z GitHubu, s klíčem bota).
create or replace function public.robot_spojeni(p_klic text, p_stav text, p_od timestamptz default null, p_bajtu bigint default 0,
  p_sekund int default 0) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  m public.robot_modem;
  v_od timestamptz;
begin
  if not public.robot_klic_bota(p_klic) then raise exception 'Špatný klíč bota.'; end if;
  if p_stav is null or p_stav not in ('online', 'offline') then raise exception 'Špatný stav modemu.'; end if;
  insert into public.robot_modem (id) values (1) on conflict (id) do nothing;
  select * into m from public.robot_modem x where x.id = 1 for update;
  if p_stav = 'offline' then
    v_od := least(coalesce(p_od, case when m.stav = 'offline' then m.od end, now()), now());
    update public.robot_modem x set stav = 'offline', od = v_od, zjisteno = now() where x.id = 1;
    perform public.hlidac_ohlas('modem:' || to_char(v_od at time zone 'UTC', 'YYYY-MM-DD HH24:MI'), 'Modem na myčce je bez internetu',
      'M2Web ho hlásí jako offline od ' || to_char(v_od at time zone 'Europe/Prague', 'FMDD. FMMM. HH24:MI')
      || '. Podívej se v Moje O2 na data jeho SIM: když došla, jdou dokoupit. Když tam jsou, zamkl se nejspíš účet Talk2M (zdarma má 3 GB za měsíc). Obojí se obnoví prvního. Motohodiny zatím opište nebo vyfoťte v rutině. Až modem naskočí, dám vědět.',
      interval '7 days');
  else
    update public.robot_modem x set stav = 'online', od = null, zjisteno = now(), naposledy_online = now() where x.id = 1;
    if m.stav = 'offline' then
      perform public.hlidac_ohlas('modem:online', 'Modem na myčce zase běží',
        'Bez internetu byl od ' || to_char(m.od at time zone 'Europe/Prague', 'FMDD. FMMM. HH24:MI') || '. Robot zase čte panel.', interval '1 hour');
    end if;
  end if;
  if coalesce(p_bajtu, 0) > 0 then
    insert into public.robot_data as d (mesic, bajtu, sekund, spojeni)
    values (date_trunc('month', now() at time zone 'Europe/Prague')::date, least(p_bajtu, 20000000000), least(greatest(coalesce(p_sekund, 0), 0), 86400), 1)
    on conflict (mesic) do update set bajtu = d.bajtu + excluded.bajtu, sekund = d.sekund + excluded.sekund, spojeni = d.spojeni + 1;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Hlídač: když modem nemá internet, stačí jedno oznámení o modemu – ne každá kontrola a motohodiny zvlášť.
-- Tržby konce měsíce se hlásí vždycky, ty se musí na panelu opsat v ten den.
-- ---------------------------------------------------------------------
create or replace function public.hlidac_ohlas(p_klic text, p_nazev text, p_text text default null,
  p_pauza interval default interval '6 hours') returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_klic text := left(btrim(coalesce(p_klic, '')), 80);
  v_id uuid;
  v_poz bigint;
begin
  if v_klic = '' or btrim(coalesce(p_nazev, '')) = '' then return null; end if;
  if v_klic like 'robot:%' and p_nazev not ilike '%ekonomik%'
     and exists (select 1 from public.robot_modem m where m.id = 1 and m.stav = 'offline' and m.zjisteno > now() - interval '26 hours') then
    return null;
  end if;
  if exists (select 1 from public.hlidac h where h.klic = v_klic and h.vytvoreno > now() - p_pauza) then return null; end if;
  insert into public.hlidac (zdroj, klic, nazev, text) values ('servis', v_klic, left(btrim(p_nazev), 120), nullif(left(btrim(coalesce(p_text, '')), 500), ''))
  returning id into v_id;
  delete from public.hlidac h where h.vytvoreno < now() - interval '60 days';
  begin
    v_poz := public.web_poslat('INSERT', 'hlidac', jsonb_build_object('id', v_id, 'nazev', left(btrim(p_nazev), 120),
      'text', nullif(left(btrim(coalesce(p_text, '')), 500), ''), 'kdy', now()), null);
  exception when others then
    v_poz := null;
  end;
  update public.hlidac h set odeslano = v_poz is not null where h.id = v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Pravidelná kontrola (db/035) + modem offline a příděl dat
-- ---------------------------------------------------------------------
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
  -- modem je bez internetu: stačí se podívat jednou za 6 hodin, jestli nenaskočil (db/053)
  if exists (select 1 from public.robot_modem m where m.id = 1 and m.stav = 'offline' and m.zjisteno > p_ted - interval '5 hours 50 minutes') then return null; end if;
  -- někdo je v práci (otevřená docházka jako v appce: příchod dnes, nebo za posledních 8 hodin bez odchodu) → nic
  if exists (select 1 from public.dochazka d
              where d.odchod is null and (d.den = v_ted::date or d.prichod > p_ted - interval '8 hours')) then
    return null;
  end if;
  -- měsíční příděl dat modemu je pryč: do konce měsíce jen motohodiny, tržby a tlačítka (db/053)
  if public.robot_data_dosla(p_ted) then
    perform public.hlidac_ohlas('robot-data:' || to_char(v_ted, 'YYYY-MM'), 'Kontrola panelu končí do konce měsíce',
      format('Robot za tento měsíc protáhl modemem %s MB, víc pravidelná kontrola nesmí, ať modemu nedojdou data na SIM. Motohodiny čte dál. Příděl změníš v Servis → Panel → Modem.',
        public.robot_data_limit_mb()), interval '31 days');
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

-- Večerní motohodiny (db/029): když modem před chvílí neměl internet, druhý pokus nemá smysl.
create or replace function public.robot_denne(p_ted timestamptz default now()) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_ted timestamp := p_ted at time zone 'Europe/Prague';
begin
  if v_ted::time < time '21:00' or v_ted::time >= time '22:00' then return null; end if;
  if not coalesce((select n.hodnota = 'true'::jsonb from public.nastaveni n where n.klic = 'robot_motohodiny'), true) then return null; end if;
  if exists (select 1 from public.robot_modem m where m.id = 1 and m.stav = 'offline' and m.zjisteno > p_ted - interval '50 minutes') then return null; end if;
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

-- Řekne GitHubu, ať robota spustí (db/038); trvale přihlášeného hlídače jen při kontrole častější než jednou za hodinu.
create or replace function public.robot_spust(p_duvod text, p_spustil uuid default null, p_ted timestamptz default now(),
  p_prikaz text default 'ekonomika') returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_token boolean := exists (select 1 from vault.secrets s where s.name = 'github_robot_token');
  v_id uuid;
  v_hlidac uuid;
begin
  if v_token and public.robot_hlidac_zapnuty() then
    v_hlidac := public.robot_hlidac_zivy();
    if v_hlidac is null and p_prikaz = 'kontrola' and p_duvod = 'kontrola' and public.robot_kontrola_interval() < 60 then
      v_hlidac := public.robot_hlidac_spust(p_ted);
    end if;
  end if;
  insert into public.robot_beh (spusteno, duvod, prikaz, spustil, stav, zprava, hlidac)
  values (p_ted, p_duvod, coalesce(p_prikaz, 'ekonomika'), p_spustil, case when v_token then 'ceka' else 'chyba' end,
          case when not v_token then 'Robot se nespustil: chybí GitHub token (Správa → Nastavení → 🤖 Bot tržeb).' end, v_hlidac)
  returning id into v_id;
  if not v_token or v_hlidac is not null then return v_id; end if;
  update public.robot_beh b set pozadavek = public.robot_github(v_id, p_duvod, coalesce(p_prikaz, 'ekonomika')) where b.id = v_id;
  return v_id;
end $$;

-- Modem a data pro appku (Servis → Panel)
create or replace function public.stav_modemu() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_mesic date := date_trunc('month', now() at time zone 'Europe/Prague')::date;
begin
  if not (public.je_spravce() or public.nahled_smi('trzby')) then raise exception 'Stav modemu vidí jen správce.'; end if;
  return jsonb_build_object(
    'modem', (select to_jsonb(m) - 'id' from public.robot_modem m where m.id = 1),
    'limit_mb', public.robot_data_limit_mb(),
    'data', (select to_jsonb(d) from public.robot_data d where d.mesic = v_mesic),
    'minuly', (select to_jsonb(d) from public.robot_data d where d.mesic = (v_mesic - interval '1 month')::date));
end $$;

revoke all on function public.robot_data_limit_mb(), public.robot_data_dosla(timestamptz), public.hlidac_ohlas(text, text, text, interval),
  public.robot_kontrola_plan(timestamptz), public.robot_denne(timestamptz), public.robot_spust(text, uuid, timestamptz, text) from public, anon, authenticated;
-- robot volá s veřejným klíčem appky + klíčem bota (jako robot_stav)
revoke all on function public.robot_spojeni(text, text, timestamptz, bigint, int), public.stav_modemu() from public;
grant execute on function public.robot_spojeni(text, text, timestamptz, bigint, int) to anon, authenticated;
revoke all on function public.stav_modemu() from anon;
grant execute on function public.stav_modemu() to authenticated;
