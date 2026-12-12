// Test skriptu zálohy na Google Disk (google/zaloha.gs.txt, verze 2) a zálohy dat webu (supabase/functions/zaloha/web.js)
// bez Googlu a bez serveru: skript běží nad napodobeninou Disku (test/gas_mock.mjs), server webu je napodobený v paměti.
// Hlídá hlavně (Michal 12. 12.: „Udělej to neprůstřelný i s daty“ a „účty všech lidí a flotil s galeriemi“):
//  - data webu a fotky z galerií leží ve „Web myčky“ a záloha servisu na ně nesahá (nesmaže je jako „zmizelé z appky“),
//  - fotky, které z webu zmizely (po 60 dnech), jdou do koše hned, ale když zmizí naráz moc, nic se nemaže,
//  - seznam fotek se po ztrátě sestaví znovu podle složek, dvojí soubor se uklidí,
//  - stažení dat webu po stránkách, názvy fotek, dávky fotek na Disk do 6 MB a dohánění, když nestačí čas.
// Použití: node test/test_zaloha_skript.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import { nactiSkript } from './gas_mock.mjs';
import { exportWebu, blobyNaDisk, souborBlobu, zalohyKeSmazani, typSouboru } from '../supabase/functions/zaloha/web.js';

const koren = join(dirname(fileURLToPath(import.meta.url)), '..');
const KOD = readFileSync(join(koren, 'google/zaloha.gs.txt'), 'utf8');
let ok = 0;
const chyby = [];
const over = (popis, je, ma) => {
  const a = JSON.stringify(je);
  const b = JSON.stringify(ma);
  if (a === b) ok++;
  else chyby.push(`✗ ${popis}\n   je:     ${a}\n   má být: ${b}`);
};
const b64 = (buf) => Buffer.from(buf).toString('base64');
const sha = (buf) => createHash('sha256').update(buf).digest('hex');
const jmena = (pole) => pole.map((f) => f.jmeno).sort();

// ---------- Skript na Disku ----------
{
  const s = nactiSkript(KOD);
  over('doGet ukáže verzi 2', JSON.parse(s.doGet().getContent()), { ok: true, aplikace: 'mycka-zaloha', verze: 2, pripojeno: false });
  const p = s.posli({ akce: 'pripojit' });
  over('připojení vydá klíč a verzi', [p.ok, p.klic.length, p.verze], [true, 64, 2]);
  const klic = p.klic;
  over('bez klíče nic', s.posli({ akce: 'stav', klic: 'x' }).chyba, 'Neplatný klíč.');
  over('neznámá akce i s verzí', s.posli({ akce: 'neco', klic }), { ok: false, chyba: 'Neznámá akce.', verze: 2 });

  // servis: záloha databáze a fotky jako dřív
  const gz = Buffer.from([0x1f, 0x8b, 1, 2, 3, 4, 5, 250, 251]);
  let r = s.posli({ akce: 'zaloha', klic, nazev: 'mycka-zaloha-2026-12-12-0317.json.gz', data: b64(gz), velikost: gz.length, sha256: sha(gz), popis: 'test' });
  over('záloha servisu uložená, odpověď s verzí', [r.ok, r.verze, r.velikost], [true, 2, gz.length]);
  r = s.posli({ akce: 'zaloha', klic, nazev: 'mycka-zaloha-2026-12-12-0318.json.gz', data: b64(gz), velikost: gz.length, sha256: 'a'.repeat(64) });
  over('poškozená záloha neprojde', r.chyba, 'Záloha dorazila poškozená (nesedí kontrolní součet).');
  const foto = Buffer.from('fotka-servisu');
  r = s.posli({ akce: 'fotky', klic, soubory: [{ n: 'fotky/zavady/a.jpg', v: 'e1', typ: 'image/jpeg', data: b64(foto) }] });
  over('fotka servisu uložená', r.ulozeno, 1);

  // web: záloha dat webu do „Web myčky“, ne vedle záloh servisu
  const wz = Buffer.from([0x1f, 0x8b, 9, 9, 9]);
  r = s.posli({ akce: 'web_zaloha', klic, nazev: 'web-zaloha-2026-12-12-0347.json.gz', data: b64(wz), velikost: wz.length, sha256: sha(wz), popis: '89 řádků' });
  over('záloha webu uložená', [r.ok, r.verze], [true, 2]);
  over('záloha webu leží ve Web myčky', jmena(s.soubory(s.slozka('Myčka – zálohy', 'Web myčky'))), ['web-zaloha-2026-12-12-0347.json.gz']);
  over('záloha servisu zvlášť', jmena(s.soubory(s.slozka('Myčka – zálohy'))), ['mycka-zaloha-2026-12-12-0317.json.gz']);
  over('špatný název zálohy webu ne', s.posli({ akce: 'web_zaloha', klic, nazev: 'mycka-zaloha-2026-12-12-0317.json.gz', data: b64(wz) }).chyba, 'Špatný název zálohy.');

  // fotky webu
  const F = { 'fleet_photos/1.jpg': Buffer.alloc(1000, 1), 'fleet_photos/2.jpg': Buffer.alloc(2000, 2), 'reports/7.png': Buffer.alloc(300, 7) };
  const seznam = (o = F) => Object.entries(o).map(([n, d]) => ({ n, v: String(d.length) }));
  r = s.posli({ akce: 'web_chybi', klic, soubory: seznam() });
  over('na začátku chybí všechny fotky webu', [r.chybi.sort(), r.mam, r.doKose, r.podezrele], [Object.keys(F).sort(), 0, 0, 0]);
  r = s.posli({ akce: 'web_fotky', klic, soubory: Object.entries(F).map(([n, d]) => ({ n, v: String(d.length), typ: typSouboru(n), data: b64(d) })) });
  over('fotky webu uložené', [r.ulozeno, r.mam], [3, 3]);
  over('fotky webu v podsložkách podle tabulek', [jmena(s.soubory(s.slozka('Myčka – zálohy', 'Web myčky', 'fleet_photos'))), jmena(s.soubory(s.slozka('Myčka – zálohy', 'Web myčky', 'reports')))], [['1.jpg', '2.jpg'], ['7.png']]);
  over('fotka webu celá a s typem', (() => { const f = s.soubory(s.slozka('Myčka – zálohy', 'Web myčky', 'reports'))[0]; return [f.bajty.equals(F['reports/7.png']), f.typ]; })(), [true, 'image/png']);
  r = s.posli({ akce: 'web_chybi', klic, soubory: seznam() });
  over('podruhé nic nechybí', [r.chybi, r.mam], [[], 3]);
  r = s.posli({ akce: 'web_chybi', klic, soubory: [...seznam().filter((x) => x.n !== 'fleet_photos/2.jpg'), { n: 'fleet_photos/2.jpg', v: '2500' }] });
  over('jiná velikost = znovu', r.chybi, ['fleet_photos/2.jpg']);

  // záloha servisu nesmí sahat na data webu (v1 by je označila jako zmizelé z appky a po 30 dnech smazala)
  r = s.posli({ akce: 'chybi', klic, soubory: [{ n: 'fotky/zavady/a.jpg', v: 'e1' }] });
  over('servis: nic nechybí, nic do koše', [r.chybi, r.mam, r.doKose], [[], 1, 0]);
  const webSoubory = [...s.g.veci.values()].filter((x) => x instanceof s.g.Soubor && /(fleet_photos|reports)\//.test(`${x.rodic?.jmeno}/`));
  over('servis neoznačil fotky webu jako zmizelé', webSoubory.some((f) => (f.popis || '').includes('zmizel')), false);
  over('servis ani přes fotky nezapíše do Web myčky', s.posli({ akce: 'fotky', klic, soubory: [{ n: 'Web myčky/fleet_photos/1.jpg', v: 'x', data: b64(Buffer.from('x')) }] }).ulozeno, 0);

  // fotka z webu zmizela (60 dní) → hned do koše
  const bez1 = Object.fromEntries(Object.entries(F).filter(([n]) => n !== 'fleet_photos/1.jpg'));
  r = s.posli({ akce: 'web_chybi', klic, soubory: seznam(bez1) });
  over('zmizelá fotka webu hned do koše', [r.doKose, r.mam, r.podezrele], [1, 2, 0]);
  over('na Disku v koši', s.soubory(s.slozka('Myčka – zálohy', 'Web myčky', 'fleet_photos')).find((f) => f.jmeno === '1.jpg').kos, true);
  r = s.posli({ akce: 'web_chybi', klic, soubory: [] });
  over('prázdný seznam nic nemaže', [r.doKose, r.mam], [0, 2]);

  // naráz zmizí moc fotek: nic se nemaže, vrátí kolik
  const mnoho = Object.fromEntries(Array.from({ length: 45 }, (_, i) => [`fleet_photos/${100 + i}.jpg`, Buffer.alloc(10 + i, i)]));
  s.posli({ akce: 'web_fotky', klic, soubory: Object.entries(mnoho).map(([n, d]) => ({ n, v: String(d.length), typ: 'image/jpeg', data: b64(d) })) });
  r = s.posli({ akce: 'web_chybi', klic, soubory: seznam(bez1) });
  over('45 z 47 naráz pryč → podezřelé, nic do koše', [r.podezrele, r.doKose, r.mam], [45, 0, 47]);
  const pul = Object.fromEntries(Object.entries(mnoho).slice(0, 30));
  r = s.posli({ akce: 'web_chybi', klic, soubory: seznam({ ...bez1, ...pul }) });
  over('15 ze 47 pryč (běžné mazání) → do koše', [r.podezrele, r.doKose, r.mam], [0, 15, 32]);

  // seznam fotek se ztratí → sestaví se znovu podle složek; dvojí soubor se uklidí (novější zůstane)
  const indexSoubor = s.soubory(s.slozka('Myčka – zálohy', 'Web myčky')).find((f) => f.jmeno === 'seznam-fotek.json');
  over('seznam fotek existuje', Boolean(indexSoubor) && JSON.parse(indexSoubor.bajty.toString()).soubory['reports/7.png'].v, '300');
  indexSoubor.setTrashed(true);
  const slozkaFlotil = s.slozka('Myčka – zálohy', 'Web myčky', 'fleet_photos');
  const dvojce = slozkaFlotil.createFile({ jmeno: '100.jpg', bajty: Buffer.alloc(10, 0), typ: 'image/jpeg' });
  r = s.posli({ akce: 'web_chybi', klic, soubory: seznam({ ...bez1, ...pul }) });
  over('po ztrátě seznamu nic nechybí', [r.chybi, r.mam], [[], 32]);
  const stoJpg = s.soubory(slozkaFlotil).filter((f) => f.jmeno === '100.jpg');
  over('dvojí soubor: starší do koše, novější zůstal', [stoJpg.filter((f) => !f.kos).length, dvojce.kos], [1, false]);
  over('stav ukáže zálohy i data webu', (({ zaloh, zalohWebu, fotekWebu, verze }) => ({ zaloh, zalohWebu, fotekWebu, verze }))(s.posli({ akce: 'stav', klic })), { zaloh: 1, zalohWebu: 1, fotekWebu: 32, verze: 2 });

  // dokola: starší než 30 dní pryč, nejnovějších 5 vždycky
  for (const den of ['2026-09-01', '2026-09-02', '2026-10-01', '2026-10-02', '2026-10-03', '2026-11-20']) {
    s.posli({ akce: 'web_zaloha', klic, nazev: `web-zaloha-${den}-0347.json.gz`, data: b64(wz), velikost: wz.length });
  }
  const zalohyWebu = s.soubory(s.slozka('Myčka – zálohy', 'Web myčky')).filter((f) => f.jmeno.startsWith('web-zaloha') && !f.kos);
  over('zálohy webu dokola: 5 nejnovějších zůstane, starší než 30 dní do koše', jmena(zalohyWebu),
    ['web-zaloha-2026-10-01-0347.json.gz', 'web-zaloha-2026-10-02-0347.json.gz', 'web-zaloha-2026-10-03-0347.json.gz', 'web-zaloha-2026-11-20-0347.json.gz', 'web-zaloha-2026-12-12-0347.json.gz']);
  over('zálohy servisu tím nedotčené', jmena(s.soubory(s.slozka('Myčka – zálohy')).filter((f) => !f.kos)), ['mycka-zaloha-2026-12-12-0317.json.gz']);

  // hlídání: data webu 50 hodin nepřišla → e-mail, jednou za den; servis v pořádku
  s.g.vlastnosti.set('WEB_POSLEDNI', String(Date.now() - 50 * 3600e3));
  s.g.vlastnosti.set('POSLEDNI', String(Date.now() - 3600e3));
  s.hlidej();
  s.hlidej();
  over('hlídání: e-mail jen za web, jen jednou', s.g.maily.map((m) => m.predmet), ['Záloha dat webu myčky nepřišla']);
  over('e-mail říká, co nepřišlo', /záloha dat webu \(Klub, firmy, galerie\) už 50 hodin/.test(s.g.maily[0].text), true);
}

// ---------- Data webu: stažení po stránkách (napodobený server webu) ----------
const SERVER = {
  prehled: {
    ok: true, format: 'mycka-web-zaloha', verze: 1, server: '1.43.0', vytvoreno: '2026-12-12T01:47:00.000Z', velikost: 123456,
    tabulky: [
      { nazev: 'fleet_photos', sql: 'CREATE TABLE fleet_photos (id INTEGER PRIMARY KEY, taken_at TEXT, image BLOB NOT NULL)', radku: 3, sloupce: ['id', 'taken_at', 'image'], klic: ['id'], bloby: ['image'], povinne: ['image'], bezRowid: false },
      { nazev: 'members', sql: 'CREATE TABLE members (id INTEGER PRIMARY KEY, email TEXT)', radku: 5, sloupce: ['id', 'email'], klic: ['id'], bloby: [], povinne: [], bezRowid: false },
      { nazev: 'reports', sql: 'CREATE TABLE reports (id INTEGER PRIMARY KEY, photo BLOB, photo_type TEXT)', radku: 2, sloupce: ['id', 'photo', 'photo_type'], klic: ['id'], bloby: ['photo'], povinne: [], bezRowid: false },
    ],
    ostatni: [{ type: 'index', name: 'x', tbl_name: 'members', sql: 'CREATE INDEX x ON members (email)' }],
    sekvence: [{ name: 'members', seq: 9 }],
  },
  data: {
    fleet_photos: [1, 2, 3].map((i) => ({ $r: i, id: i, taken_at: `2026-12-0${i}`, image: { $blob: i * 1000 } })),
    members: [1, 2, 3, 4, 5].map((i) => ({ $r: i, id: i, email: `clen${i}@test.cz` })),
    reports: [{ $r: 1, id: 1, photo: { $blob: 500 }, photo_type: 'image/png' }, { $r: 2, id: 2, photo: null, photo_type: null }],
  },
};
const dotazy = [];
const volej = async (telo) => {
  dotazy.push(telo);
  if (telo.akce === 'prehled') return structuredClone(SERVER.prehled);
  if (telo.akce === 'radky') {
    let zbyva = telo.limit;
    const vysledky = [];
    for (const d of telo.dotazy) {
      if (zbyva <= 0) break;
      const radky = structuredClone(SERVER.data[d.tabulka].filter((r) => r.$r > d.po).slice(0, zbyva));
      zbyva -= radky.length;
      vysledky.push({ tabulka: d.tabulka, radky, dalsi: zbyva <= 0 && radky.length ? radky.at(-1).$r : null });
    }
    return { ok: true, vysledky };
  }
  throw new Error('neznámý dotaz');
};
{
  const e = await exportWebu(volej, { limit: 2 });
  over('stažení: všechny řádky po stránkách', e.data.pocty, { fleet_photos: 3, members: 5, reports: 2 });
  over('stažení: bez čísel řádků v záloze', Object.keys(e.data.tabulky.members[0]), ['id', 'email']);
  over('stažení: fotky odkazem s názvem souboru', [e.data.tabulky.fleet_photos[2].image, e.data.tabulky.reports[0].photo], [{ $blob: 3000, soubor: 'fleet_photos/3.jpg' }, { $blob: 500, soubor: 'reports/1.png' }]);
  over('stažení: seznam fotek k Disku', e.bloby.map((b) => [b.n, b.v, b.r]), [['fleet_photos/1.jpg', '1000', 1], ['fleet_photos/2.jpg', '2000', 2], ['fleet_photos/3.jpg', '3000', 3], ['reports/1.png', '500', 1]]);
  over('stažení: formát, schéma bez počtů, indexy, čítače', [e.data.format, e.data.verze, e.data.server, 'radku' in e.data.schema[0], e.data.ostatni.length, e.data.sekvence], ['mycka-web-zaloha', 1, '1.43.0', false, 1, [{ name: 'members', seq: 9 }]]);
  over('stažení: počty', [e.radku, e.tabulek], [10, 3]);
  dotazy.length = 0;
  const jen = await exportWebu(volej, { jenBloby: true });
  over('dohánění: jen tabulky s fotkami', [Object.keys(jen.data.tabulky), jen.bloby.length, dotazy.filter((d) => d.akce === 'radky').length], [['fleet_photos', 'reports'], 4, 1]);
  let chyba = '';
  await exportWebu(async (t) => (t.akce === 'prehled' ? SERVER.prehled : { ok: true, vysledky: [] })).catch((x) => { chyba = x.message; });
  over('server bez řádků → chyba, ne neúplná záloha', chyba, 'Server webu neposlal žádné řádky.');
  chyba = '';
  await exportWebu(volej, { jeCas: () => false }).catch((x) => { chyba = x.message; });
  over('nestihne se → chyba', chyba, 'Data webu se nestihla stáhnout celá.');
  over('název fotky bez klíče a se dvěma fotkami', [souborBlobu('t', { klic: [], bloby: ['a'] }, { $r: 7 }, 'a'), souborBlobu('t', { klic: ['x', 'y'], bloby: ['a', 'b'] }, { x: 1, y: 'box 1/ž' }, 'b')], ['t/r7.jpg', 't/1-box_1__.b.jpg']);
}

// ---------- Fotky webu na Disk: dávky, dohánění, smazané mezitím ----------
{
  const s = nactiSkript(KOD);
  const klic = s.posli({ akce: 'pripojit' }).klic;
  const bajty = (b) => Buffer.alloc(b.delka, b.r);
  const bloby = Array.from({ length: 10 }, (_, i) => ({ n: `fleet_photos/${i + 1}.jpg`, v: String(1_000_000 + i), tabulka: 'fleet_photos', sloupec: 'image', r: i + 1, delka: 1_000_000 + i }));
  const davky = [];
  const naDisk = (telo) => {
    if (telo.akce === 'web_fotky') davky.push(telo.soubory.length);
    const r = s.posli({ ...telo, klic });
    if (!r.ok) throw new Error(r.chyba);
    return r;
  };
  let casu = 4;
  let f = await blobyNaDisk({ bloby, naDisk, stahni: async (b) => bajty(b), base64: b64, jeCas: () => casu-- > 0, davka: 3_000_000, soubezne: 2 });
  over('dohánění: za čas jen část, zbytek příště', [f.poslano, f.zbyva, f.chybelo], [8, 2, 10]);
  over('dávky do limitu (po 2 fotkách nad 1 MB do 3 MB)', davky, [2, 2, 2, 2]);
  f = await blobyNaDisk({ bloby, naDisk, stahni: async (b) => bajty(b), base64: b64, davka: 3_000_000 });
  over('příště zbytek', [f.poslano, f.zbyva, f.chybelo], [2, 0, 2]);
  f = await blobyNaDisk({ bloby, naDisk, stahni: async (b) => bajty(b), base64: b64 });
  over('potřetí nic', [f.poslano, f.zbyva, f.chybelo], [0, 0, 0]);
  const fotka = s.soubory(s.slozka('Myčka – zálohy', 'Web myčky', 'fleet_photos')).find((x) => x.jmeno === '3.jpg');
  over('fotka na Disku celá', [fotka.bajty.length, fotka.bajty[0], fotka.typ], [1_000_002, 3, 'image/jpeg']);
  // fotka mezitím zmizela (stahni → null): nepočítá se do zbývajících
  const dalsi = [...bloby, { n: 'fleet_photos/99.jpg', v: '5', tabulka: 'fleet_photos', sloupec: 'image', r: 99, delka: 5 }];
  f = await blobyNaDisk({ bloby: dalsi, naDisk, stahni: async (b) => (b.r === 99 ? null : bajty(b)), base64: b64 });
  over('mezitím smazaná fotka se přeskočí', [f.poslano, f.zbyva, f.chybelo], [0, 0, 1]);
  let chyba = '';
  await blobyNaDisk({ bloby: dalsi, naDisk, stahni: async () => Buffer.alloc(3), base64: b64 }).catch((x) => { chyba = x.message; });
  over('fotka nedorazila celá → chyba', chyba, 'Fotka fleet_photos/99.jpg nedorazila celá.');
  // fotky z webu smazané po 60 dnech: do koše hned (smazano), nové se dorovnají
  f = await blobyNaDisk({ bloby: bloby.slice(2), naDisk, stahni: async (b) => bajty(b), base64: b64 });
  over('smazané na webu → z Disku pryč', [f.smazano, f.poslano], [2, 0]);
}

// ---------- Dokola v úložišti Supabase ----------
over('zálohy webu ke smazání: starší 30 dní, 5 nejnovějších zůstane', zalohyKeSmazani(
  ['web-zaloha-2026-10-01-0347.json.gz', 'web-zaloha-2026-10-02-0347.json.gz', 'web-zaloha-2026-11-25-0347.json.gz', 'web-zaloha-2026-12-10-0347.json.gz',
    'web-zaloha-2026-12-11-0347.json.gz', 'web-zaloha-2026-12-12-0347.json.gz', 'web-zaloha-2026-12-12-1200.json.gz', 'neco-jineho.txt'], '2026-12-12'),
['web-zaloha-2026-10-02-0347.json.gz', 'web-zaloha-2026-10-01-0347.json.gz']);
over('málo záloh: nic se nemaže', zalohyKeSmazani(['web-zaloha-2025-01-01-0347.json.gz'], '2026-12-12'), []);

console.log(`Testy zálohy na Disk a dat webu: ${ok} v pořádku, ${chyby.length} chyb.`);
if (chyby.length) { console.log(chyby.join('\n')); process.exit(1); }
