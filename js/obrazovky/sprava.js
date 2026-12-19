// Správa (jen správce): lidé a jejich účty, sazby, nastavení.
import { h, panel, toast, vyber, potvrd, nahrad } from '../ui.js';
import {
  formatKc, NAROCNOSTI, narocnost, formatCas, formatDatum, OBLASTI, PLATNOSTI, PLATNOSTI_BRIGADY, platnostDo, skoncilPristup, datumPristupu,
  dnesISO, bezHesla, prodlouzit, PRODLOUZENI, volbaProDen, konecPristupu, okamzikVPraze, jeNocniKlid,
  pravidlaOdectu, pretazeniZapnuto,
} from '../logika.js';
import { sazbaDoHistorie } from '../lide.js';
import { hlavicka, obrazovka, pruhUkazky, teckaNarocnosti } from './spolecne.js';
import { zkontrolujHlaseni } from './hlaseni.js';
import { zapomenHlaskyPosypu } from './posyp.js';
import { obrazovkaAiObsah } from './ai.js';
import { kartaPripojovani } from './pripojovani.js';

export async function obrazovkaSprava(ctx, zalozka = 'lide') {
  if (!ctx.spravce) { ctx.prejdi('/'); return h('div'); }
  const obsah = zalozka === 'nastaveni' ? nastaveni(ctx) : zalozka === 'ai' ? obrazovkaAiObsah(ctx) : await lide(ctx);
  return h('div', null,
    hlavicka(ctx, 'Správa'),
    obrazovka(
      pruhUkazky(ctx),
      h('nav', { class: 'zalozky' }, [['lide', 'Lidé'], ['nastaveni', 'Nastavení'], ['ai', '🤖 AI']].map(([z, t]) =>
        h('a', { href: `#/sprava/${z}`, class: z === zalozka ? 'aktivni' : '' }, t))),
      tlacitkoSpravyKlubu(ctx),
      obsah));
}

// Správa webu a aplikace Myčka Klub (členové, kupóny, dárky, akce, web) běží na serveru webu (Michal 30. 11.).
export const SPRAVA_KLUBU = 'https://api.myckakralupy.cz/admin#klub';
// Přihlášení do ní účtem z appky (Michal 30. 11.: „propoj administraci s mým účtem“): appka pošle POSTem svůj token,
// server webu ho ověří u Supabase a správce pustí bez hesla. Bez Supabase (ukázka) zůstane obyčejný odkaz s heslem.
export const SSO_SPRAVY = 'https://api.myckakralupy.cz/admin/sso';
export function otevriSpravuKlubu(ctx, e, next = '/admin#klub') {
  const cil = `https://api.myckakralupy.cz${next}`;
  const d = ctx.data;
  if (!d.tokenProWeb) return; // ukázka: odkaz se otevře normálně
  e.preventDefault();
  const odeslat = (token, cil) => {
    const f = document.createElement('form');
    f.method = 'POST';
    f.action = SSO_SPRAVY;
    f.target = cil;
    f.rel = 'noopener';
    f.style.display = 'none';
    for (const [name, value] of [['token', token], ['next', next]]) {
      const i = document.createElement('input');
      i.type = 'hidden';
      i.name = name;
      i.value = value;
      f.appendChild(i);
    }
    document.body.appendChild(f);
    f.submit();
    f.remove();
  };
  const hned = d.tokenHned();
  if (hned) return odeslat(hned, '_blank');
  // token se musí obnovit: okno otevřít hned (ještě v rámci klepnutí), formulář pak pošle do něj
  const okno = window.open('', 'sprava-klubu');
  d.tokenProWeb()
    .then((t) => {
      if (!t) throw new Error('bez přihlášení');
      odeslat(t, okno ? 'sprava-klubu' : '_self');
    })
    .catch(() => {
      if (okno) okno.location.href = cil;
      else window.open(cil, '_blank', 'noopener');
    });
}
export function tlacitkoSpravyKlubu(ctx) {
  return h('a', { class: 'tl svetle velke plne sprava-klubu', href: SPRAVA_KLUBU, target: '_blank', rel: 'noopener', onclick: (e) => otevriSpravuKlubu(ctx, e) },
    '🎁 Správa Myčka Klubu a webu ↗');
}

const nazevOblasti = (id) => OBLASTI.find(([o]) => o === id)?.[1].replace(/^\S+\s/, '').toLowerCase() || id;

async function lide(ctx) {
  const [sazby, zadosti] = await Promise.all([ctx.data.sazby(), ctx.data.zadosti().catch(() => [])]);
  const radekSazby = (id) => sazby.find((s) => s.osoba_id === id) || null;
  const sazba = (id) => radekSazby(id)?.sazba_kc_h ?? null;
  return h('div', null,
    kartaZadosti(ctx, zadosti),
    h('section', { class: 'karta' }, h('ul', { class: 'seznam' }, ctx.zaklad.osoby.map((o) => h('li', null,
      h('button', { class: 'radek radek-tl', onclick: () => upravit(ctx, o, radekSazby(o.id)) },
        h('div', { class: 'hlavni' },
          h('div', { class: 'nazev' }, o.jmeno),
          h('div', { class: 'vedlejsi' }, o.email || '📱 bez hesla – jen jeho telefon'),
          o.role === 'nahled' ? h('div', { class: 'vedlejsi' }, `Vidí: ${(o.oblasti || []).map(nazevOblasti).join(', ') || 'nic'}`) : null),
        h('div', { class: 'stitky', style: { justifyContent: 'flex-end' } },
          !o.aktivni ? h('span', { class: 'stitek' }, 'neaktivní') : null,
          o.ai_chat === false && (o.role === 'zamestnanec' || o.role === 'brigada') ? h('span', { class: 'stitek', title: 'Chat s AI vypnutý' }, '💬 vypnutý') : null,
          skoncilPristup(o) ? h('span', { class: 'stitek cerveny' }, 'přístup skončil')
            : o.platnost_do && o.role !== 'spravce' ? h('span', { class: 'stitek' }, `do ${datumPristupu(o.platnost_do)}`) : null,
          o.role === 'spravce' ? h('span', { class: 'stitek modry' }, 'správce')
            : o.role === 'nahled' ? h('span', { class: 'stitek' }, '👀 nahlížení')
            : o.role === 'brigada' ? h('span', { class: 'stitek' }, '🧑‍🔧 brigáda')
            : h('span', { class: 'stitek stitek-narocnost', title: 'Jaké servisní úkony smí dělat' },
              teckaNarocnosti(narocnost(o.opravneni).id), narocnost(o.opravneni).opravneni.toLowerCase()),
          sazba(o.id) != null ? h('span', { class: 'stitek' }, `${formatKc(sazba(o.id))}/h`) : null,
          sazba(o.id) != null ? h('span', { class: 'stitek' }, radekSazby(o.id).vyplata === 'mesic' ? 'měsíčně' : 'týdně') : null)))))),
    h('button', { class: 'tl plne velke', onclick: () => pridat(ctx) }, '+ Přidat člověka'),
    h('p', { class: 'tlumene', style: { fontSize: '.9rem', textAlign: 'center' } },
      'Nový člověk dostane dočasné heslo. Při prvním přihlášení si nastaví vlastní, takže za něj nikdo jiný zapisovat nemůže.'),
    kartaOdkazu());
}

// ---------- Žádosti o přístup (univerzální tlačítko „Požádat o přístup“, Michal 30. 11.) ----------
function kartaZadosti(ctx, zadosti) {
  if (!zadosti.length) return null;
  const kdy = (ts) => `${formatDatum(dnesISO(new Date(ts)))} v ${formatCas(ts)}`;
  return h('section', { class: 'karta zadosti' },
    h('h2', null, '🙋 Žádosti o přístup', h('span', { class: 'stitek cerveny' }, String(zadosti.length))),
    h('ul', { class: 'seznam' }, zadosti.map((z) => h('li', null,
      h('div', { class: 'hlavni' },
        h('div', { class: 'nazev' }, z.jmeno, z.typ === 'brigada' ? h('span', { class: 'stitek', style: { marginLeft: '8px' } }, '🧑‍🔧 brigáda') : null),
        h('div', { class: 'vedlejsi' }, `${z.email || '📱 bez hesla – jen jeho telefon'} · ${kdy(z.vytvoreno)}`),
        z.kod ? h('div', { class: 'vedlejsi' }, 'Kód: ', h('span', { class: 'kod' }, z.kod)) : null,
        z.do_kdy ? h('div', { class: 'vedlejsi' }, `🗓 Na brigádě do ${konecPristupu(okamzikVPraze(z.do_kdy, '12:00'))}`) : null,
        z.poznamka ? h('div', { class: 'vedlejsi' }, `„${z.poznamka}“`) : null),
      h('div', { class: 'tlacitka', style: { marginTop: '8px' } },
        h('button', { class: 'tl svetle', type: 'button', onclick: () => zamitnout(ctx, z) }, 'Zamítnout'),
        h('button', { class: 'tl', type: 'button', onclick: () => schvalit(ctx, z) }, 'Schválit…'))))));
}

const CO_BRIGADA = 'Brigádník vidí úvod, svou docházku (Příchod/Odchod), Denní rutinu (i odškrtává) a zelené činnosti v servisu. '
  + 'V servisu nic nemění, smí jen nahlásit závadu.';

async function schvalit(ctx, z) {
  const brigada = z.typ === 'brigada';
  // Brigádník v žádosti napsal, jak dlouho tam bude: schválení se tím předvyplní (jde změnit).
  const chceDo = brigada && z.do_kdy && z.do_kdy >= dnesISO() ? okamzikVPraze(z.do_kdy, '23:59') : null;
  const prava = brigada
    ? formularPrav({ role: 'brigada', vychoziPlatnost: 'tyden', platnost_do: chceDo }, [['brigada', '🧑‍🔧 Brigáda']], PLATNOSTI_BRIGADY)
    : formularPrav({ role: 'nahled', vychoziPlatnost: 'tyden' },
      [['nahled', '👀 Jen nahlížení'], ['brigada', '🧑‍🔧 Brigáda'], ['zamestnanec', 'Zaměstnanec']]);
  const chyba = h('div', { class: 'chyba-text', role: 'alert' });
  const vysledek = await panel({
    titulek: `Schválit: ${z.jmeno}`,
    podtitulek: z.email,
    obsah: (zavrit) => h('div', null,
      z.poznamka ? h('div', { class: 'pruh info' }, `„${z.poznamka}“`) : null,
      brigada ? h('p', { class: 'tlumene', style: { margin: '0 0 12px', fontSize: '.92rem' } }, CO_BRIGADA) : null,
      chceDo ? h('div', { class: 'pruh info' }, `🗓 Chce být na brigádě do ${konecPristupu(chceDo)}.`) : null,
      prava.uzel,
      z.kod ? h('div', { class: 'pruh varovani' }, h('div', null, 'Ověř si u žadatele kód ', h('b', { class: 'kod' }, z.kod),
        brigada ? ' – musí ho vidět na svém telefonu.' : ' – e-mail appka neověřuje.'))
        : h('div', { class: 'pruh varovani' }, 'E-mail appka neověřuje – schval jen žádost, o které víš, od koho je.'),
      chyba,
      h('button', {
        class: 'tl plne velke', type: 'button',
        onclick: () => { const p = prava.hodnoty(); if (p.chyba) { chyba.textContent = p.chyba; return; } zavrit(p); },
      }, 'Schválit přístup')),
  });
  if (!vysledek) return;
  try {
    await ctx.data.schvalitZadost(z.id, vysledek);
    toast(`${z.jmeno} má přístup`);
    ctx.zaklad = null;
    ctx.obnov();
  } catch (e) { ctx.chyba(e); }
}

async function zamitnout(ctx, z) {
  if (!await potvrd('Zamítnout žádost?', `${z.jmeno} (${z.email}) se do appky nedostane a žádost zmizí.`, { ano: 'Zamítnout', nebezpecne: true })) return;
  try {
    await ctx.data.zamitnoutZadost(z.id);
    toast('Žádost je zamítnutá');
    ctx.obnov();
  } catch (e) { ctx.chyba(e); }
}

// Univerzální odkaz: kdo ho dostane, vyplní jméno, e-mail a heslo a žádost se ukáže nahoře v Lidech.
function kartaOdkazu() {
  const odkaz = `${location.href.split('#')[0]}#/zadost`;
  return h('section', { class: 'karta', style: { marginTop: '14px' } },
    h('h2', null, '🔗 Odkaz pro nové lidi'),
    h('p', { class: 'popis' }, 'Pošli ho komukoli, kdo má dostat přístup – zaměstnanci, technikovi, spolumajiteli. '
      + 'Požádá si sám a ty mu při schválení vybereš, co uvidí a do kdy.'),
    h('div', { class: 'odkaz-zadosti' }, odkaz),
    h('div', { class: 'tlacitka', style: { marginTop: '10px' } },
      navigator.share ? h('button', {
        class: 'tl svetle', type: 'button',
        onclick: () => navigator.share({ title: 'Myčka Kralupy', text: 'Požádej o přístup do appky myčky:', url: odkaz }).catch(() => {}),
      }, '📤 Poslat') : null,
      h('button', {
        class: 'tl svetle', type: 'button',
        onclick: async () => {
          try { await navigator.clipboard.writeText(odkaz); toast('Odkaz je zkopírovaný'); } catch { toast('Odkaz zkopíruj ručně.', 'chyba'); }
        },
      }, '📋 Kopírovat')));
}

/**
 * Role, oblasti (nahlížející), oprávnění na servis (zaměstnanec) a platnost – při schválení žádosti i při úpravě člověka.
 * hodnoty() vrací { role, oblasti, opravneni, platnost_do } nebo { chyba }.
 */
function formularPrav({ role = 'nahled', oblasti = [], opravneni = 'zelena', platnost_do = null, vychoziPlatnost = 'bez' }, moznostiRole,
  platnosti = PLATNOSTI) {
  const volbaRole = vyber(moznostiRole, { vybrane: [role], jednaJedina: true });
  const volbaOblasti = vyber(OBLASTI, { vybrane: oblasti });
  const volbaOpravneni = vyber(NAROCNOSTI.map((n) => [n.id, `${n.emoji} ${n.opravneni}`]), { vybrane: [narocnost(opravneni).id], jednaJedina: true });
  const volbaPlatnosti = vyber(platnosti, {
    vybrane: [platnost_do ? volbaProDen(dnesISO(new Date(platnost_do)), platnosti) : vychoziPlatnost], jednaJedina: true,
  });
  const datum = h('input', {
    class: 'vstup', type: 'date', min: dnesISO(), value: platnost_do ? dnesISO(new Date(platnost_do)) : '',
    'aria-label': 'Přístup platí do', style: { marginTop: '8px' },
  });
  const poleOblasti = h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Co uvidí (jen čte, nic nezapíše)'), volbaOblasti.uzel);
  const poleOpravneni = h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Servisní úkony – co smí dělat'), volbaOpravneni.uzel,
    h('div', { class: 'tlumene', style: { fontSize: '.85rem', marginTop: '6px' } },
      '🟢 zvládne každý · 🟠 po zaškolení · 🔴 jen správce nebo technik. Správce smí vždy všechno.'));
  const konec = h('div', { class: 'tlumene konec-pristupu', style: { fontSize: '.85rem', marginTop: '6px' } });
  const polePlatnosti = h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Přístup platí'), volbaPlatnosti.uzel, datum, konec);
  const prepni = () => {
    const r = volbaRole.hodnoty()[0];
    poleOblasti.hidden = r !== 'nahled';
    poleOpravneni.hidden = r !== 'zamestnanec';
    polePlatnosti.hidden = r === 'spravce';
    const v = volbaPlatnosti.hodnoty()[0];
    datum.hidden = v !== 'datum';
    const do_ = v === 'bez' ? null : platnostDo(v, datum.value || null);
    konec.textContent = v === 'bez' ? 'Bez omezení – dokud přístup nezměníš.'
      : do_ ? `Platí do konce ${konecPristupu(do_)}. Pak appka přístup zavře, dokud ho neprodloužíš.` : 'Vyber den, do kdy přístup platí.';
  };
  volbaRole.uzel.addEventListener('change', prepni);
  volbaPlatnosti.uzel.addEventListener('change', prepni);
  datum.addEventListener('input', prepni);
  prepni();
  return {
    uzel: h('div', null, h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Role'), volbaRole.uzel), poleOblasti, poleOpravneni, polePlatnosti),
    poZmeneRole: (f) => volbaRole.uzel.addEventListener('change', () => f(volbaRole.hodnoty()[0])),
    hodnoty() {
      const r = volbaRole.hodnoty()[0];
      if (!r) return { chyba: 'Vyber roli.' };
      const obl = r === 'nahled' ? volbaOblasti.hodnoty() : [];
      if (r === 'nahled' && !obl.length) return { chyba: 'Vyber aspoň jednu oblast, kterou uvidí.' };
      const v = volbaPlatnosti.hodnoty()[0] || 'bez';
      if (r !== 'spravce' && v === 'datum' && (!datum.value || datum.value < dnesISO())) {
        return { chyba: 'Vyber den, do kdy přístup platí (dnes nebo později).' };
      }
      if (r === 'brigada' && v === 'bez') return { chyba: 'U brigády nastav, do kdy přístup platí (třeba týden).' };
      return { role: r, oblasti: obl, opravneni: volbaOpravneni.hodnoty()[0] || 'zelena', platnost_do: r === 'spravce' ? null : platnostDo(v, datum.value || null) };
    },
  };
}

async function pridat(ctx) {
  const jmeno = h('input', { class: 'vstup', type: 'text', autocomplete: 'off' });
  const email = h('input', { class: 'vstup', type: 'email', inputmode: 'email', autocomplete: 'off' });
  const role = vyber([['zamestnanec', 'Zaměstnanec'], ['spravce', 'Správce']], { vybrane: ['zamestnanec'], jednaJedina: true });
  const opravneni = vyber(NAROCNOSTI.map((n) => [n.id, `${n.emoji} ${n.opravneni}`]), { vybrane: ['zelena'], jednaJedina: true });
  const poleOpravneni = h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Servisní úkony – co smí dělat'), opravneni.uzel);
  role.uzel.addEventListener('change', () => { poleOpravneni.hidden = role.hodnoty()[0] === 'spravce'; });
  const chyba = h('div', { class: 'chyba-text' });
  const udaje = await panel({
    titulek: 'Přidat člověka',
    obsah: (zavrit) => h('div', null,
      h('div', { class: 'pole' }, h('label', null, 'Jméno'), jmeno),
      h('div', { class: 'pole' }, h('label', null, 'E-mail (bude to jeho přihlášení)'), email),
      h('div', { class: 'pole' }, role.uzel),
      poleOpravneni,
      chyba,
      h('button', {
        class: 'tl plne velke',
        onclick: () => {
          if (!jmeno.value.trim() || !/^\S+@\S+\.\S+$/.test(email.value.trim())) { chyba.textContent = 'Vyplň jméno a platný e-mail.'; return; }
          zavrit({ jmeno: jmeno.value.trim(), email: email.value.trim().toLowerCase(), role: role.hodnoty()[0],
            opravneni: role.hodnoty()[0] === 'spravce' ? 'cervena' : opravneni.hodnoty()[0] || 'zelena' });
        },
      }, 'Vytvořit účet')),
  });
  if (!udaje) return;
  try {
    const { heslo } = await ctx.data.pridatOsobu(udaje);
    await ukazHeslo(udaje.jmeno, udaje.email, heslo);
    ctx.zaklad = null;
    ctx.obnov();
  } catch (e) { ctx.chyba(e); }
}

function ukazHeslo(jmeno, email, heslo) {
  return panel({
    titulek: `Účet pro ${jmeno} je připravený`,
    podtitulek: 'Předej mu tyhle údaje. Heslo se zobrazí jen teď.',
    obsah: (zavrit) => h('div', null,
      h('div', { class: 'karta', style: { background: 'var(--bg)', boxShadow: 'none' } },
        h('div', { class: 'tlumene' }, 'E-mail'), h('div', { style: { fontWeight: 700, marginBottom: '10px' } }, email),
        h('div', { class: 'tlumene' }, 'Dočasné heslo'), h('div', { style: { fontWeight: 800, fontSize: '1.6rem', letterSpacing: '.06em' } }, heslo)),
      h('button', { class: 'tl plne velke', onclick: () => zavrit(true) }, 'Hotovo')),
  });
}

async function upravit(ctx, o, sazbaRadek) {
  const sazbaTed = sazbaRadek?.sazba_kc_h ?? null;
  const vyplataTed = sazbaRadek?.vyplata || 'tyden';
  const jmeno = h('input', { class: 'vstup', type: 'text', value: o.jmeno });
  const aktivni = h('input', { type: 'checkbox', role: 'switch', checked: o.aktivni });
  const prava = formularPrav({ role: o.role, oblasti: o.oblasti || [], opravneni: o.opravneni, platnost_do: o.platnost_do || null },
    bezHesla(o) ? [['brigada', '🧑‍🔧 Brigáda']] : [['nahled', '👀 Jen nahlížení'], ['brigada', '🧑‍🔧 Brigáda'], ['zamestnanec', 'Zaměstnanec'], ['spravce', 'Správce']],
    bezHesla(o) ? PLATNOSTI_BRIGADY : PLATNOSTI);
  const sazba = h('input', { class: 'vstup', type: 'text', inputmode: 'numeric', value: sazbaTed ?? '', placeholder: 'Kč za hodinu' });
  const vyplata = vyber([['tyden', 'Týdně'], ['mesic', 'Měsíčně']], { vybrane: [vyplataTed], jednaJedina: true });
  // Sazba a výplata jen u těch, kdo pracují (nahlížející nemá docházku ani výplatu).
  const poleVyplaty = h('div', null,
    h('div', { class: 'pole' }, h('label', null, 'Hodinová sazba (vidí ji jen správce)'), sazba),
    h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Výplata'), vyplata.uzel,
      h('div', { class: 'tlumene', style: { fontSize: '.85rem', marginTop: '6px' } },
        'Týdně = týden končí výplatním dnem z Nastavení. Měsíčně = kalendářní měsíc.')));
  poleVyplaty.hidden = o.role === 'nahled';
  // 💬 Chat s AI (Michal 7. 12.: „ať jim tu AI můžu vypínat a zapínat“) – jen zaměstnanec a brigádník; správce ho má
  // vždycky, nahlížející nikdy. Výchozí zapnutý (db/039).
  const chatAi = h('input', { type: 'checkbox', role: 'switch', checked: o.ai_chat !== false });
  const poleChatu = h('label', { class: 'prepinac pole' },
    h('span', null, h('b', null, '💬 Chat s AI'), h('br'), h('span', { class: 'tlumene' }, 'Poradí, co je potřeba udělat, a zapíše jen to, co smí')), chatAi);
  const ukazChat = (r) => { poleChatu.hidden = r !== 'zamestnanec' && r !== 'brigada'; };
  ukazChat(o.role);
  prava.poZmeneRole((r) => { poleVyplaty.hidden = r === 'nahled'; ukazChat(r); });
  const chyba = h('div', { class: 'chyba-text', role: 'alert' });
  let zmeny = null;
  let oKolik = 'tyden';
  // Dočasný přístup (brigáda, nahlížení): jedním klepnutím o zvolenou dobu dál (od konce, nebo od dneška, když už skončil).
  const prodlouzeni = o.role !== 'spravce' && (o.platnost_do || o.role === 'brigada') ? (zavrit) => h('div', { class: 'pole prodlouzeni' },
    h('div', { class: 'label' }, '⏩ Prodloužit přístup'),
    h('div', { class: 'vyber' }, PRODLOUZENI.map(([k, popis]) => h('button', {
      type: 'button', title: `do ${konecPristupu(prodlouzit(o.platnost_do, k))}`, onclick: () => { oKolik = k; zavrit('prodlouzit'); },
    }, popis))),
    h('div', { class: 'tlumene', style: { fontSize: '.85rem', marginTop: '6px' } }, skoncilPristup(o)
      ? `Přístup skončil ${datumPristupu(o.platnost_do)} – prodloužení se počítá od dneška.`
      : o.platnost_do ? `Teď platí do ${konecPristupu(o.platnost_do)} – prodloužení se přičte k tomu.` : 'Počítá se od dneška.')) : null;
  const akce = await panel({
    titulek: o.jmeno,
    podtitulek: o.email,
    obsah: (zavrit) => h('div', null,
      h('div', { class: 'pole' }, h('label', null, 'Jméno'), jmeno),
      prava.uzel,
      poleVyplaty,
      poleChatu,
      h('label', { class: 'prepinac pole' }, h('span', null, h('b', null, 'Aktivní'), h('br'), h('span', { class: 'tlumene' }, 'Neaktivní se nepřihlásí')), aktivni),
      chyba,
      h('button', {
        class: 'tl plne velke',
        onclick: () => { zmeny = prava.hodnoty(); if (zmeny.chyba) { chyba.textContent = zmeny.chyba; return; } zavrit('ulozit'); },
      }, 'Uložit'),
      h('div', { class: 'mezera' }),
      prodlouzeni ? prodlouzeni(zavrit) : null,
      o.id !== ctx.ja.id && o.email ? h('button', { class: 'tl svetle plne', onclick: () => zavrit('heslo') }, 'Nastavit nové dočasné heslo') : null),
  });
  try {
    if (akce === 'ulozit') {
      if (o.id === ctx.ja.id && (zmeny.role !== 'spravce' || !aktivni.checked)) {
        toast('Sám sobě nemůžeš vzít správce ani účet vypnout.', 'chyba');
        return;
      }
      await ctx.data.upravOsobu(o.id, {
        jmeno: jmeno.value.trim() || o.jmeno, role: zmeny.role, aktivni: aktivni.checked, opravneni: zmeny.opravneni,
        oblasti: zmeny.oblasti, platnost_do: zmeny.platnost_do, ai_chat: chatAi.checked,
      });
      const s = sazba.value.replace(/\D/g, '');
      const v = vyplata.hodnoty()[0];
      if (zmeny.role !== 'nahled' && s && (Number(s) !== Number(sazbaTed) || v !== vyplataTed)) {
        await ctx.data.ulozSazbu(o.id, { sazba_kc_h: Number(s), vyplata: v });
        // Náklady na lidi (db nastaveni.spravce_lide_naklady): starší měsíce dál počítat starou sazbou (js/lide.js)
        if (sazbaTed != null && Number(s) !== Number(sazbaTed)) {
          const lide = ctx.zaklad?.nastaveni?.spravce_lide_naklady || {};
          const nove = sazbaDoHistorie(lide, o.id, sazbaTed, ctx.dnes);
          if (nove !== lide) await ctx.data.ulozNastaveni('spravce_lide_naklady', nove).catch(() => {});
        }
      }
      toast('Uloženo');
      ctx.zaklad = null;
      ctx.obnov();
    }
    if (akce === 'prodlouzit') {
      const platnost_do = prodlouzit(o.platnost_do, oKolik);
      await ctx.data.upravOsobu(o.id, { platnost_do });
      toast(`${o.jmeno}: přístup do ${datumPristupu(platnost_do)}`);
      ctx.zaklad = null;
      ctx.obnov();
    }
    if (akce === 'heslo' && await potvrd('Nové heslo?', `${o.jmeno} se pak přihlásí dočasným heslem a nastaví si vlastní.`, { ano: 'Vytvořit' })) {
      const { heslo } = await ctx.data.resetHesla(o.id);
      await ukazHeslo(o.jmeno, o.email, heslo);
    }
  } catch (e) { ctx.chyba(e); }
}

// Propojení s webem myckakralupy.cz: vypnutý box nebo vysavač se hned ukáže na webu.
// Klíč ze správy webu se vloží sem a uloží do trezoru v databázi; appka ho zpátky nikdy nedostane.
function kartaWebu(ctx) {
  const stav = h('div', { class: 'web-stav' }, '⏳ Zjišťuji stav…');
  const vstup = h('input', {
    class: 'vstup', type: 'text', autocomplete: 'off', spellcheck: false, autocapitalize: 'off',
    placeholder: 'Sem vlož zkopírovanou hlavičku (Bearer …)', 'aria-label': 'Hlavička z webu',
  });
  const casText = (ts) => (ts ? `${formatDatum(ts)} v ${formatCas(ts)}` : '');
  const ukazStav = async () => {
    try {
      const s = await ctx.data.stavPropojeniWebu();
      const posledni = (s?.odpovedi || [])[0];
      let text;
      let trida = 'info';
      if (s?.ukazka) text = 'V ukázce se na web nic neposílá.';
      else if (!s?.nastaveno) { text = '⚠️ Klíč z webu ještě není vložený, web o vypnutých boxech neví.'; trida = 'varovani'; }
      else if (!posledni) text = `✅ Klíč je uložený (${casText(s.zmeneno)}). Web zatím žádnou zprávu nedostal – pošle se při nejbližším vypnutí nebo zapnutí.`;
      else if (posledni.kod >= 200 && posledni.kod < 300) { text = `✅ Funguje. Web poslední zprávu přijal ${casText(posledni.cas)}.`; trida = 'ok'; }
      else if (posledni.kod === 401 || posledni.kod === 403) { text = `❌ Web klíč odmítl (${casText(posledni.cas)}). Zkopíruj ho ve správě webu znovu a vlož sem.`; trida = 'chyba'; }
      else { text = `❌ Web zprávu nepřijal (${casText(posledni.cas)}): ${posledni.kod || posledni.chyba || 'neznámá chyba'}.`; trida = 'chyba'; }
      stav.className = `web-stav pruh ${trida}`;
      stav.textContent = text;
    } catch (e) {
      stav.className = 'web-stav pruh varovani';
      stav.textContent = 'Stav propojení teď nejde zjistit (možná chybí signál).';
    }
  };
  const ulozit = h('button', {
    class: 'tl zelene plne',
    onclick: async () => {
      if (!vstup.value.trim()) { toast('Nejdřív vlož hlavičku z webu.', 'chyba'); vstup.focus(); return; }
      ulozit.disabled = true;
      try {
        const v = await ctx.data.nastavPropojeniWebu(vstup.value);
        vstup.value = '';
        toast(v?.ukazka ? 'V ukázce se nic neukládá.' : `Uloženo. Webu jsem poslal ${v?.poslano ?? 0} × aktuální vypnutí.`);
        stav.className = 'web-stav pruh info';
        stav.textContent = '⏳ Čekám, co odpoví web…';
        setTimeout(ukazStav, 4000);
      } catch (e) { ctx.chyba(e); }
      ulozit.disabled = false;
    },
  }, 'Uložit a vyzkoušet');
  ukazStav();
  return h('section', { class: 'karta' },
    h('h2', null, '🌐 Propojení s webem'),
    h('p', { class: 'popis', style: { marginBottom: '12px' } },
      'Když v appce vypneš box nebo vysavač, web myckakralupy.cz to hned ukáže zákazníkům jako „mimo provoz“.'),
    stav,
    h('ol', { class: 'web-kroky' },
      h('li', null, 'Ve správě webu otevři záložku ', h('b', null, 'Systém'), ' a klikni na ', h('b', null, 'Zkopírovat hlavičku'), '.'),
      h('li', null, 'Klikni do pole níže a vlož (Ctrl+V, na telefonu podrž prst → Vložit).'),
      h('li', null, 'Klikni na ', h('b', null, 'Uložit a vyzkoušet'), '.')),
    h('div', { class: 'pole' }, vstup),
    ulozit,
    h('div', { class: 'tlumene', style: { fontSize: '.85rem', marginTop: '6px' } },
      'Klíč se uloží do trezoru v databázi. Appka ho už nikomu neukáže, ani tobě – při změně ho prostě vložíš znovu.'));
}

// Záloha dat (Michal 1. 12.: „Potřebuji mít všechna data zálohovaná proti chybě serveru“). Každou noc funkce zaloha
// uloží celou databázi i fotky na Google Disk (myckakralupy@gmail.com, složka „Myčka – zálohy“, 30 dní dokola) a na
// server webu. Od 12. 12. („Udělej to neprůstřelný i s daty“, db/046) i data webu – členy Klubu, firmy, karty, vouchery,
// hlášení a fotky z galerií – na Disk („Web myčky“) a do Supabase. Tady je vidět, jak poslední zálohy dopadly, jde
// zálohovat hned, připojit Disk a aktualizovat na něm skript.
const velikost = (b) => (b >= 1048576
  ? `${(b / 1048576).toLocaleString('cs-CZ', { maximumFractionDigits: 1 })} MB`
  : `${Math.max(1, Math.round((b || 0) / 1024))} kB`);
const ADRESA_SKRIPTU = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,200}\/exec$/;
// 1 fotka, 2–4 fotky, 5 fotek (a desetinná/velká čísla jako 5)
const kusu = (n, [jeden, dva, pet]) => `${Number(n).toLocaleString('cs-CZ')} ${n === 1 ? jeden : n >= 2 && n <= 4 ? dva : pet}`;

function kartaZalohy(ctx) {
  const stav = h('div', { class: 'web-stav' }, '⏳ Zjišťuji stav záloh…');
  const mista = h('ul', { class: 'zaloha-mista' });
  const tlZalohovat = h('button', { class: 'tl zelene plne', type: 'button' }, '💾 Zálohovat teď');
  const tlDisk = h('button', { class: 'tl svetle', type: 'button' }, '☁️ Připojit Google Disk');
  let s = null;
  const kdy = (ts) => (ts ? `${formatDatum(dnesISO(new Date(ts)))} v ${formatCas(ts)}` : '');
  const ukaz = async () => {
    try {
      s = await ctx.data.stavZalohy();
    } catch {
      stav.className = 'web-stav pruh varovani';
      stav.textContent = 'Stav záloh teď nejde zjistit (možná chybí signál).';
      return;
    }
    const stari = s?.posledni_uspech ? (Date.now() - Date.parse(s.posledni_uspech)) / 3600e3 : Infinity;
    const obsah = s?.radku ? ` · ${velikost(s.velikost)} · ${kusu(s.radku, ['řádek', 'řádky', 'řádků'])}${s.souboru ? `, ${kusu(s.souboru, ['fotka', 'fotky', 'fotek'])}` : ''}` : '';
    let text;
    let trida;
    if (s?.ukazka) { text = `V ukázce se nic nezálohuje. V ostré appce tu uvidíš třeba: poslední záloha ${kdy(s.posledni_uspech)}${obsah}.`; trida = 'info'; }
    else if (!s?.posledni_uspech) { text = `⚠️ Záloha zatím neproběhla.${s?.chyba ? ` ${s.chyba}` : ''}`; trida = 'varovani'; }
    else if (stari <= 26) { text = `✅ Poslední záloha ${kdy(s.posledni_uspech)}${obsah}.`; trida = 'ok'; }
    else { text = `❌ Poslední záloha je stará: ${kdy(s.posledni_uspech)}.${s.chyba ? ` ${s.chyba}` : ''}`; trida = 'chyba'; }
    stav.className = `web-stav pruh ${trida}`;
    stav.textContent = text;
    const disk = !s?.disk_pripojen ? 'nepřipojený'
      : s.disk_chyba ? `⚠️ ${s.disk_chyba}` : s.disk_posledni ? `✅ naposledy ${kdy(s.disk_posledni)}` : '✅ připojený';
    const web = s?.web_chyba ? `⚠️ ${s.web_chyba}` : s?.web_posledni ? `✅ naposledy ${kdy(s.web_posledni)}` : 'zatím nic';
    // data webu (db/046): kdy, kolik, kam; fotky z galerií na Disk
    const kam = [s?.web_data_disk && s.web_data_disk >= (s.web_data_pokus || '') ? 'Disk' : '', s?.web_data_supabase && s.web_data_supabase >= (s.web_data_pokus || '') ? 'Supabase' : '']
      .filter(Boolean).join(' i ');
    const dataWebu = !s?.web_data_pokus ? 'zatím neběžela'
      : [s.web_data_uspech ? `✅ naposledy ${kdy(s.web_data_uspech)}${s.web_data_radku ? ` · ${kusu(s.web_data_radku, ['řádek', 'řádky', 'řádků'])}` : ''}${kam ? ` · ${kam}` : ''}` : '❌ zatím se nepovedla',
        s.web_data_chyba ? `⚠️ ${s.web_data_chyba}` : ''].filter(Boolean).join(' · ');
    const fotkyWebu = s?.web_fotky_chyba ? `⚠️ ${s.web_fotky_chyba}`
      : s?.web_fotky == null ? 'zatím nic'
        : s.web_fotky_zbyva > 0 ? `⏳ nahrávají se, zbývá ${kusu(s.web_fotky_zbyva, ['fotka', 'fotky', 'fotek'])} z ${s.web_fotky.toLocaleString('cs-CZ')} (dohání se každou hodinu)`
          : `✅ všech ${kusu(s.web_fotky, ['fotka', 'fotky', 'fotek'])}`;
    const staryskript = s?.disk_pripojen && Number(s.disk_verze || 1) < 2;
    nahrad(mista,
      h('li', null, h('b', null, 'Google Disk: '), disk,
        s?.disk_slozka ? [' · ', h('a', { href: s.disk_slozka, target: '_blank', rel: 'noopener' }, 'otevřít složku')] : null),
      h('li', null, h('b', null, 'Server webu: '), web),
      h('li', null, h('b', null, 'Data webu (Klub, firmy, vouchery): '), dataWebu),
      h('li', null, h('b', null, 'Fotky z galerií webu na Disku: '), fotkyWebu),
      staryskript ? h('li', { class: 'chyba-text' }, h('b', null, '⚠️ Skript zálohy na Disku je starý. '),
        'Data webu a fotky z galerií na Disk nepůjdou, dokud ho neaktualizuješ (jednou, pár minut): ',
        h('button', { class: 'tl text', type: 'button', onclick: async () => { if (await pripojitDisk(ctx, s, { aktualizace: true })) ukaz(); } }, 'jak na to →')) : null);
    tlDisk.textContent = s?.disk_pripojen ? '☁️ Google Disk' : '☁️ Připojit Google Disk';
  };
  tlZalohovat.onclick = async () => {
    const puvodni = tlZalohovat.textContent;
    tlZalohovat.disabled = true;
    tlZalohovat.textContent = '⏳ Zálohuji servis, chvíli to trvá…';
    try {
      const v = await ctx.data.zalohujTed();
      if (v?.ukazka) toast('V ukázce se nic nezálohuje.');
      else if (v?.ok) {
        const kam = [v.disk?.ok ? 'na Google Disk' : '', v.web?.ok ? 'na server webu' : ''].filter(Boolean).join(' i ');
        toast(`Servis zálohovaný ${kam} (${velikost(v.velikost)}) ✓`);
      } else toast(`Záloha servisu se nepovedla: ${[v?.disk?.chyba, v?.web?.chyba].filter(Boolean).join(' · ')}`, 'chyba');
      if (!v?.ukazka) {
        tlZalohovat.textContent = '⏳ Zálohuji data webu…';
        ukaz();
        const w = await ctx.data.zalohujWebTed().catch((e) => ({ ok: false, chyba: e.message }));
        if (w?.ok) {
          toast(`Data webu zálohovaná (${kusu(w.radku, ['řádek', 'řádky', 'řádků'])}${w.fotkyPoslano ? `, ${kusu(w.fotkyPoslano, ['nová fotka', 'nové fotky', 'nových fotek'])} na Disk` : ''})${w.fotkyZbyva ? ` – další fotky se dohrají samy` : ''} ✓`);
        } else toast(`Záloha dat webu: ${w?.chyba || 'nepovedla se'}`, 'chyba');
      }
    } catch (e) { ctx.chyba(e); }
    tlZalohovat.disabled = false;
    tlZalohovat.textContent = puvodni;
    ukaz();
  };
  tlDisk.onclick = async () => { if (await pripojitDisk(ctx, s, { aktualizace: Boolean(s?.disk_pripojen && Number(s.disk_verze || 1) < 2) })) ukaz(); };
  ukaz();
  return h('section', { class: 'karta' },
    h('h2', null, '💾 Záloha dat'),
    h('p', { class: 'popis', style: { marginBottom: '12px' } },
      'Každou noc se celá databáze i fotky uloží mimo server appky: na Google Disk (složka „Myčka – zálohy“, posledních 30 dní) a na server webu. Data webu – účty členů Klubu, firmy s kartami, vouchery a fotky z galerií – jdou na Google Disk („Web myčky“) a do Supabase. Hesla a klíče appky se nezálohují.'),
    stav,
    mista,
    h('div', { class: 'tlacitka' }, tlZalohovat, tlDisk));
}

async function pripojitDisk(ctx, s, { aktualizace = false } = {}) {
  const adresa = h('input', {
    class: 'vstup', type: 'url', inputmode: 'url', autocomplete: 'off', spellcheck: false, autocapitalize: 'off',
    placeholder: 'https://script.google.com/macros/s/…/exec', 'aria-label': 'Adresa webové aplikace',
  });
  const zprava = h('div', { class: 'popis', 'aria-live': 'polite' });
  const chybaZpravy = (t) => nahrad(zprava, h('span', { class: 'chyba-text' }, t));
  const kopirovat = async () => {
    try {
      const r = await fetch('google/zaloha.gs.txt', { cache: 'no-store' });
      const kod = r.ok ? await r.text() : '';
      if (!kod.includes('function doPost') || !kod.includes('mycka-zaloha')) throw new Error('soubor se skriptem chybí (signál?)');
      try {
        await navigator.clipboard.writeText(kod);
        nahrad(zprava, '✓ Kód je ve schránce. Vlož ho do Apps Scriptu.');
      } catch {
        nahrad(zprava, 'Zkopíruj kód ručně:',
          h('textarea', { class: 'vstup', readonly: true, style: { minHeight: '160px', fontFamily: 'monospace', fontSize: '.75rem' }, value: kod }));
      }
    } catch (e) { chybaZpravy(`Kód se nepodařilo načíst: ${e.message}`); }
  };
  return panel({
    titulek: '☁️ Záloha na Google Disk',
    podtitulek: aktualizace
      ? 'Skript na Disku je starý (verze 1): neumí data webu a fotky z galerií. Aktualizace je jednou a adresa zůstane stejná.'
      : s?.disk_pripojen
        ? 'Disk je připojený. Znovu ho připojíš jen při novém skriptu nebo jiném účtu.'
        : 'Jednou, nejlépe na počítači. Zálohy pak budou na Disk chodit samy každou noc.',
    obsah: (zavrit) => {
      // Aktualizace skriptu z verze 1 (db/046, data webu): stejný projekt, nový kód, nová verze stejné implementace
      if (aktualizace) {
        const tlHotovo = h('button', { class: 'tl plne velke', type: 'button' }, 'Hotovo, vyzkoušet');
        tlHotovo.onclick = async () => {
          tlHotovo.disabled = true;
          nahrad(zprava, '⏳ Zkouším zálohu dat webu na Disk…');
          try {
            const v = await ctx.data.zalohujWebTed();
            if (v?.ukazka) { toast('V ukázce se nic nezálohuje.'); zavrit(true); return; }
            if (v?.ok && !/je starý/.test(v.chyba || '')) {
              toast(`Skript je aktuální, data webu jsou na Disku ✓${v.fotkyZbyva ? ' Fotky z galerií se dohrají samy.' : ''}`);
              zavrit(true);
              return;
            }
            chybaZpravy(/je starý/.test(v?.chyba || '') ? 'Na Disku je pořád starý skript. Je v něm vložený nový kód a nasazená nová verze (krok 3)?' : `Nepovedlo se: ${v?.chyba || 'neznámá chyba'}`);
          } catch (e) { chybaZpravy(`Nepovedlo se: ${e.message}`); }
          tlHotovo.disabled = false;
        };
        return h('div', { class: 'google-navod' },
          h('ol', null,
            h('li', null, 'Otevři ', h('a', { href: 'https://script.google.com/home', target: '_blank', rel: 'noopener' }, 'script.google.com'),
              ' přihlášený jako ', h('b', null, 'myckakralupy@gmail.com'), ' a otevři projekt se zálohou (ten, který je už připojený).'),
            h('li', null, 'Smaž celý kód a vlož nový: ',
              h('button', { class: 'tl svetle', type: 'button', onclick: kopirovat }, '📋 Zkopírovat kód skriptu'), ' Pak ulož (💾).'),
            h('li', null, h('b', null, 'Implementovat → Spravovat implementace'), ' (Deploy → Manage deployments) → u webové aplikace ', h('b', null, '✏️ upravit'),
              ' → Verze: ', h('b', null, 'Nová verze'), ' → ', h('b', null, 'Implementovat'), '. Adresa zůstane stejná, nic se znovu nepřipojuje.'),
            h('li', null, 'Dej ', h('b', null, 'Hotovo, vyzkoušet'), ' – appka hned zkusí zálohu dat webu na Disk.')),
          zprava,
          h('div', { class: 'mezera' }),
          tlHotovo);
      }
      const tl = h('button', { class: 'tl plne velke', type: 'button' }, 'Připojit a zálohovat');
      tl.onclick = async () => {
        const url = adresa.value.trim();
        if (!ADRESA_SKRIPTU.test(url)) { chybaZpravy('Adresa má vypadat takhle: https://script.google.com/macros/s/…/exec'); return; }
        tl.disabled = true;
        nahrad(zprava, '⏳ Připojuji a dělám první zálohu, chvíli to trvá…');
        try {
          const v = await ctx.data.pripojDiskZalohy(url);
          if (v?.ok) {
            toast(`Google Disk připojený${v.ucet ? ` (${v.ucet})` : ''}, první záloha je tam ✓`);
            zavrit(true);
            return;
          }
          chybaZpravy(`Disk je připojený, ale záloha se nepovedla: ${v?.zaloha?.disk?.chyba || 'neznámá chyba'}`);
        } catch (e) { chybaZpravy(`Nepovedlo se: ${e.message}`); }
        tl.disabled = false;
      };
      return h('div', { class: 'google-navod' },
        h('ol', null,
          h('li', null, 'Otevři ', h('a', { href: 'https://script.google.com/home/projects/create', target: '_blank', rel: 'noopener' }, 'script.google.com'),
            ' přihlášený jako ', h('b', null, 'myckakralupy@gmail.com'), ' (na jeho Disk se bude zálohovat) a dej ', h('b', null, 'Nový projekt'), '.'),
          h('li', null, 'Smaž, co tam je, a vlož kód: ',
            h('button', { class: 'tl svetle', type: 'button', onclick: kopirovat }, '📋 Zkopírovat kód skriptu')),
          h('li', null, h('b', null, 'Implementovat → Nová implementace'), ' (Deploy → New deployment), typ ', h('b', null, 'Webová aplikace'),
            '. Spustit jako: ', h('b', null, 'já'), ', kdo má přístup: ', h('b', null, 'kdokoli'), '. Povol přístup – Google se zeptá, je to tvůj skript.'),
          h('li', null, 'Zkopíruj adresu webové aplikace a vlož ji sem:')),
        h('div', { class: 'pole' }, adresa),
        zprava,
        h('div', { class: 'mezera' }),
        tl,
        s?.disk_pripojen ? h('button', {
          class: 'tl text', type: 'button', style: { marginTop: '8px', color: 'var(--cervena)' },
          onclick: async () => {
            if (!await potvrd('Odpojit Google Disk?', 'Zálohy na Disk přestanou chodit. Ty, které tam už jsou, zůstanou.', { ano: 'Odpojit', nebezpecne: true })) return;
            try {
              await ctx.data.odpojDiskZalohy();
              toast('Google Disk odpojený.');
              zavrit(true);
            } catch (e) { ctx.chyba(e); }
          },
        }, 'Odpojit Google Disk') : null);
    },
  });
}

// Bot tržeb (Michal 30. 11.): bot koncem měsíce pošle screenshot obrazovky panelu na adresu funkce panel-bot,
// skript na GitHubu ho přečte do Počítadel. Klíč se ukáže jen jednou; v databázi zůstane jen jeho otisk.
export const ADRESA_BOTA = 'https://mylyuujwzcvfsenkhmal.supabase.co/functions/v1/panel-bot';
const GITHUB_TAJNE = 'https://github.com/myckakralupy-coder/mycka-servis/settings/secrets/actions/new';

function kartaBota(ctx) {
  const stav = h('div', { class: 'web-stav' }, '⏳ Zjišťuji stav…');
  const tlacitko = h('button', { class: 'tl zelene plne', type: 'button' }, '🔑 Vytvořit klíč pro bota');
  const casText = (ts) => (ts ? `${formatDatum(dnesISO(new Date(ts)))} v ${formatCas(ts)}` : '');
  let maKlic = false;
  const ukazStav = async () => {
    try {
      const s = await ctx.data.stavBota();
      maKlic = Boolean(s?.klic);
      tlacitko.textContent = maKlic ? '🔑 Vytvořit nový klíč' : '🔑 Vytvořit klíč pro bota';
      const casti = [];
      if (s?.ukazka) casti.push('V ukázce bot nic neposílá.');
      else if (!maKlic) casti.push('⚠️ Klíč ještě není – bot zatím nic poslat nemůže.');
      else {
        casti.push(`✅ Klíč vytvořen ${casText(s.vytvoreno)}.`);
        casti.push(s.naposledy ? `Bot naposledy poslal ${casText(s.naposledy)}.` : 'Bot zatím nic neposlal.');
        if (s.ceka) casti.push(`Čeká na přečtení: ${s.ceka}.`);
        if (s.ke_kontrole) casti.push(`Ke kontrole v Počítadlech: ${s.ke_kontrole}.`);
      }
      stav.className = `web-stav pruh ${!s?.ukazka && !maKlic ? 'varovani' : s?.ke_kontrole ? 'varovani' : 'info'}`;
      stav.textContent = casti.join(' ');
    } catch {
      stav.className = 'web-stav pruh varovani';
      stav.textContent = 'Stav bota teď nejde zjistit (možná chybí signál).';
    }
  };
  tlacitko.onclick = async () => {
    if (maKlic && !await potvrd('Vytvořit nový klíč?', 'Starý klíč tím přestane platit. Nový pak vložíš do bota i do GitHubu.', { ano: 'Vytvořit' })) return;
    tlacitko.disabled = true;
    try {
      const klic = await ctx.data.novyKlicBota();
      await ukazKlicBota(klic);
      ukazStav();
    } catch (e) { ctx.chyba(e); }
    tlacitko.disabled = false;
  };
  ukazStav();
  return h('section', { class: 'karta' },
    h('h2', null, '🤖 Bot tržeb'),
    h('p', { class: 'popis', style: { marginBottom: '12px' } },
      'Bot koncem měsíce pošle screenshot obrazovky panelu (Ekonomika → TOTAL, záložky CASH CZK a CREDIT CARD). '
      + 'Skript čísla přečte a zapíše do Tržeb → Počítadla, obrázek zůstane u zápisu. Nejistá čísla počkají na tvou kontrolu.'),
    h('p', { class: 'popis', style: { marginBottom: '12px' } },
      '🤖 Robot na GitHubu fotí panel sám – vždy poslední den v měsíci ve 23:30 a kdykoli tlačítkem v Tržby → Počítadla: '
      + 'přihlásí se do M2Web, otevře Ekonomiku (PIN zadá jen při 3 zbývajících pokusech a nikdy znovu) a pošle obě záložky sem. '
      + 'Na GitHubu potřebuje tajný údaj ',
      h('a', { href: GITHUB_TAJNE, target: '_blank', rel: 'noopener' }, 'PANEL_ROBOT ↗'),
      ' (řádky ucet=, jmeno=, heslo=, vnc=, pin=) a tady GitHub token (níž).'),
    stav,
    h('div', { class: 'label', style: { marginTop: '10px' } }, 'Adresa pro bota'),
    h('div', { class: 'odkaz-zadosti' }, ADRESA_BOTA),
    h('div', { class: 'tlacitka', style: { margin: '8px 0 12px' } },
      h('button', {
        class: 'tl svetle', type: 'button',
        onclick: async () => { try { await navigator.clipboard.writeText(ADRESA_BOTA); toast('Adresa je zkopírovaná'); } catch { toast('Adresu zkopíruj ručně.', 'chyba'); } },
      }, '📋 Kopírovat adresu')),
    tlacitko,
    h('details', { class: 'bot-navod' },
      h('summary', null, 'Jak má bot posílat'),
      h('p', null, 'POST jako multipart/form-data: pole ', h('b', null, 'obrazek'), ' (1–4 obrázky PNG, JPEG nebo WebP, každý do 8 MB), '
        + 'nepovinně ', h('b', null, 'cas'), ' (kdy obrazovka čísla ukazovala, ISO 8601). Hlavička ', h('code', null, 'Authorization: Bearer <klíč>'), '.'),
      h('pre', { class: 'bot-priklad' }, `curl -X POST ${ADRESA_BOTA} \
  -H "Authorization: Bearer KLÍČ" \
  -F obrazek=@cash.png -F obrazek=@karta.png`),
      h('p', null, 'Robot posílá ', h('b', null, 'poslední den v měsíci ve 23:30'),
        ' (po půlnoci se počítadlo MONTH vynuluje) a když ho spustíš tlačítkem; skript obrázky přečte hned po něm '
        + '(jinak denně po 18. hodině). Obě záložky, celá tabulka i s datem resetu.')),
    kartaTokenuRobota(ctx));
}

// Token GitHubu pro robota (Michal 4. 12.): appka a databáze jím robota spouštějí (tlačítko, konec měsíce ve 23:30).
const GITHUB_TOKEN = 'https://github.com/settings/personal-access-tokens/new';
function kartaTokenuRobota(ctx) {
  const stav = h('div', { class: 'web-stav' }, '⏳ Zjišťuji stav tokenu…');
  // Obyčejné textové pole (ne heslo): Chrome do pole pro heslo sám vkládal uložené heslo do appky.
  const pole = h('input', {
    class: 'vstup', type: 'text', name: 'github-token-robota', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
    'data-1p-ignore': 'true', 'data-lpignore': 'true', placeholder: 'Sem vlož token z GitHubu (github_pat_…)',
    'aria-label': 'GitHub token pro robota', style: { width: '100%', fontFamily: 'monospace' },
  });
  const ulozit = h('button', { class: 'tl svetle', type: 'button' }, 'Uložit token');
  const smazat = h('button', { class: 'tl svetle', type: 'button', hidden: true }, 'Smazat token');
  const ukazStav = async () => {
    try {
      const s = await ctx.data.stavRobota();
      smazat.hidden = !s?.token;
      stav.className = `web-stav pruh ${s?.token || s?.ukazka ? 'info' : 'varovani'}`;
      stav.textContent = s?.ukazka ? 'V ukázce se token neukládá.'
        : s?.token ? `✅ Token je vložený${s.token_zmenen ? ` (${formatDatum(dnesISO(new Date(s.token_zmenen)))})` : ''} – robota jde spouštět.`
          : '⚠️ Token ještě není – robot se nespustí ani tlačítkem, ani na konci měsíce.';
    } catch {
      stav.className = 'web-stav pruh varovani';
      stav.textContent = 'Stav tokenu teď nejde zjistit (možná chybí signál).';
    }
  };
  ulozit.onclick = async () => {
    const token = pole.value.trim();
    if (!token) { toast('Vlož token z GitHubu.', 'chyba'); return; }
    ulozit.disabled = true;
    try {
      await ctx.data.nastavTokenRobota(token);
      pole.value = '';
      toast('Token je uložený v trezoru databáze');
      ukazStav();
    } catch (e) { ctx.chyba(e); }
    ulozit.disabled = false;
  };
  smazat.onclick = async () => {
    if (!await potvrd('Smazat token robota?', 'Robot se pak nespustí ani tlačítkem, ani na konci měsíce.', { ano: 'Smazat' })) return;
    try { await ctx.data.nastavTokenRobota(''); toast('Token je smazaný'); ukazStav(); } catch (e) { ctx.chyba(e); }
  };
  ukazStav();
  return h('div', { class: 'bot-token' },
    h('div', { class: 'label', style: { marginTop: '14px' } }, 'GitHub token pro robota'),
    h('p', { class: 'popis' }, 'Robot běží na GitHubu a appka ho spouští tímhle tokenem. Vytvoř ho na GitHubu: ',
      h('a', { href: GITHUB_TOKEN, target: '_blank', rel: 'noopener' }, 'nový fine-grained token ↗'),
      ' – jen repozitář ', h('b', null, 'mycka-servis'), ', oprávnění ', h('b', null, 'Actions: Read and write'),
      '. Token se uloží do trezoru databáze a zpátky se už nikdy neukáže.'),
    stav,
    h('div', { class: 'radek-vstup', style: { marginTop: '8px' } }, pole),
    h('div', { class: 'tlacitka', style: { marginTop: '8px' } }, ulozit, smazat));
}


// Faktury z e-mailu (Michal 15. 12.: „skript na vytahování všech faktur z emailu … ať to běží trvale bez tokenů“): skript
// Gmailu posílá všechny faktury (PDF, ISDOC, fotky, odkazy) do funkce faktury, ta je přečte a uloží do archivu. Klíč
// skriptu se ukáže jen při vytvoření – rovnou se vloží do kódu skriptu, který se zkopíruje.
const ADRESA_FAKTUR = ADRESA_BOTA.replace(/panel-bot$/, 'faktury');
function kartaFaktur(ctx) {
  const stav = h('div', { class: 'web-stav' }, '⏳ Zjišťuji stav…');
  const tlacitko = h('button', { class: 'tl zelene plne', type: 'button' }, '🔑 Nastavit čtení faktur');
  const casText = (ts) => (ts ? `${formatDatum(dnesISO(new Date(ts)))} v ${formatCas(ts)}` : '');
  let maKlic = false;
  const ukazStav = async () => {
    try {
      const s = await ctx.data.fakturyStav();
      maKlic = Boolean(s?.klic);
      tlacitko.textContent = maKlic ? '🔑 Nový klíč a kód skriptu' : '🔑 Nastavit čtení faktur';
      const casti = [];
      if (s?.ukazka) casti.push('V ukázce se e-maily nečtou.');
      else if (!maKlic) casti.push('⚠️ Ještě není nastavené – faktury z e-mailu se samy nezapisují.');
      else {
        casti.push(`✅ Klíč vytvořen ${casText(s.vytvoreno)}.`);
        casti.push(s.naposledy ? `Skript se naposledy ozval ${casText(s.naposledy)}, prošel ${s.emailu} e-mailů.` : 'Skript se zatím neozval – spustil jsi v něm funkci „nastavit“?');
        if (s.neposlano) casti.push(`${s.neposlano} e-mailů se přečíst nepodařilo.`);
      }
      if (s?.pocet) casti.push(`V archivu je ${s.pocet} faktur${s.kontrola ? `, ${s.kontrola} čeká na kontrolu` : ''}${s.bez_souboru ? `, ${s.bez_souboru} zatím bez PDF` : ''}.`);
      stav.className = `web-stav pruh ${!s?.ukazka && !(maKlic && s.naposledy) ? 'varovani' : 'info'}`;
      stav.textContent = casti.join(' ');
    } catch {
      stav.className = 'web-stav pruh varovani';
      stav.textContent = 'Stav teď nejde zjistit (možná chybí signál).';
    }
  };
  tlacitko.onclick = async () => {
    if (maKlic && !await potvrd('Vytvořit nový klíč?', 'Starý klíč přestane platit – do Apps Scriptu pak vložíš nový kód.', { ano: 'Vytvořit' })) return;
    tlacitko.disabled = true;
    try {
      const klic = await ctx.data.vyuctovaniKlic();
      await ukazSkriptFaktur(klic);
      ukazStav();
    } catch (e) { ctx.chyba(e); }
    tlacitko.disabled = false;
  };
  ukazStav();
  return h('section', { class: 'karta' },
    h('h2', null, '🧾 Faktury z e-mailu'),
    h('p', { class: 'popis', style: { marginBottom: '12px' } },
      'Skript v Gmailu myčky každou hodinu najde nové faktury (PDF, fotky, skeny i odkazy) a pošle je do appky. Ta z nich přečte dodavatele, částky, '
      + 'DPH, data i položky a uloží je do archivu (Náklady → Faktury). Poprvé projde celou poštu od začátku roku 2025. Běží zadarmo a bez AI.'),
    stav,
    h('div', { style: { marginTop: '10px' } }, tlacitko));
}

async function ukazSkriptFaktur(klic) {
  const zprava = h('div', { class: 'popis', 'aria-live': 'polite' });
  const kopirovat = async () => {
    try {
      const r = await fetch('google/faktury.gs.txt', { cache: 'no-store' });
      const sablona = r.ok ? await r.text() : '';
      if (!sablona.includes("const KLIC = '__KLIC__';") || !sablona.includes("const ADRESA = '__ADRESA__';") || !sablona.includes('function zkontrolovat')) throw new Error('soubor se skriptem chybí (signál?)');
      const kod = sablona.replace("'__KLIC__'", () => `'${klic}'`).replace("'__ADRESA__'", () => `'${ADRESA_FAKTUR}'`);
      try {
        await navigator.clipboard.writeText(kod);
        nahrad(zprava, '✓ Kód i s klíčem je ve schránce. Vlož ho do Apps Scriptu.');
      } catch {
        nahrad(zprava, 'Zkopíruj kód ručně:',
          h('textarea', { class: 'vstup', readonly: true, style: { minHeight: '160px', fontFamily: 'monospace', fontSize: '.75rem' }, value: kod }));
      }
    } catch (e) { nahrad(zprava, h('span', { class: 'chyba-text' }, `Kód se nepodařilo připravit: ${e.message}`)); }
  };
  return panel({
    titulek: '🧾 Čtení faktur z e-mailu',
    podtitulek: 'Jednou, nejlépe na počítači. Klíč je už v kódu skriptu, appka ho znovu neukáže – kód zkopíruj teď.',
    obsah: (zavrit) => h('div', { class: 'google-navod' },
      h('ol', null,
        h('li', null, h('button', { class: 'tl plne', type: 'button', onclick: kopirovat }, '📋 Zkopírovat kód skriptu'), zprava),
        h('li', null, 'Otevři ', h('a', { href: 'https://script.google.com/home/projects/create', target: '_blank', rel: 'noopener' }, 'script.google.com'),
          ' přihlášený jako ', h('b', null, 'myckakralupy@gmail.com'), ' (tam chodí faktury) – otevře se nový projekt.'),
        h('li', null, 'Smaž, co tam je, vlož zkopírovaný kód a ulož (💾).'),
        h('li', null, 'Vlevo u ', h('b', null, 'Služby'), ' dej ＋, vyber ', h('b', null, 'Drive API'), ' a Přidat. Google tím zdarma přečte text z vyfocených faktur.'),
        h('li', null, 'Nahoře vyber funkci ', h('b', null, 'nastavit'), ' a dej ', h('b', null, '▶ Spustit'),
          '. Google se zeptá na povolení (číst Gmail, převést fotku na text, posílat do appky) – povol ho.'),
        h('li', null, 'Hotovo. Starší faktury se doplní během pár hodin, nové pak do hodiny. Vlákno s fakturou dostane v Gmailu štítek „Myčka/Faktury“.')),
      h('button', { class: 'tl plne velke', type: 'button', onclick: () => zavrit(true) }, 'Hotovo')),
  });
}

function ukazKlicBota(klic) {
  return panel({
    titulek: '🔑 Klíč pro bota',
    podtitulek: 'Ukáže se jen teď. V databázi zůstane jen otisk, appka ho už znovu neukáže.',
    obsah: (zavrit) => h('div', null,
      h('div', { class: 'kod-bota' }, klic),
      h('button', {
        class: 'tl svetle plne', type: 'button', style: { margin: '8px 0 14px' },
        onclick: async () => { try { await navigator.clipboard.writeText(klic); toast('Klíč je zkopírovaný'); } catch { toast('Klíč zkopíruj ručně.', 'chyba'); } },
      }, '📋 Kopírovat klíč'),
      h('ol', { class: 'web-kroky' },
        h('li', null, 'Vlož ho do bota jako hlavičku ', h('code', null, 'Authorization: Bearer <klíč>'), '.'),
        h('li', null, 'Vlož ho do GitHubu, ať skript screenshoty sám přečte: ',
          h('a', { href: GITHUB_TAJNE, target: '_blank', rel: 'noopener' }, 'nový tajný údaj repozitáře ↗'),
          ', název ', h('b', null, 'PANEL_BOT_KLIC'), ', do pole Secret vlož klíč a ulož.'),
        h('li', null, 'Hotovo. Bez kroku 2 počkají screenshoty v Počítadlech a přečteš je v telefonu jedním klepnutím.')),
      h('button', { class: 'tl plne velke', type: 'button', onclick: () => zavrit(true) }, 'Hotovo')),
  });
}

/** Volba předstihu: rychlé volby a vlastní číslo (u motohodin i „podle dní“ = null). Ukládá se hned. */
function predstih({ hodnota, predvolby, jednotka, max, podleDni = false, ulozit }) {
  const vstup = h('input', { class: 'vstup', type: 'number', inputmode: 'numeric', min: '0', max: String(max), value: hodnota ?? '',
    placeholder: podleDni ? 'podle dní' : '', style: { maxWidth: '130px' }, 'aria-label': `Vlastní počet (${jednotka})` });
  const tlacitka = h('div', { class: 'vyber' });
  const vykresli = () => {
    const v = vstup.value === '' ? null : Number(vstup.value);
    const popisek = (x) => `${x} ${jednotka === 'dní' ? (x === 1 ? 'den' : x >= 2 && x <= 4 ? 'dny' : 'dní') : jednotka}`;
    tlacitka.replaceChildren(...[...(podleDni ? [[null, 'Podle dní']] : []), ...predvolby.map((x) => [x, popisek(x)])].map(([x, popis]) =>
      h('button', { type: 'button', class: v === x ? 'zapnuto' : '', 'aria-pressed': String(v === x), onclick: () => { vstup.value = x ?? ''; uloz(); } }, popis)));
  };
  const uloz = () => {
    const v = vstup.value === '' ? null : Math.round(Number(vstup.value));
    if (v == null && !podleDni) { toast('Zadej počet.', 'chyba'); return; }
    if (v != null && !(v >= 0 && v <= max)) { toast(`Zadej 0 až ${max}.`, 'chyba'); return; }
    ulozit(v);
    vykresli();
  };
  vstup.addEventListener('change', uloz);
  vykresli();
  return h('div', null, tlacitka,
    h('div', { class: 'radek-vstup', style: { marginTop: '8px' } }, h('span', { class: 'jednotka' }, 'nebo'), vstup, h('span', { class: 'jednotka' }, jednotka)));
}

/**
 * 📟 Odečty v Denní rutině (Michal 15. 12.: „dej mi to do nastavení, komu to vypnout a komu ne. Dej to na první místo“):
 * přepínač u každého člověka a u každého odečtu. Ukládá se nastavení rutina_odecty { bez, vypnute, od }.
 */
function kartaOdectu(ctx, ulozit) {
  const p = pravidlaOdectu(ctx.zaklad.nastaveni);
  const lide = ctx.zaklad.osoby.filter((o) => o.aktivni !== false && ['zamestnanec', 'spravce'].includes(o.role))
    .sort((a, b) => (a.role === 'spravce') - (b.role === 'spravce') || a.jmeno.localeCompare(b.jmeno, 'cs'));
  const bez = new Set(p.bez); const vypnute = new Set(p.vypnute);
  const stav = h('p', { class: 'popis' });
  const ukaz = () => {
    const kdo = lide.filter((o) => !bez.has(o.id)); const co = ODECTY.filter(([k]) => !vypnute.has(k));
    stav.textContent = !kdo.length || !co.length ? 'Teď odečty v rutině nikdo nemá.' : `Každý den je mají: ${kdo.map((o) => o.jmeno).join(', ')}.${p.od && p.od > ctx.dnes ? ` Začíná se ${formatDatum(p.od, true)}.` : ''}`;
  };
  const prepinac = (mnozina, id, obsah, popis) => {
    const i = h('input', { type: 'checkbox', role: 'switch', checked: !mnozina.has(id), 'aria-label': popis });
    i.addEventListener('change', () => {
      if (i.checked) mnozina.delete(id); else mnozina.add(id);
      ukaz();
      ulozit('rutina_odecty', { bez: [...bez], vypnute: [...vypnute], ...(p.od ? { od: p.od } : {}) });
    });
    return h('label', { class: 'prepinac' }, h('span', null, obsah), i);
  };
  ukaz();
  return h('section', { class: 'karta odecty-nastaveni' },
    h('h2', null, '📟 Odečty v Denní rutině'),
    h('p', { class: 'popis' }, 'Každý den zapsat nebo vyfotit elektroměr, vodoměr a motohodiny. V rutině jsou na prvním místě a odškrtnou se zápisem čísla.'),
    stav,
    h('div', { class: 'label' }, 'Komu se ukazují'),
    lide.map((o) => prepinac(bez, o.id, o.role === 'spravce' ? [o.jmeno, h('span', { class: 'tlumene' }, ' (správce)')] : o.jmeno, `Odečty v rutině: ${o.jmeno}`)),
    h('div', { class: 'oddelovac' }),
    h('div', { class: 'label' }, 'Co se odečítá'),
    ODECTY.map(([k, nazev]) => prepinac(vypnute, k, nazev, `Odečítat každý den: ${nazev}`)),
    h('p', { class: 'napoveda' }, 'Kdo to má vypnuté, odečty v rutině nevidí a nepočítají se mu jako vynechané. Motohodiny jde vypnout, až je zase bude každý večer číst robot.'));
}
const ODECTY = [['bouda', '⚡ Elektroměr v boudě'], ['voda', '💧 Vodoměr v šachtě'], ['mth', '⏱️ Motohodiny boxů']];

function nastaveni(ctx) {
  const n = ctx.zaklad.nastaveni;
  const { obed_placeny: _bezObeda, ...v } = { tyden_konci: 5, zaokrouhleni_min: 0, potvrzeno: false, ...(n.vyplata || {}) };
  const ulozit = async (klic, hodnota) => {
    try {
      await ctx.data.ulozNastaveni(klic, hodnota);
      ctx.zaklad.nastaveni[klic] = hodnota;
      toast('Uloženo');
    } catch (e) { ctx.chyba(e); }
  };
  const hlidani = vyber([['upozornit', 'Zapsat a označit'], ['blokovat', 'Nepustit']],
    { vybrane: [n.narocnost_hlidani === 'blokovat' ? 'blokovat' : 'upozornit'], jednaJedina: true });
  hlidani.uzel.addEventListener('change', () => ulozit('narocnost_hlidani', hlidani.hodnoty()[0]));
  const zima = vyber([['auto', 'Když má mrznout'], ['vzdy', 'Vždy'], ['nikdy', 'Nikdy']],
    { vybrane: [['vzdy', 'nikdy'].includes(n.zimni_rutina) ? n.zimni_rutina : 'auto'], jednaJedina: true });
  zima.uzel.addEventListener('change', () => ulozit('zimni_rutina', zima.hodnoty()[0]));
  // Výzva k dennímu odečtu vodoměru na úvodu (db/044): zatím jen správci (Michal 12. 12.)
  const vodaVyzva = vyber([['spravce', 'Jen mně'], ['tym', 'Celému týmu']], { vybrane: [n.vodomer_vyzva === 'tym' ? 'tym' : 'spravce'], jednaJedina: true });
  vodaVyzva.uzel.addEventListener('change', () => ulozit('vodomer_vyzva', vodaVyzva.hodnoty()[0]));
  // Noční klid (Michal 30. 11.): hlášky o sněhu, posypu a od zákazníků v noci nevyskakují ani nevibrují.
  // Volí se po půl hodinách: začátek 16:00–23:30, konec 4:00–10:00.
  const klid = { od: '20:00', do: '07:00', ...(n.nocni_klid || {}) };
  const pulHodiny = (odH, doH) => Array.from({ length: (doH - odH) * 2 + 1 }, (_, i) => `${String(odH + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
  const vyberCasu = (casy, vybrany, popis) => h('select', { class: 'vstup', 'aria-label': popis },
    [...new Set([...casy, vybrany])].sort().map((c) => h('option', { value: c, selected: c === vybrany }, c.replace(/^0/, ''))));
  const klidOd = vyberCasu(pulHodiny(16, 23).concat('23:30'), klid.od, 'Noční klid od');
  const klidDo = vyberCasu(pulHodiny(4, 10), klid.do, 'Noční klid do');
  const klidStav = h('div', { class: 'tlumene', style: { fontSize: '.85rem', marginTop: '6px' } });
  const ukazKlid = () => {
    const k = { od: klidOd.value, do: klidDo.value };
    klidStav.textContent = `Klid platí každou noc ${k.od.replace(/^0/, '')}–${k.do.replace(/^0/, '')}.${jeNocniKlid(k) ? ' 🌙 Teď je klid.' : ''}`;
    return k;
  };
  const ulozKlid = () => ulozit('nocni_klid', ukazKlid());
  klidOd.addEventListener('change', ulozKlid);
  klidDo.addEventListener('change', ulozKlid);
  ukazKlid();
  // S jakým předstihem se servis ukáže v K řešení na úvodu i v Servisu (Michal 3. 12.: dny i motohodiny dopředu)
  const predstihDni = predstih({ hodnota: n.blizi_se_dni ?? 7, predvolby: [3, 7, 14, 30], jednotka: 'dní', max: 365,
    ulozit: (x) => ulozit('blizi_se_dni', x) });
  const predstihMth = predstih({ hodnota: n.blizi_se_mth ?? null, predvolby: [25, 50, 100, 200], jednotka: 'mth', max: 100000, podleDni: true,
    ulozit: (x) => ulozit('blizi_se_mth', x) });
  const limit = vyber([[6, '6 h'], [7, '7 h'], [8, '8 h'], [9, '9 h'], [10, '10 h']],
    { vybrane: [Number(n.limit_hodin_den ?? 8)], jednaJedina: true });
  limit.uzel.addEventListener('change', () => ulozit('limit_hodin_den', limit.hodnoty()[0]));
  const DNY_TYDNE = [[1, 'Po'], [2, 'Út'], [3, 'St'], [4, 'Čt'], [5, 'Pá'], [6, 'So'], [7, 'Ne']];
  const odecet = vyber(DNY_TYDNE, { vybrane: Array.isArray(n.dny_odectu) ? n.dny_odectu.map(Number) : [1, 4] });
  odecet.uzel.addEventListener('change', () => {
    const dny = odecet.hodnoty().map(Number).sort();
    if (dny.length) ulozit('dny_odectu', dny);
  });
  const den = vyber([[1, 'Po'], [2, 'Út'], [3, 'St'], [4, 'Čt'], [5, 'Pá'], [6, 'So'], [7, 'Ne']], { vybrane: [v.tyden_konci], jednaJedina: true });
  const zaokr = vyber([[0, 'Ne'], [15, '15 min'], [30, '30 min']], { vybrane: [v.zaokrouhleni_min], jednaJedina: true });
  const potvrzeno = h('input', { type: 'checkbox', role: 'switch', checked: v.potvrzeno });
  const ulozVyplatu = () => ulozit('vyplata', {
    tyden_konci: den.hodnoty()[0], zaokrouhleni_min: zaokr.hodnoty()[0], potvrzeno: potvrzeno.checked,
  });
  [den.uzel, zaokr.uzel, potvrzeno].forEach((el) => el.addEventListener('change', ulozVyplatu));
  const report = h('input', { class: 'vstup', type: 'url', inputmode: 'url', value: n.spravce_odkaz_report || '',
    placeholder: 'https://…/report', 'aria-label': 'Odkaz na report provozu' });
  report.addEventListener('change', () => {
    const v = report.value.trim();
    if (v && !/^https:\/\/\S+$/.test(v)) { toast('Odkaz musí začínat https://', 'chyba'); return; }
    ulozit('spravce_odkaz_report', v);
  });

  return h('div', null,
    kartaOdectu(ctx, ulozit),
    kartaPripojovani(ctx),
    kartaZalohy(ctx),
    kartaWebu(ctx),
    kartaBota(ctx),
    kartaFaktur(ctx),
    h('section', { class: 'karta' },
      h('h2', null, 'Provoz'),
      h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Zimní položky v Denní rutině ❄️'), zima.uzel,
        h('div', { class: 'tlumene', style: { fontSize: '.85rem', marginTop: '6px' } },
          'Podlahové topení a posyp. „Když má mrznout“ = ukážou se, když má během příštích 24 hodin mrznout '
          + '(0 °C a méně podle předpovědi ČHMÚ nebo hodinového počasí z přehledu kamer). Jednou ukázané zůstanou do konce dne.')),
      h('div', { class: 'oddelovac' }),
      h('div', { class: 'pole' }, h('div', { class: 'label' }, '💧 Výzva k dennímu odečtu vodoměru na úvodu'), vodaVyzva.uzel,
        h('div', { class: 'tlumene', style: { fontSize: '.85rem', marginTop: '6px' } },
          'Karta „Zapiš stav vodoměru“ na úvodu, dokud ho dnes někdo nezapíše. Upozornění na únik chodí do telefonu jen správci vždycky.')),
      h('div', { class: 'oddelovac' }),
      h('div', { class: 'pole nocni-klid' }, h('div', { class: 'label' }, '🌙 Noční klid – hlášky nevyskakují'),
        h('div', { class: 'trzby-dve-pole' },
          h('label', { class: 'pole' }, h('span', { class: 'tlumene', style: { fontSize: '.85rem' } }, 'Od'), klidOd),
          h('label', { class: 'pole' }, h('span', { class: 'tlumene', style: { fontSize: '.85rem' } }, 'Do'), klidDo)),
        klidStav,
        h('div', { class: 'tlumene', style: { fontSize: '.85rem', marginTop: '6px' } },
          'V noci nevyskočí hláška o sněhu, posypu ani o závadě od zákazníka a telefon nezavibruje. '
          + 'Karty na úvodu svítí dál potichu a hláška se ukáže ráno, když bude pořád potřeba.')),
      h('div', { class: 'oddelovac' }),
      h('div', { class: 'pole predstih' }, h('div', { class: 'label' }, 'Servis v K řešení (i na úvodu) – kolik dopředu'),
        h('div', { class: 'predstih-nadpis' }, 'Úkony na dny'), predstihDni,
        h('div', { class: 'predstih-nadpis' }, 'Úkony na motohodiny (olej, trysky, osmóza…)'), predstihMth,
        h('div', { class: 'tlumene', style: { fontSize: '.85rem', marginTop: '6px' } },
          '„Podle dní“ = podle odhadu, za kolik dní motohodiny dojdou (stejně jako u úkonů na dny). Po termínu se úkon ukáže vždycky.')),
      h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Dny odečtu motohodin (připomínka)'), odecet.uzel),
      h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Denní limit hodin – všichni zaměstnanci dohromady'), limit.uzel,
        h('div', { class: 'tlumene', style: { fontSize: '.85rem', marginTop: '6px' } },
          pretazeniZapnuto(n) ? `Správce se nepočítá. Proplácí se nejvýš tolik hodin, víc jen když přetažení schválíš v Docházce. Změna přepočítá i dny od ${formatDatum(n.pretazeni_od)}.`
            : 'Správce se nepočítá. Po limitu jde zůstat nebo přijít jen s důvodem (řeší se problém).'))),
    h('section', { class: 'karta' },
      h('h2', null, 'Náročnost servisních úkonů'),
      h('p', { class: 'popis', style: { marginBottom: '12px' } },
        'Každý úkon má barvu 🟢 🟠 🔴 a každý člověk oprávnění do určité barvy (nastavíš u člověka v záložce Lidé). '
        + 'Co se stane, když někdo zapisuje úkon nad své oprávnění?'),
      hlidani.uzel,
      h('div', { class: 'tlumene', style: { fontSize: '.85rem', marginTop: '6px' } },
        'Zapsat a označit = zápis se uloží a v servisní knize ho uvidíš označený. Nepustit = appka ani databáze ho nedovolí zapsat.')),
    h('section', { class: 'karta' },
      h('h2', null, 'Výplata'),
      h('p', { class: 'popis', style: { marginBottom: '14px' } }, 'Hodiny se počítají jen mezi příchodem a odchodem, přestávky ne. Tady se nastavuje výplatní týden a zaokrouhlení.'),
      h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Výplatní den (konec týdne)'), den.uzel),
      h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Zaokrouhlovat odpracovaný den'), zaokr.uzel),
      h('label', { class: 'prepinac' }, h('span', null, h('b', null, 'Pravidla jsou potvrzená'), h('br'),
        h('span', { class: 'tlumene' }, 'Do té doby jsou částky v docházce jen orientační')), potvrzeno)),
    h('section', { class: 'karta' },
      h('h2', null, 'Kamery'),
      h('p', { class: 'popis', style: { marginBottom: '12px' } },
        'Obsazenost boxů z kamer vidí na úvodu všichni. Tlačítko „Report“ vidíš jen ty – odkaz databáze nikomu jinému nevydá. Samotná stránka reportu ale zatím heslo nemá: kdo zná adresu, otevře ji.'),
      h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Odkaz na report provozu (vidí jen správce)'), report)),
    ctx.data.rezim === 'ukazka' ? h('section', { class: 'karta' },
      h('h2', null, 'Hlášení od zákazníků'),
      h('p', { class: 'popis', style: { marginBottom: '12px' } },
        'Závadu nahlášenou v aplikaci pro zákazníky tady uvidí všichni jako závadu „od zákazníka“ a vyskočí upozornění. Kontakt na zákazníka vidíš jen ty.'),
      h('button', {
        class: 'tl svetle plne',
        onclick: async () => {
          await ctx.data.nahlasitZavadu({ popis: 'Box 2 nebere mince, automat je hned vrací', misto: 'Box 2', kontakt: '777 123 456' });
          toast('Za 2 sekundy přijde hlášení…');
          setTimeout(() => zkontrolujHlaseni(ctx, { hned: true }), 2000);
        },
      }, '🔔 Vyzkoušet hlášení od zákazníka'),
      h('div', { class: 'mezera' }),
      h('button', {
        class: 'tl svetle plne',
        onclick: () => {
          ctx.data.ukazkaSnezeni();
          zapomenHlaskyPosypu(ctx);
          ctx.prejdi('/');
        },
      }, '🌨️ Vyzkoušet upozornění na sníh a posyp (sněží a mrzne)')) : null,
    ctx.data.rezim === 'ukazka' ? h('section', { class: 'karta' },
      h('h2', null, 'Ukázka'),
      h('p', { class: 'popis', style: { marginBottom: '12px' } }, 'Vrátí ukázková data do původního stavu.'),
      h('button', {
        class: 'tl svetle plne',
        onclick: async () => {
          if (await potvrd('Obnovit ukázku?', 'Smažou se všechny tvoje zkušební zápisy.', { ano: 'Obnovit', nebezpecne: true })) {
            ctx.data.reset();
            location.hash = '';
            location.reload();
          }
        },
      }, 'Obnovit ukázková data')) : null);
}
