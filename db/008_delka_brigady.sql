-- Délka brigády (30. 11. 2026, Michal): brigádník v žádosti napíše, jak dlouho tam bude, a schválení se tím předvyplní.
-- Stejná změna je v 001; tenhle skript ji doplní do běžící databáze a jde pustit znovu. Data se nemažou.

alter table public.zadost add column if not exists do_kdy date;
