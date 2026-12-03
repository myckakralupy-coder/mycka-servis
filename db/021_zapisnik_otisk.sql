-- Zápisník: otisk u sdílených připomínek (Michal 3. 12. 2026: „ať je u sdílené poznámky a upozornění otisk, kdo ho
-- zadal“). Oznámení do telefonu u sdílené položky končí „✍️ Michal 3. 12. 13:20“ – kdo a kdy ji zadal (dřív „Od: Michal“).
-- Jen nová verze funkce plánovače z db/020; skript jde pustit znovu.

-- Připomínky, na které přišel čas → server webu → oznámení do telefonů všem, kdo položku vidí.
-- Zpráva: první řádek je nadpis, zbytek text pod ním; u sdílených otisk „✍️ jméno den čas“ (kdo a kdy to zadal).
create or replace function public.zapisnik_pripominky() returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  r record;
  n integer := 0;
  osoby uuid[];
  nadpis text;
  zbytek text;
  autor text;
begin
  perform set_config('mycka.zapisnik_planovac', '1', true);
  for r in
    with k as (
      select z.id from public.zapisnik z
       where z.pripomenuto is null and z.hotovo is null and z.pripomenout is not null and z.pripomenout <= now()
       order by z.pripomenout limit 100 for update skip locked)
    update public.zapisnik z set pripomenuto = now() from k where z.id = k.id returning z.*
  loop
    if r.pripomenout < now() - interval '6 hours' then continue; end if;
    select coalesce(array_agg(o.id), '{}') into osoby from public.osoba o
     where public.osoba_pracuje(o)
       and (o.id = r.osoba_id or r.viditelnost = 'vsichni' or (r.viditelnost = 'vybrani' and o.id = any (r.komu)));
    if cardinality(osoby) = 0 then continue; end if;
    nadpis := left(split_part(r.text, E'\n', 1), 120);
    zbytek := nullif(btrim(regexp_replace(substr(r.text, char_length(split_part(r.text, E'\n', 1)) + 2), '\s*\n\s*', ' · ', 'g')), '');
    if r.viditelnost <> 'ja' then
      select o.jmeno into autor from public.osoba o where o.id = r.osoba_id;
      zbytek := concat_ws(' · ', zbytek, '✍️ ' || coalesce(autor, '?') || ' '
        || to_char(r.vytvoreno at time zone 'Europe/Prague', 'FMDD. FMMM. FMHH24:MI'));
    end if;
    perform public.web_poslat('INSERT', 'zapisnik_pripominka', jsonb_build_object(
      'id', r.id,
      'klic', r.id::text || '@' || floor(extract(epoch from r.pripomenout))::bigint,
      'osoby', to_jsonb(osoby[1:100]),
      'nazev', nadpis,
      'text', left(coalesce(zbytek, ''), 300)), null);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.zapisnik_pripominky() from public, anon, authenticated;
