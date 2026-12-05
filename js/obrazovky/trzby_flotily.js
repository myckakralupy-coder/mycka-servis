// Flotily (Tržby → Flotily, Michal 1. 12.): kdo z firem zaplatil a kdo dluží. Útratu firemních karet po měsících posílá
// každý den ve 20:00 server webu z plateb v A5, platby přicházejí z účtu Fio (Tržby → Banka) a databáze je k firmám
// přiřadí sama (podle účtu, ze kterého firma už platila, nebo podle názvu plátce). Měsíc je zaplacený, když přišla
// platba s variabilním symbolem faktury za ten měsíc; co nejde poznat, přiřadí správce tady. Vidí správce a náhled tržeb.
// Druhy karet (Michal 5. 12., db/029 a 030): flotila = firma; QR kód = soukromá osoba – neproplacené zvlášť, ne mezi
// flotilami; zaměstnanci = pracovní QR kódy na zkoušení – každé mytí se přiřadí tomu, kdo byl v tu chvíli píchnutý
// v docházce, a je vidět, co bylo mimo směnu; mytí zdarma = Erikova skupina. Zaměstnanci ani mytí zdarma nikdy nejsou
// dluh. U všech skupin jsou mytí po dnech (platby jednotlivě, server webu 1.39) a správce vidí fotky z kamer s otiskem
// QR kódu jako v galerii flotil v aplikaci Klub. Karta, o které A5 nic neřeklo, jde pojmenovat a rovnou zařadit.
import { h, potvrd, toast, panel } from '../ui.js';
import { hlavicka, obrazovka, pruhUkazky } from './spolecne.js';
import {
  stavFlotil, NAZVY_MESICU, formatDatum, formatCas, DRUHY_FLOTIL, mytiPoDnech, zamestnanciQr, usekyDochazky, kdoBylVPraci,
  TOLERANCE_SMENY_MIN, pridejDny, denVTydnu, dnesISO,
} from '../logika.js';
import { rokZAdresy, navigaceTrzeb, kc, kdy, velke, datumKratce } from './trzby_spolecne.js';

const nazevMesice = (ym) => `${velke(NAZVY_MESICU[Number(ym.slice(5, 7)) - 1])} ${ym.slice(0, 4)}`;
const kcCele = (n) => kc(Math.round(Number(n) || 0));
const STAV_MESICE = {
  zaplaceno: ['zeleny', '✓ zaplaceno'], rucne: ['zeleny', '✓ zaplaceno ručně'], ceka: ['oranzovy', 'čeká na platbu'],
  dluzi: ['cerveny', 'po splatnosti'], nefakturovat: ['', 'nefakturuje se'], bezi: ['modry', 'probíhá'],
  zamestnanci: ['', 'pracovní QR kód'], zdarma: ['', 'mytí zdarma'],
};
const STAV_FIRMY = {
  dluzi: ['cerveny', 'dluží'], ceka: ['oranzovy', 'čeká'], ok: ['zeleny', 'zaplaceno'], nefakturuje: ['', 'nefakturuje se'],
  zamestnanci: ['modry', 'zaměstnanci'], zdarma: ['modry', 'mytí zdarma'],
};
const stitek = ([barva, text]) => h('span', { class: `stitek ${barva}` }, text);
const KRATKE_DNY = ['', 'po', 'út', 'st', 'čt', 'pá', 'so', 'ne'];
const denKratce = (iso) => `${KRATKE_DNY[denVTydnu(iso)]} ${datumKratce(iso)}`;
const nazevZarizeni = (z) => (!z ? '' : /^box\d$/.test(z) ? `Box ${z.slice(3)}` : /^vys\d$/.test(z) ? `Vysavač ${z.slice(3)}` : z === 'vys' ? 'Vysavač' : 'jinde');
const lidi = (n) => `${n} ${n === 1 ? 'člověk' : n >= 2 && n <= 4 ? 'lidé' : 'lidí'}`;

export async function obrazovkaFlotil(ctx) {
  const rok = rokZAdresy(ctx);
  const zahlavi = () => hlavicka(ctx, 'Tržby', { pod: 'Jen pro tebe – zaměstnanci je nevidí' });
  let data;
  try {
    data = await ctx.data.flotily();
  } catch (e) {
    if (!/flotil|PGRST20|schema cache/i.test(e?.message || '')) throw e;
    return h('div', null, zahlavi(), obrazovka(navigaceTrzeb('flotily', rok, 'kdo zaplatil a kdo dluží'),
      h('div', { class: 'karta prazdne' }, 'Flotily se ještě připravují – v databázi chybí poslední krok. Zkuste to za chvíli.')));
  }
  const p = stavFlotil(data, ctx.dnes);
  const s = data.stav || {};
  const smi = ctx.spravce && ctx.data.rezim !== 'ukazka';
  const fakturovane = p.firmy.filter((f) => f.fakturovat);   // flotily i QR kódy (platby z banky jde přiřadit oběma)
  const flotily = fakturovane.filter((f) => f.druh === 'flotila');
  const ostatni = p.firmy.filter((f) => !f.fakturovat && f.druh !== 'zdarma' && f.druh !== 'zamestnanci');
  const jmenoFirmy = new Map(p.firmy.map((f) => [f.klic, f.jmeno]));

  // Platby jednotlivě (db/030) pro mytí po dnech a docházka pro pracovní QR kódy (kdo byl v práci vidí jen správce).
  // Když něco chybí (starší server, bez signálu), přehled po dnech se jen neukáže.
  const odPlateb = String(s.od || '').slice(0, 10) || `${ctx.dnes.slice(0, 7)}-01`;
  const mamDochazku = Boolean(ctx.spravce);
  const [pouziti, dochazka] = await Promise.all([
    ctx.data.a5Pouziti ? ctx.data.a5Pouziti(odPlateb).catch(() => []) : [],
    mamDochazku && p.zamestnanci.firmy.length ? ctx.data.dochazka({ od: pridejDny(odPlateb, -1) }).catch(() => []) : [],
  ]);
  const osoby = ctx.zaklad?.osoby || [];
  const useky = usekyDochazky(dochazka, osoby);
  const zam = zamestnanciQr({ pouziti, osobni: p.zamestnanci.osobni, dochazka, osoby });
  const zTed = zam.mesice.get(ctx.dnes.slice(0, 7));
  const mimoTed = mamDochazku && zTed ? zTed.mimo.castka + zTed.nikdo.castka : 0;
  // co je na kartě: auto (SPZ) u firem, jméno u lidí
  const karty = new Map((data.karty || []).map((k) => [String(k.osobni).toUpperCase(), k]));
  const autoKarty = (osobni) => { const k = karty.get(osobni); return k ? (k.spz && k.spz.length > 1 ? k.spz : k.firma) || osobni : osobni; };
  const jmenoKarty = (osobni) => karty.get(osobni)?.firma || osobni;
  const kartyProGalerii = (seznam) => seznam.map((o) => ({ osobni: o, karta: karty.get(o)?.karta || null }));
  const spolecne = { smi, data, pouziti, autoKarty, kartyProGalerii, vsechny: p.firmy };   // vsechny = pro „Sloučit s…“

  // ---------- Stažení: kdy naposledy přišla data z A5 a z banky, tlačítko Stáhnout teď ----------
  const tlacitkoStahni = smi ? h('button', { class: 'tl svetle maly', type: 'button', onclick: (e) => stahnout(e.currentTarget) }, '↻ Stáhnout teď') : null;
  async function stahnout(tl) {
    tl.disabled = true;
    tl.textContent = 'Stahuji z A5 a z banky…';
    try {
      await ctx.data.flotilyStahni();
      toast('Stahuji – za chvilku se přehled obnoví.');
      setTimeout(() => { if (/^#\/trzby\/flotily/.test(location.hash)) ctx.obnov(); }, 25000);
    } catch (e) {
      ctx.chyba(e);
      tl.disabled = false;
      tl.textContent = '↻ Stáhnout teď';
    }
  }
  const varovani = [];
  if (!s.a5_stazeno) varovani.push(['info', 'Z A5 zatím nic nepřišlo. Data chodí každý den ve 20:00 ze serveru webu (musí na něm běžet verze 1.28).']);
  if (s.a5_chyba) varovani.push(['chyba', `A5: ${s.a5_chyba}`]);
  if (s.osoby === 'zakazano') varovani.push(['varovani', 'A5 zatím nedovolí číst osoby, firmy se berou z posledního exportu karet z A5Web. Nová auta se ukážou jako „neznámé karty“, dokud IMA čtení osob nepovolí.']);
  if (s.a5_od && s.a5_od > String(s.od).slice(0, 10)) varovani.push(['info', `Platby z A5 jsou zatím od ${formatDatum(s.a5_od, true)}, starší se dotahují (každou hodinu kus).`]);
  if (!s.fio_pripojeno) varovani.push(['varovani', 'Bankovní účet Fio není připojený (Tržby → Banka) – bez něj appka nepozná, kdo zaplatil.']);
  if (s.fio_chyba) varovani.push(['chyba', `Fio: ${s.fio_chyba}`]);

  const kartaStavu = h('section', { class: 'karta flotily-stav' },
    h('div', { class: 'flotily-souhrn' },
      h('div', { class: p.dluznici.length ? 'cervene' : 'zelene' }, h('span', null, 'Dluží po splatnosti'),
        h('b', null, p.dluznici.length ? kcCele(p.dluh) : 'nikdo'), p.dluznici.length ? h('small', null, firem(p.dluznici.length)) : null),
      h('div', { class: 'oranzove' }, h('span', null, 'Čeká na platbu'), h('b', null, kcCele(p.ceka)), h('small', null, firem(p.cekajicich))),
      h('div', null, h('span', null, 'Zaplaceno'), h('b', null, firem(p.zaplatili.length)), h('small', null, `z ${flotily.length} fakturovaných`))),
    p.qr.firmy.length || p.zamestnanci.firmy.length || p.zdarma.firmy.length ? h('div', { class: 'flotily-druhy-souhrn' },
      p.qr.firmy.length ? h('a', { href: '#flotily-qr', class: p.qr.dluh ? 'cervene' : p.qr.neproplaceno ? 'oranzove' : '' },
        h('span', null, '📱 QR kódy – neproplaceno'), h('b', null, kcCele(p.qr.neproplaceno)), h('small', null, `${p.qr.firmy.length} ${p.qr.firmy.length === 1 ? 'kód' : p.qr.firmy.length < 5 ? 'kódy' : 'kódů'} zvlášť od firem`)) : null,
      p.zamestnanci.firmy.length ? h('a', { href: '#flotily-zamestnanci', class: mimoTed ? 'cervene' : '' },
        h('span', null, '👷 Zaměstnanci – pracovní QR'), h('b', null, kcCele(p.zamestnanci.ted)),
        h('small', null, mimoTed ? `tento měsíc, z toho mimo směnu ${kcCele(mimoTed)}` : 'tento měsíc')) : null,
      p.zdarma.firmy.length ? h('a', { href: '#flotily-zdarma' },
        h('span', null, '🚿 Mytí zdarma'), h('b', null, kcCele(p.zdarma.ted)), h('small', null, `tento měsíc · ${lidi(p.zdarma.firmy.length)}`)) : null) : null,
    h('div', { class: 'ucet-stazeno' },
      h('span', null, [
        `Poslední stažení: A5 ${s.a5_stazeno ? kdy(s.a5_stazeno) : '–'}`,
        `banka ${s.fio_stazeno ? kdy(s.fio_stazeno) : '–'}`,
      ].join(' · '), h('br'), h('small', null, 'Stahuje se samo každý den ve 20:00.')),
      tlacitkoStahni));

  // ---------- Firmy ----------
  const sekce = (titulek, firmy, { otevrit = false, prazdne = null } = {}) => (firmy.length || prazdne
    ? h('div', { class: 'flotily-sekce' }, h('h3', { class: 'flotily-nadpis' }, titulek),
      firmy.length ? firmy.map((f) => kartaFirmy(ctx, f, { otevrit, ...spolecne })) : h('div', { class: 'karta prazdne' }, prazdne))
    : null);

  return h('div', null,
    zahlavi(),
    obrazovka(
      pruhUkazky(ctx),
      navigaceTrzeb('flotily', rok, `kdo zaplatil a kdo dluží · od ${nazevMesice(p.od).toLowerCase()}`),
      ...varovani.map(([typ, text]) => h('div', { class: `pruh ${typ}` }, typ === 'chyba' ? '⚠️' : 'ℹ️', h('div', null, text))),
      kartaStavu,
      sekce('Dluží', p.dluznici, { prazdne: s.a5_stazeno ? 'Žádná firma nedluží po splatnosti. 🎉' : null }),
      sekce('Čeká na platbu', p.cekaji),
      sekce('Zaplaceno', flotily.filter((f) => f.stav === 'ok')),
      p.qr.firmy.length ? kartaDruhu(ctx, {
        id: 'flotily-qr', ikona: '📱', nazev: 'QR kódy (soukromé osoby)', firmy: p.qr.firmy, ...spolecne,
        souhrn: p.qr.neproplaceno ? `neproplaceno ${kcCele(p.qr.neproplaceno)}` : 'vše zaplaceno', otevrit: p.qr.dluh > 0,
        popis: 'Soukromé osoby s QR kódem – platí zvlášť, mezi dlužníky z firem se nepočítají. Platby z banky se k nim přiřazují stejně jako u firem.',
      }) : null,
      p.zamestnanci.firmy.length ? kartaZamestnancu(ctx, p, { zam, useky, mimoTed, mamDochazku, jmenoKarty, s, ...spolecne }) : null,
      p.zdarma.firmy.length ? kartaDruhu(ctx, {
        id: 'flotily-zdarma', ikona: '🚿', nazev: 'Mytí zdarma (Erikova skupina)', firmy: p.zdarma.firmy, ...spolecne,
        souhrn: `tento měsíc ${kcCele(p.zdarma.ted)}`, galerie: 'Mytí zdarma (Erikova skupina)', osobni: p.zdarma.osobni,
        popis: `Lidé, kteří od nás mají mytí zdarma – nikdy to není dluh. U každého kolik promyl po měsících a po dnech. ${mesiceSkupiny(p.zdarma)}`,
      }) : null,
      p.neprirazene.length ? kartaNeprirazenych(ctx, p, { smi, jmenoFirmy, fakturovane }) : null,
      p.nezname.karty.length ? kartaNeznamych(ctx, p, { smi }) : null,
      ostatni.length ? h('details', { class: 'karta trzby-oddil flotily-ostatni' },
        h('summary', null, h('span', { class: 'trzby-oddil-nazev' }, 'Nefakturované karty'), h('small', null, `${ostatni.length}`)),
        h('div', { class: 'flotily-obsah' },
          h('p', { class: 'vedlejsi' }, 'Firmy mimo fakturovanou skupinu v A5 (kredit, vouchery) nebo vypnuté ručně. Když se má firmě fakturovat, zapněte ji.'),
          ostatni.map((f) => kartaFirmy(ctx, f, spolecne)))) : null,
      smi ? kartaNastaveni(ctx, s) : null));
}

/** Kolik skupina umyla po měsících (od nejnovějšího): „Po měsících: prosinec 90 Kč, listopad 1 290 Kč…“. */
function mesiceSkupiny(g) {
  const mesice = Object.entries(g.mesice).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 4);
  return mesice.length ? `Po měsících: ${mesice.map(([ym, c]) => `${nazevMesice(ym).split(' ')[0].toLowerCase()} ${kcCele(c)}`).join(', ')}.` : '';
}

/** Sekce QR kódů nebo mytí zdarma (rozbalovací, s odkazem z přehledu nahoře); u každého člověka měsíce a dny. */
function kartaDruhu(ctx, { id, ikona, nazev, firmy, souhrn, popis, otevrit = false, galerie = null, osobni = [], ...spolecne }) {
  return h('details', { class: 'karta trzby-oddil flotily-druh', id, open: otevrit || null },
    h('summary', null, h('span', { 'aria-hidden': 'true' }, ikona), h('span', { class: 'trzby-oddil-nazev' }, nazev), h('small', null, souhrn)),
    h('div', { class: 'flotily-obsah' },
      h('p', { class: 'vedlejsi' }, popis),
      galerie && spolecne.smi ? h('div', { class: 'flotily-akce' }, tlacitkoGalerie(ctx, galerie, spolecne.kartyProGalerii(osobni), { text: '📷 Fotky z kamer – celá skupina' })) : null,
      firmy.map((f) => kartaFirmy(ctx, f, spolecne))));
}

// ---------- Zaměstnanci: pracovní QR kódy vs. docházka ----------
/**
 * Zaměstnanci (Michal 5. 12.: „abych viděl, jestli ty QR kódy nepoužívají mimo své směny a kolik na nich protočili;
 * QR přiřazuj podle toho, kdo si ten den píchnul“): po měsících kdo kolik ve směně a mimo ni, pod tím každé mytí s tím,
 * kdo byl v tu chvíli píchnutý. Měsíce bez plateb jednotlivě (dřív, než je server posílá) jen součtem.
 */
function kartaZamestnancu(ctx, p, { zam, useky, mimoTed, mamDochazku, jmenoKarty, s, ...spolecne }) {
  const g = p.zamestnanci;
  const mesice = [...new Set([...Object.keys(g.mesice), ...zam.mesice.keys()])].sort().reverse();
  const prirazeni = (w) => (mamDochazku ? stitekPrirazeni(kdoBylVPraci(useky, Date.parse(w.od), Date.parse(w.do))) : null);
  return h('details', { class: 'karta trzby-oddil flotily-druh flotily-zamestnanci', id: 'flotily-zamestnanci', open: mimoTed > 0 || null },
    h('summary', null, h('span', { 'aria-hidden': 'true' }, '👷'), h('span', { class: 'trzby-oddil-nazev' }, 'Zaměstnanci – pracovní QR kódy'),
      h('small', { class: 'flotily-dva-radky' }, `tento měsíc ${kcCele(g.ted)}`, mimoTed > 0 ? h('span', { class: 'cervene' }, `mimo směnu ${kcCele(mimoTed)}`) : null)),
    h('div', { class: 'flotily-obsah' },
      h('p', { class: 'vedlejsi' }, `Pracovní QR kódy na zkoušení – nikdy dluh. Každé mytí appka přiřadí tomu, kdo byl v tu chvíli píchnutý `
        + `v docházce (± ${TOLERANCE_SMENY_MIN} min). Když nikdo, je to mimo směnu – a je u něj, kdo si ten den píchnul.`),
      mamDochazku ? null : h('div', { class: 'pruh info' }, 'ℹ️', h('div', null, 'Kdo byl v práci, vidí jen správce.')),
      s.pouziti_od ? null : h('div', { class: 'pruh info' }, 'ℹ️', h('div', null, 'Jednotlivá mytí pošle server webu (verze 1.39) při nejbližším stažení z A5 – do té doby jen součty po měsících.')),
      mesice.map((ym, i) => mesicZamestnancu(ym, { celkem: g.mesice[ym] || 0, x: zam.mesice.get(ym), myti: zam.myti.filter((m) => m.den.startsWith(ym)), otevrit: i === 0, mamDochazku, jmenoKarty })),
      spolecne.smi ? h('div', { class: 'flotily-akce' }, tlacitkoGalerie(ctx, 'Zaměstnanci – pracovní QR kódy', spolecne.kartyProGalerii(g.osobni), { prirazeni })) : null,
      h('details', { class: 'flotily-platby' }, h('summary', null, `QR kódy ve skupině (${g.firmy.length})`),
        h('p', { class: 'vedlejsi' }, 'Čí QR kód to je, tu jde změnit (třeba zpátky na flotilu) nebo sloučit překlep z A5.'),
        g.firmy.map((f) => kartaFirmy(ctx, f, { ...spolecne, bezDnu: true })))));
}

function mesicZamestnancu(ym, { celkem, x, myti, otevrit, mamDochazku, jmenoKarty }) {
  const mimo = mamDochazku && x ? x.mimo.castka + x.nikdo.castka : 0;
  const lide = x ? [...x.lide.values()].sort((a, b) => b.castka + b.mimoKc - (a.castka + a.mimoKc) || a.jmeno.localeCompare(b.jmeno, 'cs')) : [];
  const bunka = (pocet, castka) => (pocet ? `${pocet}× · ${kcCele(castka)}` : '–');
  return h('details', { class: 'flotily-mesic-zam', open: otevrit || null },
    h('summary', null, h('b', null, nazevMesice(ym)), h('span', null, kcCele(x ? x.castka : celkem)),
      mimo > 0 ? stitek(['cerveny', `mimo směnu ${kcCele(mimo)}`]) : null),
    !x ? h('p', { class: 'vedlejsi' }, `Celkem ${kcCele(celkem)}. Jednotlivá mytí jsou jen od doby, kdy je server webu posílá.`)
      : h('div', null,
        mamDochazku ? h('div', { class: 'tabulka-obal' }, h('table', { class: 'flotily-lide' },
          h('thead', null, h('tr', null, h('th', null, 'Kdo (píchnutý)'), h('th', null, 'Ve směně'), h('th', null, 'Mimo směnu'))),
          h('tbody', null,
            lide.map((l) => h('tr', null, h('th', null, l.jmeno), h('td', null, bunka(l.pocet, l.castka)), h('td', { class: l.mimo ? 'cervene' : null }, bunka(l.mimo, l.mimoKc)))),
            x.nikdo.pocet ? h('tr', { class: 'cervene' }, h('th', null, 'Nikdo v práci'), h('td', null, '–'), h('td', null, bunka(x.nikdo.pocet, x.nikdo.castka))) : null))) : null,
        lide.some((l) => l.spolu) ? h('p', { class: 'vedlejsi' }, 'Když bylo v práci víc lidí, mytí se počítá každému z nich.') : null,
        h('ul', { class: 'ucet-seznam' }, myti.map((m) => h('li', { class: `ucet-pohyb${mamDochazku && m.stav !== 'smena' ? ' flotily-mimo' : ''}` },
          h('span', { class: 'ucet-pohyb-den' }, denKratce(m.den)),
          h('span', { class: 'ucet-pohyb-popis' },
            h('b', null, [formatCas(m.od), nazevZarizeni(m.zarizeni)].filter(Boolean).join(' · ')),
            h('small', null, [`QR ${jmenoKarty(m.osobni)}`, m.plateb > 1 ? `${m.plateb} platby` : null].filter(Boolean).join(' · ')),
            mamDochazku ? stitekPrirazeni(m) : null),
          h('span', { class: 'ucet-pohyb-castka' }, kcCele(m.castka)))))));
}

/** Kdo byl při mytí v práci: ✓ ve směně, ⚠️ mimo směnu (kdo si ten den píchl), ⛔ nikdo v práci. */
function stitekPrirazeni({ stav, kdo }) {
  if (stav === 'smena') return h('span', { class: 'stitek zeleny flotily-kdo' }, `✓ ve směně: ${kdo.join(', ')}`);
  if (stav === 'mimo') return h('span', { class: 'stitek cerveny flotily-kdo' }, `⚠️ mimo směnu · ten den: ${kdo.join(', ')}`);
  return h('span', { class: 'stitek cerveny flotily-kdo' }, '⛔ ten den nikdo v práci');
}

// ---------- Fotky z kamer (server webu 1.39) ----------
function tlacitkoGalerie(ctx, titulek, karty, { prirazeni = null, text = '📷 Fotky z kamer' } = {}) {
  if (!karty.length) return null;
  return h('button', { class: 'tl svetle maly', type: 'button', onclick: () => otevriGalerii(ctx, { titulek, karty, prirazeni }) }, text);
}

/**
 * Galerie mytí na vybrané karty – jako galerie flotil v aplikaci Klub (Michal 5. 12.: „stejně jako přehled pro flotily
 * s galerií fotek a otiskem info“): po dnech, u každého mytí výřez boxu z kamery, otisk QR kódu, čas, místo a částka;
 * u zaměstnanců i kdo byl v tu chvíli píchnutý.
 */
function otevriGalerii(ctx, { titulek, karty, prirazeni }) {
  const telo = h('div', { class: 'galerie-myti' }, h('p', { class: 'vedlejsi' }, 'Načítám fotky z kamer…'));
  const dalsi = h('div', { class: 'tlacitka' });
  const kartyWebu = new Map();
  let myti = [];
  let pred = null;
  let info = null;
  const figura = (w) => {
    const k = kartyWebu.get(w.karta) || {};
    const cas = w.od === w.do ? formatCas(w.od) : `${formatCas(w.od)}–${formatCas(w.do)}`;
    const popisFotky = { ceka: 'Fotka bude za pár minut', smazana: 'Fotka už se smazala', vysavac: 'U vysavačů se nefotí' }[w.stavFotky] || 'Bez fotky';
    return h('figure', { class: 'galerie-polozka' },
      w.fotka ? h('a', { href: w.fotka, target: '_blank', rel: 'noopener' }, h('img', { src: w.fotka, loading: 'lazy', alt: `${k.nazev || 'QR kód'}, ${w.misto}, ${cas}` }))
        : h('div', { class: 'galerie-bez' }, popisFotky),
      h('figcaption', null,
        h('div', { class: 'galerie-hlava' }, h('b', null, k.nazev || 'QR kód'), h('b', null, kcCele(w.castka))),
        k.ridic ? h('small', null, k.ridic) : null,
        h('div', { class: 'galerie-qr' },
          k.otisk ? h('img', { class: 'galerie-otisk', src: k.otisk, alt: 'Otisk QR kódu', title: 'Otisk QR kódu' }) : null,
          h('span', null, h('small', null, `QR kód …${String(k.cislo || '').slice(-6)}`), h('small', null, `${cas} · ${w.misto}`),
            h('small', null, `${w.plateb > 1 ? `${w.plateb} platby` : '1 platba'}${w.fotkaCas ? ` · fotka ${formatCas(w.fotkaCas)}` : ''}`))),
        prirazeni ? prirazeni(w) : null));
  };
  const vykresli = () => {
    if (!myti.length) {
      telo.replaceChildren(h('p', { class: 'vedlejsi' }, info?.photos === false
        ? 'Fotky z kamer jsou na serveru webu vypnuté.'
        : `Za posledních ${info?.days || 60} dní tu není žádné mytí s fotkou. Kamery fotí od chvíle, kdy server o QR kódu ví (u zaměstnanců a mytí zdarma od verze 1.39).`));
    } else {
      const dny = new Map();
      for (const w of myti) {
        const den = dnesISO(new Date(w.od));
        if (!dny.has(den)) dny.set(den, []);
        dny.get(den).push(w);
      }
      telo.replaceChildren(...[...dny.entries()].map(([den, seznam]) => h('section', { class: 'galerie-den' },
        h('h3', null, `${velke(denKratce(den))} · ${seznam.length} mytí · ${kcCele(seznam.reduce((a, w) => a + w.castka, 0))}`),
        h('div', { class: 'galerie-mrizka' }, seznam.map(figura)))));
    }
    dalsi.replaceChildren(pred ? h('button', { class: 'tl svetle', type: 'button', onclick: (e) => { e.currentTarget.disabled = true; nacist(); } }, 'Starší mytí') : '');
  };
  const nacist = async () => {
    try {
      const g = await ctx.data.galerieWebu(karty, pred);
      info = g;
      for (const k of g.karty || []) kartyWebu.set(k.id, k);
      myti = myti.concat(g.myti || []);
      pred = g.next || null;
      vykresli();
    } catch (e) {
      telo.replaceChildren(h('div', { class: 'pruh chyba' }, '⚠️', h('div', null, e?.message || 'Fotky se nepovedlo načíst.')));
      dalsi.replaceChildren();
    }
  };
  panel({
    titulek: `📷 ${titulek}`,
    podtitulek: 'Výřez z kamery u boxu zhruba 4–10 minut po načtení QR kódu, otisk QR kódu, čas, místo a částka. Fotky se po 2 měsících samy smažou.',
    obsah: (zavrit) => h('div', null, telo, dalsi, h('div', { class: 'tlacitka' }, h('button', { class: 'tl velke', type: 'button', onclick: () => zavrit(null) }, 'Zavřít'))),
  });
  nacist();
}

// ---------- Mytí po dnech (platby jednotlivě, db/030) ----------
function mytiPoDnechBlok(osobni, { pouziti, autoKarty }) {
  const mesice = mytiPoDnech(pouziti, osobni);
  if (!mesice.size) return null;
  const dnu = [...mesice.values()].reduce((a, x) => a + x.length, 0);
  const vic = new Set(osobni).size > 1;   // víc aut → u mytí i které
  return h('details', { class: 'flotily-platby flotily-dny' },
    h('summary', null, `Mytí po dnech (${dnu} ${dnu === 1 ? 'den' : dnu < 5 ? 'dny' : 'dní'})`),
    [...mesice.entries()].map(([ym, dny]) => h('div', { class: 'flotily-dny-mesic' },
      h('h4', null, `${nazevMesice(ym)} · ${dny.reduce((a, d) => a + d.pocet, 0)} mytí · ${kcCele(dny.reduce((a, d) => a + d.castka, 0))}`),
      h('ul', { class: 'ucet-seznam' }, dny.map((d) => h('li', { class: 'ucet-pohyb' },
        h('span', { class: 'ucet-pohyb-den' }, denKratce(d.den)),
        h('span', { class: 'ucet-pohyb-popis' }, h('b', null, `${d.pocet} mytí`),
          d.myti.map((m) => h('small', null, [formatCas(m.od), nazevZarizeni(m.zarizeni), vic ? autoKarty(m.osobni) : null,
            `${kcCele(m.castka)}${m.plateb > 1 ? ` (${m.plateb} platby)` : ''}`].filter(Boolean).join(' · ')))),
        h('span', { class: 'ucet-pohyb-castka' }, kcCele(d.castka))))))));
}

/** Karty, o kterých A5 nic neřeklo: osobní číslo a útrata; správce je pojmenuje a zařadí (třeba zaměstnance). */
function kartaNeznamych(ctx, p, { smi }) {
  const posledni = (n) => Object.entries(n.mesice).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 3)
    .map(([ym, c]) => `${nazevMesice(ym).split(' ')[0].toLowerCase()} ${kcCele(c)}`).join(', ');
  return h('details', { class: 'karta trzby-oddil flotily-nezname' },
    h('summary', null, h('span', { 'aria-hidden': 'true' }, '❔'), h('span', { class: 'trzby-oddil-nazev' }, 'Neznámé karty'),
      h('small', null, `${p.nezname.karty.length} · ${kcCele(p.nezname.karty.reduce((a, n) => a + n.utrata, 0))}`)),
    h('div', { class: 'flotily-obsah' },
      h('p', { class: 'vedlejsi' }, 'A5 o nich nic neřeklo (nové karty a QR kódy, které A5 nemá pojmenované). Když víte, čí karta to je, pojmenujte ji '
        + 'a zařaďte: pracovní QR kód mezi zaměstnance, mytí zdarma do Erikovy skupiny, soukromou osobu jako QR kód. Do dlužníků se neznámé karty nepočítají.'),
      h('ul', { class: 'ucet-seznam' }, p.nezname.karty.map((n) => h('li', { class: 'ucet-pohyb' },
        h('span', { class: 'ucet-pohyb-den' }, '❔'),
        h('span', { class: 'ucet-pohyb-popis' }, h('b', null, `Karta ${n.osobni}`), h('small', null, posledni(n)),
          smi ? h('span', { class: 'flotily-tl' }, h('button', { class: 'tl text maly', type: 'button', onclick: () => pojmenovat(ctx, n) }, 'Pojmenovat a zařadit…')) : null),
        h('span', { class: 'ucet-pohyb-castka' }, kcCele(n.utrata)))))));
}

async function pojmenovat(ctx, n) {
  const jmeno = h('input', { class: 'vstup', type: 'text', maxlength: 120, placeholder: 'třeba ČENĚK Kralupy', 'aria-label': 'Čí je karta' });
  const druh = h('select', { class: 'vstup', 'aria-label': 'Druh karty' },
    Object.entries(DRUHY_FLOTIL).map(([k, d]) => h('option', { value: k, selected: k === 'zamestnanci' || null }, d.nazev)));
  const v = await panel({
    titulek: `Karta ${n.osobni}`,
    podtitulek: 'Čí je? Jméno se ukáže místo čísla karty, A5 ho nepřepíše.',
    obsah: (zavrit) => h('form', { class: 'flotily-pojmenovat', onsubmit: (e) => { e.preventDefault(); if (jmeno.value.trim()) zavrit({ jmeno: jmeno.value.trim(), druh: druh.value }); } },
      h('label', null, 'Jméno', jmeno), h('label', null, 'Druh', druh),
      h('div', { class: 'tlacitka' }, h('button', { class: 'tl svetle velke', type: 'button', onclick: () => zavrit(null) }, 'Zrušit'),
        h('button', { class: 'tl velke', type: 'submit' }, 'Uložit'))),
  });
  if (!v) return;
  akce(ctx, () => ctx.data.flotilyPojmenuj(n.osobni, v.jmeno, v.druh), `Uloženo: ${v.jmeno}.`);
}

const firem = (n) => `${n} ${n === 1 ? 'firma' : n >= 2 && n <= 4 ? 'firmy' : 'firem'}`;

function kartaFirmy(ctx, f, { otevrit = false, smi, vsechny = [], pouziti = [], autoKarty = (o) => o, kartyProGalerii = () => [], bezDnu = false }) {
  const dluzneMesice = f.mesice.filter((m) => m.stav === 'dluzi').map((m) => nazevMesice(m.mesic).split(' ')[0].toLowerCase());
  const bezFaktury = f.stav === 'zdarma' || f.stav === 'zamestnanci';
  const podtitul = bezFaktury ? `tento měsíc ${kcCele(f.utrataTed)}`
    : f.stav === 'dluzi' ? `${kcCele(f.dluh)} za ${dluzneMesice.join(', ')}`
      : f.stav === 'ceka' ? `${kcCele(f.ceka)} do splatnosti`
        : f.posledniPlatba ? `naposledy ${kcCele(f.posledniPlatba.castka)} ${datumKratce(f.posledniPlatba.datum)}` : `${f.aut} ${f.aut === 1 ? 'auto' : 'aut'}`;
  const obsah = h('div', { class: 'flotily-obsah' },
    h('ul', { class: 'ucet-seznam' }, f.mesice.slice().reverse().map((m) => radekMesice(ctx, f, m, smi))),
    bezDnu ? null : mytiPoDnechBlok(f.osobni || [], { pouziti, autoKarty }),
    f.platby.length ? h('details', { class: 'flotily-platby' },
      h('summary', null, `Platby (${f.platby.length})`),
      h('ul', { class: 'ucet-seznam' }, f.platby.slice().sort((a, b) => String(b.datum).localeCompare(String(a.datum))).map((pl) => h('li', { class: 'ucet-pohyb' },
        h('span', { class: 'ucet-pohyb-den' }, datumKratce(pl.datum)),
        h('span', { class: 'ucet-pohyb-popis' }, h('b', null, pl.nazev || pl.protiucet || 'platba'),
          h('small', null, [pl.vs ? `VS ${pl.vs}` : null, pl.mesicVs ? `faktura za ${nazevMesice(pl.mesicVs).toLowerCase()}` : null, pl.rucne ? 'přiřazeno ručně' : null].filter(Boolean).join(' · ')),
          smi ? h('button', { class: 'tl text maly', type: 'button', onclick: () => akce(ctx, () => ctx.data.flotilyPriradPlatbu(pl.id, null), 'Platba odebrána.') }, 'Není od nich') : null),
        h('span', { class: 'ucet-pohyb-castka' }, kc(pl.castka)))))) : null,
    h('p', { class: 'vedlejsi' }, [
      `${f.aut} ${f.aut === 1 ? 'auto' : f.aut >= 2 && f.aut <= 4 ? 'auta' : 'aut'}`,
      f.skupiny.length ? `skupina v A5: ${f.skupiny.join(', ')}` : null,
      f.ucty.length ? `platí z účtu ${f.ucty.join(', ')}` : null,
    ].filter(Boolean).join(' · ')),
    smi ? h('div', { class: 'tlacitka flotily-akce' },
      tlacitkoGalerie(ctx, f.jmeno, kartyProGalerii(f.osobni || [])),
      vyberDruhu(ctx, f),
      bezFaktury ? null : h('button', { class: 'tl svetle maly', type: 'button', onclick: () => akce(ctx, () => ctx.data.flotilyFakturovat(f.klic, !f.fakturovat), f.fakturovat ? 'Firmě se nefakturuje.' : 'Firmě se fakturuje.') },
        f.fakturovat ? 'Nefakturovat' : 'Fakturovat'),
      f.rucneFakturovat !== null ? h('button', { class: 'tl text maly', type: 'button', onclick: () => akce(ctx, () => ctx.data.flotilyFakturovat(f.klic, null), 'Fakturuje se podle skupiny v A5.') }, 'Podle skupiny v A5') : null,
      vyberSlouceni(ctx, f, vsechny)) : null);
  return h('details', { class: `karta trzby-oddil flotila flotila-${f.stav}`, open: otevrit || null },
    h('summary', null,
      h('span', { class: 'ucet-mesic-nazev' }, h('b', null, f.jmeno), stitek(STAV_FIRMY[f.stav]),
        f.druh === 'qr' && !bezFaktury ? h('span', { class: 'stitek' }, 'QR kód') : null),
      h('span', { class: 'ucet-mesic-cisla' }, h('small', null, podtitul))),
    obsah);
}

function radekMesice(ctx, f, m, smi) {
  const zaplaceno = m.platby.length ? `zaplaceno ${kc(m.zaplaceno)} ${datumKratce(m.platby[0].datum)}` : m.zHromadky ? 'zaplaceno (platba bez VS)' : null;
  const popis = [
    `${m.pocet} mytí`, m.auta ? `${m.auta} ${m.auta === 1 ? 'auto' : m.auta >= 2 && m.auta <= 4 ? 'auta' : 'aut'}` : null,
    zaplaceno, m.stav === 'ceka' || m.stav === 'dluzi' ? `splatnost ${datumKratce(m.splatnost)}` : null, m.poznamka,
  ].filter(Boolean).join(' · ');
  const mesicIso = `${m.mesic}-01`;
  const tl = [];
  if (smi && (m.stav === 'dluzi' || m.stav === 'ceka')) {
    tl.push(h('button', { class: 'tl text maly', type: 'button', onclick: async () => {
      const poznamka = window.prompt(`Jak ${f.jmeno} zaplatil(a) ${nazevMesice(m.mesic).toLowerCase()}? (třeba „hotově“)`, 'hotově');
      if (poznamka === null) return;
      akce(ctx, () => ctx.data.flotilyMesic(f.klic, mesicIso, 'zaplaceno', poznamka), 'Označeno jako zaplacené.');
    } }, 'Zaplaceno jinak'));
    tl.push(h('button', { class: 'tl text maly', type: 'button', onclick: () => akce(ctx, () => ctx.data.flotilyMesic(f.klic, mesicIso, 'nefakturovat'), 'Měsíc se nefakturuje.') }, 'Nefakturovat'));
  }
  if (smi && (m.stav === 'rucne' || (m.stav === 'nefakturovat' && m.utrata > 0))) {
    tl.push(h('button', { class: 'tl text maly', type: 'button', onclick: () => akce(ctx, () => ctx.data.flotilyMesic(f.klic, mesicIso, null), 'Vráceno.') }, 'Zrušit'));
  }
  return h('li', { class: `ucet-pohyb flotila-mesic ${m.stav}` },
    h('span', { class: 'ucet-pohyb-den' }, nazevMesice(m.mesic).split(' ')[0].slice(0, 3) + '.'),
    h('span', { class: 'ucet-pohyb-popis' }, h('b', null, stitek(STAV_MESICE[m.stav])), h('small', null, popis), tl.length ? h('span', { class: 'flotily-tl' }, ...tl) : null),
    h('span', { class: 'ucet-pohyb-castka' }, kc(Math.round(m.utrata))));
}

/** Druh karty: flotila / QR kód / zaměstnanci / mytí zdarma (a zpátky „podle A5“, když je nastavený ručně). */
function vyberDruhu(ctx, f) {
  return h('select', {
    class: 'vstup flotily-select', 'aria-label': 'Druh karty',
    onchange: (e) => {
      const v = e.currentTarget.value;
      const druh = v === 'auto' ? null : v;
      akce(ctx, () => ctx.data.flotilyDruh(f.klic, druh), druh ? `${f.jmeno}: ${DRUHY_FLOTIL[druh].kratce}.` : `${f.jmeno}: druh podle skupiny v A5.`);
    },
  }, Object.entries(DRUHY_FLOTIL).map(([k, d]) => h('option', { value: k, selected: f.druh === k || null }, d.nazev)),
  f.rucneDruh ? h('option', { value: 'auto' }, 'Podle skupiny v A5') : null);
}

function vyberSlouceni(ctx, f, firmy) {
  const jine = firmy.filter((x) => x.klic !== f.klic && x.klic !== 'vouchery').sort((a, b) => a.jmeno.localeCompare(b.jmeno, 'cs'));
  if (!jine.length) return null;
  return h('select', {
    class: 'vstup flotily-select', 'aria-label': 'Sloučit s jinou firmou',
    onchange: async (e) => {
      const hlavni = e.currentTarget.value;
      if (!hlavni) return;
      const ok = await potvrd('Sloučit firmy?', `„${f.jmeno}“ je v A5 napsaná jinak, ale je to „${firmy.find((x) => x.klic === hlavni)?.jmeno}“. Útrata i platby půjdou dohromady.`, { ano: 'Sloučit' });
      if (!ok) { e.currentTarget.value = ''; return; }
      akce(ctx, () => ctx.data.flotilySloucit(f.klic, hlavni), 'Sloučeno.');
    },
  }, h('option', { value: '' }, 'Sloučit s… (překlep v A5)'), jine.map((x) => h('option', { value: x.klic }, x.jmeno)));
}

function kartaNeprirazenych(ctx, p, { smi, fakturovane }) {
  const sVs = p.neprirazene.filter((x) => x.mesicVs);
  const ostatni = p.neprirazene.filter((x) => !x.mesicVs);
  const radek = (pl) => h('li', { class: 'ucet-pohyb' },
    h('span', { class: 'ucet-pohyb-den' }, datumKratce(pl.datum)),
    h('span', { class: 'ucet-pohyb-popis' }, h('b', null, pl.nazev || pl.protiucet || 'platba'),
      h('small', null, [pl.vs ? `VS ${pl.vs}` : null, pl.mesicVs ? `faktura za ${nazevMesice(pl.mesicVs).toLowerCase()}` : null, pl.zprava].filter(Boolean).join(' · ')),
      smi ? h('span', { class: 'flotily-tl' },
        h('select', {
          class: 'vstup flotily-select', 'aria-label': 'Přiřadit platbu firmě',
          onchange: (e) => { const firma = e.currentTarget.value; if (firma) akce(ctx, () => ctx.data.flotilyPriradPlatbu(pl.id, firma), 'Přiřazeno. Další platby z tohoto účtu se přiřadí samy.'); },
        }, h('option', { value: '' }, 'Přiřadit firmě…'), fakturovane.slice().sort((a, b) => a.jmeno.localeCompare(b.jmeno, 'cs')).map((f) => h('option', { value: f.klic }, f.jmeno))),
        h('button', { class: 'tl text maly', type: 'button', onclick: () => akce(ctx, () => ctx.data.flotilyPriradPlatbu(pl.id, null), 'Platba schovaná.') }, 'Není od flotily')) : null),
    h('span', { class: 'ucet-pohyb-castka' }, kc(pl.castka)));
  return h('details', { class: 'karta trzby-oddil flotily-neprirazene', open: sVs.length ? true : null },
    h('summary', null, h('span', { class: 'trzby-oddil-nazev' }, 'Nepřiřazené platby'),
      sVs.length ? h('span', { class: 'stitek oranzovy' }, `${sVs.length} s VS faktury`) : h('small', null, String(ostatni.length))),
    h('div', { class: 'flotily-obsah' },
      sVs.length ? h('p', { class: 'vedlejsi' }, 'Platby s variabilním symbolem faktury flotile, u kterých appka nepoznala firmu. Přiřaďte je – příště to pozná sama.') : null,
      h('ul', { class: 'ucet-seznam' }, sVs.map(radek)),
      ostatni.length ? h('details', { class: 'flotily-platby' }, h('summary', null, `Ostatní příchozí platby (${ostatni.length})`),
        h('ul', { class: 'ucet-seznam' }, ostatni.slice(0, 150).map(radek))) : null));
}

function kartaNastaveni(ctx, s) {
  const od = h('input', { class: 'vstup', type: 'month', value: String(s.od).slice(0, 7), 'aria-label': 'Sledovat od měsíce' });
  const splatnost = h('input', { class: 'vstup', type: 'number', min: 0, max: 120, value: s.splatnost_dni ?? 21, 'aria-label': 'Splatnost (dní po konci měsíce)' });
  const tolerance = h('input', { class: 'vstup', type: 'number', min: 0, max: 50, value: s.tolerance_pct ?? 15, 'aria-label': 'Sleva flotilám (%)' });
  return h('details', { class: 'karta trzby-oddil' },
    h('summary', null, h('span', { class: 'trzby-oddil-nazev' }, 'Nastavení')),
    h('form', {
      class: 'flotily-obsah flotily-nastaveni',
      onsubmit: (e) => {
        e.preventDefault();
        akce(ctx, () => ctx.data.flotilyNastav({ od: od.value ? `${od.value}-01` : null, splatnost_dni: Number(splatnost.value), tolerance_pct: Number(tolerance.value) }), 'Uloženo.');
      },
    },
    h('label', null, 'Sledovat od měsíce', od, h('small', null, 'Starší měsíce se berou jako vyrovnané.')),
    h('label', null, 'Splatnost (dní po konci měsíce)', splatnost, h('small', null, 'Faktura za říjen s 21 dny je splatná 21. listopadu.')),
    h('label', null, 'Sleva flotilám až (%)', tolerance, h('small', null, 'Platba bez VS faktury stačí, když pokryje útratu z A5 po téhle slevě.')),
    h('button', { class: 'tl zelene', type: 'submit' }, 'Uložit')));
}

async function akce(ctx, fn, hlaska) {
  try {
    await fn();
    toast(hlaska);
    ctx.obnov();
  } catch (e) {
    ctx.chyba(e);
  }
}
