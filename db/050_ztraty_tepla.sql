-- 050: Ztráty teplé vody v zimě zvlášť od podlahovky (Michal 15. 12. 2026: „ještě máme vyhřívání podlah, ale je nahřívaná
-- přes výměník z naší teplé říční vody“ a „na podlahovku a taky větší ztráty“). Teplo na faktuře je všechno dohromady:
-- voda na mytí, podlahovka a ztráty. Co už Michal změnil, zůstane. Jde pustit znovu.
insert into public.spotreba (klic, typ, skupina, nazev, hodnota, jednotka, medium, podle, prah, zdroj, poradi, poznamka)
select 'ztraty_tepla', 'spotrebic', 'zima', 'Ztráty teplé vody v potrubí v zimě', 60, 'W/°C', 'teplo', 'stupne', 15, 'odhad', s.poradi + 10, 'Čím větší zima, tím víc tepla uteče cestou (Michal 15. 12.).'
  from public.spotreba s where s.klic = 'podlaha'
on conflict (klic) do nothing;
update public.spotreba set hodnota = 16, poznamka = 'Hřeje se z teplé říční vody přes výměník, teplo je proto na stejné faktuře. Vychází z faktur.'
 where klic = 'podlaha' and hodnota = 17 and poznamka is null;
-- pořadí za vloženou položkou, ať sedí s výchozím modelem v appce
update public.spotreba set poradi = poradi + 10
 where poradi >= (select z.poradi from public.spotreba z where z.klic = 'ztraty_tepla') and klic <> 'ztraty_tepla'
   and exists (select 1 from public.spotreba a, public.spotreba b where a.klic = 'ztraty_tepla' and b.klic = 'motor_prikon' and a.poradi = b.poradi);
