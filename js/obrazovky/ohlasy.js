// Instagram a Facebook (Více → Instagram a Facebook, Michal 28. 12. 2026): všechno, co čeká na reakci, v jednom seznamu –
// komentáře, soukromé zprávy („Proc nejdou zpravy co nam napisou?“), označení, pozvánky ke spolupráci a recenze – a u každého tři návrhy odpovědi od Claude („Vzdy navrhnout aspon 3
// odpovedi“). Majitel jeden vybere, nebo napíše svoje, klidně jen kousek („At muzu navrhnout odpoved nebo jen casti
// odpovedi“), a Claude z toho udělá tři celé odpovědi. Odejde jen to, co majitel sám odešle. „Prehlizim co se v nem deje“ (o Meta Business Suite): žádné záložky ani filtry, nejnovější nahoře, vyřízené
// sbalené dole. Databáze (db/061) to vydá jen majiteli; koho nepustí, toho appka pošle na úvod.
import { h, ikona, nahrad, panel, potvrd, prazdne, toast } from '../ui.js';
import { hlavicka, obrazovka, pruhUkazky } from './spolecne.js';
import { DRUHY_OHLASU, MAX_OHLAS, STAVY_OHLASU, chybaOdpovedi, claudePise, nazevOhlasu, pocetNavrhu, pocetOhlasu, predChvili, roztridOhlasy, sitOhlasu, vlastniOdpoved,
  zbyvaNaZpravu, zbyvaSlovy } from '../logika.js';
import { kdyNahlaseno } from './hlaseni.js';

const OBNOVIT_MS = 20 * 1000;     // otevřený seznam se sám obnovuje
const CEKAT_NA_NAVRHY_MS = 3000;  // a otevřený ohlas se ptá, jestli už Claude dopsal
const PRANI = [['↻ Jiné', 'Úplně jiné'], ['Kratší', 'Kratší'], ['Vtipnější', 'Vtipnější'], ['Vážnější', 'Vážnější']];   // tlačítko, co dostane Claude
const ZKRATKA = '/ohlasy';
export const OHLAS_VYPADEK = '00000000-0000-4000-8000-000000000061';   // oznámení „nestahuje se“ (db/061) nepatří k žádnému ohlasu

const kdy = (ts) => predChvili(ts) || kdyNahlaseno(ts);
const autor = (o) => o.autor || 'Někdo';
const sit = (o) => sitOhlasu(o)[0];
const jeZprava = (o) => o.druh === 'zprava';
/** „v Instagramu“, „v Messengeru“, „na Facebooku“: kde to jde vyřídit ručně. */
const kde = (o) => (o.sit === 'ig' ? 'v Instagramu' : sitOhlasu(o)[1]);
/** Claude a Meta odpovídají i půl minuty; ať je vidět, že se něco děje, a nejde ťuknout dvakrát. */
async function behem(tlacitko, text, prace) {
  const puvodni = tlacitko.textContent;
  tlacitko.disabled = true;
  tlacitko.textContent = text;
  try { return await prace(); } finally { tlacitko.disabled = false; tlacitko.textContent = puvodni; }
}
const otevritVen = (o, popis = `Otevřít ${kde(o)} ↗`) =>
  (o.odkaz ? h('a', { href: o.odkaz, target: '_blank', rel: 'noopener' }, popis) : null);

function radekOhlasu(ctx, o, otevri) {
  const [znak] = DRUHY_OHLASU[o.druh] || ['💬'];
  const vyrizeno = STAVY_OHLASU[o.stav];
  return h('li', null, h('button', { class: 'radek radek-tl podnet', type: 'button', onclick: () => otevri(o) },
    h('span', { class: `ohlas-znak ${o.sit}`, 'aria-hidden': 'true' }, znak),
    h('div', { class: 'hlavni' },
      h('div', { class: 'vedlejsi' }, h('b', { class: 'podnet-autor' }, autor(o)), ` · ${kdy(o.kdy)}`),
      h('div', { class: 'podnet-text' }, o.text || (o.druh === 'pozvanka' ? 'Pozvánka ke společnému příspěvku' : 'Bez textu')),
      vyrizeno ? [o.odpoved && !['prijato', 'odmitnuto'].includes(o.stav) ? h('div', { class: 'podnet-odpoved' }, o.odpoved) : null,
        h('div', { class: 'podnet-pata' }, h('span', { class: `stitek ${vyrizeno[1]}` }, vyrizeno[0]), h('span', { class: 'vedlejsi' }, sit(o)))]
        : h('div', { class: 'podnet-pata' }, stitekCekani(o), h('span', { class: 'vedlejsi' }, sit(o)))),
    ikona('sipka', 20)));
}
function stitekCekani(o) {
  if (o.stav === 'odesila') return h('span', { class: 'stitek oranzovy' }, '⏳ Odesílá se');
  if (o.druh === 'pozvanka') return h('span', { class: 'stitek modry' }, 'Přijmout, nebo odmítnout?');
  const zbyva = zbyvaNaZpravu(o);
  return [
    zbyva === 0 ? h('span', { class: 'stitek' }, `Už jen ${kde(o)}`) : zbyva !== null && zbyva < 6 * 3600e3 ? h('span', { class: 'stitek oranzovy' }, `Zbývá ${zbyvaSlovy(zbyva)}`) : null,
    claudePise(o) ? h('span', { class: 'stitek modry' }, '✍️ Claude píše návrhy') : o.navrhy ? h('span', { class: 'stitek zeleny' }, pocetNavrhu(o.navrhy.length)) : null,
    o.rada ? h('span', { class: 'ohlas-rada' }, `💡 ${o.rada}`) : null];
}

// ---------- Detail ----------
async function otevriOhlas(ctx, o, napojeni) {
  const zavrel = o.stav === 'novy' || o.stav === 'odesila' ? detailCekajici(ctx, o, napojeni) : detailVyrizeny(ctx, o);
  return await zavrel;
}
/** Konverzace jako v telefonu: vlevo on, vpravo my, dole nejnovější. */
function bubliny(o) {
  const chat = h('div', { class: 'ohlas-chat' }, (o.konverzace?.length ? o.konverzace : [{ my: false, text: o.text }])
    .map((m) => h('div', { class: `ohlas-bublina${m.my ? ' my' : ''}`, 'aria-label': m.my ? 'My' : autor(o) }, m.text || 'Bez textu')));
  setTimeout(() => { chat.scrollTop = chat.scrollHeight; }, 0);
  return [chat, h('p', { class: 'ohlas-pozn ohlas-kde' }, otevritVen(o))];
}
const citace = (o) => (jeZprava(o) ? bubliny(o) : [
  h('blockquote', { class: 'ohlas-text' }, o.text || 'Bez textu'),
  h('p', { class: 'ohlas-pozn ohlas-kde' }, o.doporucuje != null ? `${o.doporucuje ? 'Doporučuje vás' : 'Nedoporučuje vás'}. ` : null,
    o.prispevek ? `Pod příspěvkem „${o.prispevek}“ · ` : null, otevritVen(o)),
]);

const rozepsane = new Map();   // co majitel napsal a ještě neodeslal; jen dokud appka běží, do telefonu se nic neukládá

function detailCekajici(ctx, o, napojeni) {
  if (o.druh === 'pozvanka') return detailPozvanky(ctx, o);
  const pozde = zbyvaNaZpravu(o) === 0;                 // na zprávu pustí Meta odpověď z appky jen 24 hodin
  const jde = Boolean(o.odpovedet_na) && !pozde;       // u pouhého označení na fotce ji nedovolí vůbec
  const claude = Boolean(napojeni?.claude_model);
  let predchozi = '';   // co bylo v políčku, než ho nahradil vybraný návrh nebo nové návrhy
  let piseNove = false;
  let zmeneno = false;
  const chyba = h('div', { class: 'chyba-text', role: 'alert' });
  const text = h('textarea', { class: 'vstup', rows: 3, maxlength: MAX_OHLAS, 'aria-label': 'Odpověď', oninput: () => prekresli(),
    placeholder: claude ? 'Vyber návrh, nebo napiš svoje. Stačí i kousek, Claude ho dopíše.' : 'Napiš odpověď…' });
  text.value = rozepsane.get(o.id) || o.navrh || '';
  // Nejdřív si ohlas přečíst: panel jinak sám skočí do pole a vyjela by klávesnice.
  text.disabled = true;
  setTimeout(() => { text.disabled = false; }, 0);

  // ---------- tři návrhy ----------
  const navrhy = h('div', { class: 'pole ohlas-navrhy' });
  const pracuje = () => piseNove || claudePise(o);
  const vyber = (n) => {
    const t = text.value.trim();
    if (vlastniOdpoved(o, t)) predchozi = text.value;
    text.value = t === n ? predchozi : n;   // druhé ťuknutí výběr zruší a vrátí, co tam bylo rozepsané
    nahrad(chyba);
    prekresli();
    if (text.value) akce.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  const ukazNavrhy = () => {
    const jine = (popis, prani) => h('button', { type: 'button', disabled: piseNove, onclick: () => napisNove(prani) }, popis);
    nahrad(navrhy,
      o.rada ? h('div', { class: 'pruh info' }, '💡', h('div', null, o.rada)) : null,
      o.navrhy ? h('div', { class: 'label' }, 'Vyber návrh') : null,
      (o.navrhy || []).map((n) => h('button', { class: 'ohlas-navrh', type: 'button', onclick: () => vyber(n) }, n)),
      pracuje() ? h('p', { class: 'napoveda', role: 'status' }, `✍️ Claude píše ${o.navrhy ? 'nové tři návrhy' : 'tři návrhy'}. Psát můžeš i sám.`) : null,
      claude && o.navrhy ? h('div', { class: 'vyber ohlas-prani' }, PRANI.map((p) => jine(...p)))
        : claude && !pracuje() ? h('div', { class: 'vyber ohlas-prani' }, jine('✨ Napsat tři návrhy', null)) : null);
    prekresli();
  };
  // Tři nové návrhy z toho, co je v políčku: vybraný návrh, celá vlastní odpověď, nebo jen její kousek
  const napisNove = async (prani = null) => {
    if (piseNove) return;
    const napsano = text.value;
    nahrad(chyba);
    piseNove = true;
    ukazNavrhy();
    navrhy.scrollIntoView({ block: 'start', behavior: 'smooth' });
    try {
      const v = await ctx.data.navrhOhlasu(o.id, { text: napsano, prani });
      Object.assign(o, { navrhy: v.navrhy, rada: v.rada, navrh_od: null });
      zmeneno = true;
      // políčko se vyprázdní, ať místo celé odpovědi omylem neodejde jen ten kousek; zpátky ho vrátí ↩
      if (napsano.trim() && text.value === napsano) { predchozi = napsano; text.value = ''; }
    } catch (e) { nahrad(chyba, e.message || 'Claude teď návrhy nenapsal.'); }
    piseNove = false;
    ukazNavrhy();
  };

  // ---------- odpověď ----------
  const vedle = h('button', { class: 'tl text maly', type: 'button', onclick: () => {
    const ted = text.value;
    if (predchozi && ted !== predchozi) { text.value = predchozi; if (vlastniOdpoved(o, ted)) predchozi = ted; } else {
      predchozi = ted;
      text.value = '';
      text.focus();
    }
    prekresli();
  } });
  const dopsat = h('button', { class: 'tl svetle velke', type: 'button', onclick: () => napisNove() });
  const poslat = h('button', { class: 'tl zelene velke', type: 'button' }, 'Odeslat');
  const hotovo = h('button', { class: 'tl zelene velke plne', type: 'button', hidden: true }, 'Hotovo, odpověděl jsem');
  // Jen označení na fotce nebo zpráva po 24 hodinách: text zkopírovat, otevřít a pak odkliknout
  const rucne = h('a', { class: 'tl velke', href: o.odkaz || '#', target: '_blank', rel: 'noopener', onclick: () => {
    if (text.value.trim()) navigator.clipboard?.writeText(text.value.trim()).then(() => toast(`Text je zkopírovaný, vlož ho do ${jeZprava(o) ? 'zprávy' : 'komentáře'}.`), () => {});
    hotovo.hidden = false;
  } });
  const akce = h('div', { class: 'tlacitka' }, claude ? dopsat : null, jde ? poslat : rucne);
  /** Co se mění s textem v políčku: označený návrh, co dělají tlačítka. */
  function prekresli() {
    const t = text.value.trim();
    text.style.height = 'auto';   // políčko vysoké podle textu, ať je před odesláním vidět celý
    if (text.scrollHeight) text.style.height = `${Math.min(text.scrollHeight + 4, 260)}px`;
    for (const n of navrhy.querySelectorAll('.ohlas-navrh')) n.setAttribute('aria-pressed', String(n.textContent === t));
    const vratit = predchozi && text.value !== predchozi;
    vedle.hidden = !vratit && !t;
    vedle.textContent = vratit ? '↩ Vrátit předchozí' : 'Smazat';
    dopsat.disabled = piseNove || !vlastniOdpoved(o, t);
    dopsat.textContent = piseNove ? 'Píše…' : '✨ Dopsat';
    rucne.textContent = t ? `Zkopírovat a otevřít ${sit(o)}` : `Otevřít ${sit(o)}`;
  }

  return panel({
    titulek: `${DRUHY_OHLASU[o.druh][0]} ${autor(o)}`,
    podtitulek: `${nazevOhlasu(o)} · ${kdy(o.kdy)}`,
    obsah: (zavrit) => {
      const obal = h('div', { class: 'ohlas-detail' });
      const hlava = h('div', null, citace(o));
      // Claude ještě píše: ptát se, dokud návrhy nepřijdou nebo se panel nezavře. Na políčko se nesahá.
      const cekej = async () => {
        if (!obal.isConnected) return;
        if (!piseNove && claudePise(o)) {
          try {
            const x = await ctx.data.ohlas(o.id);
            if (x && !piseNove) { zmeneno ||= x.navrh_od !== o.navrh_od; Object.assign(o, { navrhy: x.navrhy, rada: x.rada, navrh_od: x.navrh_od }); }
          } catch { /* zkusí se znovu */ }
          if (!piseNove) ukazNavrhy();
        }
        if (claudePise(o)) setTimeout(cekej, CEKAT_NA_NAVRHY_MS);
      };
      if (claudePise(o)) setTimeout(cekej, CEKAT_NA_NAVRHY_MS);

      const vyrid = async (stav, zprava) => {
        try { await ctx.data.vyridOhlas(o.id, stav); toast(zprava); zavrit('zmena'); } catch (e) { nahrad(chyba, e.message || 'Nepovedlo se to.'); }
      };
      hotovo.onclick = () => vyrid('rucne', 'Vyřízeno ✓');
      poslat.onclick = async () => {
        const potiz = text.value.trim() ? chybaOdpovedi(text.value, o) : o.navrhy ? 'Nejdřív vyber návrh, nebo napiš odpověď.' : 'Napiš odpověď.';
        nahrad(chyba, potiz);
        if (potiz) return;
        await behem(poslat, 'Posílám…', async () => {
          try {
            const r = await ctx.data.odpovedetOhlas(o.id, text.value, { videl: jeZprava(o) ? o.externi_id : null });
            if (r?.jinde) { ukazRychlejsi(r); return; }
            if (r?.pribylo) { ukazNovou(r.ohlas); return; }
            toast('Odesláno ✓');
            zavrit('zmena');
          } catch (e) { nahrad(chyba, e.message || 'Odeslání se nepovedlo.'); }
        });
      };
      // Než to odešlo, napsal ještě něco: ukázat to a nechat majitele rozhodnout. Claude zatím píše nové návrhy.
      const ukazNovou = (novy) => {
        Object.assign(o, novy, claude ? { navrh_od: new Date().toISOString() } : {});
        zmeneno = true;
        nahrad(hlava, h('div', { class: 'pruh varovani' }, '✉️', h('div', null, h('b', null, 'Mezitím napsal ještě něco. '), 'Tvoje odpověď zatím neodešla. Uprav ji, nebo ji pošli tak, jak je.')), citace(o));
        ukazNavrhy();
        hlava.scrollIntoView({ block: 'start', behavior: 'smooth' });
        if (claude) setTimeout(cekej, CEKAT_NA_NAVRHY_MS);
      };
      // Z profilu už mezitím někdo odpověděl: naše neodešla, ať tam nejsou dvě
      const ukazRychlejsi = (r) => nahrad(obal,
        h('div', { class: 'pruh varovani' }, '⚡', h('div', null, h('b', null, 'Z profilu už někdo odpověděl. '), 'Tvoje odpověď neodešla, ať tam nejsou dvě.')),
        r.text ? h('blockquote', { class: 'ohlas-text' }, r.text) : null,
        h('p', { class: 'ohlas-pozn ohlas-kde' }, r.kdy ? `${kdy(r.kdy)} · ` : null, otevritVen(o)),
        chyba,
        h('div', { class: 'tlacitka' },
          h('button', { class: 'tl svetle velke', type: 'button', onclick: (e) => behem(e.currentTarget, 'Posílám…', async () => {
            try {
              await ctx.data.vyridOhlas(o.id, 'novy');
              await ctx.data.odpovedetOhlas(o.id, text.value, { presto: true });
              toast('Odesláno ✓');
              zavrit('zmena');
            } catch (x) { nahrad(chyba, x.message || 'Odeslání se nepovedlo.'); }
          }) }, 'Poslat i svoji'),
          h('button', { class: 'tl velke', type: 'button', onclick: () => zavrit('zmena') }, 'Nechat tak')));

      ukazNavrhy();
      nahrad(obal, hlava, o.stav === 'odesila'
        ? h('div', { class: 'pruh info' }, '⏳', h('div', null, 'Odpověď se odesílá. Když Meta hned neodpověděla, appka to za pár minut sama ověří. Zatím ji neposílej znovu.'))
        : [navrhy,
          h('div', { class: 'pole' }, h('div', { class: 'ohlas-hlava' }, h('div', { class: 'label' }, 'Odpověď'), vedle), text, chyba),
          jde ? null : h('p', { class: 'ohlas-pozn' }, `${pozde ? 'Od jeho poslední zprávy uplynulo víc než 24 hodin a pak už Meta odpověď z appky nepustí.' : 'Na tohle Meta odpověď z appky nedovolí.'} Text se zkopíruje a vložíš ho přímo ${kde(o)}.`),
          akce, jde ? null : hotovo,
          h('button', { class: 'tl text plne', type: 'button', onclick: () => vyrid('preskoceno', 'Necháno být. Najdeš to dole ve Vyřízených.') }, 'Nechat být')]);
      return obal;
    },
  }).then((v) => {
    if (v !== 'zmena' && vlastniOdpoved(o, text.value)) rozepsane.set(o.id, text.value); else rozepsane.delete(o.id);
    return v || (zmeneno ? 'zmena' : v);
  });
}

function detailPozvanky(ctx, o) {
  const chyba = h('div', { class: 'chyba-text', role: 'alert' });
  return panel({
    titulek: `🤝 ${autor(o)}`,
    podtitulek: `${nazevOhlasu(o)} · ${kdy(o.kdy)}`,
    obsah: (zavrit) => {
      const vyrid = (prijmout) => (e) => behem(e.currentTarget, 'Posílám…', async () => {
        try { await ctx.data.vyriditPozvanku(o.id, prijmout); toast(prijmout ? 'Přijato ✓' : 'Odmítnuto'); zavrit('zmena'); } catch (x) { nahrad(chyba, x.message || 'Nepovedlo se to.'); }
      });
      return h('div', { class: 'ohlas-detail' }, citace(o),
        h('p', { class: 'popis' }, 'Když ji přijmeš, příspěvek se ukáže i na profilu myčky a uvidí ho sledující obou.'), chyba,
        o.stav === 'odesila' ? h('div', { class: 'pruh info' }, '⏳', 'Odesílá se, appka to za chvíli ověří.')
          : [h('div', { class: 'tlacitka' }, h('button', { class: 'tl svetle velke', type: 'button', onclick: vyrid(false) }, 'Odmítnout'),
            h('button', { class: 'tl zelene velke', type: 'button', onclick: vyrid(true) }, 'Přijmout')),
          h('button', { class: 'tl text plne', type: 'button', onclick: async () => {
            try { await ctx.data.vyridOhlas(o.id, 'preskoceno'); toast('Necháno být.'); zavrit('zmena'); } catch (x) { nahrad(chyba, x.message); }
          } }, 'Nechat být')]);
    },
  });
}

function detailVyrizeny(ctx, o) {
  const [stav, barva] = STAVY_OHLASU[o.stav] || ['', ''];
  const vratit = ['rucne', 'preskoceno', 'jinde'].includes(o.stav) && o.druh !== 'pozvanka';
  return panel({
    titulek: `${(DRUHY_OHLASU[o.druh] || ['💬'])[0]} ${autor(o)}`,
    podtitulek: `${nazevOhlasu(o)} · ${kdy(o.kdy)}`,
    obsah: (zavrit) => h('div', { class: 'ohlas-detail' }, citace(o),
      h('p', null, h('span', { class: `stitek ${barva}` }, stav), o.vyrizeno ? h('span', { class: 'vedlejsi' }, ` ${kdy(o.vyrizeno)}`) : null),
      o.odpoved && !['prijato', 'odmitnuto'].includes(o.stav) ? h('div', { class: 'podnet-odpoved' }, o.odpoved) : null,
      vratit ? h('button', { class: 'tl svetle plne', type: 'button', style: { marginTop: '14px' }, onclick: async () => {
        try { await ctx.data.vyridOhlas(o.id, 'novy'); zavrit('zmena'); } catch (e) { toast(e.message || 'Nepovedlo se to.', 'chyba'); }
      } }, 'Vrátit mezi čekající') : null),
  });
}

// ---------- Připojení a nastavení ----------
/** Políčko na token nebo klíč. Uloží se do trezoru databáze a appka ho zpátky nedostane. */
function formularTajneho({ popisek, placeholder, tlacitko, ceka, ulozit }) {
  const vstup = h('input', { class: 'vstup', type: 'password', autocomplete: 'off', spellcheck: 'false', autocapitalize: 'off', placeholder, 'aria-label': popisek });
  const poslat = h('button', { class: 'tl zelene', type: 'submit' }, tlacitko);
  const stav = h('div', { class: 'chyba-text', role: 'alert' });
  return h('form', { class: 'ucet-formular', onsubmit: async (e) => {
    e.preventDefault();
    const hodnota = vstup.value.trim();
    if (!hodnota) { nahrad(stav, 'Nejdřív to sem vlož.'); return; }
    nahrad(stav, h('span', { class: 'ucet-ceka' }, ceka));
    await behem(poslat, 'Zkouším…', async () => {
      try { if (await ulozit(hodnota, stav)) vstup.value = ''; } catch (x) { nahrad(stav, x.message || 'Nepovedlo se to.'); }
    });
  } }, h('div', { class: 'ucet-radek-formulare' }, vstup, poslat), stav);
}
const ven = (adresa, text) => h('a', { href: adresa, target: '_blank', rel: 'noopener' }, text);
const OPRAVNENI = 'business_management, pages_show_list, pages_read_engagement, pages_read_user_content, pages_manage_engagement, pages_manage_metadata, pages_messaging, instagram_basic, '
  + 'instagram_manage_comments, instagram_manage_messages, ads_read';

function formularMety(ctx, obnov) {
  const pripoj = async (token, stav, stranka = null) => {
    const v = await ctx.data.pripojMetu(token, stranka);
    if (v?.vyber) {   // token vidí víc stránek s Instagramem
      nahrad(stav, h('span', { class: 'ucet-ceka' }, 'Kterou stránku připojit?'), h('div', { class: 'vyber' }, v.vyber.map((s) => h('button', { type: 'button',
        onclick: async () => { try { await pripoj(token, stav, s.id); } catch (e) { nahrad(stav, e.message); } } }, `${s.jmeno} (@${s.ig})`))));
      return false;
    }
    toast(`Připojeno: @${v.ig}. ${v.novych ? `Čeká ${pocetOhlasu(v.novych)}.` : 'Nic nečeká.'}`);
    await obnov();
    return true;
  };
  return formularTajneho({ popisek: 'Token od Mety', placeholder: 'Token (začíná EAA)', tlacitko: 'Připojit', ceka: 'Zkouším, co je přes něj vidět. Trvá to až minutu.', ulozit: pripoj });
}
function kartaMety(ctx, obnov) {
  return h('section', { class: 'karta' },
    h('h2', null, '1. Připojit Instagram a Facebook'),
    h('p', { class: 'popis' }, 'Dělá se to jen jednou a na počítači.'),
    h('ol', { class: 'ucet-kroky' },
      h('li', null, 'Na ', ven('https://developers.facebook.com/apps/creation/', 'developers.facebook.com'), ' založ aplikaci. Zaškrtni ', h('b', null, 'Manage everything on your Page'), ', ',
        h('b', null, 'Manage messaging & content on Instagram'), ' a ', h('b', null, 'Engage with customers on Messenger from Meta'), ', vyber firmu myčky a nakonec dej ', h('b', null, 'Publish'), '.'),
      h('li', null, 'V ', ven('https://business.facebook.com/settings/system-users', 'nastavení firmy'), ' přidej ', h('b', null, 'System user'), ' a přiřaď mu aplikaci, stránku i Instagram myčky, u všeho s plným přístupem.'),
      h('li', null, 'Dej ', h('b', null, 'Generate token'), ', platnost ', h('b', null, 'Never'), ' a zaškrtni: ', h('code', { class: 'ohlas-kod' }, OPRAVNENI)),
      h('li', null, 'V telefonu v Instagramu myčky otevři Nastavení → Zprávy a odpovědi na příběhy → Propojené nástroje a zapni ', h('b', null, 'Povolit přístup ke zprávám'), ' (Allow Access to Messages).'),
      h('li', null, 'Token zkopíruj a vlož sem. Nikam jinam ho neposílej.')),
    formularMety(ctx, obnov),
    h('p', { class: 'ohlas-pozn' }, 'Uloží se do trezoru databáze a appka ho už nikdy neukáže.'));
}
const formularClaude = (ctx, obnov) => formularTajneho({ popisek: 'Klíč ke Claude', placeholder: 'Klíč (začíná sk-ant-)', tlacitko: 'Zapnout', ceka: 'Zkouším klíč…',
  ulozit: async (klic, stav) => {
    const v = await ctx.data.klicClaude(klic);
    if (v?.ok) toast(`Návrhy píše ${v.model} ✓`); else nahrad(stav, v?.message || 'Klíč je uložený, ale psát zatím nejde.');
    await obnov();
    return true;
  } });
function kartaClaude(ctx, obnov, poradi = '') {
  return h('section', { class: 'karta' },
    h('h2', null, `${poradi}Zapnout návrhy od Claude`),
    h('p', { class: 'popis' }, 'Ke každému ohlasu dostaneš tři. Píše je nejnovější Opus na Extra z kreditu, který máš v ceně plánu Max. Kartu nechce.'),
    h('ol', { class: 'ucet-kroky' },
      h('li', null, 'V ', ven('https://claude.ai/settings/billing', 'Claude → Settings → Billing'), ' najdi ', h('b', null, 'API credits'), ' a propoj organizaci.'),
      h('li', null, 'Na ', ven('https://platform.claude.com/keys/api-keys', 'platform.claude.com'), ' dej ', h('b', null, 'Create key'), ', Scope ', h('b', null, 'Default'), ' a platnost ', h('b', null, 'Never'), '.'),
      h('li', null, 'Klíč zkopíruj a vlož sem.')),
    formularClaude(ctx, obnov),
    h('p', { class: 'ohlas-pozn' }, 'Claude dostane text komentáře nebo zprávy a co k tomu napíšeš ty, ne kdo to píše. Sám nic neodešle.'));
}
const SITE_ZPRAV = [['ig', 'Zprávy na Instagramu'], ['fb', 'Zprávy v Messengeru']];
/** Proč zprávy nechodí a co s tím. V Messengeru nemusí nikdo psát, tam prázdno nevadí. */
const zpravyNechodi = (n) => SITE_ZPRAV.filter(([s]) => n.zpravy?.[s]?.chyba && (s === 'ig' || n.zpravy[s].ok === false || n.zpravy[s].konverzaci))
  .map(([s, nazev]) => h('div', { class: 'pruh info' }, '✉️', h('div', null, h('b', null, `${nazev} zatím nechodí. `), n.zpravy[s].chyba)));
function kartaNastaveni(ctx, n, obnov) {
  const vNoci = h('input', { type: 'checkbox', role: 'switch', checked: n.v_noci !== false, onchange: async () => {
    try { await ctx.data.ohlasyVNoci(vNoci.checked); toast('Uloženo'); } catch (e) { vNoci.checked = !vNoci.checked; toast(e.message || 'Nepovedlo se to.', 'chyba'); }
  } });
  const zpravy = SITE_ZPRAV.filter(([s]) => n.zpravy?.[s]).map(([s, nazev]) => `${nazev} ${n.zpravy[s].konverzaci ? 'chodí' : 'nechodí'}.`).join(' ');
  return h('details', { class: 'karta podnety-vyrizene ohlasy-nastaveni' },
    h('summary', null, '⚙️ Nastavení a připojení'),
    h('label', { class: 'prepinac' }, h('span', null, 'Oznámení i večer a v noci'), vNoci),
    h('p', { class: 'ohlas-pozn' }, `Připojeno: @${n.ig_jmeno || '–'} a ${n.fb_jmeno || '–'}. ${n.token_do ? `Token platí do ${kdyNahlaseno(n.token_do)}. ` : ''}${zpravy ? `${zpravy} ` : ''}Návrhy: ${n.claude_model || 'vypnuté'}.`),
    n.varovani ? h('div', { class: 'pruh varovani', style: { whiteSpace: 'pre-line' } }, 'ℹ️', h('div', null, n.varovani)) : null,
    h('div', { class: 'ohlas-nadpis' }, 'Nový token od Mety'), formularMety(ctx, obnov),
    n.claude_model ? [h('div', { class: 'ohlas-nadpis' }, 'Nový klíč ke Claude'), formularClaude(ctx, obnov)] : null,
    h('button', { class: 'tl text', type: 'button', style: { color: 'var(--cervena)' }, onclick: async () => {
      if (!await potvrd('Odpojit Instagram a Facebook?', 'Token se smaže a nic nového se nestáhne. Co už tu je, zůstane.', { ano: 'Odpojit', nebezpecne: true })) return;
      try { await ctx.data.odpojMetu(); toast('Odpojeno'); await obnov(); } catch (e) { toast(e.message || 'Nepovedlo se to.', 'chyba'); }
    } }, 'Odpojit'));
}

export async function obrazovkaOhlasy(ctx) {
  let data = await ctx.data.ohlasy();
  if (!data) { ctx.prejdi('/'); return h('div'); }
  const telo = h('div');
  let vyrizeneOtevrene = false;
  const obnov = async () => {
    try { data = await ctx.data.ohlasy() || data; } catch { return; /* zůstane, co bylo */ }
    vykresli();
  };
  const otevri = async (o) => { if (await otevriOhlas(ctx, { ...o }, data.napojeni)) await obnov(); };

  function pruhStavu(n) {
    const zkontroluj = h('button', { class: 'tl svetle maly', type: 'button', onclick: async (e) => {
      const tl = e.currentTarget;
      try { const v = await behem(tl, 'Kontroluji…', () => ctx.data.stahniOhlasy()); toast(v?.novych ? `Nově čeká ${pocetOhlasu(v.novych)}.` : 'Nic nového.'); } catch (x) { ctx.chyba(x); }
      await obnov();
    } }, '↻ Zkontrolovat');
    return h('div', { class: 'ucet-stazeno' }, h('span', null, n.posledni_uspech ? `Zkontrolováno ${kdy(n.posledni_uspech)}` : 'Zatím nezkontrolováno'), zkontroluj);
  }
  function vykresli() {
    const n = data.napojeni;
    const { cekaji, vyrizene } = roztridOhlasy(data.seznam);
    nahrad(telo,
      n.pripojeno && n.chyba ? h('div', { class: 'pruh chyba' }, '⚠️', h('div', null, n.chyba)) : null,
      n.pripojeno && n.claude_chyba ? h('div', { class: 'pruh varovani' }, '✍️', h('div', null, n.claude_chyba)) : null,
      n.pripojeno ? zpravyNechodi(n) : null,
      n.pripojeno ? null : kartaMety(ctx, obnov),
      n.pripojeno || cekaji.length ? h('section', { class: 'karta ohlasy-cekaji' },
        h('h2', null, 'Čeká na reakci', cekaji.length ? h('span', { class: 'pocet' }, String(cekaji.length)) : null),
        n.pripojeno ? pruhStavu(n) : null,
        cekaji.length ? h('ul', { class: 'seznam' }, cekaji.map((o) => radekOhlasu(ctx, o, otevri))) : prazdne('🎉', 'Všechno je vyřízené.')) : null,
      n.claude_model ? null : kartaClaude(ctx, obnov, n.pripojeno ? '' : '2. '),
      vyrizene.length ? h('details', { class: 'karta podnety-vyrizene', open: vyrizeneOtevrene, ontoggle: (e) => { vyrizeneOtevrene = e.target.open; } },
        h('summary', null, `Vyřízené (${vyrizene.length})`),
        h('ul', { class: 'seznam' }, vyrizene.slice(0, 60).map((o) => radekOhlasu(ctx, o, otevri)))) : null,
      n.pripojeno ? kartaNastaveni(ctx, n, obnov) : null);
  }
  vykresli();

  // Otevřený seznam se obnovuje sám; když je otevřený detail nebo se něco vyplňuje, nechá se být.
  const casovac = setInterval(() => {
    if (!telo.isConnected) { clearInterval(casovac); return; }
    const pise = telo.contains(document.activeElement) && document.activeElement.matches('input');
    if (document.visibilityState === 'visible' && !document.querySelector('.zaclona') && !pise && !telo.querySelector('.ohlasy-nastaveni[open]')) obnov();
  }, OBNOVIT_MS);

  // Klepnutí na oznámení v telefonu nebo na kartu na úvodu: #/ohlasy?ohlas=…
  const otevrit = ctx.parametry().get('ohlas');
  if (otevrit) {
    try { history.replaceState(null, '', `#${ZKRATKA}`); } catch { /* bez historie */ }
    const o = data.seznam.find((x) => x.id === otevrit);
    if (o) setTimeout(() => otevri(o), 50);
  }
  return h('div', null,
    hlavicka(ctx, 'Instagram a Facebook', { zpet: '/vice', pod: 'Vidíš to jen ty' }),
    obrazovka(pruhUkazky(ctx), telo));
}

/** Karta na úvodu, jen pro majitele: kolik toho čeká a jak dlouho. Bez textu a jmen, úvod vidí i ten, kdo stojí vedle. */
export function kartaOhlasu(ctx, ohlasy) {
  const cekaji = ohlasy?.seznam || [];
  if (!cekaji.length) return null;
  return h('section', { class: 'karta ohlasy-dnes' },
    h('h2', null, '📸 Čeká na tvoji reakci', h('span', { class: 'pocet' }, String(cekaji.length))),
    h('ul', { class: 'seznam' }, cekaji.slice(0, 3).map((o) => h('li', null, h('a', { class: 'radek karta-odkaz', href: `#${ZKRATKA}?ohlas=${o.id}` },
      h('div', { class: 'hlavni' }, h('div', { class: 'nazev' }, nazevOhlasu(o)), h('div', { class: 'vedlejsi' }, kdy(o.kdy))), ikona('sipka', 20))))),
    cekaji.length > 3 ? h('a', { class: 'tl svetle plne', href: `#${ZKRATKA}`, style: { marginTop: '10px' } }, `Všechny (${cekaji.length})`) : null);
}
