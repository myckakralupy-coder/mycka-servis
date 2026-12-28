// Zápisník (Michal 3. 12.: „Udělej každému úkolníček a zápisník v jednom s možností připomínky… s možností zviditelnit
// pro každého zvlášť nebo i pro všechny“). Úkoly (odškrtávací) a poznámky na jednom místě. Každá položka je buď jen moje,
// nebo ji vidí vybraní lidé, nebo všichni. Psát, upravovat a mazat smí jen autor; úkol, který mi někdo ukázal, smím
// odškrtnout. Připomínku v nastavený čas pošle databáze přes server webu jako oznámení do telefonu všem, kdo položku
// vidí (db/020, server 1.31); otevřená appka ji navíc ukáže oknem.
import { h, panel, potvrd, toast, prazdne, vyber, tlacitkoOdlozit } from '../ui.js';
import { odloz, splatne, zrusOdklad } from '../odklady.js';
import { hlavicka, obrazovka, pruhUkazky } from './spolecne.js';
import { nactiPretazeni } from './pretazeni.js';
import { OHLAS_VYPADEK } from './ohlasy.js';
import { textPripominky, volbyPripominky, roztridZapisnik, pripominkyKUkazani, klicPripominky, zapisnikNaDnes,
  pripominkyPriPrichodu, pripominkyPriOdchodu, rozdelZapis, slozZapis, formatDatum, formatCas, okamzikVPraze, dnesISO, casPole } from '../logika.js';

const MAX_TEXT = 4000;
const VIDITELNOST = [['ja', '🔒 Jen já'], ['vybrani', '👤 Vybraní'], ['vsichni', '👥 Všichni']];

const prvniRadek = (t) => String(t || '').split('\n')[0];
const zbytekTextu = (t) => String(t || '').split('\n').slice(1).join('\n').trim();
const jeMoje = (ctx, z) => z.osoba_id === ctx.ja?.id;
const lideKVyberu = (ctx) => (ctx.zaklad?.osoby || [])
  .filter((o) => o.id !== ctx.ja?.id && o.aktivni !== false && ['spravce', 'zamestnanec', 'brigada'].includes(o.role))
  .sort((a, b) => a.jmeno.localeCompare(b.jmeno, 'cs'));

// Otisk u sdílených položek a připomínek (Michal 3. 12.: „ať je u sdílené poznámky a upozornění otisk, kdo ho zadal“):
// kdo položku zadal a kdy – vidí ho všichni, i autor. U soukromých není potřeba (jsou jen moje).
const sdilena = (z) => z.viditelnost === 'vsichni' || z.viditelnost === 'vybrani';
function textOtisku(ctx, z) {
  const den = dnesISO(new Date(z.vytvoreno));
  return `✍️ ${ctx.jmeno(z.osoba_id)} · ${formatDatum(den, den.slice(0, 4) !== dnesISO().slice(0, 4))} ${formatCas(z.vytvoreno)}`;
}
const otisk = (ctx, z) => (sdilena(z) || !jeMoje(ctx, z)
  ? h('span', { class: 'zapis-otisk', title: 'Kdo to zadal a kdy' }, textOtisku(ctx, z)) : null);

/** Kdo položku vidí, krátce: „Jen já“, „Všichni“, „Radek, Jana“. */
function textViditelnosti(ctx, z) {
  if (z.viditelnost === 'vsichni') return 'Všichni';
  if (z.viditelnost === 'vybrani') return (z.komu || []).map((id) => ctx.jmeno(id)).join(', ');
  return 'Jen já';
}

/** Štítky pod textem: připomínka, kdo vidí, od koho, kdo odškrtl. */
function stitkyZapisu(ctx, z) {
  const ted = new Date();
  const zmeskana = z.pripomenout && !z.hotovo && new Date(z.pripomenout) <= ted;
  const vyskocilo = (z.prichod_videli || []).includes(ctx.ja?.id);
  const vyskociloOdchod = (z.odchod_videli || []).includes(ctx.ja?.id);
  return h('span', { class: 'zapis-stitky' },
    z.pripomenout && !z.hotovo ? h('span', { class: `stitek ${zmeskana ? 'cerveny' : 'modry'}` }, `⏰ ${textPripominky(z.pripomenout, ted)}`) : null,
    z.pri_prichodu && !z.hotovo ? h('span', { class: `stitek${vyskocilo ? '' : ' modry'}`, title: 'Vyskočí po ťuknutí PŘÍCHOD' },
      vyskocilo ? '📍 při příchodu – už vyskočilo' : '📍 při příchodu') : null,
    z.pri_odchodu && !z.hotovo ? h('span', { class: `stitek${vyskociloOdchod ? '' : ' modry'}`, title: 'Vyskočí po ťuknutí ODCHOD' },
      vyskociloOdchod ? '🚪 při odchodu – už vyskočilo' : '🚪 při odchodu') : null,
    z.viditelnost !== 'ja' ? h('span', { class: 'stitek' }, `${z.viditelnost === 'vsichni' ? '👥' : '👤'} ${textViditelnosti(ctx, z)}`) : null,
    otisk(ctx, z),
    z.hotovo ? h('span', { class: 'stitek zeleny' }, `✓ ${ctx.jmeno(z.hotovo_kdo || z.osoba_id)} ${formatDatum(dnesISO(new Date(z.hotovo)))}`) : null,
    z.vFronte ? h('span', { class: 'stitek' }, '⏳ čeká na signál') : null);
}

/** Řádek položky: zaškrtávátko (úkol) a text; klepnutí na text otevře detail. */
function radekZapisu(ctx, z, poZmene) {
  const zaskrtnout = z.ukol ? h('input', {
    type: 'checkbox', class: 'zapis-hotovo', checked: !!z.hotovo, 'aria-label': `Hotovo: ${prvniRadek(z.text)}`,
    onchange: async (e) => {
      const hotovo = e.target.checked;
      e.target.disabled = true;
      try {
        await ctx.data.zapisnikHotovo(z.id, hotovo);
        toast(hotovo ? '✓ Hotovo' : 'Vráceno mezi nehotové');
        poZmene();
      } catch (chyba) {
        e.target.checked = !hotovo;
        e.target.disabled = false;
        toast(chyba.message || 'Nepodařilo se.', 'chyba');
      }
    },
  }) : h('span', { class: 'zapis-ikona', 'aria-hidden': 'true' }, '📝');
  const zbytek = zbytekTextu(z.text);
  return h('li', { class: `zapis${z.hotovo ? ' hotovy' : ''}` },
    zaskrtnout,
    h('button', { class: 'zapis-text', type: 'button', onclick: () => otevriZapis(ctx, z, poZmene) },
      h('b', null, prvniRadek(z.text)),
      zbytek ? h('span', { class: 'vedlejsi' }, zbytek) : null,
      stitkyZapisu(ctx, z)));
}

/** Pole roste s textem (dlouhý nadpis se zalomí, neuteče do strany). */
function vyskaPodleTextu(el) {
  if (!el.isConnected) return;
  el.style.height = 'auto';
  if (el.scrollHeight) el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
  else el.style.height = '';
}

/**
 * Formulář zápisu (nový i úprava): nadpis a podrobnosti, úkol / poznámka, připomínka, kdo uvidí. sbalene = připomínka
 * a kdo uvidí schované pod tlačítkem (rychlé přidání nahoře na obrazovce). Vrací { uzel, text, hodnota(), vycisti() }.
 */
function formularZapisu(ctx, z = null, { sbalene = false } = {}) {
  const stav = {
    ukol: z ? z.ukol !== false : true,
    pripomenout: z?.pripomenout || null,
    priPrichodu: !!z?.pri_prichodu,
    priOdchodu: !!z?.pri_odchodu,
    viditelnost: z?.viditelnost || 'ja',
    komu: [...(z?.komu || [])],
  };
  // První řádek je nadpis (Michal 7. 12.: „lehce odděl, že je první řádek nadpis“): nadpis a podrobnosti jsou dvě pole
  // v jednom rámečku, mezi nimi slabá čárkovaná čára. Uloží se jako dosud – jeden text, nadpis na prvním řádku.
  const casti = rozdelZapis(z?.text);
  const nadpis = h('textarea', { class: 'zapis-nadpis', rows: 1, enterkeyhint: 'next',
    placeholder: 'Nadpis – co nezapomenout…', 'aria-label': 'Nadpis' });
  const podrobnosti = h('textarea', { class: 'zapis-podrobnosti', rows: sbalene ? 1 : 3, maxlength: MAX_TEXT,
    placeholder: 'Podrobnosti (nepovinné)', 'aria-label': 'Podrobnosti' });
  nadpis.value = casti.nadpis;
  podrobnosti.value = casti.podrobnosti;
  // Enter v nadpisu (i vložený text o více řádcích) pokračuje do podrobností – jako nový řádek v jednom poli.
  nadpis.addEventListener('input', () => {
    const t = nadpis.value.replace(/\r\n?/g, '\n');
    const i = t.indexOf('\n');
    if (i >= 0) {
      nadpis.value = t.slice(0, i);
      const zbytek = t.slice(i + 1).replace(/^\n+|\s+$/g, '');
      if (zbytek) podrobnosti.value = podrobnosti.value.trim() ? `${zbytek}\n${podrobnosti.value}` : zbytek;
      podrobnosti.focus();
      try { podrobnosti.setSelectionRange(0, 0); } catch { /* starší prohlížeč */ }
      vyskaPodleTextu(podrobnosti);
    }
    vyskaPodleTextu(nadpis);
  });
  podrobnosti.addEventListener('input', () => vyskaPodleTextu(podrobnosti));
  for (const el of [nadpis, podrobnosti]) el.addEventListener('focus', () => vyskaPodleTextu(el));
  const text = h('div', { class: 'zapis-pole-textu' }, nadpis, podrobnosti);
  // Výška podle textu, až je formulář na obrazovce (u úpravy bývá nadpis i na víc řádků).
  let pokusu = 0;
  const priVlozeni = () => {
    if (nadpis.isConnected && nadpis.offsetParent) { vyskaPodleTextu(nadpis); vyskaPodleTextu(podrobnosti); }
    else if (++pokusu < 60) requestAnimationFrame(priVlozeni);
  };
  requestAnimationFrame(priVlozeni);

  const typ = vyber([['ukol', '☐ Úkol'], ['poznamka', '📝 Poznámka']], { vybrane: [stav.ukol ? 'ukol' : 'poznamka'], jednaJedina: true });
  typ.uzel.addEventListener('change', () => { stav.ukol = typ.hodnoty()[0] !== 'poznamka'; });

  // Připomínka: při příchodu do práce (Michal 7. 12.), při odchodu z práce (Michal 10. 12.), rychlé volby, nebo vlastní
  // den a čas (v Praze, ať telefon nastavený jinak nic nespletl).
  const volby = volbyPripominky();
  const jinyCas = h('input', { class: 'vstup', type: 'datetime-local', 'aria-label': 'Den a čas připomínky' });
  const nastavJiny = (ts) => { jinyCas.value = ts ? `${dnesISO(new Date(ts))}T${casPole(ts)}` : ''; };
  nastavJiny(stav.pripomenout);
  const pripominka = vyber([['', 'Bez připomínky'], ['prichod', '📍 Při příchodu do práce'], ['odchod', '🚪 Při odchodu z práce'],
    ...volby.map(([k, popis]) => [k, popis]), ['jiny', 'Jiný čas…']],
  { vybrane: [stav.priPrichodu ? 'prichod' : stav.priOdchodu ? 'odchod' : stav.pripomenout ? 'jiny' : ''], jednaJedina: true });
  const pripominkaText = h('p', { class: 'napoveda' });
  const popisPripominky = () => {
    pripominkaText.textContent = stav.priPrichodu
      ? (stav.viditelnost === 'ja' ? 'Vyskočí ti, až si v appce ťukneš PŘÍCHOD.'
        : 'Vyskočí každému, kdo to vidí, až si v appce ťukne PŘÍCHOD – každému jednou.')
      : stav.priOdchodu
        ? (stav.viditelnost === 'ja' ? 'Vyskočí ti, až si v appce ťukneš ODCHOD – ještě než se odchod zapíše.'
          : 'Vyskočí každému, kdo to vidí, až si v appce ťukne ODCHOD – každému jednou, ještě než se odchod zapíše.')
      : stav.pripomenout
        ? `Připomene se ${textPripominky(stav.pripomenout)}${new Date(stav.pripomenout) <= new Date() ? ' – ten čas už byl' : ''}.`
        : '';
  };
  const ukazPripominku = () => {
    const k = pripominka.hodnoty()[0] || '';
    jinyCas.hidden = k !== 'jiny';
    stav.priPrichodu = k === 'prichod';
    stav.priOdchodu = k === 'odchod';
    if (k === 'jiny') {
      const v = jinyCas.value;
      stav.pripomenout = /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(v) ? okamzikVPraze(v.slice(0, 10), v.slice(11, 16)) : null;
    } else {
      stav.pripomenout = k && k !== 'prichod' && k !== 'odchod' ? volby.find(([x]) => x === k)[2] : null;
    }
    popisPripominky();
    souhrn();
  };
  pripominka.uzel.addEventListener('change', () => {
    if (pripominka.hodnoty()[0] === 'jiny' && !jinyCas.value) nastavJiny(volby.find(([x]) => x === 'rano')[2]);
    ukazPripominku();
  });
  jinyCas.addEventListener('input', ukazPripominku);

  // Kdo uvidí
  const lide = lideKVyberu(ctx);
  const kdo = vyber(VIDITELNOST.filter(([k]) => k !== 'vybrani' || lide.length), { vybrane: [stav.viditelnost], jednaJedina: true });
  const vybrani = vyber(lide.map((o) => [o.id, o.jmeno]), { vybrane: stav.komu });
  const vybraniObal = h('div', { class: 'pole zapis-lide' }, vybrani.uzel);
  const kdoText = h('p', { class: 'napoveda' });
  const ukazKdo = () => {
    stav.viditelnost = kdo.hodnoty()[0] || 'ja';
    stav.komu = vybrani.hodnoty();
    vybraniObal.hidden = stav.viditelnost !== 'vybrani';
    kdoText.textContent = stav.viditelnost === 'ja' ? 'Vidíš to jen ty.'
      : stav.viditelnost === 'vybrani' && !stav.komu.length ? 'Vyber, komu to ukázat.'
        : 'Uvidí to i ostatní a úkol můžou odškrtnout. Upravit a smazat to můžeš jen ty. Připomínka přijde všem, kdo to vidí.';
    popisPripominky();
    souhrn();
  };
  kdo.uzel.addEventListener('change', ukazKdo);
  vybrani.uzel.addEventListener('change', ukazKdo);

  const dalsi = h('div', { class: 'zapis-dalsi' },
    h('div', { class: 'pole' }, h('div', { class: 'label' }, '⏰ Připomenout'), pripominka.uzel, jinyCas, pripominkaText),
    h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Kdo to uvidí'), kdo.uzel, vybraniObal, kdoText));
  const rozbalit = h('button', { class: 'tl text zapis-rozbalit', type: 'button', 'aria-expanded': 'false' });
  function souhrn() {
    const vid = stav.viditelnost === 'vsichni' ? '👥 všichni' : stav.viditelnost === 'vybrani' && stav.komu.length
      ? `👤 ${stav.komu.map((id) => ctx.jmeno(id)).join(', ')}` : '🔒 jen já';
    const kdy = stav.priPrichodu ? '📍 při příchodu' : stav.priOdchodu ? '🚪 při odchodu'
      : stav.pripomenout ? `⏰ ${textPripominky(stav.pripomenout)}` : '⏰ bez připomínky';
    rozbalit.textContent = `${kdy} · ${vid} ${dalsi.hidden ? '▾' : '▴'}`;
  }
  rozbalit.addEventListener('click', () => {
    dalsi.hidden = !dalsi.hidden;
    rozbalit.setAttribute('aria-expanded', String(!dalsi.hidden));
    souhrn();
  });
  dalsi.hidden = sbalene;
  ukazPripominku();
  ukazKdo();

  const uzel = h('div', { class: 'zapis-formular' },
    h('div', { class: 'pole' }, typ.uzel),
    h('div', { class: 'pole' }, text),
    sbalene ? rozbalit : null,
    dalsi);
  return {
    uzel,
    text,
    hodnota: () => ({
      id: z?.id, text: slozZapis(nadpis.value, podrobnosti.value), ukol: stav.ukol,
      pripomenout: stav.priPrichodu || stav.priOdchodu ? null : stav.pripomenout, pri_prichodu: stav.priPrichodu,
      pri_odchodu: stav.priOdchodu,
      viditelnost: stav.viditelnost === 'vybrani' && !stav.komu.length ? 'ja' : stav.viditelnost, komu: stav.komu,
    }),
    // Po přidání zpátky na „bez připomínky“ a „jen já“ – ať další poznámka omylem neodejde všem.
    vycisti: () => {
      nadpis.value = '';
      podrobnosti.value = '';
      vyskaPodleTextu(nadpis);
      vyskaPodleTextu(podrobnosti);
      pripominka.uzel.querySelector('button')?.click();   // „Bez připomínky“
      vybrani.uzel.querySelectorAll('button.zapnuto').forEach((x) => x.click());
      kdo.uzel.querySelector('button')?.click();          // „Jen já“
      if (sbalene) dalsi.hidden = true;
      ukazPripominku();
      ukazKdo();
    },
  };
}

async function ulozZapis(ctx, hodnota) {
  if (!hodnota.text) { toast('Napiš, co si zapsat.', 'chyba'); return false; }
  if (hodnota.text.length > MAX_TEXT) { toast(`Je to moc dlouhé – nejvýš ${MAX_TEXT} znaků.`, 'chyba'); return false; }
  try {
    const r = await ctx.data.ulozZapisnik(hodnota);
    toast(r?.vFronte ? 'Uloženo v telefonu, odešle se, až bude signál.' : 'Uloženo');
    return true;
  } catch (e) {
    toast(e.message || 'Uložení se nepodařilo.', 'chyba');
    return false;
  }
}

/** Detail: autor upravuje (a maže), ostatní čtou a úkol odškrtnou. */
async function otevriZapis(ctx, z, poZmene = () => ctx.obnov()) {
  if (jeMoje(ctx, z)) {
    const f = formularZapisu(ctx, z);
    const akce = await panel({
      titulek: z.ukol ? 'Úkol' : 'Poznámka',
      podtitulek: sdilena(z) ? textOtisku(ctx, z) : `Zapsáno ${formatDatum(dnesISO(new Date(z.vytvoreno)), true)}`,
      obsah: (zavrit) => h('div', null, f.uzel,
        stitkyZapisu(ctx, { ...z, pripomenout: null, pri_prichodu: false, pri_odchodu: false, viditelnost: 'ja' }),
        z.pri_prichodu && (z.prichod_videli || []).length
          ? h('p', { class: 'napoveda' }, `📍 Při příchodu už vyskočilo: ${z.prichod_videli.map((id) => (id === ctx.ja?.id ? 'tobě' : ctx.jmeno(id))).join(', ')}.`)
          : null,
        z.pri_odchodu && (z.odchod_videli || []).length
          ? h('p', { class: 'napoveda' }, `🚪 Při odchodu už vyskočilo: ${z.odchod_videli.map((id) => (id === ctx.ja?.id ? 'tobě' : ctx.jmeno(id))).join(', ')}.`)
          : null,
        h('div', { class: 'tlacitka', style: { marginTop: '14px' } },
          h('button', { class: 'tl svetle', style: { color: 'var(--cervena)' }, type: 'button', onclick: () => zavrit('smazat') }, 'Smazat'),
          h('button', { class: 'tl velke', type: 'button', onclick: async () => { if (await ulozZapis(ctx, f.hodnota())) zavrit('ulozeno'); } }, 'Uložit'))),
    });
    if (akce === 'smazat' && await potvrd('Smazat?', `„${prvniRadek(z.text)}“ zmizí${z.viditelnost === 'ja' ? '' : ' i ostatním'}.`, { ano: 'Smazat', nebezpecne: true })) {
      try {
        await ctx.data.smazZapisnik(z.id);
        toast('Smazáno');
      } catch (e) {
        toast(e.message || 'Smazání se nepodařilo.', 'chyba');
      }
      poZmene();
    } else if (akce === 'ulozeno') poZmene();
    return;
  }
  const akce = await panel({
    titulek: prvniRadek(z.text),
    podtitulek: textOtisku(ctx, z),
    obsah: (zavrit) => h('div', null,
      zbytekTextu(z.text) ? h('p', { class: 'zapis-cely' }, zbytekTextu(z.text)) : null,
      stitkyZapisu(ctx, z),
      h('p', { class: 'napoveda' }, 'Upravit a smazat to může jen ten, kdo to napsal.'),
      z.ukol ? h('div', { class: 'tlacitka', style: { marginTop: '14px' } },
        h('button', { class: `tl velke ${z.hotovo ? 'svetle' : 'zelene'}`, type: 'button', onclick: () => zavrit('hotovo') },
          z.hotovo ? 'Vrátit mezi nehotové' : '✓ Hotovo')) : null),
  });
  if (akce === 'hotovo') {
    try {
      await ctx.data.zapisnikHotovo(z.id, !z.hotovo);
      toast(z.hotovo ? 'Vráceno mezi nehotové' : '✓ Hotovo');
    } catch (e) {
      toast(e.message || 'Nepodařilo se.', 'chyba');
    }
    poZmene();
  }
}

/** Obrazovka Zápisník / upomínky (název Michal 10. 12.): nahoře rychlé přidání, pod tím úkoly, poznámky a hotové. */
export async function obrazovkaZapisnik(ctx) {
  let polozky = await ctx.data.zapisnik();
  let filtr = 'vse';
  const seznam = h('div');
  const prepinac = h('div', { class: 'pole' });

  const nactiZnovu = async () => {
    try { polozky = await ctx.data.zapisnik(); } catch { /* zůstane, co bylo */ }
    vykresli();
  };
  function vykresli() {
    const odOstatnich = polozky.filter((z) => !jeMoje(ctx, z));
    if (odOstatnich.length && !prepinac.childElementCount) {
      const f = vyber([['vse', 'Vše'], ['moje', 'Moje'], ['ostatni', 'Od ostatních']], { vybrane: [filtr], jednaJedina: true });
      f.uzel.addEventListener('change', () => { filtr = f.hodnoty()[0]; vykresli(); });
      prepinac.replaceChildren(f.uzel);
    }
    const vybrane = polozky.filter((z) => filtr === 'vse' || (filtr === 'moje' ? jeMoje(ctx, z) : !jeMoje(ctx, z)));
    const { ukoly, poznamky, hotove } = roztridZapisnik(vybrane);
    const skupina = (nadpis, rady, prazdnyText) => h('section', { class: 'karta zapisnik-skupina' },
      h('h2', null, nadpis, h('span', { class: 'pocet' }, String(rady.length))),
      rady.length ? h('ul', { class: 'seznam' }, rady.map((z) => radekZapisu(ctx, z, nactiZnovu)))
        : h('p', { class: 'tlumene' }, prazdnyText));
    seznam.replaceChildren(
      !polozky.length ? prazdne('📝', 'Zatím tu nic není. Napiš nahoře první úkol nebo poznámku.') : '',
      polozky.length ? skupina('☐ Úkoly', ukoly, 'Žádné nehotové úkoly.') : '',
      poznamky.length ? skupina('📝 Poznámky', poznamky, '') : '',
      hotove.length ? h('details', { class: 'karta zapisnik-hotove' },
        h('summary', null, `✓ Hotové za posledních 30 dní (${hotove.length})`),
        h('ul', { class: 'seznam' }, hotove.map((z) => radekZapisu(ctx, z, nactiZnovu)))) : '');
  }
  vykresli();

  const novy = formularZapisu(ctx, null, { sbalene: true });
  const pridat = h('button', { class: 'tl velke', type: 'button', onclick: async () => {
    pridat.disabled = true;
    try {
      if (await ulozZapis(ctx, novy.hodnota())) {
        novy.vycisti();
        await nactiZnovu();
      }
    } finally {
      pridat.disabled = false;
    }
  } }, 'Přidat');
  novy.text.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); pridat.click(); }
  });

  // Klepnutí na oznámení v telefonu: #/zapisnik?polozka=… otevře tu položku.
  const otevrit = ctx.parametry().get('polozka');
  if (otevrit) {
    try { history.replaceState(null, '', '#/zapisnik'); } catch { /* bez historie */ }
    setTimeout(async () => {
      const z = polozky.find((x) => x.id === otevrit);
      if (z) otevriZapis(ctx, z, nactiZnovu);
      // komentář z Instagramu nebo Facebooku a výpadek stahování (db/061); jinému než majiteli databáze nic nevydá
      else if (ctx.spravce && (otevrit === OHLAS_VYPADEK || await ctx.data.ohlas(otevrit).catch(() => null))) ctx.prejdi(`/ohlasy?ohlas=${otevrit}`);
      // oznámení o podnětu chodí stejnou cestou jako připomínka ze zápisníku (db/056)
      else if (await ctx.data.podnety().then((p) => p.some((x) => x.id === otevrit)).catch(() => false)) ctx.prejdi(`/podnety?podnet=${otevrit}`);
      // a o přetažení taky (db/058)
      else if ((await nactiPretazeni(ctx)).some((x) => x.id === otevrit)) ctx.prejdi(ctx.spravce ? '/dochazka/vsichni' : '/dochazka');
      else toast('Tahle položka už v zápisníku není (smazaná nebo už ti není ukázaná).');
    }, 300);
  }

  return h('div', null,
    hlavicka(ctx, 'Zápisník / upomínky', { zpet: '/vice', pod: 'Úkoly a poznámky, s připomínkou' }),
    obrazovka(
      pruhUkazky(ctx),
      h('section', { class: 'karta zapis-novy' }, novy.uzel, h('div', { class: 'tlacitka' }, pridat)),
      prepinac,
      seznam));
}

// ---------- Úvod: co je v zápisníku na dnes ----------
/** Karta na úvodu: úkoly s připomínkou na dnes (i zmeškané) a nové úkoly od ostatních. Jinak nic. */
export function kartaZapisniku(ctx, polozky) {
  if (!ctx.ja || ctx.nahled || !polozky?.length) return null;
  const dnes = zapisnikNaDnes(polozky, ctx.ja.id);
  if (!dnes.length) return null;
  const karta = h('section', { class: 'karta zapisnik-dnes' });
  const poZmene = async () => {
    try {
      const nove = await ctx.data.zapisnik();
      const nova = kartaZapisniku(ctx, nove);
      if (nova) karta.replaceWith(nova); else karta.remove();
    } catch { /* bez signálu nic */ }
  };
  karta.append(
    h('h2', null, '📝 Zápisník na dnes', h('span', { class: 'pocet' }, String(dnes.length))),
    h('ul', { class: 'seznam' }, dnes.slice(0, 5).map((z) => radekZapisu(ctx, z, poZmene))),
    h('a', { class: 'tl svetle plne', href: '#/zapisnik' }, dnes.length > 5 ? `Celý zápisník (další ${dnes.length - 5})` : 'Otevřít zápisník'));
  return karta;
}

// ---------- Připomínky v otevřené appce ----------
// Do telefonu je pošle server (i při zavřené appce); když je appka otevřená, ukáže je i oknem. Každou jen jednou.
const KLIC_UKAZANE = 'mycka.zapisnik.ukazane';
const ROZESTUP_MS = 50 * 1000;
let bezi = false;
let posledni = 0;
let posledniKdo = null;
const nactiUkazane = (kdo) => { try { return new Set(JSON.parse(localStorage.getItem(`${KLIC_UKAZANE}.${kdo}`)) || []); } catch { return new Set(); } };
const ulozUkazane = (kdo, s) => { try { localStorage.setItem(`${KLIC_UKAZANE}.${kdo}`, JSON.stringify([...s].slice(-300))); } catch { /* bez úložiště */ } };

export async function zkontrolujPripominky(ctx, { hned = false } = {}) {
  if (bezi || !ctx.ja || ctx.nahled || !ctx.data.zapisnik) return;
  if (!hned && posledniKdo === ctx.ja.id && Date.now() - posledni < ROZESTUP_MS) return;
  bezi = true;
  posledni = Date.now();
  posledniKdo = ctx.ja.id;
  try {
    const polozky = await ctx.data.zapisnik();
    const ukazane = nactiUkazane(ctx.ja.id);
    const k = pripominkyKUkazani(polozky, ctx.ja.id, ukazane);
    // odložené jen v tomhle telefonu (připomínka od jiného, při příchodu), kterým odklad právě vypršel
    const odlozene = [...splatne(ctx.ja.id, 'zapisnik:'), ...splatne(ctx.ja.id, 'prichod:')].map((co) => {
      const [druh, id] = co.split(':');
      const z = polozky.find((x) => x.id === id);
      if (!z || z.hotovo) { zrusOdklad(ctx.ja.id, co); return null; }
      return { z, co, druh };
    }).filter(Boolean);
    if (!k.length && !odlozene.length) return;
    await new Promise((r) => setTimeout(r, 600));
    if (document.querySelector('.zaclona')) { posledni = 0; return; }   // otevřený panel nepřebíjíme
    try { navigator.vibrate?.([200, 100, 200]); } catch { /* bez vibrací */ }
    if (k.length) {
      k.forEach((z) => ukazane.add(klicPripominky(z)));
      ulozUkazane(ctx.ja.id, ukazane);
      await ukazPripominku(ctx, k[0], k.length - 1 + odlozene.length);
    } else {
      const o = odlozene[0];
      zrusOdklad(ctx.ja.id, o.co);
      await ukazPripominku(ctx, o.z, odlozene.length - 1, { zOdkladu: o.druh });
    }
  } catch {
    /* bez signálu – zkusí se příště */
  } finally {
    bezi = false;
  }
}

/**
 * Okno připomínky: ✓ Hotovo (úkol), ⏰ Odložit (Michal 7. 12.: „Dej všude, ale chtělo by to víc možností odkladu“ –
 * 15 min až 4 h). Vlastní připomínku odklad přesune v databázi (přijde i do telefonu), cizí a připomínku při příchodu
 * odloží jen v tomhle telefonu. zOdkladu = 'zapisnik' | 'prichod', když se ukazuje odložená.
 */
async function ukazPripominku(ctx, z, dalsich, { zOdkladu = null } = {}) {
  const moje = jeMoje(ctx, z);
  const doDatabaze = moje && z.pripomenout && zOdkladu !== 'prichod';
  const akce = await panel({
    titulek: `${zOdkladu === 'prichod' ? '📍' : '⏰'} ${prvniRadek(z.text)}`,
    podtitulek: [sdilena(z) || !moje ? textOtisku(ctx, z) : null,
      zOdkladu === 'prichod' ? '⏰ Odložená připomínka z příchodu' : zOdkladu ? '⏰ Odložená připomínka' : `⏰ ${textPripominky(z.pripomenout)}`,
      dalsich ? `a ${dalsich} ${dalsich === 1 ? 'další připomínka' : dalsich < 5 ? 'další připomínky' : 'dalších připomínek'}` : null]
      .filter(Boolean).join(' · '),
    obsah: (zavrit) => h('div', { class: 'pripominka-okno' },
      zbytekTextu(z.text) ? h('p', { class: 'zapis-cely' }, zbytekTextu(z.text)) : null,
      h('div', { class: 'okno-odklad' },
        z.ukol ? h('button', { class: 'tl velke zelene plne', type: 'button', onclick: () => zavrit('hotovo') }, '✓ Hotovo') : null,
        tlacitkoOdlozit((m) => zavrit({ odlozit: m }))),
      h('div', { class: 'tlacitka', style: { marginTop: '6px' } },
        h('button', { class: 'tl text', type: 'button', onclick: () => zavrit('otevrit') }, 'Otevřít zápisník'),
        h('button', { class: 'tl text', type: 'button', onclick: () => zavrit(null) }, 'Zavřít'))),
  });
  try {
    if (akce === 'hotovo') {
      await ctx.data.zapisnikHotovo(z.id, true);
      toast('✓ Hotovo');
    } else if (akce?.odlozit) {
      const az = Date.now() + akce.odlozit * 60e3;
      if (doDatabaze) await ctx.data.ulozZapisnik({ ...z, pripomenout: new Date(az).toISOString() });
      else odloz(ctx.ja.id, `${zOdkladu === 'prichod' ? 'prichod' : 'zapisnik'}:${z.id}`, akce.odlozit);
      toast(`Připomenu v ${formatCas(az)}.`);
    }
    // odložená připomínka z příchodu: teď ji viděl – příště už nevyskočí (když ji neodložil znovu)
    if (zOdkladu === 'prichod' && !akce?.odlozit) await ctx.data.zapisnikPrichodVideno([z.id]).catch(() => {});
  } catch (e) {
    toast(e.message || 'Nepodařilo se.', 'chyba');
  }
  if (akce === 'otevrit') ctx.prejdi('/zapisnik');
  else if (akce && location.hash.startsWith('#/zapisnik')) ctx.obnov();
}


// ---------- Připomínky při příchodu (Michal 7. 12.: „Když si píchnu, vyskočí to na mě.“) ----------
// Po ťuknutí PŘÍCHOD (událost mycka:dochazka, app.js) vyskočí okno se vším, co má „📍 Při příchodu do práce“, vidím to,
// není hotové a ještě mi to nevyskočilo. Komu už vyskočilo, drží databáze (db/036) – na jiném telefonu znovu nevyskočí.
// „Připomenout i příště“ nechá položku na další PŘÍCHOD. Bez signálu se vezme kopie v telefonu a „vyskočilo“ počká ve frontě.
let poPrichoduBezi = false;

export async function pripominkyPoPrichodu(ctx) {
  if (poPrichoduBezi || !ctx.ja || ctx.nahled || !ctx.data.zapisnik || !ctx.data.zapisnikPrichodVideno) return;
  poPrichoduBezi = true;
  try {
    const k = pripominkyPriPrichodu(await ctx.data.zapisnik(), ctx.ja.id);
    if (!k.length) return;
    // jiné okno (posyp, hlášení zákazníka…) nepřebíjet – počkat, až se zavře (nejvýš 3 minuty); jinak vyskočí příště
    for (let i = 0; i < 180 && document.querySelector('.zaclona'); i++) await new Promise((r) => setTimeout(r, 1000));
    if (document.querySelector('.zaclona')) return;
    try { navigator.vibrate?.([200, 100, 200]); } catch { /* bez vibrací */ }
    const priste = new Set();
    let zmeneno = false;
    const akce = await panel({
      titulek: k.length === 1 ? '📍 Připomínka při příchodu' : `📍 Připomínky při příchodu (${k.length})`,
      obsah: (zavrit) => h('div', { class: 'prichod-okno' },
        h('ul', { class: 'seznam' }, k.map((z) => polozkaPriPrichodu(ctx, z, priste, () => { zmeneno = true; }))),
        h('div', { class: 'tlacitka' },
          h('button', { class: 'tl velke', type: 'button', onclick: () => zavrit('ok') }, 'Rozumím')),
        h('div', { class: 'tlacitka', style: { marginTop: '6px' } },
          h('button', { class: 'tl text', type: 'button', onclick: () => zavrit('otevrit') }, 'Otevřít zápisník'))),
    });
    const videno = k.map((z) => z.id).filter((id) => !priste.has(id));
    if (videno.length) {
      try { await ctx.data.zapisnikPrichodVideno(videno); } catch { /* bez oprávnění nebo chyba – vyskočí příště znovu */ }
    }
    if (akce === 'otevrit') ctx.prejdi('/zapisnik');
    else if (zmeneno || location.hash.startsWith('#/zapisnik')) ctx.obnov();
  } catch {
    /* bez signálu a bez kopie v telefonu – vyskočí příště */
  } finally {
    poPrichoduBezi = false;
  }
}

/**
 * Položka v okně při příchodu: nadpis, podrobnosti, kdo ji zadal; úkol jde rovnou odškrtnout, odložit (v tomhle
 * telefonu o 15 min až 4 h – pak vyskočí znovu) nebo nechat na příští příchod.
 */
function polozkaPriPrichodu(ctx, z, priste, poZmene) {
  const zbytek = zbytekTextu(z.text);
  const li = h('li', { class: 'prichod-polozka' });
  const znovu = h('button', { class: 'tl svetle', type: 'button', 'aria-pressed': 'false', onclick: () => {
    const nechat = !priste.has(z.id);
    if (nechat) priste.add(z.id); else priste.delete(z.id);
    znovu.setAttribute('aria-pressed', String(nechat));
    znovu.textContent = nechat ? '✓ Připomenu i příště' : 'Připomenout i příště';
  } }, 'Připomenout i příště');
  const hotovo = z.ukol ? h('button', { class: 'tl zelene', type: 'button', onclick: async () => {
    hotovo.disabled = true;
    try {
      await ctx.data.zapisnikHotovo(z.id, true);
      li.classList.add('hotovy');
      hotovo.textContent = '✓ Hotovo';
      znovu.hidden = true;
      odlozit.hidden = true;
      priste.delete(z.id);
      zrusOdklad(ctx.ja.id, `prichod:${z.id}`);
      poZmene();
    } catch (e) {
      hotovo.disabled = false;
      toast(e.message || 'Nepodařilo se.', 'chyba');
    }
  } }, '✓ Hotovo') : null;
  const odlozit = tlacitkoOdlozit((m) => {
    const az = odloz(ctx.ja.id, `prichod:${z.id}`, m);
    priste.add(z.id);   // zatím nevyřízená – „viděl“ se zapíše, až vyskočí znovu
    znovu.hidden = true;
    odlozit.replaceChildren(h('p', { class: 'tlumene' }, `⏰ Připomenu v ${formatCas(az)}.`));
  }, { trida: 'tl svetle' });
  li.append(...[
    h('b', null, prvniRadek(z.text)),
    zbytek ? h('p', { class: 'zapis-cely' }, zbytek) : null,
    otisk(ctx, z),
    h('div', { class: 'tlacitka' }, hotovo, znovu),
    odlozit].filter(Boolean));
  return li;
}


// ---------- Připomínky při odchodu (Michal 10. 12.: „přidej upozornění při odchodu z práce“) ----------
// Po ťuknutí ODCHOD a potvrzení, ještě než se odchod zapíše (dochazka.js), vyskočí okno se vším, co má „🚪 Při odchodu
// z práce“, vidím to, není hotové a ještě mi to při odchodu nevyskočilo. Komu už vyskočilo, drží databáze (db/040).
// „Zpět – ještě neodcházím“ odchod nezapíše a položky nechá na příští ODCHOD; „Připomenout i příště“ nechá položku na
// další odchod. Odchod to nikdy nezablokuje: bez signálu se vezme kopie v telefonu, bez ní nebo při chybě se odchod
// zapíše bez okna.
let predOdchodemBezi = false;

/** Vrací true = zapsat odchod, false = ještě neodchází (Zpět). */
export async function pripominkyPredOdchodem(ctx) {
  if (predOdchodemBezi || !ctx.ja || ctx.nahled || !ctx.data.zapisnik || !ctx.data.zapisnikOdchodVideno) return true;
  predOdchodemBezi = true;
  try {
    let k;
    try { k = pripominkyPriOdchodu(await ctx.data.zapisnik(), ctx.ja.id); } catch { return true; }
    if (!k.length) return true;
    try { navigator.vibrate?.([200, 100, 200]); } catch { /* bez vibrací */ }
    const priste = new Set();
    let zmeneno = false;
    const akce = await panel({
      titulek: k.length === 1 ? '🚪 Než odejdeš' : `🚪 Než odejdeš (${k.length})`,
      podtitulek: k.length === 1 ? 'Připomínka při odchodu z práce' : 'Připomínky při odchodu z práce',
      obsah: (zavrit) => h('div', { class: 'prichod-okno' },
        h('ul', { class: 'seznam' }, k.map((z) => polozkaPriOdchodu(ctx, z, priste, () => { zmeneno = true; }))),
        h('div', { class: 'tlacitka' },
          h('button', { class: 'tl velke', type: 'button', onclick: () => zavrit('odejit') }, 'Odejít')),
        h('div', { class: 'tlacitka', style: { marginTop: '6px' } },
          h('button', { class: 'tl text', type: 'button', onclick: () => zavrit(null) }, 'Zpět – ještě neodcházím'))),
    });
    if (akce !== 'odejit') {
      if (zmeneno) ctx.obnov();
      return false;
    }
    const videno = k.map((z) => z.id).filter((id) => !priste.has(id));
    if (videno.length) {
      try { await ctx.data.zapisnikOdchodVideno(videno); } catch { /* bez oprávnění nebo chyba – vyskočí příště znovu */ }
    }
    return true;
  } catch {
    return true;   // připomínky nesmí zablokovat odchod
  } finally {
    predOdchodemBezi = false;
  }
}

/** Položka v okně při odchodu: nadpis, podrobnosti, kdo ji zadal; úkol jde rovnou odškrtnout, nebo nechat na příští odchod. */
function polozkaPriOdchodu(ctx, z, priste, poZmene) {
  const zbytek = zbytekTextu(z.text);
  const li = h('li', { class: 'prichod-polozka' });
  const znovu = h('button', { class: 'tl svetle', type: 'button', 'aria-pressed': 'false', onclick: () => {
    const nechat = !priste.has(z.id);
    if (nechat) priste.add(z.id); else priste.delete(z.id);
    znovu.setAttribute('aria-pressed', String(nechat));
    znovu.textContent = nechat ? '✓ Připomenu i příště' : 'Připomenout i příště';
  } }, 'Připomenout i příště');
  const hotovo = z.ukol ? h('button', { class: 'tl zelene', type: 'button', onclick: async () => {
    hotovo.disabled = true;
    try {
      await ctx.data.zapisnikHotovo(z.id, true);
      li.classList.add('hotovy');
      hotovo.textContent = '✓ Hotovo';
      znovu.hidden = true;
      priste.delete(z.id);
      poZmene();
    } catch (e) {
      hotovo.disabled = false;
      toast(e.message || 'Nepodařilo se.', 'chyba');
    }
  } }, '✓ Hotovo') : null;
  li.append(...[
    h('b', null, prvniRadek(z.text)),
    zbytek ? h('p', { class: 'zapis-cely' }, zbytek) : null,
    otisk(ctx, z),
    h('div', { class: 'tlacitka' }, hotovo, znovu)].filter(Boolean));
  return li;
}
