-- Hlídač automatických akcí a upozornění (Michal 5. 12. 2026, 23:35): „a když jakékoliv oznámení nevyjde, nebo nějak
-- ta kontrola nebo automatická akce, ať vyskočí notifikace jen mně.“
--
-- Co se nepovede, zapíše se do tabulky hlidac a server webu pošle oznámení do telefonu jen správci (bez telefonu
-- e-mailem majiteli). Stejný problém nejvýš jednou za pár hodin (pauza u každého druhu), ať hlídač nezahltí telefon.
-- Hlídá (pg_cron každých 10 minut, hlidac_kontrola):
--   - automatické akce databáze (pg_cron), které spadly: Fio, data z A5, záloha, připomínky, robot…,
--   - robota: večerní motohodiny a tržby konce měsíce, které nevyšly; kontrolu panelu, když nevyšla dvakrát po sobě
--     (jedna nepovedená kontrola v noci – třeba výpadek M2Web – nikoho nebudí),
--   - události a upozornění pro server webu, které se tam nedostaly (odstávky, chyby panelu, připomínky, opravy
--     docházky…): web_poslat si zapíše, co poslal, a hlídač se podívá na odpověď,
--   - Fio, data z A5 (flotily) a noční zálohu: chyba z posledního pokusu, nebo když už přes den nic nepřišlo.
-- Server webu hlídá svou stranu sám (verze 1.41: upozornění, které se ani na třetí pokus nedoručilo, telefon, který
-- zrušil odběr, a jeho automatické akce) a zapisuje to sem funkcí hlidac_z_webu (s klíčem propojení webu).
-- Appka: Servis → Panel (správce) – seznam a „Vyzkoušet“, na úvodní obrazovce správce, co ještě neviděl.

-- ---------------------------------------------------------------------
-- 1) Záznamy hlídače (vidí jen správce)
-- ---------------------------------------------------------------------
create table if not exists public.hlidac (
  id uuid primary key default gen_random_uuid(),
  zdroj text not null default 'servis' check (zdroj in ('servis', 'web')),   -- kde se to stalo
  klic text not null check (char_length(klic) between 1 and 80),           -- druh problému (odstup stejných hlášení)
  nazev text not null check (char_length(nazev) between 1 and 120),
  text text check (char_length(text) <= 500),
  vytvoreno timestamptz not null default now(),
  odeslano boolean not null default false,                                 -- oznámení odešlo na server webu
  videno timestamptz                                                       -- správce ho v appce vzal na vědomí
);
create index if not exists hlidac_klic on public.hlidac (klic, vytvoreno desc);
create index if not exists hlidac_vytvoreno on public.hlidac (vytvoreno desc);
alter table public.hlidac enable row level security;
drop policy if exists hlidac_cteni on public.hlidac;
create policy hlidac_cteni on public.hlidac for select to authenticated using (public.je_spravce());
revoke insert, update, delete, truncate on public.hlidac from anon, authenticated;

-- Kdy se hlídač díval naposledy (každý problém se posuzuje jednou)
create table if not exists public.hlidac_stav (
  id int primary key default 1 check (id = 1),
  kontrolovano timestamptz not null default now()
);
insert into public.hlidac_stav (id) values (1) on conflict (id) do nothing;
alter table public.hlidac_stav enable row level security;
revoke all on public.hlidac_stav from anon, authenticated;

-- Co databáze poslala serveru webu (pg_net drží odpovědi jen pár hodin a bez adresy – tady je, co to bylo)
create table if not exists public.web_odeslano (
  pozadavek bigint primary key,
  tabulka text not null,
  ref text,
  odeslano timestamptz not null default now()
);
alter table public.web_odeslano enable row level security;
revoke all on public.web_odeslano from anon, authenticated;

-- Události pro web (db/004) – navíc si zapíše, co poslala.
create or replace function public.web_poslat(p_typ text, p_tabulka text, p_novy jsonb, p_stary jsonb)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  v_hlavicka text;
  v_id bigint;
begin
  select ds.decrypted_secret into v_hlavicka from vault.decrypted_secrets ds where ds.name = 'web_servis_hlavicka';
  if coalesce(v_hlavicka, '') = '' then return null; end if;
  v_id := net.http_post(
    url := 'https://api.myckakralupy.cz/api/servis/udalost',
    body := jsonb_build_object('type', p_typ, 'table', p_tabulka, 'schema', 'public', 'record', p_novy, 'old_record', p_stary),
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', v_hlavicka),
    timeout_milliseconds := 5000);
  begin
    insert into public.web_odeslano (pozadavek, tabulka, ref)
    values (v_id, left(coalesce(p_tabulka, ''), 40), left(coalesce(p_novy ->> 'id', p_stary ->> 'id', p_novy ->> 'klic'), 80))
    on conflict (pozadavek) do nothing;
  exception when others then
    null;   -- zápis pro hlídače nesmí zastavit událost
  end;
  return v_id;
end $$;
revoke all on function public.web_poslat(text, text, jsonb, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2) Ohlásit problém: zapsat a poslat oznámení jen správci (přes server webu), stejný druh nejvýš jednou za pauzu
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

-- Server webu hlásí svůj problém (upozornění se nedoručilo, telefon zrušil odběr, jeho automatická akce spadla).
-- Oznámení do telefonu pošle sám; tady se jen zapíše do seznamu v appce. Bez klíče propojení webu nic.
create or replace function public.hlidac_z_webu(p_klic_webu text, p_klic text, p_nazev text, p_text text default null) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_hlavicka text;
begin
  select ds.decrypted_secret into v_hlavicka from vault.decrypted_secrets ds where ds.name = 'web_servis_hlavicka';
  if coalesce(v_hlavicka, '') = '' or coalesce(p_klic_webu, '') = '' or v_hlavicka <> 'Bearer ' || btrim(p_klic_webu) then
    raise exception 'Neplatný klíč webu.';
  end if;
  if btrim(coalesce(p_klic, '')) = '' or btrim(coalesce(p_nazev, '')) = '' then return false; end if;
  if (select count(*) from public.hlidac h where h.zdroj = 'web' and h.vytvoreno > now() - interval '1 hour') >= 30 then return false; end if;
  insert into public.hlidac (zdroj, klic, nazev, text, odeslano)
  values ('web', left('web:' || btrim(p_klic), 80), left(btrim(p_nazev), 120), nullif(left(btrim(coalesce(p_text, '')), 500), ''), true);
  return true;
end $$;

-- ---------------------------------------------------------------------
-- 3) Hlídač: každých 10 minut projde, co se od minula nepovedlo
-- ---------------------------------------------------------------------
create or replace function public.hlidac_kontrola(p_ted timestamptz default now()) returns int
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_od timestamptz;
  v_n int := 0;
  r record;
  k record;
  v_pocet int;
  v_tab text;
  v_chyba text;
  v_cas text;
  v_posledni public.robot_beh;
  v_predtim public.robot_beh;
  NAZVY_CRON constant jsonb := '{"fio-stahni": "Stažení plateb z Fio", "flotily-20": "Data z A5 ve 20:00 (flotily)", "zaloha": "Noční záloha",
    "zapisnik-pripominky": "Připomínky ze zápisníku", "robot-konec-mesice": "Robot: tržby na konci měsíce", "robot-motohodiny": "Robot: motohodiny večer",
    "robot-kontrola": "Robot: kontrola panelu", "hlidac": "Hlídač"}';
  NAZVY_TAB constant jsonb := '{"odstavka": "odstávka", "ukol": "stav závady", "zapisnik_pripominka": "připomínka ze zápisníku",
    "dochazka_zmena": "oprava docházky", "panel_chyba": "chyba panelu", "hlidac": "hlídač"}';
begin
  select s.kontrolovano into v_od from public.hlidac_stav s where s.id = 1 for update;
  v_od := least(coalesce(v_od, p_ted - interval '15 minutes'), p_ted);
  update public.hlidac_stav s set kontrolovano = p_ted where s.id = 1;
  v_cas := to_char(p_ted at time zone 'Europe/Prague', 'FMDD. FMMM. HH24:MI');

  -- a) automatické akce databáze (pg_cron), které spadly
  if to_regclass('cron.job_run_details') is not null then
    for r in execute 'select j.jobname, count(*)::int as pocet, (array_agg(d.return_message order by d.start_time desc))[1] as zprava
                        from cron.job_run_details d join cron.job j on j.jobid = d.jobid
                       where d.status = ''failed'' and d.start_time > $1 and d.start_time <= $2 group by j.jobname'
             using v_od, p_ted loop
      if public.hlidac_ohlas('cron:' || r.jobname, 'Automatická akce spadla: ' || coalesce(NAZVY_CRON ->> r.jobname, r.jobname),
           format('%s× od minulé kontroly. %s', r.pocet, left(coalesce(r.zprava, ''), 300))) is not null then
        v_n := v_n + 1;
      end if;
    end loop;
  end if;

  -- b) robot: večerní motohodiny a tržby konce měsíce, které nevyšly (každý zvlášť)
  for r in select b.* from public.robot_beh b
            where b.duvod in ('denne', 'konec_mesice') and b.stav = 'chyba' and b.zmeneno > v_od and b.zmeneno <= p_ted loop
    if public.hlidac_ohlas('robot:' || r.id,
         case when r.prikaz = 'motohodiny' then 'Robot: večerní motohodiny nevyšly' else 'Robot: tržby z Ekonomiky na konci měsíce nevyšly' end,
         coalesce(r.zprava, 'Robot skončil chybou.'), interval '30 days') is not null then
      v_n := v_n + 1;
    end if;
  end loop;
  --    kontrola panelu: dvě poslední plánované kontroly obě nevyšly (chyba, nebo se robot nedostal na přehled)
  select * into v_posledni from public.robot_beh b where b.prikaz = 'kontrola' and b.duvod = 'kontrola' and b.stav in ('hotovo', 'chyba')
   order by b.spusteno desc limit 1;
  if v_posledni.id is not null and v_posledni.zmeneno > v_od
     and (v_posledni.stav = 'chyba' or coalesce(v_posledni.vysledek ->> 'prehled', '') = 'false') then
    select * into v_predtim from public.robot_beh b where b.prikaz = 'kontrola' and b.duvod = 'kontrola' and b.stav in ('hotovo', 'chyba')
       and b.spusteno < v_posledni.spusteno order by b.spusteno desc limit 1;
    if v_predtim.id is not null and (v_predtim.stav = 'chyba' or coalesce(v_predtim.vysledek ->> 'prehled', '') = 'false') then
      if public.hlidac_ohlas('robot:kontrola', 'Kontrola panelu nevyšla 2× po sobě',
           coalesce(v_posledni.zprava, 'Robot skončil chybou.') || ' Chyby panelu se teď nehlídají.') is not null then
        v_n := v_n + 1;
      end if;
    end if;
  end if;

  -- c) události a upozornění pro server webu, které se tam nedostaly (odpovědi od minulé kontroly)
  if to_regclass('net._http_response') is not null then
    select count(*)::int, min(w.tabulka), (array_agg(left(coalesce(h.error_msg, 'HTTP ' || h.status_code::text, 'bez odpovědi'), 160) order by h.created desc))[1]
      into v_pocet, v_tab, v_chyba
      from public.web_odeslano w join net._http_response h on h.id = w.pozadavek
     where h.created > v_od and h.created <= p_ted and w.tabulka <> 'hlidac'
       and (h.status_code is null or h.status_code not between 200 and 299 or h.error_msg is not null);
    if v_pocet > 0 then
      if public.hlidac_ohlas('web', 'Na server webu se nedostalo ' || v_pocet || '× upozornění nebo událost',
           format('Například %s: %s. Web je asi nedostupný, nebo nesedí klíč propojení (Správa → Nastavení).',
             coalesce(NAZVY_TAB ->> v_tab, v_tab), v_chyba), interval '1 hour') is not null then
        v_n := v_n + 1;
      end if;
    end if;
    -- hlídačova vlastní oznámení, která neodešla: aspoň v appce
    update public.hlidac hl set odeslano = false
      from public.web_odeslano w join net._http_response h on h.id = w.pozadavek
     where w.tabulka = 'hlidac' and w.ref = hl.id::text and h.created > v_od and h.created <= p_ted
       and (h.status_code is null or h.status_code not between 200 and 299 or h.error_msg is not null);
  end if;
  delete from public.web_odeslano w where w.odeslano < p_ted - interval '2 days';

  -- d) Fio, data z A5 (flotily) a noční záloha
  for k in select * from public.ucet_fio f where f.id = 1 and f.pripojeno is not null loop
    if k.chyba is not null and k.posledni_pokus > v_od then
      if public.hlidac_ohlas('fio', 'Stažení plateb z Fio nevyšlo', left(k.chyba, 300)) is not null then v_n := v_n + 1; end if;
    end if;
    if coalesce(k.posledni_uspech, k.pripojeno) < p_ted - interval '26 hours' then
      if public.hlidac_ohlas('fio:stare', 'Platby z Fio se nestahují', 'Naposledy se stáhly ' || coalesce(to_char(k.posledni_uspech at time zone 'Europe/Prague', 'FMDD. FMMM. HH24:MI'), 'nikdy')
           || '. Zkontroluj token ve Správě → Nastavení → Účet Fio.', interval '24 hours') is not null then v_n := v_n + 1; end if;
    end if;
  end loop;
  for k in select * from public.flotila_stav s where s.id = 1 and s.pozadano is not null loop
    if k.a5_chyba is not null and (k.a5_stazeno > v_od or k.pozadano > v_od) then
      if public.hlidac_ohlas('flotily', 'Data z A5 (flotily) přišla s chybou', left(k.a5_chyba, 300)) is not null then v_n := v_n + 1; end if;
    end if;
    if k.pozadano < p_ted - interval '30 minutes' and (k.a5_stazeno is null or k.a5_stazeno < k.pozadano) then
      if public.hlidac_ohlas('flotily:nedorazilo', 'Data z A5 (flotily) nedorazila',
           'Databáze o ně požádala ' || to_char(k.pozadano at time zone 'Europe/Prague', 'FMDD. FMMM. HH24:MI') || ', server webu je neposlal.',
           interval '12 hours') is not null then v_n := v_n + 1; end if;
    end if;
  end loop;
  for k in select * from public.zaloha_stav z where z.id = 1 and z.posledni_pokus is not null loop
    if k.chyba is not null and k.posledni_pokus > v_od then
      if public.hlidac_ohlas('zaloha', 'Noční záloha nevyšla', left(k.chyba, 300)) is not null then v_n := v_n + 1; end if;
    end if;
    if k.disk_chyba is not null and k.posledni_pokus > v_od then
      if public.hlidac_ohlas('zaloha:disk', 'Záloha se nenahrála na Google Disk', left(k.disk_chyba, 300)) is not null then v_n := v_n + 1; end if;
    end if;
    if coalesce(k.posledni_uspech, k.posledni_pokus) < p_ted - interval '26 hours' then
      if public.hlidac_ohlas('zaloha:stare', 'Záloha se nedělá',
           'Poslední povedená ' || coalesce(to_char(k.posledni_uspech at time zone 'Europe/Prague', 'FMDD. FMMM.'), 'nikdy') || '.', interval '24 hours') is not null then
        v_n := v_n + 1;
      end if;
    end if;
  end loop;
  return v_n;
end $$;

-- ---------------------------------------------------------------------
-- 4) Appka: vzít na vědomí, vyzkoušet
-- ---------------------------------------------------------------------
create or replace function public.hlidac_videno(p_id uuid default null) returns int
language plpgsql volatile security definer set search_path = '' as $$
declare
  v int;
begin
  if not public.je_spravce() then raise exception 'Hlídače vidí jen správce.'; end if;
  update public.hlidac h set videno = now() where h.videno is null and (p_id is null or h.id = p_id);
  get diagnostics v = row_count;
  return v;
end $$;

-- Zkouška (jen správce): „mne“ = hlídač (oznámení jen správci), „vsem“ = upozornění na chybu panelu všem
-- (telefony i e-maily, označené jako zkouška, nejvýš jednou za 10 minut).
create or replace function public.vyzkouset_upozorneni(p_komu text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid;
  v_poz bigint;
  v_emaily jsonb;
begin
  if not public.je_spravce() then raise exception 'Zkoušku posílá jen správce.'; end if;
  if p_komu = 'mne' then
    v_id := public.hlidac_ohlas('zkouska:' || gen_random_uuid(), 'Zkouška hlídače',
      'Takhle ti přijde oznámení, když nějaká automatická akce nebo upozornění nevyjde. Teď se nic neděje.', interval '0 seconds');
    return jsonb_build_object('ok', v_id is not null and coalesce((select h.odeslano from public.hlidac h where h.id = v_id), false), 'komu', 'mne');
  elsif p_komu = 'vsem' then
    if coalesce((select (n.hodnota #>> '{}')::timestamptz > now() - interval '10 minutes' from public.nastaveni n where n.klic = 'zkouska_upozorneni'), false) then
      raise exception 'Zkouška upozornění všem šla před chvílí – zkus to za pár minut.';
    end if;
    insert into public.nastaveni (klic, hodnota) values ('zkouska_upozorneni', to_jsonb(now()))
      on conflict (klic) do update set hodnota = excluded.hodnota;
    select coalesce(jsonb_agg(distinct lower(btrim(o.email))), '[]'::jsonb) into v_emaily
      from public.osoba o
     where o.aktivni and o.role in ('spravce', 'zamestnanec') and (o.role = 'spravce' or o.platnost_do is null or o.platnost_do > now())
       and btrim(coalesce(o.email, '')) ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$';
    v_poz := public.web_poslat('INSERT', 'panel_chyba', jsonb_build_object(
      'id', gen_random_uuid(), 'chyby', jsonb_build_array('ZKOUŠKA – takhle přijde upozornění na chybu panelu, nic se neděje'),
      'zjisteno', now(), 'emaily', v_emaily,
      'odkaz', coalesce((select n.hodnota #>> '{}' from public.nastaveni n where n.klic = 'adresa_appky'), 'https://myckakralupy-coder.github.io/mycka-servis/')),
      null);
    return jsonb_build_object('ok', v_poz is not null, 'komu', 'vsem', 'emailu', jsonb_array_length(v_emaily));
  end if;
  raise exception 'Komu zkoušku poslat? (mne / vsem)';
end $$;

-- ---------------------------------------------------------------------
-- 5) Komu oznámení: hlídač jen správci (Michal: „jen mně“), vždy (i mimo směnu)
-- ---------------------------------------------------------------------
create or replace function public.oznameni_prijemci(druh text, osoby uuid[])
returns table (osoba_id uuid, chce boolean, smena boolean)
language sql stable security definer set search_path = '' as $$
  with ted as (select (now() at time zone 'Europe/Prague') as t)
  select
    o.id,
    -- člen týmu jako je_clen(); závady a chyby panelu všem, hlídač jen správci, jinak kdo má ten druh zapnutý
    -- (zkoušku dostávají správci, opravy docházky jen správci)
    (o.aktivni and o.role in ('spravce', 'zamestnanec') and (o.role = 'spravce' or o.platnost_do is null or o.platnost_do > now())
      and (oznameni_prijemci.druh in ('zavada', 'panel', 'hlidac') or oznameni_prijemci.druh = any (o.upozorneni)
           or (oznameni_prijemci.druh = 'test' and o.role = 'spravce'))
      and (oznameni_prijemci.druh not in ('dochazka', 'hlidac') or o.role = 'spravce')),
    -- závady, chyby panelu a hlídač chodí i mimo směnu, ostatní podle kalendáře směn
    oznameni_prijemci.druh in ('zavada', 'panel', 'hlidac')
      or exists (select 1 from public.smena s, ted
                  where s.osoba_id = o.id and s.den = ted.t::date and s.zacatek <= ted.t::time and s.konec > ted.t::time)
  from public.osoba o
  where o.id = any (coalesce(oznameni_prijemci.osoby, '{}'))
    and cardinality(coalesce(oznameni_prijemci.osoby, '{}')) <= 100
$$;
revoke all on function public.oznameni_prijemci(text, uuid[]) from public;
grant execute on function public.oznameni_prijemci(text, uuid[]) to anon, authenticated;

revoke all on function public.hlidac_ohlas(text, text, text, interval), public.hlidac_kontrola(timestamptz), public.hlidac_videno(uuid),
  public.vyzkouset_upozorneni(text), public.hlidac_z_webu(text, text, text, text) from public, anon, authenticated;
grant execute on function public.hlidac_videno(uuid), public.vyzkouset_upozorneni(text) to authenticated;
grant execute on function public.hlidac_z_webu(text, text, text, text) to anon, authenticated;

-- Každých 10 minut (ve 4., 14., 24. … minutě, mimo ostatní plánovače).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    execute 'create extension if not exists pg_cron with schema pg_catalog';
    perform cron.schedule('hlidac', '4,14,24,34,44,54 * * * *', 'select public.hlidac_kontrola()');
  end if;
end $$;
