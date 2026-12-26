-- A5 má prohozené názvy Boxu 4 a Boxu 5 a server webu pozná box podle názvu (zjištěno 18. 12. 2026). Data z A5 se proto při
-- ukládání porovnají s už srovnanou historií: když na ni sednou až po prohození, prohodí se taky. Až se názvy v A5 opraví,
-- sednou rovnou a prohazování se samo vypne.
-- V ostré databázi je to od 18. 12. 2026 (tehdy se jednou srovnala i uložená historie). Tady je jen funkce, aby ji pozdější
-- spuštění 030 nevrátilo do staré podoby. Doplněno při kontrole appky 23. 12. 2026.
-- Skript jde pustit znovu, data nemění.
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
  v_prohodit boolean;
begin
  if not (public.flotily_vyzva(p_vyzva) ->> 'ok')::boolean then raise exception 'Neplatná nebo prošlá výzva.'; end if;
  if jsonb_typeof(p_data) <> 'object' or length(p_data::text) > 1500000 then raise exception 'Data nemají správný tvar.'; end if;
  update public.flotila_stav set vyzva_otisk = null, vyzva_do = null where id = 1;
  v_od := nullif(p_data ->> 'od', '')::date;
  if v_od is null or extract(day from v_od) <> 1 then raise exception 'Chybí měsíc „od“.'; end if;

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

  delete from public.flotila_utrata where mesic >= v_od;
  insert into public.flotila_utrata (osobni, mesic, castka, pocet)
  select upper(left(trim(u ->> 'osobni'), 40)), (u ->> 'mesic' || '-01')::date, round(sum((u ->> 'castka')::numeric), 2), sum(coalesce((u ->> 'pocet')::int, 0))
    from jsonb_array_elements(coalesce(p_data -> 'utrata', '[]')) u
   where (u ->> 'mesic') ~ '^\d{4}-\d{2}$' and (u ->> 'mesic' || '-01')::date >= v_od and nullif(trim(u ->> 'osobni'), '') is not null
   group by 1, 2
  on conflict (osobni, mesic) do update set castka = excluded.castka, pocet = excluded.pocet;
  get diagnostics v_mesicu = row_count;
  insert into public.flotila_karta (osobni, karta, zdroj)
  select distinct on (upper(trim(u ->> 'osobni'))) upper(left(trim(u ->> 'osobni'), 40)),
         nullif(regexp_replace(left(trim(u ->> 'karta'), 40), '^0+(?=[0-9])', ''), ''), 'a5'
    from jsonb_array_elements(coalesce(p_data -> 'utrata', '[]')) u
   where nullif(trim(u ->> 'osobni'), '') is not null
  on conflict (osobni) do nothing;

  -- A5 má prohozené názvy Boxu 4 a Boxu 5 a server pozná box podle názvu (zjištěno 18. 12. 2026).
  -- Uložená historie je srovnaná. Když nová data sedí na historii až po prohození, prohodí se taky.
  -- Až se názvy opraví v A5, sednou rovnou a prohazování se samo vypne.
  select coalesce(sum(t.hlas), 1) > 0 into v_prohodit from (
    select case when s.zarizeni <> n.zarizeni then 1 else -1 end as hlas
      from (select (d ->> 'den')::date as den, d ->> 'zarizeni' as zarizeni,
                   round(sum(greatest(coalesce((d ->> 'karta')::numeric, 0), 0)), 2) as karta,
                   round(sum(greatest(coalesce((d ->> 'osobni')::numeric, 0), 0)), 2) as osobni
              from jsonb_array_elements(case when jsonb_typeof(p_data -> 'dny') = 'array' then p_data -> 'dny' else '[]'::jsonb end) d
             where (d ->> 'den') ~ '^\d{4}-\d{2}-\d{2}$' and (d ->> 'zarizeni') in ('box4', 'box5')
             group by 1, 2) n
      join public.a5_den s on s.den = n.den and s.zarizeni in ('box4', 'box5') and s.karta = n.karta and s.osobni = n.osobni
     where n.karta + n.osobni > 0
    union all
    select case when p.zarizeni <> (x ->> 'zarizeni') then 1 else -1 end
      from jsonb_array_elements(case when jsonb_typeof(p_data -> 'pouziti') = 'array' then p_data -> 'pouziti' else '[]'::jsonb end) x
      join public.a5_pouziti p on p.id = case when (x ->> 'id') ~ '^\d{1,18}$' then (x ->> 'id')::bigint end
     where (x ->> 'zarizeni') in ('box4', 'box5') and p.zarizeni in ('box4', 'box5')
  ) t;

  v_dny_od := case when (p_data ->> 'dny_od') ~ '^\d{4}-\d{2}-\d{2}$' then (p_data ->> 'dny_od')::date end;
  if v_dny_od is not null and jsonb_typeof(p_data -> 'dny') = 'array' then
    delete from public.a5_den where den >= v_dny_od;
    insert into public.a5_den (den, zarizeni, karta, osobni, pocet_karta, pocet_osobni)
    select (d ->> 'den')::date, case when v_prohodit and d ->> 'zarizeni' = 'box4' then 'box5' when v_prohodit and d ->> 'zarizeni' = 'box5' then 'box4' else d ->> 'zarizeni' end,
           round(sum(greatest(coalesce((d ->> 'karta')::numeric, 0), 0)), 2), round(sum(greatest(coalesce((d ->> 'osobni')::numeric, 0), 0)), 2),
           sum(greatest(coalesce((d ->> 'pocet_karta')::int, 0), 0)), sum(greatest(coalesce((d ->> 'pocet_osobni')::int, 0), 0))
      from jsonb_array_elements(p_data -> 'dny') d
     where (d ->> 'den') ~ '^\d{4}-\d{2}-\d{2}$' and (d ->> 'den')::date >= v_dny_od and (d ->> 'den')::date <= public.dnes()
       and (d ->> 'zarizeni') ~ '^(box[1-5]|vys[1-4]?|jine)$'
     group by 1, 2;
    get diagnostics v_dnu = row_count;
  end if;

  v_pou_od := case when (p_data ->> 'pouziti_od') ~ '^\d{4}-\d{2}-\d{2}$' then (p_data ->> 'pouziti_od')::date end;
  if v_pou_od is not null and jsonb_typeof(p_data -> 'pouziti') = 'array' then
    with nove as (
      select distinct on ((x ->> 'id')::bigint) (x ->> 'id')::bigint as id, (x ->> 'cas')::timestamptz as cas,
             upper(left(trim(x ->> 'osobni'), 40)) as osobni,
             case when (x ->> 'zarizeni') ~ '^(box[1-5]|vys[1-4]?|jine)$' then case when v_prohodit and x ->> 'zarizeni' = 'box4' then 'box5' when v_prohodit and x ->> 'zarizeni' = 'box5' then 'box4' else x ->> 'zarizeni' end end as zarizeni,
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
revoke all on function public.flotily_z_a5(text, jsonb) from public;
grant execute on function public.flotily_z_a5(text, jsonb) to anon, authenticated;
