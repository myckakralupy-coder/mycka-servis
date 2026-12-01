// Sud RIMu a dnešní míchání: appka každé ráno spočítá kanystr podle stavu sudu a předpovědi ČHMÚ.
// Stav sudu = poslední kalibrace refraktometrem − spotřeba podle aut z kamer (litry na auto) + dolité kanystry.
// Cíl = nejnižší teplota na 24 h, dolů na celý stupeň, bez rezervy (postup Michal 29. 11. 2026).
import { h, panel, potvrd, toast, nahrad } from '../ui.js';
import {
  rimStavSudu, rimRecept, rimCil, rimZPredpovedi, rimPodilZeStupnu, rimNavrhSpotreby, ochranaRim,
  RIM_SUD, RIM_KANYSTR, RIM_VYCHOZI_SPOTREBA, formatDatum, formatCas, dnesISO, pridejDny,
} from '../logika.js';

const cz = (x, des = 1) => new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: des }).format(x);
const l = (x) => `${cz(x)} l`;
const proc = (podil) => `${cz(podil * 100)} %`;
const doStupnu = (t) => (t == null ? 'ani 0 °C' : `do ${t < 0 ? `−${-t}` : t} °C`);
const stupne = (t) => `${t < 0 ? '−' : ''}${cz(Math.abs(t))} °C`;
function kdy(ts) {
  const den = dnesISO(new Date(ts));
  const dnes = dnesISO();
  const kdyDen = den === dnes ? 'dnes' : den === pridejDny(dnes, 1) ? 'zítra' : den === pridejDny(dnes, -1) ? 'včera' : formatDatum(den);
  return `${kdyDen} ${formatCas(ts)}`;
}

/** Všechno pro dnešní míchání: předpověď, cíl, stav sudu a recept. null, když chybí kalibrace sudu. */
export async function nactiSud(ctx, { ted = new Date(), pocasi } = {}) {
  const [p, navstevnost, kalibrace, michani] = await Promise.all([
    pocasi !== undefined ? pocasi : ctx.data.pocasi().catch(() => null), ctx.data.navstevnost().catch(() => null),
    ctx.data.rimKalibrace().catch(() => []), ctx.data.rimMichani().catch(() => []),
  ]);
  const spotreba = { ...RIM_VYCHOZI_SPOTREBA, ...(ctx.zaklad?.nastaveni?.rim_spotreba || {}) };
  const stav = rimStavSudu({ kalibrace, michani, navstevnost, spotreba, ted });
  const predpoved = p ? rimZPredpovedi(p, ted) : null;
  const cil = predpoved ? rimCil(predpoved.min.t) : null;
  return {
    stav, predpoved, cil, recept: stav && cil ? rimRecept(stav, cil) : null, kalibrace, michani, navstevnost, spotreba,
    navrh: rimNavrhSpotreby({ kalibrace, michani, navstevnost }),
  };
}

/** Krátce pro úvod a dlaždici: co dnes do kanystru. */
export function kratkyRecept(sud) {
  const r = sud?.recept;
  if (!r) return null;
  if (!r.dolevat) return r.staci ? `Dnes nedolévat – v sudu je ${l(sud.stav.objem)}, směs stačí` : `Dnes nedolévat (sud ${l(sud.stav.objem)}) – přilij ${l(r.prilit)} koncentrátu`;
  if (sud.cil?.nadNulou) return 'Nemrzne – kanystr bez nemrzky';
  return r.koncentrat ? `Do kanystru ${l(r.koncentrat)} koncentrátu + ${l(r.voda)} vody` : 'Do kanystru bez nemrzky – v sudu je jí dost';
}

/** Karta na obrazovce Ředění RIMu. */
export function kartaSudu(ctx) {
  const karta = h('section', { class: 'karta rim-sud-karta' }, h('h2', null, '🛢️ Sud a dnešní míchání'), h('p', { class: 'popis' }, 'Počítám stav sudu…'));
  const obnov = () => nactiSud(ctx).then((sud) => vykresli(ctx, karta, sud, obnov)).catch((e) => nahrad(karta, h('h2', null, '🛢️ Sud a dnešní míchání'), h('p', { class: 'chyba-text' }, e.message)));
  obnov();
  return karta;
}

function vykresli(ctx, karta, sud, obnov) {
  const { stav, predpoved, cil, recept } = sud;
  const zmerit = h('button', { class: 'tl svetle', type: 'button', onclick: async () => { if (await zmeritSud(ctx, sud)) obnov(); } }, '📏 Změřit sud');
  // Kolik koncentrátu má být dnes v plném sudu 120 l (Michal 1. 12.: „neukazuje, kolik má být na tento den ve 120 l sudu“)
  const naDnes = predpoved && cil && !cil.nadNulou
    ? h('p', { class: 'rim-sud-dnes' }, `Na dnes (nejníž ${stupne(predpoved.min.t)}, ${kdy(predpoved.min.cas)}) má být v sudu 120 l `,
      h('b', null, `${l(cil.podil * RIM_SUD)} koncentrátu`), ` (${proc(cil.podil)}, ${doStupnu(cil.teplota)}).`)
    : predpoved && cil?.nadNulou ? h('p', { class: 'rim-sud-dnes' }, `Na dnes nejníž ${stupne(predpoved.min.t)} – nemrzne, v sudu nemrzka být nemusí.`) : null;
  if (!stav) {
    nahrad(karta, h('h2', null, '🛢️ Sud a dnešní míchání'),
      naDnes,
      h('p', { class: 'popis' }, 'Nejdřív změř sud refraktometrem (a kolik litrů v něm je). Od té doby appka sama počítá, co v sudu zbývá, a každý den, co dát do kanystru.'),
      h('div', { class: 'tlacitka' }, zmerit));
    return;
  }
  const vydrzi = ochranaRim(stav.podil);
  const cilText = !predpoved ? 'Předpověď ČHMÚ teď není – cíl zadej v tabulce níž.'
    : cil.nadNulou ? `nejníž ${stupne(predpoved.min.t)} – nemrzne, nemrzka netřeba.`
      : `nejníž ${stupne(predpoved.min.t)} (${kdy(predpoved.min.cas)}) → ${doStupnu(cil.teplota)} = ${proc(cil.podil)}`;
  let receptUzel = null;
  if (recept?.dolevat) {
    const casti = [[recept.mafra, 'mafra', 'MA-FRA Power Wheel'], [recept.ehrle, 'ehrle', 'Ehrle WheelCleaner'], [recept.koncentrat, 'koncentrat', 'Koncentrát −80'], [recept.voda, 'voda', 'Voda']];
    receptUzel = h('div', { class: 'rim-recept' },
      h('p', { class: 'rim-hlavni' }, recept.koncentrat ? [h('b', null, l(recept.koncentrat)), ' koncentrátu do kanystru'] : h('strong', null, 'Kanystr bez koncentrátu')),
      h('ul', { class: 'rim-slozeni' }, casti.map(([x, trida, nazev]) => h('li', null, h('i', { class: `rim-vrstva ${trida}` }), h('span', null, nazev), h('b', null, l(x))))),
      h('p', { class: 'popis' }, cil.nadNulou ? 'Nemrzne – stačí základ bez nemrzky.'
        : recept.koncentrat ? `Potřeba ${l(recept.potrebaCelkem)} koncentrátu v ${l(recept.objemPo)}, v sudu je ${l(recept.vSudu)}.`
          : `Stačilo by ${l(recept.potrebaCelkem)} koncentrátu, v sudu je ${l(recept.vSudu)}.`,
      ` Po dolití ${l(recept.objemPo)}, ${proc(recept.podilPo)} → vydrží ${doStupnu(recept.ochranaPo)}.`),
      recept.nestaci ? h('div', { class: 'pruh varovani' }, '⚠️', h('div', null, `Ani 20 l koncentrátu nestačí na ${doStupnu(cil.teplota)} – po dolití jen ${doStupnu(recept.ochranaPo)}. Přilij do sudu ještě čistý koncentrát (tabulka „Přilít do sudu“ níž).`)) : null);
  } else if (recept) {
    receptUzel = h('div', { class: 'rim-recept' },
      h('p', { class: 'rim-hlavni' }, h('strong', null, 'Dnes kanystr nedolévat')),
      h('p', { class: 'popis' }, `V sudu je ${l(stav.objem)}, kanystr ${RIM_KANYSTR} l by se do ${RIM_SUD} l nevešel.`),
      recept.staci ? h('p', { class: 'rim-pridat ok' }, `✓ Směs v sudu (${proc(recept.podilTed)}) vydrží ${doStupnu(recept.ochranaTed)} – stačí.`)
        : h('div', { class: 'pruh varovani' }, '⚠️', h('div', null, `Směs v sudu vydrží jen ${doStupnu(recept.ochranaTed)}. `,
          recept.prilitSeVejde ? ['Přilij ', h('b', null, `${l(recept.prilit)} čistého koncentrátu`), ` → ${doStupnu(cil.teplota)}.`]
            : `Na ${doStupnu(cil.teplota)} by bylo potřeba ${l(recept.prilit)} koncentrátu a to se nevejde – odeber trochu směsi.`)));
  }
  const namichano = recept?.dolevat ? h('button', { class: 'tl zelene plne', type: 'button', onclick: async () => { if (await zapsatMichani(ctx, recept)) obnov(); } }, '✓ Namícháno a dolito') : null;
  const posledni = stav.posledniUdalost;
  nahrad(karta,
    h('h2', null, '🛢️ Sud a dnešní míchání'),
    naDnes,
    h('div', { class: 'rim-sud-stav' },
      h('div', null, h('span', null, 'V sudu (odhad)'), h('b', null, l(stav.objem))),
      h('div', null, h('span', null, 'Koncentrátu'), h('b', null, proc(stav.podil))),
      h('div', null, h('span', null, 'Vydrží'), h('b', null, doStupnu(vydrzi)))),
    h('p', { class: 'rim-sud-odkdy' }, `Od kalibrace ${kdy(stav.od.cas)} (${stav.od.objem != null ? `${l(Number(stav.od.objem))}, ` : ''}${proc(Number(stav.od.podil))}): `
      + (ctx.spravce ? `${cz(stav.aut, 0)} aut × ${cz(stav.naAuto, 3)} l = ${l(stav.spotrebovano)} spotřeba` : `spotřeba podle provozu ${l(stav.spotrebovano)}`)
      + `${stav.dolito ? `, dolito ${l(stav.dolito)}` : ''}.`
      + `${posledni !== stav.od ? ` Naposledy ${posledni.druh === 'michani' ? 'dolito' : 'změřeno'} ${kdy(posledni.cas)}.` : ''}`),
    h('p', { class: 'rim-sud-cil' }, h('b', null, 'Cíl na 24 h: '), cilText),
    receptUzel,
    h('div', { class: 'tlacitka' }, namichano, zmerit),
    historie(ctx, sud, obnov),
    ctx.spravce ? spotrebaUzel(ctx, sud, obnov) : null);
}

function historie(ctx, sud, obnov) {
  const zaznamy = [
    ...sud.kalibrace.map((k) => ({ ...k, druh: 'kalibrace' })), ...sud.michani.map((m) => ({ ...m, druh: 'michani' })),
  ].sort((a, b) => (a.cas < b.cas ? 1 : -1)).slice(0, 12);
  if (!zaznamy.length) return null;
  const smi = (x) => ctx.spravce || (x.zapsal === ctx.ja?.id && Date.now() - Date.parse(x.zapsano) < 24 * 3600e3);
  return h('details', { class: 'rim-historie' },
    h('summary', null, 'Měření a dolité kanystry'),
    h('ul', { class: 'seznam' }, zaznamy.map((x) => h('li', { class: 'radek' },
      h('div', { class: 'hlavni' },
        h('div', { class: 'nazev' }, x.druh === 'kalibrace'
          ? `📏 ${x.objem != null ? `${l(Number(x.objem))}, ` : ''}${proc(Number(x.podil))}${x.stupne != null ? ` (refraktometr ${stupne(Number(x.stupne))})` : ''}`
          : `🧪 Dolito ${l(Number(x.doliti))}, z toho ${l(Number(x.koncentrat))} koncentrátu`),
        h('div', { class: 'vedlejsi' }, `${kdy(x.cas)}${x.zapsal ? ` · ${ctx.jmeno(x.zapsal)}` : ''}${x.poznamka ? ` · ${x.poznamka}` : ''}`)),
      smi(x) ? h('button', {
        class: 'trzby-smazat', type: 'button', 'aria-label': 'Smazat zápis',
        onclick: async () => {
          if (!await potvrd('Smazat zápis?', 'Stav sudu se přepočítá bez něj.', { ano: 'Smazat', nebezpecne: true })) return;
          try {
            await (x.druh === 'kalibrace' ? ctx.data.smazRimKalibraci(x.id) : ctx.data.smazRimMichani(x.id));
            toast('Smazáno');
            obnov();
          } catch (e) { ctx.chyba(e); }
        },
      }, '✕') : null))));
}

/**
 * Korekce spotřeby RIMu podle návštěvnosti (jen správce): kolik litrů ze sudu spotřebuje jedno auto z kamer.
 * Krokování ± 0,01 l s náhledem, kolik by teď v sudu bylo; návrh z posledních dvou kalibrací s objemem.
 */
function spotrebaUzel(ctx, sud, obnov) {
  const { navrh, spotreba } = sud;
  const vychozi = RIM_VYCHOZI_SPOTREBA.naAuto;
  const prumer = Number(sud.navstevnost?.na_den) || 79;
  const zaokrouhli = (x) => Math.round(x * 1000) / 1000;
  let hodnota = zaokrouhli(spotreba.naAuto);
  const vstup = h('input', {
    class: 'vstup rim-korekce-vstup', inputmode: 'decimal', 'aria-label': 'Litrů RIMu na jedno auto',
    oninput: () => { const x = Number(String(vstup.value).replace(',', '.')); if (x > 0 && x < 2) { hodnota = zaokrouhli(x); prekresli(false); } },
  });
  const nahled = h('p', { class: 'rim-korekce-nahled', 'aria-live': 'polite' });
  const ulozitTl = h('button', { class: 'tl zelene plne', type: 'button', onclick: () => ulozit(hodnota) }, 'Uložit korekci');
  const ulozit = async (naAuto) => {
    try {
      await ctx.data.ulozNastaveni('rim_spotreba', { naAuto });
      if (ctx.zaklad?.nastaveni) ctx.zaklad.nastaveni.rim_spotreba = { naAuto };
      toast('Korekce spotřeby uložena ✓');
      obnov();
    } catch (e) { ctx.chyba(e); }
  };
  function prekresli(doVstupu = true) {
    if (doVstupu) vstup.value = cz(hodnota, 3);
    const zmena = Math.round((hodnota / vychozi - 1) * 100);
    const stav = rimStavSudu({ kalibrace: sud.kalibrace, michani: sud.michani, navstevnost: sud.navstevnost, spotreba: { naAuto: hodnota } });
    nahrad(nahled,
      `≈ ${l(hodnota * prumer)} za den při průměrných ${cz(prumer, 0)} autech`,
      zmena ? ` · ${zmena > 0 ? '+' : '−'}${Math.abs(zmena)} % proti výchozí ${cz(vychozi, 2)} l` : ' · výchozí',
      stav ? h('br') : null, stav ? `V sudu by teď bylo ${l(stav.objem)}.` : null);
    ulozitTl.hidden = Math.abs(hodnota - spotreba.naAuto) < 0.0005;
  }
  const krok = (o) => h('button', {
    class: 'tl svetle', type: 'button', 'aria-label': o > 0 ? 'Spotřeba víc o 0,01 l' : 'Spotřeba míň o 0,01 l',
    onclick: () => { hodnota = zaokrouhli(Math.min(1.99, Math.max(0.01, hodnota + o))); prekresli(); },
  }, o > 0 ? '+' : '−');
  prekresli();
  return h('div', { class: 'rim-spotreba' },
    h('h3', null, 'Korekce spotřeby podle návštěvnosti'),
    h('p', { class: 'vedlejsi' }, 'Kolik litrů směsi ze sudu spotřebuje jedno auto z kamer. Když je v sudu víc, než appka ukazuje, uber; když míň, přidej.'),
    h('div', { class: 'rim-korekce' }, krok(-0.01), h('label', null, vstup, h('span', null, 'l na auto')), krok(0.01)),
    nahled,
    ulozitTl,
    navrh && Math.abs(navrh.naAuto - spotreba.naAuto) >= 0.005 ? h('div', { class: 'pruh info' }, '📏', h('div', null,
      `Podle posledních dvou kalibrací (${kdy(navrh.od)} → ${kdy(navrh.do)}) vychází ${cz(navrh.naAuto, 3)} l na auto `
      + `(${l(navrh.spotreba)} na ${cz(navrh.aut, 0)} aut). `,
      h('button', { class: 'tl text', type: 'button', onclick: () => ulozit(navrh.naAuto) }, 'Použít'))) : null);
}

/** Zápis „namícháno a dolito“: koncentrát podle receptu (jde upravit, kdyby se dalo jinak). */
async function zapsatMichani(ctx, recept) {
  const koncentrat = h('input', { class: 'vstup', inputmode: 'decimal', value: String(recept.koncentrat).replace('.', ','), 'aria-label': 'Kolik litrů koncentrátu bylo v kanystru' });
  const poznamka = h('input', { class: 'vstup', placeholder: 'Nepovinné', 'aria-label': 'Poznámka k míchání' });
  const zprava = h('div');
  return Boolean(await panel({
    titulek: 'Namícháno a dolito do sudu',
    podtitulek: `Kanystr ${RIM_KANYSTR} l. Kdyby se dalo jiné množství koncentrátu, oprav ho – appka s ním počítá dál.`,
    obsah: (zavrit) => h('div', null,
      h('label', { class: 'pole' }, h('span', { class: 'label' }, 'Koncentrátu −80 v kanystru (l)'), koncentrat),
      h('label', { class: 'pole' }, h('span', { class: 'label' }, 'Poznámka'), poznamka),
      zprava,
      h('button', {
        class: 'tl zelene velke plne', type: 'button',
        onclick: async () => {
          const x = Number(String(koncentrat.value).replace(',', '.'));
          if (!(x >= 0 && x <= 20)) { nahrad(zprava, h('p', { class: 'chyba-text' }, 'Koncentrátu 0–20 l.')); return; }
          try {
            const v = await ctx.data.ulozRimMichani({ koncentrat: Math.round(x * 10) / 10, doliti: RIM_KANYSTR, poznamka: poznamka.value.trim() });
            toast(v?.vFronte ? 'Zapsáno v telefonu – odešle se, až bude signál.' : 'Zapsáno ✓');
            zavrit(true);
          } catch (e) { nahrad(zprava, h('p', { class: 'chyba-text' }, e.message)); }
        },
      }, 'Zapsat')),
  }));
}

/** Kalibrace refraktometrem: podíl (v % nebo ve °C ze stupnice) a nepovinně kolik litrů v sudu je. */
async function zmeritSud(ctx, sud) {
  let veStupnich = true;
  const objem = h('input', { class: 'vstup', inputmode: 'decimal', placeholder: sud?.stav ? `odhad ${cz(sud.stav.objem, 0)}` : 'např. 100', 'aria-label': 'Kolik litrů je v sudu' });
  const hodnota = h('input', { class: 'vstup', inputmode: 'decimal', placeholder: '−15', 'aria-label': 'Co ukazuje refraktometr' });
  const jednotka = h('div', { class: 'trzby-druhy dva', role: 'radiogroup', 'aria-label': 'Stupnice refraktometru' });
  const nahled = h('p', { class: 'popis', 'aria-live': 'polite' });
  const poznamka = h('input', { class: 'vstup', placeholder: 'Nepovinné', 'aria-label': 'Poznámka k měření' });
  const zprava = h('div');
  const cislo = (t) => (String(t).trim() === '' ? null : Number(String(t).replace(',', '.').replace('−', '-')));
  const podil = () => {
    const x = cislo(hodnota.value);
    if (x == null || !Number.isFinite(x)) return null;
    return veStupnich ? rimPodilZeStupnu(x > 0 ? -x : x) : x / 100;
  };
  const prekresli = () => {
    nahrad(jednotka, [[true, '°C', 'stupnice bod tuhnutí'], [false, '%', 'podíl koncentrátu']].map(([v, nazev, popis]) => h('button', {
      type: 'button', role: 'radio', 'aria-checked': String(veStupnich === v), class: veStupnich === v ? 'vybrany' : '',
      onclick: () => { veStupnich = v; hodnota.placeholder = v ? '−15' : '28'; prekresli(); },
    }, h('b', null, nazev), h('small', null, popis))));
    const p = podil();
    nahled.textContent = p == null ? '' : `= ${proc(p)} koncentrátu → vydrží ${doStupnu(ochranaRim(p))}`;
  };
  hodnota.addEventListener('input', prekresli);
  prekresli();
  return Boolean(await panel({
    titulek: '📏 Změřit sud',
    podtitulek: 'Promíchej sud, kápni na refraktometr a zapiš, co ukazuje. Objem je nepovinný – bez něj appka nechá svůj odhad.',
    obsah: (zavrit) => h('div', null,
      jednotka,
      h('label', { class: 'pole' }, h('span', { class: 'label' }, 'Refraktometr ukazuje'), hodnota), nahled,
      h('label', { class: 'pole' }, h('span', { class: 'label' }, 'Kolik litrů je v sudu (nepovinné)'), objem),
      h('label', { class: 'pole' }, h('span', { class: 'label' }, 'Poznámka'), poznamka),
      zprava,
      h('button', {
        class: 'tl zelene velke plne', type: 'button',
        onclick: async () => {
          const p = podil();
          const v = cislo(objem.value);
          if (p == null || !(p >= 0 && p <= 1)) { nahrad(zprava, h('p', { class: 'chyba-text' }, veStupnich ? 'Zadej stupně z refraktometru, např. −15.' : 'Zadej procento 0–100.')); return; }
          if (v != null && !(v >= 0 && v <= 200)) { nahrad(zprava, h('p', { class: 'chyba-text' }, 'Objem 0–200 l.')); return; }
          if (v == null && !sud?.stav) { nahrad(zprava, h('p', { class: 'chyba-text' }, 'Při prvním měření zadej i objem sudu.')); return; }
          try {
            const ulozeno = await ctx.data.ulozRimKalibraci({
              objem: v, podil: Math.round(p * 100000) / 100000, stupne: veStupnich ? cislo(hodnota.value) : null, poznamka: poznamka.value.trim(),
            });
            toast(ulozeno?.vFronte ? 'Měření je v telefonu – odešle se, až bude signál.' : 'Měření zapsáno ✓');
            zavrit(true);
          } catch (e) { nahrad(zprava, h('p', { class: 'chyba-text' }, e.message)); }
        },
      }, 'Zapsat měření')),
  }));
}
