// 💸 Náklady (jen správce, Michal 15. 12.: „kompletní sledování všech nákladů … přehledně srovnané … v grafech … každou
// podezřelost vyznačit“). Záložky: Přehled (podezřelosti, náklady po měsících, co zaplatit), Faktury (archiv z e-mailu),
// Lidé (hodiny z docházky a fixy proti fakturám a hotovosti),
// Spotřeba (faktury × model podle motohodin), Trh (burza, parovod, řeka) a Proměnné (místo, kde se model zadává a mění).
// Všechny výpočty jsou v js/naklady.js a js/spotreba.js – stejné běží každé ráno ve funkci trh a hlásí do telefonu.
import { h, toast, prazdne, nahrad } from '../ui.js';
import { hlavicka, obrazovka, pruhUkazky } from './spolecne.js';
import { formatKc, formatDatum, nazevMesice, median, pridejDny } from '../logika.js';
import { vyhodnotNaklady, KATEGORIE, kategorie, cerstvyNalez } from '../naklady.js';
import { sloupce, legenda, BARVY, SEDA } from '../grafy.js';
import { archivFaktur, detailFaktury } from './naklady_faktury.js';
import { prehledSpotreby, prehledTrhu, prehledPromennych } from './naklady_spotreba.js';
import { prehledLidi, KLIC_LIDI } from './naklady_lide.js';

const ZALOZKY = [['prehled', '📊 Přehled', ''], ['faktury', '🧾 Faktury', '/faktury'], ['lide', '👷 Lidé', '/lide'], ['spotreba', '🔬 Spotřeba', '/spotreba'], ['trh', '📈 Trh', '/trh'], ['promenne', '🎛️ Proměnné', '/promenne']];
const IKONY = { cervena: '🔴', oranzova: '🟠', info: 'ℹ️' };
const cz = (x, des = 0) => (x == null ? '–' : new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: des }).format(x));

export async function obrazovkaNaklady(ctx, zalozka = null) {
  if (!ctx.spravce) return h('div', null, hlavicka(ctx, 'Náklady', { zpet: '/vice' }), obrazovka(prazdne('🔒', 'Náklady vidí jen správce.')));
  const tab = ZALOZKY.some(([id]) => id === zalozka) ? zalozka : 'prehled';
  const [p, nav] = await Promise.all([ctx.data.nakladyPodklady(), ctx.data.navstevnost().catch(() => null)]);
  if (p.lide) Object.assign(p.lide, { nastaveni: ctx.zaklad?.nastaveni?.[KLIC_LIDI] || p.lide.nastaveni || null, zaokrouhleni: ctx.zaklad?.nastaveni?.vyplata?.zaokrouhleni_min || 0 });
  const v = vyhodnotNaklady({ ...p, historie: ctx.zaklad?.nastaveni?.spravce_trzby_historie || {}, nav, dnes: ctx.dnes });
  const vim = new Map(p.nalezy.map((n) => [n.klic, n]));
  const n = { p, v, nav, vim, nove: v.nalezy.filter((x) => !vim.has(x.klic)), otevri: (f) => detailFaktury(ctx, n, f) };
  const kontrola = v.rozbor.faktury.filter((f) => f.stav === 'kontrola').length;
  const vaznych = n.nove.filter((x) => x.uroven !== 'info' && cerstvyNalez(x, ctx.dnes)).length;
  const pocty = { prehled: vaznych, faktury: kontrola };
  const obsah = tab === 'faktury' ? archivFaktur(ctx, n) : tab === 'lide' ? prehledLidi(ctx, n) : tab === 'spotreba' ? prehledSpotreby(ctx, n) : tab === 'trh' ? prehledTrhu(ctx, n) : tab === 'promenne' ? prehledPromennych(ctx, n) : prehled(ctx, n);
  return h('div', { class: 'naklady' },
    hlavicka(ctx, 'Náklady', { zpet: '/vice', pod: 'jen pro tebe, částky bez DPH' }),
    obrazovka(
      pruhUkazky(ctx),
      h('nav', { class: 'zalozky' }, ZALOZKY.map(([id, nazev, cesta]) => h('a', { href: `#/naklady${cesta}`, class: tab === id ? 'aktivni' : '' }, nazev, pocty[id] ? h('span', { class: 'pocet cerveny' }, String(pocty[id])) : null))),
      obsah));
}

// =====================================================================
// ⚠️ Podezřelosti
// =====================================================================
/** Karta nálezů. jen = filtr skupiny (na záložkách Spotřeba a Trh), jinak všechny. */
export function kartaNalezu(ctx, n, { jen = null, nadpis = '⚠️ Podezřelosti', zde = null } = {}) {
  const vybrane = n.v.nalezy.filter((x) => !jen || jen(x));
  const nove = vybrane.filter((x) => !n.vim.has(x.klic));
  const ted = nove.filter((x) => cerstvyNalez(x, ctx.dnes));
  // Nahoře to nejvážnější a nejdražší
  const [vazne, info] = [ted.filter((x) => x.uroven !== 'info').sort((a, b) => (a.uroven !== b.uroven ? (a.uroven === 'cervena' ? -1 : 1) : (b.kc || 0) - (a.kc || 0))), ted.filter((x) => x.uroven === 'info')];
  const starsi = nove.filter((x) => !cerstvyNalez(x, ctx.dnes));
  const vim = vybrane.filter((x) => n.vim.has(x.klic));
  const polozka = (x) => {
    const znam = n.vim.get(x.klic);
    const faktura = x.fakturaId ? n.v.rozbor.faktury.find((f) => f.id === x.fakturaId) : null;
    const kam = /^(prirazka|pripojka|teplo|zdrazeni|cenik)/.test(x.klic) ? ['#/naklady/trh', 'Trh'] : x.skupina === 'energie' ? ['#/naklady/spotreba', 'Spotřeba'] : x.klic.startsWith('platby:') ? ['#/naklady/faktury', 'Zařadit'] : x.skupina === 'lide' ? ['#/naklady/lide', 'Lidé'] : null;
    return h('li', { class: `vykyv ${znam ? '' : x.uroven}` },
      h('div', { class: 'vykyv-nazev' }, h('span', { 'aria-hidden': 'true' }, `${znam ? '✔️' : IKONY[x.uroven]} ${x.ikona} `), x.nazev),
      h('div', { class: 'vedlejsi' }, x.text),
      h('div', { class: 'vykyv-akce' },
        faktura ? h('button', { class: 'tl text', type: 'button', onclick: () => n.otevri(faktura) }, 'Otevřít fakturu') : null,
        kam && kam[0] !== zde ? h('a', { class: 'tl text', href: kam[0] }, `${kam[1]} →`) : null,
        h('button', { class: 'tl text', type: 'button', onclick: async () => {
          try { if (znam) await ctx.data.smazNalez(x.klic); else await ctx.data.ulozNalez(x.klic); toast(znam ? 'Zase hlídám' : 'Beru na vědomí, už to neukážu'); ctx.obnov(); } catch (e) { ctx.chyba(e); }
        } }, znam ? 'Vrátit' : '✔ Vím o tom')));
  };
  const skupina = (nazev, seznam) => (seznam.length ? h('details', { class: 'starsi-vykyvy' }, h('summary', null, `${nazev} (${seznam.length})`), h('ul', { class: 'seznam-vykyvu' }, seznam.map(polozka))) : null);
  return h('section', { class: `karta vykyvy ${vazne.length ? 'pozor' : ''}` },
    h('h2', null, nadpis, vazne.length ? h('span', { class: 'pocet' }, String(vazne.length)) : null),
    vazne.length ? h('ul', { class: 'seznam-vykyvu' }, vazne.map(polozka)) : h('p', { class: 'popis' }, '✅ V posledních měsících nic podezřelého.'),
    skupina('Pro informaci', info), skupina('Starší', starsi), skupina('Vím o tom', vim));
}

// =====================================================================
// 📊 Přehled
// =====================================================================
const SKUPINY = [['lide', BARVY[0]], ['energie', BARVY[1]], ['najem', BARVY[2]], ['chemie', BARVY[3]], ['servis', BARVY[4]], ['odpady', BARVY[5]]];

function prehled(ctx, n) {
  const ted = `${ctx.dnes.slice(0, 7)}-01`;
  const minuly = `${pridejDny(ted, -1).slice(0, 7)}-01`;
  const mesice = n.v.naklady.filter((m) => m.mesic <= ted).slice(-12);
  const bez = (kc) => kc / 1.21;   // tržba z počítadel je s DPH
  const m0 = mesice.find((m) => m.mesic === minuly) || null;
  const obvykle = median(mesice.filter((m) => m.mesic < minuly).map((m) => m.celkem));
  const trzba = n.v.trzby[minuly.slice(0, 7)];
  const kZaplaceni = n.v.rozbor.faktury.filter((f) => ['po_splatnosti', 'ceka'].includes(f.platba.stav) && f.stav !== 'vyrazeno').sort((a, b) => ((a.splatnost || a.vystaveno) < (b.splatnost || b.vystaveno) ? -1 : 1));
  const dluh = kZaplaceni.reduce((a, f) => a + Number(f.k_uhrade || f.celkem) * Number(f.kurz || 1), 0);
  const dlazdice = (nazev, hodnota, pod, trida = '') => h('div', { class: `dlazdice-cislo ${trida}` }, h('span', null, nazev), h('b', null, hodnota), pod ? h('small', null, pod) : null);

  let vybrany = (mesice.find((m) => m.mesic === minuly) || mesice[mesice.length - 1])?.mesic || null;
  const graf = h('div', { class: 'graf-obal' });
  const rozpad = h('div');
  const body = mesice.map((m) => ({ id: m.mesic, hodnoty: { ...m.kat, ostatni: Object.entries(m.kat).filter(([k]) => !SKUPINY.some(([s]) => s === k)).reduce((a, [, x]) => a + x, 0) } }));
  const rady = [...SKUPINY.map(([klic, barva]) => ({ klic, barva, nazev: kategorie(klic).nazev })), { klic: 'ostatni', barva: SEDA, nazev: 'Ostatní' }];
  const vykresli = () => {
    nahrad(graf, sloupce(body, rady, { jednotka: 'Kč', vybrany, poVyberu: (id) => { vybrany = id; vykresli(); }, popisek: 'Náklady po měsících podle kategorií' }));
    const m = mesice.find((x) => x.mesic === vybrany);
    nahrad(rozpad, m ? rozpadMesice(ctx, n, m, mesice) : null);
  };
  if (mesice.length) vykresli();

  return h('div', null,
    kartaNalezu(ctx, n),
    h('div', { class: 'dlazdice-cisla' },
      dlazdice(`Náklady za ${nazevMesice(minuly)}`, m0 ? formatKc(m0.celkem) : '–', m0 && obvykle ? `obvykle ${formatKc(obvykle)}` : 'bez DPH'),
      dlazdice('Z tržeb', m0 && trzba ? `${cz((m0.celkem / bez(trzba)) * 100)} %` : '–', trzba ? `tržba ${formatKc(bez(trzba))} bez DPH` : 'výčetka měsíce chybí'),
      dlazdice('Energie', m0?.kat.energie ? formatKc(m0.kat.energie) : '–', m0?.kat.energie && trzba ? `${cz((m0.kat.energie / bez(trzba)) * 100)} % z tržeb` : nazevMesice(minuly)),
      dlazdice('K zaplacení', formatKc(dluh), `${kZaplaceni.length} ${kZaplaceni.length === 1 ? 'faktura' : kZaplaceni.length > 1 && kZaplaceni.length < 5 ? 'faktury' : 'faktur'}, s DPH`, kZaplaceni.some((f) => f.platba.stav === 'po_splatnosti') ? 'pozor' : '')),
    n.v.odhady.length ? h('a', { class: 'odhad-odkaz', href: '#/naklady/spotreba' }, `🔮 Energie za ${nazevMesice(n.v.odhady[n.v.odhady.length - 1].obdobi)} vychází zatím na ${formatKc(n.v.odhady[n.v.odhady.length - 1].celkem)}`,
      n.v.odhady[n.v.odhady.length - 1].celyMesic ? `, za celý měsíc asi ${formatKc(n.v.odhady[n.v.odhady.length - 1].celyMesic)}` : '', ' bez DPH →') : null,
    mesice.length ? h('section', { class: 'karta' },
      h('h2', null, '📊 Náklady po měsících'),
      graf, legenda(rady), rozpad,
      h('p', { class: 'napoveda' }, `Faktury bez DPH podle měsíce, za který jsou, platby z účtu bez faktury a hotové výdaje z výčetek. U lidí se bere měsíc, kdy pracovali, a dokud faktura nepřijde, hodiny z docházky. Platby z účtu znám od ${formatDatum(n.p.ucet?.historie_od, true) || '–'}, starší měsíce proto nemusí být úplné.`))
      : prazdne('💸', 'Zatím žádné náklady.'),
    kZaplaceni.length ? h('section', { class: 'karta' },
      h('h2', null, '⏰ K zaplacení', h('span', { class: 'pocet' }, String(kZaplaceni.length))),
      h('ul', { class: 'seznam' }, kZaplaceni.map((f) => h('li', null, h('button', { class: 'radek radek-tl', type: 'button', onclick: () => n.otevri(f) },
        h('div', { class: 'hlavni' }, h('div', { class: 'nazev' }, f.jmeno), h('div', { class: 'vedlejsi' }, [f.cislo, `splatná ${formatDatum(f.splatnost || f.vystaveno)}`].filter(Boolean).join(' · ')),
          h('div', { class: 'stitky' }, h('span', { class: `stitek ${f.platba.stav === 'po_splatnosti' ? 'cerveny' : f.platba.dni <= 5 ? 'oranzovy' : ''}` }, f.platba.text))),
        h('b', null, formatKc(Number(f.k_uhrade || f.celkem) * Number(f.kurz || 1)))))))) : null);
}

/** Rozpad měsíce po kategoriích; ťuknutím se rozbalí faktury a platby. */
function rozpadMesice(ctx, n, m, mesice) {
  // Obvyklá částka: chemie nebo díly se nekupují každý měsíc, medián by u nich byl skoro nula – proto aspoň průměr
  const ostatni = mesice.filter((x) => x.mesic !== m.mesic && x.mesic < `${ctx.dnes.slice(0, 7)}-01`);
  const obvykleKat = (id) => { const c = ostatni.map((x) => x.kat[id] || 0); return c.length ? Math.max(median(c), c.reduce((a, b) => a + b, 0) / c.length) : 0; };
  const radky = KATEGORIE.filter((k) => m.kat[k.id]).map((k) => ({ ...k, kc: m.kat[k.id], obvykle: obvykleKat(k.id) })).sort((a, b) => b.kc - a.kc);
  return h('div', { class: 'rozpad' },
    h('h3', { class: 'podnadpis' }, nazevMesice(m.mesic), h('b', null, formatKc(m.celkem))),
    radky.map((k) => {
      const vic = k.obvykle > 0 && k.kc > k.obvykle * 1.4 && k.kc - k.obvykle > 3000;
      const barva = SKUPINY.find(([id]) => id === k.id)?.[1] || SEDA;
      return h('details', { class: 'rozpad-radek' },
        h('summary', null, h('i', { style: { background: barva }, 'aria-hidden': 'true' }), h('span', { class: 'hlavni' }, `${k.ikona} ${k.nazev}`, vic ? h('span', { class: 'stitek oranzovy' }, `obvykle ${formatKc(k.obvykle)}`) : null), h('b', null, formatKc(k.kc))),
        h('ul', { class: 'pohyby' }, m.polozky.filter((p) => p.kat === k.id).sort((a, b) => b.kc - a.kc).map((p) => {
          const f = p.zdroj === 'faktura' ? n.v.rozbor.faktury.find((x) => x.id === p.id) : null;
          const text = [p.nazev, f?.cislo, p.datum ? formatDatum(p.datum) : null, p.rozpocitano ? `1/${p.rozpocitano} z faktury` : p.zdroj === 'ucet' && !p.osoba ? 'z účtu, bez faktury' : p.zdroj === 'hotovost' ? 'hotově' : null].filter(Boolean).join(' · ');
          return h('li', null, f ? h('button', { class: 'odkaz-tl', type: 'button', onclick: () => n.otevri(f) }, text) : h('span', null, text), h('b', null, formatKc(p.kc)));
        })));
    }));
}
