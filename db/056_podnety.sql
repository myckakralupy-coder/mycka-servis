-- Podněty ke zlepšení a nápady (Michal 19. 12. 2026: „Udělej mi do appky sekci Podněty k zlepšení, nápady. Ať nám můžou
-- psát připomínky zaměstnanci“).
-- • Napsat podnět smí každý, kdo v myčce pracuje (správce, zaměstnanci, brigádníci; nahlížející ne).
-- • Vidí ho celý tým i se jménem (Michal 19. 12.: „ať je vidět, kdo s čím přišel, ať se mohou předhánět“); nahlížející ne.
-- • Soukromý podnět (Michal 19. 12.: „možnost dát podnět tak, aby to nikdo neviděl, jen mě“) vidí jen správce a autor.
--   Viditelnost volí a mění jen autor, dokud je podnět nový. Oznámení o soukromém neukáže jméno ani text, protože
--   na zamčeném telefonu je přečte každý, kdo stojí vedle.
-- • Správce mu dá stav (nový → řešíme → hotovo / teď ne) a může odpovědět. Autor ho upraví nebo smaže, dokud je nový.
-- • Do telefonu: nový podnět přijde správcům, odpověď nebo nový stav autorovi. Server webu umí poslat zprávu vybraným
--   lidem jako připomínku ze zápisníku (zapisnik_pripominka, db/020), proto jde touhle cestou. Klepnutí otevře v appce
--   Zápisník a ten podnět pozná a otevře ho v Podnětech (js/obrazovky/zapisnik.js).
-- Jen přidává, skript jde pustit znovu.

create table if not exists public.podnet (
  id uuid primary key default gen_random_uuid(),
  osoba_id uuid not null default auth.uid() references public.osoba(id) on delete cascade,
  text text not null,
  stav text not null default 'novy',
  odpoved text,
  vyridil uuid references public.osoba(id) on delete set null,   -- kdo ze správců naposledy změnil stav nebo odpověď
  vyrizeno timestamptz,
  videl_autor timestamptz,                                       -- kdy autor odpověď viděl (null = ještě ne)
  vytvoreno timestamptz not null default now(),
  upraveno timestamptz not null default now(),
  constraint podnet_text check (char_length(btrim(text)) between 1 and 4000),
  constraint podnet_stav check (stav in ('novy', 'resime', 'hotovo', 'ted_ne')),
  constraint podnet_odpoved check (odpoved is null or char_length(odpoved) <= 2000)
);
create index if not exists podnet_osoba on public.podnet (osoba_id);
alter table public.podnet add column if not exists soukromy boolean not null default false;   -- vidí jen správce a autor

-- Hlídání zápisů: podpis a časy doplní databáze. Text a viditelnost mění jen autor a jen u nového podnětu, stav a odpověď
-- jen správce.
create or replace function public.podnet_hlidej() returns trigger
language plpgsql set search_path = '' as $$
declare
  ja uuid := auth.uid();
begin
  new.text := btrim(new.text);
  new.odpoved := nullif(btrim(coalesce(new.odpoved, '')), '');
  new.soukromy := coalesce(new.soukromy, case when tg_op = 'UPDATE' then old.soukromy end, false);
  if ja is null then return new; end if;   -- správa databáze, ne appka
  if tg_op = 'INSERT' then
    new.osoba_id := ja;
    new.stav := 'novy';
    new.odpoved := null;
    new.vyridil := null;
    new.vyrizeno := null;
    new.videl_autor := null;
    new.vytvoreno := now();
    new.upraveno := now();
    return new;
  end if;
  new.id := old.id;
  new.osoba_id := old.osoba_id;
  new.vytvoreno := old.vytvoreno;
  new.vyridil := old.vyridil;
  new.vyrizeno := old.vyrizeno;
  new.upraveno := old.upraveno;
  if new.text is distinct from old.text or new.soukromy is distinct from old.soukromy then
    if old.osoba_id <> ja then raise exception 'Upravit podnět může jen ten, kdo ho napsal.'; end if;
    if old.stav <> 'novy' or old.odpoved is not null then raise exception 'Podnět už se řeší, upravit nejde. Napiš nový.'; end if;
    new.upraveno := now();
  end if;
  if new.stav is distinct from old.stav or new.odpoved is distinct from old.odpoved then
    if not public.je_spravce() then raise exception 'Na tohle nemáš oprávnění.'; end if;
    new.vyridil := ja;
    new.vyrizeno := now();
    new.videl_autor := case when old.osoba_id = ja then now() end;
  elsif new.videl_autor is distinct from old.videl_autor then
    new.videl_autor := case when old.osoba_id = ja and old.vyrizeno is not null then coalesce(old.videl_autor, now()) else old.videl_autor end;
  end if;
  return new;
end $$;
drop trigger if exists podnet_hlidej on public.podnet;
create trigger podnet_hlidej before insert or update on public.podnet
  for each row execute function public.podnet_hlidej();

alter table public.podnet enable row level security;
drop policy if exists podnet_cte on public.podnet;
create policy podnet_cte on public.podnet for select to authenticated
  using (public.je_spravce() or (public.je_pracuje() and (not soukromy or osoba_id = auth.uid())));
drop policy if exists podnet_pise on public.podnet;
create policy podnet_pise on public.podnet for insert to authenticated
  with check (public.je_pracuje() and osoba_id = auth.uid());
drop policy if exists podnet_meni on public.podnet;
create policy podnet_meni on public.podnet for update to authenticated
  using (public.je_spravce() or (public.je_pracuje() and osoba_id = auth.uid()))
  with check (public.je_spravce() or osoba_id = auth.uid());
drop policy if exists podnet_maze on public.podnet;
create policy podnet_maze on public.podnet for delete to authenticated
  using (public.je_spravce() or (public.je_pracuje() and osoba_id = auth.uid() and stav = 'novy' and odpoved is null));
revoke all on public.podnet from anon;
revoke truncate, references, trigger on public.podnet from authenticated;
grant select, insert, update, delete on public.podnet to authenticated;

-- Autor otevřel Podněty: odpovědi už viděl (zmizí z úvodu).
create or replace function public.podnet_videno() returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  n integer;
begin
  if not public.je_pracuje() then raise exception 'Na tohle nemáš oprávnění.'; end if;
  update public.podnet p set videl_autor = now()
   where p.osoba_id = auth.uid() and p.vyrizeno is not null and p.videl_autor is null;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.podnet_videno() from public, anon;
grant execute on function public.podnet_videno() to authenticated;

-- Oznámení do telefonu. Chyba oznámení nikdy nezablokuje zápis podnětu ani odpovědi.
create or replace function public.podnet_oznam() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  osoby uuid[];
  nadpis text;
  zprava text;
begin
  if tg_op = 'INSERT' then
    select coalesce(array_agg(o.id), '{}') into osoby from public.osoba o
     where o.role = 'spravce' and o.aktivni and o.id <> new.osoba_id;
    nadpis := case when new.soukromy then 'Podnět jen pro tebe'
      else 'Nový podnět: ' || coalesce((select o.jmeno from public.osoba o where o.id = new.osoba_id), '?') end;
    zprava := case when new.soukromy then 'Kdo a co píše, uvidíš v appce.' else new.text end;
  else
    if new.vyrizeno is not distinct from old.vyrizeno or new.vyridil = new.osoba_id then return null; end if;
    select coalesce(array_agg(o.id), '{}') into osoby from public.osoba o where o.id = new.osoba_id and public.osoba_pracuje(o);
    nadpis := case when new.odpoved is distinct from old.odpoved and new.odpoved is not null then 'Odpověď na tvůj podnět'
      else 'Tvůj podnět: ' || case new.stav when 'resime' then 'řešíme' when 'hotovo' then 'hotovo' when 'ted_ne' then 'teď ne' else 'nový' end end;
    zprava := case when new.soukromy then 'Přečteš si ji v appce.' else coalesce(new.odpoved, new.text) end;
  end if;
  if cardinality(osoby) = 0 then return null; end if;
  begin
    perform public.web_poslat('INSERT', 'zapisnik_pripominka', jsonb_build_object(
      'id', new.id,
      'klic', new.id::text || '@' || floor(extract(epoch from clock_timestamp()))::bigint,
      'osoby', to_jsonb(osoby[1:100]),
      'nazev', left(nadpis, 120),
      'text', left(regexp_replace(zprava, '\s*\n\s*', ' · ', 'g'), 300)), null);
  exception when others then
    null;
  end;
  return null;
end $$;
revoke all on function public.podnet_oznam() from public, anon, authenticated;
drop trigger if exists podnet_oznam on public.podnet;
create trigger podnet_oznam after insert or update on public.podnet
  for each row execute function public.podnet_oznam();
