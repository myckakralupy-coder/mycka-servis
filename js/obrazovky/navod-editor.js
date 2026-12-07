// ✏️ Úprava a přidávání návodů (Michal 7. 12. 2026: „návody udělej editovací a ať můžu přidávat nové“). Jen správce,
// jen se signálem. Rozepsaný návod drží koncept v paměti, takže přežije překreslení appky (synchronizace).
// Fotky: zmenšené na 1280 px jako JPEG, do databáze (navod_foto) se nahrají až při uložení; po uložení se smažou
// fotky, které už žádný návod nepoužívá. Ostatní části (srovnání fotek, kalkulačka, ředění) editor nemění.
import { h, toast, potvrd, vyber, zmensiObrazek } from '../ui.js';
import { hlavicka, obrazovka } from './spolecne.js';
import { KATEGORIE_NAVODU } from '../vychozi.js';
import { idNavodu, konceptNavodu, navodZKonceptu, fotkyKeSmazani } from '../logika.js';

const MAX_FOTKA = 1280;
let rozepsany = null;   // { klic, puvodni, k }

const naBase64 = (blob) => new Promise((ok, chyba) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).split(',')[1] || '');
  r.onerror = () => chyba(new Error('Fotku se nepodařilo načíst.'));
  r.readAsDataURL(blob);
});
const noveIdFotky = (navodId) => `${navodId}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

/** Editor návodu: id = existující návod, nebo null = nový. */
export async function obrazovkaUpravNavod(ctx, id) {
  if (!ctx.spravce) { ctx.prejdi(id ? `/navody/${id}` : '/navody'); return h('div'); }
  const vsechny = await ctx.data.navodyVsechny().catch(() => ctx.data.navody());
  const puvodni = id ? vsechny.find((n) => n.id === id) : null;
  if (id && !puvodni) { toast('Tenhle návod už není.', 'chyba'); ctx.prejdi('/navody'); return h('div'); }
  const klic = id || 'novy';
  if (rozepsany?.klic !== klic) rozepsany = { klic, puvodni, k: konceptNavodu(puvodni) };
  const { k } = rozepsany;
  const novy = !puvodni;
  const zpet = novy ? '/navody' : `/navody/${id}`;

  // ---------- základ ----------
  const vstup = (pole, attrs = {}) => {
    const el = h(attrs.radku ? 'textarea' : 'input', {
      class: 'vstup', ...(attrs.radku ? { rows: attrs.radku } : { type: 'text' }), placeholder: attrs.placeholder || '',
      'aria-label': attrs.popis || attrs.placeholder || pole, maxlength: attrs.max || null,
      oninput: (e) => { k[pole] = e.target.value; },
    });
    el.value = k[pole] || '';
    return el;
  };
  const kategorie = vyber(KATEGORIE_NAVODU.map(([x, ikona, nazev]) => [x, `${ikona} ${nazev}`]), { vybrane: [k.kategorie], jednaJedina: true });
  kategorie.uzel.addEventListener('change', () => { k.kategorie = kategorie.hodnoty()[0] || 'ostatni'; });

  // ---------- kroky ----------
  const krokyUzel = h('div', { class: 'editor-kroky' });
  const fotoNahled = (f) => {
    const img = h('img', { alt: f.popis || 'Fotka kroku' });
    if (f.data) img.src = `data:image/jpeg;base64,${f.data}`;
    else ctx.data.fotkaNavodu(f.id).then((u) => { img.src = u; }).catch(() => img.classList.add('chybi'));
    return img;
  };
  const pridejFotky = async (krok, soubory) => {
    for (const s of soubory) {
      try {
        const { blob, w, h: vyska } = await zmensiObrazek(s, MAX_FOTKA, 0.8);
        krok.fotky.push({ id: noveIdFotky(id || 'novy'), popis: '', w, h: vyska, data: await naBase64(blob) });
      } catch (e) { toast(e?.message || 'Fotku se nepodařilo přidat.', 'chyba'); }
    }
    vykresliKroky();
  };
  const vykresliKroky = () => {
    krokyUzel.replaceChildren(...k.kroky.map((krok, i) => {
      const text = h('textarea', {
        class: 'vstup', rows: 3, placeholder: 'Co se v tomhle kroku dělá…', 'aria-label': `Krok ${i + 1}`,
        oninput: (e) => { krok.text = e.target.value; },
      });
      text.value = krok.text;
      const soubor = h('input', {
        type: 'file', accept: 'image/*', multiple: true, class: 'skryte',
        onchange: () => { const f = [...soubor.files]; soubor.value = ''; pridejFotky(krok, f); },
      });
      const presun = (o) => { const [x] = k.kroky.splice(i, 1); k.kroky.splice(i + o, 0, x); vykresliKroky(); };
      return h('div', { class: `editor-krok${krok.varovani ? ' varovani' : ''}` },
        h('div', { class: 'editor-krok-hlava' },
          h('span', { class: 'krok-cislo', 'aria-hidden': 'true' }, String(i + 1)),
          h('label', { class: 'editor-pozor' },
            h('input', { type: 'checkbox', checked: krok.varovani, onchange: (e) => { krok.varovani = e.target.checked; vykresliKroky(); } }),
            ' ⚠️ Pozor'),
          h('span', { class: 'editor-mezera' }),
          h('button', { type: 'button', class: 'tl svetle tl-ikona', 'aria-label': 'Posunout nahoru', disabled: i === 0, onclick: () => presun(-1) }, '↑'),
          h('button', { type: 'button', class: 'tl svetle tl-ikona', 'aria-label': 'Posunout dolů', disabled: i === k.kroky.length - 1, onclick: () => presun(1) }, '↓'),
          h('button', {
            type: 'button', class: 'tl svetle tl-ikona', 'aria-label': `Smazat krok ${i + 1}`,
            onclick: async () => {
              if ((krok.text.trim() || krok.fotky.length) && !await potvrd(`Smazat krok ${i + 1}?`, 'Smaže se i s fotkami (až po uložení návodu).', { ano: 'Smazat', nebezpecne: true })) return;
              k.kroky.splice(i, 1);
              vykresliKroky();
            },
          }, '🗑️')),
        text,
        krok.fotky.length ? h('div', { class: 'editor-fotky' }, krok.fotky.map((f, j) => {
          const popis = h('input', { class: 'vstup', type: 'text', placeholder: 'Popisek (nepovinné)', 'aria-label': 'Popisek fotky', maxlength: 120,
            oninput: (e) => { f.popis = e.target.value; } });
          popis.value = f.popis || '';
          const titulni = k.fotka ? k.fotka === f.id : f.id === k.kroky.flatMap((x) => x.fotky)[0]?.id;   // bez volby je titulní první
          return h('figure', { class: `editor-foto${titulni ? ' titulni' : ''}` },
            fotoNahled(f),
            h('div', { class: 'editor-foto-tl' },
              h('button', {
                type: 'button', class: 'tl svetle tl-ikona', 'aria-pressed': String(titulni), title: 'Titulní fotka návodu',
                'aria-label': titulni ? 'Titulní fotka' : 'Nastavit jako titulní fotku', onclick: () => { k.fotka = f.id; vykresliKroky(); },
              }, titulni ? '⭐' : '☆'),
              h('button', { type: 'button', class: 'tl svetle tl-ikona', 'aria-label': 'Odebrat fotku', onclick: () => { krok.fotky.splice(j, 1); vykresliKroky(); } }, '✕')),
            popis);
        })) : null,
        h('button', { type: 'button', class: 'tl svetle', onclick: () => soubor.click() }, '📷 Přidat fotku'), soubor);
    }), k.kroky.length ? '' : h('p', { class: 'tlumene' }, 'Zatím žádný krok.'));
  };
  vykresliKroky();

  // ---------- odkazy ----------
  const odkazyUzel = h('div', { class: 'editor-odkazy' });
  const vykresliOdkazy = () => {
    odkazyUzel.replaceChildren(...k.odkazy.map((o, i) => {
      const text = h('input', { class: 'vstup', type: 'text', placeholder: 'Text (třeba Návod výrobce)', 'aria-label': 'Text odkazu', oninput: (e) => { o.text = e.target.value; } });
      const url = h('input', { class: 'vstup', type: 'url', inputmode: 'url', placeholder: 'https://…', 'aria-label': 'Adresa odkazu', oninput: (e) => { o.url = e.target.value; } });
      text.value = o.text;
      url.value = o.url;
      return h('div', { class: 'editor-odkaz' }, text, url,
        h('button', { type: 'button', class: 'tl svetle tl-ikona', 'aria-label': 'Odebrat odkaz', onclick: () => { k.odkazy.splice(i, 1); vykresliOdkazy(); } }, '✕'));
    }));
  };
  vykresliOdkazy();

  const aktivni = h('input', { type: 'checkbox', role: 'switch', checked: k.aktivni, onchange: (e) => { k.aktivni = e.target.checked; } });
  const chyba = h('div', { class: 'chyba-text', role: 'alert' });
  const ulozit = h('button', { class: 'tl plne velke', type: 'button', style: { width: '100%' } }, '💾 Uložit návod');

  ulozit.onclick = async () => {
    chyba.textContent = '';
    const { navod, chyba: problem } = navodZKonceptu(k, puvodni);
    if (problem) { chyba.textContent = problem; return; }
    if (!navigator.onLine) { chyba.textContent = 'Uložit návod jde jen se signálem.'; return; }
    ulozit.disabled = true;
    ulozit.textContent = 'Ukládám…';
    try {
      const noveId = puvodni?.id || idNavodu(navod.nazev, vsechny.map((n) => n.id));
      const nove = k.kroky.flatMap((x) => x.fotky).filter((f) => f.data);
      // fotky nejdřív (návod bez nich by ukazoval prázdná místa), každou zvlášť
      for (const [i, f] of nove.entries()) {
        ulozit.textContent = `Nahrávám fotky ${i + 1}/${nove.length}…`;
        await ctx.data.ulozFotkuNavodu(f.id, f.data);
      }
      const ulozeny = {
        id: noveId, ...navod,
        poradi: puvodni ? puvodni.poradi : Math.max(0, ...vsechny.map((n) => n.poradi || 0)) + 1,
      };
      await ctx.data.ulozNavod(ulozeny);
      const smazat = fotkyKeSmazani(puvodni, ulozeny, vsechny);
      if (smazat.length) await ctx.data.smazFotkyNavodu(smazat).catch(() => {});   // úklid – když nevyjde, nevadí
      rozepsany = null;
      toast(novy ? 'Návod přidán' : 'Návod uložen');
      ctx.prejdi(`/navody/${noveId}`);
    } catch (e) {
      chyba.textContent = e?.message || 'Uložit se nepovedlo.';
      ulozit.disabled = false;
      ulozit.textContent = '💾 Uložit návod';
    }
  };

  const smazat = novy ? null : h('button', {
    class: 'tl svetle editor-smazat', type: 'button',
    onclick: async () => {
      if (!await potvrd('Smazat návod?', `„${puvodni.nazev}“ se smaže i s fotkami a nejde vrátit. Když ho chceš jen schovat, vypni „Zobrazovat v appce“.`,
        { ano: 'Smazat natrvalo', nebezpecne: true })) return;
      try {
        await ctx.data.smazNavod(puvodni.id);
        await ctx.data.smazFotkyNavodu(fotkyKeSmazani(puvodni, null, vsechny)).catch(() => {});
        rozepsany = null;
        toast('Návod smazán');
        ctx.prejdi('/navody');
      } catch (e) { ctx.chyba(e); }
    },
  }, '🗑️ Smazat návod');

  const zahodit = h('button', {
    class: 'tl svetle', type: 'button',
    onclick: async () => {
      if (!await potvrd('Zahodit změny?', 'Co jsi rozepsal, se ztratí.', { ano: 'Zahodit' })) return;
      rozepsany = null;
      ctx.prejdi(zpet);
    },
  }, 'Zahodit změny');

  const o = puvodni?.obsah || {};
  const zustava = [o.srovnani ? 'srovnání fotek dobře/špatně' : null, o.kalkulacka ? 'kalkulačka' : null,
    o.kanystry ? 'obrázek ředění' : null, o.dil_skladem ? 'odkaz na díl ve skladu' : null].filter(Boolean);

  return h('div', null,
    hlavicka(ctx, novy ? 'Nový návod' : 'Upravit návod', { zpet, pod: novy ? 'Postup po krocích s fotkami' : puvodni.nazev }),
    obrazovka(
      h('section', { class: 'karta' },
        h('div', { class: 'pole' }, h('label', null, 'Název'), vstup('nazev', { placeholder: 'třeba Výměna těsnění pistole', max: 120 })),
        h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Kategorie'), kategorie.uzel),
        h('div', { class: 'pole' }, h('label', null, 'Úvod'), vstup('uvod', { radku: 3, placeholder: 'Kdy se to dělá a proč (nepovinné)' }))),
      h('section', { class: 'karta' },
        h('h2', null, 'Co je potřeba'),
        h('div', { class: 'pole' }, h('label', null, '🔧 Nářadí'), vstup('naradi', { radku: 2, placeholder: 'Jedno na řádek, třeba klíč 22' })),
        h('div', { class: 'pole' }, h('label', null, '🧩 Díly'), vstup('dily', { radku: 2, placeholder: 'Jeden na řádek, třeba těsnění 3/8"' })),
        h('div', { class: 'pole' }, h('label', null, '⚠️ Upozornění'), vstup('varovani', { radku: 2, placeholder: 'Jedno na řádek, třeba Nejdřív vypni box' }))),
      h('section', { class: 'karta' },
        h('h2', null, 'Kroky'),
        krokyUzel,
        h('button', {
          type: 'button', class: 'tl plne', style: { marginTop: '10px' },
          onclick: () => {
            k.kroky.push({ text: '', varovani: false, fotky: [] });
            vykresliKroky();
            krokyUzel.lastElementChild?.querySelector('textarea')?.focus();
          },
        }, '➕ Přidat krok')),
      h('section', { class: 'karta' },
        h('h2', null, '🔗 Odkazy'),
        odkazyUzel,
        h('button', { type: 'button', class: 'tl svetle', onclick: () => { k.odkazy.push({ text: '', url: '' }); vykresliOdkazy(); } }, '➕ Přidat odkaz')),
      zustava.length ? h('p', { class: 'tlumene', style: { margin: '0 4px 12px' } }, `Zůstává beze změny: ${zustava.join(', ')}.`) : null,
      h('section', { class: 'karta' },
        h('label', { class: 'prepinac' },
          h('span', null, h('b', null, 'Zobrazovat v appce'), h('br'), h('span', { class: 'tlumene' }, 'Vypnutý návod vidíš jen ty (správce).')), aktivni)),
      chyba,
      ulozit,
      h('div', { class: 'editor-dole' }, zahodit, smazat)));
}
