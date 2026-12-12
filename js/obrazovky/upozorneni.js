// Upozornění z webu myckakralupy.cz (Michal 30. 11. 2026): nový firemní účet (firma), nový člen Myčka Klubu (klub)
// a zkouška ze správy webu (test, vidí jen správce). Web je posílá databázovou funkcí upozornit. Databáze každému
// vydá jen druhy, které má zapnuté (osoba.upozorneni); zapnout a vypnout si je může každý sám tady (Více → Upozornění).
// Nové upozornění vyskočí jednou v každém telefonu, stejně jako hlášení zákazníků; v noci počká do rána.
// Oznámení v telefonu (i při zavřené appce) si každý telefon zapne tady: jen na směně, nebo vždycky (js/oznameni.js).
// Od 3. 12. (server webu 1.30, db/019) chodí do telefonu i závady od zákazníků (celý tým povinně a i mimo směnu)
// a opravy docházky (správce) – ty jen jako oznámení, appka je ukazuje sama (Hlásí zákazníci, Změny v docházce).
import { h, panel, toast, prazdne, nahrad } from '../ui.js';
import { formatCas, formatDatum, dnesISO, pridejDny } from '../logika.js';
import { REZIMY, podpora, textDuvodu, rezimTady, zapnout, vypnout, vyzkouset, obnovit, stavTady, posledniRezim } from '../oznameni.js';
import { hlavicka, obrazovka, pruhUkazky } from './spolecne.js';
import { nocniKlid } from './posyp.js';
import { otevriSpravuKlubu } from './sprava.js';
import { instalovat, nabizetInstalaci } from '../instalace.js';

const KLIC_VIDENA = 'mycka.upozorneni.videna';
const ROZESTUP_MS = 30 * 1000;   // častěji než jednou za 30 s se neptáme
let bezi = false;
let posledni = 0;
let posledniKdo = null;

export const DRUHY = {
  zavada: { ikona: '🔧', nazev: 'Závady od zákazníků', popis: 'Chodí celému týmu, i mimo směnu – nejde vypnout', povinne: true },
  firma: { ikona: '🏢', nazev: 'Nové firemní účty', popis: 'Firma se registrovala na webu (firemní účet, flotila)' },
  klub: { ikona: '🎉', nazev: 'Noví členové Klubu', popis: 'Někdo se registroval do Myčka Klubu' },
  dochazka: { ikona: '✎', nazev: 'Opravy docházky', popis: 'Zaměstnanec si opravil docházku' },
  test: { ikona: '🔔', nazev: 'Zkouška', popis: 'Zkouška upozornění ze správy webu' },
};
/** Přepínače, které člověk vidí: opravy docházky jen správce. */
export const druhyProMe = (ctx) => ['zavada', 'firma', 'klub', ...(ctx.spravce ? ['dochazka'] : [])];
const druh = (u) => DRUHY[u.druh] || DRUHY.test;

const nactiVidena = (kdo) => { try { return new Set(JSON.parse(localStorage.getItem(`${KLIC_VIDENA}.${kdo}`)) || []); } catch { return new Set(); } };
const ulozVidena = (kdo, s) => { try { localStorage.setItem(`${KLIC_VIDENA}.${kdo}`, JSON.stringify([...s].slice(-300))); } catch { /* bez úložiště */ } };

/** „dnes 10:42“, „včera 18:05“, „27. 11. 9:10“ */
export function kdy(ts) {
  const den = dnesISO(new Date(ts));
  const dnes = dnesISO();
  if (den === dnes) return `dnes ${formatCas(ts)}`;
  if (den === pridejDny(dnes, -1)) return `včera ${formatCas(ts)}`;
  return `${formatDatum(den)} ${formatCas(ts)}`;
}

// Odkaz do správy webu: správce rovnou přihlásí účtem z appky (stejně jako dlaždice Myčka Klub a web).
function tlacitkoSpravy(ctx, u, zavrit, trida = 'tl velke') {
  if (!u.odkaz || !ctx.spravce) return null;
  let next = '/admin';
  try {
    const url = new URL(u.odkaz);
    if (url.hostname === 'api.myckakralupy.cz') next = url.pathname + url.hash;
  } catch { /* odkaz bez adresy */ }
  return h('a', { class: trida, href: u.odkaz, target: '_blank', rel: 'noopener',
    onclick: (e) => { otevriSpravuKlubu(ctx, e, next); if (zavrit) zavrit(null); } }, 'Otevřít ve správě webu ↗');
}

/**
 * Podívá se, jestli z webu nepřišlo něco nového, a ukáže to (jednou v každém telefonu).
 * Volá se po hlášeních zákazníků: po přepnutí obrazovky, každou minutu a při návratu do aplikace.
 */
export async function zkontrolujUpozorneni(ctx, { hned = false } = {}) {
  if (bezi || !ctx.ja || ctx.nahled || ctx.brigada || !ctx.data.upozorneni) return;
  if (!hned && posledniKdo === ctx.ja.id && Date.now() - posledni < ROZESTUP_MS) return;
  bezi = true;
  posledni = Date.now();
  posledniKdo = ctx.ja.id;
  obnovit(ctx.data, ctx.ja).catch(() => {});   // oznámení v telefonu: odběr u serveru jednou za den obnovit
  try {
    const seznam = await ctx.data.upozorneni({ dni: 1 });
    if (!seznam) return;
    const videna = nactiVidena(ctx.ja.id);
    const nova = seznam.filter((u) => !videna.has(u.id));
    if (!nova.length) return;
    // Obrazovka si hned po vykreslení může otevřít vlastní okno (připomínka motohodin naskočí za 0,3 s), proto chvilku počkat.
    await new Promise((r) => setTimeout(r, 800));
    if (document.querySelector('.zaclona')) { posledni = 0; return; }   // otevřený panel nepřebíjíme, zkusí se při dalším kroku
    if (nocniKlid(ctx)) return;
    nova.forEach((u) => videna.add(u.id));
    ulozVidena(ctx.ja.id, videna);
    try { navigator.vibrate?.([200, 100, 200]); } catch { /* bez vibrací */ }
    await ukaz(ctx, nova);
  } catch {
    /* bez signálu – zkusí se příště */
  } finally {
    bezi = false;
  }
}

async function ukaz(ctx, nova) {
  const jedno = nova.length === 1 ? nova[0] : null;
  const akce = await panel({
    titulek: jedno ? `${druh(jedno).ikona} ${jedno.nazev}` : `🔔 Z webu: ${nova.length} ${nova.length < 5 ? 'nová upozornění' : 'nových upozornění'}`,
    podtitulek: jedno ? `${druh(jedno).popis} · ${kdy(jedno.vytvoreno)}` : 'Nové firmy a členové Klubu',
    obsah: (zavrit) => h('div', { class: 'upozorneni-okno' },
      jedno ? h('p', { class: 'hlaseni-text' }, jedno.popis || jedno.nazev)
        : h('ul', { class: 'seznam' }, nova.map((u) => h('li', null,
          h('div', { class: 'nazev' }, `${druh(u).ikona} ${u.nazev}`),
          h('div', { class: 'vedlejsi' }, kdy(u.vytvoreno))))),
      h('div', { class: 'mezera' }),
      h('div', { class: 'tlacitka' },
        h('button', { class: 'tl svetle velke', onclick: () => zavrit(null) }, jedno ? 'Zavřít' : 'Později'),
        jedno ? tlacitkoSpravy(ctx, jedno, zavrit)
          : h('button', { class: 'tl velke', onclick: () => zavrit('vse') }, 'Zobrazit všechna'))),
  });
  if (akce === 'vse') ctx.prejdi('/upozorneni');
}

const cas5 = (t) => String(t || '').slice(0, 5);
// Kdy mám směnu (pro „jen na směně“): teď, nebo kdy je další
async function textSmeny(ctx) {
  const smeny = (await ctx.data.smeny(dnesISO(), pridejDny(dnesISO(), 14)).catch(() => null)) || [];
  const ted = new Date().toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Europe/Prague' });
  const moje = smeny.filter((x) => x.osoba_id === ctx.ja.id && (x.den > dnesISO() || cas5(x.konec) > ted));
  const nyni = moje.find((x) => x.den === dnesISO() && cas5(x.zacatek) <= ted);
  if (nyni) return `Teď máš směnu (do ${cas5(nyni.konec)}), oznámení chodí.`;
  const dalsi = moje[0];
  if (!dalsi) return 'V kalendáři teď žádnou směnu nemáš, oznámení nepřijdou.';
  const den = dalsi.den === dnesISO() ? 'dnes' : dalsi.den === pridejDny(dnesISO(), 1) ? 'zítra' : formatDatum(dalsi.den);
  return `Další směna: ${den} ${cas5(dalsi.zacatek)}–${cas5(dalsi.konec)}.`;
}

const ZAVADY_VZDY = 'Závady od zákazníků chodí vždycky.';

/** Karta „Oznámení v telefonu“: vypnuto / jen na směně / vždycky. Každý telefon zvlášť. */
function kartaOznameni(ctx) {
  const karta = h('section', { class: 'karta oznameni-karta' });
  const demo = ctx.data.rezim === 'ukazka';
  let prace = false;
  const vykresli = () => {
    const rezim = rezimTady(ctx.ja.id);
    const p = podpora();
    const lze = demo || p.ok;
    const stav = h('p', { class: 'tlumene oznameni-stav' },
      !lze && rezim === 'vypnuto' ? textDuvodu(p.duvod)
        : rezim === 'vzdy' ? 'Chodí kdykoli, i v noci a o volnu.'
          : rezim === 'smena' ? `${ZAVADY_VZDY} Ostatní jen během tvých směn podle kalendáře.`
            : 'Vypnuto: do telefonu nepřijde nic, ani závady. Upozornění ukáže appka, až ji otevřeš.');
    if (rezim === 'smena') textSmeny(ctx).then((t) => { stav.textContent = `${ZAVADY_VZDY} Ostatní jen během tvých směn podle kalendáře. ${t}`; }).catch(() => {});
    const ztraceno = demo ? null : stavTady(ctx.ja.id);
    nahrad(karta,
      h('h2', null, '📱 Oznámení v telefonu'),
      h('p', { class: 'tlumene' }, 'Závada od zákazníka a další upozornění přijdou jako oznámení i při zavřené appce. Zapíná se zvlášť v každém telefonu.'),
      ztraceno === 'ztraceno' || ztraceno === 'zakazano' ? h('div', { class: 'pruh-varovani cervene oznameni-ztracena' },
        ztraceno === 'zakazano' ? `⚠️ Oznámení ti nechodí: ${textDuvodu('zakazano')}`
          : '⚠️ Oznámení ti nechodí – prohlížeč je v tomhle telefonu vypnul. Zapni je znovu tlačítkem níž.',
        ztraceno === 'ztraceno' ? h('button', { class: 'tl', type: 'button', style: { marginTop: '8px' }, disabled: prace,
          onclick: () => { const r = rezimTady(ctx.ja.id); zmenNa(r === 'vypnuto' ? 'vzdy' : r); } }, '🔔 Zapnout znovu') : null) : null,
      h('div', { class: 'volba3', role: 'radiogroup', 'aria-label': 'Oznámení v telefonu' },
        Object.entries(REZIMY).map(([k, t]) => h('button', {
          type: 'button', role: 'radio', 'aria-checked': String(rezim === k), class: rezim === k ? 'aktivni' : '',
          disabled: prace || (!lze && k !== 'vypnuto'), onclick: () => zmen(k),
        }, t))),
      stav,
      rezim !== 'vypnuto' ? h('button', { class: 'tl svetle', disabled: prace, onclick: zkus }, '🔔 Vyzkoušet') : null);
  };
  const zmen = async (k) => {
    if (prace || k === rezimTady(ctx.ja.id)) return;
    await zmenNa(k);
  };
  const zmenNa = async (k) => {
    if (prace) return;
    prace = true;
    vykresli();
    try {
      if (k === 'vypnuto') {
        await vypnout(ctx.data);
        toast('Oznámení v tomhle telefonu jsou vypnutá.');
      } else {
        const r = await zapnout(ctx.data, ctx.ja, k);
        toast(r === 'smena' ? 'Zapnuto: oznámení přijdou, když máš směnu.' : 'Zapnuto: oznámení přijdou kdykoli.');
      }
    } catch (e) {
      toast(e.message || 'Nepodařilo se.', 'chyba');
    } finally {
      prace = false;
      vykresli();
    }
  };
  const zkus = async () => {
    try {
      await vyzkouset(ctx.data);
      toast(demo ? 'V ukázce se oznámení jen napodobí.' : 'Posláno, oznámení by mělo za chvilku přijít.');
    } catch (e) {
      toast(e.message || 'Nepodařilo se.', 'chyba');
    }
  };
  vykresli();
  return karta;
}

// Karta na úvodu, ať si oznámení zapne každý (Michal 3. 12.: „když někdo nahlásí poruchu, ať přijde všem“). Ukáže se,
// dokud v tomhle telefonu oznámení nejsou zapnutá; „Teď ne“ ji schová na 14 dní.
const KLIC_VYZVA = 'mycka.oznameni.vyzva';
const VYZVA_ZNOVU_MS = 14 * 86400000;
const vyzvaSchovana = (kdo) => { try { return Date.now() - Number(localStorage.getItem(`${KLIC_VYZVA}.${kdo}`) || 0) < VYZVA_ZNOVU_MS; } catch { return false; } };
const schovejVyzvu = (kdo) => { try { localStorage.setItem(`${KLIC_VYZVA}.${kdo}`, String(Date.now())); } catch { /* bez úložiště */ } };

/** Karta „Zapni si oznámení“ na úvodu (člen týmu, oznámení v tomhle telefonu vypnutá). Jinak nic. */
export function kartaZapnoutOznameni(ctx) {
  if (!ctx.ja || ctx.nahled || ctx.brigada) return null;
  const stav = ctx.data.rezim === 'ukazka' ? 'zapnuto' : stavTady(ctx.ja.id);
  if (stav === 'ztraceno' || stav === 'zakazano') return kartaZtracenychOznameni(ctx, stav);
  if (rezimTady(ctx.ja.id) !== 'vypnuto' || vyzvaSchovana(ctx.ja.id)) return null;
  const p = podpora();
  if (!p.ok && p.duvod === 'prohlizec') return null;   // tady to nejde vůbec, není co nabízet
  const karta = h('section', { class: 'karta oznameni-vyzva' });
  const pryc = () => { schovejVyzvu(ctx.ja.id); karta.remove(); };
  let prace = false;
  const zapni = async (rezim) => {
    if (prace) return;
    prace = true;
    try {
      await zapnout(ctx.data, ctx.ja, rezim);
      toast('Zapnuto: oznámení přijdou do telefonu i při zavřené appce.');
      karta.remove();
    } catch (e) {
      toast(e.message || 'Nepodařilo se.', 'chyba');
    } finally {
      prace = false;
    }
  };
  const co = `Když zákazník nahlásí závadu${ctx.spravce ? ' nebo si někdo opraví docházku' : ''}, přijde ti oznámení, i když appku nemáš otevřenou. `
    + 'Závady chodí celému týmu, i mimo směnu.';
  nahrad(karta,
    h('h2', null, '📱 Zapni si oznámení v telefonu'),
    h('p', { class: 'popis' }, co),
    p.ok ? h('div', { class: 'tlacitka' }, h('button', { class: 'tl velke', type: 'button', onclick: () => zapni('vzdy') }, 'Zapnout oznámení'))
      : h('p', { class: 'tlumene' }, textDuvodu(p.duvod)),
    h('div', { class: 'tlacitka', style: { marginTop: '6px' } },
      p.duvod === 'plocha' ? h('button', { class: 'tl svetle', type: 'button', onclick: () => instalovat() }, 'Jak dát appku na plochu') : null,
      h('button', { class: 'tl text', type: 'button', onclick: pryc }, 'Teď ne')));
  return karta;
}

/**
 * Oznámení byla zapnutá, ale prohlížeč je vypnul (Michal 12. 12.: „Proč mi zrušil odběr? … zaměstnanci to nebudou
 * pořád dělat.“). Chrome od podzimu 2025 sám bere povolení webům, které posílají hodně oznámení a lidi na ně neklepou;
 * nainstalovaným appkám ne. Když povolení zůstalo, appka odběr opraví sama (obnovit); jinak stačí jedno klepnutí.
 * „Teď ne“ schová kartu na den.
 */
const KLIC_ZTRACENA = 'mycka.oznameni.ztracena';
function kartaZtracenychOznameni(ctx, stav) {
  try { if (Date.now() - Number(localStorage.getItem(`${KLIC_ZTRACENA}.${ctx.ja.id}`) || 0) < 86400000) return null; } catch { /* bez úložiště */ }
  const karta = h('section', { class: 'karta oznameni-vyzva oznameni-ztracena' });
  let prace = false;
  const zapni = async () => {
    if (prace) return;
    prace = true;
    try {
      await zapnout(ctx.data, ctx.ja, posledniRezim(ctx.ja.id));
      toast('Zapnuto znovu – oznámení zase chodí.');
      karta.remove();
    } catch (e) {
      toast(e.message || 'Nepodařilo se.', 'chyba');
    } finally {
      prace = false;
    }
  };
  const pryc = () => { try { localStorage.setItem(`${KLIC_ZTRACENA}.${ctx.ja.id}`, String(Date.now())); } catch { /* bez úložiště */ } karta.remove(); };
  nahrad(karta,
    h('h2', null, '📱 Oznámení ti přestala chodit'),
    h('p', { class: 'popis' }, stav === 'zakazano' ? textDuvodu('zakazano')
      : 'Prohlížeč je v tomhle telefonu vypnul (Chrome to dělá sám u webů, které posílají hodně oznámení). Zapni je znovu jedním klepnutím.'),
    stav === 'ztraceno' ? h('div', { class: 'tlacitka' }, h('button', { class: 'tl velke', type: 'button', onclick: zapni }, '🔔 Zapnout znovu')) : null,
    nabizetInstalaci() ? h('p', { class: 'tlumene', style: { marginTop: '8px' } },
      'Aby se to neopakovalo, dej si appku na plochu – nainstalovaným appkám Chrome oznámení sám nevypíná.') : null,
    h('div', { class: 'tlacitka', style: { marginTop: '6px' } },
      nabizetInstalaci() ? h('button', { class: 'tl svetle', type: 'button', onclick: () => instalovat() }, '📲 Dát appku na plochu') : null,
      h('button', { class: 'tl text', type: 'button', onclick: pryc }, 'Teď ne')));
  return karta;
}

/** Obrazovka Více → Upozornění: oznámení v telefonu, co mi chodí (přepínače) a upozornění z webu za posledních 30 dní. */
export async function obrazovkaUpozorneni(ctx) {
  const seznam = (await ctx.data.upozorneni({ dni: 30 }).catch(() => null)) || [];
  // co je v seznamu, už znovu nevyskočí (třeba po klepnutí na oznámení v telefonu)
  if (seznam.length && ctx.ja) {
    const videna = nactiVidena(ctx.ja.id);
    seznam.forEach((u) => videna.add(u.id));
    ulozVidena(ctx.ja.id, videna);
  }
  // Co mi chodí (osoba.upozorneni; do 5. 12. se po obnovení stránky nenačítalo a přepínače vypadaly vypnuté)
  const moje = new Set(ctx.ja?.upozorneni || []);
  const vstupy = {};
  const prepinace = druhyProMe(ctx).map((k) => {
    const vstup = h('input', { type: 'checkbox', checked: DRUHY[k].povinne || moje.has(k), disabled: !!DRUHY[k].povinne, 'aria-label': DRUHY[k].nazev });
    if (!DRUHY[k].povinne) vstupy[k] = vstup;
    if (!DRUHY[k].povinne) vstup.addEventListener('change', async () => {
      vstup.disabled = true;
      // uloží se přesně to, co je vidět na obrazovce (ne starší seznam v paměti, který by jiné volby přepsal)
      const chci = Object.keys(vstupy).filter((x) => vstupy[x].checked);
      try {
        await ctx.data.nastavUpozorneni(chci);
        toast(vstup.checked ? `Zapnuto: ${DRUHY[k].nazev.toLowerCase()}` : `Vypnuto: ${DRUHY[k].nazev.toLowerCase()}`);
      } catch (e) {
        vstup.checked = !vstup.checked;
        toast(e.message || 'Nepodařilo se uložit.', 'chyba');
      } finally {
        vstup.disabled = false;
      }
    });
    return h('label', { class: 'prepinac' }, h('span', null, h('b', null, `${DRUHY[k].ikona} ${DRUHY[k].nazev}`), h('br'),
      h('span', { class: 'tlumene' }, DRUHY[k].popis)), vstup);
  });
  return h('div', null,
    hlavicka(ctx, 'Upozornění', { zpet: '/vice', pod: 'Co mi chodí a oznámení v telefonu' }),
    obrazovka(
      pruhUkazky(ctx),
      kartaOznameni(ctx),
      h('section', { class: 'karta' },
        h('h2', null, 'Co mi má chodit'),
        h('p', { class: 'tlumene' }, 'Závady od zákazníků chodí do telefonu celému týmu, i mimo směnu – stačí mít nahoře zapnutá oznámení. '
          + `${ctx.spravce ? 'Opravy docházky chodí jen tobě. ' : ''}Firmy a Klub vyskočí i v appce.`),
        ...prepinace),
      h('section', { class: 'karta' },
        h('h2', null, 'Posledních 30 dní'),
        seznam.length ? h('ul', { class: 'seznam' }, seznam.map((u) => h('li', null,
          h('details', { class: 'upozorneni-polozka' },
            h('summary', null,
              h('div', { class: 'nazev' }, `${druh(u).ikona} ${u.nazev}`),
              h('div', { class: 'vedlejsi' }, kdy(u.vytvoreno))),
            h('p', { class: 'hlaseni-text' }, u.popis || ''),
            tlacitkoSpravy(ctx, u, null, 'tl svetle'))))) : prazdne('🔕', 'Zatím nic. Zapni si nahoře, co ti má chodit.'))));
}
