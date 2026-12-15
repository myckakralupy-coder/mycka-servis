// 🔌 Připojování k panelu (Michal 15. 12. 2026: „Potřebuji mít vypínací a zapínací všechny připojování k panelu u sebe“):
// vypínače pro všechno, co se z appky připojuje k panelu myčky – pravidelná kontrola, večerní motohodiny, tržby na konci
// měsíce a tlačítka – a jeden na všechno najednou. Karta je v Servis → Panel a ve Správa → Nastavení, vidí ji jen správce.
// Robot se před každým připojením zeptá (panel-bot, akce „smi“), takže vypnuté se nepřipojí, ani kdyby ho něco spustilo.
import { h, toast, nahrad } from '../ui.js';
import { PRIPOJENI_PANELU, stavPripojeni, zmenaVsechPripojeni, textIntervalu, dataKontrol } from '../logika.js';

const cz = (x) => new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 0 }).format(x);
/** „asi 90 MB“, „asi 1,1 GB“ */
const kolik = (mb) => `asi\u00a0${mb >= 1000 ? `${new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 1 }).format(mb / 1000)}\u00a0GB` : `${cz(mb)}\u00a0MB`}`;
const pocet = (n) => (n === 1 ? '1 zapnutá věc' : n < 5 ? `${n} zapnuté věci` : `${n} zapnutých věcí`);

/** Karta s vypínači. poZmene() se zavolá po uložení (obrazovka Panel se podle toho překreslí); data = změřená data robota. */
export function kartaPripojovani(ctx, { poZmene = null, data = [] } = {}) {
  const n = ctx.zaklad.nastaveni;
  const interval = Number(n.robot_kontrola_interval) || 30;
  const naJedno = dataKontrol(interval, data).naJedno;
  const kdy = {
    robot_kontrola: `${textIntervalu(interval)}, když nikdo není v práci · ${kolik(dataKontrol(interval, data).zaMesic)} za měsíc`,
    robot_motohodiny: `každý den ve 21:00 · ${kolik(naJedno * 30)} za měsíc`,
    robot_ekonomika: `poslední den v měsíci ve 23:30 · ${kolik(naJedno * 2)}`,
    robot_rucne: `snímek, kontrola, motohodiny a tržby, když je pustíš ty nebo AI · ${kolik(naJedno)} za jedno`,
  };
  const karta = h('section', { class: 'karta pripojovani' });
  const vykresli = () => {
    const stav = stavPripojeni(n); const zapnuto = Object.values(stav).filter(Boolean).length;
    const uloz = async (zmeny, hlaska) => {
      karta.querySelectorAll('input').forEach((i) => { i.disabled = true; });
      try {
        await ctx.data.ulozNastaveniVic(zmeny);
        Object.assign(n, zmeny);
        toast(hlaska);
        poZmene?.();
      } catch (e) { ctx.chyba(e); }
      vykresli();
    };
    const prepinac = (zapnute, popis, obsah, zmena) => {
      const i = h('input', { type: 'checkbox', role: 'switch', checked: zapnute, 'aria-label': popis });
      i.addEventListener('change', () => zmena(i.checked));
      return h('label', { class: 'prepinac' }, h('span', null, obsah), i);
    };
    nahrad(karta,
      h('h2', null, '🔌 Připojování k panelu'),
      h('p', { class: 'popis' }, 'Každé připojení bere data ze SIM modemu. Co tady vypneš, to se k panelu nepřipojí.'),
      h('div', { class: `pripojovani-vse ${zapnuto ? '' : 'vypnuto'}` }, prepinac(zapnuto > 0, 'Všechno připojování k panelu',
        [h('b', null, 'Všechno připojování'), h('small', null, zapnuto ? pocet(zapnuto) : 'Vypnuto. Z appky se teď k panelu nic nepřipojí.')],
        (ano) => uloz(zmenaVsechPripojeni(n, ano), ano ? 'Připojování k panelu je zase zapnuté.' : 'Všechno připojování k panelu je vypnuté.'))),
      PRIPOJENI_PANELU.map((p) => prepinac(stav[p.klic], `${p.nazev}: připojovat se k panelu`,
        [h('b', null, `${p.ikona} ${p.nazev}`), h('small', null, kdy[p.klic])],
        (ano) => uloz({ [p.klic]: ano }, `${p.nazev}: ${ano ? 'zapnuto' : 'vypnuto'}`))),
      h('p', { class: 'napoveda' }, 'Platí pro robota, tlačítka i AI. Kdo se k panelu přihlašuje sám přes M2Web nebo eCatcher, toho odsud vypnout nejde. Po podívání se tam vždycky odpoj.'));
  };
  vykresli();
  return karta;
}
