// Model spotřeby a srovnání s trhem (Michal 15. 12. 2026): vzorce a proměnné, počasí, kolik by myčka měla spotřebovat,
// faktury proti modelu i trhu, nálezy (js/spotreba.js, js/naklady.js) a denní funkce trh přes Deno. Čísla jsou vymyšlená.
// Použití: node test/test_spotreba.mjs
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { pridejDny, prehledEnergii } from '../js/logika.js';
import {
  spocitejVzorec, ctiPromenne, promennaNebo, hodinTmy, chladDne, vysavaceKc, zimniDny, zakladyObdobi, spocitejSpotrebu, srovnaniSpotreby, srovnaniTrhu, cenaKDni, nalezyEnergii,
  hledejTopeni, dopocitejHodnotu, vykonTopeni, bilanceTeple, chybeloTepla, hledejMrazoveTeplo, meridlaProtiModelu, ztrataTrubky, vodaNaDen, boudaZmereno, dalsiMesic, VYCHOZI_SPOTREBA, ZAKLADY, JEDNOTKY, SKUPINY_SPOTREBY, ZDROJE_HODNOT,
} from '../js/spotreba.js';
import { vyhodnotNaklady, nalezyCeniku } from '../js/naklady.js';

let ok = 0;
const chyby = [];
const over = (popis, je, ma) => {
  const [a, b] = [JSON.stringify(je), JSON.stringify(ma)];
  if (a === b) ok += 1; else chyby.push(`✗ ${popis}\n   je:     ${a}\n   má být: ${b}`);
};
const blizko = (popis, je, ma, tol = 0.02) => { if (Math.abs(je - ma) <= Math.abs(ma) * tol) ok += 1; else chyby.push(`✗ ${popis}: je ${je}, má být kolem ${ma}`); };
const chybaZ = (fn) => { try { fn(); return null; } catch (e) { return e.message; } };

// ---------- Vzorce ----------
const prom = { a: 10, b: 4 };
const cti = (x) => { if (!(x in prom)) throw new Error(`Proměnná „${x}“ není zadaná.`); return prom[x]; };
over('vzorce', ['2+3*4', '(2+3)*4', 'a * b / 100', '-a + 0,5', '10 - 2 - 3', '2 × 3', 'a/(b-2)'].map((v) => spocitejVzorec(v, cti)), [14, 20, 0.4, -9.5, 5, 6, 5]);
over('rozbité vzorce řeknou proč', ['2 +', '(1+2', 'c * 2', '1/0', '2 $ 3', 'alert(1)'].map((v) => chybaZ(() => spocitejVzorec(v, cti))),
  ['Vzorec není dopsaný.', 'Ve vzorci chybí pravá závorka.', 'Proměnná „c“ není zadaná.', 'Vzorec dělí nulou.', 'Ve vzorci nerozumím „$“.', 'Proměnná „alert“ není zadaná.']);
const radkyP = [{ klic: 'x', typ: 'promenna', hodnota: 2 }, { klic: 'y', typ: 'promenna', vzorec: 'x * 3' }, { klic: 'm', typ: 'promenna', mesice: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] }, { klic: 'k1', typ: 'promenna', vzorec: 'k2' }, { klic: 'k2', typ: 'promenna', vzorec: 'k1' }, { klic: 'nic', typ: 'promenna', nazev: 'Nic' }];
over('proměnná z vzorce a po měsících', [ctiPromenne(radkyP, 1)('y'), ctiPromenne(radkyP, 7)('m')], [6, 7]);
over('kruh a prázdná hodnota', ['k1', 'nic'].map((x) => chybaZ(() => ctiPromenne(radkyP)(x))), ['Proměnná „k1“ se odkazuje sama na sebe.', 'Proměnná „Nic“ nemá hodnotu.']);
over('výchozí číslo, když proměnná chybí', promennaNebo(radkyP, 'neni', 5), 5);

// ---------- Počasí, tma, zimní provoz, vysavače ----------
over('tma: v prosinci přes 15 hodin, v červnu kolem 7,5', [hodinTmy('2099-12-21') > 15.5, hodinTmy('2099-06-21') < 8, Math.round(hodinTmy('2099-03-20'))], [true, true, 12]);
const den = (...t) => Array.from({ length: 24 }, (_, i) => t[i % t.length]);
over('hodiny a stupňohodiny pod prahem', (({ hodin, stupnu }) => [hodin, stupnu])(chladDne('2099-01-01', den(0, 4), 2)), [12, 24]);
over('bez teplot odhad: v lednu víc chladu než v dubnu, v červenci nic', [chladDne('2099-01-10', null, 2).hodin > 12, chladDne('2099-04-10', null, 2).hodin < 6, chladDne('2099-07-10', null, 2).hodin < 0.1], [true, true, true]);
const zimni = zimniDny([{ nazev: 'Zapnout zimní provoz', datum: '2099-10-09' }, { nazev: 'Vypnout zimní provoz', datum: '2100-04-02' }, { nazev: 'Čištěný filtr zimní provoz', datum: '2099-07-01' }]);
over('zimní provoz podle záznamů servisu', ['2099-10-08', '2099-10-09', '2100-01-15', '2100-04-03', '2100-08-01'].map(zimni), [false, true, true, false, false]);
over('tržba vysavačů z výčetky', [vysavaceKc({ vysavace: { 10: { pocet: '100+20' }, 20: { pocet: '10' } }, pocitadla: { vysavace_karty: '500' } }), vysavaceKc({})], [1900, null]);

// ---------- Výchozí model ----------
over('výchozí řádky: klíče jednou, známé skupiny, jednotky, základy a zdroje', [new Set(VYCHOZI_SPOTREBA.map((r) => r.klic)).size === VYCHOZI_SPOTREBA.length, VYCHOZI_SPOTREBA.every((r) => /^[a-z][a-z0-9_]{1,40}$/.test(r.klic)),
  VYCHOZI_SPOTREBA.every((r) => SKUPINY_SPOTREBY.some((s) => s.id === r.skupina) && ZDROJE_HODNOT[r.zdroj]), VYCHOZI_SPOTREBA.filter((r) => r.typ === 'spotrebic').every((r) => ZAKLADY[r.podle] && JEDNOTKY[r.medium][r.jednotka])], [true, true, true, true]);
over('podíly programů dají 100 %', VYCHOZI_SPOTREBA.filter((r) => r.skupina === 'programy').reduce((a, r) => a + r.podil, 0), 100);
const trh = new Map();
for (let d = '2099-01-01'; d < '2100-01-01'; d = pridejDny(d, 1)) trh.set(d, { teploty: den(Number(d.slice(5, 7)) <= 2 || d >= '2099-11-01' ? -3 : 15), spot_kc: 3000 });
const z = zakladyObdobi({ od: '2099-06-01', do_: '2099-07-01', mth: 500, boxy: { 1: 100, 2: 400 }, vysavacHodin: 80, trh, zimni, nabitiTydne: 2 });
const m6 = spocitejSpotrebu(VYCHOZI_SPOTREBA, z);
over('letní měsíc bez chyb', m6.chyby, []);
blizko('voda z pistolí: 500 h × 11 l/min × 85 %', m6.druhy.litr, 280.5);
blizko('teplá voda 45 %, osmóza 12 %', m6.druhy.tepla / m6.druhy.litr + m6.druhy.osmoza / m6.druhy.litr, 0.57);
blizko('voda celkem i s osmózou a regenerací', m6.voda, 309, 0.02);
blizko('v létě je teplo ohřev vody a ztráty trubky z kotelny', m6.teplo, 17.46, 0.01);
blizko('trubka z kotelny: 100 m × 0,25 W × (46 − 17,5) °C za 30 dní', m6.polozky.find((p) => p.klic === 'ztraty_tepla').mnozstvi, 1.847, 0.01);
over('v létě neběží topení ani zimní okruh', m6.polozky.filter((p) => ['zima_voda', 'zima_cerpadlo', 'topitka', 'podlaha'].includes(p.klic)).map((p) => p.mnozstvi), [0, 0, 0, 0]);
const m1 = spocitejSpotrebu(VYCHOZI_SPOTREBA, zakladyObdobi({ od: '2099-01-01', do_: '2099-02-01', mth: 500, vysavacHodin: 80, trh, zimni, nabitiTydne: 2 }));
over('v mrazu běží zimní okruh, podlaha i topítka', ['zima_voda', 'zima_cerpadlo', 'podlaha', 'topitka'].map((k) => Math.round(m1.polozky.find((p) => p.klic === k).mnozstvi * 10) / 10), [7.4, 409.2, 42.9, 260.4]);
const sBoxem = spocitejSpotrebu([{ klic: 'b', typ: 'spotrebic', nazev: 'Jen box 2', medium: 'elektrina', hodnota: 1, jednotka: 'kW', podle: 'mth', boxy: [2] }, { klic: 'h', typ: 'spotrebic', nazev: 'Kilowatty na den', medium: 'elektrina', hodnota: 1, jednotka: 'kW', podle: 'den' },
  { klic: 'v', typ: 'spotrebic', nazev: 'Vypnutý', medium: 'elektrina', hodnota: 9, jednotka: 'kW', podle: 'hodina', aktivni: false }, { klic: 'n', typ: 'spotrebic', nazev: 'Od srpna', medium: 'elektrina', hodnota: 9, jednotka: 'kW', podle: 'hodina', plati_od: '2099-08-01' }], z);
over('jen vybrané boxy, nesmyslná jednotka hlásí chybu, vypnuté a budoucí se nepočítají', [sBoxem.elektrina, sBoxem.chyby.map((c) => c.chyba)], [400, ['kW se musí násobit hodinami.']]);

// ---------- Faktury proti modelu ----------
const mesice12 = Array.from({ length: 11 }, (_, i) => `2099-${String(i + 1).padStart(2, '0')}-01`);
const odecty = [...mesice12, '2099-12-01'].flatMap((d, i) => [1, 2, 3, 4, 5].map((b) => ({ misto_id: `box${b}`, datum: d, mth: 1000 + i * 100 })));   // 500 h měsíčně
const modelMesice = Object.fromEntries(mesice12.map((od) => [od, spocitejSpotrebu(VYCHOZI_SPOTREBA, zakladyObdobi({ od, do_: dalsiMesic(od), mth: 500, vysavacHodin: 100, trh, zimni: zimniDny(), nabitiTydne: 1.9 }))]));
const faktura = (od, navic = {}, cena = {}) => { const m = modelMesice[od]; const kwh = m.elektrina + (navic.kwh || 0); const m3 = m.voda + (navic.m3 || 0); const gj = m.teplo + (navic.gj || 0);
  return { cislo: od, obdobi: od, elektrina_kwh: kwh, elektrina_kc: kwh * (cena.el ?? 4.2), elektrina_sprava_kc: kwh * 1.8, voda_m3: m3, voda_kc: m3 * 13, teplo_gj: gj, teplo_kc: gj * (cena.teplo ?? 600) }; };
const chladne = mesice12.filter((od) => od < '2099-03' || od >= '2099-11');
const vyuct = mesice12.map((od) => faktura(od, od === '2099-06-01' ? { kwh: modelMesice[od].elektrina * 0.6, m3: modelMesice[od].voda * 0.6, gj: modelMesice[od].teplo * 0.6 } : chladne.includes(od) ? { kwh: 3 * 24 * 30 } : {}, od === '2099-11-01' ? { el: 5.2, teplo: 700 } : {}));
const vycetky = mesice12.map((od) => ({ rok: 2099, mesic: Number(od.slice(5, 7)), vstup: { vysavace: { 10: { pocet: '2000' } } } }));
const ceny = [['teplo_primar', '2099-01-01', 650], ['voda_ricni', '2099-01-01', 5], ['el_silova', '2099-01-01', 3], ['el_distribuce', '2099-01-01', 2.2], ['el_sluzby', '2099-01-01', 0.2], ['el_dan', '2099-01-01', 0.03], ['el_jistic', '2099-01-01', 900], ['el_odberne_misto', '2099-01-01', 100], ['el_prirazka', '2099-01-01', 1.3]]
  .map(([klic, plati_od, hodnota]) => ({ klic, plati_od, hodnota }));
over('cena platná ke dni', [cenaKDni([...ceny, { klic: 'teplo_primar', plati_od: '2099-11-01', hodnota: 700 }], 'teplo_primar', '2099-10-31'), cenaKDni([...ceny, { klic: 'teplo_primar', plati_od: '2099-11-01', hodnota: 700 }], 'teplo_primar', '2099-11-01'), cenaKDni(ceny, 'neni', '2099-01-01')], [650, 700, null]);
const prehled = prehledEnergii(vyuct, { odecty });
const sp = srovnaniSpotreby(prehled, { radky: VYCHOZI_SPOTREBA, odecty, vstupy: Object.fromEntries(vycetky.map((v) => [`2099-${String(v.mesic).padStart(2, '0')}`, v.vstup])), trh });
over('když faktura odpovídá provozu, nic nehlásí', ['2099-04-01', '2099-08-01'].map((od) => Object.values(sp.find((m) => m.obdobi === od).media).map((x) => x.uroven)), [[null, null, null], [null, null, null]]);
blizko('3 kW navíc pořád se poznají jako 3 kW', sp.find((m) => m.obdobi === '2099-11-01').prikonNavic, 3, 0.02);
const topeni = hledejTopeni(sp);
over('topení navíc se pozná podle chladu', [Boolean(topeni), topeni.vysvetli > 0.95, Math.round(topeni.kw), topeni.stale < 0.05], [true, true, 3, true]);
const tr = srovnaniTrhu(prehled, { trh, ceny, radky: VYCHOZI_SPOTREBA });
const li = tr[tr.length - 1];
over('trh: přirážka k burze, vlastní přípojka, teplo', [li.spot, Math.round(li.prirazka * 100) / 100, li.pripojka > 5.4 && li.pripojka < 5.8, Math.round(li.protiTeplu * 1000) / 1000], [3, 2.2, true, 0.077]);
const nalezy = nalezyEnergii(sp, tr, { radky: VYCHOZI_SPOTREBA });
const ma = (klic) => nalezy.find((n) => n.klic === klic)?.uroven || null;
over('nálezy', ['naraz:2099-06', 'spotreba-elektrina:2099-11', 'topeni:2099-11', 'prirazka:2099-11', 'pripojka:2099-11', 'teplo:2099-11', 'prirazka:2099-04', 'spotreba-voda:2099-04'].map(ma), ['cervena', 'cervena', 'cervena', 'cervena', 'oranzova', 'oranzova', null, null]);
over('měsíc, kde je víc všeho, se nehlásí ještě po jednotlivých médiích', ma('spotreba-voda:2099-06'), null);
over('trh zlevnil, pronajímatel ne', nalezyEnergii([], srovnaniTrhu([{ obdobi: '2099-10-01', ceny: { teplo: 600 }, gj: 10 }, { obdobi: '2099-11-01', ceny: { teplo: 600 }, gj: 10 }], { ceny: [{ klic: 'teplo_primar', plati_od: '2099-01-01', hodnota: 650 }, { klic: 'teplo_primar', plati_od: '2099-11-01', hodnota: 620 }] })).map((n) => [n.klic, n.kc]), [['teplo-nezlevnilo:2099-11', 300]]);
blizko('dopočet hodnoty podle faktur: podlahovka sedí', dopocitejHodnotu('podlaha', VYCHOZI_SPOTREBA, sp).hodnota, 16, 0.01);
const bezPodlahy = VYCHOZI_SPOTREBA.map((r) => (r.klic === 'podlaha' ? { ...r, hodnota: 5 } : r));
blizko('… a opraví i špatný odhad', dopocitejHodnotu('podlaha', bezPodlahy, srovnaniSpotreby(prehled, { radky: bezPodlahy, odecty, trh })).hodnota, 16, 0.01);

// ---------- Utíká teplá voda, studená, nebo jen teplo? ----------
const bilance = (navic) => bilanceTeple(srovnaniSpotreby(prehledEnergii([faktura('2099-04-01', navic)], { odecty }), { radky: VYCHOZI_SPOTREBA, odecty, trh })[0]);
const naM3 = bilance({}).gjNaM3;
blizko('teplo na m³ teplé vody: (46 − 9,5) °C při 98 %', naM3, 0.1559, 0.005);
over('kam se to ztrácí', [{}, { m3: 100, gj: 100 * naM3 }, { m3: 100 }, { gj: 17 }, { m3: 120, gj: 120 * 0.41 * naM3 }, { m3: -80, gj: -6 }, { gj: -6 }].map((x) => bilance(x).zaver), ['sedi', 'tepla', 'studena', 'teplo', 'vse', 'min', 'chladna']);
blizko('uniklá teplá voda stojí vodu i ohřev', bilance({ m3: 100, gj: 100 * naM3 }).kc, 100 * (13 + naM3 * 600), 0.01);
const ztrata = nalezyEnergii(srovnaniSpotreby(prehledEnergii([faktura('2099-04-01', { gj: 17 })], { odecty }), { radky: VYCHOZI_SPOTREBA, odecty, trh }), [], {}).find((n) => n.klic === 'spotreba-teplo:2099-04');
over('teplo bez vody: nález řekne, že do kanálu neodteklo', [ztrata.uroven, /Jako uniklá teplá voda by to bylo 109 m³, vody ale navíc není/.test(ztrata.text)], ['cervena', true]);
const dva = srovnaniSpotreby(prehledEnergii([faktura('2099-04-01', { gj: -7 }), faktura('2099-05-01', { gj: 17 })], { odecty }), { radky: VYCHOZI_SPOTREBA, odecty, trh });
over('když o měsíc dřív teplo chybělo, připomene posunutý odečet', [Math.round(chybeloTepla(dva[1], dva)), chybeloTepla(dva[0], dva), /O měsíc dřív ale 7 GJ chybělo/.test(nalezyEnergii(dva, [], {}).find((n) => n.klic === 'spotreba-teplo:2099-05').text)], [7, 0, true]);
const mrzne = mesice12.map((od) => faktura(od, chladne.includes(od) ? { gj: 20 * 0.0036 * 24 * (od.slice(5, 7) === '02' ? 28 : od.slice(5, 7) === '11' ? 30 : 31) } : {}));
const mraz = hledejMrazoveTeplo(srovnaniSpotreby(prehledEnergii(mrzne, { odecty }), { radky: VYCHOZI_SPOTREBA, odecty, trh }));
over('teplo navíc v mrazu: kolik kW by muselo něco brát (i s 16 kW podlahovky z modelu)', [mraz.prah, Math.round(mraz.kw), mraz.vysvetli > 0.98, mraz.hodin], [0, 36, true, 720]);
over('když teplo sedí, nic v mrazu nehledá navíc proti podlahovce', Math.round(hledejMrazoveTeplo(sp).kw), 16);
blizko('trubka z kotelny: o kolik vychladne → W na metr a °C', ztrataTrubky(10, 52, 50.5, 100, 8), 0.2419, 0.01);
over('bez motohodin se nehádá', bilanceTeple(srovnaniSpotreby(prehledEnergii([faktura('2099-04-01')], {}), { radky: VYCHOZI_SPOTREBA, trh })[0]), null);

// ---------- Elektroměr v boudě, voda na den, odhad běžícího měsíce ----------
const boudaOdecty = [{ datum: '2099-03-30', stav: 1000 }, { datum: '2099-04-02', stav: 1030 }, { datum: '2099-05-01', stav: 1600 }];
over('elektroměr v boudě za měsíc (mezi odečty rovnoměrně)', [Math.round(boudaZmereno(boudaOdecty, '2099-04-01', '2099-05-01')), boudaZmereno(boudaOdecty, '2099-05-01', '2099-06-01')], [580, null]);
const sBoudou = srovnaniSpotreby(prehled, { radky: VYCHOZI_SPOTREBA, odecty, trh, bouda: boudaOdecty }).find((m) => m.obdobi === '2099-04-01');
const denModel = (od, do_, fn) => fn(srovnaniSpotreby([{ obdobi: od, do_, ceny: {} }], { radky: VYCHOZI_SPOTREBA, odecty, trh })[0]);
const vodaJara = denModel('2099-04-10', '2099-06-10', (s) => s.model.voda);
const merky = meridlaProtiModelu({ vodomer: [{ datum: '2099-03-01', stav: 100 }, { datum: '2099-04-10', stav: 400 }, { datum: '2099-06-08', stav: 400 + vodaJara }, { datum: '2099-06-10', stav: 400 + vodaJara * 1.1 }], bouda: boudaOdecty }, { radky: VYCHOZI_SPOTREBA, odecty, trh, trzby: { '2099-04': 1 } });
over('vodoměr proti modelu: úseky aspoň 14 dní od nejnovějšího, tržba měsíce ho neplete', merky.voda.map((x) => [x.od, x.do_, x.dni, Math.round(x.podil * 100)]).slice(0, 1), [['2099-04-10', '2099-06-10', 61, 10]]);
over('elektroměr v boudě proti modelu', merky.bouda.map((x) => [x.od, x.do_, Math.round(x.mereno), x.model > 300]), [['2099-04-02', '2099-05-01', 570, true]]);
over('změřená bouda nahradí odhad', Math.round(sBoudou.model.polozky.filter((p) => p.skupina === 'bouda' && p.medium === 'elektrina').reduce((a, p) => a + p.mnozstvi, 0)), 580);
const nav = { dny: Array.from({ length: 30 }, (_, i) => ({ den: `2099-04-${String(i + 1).padStart(2, '0')}`, aut: i === 9 ? 300 : 100, cely: true })) };
const v = vodaNaDen(sBoudou, VYCHOZI_SPOTREBA, nav);
over('nejvytíženější den podle kamer', [v.nejvic.den, Math.round((v.nejvic.osmoza / v.prumer.osmoza) * 10) / 10], ['2099-04-10', 2.8]);
const vse = vyhodnotNaklady({ vyuctovani: vyuct, odecty, vycetky, trhDny: [...trh].map(([d, x]) => ({ den: d, ...x })), ceny, radky: VYCHOZI_SPOTREBA, dnes: '2099-12-16', dodavatele: [], faktury: [] });
over('odhad měsíce, za který faktura ještě nepřišla', vse.odhady.map((o) => [o.obdobi, o.bezi, o.zaklady.dni, o.celkem > 5000, o.celyMesic > o.celkem]), [['2099-12-01', true, 15, true, true]]);
blizko('výkon podlahovky z průtokoměrů a teplot', vykonTopeni(10, 42, 19), 14.95, 0.001);
const cenikTrhu = [{ klic: 'voda_ricni', nazev: 'Voda z řeky', plati_od: '2098-01-01', hodnota: 5 }, { klic: 'teplo_primar', nazev: 'Teplo', plati_od: '2098-01-01', hodnota: 600 }, { klic: 'teplo_primar', nazev: 'Teplo', plati_od: '2099-01-01', hodnota: 650 }, { klic: 'el_dan', nazev: 'Daň', plati_od: '2098-01-01', hodnota: 0.03 }];
over('loňský ceník trhu: do 20. ledna ticho, pak jednou za rok řekne, co chybí', [nalezyCeniku(cenikTrhu, '2099-01-19').length, ...nalezyCeniku(cenikTrhu, '2099-02-03').map((n) => [n.klic, n.uroven, n.text.includes('Voda z řeky. '), n.text.includes('Teplo')])], [0, ['cenik:2099', 'oranzova', true, false]]);
over('cena, která platí až od budoucna, se jako letošní nepočítá', nalezyCeniku([{ klic: 'x', nazev: 'X', plati_od: '2098-01-01' }, { klic: 'x', nazev: 'X', plati_od: '2099-11-01' }], '2099-03-01').length, 1);
over('prázdná data nespadnou', vyhodnotNaklady({ dnes: '2099-12-16' }).nalezy, []);

// ---------- Denní funkce trh přes Deno ----------
if (spawnSync('deno', ['--version']).status === 0) {
  const d = spawnSync('deno', ['run', '--quiet', '--no-check', '--node-modules-dir=none', '--allow-env', '--allow-read', join(dirname(fileURLToPath(import.meta.url)), 'test_trh_funkce.ts')], { encoding: 'utf8', timeout: 180000 });
  process.stdout.write(d.stdout || '');
  if (d.status !== 0) chyby.push(`✗ funkce trh: ${(d.stdout + d.stderr).slice(-800)}`);
} else console.log('(Deno není, funkce trh se nezkoušela)');

for (const c of chyby) console.log(c);
console.log(`Testy spotřeby a trhu: ${ok} v pořádku, ${chyby.length} chyb.`);
if (chyby.length) process.exitCode = 1;
