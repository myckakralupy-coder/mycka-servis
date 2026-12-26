// 🔬 Spotřeba, 📈 Trh a 🎛️ Proměnné (Náklady, Michal 15. 12.): kolik vody, elektřiny a tepla by myčka měla spotřebovat podle
// motohodin, počasí a štítků proti faktuře, ceny proti trhu a místo, kde se všechna čísla modelu mění a přidávají.
import { h, panel, potvrd, toast, prazdne, nahrad, vyber } from '../ui.js';
import { formatKc, formatDatum, formatCas, formatHodiny, dnesISO, nazevMesice, pridejDny, radaVodomeru } from '../logika.js';
import { MEDIA, SKUPINY_SPOTREBY, ZAKLADY, JEDNOTKY, ZDROJE_HODNOT, VYCHOZI_SPOTREBA, spocitejSpotrebu, spocitejVzorec, ctiPromenne, promennaNebo, dopocitejHodnotu, hledejTopeni, vodaNaDen, cenaKDni, vykonTopeni, ztrataTrubky, bilanceTeple, chybeloTepla, hledejMrazoveTeplo } from '../spotreba.js';
import { sloupce, cary, legenda, zkratka, BARVY, SEDA } from '../grafy.js';
import { kartaNalezu } from './naklady.js';
import { fotoMeridla } from './foto_meridla.js';
import { odskrtniOdecet } from './odecty.js';
import { nahledFotek } from './spolecne.js';

const cz = (x, des = 2) => (x == null || !Number.isFinite(x) ? '–' : new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: des }).format(x));
const procent = (x) => (x == null ? '' : `${x >= 0 ? '+' : '−'}${cz(Math.abs(x) * 100, 0)} %`);
const cislo = (v) => { const t = String(v ?? '').replace(/\s/g, '').replace(',', '.'); return t === '' ? null : Number(t); };
const pole = (popis, prvek, pod = null) => h('label', { class: 'pole blok' }, h('div', { class: 'label' }, popis), prvek, pod ? h('small', { class: 'vedlejsi' }, pod) : null);
const kratky = (obdobi) => `${zkratka(obdobi)} ${obdobi.slice(2, 4)}`;
const jeTrh = (x) => /^(prirazka|pripojka|teplo|zdrazeni|cenik)/.test(x.klic);
const cena = (x) => (x == null || !Number.isFinite(x) ? '–' : new Intl.NumberFormat('cs-CZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(x));   // ceny v tabulce pod sebou, ať sedí desetinné čárky

// Do kterého dílu sloupce spotřebič patří (barvy mají pevné pořadí)
const DILY = {
  elektrina: [['myti', 'Čerpadla a osmóza'], ['vysavace', 'Vysavače'], ['bouda', 'Bouda a auto'], ['stale', 'Světla, kamery, řízení'], ['zima', 'Zimní provoz']],
  voda: [['studena', 'Studená (oplach, pěna)'], ['tepla', 'Teplá (mytí, vosk)'], ['osmoza', 'Osmóza'], ['odpad', 'Odpad z osmózy a změkčovače'], ['zima', 'Zimní okruh']],
  teplo: [['podlaha', 'Podlahovka'], ['ohrev', 'Teplá voda na mytí'], ['ztraty', 'Ztráty (trubka, bojler)']],
};
function dil(medium, r) {
  if (medium === 'elektrina') return r.skupina === 'bouda' ? 'bouda' : r.skupina === 'zima' ? 'zima' : /vysava/.test(r.klic) ? 'vysavace' : /^(cerpadla|osm_)/.test(r.klic) ? 'myti' : r.skupina === 'elektro' ? 'stale' : 'ostatni';
  if (medium === 'teplo') return ['bojler', 'ztraty_tepla'].includes(r.klic) ? 'ztraty' : r.skupina === 'tepla' ? 'ohrev' : r.skupina === 'zima' ? 'podlaha' : 'ostatni';
  return r.skupina === 'zima' ? 'zima' : r.voda_druh || 'ostatni';
}

// =====================================================================
// 🔬 Spotřeba
// =====================================================================
let medium = 'elektrina';
export function prehledSpotreby(ctx, n) {
  const radky = new Map(n.p.radky.map((r) => [r.klic, r]));
  const vse = [...n.v.spotreba.slice(-12), ...n.v.odhady];
  if (!vse.length) return prazdne('🔬', 'Zatím žádné vyúčtování energií. Až přijde první faktura, uvidíš tu, kam spotřeba jde.');
  let vybrany = (n.v.spotreba[n.v.spotreba.length - 1] || vse[vse.length - 1]).obdobi;
  const graf = h('div', { class: 'graf-obal' });
  const leg = h('div');
  const rozpad = h('div');
  const vykresli = () => {
    const M = MEDIA[medium];
    const rady = [...DILY[medium].map(([klic, nazev], i) => ({ klic, nazev, barva: BARVY[i] })), { klic: 'ostatni', nazev: 'Ostatní', barva: SEDA }];
    const body = vse.map((m) => {
      if (m.mth == null) return { id: m.obdobi, hodnoty: { ostatni: m.media[medium].faktura || 0 }, faktura: m.media[medium].faktura };   // bez motohodin jen faktura, šedě
      const hodnoty = {};
      for (const p of m.model.polozky) if (p.medium === medium) { const d = dil(medium, radky.get(p.klic) || p); hodnoty[d] = (hodnoty[d] || 0) + p.mnozstvi; }
      return { id: m.obdobi, hodnoty, faktura: m.media[medium].faktura };
    });
    nahrad(graf, sloupce(body, rady.filter((r) => body.some((b) => b.hodnoty[r.klic])), { jednotka: M.jednotka, des: M.des, vybrany, poVyberu: (id) => { vybrany = id; vykresli(); }, popisek: `${M.nazev} po měsících: model podle zařízení a faktura` }));
    nahrad(leg, legenda([...rady.filter((r) => body.some((b) => b.hodnoty[r.klic])), { nazev: 'navíc proti modelu', trida: 'navic' }, { nazev: 'faktura', trida: 'cara-faktury' }]));
    nahrad(rozpad, rozpadSpotreby(ctx, n, vse.find((m) => m.obdobi === vybrany), medium));
  };
  const volba = vyber(Object.entries(MEDIA).map(([id, m]) => [id, `${m.ikona} ${m.nazev}`]), { vybrane: [medium], jednaJedina: true });
  volba.uzel.classList.add('vyber-metriky');
  volba.uzel.addEventListener('change', () => { medium = volba.hodnoty()[0] || medium; vykresli(); });
  vykresli();
  const topeni = hledejTopeni(n.v.spotreba);
  const chyby = vse[vse.length - 1].model.chyby;
  return h('div', null,
    kartaNalezu(ctx, n, { jen: (x) => x.skupina === 'energie' && !jeTrh(x), nadpis: '⚠️ Spotřeba navíc', zde: '#/naklady/spotreba' }),
    chyby.length ? h('div', { class: 'pruh varovani' }, `Model neumí spočítat: ${chyby.map((c) => `${c.nazev} (${c.chyba})`).join('; ')} `, h('a', { href: '#/naklady/promenne' }, 'Opravit →')) : null,
    h('section', { class: 'karta' },
      h('h2', null, '🔬 Kam to jde'),
      h('p', { class: 'popis' }, 'Barevně, kolik by myčka měla spotřebovat podle motohodin, počasí a štítků. Černá čárka je faktura. Ťukni na měsíc.'),
      volba.uzel, graf, leg, rozpad),
    kartaTepleVody(ctx, n),
    topeni ? h('section', { class: 'karta' },
      h('h2', null, '🔌 Co vysvětluje elektřinu navíc'),
      h('p', { class: 'popis' }, `Rozdíly nejlíp sedí na topení kolem `, h('b', null, `${cz(topeni.kw, 1)} kW`), `, které běží, kdykoli je venku pod `, h('b', null, `${cz(topeni.prah, 0)} °C`), `${topeni.stale > 0.15 ? `, a k tomu ${cz(topeni.stale, 1)} kW pořád` : ''}. Vysvětlí ${cz(topeni.vysvetli * 100, 0)} % rozdílů za ${topeni.mesicu} měsíců.`),
      h('p', { class: 'popis' }, `Kdyby to dělala topítka v totemech, bralo by každé asi ${cz(Math.round((topeni.kw * 100) / (Number(radky.get('topitka')?.kusu) || 5)) * 10, 0)} W a jelo by pořád. Podívej se na jejich štítek a termostat.`),
      h('p', { class: 'napoveda' }, 'Protizámraz má zabírat až kolem 2–4 °C. Další podezřelí: zásobník zimního provozu, bojler, technická místnost. Klešťový ampérmetr v rozvaděči ukáže, který okruh to je.')) : null,
    kartaVodyNaDen(n, vse.find((m) => m.obdobi === vybrany) || vse[vse.length - 1]),
    kartaOdhadu(n),
    kartaBoudy(ctx, n),
    kartaPrutoku(ctx, n),
    kartaPodlahovky(ctx, n),
    kartaTrubky(ctx, n),
    h('p', { class: 'napoveda' }, 'Model je odhad. Čím víc čísel v Proměnných bude ze štítků a změřených, tím přesněji pozná, kde něco utíká.'));
}

function rozpadSpotreby(ctx, n, m, k) {
  if (!m) return null;
  if (m.mth == null) return h('p', { class: 'napoveda' }, `${nazevMesice(m.obdobi)}: chybí odečty motohodin i tržba, model nejde spočítat (šedě je jen faktura).`);
  const M = MEDIA[k];
  const x = m.media[k];
  const cena = x.cena ?? m.ceny[k];
  const polozky = m.model.polozky.filter((p) => p.medium === k && Math.abs(p.mnozstvi) >= (k === 'teplo' ? 0.05 : 0.5)).sort((a, b) => b.mnozstvi - a.mnozstvi);
  const radky = new Map(n.p.radky.map((r) => [r.klic, r]));
  const kc = (mn) => (cena == null ? '' : formatKc(mn * cena));
  const radekT = (nazev, mn, trida = '', pozn = null) => h('tr', { class: trida }, h('td', null, nazev, pozn ? h('small', { class: 'jednotka' }, pozn) : null), h('td', null, cz(mn, M.des)), h('td', null, kc(mn)));
  return h('div', { class: 'rozpad' },
    h('h3', { class: 'podnadpis' }, `${nazevMesice(m.obdobi)}${m.bezi ? ' (zatím)' : ''}`, m.mth != null ? h('small', null, `${cz(m.mth, 0)} motohodin${m.mthZdroj === 'trzba' ? ' podle tržby' : m.mthZdroj === 'odhad' ? ' (odhad)' : ''}`) : null),
    h('div', { class: 'tabulka-posuv' }, h('table', { class: 'tabulka-energii rozpad-tabulka' },
      h('thead', null, h('tr', null, h('th', null, ''), h('th', null, M.jednotka), h('th', null, 'Kč'))),
      h('tbody', null,
        polozky.map((p) => h('tr', null,
          h('td', null, h('button', { class: 'odkaz-tl', type: 'button', onclick: () => upravitSpotrebu(ctx, n, radky.get(p.klic)) }, p.nazev), p.zmereno ? h('small', { class: 'jednotka' }, 'změřeno elektroměrem') : p.zdroj === 'doplnit' ? h('small', { class: 'jednotka doplnit' }, 'odhad, doplň štítek') : null),
          h('td', null, cz(p.mnozstvi, M.des)), h('td', null, kc(p.mnozstvi)))),
        radekT(h('b', null, 'Podle modelu'), m.model[k], 'soucet'),
        x.faktura != null ? radekT(h('b', null, 'Faktura'), x.faktura, 'soucet') : null,
        x.rozdil != null ? radekT(h('b', null, x.rozdil >= 0 ? 'Navíc' : 'Míň'), x.rozdil, x.uroven || '', `${procent(x.podil)}${k === 'elektrina' ? ` · jako ${cz(m.prikonNavic, 1)} kW pořád` : ''}`) : null))),
    k === 'teplo' && x.faktura != null ? h('p', { class: 'napoveda' }, 'Teplo na faktuře je všechno dohromady: voda na mytí, podlahovka, která se hřeje z téže teplé vody přes výměník, i ztráty cestou.') : null);
}

/** 🔥💧 Utíká teplá voda, studená, nebo jen teplo? (Michal 15. 12.: „voda se nám ztrácí a mám podezření na tu teplou“) */
const ZAVERY = { sedi: ['✅', 'voda i teplo odpovídají provozu'], tepla: ['🔴', 'sedí to na uniklou teplou vodu'], studena: ['🟠', 'navíc je studená voda'], teplo: ['🔴', 'teplo mizí bez vody'],
  vse: ['📏', 'vody i tepla je víc ve stejném poměru jako při mytí, spíš delší odečtové období'], min: ['📏', 'vody i tepla je míň, spíš kratší odečtové období'], chladna: ['🧊', 'tepla je míň, asi tekla studenější voda'] };
function kartaTepleVody(ctx, n) {
  const rada = n.v.spotreba.slice(-12).map((m) => ({ m, b: bilanceTeple(m) })).filter((x) => x.b);
  if (!rada.length) return null;
  const { m, b } = rada[rada.length - 1];
  const navic = (x, des) => `${x < 0 ? '−' : '+'}${cz(Math.abs(x), des)}`;
  const kc = b.kc ? ` (asi ${formatKc(b.kc)} bez DPH)` : '';
  const chybelo = chybeloTepla(m, n.v.spotreba);
  const mraz = hledejMrazoveTeplo(n.v.spotreba);
  // Vlastní vodoměr je přesnější než faktury: trvalý únik by tu byl vidět vždycky
  const v = n.v.meridla.voda[0];
  const vodomerText = v?.podil == null ? null : `💧 Vodoměr ${formatDatum(v.od)} až ${formatDatum(v.do_, true)}: ${cz(v.mereno, 0)} m³, podle provozu ${cz(v.model, 0)} m³ (${procent(v.podil)}). ${v.podil > 0.2 ? 'To je moc, udělej test úniku.' : v.podil > 0.1 ? 'Je to trochu víc, sleduj to dál.' : 'Na trvalý únik to nevypadá.'}`;
  const podlaha = n.p.radky.find((r) => r.klic === 'podlaha');
  const vodaText = b.voda > 1 ? `je navíc jen ${cz(b.voda, 0)} m³` : 'navíc není';
  const text = b.zaver === 'teplo' ? `Navíc je ${cz(b.teplo, 1)} GJ tepla${kc}. Kdyby odteklo jako teplá voda, bylo by to ${cz(b.jakoVoda, 0)} m³, ale vody ${vodaText}. Teplo tedy mizí jinudy: podlahovka, trubka z kotelny nebo výměník.${chybelo ? ` O měsíc dřív ale ${cz(chybelo, 1)} GJ chybělo, část může být jen posunutý odečet.` : ''}`
    : b.zaver === 'tepla' ? `Navíc je ${cz(b.voda, 0)} m³ vody a ${cz(b.teplo, 1)} GJ tepla. Sedí to na ${cz(b.m3, 0)} m³ uniklé teplé vody${kc}.`
      : b.zaver === 'studena' ? `Navíc je ${cz(b.voda, 0)} m³ vody${kc}, tepla ale ne. Když něco uniká, tak studená.`
        : `${ZAVERY[b.zaver][1][0].toUpperCase()}${ZAVERY[b.zaver][1].slice(1)}.`;
  return h('section', { class: 'karta' },
    h('h2', null, '🔥💧 Utíká teplá voda?'),
    h('p', { class: 'popis' }, h('b', null, `${nazevMesice(m.obdobi)}: `), text),
    vodomerText ? h('p', { class: 'popis' }, vodomerText) : null,
    mraz && b.zaver === 'teplo' ? h('div', null,
      h('p', { class: 'popis' }, '❄️ Teplo navíc se drží mrazu: jako by něco bralo ', h('b', null, `${cz(mraz.kw, 0)} kW`), `, kdykoli je venku pod ${cz(mraz.prah, 0)} °C. Tolik hodin bylo v posledním měsíci ${cz(mraz.hodin, 0)}, hlavně v noci. Takhle se chová podlahovka, která se zapíná sama.`),
      podlaha ? h('button', { class: 'tl svetle', type: 'button', onclick: async () => {
        if (!await potvrd('Je to podlahovka?', `Model pak bude počítat s ${cz(mraz.kw, 0)} kW, kdykoli je pod ${cz(mraz.prah, 0)} °C, a teplo navíc zmizí z podezřelostí. Lepší je ji napřed změřit (níž na téhle stránce).`, { ano: 'Ano, počítat' })) return;
        try { await ctx.data.ulozSpotrebu({ ...podlaha, hodnota: Math.round(mraz.kw), prah: mraz.prah, zdroj: 'faktura', poznamka: `Podle faktur ${formatDatum(ctx.dnes, true)}: teplo navíc v mrazu.` }); toast('Uloženo, model se přepočítal'); ctx.obnov(); } catch (e) { ctx.chyba(e); }
      } }, 'Ano, to je podlahovka') : null) : null,
    h('details', { class: 'jak-hlidam' }, h('summary', null, 'Po měsících'),
      h('ul', { class: 'seznam' }, [...rada].reverse().map((x) => h('li', null, h('div', { class: 'nazev' }, `${ZAVERY[x.b.zaver][0]} ${nazevMesice(x.m.obdobi)}`),
        h('div', { class: 'vedlejsi' }, `${ZAVERY[x.b.zaver][1]} · voda ${navic(x.b.voda, 0)} m³, teplo ${navic(x.b.teplo, 1)} GJ`))))),
    h('details', { class: 'jak-hlidam' }, h('summary', null, 'Jak to zjistit jistě'),
      h('ul', null,
        h('li', null, 'Když nikdo nemyje, udělej ', h('a', { href: '#/energie' }, 'test úniku'), ' se vším otevřeným a pak znovu se zavřenou odbočkou do kotelny. Když průtok přestane, utíká teplá voda, možná i trubka v zemi.'),
        h('li', null, 'Když podlahovka nemá topit, musí být trubky na rozdělovači studené a čerpadlo stát.'),
        h('li', null, 'Sáhni na odpad pojistného ventilu u bojleru. Když kape nebo je teplý, teče tudy.'),
        h('li', null, 'Opiš měřič tepla večer a ráno po noci bez mytí. Přes noc má přibýt nejvýš pár setin GJ.'))),
    h('p', { class: 'napoveda' }, 'Všechna voda jde přes vodoměr v šachtě, i ta, která se pak v kotelně ohřeje. Uniklá teplá voda by proto byla vidět na faktuře za vodu i za teplo.'));
}

/** 🫧 Osmóza a teplá voda na den: kolik, jak dlouho se vyrábí, nejvytíženější den. */
function kartaVodyNaDen(n, m) {
  const v = vodaNaDen(m, n.p.radky, n.nav);
  const hod = (x) => formatHodiny(x * 60);
  const radek = (nazev, o, l, pod = null) => h('tr', null, h('td', null, nazev, pod ? h('small', { class: 'jednotka' }, pod) : null), h('td', null, `${cz(o.osmoza, 0)} l`), h('td', null, hod(o.vyroba)), h('td', null, `${cz(o.tepla, 0)} l`));
  const regeneraci = promennaNebo(n.p.radky, 'zmek_kapacita', 0) ? (m.model.druhy.zmekcena * promennaNebo(n.p.radky, 'tvrdost', 0)) / promennaNebo(n.p.radky, 'zmek_kapacita', 1) : null;
  return h('section', { class: 'karta' },
    h('h2', null, '🫧 Osmóza a teplá voda'),
    h('div', { class: 'tabulka-posuv' }, h('table', { class: 'tabulka-energii' },
      h('thead', null, h('tr', null, [nazevMesice(m.obdobi), 'Osmóza', 'Vyrábí se', 'Teplá voda'].map((x) => h('th', null, x)))),
      h('tbody', null, radek('Průměrný den', v.prumer), v.nejvic ? radek('Nejvytíženější den', v.nejvic, null, `${formatDatum(v.nejvic.den)}, ${cz(v.nejvic.aut, 0)} aut`) : null,
        v.velkyDen ? h('tr', null, h('td', null, 'Tvůj odhad', h('small', { class: 'jednotka' }, 'velmi vytížený den')), h('td', null, `${cz(v.velkyDen, 0)} l`), h('td', null, hod(v.velkyDen / promennaNebo(n.p.radky, 'osm_vykon', 300))), h('td', null, '')) : null))),
    h('p', { class: 'napoveda' }, [v.nadrz ? `Zásobník ${cz(v.nadrz, 0)} l stačí na ${cz(v.nadrz / v.prumer.osmoza, 1)} průměrného dne.` : null, v.naAuto ? `Na auto vychází ${cz(v.naAuto, 1)} l osmózy.` : null,
      regeneraci ? `Změkčovač se za měsíc regeneruje asi ${cz(regeneraci, 0)}× a spotřebuje ${cz(regeneraci * promennaNebo(n.p.radky, 'regen_sul', 5), 0)} kg soli.` : null].filter(Boolean).join(' ')));
}

function kartaOdhadu(n) {
  if (!n.v.odhady.length) return null;
  return h('section', { class: 'karta' },
    h('h2', null, '🔮 Odhad další faktury'),
    n.v.odhady.map((o) => h('div', { class: 'odhad' }, h('h3', { class: 'podnadpis' }, `${nazevMesice(o.obdobi)}${o.bezi ? ` (${o.zaklady.dni} dní)` : ''}`, h('b', null, formatKc(o.celkem))),
      h('dl', { class: 'udaje' }, ...[['elektrina', 'Kč/kWh'], ['voda', 'Kč/m³'], ['teplo', 'Kč/GJ']].map(([k, j]) => h('div', null, h('dt', null, `${MEDIA[k].ikona} ${MEDIA[k].nazev}`), h('dd', null, `${cz(o.model[k], MEDIA[k].des)} ${MEDIA[k].jednotka} × ${cz(o.ceny[k], 2)} ${j}`)))),
      o.celyMesic ? h('p', { class: 'popis' }, `Když to takhle půjde dál, celý měsíc vyjde asi na ${formatKc(o.celyMesic)}.`) : null)),
    h('p', { class: 'napoveda' }, 'Bez DPH, podle modelu. Elektřina počítá s burzou a přirážkou z poslední faktury. Když faktura přijde výrazně vyšší, hledej proč.'));
}

/** 🏠 Elektroměr v boudě (topení a nabíjení auta): zápis stavu a spotřeba mezi odečty. */
function kartaBoudy(ctx, n) {
  const rada = radaVodomeru(n.p.bouda);
  const posledni = rada[rada.length - 1];
  const stav = h('input', { class: 'vstup', type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: posledni ? `naposledy ${cz(posledni.stav, 1)}` : 'stav v kWh', 'aria-label': 'Stav elektroměru v boudě' });
  const datum = h('input', { class: 'vstup', type: 'date', value: ctx.dnes, max: ctx.dnes, 'aria-label': 'Den odečtu' });
  const ulozit = async () => {
    const v = cislo(stav.value);
    if (v == null || !Number.isFinite(v)) { stav.classList.add('chyba'); return; }
    const pred = rada.filter((o) => o.datum < datum.value).pop();
    const po = rada.find((o) => o.datum > datum.value);
    if ((pred && v < pred.stav) || (po && v > po.stav)) { toast('Stav nesedí s ostatními odečty, zkontroluj číslo.', 'chyba'); return; }
    try { await ctx.data.ulozBoudu({ datum: datum.value || ctx.dnes, stav: v, fotky: await foto.nahraj() }); await odskrtniOdecet(ctx, 'bouda', datum.value || ctx.dnes); toast('Zapsáno ⚡'); ctx.obnov(); } catch (e) { ctx.chyba(e); }
  };
  const foto = fotoMeridla(ctx, { druh: 'bouda', vstup: stav, rada, den: () => datum.value || ctx.dnes, poDatu: (d) => { datum.value = d; } });
  const b = n.v.meridla.bouda[0];
  return h('section', { class: 'karta' },
    h('h2', null, '🏠 Elektroměr v boudě'),
    h('p', { class: 'popis' }, 'Topení v boudě a nabíjení auta. Když ho zapíšeš vždycky kolem prvního v měsíci, odečte se od faktury a uvidíš, co bere samotná myčka.'),
    b?.model ? h('p', { class: 'popis' }, 'Bouda s autem bere ', h('b', null, `${cz(b.zaDen, 1)} kWh denně`), `, model počítá ${cz(b.model / b.dni, 1)}. ${Math.abs(b.podil) < 0.25 ? 'To sedí, elektřina navíc tedy není tady.' : b.podil > 0 ? 'To je víc, podívej se na topení a nabíjení.' : 'To je míň, uprav topení nebo nabíjení v Proměnných.'}`) : null,
    h('div', { class: 'dve-pole' }, pole('Stav (kWh)', stav), pole('Den', datum)),
    foto.uzel,
    h('button', { class: 'tl plne', type: 'button', onclick: ulozit }, '⚡ Zapsat stav'),
    rada.length ? h('ul', { class: 'pohyby' }, [...rada].reverse().slice(0, 8).map((o) => h('li', null, h('span', null, `${formatDatum(o.datum, true)} · ${cz(o.stav, 1)} kWh`, o.fotky?.length ? [' ', h('button', { class: 'odkaz-tl', type: 'button', onclick: () => panel({ titulek: `${cz(o.stav, 2)} kWh`, podtitulek: formatDatum(o.datum, true), obsah: () => nahledFotek(ctx, o.fotky, 'Fotka elektroměru') }) }, '📷 foto')] : null), h('b', null, o.spotreba != null ? `+${cz(o.spotreba, 0)} kWh, ${cz(o.zaDen, 1)} kWh denně` : 'první odečet')))) : null);
}

/** 🧪 Změř průtok: kolik litrů proteklo vodoměrem za minuty jednoho programu → rovnou do proměnné. */
function kartaPrutoku(ctx, n) {
  const [od, do_, min] = ['např. 1234,500', 'např. 1234,533', '3'].map((p) => h('input', { class: 'vstup', type: 'text', inputmode: 'decimal', placeholder: p, autocomplete: 'off' }));
  const vysledek = h('div', { 'aria-live': 'polite' });
  const spocti = () => {
    const [a, b, t] = [od, do_, min].map((i) => cislo(i.value));
    const l = (b - a) * 1000;
    if ([a, b, t].some((x) => x == null || !Number.isFinite(x)) || !(l > 0) || !(t > 0)) { nahrad(vysledek, null); return; }
    const prutok = Math.round((l / t) * 10) / 10;
    const r = n.p.radky.find((x) => x.klic === 'prutok');
    nahrad(vysledek, h('p', { class: 'popis' }, 'Vychází ', h('b', null, `${cz(prutok, 1)} l za minutu`), r ? ` (teď počítám s ${cz(Number(r.hodnota), 1)}).` : '.'),
      r && prutok < 60 ? h('button', { class: 'tl svetle', type: 'button', onclick: async () => { try { await ctx.data.ulozSpotrebu({ ...r, hodnota: prutok, zdroj: 'mereni', poznamka: `Změřeno vodoměrem ${formatDatum(ctx.dnes, true)}.` }); toast('Uloženo, model se přepočítal'); ctx.obnov(); } catch (e) { ctx.chyba(e); } } }, 'Použít jako průtok pistole') : null);
  };
  for (const i of [od, do_, min]) i.addEventListener('input', spocti);
  return h('details', { class: 'karta faktury-mesic' }, h('summary', null, h('span', null, '🧪 Změřit průtok pistole')),
    h('p', { class: 'popis' }, 'Až nikdo nebude mýt: opiš vodoměr i s červenými čísly, pusť v jednom boxu studený oplach na 3 minuty a opiš ho znovu.'),
    h('div', { class: 'dve-pole' }, pole('Vodoměr před (m³)', od), pole('Vodoměr po (m³)', do_)), pole('Kolik minut to teklo', min), vysledek);
}

/** 🧪 Kolik bere podlahovka: průtokoměry na rozdělovači × o kolik se voda ochladí (Michal 15. 12.: „na podlahovku a taky větší ztráty“). */
function kartaPodlahovky(ctx, n) {
  const [litry, vstup, vystup] = ['součet, např. 10', 'např. 42', 'např. 19'].map((p) => h('input', { class: 'vstup', type: 'text', inputmode: 'decimal', placeholder: p, autocomplete: 'off' }));
  const vysledek = h('div', { 'aria-live': 'polite' });
  const r = n.p.radky.find((x) => x.klic === 'podlaha');
  const gj = n.v.trh[n.v.trh.length - 1]?.teplo;
  const spocti = () => {
    const [l, a, b] = [litry, vstup, vystup].map((i) => cislo(i.value));
    const kw = vykonTopeni(l, a, b);
    if ([l, a, b].some((x) => x == null || !Number.isFinite(x)) || !(l > 0) || !(kw > 0)) { nahrad(vysledek, null); return; }
    nahrad(vysledek, h('p', { class: 'popis' }, 'Podlaha teď bere ', h('b', null, `${cz(kw, 1)} kW`), gj ? `, to je asi ${formatKc(kw * 0.0036 * gj)} za hodinu` : '', r ? ` (model počítá s ${cz(Number(r.hodnota), 1)} kW).` : '.'),
      r && kw < 80 ? h('button', { class: 'tl svetle', type: 'button', onclick: async () => {
        try { await ctx.data.ulozSpotrebu({ ...r, hodnota: Math.round(kw * 10) / 10, zdroj: 'mereni', poznamka: `Změřeno na rozdělovači ${formatDatum(ctx.dnes, true)}: ${cz(l, 1)} l/min, ${cz(a, 1)} → ${cz(b, 1)} °C.` }); toast('Uloženo, model se přepočítal'); ctx.obnov(); } catch (e) { ctx.chyba(e); }
      } }, 'Uložit do modelu') : null);
  };
  for (const i of [litry, vstup, vystup]) i.addEventListener('input', spocti);
  return h('details', { class: 'karta faktury-mesic' }, h('summary', null, h('span', null, '🧪 Změřit podlahovku')),
    h('p', { class: 'popis' }, 'Až podlahovka poběží aspoň půl hodiny: na rozdělovači sečti průtokoměry všech okruhů a opiš teploty, stejné jako do rutiny.'),
    pole('Průtok všech okruhů (l/min)', litry), h('div', { class: 'dve-pole' }, pole('Červená, vstup (°C)', vstup), pole('Modrá, výstup (°C)', vystup)), vysledek);
}

/** 🧪 Jak izoluje 100 metrů trubky z kotelny: o kolik po cestě vychladne tekoucí teplá voda. */
function kartaTrubky(ctx, n) {
  const [litry, odtud, sem] = ['např. 10', 'např. 52', 'např. 50,5'].map((p) => h('input', { class: 'vstup', type: 'text', inputmode: 'decimal', placeholder: p, autocomplete: 'off' }));
  const vysledek = h('div', { 'aria-live': 'polite' });
  const r = n.p.radky.find((x) => x.klic === 'trubka_ztrata');
  const metru = promennaNebo(n.p.radky, 'trubka_m', 100);
  const zeme = promennaNebo(n.p.radky, 't_reky', 10, Number(ctx.dnes.slice(5, 7)));
  const gj = n.v.trh[n.v.trh.length - 1]?.teplo;
  const spocti = () => {
    const [l, a, b] = [litry, odtud, sem].map((i) => cislo(i.value));
    const w = ztrataTrubky(l, a, b, metru, zeme);
    if ([l, a, b].some((x) => x == null || !Number.isFinite(x)) || !(l > 0) || !(a >= b) || !Number.isFinite(w)) { nahrad(vysledek, null); return; }
    const kw = vykonTopeni(l, a, b, 4.186);
    nahrad(vysledek, h('p', { class: 'popis' }, 'Cestou se ztratí ', h('b', null, `${cz(kw, 1)} kW`), gj ? `, za měsíc asi ${formatKc(kw * 720 * 0.0036 * gj)}` : '', `. ${w < 0.4 ? 'Trubka je dobře izolovaná.' : w < 1 ? 'Izolace je stará nebo slabá.' : 'Izolace je nejspíš mokrá nebo žádná, to stojí za opravu.'}`),
      r ? h('button', { class: 'tl svetle', type: 'button', onclick: async () => {
        try { await ctx.data.ulozSpotrebu({ ...r, hodnota: Math.round(w * 100) / 100, zdroj: 'mereni', poznamka: `Změřeno ${formatDatum(ctx.dnes, true)}: ${cz(l, 1)} l/min, ${cz(a, 1)} → ${cz(b, 1)} °C.` }); toast('Uloženo, model se přepočítal'); ctx.obnov(); } catch (e) { ctx.chyba(e); }
      } }, 'Uložit do modelu') : null);
  };
  for (const i of [litry, odtud, sem]) i.addEventListener('input', spocti);
  return h('details', { class: 'karta faktury-mesic' }, h('summary', null, h('span', null, '🧪 Změřit trubku z kotelny')),
    h('p', { class: 'popis' }, 'Pusť v boxu teplou vodu aspoň na 10 minut a opiš teplotu teplé vody v kotelně a u nás. Jeden box bere asi 10 litrů za minutu.'),
    pole('Kolik teplé teče (l/min)', litry), h('div', { class: 'dve-pole' }, pole('V kotelně (°C)', odtud), pole('U nás (°C)', sem)), vysledek);
}

// =====================================================================
// 📈 Trh
// =====================================================================
export function prehledTrhu(ctx, n) {
  const t = n.v.trh.slice(-12);
  const posledni = t[t.length - 1];
  const dny = [...n.v.trhDny.values()].filter((d) => d.spot_kc != null).sort((a, b) => (a.den < b.den ? -1 : 1));
  const dnes = dny[dny.length - 1];
  const mesic30 = dny.slice(-30);
  const prumer30 = mesic30.length ? mesic30.reduce((a, d) => a + Number(d.spot_kc), 0) / mesic30.length / 1000 : null;
  const lonskyRok = dny.filter((d) => d.den >= pridejDny(ctx.dnes, -365));
  const prumerRok = lonskyRok.length > 100 ? lonskyRok.reduce((a, d) => a + Number(d.spot_kc), 0) / lonskyRok.length / 1000 : null;
  const stav = n.p.trhStav;
  const nacist = h('button', { class: 'tl svetle', type: 'button', onclick: async () => {
    nacist.disabled = true; nacist.textContent = '⏳ Načítám…';
    try { await ctx.data.trhTed(); setTimeout(() => ctx.obnov(), 9000); } catch (e) { ctx.chyba(e); nacist.disabled = false; nacist.textContent = '🔄 Načíst teď'; }
  } }, '🔄 Načíst teď');
  const dlazdice = (nazev, hodnota, pod) => h('div', { class: 'dlazdice-cislo' }, h('span', null, nazev), h('b', null, hodnota), pod ? h('small', null, pod) : null);
  const tabulka = (hlava, radky) => h('div', { class: 'tabulka-posuv' }, h('table', { class: 'tabulka-energii' }, h('thead', null, h('tr', null, hlava.map((x) => h('th', null, x)))), h('tbody', null, radky)));
  const body = (klice) => t.map((m) => ({ id: m.obdobi, hodnoty: Object.fromEntries(klice.map((k) => [k, m[k] ?? null])) }));
  const navic = t.filter((m) => m.obdobi.startsWith(ctx.dnes.slice(0, 4))).reduce((a, m) => a + (m.protiPripojceKc || 0), 0);
  const sprava = t.filter((m) => m.obdobi.startsWith(ctx.dnes.slice(0, 4))).reduce((a, m) => a + (m.spravaKc || 0), 0);
  const trida = (x, mez) => (x == null ? '' : x > 2 * mez ? 'cervena' : x > mez ? 'oranzova' : '');
  const lim = (k, d) => promennaNebo(n.p.radky, k, d);
  return h('div', null,
    kartaNalezu(ctx, n, { jen: (x) => x.skupina === 'energie' && jeTrh(x), nadpis: '⚠️ Ceny nad trhem', zde: '#/naklady/trh' }),
    h('div', { class: 'dlazdice-cisla' },
      dlazdice('Burza dnes', dnes ? `${cz(Number(dnes.spot_kc) / 1000)} Kč` : '–', dnes ? `za kWh, ${formatDatum(dnes.den)}` : null),
      dlazdice('Posledních 30 dní', prumer30 ? `${cz(prumer30)} Kč` : '–', prumerRok ? `za rok průměr ${cz(prumerRok)} Kč` : null),
      dlazdice('Proti vlastní přípojce', formatKc(Math.abs(navic)), `${navic >= 0 ? 'navíc' : 'méně'} za rok ${ctx.dnes.slice(0, 4)}`),
      dlazdice('Správa el. zařízení', formatKc(sprava), 'jen tahle položka za rok')),
    h('div', { class: 'trh-stav' }, nacist, h('span', null, stav?.naposledy ? `Trh se stahuje sám každé ráno, naposledy ${formatDatum(dnesISO(new Date(stav.naposledy)))} v ${formatCas(stav.naposledy)}.${stav.chyba ? ` Nepovedlo se: ${stav.chyba}.` : ''}` : 'Trh se stahuje sám každé ráno.')),
    t.length < 2 ? null : h('section', { class: 'karta' },
      h('h2', null, '⚡ Elektřina: faktura proti trhu'),
      h('div', { class: 'graf-obal' }, cary(body(['celkem', 'silova', 'spot', 'pripojka']), [{ klic: 'celkem', nazev: 'platíš celkem', barva: BARVY[0] }, { klic: 'silova', nazev: 'z toho elektřina', barva: BARVY[1] }, { klic: 'spot', nazev: 'burza', barva: BARVY[2] }, { klic: 'pripojka', nazev: 'vlastní přípojka', barva: '#5a6472', carkovane: true }], { jednotka: 'Kč/kWh', des: 1, popisek: 'Cena elektřiny za kWh proti burze a vlastní přípojce' })),
      legenda([{ nazev: 'platíš celkem (i správa)', barva: BARVY[0] }, { nazev: 'elektřina na faktuře', barva: BARVY[1] }, { nazev: 'burza', barva: BARVY[2] }, { nazev: 'běžná cena s vlastní přípojkou', trida: 'carkovane' }]),
      tabulka(['Kč/kWh', 'Burza', 'Faktura', 'Přirážka', 'Správa', 'Celkem', 'Přípojka', 'Rozdíl Kč'], [...t].reverse().map((m) => h('tr', null, h('td', null, kratky(m.obdobi)), h('td', null, cena(m.spot)), h('td', null, cena(m.silova)), h('td', { class: trida(m.prirazka, lim('lim_prirazka', 1.5)) || (m.prirazka > lim('lim_prirazka', 1.5) ? 'oranzova' : '') }, cena(m.prirazka)), h('td', null, cena(m.sprava)), h('td', null, h('b', null, cena(m.celkem))), h('td', null, cena(m.pripojka)), h('td', { class: trida(m.protiPripojce, lim('lim_elektrina', 15) / 100) }, m.protiPripojceKc == null ? '–' : `${m.protiPripojceKc > 0 ? '+' : ''}${cz(m.protiPripojceKc, 0)}`)))),
      h('p', { class: 'napoveda' }, 'Přirážka = o kolik je elektřina na faktuře dražší než průměr burzy za ten měsíc. Distribuce, služby a daň na vysokém napětí dělají zhruba 1,1–1,5 Kč za kWh. Přípojka = kolik by stála, kdyby myčka měla vlastní smlouvu s fixní cenou.'),
      h('details', { class: 'jak-hlidam' }, h('summary', null, 'Co si od pronajímatele vyžádat'),
        h('ul', null, h('li', null, 'Počáteční a konečný stav elektroměru, vodoměru a měřiče tepla na každé faktuře.'), h('li', null, 'Za kolik elektřinu sám nakupuje (faktura dodavatele) a z čeho se skládá přirážka.'), h('li', null, 'Co přesně je ve „správě elektrického zařízení“ a doklady k těm nákladům.'), h('li', null, 'Novou cenu po zafixování a od kdy platí.')))),
    posledni ? h('section', { class: 'karta' },
      h('h2', null, '🔥 Teplo a teplá říční voda'),
      h('div', { class: 'graf-obal' }, cary(body(['teplo', 'teploTrh', 'teploSekundar']), [{ klic: 'teplo', nazev: 'platíš', barva: BARVY[0] }, { klic: 'teploTrh', nazev: 'parovod', barva: BARVY[1] }, { klic: 'teploSekundar', nazev: 'výměník', barva: BARVY[2] }], { jednotka: 'Kč/GJ', des: 0, popisek: 'Cena tepla za GJ proti ceníku výrobce' })),
      legenda([{ nazev: 'platíš', barva: BARVY[0] }, { nazev: 'ceník: pára z parovodu', barva: BARVY[1] }, { nazev: 'ceník: z výměníkové stanice', barva: BARVY[2] }]),
      tabulka(['Kč/GJ', 'Platíš', 'Parovod', 'Rozdíl', 'm³ teplé vody', 'na trhu'], [...t].reverse().map((m) => h('tr', null, h('td', null, kratky(m.obdobi)), h('td', null, cz(m.teplo, 0)), h('td', null, cz(m.teploTrh, 0)), h('td', { class: trida(m.protiTeplu, lim('lim_teplo', 3) / 100) }, m.protiTeplu == null ? '–' : procent(m.protiTeplu)), h('td', null, m.teplaVoda == null ? '–' : `${cz(m.teplaVoda, 0)} Kč`), h('td', null, m.teplaVodaTrh == null ? '–' : `${cz(m.teplaVodaTrh, 0)} Kč`)))),
      h('p', { class: 'napoveda' }, 'Teplá říční voda = studená z řeky ohřátá na teplotu z Proměnných. „Na trhu“ je odběr z Vltavy a pára podle ceníku.')) : null,
    posledni?.voda != null ? h('section', { class: 'karta' },
      h('h2', null, '💧 Studená říční voda'),
      h('p', { class: 'popis' }, 'Platíš ', h('b', null, `${cz(posledni.voda)} Kč za m³`), posledni.vodaTrh ? `. Surová voda z Vltavy stojí ${cz(posledni.vodaTrh)} Kč, pronajímatel si tedy za čerpání a rozvod bere ${cz(posledni.voda - posledni.vodaTrh)} Kč (${cz(posledni.nasobekVody, 1)}násobek).` : '.'),
      tabulka(['Kč/m³', 'Platíš', 'Vltava', 'm³', 'Kč'], [...t].reverse().map((m) => h('tr', null, h('td', null, kratky(m.obdobi)), h('td', null, cena(m.voda)), h('td', null, cena(m.vodaTrh)), h('td', null, cz(m.m3, 0)), h('td', null, m.m3 && m.voda ? formatKc(m.m3 * m.voda) : '–'))))) : null,
    kartaCeniku(ctx, n));
}

function kartaCeniku(ctx, n) {
  const klice = [...new Set(n.p.ceny.map((c) => c.klic))];
  const upravit = async (c, novy = false) => {
    const hodnota = h('input', { class: 'vstup', type: 'text', inputmode: 'decimal', value: String(c.hodnota).replace('.', ',') });
    const od = h('input', { class: 'vstup', type: 'date', value: novy ? `${Number(ctx.dnes.slice(0, 4)) + 1}-01-01` : c.plati_od });
    const zdroj = h('input', { class: 'vstup', value: c.zdroj || '', maxlength: 200 });
    const ok = await panel({ titulek: c.nazev, podtitulek: novy ? 'Nová cena od data, stará zůstane pro starší měsíce.' : `Platí od ${formatDatum(c.plati_od, true)}`,
      obsah: (zavrit) => h('div', null, h('div', { class: 'dve-pole' }, pole(`Cena (${c.jednotka})`, hodnota), pole('Platí od', od)), pole('Odkud', zdroj), c.poznamka && !novy ? h('p', { class: 'napoveda' }, c.poznamka) : null,
        h('button', { class: 'tl plne velke', type: 'button', onclick: () => zavrit('ulozit') }, 'Uložit'), novy ? null : h('div', { class: 'tlacitka', style: { marginTop: '8px' } }, h('button', { class: 'tl svetle', type: 'button', onclick: () => zavrit('novy') }, '+ Nová cena od…'), h('button', { class: 'tl text', type: 'button', style: { color: 'var(--cervena)' }, onclick: () => zavrit('smazat') }, 'Smazat'))) });
    if (ok === 'novy') { await upravit(c, true); return; }
    if (!ok) return;
    try {
      if (ok === 'smazat') await ctx.data.smazCenuTrhu(c);
      else {
        const v = cislo(hodnota.value);
        if (v == null || !Number.isFinite(v) || !od.value) { toast('Zkontroluj cenu a datum.', 'chyba'); return; }
        if (!novy && od.value !== c.plati_od) await ctx.data.smazCenuTrhu(c);
        await ctx.data.ulozCenuTrhu({ klic: c.klic, plati_od: od.value, nazev: c.nazev, hodnota: v, jednotka: c.jednotka, zdroj: zdroj.value.trim() || null, odkaz: c.odkaz || null, poznamka: novy ? null : c.poznamka || null });
      }
      toast('Uloženo'); ctx.obnov();
    } catch (e) { ctx.chyba(e); }
  };
  return h('details', { class: 'karta faktury-mesic' },
    h('summary', null, h('span', null, '📋 Ceník, se kterým srovnávám')),
    h('p', { class: 'popis' }, 'Burza, kurz a počasí se stahují samy. Tyhle ceny se mění jednou za rok, ťukni a přidej novou, až vyjde ceník.'),
    h('ul', { class: 'seznam' }, klice.map((k) => {
      const vsechny = n.p.ceny.filter((c) => c.klic === k).sort((a, b) => (a.plati_od < b.plati_od ? 1 : -1));
      const ted = vsechny.find((c) => c.plati_od <= ctx.dnes) || vsechny[0];
      const pak = vsechny.filter((c) => c.plati_od > ctx.dnes).pop();
      return h('li', null, h('button', { class: 'radek radek-tl', type: 'button', onclick: () => upravit(ted) },
        h('div', { class: 'hlavni' }, h('div', { class: 'nazev' }, ted.nazev), h('div', { class: 'vedlejsi' }, [ted.zdroj, `od ${formatDatum(ted.plati_od, true)}`, pak ? `od ${formatDatum(pak.plati_od, true)} ${cz(Number(pak.hodnota))}` : null].filter(Boolean).join(' · '))),
        h('b', null, `${cz(cenaKDni(n.p.ceny, k, ctx.dnes) ?? Number(ted.hodnota))} ${ted.jednotka}`)));
    })));
}

// =====================================================================
// 🎛️ Proměnné
// =====================================================================
const hodnotaText = (r, cti) => {
  if (Array.isArray(r.mesice)) return `${cz(Math.min(...r.mesice.map(Number)), 1)} až ${cz(Math.max(...r.mesice.map(Number)), 1)} ${r.jednotka || ''}`;
  if (r.vzorec) { try { return `${cz(spocitejVzorec(r.vzorec, cti), 2)} ${r.jednotka || ''}`; } catch { return 'vzorec nejde spočítat'; } }
  return `${cz(r.hodnota == null ? null : Number(r.hodnota), 3)} ${r.jednotka || ''}`;
};

export function prehledPromennych(ctx, n) {
  const m = n.v.spotreba[n.v.spotreba.length - 1] || n.v.odhady[0] || null;
  const cti = ctiPromenne(n.p.radky, m ? Number(m.obdobi.slice(5, 7)) : 1);
  const kolik = new Map((m?.model.polozky || []).map((p) => [p.klic, p]));
  const doplnit = n.p.radky.filter((r) => r.zdroj === 'doplnit' && r.aktivni !== false);
  const radek = (r) => {
    const p = kolik.get(r.klic);
    const casti = r.typ === 'spotrebic' ? [Number(r.kusu) !== 1 ? `${cz(Number(r.kusu))}×` : null, Number(r.podil) !== 100 ? `${cz(Number(r.podil))} %` : null, ZAKLADY[r.podle]?.nazev.replace('zadanou teplotou', `${cz(r.prah)} °C`).replace('pod zadanou', `pod ${cz(r.prah)} °C`)].filter(Boolean) : [];
    return h('li', null, h('button', { class: `radek radek-tl ${r.aktivni === false ? 'vypnuto' : ''}`, type: 'button', onclick: () => upravitSpotrebu(ctx, n, r) },
      h('div', { class: 'hlavni' }, h('div', { class: 'nazev' }, r.nazev), casti.length ? h('div', { class: 'vedlejsi' }, casti.join(' · ')) : null,
        h('div', { class: 'stitky' }, h('span', { class: `stitek ${r.zdroj === 'doplnit' ? 'oranzovy' : ['stitek', 'mereni'].includes(r.zdroj) ? 'zeleny' : ''}` }, r.aktivni === false ? 'vypnuto' : ZDROJE_HODNOT[r.zdroj] || r.zdroj),
          p?.chyba ? h('span', { class: 'stitek cerveny' }, p.chyba) : p && m ? h('span', { class: 'stitek modry' }, `${nazevMesice(m.obdobi).split(' ')[0]}: ${cz(p.mnozstvi, MEDIA[p.medium].des || (p.mnozstvi < 10 ? 1 : 0))} ${MEDIA[p.medium].jednotka}`) : null)),
      h('b', null, hodnotaText(r, cti))));
  };
  return h('div', null,
    h('p', { class: 'popis' }, 'Z těchhle čísel appka počítá, kolik má myčka spotřebovat. Ťukni a změň je, přepočítá se i minulost. Můžeš přidat vlastní proměnnou nebo spotřebič.'),
    doplnit.length ? h('div', { class: 'pruh varovani' }, `Potřebuju od tebe doplnit: ${doplnit.map((r) => r.nazev).join(', ')}.`) : null,
    h('div', { class: 'tlacitka', style: { margin: '10px 0' } }, h('button', { class: 'tl plne', type: 'button', onclick: () => upravitSpotrebu(ctx, n, null, 'spotrebic') }, '+ Spotřebič'), h('button', { class: 'tl svetle', type: 'button', onclick: () => upravitSpotrebu(ctx, n, null, 'promenna') }, '+ Proměnná')),
    SKUPINY_SPOTREBY.map((s) => {
      const jeho = n.p.radky.filter((r) => (SKUPINY_SPOTREBY.some((x) => x.id === r.skupina) ? r.skupina : 'ostatni') === s.id).sort((a, b) => (a.poradi || 0) - (b.poradi || 0));
      return jeho.length ? h('section', { class: 'karta' }, h('h2', null, `${s.ikona} ${s.nazev}`), h('ul', { class: 'seznam' }, jeho.map(radek))) : null;
    }));
}

/** Úprava nebo přidání proměnné a spotřebiče. Rovnou ukazuje, kolik z toho vychází za poslední měsíc a kolik podle faktur. */
export async function upravitSpotrebu(ctx, n, r, typNovy = 'spotrebic') {
  const typ = r?.typ || typNovy;
  const spotrebic = typ === 'spotrebic';
  const m = n.v.spotreba[n.v.spotreba.length - 1] || n.v.odhady[0] || null;
  const vychozi = VYCHOZI_SPOTREBA.find((x) => x.klic === r?.klic) || null;
  const text = (hodnota, dalsi = {}) => h('input', { class: 'vstup', type: 'text', autocomplete: 'off', value: hodnota ?? '', ...dalsi });
  const ciselne = (hodnota) => text(hodnota == null ? '' : String(hodnota).replace('.', ','), { inputmode: 'decimal' });
  const p = {
    nazev: text(r?.nazev, { maxlength: 120 }), hodnota: text(r?.vzorec || (r?.hodnota == null ? '' : String(r.hodnota).replace('.', ',')), { placeholder: 'číslo nebo vzorec' }), kusu: ciselne(r?.kusu ?? 1), podil: ciselne(r?.podil ?? 100), prah: ciselne(r?.prah ?? 3),
    medium: h('select', { class: 'vstup' }, Object.entries(MEDIA).map(([k, x]) => h('option', { value: k, selected: k === (r?.medium || 'elektrina') }, `${x.ikona} ${x.nazev}`))),
    podle: h('select', { class: 'vstup' }, Object.entries(ZAKLADY).map(([k, x]) => h('option', { value: k, selected: k === (r?.podle || 'hodina') }, x.nazev))),
    skupina: h('select', { class: 'vstup' }, SKUPINY_SPOTREBY.map((s) => h('option', { value: s.id, selected: s.id === (r?.skupina || 'ostatni') }, `${s.ikona} ${s.nazev}`))),
    voda: h('select', { class: 'vstup' }, [['', 'nepočítat zvlášť'], ['studena', 'studená na auta'], ['tepla', 'teplá na auta'], ['osmoza', 'osmóza na auta'], ['odpad', 'odteče bez užitku']].map(([k, x]) => h('option', { value: k, selected: k === (r?.voda_druh || '') }, x))),
    zdroj: h('select', { class: 'vstup' }, Object.entries(ZDROJE_HODNOT).map(([k, x]) => h('option', { value: k, selected: k === (r ? r.zdroj : 'odhad') }, x))), jednotkaText: text(r?.jednotka),
    jednotka: h('select', { class: 'vstup' }), zmekcena: h('input', { type: 'checkbox', checked: Boolean(r?.zmekcena) }), aktivni: h('input', { type: 'checkbox', checked: r?.aktivni !== false }),
    plati_od: h('input', { class: 'vstup', type: 'date', value: r?.plati_od || '' }), plati_do: h('input', { class: 'vstup', type: 'date', value: r?.plati_do || '' }), poznamka: h('textarea', { class: 'vstup', maxlength: 1000, value: r?.poznamka || '' }),
  };
  const mesice = Array.isArray(r?.mesice) ? r.mesice.map((x) => ciselne(x)) : null;
  const jednotky = () => nahrad(p.jednotka, Object.keys(JEDNOTKY[p.medium.value]).map((j) => h('option', { value: j, selected: j === (p.jednotka.value || r?.jednotka) }, j)));
  jednotky();
  const nahled = h('div', { class: 'nahled-vypoctu', 'aria-live': 'polite' });
  const prahPole = pole('Pod kolik °C', p.prah);
  const vodaPole = h('div', null, pole('Jaká voda to je', p.voda), h('label', { class: 'prepinac blok' }, h('b', null, 'Jde přes změkčovač'), p.zmekcena));
  const klicNovy = () => { const z = p.nazev.value.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '_').replace(/^[_\d]+|_+$/g, '').slice(0, 34) || 'polozka'; let k = z.length < 2 ? `${z}_x` : z; for (let i = 2; n.p.radky.some((x) => x.klic === k); i += 1) k = `${z}_${i}`; return k; };
  const sestav = () => {
    const h_ = p.hodnota.value.trim();
    const jeCislo = /^-?[\d\s]+([.,]\d+)?$/.test(h_);
    const puvodni = r ? Object.fromEntries(Object.entries(r).filter(([k]) => !['zmenil', 'zmeneno'].includes(k))) : { klic: klicNovy(), typ, poradi: 900 };
    return { ...puvodni, nazev: p.nazev.value.trim(), skupina: p.skupina.value, hodnota: !mesice && jeCislo ? cislo(h_) : null, vzorec: !mesice && h_ && !jeCislo ? h_ : null, mesice: mesice ? mesice.map((i) => cislo(i.value)) : null, zdroj: p.zdroj.value, poznamka: p.poznamka.value.trim() || null, aktivni: p.aktivni.checked,
      ...(spotrebic ? { medium: p.medium.value, jednotka: p.jednotka.value, podle: p.podle.value, prah: ZAKLADY[p.podle.value].prah ? cislo(p.prah.value) : null, kusu: cislo(p.kusu.value) ?? 1, podil: cislo(p.podil.value) ?? 100, voda_druh: p.medium.value === 'voda' ? p.voda.value || null : null, zmekcena: p.medium.value === 'voda' && p.zmekcena.checked, plati_od: p.plati_od.value || null, plati_do: p.plati_do.value || null } : { jednotka: p.jednotkaText.value.trim() || null }) };
  };
  const prepocti = () => {
    prahPole.hidden = !ZAKLADY[p.podle.value]?.prah;
    vodaPole.hidden = p.medium.value !== 'voda';
    if (!m) return;
    const novy = sestav();
    const radky = [...n.p.radky.filter((x) => x.klic !== novy.klic), novy];
    const vysl = spocitejSpotrebu(radky, m.zaklady);
    const casti = [];
    if (spotrebic) {
      const x = vysl.polozky.find((y) => y.klic === novy.klic);
      const M = MEDIA[novy.medium];
      casti.push(x?.chyba ? h('span', { class: 'chyba-text' }, x.chyba) : x ? `Za ${nazevMesice(m.obdobi)} to dělá ${cz(x.mnozstvi, M.des || (x.mnozstvi < 10 ? 1 : 0))} ${M.jednotka}${m.ceny[novy.medium] ? `, asi ${formatKc(x.mnozstvi * m.ceny[novy.medium])}` : ''}.` : 'V posledním měsíci se nepočítá.');
      const d = r ? dopocitejHodnotu(r.klic, n.p.radky, n.v.spotreba) : null;
      if (d && Math.abs(d.hodnota - Number(r.hodnota)) > Math.abs(Number(r.hodnota)) * 0.05) casti.push(h('div', null, `Podle faktur by vycházelo ${cz(d.hodnota, 2)} ${r.jednotka} (kdyby všechno ostatní sedělo, z ${d.mesicu} měsíců). `, h('button', { class: 'tl text', type: 'button', onclick: () => { p.hodnota.value = String(Math.round(d.hodnota * 100) / 100).replace('.', ','); p.zdroj.value = 'faktura'; prepocti(); } }, 'Použít')));
    } else {
      casti.push(...['elektrina', 'voda', 'teplo'].filter((k) => Math.abs(vysl[k] - m.model[k]) > 0.005 * Math.abs(m.model[k] || 1)).map((k) => h('div', null, `${MEDIA[k].ikona} ${nazevMesice(m.obdobi)}: model ${cz(m.model[k], MEDIA[k].des)} → ${cz(vysl[k], MEDIA[k].des)} ${MEDIA[k].jednotka}`)));
      const pouziva = n.p.radky.filter((x) => x.vzorec && r && new RegExp(`(^|[^a-z0-9_])${r.klic}($|[^a-z0-9_])`).test(x.vzorec));
      if (r) casti.push(h('div', { class: 'vedlejsi' }, pouziva.length ? `Používá: ${pouziva.map((x) => x.nazev).join(', ')}.` : r.skupina === 'hlidani' ? 'Řídí, kdy appka upozorní.' : 'Zatím v žádném vzorci.'));
      const chyba = vysl.chyby.find((c) => !m.model.chyby.some((y) => y.klic === c.klic));
      if (chyba) casti.push(h('span', { class: 'chyba-text' }, `${chyba.nazev}: ${chyba.chyba}`));
    }
    nahrad(nahled, casti);
  };
  for (const i of [p.hodnota, p.kusu, p.podil, p.prah, p.podle, p.voda, p.zmekcena, p.aktivni, p.plati_od, p.plati_do, p.jednotka, ...(mesice || [])]) { i.addEventListener('input', prepocti); i.addEventListener('change', prepocti); }
  p.medium.addEventListener('change', () => { jednotky(); prepocti(); });
  prepocti();
  const zprava = h('div', { 'aria-live': 'polite' });
  const promenneKlice = n.p.radky.filter((x) => x.typ === 'promenna' && x.skupina !== 'hlidani');
  const ok = await panel({
    titulek: r ? r.nazev : spotrebic ? 'Nový spotřebič' : 'Nová proměnná',
    podtitulek: spotrebic ? 'Kolik bere × kusů × podíl × čím se násobí.' : `${r ? `Ve vzorcích: ${r.klic}. ` : ''}Proměnnou můžeš použít ve vzorci spotřebiče.`,
    obsah: (zavrit) => h('div', null,
      pole('Název *', p.nazev),
      spotrebic ? h('div', { class: 'dve-pole' }, pole('Co bere', p.medium), pole('Jednotka', p.jednotka)) : null,
      mesice ? h('div', { class: 'mesice-pole' }, mesice.map((i, k) => pole(nazevMesice(`2026-${String(k + 1).padStart(2, '0')}-01`).split(' ')[0], i)))
        : h('div', { class: 'dve-pole' }, pole(spotrebic ? 'Kolik *' : 'Hodnota *', p.hodnota, spotrebic ? 'číslo, nebo vzorec z proměnných' : 'číslo nebo vzorec'), spotrebic ? pole('Kusů', p.kusu) : pole('Jednotka', p.jednotkaText)),
      spotrebic ? h('div', null, h('div', { class: 'dve-pole' }, pole('Kolik % té doby', p.podil), prahPole), pole('Čím se násobí', p.podle), vodaPole) : null,
      nahled,
      h('div', { class: 'dve-pole' }, pole('Odkud číslo je', p.zdroj), pole('Skupina', p.skupina)),
      h('details', { class: 'jak-hlidam' }, h('summary', null, 'Další nastavení'),
        spotrebic ? h('div', null, h('div', { class: 'dve-pole' }, pole('Platí od', p.plati_od), pole('Platí do', p.plati_do)), h('label', { class: 'prepinac blok' }, h('b', null, 'Počítat'), p.aktivni)) : null, pole('Poznámka', p.poznamka),
        h('p', { class: 'napoveda' }, `Do vzorce můžeš psát čísla, + − * / a závorky a proměnné: ${promenneKlice.map((x) => x.klic).join(', ')}.`)),
      zprava,
      h('button', { class: 'tl plne velke', type: 'button', onclick: async () => {
        const novy = sestav();
        if (!novy.nazev) { p.nazev.classList.add('chyba'); return; }
        if (novy.hodnota == null && !novy.vzorec && !novy.mesice) { p.hodnota.classList.add('chyba'); return; }
        if (novy.vzorec) { try { spocitejVzorec(novy.vzorec, ctiPromenne(n.p.radky, 1)); } catch (e) { nahrad(zprava, h('p', { class: 'chyba-text' }, e.message)); return; } }
        if (novy.mesice?.some((x) => x == null || !Number.isFinite(x))) { nahrad(zprava, h('p', { class: 'chyba-text' }, 'Vyplň všech 12 měsíců.')); return; }
        try { await ctx.data.ulozSpotrebu(novy); zavrit(true); } catch (e) { nahrad(zprava, h('p', { class: 'chyba-text' }, e.message)); }
      } }, 'Uložit'),
      r ? h('div', { class: 'tlacitka', style: { marginTop: '8px' } },
        vychozi && (String(vychozi.hodnota) !== String(r.hodnota == null ? null : Number(r.hodnota)) || vychozi.vzorec !== r.vzorec || Number(vychozi.podil) !== Number(r.podil)) ? h('button', { class: 'tl svetle', type: 'button', onclick: () => zavrit('vychozi') }, 'Vrátit výchozí') : null,
        vychozi ? null : h('button', { class: 'tl text', type: 'button', style: { color: 'var(--cervena)' }, onclick: () => zavrit('smazat') }, 'Smazat')) : null),
  });
  try {
    if (ok === true) { toast('Uloženo, model se přepočítal'); ctx.obnov(); }
    if (ok === 'vychozi') { await ctx.data.ulozSpotrebu({ ...vychozi }); toast('Vráceno na výchozí'); ctx.obnov(); }
    if (ok === 'smazat') {
      if (!await potvrd('Smazat?', `„${r.nazev}“ zmizí z modelu i ze starších měsíců.`, { ano: 'Smazat', nebezpecne: true })) return;
      await ctx.data.smazSpotrebu(r.klic); toast('Smazáno'); ctx.obnov();
    }
  } catch (e) { ctx.chyba(e); }
}
