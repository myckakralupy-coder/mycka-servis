// Docházka: PŘÍCHOD a ODCHOD kolikrát je potřeba, přestávka je odchod a nový příchod.
// Zaměstnanec vidí jen svoje dnešní ťuknutí. Hodiny, týdny a výplatu vidí jen správce.
import { h, toast, panel, potvrd, nahrad, zapamatovano, zapamatuj } from '../ui.js';
import {
  dalsiAkce, probihajiciUsek, dnesniUseky, chybiOdchod, minutyUseku, souhrnVyplat, formatCas, formatHodiny,
  formatKc, formatDatum, nazevDne, pridejDny, obdobiVyplaty, casPole, okamzikVPraze, dnyNadLimitem,
} from '../logika.js';
import { hlavicka, obrazovka, pruhUkazky } from './spolecne.js';

const POPIS_AKCE = { prichod: 'PŘÍCHOD', odchod: 'ODCHOD' };
const rozsah = (u) => `${formatCas(u.prichod)} – ${u.odchod ? formatCas(u.odchod) : '…'}`;
const bezSignalu = (u) => Object.values(u.odeslano || {});

export function pravidlaVyplaty(ctx) {
  const v = ctx.zaklad.nastaveni.vyplata || {};
  return { tydenKonci: v.tyden_konci ?? 5, zaokrouhleni: v.zaokrouhleni_min || 0, potvrzeno: Boolean(v.potvrzeno) };
}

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
      h('b', null, `⚠️ Přetahuje se o ${delka(pres)}`), ` – denní limit ${hodinyLimitu(l.limitMin)} pro všechny je vyčerpaný.`,
      duvod || (vPraci() ? h('button', { class: 'tl svetle', onclick: () => zapisDuvod(ctx, vykresli) }, 'Řeším problém') : null)));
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

async function zapisDuvod(ctx, poUlozeni) {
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
      // Po vyčerpání denního limitu jde zaměstnanec přijít jen kvůli problému.
      let duvod = null;
      if (akce === 'prichod' && !ctx.spravce) {
        const l = await ctx.data.limitDne();
        if (l && l.zbyvaMin <= 0) {
          duvod = await zeptejSeNaProblem(`Denní limit ${hodinyLimitu(l.limitMin)} je vyčerpaný`,
            `Dnes se už přetahuje o ${delka(-l.zbyvaMin)}. Přijít jde jen kvůli problému – napiš jakému. Michal to uvidí.`,
            'Zapsat příchod');
          if (!duvod) return;
        }
      }
      tl.disabled = true;
      try {
        const v = await ctx.data.dochazkaAkce(akce);
        if (duvod) await ctx.data.dochazkaDuvod(duvod);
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
      } catch (e) { ctx.chyba(e); tl.disabled = false; }
    },
  }, text);
  return h('div', { class: 'tlacitka', style: { flexDirection: 'column' } }, tl);
}

/** Tlačítko, kterým správce opraví čas úseku. */
const tlUpravit = (onclick, text = '✎ Upravit') => h('button', { type: 'button', class: 'tl-upravit', 'aria-label': 'Upravit čas', onclick }, text);

/** Úseky dne pod sebou: „7:30 – 11:45“, probíhající „12:30 – …“. Správce má u každého ✎ Upravit. */
function seznamUseku(useky, upravit = null) {
  if (!useky?.length) return null;
  return h('ul', { class: 'useky' }, useky.map((u) => h('li', null,
    h('b', null, rozsah(u)),
    u.rucne_upraveno ? h('span', { class: 'stitek oranzovy' }, 'upraveno') : null,
    upravit ? tlUpravit(() => upravit(u)) : null,
    bezSignalu(u).length ? h('small', null, `bez signálu, dorazilo ${bezSignalu(u).map((v) => formatCas(v)).join(', ')}`) : null)));
}

export async function obrazovkaDochazka(ctx, pohled) {
  if (pohled === 'vsichni' && ctx.spravce) return prehledVsech(ctx);
  const osobaId = pohled && ctx.spravce && pohled !== 'ja' ? pohled : ctx.ja.id;
  const jaSam = osobaId === ctx.ja.id;
  // Odpracované hodiny, týdny a výplatu vidí jen správce. Zaměstnanec jen dnešní ťuknutí (hlídá i databáze).
  // Správce: aspoň 6 týdnů a celý minulý měsíc (kvůli měsíční výplatě).
  const minulyMesic = obdobiVyplaty(pridejDny(`${ctx.dnes.slice(0, 7)}-01`, -1), { obdobi: 'mesic' }).od;
  const od = !ctx.spravce ? pridejDny(ctx.dnes, -1) : [pridejDny(ctx.dnes, -42), minulyMesic].sort()[0];
  const [useky, sazby] = await Promise.all([ctx.data.dochazka({ osoba_id: osobaId, od }), ctx.spravce ? ctx.data.sazby() : []]);
  const pravidla = pravidlaVyplaty(ctx);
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
      seznamUseku(dnesni, ctx.spravce ? (u) => upravUsek(ctx, { den: u.den, osobaId, u }) : null),
      limitDochazky(ctx, { vPraci: () => Boolean(probihajiciUsek(dnesni, { dnes: ctx.dnes })) }));
  };
  vykresliDnes();

  if (!ctx.spravce) {
    return h('div', null,
      hlavicka(ctx, 'Docházka', { pod: `${nazevDne(ctx.dnes)} ${formatDatum(ctx.dnes)}` }),
      obrazovka(
        pruhUkazky(ctx),
        kartaDnes,
        h('p', { class: 'tlumene', style: { textAlign: 'center', fontSize: '.9rem' } },
          'Ťukni PŘÍCHOD, když přijdeš, a ODCHOD, když odcházíš, i na přestávku. Za den je pro všechny dohromady '
          + `${hodinyLimitu(Math.round(Number(ctx.zaklad.nastaveni.limit_hodin_den ?? 8) * 60))}, víc jen kvůli problému. `
          + 'Přehled hodin a výplatu vede Michal.')));
  }

  const tydny = souhrnVyplat(useky, { sazba, obdobi, ...pravidla, dnes: ctx.dnes });
  const zapomenute = chybiOdchod(useky, { dnes: ctx.dnes });
  const osoba = ctx.zaklad.osoby.find((o) => o.id === osobaId);

  return h('div', null,
    hlavicka(ctx, jaSam ? 'Docházka' : osoba?.jmeno || 'Docházka', {
      pod: jaSam ? `${nazevDne(ctx.dnes)} ${formatDatum(ctx.dnes)}` : 'docházka',
      zpet: jaSam ? null : '/dochazka/vsichni',
      vpravo: jaSam ? h('a', { class: 'tl svetle', href: '#/dochazka/vsichni' }, 'Všichni') : null,
    }),
    obrazovka(
      pruhUkazky(ctx),
      zapomenute.map((u) => h('div', { class: 'pruh varovani' }, '⚠️',
        h('div', { style: { flex: 1 } },
          h('b', null, `${nazevDne(u.den)} ${formatDatum(u.den)}: chybí odchod`), ` (příchod ${formatCas(u.prichod)}). `,
          jaSam ? 'Doplň, kdy jsi odešel.' : 'Zeptej se, kdy odešel/a, a doplň to.'),
        h('button', { class: 'tl svetle', onclick: () => upravUsek(ctx, { den: u.den, osobaId, u, jenOdchod: true }) }, 'Doplnit'))),
      jaSam || dnesni.length ? kartaDnes : null,
      h('h2', { class: 'sekce-titulek' }, obdobi === 'mesic' ? 'Výplatní měsíce' : 'Výplatní týdny'),
      !pravidla.potvrzeno ? h('div', { class: 'pruh info' }, 'ℹ️',
        h('div', null, 'Částky jsou zatím jen orientační. Pravidla výplaty ještě nejsou potvrzená.')) : null,
      tydny.length ? tydny.slice(0, 5).map((t, i) => kartaObdobi(ctx, t, { sazba, otevrena: i === 0, osobaId }))
        : h('div', { class: 'karta prazdne' }, 'Zatím žádná docházka.'),
      h('button', { class: 'tl svetle', style: { width: '100%' }, onclick: () => upravUsek(ctx, { den: ctx.dnes, osobaId, volbaDne: true }) },
        '+ Přidat úsek ručně')));
}

function kartaObdobi(ctx, t, { sazba, otevrena, osobaId }) {
  return h('details', { class: 'karta sekce-rutiny', open: otevrena },
    h('summary', null,
      h('div', null,
        h('div', null, t.nazev),
        h('div', { class: 'tlumene', style: { fontWeight: 500, fontSize: '.9rem' } },
          `${formatHodiny(t.minut)}${sazba != null ? ` · ${formatKc(t.kProplaceni)}` : ''}`)),
      h('span', { class: 'pocet' }, t.vyplaceno ? h('span', { class: 'stitek zeleny' }, 'vyplaceno') : h('span', { class: 'stitek' }, 'k výplatě'))),
    h('div', { class: 'sekce-obsah' },
      h('table', { class: 'tabulka' },
        h('tbody', null, [...t.dny].sort((a, b) => (a.den < b.den ? -1 : 1)).map((d) => h('tr', null,
          h('td', null, `${nazevDne(d.den).slice(0, 2)} ${formatDatum(d.den)}`),
          h('td', null, d.useky.map((u) => h('div', { class: 'usek-v-tabulce' },
            h('span', null, rozsah(u)),
            u.rucne_upraveno ? h('span', { class: 'stitek oranzovy' }, 'upraveno') : null,
            tlUpravit(() => upravUsek(ctx, { den: d.den, osobaId, u }), '✎'),
            bezSignalu(u).length ? h('small', null, `bez signálu, dorazilo ${bezSignalu(u).map((v) => formatCas(v)).join(', ')}`) : null))),
          h('td', { class: 'cislo' }, formatHodiny(d.minut)))))),
      h('p', { class: 'tlumene', style: { fontSize: '.85rem', margin: '8px 0 0' } },
        '✎ = opravit nebo smazat čas. Chybějící úsek přidáš tlačítkem dole.'),
      sazba != null ? h('div', { style: { marginTop: '10px' } },
        radekSouhrnu('Odpracováno', formatHodiny(t.minut)),
        radekSouhrnu(`Mzda (${formatKc(sazba)}/h)`, formatKc(t.castka)),
        t.zalohy ? radekSouhrnu('Zálohy', `− ${formatKc(t.zalohy)}`) : null,
        radekSouhrnu(h('b', null, 'K proplacení'), h('b', null, formatKc(t.kProplaceni)))) : null,
      osobaId !== ctx.ja.id ? h('div', { class: 'tlacitka', style: { marginTop: '14px' } },
        h('button', { class: 'tl svetle', onclick: () => zadejZalohu(ctx, t) }, 'Záloha'),
        h('button', { class: `tl ${t.vyplaceno ? 'svetle' : 'zelene'}`, onclick: () => oznacVyplaceno(ctx, t) },
          t.vyplaceno ? 'Zrušit vyplaceno' : 'Vyplaceno')) : null));
}

const radekSouhrnu = (a, b) => h('div', { class: 'radek', style: { padding: '4px 0' } }, h('div', { class: 'hlavni' }, a), h('div', null, b));

/** Úprava, doplnění nebo přidání úseku správcem. Odchod před příchodem = odchod po půlnoci. */
async function upravUsek(ctx, { den, osobaId, u = null, jenOdchod = false, volbaDne = false }) {
  const datum = h('input', { class: 'vstup velky', type: 'date', value: den, max: ctx.dnes });
  const prichod = h('input', { class: 'vstup velky', type: 'time', value: u ? casPole(u.prichod) : '' });
  const odchod = h('input', { class: 'vstup velky', type: 'time', value: u?.odchod ? casPole(u.odchod) : '' });
  const pole = (popis, vstup) => h('label', { class: 'pole' }, h('div', { class: 'label' }, popis), vstup);
  const akce = await panel({
    titulek: jenOdchod ? 'Doplnit odchod' : u ? 'Upravit úsek' : 'Přidat úsek',
    podtitulek: `${volbaDne ? '' : `${nazevDne(den)} ${formatDatum(den)}. `}Ruční změna se u úseku označí, aby bylo vidět, že čas nezapsalo tlačítko.`,
    obsah: (zavrit) => h('div', null,
      volbaDne ? pole('Den', datum) : null,
      jenOdchod ? h('p', { class: 'popis' }, `Příchod ${formatCas(u.prichod)}`) : pole('Příchod', prichod),
      pole(jenOdchod ? 'Odchod' : 'Odchod (prázdné = ještě je v práci)', odchod),
      h('button', { class: 'tl plne velke', style: { width: '100%' }, onclick: () => zavrit('ulozit') }, 'Uložit'),
      u && !jenOdchod ? h('button', { class: 'tl text', style: { width: '100%', marginTop: '8px', color: 'var(--cervena)' }, onclick: () => zavrit('smazat') },
        'Smazat úsek') : null),
  });
  if (!akce) return;
  try {
    if (akce === 'smazat') {
      if (!await potvrd('Smazat úsek?', `${rozsah(u)} se z docházky odstraní.`, { ano: 'Smazat', nebezpecne: true })) return;
      await ctx.data.smazUsek(u.id);
      toast('Úsek smazán');
    } else {
      const den2 = volbaDne ? datum.value : den;
      if (!den2 || (!jenOdchod && !prichod.value) || (jenOdchod && !odchod.value)) throw new Error('Vyplň čas.');
      const p = jenOdchod ? u.prichod : okamzikVPraze(den2, prichod.value);
      let o = odchod.value ? okamzikVPraze(den2, odchod.value) : null;
      if (o && Date.parse(o) <= Date.parse(p)) o = okamzikVPraze(pridejDny(den2, 1), odchod.value);
      const zaChvili = Date.now() + 5 * 60000;
      if (Date.parse(p) > zaChvili || (o && Date.parse(o) > zaChvili)) throw new Error('Čas nemůže být v budoucnosti.');
      if (u) await ctx.data.upravDochazku(u.id, jenOdchod ? { odchod: o } : { prichod: p, odchod: o });
      else await ctx.data.pridejUsek({ osoba_id: osobaId, prichod: p, odchod: o });
      toast('Uloženo');
    }
    ctx.obnov();
  } catch (e) { ctx.chyba(e); }
}

async function zadejZalohu(ctx, t) {
  const posledni = [...t.useky].sort((a, b) => Date.parse(b.prichod) - Date.parse(a.prichod))[0];
  const vstup = h('input', { class: 'vstup velky', type: 'number', inputmode: 'numeric', value: posledni.zaloha_kc || '' });
  const ok = await panel({
    titulek: 'Záloha',
    podtitulek: `Zapíše se ke dni ${formatDatum(posledni.den)} a odečte se v tomhle výplatním období.`,
    obsah: (zavrit) => h('div', null, h('div', { class: 'pole' }, vstup),
      h('button', { class: 'tl plne velke', onclick: () => zavrit(true) }, 'Uložit')),
  });
  if (!ok) return;
  try {
    await ctx.data.upravDochazku(posledni.id, { zaloha_kc: vstup.value ? Number(vstup.value) : null });
    ctx.obnov();
  } catch (e) { ctx.chyba(e); }
}

async function oznacVyplaceno(ctx, t) {
  const nove = !t.vyplaceno;
  if (!await potvrd(nove ? 'Označit jako vyplacené?' : 'Zrušit vyplacení?',
    nove ? `${t.nazev}: ${formatHodiny(t.minut)}, ${formatKc(t.kProplaceni)}.` : 'Období půjde znovu upravit.')) return;
  try {
    for (const u of t.useky) await ctx.data.upravDochazku(u.id, { vyplaceno: nove });
    ctx.obnov();
  } catch (e) { ctx.chyba(e); }
}

async function prehledVsech(ctx) {
  const od = [pridejDny(ctx.dnes, -14), `${ctx.dnes.slice(0, 7)}-01`].sort()[0];
  const [useky, sazby] = await Promise.all([ctx.data.dochazka({ od }), ctx.data.sazby()]);
  const pravidla = pravidlaVyplaty(ctx);
  const lide = ctx.zaklad.osoby.filter((o) => o.aktivni);
  const zamestnanci = new Set(ctx.zaklad.osoby.filter((o) => o.role === 'zamestnanec').map((o) => o.id));
  const limitMin = Math.round(Number(ctx.zaklad.nastaveni.limit_hodin_den ?? 8) * 60);
  const nadLimitem = dnyNadLimitem(useky, { zamestnanci, limitMin, dnes: ctx.dnes }).filter((d) => d.den >= pridejDny(ctx.dnes, -14));
  return h('div', null,
    hlavicka(ctx, 'Docházka – všichni', { pod: `${nazevDne(ctx.dnes)} ${formatDatum(ctx.dnes)}`, zpet: '/dochazka' }),
    obrazovka(
      pruhUkazky(ctx),
      h('section', { class: 'karta' },
        h('h2', null, `👥 Limit ${hodinyLimitu(limitMin)} za den pro všechny`),
        limitDochazky(ctx),
        nadLimitem.length ? [
          h('div', { class: 'label', style: { margin: '12px 0 4px', fontWeight: 700 } }, 'Kdy se přetáhlo (14 dní)'),
          h('ul', { class: 'seznam' }, nadLimitem.map((d) => h('li', null,
            h('div', { class: 'radek' },
              h('div', { class: 'hlavni' },
                h('div', { class: 'nazev' }, `${nazevDne(d.den)} ${formatDatum(d.den)} · ${formatHodiny(d.minut)}`),
                h('div', { class: 'vedlejsi' }, d.lide.map((x) => `${ctx.jmeno(x.osoba_id)} ${formatHodiny(x.minut)}`).join(', '))),
              h('span', { class: `stitek ${d.duvody.length ? 'oranzovy' : 'cerveny'}` }, `⚠️ +${formatHodiny(d.prescas)}`)),
            h('div', { class: 'vedlejsi', style: { marginTop: '4px', color: d.duvody.length ? 'var(--text2)' : 'var(--cervena)' } },
              d.duvody.length ? `Důvod: ${d.duvody.join('; ')}` : 'Bez zapsaného důvodu.'))))]
          : h('p', { class: 'popis', style: { marginTop: '8px' } }, 'Za posledních 14 dní se limit nepřetáhl.')),
      h('section', { class: 'karta' },
        h('ul', { class: 'seznam' }, lide.map((o) => {
          const moje = useky.filter((u) => u.osoba_id === o.id);
          const dnesni = dnesniUseky(moje, ctx.dnes);
          const radekSazby = sazby.find((s) => s.osoba_id === o.id);
          const sazba = radekSazby?.sazba_kc_h ?? null;
          const obdobi = radekSazby?.vyplata || 'tyden';
          const aktualni = obdobiVyplaty(ctx.dnes, { obdobi, tydenKonci: pravidla.tydenKonci });
          const tyden = souhrnVyplat(moje, { sazba, obdobi, ...pravidla, dnes: ctx.dnes }).find((t) => t.klic === aktualni.klic);
          const chybi = chybiOdchod(moje, { dnes: ctx.dnes }).length;
          return h('li', null, h('a', { class: 'radek karta-odkaz', href: `#/dochazka/${o.id}` },
            h('div', { class: 'hlavni' },
              h('div', { class: 'nazev' }, o.jmeno),
              h('div', { class: 'vedlejsi' }, stavDne(dnesni, ctx.dnes, false).filter(Boolean).join(' '),
                chybi ? h('span', { class: 'stitek cerveny', style: { marginLeft: '6px' } }, '⚠️ chybí odchod') : null)),
            h('div', { style: { textAlign: 'right' } },
              h('div', { style: { fontWeight: 700 } }, tyden ? formatHodiny(tyden.minut) : '0 h'),
              h('div', { class: 'vedlejsi' }, [obdobi === 'mesic' ? 'tento měsíc' : 'tento týden',
                tyden && sazba != null ? formatKc(tyden.kProplaceni) : ''].filter(Boolean).join(' · ')))));
        })))));
}
