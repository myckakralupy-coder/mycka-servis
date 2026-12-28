// Více: návody, nákup a sklad, kontakty, ředění RIMu a (pro správce) správa.
import { h } from '../ui.js';
import { hlavicka, obrazovka, pruhUkazky } from './spolecne.js';
import { zasobaDilu, formatTeplota, formatRozsah, pridejDny, okamzikVPraze, formatDatum, formatKc, podnetyNaUvod, poradiNapadu, prodejZapnuty, textNapadu, vyuctovaniLidi } from '../logika.js';
import { nactiSud, kratkyRecept } from './rim_sud.js';
import { kdyDen } from './kalendar.js';
import { SPRAVA_KLUBU, otevriSpravuKlubu } from './sprava.js';
import { nabizetInstalaci, instalovat } from '../instalace.js';
import { rezimTady } from '../oznameni.js';

const litru = (x) => `${String(x).replace('.', ',')} l`;

export async function obrazovkaVice(ctx) {
  const [nakup, dily, navody, smeny, zadosti, zapisnik, zarizeni, vodomer, podnety, prodeje, ohlasy] = await Promise.all([
    ctx.data.nakup().catch(() => []), ctx.data.dily().catch(() => []), ctx.data.navody().catch(() => []),
    ctx.data.smeny(ctx.dnes, pridejDny(ctx.dnes, 14)).catch(() => []),
    ctx.spravce ? ctx.data.zadosti().catch(() => []) : [],
    ctx.nahled ? [] : ctx.data.zapisnik().catch(() => []),
    ctx.brigada ? [] : ctx.data.zarizeni().catch(() => []),
    ctx.brigada ? [] : ctx.data.vodomer().catch(() => []),
    ctx.nahled ? [] : ctx.data.podnety().catch(() => []),
    ctx.nahled || !prodejZapnuty(ctx.zaklad.nastaveni) ? [] : ctx.data.prodeje().catch(() => []),
    ctx.spravce ? ctx.data.ohlasyCekaji() : null,
  ]);
  const { nove: novePodnety, odpovedi } = podnetyNaUvod(podnety, ctx.ja);
  const vede = poradiNapadu(podnety, ctx.zaklad?.osoby)[0];
  const kVyuctovani = vyuctovaniLidi(prodeje).filter((o) => ctx.spravce || o.osoba_id === ctx.ja.id).reduce((a, o) => a + (o.hotove || o.ucet), 0);
  const otevreneUkoly = zapisnik.filter((z) => z.ukol && !z.hotovo);
  const zmeskane = otevreneUkoly.filter((z) => z.pripomenout && new Date(z.pripomenout) <= new Date()).length;
  const mojeDalsi = smeny.filter((s) => s.osoba_id === ctx.ja.id
    && Date.parse(okamzikVPraze(s.den, String(s.konec).slice(0, 5))) > Date.now())[0];
  const kNakupu = nakup.filter((n) => n.stav === 'k_nakupu');
  const urgentni = kNakupu.filter((n) => n.urgentni).length;
  const dochazi = dily.filter((d) => d.okruh !== 'chemie' && ['dochazi', 'doslo'].includes(zasobaDilu(d))).length;
  const dochaziChemie = dily.filter((d) => d.okruh === 'chemie' && ['dochazi', 'doslo'].includes(zasobaDilu(d))).length;
  const posledniVoda = [...vodomer].sort((a, b) => (a.datum < b.datum ? 1 : -1))[0];

  // Ředění RIMu: dnešní kanystr podle stavu sudu, bez kalibrace aspoň řádek tabulky podle předpovědi.
  const rim = h('span', null, 'Kolik nemrzky do kanystru a do sudu');
  nactiSud(ctx).then((sud) => {
    const recept = kratkyRecept(sud);
    if (recept) { rim.textContent = recept; return; }
    const r = sud.predpoved;
    if (r && r.min.t <= 0) rim.textContent = `Předpověď ${formatTeplota(r.min.t)} → ${litru(r.radek.koncentrat)} koncentrátu na kanystr`;
  }).catch(() => {});

  // Poslední prvek: oblast (nahlížející vidí jen dlaždice svých oblastí).
  const ceka = ohlasy?.seznam.length || 0;
  const dlazdice = [
    // Instagram a Facebook: jen majitel, ostatní ani dlaždici (Michal 28. 12., db/061)
    ...(ohlasy || ctx.data.majitel ? [['#/ohlasy', '📸', 'Instagram a Facebook', ceka ? `Čeká na reakci: ${ceka}` : ohlasy?.napojeni.pripojeno === null ? 'Ještě připojit' : 'Všechno vyřízené',
      ceka ? 'cervena' : 'fialova', null]] : []),
    // Zápisník (3. 12.): úkoly a poznámky každého, vidí ho všichni kromě nahlížejících
    ...(ctx.nahled ? [] : [['#/zapisnik', '📝', 'Zápisník / upomínky',
      otevreneUkoly.length ? `${otevreneUkoly.length} ${otevreneUkoly.length === 1 ? 'úkol' : otevreneUkoly.length < 5 ? 'úkoly' : 'úkolů'}`
        + (zmeskane ? ` · ${zmeskane} po čase` : '') : 'Úkoly a poznámky, s připomínkou', zmeskane ? 'cervena' : 'modra', null],
    // Prodej QR a voucherů s vyúčtováním, podněty od týmu (Michal 19. 12., db/056 a 057)
    ...(prodejZapnuty(ctx.zaklad.nastaveni) ? [['#/prodej', '🎟️', 'Prodej QR a voucherů', kVyuctovani ? `K vyúčtování ${formatKc(kVyuctovani)}` : ctx.spravce ? 'Všechno je vyúčtované' : 'Zapiš každý prodej',
      kVyuctovani ? 'oranzova' : 'zelena', null]] : []),
    ['#/podnety', '💡', 'Podněty ke zlepšení, nápady', novePodnety.length ? `${novePodnety.length} ${novePodnety.length === 1 ? 'nový' : novePodnety.length < 5 ? 'nové' : 'nových'}`
      : odpovedi.length ? 'Máš odpověď' : vede ? `${vede.osoba_id === ctx.ja.id ? 'Vedeš ty' : `Vede ${ctx.jmeno(vede.osoba_id)}`}: ${textNapadu(vede.napadu)}` : ctx.spravce ? 'Co píše tým' : 'Napiš, co by šlo dělat líp', novePodnety.length || odpovedi.length ? 'cervena' : 'modra', null]]),
    ['#/kalendar', '📅', 'Kalendář', mojeDalsi ? `Tvoje směna: ${kdyDen(mojeDalsi.den, ctx.dnes)} ${formatRozsah(mojeDalsi.zacatek, mojeDalsi.konec)}`
      : 'Směny, akce a servis', 'tyrkysova', 'kalendar'],
    ['#/navody', '📖', 'Návody', `${navody.length} ${navody.length >= 2 && navody.length <= 4 ? 'postupy' : 'postupů'} s fotkami`, 'modra', 'navody'],
    ['#/sklad', '🛒', 'Nákup a sklad',
      [kNakupu.length ? `${kNakupu.length} k nákupu` : 'Nic k nákupu', urgentni ? `${urgentni} urgentní` : null,
        dochazi ? `${dochazi} ${dochazi === 1 ? 'díl dochází' : 'díly docházejí'}` : null,
        dochaziChemie ? `chemie: ${dochaziChemie} dochází` : null].filter(Boolean).join(' · '),
      urgentni || dochazi || dochaziChemie ? 'cervena' : 'oranzova', 'sklad'],
    // Katalog zařízení a vodoměr (db/041, Michal 12. 12.)
    ...(ctx.brigada ? [] : [
      ['#/zarizeni', '🔧', 'Katalog zařízení', zarizeni.length ? `${zarizeni.length} zařízení – výrobce, model, výrobní čísla` : 'Výrobce, model, výrobní čísla', 'seda', 'servis'],
      ['#/energie', '💧', 'Voda a energie', posledniVoda
        ? `Vodoměr ${new Intl.NumberFormat('cs-CZ').format(Number(posledniVoda.stav))} m³ (${formatDatum(posledniVoda.datum)})${ctx.spravce ? ' · vyúčtování' : ''}`
        : 'Stav vodoměru' + (ctx.spravce ? ' a vyúčtování energií' : ''), 'modra', 'servis'],
    ]),
    // Náklady, archiv faktur, spotřeba a trh (db/049, Michal 15. 12.)
    ...(ctx.spravce ? [['#/naklady', '💸', 'Náklady', 'Faktury, spotřeba proti modelu a ceny proti trhu', 'cervena', null]] : []),
    ['#/kontakty', '📇', 'Kontakty', 'Komu volat – i při havárii', 'zelena', 'navody'],
    ['#/rim', '🧪', 'Ředění RIMu', rim, 'fialova', 'rutina'],
  ].filter((x) => x[5] === null || ctx.smi(x[5]));
  // Nová žádost o přístup se ukáže červeně, ať ji Michal nepřehlédne.
  if (ctx.spravce) {
    dlazdice.push(zadosti.length
      ? ['#/sprava', '⚙️', 'Správa', `${zadosti.length} ${zadosti.length === 1 ? 'žádost' : zadosti.length < 5 ? 'žádosti' : 'žádostí'} o přístup`, 'cervena']
      : ['#/sprava', '⚙️', 'Správa', 'Lidé, sazby a nastavení', 'seda']);
  }
  // Moje AI (6. 12.): Grok a Claude – zeptat se z appky, konektor, kterým AI appku ovládá
  // Chat s AI přímo v appce (7. 12.): Gemini zdarma, zapisuje úkony, ví, kde co je
  if (ctx.smiChat) {
    dlazdice.push(['#/chat', '💬', 'Chat s AI', ctx.spravce ? 'Zapiš úkon nebo se zeptej – AI přímo v appce'
      : 'Zeptej se, co je potřeba udělat a jak – AI přímo v appce', 'fialova']);
  }
  if (ctx.spravce) dlazdice.push(['#/sprava/ai', '🤖', 'Moje AI', 'Připojení chatu, Grok a Claude s konektorem', 'fialova']);
  if (ctx.spravce) dlazdice.push([SPRAVA_KLUBU, '🎁', 'Myčka Klub a web', 'Členové, kupóny, dárky a web ↗', 'modra']);
  // Upozornění (30. 11., od 3. 12. i závady od zákazníků a opravy docházky): každý si zapíná sám
  if (!ctx.nahled && !ctx.brigada) {
    // závady chodí všem povinně; barva ukazuje, jestli jsou v tomhle telefonu zapnutá oznámení
    const NAZVY = { zavada: 'závady', firma: 'nové firmy', klub: 'Klub', dochazka: 'opravy docházky' };
    const moje = Object.keys(NAZVY).filter((k) => k === 'zavada' || (ctx.ja?.upozorneni || []).includes(k));
    const zapnuto = rezimTady(ctx.ja?.id) !== 'vypnuto';
    dlazdice.push(['#/upozorneni', '🔔', 'Upozornění',
      `Chodí mi: ${moje.map((k) => NAZVY[k]).join(', ')}${zapnuto ? '' : ' · oznámení tady vypnutá'}`,
      zapnuto ? 'zelena' : 'seda']);
  }

  return h('div', null,
    hlavicka(ctx, 'Více'),
    obrazovka(
      pruhUkazky(ctx),
      h('nav', { class: 'vice-mrizka', 'aria-label': 'Další části aplikace' },
        dlazdice.map(([odkaz, ikona, nazev, popis, barva]) => h('a', {
          class: `vice-dlazdice ${barva}`, href: odkaz,
          ...(odkaz.startsWith('http') ? { target: '_blank', rel: 'noopener' } : {}), // správa Klubu na serveru webu
          ...(odkaz === SPRAVA_KLUBU ? { onclick: (e) => otevriSpravuKlubu(ctx, e) } : {}), // přihlásí účtem z appky
        },
          h('span', { class: 'vice-ikona', 'aria-hidden': 'true' }, ikona),
          h('span', { class: 'vice-text' }, h('b', null, nazev), h('span', null, popis)),
          h('span', { class: 'vice-sipka', 'aria-hidden': 'true' }, '›'))),
        // V prohlížeči na telefonu: appka na plochu (i když ji někdo na úvodu schoval).
        nabizetInstalaci() ? h('button', { class: 'vice-dlazdice seda instalace', type: 'button', onclick: instalovat },
          h('span', { class: 'vice-ikona', 'aria-hidden': 'true' }, '📲'),
          h('span', { class: 'vice-text' }, h('b', null, 'Appka na plochu'), h('span', null, 'Nainstalovat do telefonu')),
          h('span', { class: 'vice-sipka', 'aria-hidden': 'true' }, '›')) : null)));
}
