// Výčetka (jen správce): výčetka peněz na odvoz do banky (kusy × nominál jako Michalova tabulka „Výčetka“)
// a seznam odvozů roku. Uložený odvoz se propíše do seznamu „Do banky“ v tabulce Rozdělení financí.
import { h, panel, potvrd, toast, nahrad } from '../ui.js';
import { hlavicka, obrazovka, pruhUkazky } from './spolecne.js';
import { vypocetVycetky, cteniCisla, VYCETKA_NOMINALY } from '../logika.js';
import {
  kc, cislo, datumKratce, rokZAdresy, navigaceTrzeb, googleNastaveni, googlePripojeno, propsatBanku,
} from './trzby_spolecne.js';

const KLIC_VYCETKY = 'mycka.trzby.vycetka';
const nactiVycetku = () => { try { return JSON.parse(localStorage.getItem(KLIC_VYCETKY)) || {}; } catch { return {}; } };
const ulozVycetku = (kusy) => { try { localStorage.setItem(KLIC_VYCETKY, JSON.stringify(kusy)); } catch { /* bez úložiště */ } };

export async function obrazovkaBanky(ctx) {
  const rok = rokZAdresy(ctx);
  const odvozy = await ctx.data.odvozy(rok);
  const soucet = odvozy.reduce((a, o) => a + o.castka, 0);
  const kusy = nactiVycetku();
  // 5, 2 a 1 Kč z výčetky zmizely (Michal 1. 12.) – rozpočítané kusy z dřívějška by jinak tiše zvedaly součet
  for (const n of [5, 2, 1]) delete kusy[n];
  const vysledky = new Map();
  const souhrn = h('div', { class: 'trzby-vycetka-souhrn' });
  const odvezt = h('button', { class: 'tl zelene velke plne', type: 'button' }, '🏦 Odvážím do banky');

  const prepocitej = () => {
    const v = vypocetVycetky(kusy);
    for (const r of v.radky) nahrad(vysledky.get(r.nominal), kc(r.soucet));
    nahrad(souhrn,
      h('div', { class: 'trzby-radek-souhrn' }, h('span', null, 'Bankovky'), h('b', null, kc(v.bankovky))),
      h('div', { class: 'trzby-radek-souhrn' }, h('span', null, 'Mince'), h('b', null, kc(v.mince))),
      h('div', { class: 'trzby-radek-souhrn celkem hlavni' }, h('span', null, 'Celkem'), h('b', null, kc(v.celkem))));
    odvezt.disabled = Boolean(v.chyby.length) || !v.celkem;
    return v;
  };
  const radek = (n) => {
    const vstup = h('input', {
      class: 'vstup trzby-vstup', type: 'text', inputmode: 'tel', autocomplete: 'off', value: kusy[n] || '', placeholder: 'ks',
      'aria-label': `${n} Kč – počet kusů`, 'data-pole': `vycetka.${n}`,
    });
    const pod = h('small', { class: 'trzby-pole-souhrn' });
    const ukaz = () => {
      const r = cteniCisla(vstup.value);
      vstup.classList.toggle('chyba', Boolean(r.chyba));
      pod.classList.toggle('chyba-text', Boolean(r.chyba));
      pod.textContent = r.chyba || (r.casti.length > 1 ? `= ${cislo(r.hodnota)} ks` : '');
    };
    vstup.addEventListener('input', () => {
      if (vstup.value.trim()) kusy[n] = vstup.value; else delete kusy[n];
      ulozVycetku(kusy);
      ukaz();
      prepocitej();
    });
    ukaz();
    vysledky.set(n, h('span', { class: 'trzby-vysledek' }));
    return h('div', { class: `trzby-radek ${n >= 100 ? 'bankovka' : 'mince'}` },
      h('span', { class: 'trzby-nominal' }, kc(n)),
      h('label', { class: 'trzby-pole' }, vstup, pod),
      vysledky.get(n));
  };

  odvezt.addEventListener('click', async () => {
    const v = prepocitej();
    if (await upravitOdvoz(ctx, { castka: v.celkem, vycetka: { ...kusy }, datum: ctx.dnes })) {
      for (const k of Object.keys(kusy)) delete kusy[k];
      ulozVycetku({});
      propsatBanku(ctx, rok);
      ctx.obnov();
    }
  });

  const google = googleNastaveni(ctx);
  const ceka = googlePripojeno(ctx) && google.bankaCeka?.[rok];
  const obsah = h('div', null,
    hlavicka(ctx, 'Tržby', { pod: 'Banka – jen pro tebe' }),
    obrazovka(
      pruhUkazky(ctx),
      navigaceTrzeb('vycetka', rok, `do banky ${kc(soucet)}`),
      h('section', { class: 'karta trzby-vycetka' },
        h('h2', null, '🧮 Výčetka do banky'),
        h('p', { class: 'popis' }, 'Kusy bankovek a mincí, které vezeš do banky. Víc hromádek piš jako 47+4+44. Rozpočítané se samo ukládá v tomhle telefonu a zůstane, dokud nedáš Odvážím do banky nebo Vynulovat.'),
        h('div', { class: 'trzby-tabulka' }, VYCETKA_NOMINALY.map(radek)),
        souhrn,
        h('div', { class: 'tlacitka' },
          h('button', {
            class: 'tl svetle', type: 'button',
            onclick: async () => {
              if (!Object.keys(kusy).length || !await potvrd('Vynulovat výčetku?', 'Smaže rozpočítané kusy.', { ano: 'Vynulovat' })) return;
              ulozVycetku({});
              ctx.obnov();
            },
          }, 'Vynulovat'),
          odvezt)),
      h('section', { class: 'karta trzby-odvozy' },
        h('h2', null, `🏦 Do banky ${rok}`, h('b', null, kc(soucet))),
        ceka ? h('div', { class: 'pruh varovani' }, '☁️', h('div', null, 'Seznam čeká na propsání do tabulky Rozdělení financí. ',
          h('button', { class: 'tl text', type: 'button', onclick: async () => { if (await propsatBanku(ctx, rok)) ctx.obnov(); } }, 'Propsat'))) : null,
        odvozy.length ? h('ul', { class: 'seznam' }, [...odvozy].reverse().map((o) => h('li', null, h('button', {
          class: 'radek trzby-naklad', type: 'button', 'aria-label': `Upravit odvoz ${datumKratce(o.datum)}`,
          onclick: async () => { if (await upravitOdvoz(ctx, o)) { propsatBanku(ctx, rok); ctx.obnov(); } },
        },
        h('span', { class: 'trzby-naklad-ikona', 'aria-hidden': 'true' }, o.vycetka ? '🧮' : '🏦'),
        h('span', { class: 'hlavni' }, h('span', { class: 'nazev' }, `${datumKratce(o.datum)} ${o.datum.slice(0, 4)}`),
          o.poznamka || o.vycetka ? h('span', { class: 'vedlejsi' }, [o.poznamka, o.vycetka ? 's výčetkou' : null].filter(Boolean).join(' · ')) : null),
        h('b', null, kc(o.castka)))))) : h('p', { class: 'vedlejsi' }, 'Zatím žádný odvoz.'),
        h('button', {
          class: 'tl svetle plne', type: 'button',
          onclick: async () => { if (await upravitOdvoz(ctx, { datum: ctx.dnes })) { propsatBanku(ctx, rok); ctx.obnov(); } },
        }, '+ Zapsat odvoz bez výčetky'))));
  prepocitej();
  return obsah;
}

/** Nový odvoz (z výčetky nebo ručně) nebo úprava. Vrací true, když se něco uložilo nebo smazalo. */
async function upravitOdvoz(ctx, odvoz) {
  const novy = !odvoz.id;
  const zVycetky = Boolean(odvoz.vycetka);
  const datum = h('input', { class: 'vstup', type: 'date', value: odvoz.datum || ctx.dnes, 'aria-label': 'Datum odvozu' });
  const castka = h('input', { class: 'vstup trzby-vstup', inputmode: 'tel', value: odvoz.castka ? String(odvoz.castka) : '', placeholder: 'Kč', 'aria-label': 'Částka v Kč', readOnly: zVycetky });
  const poznamka = h('input', { class: 'vstup', value: odvoz.poznamka || '', placeholder: 'Nepovinné', 'aria-label': 'Poznámka', maxlength: 300 });
  const zprava = h('div');
  const detail = zVycetky ? h('details', { class: 'trzby-vycetka-detail' }, h('summary', null, 'Výčetka'),
    h('ul', null, vypocetVycetky(odvoz.vycetka).radky.filter((r) => r.kusu).map((r) => h('li', null, `${kc(r.nominal)} × ${cislo(r.kusu)} = ${kc(r.soucet)}`)))) : null;
  return Boolean(await panel({
    titulek: novy ? (zVycetky ? `Odvoz do banky ${kc(odvoz.castka)}` : 'Odvoz do banky') : 'Upravit odvoz',
    podtitulek: 'Zapíše se do seznamu „Do banky“ v tabulce Rozdělení financí.',
    obsah: (zavrit) => h('div', null,
      h('label', { class: 'pole' }, h('span', null, 'Kdy'), datum),
      h('label', { class: 'pole' }, h('span', null, zVycetky ? 'Částka (z výčetky)' : 'Částka (Kč)'), castka),
      detail,
      h('label', { class: 'pole' }, h('span', null, 'Poznámka'), poznamka),
      zprava,
      h('button', {
        class: 'tl zelene velke plne', type: 'button',
        onclick: async () => {
          const r = cteniCisla(castka.value);
          if (r.chyba || r.hodnota < 1) { nahrad(zprava, h('p', { class: 'chyba-text' }, r.chyba || 'Zadej částku.')); return; }
          if (!datum.value) { nahrad(zprava, h('p', { class: 'chyba-text' }, 'Vyber datum.')); return; }
          try {
            await ctx.data.ulozOdvoz({ ...(odvoz.id ? { id: odvoz.id } : {}), datum: datum.value, castka: r.hodnota, poznamka: poznamka.value.trim(), vycetka: odvoz.vycetka || null });
            toast(novy ? 'Odvoz zapsaný ✓' : 'Odvoz upravený ✓');
            zavrit(true);
          } catch (e) { nahrad(zprava, h('p', { class: 'chyba-text' }, e.message)); }
        },
      }, novy ? 'Zapsat odvoz' : 'Uložit'),
      novy ? null : h('button', {
        class: 'tl text', type: 'button', style: { marginTop: '8px', color: 'var(--cervena)' },
        onclick: async () => {
          if (!await potvrd('Smazat odvoz?', `${datumKratce(odvoz.datum)} – ${kc(odvoz.castka)}`, { ano: 'Smazat', nebezpecne: true })) return;
          try { await ctx.data.smazOdvoz(odvoz.id); toast('Odvoz smazán'); zavrit(true); } catch (e) { nahrad(zprava, h('p', { class: 'chyba-text' }, e.message)); }
        },
      }, 'Smazat odvoz')),
  }));
}
