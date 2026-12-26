// Výplata a zálohy (Michal 5. 12. 2026: „dodělej u výplat i viditelný součet financí za své účtovací období, ať to
// každý vidí, i s možností dopsat tam zálohy s datumem“). Každý, kdo chodí do práce, vidí svou výplatu za své výplatní
// období (týden nebo měsíc podle Správy → Lidé): odpracované hodiny, sazbu, mzdu, zálohy s datem a kolik zbývá
// k výplatě. Zálohu si zapíše každý sám (datum nejvýš 7 dní zpátky, opravit nebo smazat do 24 hodin), správce
// komukoli a kdykoli. Vyplacené období označí správce jedním ťuknutím (úseky i zálohy). Pravidla hlídá databáze (db/027).
import { h, panel, potvrd, toast, vyber } from '../ui.js';
import {
  formatKc, formatHodiny, formatDatum, formatCas, nazevDne, pridejDny, dnesISO, cteniCisla, kontrolaZalohy,
  smiUpravitZalohu, DNY_ZALOHY,
} from '../logika.js';
import { delkaPretazeni } from './pretazeni.js';

export function pravidlaVyplaty(ctx) {
  const v = ctx.zaklad.nastaveni.vyplata || {};
  return { tydenKonci: v.tyden_konci ?? 5, zaokrouhleni: v.zaokrouhleni_min || 0, potvrzeno: Boolean(v.potvrzeno) };
}

// „do pátku“ – výplatní týden končí tímhle dnem (1 = po … 7 = ne)
const DO_DNE = ['', 'do pondělí', 'do úterý', 'do středy', 'do čtvrtka', 'do pátku', 'do soboty', 'do neděle'];

/** „Sazba 260 Kč/h · výplata měsíčně“, „… týdně (do pátku)“. */
export function popisSazby(sazba, obdobi, tydenKonci = 5) {
  const vyplata = obdobi === 'mesic' ? 'měsíčně' : `týdně (${DO_DNE[tydenKonci] || 'do pátku'})`;
  return sazba == null ? `Sazba zatím není nastavená · výplata ${vyplata}` : `Sazba ${formatKc(sazba)}/h · výplata ${vyplata}`;
}

/** Částka se skutečným mínusem: „−2 000 Kč“ (záloha vyšší než mzda). */
export const kc = (n) => (n != null && n < 0 ? `−${formatKc(-n)}` : formatKc(n));

const rozsah = (u) => `${formatCas(u.prichod)} – ${u.odchod ? formatCas(u.odchod) : '…'}`;
const bezSignalu = (u) => Object.values(u.odeslano || {});
const radekPenez = (a, b, trida = '') => h('div', { class: `vyplata-radek${trida ? ` ${trida}` : ''}` }, h('span', null, a), h('span', null, b));

/** Kdo a kdy zálohu zapsal (a kdo ji naposled upravil). */
function kdoZapsal(ctx, z) {
  if (z.zUseku || !z.zapsal) return 'zapsáno dřív u docházky';
  const kdy = z.zapsano ? `, ${formatDatum(dnesISO(new Date(z.zapsano)))} v ${formatCas(z.zapsano)}` : '';
  return [`zapsal/a ${ctx.jmeno(z.zapsal)}${kdy}`, z.zmenil ? `upravil/a ${ctx.jmeno(z.zmenil)}` : null, z.vFronte ? 'odešle se, až bude signál' : null]
    .filter(Boolean).join(' · ');
}

function radekZalohy(ctx, z) {
  const smi = smiUpravitZalohu(z, { ja: ctx.ja.id, spravce: ctx.spravce });
  return h('li', { class: 'zaloha' },
    h('div', { class: 'zaloha-text' },
      h('div', null, h('b', null, `${nazevDne(z.den).slice(0, 2)} ${formatDatum(z.den)}`), z.poznamka ? ` · ${z.poznamka}` : ''),
      h('small', null, kdoZapsal(ctx, z))),
    h('span', { class: 'zaloha-castka' }, `− ${formatKc(z.castka)}`),
    smi ? h('button', { type: 'button', class: 'tl-upravit', 'aria-label': 'Upravit zálohu', onclick: () => zadejZalohu(ctx, { osobaId: z.osoba_id, z }) }, '✎') : null);
}

/** Přetažení u dne: „+28 min ⏳“ (čeká), ✅ (proplatí se), ✋ (neproplatí se). */
const ZNAK_PRETAZENI = { ceka: ['⏳', 'čeká na schválení'], schvaleno: ['✅', 'proplatí se'], castecne: ['✅', 'proplatí se zčásti'], neschvaleno: ['✋', 'neproplatí se'] };
export function pretazeniDneText(p) {
  if (!p) return null;
  const [znak, popis] = ZNAK_PRETAZENI[p.stav] || ZNAK_PRETAZENI.ceka;
  return h('small', { class: `pretazeni-den ${p.stav}`, title: `Přetažení: ${popis}`, 'aria-label': `přetažení ${delkaPretazeni(p.minut)}, ${popis}` }, `+${delkaPretazeni(p.minut)} ${znak}`);
}

/** Peníze za období: odpracováno, co je přes denní strop a neproplácí se, mzda, zálohy s datem a kolik zbývá k výplatě. */
export function prehledPenez(ctx, t, { sazba }) {
  return h('div', { class: 'vyplata-prehled' },
    radekPenez('Odpracováno', formatHodiny(t.minut)),
    t.neproplaceno >= 1 ? radekPenez(t.dny.some((d) => d.pretazeni?.stav === 'ceka') ? 'Přetažení, čeká na schválení' : 'Přetažení, neproplácí se', `− ${delkaPretazeni(t.neproplaceno)}`) : null,
    sazba != null ? radekPenez(`Mzda (${formatKc(sazba)}/h)`, formatKc(t.castka))
      : radekPenez('Mzda', h('span', { class: 'tlumene' }, 'sazba není nastavená')),
    t.zalohySeznam.length
      ? [radekPenez('Zálohy', `− ${formatKc(t.zalohy)}`), h('ul', { class: 'zalohy-seznam' }, t.zalohySeznam.map((z) => radekZalohy(ctx, z)))]
      : radekPenez('Zálohy', h('span', { class: 'tlumene' }, 'žádné')),
    sazba != null ? radekPenez(t.vyplaceno ? '✓ Vyplaceno' : 'K výplatě', h('b', null, kc(t.kProplaceni)),
      `celkem${t.vyplaceno ? ' vyplaceno' : ''}${t.kProplaceni < 0 ? ' minus' : ''}`) : null,
    sazba != null && t.kProplaceni < 0 && !t.vyplaceno
      ? h('p', { class: 'vyplata-pozn' }, 'Zálohy jsou zatím vyšší než mzda za odpracované hodiny.') : null);
}

/** Smí člověk do období zapsat zálohu? Správce vždycky; ostatní sobě do nevyplaceného období z posledních 7 dní. */
export function zalohaDoObdobi(ctx, t, osobaId) {
  if (ctx.spravce) return true;
  return osobaId === ctx.ja.id && !t.vyplaceno && t.od <= ctx.dnes && t.do >= pridejDny(ctx.dnes, -DNY_ZALOHY);
}

/**
 * Karta výplatního období: dny s úseky (✎ u těch, které smí člověk opravit), odpracováno, mzda, zálohy s datem
 * a kolik zbývá k výplatě. Správce označí období jako vyplacené (stejně jako v přehledu všech).
 */
export function kartaObdobi(ctx, t, { osobaId, sazba, otevrena = false, oprav = null, smi = () => true, popisek = null }) {
  const stav = t.prazdne ? null : t.vyplaceno ? h('span', { class: 'stitek zeleny' }, 'vyplaceno') : h('span', { class: 'stitek' }, 'k výplatě');
  const souhrn = [formatHodiny(t.minut), sazba != null && !t.prazdne ? `${t.vyplaceno ? 'vyplaceno' : 'k výplatě'} ${kc(t.kProplaceni)}` : null]
    .filter(Boolean).join(' · ');
  const zaloha = zalohaDoObdobi(ctx, t, osobaId);
  const vyplatit = ctx.spravce && !t.prazdne;
  return h('details', { class: 'karta sekce-rutiny obdobi-vyplaty', open: otevrena },
    h('summary', null,
      h('div', null,
        h('div', null, t.nazev, popisek ? h('span', { class: 'obdobi-popisek' }, popisek) : null),
        h('div', { class: 'tlumene', style: { fontWeight: 500, fontSize: '.9rem' } }, souhrn)),
      h('span', { class: 'pocet' }, stav)),
    h('div', { class: 'sekce-obsah' },
      t.dny.length ? h('table', { class: 'tabulka' },
        h('tbody', null, [...t.dny].sort((a, b) => (a.den < b.den ? -1 : 1)).map((d) => h('tr', null,
          h('td', null, `${nazevDne(d.den).slice(0, 2)} ${formatDatum(d.den)}`),
          h('td', null, d.useky.map((u) => h('div', { class: 'usek-v-tabulce' },
            h('span', null, rozsah(u)),
            u.rucne_upraveno ? h('span', { class: 'stitek oranzovy' }, 'upraveno') : null,
            !u.odchod && u.den < ctx.dnes ? h('span', { class: 'stitek cerveny' }, 'chybí odchod') : null,
            oprav && smi(u) ? h('button', { type: 'button', class: 'tl-upravit', 'aria-label': 'Upravit čas', onclick: () => oprav(u) }, '✎') : null,
            bezSignalu(u).length ? h('small', null, `bez signálu, dorazilo ${bezSignalu(u).map((v) => formatCas(v)).join(', ')}`) : null))),
          h('td', { class: 'cislo' }, formatHodiny(d.minut), pretazeniDneText(d.pretazeni))))))
        : h('p', { class: 'tlumene', style: { margin: '4px 0 0' } }, 'V tomhle období zatím žádná docházka.'),
      prehledPenez(ctx, t, { sazba }),
      zaloha || vyplatit ? h('div', { class: 'tlacitka', style: { marginTop: '12px' } },
        zaloha ? h('button', { type: 'button', class: 'tl svetle', onclick: () => zadejZalohu(ctx, { osobaId, obdobi: t }) }, '+ Záloha') : null,
        vyplatit ? h('button', { type: 'button', class: `tl ${t.vyplaceno ? 'svetle' : 'zelene'}`, onclick: () => oznacVyplaceno(ctx, t, osobaId) },
          t.vyplaceno ? 'Zrušit vyplaceno' : 'Vyplaceno') : null) : null));
}

/** Správce: celé výplatní období (úseky i zálohy) označí jako vyplacené, nebo vyplacení zruší. */
export async function oznacVyplaceno(ctx, t, osobaId) {
  const nove = !t.vyplaceno;
  const jmeno = ctx.jmeno(osobaId);
  const bezi = t.do >= ctx.dnes;
  const ceka = t.dny.filter((d) => d.pretazeni?.stav === 'ceka').reduce((s, d) => s + d.neproplaceno, 0);
  // Úsek bez odchodu se počítá jako 0 h – před vyplacením na něj upozornit (23. 12. 2026).
  const bezOdchodu = nove ? t.dny.flatMap((d) => d.useky).filter((u) => !u.odchod && u.den < ctx.dnes) : [];
  const text = nove
    ? `${bezOdchodu.length ? `⚠️ Chybí odchod: ${bezOdchodu.map((u) => `${formatDatum(u.den)} (příchod ${formatCas(u.prichod)})`).join(', ')}. Počítá se jako 0 h, nejdřív ho doplň. ` : ''}`
      + `${t.nazev}: ${formatHodiny(t.minut)}${t.kProplaceni != null ? `, k výplatě ${kc(t.kProplaceni)}` : ''}.`
      + `${ceka >= 1 ? ` Přetažení ${delkaPretazeni(ceka)} ještě čeká na tvoje schválení, v částce není.` : ''}`
      + `${bezi ? ` Období ještě běží (do ${formatDatum(t.do)}).` : ''} Docházka i zálohy v tomhle období se zamknou.`
    : `${t.nazev} půjde znovu upravit.`;
  if (!await potvrd(nove ? `${jmeno} – vyplaceno?` : `${jmeno} – zrušit vyplacení?`, text, { ano: nove ? 'Vyplaceno' : 'Zrušit vyplacení' })) return;
  try {
    await ctx.data.vyplataVyplaceno({ osoba_id: osobaId, od: t.od, do_: t.do, vyplaceno: nove });
    toast(nove ? 'Vyplaceno ✓' : 'Vyplacení zrušeno');
    ctx.obnov();
  } catch (e) {
    // vyplacení na signál nečeká (zamyká docházku) – bez signálu jen říct, ať to zkusí znovu
    if (e?.name === 'ChybaSite') toast('Není signál – vyplacení se neuložilo. Zkus to znovu.', 'chyba');
    else ctx.chyba(e);
  }
}

/**
 * Zapsat nebo opravit zálohu. osobaId = komu patří; bez něj (správce v přehledu) se vybere z lidí.
 * obdobi: z karty výplatního období – datum se předvyplní do něj.
 */
export async function zadejZalohu(ctx, { osobaId = null, z = null, obdobi = null, lide = null } = {}) {
  const spravce = ctx.spravce;
  const nejdriv = spravce ? null : pridejDny(ctx.dnes, -DNY_ZALOHY);
  let vychozi = z?.den || (obdobi && obdobi.do < ctx.dnes ? obdobi.do : ctx.dnes);
  if (nejdriv && vychozi < nejdriv) vychozi = nejdriv;
  const volbaKomu = !z && !osobaId && lide?.length ? vyber(lide.map((o) => [o.id, o.jmeno]), { jednaJedina: true }) : null;
  const castka = h('input', {
    class: 'vstup velky', type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: '0',
    value: z ? String(Math.round(Number(z.castka))) : '', 'aria-label': 'Částka v korunách',
  });
  const datum = h('input', { class: 'vstup', type: 'date', value: vychozi, max: ctx.dnes, min: nejdriv });
  const poznamka = h('input', { class: 'vstup', type: 'text', maxlength: 200, value: z?.poznamka || '', placeholder: 'Např. hotově z pokladny' });
  const chyba = h('div', { class: 'chyba-text', role: 'alert' });
  const pole = (popis, vstup, napoveda = null) => h('div', { class: 'pole' },
    h('div', { class: 'label' }, popis), vstup, napoveda ? h('div', { class: 'napoveda' }, napoveda) : null);
  const komu = osobaId || z?.osoba_id;
  const cizi = komu && komu !== ctx.ja.id;
  const vysledek = await panel({
    titulek: z ? 'Upravit zálohu' : 'Zapsat zálohu',
    podtitulek: `${cizi ? `${ctx.jmeno(komu)}. ` : ''}Záloha se odečte z výplaty v tom výplatním období, kam patří její datum.`
      + `${!spravce ? ' Opravit nebo smazat ji půjde 24 hodin.' : ''}`,
    obsah: (zavrit) => h('div', null,
      volbaKomu ? pole('Komu', volbaKomu.uzel) : null,
      pole('Kolik (Kč)', castka),
      pole('Datum zálohy', datum, spravce ? null : `Nejvýš ${DNY_ZALOHY} dní zpátky. Starší zapíše Michal.`),
      pole('Poznámka (nepovinné)', poznamka),
      chyba,
      h('button', {
        class: 'tl plne velke', type: 'button',
        onclick: () => {
          chyba.textContent = '';
          const kdo = komu || volbaKomu?.hodnoty()[0];
          if (!kdo) { chyba.textContent = 'Vyber, komu záloha patří.'; return; }
          const c = cteniCisla(castka.value);
          if (c.chyba) { chyba.textContent = c.chyba; castka.focus(); return; }
          const problem = kontrolaZalohy({ den: datum.value, castka: c.hodnota }, { spravce, dnes: ctx.dnes });
          if (problem) { chyba.textContent = problem; return; }
          zavrit({ akce: 'ulozit', kdo, castka: c.hodnota });
        },
      }, 'Uložit'),
      z ? h('button', {
        class: 'tl text', type: 'button', style: { width: '100%', marginTop: '8px', color: 'var(--cervena)' },
        onclick: () => zavrit({ akce: 'smazat' }),
      }, 'Smazat zálohu') : null),
  });
  if (!vysledek) return false;
  try {
    if (vysledek.akce === 'smazat') {
      if (!await potvrd('Smazat zálohu?', `${formatKc(z.castka)} z ${formatDatum(z.den)} se z výplaty odstraní.`, { ano: 'Smazat', nebezpecne: true })) return false;
      const v = await ctx.data.smazZalohu(z.id);
      toast(v?.vFronte ? 'Smaže se, až bude signál' : 'Záloha smazána');
    } else {
      const v = await ctx.data.ulozZalohu({ id: z?.id, osoba_id: vysledek.kdo, den: datum.value, castka: vysledek.castka, poznamka: poznamka.value.trim() || null });
      const fronta = Array.isArray(v) ? v[0]?.vFronte : v?.vFronte;
      toast(fronta ? 'Záloha se uloží, až bude signál' : z ? 'Záloha upravena' : `Záloha ${formatKc(vysledek.castka)} zapsána`);
    }
    ctx.obnov();
    return true;
  } catch (e) { ctx.chyba(e); return false; }
}
