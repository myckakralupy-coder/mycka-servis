// Zápisy udělané bez signálu, které server po odeslání nepřijal. Dřív se jen odložily a nikdo se to nedozvěděl – takhle
// mohl zmizet třeba příchod do práce (kontrola appky 23. 12. 2026). Teď je na ně nahoře červený pruh: co to bylo, kdy
// a proč to neprošlo, a jde to zkusit znovu, nebo zahodit.
import { h, nahrad, panel, toast } from '../ui.js';
import { dnesISO, formatCas, formatDatum } from '../logika.js';

const DRUHY = {
  dochazkaAkce: (a) => `${a.akce === 'prichod' ? 'Příchod' : 'Odchod'} v ${formatCas(a.cas)}`,
  dochazkaDuvod: () => 'Důvod přetažení',
  pretazeniDuvod: () => 'Důvod přetažení',
  ulozZalohu: () => 'Záloha na výplatu',
  smazZalohu: () => 'Smazání zálohy',
  ulozOdecty: () => 'Odečet motohodin',
  ulozZaznam: (a) => (a.nazev ? `Servisní úkon: ${a.nazev}` : 'Servisní úkon'),
  ulozUkol: (a) => `${a.druh === 'ukol' ? 'Úkol' : 'Závada'}: ${a.nazev || ''}`,
  zmenUkol: () => 'Změna závady nebo úkolu',
  ulozRutinu: () => 'Odškrtnutí v denní rutině',
  smazRutinu: () => 'Zrušení odškrtnutí v denní rutině',
  zapisPosyp: () => 'Posyp',
  zrusPosyp: () => 'Smazání posypu',
  vypniZarizeni: () => 'Vypnutí zařízení',
  zapniZarizeni: () => 'Zapnutí zařízení',
  ulozVodomer: () => 'Odečet vodoměru',
  ulozTestUniku: () => 'Test úniku vody',
  skladPohyb: () => 'Pohyb na skladě',
  pridejNakup: (a) => `Nákup: ${a.nazev || a.co || ''}`,
  ulozZapisnik: () => 'Zápis v zápisníku',
  ulozPodnet: () => 'Podnět',
  ulozProdej: () => 'Prodej voucheru nebo QR',
  ulozSmenu: () => 'Směna v kalendáři',
  ulozAkci: () => 'Akce v kalendáři',
  ulozTrzbu: () => 'Tržba',
  ulozNaklad: () => 'Náklad',
  fotka: () => 'Fotka',
};
/** Co zápis byl, srozumitelně: „Příchod v 7:58“, „Závada: Box 3 – nízký tlak“. */
export function popisZapisu({ typ, args }) {
  try { return (DRUHY[typ] || (() => 'Zápis'))(args || {}).replace(/: $/, ''); } catch { return 'Zápis'; }
}
export const pocetNeodeslanych = (n) => `${n} ${n === 1 ? 'zápis server nepřijal' : n < 5 ? 'zápisy server nepřijal' : 'zápisů server nepřijal'}`;

/** Červený pruh nahoře; bez nepřijatých zápisů nic. */
export function pruhNeodeslanych(ctx) {
  const n = ctx.data.fronta.chyby().length;
  return n ? h('button', { type: 'button', class: 'offline-pruh neodeslane-pruh', onclick: () => oknoNeodeslanych(ctx) }, `⚠️ ${pocetNeodeslanych(n)} · ukázat`) : null;
}

export async function oknoNeodeslanych(ctx) {
  const seznam = h('ul', { class: 'seznam' });
  await panel({
    titulek: 'Tohle server nepřijal',
    podtitulek: 'Zapsalo se to bez signálu a po odeslání to neprošlo. Zkus to znovu, nebo to zapiš ručně a tady zahoď.',
    obsah: (zavrit) => {
      const vykresli = () => {
        const chyby = ctx.data.fronta.chyby();
        if (!chyby.length) { zavrit(null); return; }
        nahrad(seznam, chyby.map((p) => {
          const den = dnesISO(new Date(p.cas));
          return h('li', null,
            h('div', { class: 'nazev' }, h('b', null, popisZapisu(p))),
            h('div', { class: 'vedlejsi' }, `${den === ctx.dnes ? 'dnes' : formatDatum(den)} v ${formatCas(p.cas)} · ${p.chyba || 'neznámá chyba'}`),
            h('div', { class: 'tlacitka', style: { marginTop: '8px' } },
              p.typ === 'fotka' ? null : h('button', {
                class: 'tl svetle', type: 'button',
                onclick: async (e) => {
                  e.currentTarget.disabled = true;
                  await ctx.data.fronta.zkusChybuZnovu(p.id);
                  if (!ctx.data.fronta.chyby().some((x) => x.id === p.id)) toast(ctx.data.offline ? 'Odešle se, až bude signál' : 'Odesláno ✓');
                  vykresli();
                },
              }, 'Zkusit znovu'),
              h('button', { class: 'tl svetle', type: 'button', onclick: () => { ctx.data.fronta.zahodChybu(p.id); vykresli(); } }, 'Zahodit')));
        }));
      };
      vykresli();
      return h('div', { class: 'neodeslane' }, seznam);
    },
  });
  ctx.obnov();
}
