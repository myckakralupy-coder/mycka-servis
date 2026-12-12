-- Hříšníci rutiny pro všechny (Michal 12. 12. 2026: „Ať vidí všichni všechno a počítej to od pondělí. Do té doby tam
-- dej informaci, že se to bude takto dělat a všichni uvidí, kdo neplní“).
-- Kdo co v rutině vynechal, appka počítá z toho, kdo co odklikl, a když v té části rutiny nikdo nic, z toho, kdo byl
-- ten den v práci. Docházku ostatních ale vidí jen správce, takže zaměstnanci by dostali jiná čísla než on.
-- Funkce vydá jen dvojice den – člověk (kdo byl ten den v práci), bez časů, hodin a výplat, a jen za posledních
-- 40 dní. Smí ji volat kdokoli z týmu (i brigádník) a nahlížející s přístupem k rutině. Od kdy se hříšníci počítají,
-- je v nastavení appky (hrisnik_od, výchozí pondělí 14. 12. 2026), ne tady.

create or replace function public.rutina_v_praci(p_od date, p_do date)
returns table (den date, osoba_id uuid)
language sql stable security definer set search_path = '' as $$
  select distinct d.den, d.osoba_id
    from public.dochazka d
   where (public.je_pracuje() or public.nahled_smi('rutina'))
     and d.den >= greatest(p_od, least(p_do, (now() at time zone 'Europe/Prague')::date) - 40)
     and d.den <= least(p_do, (now() at time zone 'Europe/Prague')::date)
   order by 1, 2
$$;

revoke all on function public.rutina_v_praci(date, date) from public, anon;
grant execute on function public.rutina_v_praci(date, date) to authenticated;
