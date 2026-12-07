-- Zápisník: připomínka při příchodu do práce (Michal 7. 12. 2026: „Dodělej do poznámek a úkolů možnost připomenutí,
-- jak přijdu do práce. Když si píchnu, vyskočí to na mě.“)
--
-- • Položka zápisníku může mít místo času „📍 Při příchodu do práce“ (pri_prichodu). Když si někdo v appce ťukne
--   PŘÍCHOD, appka mu ukáže okno se všemi takovými položkami, které vidí (jeho vlastní, sdílené s ním a pro všechny),
--   nejsou hotové a ještě mu při příchodu nevyskočily. Každému jednou – jako připomínka v čas.
-- • Komu už vyskočila, drží databáze (prichod_videli). Zapisuje ho jen zapisnik_prichod_videno; z appky ho nejde
--   podvrhnout ani smazat (hlídá zapisnik_hlidej). „Příště znovu“ v okně položku nechá na další příchod. Když autor
--   připomínku vypne a znovu zapne, vyskočí zase všem.
-- • AI konektor (db/034) umí zápis s připomínkou při příchodu taky (zapisnik_pridat, pri_prichodu).
-- Skript jde pustit znovu.

alter table public.zapisnik add column if not exists pri_prichodu boolean not null default false;
alter table public.zapisnik add column if not exists prichod_videli uuid[] not null default '{}';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'zapisnik_prichod_videli' and conrelid = 'public.zapisnik'::regclass) then
    alter table public.zapisnik add constraint zapisnik_prichod_videli check (cardinality(prichod_videli) <= 200);
  end if;
end $$;

-- Hlídání zápisů (db/020) + připomínka při příchodu: kdo ji viděl, mění jen zapisnik_prichod_videno.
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
  else
    if new.osoba_id <> old.osoba_id then raise exception 'Autora zápisu nejde změnit.'; end if;
    new.vytvoreno := old.vytvoreno;
    new.pripomenuto := case when new.pripomenout is distinct from old.pripomenout then null else old.pripomenuto end;
    if new.hotovo is distinct from old.hotovo then
      new.hotovo_kdo := case when new.hotovo is not null then coalesce(auth.uid(), new.osoba_id) end;
    end if;
    new.prichod_videli := case when new.pri_prichodu and old.pri_prichodu then old.prichod_videli else '{}' end;
  end if;
  if not new.ukol then new.hotovo := null; new.hotovo_kdo := null; end if;
  return new;
end $$;

-- Okno při příchodu: tyhle položky mi už vyskočily (příště jen ty, co jsem nechal „Příště znovu“, a nové).
create or replace function public.zapisnik_prichod_videno(p_idy uuid[]) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  n integer;
begin
  if not public.je_pracuje() then raise exception 'Na tohle nemáš oprávnění.'; end if;
  perform set_config('mycka.zapisnik_planovac', '1', true);
  update public.zapisnik z set prichod_videli = z.prichod_videli || auth.uid()
   where z.id = any (coalesce(p_idy, '{}'::uuid[])) and z.pri_prichodu and not (auth.uid() = any (z.prichod_videli))
     and cardinality(z.prichod_videli) < 200
     and (z.osoba_id = auth.uid() or z.viditelnost = 'vsichni' or (z.viditelnost = 'vybrani' and auth.uid() = any (z.komu)));
  get diagnostics n = row_count;
  perform set_config('mycka.zapisnik_planovac', '', true);
  return n;
end $$;
revoke all on function public.zapisnik_prichod_videno(uuid[]) from public, anon;
grant execute on function public.zapisnik_prichod_videno(uuid[]) to authenticated;

-- AI konektor (db/034): zápis i s připomínkou při příchodu; ve výpisu zápisníku je vidět, která ji má.
create or replace function public.ai_n_zapisnik(v jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  ja uuid := auth.uid();
  vse boolean := public.ai_bool(v ->> 'vcetne_hotovych');
begin
  return (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
    select z.id, z.text, z.ukol, z.viditelnost, public.ai_jmeno(z.osoba_id) as autor, z.pripomenout, z.pri_prichodu, z.hotovo, z.vytvoreno
      from public.zapisnik z
     where (z.osoba_id = ja or z.viditelnost = 'vsichni' or (z.viditelnost = 'vybrani' and ja = any (z.komu)))
       and (vse or z.hotovo is null)
     order by z.vytvoreno desc limit 100) x);
end $$;

create or replace function public.ai_n_zapisnik_pridat(v jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_text text := btrim(coalesce(v ->> 'text', ''));
  v_kdy timestamptz := public.ai_cas(v ->> 'pripomenout');
  v_prichod boolean := public.ai_bool(v ->> 'pri_prichodu');
  r public.zapisnik;
begin
  if char_length(v_text) < 2 then raise exception 'Napiš text zápisu.'; end if;
  if v_prichod and v_kdy is not null then
    raise exception 'Buď pripomenout (v čas), nebo pri_prichodu (až si někdo píchne PŘÍCHOD) – obojí najednou ne.';
  end if;
  insert into public.zapisnik (osoba_id, text, ukol, viditelnost, pripomenout, pri_prichodu)
  values (auth.uid(), left('🤖 ' || v_text, 4000), coalesce(nullif(v ->> 'ukol', '')::boolean, true),
          case when public.ai_bool(coalesce(v ->> 'jen_pro_me', 'false')) then 'ja' else 'vsichni' end,
          v_kdy, v_prichod)
  returning * into r;
  return jsonb_build_object('id', r.id, 'text', r.text, 'viditelnost', r.viditelnost, 'pripomenout', r.pripomenout,
    'pri_prichodu', r.pri_prichodu);
end $$;
revoke all on function public.ai_n_zapisnik(jsonb), public.ai_n_zapisnik_pridat(jsonb) from public, anon, authenticated;
