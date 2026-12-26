// Sníh a posyp na úvodu.
// Sníh (Michal 30. 11.): když podle přehledu kamer padá sníh, svítí všem „Padá sníh – odhrnout“ a vyskočí hláška,
// dokud někdo neťukne „✓ Odhrnuto“. Odhrnutí platí 3 hodiny, pak se při dalším sněžení hlásí znovu. Po odhrnutí se
// posype (posyp při sněžení platí 6 hodin).
// Mráz (Michal 6. 12.): „Když bude naměřená teplota pod minus dva a níž a prognóza trend klesající s přihlédnutím na
// budoucí mráz (aby se za 2 hodiny nemělo zase razantně oteplovat), musí se sypat, když se přijde do práce a před
// odchodem z práce. Upozorňovat toho, kdo je na směně.“ Pravidlo je v logika.js (pravidloPosypu), výzvy v databázi
// (db/033): „po příchodu“ založí appka toho, kdo je v práci, „před odchodem“ se ozve při ťuknutí ODCHOD tomu, kdo
// odchází poslední (posypPredOdchodem). Karta má „✓ Posypáno“, „⏰ Odložit“ a „Není třeba sypat“ (kdo zkontroluje, že
// sypat není potřeba – suchý beton, sůl ještě drží). Odložit (Michal 7. 12.: „Dej všude, ale chtělo by to víc možností
// odkladu“) nabídne 15 min · 30 min · 1 h · 2 h · 4 h – všude: karta i hláška výzvy, posyp při sněžení, odhrnutí sněhu.
// U výzvy odklad drží databáze (všem, připomene se v appce i do telefonu), u posypu a sněhu bez výzvy telefon.
// Ťuknutí podepíše databáze (tabulka posyp, kdo a v kolik) a razítko uvidí všichni. Dokud nevisí výzva, výzvy
// v telefonu posílá databáze jen tomu, kdo je v práci (posyp_pripominky).
// Hlášky (vyskakovací okna) dostane jen ten, kdo je v práci (Michal 2. 12.): má teď směnu podle rozpisu, nebo je
// píchnutý (běží mu docházka). V nočním klidu (Nastavení, výchozí 20–7 h) hláška nevyskočí ani nezavibruje;
// karty svítí dál potichu. U sněhu je pohled z kamery ven (Michal 30. 11.: ať je sníh vidět).
import { h, nahrad, panel, potvrd, toast, tlacitkoOdlozit } from '../ui.js';
import { odloz, odlozeno as odlozenoVTelefonu } from '../odklady.js';
import {
  pocasiZKamer, posyp, stavPosypu, jeOdhrnuti, jeNocniKlid, formatTeplota, formatCas, POSYP_PLATI_H, ODHRNUTI_PLATI_H,
  naSmene, probihajiciUsek, dnesISO, pridejDny, pravidloPosypu, popisPravidlaPosypu, vyzvaPosypu, odlozenoDo,
  POSYP_ODLOZIT_MIN, pocasiNa24h, namerenoCerstve,
} from '../logika.js';
import { NASTAVENI, KAMERY } from '../vychozi.js';

const ZNOVU_MS = POSYP_PLATI_H * 60 * 60 * 1000;
const ZNOVU_SNIH_MS = ODHRNUTI_PLATI_H * 60 * 60 * 1000;
const klic = (ctx, duvod) => `mycka.hlaskaPosyp.${ctx.ja?.id}.${duvod}`;
const klicSnih = (ctx) => `mycka.hlaskaSnih.${ctx.ja?.id}`;
const klicVyzvy = (ctx, den, slot, odlozeno) => `mycka.hlaskaPosypVyzva.${ctx.ja?.id}.${den}.${slot}.${odlozeno || ''}`;
const stupne = (t) => formatTeplota(t).replace('°', ' °C');
const cislo = (x) => new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 1 }).format(x);
const KDY = { prichod: 'po příchodu', odchod: 'před odchodem' };
const teplotaZapisu = (t) => (t == null || !Number.isFinite(t) ? null : Math.round(t * 10) / 10);
const CEKAT_MS = 2500;
const sLimitem = (slib) => Promise.race([
  Promise.resolve().then(slib).catch(() => null),
  new Promise((hotovo) => setTimeout(() => hotovo(null), CEKAT_MS)),
]);

/** Pohled z kamery ven, ať je sníh vidět. Ťuknutí otevře přehled kamer. Když se snímek nenačte, nic se neukáže. */
export function pohledVen() {
  const t = Math.floor(Date.now() / 300000);   // kamery fotí zhruba po pěti minutách
  const bouda = Boolean(KAMERY.bouda);
  const obr = bouda
    ? h('img', { src: `${KAMERY.bouda}?t=${t}`, alt: 'Kamera Bouda/2 – pohled před boudu', class: 'kamera-cely' })
    : h('img', { src: `${KAMERY.snimek}?t=${t}`, alt: 'Kamera u vysavačů – pohled ven', class: 'kamera-mrizka', style: { left: '-100%', top: '-100%' } });
  const pohled = h('figure', { class: 'kamera-pohled' },
    h('a', { class: `kamera-vyrez${bouda ? ' cely' : ''}`, href: KAMERY.prehled, target: '_blank', rel: 'noopener', 'aria-label': 'Otevřít přehled kamer' }, obr),
    h('figcaption', null, bouda ? '📷 Kamera Bouda/2 · poslední snímek' : '📷 Kamera u vysavačů · poslední snímek'));
  obr.addEventListener('error', () => pohled.remove());
  return pohled;
}

/** Ukázka: aby upozornění šlo vyzkoušet znovu. */
export function zapomenHlaskyPosypu(ctx) {
  try {
    for (let i = localStorage.length - 1; i >= 0; i -= 1) {
      const k = localStorage.key(i);
      if (k && (k.startsWith(`mycka.hlaskaPosyp.${ctx.ja?.id}.`) || k.startsWith(`mycka.hlaskaPosypVyzva.${ctx.ja?.id}.`) || k === klicSnih(ctx))) localStorage.removeItem(k);
    }
  } catch { /* bez úložiště */ }
}

// Sníh a teplota z přehledu kamer nejsou měřené na myčce: MyckaCam je bere po hodinách z Open-Meteo
// (model pro Kralupy, ne stanice). Proto „podle počasí“, ne „podle kamer“ ani „venku je“.
function procSnehu(p) {
  return `Podle počasí sněží${p.snih ? ` (${cislo(p.snih)} cm/h)` : ''}${Number.isFinite(p.teplota) && p.teplota <= 0 ? ` a mrzne, ${stupne(p.teplota)}` : ''}.`;
}
const procSnih = (k) => `Podle počasí padá sníh${k?.snih ? ` (${cislo(k.snih)} cm/h)` : ''}.`;
const CO_ODHRNOUT = 'Odhrň ho, ať se dá bezpečně zajet do boxů i chodit.';
/** Proč sypat kvůli mrazu – z pravidla, nebo (bez počasí) z teploty uložené u výzvy. */
const procMrazu = (pravidlo, vyzva) => popisPravidlaPosypu(pravidlo) || (Number.isFinite(vyzva?.teplota) ? `Mrzne (${stupne(vyzva.teplota)}).` : 'Mrzne.');

/** Je člověk v práci? Má teď směnu podle rozpisu, nebo mu běží docházka (píchl si PŘÍCHOD). */
export async function jeVPraci(ctx) {
  if (!ctx.ja) return false;
  const dnes = dnesISO();
  const [smeny, useky] = await Promise.all([
    ctx.data.smeny(dnes, dnes).catch(() => []),
    ctx.data.dochazka({ osoba_id: ctx.ja.id, od: pridejDny(dnes, -1) }).catch(() => []),
  ]);
  const moje = (useky || []).filter((u) => u.osoba_id === ctx.ja.id);
  return naSmene(smeny, ctx.ja.id) || Boolean(probihajiciUsek(moje, { dnes }));
}

/** Data můžou dorazit dřív, než je úvod na obrazovce – upozornění počká (nejvýš 5 s), jinak se nezobrazí. */
function kdyzNaObrazovce(uzel, fn, pokusu = 20) {
  if (uzel.isConnected) fn();
  else if (pokusu > 0) setTimeout(() => kdyzNaObrazovce(uzel, fn, pokusu - 1), 250);
}

/**
 * Hlídání sněhu a posypu na úvodu. Karta kamer a karta počasí sem posílají svá data, jak dorazí.
 * Vrací místo pro karty a funkce pro obě karty.
 */
export function hlidaniPosypu(ctx, hlavicka) {
  const misto = h('div');
  let kamery = null;
  let pocasi = null;           // data karty počasí: { namereno, hodiny, … }
  let zapisy = [];             // posypy, „není třeba“ i odhrnutí sněhu (tabulka posyp)
  let zapisyNacteny = false;   // dokud nevíme, jestli už někdo posypal nebo odhrnul, nic se nehlásí
  let dnes = null;             // výzvy k posypu a kdo je v práci (posyp_dnes, db/033)
  let dnesChyba = false;       // výzvy nejdou načíst (bez signálu, databáze bez db/033): posyp platí 6 hodin jako dřív
  let odhrnuto = false;
  let odesilam = false;
  let zakladam = false;
  let casovac = null;
  // Hlášky jen tomu, kdo je v práci. Po ťuknutí PŘÍCHOD/ODCHOD (událost mycka:dochazka) se to zjistí znovu.
  let vPraci = null;
  const overVPraci = () => (vPraci ||= (dnes?.ja_v_praci ? Promise.resolve(true) : jeVPraci(ctx).catch(() => false)));
  const nactiDnes = () => (ctx.data.posypDnes
    ? ctx.data.posypDnes().then((v) => { if (v) { dnes = v; dnesChyba = false; } }).catch(() => { dnesChyba = true; })
    : Promise.resolve().then(() => { dnesChyba = true; }));
  const poDochazce = () => {
    if (!misto.isConnected) { window.removeEventListener('mycka:dochazka', poDochazce); return; }
    vPraci = null;
    nactiDnes().finally(prepocitej);
  };
  window.addEventListener('mycka:dochazka', poDochazce);

  const kdo = (p) => (p ? ctx.jmeno(p) : '–');
  const razitko = (p) => `${formatCas(p.kdy)} · ${kdo(p.zapsal)}${p.druh === 'nesypat' ? ' (není třeba)' : ''}`;
  const naposledy = (p) => (p.druh === 'nesypat' ? `Naposledy: není třeba sypat, ${formatCas(p.kdy)} · ${kdo(p.zapsal)}` : `Naposledy posypáno: ${razitko(p)}`);
  const razitkoUzel = (kdy, osoba, nadpis = 'Posypáno') => h('div', {
    class: 'razitko-posyp', role: 'img', 'aria-label': `${nadpis} v ${formatCas(kdy)}, ${kdo(osoba)}`,
  }, h('small', null, nadpis), h('b', null, formatCas(kdy)), h('span', null, kdo(osoba)));

  const zapsat = async (zaznam, dik) => {
    if (odesilam) return;
    odesilam = true;
    try {
      const novy = await ctx.data.zapisPosyp(zaznam);
      zapisy = [novy, ...zapisy];
      // výzvy vyřídí databáze (trigger) – appka to ukáže hned
      if (dnes?.sloty && zaznam.druh !== 'odhrnuti') {
        for (const v of Object.values(dnes.sloty)) {
          if (v?.stav === 'ceka') Object.assign(v, { stav: zaznam.druh === 'nesypat' ? 'nesypat' : 'posypano', vyrizeno: novy.kdy, vyridil: novy.zapsal });
        }
      }
      toast(novy.vFronte ? `${dik} – odešle se, až bude signál.` : `${dik} ✓ Díky!`);
      prepocitej();
      if (!novy.vFronte) nactiDnes().finally(prepocitej);
    } catch (e) { ctx.chyba(e); } finally { odesilam = false; }
  };
  const odkliknout = (p) => zapsat({ druh: 'posyp', duvod: p?.duvod || 'mrzne', teplota: teplotaZapisu(p?.teplota) }, 'Posypáno');
  const nesypat = (p) => zapsat({ druh: 'nesypat', duvod: p?.duvod || 'mrzne', teplota: teplotaZapisu(p?.teplota) }, 'Není třeba sypat');
  const odhrnout = () => zapsat({ druh: 'odhrnuti', duvod: 'snezi', teplota: teplotaZapisu(kamery?.teplota) }, 'Odhrnuto');
  const pozdeji = async (slot, minut = POSYP_ODLOZIT_MIN) => {
    try {
      const v = await ctx.data.posypOdlozit(slot, minut);
      if (dnes?.sloty) dnes.sloty[slot] = { ...(dnes.sloty[slot] || {}), ...v };
      toast(`Připomenu v ${formatCas(v.odlozeno_do)} – tady i do telefonu.`);
      prepocitej();
    } catch (e) { ctx.chyba(e); }
  };

  // Posyp a sníh bez výzvy z databáze: odklad drží telefon a hláška se vrátí, až vyprší.
  const klicOdkladu = (co) => `${co}:${dnesISO()}`;
  const odlozenoMistne = (co) => odlozenoVTelefonu(ctx.ja?.id, klicOdkladu(co));
  const odlozMistne = (co, minut, klicHlasky, znovuMs) => {
    const az = odloz(ctx.ja?.id, klicOdkladu(co), minut);
    try { localStorage.setItem(klicHlasky, String(az - znovuMs)); } catch { /* bez úložiště */ }
    toast(`Připomenu v ${formatCas(az)}.`);
    prepocitej();
  };
  const odlozPosyp = (p, minut) => odlozMistne('posyp', minut, klic(ctx, p?.duvod || 'mrzne'), ZNOVU_MS);
  const odlozSnih = (minut) => odlozMistne('snih', minut, klicSnih(ctx), ZNOVU_SNIH_MS);

  const zrusit = async (x) => {
    const co = jeOdhrnuti(x) ? 'odhrnutí' : x.druh === 'nesypat' ? '„není třeba sypat“' : 'posyp';
    if (!await potvrd(`Zrušit ${co}?`, `Smaže se ťuknutí ${razitko(x)}. Hodí se jen při omylu.`, { ano: `Zrušit ${co}`, nebezpecne: true })) return;
    try {
      await ctx.data.zrusPosyp(x.id);
      zapisy = zapisy.filter((y) => y.id !== x.id);
      nactiDnes().finally(prepocitej);
    } catch (e) { ctx.chyba(e); }
  };
  const muzeZrusit = (x) => x && (ctx.spravce || (x.zapsal === ctx.ja?.id && Date.now() - Date.parse(x.zapsano || x.kdy) < 3600000));

  // Karta „hotovo“ (posypáno / odhrnuto) – zelená s razítkem, kdo a v kolik.
  const kartaHotovo = ({ trida, ikona, nadpis, popis, kdy, osoba, razitkoNadpis, dnesni = [], dnesNadpis, zrusitCo = null }) => h('section', { class: `karta posyp ${trida} hotovo`, 'aria-live': 'polite' },
    h('div', { class: 'posyp-hlava' },
      h('div', { class: 'posyp-ikona', 'aria-hidden': 'true' }, ikona),
      h('div', { class: 'hlavni' }, h('h2', null, nadpis), h('p', { class: 'popis' }, popis)),
      razitkoUzel(kdy, osoba, razitkoNadpis)),
    dnesni.length > 1 ? h('ul', { class: 'posyp-dnes', 'aria-label': dnesNadpis },
      h('li', { class: 'posyp-dnes-nadpis' }, 'Dnes:'),
      dnesni.map((x) => h('li', null, razitko(x)))) : null,
    muzeZrusit(zrusitCo) ? h('button', { class: 'tl text posyp-zrusit', onclick: () => zrusit(zrusitCo) }, 'Zrušit (omyl)') : null);

  // Karta „je potřeba posypat“: ✓ Posypáno, ⏰ Odložit a Není třeba sypat.
  const kartaVyzvy = ({ ikona, nadpis, popis, p, slot = null, vyzva = null, posledni = null, role = 'alert' }) => {
    const odlozeno = slot ? odlozenoDo(vyzva) : odlozenoMistne('posyp');
    return h('section', { class: 'karta posyp', role },
      h('div', { class: 'posyp-hlava' },
        h('div', { class: 'posyp-ikona', 'aria-hidden': 'true' }, ikona),
        h('div', { class: 'hlavni' }, h('h2', null, nadpis), h('p', { class: 'popis' }, popis))),
      h('button', { class: 'tl velke plne posyp-tl', onclick: () => odkliknout(p) }, '✓ Posypáno'),
      tlacitkoOdlozit((m) => (slot ? pozdeji(slot, m) : odlozPosyp(p, m)),
        { popis: odlozeno ? '⏰ Odložit znovu' : '⏰ Odložit', trida: 'tl svetle plne posyp-pozdeji' }),
      h('button', { class: 'tl svetle plne posyp-ne', onclick: () => nesypat(p) }, 'Není třeba sypat'),
      odlozeno ? h('p', { class: 'posyp-odlozeno' }, `⏰ Odloženo do ${formatCas(odlozeno)}${vyzva?.odlozil ? ` (${kdo(vyzva.odlozil)})` : ''} – pak se připomene znovu.`) : null,
      h('p', { class: 'posyp-posledni' }, posledni ? naposledy(posledni)
        : 'Ťukni, až bude posypáno – ostatní uvidí kdo a v kolik. Když sypat není potřeba, ťukni „Není třeba sypat“.'));
  };

  // Odklad v telefonu vyprší → překreslit (karta zase naléhavá, vyskočí hláška).
  let casovacTelefonu = null;
  function naplanujOdkladVTelefonu() {
    clearTimeout(casovacTelefonu);
    const az = [odlozenoMistne('posyp'), odlozenoMistne('snih')].filter(Boolean).sort((a, b) => a - b)[0];
    if (!az) return;
    casovacTelefonu = setTimeout(() => { if (misto.isConnected) prepocitej(); }, Math.min(az - Date.now() + 3000, 2 ** 31 - 1));
  }

  function naplanujOdklad(vyzva) {
    clearTimeout(casovac);
    const odlozeno = odlozenoDo(vyzva);
    if (!odlozeno) return;
    casovac = setTimeout(() => {
      if (!misto.isConnected) return;
      nactiDnes().finally(prepocitej);
    }, Math.min(odlozeno - Date.now() + 3000, 2 ** 31 - 1));
  }

  function prepocitej() {
    const pravidlo = pravidloPosypu(pocasi, { kamery });
    const p = posyp({ kamery, pravidlo });
    const snezi = Boolean(kamery?.snezi);
    const posypy = zapisy.filter((z) => !jeOdhrnuti(z));
    // posyp, který platí 6 hodin: při sněžení, a bez výzev (bez signálu, starší databáze) i při mrazu jako dřív
    const potreba6h = snezi || (!dnes && dnesChyba && Boolean(pravidlo?.treba));
    const s = stavPosypu({ potreba: potreba6h, posypy });
    const sn = stavPosypu({ potreba: snezi, posypy: zapisy.filter(jeOdhrnuti), platiH: ODHRNUTI_PLATI_H });
    odhrnuto = sn.hotovo;
    const v = vyzvaPosypu({ dnes, pravidlo });
    const sloty = dnes?.sloty || {};

    // výzva „po příchodu“: založí ji appka toho, kdo je v práci (databáze ji vyřídí hned, když se posypalo před chvílí)
    if (v?.zalozit && !zakladam && ctx.data.posypVyzvat && !ctx.nahled && !ctx.brigada) {
      zakladam = true;
      ctx.data.posypVyzvat('prichod', { teplota: teplotaZapisu(pravidlo?.teplota), duvod: popisPravidlaPosypu(pravidlo) })
        .then((x) => { if (x && dnes) dnes.sloty = { ...(dnes.sloty || {}), prichod: x }; })
        .catch(() => { /* bez signálu: zkusí se při dalším otevření */ })
        .finally(() => { zakladam = false; prepocitej(); });
    }

    const stav = [];
    if (kamery) stav.push(snezi ? '🌨️ sněží' : 'nesněží');
    if (pravidlo && pravidlo.teplota <= 0) stav.push('🧊 mrzne');
    if (hlavicka) {
      const ceka = v && !v.zalozit ? v.vyzva : null;
      const hotovaVyzva = !ceka ? [sloty.odchod, sloty.prichod].find((x) => x && ['posypano', 'nesypat'].includes(x.stav)) : null;
      nahrad(hlavicka, stav.length ? stav.join(' · ') : null,
        snezi && zapisyNacteny ? h('span', { class: `posyp-hlavicka${sn.hotovo ? ' hotovo' : ''}` }, sn.hotovo ? `✓ odhrnuto ${formatCas(sn.posledni.kdy)}` : '🌨️ odhrnout!') : null,
        ceka ? h('span', { class: 'posyp-hlavicka' }, odlozenoDo(ceka) ? `⏰ posyp v ${formatCas(odlozenoDo(ceka))}` : '🧂 posypat!')
          : hotovaVyzva ? h('span', { class: 'posyp-hlavicka hotovo' }, hotovaVyzva.stav === 'nesypat' ? `✓ není třeba sypat (${formatCas(hotovaVyzva.vyrizeno)})` : `✓ posypáno ${formatCas(hotovaVyzva.vyrizeno)}`)
            : potreba6h && zapisyNacteny ? h('span', { class: `posyp-hlavicka${s.hotovo ? ' hotovo' : ''}` }, s.hotovo ? `✓ posypáno ${formatCas(s.posledni.kdy)}` : '🧂 posypat!') : null);
    }
    if (!zapisyNacteny) { nahrad(misto); return; }

    // Sníh: napřed odhrnout
    let kartaSnihu = null;
    if (snezi && sn.hotovo) {
      kartaSnihu = kartaHotovo({
        trida: 'snih', ikona: '🌨️', nadpis: 'Sníh je odhrnutý', kdy: sn.posledni.kdy, osoba: sn.posledni.zapsal, razitkoNadpis: 'Odhrnuto',
        dnesni: sn.dnesni, dnesNadpis: 'Dnešní odhrnutí', zrusitCo: sn.posledni,
        popis: `Když bude pořád sněžit, ozve se znovu v ${formatCas(sn.platnyDo)}.`,
      });
    } else if (snezi) {
      kartaSnihu = h('section', { class: 'karta posyp snih', role: 'alert' },
        h('div', { class: 'posyp-hlava' },
          h('div', { class: 'posyp-ikona', 'aria-hidden': 'true' }, '🌨️'),
          h('div', { class: 'hlavni' },
            h('h2', null, 'Padá sníh – odhrnout'),
            h('p', { class: 'popis' }, `${procSnih(kamery)} ${CO_ODHRNOUT}`))),
        pohledVen(),
        h('button', { class: 'tl velke plne posyp-tl', onclick: odhrnout }, '✓ Odhrnuto'),
        tlacitkoOdlozit((m) => odlozSnih(m), { popis: odlozenoMistne('snih') ? '⏰ Odložit znovu' : '⏰ Odložit', trida: 'tl svetle plne posyp-pozdeji' }),
        odlozenoMistne('snih') ? h('p', { class: 'posyp-odlozeno' }, `⏰ Odloženo do ${formatCas(odlozenoMistne('snih'))} – pak se připomene znovu.`) : null,
        h('p', { class: 'posyp-posledni' }, sn.posledni ? `Naposledy odhrnuto: ${razitko(sn.posledni)}` : 'Ťukni, až bude odhrnuto – ostatní uvidí kdo a v kolik.'));
    }

    // Posyp: výzva z mrazu (po příchodu / před odchodem), jinak posyp při sněžení (platí 6 hodin)
    let kartaPosypu = null;
    const ceka = v && !v.zalozit ? v : null;
    if (ceka) {
      kartaPosypu = kartaVyzvy({
        ikona: '🧊', nadpis: `Je potřeba posypat ${KDY[ceka.slot]}`, p: p || { duvod: 'mrzne', teplota: ceka.vyzva?.teplota },
        slot: ceka.slot, vyzva: ceka.vyzva, posledni: s.posledni, role: snezi && !sn.hotovo ? null : 'alert',
        popis: `${procMrazu(pravidlo, ceka.vyzva)} Sype se dvakrát denně – po příchodu a před odchodem.${snezi && !sn.hotovo ? ' Nejdřív odhrnout sníh, pak posypat.' : ''}`,
      });
    } else if (potreba6h && !s.hotovo) {
      kartaPosypu = kartaVyzvy({
        ikona: snezi ? '🌨️' : '🧊', nadpis: 'Je potřeba posypat', p, posledni: s.posledni, role: snezi && !sn.hotovo ? null : 'alert',
        popis: snezi ? `${procSnehu(p)}${!sn.hotovo ? ' Nejdřív odhrnout sníh, pak posypat.' : ''}` : procMrazu(pravidlo),
      });
    } else if (potreba6h && s.hotovo) {
      kartaPosypu = s.posledni.druh === 'nesypat'
        ? kartaHotovo({
          trida: 'nesypat', ikona: '👌', nadpis: 'Sypat není potřeba', kdy: s.posledni.kdy, osoba: s.posledni.zapsal, razitkoNadpis: 'Není třeba',
          dnesni: s.dnesni, dnesNadpis: 'Dnešní posypy', zrusitCo: s.posledni,
          popis: `${kdo(s.posledni.zapsal)} zkontroloval(a), že sypat není potřeba. Když bude pořád ${snezi ? 'sněžit' : 'mrznout'}, ozve se znovu v ${formatCas(s.platnyDo)}.`,
        })
        : kartaHotovo({
          trida: '', ikona: '🧂', nadpis: 'Je posypáno', kdy: s.posledni.kdy, osoba: s.posledni.zapsal, razitkoNadpis: 'Posypáno',
          dnesni: s.dnesni, dnesNadpis: 'Dnešní posypy', zrusitCo: s.posledni,
          popis: `Když bude pořád ${snezi ? 'sněžit' : 'mrznout'}, ozve se znovu v ${formatCas(s.platnyDo)}.`,
        });
    } else if (sloty.odchod && ['posypano', 'nesypat'].includes(sloty.odchod.stav)) {
      const x = sloty.odchod;
      kartaPosypu = kartaHotovo({
        trida: x.stav === 'nesypat' ? 'nesypat' : '', ikona: x.stav === 'nesypat' ? '👌' : '🧂',
        nadpis: x.stav === 'nesypat' ? 'Před odchodem: sypat není potřeba' : 'Před odchodem posypáno',
        kdy: x.vyrizeno, osoba: x.vyridil, razitkoNadpis: x.stav === 'nesypat' ? 'Není třeba' : 'Posypáno',
        dnesni: s.dnesni, dnesNadpis: 'Dnešní posypy', zrusitCo: s.dnesni.find((y) => y.kdy === x.vyrizeno) || null,
        popis: 'Dnes je posypáno po příchodu i před odchodem (nebo sypat nebylo potřeba).',
      });
    } else if (sloty.prichod && ['posypano', 'nesypat'].includes(sloty.prichod.stav)) {
      const x = sloty.prichod;
      kartaPosypu = kartaHotovo({
        trida: x.stav === 'nesypat' ? 'nesypat' : '', ikona: x.stav === 'nesypat' ? '👌' : '🧂',
        nadpis: x.stav === 'nesypat' ? 'Po příchodu: sypat není potřeba' : 'Po příchodu posypáno',
        kdy: x.vyrizeno, osoba: x.vyridil, razitkoNadpis: x.stav === 'nesypat' ? 'Není třeba' : 'Posypáno',
        dnesni: s.dnesni, dnesNadpis: 'Dnešní posypy', zrusitCo: s.dnesni.find((y) => y.kdy === x.vyrizeno) || null,
        popis: pravidlo?.treba ? 'Před odchodem se sype znovu – appka to připomene tomu, kdo odchází poslední.' : 'Teď už sypat potřeba není.',
      });
    } else if (pravidlo?.treba) {
      // Mrzne, ale nikdo není v práci (nebo se teprve přijde): jen informace, žádná hláška
      kartaPosypu = h('section', { class: 'karta posyp info' },
        h('div', { class: 'posyp-hlava' },
          h('div', { class: 'posyp-ikona', 'aria-hidden': 'true' }, '🧊'),
          h('div', { class: 'hlavni' },
            h('h2', null, 'Mrzne – sype se dvakrát denně'),
            h('p', { class: 'popis' }, `${procMrazu(pravidlo)} Kdo přijde do práce, posype po příchodu a před odchodem – appka to připomene.`))),
        s.posledni ? h('p', { class: 'posyp-posledni' }, naposledy(s.posledni)) : null);
    }
    nahrad(misto, kartaSnihu, kartaPosypu);
    naplanujOdklad(ceka?.vyzva);
    naplanujOdkladVTelefonu();

    // Hláška: napřed sníh, posyp až po odhrnutí. Mezitím mohl už někdo ťuknout – pak nevyskočí.
    // Jen tomu, kdo je v práci (směna podle rozpisu, nebo píchnutý).
    const hlasitSnih = snezi && !odhrnuto && !odlozenoMistne('snih');
    const hlasitVyzvu = ceka && !odlozenoDo(ceka.vyzva) && !(snezi && !odhrnuto);
    const hlasitPosypSnehu = !ceka && potreba6h && (!snezi || odhrnuto) && !s.hotovo && !odlozenoMistne('posyp');
    if (!hlasitSnih && !hlasitVyzvu && !hlasitPosypSnehu) return;
    kdyzNaObrazovce(misto, async () => {
      if (!await overVPraci()) return;
      if (hlasitSnih) upozorniSnih(ctx, kamery, odhrnout, odlozSnih);
      else if (hlasitVyzvu) {
        upozorniVyzvu(ctx, { slot: ceka.slot, vyzva: ceka.vyzva, pravidlo, den: dnes?.den || dnesISO() },
          { posypano: () => odkliknout(p || { duvod: 'mrzne', teplota: ceka.vyzva?.teplota }), nesypat: () => nesypat(p || { duvod: 'mrzne' }), pozdeji: (m) => pozdeji(ceka.slot, m) });
      } else if (hlasitPosypSnehu) upozorni(ctx, p, () => odkliknout(p), () => nesypat(p), (m) => odlozPosyp(p, m));
    });
  }

  Promise.all([
    ctx.data.posypy(new Date(Date.now() - 24 * 3600000).toISOString())
      .then((x) => { zapisy = x || []; })
      .catch(() => { /* bez signálu a bez uložené kopie: hlásí se, jako by nikdo neposypal ani neodhrnul */ }),
    nactiDnes(),
  ]).finally(() => { zapisyNacteny = true; prepocitej(); });

  return {
    misto,
    priKamerach: (stavKamer) => { kamery = pocasiZKamer(stavKamer?.pocasi); prepocitej(); },
    // Karta počasí: naměřeno na stanici ČHMÚ a předpověď od teď (pravidlo posypu, logika.js).
    priPocasi: (v) => { pocasi = v || null; prepocitej(); },
  };
}

/**
 * Mrzne a odchází poslední, kdo je v práci: napřed posyp (Michal 6. 12.: „musí se sypat … před odchodem z práce“).
 * Volá se po potvrzení ODCHODU; vrací true = zapsat odchod, false = ještě neodchází (Zpět). Bez signálu nebo bez
 * počasí nikoho nezdržuje (true).
 */
export async function posypPredOdchodem(ctx) {
  if (!ctx.ja || ctx.nahled || ctx.brigada || !ctx.data.posypDnes) return true;
  try {
    const [p, dnes, provoz] = await Promise.all([sLimitem(() => ctx.data.pocasi()), sLimitem(() => ctx.data.posypDnes()), sLimitem(() => ctx.data.provoz?.())]);
    if (!dnes?.posledni) return true;   // ještě tu někdo zůstává – sype ten, kdo odchází poslední
    const v = p ? { ...(pocasiNa24h(p) || {}), namereno: namerenoCerstve(p) } : null;
    const pravidlo = pravidloPosypu(v, { kamery: pocasiZKamer(provoz?.pocasi) });
    if (!pravidlo?.treba) return true;
    const vyzva = dnes.sloty?.odchod || await sLimitem(() => ctx.data.posypVyzvat('odchod', { teplota: teplotaZapisu(pravidlo.teplota), duvod: popisPravidlaPosypu(pravidlo) }));
    if (vyzva?.stav !== 'ceka') return true;   // posypáno před chvílí – vyřízeno
    const akce = await panel({
      titulek: '🧂 Než odejdeš: posyp',
      podtitulek: `${popisPravidlaPosypu(pravidlo)} Odcházíš poslední – posyp před odchodem, ať v noci nikdo neuklouzne. Pak ťukni „Posypáno“.`,
      obsah: (zavrit) => h('div', null,
        h('button', { class: 'tl velke plne posyp-tl', style: { width: '100%' }, onclick: () => zavrit('posypano') }, '✓ Posypáno – odcházím'),
        h('button', { class: 'tl svetle plne posyp-ne', style: { width: '100%', marginTop: '8px' }, onclick: () => zavrit('nesypat') }, 'Není třeba sypat – odcházím'),
        h('button', { class: 'tl text', style: { width: '100%', marginTop: '8px' }, onclick: () => zavrit(null) }, 'Zpět – ještě neodcházím')),
    });
    if (akce !== 'posypano' && akce !== 'nesypat') return false;
    await ctx.data.zapisPosyp({ druh: akce === 'nesypat' ? 'nesypat' : 'posyp', duvod: 'mrzne', teplota: teplotaZapisu(pravidlo.teplota) });
    toast(akce === 'nesypat' ? 'Není třeba sypat ✓' : 'Posypáno ✓ Díky!');
    return true;
  } catch {
    return true;   // posyp nesmí zablokovat odchod
  }
}

/** Noční klid z Nastavení (správce ho mění ve Správě); dokud se nastavení nenačte, platí výchozí 20–7 h. */
export const nocniKlid = (ctx) => jeNocniKlid(ctx.zaklad?.nastaveni?.nocni_klid ?? NASTAVENI.nocni_klid);

// Hláška nejvýš jednou za `znovuMs` pro každého (v telefonu se pamatuje, kdy naposledy vyskočila).
// V nočním klidu nevyskočí vůbec (a nezapamatuje se, takže vyskočí, až klid skončí).
function smiHlasit(ctx, k, znovuMs) {
  if (nocniKlid(ctx)) return false;
  let posledni = 0;
  try { posledni = Number(localStorage.getItem(k)) || 0; } catch { /* bez úložiště */ }
  if (Date.now() - posledni < znovuMs || document.querySelector('.zaclona')) return false;
  try { localStorage.setItem(k, String(Date.now())); } catch { /* bez úložiště */ }
  try { navigator.vibrate?.([200, 100, 200]); } catch { /* bez vibrací */ }
  return true;
}

async function upozorniSnih(ctx, kamery, odhrnout, odlozit) {
  if (!smiHlasit(ctx, klicSnih(ctx), ZNOVU_SNIH_MS)) return;
  const akce = await panel({
    titulek: '🌨️ Padá sníh – musí se odhrnout',
    podtitulek: `${procSnih(kamery)} ${CO_ODHRNOUT} Pak ťukni „Odhrnuto“ – ostatní uvidí, že je hotovo.`,
    obsah: (zavrit) => h('div', { class: 'okno-odklad' },
      pohledVen(),
      h('button', { class: 'tl velke plne posyp-tl', onclick: () => zavrit('odhrnuto') }, '✓ Odhrnuto'),
      tlacitkoOdlozit((m) => zavrit({ odlozit: m }))),
  });
  if (akce === 'odhrnuto') await odhrnout();
  else if (akce?.odlozit) odlozit(akce.odlozit);
}

/** Tři tlačítka hlášky posypu: ✓ Posypáno, ⏰ Odložit (volba doby), Není třeba sypat. */
const tlacitkaPosypu = (zavrit) => h('div', { class: 'okno-odklad' },
  h('button', { class: 'tl velke plne posyp-tl', onclick: () => zavrit('posypano') }, '✓ Posypáno'),
  tlacitkoOdlozit((m) => zavrit({ odlozit: m })),
  h('button', { class: 'tl svetle velke plne', onclick: () => zavrit('nesypat') }, 'Není třeba sypat'));

// Posyp při sněžení (po odhrnutí), bez výzev i při mrazu: hláška nejvýš jednou za 6 hodin.
async function upozorni(ctx, p, odkliknout, nesypat, odlozit) {
  if (!smiHlasit(ctx, klic(ctx, p.duvod), ZNOVU_MS)) return;
  const akce = await panel({
    titulek: p.duvod === 'snezi' ? '🌨️ Sněží – je potřeba posypat' : '🧊 Mrzne – je potřeba posypat',
    podtitulek: `${p.duvod === 'snezi' ? procSnehu(p) : procMrazu(p.pravidlo)} Posyp, ať nikdo neuklouzne. Pak ťukni „Posypáno“ – ostatní uvidí, že je hotovo. `
      + 'Když sypat není potřeba, ťukni „Není třeba sypat“.',
    obsah: tlacitkaPosypu,
  });
  if (akce === 'posypano') await odkliknout();
  else if (akce === 'nesypat') await nesypat();
  else if (akce?.odlozit) odlozit(akce.odlozit);
}

// Výzva z mrazu (po příchodu / před odchodem): hláška jednou na výzvu a na každý odklad.
async function upozorniVyzvu(ctx, { slot, vyzva, pravidlo, den }, { posypano, nesypat, pozdeji }) {
  if (!smiHlasit(ctx, klicVyzvy(ctx, den, slot, vyzva?.odlozeno_do), 24 * 3600000)) return;
  const akce = await panel({
    titulek: `🧂 Posyp ${KDY[slot]}`,
    podtitulek: `${procMrazu(pravidlo, vyzva)} Sype se dvakrát denně – po příchodu a před odchodem. Pak ťukni „Posypáno“ – ostatní uvidí, že je hotovo.`,
    obsah: tlacitkaPosypu,
  });
  if (akce === 'posypano') await posypano();
  else if (akce === 'nesypat') await nesypat();
  else if (akce?.odlozit) await pozdeji(akce.odlozit);
}
