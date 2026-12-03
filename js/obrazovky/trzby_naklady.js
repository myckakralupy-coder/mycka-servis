// Náklady (jen správce): výplaty zaměstnancům, nákupy (i ze Michalových peněz – firma mu je dluží, dokud si je
// neproplatí) a další náklady. Každý náklad patří do výčetky jednoho měsíce a propíše se do jejích výdajů,
// do „tržba minus náklad“ v Rozdělení a do Google tabulek.
import { h, panel, potvrd, toast, nahrad } from '../ui.js';
import { hlavicka, obrazovka, pruhUkazky } from './spolecne.js';
import { cteniCisla, dluhFirmy, druhNakladu, DRUHY_NAKLADU, NAZVY_MESICU } from '../logika.js';
import { kc, velke, nazevMesice, datumKratce, rokZAdresy, navigaceTrzeb, poZmeneNakladu } from './trzby_spolecne.js';

const castkaKc = (n) => cteniCisla(n.castka).hodnota;
const nazevNakladu = (n) => [n.komu, n.popis].filter(Boolean).join(' – ') || druhNakladu(n.druh).nazev;

/** Řádek nákladu v seznamu; ťuknutím se otevře úprava. */
export function radekNakladu(ctx, n, { poZmene, ukazMesic = false } = {}) {
  const d = druhNakladu(n.druh);
  const c = cteniCisla(n.castka);
  const vedlejsi = [d.nazev, datumKratce(n.datum), ukazMesic ? `výčetka ${NAZVY_MESICU[n.mesic - 1]}` : null,
    n.ze_svych ? (n.proplaceno ? `ze svého, proplaceno ${datumKratce(n.proplaceno)}` : 'ze svého – k proplacení') : null].filter(Boolean);
  return h('li', null, h('button', {
    class: 'radek trzby-naklad', type: 'button', 'aria-label': `Upravit náklad ${nazevNakladu(n)}`,
    onclick: async () => { if (await formularNakladu(ctx, { naklad: n })) poZmene?.(); },
  },
  h('span', { class: 'trzby-naklad-ikona', 'aria-hidden': 'true' }, d.ikona),
  h('span', { class: 'hlavni' }, h('span', { class: 'nazev' }, nazevNakladu(n)), h('span', { class: 'vedlejsi' }, vedlejsi.join(' · '))),
  h('b', { class: c.chyba ? 'chyba-text' : '' }, c.chyba ? '?' : kc(c.hodnota)),
  n.ze_svych && !n.proplaceno ? h('span', { class: 'stitek oranzovy trzby-naklad-dluh' }, 'dluží') : null));
}

export async function obrazovkaNakladu(ctx) {
  const rok = rokZAdresy(ctx);
  const [naklady, kProplaceni] = await Promise.all([ctx.data.naklady(rok), ctx.data.nakladyKProplaceni().catch(() => [])]);
  const dluh = dluhFirmy(kProplaceni);
  const celkem = naklady.reduce((a, n) => a + castkaKc(n), 0);
  const poDruzich = DRUHY_NAKLADU.map((d) => ({ ...d, castka: naklady.filter((n) => n.druh === d.druh).reduce((a, n) => a + castkaKc(n), 0) }));
  const mesice = [...new Set(naklady.map((n) => n.mesic))].sort((a, b) => b - a);
  const aktualni = rok === Number(ctx.dnes.slice(0, 4)) ? Number(ctx.dnes.slice(5, 7)) : mesice[0];
  const obnov = () => ctx.obnov();
  const pridat = async () => {
    const letos = rok === Number(ctx.dnes.slice(0, 4));
    if (await formularNakladu(ctx, letos ? {} : { rok, mesic: 12 })) obnov();
  };
  const proplatit = async (polozky) => {
    const soucet = polozky.reduce((a, n) => a + n.castkaKc, 0);
    if (!await potvrd(`Proplaceno ${kc(soucet)}?`, polozky.length === 1 ? `„${nazevNakladu(polozky[0])}“ – vzal sis to dnes z tržby.` : `${polozky.length} nákupů ze tvých peněz – vzal sis je dnes z tržby.`, { ano: 'Proplaceno' })) return;
    try {
      for (const { castkaKc: _c, ...n } of polozky) await ctx.data.ulozNaklad({ ...n, proplaceno: ctx.dnes });
      toast('Proplaceno ✓');
      poZmeneNakladu(ctx, polozky.map((n) => ({ rok: n.rok, mesic: n.mesic })));
      obnov();
    } catch (e) { ctx.chyba(e); }
  };

  return h('div', null,
    hlavicka(ctx, 'Tržby', { pod: 'Náklady – jen pro tebe' }),
    obrazovka(
      pruhUkazky(ctx),
      navigaceTrzeb('naklady', rok, `${kc(celkem)} za rok`),
      h('button', { class: 'tl plne velke trzby-pridat', type: 'button', onclick: pridat }, '+ Přidat náklad'),
      dluh.celkem ? h('section', { class: 'karta trzby-dluh' },
        h('h2', null, '💸 Firma ti dluží', h('b', null, kc(dluh.celkem))),
        h('p', { class: 'popis' }, 'Nákupy, které jsi zaplatil ze svých peněz. Až si je vezmeš z tržby, odklikni je.'),
        h('ul', { class: 'seznam' }, dluh.polozky.map((n) => h('li', { class: 'radek' },
          h('div', { class: 'hlavni' }, h('div', { class: 'nazev' }, nazevNakladu(n)),
            h('div', { class: 'vedlejsi' }, [datumKratce(n.datum), `výčetka ${nazevMesice(n.rok, n.mesic)}`].filter(Boolean).join(' · '))),
          h('b', null, kc(n.castkaKc)),
          h('button', { class: 'tl svetle', type: 'button', 'aria-label': `Proplaceno ${nazevNakladu(n)}`, onclick: () => proplatit([n]) }, '✓')))),
        dluh.polozky.length > 1 ? h('button', { class: 'tl zelene plne', type: 'button', onclick: () => proplatit(dluh.polozky) },
          `Proplaceno všechno (${kc(dluh.celkem)})`) : null) : null,
      celkem ? h('section', { class: 'karta trzby-naklady-rok' },
        h('div', { class: 'trzby-naklady-druhy' }, poDruzich.filter((d) => d.castka).map((d) => h('div', null,
          h('span', null, `${d.ikona} ${d.nazev}`), h('b', null, kc(d.castka)))))) : null,
      mesice.length ? mesice.map((m) => {
        const polozky = naklady.filter((n) => n.mesic === m);
        return h('details', { class: 'karta trzby-oddil trzby-naklady-mesic', open: m === aktualni },
          h('summary', null, h('span', { 'aria-hidden': 'true' }, '🗓️'), h('span', { class: 'trzby-oddil-nazev' }, velke(NAZVY_MESICU[m - 1])),
            h('b', null, kc(polozky.reduce((a, n) => a + castkaKc(n), 0)))),
          h('ul', { class: 'seznam trzby-naklady-seznam' }, polozky.map((n) => radekNakladu(ctx, n, { poZmene: obnov }))),
          h('div', { class: 'tlacitka' },
            h('button', { class: 'tl svetle', type: 'button', onclick: async () => { if (await formularNakladu(ctx, { rok, mesic: m })) obnov(); } }, '+ Do tohohle měsíce'),
            h('a', { class: 'tl text', href: `#/trzby/${rok}-${m}` }, 'Výčetka měsíce →')));
      }) : h('section', { class: 'karta' }, h('p', { class: 'popis' }, `V roce ${rok} zatím žádné náklady.`))));
}

/**
 * Formulář nákladu (nový nebo úprava). Vrací true, když se něco uložilo nebo smazalo.
 * Nový: rok a mesic = do které výčetky patří (z výčetky měsíce), jinak letošní měsíc a dnešní datum.
 */
export async function formularNakladu(ctx, { naklad = null, rok = null, mesic = null } = {}) {
  const dnes = ctx.dnes;
  const tedRok = Number(dnes.slice(0, 4));
  const tedMesic = Number(dnes.slice(5, 7));
  const proDnes = !naklad && (rok == null || (rok === tedRok && mesic === tedMesic));
  const n = naklad ? structuredClone(naklad) : {
    rok: rok ?? tedRok, mesic: mesic ?? tedMesic, datum: proDnes ? dnes : null,
    druh: 'obsluha', castka: '', popis: '', komu: '', ze_svych: false, proplaceno: null,
  };
  const puvodniMesic = naklad ? { rok: naklad.rok, mesic: naklad.mesic } : null;
  let mesicRucne = !proDnes;
  let zeSvychRucne = Boolean(naklad);

  const druhy = h('div', { class: 'trzby-druhy', role: 'radiogroup', 'aria-label': 'Druh nákladu' });
  const komuSeznam = h('div', { class: 'trzby-komu' });
  const komu = h('input', { class: 'vstup', value: n.komu || '', 'aria-label': 'Komu / kdo', autocomplete: 'off' });
  const komuPopis = h('span');
  const castka = h('input', { class: 'vstup trzby-vstup', inputmode: 'tel', value: n.castka || '', placeholder: 'Kč', 'aria-label': 'Částka v Kč', autocomplete: 'off', 'data-pole': 'castka' });
  const castkaSouhrn = h('small', { class: 'trzby-pole-souhrn' });
  const datum = h('input', { class: 'vstup', type: 'date', value: n.datum || '', 'aria-label': 'Datum platby' });
  const vycetka = h('input', { class: 'vstup', type: 'month', value: `${n.rok}-${String(n.mesic).padStart(2, '0')}`, 'aria-label': 'Patří do výčetky měsíce' });
  const popis = h('input', { class: 'vstup', value: n.popis || '', placeholder: 'Za co (nepovinné)', 'aria-label': 'Za co', maxlength: 300 });
  const zeSvych = h('input', { type: 'checkbox', checked: Boolean(n.ze_svych) });
  const proplaceno = h('input', { class: 'vstup', type: 'date', value: n.proplaceno || '', 'aria-label': 'Kdy proplaceno' });
  const proplacenoBlok = h('div', { class: 'pole' }, h('span', null, 'Proplaceno (vzal sis to z tržby)'),
    h('div', { class: 'trzby-radek-vstup' }, proplaceno,
      h('button', { class: 'tl svetle', type: 'button', onclick: () => { proplaceno.value = dnes; } }, 'Dnes')),
    h('small', { class: 'vedlejsi' }, 'Prázdné = firma ti to ještě dluží.'));
  const zprava = h('div', { 'aria-live': 'polite' });
  const zamestnanci = (ctx.zaklad.osoby || []).filter((o) => o.aktivni !== false && o.role !== 'spravce').map((o) => o.jmeno);

  const vykresli = () => {
    nahrad(druhy, DRUHY_NAKLADU.map((d) => h('button', {
      type: 'button', role: 'radio', 'aria-checked': String(n.druh === d.druh), class: n.druh === d.druh ? 'vybrany' : '',
      onclick: () => {
        n.druh = d.druh;
        if (!zeSvychRucne) zeSvych.checked = d.druh === 'rezie';
        vykresli();
      },
    }, h('span', { 'aria-hidden': 'true' }, d.ikona), h('b', null, d.nazev), h('small', null, d.napoveda))));
    nahrad(komuPopis, n.druh === 'obsluha' ? 'Komu' : n.druh === 'rezie' ? 'Kdo nakoupil (nepovinné)' : 'Komu / kdo (nepovinné)');
    komu.placeholder = n.druh === 'obsluha' ? 'Jméno' : '';
    nahrad(komuSeznam, (n.druh === 'obsluha' || n.druh === 'rezie' ? zamestnanci : []).map((j) => h('button', {
      type: 'button', class: `stitek${komu.value === j ? ' zeleny' : ''}`, onclick: () => { komu.value = j; vykresli(); },
    }, j)));
    proplacenoBlok.hidden = !zeSvych.checked;
  };
  const ukazCastku = () => {
    const r = cteniCisla(castka.value);
    castka.classList.toggle('chyba', Boolean(r.chyba));
    castkaSouhrn.classList.toggle('chyba-text', Boolean(r.chyba));
    castkaSouhrn.textContent = r.chyba || (r.casti.length > 1 ? `= ${kc(r.hodnota)}` : '');
  };
  castka.addEventListener('input', ukazCastku);
  komu.addEventListener('input', vykresli);
  zeSvych.addEventListener('change', () => { zeSvychRucne = true; vykresli(); });
  datum.addEventListener('change', () => { if (!mesicRucne && datum.value) vycetka.value = datum.value.slice(0, 7); });
  vycetka.addEventListener('change', () => { mesicRucne = true; });
  vykresli();
  ukazCastku();

  const ulozit = async (zavrit) => {
    const text = castka.value.replace(/[\s ]/g, '').replace(/^=/, '');
    const r = cteniCisla(text);
    const m = /^(\d{4})-(\d{2})$/.exec(vycetka.value);
    if (r.chyba || !r.hodnota) { nahrad(zprava, h('p', { class: 'chyba-text' }, r.chyba || 'Zadej částku.')); castka.focus(); return; }
    if (!m) { nahrad(zprava, h('p', { class: 'chyba-text' }, 'Vyber měsíc výčetky.')); return; }
    if (n.druh === 'obsluha' && !komu.value.trim() && !popis.value.trim()) { nahrad(zprava, h('p', { class: 'chyba-text' }, 'U výplaty napiš, komu.')); komu.focus(); return; }
    const novy = {
      ...(naklad?.id ? { id: naklad.id } : {}),
      rok: Number(m[1]), mesic: Number(m[2]), datum: datum.value || null, druh: n.druh, castka: text,
      popis: popis.value.trim(), komu: komu.value.trim(), ze_svych: zeSvych.checked,
      proplaceno: zeSvych.checked ? (proplaceno.value || null) : null,
    };
    try {
      const v = await ctx.data.ulozNaklad(novy);
      toast(v?.vFronte ? 'Uloženo v telefonu – odešle se, až bude signál.' : 'Náklad uložen ✓');
      poZmeneNakladu(ctx, [puvodniMesic, { rok: novy.rok, mesic: novy.mesic }].filter(Boolean));
      zavrit(true);
    } catch (e) { nahrad(zprava, h('p', { class: 'chyba-text' }, e.message)); }
  };
  const smazat = async (zavrit) => {
    if (!await potvrd('Smazat náklad?', `${nazevNakladu(naklad)}, ${kc(castkaKc(naklad))}. Zmizí i z výčetky ${nazevMesice(naklad.rok, naklad.mesic)}.`, { ano: 'Smazat', nebezpecne: true })) return;
    try {
      await ctx.data.smazNaklad(naklad.id);
      toast('Náklad smazán');
      poZmeneNakladu(ctx, [puvodniMesic]);
      zavrit(true);
    } catch (e) { nahrad(zprava, h('p', { class: 'chyba-text' }, e.message)); }
  };

  return Boolean(await panel({
    titulek: naklad ? 'Upravit náklad' : 'Nový náklad',
    podtitulek: 'Propíše se do výdajů výčetky a do rozdělení (i do Google tabulky Rozdělení financí).',
    obsah: (zavrit) => h('div', { class: 'trzby-formular-nakladu' },
      druhy,
      h('label', { class: 'pole' }, komuPopis, komu), komuSeznam,
      h('label', { class: 'pole' }, h('span', null, 'Částka (Kč, i 1150+1100)'), castka, castkaSouhrn),
      h('div', { class: 'trzby-dve-pole' },
        h('label', { class: 'pole' }, h('span', null, 'Datum'), datum),
        h('label', { class: 'pole' }, h('span', null, 'Do výčetky'), vycetka)),
      h('label', { class: 'pole' }, h('span', null, 'Za co'), popis),
      h('label', { class: 'prepinac trzby-ze-svych' }, zeSvych, h('span', null, h('b', null, 'Zaplatil jsem ze svých peněz'), h('small', null, 'firma ti to dluží, dokud si to neproplatíš'))),
      proplacenoBlok,
      zprava,
      h('button', { class: 'tl zelene velke plne', type: 'button', onclick: () => ulozit(zavrit) }, 'Uložit'),
      naklad ? h('button', { class: 'tl text', type: 'button', style: { marginTop: '8px', color: 'var(--cervena)' }, onclick: () => smazat(zavrit) }, 'Smazat náklad') : null),
  }));
}
