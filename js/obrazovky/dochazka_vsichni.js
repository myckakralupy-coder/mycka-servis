// Docházka a výplaty všech pro správce (Michal 5. 12. 2026: „mně dodělej, ať já vidím všechny docházky a můžu je
// spravovat přehledně“).
// • Výplaty: u každého minulé a toto výplatní období – hodiny, zálohy, kolik vyplatit; vyplaceno jedním ťuknutím.
//   Zálohy, které si lidi za poslední týden zapsali sami, jsou vidět zvlášť.
// • Docházka po dnech za vybraný měsíc (‹ › mezi měsíci, filtr na člověka): kdo kdy byl, ťuknutím na úsek oprava nebo
//   smazání, přidání úseku komukoli, součty za měsíc, chybějící odchody a dny nad denním limitem.
// • Přetažení přes denní strop (Michal 19. 12.): proplatí se, jen když ho správce schválí (pretazeni.js, db/058).
// • Denní limit a záznam změn jako dřív.
import { h, nahrad, vyber } from '../ui.js';
import {
  souhrnVyplat, obdobiVyplaty, pridejDny, pridejMesice, zacatekMinulehoMesice, dochazkaPoDnech, souctyLidi,
  dnyNadLimitem, dnesniUseky, formatHodiny, formatKc, formatDatum, formatCas, nazevDne, dnesISO, pretazeniZapnuto,
} from '../logika.js';
import { hlavicka, obrazovka, pruhUkazky } from './spolecne.js';
import { kartaNovychZmen, zaznamZmen } from './zmeny_dochazky.js';
import { obrazovkaDochazka, upravUsek, limitDochazky, stavDne, rozsah } from './dochazka.js';
import { adresaUpravy, chybejiciOdchody, kartaChybejicich } from './dochazka_uprava.js';
import { pravidlaVyplaty, zadejZalohu, oznacVyplaceno, kc, pretazeniDneText } from './vyplaty.js';
import { delkaPretazeni, kartaPretazeniVsech, nactiPretazeni, zmenRozhodnuti } from './pretazeni.js';

const velke = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** Do úzké tabulky: „36 h 30“ místo „36 h 30 min“, ať je na telefonu vidět i mzda. */
const hodinyKratce = (m) => formatHodiny(m).replace(' min', '');
const hodinyLimitu = (m) => (m % 60 ? formatHodiny(m) : `${m / 60} h`);

export async function obrazovkaDochazkaVsech(ctx) {
  if (!ctx.spravce) return obrazovkaDochazka(ctx);
  const pravidla = pravidlaVyplaty(ctx);
  // Minulé a toto výplatní období každého leží vždycky od začátku minulého měsíce dál (týden i měsíc).
  const odVyplat = zacatekMinulehoMesice(ctx.dnes);
  const [useky, zalohy, sazby, zmeny, pretazeni, bezOdchodu] = await Promise.all([
    ctx.data.dochazka({ od: odVyplat }),
    ctx.data.zalohyVyplaty({ od: odVyplat }).catch(() => []),
    ctx.data.sazby(),
    ctx.data.zmenyDochazky({ od: pridejDny(ctx.dnes, -30) }).catch(() => []),
    nactiPretazeni(ctx),
    ctx.data.dochazkaBezOdchodu().catch(() => []),
  ]);
  // Lidé, kteří chodí do práce, a kdokoli, kdo v načtené době docházku má (i když už je vypnutý).
  const lide = ctx.zaklad.osoby
    .filter((o) => (o.aktivni && o.role !== 'nahled') || useky.some((u) => u.osoba_id === o.id))
    .sort((a, b) => a.jmeno.localeCompare(b.jmeno, 'cs'));
  return h('div', null,
    hlavicka(ctx, 'Docházka a výplaty', { pod: 'všichni', zpet: '/dochazka' }),
    obrazovka(
      pruhUkazky(ctx),
      h('a', { class: 'tl plne velke uprav-dochazku', href: adresaUpravy() }, '✎ Upravit docházku komukoli'),
      kartaChybejicich(ctx, chybejiciOdchody(ctx, bezOdchodu)),
      kartaNovychZmen(ctx, zmeny, { odkaz: false }),
      pretazeniZapnuto(ctx.zaklad.nastaveni) ? kartaPretazeniVsech(ctx, pretazeni, { sazby, poZmene: () => ctx.obnov() }) : null,
      kartaVyplat(ctx, { lide, useky, zalohy, sazby, pravidla, pretazeni }),
      sekceMesice(ctx, { lide, nactene: useky, odNactenych: odVyplat, sazby, pravidla, zmeny, nactenePretazeni: pretazeni }),
      kartaLimitu(ctx, { lide, useky }),
      zaznamZmen(ctx, zmeny, { sJmenem: true, obdobi: 'za 30 dní' })));
}

// ---------- Výplaty všech ----------
function kartaVyplat(ctx, { lide, useky, zalohy, sazby, pravidla, pretazeni }) {
  const radky = lide.map((o) => {
    const rs = sazby.find((s) => s.osoba_id === o.id);
    const sazba = rs?.sazba_kc_h ?? null;
    const obdobi = rs?.vyplata || 'tyden';
    const moje = useky.filter((u) => u.osoba_id === o.id);
    const ted = obdobiVyplaty(ctx.dnes, { obdobi, tydenKonci: pravidla.tydenKonci });
    const minule = obdobiVyplaty(pridejDny(ted.od, -1), { obdobi, tydenKonci: pravidla.tydenKonci });
    const vse = souhrnVyplat(moje, { sazba, obdobi, ...pravidla, dnes: ctx.dnes,
      zalohy: zalohy.filter((z) => z.osoba_id === o.id), vcetne: [ctx.dnes, minule.od], pretazeni: pretazeni.filter((p) => p.osoba_id === o.id) });
    return { o, sazba, obdobi, dnesni: dnesniUseky(moje, ctx.dnes),
      ted: vse.find((t) => t.klic === ted.klic), minule: vse.find((t) => t.klic === minule.klic) };
  }).filter((r) => r.sazba != null || !r.ted.prazdne || !r.minule.prazdne);

  const kVyplate = radky.filter((r) => r.sazba != null && !r.minule.prazdne && !r.minule.vyplaceno)
    .reduce((s, r) => s + r.minule.kProplaceni, 0);
  const zatim = radky.filter((r) => r.sazba != null && !r.ted.vyplaceno).reduce((s, r) => s + r.ted.kProplaceni, 0);
  // Zálohy, které si lidi zapsali sami za posledních 7 dní (ať o nich Michal ví).
  const hranice = Date.now() - 7 * 86400000;
  const noveZalohy = radky.flatMap((r) => [...r.minule.zalohySeznam, ...r.ted.zalohySeznam])
    .filter((z) => z.zapsal && z.zapsal === z.osoba_id && z.zapsal !== ctx.ja.id && Date.parse(z.zapsano) > hranice)
    .sort((a, b) => (a.zapsano < b.zapsano ? 1 : -1));

  const radekObdobi = (r, t, { bezi }) => {
    const akce = t.prazdne ? null
      : t.vyplaceno ? h('span', { class: 'stitek zeleny' }, '✓ vyplaceno')
        : h('button', { type: 'button', class: `tl male ${bezi ? 'svetle' : 'zelene'}`, onclick: () => oznacVyplaceno(ctx, t, r.o.id) }, 'Vyplaceno');
    return h('div', { class: `vyplata-obdobi${t.vyplaceno ? ' hotovo' : ''}` },
      h('div', { class: 'vyplata-obdobi-nazev' }, t.nazev, h('span', { class: 'vyplata-obdobi-druh' }, bezi ? ' · běží' : ' · minulé')),
      h('b', { class: 'vyplata-obdobi-castka' }, r.sazba != null ? kc(t.kProplaceni) : '–'),
      h('div', { class: 'vyplata-obdobi-detail' }, [formatHodiny(t.minut), t.neproplaceno >= 1 ? `neproplaceno ${delkaPretazeni(t.neproplaceno)}` : null,
        t.zalohy ? `zálohy −${formatKc(t.zalohy)}` : null].filter(Boolean).join(' · ')),
      akce);
  };

  return h('section', { class: 'karta vyplaty-vsech' },
    h('h2', null, '💰 Výplaty'),
    h('p', { class: 'popis' }, 'Minulé a toto výplatní období každého: kolik vyplatit (mzda minus zálohy). Ťukni na jméno pro detail.'),
    radky.length ? h('ul', { class: 'seznam' }, radky.map((r) => {
      const [stav, kdy] = stavDne(r.dnesni, ctx.dnes, false);
      const dnes = r.dnesni.length ? h('span', { class: `stitek ${stav === 'V práci' ? 'zeleny' : ''}` }, `${stav === 'V práci' ? 'v práci' : 'byl/a'} ${kdy}`) : null;
      return h('li', null,
        h('a', { class: 'radek karta-odkaz vyplata-clovek', href: `#/dochazka/${r.o.id}` },
          h('div', { class: 'hlavni' },
            h('div', { class: 'nazev' }, r.o.jmeno, r.o.aktivni ? null : h('span', { class: 'tlumene' }, ' (vypnutý)')),
            h('div', { class: 'vedlejsi' }, r.sazba != null ? `${formatKc(r.sazba)}/h · ${r.obdobi === 'mesic' ? 'měsíčně' : 'týdně'}` : 'sazba chybí', ' ', dnes)),
          h('span', { class: 'sipka-odkaz', 'aria-hidden': 'true' }, '›')),
        radekObdobi(r, r.minule, { bezi: false }),
        radekObdobi(r, r.ted, { bezi: true }));
    })) : h('p', { class: 'tlumene' }, 'Zatím tu nikdo není.'),
    radky.length ? h('div', { class: 'vyplaty-soucet' },
      h('div', null, h('span', null, 'Vyplatit za minulá období'), h('b', null, kc(kVyplate))),
      h('div', null, h('span', null, 'Tato období zatím'), h('span', null, kc(zatim)))) : null,
    noveZalohy.length ? h('div', { class: 'nove-zalohy' },
      h('div', { class: 'label' }, '🆕 Zálohy, které si lidi zapsali (7 dní)'),
      h('ul', { class: 'seznam' }, noveZalohy.map((z) => h('li', { class: 'radek' },
        h('div', { class: 'hlavni' },
          h('div', { class: 'nazev' }, `${ctx.jmeno(z.osoba_id)} · ${nazevDne(z.den).slice(0, 2)} ${formatDatum(z.den)}`),
          h('div', { class: 'vedlejsi' }, [z.poznamka, `zapsáno ${formatDatum(dnesISO(new Date(z.zapsano)))} v ${formatCas(z.zapsano)}`].filter(Boolean).join(' · '))),
        h('b', null, `−${formatKc(z.castka)}`))))) : null,
    h('button', {
      type: 'button', class: 'tl svetle', style: { width: '100%', marginTop: '12px' },
      onclick: () => zadejZalohu(ctx, { lide: lide.filter((o) => o.aktivni) }),
    }, '+ Zapsat zálohu'));
}

// ---------- Docházka všech po dnech za vybraný měsíc ----------
function sekceMesice(ctx, { lide, nactene, odNactenych, sazby, pravidla, zmeny, nactenePretazeni }) {
  const uzel = h('section', { class: 'karta dochazka-mesic' });
  const p = ctx.parametry();
  const tentoMesic = ctx.dnes.slice(0, 7);
  const stav = {
    mesic: /^\d{4}-\d{2}$/.test(p.get('mesic') || '') && p.get('mesic') <= tentoMesic ? p.get('mesic') : tentoMesic,
    osoba: lide.some((o) => o.id === p.get('osoba')) ? p.get('osoba') : '',
  };
  // Měsíc a člověk jsou v adrese (po úpravě úseku se obrazovka vrátí tam, kde byla), přepnutí ale nescrolluje nahoru.
  const doAdresy = () => {
    const q = new URLSearchParams();
    if (stav.mesic !== tentoMesic) q.set('mesic', stav.mesic);
    if (stav.osoba) q.set('osoba', stav.osoba);
    const s = q.toString();
    history.replaceState(history.state, '', `#/dochazka/vsichni${s ? `?${s}` : ''}`);
  };
  const zamestnanci = new Set(lide.filter((o) => ['zamestnanec', 'brigada'].includes(o.role)).map((o) => o.id));
  const limitMin = Math.round(Number(ctx.zaklad.nastaveni.limit_hodin_den ?? 8) * 60);
  let poradi = 0;

  const vykresli = async () => {
    const moje = ++poradi;
    const m = obdobiVyplaty(`${stav.mesic}-01`, { obdobi: 'mesic' });
    const prepni = (zmena) => { Object.assign(stav, zmena); doAdresy(); vykresli(); };
    const nadpis = h('div', { class: 'dochazka-mesic-hlava' },
      h('h2', null, '🗓️ Docházka po dnech'),
      h('button', {
        type: 'button', class: 'tl svetle male',
        onclick: () => upravUsek(ctx, { den: m.do < ctx.dnes ? m.do : ctx.dnes, osobaId: stav.osoba || null, volbaDne: true, zmeny, lide: lide.filter((o) => o.aktivni) }),
      }, '+ Přidat úsek'));
    const navigace = h('div', { class: 'mesic-nav' },
      h('button', { type: 'button', class: 'tl svetle', 'aria-label': 'Předchozí měsíc', onclick: () => prepni({ mesic: pridejMesice(m.od, -1).slice(0, 7) }) }, '‹'),
      h('div', { class: 'mesic-nav-nazev' }, velke(m.nazev)),
      h('button', {
        type: 'button', class: 'tl svetle', 'aria-label': 'Další měsíc', disabled: stav.mesic >= tentoMesic,
        onclick: () => prepni({ mesic: pridejMesice(m.od, 1).slice(0, 7) }),
      }, '›'));
    const filtr = vyber([['', 'Všichni'], ...lide.map((o) => [o.id, o.jmeno])], { vybrane: [stav.osoba], jednaJedina: true });
    filtr.uzel.classList.add('filtr-lidi');
    filtr.uzel.addEventListener('change', () => prepni({ osoba: filtr.hodnoty()[0] || '' }));

    let useky;
    let pretazeni = nactenePretazeni;
    if (m.od >= odNactenych) {
      useky = nactene.filter((u) => u.den >= m.od && u.den <= m.do);
    } else {
      nahrad(uzel, nadpis, navigace, filtr.uzel, h('p', { class: 'tlumene', style: { margin: '12px 0 4px' } }, 'Načítám…'));
      try {
        [useky, pretazeni] = await Promise.all([ctx.data.dochazka({ od: m.od, do_: m.do }), nactiPretazeni(ctx, { od: m.od, do_: m.do })]);
      } catch (e) {
        if (moje === poradi) nahrad(uzel, nadpis, navigace, filtr.uzel, h('div', { class: 'pruh chyba', style: { marginTop: '12px' } }, e.message));
        return;
      }
      if (moje !== poradi) return;
    }

    const dny = dochazkaPoDnech(useky, { zaokrouhleni: pravidla.zaokrouhleni, dnes: ctx.dnes, pretazeni });
    // Dny před začátkem schvalování: jen upozornění, proplácejí se celé. Novější mají přetažení u člověka.
    const nadLimitem = new Map(dnyNadLimitem(useky, { zamestnanci, limitMin, dnes: ctx.dnes })
      .filter((d) => !pretazeniZapnuto(ctx.zaklad.nastaveni) || d.den < ctx.zaklad.nastaveni.pretazeni_od).map((d) => [d.den, d]));
    const vybrane = stav.osoba
      ? dny.map((d) => ({ ...d, lide: d.lide.filter((r) => r.osoba_id === stav.osoba) })).filter((d) => d.lide.length)
        .map((d) => ({ ...d, minut: d.lide.reduce((s, r) => s + r.minut, 0) }))
      : dny;
    const soucty = souctyLidi(dny).sort((a, b) => ctx.jmeno(a.osoba_id).localeCompare(ctx.jmeno(b.osoba_id), 'cs'));
    const sazbaKoho = (id) => sazby.find((s) => s.osoba_id === id)?.sazba_kc_h ?? null;
    const kc = (r) => (sazbaKoho(r.osoba_id) == null ? null : Math.round(((r.minut - r.neproplaceno) / 60) * Number(sazbaKoho(r.osoba_id))));
    const zobrazene = stav.osoba ? soucty.filter((r) => r.osoba_id === stav.osoba) : soucty;
    const celkem = zobrazene.reduce((s, r) => ({ minut: s.minut + r.minut, kc: s.kc + (kc(r) || 0) }), { minut: 0, kc: 0 });

    const tabulkaSouctu = zobrazene.length ? h('div', { class: 'tabulka-obal' }, h('table', { class: 'tabulka soucty-mesice' },
      h('thead', null, h('tr', null, h('th', null, 'Za měsíc'), h('th', { class: 'cislo' }, 'dní'), h('th', { class: 'cislo' }, 'hodin'), h('th', { class: 'cislo' }, 'mzda'))),
      h('tbody', null, zobrazene.map((r) => h('tr', null,
        h('td', null, h('button', { type: 'button', class: 'odkaz-jmeno', onclick: () => prepni({ osoba: stav.osoba === r.osoba_id ? '' : r.osoba_id }) }, ctx.jmeno(r.osoba_id)),
          r.chybiOdchod ? h('div', null, h('span', { class: 'stitek cerveny' }, `⚠️ ${r.chybiOdchod}× bez odchodu`)) : null),
        h('td', { class: 'cislo' }, String(r.dni)),
        h('td', { class: 'cislo' }, hodinyKratce(r.minut), r.neproplaceno >= 1 ? h('small', { class: 'pretazeni-den ceka' }, `z toho ${delkaPretazeni(r.neproplaceno)} neproplaceno`) : null),
        h('td', { class: 'cislo' }, kc(r) == null ? '–' : formatKc(kc(r)))))),
      zobrazene.length > 1 ? h('tfoot', null, h('tr', null, h('th', null, 'Celkem'), h('th', null), h('th', { class: 'cislo' }, hodinyKratce(celkem.minut)),
        h('th', { class: 'cislo' }, formatKc(celkem.kc)))) : null)) : null;

    const denBlok = (d) => {
      const limit = !stav.osoba ? nadLimitem.get(d.den) : null;
      return h('div', { class: `den-vsech${d.den === ctx.dnes ? ' dnes' : ''}` },
        h('div', { class: 'den-vsech-hlava' },
          h('b', null, `${nazevDne(d.den)} ${formatDatum(d.den)}`, d.den === ctx.dnes ? ' · dnes' : ''),
          limit ? h('span', { class: `stitek ${limit.duvody.length ? 'oranzovy' : 'cerveny'}`, title: limit.duvody.join('; ') || 'Bez zapsaného důvodu.' },
            `⚠️ nad limit +${formatHodiny(limit.prescas)}`) : null,
          h('span', { class: 'den-vsech-soucet' }, formatHodiny(d.minut))),
        d.lide.map((r) => h('div', { class: 'den-vsech-clovek' },
          h('a', { class: 'den-vsech-jmeno', href: `#/dochazka/${r.osoba_id}` }, ctx.jmeno(r.osoba_id)),
          h('div', { class: 'den-vsech-useky' }, r.useky.map((u) => {
            const druh = u.odchod ? '' : u.id === r.beziId ? ' bezi' : ' chybi';
            return h('button', {
              type: 'button', class: `usek-chip${druh}${u.rucne_upraveno ? ' upraveno' : ''}${u.vyplaceno ? ' vyplaceno' : ''}`,
              title: [u.rucne_upraveno ? 'ručně upravený' : null, u.vyplaceno ? 'vyplacený' : null, druh === ' chybi' ? 'chybí odchod' : null].filter(Boolean).join(', ') || 'Upravit',
              onclick: () => upravUsek(ctx, { den: u.den, osobaId: u.osoba_id, u, zmeny }),
            }, druh === ' chybi' ? `${formatCas(u.prichod)} – ?` : rozsah(u));
          })),
          h('span', { class: 'den-vsech-hodiny' }, formatHodiny(r.minut),
            r.pretazeni ? h('button', { type: 'button', class: 'pretazeni-chip', onclick: () => zmenRozhodnuti(ctx, r.pretazeni, () => ctx.obnov()) }, pretazeniDneText(r.pretazeni)) : null))),
        limit && limit.duvody.length ? h('div', { class: 'den-vsech-duvod' }, `Důvod přetažení: ${limit.duvody.join('; ')}`) : null);
    };

    nahrad(uzel, nadpis, navigace, filtr.uzel,
      stav.osoba ? h('a', { class: 'tl svetle plne', href: `#/dochazka/${stav.osoba}`, style: { marginTop: '10px' } },
        `${ctx.jmeno(stav.osoba)}: výplata a zálohy ›`) : null,
      tabulkaSouctu,
      vybrane.length ? h('div', { class: 'dny-vsech' }, vybrane.map(denBlok))
        : h('p', { class: 'tlumene', style: { margin: '12px 0 4px' } }, `Za ${m.nazev} tu žádná docházka není.`),
      h('p', { class: 'tlumene napoveda-mesic' }, 'Ťukni na čas úseku a opravíš ho nebo smažeš. Oranžový okraj = ručně upravený, '
        + 'červený = chybí odchod, zelený = právě v práci.'));
  };
  vykresli();
  return uzel;
}

// ---------- Denní limit pro všechny (jako dřív) ----------
function kartaLimitu(ctx, { lide, useky }) {
  if (pretazeniZapnuto(ctx.zaklad.nastaveni)) return null;   // nahrazuje ji Přetažení nahoře
  const zamestnanci = new Set(lide.filter((o) => ['zamestnanec', 'brigada'].includes(o.role)).map((o) => o.id));
  const limitMin = Math.round(Number(ctx.zaklad.nastaveni.limit_hodin_den ?? 8) * 60);
  const nadLimitem = dnyNadLimitem(useky, { zamestnanci, limitMin, dnes: ctx.dnes }).filter((d) => d.den >= pridejDny(ctx.dnes, -14));
  return h('section', { class: 'karta' },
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
      : h('p', { class: 'popis', style: { marginTop: '8px' } }, 'Za posledních 14 dní se limit nepřetáhl.'));
}
