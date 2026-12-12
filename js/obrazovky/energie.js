// Voda a energie (Michal 12. 12.): 💧 vodoměr – stav zapíše kdokoli z týmu, appka spočítá spotřebu;
// 🧾 vyúčtování energií od pronajímatele (jen správce) – faktury z e-mailu (skript Gmailu → funkce vyuctovani)
// nebo nahrané PDF, kontrola vody proti vodoměru a náklady na motohodinu.
// Elektroměr zatím ne (Michal: „v odečtech vynech elektriku zatím“).
import { h, panel, potvrd, toast, prazdne, nahrad } from '../ui.js';
import { hlavicka, obrazovka, pruhUkazky } from './spolecne.js';
import {
  radaVodomeru, kontrolaVodomeru, neobvyklyVodomer, vodaPoMesicich, rozborVyuctovani, nazevMesice, formatKc, formatDatum, formatCas,
  dnesISO, pridejDny,
} from '../logika.js';

const cz = (x, des = 2) => (x == null ? '–' : new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: des }).format(x));
const ZDROJ = { email: 'z e-mailu', notion: 'z Notionu', rucne: 'ručně' };

export async function obrazovkaEnergie(ctx, zalozka = null) {
  const naVyuctovani = zalozka === 'vyuctovani' && ctx.spravce;
  const vodomer = await ctx.data.vodomer();
  const obsah = naVyuctovani ? await prehledVyuctovani(ctx, vodomer) : kartaVodomeru(ctx, vodomer);
  return h('div', null,
    hlavicka(ctx, 'Voda a energie', { zpet: '/vice' }),
    obrazovka(
      pruhUkazky(ctx),
      ctx.spravce ? h('nav', { class: 'zalozky' },
        h('a', { href: '#/energie', class: naVyuctovani ? '' : 'aktivni' }, '💧 Vodoměr'),
        h('a', { href: '#/energie/vyuctovani', class: naVyuctovani ? 'aktivni' : '' }, '🧾 Vyúčtování')) : null,
      obsah));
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

  return h('div', null,
    stavEmailu,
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
