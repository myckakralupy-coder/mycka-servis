-- 042: Od koho chodí faktury za energie (Michal 12. 12. 2026). Adresa pronajímatele nepatří do veřejného repozitáře,
-- proto ji skript Gmailu nemá napevno: appka ji vloží do kódu skriptu při kopírování (Správa → Nastavení →
-- 🧾 Vyúčtování energií z e-mailu) a pamatuje si ji tady. Vidí a mění ji jen správce. Jen přidává, jde pustit znovu.
create table if not exists public.vyuctovani_nastaveni (
  id text primary key default 'email' check (id = 'email'),
  odesilatel text check (odesilatel is null or (length(odesilatel) <= 200 and odesilatel ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  zmeneno timestamptz not null default now()
);
alter table public.vyuctovani_nastaveni enable row level security;
revoke all on public.vyuctovani_nastaveni from anon, authenticated;

-- Bez argumentu vrátí uloženou adresu, s adresou ji uloží (malými písmeny) a vrátí. Jen správce.
create or replace function public.vyuctovani_odesilatel(p_novy text default null) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  v text := lower(trim(coalesce(p_novy, '')));
begin
  if not public.je_spravce() then raise exception 'Nastavení vyúčtování mění jen správce.'; end if;
  if p_novy is not null then
    if v !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v) > 200 then raise exception 'Tohle nevypadá jako e-mailová adresa.'; end if;
    insert into public.vyuctovani_nastaveni (id, odesilatel, zmeneno) values ('email', v, now())
    on conflict (id) do update set odesilatel = excluded.odesilatel, zmeneno = excluded.zmeneno;
  end if;
  return (select n.odesilatel from public.vyuctovani_nastaveni n where n.id = 'email');
end $$;
revoke all on function public.vyuctovani_odesilatel(text) from public, anon;
grant execute on function public.vyuctovani_odesilatel(text) to authenticated;
