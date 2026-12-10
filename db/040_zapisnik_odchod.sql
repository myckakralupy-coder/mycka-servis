-- Zápisník: připomínka při odchodu z práce (Michal 10. 12. 2026: „přidej upozornění při odchodu z práce“)
--
-- • Jako „📍 Při příchodu do práce“ (db/036): položka zápisníku může mít místo času „🚪 Při odchodu z práce“
--   (pri_odchodu). Když si někdo v appce ťukne ODCHOD, appka mu ještě před zápisem odchodu ukáže okno se všemi takovými
--   položkami, které vidí (jeho vlastní, sdílené s ním a pro všechny), nejsou hotové a ještě mu při odchodu nevyskočily.
--   „Zpět – ještě neodcházím“ odchod nezapíše a položky nechá na příští ODCHOD. Každému jednou.
-- • Komu už vyskočila, drží databáze (odchod_videli). Zapisuje ho jen zapisnik_odchod_videno; z appky ho nejde
--   podvrhnout ani smazat (hlídá zapisnik_hlidej). Když autor připomínku vypne a znovu zapne, vyskočí zase všem.
-- Skript jde pustit znovu.

alter table public.zapisnik add column if not exists pri_odchodu boolean not null default false;
alter table public.zapisnik add column if not exists odchod_videli uuid[] not null default '{}';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'zapisnik_odchod_videli' and conrelid = 'public.zapisnik'::regclass) then
    alter table public.zapisnik add constraint zapisnik_odchod_videli check (cardinality(odchod_videli) <= 200);
  end if;
end $$;

-- Hlídání zápisů (db/020, db/036) + připomínka při odchodu: kdo ji viděl, mění jen zapisnik_odchod_videno.
create or replace function public.zapisnik_hlidej() returns trigger
language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('mycka.zapisnik_planovac', true), '') = '1' then return new; end if;
  new.text := btrim(new.text);
  new.komu := case when new.viditelnost = 'vybrani'
    then coalesce((select array_agg(distinct x) from unnest(new.komu) x where x is not null and x <> new.osoba_id), '{}')
    else '{}' end;
  if new.viditelnost = 'vybrani' and cardinality(new.komu) = 0 then new.viditelnost := 'ja'; end if;
  new.upraveno := now();
  if tg_op = 'INSERT' then
    new.pripomenuto := null;
    new.hotovo_kdo := case when new.hotovo is not null then coalesce(new.hotovo_kdo, auth.uid(), new.osoba_id) end;
    new.prichod_videli := '{}';
    new.odchod_videli := '{}';
  else
    if new.osoba_id <> old.osoba_id then raise exception 'Autora zápisu nejde změnit.'; end if;
    new.vytvoreno := old.vytvoreno;
    new.pripomenuto := case when new.pripomenout is distinct from old.pripomenout then null else old.pripomenuto end;
    if new.hotovo is distinct from old.hotovo then
      new.hotovo_kdo := case when new.hotovo is not null then coalesce(auth.uid(), new.osoba_id) end;
    end if;
    new.prichod_videli := case when new.pri_prichodu and old.pri_prichodu then old.prichod_videli else '{}' end;
    new.odchod_videli := case when new.pri_odchodu and old.pri_odchodu then old.odchod_videli else '{}' end;
  end if;
  if not new.ukol then new.hotovo := null; new.hotovo_kdo := null; end if;
  return new;
end $$;

-- Okno při odchodu: tyhle položky mi už vyskočily (příště jen ty, co jsem nechal „Připomenout i příště“, a nové).
create or replace function public.zapisnik_odchod_videno(p_idy uuid[]) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  n integer;
begin
  if not public.je_pracuje() then raise exception 'Na tohle nemáš oprávnění.'; end if;
  perform set_config('mycka.zapisnik_planovac', '1', true);
  update public.zapisnik z set odchod_videli = z.odchod_videli || auth.uid()
   where z.id = any (coalesce(p_idy, '{}'::uuid[])) and z.pri_odchodu and not (auth.uid() = any (z.odchod_videli))
     and cardinality(z.odchod_videli) < 200
     and (z.osoba_id = auth.uid() or z.viditelnost = 'vsichni' or (z.viditelnost = 'vybrani' and auth.uid() = any (z.komu)));
  get diagnostics n = row_count;
  perform set_config('mycka.zapisnik_planovac', '', true);
  return n;
end $$;
revoke all on function public.zapisnik_odchod_videno(uuid[]) from public, anon;
grant execute on function public.zapisnik_odchod_videno(uuid[]) to authenticated;
