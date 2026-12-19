// Lidé v nákladech (js/lide.js, Michal 15. 12. 2026): hodiny × sazba a fix proti fakturám, samostatným platbám a hotovosti.
// Všechna jména, sazby i částky jsou vymyšlené. Použití: node test/test_lide.mjs
import { rozborFaktur, nakladyPoMesicich, nalezyFaktur, vyhodnotNaklady } from '../js/naklady.js';
import { pravidloOsoby, sazbaDne, sazbaDoHistorie, mesicPrace, dodavateleSLidmi, lidePoMesicich, polozkyLidi, popisVypoctu, nalezyLidi } from '../js/lide.js';

let ok = 0;
const chyby = [];
const over = (popis, je, ma) => {
  const [a, b] = [JSON.stringify(je), JSON.stringify(ma)];
  if (a === b) ok += 1; else chyby.push(`✗ ${popis}\n   je:     ${a}\n   má být: ${b}`);
};
const holy = (s) => String(s).replace(/ /g, ' ');

// ---------- Pravidla, sazby, měsíc práce ----------
const N = { lide: { a: [{ od: '2099-01', zpusob: 'faktura', fix: 5000 }, { od: '2099-04', zpusob: 'faktura', fix: 6000 }] }, sazby: { a: [{ do: '2099-02-28', kc: 100 }, { do: '2099-05-31', kc: 110 }] } };
over('pravidlo podle měsíce', ['2098-12-01', '2099-01-01', '2099-03-01', '2099-04-01', '2099-12-01'].map((m) => pravidloOsoby(N, 'a', m)?.fix ?? null), [null, 5000, 5000, 6000, 6000]);
over('pravidlo neznámého člověka', [pravidloOsoby(N, 'b', '2099-01-01'), pravidloOsoby(null, 'a', '2099-01-01')], [null, null]);
over('sazba v den: starší z historie, jinak dnešní', ['2099-02-28', '2099-03-01', '2099-05-31', '2099-06-01'].map((d) => sazbaDne(N.sazby.a, 120, d)), [100, 110, 110, 120]);
over('sazba neznámá', sazbaDne(null, null, '2099-01-01'), null);
over('změna sazby: stará platila do konce minulého měsíce', sazbaDoHistorie({ lide: N.lide }, 'a', 120, '2099-07-15').sazby, { a: [{ do: '2099-06-30', kc: 120 }] });
over('druhá změna v měsíci historii nepřepíše', sazbaDoHistorie({ sazby: { a: [{ do: '2099-06-30', kc: 120 }] } }, 'a', 130, '2099-07-20').sazby, { a: [{ do: '2099-06-30', kc: 120 }] });
over('měsíc práce: platí se zpětně', [mesicPrace('2099-07-01', '2099-07-01'), mesicPrace('2099-07-24', '2099-07-01'), mesicPrace('2099-07-31', '2099-07-01'), mesicPrace('2099-07-31'), mesicPrace('2099-01-10'), mesicPrace(null, '2099-05-01')],
  ['2099-06-01', '2099-06-01', '2099-07-01', '2099-07-01', '2098-12-01', '2099-05-01']);

// ---------- Měsíc tří lidí ----------
const osoby = [{ id: 'aaaaaaaa-1', jmeno: 'Alena' }, { id: 'bbbbbbbb-1', jmeno: 'Bořek' }, { id: 'cccccccc-1', jmeno: 'Cyril' }];
const sazby = [{ osoba_id: 'aaaaaaaa-1', sazba_kc_h: 200 }, { osoba_id: 'bbbbbbbb-1', sazba_kc_h: 200 }, { osoba_id: 'cccccccc-1', sazba_kc_h: 150 }];
const smena = (osoba_id, den, hodin) => ({ osoba_id, den, prichod: `${den}T06:00:00Z`, odchod: new Date(Date.parse(`${den}T06:00:00Z`) + hodin * 36e5).toISOString() });
const mesice = ['2099-05', '2099-06', '2099-07', '2099-08', '2099-09'];
const dochazka = mesice.flatMap((m) => [smena('aaaaaaaa-1', `${m}-03`, 30), smena('aaaaaaaa-1', `${m}-20`, 20), smena('bbbbbbbb-1', `${m}-05`, 40), smena('cccccccc-1', `${m}-06`, 20)]);
const nastaveni = { lide: {
  'aaaaaaaa-1': [{ od: '2099-05', zpusob: 'faktura', dodavatel: 'D1', fix: -1000, ucet: 1000, ucetDodavatel: 'P1' }],
  'bbbbbbbb-1': [{ od: '2099-05', zpusob: 'faktura', dodavatel: 'D2', fix: 5000, popis: 'správa' }],
  'cccccccc-1': [{ od: '2099-05', zpusob: 'hotove' }, { od: '2099-08', zpusob: 'nic' }] } };
const adresar = [['D1', 'Firma Vzorová', ['1/0100']], ['D2', 'Bořek Stavitel', ['2/0100']], ['P1', 'Samostatná platba', ['3/0100']], ['D9', 'Jiná firma', ['9/0100']]].map(([klic, nazev, ucty]) => ({ klic, nazev, kategorie: klic === 'D9' ? 'servis' : 'lide', ucty, hledat: [], pravidelne: klic !== 'D9' }));
const faktura = (id, dodavatel, vystaveno, kc, o = {}) => ({ id, dodavatel, cislo: id, vs: id.replace(/\D/g, ''), ucet: adresar.find((d) => d.klic === dodavatel).ucty[0], vystaveno, splatnost: vystaveno, obdobi: `${vystaveno.slice(0, 7)}-01`, celkem: kc, celkem_kc: kc, zaklad_kc: kc, k_uhrade: kc, mena: 'CZK', kurz: 1, druh: 'faktura', stav: 'ok', mesicu: 1, polozky: [], ...o });
const faktury = [
  faktura('1001', 'D1', '2099-06-05', 9100), faktura('2001', 'D2', '2099-06-03', 13000),     // květen: sedí (Alena o 100 Kč vedle)
  faktura('1002', 'D1', '2099-07-04', 10000), faktura('2002', 'D2', '2099-07-03', 16200),    // červen: Alena bez odečtu, Bořek víc
  faktura('1003', 'D1', '2099-08-05', 7000),                                                // červenec: Alena míň, Bořkova faktura chybí
  faktura('9001', 'D9', '2099-07-05', 2500),
];
const pohyb = (id, datum, kc, protiucet, vs = null) => ({ id, datum, castka: -kc, protiucet, vs, typ: 'Platba převodem' });
const pohyby = [pohyb(1, '2099-06-10', 1000, '3/0100'), pohyb(2, '2099-07-10', 1000, '3/0100'), pohyb(3, '2099-06-09', 9100, '1/0100', '1001')];
const hotovost = [{ id: 'h1', rok: 2099, mesic: 5, druh: 'obsluha', komu: 'Cyril', castka: '2000+1000' }, { id: 'h2', rok: 2099, mesic: 6, druh: 'obsluha', komu: 'cyril', castka: '5200' }, { id: 'h3', rok: 2099, mesic: 6, druh: 'obsluha', komu: 'Výpomoc', castka: '400' }, { id: 'h4', rok: 2099, mesic: 6, druh: 'rezie', komu: 'Cyril', castka: '99' }];
const dnes = '2099-09-12';
const ucet = { historie_od: '2099-05-01', stazeno_do: dnes };
const dodavatele = dodavateleSLidmi(adresar, osoby, nastaveni);
over('adresář se jmény lidí (vlastní jméno se nezdvojí)', dodavatele.map((d) => d.nazev), ['Alena (Firma Vzorová)', 'Bořek Stavitel', 'Samostatná platba', 'Jiná firma']);
const rozbor = rozborFaktur({ faktury, pohyby, dodavatele, ucet, dnes });
const lide = lidePoMesicich({ osoby, sazby, nastaveni, dochazka, faktury: rozbor.faktury, bezFaktury: rozbor.bezFaktury, hotovost, dnes, ucetOd: ucet.historie_od });
const radek = (mesic, jmeno) => lide.mesice.find((m) => m.mesic === `${mesic}-01`)?.lide.find((r) => r.jmeno === jmeno) || null;
const strucne = (r) => r && [r.stav, r.hodinyKc, r.ocekavano, r.fakturaKc, r.naklad, r.odhad];
over('květen: faktury sedí', [strucne(radek('2099-05', 'Alena')), strucne(radek('2099-05', 'Bořek'))], [['sedi', 10000, 9000, 9100, 10100, false], ['sedi', 8000, 13000, 13000, 13000, false]]);
over('červen: chybí odečet fixu a faktura vyšší než hodiny', [strucne(radek('2099-06', 'Alena')), strucne(radek('2099-06', 'Bořek'))], [['neodecteno', 10000, 9000, 10000, 11000, false], ['vic', 8000, 13000, 16200, 16200, false]]);
over('červenec: faktura nižší, druhá v archivu není', [strucne(radek('2099-07', 'Alena')), strucne(radek('2099-07', 'Bořek'))], [['min', 10000, 9000, 7000, 8000, false], ['chybi', 8000, 13000, null, 13000, true]]);
over('srpen: na fakturu se čeká, září běží', [radek('2099-08', 'Bořek').stav, radek('2099-09', 'Bořek').stav, radek('2099-08', 'Alena').naklad], ['ceka', 'bezi', 10000]);
// Přetažení přes denní strop (db/058): neschválené hodiny se neproplácejí, schválené ano.
const sPretazenim = (proplatit) => { const r = lidePoMesicich({ osoby, sazby, nastaveni, dochazka, dnes, pretazeni: [{ osoba_id: 'bbbbbbbb-1', den: '2099-07-05', minut: 300, proplatit }] }).mesice.find((m) => m.mesic === '2099-07-01').lide.find((x) => x.jmeno === 'Bořek'); return [r.hodin, r.hodinyKc, r.ocekavano]; };
over('přetažení: neschválené se do hodin nepočítá, schválené ano', [sPretazenim(0), sPretazenim(300), sPretazenim(120)], [[35, 7000, 12000], [40, 8000, 13000], [37, 7400, 12400]]);
over('po dvacátém už faktura chybí', lidePoMesicich({ osoby, sazby, nastaveni, dochazka, dnes: '2099-09-21' }).mesice.find((m) => m.mesic === '2099-08-01').lide.find((r) => r.jmeno === 'Bořek').stav, 'chybi');
over('hotově: z výčetky, odchylka se pozná', [strucne(radek('2099-05', 'Cyril')), strucne(radek('2099-06', 'Cyril')), radek('2099-06', 'Cyril').vyplaceno], [['hotove', 3000, null, null, 3000, false], ['hotove_jinak', 3000, null, null, 5200, false], 5200]);
over('hotově bez výčetky: podle hodin', strucne(radek('2099-07', 'Cyril')), ['hotove', 3000, null, null, 3000, true]);
over('kdo už se neplatí, nepočítá se', radek('2099-08', 'Cyril'), null);
over('samostatná platba: za minulý měsíc, chybějící se pozná', [radek('2099-05', 'Alena').platbyUctu.map((x) => x.id), radek('2099-07', 'Alena').uctuChybi, radek('2099-05', 'Alena').uctuChybi], [[1], true, false]);
over('popis výpočtu', [holy(popisVypoctu(radek('2099-05', 'Alena'))), holy(popisVypoctu(radek('2099-05', 'Bořek')))],
  ['50 h × 200 Kč = 10 000 Kč, mínus 1 000 Kč, které chodí zvlášť na účet', '40 h × 200 Kč = 8 000 Kč, fix + 5 000 Kč (správa)']);

// ---------- Náklady: nic dvakrát, všechno ve správném měsíci ----------
const naklady = nakladyPoMesicich({ faktury: rozbor.faktury, bezFaktury: rozbor.bezFaktury, hotovost, lide });
const kat = (m) => naklady.find((x) => x.mesic === `${m}-01`)?.kat || {};
over('náklady na lidi podle měsíce práce a bez dvojího počítání', ['2099-05', '2099-06', '2099-07'].map((m) => kat(m).lide), [10100 + 13000 + 3000, 11000 + 16200 + 5200 + 400, 8000 + 13000 + 3000]);
over('ostatní faktury a výdaje zůstaly', [kat('2099-07').servis, kat('2099-06').vybaveni], [2500, 99]);
over('položky: odhad je označený', polozkyLidi(lide).filter((p) => p.mesic === '2099-07-01').map((p) => [p.osoba, p.kc, Boolean(p.odhad)]), [['Alena', 7000, false], ['Alena', 1000, true], ['Bořek', 13000, true], ['Cyril', 3000, true]]);
over('bez nastavení lidí je všechno jako dřív', nakladyPoMesicich({ faktury: rozbor.faktury, bezFaktury: rozbor.bezFaktury, hotovost }).find((m) => m.mesic === '2099-07-01').kat.lide, 10000 + 16200 + 1000);

// ---------- Nálezy ----------
const nalezy = nalezyLidi(lide, { dnes });
over('nálezy na lidech', nalezy.map((n) => [n.klic, n.uroven]), [['lide-neodecteno:aaaaaaaa:2099-06', 'oranzova'], ['lide-vic:bbbbbbbb:2099-06', 'oranzova'], ['lide-hotove:cccccccc:2099-06', 'info'], ['lide-min:aaaaaaaa:2099-07', 'info'], ['lide-ucet:aaaaaaaa:2099-07', 'info'], ['lide-chybi:bbbbbbbb:2099-07', 'info']]);
over('text: faktura vyšší než hodiny', holy(nalezy[1].nazev), 'Bořek: faktura za červen 2099 je o 3 200 Kč vyšší než hodiny');
over('text: kolik hodin to dělá', /asi 16 hodin/.test(holy(nalezy[1].text)), true);
const zFaktur = nalezyFaktur(rozbor, { dnes: '2099-09-21', lide }).map((n) => n.klic);
over('u lidí se nehlásí „nepřišla“ ani „vyšší než obvykle“ podruhé', zFaktur.filter((k) => /^(chybi|vyssi)/.test(k)), []);

// ---------- Docházka jen kus zpátky, celé vyhodnocení ----------
over('měsíce před začátkem docházky se nepočítají', lidePoMesicich({ osoby, sazby, nastaveni, dochazka, dnes, od: '2099-07-01' }).mesice.map((m) => m.mesic), ['2099-07-01', '2099-08-01', '2099-09-01']);
const v = vyhodnotNaklady({ faktury, dodavatele: adresar, pohyby, ucet, hotovost, lide: { osoby, sazby, dochazka, nastaveni }, dnes });
over('celé vyhodnocení: lidé i jména v archivu', [v.lide.mesice.length, v.rozbor.faktury[0].jmeno, v.nalezy.some((n) => n.klic === 'lide-vic:bbbbbbbb:2099-06')], [5, 'Alena (Firma Vzorová)', true]);
over('bez nastavení lidí se nic nezmění', vyhodnotNaklady({ faktury, dodavatele: adresar, pohyby, ucet, hotovost, lide: { osoby, sazby, dochazka, nastaveni: null }, dnes }).lide, null);

console.log(`Testy lidí v nákladech: ${ok} v pořádku, ${chyby.length} chyb.`);
if (chyby.length) { console.log(chyby.join('\n')); process.exit(1); }
