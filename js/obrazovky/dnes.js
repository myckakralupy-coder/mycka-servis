// Úvodní obrazovka: co je dnes potřeba udělat. Jedna hlavní akce na kartu.
import { kartaNovychZmen } from './zmeny_dochazky.js';
import { kartaZapnoutOznameni } from './upozorneni.js';
import { kartaZapisniku } from './zapisnik.js';
import { h, ikona, nahrad, panel, zapamatovano, zapamatuj } from '../ui.js';
import {
  polozkyDne, postupRutiny, stavyPlanu, kReseni, radyOdectu, chybejiciOdecty, minutyUseku, dnesniUseky,
  formatHodiny, pridejDny, formatPred, rozdilDni, terminMth, probihajiciUsek, posledniDenOdectu, nazevDne, odDne, textOdkladu, prahyServisu,
} from '../logika.js';
import { hlavickaDomu, obrazovkaKaret, stitekStavu, pruhUkazky, dnyOdectu, teckaNarocnosti, nahledFotek } from './spolecne.js';
import { tlacitkaDochazky, stavDne, pravidlaVyplaty, limitDochazky } from './dochazka.js';
import { kartaHlaseni } from './hlaseni.js';
import { kartaProvozu } from './provoz.js';
import { kartaPocasi } from './pocasi.js';
import { hlidaniPosypu, jeVPraci } from './posyp.js';
import { pridatDoNakupu } from './sklad.js';
import { kartaKalendare } from './kalendar.js';
import { kartaMimoProvoz, panelVypnuti } from './odstavky.js';
import { zimaDnes, zimaPodlePocasi } from '../zima.js';
import { kartaInstalace } from '../instalace.js';
import { kdyBeh, nazevChyby } from './panel.js';

export async function nactiStavy(ctx) {
  const [posledni, odecty] = await Promise.all([ctx.data.posledni(), ctx.data.odecty({ od: pridejDny(ctx.dnes, -120) })]);
  const stavy = stavyPlanu({ plany: ctx.zaklad.plany, posledni, odecty, dnes: ctx.dnes, ...prahyServisu(ctx.zaklad.nastaveni) });
  return { stavy, odecty, posledni };
}

export async function obrazovkaDnes(ctx) {
  zimaPodlePocasi(ctx); // počasí pro zimní položky rutiny se stahuje souběžně
  const [dochazka, zapisy, { stavy, odecty }, ukoly, odstavky, denRutiny, zmenyDochazky, zapisnik, chybyPanelu, hlidac] = await Promise.all([
    ctx.data.dochazka({ osoba_id: ctx.ja.id, od: pridejDny(ctx.dnes, -1) }),
    ctx.data.rutina(ctx.dnes),
    nactiStavy(ctx),
    ctx.data.ukoly(),
    ctx.data.odstavky().catch(() => []),
    ctx.data.rutinaDen(ctx.dnes).catch(() => null),
    // opravy docházky, které správce ještě nevzal na vědomí (Michal 2. 12.)
    ctx.spravce ? ctx.data.zmenyDochazky({ nevidene: true }).catch(() => []) : [],
    // zápisník: úkoly s připomínkou na dnes a nové od ostatních (Michal 3. 12.)
    ctx.nahled ? [] : ctx.data.zapisnik().catch(() => []),
    // chyby, které robot našel na panelu myčky (db/031) – celý tým
    ctx.data.panelChyby ? ctx.data.panelChyby().catch(() => []) : [],
    // hlídač: co se z automatických akcí nebo upozornění nepovedlo (db/032) – jen správce
    ctx.spravce && ctx.data.hlidac ? ctx.data.hlidac({ dni: 2 }).catch(() => []) : [],
  ]);
  const zima = await zimaDnes(ctx, { denZaznam: denRutiny, zapisy });

  // Docházka
  let dnesni = dnesniUseky(dochazka, ctx.dnes);
  const kartaDochazky = h('section', { class: 'karta' });
  const vykresliDochazku = () => {
    const [stav, cas] = stavDne(dnesni, ctx.dnes);
    // Odpracovaný čas ukazujeme jen správci.
    const minut = ctx.spravce ? minutyUseku(dnesni, { zaokrouhleni: pravidlaVyplaty(ctx).zaokrouhleni, dnes: ctx.dnes }) : 0;
    nahrad(kartaDochazky,
      h('div', { class: 'radek', style: { marginBottom: '14px' } },
        h('div', { class: 'hlavni' },
          h('h2', null, '🕒 ', stav),
          h('p', { class: 'popis' }, [cas, minut ? formatHodiny(minut) : ''].filter(Boolean).join(' · ') || 'Docházka')),
        h('a', { class: 'tl text', href: '#/dochazka', 'aria-label': 'Docházka' }, ikona('sipka'))),
      tlacitkaDochazky(ctx, dnesni, (nove) => { dnesni = nove; vykresliDochazku(); }),
      limitDochazky(ctx, { vPraci: () => Boolean(probihajiciUsek(dnesni, { dnes: ctx.dnes })) }));
  };
  if (!ctx.nahled) vykresliDochazku();   // nahlížející docházku nemá

  // Denní rutina
  const polozky = polozkyDne({ polozky: ctx.zaklad.rutina, dnes: ctx.dnes, zimniProvoz: zima.zima });
  const postup = postupRutiny(polozky, zapisy);
  const hotovaRutina = postup.hotovo === postup.celkem;
  const kartaRutiny = h('a', { class: 'karta karta-odkaz', href: '#/rutina' },
    h('div', { class: 'radek' },
      h('div', { class: 'hlavni' },
        h('h2', null, '✅ Denní rutina'),
        h('p', { class: 'popis' }, hotovaRutina ? 'Hotovo, díky!' : `${postup.hotovo} z ${postup.celkem} hotovo`,
          postup.problemy ? h('span', { class: 'stitek cerveny', style: { marginLeft: '8px' } }, `${postup.problemy} problém`) : null)),
      ikona('sipka')),
    h('div', { class: 'postup', style: { marginTop: '12px' } }, h('div', { style: { width: `${(100 * postup.hotovo) / postup.celkem}%` } })),
    hotovaRutina || ctx.nahled ? null : h('div', { class: 'tl plne', style: { marginTop: '14px' } }, postup.hotovo ? 'Pokračovat' : 'Začít rutinu'));

  // Motohodiny – od dne odečtu (pondělí, čtvrtek), dokud nejsou zapsané
  const dny = dnyOdectu(ctx);
  const denOdectu = posledniDenOdectu(ctx.dnes, dny);
  const chybi = chybejiciOdecty(radyOdectu(odecty), ctx.dnes, dny);
  const kartaMth = chybi.length && !ctx.nahled && !ctx.brigada ? h('a', { class: 'karta karta-odkaz', href: '#/motohodiny', style: { boxShadow: 'inset 0 0 0 2px var(--oranzova), var(--stin)' } },
    h('div', { class: 'radek' },
      h('div', { class: 'hlavni' },
        h('h2', null, '⏱️ Zapsat motohodiny'),
        h('p', { class: 'popis' }, denOdectu === ctx.dnes ? `Dnes je ${nazevDne(ctx.dnes)} – opiš počítadla všech 5 boxů.`
          : `${odDne(denOdectu).replace(/^o/, 'O')} ještě chybí: ${ctx.mistaText(chybi)}.`)),
      ikona('sipka'))) : null;

  // V den odečtu vyskočí připomínka (jednou za den v telefonu), dokud motohodiny nejsou zapsané – jen tomu, kdo je
  // v práci: má podle rozpisu směnu, nebo si píchl PŘÍCHOD (Michal 3. 12., stejně jako hlášky o sypání). Kdo přijde
  // později, dostane ji hned po ťuknutí PŘÍCHOD (událost mycka:dochazka). Karta „Zapsat motohodiny“ zůstává všem.
  const klicHlaskyMth = `mycka.hlaskaMth.${ctx.dnes}`;
  if (kartaMth && denOdectu === ctx.dnes && !zapamatovano(klicHlaskyMth)) {
    const zkus = async () => {
      const vPraci = await jeVPraci(ctx).catch(() => false);
      if (!vPraci || zapamatovano(klicHlaskyMth)) return false;
      zapamatuj(klicHlaskyMth);
      setTimeout(() => hlaskaMotohodin(ctx), 300);
      return true;
    };
    zkus().then((ukazano) => {
      if (ukazano) return;
      const poDochazce = () => {
        if (!kartaMth.isConnected || zapamatovano(klicHlaskyMth)) { window.removeEventListener('mycka:dochazka', poDochazce); return; }
        zkus();
      };
      window.addEventListener('mycka:dochazka', poDochazce);
    });
  }

  // K řešení
  const skupiny = kReseni(stavy);
  const otevrene = ukoly.filter((u) => u.stav !== 'hotovo');
  const urgentni = otevrene.filter((u) => u.urgentni);
  const kartaServisu = h('section', { class: 'karta' },
    h('div', { class: 'radek', style: { marginBottom: '6px' } },
      h('div', { class: 'hlavni' }, h('h2', null, '🔧 K řešení',
        skupiny.length + urgentni.length ? h('span', { class: 'stitek' }, String(skupiny.length + urgentni.length)) : null)),
      h('a', { class: 'tl text', href: '#/servis' }, 'Vše', ikona('sipka', 20))),
    // správce vidí, s jakým předstihem se servis ukazuje, a může to změnit (Michal 3. 12.)
    ctx.spravce ? h('a', { class: 'predstih-odkaz', href: '#/sprava/nastaveni' }, (() => {
      const p = prahyServisu(ctx.zaklad.nastaveni);
      return `⚙️ ukazuje se ${p.bliziSeDni} ${p.bliziSeDni === 1 ? 'den' : p.bliziSeDni < 5 ? 'dny' : 'dní'}${p.bliziSeMth != null ? ` / ${p.bliziSeMth} mth` : ''} dopředu`;
    })()) : null,
    // Všechny servisy na řadě (po termínu a do týdne) v rolovacím seznamu, urgentní úkoly navrchu.
    skupiny.length || urgentni.length ? h('div', { class: 'rolovaci' }, h('ul', { class: 'seznam' },
      urgentni.map((u) => h('li', null, h('a', { class: 'radek karta-odkaz', href: '#/servis/zavady' },
        h('div', { class: 'hlavni' }, h('div', { class: 'nazev' }, u.nazev),
          h('div', { class: 'vedlejsi' }, [ctx.mistaText(u.mista), formatPred(rozdilDni(u.zalozeno.slice(0, 10), ctx.dnes))].filter(Boolean).join(' · '))),
        h('span', { class: 'stitek cerveny' }, 'urgentní')))),
      skupiny.map((g) => h('li', null, h('a', { class: 'radek karta-odkaz', href: ctx.nahled || ctx.brigada ? '#/servis'
        : `#/servis/zapsat?plan=${g.plan.id}&mista=${g.polozky.map((s) => s.misto_id).join(',')}` },
        h('div', { class: 'hlavni' }, h('div', { class: 'nazev' }, teckaNarocnosti(g.plan.narocnost), g.plan.nazev),
          h('div', { class: 'vedlejsi' }, [ctx.mistaText(g.polozky.map((s) => s.misto_id)),
            terminMth(g.polozky[0]) ? `${g.polozky.length > 1 ? `${ctx.misto(g.polozky[0].misto_id)} ` : ''}${terminMth(g.polozky[0])}` : '',
            g.polozky.some((s) => s.odlozeno) ? `⏸️ ${textOdkladu(g.polozky.find((s) => s.odlozeno))}` : '']
            .filter(Boolean).join(' · '))),
        stitekStavu(g.polozky[0])))))) : h('p', { class: 'popis' }, 'Nic nehoří. 👍'),
    otevrene.length ? h('a', { class: 'tl svetle plne', href: '#/servis/zavady', style: { marginTop: '12px' } },
      `Otevřené závady a úkoly: ${otevrene.length}`) : null);

  // Sněží / nesněží a mráz v hlavičce; když sněží nebo mrzne, karta a upozornění „Je potřeba posypat“.
  const hlava = hlavickaDomu(ctx);
  // Nahlížející posyp nehlídá (je to výzva pro směnu) – vidí jen počasí a provoz, pokud je má.
  const posypani = ctx.nahled || ctx.brigada ? { misto: null } : hlidaniPosypu(ctx, hlava.querySelector('.snih-hlava'));
  const vidi = (oblast) => ctx.smi(oblast);

  return h('div', null,
    hlava,
    obrazovkaKaret(
      pruhUkazky(ctx, true),
      kartaChybPanelu(ctx, chybyPanelu),
      ctx.spravce ? kartaHlidace(ctx, hlidac) : null,
      ctx.nahled || ctx.brigada ? null : kartaHlaseni(ctx, ukoly),
      kartaNovychZmen(ctx, zmenyDochazky),
      kartaZapisniku(ctx, zapisnik),
      kartaZapnoutOznameni(ctx),
      vidi('servis') || vidi('provoz') ? kartaMimoProvoz(ctx, odstavky) : null,
      posypani.misto,
      kartaInstalace(),
      ctx.nahled ? null : kartaDochazky,
      vidi('kalendar') ? kartaKalendare(ctx) : null,
      kartaMth,
      vidi('rutina') ? kartaRutiny : null,
      vidi('servis') ? kartaServisu : null,
      vidi('provoz') ? kartaProvozu(ctx, { priStavu: posypani.priKamerach }) : null,
      vidi('provoz') ? kartaPocasi(ctx, { priPocasi: posypani.priPocasi }) : null,
      ctx.nahled ? kartaNahledu(ctx) : null,
      ctx.nahled ? null : h('div', { class: 'tlacitka' },
        ctx.brigada ? null : h('a', { class: 'tl svetle velke', href: '#/servis/zapsat' }, ikona('plus', 20), 'Zapsat úkon'),
        h('a', { class: 'tl svetle velke', href: '#/servis/zavada' }, '⚠️ Závada')),
      ctx.nahled || ctx.brigada ? null : h('div', { class: 'tlacitka', style: { marginTop: '10px' } },
        h('button', { class: 'tl svetle velke', type: 'button', onclick: () => pridatDoNakupu(ctx) }, '🛒 Co chybí'),
        h('a', { class: 'tl svetle velke', href: '#/navody' }, '📖 Návody')),
      // Zástupce pro rychlé vypnutí celé myčky, jen boxů nebo jednotlivých zařízení (Michal 30. 11.)
      ctx.nahled || ctx.brigada ? null : h('div', { class: 'tlacitka', style: { marginTop: '10px' } },
        h('button', { class: 'tl svetle velke vypnout-provoz', type: 'button', onclick: () => panelVypnuti(ctx) }, '🚦 Vypnout provoz'))));
}

/**
 * Chyby panelu myčky (db/031, Michal 5. 12.: „kdyby se objevila nějaká chyba, pošli to všem do aplikace jako alert“):
 * co robot při půlhodinové kontrole našel na přehledu SYSTEMS červeně. Vidí ji celý tým; karta zmizí sama, až robot
 * chybu na panelu neuvidí. Novou chybu appka jednou ukáže i jako vyskakovací okno (na každém telefonu jednou).
 */
function kartaChybPanelu(ctx, chyby) {
  if (!chyby?.length) return null;
  const karta = h('section', { class: 'karta panel-chyby', role: 'alert' },
    h('h2', null, `🚨 Panel myčky hlásí ${chyby.length > 1 ? 'chyby' : 'chybu'}`),
    h('ul', { class: 'seznam' }, chyby.map((c) => h('li', null,
      h('div', { class: 'nazev' }, nazevChyby(c)),
      h('div', { class: 'vedlejsi' }, `svítí od ${kdyBeh(c.zjisteno)}${c.naposledy && c.naposledy !== c.zjisteno ? ` · robot ji viděl naposledy ${kdyBeh(c.naposledy)}` : ''}`)))),
    nahledFotek(ctx, chyby.map((c) => c.fotka).filter(Boolean).slice(0, 1), 'Přehled panelu se zvýrazněnou chybou'),
    h('p', { class: 'tlumene' }, 'Robot ji našel na přehledu SYSTEMS, když nikdo nebyl v práci (žlutý rámeček na fotce). Zmizí sama, až ji při další kontrole na panelu neuvidí.'),
    ctx.spravce ? h('a', { class: 'tl svetle', href: '#/servis/panel' }, '📟 Panel myčky →') : null);
  const nove = chyby.filter((c) => !zapamatovano(`mycka.panelChyba.${c.id}`));
  if (nove.length) setTimeout(() => hlaskaChybPanelu(ctx, nove), 400);
  return karta;
}

/** Vyskakovací upozornění na novou chybu panelu – na každém zařízení jednou. */
async function hlaskaChybPanelu(ctx, chyby) {
  for (let i = 0; i < 120 && document.querySelector('.zaclona'); i++) await new Promise((r) => setTimeout(r, 1000));
  if (document.querySelector('.zaclona') || !document.querySelector('.panel-chyby')) return;
  for (const c of chyby) zapamatuj(`mycka.panelChyba.${c.id}`);
  const dal = await panel({
    titulek: `🚨 Panel myčky hlásí ${chyby.length > 1 ? 'chyby' : 'chybu'}`,
    podtitulek: `${chyby.map(nazevChyby).join(', ')} – svítí červeně na přehledu SYSTEMS (od ${kdyBeh(chyby.at(-1).zjisteno)}).`,
    obsah: (zavrit) => h('div', null,
      nahledFotek(ctx, chyby.map((c) => c.fotka).filter(Boolean).slice(0, 1), 'Přehled panelu se zvýrazněnou chybou'),
      h('div', { class: 'tlacitka', style: { marginTop: '12px' } },
        h('button', { class: 'tl svetle velke', onclick: () => zavrit(false) }, 'Rozumím'),
        ctx.spravce ? h('button', { class: 'tl velke', onclick: () => zavrit(true) }, '📟 Panel myčky') : null)),
  });
  if (dal) ctx.prejdi('/servis/panel');
}

/** Hlídač (db/032): co se za poslední dva dny nepovedlo a správce to ještě nevzal na vědomí. */
function kartaHlidace(ctx, zaznamy) {
  const nove = (zaznamy || []).filter((x) => !x.videno);
  if (!nove.length) return null;
  const n = nove.length;
  const karta = h('section', { class: 'karta hlidac-domu' },
    h('h2', null, `⚠️ Hlídač: ${n === 1 ? 'něco se nepovedlo' : `${n} ${n < 5 ? 'problémy' : 'problémů'}`}`),
    h('ul', { class: 'seznam' }, nove.slice(0, 5).map((x) => h('li', null,
      h('div', { class: 'nazev' }, x.nazev),
      h('div', { class: 'vedlejsi' }, [kdyBeh(x.vytvoreno), x.text].filter(Boolean).join(' · '))))),
    h('div', { class: 'tlacitka' },
      h('button', { class: 'tl svetle', type: 'button', onclick: async () => {
        try { await ctx.data.hlidacVideno(); karta.remove(); } catch (e) { ctx.chyba(e); }
      } }, '✓ Beru na vědomí'),
      h('a', { class: 'tl svetle', href: '#/servis/panel' }, '🛡️ Hlídač →')));
  return karta;
}

/** Úvod nahlížejícího: co smí vidět (rozcestník na jeho oblasti) a že nic nezapisuje. */
function kartaNahledu(ctx) {
  const odkazy = [['servis', '#/servis', '🔧 Servis'], ['rutina', '#/rutina', '✅ Rutina'], ['kalendar', '#/kalendar', '📅 Kalendář'],
    ['sklad', '#/sklad', '🛒 Sklad'], ['navody', '#/navody', '📖 Návody'], ['trzby', '#/trzby', '💰 Tržby']].filter(([o]) => ctx.smi(o));
  return h('section', { class: 'karta' },
    h('h2', null, '👀 Nahlížecí přístup'),
    h('p', { class: 'popis' }, 'Můžeš si prohlížet vybrané části appky. Zapisovat a měnit nic nejde.'),
    odkazy.length ? h('div', { class: 'tlacitka', style: { marginTop: '12px' } },
      odkazy.map(([, href, text]) => h('a', { class: 'tl svetle', href }, text))) : null);
}

/** Vyskakovací připomínka v den odečtu motohodin (pondělí, čtvrtek). */
async function hlaskaMotohodin(ctx) {
  // jiné okno (hlášení zákazníka, upozornění…) nepřebíjet – počkat, až se zavře (nejvýš 2 minuty)
  for (let i = 0; i < 120 && document.querySelector('.zaclona'); i++) await new Promise((r) => setTimeout(r, 1000));
  if (document.querySelector('.zaclona')) return;
  const zapsat = await panel({
    titulek: `⏱️ Dnes je ${nazevDne(ctx.dnes)} – zapiš motohodiny`,
    podtitulek: 'Opiš počítadla všech 5 boxů. Podle nich appka hlídá výměnu oleje, trysek a filtru osmózy.',
    obsah: (zavrit) => h('div', { class: 'tlacitka' },
      h('button', { class: 'tl svetle velke', onclick: () => zavrit(false) }, 'Později'),
      h('button', { class: 'tl velke', onclick: () => zavrit(true) }, 'Zapsat teď')),
  });
  if (zapsat) ctx.prejdi('/motohodiny');
}
