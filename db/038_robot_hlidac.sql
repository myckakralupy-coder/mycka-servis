-- Robot panelu jako hlídač, který zůstává přihlášený (Michal 7. 12. 2026: „robot by mohl zůstávat přihlášený kvůli
-- zjednodušení a přihlašovat se jen, když bude odhlášený“ – „myslím na panel a focení systému“ – „kdyby zůstával
-- přihlášený, udělej ještě po 5 minutách do výběru“).
--
-- • Hlídač = jeden běh robota na GitHubu (prikaz hlidac), který zůstane přihlášený v M2Web až 5 h 40 min. Každých
--   ~20 s se databáze zeptá, co dělat (robot_hlidac_dalsi): když čeká běh robota (kontrola, snímek, motohodiny,
--   ekonomika), hned ho udělá. Vzdálenou obrazovku panelu drží otevřenou a jen fotí (Michal: „může být úplně přihlášený
--   a jen fotit“); když spojení spadne nebo ho M2Web odhlásí, připojí se znovu.
-- • robot_spust: když hlídač žije (nebo se právě spouští), nový běh jen zapíše s hlidac = jeho id a GitHub nevolá –
--   hlídač si ho vezme do pár vteřin. Plánovaná kontrola hlídače sama spustí, když neběží; ostatní příkazy bez hlídače
--   běží jako dřív (samostatný běh). Vypnout jde nastavením robot_hlidac = false (pak všechno jako dřív).
-- • Hlídač skončí sám: po 5 h 40 min (GitHub dovolí 6 h), když je kontrola vypnutá, nebo když je někdo v práci a nic
--   nečeká. Další kontrola ho zase spustí.
-- • Interval kontroly nově i 5 minut.
-- Skript jde pustit znovu.

create table if not exists public.robot_hlidac (
  id uuid primary key default gen_random_uuid(),
  spusteno timestamptz not null default now(),
  stav text not null default 'ceka' check (stav in ('ceka', 'bezi', 'konec')),
  signal timestamptz,                       -- kdy se naposledy ozval
  konec timestamptz,
  zprava text check (char_length(zprava) <= 300),
  pozadavek bigint,
  behu int not null default 0               -- kolik běhů robota udělal
);
create index if not exists robot_hlidac_spusteno on public.robot_hlidac (spusteno desc);
alter table public.robot_hlidac enable row level security;
drop policy if exists robot_hlidac_cteni on public.robot_hlidac;
create policy robot_hlidac_cteni on public.robot_hlidac for select to authenticated using (public.je_spravce());
revoke insert, update, delete, truncate on public.robot_hlidac from anon, authenticated;

alter table public.robot_beh add column if not exists hlidac uuid references public.robot_hlidac (id) on delete set null;
create index if not exists robot_beh_hlidac on public.robot_beh (hlidac, stav);

-- ---------------------------------------------------------------------
-- Interval kontroly: i 5 minut
-- ---------------------------------------------------------------------
create or replace function public.robot_kontrola_interval() returns int
language plpgsql stable security definer set search_path = '' as $$
declare
  v numeric;
begin
  select (n.hodnota #>> '{}')::numeric into v from public.nastaveni n where n.klic = 'robot_kontrola_interval';
  if v in (5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 360) then return v::int; end if;
  return 30;
exception when others then
  return 30;
end $$;

-- ---------------------------------------------------------------------
-- Hlídač: živý, spuštění, odeslání běhu na GitHub
-- ---------------------------------------------------------------------
create or replace function public.robot_hlidac_zapnuty() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select n.hodnota = 'true'::jsonb from public.nastaveni n where n.klic = 'robot_hlidac'), true)
$$;

-- Hlídač, který právě běží (ozval se do 3 minut, nebo zrovna dělá běh, který se hlásil do 10 minut), nebo se spouští
-- (do 8 minut od spuštění). Jinak null.
create or replace function public.robot_hlidac_zivy() returns uuid
language sql stable security definer set search_path = '' as $$
  select h.id from public.robot_hlidac h
   where h.konec is null
     and ((h.stav = 'bezi' and (h.signal > now() - interval '3 minutes'
                                or exists (select 1 from public.robot_beh b where b.hlidac = h.id and b.stav = 'bezi' and b.zmeneno > now() - interval '10 minutes')))
          or (h.stav = 'ceka' and h.spusteno > now() - interval '8 minutes'))
   order by h.spusteno desc limit 1
$$;

-- Pošle GitHubu požadavek na běh workflow robota. Vrací id požadavku (pg_net), bez tokenu null.
create or replace function public.robot_github(p_beh uuid, p_duvod text, p_prikaz text) returns bigint
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_token text;
begin
  select ds.decrypted_secret into v_token from vault.decrypted_secrets ds where ds.name = 'github_robot_token';
  if v_token is null then return null; end if;
  return net.http_post(
    url := 'https://api.github.com/repos/myckakralupy-coder/mycka-servis/actions/workflows/panel-robot.yml/dispatches',
    body := jsonb_build_object('ref', 'main', 'inputs', jsonb_build_object('beh', p_beh::text, 'duvod', p_duvod, 'prikaz', p_prikaz)),
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_token, 'Accept', 'application/vnd.github+json',
      'X-GitHub-Api-Version', '2022-11-28', 'User-Agent', 'mycka-servis', 'Content-Type', 'application/json'),
    timeout_milliseconds := 20000);
end $$;

create or replace function public.robot_hlidac_spust(p_ted timestamptz default now()) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if not exists (select 1 from vault.secrets s where s.name = 'github_robot_token') then return null; end if;
  -- starší hlídače, které se odmlčely, uzavřít
  update public.robot_hlidac h set stav = 'konec', konec = now(), zprava = coalesce(h.zprava, 'Přestal se ozývat.')
   where h.konec is null and h.id is distinct from public.robot_hlidac_zivy();
  insert into public.robot_hlidac (spusteno) values (p_ted) returning id into v_id;
  update public.robot_hlidac h set pozadavek = public.robot_github(v_id, 'kontrola', 'hlidac') where h.id = v_id;
  delete from public.robot_hlidac h where h.konec < now() - interval '14 days'
    and not exists (select 1 from public.robot_beh b where b.hlidac = h.id);
  return v_id;
end $$;

-- Řekne GitHubu, ať robota spustí s příkazem – nebo ho dá hlídači, když běží (db/038). Bez tokenu jen zapíše proč ne.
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
    -- plánovaná kontrola hlídače sama spustí (ostatní příkazy bez hlídače běží samostatně jako dřív)
    if v_hlidac is null and p_prikaz = 'kontrola' and p_duvod = 'kontrola' then v_hlidac := public.robot_hlidac_spust(p_ted); end if;
  end if;
  insert into public.robot_beh (spusteno, duvod, prikaz, spustil, stav, zprava, hlidac)
  values (p_ted, p_duvod, coalesce(p_prikaz, 'ekonomika'), p_spustil, case when v_token then 'ceka' else 'chyba' end,
          case when not v_token then 'Robot se nespustil: chybí GitHub token (Správa → Nastavení → 🤖 Bot tržeb).' end, v_hlidac)
  returning id into v_id;
  if not v_token or v_hlidac is not null then return v_id; end if;
  update public.robot_beh b set pozadavek = public.robot_github(v_id, p_duvod, coalesce(p_prikaz, 'ekonomika')) where b.id = v_id;
  return v_id;
end $$;

-- Dorovnání běhů (db/026) + hlídač: běh čekající na hlídače, který skončil nebo se odmlčel, pošle GitHubu samostatně.
create or replace function public.robot_dorovnej() returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  b record;
  v_kod int;
  v_chyba text;
begin
  -- hlídač, který se přes 5 minut neozval (a nedělá běh, který se hlásil do 10 minut), nebo se do 10 minut nespustil, skončil
  update public.robot_hlidac h set stav = 'konec', konec = now(),
         zprava = case when h.stav = 'ceka' then 'Na GitHubu se nespustil.' else 'Přestal se ozývat.' end
   where h.konec is null
     and ((h.stav = 'bezi' and h.signal < now() - interval '5 minutes'
           and not exists (select 1 from public.robot_beh x where x.hlidac = h.id and x.stav = 'bezi' and x.zmeneno > now() - interval '10 minutes'))
          or (h.stav = 'ceka' and h.spusteno < now() - interval '10 minutes'));
  for b in select r.* from public.robot_beh r join public.robot_hlidac h on h.id = r.hlidac
            where r.stav = 'ceka' and h.konec is not null loop
    update public.robot_beh r set hlidac = null, spusteno = now(), zmeneno = now(),
           pozadavek = public.robot_github(b.id, b.duvod, b.prikaz) where r.id = b.id;
  end loop;
  for b in select * from public.robot_beh r where r.stav in ('ceka', 'bezi') order by r.spusteno loop
    v_kod := null; v_chyba := null;
    if b.stav = 'ceka' and b.pozadavek is not null then
      select h.status_code, h.error_msg into v_kod, v_chyba from net._http_response h where h.id = b.pozadavek;
    end if;
    if v_kod is not null and v_kod not in (200, 201, 204) then
      update public.robot_beh r set stav = 'chyba', zmeneno = now(), zprava = 'GitHub robota nespustil (HTTP ' || v_kod || '): ' || case
        when v_kod = 401 then 'token neplatí nebo vypršel – vlož nový ve Správě → Nastavení → 🤖 Bot tržeb.'
        when v_kod in (403, 404) then 'token nemá právo Actions: Read and write k repozitáři mycka-servis.'
        when v_kod = 422 then 'na GitHubu chybí workflow robota.'
        else 'zkus to za chvíli znovu.' end
       where r.id = b.id;
    elsif b.stav = 'ceka' and v_chyba is not null then
      update public.robot_beh r set stav = 'chyba', zmeneno = now(), zprava = 'GitHub teď neodpověděl – zkus to za chvíli znovu.' where r.id = b.id;
    elsif b.stav = 'ceka' and b.spusteno < now() - interval '10 minutes' then
      update public.robot_beh r set stav = 'chyba', zmeneno = now(), zprava = 'Robot se na GitHubu do 10 minut nespustil.' where r.id = b.id;
    elsif b.stav = 'bezi' and b.zmeneno < now() - interval '20 minutes' then
      update public.robot_beh r set stav = 'chyba', zmeneno = now(), zprava = 'Robot se přestal ozývat – podívej se na GitHub.' where r.id = b.id;
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Hlídač se ptá, co dál (z GitHubu, s klíčem bota)
-- ---------------------------------------------------------------------
create or replace function public.robot_klic_bota(p_klic text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_klic is not null and p_klic ~ '^mkb_[0-9a-f]{64}$' and exists (
    select 1 from public.bot_klic k where k.id = 'panel' and k.hash = encode(sha256(convert_to(p_klic, 'UTF8')), 'hex'))
$$;

-- Vrací { akce: 'beh', id, prikaz, duvod } | { akce: 'cekej', s } | { akce: 'konec', proc }.
create or replace function public.robot_hlidac_dalsi(p_klic text, p_hlidac uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  h public.robot_hlidac;
  b public.robot_beh;
  v_proc text;
begin
  if not public.robot_klic_bota(p_klic) then raise exception 'Špatný klíč bota.'; end if;
  select * into h from public.robot_hlidac x where x.id = p_hlidac for update;
  if h.id is null then return jsonb_build_object('akce', 'konec', 'proc', 'Takový hlídač není.'); end if;
  if h.konec is not null then return jsonb_build_object('akce', 'konec', 'proc', coalesce(h.zprava, 'Hlídač skončil.')); end if;
  update public.robot_hlidac x set stav = 'bezi', signal = now() where x.id = h.id;
  -- čekající běh (nejstarší) – hlídač ho udělá hned
  select * into b from public.robot_beh r where r.hlidac = h.id and r.stav = 'ceka' order by r.spusteno limit 1 for update skip locked;
  if b.id is not null then
    update public.robot_beh r set stav = 'bezi', zmeneno = now(), zprava = 'Hlídač to dělá…' where r.id = b.id;
    update public.robot_hlidac x set behu = x.behu + 1 where x.id = h.id;
    return jsonb_build_object('akce', 'beh', 'id', b.id, 'prikaz', b.prikaz, 'duvod', b.duvod);
  end if;
  -- nic nečeká: skončit, nebo počkat
  v_proc := case
    when not public.robot_hlidac_zapnuty() then 'Hlídač je vypnutý.'
    when not coalesce((select n.hodnota = 'true'::jsonb from public.nastaveni n where n.klic = 'robot_kontrola'), false) then 'Kontrola panelu je vypnutá.'
    when now() - h.spusteno > interval '5 hours 40 minutes' then 'Čas na GitHubu vypršel – další kontrola spustí nového hlídače.'
    when exists (select 1 from public.dochazka d where d.odchod is null
                  and (d.den = (now() at time zone 'Europe/Prague')::date or d.prichod > now() - interval '8 hours')) then 'Někdo je v práci – kontroly teď nejdou.'
    end;
  if v_proc is not null then
    update public.robot_hlidac x set stav = 'konec', konec = now(), zprava = v_proc where x.id = h.id;
    return jsonb_build_object('akce', 'konec', 'proc', v_proc);
  end if;
  return jsonb_build_object('akce', 'cekej', 's', 20);
end $$;

-- Hlídač končí (sám, nebo spadl).
create or replace function public.robot_hlidac_konec(p_klic text, p_hlidac uuid, p_zprava text default null) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.robot_klic_bota(p_klic) then raise exception 'Špatný klíč bota.'; end if;
  update public.robot_hlidac h set stav = 'konec', konec = coalesce(h.konec, now()),
         zprava = coalesce(left(nullif(btrim(coalesce(p_zprava, '')), ''), 300), h.zprava)
   where h.id = p_hlidac;
  perform public.robot_dorovnej();   -- co mu zůstalo, pošle GitHubu samostatně
end $$;

-- ---------------------------------------------------------------------
-- Stav pro appku (db/035) + hlídač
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
    'hlidac', (select jsonb_build_object('id', h.id, 'stav', h.stav, 'spusteno', h.spusteno, 'signal', h.signal, 'konec', h.konec,
                 'zprava', h.zprava, 'behu', h.behu, 'zivy', h.id = public.robot_hlidac_zivy(), 'zapnuty', public.robot_hlidac_zapnuty())
                 from public.robot_hlidac h order by h.spusteno desc limit 1),
    'behy', coalesce((select jsonb_agg(to_jsonb(x) - 'pozadavek' order by x.spusteno desc)
                      from (select * from public.robot_beh r where not (r.prikaz = 'kontrola' and r.duvod in ('kontrola', 'zkouska'))
                             order by r.spusteno desc limit 10) x), '[]'::jsonb));
end $$;

revoke all on function public.robot_hlidac_zapnuty(), public.robot_hlidac_zivy(), public.robot_github(uuid, text, text),
  public.robot_hlidac_spust(timestamptz), public.robot_spust(text, uuid, timestamptz, text), public.robot_dorovnej(),
  public.robot_klic_bota(text), public.robot_kontrola_interval() from public, anon, authenticated;
-- hlídač volá s veřejným klíčem appky + klíčem bota (jako robot_stav)
revoke all on function public.robot_hlidac_dalsi(text, uuid), public.robot_hlidac_konec(text, uuid, text) from public;
grant execute on function public.robot_hlidac_dalsi(text, uuid), public.robot_hlidac_konec(text, uuid, text) to anon, authenticated;
grant execute on function public.stav_robota() to authenticated;
