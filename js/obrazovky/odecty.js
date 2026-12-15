// 📟 Odečty měřidel v Denní rutině (Michal 15. 12. 2026: „dodělej do rutin každý den zápis nebo focení elektroměru a vodoměru
// a motohodin“): elektroměr v boudě, vodoměr v šachtě a motohodiny boxů. Položka se v rutině odškrtne zápisem čísla; když
// číslo dnes zapsal někdo jinde v appce (úvod, Voda a energie, Motohodiny) nebo ho přečetl robot, odškrtne se taky.
import { h, toast, potvrd, panel, nahrad } from '../ui.js';
import {
  BOXY, ODECTY_RUTINY, odectyTymu, radaVodomeru, radyOdectu, kontrolaVodomeru, neobvyklyVodomer, kontrolaOdectu, neobvyklyOdecet,
  formatDatum, pridejDny,
} from '../logika.js';
import { fotoMeridla, fotoMotohodin } from './foto_meridla.js';

const cz = (x, des) => new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: des }).format(x);
const cislo = (t) => { const x = String(t ?? '').replace(/\s/g, '').replace(',', '.'); return x === '' ? null : Number(x); };

export const MERIDLA = {
  bouda: {
    ikona: '⚡', nazev: 'Elektroměr v boudě', jednotka: 'kWh', des: 2, stitek: 'Stav v kWh', uloz: (ctx, o) => ctx.data.ulozBoudu(o),
    kontrola: { ceho: 'elektroměru', jednotka: 'kWh', nejmin: 150 },
  },
  voda: {
    ikona: '💧', nazev: 'Vodoměr v šachtě', jednotka: 'm³', des: 3, stitek: 'Stav v m³: černá čísla, za čárku červená (litry)',
    uloz: (ctx, o) => ctx.data.ulozVodomer(o), kontrola: { ceho: 'vodoměru', jednotka: 'm³', nejmin: 60 },
  },
  mth: { ikona: '⏱️', nazev: 'Motohodiny boxů' },
};

/** Odečty, které rutina potřebuje: { bouda, voda, mth }. Co se nenačte, je prázdné (zapsat jde i tak). */
export async function nactiOdecty(ctx) {
  const [bouda, voda, mth] = await Promise.all([
    ctx.data.bouda ? ctx.data.bouda().catch(() => []) : [], ctx.data.vodomer().catch(() => []), ctx.data.odecty({ od: pridejDny(ctx.dnes, -120) }).catch(() => []),
  ]);
  return { bouda, voda, mth };
}

/** Dnešní odečet: { text, navic, zapsal, robot, cely } nebo null. cely = u motohodin je zapsaných všech 5 boxů. */
export function dnesniOdecet(druh, odecty, dnes) {
  if (druh === 'mth') {
    const dnesni = odecty.mth.filter((o) => o.datum === dnes && BOXY.includes(o.misto_id));
    if (!dnesni.length) return null;
    const rady = radyOdectu(odecty.mth); let navic = 0;
    for (const o of dnesni) { const pred = (rady.get(o.misto_id) || []).filter((x) => x.datum < dnes).pop(); if (pred) navic += Number(o.mth) - pred.mth; }
    return {
      text: dnesni.length < BOXY.length ? `zatím ${dnesni.length} z ${BOXY.length} boxů` : BOXY.map((b) => cz(dnesni.find((o) => o.misto_id === b).mth, 0)).join(' · '),
      navic: navic > 0 ? `+${cz(navic, 0)} h` : null, zapsal: dnesni[0].zapsal || null, robot: dnesni.every((o) => o.zdroj === 'robot'), cely: dnesni.length >= BOXY.length,
    };
  }
  const o = radaVodomeru(odecty[druh]).find((x) => x.datum === dnes);
  if (!o) return null;
  const m = MERIDLA[druh];
  return { text: `${cz(o.stav, m.des)} ${m.jednotka}`, navic: o.spotreba != null ? `+${cz(o.spotreba, o.spotreba < 100 ? 1 : 0)}` : null, zapsal: o.zapsal || null, robot: false, cely: true };
}

/** Vodoměr nebo elektroměr: políčko, fotka, kontrola proti minulému odečtu, zápis. */
function formularMeridla(ctx, druh, odecty, hotovo) {
  const m = MERIDLA[druh]; const rada = radaVodomeru(odecty[druh]);
  const pred = rada.filter((o) => o.datum < ctx.dnes).pop(); const dnesni = rada.find((o) => o.datum === ctx.dnes);
  const vstup = h('input', {
    class: 'vstup velky', type: 'text', inputmode: 'decimal', autocomplete: 'off', 'aria-label': `${m.nazev}: stav`,
    placeholder: pred ? `naposledy ${cz(pred.stav, m.des)}` : `stav v ${m.jednotka}`, value: dnesni ? String(dnesni.stav).replace('.', ',') : '',
  });
  const foto = fotoMeridla(ctx, { druh, vstup, rada, den: () => ctx.dnes });
  const zprava = h('div', { class: 'napoveda', 'aria-live': 'polite' });
  const tl = h('button', { class: 'tl plne velke', type: 'button' }, `${m.ikona} Zapsat stav`);
  tl.onclick = async () => {
    const x = cislo(vstup.value);
    const chyba = x == null || Number.isNaN(x) ? 'Napiš číslo z měřidla.' : kontrolaVodomeru(odecty[druh], ctx.dnes, x, m.kontrola);
    vstup.classList.toggle('chyba', Boolean(chyba));
    if (chyba) { nahrad(zprava, h('span', { class: 'chyba-text' }, chyba)); return; }
    const pozor = neobvyklyVodomer(odecty[druh], ctx.dnes, x, m.kontrola);
    if (pozor && !await potvrd('Opravdu tolik?', pozor, { ano: 'Zapsat i tak' })) return;
    tl.disabled = true;
    try {
      const v = await m.uloz(ctx, { datum: ctx.dnes, stav: x, fotky: await foto.nahraj() });
      toast(v?.vFronte ? 'Zapsáno, odešle se, až bude signál.' : `Zapsáno ${m.ikona}`);
      hotovo(true);
    } catch (e) { tl.disabled = false; ctx.chyba(e); }
  };
  return { vyfotit: foto.vyfotit, uzel: h('div', null, h('div', { class: 'pole' }, h('div', { class: 'label' }, m.stitek), vstup), foto.uzel, zprava, tl) };
}

/** Motohodiny pěti boxů: políčka s minulým stavem, fotka obrazovky OPH (čísla se doplní sama), zápis. */
function formularMotohodin(ctx, odecty, hotovo) {
  const rady = radyOdectu(odecty.mth); const vstupy = new Map(); const hlasky = new Map();
  const pole = BOXY.map((b) => {
    const rada = rady.get(b) || []; const pred = rada.filter((o) => o.datum < ctx.dnes).pop(); const dnesni = rada.find((o) => o.datum === ctx.dnes);
    const vstup = h('input', { class: 'vstup', type: 'text', inputmode: 'numeric', autocomplete: 'off', 'aria-label': `Motohodiny ${ctx.misto(b)}`, placeholder: pred ? String(pred.mth) : '', value: dnesni ? String(dnesni.mth) : '' });
    vstup.addEventListener('input', () => { vstup.value = vstup.value.replace(/\D/g, ''); vstup.classList.remove('chyba'); nahrad(hlasky.get(b)); });
    const hlaska = h('div', { class: 'napoveda' });
    vstupy.set(b, vstup); hlasky.set(b, hlaska);
    return h('label', { class: 'odecet-box' }, h('b', null, ctx.misto(b)), h('span', { class: 'tlumene' }, pred ? `${formatDatum(pred.datum)}: ${cz(pred.mth, 0)}` : 'první odečet'), vstup, hlaska);
  });
  const foto = fotoMotohodin(ctx, { vstupy, rady });
  const tl = h('button', { class: 'tl plne velke', type: 'button' }, '⏱️ Zapsat motohodiny');
  tl.onclick = async () => {
    const radky = []; const divne = []; let chyb = 0;
    for (const b of BOXY) {
      const x = cislo(vstupy.get(b).value);
      if (x == null) continue;
      const rada = (rady.get(b) || []).filter((o) => o.datum !== ctx.dnes);
      const chyba = kontrolaOdectu(rada, ctx.dnes, x);
      vstupy.get(b).classList.toggle('chyba', Boolean(chyba)); nahrad(hlasky.get(b), chyba ? h('span', { class: 'chyba-text' }, chyba) : null);
      if (chyba) chyb += 1; else radky.push({ misto_id: b, datum: ctx.dnes, mth: x });
      const pozor = chyba ? null : neobvyklyOdecet(rada, ctx.dnes, x);
      if (pozor) divne.push(`${ctx.misto(b)}: ${pozor}`);
    }
    if (chyb) { toast('Oprav červeně označená čísla.', 'chyba'); return; }
    if (!radky.length) { toast('Zadej aspoň jedno číslo.', 'chyba'); return; }
    if (radky.length < BOXY.length && !await potvrd('Uložit jen část?', `Vyplněno ${radky.length} z ${BOXY.length} boxů. Rutina se odškrtne, až budou všechny.`, { ano: 'Uložit' })) return;
    if (divne.length && !await potvrd('Sedí to?', divne.join(' '), { ano: 'Zapsat i tak' })) return;
    tl.disabled = true;
    try {
      const nove = await foto.nahraj();
      if (nove.length) { const stare = odecty.mth.filter((o) => o.datum === ctx.dnes).flatMap((o) => o.fotky || []); for (const r of radky) r.fotky = [...new Set([...stare, ...nove])]; }
      const v = await ctx.data.ulozOdecty(radky);
      toast(v?.vFronte ? 'Zapsáno, odešle se, až bude signál.' : 'Motohodiny zapsané ⏱️');
      hotovo(true);
    } catch (e) { tl.disabled = false; ctx.chyba(e); }
  };
  return { vyfotit: foto.vyfotit, uzel: h('div', null, h('div', { class: 'odecet-boxy' }, pole), foto.uzel, tl) };
}

/** Otevře zápis odečtu (fotit = rovnou fotoaparát). Vrací true, když se něco zapsalo. */
export async function zapsatOdecet(ctx, druh, odecty, { fotit = false } = {}) {
  let f = null;
  const okno = panel({
    titulek: `${MERIDLA[druh].ikona} ${MERIDLA[druh].nazev}`,
    obsah: (zavrit) => { f = druh === 'mth' ? formularMotohodin(ctx, odecty, zavrit) : formularMeridla(ctx, druh, odecty, zavrit); return f.uzel; },
  });
  if (fotit) { document.activeElement?.blur?.(); f.vyfotit(); }
  return Boolean(await okno);
}

/** Odečet zapsaný jinde než v rutině: dnešní položka v rutině se odškrtne taky (když ji tým má). */
export async function odskrtniOdecet(ctx, druh, den) {
  const id = Object.keys(ODECTY_RUTINY).find((k) => ODECTY_RUTINY[k] === druh);
  if (den !== ctx.dnes || !ctx.zaklad.rutina.some((p) => p.id === id && p.aktivni !== false)) return;
  if (!odectyTymu(ctx.zaklad.osoby, ctx.zaklad.nastaveni, den)(id)) return;
  try {
    if ((await ctx.data.rutina(den)).some((z) => z.polozka_id === id)) return;
    await ctx.data.ulozRutinu({ den, polozka_id: id, misto_id: 'mycka', vysledek: 'ok', poznamka: null, ukol_id: null, odklik: new Date().toISOString() });
  } catch { /* číslo je zapsané, rutina se odškrtne při otevření */ }
}
