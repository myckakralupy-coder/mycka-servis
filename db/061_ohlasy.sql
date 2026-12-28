-- Ohlasy z Instagramu a Facebooku (Michal 28. 12. 2026: „Potrebuji hlidat a reagovat na inst a fb … Jak to propojit se
-- servisni apkou“). Každou minutu se funkce ohlasy (supabase/functions/ohlasy) zeptá Mety na nové komentáře a označení,
-- každých 15 minut i na pozvánky ke spolupráci (collab) a recenze. Nové přijdou hned do telefonu a v appce
-- (Více → Instagram a Facebook) k nim Claude napíše návrh odpovědi. Odejde jen to, co majitel sám odešle.
-- • Pracuje s nimi jen majitel (ohlas_napojeni.majitel): čtení, oznámení do telefonu i odpovídání. Tabulky nejdou ani do
--   noční zálohy. Majitelem se stane správce, když je při spuštění skriptu jediný; jinak se nastaví ručně v databázi.
-- • Oznámení chodí hned, i v nočním klidu (jde to vypnout). Když odpověď z našeho profilu vznikne přímo na síti, appka to
--   pozná (stav jinde) a ukáže ji, ať neodejdou dvě.
-- • Token Mety a klíč ke Claude jsou v trezoru (Vault), appka je zpátky nedostane. Bez tokenu plánovač nic nevolá.
-- • Do telefonu jde zpráva cestou připomínek ze zápisníku (zapisnik_pripominka, db/020), stejně jako u podnětů (db/056).
-- • Nic nezapadne (Michal: „prehlizim co se v nem deje“ o Meta Business Suite): ohlas čeká na úvodu, dokud ho majitel
--   nevyřídí nebo nenechá být, a když čeká déle než den, jednou denně se připomene do telefonu.
-- • Co je starší než 30 dní, když to appka uvidí poprvé, uloží se jako „stary“ a nehlásí se (první stažení nezahltí).
-- Jen přidává, skript jde pustit znovu.

create table if not exists public.ohlas (
  id uuid primary key default gen_random_uuid(),
  sit text not null,                      -- ig = Instagram, fb = Facebook
  druh text not null,                     -- komentar, oznaceni, pozvanka (collab), recenze
  externi_id text not null,               -- id u Mety
  prispevek_id text,                      -- u komentáře: příspěvek, pod kterým je
  odpovedet_na text,                      -- kam u Mety patří odpověď: horní komentář diskuse, nebo příspěvek, kde nás autor
                                          -- zmínil v popisku; null = Meta z appky odpovědět nedovolí
  oslovit text,                           -- u odpovědi v diskusi na Instagramu: „@jméno“ na začátek naší odpovědi
  autor text,                             -- jméno účtu, jak ho pošle Meta (na Facebooku někdy chybí)
  text text,
  prispevek text,                         -- u komentáře: začátek popisku příspěvku
  odkaz text,
  doporucuje boolean,                     -- u recenze
  kdy timestamptz not null,               -- kdy vznikl (pozvánka čas nemá: kdy ji appka poprvé viděla)
  stav text not null default 'novy',
  navrh text,                             -- návrh odpovědi (Claude nebo rozepsaný text); sám se nikdy neposílá
  rada text,                              -- krátká poznámka od Claude pro majitele („reklama, nech být“, „doplň cenu“)
  navrh_od timestamptz,                   -- Claude právě píše (od kdy)
  navrh_pokusu int not null default 0,    -- po třetím nezdaru už to appka sama nezkouší
  navrh_prani text,                       -- „kratší“, „víc vtipu“… u nového návrhu na přání
  odpoved text,                           -- co z appky odešlo; u stavu jinde to, co odpověděl někdo přímo na síti
  odpoved_id text,
  vyridil uuid references public.osoba(id) on delete set null,
  vyrizeno timestamptz,
  odesila_od timestamptz,                 -- zámek: odpověď právě odchází, podruhé ji nikdo neodešle
  vraceno timestamptz,                    -- majitel ho vrátil mezi čekající: starší odpověď ze sítě ho už neodklidí
  oznameno timestamptz,
  prijato timestamptz not null default now(),
  constraint ohlas_sit check (sit in ('ig', 'fb')),
  constraint ohlas_druh check (druh in ('komentar', 'oznaceni', 'pozvanka', 'recenze')),
  -- odpovezeno / prijato / odmitnuto = z appky; rucne = majitel to vyřídil v Instagramu a odklikl; jinde = na síti už je
  -- odpověď z našeho profilu, kterou neposlala appka; stary = starší než 30 dní při prvním stažení
  constraint ohlas_stav check (stav in ('novy', 'odesila', 'odpovezeno', 'prijato', 'odmitnuto', 'rucne', 'jinde', 'preskoceno', 'stary')),
  constraint ohlas_id_mety unique (sit, druh, externi_id)
);
create index if not exists ohlas_kdy on public.ohlas (kdy desc);
create index if not exists ohlas_cekajici on public.ohlas (kdy desc) where stav in ('novy', 'odesila');

-- Kolik komentářů měl příspěvek naposledy: funkce čte komentáře jen tam, kde se počet změnil (i u starých příspěvků).
create table if not exists public.ohlas_prispevek (
  sit text not null check (sit in ('ig', 'fb')),
  prispevek_id text not null,
  komentaru int not null default 0,
  zkontrolovano timestamptz not null default now(),
  primary key (sit, prispevek_id)
);

-- Stav napojení (jediný řádek). Token ani klíč sem nepatří.
create table if not exists public.ohlas_napojeni (
  id int primary key default 1 check (id = 1),
  majitel uuid references public.osoba(id) on delete set null,   -- jediný, kdo ohlasy vidí a dostává oznámení
  v_noci boolean not null default true,   -- oznámení o nových chodí hned, i v nočním klidu
  pripojeno timestamptz,                  -- null = token není vložený (nebo byl odpojen)
  ig_id text,
  ig_jmeno text,
  fb_id text,
  fb_jmeno text,
  token_do timestamptz,                   -- kdy token vyprší (null = nikdy, nebo to Meta neřekla)
  posledni_pokus timestamptz,
  posledni_uspech timestamptz,
  brzda_do timestamptz,                   -- Meta omezuje počet dotazů: do té doby se nikdo neptá
  chyba text,                             -- poslední stažení nevyšlo
  chyba_ohlasena timestamptz,             -- kdy naposledy odešla do telefonu zpráva, že stahování nejde
  varovani text,                          -- vyšlo, ale něco Meta neposílá (chybí oprávnění, appka u Mety není zveřejněná…)
  chyb_v_rade int not null default 0,
  claude_model text,                      -- kdo píše návrhy, třeba „Claude Opus 5.6“ (null = klíč není vložený)
  claude_chyba text,                      -- proč návrhy teď nejdou (neplatný klíč, došel měsíční kredit)
  pripomenuto timestamptz,                -- kdy naposledy odešla připomínka, že něco čeká déle než den
  souhrn jsonb                            -- co Meta ukázala při připojení (zkouška, že je opravdu vidět, co má být)
);
insert into public.ohlas_napojeni as n (id, majitel)
select 1, (array_agg(o.id))[1] from public.osoba o where o.role = 'spravce' and o.aktivni having count(*) = 1
on conflict (id) do update set majitel = coalesce(n.majitel, excluded.majitel);

create or replace function public.ohlasy_majitel() returns uuid
language sql stable security definer set search_path = '' as $$
  select o.id from public.ohlas_napojeni n join public.osoba o on o.id = n.majitel where n.id = 1 and o.aktivni and o.role = 'spravce'
$$;
create or replace function public.ohlasy_jsem_majitel() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.uid() = public.ohlasy_majitel(), false)
$$;

alter table public.ohlas enable row level security;
alter table public.ohlas_prispevek enable row level security;
alter table public.ohlas_napojeni enable row level security;
drop policy if exists ohlas_cte on public.ohlas;
create policy ohlas_cte on public.ohlas for select to authenticated using ((select public.ohlasy_jsem_majitel()));
drop policy if exists ohlas_napojeni_cte on public.ohlas_napojeni;
create policy ohlas_napojeni_cte on public.ohlas_napojeni for select to authenticated using ((select public.ohlasy_jsem_majitel()));
revoke all on public.ohlas, public.ohlas_prispevek, public.ohlas_napojeni from anon, authenticated;
grant select on public.ohlas, public.ohlas_napojeni to authenticated;
grant select, insert, update, delete on public.ohlas, public.ohlas_prispevek, public.ohlas_napojeni to service_role;

-- ---------------------------------------------------------------------
-- Token Mety, klíč ke Claude a klíč plánovače v trezoru – jen pro funkci ohlasy (service_role), appka k nim nemá přístup
-- ---------------------------------------------------------------------
create or replace function public.ohlasy_tajne(p_co text) returns text
language sql stable security definer set search_path = '' as $$
  select ds.decrypted_secret from vault.decrypted_secrets ds
   where ds.name = case p_co when 'meta' then 'meta_token' when 'claude' then 'ohlasy_claude' end
$$;

-- Uloží token nebo klíč (null = smaže ho; stažené ohlasy zůstanou).
create or replace function public.ohlasy_nastav_tajne(p_co text, p_hodnota text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_nazev text := case p_co when 'meta' then 'meta_token' when 'claude' then 'ohlasy_claude' end;
  v_id uuid;
begin
  if v_nazev is null then raise exception 'Neznámé tajemství.'; end if;
  select s.id into v_id from vault.secrets s where s.name = v_nazev;
  if p_hodnota is null then
    if v_id is not null then delete from vault.secrets s where s.id = v_id; end if;
    return;
  end if;
  if p_hodnota !~ '^[!-~]+$' or length(p_hodnota) not between 40 and 1000 then raise exception 'Tohle nevypadá jako token ani klíč (dlouhý text bez mezer).'; end if;
  if v_id is null then
    perform vault.create_secret(p_hodnota, v_nazev, case p_co when 'meta' then 'Token Mety pro Více → Instagram a Facebook (funkce ohlasy)'
      else 'Klíč ke Claude pro návrhy odpovědí (funkce ohlasy)' end);
  else
    perform vault.update_secret(v_id, p_hodnota);
  end if;
end $$;

create or replace function public.ohlasy_planovac_plati(p_klic text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(length(p_klic), 0) >= 32 and exists (
    select 1 from vault.decrypted_secrets ds where ds.name = 'ohlasy_planovac' and ds.decrypted_secret = p_klic)
$$;

-- Naplánované stažení (každou minutu): zavolá funkci ohlasy, jen když je token vložený a Meta nebrzdí. Většinou jen rychle
-- (nové komentáře a označení), každou patnáctou minutu všechno. Od 23 do 6 h stačí jednou za 5 minut.
create or replace function public.ohlasy_stahni_planovane(p_ted timestamptz default now()) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_klic text;
  v_hodina int := extract(hour from p_ted at time zone 'Europe/Prague');
  v_minuta int := extract(minute from p_ted);
begin
  if not exists (select 1 from vault.secrets s where s.name = 'meta_token')
     or exists (select 1 from public.ohlas_napojeni n where n.brzda_do > p_ted)
     or ((v_hodina >= 23 or v_hodina < 6) and v_minuta % 5 <> 1) then
    return null;
  end if;
  select ds.decrypted_secret into v_klic from vault.decrypted_secrets ds where ds.name = 'ohlasy_planovac';
  if v_klic is null then
    v_klic := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    perform vault.create_secret(v_klic, 'ohlasy_planovac', 'Klíč naplánovaného stahování ohlasů (pg_cron → funkce ohlasy)');
  end if;
  return net.http_post(
    url := 'https://mylyuujwzcvfsenkhmal.supabase.co/functions/v1/ohlasy',
    body := jsonb_build_object('akce', 'stahni', 'planovane', true, 'rychle', v_minuta % 15 <> 11),
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_klic),
    timeout_milliseconds := 60000);
end $$;

-- ---------------------------------------------------------------------
-- Uložit, co funkce stáhla
-- ---------------------------------------------------------------------
-- p = { polozky: [{ sit, druh, externi_id, …, vyrizeno }], prispevky: [{ sit, prispevek_id, komentaru }], pozvanky: [id…] | null }
-- vyrizeno = pod komentářem už je naše pozdější odpověď (nase_odpoved, nase_kdy). pozvanky = všechny, které teď u Mety čekají
-- (null = nepovedlo se zjistit); co v nich chybí, vyřídil někdo jinde. Vrací počet nových, které čekají na reakci.
create or replace function public.ohlasy_uloz(p jsonb, p_ted timestamptz default now()) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_nove int;
begin
  with vstup as (
    select distinct on (x.sit, x.druh, x.externi_id) x.*
      from jsonb_to_recordset(coalesce(p -> 'polozky', '[]'::jsonb)) as x(
        sit text, druh text, externi_id text, prispevek_id text, odpovedet_na text, oslovit text, autor text, text text,
        prispevek text, odkaz text, doporucuje boolean, kdy timestamptz, vyrizeno boolean, nase_odpoved text, nase_kdy timestamptz)
     where coalesce(x.externi_id, '') <> ''
     order by x.sit, x.druh, x.externi_id, x.odpovedet_na nulls last   -- ve dvou seznamech najednou: ta, na kterou jde odpovědět
  ), ulozene as (
    insert into public.ohlas as o (sit, druh, externi_id, prispevek_id, odpovedet_na, oslovit, autor, text, prispevek, odkaz,
                                   doporucuje, kdy, stav, vyrizeno, odpoved, prijato)
    select v.sit, v.druh, v.externi_id, v.prispevek_id, v.odpovedet_na, v.oslovit, left(v.autor, 200), left(v.text, 4000),
           left(v.prispevek, 300), left(v.odkaz, 500), v.doporucuje, coalesce(v.kdy, p_ted),
           case when coalesce(v.kdy, p_ted) < p_ted - interval '30 days' then 'stary'
                when coalesce(v.vyrizeno, false) then 'jinde' else 'novy' end,
           case when coalesce(v.vyrizeno, false) then coalesce(v.nase_kdy, p_ted) end,
           case when coalesce(v.vyrizeno, false) then left(v.nase_odpoved, 2000) end, p_ted
      from vstup v
    on conflict (sit, druh, externi_id) do update set
      autor = coalesce(excluded.autor, o.autor),
      text = coalesce(excluded.text, o.text),
      prispevek = coalesce(excluded.prispevek, o.prispevek),
      odkaz = coalesce(excluded.odkaz, o.odkaz),
      odpovedet_na = coalesce(excluded.odpovedet_na, o.odpovedet_na),
      -- excluded.vyrizeno = naše odpověď už tam je: buď právě odešla z appky, nebo odpověděl někdo přímo na Instagramu nebo
      -- Facebooku. Nepočítá se odpověď starší než chvíle, kdy majitel ohlas vrátil nebo začal odesílat svou.
      stav = case when o.stav = 'odesila' and excluded.vyrizeno > o.odesila_od - interval '2 minutes' then 'odpovezeno'
                  when o.stav = 'novy' and excluded.vyrizeno > coalesce(o.vraceno, '-infinity') then 'jinde' else o.stav end,
      vyrizeno = case when (o.stav = 'odesila' and excluded.vyrizeno > o.odesila_od - interval '2 minutes')
                        or (o.stav = 'novy' and excluded.vyrizeno > coalesce(o.vraceno, '-infinity')) then excluded.vyrizeno else o.vyrizeno end,
      odpoved = case when o.stav = 'novy' and excluded.vyrizeno > coalesce(o.vraceno, '-infinity') then excluded.odpoved else o.odpoved end,
      odesila_od = case when o.stav = 'odesila' and excluded.vyrizeno > o.odesila_od - interval '2 minutes' then null else o.odesila_od end
    returning o.stav, (o.prijato = p_ted) as nova
  )
  select count(*) into v_nove from ulozene u where u.nova and u.stav = 'novy';

  -- pozvánky, které už u Mety nečekají
  if jsonb_typeof(p -> 'pozvanky') = 'array' then
    update public.ohlas o set
        stav = case when o.stav = 'odesila' and o.odpoved = 'prijmout' then 'prijato'
                    when o.stav = 'odesila' and o.odpoved = 'odmitnout' then 'odmitnuto' else 'jinde' end,
        vyrizeno = p_ted, odesila_od = null
     where o.druh = 'pozvanka' and o.stav in ('novy', 'odesila') and not (p -> 'pozvanky' ? o.externi_id);
  end if;

  insert into public.ohlas_prispevek as pr (sit, prispevek_id, komentaru, zkontrolovano)
  select distinct on (x.sit, x.prispevek_id) x.sit, x.prispevek_id, greatest(coalesce(x.komentaru, 0), 0), p_ted
    from jsonb_to_recordset(coalesce(p -> 'prispevky', '[]'::jsonb)) as x(sit text, prispevek_id text, komentaru int)
   where coalesce(x.prispevek_id, '') <> ''
   order by x.sit, x.prispevek_id
  on conflict (sit, prispevek_id) do update set komentaru = excluded.komentaru, zkontrolovano = excluded.zkontrolovano;

  -- Meta při odesílání neodpověděla a odpověď se tam ani teď neobjevila: vrátit k odeslání i s rozepsaným textem
  update public.ohlas o set stav = 'novy', odesila_od = null, vyridil = null, odpoved = null,
         navrh = case when o.druh = 'pozvanka' then o.navrh else coalesce(o.odpoved, o.navrh) end
   where o.stav = 'odesila' and o.odesila_od < p_ted - interval '10 minutes';

  -- vyřízené starší než rok se mažou (při dalším stažení by se uložily jako „stary“, takže se neohlásí)
  delete from public.ohlas o where o.stav not in ('novy', 'odesila') and o.kdy < p_ted - interval '1 year'
    and o.prijato < p_ted - interval '1 year';
  return jsonb_build_object('novych', v_nove);
end $$;

-- ---------------------------------------------------------------------
-- Do telefonu, vždy jen majiteli. Nezdařené oznámení nikdy nezastaví stahování.
-- ---------------------------------------------------------------------
create or replace function public.ohlasy_posli(p_id uuid, p_nazev text, p_text text, p_ted timestamptz) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_kdo uuid := public.ohlasy_majitel();
begin
  if v_kdo is null then return false; end if;
  perform public.web_poslat('INSERT', 'zapisnik_pripominka', jsonb_build_object(
    'id', p_id,
    'klic', p_id::text || '@' || floor(extract(epoch from p_ted))::bigint,
    'osoby', jsonb_build_array(v_kdo),
    'nazev', left(p_nazev, 120),
    'text', left(regexp_replace(p_text, '\s*\n\s*', ' ', 'g'), 300)), null);
  return true;
exception when others then
  return false;
end $$;

create or replace function public.ohlasy_nocni_klid(p_ted timestamptz) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_klid jsonb;
  v_hm text := to_char(p_ted at time zone 'Europe/Prague', 'HH24:MI');
  v_od text;
  v_do text;
begin
  select n.hodnota into v_klid from public.nastaveni n where n.klic = 'nocni_klid';
  v_od := coalesce(v_klid ->> 'od', '20:00');
  v_do := coalesce(v_klid ->> 'do', '07:00');
  return v_od ~ '^\d{2}:\d{2}$' and v_do ~ '^\d{2}:\d{2}$' and v_od <> v_do
    and ((v_od < v_do and v_hm >= v_od and v_hm < v_do) or (v_od > v_do and (v_hm >= v_od or v_hm < v_do)));
end $$;

-- Jedna zpráva za všechno nové, hned (v noci podle ohlas_napojeni.v_noci). Když nic nového není a něco čeká déle než den,
-- jednou denně (9–20 h) připomínka. Vrací, kolika ohlasů se zpráva týkala.
create or replace function public.ohlasy_oznam(p_ted timestamptz default now()) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  NAZVY constant jsonb := '{"komentar": "Komentář", "oznaceni": "Označení", "pozvanka": "Pozvánka ke spolupráci", "recenze": "Recenze"}';
  v_hm text := to_char(p_ted at time zone 'Europe/Prague', 'HH24:MI');
  v_nove boolean;
  v_n integer;
  v_prvni public.ohlas;
  v_radky text;
  v_dni integer;
  v_nazev text;
begin
  perform pg_advisory_xact_lock(hashtext('ohlasy_oznam'));   -- dvě kontroly zaráz nepošlou totéž dvakrát
  if public.ohlasy_nocni_klid(p_ted) and not coalesce((select s.v_noci from public.ohlas_napojeni s where s.id = 1), true) then return 0; end if;
  if public.ohlasy_majitel() is null then return 0; end if;

  v_nove := exists (select 1 from public.ohlas o where o.stav = 'novy' and o.oznameno is null);
  if not v_nove then
    if v_hm < '09:00' or v_hm >= '20:00'
       or exists (select 1 from public.ohlas_napojeni s where s.pripomenuto > p_ted - interval '23 hours')
       or not exists (select 1 from public.ohlas o where o.stav = 'novy' and o.oznameno < p_ted - interval '1 day') then
      return 0;
    end if;
  end if;
  -- nové: jen ty; připomínka: všechno, co čeká (nejstarší první)
  select count(*)::int into v_n from public.ohlas o where o.stav = 'novy' and (o.oznameno is null or not v_nove);
  select * into v_prvni from public.ohlas o where o.stav = 'novy' and (o.oznameno is null or not v_nove)
   order by case when v_nove then o.kdy end desc, o.kdy limit 1;
  select string_agg(r.radek, ' · ') into v_radky from (
    select coalesce(o.autor, 'Někdo') || ': ' || left(coalesce(nullif(btrim(o.text), ''), lower(NAZVY ->> o.druh)), case when v_n = 1 then 200 else 60 end) as radek
      from public.ohlas o where o.stav = 'novy' and (o.oznameno is null or not v_nove)
     order by case when v_nove then o.kdy end desc, o.kdy limit 4) r;
  v_dni := greatest(1, (p_ted at time zone 'Europe/Prague')::date - (v_prvni.kdy at time zone 'Europe/Prague')::date);
  v_nazev := case
    when not v_nove then 'Na reakci ' || case when v_n between 2 and 4 then 'čekají ' else 'čeká ' end || v_n
      || case when v_n = 1 then ' ohlas' when v_n < 5 then ' ohlasy' else ' ohlasů' end
      || ', nejdéle ' || v_dni || case when v_dni = 1 then ' den' when v_dni < 5 then ' dny' else ' dní' end
    when v_n = 1 then (NAZVY ->> v_prvni.druh) || case v_prvni.sit when 'ig' then ' na Instagramu' else ' na Facebooku' end
    else v_n || case when v_n < 5 then ' nové ohlasy' else ' nových ohlasů' end || ' z Instagramu a Facebooku' end;
  if v_nove then
    update public.ohlas o set oznameno = p_ted where o.stav = 'novy' and o.oznameno is null;
  else
    update public.ohlas_napojeni s set pripomenuto = p_ted where s.id = 1;
  end if;
  perform public.ohlasy_posli(v_prvni.id, v_nazev, v_radky, p_ted);
  return v_n;
end $$;

-- Stažení nevyšlo. Majiteli se to ohlásí hned u neplatného tokenu (p_vazna), jinak až po hodině bez úspěchu; nejvýš jednou
-- denně a v nočním klidu nikdy. Nejde to přes hlídače (db/032): jeho zprávy by mohl vidět i jiný správce.
create or replace function public.ohlasy_nevyslo(p_chyba text, p_vazna boolean default false, p_ted timestamptz default now()) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  n public.ohlas_napojeni;
begin
  update public.ohlas_napojeni s set chyba = left(p_chyba, 500), chyb_v_rade = s.chyb_v_rade + 1 where s.id = 1 returning s.* into n;
  if n.id is null or n.pripojeno is null or n.chyba_ohlasena > p_ted - interval '24 hours' or public.ohlasy_nocni_klid(p_ted)
     or not (p_vazna or coalesce(n.posledni_uspech, n.pripojeno) < p_ted - interval '1 hour') then
    return false;
  end if;
  update public.ohlas_napojeni s set chyba_ohlasena = p_ted where s.id = 1;
  return public.ohlasy_posli('00000000-0000-4000-8000-000000000061', 'Instagram a Facebook se nestahují', p_chyba, p_ted);
end $$;

-- ---------------------------------------------------------------------
-- Návrhy odpovědí od Claude
-- ---------------------------------------------------------------------
-- Vybere, k čemu napsat návrh, a označí to, ať to souběžná kontrola nepíše podruhé. p_id = nový návrh na přání.
create or replace function public.ohlasy_k_napsani(p_id uuid default null, p_prani text default null, p_ted timestamptz default now())
returns setof public.ohlas
language sql volatile security definer set search_path = '' as $$
  update public.ohlas o set navrh_od = p_ted, navrh_pokusu = case when p_id is null then o.navrh_pokusu + 1 else 1 end,
         navrh_prani = left(nullif(btrim(p_prani), ''), 300)
   where o.id in (
     select x.id from public.ohlas x
      where x.stav = 'novy' and x.druh in ('komentar', 'oznaceni', 'recenze')
        and case when p_id is not null then x.id = p_id
                 else x.navrh is null and x.rada is null and x.navrh_pokusu < 3 and (x.navrh_od is null or x.navrh_od < p_ted - interval '4 minutes') end
      order by x.kdy desc limit 5 for update skip locked)
  returning o.*
$$;

-- Uloží návrh a radu. Nic neposílá. Používá ji funkce ohlasy a projekt „Marketing myčky“ v Claude (přes konektor Supabase).
-- false = ohlas už nečeká (mezitím ho někdo vyřídil).
create or replace function public.ohlasy_uloz_navrh(p_id uuid, p_navrh text, p_rada text default null) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.ohlas o set navrh = nullif(left(btrim(p_navrh), 1000), ''), rada = nullif(left(btrim(p_rada), 300), ''), navrh_od = null
   where o.id = p_id and o.stav = 'novy' and o.druh <> 'pozvanka';
  return found;
end $$;

-- ---------------------------------------------------------------------
-- Odeslání odpovědi: zamknout → funkce pošle Metě → zapsat (nebo vrátit). Dvojí ťuknutí nikdy neodešle dvakrát.
-- ---------------------------------------------------------------------
create or replace function public.ohlasy_zamkni(p_id uuid, p_osoba uuid, p_text text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  o public.ohlas;
begin
  update public.ohlas x set stav = 'odesila', odesila_od = now(), odpoved = p_text, vyridil = p_osoba
   where x.id = p_id and x.stav = 'novy' returning x.* into o;
  if o.id is null then
    select * into o from public.ohlas x where x.id = p_id;
    if o.id is null then raise exception 'Tenhle ohlas už tu není.'; end if;
    if o.stav = 'odesila' then raise exception 'Odpověď se právě odesílá, chvilku počkej.'; end if;
    raise exception 'Tohle už je vyřízené.';
  end if;
  return to_jsonb(o);
end $$;

create or replace function public.ohlasy_odeslano(p_id uuid, p_stav text, p_odpoved_id text default null) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_stav not in ('odpovezeno', 'prijato', 'odmitnuto', 'preskoceno') then raise exception 'Neznámý stav.'; end if;
  update public.ohlas o set stav = p_stav, odpoved_id = p_odpoved_id, vyrizeno = now(), odesila_od = null,
         odpoved = case when p_stav = 'preskoceno' then null else o.odpoved end
   where o.id = p_id and o.stav = 'odesila';
end $$;

create or replace function public.ohlasy_vrat(p_id uuid) returns void
language sql volatile security definer set search_path = '' as $$
  update public.ohlas o set stav = 'novy', odesila_od = null, vyridil = null, odpoved = null,
         navrh = case when o.druh = 'pozvanka' then o.navrh else coalesce(o.odpoved, o.navrh) end
   where o.id = p_id and o.stav = 'odesila'
$$;

-- Těsně před odesláním se ukázalo, že z profilu už někdo odpověděl: odklidit a ukázat jeho odpověď.
create or replace function public.ohlasy_jinde(p_id uuid, p_text text, p_kdy timestamptz default null) returns void
language sql volatile security definer set search_path = '' as $$
  update public.ohlas o set stav = 'jinde', odpoved = left(p_text, 2000), vyrizeno = coalesce(p_kdy, now()), oznameno = coalesce(o.oznameno, now())
   where o.id = p_id and o.stav = 'novy'
$$;

-- Majitel v appce: vyřízeno ručně (odpověděl v Instagramu), nechat být, nebo vrátit mezi čekající.
create or replace function public.ohlas_vyrid(p_id uuid, p_stav text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_stav text;
begin
  if not public.ohlasy_jsem_majitel() then raise exception 'Na tohle nemáš oprávnění.'; end if;
  if p_stav not in ('rucne', 'preskoceno', 'novy') then raise exception 'Neznámý stav.'; end if;
  select o.stav into v_stav from public.ohlas o where o.id = p_id for update;
  if v_stav is null then raise exception 'Tenhle ohlas už tu není.'; end if;
  if v_stav not in ('novy', 'rucne', 'preskoceno', 'jinde', 'stary') then raise exception 'Odpověď z appky už odešla, tohle změnit nejde.'; end if;
  update public.ohlas o set stav = p_stav,
         vyridil = case when p_stav = 'novy' then null else auth.uid() end,
         vyrizeno = case when p_stav = 'novy' then null else now() end,
         odpoved = case when p_stav = 'novy' then null else o.odpoved end,
         vraceno = case when p_stav = 'novy' then now() else o.vraceno end,
         oznameno = coalesce(o.oznameno, now())   -- vrácený se do telefonu znovu nehlásí
   where o.id = p_id;
end $$;

-- Přepínač „Oznámení i v noci“.
create or replace function public.ohlasy_v_noci(p_ano boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.ohlasy_jsem_majitel() then raise exception 'Na tohle nemáš oprávnění.'; end if;
  update public.ohlas_napojeni n set v_noci = coalesce(p_ano, true) where n.id = 1;
end $$;

revoke all on function public.ohlasy_majitel(), public.ohlasy_jsem_majitel(), public.ohlasy_tajne(text), public.ohlasy_nastav_tajne(text, text),
  public.ohlasy_planovac_plati(text), public.ohlasy_uloz(jsonb, timestamptz), public.ohlasy_oznam(timestamptz),
  public.ohlasy_nevyslo(text, boolean, timestamptz), public.ohlasy_k_napsani(uuid, text, timestamptz), public.ohlasy_uloz_navrh(uuid, text, text),
  public.ohlasy_zamkni(uuid, uuid, text), public.ohlasy_odeslano(uuid, text, text), public.ohlasy_vrat(uuid), public.ohlasy_jinde(uuid, text, timestamptz),
  public.ohlas_vyrid(uuid, text), public.ohlasy_v_noci(boolean) from public, anon, authenticated;
revoke all on function public.ohlasy_stahni_planovane(timestamptz), public.ohlasy_posli(uuid, text, text, timestamptz), public.ohlasy_nocni_klid(timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function public.ohlasy_majitel(), public.ohlasy_tajne(text), public.ohlasy_nastav_tajne(text, text), public.ohlasy_planovac_plati(text),
  public.ohlasy_uloz(jsonb, timestamptz), public.ohlasy_oznam(timestamptz), public.ohlasy_nevyslo(text, boolean, timestamptz),
  public.ohlasy_k_napsani(uuid, text, timestamptz), public.ohlasy_uloz_navrh(uuid, text, text), public.ohlasy_zamkni(uuid, uuid, text),
  public.ohlasy_odeslano(uuid, text, text), public.ohlasy_vrat(uuid), public.ohlasy_jinde(uuid, text, timestamptz) to service_role;
grant execute on function public.ohlasy_jsem_majitel(), public.ohlas_vyrid(uuid, text), public.ohlasy_v_noci(boolean) to authenticated;

-- ---------------------------------------------------------------------
-- Noční záloha (db/014, db/046) kopíruje na Google Disk všechny tabulky. Ohlasy vidí jen majitel, tak v ní nejsou: komentáře
-- i odpovědi zůstávají u Mety a po obnově se stáhnou znovu. Jinak je funkce stejná jako v db/046.
-- ---------------------------------------------------------------------
create or replace function public.zaloha_data() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_tabulky jsonb := '{}';
  v_pocty jsonb := '{}';
  v_radky jsonb;
  v_n bigint;
  v_migrace jsonb := '[]';
  t record;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relispartition and c.relname !~ '^ohlas' order by c.relname loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb), count(*) from public.%I x', t.relname)
      into v_radky, v_n;
    v_tabulky := v_tabulky || jsonb_build_object(t.relname, v_radky);
    v_pocty := v_pocty || jsonb_build_object(t.relname, v_n);
  end loop;
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    execute 'select coalesce(jsonb_agg(coalesce(m.name, m.version) order by m.version), ''[]'') from supabase_migrations.schema_migrations m'
      into v_migrace;
  end if;
  return jsonb_build_object(
    'format', 'mycka-zaloha',
    'verze', 1,
    'vytvoreno', now(),
    'migrace', v_migrace,
    'pocty', v_pocty,
    'tabulky', v_tabulky,
    -- přihlášení: jen údaje k obnově účtů, žádná hesla ani tokeny
    'uzivatele', (select coalesce(jsonb_agg(u.j order by u.j ->> 'email'), '[]') from (
      select (select jsonb_object_agg(e.key, e.value) from jsonb_each(to_jsonb(au)) e
              where e.key in ('id', 'email', 'phone', 'created_at', 'updated_at', 'email_confirmed_at', 'phone_confirmed_at',
                              'last_sign_in_at', 'raw_app_meta_data', 'raw_user_meta_data', 'banned_until', 'deleted_at',
                              'is_anonymous')) as j
      from auth.users au) u),
    -- soubory v úložišti: verze (eTag) pozná, co už v záloze je
    'soubory', (select coalesce(jsonb_agg(jsonb_build_object(
        'bucket', o.bucket_id,
        'cesta', o.name,
        'verze', coalesce(to_jsonb(o) -> 'metadata' ->> 'eTag', to_jsonb(o) ->> 'updated_at', to_jsonb(o) ->> 'created_at', ''),
        'velikost', nullif(to_jsonb(o) -> 'metadata' ->> 'size', '')::bigint,
        'typ', to_jsonb(o) -> 'metadata' ->> 'mimetype') order by o.bucket_id, o.name), '[]')
      from storage.objects o where o.name is not null and right(o.name, 1) <> '/' and o.bucket_id <> 'zalohy')
  );
end $$;

-- Každou minutu (co se kdy stahuje, rozhodne ohlasy_stahni_planovane). Jen tam, kde je pg_cron (Supabase, ne testy).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    execute 'create extension if not exists pg_cron with schema pg_catalog';
    perform cron.schedule('ohlasy', '* * * * *', 'select public.ohlasy_stahni_planovane()');
  end if;
end $$;
