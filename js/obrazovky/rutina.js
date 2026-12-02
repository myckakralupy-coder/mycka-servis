// Denní rutina: ✓ = v pořádku, ! = problém (rovnou založí závadu do servisu).
import { h, ikona, panel, toast, vyber, fotky } from '../ui.js';
import {
  polozkyDne, postupRutiny, SEKCE, formatCas, nazevDne, formatDatum, pridejDny, casOdklikuZ, zimaUzDnes, nestihnuteZDne,
} from '../logika.js';
import { hlavicka, obrazovka, pruhUkazky } from './spolecne.js';
import { zimaDnes, zimaPodlePocasi, popisZimy } from '../zima.js';

const MALA_SEKCE = 3; // sekce s nejvýš tolika položkami se nesbalují
// Položky Boxů, které se odškrtávají v jednom řádku pro všechny boxy vedle sebe (Michal 2. 12.: hladina oleje
// a točící se šneky). Zápisy zůstávají po boxech (olej|box1 …), mění se jen zobrazení.
const V_RADE = new Set(['olej', 'snek']);
const pocetPolozek = (n) => `${n} ${n === 1 ? 'položka' : n >= 2 && n <= 4 ? 'položky' : 'položek'}`;
const nestihlo = (n) => (n === 1 ? 'nestihla' : n >= 2 && n <= 4 ? 'nestihly' : 'nestihlo');

/**
 * Co se v rutině předchozího dne nestihlo (Michal 2. 12.): klíče „polozka|misto“. Když předchozí den rutinu nikdo
 * ani neotevřel, vrací { nikdo: true } (a nic neoznačuje – jen pruh nahoře). Před prvním dnem appky nic.
 */
async function nestihnuteVcera(ctx, vcera) {
  const [zapisy, zaznam, prvni] = await Promise.all([
    ctx.data.rutina(vcera).catch(() => []), ctx.data.rutinaDen(vcera).catch(() => null), ctx.data.rutinaPrvniDen().catch(() => null),
  ]);
  if (!prvni || vcera < prvni) return { klice: new Set(), nikdo: false };
  if (!zaznam?.polozky?.length && !zapisy.length) return { klice: new Set(), nikdo: true };
  const vychozi = polozkyDne({ polozky: ctx.zaklad.rutina, dnes: vcera, zimniProvoz: zimaUzDnes({ polozky: ctx.zaklad.rutina, zapisy }) })
    .map((p) => p.klic);
  return { klice: new Set(nestihnuteZDne({ denZaznam: zaznam, zapisy, vychozi })), nikdo: false };
}

export async function obrazovkaRutina(ctx) {
  const den = ctx.dnes;
  zimaPodlePocasi(ctx); // počasí se začne stahovat hned, souběžně se zápisy
  const vcera = pridejDny(den, -1);
  const [radkyZapisu, denZaznam, zVcera] = await Promise.all([ctx.data.rutina(den), ctx.data.rutinaDen(den), nestihnuteVcera(ctx, vcera)]);
  const vcerejsi = zVcera.klice;
  // Zimní položky (topení, posyp) jen když má do 24 hodin mrznout; jednou ukázané zůstanou do konce dne.
  const zima = await zimaDnes(ctx, { denZaznam, zapisy: radkyZapisu });
  const polozky = polozkyDne({ polozky: ctx.zaklad.rutina, dnes: den, zimniProvoz: zima.zima });
  const zapisy = new Map(radkyZapisu.map((z) => [`${z.polozka_id}|${z.misto_id}`, z]));
  // Den se uloží se seznamem položek, které dnes do rutiny patří, aby šel zpětně dohledat.
  ctx.data.ulozDenRutiny({ den, polozky: polozky.map((p) => p.klic) }).catch(() => {});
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

  // Pruh nahoře: co se nestihlo předchozí den a kolik z toho dnes ještě zbývá.
  const vceraPruh = h('div', { class: 'pruh varovani vcera-pruh', hidden: true });
  const jmenoKlice = (k) => {
    const [id, misto] = k.split('|');
    const nazev = ctx.zaklad.rutina.find((x) => x.id === id)?.nazev || id;
    return misto === 'mycka' ? nazev : `${ctx.misto(misto)} – ${nazev}`;
  };
  const vceraMimoDnes = [...vcerejsi].filter((k) => !polozky.some((p) => p.klic === k));
  function aktualizujVcera() {
    const kdy = `Včera (${nazevDne(vcera)} ${formatDatum(vcera)})`;
    if (zVcera.nikdo) {
      vceraPruh.hidden = false;
      vceraPruh.replaceChildren('⏰', h('div', null, h('b', null, `${kdy} rutinu nikdo neodklikl.`)));
      return;
    }
    vceraPruh.hidden = !vcerejsi.size;
    if (!vcerejsi.size) return;
    const zbyva = polozky.filter((p) => vcerejsi.has(p.klic) && !zapisy.has(p.klic)).length;
    const dnesTaky = vcerejsi.size - vceraMimoDnes.length;
    vceraPruh.classList.toggle('hotovo', !zbyva);
    vceraPruh.replaceChildren('⏰', h('div', null,
      h('b', null, `${kdy} se ${nestihlo(vcerejsi.size)} ${pocetPolozek(vcerejsi.size)}.`), ' ',
      dnesTaky ? (zbyva ? `V dnešní rutině jsou označené ⏰ – zbývá ${zbyva}.` : 'Dnes už jsou hotové ✓') : null,
      vceraMimoDnes.length ? h('div', { class: 'vcera-mimo' }, `Dnes v rutině nejsou: ${vceraMimoDnes.map(jmenoKlice).join(', ')}.`) : null));
  }

  function radekPolozky(p) {
    const el = h('div', { class: 'polozka' });
    const vykresli = () => {
      const z = zapisy.get(p.klic);
      el.className = `polozka ${z ? z.vysledek : ''}${vcerejsi.has(p.klic) ? ' vcera' : ''}`;
      el.replaceChildren(
        h('div', { class: 'text' },
          h('div', { class: 'nazev' }, p.polozka.nazev),
          vcerejsi.has(p.klic) ? h('div', { class: `vcera-stitek${z ? ' hotovo' : ''}` }, '⏰ včera se nestihlo') : null,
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

  /** Jedna položka pro všechny boxy vedle sebe: u každého boxu ✓ a ! (na telefonu nad sebou, na počítači vedle sebe). */
  function radekProBoxy(polozkyRadku) {
    const prvni = polozkyRadku[0];
    const el = h('div', { class: 'polozka polozka-boxy' });
    const vykresli = () => {
      const hotove = polozkyRadku.filter((p) => zapisy.has(p.klic));
      const problemy = hotove.filter((p) => zapisy.get(p.klic).vysledek === 'problem');
      const vceraBoxy = polozkyRadku.filter((p) => vcerejsi.has(p.klic) && !zapisy.has(p.klic));
      const vse = hotove.length === polozkyRadku.length;
      el.className = `polozka polozka-boxy${vse ? (problemy.length ? ' problem' : ' ok') : ''}${vceraBoxy.length ? ' vcera' : ''}`;
      const ok = hotove.filter((p) => zapisy.get(p.klic).vysledek === 'ok').map((p) => zapisy.get(p.klic));
      el.replaceChildren(
        h('div', { class: 'text' },
          h('div', { class: 'nazev' }, prvni.polozka.nazev, h('span', { class: 'boxy-pocet' }, `${hotove.length}/${polozkyRadku.length}`)),
          vceraBoxy.length ? h('div', { class: 'vcera-stitek' }, `⏰ včera se nestihlo: ${vceraBoxy.map((p) => ctx.misto(p.misto_id)).join(', ')}`) : null,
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
            class: `box-volba${z ? ` ${z.vysledek}` : ''}${vcerejsi.has(p.klic) && !z ? ' vcera' : ''}`,
            title: z ? `${box}: ${ctx.jmeno(z.zapsal)} ${casOdkliku(z)}` : box,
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
    // Položky pro všechny boxy v jednom řádku (hladina oleje) jsou nahoře, pod nimi zbytek po boxech.
    const vRade = sekce.id === 'boxy' ? vSekci.filter((p) => V_RADE.has(p.polozka.id)) : [];
    for (const id of new Set(vRade.map((p) => p.polozka.id))) {
      const polozkyRadku = vRade.filter((p) => p.polozka.id === id).sort((a, b) => a.misto_id.localeCompare(b.misto_id));
      const r = radekProBoxy(polozkyRadku);
      polozkyRadku.forEach((p) => radky.set(p.klic, r));
      obsah.append(r);
    }
    const poBoxech = vSekci.filter((p) => !vRade.includes(p));
    for (const p of poBoxech) {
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
      const r = radekPolozky(p);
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
    det.zVcera = () => vSekci.filter((p) => vcerejsi.has(p.klic) && !zapisy.has(p.klic)).length;
    det.aktualizuj = () => {
      const hotovo = vSekci.filter((p) => zapisy.has(p.klic)).length;
      const zbyvaZVcera = det.zVcera();
      vceraPocet.textContent = zbyvaZVcera ? `⏰ ${zbyvaZVcera}` : '';
      vceraPocet.title = zbyvaZVcera ? `Z toho, co se včera nestihlo, zbývá ${zbyvaZVcera}` : '';
      pocet.textContent = hotovo === vSekci.length ? `✓ ${hotovo}/${vSekci.length}` : `${hotovo}/${vSekci.length}`;
      det.classList.toggle('hotova', hotovo === vSekci.length);
      pocitadlaBoxu.forEach((f) => f());
    };
    const hotovo = vSekci.filter((p) => zapisy.has(p.klic)).length;
    if (!mala) det.open = hotovo < vSekci.length;
    sekceUzly.push(det);
  }
  aktualizujPostup();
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
