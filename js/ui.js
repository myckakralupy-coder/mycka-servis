// Drobné pomocníky pro vykreslování: h(), ikony, hlášky, spodní panel, fotky.

export function h(tag, attrs, ...deti) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k in el && k !== 'list' && typeof v !== 'string') el[k] = v;
      else if (k === 'value' || k === 'checked') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  pridej(el, deti);
  return el;
}
/** Jednoduchá paměť v telefonu (např. „hláška už dnes byla“). Bez úložiště se nic nepamatuje. */
export function zapamatovano(klic) { try { return localStorage.getItem(klic) === '1'; } catch { return false; } }
export function zapamatuj(klic) { try { localStorage.setItem(klic, '1'); } catch { /* bez úložiště */ } }

/** Nahradí obsah prvku; prázdné hodnoty (null, false) přeskočí, aby se nevypsaly jako text. */
export function nahrad(el, ...deti) {
  el.replaceChildren();
  pridej(el, deti);
}
function pridej(el, deti) {
  for (const d of deti) {
    if (d == null || d === false) continue;
    if (Array.isArray(d)) pridej(el, d);
    else el.append(d instanceof Node ? d : document.createTextNode(String(d)));
  }
}

const CESTY = {
  domu: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20h5v-6h4v6h5V9.5"/>',
  rutina: '<rect x="4" y="3" width="16" height="18" rx="3"/><path d="m8 9 2 2 4-4M8 16h8"/>',
  servis: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.5-.5-.5-2.5z"/>',
  dochazka: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  sprava: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  zpet: '<path d="m15 18-6-6 6-6"/>',
  sipka: '<path d="m9 18 6-6-6-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  hledat: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4.2-4.2"/>',
  foto: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  odhlasit: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>',
  trzby: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.6"/><path d="M6 9.5v5M18 9.5v5"/>',
  vice: '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>',
};
export function ikona(nazev, velikost = 24) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('width', velikost);
  s.setAttribute('height', velikost);
  s.setAttribute('fill', 'none');
  s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', '2');
  s.setAttribute('stroke-linecap', 'round');
  s.setAttribute('stroke-linejoin', 'round');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = CESTY[nazev] || '';
  return s;
}

let toastCasovac;
export function toast(text, typ = '') {
  document.querySelector('.toast')?.remove();
  clearTimeout(toastCasovac);
  const t = h('div', { class: `toast ${typ}`, role: 'status' }, text);
  document.body.append(t);
  toastCasovac = setTimeout(() => t.remove(), typ === 'chyba' ? 5000 : 2600);
}

/**
 * Okno přes obrazovku se zavře i tlačítkem Zpět v telefonu a klávesou Esc (CloseWatcher, jinde aspoň Esc) a když se pod
 * ním změní obrazovka – dřív po „Zpět“ zůstalo viset nad jinou stránkou (23. 12. 2026). Vrací funkci, která hlídání zruší.
 */
export function hlidejZavreni(uzel, zavrit) {
  let hlidac = null;
  const klavesa = (e) => {
    if (e.key !== 'Escape' || [...document.querySelectorAll('[aria-modal=true]')].at(-1)?.contains(uzel) === false) return;
    e.preventDefault();
    zavrit();
  };
  try {
    hlidac = new window.CloseWatcher();
    hlidac.onclose = () => zavrit();
  } catch {
    document.addEventListener('keydown', klavesa);
  }
  const jinam = () => zavrit();
  window.addEventListener('hashchange', jinam);
  return () => {
    window.removeEventListener('hashchange', jinam);
    document.removeEventListener('keydown', klavesa);
    hlidac?.destroy();
  };
}

/** Spodní panel. obsah(zavrit) vrací uzel. Vrací Promise s hodnotou předanou do zavrit(). */
export function panel({ titulek, podtitulek, obsah }) {
  return new Promise((resolve) => {
    let zavreno = false;
    let prestanHlidat = null;
    // Klávesnice v telefonu zakryje spodek obrazovky. Panel proto držíme ve viditelné části (visualViewport),
    // takže sedí nad klávesnicí a pole, do kterého se píše, je vidět (Michal 30. 11.).
    const vv = window.visualViewport;
    const nadKlavesnici = () => {
      if (!vv) return;
      zaclona.style.top = `${vv.offsetTop}px`;
      zaclona.style.height = `${vv.height}px`;
      zaclona.style.bottom = 'auto';
      const pole = document.activeElement;
      if (pole && zaclona.contains(pole) && pole.matches('input, textarea, select')) pole.scrollIntoView({ block: 'nearest' });
    };
    const zavrit = (hodnota) => {
      if (zavreno) return;
      zavreno = true;
      prestanHlidat?.();
      vv?.removeEventListener('resize', nadKlavesnici);
      vv?.removeEventListener('scroll', nadKlavesnici);
      zaclona.remove();
      if (!document.querySelector('.zaclona')) document.body.style.overflow = '';   // pod ním může být ještě jedno okno
      resolve(hodnota);
    };
    const zaclona = h('div', { class: 'zaclona', onclick: (e) => { if (e.target === zaclona) zavrit(null); } },
      h('div', { class: 'panel', role: 'dialog', 'aria-modal': 'true', 'aria-label': typeof titulek === 'string' ? titulek : null },
        h('div', { class: 'uchyt' }),
        titulek && h('h2', null, titulek),
        podtitulek && h('p', { class: 'podtitulek' }, podtitulek),
        obsah(zavrit)));
    document.body.style.overflow = 'hidden';
    document.body.append(zaclona);
    prestanHlidat = hlidejZavreni(zaclona.querySelector('.panel'), () => zavrit(null));
    vv?.addEventListener('resize', nadKlavesnici);
    vv?.addEventListener('scroll', nadKlavesnici);
    nadKlavesnici();
    zaclona.querySelector('input:not([type=checkbox]):not([type=file]), textarea')?.focus?.({ preventScroll: true });
  });
}

export function potvrd(titulek, text, { ano = 'Ano', ne = 'Zpět', nebezpecne = false } = {}) {
  return panel({
    titulek,
    podtitulek: text,
    obsah: (zavrit) => h('div', { class: 'tlacitka' },
      h('button', { class: 'tl svetle velke', onclick: () => zavrit(false) }, ne),
      h('button', { class: `tl velke ${nebezpecne ? 'cervene' : ''}`, onclick: () => zavrit(true) }, ano)),
  });
}

/** Výběr z možností (víc najednou). Vrací uzel a funkci, která vrátí vybrané. */
export function vyber(moznosti, { vybrane = [], jednaJedina = false } = {}) {
  const zvolene = new Set(vybrane);
  const uzel = h('div', { class: 'vyber' });
  const vykresli = () => {
    uzel.replaceChildren(...moznosti.map((m) => {
      const [hodnota, popis] = Array.isArray(m) ? m : [m, m];
      return h('button', {
        type: 'button', class: zvolene.has(hodnota) ? 'zapnuto' : '', 'aria-pressed': String(zvolene.has(hodnota)),
        onclick: () => {
          if (jednaJedina) { zvolene.clear(); zvolene.add(hodnota); }
          else if (zvolene.has(hodnota)) zvolene.delete(hodnota);
          else zvolene.add(hodnota);
          vykresli();
          uzel.dispatchEvent(new Event('change'));
        },
      }, popis);
    }));
  };
  vykresli();
  return { uzel, hodnoty: () => [...zvolene] };
}

/**
 * Výběr fotek z fotoaparátu; fotky se v telefonu zmenší (max. 1600 px), aby šly rychle nahrát.
 * galerie: true = telefon nabídne foťák i už pořízené fotky (víc najednou).
 */
/**
 * Tlačítko na fotky s náhledy. soubory() = zmenšené fotky k nahrání, originaly() = fotky tak, jak přišly z telefonu
 * (plné rozlišení a čas pořízení pro čtení čísel). poPridani(nove originály) se zavolá po každém přidání.
 */
export function fotky({ popis = 'Přidat fotku', galerie = false, poPridani = null } = {}) {
  const soubory = [];
  const originaly = [];
  const nahled = h('div', { class: 'foto-nahled' });
  const input = h('input', {
    type: 'file', accept: 'image/*', capture: galerie ? null : 'environment', multiple: galerie || null, class: 'skryte',
    onchange: async () => {
      const nove = [...input.files];
      input.value = '';
      for (const f of nove) {
        const zmensena = await zmensi(f);
        soubory.push(zmensena);
        originaly.push(f);
        nahled.append(h('img', { src: URL.createObjectURL(zmensena), alt: 'Přidaná fotka' }));
      }
      if (nove.length && poPridani) poPridani(nove);
    },
  });
  const uzel = h('div', null,
    h('button', { type: 'button', class: 'tl svetle', onclick: () => input.click() }, ikona('foto', 20), popis),
    input, nahled);
  return { uzel, soubory: () => soubory, originaly: () => originaly };
}

async function zmensi(soubor, max = 1600) {
  try {
    return (await zmensiObrazek(soubor, max)).blob;
  } catch {
    return soubor;
  }
}

/** Fotka zmenšená na nejvýš max px (delší strana) jako JPEG → { blob, w, h }. Chyba, když to není obrázek. */
export async function zmensiObrazek(soubor, max = 1600, kvalita = 0.8) {
  const url = URL.createObjectURL(soubor);
  try {
    const img = await new Promise((ok, chyba) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => chyba(new Error('Tohle není fotka.'));
      i.src = url;
    });
    const pomer = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * pomer);
    c.height = Math.round(img.naturalHeight * pomer);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', kvalita));
    if (!blob) throw new Error('Fotku se nepodařilo zmenšit.');
    return { blob, w: c.width, h: c.height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * ⏰ Odložit (Michal 7. 12.: „Dej všude Odložit, ale chtělo by to víc možností odkladu“): tlačítko, které se po ťuknutí
 * rozbalí na volby 15 min · 30 min · 1 h · 2 h · 4 h. poVyberu(minut) se zavolá s vybranou dobou.
 */
export function tlacitkoOdlozit(poVyberu, { popis = '⏰ Odložit', trida = 'tl svetle velke', moznosti = [15, 30, 60, 120, 240] } = {}) {
  const text = (m) => (m < 60 ? `${m} min` : `${m / 60} h`);
  const uzel = h('div', { class: 'odklad' });
  const tlacitko = h('button', {
    type: 'button', class: trida, 'aria-expanded': 'false',
    onclick: () => {
      const volby = h('div', { class: 'odklad-volby', role: 'group', 'aria-label': 'Odložit o' },
        h('span', { class: 'odklad-popis' }, '⏰ Odložit o'),
        moznosti.map((m) => h('button', { type: 'button', class: 'tl svetle', onclick: () => poVyberu(m) }, text(m))));
      uzel.replaceChildren(volby);
      volby.querySelector('button')?.focus();
    },
  }, popis);
  uzel.append(tlacitko);
  return uzel;
}

export function prazdne(ikonaText, text) {
  return h('div', { class: 'prazdne' }, h('span', { class: 'ikona' }, ikonaText), text);
}
