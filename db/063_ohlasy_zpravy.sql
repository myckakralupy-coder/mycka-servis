-- Ohlasy: soukromé zprávy z Instagramu a Messengeru (Michal 28. 12. 2026: „Proc nejdou zpravy co nam napisou?“).
-- • Jedna konverzace má nejvýš jeden čekající ohlas (druh zprava): co člověk napsal od naší poslední odpovědi. Když přidá další
--   zprávu, ohlas se doplní, znovu se ohlásí a Claude napíše nové návrhy.
-- • U zprávy je prispevek_id = konverzace, odpovedet_na = komu poslat, externi_id = jeho poslední zpráva a kdy = její čas.
--   Meta pustí odpověď z appky jen 24 hodin od ní, proto před koncem přijde jedna připomínka (jen přes den).
-- • Konverzace, které už týden nikdo nepsal, se při prvním stažení neukládají. Vyřízené zprávy se po 90 dnech mažou.
-- • „Díky“ nebo palec po naší odpovědi telefon neruší, je rovnou mezi vyřízenými (uzavreno).
-- Navazuje na 061 a 062: po jejich případném puštění znovu se musí pustit i tenhle skript. Jde pustit znovu.

alter table public.ohlas drop constraint if exists ohlas_druh;
alter table public.ohlas add constraint ohlas_druh check (druh in ('komentar', 'oznaceni', 'pozvanka', 'recenze', 'zprava'));
alter table public.ohlas add column if not exists konverzace jsonb;          -- posledních pár zpráv: [{ my, text, kdy }], nejstarší první
alter table public.ohlas add column if not exists pripomenuto timestamptz;   -- připomínka, že 24 hodin končí
alter table public.ohlas_napojeni add column if not exists zpravy jsonb;     -- { ig: { ok, konverzaci, chyba }, fb: { … } }: jestli je Meta vydává
alter table public.ohlas_napojeni add column if not exists brzda_zprav_do timestamptz;   -- zprávy mají u Mety vlastní limit dotazů

-- Kdy se konverzace naposledy změnila: funkce čte zprávy jen tam, kde něco přibylo.
create table if not exists public.ohlas_konverzace (
  sit text not null check (sit in ('ig', 'fb')),
  konverzace_id text not null,
  zmeneno timestamptz not null,
  primary key (sit, konverzace_id)
);
alter table public.ohlas_konverzace enable row level security;
revoke all on public.ohlas_konverzace from anon, authenticated;
grant select, insert, update, delete on public.ohlas_konverzace to service_role;

-- p = { konverzace: [{ sit, konverzace_id, zmeneno, komu, autor, odkaz, konverzace, externi_id, text, kdy, uzavreno, nase_odpoved, nase_kdy }] }
-- externi_id, text, kdy = co od něj čeká na odpověď (null = nic); nase_* = naše poslední zpráva (automatické odpovědi se nepočítají).
-- Vrací počet nových, které čekají na reakci.
create or replace function public.ohlasy_uloz_zpravy(p jsonb, p_ted timestamptz default now()) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  k record;
  v public.ohlas;
  v_nove int := 0;
  v_radku int;
begin
  for k in select * from jsonb_to_recordset(coalesce(p -> 'konverzace', '[]'::jsonb)) as x(
      sit text, konverzace_id text, zmeneno timestamptz, komu text, autor text, odkaz text, konverzace jsonb,
      externi_id text, text text, kdy timestamptz, uzavreno boolean, nase_odpoved text, nase_kdy timestamptz)
    where coalesce(x.konverzace_id, '') <> '' loop
    insert into public.ohlas_konverzace as c (sit, konverzace_id, zmeneno) values (k.sit, k.konverzace_id, coalesce(k.zmeneno, p_ted))
    on conflict (sit, konverzace_id) do update set zmeneno = excluded.zmeneno;

    select * into v from public.ohlas o where o.druh = 'zprava' and o.sit = k.sit and o.prispevek_id = k.konverzace_id and o.stav in ('novy', 'odesila')
     order by o.kdy desc limit 1 for update;

    -- Naše odpověď už v konverzaci je: odešla z appky a čekala na ověření, nebo ji někdo napsal přímo na síti. Nepočítá se starší
    -- než jeho zpráva, ani než chvíle, kdy majitel ohlas vrátil mezi čekající.
    if v.stav = 'odesila' and k.nase_kdy > v.odesila_od - interval '2 minutes' then
      update public.ohlas o set stav = 'odpovezeno', vyrizeno = k.nase_kdy, odesila_od = null where o.id = v.id;
      v := null;
    elsif v.stav = 'novy' and k.nase_kdy > greatest(v.kdy, coalesce(v.vraceno, '-infinity')) then
      update public.ohlas o set stav = 'jinde', odpoved = left(k.nase_odpoved, 2000), vyrizeno = k.nase_kdy, navrh_od = null, oznameno = coalesce(o.oznameno, p_ted)
       where o.id = v.id;
      v := null;
    end if;

    if k.externi_id is null then continue; end if;
    if v.id is not null then
      -- (když novější zprávu smaže, poslední může být ta, kterou už má jiný ohlas: pak se nic nemění)
      if v.externi_id <> k.externi_id and not exists (select 1 from public.ohlas x where x.druh = 'zprava' and x.sit = k.sit and x.externi_id = k.externi_id) then
        update public.ohlas o set externi_id = k.externi_id, text = left(k.text, 4000), kdy = coalesce(k.kdy, o.kdy), konverzace = k.konverzace, autor = coalesce(left(k.autor, 200), o.autor),
               odpovedet_na = coalesce(k.komu, o.odpovedet_na), pripomenuto = null, navrh_pokusu = 0, navrh_od = null, navrhy = null, rada = null,
               oznameno = case when o.stav = 'novy' then null else o.oznameno end
         where o.id = v.id;
        v_nove := v_nove + 1;
      end if;
    elsif k.kdy > p_ted - interval '7 days' then
      insert into public.ohlas (sit, druh, externi_id, prispevek_id, odpovedet_na, autor, text, odkaz, konverzace, kdy, stav, vyrizeno, oznameno, prijato)
      values (k.sit, 'zprava', k.externi_id, k.konverzace_id, k.komu, left(k.autor, 200), left(k.text, 4000), left(k.odkaz, 500), k.konverzace, k.kdy,
              case when k.uzavreno then 'preskoceno' else 'novy' end, case when k.uzavreno then p_ted end, case when k.uzavreno then p_ted end, p_ted)
      on conflict (sit, druh, externi_id) do nothing;
      get diagnostics v_radku = row_count;
      if v_radku > 0 and not coalesce(k.uzavreno, false) then v_nove := v_nove + 1; end if;
    end if;
  end loop;

  delete from public.ohlas o where o.druh = 'zprava' and o.stav not in ('novy', 'odesila') and o.kdy < p_ted - interval '90 days';
  return jsonb_build_object('novych', v_nove);
end $$;

-- Návrhy se píšou i ke zprávám. Jinak stejné jako v db/062.
create or replace function public.ohlasy_k_napsani(p_id uuid default null, p_prani text default null, p_ted timestamptz default now())
returns setof public.ohlas
language sql volatile security definer set search_path = '' as $$
  update public.ohlas o set navrh_od = p_ted, navrh_pokusu = case when p_id is null then o.navrh_pokusu + 1 else 1 end,
         navrh_prani = left(nullif(btrim(p_prani), ''), 300)
   where o.id in (
     select x.id from public.ohlas x
      where x.stav = 'novy' and x.druh in ('komentar', 'oznaceni', 'recenze', 'zprava')
        and case when p_id is not null then x.id = p_id
                 else x.navrhy is null and x.rada is null and x.navrh_pokusu < 3 and (x.navrh_od is null or x.navrh_od < p_ted - interval '4 minutes') end
      order by x.kdy desc limit 5 for update skip locked)
  returning o.*
$$;

-- Oznámení jako v db/061, navíc zprávy: vlastní název a jedna připomínka, než skončí 24 hodin na odpověď.
create or replace function public.ohlasy_oznam(p_ted timestamptz default now()) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  NAZVY constant jsonb := '{"komentar": "Komentář", "oznaceni": "Označení", "pozvanka": "Pozvánka ke spolupráci", "recenze": "Recenze", "zprava": "Zpráva"}';
  v_hm text := to_char(p_ted at time zone 'Europe/Prague', 'HH24:MI');
  v_rano timestamptz := (date_trunc('day', p_ted at time zone 'Europe/Prague') + interval '1 day 10 hours') at time zone 'Europe/Prague';
  v_nove boolean;
  v_n integer;
  v_prvni public.ohlas;
  v_radky text;
  v_dni integer;
  v_hodin integer;
  v_nazev text;
begin
  perform pg_advisory_xact_lock(hashtext('ohlasy_oznam'));   -- dvě kontroly zaráz nepošlou totéž dvakrát
  if public.ohlasy_nocni_klid(p_ted) and not coalesce((select s.v_noci from public.ohlas_napojeni s where s.id = 1), true) then return 0; end if;
  if public.ohlasy_majitel() is null then return 0; end if;

  v_nove := exists (select 1 from public.ohlas o where o.stav = 'novy' and o.oznameno is null);
  if not v_nove then
    if v_hm < '09:00' or v_hm >= '20:00' then return 0; end if;
    -- zpráva, na kterou půjde z appky odpovědět už jen čtyři hodiny (večer i ta, které to skončí do rána)
    select * into v_prvni from public.ohlas o where o.stav = 'novy' and o.druh = 'zprava' and o.pripomenuto is null and o.oznameno < p_ted - interval '1 hour'
       and o.kdy + interval '24 hours' > p_ted + interval '10 minutes'
       and (o.kdy + interval '24 hours' < p_ted + interval '4 hours' or (v_hm >= '18:00' and o.kdy + interval '24 hours' < v_rano))
     order by o.kdy limit 1;
    if v_prvni.id is not null then
      update public.ohlas o set pripomenuto = p_ted where o.id = v_prvni.id;
      v_hodin := floor(extract(epoch from v_prvni.kdy + interval '24 hours' - p_ted) / 3600);
      v_nazev := 'Na zprávu jde odpovědět ' || case when v_hodin < 1 then 'už jen chvíli' when v_hodin = 1 then 'ještě hodinu'
        when v_hodin < 5 then 'ještě ' || v_hodin || ' hodiny' else 'ještě ' || v_hodin || ' hodin' end;
      perform public.ohlasy_posli(v_prvni.id, v_nazev, coalesce(v_prvni.autor, 'Někdo') || ': ' || left(coalesce(v_prvni.text, ''), 200), p_ted);
      return 1;
    end if;
    if exists (select 1 from public.ohlas_napojeni s where s.pripomenuto > p_ted - interval '23 hours')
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
    when v_n = 1 then (NAZVY ->> v_prvni.druh) || case when v_prvni.sit = 'ig' then ' na Instagramu' when v_prvni.druh = 'zprava' then ' v Messengeru' else ' na Facebooku' end
    else v_n || case when v_n < 5 then ' nové ohlasy' else ' nových ohlasů' end || ' z Instagramu a Facebooku' end;
  if v_nove then
    update public.ohlas o set oznameno = p_ted where o.stav = 'novy' and o.oznameno is null;
  else
    update public.ohlas_napojeni s set pripomenuto = p_ted where s.id = 1;
  end if;
  perform public.ohlasy_posli(v_prvni.id, v_nazev, v_radky, p_ted);
  return v_n;
end $$;

revoke all on function public.ohlasy_uloz_zpravy(jsonb, timestamptz), public.ohlasy_k_napsani(uuid, text, timestamptz), public.ohlasy_oznam(timestamptz) from public, anon, authenticated;
grant execute on function public.ohlasy_uloz_zpravy(jsonb, timestamptz), public.ohlasy_k_napsani(uuid, text, timestamptz), public.ohlasy_oznam(timestamptz) to service_role;
