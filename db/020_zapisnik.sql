-- Zápisník: každý má svůj úkolníček a zápisník v jednom, s připomínkou do telefonu (Michal 3. 12. 2026: „Udělej
-- každému úkolníček a zápisník v jednom s možností připomínky… s možností zviditelnit pro každého zvlášť nebo
-- i pro všechny“).
-- • Položka je úkol (dá se odškrtnout) nebo poznámka. Vidí ji jen ten, kdo ji napsal, nebo i vybraní lidé, nebo všichni
--   (kdo v myčce pracuje: správce, zaměstnanci, brigádníci; nahlížející ne).
-- • Psát, upravovat a mazat smí jen autor. Ti, komu je úkol ukázaný, ho smí odškrtnout (zapisnik_hotovo).
-- • Připomínka: v nastavený čas ji databáze (pg_cron každou minutu) pošle serveru webu (web_poslat) a ten ji jako
--   oznámení do telefonu doručí všem, kdo položku vidí – i mimo směnu. Hotový úkol už nepřipomíná. Připomínka
--   starší než 6 hodin (třeba z telefonu, který byl dlouho bez signálu) se jen označí, neposílá.
-- Skript jde pustit znovu.

create table if not exists public.zapisnik (
  id uuid primary key default gen_random_uuid(),
  osoba_id uuid not null default auth.uid() references public.osoba(id) on delete cascade,
  text text not null,
  ukol boolean not null default true,
  viditelnost text not null default 'ja',
  komu uuid[] not null default '{}',
  hotovo timestamptz,
  hotovo_kdo uuid references public.osoba(id) on delete set null,
  pripomenout timestamptz,
  pripomenuto timestamptz,
  vytvoreno timestamptz not null default now(),
  upraveno timestamptz not null default now(),
  constraint zapisnik_text check (char_length(btrim(text)) between 1 and 4000),
  constraint zapisnik_viditelnost check (viditelnost in ('ja', 'vybrani', 'vsichni')),
  constraint zapisnik_komu check (cardinality(komu) <= 50)
);
create index if not exists zapisnik_osoba on public.zapisnik (osoba_id);
create index if not exists zapisnik_pripominky on public.zapisnik (pripomenout)
  where pripomenuto is null and hotovo is null and pripomenout is not null;

-- Kdo v myčce pracuje (jako je_pracuje(), jen pro kohokoli, ne pro přihlášeného).
create or replace function public.osoba_pracuje(o public.osoba) returns boolean
language sql stable set search_path = '' as $$
  select o.aktivni and o.role in ('spravce', 'zamestnanec', 'brigada')
    and (o.role = 'spravce' or o.platnost_do is null or o.platnost_do > now())
$$;

-- Hlídání zápisů: čas úpravy, komu (jen u „vybraní“, bez autora a dvojic), připomínka se po změně času pošle znovu.
-- Plánovač (zapisnik_pripominky) si nastavuje „pripomenuto“ sám.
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
  else
    if new.osoba_id <> old.osoba_id then raise exception 'Autora zápisu nejde změnit.'; end if;
    new.vytvoreno := old.vytvoreno;
    new.pripomenuto := case when new.pripomenout is distinct from old.pripomenout then null else old.pripomenuto end;
    if new.hotovo is distinct from old.hotovo then
      new.hotovo_kdo := case when new.hotovo is not null then coalesce(auth.uid(), new.osoba_id) end;
    end if;
  end if;
  if not new.ukol then new.hotovo := null; new.hotovo_kdo := null; end if;
  return new;
end $$;
drop trigger if exists zapisnik_hlidej on public.zapisnik;
create trigger zapisnik_hlidej before insert or update on public.zapisnik
  for each row execute function public.zapisnik_hlidej();

alter table public.zapisnik enable row level security;
drop policy if exists zapisnik_cte on public.zapisnik;
create policy zapisnik_cte on public.zapisnik for select to authenticated using (public.je_pracuje()
  and (osoba_id = auth.uid() or viditelnost = 'vsichni' or (viditelnost = 'vybrani' and auth.uid() = any (komu))));
drop policy if exists zapisnik_pise on public.zapisnik;
create policy zapisnik_pise on public.zapisnik for insert to authenticated with check (public.je_pracuje() and osoba_id = auth.uid());
drop policy if exists zapisnik_meni on public.zapisnik;
create policy zapisnik_meni on public.zapisnik for update to authenticated
  using (public.je_pracuje() and osoba_id = auth.uid()) with check (osoba_id = auth.uid());
drop policy if exists zapisnik_maze on public.zapisnik;
create policy zapisnik_maze on public.zapisnik for delete to authenticated using (public.je_pracuje() and osoba_id = auth.uid());
revoke all on public.zapisnik from anon;
grant select, insert, update, delete on public.zapisnik to authenticated;

-- Odškrtnout úkol smí autor i ten, komu je ukázaný. kdy = kdy se odškrtl (bez signálu dřív než se odeslal).
create or replace function public.zapisnik_hotovo(p_id uuid, p_hotovo boolean, p_kdy timestamptz default null) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.je_pracuje() then raise exception 'Na tohle nemáš oprávnění.'; end if;
  update public.zapisnik z
     set hotovo = case when p_hotovo then coalesce(z.hotovo, greatest(least(coalesce(p_kdy, now()), now()), now() - interval '7 days')) end
   where z.id = p_id and z.ukol
     and (z.osoba_id = auth.uid() or z.viditelnost = 'vsichni' or (z.viditelnost = 'vybrani' and auth.uid() = any (z.komu)));
  if not found then raise exception 'Tenhle úkol už nevidíš (smazaný nebo už není sdílený).'; end if;
end $$;
revoke all on function public.zapisnik_hotovo(uuid, boolean, timestamptz) from public, anon;
grant execute on function public.zapisnik_hotovo(uuid, boolean, timestamptz) to authenticated;

-- Připomínky, na které přišel čas → server webu → oznámení do telefonů všem, kdo položku vidí.
-- Zpráva: první řádek je nadpis, zbytek (a u sdílených „Od: jméno“) text pod ním.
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
      zbytek := concat_ws(' · ', zbytek, 'Od: ' || coalesce(autor, '?'));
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
revoke all on function public.osoba_pracuje(public.osoba) from public, anon;
grant execute on function public.osoba_pracuje(public.osoba) to authenticated;

-- Každou minutu. Jen tam, kde je pg_cron (Supabase, ne testy).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    execute 'create extension if not exists pg_cron with schema pg_catalog';
    perform cron.schedule('zapisnik-pripominky', '* * * * *', 'select public.zapisnik_pripominky()');
  end if;
end $$;
