// Počítadla (jen správce): stav panelu myčky Ehrle (Ekonomika → TOTAL) kdykoli – třeba při doplňování měničky.
// Z rozdílů appka spočítá tržbu mezi zápisy; poslední zápis v měsíci nabídne počítadlo Měsíc do výčetky (Panel myčky).
// Čísla appka přečte sama z fotek panelu (Tesseract.js v telefonu, bez AI); text od Groka jde vložit jako záloha.
import { h, panel, potvrd, toast, nahrad } from '../ui.js';
import { prectiPanelZFotky, ukonciCtecku } from '../cteni.js';
import { hlavicka, obrazovka, pruhUkazky, fotkySNavodem, nahledFotek, nahrajFotkyBezpecne } from './spolecne.js';
import {
  PANEL_PLATBY, PANEL_OBDOBI, cteniPaneluZTextu, kontrolaPanelu, rozdilPanelu, panelZaMesic, dnesISO, formatDatum, formatCas, okamzikVPraze, smiNaTlacitko,
} from '../logika.js';
import { kc, cislo, rokZAdresy, navigaceTrzeb, nazevMesice } from './trzby_spolecne.js';

const kdy = (ts) => `${formatDatum(dnesISO(new Date(ts)))} ${formatCas(ts)}`;
const casVPraze = (ts) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ts));

/** Zadání pro Groka: přepis fotek panelu v tvaru, který appka umí přečíst. */
export const ZADANI_PRO_GROKA = [
  'Z fotek panelu myčky Ehrle (Ekonomika → TOTAL, záložky CASH CZK a CREDIT CARD) přepiš čísla ze sloupce ACTUAL.',
  'Napiš jen tyto řádky, čísla bez mezer a bez Kč.',
  '',
  'DATUM: <den>.<měsíc>.<rok> <hodina>:<minuta>',
  'CASH CZK: 24H <číslo>; WEEK <číslo>; MONTH <číslo>; YEAR <číslo>; TOTAL <číslo>',
  'CREDIT CARD: 24H <číslo>; WEEK <číslo>; MONTH <číslo>; YEAR <číslo>; TOTAL <číslo>',
  'RESET: <DATE OF RESET z panelu>',
].join('\n');

export async function obrazovkaPocitadel(ctx) {
  const rok = rokZAdresy(ctx);
  const [odecty, odBota] = await Promise.all([
    ctx.data.panelOdecty(),                                // nejnovější první
    ctx.data.panelOdBota ? ctx.data.panelOdBota().catch(() => []) : [],
  ]);
  const roku = odecty.filter((o) => dnesISO(new Date(o.cas)).startsWith(`${rok}-`));
  const obnov = () => ctx.obnov();
  const pridat = async () => { if (await formularPanelu(ctx, { odecty })) obnov(); };

  const letos = Number(ctx.dnes.slice(0, 4));
  const mesicTed = Number(ctx.dnes.slice(5, 7));
  const tedMesic = rok === letos ? panelZaMesic(odecty, rok, mesicTed) : null;

  const radek = (o) => {
    const i = odecty.indexOf(o);
    const predchozi = odecty[i + 1] || null;
    const r = rozdilPanelu(predchozi, o);
    const varovani = kontrolaPanelu(o, predchozi);
    const x = o.hodnoty || {};
    return h('li', null, h('button', {
      class: 'trzby-panel-zapis', type: 'button',
      onclick: async () => { if (await formularPanelu(ctx, { odecet: o, odecty })) obnov(); },
    },
    h('div', { class: 'trzby-panel-zapis-hlava' },
      h('b', null, kdy(o.cas)),
      [o.fotky?.length ? `📷 ${o.fotky.length}` : null, o.poznamka || null].filter(Boolean).length
        ? h('span', null, [o.fotky?.length ? `📷 ${o.fotky.length}` : null, o.poznamka || null].filter(Boolean).join(' · ')) : null),
    // Všech pět počítadel panelu (24 h, týden, měsíc, rok, celkem) – hotově a kartou vedle sebe jako na panelu.
    h('div', { class: 'trzby-panel-mini', role: 'table', 'aria-label': 'Počítadla panelu' },
      h('span', { role: 'columnheader' }), PANEL_PLATBY.map((p) => h('small', { role: 'columnheader' }, p.nazev)),
      PANEL_OBDOBI.map((ob) => [
        h('span', { role: 'rowheader' }, ob.nazev),
        PANEL_PLATBY.map((p) => h('span', { role: 'cell', class: 'cislo' }, x[p.klic]?.[ob.klic] != null ? cislo(x[p.klic][ob.klic]) : '–')),
      ])),
    r ? h('div', { class: 'trzby-panel-rozdil' },
      r.trzba != null
        ? [h('b', null, `+${kc(r.trzba)}`), ` od minulého zápisu (${r.dni < 1.5 ? `${Math.round(r.dni * 24)} h` : `${Math.round(r.dni)} dní`}): hotově ${kc(r.cash)}, kartou ${kc(r.karta)}`]
        : 'Rozdíl od minulého zápisu nejde spočítat (chybí rok nebo celkem).') : null,
    varovani.map((v) => h('div', { class: 'trzby-panel-varovani' }, `⚠️ ${v}`))));
  };

  return h('div', null,
    hlavicka(ctx, 'Tržby', { pod: 'Počítadla panelu – jen pro tebe' }),
    obrazovka(
      pruhUkazky(ctx),
      navigaceTrzeb('pocitadla', rok, roku.length ? `${roku.length} ${roku.length === 1 ? 'zápis' : roku.length < 5 ? 'zápisy' : 'zápisů'} panelu` : 'zatím bez zápisu'),
      h('section', { class: 'karta trzby-panel-uvod' },
        h('h2', null, '📟 Stav počítadel panelu'),
        h('p', { class: 'popis' }, 'Zapiš hotovost a kreditní karty z panelu myčky (Ekonomika → TOTAL), kdykoli – třeba když doplňuješ měničku. '
          + 'Appka z rozdílů spočítá tržbu mezi zápisy a poslední zápis v měsíci nabídne do výčetky. '
          + 'Stačí vyfotit záložky CASH CZK a CREDIT CARD – čísla appka z fotek přečte sama.'),
        h('button', { class: 'tl zelene velke plne', type: 'button', onclick: pridat }, '+ Zapsat stav panelu')),
      kartaRobota(ctx),
      kartaOdBota(ctx, odBota, odecty),
      tedMesic ? h('section', { class: 'karta trzby-panel-mesic' },
        h('h2', null, `${nazevMesice(rok, mesicTed)} podle panelu`),
        h('p', { class: 'popis' }, `Počítadlo Měsíc ke ${kdy(tedMesic.odecet.cas)}`),
        h('div', { class: 'trzby-radek-souhrn' }, h('span', null, 'Hotově'), h('b', null, tedMesic.cash != null ? kc(tedMesic.cash) : '–')),
        h('div', { class: 'trzby-radek-souhrn' }, h('span', null, 'Kartou'), h('b', null, tedMesic.karta != null ? kc(tedMesic.karta) : '–')),
        tedMesic.celkem != null ? h('div', { class: 'trzby-radek-souhrn celkem hlavni' }, h('span', null, 'Myčka celkem'), h('b', null, kc(tedMesic.celkem))) : null,
        h('a', { class: 'tl svetle plne', href: `#/trzby/${rok}-${mesicTed}` }, `Do výčetky – ${nazevMesice(rok, mesicTed).split(' ')[0].toLowerCase()} →`)) : null,
      h('section', { class: 'karta' },
        h('h2', null, `Zápisy ${rok}`),
        roku.length ? h('ul', { class: 'trzby-panel-zapisy' }, roku.map(radek))
          : h('p', { class: 'vedlejsi' }, 'V tomhle roce zatím žádný zápis panelu.'))));
}

// ---------- Robot (Michal 4. 12.): tlačítko „vyfotit a zapsat“, sám vždy poslední den v měsíci ve 23:30 ----------
// Robot běží na GitHubu (scripts/panel_robot.mjs): přihlásí se do M2Web a na obrazovku panelu, otevře Ekonomiku, vyfotí
// CASH CZK a CREDIT CARD a zapíše je sem i s fotkami. Spouští ho databáze; stav běhu se tu průběžně obnovuje.
const STAV_ROBOTA = {
  ceka: ['⏳', 'Čeká na spuštění na GitHubu…', 'info'],
  bezi: ['🤖', 'Běží…', 'info'],
  hotovo: ['✅', 'Hotovo.', 'ok'],
  chyba: ['❌', 'Nepovedlo se.', 'chyba'],
};
function kartaRobota(ctx) {
  const stav = h('div', { class: 'web-stav pruh info', 'aria-live': 'polite' }, '⏳ Zjišťuji stav robota…');
  const tlacitko = h('button', { class: 'tl zelene plne', type: 'button', disabled: true }, '🤖 Vyfotit panel a zapsat');
  const karta = h('section', { class: 'karta trzby-robot' },
    h('h2', null, '🤖 Robot'),
    h('p', { class: 'popis' }, 'Přihlásí se k panelu, vyfotí CASH CZK a CREDIT CARD a zapíše je sem i s fotkami – trvá to asi 3 minuty. '
      + 'Sám to udělá vždy poslední den v měsíci ve 23:30.'),
    ctx.spravce ? h('div', { class: 'tlacitka', style: { marginBottom: '10px' } }, tlacitko) : null,
    stav);
  let sledovany = null;   // běh, na který se čeká – až doběhne, obrazovka se obnoví i s novým zápisem
  let casovac = null;
  // jen tržby z Ekonomiky; motohodiny a snímek panelu jsou v Servisu → Panel (db/029)
  const ekonomika = (s) => (s?.behy || []).filter((x) => (x.prikaz || 'ekonomika') === 'ekonomika');
  const vykresli = (s) => {
    const b = ekonomika(s)[0];
    const casti = [];
    let tonina = 'info';
    if (s?.ukazka) casti.push('V ukázce robot k panelu nejde.');
    else if (!s?.token) {
      casti.push(h('span', null, '⚠️ Robot ještě nemá GitHub token – vlož ho ve ', h('a', { href: '#/sprava/nastaveni' }, 'Správě → Nastavení → 🤖 Bot tržeb'), '.'));
      tonina = 'varovani';
    }
    if (b) {
      const [ikona, vychozi, t] = STAV_ROBOTA[b.stav] || STAV_ROBOTA.chyba;
      if (s?.token || b.stav !== 'chyba') tonina = t;
      casti.push(h('div', null,
        `${ikona} ${b.duvod === 'konec_mesice' ? 'Konec měsíce' : 'Ručně'} ${kdy(b.spusteno)}: ${b.zprava || vychozi}`,
        b.odkaz && b.stav === 'chyba' ? [' ', h('a', { href: b.odkaz, target: '_blank', rel: 'noopener' }, 'Podrobnosti ↗')] : null));
    } else if (s?.token) casti.push('Robot zatím neběžel.');
    stav.className = `web-stav pruh ${tonina}`;
    stav.replaceChildren(...casti);
  };
  const nacti = async () => {
    casovac = null;
    if (!karta.isConnected && sledovany !== 'start') return;   // obrazovka je pryč – přestat
    try {
      const s = await ctx.data.stavRobota();
      vykresli(s);
      const b = ekonomika(s)[0];
      const aktivni = (s?.behy || []).find((x) => ['ceka', 'bezi'].includes(x.stav));
      const bezi = Boolean(aktivni) && (aktivni.prikaz || 'ekonomika') === 'ekonomika';
      const vypnuto = !smiNaTlacitko(ctx.zaklad.nastaveni);   // Servis → Panel → 🔌 Připojování k panelu
      tlacitko.disabled = Boolean(aktivni) || !s?.token || Boolean(s?.ukazka) || vypnuto;
      tlacitko.textContent = bezi ? '🤖 Robot pracuje…' : aktivni ? '🤖 Robot dělá jiný příkaz…' : vypnuto ? '📴 Připojování na tlačítko je vypnuté (Servis → Panel)' : '🤖 Vyfotit panel a zapsat';
      if (aktivni) {
        if (bezi) sledovany = aktivni.id;
        casovac = setTimeout(nacti, 8000);
      } else if (sledovany && b?.id === sledovany) {
        sledovany = null;
        if (b.stav === 'hotovo') ctx.obnov();   // nový zápis s fotkami se ukáže v seznamu
      }
    } catch {
      stav.className = 'web-stav pruh varovani';
      stav.textContent = 'Stav robota teď nejde zjistit (možná chybí signál).';
      tlacitko.disabled = false;
    }
  };
  tlacitko.onclick = async () => {
    tlacitko.disabled = true;
    try {
      await ctx.data.spustitRobota('ekonomika');
      toast('Robot startuje – výsledek tu bude asi za 3 minuty.');
    } catch (e) {
      ctx.chyba(e);
    }
    if (casovac) clearTimeout(casovac);
    nacti();
  };
  sledovany = 'start';
  nacti().finally(() => { if (sledovany === 'start') sledovany = null; });
  return karta;
}

// ---------- Od bota (Michal 30. 11.): screenshoty obrazovky panelu, které přečetl skript na GitHubu ----------
const STAV_BOTA = {
  ceka: ['⏳', 'Čeká na přečtení – skript ho přečte sám (hned po robotovi, jinak denně po 18. hodině). Hned jde přečíst v telefonu.'],
  zkontrolovat: ['⚠️', 'Skript přečetl, ale něco je potřeba zkontrolovat.'],
  chyba: ['❌', 'Skript čísla nepřečetl.'],
  precteno: ['✅', 'Přečteno a zapsáno samo.'],
  zapsano: ['✅', 'Zkontrolováno a zapsáno.'],
};

/** Obrázky od bota jako soubory (pro čtení v telefonu, když je skript nepřečetl). */
async function obrazkyJakoSoubory(ctx, cesty) {
  return Promise.all(cesty.map(async (c, i) => {
    const r = await fetch(await ctx.data.urlFotky(c));
    if (!r.ok) throw new Error('Obrázek od bota se nepodařilo stáhnout.');
    const b = await r.blob();
    return new File([b], c.split('/').pop() || `panel-${i + 1}.png`, { type: b.type || 'image/png' });
  }));
}

/** Otevře formulář předvyplněný tím, co přečetl skript (nebo prázdný s obrázky ke čtení v telefonu). */
async function zkontrolovatOdBota(ctx, polozka, odecty, { cistVTelefonu = false } = {}) {
  const v = polozka.vysledek || {};
  const predloha = {
    id: crypto.randomUUID(), cas: polozka.cas, reset: v.reset || null, hodnoty: cistVTelefonu ? {} : (v.hodnoty || {}),
    fotky: polozka.obrazky, poznamka: '🤖 Obrazovka panelu od bota', nejiste: cistVTelefonu ? [] : (v.nejiste || []),
  };
  let precist = null;
  if (cistVTelefonu) {
    try { precist = await obrazkyJakoSoubory(ctx, polozka.obrazky); } catch (e) { ctx.chyba(e); return false; }
  }
  const ulozeno = await formularPanelu(ctx, { predloha, odecty, precist });
  if (!ulozeno) return false;
  try { await ctx.data.vyridBota(polozka.id, { stav: 'zapsano', odecet_id: predloha.id, vyrizeno: new Date().toISOString() }); } catch { /* zápis je uložený, schránka se srovná příště */ }
  return true;
}

function kartaOdBota(ctx, polozky, odecty) {
  const otevrene = polozky.filter((p) => ['ceka', 'zkontrolovat', 'chyba'].includes(p.stav));
  const hotove = polozky.filter((p) => !otevrene.includes(p)).slice(0, 3);
  if (!otevrene.length && !hotove.length) return null;
  const radek = (p) => {
    const [ikona, popis] = STAV_BOTA[p.stav] || ['•', p.stav];
    const akce = [];
    if (p.stav === 'zkontrolovat') {
      akce.push(h('button', { class: 'tl zelene', type: 'button', onclick: async () => { if (await zkontrolovatOdBota(ctx, p, odecty)) ctx.obnov(); } }, 'Zkontrolovat a uložit'));
    }
    if (p.stav === 'ceka' || p.stav === 'chyba') {
      akce.push(h('button', { class: `tl ${p.stav === 'chyba' ? 'zelene' : 'svetle'}`, type: 'button', onclick: async () => { if (await zkontrolovatOdBota(ctx, p, odecty, { cistVTelefonu: true })) ctx.obnov(); } }, '📷 Přečíst v telefonu'));
    }
    if (p.stav !== 'precteno' && p.stav !== 'zapsano') {
      akce.push(h('button', {
        class: 'tl text', type: 'button',
        onclick: async () => {
          if (!await potvrd('Zahodit obrázek od bota?', 'Zmizí ze schránky, do Počítadel se nic nezapíše.', { ano: 'Zahodit', nebezpecne: true })) return;
          try { await ctx.data.smazBota(p.id); toast('Zahozeno'); ctx.obnov(); } catch (e) { ctx.chyba(e); }
        },
      }, 'Zahodit'));
    }
    return h('li', { class: `bot-polozka ${p.stav}` },
      h('div', { class: 'bot-polozka-hlava' }, h('b', null, `${ikona} ${kdy(p.cas)}`), h('span', null, popis)),
      p.zprava && p.stav !== 'precteno' ? h('div', { class: 'vedlejsi' }, p.zprava) : null,
      nahledFotek(ctx, p.obrazky, 'Obrazovka panelu od bota'),
      akce.length ? h('div', { class: 'tlacitka' }, akce) : null);
  };
  return h('section', { class: `karta trzby-bot${otevrene.some((p) => p.stav !== 'ceka') ? ' pozor' : ''}` },
    h('h2', null, '🤖 Od bota', otevrene.length ? h('span', { class: 'stitek cerveny', style: { marginLeft: '8px' } }, String(otevrene.length)) : null),
    h('p', { class: 'popis' }, 'Screenshoty obrazovky panelu, které poslal bot. Skript čísla přečte a zapíše sám; obrázek zůstane u zápisu.'),
    h('ul', { class: 'trzby-bot-seznam' }, [...otevrene, ...hotove].map(radek)));
}

/** Formulář jednoho zápisu panelu (nový i oprava). Vrací true, když se něco uložilo nebo smazalo.
 *  predloha = nový zápis předvyplněný (od bota: čísla, obrázky, nejistá pole); precist = soubory, které hned přečte. */
export async function formularPanelu(ctx, { odecet = null, odecty = [], predloha = null, precist = null } = {}) {
  const nove = !odecet;
  const zaklad = odecet || predloha || {};
  const ted = new Date();
  const predchozi = (odecty || []).filter((o) => o.id !== zaklad.id && (nove || new Date(o.cas) < new Date(zaklad.cas)))
    .sort((a, b) => new Date(b.cas) - new Date(a.cas))[0] || null;
  const datum = h('input', { class: 'vstup', type: 'date', value: dnesISO(zaklad.cas ? new Date(zaklad.cas) : ted), 'aria-label': 'Datum odečtu' });
  const cas = h('input', { class: 'vstup', type: 'time', value: casVPraze(zaklad.cas || ted), 'aria-label': 'Čas odečtu' });
  const resetZdroj = zaklad.reset || predchozi?.reset || null;
  const resetDatum = h('input', { class: 'vstup', type: 'date', value: resetZdroj ? dnesISO(new Date(resetZdroj)) : '', 'aria-label': 'Datum resetu panelu' });
  const resetCas = h('input', { class: 'vstup', type: 'time', value: resetZdroj ? casVPraze(resetZdroj) : '', 'aria-label': 'Čas resetu panelu' });
  const poznamka = h('input', { class: 'vstup', value: zaklad.poznamka ?? (nove ? 'Doplněna měnička' : ''), placeholder: 'např. doplněná měnička', 'aria-label': 'Poznámka k odečtu' });
  const varovaniUzel = h('div', { 'aria-live': 'polite' });
  const zprava = h('div');
  const vstupy = {};
  const ulozeneFotky = Array.isArray(zaklad.fotky) ? zaklad.fotky : [];
  const cteniStav = h('div', { class: 'cteni-fotek', 'aria-live': 'polite' });
  let cteniBezi = Promise.resolve();
  const foto = fotkySNavodem('panel', {
    popis: ulozeneFotky.length ? 'Přidat fotku panelu' : 'Vyfotit panel',
    galerie: true,
    pod: cteniStav,
    poPridani: (nove) => { cteniBezi = cteniBezi.then(() => prectiZFotek(nove)); },
  });

  const hodnoty = () => {
    const out = {};
    for (const p of PANEL_PLATBY) {
      const x = {};
      for (const o of PANEL_OBDOBI) {
        const t = String(vstupy[p.klic]?.[o.klic]?.value ?? '').replace(/[\s .]/g, '');
        if (t !== '') x[o.klic] = /^\d{1,10}$/.test(t) ? Number(t) : NaN;
      }
      if (Object.keys(x).length) out[p.klic] = x;
    }
    return out;
  };
  const okamzik = () => (datum.value && cas.value ? okamzikVPraze(datum.value, cas.value) : null);
  const kontroluj = () => {
    const x = hodnoty();
    const spatne = PANEL_PLATBY.filter((p) => x[p.klic] && Object.values(x[p.klic]).some((n) => Number.isNaN(n)));
    const varovani = [
      ...spatne.map((p) => `${p.nazev}: piš jen celé koruny bez písmen.`),
      ...(okamzik() ? kontrolaPanelu({ cas: okamzik(), hodnoty: x }, predchozi) : []),
    ];
    nahrad(varovaniUzel, varovani.map((v) => h('div', { class: 'trzby-panel-varovani' }, `⚠️ ${v}`)));
    return spatne.length === 0;
  };
  const tabulka = (platby) => h('div', { class: 'trzby-panel-tabulka', style: { gridTemplateColumns: `auto repeat(${platby.length}, 1fr)` } },
    h('span'), platby.map((p) => h('b', { class: 'trzby-panel-sloupec' }, p.nazev, h('small', null, p.panel))),
    PANEL_OBDOBI.map((o) => [
      h('span', { class: 'trzby-panel-obdobi' }, o.nazev, h('small', null, o.panel)),
      platby.map((p) => {
        const hodnota = zaklad.hodnoty?.[p.klic]?.[o.klic];
        const vstup = h('input', {
          class: 'vstup trzby-vstup', type: 'text', inputmode: 'numeric', autocomplete: 'off', value: hodnota != null ? String(hodnota) : '',
          'aria-label': `${p.nazev} – ${o.nazev} (${p.panel} ${o.panel})`, 'data-pole': `panel.${p.klic}.${o.klic}`,
        });
        vstup.addEventListener('input', () => { odznac(vstup); kontroluj(); });
        (vstupy[p.klic] ??= {})[o.klic] = vstup;
        return vstup;
      }),
    ]));

  // ---------- Čtení čísel z fotek (Tesseract.js v telefonu) ----------
  function odznac(vstup) {
    vstup.classList.remove('z-fotky', 'z-fotky-pozor');
    vstup.removeAttribute('title');
  }
  function oznac(vstup, pozor, titulek) {
    odznac(vstup);
    vstup.classList.add(pozor ? 'z-fotky-pozor' : 'z-fotky');
    vstup.title = titulek;
  }
  const naCislo = (t) => String(t ?? '').replace(/[\s .]/g, '');
  const datumACas = (iso) => `${formatDatum(iso.slice(0, 10))} ${iso.slice(11, 16)}`;

  async function prectiZFotek(soubory) {
    const vysledky = [];
    for (let i = 0; i < soubory.length; i += 1) {
      const kde = soubory.length > 1 ? `Fotka ${i + 1} z ${soubory.length}: ` : '';
      try {
        vysledky.push(await prectiPanelZFotky(soubory[i], {
          dnes: ctx.dnes,
          priPrubehu: (t) => nahrad(cteniStav, h('p', { class: 'cteni-prubeh' }, `⏳ ${kde}${t}`)),
        }));
      } catch (e) {
        vysledky.push({ chyba: e?.message || String(e) });
      }
    }
    vyplnZFotek(vysledky);
  }

  function vyplnZFotek(vysledky) {
    const zpravy = [];
    const rozdily = [];
    const pouzite = new Set();
    let casFotky = null;
    vysledky.forEach((r, i) => {
      const fotka = vysledky.length > 1 ? `Fotka ${i + 1}` : 'Fotka';
      if (r.chyba) { zpravy.push(['chyba', `${fotka}: ${r.chyba}`]); return; }
      if (!r.nalezeno) {
        zpravy.push(['chyba', `${fotka}: tabulku panelu jsem na ní nenašla. Vyfoť celou tabulku Ekonomika → TOTAL rovně a bez odlesků.`]);
        return;
      }
      if (r.platba === 'jine') { zpravy.push(['info', `${fotka} je záložka JETONS nebo CARWASH KEY – ty appka nezapisuje.`]); return; }
      let klic = r.platba === 'cash' || r.platba === 'karta' ? r.platba : null;
      if (!klic) {
        klic = PANEL_PLATBY.map((p) => p.klic).find((k) => !pouzite.has(k)) || 'cash';
        zpravy.push(['pozor', `${fotka}: nepoznala jsem, jestli je to CASH CZK, nebo CREDIT CARD. Dala jsem ji do sloupce ${PANEL_PLATBY.find((p) => p.klic === klic).nazev} – zkontroluj.`]);
      }
      pouzite.add(klic);
      const platba = PANEL_PLATBY.find((p) => p.klic === klic);
      let precteno = 0;
      let kOvereni = 0;
      for (const o of PANEL_OBDOBI) {
        const n = r.hodnoty[o.klic];
        const vstup = vstupy[klic]?.[o.klic];
        if (n == null || !vstup) continue;
        precteno += 1;
        const nesedi = r.kontrola[o.klic] === 'nesedi';
        const nejiste = r.nejiste.includes(o.klic);
        const stavajici = naCislo(vstup.value);
        if (stavajici && stavajici !== String(n)) {
          rozdily.push({ vstup, n });
          oznac(vstup, true, `Na fotce je ${n}.`);
          kOvereni += 1;
          continue;
        }
        vstup.value = String(n);
        if (nesedi || nejiste) {
          oznac(vstup, true, nesedi ? 'Nesedí s průměrem za den na panelu – porovnej s fotkou.' : 'Tohle číslo jsem nepřečetla jistě – porovnej s fotkou.');
          kOvereni += 1;
        } else oznac(vstup, false, 'Přečteno z fotky');
      }
      const overeno = Object.values(r.kontrola).filter((x) => x === 'ok').length;
      zpravy.push([kOvereni ? 'pozor' : 'ok', `${platba.panel}: přečteno ${precteno} z 5`
        + (kOvereni ? `, ${kOvereni} zkontroluj (oranžově).` : overeno ? ', sedí s průměry na panelu ✓' : '.')]);
      if (r.reset && r.resetSedi !== false) {
        const resetTed = resetDatum.value ? `${resetDatum.value}T${resetCas.value || '00:00'}` : null;
        if (resetTed !== r.reset) {
          if (resetTed) zpravy.push(['pozor', `Datum resetu na fotce (${datumACas(r.reset)}) je jiné než minule – panel byl vynulovaný?`]);
          resetDatum.value = r.reset.slice(0, 10);
          resetCas.value = r.reset.slice(11, 16);
        }
      }
      if (r.cas && (!casFotky || r.cas < casFotky)) casFotky = r.cas;
    });
    if (casFotky && nove) {
      datum.value = casFotky.slice(0, 10);
      cas.value = casFotky.slice(11, 16);
      zpravy.push(['info', `Čas odečtu podle fotky: ${datumACas(casFotky)}.`]);
    }
    const ok = zpravy.some(([druh]) => druh === 'ok' || druh === 'pozor');
    if (ok) foto.zabalitNavod();   // ať je výsledek hned nad tabulkou čísel
    nahrad(cteniStav,
      zpravy.map(([druh, text]) => h('p', { class: `cteni-zprava ${druh}` }, text)),
      rozdily.length ? h('button', {
        class: 'tl svetle', type: 'button',
        onclick: (e) => {
          for (const { vstup, n } of rozdily) { vstup.value = String(n); oznac(vstup, false, 'Přečteno z fotky'); }
          e.currentTarget.remove();
          kontroluj();
        },
      }, `Přepsat ${rozdily.length === 1 ? 'číslo' : 'čísla'} z fotky (${rozdily.length})`) : null,
      ok ? h('p', { class: 'cteni-zprava info' }, 'Čísla porovnej s fotkou a ulož.') : null);
    kontroluj();
  }

  // Text od Groka: rozebrat a vyplnit
  const text = h('textarea', { class: 'vstup', rows: 4, placeholder: 'CASH CZK: 24H …; WEEK …; MONTH …; YEAR …; TOTAL …', 'aria-label': 'Text od Groka' });
  const textZprava = h('p', { class: 'vedlejsi', 'aria-live': 'polite' });
  const nacist = () => {
    const r = cteniPaneluZTextu(text.value);
    if (!r.nalezeno) { textZprava.textContent = 'V textu jsem nenašla řádky CASH CZK / CREDIT CARD s čísly.'; return; }
    for (const p of PANEL_PLATBY) {
      for (const o of PANEL_OBDOBI) {
        const n = r.hodnoty[p.klic]?.[o.klic];
        if (n != null && vstupy[p.klic]?.[o.klic]) { vstupy[p.klic][o.klic].value = String(n); odznac(vstupy[p.klic][o.klic]); }
      }
    }
    if (r.cas) { datum.value = r.cas.slice(0, 10); if (r.cas.length > 10) cas.value = r.cas.slice(11, 16); }
    if (r.reset) { resetDatum.value = r.reset.slice(0, 10); if (r.reset.length > 10) resetCas.value = r.reset.slice(11, 16); }
    textZprava.textContent = `Načteno: ${PANEL_PLATBY.filter((p) => r.hodnoty[p.klic]).map((p) => p.nazev.toLowerCase()).join(', ')}`
      + `${r.cas ? `, čas ${formatDatum(r.cas.slice(0, 10))} ${r.cas.slice(11, 16)}` : ''}. Zkontroluj a ulož.`;
    kontroluj();
  };
  const hlavniTabulka = tabulka(PANEL_PLATBY);
  // Čísla, která přečetl skript od bota: zelené = jisté, oranžové = porovnat s obrázkem.
  if (predloha) {
    foto.zabalitNavod();   // obrázek od bota je hotový, návod na focení teď nepotřebuje
    for (const p of PANEL_PLATBY) {
      for (const o of PANEL_OBDOBI) {
        const vstup = vstupy[p.klic]?.[o.klic];
        if (!vstup || !vstup.value) continue;
        if ((predloha.nejiste || []).includes(`${p.klic}.${o.klic}`)) oznac(vstup, true, 'Skript to nepřečetl jistě – porovnej s obrázkem.');
        else oznac(vstup, false, 'Přečteno skriptem z obrázku');
      }
    }
    if ((predloha.nejiste || []).length) nahrad(cteniStav, h('p', { class: 'cteni-zprava pozor' }, `Oranžová čísla (${predloha.nejiste.length}) porovnej s obrázkem nahoře a ulož.`));
  }
  if (precist?.length) cteniBezi = cteniBezi.then(() => prectiZFotek(precist));
  kontroluj();
  const vysledek = await panel({
    titulek: nove ? '📟 Stav panelu myčky' : `📟 Zápis ${kdy(zaklad.cas)}`,
    podtitulek: 'Vyfoť panel Ekonomika → TOTAL (záložky CASH CZK a CREDIT CARD) a čísla se vyplní sama. Nebo je opiš ze sloupce ACTUAL.',
    obsah: (zavrit) => h('div', null,
      h('div', { class: 'trzby-panel-fotky' },
        h('h3', null, '📷 Fotky panelu'),
        nahledFotek(ctx, ulozeneFotky, 'Fotka panelu'),
        foto.uzel,
        ctx.data.rezim === 'ukazka' ? h('button', {
          class: 'tl text', type: 'button',
          onclick: async (e) => {
            // jen v soukromém náhledu: fotky panelu z 28. 11. (app/ukazka/ do repozitáře nejde)
            e.currentTarget.disabled = true;
            try {
              const soubory = await Promise.all(['panel-cash.jpg', 'panel-karta.jpg'].map(async (n) => {
                const r = await fetch(`ukazka/${n}`);
                if (!r.ok) throw new Error('Ukázkové fotky panelu tu nejsou.');
                return new File([await r.blob()], n, { type: 'image/jpeg' });
              }));
              cteniBezi = cteniBezi.then(() => prectiZFotek(soubory));
            } catch (chyba) { nahrad(cteniStav, h('p', { class: 'cteni-zprava chyba' }, chyba.message)); }
          },
        }, '🔬 Vyzkoušet čtení na fotkách panelu z 28. 11.') : null),
      h('details', { class: 'trzby-panel-grok' },
        h('summary', null, '🤖 Vložit text od Groka'),
        text,
        h('div', { class: 'tlacitka' },
          h('button', { class: 'tl svetle', type: 'button', onclick: nacist }, 'Načíst čísla'),
          h('button', {
            class: 'tl text', type: 'button',
            onclick: async () => {
              try { await navigator.clipboard.writeText(ZADANI_PRO_GROKA); toast('Zadání pro Groka je ve schránce ✓'); } catch { toast('Schránka nejde – zadání je v Notionu.', 'chyba'); }
            },
          }, '📋 Zadání pro Groka')),
        textZprava),
      h('div', { class: 'trzby-dve-pole' },
        h('label', { class: 'pole' }, h('span', { class: 'label' }, 'Datum'), datum),
        h('label', { class: 'pole' }, h('span', { class: 'label' }, 'Čas'), cas)),
      hlavniTabulka,
      varovaniUzel,
      h('div', { class: 'trzby-dve-pole' },
        h('label', { class: 'pole' }, h('span', { class: 'label' }, 'Reset panelu (DATE OF RESET)'), resetDatum),
        h('label', { class: 'pole' }, h('span', { class: 'label' }, 'Čas resetu'), resetCas)),
      h('label', { class: 'pole' }, h('span', { class: 'label' }, 'Poznámka'), poznamka),
      zprava,
      h('button', {
        class: 'tl zelene velke plne', type: 'button',
        onclick: async () => {
          const kdyOdecet = okamzik();
          const x = hodnoty();
          if (!kdyOdecet) { nahrad(zprava, h('p', { class: 'chyba-text' }, 'Vyplň datum a čas odečtu.')); return; }
          if (!kontroluj()) { nahrad(zprava, h('p', { class: 'chyba-text' }, 'Některé číslo nejde přečíst.')); return; }
          if (!Object.keys(x).length) { nahrad(zprava, h('p', { class: 'chyba-text' }, 'Zapiš aspoň čísla hotově nebo kartou.')); return; }
          try {
            const noveFotky = await nahrajFotkyBezpecne(ctx, foto.soubory(), 'spravce/panel');
            await ctx.data.ulozPanelOdecet({
              id: zaklad.id, cas: kdyOdecet, hodnoty: x, poznamka: poznamka.value.trim(), fotky: [...ulozeneFotky, ...noveFotky],
              reset: resetDatum.value ? okamzikVPraze(resetDatum.value, resetCas.value || '00:00') : null,
            });
            toast('Stav panelu uložen ✓');
            zavrit(true);
          } catch (e) { nahrad(zprava, h('p', { class: 'chyba-text' }, e.message)); }
        },
      }, 'Uložit stav panelu'),
      !nove ? h('button', {
        class: 'tl text plne', type: 'button',
        onclick: async () => {
          if (!await potvrd('Smazat zápis panelu?', `Zápis ${kdy(zaklad.cas)} zmizí i z rozdílů mezi zápisy.`, { ano: 'Smazat', nebezpecne: true })) return;
          try { await ctx.data.smazPanelOdecet(zaklad.id); toast('Smazáno'); zavrit(true); } catch (e) { nahrad(zprava, h('p', { class: 'chyba-text' }, e.message)); }
        },
      }, 'Smazat zápis') : null),
  });
  ukonciCtecku();   // Tesseract zabírá paměť – po zavření formuláře ho appka vypne
  return Boolean(vysledek);
}
