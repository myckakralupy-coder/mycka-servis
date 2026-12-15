// 🧾 Archiv faktur (Náklady → Faktury): seznam s hledáním a filtry, detail s položkami, platbou a souborem, ruční oprava,
// nahrání faktury, zařazení plateb bez faktury a adresář dodavatelů s kategoriemi.
import { h, panel, potvrd, toast, prazdne, nahrad } from '../ui.js';
import { formatKc, formatDatum, formatCas, dnesISO, nazevMesice } from '../logika.js';
import { KATEGORIE, kategorie, klicDokladu } from '../naklady.js';

const cz = (x, des = 2) => (x == null ? '–' : new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: des }).format(x));
const DRUHY = { faktura: 'Faktura', dobropis: 'Opravný doklad', zaloha: 'Zálohová faktura', platba: 'Doklad o platbě', vydana: 'Vydaná faktura', jine: 'Jiný doklad' };
const STAV_TRIDA = { zaplaceno: 'zeleny', po_splatnosti: 'cerveny', dvakrat: 'cerveny', jinak: 'oranzovy', ceka: 'modry', nevim: '', neplati_se: '' };
const penize = (castka, mena) => (castka == null ? '–' : mena && mena !== 'CZK' ? `${cz(castka)} ${mena}` : formatKc(castka));
const cislo = (v) => { const t = String(v ?? '').replace(/\s/g, '').replace(',', '.'); return t === '' ? null : Number(t); };
const volbyKategorii = (vybrana, prazdna = null) => [prazdna ? h('option', { value: '' }, prazdna) : null, ...KATEGORIE.map((k) => h('option', { value: k.id, selected: k.id === vybrana }, `${k.ikona} ${k.nazev}`))];
const pole = (popis, prvek, pod = null) => h('label', { class: 'pole blok' }, h('div', { class: 'label' }, popis), prvek, pod ? h('small', { class: 'vedlejsi' }, pod) : null);

const naBase64 = (soubor) => new Promise((ok, chyba) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, ''));
  r.onerror = () => chyba(new Error('Soubor nejde přečíst.'));
  r.readAsDataURL(soubor);
});

/** Stav čtení faktur z e-mailu (stejný ukazuje Správa). */
function pruhEmailu(ctx) {
  const pruh = h('div', { class: 'web-stav' }, '⏳ Zjišťuji, jestli chodí faktury z e-mailu…');
  ctx.data.fakturyStav().then((x) => {
    const kdy = (ts) => (ts ? `${formatDatum(dnesISO(new Date(ts)))} v ${formatCas(ts)}` : '');
    if (x?.ukazka) { pruh.className = 'web-stav pruh info'; pruh.textContent = 'V ukázce se e-maily nečtou, faktury jsou vymyšlené.'; return; }
    const bezi = x?.klic && x.naposledy;
    pruh.className = `web-stav pruh ${bezi ? 'info' : 'varovani'}`;
    nahrad(pruh, bezi ? `📧 Faktury z e-mailu se čtou samy, naposledy ${kdy(x.naposledy)}.${x.bez_souboru ? ` ${x.bez_souboru} starších je zatím bez PDF.` : ''}${x.neposlano ? ` ${x.neposlano} e-mailů se nepodařilo přečíst.` : ''}`
      : h('span', null, `⚠️ Skript, který bere faktury z e-mailu, ${x?.klic ? 'se ještě neozval – spustil jsi v něm „nastavit“?' : 'ještě není nastavený.'} `, h('a', { href: '#/sprava/nastaveni' }, 'Nastavit ve Správě →')));
  }).catch(() => { pruh.className = 'web-stav pruh varovani'; pruh.textContent = 'Stav čtení e-mailů teď nejde zjistit.'; });
  return pruh;
}

let filtr = { text: '', kat: '', stav: '' };   // zůstane i po návratu z detailu
const FILTRY = { '': 'Všechny', kontrola: 'Ke kontrole', nezaplacene: 'Nezaplacené', dvakrat: 'Divné platby', bez: 'Nepočítají se' };
const projde = { kontrola: (f) => f.stav === 'kontrola', nezaplacene: (f) => ['ceka', 'po_splatnosti'].includes(f.platba.stav), dvakrat: (f) => ['dvakrat', 'jinak'].includes(f.platba.stav), bez: (f) => !f.naklad };

export function archivFaktur(ctx, n) {
  const { faktury, bezFaktury } = n.v.rozbor;
  const seznam = h('div');
  const hledat = h('input', { class: 'vstup', type: 'search', placeholder: 'Hledat dodavatele, číslo, položku…', value: filtr.text, 'aria-label': 'Hledat ve fakturách' });
  const kat = h('select', { class: 'vstup', 'aria-label': 'Kategorie' }, volbyKategorii(filtr.kat, 'Všechny kategorie'));
  const stav = h('select', { class: 'vstup', 'aria-label': 'Stav' }, Object.entries(FILTRY).map(([id, nazev]) => h('option', { value: id, selected: id === filtr.stav }, nazev)));
  let vTextu = new Set();
  const bezHacku = (x) => String(x || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const vykresli = () => {
    const q = bezHacku(filtr.text).trim();
    const vybrane = faktury.filter((f) => (!filtr.kat || f.kat === filtr.kat) && (!filtr.stav || projde[filtr.stav](f))
      && (!q || vTextu.has(f.id) || bezHacku([f.jmeno, f.dodavatel_nazev, f.cislo, f.vs, f.celkem, f.poznamka, f.email_predmet, ...(f.polozky || []).map((p) => p.nazev)].join(' ')).includes(q)))
      .sort((a, b) => ((a.vystaveno || '') < (b.vystaveno || '') ? 1 : -1));
    const mesice = [...new Set(vybrane.map((f) => (f.vystaveno || f.prijato || '').slice(0, 7)))];
    nahrad(seznam, vybrane.length ? mesice.slice(0, q || filtr.kat || filtr.stav ? 60 : 14).map((m, i) => {
      const jeho = vybrane.filter((f) => (f.vystaveno || f.prijato || '').slice(0, 7) === m);
      return h('details', { class: 'karta faktury-mesic', open: i < 2 || Boolean(q || filtr.stav) },
        h('summary', null, h('span', null, m ? nazevMesice(`${m}-01`) : 'Bez data'), h('b', null, formatKc(jeho.filter((f) => f.naklad).reduce((a, f) => a + Number(f.celkem_kc || 0), 0)))),
        h('ul', { class: 'seznam' }, jeho.map((f) => radekFaktury(f, n))));
    }) : prazdne('🧾', faktury.length ? 'Nic takového v archivu není.' : 'Archiv je zatím prázdný.'));
  };
  let cas = null;
  hledat.oninput = () => {
    filtr.text = hledat.value; vTextu = new Set(); vykresli();
    clearTimeout(cas);
    if (filtr.text.trim().length >= 4) cas = setTimeout(async () => { const t = filtr.text; const ids = await ctx.data.hledejVeFakturach(t).catch(() => []); if (t === filtr.text && ids.length) { vTextu = new Set(ids); vykresli(); } }, 500);
  };
  kat.onchange = () => { filtr.kat = kat.value; vykresli(); };
  stav.onchange = () => { filtr.stav = stav.value; vykresli(); };
  vykresli();

  const soubor = h('input', { type: 'file', accept: '.pdf,.isdoc,.jpg,.jpeg,.png,application/pdf,image/*', multiple: true, class: 'skryte' });
  const nahrat = h('button', { class: 'tl svetle', type: 'button', onclick: () => soubor.click() }, '📄 Nahrát fakturu');
  soubor.onchange = async () => {
    const vybrane = [...soubor.files]; soubor.value = '';
    if (!vybrane.length) return;
    nahrat.disabled = true; nahrat.textContent = '⏳ Čtu…';
    const pocty = {};
    try {
      for (const f of vybrane) {
        const foto = /\.(jpe?g|png|heic|webp)$/i.test(f.name) || f.type.startsWith('image/');
        const v = await ctx.data.nahrajFaktury([{ nazev: f.name, data: await naBase64(f), ...(foto ? { text: 'Faktura' } : {}) }]);
        const x = v?.vysledky?.[0] || {};
        pocty[x.stav] = (pocty[x.stav] || 0) + 1;
        if (x.stav === 'chyba') toast(`${f.name}: ${x.zprava}`, 'chyba');
      }
      toast([pocty.zapsano ? `${pocty.zapsano}× zapsáno` : null, pocty.doplneno ? `${pocty.doplneno}× už tu byla, doplněno` : null, pocty.preskoceno ? `${pocty.preskoceno}× to není faktura` : null, pocty.ocr ? `${pocty.ocr}× je to sken – pošli ho na e-mail myčky, tam se přečte` : null].filter(Boolean).join(', ') || 'Hotovo', pocty.zapsano || pocty.doplneno ? undefined : 'chyba');
      ctx.obnov();
    } catch (e) { ctx.chyba(e); nahrat.disabled = false; nahrat.textContent = '📄 Nahrát fakturu'; }
  };

  const neznam = bezFaktury.filter((p) => p.kategorie === 'nezarazeno');
  const radekPlatby = (p) => h('li', null, h('button', { class: 'radek radek-tl', type: 'button', onclick: () => zaraditPlatbu(ctx, n, p) },
    h('div', { class: 'hlavni' }, h('div', { class: 'nazev' }, p.nazev), h('div', { class: 'vedlejsi' }, [formatDatum(p.datum, true), p.protiucet, p.vs && !/kartou/i.test(p.typ || '') ? `VS ${p.vs}` : null].filter(Boolean).join(' · ')),
      h('div', { class: 'stitky' }, h('span', { class: `stitek ${p.kategorie === 'nezarazeno' ? 'oranzovy' : ''}` }, `${kategorie(p.kategorie).ikona} ${kategorie(p.kategorie).nazev}`))),
    h('b', null, formatKc(-Number(p.castka)))));

  return h('div', null,
    pruhEmailu(ctx),
    h('div', { class: 'tlacitka', style: { margin: '10px 0' } }, nahrat, soubor, h('button', { class: 'tl svetle', type: 'button', onclick: () => upravitFakturu(ctx, n, null) }, '+ Zapsat ručně')),
    h('div', { class: 'faktury-filtr' }, hledat, h('div', { class: 'dve-pole' }, kat, stav)),
    seznam,
    bezFaktury.length ? h('details', { class: 'karta faktury-mesic', open: neznam.length > 0 },
      h('summary', null, h('span', null, `💳 Platby bez faktury (${bezFaktury.length})`), neznam.length ? h('span', { class: 'stitek oranzovy' }, `${neznam.length} nezařazené`) : null),
      h('p', { class: 'popis' }, 'Odešly z účtu a fakturu k nim nemám. Ťukni a zařaď je, stejná platba se příště zařadí sama.'),
      h('ul', { class: 'seznam' }, [...neznam, ...bezFaktury.filter((p) => p.kategorie !== 'nezarazeno')].sort((a, b) => (a.kategorie === 'nezarazeno' ? 0 : 1) - (b.kategorie === 'nezarazeno' ? 0 : 1) || (a.datum < b.datum ? 1 : -1)).slice(0, 80).map(radekPlatby))) : null,
    kartaDodavatelu(ctx, n));
}

function radekFaktury(f, n) {
  return h('li', null, h('button', { class: 'radek radek-tl', type: 'button', onclick: () => n.otevri(f) },
    h('div', { class: 'hlavni' },
      h('div', { class: 'nazev' }, `${kategorie(f.kat).ikona} ${f.jmeno}`),
      h('div', { class: 'vedlejsi' }, [f.druh !== 'faktura' ? DRUHY[f.druh] : null, f.cislo, formatDatum(f.vystaveno), f.obdobi && f.obdobi.slice(0, 7) !== f.vystaveno?.slice(0, 7) ? `za ${nazevMesice(f.obdobi).split(' ')[0]}` : null].filter(Boolean).join(' · ')),
      h('div', { class: 'stitky' },
        f.stav === 'kontrola' ? h('span', { class: 'stitek oranzovy' }, '🧐 zkontrolovat') : null,
        f.platba.text ? h('span', { class: `stitek ${STAV_TRIDA[f.platba.stav]}` }, f.platba.stav === 'nevim' ? 'platbu nevidím' : f.platba.text) : null,
        f.naklad ? null : h('span', { class: 'stitek' }, 'nepočítá se'))),
    h('div', { class: 'vyuctovani-castka' }, h('b', null, f.celkem == null ? '?' : formatKc(f.celkem_kc)), f.mena !== 'CZK' ? h('small', null, penize(f.celkem, f.mena)) : null)));
}

// =====================================================================
// Detail a úprava faktury
// =====================================================================
export async function detailFaktury(ctx, n, f) {
  const udaj = (nazev, hodnota) => (hodnota == null || hodnota === '' ? null : h('div', null, h('dt', null, nazev), h('dd', null, hodnota)));
  const soubor = h('span');
  if (f.soubor) ctx.data.urlDokladu(f.soubor).then((url) => nahrad(soubor, h('a', { class: 'tl svetle plne', href: url, target: '_blank', rel: 'noopener' }, f.soubor_typ?.startsWith('image/') ? '🖼️ Otevřít fotku faktury' : '📄 Otevřít fakturu'))).catch(() => {});
  const akce = await panel({
    titulek: `${kategorie(f.kat).ikona} ${f.jmeno}`,
    podtitulek: [DRUHY[f.druh], f.cislo, f.obdobi ? `za ${nazevMesice(f.obdobi)}` : null].filter(Boolean).join(' · '),
    obsah: (zavrit) => h('div', { class: 'dil-detail' },
      f.stav === 'kontrola' ? h('div', { class: 'pruh varovani' }, `🧐 ${(f.chyby || []).join(', ') || 'Zkontroluj údaje'}${f.chyby?.length ? ' – doplň to v úpravě' : ''}.`) : null,
      (f.upozorneni || []).map((u) => h('div', { class: 'pruh info' }, u)),
      h('dl', { class: 'udaje' },
        udaj('Celkem s DPH', penize(f.celkem, f.mena)), f.mena !== 'CZK' ? udaj('V korunách', `${formatKc(f.celkem_kc)} (kurz ${cz(f.kurz, 3)})`) : null,
        udaj('Bez DPH', f.zaklad != null ? penize(f.zaklad, f.mena) : null), udaj('DPH', f.dph ? penize(f.dph, f.mena) : null), f.k_uhrade != null && Math.abs(f.k_uhrade - (f.celkem || 0)) > 1 ? udaj('K úhradě', penize(f.k_uhrade, f.mena)) : null,
        udaj('Platba', f.platba.text || null), udaj('Vystavená', formatDatum(f.vystaveno, true)), udaj('Splatná', formatDatum(f.splatnost, true)),
        udaj('Variabilní symbol', f.vs), udaj('Účet', f.ucet), udaj('IČO / VAT', f.dodavatel), udaj('Kategorie', kategorie(f.kat).nazev), f.mesicu > 1 ? udaj('Rozpočítaná', `na ${f.mesicu} měsíců`) : null, f.preneseni ? udaj('DPH', 'přenesená daňová povinnost') : null,
        udaj('Poznámka', f.poznamka)),
      f.polozky?.length ? h('details', { class: 'polozky-faktury', open: f.polozky.length <= 6 }, h('summary', null, `Položky (${f.polozky.length})`),
        h('ul', { class: 'pohyby' }, f.polozky.map((p) => h('li', null, h('span', null, h('b', null, p.nazev), p.mnozstvi != null && p.cena_j != null ? ` · ${cz(p.mnozstvi, 3)} ${p.jednotka || '×'} po ${cz(p.cena_j)}` : ''), h('b', null, penize(p.zaklad, f.mena)))))) : null,
      f.platba.platby?.length ? h('details', { class: 'polozky-faktury' }, h('summary', null, `Platby z účtu (${f.platba.platby.length})`),
        h('ul', { class: 'pohyby' }, f.platba.platby.map((p) => h('li', null, h('span', null, `${formatDatum(p.datum, true)} · ${p.protiucet || p.typ}`), h('b', null, formatKc(-Number(p.castka))))))) : null,
      soubor,
      f.odkaz ? h('a', { class: 'tl svetle plne', href: f.odkaz, target: '_blank', rel: 'noopener' }, '🔗 Otevřít fakturu na webu') : null,
      f.email_id ? h('a', { class: 'tl text plne', href: `https://mail.google.com/mail/?authuser=myckakralupy%40gmail.com#all/${f.email_id}`, target: '_blank', rel: 'noopener' }, '📧 E-mail v Gmailu') : null,
      h('div', { class: 'tlacitka', style: { marginTop: '12px' } },
        f.stav === 'kontrola' && f.celkem != null ? h('button', { class: 'tl zelene', onclick: () => zavrit('potvrdit') }, '✓ Sedí to') : null,
        h('button', { class: 'tl svetle', onclick: () => zavrit('upravit') }, 'Upravit'),
        ['po_splatnosti', 'ceka', 'nevim'].includes(f.platba.stav) ? h('button', { class: 'tl svetle', onclick: () => zavrit('zaplaceno') }, 'Zaplaceno jinak') : null,
        h('button', { class: 'tl svetle', onclick: () => zavrit('vyradit') }, f.stav === 'vyrazeno' ? 'Zase počítat' : 'Nepočítat'))),
  });
  const cista = (zmeny) => { const { jmeno, kat, naklad, platba, ...x } = f; return { ...x, rucne: true, ...zmeny }; };
  try {
    if (akce === 'potvrdit') { await ctx.data.ulozFakturu(cista({ stav: 'ok', chyby: [] })); toast('Potvrzeno ✓'); ctx.obnov(); }
    if (akce === 'zaplaceno') { await ctx.data.ulozFakturu(cista({ zaplaceno: true })); toast('Označeno jako zaplacené'); ctx.obnov(); }
    if (akce === 'vyradit') { await ctx.data.ulozFakturu(cista({ stav: f.stav === 'vyrazeno' ? 'ok' : 'vyrazeno' })); toast(f.stav === 'vyrazeno' ? 'Zase se počítá' : 'Do nákladů se nepočítá, v archivu zůstane'); ctx.obnov(); }
    if (akce === 'upravit') await upravitFakturu(ctx, n, f);
  } catch (e) { ctx.chyba(e); }
}

async function upravitFakturu(ctx, n, f) {
  const dodavatele = [...n.p.dodavatele].filter((d) => !d.klic.startsWith('platba:')).sort((a, b) => a.nazev.localeCompare(b.nazev, 'cs'));
  const vstup = (typ, hodnota, dalsi = {}) => h('input', { class: 'vstup', type: typ, value: hodnota ?? '', autocomplete: 'off', ...dalsi });
  const castka = (hodnota) => vstup('text', hodnota == null ? '' : String(hodnota).replace('.', ','), { inputmode: 'decimal' });
  const novyNazev = vstup('text', '', { placeholder: 'Jméno dodavatele' });
  const noveIco = vstup('text', '', { placeholder: 'IČO', inputmode: 'numeric' });
  const novy = h('div', { class: 'dve-pole', hidden: true }, pole('Nový dodavatel', novyNazev), pole('IČO', noveIco));
  const dod = h('select', { class: 'vstup', onchange: () => { novy.hidden = dod.value !== '+'; } }, h('option', { value: '' }, 'Vyber…'), dodavatele.map((d) => h('option', { value: d.klic, selected: d.klic === f?.dodavatel }, d.nazev)), h('option', { value: '+' }, '+ Nový dodavatel'));
  const p = {
    cislo: vstup('text', f?.cislo), druh: h('select', { class: 'vstup' }, Object.entries(DRUHY).map(([k, v]) => h('option', { value: k, selected: k === (f?.druh || 'faktura') }, v))),
    vystaveno: vstup('date', f?.vystaveno || (f ? '' : ctx.dnes)), splatnost: vstup('date', f?.splatnost), obdobi: vstup('month', (f?.obdobi || f?.vystaveno || ctx.dnes).slice(0, 7)), mesicu: vstup('number', f?.mesicu || 1, { min: 1, max: 60 }),
    celkem: castka(f?.celkem), zaklad: castka(f?.zaklad), k_uhrade: castka(f?.k_uhrade), vs: vstup('text', f?.vs, { inputmode: 'numeric' }), ucet: vstup('text', f?.ucet),
    mena: h('select', { class: 'vstup' }, ['CZK', 'EUR', 'PLN', 'USD'].map((m) => h('option', { value: m, selected: m === (f?.mena || 'CZK') }, m))), kurz: castka(f?.kurz || 1),
    kategorie: h('select', { class: 'vstup' }, volbyKategorii(f?.kategorie, 'Podle dodavatele')), poznamka: h('textarea', { class: 'vstup', maxlength: 1000, value: f?.poznamka || '' }),
  };
  const zprava = h('div', { 'aria-live': 'polite' });
  const ulozit = async (zavrit) => {
    const chyba = (t) => nahrad(zprava, h('p', { class: 'chyba-text' }, t));
    let klic = dod.value;
    const jmeno = novyNazev.value.trim();
    if (klic === '+') {
      if (!jmeno) return chyba('Napiš jméno dodavatele.');
      klic = noveIco.value.replace(/\s/g, '') || `rucne:${jmeno.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').slice(0, 40)}`;
    }
    if (!klic) return chyba('Vyber dodavatele.');
    if (!p.cislo.value.trim()) return chyba('Napiš číslo faktury.');
    const c = Object.fromEntries(['celkem', 'zaklad', 'k_uhrade', 'kurz'].map((k) => [k, cislo(p[k].value)]));
    if (c.celkem == null || Object.values(c).some((x) => x != null && !Number.isFinite(x))) return chyba('Zkontroluj částky (stačí Celkem s DPH).');
    if (!p.vystaveno.value || !/^\d{4}-\d{2}$/.test(p.obdobi.value)) return chyba('Doplň datum vystavení a měsíc.');
    try {
      if (dod.value === '+') await ctx.data.ulozDodavatele({ klic, nazev: jmeno, kategorie: p.kategorie.value || 'nezarazeno' });
      const { jmeno: _j, kat: _k, naklad: _n, platba: _p, ...puvodni } = f || {};
      await ctx.data.ulozFakturu({
        ...puvodni, ...(f ? {} : { doklad: klicDokladu(klic, p.cislo.value), zdroj: 'rucne' }), dodavatel: klic, druh: p.druh.value, cislo: p.cislo.value.trim(), vs: p.vs.value.trim() || null, ucet: p.ucet.value.trim() || null,
        vystaveno: p.vystaveno.value, splatnost: p.splatnost.value || null, obdobi: `${p.obdobi.value}-01`, mesicu: Math.max(1, Number(p.mesicu.value) || 1), mena: p.mena.value, kurz: c.kurz || 1, celkem: c.celkem, zaklad: c.zaklad, dph: c.zaklad == null ? null : Math.round((c.celkem - c.zaklad) * 100) / 100,
        k_uhrade: c.k_uhrade ?? c.celkem, kategorie: p.kategorie.value || null, poznamka: p.poznamka.value.trim() || null, stav: f?.stav === 'vyrazeno' ? 'vyrazeno' : 'ok', chyby: [], rucne: true });
      zavrit(true);
    } catch (e) { chyba(/faktura_doklad_key/.test(e.message) ? 'Faktura s tímhle číslem od tohohle dodavatele už v archivu je.' : e.message); }
    return null;
  };
  const ok = await panel({
    titulek: f ? 'Upravit fakturu' : 'Zapsat fakturu',
    podtitulek: 'Ručně upravenou fakturu už skript nepřepíše.',
    obsah: (zavrit) => h('div', null,
      pole('Dodavatel *', dod), novy,
      h('div', { class: 'dve-pole' }, pole('Číslo faktury *', p.cislo), pole('Druh', p.druh)),
      h('div', { class: 'dve-pole' }, pole('Celkem s DPH *', p.celkem), pole('Bez DPH', p.zaklad, 'prázdné = dodavatel není plátce')),
      h('div', { class: 'dve-pole' }, pole('Vystavená *', p.vystaveno), pole('Splatná', p.splatnost)),
      h('div', { class: 'dve-pole' }, pole('Za měsíc *', p.obdobi), pole('Rozpočítat na měsíců', p.mesicu, 'roční pojištění = 12')),
      pole('Kategorie', p.kategorie),
      h('details', { class: 'jak-hlidam' }, h('summary', null, 'Další údaje'),
        h('div', { class: 'dve-pole' }, pole('Variabilní symbol', p.vs), pole('Účet dodavatele', p.ucet)), h('div', { class: 'dve-pole' }, pole('Měna', p.mena), pole('Kurz (Kč za 1)', p.kurz)), pole('K úhradě', p.k_uhrade, 'když se liší od celkem (záloha)'), pole('Poznámka', p.poznamka)),
      zprava,
      h('button', { class: 'tl plne velke', type: 'button', onclick: () => ulozit(zavrit) }, 'Uložit'),
      f ? h('button', { class: 'tl text', type: 'button', style: { color: 'var(--cervena)', marginTop: '8px' }, onclick: () => zavrit('smazat') }, 'Smazat z archivu') : null),
  });
  if (ok === true) { toast('Uloženo'); ctx.obnov(); }
  if (ok === 'smazat' && await potvrd('Smazat fakturu?', `${f.jmeno}, ${f.cislo || 'bez čísla'}. Z e-mailu se znovu nestáhne. Když ji jen nechceš v nákladech, dej radši „Nepočítat“.`, { ano: 'Smazat', nebezpecne: true })) {
    try { await ctx.data.smazFakturu(f.id); toast('Smazáno'); ctx.obnov(); } catch (e) { ctx.chyba(e); }
  }
}

// =====================================================================
// Platba bez faktury a dodavatelé
// =====================================================================
async function zaraditPlatbu(ctx, n, p) {
  const nazev = h('input', { class: 'vstup', value: p.nazev || '', maxlength: 120 });
  const kat = h('select', { class: 'vstup' }, volbyKategorii(p.kategorie));
  const obchod = [p.komentar, p.identifikace, p.zprava].join(' ').match(/nákup:\s*([^,]+)/i)?.[1]?.trim() || null;
  const vzdy = h('input', { type: 'checkbox', checked: Boolean(p.protiucet || obchod) });
  const kandidati = n.v.rozbor.faktury.filter((f) => f.naklad && !f.platba.platby.length && f.celkem_kc != null && Math.abs(Number(f.celkem_kc) + Number(p.castka)) < Math.max(2, Number(f.celkem_kc) * 0.05)).slice(0, 5);
  const fakt = h('select', { class: 'vstup' }, h('option', { value: '' }, 'Faktura není'), kandidati.map((f) => h('option', { value: f.id }, `${f.jmeno} ${f.cislo} – ${formatKc(f.celkem_kc)}`)));
  const ok = await panel({
    titulek: `💳 ${formatKc(-Number(p.castka))}`,
    podtitulek: [formatDatum(p.datum, true), p.protiucet, p.vs ? `VS ${p.vs}` : null, p.komentar || p.zprava || p.identifikace].filter(Boolean).join(' · '),
    obsah: (zavrit) => h('div', null,
      kandidati.length ? pole('Patří k faktuře?', fakt) : null,
      pole('Co to bylo', nazev), pole('Kategorie', kat),
      p.protiucet || obchod ? h('label', { class: 'prepinac blok' }, h('span', null, h('b', null, 'Pamatovat si to'), h('small', null, p.protiucet ? `všechny platby na účet ${p.protiucet}` : `všechny nákupy v „${obchod}“`)), vzdy) : null,
      h('button', { class: 'tl plne velke', type: 'button', onclick: () => zavrit(true) }, 'Zařadit')),
  });
  if (!ok) return;
  try {
    const jmeno = nazev.value.trim() || 'Platba';
    if (fakt.value) await ctx.data.ulozZarazeni({ pohyb_id: p.id, faktura_id: fakt.value });
    else if (vzdy.checked && (p.protiucet || obchod)) {
      const znam = p.dodavatel ? n.p.dodavatele.find((d) => d.klic === p.dodavatel) : null;
      await ctx.data.ulozDodavatele(znam ? { ...znam, nazev: jmeno, kategorie: kat.value } : { klic: `platba:${(p.protiucet || obchod).toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').slice(0, 48)}`, nazev: jmeno, kategorie: kat.value, ucty: p.protiucet ? [p.protiucet] : [], hledat: p.protiucet ? [] : [obchod.toLowerCase()] });
      if (p.zarazeni) await ctx.data.smazZarazeni(p.id);
    } else await ctx.data.ulozZarazeni({ pohyb_id: p.id, kategorie: kat.value, nazev: jmeno });
    toast('Zařazeno ✓');
    ctx.obnov();
  } catch (e) { ctx.chyba(e); }
}

function kartaDodavatelu(ctx, n) {
  const rok = ctx.dnes.slice(0, 4);
  const soucty = new Map();
  for (const f of n.v.rozbor.faktury) if (f.naklad && f.vystaveno?.startsWith(rok)) soucty.set(f.dodavatel, (soucty.get(f.dodavatel) || 0) + Number(f.zaklad_kc || 0));
  for (const p of n.v.rozbor.bezFaktury) if (p.dodavatel && p.datum.startsWith(rok) && p.kategorie !== 'neni_naklad') soucty.set(p.dodavatel, (soucty.get(p.dodavatel) || 0) - Number(p.castka));
  const seznam = [...n.p.dodavatele].sort((a, b) => (soucty.get(b.klic) || 0) - (soucty.get(a.klic) || 0));
  return h('details', { class: 'karta faktury-mesic' },
    h('summary', null, h('span', null, `🏢 Dodavatelé (${seznam.length})`), h('small', null, `za rok ${rok}`)),
    h('p', { class: 'popis' }, 'Podle dodavatele se faktura i platba zařadí do kategorie. Ťuknutím ji změníš.'),
    h('ul', { class: 'seznam' }, seznam.map((d) => h('li', null, h('button', { class: 'radek radek-tl', type: 'button', onclick: () => upravitDodavatele(ctx, d) },
      h('div', { class: 'hlavni' }, h('div', { class: 'nazev' }, d.nazev), h('div', { class: 'stitky' }, h('span', { class: `stitek ${d.kategorie === 'nezarazeno' ? 'oranzovy' : ''}` }, `${kategorie(d.kategorie).ikona} ${kategorie(d.kategorie).nazev}`), d.pravidelne ? h('span', { class: 'stitek' }, 'každý měsíc') : null)),
      h('b', null, soucty.get(d.klic) ? formatKc(soucty.get(d.klic)) : '–'))))));
}

async function upravitDodavatele(ctx, d) {
  const nazev = h('input', { class: 'vstup', value: d.nazev, maxlength: 120 });
  const kat = h('select', { class: 'vstup' }, volbyKategorii(d.kategorie));
  const pravidelne = h('input', { type: 'checkbox', checked: Boolean(d.pravidelne) });
  const ucty = h('input', { class: 'vstup', value: (d.ucty || []).join(', ') });
  const hledat = h('input', { class: 'vstup', value: (d.hledat || []).join(', ') });
  const ok = await panel({
    titulek: d.nazev, podtitulek: d.klic.includes(':') ? 'platby bez faktury' : `IČO / VAT ${d.klic}`,
    obsah: (zavrit) => h('div', null,
      pole('Jméno', nazev), pole('Kategorie', kat),
      h('label', { class: 'prepinac blok' }, h('span', null, h('b', null, 'Faktura chodí každý měsíc'), h('small', null, 'když nepřijde, dám vědět')), pravidelne),
      pole('Účty, kam se mu platí', ucty, 'platba na jiný účet se ohlásí'), pole('Text v platbě kartou', hledat, 'třeba „drogerie“'),
      h('button', { class: 'tl plne velke', type: 'button', onclick: () => zavrit(true) }, 'Uložit')),
  });
  if (!ok) return;
  const casti = (x) => x.value.split(',').map((s) => s.trim()).filter(Boolean);
  try { await ctx.data.ulozDodavatele({ klic: d.klic, nazev: nazev.value.trim() || d.nazev, kategorie: kat.value, pravidelne: pravidelne.checked, ucty: casti(ucty), hledat: casti(hledat), poznamka: d.poznamka || null }); toast('Uloženo'); ctx.obnov(); } catch (e) { ctx.chyba(e); }
}
