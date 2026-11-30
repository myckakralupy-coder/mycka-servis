-- Brigáda bez hesla (30. 11. 2026, Michal): brigádník na svém telefonu napíše jméno a požádá, Michal schválí
-- (přístup na týden, prodlužuje se ve Správě). Vidí úvod, svou docházku, Denní rutinu (i odškrtává), zelené činnosti
-- v servisu jen ke čtení a smí nahlásit závadu. Žádosti mají kontrolní kód. Stejné změny jsou v 001 a 003;
-- tenhle skript je doplní do běžící databáze a jde pustit znovu. Data se nemažou.

alter table public.osoba drop constraint if exists osoba_role_check;
alter table public.osoba add constraint osoba_role_check check (role in ('spravce', 'zamestnanec', 'nahled', 'brigada'));
alter table public.zadost alter column email drop not null;
alter table public.zadost add column if not exists typ text not null default 'ucet' check (typ in ('ucet', 'brigada'));
alter table public.zadost add column if not exists kod text;

create or replace function public.je_brigada() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.osoba o where o.id = auth.uid() and o.aktivni and o.role = 'brigada'
    and (o.platnost_do is null or o.platnost_do > now()))
$$;

create or replace function public.je_pracuje() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.je_clen() or public.je_brigada()
$$;

create or replace function public.je_ctenar() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.je_clen() or public.je_brigada() or exists (select 1 from public.osoba o where o.id = auth.uid() and o.aktivni
    and o.role = 'nahled' and (o.platnost_do is null or o.platnost_do > now()) and cardinality(o.oblasti) > 0)
$$;

create or replace function public.jen_cteni_hlidej() returns trigger
language plpgsql set search_path = '' as $$
declare
  o record;
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  select x.role, x.platnost_do into o from public.osoba x where x.id = auth.uid();
  if not found then return coalesce(new, old); end if;
  if o.role <> 'spravce' and o.platnost_do is not null and o.platnost_do <= now() then
    raise exception 'Tvůj přístup skončil – zapisovat nemůžeš.';
  end if;
  if o.role = 'nahled' then raise exception 'Máš jen nahlížecí přístup – zapisovat nemůžeš.'; end if;
  -- Brigádník: docházka, Denní rutina a nová závada, nic dalšího.
  if o.role = 'brigada' and not (tg_table_name in ('dochazka', 'rutina_zapis', 'rutina_den')
       or (tg_table_name = 'ukol' and tg_op = 'INSERT' and to_jsonb(new) ->> 'druh' = 'zavada'
           and not coalesce((to_jsonb(new) ->> 'od_zakaznika')::boolean, false))) then
    raise exception 'Na brigádě tohle zapsat nemůžeš.';
  end if;
  return coalesce(new, old);
end $$;

create or replace function public.dochazka_akce(akce text, cas timestamptz default null) returns public.dochazka
language plpgsql volatile security definer set search_path = '' as $$
declare
  ja uuid := auth.uid();
  t timestamptz := now();
  pozde boolean := false;
  bezi public.dochazka;
  posledni public.dochazka;
  vysledek public.dochazka;
begin
  if not public.je_pracuje() then raise exception 'Na tohle nemáš oprávnění.'; end if;
  if cas is not null and cas < now() - interval '2 minutes' and cas > now() - interval '12 hours' then
    t := cas;
    pozde := true;
  end if;
  select * into bezi from public.dochazka d
    where d.osoba_id = ja and d.odchod is null and (d.den = public.dnes() or d.prichod > now() - interval '8 hours')
    order by d.prichod desc limit 1;
  if akce = 'prichod' then
    if bezi.id is not null then
      if abs(extract(epoch from bezi.prichod - t)) < 90 then raise exception 'Příchod už je zapsaný.'; end if;
      raise exception 'Už jsi v práci od %. Nejdřív ťukni ODCHOD.', to_char(bezi.prichod at time zone 'Europe/Prague', 'HH24:MI');
    end if;
    insert into public.dochazka (osoba_id, den, prichod, odeslano)
    values (ja, (t at time zone 'Europe/Prague')::date, t,
            case when pozde then jsonb_build_object('prichod', now()) else '{}' end)
    returning * into vysledek;
  elsif akce = 'odchod' then
    if bezi.id is null then
      select * into posledni from public.dochazka d where d.osoba_id = ja and d.odchod is not null
        order by d.odchod desc limit 1;
      if posledni.id is not null and abs(extract(epoch from posledni.odchod - t)) < 90 then
        raise exception 'Odchod už je zapsaný.';
      end if;
      raise exception 'Nejdřív zapiš příchod.';
    end if;
    if t <= bezi.prichod then t := now(); end if;
    update public.dochazka set odchod = t,
      odeslano = case when pozde then odeslano || jsonb_build_object('odchod', now()) else odeslano end
      where id = bezi.id returning * into vysledek;
  else
    raise exception 'Neznámá akce docházky.';
  end if;
  return vysledek;
end $$;

create or replace function public.dochazka_duvod(duvod text) returns public.dochazka
language plpgsql volatile security definer set search_path = '' as $$
declare
  u public.dochazka;
begin
  if not public.je_pracuje() then raise exception 'Na tohle nemáš oprávnění.'; end if;
  update public.dochazka set prescas_duvod = left(trim(duvod), 300)
   where id = (select d.id from public.dochazka d where d.osoba_id = auth.uid()
                 and (d.den = public.dnes() or d.odchod is null) order by d.prichod desc limit 1)
  returning * into u;
  if u.id is null then raise exception 'Nejdřív zapiš příchod.'; end if;
  return u;
end $$;

create or replace function public.dochazka_limit_dnes()
returns table (limit_min int, odpracovano_min int, zbyva_min int, duvody text[])
language plpgsql stable security definer set search_path = '' as $$
declare
  l int;
  o int;
  dv text[];
begin
  if not public.je_pracuje() then return; end if;
  select coalesce(round((select (n.hodnota #>> '{}')::numeric from public.nastaveni n where n.klic = 'limit_hodin_den') * 60), 480)
    into l;
  select coalesce(round(sum(greatest(0, extract(epoch from coalesce(d.odchod, now()) - d.prichod) / 60))), 0),
         coalesce(array_agg(distinct d.prescas_duvod) filter (where d.prescas_duvod is not null), '{}')
    into o, dv
    from public.dochazka d join public.osoba p on p.id = d.osoba_id
   where p.role in ('zamestnanec', 'brigada')
     and (d.den = public.dnes() or (d.odchod is null and d.prichod > now() - interval '8 hours'));
  return query select l, o, l - o, dv;
end $$;

revoke execute on function public.je_brigada(), public.je_pracuje() from public, anon;
grant execute on function public.je_brigada(), public.je_pracuje() to authenticated;
revoke execute on function public.jen_cteni_hlidej() from public, anon, authenticated;

drop policy if exists plan_cte on public.plan;
create policy plan_cte on public.plan for select to authenticated using (public.je_ctenar() and (not public.je_brigada() or narocnost = 'zelena'));

drop policy if exists odecet_cte on public.odecet;
create policy odecet_cte on public.odecet for select to authenticated using (public.je_clen() or public.nahled_smi('servis') or public.je_brigada());

drop policy if exists ukol_cte on public.ukol;
create policy ukol_cte on public.ukol for select to authenticated using (public.je_clen() or public.nahled_smi('servis') or public.je_brigada());

drop policy if exists ukol_brigada_vklada on public.ukol;
create policy ukol_brigada_vklada on public.ukol for insert to authenticated
  with check (public.je_brigada() and not od_zakaznika and druh = 'zavada');

drop policy if exists zaznam_cte on public.zaznam;
create policy zaznam_cte on public.zaznam for select to authenticated using (public.je_clen() or public.nahled_smi('servis')
  or (public.je_brigada() and (plan_id is null or exists (select 1 from public.plan p where p.id = plan_id and p.narocnost = 'zelena'))));

drop policy if exists rutina_zapis_cte on public.rutina_zapis;
create policy rutina_zapis_cte on public.rutina_zapis for select to authenticated using (public.je_pracuje() or public.nahled_smi('rutina'));

drop policy if exists rutina_zapis_vklada on public.rutina_zapis;
create policy rutina_zapis_vklada on public.rutina_zapis for insert to authenticated with check (public.je_pracuje());

drop policy if exists rutina_zapis_meni on public.rutina_zapis;
create policy rutina_zapis_meni on public.rutina_zapis for update to authenticated using (public.je_pracuje()) with check (public.je_pracuje());

drop policy if exists rutina_zapis_maze on public.rutina_zapis;
create policy rutina_zapis_maze on public.rutina_zapis for delete to authenticated using (public.je_pracuje());

drop policy if exists rutina_den_cte on public.rutina_den;
create policy rutina_den_cte on public.rutina_den for select to authenticated using (public.je_pracuje() or public.nahled_smi('rutina'));

drop policy if exists rutina_den_vklada on public.rutina_den;
create policy rutina_den_vklada on public.rutina_den for insert to authenticated with check (public.je_pracuje());

drop policy if exists rutina_den_meni on public.rutina_den;
create policy rutina_den_meni on public.rutina_den for update to authenticated using (public.je_pracuje()) with check (public.je_pracuje());

drop policy if exists dochazka_cte on public.dochazka;
create policy dochazka_cte on public.dochazka for select to authenticated using (
  public.je_spravce()
  or (osoba_id = auth.uid() and public.je_pracuje()
      and (den = public.dnes() or (odchod is null and prichod > now() - interval '8 hours'))));

drop policy if exists posyp_cte on public.posyp;
create policy posyp_cte on public.posyp for select to authenticated using (public.je_pracuje() or public.nahled_smi('rutina'));

drop policy if exists odstavka_cte on public.odstavka;
create policy odstavka_cte on public.odstavka for select to authenticated using (public.je_pracuje() or public.nahled_smi('servis') or public.nahled_smi('provoz'));

drop policy if exists fotky_vklada on storage.objects;
create policy fotky_vklada on storage.objects for insert to authenticated with check (
  bucket_id = 'fotky' and ((public.je_clen()
  and (coalesce((storage.foldername(name))[1], '') <> 'spravce' or public.je_spravce()))
  or (public.je_brigada() and coalesce((storage.foldername(name))[1], '') = 'zavady')));
