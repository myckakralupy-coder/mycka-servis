// 🤖 AI (Michal 6. 12. 2026): „Potřebuju, aby appku mohla ovládat AI, která do appky bude přistupovat zvenku …
// a rád bych měl přístup do své AI přímo z aplikace, ale bez placené API.“ Zatím Grok a Claude z jiného účtu.
//
// Jak to funguje: AI (Grok, Claude) má v sobě konektor – tajný odkaz na funkci ai v Supabase (db/034, supabase/functions/ai).
// Každá AI má svůj přístup (jde zvlášť zrušit), jedná jménem správce, který ho vytvořil, a zápisy nesou značku 🤖 AI.
// Tlačítka „Zeptat se“ jen otevřou Grok nebo Claude s předvyplněnou otázkou – běží to v Michalově předplatném, žádné API.
import { h, panel, toast, potvrd } from '../ui.js';
import { formatCas, formatDatum, dnesISO } from '../logika.js';

const SUPABASE = globalThis.MYCKA_CONFIG?.supabaseUrl || 'https://mylyuujwzcvfsenkhmal.supabase.co';
export const ADRESA_AI = `${SUPABASE}/functions/v1/ai`;
export const NAVOD_AI = 'https://myckakralupy-coder.github.io/mycka-servis/ai/navod.md';
const CAS = (ts) => (ts ? `${formatDatum(dnesISO(new Date(ts)))} ${formatCas(ts)}` : '');

// Otázka do AI: konektor se jmenuje „Myčka Kralupy“; AI ho použije, když se ho otázka týká.
export function odkazNaAi(kam, otazka = '') {
  const text = otazka.trim() ? `${otazka.trim()}\n\n(Použij konektor Myčka Kralupy.)` : '';
  if (kam === 'grok') return text ? `https://grok.com/?q=${encodeURIComponent(text)}` : 'https://grok.com/';
  return text ? `https://claude.ai/new?q=${encodeURIComponent(text)}` : 'https://claude.ai/new';
}

// Pokyny, které si Michal vloží do AI (vlastní instrukce / projekt) – stručně, zbytek je v návodu (nástroj navod).
export const POKYNY_PRO_AI = `Mám servisní appku myčky aut (Myčka Kralupy) a k ní konektor „Myčka Kralupy“.
Když se ptám na myčku (závady, úkoly, servis, motohodiny, docházku, rutinu, posyp, zápisník, nákupy, sklad, kontakty, tržby, panel myčky), použij konektor.
Začni nástrojem prehled; když si nevíš rady, zavolej nástroj navod (úplný návod: ${NAVOD_AI}).
Než něco do appky zapíšeš, řekni mi přesně co a počkej na moje ano – kromě případů, kdy jsem ti to zadal přesně takhle.
Čísla, jména a stavy ber jen z konektoru, nic si nedomýšlej. Odpovídej česky a stručně.`;

const kopirovat = async (text, hlaska) => {
  try { await navigator.clipboard.writeText(text); toast(hlaska); } catch { toast('Zkopíruj to ručně (podrž prst na textu).', 'chyba'); }
};

/** Karta „Zeptat se AI“ – otevře Grok nebo Claude s otázkou. */
export function kartaZeptatSe() {
  const pole = h('textarea', {
    class: 'vstup', rows: '3', placeholder: 'Na co se zeptat nebo co zapsat – třeba „Co je dnes potřeba udělat?“',
    'aria-label': 'Otázka pro AI', style: { width: '100%' },
  });
  const otevri = (kam) => {
    window.open(odkazNaAi(kam, pole.value), '_blank', 'noopener');
    pole.value = '';
  };
  return h('section', { class: 'karta' },
    h('h2', null, '💬 Zeptat se AI'),
    h('p', { class: 'popis', style: { marginBottom: '10px' } },
      'Otevře tvůj Grok nebo Claude (v telefonu jejich appku, když ji máš) s otázkou. Běží to v tvém předplatném – žádné placené API. '
      + 'Appku AI uvidí, když má konektor Myčka Kralupy (níž).'),
    pole,
    h('div', { class: 'tlacitka', style: { marginTop: '8px' } },
      h('button', { class: 'tl plne', type: 'button', onclick: () => otevri('grok') }, 'Zeptat se Groku'),
      h('button', { class: 'tl plne', type: 'button', onclick: () => otevri('claude') }, 'Zeptat se Clauda')),
    h('div', { class: 'ai-rychle' },
      ['Co je dnes potřeba udělat?', 'Které servisní úkony jsou na řadě?', 'Kolik hodin kdo odpracoval tento měsíc?', 'Svítí na panelu nějaká chyba?']
        .map((t) => h('button', { type: 'button', class: 'stitek', onclick: () => { pole.value = t; pole.focus(); } }, t))));
}

function ukazOdkaz(nazev, klic) {
  const adresa = `${ADRESA_AI}/${klic}`;
  return panel({
    titulek: `🔗 Odkaz pro ${nazev}`,
    podtitulek: 'Ukáže se jen teď. Je to jako heslo – kdo ho má, ovládá appku tvým jménem. Nikomu ho neposílej.',
    obsah: (zavrit) => h('div', null,
      h('div', { class: 'kod-bota' }, adresa),
      h('button', { class: 'tl svetle plne', type: 'button', style: { margin: '8px 0 14px' }, onclick: () => kopirovat(adresa, 'Odkaz je zkopírovaný') },
        '📋 Kopírovat odkaz'),
      navodPripojeni(),
      h('button', { class: 'tl plne velke', type: 'button', onclick: () => zavrit(true) }, 'Hotovo')),
  });
}

function navodPripojeni() {
  return h('div', { class: 'ai-pripojeni' },
    h('b', null, 'Grok'),
    h('ol', { class: 'web-kroky' },
      h('li', null, 'Otevři ', h('a', { href: 'https://grok.com/connectors', target: '_blank', rel: 'noopener' }, 'grok.com/connectors ↗'), ' (na webu).'),
      h('li', null, 'New Connector → Custom, název ', h('b', null, 'Myčka Kralupy'), ', do adresy (URL) vlož odkaz, ulož.'),
      h('li', null, 'V chatu Groku pak konektor zapni (ikona konektorů pod polem pro zprávu).')),
    h('b', null, 'Claude (jiný účet)'),
    h('ol', { class: 'web-kroky' },
      h('li', null, 'Přihlas se do toho účtu na ', h('a', { href: 'https://claude.ai/settings/connectors', target: '_blank', rel: 'noopener' }, 'claude.ai → Nastavení → Konektory ↗'), '.'),
      h('li', null, 'Přidat vlastní konektor, název ', h('b', null, 'Myčka Kralupy'), ', adresa = odkaz, bez OAuth, přidat.'),
      h('li', null, 'V chatu ho zapni (tlačítko + nebo konektory pod polem pro zprávu). Funguje pak i v appce Claude v telefonu.')),
    h('p', { class: 'popis' }, 'Každá AI (i každý účet) má mít svůj odkaz – když jeden zrušíš, ostatní fungují dál. Přepínání účtů nevadí.'));
}

/**
 * 💬 Chat s AI v appce (Michal 7. 12.): připojení klíče Gemini zdarma. Klíč odejde rovnou funkci ai-chat, ta ho ověří
 * u Googlu a uloží do Supabase Vault – appka ho zpátky nikdy nedostane (vidí jen „připojeno“).
 */
function kartaChatu(ctx) {
  const stavChatu = h('div', { class: 'web-stav pruh info' }, '⏳ Zjišťuji, jestli je chat připojený…');
  const pole = h('input', {
    class: 'vstup', type: 'password', autocomplete: 'off', spellcheck: 'false', style: { width: '100%', display: 'block' },
    placeholder: 'Sem vlož klíč Gemini', 'aria-label': 'Klíč Gemini',
  });
  const pripojit = h('button', { class: 'tl zelene plne', type: 'button' }, '🔌 Připojit chat');
  const odpojit = h('button', { class: 'tl svetle', type: 'button', hidden: true }, 'Odpojit chat');
  const nacti = async () => {
    try {
      const s = await ctx.data.aiChatStav();
      if (s?.ukazka) { stavChatu.className = 'web-stav pruh info'; stavChatu.textContent = 'V ukázce se klíč nevkládá – chat jen předvádí, jak vypadá.'; return; }
      stavChatu.className = `web-stav pruh ${s?.pripojeno ? 'ok' : 'varovani'}`;
      stavChatu.textContent = s?.pripojeno ? `✅ Chat je připojený${s.zmeneno ? ` (klíč vložen ${CAS(s.zmeneno)})` : ''}.` : 'Chat zatím není připojený – vlož klíč podle návodu níž.';
      odpojit.hidden = !s?.pripojeno;
      pripojit.textContent = s?.pripojeno ? '🔌 Vyměnit klíč' : '🔌 Připojit chat';
    } catch (e) {
      const neni = /ai_gemini_stav|function|schema cache|404/i.test(String(e?.message || e));
      stavChatu.className = 'web-stav pruh varovani';
      stavChatu.textContent = neni ? 'Chat se zapne po aktualizaci databáze (čeká na potvrzení).' : 'Stav chatu teď nejde načíst (možná chybí signál).';
    }
  };
  pripojit.onclick = async () => {
    const k = pole.value.trim();
    if (!k) { toast('Vlož klíč Gemini (zkopíruj ho z Google AI Studio).', 'chyba'); pole.focus(); return; }
    pripojit.disabled = true;
    try {
      const r = await ctx.data.aiChatKlic(k);
      pole.value = '';
      toast(`Chat je připojený${r?.modely?.length ? ` – ${r.modely[0]}` : ''}`);
      nacti();
    } catch (e) { ctx.chyba(e); }
    pripojit.disabled = false;
  };
  odpojit.onclick = async () => {
    if (!await potvrd('Odpojit chat s AI?', 'Klíč Gemini se smaže. Chat pak nepůjde, dokud nevložíš nový.', { ano: 'Odpojit', nebezpecne: true })) return;
    try { await ctx.data.aiChatOdpojit(); toast('Chat je odpojený'); nacti(); } catch (e) { ctx.chyba(e); }
  };
  nacti();
  return h('section', { class: 'karta' },
    h('h2', null, '💬 Chat s AI v appce'),
    h('p', { class: 'popis', style: { marginBottom: '10px' } },
      'Chat přímo v appce (Více → Chat s AI): zapíše úkon, motohodiny, závadu, zápisník, nákup nebo docházku a poradí, kde co je. '
      + 'Běží na Gemini od Googlu zdarma, s nejvyšším myšlením, které je zdarma.'),
    stavChatu,
    h('a', { class: 'tl plne', href: '#/chat', style: { margin: '10px 0' } }, '💬 Otevřít chat'),
    h('details', { class: 'bot-navod' }, h('summary', null, 'Jak chat připojit (jednou, zdarma)'),
      h('ol', { class: 'web-kroky' },
        h('li', null, 'Otevři ', h('a', { href: 'https://aistudio.google.com/apikey', target: '_blank', rel: 'noopener' }, 'aistudio.google.com/apikey ↗'),
          ' a přihlas se svým Google účtem.'),
        h('li', null, 'Ťukni na ', h('b', null, 'Create API key'), ' (Vytvořit klíč API). Je zdarma, karta není potřeba.'),
        h('li', null, 'Klíč zkopíruj, vlož ho sem a ťukni na Připojit chat. Appka ho ověří a uloží bezpečně na server – zpátky ho už nikdo neuvidí.')),
      h('p', { class: 'popis' }, 'Gemini zdarma má denní limit; když dojde, chat sám zkusí jiný model zdarma, nebo řekne, ať to zkusíš za chvíli. '
        + 'Google smí zprávy z bezplatného klíče použít ke zlepšování svých služeb – do chatu nepiš hesla ani čísla karet.')),
    h('div', { class: 'label', style: { marginTop: '12px' } }, 'Klíč Gemini'),
    pole,
    h('div', { class: 'tlacitka', style: { marginTop: '8px' } }, pripojit, odpojit));
}

/** Správa → 🤖 AI: přístupy pro AI, pokyny a návod, co AI dělala. */
export function obrazovkaAiObsah(ctx) {
  const seznam = h('div', { class: 'ai-pristupy' }, h('p', { class: 'popis' }, '⏳ Načítám přístupy…'));
  const zaznam = h('div', { class: 'ai-zaznam' });
  const nazev = h('input', { class: 'vstup', type: 'text', maxlength: '40', style: { width: '100%', display: 'block' }, placeholder: 'Pro koho – třeba Grok nebo Claude (druhý účet)', 'aria-label': 'Název přístupu' });
  const vytvorit = h('button', { class: 'tl zelene plne', type: 'button' }, '🔑 Vytvořit odkaz pro AI');

  const nacti = async () => {
    try {
      const s = await ctx.data.aiPristupy();
      if (s?.ukazka) {
        seznam.replaceChildren(h('div', { class: 'web-stav pruh info' }, 'V ukázce se přístupy pro AI nevytvářejí.'));
        return;
      }
      const platne = (s?.pristupy || []).filter((p) => !p.zruseno);
      const zrusene = (s?.pristupy || []).filter((p) => p.zruseno).slice(0, 5);
      seznam.replaceChildren(...[
        platne.length ? null : h('div', { class: 'web-stav pruh varovani' }, 'Zatím žádná AI nemá přístup. Vytvoř odkaz níž a vlož ho do Groku nebo Clauda.'),
        ...platne.map((p) => h('div', { class: 'ai-pristup' },
          h('div', null,
            h('b', null, `🤖 ${p.nazev}`),
            h('div', { class: 'popis' }, `Vytvořen ${CAS(p.vytvoreno)} · ${p.pouzito ? `naposledy ${CAS(p.pouzito)} (${p.pouziti}×)` : 'zatím nepoužitý'}`),
            h('div', { class: 'popis', style: { fontFamily: 'monospace' } }, `…/ai/${p.zacatek}…`)),
          h('button', {
            class: 'tl svetle', type: 'button',
            onclick: async () => {
              if (!await potvrd(`Zrušit přístup ${p.nazev}?`, 'AI s tímhle odkazem pak do appky nesmí. Nový odkaz jde kdykoli vytvořit.', { ano: 'Zrušit přístup', nebezpecne: true })) return;
              try { await ctx.data.aiPristupZrusit(p.id); toast('Přístup je zrušený'); nacti(); } catch (e) { ctx.chyba(e); }
            },
          }, 'Zrušit'))),
        zrusene.length ? h('details', { class: 'bot-navod' }, h('summary', null, `Zrušené (${zrusene.length})`),
          ...zrusene.map((p) => h('p', { class: 'popis' }, `${p.nazev} – zrušen ${CAS(p.zruseno)}`))) : null].filter(Boolean));
      zaznam.replaceChildren(...(s?.zaznam?.length ? [
        h('details', { class: 'bot-navod' }, h('summary', null, `Co AI dělala (posledních ${s.zaznam.length})`),
          h('ul', { class: 'ai-log' }, ...s.zaznam.map((z) => h('li', { class: z.ok ? '' : 'chyba' },
            `${CAS(z.kdy)} · ${z.pristup || '?'} · ${z.nastroj}${z.ok ? '' : ` – ${z.chyba || 'chyba'}`}`))))] : []));
    } catch (e) {
      const neni = /ai_pristupy|function|schema cache|404/i.test(String(e?.message || e));
      seznam.replaceChildren(h('div', { class: 'web-stav pruh varovani' },
        neni ? 'Přístupy pro AI se zapnou po aktualizaci databáze (čeká na potvrzení).' : 'Přístupy teď nejde načíst (možná chybí signál).'));
    }
  };
  vytvorit.onclick = async () => {
    const n = nazev.value.trim();
    if (!n) { toast('Napiš, pro kterou AI odkaz je (třeba Grok).', 'chyba'); nazev.focus(); return; }
    vytvorit.disabled = true;
    try {
      const r = await ctx.data.aiPristupNovy(n);
      nazev.value = '';
      await ukazOdkaz(r.nazev, r.klic);
      nacti();
    } catch (e) { ctx.chyba(e); }
    vytvorit.disabled = false;
  };
  nacti();

  return h('div', null,
    kartaChatu(ctx),
    kartaZeptatSe(),
    h('section', { class: 'karta' },
      h('h2', null, '🔗 Konektor – AI ovládá appku'),
      h('p', { class: 'popis', style: { marginBottom: '10px' } },
        'Grok nebo Claude s konektorem čte přehled, docházku, závady, servis, rutinu, zápisník, nákupy, sklad, kontakty i tržby '
        + 'a zapisuje závady a úkoly, servisní úkony, motohodiny, zápisník, nákupy, docházku (s důvodem), rutinu a posyp a pustí robota panelu. '
        + 'Mazat, vyplácet ani měnit lidi a nastavení nesmí. Jedná tvým jménem, zápisy mají značku 🤖 AI a každé volání je níž v záznamu.'),
      seznam,
      h('div', { class: 'label', style: { marginTop: '12px' } }, 'Nový odkaz'),
      nazev,
      h('div', { class: 'tlacitka', style: { marginTop: '8px' } }, vytvorit),
      h('details', { class: 'bot-navod' }, h('summary', null, 'Jak odkaz vložit do Groku a Clauda'), navodPripojeni()),
      zaznam),
    h('section', { class: 'karta' },
      h('h2', null, '📖 Návod a pokyny pro AI'),
      h('p', { class: 'popis', style: { marginBottom: '10px' } },
        'Úplný návod (co kde je, pojmy, postupy) má AI v konektoru – nástroj „navod“. Je i na adrese níž, třeba pro jiného agenta. '
        + 'Pokyny vlož do vlastních instrukcí AI (Grok: Nastavení → Přizpůsobit; Claude: Nastavení → Profil, nebo do projektu).'),
      h('div', { class: 'odkaz-zadosti' }, NAVOD_AI),
      h('div', { class: 'tlacitka', style: { margin: '8px 0 12px' } },
        h('a', { class: 'tl svetle', href: NAVOD_AI, target: '_blank', rel: 'noopener' }, 'Otevřít návod ↗'),
        h('button', { class: 'tl svetle', type: 'button', onclick: () => kopirovat(NAVOD_AI, 'Adresa návodu je zkopírovaná') }, '📋 Adresa návodu')),
      h('pre', { class: 'bot-priklad ai-pokyny' }, POKYNY_PRO_AI),
      h('button', { class: 'tl svetle plne', type: 'button', onclick: () => kopirovat(POKYNY_PRO_AI, 'Pokyny jsou zkopírované') }, '📋 Kopírovat pokyny')));
}
