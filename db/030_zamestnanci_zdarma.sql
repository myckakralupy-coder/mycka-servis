-- 030: Zaměstnanci a mytí zdarma ve Flotilách, platby z A5 jednotlivě (Michal 5. 12.)
--
-- „Zaměstnance do skupiny zaměstnanci (Radek, Jana, Michal, Michala, Čeněk). Jsou to pracovní QR na testování, ale rád
-- bych měl přehled, jestli ty QR kódy nepoužívají mimo své směny a kolik na nich protočili. QR přiřazuj podle toho, kdo
-- si ten den píchnul.“ „Erikova skupina (je v ní i Erik Šrámek) je skupina lidí, kteří od nás mají mytí zdarma: v appce
-- svou otevírací skupinu s info po měsících, kolik promyli. Tak to udělat u všech a klidně po dnech. Stejně jako přehled
-- pro flotily s galerií fotek a otiskem.“
--
-- 1) Druh karty 'zamestnanci' (pracovní QR kódy) vedle 'zdarma' (mytí zdarma, Erikova skupina): obojí nikdy dluh,
--    nefakturuje se. Jana, Míša a Michal (v 029 „zdarma“) jdou mezi zaměstnance. Skupina Benefity v A5 už není
--    automaticky „zdarma“ (Vašek Žemlička zůstane nezařazený, jako v A5).
-- 2) Platby kartami s osobním číslem jednotlivě (a5_pouziti: čas, zařízení, částka) – posílá je server webu 1.39 spolu
--    s útratou ve 20:00. Appka z nich ukazuje mytí po dnech u všech skupin a u zaměstnanců, kdo byl v tu chvíli
--    píchnutý v docházce.
-- 3) Výzva pro server (flotily_vyzva) nese i seznam karet zaměstnanců a mytí zdarma (sledovat): server je vede jako dvě
--    interní firmy, takže k jejich mytím fotí kamery a galerie fotek s otiskem QR kódu je stejná jako u flotil.

-- ---------------------------------------------------------------------
-- 1) Druh 'zamestnanci'
-- ---------------------------------------------------------------------
alter table public.flotila_firma drop constraint if exists flotila_firma_druh_check;
alter table public.flotila_firma add constraint flotila_firma_druh_check
  check (druh is null or druh in ('flotila', 'qr', 'zamestnanci', 'zdarma'));

-- Bez ručního nastavení podle skupiny v A5: zaměstnanci → zaměstnanci, Erikova skupina (název s „Erik“ nebo „zdarma“)
-- → mytí zdarma, QR → QR kód. Benefity NEjsou Erikova skupina (Michal 5. 12.: „v A5 by Erikova skupina měla být
-- oddělená; kdo v ní není, tam nedávej – nech ho nezařazeného, tak jak je v A5“).
create or replace view public.flotila_druhy with (security_invoker = true) as
  select public.flotila_firma_klic(k.firma) as klic,
         coalesce(max(f.druh), case when bool_or(k.skupina ~* 'zam[eě]stnan') then 'zamestnanci'
                                    when bool_or(k.skupina ~* '(erik|zdarma)') then 'zdarma'
                                    when bool_or(k.skupina ~* '(^|[^a-z])qr([^a-z]|$)') then 'qr' else 'flotila' end) as druh,
         max(f.druh) is not null as rucne
    from public.flotila_karta k
    left join public.flotila_firma f on f.klic = public.flotila_firma_klic(k.firma)
   where public.flotila_firma_klic(k.firma) is not null
   group by public.flotila_firma_klic(k.firma);
revoke all on public.flotila_druhy from anon, authenticated;

-- Fakturuje se: ručně, jinak podle skupiny v A5 – nikdy zaměstnancům ani mytí zdarma.
create or replace view public.flotila_fakturovane with (security_invoker = true) as
  select x.klic
    from (select public.flotila_firma_klic(k.firma) as klic, bool_or(k.skupina ilike '%faktur%') as podle_skupiny
            from public.flotila_karta k
           where public.flotila_firma_klic(k.firma) is not null
           group by public.flotila_firma_klic(k.firma)) x
    left join public.flotila_firma f on f.klic = x.klic
    left join public.flotila_druhy d on d.klic = x.klic
   where coalesce(f.fakturovat, x.podle_skupiny) and coalesce(d.druh, 'flotila') not in ('zdarma', 'zamestnanci');
revoke all on public.flotila_fakturovane from anon, authenticated;

create or replace function public.flotily_druh(p_firma text, p_druh text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.je_spravce() then raise exception 'Měnit může jen správce.'; end if;
  if p_druh is not null and p_druh not in ('flotila', 'qr', 'zamestnanci', 'zdarma') then raise exception 'Neznámý druh karty.'; end if;
  if p_firma is null or not exists (select 1 from public.flotila_karta k where public.flotila_firma_klic(k.firma) = p_firma) then
    raise exception 'Firma nenalezena.';
  end if;
  insert into public.flotila_firma (klic, druh) values (p_firma, p_druh)
  on conflict (klic) do update set druh = excluded.druh, zmeneno = now();
end $$;

-- Jednou: pracovní QR kódy (v 029 „zdarma“) mezi zaměstnance. Co správce mezitím změnil jinak, zůstane.
do $$
begin
  if not exists (select 1 from public.nastaveni n where n.klic = 'flotily_druhy_030') then
    update public.flotila_firma set druh = 'zamestnanci', zmeneno = now()
     where klic in ('jana kralupy', 'misa kralupy', 'michal kralupy') and druh = 'zdarma';
    insert into public.nastaveni (klic, hodnota) values ('flotily_druhy_030', 'true'::jsonb);
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 2) Platby kartami s osobním číslem jednotlivě
-- ---------------------------------------------------------------------
create table if not exists public.a5_pouziti (
  id bigint primary key,                 -- číslo transakce v A5
  cas timestamptz not null,
  osobni text not null,                  -- osobní číslo karty / QR kódu (jako flotila_karta.osobni)
  zarizeni text check (zarizeni is null or zarizeni ~ '^(box[1-5]|vys[1-4]?|jine)$'),   -- u starších plateb server neví
  castka numeric(12, 2) not null default 0 check (castka >= 0)
);
create index if not exists a5_pouziti_cas on public.a5_pouziti (cas);
create index if not exists a5_pouziti_osobni on public.a5_pouziti (osobni, cas);
alter table public.a5_pouziti enable row level security;
drop policy if exists a5_pouziti_cte on public.a5_pouziti;
create policy a5_pouziti_cte on public.a5_pouziti for select to authenticated using (public.je_spravce() or public.nahled_smi('trzby'));
revoke insert, update, delete, truncate on public.a5_pouziti from anon, authenticated;
alter table public.flotila_stav add column if not exists pouziti_od date;   -- od kdy jsou platby jednotlivě

-- ---------------------------------------------------------------------
-- 3) Výzva pro server: navíc karty zaměstnanců a mytí zdarma (pro galerii fotek z kamer)
-- ---------------------------------------------------------------------
create or replace function public.flotily_vyzva(p_vyzva text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  s public.flotila_stav;
begin
  select * into s from public.flotila_stav where id = 1;
  if coalesce(length(p_vyzva), 0) < 32 or s.vyzva_otisk is null or s.vyzva_do < now()
     or encode(sha256(convert_to(p_vyzva, 'UTF8')), 'hex') <> s.vyzva_otisk then
    return jsonb_build_object('ok', false);
  end if;
  return jsonb_build_object(
    'ok', true,
    'od', to_char(least(s.od, (date_trunc('month', now() at time zone 'Europe/Prague') - interval '1 month')::date), 'YYYY-MM-DD'),
    'sledovat', coalesce((
      select jsonb_agg(jsonb_build_object('skupina', d.druh, 'osobni', k.osobni, 'karta', k.karta,
               'jmeno', left(k.firma || case when length(k.spz) > 1 and k.spz <> k.firma then ' · ' || k.spz else '' end, 60))
               order by d.druh, k.firma, k.osobni)
        from public.flotila_karta k
        join public.flotila_druhy d on d.klic = public.flotila_firma_klic(k.firma)
       where d.druh in ('zamestnanci', 'zdarma')), '[]'::jsonb));
end $$;

create or replace function public.flotily_z_a5(p_vyzva text, p_data jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_od date;
  v_karet int := 0;
  v_mesicu int := 0;
  v_dnu int := 0;
  v_dny_od date;
  v_pou int := 0;
  v_pou_od date;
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

  -- platby jednotlivě (server od verze 1.39): od „pouziti_od“ se nahradí, starší zůstanou. Zařízení, které server
  -- u starších plateb už nezná (drží je jen pár týdnů), zůstane z dřívějška.
  v_pou_od := case when (p_data ->> 'pouziti_od') ~ '^\d{4}-\d{2}-\d{2}$' then (p_data ->> 'pouziti_od')::date end;
  if v_pou_od is not null and jsonb_typeof(p_data -> 'pouziti') = 'array' then
    with nove as (
      select distinct on ((x ->> 'id')::bigint) (x ->> 'id')::bigint as id, (x ->> 'cas')::timestamptz as cas,
             upper(left(trim(x ->> 'osobni'), 40)) as osobni,
             case when (x ->> 'zarizeni') ~ '^(box[1-5]|vys[1-4]?|jine)$' then x ->> 'zarizeni' end as zarizeni,
             round(greatest((x ->> 'castka')::numeric, 0), 2) as castka
        from jsonb_array_elements(p_data -> 'pouziti') x
       where (x ->> 'id') ~ '^\d{1,18}$' and (x ->> 'cas') ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:?\d{2})$'
         and nullif(trim(x ->> 'osobni'), '') is not null and (x ->> 'castka') ~ '^-?\d+(\.\d+)?$'
    ), smaz as (
      delete from public.a5_pouziti p
       where p.cas >= (v_pou_od::timestamp at time zone 'Europe/Prague')
         and not exists (select 1 from nove n where n.id = p.id)
    )
    insert into public.a5_pouziti (id, cas, osobni, zarizeni, castka)
    select id, cas, osobni, zarizeni, castka from nove
    on conflict (id) do update set cas = excluded.cas, osobni = excluded.osobni,
      zarizeni = coalesce(excluded.zarizeni, public.a5_pouziti.zarizeni), castka = excluded.castka;
    get diagnostics v_pou = row_count;
  end if;

  update public.flotila_stav set
    a5_stazeno = now(),
    a5_od = nullif(p_data ->> 'historie_od', '')::date,
    a5_dny_od = coalesce(least(a5_dny_od, v_dny_od), v_dny_od, a5_dny_od),
    pouziti_od = coalesce(least(pouziti_od, v_pou_od), v_pou_od, pouziti_od),
    a5_karet = (select count(distinct osobni) from public.flotila_utrata where mesic >= v_od),
    a5_chyba = nullif(left(p_data ->> 'chyba', 300), ''),
    osoby = nullif(left(p_data ->> 'osoby', 20), '')
  where id = 1;
  v_par := public.flotily_paruj();
  return jsonb_build_object('ok', true, 'karet', v_karet, 'radku', v_mesicu, 'dnu', v_dnu, 'pouziti', v_pou, 'sparovano', v_par);
end $$;

-- Přehled pro appku: navíc od kdy jsou platby jednotlivě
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
      'a5_stazeno', s.a5_stazeno, 'a5_od', s.a5_od, 'a5_dny_od', s.a5_dny_od, 'pouziti_od', s.pouziti_od, 'a5_karet', s.a5_karet,
      'a5_chyba', s.a5_chyba, 'osoby', s.osoby, 'pozadano', s.pozadano,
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

revoke all on function public.flotily_druh(text, text), public.flotily_vyzva(text), public.flotily_z_a5(text, jsonb),
  public.flotily_data() from public, anon, authenticated;
grant execute on function public.flotily_vyzva(text), public.flotily_z_a5(text, jsonb) to anon, authenticated;
grant execute on function public.flotily_druh(text, text), public.flotily_data() to authenticated;
