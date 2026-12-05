-- Kontrola chyb panelu myčky (Michal 5. 12. 2026 večer): „zobrazit panel teď přepiš, bude ukazovat vždy systém, kde
-- je přehled funkčnosti. A udělej další servisní úkon: každou půlhodinu otevři systém hlavní přehled, zkontroluj chyby
-- a kdyby se objevila nějaká chyba, pošli to všem do aplikace jako alert i na osobní e-maily. Ještě opakuju, že
-- MOTOVLOD není chyba, nemáme kotel. Tuto hlášku úplně ignoruj.“ – „Jo a toto ať se děje jen když není nikdo v práci.“
--
-- Robot panelu (scripts/panel_robot.mjs) má příkaz kontrola: dá panel na SYSTEMS – GEN (přehled), najde červená pole
-- (hlášky panelu svítí červeně), přečte je a výsledek pošle schránkou panel-bot sem (robot_kontrola). MOTOVLOD
-- (pole pod čerpadlem WSPMP) přeskočí robot i databáze.
--   - nová chyba = řádek v panel_chyba (celý tým ji vidí na úvodní obrazovce appky, i s fotkou přehledu) a jedna
--     událost pro server webu za kontrolu: oznámení do telefonů všem členům týmu (jako závady – bez ohledu na směnu)
--     a e-mail na osobní adresu každého z nich,
--   - chyba, která na panelu zůstává, se znovu nehlásí; když z panelu zmizí, zmizí i z appky (když se do 2 hodin vrátí,
--     znovu svítí, ale znovu se nehlásí – blikající hláška nezahltí telefony),
--   - plán: pg_cron každou půlhodinu, jen když je kontrola zapnutá (Servis → Panel, nastaveni.robot_kontrola), nikdo
--     nemá otevřenou docházku (není v práci – stejně jako appka: příchod dnes nebo za posledních 8 hodin bez odchodu)
--     a robot zrovna nedělá nic jiného.
-- Zkouška (duvod = zkouska, jen z databáze): výsledek se zapíše k běhu, chyby ani upozornění ne.

-- ---------------------------------------------------------------------
-- 1) Robot: příkaz kontrola, důvody kontrola (plán) a zkouska
-- ---------------------------------------------------------------------
do $$
declare
  c text;
begin
  for c in select conname from pg_constraint where conrelid = 'public.robot_beh'::regclass and contype = 'c'
            and (pg_get_constraintdef(oid) ilike '%duvod%' or pg_get_constraintdef(oid) ilike '%prikaz%') loop
    execute format('alter table public.robot_beh drop constraint %I', c);
  end loop;
end $$;
alter table public.robot_beh add constraint robot_beh_duvod_check check (duvod in ('rucne', 'konec_mesice', 'denne', 'kontrola', 'zkouska'));
alter table public.robot_beh add constraint robot_beh_prikaz_check check (prikaz in ('ekonomika', 'motohodiny', 'snimek', 'kontrola'));
create index if not exists robot_beh_prikaz on public.robot_beh (prikaz, spusteno desc);

-- Kontrola se zapíná v appce (Servis → Panel); databáze ji zapne až po zkoušce na skutečném panelu.
insert into public.nastaveni (klic, hodnota) values ('robot_kontrola', 'false'::jsonb) on conflict (klic) do nothing;

-- ---------------------------------------------------------------------
-- 2) Chyby z panelu
-- ---------------------------------------------------------------------
create table if not exists public.panel_chyba (
  id uuid primary key default gen_random_uuid(),
  x int not null check (x between 0 and 1280),            -- kde na obrazovce (pixely panelu 1280 × 800)
  y int not null check (y between 0 and 800),
  w int not null check (w between 1 and 1280),
  h int not null check (h between 1 and 800),
  nazev text not null default '' check (char_length(nazev) <= 60),   -- popisek u pole (WSPMP, FRWAT…)
  text text not null default '' check (char_length(text) <= 60),     -- nápis v červeném poli (LOW…)
  fotka text check (fotka is null or fotka ~ '^panel/chyby/[A-Za-z0-9._-]+$'),   -- přehled se zvýrazněnou chybou
  zjisteno timestamptz not null default now(),
  naposledy timestamptz not null default now(),
  vyreseno timestamptz,                                    -- zmizela z panelu
  oznameno boolean not null default false,                 -- událost pro server webu odešla (telefony, e-maily)
  beh uuid references public.robot_beh (id) on delete set null
);
create index if not exists panel_chyba_aktivni on public.panel_chyba (zjisteno desc) where vyreseno is null;
alter table public.panel_chyba enable row level security;
drop policy if exists panel_chyba_cteni on public.panel_chyba;
create policy panel_chyba_cteni on public.panel_chyba for select to authenticated
  using (public.je_clen() or public.nahled_smi('servis'));
revoke insert, update, delete, truncate on public.panel_chyba from anon, authenticated;

-- „WSWAT – LOW“: popisek a nápis (jak chybu jmenuje appka i upozornění)
create or replace function public.panel_chyba_nazev(p_nazev text, p_text text) returns text
language sql immutable set search_path = '' as $$
  select coalesce(nullif(concat_ws(' – ', nullif(btrim(p_nazev), ''), nullif(btrim(p_text), '')), ''), 'červené pole na přehledu')
$$;

-- MOTOVLOD nikdy (i zkomolený: 0 → O, 1/I/| → L), ani pole pod WSPMP (čerpadlo okruhu kotle, x 442 / y 209 na snímku
-- 5. 12.) – Michal: „MOTOVLOD není chyba, nemáme kotel. Tuto hlášku úplně ignoruj.“ Robot to hlídá taky, tohle je pojistka.
create or replace function public.panel_ignorovat(p_nazev text, p_text text, p_x int, p_y int) returns boolean
language sql immutable set search_path = '' as $$
  select translate(upper(coalesce(p_text, '') || ' ' || coalesce(p_nazev, '')), '01I|QUY', 'OLLLOVV') ~ '(MOTOV|OVLOD|TOVLO|SPMP)'
      or (abs(coalesce(p_x, -1000) - 442) <= 15 and abs(coalesce(p_y, -1000) - 209) <= 15)
$$;

-- Nápis z panelu do databáze: jen písmena, číslice a pár znaků, jedna mezera, nejvýš 60 znaků.
create or replace function public.panel_napis(p text) returns text
language sql immutable set search_path = '' as $$
  select left(btrim(regexp_replace(regexp_replace(coalesce(p, ''), '[^[:alnum:] .,:%°/>+-]', ' ', 'g'), '\s+', ' ', 'g')), 60)
$$;

-- ---------------------------------------------------------------------
-- 3) Výsledek kontroly od robota (volá jen schránka panel-bot klíčem služby)
-- ---------------------------------------------------------------------
create or replace function public.robot_kontrola(p_beh uuid, p_vysledek jsonb, p_fotka text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  b public.robot_beh;
  v_fotka text := case when p_fotka ~ '^panel/chyby/[A-Za-z0-9._-]+$' then p_fotka end;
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
         obrazky = case when v_fotka is not null then array[v_fotka] else r.obrazky end,
         zmeneno = now()
   where r.id = p_beh;
  return jsonb_build_object('prehled', true, 'nove', jsonb_array_length(v_nove), 'trvaji', v_trvaji, 'vyreseno', v_vyreseno,
                            'preskoceno', v_preskoceno, 'zkouska', v_zkouska);
end $$;

-- ---------------------------------------------------------------------
-- 4) Každou půlhodinu, jen když nikdo není v práci
-- ---------------------------------------------------------------------
create or replace function public.robot_kontrola_plan(p_ted timestamptz default now()) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not coalesce((select n.hodnota = 'true'::jsonb from public.nastaveni n where n.klic = 'robot_kontrola'), false) then return null; end if;
  if not exists (select 1 from vault.secrets s where s.name = 'github_robot_token') then return null; end if;
  -- někdo je v práci (otevřená docházka jako v appce: příchod dnes, nebo za posledních 8 hodin bez odchodu) → nic
  if exists (select 1 from public.dochazka d
              where d.odchod is null and (d.den = (p_ted at time zone 'Europe/Prague')::date or d.prichod > p_ted - interval '8 hours')) then
    return null;
  end if;
  perform public.robot_dorovnej();
  if exists (select 1 from public.robot_beh b where b.stav in ('ceka', 'bezi')) then return null; end if;
  -- úklid: plánované kontroly starší než 14 dní (chyby v appce zůstávají)
  delete from public.robot_beh b where b.prikaz = 'kontrola' and b.duvod = 'kontrola' and b.spusteno < p_ted - interval '14 days';
  return public.robot_spust('kontrola', null, p_ted, 'kontrola');
end $$;

-- ---------------------------------------------------------------------
-- 5) Tlačítka a stav v appce
-- ---------------------------------------------------------------------
create or replace function public.spustit_robota(p_prikaz text default 'ekonomika') returns uuid
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.je_spravce() then raise exception 'Robota spouští jen správce.'; end if;
  if coalesce(p_prikaz, '') not in ('ekonomika', 'motohodiny', 'snimek', 'kontrola') then raise exception 'Tohle robot neumí.'; end if;
  perform public.robot_dorovnej();
  if exists (select 1 from public.robot_beh b where b.stav in ('ceka', 'bezi')) then
    raise exception 'Robot už běží – výsledek bude do pár minut.';
  end if;
  return public.robot_spust('rucne', auth.uid(), now(), p_prikaz);
end $$;

-- Stav pro appku: token, posledních 10 běhů (bez plánovaných kontrol – ty mají vlastní souhrn), poslední snímek,
-- večerní motohodiny a kontrola chyb (zapnutá, poslední kontrola, kolik jich za den bylo a nevyšlo, chyby).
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
    'kontrola', jsonb_build_object(
      'zapnuto', coalesce((select n.hodnota = 'true'::jsonb from public.nastaveni n where n.klic = 'robot_kontrola'), false),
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
-- 6) Upozornění: chyby panelu dostane celý tým jako závady (povinně, i mimo směnu)
-- ---------------------------------------------------------------------
create or replace function public.oznameni_prijemci(druh text, osoby uuid[])
returns table (osoba_id uuid, chce boolean, smena boolean)
language sql stable security definer set search_path = '' as $$
  with ted as (select (now() at time zone 'Europe/Prague') as t)
  select
    o.id,
    -- člen týmu jako je_clen(); závady a chyby panelu všem, jinak kdo má ten druh zapnutý (zkoušku dostávají správci,
    -- opravy docházky jen správci)
    (o.aktivni and o.role in ('spravce', 'zamestnanec') and (o.role = 'spravce' or o.platnost_do is null or o.platnost_do > now())
      and (oznameni_prijemci.druh in ('zavada', 'panel') or oznameni_prijemci.druh = any (o.upozorneni)
           or (oznameni_prijemci.druh = 'test' and o.role = 'spravce'))
      and (oznameni_prijemci.druh <> 'dochazka' or o.role = 'spravce')),
    -- závady a chyby panelu chodí i mimo směnu, ostatní podle kalendáře směn
    oznameni_prijemci.druh in ('zavada', 'panel')
      or exists (select 1 from public.smena s, ted
                  where s.osoba_id = o.id and s.den = ted.t::date and s.zacatek <= ted.t::time and s.konec > ted.t::time)
  from public.osoba o
  where o.id = any (coalesce(oznameni_prijemci.osoby, '{}'))
    and cardinality(coalesce(oznameni_prijemci.osoby, '{}')) <= 100
$$;
revoke all on function public.oznameni_prijemci(text, uuid[]) from public;
grant execute on function public.oznameni_prijemci(text, uuid[]) to anon, authenticated;

revoke all on function public.robot_kontrola(uuid, jsonb, text), public.robot_kontrola_plan(timestamptz), public.spustit_robota(text),
  public.stav_robota(), public.panel_ignorovat(text, text, int, int), public.panel_napis(text), public.panel_chyba_nazev(text, text)
  from public, anon, authenticated;
grant execute on function public.spustit_robota(text), public.stav_robota(), public.panel_chyba_nazev(text, text) to authenticated;
grant execute on function public.robot_kontrola(uuid, jsonb, text) to service_role;

-- Každou půlhodinu (v 7. a 37. minutě, ať se nepotká s motohodinami ve 21:00 ani s Ekonomikou ve 23:30).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    execute 'create extension if not exists pg_cron with schema pg_catalog';
    perform cron.schedule('robot-kontrola', '7,37 * * * *', 'select public.robot_kontrola_plan()');
  end if;
end $$;
