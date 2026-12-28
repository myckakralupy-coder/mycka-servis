// Kostra aplikace: přihlášení, navigace, přepínání obrazovek.
import { vytvorData, ChybaSite } from './data.js';
import { h, ikona, toast } from './ui.js';
import { dnesISO, smiOblast, skoncilPristup, datumPristupu, bezHesla, prodejZapnuty } from './logika.js';
import { obrazovkaPrihlaseni, obrazovkaHeslo, obrazovkaCekani } from './obrazovky/prihlaseni.js';
import { obrazovkaDnes } from './obrazovky/dnes.js';
import { obrazovkaRutina, obrazovkaHistorieRutiny } from './obrazovky/rutina.js';
import { obrazovkaMotohodiny } from './obrazovky/motohodiny.js';
import { obrazovkaServis, obrazovkaZapsat, obrazovkaZavada } from './obrazovky/servis.js';
import { obrazovkaDochazka } from './obrazovky/dochazka.js';
import { obrazovkaDochazkaVsech } from './obrazovky/dochazka_vsichni.js';
import { obrazovkaUpravDochazku } from './obrazovky/dochazka_uprava.js';
import { obrazovkaSprava } from './obrazovky/sprava.js';
import { zkontrolujHlaseni as kontrolaHlaseni, priZmenePoctu } from './obrazovky/hlaseni.js';
import { zkontrolujUpozorneni, obrazovkaUpozorneni } from './obrazovky/upozorneni.js';
import { zkontrolujZmenyDochazky, priZmenePoctuZmen, pocetZmenDochazky } from './obrazovky/zmeny_dochazky.js';
import { obrazovkaZapisnik, zkontrolujPripominky, pripominkyPoPrichodu } from './obrazovky/zapisnik.js';
import { obrazovkaChat, tlacitkoChatu } from './obrazovky/chat.js';
import { obrazovkaPodnety } from './obrazovky/podnety.js';
import { obrazovkaOhlasy } from './obrazovky/ohlasy.js';
import { obrazovkaProdej } from './obrazovky/prodej.js';
import { pruhNeodeslanych } from './obrazovky/neodeslane.js';
// Hlášení zákazníků, po nich upozornění z webu (nové firmy, členové Klubu), správci opravy docházky
// (Michal 2. 12.) a připomínky ze zápisníku (3. 12.) – nikdy dvě okna přes sebe.
const zkontrolujHlaseni = (ctx, volby) => kontrolaHlaseni(ctx, volby)
  .finally(() => zkontrolujUpozorneni(ctx, volby))
  .finally(() => zkontrolujZmenyDochazky(ctx, volby))
  .finally(() => zkontrolujPripominky(ctx, volby));
import { obrazovkaVice } from './obrazovky/vice.js';
import { obrazovkaNavody } from './obrazovky/navody.js';
import { obrazovkaUpravNavod } from './obrazovky/navod-editor.js';
import { obrazovkaKontakty } from './obrazovky/kontakty.js';
import { obrazovkaRim } from './obrazovky/rim.js';
import { obrazovkaSklad } from './obrazovky/sklad.js';
import { obrazovkaZarizeni } from './obrazovky/zarizeni.js';
import { obrazovkaEnergie } from './obrazovky/energie.js';
import { obrazovkaNaklady } from './obrazovky/naklady.js';
import { obrazovkaKalendar } from './obrazovky/kalendar.js';
import { obrazovkaTrzby } from './obrazovky/trzby.js';
import { obrazovkaHledat } from './obrazovky/hledat.js';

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
  [/^\/dochazka\/vsichni$/, obrazovkaDochazkaVsech],
  [/^\/dochazka\/upravit$/, obrazovkaUpravDochazku],
  [/^\/dochazka(?:\/([\w-]+))?$/, obrazovkaDochazka],
  [/^\/sprava(?:\/(\w+))?$/, obrazovkaSprava],
  [/^\/vice$/, obrazovkaVice],
  [/^\/upozorneni$/, obrazovkaUpozorneni],
  [/^\/zapisnik$/, obrazovkaZapisnik],
  [/^\/chat$/, obrazovkaChat],
  [/^\/podnety$/, obrazovkaPodnety],
  [/^\/ohlasy$/, obrazovkaOhlasy],
  [/^\/prodej$/, obrazovkaProdej],
  [/^\/navody\/novy$/, (ctx) => obrazovkaUpravNavod(ctx, null)],
  [/^\/navody\/([\w-]+)\/upravit$/, obrazovkaUpravNavod],
  [/^\/navody(?:\/([\w-]+))?$/, obrazovkaNavody],
  [/^\/kontakty$/, obrazovkaKontakty],
  [/^\/rim$/, obrazovkaRim],
  [/^\/sklad(?:\/(dily|chemie))?$/, obrazovkaSklad],
  [/^\/zarizeni$/, obrazovkaZarizeni],
  [/^\/energie(?:\/(vyuctovani|rozbor))?$/, obrazovkaEnergie],
  [/^\/naklady(?:\/(faktury|lide|spotreba|trh|promenne))?$/, obrazovkaNaklady],
  [/^\/kalendar$/, obrazovkaKalendar],
  [/^\/hledat$/, obrazovkaHledat],
  [/^\/trzby(?:\/(\d{4}-\d{1,2}|naklady|pocitadla|rozdeleni|vycetka|banka|ucet|flotily|srovnani))?$/, obrazovkaTrzby],
];

// Pátá záložka „Více“: návody, nákup a sklad, kontakty, RIM a (pro správce) správa.
// Poslední prvek: kdo záložku vidí (nahlížející jen oblasti, které mu správce vybral; tržby jen správce).
const NAV = [
  ['/', 'Dnes', 'domu', () => true],
  ['/rutina', 'Rutina', 'rutina', () => ctx.smi('rutina')],
  ['/servis', 'Servis', 'servis', () => ctx.smi('servis')],
  ['/dochazka', 'Docházka', 'dochazka', () => !ctx.nahled],
  ['/trzby', 'Tržby', 'trzby', () => ctx.smi('trzby')],
  ['/vice', 'Více', 'vice', () => true],
];
const POD_VICE = ['/vice', '/kalendar', '/navody', '/kontakty', '/rim', '/sklad', '/zarizeni', '/energie', '/naklady', '/sprava', '/upozorneni', '/zapisnik', '/chat', '/podnety', '/prodej', '/ohlasy'];
// Na počítači (široká obrazovka) je menu vlevo a části z „Více“ jsou v něm rovnou (Michal 29. 11.).
const NAV_PC = [
  ['/hledat', '🔎 Hledat', () => true],
  ['/chat', '💬 Chat s AI', () => ctx.smiChat],
  ['/zapisnik', '📝 Zápisník / upomínky', () => !ctx.nahled],
  ['/prodej', '🎟️ Prodej QR a voucherů', () => !ctx.nahled && prodejZapnuty(ctx.zaklad?.nastaveni)], ['/podnety', '💡 Podněty, nápady', () => !ctx.nahled],
  ['/ohlasy', '📸 Insta a Facebook', () => data.majitel],   // jen majitel (db/061)
  ['/kalendar', '📅 Kalendář', () => ctx.smi('kalendar')], ['/navody', '📖 Návody', () => ctx.smi('navody')],
  ['/sklad', '🛒 Nákup a sklad', () => ctx.smi('sklad')], ['/zarizeni', '🔧 Katalog zařízení', () => ctx.smi('servis') && !ctx.brigada],
  ['/energie', '💧 Voda a energie', () => ctx.smi('servis') && !ctx.brigada], ['/naklady', '💸 Náklady', () => ctx.spravce], ['/kontakty', '📇 Kontakty', () => ctx.smi('navody')],
  ['/rim', '🧪 Ředění RIMu', () => ctx.smi('rutina')], ['/upozorneni', '🔔 Upozornění', () => !ctx.nahled && !ctx.brigada],
  ['/sprava', '⚙️ Správa', () => ctx.spravce], ['/sprava/ai', '🤖 Moje AI', () => ctx.spravce],
];
// Kam nahlížející smí (podle oblasti); docházka a správa nikdy.
const OBLAST_CESTY = [
  ['/rutina', 'rutina'], ['/motohodiny', 'servis'], ['/servis', 'servis'], ['/dochazka', null], ['/sprava', null], ['/upozorneni', null], ['/zapisnik', null], ['/chat', null], ['/podnety', null], ['/prodej', null], ['/ohlasy', null],
  ['/navody', 'navody'], ['/kontakty', 'navody'], ['/rim', 'rutina'], ['/sklad', 'sklad'], ['/kalendar', 'kalendar'], ['/trzby', 'trzby'],
  ['/zarizeni', 'servis'], ['/energie', 'servis'], ['/naklady', null],
];

const ctx = {
  data,
  zaklad: null,
  get ja() { return data.ja; },
  get spravce() { return data.ja?.role === 'spravce'; },
  // Nahlížecí přístup: jen čte oblasti, které mu správce vybral (zápisy odmítne už data.js a hlavně databáze).
  get nahled() { return data.ja?.role === 'nahled'; },
  // Brigáda: úvod, docházka, rutina, zelené činnosti v servisu jen číst a nahlásit závadu.
  get brigada() { return data.ja?.role === 'brigada'; },
  // 💬 Chat s AI: správce vždy, zaměstnanec a brigádník, když jim ho správce nevypnul (Správa → Lidé, db/039).
  get smiChat() {
    const r = data.ja?.role;
    return r === 'spravce' || ((r === 'zamestnanec' || r === 'brigada') && data.ja?.ai_chat !== false);
  },
  smi(oblast) { return smiOblast(data.ja, oblast); },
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
    // Zápis, který počká v telefonu, chybou nekončí (vrací vFronte). Sem se dostane jen ten, který se neuložil nikam.
    toast(e instanceof ChybaSite ? `${e.message.split('. ')[0]}. Neuložilo se to, zkus to za chvíli znovu.` : (e.message || 'Něco se nepovedlo.'), 'chyba');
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
// Odznak na záložce Docházka (správce): kolik oprav docházky ještě nevzal na vědomí.
priZmenePoctuZmen(() => document.querySelector('.nav')?.replaceWith(navigace()));

function navigace() {
  const akt = cesta();
  return h('nav', { class: 'nav', 'aria-label': 'Hlavní nabídka' },
    h('div', { class: 'nav-vnitrek' },
      h('a', { class: 'nav-logo', href: '#/', 'aria-hidden': 'true', tabindex: '-1' },
        h('span', { class: 'logo-znak' }, 'MK'), h('span', null, 'Myčka Kralupy')),
      NAV.filter(([, , , vidi]) => vidi()).map(([c, text, ik]) => {
        const aktivni = c === '/' ? akt === '/' : c === '/vice' ? POD_VICE.some((x) => akt.startsWith(x)) : akt.startsWith(c);
        const zmen = ik === 'dochazka' && ctx.spravce ? pocetZmenDochazky() : 0;
        const odznak = ik === 'servis' && pocetHlaseni
          ? h('span', { class: 'odznak', 'aria-label': `${pocetHlaseni} hlášení od zákazníků` }, String(pocetHlaseni))
          : zmen ? h('span', { class: 'odznak', 'aria-label': `${zmen} nových oprav docházky` }, String(zmen)) : null;
        return h('a', { href: `#${c}`, class: `${aktivni ? 'aktivni' : ''}${c === '/vice' ? ' nav-vice' : ''}`, 'aria-current': aktivni ? 'page' : null },
          ikona(ik), text, odznak);
      }),
      NAV_PC.filter(([, , vidi]) => vidi()).map(([c, text]) => {
        // /sprava/ai má v menu vlastní řádek – Správa se pak nezvýrazní
        const aktivni = akt.startsWith(c) && !NAV_PC.some(([d]) => d !== c && d.startsWith(c) && akt.startsWith(d));
        return h('a', { href: `#${c}`, class: `nav-pod${aktivni ? ' aktivni' : ''}`, 'aria-current': aktivni ? 'page' : null }, text);
      })));
}

// Nahlížející vidí nahoře, že jen čte a do kdy přístup platí.
function pruhNahledu() {
  if (!ctx.nahled && !ctx.brigada) return null;
  return h('div', { class: 'nahled-pruh' }, ctx.brigada ? '🧑‍🔧 Brigáda' : '👀 Jen nahlížení',
    data.ja.platnost_do ? ` · přístup do ${datumPristupu(data.ja.platnost_do)}` : '');
}

// Telefon brigádníka čeká na schválení nebo prodloužení: každých 15 s se zeptá, jestli už může dál.
let cekaniCasovac = null;
function hlidejCekani() {
  clearInterval(cekaniCasovac);
  cekaniCasovac = setInterval(async () => {
    if (document.visibilityState !== 'visible') return;
    const stav = data.cekani?.stav;
    await data.obnovit();
    if (data.ja || !data.cekani || data.cekani.stav !== stav) { clearInterval(cekaniCasovac); ctx.zaklad = null; vykresli(); pripravOffline(); }
  }, 15000);
}

function offlinePruh() {
  const pocet = data.fronta.pocet();
  if (!data.offline && !pocet) return null;
  return h('div', { class: 'offline-pruh' },
    pocet ? `Bez signálu · ${pocet} ${pocet === 1 ? 'zápis čeká' : pocet < 5 ? 'zápisy čekají' : 'zápisů čeká'} na odeslání`
      : 'Bez signálu · zobrazuji uložená data');
}

let vykreslovani = 0;
/** vynechat: funkce, která těsně před výměnou obrazovky řekne, že se vyměnit nemá (člověk na ní něco rozdělal). */
async function vykresli(vynechat = null) {
  const moje = ++vykreslovani;
  ctx.dnes = dnesISO();
  if (!data.ja) {
    if (data.cekani) {
      koren.replaceChildren(obrazovkaCekani(ctx, data.cekani, () => vykresli()));
      hlidejCekani();
      return;
    }
    koren.replaceChildren(await obrazovkaPrihlaseni(ctx, async () => { await nactiZaklad(); vykresli(); pripravOffline(); }));
    return;
  }
  clearInterval(cekaniCasovac);
  if (!data.ja.heslo_zmeneno) {
    koren.replaceChildren(await obrazovkaHeslo(ctx, () => vykresli()));
    return;
  }
  // Dočasný přístup skončil během používání: odhlásit a na přihlášení říct proč.
  if (skoncilPristup(data.ja)) {
    if (bezHesla(data.ja)) { data.cekatNaProdlouzeni(); ctx.zaklad = null; return vykresli(); }
    const konec = datumPristupu(data.ja.platnost_do);
    await data.odhlasit();
    data.zprava = `Tvůj přístup skončil ${konec}. Jestli ho potřebuješ znovu, napiš Michalovi.`;
    ctx.zaklad = null;
    return vykresli();
  }
  let c = cesta();
  if (ctx.nahled) {
    const oblast = OBLAST_CESTY.find(([zac]) => c.startsWith(zac));
    if (oblast && !(oblast[1] && ctx.smi(oblast[1]))) c = '/';
  }
  // Brigádník: úvod, rutina, servis (bez zapisování úkonů), docházka, zápisník, prodej, podněty, chat s AI a Více.
  if (ctx.brigada && !/^\/(rutina(\/historie)?|servis(\/(?!zapsat)\w+)?|dochazka(\/[\w-]+)?|vice|hledat|zapisnik|chat|podnety|prodej)?$/.test(c)) c = '/';
  const trasa = TRASY.find(([re]) => re.test(c)) || TRASY[0];
  const shoda = c.match(trasa[0]) || [];
  try {
    if (!ctx.zaklad) await nactiZaklad();
    const obsah = await trasa[1](ctx, shoda[1]);
    if (moje !== vykreslovani || vynechat?.()) return;
    const chat = tlacitkoChatu(ctx, c);   // 💬 chat s AI z každé stránky (kdo ho má zapnutý)
    koren.classList.toggle('s-chatem', !!chat);
    koren.replaceChildren(pruhNeodeslanych(ctx) || '', offlinePruh() || '', pruhNahledu() || '', obsah, navigace(), chat || '');
    data.nastartovano?.();   // zkrácené čekání na databázi platí jen při otevírání appky
    zkontrolujHlaseni(ctx);
  } catch (e) {
    if (moje !== vykreslovani || vynechat) return;   // obnova na pozadí se nepovedla: nechat, co je vidět
    koren.replaceChildren(h('div', { class: 'obrazovka' },
      h('div', { class: 'pruh chyba' }, e instanceof ChybaSite ? 'Není signál a v telefonu zatím nic uloženého není.' : e.message),
      h('button', { class: 'tl plne', onclick: () => vykresli() }, 'Zkusit znovu')), navigace());
  }
}

async function nactiZaklad() {
  ctx.zaklad = await data.zaklad();
}

window.addEventListener('hashchange', () => { vykresli(); window.scrollTo(0, 0); });
// Plovoucí 💬 při posouvání dolů uhne, ať nezakrývá částky a tlačítka; posunutím nahoru se vrátí (23. 12. 2026).
let posledniY = 0;
window.addEventListener('scroll', () => {
  const y = Math.max(0, window.scrollY);
  if (Math.abs(y - posledniY) < 12) return;
  document.querySelector('.chat-fab')?.classList.toggle('uhnul', y > posledniY && y > 40);
  posledniY = y;
}, { passive: true });
// Hledání v celé appce: na počítači klávesa „/“ nebo Ctrl+K (⌘K), když se zrovna nepíše do pole.
document.addEventListener('keydown', (e) => {
  if (!data.ja || e.defaultPrevented || document.querySelector('.zaclona')) return;
  const piseSe = e.target.closest?.('input, textarea, select, [contenteditable]');
  const zkratka = (e.key === '/' && !piseSe && !e.ctrlKey && !e.metaKey && !e.altKey)
    || ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k');
  if (!zkratka || cesta() === '/hledat') return;
  e.preventDefault();
  ctx.prejdi('/hledat');
});
data.priZmene(() => {
  document.querySelectorAll('.offline-pruh').forEach((p) => p.remove());
  if (data.ja) koren.prepend(...[pruhNeodeslanych(ctx), offlinePruh()].filter(Boolean));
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
// Zápisník „📍 Při příchodu do práce“ (Michal 7. 12.): po ťuknutí PŘÍCHOD vyskočí, co si kdo nechal připomenout.
window.addEventListener('mycka:dochazka', (e) => { if (e.detail?.akce === 'prichod') pripominkyPoPrichodu(ctx); });

// Appka se otevřela z uložených dat, protože databáze neodpověděla včas. Jakmile odpoví, obrazovka se načte znovu sama.
// Když na ní člověk zrovna něco vyplňuje nebo už je jinde, nechá se být.
data.priDohnani?.(async () => {
  const odkud = location.hash;
  const rozdelano = () => location.hash !== odkud || Boolean(document.querySelector('.zaclona'))
    || [...koren.querySelectorAll('input, textarea, select')].some((p) => p === document.activeElement || (p.matches('textarea, input') && p.value !== p.defaultValue));
  try { ctx.zaklad = await data.zaklad(); } catch { return; }
  if (data.ja && !rozdelano()) vykresli(rozdelano);
});

(async () => {
  koren.replaceChildren(h('div', { class: 'nacitani' }, 'Načítám…'));
  await data.obnovit();
  // Stahování do telefonu až po první obrazovce, ať jí na slabém signálu nebere místo.
  vykresli().finally(() => setTimeout(pripravOffline, 4000));
  data.fronta.odesli();
})();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  // Nová verze appky: telefon ji hledá při každém návratu do appky a každých 30 minut. Jakmile se nainstaluje,
  // nahoře se ukáže „Je nová verze“ – načte se ťuknutím (sama se neobnoví, ať se neztratí rozepsaný formulář).
  navigator.serviceWorker.register('sw.js').then((reg) => {
    const zkontroluj = () => reg.update().catch(() => {});
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') zkontroluj(); });
    setInterval(zkontroluj, 30 * 60 * 1000);
  }).catch(() => {});
  let mamVerzi = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!mamVerzi) { mamVerzi = true; return; }   // první instalace: stránka už je nejnovější
    if (document.querySelector('.nova-verze')) return;
    document.body.append(h('div', { class: 'nova-verze', role: 'status' },
      h('span', null, '🔄 Je nová verze appky'),
      h('button', { class: 'tl', type: 'button', onclick: () => location.reload() }, 'Načíst')));
  });
}
