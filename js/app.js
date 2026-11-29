// Kostra aplikace: přihlášení, navigace, přepínání obrazovek.
import { vytvorData, ChybaSite } from './data.js';
import { h, ikona, toast } from './ui.js';
import { dnesISO } from './logika.js';
import { obrazovkaPrihlaseni, obrazovkaHeslo } from './obrazovky/prihlaseni.js';
import { obrazovkaDnes } from './obrazovky/dnes.js';
import { obrazovkaRutina, obrazovkaHistorieRutiny } from './obrazovky/rutina.js';
import { obrazovkaMotohodiny } from './obrazovky/motohodiny.js';
import { obrazovkaServis, obrazovkaZapsat, obrazovkaZavada } from './obrazovky/servis.js';
import { obrazovkaDochazka } from './obrazovky/dochazka.js';
import { obrazovkaSprava } from './obrazovky/sprava.js';
import { zkontrolujHlaseni, priZmenePoctu } from './obrazovky/hlaseni.js';
import { obrazovkaVice } from './obrazovky/vice.js';
import { obrazovkaNavody } from './obrazovky/navody.js';
import { obrazovkaKontakty } from './obrazovky/kontakty.js';
import { obrazovkaRim } from './obrazovky/rim.js';
import { obrazovkaSklad } from './obrazovky/sklad.js';
import { obrazovkaKalendar } from './obrazovky/kalendar.js';
import { obrazovkaTrzby } from './obrazovky/trzby.js';

const koren = document.getElementById('app');
// Bez nastaveného Supabase běží ukázka; ukázková data (z Notionu) se přibalují jen do soukromého náhledu.
if (!window.MYCKA_CONFIG?.supabaseUrl) {
  try { await import('../ukazka-data.js'); } catch { /* ukázka bez dat z Notionu */ }
}
const data = vytvorData(window.MYCKA_CONFIG);

const TRASY = [
  [/^\/$/, obrazovkaDnes],
  [/^\/rutina\/historie$/, obrazovkaHistorieRutiny],
  [/^\/rutina$/, obrazovkaRutina],
  [/^\/motohodiny$/, obrazovkaMotohodiny],
  [/^\/servis\/zapsat$/, obrazovkaZapsat],
  [/^\/servis\/zavada$/, obrazovkaZavada],
  [/^\/servis(?:\/(\w+))?$/, obrazovkaServis],
  [/^\/dochazka(?:\/([\w-]+))?$/, obrazovkaDochazka],
  [/^\/sprava(?:\/(\w+))?$/, obrazovkaSprava],
  [/^\/vice$/, obrazovkaVice],
  [/^\/navody(?:\/([\w-]+))?$/, obrazovkaNavody],
  [/^\/kontakty$/, obrazovkaKontakty],
  [/^\/rim$/, obrazovkaRim],
  [/^\/sklad(?:\/(dily))?$/, obrazovkaSklad],
  [/^\/kalendar$/, obrazovkaKalendar],
  [/^\/trzby(?:\/(\d{4}-\d{1,2}|naklady|pocitadla|rozdeleni|banka|srovnani))?$/, obrazovkaTrzby],
];

// Pátá záložka „Více“: návody, nákup a sklad, kontakty, RIM a (pro správce) správa.
const NAV = [
  ['/', 'Dnes', 'domu'],
  ['/rutina', 'Rutina', 'rutina'],
  ['/servis', 'Servis', 'servis'],
  ['/dochazka', 'Docházka', 'dochazka'],
  ['/trzby', 'Tržby', 'trzby', true],   // jen správce
  ['/vice', 'Více', 'vice'],
];
const POD_VICE = ['/vice', '/kalendar', '/navody', '/kontakty', '/rim', '/sklad', '/sprava'];
// Na počítači (široká obrazovka) je menu vlevo a části z „Více“ jsou v něm rovnou (Michal 29. 11.).
const NAV_PC = [
  ['/kalendar', '📅 Kalendář'], ['/navody', '📖 Návody'], ['/sklad', '🛒 Nákup a sklad'], ['/kontakty', '📇 Kontakty'],
  ['/rim', '🧪 Ředění RIMu'], ['/sprava', '⚙️ Správa', true],
];

const ctx = {
  data,
  zaklad: null,
  get ja() { return data.ja; },
  get spravce() { return data.ja?.role === 'spravce'; },
  dnes: dnesISO(),
  prejdi(cesta) { location.hash = `#${cesta}`; },
  obnov: () => vykresli(),
  jmeno(id) {
    if (!id) return 'z Notionu';
    return ctx.zaklad?.osoby.find((o) => o.id === id)?.jmeno || '–';
  },
  misto(id) { return ctx.zaklad?.mista.find((m) => m.id === id)?.nazev || id; },
  mistaText(ids) {
    if (!ids?.length) return '';
    const boxy = ids.filter((i) => i.startsWith('box')).map((i) => i.slice(3));
    const vys = ids.filter((i) => i.startsWith('vys')).map((i) => i.slice(3));
    const out = [];
    if (boxy.length) out.push(boxy.length === 1 ? `Box ${boxy[0]}` : `Boxy ${boxy.join(', ')}`);
    if (vys.length) out.push(vys.length === 1 ? `Vysavač ${vys[0]}` : `Vysavače ${vys.join(', ')}`);
    if (ids.includes('mycka')) out.push('Celá myčka');
    return out.join(' · ');
  },
  chyba(e) {
    console.error(e);
    toast(e instanceof ChybaSite ? 'Není signál. Zápis se uložil v telefonu.' : (e.message || 'Něco se nepovedlo.'), 'chyba');
  },
};

function cesta() { return (location.hash.slice(1) || '/').split('?')[0]; }
export function parametry() { return new URLSearchParams(location.hash.split('?')[1] || ''); }
ctx.parametry = parametry;

// Odznak na záložce Servis: kolik závad od zákazníků je otevřených.
let pocetHlaseni = 0;
priZmenePoctu((n) => {
  if (n === pocetHlaseni) return;
  pocetHlaseni = n;
  document.querySelector('.nav')?.replaceWith(navigace());
});

function navigace() {
  const akt = cesta();
  return h('nav', { class: 'nav', 'aria-label': 'Hlavní nabídka' },
    h('div', { class: 'nav-vnitrek' },
      h('a', { class: 'nav-logo', href: '#/', 'aria-hidden': 'true', tabindex: '-1' },
        h('span', { class: 'logo-znak' }, 'MK'), h('span', null, 'Myčka Kralupy')),
      NAV.filter(([, , , jenSpravce]) => !jenSpravce || ctx.spravce).map(([c, text, ik]) => {
        const aktivni = c === '/' ? akt === '/' : c === '/vice' ? POD_VICE.some((x) => akt.startsWith(x)) : akt.startsWith(c);
        const odznak = ik === 'servis' && pocetHlaseni
          ? h('span', { class: 'odznak', 'aria-label': `${pocetHlaseni} hlášení od zákazníků` }, String(pocetHlaseni)) : null;
        return h('a', { href: `#${c}`, class: `${aktivni ? 'aktivni' : ''}${c === '/vice' ? ' nav-vice' : ''}`, 'aria-current': aktivni ? 'page' : null },
          ikona(ik), text, odznak);
      }),
      NAV_PC.filter(([, , jenSpravce]) => !jenSpravce || ctx.spravce).map(([c, text]) => {
        const aktivni = akt.startsWith(c);
        return h('a', { href: `#${c}`, class: `nav-pod${aktivni ? ' aktivni' : ''}`, 'aria-current': aktivni ? 'page' : null }, text);
      })));
}

function offlinePruh() {
  const pocet = data.fronta.pocet();
  if (!data.offline && !pocet) return null;
  return h('div', { class: 'offline-pruh' },
    pocet ? `Bez signálu · ${pocet} ${pocet === 1 ? 'zápis čeká' : pocet < 5 ? 'zápisy čekají' : 'zápisů čeká'} na odeslání`
      : 'Bez signálu · zobrazuji uložená data');
}

let vykreslovani = 0;
async function vykresli() {
  const moje = ++vykreslovani;
  ctx.dnes = dnesISO();
  if (!data.ja) {
    koren.replaceChildren(await obrazovkaPrihlaseni(ctx, async () => { await nactiZaklad(); vykresli(); pripravOffline(); }));
    return;
  }
  if (!data.ja.heslo_zmeneno) {
    koren.replaceChildren(await obrazovkaHeslo(ctx, () => vykresli()));
    return;
  }
  const c = cesta();
  const trasa = TRASY.find(([re]) => re.test(c)) || TRASY[0];
  const shoda = c.match(trasa[0]) || [];
  try {
    if (!ctx.zaklad) await nactiZaklad();
    const obsah = await trasa[1](ctx, shoda[1]);
    if (moje !== vykreslovani) return;
    koren.replaceChildren(offlinePruh() || '', obsah, navigace());
    zkontrolujHlaseni(ctx);
  } catch (e) {
    if (moje !== vykreslovani) return;
    koren.replaceChildren(h('div', { class: 'obrazovka' },
      h('div', { class: 'pruh chyba' }, e instanceof ChybaSite ? 'Není signál a v telefonu zatím nic uloženého není.' : e.message),
      h('button', { class: 'tl plne', onclick: () => vykresli() }, 'Zkusit znovu')), navigace());
  }
}

async function nactiZaklad() {
  ctx.zaklad = await data.zaklad();
}

window.addEventListener('hashchange', () => { vykresli(); window.scrollTo(0, 0); });
data.priZmene(() => {
  const pruh = document.querySelector('.offline-pruh');
  const novy = offlinePruh();
  if (pruh && novy) pruh.replaceWith(novy);
  else if (pruh) pruh.remove();
  else if (novy) koren.prepend(novy);
});
// Bez signálu: po startu a po návratu signálu stáhnout do telefonu vše potřebné (nejvýš jednou za 30 minut).
function pripravOffline() {
  if (data.ja && navigator.onLine !== false) data.pripravOffline?.().catch(() => {});
}
window.addEventListener('online', pripravOffline);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && data.ja) {
    pripravOffline();
    data.fronta.odesli();
    if (dnesISO() !== ctx.dnes) vykresli();
    else zkontrolujHlaseni(ctx, { hned: true });
  }
});
// Nová hlášení od zákazníků: každou minutu, dokud je aplikace otevřená.
setInterval(() => { if (document.visibilityState === 'visible' && data.ja) zkontrolujHlaseni(ctx); }, 60 * 1000);

(async () => {
  koren.replaceChildren(h('div', { class: 'nacitani' }, 'Načítám…'));
  await data.obnovit();
  vykresli();
  data.fronta.odesli();
  setTimeout(pripravOffline, 4000);
})();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
