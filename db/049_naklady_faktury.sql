-- 049: Náklady, archiv faktur, spotřeba zařízení a porovnání s trhem (Michal 15. 12. 2026: „postavíme kompletní sledování
-- všech nákladů. udělej skript na vytahování všech faktur z emailu, ať vyčítá z faktur všechny údaje, a udělej na to archiv …
-- dospět ke skutečné spotřebě vody výpočtem průtoku všech zařízení a podle motohodin. Udělej místo, kam tyto věci zadáš,
-- s možností je měnit plus přidávat proměnné … skript, který to bude pravidelně porovnávat s trhem … každou podezřelost
-- vyznačit“ a „snaž se vyřešit co nejvíce skriptem, aby to běželo trvale bez tokenů“).
--  * faktura        – archiv všech faktur: čte je funkce faktury (skript Gmailu nebo nahrané v appce), bez AI
--  * dodavatel      – adresář podle IČO s kategorií nákladu (faktura i platba z účtu se podle něj zařadí sama)
--  * platba_zarazeni – ruční zařazení platby z účtu Fio, ke které faktura není
--  * spotreba       – zařízení a proměnné modelu spotřeby (voda, elektřina, teplo), všechno jde měnit a přidávat
--  * trh_den, trh_cena – burza, kurz a teploty po dnech; ceníkové ceny s platností (teplo z parovodu, říční voda, přípojka)
--  * nalez          – co z podezřelých věcí už Michal ví nebo řeší
-- Denně ráno je stahuje a vyhodnocuje funkce trh (pg_cron → trh_spust). Všechno jen pro správce. Jen přidává, jde pustit znovu.

-- ---------------------------------------------------------------------
-- Dodavatelé a kategorie nákladů
-- ---------------------------------------------------------------------
create table if not exists public.dodavatel (
  klic text primary key check (length(klic) between 2 and 60),   -- IČO; zahraniční VAT ID nebo IBAN; bez faktury „platba:…“
  nazev text not null check (length(btrim(nazev)) between 1 and 120),
  kategorie text not null default 'nezarazeno',                  -- viz KATEGORIE v js/naklady.js
  ucty text[] not null default '{}',                             -- na jaké účty se mu platí (platba bez faktury)
  hledat text[] not null default '{}',                           -- text v platbě kartou (jméno obchodu)
  pravidelne boolean not null default false,                     -- faktura chodí každý měsíc → hlídat, že přišla
  poznamka text check (poznamka is null or length(poznamka) <= 1000),
  zmenil uuid references public.osoba (id) on delete set null,
  zmeneno timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Archiv faktur
-- ---------------------------------------------------------------------
create table if not exists public.faktura (
  id uuid primary key default gen_random_uuid(),
  doklad text not null unique check (length(doklad) between 3 and 140),   -- dodavatel|číslo, ať se stejná faktura nezapíše dvakrát
  dodavatel text references public.dodavatel (klic) on update cascade on delete set null,
  dodavatel_nazev text,                         -- jak stojí na faktuře
  druh text not null default 'faktura' check (druh in ('faktura', 'dobropis', 'zaloha', 'platba', 'vydana', 'jine')),
  kategorie text,                               -- jen když se liší od dodavatele (pronajímatel: nájem × energie)
  cislo text check (cislo is null or length(cislo) <= 60),
  vs text, ucet text,
  vystaveno date, splatnost date, plneni date,
  obdobi date check (obdobi is null or extract(day from obdobi) = 1),     -- do kterého měsíce náklad patří
  mesicu int not null default 1 check (mesicu between 1 and 60),          -- rozpočítat na víc měsíců (pojištění na rok = 12)
  mena text not null default 'CZK', kurz numeric not null default 1 check (kurz > 0),
  zaklad numeric, dph numeric, celkem numeric, k_uhrade numeric,          -- v měně faktury
  zaklad_kc numeric generated always as (round(coalesce(zaklad, celkem) * kurz, 2)) stored,   -- náklad firmy (plátce DPH)
  celkem_kc numeric generated always as (round(celkem * kurz, 2)) stored,
  zaplaceno boolean not null default false,     -- na faktuře stojí, že už je zaplacená (karta, záloha)
  preneseni boolean not null default false,     -- přenesená daňová povinnost
  sazby jsonb not null default '[]',
  polozky jsonb not null default '[]',
  stav text not null default 'ok' check (stav in ('ok', 'kontrola', 'vyrazeno')),
  chyby text[] not null default '{}', upozorneni text[] not null default '{}',
  text text,                                    -- celý text faktury (hledání)
  soubor text, soubor_typ text, soubor_nazev text, otisk text,            -- soubor v úložišti „doklady“
  email_id text, email_od text, email_predmet text, odkaz text,           -- faktura, která chodí jen jako odkaz
  prijato timestamptz not null default now(),
  zdroj text not null default 'rucne' check (zdroj in ('email', 'rucne', 'import')),
  rucne boolean not null default false,         -- údaje opravil člověk → skript je už nepřepíše
  poznamka text check (poznamka is null or length(poznamka) <= 1000),
  zmenil uuid references public.osoba (id) on delete set null,
  zmeneno timestamptz not null default now()
);
create index if not exists faktura_obdobi on public.faktura (obdobi desc);
create index if not exists faktura_dodavatel on public.faktura (dodavatel);
create index if not exists faktura_otisk on public.faktura (otisk) where otisk is not null;

-- Které e-maily už skript Gmailu poslal (posílá jen ID, obsah e-mailů se neukládá).
create table if not exists public.faktura_posta (
  email_id text primary key check (length(email_id) between 4 and 100),
  prijato timestamptz,
  vysledek jsonb not null default '{}',
  zapsano timestamptz not null default now()
);

-- Platba z účtu, ke které faktura není (nebo ji appka spárovala špatně): kategorie, nebo ručně vybraná faktura.
create table if not exists public.platba_zarazeni (
  pohyb_id bigint primary key references public.ucet_pohyb (id) on delete cascade,
  faktura_id uuid references public.faktura (id) on delete set null,
  kategorie text,
  nazev text check (nazev is null or length(nazev) <= 120),
  poznamka text check (poznamka is null or length(poznamka) <= 1000),
  zmenil uuid references public.osoba (id) on delete set null,
  zmeneno timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Model spotřeby: proměnné a spotřebiče (js/spotreba.js)
-- ---------------------------------------------------------------------
create table if not exists public.spotreba (
  klic text primary key check (klic ~ '^[a-z][a-z0-9_]{1,40}$'),          -- jméno do vzorců
  typ text not null default 'spotrebic' check (typ in ('promenna', 'spotrebic')),
  skupina text not null default 'ostatni',
  nazev text not null check (length(btrim(nazev)) between 1 and 120),
  hodnota numeric,
  vzorec text check (vzorec is null or length(vzorec) <= 300),            -- místo čísla: třeba „prutok * voda_tece / 100“
  mesice numeric[] check (mesice is null or array_length(mesice, 1) = 12), -- leden–prosinec (teplota řeky)
  jednotka text,
  medium text check (medium is null or medium in ('voda', 'elektrina', 'teplo')),
  podle text,                                                              -- čím se násobí (ZAKLADY v js/spotreba.js)
  prah numeric,                                                            -- pod kolik °C běží (podle = mraz)
  kusu numeric not null default 1 check (kusu >= 0),
  podil numeric not null default 100 check (podil >= 0),                   -- kolik % té doby
  boxy int[],                                                              -- jen některé boxy (prázdné = všechny)
  voda_druh text check (voda_druh is null or voda_druh in ('studena', 'tepla', 'osmoza', 'odpad')),
  zmekcena boolean not null default false,                                 -- jde přes změkčovač
  zdroj text not null default 'odhad' check (zdroj in ('stitek', 'mereni', 'odhad', 'faktura', 'cenik', 'doplnit')),
  zarizeni_id uuid references public.zarizeni (id) on delete set null,
  plati_od date, plati_do date,
  aktivni boolean not null default true,
  poradi int not null default 500,
  poznamka text check (poznamka is null or length(poznamka) <= 1000),
  zmenil uuid references public.osoba (id) on delete set null,
  zmeneno timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Trh: burza, kurz a teploty po dnech; ceníkové ceny s platností
-- ---------------------------------------------------------------------
create table if not exists public.trh_den (
  den date primary key,
  spot_eur numeric,          -- průměr dne na denním trhu, EUR/MWh
  kurz numeric,              -- Kč za euro
  spot_kc numeric,           -- Kč/MWh bez DPH
  teploty numeric[],         -- 24 hodinových průměrů v Kralupech (ČHMÚ), místní čas
  zapsano timestamptz not null default now()
);
create table if not exists public.trh_cena (
  klic text not null check (klic ~ '^[a-z][a-z0-9_]{1,40}$'),
  plati_od date not null,
  nazev text not null check (length(btrim(nazev)) between 1 and 160),
  hodnota numeric not null,
  jednotka text not null,
  zdroj text, odkaz text,
  poznamka text check (poznamka is null or length(poznamka) <= 1000),
  zmenil uuid references public.osoba (id) on delete set null,
  zmeneno timestamptz not null default now(),
  primary key (klic, plati_od)
);
create table if not exists public.trh_stav (
  id int primary key default 1 check (id = 1),
  naposledy timestamptz, vysledek jsonb not null default '{}', chyba text
);
create table if not exists public.nalez (
  klic text primary key check (length(klic) between 2 and 120),
  stav text not null default 'vim' check (stav in ('vim', 'resim')),
  poznamka text check (poznamka is null or length(poznamka) <= 1000),
  zmenil uuid references public.osoba (id) on delete set null,
  zmeneno timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Přístup: všechno jen správce (zápis funkcí běží pod service_role)
-- ---------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['dodavatel', 'faktura', 'platba_zarazeni', 'spotreba', 'trh_cena', 'nalez', 'trh_den', 'trh_stav', 'faktura_posta'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('create or replace trigger jen_cteni before insert or update or delete on public.%I for each row execute function public.jen_cteni_hlidej()', t);
  end loop;
  foreach t in array array['dodavatel', 'faktura', 'platba_zarazeni', 'spotreba', 'trh_cena', 'nalez'] loop
    perform public.pravidlo_kdyz_neni('public', t, t || '_spravce',
      'for all to authenticated using (public.je_spravce()) with check (public.je_spravce())');
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create or replace trigger %I before insert or update on public.%I for each row execute function public.podpis_zmeny()', t || '_podpis', t);
  end loop;
  foreach t in array array['trh_den', 'trh_stav', 'faktura_posta'] loop
    perform public.pravidlo_kdyz_neni('public', t, t || '_cte', 'for select to authenticated using (public.je_spravce())');
    execute format('grant select on public.%I to authenticated', t);
    execute format('revoke insert, update, delete, truncate on public.%I from authenticated', t);
  end loop;
end $$;

-- Do archivu chodí i fotky a strojové faktury (ISDOC), některá PDF mají přes 10 MB.
update storage.buckets set file_size_limit = 20971520,
  allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'application/xml', 'text/xml']
 where id = 'doklady' and file_size_limit is distinct from 20971520;

-- Stav skriptu Gmailu i s archivem (Správa → Nastavení → Faktury z e-mailu).
create or replace function public.faktury_stav() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.je_spravce() then raise exception 'Faktury vidí jen správce.'; end if;
  return jsonb_build_object(
    'klic', exists (select 1 from public.vyuctovani_klic k),
    'vytvoreno', (select k.vytvoreno from public.vyuctovani_klic k),
    'naposledy', (select k.naposledy from public.vyuctovani_klic k),
    'emailu', (select count(*) from public.faktura_posta),
    'neposlano', (select count(*) from public.faktura_posta p where p.vysledek ? 'chyba'),
    'pocet', (select count(*) from public.faktura f where f.druh <> 'jine'),
    'bez_souboru', (select count(*) from public.faktura f where f.soubor is null and f.druh <> 'jine'),
    'kontrola', (select count(*) from public.faktura f where f.stav = 'kontrola'),
    'posledni', (select max(f.prijato) from public.faktura f where f.zdroj = 'email'));
end $$;
revoke all on function public.faktury_stav() from public, anon;
grant execute on function public.faktury_stav() to authenticated;

-- ---------------------------------------------------------------------
-- Denní srovnání s trhem: pg_cron → trh_spust → funkce trh (stejně jako stahování z Fio, db/013)
-- ---------------------------------------------------------------------
create or replace function public.trh_klic_plati(p_klic text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(length(p_klic), 0) >= 32 and exists (
    select 1 from vault.decrypted_secrets ds where ds.name = 'trh_planovac' and ds.decrypted_secret = p_klic)
$$;
create or replace function public.trh_spust(p_telo jsonb default '{}') returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_klic text;
begin
  select ds.decrypted_secret into v_klic from vault.decrypted_secrets ds where ds.name = 'trh_planovac';
  if v_klic is null then
    v_klic := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    perform vault.create_secret(v_klic, 'trh_planovac', 'Klíč denního srovnání s trhem (pg_cron → funkce trh)');
  end if;
  return net.http_post(
    url := 'https://mylyuujwzcvfsenkhmal.supabase.co/functions/v1/trh',
    body := coalesce(p_telo, '{}') || jsonb_build_object('planovane', true),
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_klic),
    timeout_milliseconds := 140000);
end $$;
-- Tlačítko „Načíst teď“ v appce: nejvýš jednou za 2 minuty.
create or replace function public.trh_ted() returns bigint
language plpgsql security definer set search_path = '' as $$
begin
  if not public.je_spravce() then raise exception 'Srovnání s trhem spouští jen správce.'; end if;
  if exists (select 1 from public.trh_stav s where s.naposledy > now() - interval '2 minutes') then return null; end if;
  return public.trh_spust('{}');
end $$;
revoke all on function public.trh_klic_plati(text), public.trh_spust(jsonb), public.trh_ted() from public, anon, authenticated;
grant execute on function public.trh_klic_plati(text) to service_role;
grant execute on function public.trh_ted() to authenticated;
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    execute 'create extension if not exists pg_cron with schema pg_catalog';
    perform cron.schedule('trh-denne', '37 5 * * *', 'select public.trh_spust()');   -- 6:37 / 7:37 našeho času
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Veřejné ceny k porovnání (bez DPH). Další rok stačí v appce přidat nový řádek s platností (Náklady → Trh).
-- ---------------------------------------------------------------------
insert into public.trh_cena (klic, plati_od, nazev, hodnota, jednotka, zdroj, odkaz, poznamka) values
  ('teplo_primar', '2026-01-01', 'Teplo z parovodu (primár)', 674, 'Kč/GJ', 'ceník výrobce tepla v Kralupech', null, null),
  ('teplo_primar', '2026-11-01', 'Teplo z parovodu (primár)', 921, 'Kč/GJ', 'ceník výrobce tepla v Kralupech', null, 'zdražení od 1. 11. 2026'),
  ('teplo_primar', '2027-01-01', 'Teplo z parovodu (primár)', 895, 'Kč/GJ', 'ceník výrobce tepla v Kralupech', null, 'od ledna zase zlevní'),
  ('teplo_sekundar', '2026-01-01', 'Teplo z výměníkové stanice (sekundár)', 782.82, 'Kč/GJ', 'ceník výrobce tepla v Kralupech', null, null),
  ('teplo_sekundar', '2026-11-01', 'Teplo z výměníkové stanice (sekundár)', 1069.72, 'Kč/GJ', 'ceník výrobce tepla v Kralupech', null, null),
  ('teplo_sekundar', '2027-01-01', 'Teplo z výměníkové stanice (sekundár)', 999.88, 'Kč/GJ', 'ceník výrobce tepla v Kralupech', null, null),
  ('voda_ricni', '2026-01-01', 'Odběr vody z Vltavy', 5.26, 'Kč/m³', 'Povodí Vltavy, cena za odběr povrchové vody', null, 'surová voda, bez čerpání a rozvodů'),
  ('el_silova', '2026-01-01', 'Silová elektřina pro firmu (fixace)', 3.00, 'Kč/kWh', 'běžné nabídky 2,80–3,40 Kč/kWh', null, 'když by myčka měla vlastní přípojku'),
  ('el_distribuce', '2026-01-01', 'Distribuce nízké napětí C02d', 2.26319, 'Kč/kWh', 'cenové rozhodnutí ERÚ, ČEZ Distribuce', null, null),
  ('el_sluzby', '2026-01-01', 'Systémové služby', 0.16424, 'Kč/kWh', 'cenové rozhodnutí ERÚ', null, null),
  ('el_dan', '2026-01-01', 'Daň z elektřiny', 0.0283, 'Kč/kWh', 'zákon', null, null),
  ('el_jistic', '2026-01-01', 'Jistič 3×63 A', 909, 'Kč/měsíc', 'cenové rozhodnutí ERÚ, ČEZ Distribuce', null, null),
  ('el_odberne_misto', '2026-01-01', 'Odběrné místo a provoz soustavy', 111.87, 'Kč/měsíc', 'cenové rozhodnutí ERÚ a dodavatel', null, null),
  ('el_prirazka', '2026-01-01', 'Obvyklá přirážka k burze na vysokém napětí', 1.30, 'Kč/kWh', 'distribuce, služby a daň na VN podle ERÚ', null, 'co pronajímatel sám platí nad cenu z burzy (zhruba 1,1–1,5)')
on conflict (klic, plati_od) do nothing;

-- ---------------------------------------------------------------------
-- Elektroměr v boudě (topení a nabíjení auta, Michal 15. 12.: „má svůj elektroměr, ale platí se společně s myčkou“)
-- ---------------------------------------------------------------------
alter table public.meridlo_odecet drop constraint if exists meridlo_odecet_meridlo_check;
alter table public.meridlo_odecet add constraint meridlo_odecet_meridlo_check check (meridlo in ('voda', 'elektrina', 'bouda', 'teplo'));

-- ---------------------------------------------------------------------
-- Výchozí model spotřeby (stejný jako VYCHOZI_SPOTREBA v js/spotreba.js). Co už v tabulce je, zůstane, jak to Michal má.
-- ---------------------------------------------------------------------
insert into public.spotreba (klic, typ, skupina, nazev, hodnota, vzorec, mesice, jednotka, medium, podle, prah, kusu, podil, voda_druh, zmekcena, zdroj, poradi, poznamka) values
  ('prutok', 'promenna', 'prutoky', 'Průtok pistole', 11, null, null, 'l/min', null, null, null, 1, 100, null, false, 'stitek', 10, 'Čerpadlo 3HK1.15 při 950 otáčkách. Box 4 (WS201) dává asi 9,8.'),
  ('voda_tece', 'promenna', 'prutoky', 'Jakou část zaplaceného času voda teče', 85, null, null, '%', null, null, null, 1, 100, null, false, 'odhad', 20, 'Zbytek je volba programu, obcházení auta a puštěná spoušť.'),
  ('mycka_sekund', 'promenna', 'prutoky', 'Kolik sekund mytí je za 1 Kč', 3.5, null, null, 's', null, null, null, 1, 100, null, false, 'cenik', 30, 'Když chybí odečty motohodin, spočítají se z tržby.'),
  ('p_myti', 'spotrebic', 'programy', 'Hlavní mytí – teplá voda', null, 'prutok * voda_tece / 100', null, 'l/min', 'voda', 'mth', null, 1, 34, 'tepla', true, 'odhad', 40, null),
  ('p_vosk', 'spotrebic', 'programy', 'Vosk – teplá voda', null, 'prutok * voda_tece / 100', null, 'l/min', 'voda', 'mth', null, 1, 11, 'tepla', true, 'odhad', 50, null),
  ('p_oplach', 'spotrebic', 'programy', 'Oplach – studená voda', null, 'prutok * voda_tece / 100', null, 'l/min', 'voda', 'mth', null, 1, 30, 'studena', false, 'odhad', 60, null),
  ('p_pena', 'spotrebic', 'programy', 'Pěna a předmytí', null, 'prutok * voda_tece / 100', null, 'l/min', 'voda', 'mth', null, 1, 13, 'studena', true, 'odhad', 70, null),
  ('p_osmoza', 'spotrebic', 'programy', 'Závěrečný oplach – osmóza', null, 'prutok * voda_tece / 100', null, 'l/min', 'voda', 'mth', null, 1, 12, 'osmoza', true, 'odhad', 80, 'Neoplachuje každý. 12 % vychází na zhruba 1500 l ve velmi vytížený den.'),
  ('osm_vykon', 'promenna', 'osmoza', 'Kolik osmózy se vyrobí za hodinu', 300, null, null, 'l/h', null, null, null, 1, 100, null, false, 'stitek', 90, 'RO 300/450-BB.'),
  ('osm_prikon', 'promenna', 'osmoza', 'Příkon osmózy', 0.6, null, null, 'kW', null, null, null, 1, 100, null, false, 'stitek', 100, null),
  ('osm_vyteznost', 'promenna', 'osmoza', 'Kolik vody se v osmóze využije', 62, null, null, '%', null, null, null, 1, 100, null, false, 'odhad', 110, 'Zbytek odteče do kanálu. Nová membrána využije víc.'),
  ('osm_nadrz', 'promenna', 'osmoza', 'Zásobník osmózy', 1530, null, null, 'l', null, null, null, 1, 100, null, false, 'stitek', 120, null),
  ('osm_velky_den', 'promenna', 'osmoza', 'Osmóza ve velmi vytížený den', 1500, null, null, 'l', null, null, null, 1, 100, null, false, 'odhad', 130, 'Podle Michala. Appka s tím porovná, co vychází z modelu.'),
  ('osm_odpad', 'spotrebic', 'osmoza', 'Osmóza – voda, která při výrobě odteče', null, '100 / osm_vyteznost - 1', null, 'm³', 'voda', 'osmoza', null, 1, 100, 'odpad', true, 'odhad', 140, null),
  ('osm_cerpadlo', 'spotrebic', 'osmoza', 'Čerpadlo osmózy', null, 'osm_prikon / osm_vykon * 1000', null, 'kWh', 'elektrina', 'osmoza', null, 1, 100, null, false, 'stitek', 150, null),
  ('tvrdost', 'promenna', 'osmoza', 'Tvrdost říční vody', 11, null, null, '°dH', null, null, null, 1, 100, null, false, 'odhad', 160, null),
  ('zmek_kapacita', 'promenna', 'osmoza', 'Změkčovač vydrží do regenerace', 200, null, null, 'm³·°dH', null, null, null, 1, 100, null, false, 'stitek', 170, null),
  ('regen_voda', 'promenna', 'osmoza', 'Voda na jednu regeneraci', 400, null, null, 'l', null, null, null, 1, 100, null, false, 'odhad', 180, null),
  ('regen_sul', 'promenna', 'osmoza', 'Sůl na jednu regeneraci', 5, null, null, 'kg', null, null, null, 1, 100, null, false, 'odhad', 190, null),
  ('regenerace', 'spotrebic', 'osmoza', 'Regenerace změkčovače', null, 'tvrdost / zmek_kapacita * regen_voda', null, 'l', 'voda', 'zmekcena', null, 1, 100, 'odpad', false, 'odhad', 200, null),
  ('t_tepla', 'promenna', 'tepla', 'Teplota teplé vody na mytí', 46, null, null, '°C', null, null, null, 1, 100, null, false, 'odhad', 210, null),
  ('t_reky', 'promenna', 'tepla', 'Teplota říční vody', null, null, '{3,3,5.5,9.5,13.5,17.5,19.5,19.5,17,13,8.5,4.5}'::numeric[], '°C', null, null, null, 1, 100, null, false, 'odhad', 220, 'Po měsících.'),
  ('ucinnost_tepla', 'promenna', 'tepla', 'Účinnost výměníku a rozvodů', 93, null, null, '%', null, null, null, 1, 100, null, false, 'odhad', 230, null),
  ('ohrev', 'spotrebic', 'tepla', 'Ohřev vody na mytí', null, '(t_tepla - t_reky) * 4.186 / ucinnost_tepla * 100', null, 'MJ', 'teplo', 'tepla', null, 1, 100, null, false, 'odhad', 240, null),
  ('bojler', 'spotrebic', 'tepla', 'Ztráta bojleru', 2.3, null, null, 'kWh', 'teplo', 'den', null, 1, 100, null, false, 'stitek', 250, 'Bojler Buderus 388 l: 2,3 kWh za den.'),
  ('zima_voda', 'spotrebic', 'zima', 'Zimní okruh – doplňování zásobníku', 10, null, null, 'l/h', 'voda', 'mraz', 2, 1, 100, 'odpad', false, 'odhad', 260, 'Běží od 2 °C, zásobník se sám dopouští říční vodou.'),
  ('zima_cerpadlo', 'spotrebic', 'zima', 'Čerpadlo zimního okruhu', 0.55, null, null, 'kW', 'elektrina', 'mraz', 2, 1, 100, null, false, 'stitek', 270, null),
  ('topitka', 'spotrebic', 'zima', 'Topítka v totemech', 10, null, null, 'W/°C', 'elektrina', 'stupne', 4, 5, 100, null, false, 'doplnit', 280, 'Drží asi 4 °C v malém prostoru. Až zjistíš příkon ze štítku, uprav.'),
  ('podlaha', 'spotrebic', 'zima', 'Podlahové topení v boxech', 17, null, null, 'kW', 'teplo', 'mraz', 3, 1, 100, null, false, 'odhad', 290, null),
  ('motor_prikon', 'promenna', 'elektro', 'Příkon motoru čerpadla', 2.98, null, null, 'kW', null, null, null, 1, 100, null, false, 'stitek', 300, 'Motor 2,2 kW na hřídeli, 5,9 A.'),
  ('cerpadla', 'spotrebic', 'elektro', 'Vysokotlaká čerpadla při mytí', null, 'motor_prikon * voda_tece / 100', null, 'kW', 'elektrina', 'mth', null, 1, 100, null, false, 'stitek', 310, null),
  ('cerpadla_volno', 'spotrebic', 'elektro', 'Vysokotlaká čerpadla naprázdno', null, 'motor_prikon * (100 - voda_tece) / 100', null, 'kW', 'elektrina', 'mth', null, 1, 40, null, false, 'odhad', 320, null),
  ('vysavac_minut', 'promenna', 'elektro', 'Kolik minut vysává za 10 Kč', 3, null, null, 'min', null, null, null, 1, 100, null, false, 'cenik', 330, null),
  ('vysavace', 'spotrebic', 'elektro', 'Vysavače pro zákazníky', 4.3, null, null, 'kW', 'elektrina', 'vysavac', null, 1, 100, null, false, 'stitek', 340, null),
  ('vysavac_minci', 'spotrebic', 'elektro', 'Vysavač mincí do trezoru', null, '4.3 * 10 / 60', null, 'kWh', 'elektrina', 'den', null, 1, 100, null, false, 'odhad', 350, 'Počítám 10 minut denně.'),
  ('svetla', 'spotrebic', 'elektro', 'LED zářivky nad myčkou', 400, null, null, 'W', 'elektrina', 'tma', null, 1, 100, null, false, 'doplnit', 360, 'Svítí celou noc. Spočítej zářivky × W a uprav.'),
  ('kamery', 'spotrebic', 'elektro', 'Kamery a záznam', 110, null, null, 'W', 'elektrina', 'hodina', null, 1, 100, null, false, 'odhad', 370, null),
  ('terminaly', 'spotrebic', 'elektro', 'Platební terminály a mincovníky', 90, null, null, 'W', 'elektrina', 'hodina', null, 1, 100, null, false, 'odhad', 380, null),
  ('rizeni', 'spotrebic', 'elektro', 'Řízení myčky, panel, internet', 120, null, null, 'W', 'elektrina', 'hodina', null, 1, 100, null, false, 'odhad', 390, null),
  ('menicka', 'spotrebic', 'elektro', 'Měnička peněz', 40, null, null, 'W', 'elektrina', 'hodina', null, 1, 100, null, false, 'odhad', 400, null),
  ('obeh', 'spotrebic', 'elektro', 'Oběhová čerpadla topení a vody', 100, null, null, 'W', 'elektrina', 'hodina', null, 1, 100, null, false, 'odhad', 410, null),
  ('klimatizace', 'spotrebic', 'bouda', 'Klimatizace v boudě (topí)', 40, null, null, 'W/°C', 'elektrina', 'stupne', 18, 1, 100, null, false, 'odhad', 420, 'Příkon do 1,5 kW, bouda asi 15 m². Zpřesní ji odečty elektroměru v boudě.'),
  ('nabiti_tydne', 'promenna', 'bouda', 'Kolikrát týdně se auto nabíjí', 1.9, null, null, '×', null, null, null, 1, 100, null, false, 'odhad', 430, null),
  ('nabiti_km', 'promenna', 'bouda', 'Kolik km dojezdu se dobije', 260, null, null, 'km', null, null, null, 1, 100, null, false, 'odhad', 440, null),
  ('nabiti_spotreba', 'promenna', 'bouda', 'Spotřeba auta', 15, null, null, 'kWh/100 km', null, null, null, 1, 100, null, false, 'mereni', 450, null),
  ('nabiti_ucinnost', 'promenna', 'bouda', 'Účinnost nabíjení', 90, null, null, '%', null, null, null, 1, 100, null, false, 'odhad', 460, 'Ztráty nabíječky a kabelu.'),
  ('nabiti', 'spotrebic', 'bouda', 'Nabíjení auta', null, 'nabiti_km * nabiti_spotreba / nabiti_ucinnost', null, 'kWh', 'elektrina', 'nabiti', null, 1, 100, null, false, 'odhad', 470, null),
  ('uklid', 'spotrebic', 'ostatni', 'WC, úklid a mytí boxů', 150, null, null, 'l', 'voda', 'den', null, 1, 100, null, false, 'odhad', 480, null),
  ('lim_spotreba', 'promenna', 'hlidani', 'Spotřeba nad model: upozornit od', 20, null, null, '%', null, null, null, 1, 100, null, false, 'odhad', 490, 'Dvojnásobek už je červeně.'),
  ('lim_elektrina', 'promenna', 'hlidani', 'Elektřina dražší než vlastní přípojka: upozornit od', 15, null, null, '%', null, null, null, 1, 100, null, false, 'odhad', 500, null),
  ('lim_prirazka', 'promenna', 'hlidani', 'Přirážka pronajímatele k burze: upozornit nad', 1.5, null, null, 'Kč/kWh', null, null, null, 1, 100, null, false, 'odhad', 510, null),
  ('lim_teplo', 'promenna', 'hlidani', 'Teplo nad ceník parovodu: upozornit od', 3, null, null, '%', null, null, null, 1, 100, null, false, 'odhad', 520, null),
  ('lim_voda', 'promenna', 'hlidani', 'Zdražení vody: upozornit od', 10, null, null, '%', null, null, null, 1, 100, null, false, 'odhad', 530, null),
  ('lim_faktura', 'promenna', 'hlidani', 'Faktura vyšší, než u dodavatele bývá: upozornit od', 50, null, null, '%', null, null, null, 1, 100, null, false, 'odhad', 540, null)
on conflict (klic) do nothing;
