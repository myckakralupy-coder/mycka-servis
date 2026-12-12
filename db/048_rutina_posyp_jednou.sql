-- Posyp se zapisoval dvakrát (Michal 12. 12.: „A koukni, jestli se něco v rutině nezdvojuje“): „✓ Posypáno“ na kartě
-- Posyp (db/033) a k tomu „Posypat kolem boxů ❄️“ v rutině – 8. 12. Radek v 9:05 na kartě a v 9:06 v rutině.
-- Teď stačí jedno ťuknutí:
--   * posyp z karty (i z AI chatu) odklikne v dnešní rutině „Posypat kolem boxů“ (stejný člověk a čas, poznámka
--     „Posypáno na kartě Posyp“); zrušení posypu na kartě zruší i tohle odkliknutí,
--   * odkliknutí „Posypat kolem boxů“ v rutině zapíše posyp (důvod „rutina“) – vyřídí čekající výzvu na kartě a razítko
--     uvidí všichni; když už posyp za poslední 2 hodiny je, nový nevznikne. Zrušené odkliknutí ten posyp zase smaže.
-- „Posypat nevyhřívané části betonu u Boxu 5“ zůstává zvlášť (jiné místo, na kartě není). „Není třeba sypat“ ani
-- odhrnutí sněhu rutinu neodklikají. Když spojení selže (např. nahlížející), původní zápis projde i tak.
-- Jen přidává funkce a triggery, jde pustit znovu.

create or replace function public.posyp_do_rutiny() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    if tg_op = 'INSERT' then
      if new.druh = 'posyp' and exists (select 1 from public.rutina_polozka where id = 'posyp_boxy' and aktivni) then
        insert into public.rutina_zapis (den, polozka_id, misto_id, vysledek, poznamka, zapsal, odklik)
        values ((new.kdy at time zone 'Europe/Prague')::date, 'posyp_boxy', 'mycka', 'ok', 'Posypáno na kartě Posyp', new.zapsal, new.kdy)
        on conflict (den, polozka_id, misto_id) do nothing;
      end if;
    else
      delete from public.rutina_zapis
       where den = (old.kdy at time zone 'Europe/Prague')::date and polozka_id = 'posyp_boxy' and misto_id = 'mycka'
         and poznamka = 'Posypáno na kartě Posyp' and odklik = old.kdy;
    end if;
  exception when others then
    null;   -- posyp se zapíše (i zruší) i bez rutiny
  end;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end $$;
revoke all on function public.posyp_do_rutiny() from public, anon, authenticated;
create or replace trigger posyp_do_rutiny after insert or delete on public.posyp for each row execute function public.posyp_do_rutiny();

create or replace function public.rutina_do_posypu() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_kdy timestamptz;
begin
  begin
    if tg_op = 'DELETE' then
      if old.polozka_id = 'posyp_boxy' and coalesce(old.poznamka, '') <> 'Posypáno na kartě Posyp' and old.odklik is not null then
        delete from public.posyp where druh = 'posyp' and duvod = 'rutina' and kdy = old.odklik;
      end if;
    elsif new.polozka_id = 'posyp_boxy' and new.vysledek = 'ok' and coalesce(new.poznamka, '') <> 'Posypáno na kartě Posyp'
          and (tg_op = 'INSERT' or old.vysledek is distinct from 'ok') then
      v_kdy := coalesce(new.odklik, now());
      if not exists (select 1 from public.posyp p
                      where p.druh = 'posyp' and p.kdy > v_kdy - interval '2 hours' and p.kdy < v_kdy + interval '2 hours') then
        insert into public.posyp (kdy, duvod, zapsal, druh) values (v_kdy, 'rutina', new.zapsal, 'posyp');
      end if;
    end if;
  exception when others then
    null;   -- odkliknutí v rutině projde i bez posypu
  end;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end $$;
revoke all on function public.rutina_do_posypu() from public, anon, authenticated;
create or replace trigger rutina_do_posypu after insert or update of vysledek or delete on public.rutina_zapis
  for each row execute function public.rutina_do_posypu();
