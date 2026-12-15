-- 051: Podlahovka se v modelu počítá až s mrazem pod −2 °C (Michal 15. 12. 2026: „teď ty zimy moc nebylo a panely se skoro
-- nevyhřívaly“). Do té doby se jí přičítalo teplo za každou hodinu pod 3 °C, a tím se schovalo teplo, které mizí jinudy.
-- Co už Michal změnil nebo změřil, zůstane. Jde pustit znovu.
update public.spotreba set prah = -2, poznamka = 'Letos zima skoro nebyla a panely se skoro nevyhřívaly (Michal 15. 12.), proto počítám až s mrazem pod −2 °C. Výkon jde změřit: Spotřeba → Změřit podlahovku.'
 where klic = 'podlaha' and prah = 3 and hodnota = 16 and zdroj = 'odhad';
