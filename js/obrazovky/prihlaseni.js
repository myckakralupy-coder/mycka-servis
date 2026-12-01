// Přihlášení e-mailem (podpis všech zápisů), žádost o přístup a nastavení vlastního hesla při prvním přihlášení.
import { h, potvrd, vyber } from '../ui.js';
import { datumPristupu, PLATNOSTI_BRIGADY, denKonce, konecPristupu, okamzikVPraze, dnesISO } from '../logika.js';
import { nabidkaPrihlaseni } from '../instalace.js';

const logoMycky = () => h('div', { class: 'logo' }, h('div', { class: 'logo-znak', 'aria-hidden': 'true' }, h('img', { src: 'ikony/ikona-192.png', alt: '' })));
// Univerzální tlačítko: kdo účet nemá (zaměstnanec, technik, spolumajitel…), požádá; Michal schválí s právy a platností.
const tlacitkoZadosti = (ctx) => h('div', { class: 'zadost-odkaz' },
  h('span', { class: 'tlumene' }, 'Nemáš účet?'),
  h('button', { class: 'tl svetle plne velke', type: 'button', onclick: () => ctx.prejdi('/zadost') }, '🙋 Požádat o přístup'),
  h('button', { class: 'tl svetle plne velke', type: 'button', onclick: () => ctx.prejdi('/brigada') }, '🧑‍🔧 Jsem na brigádě (bez hesla)'));
const kodZadosti = (kod) => (kod ? h('div', { class: 'kod-zadosti', 'aria-label': `Kód žádosti ${kod}` }, kod) : null);
// Proč appka přihlášeného nepustí dál (žádost čeká na schválení, přístup skončil).
const pruhZpravy = (ctx) => (ctx.data.zprava ? h('div', { class: 'pruh varovani' }, ctx.data.zprava) : null);

export async function obrazovkaPrihlaseni(ctx, hotovo) {
  if (location.hash.startsWith('#/zadost')) return obrazovkaZadosti(ctx);
  if (location.hash.startsWith('#/brigada')) return obrazovkaBrigady(ctx);
  const chyba = h('div', { class: 'chyba-text', role: 'alert' });
  const logo = logoMycky();

  if (ctx.data.rezim === 'ukazka') {
    const lide = ctx.data.osobyKVyberu();
    return h('main', { class: 'prihlaseni' }, logo,
      h('h1', null, 'Myčka Kralupy'),
      h('p', { class: 'podtitulek' }, lide.length === 1 ? 'Ukázka aplikace pro zaměstnance myčky.' : 'Ukázka aplikace. Vyber, za koho se chceš podívat.'),
      pruhZpravy(ctx),
      ...lide.filter((o) => o.aktivni).map((o) => h('button', {
        class: `tl plne velke ${o.role === 'spravce' ? '' : 'svetle'}`, style: { marginBottom: '10px' },
        onclick: async () => { await ctx.data.prihlasit(o.id); hotovo(); },
      }, lide.length === 1 ? `Vyzkoušet jako ${o.jmeno}` : o.jmeno, o.role === 'spravce' ? ' – správce' : '')),
      h('p', { class: 'tlumene', style: { textAlign: 'center', fontSize: '.9rem', marginTop: '18px' } },
        'V ostrém provozu se každý přihlásí svým e-mailem a heslem. Jeho jméno pak podepisuje každý zápis.'),
      tlacitkoZadosti(ctx),
      nabidkaPrihlaseni());
  }

  const email = h('input', { class: 'vstup', type: 'email', id: 'email', autocomplete: 'username', inputmode: 'email', required: true });
  const heslo = h('input', { class: 'vstup', type: 'password', id: 'heslo', autocomplete: 'current-password', required: true });
  const tlacitko = h('button', { class: 'tl plne velke', type: 'submit' }, 'Přihlásit');
  return h('main', { class: 'prihlaseni' }, logo,
    h('h1', null, 'Myčka Kralupy'),
    h('p', { class: 'podtitulek' }, 'Přihlas se svým e-mailem. Tvoje jméno pak podepisuje každý zápis.'),
    pruhZpravy(ctx),
    h('form', {
      onsubmit: async (e) => {
        e.preventDefault();
        chyba.textContent = '';
        tlacitko.disabled = true;
        try {
          await ctx.data.prihlasit(email.value, heslo.value);
          hotovo();
        } catch (err) {
          chyba.textContent = err.message;
          tlacitko.disabled = false;
        }
      },
    },
    h('div', { class: 'pole' }, h('label', { for: 'email' }, 'E-mail'), email),
    h('div', { class: 'pole' }, h('label', { for: 'heslo' }, 'Heslo'), heslo),
    chyba, h('div', { class: 'mezera' }), tlacitko),
    h('p', { class: 'tlumene', style: { textAlign: 'center', fontSize: '.9rem', marginTop: '22px' } },
      'Zapomenuté heslo ti nastaví Michal.'),
    tlacitkoZadosti(ctx),
    nabidkaPrihlaseni());
}

/** Brigáda bez hesla (i přímý odkaz …/#/brigada): jen jméno; účet je tenhle telefon, přístup schválí Michal. */
function obrazovkaBrigady(ctx) {
  const jmeno = h('input', { class: 'vstup', type: 'text', id: 'b-jmeno', autocomplete: 'name', maxlength: 60 });
  const poznamka = h('input', { class: 'vstup', type: 'text', id: 'b-poznamka', maxlength: 300, placeholder: 'Třeba „brigáda o víkendech“' });
  // Jak dlouho tam bude: Michalovi se podle toho předvyplní schválení. Nevybrané = nechá to na něm.
  const delka = vyber(PLATNOSTI_BRIGADY, { jednaJedina: true });
  const datum = h('input', { class: 'vstup', type: 'date', id: 'b-datum', min: dnesISO(), 'aria-label': 'Na brigádě do', style: { marginTop: '8px' } });
  const doKdy = h('div', { class: 'tlumene', style: { fontSize: '.85rem', marginTop: '6px' } });
  const prepni = () => {
    const v = delka.hodnoty()[0];
    datum.hidden = v !== 'datum';
    const den = denKonce(v, datum.value || null);
    doKdy.textContent = !v ? 'Nevíš? Nech to být, Michal to nastaví.'
      : den ? `Do ${konecPristupu(okamzikVPraze(den, '12:00'))} včetně.` : 'Vyber den, do kdy budeš na brigádě.';
  };
  delka.uzel.addEventListener('change', prepni);
  datum.addEventListener('input', prepni);
  prepni();
  const chyba = h('div', { class: 'chyba-text', role: 'alert' });
  const tlacitko = h('button', { class: 'tl plne velke', type: 'submit' }, 'Požádat o přístup');
  return h('main', { class: 'prihlaseni' }, logoMycky(),
    h('h1', null, '🧑‍🔧 Brigáda'),
    h('p', { class: 'podtitulek' }, 'Napiš své jméno. Heslo nepotřebuješ – přístup bude na tomhle telefonu, jakmile ho Michal schválí.'),
    h('form', {
      onsubmit: async (e) => {
        e.preventDefault();
        chyba.textContent = '';
        if (jmeno.value.trim().length < 2) { chyba.textContent = 'Napiš své jméno a příjmení.'; return; }
        const v = delka.hodnoty()[0];
        const do_kdy = denKonce(v, datum.value || null);
        if (v === 'datum' && !do_kdy) { chyba.textContent = 'Vyber den, do kdy budeš na brigádě (dnes nebo později).'; return; }
        tlacitko.disabled = true;
        try {
          await ctx.data.pozadatBrigadu({ jmeno: jmeno.value.trim(), poznamka: poznamka.value.trim(), do_kdy });
          ctx.prejdi('/');
        } catch (err) {
          chyba.textContent = err.message;
          tlacitko.disabled = false;
        }
      },
    },
    h('div', { class: 'pole' }, h('label', { for: 'b-jmeno' }, 'Jméno a příjmení'), jmeno),
    h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Jak dlouho budeš na brigádě?'), delka.uzel, datum, doKdy),
    h('div', { class: 'pole' }, h('label', { for: 'b-poznamka' }, 'Poznámka pro Michala (nepovinné)'), poznamka),
    chyba, h('div', { class: 'mezera' }), tlacitko),
    h('div', { class: 'mezera' }),
    h('button', { class: 'tl text plne', type: 'button', onclick: () => ctx.prejdi('/') }, '← Zpět na přihlášení'),
    nabidkaPrihlaseni('Na iPhonu si nejdřív přidej appku na plochu a požádej až v ní – jinak by o žádosti nevěděla.'));
}

/** Telefon brigádníka čeká: na schválení (ukáže kontrolní kód) nebo na prodloužení přístupu. Appka se pak otevře sama. */
export function obrazovkaCekani(ctx, cekani, poZmene) {
  const zrusit = h('button', {
    class: 'tl text plne', type: 'button',
    onclick: async () => {
      if (!await potvrd('Zrušit přístup na tomhle telefonu?', 'Pak budeš muset požádat znovu.', { ano: 'Zrušit', nebezpecne: true })) return;
      await ctx.data.odhlasit();
      poZmene();
    },
  }, cekani.stav === 'ceka' ? 'Zrušit žádost' : 'Odhlásit tenhle telefon');
  if (cekani.stav === 'konec') {
    return h('main', { class: 'prihlaseni' }, logoMycky(),
      h('h1', null, '⌛ Přístup skončil'),
      h('p', { class: 'podtitulek' }, `${cekani.jmeno ? `${cekani.jmeno}, tvůj` : 'Tvůj'} přístup platil do ${datumPristupu(cekani.platnost_do)}. `
        + 'Řekni Michalovi, ať ti ho prodlouží – appka se tady pak sama otevře.'),
      h('div', { class: 'mezera' }), zrusit);
  }
  return h('main', { class: 'prihlaseni' }, logoMycky(),
    h('h1', null, '⏳ Čekáš na schválení'),
    h('p', { class: 'podtitulek' }, `${cekani.jmeno ? `${cekani.jmeno}, ukaž` : 'Ukaž'} nebo nadiktuj Michalovi tenhle kód, ať ví, že žádost je od tebe:`),
    kodZadosti(cekani.kod),
    cekani.do_kdy ? h('p', { class: 'tlumene', style: { textAlign: 'center' } }, `Žádáš o přístup do ${konecPristupu(okamzikVPraze(cekani.do_kdy, '12:00'))}.`) : null,
    h('p', { class: 'tlumene', style: { textAlign: 'center' } }, 'Jakmile žádost schválí, appka se tady sama otevře. Nemusíš nic dělat.'),
    h('div', { class: 'mezera' }), zrusit);
}

/** Žádost o přístup (i přímý odkaz …/#/zadost): jméno, e-mail, vlastní heslo a k čemu přístup potřebuje. */
function obrazovkaZadosti(ctx) {
  const jmeno = h('input', { class: 'vstup', type: 'text', id: 'z-jmeno', autocomplete: 'name', maxlength: 60 });
  const email = h('input', { class: 'vstup', type: 'email', id: 'z-email', autocomplete: 'username', inputmode: 'email' });
  const heslo = h('input', { class: 'vstup', type: 'password', id: 'z-heslo', autocomplete: 'new-password', minlength: 8 });
  const heslo2 = h('input', { class: 'vstup', type: 'password', id: 'z-heslo2', autocomplete: 'new-password', minlength: 8 });
  const poznamka = h('textarea', { class: 'vstup', id: 'z-poznamka', maxlength: 300, rows: 2,
    placeholder: 'Třeba „technik Wash Technology, servis boxů“' });
  const chyba = h('div', { class: 'chyba-text', role: 'alert' });
  const tlacitko = h('button', { class: 'tl plne velke', type: 'submit' }, 'Odeslat žádost');
  const zpet = h('button', { class: 'tl text plne', type: 'button', onclick: () => { ctx.prejdi('/'); } }, '← Zpět na přihlášení');
  const obrazovka = h('main', { class: 'prihlaseni' }, logoMycky(),
    h('h1', null, 'Požádat o přístup'),
    h('p', { class: 'podtitulek' }, 'Vyplň údaje a zvol si heslo. Michal žádost schválí a nastaví, co v appce uvidíš.'),
    h('form', {
      onsubmit: async (e) => {
        e.preventDefault();
        chyba.textContent = '';
        if (!jmeno.value.trim() || !/^\S+@\S+\.\S+$/.test(email.value.trim())) { chyba.textContent = 'Vyplň jméno a platný e-mail.'; return; }
        if (heslo.value.length < 8) { chyba.textContent = 'Heslo musí mít aspoň 8 znaků.'; return; }
        if (heslo.value !== heslo2.value) { chyba.textContent = 'Hesla se neshodují.'; return; }
        tlacitko.disabled = true;
        try {
          const { kod } = await ctx.data.poslatZadost({ jmeno: jmeno.value.trim(), email: email.value.trim(), heslo: heslo.value, poznamka: poznamka.value.trim() });
          obrazovka.replaceChildren(logoMycky(),
            h('h1', null, '✅ Žádost je odeslaná'),
            h('p', { class: 'podtitulek' }, 'Jakmile ji Michal schválí, přihlásíš se svým e-mailem a heslem, které sis teď zvolil(a).'),
            kod ? h('p', { class: 'tlumene', style: { textAlign: 'center', margin: '0 0 4px' } }, 'Kontrolní kód žádosti – řekni ho Michalovi, ať ví, že je od tebe:') : null,
            kodZadosti(kod),
            h('button', { class: 'tl plne velke', type: 'button', onclick: () => ctx.prejdi('/') }, 'Na přihlášení'),
            nabidkaPrihlaseni());
        } catch (err) {
          chyba.textContent = err.message;
          tlacitko.disabled = false;
        }
      },
    },
    h('div', { class: 'pole' }, h('label', { for: 'z-jmeno' }, 'Jméno a příjmení'), jmeno),
    h('div', { class: 'pole' }, h('label', { for: 'z-email' }, 'E-mail (bude to tvoje přihlášení)'), email),
    h('div', { class: 'pole' }, h('label', { for: 'z-heslo' }, 'Heslo'), heslo, h('div', { class: 'napoveda' }, 'Aspoň 8 znaků. Znát ho budeš jen ty.')),
    h('div', { class: 'pole' }, h('label', { for: 'z-heslo2' }, 'Heslo ještě jednou'), heslo2),
    h('div', { class: 'pole' }, h('label', { for: 'z-poznamka' }, 'Kdo jsi a k čemu přístup potřebuješ (nepovinné)'), poznamka),
    chyba, h('div', { class: 'mezera' }), tlacitko),
    h('div', { class: 'mezera' }), zpet);
  return obrazovka;
}

export async function obrazovkaHeslo(ctx, hotovo) {
  const a = h('input', { class: 'vstup', type: 'password', id: 'h1', autocomplete: 'new-password', minlength: 6 });
  const b = h('input', { class: 'vstup', type: 'password', id: 'h2', autocomplete: 'new-password', minlength: 6 });
  const chyba = h('div', { class: 'chyba-text', role: 'alert' });
  return h('main', { class: 'prihlaseni' },
    h('h1', null, `Ahoj, ${ctx.ja.jmeno}`),
    h('p', { class: 'podtitulek' }, 'Nastav si vlastní heslo. Znát ho budeš jen ty, takže za tebe nikdo nic nezapíše.'),
    h('form', {
      onsubmit: async (e) => {
        e.preventDefault();
        if (a.value.length < 6) { chyba.textContent = 'Heslo musí mít aspoň 6 znaků.'; return; }
        if (a.value !== b.value) { chyba.textContent = 'Hesla se neshodují.'; return; }
        try {
          await ctx.data.nastavitHeslo(a.value);
          hotovo();
        } catch (err) { chyba.textContent = err.message; }
      },
    },
    h('div', { class: 'pole' }, h('label', { for: 'h1' }, 'Nové heslo'), a, h('div', { class: 'napoveda' }, 'Aspoň 6 znaků.')),
    h('div', { class: 'pole' }, h('label', { for: 'h2' }, 'Heslo ještě jednou'), b),
    chyba, h('div', { class: 'mezera' }),
    h('button', { class: 'tl plne velke', type: 'submit' }, 'Uložit heslo')));
}
