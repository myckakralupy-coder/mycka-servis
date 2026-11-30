// Appka na plochu telefonu. Android (Chrome, Samsung, Edge) umí instalaci vyvolat přímo z tlačítka;
// iPhone to webům nedovolí, tam tlačítko ukáže krátký návod (Sdílet → Přidat na plochu).
// Na počítači a v už nainstalované appce (spuštěné z ikony) se nic nenabízí.
import { h, panel, toast, zapamatovano, zapamatuj } from './ui.js';

const ua = navigator.userAgent;
const iphone = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1); // iPad se hlásí jako Mac
const android = /Android/.test(ua);
const KLIC_SKRYTO = 'mycka.instalaceSkryta';

// Výzva prohlížeče k instalaci: Chrome ji místo vlastní lišty předá appce a ta ji pustí až tlačítkem.
let vyzva = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); vyzva = e; });
addEventListener('appinstalled', () => {
  vyzva = null;
  document.querySelectorAll('.instalace').forEach((el) => el.remove());
  toast('Hotovo – appka Myčka je na ploše.');
});

/** Běží appka z ikony na ploše (ne v prohlížeči)? */
export function naPlose() {
  return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}

/** Nabízet instalaci? Jen v prohlížeči na telefonu nebo tabletu. */
export function nabizetInstalaci() {
  return (iphone || android) && !naPlose();
}

/** Tlačítko „Nainstalovat“: na Androidu systémová nabídka instalace, jinak (iPhone, jiný prohlížeč) návod. */
export async function instalovat() {
  if (vyzva) {
    const v = vyzva;
    vyzva = null; // výzvu jde použít jen jednou
    try {
      await v.prompt();
      await v.userChoice; // po potvrzení přijde appinstalled
      return;
    } catch { /* prohlížeč výzvu nepustil – ukážeme návod */ }
  }
  await navod();
}

function navod() {
  const b = (text) => h('b', null, text);
  const kroky = iphone ? [
    ['Klepni na ', b('•••'), ' vedle adresy stránky a pak na ', b('Sdílet'),
      '. (Když vidíš rovnou ikonu Sdílet – čtvereček se šipkou nahoru – klepni na ni.)'],
    ['Sjeď níž a vyber ', b('Přidat na plochu'), '.'],
    ['Klepni na ', b('Přidat'), '.'],
  ] : [
    ['Klepni na ', b('⋮'), ' vpravo nahoře (menu prohlížeče).'],
    ['Vyber ', b('Instalovat aplikaci'), ' nebo ', b('Přidat na plochu'), '.'],
    ['Potvrď ', b('Instalovat'), '.'],
  ];
  return panel({
    titulek: '📲 Appka na plochu',
    podtitulek: iphone ? 'Na iPhonu to jde jen přes Safari, ale jsou to tři klepnutí:' : 'Jsou to tři klepnutí v prohlížeči:',
    obsah: (zavrit) => h('div', null,
      h('ol', { class: 'instalace-kroky' }, kroky.map((k) => h('li', null, ...k))),
      h('p', { class: 'tlumene instalace-poznamka' }, iphone
        ? 'Pak appku otevírej ikonou Myčka na ploše a přihlas se v ní ještě jednou – přihlášení ze Safari si iPhone do appky nepřenese. '
          + 'Když Přidat na plochu nevidíš (odkaz se otevřel třeba ve WhatsAppu), otevři stránku v Safari.'
        : 'Když v menu místo toho vidíš Otevřít v aplikaci, appku už máš – je na ploše jako Myčka.'),
      h('button', { class: 'tl plne velke', type: 'button', onclick: () => zavrit() }, 'Rozumím')),
  });
}

/** Karta na úvodu: v prohlížeči na telefonu nabídne appku na plochu; ✕ ji schová natrvalo (zůstane ve Více). */
export function kartaInstalace() {
  if (!nabizetInstalaci() || zapamatovano(KLIC_SKRYTO)) return null;
  const karta = h('section', { class: 'karta instalace' },
    h('div', { class: 'radek' },
      h('div', { class: 'hlavni' },
        h('h2', null, '📲 Appka na plochu'),
        h('p', { class: 'popis' }, 'Ikona vedle ostatních aplikací, otevře se jedním klepnutím přes celou obrazovku.')),
      h('button', {
        class: 'tl text', type: 'button', 'aria-label': 'Schovat nabídku',
        onclick: () => { zapamatuj(KLIC_SKRYTO); karta.remove(); },
      }, '✕')),
    h('button', { class: 'tl plne', type: 'button', style: { marginTop: '12px' }, onclick: instalovat }, 'Nainstalovat'));
  return karta;
}

/** Na přihlášení: nový člověk si appku nejdřív dá na plochu (na iPhonu se pak přihlásí jen jednou, rovnou v appce). */
export function nabidkaPrihlaseni(poznamkaIphone = 'Na iPhonu nejdřív přidej appku na plochu a přihlas se až v ní.') {
  if (!nabizetInstalaci()) return null;
  return h('div', { class: 'instalace', style: { marginTop: '26px' } },
    h('button', { class: 'tl svetle plne velke', type: 'button', onclick: instalovat }, '📲 Přidat appku na plochu'),
    iphone ? h('p', { class: 'tlumene', style: { textAlign: 'center', fontSize: '.9rem', margin: '10px 0 0' } },
      poznamkaIphone) : null);
}
