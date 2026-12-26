// Docházka: PŘÍCHOD a ODCHOD kolikrát je potřeba, přestávka je odchod a nový příchod.
// Zaměstnanec vidí svoje ťuknutí za posledních 7 dní a sám si je opraví (s důvodem). Každá ruční oprava se zapíše
// do záznamu změn a Michal ji uvidí (Michal 2. 12., db/018).
// Výplata pro každého (Michal 5. 12., db/027): každý tu vidí svou výplatu za své výplatní období (hodiny, mzda, zálohy
// s datem, k výplatě) a zálohu si zapíše sám. Správce vidí u každého všechna období (i starší) a docházku a výplaty
// všech najednou na #/dochazka/vsichni (dochazka_vsichni.js).
import { h, toast, panel, potvrd, nahrad, zapamatovano, zapamatuj, vyber } from '../ui.js';
import {
  dalsiAkce, probihajiciUsek, dnesniUseky, chybiOdchod, minutyUseku, souhrnVyplat, formatCas, formatHodiny,
  formatDatum, nazevDne, pridejDny, obdobiVyplaty, casPole, okamzikVPraze,
  DNY_OPRAVY_DOCHAZKY, smiOpravitUsek, pridejMesice, zacatekMinulehoMesice, pretazeniZapnuto,
} from '../logika.js';
import { hlavicka, obrazovka, pruhUkazky } from './spolecne.js';
import { zaznamZmen, historieUseku } from './zmeny_dochazky.js';
import { pravidlaVyplaty, kartaObdobi, popisSazby } from './vyplaty.js';
import { kartaMehoPretazeni, nactiPretazeni, napisDuvod, zeptejSePoOdchodu } from './pretazeni.js';
import { posypPredOdchodem } from './posyp.js';
import { pripominkyPredOdchodem } from './zapisnik.js';
import { adresaUpravy, chybejiciOdchody, kartaChybejicich, kartaOstatnich } from './dochazka_uprava.js';

/** Které období otevřít: první, ve kterém něco je (týdenní výplata v sobotu: právě skončený týden), jinak to nejnovější. */
const otevrit = (obdobi) => Math.max(0, obdobi.findIndex((t) => !t.prazdne));

export { pravidlaVyplaty };

const POPIS_AKCE = { prichod: 'PŘÍCHOD', odchod: 'ODCHOD' };
export const rozsah = (u) => `${formatCas(u.prichod)} – ${u.odchod ? formatCas(u.odchod) : '…'}`;
const bezSignalu = (u) => Object.values(u.odeslano || {});

/** Stav dne z dnešních úseků: [velký text, malý text]. „ja“ = mluví se k člověku samotnému. */
export function stavDne(useky, dnes, ja = true) {
  const bezi = probihajiciUsek(useky, { dnes });
  if (bezi) return ['V práci', `od ${bezi.den !== dnes ? 'včera ' : ''}${formatCas(bezi.prichod)}`];
  const odchody = (useky || []).filter((u) => u.odchod).map((u) => u.odchod).sort();
  if (odchody.length) return ['Mimo práci', `odchod v ${formatCas(odchody.at(-1))}`];
  return [ja ? 'Ještě nejsi v práci' : 'Dnes ještě nepřišel/a', ''];
}

// ---------- Denní limit: 8 h za den pro všechny zaměstnance dohromady (správce se nepočítá) ----------
const hodinyLimitu = (m) => (m % 60 ? formatHodiny(m) : `${m / 60} h`);
/** Délka pro hlášky o limitu: „23 min“, „1 h 05 min“. */
const delka = (m) => (Math.abs(m) < 60 ? `${Math.round(Math.abs(m))} min` : formatHodiny(Math.abs(m)));

/**
 * Řádek o denním limitu. Zaměstnanec vidí, kolik do limitu zbývá, nebo o kolik se přetahuje, a může zapsat,
 * jaký problém řeší. Správce vidí součet týmu. Obnovuje se každé 3 minuty, dokud je na obrazovce.
 */
export function limitDochazky(ctx, { vPraci = () => false } = {}) {
  const uzel = h('div', { class: 'limit' });
  const vykresli = async () => {
    const l = await ctx.data.limitDne();
    if (!l) { uzel.replaceChildren(); return; }
    const pres = -l.zbyvaMin;
    const duvod = l.duvody.length ? h('div', null, `Důvod: ${l.duvody.join('; ')}`) : null;
    if (ctx.spravce) {
      nahrad(uzel, pres > 0
        ? h('div', { class: 'limit-pres' }, h('b', null, `⚠️ Tým dnes přetahuje o ${delka(pres)}`),
          ` (limit ${hodinyLimitu(l.limitMin)} pro všechny)`, duvod || h('div', null, 'Bez zapsaného důvodu.'))
        : h('div', { class: l.zbyvaMin <= 60 ? 'limit-brzy' : 'limit-ok' },
          `Tým dnes: ${formatHodiny(l.odpracovanoMin)} z ${hodinyLimitu(l.limitMin)}`));
      return;
    }
    if (pres <= 0) {
      nahrad(uzel, h('div', { class: l.zbyvaMin <= 60 ? 'limit-brzy' : 'limit-ok' },
        `Do denního limitu ${hodinyLimitu(l.limitMin)} zbývá ${delka(l.zbyvaMin)}`));
      return;
    }
    nahrad(uzel, h('div', { class: 'limit-pres' },
      h('b', null, `⚠️ Přetahuje se o ${delka(pres)}`), ` – denní strop ${hodinyLimitu(l.limitMin)} pro všechny je vyčerpaný. `,
      pretazeniZapnuto(ctx.zaklad.nastaveni) ? 'Čas navíc se proplatí, jen když ho Michal schválí.' : null,
      duvod || (vPraci() ? h('button', { class: 'tl svetle', onclick: () => zapisDuvod(ctx, vykresli, pres) }, '✍️ Napsat důvod') : null)));
    // Vyskakovací hláška jednou za den, když je člověk v práci po limitu a nenapsal důvod.
    const klic = `mycka.hlaskaLimit.${ctx.dnes}`;
    if (vPraci() && !l.duvody.length && !zapamatovano(klic)) {
      zapamatuj(klic);
      hlaskaPresLimit(ctx, pres, vykresli);
    }
  };
  vykresli();
  const casovac = setInterval(() => (uzel.isConnected ? vykresli() : clearInterval(casovac)), 180000);
  return uzel;
}

async function hlaskaPresLimit(ctx, pres, poUlozeni) {
  if (pretazeniZapnuto(ctx.zaklad.nastaveni)) { if (await napisDuvod(ctx, { minut: pres, teprve: true })) poUlozeni?.(); return; }
  const volba = await panel({
    titulek: `⚠️ Přetahuje se o ${delka(pres)}`,
    podtitulek: 'Denní limit hodin pro všechny dohromady je vyčerpaný. Ťukni ODCHOD, nebo napiš, jaký problém řešíš.',
    obsah: (zavrit) => h('div', { class: 'tlacitka' },
      h('button', { class: 'tl svetle velke', onclick: () => zavrit(null) }, 'Rozumím'),
      h('button', { class: 'tl velke', onclick: () => zavrit('duvod') }, 'Řeším problém')),
  });
  if (volba === 'duvod') await zapisDuvod(ctx, poUlozeni);
}

/** Zeptá se na problém, kvůli kterému se přetahuje. Vrátí text, nebo null. */
async function zeptejSeNaProblem(titulek, podtitulek, tlacitko) {
  const text = h('textarea', { class: 'vstup', placeholder: 'Např. oprava čerpadla v Boxu 3' });
  const chyba = h('div', { class: 'chyba-text' });
  return panel({
    titulek, podtitulek,
    obsah: (zavrit) => h('div', null, h('div', { class: 'pole' }, text), chyba,
      h('button', {
        class: 'tl plne velke',
        onclick: () => (text.value.trim() ? zavrit(text.value.trim()) : (chyba.textContent = 'Napiš, jaký problém řešíš.')),
      }, tlacitko)),
  });
}

async function zapisDuvod(ctx, poUlozeni, pres = 0) {
  if (pretazeniZapnuto(ctx.zaklad.nastaveni)) { if (await napisDuvod(ctx, { minut: pres })) poUlozeni?.(); return; }
  const duvod = await zeptejSeNaProblem('Jaký problém řešíš?', 'Po limitu se zůstává jen kvůli problému. Michal uvidí, proč se přetáhlo.', 'Uložit');
  if (!duvod) return;
  try {
    await ctx.data.dochazkaDuvod(duvod);
    toast('Důvod zapsán');
    poUlozeni?.();
  } catch (e) { ctx.chyba(e); }
}

/** Velké tlačítko dalšího kroku. Po ťuknutí zapíše čas a zavolá poAkci(noveUseky). */
export function tlacitkaDochazky(ctx, useky, poAkci) {
  const akce = dalsiAkce(useky, { dnes: ctx.dnes });
  const text = POPIS_AKCE[akce];
  const tl = h('button', {
    class: `tl plne obrovske${akce === 'prichod' ? ' zelene' : ''}`,
    onclick: async () => {
      if (akce === 'odchod' && !await potvrd('Odcházíš?', 'Zapíše se odchod. Až se vrátíš, ťukni znovu PŘÍCHOD.', { ano: 'Odejít' })) return;
      // Mrzne a odchází poslední, kdo je v práci: napřed posyp (Michal 6. 12.), „Zpět“ odchod nezapíše (posyp.js).
      if (akce === 'odchod' && !await posypPredOdchodem(ctx)) return;
      // Zápisník „🚪 Při odchodu z práce“ (Michal 10. 12.): co si kdo nechal připomenout, ukáže se před zápisem odchodu;
      // „Zpět – ještě neodcházím“ odchod nezapíše (zapisnik.js).
      if (akce === 'odchod' && !await pripominkyPredOdchodem(ctx)) return;
      // Po vyčerpání denního limitu jde zaměstnanec přijít jen kvůli problému.
      let duvod = null;
      if (akce === 'prichod' && !ctx.spravce) {
        const l = await ctx.data.limitDne();
        if (l && l.zbyvaMin <= 0) {
          duvod = await zeptejSeNaProblem(`Denní limit ${hodinyLimitu(l.limitMin)} je vyčerpaný`,
            `Dnes se už přetahuje o ${delka(-l.zbyvaMin)}. Přijít jde jen kvůli problému – napiš jakému. ${pretazeniZapnuto(ctx.zaklad.nastaveni)
              ? 'Michal to uvidí a rozhodne, jestli se čas proplatí.' : 'Michal to uvidí.'}`,
            'Zapsat příchod');
          if (!duvod) return;
        }
      }
      tl.disabled = true;
      try {
        const v = await ctx.data.dochazkaAkce(akce);
        if (duvod) await (pretazeniZapnuto(ctx.zaklad.nastaveni) ? ctx.data.pretazeniDuvod(ctx.dnes, duvod) : ctx.data.dochazkaDuvod(duvod));
        const ted = new Date().toISOString();
        let nove;
        let cas = ted;
        if (v?.vFronte) {
          const bezi = probihajiciUsek(useky, { dnes: ctx.dnes });
          nove = akce === 'prichod'
            ? [...(useky || []), { id: `fronta-${ted}`, osoba_id: ctx.ja.id, den: ctx.dnes, prichod: ted, odchod: null, odeslano: {} }]
            : (useky || []).map((u) => (u === bezi ? { ...u, odchod: ted } : u));
        } else {
          const r = Array.isArray(v) ? v[0] : v;
          nove = [...(useky || []).filter((u) => u.id !== r.id), r];
          cas = akce === 'prichod' ? r.prichod : r.odchod;
        }
        toast(v?.vFronte ? `${text} ${formatCas(cas)} – odešle se, až bude signál` : `${text} zapsán v ${formatCas(cas)}`);
        poAkci(nove);
        // Hlášky na sníh a posyp chodí tomu, kdo je v práci – po PŘÍCHODU se hned ozvou (posyp.js).
        window.dispatchEvent(new CustomEvent('mycka:dochazka', { detail: { akce } }));
        // Odešel a přetáhl: hned se zeptat proč, ať to Michal může schválit (pretazeni.js).
        if (akce === 'odchod' && !v?.vFronte && !ctx.spravce && await zeptejSePoOdchodu(ctx)) poAkci(nove);
      } catch (e) { ctx.chyba(e); tl.disabled = false; }
    },
  }, text);
  return h('div', { class: 'tlacitka', style: { flexDirection: 'column' } }, tl);
}

/** Tlačítko, kterým se opraví čas úseku. */
const tlUpravit = (onclick, text = '✎ Upravit') => h('button', { type: 'button', class: 'tl-upravit', 'aria-label': 'Upravit čas', onclick }, text);

/**
 * Úseky dne pod sebou: „7:30 – 11:45“, probíhající „12:30 – …“. U úseků, které člověk smí opravit, je ✎ Upravit
 * (správce u všech, zaměstnanec u svých nevyplacených z posledních 7 dní).
 */
function seznamUseku(useky, upravit = null, smi = () => true) {
  if (!useky?.length) return null;
  return h('ul', { class: 'useky' }, useky.map((u) => h('li', null,
    h('b', null, rozsah(u)),
    u.rucne_upraveno ? h('span', { class: 'stitek oranzovy' }, 'upraveno') : null,
    upravit && smi(u) ? tlUpravit(() => upravit(u)) : null,
    bezSignalu(u).length ? h('small', null, `bez signálu, dorazilo ${bezSignalu(u).map((v) => formatCas(v)).join(', ')}`) : null)));
}

export async function obrazovkaDochazka(ctx, pohled) {
  const osobaId = pohled && ctx.spravce && !['ja', 'vsichni'].includes(pohled) ? pohled : ctx.ja.id;
  const jaSam = osobaId === ctx.ja.id;
  const pravidla = pravidlaVyplaty(ctx);
  // Výplatní období jsou týdny nebo měsíce (podle sazby). Načítá se od týdne, ve kterém začíná nejstarší měsíc, ať je
  // každé ukázané období celé. Zaměstnanec vidí svou docházku od začátku minulého měsíce (db/027) – toto a minulé
  // období; správce u každého i starší („Starší období“ přidá další měsíce).
  const mesicu = ctx.spravce ? Math.min(36, Math.max(2, Number(ctx.parametry().get('mesicu')) || 2)) : 2;
  const od = obdobiVyplaty(pridejMesice(ctx.dnes, -(mesicu - 1)), { obdobi: 'tyden', tydenKonci: pravidla.tydenKonci }).od;
  const odCelych = ctx.spravce ? od : [od, zacatekMinulehoMesice(ctx.dnes)].sort().at(-1);
  const [useky, sazby, zalohy, zmeny, vsePretazeni, dnesVsichni, bezOdchodu] = await Promise.all([
    ctx.data.dochazka({ osoba_id: osobaId, od }),
    ctx.data.sazby().catch(() => []),
    ctx.data.zalohyVyplaty({ osoba_id: osobaId, od }).catch(() => []),
    ctx.data.zmenyDochazky({ osoba_id: osobaId, od: pridejDny(ctx.dnes, ctx.spravce ? -60 : -DNY_OPRAVY_DOCHAZKY) }).catch(() => []),
    nactiPretazeni(ctx, ctx.spravce ? { od } : {}),
    // správce na své docházce vidí i ostatní: kdo je dnes v práci a komu chybí odchod (Michal 23. 12. 2026)
    ctx.spravce && jaSam ? ctx.data.dochazka({ od: pridejDny(ctx.dnes, -1) }).catch(() => []) : [],
    ctx.spravce ? ctx.data.dochazkaBezOdchodu().catch(() => null) : null,
  ]);
  const pretazeni = vsePretazeni.filter((p) => p.osoba_id === osobaId);
  const smi = (u) => smiOpravitUsek(u, { ja: ctx.ja.id, spravce: ctx.spravce, dnes: ctx.dnes });
  const oprav = (u) => upravUsek(ctx, { den: u.den, osobaId, u, zmeny });
  const radekSazby = sazby.find((s) => s.osoba_id === osobaId);
  const sazba = radekSazby?.sazba_kc_h ?? null;
  const obdobi = radekSazby?.vyplata || 'tyden';
  let dnesni = dnesniUseky(useky, ctx.dnes);

  const kartaDnes = h('section', { class: 'karta' });
  const vykresliDnes = () => {
    const [velky, maly] = stavDne(dnesni, ctx.dnes, jaSam);
    const minut = ctx.spravce ? minutyUseku(dnesni, { zaokrouhleni: pravidla.zaokrouhleni, dnes: ctx.dnes }) : 0;
    nahrad(kartaDnes,
      h('div', { class: 'stav-dne' },
        h('div', { class: 'velky' }, velky),
        h('div', { class: 'maly' }, maly, minut ? ` · dnes ${formatHodiny(minut)}` : '')),
      jaSam ? tlacitkaDochazky(ctx, dnesni, (nove) => { dnesni = nove; vykresliDnes(); }) : null,
      seznamUseku(dnesni, oprav, smi),
      limitDochazky(ctx, { vPraci: () => Boolean(probihajiciUsek(dnesni, { dnes: ctx.dnes })) }));
  };
  vykresliDnes();

  // Zapomenuté odchody: zaměstnanec jen ty, které si ještě opraví sám (7 dní).
  const zapomenute = ctx.spravce ? [] : chybiOdchod(useky, { dnes: ctx.dnes }).filter(smi);
  // Správce vidí i staré, které už v načtených obdobích nejsou: na své docházce všech, u člověka jen jeho.
  const chybejici = chybejiciOdchody(ctx, bezOdchodu || useky).filter((u) => jaSam || u.osoba_id === osobaId);
  const pruhyZapomenutych = zapomenute.map((u) => h('div', { class: 'pruh varovani' }, '⚠️',
    h('div', { style: { flex: 1 } },
      h('b', null, `${nazevDne(u.den)} ${formatDatum(u.den)}: chybí odchod`), ` (příchod ${formatCas(u.prichod)}). `, 'Doplň, kdy jsi odešel/odešla.'),
    h('button', { class: 'tl svetle', onclick: () => upravUsek(ctx, { den: u.den, osobaId, u, jenOdchod: true, zmeny }) }, 'Doplnit')));

  // Výplatní období (nejnovější první): toto období je vždycky, i když v něm zatím nic není.
  const vsechnaObdobi = souhrnVyplat(useky, { sazba, obdobi, ...pravidla, dnes: ctx.dnes, zalohy, vcetne: [ctx.dnes], pretazeni })
    .filter((t) => t.od >= odCelych);
  const ted = obdobiVyplaty(ctx.dnes, { obdobi, tydenKonci: pravidla.tydenKonci });
  const popisek = (t) => (t.klic === ted.klic ? (obdobi === 'mesic' ? ' · tento měsíc' : ' · tento týden') : null);
  const nepotvrzeno = !pravidla.potvrzeno ? h('div', { class: 'pruh info' }, 'ℹ️',
    h('div', null, 'Částky jsou zatím jen orientační. Pravidla výplaty ještě nejsou potvrzená.')) : null;

  if (!ctx.spravce) {
    const moje = vsechnaObdobi.filter((t) => !t.prazdne || t.klic === ted.klic).slice(0, 2);
    return h('div', null,
      hlavicka(ctx, 'Docházka', { pod: `${nazevDne(ctx.dnes)} ${formatDatum(ctx.dnes)}` }),
      obrazovka(
        pruhUkazky(ctx),
        pruhyZapomenutych,
        kartaDnes,
        kartaMehoPretazeni(ctx, pretazeni, () => ctx.obnov()),
        kartaPoslednichDni(ctx, { useky: useky.filter((u) => u.den >= pridejDny(ctx.dnes, -DNY_OPRAVY_DOCHAZKY)), dnesni, oprav, smi, osobaId, zmeny }),
        h('h2', { class: 'sekce-titulek' }, '💰 Moje výplata'),
        h('p', { class: 'vyplata-sazba' }, popisSazby(sazba, obdobi, pravidla.tydenKonci)),
        nepotvrzeno,
        moje.map((t, i) => kartaObdobi(ctx, t, { osobaId, sazba, otevrena: i === otevrit(moje), oprav, smi, popisek: popisek(t) })),
        h('p', { class: 'tlumene', style: { textAlign: 'center', fontSize: '.9rem' } },
          'Ťukni PŘÍCHOD, když přijdeš, a ODCHOD, když odcházíš, i na přestávku. Za den je pro všechny dohromady '
          + `${hodinyLimitu(Math.round(Number(ctx.zaklad.nastaveni.limit_hodin_den ?? 8) * 60))}, víc ${pretazeniZapnuto(ctx.zaklad.nastaveni) ? 'se proplatí, jen když to Michal schválí' : 'jen kvůli problému'}. `
          + 'Zálohu si zapiš hned, jak ji dostaneš – odečte se z výplaty. Vyplácí Michal.')));
  }

  const osoba = ctx.zaklad.osoby.find((o) => o.id === osobaId);
  const starsi = () => {
    const q = new URLSearchParams(ctx.parametry());
    q.set('mesicu', String(mesicu + 3));
    history.replaceState(history.state, '', `#/dochazka${pohled && pohled !== 'ja' ? `/${pohled}` : ''}?${q}`);
    ctx.obnov();
  };
  return h('div', null,
    hlavicka(ctx, jaSam ? 'Docházka' : osoba?.jmeno || 'Docházka', {
      pod: jaSam ? `${nazevDne(ctx.dnes)} ${formatDatum(ctx.dnes)}` : 'docházka a výplata',
      zpet: jaSam ? null : '/dochazka/vsichni',
      vpravo: jaSam ? h('a', { class: 'tl svetle', href: '#/dochazka/vsichni' }, 'Všichni') : null,
    }),
    obrazovka(
      pruhUkazky(ctx),
      kartaChybejicich(ctx, chybejici),
      jaSam || dnesni.length ? kartaDnes : null,
      h('a', { class: 'tl plne velke uprav-dochazku', href: adresaUpravy(jaSam ? '' : osobaId, jaSam ? '' : ctx.dnes) },
        jaSam ? '✎ Upravit docházku komukoli' : `✎ Upravit docházku: ${osoba?.jmeno || ''}`),
      jaSam ? kartaOstatnich(ctx, dnesVsichni) : null,
      h('h2', { class: 'sekce-titulek' }, obdobi === 'mesic' ? '💰 Výplatní měsíce' : '💰 Výplatní týdny'),
      h('p', { class: 'vyplata-sazba' }, popisSazby(sazba, obdobi, pravidla.tydenKonci),
        h('a', { href: '#/sprava/lide', class: 'vyplata-zmenit' }, 'změnit')),
      nepotvrzeno,
      vsechnaObdobi.map((t, i) => kartaObdobi(ctx, t, { osobaId, sazba, otevrena: i === otevrit(vsechnaObdobi), oprav, popisek: popisek(t) })),
      h('button', { type: 'button', class: 'tl svetle', style: { width: '100%', marginBottom: '10px' }, onclick: starsi },
        `Starší období (od ${formatDatum(pridejMesice(ctx.dnes, -(mesicu + 2)), true)})`),
      h('button', { class: 'tl svetle', style: { width: '100%' }, onclick: () => upravUsek(ctx, { den: ctx.dnes, osobaId, volbaDne: true, zmeny }) },
        '+ Přidat úsek ručně'),
      zaznamZmen(ctx, zmeny, { obdobi: 'za 60 dní' })));
}

/**
 * Zaměstnanec a brigádník: úseky za posledních 7 dní (bez dneška, ten je nahoře) s ✎ a přidání zapomenutého úseku.
 * Jen časy – hodiny a peníze jsou níž v „Moje výplata“.
 */
function kartaPoslednichDni(ctx, { useky, dnesni, oprav, smi, osobaId, zmeny }) {
  const starsi = useky.filter((u) => !dnesni.includes(u));
  const dny = [...new Set(starsi.map((u) => u.den))].sort().reverse();
  return h('section', { class: 'karta' },
    h('h2', null, `🗓️ Posledních ${DNY_OPRAVY_DOCHAZKY} dní`),
    h('p', { class: 'popis' }, 'Zapomněl/a jsi ťuknout, nebo ťukl/a omylem? Oprav si to tady. Napíšeš proč a Michal opravu uvidí.'),
    dny.length ? h('div', { class: 'dny-dochazky' }, dny.map((den) => h('div', { class: 'den-dochazky' },
      h('div', { class: 'den-nazev' }, `${nazevDne(den)} ${formatDatum(den)}`),
      seznamUseku(starsi.filter((u) => u.den === den).sort((a, b) => Date.parse(a.prichod) - Date.parse(b.prichod)), oprav, smi))))
      : h('p', { class: 'tlumene' }, 'Za posledních 7 dní tu nic dalšího není.'),
    h('button', {
      class: 'tl svetle plne', type: 'button', style: { marginTop: '12px' },
      onclick: () => upravUsek(ctx, { den: ctx.dnes, osobaId, volbaDne: true, zmeny }),
    }, '+ Přidat zapomenutý úsek'),
    zmeny?.length ? h('div', { style: { marginTop: '12px' } }, zaznamZmen(ctx, zmeny, { nadpis: '✎ Moje opravy', obdobi: 'za 7 dní' })) : null);
}

/**
 * Úprava, doplnění, přidání nebo smazání úseku. Správce u kohokoli (důvod nepovinný), zaměstnanec a brigádník
 * u svých úseků z posledních 7 dní a vždycky s důvodem. Odchod před příchodem = odchod po půlnoci.
 * Každá změna se zapíše do záznamu změn (databáze); změny od ostatních uvidí Michal.
 * lide: správce přidává úsek v přehledu všech a vybere, komu patří (osobaId je pak prázdné).
 */
export async function upravUsek(ctx, { den, osobaId, u = null, jenOdchod = false, volbaDne = false, zmeny = [], lide = null }) {
  const spravce = ctx.spravce;
  const sDnem = volbaDne || Boolean(spravce && u && !jenOdchod);   // správce přesune i uložený úsek na jiný den
  const volbaKomu = !u && !osobaId && lide?.length ? vyber(lide.map((o) => [o.id, o.jmeno]), { jednaJedina: true }) : null;
  const ciziJmeno = (() => {
    const kdo = u?.osoba_id || osobaId;
    return kdo && kdo !== ctx.ja.id ? ` – ${ctx.jmeno(kdo)}` : '';
  })();
  const nejdriv = spravce ? null : pridejDny(ctx.dnes, -DNY_OPRAVY_DOCHAZKY);
  const datum = h('input', { class: 'vstup velky', type: 'date', value: den, max: ctx.dnes, min: nejdriv });
  const prichod = h('input', { class: 'vstup velky', type: 'time', value: u ? casPole(u.prichod) : '' });
  const odchod = h('input', { class: 'vstup velky', type: 'time', value: u?.odchod ? casPole(u.odchod) : '' });
  const duvod = h('textarea', {
    class: 'vstup', rows: 2, maxlength: 300,
    placeholder: spravce ? 'Např. zapomněl ťuknout ODCHOD' : 'Např. zapomněl/a jsem ťuknout ODCHOD, odcházel/a jsem v 17:30',
  });
  const chyba = h('div', { class: 'chyba-text' });
  const pole = (popis, vstup) => h('label', { class: 'pole' }, h('div', { class: 'label' }, popis), vstup);
  // Odchod smí zůstat prázdný jen správci, nebo u úseku, který ještě běží.
  const bezOdchodu = spravce || (u && !u.odchod);

  const spatne = (text) => { chyba.textContent = text; return null; };
  /** Zkontroluje pole a vrátí { p, o }, nebo vypíše chybu do okna a vrátí null. */
  const casy = () => {
    const den2 = sDnem ? datum.value : den;
    const beze = jenOdchod || (u && den2 === u.den && prichod.value === casPole(u.prichod));   // na příchod nikdo nesáhl
    const p = beze ? u.prichod : (den2 && prichod.value ? okamzikVPraze(den2, prichod.value) : null);
    if (!den2 || !p) return spatne('Vyplň den a čas příchodu.');
    if (!odchod.value && (jenOdchod || !bezOdchodu)) return spatne('Vyplň čas odchodu.');
    const denP = jenOdchod ? u.den : den2;
    let o = odchod.value ? okamzikVPraze(denP, odchod.value) : null;
    if (o && Date.parse(o) <= Date.parse(p)) o = okamzikVPraze(pridejDny(denP, 1), odchod.value);
    const zaChvili = Date.now() + 5 * 60000;
    if (Date.parse(p) > zaChvili || (o && Date.parse(o) > zaChvili)) return spatne('Čas nemůže být v budoucnosti.');
    if (!spravce && den2 < nejdriv) return spatne(`Opravit jde jen posledních ${DNY_OPRAVY_DOCHAZKY} dní. Starší opravu udělá Michal.`);
    return { p, o };
  };
  const maDuvod = () => {
    if (spravce || duvod.value.trim().length >= 3) return true;
    chyba.textContent = 'Napiš, proč docházku opravuješ. Michal to uvidí.';
    duvod.focus();
    return false;
  };

  const vysledek = await panel({
    titulek: `${jenOdchod ? 'Doplnit odchod' : u ? 'Upravit úsek' : 'Přidat úsek'}${ciziJmeno}`,
    podtitulek: `${sDnem ? '' : `${nazevDne(den)} ${formatDatum(den)}. `}${spravce
      ? 'Ruční změna se u úseku označí a zapíše do záznamu změn.'
      : 'Oprava se zapíše do záznamu změn a Michal ji uvidí.'}`,
    obsah: (zavrit) => h('div', null,
      volbaKomu ? h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Komu'), volbaKomu.uzel) : null,
      sDnem ? pole('Den', datum) : null,
      jenOdchod ? h('p', { class: 'popis' }, `Příchod ${formatCas(u.prichod)}`) : pole('Příchod', prichod),
      pole(jenOdchod || !bezOdchodu ? 'Odchod' : spravce ? 'Odchod (prázdné = ještě je v práci)' : 'Odchod (prázdné = ještě jsem v práci)', odchod),
      pole(spravce ? 'Poznámka ke změně (nepovinné)' : 'Proč to opravuješ? (Michal to uvidí)', duvod),
      chyba,
      h('button', {
        class: 'tl plne velke', style: { width: '100%' },
        onclick: () => {
          chyba.textContent = '';
          const komu = osobaId || volbaKomu?.hodnoty()[0] || null;
          if (volbaKomu && !komu) { chyba.textContent = 'Vyber, komu úsek patří.'; return; }
          const c = casy();
          if (c && maDuvod()) zavrit({ akce: 'ulozit', komu, ...c });
        },
      }, 'Uložit'),
      u && !jenOdchod ? h('button', {
        class: 'tl text', style: { width: '100%', marginTop: '8px', color: 'var(--cervena)' },
        onclick: () => { chyba.textContent = ''; if (maDuvod()) zavrit({ akce: 'smazat' }); },
      }, 'Smazat úsek') : null,
      u ? historieUseku(ctx, zmeny, u.id) : null),
  });
  if (!vysledek) return;
  const proc = duvod.value.trim() || null;
  try {
    if (vysledek.akce === 'smazat') {
      if (!await potvrd('Smazat úsek?', `${rozsah(u)} se z docházky odstraní.${spravce ? '' : ' Michal uvidí proč.'}`, { ano: 'Smazat', nebezpecne: true })) return;
      await ctx.data.dochazkaSmaz({ id: u.id, duvod: proc });
      toast('Úsek smazán');
    } else if (u) {
      await ctx.data.dochazkaUprav({ id: u.id, prichod: vysledek.p, odchod: vysledek.o, duvod: proc });
      toast(spravce ? 'Uloženo' : 'Opraveno – Michal to uvidí');
    } else {
      await ctx.data.dochazkaPridej({ osoba_id: vysledek.komu || osobaId, prichod: vysledek.p, odchod: vysledek.o, duvod: proc });
      toast(spravce ? 'Uloženo' : 'Přidáno – Michal to uvidí');
    }
    ctx.obnov();
  } catch (e) { ctx.chyba(e); }
}
