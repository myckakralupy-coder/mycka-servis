// Flotily (Tržby → Flotily, Michal 1. 12.): kdo z firem zaplatil a kdo dluží. Útratu firemních karet po měsících posílá
// každý den ve 20:00 server webu z plateb v A5, platby přicházejí z účtu Fio (Tržby → Banka) a databáze je k firmám
// přiřadí sama (podle účtu, ze kterého firma už platila, nebo podle názvu plátce). Měsíc je zaplacený, když přišla
// platba s variabilním symbolem faktury za ten měsíc; co nejde poznat, přiřadí správce tady. Vidí správce a náhled tržeb.
import { h, potvrd, toast } from '../ui.js';
import { hlavicka, obrazovka, pruhUkazky } from './spolecne.js';
import { stavFlotil, NAZVY_MESICU, formatDatum } from '../logika.js';
import { rokZAdresy, navigaceTrzeb, kc, kdy, velke, datumKratce } from './trzby_spolecne.js';

const nazevMesice = (ym) => `${velke(NAZVY_MESICU[Number(ym.slice(5, 7)) - 1])} ${ym.slice(0, 4)}`;
const kcCele = (n) => kc(Math.round(Number(n) || 0));
const STAV_MESICE = {
  zaplaceno: ['zeleny', '✓ zaplaceno'], rucne: ['zeleny', '✓ zaplaceno ručně'], ceka: ['oranzovy', 'čeká na platbu'],
  dluzi: ['cerveny', 'po splatnosti'], nefakturovat: ['', 'nefakturuje se'], bezi: ['modry', 'probíhá'],
};
const STAV_FIRMY = { dluzi: ['cerveny', 'dluží'], ceka: ['oranzovy', 'čeká'], ok: ['zeleny', 'zaplaceno'], nefakturuje: ['', 'nefakturuje se'] };
const stitek = ([barva, text]) => h('span', { class: `stitek ${barva}` }, text);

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
  const fakturovane = p.firmy.filter((f) => f.fakturovat);
  const ostatni = p.firmy.filter((f) => !f.fakturovat);
  const jmenoFirmy = new Map(p.firmy.map((f) => [f.klic, f.jmeno]));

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
      h('div', null, h('span', null, 'Zaplaceno'), h('b', null, firem(p.zaplatili.length)), h('small', null, `z ${fakturovane.length} fakturovaných`))),
    h('div', { class: 'ucet-stazeno' },
      h('span', null, [
        `Poslední stažení: A5 ${s.a5_stazeno ? kdy(s.a5_stazeno) : '–'}`,
        `banka ${s.fio_stazeno ? kdy(s.fio_stazeno) : '–'}`,
      ].join(' · '), h('br'), h('small', null, 'Stahuje se samo každý den ve 20:00.')),
      tlacitkoStahni));

  // ---------- Firmy ----------
  const sekce = (titulek, firmy, { otevrit = false, prazdne = null } = {}) => (firmy.length || prazdne
    ? h('div', { class: 'flotily-sekce' }, h('h3', { class: 'flotily-nadpis' }, titulek),
      firmy.length ? firmy.map((f) => kartaFirmy(ctx, f, { otevrit, smi, data, firmy: p.firmy })) : h('div', { class: 'karta prazdne' }, prazdne))
    : null);

  return h('div', null,
    zahlavi(),
    obrazovka(
      pruhUkazky(ctx),
      navigaceTrzeb('flotily', rok, `kdo zaplatil a kdo dluží · od ${nazevMesice(p.od).toLowerCase()}`),
      ...varovani.map(([typ, text]) => h('div', { class: `pruh ${typ}` }, typ === 'chyba' ? '⚠️' : 'ℹ️', h('div', null, text))),
      kartaStavu,
      sekce('Dluží', p.dluznici, { prazdne: s.a5_stazeno ? 'Nikdo nedluží po splatnosti. 🎉' : null }),
      sekce('Čeká na platbu', p.cekaji),
      sekce('Zaplaceno', fakturovane.filter((f) => f.stav === 'ok')),
      p.neprirazene.length ? kartaNeprirazenych(ctx, p, { smi, jmenoFirmy, fakturovane }) : null,
      p.nezname.osob ? h('p', { class: 'vedlejsi flotily-pozn' },
        `Neznámé karty: ${p.nezname.osob} (útrata ${kcCele(p.nezname.utrata)}) – A5 o nich nic neřeklo. Pomůže povolit čtení osob u IMA, nebo nový export karet z A5Web.`) : null,
      ostatni.length ? h('details', { class: 'karta trzby-oddil flotily-ostatni' },
        h('summary', null, h('span', { class: 'trzby-oddil-nazev' }, 'Nefakturované karty'), h('small', null, `${ostatni.length}`)),
        h('div', { class: 'flotily-obsah' },
          h('p', { class: 'vedlejsi' }, 'Firmy mimo fakturovanou skupinu v A5 (kredit, vouchery, benefity) nebo vypnuté ručně. Když se má firmě fakturovat, zapněte ji.'),
          ostatni.map((f) => kartaFirmy(ctx, f, { smi, data, firmy: p.firmy })))) : null,
      smi ? kartaNastaveni(ctx, s) : null));
}

const firem = (n) => `${n} ${n === 1 ? 'firma' : n >= 2 && n <= 4 ? 'firmy' : 'firem'}`;

function kartaFirmy(ctx, f, { otevrit = false, smi, firmy }) {
  const dluzneMesice = f.mesice.filter((m) => m.stav === 'dluzi').map((m) => nazevMesice(m.mesic).split(' ')[0].toLowerCase());
  const podtitul = f.stav === 'dluzi' ? `${kcCele(f.dluh)} za ${dluzneMesice.join(', ')}`
    : f.stav === 'ceka' ? `${kcCele(f.ceka)} do splatnosti`
      : f.posledniPlatba ? `naposledy ${kcCele(f.posledniPlatba.castka)} ${datumKratce(f.posledniPlatba.datum)}` : `${f.aut} ${f.aut === 1 ? 'auto' : 'aut'}`;
  const obsah = h('div', { class: 'flotily-obsah' },
    h('ul', { class: 'ucet-seznam' }, f.mesice.slice().reverse().map((m) => radekMesice(ctx, f, m, smi))),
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
      h('button', { class: 'tl svetle maly', type: 'button', onclick: () => akce(ctx, () => ctx.data.flotilyFakturovat(f.klic, !f.fakturovat), f.fakturovat ? 'Firmě se nefakturuje.' : 'Firmě se fakturuje.') },
        f.fakturovat ? 'Nefakturovat' : 'Fakturovat'),
      f.rucneFakturovat !== null ? h('button', { class: 'tl text maly', type: 'button', onclick: () => akce(ctx, () => ctx.data.flotilyFakturovat(f.klic, null), 'Fakturuje se podle skupiny v A5.') }, 'Podle skupiny v A5') : null,
      vyberSlouceni(ctx, f, firmy)) : null);
  return h('details', { class: `karta trzby-oddil flotila flotila-${f.stav}`, open: otevrit || null },
    h('summary', null,
      h('span', { class: 'ucet-mesic-nazev' }, h('b', null, f.jmeno), stitek(STAV_FIRMY[f.stav])),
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
