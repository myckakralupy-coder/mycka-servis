// Vymyšlená data pro ukázku obrazovky Náklady (bez připojení k databázi). V ostré appce se nenačítá.
import { pridejDny } from './logika.js';
import { VYCHOZI_SPOTREBA, dalsiMesic } from './spotreba.js';
import { klicDokladu } from './naklady.js';

/** Půl roku faktur, plateb, burzy a teplot k ukázkovému vyúčtování energií (st.vyuctovani). */
export function ukazkaNakladu(st, dnes) {
  let n = 0;
  const id = () => { n += 1; return `ukazka-${n}`; };
  const dodavatele = [['11111118', 'Pronajímatel (ukázka)', 'najem', true], ['22222226', 'Odpady (ukázka)', 'odpady', true], ['33333334', 'Chemie (ukázka)', 'chemie'], ['44444442', 'Internet (ukázka)', 'sluzby', true], ['55555550', 'Servis (ukázka)', 'servis'], ['66666668', 'Správa myčky (ukázka)', 'lide', true], ['77777776', 'Firma Vzorová (ukázka)', 'lide', true], ['platba:ukazka', 'Fix na účet (ukázka)', 'lide']]
    .map(([klic, nazev, kategorie, pravidelne = false], i) => ({ klic, nazev, kategorie, pravidelne, ucty: [`10000${i}/0100`], hledat: [], poznamka: null }));
  const faktury = [];
  const pohyby = [];
  const dochazka = [];
  const faktura = (dodavatel, cislo, obdobi, zaklad, o = {}) => {
    const sazba = o.sazba ?? 21;
    const vystaveno = pridejDny(dalsiMesic(obdobi), o.den ?? 3);
    if (vystaveno > dnes) return;
    const celkem = Math.round(zaklad * (100 + sazba)) / 100;
    const d = dodavatele.find((x) => x.klic === dodavatel);
    const f = { id: id(), doklad: klicDokladu(dodavatel, cislo), dodavatel, dodavatel_nazev: d.nazev, druh: 'faktura', kategorie: o.kategorie || null, cislo, vs: cislo.replace(/\D/g, ''), ucet: d.ucty[0], vystaveno, splatnost: pridejDny(vystaveno, 14), plneni: vystaveno, obdobi, mesicu: 1, mena: 'CZK', kurz: 1,
      zaklad, dph: Math.round((celkem - zaklad) * 100) / 100, celkem, k_uhrade: celkem, zaplaceno: false, preneseni: false, sazby: [], polozky: o.polozky || [], stav: o.stav || 'ok', chyby: o.chyby || [], upozorneni: [], soubor: null, odkaz: null, email_id: null, prijato: `${vystaveno}T08:00:00Z`, zdroj: 'import', rucne: false, poznamka: 'Vymyšlená faktura pro ukázku.' };
    faktury.push(f);
    if (!o.nezaplaceno && pridejDny(vystaveno, 7) <= dnes) for (let i = 0; i < (o.plateb || 1); i += 1) pohyby.push({ id: 900000 + pohyby.length, datum: pridejDny(vystaveno, 5 + i), castka: -celkem, typ: 'Okamžitá odchozí platba', protiucet: f.ucet, vs: f.vs, nazev_protiuctu: d.nazev });
  };
  const mesice = [];
  for (let m = `${dnes.slice(0, 7)}-01`, i = 0; i < 6; i += 1) { m = `${pridejDny(m, -1).slice(0, 7)}-01`; mesice.unshift(m); }
  mesice.forEach((m, i) => {
    const c = m.slice(2, 7).replace('-', '');
    faktura('11111118', `N${c}1`, m, 30000, { den: -28 });
    const e = st.vyuctovani.find((v) => v.obdobi === m);
    const zaklad = e ? Number(e.zaklad_kc) || ['elektrina_kc', 'elektrina_sprava_kc', 'voda_kc', 'voda_sprava_kc', 'teplo_kc'].reduce((a, k) => a + (Number(e[k]) || 0), 0) : 0;
    if (zaklad) faktura('11111118', `E${c}2`, m, Math.round(zaklad), { kategorie: 'energie', den: 12 });
    faktura('22222226', `O${c}3`, m, 2100, { plateb: i === 4 ? 2 : 1 });
    faktura('44444442', `I${c}4`, m, 2500);
    faktura('66666668', `S${c}6`, m, 27000 + i * 1500, { sazba: 0 });
    // Lidé: hodiny v docházce a k nim faktury (předposlední měsíc je faktura vyšší, ať je v ukázce vidět nález)
    const hodin = { 'u-spravce': 60 + i * 6, 'u-zam1': 70 + i * 4, 'u-zam2': 32 + i * 2 };
    for (const [osoba_id, h] of Object.entries(hodin)) {
      for (let zbyva = h, den = 2; zbyva > 0 && den < 28; den += 1, zbyva -= 8) { const d = `${m.slice(0, 8)}${String(den).padStart(2, '0')}`; dochazka.push({ osoba_id, den: d, prichod: `${d}T07:00:00Z`, odchod: new Date(Date.parse(`${d}T07:00:00Z`) + Math.min(8, zbyva) * 36e5).toISOString() }); }
    }
    faktura('77777776', `V${c}8`, m, hodin['u-zam1'] * 180 - 1000 + (i === 4 ? 2700 : 0), { sazba: 0 });
    const platba = pridejDny(dalsiMesic(m), 9);
    if (platba <= dnes) pohyby.push({ id: 910000 + i, datum: platba, castka: -1000, typ: 'Okamžitá odchozí platba', protiucet: '100007/0100', vs: null, nazev_protiuctu: null });
    if (i % 2 === 0) faktura('33333334', `C${c}5`, m, i === 4 ? 31000 : 18000, { polozky: [{ nazev: 'Aktivní pěna 25 kg', mnozstvi: 10, jednotka: 'ks', cena_j: i === 4 ? 1450 : 1200, zaklad: i === 4 ? 14500 : 12000, sazba: 21 }] });
    if (i === 3) faktura('55555550', `R${c}7`, m, 9800, { nezaplaceno: true });
  });
  if (faktury.length) Object.assign(faktury[faktury.length - 1], { stav: 'kontrola', chyby: ['chybí datum splatnosti'], splatnost: null });
  pohyby.push({ id: 999001, datum: pridejDny(dnes, -9), castka: -1290, typ: 'Platba kartou', protiucet: null, vs: '7790', komentar: 'Nákup: OBCHOD UKÁZKA, Praha, CZ' });
  const trhDny = [];
  for (let d = pridejDny(dnes, -420), i = 0; d <= dnes; d = pridejDny(d, 1), i += 1) {
    const leto = Math.cos((2 * Math.PI * (Number(d.slice(5, 7)) * 30 + Number(d.slice(8, 10)) - 220)) / 365);
    trhDny.push({ den: d, spot_kc: Math.round(2600 + 900 * (1 - leto) + 350 * Math.sin(i / 3)), kurz: 24.5, teploty: Array.from({ length: 24 }, (_, h) => Math.round((9.5 + 10 * leto + 3 * Math.sin(((h - 9) * Math.PI) / 12) + 2 * Math.sin(i / 4)) * 10) / 10) });
  }
  const cena = (klic, nazev, hodnota, jednotka, plati_od = '2024-01-01') => ({ klic, nazev, hodnota, jednotka, plati_od, zdroj: 'ukázka', odkaz: null, poznamka: null });
  const od = mesice[0].slice(0, 7);
  return { nastaveniLidi: { lide: {
    'u-spravce': [{ od, zpusob: 'faktura', dodavatel: '66666668', fix: 12000, ucet: 0, ucetDodavatel: null, popis: 'správa' }],
    'u-zam1': [{ od, zpusob: 'faktura', dodavatel: '77777776', fix: -1000, ucet: 1000, ucetDodavatel: 'platba:ukazka', popis: null }],
    'u-zam2': [{ od, zpusob: 'hotove' }] }, sazby: {} }, n049: {
    dodavatele, faktury, pohyby, dochazka, trhDny, radky: VYCHOZI_SPOTREBA.map((x) => ({ ...x })), zarazeni: [], nalezy: [], trhStav: null, ucet: { historie_od: pridejDny(dnes, -400), stazeno_do: dnes },
    bouda: [[-70, 5200], [-35, 5640], [-2, 6210]].map(([k, stav]) => ({ id: id(), datum: pridejDny(dnes, k), stav, poznamka: null, zapsal: null })),
    ceny: [cena('teplo_primar', 'Teplo z parovodu (primár)', 650, 'Kč/GJ'), cena('voda_ricni', 'Odběr vody z řeky', 5.2, 'Kč/m³'), cena('el_silova', 'Silová elektřina pro firmu (fixace)', 3, 'Kč/kWh'), cena('el_distribuce', 'Distribuce nízké napětí', 2.26, 'Kč/kWh'),
      cena('el_sluzby', 'Systémové služby', 0.16, 'Kč/kWh'), cena('el_dan', 'Daň z elektřiny', 0.03, 'Kč/kWh'), cena('el_jistic', 'Jistič', 909, 'Kč/měsíc'), cena('el_odberne_misto', 'Odběrné místo', 112, 'Kč/měsíc'), cena('el_prirazka', 'Obvyklá přirážka k burze', 1.3, 'Kč/kWh')],
  } };
}
