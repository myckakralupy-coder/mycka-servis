// Denní rutina: ✓ = v pořádku, ! = problém (rovnou založí závadu do servisu).
import { h, ikona, panel, toast, vyber, fotky } from '../ui.js';
import {
  polozkyDne, postupRutiny, SEKCE, formatCas, nazevDne, formatDatum, pridejDny, casOdklikuZ, zimaUzDnes,
  dnyRutiny, nedelaneDny, vPraciPoDnech, hrisniciPolozek, hrisniciRutiny, nejvetsiHrisnici, klicePoBoxech,
  NEDELANO_NEJVIC, NEDELANO_VYKRICNIK, HRISNIK_DNI, ODECTY_RUTINY, maOdecet, odectyTymu,
} from '../logika.js';
import { hlavicka, obrazovka, pruhUkazky } from './spolecne.js';
import { zimaDnes, zimaPodlePocasi, popisZimy } from '../zima.js';
import { NASTAVENI } from '../vychozi.js';
import { nactiOdecty, dnesniOdecet, zapsatOdecet } from './odecty.js';

const MALA_SEKCE = 3; // sekce s nejvýš tolika položkami se nesbalují
// Položky, které se odškrtávají v jednom řádku pro všechny boxy vedle sebe (Michal 2. 12.: hladina oleje a točící se
// šneky; 12. 12.: umýt pistole a spáry mezi panely v Úklidu). Zápisy zůstávají po boxech (olej|box1 …), mění se jen
// zobrazení. V Boxech jsou tyhle řádky nahoře, jinde na svém místě v pořadí.
const V_RADE = new Set(['olej', 'snek', 'pistole', 'spary']);
const pocetPolozek = (n) => `${n} ${n === 1 ? 'položka' : n >= 2 && n <= 4 ? 'položky' : 'položek'}`;
const nestihlo = (n) => (n === 1 ? 'nestihla' : n >= 2 && n <= 4 ? 'nestihly' : 'nestihlo');
const nedela = (n) => (n >= 2 && n <= 4 ? 'nedělají' : 'nedělá');
const textDni = (n) => `${n} ${n === 1 ? 'den' : n >= 2 && n <= 4 ? 'dny' : 'dní'}`;
const vynechanychUkonu = (n) => `${n} ${n === 1 ? 'vynechaný úkon' : n >= 2 && n <= 4 ? 'vynechané úkony' : 'vynechaných úkonů'}`;

/**
 * Od kdy se počítají hříšníci: nastavení hrisnik_od, bez něj výchozí z js/vychozi.js (pondělí 14. 12. 2026) – ostrá
 * appka má v nastavení jen to, co je uložené v databázi. Prázdné nebo špatné = odjakživa.
 */
export const hrisnikOd = (nastaveni) => {
  const v = nastaveni?.hrisnik_od ?? NASTAVENI.hrisnik_od;
  return /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? v : null;
};
// „od pondělí 14. 12.“: den v týdnu ve 2. pádě
const DNY_OD = ['neděle', 'pondělí', 'úterý', 'středy', 'čtvrtka', 'pátku', 'soboty'];
const odDne = (den) => `${DNY_OD[new Date(`${den}T12:00:00`).getDay()]} ${formatDatum(den)}`;

/**
 * Předchozí dny rutiny (Michal 2. 12. a 11. 12.): co se včera nestihlo, kolik dní po sobě se položky nedělaly a kdo
 * je vynechal. Naráz se stáhne posledních 30 dní (jen kdo co odklikl a seznamy dnů) a kdo byl který den v práci
 * (rutina_v_praci: jen den a člověk z docházky, bez časů). Kdo co vynechal, vidí celý tým stejně (Michal 12. 12.:
 * „Ať vidí všichni všechno a počítej to od pondělí“); dny před hrisnik_od se do hříšníků nepočítají. Včera rutinu
 * nikdo neotevřel → nikdo: true (položky se za včerejšek neoznačí, jen pruh nahoře). Před prvním dnem appky nic.
 * Když se data nenačtou, nic se neoznačí.
 */
async function predchoziDny(ctx, den) {
  const vcera = pridejDny(den, -1);
  const od = pridejDny(den, -NEDELANO_NEJVIC);
  try {
    const [zapisy, dny, prvni, vPraci] = await Promise.all([
      ctx.data.rutinaOdkliky(od, vcera), ctx.data.rutinaDny(od, vcera), ctx.data.rutinaPrvniDen(),
      ctx.data.rutinaVPraci(od, vcera)
        .catch(() => (ctx.spravce ? ctx.data.dochazka({ od, do_: vcera }) : []))
        .catch(() => []),
    ]);
    const rutina = dnyRutiny({ dnes: den, polozky: ctx.zaklad.rutina, dny, zapisy, prvni });
    const vceraDen = rutina.dny[0]?.den === vcera ? rutina.dny[0] : null;
    const { nastaveni, osoby } = ctx.zaklad;
    const moje = (k) => maOdecet(k.split('|')[0], ctx.ja, nastaveni, vcera);   // odečty, které člověk v rutině nemá, se ho netýkají
    return {
      rutina,
      nikdo: Boolean(vceraDen?.nikdo),
      vcerejsi: new Set(vceraDen && !vceraDen.nikdo ? [...vceraDen.seznam].filter((k) => !vceraDen.hotove.has(k) && moje(k)) : []),
      // Totéž, jak to včera v rutině bylo (na počet v pruhu): co se včera odškrtávalo za celou myčku, je jedna položka.
      vcerejsiPolozky: vceraDen && !vceraDen.nikdo ? vceraDen.nestihnute.filter(moje) : [],
      // Kdo co vynechal („největší hříšník“) vidí všichni, počítá se od hrisnik_od.
      hrisnici: {
        sekce: new Map(ctx.zaklad.rutina.map((p) => [p.id, p.sekce])),
        vPraci: vPraciPoDnech(vPraci, ctx.zaklad.osoby),
        bez: new Set(ctx.zaklad.osoby.filter((o) => o.role === 'spravce').map((o) => o.id)),
        od: hrisnikOd(ctx.zaklad.nastaveni),
        nema: (polozka, osoba, d) => !maOdecet(polozka, osoby.find((o) => o.id === osoba), nastaveni, d),
      },
    };
  } catch (e) {
    console.warn('Předchozí dny rutiny se nenačetly:', e);
    return { rutina: { dny: [], dal: false }, nikdo: false, vcerejsi: new Set(), vcerejsiPolozky: [], hrisnici: null };
  }
}

export async function obrazovkaRutina(ctx) {
  const den = ctx.dnes;
  zimaPodlePocasi(ctx); // počasí se začne stahovat hned, souběžně se zápisy
  const vcera = pridejDny(den, -1);
  const mojeOdecty = Object.keys(ODECTY_RUTINY).some((id) => maOdecet(id, ctx.ja, ctx.zaklad.nastaveni, den)) && !ctx.nahled;
  const [radkyZapisu, denZaznam, predchozi, odecty] = await Promise.all([ctx.data.rutina(den), ctx.data.rutinaDen(den), predchoziDny(ctx, den),
    mojeOdecty ? nactiOdecty(ctx) : null]);
  const vcerejsi = predchozi.vcerejsi;
  // Zimní položky (topení, posyp) jen když má do 24 hodin mrznout; jednou ukázané zůstanou do konce dne.
  const zima = await zimaDnes(ctx, { denZaznam, zapisy: radkyZapisu });
  // Seznam dne je pro celý tým stejný; kdo má odečty v nastavení vypnuté, je ve své rutině jen nevidí.
  const polozkyTymu = polozkyDne({ polozky: ctx.zaklad.rutina, dnes: den, zimniProvoz: zima.zima, odecty: odectyTymu(ctx.zaklad.osoby, ctx.zaklad.nastaveni, den) });
  const polozky = polozkyTymu.filter((p) => maOdecet(p.polozka.id, ctx.ja, ctx.zaklad.nastaveni, den));
  // Kolik dní po sobě se která dnešní položka nedělala; od dvou dní vykřičník (Michal 11. 12.).
  const nedelane = nedelaneDny(polozky.map((p) => p.klic), predchozi.rutina);
  const dlouho = (k) => (nedelane.get(k)?.dni || 0) >= NEDELANO_VYKRICNIK;
  const jenVcera = (k) => vcerejsi.has(k) && !dlouho(k);
  const kolikDni = (k) => {
    const s = nedelane.get(k);
    return s.vic ? `${s.dni} a víc dní` : textDni(s.dni);
  };
  // „Kdo je největší hříšník“ (vidí všichni): u položky ten, kdo ji ve dnech, kdy se nedělala, vynechal nejčastěji.
  const hrisnikCache = new Map();
  const hrisnik = (klice) => {
    if (!predchozi.hrisnici || !klice.length) return '';
    const klic = klice.join(' ');
    if (!hrisnikCache.has(klic)) {
      const nej = nejvetsiHrisnici(hrisniciPolozek(predchozi.rutina, nedelane, klice, predchozi.hrisnici));
      hrisnikCache.set(klic, nej.map((x) => ctx.jmeno(x.osoba_id)).join(', '));
    }
    return hrisnikCache.get(klic);
  };
  // Štítky pod názvem položky: ❗/⏰ a vedle 😈 hříšník (dokud položka dnes není hotová).
  const stitkyDnu = (stitky) => (stitky.some(Boolean) ? h('div', { class: 'stitky-dnu' }, stitky.filter(Boolean)) : null);
  const stitekHrisnika = (klice, hotovo = false) => {
    const kdo = hotovo ? '' : hrisnik(klice);
    return kdo ? h('span', { class: 'vcera-stitek hrisnik', title: 'Kdo to vynechal nejčastěji' }, `😈 ${kdo}`) : null;
  };
  const hrisniciTydne = predchozi.hrisnici ? hrisniciRutiny(predchozi.rutina, { dni: HRISNIK_DNI, ...predchozi.hrisnici }) : [];
  const zapisy = new Map(radkyZapisu.map((z) => [`${z.polozka_id}|${z.misto_id}`, z]));
  // Den se uloží se seznamem položek, které dnes do rutiny patří, aby šel zpětně dohledat.
  ctx.data.ulozDenRutiny({ den, polozky: polozkyTymu.map((p) => p.klic) }).catch(() => {});
  // Razítko: kdy byla rutina celá odkliknutá. Po dokončení se nemění, zmizí jen když den přestane být kompletní.
  let razitko = denZaznam?.dokonceno ? { kdy: denZaznam.dokonceno, kdo: denZaznam.dokoncil } : null;
  const razitkoUzel = h('div', { class: 'razitko' });

  const pocitadlo = h('span', { class: 'pod' });
  const ukazatel = h('div');
  const kdoKdy = h('div', { class: 'kdo-kdy' });
  const hlava = hlavicka(ctx, 'Denní rutina', {
    pod: `${nazevDne(den)} ${formatDatum(den)}`,
    vpravo: ctx.spravce ? h('a', { class: 'tl svetle', href: '#/rutina/historie' }, 'Historie') : null,
  });
  hlava.querySelector('.hlava-vnitrek').after(h('div', { style: { maxWidth: '640px', margin: '10px auto 0' } },
    h('div', { class: 'postup' }, ukazatel), h('div', { style: { marginTop: '6px', fontSize: '.88rem', color: 'var(--text2)' } }, pocitadlo),
    kdoKdy, razitkoUzel));

  const sekceUzly = [];
  const aktualizujPostup = () => {
    const p = postupRutiny(polozky, [...zapisy.values()]);
    ukazatel.style.width = `${(100 * p.hotovo) / p.celkem}%`;
    pocitadlo.textContent = `${p.hotovo} z ${p.celkem} hotovo${p.problemy ? ` · ${p.problemy} ${p.problemy === 1 ? 'problém' : p.problemy < 5 ? 'problémy' : 'problémů'}` : ''}`;
    kdoKdy.replaceChildren(...kdoDelal(ctx, [...zapisy.values()]));
    if (p.celkem && p.hotovo >= p.celkem) {
      if (!razitko) {
        const posledni = [...zapisy.values()].sort((a, b) => Date.parse(casOdklikuZ(a)) - Date.parse(casOdklikuZ(b))).at(-1);
        razitko = { kdy: casOdklikuZ(posledni), kdo: posledni.zapsal };
      }
    } else razitko = null;
    razitkoUzel.replaceChildren(...(razitko
      ? ['✓ Rutina hotová v ', h('b', null, formatCas(razitko.kdy)), ` · ${ctx.jmeno(razitko.kdo)}`] : []));
    for (const s of sekceUzly) s.aktualizuj();
    aktualizujVcera();
  };

  // Pruh nahoře: co se nestihlo předchozí den a kolik z toho dnes ještě zbývá, co se nedělá už víc dní
  // a kdo je za posledních 7 dní největší hříšník (vidí všichni; do hrisnik_od jen upozornění, že se to bude počítat).
  const vceraPruh = h('div', { class: 'pruh varovani vcera-pruh', hidden: true });
  const jmenoKlice = (k) => {
    const [id, misto] = k.split('|');
    const nazev = ctx.zaklad.rutina.find((x) => x.id === id)?.nazev || id;
    return misto === 'mycka' ? nazev : `${ctx.misto(misto)} – ${nazev}`;
  };
  const vceraMimoDnes = [...vcerejsi].filter((k) => !polozky.some((p) => p.klic === k));
  const dnesKlice = new Set(polozky.map((p) => p.klic));
  const poBoxech = new Set(ctx.zaklad.rutina.filter((x) => x.pro_kazdy_box).map((x) => x.id));
  const radekPruhu = (ikona, ...obsah) => h('div', { class: 'pruh-radek' }, h('span', null, ikona), h('div', null, ...obsah));
  function aktualizujVcera() {
    const kdy = `Včera (${nazevDne(vcera)} ${formatDatum(vcera)})`;
    const radky = [];
    // Počty jako včera v rutině (pistole odškrtávané za celou myčku = jedna položka), i když je dnes po boxech.
    const pocetVcera = predchozi.vcerejsiPolozky.length;
    const zbyvaVcera = predchozi.vcerejsiPolozky
      .filter((k) => klicePoBoxech(k, poBoxech).some((x) => dnesKlice.has(x) && !zapisy.has(x))).length;
    const sVykricnikem = polozky.filter((p) => dlouho(p.klic));
    // ❗ taky po položkách, jak byly včera: neumyté pistole za celou myčku jsou jedna položka, i když jsou dnes na 5 boxech.
    const jednotka = (k) => predchozi.vcerejsiPolozky.find((v) => v !== k && klicePoBoxech(v, poBoxech).includes(k)) || k;
    const pocetDlouho = new Set(sVykricnikem.map((p) => jednotka(p.klic))).size;
    const zbyvaDlouho = new Set(sVykricnikem.filter((p) => !zapisy.has(p.klic)).map((p) => jednotka(p.klic))).size;
    if (predchozi.nikdo) radky.push(radekPruhu('⏰', h('b', null, `${kdy} rutinu nikdo neodklikl.`)));
    else if (pocetVcera) {
      const dnesTaky = vcerejsi.size - vceraMimoDnes.length;
      radky.push(radekPruhu('⏰',
        h('b', null, `${kdy} se ${nestihlo(pocetVcera)} ${pocetPolozek(pocetVcera)}.`), ' ',
        dnesTaky ? (zbyvaVcera ? `V dnešní rutině jsou označené ⏰${sVykricnikem.length ? ' nebo ❗' : ''} – zbývá ${zbyvaVcera}.` : 'Dnes už jsou hotové ✓') : null,
        vceraMimoDnes.length ? h('div', { class: 'vcera-mimo' }, `Dnes v rutině nejsou: ${vceraMimoDnes.map(jmenoKlice).join(', ')}.`) : null));
    }
    if (sVykricnikem.length) {
      radky.push(radekPruhu('❗',
        h('b', null, `${pocetPolozek(pocetDlouho)} se ${nedela(pocetDlouho)} už ${NEDELANO_VYKRICNIK} a víc dní po sobě.`), ' ',
        zbyvaDlouho ? `V rutině mají ❗ a počet dní – zbývá ${zbyvaDlouho}.` : 'Dnes už jsou hotové ✓'));
    }
    // Do dne, od kterého se hříšníci počítají, jen upozornění pro všechny (Michal 12. 12.), i s varováním před
    // odklikáváním bez kontroly („pokud se bude švindlovat a doklikávat bez kontrol, přibude před každým úkolem
    // odklikávání startu úkonu a AI kontrola z kamer“).
    const odH = predchozi.hrisnici?.od;
    const svindl = h('div', { class: 'svindl' },
      h('b', null, '⚠️ Když se bude švindlovat a odklikávat bez kontroly,'),
      ' přibude před každým úkonem odklikávání startu a AI kontrola z kamer.');
    if (odH && den < odH) {
      radky.push(radekPruhu('📣',
        h('b', null, `Od ${odDne(odH)} se začne počítat, kdo co z rutiny vynechá.`),
        ' Uvidí to všichni: tady nahoře největší hříšník a u nehotových položek 😈 se jménem.', svindl));
    } else if (odH && den === odH) {
      radky.push(radekPruhu('📣',
        h('b', null, 'Od dneška se počítá, kdo co z rutiny vynechá.'),
        ' Od zítřka tu všichni uvidí, kdo neplní: největší hříšník a u nehotových položek 😈 se jménem.', svindl));
    }
    if (hrisniciTydne.length) {
      const nej = nejvetsiHrisnici(hrisniciTydne);
      const dalsi = hrisniciTydne.slice(nej.length, nej.length + 3);
      // Dokud se nepočítá celý týden, „od pondělí 14. 12.“ místo „za 7 dní“.
      const zaKolik = odH && odH > pridejDny(vcera, -(HRISNIK_DNI - 1)) ? `od ${odDne(odH)}` : `za ${HRISNIK_DNI} dní`;
      radky.push(radekPruhu('😈',
        h('b', null, `${nej.length > 1 ? 'Největší hříšníci' : 'Největší hříšník'} ${zaKolik}: ${nej.map((x) => ctx.jmeno(x.osoba_id)).join(' a ')}`),
        ` – ${vynechanychUkonu(nej[0].pocet)}${nej.length > 1 ? ' každý' : ''}`,
        dalsi.length ? h('span', { class: 'hrisnik-dalsi' }, ` · pak ${dalsi.map((x) => `${ctx.jmeno(x.osoba_id)} (${x.pocet})`).join(', ')}`) : null));
    }
    vceraPruh.hidden = !radky.length;
    vceraPruh.classList.toggle('hotovo', Boolean(vcerejsi.size || sVykricnikem.length) && !zbyvaVcera && !zbyvaDlouho);
    vceraPruh.classList.toggle('dlouho', zbyvaDlouho > 0);
    vceraPruh.replaceChildren(h('div', { class: 'pruh-radky' }, radky));
  }

  function radekPolozky(p) {
    const el = h('div', { class: 'polozka' });
    const vykresli = () => {
      const z = zapisy.get(p.klic);
      el.className = `polozka ${z ? z.vysledek : ''}${dlouho(p.klic) ? ' dlouho' : vcerejsi.has(p.klic) ? ' vcera' : ''}`;
      el.replaceChildren(
        h('div', { class: 'text' },
          h('div', { class: 'nazev' }, p.polozka.nazev),
          dlouho(p.klic)
            ? stitkyDnu([h('span', { class: `vcera-stitek dlouho${z ? ' hotovo' : ''}` }, `❗ ${kolikDni(p.klic)} neuděláno`), stitekHrisnika([p.klic], Boolean(z))])
            : vcerejsi.has(p.klic)
              ? stitkyDnu([h('span', { class: `vcera-stitek${z ? ' hotovo' : ''}` }, '⏰ včera se nestihlo'), stitekHrisnika([p.klic], Boolean(z))]) : null,
          p.napoveda ? h('div', {
            class: `napoveda ${p.upozorneni ? 'upozorneni' : ''} ${p.napoveda.length > 60 ? 'dlouha' : ''}`,
            onclick: (e) => e.currentTarget.classList.toggle('rozbalena'),
          }, p.napoveda) : null,
          z ? podpis(ctx, z) : null),
        h('div', { class: 'volba' },
          h('button', {
            class: `ano ${z?.vysledek === 'ok' ? 'zapnuto' : ''}`, 'aria-label': `${p.polozka.nazev}: v pořádku`,
            'aria-pressed': String(z?.vysledek === 'ok'),
            onclick: () => (z?.vysledek === 'ok' ? zrus(p) : oznac(p, 'ok')),
          }, '✓'),
          h('button', {
            class: `ne ${z?.vysledek === 'problem' ? 'zapnuto' : ''}`, 'aria-label': `${p.polozka.nazev}: problém`,
            'aria-pressed': String(z?.vysledek === 'problem'),
            onclick: () => problem(p),
          }, '!')));
    };
    el.vykresli = vykresli;
    vykresli();
    return el;
  }

  /**
   * Odečet měřidla: místo ✓ tlačítka Vyfotit a Zapsat, odškrtne se zápisem čísla. Když číslo dnes zapsal někdo jinde v appce
   * nebo ho přečetl robot, odškrtne se při otevření rutiny.
   */
  function radekOdectu(p) {
    const druh = ODECTY_RUTINY[p.polozka.id];
    const el = h('div', { class: 'polozka polozka-odecet' });
    const zapsat = async (fotit) => {
      if (!await zapsatOdecet(ctx, druh, odecty, { fotit })) return;
      Object.assign(odecty, await nactiOdecty(ctx));
      const o = dnesniOdecet(druh, odecty, den);
      if (o?.cely) await oznac(p, 'ok'); else vykresli();
    };
    const vykresli = () => {
      const z = zapisy.get(p.klic); const o = odecty ? dnesniOdecet(druh, odecty, den) : null;
      const hotovo = Boolean(o?.cely);
      el.className = `polozka polozka-odecet ${z ? z.vysledek : ''}${dlouho(p.klic) ? ' dlouho' : vcerejsi.has(p.klic) ? ' vcera' : ''}`;
      el.replaceChildren(...[
        h('div', { class: 'text' },
          h('div', { class: 'nazev' }, p.polozka.nazev),
          dlouho(p.klic) ? stitkyDnu([h('span', { class: `vcera-stitek dlouho${z ? ' hotovo' : ''}` }, `❗ ${kolikDni(p.klic)} neuděláno`), stitekHrisnika([p.klic], Boolean(z))])
            : vcerejsi.has(p.klic) ? stitkyDnu([h('span', { class: `vcera-stitek${z ? ' hotovo' : ''}` }, '⏰ včera se nestihlo'), stitekHrisnika([p.klic], Boolean(z))]) : null,
          o ? h('div', { class: 'odecet-stav' }, h('b', null, o.text), o.navic ? h('span', { class: 'tlumene' }, ` ${o.navic}`) : null, o.robot ? ' 🤖' : null) : p.napoveda ? h('div', { class: 'napoveda' }, p.napoveda) : null,
          z ? podpis(ctx, z) : null),
        h('div', { class: 'odecet-tl' },
          hotovo ? null : h('button', { class: 'tl zelene', type: 'button', 'aria-label': `Vyfotit: ${p.polozka.nazev}`, onclick: () => zapsat(true) }, ikona('foto', 20), 'Vyfotit'),
          h('button', { class: 'tl svetle', type: 'button', 'aria-label': `${hotovo ? 'Opravit' : 'Zapsat'}: ${p.polozka.nazev}`, onclick: () => zapsat(false) }, hotovo ? '✏️ Opravit' : '✏️ Zapsat'),
          hotovo && z?.vysledek !== 'problem' ? null : h('div', { class: 'volba' }, h('button', {
            class: `ne ${z?.vysledek === 'problem' ? 'zapnuto' : ''}`, 'aria-label': `${p.polozka.nazev}: problém`, 'aria-pressed': String(z?.vysledek === 'problem'), onclick: () => problem(p),
          }, '!'))),
      ].filter(Boolean));
    };
    el.vykresli = vykresli;
    vykresli();
    return el;
  }

  /** Jedna položka pro všechny boxy vedle sebe: u každého boxu ✓ a ! (na telefonu nad sebou, na počítači vedle sebe). */
  function radekProBoxy(polozkyRadku) {
    const prvni = polozkyRadku[0];
    const el = h('div', { class: 'polozka polozka-boxy' });
    const vykresli = () => {
      const hotove = polozkyRadku.filter((p) => zapisy.has(p.klic));
      const problemy = hotove.filter((p) => zapisy.get(p.klic).vysledek === 'problem');
      const nehotove = polozkyRadku.filter((p) => !zapisy.has(p.klic));
      const vceraBoxy = nehotove.filter((p) => jenVcera(p.klic));
      // Boxy, kde se položka nedělá víc dní, po skupinách podle počtu dní (většinou všechny stejně).
      const dlouhoBoxy = new Map();
      for (const p of nehotove.filter((x) => dlouho(x.klic))) {
        const kolik = kolikDni(p.klic);
        if (!dlouhoBoxy.has(kolik)) dlouhoBoxy.set(kolik, []);
        dlouhoBoxy.get(kolik).push(p);
      }
      const ktereBoxy = (ps) => (ps.length > 1 && ps.length === polozkyRadku.length ? 'všechny boxy' : ps.map((p) => ctx.misto(p.misto_id)).join(', '));
      const vse = hotove.length === polozkyRadku.length;
      el.className = `polozka polozka-boxy${vse ? (problemy.length ? ' problem' : ' ok') : ''}${dlouhoBoxy.size ? ' dlouho' : vceraBoxy.length ? ' vcera' : ''}`;
      const ok = hotove.filter((p) => zapisy.get(p.klic).vysledek === 'ok').map((p) => zapisy.get(p.klic));
      el.replaceChildren(
        h('div', { class: 'text' },
          h('div', { class: 'nazev' }, prvni.polozka.nazev, h('span', { class: 'boxy-pocet' }, `${hotove.length}/${polozkyRadku.length}`)),
          stitkyDnu([
            ...[...dlouhoBoxy].map(([kolik, ps]) => h('span', { class: 'vcera-stitek dlouho' }, `❗ ${kolik} neuděláno: ${ktereBoxy(ps)}`)),
            vceraBoxy.length ? h('span', { class: 'vcera-stitek' }, `⏰ včera se nestihlo: ${ktereBoxy(vceraBoxy)}`) : null,
            stitekHrisnika([...[...dlouhoBoxy.values()].flat(), ...vceraBoxy].map((p) => p.klic)),
          ]),
          prvni.polozka.napoveda ? h('div', { class: 'napoveda' }, prvni.polozka.napoveda) : null,
          ok.length ? h('div', { class: 'podpis ok' }, '✓ ', souhrnLidi(ok).map((x, i) => [i ? ', ' : '', h('b', null, ctx.jmeno(x.zapsal)),
            ` v ${formatCas(x.od)}${formatCas(x.do) !== formatCas(x.od) ? `–${formatCas(x.do)}` : ''}`])) : null,
          problemy.map((p) => {
            const z = zapisy.get(p.klic);
            return h('div', { class: 'podpis problem' }, '⚠️ ', h('b', null, ctx.misto(p.misto_id)),
              ` · ${ctx.jmeno(z.zapsal)} ${casOdkliku(z)}${z.poznamka ? ` · ${z.poznamka}` : ''}`);
          })),
        h('div', { class: 'boxy-volby' }, polozkyRadku.map((p) => {
          const z = zapisy.get(p.klic);
          const box = ctx.misto(p.misto_id);
          return h('div', {
            class: `box-volba${z ? ` ${z.vysledek}` : ''}${!z && dlouho(p.klic) ? ' dlouho' : !z && vcerejsi.has(p.klic) ? ' vcera' : ''}`,
            title: z ? `${box}: ${ctx.jmeno(z.zapsal)} ${casOdkliku(z)}` : dlouho(p.klic) ? `${box}: ${kolikDni(p.klic)} neuděláno` : box,
          },
          h('div', { class: 'box-cislo' }, box),
          h('div', { class: 'volba' },
            h('button', {
              class: `ano ${z?.vysledek === 'ok' ? 'zapnuto' : ''}`, 'aria-label': `${box} – ${p.polozka.nazev}: v pořádku`,
              'aria-pressed': String(z?.vysledek === 'ok'),
              onclick: () => (z?.vysledek === 'ok' ? zrus(p) : oznac(p, 'ok')),
            }, '✓'),
            h('button', {
              class: `ne ${z?.vysledek === 'problem' ? 'zapnuto' : ''}`, 'aria-label': `${box} – ${p.polozka.nazev}: problém`,
              'aria-pressed': String(z?.vysledek === 'problem'),
              onclick: () => problem(p),
            }, '!')));
        })));
    };
    el.vykresli = vykresli;
    vykresli();
    return el;
  }

  const radky = new Map();
  async function oznac(p, vysledek, navic = {}) {
    const predtim = zapisy.get(p.klic);
    const zapis = { den, polozka_id: p.polozka.id, misto_id: p.misto_id, vysledek, poznamka: null, ukol_id: null, ...navic,
      zapsal: ctx.ja.id, zapsano: new Date().toISOString() };
    zapis.odklik = zapis.zapsano; // čas odkliknutí jde s zápisem, i když čeká na signál
    zapisy.set(p.klic, zapis);
    radky.get(p.klic).vykresli();
    aktualizujPostup();
    try {
      const { zapsal, zapsano, ...odeslat } = zapis;
      const v = await ctx.data.ulozRutinu(odeslat);
      if (v?.vFronte) toast('Uloženo v telefonu, odešle se, až bude signál.');
    } catch (e) {
      if (predtim) zapisy.set(p.klic, predtim); else zapisy.delete(p.klic);
      radky.get(p.klic).vykresli();
      aktualizujPostup();
      ctx.chyba(e);
    }
  }
  async function zrus(p) {
    const predtim = zapisy.get(p.klic);
    zapisy.delete(p.klic);
    radky.get(p.klic).vykresli();
    aktualizujPostup();
    try {
      await ctx.data.smazRutinu({ den, polozka_id: p.polozka.id, misto_id: p.misto_id });
    } catch (e) {
      zapisy.set(p.klic, predtim);
      radky.get(p.klic).vykresli();
      aktualizujPostup();
      ctx.chyba(e);
    }
  }

  async function problem(p) {
    const misto = p.misto_id === 'mycka' ? '' : `${ctx.misto(p.misto_id)} – `;
    const predtim = zapisy.get(p.klic);
    if (predtim?.vysledek === 'problem') {
      const volba = await panel({
        titulek: `${misto}${p.polozka.nazev}`,
        podtitulek: `Problém zapsal ${ctx.jmeno(predtim.zapsal)} ${casOdkliku(predtim)}. Závada je v Servisu.`,
        obsah: (zavrit) => h('div', null,
          predtim.poznamka ? h('div', { class: 'pruh chyba' }, predtim.poznamka) : null,
          h('div', { class: 'tlacitka' },
            h('button', { class: 'tl svetle velke', onclick: () => zavrit('zrusit') }, 'Zrušit problém'),
            h('a', { class: 'tl velke', href: '#/servis/zavady', onclick: () => zavrit(null) }, 'Otevřít závady'))),
      });
      if (volba === 'zrusit') zrus(p);
      return;
    }
    const volby = p.polozka.moznosti ? vyber(p.polozka.moznosti) : null;
    const hodnota = p.polozka.jednotka ? h('input', { class: 'vstup velky', type: 'text', inputmode: 'decimal', placeholder: p.polozka.jednotka }) : null;
    const popis = h('textarea', { class: 'vstup', placeholder: 'Co přesně je špatně? (nepovinné)' });
    const foto = fotky();
    const chyba = h('div', { class: 'chyba-text' });
    const vysledek = await panel({
      titulek: `Problém: ${misto}${p.polozka.nazev}`,
      podtitulek: p.napoveda || 'Zapíše se jako závada do Servisu.',
      obsah: (zavrit) => h('div', null,
        volby ? h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Co nefunguje?'), volby.uzel) : null,
        hodnota ? h('div', { class: 'pole' }, h('label', null, `Naměřeno (${p.polozka.jednotka})`), hodnota) : null,
        h('div', { class: 'pole' }, popis),
        h('div', { class: 'pole' }, foto.uzel),
        chyba,
        h('button', {
          class: 'tl cervene plne velke',
          onclick: () => {
            const vybrane = volby?.hodnoty() || [];
            if (!vybrane.length && !hodnota?.value && !popis.value.trim()) {
              chyba.textContent = 'Napiš nebo vyber, co je špatně.';
              return;
            }
            zavrit({ vybrane, hodnota: hodnota?.value.trim(), popis: popis.value.trim(), fotky: foto.soubory() });
          },
        }, 'Zapsat závadu')),
    });
    if (!vysledek) return;
    const podrobnosti = [vysledek.vybrane.join(', '), vysledek.hodnota ? `${vysledek.hodnota} ${p.polozka.jednotka}` : ''].filter(Boolean).join(': ');
    const nazev = `${misto}${p.polozka.nazev}${podrobnosti ? ` – ${podrobnosti}` : ''}`;
    try {
      let cesty = [];
      if (vysledek.fotky.length) {
        try { cesty = await ctx.data.nahrajFotky(vysledek.fotky, 'zavady'); } catch { toast('Fotku se nepodařilo nahrát (signál?). Závada se uloží bez ní.', 'chyba'); }
      }
      const ulozeno = await ctx.data.ulozUkol({
        nazev, druh: 'zavada', mista: [p.misto_id], urgentni: false,
        popis: vysledek.popis || `Z Denní rutiny ${formatDatum(den)}.`, fotky: cesty,
      });
      const ukol = Array.isArray(ulozeno) ? ulozeno[0] : null;
      await oznac(p, 'problem', { poznamka: [podrobnosti, vysledek.popis].filter(Boolean).join(' · ') || null, ukol_id: ukol?.id || null });
      toast('Závada zapsaná. Najdeš ji v Servisu.');
    } catch (e) { ctx.chyba(e); }
  }

  // Sekce
  for (const sekce of SEKCE) {
    const vSekci = polozky.filter((p) => p.polozka.sekce === sekce.id);
    if (!vSekci.length) continue;
    // Boxy po boxech: zaměstnanec obchází Box 1, pak Box 2…
    if (sekce.id === 'boxy') vSekci.sort((a, b) => a.misto_id.localeCompare(b.misto_id) || a.polozka.poradi - b.polozka.poradi);
    const pocet = h('span', { class: 'pocet' });
    const vceraPocet = h('span', { class: 'vcera-pocet' });
    const obsah = h('div', { class: 'sekce-obsah' });
    const pocitadlaBoxu = [];
    let posledniBox = null;
    // Položky pro všechny boxy v jednom řádku (hladina oleje): v Boxech nahoře, pod nimi zbytek po boxech;
    // v jiných sekcích (pistole, spáry v Úklidu) na svém místě v pořadí.
    const vRade = vSekci.filter((p) => V_RADE.has(p.polozka.id) && p.polozka.pro_kazdy_box);
    const radekSkupiny = (id) => {
      const polozkyRadku = vRade.filter((p) => p.polozka.id === id).sort((a, b) => a.misto_id.localeCompare(b.misto_id));
      const r = radekProBoxy(polozkyRadku);
      polozkyRadku.forEach((p) => radky.set(p.klic, r));
      return r;
    };
    if (sekce.id === 'boxy') for (const id of new Set(vRade.map((p) => p.polozka.id))) obsah.append(radekSkupiny(id));
    const vykreslene = new Set();
    const poBoxech = vSekci.filter((p) => sekce.id !== 'boxy' || !vRade.includes(p));
    for (const p of poBoxech) {
      if (vRade.includes(p)) {
        if (!vykreslene.has(p.polozka.id)) obsah.append(radekSkupiny(p.polozka.id));
        vykreslene.add(p.polozka.id);
        continue;
      }
      if (sekce.id === 'boxy' && p.misto_id !== posledniBox) {
        posledniBox = p.misto_id;
        const vBoxu = poBoxech.filter((x) => x.misto_id === p.misto_id);
        const pb = h('span');
        pocitadlaBoxu.push(() => {
          const hotovo = vBoxu.filter((x) => zapisy.has(x.klic)).length;
          pb.textContent = hotovo === vBoxu.length ? `✓ ${hotovo}/${vBoxu.length}` : `${hotovo}/${vBoxu.length}`;
        });
        obsah.append(h('div', { class: 'box-titulek' }, h('span', null, `🚿 ${ctx.misto(p.misto_id)}`), pb));
      }
      const r = p.polozka.id in ODECTY_RUTINY && odecty ? radekOdectu(p) : radekPolozky(p);
      radky.set(p.klic, r);
      obsah.append(r);
    }
    // Malé sekce (pár položek) jsou pořád otevřené a nejdou sbalit (Michal 2. 12.) – kvůli jedné položce se nemá klikat.
    const mala = vSekci.length <= MALA_SEKCE;
    const det = mala
      ? h('section', { class: 'karta sekce-rutiny pevna' },
        h('div', { class: 'sekce-hlava' }, h('span', null, sekce.ikona), h('span', null, sekce.nazev), vceraPocet, pocet),
        obsah)
      : h('details', { class: 'karta sekce-rutiny' },
        h('summary', null, h('span', null, sekce.ikona), h('span', null, sekce.nazev), vceraPocet, pocet, h('span', { class: 'sipka' }, ikona('sipka', 20))),
        obsah);
    // Co z předchozích dnů ještě zbývá: ❗ = nedělá se víc dní, ⏰ = nestihlo se jen včera.
    det.zVcera = () => vSekci.filter((p) => !zapisy.has(p.klic) && (vcerejsi.has(p.klic) || dlouho(p.klic))).length;
    det.aktualizuj = () => {
      const hotovo = vSekci.filter((p) => zapisy.has(p.klic)).length;
      const zbyvaDlouho = vSekci.filter((p) => !zapisy.has(p.klic) && dlouho(p.klic)).length;
      const zbyvaZVcera = vSekci.filter((p) => !zapisy.has(p.klic) && jenVcera(p.klic)).length;
      vceraPocet.replaceChildren(...[
        zbyvaDlouho ? h('span', { class: 'dlouho' }, `❗ ${zbyvaDlouho}`) : null,
        zbyvaZVcera ? h('span', null, `⏰ ${zbyvaZVcera}`) : null,
      ].filter(Boolean));
      vceraPocet.title = [zbyvaDlouho ? `${zbyvaDlouho} se nedělá ${NEDELANO_VYKRICNIK} a víc dní` : '',
        zbyvaZVcera ? `z toho, co se včera nestihlo, zbývá ${zbyvaZVcera}` : ''].filter(Boolean).join(' · ');
      pocet.textContent = hotovo === vSekci.length ? `✓ ${hotovo}/${vSekci.length}` : `${hotovo}/${vSekci.length}`;
      det.classList.toggle('hotova', hotovo === vSekci.length);
      pocitadlaBoxu.forEach((f) => f());
    };
    const hotovo = vSekci.filter((p) => zapisy.has(p.klic)).length;
    if (!mala) det.open = hotovo < vSekci.length;
    sekceUzly.push(det);
  }
  aktualizujPostup();
  // Číslo už dnes zapsal někdo jinde v appce nebo robot: položka je hotová
  for (const p of polozky) if (p.polozka.id in ODECTY_RUTINY && odecty && !zapisy.has(p.klic) && dnesniOdecet(ODECTY_RUTINY[p.polozka.id], odecty, den)?.cely) oznac(p, 'ok');
  // Ze sbalovacích sekcí zůstane otevřená jen první nedokončená + všechny, kde už se začalo (malé jsou otevřené vždy).
  let prvniOtevrena = false;
  for (const s of sekceUzly) {
    if (s.tagName !== 'DETAILS' || !s.open) continue;
    if (!prvniOtevrena) { prvniOtevrena = true; continue; }
    const zacata = [...s.querySelectorAll('.polozka.ok, .polozka.problem')].length > 0;
    s.open = zacata || s.zVcera() > 0;   // co se včera nestihlo, má být vidět hned
  }

  const proZimu = popisZimy(zima);
  return h('div', null, hlava,
    obrazovka(
      pruhUkazky(ctx),
      proZimu ? h('div', { class: 'pruh info' }, proZimu) : null,
      vceraPruh,
      sekceUzly,
      h('p', { class: 'tlumene', style: { textAlign: 'center', fontSize: '.9rem' } },
        '✓ = v pořádku. ! = problém – rovnou se zapíše závada do Servisu.')));
}

// ---------- Kdo a v kolik ----------
/** Kdy to člověk odklikl. Zápis bez signálu dorazí později – pak je vidět i kdy. */
function casOdkliku(z) {
  const odklik = z.odklik || z.zapsano;
  const pozde = Date.parse(z.zapsano) - Date.parse(odklik) > 60000;
  return `v ${formatCas(odklik)}${pozde ? ` (bez signálu, odesláno ${formatCas(z.zapsano)})` : ''}`;
}

function podpis(ctx, z) {
  return h('div', { class: `podpis ${z.vysledek}` },
    z.vysledek === 'problem' ? '⚠️ ' : '✓ ',
    h('b', null, ctx.jmeno(z.zapsal)), ` ${casOdkliku(z)}`,
    z.poznamka ? ` · ${z.poznamka}` : '');
}

/** Kdo rutinu dělal: první a poslední odkliknutí a počet položek, seřazeno podle začátku. */
export function souhrnLidi(zapisy) {
  const podle = new Map();
  for (const z of zapisy) {
    const t = Date.parse(z.odklik || z.zapsano);
    if (!podle.has(z.zapsal)) podle.set(z.zapsal, { zapsal: z.zapsal, od: t, do: t, pocet: 0 });
    const s = podle.get(z.zapsal);
    s.od = Math.min(s.od, t);
    s.do = Math.max(s.do, t);
    s.pocet += 1;
  }
  return [...podle.values()].sort((a, b) => a.od - b.od)
    .map((s) => ({ ...s, od: new Date(s.od).toISOString(), do: new Date(s.do).toISOString() }));
}

function kdoDelal(ctx, zapisy) {
  return souhrnLidi(zapisy).map((s) => h('span', { class: 'stitek' },
    h('b', null, ctx.jmeno(s.zapsal)),
    ` ${formatCas(s.od)}${formatCas(s.do) !== formatCas(s.od) ? `–${formatCas(s.do)}` : ''} · ${s.pocet}×`));
}

const pocetProblemu = (n) => `${n} ${n === 1 ? 'problém' : n < 5 ? 'problémy' : 'problémů'}`;

// ---------- Historie (jen správce) ----------
// Každý den rutiny je uložený záznam: co do ní ten den patřilo, kolik je hotovo, kdo ji dělal
// a razítko, kdy byla hotová. Listuje se po 14 dnech dozadu až k prvnímu dni v appce.
const STRANKA_DNI = 14;

export async function obrazovkaHistorieRutiny(ctx) {
  if (!ctx.spravce) { ctx.prejdi('/rutina'); return h('div'); }
  const parametry = ctx.parametry();
  if (parametry.get('den')) return detailDne(ctx, parametry.get('den'));
  const do_ = parametry.get('do') && parametry.get('do') < ctx.dnes ? parametry.get('do') : ctx.dnes;
  const od = pridejDny(do_, -(STRANKA_DNI - 1));
  const [dny, zapisy, prvni] = await Promise.all([ctx.data.rutinaDny(od, do_), ctx.data.rutinaOd(od, do_), ctx.data.rutinaPrvniDen()]);
  // Dny před prvním zápisem v appce (před jejím spuštěním) nejsou vynechané dny – neukazujeme je.
  const odDne = !prvni ? do_ : prvni > od ? prvni : od;
  const seznam = [];
  for (let d = do_; d >= odDne; d = pridejDny(d, -1)) seznam.push(d);
  const starsi = prvni && prvni < od ? pridejDny(od, -1) : null;
  const novejsi = do_ < ctx.dnes ? pridejDny(do_, STRANKA_DNI) : null;
  const odkaz = (d) => `#/rutina/historie${d && d < ctx.dnes ? `?do=${d}` : ''}`;
  return h('div', null,
    hlavicka(ctx, 'Historie rutiny', { pod: 'kdo ji dělal a kdy byla hotová', zpet: '/rutina' }),
    obrazovka(
      pruhUkazky(ctx),
      novejsi ? h('a', { class: 'tl svetle listovani', href: odkaz(novejsi) }, '↑ Novější dny') : null,
      seznam.map((d) => kartaDne(ctx, d, dny.find((x) => x.den === d), zapisy.filter((z) => z.den === d))),
      starsi ? h('a', { class: 'tl svetle listovani', href: odkaz(starsi) }, '↓ Starší dny') : null));
}

function kartaDne(ctx, d, zaznam, zDne) {
  const celkem = zaznam?.polozky?.length || 0;
  const hotovo = zaznam?.hotovo ?? zDne.length;
  const problemu = zaznam?.problemu ?? zDne.filter((z) => z.vysledek === 'problem').length;
  const stav = zaznam?.dokonceno ? ['zeleny', `hotová v ${formatCas(zaznam.dokonceno)}`]
    : !zDne.length ? (d === ctx.dnes ? ['', 'zatím nic'] : ['cerveny', '⚠️ neudělána'])
      : d === ctx.dnes ? ['modry', 'probíhá']
        : ['oranzovy', celkem ? `chybí ${celkem - hotovo}` : 'nedokončená'];
  return h('a', { class: 'karta karta-odkaz', href: `#/rutina/historie?den=${d}` },
    h('div', { class: 'radek' },
      h('div', { class: 'hlavni' },
        h('div', { class: 'nazev' }, d === ctx.dnes ? `dnes, ${formatDatum(d)}` : `${nazevDne(d)} ${formatDatum(d)}`),
        h('div', { class: 'vedlejsi' }, celkem ? `${hotovo} z ${celkem} položek` : `${hotovo} odkliknuto`))),
    h('div', { class: 'stitky', style: { marginTop: '8px' } },
      h('span', { class: `stitek ${stav[0]}` }, stav[1]),
      problemu ? h('span', { class: 'stitek cerveny' }, `⚠️ ${pocetProblemu(problemu)}`) : null),
    zDne.length ? h('div', { class: 'kdo-kdy' }, kdoDelal(ctx, zDne)) : null);
}

/** Položky dne podle uloženého seznamu „polozka|misto“ (i kdyby se rutina mezitím změnila). */
function polozkyZeSeznamu(ctx, klice) {
  return klice.map((klic) => {
    const [id, misto_id] = klic.split('|');
    const polozka = ctx.zaklad.rutina.find((p) => p.id === id) || { id, nazev: id, sekce: 'technika', poradi: 999 };
    return { polozka, misto_id, klic };
  });
}

async function detailDne(ctx, den) {
  const [zapisy, zaznam] = await Promise.all([ctx.data.rutina(den), ctx.data.rutinaDen(den)]);
  const podle = new Map(zapisy.map((z) => [`${z.polozka_id}|${z.misto_id}`, z]));
  // Starý den bez uloženého seznamu: zimní položky jen když je ten den někdo odklikl.
  const polozky = zaznam?.polozky?.length ? polozkyZeSeznamu(ctx, zaznam.polozky)
    : polozkyDne({ polozky: ctx.zaklad.rutina, dnes: den, zimniProvoz: zimaUzDnes({ polozky: ctx.zaklad.rutina, zapisy }) });
  const p = postupRutiny(polozky, zapisy);
  return h('div', null,
    hlavicka(ctx, `${nazevDne(den)} ${formatDatum(den)}`, { pod: `Denní rutina · ${p.hotovo} z ${p.celkem}`, zpet: '/rutina/historie' }),
    obrazovka(
      pruhUkazky(ctx),
      zaznam?.dokonceno ? h('div', { class: 'razitko velke' },
        '✓ Rutina hotová v ', h('b', null, formatCas(zaznam.dokonceno)), ` · ${ctx.jmeno(zaznam.dokoncil)}`) : null,
      zapisy.length ? h('section', { class: 'karta' },
        h('h2', null, 'Kdo rutinu dělal'),
        h('ul', { class: 'seznam' }, souhrnLidi(zapisy).map((s) => h('li', null, h('div', { class: 'radek' },
          h('div', { class: 'hlavni' },
            h('div', { class: 'nazev' }, ctx.jmeno(s.zapsal)),
            h('div', { class: 'vedlejsi' }, `první odkliknutí ${formatCas(s.od)}, poslední ${formatCas(s.do)}`)),
          h('span', { class: 'stitek' }, `${s.pocet}×`))))))
        : h('section', { class: 'karta' }, h('p', { class: 'popis' }, 'Tento den rutinu nikdo nezačal.')),
      SEKCE.map((sekce) => {
        const vSekci = polozky.filter((x) => x.polozka.sekce === sekce.id);
        if (!vSekci.length) return null;
        if (sekce.id === 'boxy') vSekci.sort((a, b) => a.misto_id.localeCompare(b.misto_id) || a.polozka.poradi - b.polozka.poradi);
        return h('section', { class: 'karta' },
          h('h2', null, `${sekce.ikona} ${sekce.nazev}`),
          h('ul', { class: 'seznam' }, vSekci.map((x) => {
            const z = podle.get(x.klic);
            return h('li', null, h('div', { class: 'radek' },
              h('div', { class: 'hlavni' },
                h('div', { class: 'nazev' }, `${x.misto_id === 'mycka' ? '' : `${ctx.misto(x.misto_id)} – `}${x.polozka.nazev}`),
                h('div', { class: 'vedlejsi' }, z
                  ? [h('b', null, ctx.jmeno(z.zapsal)), ` ${casOdkliku(z)}`, z.poznamka ? ` · ${z.poznamka}` : '']
                  : 'neodškrtnuto')),
              h('span', { class: `stitek ${z ? (z.vysledek === 'ok' ? 'zeleny' : 'cerveny') : 'oranzovy'}` },
                z ? (z.vysledek === 'ok' ? '✓' : '⚠️ problém') : 'chybí')));
          })));
      })));
}
