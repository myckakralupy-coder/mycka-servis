// Panel myčky (Servis → Panel, jen správce) – velín pro robota panelu (db/029, Michal 5. 12.): „dodělej možnost
// na tlačítko zobrazit hlavní panel, abych viděl, že je vše OK. Časem budou přibývat přednastavené příkazy, aby skript
// provedl na panelu nějakou akci. Teď je to třeba čtení motohodin. Vyčtení ekonomiky ale patří do tržeb.“
// Robot běží na GitHubu (scripts/panel_robot.mjs): přihlásí se přes M2Web na obrazovku panelu a udělá jeden příkaz.
//   📺 snímek     – jen vyfotí, co panel ukazuje (nic nezmáčkne),
//   ⏱️ motohodiny – SERVICE → OPH, zapíše motohodiny boxů i s fotkou obrazovky; sám každý večer ve 21:00,
//   💰 ekonomika  – tržby z Ekonomiky, to je v Tržbách → Počítadla.
// Najednou běží jen jeden příkaz; stav se tu obnovuje, dokud robot pracuje.
import { h, toast, nahrad } from '../ui.js';
import { formatDatum, formatCas, dnesISO, pridejDny } from '../logika.js';
import { nahledFotek } from './spolecne.js';

export const PRIKAZY_ROBOTA = {
  snimek: { ikona: '📺', nazev: 'Snímek panelu', trva: 'asi 2 minuty' },
  motohodiny: { ikona: '⏱️', nazev: 'Motohodiny', trva: 'asi 3 minuty' },
  ekonomika: { ikona: '💰', nazev: 'Tržby z Ekonomiky', trva: 'asi 3 minuty' },
};
const STAV = {
  ceka: ['⏳', 'Čeká na spuštění na GitHubu…', 'info'],
  bezi: ['🤖', 'Pracuje…', 'info'],
  hotovo: ['✅', 'Hotovo.', 'ok'],
  chyba: ['❌', 'Nepovedlo se.', 'chyba'],
};
const prikazBehu = (b) => b?.prikaz || 'ekonomika';
const bezi = (b) => ['ceka', 'bezi'].includes(b?.stav);

/** „dnes 21:02“, „včera 21:01“, „3. 12. 21:00“ */
export function kdyBeh(ts) {
  const den = dnesISO(new Date(ts));
  const dnes = dnesISO();
  return `${den === dnes ? 'dnes' : den === pridejDny(dnes, -1) ? 'včera' : formatDatum(den)} ${formatCas(ts)}`;
}

/** Obsah záložky Servis → Panel. */
export function obrazovkaPanelu(ctx) {
  const misto = h('div', { class: 'panel-velin', 'aria-live': 'polite' }, h('section', { class: 'karta' }, h('p', { class: 'tlumene' }, '⏳ Zjišťuji stav robota…')));
  let casovac = null;
  let sledovany = null;   // běh, na který se čeká: po doběhnutí se ukáže výsledek (snímek, motohodiny)
  let prace = false;

  const spustit = async (prikaz) => {
    if (prace) return;
    prace = true;
    try {
      sledovany = await ctx.data.spustitRobota(prikaz);
      toast(`Robot startuje – ${PRIKAZY_ROBOTA[prikaz].nazev.toLowerCase()} tu bude za ${PRIKAZY_ROBOTA[prikaz].trva}.`);
    } catch (e) {
      ctx.chyba(e);
    } finally {
      prace = false;
    }
    nacti();
  };
  const prepnoutVecer = async (zapnuto, prepinac) => {
    prepinac.disabled = true;
    try {
      await ctx.data.motohodinyVecer(zapnuto);
      toast(zapnuto ? 'Robot bude motohodiny číst každý večer ve 21:00.' : 'Večerní čtení motohodin je vypnuté.');
    } catch (e) {
      prepinac.checked = !zapnuto;
      ctx.chyba(e);
    } finally {
      prepinac.disabled = false;
    }
  };

  const vykresli = (s) => {
    const behy = s?.behy || [];
    const aktivni = behy.find(bezi) || null;
    const tlacitko = (prikaz, text) => h('button', {
      class: 'tl zelene plne', type: 'button', disabled: Boolean(aktivni) || !s?.token || Boolean(s?.ukazka),
      onclick: () => spustit(prikaz),
    }, aktivni && prikazBehu(aktivni) === prikaz ? `${PRIKAZY_ROBOTA[prikaz].ikona} Robot pracuje…` : text);
    const varovani = s?.ukazka ? h('div', { class: 'pruh info' }, 'ℹ️', h('div', null, 'V ukázce robot k panelu nejde.'))
      : !s?.token ? h('div', { class: 'pruh varovani' }, '⚠️', h('div', null, 'Robot ještě nemá GitHub token – vlož ho ve ',
        h('a', { href: '#/sprava/nastaveni' }, 'Správě → Nastavení → 🤖 Bot tržeb'), '.')) : null;
    const stavBehu = (b) => {
      if (!b) return null;
      const [ikona, vychozi, tonina] = STAV[b.stav] || STAV.chyba;
      return h('div', { class: `web-stav pruh ${tonina}` }, h('div', null,
        `${ikona} ${b.duvod === 'denne' ? 'Večer' : b.duvod === 'konec_mesice' ? 'Konec měsíce' : 'Ručně'} ${kdyBeh(b.spusteno)}: ${b.zprava || vychozi}`,
        b.odkaz && b.stav === 'chyba' ? [' ', h('a', { href: b.odkaz, target: '_blank', rel: 'noopener' }, 'Podrobnosti ↗')] : null));
    };

    // 📺 Snímek panelu
    const snimek = s?.snimek || null;
    const posledniSnimek = behy.find((b) => prikazBehu(b) === 'snimek');
    const kartaSnimku = h('section', { class: 'karta panel-snimek' },
      h('h2', null, '📺 Hlavní panel myčky'),
      snimek?.obrazky?.length ? [
        nahledFotek(ctx, snimek.obrazky, 'Obrazovka panelu myčky'),
        h('p', { class: 'tlumene' }, `Snímek ${kdyBeh(snimek.spusteno)}${snimek.zprava ? ` · ${snimek.zprava.replace(/^Snímek panelu je v appce /, '')}` : ''}`),
      ] : h('p', { class: 'popis' }, 'Zatím žádný snímek. Ťukni na tlačítko – robot se přihlásí k panelu a vyfotí, co ukazuje.'),
      h('div', { class: 'tlacitka' }, tlacitko('snimek', '📺 Zobrazit panel teď')),
      posledniSnimek && (bezi(posledniSnimek) || posledniSnimek.stav === 'chyba') ? stavBehu(posledniSnimek) : null,
      h('p', { class: 'tlumene' }, 'Robot se přihlásí přes M2Web a jen vyfotí obrazovku – na panelu nic nezmáčkne. Trvá to asi 2 minuty.'));

    // ⏱️ Motohodiny
    const posledniMth = behy.find((b) => prikazBehu(b) === 'motohodiny');
    const vecer = s?.motohodiny_vecer !== false;
    const prepinac = h('input', { type: 'checkbox', checked: vecer, disabled: Boolean(s?.ukazka), 'aria-label': 'Číst motohodiny každý večer ve 21:00' });
    prepinac.addEventListener('change', () => prepnoutVecer(prepinac.checked, prepinac));
    const hodnoty = posledniMth?.vysledek?.hodnoty || null;
    const kartaMth = h('section', { class: 'karta panel-motohodiny' },
      h('h2', null, '⏱️ Motohodiny z panelu'),
      h('p', { class: 'popis' }, 'Robot otevře na panelu SERVICE → OPH, přečte motohodiny všech 5 boxů a zapíše je do Motohodin i s fotkou obrazovky. '
        + 'Když večer přečte, nikdo je v den odečtu ráno opisovat nemusí.'),
      h('label', { class: 'prepinac' }, h('span', null, h('b', null, 'Každý večer ve 21:00'), h('br'),
        h('span', { class: 'tlumene' }, vecer ? 'Zapnuto – když to nevyjde, zkusí to ve 21:15 ještě jednou.' : 'Vypnuto – motohodiny se opisují ručně.')), prepinac),
      h('div', { class: 'tlacitka' }, tlacitko('motohodiny', '⏱️ Přečíst motohodiny teď'), h('a', { class: 'tl svetle', href: '#/motohodiny' }, 'Motohodiny →')),
      stavBehu(posledniMth),
      hodnoty && posledniMth?.stav === 'hotovo' ? h('div', { class: 'stitky' }, Object.entries(hodnoty).sort().map(([b, v]) =>
        h('span', { class: `stitek${(posledniMth.vysledek.ulozeno || []).includes(b) ? '' : ' oranzovy'}` }, `${ctx.misto(b)}: ${v}`))) : null);

    // 💰 Ekonomika patří do Tržeb
    const kartaEko = ctx.smi('trzby') ? h('a', { class: 'karta karta-odkaz panel-ekonomika', href: '#/trzby/pocitadla' },
      h('div', { class: 'radek' }, h('div', { class: 'hlavni' }, h('h2', null, '💰 Tržby z Ekonomiky'),
        h('p', { class: 'popis' }, 'Hotovost a karty z panelu fotí robot v Tržbách → Počítadla (sám vždy poslední den v měsíci ve 23:30).')),
      h('span', { class: 'tl svetle' }, 'Počítadla →'))) : null;

    // 🤖 Poslední příkazy
    const kartaBehu = behy.length ? h('details', { class: 'karta trzby-oddil panel-behy', open: behy.some((b) => b.stav === 'chyba' && (b.obrazky || []).some((c) => c.startsWith('spravce/'))) || null },
      h('summary', null, h('span', { 'aria-hidden': 'true' }, '🤖'), h('span', { class: 'trzby-oddil-nazev' }, 'Poslední příkazy robota'), h('small', null, String(behy.length))),
      h('ul', { class: 'seznam panel-behy-seznam' }, behy.map((b) => {
        const p = PRIKAZY_ROBOTA[prikazBehu(b)] || PRIKAZY_ROBOTA.ekonomika;
        const [ikona, vychozi] = STAV[b.stav] || STAV.chyba;
        const diagnostika = b.stav === 'chyba' ? (b.obrazky || []).filter((c) => c.startsWith('spravce/')) : [];
        return h('li', null,
          h('div', { class: 'nazev' }, `${ikona} ${p.ikona} ${p.nazev}`, h('span', { class: 'vedlejsi' }, ` · ${kdyBeh(b.spusteno)}${b.duvod === 'denne' ? ' (večer)' : ''}`)),
          h('div', { class: 'vedlejsi' }, b.zprava || vychozi,
            b.odkaz && b.stav === 'chyba' ? [' ', h('a', { href: b.odkaz, target: '_blank', rel: 'noopener' }, 'Podrobnosti ↗')] : null),
          diagnostika.length ? [h('div', { class: 'vedlejsi' }, 'Co robot viděl:'), nahledFotek(ctx, diagnostika, 'Obrazovka panelu, když robot skončil')] : null);
      }))) : null;

    nahrad(misto, varovani, kartaSnimku, kartaMth, kartaEko, kartaBehu);
    return aktivni;
  };

  async function nacti() {
    casovac = null;
    if (!misto.isConnected && sledovany !== 'start') return;   // obrazovka je pryč – přestat
    try {
      const s = await ctx.data.stavRobota();
      const aktivni = vykresli(s);
      if (aktivni) {
        sledovany = sledovany && sledovany !== 'start' ? sledovany : aktivni.id;
        casovac = setTimeout(nacti, 6000);
      } else if (sledovany && sledovany !== 'start') {
        const b = (s?.behy || []).find((x) => x.id === sledovany);
        sledovany = null;
        if (b?.stav === 'hotovo') toast(`${PRIKAZY_ROBOTA[prikazBehu(b)]?.nazev || 'Robot'}: hotovo ✓`);
      }
    } catch {
      nahrad(misto, h('section', { class: 'karta' }, h('div', { class: 'web-stav pruh varovani' }, 'Stav robota teď nejde zjistit (možná chybí signál).')));
    }
  }
  sledovany = 'start';
  nacti().finally(() => { if (sledovany === 'start') sledovany = null; });
  return misto;
}
