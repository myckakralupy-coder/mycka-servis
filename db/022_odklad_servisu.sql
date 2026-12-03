-- Odložení servisního úkonu (Michal 3. 12. 2026: „servisnímu úkonu dát možnost odložit a o kolik, a ať je vidět,
-- o kolik je odloženo“). Správce odloží úkon na místě o X dní (plán na dny) nebo o X motohodin (plán na motohodiny),
-- volitelně s důvodem. Odklad patří k poslednímu zápisu úkonu: po dalším zápisu přestane platit a termín se zase
-- počítá od nového úkonu. Víc odkladů ve stejném období se sčítá. Pohled plan_posledni nese součet a seznam odkladů,
-- takže termíny v K řešení, na úvodu, v kalendáři i v rozplánování servisu je mají hned.
-- Skript jde pustit znovu.

create table if not exists public.odklad (
  id uuid primary key default gen_random_uuid(),
  plan_id text not null references public.plan (id) on delete cascade,
  misto_id text not null references public.misto (id),
  zaznam_id uuid not null references public.zaznam (id) on delete cascade,
  o_dni int check (o_dni between 1 and 3650),
  o_mth int check (o_mth between 1 and 100000),
  duvod text check (duvod is null or char_length(duvod) <= 300),
  kdo uuid references public.osoba (id) on delete set null,
  kdy timestamptz not null default now(),
  check ((o_dni is null) <> (o_mth is null))
);
create index if not exists odklad_zaznam on public.odklad (zaznam_id, plan_id, misto_id);

-- Odklad vždy k poslednímu zápisu úkonu na tom místě, v jednotce plánu; kdo a kdy podepíše databáze.
create or replace function public.odklad_hlidej() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  typ text;
begin
  select p.typ into typ from public.plan p where p.id = new.plan_id;
  if typ is null then raise exception 'Takový plán servisu není.'; end if;
  if typ = 'potreba' then raise exception 'Úkon „podle potřeby“ nemá termín, není co odložit.'; end if;
  if typ = 'dny' and new.o_dni is null then raise exception 'Tenhle úkon se počítá na dny – odlož ho o dny.'; end if;
  if typ = 'mth' and new.o_mth is null then raise exception 'Tenhle úkon se počítá na motohodiny – odlož ho o motohodiny.'; end if;
  select pp.zaznam_id into new.zaznam_id from public.plan_posledni pp where pp.plan_id = new.plan_id and pp.misto_id = new.misto_id;
  if new.zaznam_id is null then raise exception 'Na tomhle místě ještě není žádný zápis úkonu – není od čeho odkládat.'; end if;
  new.duvod := nullif(btrim(new.duvod), '');
  if auth.uid() is not null then new.kdo := auth.uid(); end if;
  new.kdy := now();
  return new;
end $$;
drop trigger if exists odklad_hlidej on public.odklad;
create trigger odklad_hlidej before insert on public.odklad for each row execute function public.odklad_hlidej();
revoke all on function public.odklad_hlidej() from public, anon, authenticated;

alter table public.odklad enable row level security;
drop policy if exists odklad_cte on public.odklad;
create policy odklad_cte on public.odklad for select to authenticated
  using (public.je_clen() or public.nahled_smi('servis') or public.je_brigada());
drop policy if exists odklad_vklada on public.odklad;
create policy odklad_vklada on public.odklad for insert to authenticated with check (public.je_spravce());
drop policy if exists odklad_maze on public.odklad;
create policy odklad_maze on public.odklad for delete to authenticated using (public.je_spravce());
revoke all on public.odklad from anon;
grant select, insert, delete on public.odklad to authenticated;

-- Poslední úkon každého plánu na každém místě – a k němu platné odklady (součet a seznam, nejstarší první).
create or replace view public.plan_posledni with (security_invoker = true) as
select p.plan_id, p.misto_id, p.datum, p.mth, p.provedl, p.zaznam_id,
  o.dni as odlozeno_dni, o.mth as odlozeno_mth, o.seznam as odklady
from (
  select distinct on (z.plan_id, m.misto_id)
    z.plan_id, m.misto_id, z.datum, z.mth, z.provedl, z.id as zaznam_id
  from public.zaznam z
  cross join lateral unnest(z.mista) as m (misto_id)
  where z.plan_id is not null
  order by z.plan_id, m.misto_id, z.datum desc, z.zapsano desc
) p
left join lateral (
  select sum(x.o_dni)::int as dni, sum(x.o_mth)::int as mth,
    jsonb_agg(jsonb_build_object('id', x.id, 'o_dni', x.o_dni, 'o_mth', x.o_mth, 'duvod', x.duvod, 'kdo', x.kdo, 'kdy', x.kdy)
      order by x.kdy) as seznam
  from public.odklad x
  where x.zaznam_id = p.zaznam_id and x.plan_id = p.plan_id and x.misto_id = p.misto_id
) o on true;
