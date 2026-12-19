// Podněty ke zlepšení, nápady (Michal 19. 12.: „Udělej mi do appky sekci Podněty k zlepšení, nápady. Ať nám můžou psát
// připomínky zaměstnanci“ a „ať je vidět, kdo s čím přišel, ať se mohou předhánět“). Píše i vidí každý z týmu (db/056),
// nahoře je pořadí podle uskutečněných nápadů. Správce dá stav a může odpovědět; autor dostane odpověď do telefonu.
// Soukromý podnět („možnost dát podnět tak, aby to nikdo neviděl, jen mě“) pošle databáze jen správci a autorovi. V appce
// je zvlášť a sbalený, bez textu na úvodu, ať ho nikdo nepřečte přes rameno.
// Na úvodu má celý tým kartu Nápady týmu („dej to viditelně“): kdo vede a co kdo navrhl naposledy, soukromé nikdy.
import { h, ikona, nahrad, panel, potvrd, prazdne, toast, vyber } from '../ui.js';
import { hlavicka, obrazovka, pruhUkazky } from './spolecne.js';
import { STAVY_PODNETU, jmenaSpravcu, stavPodnetu, roztridPodnety, podnetyNaUvod, poradiNapadu, textNapadu } from '../logika.js';
import { kdyNahlaseno } from './hlaseni.js';

const MAX_TEXT = 4000;
const jeMuj = (ctx, p) => p.osoba_id === ctx.ja?.id;
const kdoKdy = (ctx, p) => [h('b', { class: 'podnet-autor' }, jeMuj(ctx, p) ? 'Ty' : ctx.jmeno(p.osoba_id)), ` · ${kdyNahlaseno(p.vytvoreno)}`];
const stitek = (p) => {
  const [, text, barva] = stavPodnetu(p.stav);
  return h('span', { class: `stitek ${barva}` }, text);
};
const spravci = (ctx) => jmenaSpravcu(ctx.zaklad?.osoby);
/** Komu podnět ukázat: celému týmu (předvybrané), nebo jen správci. */
const volbaViditelnosti = (ctx, soukromy = false) => vyber([['tym', '👥 Celý tým'], ['soukrome', `🔒 Jen ${spravci(ctx)}`]],
  { vybrane: [soukromy ? 'soukrome' : 'tym'], jednaJedina: true });
const jeSoukrome = (volba) => volba.hodnoty()[0] === 'soukrome';
const kdoUvidi = (ctx, soukromy) => (soukromy ? `Uvidíš to jen ty a ${spravci(ctx)}. Do pořadí nápadů se to nepočítá.`
  : 'Uvidí to celý tým, i kdo s tím přišel.');

/** Řádky pořadí: medaile, kdo, kolik nápadů a kolik uskutečněných. V Podnětech i na úvodu. */
const radkyPoradi = (ctx, poradi) => h('ol', { class: 'seznam' }, poradi.map((c) => h('li', { class: c.osoba_id === ctx.ja.id ? 'ja' : '' },
  h('span', { class: 'misto', 'aria-label': `${c.misto}. místo` }, ['🥇', '🥈', '🥉'][c.misto - 1] || `${c.misto}.`),
  h('b', null, c.osoba_id === ctx.ja.id ? 'Ty' : ctx.jmeno(c.osoba_id)),
  h('span', { class: 'vedlejsi' }, `${textNapadu(c.napadu)}${c.hotovych ? ` · ${c.hotovych} ✅` : ''}`))));

function radekPodnetu(ctx, p, poZmene, { seStavem = true } = {}) {
  return h('li', null, h('button', { class: 'radek radek-tl podnet', type: 'button', onclick: () => otevriPodnet(ctx, p, poZmene) },
    h('div', { class: 'hlavni' },
      h('div', { class: 'podnet-text' }, p.text),
      p.odpoved ? h('div', { class: 'podnet-odpoved' }, h('b', null, `${p.vyridil ? ctx.jmeno(p.vyridil) : 'Odpověď'}: `), p.odpoved) : null,
      h('div', { class: 'podnet-pata' }, seStavem ? stitek(p) : null, h('span', { class: 'vedlejsi' }, kdoKdy(ctx, p)),
        p.vFronte ? h('span', { class: 'stitek' }, '⏳ čeká na signál') : null)),
    ikona('sipka', 20)));
}

/** Detail: správce dá stav a odpověď, autor upraví nebo smaže nový podnět, jinak si ho jen přečte. */
async function otevriPodnet(ctx, p, poZmene) {
  const upravuje = jeMuj(ctx, p) && p.stav === 'novy' && !p.odpoved;
  const text = h('textarea', { class: 'vstup', rows: 5, maxlength: MAX_TEXT, 'aria-label': 'Podnět' });
  text.value = p.text;
  const stav = vyber(STAVY_PODNETU.map(([k, popis]) => [k, popis]), { vybrane: [p.stav], jednaJedina: true });
  const odpoved = h('textarea', { class: 'vstup', rows: 3, maxlength: 2000, 'aria-label': 'Odpověď', placeholder: 'Třeba: Dobrý nápad, zkusíme to od ledna.' });
  odpoved.value = p.odpoved || '';
  const viditelnost = upravuje && !ctx.spravce ? volbaViditelnosti(ctx, p.soukromy) : null;
  // Nejdřív si podnět přečíst: panel jinak sám skočí do pole a vyjela by klávesnice.
  for (const pole of [text, odpoved]) { pole.disabled = true; setTimeout(() => { pole.disabled = false; }, 0); }
  const autor = jeMuj(ctx, p) ? null : ctx.jmeno(p.osoba_id);
  const uloz = async (zavrit) => {
    const zmeny = {};
    if (upravuje && text.value.trim() !== p.text) {
      if (!text.value.trim()) { toast('Napiš, co zlepšit.', 'chyba'); return; }
      zmeny.text = text.value.trim();
    }
    if (viditelnost && jeSoukrome(viditelnost) !== Boolean(p.soukromy)) zmeny.soukromy = jeSoukrome(viditelnost);
    if (ctx.spravce) {
      if (stav.hodnoty()[0] !== p.stav) zmeny.stav = stav.hodnoty()[0];
      if ((odpoved.value.trim() || null) !== (p.odpoved || null)) zmeny.odpoved = odpoved.value.trim() || null;
    }
    if (!Object.keys(zmeny).length) { zavrit(null); return; }
    try {
      const r = await ctx.data.zmenPodnet(p.id, zmeny);
      toast(r?.vFronte ? 'Uloženo v telefonu, odešle se, až bude signál.' : 'Uloženo');
      zavrit('zmena');
    } catch (e) { toast(e.message || 'Uložení se nepodařilo.', 'chyba'); }
  };
  const akce = await panel({
    titulek: `${p.soukromy ? '🔒' : '💡'} ${autor || 'Tvůj podnět'}`,
    podtitulek: `${kdyNahlaseno(p.vytvoreno)}${!p.soukromy ? '' : autor ? ` · vidíš to jen ty a ${autor}` : ctx.spravce ? ' · vidíš to jen ty' : ` · vidíš to jen ty a ${spravci(ctx)}`}`,
    obsah: (zavrit) => h('div', null,
      upravuje ? h('div', { class: 'pole' }, text) : h('p', { class: 'podnet-cely' }, p.text),
      viditelnost ? h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Kdo to uvidí'), viditelnost.uzel) : null,
      ctx.spravce ? [
        h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Co s tím'), stav.uzel),
        h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Odpověď (nepovinná)'), odpoved,
          autor ? h('p', { class: 'napoveda' }, `${autor} uvidí stav i odpověď a přijde mu to do telefonu, když má oznámení zapnutá.`) : null),
      ] : [
        h('p', null, stitek(p)),
        p.odpoved ? h('div', { class: 'podnet-odpoved' }, h('b', null, `${ctx.jmeno(p.vyridil)}: `), p.odpoved) : null,
      ],
      ctx.spravce || upravuje ? h('div', { class: 'tlacitka', style: { marginTop: '14px' } },
        h('button', { class: 'tl svetle', type: 'button', style: { color: 'var(--cervena)' }, onclick: () => zavrit('smazat') }, 'Smazat'),
        h('button', { class: 'tl velke', type: 'button', onclick: () => uloz(zavrit) }, 'Uložit')) : null),
  });
  if (akce === 'smazat') {
    if (!await potvrd('Smazat podnět?', p.soukromy ? 'Zmizí úplně.' : 'Zmizí úplně, všem z týmu.', { ano: 'Smazat', nebezpecne: true })) return;
    try { await ctx.data.smazPodnet(p.id); toast('Smazáno'); } catch (e) { toast(e.message || 'Smazání se nepodařilo.', 'chyba'); }
  }
  if (akce) poZmene();
}

function formular(ctx, poPridani, { soukrome = false } = {}) {
  const text = h('textarea', { class: 'vstup', rows: 4, maxlength: MAX_TEXT, 'aria-label': 'Podnět nebo nápad',
    placeholder: 'Co by šlo dělat líp, co chybí nebo co tě napadlo…' });
  // Správce nemá před kým schovávat, volbu má jen tým. Po odeslání zůstane, jak byla: omylem veřejný je horší než omylem soukromý.
  const viditelnost = ctx.spravce ? null : volbaViditelnosti(ctx, soukrome);
  const soukromy = () => Boolean(viditelnost) && jeSoukrome(viditelnost);
  const napoveda = h('p', { class: 'napoveda', 'aria-live': 'polite' });
  const poslat = h('button', { class: 'tl velke plne', type: 'button', onclick: async () => {
    if (!text.value.trim()) { toast('Napiš, co zlepšit.', 'chyba'); text.focus(); return; }
    poslat.disabled = true;
    const jen = soukromy();
    try {
      const r = await ctx.data.ulozPodnet(text.value, { soukromy: jen });
      toast(r?.vFronte ? 'Uloženo v telefonu, odešle se, až bude signál.' : ctx.spravce ? 'Uloženo'
        : jen ? `Díky! Uvidí to jen ${spravci(ctx)}.` : 'Díky! Podnět vidí Michal i celý tým.');
      text.value = '';
      await poPridani();
    } catch (e) { toast(e.message || 'Odeslání se nepodařilo.', 'chyba'); } finally { poslat.disabled = false; }
  } });
  const prekresli = () => {
    napoveda.textContent = kdoUvidi(ctx, soukromy());
    poslat.textContent = !viditelnost ? 'Poslat' : soukromy() ? '🔒 Poslat soukromě' : 'Poslat týmu';
  };
  viditelnost?.uzel.addEventListener('change', prekresli);
  prekresli();
  return h('section', { class: 'karta' },
    h('h2', null, '💡 Napiš podnět nebo nápad'),
    h('div', { class: 'pole' }, text),
    h('div', { class: 'pole' }, viditelnost ? h('div', { class: 'label' }, 'Kdo to uvidí') : null, viditelnost?.uzel || null, napoveda),
    poslat);
}

export async function obrazovkaPodnety(ctx) {
  let podnety = await ctx.data.podnety();
  const seznam = h('div');
  const obnov = async () => {
    try { podnety = await ctx.data.podnety(); } catch { /* zůstane, co bylo */ }
    vykresli();
  };
  const skupina = (nadpis, rady) => (rady.length ? h('section', { class: 'karta' },
    h('h2', null, nadpis, h('span', { class: 'pocet' }, String(rady.length))),
    h('ul', { class: 'seznam' }, rady.map((p) => radekPodnetu(ctx, p, obnov, { seStavem: false })))) : null);
  // Pořadí: kdo přišel s nejvíc nápady, nejdřív podle uskutečněných.
  function kartaPoradi() {
    const poradi = poradiNapadu(podnety, ctx.zaklad?.osoby);
    if (!poradi.length) return null;
    return h('section', { class: 'karta podnety-poradi' },
      h('h2', null, '🏆 Kdo vede v nápadech'),
      radkyPoradi(ctx, poradi),
      h('p', { class: 'popis' }, 'Nejdřív rozhodují uskutečněné nápady (✅), pak všechny napsané.'));
  }
  // Soukromé: správce vidí všechny, autor svoje. Sbalené, ať je nikdo nepřečte, když se appka ukazuje týmu.
  let soukromeOtevrene = false;
  function kartaSoukromych() {
    const { nove, resime, vyrizene } = roztridPodnety(podnety.filter((p) => p.soukromy));
    const rady = [...nove, ...resime, ...vyrizene];
    if (!rady.length) return null;
    const novych = ctx.spravce ? nove.length : 0;
    return h('details', { class: 'karta podnety-vyrizene podnety-soukrome', open: soukromeOtevrene, ontoggle: (e) => { soukromeOtevrene = e.target.open; } },
      h('summary', null, `🔒 ${ctx.spravce ? 'Jen pro tebe' : `Vidíš jen ty a ${spravci(ctx)}`} (${rady.length})`,
        novych ? h('span', { class: 'stitek cerveny' }, `${novych} ${novych === 1 ? 'nový' : novych < 5 ? 'nové' : 'nových'}`) : null),
      h('ul', { class: 'seznam' }, rady.map((p) => radekPodnetu(ctx, p, obnov))));
  }
  function vykresli() {
    const { nove, resime, vyrizene } = roztridPodnety(podnety.filter((p) => !p.soukromy));
    const hotove = vyrizene.filter((p) => p.stav === 'hotovo');
    const tedNe = vyrizene.filter((p) => p.stav !== 'hotovo');
    nahrad(seznam,
      podnety.length ? null : prazdne('📬', ctx.spravce ? 'Zatím nikdo nic nenapsal.' : 'Zatím nikdo nic nenapsal. Buď první!'),
      kartaSoukromych(),
      kartaPoradi(),
      skupina('🆕 Nové', nove),
      skupina('🔧 Řešíme', resime),
      skupina('✅ Hotovo', hotove),
      tedNe.length ? h('details', { class: 'karta podnety-vyrizene' }, h('summary', null, `✋ Teď ne (${tedNe.length})`),
        h('ul', { class: 'seznam' }, tedNe.map((p) => radekPodnetu(ctx, p, obnov, { seStavem: false })))) : null);
  }
  vykresli();
  // Autor odpovědi právě vidí: zmizí z úvodu.
  if (podnetyNaUvod(podnety, ctx.ja).odpovedi.length) ctx.data.podnetVideno().catch(() => {});
  // Klepnutí na oznámení v telefonu nebo na kartu na úvodu: #/podnety?podnet=…
  const otevrit = ctx.parametry().get('podnet');
  if (otevrit) {
    try { history.replaceState(null, '', '#/podnety'); } catch { /* bez historie */ }
    const p = podnety.find((x) => x.id === otevrit);
    setTimeout(() => (p ? otevriPodnet(ctx, p, obnov) : toast('Tenhle podnět už tu není.')), 300);
  }
  // 💡 Mám nápad z úvodu: rovnou k psaní (správce má políčko až pod seznamem); „soukromě“ má předvybrané Jen Michal
  const napsat = ctx.parametry().get('napsat');
  const novy = formular(ctx, obnov, { soukrome: napsat === 'soukrome' });
  if (napsat) {
    try { history.replaceState(null, '', '#/podnety'); } catch { /* bez historie */ }
    setTimeout(() => { const pole = novy.querySelector('textarea'); pole.scrollIntoView({ block: 'center' }); pole.focus({ preventScroll: true }); }, 300);
  }
  return h('div', null,
    hlavicka(ctx, 'Podněty ke zlepšení, nápady', { zpet: '/vice' }),
    obrazovka(pruhUkazky(ctx), ctx.spravce ? [seznam, novy] : [novy, seznam]));
}

/** Karta na úvodu: správce vidí nové podněty, autor odpověď, kterou ještě neviděl. Jinak nic. */
export function kartaPodnetu(ctx, podnety) {
  if (!ctx.ja || ctx.nahled || !podnety?.length) return null;
  const { nove, odpovedi } = podnetyNaUvod(podnety, ctx.ja);
  const rady = nove.length ? nove : odpovedi;
  if (!rady.length) return null;
  return h('section', { class: 'karta podnety-dnes' },
    h('h2', null, nove.length ? '💡 Nové podněty od týmu' : '💡 Odpověď na tvůj podnět', h('span', { class: 'pocet' }, String(rady.length))),
    h('ul', { class: 'seznam' }, rady.slice(0, 3).map((p) => h('li', null,
      h('a', { class: 'radek karta-odkaz', href: `#/podnety?podnet=${p.id}` },
        // Soukromý na úvodu bez jména a bez textu: úvod vidí i ten, kdo stojí vedle.
        h('div', { class: 'hlavni' }, p.soukromy ? [
          h('div', { class: 'podnet-text' }, nove.length ? '🔒 Podnět jen pro tebe' : '🔒 Odpověď na soukromý podnět'),
          h('div', { class: 'vedlejsi' }, nove.length ? 'Ťukni a přečti si ho.' : 'Ťukni a přečti si ji.'),
        ] : [
          h('div', { class: 'podnet-text' }, nove.length ? p.text : p.odpoved || `${stavPodnetu(p.stav)[1]}: ${p.text}`),
          h('div', { class: 'vedlejsi' }, nove.length ? kdoKdy(ctx, p) : `${ctx.jmeno(p.vyridil)} · ${kdyNahlaseno(p.vyrizeno)}`),
        ]),
        ikona('sipka', 20))))),
    rady.length > 3 ? h('a', { class: 'tl svetle plne', href: '#/podnety', style: { marginTop: '10px' } }, `Všechny (${rady.length})`) : null);
}

/**
 * Úvod, celý tým (Michal 19. 12.: „kde bude viditelný přehled, co kdo navrhuje“, „dej to viditelně“): kdo vede v nápadech
 * a poslední dva nápady se jménem. Soukromé se tu nikdy neukážou ani nezapočítají. Nahlížející kartu nemá.
 */
export function kartaNapaduTymu(ctx, podnety) {
  if (!ctx.ja || ctx.nahled) return null;
  const verejne = (podnety || []).filter((p) => !p.soukromy);
  const poradi = poradiNapadu(verejne, ctx.zaklad?.osoby);
  const ja = poradi.find((c) => c.osoba_id === ctx.ja.id);
  const videt = poradi.slice(0, 3);
  if (ja && !videt.includes(ja)) videt.push(ja);
  // Správce má nové nápady v kartě nahoře, tady by byly podruhé.
  const nahore = new Set(podnetyNaUvod(podnety || [], ctx.ja).nove.slice(0, 3).map((p) => p.id));
  const posledni = verejne.filter((p) => !nahore.has(p.id)).sort((a, b) => (a.vytvoreno < b.vytvoreno ? 1 : -1)).slice(0, 2);
  return h('section', { class: 'karta podnety-tym podnety-poradi' },
    h('h2', null, '🏆 Nápady týmu', verejne.length ? h('span', { class: 'pocet' }, String(verejne.length)) : null),
    videt.length ? radkyPoradi(ctx, videt) : null,
    verejne.length ? null : h('p', { class: 'popis' }, ctx.spravce ? 'Zatím žádný nápad pro celý tým.' : 'Co by šlo dělat líp? Zatím nikdo nic nenapsal. Buď první!'),
    verejne.length && !ja && !ctx.spravce ? h('p', { class: 'popis' }, 'Ty v pořadí ještě nejsi. Stačí jeden nápad.') : null,
    posledni.length ? h('ul', { class: 'seznam' }, posledni.map((p) => h('li', null,
      h('a', { class: 'radek karta-odkaz', href: `#/podnety?podnet=${p.id}` },
        h('div', { class: 'hlavni' }, h('div', { class: 'podnet-text' }, p.text),
          h('div', { class: 'podnet-pata' }, stitek(p), h('span', { class: 'vedlejsi' }, kdoKdy(ctx, p)))),
        ikona('sipka', 20))))) : null,
    h('div', { class: 'tlacitka', style: { marginTop: '12px' } },
      h('a', { class: 'tl velke', href: '#/podnety?napsat=1' }, '💡 Mám nápad'),
      verejne.length ? h('a', { class: 'tl svetle velke', href: '#/podnety' }, 'Všechny nápady') : null),
    ctx.spravce ? null : h('a', { class: 'tl text podnety-soukrome-odkaz', href: '#/podnety?napsat=soukrome' }, `🔒 Napsat soukromě (jen ${spravci(ctx)})`));
}
