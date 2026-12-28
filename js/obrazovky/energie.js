// Voda a energie (Michal 12. 12.): 💧 vodoměr – stav zapíše kdokoli z týmu, appka spočítá spotřebu;
// 🧾 vyúčtování energií od pronajímatele (jen správce) – faktury z e-mailu (skript Gmailu → funkce vyuctovani)
// nebo nahrané PDF, kontrola vody proti vodoměru a náklady na motohodinu.
// Elektroměr zatím ne (Michal: „v odečtech vynech elektriku zatím“).
// Hlídání vody (Michal 12. 12.: „Někde se nám ztrácí voda, potřebuji to monitorovat co nejlépe a vidět nejasnosti.“):
// na záložce Vodoměr denní odečet, ❓ nejasnosti (co nesedí), 🔍 test úniku a ⚖️ kam teče voda – kolik jde na mytí
// (litry na motohodinu) a kolik mimo mytí. Hlídač to samé hlásí do telefonu (db/044).
// 📈 Rozbor (jen správce, Michal 12. 12.): vývoj spotřeby a cen za jednotku spolu s provozem (motohodiny, auta z kamer,
// tržby) a nestandardní výkyvy, ať jde odhalit únik. Výkyvy hlásí i databáze hlídači (db/043) – oznámení do telefonu.
import { h, panel, potvrd, toast, prazdne, nahrad, vyber } from '../ui.js';
import { hlavicka, obrazovka, pruhUkazky, nahledFotek } from './spolecne.js';
import { fotoMeridla } from './foto_meridla.js';
import { odskrtniOdecet } from './odecty.js';
import { zimaPodlePocasi } from '../zima.js';
import { bezPrekryvu, krokPopisku, uOkraje } from '../grafy.js';
import {
  radaVodomeru, kontrolaVodomeru, neobvyklyVodomer, vodaPoMesicich, rozborVyuctovani, nazevMesice, formatKc, formatDatum, formatCas,
  dnesISO, pridejDny, prehledEnergii, vykyvyEnergii, intervalyVodomeru, trzbaPodlePocitadel, median,
  bilanceVody, udalostiVody, testUniku, zaverTestu, rozdilDni, VODA,
} from '../logika.js';

const cz = (x, des = 2) => (x == null ? '–' : new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: des }).format(x));
const ZDROJ = { email: 'z e-mailu', notion: 'z Notionu', rucne: 'ručně' };

export async function obrazovkaEnergie(ctx, zalozka = null) {
  const tab = ctx.spravce && ['vyuctovani', 'rozbor'].includes(zalozka) ? zalozka : 'vodomer';
  const vodomer = await ctx.data.vodomer();
  const obsah = tab === 'vyuctovani' ? await prehledVyuctovani(ctx, vodomer) : tab === 'rozbor' ? await rozborEnergii(ctx, vodomer) : await obrazovkaVody(ctx, vodomer);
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
/** Číslo z políčka: „1 234,567“ → 1234.567 (null = prázdné, NaN = nesmysl). */
const cisloZPole = (v) => {
  const t = String(v ?? '').replace(/\s/g, '').replace(',', '.');
  return t === '' ? null : Number(t);
};

/**
 * Zápis stavu vodoměru. kompaktni = karta na úvodu (jen stav, den je dnes). Zapisovat se má každý den ráno – appka
 * z toho pozná únik (bilance vody, db/044).
 */
export function formularVodomeru(ctx, odecty, { kompaktni = false } = {}) {
  const rada = radaVodomeru(odecty);
  const posledni = rada[rada.length - 1] || null;
  const stav = h('input', {
    class: 'vstup velky', type: 'text', inputmode: 'decimal', autocomplete: 'off',
    placeholder: posledni ? `naposledy ${cz(posledni.stav, 3)}` : 'stav v m³', 'aria-label': 'Stav vodoměru v m³',
  });
  const datum = h('input', { class: 'vstup', type: 'date', value: ctx.dnes, max: ctx.dnes, 'aria-label': 'Den odečtu' });
  const poznamka = h('input', { class: 'vstup', placeholder: 'Poznámka (nepovinné)', maxlength: '300', 'aria-label': 'Poznámka' });
  const zprava = h('div', { class: 'napoveda', 'aria-live': 'polite' });
  const foto = fotoMeridla(ctx, { druh: 'voda', vstup: stav, rada, den: () => (kompaktni ? ctx.dnes : datum.value) || ctx.dnes, poDatu: kompaktni ? null : (d) => { datum.value = d; } });
  const tl = h('button', { class: 'tl plne velke', type: 'button' }, '💧 Zapsat stav');
  tl.onclick = async () => {
    const hodnota = cisloZPole(stav.value);
    const den = (kompaktni ? ctx.dnes : datum.value) || ctx.dnes;
    if (hodnota == null || Number.isNaN(hodnota)) { stav.classList.add('chyba'); nahrad(zprava, h('span', { class: 'chyba-text' }, 'Napiš stav vodoměru (čísla).')); return; }
    const chybaStavu = kontrolaVodomeru(odecty, den, hodnota);
    if (chybaStavu) { nahrad(zprava, h('span', { class: 'chyba-text' }, chybaStavu)); return; }
    const pozor = neobvyklyVodomer(odecty, den, hodnota);
    if (pozor && !await potvrd('Opravdu tolik?', pozor, { ano: 'Zapsat i tak' })) return;
    if (odecty.some((o) => o.datum === den)
      && !await potvrd('Přepsat odečet?', `Na ${formatDatum(den, true)} už je zapsaný stav – nahradit ho?`, { ano: 'Přepsat' })) return;
    tl.disabled = true;
    try {
      const fotky = await foto.nahraj();
      const v = await ctx.data.ulozVodomer({ datum: den, stav: hodnota, poznamka: kompaktni ? null : poznamka.value.trim() || null, fotky });
      await odskrtniOdecet(ctx, 'voda', den);
      toast(v?.vFronte ? 'Zapsáno – odešle se, až bude signál.' : 'Stav vodoměru zapsán 💧');
      ctx.obnov();
    } catch (e) { tl.disabled = false; ctx.chyba(e); }
  };
  const odPosledniho = posledni
    ? `Naposledy ${cz(posledni.stav, 3)} m³ · ${posledni.datum === ctx.dnes ? 'dnes' : formatDatum(posledni.datum, true)}${posledni.zapsal ? ` · ${ctx.jmeno(posledni.zapsal)}` : ''}` : null;
  const stitek = 'Stav v m³ – černá čísla, za čárku červená (litry), jdou-li přečíst';
  if (kompaktni) {
    return h('section', { class: 'karta vodomer-dnes' },
      h('h2', null, '💧 Zapiš stav vodoměru'),
      h('p', { class: 'popis' }, odPosledniho ? `${odPosledniho}. ` : '', 'Každý den ráno – appka z toho pozná, jestli někde neteče voda.'),
      h('div', { class: 'pole' }, h('div', { class: 'label' }, stitek), stav),
      foto.uzel,
      zprava,
      tl);
  }
  return h('section', { class: 'karta' },
    h('h2', null, '💧 Stav vodoměru'),
    odPosledniho ? h('p', { class: 'popis', style: { marginTop: 0 } }, odPosledniho) : null,
    h('div', { class: 'pole' }, h('div', { class: 'label' }, stitek), stav),
    foto.uzel,
    h('div', { class: 'dve-pole' }, h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Den'), datum), h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Poznámka'), poznamka)),
    zprava,
    tl,
    h('p', { class: 'napoveda' }, 'Zapisuj každý den ráno při příchodu, ať jsou odečty po 24 hodinách. Robot večer přečte motohodiny a appka spočítá, kolik vody šlo na mytí a kolik jinam.'));
}

/** Záložka Vodoměr: zápis, nejasnosti, test úniku, kam teče voda, spotřeba po měsících a odečty. */
async function obrazovkaVody(ctx, vodomer) {
  const [odecty, testy, nav, zaznamy, ukoly, vyuctovani, zima] = await Promise.all([
    ctx.data.odecty({ od: pridejDny(ctx.dnes, -400) }).catch(() => []),
    ctx.data.testyUniku ? ctx.data.testyUniku().catch(() => []) : [],
    ctx.data.navstevnost ? ctx.data.navstevnost().catch(() => null) : null,
    ctx.data.zaznamy ? ctx.data.zaznamy({ limit: 400 }).catch(() => []) : [],
    ctx.data.ukoly ? ctx.data.ukoly({ vsechny: true }).catch(() => []) : [],
    ctx.spravce ? ctx.data.vyuctovani().catch(() => []) : null,
    zimaPodlePocasi(ctx).catch(() => null),
  ]);
  const bilance = bilanceVody({ vodomer, odecty, nav, udalosti: udalostiVody({ zaznamy, ukoly }), testy, vyuctovani, dnes: ctx.dnes });
  const pise = !ctx.nahled && !ctx.brigada;
  const rada = radaVodomeru(vodomer);
  const mesice = vodaPoMesicich(vodomer).slice(0, 12);
  const historie = [...rada].reverse();

  const radek = (o) => {
    const obsahRadku = [
      h('div', { class: 'hlavni' },
        h('div', { class: 'nazev' }, `${cz(o.stav, 3)} m³`, h('span', { class: 'vodomer-den' }, formatDatum(o.datum, true))),
        h('div', { class: 'vedlejsi' }, [
          o.spotreba != null ? `+${cz(o.spotreba, 2)} m³ za ${o.dni} ${o.dni === 1 ? 'den' : o.dni < 5 ? 'dny' : 'dní'}` : 'první odečet',
          o.zaDen != null && o.dni > 1 ? `${cz(o.zaDen, 1)} m³/den` : null,
          o.zapsal ? ctx.jmeno(o.zapsal) : o.notion_id ? 'z Notionu' : null,
          o.vFronte ? 'čeká na signál' : null, o.fotky?.length ? '📷 foto' : null, o.poznamka].filter(Boolean).join(' · '))),
    ];
    return ctx.spravce
      ? h('li', null, h('button', { class: 'radek radek-tl', type: 'button', onclick: () => detailOdectu(ctx, o) }, ...obsahRadku))
      : h('li', { class: 'radek' }, ...obsahRadku);
  };

  return h('div', null,
    pise ? formularVodomeru(ctx, vodomer) : null,
    kartaNejasnosti(bilance),
    kartaTestuUniku(ctx, bilance, { pise, zima: zima?.zima, rada }),
    kartaBilance(ctx, bilance),
    mesice.length ? h('section', { class: 'karta' },
      h('h2', null, '📅 Spotřeba po měsících'),
      h('ul', { class: 'seznam' }, mesice.map((m) => h('li', { class: 'radek' },
        h('div', { class: 'hlavni' }, h('div', { class: 'nazev' }, nazevMesice(m.mesic))),
        h('b', null, `${cz(m.m3, 1)} m³`)))),
      h('p', { class: 'napoveda' }, 'Mezi odečty appka počítá rovnoměrně.')) : null,
    h('section', { class: 'karta' },
      h('h2', null, '📋 Odečty', h('span', { class: 'pocet' }, String(historie.length))),
      historie.length ? h('ul', { class: 'seznam' }, historie.slice(0, 60).map(radek)) : prazdne('💧', 'Zatím žádný odečet.')),
    h('p', { class: 'napoveda' }, '⚡ Elektroměr zatím v appce není.'));
}

/** ❓ Nejasnosti: co ve vodě nesedí (bilanceVody), nejvážnější první. */
function kartaNejasnosti(bilance) {
  const n = bilance.nejasnosti;
  const vazne = n.filter((x) => x.uroven !== 'info').length;
  return h('section', { class: `karta vykyvy ${vazne ? 'pozor' : ''}` },
    h('h2', null, '❓ Nejasnosti', n.length ? h('span', { class: 'pocet' }, String(n.length)) : null),
    n.length ? h('ul', { class: 'seznam-vykyvu' }, n.map((x) => h('li', { class: `vykyv ${x.uroven}` },
      h('div', { class: 'vykyv-nazev' }, h('span', { 'aria-hidden': 'true' }, `${IKONY_UROVNE[x.uroven]} ${x.ikona} `), x.nazev),
      h('div', { class: 'vedlejsi' }, x.text))))
      : h('p', { class: 'popis' }, '✅ Všechno sedí: voda odpovídá provozu a odečty jsou čerstvé.'),
    h('details', { class: 'jak-hlidam' }, h('summary', null, 'Jak vodu hlídám'),
      h('ul', null,
        h('li', null, 'Každý den ráno stav vodoměru, večer robot přečte motohodiny boxů.'),
        h('li', null, 'Z odečtů appka spočítá, kolik vody jde na mytí (litry na motohodinu) a kolik teče mimo mytí (m³ za den) – zimní provoz, osmóza, změkčovač, WC, nebo únik.'),
        h('li', null, `Do telefonu správci: voda bez provozu; den s o ${VODA.navicM3} m³ a ${Math.round(VODA.navicPodil * 100)} % víc vody, než odpovídá motohodinám; posledních 7 dní o ${VODA.tydenNavicM3} m³ a ${Math.round(VODA.tydenNavicPodil * 100)} % víc; test úniku, kde teče aspoň ${VODA.testLh} l za hodinu.`),
        h('li', null, 'Správce vidí i fakturu pronajímatele proti vodoměru – jestli platí za vodu, kterou jeho vodoměr neviděl.'))));
}

const VERDIKT = {
  tece: (t) => `🚨 Teče ${cz(t.lh, 0)} l za hodinu (≈ ${cz(t.m3Den, 1)} m³ za den)`,
  netece: () => '✅ Nic neteklo',
  kratky: () => '⏱️ Nic neteklo, ale test byl krátký',
  neplatny: () => '🚗 Neplatí – během testu někdo myl',
};

/** 🔍 Test úniku: stav na začátku a na konci, mezitím nic nejede → kolik teče za hodinu. Kroky = zavírat části rozvodu. */
function kartaTestuUniku(ctx, bilance, { pise = true, zima = false, rada = [] } = {}) {
  const testy = bilance.testy;
  const bezi = testy.find((t) => t.verdikt === 'bezi') || null;
  const hotove = testy.filter((t) => t.verdikt !== 'bezi').slice(0, 10);
  const karta = h('section', { class: 'karta test-uniku', id: 'test-uniku' });
  const kamery = h('p', { class: 'popis test-kamery' }, '📹 Zjišťuji z kamer, jestli někdo myje…');
  const videlAuta = new Set();
  const nactiKamery = async () => {
    try {
      const s_ = await ctx.data.provoz();
      if (!s_?.boxy?.length) { kamery.textContent = '📹 Kamery teď nejdou načíst – zkontroluj boxy sám.'; return; }
      const auta = s_.boxy.map((b, i) => (b.stav === 'auto' ? i + 1 : null)).filter(Boolean);
      auta.forEach((b) => videlAuta.add(b));
      kamery.className = `popis test-kamery ${auta.length ? 'pozor' : 'ok'}`;
      kamery.textContent = auta.length ? `📹 Teď je auto v boxu ${auta.join(', ')} – během testu nesmí nikdo mýt.` : '📹 Teď v boxech nikdo ✅';
    } catch { kamery.textContent = '📹 Kamery teď nejdou načíst – zkontroluj boxy sám.'; }
  };
  const hlidej = (fn, ms) => {
    fn();
    const id = setInterval(() => { if (!karta.isConnected) { clearInterval(id); return; } if (document.visibilityState === 'visible') fn(); }, ms);
  };

  const stav = h('input', { class: 'vstup velky', type: 'text', inputmode: 'decimal', autocomplete: 'off', 'aria-label': 'Stav vodoměru v m³ i s litry' });
  const poznamka = h('input', { class: 'vstup', maxlength: '300', 'aria-label': 'Co je zavřené nebo vypnuté' });
  const foto = pise ? fotoMeridla(ctx, { druh: 'voda', vstup: stav, vcetneDne: true, rada: bezi ? [...rada, { datum: ctx.dnes, stav: Number(bezi.stav_zacatek) }] : rada }) : null;
  const zprava = h('div', { class: 'napoveda', 'aria-live': 'polite' });
  const chybaText = (t) => nahrad(zprava, h('span', { class: 'chyba-text' }, t));

  const vysledek = (t) => h('li', { class: `radek test ${t.verdikt}` },
    h('div', { class: 'hlavni' },
      h('div', { class: 'nazev' }, VERDIKT[t.verdikt]?.(t) || ''),
      h('div', { class: 'vedlejsi' }, [
        `${formatDatum(dnesISO(new Date(t.zacatek)))} ${formatCas(t.zacatek)}–${formatCas(t.konec)}`,
        `${cz(t.minut, 0)} min`, `${cz(t.litru, 1)} l`, t.poznamka, t.ukoncil || t.zapsal ? ctx.jmeno(t.ukoncil || t.zapsal) : null, t.vFronte ? 'čeká na signál' : null,
      ].filter(Boolean).join(' · '))));

  const z = zaverTestu(hotove);
  const historie = hotove.length ? h('div', null,
    z ? h('p', { class: `pruh ${z.co === 'tepla' ? 'varovani' : 'info'}` }, z.co === 'tepla'
      ? `🔥 Se zavřenou odbočkou do kotelny průtok přestal: utíká teplá voda, ${cz(z.lh, 0)} l za hodinu, tedy asi ${cz(z.m3Mesic, 0)} m³ za měsíc. Zkontroluj pojistný ventil u bojleru, ventily boxů a trubku v zemi.`
      : `💧 Teče i se zavřenou odbočkou do kotelny (${cz(z.lh, 0)} l za hodinu), teplá voda to není. Zavírej dál studenou: osmóza, změkčovač, zimní provoz, WC.`) : null,
    h('h3', { class: 'podnadpis' }, 'Poslední testy'), h('ul', { class: 'seznam' }, hotove.map(vysledek))) : null;

  if (bezi) {
    const minuty = h('b');
    hlidej(() => { minuty.textContent = `${Math.max(0, Math.round((Date.now() - Date.parse(bezi.zacatek)) / 60000))} min`; }, 20000);
    hlidej(nactiKamery, 30000);
    poznamka.value = bezi.poznamka || '';
    poznamka.placeholder = 'Co je zavřené / vypnuté (nepovinné)';
    stav.placeholder = `začátek ${cz(bezi.stav_zacatek, 3)}`;
    const myl = vyber([['ne', '✅ Nikdo nemyl'], ['ano', '🚗 Někdo myl']], { jednaJedina: true });
    const tl = h('button', { class: 'tl plne velke', type: 'button' }, '⏹️ Ukončit test');
    tl.onclick = async () => {
      const hodnota = cisloZPole(stav.value);
      if (hodnota == null || Number.isNaN(hodnota)) { stav.classList.add('chyba'); chybaText('Napiš stav vodoměru i s červenými čísly.'); return; }
      if (hodnota < Number(bezi.stav_zacatek)) { chybaText(`Je to míň než na začátku (${cz(bezi.stav_zacatek, 3)}). Zkontroluj číslo.`); return; }
      const volba = myl.hodnoty()[0];
      if (!volba) { chybaText('Vyber, jestli během testu někdo myl.'); return; }
      const konec = new Date(Math.max(Date.now(), Date.parse(bezi.zacatek) + 60000)).toISOString();
      if (volba === 'ne' && videlAuta.size && !await potvrd('Opravdu nikdo nemyl?', `Kamery během testu viděly auto v boxu ${[...videlAuta].join(', ')}.`, { ano: 'Nikdo nemyl' })) return;
      tl.disabled = true;
      try {
        const t = { id: bezi.id, zacatek: bezi.zacatek, stav_zacatek: Number(bezi.stav_zacatek), konec, stav_konec: hodnota, boxy_staly: volba === 'ne', poznamka: poznamka.value.trim() || null };
        await ctx.data.ulozTestUniku(t);
        const v = testUniku(t);
        toast(v.verdikt === 'tece' ? `Teče ${cz(v.lh, 0)} l za hodinu – zavři další část a pokračuj dalším krokem.` : v.verdikt === 'neplatny' ? 'Test neplatí – někdo myl.' : 'Nic neteklo ✅', v.verdikt === 'tece' ? 'chyba' : undefined);
        ctx.obnov();
      } catch (e) { tl.disabled = false; ctx.chyba(e); }
    };
    const zrusit = h('button', { class: 'tl text', type: 'button' }, 'Zrušit test');
    zrusit.onclick = async () => {
      if (!await potvrd('Zrušit test?', 'Rozběhnutý test se smaže.', { ano: 'Zrušit test' })) return;
      try { await ctx.data.smazTestUniku(bezi.id); ctx.obnov(); } catch (e) { ctx.chyba(e); }
    };
    nahrad(karta,
      h('h2', null, '🔍 Test úniku běží'),
      h('p', { class: 'test-bezi' }, `Od ${formatCas(bezi.zacatek)} (`, minuty, `) · začátek ${cz(bezi.stav_zacatek, 3)} m³${bezi.zapsal ? ` · ${ctx.jmeno(bezi.zapsal)}` : ''}`),
      kamery,
      h('p', { class: 'napoveda' }, 'Aspoň 15 minut nic nepouštěj (mytí, hadice, WC). Pak zapiš stav i s červenými čísly.'),
      pise ? [
        h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Stav teď (m³ i s litry)'), stav), foto.uzel,
        h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Během testu'), myl.uzel),
        h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Co bylo zavřené / vypnuté'), poznamka),
        zprava, tl, zrusit] : null,
      historie);
    return karta;
  }

  const tl = h('button', { class: 'tl plne velke', type: 'button' }, '▶️ Začít test');
  tl.onclick = async () => {
    const hodnota = cisloZPole(stav.value);
    if (hodnota == null || Number.isNaN(hodnota)) { stav.classList.add('chyba'); chybaText('Napiš stav vodoměru i s červenými čísly (litry).'); return; }
    tl.disabled = true;
    try {
      await ctx.data.ulozTestUniku({ zacatek: new Date().toISOString(), stav_zacatek: hodnota, poznamka: poznamka.value.trim() || null });
      toast('Test běží – aspoň 15 minut nic nepouštěj.');
      ctx.obnov();
    } catch (e) { tl.disabled = false; ctx.chyba(e); }
  };
  stav.placeholder = 'např. 1234,567';
  poznamka.placeholder = 'Co je zavřené / vypnuté (nepovinné)';
  const zavrene = vyber([['všechno otevřené', 'Nic, všechno otevřené'], ['odbočka do kotelny (teplá voda)', 'Do kotelny (teplá)'], ['osmóza', 'Osmóza'], ['změkčovač', 'Změkčovač'], ['zimní provoz', 'Zimní provoz'], ['boxy', 'Boxy'], ['WC', 'WC']]);
  zavrene.uzel.addEventListener('change', () => { poznamka.value = zavrene.hodnoty().join(', '); });
  const posledniTece = hotove[0]?.verdikt === 'tece' ? hotove[0] : null;
  const dalsiKrok = posledniTece && pise ? h('button', { class: 'tl svetle', type: 'button', onclick: () => {
    stav.value = String(posledniTece.stav_konec).replace('.', ',');
    poznamka.placeholder = 'Co teď zavřeš? (např. přívod do osmózy)';
    poznamka.focus();
  } }, '➡️ Další krok: navázat na poslední test') : null;
  nahrad(karta,
    h('h2', null, '🔍 Test úniku'),
    h('p', { class: 'popis' }, 'Když nikdo nemyje, nesmí se vodoměr ani pohnout. Zapiš stav i s červenými čísly (litry), aspoň 15 minut nic nepouštěj a zapiš ho znovu. ',
      'Když teče, zavírej postupně části rozvodu (odbočka do kotelny, osmóza, změkčovač, zimní provoz, boxy, WC) a měř znovu – kde průtok přestane, tam je únik.'),
    h('p', { class: 'napoveda' }, '👀 Rychlá kontrola: točí se na vodoměru hvězdička (trojúhelníček), i když nic nejede? Pak někde teče.'),
    h('p', { class: 'napoveda' }, '🔥 Podezření na teplou vodu: první test nech všechno otevřené, u druhého zavři odbočku studené do kotelny. Když průtok přestane, utíká teplá (i trubka v zemi).'),
    zima ? h('p', { class: 'pruh-varovani' }, '❄️ Mrzne – jestli běží zimní provoz (proplachování proti zamrznutí), teče voda i bez mytí. Na test ho vypni, nebo to poznamenej.') : null,
    pise ? [
      h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Stav teď (m³ i s litry)'), stav), foto.uzel,
      h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Co je zavřené / vypnuté'), zavrene.uzel, poznamka),
      zprava, h('div', { class: 'tlacitka' }, tl, dalsiKrok)] : null,
    historie);
  return karta;
}

/** ⚖️ Kam teče voda: model (mytí na motohodinu, voda mimo mytí), graf po intervalech a tabulka s událostmi ze servisu. */
function kartaBilance(ctx, bilance) {
  const { intervaly, model, tyden } = bilance;
  const posledni = intervaly.slice(-30);
  const cisla = model.spolehlive ? h('div', { class: 'bilance-cisla' },
    h('div', null, h('b', null, `${cz(model.naMth * 1000, 0)} l`), h('span', null, 'na motohodinu mytí')),
    h('div', { class: model.zaklad > VODA.mimoMytiDen ? 'pozor' : '' },
      h('b', null, `${cz(Math.max(0, model.zaklad), 1)} m³`), h('span', null, `za den mimo mytí (${cz(Math.max(0, model.zaklad) * 1000 / 24, 0)} l/h)`)))
    : h('p', { class: 'popis' }, `Na rozdělení vody na mytí a zbytek potřebuju aspoň ${VODA.minIntervalu} odečtů za ${VODA.minDni} dní se změřenými motohodinami (teď ${model.n}). Zapisuj vodoměr každý den ráno.`);
  const tydenText = tyden?.ocekavano != null
    ? h('p', { class: `popis ${tyden.vykyv ? 'chyba-text' : ''}` }, `Posledních ${tyden.dni} dní: ${cz(tyden.m3, 1)} m³, podle provozu ${cz(tyden.ocekavano, 1)} m³ `,
      `(${tyden.navic >= 0 ? '+' : '−'}${cz(Math.abs(tyden.navic), 1)} m³).`) : null;
  // Voda mimo mytí výrazně nad obvyklou (medián intervalů + aspoň 1 m³ a o polovinu) – únik nebo zimní provoz
  const obvykleMimo = median(intervaly.map((x) => x.mimoMyti));
  const mimoVysoko = (x) => x != null && obvykleMimo != null && x - obvykleMimo > Math.max(1, 0.5 * Math.max(obvykleMimo, 0));
  const radky = [...posledni].reverse().flatMap((iv) => {
    const tr = h('tr', { class: iv.vykyv ? iv.vykyv.uroven : '' },
      h('td', null, `${formatDatum(iv.od)}–${formatDatum(iv.do)}`, iv.dni > 1 ? h('small', { class: 'jednotka' }, `${iv.dni} ${iv.dni < 5 ? 'dny' : 'dní'}, ${cz(iv.zaDen, 1)} m³/den`) : null),
      h('td', null, cz(iv.m3, 1)),
      h('td', null, iv.mth == null ? '–' : cz(iv.mth, 0)),
      h('td', null, iv.lNaMth == null ? '–' : cz(iv.lNaMth, 0)),
      h('td', { class: mimoVysoko(iv.mimoMyti) ? 'oranzova' : '' }, iv.mimoMyti == null ? '–' : cz(Math.max(0, iv.mimoMyti), 1)),
      h('td', { class: iv.vykyv ? iv.vykyv.uroven : '' }, iv.navic == null ? '–' : `${iv.navic >= 0 ? '+' : '−'}${cz(Math.abs(iv.navic), 1)}`));
    const ukazat = iv.udalosti.slice(0, 8);
    const udalosti = iv.udalosti.length ? h('tr', { class: 'udalosti-radek' }, h('td', { colspan: '6' },
      ukazat.map((u) => h('span', { class: 'udalost' }, `${u.druh === 'zavada' ? '⚠️' : '🔧'} ${formatDatum(u.datum)} ${u.text}${u.pocet > 1 ? ` (${u.pocet}×)` : ''}`)),
      iv.udalosti.length > ukazat.length ? h('span', { class: 'udalost' }, `+ ${iv.udalosti.length - ukazat.length} dalších`) : null)) : null;
    return [tr, udalosti];
  });
  return h('section', { class: 'karta' },
    h('h2', null, '⚖️ Kam teče voda'),
    cisla,
    tydenText,
    posledni.length ? h('div', { class: 'graf-obal' }, grafVody(posledni, model)) : null,
    posledni.length ? h('p', { class: 'graf-legenda' }, model.spolehlive
      ? [h('span', { class: 'leg-myti' }, '■'), ' mytí ', h('span', { class: 'leg-mimo' }, '■'), ' mimo mytí ', h('span', { class: 'leg-celkem' }, '■'), ' bez motohodin · m³ za den']
      : [h('span', { class: 'leg-celkem' }, '■'), ' m³ za den (mytí a zbytek zatím nejdou oddělit)']) : null,
    posledni.length ? h('div', { class: 'tabulka-posuv' }, h('table', { class: 'tabulka-energii tabulka-vody' },
      h('thead', null, h('tr', null, ['Odečty', 'm³', 'mth', 'l/mth', 'mimo/den', 'navíc'].map((x) => h('th', null, x)))),
      h('tbody', null, radky))) : prazdne('💧', 'Na bilanci jsou potřeba aspoň dva odečty.'),
    posledni.length ? h('p', { class: 'napoveda' }, 'Mimo mytí = m³ za den, které nevysvětlí motohodiny. Navíc = proti tomu, co by podle předchozích dní odpovídalo provozu. 🔧 servis, ⚠️ závada k vodě v té době.') : null);
}

/** Graf vody po intervalech (m³ za den): spodek mytí, vršek mimo mytí; bez motohodin šedě. */
function grafVody(intervaly, model) {
  const W = 340; const V = 188; const L = 34; const P = 6; const T = 14; const D = 30;
  const body = intervaly.map((iv) => {
    const celkem = Math.max(0, iv.zaDen || 0);
    const mimo = model.spolehlive && iv.mimoMyti != null ? Math.min(Math.max(iv.mimoMyti, 0), celkem) : null;
    return { iv, celkem, mimo, myti: mimo != null ? celkem - mimo : null };
  });
  const max = Math.max(...body.map((b) => b.celkem), 0.1);
  const krok = krokOsy(max * 1.1);
  const strop = Math.ceil((max * 1.1) / krok) * krok || krok;
  const sirka = (W - L - P) / body.length;
  const y = (v) => T + (V - T - D) * (1 - v / strop);
  const krokDni = krokPopisku(body.map((b) => formatDatum(b.iv.do)), sirka, 8);
  const popsat = (i) => (body.length - 1 - i) % krokDni === 0;
  const cary = [];
  for (let v = 0; v <= strop + 1e-9; v += krok) {
    cary.push(s('line', { x1: L, x2: W - P, y1: y(v), y2: y(v), class: 'mrizka' }), s('text', { x: L - 5, y: y(v) + 4.2, 'text-anchor': 'end' }, cisloKratce(v, 1)));
  }
  return s('svg', { viewBox: `0 0 ${W} ${V}`, class: 'graf-energie graf-vody', role: 'img', 'aria-label': 'Voda za den po odečtech: mytí a mimo mytí' },
    cary,
    body.map((b, i) => {
      const x = L + sirka * i + sirka * 0.14;
      const w = Math.max(1, sirka * 0.72);
      const stred = L + sirka * i + sirka / 2;
      const titulek = `${formatDatum(b.iv.od)}–${formatDatum(b.iv.do)}: ${cz(b.celkem, 1)} m³ za den${b.mimo != null ? `, mimo mytí ${cz(b.mimo, 1)}` : ''}`;
      const sloupce = b.mimo != null
        ? [s('rect', { x, y: y(b.myti), width: w, height: Math.max(0, y(0) - y(b.myti)), class: 'sloupec myti' }),
          s('rect', { x, y: y(b.celkem), width: w, height: Math.max(0, y(b.myti) - y(b.celkem)), class: `sloupec mimo ${b.iv.vykyv?.uroven || ''}` })]
        : [s('rect', { x, y: y(b.celkem), width: w, height: Math.max(0.5, y(0) - y(b.celkem)), class: `sloupec celkem ${b.iv.vykyv?.uroven || ''}` })];
      return s('g', {}, s('title', {}, titulek), sloupce,
        popsat(i) ? s('text', { x: uOkraje(stred, formatDatum(b.iv.do), W), y: V - 11, 'text-anchor': 'middle' }, formatDatum(b.iv.do)) : null);
    }));
}

async function detailOdectu(ctx, o) {
  const akce = await panel({
    titulek: `💧 ${cz(o.stav)} m³`,
    podtitulek: `${formatDatum(o.datum, true)}${o.zapsal ? ` · zapsal ${ctx.jmeno(o.zapsal)} ${formatDatum(dnesISO(new Date(o.zapsano)))} ${formatCas(o.zapsano)}` : ''}`,
    obsah: (zavrit) => h('div', null,
      o.poznamka ? h('p', { class: 'poznamka-dilu' }, o.poznamka) : null,
      o.fotky?.length ? nahledFotek(ctx, o.fotky, 'Fotka vodoměru') : null,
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
  ctx.data.fakturyStav().then((s) => {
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
      if (['zapsano', 'aktualizovano', 'doplneno'].includes(x.stav)) {
        toast(`Faktura ${x.cislo} za ${nazevMesice(x.obdobi)} ${x.stav === 'zapsano' ? 'zapsána' : 'aktualizována'} ✓`);
        ctx.obnov();
      } else if (x.stav === 'preskoceno') toast('Tohle není faktura – nic se nezapsalo.', 'chyba');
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
    h('a', { class: 'vykyvy-odkaz', href: '#/naklady/spotreba' }, '🔬 Kam spotřeba jde podle zařízení a srovnání s trhem →'),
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
  const W = 340; const V = 216; const L = 50; const P = 6; const T = 20; const D = 32;
  const hodnoty = body.map((b) => b.hodnota).filter((x) => x != null);
  if (!hodnoty.length) return h('p', { class: 'vedlejsi' }, 'Pro tenhle ukazatel zatím nejsou data.');
  const krok = krokOsy(Math.max(...hodnoty, obvykle || 0) * 1.1);
  const strop = Math.ceil((Math.max(...hodnoty, obvykle || 0) * 1.1) / krok) * krok || krok;
  const sirka = (W - L - P) / body.length;
  const y = (v) => T + (V - T - D) * (1 - v / strop);
  const krokMesicu = krokPopisku(body.map((b) => popisek(b.obdobi)), sirka);
  const popsat = (i) => (body.length - 1 - i) % krokMesicu === 0;   // jen tolik popisků, kolik se jich vejde, poslední vždy
  // Čísla nad sloupci: nejdřív výkyvy, pak „obvykle“, pak popsané měsíce a zbytek jen tam, kde se vejde
  const cislo = (b, i) => {
    const text = `${odhad.has(b.obdobi) ? '≈' : ''}${cisloKratce(b.hodnota, des)}`;
    return { i, text, x: uOkraje(L + sirka * i + sirka / 2, text, W, 11.5), y: y(b.hodnota) - 3, poradi: zvyraznit.has(b.obdobi) ? 0 : popsat(i) ? 2 : 3 };
  };
  const cisla = body.map((b, i) => (b.hodnota == null ? null : cislo(b, i)));
  const popisObvykle = obvykle == null ? null : { text: `obvykle ${cisloKratce(obvykle, des)}`, x: L + 3, y: y(obvykle) - 3, kotva: 'start', poradi: 1 };
  const videt = bezPrekryvu([...cisla, popisObvykle].filter((c) => c && (body.length <= 12 || c.poradi < 3)).sort((a, b) => a.poradi - b.poradi || (b.i ?? 0) - (a.i ?? 0)), 11.5);
  const cary = [];
  for (let v = 0; v <= strop + 1e-9; v += krok) {
    cary.push(s('line', { x1: L, x2: W - P, y1: y(v), y2: y(v), class: 'mrizka' }),
      s('text', { x: L - 5, y: y(v) + 4.2, 'text-anchor': 'end' }, cisloKratce(v)));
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
        videt.has(cisla[i]) ? s('text', { x: cisla[i].x, y: cisla[i].y, 'text-anchor': 'middle', class: 'hodnota' }, cisla[i].text) : null,
        popsat(i) ? s('text', { x: uOkraje(stred, popisek(b.obdobi), W), y: V - 12, 'text-anchor': 'middle' }, popisek(b.obdobi)) : null);
    }),
    obvykle != null ? [s('line', { x1: L, x2: W - P, y1: y(obvykle), y2: y(obvykle), class: 'obvykle' }),
      s('text', { x: popisObvykle.x, y: popisObvykle.y, 'text-anchor': 'start', class: 'obvykle-text' }, popisObvykle.text)] : null);
}

/** Spojnicový graf cen za jednotku (víc řad, mezery tam, kde měsíc chybí). */
function grafCen(mesice, rady) {
  const W = 340; const V = 206; const L = 40; const P = 22; const T = 14; const D = 32;
  const vse = rady.flatMap((r) => mesice.map((m) => m.ceny[r.klic])).filter((x) => x != null);
  if (mesice.length < 2 || !vse.length) return h('p', { class: 'vedlejsi' }, 'Na graf je potřeba aspoň dvě vyúčtování.');
  const krok = krokOsy(Math.max(...vse) * 1.15);
  const strop = Math.ceil((Math.max(...vse) * 1.15) / krok) * krok;
  const x = (i) => L + ((W - L - P) * i) / Math.max(1, mesice.length - 1);
  const y = (v) => T + (V - T - D) * (1 - v / strop);
  const cary = [];
  for (let v = 0; v <= strop + 1e-9; v += krok) {
    cary.push(s('line', { x1: L, x2: W - P, y1: y(v), y2: y(v), class: 'mrizka' }), s('text', { x: L - 8, y: y(v) + 4.2, 'text-anchor': 'end' }, cisloKratce(v, 1)));
  }
  const krokMesicu = krokPopisku(mesice.map((m) => popisek(m.obdobi)), (W - L - P) / Math.max(1, mesice.length - 1));
  return s('svg', { viewBox: `0 0 ${W} ${V}`, class: 'graf-energie', role: 'img', 'aria-label': 'Cena elektřiny za kWh po měsících' },
    cary,
    mesice.map((m, i) => ((mesice.length - 1 - i) % krokMesicu === 0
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
          h('li', null, 'Vodoměr mezi dvěma odečty: o 3 m³ a 40 % víc vody, než odpovídá motohodinám (jako v Hlídání vody), nebo voda bez provozu boxů; bez motohodin 2× obvyklá spotřeba za den.'),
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
      h('div', { class: 'tabulka-posuv' }, h('table', { class: 'tabulka-energii ceny' },
        h('thead', null, h('tr', null, h('th', null, ''), h('th', null, popisek(mesice[0].obdobi)), h('th', null, popisek(posledni.obdobi)), h('th', null, 'Změna'))),
        h('tbody', null,
          cenaRadek('⚡ Silová elektřina', 'elektrina', 'Kč/kWh'),
          cenaRadek('⚡ Správa el. zařízení', 'sprava', 'Kč/kWh'),
          cenaRadek('💧 Voda', 'voda', 'Kč/m³'),
          cenaRadek('🔥 Teplo', 'teplo', 'Kč/GJ'))))),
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
