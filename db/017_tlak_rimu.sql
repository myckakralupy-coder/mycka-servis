-- Denní rutina (2. 12. 2026, Michal): tlak RIMu bez zmáčknuté pistole je jen 5,8 bar (dřív rozsah 5,8–6,5 bar).
-- Stejná změna je v 002 (z js/vychozi.js); tenhle skript ji doplní do běžící databáze a jde pustit znovu.

update public.rutina_polozka
set napoveda = '5,8 bar bez zmáčknuté pistole, 4,3–4,8 bar se zmáčknutou. ⚠️ Ve vypnutém stavu nesmí kapalina padat z hadice zpět do barelu – hrozí zadření čerpadla!'
where id = 'rim';
