// 💬 Chat s AI přímo v appce (Michal 7. 12. 2026: „Potřebuju mít v servisní aplikaci chat s AI, abych mohl zadávat
// úkony atd.“ – „dej Gemini na maximální myšlení, co je zdarma, a naplň ji vědomostmi o aplikaci“).
// AI běží ve funkci ai-chat (Gemini zdarma, nejvyšší myšlení, celý návod k appce); nástroje jsou stejné jako konektor
// pro Grok a Clauda a zapisují jménem toho, kdo píše, se značkou 🤖 AI (chat v appce).
// Pro všechny (Michal 7. 12.: „Implementuj tu AI pro všechny. Mohlo by jim to radit, co mají dělat“): zaměstnanec
// a brigádník mají jen svoje nástroje a práva (db/039), nejvýš 30 zpráv denně; správce jim chat zapíná a vypíná
// (Správa → Lidé – „ať jim tu AI můžu vypínat a zapínat“).
// Rozhovor si pamatuje telefon (localStorage, posledních 60 zpráv); AI posílá posledních 30.
import { h, toast, potvrd } from '../ui.js';
import { hlavicka, obrazovka, pruhUkazky } from './spolecne.js';
import { castiChatu, formatCas } from '../logika.js';

const MAX_ZPRAV = 60;
const NAVRHY = {
  spravce: ['Co je dnes potřeba udělat?', 'Zapiš výměnu oleje na boxu 2', 'Které servisní úkony jsou na řadě?',
    'Jak se zapisují motohodiny?', 'Dej na nákup 2 pytle soli', 'Svítí na panelu nějaká chyba?'],
  zamestnanec: ['Co mám dnes udělat?', 'Které servisní úkony jsou na řadě?', 'Jak se mění olej v čerpadle?',
    'Zapiš výměnu oleje na boxu 2', 'Dej na nákup 2 pytle soli', 'Co zbývá z rutiny?'],
  brigada: ['Co mám dnes udělat?', 'Co zbývá z rutiny?', 'Jak se dělá denní úklid boxů?',
    'Zapiš posyp parkoviště', 'Nahlas závadu: nejde kartový terminál v boxu 3'],
};
const UVOD = {
  spravce: ' Zapíšu úkon, motohodiny, závadu, zápisník, nákup nebo docházku, poradím, co je na řadě, a řeknu, kde co v appce najdeš.',
  zamestnanec: ' Poradím, co je dnes potřeba udělat a jak (krok za krokem podle návodů), zapíšu úkon, motohodiny, závadu, '
    + 'zápisník nebo nákup a řeknu, kde co v appce najdeš.',
  brigada: ' Poradím, co je dnes potřeba udělat a jak (krok za krokem podle návodů), odškrtnu rutinu, zapíšu posyp, '
    + 'nahlásím závadu a řeknu, kde co v appce najdeš.',
};

let stav = null;            // { osoba, zpravy: [{ role: 'ja' | 'ai' | 'chyba', text, akce?, model?, kdy }], bezi, koncept, pise }
let prekresli = null;       // poslední vykreslená obrazovka chatu se tím obnoví

const klic = (osoba) => `mycka:chat:${osoba}`;
function nactiStav(ctx) {
  if (stav?.osoba === ctx.ja.id) return stav;
  let zpravy = [];
  try { zpravy = JSON.parse(localStorage.getItem(klic(ctx.ja.id)) || '[]'); } catch { zpravy = []; }
  stav = { osoba: ctx.ja.id, zpravy: Array.isArray(zpravy) ? zpravy.filter((z) => z && typeof z.text === 'string') : [], bezi: false, koncept: '', pise: false };
  return stav;
}
function ulozStav() {
  try { localStorage.setItem(klic(stav.osoba), JSON.stringify(stav.zpravy.slice(-MAX_ZPRAV))); } catch { /* plné úložiště nevadí */ }
}

/** Text AI → odstavce, seznamy, tučně a odkazy do appky (bez HTML z odpovědi). */
function textAi(ctx, text) {
  const useky = (radek) => radek.map((u) => (u.t === 'tucne' ? h('b', null, u.v)
    : u.t === 'odkaz' ? h('a', { href: u.kam, onclick: (e) => { e.preventDefault(); ctx.prejdi(u.kam.slice(1)); } }, u.v)
      : u.v));
  return castiChatu(text).map((b) => (b.typ === 'seznam'
    ? h('ul', null, b.radky.map((r) => h('li', null, ...useky(r))))
    : h('p', null, ...b.radky.flatMap((r, i) => (i ? [h('br', null), ...useky(r)] : useky(r))))));
}

function bublina(ctx, z) {
  if (z.role === 'ja') return h('div', { class: 'chat-zprava ja' }, h('div', { class: 'chat-text' }, z.text));
  if (z.role === 'chyba') return h('div', { class: 'chat-zprava chyba' }, h('div', { class: 'chat-text' }, `⚠️ ${z.text}`));
  const zapisy = (z.akce || []).filter((a) => a.zapis);
  const cteni = [...new Set((z.akce || []).filter((a) => !a.zapis).map((a) => a.nazev))];
  return h('div', { class: 'chat-zprava ai' },
    h('div', { class: 'chat-text' }, ...textAi(ctx, z.text)),
    zapisy.length ? h('div', { class: 'chat-akce' }, zapisy.map((a) => h('span', { class: `stitek ${a.ok ? 'zeleny' : 'cerveny'}`, title: a.chyba || '' },
      a.ok ? `✍️ ${a.nazev}` : `✗ ${a.nazev}: ${a.chyba || 'nepovedlo se'}`))) : null,
    cteni.length ? h('div', { class: 'chat-cetl' }, `🔎 Díval se do: ${cteni.join(', ')}`) : null,
    z.kdy ? h('div', { class: 'chat-cas' }, `${formatCas(z.kdy)}${z.model && z.model !== 'ukázka' ? ` · ${z.model}` : ''}`) : null);
}

async function poslat(ctx, text) {
  const t = String(text || '').trim();
  if (!t || stav.bezi) return;
  if (!navigator.onLine) { toast('Chat s AI potřebuje signál.', 'chyba'); return; }
  stav.zpravy.push({ role: 'ja', text: t.slice(0, 8000), kdy: new Date().toISOString() });
  stav.bezi = true;
  ulozStav();
  prekresli?.();
  oznacFab();
  try {
    const historie = stav.zpravy.filter((z) => z.role === 'ja' || z.role === 'ai').slice(-30).map(({ role, text: x }) => ({ role, text: x }));
    const v = await ctx.data.aiChat(historie);
    stav.zbyva = typeof v?.zbyva === 'number' ? v.zbyva : null;
    stav.zpravy.push({ role: 'ai', text: v?.text || 'AI neodpověděla.', akce: v?.akce || [], model: v?.model || '', kdy: new Date().toISOString() });
  } catch (e) {
    stav.zpravy.push({ role: 'chyba', text: e?.message || 'Chat teď nejde.', kdy: new Date().toISOString() });
  } finally {
    stav.bezi = false;
    ulozStav();
    prekresli?.();
    oznacFab();
  }
}

export async function obrazovkaChat(ctx) {
  if (!ctx.smiChat) { ctx.prejdi('/'); return h('div'); }
  nactiStav(ctx);
  const role = NAVRHY[ctx.ja?.role] ? ctx.ja.role : 'spravce';
  let pripojeno = true;
  let smim = true;   // správce mohl chat mezitím vypnout (ctx.ja může být starší)
  try {
    const st = await ctx.data.aiChatStav();
    pripojeno = st?.pripojeno !== false;
    smim = st?.smim !== false;
  } catch { pripojeno = true; }

  const seznam = h('div', { class: 'chat-zpravy', 'aria-live': 'polite' });
  const zbyva = h('div', { class: 'chat-cas', 'aria-live': 'polite' });
  const pole = h('textarea', {
    class: 'vstup chat-vstup', rows: 1, maxlength: 8000, enterkeyhint: 'send', 'aria-label': 'Zpráva pro AI',
    placeholder: 'Napiš, co zapsat nebo na co se zeptat…',
  });
  const odeslat = h('button', { class: 'tl chat-odeslat', type: 'submit', 'aria-label': 'Poslat' }, '➤');
  const vyska = () => { pole.style.height = 'auto'; if (pole.scrollHeight) pole.style.height = `${Math.min(pole.scrollHeight + 2, 180)}px`; };
  // Rozepsaná zpráva přežije překreslení obrazovky (třeba když se dosynchronizuje fronta).
  pole.value = stav.koncept || '';
  pole.addEventListener('input', () => { stav.koncept = pole.value; vyska(); });
  pole.addEventListener('focus', () => { stav.pise = true; });
  pole.addEventListener('blur', () => { stav.pise = false; });
  pole.addEventListener('keydown', (e) => {
    // Enter pošle (Shift+Enter = nový řádek); na telefonu pošle tlačítko ➤
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer: fine)').matches) { e.preventDefault(); formular.requestSubmit(); }
  });
  const formular = h('form', {
    class: 'chat-pole',
    onsubmit: (e) => { e.preventDefault(); const t = pole.value; pole.value = ''; stav.koncept = ''; vyska(); poslat(ctx, t); },
  }, pole, odeslat);

  const vykresliZpravy = () => {
    const zpravy = stav.zpravy;
    seznam.replaceChildren(...(zpravy.length ? zpravy.map((z) => bublina(ctx, z)) : [
      h('div', { class: 'chat-uvod' },
        h('p', null, h('b', null, `Ahoj${ctx.spravce ? '' : `, ${(ctx.ja?.jmeno || '').split(' ')[0]}`}, jsem AI v appce.`), UVOD[role], ' Data beru jen z appky.'),
        h('div', { class: 'chat-navrhy' }, NAVRHY[role].map((t) => h('button', { type: 'button', class: 'stitek', onclick: () => poslat(ctx, t) }, t))))]),
    stav.bezi ? h('div', { class: 'chat-zprava ai premysli' }, h('div', { class: 'chat-text' }, 'AI přemýšlí', h('span', { class: 'tecky' }, '…'))) : '');
    odeslat.disabled = stav.bezi || !smim;
    zbyva.textContent = !ctx.spravce && typeof stav.zbyva === 'number' && stav.zbyva <= 10
      ? (stav.zbyva > 0 ? `Dnes ještě ${stav.zbyva} ${stav.zbyva === 1 ? 'zpráva' : stav.zbyva < 5 ? 'zprávy' : 'zpráv'} pro AI.` : 'Na dnešek už AI víc zpráv nevezme – zítra zase.')
      : '';
    requestAnimationFrame(() => { seznam.lastElementChild?.scrollIntoView({ block: 'end', behavior: 'smooth' }); });
  };
  prekresli = () => { if (seznam.isConnected) vykresliZpravy(); };
  vykresliZpravy();
  requestAnimationFrame(() => { vyska(); if (stav.pise) pole.focus(); });

  const novy = h('button', {
    class: 'tl svetle', type: 'button',
    onclick: async () => {
      if (!stav.zpravy.length || stav.bezi) return;
      if (!await potvrd('Nový rozhovor?', 'Dosavadní zprávy z chatu se smažou (co AI zapsala do appky, zůstane).', { ano: 'Nový rozhovor' })) return;
      stav.zpravy = [];
      ulozStav();
      vykresliZpravy();
    },
  }, '🗑️ Nový rozhovor');

  return h('div', null,
    hlavicka(ctx, '💬 Chat s AI', { zpet: history.length > 1 ? true : '/', pod: 'Gemini · zapisuje tvým jménem' }),
    obrazovka(
      pruhUkazky(ctx),
      !smim ? h('section', { class: 'karta' },
        h('h2', null, '💬 Chat ti správce vypnul'),
        h('p', { class: 'popis' }, 'Když ho chceš zpátky, řekni Michalovi.'))
        : pripojeno ? null : ctx.spravce ? h('section', { class: 'karta' },
          h('h2', null, '🔌 Chat ještě není připojený'),
          h('p', { class: 'popis' }, 'Stačí jednou vložit klíč Gemini zdarma – v Moje AI je návod, zabere to dvě minuty.'),
          h('a', { class: 'tl plne', href: '#/sprava/ai' }, 'Připojit v Moje AI'))
          : h('section', { class: 'karta' },
            h('h2', null, '🔌 Chat ještě není připojený'),
            h('p', { class: 'popis' }, 'Připojit ho musí Michal – řekni mu.')),
      h('section', { class: 'chat' }, seznam, formular, zbyva,
        h('div', { class: 'chat-pata' },
          h('span', { class: 'popis' }, ctx.spravce ? 'Zápisy mají značku 🤖 AI a jsou vidět v Moje AI.'
            : 'AI zapisuje tvým jménem se značkou 🤖 AI. Správce vidí, co se v chatu zapsalo, ne celý rozhovor.'),
          novy))));
}

/**
 * Spouštění chatu z každé stránky (Michal 7. 12.: „udělej mi spouštění na homepage … nebo by mohlo být na každé stránce
 * spíš“): plovoucí tlačítko 💬 vpravo dole pro každého, kdo má chat zapnutý, ne na samotném chatu. Když AI zrovna
 * přemýšlí, tečka pulzuje.
 */
export function tlacitkoChatu(ctx, cesta) {
  if (!ctx.smiChat || cesta === '/chat') return null;
  if (stav?.osoba && stav.osoba !== ctx.ja?.id) stav = null;
  return h('a', { class: `chat-fab${stav?.bezi ? ' bezi' : ''}`, href: '#/chat', 'aria-label': 'Chat s AI', title: 'Chat s AI' }, '💬');
}
const oznacFab = () => document.querySelector('.chat-fab')?.classList.toggle('bezi', !!stav?.bezi);
