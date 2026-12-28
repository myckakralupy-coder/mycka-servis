// Prodej QR a voucherů (Michal 19. 12.: „dodělej sekci prodej QR a voucherů kvůli vyúčtování se zaměstnanci, co prodají…
// Každý, kdo něco prodá, musí zapsat, ať je vidět, zda je to vyúčtováno“). Nahoře tři velká tlačítka (vouchery podle
// obrázku a dobití QR), pod nimi kolik má kdo u sebe. Zaměstnanec vidí svoje prodeje, správce všechny a vyúčtuje
// člověka najednou. Zápis nejde přepsat: omyl se zruší a správci zůstane vidět (db/057). U voucheru se píše jeho číslo
// („dodělej číslo voucheru“): stejné podruhé nejde, bez čísla se zapíše až na druhé ťuknutí, ať se prodej neztratí.
import { h, ikona, nahrad, panel, potvrd, prazdne, toast, vyber } from '../ui.js';
import { hlavicka, obrazovka, pruhUkazky } from './spolecne.js';
import { DRUHY_PRODEJE, chybaCislaVoucheru, cislaProdeje, cisloVoucheru, dnesISO, formatDatum, formatCas, formatKc, kreditQr, kVyuctovani, nazevProdeje, pridejDny,
  prodejZapnuty, vyuctovaniLidi } from '../logika.js';

const PLATBY = [['hotove', '💵 Hotově'], ['ucet', '🏦 Na účet']];
const textPlatby = (p) => (p.platba === 'ucet' ? 'na účet' : 'hotově');
const kusuText = (n) => `${n} ks`;
const prodeju = (n) => `${n} ${n === 1 ? 'prodej' : n < 5 ? 'prodeje' : 'prodejů'}`;

function kdyProdano(p, dnes) {
  const den = p.den === dnes ? 'dnes' : p.den === pridejDny(dnes, -1) ? 'včera' : formatDatum(p.den);
  return dnesISO(new Date(p.zapsano)) === p.den ? `${den} ${formatCas(p.zapsano)}` : den;
}

function stitekProdeje(p) {
  if (p.zruseno) return h('span', { class: 'stitek' }, 'zrušeno');
  if (p.vyuctovano) return h('span', { class: 'stitek zeleny' }, `✅ vyúčtováno ${formatDatum(dnesISO(new Date(p.vyuctovano)))}`);
  return h('span', { class: 'stitek oranzovy' }, '⏳ nevyúčtováno');
}

/** Obrázek voucheru, u QR ikona. */
const nahledDruhu = (druh) => (DRUHY_PRODEJE[druh]?.obrazek
  ? h('img', { class: 'prodej-nahled', src: DRUHY_PRODEJE[druh].obrazek, alt: '', loading: 'lazy' })
  : h('span', { class: 'prodej-nahled qr', 'aria-hidden': 'true' }, '📱'));

/** Panel zápisu. Voucher: kolik kusů a jejich čísla. QR: za kolik a komu. prodana = už prodaná čísla. Vrací true, když se zapsalo. */
async function zapsatProdej(ctx, druh, prodana = []) {
  const co = DRUHY_PRODEJE[druh];
  const qr = druh === 'qr';
  let kusu = 1;
  const cisla = [];   // políčka s čísly voucherů, přibývají s počtem kusů (napsané se neztratí, když se kus ubere a přidá)
  const mistoCisel = h('div', { class: 'prodej-cisla' });
  const chybaCisel = h('div', { class: 'chyba-text', role: 'alert' });
  let bezCisla = false;   // druhé ťuknutí: zapsat, i když číslo chybí
  const poleCisla = (i) => {
    cisla[i] ??= h('input', { class: 'vstup', type: 'text', inputmode: 'numeric', maxlength: 20, autocomplete: 'off', 'aria-label': `Číslo ${i + 1}. voucheru`,
      placeholder: druh === 'voucher500' ? 'Třeba 12' : 'Třeba 64', oninput: () => { bezCisla = false; zkontrolujCisla(); prekresli(); } });
    return cisla[i];
  };
  const napsana = () => cisla.slice(0, kusu).map((p) => cisloVoucheru(p.value));
  /** Ukáže, co je s čísly špatně. Vrátí true, když jsou v pořádku (chybějící nevadí, to řeší tlačítko). */
  function zkontrolujCisla() {
    const v = napsana();
    const spatne = v.map((c) => chybaCislaVoucheru(c, druh, prodana)).find(Boolean)
      || (new Set(v.filter(Boolean)).size < v.filter(Boolean).length ? 'Stejné číslo je tam dvakrát.' : null);
    chybaCisel.textContent = spatne || '';
    return !spatne;
  }
  const castka = h('input', { class: 'vstup velky', type: 'number', inputmode: 'numeric', min: 50, step: 10, placeholder: 'Kolik zaplatil', 'aria-label': 'Kolik zákazník zaplatil (Kč)' });
  const komu = h('input', { class: 'vstup', type: 'text', maxlength: 200, autocomplete: 'off',
    placeholder: qr ? 'Jméno nebo číslo QR' : 'Jméno zákazníka', 'aria-label': 'Komu' });
  const platba = vyber(PLATBY, { vybrane: ['hotove'], jednaJedina: true });
  const den = vyber([['0', 'Dnes'], ['-1', 'Včera'], ['jiny', 'Jiný den']], { vybrane: ['0'], jednaJedina: true });
  const jinyDen = h('input', { class: 'vstup', type: 'date', max: ctx.dnes, 'aria-label': 'Den prodeje', hidden: true, style: { marginTop: '8px' } });
  jinyDen.value = ctx.dnes;
  const lide = ctx.spravce ? (ctx.zaklad?.osoby || []).filter((o) => o.aktivni !== false && ['spravce', 'zamestnanec', 'brigada'].includes(o.role)) : [];
  const kdo = vyber(lide.map((o) => [o.id, o.id === ctx.ja.id ? 'Já' : o.jmeno]), { vybrane: [ctx.ja.id], jednaJedina: true });
  const pocet = h('b', { class: 'prodej-kusu', 'aria-live': 'polite' }, '1');
  const souhrn = h('p', { class: 'prodej-souhrn' });
  const ulozit = h('button', { class: 'tl velke plne', type: 'button' });
  const cena = () => (qr ? Math.round(Number(castka.value) || 0) : co.cena * kusu);
  const prekresli = () => {
    pocet.textContent = String(kusu);
    jinyDen.hidden = den.hodnoty()[0] !== 'jiny';
    const c = cena();
    ulozit.textContent = bezCisla ? 'Zapsat bez čísla' : c ? `Zapsat prodej za ${formatKc(c)}` : 'Zapsat prodej';
    if (!qr) {
      while (mistoCisel.children.length > kusu) mistoCisel.lastChild.remove();
      while (mistoCisel.children.length < kusu) mistoCisel.append(poleCisla(mistoCisel.children.length));
    }
    nahrad(souhrn, qr
      ? (c >= 50 && platba.hodnoty()[0] === 'hotove' ? ['Na QR nabij ', h('b', null, formatKc(kreditQr(c))), ' (10 % navíc).'] : null)
      : ['Zákazník platí ', h('b', null, formatKc(c)), `, na mytí dostane ${formatKc(co.kredit * kusu)}.`]);
  };
  const krok = (o) => h('button', { class: 'tl svetle prodej-krok', type: 'button', 'aria-label': o > 0 ? 'Přidat kus' : 'Ubrat kus',
    onclick: () => { kusu = Math.min(50, Math.max(1, kusu + o)); bezCisla = false; prekresli(); zkontrolujCisla(); } }, o > 0 ? '+' : '−');
  castka.addEventListener('input', prekresli);
  platba.uzel.addEventListener('change', prekresli);
  den.uzel.addEventListener('change', prekresli);
  prekresli();
  // Panel jinak sám skočí do prvního pole a klávesnice by zakryla tlačítka.
  for (const pole of [castka, komu, ...cisla]) { pole.disabled = true; setTimeout(() => { pole.disabled = false; }, 0); }
  const vysledek = await panel({
    titulek: qr ? '📱 Dobití QR' : `🎟️ ${co.nazev}`,
    obsah: (zavrit) => {
      ulozit.addEventListener('click', async () => {
        if (qr && cena() < 50) { toast('Napiš, kolik zákazník zaplatil (aspoň 50 Kč).', 'chyba'); castka.focus(); return; }
        if (qr && !komu.value.trim()) { toast('Napiš, komu QR dobíjíš: jméno nebo číslo QR.', 'chyba'); komu.focus(); return; }
        if (!qr && !zkontrolujCisla()) { toast(chybaCisel.textContent, 'chyba'); return; }
        const chybi = qr ? 0 : napsana().filter((c) => !c).length;
        if (chybi && !bezCisla) {
          bezCisla = true;
          prekresli();
          chybaCisel.textContent = kusu === 1 ? 'Napiš číslo voucheru. Když na něm žádné není, ťukni ještě jednou na Zapsat bez čísla.'
            : `Chybí číslo u ${kusuText(chybi)}. Když na nich žádné není, ťukni ještě jednou na Zapsat bez čísla.`;
          cisla.slice(0, kusu).find((p) => !cisloVoucheru(p.value))?.focus();
          return;
        }
        const d = den.hodnoty()[0];
        ulozit.disabled = true;
        try {
          const r = await ctx.data.ulozProdej({ druh, kusu, castka: cena(), platba: platba.hodnoty()[0], komu: komu.value, cisla: qr ? [] : napsana(),
            den: d === 'jiny' ? jinyDen.value || ctx.dnes : pridejDny(ctx.dnes, Number(d)), osoba_id: ctx.spravce ? kdo.hodnoty()[0] : null });
          toast(r?.vFronte ? 'Zapsáno v telefonu, odešle se, až bude signál.' : '✓ Zapsáno');
          zavrit(true);
        } catch (e) { toast(e.message || 'Zápis se nepodařil.', 'chyba'); ulozit.disabled = false; }
      });
      return h('div', { class: 'prodej-panel' },
        qr ? h('div', { class: 'pole' }, castka, h('div', { class: 'vyber prodej-castky' }, [300, 500, 1000, 2000].map((c) => h('button', { type: 'button',
          onclick: () => { castka.value = c; prekresli(); } }, formatKc(c)))))
          : [h('img', { class: 'prodej-velky', src: co.obrazek, alt: co.nazev }), h('div', { class: 'prodej-krokovac' }, krok(-1), pocet, krok(1))],
        souhrn,
        qr ? null : h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Číslo voucheru'), mistoCisel, chybaCisel),
        h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Jak zaplatil'), platba.uzel),
        h('div', { class: 'pole' }, h('div', { class: 'label' }, qr ? 'Komu' : 'Komu (nepovinné)'), komu),
        h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Kdy'), den.uzel, jinyDen),
        lide.length > 1 ? h('div', { class: 'pole' }, h('div', { class: 'label' }, 'Kdo prodal'), kdo.uzel) : null,
        ulozit);
    },
  });
  return vysledek === true;
}

function radekProdeje(ctx, p, poZmene, { sJmenem = false } = {}) {
  return h('li', null, h('button', { class: `radek radek-tl prodej-radek${p.zruseno ? ' zruseny' : ''}`, type: 'button', onclick: () => detailProdeje(ctx, p, poZmene) },
    nahledDruhu(p.druh),
    h('div', { class: 'hlavni' },
      h('div', { class: 'nazev' }, nazevProdeje(p)),
      h('div', { class: 'vedlejsi' }, [sJmenem ? ctx.jmeno(p.osoba_id) : null, cislaProdeje(p), kdyProdano(p, ctx.dnes), textPlatby(p), p.komu].filter(Boolean).join(' · ')),
      h('div', { class: 'podnet-pata' }, stitekProdeje(p), p.vFronte ? h('span', { class: 'stitek' }, '⏳ čeká na signál') : null)),
    h('b', { class: 'prodej-cena' }, formatKc(p.castka))));
}

async function detailProdeje(ctx, p, poZmene) {
  const smiZrusit = !p.zruseno && (ctx.spravce || !p.vyuctovano);
  const radek = (a, b) => (b ? h('div', { class: 'prodej-udaj' }, h('span', null, a), h('b', null, b)) : null);
  const akce = await panel({
    titulek: nazevProdeje(p),
    podtitulek: formatKc(p.castka),
    obsah: (zavrit) => h('div', null,
      radek('Prodal', ctx.jmeno(p.osoba_id)),
      radek(p.kusu > 1 ? 'Čísla voucherů' : 'Číslo voucheru', cislaProdeje(p)?.replace(/^č\. /, '')),
      radek('Kdy', kdyProdano(p, ctx.dnes)),
      radek('Zaplaceno', textPlatby(p)),
      radek('Komu', p.komu),
      radek('Vyúčtováno', p.vyuctovano ? `${formatDatum(dnesISO(new Date(p.vyuctovano)), true)}${p.vyuctoval ? ` · ${ctx.jmeno(p.vyuctoval)}` : ''}` : p.zruseno ? null : 'zatím ne'),
      radek('Zrušeno', p.zruseno ? `${formatDatum(dnesISO(new Date(p.zruseno)), true)}${p.zrusil ? ` · ${ctx.jmeno(p.zrusil)}` : ''}${p.zruseno_proc ? ` · ${p.zruseno_proc}` : ''}` : null),
      h('div', { class: 'tlacitka', style: { marginTop: '16px' } },
        ctx.spravce && p.vyuctovano && !p.zruseno ? h('button', { class: 'tl svetle', type: 'button', onclick: () => zavrit('zpet') }, '↩︎ Vrátit vyúčtování') : null,
        smiZrusit ? h('button', { class: 'tl svetle', type: 'button', style: { color: 'var(--cervena)' }, onclick: () => zavrit('zrusit') }, 'Zrušit zápis') : null),
      !smiZrusit && !p.zruseno ? h('p', { class: 'napoveda' }, 'Vyúčtovaný prodej může změnit jen Michal.') : null),
  });
  try {
    if (akce === 'zpet') { await ctx.data.vyuctujProdeje([p.id], true); toast('Vráceno mezi nevyúčtované'); }
    if (akce === 'zrusit') {
      if (!await potvrd('Zrušit zápis?', `${nazevProdeje(p)} za ${formatKc(p.castka)} se přestane počítat. ${ctx.spravce ? 'V seznamu zůstane jako zrušený.' : 'Michal ho uvidí jako zrušený.'}`,
        { ano: 'Zrušit zápis', nebezpecne: true })) return;
      await ctx.data.zrusProdej(p.id);
      toast('Zápis je zrušený');
    }
  } catch (e) { toast(e.message || 'Nepodařilo se.', 'chyba'); }
  if (akce) poZmene();
}

/** Správce převezme peníze od jednoho člověka: zaškrtnuté prodeje se vyúčtují najednou. */
async function vyuctovatCloveka(ctx, o, poZmene) {
  const vybrane = new Set(o.prodeje.map((p) => p.id));
  const potvrdit = h('button', { class: 'tl zelene velke plne', type: 'button' });
  const prekresli = () => {
    const v = o.prodeje.filter((p) => vybrane.has(p.id));
    const hotove = v.filter((p) => p.platba === 'hotove').reduce((a, p) => a + Number(p.castka), 0);
    potvrdit.disabled = !v.length;
    potvrdit.textContent = !v.length ? 'Nic není vybrané' : hotove ? `Převzal jsem ${formatKc(hotove)}` : 'Platby na účtu sedí';
  };
  const hotovo = await panel({
    titulek: `Vyúčtovat: ${ctx.jmeno(o.osoba_id)}`,
    podtitulek: [o.hotove ? `hotově ${formatKc(o.hotove)}` : null, o.ucet ? `na účet ${formatKc(o.ucet)} (ověř v bance)` : null].filter(Boolean).join(' · '),
    obsah: (zavrit) => {
      potvrdit.addEventListener('click', async () => {
        potvrdit.disabled = true;
        try {
          const r = await ctx.data.vyuctujProdeje([...vybrane]);
          toast(r?.vFronte ? 'Uloženo v telefonu, odešle se, až bude signál.' : '✓ Vyúčtováno');
          zavrit(true);
        } catch (e) { toast(e.message || 'Nepodařilo se.', 'chyba'); prekresli(); }
      });
      prekresli();
      return h('div', null,
        h('ul', { class: 'seznam prodej-vyuctovat' }, o.prodeje.map((p) => h('li', null, h('label', { class: 'radek' },
          h('input', { type: 'checkbox', class: 'zapis-hotovo', checked: true, onchange: (e) => { if (e.target.checked) vybrane.add(p.id); else vybrane.delete(p.id); prekresli(); } }),
          h('div', { class: 'hlavni' }, h('div', { class: 'nazev' }, nazevProdeje(p)),
            h('div', { class: 'vedlejsi' }, [cislaProdeje(p), kdyProdano(p, ctx.dnes), textPlatby(p), p.komu].filter(Boolean).join(' · '))),
          h('b', { class: 'prodej-cena' }, formatKc(p.castka)))))),
        potvrdit);
    },
  });
  if (hotovo) poZmene();
}

async function upravitPocty(ctx, zbyva, poZmene) {
  const pole = Object.fromEntries(zbyva.map((z) => {
    const i = h('input', { class: 'vstup', type: 'number', inputmode: 'numeric', min: 0, max: 99999, id: `pocet-${z.druh}` });
    i.value = z.celkem;
    return [z.druh, i];
  }));
  const ok = await panel({
    titulek: 'Kolik voucherů je k prodeji',
    podtitulek: 'Celkem i s těmi, co jsou v appce zapsané jako prodané.',
    obsah: (zavrit) => h('div', null,
      zbyva.map((z) => h('div', { class: 'pole' }, h('label', { for: `pocet-${z.druh}` }, `${DRUHY_PRODEJE[z.druh].nazev} (prodáno ${z.prodano})`), pole[z.druh])),
      h('button', { class: 'tl velke plne', type: 'button', onclick: async () => {
        const pocty = Object.fromEntries(Object.entries(pole).map(([k, i]) => [k, Math.max(0, Math.round(Number(i.value) || 0))]));
        try { await ctx.data.ulozNastaveni('vouchery_pocty', pocty); ctx.zaklad.nastaveni.vouchery_pocty = pocty; toast('Uloženo'); zavrit(true); }
        catch (e) { toast(e.message || 'Uložení se nepodařilo.', 'chyba'); }
      } }, 'Uložit')),
  });
  if (ok) poZmene();
}

export async function obrazovkaProdej(ctx) {
  if (!prodejZapnuty(ctx.zaklad.nastaveni)) {
    return h('div', null, hlavicka(ctx, 'Prodej QR a voucherů', { zpet: '/vice' }), obrazovka(prazdne('🎟️', 'Prodej se ještě připravuje.')));
  }
  let prodeje = [];
  let zbyva = [];
  let prodana = [];   // čísla voucherů, která už někdo z týmu prodal
  const nacti = async () => {
    [prodeje, zbyva, prodana] = await Promise.all([ctx.data.prodeje(), ctx.data.prodejeZbyva().catch(() => zbyva), ctx.data.voucheryProdane().catch(() => prodana)]);
  };
  await nacti();
  const telo = h('div');
  let vse = false;
  const obnov = async () => { try { await nacti(); } catch { /* zůstane, co bylo */ } vykresli(); };
  const prodat = async (druh) => { if (await zapsatProdej(ctx, druh, prodana.map((x) => x.cislo))) await obnov(); };
  const zbyvaKusu = (druh) => { const z = zbyva.find((x) => x.druh === druh); return z ? z.celkem - z.prodano : null; };
  const dlazdice = (druh) => h('button', { class: 'prodej-dlazdice', type: 'button', onclick: () => prodat(druh) },
    h('img', { src: DRUHY_PRODEJE[druh].obrazek, alt: 'Voucher' }),
    h('b', null, formatKc(DRUHY_PRODEJE[druh].cena)),
    h('span', null, zbyvaKusu(druh) == null ? `kredit ${formatKc(DRUHY_PRODEJE[druh].kredit)}` : `zbývá ${kusuText(Math.max(0, zbyvaKusu(druh)))}`));

  function kartaMoje() {
    const moje = vyuctovaniLidi(prodeje).find((o) => o.osoba_id === ctx.ja.id);
    if (!moje) return prodeje.length ? h('section', { class: 'karta prodej-stav hotovo' }, h('h2', null, '✅ Všechno máš vyúčtované')) : null;
    return h('section', { class: 'karta prodej-stav' },
      h('h2', null, moje.hotove ? 'Máš u sebe k vyúčtování' : 'Čeká na vyúčtování'),
      h('div', { class: 'prodej-velka-castka' }, formatKc(moje.hotove || moje.ucet)),
      h('p', { class: 'popis' }, [prodeju(moje.prodeje.length), moje.hotove && moje.ucet ? `k tomu ${formatKc(moje.ucet)} přišlo na účet` : null,
        moje.hotove ? 'peníze předej Michalovi' : 'zákazník platil na účet'].filter(Boolean).join(' · ')));
  }
  function kartaVyuctovani() {
    const lide = vyuctovaniLidi(prodeje);
    return h('section', { class: `karta prodej-stav${lide.length ? '' : ' hotovo'}` },
      h('h2', null, lide.length ? '💰 K vyúčtování' : '✅ Všechno je vyúčtované'),
      lide.length ? h('ul', { class: 'seznam' }, lide.map((o) => h('li', null, h('div', { class: 'radek zalomit' },
        h('div', { class: 'hlavni' }, h('div', { class: 'nazev' }, ctx.jmeno(o.osoba_id)),
          h('div', { class: 'vedlejsi' }, [prodeju(o.prodeje.length), `od ${formatDatum(o.prodeje[0].den)}`, !o.hotove ? 'platba na účet' : o.ucet ? `a na účet ${formatKc(o.ucet)}` : null].filter(Boolean).join(' · '))),
        h('div', { class: 'radek-akce' }, h('b', { class: 'prodej-cena' }, formatKc(o.hotove || o.ucet)),
          h('button', { class: 'tl zelene', type: 'button', onclick: () => vyuctovatCloveka(ctx, o, obnov) }, 'Vyúčtovat')))))) : null);
  }
  function kartaZbyva() {
    if (!zbyva.length) return null;
    return h('section', { class: 'karta' },
      h('h2', null, '🎟️ Kolik voucherů má zbývat'),
      zbyva.map((z) => {
        const n = z.celkem - z.prodano;
        const cisla = prodana.filter((x) => x.druh === z.druh).map((x) => x.cislo).sort((a, b) => a.localeCompare(b, 'cs', { numeric: true }));
        return h('div', { class: 'prodej-zbyva' }, nahledDruhu(z.druh),
          h('div', { class: 'hlavni' }, h('div', { class: 'nazev' }, DRUHY_PRODEJE[z.druh].nazev),
            h('div', { class: 'vedlejsi' }, `prodáno ${z.prodano} z ${z.celkem}`),
            cisla.length ? h('div', { class: 'vedlejsi' }, `prodaná čísla: ${cisla.join(', ')}`) : null,
            n < 0 ? h('div', { class: 'prodej-pozor' }, 'Prodáno víc, než je k prodeji. Uprav počty.') : null),
          h('b', { class: 'prodej-cena' }, kusuText(Math.max(0, n))));
      }),
      ctx.spravce ? [h('p', { class: 'popis' }, 'Když jich v ruce máš míň, někdo prodal a nezapsal.'),
        h('button', { class: 'tl svetle plne', type: 'button', style: { marginTop: '10px' }, onclick: () => upravitPocty(ctx, zbyva, obnov) }, 'Upravit počty')] : null);
  }
  function kartaSeznam() {
    if (!prodeje.length) return prazdne('🎟️', ctx.spravce ? 'Zatím nikdo nic nezapsal.' : 'Až něco prodáš, zapiš to nahoře. Uvidíš tu, co už je vyúčtované.');
    const rady = vse ? prodeje : prodeje.slice(0, 15);
    return h('section', { class: 'karta' },
      h('h2', null, ctx.spravce ? 'Všechny prodeje' : 'Moje prodeje', h('span', { class: 'pocet' }, String(prodeje.length))),
      h('ul', { class: 'seznam' }, rady.map((p) => radekProdeje(ctx, p, obnov, { sJmenem: ctx.spravce }))),
      prodeje.length > rady.length ? h('button', { class: 'tl svetle plne', type: 'button', style: { marginTop: '10px' }, onclick: () => { vse = true; vykresli(); } }, `Ukázat všechny (${prodeje.length})`) : null);
  }
  function vykresli() {
    const prodejni = h('section', { class: 'karta' },
      h('h2', null, 'Co jsi prodal?'),
      h('p', { class: 'popis' }, 'Zapiš každý prodej hned, i když zákazník platil na účet.'),
      h('div', { class: 'prodej-mrizka' }, dlazdice('voucher500'), dlazdice('voucher1000'),
        h('button', { class: 'prodej-dlazdice siroka', type: 'button', onclick: () => prodat('qr') },
          h('span', { class: 'prodej-qr', 'aria-hidden': 'true' }, '📱'), h('span', { class: 'prodej-qr-text' }, h('b', null, 'Dobití QR'), h('span', null, 'jakákoli částka, hotově 10 % navíc')))));
    nahrad(telo, ctx.spravce ? [kartaVyuctovani(), prodejni, kartaZbyva()] : [prodejni, kartaMoje()], kartaSeznam());
  }
  vykresli();
  return h('div', null,
    hlavicka(ctx, 'Prodej QR a voucherů', { zpet: '/vice', pod: ctx.spravce ? 'Kdo co prodal a co je vyúčtované' : 'Zapiš prodej a hlídej vyúčtování' }),
    obrazovka(pruhUkazky(ctx), telo));
}

/** Karta na úvodu: správce vidí, kdo má co k vyúčtování, prodávající svoje peníze. Jinak nic. */
export function kartaProdeje(ctx, prodeje) {
  if (!ctx.ja || ctx.nahled || !prodeje?.some(kVyuctovani)) return null;
  const lide = vyuctovaniLidi(prodeje).filter((o) => ctx.spravce || o.osoba_id === ctx.ja.id);
  if (!lide.length) return null;
  const hotove = lide.reduce((a, o) => a + o.hotove, 0);
  const ucet = lide.reduce((a, o) => a + o.ucet, 0);
  return h('a', { class: 'karta karta-odkaz prodej-dnes', href: '#/prodej' }, h('div', { class: 'radek' },
    h('div', { class: 'hlavni' },
      h('h2', null, `🎟️ ${ctx.spravce ? 'Prodeje k vyúčtování' : 'K vyúčtování'}: ${formatKc(hotove || ucet)}`),
      h('p', { class: 'popis' }, ctx.spravce ? lide.map((o) => `${ctx.jmeno(o.osoba_id)} ${formatKc(o.hotove || o.ucet)}${o.hotove ? '' : ' na účet'}`).join(' · ')
        : hotove ? 'Peníze za vouchery a QR předej Michalovi.' : 'Zákazník platil na účet, Michal to ověří.')),
    ikona('sipka')));
}
