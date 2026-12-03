-- Oznámení v telefonu i na závady od zákazníků a opravy docházky (Michal 3. 12. 2026: „udělej, aby chodily
-- notifikace, i když nejsem v aplikaci. Když třeba někdo nahlásí poruchu myčky přes web nebo Klub, ať přijde všem“;
-- k návrhu: „opravy docházky jen mně… ty poruchy ať chodí všem, i když nemají směnu“).
-- • Závady od zákazníků ('zavada'): posílá je server webu (1.30) jako oznámení do telefonu celému týmu (správce
--   a zaměstnanci, ne brigádníci), povinně a i mimo směnu – i do telefonů s volbou „Jen na směně“. V přepínačích
--   se nedají vypnout; nechce-li je někdo, musí vypnout oznámení v telefonu úplně.
-- • Opravy docházky ('dochazka'): zaměstnanec si opravil docházku → oznámení správci. Zapnuté jen správcům, kteří
--   v appce už jsou (dnes Michal), a jen jednou (značka v nastavení); nový správce je zapnuté nemá.
--   Oprava, kterou správce ještě neviděl, se pošle webu hotovým krátkým textem (kdo, který den, co a proč) stejnou
--   cestou jako vypnutí zařízení (web_poslat, klíč ve Vaultu). Chyba webu zápis nikdy nezablokuje.
-- Oboje chodí jen jako oznámení do telefonu; appka je ukazuje sama (Hlásí zákazníci, Změny v docházce).
-- Skript jde pustit znovu.

-- Kdo co chce a komu to přijde i do telefonu s volbou „Jen na směně“ (sloupec smena).
create or replace function public.oznameni_prijemci(druh text, osoby uuid[])
returns table (osoba_id uuid, chce boolean, smena boolean)
language sql stable security definer set search_path = '' as $$
  with ted as (select (now() at time zone 'Europe/Prague') as t)
  select
    o.id,
    -- člen týmu jako je_clen(); závady všem, jinak kdo má ten druh zapnutý (zkoušku dostávají správci,
    -- opravy docházky jen správci)
    (o.aktivni and o.role in ('spravce', 'zamestnanec') and (o.role = 'spravce' or o.platnost_do is null or o.platnost_do > now())
      and (oznameni_prijemci.druh = 'zavada' or oznameni_prijemci.druh = any (o.upozorneni)
           or (oznameni_prijemci.druh = 'test' and o.role = 'spravce'))
      and (oznameni_prijemci.druh <> 'dochazka' or o.role = 'spravce')),
    -- závady chodí i mimo směnu, ostatní podle kalendáře směn
    oznameni_prijemci.druh = 'zavada'
      or exists (select 1 from public.smena s, ted
                  where s.osoba_id = o.id and s.den = ted.t::date and s.zacatek <= ted.t::time and s.konec > ted.t::time)
  from public.osoba o
  where o.id = any (coalesce(oznameni_prijemci.osoby, '{}'))
    and cardinality(coalesce(oznameni_prijemci.osoby, '{}')) <= 100
$$;
revoke all on function public.oznameni_prijemci(text, uuid[]) from public;
grant execute on function public.oznameni_prijemci(text, uuid[]) to anon, authenticated;

-- Každý si sám zapne, co mu má chodit (závady chodí všem, ty se nezapínají). Opravy docházky si zapne jen správce.
create or replace function public.nastav_moje_upozorneni(druhy text[]) returns text[]
language plpgsql volatile security definer set search_path = '' as $$
declare
  v text[];
begin
  if not public.je_clen() then raise exception 'Upozornění si nastavuje jen člen týmu.'; end if;
  select coalesce(array_agg(distinct x order by x), '{}') into v
    from unnest(coalesce(druhy, '{}')) x
   where x in ('firma', 'klub', 'dochazka') and (x <> 'dochazka' or public.je_spravce());
  update public.osoba set upozorneni = v where id = auth.uid();
  return v;
end $$;
revoke all on function public.nastav_moje_upozorneni(text[]) from public, anon;
grant execute on function public.nastav_moje_upozorneni(text[]) to authenticated;

-- Opravy docházky správcům, kteří v appce už jsou (dnes Michal). Jen poprvé.
do $$
begin
  if not exists (select 1 from public.nastaveni n where n.klic = 'oznameni_vychozi_019') then
    update public.osoba o set upozorneni = (select array_agg(distinct x order by x) from unnest(o.upozorneni || '{dochazka}'::text[]) x)
     where o.role = 'spravce' and o.aktivni;
    insert into public.nastaveni (klic, hodnota) values ('oznameni_vychozi_019', 'true'::jsonb);
  end if;
end $$;

-- Krátký text opravy docházky pro oznámení: „čt 26. 11. · odchod 16:00 → 17:30 · „zapomněl jsem ťuknout““.
create or replace function public.dochazka_zmena_text(z public.dochazka_zmena) returns text
language plpgsql stable set search_path = '' as $$
declare
  p jsonb := coalesce(z.puvodne, '{}');
  n jsonb := coalesce(z.nove, '{}');
  p_pri timestamptz := (p ->> 'prichod')::timestamptz;
  p_odc timestamptz := (p ->> 'odchod')::timestamptz;
  n_pri timestamptz := (n ->> 'prichod')::timestamptz;
  n_odc timestamptz := (n ->> 'odchod')::timestamptz;
  den timestamp := coalesce(n_pri, p_pri, z.kdy) at time zone 'Europe/Prague';
  dny text[] := array['ne', 'po', 'út', 'st', 'čt', 'pá', 'so'];
  casti text[] := '{}';
  co text;
begin
  if z.akce = 'pridano' then
    co := format('přidaný úsek %s – %s', public.dochazka_cas(n_pri), coalesce(public.dochazka_cas(n_odc), '…'));
  elsif z.akce = 'smazano' then
    co := format('smazaný úsek %s – %s', public.dochazka_cas(p_pri), coalesce(public.dochazka_cas(p_odc), '…'));
  else
    if p_pri is distinct from n_pri then
      casti := casti || format('příchod %s → %s', public.dochazka_cas(p_pri), public.dochazka_cas(n_pri));
    end if;
    if p_odc is distinct from n_odc then
      casti := casti || case
        when p_odc is null then format('doplněný odchod %s', public.dochazka_cas(n_odc))
        when n_odc is null then format('odchod %s smazaný', public.dochazka_cas(p_odc))
        else format('odchod %s → %s', public.dochazka_cas(p_odc), public.dochazka_cas(n_odc)) end;
    end if;
    co := coalesce(nullif(array_to_string(casti, ', '), ''), 'beze změny času');
  end if;
  return left(format('%s %s · %s', dny[extract(dow from den)::int + 1], to_char(den, 'FMDD. FMMM.'), co)
    || case when z.duvod is not null then format(' · „%s“', z.duvod) else '' end, 300);
end $$;

-- čas v Praze bez úvodní nuly: 7:30
create or replace function public.dochazka_cas(t timestamptz) returns text
language sql immutable set search_path = '' as $$
  select to_char(t at time zone 'Europe/Prague', 'FMHH24:MI')
$$;

-- Nová oprava docházky od zaměstnance → server webu → oznámení správci do telefonu.
create or replace function public.dochazka_zmena_web() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  jmeno text;
begin
  if new.videno is not null then return null; end if;
  select o.jmeno into jmeno from public.osoba o where o.id = new.osoba_id;
  perform public.web_poslat('INSERT', 'dochazka_zmena',
    jsonb_build_object('id', new.id, 'nazev', left('Oprava docházky: ' || coalesce(jmeno, '?'), 120), 'text', public.dochazka_zmena_text(new)),
    null);
  return null;
exception when others then
  raise warning 'dochazka_zmena_web: %', sqlerrm;
  return null;
end $$;
drop trigger if exists dochazka_zmena_web on public.dochazka_zmena;
create trigger dochazka_zmena_web after insert on public.dochazka_zmena
  for each row when (new.videno is null) execute function public.dochazka_zmena_web();
revoke all on function public.dochazka_zmena_web() from public, anon, authenticated;
revoke all on function public.dochazka_zmena_text(public.dochazka_zmena) from public, anon, authenticated;
revoke all on function public.dochazka_cas(timestamptz) from public, anon, authenticated;
