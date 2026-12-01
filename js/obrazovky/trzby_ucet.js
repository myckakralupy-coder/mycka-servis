// Banka (Tržby → Banka, Michal 1. 12.): bankovní účet u Fio jen ke čtení – zůstatek k libovolnému dni, měsíce
// od nejnovějšího (příjmy, výdaje, zůstatek na začátku a konci) a po rozbalení jednotlivé platby.
// Pohyby stahuje funkce fio s tokenem „Pouze sledovat účet“ (uložený v trezoru databáze, appka ho zpátky nedostane):
// při otevření, je-li poslední stažení starší než hodinu, a dvakrát denně samo. Appka pohyby jen čte.
import { h, potvrd, toast, nahrad } from '../ui.js';
import { hlavicka, obrazovka, pruhUkazky } from './spolecne.js';
import {
  prehledUctu, formatHalere, naHalere, popisPohybu, formatDatum, pridejDny, NAZVY_MESICU, FIO_BEZ_ODEMCENI_DNI,
} from '../logika.js';
import { rokZAdresy, navigaceTrzeb, velke, kdy, datumKratce } from './trzby_spolecne.js';

const STAHNOUT_PO_MIN = 60;
const NA_STRANKU = 150;
let posledniAutomaticke = 0;

export async function obrazovkaUctu(ctx) {
  const rok = rokZAdresy(ctx);
  let data;
  try {
    data = await ctx.data.ucet(rok);
  } catch (e) {
    // Databáze ještě nemá tabulky účtu (změna čeká na potvrzení) – místo technické chyby srozumitelná věta.
    if (!/ucet_|PGRST205|schema cache/i.test(e?.message || '')) throw e;
    return h('div', null, hlavicka(ctx, 'Tržby', { pod: 'Jen pro tebe – zaměstnanci je nevidí' }),
      obrazovka(navigaceTrzeb('banka', rok, 'bankovní účet Fio'),
        h('div', { class: 'karta prazdne' }, 'Účet se ještě připravuje – v databázi chybí poslední krok. Zkuste to za chvíli.')));
  }
  const stav = data.stav;
  const prehled = prehledUctu({ rok, ...data, dnes: ctx.dnes });
  const pripojeno = Boolean(stav?.pripojeno);
  const maData = Boolean(stav?.stazeno_do);
  const smiStahovat = ctx.spravce && pripojeno && ctx.data.rezim !== 'ukazka';

  const radekStavu = h('div', { class: 'ucet-stazeno' });
  const ukazStav = (s) => nahrad(radekStavu,
    h('span', null, [s?.ucet ? `Účet ${s.ucet}` : null, s?.stazeno_do ? `staženo do ${formatDatum(s.stazeno_do, true)}` : null,
      s?.posledni_uspech ? `(${kdy(s.posledni_uspech)})` : null].filter(Boolean).join(' · ')),
    smiStahovat ? h('button', { class: 'tl svetle maly', type: 'button', onclick: (e) => stahnout(e.currentTarget) }, '↻ Stáhnout teď') : null);
  async function stahnout(tlacitko, { tise = false } = {}) {
    if (tlacitko) { tlacitko.disabled = true; tlacitko.textContent = 'Stahuji z Fio…'; }
    try {
      const v = await ctx.data.stahniFio();
      const cesta = location.hash.split('?')[0];
      if (!/^#\/trzby\/(banka|ucet)/.test(cesta)) return;
      if (!tise || v?.novych) toast(v?.novych ? `Z Fio přišly nové platby: ${v.novych}.` : 'Staženo, nic nového.');
      // Nepřekreslovat, když má správce rozbalený měsíc (zavřel by se mu); stačí čerstvý řádek se stavem.
      if (!document.querySelector('.ucet-mesic[open]')) ctx.obnov();
      else ukazStav({ ...stav, stazeno_do: v?.do || stav?.stazeno_do, posledni_uspech: new Date().toISOString() });
    } catch (e) {
      if (!tise) ctx.chyba(e);
      if (tlacitko) { tlacitko.disabled = false; tlacitko.textContent = '↻ Stáhnout teď'; }
    }
  }
  ukazStav(stav);

  // Při otevření stáhnout na pozadí, když je poslední stažení starší než hodinu (Fio dovolí jedno volání za 30 s).
  if (smiStahovat && !ctx.data.offline) {
    const stare = !stav.posledni_uspech || Date.now() - Date.parse(stav.posledni_uspech) > STAHNOUT_PO_MIN * 60000;
    const zkouseno = stav.posledni_pokus && Date.now() - Date.parse(stav.posledni_pokus) < 5 * 60000;
    if (stare && !zkouseno && Date.now() - posledniAutomaticke > 5 * 60000) {
      posledniAutomaticke = Date.now();
      setTimeout(() => stahnout(null, { tise: true }), 300);
    }
  }

  return h('div', null,
    hlavicka(ctx, 'Tržby', { pod: 'Jen pro tebe – zaměstnanci je nevidí' }),
    obrazovka(
      pruhUkazky(ctx),
      navigaceTrzeb('banka', rok, maData ? `pohyby od ${formatDatum(pridejDny(stav.historie_od, 1), true)}` : 'bankovní účet Fio'),
      stav?.chyba ? h('div', { class: 'pruh chyba' }, '⚠️', h('div', null, stav.chyba)) : null,
      !pripojeno ? kartaPripojeni(ctx, { maData }) : null,
      maData ? kartaZustatku(ctx, { stav, data, radekStavu }) : null,
      maData ? kartaRoku(rok, prehled) : null,
      maData ? h('div', { class: 'ucet-mesice' }, prehled.mesice.length
        ? prehled.mesice.map((m) => kartaMesice(ctx, m))
        : h('div', { class: 'karta prazdne' }, `Za rok ${rok} nejsou stažené žádné pohyby.`)) : null,
      maData && smiStahovat ? kartaHistorie(ctx, { stav }) : null,
      ctx.spravce && pripojeno ? kartaTokenu(ctx, stav) : null));
}

// ---------- Připojení (token z internetbankingu Fio) ----------
/** Políčko na token s tlačítkem: ověří ho u Fio přes funkci fio a rovnou stáhne poslední 3 měsíce. */
function formularTokenu(ctx, popisTlacitka) {
  const vstup = h('input', {
    class: 'vstup', type: 'password', autocomplete: 'off', spellcheck: 'false', autocapitalize: 'off',
    placeholder: 'Token z Fio (64 znaků)', 'aria-label': 'Token z internetbankingu Fio',
  });
  const tlacitko = h('button', { class: 'tl zelene', type: 'submit' }, popisTlacitka);
  const chybaText = h('div', { class: 'chyba-text', role: 'alert' });
  return h('form', {
    class: 'ucet-formular',
    onsubmit: async (e) => {
      e.preventDefault();
      nahrad(chybaText);
      if (!vstup.value.trim()) { nahrad(chybaText, 'Vložte token.'); return; }
      tlacitko.disabled = true;
      tlacitko.textContent = 'Ověřuji u Fio…';
      nahrad(chybaText, h('span', { class: 'ucet-ceka' }, 'Fio odpovídá pomalu, může to trvat až minutu.'));
      try {
        const v = await ctx.data.pripojFio(vstup.value);
        nahrad(chybaText);
        vstup.value = '';
        toast(`Účet připojený. Staženo ${v?.pohybu ?? 0} plateb za poslední 3 měsíce.`);
        ctx.obnov();
      } catch (chyba) {
        nahrad(chybaText, chyba.message || 'Připojení se nepovedlo.');
        tlacitko.disabled = false;
        tlacitko.textContent = popisTlacitka;
      }
    },
  }, h('div', { class: 'ucet-radek-formulare' }, vstup, tlacitko), chybaText);
}

function kartaPripojeni(ctx, { maData }) {
  if (!ctx.spravce) {
    return h('div', { class: 'karta prazdne' }, maData ? 'Účet je odpojený – ukazuji, co se stáhlo dřív.' : 'Bankovní účet zatím není připojený.');
  }
  return h('section', { class: 'karta ucet-pripojit' },
    h('h2', null, '🏦 Připojit účet Fio'),
    h('p', { class: 'popis' }, maData ? 'Účet je odpojený, stažené pohyby zůstaly. Pro nové vložte token znovu.'
      : 'Výpis plateb po měsících, příjmy, výdaje a zůstatek k libovolnému dni – rovnou z banky.'),
    h('ol', { class: 'ucet-kroky' },
      h('li', null, 'V internetbankingu Fio otevřete ', h('b', null, 'Nastavení → API'), ' a klikněte na ', h('b', null, 'Přidat token'), '.'),
      h('li', null, 'Vyberte účet myčky, práva ', h('b', null, 'Pouze sledovat účet'), ', platnost 180 dní a zaškrtněte automatické prodlužování. Potvrďte.'),
      h('li', null, 'Počkejte 5 minut (Fio token zapíná), pak ho zkopírujte a vložte sem.')),
    formularTokenu(ctx, 'Připojit účet'),
    h('p', { class: 'vedlejsi' }, 'S tímhle tokenem jde jen číst – zaplatit ani nic změnit nejde. Uloží se do trezoru databáze '
      + 'a appka ho už nikdy neukáže.'));
}

// ---------- Zůstatek k libovolnému dni ----------
function kartaZustatku(ctx, { stav, data, radekStavu }) {
  const nejpozdeji = stav.stazeno_do;
  const vstup = h('input', {
    class: 'vstup ucet-datum', type: 'date', value: nejpozdeji, max: nejpozdeji, min: stav.historie_od || undefined,
    'aria-label': 'Den, ke kterému ukázat zůstatek',
  });
  const vysledek = h('div', { class: 'ucet-zustatek-blok', 'aria-live': 'polite' });
  const ukaz = async () => {
    const den = vstup.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(den)) return;
    const mistni = data.zustatky.find((z) => String(z.datum).slice(0, 10) === den);
    let z = mistni ?? null;
    if (!mistni) {
      nahrad(vysledek, h('div', { class: 'vedlejsi' }, 'Načítám…'));
      try { z = await ctx.data.zustatekUctu(den); } catch (e) { nahrad(vysledek, h('div', { class: 'chyba-text' }, e.message)); return; }
    }
    if (vstup.value !== den) return;
    if (!z) {
      nahrad(vysledek,
        h('div', { class: 'ucet-zustatek nezname' }, '–'),
        h('div', { class: 'vedlejsi' }, den > nejpozdeji ? `Staženo je zatím do ${formatDatum(nejpozdeji, true)}.`
          : 'Ten den stažený není. Starší pohyby jdou stáhnout dole v „Starší pohyby“.'));
      return;
    }
    nahrad(vysledek,
      h('div', { class: 'ucet-zustatek' }, formatHalere(naHalere(z.zustatek))),
      h('div', { class: 'vedlejsi' }, `na konci dne ${formatDatum(den, true)}${den === ctx.dnes ? ' (dnes, zatím)' : ''}`));
  };
  vstup.addEventListener('change', ukaz);
  ukaz();
  return h('section', { class: 'karta ucet-stav' },
    h('div', { class: 'ucet-hlava' }, h('h2', null, '🏦 Stav účtu'), vstup),
    vysledek,
    radekStavu);
}

// ---------- Rok a měsíce ----------
function kartaRoku(rok, prehled) {
  if (!prehled.mesice.length) return null;
  const neuplny = prehled.mesice.some((m) => !m.cely) || prehled.mesice.at(-1).mesic !== 1;
  return h('section', { class: 'karta ucet-rok' },
    h('div', { class: 'trzby-velke' },
      h('div', null, h('span', null, `Příjmy ${rok}`), h('b', { class: 'ucet-plus' }, formatHalere(prehled.rok.prijmy, { znamenko: true }))),
      h('div', { class: 'ucet-vydaje' }, h('span', null, `Výdaje ${rok}`), h('b', { class: 'ucet-minus' }, formatHalere(-prehled.rok.vydaje)))),
    h('dl', { class: 'udaje' },
      h('div', null, h('dt', null, 'Rozdíl'), h('dd', null, formatHalere(prehled.rok.saldo, { znamenko: true }))),
      h('div', null, h('dt', null, 'Plateb'), h('dd', null, String(prehled.rok.pocet)))),
    neuplny ? h('p', { class: 'ucet-rok-pozn' }, 'Jen za stažené dny.') : null);
}

function kartaMesice(ctx, m) {
  const obsah = h('div', { class: 'ucet-pohyby' });
  let nacteno = false;
  const nazev = velke(NAZVY_MESICU[m.mesic - 1]);
  const stitky = [
    m.probiha ? h('span', { class: 'stitek' }, 'probíhá') : null,
    !m.cely && m.stazenoOd ? h('span', { class: 'stitek oranzovy' }, `od ${datumKratce(m.stazenoOd)}`) : null,
    !m.cely && !m.stazenoOd ? h('span', { class: 'stitek oranzovy' }, 'neúplný') : null,
  ];
  const nacti = async () => {
    if (nacteno) return;
    nacteno = true;
    nahrad(obsah, h('p', { class: 'vedlejsi' }, 'Načítám platby…'));
    try {
      const pohyby = await ctx.data.pohybyUctu(m.od, m.do);
      vykresliPohyby(obsah, pohyby, m);
    } catch (e) {
      nacteno = false;
      nahrad(obsah, h('p', { class: 'chyba-text' }, e.message || 'Platby se nenačetly.'));
    }
  };
  return h('details', { class: 'karta trzby-oddil ucet-mesic', ontoggle: (e) => { if (e.currentTarget.open) nacti(); } },
    h('summary', null,
      h('span', { class: 'ucet-mesic-nazev' }, h('b', null, nazev), ...stitky),
      h('span', { class: 'ucet-mesic-cisla' },
        h('span', { class: 'ucet-plus' }, formatHalere(m.prijmy, { znamenko: true })),
        h('span', { class: 'ucet-minus' }, formatHalere(-m.vydaje)),
        m.zustatekKonec != null ? h('small', null, `${m.probiha ? 'teď' : 'na konci'} ${formatHalere(m.zustatekKonec)}`) : null)),
    obsah);
}

function vykresliPohyby(obsah, pohyby, m) {
  const souhrn = h('div', { class: 'ucet-souhrn-mesice' },
    m.zustatekZacatek != null ? h('span', null, 'Na začátku ', h('b', null, formatHalere(m.zustatekZacatek))) : null,
    h('span', null, 'Rozdíl ', h('b', null, formatHalere(m.saldo, { znamenko: true }))),
    m.zustatekKonec != null ? h('span', null, m.probiha ? 'Teď ' : 'Na konci ', h('b', null, formatHalere(m.zustatekKonec))) : null);
  if (!pohyby.length) { nahrad(obsah, souhrn, h('p', { class: 'vedlejsi' }, 'Žádné platby.')); return; }
  const seznam = h('ul', { class: 'ucet-seznam' });
  let zobrazeno = 0;
  const dalsi = h('button', { class: 'tl svetle', type: 'button', style: { width: '100%' } });
  const pridej = () => {
    for (const p of pohyby.slice(zobrazeno, zobrazeno + NA_STRANKU)) {
      const halere = naHalere(p.castka);
      const { nazev, podrobnosti } = popisPohybu(p);
      seznam.append(h('li', { class: 'ucet-pohyb' },
        h('span', { class: 'ucet-pohyb-den' }, datumKratce(String(p.datum).slice(0, 10))),
        h('span', { class: 'ucet-pohyb-popis' }, h('b', null, nazev), podrobnosti ? h('small', null, podrobnosti) : null),
        h('b', { class: `ucet-pohyb-castka ${halere < 0 ? 'ucet-minus' : 'ucet-plus'}` }, formatHalere(halere, { znamenko: true }))));
    }
    zobrazeno = Math.min(pohyby.length, zobrazeno + NA_STRANKU);
    dalsi.textContent = `Další platby (${pohyby.length - zobrazeno})`;
    dalsi.hidden = zobrazeno >= pohyby.length;
  };
  dalsi.addEventListener('click', pridej);
  pridej();
  nahrad(obsah, souhrn, seznam, dalsi);
}

// ---------- Starší historie (Fio ji pustí 10 minut po odemčení) ----------
function kartaHistorie(ctx, { stav }) {
  const nejstarsi = pridejDny(stav.historie_od, 1);
  // Nabídnout 1. leden roku, ve kterém historie začíná (když začíná 1. ledna, tak o rok dřív).
  const leden = `${nejstarsi.slice(0, 4)}-01-01`;
  const vychozi = leden < nejstarsi ? leden : `${Number(nejstarsi.slice(0, 4)) - 1}-01-01`;
  const vstup = h('input', { class: 'vstup', type: 'date', value: vychozi, max: pridejDny(nejstarsi, -1), 'aria-label': 'Stáhnout pohyby od' });
  const tlacitko = h('button', { class: 'tl svetle', type: 'submit' }, 'Stáhnout starší');
  const vysledek = h('div', { role: 'status' });
  const bezOdemceni = pridejDny(ctx.dnes, -FIO_BEZ_ODEMCENI_DNI);
  return h('details', { class: 'karta trzby-oddil' },
    h('summary', null, h('span', { 'aria-hidden': 'true' }, '🗂️'), h('span', { class: 'trzby-oddil-nazev' }, 'Starší pohyby'),
      h('small', null, `od ${formatDatum(nejstarsi, true)}`)),
    h('p', { class: 'popis' }, `Pohyby máme od ${formatDatum(nejstarsi, true)}. Fio bez odemčení pustí jen posledních 90 dní (od ${formatDatum(bezOdemceni, true)}).`),
    h('ol', { class: 'ucet-kroky' },
      h('li', null, 'V internetbankingu Fio: ', h('b', null, 'Nastavení → API'), ', u tokenu klikněte na zámek 🔒 a potvrďte.'),
      h('li', null, 'Do 10 minut tady vyberte, odkdy stáhnout, a klepněte na Stáhnout starší.')),
    h('form', {
      class: 'ucet-formular',
      onsubmit: async (e) => {
        e.preventDefault();
        if (!vstup.value) return;
        tlacitko.disabled = true;
        tlacitko.textContent = 'Stahuji…';
        nahrad(vysledek);
        try {
          const v = await ctx.data.stahniFio(vstup.value);
          toast(`Staženo ${v?.pohybu ?? 0} plateb od ${formatDatum(v?.od || vstup.value, true)}.`);
          ctx.obnov();
        } catch (chyba) {
          nahrad(vysledek, h('div', { class: 'chyba-text' }, chyba.message || 'Stažení se nepovedlo.'));
          tlacitko.disabled = false;
          tlacitko.textContent = 'Stáhnout starší';
        }
      },
    }, h('div', { class: 'ucet-radek-formulare' }, vstup, tlacitko)),
    vysledek);
}

// ---------- Token: nový nebo odpojit ----------
function kartaTokenu(ctx, stav) {
  return h('details', { class: 'karta trzby-oddil' },
    h('summary', null, h('span', { 'aria-hidden': 'true' }, '🔑'), h('span', { class: 'trzby-oddil-nazev' }, 'Token Fio'),
      h('small', null, `připojeno ${formatDatum(String(stav.pripojeno).slice(0, 10), true)}`)),
    h('p', { class: 'popis' }, 'Token platí nejvýš 180 dní. S automatickým prodlužováním se prodlouží při každém přihlášení '
      + 'do internetbankingu. Když vyprší, appka to ukáže nahoře – pak vložte nový.'),
    formularTokenu(ctx, 'Vložit nový token'),
    h('button', {
      class: 'tl svetle ucet-odpojit', type: 'button',
      onclick: async () => {
        if (!await potvrd('Odpojit účet Fio?', 'Token se smaže a nové platby se přestanou stahovat. Stažené pohyby zůstanou.', { ano: 'Odpojit', nebezpecne: true })) return;
        try {
          await ctx.data.odpojFio();
          toast('Účet odpojený.');
          ctx.obnov();
        } catch (e) { ctx.chyba(e); }
      },
    }, 'Odpojit účet'));
}
