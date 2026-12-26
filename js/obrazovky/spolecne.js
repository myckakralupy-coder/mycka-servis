// Společné kousky obrazovek: hlavička, štítky stavů, výběr osoby.
import { h, ikona, panel, potvrd, fotky, toast } from '../ui.js';
import { formatZbyva, nazevDne, formatDatum, narocnost } from '../logika.js';

/** Barevná tečka náročnosti úkonu (🟢 / 🟠 / 🔴) před názvem. */
export function teckaNarocnosti(id) {
  const n = narocnost(id);
  return h('span', { class: `narocnost ${n.id}`, title: `${n.nazev} – ${n.popis}`, role: 'img', 'aria-label': `Náročnost: ${n.nazev.toLowerCase()}` });
}

/** Štítek náročnosti s popisem, např. „● Oranžová – po zaškolení“. */
export function stitekNarocnosti(id) {
  const n = narocnost(id);
  return h('span', { class: `stitek stitek-narocnost ${n.id}` }, teckaNarocnosti(n.id), `${n.nazev} – ${n.popis}`);
}

/** Tlačítko „Jak na to“ k návodu plánu (když ho plán má). */
export function odkazNavodu(plan, { plne = false } = {}) {
  return plan?.navod_id ? h('a', { class: `tl svetle${plne ? ' plne' : ''}`, href: `#/navody/${plan.navod_id}` }, '📖 Jak na to') : null;
}

/** Dny odečtu motohodin z nastavení (1 = po … 7 = ne), výchozí pondělí a čtvrtek. */
export function dnyOdectu(ctx) {
  const d = ctx.zaklad.nastaveni.dny_odectu;
  return Array.isArray(d) && d.length ? d.map(Number) : [1, 4];
}

/** Lupa v hlavičce: hledání v celé appce (Michal 2. 12.). Na počítači jde otevřít i klávesou „/“ nebo Ctrl+K. */
export function tlacitkoHledat(ctx) {
  if (!ctx.ja) return null;
  return h('a', { class: 'zpet hledat-tl', href: '#/hledat', 'aria-label': 'Hledat v celé appce', title: 'Hledat (/)' }, ikona('hledat', 22));
}

export function hlavicka(ctx, titulek, { pod, zpet, vpravo, bezHledani } = {}) {
  return h('header', { class: 'hlava' },
    h('div', { class: 'hlava-vnitrek' },
      zpet ? h('button', { class: 'zpet', 'aria-label': 'Zpět', onclick: () => (typeof zpet === 'string' ? ctx.prejdi(zpet) : history.back()) }, ikona('zpet')) : null,
      h('h1', null, titulek, pod ? h('span', { class: 'pod' }, pod) : null),
      vpravo || null,
      bezHledani ? null : tlacitkoHledat(ctx)));
}

export function hlavickaDomu(ctx) {
  return h('header', { class: 'hlava domu' },
    h('div', { class: 'hlava-vnitrek' },
      h('div', { class: 'logo', style: { flex: 1 } },
        h('div', { class: 'logo-znak', 'aria-hidden': 'true' }, 'MK'),
        h('div', null,
          h('div', { style: { fontWeight: 800, fontSize: '1.15rem', lineHeight: 1.1 } }, 'Myčka Kralupy',
            // žlutá značka: servisní aplikace, ne Myčka Klub (Michal 1. 12.: „ať se to lehce rozliší“)
            h('span', { class: 'znacka-servis', role: 'img', 'aria-label': 'Servisní aplikace' }, ikona('servis', 13), 'Servis')),
          h('div', { class: 'tlumene', style: { fontSize: '.88rem' } },
            h('span', { class: 'datum-hlava' }, `${nazevDne(ctx.dnes)} ${formatDatum(ctx.dnes)}`),
            h('span', { class: 'snih-hlava' })))),
      tlacitkoHledat(ctx),
      h('button', {
        class: 'zpet', 'aria-label': 'Účet', style: { fontWeight: 800 },
        onclick: () => menuUctu(ctx),
      }, (ctx.ja?.jmeno || '?').slice(0, 1))));
}

async function menuUctu(ctx) {
  const akce = await panel({
    titulek: ctx.ja.jmeno,
    podtitulek: ctx.spravce ? 'Správce – vidíš všechno' : ctx.brigada ? 'Brigáda' : ctx.nahled ? 'Jen nahlížení' : 'Zaměstnanec',
    obsah: (zavrit) => h('div', null,
      ctx.data.rezim === 'ukazka' ? h('div', { class: 'pruh ukazka' }, 'Ukázkový režim: data jsou jen v tomhle telefonu.') : null,
      // Brigádník bez hesla heslo nemá – účet je jen jeho telefon.
      ctx.ja.email ? h('button', { class: 'tl svetle plne velke', onclick: () => zavrit('heslo') }, '🔑 Změnit heslo') : null,
      h('div', { class: 'mezera' }),
      h('button', { class: 'tl svetle plne velke', onclick: () => zavrit('odhlasit') }, ikona('odhlasit', 20), 'Odhlásit se')),
  });
  if (akce === 'heslo') { await zmenitHeslo(ctx); return; }
  const textOdhlaseni = ctx.ja.email ? 'Pro další zápis se budeš muset znovu přihlásit.'
    : 'Přístup je jen na tomhle telefonu – po odhlášení budeš muset požádat znovu.';
  if (akce === 'odhlasit' && await potvrd('Odhlásit se?', textOdhlaseni, { ano: 'Odhlásit' })) {
    await ctx.data.odhlasit();
    ctx.zaklad = null;
    ctx.prejdi('/');
    ctx.obnov();
  }
}

/** Změna vlastního hesla: současné heslo + nové dvakrát. */
async function zmenitHeslo(ctx) {
  const jmeno = h('input', { type: 'text', autocomplete: 'username', value: ctx.ja.email || '', hidden: true, readonly: true });
  const stare = h('input', { class: 'vstup', type: 'password', id: 'heslo-stare', autocomplete: 'current-password' });
  const a = h('input', { class: 'vstup', type: 'password', id: 'heslo-nove', autocomplete: 'new-password', minlength: 6 });
  const b = h('input', { class: 'vstup', type: 'password', id: 'heslo-znovu', autocomplete: 'new-password', minlength: 6 });
  const chyba = h('div', { class: 'chyba-text', role: 'alert' });
  const ulozit = h('button', { class: 'tl plne velke', type: 'submit', style: { width: '100%' } }, 'Uložit nové heslo');
  await panel({
    titulek: '🔑 Změnit heslo',
    podtitulek: 'Nové heslo budeš znát jen ty.',
    obsah: (zavrit) => h('form', {
      onsubmit: async (e) => {
        e.preventDefault();
        chyba.textContent = '';
        if (!stare.value) { chyba.textContent = 'Napiš současné heslo.'; return; }
        if (a.value.length < 6) { chyba.textContent = 'Nové heslo musí mít aspoň 6 znaků.'; return; }
        if (a.value !== b.value) { chyba.textContent = 'Nová hesla se neshodují.'; return; }
        ulozit.disabled = true;
        try {
          await ctx.data.zmenitHeslo(stare.value, a.value);
          toast('Heslo je změněné ✓');
          zavrit(true);
        } catch (err) { chyba.textContent = err.message; ulozit.disabled = false; }
      },
    },
    jmeno,
    h('div', { class: 'pole' }, h('label', { for: 'heslo-stare' }, 'Současné heslo'), stare),
    h('div', { class: 'pole' }, h('label', { for: 'heslo-nove' }, 'Nové heslo'), a, h('div', { class: 'napoveda' }, 'Aspoň 6 znaků.')),
    h('div', { class: 'pole' }, h('label', { for: 'heslo-znovu' }, 'Nové heslo ještě jednou'), b),
    chyba, ulozit),
  });
}

export function stitekStavu(s) {
  if (s.stav === 'po_terminu') return h('span', { class: 'stitek cerveny' }, `⚠️ ${formatZbyva(s.zbyvaDni)}`);
  if (s.stav === 'blizi_se') return h('span', { class: 'stitek oranzovy' }, formatZbyva(s.zbyvaDni));
  if (s.stav === 'nezname') return h('span', { class: 'stitek' }, 'chybí první záznam');
  if (s.stav === 'ok') return s.zbyvaDni == null ? null : h('span', { class: 'stitek zeleny' }, formatZbyva(s.zbyvaDni));
  return null;
}

export function obrazovka(...deti) {
  return h('main', { class: 'obrazovka' }, ...deti);
}

/** Obrazovka, jejíž karty se na počítači skládají do sloupců (úvod). */
export function obrazovkaKaret(...deti) {
  return h('main', { class: 'obrazovka karty-sloupce' }, ...deti);
}

export function pruhUkazky(ctx, podrobne = false) {
  if (ctx.data.rezim !== 'ukazka') return null;
  if (!podrobne) return h('div', { class: 'pruh ukazka', style: { padding: '8px 12px' } }, '👀 Ukázka – nic se neodesílá');
  return h('div', { class: 'pruh ukazka' }, '👀',
    h('div', null, h('b', null, 'Ukázka. '), 'Servis a motohodiny jsou opravdová data z Notionu k 28. 11. Nic se neodesílá, zápisy zůstávají jen v tomhle prohlížeči.'));
}

// ---------- Fotky displeje a počítadel s návodem, jak fotit ----------
const TIPY_FOCENI = {
  panel: [
    ['Bez blesku', ' – blesk se od lesklého displeje odrazí přímo přes čísla.'],
    ['Rovně proti displeji', ', ne z boku. V záběru celá tabulka i datum resetu dole.'],
    ['Pozor na odrazy', ' – stoupni si tak, aby za tebou nesvítila zářivka ani okno, případně displej zastiň.'],
    ['Displej předtím otři', ' – otisky prstů a šmouhy jsou na fotce vidět.'],
    ['Ťukni na čísla, ať telefon zaostří', ', a chvilku nehýbej.'],
    ['Každou záložku zvlášť', ': CASH CZK a CREDIT CARD (vybraná svítí zeleně). Appka z fotek čísla přečte sama.'],
    ['Na fotce zkontroluj', ', že jdou přečíst všechna čísla. Když ne, vyfoť znovu.'],
  ],
  motohodiny: [
    ['Celý displej najednou', ' – všechny boxy v jednom záběru, nic neuříznout.'],
    ['Bez blesku', ' – blesk se od lesklého displeje odrazí přímo přes čísla.'],
    ['Rovně proti displeji', ', ne z boku, ať jsou řádky boxů rovně pod sebou.'],
    ['Pozor na odrazy', ' – stoupni si tak, aby za tebou nesvítila zářivka ani okno; displej předtím otři.'],
    ['Ťukni na čísla, ať telefon zaostří', ', a na fotce zkontroluj, že jdou přečíst všechny boxy.'],
  ],
};

/** Tlačítko na fotky a pod ním vysvětlivky, jak fotit. druh: 'panel' (displej myčky) nebo 'motohodiny'. */
export function fotkySNavodem(druh, { popis = 'Vyfotit', galerie = false, poPridani = null, pod = null } = {}) {
  const foto = fotky({ popis, galerie, poPridani });
  const navod = h('details', { class: 'jak-fotit', open: true },
    h('summary', null, h('b', null, '📸 Jak fotit')),
    h('ul', null, TIPY_FOCENI[druh].map(([tucne, text]) => h('li', null, h('b', null, tucne), text))));
  return {
    uzel: h('div', { class: 'fotky-s-navodem' }, foto.uzel, pod, navod),
    soubory: foto.soubory,
    originaly: foto.originaly,
    zabalitNavod: () => { navod.open = false; },
  };
}

/** Náhledy uložených fotek (podepsané adresy z úložiště, v ukázce přímo data). Ťuknutím se otevře celá fotka. */
export function nahledFotek(ctx, cesty, alt = 'Fotka') {
  const nahledy = h('div', { class: 'foto-nahled' });
  for (const c of cesty || []) {
    ctx.data.urlFotky(c).then((url) => nahledy.append(h('a', { href: url, target: '_blank', rel: 'noopener' }, h('img', { src: url, alt })))).catch(() => {});
  }
  return (cesty || []).length ? nahledy : null;
}

/** Nahraje fotky do úložiště; bez signálu zápis projde bez nich (s hláškou). Vrací cesty. */
export async function nahrajFotkyBezpecne(ctx, soubory, slozka) {
  if (!soubory.length) return [];
  try { return await ctx.data.nahrajFotky(soubory, slozka); } catch {
    toast('Fotku se nepodařilo nahrát (signál?). Zápis se uloží bez ní.', 'chyba');
    return [];
  }
}
