// Záloha servisní aplikace ze serveru webu (Michal 12. 12. 2026: „Udělej to neprůstřelný i s daty“). Server webu
// (api.myckakralupy.cz) drží posledních 7 nočních záloh servisní databáze a kopie souborů z úložiště appky – druhé
// místo vedle Google Disku. Tenhle skript je stáhne do složky ve stejném tvaru, jako leží na Disku („Myčka – zálohy“:
// mycka-zaloha-….json.gz a fotky/…), a pak jde obnova stejně jako z Disku (scripts/obnova_zalohy.mjs, README).
//
//   ADMIN_HESLO=… node scripts/stahni_zalohu_z_webu.mjs [složka] [--zaloha mycka-zaloha-RRRR-MM-DD-HHMM.json.gz]
//   volby: --seznam (jen vypíše, co na serveru je), --server https://api.myckakralupy.cz
//
// Heslo je heslo správy webu (proměnná Workeru ADMIN_PASSWORD), skript ho bere jen z proměnné prostředí ADMIN_HESLO.
// Bez --zaloha stáhne nejnovější zálohu. Kontrolní součet každé zálohy ověří.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createHash } from 'node:crypto';

async function volej(server, heslo, cesta, telo, surove = false) {
  let posledni;
  for (let pokus = 0; pokus < 4; pokus++) {
    try {
      const r = await fetch(`${server}/api/servis/zaloha/${cesta}`, {
        method: 'POST', headers: { Authorization: `Bearer ${heslo}`, 'Content-Type': 'application/json' }, body: JSON.stringify(telo || {}),
      });
      if (surove && r.ok) return r;
      const d = await r.json().catch(() => null);
      if (r.status >= 500 && pokus < 3) throw new Error(d?.error || `server odpověděl ${r.status}`);
      if (!r.ok || !d?.ok) throw Object.assign(new Error(d?.error || `server odpověděl ${r.status}`), { konec: true });
      return d;
    } catch (e) {
      if (e.konec) throw e;
      posledni = e;
      await new Promise((ok) => setTimeout(ok, 1000 * (pokus + 1)));
    }
  }
  throw posledni;
}

/** Stáhne zálohu nebo soubor po kusech (base64) a vrátí bajty a hlavičky. */
async function stahniKusy(server, heslo, co) {
  let text = '';
  let hlavicky = null;
  for (let kus = 0; ; kus++) {
    const r = await volej(server, heslo, 'stahnout', { ...co, kus }, true);
    hlavicky = r.headers;
    text += await r.text();
    if (kus + 1 >= Number(r.headers.get('X-Kusu'))) break;
  }
  const bajty = Buffer.from(text, 'base64');
  if (bajty.length !== Number(hlavicky.get('X-Velikost'))) throw new Error('Záloha nedorazila celá (nesedí velikost).');
  return { bajty, sha256: hlavicky.get('X-Sha256') };
}

export async function stahniZalohuServisu({ server, heslo, slozka, zaloha = null, jenSeznam = false, log = console.log }) {
  const s = await volej(server, heslo, 'seznam', {});
  log(`Na serveru webu: ${s.zalohy.length} záloh servisu, ${s.soubory.filter((f) => !f.zmizel).length} souborů (a ${s.soubory.filter((f) => f.zmizel).length} smazaných v appce, ještě 30 dní).`);
  for (const z of s.zalohy) log(`  ${z.nazev}  ${Math.round(z.velikost / 1024)} kB${z.info?.radku ? `, ${z.info.radku} řádků` : ''}`);
  if (jenSeznam) return s;
  const vybrana = zaloha ? s.zalohy.find((z) => z.nazev === zaloha) : s.zalohy[0];
  if (!vybrana) throw new Error(zaloha ? `Záloha ${zaloha} na serveru není.` : 'Na serveru webu žádná záloha servisu není.');
  mkdirSync(slozka, { recursive: true });
  const z = await stahniKusy(server, heslo, { zaloha: vybrana.nazev });
  const otisk = createHash('sha256').update(z.bajty).digest('hex');
  if (otisk !== vybrana.sha256) throw new Error('Záloha je poškozená (nesedí kontrolní součet).');
  writeFileSync(join(slozka, vybrana.nazev), z.bajty);
  let souboru = 0;
  for (const f of s.soubory) {
    const cil = join(slozka, f.nazev);
    if (!cil.startsWith(resolve(slozka))) continue;
    const { bajty } = await stahniKusy(server, heslo, { soubor: f.nazev });
    mkdirSync(dirname(cil), { recursive: true });
    writeFileSync(cil, bajty);
    souboru++;
  }
  log(`Staženo do ${slozka}: ${vybrana.nazev} (kontrolní součet sedí) a ${souboru} souborů. Obnova: README → Záloha a obnova.`);
  return { soubor: join(slozka, vybrana.nazev), nazev: vybrana.nazev, souboru };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const argv = process.argv.slice(2);
  const volba = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv.splice(i, 2)[1] : null; };
  const server = (volba('--server') || 'https://api.myckakralupy.cz').replace(/\/$/, '');
  const zaloha = volba('--zaloha');
  const jenSeznam = argv.includes('--seznam');
  const [slozka] = argv.filter((x) => x !== '--seznam');
  const heslo = process.env.ADMIN_HESLO || '';
  if (!heslo) {
    console.error('Chybí heslo správy webu: ADMIN_HESLO=… node scripts/stahni_zalohu_z_webu.mjs [složka] [--zaloha …] [--seznam]');
    process.exit(1);
  }
  try {
    await stahniZalohuServisu({ server, heslo, zaloha, jenSeznam, slozka: resolve(slozka || 'zaloha-servisu-z-webu') });
  } catch (e) {
    console.error(`Nepovedlo se: ${e.message}`);
    process.exit(1);
  }
}
