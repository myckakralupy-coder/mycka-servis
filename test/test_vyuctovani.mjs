// Test vyúčtování energií (Michal 12. 12. 2026): čtení faktury za energie z textu PDF (supabase/functions/vyuctovani/cteni.js).
// Skript Gmailu a čtení ostatních faktur zkouší test/test_faktury.mjs.
// Faktura je vymyšlená, ve stejném rozložení jako PDF z POHODY (skutečné faktury do repozitáře nepatří).
// Použití: node test/test_vyuctovani.mjs
import { radkyZTextu, cislo, druhPolozky, ctiFakturu, kontrolaFaktury } from '../supabase/functions/vyuctovani/cteni.js';

let ok = 0;
const chyby = [];
const over = (popis, je, ma) => {
  const a = JSON.stringify(je);
  const b = JSON.stringify(ma);
  if (a === b) ok++;
  else chyby.push(`✗ ${popis}\n   je:     ${a}\n   má být: ${b}`);
};

// ---------- Vymyšlená faktura: kousky textu s polohou jako z pdf.js ----------
const k = (y, x, s) => ({ s, x, y, w: s.length * 5 });
const radky = (seznam) => seznam.flatMap(([y, ...casti]) => casti.map(([x, s]) => k(y, x, s)));
const ZAHLAVI = [
  [801, [28, 'Dodavatel Test s.r.o.'], [332, 'FAKTURA - DAŇOVÝ DOKLAD č. 2099001']],
  [783, [43, 'Dodavatel:'], [326, 'Variabilní symbol:'], [518, '2099001']],
  [770, [43, 'Dodavatel Test s.r.o.'], [326, 'Konstantní symbol:'], [533, '0308']],
  [735, [326, 'Odběratel:'], [403, 'IČ:'], [513, '87654321']],
  [719, [43, 'IČ: 12345678']],
  [591, [43, 'Datum vystavení:'], [250, '05.04.2099']],
  [579, [43, 'Datum splatnosti:'], [250, '19.04.2099']],
  [567, [43, 'Datum uskutečnění plnění:'], [250, '31.03.2099']],
  [528, [43, 'Označení dodávky'], [192, 'Množství'], [277, 'J.cena'], [313, 'Sleva'], [378, 'Cena %DPH'], [472, 'DPH'], [514, 'Kč Celkem']],
];
const ENERGIE = [
  ...ZAHLAVI,
  [505, [43, 'Fakturujeme Vám za přenechání elektrické energie a za spotřebu vody za období 03/2099']],
  [489, [43, 'přenechání elektřiny'], [206, '1 000'], [227, 'kwh'], [282, '6,500'], [364, '6 500,00'], [411, '21%'], [460, '1 365,00'], [520, '7 865,00']],
  [478, [43, 'pronájem, správu a technickou obsluhu'], [220, '1'], [272, '2 000,00'], [368, '2 000,00'], [411, '21%'], [467, '420,00'], [524, '2 420,00']],
  [467, [43, 'el. zařízení']],
  [457, [43, 'říční voda'], [212, '100'], [227, 'm3'], [278, '12,000'], [368, '1 200,00'], [411, '12%'], [467, '144,00'], [524, '1 344,00']],
  [445, [43, 'pronájem rozvodů vody a služby za'], [220, '1'], [278, '150,00'], [374, '150,00'], [411, '21%'], [471, '31,50'], [530, '181,50']],
  [434, [43, 'odběrné místo']],
  [424, [43, 'teplo'], [216, '5'], [227, 'GJ'], [278, '600,00'], [368, '3 000,00'], [411, '21%'], [467, '630,00'], [524, '3 630,00']],
  [398, [43, 'Součet položek'], [364, '12 850,00'], [460, '2 590,50'], [520, '15 440,50']],
  [388, [43, 'Zaokrouhlení'], [536, '0,50']],
  [372, [43, 'CELKEM K ÚHRADĚ'], [509, '15 441,00']],
  [178, [150, 'Rekapitulace DPH v Kč:'], [332, 'Základ v Kč'], [380, 'Sazba'], [433, 'DPH v Kč'], [480, 'Celkem s DPH v Kč']],
  [155, [347, '1 200,00'], [389, '12%'], [445, '144,00'], [524, '1 344,00']],
];

over('čísla', [cislo('12 345,67'), cislo('-0,38'), cislo('1 000'), cislo('kwh'), cislo('')], [12345.67, -0.38, 1000, null, null]);
over('druh položky', ['přenechání elektřiny', 'pronájem, správu a technickou obsluhu el. zařízení', 'říční voda', 'pronájem rozvodů vody a služby za odběrné místo', 'teplo', 'nájem nebytových prostor']
  .map((n) => druhPolozky(n)), ['elektrina', 'elektrina_sprava', 'voda', 'voda_sprava', 'teplo', 'ostatni']);

// pdf.js dává kousky v libovolném pořadí a y se u kousků jednoho řádku liší o zlomky
const zamichane = radky(ENERGIE).map((x, i) => ({ ...x, y: x.y + ((i % 3) - 1) * 0.6 })).reverse();
const f = ctiFakturu(radkyZTextu(zamichane));
over('hlavička faktury', [f.cislo, f.dodavatel, f.ic_dodavatele, f.vystaveno, f.splatnost, f.plneni, f.obdobi, f.energie],
  ['2099001', 'Dodavatel Test s.r.o.', '12345678', '2099-04-05', '2099-04-19', '2099-03-31', '2099-03-01', true]);
over('položky (víceřádkové názvy spojené)', f.polozky.map((p) => [p.nazev, p.mnozstvi, p.jednotka, p.cena_j, p.zaklad, p.sazba, p.dph, p.celkem, p.druh]), [
  ['přenechání elektřiny', 1000, 'kWh', 6.5, 6500, 21, 1365, 7865, 'elektrina'],
  ['pronájem, správu a technickou obsluhu el. zařízení', 1, null, 2000, 2000, 21, 420, 2420, 'elektrina_sprava'],
  ['říční voda', 100, 'm³', 12, 1200, 12, 144, 1344, 'voda'],
  ['pronájem rozvodů vody a služby za odběrné místo', 1, null, 150, 150, 21, 31.5, 181.5, 'voda_sprava'],
  ['teplo', 5, 'GJ', 600, 3000, 21, 630, 3630, 'teplo'],
]);
over('součty a k úhradě', [f.zaklad_kc, f.dph_kc, f.celkem_kc, f.zaokrouhleni_kc, f.k_uhrade_kc], [12850, 2590.5, 15440.5, 0.5, 15441]);
over('souhrn podle druhů', f.souhrn, { elektrina_kwh: 1000, elektrina_kc: 6500, elektrina_sprava_kc: 2000, voda_m3: 100, voda_kc: 1200, voda_sprava_kc: 150,
  teplo_gj: 5, teplo_kc: 3000, ostatni_kc: null });
over('kontrola celé faktury', kontrolaFaktury(f), []);

// chybějící řádek položky → kontrola to pozná (nic se nezapíše napůl)
const bezVody = ctiFakturu(radkyZTextu(radky(ENERGIE.filter(([y]) => y !== 457))));
over('neúplná faktura neprojde kontrolou', kontrolaFaktury(bezVody), ['základ položek 11650 ≠ 12850', 'celkem položek 14096.5 ≠ 15440.5']);
// nájem: není za energie
const najem = ctiFakturu(radkyZTextu(radky([...ZAHLAVI.map((r) => (r[0] === 801 ? [801, [28, 'Dodavatel Test s.r.o.'], [332, 'FAKTURA - DAŇOVÝ DOKLAD č. 2099002']] : r)),
  [505, [43, 'Fakturujeme Vám nájemné za období 04/2099']],
  [489, [43, 'nájem nebytových prostor'], [220, '1'], [272, '30 000,00'], [364, '30 000,00'], [411, '21%'], [460, '6 300,00'], [520, '36 300,00']],
  [398, [43, 'Součet položek'], [364, '30 000,00'], [460, '6 300,00'], [520, '36 300,00']],
  [372, [43, 'CELKEM K ÚHRADĚ'], [509, '36 300,00']]])));
over('nájem se pozná (není za energie)', [najem.cislo, najem.energie, najem.obdobi, najem.souhrn.ostatni_kc, kontrolaFaktury(najem)], ['2099002', false, '2099-04-01', 30000, []]);

// Jednorázové vyrovnání (vyúčtování tepla za loňský rok, přeplatek elektřiny) není spotřeba toho měsíce
over('vyrovnání za minulé období patří do ostatních', ['vyúčtování tepla za rok 2098', 'přeplatek elektřiny za rok 2098', 'teplo'].map((n) => druhPolozky(n)), ['ostatni', 'ostatni', 'teplo']);
const sVyrovnanim = ctiFakturu(radkyZTextu(radky([...ENERGIE.filter(([y]) => y !== 398 && y !== 372 && y !== 388),
  [412, [43, 'vyúčtování tepla za rok 2098'], [220, '1'], [272, '800,00'], [374, '800,00'], [411, '21%'], [471, '168,00'], [530, '968,00']],
  [398, [43, 'Součet položek'], [364, '13 650,00'], [460, '2 758,50'], [520, '16 408,50']], [372, [43, 'CELKEM K ÚHRADĚ'], [509, '16 408,50']]])));
over('teplo za měsíc je jen GJ, vyrovnání zvlášť', [sVyrovnanim.souhrn.teplo_gj, sVyrovnanim.souhrn.teplo_kc, sVyrovnanim.souhrn.ostatni_kc, kontrolaFaktury(sVyrovnanim)], [5, 3000, 800, []]);

for (const c of chyby) console.log(c);
console.log(`Testy vyúčtování: ${ok} v pořádku, ${chyby.length} chyb.`);
if (chyby.length) process.exitCode = 1;
