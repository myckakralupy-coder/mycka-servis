// Voda a energie (Michal 12. 12.): 💧 vodoměr – stav zapíše kdokoli z týmu, appka spočítá spotřebu;
// 🧾 vyúčtování energií od pronajímatele (jen správce) – faktury z e-mailu (skript Gmailu → funkce vyuctovani)
// nebo nahrané PDF, kontrola vody proti vodoměru a náklady na motohodinu.
// Elektroměr zatím ne (Michal: „v odečtech vynech elektriku zatím“).
// 📈 Rozbor (jen správce, Michal 12. 12.): vývoj spotřeby a cen za jednotku spolu s provozem (motohodiny, auta z kamer,
// tržby) a nestandardní výkyvy, ať jde odhalit únik. Výkyvy hlásí i databáze hlídači (db/043) – oznámení do telefonu.
import { h, panel, potvrd, toast, prazdne, nahrad, vyber } from '../ui.js';
import { hlavicka, obrazovka, pruhUkazky } from './spolecne.js';
import {
  radaVodomeru, kontrolaVodomeru, neobvyklyVodomer, vodaPoMesicich, rozborVyuctovani, nazevMesice, formatKc, formatDatum, formatCas,
  dnesISO, pridejDny, prehledEnergii, vykyvyEnergii, intervalyVodomeru, trzbaPodlePocitadel, median,
} from '../logika.js';

const cz = (x, des = 2) => (x == null ? '–' : new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: des }).format(x));
const ZDROJ = { email: 'z e-mailu', notion: 'z Notionu', rucne: 'ručně' };

export async function obrazovkaEnergie(ctx, zalozka = null) {
  const tab = ctx.spravce && ['vyuctovani', 'rozbor'].includes(zalozka) ? zalozka : 'vodomer';
  const vodomer = await ctx.data.vodomer();
  const obsah = tab === 'vyuctovani' ? await prehledVyuctovani(ctx, vodomer) : tab === 'rozbor' ? await rozborEnergii(ctx, vodomer) : kartaVodomeru(ctx, vodomer);
  return h('div', null,
    hlavicka(ctx, 'Voda a energie', { zpet: '/vice' }),
    obrazovka(
      pruhUkazky(ctx),
      ctx.spravce ? h('nav', { class: 'zalozky' },
        h('a', { href: '#/energie', class: tab === 'vodomer' ? 'aktivni' : '' }, '💧 Vodoměr'),
        h('a', { href: '#/energie/vyuctovani', class: tab === 'vyuctovani' ? 'aktivni' : '' }, '🧾 Vyúčtování'),
        h('a', { href: '#/energie/rozbor', class: tab === 'rozbor' ? 'aktivni' : '' }, '📈 Rozbor')) : null,
      obsah));
}

/** Data rozboru: vyúčtování, vodoměr, motohodiny, tržby podle počítadel a auta z kamer. */
async function dataRozboru(ctx, vodomer, seznam = null) {
  const [vyuctovani, odecty, nav] = await Promise.all([
    seznam ? seznam : ctx.data.vyuctovani(), ctx.data.odecty({ od: pridejDny(ctx.dnes, -800) }).catch(() => []), ctx.data.navstevnost().catch(() => null),
  ]);
  const roky = [...new Set(vyuctovani.map((v) => Number(v.obdobi.slice(0, 4))))];
  const historie = ctx.zaklad?.nastaveni?.spravce_trzby_historie || {};
  const trzby = {};
  await Promise.all(roky.map(async (rok) => {
    const radky = await ctx.data.trzby(rok).catch(() => []);
    trzbaPodlePocitadel(radky, historie[rok]).forEach((kc, i) => { if (kc != null) trzby[`${rok}-${String(i + 1).padStart(2, '0')}`] = kc; });
  }));
  const mesice = prehledEnergii(vyuctovani, { vodomer, odecty, trzby, nav });
  return { mesice, odecty, vykyvy: vykyvyEnergii(mesice, { vodomer, odecty, dnes: ctx.dnes }) };
}

// =====================================================================
// Vodoměr
// =====================================================================
function kartaVodomeru(ctx, odecty) {
  const rada = radaVodomeru(odecty);
  const posledni = rada[rada.length - 1] || null;
  const pise = !ctx.nahled;

  const stav = h('input', {
    class: 'vstup velky', type: 'number', inputmode: 'decimal', min: '0', step: 'any',
    placeholder: posledni ? `naposledy ${cz(posledni.stav)}` : 'stav v m³', 'aria-label': 'Stav vodoměru v m³',
  });
  const datum = h('input', { class: 'vstup', type: 'date', value: ctx.dnes, max: ctx.dnes, 'aria-label': 'Den odečtu' });
  const poznamka = h('input', { class: 'vstup', placeholder: 'Poznámka (nepovinné)', maxlength: '300', 'aria-label': 'Poznámka' });
  const zprava = h('div', { class: 'napoveda', 'aria-live': 'polite' });
  const tl = h('button', { class: 'tl plne velke', type: 'button' }, '💧 Zapsat stav');
  tl.onclick = async () => {
    const hodnota = Number(String(stav.value).replace(',', '.'));
    const den = datum.value || ctx.dnes;
    if (stav.value === '' || Number.isNaN(hodnota)) { stav.classList.add('chyba'); return; }
    const chybaStavu = kontrolaVodomeru(odecty, den, hodnota);
    if (chybaStavu) { nahrad(zprava, h('span', { class: 'chyba-text' }, chybaStavu)); return; }
    const pozor = neobvyklyVodomer(odecty, den, hodnota);
    if (pozor && !await potvrd('Opravdu tolik?', pozor, { ano: 'Zapsat i tak' })) return;
    if (odecty.some((o) => o.datum === den)
      && !await potvrd('Přepsat odečet?', `Na ${formatDatum(den, true)} už je zapsaný stav – nahradit ho?`, { ano: 'Přepsat' })) return;
    tl.disabled = true;
    try {
      const v = await ctx.data.ulozVodomer({ datum: den, stav: hodnota, poznamka: poznamka.value.trim() || null });
      toast(v?.vFronte ? 'Zapsáno – odešle se, až bude signál.' : 'Stav vodoměru zapsán 💧');
      ctx.obnov();
    } catch (e) { tl.disabled = false; ctx.chyba(e); }
  };

  const odPosledniho = posledni ? `Naposledy ${cz(posledni.stav)} m³ · ${formatDatum(posledni.datum, true)}${posledni.zapsal ? ` · ${ctx.jmeno(posledni.zapsal)}` : ''}` : null;
  const mesice = vodaPoMesicich(odecty).slice(0, 12);
  const historie = [...rada].reverse();

  const radek = (o) => {
    const obsahRadku = [
      h('div', { class: 'hlavni' },
        h('div', { class: 'nazev' }, `${cz(o.stav)} m³`, h('span', { class: 'vodomer-den' }, formatDatum(o.datum, true))),
        h('div', { class: 'vedlejsi' }, [
          o.spotreba != null ? `+${cz(o.spotreba, 1)} m³ za ${o.dni} ${o.dni === 1 ? 'den' : o.dni < 5 ? 'dny' : 'dní'}` : 'první odečet',
          o.zaDen != null ? `${cz(o.zaDen, 1)} m³/den` : null,
          o.zapsal ? ctx.jmeno(o.zapsal) : o.notion_id ? 'z Notionu' : null,
          o.vFronte ? 'čeká na signál' : null, o.poznamka].filter(Boolean).join(' · '))),
    ];
    return ctx.spravce
      ? h('li', null, h('button', { class: 'radek radek-tl', type: 'button', onclick: () => detailOdectu(ctx, o) }, ...obsahRadku))
      : h('li', { class: 'radek' }, ...obsahRadku);
  };

  return h('div', null,
    pise ? h('section', { class: 'karta' },
      h('h2', null, '💧 Stav vodoměru'),
      odPosledniho ? h('p', { class: 'popis', style: { marginTop: 0 } }, odPosledniho) : null,
      h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Stav (m³, celá čísla z černých číslic)'), stav),
      h('div', { class: 'dve-pole' }, h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Den'), datum), h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Poznámka'), poznamka)),
      zprava,
      tl) : odPosledniho ? h('p', { class: 'sklad-souhrn' }, odPosledniho) : null,
    mesice.length ? h('section', { class: 'karta' },
      h('h2', null, '📅 Spotřeba po měsících'),
      h('ul', { class: 'seznam' }, mesice.map((m) => h('li', { class: 'radek' },
        h('div', { class: 'hlavni' }, h('div', { class: 'nazev' }, nazevMesice(m.mesic))),
        h('b', null, `${cz(m.m3, 1)} m³`)))),
      h('p', { class: 'napoveda' }, 'Mezi odečty appka počítá rovnoměrně. Čím častěji se stav zapíše (ideálně 1. den v měsíci), tím přesněji.')) : null,
    h('section', { class: 'karta' },
      h('h2', null, '📋 Odečty', h('span', { class: 'pocet' }, String(historie.length))),
      historie.length ? h('ul', { class: 'seznam' }, historie.slice(0, 60).map(radek)) : prazdne('💧', 'Zatím žádný odečet.')),
    h('p', { class: 'napoveda' }, '⚡ Elektroměr zatím v appce není.'));
}

async function detailOdectu(ctx, o) {
  const akce = await panel({
    titulek: `💧 ${cz(o.stav)} m³`,
    podtitulek: `${formatDatum(o.datum, true)}${o.zapsal ? ` · zapsal ${ctx.jmeno(o.zapsal)} ${formatDatum(dnesISO(new Date(o.zapsano)))} ${formatCas(o.zapsano)}` : ''}`,
    obsah: (zavrit) => h('div', null,
      o.poznamka ? h('p', { class: 'poznamka-dilu' }, o.poznamka) : null,
      h('p', { class: 'napoveda' }, 'Opravit stav: zapiš ho znovu na stejný den.'),
      h('button', { class: 'tl svetle plne', style: { color: 'var(--cervena)' }, onclick: () => zavrit('smazat') }, 'Smazat odečet')),
  });
  if (akce !== 'smazat') return;
  if (!await potvrd('Smazat odečet?', `${cz(o.stav)} m³ ze dne ${formatDatum(o.datum, true)}`, { ano: 'Smazat', nebezpecne: true })) return;
  try { await ctx.data.smazVodomer(o.id); toast('Smazáno'); ctx.obnov(); } catch (e) { ctx.chyba(e); }
}

// =====================================================================
// Vyúčtování energií (jen správce)
// =====================================================================
async function prehledVyuctovani(ctx, vodomer) {
  const [seznam, odecty] = await Promise.all([
    ctx.data.vyuctovani(), ctx.data.odecty({ od: pridejDny(ctx.dnes, -800) }).catch(() => []),
  ]);
  const stavEmailu = h('div', { class: 'web-stav' }, '⏳ Zjišťuji, jestli chodí faktury z e-mailu…');
  ctx.data.vyuctovaniStav().then((s) => {
    const kdy = (ts) => (ts ? `${formatDatum(dnesISO(new Date(ts)), true)} ${formatCas(ts)}` : '');
    if (s?.ukazka) { stavEmailu.className = 'web-stav pruh info'; stavEmailu.textContent = 'V ukázce se e-maily nečtou.'; return; }
    stavEmailu.className = `web-stav pruh ${s?.klic ? 'info' : 'varovani'}`;
    nahrad(stavEmailu, s?.klic
      ? `📧 Faktury z e-mailu se čtou samy${s.naposledy ? ` · naposledy ${kdy(s.naposledy)}` : ' · skript zatím nic neposlal'}.`
      : h('span', null, '⚠️ Čtení faktur z e-mailu ještě není nastavené. ', h('a', { href: '#/sprava/nastaveni' }, 'Nastavit ve Správě →')));
  }).catch(() => { stavEmailu.className = 'web-stav pruh varovani'; stavEmailu.textContent = 'Stav čtení e-mailů teď nejde zjistit.'; });

  const soubor = h('input', { type: 'file', accept: 'application/pdf,.pdf', class: 'skryte' });
  const tlNahrat = h('button', { class: 'tl svetle', type: 'button', onclick: () => soubor.click() }, '📄 Nahrát fakturu (PDF)');
  soubor.onchange = async () => {
    const f = soubor.files[0];
    soubor.value = '';
    if (!f) return;
    tlNahrat.disabled = true;
    const puvodni = tlNahrat.textContent;
    tlNahrat.textContent = '⏳ Čtu fakturu…';
    try {
      const pdf = await new Promise((ok, chyba) => {
        const r = new FileReader();
        r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, ''));
        r.onerror = () => chyba(new Error('Soubor nejde přečíst.'));
        r.readAsDataURL(f);
      });
      const v = await ctx.data.nahrajVyuctovani(pdf, f.name);
      const x = v?.vysledky?.[0] || {};
      if (x.stav === 'zapsano' || x.stav === 'aktualizovano') {
        toast(`Faktura ${x.cislo} za ${nazevMesice(x.obdobi)} ${x.stav === 'zapsano' ? 'zapsána' : 'aktualizována'} ✓`);
        ctx.obnov();
      } else if (x.stav === 'preskoceno') toast('Tohle není faktura za energie – nic se nezapsalo.', 'chyba');
      else toast(x.zprava || 'Fakturu se nepodařilo přečíst.', 'chyba');
    } catch (e) { ctx.chyba(e); }
    tlNahrat.disabled = false;
    tlNahrat.textContent = puvodni;
  };

  const rozbory = new Map(seznam.map((v) => [v.id, rozborVyuctovani(v, { vodomer, odecty })]));
  const radek = (v) => {
    const r = rozbory.get(v.id);
    return h('li', null, h('button', { class: 'radek radek-tl', type: 'button', onclick: () => detailVyuctovani(ctx, v, r) },
      h('div', { class: 'hlavni' },
        h('div', { class: 'nazev' }, r.nazev),
        h('div', { class: 'vedlejsi' }, [v.elektrina_kwh != null ? `⚡ ${cz(v.elektrina_kwh, 0)} kWh` : null, v.voda_m3 != null ? `💧 ${cz(v.voda_m3, 1)} m³` : null,
          v.teplo_gj != null ? `🔥 ${cz(v.teplo_gj, 1)} GJ` : null, r.mth ? `${formatKc(r.kcNaMth)}/mth` : null].filter(Boolean).join(' · ')),
        h('div', { class: 'stitky' },
          h('span', { class: 'stitek' }, ZDROJ[v.zdroj] || v.zdroj),
          r.vodaRozdil != null && Math.abs(r.vodaRozdil) > Math.max(5, (Number(v.voda_m3) || 0) * 0.05)
            ? h('span', { class: 'stitek oranzovy' }, `voda ${r.vodaRozdil > 0 ? '+' : ''}${cz(r.vodaRozdil, 1)} m³ proti vodoměru`) : null)),
      h('div', { class: 'vyuctovani-castka' }, h('b', null, formatKc(v.celkem_kc ?? v.zaklad_kc)), h('small', null, v.celkem_kc != null ? 's DPH' : 'bez DPH'))));
  };

  const { vykyvy } = await dataRozboru(ctx, vodomer, seznam).catch(() => ({ vykyvy: [] }));
  const vazne = vykyvy.filter((x) => x.uroven !== 'info' && aktualniVykyv(x, seznam));
  return h('div', null,
    stavEmailu,
    vazne.length ? h('a', { class: 'vykyvy-odkaz', href: '#/energie/rozbor' },
      `⚠️ ${vazne.length} ${vazne.length === 1 ? 'nestandardní výkyv' : vazne.length < 5 ? 'nestandardní výkyvy' : 'nestandardních výkyvů'} – podívej se do rozboru →`) : null,
    h('div', { class: 'tlacitka', style: { margin: '10px 0' } }, tlNahrat, soubor,
      h('button', { class: 'tl svetle', type: 'button', onclick: () => upravitVyuctovani(ctx, null) }, '+ Zapsat ručně')),
    seznam.length ? h('section', { class: 'karta' },
      h('h2', null, '🧾 Vyúčtování energií', h('span', { class: 'pocet' }, String(seznam.length))),
      h('ul', { class: 'seznam' }, seznam.map(radek))) : prazdne('🧾', 'Zatím žádné vyúčtování.'),
    h('p', { class: 'napoveda' }, 'Částky jsou bez DPH, vpravo celkem s DPH. Kč/mth = základ faktury na jednu motohodinu všech boxů v tom měsíci.'));
}

async function detailVyuctovani(ctx, v, r) {
  const pdf = h('span');
  if (v.pdf) {
    ctx.data.urlDokladu(v.pdf).then((url) => nahrad(pdf, h('a', { class: 'tl svetle plne', href: url, target: '_blank', rel: 'noopener' }, '📄 Otevřít PDF faktury')))
      .catch(() => {});
  }
  const udaj = (nazev, hodnota) => (hodnota == null || hodnota === '' ? null : h('div', null, h('dt', null, nazev), h('dd', null, hodnota)));
  const naJednotku = (kc, jednotka) => (kc == null ? null : `${cz(kc, 2)} Kč/${jednotka}`);
  const akce = await panel({
    titulek: `🧾 ${r.nazev}`,
    podtitulek: [v.cislo ? `faktura ${v.cislo}` : null, v.dodavatel, ZDROJ[v.zdroj]].filter(Boolean).join(' · '),
    obsah: (zavrit) => h('div', { class: 'dil-detail' },
      h('dl', { class: 'udaje' },
        udaj('⚡ Elektřina', v.elektrina_kwh != null ? `${cz(v.elektrina_kwh, 0)} kWh · ${formatKc(v.elektrina_kc)}` : null),
        udaj('Správa el. zařízení', v.elektrina_sprava_kc != null ? formatKc(v.elektrina_sprava_kc) : null),
        udaj('💧 Voda', v.voda_m3 != null ? `${cz(v.voda_m3, 1)} m³ · ${formatKc(v.voda_kc)}` : null),
        udaj('Rozvody vody', v.voda_sprava_kc != null ? formatKc(v.voda_sprava_kc) : null),
        udaj('🔥 Teplo', v.teplo_gj != null ? `${cz(v.teplo_gj, 1)} GJ · ${formatKc(v.teplo_kc)}` : null),
        udaj('Ostatní', v.ostatni_kc != null ? formatKc(v.ostatni_kc) : null),
        udaj('Cena elektřiny vč. správy', naJednotku(r.cenaKwh, 'kWh')),
        udaj('Cena vody', naJednotku(r.cenaM3, 'm³')),
        udaj('Cena tepla', naJednotku(r.cenaGj, 'GJ')),
        udaj('Základ', v.zaklad_kc != null ? formatKc(v.zaklad_kc) : null),
        udaj('DPH', v.dph_kc != null ? formatKc(v.dph_kc) : null),
        udaj('Celkem s DPH', v.celkem_kc != null ? formatKc(v.celkem_kc) : null),
        udaj('K úhradě', v.k_uhrade_kc != null ? formatKc(v.k_uhrade_kc) : null),
        udaj('Splatnost', v.splatnost ? formatDatum(v.splatnost, true) : null)),
      h('h3', null, 'Kontrola a motohodiny'),
      h('dl', { class: 'udaje' },
        udaj('Vodoměr za měsíc', r.vodaNamereno != null ? `${cz(r.vodaNamereno, 1)} m³` : 'chybí odečty na začátku nebo konci měsíce'),
        udaj('Faktura − vodoměr', r.vodaRozdil != null ? `${r.vodaRozdil > 0 ? '+' : ''}${cz(r.vodaRozdil, 1)} m³` : null),
        udaj('Motohodiny boxů', r.mth ? `${cz(r.mth, 0)} mth` : 'chybí odečty motohodin'),
        udaj('Elektřina na mth', r.kwhNaMth != null ? `${cz(r.kwhNaMth, 1)} kWh` : null),
        udaj('Voda na mth', r.litruNaMth != null ? `${cz(r.litruNaMth, 0)} l` : null),
        udaj('Náklady na mth', r.kcNaMth != null ? `${formatKc(r.kcNaMth)} bez DPH` : null)),
      v.polozky?.length ? h('details', { class: 'polozky-faktury' },
        h('summary', null, `Položky faktury (${v.polozky.length})`),
        h('ul', { class: 'pohyby' }, v.polozky.map((p) => h('li', null, h('b', null, p.nazev),
          ` · ${[p.mnozstvi != null && p.jednotka ? `${cz(p.mnozstvi, 3)} ${p.jednotka}` : null, p.cena_j != null && p.jednotka ? `${cz(p.cena_j, 3)} Kč/${p.jednotka}` : null,
            p.zaklad != null ? `${formatKc(p.zaklad)} bez DPH` : null, p.sazba != null ? `DPH ${p.sazba} %` : null].filter(Boolean).join(' · ')}`)))) : null,
      v.poznamka ? h('p', { class: 'poznamka-dilu' }, v.poznamka) : null,
      pdf,
      h('div', { class: 'tlacitka', style: { marginTop: '12px' } },
        h('button', { class: 'tl svetle', onclick: () => zavrit('upravit') }, 'Upravit'),
        h('button', { class: 'tl svetle', style: { color: 'var(--cervena)' }, onclick: () => zavrit('smazat') }, 'Smazat'))),
  });
  try {
    if (akce === 'upravit') await upravitVyuctovani(ctx, v);
    if (akce === 'smazat') {
      if (!await potvrd('Smazat vyúčtování?', `${r.nazev}${v.cislo ? `, faktura ${v.cislo}` : ''}. Když přijde znovu e-mailem, zapíše se zase.`, { ano: 'Smazat', nebezpecne: true })) return;
      await ctx.data.smazVyuctovani(v.id);
      toast('Smazáno');
      ctx.obnov();
    }
  } catch (e) { ctx.chyba(e); }
}

const POLE_VYUCTOVANI = [
  ['elektrina_kwh', '⚡ Elektřina (kWh)'], ['elektrina_kc', 'Elektřina (Kč bez DPH)'], ['elektrina_sprava_kc', 'Správa el. zařízení (Kč)'],
  ['voda_m3', '💧 Voda (m³)'], ['voda_kc', 'Voda (Kč bez DPH)'], ['voda_sprava_kc', 'Rozvody vody (Kč)'],
  ['teplo_gj', '🔥 Teplo (GJ)'], ['teplo_kc', 'Teplo (Kč bez DPH)'], ['ostatni_kc', 'Ostatní (Kč)'],
  ['zaklad_kc', 'Základ celkem (Kč)'], ['dph_kc', 'DPH (Kč)'], ['celkem_kc', 'Celkem s DPH (Kč)'],
];

async function upravitVyuctovani(ctx, v) {
  const cislo = h('input', { class: 'vstup', value: v?.cislo || '', 'aria-label': 'Číslo faktury' });
  const mesic = h('input', { class: 'vstup', type: 'month', value: (v?.obdobi || `${pridejDny(`${ctx.dnes.slice(0, 7)}-01`, -1).slice(0, 7)}-01`).slice(0, 7), 'aria-label': 'Za měsíc' });
  const pole = Object.fromEntries(POLE_VYUCTOVANI.map(([k, popis]) => [k, h('input', {
    class: 'vstup', type: 'number', inputmode: 'decimal', step: 'any', value: v?.[k] ?? '', 'aria-label': popis,
  })]));
  const poznamka = h('textarea', { class: 'vstup', maxlength: '1000', 'aria-label': 'Poznámka', value: v?.poznamka || '' });
  const ok = await panel({
    titulek: v ? 'Upravit vyúčtování' : 'Zapsat vyúčtování',
    podtitulek: 'Částky bez DPH. Prázdné pole = na faktuře není.',
    obsah: (zavrit) => h('div', null,
      h('div', { class: 'dve-pole' },
        h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Číslo faktury *'), cislo),
        h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Za měsíc *'), mesic)),
      h('div', { class: 'dve-pole' }, POLE_VYUCTOVANI.map(([k, popis]) => h('div', { class: 'pole' }, h('div', { class: 'label' }, popis), pole[k]))),
      h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Poznámka'), poznamka),
      h('button', {
        class: 'tl plne velke',
        onclick: () => {
          if (!cislo.value.trim()) { cislo.classList.add('chyba'); return; }
          if (!/^\d{4}-\d{2}$/.test(mesic.value)) { mesic.classList.add('chyba'); return; }
          zavrit(true);
        },
      }, 'Uložit')),
  });
  if (!ok) return;
  const cisloZ = (i) => (i.value === '' ? null : Number(String(i.value).replace(',', '.')));
  try {
    await ctx.data.ulozVyuctovani({
      ...(v?.id ? { id: v.id } : { zdroj: 'rucne' }),
      cislo: cislo.value.trim(), obdobi: `${mesic.value}-01`,
      ...Object.fromEntries(POLE_VYUCTOVANI.map(([k]) => [k, cisloZ(pole[k])])),
      poznamka: poznamka.value.trim() || null,
    });
    toast('Uloženo');
    ctx.obnov();
  } catch (e) { ctx.chyba(e); }
}

// =====================================================================
// 📈 Rozbor: vývoj spotřeby a cen spolu s provozem, nestandardní výkyvy (jen správce)
// =====================================================================
const SVG = 'http://www.w3.org/2000/svg';
function s(tag, attrs = {}, ...deti) {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v != null) el.setAttribute(k, String(v));
  for (const d of deti.flat()) if (d != null) el.append(typeof d === 'string' ? document.createTextNode(d) : d);
  return el;
}
const ZKRATKY = ['led', 'úno', 'bře', 'dub', 'kvě', 'čvn', 'čvc', 'srp', 'zář', 'říj', 'lis', 'pro'];
const popisek = (obdobi) => `${ZKRATKY[Number(obdobi.slice(5, 7)) - 1]} ${obdobi.slice(2, 4)}`;
const IKONY_UROVNE = { cervena: '🔴', oranzova: '🟠', info: 'ℹ️' };

/** Výkyv je aktuální: z posledního vyúčtování, nebo z vodoměru za posledních 45 dní. */
function aktualniVykyv(x, vyuctovani) {
  const posledni = [...(vyuctovani || [])].map((v) => v.obdobi).sort().pop();
  if (['unik', 'pripominka'].includes(x.druh)) return x.obdobi >= pridejDny(dnesISO(), -45);
  return Boolean(posledni) && x.obdobi >= posledni;
}

/** Hezký krok osy: 1, 2, 5 × 10^n, ať je čar nejvýš 5. */
function krokOsy(max) {
  const surovy = max / 4;
  const rad = 10 ** Math.floor(Math.log10(surovy || 1));
  return [1, 2, 5, 10].map((k) => k * rad).find((k) => surovy <= k) || rad * 10;
}

/** Sloupcový graf po měsících; zvýrazněné měsíce (výkyvy) barevně, odhad průhledně, obvyklá hodnota čárkovaně. */
function grafSloupcu(body, { des = 0, jednotka = '', zvyraznit = new Map(), odhad = new Set(), obvykle = null }) {
  const W = 340; const V = 210; const L = 42; const P = 6; const T = 18; const D = 30;
  const hodnoty = body.map((b) => b.hodnota).filter((x) => x != null);
  if (!hodnoty.length) return h('p', { class: 'vedlejsi' }, 'Pro tenhle ukazatel zatím nejsou data.');
  const krok = krokOsy(Math.max(...hodnoty, obvykle || 0) * 1.1);
  const strop = Math.ceil((Math.max(...hodnoty, obvykle || 0) * 1.1) / krok) * krok || krok;
  const sirka = (W - L - P) / body.length;
  const y = (v) => T + (V - T - D) * (1 - v / strop);
  const popsat = (i) => (body.length - 1 - i) % Math.ceil(body.length / 9) === 0;   // popisků nejvýš 9, poslední vždy
  const cary = [];
  for (let v = 0; v <= strop + 1e-9; v += krok) {
    cary.push(s('line', { x1: L, x2: W - P, y1: y(v), y2: y(v), class: 'mrizka' }),
      s('text', { x: L - 5, y: y(v) + 3.5, 'text-anchor': 'end' }, cisloKratce(v)));
  }
  return s('svg', { viewBox: `0 0 ${W} ${V}`, class: 'graf-energie', role: 'img', 'aria-label': `Vývoj po měsících (${jednotka})` },
    cary,
    body.map((b, i) => {
      const x = L + sirka * i + sirka * 0.16;
      const w = sirka * 0.68;
      const stred = L + sirka * i + sirka / 2;
      return s('g', {},
        b.hodnota == null ? s('text', { x: stred, y: y(0) - 4, 'text-anchor': 'middle', class: 'chybi' }, '–')
          : s('rect', { x, y: y(b.hodnota), width: w, height: Math.max(0.5, y(0) - y(b.hodnota)), rx: 2.5,
            class: `sloupec ${zvyraznit.get(b.obdobi) || ''} ${odhad.has(b.obdobi) ? 'odhad' : ''}` },
          s('title', {}, `${nazevMesice(b.obdobi)}: ${cz(b.hodnota, des)} ${jednotka}${odhad.has(b.obdobi) ? ' (motohodiny jen odhadem)' : ''}`)),
        b.hodnota == null || (body.length > 12 && !popsat(i) && !zvyraznit.has(b.obdobi)) ? null
          : s('text', { x: stred, y: y(b.hodnota) - 3, 'text-anchor': 'middle', class: 'hodnota' }, `${odhad.has(b.obdobi) ? '≈' : ''}${cisloKratce(b.hodnota, des)}`),
        popsat(i) ? s('text', { x: stred, y: V - 12, 'text-anchor': 'middle' }, popisek(b.obdobi)) : null);
    }),
    obvykle != null ? [s('line', { x1: L, x2: W - P, y1: y(obvykle), y2: y(obvykle), class: 'obvykle' }),
      s('text', { x: L + 3, y: y(obvykle) - 3, 'text-anchor': 'start', class: 'obvykle-text' }, `obvykle ${cisloKratce(obvykle, des)}`)] : null);
}

/** Spojnicový graf cen za jednotku (víc řad, mezery tam, kde měsíc chybí). */
function grafCen(mesice, rady) {
  const W = 340; const V = 200; const L = 36; const P = 18; const T = 14; const D = 30;
  const vse = rady.flatMap((r) => mesice.map((m) => m.ceny[r.klic])).filter((x) => x != null);
  if (mesice.length < 2 || !vse.length) return h('p', { class: 'vedlejsi' }, 'Na graf je potřeba aspoň dvě vyúčtování.');
  const krok = krokOsy(Math.max(...vse) * 1.15);
  const strop = Math.ceil((Math.max(...vse) * 1.15) / krok) * krok;
  const x = (i) => L + ((W - L - P) * i) / Math.max(1, mesice.length - 1);
  const y = (v) => T + (V - T - D) * (1 - v / strop);
  const cary = [];
  for (let v = 0; v <= strop + 1e-9; v += krok) {
    cary.push(s('line', { x1: L, x2: W - P, y1: y(v), y2: y(v), class: 'mrizka' }), s('text', { x: L - 5, y: y(v) + 3.5, 'text-anchor': 'end' }, cisloKratce(v, 1)));
  }
  return s('svg', { viewBox: `0 0 ${W} ${V}`, class: 'graf-energie', role: 'img', 'aria-label': 'Cena elektřiny za kWh po měsících' },
    cary,
    mesice.map((m, i) => ((mesice.length - 1 - i) % Math.ceil(mesice.length / 9) === 0
      ? s('text', { x: x(i), y: V - 12, 'text-anchor': 'middle' }, popisek(m.obdobi)) : null)),
    rady.map((r) => {
      const useky = [];
      let usek = [];
      mesice.forEach((m, i) => { const v = m.ceny[r.klic]; if (v == null) { if (usek.length) useky.push(usek); usek = []; } else usek.push([x(i), y(v)]); });
      if (usek.length) useky.push(usek);
      return s('g', { class: `rada ${r.trida}` },
        useky.map((u) => s('polyline', { points: u.map((b) => b.join(',')).join(' ') })),
        mesice.map((m, i) => (m.ceny[r.klic] == null ? null : s('circle', { cx: x(i), cy: y(m.ceny[r.klic]), r: 3.2 },
          s('title', {}, `${r.nazev}, ${nazevMesice(m.obdobi)}: ${cz(m.ceny[r.klic], 2)} Kč/kWh`)))));
    }));
}

const cisloKratce = (v, des = 0) => (Math.abs(v) >= 10000 ? `${cz(v / 1000, 0)} tis.` : cz(v, Math.abs(v) >= 100 ? 0 : des));

const METRIKY = [
  ['lMth', '💧 l na mth', (m) => m.naMth.l, 0, 'l/mth', 'l', true],
  ['kwhMth', '⚡ kWh na mth', (m) => m.naMth.kwh, 1, 'kWh/mth', 'kwh', true],
  ['mjMth', '🔥 MJ na mth', (m) => m.naMth.mj, 0, 'MJ/mth', 'mj', true],
  ['kcMth', 'Kč na mth', (m) => m.naMth.kc, 0, 'Kč/mth', null, true],
  ['m3', '💧 m³', (m) => m.m3, 0, 'm³', null, false],
  ['kwh', '⚡ kWh', (m) => m.kwh, 0, 'kWh', null, false],
  ['gj', '🔥 GJ', (m) => m.gj, 1, 'GJ', null, false],
  ['mth', '🚿 motohodiny', (m) => m.mth, 0, 'mth', null, true],
  ['podil', '% z tržeb', (m) => (m.podilTrzeb == null ? null : m.podilTrzeb * 100), 1, '% tržeb', null, false],
];

async function rozborEnergii(ctx, vodomer) {
  const { mesice, odecty, vykyvy } = await dataRozboru(ctx, vodomer);
  if (!mesice.length) return prazdne('📈', 'Zatím žádné vyúčtování – rozbor bude, až přijde první faktura.');
  const vyuctovani = mesice.map((m) => ({ obdobi: m.obdobi }));
  const aktualni = vykyvy.filter((x) => aktualniVykyv(x, vyuctovani));
  const starsi = vykyvy.filter((x) => !aktualniVykyv(x, vyuctovani) && x.uroven !== 'info');
  const polozka = (x) => h('li', { class: `vykyv ${x.uroven}` },
    h('div', { class: 'vykyv-nazev' }, h('span', { 'aria-hidden': 'true' }, `${IKONY_UROVNE[x.uroven]} ${x.ikona} `), x.nazev),
    h('div', { class: 'vedlejsi' }, x.text));

  // Vývoj spotřeby: výběr ukazatele a graf
  let metrika = 'lMth';
  const grafObal = h('div', { class: 'graf-obal' });
  const legenda = h('p', { class: 'vedlejsi graf-pozn' });
  const vykresli = () => {
    const [, , fn, des, jednotka, klicVykyvu, naProvoz] = METRIKY.find((x) => x[0] === metrika);
    const body = mesice.slice(-18).map((m) => ({ obdobi: m.obdobi, hodnota: fn(m) }));   // graf nejvýš 18 měsíců, tabulka má všechny
    const zvyraznit = new Map(vykyvy.filter((x) => x.druh === 'spotreba' && x.klic === klicVykyvu).map((x) => [x.obdobi, x.uroven]));
    const odhad = new Set(naProvoz ? mesice.filter((m) => m.mth != null && !m.mthPresne).map((m) => m.obdobi) : []);
    const obvykle = median(body.map((b) => b.hodnota));
    nahrad(grafObal, grafSloupcu(body, { des, jednotka, zvyraznit, odhad, obvykle }));
    nahrad(legenda, `${jednotka}. Čárkovaně obvyklá hodnota (medián). `,
      odhad.size ? 'Průhledně měsíce, kde jsou motohodiny jen odhadem z řídkých odečtů. ' : '',
      zvyraznit.size ? 'Barevně měsíce s nestandardním výkyvem.' : '');
  };
  const volba = vyber(METRIKY.map(([id, nazev]) => [id, nazev]), { vybrane: [metrika], jednaJedina: true });
  volba.uzel.classList.add('vyber-metriky');
  volba.uzel.addEventListener('change', () => { metrika = volba.hodnoty()[0] || metrika; vykresli(); });
  vykresli();

  // Ceny za jednotku
  const posledni = mesice[mesice.length - 1];
  const sCenou = mesice.filter((m) => m.ceny.elektrina != null);
  const prvniCena = sCenou[0];
  const cenaRadek = (nazev, klic, jednotka) => {
    const s_ = mesice.filter((m) => m.ceny[klic] != null);
    if (!s_.length) return null;
    const a = s_[0];
    const b = s_[s_.length - 1];
    const zmena = a.ceny[klic] ? b.ceny[klic] / a.ceny[klic] - 1 : null;
    const beze = zmena == null || Math.abs(zmena) < 0.005;
    return h('tr', null, h('td', null, nazev, h('small', { class: 'jednotka' }, jednotka)), h('td', null, `${cz(a.ceny[klic], 2)}`), h('td', null, `${cz(b.ceny[klic], 2)}`),
      h('td', { class: beze ? '' : zmena > 0 ? 'nahoru' : 'dolu' }, zmena == null ? '' : beze ? 'beze změny' : `${zmena > 0 ? '+' : '−'}${cz(Math.abs(zmena) * 100, 0)} %`));
  };

  // Vodoměr mezi odečty
  const intervaly = intervalyVodomeru(vodomer, odecty).reverse();
  const vykyvIntervalu = new Map(vykyvy.filter((x) => x.druh === 'unik').map((x) => [x.obdobi, x.uroven]));

  return h('div', null,
    h('section', { class: `karta vykyvy ${aktualni.some((x) => x.uroven !== 'info') ? 'pozor' : ''}` },
      h('h2', null, '⚠️ Nestandardní výkyvy'),
      aktualni.length ? h('ul', { class: 'seznam-vykyvu' }, aktualni.map(polozka))
        : h('p', { class: 'popis' }, '✅ V posledním vyúčtování ani na vodoměru nic nestandardního.'),
      starsi.length ? h('details', { class: 'starsi-vykyvy' }, h('summary', null, `Starší výkyvy (${starsi.length})`), h('ul', { class: 'seznam-vykyvu' }, starsi.map(polozka))) : null,
      h('details', { class: 'jak-hlidam' }, h('summary', null, 'Jak výkyvy hlídám'),
        h('ul', null,
          h('li', null, 'Cena za jednotku proti minulému vyúčtování: silová elektřina víc než o 10 %, správa el. zařízení o 5 %, voda a teplo o 3 %.'),
          h('li', null, 'Spotřeba na motohodinu boxů proti stejnému měsíci loni, jinak proti obvyklé v topné sezóně (říjen–duben) nebo mimo ni: víc než +25 %, nebo míň než −30 %. Jen měsíce, kde jsou motohodiny odečtené.'),
          h('li', null, 'Faktura za vodu proti vodoměru (odečty nejvýš týden od začátku i konce měsíce): rozdíl přes 10 m³ a 5 %.'),
          h('li', null, 'Vodoměr mezi dvěma odečty: víc než 1,5× obvyklá spotřeba za den, nebo voda bez provozu boxů.'),
          h('li', null, 'Nový výkyv z vyúčtování nebo vodoměru ti přijde i jako oznámení do telefonu (Hlídač) a uvidíš ho na úvodu.')))),
    h('section', { class: 'karta' },
      h('h2', null, '📊 Vývoj spotřeby a provoz'),
      volba.uzel,
      grafObal,
      legenda),
    h('section', { class: 'karta' },
      h('h2', null, '💰 Ceny za jednotku'),
      prvniCena && posledni.ceny.elektrina != null ? h('p', { class: 'popis', style: { marginTop: 0 } },
        `Silová elektřina: ${prvniCena.nazev} ${cz(prvniCena.ceny.elektrina, 2)} Kč/kWh → ${posledni.nazev} ${cz(posledni.ceny.elektrina, 2)} Kč/kWh`
        + ` (${posledni.ceny.elektrina >= prvniCena.ceny.elektrina ? '+' : '−'}${cz(Math.abs(posledni.ceny.elektrina / prvniCena.ceny.elektrina - 1) * 100, 0)} %).`) : null,
      h('div', { class: 'graf-obal' }, grafCen(mesice.slice(-18), [
        { klic: 'elektrina', nazev: 'Silová elektřina', trida: 'silova' },
        { klic: 'elektrinaCelkem', nazev: 'Elektřina vč. správy', trida: 'celkem' }])),
      h('p', { class: 'graf-legenda' }, h('i', { class: 'silova' }), ' silová elektřina ', h('i', { class: 'celkem' }), ' vč. správy el. zařízení (Kč/kWh)'),
      h('table', { class: 'tabulka-energii ceny' },
        h('thead', null, h('tr', null, h('th', null, ''), h('th', null, popisek(mesice[0].obdobi)), h('th', null, popisek(posledni.obdobi)), h('th', null, 'Změna'))),
        h('tbody', null,
          cenaRadek('⚡ Silová elektřina', 'elektrina', 'Kč/kWh'),
          cenaRadek('⚡ Správa el. zařízení', 'sprava', 'Kč/kWh'),
          cenaRadek('💧 Voda', 'voda', 'Kč/m³'),
          cenaRadek('🔥 Teplo', 'teplo', 'Kč/GJ')))),
    h('section', { class: 'karta' },
      h('h2', null, '🗓️ Po měsících s provozem'),
      h('div', { class: 'tabulka-posuv' },
        h('table', { class: 'tabulka-energii' },
          h('thead', null, h('tr', null, ['Měsíc', 'Motohodiny', 'Auta', 'Tržby', 'Energie', '% tržeb', 'Kč/mth', 'kWh/mth', 'l/mth', 'MJ/mth', 'l/auto']
            .map((x) => h('th', null, x)))),
          h('tbody', null, [...mesice].reverse().map((m) => {
            const zn = m.mth != null && !m.mthPresne ? '≈' : '';
            const bunka = (v, des, klic) => {
              const vyk = klic ? vykyvy.find((x) => x.druh === 'spotreba' && x.klic === klic && x.obdobi === m.obdobi) : null;
              return h('td', { class: vyk ? vyk.uroven : '' }, v == null ? '–' : `${zn}${cz(v, des)}`);
            };
            return h('tr', null,
              h('td', null, popisek(m.obdobi)),
              h('td', null, m.mth == null ? '–' : `${zn}${cz(m.mth, 0)}`),
              h('td', null, m.aut == null ? '–' : cz(m.aut, 0)),
              h('td', null, m.trzba == null ? '–' : formatKc(m.trzba)),
              h('td', null, m.kc == null ? '–' : formatKc(m.kc)),
              h('td', null, m.podilTrzeb == null ? '–' : `${cz(m.podilTrzeb * 100, 1)} %`),
              bunka(m.naMth.kc, 0, null), bunka(m.naMth.kwh, 1, 'kwh'), bunka(m.naMth.l, 0, 'l'), bunka(m.naMth.mj, 0, 'mj'),
              h('td', null, m.naAuto.l == null ? '–' : cz(m.naAuto.l, 0)));
          })))),
      h('p', { class: 'vedlejsi graf-pozn' }, 'Energie = faktura bez DPH. Tržby podle počítadel. Auta z kamer jen za měsíce, které kamery pokryly celé. ≈ = motohodiny jen odhadem z řídkých odečtů.')),
    h('section', { class: 'karta' },
      h('h2', null, '💧 Vodoměr mezi odečty'),
      h('p', { class: 'popis', style: { marginTop: 0 } }, 'Únik vody poznáš nejrychleji z častých odečtů: zapisuj stav každý týden (třeba v pondělí ráno). Appka porovná spotřebu s motohodinami boxů a ohlásí, co je mimo.'),
      intervaly.length ? h('ul', { class: 'seznam' }, intervaly.slice(0, 20).map((iv) => h('li', { class: `radek ${vykyvIntervalu.get(iv.do) || ''}` },
        h('div', { class: 'hlavni' },
          h('div', { class: 'nazev' }, `${formatDatum(iv.od)} – ${formatDatum(iv.do, true)}`),
          h('div', { class: 'vedlejsi' }, [`${cz(iv.m3, 1)} m³`, `${cz(iv.zaDen, 1)} m³ za den`, iv.mth != null ? `${cz(iv.mth, 0)} mth` : null,
            iv.lNaMth != null ? `${cz(iv.lNaMth, 0)} l/mth` : null].filter(Boolean).join(' · ')))))) : prazdne('💧', 'Na porovnání jsou potřeba aspoň dva odečty.'),
      h('a', { class: 'tl svetle plne', href: '#/energie', style: { marginTop: '10px' } }, '💧 Zapsat stav vodoměru')));
}
