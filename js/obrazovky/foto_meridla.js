// 📷 Foto měřidla k odečtu (Michal 15. 12. 2026: „Udělej k odečtům možnost focení vodoměrů i elektroměru a převod na čísla“).
// Po vyfocení appka sama najde číslice, přečte je v telefonu (bez AI a bez signálu) a vyplní do políčka. Na fotce je vidět
// rámeček, kde četla; když sedí jinde, jde posunout prstem a přečte se znovu. Fotka vzhůru nohama nebo na boku se srovná sama.
// Číslo vždycky potvrdí člověk tlačítkem Zapsat, fotka zůstane u odečtu.
import { h, ikona, toast, nahrad, zmensiObrazek } from '../ui.js';
import { BOXY, formatDatum, rozdilDni } from '../logika.js';
import { nactiFotku } from '../cteni.js';
import { vyrezFotky, nejvysStav, otocFotku, ctiRamecek, ctiFotku, ctiMotohodiny } from '../cteni_meridla.js';
import { nahrajFotkyBezpecne } from './spolecne.js';

const DRUHY = {
  voda: { co: 'vodoměr', jednotka: 'm³', des: 3, rezerva: 60, tip: 'Foť zblízka a shora, ať jsou číslice ostré. Sklíčko předtím otři.' },
  bouda: { co: 'elektroměr', jednotka: 'kWh', des: 2, rezerva: 300, tip: 'Foť zblízka a rovně proti displeji, bez blesku. Když je displej na fotce moc světlý, ťukni na něj, ať telefon ztmaví.' },
};
const cz = (x, des) => new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: des }).format(x);
const doPole = (x, des) => String(Math.round(x * 10 ** des) / 10 ** des).replace('.', ',');

/** Zmenšená fotka k uložení, otočená stejně jako na obrazovce. */
async function otocSoubor(blob, krat) {
  if (!(krat % 4)) return blob;
  const url = URL.createObjectURL(blob);
  try {
    const i = new Image(); i.src = url; await i.decode();
    const naBok = krat % 2 === 1; const c = document.createElement('canvas');
    c.width = naBok ? i.naturalHeight : i.naturalWidth; c.height = naBok ? i.naturalWidth : i.naturalHeight;
    const x = c.getContext('2d'); x.translate(c.width / 2, c.height / 2); x.rotate((krat % 4) * (Math.PI / 2)); x.drawImage(i, -i.naturalWidth / 2, -i.naturalHeight / 2);
    return (await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.85))) || blob;
  } catch { return blob; } finally { URL.revokeObjectURL(url); }
}

/**
 * Tlačítko na fotku a pod ním fotka s rámečkem. vstup = políčko, které se vyplní; rada = odečty (radaVodomeru) kvůli kontrole;
 * den() = den odečtu; poDatu(den) se zavolá, když je fotka z jiného dne; vcetneDne = porovnat i s odečtem z téhož dne (test
 * úniku). Vrací { uzel, vyfotit(), nahraj() → cesty do úložiště }.
 */
export function fotoMeridla(ctx, { druh, vstup, rada = [], den = () => ctx.dnes, poDatu = null, vcetneDne = false }) {
  const d = DRUHY[druh];
  const KLIC = `mycka.ramecek.${druh}`;
  let foto = null;         // { rgba, w, h } tak, jak je na obrazovce
  let soubor = null;       // zmenšená fotka k uložení (neotočená)
  let otoceno = 0;         // kolikrát o 90° je fotka na obrazovce otočená proti souboru
  let ramecek = null;      // v pixelech fotky: { x, y, w, h, uhel }
  let beh = 0;             // běžící čtení (starší se zahodí)
  let kolecka = null;      // js/cteni_kolecek.js, načte se až s první fotkou
  const platno = h('canvas', { class: 'mer-platno' });
  const ram = h('div', { class: 'mer-ram', role: 'img', 'aria-label': 'Rámeček, ve kterém appka čte číslice' }, h('i', { class: 'mer-uchyt lh' }), h('i', { class: 'mer-uchyt pd' }));
  const scena = h('div', { class: 'mer-scena' }, platno, ram);
  const vyrez = h('canvas', { class: 'mer-vyrez', role: 'img', 'aria-label': 'Zvětšené číslice z fotky' });
  const stav = h('p', { class: 'mer-stav', 'aria-live': 'polite' });
  const napoveda = h('p', { class: 'napoveda' }, d.tip);
  const tlOtocit = h('button', { class: 'tl svetle male', type: 'button', onclick: () => otocRucne() }, '↻ Otočit fotku');
  const obal = h('div', { class: 'mer-foto', hidden: true }, scena, h('div', { class: 'mer-pod' }, h('span', { class: 'tlumene' }, 'Rámeček jde posunout prstem.'), tlOtocit), vyrez, stav);
  const input = h('input', { type: 'file', accept: 'image/*', class: 'skryte', 'aria-label': `Fotka – ${d.co}` });
  const tlText = h('span', null, `Vyfotit ${d.co}`);
  const tl = h('button', { class: 'tl svetle', type: 'button', onclick: () => input.click() }, ikona('foto', 20), tlText);

  const rekni = (typ, ...co) => { stav.className = `mer-stav ${typ}`; nahrad(stav, ...co); };
  const kontrola = () => {
    const kdy = den();
    const pred = [...rada].filter((o) => o.datum < kdy || (vcetneDne && o.datum === kdy)).pop() || null;
    const po = rada.find((o) => o.datum > kdy) || null;
    const bezne = [...rada].reverse().find((o) => o.zaDen != null)?.zaDen ?? null;
    const posledni = pred ? Number(pred.stav) : null;
    const strop = nejvysStav({ posledni, zaDen: bezne, dni: pred ? rozdilDni(pred.datum, kdy) : null, rezerva: d.rezerva });
    return { pred, posledni, nejvys: po ? Math.min(strop, Number(po.stav)) : strop, nejmin: 4, vychoziDesetin: druh === 'bouda' ? 2 : 0 };
  };

  // ---------- Kreslení a posouvání rámečku ----------
  const naPlatno = (c, f) => { c.width = f.w; c.height = f.h; c.getContext('2d').putImageData(new ImageData(f.rgba, f.w, f.h), 0, 0); return c; };
  const umisti = () => {
    ram.hidden = !foto || !ramecek; vyrez.hidden = ram.hidden;
    if (ram.hidden) return;
    const p = (x) => `${x * 100}%`;
    Object.assign(ram.style, { left: p(ramecek.x / foto.w), top: p(ramecek.y / foto.h), width: p(ramecek.w / foto.w), height: p(ramecek.h / foto.h), transform: ramecek.uhel ? `rotate(${ramecek.uhel}rad)` : '' });
    const v = vyrezFotky(foto.rgba, foto.w, foto.h, ramecek, 120);
    if (v) naPlatno(vyrez, v); else vyrez.hidden = true;
  };
  const nakresli = () => {
    const k = Math.min(1, 900 / Math.max(foto.w, foto.h));
    platno.width = Math.round(foto.w * k); platno.height = Math.round(foto.h * k);
    platno.getContext('2d').drawImage(naPlatno(document.createElement('canvas'), foto), 0, 0, platno.width, platno.height);
    scena.style.setProperty('--pomer', String(foto.w / foto.h));
  };
  let tah = null;
  const bod = (e) => { const r = scena.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * foto.w, y: ((e.clientY - r.top) / r.height) * foto.h }; };
  const vFotce = (r) => ({ ...r, x: Math.max(-r.w * 0.3, Math.min(foto.w - r.w * 0.7, r.x)), y: Math.max(-r.h * 0.3, Math.min(foto.h - r.h * 0.7, r.y)) });
  ram.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    ram.setPointerCapture(e.pointerId);
    beh += 1;   // čtení starého místa už není potřeba
    tah = { co: e.target.classList.contains('lh') ? -1 : e.target.classList.contains('pd') ? 1 : 0, b: bod(e), r: { ...ramecek } };
  });
  ram.addEventListener('pointermove', (e) => {
    if (!tah) return;
    const b = bod(e); const [dx, dy] = [b.x - tah.b.x, b.y - tah.b.y]; const { r, co } = tah; const u = r.uhel || 0;
    if (!co) ramecek = vFotce({ ...r, x: r.x + dx, y: r.y + dy });
    else {   // roh: změní velikost podél natočeného rámečku, protější roh zůstane na místě
      const min = foto.w * 0.04; const [c, s] = [Math.cos(u), Math.sin(u)];
      const w = Math.min(foto.w, Math.max(min, r.w + co * (dx * c + dy * s))); const v = Math.min(foto.h, Math.max(min * 0.5, r.h + co * (dy * c - dx * s)));
      const [pw, pv] = [(co * (w - r.w)) / 2, (co * (v - r.h)) / 2];
      ramecek = { ...r, w, h: v, x: r.x + r.w / 2 + pw * c - pv * s - w / 2, y: r.y + r.h / 2 + pw * s + pv * c - v / 2 };
    }
    umisti();
  });
  ram.addEventListener('pointerup', () => { if (!tah) return; tah = null; ctiOdRuky(); });
  ram.addEventListener('pointercancel', () => { tah = null; });
  // Ťuknutí do fotky přenese rámeček na to místo
  platno.addEventListener('click', (e) => { if (!foto || !ramecek) return; const b = bod(e); ramecek = vFotce({ ...ramecek, x: b.x - ramecek.w / 2, y: b.y - ramecek.h / 2 }); umisti(); ctiOdRuky(); });

  // ---------- Čtení ----------
  const vychozi = () => {
    let m = null;
    try { m = JSON.parse(localStorage.getItem(KLIC)); } catch { /* nic */ }
    const w = foto.w * (m?.w > 0.05 && m.w < 1 ? m.w : 0.6); const v = w * (m?.pomer > 0.05 && m.pomer < 1 ? m.pomer : 0.24);
    return { x: (foto.w - w) / 2, y: (foto.h - v) / 2, w, h: v, uhel: 0 };
  };
  const ukaz = (nej, k) => {
    if (nej) ramecek = nej.r;
    umisti();
    setTimeout(() => stav.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 60);
    if (!nej) { rekni('pozor', '🟠 Číslice se mi nepodařilo přečíst. Posuň rámeček na ně, nebo číslo opiš. Fotka se uloží k odečtu.'); return; }
    const navic = k.posledni != null ? nej.stav - k.posledni : null;
    const text = `${cz(nej.stav, d.des)} ${d.jednotka}`;
    if (nej.sedi) {
      vstup.value = doPole(nej.stav, d.des);
      vstup.classList.remove('chyba');
      vstup.dispatchEvent(new Event('input', { bubbles: true }));
      try { localStorage.setItem(KLIC, JSON.stringify({ w: ramecek.w / foto.w, pomer: ramecek.h / ramecek.w })); } catch { /* bez úložiště */ }
      rekni(nej.jiste ? 'ok' : 'pozor', `${nej.jiste ? '✅' : '🟠'} Přečteno `, h('b', null, text), navic != null ? `, od ${formatDatum(k.pred.datum)} o ${cz(navic, navic < 10 ? 2 : 0)} víc.` : '.', nej.jiste ? ' Zkontroluj a zapiš.' : ' Nejsem si jistá, zkontroluj číslo.');
    } else {
      rekni('pozor', '🟠 Vidím ', h('b', null, text), k.pred ? `, ale na minulý odečet (${cz(k.posledni, d.des)}) to nesedí.` : '.', k.pred ? ' Posuň rámeček na číslice, nebo číslo opiš.' : ' Zkontroluj číslo a zapiš.');
      if (k.posledni == null) vstup.value = doPole(nej.stav, d.des);
    }
  };
  /** prace(k, zruseno) → { nej, … }; hlášky, chyby a zahození staršího běhu. */
  const cti = async (prace) => {
    beh += 1;
    const ted = beh; const k = kontrola();
    rekni('cte', '⏳ Čtu číslice…');
    await new Promise((ok) => setTimeout(ok, 40));   // ať se hláška stihne ukázat
    try {
      if (druh === 'voda') kolecka ??= await import('../cteni_kolecek.js');
      const v = await prace(k, () => ted !== beh);
      if (ted === beh) ukaz(v, k);
    } catch (e) {
      if (ted === beh) rekni('pozor', `🟠 ${e.message || 'Čtení se nepovedlo.'} Číslo opiš ručně, fotka se uloží.`);
    }
  };
  const ctiOdRuky = () => cti((k) => ctiRamecek(foto, druh, ramecek, k, { odRuky: true, kolecka }));
  const ctiCelou = (jenTak = false) => cti(async (k, zruseno) => {
    const v = await ctiFotku(foto, druh, k, { jenTak, navic: vychozi(), kolecka, zruseno });
    if (!v || zruseno()) return null;
    if (v.krat) { foto = v.foto; otoceno += v.krat; nakresli(); }
    ramecek = v.nej?.r || vychozi();
    return v.nej;
  });
  const otocRucne = () => { if (!foto) return; foto = otocFotku(foto, 1); otoceno += 1; nakresli(); ramecek = null; umisti(); ctiCelou(true); };

  input.onchange = async () => {
    const f = input.files[0];
    input.value = '';
    if (!f) return;
    obal.hidden = false;
    tlText.textContent = 'Vyfotit znovu';
    rekni('cte', '⏳ Otevírám fotku…');
    ram.hidden = true; vyrez.hidden = true; ramecek = null; otoceno = 0;
    try {
      [foto, soubor] = await Promise.all([nactiFotku(f), zmensiObrazek(f).then((x) => x.blob).catch(() => f)]);
    } catch (e) { foto = null; soubor = null; rekni('pozor', `🟠 ${e.message}`); return; }
    nakresli();
    const denFotky = foto.cas?.slice(0, 10);
    if (denFotky && denFotky < ctx.dnes && denFotky > '2020' && poDatu) { poDatu(denFotky); toast(`Fotka je z ${formatDatum(denFotky, true)}, dávám odečet na ten den.`); }
    await ctiCelou();
  };

  return {
    uzel: h('div', { class: 'mer' }, tl, input, obal, napoveda),
    /** Otevře fotoaparát (musí se volat rovnou z ťuknutí). */
    vyfotit: () => input.click(),
    /** Nahraje fotku (bez signálu počká v telefonu) a vrátí cesty k zapsání. */
    nahraj: async () => (soubor ? nahrajFotkyBezpecne(ctx, [await otocSoubor(soubor, otoceno)], `meridla/${druh}`) : []),
  };
}

/**
 * ⏱️ Foto obrazovky s motohodinami (OPH): čísla boxů se doplní do políček vstupy (Map box → input) podle minulých odečtů
 * rady (radyOdectu) – za den může přibýt nejvýš 24 hodin. Vrací { uzel, vyfotit(), nahraj() }.
 */
export function fotoMotohodin(ctx, { vstupy, rady }) {
  let soubor = null; let otoceno = 0; let beh = 0;
  const platno = h('canvas', { class: 'mer-platno' }); const scena = h('div', { class: 'mer-scena' }, platno);
  const stav = h('p', { class: 'mer-stav', 'aria-live': 'polite' }); const obal = h('div', { class: 'mer-foto', hidden: true }, scena, stav);
  const input = h('input', { type: 'file', accept: 'image/*', class: 'skryte', 'aria-label': 'Fotka – motohodiny' });
  const tlText = h('span', null, 'Vyfotit obrazovku');
  const rekni = (typ, ...co) => { stav.className = `mer-stav ${typ}`; nahrad(stav, ...co); };
  const ukaz = (f) => {
    const c = document.createElement('canvas'); c.width = f.w; c.height = f.h; c.getContext('2d').putImageData(new ImageData(f.rgba, f.w, f.h), 0, 0);
    const k = Math.min(1, 900 / Math.max(f.w, f.h)); platno.width = Math.round(f.w * k); platno.height = Math.round(f.h * k);
    platno.getContext('2d').drawImage(c, 0, 0, platno.width, platno.height); scena.style.setProperty('--pomer', String(f.w / f.h));
  };
  input.onchange = async () => {
    const f = input.files[0]; input.value = '';
    if (!f) return;
    beh += 1; const ted = beh; otoceno = 0; obal.hidden = false; tlText.textContent = 'Vyfotit znovu';
    rekni('cte', '⏳ Čtu motohodiny…');
    try {
      const [foto, maly] = await Promise.all([nactiFotku(f), zmensiObrazek(f).then((x) => x.blob).catch(() => f)]);
      soubor = maly; ukaz(foto);
      const rozsahy = BOXY.map((box) => { const pred = (rady.get(box) || []).filter((o) => o.datum < ctx.dnes).pop(); return pred ? { box, od: pred.mth, do: pred.mth + 24 * Math.max(1, rozdilDni(pred.datum, ctx.dnes)) } : null; }).filter(Boolean);
      if (!rozsahy.length) { rekni('pozor', '🟠 Zatím nemám s čím čísla porovnat, opiš je ručně. Fotka se uloží.'); return; }
      const v = await ctiMotohodiny(foto, { rozsahy, kolecka: await import('../cteni_kolecek.js'), zruseno: () => ted !== beh });
      if (!v || ted !== beh) return;
      const boxy = Object.entries(v.cisla);
      if (boxy.length && v.krat) { otoceno = v.krat; ukaz(v.foto); }
      for (const [box, x] of boxy) { const i = vstupy.get(box); i.value = String(x.stav); i.classList.remove('chyba'); i.dispatchEvent(new Event('input', { bubbles: true })); }
      const chybi = BOXY.filter((b) => !(b in v.cisla)); const nejiste = boxy.filter(([, x]) => !x.jiste).map(([b]) => ctx.misto(b));
      if (!boxy.length) rekni('pozor', '🟠 Motohodiny jsem na fotce nepřečetla. Opiš je ručně, fotka se uloží.');
      else if (chybi.length || nejiste.length) rekni('pozor', `🟠 Přečteno ${boxy.length} z ${BOXY.length} boxů. `, chybi.length ? `Doplň: ${chybi.map((b) => ctx.misto(b)).join(', ')}. ` : '', nejiste.length ? `Nejsem si jistá: ${nejiste.join(', ')}.` : '');
      else rekni('ok', '✅ Přečteno všech 5 boxů. Zkontroluj čísla a zapiš.');
    } catch (e) { if (ted === beh) rekni('pozor', `🟠 ${e.message || 'Čtení se nepovedlo.'} Čísla opiš ručně.`); }
  };
  return {
    uzel: h('div', { class: 'mer' }, h('button', { class: 'tl svetle', type: 'button', onclick: () => input.click() }, ikona('foto', 20), tlText), input, obal,
      h('p', { class: 'napoveda' }, 'Foť rovně proti panelu a tak blízko, aby byly vidět všechny boxy. Bez blesku.')),
    vyfotit: () => input.click(),
    nahraj: async () => (soubor ? nahrajFotkyBezpecne(ctx, [await otocSoubor(soubor, otoceno)], 'motohodiny') : []),
  };
}
