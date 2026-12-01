// Karta „Provoz teď“: obsazenost boxů z kamer (MyckaCam), vidí ji všichni.
// Síla provozu podle aut za den (velmi slabý do 50 … velmi silný 141+): dnes (odhad celého dne) a včera vedle sebe,
// pro správce pod tím trend za 7 a 30 dní s grafem. Odkaz na podrobný report provozu dostane jen správce.
// Odhad dne bere v úvahu předpověď počasí a den v týdnu (model z provoz_pocasi.json, viz scripts/provoz_pocasi.py).
import { h, nahrad } from '../ui.js';
import {
  stavBoxu, stariOdectu, dnesISO, formatDatum, pridejDny, nazevDne, silaProvozu, trendProvozu, dnyProvozu, urovenProvozu, UROVNE_PROVOZU,
  korekceProvozu,
} from '../logika.js';
import { KAMERY } from '../vychozi.js';

const OBNOVA_MS = 2 * 60 * 1000;   // kamery se odečítají zhruba po pěti minutách
/** priStavu(stav) dostane každé nové načtení z kamer (úvod z něj hlídá sníh a mráz – posyp). */
export function kartaProvozu(ctx, { priStavu } = {}) {
  const karta = h('section', { class: 'karta provoz' },
    h('h2', null, '📹 Provoz teď'), h('p', { class: 'popis' }, 'Načítám z kamer…'));
  const nacti = async () => {
    const [stav, navstevnost, pocasi, model] = await Promise.all([
      ctx.data.provoz().catch(() => null),
      ctx.data.navstevnost ? ctx.data.navstevnost().catch(() => null) : null,
      ctx.data.pocasi ? ctx.data.pocasi().catch(() => null) : null,
      ctx.data.provozPocasi ? ctx.data.provozPocasi().catch(() => null) : null,
    ]);
    vykresli(karta, stav, ctx, navstevnost, { pocasi, model });
    priStavu?.(stav);
  };
  nacti();
  const hlidac = setInterval(() => {
    if (!karta.isConnected) { clearInterval(hlidac); return; }
    if (document.visibilityState === 'visible') nacti();
  }, OBNOVA_MS);
  return karta;
}

function odkazy(ctx) {
  const report = ctx.spravce ? ctx.zaklad?.nastaveni?.spravce_odkaz_report : null;
  return h('div', { class: 'tlacitka provoz-odkazy' },
    h('a', { class: 'tl svetle', href: KAMERY.prehled, target: '_blank', rel: 'noopener' }, 'Přehled a kamery ↗'),
    report ? h('a', { class: 'tl svetle', href: report, target: '_blank', rel: 'noopener noreferrer' }, '📊 Report ↗') : null);
}

/** Síla provozu dnes a včera: auta z kamer teď (nebo z hodinového souboru návštěvnosti), průběh a průměr dne z návštěvnosti,
 *  korekce podle předpovědi počasí a dne v týdnu z modelu provoz_pocasi.json. */
function silaDnes(stav, nav, { pocasi, model } = {}) {
  const dnes = dnesISO();
  const zKamer = stav?.dnes?.prijezdy != null && String(stav.aktualizovano || '').slice(0, 10) === dnes;
  const zeSouboru = nav?.dny?.find((d) => d.den === dnes);
  const souborDnes = zeSouboru && String(nav.aktualizovano || '').slice(0, 10) === dnes;
  const vceraDen = pridejDny(dnes, -1);
  const vcera = nav?.dny?.find((d) => d.den === vceraDen);
  const vceraZKamer = stav?.vcera?.den === vceraDen ? stav.vcera.prijezdy ?? null : null;
  const cas = String((zKamer ? stav.aktualizovano : nav?.aktualizovano) || '').slice(11, 16);
  return silaProvozu({
    aut: zKamer ? stav.dnes.prijezdy : souborDnes ? zeSouboru.aut : null,
    cas,
    hodiny: nav?.hodiny,
    prumer: nav?.na_den ?? stav?.dnes?.prumer_aut_den ?? null,
    vcera: vcera && (vcera.cely || vcera.hodin >= 20) ? vcera.aut : vceraZKamer,
    korekce: korekceProvozu({ kalibrace: model, pocasi, profil: nav?.hodiny, den: dnes, cas }),
  });
}

/** Vliv počasí na dnešní odhad krátce („🌧️ počasí −35 %: déšť, zataženo“) a všechny vlivy pro popisek. */
const procentaText = (p) => `${p > 0 ? '+' : '−'}${Math.abs(p)} %`;
function vlivyPocasi(k) {
  if (!k) return { kratce: null, vse: null };
  const p = k.pocasiProcenta;
  let kratce = null;
  if (k.pocasi && p != null) {
    const smer = k.vlivy.filter((v) => v.klic !== 'volno' && Math.sign(v.procenta) === Math.sign(p) && Math.abs(v.procenta) >= 3)
      .sort((a, b) => Math.abs(b.procenta) - Math.abs(a.procenta));
    kratce = Math.abs(p) < 5 ? '🌤️ počasí běžné'
      : `${smer[0]?.ikona || '🌦️'} počasí ${procentaText(p)}${smer.length ? `: ${smer.slice(0, 2).map((v) => v.nazev).join(', ')}` : ''}`;
  }
  const vse = k.vlivy.filter((v) => v.procenta).map((v) => `${v.nazev} ${procentaText(v.procenta)}`).join(', ');
  return {
    kratce,
    vse: `Odhad podle ${k.pocasi ? 'předpovědi počasí' : 'průměrného počasí (předpověď chybí)'} a dne v týdnu`
      + `${vse ? `: ${vse}` : ''}. Běžný den ${Math.round(k.zaklad)} aut.`,
  };
}

const STUPNICE = UROVNE_PROVOZU.map((u, i) => `${u.kratce.toLowerCase()} ${i === 0 ? `do ${u.max}`
  : u.max === Infinity ? `${UROVNE_PROVOZU[i - 1].max + 1} a víc` : `${UROVNE_PROVOZU[i - 1].max + 1}–${u.max}`}`).join(' · ');
const aut = (n) => `${n} ${n === 1 ? 'auto' : n >= 2 && n <= 4 ? 'auta' : 'aut'}`;
const cz = (x, des = 0) => new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: des }).format(x);
const pruhy = (stupen) => h('div', { class: 'provoz-sila-pruhy', 'aria-hidden': 'true' },
  [1, 2, 3, 4, 5].map((i) => h('i', { class: stupen && i <= stupen ? 'plny' : '' })));

/** Dnes a včera vedle sebe – obojí je vidět pořád. */
function silaUzel(sila) {
  if (!sila) return null;
  const dlazdice = (popisek, uroven, text) => h('div', { class: 'provoz-sila-den', role: 'group', 'aria-label': `${popisek}: ${uroven ? uroven.nazev : 'zatím bez odhadu'}, ${text}` },
    h('span', { class: 'provoz-sila-popisek' }, popisek),
    h('div', { class: 'provoz-sila-uroven' }, pruhy(uroven?.stupen), h('b', null, uroven ? uroven.kratce : '–')),
    h('span', { class: 'provoz-sila-text' }, text));
  const d = sila.dnes;
  const dnesText = !d ? 'kamery dnes nic nehlásí'
    : d.druh === 'den' ? aut(d.aut)
      : d.druh === 'odhad' ? `zatím ${d.aut}, odhad ${d.odhad}${d.hruby ? ' (ráno hrubě)' : ''}`
        : `zatím ${aut(d.aut)}`;
  const vlivy = vlivyPocasi(d?.korekce);
  const dnes = dlazdice('Dnes', d?.uroven, dnesText);
  if (vlivy.vse) {
    dnes.title = vlivy.vse;
    dnes.setAttribute('aria-label', `${dnes.getAttribute('aria-label')}. ${vlivy.vse}`);
    if (vlivy.kratce) dnes.append(h('span', { class: 'provoz-sila-pocasi' }, vlivy.kratce));
  }
  return h('div', { class: 'provoz-sila', title: `Aut za den: ${STUPNICE}` },
    dnes,
    dlazdice('Včera', sila.vcera?.uroven, sila.vcera ? aut(sila.vcera.aut) : 'bez dat z kamer'));
}

/** Pro správce: jak přesný je odhad dne podle počasí (ověřeno na dnech, které model předem neznal). */
function presnostUzel(model) {
  const o = model?.overeni;
  if (!o?.dnu || o.chyba_s == null) return null;
  return h('p', { class: 'provoz-presnost' },
    `🌦️ Odhad dne podle počasí: na ${o.dnu} minulých dnech vyšel v průměru o ${cz(o.chyba_s)} aut vedle, bez počasí o ${cz(o.chyba_bez)}. `
    + 'Ověřeno se změřeným počasím (předpověď přidá svou chybu); model se každý den doučí z měření ČHMÚ a aut z kamer.');
}

/** Trend za 7 a 30 dní (průměr aut za den, úroveň, změna proti předchozímu období) a graf posledních 30 dnů – jen správce. */
function trendUzel(nav) {
  const dnes = dnesISO();
  const tyden = trendProvozu(nav?.dny, dnes, 7);
  const mesic = trendProvozu(nav?.dny, dnes, 30);
  if (!tyden && !mesic) return null;
  const radek = (nazev, t, proti) => (t ? h('div', { class: 'provoz-trend-radek' },
    h('span', { class: 'provoz-trend-nazev' }, nazev),
    pruhy(t.uroven.stupen),
    h('div', { class: 'hlavni' },
      h('b', null, `${t.uroven.kratce} · ∅ ${cz(t.prumer)} aut/den`),
      h('span', null, t.zmena == null ? 'zatím bez předchozího období ke srovnání'
        : `${t.zmena >= 0.005 ? '↑' : t.zmena <= -0.005 ? '↓' : '→'} ${cz(Math.abs(t.zmena * 100))} % proti ${proti} (∅ ${cz(t.predchozi.prumer)})`
        + (t.vynechano ? ` · bez ${t.vynechano} ${t.vynechano === 1 ? 'dne' : 'dnů'} výpadku kamer` : ''))))
    : null);
  return h('div', { class: 'provoz-trend' },
    h('h3', null, '📈 Trend provozu'),
    radek('7 dní', tyden, 'předchozím 7 dnům'),
    radek('30 dní', mesic, 'předchozím 30 dnům'),
    graf(dnyProvozu(nav.dny, dnes, 30), mesic?.prumer));
}

/** Sloupcový graf aut po dnech (posledních 30 celých dnů); ťuknutí nebo najetí ukáže den. */
function graf(dny, prumer) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = (tag, attrs) => { const el = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); return el; };
  const PASMO = 10;
  const SIRKA = dny.length * PASMO;
  const VYSKA = 64;
  const max = Math.max(60, ...dny.map((d) => d.aut || 0)) * 1.1;
  const y = (v) => VYSKA - (v / max) * VYSKA;
  const obr = svg('svg', { viewBox: `0 0 ${SIRKA} ${VYSKA}`, preserveAspectRatio: 'none', class: 'provoz-graf-svg', role: 'img',
    'aria-label': `Auta po dnech za posledních ${dny.length} dní${prumer ? `, průměr ${Math.round(prumer)} za den` : ''}` });
  if (prumer) obr.append(svg('line', { x1: 0, x2: SIRKA, y1: y(prumer), y2: y(prumer), class: 'provoz-graf-prumer' }));
  const sloupce = dny.map((d, i) => {
    const v = d.aut ?? 0;
    const x = i * PASMO + 1;
    const w = PASMO - 2;
    const top = Math.min(y(v), VYSKA - 2);
    const r = Math.min(3, (VYSKA - top) / 2);
    const el = svg('path', {
      d: `M${x},${VYSKA} V${top + r} Q${x},${top} ${x + r},${top} H${x + w - r} Q${x + w},${top} ${x + w},${top + r} V${VYSKA} Z`,
      class: d.platny ? (i >= dny.length - 7 ? 'tyden' : '') : 'vypadek',
    });
    obr.append(el);
    return el;
  });
  const cteni = h('p', { class: 'provoz-graf-cteni', 'aria-live': 'polite' });
  const ukaz = (i) => {
    const d = dny[i];
    sloupce.forEach((el, j) => el.classList.toggle('aktivni', j === i));
    const u = d.platny ? urovenProvozu(d.aut) : null;
    cteni.textContent = `${nazevDne(d.den)} ${formatDatum(d.den)}: ${d.aut == null ? 'kamery neměřily'
      : d.platny ? `${aut(d.aut)} · ${u.kratce.toLowerCase()}` : `${aut(d.aut)} (výpadek kamer, nepočítá se)`}`;
  };
  const zPozice = (e) => {
    const b = obr.getBoundingClientRect();
    ukaz(Math.max(0, Math.min(dny.length - 1, Math.floor(((e.clientX - b.left) / b.width) * dny.length))));
  };
  obr.addEventListener('pointermove', zPozice);
  obr.addEventListener('pointerdown', zPozice);
  ukaz(dny.length - 1);
  return h('div', { class: 'provoz-graf' },
    cteni,
    obr,
    h('div', { class: 'provoz-graf-osa' }, h('span', null, formatDatum(dny[0].den)),
      h('span', null, prumer ? `čára = ∅ ${Math.round(prumer)} aut/den · tmavě posledních 7 dní` : 'tmavě posledních 7 dní'),
      h('span', null, formatDatum(dny.at(-1).den))));
}

function vykresli(karta, s, ctx, nav, { pocasi, model } = {}) {
  const sila = silaDnes(s, nav, { pocasi, model });
  const trend = ctx.spravce ? trendUzel(nav) : null;
  const presnost = ctx.spravce && sila?.dnes?.korekce ? presnostUzel(model) : null;
  if (!s?.boxy?.length) {
    nahrad(karta,
      h('h2', null, '📹 Provoz z kamer'),
      silaUzel(sila),
      trend,
      presnost,
      h('p', { class: 'popis' }, `${sila ? 'Obsazenost boxů' : 'Čísla z kamer'} se teď nenačetla. Celý přehled otevřeš tady:`),
      odkazy(ctx));
    return;
  }
  const stari = stariOdectu(s.aktualizovano);
  const cas = s.aktualizovano?.slice(11, 16);
  const obsazeno = s.boxy.filter((b) => b.stav === 'auto').length;
  const d = s.dnes || {};
  const cisla = [
    [`${obsazeno}/${s.boxy.length}`, 'obsazeno'],
    [d.prijezdy ?? '–', 'aut dnes'],
    [d.prumer_aut_den != null ? Math.round(d.prumer_aut_den) : '–', '∅ za den'],
    [s.delky?.median != null ? `${Math.round(s.delky.median)} min` : '–', 'mytí'],
  ];
  const okoli = s.okoli || {};
  const alarm = s.alarm;
  const alarmPotiz = alarm && (alarm.online === false || alarm.poruch > 0 || (alarm.stav && alarm.stav !== 'ok'));
  nahrad(karta,
    h('div', { class: 'radek', style: { marginBottom: '8px' } },
      h('div', { class: 'hlavni' }, h('h2', null, '📹 Provoz teď')),
      cas ? h('span', { class: 'cas-odectu' }, `odečet ${cas}`) : null),
    stari != null && stari > 20
      ? h('p', { class: 'pruh-varovani' }, `Kamery neposílají data od ${cas}${s.aktualizovano.slice(0, 10) !== dnesISO() ? ` (${formatDatum(s.aktualizovano)})` : ''}.`)
      : null,
    h('div', { class: 'boxy-stav' }, s.boxy.map((b, i) => {
      const st = stavBoxu(b);
      return h('div', { class: `box-stav ${st.trida}`, title: b.jmeno || '' },
        h('b', null, `Box ${i + 1}`), h('span', null, st.text));
    })),
    h('div', { class: 'provoz-cisla' }, cisla.map(([hodnota, popis]) => h('div', null, h('b', null, String(hodnota)), h('span', null, popis)))),
    h('p', { class: 'popis provoz-okoli' },
      `Vysavače: ${okoli.vysavace ? `${okoli.vysavace} ${okoli.vysavace === 1 ? 'auto' : okoli.vysavace < 5 ? 'auta' : 'aut'}` : 'volno'}`,
      ` · Měnička: ${okoli.menicka ? 'někdo u ní' : 'volno'}`),
    alarmPotiz ? h('p', { class: 'pruh-varovani cervene' },
      `🚨 Alarm: ${alarm.online === false ? 'ústředna je nedostupná' : `${alarm.poruch || 1} ${alarm.poruch > 1 ? 'poruchy' : 'porucha'}`}`) : null,
    s.ukazka ? h('p', { class: 'zdroj' }, 'Ukázková čísla: náhled se ke kamerám nepřipojí. Živý stav otevře Přehled a kamery, ostrá appka ho ukazuje sama.') : null,
    // co je teď (vysavače, měnička, alarm) a odkazy na kamery a report patří k živému stavu, ne pod trend (Michal 1. 12.)
    odkazy(ctx),
    silaUzel(sila),
    trend,
    presnost);
}
