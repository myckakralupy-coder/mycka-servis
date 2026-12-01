-- Oznámení v telefonu (Michal 1. 12. 2026: „udělej to zapínací podle směn i úplně“). Upozornění z webu (nová firma,
-- nový člen Klubu, zkouška ze správy) posílá server webu (api.myckakralupy.cz) i jako oznámení do telefonu (Web Push),
-- takže přijdou i při zavřené appce. Každý telefon si to v appce zapne sám: vypnuto, jen na směně, nebo vždycky.
-- Odběry telefonů má server webu u sebe. Před odesláním se touto funkcí zeptá, koho z nich zpráva zajímá
-- (stejné přepínače jako v appce, osoba.upozorneni) a kdo má podle kalendáře směn zrovna směnu.
-- Dostane jen ano/ne k lidem, jejichž id už zná; jména, e-maily ani rozpis směn se nedozví.
-- Skript jde pustit znovu.

create or replace function public.oznameni_prijemci(druh text, osoby uuid[])
returns table (osoba_id uuid, chce boolean, smena boolean)
language sql stable security definer set search_path = '' as $$
  with ted as (select (now() at time zone 'Europe/Prague') as t)
  select
    o.id,
    -- člen týmu jako je_clen() a má ten druh zapnutý (zkoušku dostávají správci)
    (o.aktivni and o.role in ('spravce', 'zamestnanec') and (o.role = 'spravce' or o.platnost_do is null or o.platnost_do > now())
      and (oznameni_prijemci.druh = any (o.upozorneni) or (oznameni_prijemci.druh = 'test' and o.role = 'spravce'))),
    exists (select 1 from public.smena s, ted
             where s.osoba_id = o.id and s.den = ted.t::date and s.zacatek <= ted.t::time and s.konec > ted.t::time)
  from public.osoba o
  where o.id = any (coalesce(oznameni_prijemci.osoby, '{}'))
    and cardinality(coalesce(oznameni_prijemci.osoby, '{}')) <= 100
$$;
revoke all on function public.oznameni_prijemci(text, uuid[]) from public;
grant execute on function public.oznameni_prijemci(text, uuid[]) to anon, authenticated;
