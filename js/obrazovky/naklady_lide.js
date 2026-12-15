// 👷 Lidé (Náklady → Lidé, jen správce, Michal 15. 12. 2026): kolik který člověk za měsíc stál a jestli jeho faktura sedí
// s hodinami z docházky. Dole se nastavuje, jak se kdo platí: který dodavatel z archivu to je, fix k hodinám a samostatná
// platba. Počítá js/lide.js, nastavení je v nastaveni.spravce_lide_naklady (do veřejného repozitáře nic).
import { h, panel, potvrd, toast, prazdne, nahrad } from '../ui.js';
import { formatKc, formatDatum, nazevMesice, pridejDny } from '../logika.js';
import { pravidloOsoby, popisVypoctu } from '../lide.js';
import { sloupce, legenda, BARVY, SEDA } from '../grafy.js';

export const KLIC_LIDI = 'spravce_lide_naklady';
const cz = (x, des = 0) => new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: des }).format(x);
const cislo = (v) => { const t = String(v ?? '').replace(/\s/g, '').replace(/[−–]/g, '-').replace(',', '.'); return t === '' ? 0 : Number(t); };
const pole = (popis, prvek, pod = null) => h('label', { class: 'pole blok' }, h('div', { class: 'label' }, popis), prvek, pod ? h('small', { class: 'vedlejsi' }, pod) : null);

/** Štítek, jak to s člověkem za měsíc je. */
function stitekStavu(r, minuly) {
  const rozdil = Math.abs(r.rozdil || 0);
  const [trida, text] = {
    sedi: ['zeleny', '✅ faktura sedí s hodinami'], vic: ['oranzovy', `🟠 faktura o ${formatKc(rozdil)} vyšší než hodiny`], min: ['modry', `faktura o ${formatKc(rozdil)} nižší než hodiny`],
    neodecteno: ['oranzovy', `🟠 neodečtené ${formatKc(-r.fix)}`], ceka: ['modry', '⏳ faktura ještě nepřišla'], chybi: [r.mesic >= minuly ? 'oranzovy' : '', '📭 faktura v archivu není'],
    bezi: ['modry', 'měsíc ještě běží'], hotove: r.vyplaceno ? ['zeleny', `💵 hotově ${formatKc(r.vyplaceno)}, sedí`] : ['modry', '💵 hotově, ve výčetce zatím není'],
    hotove_jinak: ['oranzovy', `💵 hotově ${formatKc(r.vyplaceno)}, hodiny dělají ${formatKc(r.hodinyKc)}`],
  }[r.stav];
  return h('span', { class: `stitek ${trida}` }, text);
}

export function prehledLidi(ctx, n) {
  const lide = n.v.lide;
  const ted = `${ctx.dnes.slice(0, 7)}-01`;
  const minuly = `${pridejDny(ted, -1).slice(0, 7)}-01`;
  const mesice = (lide?.mesice || []).slice(-12);
  const nastavit = kartaNastaveni(ctx, n);
  if (!mesice.length) return h('div', null, prazdne('👷', 'Nejdřív dole nastav, jak se kdo platí. Pak tu uvidíš, kolik kdo stál a jestli faktury sedí s docházkou.'), nastavit);

  // Barva patří člověku, ne pořadí v měsíci; ostatní hotové výplaty (výpomoc) šedě
  const lidi = [...new Map(mesice.flatMap((m) => m.lide).map((r) => [r.osoba_id, r.jmeno])).entries()]
    .map(([id, jmeno]) => ({ id, jmeno, kc: mesice.reduce((a, m) => a + (m.lide.find((r) => r.osoba_id === id)?.naklad || 0), 0) })).sort((a, b) => b.kc - a.kc);
  const rady = lidi.slice(0, BARVY.length).map((x, i) => ({ klic: x.id, barva: BARVY[i], nazev: x.jmeno }));
  const ostatni = (mesic) => Math.max(0, Math.round((n.v.naklady.find((m) => m.mesic === mesic)?.kat.lide || 0) - (lide.mesice.find((m) => m.mesic === mesic)?.celkem || 0)));
  if (mesice.some((m) => ostatni(m.mesic) > 0)) rady.push({ klic: 'ostatni', barva: SEDA, nazev: 'Ostatní' });
  const body = mesice.map((m) => ({ id: m.mesic, hodnoty: { ...Object.fromEntries(m.lide.map((r) => [r.osoba_id, r.naklad])), ostatni: ostatni(m.mesic) } }));

  let vybrany = mesice.some((m) => m.mesic === minuly) ? minuly : mesice[mesice.length - 1].mesic;
  const graf = h('div', { class: 'graf-obal' });
  const rozpis = h('div');
  const vykresli = () => {
    nahrad(graf, sloupce(body, rady, { jednotka: 'Kč', vybrany, poVyberu: (id) => { vybrany = id; vykresli(); }, popisek: 'Náklady na lidi po měsících' }));
    nahrad(rozpis, rozpisMesice(ctx, n, mesice.find((m) => m.mesic === vybrany), { minuly, ostatni: ostatni(vybrany) }));
  };
  vykresli();
  return h('div', null,
    h('section', { class: 'karta' },
      h('h2', null, '👷 Lidé po měsících'),
      graf, legenda(rady), rozpis,
      h('p', { class: 'napoveda' }, 'Počítá se podle měsíce, kdy se pracovalo. Dokud faktura nepřijde, beru hodiny z docházky a fix. Hotové výplaty beru z výčetky, v posledních dvou měsících aspoň tolik, kolik dělají hodiny.')),
    nastavit);
}

function rozpisMesice(ctx, n, m, { minuly, ostatni }) {
  const radek = (r) => {
    const f = r.faktury[r.faktury.length - 1] || null;
    return h('details', { class: 'rozpad-radek lide-radek' },
      h('summary', null,
        h('span', { class: 'hlavni' }, h('b', null, r.jmeno), h('small', null, `${cz(r.hodin, 1)} h${r.sazba ? ` × ${formatKc(r.sazba)}` : ''}${r.fix > 0 ? ` + fix ${formatKc(r.fix)}` : ''}`), stitekStavu(r, minuly)),
        h('b', null, formatKc(r.naklad))),
      h('ul', { class: 'pohyby' },
        h('li', null, h('span', null, popisVypoctu(r)), h('b', null, formatKc(r.zpusob === 'hotove' ? r.hodinyKc : r.ocekavano))),
        r.faktury.map((x) => h('li', null, h('button', { class: 'odkaz-tl', type: 'button', onclick: () => n.otevri(x) }, `Faktura ${x.cislo || ''} · ${formatDatum(x.vystaveno)}${x.platba?.text ? ` · ${x.platba.text}` : ''}`), h('b', null, formatKc(Number(x.zaklad_kc))))),
        r.platbyUctu.map((x) => h('li', null, h('span', null, `Fix na účet · ${formatDatum(x.datum)}`), h('b', null, formatKc(-Number(x.castka))))),
        !r.platbyUctu.length && r.ucet > 0 ? h('li', null, h('span', null, r.uctuChybi ? 'Fix na účet · platbu zatím nevidím' : 'Fix na účet'), h('b', null, formatKc(r.ucet))) : null,
        r.zpusob === 'hotove' && r.vyplaceno ? h('li', null, h('span', null, 'Vyplaceno hotově podle výčetky'), h('b', null, formatKc(r.vyplaceno))) : null,
        r.rozdil != null && f ? h('li', null, h('span', null, 'Rozdíl faktury proti hodinám'), h('b', null, `${r.rozdil > 0 ? '+' : ''}${formatKc(r.rozdil)}`)) : null),
      h('div', { class: 'vykyv-akce' },
        h('a', { class: 'tl text', href: `#/dochazka/${r.osoba_id}` }, 'Docházka →'),
        h('button', { class: 'tl text', type: 'button', onclick: () => upravitPravidlo(ctx, n, { id: r.osoba_id, jmeno: r.jmeno }) }, 'Jak se platí')));
  };
  return h('div', { class: 'rozpad' },
    h('h3', { class: 'podnadpis' }, nazevMesice(m.mesic), h('b', null, formatKc(m.celkem + ostatni))),
    [...m.lide].sort((a, b) => b.naklad - a.naklad).map(radek),
    ostatni ? h('p', { class: 'popis' }, `K tomu ${formatKc(ostatni)} dalších hotových výplat z výčetky (výpomoc a podobně).`) : null);
}

/** Jak se kdo platí (dnes platné pravidlo) – ťuknutím se upraví. */
function kartaNastaveni(ctx, n) {
  const nastaveni = n.p.lide?.nastaveni || {};
  const osoby = (n.p.lide?.osoby || []).filter((o) => o.role !== 'nahled' && (o.aktivni || nastaveni.lide?.[o.id]));
  const popis = (p) => {
    if (!p) return 'ještě nenastaveno';
    if (p.zpusob === 'hotove') return 'hotově podle hodin, z výčetky';
    if (p.zpusob === 'nic') return 'už se neplatí';
    const d = (n.p.dodavatele || []).find((x) => x.klic === p.dodavatel);
    const fix = Number(p.fix) || 0;
    return [`faktura${d ? ` (${d.nazev})` : ''}: hodiny${fix > 0 ? ` + ${formatKc(fix)}` : fix < 0 ? ` − ${formatKc(-fix)}` : ''}`, Number(p.ucet) ? `zvlášť na účet ${formatKc(p.ucet)}` : null, p.popis].filter(Boolean).join(', ');
  };
  return h('details', { class: 'karta faktury-mesic', open: !osoby.some((o) => nastaveni.lide?.[o.id]) },
    h('summary', null, h('span', null, '⚙️ Jak se kdo platí')),
    h('p', { class: 'popis' }, 'Sazba je ve Správě → Lidé, tady je způsob, dodavatel z archivu faktur a fix.'),
    h('ul', { class: 'seznam' }, osoby.map((o) => h('li', null, h('button', { class: 'radek radek-tl', type: 'button', onclick: () => upravitPravidlo(ctx, n, o) },
      h('div', { class: 'hlavni' }, h('div', { class: 'nazev' }, o.jmeno), h('div', { class: 'vedlejsi' }, popis(pravidloOsoby(nastaveni, o.id, ctx.dnes)))))))));
}

async function uloz(ctx, nove) {
  await ctx.data.ulozNastaveni(KLIC_LIDI, nove);
  if (ctx.zaklad?.nastaveni) ctx.zaklad.nastaveni[KLIC_LIDI] = nove;
}

async function upravitPravidlo(ctx, n, o) {
  const nastaveni = n.p.lide?.nastaveni || {};
  const rady = [...(nastaveni.lide?.[o.id] || [])].sort((a, b) => (a.od < b.od ? 1 : -1));
  const p = pravidloOsoby(nastaveni, o.id, ctx.dnes) || { od: ctx.dnes.slice(0, 7), zpusob: 'faktura', dodavatel: '', fix: 0, ucet: 0, ucetDodavatel: '', popis: '' };
  const dod = [...(n.p.dodavatele || [])].sort((a, b) => (a.kategorie === 'lide' ? 0 : 1) - (b.kategorie === 'lide' ? 0 : 1) || a.nazev.localeCompare(b.nazev, 'cs'));
  const volbyDod = (vybrany, prazdna) => [h('option', { value: '' }, prazdna), ...dod.map((d) => h('option', { value: d.klic, selected: d.klic === vybrany || null }, d.nazev))];
  const zpusob = h('select', { class: 'vstup' }, [['faktura', '🧾 Faktura'], ['hotove', '💵 Hotově'], ['nic', 'Už se neplatí']].map(([id, t]) => h('option', { value: id, selected: id === p.zpusob || null }, t)));
  const dodavatel = h('select', { class: 'vstup' }, volbyDod(p.dodavatel, 'vyber…'));
  const fix = h('input', { class: 'vstup', type: 'text', inputmode: 'text', value: p.fix ? String(p.fix) : '', placeholder: '0' });
  const ucet = h('input', { class: 'vstup', type: 'text', inputmode: 'numeric', value: p.ucet ? String(p.ucet) : '', placeholder: '0' });
  const ucetDodavatel = h('select', { class: 'vstup' }, volbyDod(p.ucetDodavatel, 'nehlídat'));
  const popis = h('input', { class: 'vstup', type: 'text', value: p.popis || '', maxlength: '80', placeholder: 'třeba marketing a správa' });
  const od = h('input', { class: 'vstup', type: 'month', value: ctx.dnes.slice(0, 7), max: '2099-12' });
  const jenFaktura = h('div', null,
    pole('Dodavatel v archivu faktur', dodavatel, 'Podle toho poznám, čí faktura to je.'),
    pole('Fix na faktuře k hodinám (Kč)', fix, 'Přičte se k hodinám. Když se na faktuře odečítá, dej minus.'),
    pole('Samostatná platba na účet každý měsíc (Kč)', ucet), pole('Jak tu platbu poznám', ucetDodavatel, 'Záznam v adresáři dodavatelů s číslem toho účtu.'),
    pole('Za co je fix', popis));
  const prepni = () => { jenFaktura.hidden = zpusob.value !== 'faktura'; };
  zpusob.onchange = prepni;
  prepni();
  const chyba = h('div', { class: 'chyba-text', role: 'alert' });
  let novy = null;
  const akce = await panel({
    titulek: `${o.jmeno}: jak se platí`,
    podtitulek: rady.length ? `Teď platí nastavení od ${nazevMesice(`${p.od}-01`)}.` : 'Podle toho spočítám, kolik má být na faktuře.',
    obsah: (zavrit) => h('div', null,
      pole('Způsob', zpusob), jenFaktura, pole('Platí od měsíce', od, rady.length ? `Starší měsíce zůstanou, jak byly. Když opravuješ chybu, dej ${nazevMesice(`${p.od}-01`)}.` : 'Třeba první měsíc, za který je v appce celá docházka.'), chyba,
      h('button', { class: 'tl plne velke', type: 'button', onclick: () => {
        const [f, u] = [cislo(fix.value), cislo(ucet.value)];
        if (!/^\d{4}-\d{2}$/.test(od.value)) { chyba.textContent = 'Vyber měsíc, od kdy to platí.'; return; }
        if (zpusob.value === 'faktura' && (!Number.isFinite(f) || !Number.isFinite(u) || u < 0)) { chyba.textContent = 'Částky napiš jako čísla v korunách.'; return; }
        novy = zpusob.value === 'faktura'
          ? { od: od.value, zpusob: 'faktura', dodavatel: dodavatel.value || null, fix: f, ucet: u, ucetDodavatel: ucetDodavatel.value || null, popis: popis.value.trim() || null }
          : { od: od.value, zpusob: zpusob.value };
        zavrit('ulozit');
      } }, 'Uložit'),
      rady.length > 1 ? h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Jak to šlo za sebou'), h('ul', { class: 'pohyby' }, rady.map((r) => h('li', null,
        h('span', null, `od ${nazevMesice(`${r.od}-01`)}: ${r.zpusob === 'faktura' ? `faktura, fix ${formatKc(Number(r.fix) || 0)}` : r.zpusob === 'hotove' ? 'hotově' : 'už se neplatí'}`),
        h('button', { class: 'tl text', type: 'button', onclick: () => { novy = { smazat: r.od }; zavrit('ulozit'); } }, 'Smazat'))))) : null),
  });
  if (akce !== 'ulozit' || !novy) return;
  if (novy.smazat && !await potvrd('Smazat řádek?', `Platnost od ${nazevMesice(`${novy.smazat}-01`)} zmizí a počítat se bude podle předchozího.`, { ano: 'Smazat' })) return;
  const zbytek = rady.filter((r) => r.od !== (novy.smazat || novy.od));
  const nove = { ...nastaveni, lide: { ...(nastaveni.lide || {}), [o.id]: (novy.smazat ? zbytek : [...zbytek, novy]).sort((a, b) => (a.od < b.od ? -1 : 1)) } };
  try { await uloz(ctx, nove); toast('Uloženo'); ctx.obnov(); } catch (e) { ctx.chyba(e); }
}
