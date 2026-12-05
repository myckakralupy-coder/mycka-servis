// Panel myčky (Servis → Panel, jen správce) – velín pro robota panelu (db/029, Michal 5. 12.): „dodělej možnost
// na tlačítko zobrazit hlavní panel, abych viděl, že je vše OK. Časem budou přibývat přednastavené příkazy, aby skript
// provedl na panelu nějakou akci. Teď je to třeba čtení motohodin. Vyčtení ekonomiky ale patří do tržeb.“
// Robot běží na GitHubu (scripts/panel_robot.mjs): přihlásí se přes M2Web na obrazovku panelu a udělá jeden příkaz.
//   📺 snímek     – přehled SYSTEMS – GEN, „kde je přehled funkčnosti“ (Michal 5. 12. večer): panel na něj dá a vyfotí,
//   🚨 kontrola   – na přehledu hledá červené hlášky; sám každou půlhodinu, když nikdo není v práci, novou chybu pošle
//                   všem do appky a na osobní e-maily (db/031). MOTOVLOD přeskakuje – kotel nemáme,
//   ⏱️ motohodiny – SERVICE → OPH, zapíše motohodiny boxů i s fotkou obrazovky; sám každý večer ve 21:00,
//   🛡️ hlídač     – co se z automatických akcí nebo upozornění nepovedlo, jde jen správci (db/032),
//   💰 ekonomika  – tržby z Ekonomiky, to je v Tržbách → Počítadla.
// Najednou běží jen jeden příkaz; stav se tu obnovuje, dokud robot pracuje.
import { h, toast, nahrad, potvrd } from '../ui.js';
import { formatDatum, formatCas, dnesISO, pridejDny } from '../logika.js';
import { nahledFotek } from './spolecne.js';

export const PRIKAZY_ROBOTA = {
  snimek: { ikona: '📺', nazev: 'Přehled panelu', trva: 'asi 2 minuty' },
  kontrola: { ikona: '🚨', nazev: 'Kontrola chyb', trva: 'asi 2 minuty' },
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
const DUVODY = { denne: 'Večer', konec_mesice: 'Konec měsíce', kontrola: 'Půlhodinová kontrola', zkouska: 'Zkouška' };

/** Jak chybu z panelu jmenovat: „FRWAT – LOW“ (popisek – nápis v červeném poli), jako robot a upozornění. */
export const nazevChyby = (c) => [c?.nazev, c?.text].filter(Boolean).join(' – ') || 'červené pole na přehledu';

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
  const prepnoutKontrolu = async (zapnuto, prepinac) => {
    prepinac.disabled = true;
    try {
      await ctx.data.kontrolaPanelu(zapnuto);
      toast(zapnuto ? 'Robot bude panel kontrolovat každou půlhodinu, když nikdo nebude v práci.' : 'Kontrola chyb panelu je vypnutá.');
    } catch (e) {
      prepinac.checked = !zapnuto;
      ctx.chyba(e);
    } finally {
      prepinac.disabled = false;
    }
    nacti();
  };
  // Zkouška upozornění: 'mne' = hlídač jen správci, 'vsem' = upozornění na chybu panelu celému týmu (telefony i e-maily)
  const vyzkouset = async (komu) => {
    if (prace) return;
    if (komu === 'vsem' && !(await potvrd('Zkouška upozornění všem',
      'Celý tým dostane do telefonu a na e-mail upozornění „ZKOUŠKA – takhle přijde upozornění na chybu panelu, nic se neděje“. Poslat?',
      { ano: 'Poslat všem' }))) return;
    prace = true;
    try {
      const v = await ctx.data.vyzkousetUpozorneni(komu);
      toast(!v?.ok ? 'Server webu není propojený – zkouška neodešla (Správa → Nastavení).'
        : komu === 'vsem' ? `Zkouška odešla všem (oznámení v telefonech${v.emailu ? ` a ${v.emailu} e-mailů` : ''}).` : 'Zkouška hlídače odešla – za chvíli ti přijde oznámení.');
    } catch (e) {
      ctx.chyba(e);
    } finally {
      prace = false;
    }
    nacti();
  };
  const vzitNaVedomi = async () => {
    try {
      await ctx.data.hlidacVideno();
    } catch (e) {
      ctx.chyba(e);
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

  const vykresli = (s, hlidac = []) => {
    const behy = s?.behy || [];
    const k = s?.kontrola || {};
    // plánovaná kontrola mezi posledními příkazy není – běží-li, tlačítka čekají taky
    const aktivni = behy.find(bezi) || (bezi(k.posledni) ? k.posledni : null);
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
        `${ikona} ${DUVODY[b.duvod] || 'Ručně'} ${kdyBeh(b.spusteno)}: ${b.zprava || vychozi}`,
        b.odkaz && b.stav === 'chyba' ? [' ', h('a', { href: b.odkaz, target: '_blank', rel: 'noopener' }, 'Podrobnosti ↗')] : null));
    };

    // 📺 Přehled panelu: SYSTEMS – GEN (Michal 5. 12. večer: „bude ukazovat vždy systém, kde je přehled funkčnosti“)
    const snimek = s?.snimek || null;
    const posledniSnimek = behy.find((b) => prikazBehu(b) === 'snimek');
    const poznamkaSnimku = String(snimek?.zprava || '').replace(/^Snímek panelu je v appce /, '');
    const kartaSnimku = h('section', { class: 'karta panel-snimek' },
      h('h2', null, '📺 Přehled panelu – SYSTEMS'),
      snimek?.obrazky?.length ? [
        nahledFotek(ctx, snimek.obrazky, 'Přehled panelu myčky (SYSTEMS – GEN)'),
        h('p', { class: 'tlumene' }, `Snímek ${kdyBeh(snimek.spusteno)}${poznamkaSnimku && !/^Přehled panelu .*je v appce\.$/.test(poznamkaSnimku) ? ` · ${poznamkaSnimku}` : ''}`),
      ] : h('p', { class: 'popis' }, 'Zatím žádný snímek. Ťukni na tlačítko – robot se přihlásí k panelu, dá ho na přehled SYSTEMS a vyfotí ho.'),
      h('div', { class: 'tlacitka' }, tlacitko('snimek', '📺 Zobrazit přehled teď')),
      posledniSnimek && (bezi(posledniSnimek) || posledniSnimek.stav === 'chyba') ? stavBehu(posledniSnimek) : null,
      h('p', { class: 'tlumene' }, 'Robot se přihlásí přes M2Web, dá panel na SYSTEMS – záložku GEN (přehled funkčnosti: čerpadla, tlaky, teploty, '
        + 'hlášky) a vyfotí ho. Zmáčkne jen BACK, SYSTEMS a GEN; když už tam panel je, nic. Trvá to asi 2 minuty.'));

    // 🚨 Kontrola chyb: každou půlhodinu, když nikdo není v práci (db/031)
    const kontrolaZapnuta = k.zapnuto === true;
    const prepKontroly = h('input', { type: 'checkbox', checked: kontrolaZapnuta, disabled: Boolean(s?.ukazka),
      'aria-label': 'Kontrolovat panel každou půlhodinu, když nikdo není v práci' });
    prepKontroly.addEventListener('change', () => prepnoutKontrolu(prepKontroly.checked, prepKontroly));
    const chybyPanelu = k.chyby || [];
    const rucniKontrola = behy.find((b) => prikazBehu(b) === 'kontrola');
    const posledniKontrola = [k.posledni, rucniKontrola].filter(Boolean).sort((a, b) => (a.spusteno < b.spusteno ? 1 : -1))[0] || null;
    const kartaKontroly = h('section', { class: 'karta panel-kontrola' },
      h('h2', null, '🚨 Kontrola chyb na panelu'),
      h('p', { class: 'popis' }, 'Robot otevře přehled SYSTEMS – GEN a hledá, co svítí červeně. Novou chybu hned pošle všem do appky (oznámení v telefonu, '
        + 'i mimo směnu) a na osobní e-maily. Hlášku MOTOVLOD přeskakuje – kotel nemáte.'),
      h('label', { class: 'prepinac' }, h('span', null, h('b', null, 'Každou půlhodinu, když nikdo není v práci'), h('br'),
        h('span', { class: 'tlumene' }, kontrolaZapnuta ? 'Zapnuto – jen když nikdo nemá píchnutý příchod a robot nedělá nic jiného.' : 'Vypnuto – panel se kontroluje jen tlačítkem.')),
      prepKontroly),
      chybyPanelu.length ? h('div', { class: 'panel-chyby-seznam' },
        h('ul', { class: 'seznam' }, chybyPanelu.map((c) => h('li', null,
          h('div', { class: 'nazev' }, `🔴 ${nazevChyby(c)}`),
          h('div', { class: 'vedlejsi' }, `svítí od ${kdyBeh(c.zjisteno)}${c.naposledy && c.naposledy !== c.zjisteno ? ` · naposledy viděno ${kdyBeh(c.naposledy)}` : ''}`
            + (c.oznameno ? ' · upozornění odešlo' : ' · upozornění neodešlo (web není propojený?)'))))),
        nahledFotek(ctx, chybyPanelu.map((c) => c.fotka).filter(Boolean).slice(0, 1), 'Přehled panelu se zvýrazněnou chybou'))
        : posledniKontrola?.vysledek?.prehled ? h('div', { class: 'web-stav pruh ok' }, '✅', h('div', null, 'Na panelu nic nesvítí červeně (MOTOVLOD se nepočítá).')) : null,
      h('div', { class: 'tlacitka' }, tlacitko('kontrola', '🚨 Zkontrolovat teď'),
        h('button', { class: 'tl svetle', type: 'button', disabled: Boolean(s?.ukazka), onclick: () => vyzkouset('vsem') }, '📣 Vyzkoušet upozornění všem')),
      posledniKontrola ? stavBehu(posledniKontrola) : null,
      k.za_den ? h('p', { class: 'tlumene' }, `Za posledních 24 hodin: ${k.za_den} ${k.za_den === 1 ? 'kontrola' : k.za_den < 5 ? 'kontroly' : 'kontrol'}`
        + `${k.nevyslo_za_den ? `, nevyšlo ${k.nevyslo_za_den}` : ''}.`) : null,
      (k.vyresene || []).length ? h('p', { class: 'tlumene' }, `Zmizelo z panelu: ${k.vyresene.map((c) => `${nazevChyby(c)} (${kdyBeh(c.vyreseno)})`).join(', ')}.`) : null);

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

    // 🛡️ Hlídač: co se z automatických akcí a upozornění nepovedlo – jen správci (db/032)
    const nevidene = hlidac.filter((x) => !x.videno);
    const kartaHlidace = h('section', { class: 'karta panel-hlidac' },
      h('h2', null, '🛡️ Hlídač'),
      h('p', { class: 'popis' }, 'Když nějaká automatická akce (robot a kontrola panelu, platby z Fio, data z A5, záloha, připomínky, server webu) '
        + 'nebo upozornění nevyjde, přijde oznámení jen tobě (když nemáš zapnutý telefon, e-mailem). Stejný problém nejvýš jednou za pár hodin.'),
      hlidac.length ? h('ul', { class: 'seznam panel-hlidac-seznam' }, hlidac.slice(0, 12).map((x) => h('li', { class: x.videno ? '' : 'nove' },
        h('div', { class: 'nazev' }, `${x.videno ? '' : '🟠 '}${x.nazev}`),
        h('div', { class: 'vedlejsi' }, [kdyBeh(x.vytvoreno), x.zdroj === 'web' ? 'server webu' : null, x.text, x.odeslano ? null : '⚠️ oznámení neodešlo']
          .filter(Boolean).join(' · ')))))
        : h('p', { class: 'tlumene' }, '✅ Za poslední týden se nic nepokazilo.'),
      h('div', { class: 'tlacitka' },
        h('button', { class: 'tl svetle', type: 'button', disabled: Boolean(s?.ukazka), onclick: () => vyzkouset('mne') }, '⚠️ Vyzkoušet (jen mně)'),
        nevidene.length ? h('button', { class: 'tl svetle', type: 'button', onclick: vzitNaVedomi }, `✓ Beru na vědomí (${nevidene.length})`) : null));

    nahrad(misto, varovani, kartaSnimku, kartaKontroly, kartaHlidace, kartaMth, kartaEko, kartaBehu);
    return aktivni;
  };

  async function nacti() {
    casovac = null;
    if (!misto.isConnected && sledovany !== 'start') return;   // obrazovka je pryč – přestat
    try {
      const [s, hlidac] = await Promise.all([ctx.data.stavRobota(), ctx.data.hlidac ? ctx.data.hlidac().catch(() => []) : []]);
      const aktivni = vykresli(s, hlidac);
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
