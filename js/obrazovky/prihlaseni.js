// Přihlášení e-mailem (podpis všech zápisů) a nastavení vlastního hesla při prvním přihlášení.
import { h } from '../ui.js';
import { nabidkaPrihlaseni } from '../instalace.js';

export async function obrazovkaPrihlaseni(ctx, hotovo) {
  const chyba = h('div', { class: 'chyba-text', role: 'alert' });
  const logo = h('div', { class: 'logo' }, h('div', { class: 'logo-znak', 'aria-hidden': 'true' }, 'MK'));

  if (ctx.data.rezim === 'ukazka') {
    const lide = ctx.data.osobyKVyberu();
    return h('main', { class: 'prihlaseni' }, logo,
      h('h1', null, 'Myčka Kralupy'),
      h('p', { class: 'podtitulek' }, lide.length === 1 ? 'Ukázka aplikace pro zaměstnance myčky.' : 'Ukázka aplikace. Vyber, za koho se chceš podívat.'),
      ...lide.filter((o) => o.aktivni).map((o) => h('button', {
        class: `tl plne velke ${o.role === 'spravce' ? '' : 'svetle'}`, style: { marginBottom: '10px' },
        onclick: async () => { await ctx.data.prihlasit(o.id); hotovo(); },
      }, lide.length === 1 ? `Vyzkoušet jako ${o.jmeno}` : o.jmeno, o.role === 'spravce' ? ' – správce' : '')),
      h('p', { class: 'tlumene', style: { textAlign: 'center', fontSize: '.9rem', marginTop: '18px' } },
        'V ostrém provozu se každý přihlásí svým e-mailem a heslem. Jeho jméno pak podepisuje každý zápis.'),
      nabidkaPrihlaseni());
  }

  const email = h('input', { class: 'vstup', type: 'email', id: 'email', autocomplete: 'username', inputmode: 'email', required: true });
  const heslo = h('input', { class: 'vstup', type: 'password', id: 'heslo', autocomplete: 'current-password', required: true });
  const tlacitko = h('button', { class: 'tl plne velke', type: 'submit' }, 'Přihlásit');
  return h('main', { class: 'prihlaseni' }, logo,
    h('h1', null, 'Myčka Kralupy'),
    h('p', { class: 'podtitulek' }, 'Přihlas se svým e-mailem. Tvoje jméno pak podepisuje každý zápis.'),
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
    nabidkaPrihlaseni());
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
