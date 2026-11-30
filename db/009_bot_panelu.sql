-- Bot tržeb (30. 11. 2026, Michal): bot koncem měsíce pošle screenshot obrazovky panelu Ehrle (Ekonomika → TOTAL)
-- do funkce panel-bot, skript na GitHubu (scripts/panel_bot.mjs) ho přečte a zapíše do Počítadel. Obrázek zůstane
-- u zápisu jako záloha; nejistá čísla čekají na Michala ke kontrole. Stejné změny jsou v 001; tenhle skript je doplní
-- do běžící databáze a jde pustit znovu. Data se nemažou.

-- Schránka: co bot poslal a jak dopadlo čtení.
create table if not exists public.panel_bot (
  id uuid primary key default gen_random_uuid(),
  prijato timestamptz not null default now(),
  cas timestamptz not null default now(),          -- kdy obrazovka čísla ukazovala (pošle bot, jinak čas přijetí)
  obrazky text[] not null check (cardinality(obrazky) between 1 and 4),
  stav text not null default 'ceka' check (stav in ('ceka', 'precteno', 'zkontrolovat', 'chyba', 'zapsano')),
  vysledek jsonb,                                  -- přečtená čísla, nejistá místa a zprávy skriptu
  zprava text,
  pokusu int not null default 0,
  odecet_id uuid references public.panel_odecet (id) on delete set null,
  vyrizeno timestamptz
);
create index if not exists panel_bot_stav on public.panel_bot (stav, prijato);

-- Klíč bota: jen otisk (sha256). Pravidla žádná, takže přes appku ani API ho nikdo nepřečte; čte ho jen funkce panel-bot.
create table if not exists public.bot_klic (
  id text primary key check (id = 'panel'),
  hash text not null,
  vytvoreno timestamptz not null default now(),
  naposledy timestamptz
);
alter table public.bot_klic enable row level security;
revoke all on public.bot_klic from anon, authenticated;

-- Nový klíč (starý tím přestane platit). Ukáže se jen teď – v databázi zůstane jen otisk.
create or replace function public.novy_klic_bota() returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  k text;
begin
  if not public.je_spravce() then raise exception 'Klíč bota vytváří jen správce.'; end if;
  k := 'mkb_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into public.bot_klic (id, hash, vytvoreno, naposledy)
  values ('panel', encode(sha256(convert_to(k, 'UTF8')), 'hex'), now(), null)
  on conflict (id) do update set hash = excluded.hash, vytvoreno = excluded.vytvoreno, naposledy = null;
  return k;
end $$;

-- Stav pro správce: je klíč, kdy bot naposledy poslal obrázek, kolik čeká.
create or replace function public.stav_bota() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.je_spravce() then raise exception 'Stav bota vidí jen správce.'; end if;
  return jsonb_build_object(
    'klic', exists (select 1 from public.bot_klic k where k.id = 'panel'),
    'vytvoreno', (select k.vytvoreno from public.bot_klic k where k.id = 'panel'),
    'naposledy', (select k.naposledy from public.bot_klic k where k.id = 'panel'),
    'ceka', (select count(*) from public.panel_bot b where b.stav = 'ceka'),
    'ke_kontrole', (select count(*) from public.panel_bot b where b.stav in ('zkontrolovat', 'chyba')));
end $$;
revoke all on function public.novy_klic_bota(), public.stav_bota() from public, anon;
grant execute on function public.novy_klic_bota(), public.stav_bota() to authenticated;

alter table public.panel_bot enable row level security;
drop trigger if exists jen_cteni on public.panel_bot;
create trigger jen_cteni before insert or update or delete on public.panel_bot for each row execute function public.jen_cteni_hlidej();

drop policy if exists panel_bot_spravce on public.panel_bot;
create policy panel_bot_spravce on public.panel_bot for all to authenticated using (public.je_spravce()) with check (public.je_spravce());
drop policy if exists panel_bot_nahled on public.panel_bot;
create policy panel_bot_nahled on public.panel_bot for select to authenticated using (public.nahled_smi('trzby'));
