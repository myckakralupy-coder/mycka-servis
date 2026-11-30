-- Sníh (30. 11. 2026, Michal): když podle přehledu kamer padá sníh, appka hodí hlášku, že se musí odhrnout,
-- a ťuknutí „✓ Odhrnuto“ se zapíše do tabulky posyp jako druh 'odhrnuti' (podpis a pravidla stejné jako u posypu).
-- Stejná změna je v 001; tenhle skript ji doplní do běžící databáze a jde pustit znovu. Data se nemažou.

alter table public.posyp add column if not exists druh text not null default 'posyp' check (druh in ('posyp', 'odhrnuti'));
