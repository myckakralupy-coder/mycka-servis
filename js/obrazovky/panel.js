// Panel myčky (Servis → Panel, jen správce) – velín pro robota panelu (db/029, Michal 5. 12.): „dodělej možnost
// na tlačítko zobrazit hlavní panel, abych viděl, že je vše OK. Časem budou přibývat přednastavené příkazy, aby skript
// provedl na panelu nějakou akci. Teď je to třeba čtení motohodin. Vyčtení ekonomiky ale patří do tržeb.“
// Robot běží na GitHubu (scripts/panel_robot.mjs): přihlásí se přes M2Web na obrazovku panelu a udělá jeden příkaz.
//   📺 snímek     – přehled SYSTEMS – GEN, „kde je přehled funkčnosti“ (Michal 5. 12. večer): panel na něj dá a vyfotí,
//   🚨 kontrola   – na přehledu hledá červené hlášky; sám v nastaveném intervalu (výchozí půl hodiny, db/035), když nikdo
//                   není v práci, novou chybu pošle všem do appky a na osobní e-maily (db/031). MOTOVLOD přeskakuje –
//                   kotel nemáme. Fotku přehledu uloží pokaždé (Michal 7. 12.),
//   🖼️ galerie    – všechna čtení panelu po záložkách: Systém a Motohodiny (posledních 40 fotek), Ekonomika (nemaže se),
//   ⏱️ motohodiny – SERVICE → OPH, zapíše motohodiny boxů i s fotkou obrazovky; sám každý večer ve 21:00,
//   🛡️ hlídač     – co se z automatických akcí nebo upozornění nepovedlo, jde jen správci (db/032),
//   📶 modem      – je na myčce online a kolik dat z jeho SIM robot za měsíc spotřeboval (db/053, Michal 15. 12.),
//   💰 ekonomika  – tržby z Ekonomiky, to je v Tržbách → Počítadla.
// Najednou běží jen jeden příkaz; stav se tu obnovuje, dokud robot pracuje.
import { h, toast, nahrad, potvrd } from '../ui.js';
import { formatDatum, formatCas, dnesISO, pridejDny, INTERVALY_KONTROLY, textIntervalu, dalsiKontrola, dataKontrol, smiNaTlacitko, stavPripojeni } from '../logika.js';
import { kartaPripojovani } from './pripojovani.js';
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
const DUVODY = { denne: 'Večer', konec_mesice: 'Konec měsíce', kontrola: 'Pravidelná kontrola', zkouska: 'Zkouška' };
const velke = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const cz = (x, des = 0) => new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: des }).format(x || 0);
const prvniVeta = (t) => String(t || '').split(/(?<=\.)\s/)[0];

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
  let interval = 30;
  const prepnoutKontrolu = async (zapnuto, prepinac) => {
    prepinac.disabled = true;
    try {
      await ctx.data.kontrolaPanelu(zapnuto);
      ctx.zaklad.nastaveni.robot_kontrola = zapnuto;
      toast(zapnuto ? `Robot bude panel kontrolovat ${textIntervalu(interval)}, když nikdo nebude v práci.` : 'Kontrola chyb panelu je vypnutá.');
    } catch (e) {
      prepinac.checked = !zapnuto;
      ctx.chyba(e);
    } finally {
      prepinac.disabled = false;
    }
    nacti();
  };
  const zmenitInterval = async (minut, volba) => {
    volba.disabled = true;
    try {
      await ctx.data.intervalKontroly(minut);
      ctx.zaklad.nastaveni.robot_kontrola_interval = minut;
      interval = minut;
      toast(`Robot bude panel kontrolovat ${textIntervalu(minut)}, když nikdo nebude v práci.`);
    } catch (e) {
      volba.value = String(interval);
      ctx.chyba(e);
    } finally {
      volba.disabled = false;
    }
    nacti();
  };
  const galerie = kartaGalerie(ctx);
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
      ctx.zaklad.nastaveni.robot_motohodiny = zapnuto;
      toast(zapnuto ? 'Robot bude motohodiny číst každý večer ve 21:00.' : 'Večerní čtení motohodin je vypnuté.');
    } catch (e) {
      prepinac.checked = !zapnuto;
      ctx.chyba(e);
    } finally {
      prepinac.disabled = false;
    }
    nacti();
  };

  const ulozLimit = async (vstup) => {
    const mb = Number(String(vstup.value).replace(/\s/g, '').replace(',', '.'));
    if (!Number.isFinite(mb) || mb < 0) { vstup.classList.add('chyba'); return; }
    try {
      await ctx.data.limitDatRobota(mb);
      toast(mb ? `Pravidelná kontrola smí za měsíc protáhnout ${cz(mb)} MB.` : 'Kontrola je bez limitu dat.');
    } catch (e) {
      ctx.chyba(e);
    }
    nacti();
  };

  const vykresli = (s, hlidac = [], m = null) => {
    const offline = m?.modem?.stav === 'offline';
    const behy = s?.behy || [];
    const k = s?.kontrola || {};
    // plánovaná kontrola mezi posledními příkazy není – běží-li, tlačítka čekají taky
    const aktivni = behy.find(bezi) || (bezi(k.posledni) ? k.posledni : null);
    const naTlacitko = smiNaTlacitko(ctx.zaklad.nastaveni);   // 🔌 Připojování k panelu → Na tlačítko
    const tlacitko = (prikaz, text) => h('button', {
      class: 'tl zelene plne', type: 'button', disabled: Boolean(aktivni) || !s?.token || Boolean(s?.ukazka) || !naTlacitko,
      onclick: () => spustit(prikaz),
    }, aktivni && prikazBehu(aktivni) === prikaz ? `${PRIKAZY_ROBOTA[prikaz].ikona} Robot pracuje…` : naTlacitko ? text : '📴 Na tlačítko je vypnuto');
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

    // 📺 Přehled panelu: SYSTEMS – GEN (Michal 5. 12. večer: „bude ukazovat vždy systém, kde je přehled funkčnosti“);
    // nejnovější fotka ze snímku na tlačítko i z pravidelné kontroly (Michal 7. 12.: „vidím poslední fotku ve 23:29“)
    const foto = s?.prehled_foto || (s?.snimek ? { ...s.snimek, prikaz: 'snimek' } : null);
    const posledniSnimek = behy.find((b) => prikazBehu(b) === 'snimek');
    const poznamkaFotky = foto?.prikaz === 'kontrola' ? prvniVeta(foto.zprava)
      : String(foto?.zprava || '').replace(/^Snímek panelu je v appce /, '').replace(/^Přehled panelu .*je v appce\.$/, '');
    const kartaSnimku = h('section', { class: 'karta panel-snimek' },
      h('h2', null, '📺 Přehled panelu – SYSTEMS'),
      foto?.obrazky?.length ? [
        nahledFotek(ctx, foto.obrazky.slice(0, 1), 'Přehled panelu myčky (SYSTEMS – GEN)'),
        h('p', { class: 'tlumene' }, `${foto.prikaz === 'kontrola' ? 'Kontrola' : 'Snímek'} ${kdyBeh(foto.spusteno)}${poznamkaFotky ? ` · ${poznamkaFotky}` : ''}`),
      ] : h('p', { class: 'popis' }, 'Zatím žádná fotka. Ťukni na tlačítko – robot se přihlásí k panelu, dá ho na přehled SYSTEMS a vyfotí ho.'),
      h('div', { class: 'tlacitka' }, tlacitko('snimek', '📺 Zobrazit přehled teď')),
      posledniSnimek && (bezi(posledniSnimek) || posledniSnimek.stav === 'chyba') ? stavBehu(posledniSnimek) : null,
      h('p', { class: 'tlumene' }, 'Robot se přihlásí přes M2Web, dá panel na SYSTEMS – záložku GEN (přehled funkčnosti: čerpadla, tlaky, teploty, '
        + 'hlášky), vyfotí ho a hned zase odejde. Zmáčkne jen BACK, SYSTEMS a GEN; když už tam panel je, nic. Trvá to asi 2 minuty. '
        + 'Novou fotku přinese i každá pravidelná kontrola – starší jsou v galerii níž.'));

    // 📶 Modem (Michal 15. 12.: „modem se vždy po několika přihlášeních deaktivuje“): SIM v něm má data na měsíc a otevřená
    // obrazovka panelu je žere – proto je vidět, kolik jich robot vzal, a pravidelná kontrola má příděl (db/053)
    const dat = m?.data || null;
    const limit = Number(m?.limit_mb ?? 1500);
    const mbTed = Number(dat?.bajtu || 0) / 1e6;
    const odhad = dataKontrol(s?.kontrola?.interval, [m?.data, m?.minuly]);
    const sim = ctx.zaklad?.nastaveni?.spravce_modem_sim || null;   // jen v databázi (repozitář je veřejný)
    const limitPole = h('input', { class: 'vstup', type: 'text', inputmode: 'numeric', value: String(limit), disabled: Boolean(s?.ukazka), 'aria-label': 'Měsíční příděl dat pro kontrolu panelu v MB' });
    const kartaModemu = m ? h('section', { class: 'karta panel-modem' },
      h('h2', null, '📶 Modem na myčce'),
      offline ? h('div', { class: 'web-stav pruh chyba' }, '📴', h('div', null,
        h('b', null, `Modem je bez internetu${m.modem.od ? ` od ${kdyBeh(m.modem.od)}` : ''}.`),
        ' Na panel se teď na dálku nikdo nepodívá, ani ty, ani robot. Nejspíš došla data na jeho SIM kartě, nebo měsíční limit účtu Talk2M.'))
        : m.modem?.stav === 'online' ? h('div', { class: 'web-stav pruh ok' }, '✅', h('div', null, `Online, robot se na panel dostal ${kdyBeh(m.modem.zjisteno)}.`)) : null,
      offline ? h('ul', { class: 'panel-modem-rady' },
        h('li', null, h('b', null, 'Hned: '), `v Moje O2 se u SIM z modemu${sim ? ` – ${sim} –` : ''} podívej na zbývající data. Když došla, dokup je.`),
        h('li', null, h('b', null, 'Když na SIM data jsou: '), 'zamkl se účet Talk2M. Verze zdarma má 3 GB za měsíc, pak se do konce měsíce nikdo nepřipojí. Správce účtu (nejspíš Ehrle) uvidí v eCatcheru, kolik se vyčerpalo.'),
        h('li', null, h('b', null, 'Samo: '), 'naskočí prvního, obojí se počítá po měsících.'),
        h('li', null, h('b', null, 'Natrvalo: '), 'zapojit modem kabelem do routeru na myčce, pak SIM nepotřebuje. Limit Talk2M platí dál.'),
        h('li', null, `${s?.kontrola?.zapnuto ? 'Robot se dívá jednou za 6 hodin' : s?.motohodiny_vecer !== false ? 'Robot se dívá každý večer ve 21:00' : 'Zkus to tlačítkem níž'}, jestli už běží (naposledy ${kdyBeh(m.modem.zjisteno)}).`)) : null,
      h('p', { class: 'popis' }, 'Otevřená obrazovka panelu bere data pořád, i když se na ni nikdo nedívá, odhadem 100 MB za hodinu. Po podívání se vždycky odpoj a zavři kartu, nebo si radši nech udělat snímek tady. Robot ji otevře jen na chvíli a spotřebu počítá.'),
      h('div', { class: 'panel-modem-data' }, h('b', null, `${cz(mbTed, mbTed < 10 ? 1 : 0)} MB`),
        h('span', null, limit ? `z ${cz(limit)} MB tento měsíc` : 'tento měsíc', dat?.spojeni ? ` · panel otevřený ${cz(dat.spojeni)}×, dohromady ${cz(dat.sekund / 60)} min` : '')),
      limit ? h('div', { class: 'panel-modem-pruh', role: 'img', 'aria-label': `Vyčerpáno ${cz((mbTed / limit) * 100)} %` }, h('i', { class: mbTed >= limit ? 'plny' : '', style: { width: `${Math.min(100, (mbTed / limit) * 100)}%` } })) : null,
      h('p', { class: `popis${limit && odhad.zaMesic > limit ? ' panel-modem-pozor' : ''}` }, `Kontrola ${textIntervalu(s?.kontrola?.interval)} by za měsíc vzala asi ${cz(odhad.zaMesic)} MB`,
        odhad.zmereno ? ` (jedna ${cz(odhad.naJedno, 1)} MB).` : ' (zatím odhad, než robot pár spojení změří).',
        limit && odhad.zaMesic > limit ? ' Na to příděl nestačí, dej delší interval.' : ''),
      h('div', { class: 'panel-modem-limit' }, h('label', null, h('span', { class: 'label' }, 'Kolik MB smí kontrola za měsíc'), limitPole),
        h('button', { class: 'tl svetle', type: 'button', disabled: Boolean(s?.ukazka), onclick: () => ulozLimit(limitPole) }, 'Uložit')),
      h('p', { class: 'tlumene' }, 'Když příděl dojde, pravidelná kontrola do konce měsíce počká. Motohodiny, tržby konce měsíce a tlačítka jedou dál. 0 = bez limitu.')) : null;

    // 🚨 Kontrola chyb: v nastaveném intervalu, když nikdo není v práci (db/031, interval db/035)
    const kontrolaZapnuta = k.zapnuto === true;
    interval = INTERVALY_KONTROLY.includes(Number(k.interval)) ? Number(k.interval) : 30;
    const prepKontroly = h('input', { type: 'checkbox', checked: kontrolaZapnuta, disabled: Boolean(s?.ukazka),
      'aria-label': `Kontrolovat panel ${textIntervalu(interval)}, když nikdo není v práci` });
    const volbaIntervalu = h('select', { class: 'vstup panel-interval', disabled: Boolean(s?.ukazka), 'aria-label': 'Jak často robot panel kontroluje' },
      INTERVALY_KONTROLY.map((m) => h('option', { value: String(m), selected: m === interval || null }, velke(textIntervalu(m)))));
    volbaIntervalu.addEventListener('change', () => zmenitInterval(Number(volbaIntervalu.value), volbaIntervalu));
    prepKontroly.addEventListener('change', () => prepnoutKontrolu(prepKontroly.checked, prepKontroly));
    const chybyPanelu = k.chyby || [];
    const rucniKontrola = behy.find((b) => prikazBehu(b) === 'kontrola');
    const posledniKontrola = [k.posledni, rucniKontrola].filter(Boolean).sort((a, b) => (a.spusteno < b.spusteno ? 1 : -1))[0] || null;
    const kartaKontroly = h('section', { class: 'karta panel-kontrola' },
      h('h2', null, '🚨 Kontrola chyb na panelu'),
      h('p', { class: 'popis' }, 'Robot otevře přehled SYSTEMS – GEN a hledá, co svítí červeně. Novou chybu hned pošle všem do appky (oznámení v telefonu, '
        + 'i mimo směnu) a na osobní e-maily. Hlášku MOTOVLOD přeskakuje – kotel nemáte.'),
      h('label', { class: 'prepinac' }, h('span', null, h('b', null, `${velke(textIntervalu(interval))}, když nikdo není v práci`), h('br'),
        h('span', { class: 'tlumene' }, kontrolaZapnuta
          ? `Zapnuto – jen když nikdo nemá píchnutý příchod a robot nedělá nic jiného. Další asi v ${formatCas(dalsiKontrola(interval))}.`
          : 'Vypnuto – panel se kontroluje jen tlačítkem.')),
      prepKontroly),
      h('label', { class: 'panel-interval-radek' }, h('span', null, 'Jak často'), volbaIntervalu),
      kontrolaZapnuta && interval < 60 ? radekHlidace(s?.hlidac) : null,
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
        h('p', { class: 'popis' }, `Hotovost a karty z panelu fotí robot v Tržbách → Počítadla ${stavPripojeni(ctx.zaklad.nastaveni).robot_ekonomika ? '(sám vždy poslední den v měsíci ve 23:30)' : '(čtení na konci měsíce je teď vypnuté)'}.`)),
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

    const vypinace = kartaPripojovani(ctx, { poZmene: () => nacti(), data: [m?.data, m?.minuly] });
    nahrad(misto, varovani, vypinace, offline ? kartaModemu : null, kartaSnimku, kartaKontroly, offline ? null : kartaModemu, galerie, kartaHlidace, kartaMth, kartaEko, kartaBehu);
    return aktivni;
  };

  async function nacti() {
    casovac = null;
    if (!misto.isConnected && sledovany !== 'start') return;   // obrazovka je pryč – přestat
    try {
      const [s, hlidac, modem] = await Promise.all([ctx.data.stavRobota(), ctx.data.hlidac ? ctx.data.hlidac().catch(() => []) : [],
        ctx.data.stavModemu ? ctx.data.stavModemu().catch(() => null) : null]);
      const aktivni = vykresli(s, hlidac, modem);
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

// ---------- 🖼️ Galerie panelu (db/035, Michal 7. 12.): „Galerii chci mít sdruženou pro všechna čtení panelu oddělené
// záložkami systém (uchovat posledních 40 obrázků, zbytek mazat), motohodiny (taky 40) a … ekonomiky, tu nemazat.“ ----------
const ZALOZKY_GALERIE = [['system', '📺 Systém'], ['motohodiny', '⏱️ Motohodiny'], ['ekonomika', '💰 Ekonomika']];
const POZNAMKY_GALERIE = {
  system: 'Přehled SYSTEMS – GEN z každé kontroly a ze snímku na tlačítko. Drží se posledních 40 fotek, starší se mažou samy.',
  motohodiny: 'Obrazovka SERVICE → OPH, ze které robot četl motohodiny. Drží se posledních 40 fotek, starší se mažou samy.',
  ekonomika: 'Obrazovky z Ekonomiky (tržby) od robota i z telefonu, u zápisů v Tržbách → Počítadla. Nemažou se.',
};
const PRAZDNA_GALERIE = {
  system: 'Zatím žádná fotka přehledu – přinese ji příští kontrola nebo tlačítko „Zobrazit přehled teď“.',
  motohodiny: 'Zatím žádná fotka – robot ji přinese při večerním čtení motohodin.',
  ekonomika: 'Zatím žádná fotka z Ekonomiky.',
};
const STAV_SCHRANKY = { ceka: 'čeká na přečtení', zkontrolovat: 'čeká na kontrolu', chyba: 'nepřečteno', zapsano: 'opsáno ručně', precteno: 'přečteno' };
const NA_STRANKU = 20;

function popisFotky(druh, p) {
  if (druh === 'system') {
    if (p.prikaz === 'snimek') return 'Snímek na tlačítko';
    const chyby = (p.chyby || []).map(nazevChyby);
    return chyby.length ? `🔴 ${chyby.join(', ')}` : 'Kontrola – bez chyb';
  }
  if (druh === 'motohodiny') {
    const hodnoty = Object.entries(p.hodnoty || {}).sort().map(([b, v]) => `${b.replace(/^box/, 'B')} ${v}`);
    const preskoceno = Object.keys(p.preskoceno || {}).length;
    return [hodnoty.join(' · ') || 'Motohodiny', preskoceno ? `nezapsáno ${preskoceno}` : null].filter(Boolean).join(' – ');
  }
  if (p.prikaz === 'schranka') return `🤖 Ve schránce bota – ${STAV_SCHRANKY[p.stav] || p.stav || ''}`;
  return p.robot ? '🤖 Robot (Počítadla)' : `📱 Z telefonu${p.zprava ? ` · ${p.zprava}` : ''}`;
}

/** Karta galerie: sbalená, fotky se načtou až po rozbalení (ať se při každé návštěvě Panelu nestahují obrázky). */
function kartaGalerie(ctx) {
  let druh = 'system';
  let polozky = [];
  let nacita = false;
  let nacteno = false;
  const zalozky = h('nav', { class: 'zalozky pgal-zalozky', role: 'tablist', 'aria-label': 'Galerie panelu' });
  const pozn = h('p', { class: 'tlumene pgal-pozn' });
  const mrizka = h('div', { class: 'pgal-mrizka', 'aria-live': 'polite' });
  const starsi = h('button', { class: 'tl svetle', type: 'button', hidden: true, onclick: () => nacti(true) }, 'Starší fotky');
  const vykresliZalozky = () => zalozky.replaceChildren(...ZALOZKY_GALERIE.map(([d, text]) => h('a', {
    href: '#', role: 'tab', 'aria-selected': String(d === druh), class: d === druh ? 'aktivni' : '',
    onclick: (e) => {
      e.preventDefault();
      if (d === druh || nacita) return;
      druh = d;
      nacti();
    },
  }, text)));
  const dlazdice = (p, url) => (p.obrazky || []).map((c, i, vse) => {
    const odkaz = url[c];
    const popis = `${popisFotky(druh, p)}${vse.length > 1 ? ` (${i + 1}/${vse.length})` : ''}`;
    return h('figure', { class: `pgal-polozka${druh === 'system' && p.chyby?.length ? ' chyba' : ''}` },
      odkaz ? h('a', { href: odkaz, target: '_blank', rel: 'noopener' }, h('img', { src: odkaz, alt: popis, loading: 'lazy' }))
        : h('div', { class: 'pgal-chybi' }, '📷'),
      h('figcaption', null, h('b', null, kdyBeh(p.cas)), h('span', null, popis)));
  });
  async function nacti(dalsiStrana = false) {
    if (nacita) return;
    nacita = true;
    nacteno = true;
    vykresliZalozky();
    pozn.textContent = POZNAMKY_GALERIE[druh];
    starsi.hidden = true;
    if (!dalsiStrana) {
      polozky = [];
      mrizka.replaceChildren(h('p', { class: 'tlumene' }, '⏳ Načítám fotky…'));
    }
    try {
      const pred = dalsiStrana && polozky.length ? polozky[polozky.length - 1].cas : null;
      const v = await ctx.data.galeriePanelu(druh, pred, NA_STRANKU);
      const nove = v?.polozky || [];
      const url = nove.length ? await ctx.data.urlFotek(nove.flatMap((p) => p.obrazky || [])).catch(() => ({})) : {};
      if (!dalsiStrana) mrizka.replaceChildren();
      polozky = polozky.concat(nove);
      mrizka.append(...nove.flatMap((p) => dlazdice(p, url || {})));
      if (!polozky.length) mrizka.replaceChildren(h('p', { class: 'popis' }, v?.ukazka ? 'V ukázce fotky z panelu nejsou.' : PRAZDNA_GALERIE[druh]));
      starsi.hidden = !v?.dalsi;
    } catch {
      if (!dalsiStrana) mrizka.replaceChildren();
      mrizka.append(h('div', { class: 'web-stav pruh varovani' }, 'Fotky teď nejde načíst (možná chybí signál).'));
    } finally {
      nacita = false;
    }
  }
  const karta = h('details', { class: 'karta trzby-oddil panel-galerie' },
    h('summary', null, h('span', { 'aria-hidden': 'true' }, '🖼️'), h('span', { class: 'trzby-oddil-nazev' }, 'Galerie panelu'),
      h('small', null, 'Systém · Motohodiny · Ekonomika')),
    zalozky, pozn, mrizka, h('div', { class: 'tlacitka' }, starsi));
  karta.addEventListener('toggle', () => { if (karta.open && !nacteno) nacti(); });
  vykresliZalozky();
  return karta;
}

/**
 * Hlídač (db/038, Michal 7. 12.: „robot by mohl zůstávat přihlášený“): je robot přihlášený a čeká na kontroly? Ukazuje se
 * u kontroly častější než jednou za hodinu – když hlídač běží, kontrola i tlačítka jdou hned, jinak se robot nejdřív spustí.
 */
function radekHlidace(hl) {
  if (!hl || hl.zapnuty === false) return null;
  if (hl.zivy) {
    return h('p', { class: 'tlumene panel-hlidac' }, `🟢 Robot je přihlášený v M2Web od ${kdyBeh(hl.spusteno)}`
      + `${hl.behu ? ` (běhů: ${hl.behu})` : ''} – kontroly a tlačítka jdou do půl minuty.`);
  }
  return h('p', { class: 'tlumene panel-hlidac' }, `⚪ Robot teď není přihlášený${hl.zprava ? ` (${hl.zprava.replace(/\.$/, '')})` : ''}`
    + ' – přihlásí se sám s další kontrolou, až nikdo nebude v práci.');
}
