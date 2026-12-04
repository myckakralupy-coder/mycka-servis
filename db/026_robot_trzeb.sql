-- Robot tržeb (Michal 4. 12. 2026): „ať udělá zápis vždy poslední den v měsíci v půl dvanácté večer“ a „tlačítko pro
-- ruční spuštění zápisu s uložením fotek, ať při týdenním zápisu tržeb můžu udělat manuálně“.
-- Robot běží na GitHubu (scripts/panel_robot.mjs, workflow panel-robot.yml). Spouští ho databáze:
-- • tlačítkem v appce (Tržby → Počítadla, jen správce): spustit_robota(),
-- • poslední den v měsíci ve 23:30 pražského času (pg_cron, na minutu přesně); ve 23:45 ještě jednou, když první běh
--   nedopadl.
-- Databáze řekne GitHubu „spusť workflow“ (API workflow_dispatch) tokenem z trezoru (Vault, github_robot_token –
-- vloží ho správce v appce, zpátky se nikdy neukáže). Robot pak průběžně hlásí, jak to jde (robot_stav, ověří se
-- klíčem bota), a appka to ukazuje u tlačítka. Fotky a čísla jdou jako dřív přes schránku panel-bot do Počítadel.
-- Skript jde pustit znovu.

create table if not exists public.robot_beh (
  id uuid primary key default gen_random_uuid(),
  spusteno timestamptz not null default now(),
  duvod text not null check (duvod in ('rucne', 'konec_mesice')),
  spustil uuid references public.osoba(id) on delete set null,
  stav text not null default 'ceka' check (stav in ('ceka', 'bezi', 'hotovo', 'chyba')),
  zprava text check (char_length(zprava) <= 600),
  odkaz text check (odkaz is null or odkaz ~ '^https://github\.com/'),
  pozadavek bigint,
  zmeneno timestamptz not null default now()
);
create index if not exists robot_beh_spusteno on public.robot_beh (spusteno desc);
alter table public.robot_beh enable row level security;
drop policy if exists robot_beh_cteni on public.robot_beh;
create policy robot_beh_cteni on public.robot_beh for select to authenticated using (public.je_spravce() or public.nahled_smi('trzby'));
revoke insert, update, delete, truncate on public.robot_beh from anon, authenticated;

-- Token GitHubu (fine-grained, jen repozitář mycka-servis, Actions: Read and write). Prázdný = smazat.
create or replace function public.robot_nastav_token(p_token text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if not public.je_spravce() then raise exception 'Token robota vkládá jen správce.'; end if;
  select s.id into v_id from vault.secrets s where s.name = 'github_robot_token';
  p_token := btrim(coalesce(p_token, ''));
  if p_token = '' then
    if v_id is not null then delete from vault.secrets s where s.id = v_id; end if;
    return;
  end if;
  if p_token !~ '^(github_pat_[A-Za-z0-9_]{30,255}|ghp_[A-Za-z0-9]{30,255})$' then
    raise exception 'Tohle nevypadá jako token z GitHubu (začíná github_pat_ nebo ghp_).';
  end if;
  if v_id is null then
    perform vault.create_secret(p_token, 'github_robot_token', 'GitHub token robota tržeb (Actions: spuštění workflow panel-robot)');
  else
    perform vault.update_secret(v_id, p_token);
  end if;
end $$;

-- Řekne GitHubu, ať robota spustí. Bez tokenu jen zapíše, proč se nespustil.
drop function if exists public.robot_spust(text, uuid);
create or replace function public.robot_spust(p_duvod text, p_spustil uuid default null, p_ted timestamptz default now()) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_token text;
  v_id uuid;
  v_pozadavek bigint;
begin
  select ds.decrypted_secret into v_token from vault.decrypted_secrets ds where ds.name = 'github_robot_token';
  insert into public.robot_beh (spusteno, duvod, spustil, stav, zprava)
  values (p_ted, p_duvod, p_spustil, case when v_token is null then 'chyba' else 'ceka' end,
          case when v_token is null then 'Robot se nespustil: chybí GitHub token (Správa → Nastavení → 🤖 Bot tržeb).' end)
  returning id into v_id;
  if v_token is null then return v_id; end if;
  v_pozadavek := net.http_post(
    url := 'https://api.github.com/repos/myckakralupy-coder/mycka-servis/actions/workflows/panel-robot.yml/dispatches',
    body := jsonb_build_object('ref', 'main', 'inputs', jsonb_build_object('beh', v_id::text, 'duvod', p_duvod)),
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_token, 'Accept', 'application/vnd.github+json',
      'X-GitHub-Api-Version', '2022-11-28', 'User-Agent', 'mycka-servis', 'Content-Type', 'application/json'),
    timeout_milliseconds := 20000);
  update public.robot_beh b set pozadavek = v_pozadavek where b.id = v_id;
  return v_id;
end $$;

-- Dorovná stavy: GitHub požadavek odmítl, robot se do 10 minut neozval, nebo běží podezřele dlouho.
create or replace function public.robot_dorovnej() returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  b record;
  v_kod int;
  v_chyba text;
begin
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

-- Tlačítko v appce (jen správce). Když robot zrovna běží, druhý se nespustí.
create or replace function public.spustit_robota() returns uuid
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.je_spravce() then raise exception 'Robota spouští jen správce.'; end if;
  perform public.robot_dorovnej();
  if exists (select 1 from public.robot_beh b where b.stav in ('ceka', 'bezi')) then
    raise exception 'Robot už běží – výsledek bude do pár minut.';
  end if;
  return public.robot_spust('rucne', auth.uid());
end $$;

-- Stav pro appku: je token, posledních 5 běhů (bez id požadavku).
create or replace function public.stav_robota() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not (public.je_spravce() or public.nahled_smi('trzby')) then raise exception 'Stav robota vidí jen správce.'; end if;
  perform public.robot_dorovnej();
  return jsonb_build_object(
    'token', exists (select 1 from vault.secrets s where s.name = 'github_robot_token'),
    'token_zmenen', (select s.updated_at from vault.secrets s where s.name = 'github_robot_token'),
    'behy', coalesce((select jsonb_agg(to_jsonb(x) - 'pozadavek' order by x.spusteno desc)
                      from (select * from public.robot_beh r order by r.spusteno desc limit 5) x), '[]'::jsonb));
end $$;

-- Hlášení robota (z GitHubu, s klíčem bota): běží / hotovo / chyba. Hotový běh už nic nepřepíše.
create or replace function public.robot_stav(p_klic text, p_beh uuid, p_stav text, p_zprava text default null, p_odkaz text default null)
returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_klic is null or p_klic !~ '^mkb_[0-9a-f]{64}$' or not exists (
    select 1 from public.bot_klic k where k.id = 'panel' and k.hash = encode(sha256(convert_to(p_klic, 'UTF8')), 'hex')) then
    raise exception 'Špatný klíč bota.';
  end if;
  if p_stav is null or p_stav not in ('bezi', 'hotovo', 'chyba') then raise exception 'Špatný stav robota.'; end if;
  update public.robot_beh b
     set stav = p_stav, zprava = left(nullif(btrim(coalesce(p_zprava, '')), ''), 600), zmeneno = now(),
         odkaz = case when p_odkaz ~ '^https://github\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+/actions/runs/[0-9]+$' then p_odkaz else b.odkaz end
   where b.id = p_beh and b.stav <> 'hotovo';
  if not found then raise exception 'Takový běh robota není (nebo už skončil).'; end if;
end $$;

-- Poslední den v měsíci ve 23:30 (a ve 23:45 znovu, jen když první běh nedopadl) – pražský čas, léto i zima.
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
  return public.robot_spust('konec_mesice', null, p_ted);
end $$;

revoke all on function public.robot_nastav_token(text), public.robot_spust(text, uuid, timestamptz), public.robot_dorovnej(),
  public.spustit_robota(), public.stav_robota(), public.robot_stav(text, uuid, text, text, text),
  public.robot_konec_mesice(timestamptz) from public, anon, authenticated;
grant execute on function public.robot_nastav_token(text), public.spustit_robota(), public.stav_robota() to authenticated;
grant execute on function public.robot_stav(text, uuid, text, text, text) to anon, authenticated;

-- UTC: ve 21:30/21:45 je v létě 23:30/23:45, ve 22:30/22:45 v zimě; funkce si pražský čas a poslední den hlídá sama.
-- Jen tam, kde je pg_cron (Supabase, ne testy).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    execute 'create extension if not exists pg_cron with schema pg_catalog';
    perform cron.schedule('robot-konec-mesice', '30,45 21,22 28-31 * *', 'select public.robot_konec_mesice()');
  end if;
end $$;
