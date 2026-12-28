// Testy databáze v PGlite (Postgres v procesu): migrace projdou a pravidla přístupu fungují jako v appce.
// Použití: npm install && node test/test_db.mjs
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';

const koren = join(dirname(fileURLToPath(import.meta.url)), '..');
const sql = (f) => readFileSync(join(koren, f), 'utf8');

const db = new PGlite();
let ok = 0;
const chyby = [];
function over(podminka, popis, detail = '') {
  if (podminka) ok++;
  else chyby.push(`✗ ${popis}${detail ? ` – ${detail}` : ''}`);
}

await db.exec(sql('test/supabase_stub.sql'));
for (const f of ['db/001_schema.sql', 'db/002_data.sql', 'db/003_storage.sql', 'db/004_web.sql', 'db/005_odstavky_celku.sql', 'db/006_pristupy.sql', 'db/007_brigada.sql', 'db/008_delka_brigady.sql', 'db/009_bot_panelu.sql', 'db/010_odhrnuti_snehu.sql', 'db/011_upozorneni.sql', 'db/012_oznameni.sql', 'db/013_ucet_fio.sql', 'db/014_zaloha.sql', 'db/015_flotily.sql', 'db/016_tlak_dva_radky.sql', 'db/017_tlak_rimu.sql', 'db/018_dochazka_zmeny.sql', 'db/019_oznameni_zavady.sql', 'db/020_zapisnik.sql', 'db/021_zapisnik_otisk.sql', 'db/022_odklad_servisu.sql', 'db/023_trzby_google.sql', 'db/024_trzby_google_naklady.sql', 'db/025_trzby_google_jen_rozdeleni.sql', 'db/026_robot_trzeb.sql', 'db/027_vyplaty_zalohy.sql', 'db/028_odstavky_cas.sql', 'db/029_velin.sql', 'db/030_zamestnanci_zdarma.sql', 'db/031_kontrola_panelu.sql', 'db/032_hlidac.sql', 'db/033_posyp_dvakrat.sql', 'db/034_ai.sql', 'db/035_galerie_panelu.sql', 'db/036_zapisnik_prichod.sql', 'db/037_ai_chat.sql', 'db/038_robot_hlidac.sql', 'db/039_ai_chat_vsichni.sql', 'db/040_zapisnik_odchod.sql', 'db/041_chemie_zarizeni_energie.sql', 'db/042_vyuctovani_odesilatel.sql', 'db/043_vykyvy_energii.sql', 'db/044_hlidani_vody.sql', 'db/045_rutina_hrisnici_vsem.sql', 'db/046_zaloha_webu.sql', 'db/047_rutina_pistole_spary_boxy.sql', 'db/048_rutina_posyp_jednou.sql', 'db/049_naklady_faktury.sql', 'db/050_ztraty_tepla.sql', 'db/051_podlahovka_mraz.sql', 'db/052_trubka_z_kotelny.sql', 'db/053_modem_data.sql', 'db/054_rutina_odecty.sql', 'db/055_pripojovani_panelu.sql', 'db/056_podnety.sql', 'db/057_prodeje.sql', 'db/058_pretazeni.sql', 'db/059_a5_prohozene_boxy.sql', 'db/061_ohlasy.sql', 'db/062_ohlasy_tri_navrhy.sql', 'db/063_ohlasy_zpravy.sql']) {
  try { await db.exec(sql(f)); } catch (e) { console.error(`Migrace ${f} selhala: ${e.message}`); process.exit(1); }
}
// Skripty jdou pustit znovu
for (const f of ['db/001_schema.sql', 'db/002_data.sql', 'db/003_storage.sql', 'db/004_web.sql', 'db/005_odstavky_celku.sql', 'db/006_pristupy.sql', 'db/007_brigada.sql', 'db/008_delka_brigady.sql', 'db/009_bot_panelu.sql', 'db/010_odhrnuti_snehu.sql', 'db/011_upozorneni.sql', 'db/012_oznameni.sql', 'db/013_ucet_fio.sql', 'db/014_zaloha.sql', 'db/015_flotily.sql', 'db/016_tlak_dva_radky.sql', 'db/017_tlak_rimu.sql', 'db/018_dochazka_zmeny.sql', 'db/019_oznameni_zavady.sql', 'db/020_zapisnik.sql', 'db/021_zapisnik_otisk.sql', 'db/022_odklad_servisu.sql', 'db/023_trzby_google.sql', 'db/024_trzby_google_naklady.sql', 'db/025_trzby_google_jen_rozdeleni.sql', 'db/026_robot_trzeb.sql', 'db/027_vyplaty_zalohy.sql', 'db/028_odstavky_cas.sql', 'db/029_velin.sql', 'db/030_zamestnanci_zdarma.sql', 'db/031_kontrola_panelu.sql', 'db/032_hlidac.sql', 'db/033_posyp_dvakrat.sql', 'db/034_ai.sql', 'db/035_galerie_panelu.sql', 'db/036_zapisnik_prichod.sql', 'db/037_ai_chat.sql', 'db/038_robot_hlidac.sql', 'db/039_ai_chat_vsichni.sql', 'db/040_zapisnik_odchod.sql', 'db/041_chemie_zarizeni_energie.sql', 'db/042_vyuctovani_odesilatel.sql', 'db/043_vykyvy_energii.sql', 'db/044_hlidani_vody.sql', 'db/045_rutina_hrisnici_vsem.sql', 'db/046_zaloha_webu.sql', 'db/047_rutina_pistole_spary_boxy.sql', 'db/048_rutina_posyp_jednou.sql', 'db/049_naklady_faktury.sql', 'db/050_ztraty_tepla.sql', 'db/051_podlahovka_mraz.sql', 'db/052_trubka_z_kotelny.sql', 'db/053_modem_data.sql', 'db/054_rutina_odecty.sql', 'db/055_pripojovani_panelu.sql', 'db/056_podnety.sql', 'db/057_prodeje.sql', 'db/058_pretazeni.sql', 'db/059_a5_prohozene_boxy.sql', 'db/061_ohlasy.sql', 'db/062_ohlasy_tri_navrhy.sql', 'db/063_ohlasy_zpravy.sql']) {
  try { await db.exec(sql(f)); ok++; } catch (e) { chyby.push(`✗ ${f} podruhé: ${e.message}`); }
}

const S = '00000000-0000-4000-8000-000000000001'; // správce
const A = '00000000-0000-4000-8000-000000000002'; // zaměstnanec
const B = '00000000-0000-4000-8000-000000000003'; // zaměstnanec
const X = '00000000-0000-4000-8000-000000000004'; // vypnutý
for (const [id, jmeno, role, aktivni] of [[S, 'Správce', 'spravce', true], [A, 'Áda', 'zamestnanec', true],
  [B, 'Béďa', 'zamestnanec', true], [X, 'Xaver', 'zamestnanec', false]]) {
  await db.query('insert into auth.users (id, email) values ($1, $2)', [id, `${role}-${jmeno}@test`]);
  await db.query('insert into public.osoba (id, jmeno, email, role, aktivni) values ($1, $2, $3, $4, $5)',
    [id, jmeno, `${role}-${jmeno}@test`, role, aktivni]);
}

/** Dotaz jako přihlášený člověk (uid), jako veřejný klíč (null). Vrátí { rows } nebo { chyba }. */
async function jako(uid, dotaz, parametry = []) {
  try {
    return await db.transaction(async (tx) => {
      await tx.query(`set local role ${uid ? 'authenticated' : 'anon'}`);
      await tx.query("select set_config('request.jwt.claims', $1, true)",
        [JSON.stringify(uid ? { sub: uid, role: 'authenticated' } : { role: 'anon' })]);
      const r = await tx.query(dotaz, parametry);
      return { rows: r.rows, pocet: r.affectedRows ?? r.rows.length };
    });
  } catch (e) {
    return { chyba: e.message };
  }
}
const dnes = (await db.query("select public.dnes() as d")).rows[0].d.toISOString().slice(0, 10);
const den = (posun) => { const d = new Date(`${dnes}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + posun); return d.toISOString().slice(0, 10); };

// ---------- Veřejný klíč: jen nahlásit závadu ----------
let r = await jako(null, 'select * from public.ukol');
over(r.chyba, 'veřejný klíč nesmí číst úkoly', JSON.stringify(r));
r = await jako(null, "select public.nahlasit_zavadu('Box 2 nebere mince, automat je hned vrací', '2', 'zakaznik@test', 'web-1') as v");
over(r.rows?.[0]?.v?.ok, 'nahlášení závady veřejným klíčem', r.chyba);
const zakaznickyUkol = r.rows?.[0]?.v?.id;
r = await jako(null, "select public.nahlasit_zavadu('Box 2 nebere mince, automat je hned vrací', '2', 'zakaznik@test', 'web-1') as v");
over(r.rows?.[0]?.v?.id === zakaznickyUkol, 'stejné externi_id se sloučí do jednoho úkolu');
r = await jako(null, "select public.nahlasit_zavadu('x') as v");
over(r.chyba?.includes('co nefunguje'), 'prázdné hlášení se odmítne', r.chyba);
r = await jako(null, "select public.nahlasit_zavadu('Vysavač nesaje', 'U vchodu') as v");
const u2 = (await db.query('select * from public.ukol where id = $1', [r.rows?.[0]?.v?.id])).rows[0];
over(u2?.mista?.length === 0 && u2?.popis.includes('Místo: U vchodu'), 'neznámé místo zůstane v popisu');
r = await jako(null, 'select public.lide()');
over(r.chyba, 'veřejný klíč nesmí volat lide()');
const zu = (await db.query('select * from public.ukol where id = $1', [zakaznickyUkol])).rows[0];
over(zu.od_zakaznika && zu.mista[0] === 'box2' && zu.zalozil === null && zu.druh === 'zavada', 'úkol od zákazníka má místo a příznak');

// ---------- Zaměstnanec ----------
r = await jako(A, 'select id from public.ukol');
over(r.rows?.length === 2, 'zaměstnanec vidí úkoly', JSON.stringify(r));
r = await jako(A, 'select * from public.hlaseni');
over(r.rows?.length === 0, 'kontakt na zákazníka zaměstnanec nevidí');
r = await jako(S, 'select kontakt from public.hlaseni');
over(r.rows?.[0]?.kontakt === 'zakaznik@test', 'kontakt na zákazníka vidí správce');
r = await jako(A, 'select klic from public.nastaveni');
over(r.rows?.length > 0 && !r.rows.some((x) => x.klic.startsWith('spravce_')), 'nastavení spravce_ zaměstnanec nevidí');
r = await jako(S, "select klic from public.nastaveni where klic like 'spravce\\_%'");
over(r.rows?.length === 1, 'nastavení spravce_ vidí správce');
r = await jako(A, 'select * from public.lide()');
over(r.rows?.length === 4 && !('email' in r.rows[0]), 'lide() vrátí jména bez e-mailů');
r = await jako(A, 'select id from public.osoba');
over(r.rows?.length === 1 && r.rows[0].id === A, 'zaměstnanec vidí jen svůj záznam osoby');
r = await jako(X, 'select id from public.ukol');
over(r.rows?.length === 0, 'vypnutý člověk nevidí nic');

// Motohodiny a odhad stavu počítadla
r = await jako(A, 'insert into public.odecet (misto_id, datum, mth, zapsal) values ($1, $2, 2500, $3) returning zapsal', ['box1', den(-14), B]);
over(r.rows?.[0]?.zapsal === A, 'odečet podepíše databáze (ne telefon)', r.chyba);
r = await jako(A, 'insert into public.odecet (misto_id, datum, mth) values ($1, $2, 2400)', ['box1', den(-7)]);
over(r.chyba?.includes('nemůže být menší'), 'menší stav počítadla se odmítne', r.chyba);
r = await jako(A, 'insert into public.odecet (misto_id, datum, mth) values ($1, $2, 2900)', ['box1', den(-7)]);
over(r.chyba?.includes('To nejde'), 'nemožný skok motohodin se odmítne', r.chyba);
r = await jako(A, 'insert into public.zaznam (plan_id, mista, datum) values ($1, $2, $3) returning mth, mth_odhad, provedl', ['olej', ['box1'], den(-10)]);
over(r.rows?.[0]?.mth_odhad === true && Number(r.rows[0].mth) === 2500 && r.rows[0].provedl === A, 'úkon na mth dostane odhad počítadla', JSON.stringify(r));
r = await jako(A, 'insert into public.odecet (misto_id, datum, mth) values ($1, $2, 2570) on conflict (misto_id, datum) do update set mth = excluded.mth', ['box1', den(-7)]);
over(!r.chyba, 'další odečet', r.chyba);
const zpresneny = (await db.query("select mth from public.zaznam where plan_id = 'olej'")).rows[0];
over(Number(zpresneny.mth) === 2540, 'po dalším odečtu se odhad zpřesní (2500 → 2540)', JSON.stringify(zpresneny));
r = await jako(A, 'select * from public.plan_posledni');
over(r.rows?.length === 1 && r.rows[0].misto_id === 'box1', 'poslední úkon plánu na místě', r.chyba);
r = await jako(A, 'delete from public.odecet');
over(r.pocet === 0, 'odečty maže jen správce');

// Úkoly a závady
r = await jako(A, "insert into public.ukol (nazev, mista, zalozil) values ('Kape hadice', '{box3}', $1) returning id, zalozil", [B]);
over(r.rows?.[0]?.zalozil === A, 'závadu podepíše databáze');
const ukolA = r.rows?.[0]?.id;
r = await jako(B, "update public.ukol set stav = 'hotovo', zalozil = $2 where id = $1 returning vyresil, vyreseno, zalozil", [ukolA, B]);
over(r.rows?.[0]?.vyresil === B && r.rows[0].vyreseno && r.rows[0].zalozil === A, 'vyřešení podepíše databáze, zakladatel se nemění', JSON.stringify(r));
r = await jako(A, "insert into public.ukol (nazev, od_zakaznika) values ('Podvrh', true)");
over(r.chyba, 'zaměstnanec nesmí založit úkol „od zákazníka“');

// Denní rutina
r = await jako(A, 'insert into public.rutina_den (den, polozky) values ($1, $2) on conflict (den) do update set polozky = excluded.polozky returning hotovo', [dnes, ['qr|mycka', 'funkce|box1']]);
over(!r.chyba, 'den rutiny', r.chyba);
await jako(A, "insert into public.rutina_zapis (den, polozka_id, misto_id, vysledek) values ($1, 'qr', 'mycka', 'ok')", [dnes]);
await jako(B, "insert into public.rutina_zapis (den, polozka_id, misto_id, vysledek, poznamka) values ($1, 'funkce', 'box1', 'problem', 'slabý tlak')", [dnes]);
r = await jako(A, 'select * from public.rutina_den where den = $1', [dnes]);
const rd = r.rows?.[0];
over(rd?.hotovo === 2 && rd?.problemu === 1 && rd?.dokonceno && rd?.dokoncil === B && rd?.lide?.length === 2, 'souhrn dne rutiny a razítko dokončení', JSON.stringify(rd));
await jako(A, "delete from public.rutina_zapis where den = $1 and polozka_id = 'qr'", [dnes]);
r = await jako(A, 'select hotovo, dokonceno from public.rutina_den where den = $1', [dnes]);
over(r.rows?.[0]?.hotovo === 1 && r.rows[0].dokonceno === null, 'po smazání položky razítko zmizí');

// Docházka
r = await jako(A, "select * from public.dochazka_akce('prichod')");
over(r.rows?.[0]?.osoba_id === A && !r.rows[0].rucne_upraveno, 'PŘÍCHOD tlačítkem', r.chyba);
r = await jako(A, "select * from public.dochazka_akce('prichod')");
over(r.chyba?.includes('už je zapsaný') || r.chyba?.includes('Už jsi v práci'), 'druhý PŘÍCHOD se odmítne', r.chyba);
r = await jako(A, 'select * from public.dochazka_limit_dnes()');
over(r.rows?.[0]?.limit_min === 480, 'denní limit pro tým', JSON.stringify(r));
r = await jako(A, "select * from public.dochazka_duvod('Oprava čerpadla Box 2')");
over(r.rows?.[0]?.prescas_duvod === 'Oprava čerpadla Box 2', 'důvod přetahování', r.chyba);
r = await jako(A, "select * from public.dochazka_akce('odchod', now() - interval '10 minutes')");
over(r.chyba?.includes('po příchodu') || r.rows?.[0]?.odchod, 'ODCHOD (i s časem z telefonu)', r.chyba);
r = await jako(A, 'insert into public.dochazka (osoba_id, den, prichod) values ($1, $2, now())', [A, dnes]);
over(r.chyba, 'zaměstnanec nezapisuje docházku přímo (jen tlačítky)');
r = await jako(A, 'select osoba_id from public.dochazka');
over(r.rows?.every((x) => x.osoba_id === A), 'zaměstnanec vidí jen svou docházku');
await jako(B, "select * from public.dochazka_akce('prichod', now() - interval '30 minutes')");
r = await jako(S, 'select odeslano, prichod from public.dochazka where osoba_id = $1', [B]);
over(r.rows?.[0]?.odeslano?.prichod, 'ťuknutí bez signálu se poznamená', JSON.stringify(r.rows));
r = await jako(S, "update public.dochazka set prichod = prichod - interval '5 minutes' where osoba_id = $1 returning rucne_upraveno", [B]);
over(r.rows?.[0]?.rucne_upraveno === true, 'ruční úprava správcem se označí', r.chyba);
r = await jako(S, "insert into public.dochazka (osoba_id, den, prichod, odchod) values ($1, $2, now() - interval '40 minutes', now() - interval '20 minutes')", [B, dnes]);
over(r.chyba?.includes('kříží'), 'překrývající se úsek se odmítne', r.chyba);

// Sklad a nákup
r = await jako(S, "insert into public.dil (nazev, skladem, jednotka) values ('Tryska VRT3', 2, 'ks') returning id");
const dil = r.rows?.[0]?.id;
over(dil, 'správce založí díl', r.chyba);
r = await jako(A, 'select public.sklad_pohyb($1, -3) as v', [dil]);
over(r.chyba?.includes('Na skladě tolik není'), 'do mínusu sklad nepustí', r.chyba);
const pohyb = '11111111-1111-4111-8111-111111111111';
await jako(A, 'select public.sklad_pohyb($1, -1, $2, $3)', [dil, 'Box 4', pohyb]);
await jako(A, 'select public.sklad_pohyb($1, -1, $2, $3)', [dil, 'Box 4', pohyb]);
r = await jako(A, 'select skladem from public.dil where id = $1', [dil]);
over(Number(r.rows?.[0]?.skladem) === 1, 'stejný pohyb se nezapíše dvakrát', JSON.stringify(r));
r = await jako(A, "update public.dil set skladem = 100 where id = $1", [dil]);
over(r.pocet === 0, 'zaměstnanec nemění díly přímo');
r = await jako(A, "insert into public.nakup (co, stav) values ('Olej 1 l', 'doruceno') returning stav, zalozil", []);
over(r.rows?.[0]?.stav === 'k_nakupu' && r.rows[0].zalozil === A, 'nový nákup začíná „k nákupu“ a je podepsaný');
r = await jako(B, "update public.nakup set stav = 'objednano' returning objednal, objednano");
over(r.rows?.[0]?.objednal === B && r.rows[0].objednano, 'objednání podepíše databáze');
r = await jako(A, 'delete from public.nakup');
over(r.pocet === 0, 'nákup maže jen správce');

// Odstávky
r = await jako(A, "insert into public.odstavka (zarizeni, duvod) values ('box2', 'čekáme na náhradní díl') returning id, zalozil");
const odst = r.rows?.[0]?.id;
over(r.rows?.[0]?.zalozil === A, 'vypnutí zařízení', r.chyba);
r = await jako(B, "insert into public.odstavka (zarizeni) values ('box2')");
over(r.chyba?.includes('už mimo provoz'), 'zařízení nejde vypnout dvakrát', r.chyba);
r = await jako(B, "update public.odstavka set zarizeni = 'box3' where id = $1", [odst]);
over(r.chyba?.includes('Zařízení odstávky nejde změnit'), 'zařízení odstávky nejde přepsat', r.chyba);
// 028: důvod a konec (na jak dlouho) smí upravit každý ze směny, začátek běžící odstávky ne
r = await jako(B, "update public.odstavka set duvod = 'Výměna čerpadla' where id = $1 returning duvod, zalozil", [odst]);
over(r.rows?.[0]?.duvod === 'Výměna čerpadla' && r.rows[0].zalozil === A, 'důvod jde upravit i po vypnutí (podpis zůstane)', r.chyba);
r = await jako(B, "update public.odstavka set konec = now() + interval '2 hours' where id = $1 returning konec, ukoncil", [odst]);
over(r.rows?.[0]?.konec && !r.rows[0].ukoncil && new Date(r.rows[0].konec) > new Date(Date.now() + 100 * 60e3), 'konec dopředu = na jak dlouho, nikdo ji neukončil', r.chyba || JSON.stringify(r.rows));
r = await jako(B, "update public.odstavka set zacatek = now() - interval '1 hour' where id = $1", [odst]);
over(r.chyba?.includes('Začátek už běžící'), 'začátek běžící odstávky nejde změnit', r.chyba);
r = await jako(B, "update public.odstavka set konec = now() + interval '40 days' where id = $1", [odst]);
over(r.chyba?.includes('nejvýš 30 dní'), 'konec nejvýš 30 dní', r.chyba);
r = await jako(B, 'update public.odstavka set konec = now() where id = $1 returning ukoncil', [odst]);
over(r.rows?.[0]?.ukoncil === B, 'Zase v provozu podepíše databáze', r.chyba);
// 028: naplánované vypnutí (za jak dlouho) s koncem (na jak dlouho)
r = await jako(A, "insert into public.odstavka (zarizeni, duvod, zacatek, konec) values ('box4', 'Servis čerpadla', now() + interval '30 minutes', now() + interval '150 minutes') returning id, zacatek, konec, zalozil");
const plan = r.rows?.[0];
over(plan && new Date(plan.zacatek) > new Date(Date.now() + 25 * 60e3) && new Date(plan.konec) > new Date(Date.now() + 145 * 60e3) && plan.zalozil === A, 'naplánované vypnutí s koncem zůstane', r.chyba || JSON.stringify(r.rows));
r = await jako(A, "insert into public.odstavka (zarizeni, zacatek) values ('vys4', now() + interval '9 days') returning zacatek");
over(r.chyba?.includes('nejvýš 7 dní'), 'víc než 7 dní dopředu nejde (a nevypne se omylem hned)', r.chyba);
r = await jako(A, "insert into public.odstavka (zarizeni, zacatek) values ('vys4', now() - interval '20 hours') returning zacatek");
over(r.rows?.[0] && Math.abs(new Date(r.rows[0].zacatek) - Date.now()) < 60e3, 'starý začátek z fronty = teď', r.chyba);
await jako(A, "update public.odstavka set konec = now() where zarizeni = 'vys4' and konec is null");
r = await jako(B, "insert into public.odstavka (zarizeni, zacatek, konec) values ('box1', now() + interval '1 hour', now() + interval '30 minutes')");
over(r.chyba?.includes('po začátku'), 'konec před začátkem nejde', r.chyba);
r = await jako(B, "insert into public.odstavka (zarizeni, zacatek) values ('box4', now() + interval '1 hour')");
over(r.chyba?.includes('už mimo provoz'), 'naplánované vypnutí se nesmí překrývat', r.chyba);
r = await jako(B, "insert into public.odstavka (zarizeni, zacatek, konec) values ('box4', now() + interval '3 hours', now() + interval '4 hours') returning id");
over(r.rows?.[0]?.id, 'na jindy jde box naplánovat znovu', r.chyba);
const plan2 = r.rows?.[0]?.id;
r = await jako(B, "update public.odstavka set zacatek = now() + interval '200 minutes', duvod = 'Posunuto' where id = $1 returning zacatek", [plan2]);
over(r.rows?.[0] && new Date(r.rows[0].zacatek) > new Date(Date.now() + 195 * 60e3), 'začátek naplánované, která nezačala, jde posunout', r.chyba);
r = await jako(B, "update public.odstavka set zacatek = now() + interval '5 hours' where id = $1", [plan2]);
over(r.chyba?.includes('po začátku'), 'začátek za konec posunout nejde', r.chyba);
// zrušení naplánované = Zase v provozu před začátkem: začátek = konec, nikde se neukáže
r = await jako(B, 'update public.odstavka set konec = now() where id = $1 returning zacatek, konec, ukoncil', [plan2]);
over(r.rows?.[0] && r.rows[0].zacatek.getTime?.() === r.rows[0].konec.getTime?.() && r.rows[0].ukoncil === B, 'zrušení naplánované (nulová délka)', r.chyba || JSON.stringify(r.rows));
r = await jako(A, "update public.odstavka set zacatek = now() - interval '1 minute' where id = $1 returning zacatek", [plan?.id]);
over(r.rows?.[0] && Math.abs(new Date(r.rows[0].zacatek) - Date.now()) < 60e3, 'naplánovanou jde přepnout na „hned“', r.chyba);
r = await jako(A, "update public.odstavka set zacatek = now() + interval '1 hour' where id = $1", [plan?.id]);
over(r.chyba?.includes('Začátek už běžící'), 'pak už je běžící a začátek se nemění', r.chyba);
r = await jako(S, "update public.odstavka set zacatek = now() - interval '2 days' where id = $1 returning zacatek", [plan?.id]);
over(r.rows?.[0] && new Date(r.rows[0].zacatek) < new Date(Date.now() - 47 * 3600e3), 'správce začátek opraví i zpětně', r.chyba);
await jako(A, 'update public.odstavka set konec = now() where id = $1', [plan?.id]);

// Posyp, RIM, akce
r = await jako(A, "insert into public.posyp (duvod, teplota) values ('mrzne', -1.5) returning id");
const pos = r.rows?.[0]?.id;
r = await jako(B, 'delete from public.posyp where id = $1', [pos]);
over(r.pocet === 0, 'cizí posyp zaměstnanec nesmaže');
r = await jako(A, 'delete from public.posyp where id = $1', [pos]);
over(r.pocet === 1, 'vlastní posyp do hodiny smaže');
r = await jako(A, 'insert into public.rim_kalibrace (podil, objem) values (1.5, 120)');
over(r.chyba, 'nesmyslný podíl RIMu se odmítne');
r = await jako(A, 'insert into public.rim_michani (koncentrat) values (13.2) returning zapsal, doliti');
over(r.rows?.[0]?.zapsal === A && Number(r.rows[0].doliti) === 25, 'míchání RIMu');
r = await jako(A, "insert into public.akce (den, nazev) values ($1, 'Dovoz chemie') returning id, zalozil", [den(2)]);
const akce = r.rows?.[0]?.id;
over(r.rows?.[0]?.zalozil === A, 'akce v kalendáři');
r = await jako(B, "update public.akce set nazev = 'Jinak' where id = $1", [akce]);
over(r.pocet === 0, 'cizí akci zaměstnanec nemění');
r = await jako(S, "update public.akce set nazev = 'Dovoz chemie a pěny' where id = $1 returning zalozil, zmenil", [akce]);
over(r.rows?.[0]?.zalozil === A && r.rows[0].zmenil === S, 'správce akci změní, zakladatel zůstane');
r = await jako(A, "insert into public.smena (osoba_id, den, zacatek, konec) values ($1, $2, '07:00', '11:00')", [A, dnes]);
over(r.chyba, 'směny plánuje jen správce');

// Kontakty
await jako(S, "insert into public.kontakt (nazev, kategorie, telefon) values ('Kolega', 'lide', '600 000 000'), ('Servis Ehrle', 'servis', '700 000 000')");
r = await jako(A, 'select nazev from public.kontakt');
over(r.rows?.length === 1 && r.rows[0].nazev === 'Servis Ehrle', 'telefony lidí vidí jen správce');

// Peníze jen správce
r = await jako(A, 'select * from public.trzba');
over(r.rows?.length === 0, 'tržby zaměstnanec nevidí');
r = await jako(A, "insert into public.trzba (rok, mesic, vstup) values (2026, 11, '{}')");
over(r.chyba, 'tržby zaměstnanec nezapíše');
r = await jako(S, "insert into public.trzba (rok, mesic, vstup) values (2026, 11, '{\"a\":1}') returning zmenil");
over(r.rows?.[0]?.zmenil === S, 'správce zapíše tržbu', r.chyba);
await jako(S, "update public.trzba set google_odeslano = now() where rok = 2026 and mesic = 11");
r = await jako(S, "select count(*)::int as n from public.trzba_historie");
over(r.rows?.[0]?.n === 0, 'značka Google historii nevytváří');
// (verze z dřívějška – rozepsané uložení do 15 minut by se slilo, db/023)
await db.exec("alter table public.trzba disable trigger trzba_zmena; update public.trzba set zmeneno = now() - interval '1 hour' where rok = 2026 and mesic = 11; alter table public.trzba enable trigger trzba_zmena;");
await jako(S, "update public.trzba set vstup = '{\"a\":2}' where rok = 2026 and mesic = 11");
r = await jako(S, "select (select count(*)::int from public.trzba_historie) as n, google_odeslano from public.trzba where rok = 2026 and mesic = 11");
over(r.rows?.[0]?.n === 1 && r.rows[0].google_odeslano === null, 'změna měsíce: verze do historie, znovu do Google');
await jako(S, "update public.trzba set google_odeslano = now() where rok = 2026 and mesic = 11");
r = await jako(S, "insert into public.naklad (rok, mesic, druh, castka, popis) values (2026, 11, 'obsluha', '1150+1100', 'Výplata') returning id");
const naklad = r.rows?.[0]?.id;
over(naklad, 'náklad s částkou 1150+1100', r.chyba);
r = await jako(S, "insert into public.naklad (rok, mesic, druh, castka) values (2026, 11, 'obsluha', 'abc')");
over(r.chyba, 'nesmyslná částka nákladu se odmítne');
await jako(S, "update public.naklad set castka = '2300' where id = $1", [naklad]);
r = await jako(S, "select (select count(*)::int from public.naklad_historie) as n, google_odeslano from public.trzba where rok = 2026 and mesic = 11");
over(r.rows?.[0]?.n === 1 && r.rows[0].google_odeslano === null, 'změna nákladu: historie a měsíc znovu do Google', JSON.stringify(r.rows));
r = await jako(A, 'select * from public.naklad');
over(r.rows?.length === 0, 'náklady zaměstnanec nevidí');

// Lidé
r = await jako(S, "update public.osoba set role = 'zamestnanec' where id = $1", [S]);
over(r.chyba?.includes('Sám sobě'), 'správce si sám práva nevezme', r.chyba);
r = await jako(S, "update public.osoba set email = 'jiny@test', jmeno = 'Ádám' where id = $1 returning email, jmeno", [A]);
over(r.rows?.[0]?.email !== 'jiny@test' && r.rows[0].jmeno === 'Ádám', 'e-mail přihlášení se v appce nemění, jméno ano');
r = await jako(A, "update public.osoba set role = 'spravce' where id = $1", [A]);
over(r.pocet === 0, 'zaměstnanec si práva nepřidá');
r = await jako(A, 'select public.heslo_nastaveno()');
r = await jako(A, 'select heslo_zmeneno from public.osoba where id = $1', [A]);
over(r.rows?.[0]?.heslo_zmeneno === true, 'po změně dočasného hesla');

// Úložiště fotek
r = await jako(A, "insert into storage.objects (bucket_id, name) values ('fotky', 'zavady/2026-11-29-a.jpg')");
over(!r.chyba, 'fotka závady', r.chyba);
r = await jako(A, "insert into storage.objects (bucket_id, name) values ('fotky', 'spravce/panel/x.jpg')");
over(r.chyba, 'do složky správce zaměstnanec nenahraje');
await jako(S, "insert into storage.objects (bucket_id, name) values ('fotky', 'spravce/panel/y.jpg')");
r = await jako(A, "select name from storage.objects");
over(r.rows?.length === 1, 'fotky panelu zaměstnanec nevidí', JSON.stringify(r.rows));

// Náročnost úkonů a oprávnění
r = await jako(A, "insert into public.zaznam (plan_id, mista, datum) values ('olej', '{box2}', $1) returning mimo_opravneni", [dnes]);
over(r.rows?.[0]?.mimo_opravneni === true, 'červený úkon bez oprávnění se v režimu upozornit zapíše a označí', r.chyba);
r = await jako(S, "update public.nastaveni set hodnota = '\"blokovat\"' where klic = 'narocnost_hlidani'");
r = await jako(A, "insert into public.zaznam (plan_id, mista, datum) values ('tryska', '{box2}', $1)", [dnes]);
over(r.chyba?.includes('oranžový'), 'v režimu blokovat oranžový úkon bez oprávnění neprojde', r.chyba);
r = await jako(A, "insert into public.zaznam (plan_id, mista, datum) values ('vys_filtr', '{vys1}', $1) returning mimo_opravneni", [dnes]);
over(r.rows?.[0]?.mimo_opravneni === false, 'zelený úkon smí každý', r.chyba);
r = await jako(A, "update public.osoba set opravneni = 'cervena' where id = $1", [A]);
over(r.pocet === 0, 'oprávnění si zaměstnanec nezvýší');
r = await jako(S, "update public.osoba set opravneni = 'oranzova' where id = $1 returning opravneni", [A]);
over(r.rows?.[0]?.opravneni === 'oranzova', 'správce nastaví oprávnění');
r = await jako(A, "insert into public.zaznam (plan_id, mista, datum) values ('tryska', '{box2}', $1) returning mimo_opravneni", [dnes]);
over(r.rows?.[0]?.mimo_opravneni === false, 'po zaškolení oranžový úkon projde', r.chyba);
r = await jako(A, "insert into public.zaznam (plan_id, mista, datum) values ('tlak_ventil', '{box2}', $1)", [dnes]);
over(r.chyba?.includes('červený'), 'červený úkon pořád jen správce', r.chyba);
r = await jako(S, "insert into public.zaznam (plan_id, mista, datum) values ('tlak_ventil', '{box2}', $1) returning mimo_opravneni", [dnes]);
over(r.rows?.[0]?.mimo_opravneni === false, 'správce smí všechno', r.chyba);
r = await jako(A, "select opravneni from public.lide() where id = $1", [A]);
over(r.rows?.[0]?.opravneni === 'oranzova', 'lide() vrací i oprávnění');
r = await jako(A, "select narocnost, navod_id from public.plan where id = 'kloub'");
over(r.rows?.[0]?.narocnost === 'oranzova' && r.rows[0].navod_id === 'kloub', 'plán má náročnost a návod');
await jako(S, "update public.nastaveni set hodnota = '\"upozornit\"' where klic = 'narocnost_hlidani'");

// Propojení s webem
const odeslano = async () => (await db.query('select count(*)::int n from net.odeslane')).rows[0].n;
let pred = await odeslano();
await jako(S, "insert into public.odstavka (zarizeni, duvod) values ('vys3', 'test bez klíče')");
over(await odeslano() === pred, 'bez klíče se na web nic neposílá');
r = await jako(A, "select public.nastav_propojeni_webu('Bearer abcdefghijklmnopqrstuvwx')");
over(r.chyba?.includes('jen správce'), 'klíč webu zaměstnanec nenastaví', r.chyba);
r = await jako(A, "select public.web_poslat('INSERT', 'odstavka', '{}'::jsonb, null)");
over(Boolean(r.chyba), 'web_poslat nejde volat z appky', r.chyba);
r = await jako(null, "select public.stav_propojeni_webu()");
over(Boolean(r.chyba), 'stav propojení veřejně nejde');
r = await jako(S, "select public.nastav_propojeni_webu('ahoj')");
over(r.chyba?.includes('nevypadá jako klíč'), 'nesmysl místo klíče se neuloží', r.chyba);
pred = await odeslano();
r = await jako(S, `select public.nastav_propojeni_webu('Authorization: Bearer abcdefghijklmnopqrstuvwx ') v`);
over(r.rows?.[0]?.v?.poslano >= 1, 'po uložení klíče se pošlou aktuální vypnutí', r.chyba || JSON.stringify(r.rows));
let posl = (await db.query('select body, headers from net.odeslane order by id desc limit 1')).rows[0];
over(posl?.headers?.Authorization === 'Bearer abcdefghijklmnopqrstuvwx', 'hlavička se uloží ve tvaru Bearer …', JSON.stringify(posl?.headers));
over(posl?.body?.type === 'INSERT' && posl.body.table === 'odstavka' && posl.body.record?.konec === null, 'tvar zprávy jako Supabase webhook', JSON.stringify(posl?.body));
r = await jako(S, "select public.nastav_propojeni_webu('zzzzzzzzzzzzzzzzzzzzzzzz')");
over((await db.query("select count(*)::int n from vault.secrets where name = 'web_servis_hlavicka'")).rows[0].n === 1
  && (await db.query("select secret from vault.secrets where name = 'web_servis_hlavicka'")).rows[0].secret === 'Bearer zzzzzzzzzzzzzzzzzzzzzzzz',
  'nový klíč přepíše starý', r.chyba);
pred = await odeslano();
r = await jako(B, "update public.odstavka set konec = now() where zarizeni = 'vys3' and konec is null");
posl = (await db.query('select body from net.odeslane order by id desc limit 1')).rows[0];
over(await odeslano() === pred + 1 && posl.body.type === 'UPDATE' && posl.body.old_record?.konec === null && posl.body.record?.konec,
  'zapnutí vysavače odejde na web', r.chyba || JSON.stringify(posl?.body));
r = await jako(B, "insert into public.odstavka (zarizeni, duvod, zacatek, konec) values ('vys2', 'Výměna hadice', now() + interval '1 hour', now() + interval '3 hours')");
posl = (await db.query('select body from net.odeslane order by id desc limit 1')).rows[0];
over(posl.body.type === 'INSERT' && new Date(posl.body.record?.zacatek) > new Date(Date.now() + 55 * 60e3) && new Date(posl.body.record?.konec) > new Date(Date.now() + 175 * 60e3) && posl.body.record?.duvod === 'Výměna hadice',
  'naplánovaná odstávka s koncem odejde na web i s časy', r.chyba || JSON.stringify(posl?.body));
r = await jako(S, `select public.nastav_propojeni_webu('Bearer zzzzzzzzzzzzzzzzzzzzzzzz') v`);
over(r.rows?.[0]?.v?.poslano >= 1 && (await db.query("select count(*)::int n from net.odeslane where body->'record'->>'zarizeni' = 'vys2'")).rows[0].n >= 2,
  'po vložení klíče se pošlou i naplánované', r.chyba || JSON.stringify(r.rows));
r = await jako(S, "select public.stav_propojeni_webu() v");
over(r.rows?.[0]?.v?.nastaveno === true && Array.isArray(r.rows[0].v.odpovedi), 'správce vidí stav propojení', r.chyba);
r = await jako(A, "select public.stav_propojeni_webu() v");
over(Boolean(r.chyba), 'stav propojení zaměstnanec nevidí');
r = await jako(A, "select * from vault.decrypted_secrets");
over(Boolean(r.chyba) || !r.rows?.length, 'klíč z trezoru zaměstnanec nepřečte', JSON.stringify(r.rows));

// ---------- Nahlížecí a dočasné přístupy (žádost → schválení s oblastmi a platností) ----------
const N = '00000000-0000-4000-8000-000000000011'; // nahlíží jen servis, platí ještě den
const T = '00000000-0000-4000-8000-000000000012'; // nahlíží tržby a návody, bez omezení
const E = '00000000-0000-4000-8000-000000000013'; // nahlížel servis, přístup vypršel
const D = '00000000-0000-4000-8000-000000000014'; // brigádník (zaměstnanec), přístup vypršel
const Z = '00000000-0000-4000-8000-000000000015'; // požádal, čeká na schválení
for (const [id, jmeno, role, oblasti, platnost] of [
  [N, 'Nora', 'nahled', ['servis'], "now() + interval '1 day'"], [T, 'Tea', 'nahled', ['trzby', 'navody'], 'null'],
  [E, 'Eda', 'nahled', ['servis'], "now() - interval '1 hour'"], [D, 'Dan', 'zamestnanec', [], "now() - interval '1 hour'"]]) {
  await db.query('insert into auth.users (id, email) values ($1, $2)', [id, `${jmeno}@test`]);
  await db.query(`insert into public.osoba (id, jmeno, email, role, oblasti, platnost_do) values ($1, $2, $3, $4, $5, ${platnost})`,
    [id, jmeno, `${jmeno}@test`, role, oblasti]);
}
await db.query('insert into auth.users (id, email) values ($1, $2)', [Z, 'zadatel@test']);
await db.query("insert into public.zadost (id, jmeno, email, poznamka) values ($1, 'Zdeněk', 'zadatel@test', 'technik')", [Z]);
await jako(S, "insert into public.kontakt (nazev, kategorie) values ('Jarda z obsluhy', 'lide'), ('Dodavatel chemie', 'dodavatele')");
const pocet = async (uid, dotaz) => { const x = await jako(uid, `select count(*)::int n from (${dotaz}) q`); return x.chyba ? `chyba: ${x.chyba}` : x.rows[0].n; };

// Nahlížející se servisem: servis vidí jako zaměstnanec, základ appky ano, ostatní oblasti ne
for (const t of ['public.ukol', 'public.zaznam', 'public.odecet', 'public.plan_posledni', 'public.odstavka']) {
  const [n, a] = [await pocet(N, `select * from ${t}`), await pocet(A, `select * from ${t}`)];
  over(n === a && a > 0, `nahlížející se servisem vidí ${t} jako zaměstnanec`, `${n} vs ${a}`);
}
for (const t of ['public.misto', 'public.plan', 'public.rutina_polozka']) over(await pocet(N, `select * from ${t}`) > 0, `nahlížející čte základ appky (${t})`);
over(await pocet(N, "select * from public.nastaveni where klic like 'spravce\\_%'") === 0 && await pocet(N, 'select * from public.nastaveni') > 0,
  'nahlížející čte nastavení bez správcovských');
over(await pocet(N, 'select * from public.lide()') > 0, 'nahlížející vidí jména (podpisy)');
for (const t of ['public.smena', 'public.akce', 'public.rutina_zapis', 'public.rutina_den', 'public.posyp', 'public.nakup', 'public.dil',
  'public.navod', 'public.kontakt', 'public.trzba', 'public.naklad', 'public.dochazka', 'public.hlaseni', 'public.zadost', 'public.osoba_sazba',
  'public.rim_kalibrace']) {
  over(await pocet(N, `select * from ${t}`) === 0, `nahlížející se servisem nevidí ${t}`);
}
over(await pocet(N, 'select * from public.osoba') === 1, 'nahlížející vidí z lidí jen sebe');

// Nahlížející nezapíše nic – ani přímo, ani přes funkce databáze
for (const [dotaz, popis] of [
  ["insert into public.odecet (misto_id, datum, mth) values ('box2', current_date, 9999)", 'motohodiny'],
  ["insert into public.zaznam (plan_id, mista, datum) values ('olej', '{box1}', current_date)", 'servisní záznam'],
  ["insert into public.ukol (nazev) values ('Podvrh od nahlížejícího')", 'úkol'],
  ["insert into public.nakup (co) values ('Podvrh')", 'nákup'],
  ["insert into public.odstavka (zarizeni, duvod) values ('box4', 'podvrh')", 'odstávku'],
  ['insert into public.rutina_zapis (den, polozka_id, misto_id, vysledek) values (current_date, \'qr\', \'mycka\', \'ok\')', 'rutinu'],
  ["select public.dochazka_akce('prichod')", 'docházku'],
  ["select public.sklad_pohyb(gen_random_uuid(), 1, 'podvrh', null)", 'pohyb skladu'],
  ["insert into storage.objects (bucket_id, name) values ('fotky', 'zavady/podvrh.jpg')", 'fotku'],
]) {
  r = await jako(N, dotaz);
  over(Boolean(r.chyba), `nahlížející nezapíše ${popis}`, JSON.stringify(r));
}
r = await jako(N, "update public.ukol set stav = 'hotovo'");
over(r.pocet === 0, 'nahlížející nezmění úkol', JSON.stringify(r));
r = await jako(N, "update public.osoba set role = 'spravce', oblasti = '{servis,trzby}', platnost_do = null where id = $1", [N]);
over(r.pocet === 0 || r.chyba, 'nahlížející si práva ani platnost nezmění', JSON.stringify(r));

// Nahlížející s tržbami (třeba spolumajitel): peníze čte, nezapíše; fotky panelu vidí; kontakty bez lidí
const trzbySpravce = await pocet(S, 'select * from public.trzba');
over(trzbySpravce > 0 && await pocet(T, 'select * from public.trzba') === trzbySpravce, 'nahlížející s tržbami vidí tržby');
over(await pocet(T, 'select * from public.naklad') === await pocet(S, 'select * from public.naklad'), 'nahlížející s tržbami vidí náklady');
r = await jako(T, "insert into public.trzba (rok, mesic, vstup) values (2026, 10, '{}')");
over(Boolean(r.chyba), 'nahlížející tržbu nezapíše', JSON.stringify(r));
r = await jako(T, "update public.trzba set vstup = '{}'");
over(r.pocet === 0, 'nahlížející tržbu nezmění', JSON.stringify(r));
over(await pocet(T, "select * from storage.objects where name like 'spravce/%'") === 1, 'nahlížející s tržbami vidí fotky panelu');
over(await pocet(N, "select * from storage.objects where name like 'spravce/%'") === 0, 'nahlížející bez tržeb fotky panelu nevidí');
over(await pocet(T, 'select * from public.kontakt') === await pocet(A, 'select * from public.kontakt') && await pocet(T, 'select * from public.kontakt') > 0
  && await pocet(T, "select * from public.kontakt where kategorie = 'lide'") === 0 && await pocet(S, "select * from public.kontakt where kategorie = 'lide'") > 0,
  'nahlížející s návody vidí kontakty, ale ne telefony lidí z myčky');
over(await pocet(T, 'select * from public.ukol') === 0, 'nahlížející bez servisu úkoly nevidí');

// Prošlý přístup: nahlížející ani brigádník nevidí nic a nic nezapíše
for (const [uid, kdo] of [[E, 'nahlížející'], [D, 'brigádník']]) {
  for (const t of ['public.ukol', 'public.misto', 'public.lide()']) over(await pocet(uid, `select * from ${t}`) === 0, `${kdo} po konci platnosti nevidí ${t}`);
  r = await jako(uid, "select public.dochazka_akce('prichod')");
  over(Boolean(r.chyba), `${kdo} po konci platnosti nezapíše docházku`);
}
r = await jako(D, "insert into public.odecet (misto_id, datum, mth) values ('box2', current_date, 9999)");
over(Boolean(r.chyba), 'brigádník po konci platnosti nezapíše motohodiny');

// Žádost o přístup: žadatel vidí jen svou žádost a nic jiného; žádosti vyřizuje jen správce
over(await pocet(Z, 'select * from public.zadost') === 1, 'žadatel vidí svou žádost');
over(await pocet(Z, 'select * from public.misto') === 0 && await pocet(Z, 'select * from public.ukol') === 0, 'žadatel před schválením nevidí nic');
over(await pocet(A, 'select * from public.zadost') === 0, 'žádosti zaměstnanec nevidí');
over(await pocet(S, 'select * from public.zadost') === 1, 'žádosti vidí správce');
r = await jako(Z, "update public.zadost set jmeno = 'Jiný'");
over(r.pocet === 0, 'žadatel svou žádost nezmění');

// Pojistka: kdyby někdo pustil starší skript (je_clen jen „aktivní“), nahlížející a prošlý brigádník stejně nezapíšou
await db.exec(`create or replace function public.je_clen() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.osoba o where o.id = auth.uid() and o.aktivni) $$;`);
for (const [uid, kdo] of [[N, 'nahlížející'], [D, 'brigádník po konci platnosti']]) {
  r = await jako(uid, "insert into public.odecet (misto_id, datum, mth) values ('box3', current_date, 9999)");
  over(/nahlížecí|skončil/.test(r.chyba || ''), `se starou je_clen() ${kdo} nezapíše motohodiny`, JSON.stringify(r));
  r = await jako(uid, "select public.dochazka_akce('prichod')");
  over(/nahlížecí|skončil/.test(r.chyba || ''), `se starou je_clen() ${kdo} nezapíše docházku`, JSON.stringify(r));
  r = await jako(uid, "update public.ukol set stav = stav");
  over(Boolean(r.chyba) || r.pocet === 0, `se starou je_clen() ${kdo} nezmění úkol`, JSON.stringify(r));
}
r = await jako(A, "insert into public.odecet (misto_id, datum, mth) values ('box3', current_date, 3000) returning mth");
over(r.rows?.[0]?.mth == 3000, 'pojistka zaměstnanci nevadí', r.chyba);
r = await jako(B, "select public.heslo_nastaveno()");
over(!r.chyba, 'nastavení hesla pojistka nehlídá', r.chyba);
await db.exec(sql('db/006_pristupy.sql'));
await db.exec(sql('db/007_brigada.sql'));

// Správce: oblasti má jen nahlížející, platnost nikdy správce; neznámá oblast neprojde
r = await jako(S, "update public.osoba set role = 'zamestnanec' where id = $1 returning oblasti, platnost_do", [N]);
over(r.rows?.[0]?.oblasti?.length === 0 && r.rows[0].platnost_do, 'ze zaměstnance se oblasti smažou, platnost zůstane', JSON.stringify(r));
r = await jako(S, "update public.osoba set role = 'spravce' where id = $1 returning platnost_do", [N]);
over(r.rows?.[0]?.platnost_do === null, 'správce nemá omezenou platnost', JSON.stringify(r));
r = await jako(S, "update public.osoba set role = 'nahled', oblasti = '{servis,kasa}' where id = $1", [N]);
over(r.chyba?.includes('osoba_oblasti_check'), 'neznámá oblast neprojde', JSON.stringify(r));
r = await jako(S, "update public.osoba set role = 'nahled', oblasti = '{kalendar}', platnost_do = now() + interval '2 days' where id = $1 returning oblasti", [N]);
over(r.rows?.[0]?.oblasti?.[0] === 'kalendar' && await pocet(N, 'select * from public.ukol') === 0, 'změna oblastí platí hned', JSON.stringify(r));

// ---------- Brigáda bez hesla: úvod, docházka, rutina, zelené činnosti jen číst, nahlásit závadu ----------
const BR = '00000000-0000-4000-8000-000000000021'; // brigádník, platí týden
const BX = '00000000-0000-4000-8000-000000000022'; // brigádník, přístup skončil
for (const [id, jmeno, platnost] of [[BR, 'Brigádník Bob', "now() + interval '7 days'"], [BX, 'Brigádník Xena', "now() - interval '1 hour'"]]) {
  await db.query('insert into auth.users (id, email) values ($1, $2)', [id, `${id}@brigada.test`]);
  await db.query(`insert into public.osoba (id, jmeno, role, platnost_do) values ($1, $2, 'brigada', ${platnost})`, [id, jmeno]);
}
const zelenePlany = (await db.query("select count(*)::int n from public.plan where narocnost = 'zelena'")).rows[0].n;
over(zelenePlany > 0 && await pocet(BR, 'select * from public.plan') === zelenePlany, 'brigádník vidí jen zelené činnosti', zelenePlany);
const zelenychZaznamu = (await db.query("select count(*)::int n from public.zaznam z where z.plan_id is null or exists (select 1 from public.plan p where p.id = z.plan_id and p.narocnost = 'zelena')")).rows[0].n;
over(await pocet(BR, 'select * from public.zaznam') === zelenychZaznamu && zelenychZaznamu < (await db.query('select count(*)::int n from public.zaznam')).rows[0].n,
  'brigádník vidí servisní záznamy jen zelených činností');
over(await pocet(BR, 'select * from public.plan_posledni') > 0, 'brigádník vidí stav zelených činností');
for (const t of ['public.ukol', 'public.rutina_zapis', 'public.rutina_den', 'public.odstavka', 'public.misto', 'public.rutina_polozka']) {
  const [b, a] = [await pocet(BR, `select * from ${t}`), await pocet(A, `select * from ${t}`)];
  over(b === a && a > 0, `brigádník vidí ${t} jako zaměstnanec`, `${b} vs ${a}`);
}
for (const t of ['public.smena', 'public.akce', 'public.trzba', 'public.naklad', 'public.nakup', 'public.dil', 'public.navod', 'public.kontakt',
  'public.rim_kalibrace', 'public.hlaseni', 'public.zadost', 'public.osoba_sazba', 'public.dochazka']) {
  over(await pocet(BR, `select * from ${t}`) === 0, `brigádník nevidí ${t}`);
}
over(await pocet(BR, 'select * from public.osoba') === 1, 'brigádník vidí z lidí jen sebe');
// Smí: docházku, rutinu, novou závadu (i s fotkou)
r = await jako(BR, "select * from public.dochazka_akce('prichod')");
over(r.rows?.[0]?.osoba_id === BR, 'brigádník zapíše příchod', r.chyba);
over(await pocet(BR, 'select * from public.dochazka') === 1, 'brigádník vidí svou docházku');
r = await jako(BR, 'select * from public.dochazka_limit_dnes()');
over(r.rows?.length === 1, 'brigádník zjistí denní limit', r.chyba);
r = await jako(BR, "insert into public.rutina_zapis (den, polozka_id, misto_id, vysledek) values ($1, 'qr', 'mycka', 'ok') on conflict (den, polozka_id, misto_id) do update set vysledek = excluded.vysledek returning zapsal", [dnes]);
over(r.rows?.[0]?.zapsal === BR, 'brigádník odškrtne rutinu', r.chyba);
r = await jako(BR, "delete from public.rutina_zapis where den = $1 and polozka_id = 'qr' and misto_id = 'mycka'", [dnes]);
over(!r.chyba && r.pocet === 1, 'brigádník zruší své odškrtnutí', r.chyba);
r = await jako(BR, 'insert into public.rutina_den (den, polozky) values ($1, $2) on conflict (den) do update set polozky = excluded.polozky returning den', [dnes, ['qr|mycka']]);
over(!r.chyba, 'brigádník uloží den rutiny', r.chyba);
r = await jako(BR, "insert into public.ukol (nazev, mista) values ('Box 3 kape pěna', '{box3}') returning zalozil, druh");
over(r.rows?.[0]?.zalozil === BR && r.rows[0].druh === 'zavada', 'brigádník nahlásí závadu', r.chyba);
r = await jako(BR, "insert into storage.objects (bucket_id, name) values ('fotky', 'zavady/pena.jpg')");
over(!r.chyba, 'brigádník nahraje fotku k závadě', r.chyba);
// Nesmí nic dalšího
for (const [dotaz, popis] of [
  ["insert into public.ukol (nazev, druh) values ('Úkol od brigádníka', 'ukol')", 'úkol (jen závadu)'],
  ["insert into public.zaznam (plan_id, mista, datum) values ('vys_filtr', '{vys1}', current_date)", 'servisní záznam ani zelený'],
  ["insert into public.odecet (misto_id, datum, mth) values ('box4', current_date, 9999)", 'motohodiny'],
  ["insert into public.nakup (co) values ('Podvrh')", 'nákup'],
  ["insert into public.odstavka (zarizeni, duvod) values ('box4', 'podvrh')", 'odstávku'],
  ["select public.sklad_pohyb(gen_random_uuid(), 1, 'podvrh', null)", 'pohyb skladu'],
  ["insert into storage.objects (bucket_id, name) values ('fotky', 'servis/podvrh.jpg')", 'fotku jinam než k závadě'],
]) {
  r = await jako(BR, dotaz);
  over(Boolean(r.chyba), `brigádník nezapíše ${popis}`, JSON.stringify(r));
}
r = await jako(BR, "update public.ukol set stav = 'hotovo'");
over(Boolean(r.chyba) || r.pocet === 0, 'brigádník úkol nezmění', JSON.stringify(r));
r = await jako(BR, "update public.osoba set platnost_do = now() + interval '1 year' where id = $1", [BR]);
over(Boolean(r.chyba) || r.pocet === 0, 'brigádník si přístup neprodlouží');
// Po konci platnosti nevidí nic a nic nezapíše
for (const t of ['public.ukol', 'public.misto', 'public.rutina_zapis']) over(await pocet(BX, `select * from ${t}`) === 0, `brigádník po konci přístupu nevidí ${t}`);
r = await jako(BX, "select public.dochazka_akce('prichod')");
over(Boolean(r.chyba), 'brigádník po konci přístupu nezapíše příchod');
over(await pocet(BX, 'select * from public.osoba') === 1, 'brigádník po konci přístupu vidí sám sebe (appka mu řekne, že skončil)');
// Pojistka: se starou je_clen() (stačí „aktivní“) brigádník stejně zapíše jen docházku, rutinu a závadu
await db.exec(`create or replace function public.je_clen() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.osoba o where o.id = auth.uid() and o.aktivni) $$;`);
for (const dotaz of ["insert into public.zaznam (plan_id, mista, datum) values ('olej', '{box1}', current_date)",
  "insert into public.nakup (co) values ('Podvrh')", "insert into public.ukol (nazev, druh) values ('Úkol', 'ukol')"]) {
  r = await jako(BR, dotaz);
  over(/brigádě/.test(r.chyba || ''), 'se starou je_clen() brigádník nezapíše víc, než smí', JSON.stringify(r));
}
r = await jako(BR, "insert into public.ukol (nazev) values ('Vysavač 2 nesaje') returning druh");
over(r.rows?.[0]?.druh === 'zavada', 'se starou je_clen() brigádník závadu nahlásí', r.chyba);
await db.exec(sql('db/006_pristupy.sql'));
await db.exec(sql('db/007_brigada.sql'));
// Žádost brigády bez e-mailu, s kódem
await db.query('insert into auth.users (id, email) values ($1, $2)', ['00000000-0000-4000-8000-000000000023', 'brigada-z@brigada.test']);
r = await jako(null, "select 1");
await db.query("insert into public.zadost (id, jmeno, typ, kod) values ('00000000-0000-4000-8000-000000000023', 'Nový brigádník', 'brigada', 'K7M-42Q')");
over(await pocet(S, "select * from public.zadost where typ = 'brigada' and email is null and kod = 'K7M-42Q'") === 1, 'žádost brigády nemá e-mail, má kód');
await db.exec(sql('db/008_delka_brigady.sql'));
await db.exec(sql('db/008_delka_brigady.sql')); // jde pustit znovu
await db.query("update public.zadost set do_kdy = date '2026-12-14' where id = '00000000-0000-4000-8000-000000000023'");
over(await pocet(Z, "select * from public.zadost where do_kdy is not null") === 0, 'cizí žádost (i s délkou) žadatel nevidí');
over(await pocet(S, "select * from public.zadost where do_kdy = date '2026-12-14'") === 1, 'správce vidí, do kdy chce brigádník být');

// ---------- Bot tržeb: klíč jen jako otisk, schránka jen pro správce (a nahlížení s tržbami) ----------
await db.exec(sql('db/009_bot_panelu.sql'));
r = await jako(A, 'select public.novy_klic_bota() as k');
over(r.chyba?.includes('jen správce'), 'klíč bota zaměstnanec nevytvoří', r.chyba);
r = await jako(S, 'select public.novy_klic_bota() as k');
const klicBota = r.rows?.[0]?.k;
over(/^mkb_[0-9a-f]{64}$/.test(klicBota || ''), 'správce dostane nový klíč bota', r.chyba);
const otisk = (await db.query("select hash from public.bot_klic where id = 'panel'")).rows[0]?.hash;
over(otisk === createHash('sha256').update(klicBota).digest('hex') && !otisk.includes(klicBota), 'v databázi je jen otisk klíče');
r = await jako(S, 'select * from public.bot_klic');
over(r.chyba, 'otisk klíče nepřečte ani správce přes API', JSON.stringify(r));
r = await jako(S, 'select public.novy_klic_bota() as k');
over(r.rows?.[0]?.k !== klicBota && (await db.query("select hash from public.bot_klic")).rows[0].hash !== otisk, 'nový klíč nahradí starý');
r = await jako(S, 'select public.stav_bota() as s');
over(r.rows?.[0]?.s?.klic === true && r.rows[0].s.ceka === 0, 'správce vidí stav bota', JSON.stringify(r));
over((await jako(A, 'select public.stav_bota()')).chyba, 'stav bota zaměstnanec nevidí');
await db.query("insert into public.panel_bot (obrazky) values ('{spravce/panel/bot/x-1.png}')");
over(await pocet(S, 'select * from public.panel_bot') === 1, 'správce vidí, co poslal bot');
over(await pocet(A, 'select * from public.panel_bot') === 0, 'zaměstnanec schránku bota nevidí');
over(await pocet(T, 'select * from public.panel_bot') === 1 && await pocet(N, 'select * from public.panel_bot') === 0, 'nahlížení vidí schránku jen s tržbami');
r = await jako(A, "insert into public.panel_bot (obrazky) values ('{x}')");
over(r.chyba, 'zaměstnanec do schránky bota nezapíše');
r = await jako(T, "update public.panel_bot set stav = 'zapsano'");
over(r.chyba || r.pocet === 0, 'nahlížející schránku nemění');
r = await jako(S, "update public.panel_bot set stav = 'zapsano' returning stav");
over(r.rows?.[0]?.stav === 'zapsano', 'správce označí položku jako vyřízenou', r.chyba);
r = await jako(S, "insert into public.panel_bot (obrazky) values ('{}')");
over(r.chyba, 'položka bez obrázku nejde');

// ---------- Sníh: ťuknutí „Odhrnuto“ je zápis v tabulce posyp (druh 'odhrnuti') ----------
await db.exec(sql('db/010_odhrnuti_snehu.sql'));
r = await jako(A, "insert into public.posyp (druh, duvod) values ('odhrnuti', 'snezi') returning druh, zapsal");
over(r.rows?.[0]?.druh === 'odhrnuti' && r.rows[0].zapsal === A, 'zaměstnanec zapíše odhrnutí sněhu (podepíše databáze)', r.chyba);
r = await jako(A, "insert into public.posyp (duvod) values ('mrzne') returning druh");
over(r.rows?.[0]?.druh === 'posyp', 'posyp bez druhu je posyp (staré verze appky)', r.chyba);
r = await jako(A, "insert into public.posyp (druh) values ('jine')");
over(r.chyba, 'jiný druh než posyp nebo odhrnutí nejde');
over(await pocet(B, "select * from public.posyp where druh = 'odhrnuti'") >= 1, 'odhrnutí vidí celá směna');

// ---------- Upozornění z webu (nové firmy, členové Klubu, zkouška) ----------
await db.exec(sql('db/011_upozorneni.sql'));
r = await jako(null, "select public.upozornit('firma', 'Nový firemní účet: Test s.r.o.', 'Kontakt: Petr, 777 123 456', 'https://api.myckakralupy.cz/admin#firmy', 'firma-1') as v");
over(r.rows?.[0]?.v?.ok === true, 'web (veřejný klíč) pošle upozornění na novou firmu', r.chyba);
const prvniUpoz = r.rows?.[0]?.v?.id;
r = await jako(null, "select public.upozornit('firma', 'Nový firemní účet: Test s.r.o.', 'znovu', null, 'firma-1') as v");
over(r.rows?.[0]?.v?.id === prvniUpoz && r.rows[0].v['sloučeno'] === true, 'stejné externi_id se uloží jen jednou', JSON.stringify(r));
r = await jako(null, "select public.upozornit('klub', 'Nový člen Klubu: Jana', 'E-mail: jana@test', null, 'klub-1') as v");
over(r.rows?.[0]?.v?.ok === true, 'web pošle upozornění na nového člena Klubu', r.chyba);
await jako(null, "select public.upozornit('test', 'Zkouška upozornění z webu', null, null, 'test-1')");
r = await jako(null, "select public.upozornit('spam', 'x')");
over(r.chyba, 'jiný druh upozornění nejde');
r = await jako(null, 'select * from public.upozorneni');
over(r.chyba, 'veřejný klíč upozornění nečte', JSON.stringify(r));
r = await jako(A, "insert into public.upozorneni (druh, nazev) values ('firma', 'podvrh')");
over(r.chyba, 'z appky se upozornění zapsat nedá');
over(await pocet(A, 'select * from public.upozorneni') === 0, 'bez zapnutých upozornění zaměstnanec nic nevidí');
over(await pocet(S, 'select * from public.upozorneni') === 3, 'správce má výchozí firmy i Klub a vidí i zkoušku');
r = await jako(A, "select public.nastav_moje_upozorneni(array['firma', 'klub', 'firma', 'nesmysl']) as v");
over(JSON.stringify(r.rows?.[0]?.v) === JSON.stringify(['firma', 'klub']), 'zaměstnanec si zapne firmy a Klub (bez nesmyslů a dvojic)', JSON.stringify(r));
over(await pocet(A, 'select * from public.upozorneni') === 2, 'pak vidí nové firmy a členy Klubu, ne zkoušku');
await jako(A, "select public.nastav_moje_upozorneni(array['firma'])");
over(await pocet(A, "select * from public.upozorneni where druh = 'klub'") === 0, 'po vypnutí Klubu ho nevidí');
over(await pocet(B, 'select * from public.upozorneni') === 0, 'kolega má vlastní nastavení');
r = await jako(X, "select public.nastav_moje_upozorneni(array['firma'])");
over(r.chyba, 'vypnutý člověk si upozornění nenastaví');
r = await jako(null, "select public.nastav_moje_upozorneni(array['firma'])");
over(r.chyba, 'veřejný klíč nastavení nemění');
await db.exec(sql('db/011_upozorneni.sql'));
over((await db.query('select upozorneni from public.osoba where id = $1', [A])).rows[0].upozorneni.join() === 'firma', 'druhé spuštění skriptu nastavení nepřepíše');

// ---------- Oznámení v telefonu: server webu se ptá, koho zpráva zajímá a kdo má směnu ----------
await db.exec(sql('db/012_oznameni.sql'));
await db.query(`insert into public.smena (osoba_id, den, zacatek, konec) values
  ($1, (now() at time zone 'Europe/Prague')::date, '00:00', '23:59:59'),
  ($2, (now() at time zone 'Europe/Prague')::date + 1, '08:00', '16:00')`, [A, B]);
await db.query("update public.osoba set upozorneni = '{firma,klub}' where id = $1", [B]);
const prijemci = async (druh) => {
  const q = await jako(null, `select * from public.oznameni_prijemci('${druh}', array['${S}', '${A}', '${B}', '${X}']::uuid[])`);
  if (q.chyba) return q;
  return Object.fromEntries(q.rows.map((x) => [x.osoba_id, [x.chce, x.smena]]));
};
r = await prijemci('firma');
over(!r.chyba && JSON.stringify([r[S], r[A], r[B], r[X]]) === JSON.stringify([[true, false], [true, true], [true, false], [false, false]]),
  'web (veřejný klíč) zjistí, koho firma zajímá a kdo má teď směnu', JSON.stringify(r));
r = await prijemci('klub');
over(!r.chyba && r[S][0] === true && r[A][0] === false && r[B][0] === true, 'Klub jen tomu, kdo ho má zapnutý', JSON.stringify(r));
r = await prijemci('test');
over(!r.chyba && r[S][0] === true && r[A][0] === false && r[B][0] === false, 'zkoušku dostanou jen správci', JSON.stringify(r));
r = await jako(null, `select count(*)::int as n from public.oznameni_prijemci('firma', array(select gen_random_uuid() from generate_series(1, 101)))`);
over(r.rows?.[0]?.n === 0, 'víc než 100 lidí najednou nic nevrátí', JSON.stringify(r));
r = await jako(null, `select count(*)::int as n from public.oznameni_prijemci('firma', null)`);
over(r.rows?.[0]?.n === 0, 'bez seznamu lidí nic', JSON.stringify(r));
r = await jako(null, 'select * from public.smena');
over(r.chyba || !r.rows?.length, 'rozpis směn veřejný klíč dál nečte', JSON.stringify(r));
// ---------- Bankovní účet Fio (1. 12.): pohyby čte správce a nahlížející s tržbami, token má jen funkce fio ----------
/** Dotaz jako funkce na serveru (service_role). */
async function jakoSluzba(dotaz, parametry = []) {
  try {
    return await db.transaction(async (tx) => {
      await tx.query('set local role service_role');
      const r = await tx.query(dotaz, parametry);
      return { rows: r.rows };
    });
  } catch (e) {
    return { chyba: e.message };
  }
}
await db.exec(`insert into public.ucet_pohyb (id, datum, castka, typ, nazev_protiuctu) values
  (101, '2026-10-30', 1500.50, 'Bezhotovostní příjem', 'Terminál'), (102, '2026-11-02', -350.25, 'Platba kartou', 'Makro'),
  (103, '2026-11-15', 12000, 'Vklad pokladnou', null), (104, '2026-11-20', -4000, 'Bezhotovostní platba', 'ČEZ');
  insert into public.ucet_zustatek (datum, zustatek) values ('2026-10-31', 50000), ('2026-11-30', 57649.75);
  insert into public.ucet_fio (id, ucet, pripojeno, historie_od, stazeno_do) values (1, '2000000000/2010', now(), '2026-10-01', '2026-11-30');`);
for (const t of ['ucet_pohyb', 'ucet_zustatek', 'ucet_fio', 'ucet_mesic']) {
  over(await pocet(S, `select * from public.${t}`) > 0, `správce čte ${t}`);
  over(await pocet(T, `select * from public.${t}`) > 0, `nahlížející s tržbami čte ${t}`);
  over(await pocet(A, `select * from public.${t}`) === 0, `zaměstnanec nevidí ${t}`);
  over(await pocet(N, `select * from public.${t}`) === 0, `nahlížející bez tržeb nevidí ${t}`);
  r = await jako(null, `select * from public.${t}`);
  over(r.chyba || r.rows.length === 0, `veřejný klíč nevidí ${t}`, JSON.stringify(r));
}
r = await jako(S, "select * from public.ucet_mesic where mesic = '2026-11-01'");
const listopad = r.rows?.[0];
over(listopad && Number(listopad.prijmy) === 12000 && Number(listopad.vydaje) === 4350.25 && Number(listopad.saldo) === 7649.75 && listopad.pocet === 3,
  'měsíc sečte příjmy, výdaje a saldo', JSON.stringify(r));
for (const [dotaz, popis] of [
  ["insert into public.ucet_pohyb (id, datum, castka) values (999, '2026-11-30', 1)", 'vložit pohyb'],
  ['update public.ucet_pohyb set castka = 1 where id = 101', 'změnit pohyb'],
  ['delete from public.ucet_pohyb where id = 101', 'smazat pohyb'],
  ['update public.ucet_zustatek set zustatek = 1', 'změnit zůstatek'],
  ["update public.ucet_fio set chyba = 'x'", 'změnit stav napojení'],
]) {
  r = await jako(S, dotaz);
  over(r.chyba || r.pocet === 0, `ani správce z appky nesmí ${popis}`, JSON.stringify(r));
}
over((await db.query('select count(*)::int n from public.ucet_pohyb')).rows[0].n === 4, 'pohyby zůstaly netknuté');
for (const [uid, kdo] of [[S, 'správce'], [A, 'zaměstnanec'], [null, 'veřejný klíč']]) {
  r = await jako(uid, 'select public.fio_token()');
  over(r.chyba, `${kdo} token z trezoru nedostane`);
  r = await jako(uid, `select public.fio_nastav_token('${'a'.repeat(64)}')`);
  over(r.chyba, `${kdo} token nenastaví přímo (jen přes funkci fio, která ho ověří u Fio)`);
  r = await jako(uid, 'select public.fio_stahni_planovane()');
  over(r.chyba, `${kdo} nespustí naplánované stažení`);
}
r = await jakoSluzba('select public.fio_stahni_planovane() as v');
over(!r.chyba && r.rows[0].v === null, 'bez tokenu se naplánované stažení nevolá', JSON.stringify(r));
r = await jakoSluzba("select public.fio_nastav_token('kratky')");
over(r.chyba, 'nesmyslný token se neuloží');
const TOKEN = 'Ab1'.repeat(21) + 'Z';
r = await jakoSluzba(`select public.fio_nastav_token('${TOKEN}')`);
r = await jakoSluzba('select public.fio_token() as t');
over(r.rows?.[0]?.t === TOKEN, 'funkce fio token uloží a přečte', JSON.stringify(r));
await jakoSluzba(`select public.fio_nastav_token('${'Q'.repeat(64)}')`);
over((await db.query("select count(*)::int n from vault.secrets where name = 'fio_token'")).rows[0].n === 1
  && (await jakoSluzba('select public.fio_token() as t')).rows[0].t === 'Q'.repeat(64), 'nový token přepíše starý');
r = await db.query('select public.fio_stahni_planovane() as v');
const poslane = (await db.query("select url, body, headers from net.odeslane where url like '%/functions/v1/fio' order by id desc limit 1")).rows[0];
const klicPlanovace = poslane?.headers?.Authorization?.replace('Bearer ', '');
over(r.rows[0].v && poslane?.body?.akce === 'stahni' && klicPlanovace?.length >= 32, 'naplánované stažení zavolá funkci fio s klíčem plánovače', JSON.stringify(poslane));
over((await jakoSluzba('select public.fio_planovac_plati($1) as v', [klicPlanovace])).rows[0].v === true, 'funkce fio klíč plánovače pozná');
over((await jakoSluzba('select public.fio_planovac_plati($1) as v', ['x'.repeat(64)])).rows[0].v === false, 'cizí klíč plánovače neprojde');
over((await jakoSluzba("select public.fio_planovac_plati('') as v")).rows[0].v === false, 'prázdný klíč plánovače neprojde');
await db.query('select public.fio_stahni_planovane()');
over((await db.query("select count(*)::int n from vault.secrets where name = 'fio_planovac'")).rows[0].n === 1, 'klíč plánovače se nezakládá znovu');
r = await jako(S, 'select public.fio_planovac_plati($1) as v', [klicPlanovace]);
over(r.chyba, 'appka klíč plánovače neověřuje (jen funkce fio)');
await jakoSluzba('select public.fio_nastav_token(null)');
over((await db.query("select count(*)::int n from vault.secrets where name = 'fio_token'")).rows[0].n === 0, 'odpojení token smaže');
over((await db.query('select count(*)::int n from public.ucet_pohyb')).rows[0].n === 4, 'po odpojení stažené pohyby zůstanou');
await db.exec(sql('db/013_ucet_fio.sql'));
ok++;

// ---------- Záloha (014): celá databáze mimo Supabase, obnova do čisté databáze ----------
{
  const { prikazyTabulek, sqlUzivatelu, nactiZalohu } = await import('../scripts/obnova_zalohy.mjs');
  // v Supabase mají uživatelé i heslo a soubory v úložišti metadata – do zálohy smí jen to první bez hesla
  await db.exec(`alter table auth.users add column if not exists encrypted_password text;
    alter table auth.users add column if not exists created_at timestamptz default now();
    alter table storage.objects add column if not exists metadata jsonb;
    update auth.users set encrypted_password = '$2a$10$tajnyhashhesla';
    insert into storage.objects (bucket_id, name, metadata) values
      ('fotky', 'zavady/a.jpg', '{"eTag": "\\"e1\\"", "size": 3, "mimetype": "image/jpeg"}'),
      ('fotky', 'spravce/panel.jpg', '{"eTag": "\\"e2\\"", "size": 5, "mimetype": "image/jpeg"}');`);
  await db.query("select vault.create_secret('Bearer tajnyklicwebu0000000000000000', 'zaloha_test_tajne', '')");
  // data, která obnova musí vrátit přesně: pole, json, čas, desetinná čísla, uvozovky a $ v textu
  await db.exec(`insert into public.posyp (druh, duvod, teplota) values ('posyp', 'Mrzne; „uvozovky“ a ''apostrof'' a $$ a $zaloha$', -2.5);
    insert into public.nastaveni (klic, hodnota) values ('zaloha_test', '{"a": [1, 2, {"b": null}], "c": "ž"}') on conflict (klic) do update set hodnota = excluded.hodnota;`);

  for (const [uid, popis] of [[A, 'zaměstnanec'], [null, 'veřejný klíč']]) {
    r = await jako(uid, 'select public.zaloha_data()');
    over(r.chyba, `${popis} nesmí stáhnout zálohu`);
  }
  r = await jako(S, 'select public.zaloha_data()');
  over(r.chyba, 'ani správce zálohu přímo nestáhne (jen funkce zaloha)');
  r = await jako(S, 'select public.zaloha_cile()');
  over(r.chyba, 'appka nevidí adresu a klíč Disku');
  r = await jako(S, "select public.zaloha_nastav_disk('https://script.google.com/macros/s/AKfycbxxxxxxxxxxxxxxxxxxxxxxxx/exec', '" + 'k'.repeat(64) + "')");
  over(r.chyba, 'appka sama Disk nepřipojí (jen funkce zaloha)');
  r = await jakoSluzba('select public.zaloha_vloz_tabulku($1, $2::jsonb, true)', ['posyp', '[]']);
  over(r.chyba, 'obnovu tabulky nespustí ani služba (jen vlastník databáze)');

  r = await jakoSluzba('select public.zaloha_data() as z');
  const z = r.rows?.[0]?.z;
  over(z?.format === 'mycka-zaloha' && z?.verze === 1, 'záloha má formát a verzi', r.chyba);
  // ohlasy z Instagramu a Facebooku smí vidět jen majitel, proto na Disk nejdou (db/061)
  const tabulkyDb = (await db.query("select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and c.relname !~ '^ohlas' order by 1")).rows.map((x) => x.relname);
  over(JSON.stringify(Object.keys(z.tabulky).sort()) === JSON.stringify(tabulkyDb), 'v záloze jsou všechny tabulky (kromě ohlasů)', `${Object.keys(z.tabulky).length} / ${tabulkyDb.length}`);
  let pocetSedi = true;
  for (const t of tabulkyDb) {
    const n = (await db.query(`select count(*)::int n from public.${t}`)).rows[0].n;
    if (z.pocty[t] !== n || z.tabulky[t].length !== n) pocetSedi = false;
  }
  over(pocetSedi, 'počty řádků v záloze sedí s databází');
  const textZalohy = JSON.stringify(z);
  over(!textZalohy.includes('tajnyhashhesla') && !textZalohy.includes('encrypted_password'), 'hesla uživatelů v záloze nejsou');
  over(!textZalohy.includes('tajnyklicwebu') && !textZalohy.includes('zzzzzzzzzzzzzzzzzzzzzzzz'), 'obsah trezoru (klíče) v záloze není');
  over(z.uzivatele.length === (await db.query('select count(*)::int n from auth.users')).rows[0].n && z.uzivatele.every((u) => u.id && 'email' in u), 'v záloze jsou účty přihlášení (id a e-mail)');
  const fotka = z.soubory.find((s) => s.cesta === 'zavady/a.jpg');
  const vsechnySoubory = (await db.query('select count(*)::int n from storage.objects')).rows[0].n;
  over(z.soubory.length === vsechnySoubory && fotka?.bucket === 'fotky' && fotka?.verze === '"e1"' && fotka?.velikost === 3 && fotka?.typ === 'image/jpeg'
    && z.soubory.every((s) => s.verze), 'seznam souborů v úložišti s verzí (eTag, jinak čas) a velikostí', JSON.stringify(z.soubory));
  // obsah zálohy = obsah databáze (porovnává hodnoty: čísla jako čísla, klíče seřazené)
  const serad = (x) => (Array.isArray(x) ? x.map(serad) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, serad(x[k])])) : x);
  const radkyTabulky = async (d, t) => (await d.query(`select to_jsonb(t) j from public.${t} t`)).rows.map((x) => JSON.stringify(serad(x.j))).sort();
  const radkyZalohy = (zz, t) => (zz.tabulky[t] || []).map((x) => JSON.stringify(serad(x))).sort();
  const jineVZaloze = [];
  for (const t of tabulkyDb) if (JSON.stringify(await radkyTabulky(db, t)) !== JSON.stringify(radkyZalohy(z, t))) jineVZaloze.push(t);
  over(!jineVZaloze.length, 'záloha obsahuje přesně data z databáze', jineVZaloze.join(', '));

  // Disk: připojení přes funkci zaloha (služba), špatná adresa neprojde, odpojení klíče smaže
  r = await jakoSluzba("select public.zaloha_nastav_disk('https://evil.example/macros/s/AKfycbxxxxxxxxxxxxxxxxxxxxxxxx/exec', '" + 'k'.repeat(64) + "')");
  over(r.chyba?.includes('Apps Script'), 'cizí adresa Disku se odmítne', r.chyba);
  r = await jakoSluzba("select public.zaloha_nastav_disk('https://script.google.com/macros/s/AKfycbxxxxxxxxxxxxxxxxxxxxxxxx/exec', 'kratky')");
  over(r.chyba, 'krátký klíč Disku se odmítne');
  const URL_DISKU = 'https://script.google.com/macros/s/AKfycbxxxxxxxxxxxxxxxxxxxxxxxx/exec';
  r = await jakoSluzba('select public.zaloha_nastav_disk($1, $2, $3)', [URL_DISKU, 'k'.repeat(64), 'https://drive.google.com/drive/folders/x']);
  over(!r.chyba, 'připojení Disku se uloží', r.chyba);
  r = await jakoSluzba('select public.zaloha_cile() as c');
  over(r.rows?.[0]?.c?.disk_url === URL_DISKU && r.rows[0].c.disk_klic === 'k'.repeat(64) && r.rows[0].c.web_hlavicka?.startsWith('Bearer '), 'funkce zaloha dostane adresu, klíč Disku i hlavičku webu', JSON.stringify(r));
  r = await jako(S, 'select disk_pripojen, disk_slozka from public.zaloha_stav');
  over(r.rows?.[0]?.disk_pripojen && r.rows[0].disk_slozka === 'https://drive.google.com/drive/folders/x', 'správce vidí, že je Disk připojený (bez adresy a klíče)', JSON.stringify(r));
  r = await jako(S, 'select * from public.zaloha_stav');
  over(!JSON.stringify(r.rows).includes('k'.repeat(64)) && !JSON.stringify(r.rows).includes('AKfycb'), 've stavu záloh není klíč ani adresa skriptu');
  r = await jako(A, 'select * from public.zaloha_stav');
  over(r.rows?.length === 0, 'zaměstnanec stav záloh nevidí');
  r = await jako(S, 'update public.zaloha_stav set chyba = null');
  over(r.chyba || r.pocet === 0, 'správce stav záloh nepřepíše');
  await jakoSluzba('select public.zaloha_zapis($1::jsonb)', [JSON.stringify({ posledni_uspech: '2026-12-01T02:17:30Z', velikost: 1234, radku: 50, chyba: null, disk_chyba: 'x'.repeat(900) })]);
  r = (await db.query('select * from public.zaloha_stav')).rows[0];
  over(r.velikost == 1234 && r.radku === 50 && r.posledni_uspech && r.disk_chyba.length === 500 && r.disk_pripojen, 'funkce zaloha zapíše stav (jen dané sloupce, chyba zkrácená)', JSON.stringify(r).slice(0, 200));
  await jakoSluzba('select public.zaloha_nastav_disk(null, null)');
  r = await jakoSluzba('select public.zaloha_cile() as c');
  over(r.rows[0].c.disk_url === null && r.rows[0].c.disk_klic === null, 'odpojení Disku smaže adresu i klíč');

  // plánovač
  await db.query('select public.zaloha_spust_planovane()');
  const volani = (await db.query("select body, headers from net.odeslane where url like '%/functions/v1/zaloha' order by id desc limit 1")).rows[0];
  const klicZalohy = volani?.headers?.Authorization?.replace('Bearer ', '');
  over(volani?.body?.akce === 'zalohuj' && klicZalohy?.length >= 32, 'naplánovaná záloha zavolá funkci zaloha s klíčem plánovače', JSON.stringify(volani));
  over((await jakoSluzba('select public.zaloha_planovac_plati($1) as v', [klicZalohy])).rows[0].v === true
    && (await jakoSluzba('select public.zaloha_planovac_plati($1) as v', ['y'.repeat(64)])).rows[0].v === false, 'klíč plánovače zálohy platí, cizí ne');
  r = await jako(A, 'select public.zaloha_spust_planovane()');
  over(r.chyba, 'zálohu nespustí zaměstnanec přímo v databázi');

  // Obnova: soubor zálohy (gzip, jak ho uloží Disk) → čistá databáze po migracích → obsah všech tabulek sedí
  const { gzipSync } = await import('node:zlib');
  const nacteno = nactiZalohu(gzipSync(Buffer.from(JSON.stringify(z))));
  const prikazy = prikazyTabulek(nacteno, { davka: 2000 });
  over(prikazy.length > tabulkyDb.length, 'velké tabulky jdou po dávkách', `${prikazy.length} bloků`);
  const db2 = new PGlite();
  await db2.exec(sql('test/supabase_stub.sql'));
  for (const f of ['db/001_schema.sql', 'db/002_data.sql', 'db/003_storage.sql', 'db/004_web.sql', 'db/005_odstavky_celku.sql', 'db/006_pristupy.sql', 'db/007_brigada.sql', 'db/008_delka_brigady.sql', 'db/009_bot_panelu.sql', 'db/010_odhrnuti_snehu.sql', 'db/011_upozorneni.sql', 'db/012_oznameni.sql', 'db/013_ucet_fio.sql', 'db/014_zaloha.sql', 'db/015_flotily.sql', 'db/016_tlak_dva_radky.sql', 'db/017_tlak_rimu.sql', 'db/018_dochazka_zmeny.sql', 'db/019_oznameni_zavady.sql', 'db/020_zapisnik.sql', 'db/021_zapisnik_otisk.sql', 'db/022_odklad_servisu.sql', 'db/023_trzby_google.sql', 'db/024_trzby_google_naklady.sql', 'db/025_trzby_google_jen_rozdeleni.sql', 'db/026_robot_trzeb.sql', 'db/027_vyplaty_zalohy.sql', 'db/028_odstavky_cas.sql', 'db/029_velin.sql', 'db/030_zamestnanci_zdarma.sql', 'db/031_kontrola_panelu.sql', 'db/032_hlidac.sql', 'db/033_posyp_dvakrat.sql', 'db/034_ai.sql', 'db/035_galerie_panelu.sql', 'db/036_zapisnik_prichod.sql', 'db/037_ai_chat.sql', 'db/038_robot_hlidac.sql', 'db/039_ai_chat_vsichni.sql', 'db/040_zapisnik_odchod.sql', 'db/041_chemie_zarizeni_energie.sql', 'db/042_vyuctovani_odesilatel.sql', 'db/043_vykyvy_energii.sql', 'db/044_hlidani_vody.sql', 'db/045_rutina_hrisnici_vsem.sql', 'db/046_zaloha_webu.sql', 'db/047_rutina_pistole_spary_boxy.sql', 'db/048_rutina_posyp_jednou.sql', 'db/049_naklady_faktury.sql', 'db/050_ztraty_tepla.sql', 'db/051_podlahovka_mraz.sql', 'db/052_trubka_z_kotelny.sql', 'db/053_modem_data.sql', 'db/054_rutina_odecty.sql', 'db/055_pripojovani_panelu.sql', 'db/056_podnety.sql', 'db/057_prodeje.sql', 'db/058_pretazeni.sql', 'db/059_a5_prohozene_boxy.sql', 'db/061_ohlasy.sql', 'db/062_ohlasy_tri_navrhy.sql', 'db/063_ohlasy_zpravy.sql']) await db2.exec(sql(f));
  let chybaObnovy = null;
  for (const p of prikazy) {
    try { await db2.exec(p.sql); } catch (e) { chybaObnovy = `${p.tabulka}: ${e.message}`; break; }
  }
  over(!chybaObnovy, 'obnova projde bez chyby', chybaObnovy || '');
  const jine = [];
  for (const t of tabulkyDb) if (JSON.stringify(await radkyTabulky(db2, t)) !== JSON.stringify(radkyZalohy(nacteno, t))) jine.push(t);
  over(!jine.length, 'po obnově je obsah všech tabulek stejný jako v záloze', jine.join(', '));
  over((await db2.query("select current_setting('session_replication_role') s")).rows[0].s === 'origin', 'po obnově jsou triggery zase zapnuté');
  r = (await db2.query("select duvod, teplota from public.posyp where duvod like 'Mrzne;%'")).rows[0];
  over(r?.duvod?.includes('$zaloha$') && Number(r?.teplota) === -2.5, 'text s $ a uvozovkami a záporné desetinné číslo přežijí obnovu', JSON.stringify(r));
  // znovu puštěná obnova nic nezdvojí
  for (const p of prikazy) await db2.exec(p.sql);
  const znovu = [];
  for (const t of tabulkyDb) if ((await radkyTabulky(db2, t)).length !== radkyZalohy(nacteno, t).length) znovu.push(t);
  over(!znovu.length, 'obnova puštěná podruhé nic nezdvojí', znovu.join(', '));
  // novější sloupec, který záloha nemá, dostane výchozí hodnotu; tabulka, která už neexistuje, se přeskočí
  await db2.exec("alter table public.posyp add column novy_sloupec text not null default 'vychozi'");
  const starsi = { ...nacteno, tabulky: { posyp: nacteno.tabulky.posyp, zrusena_tabulka: [{ id: 1 }] } };
  let chybaStarsi = null;
  for (const p of prikazyTabulek(starsi)) {
    try { await db2.exec(p.sql); } catch (e) { chybaStarsi = e.message; }
  }
  r = (await db2.query("select count(*)::int n, min(novy_sloupec) v from public.posyp")).rows[0];
  over(!chybaStarsi && r.n === z.pocty.posyp && r.v === 'vychozi', 'starší záloha jde nahrát i do novější databáze', chybaStarsi || JSON.stringify(r));
  const sqlU = sqlUzivatelu(nacteno);
  over(nacteno.uzivatele.every((u) => sqlU.includes(u.id)) && !sqlU.includes('tajnyhashhesla'), 'skript účtů obsahuje všechny účty a žádná hesla');
  let spatna = null;
  try { nactiZalohu(Buffer.from('{"format":"jine"}')); } catch (e) { spatna = e.message; }
  over(spatna?.includes('není záloha'), 'cizí soubor obnova odmítne', spatna || '');
  await db2.close();
  await db.query("delete from storage.objects where name in ('zavady/a.jpg', 'spravce/panel.jpg')");
  await db.query("delete from vault.secrets where name = 'zaloha_test_tajne'");
}
await db.exec(sql('db/014_zaloha.sql'));
// ---------- Flotily (014): výzva pro server, příjem dat z A5, párování plateb z Fio ----------
{
  const k = async (t) => (await db.query('select public.flotila_klic($1) as k', [t])).rows[0].k;
  over(await k('Synthos Kralupy, a.s.') === 'synthos kralupy', 'klíč firmy bez a.s.', await k('Synthos Kralupy, a.s.'));
  over(await k('ELEKTROMONT s.r.o.') === 'elektromont', 'klíč firmy bez s.r.o.', await k('ELEKTROMONT s.r.o.'));
  over(await k('Synthos S.A.') === 'synthos', 'klíč firmy bez S.A.', await k('Synthos S.A.'));
  over(await k('Jiří Hlavatý') === 'jiri hlavaty', 'klíč bez diakritiky', await k('Jiří Hlavatý'));
  over(await k('  ') === null, 'prázdný klíč je null');

  let r = await jako(null, 'select * from public.flotila_karta');
  over(r.chyba, 'veřejný klíč nečte karty flotil', JSON.stringify(r));
  r = await jako(A, 'select * from public.flotila_utrata');
  over(r.chyba, 'zaměstnanec nečte útratu flotil', JSON.stringify(r));
  r = await jako(A, 'select public.flotily_data()');
  over(r.chyba, 'zaměstnanec nevidí přehled flotil', JSON.stringify(r));
  r = await jako(null, "select public.flotily_z_a5('x', '{}'::jsonb)");
  over(r.chyba, 'bez výzvy server nic nezapíše', JSON.stringify(r));
  r = await jako(null, "select public.flotily_vyzva('0123456789abcdef0123456789abcdef0123') as v");
  over(r.rows && r.rows[0].v.ok === false, 'vymyšlená výzva neplatí', JSON.stringify(r));
  r = await jako(A, 'select public.flotily_stahni()');
  over(r.chyba, 'zaměstnanec nestahuje', JSON.stringify(r));

  // správce požádá o data → databáze pošle serveru výzvu
  await db.exec('delete from net.odeslane');
  r = await jako(S, 'select public.flotily_stahni() as v');
  over(r.rows && r.rows[0].v.ok, 'správce požádá o data', JSON.stringify(r));
  const posl = (await db.query("select body from net.odeslane where url like '%/api/servis/flotily'")).rows;
  over(posl.length === 1, 'výzva odešla na server webu', JSON.stringify(posl));
  const vyzva = posl[0]?.body?.vyzva;
  r = await jako(S, 'select public.flotily_stahni()');
  over(r.chyba && /minutu/.test(r.chyba), 'znovu až za minutu', JSON.stringify(r));
  r = await jako(null, 'select public.flotily_vyzva($1) as v', [vyzva]);
  over(r.rows && r.rows[0].v.ok === true && /^\d{4}-\d{2}-01$/.test(r.rows[0].v.od), 'server výzvu ověří', JSON.stringify(r));

  const od = (await db.query("select to_char(od, 'YYYY-MM') as m from public.flotila_stav")).rows[0].m;
  const m2 = (await db.query("select to_char(od + interval '1 month', 'YYYY-MM') as m from public.flotila_stav")).rows[0].m;
  const data = {
    od: `${od}-01`, historie_od: `${od}-01`, osoby: 'ok',
    karty: [
      { karta: '9704694', osobni: '9414F6', jmeno: 'Synthos Kralupy a.s.', prijmeni: '4SE 65-33', skupina: 'Firemní flotily fakturované no limit' },
      { karta: '9704695', osobni: '034D5AED', jmeno: 'Synthos Kralupy a.s.', prijmeni: '3SN 43-35', skupina: 'Firemní flotily fakturované no limit' },
      { karta: '9700001', osobni: '10CC12F6', jmeno: 'Synthos S.A.', prijmeni: '4SE 76-67', skupina: 'Firemní flotily fakturované limit' },
      { karta: '9700002', osobni: 'WEB000001', jmeno: 'Jan', prijmeni: 'Novák', skupina: 'Dobíjecí kredit' },
      { karta: '2025201777', osobni: '2025201777', jmeno: 'Voucher 11', prijmeni: '11', skupina: 'Firemní flotily fakturované no limit' },
      { karta: '0000859126', osobni: '859126', jmeno: 'ELEKTROMONTÁŽE KALCŮ s.r.o.', prijmeni: '3SN 42-74', skupina: 'Firemní flotily fakturované no limit' },
      { karta: '859127', osobni: '859127', jmeno: 'ELEKROMONTÁŽE KALCŮ s.r.o.', prijmeni: '3SN 42-75', skupina: 'Firemní flotily fakturované no limit' },
    ],
    utrata: [
      { karta: '9704694', osobni: '9414F6', mesic: od, castka: 1200, pocet: 8 },
      { karta: '9704695', osobni: '034D5AED', mesic: od, castka: 800, pocet: 5 },
      { karta: '9704694', osobni: '9414F6', mesic: m2, castka: 1000, pocet: 7 },
      { karta: '9700001', osobni: '10CC12F6', mesic: od, castka: 500, pocet: 3 },
      { karta: '9700002', osobni: 'WEB000001', mesic: od, castka: 300, pocet: 2 },
      { karta: '9799999', osobni: 'X1', mesic: od, castka: 100, pocet: 1 },
      { karta: '2025201777', osobni: '2025201777', mesic: od, castka: 220, pocet: 1 },
      { karta: '0000859126', osobni: '859126', mesic: od, castka: 400, pocet: 2 },
      { karta: '859127', osobni: '859127', mesic: od, castka: 150, pocet: 1 },
    ],
  };
  // platby z Fio: Synthos Kralupy (po slevě), Synthos S.A. ze známého účtu jinak pojmenovaného, nejasná platba
  await db.query(`insert into public.ucet_pohyb (id, datum, castka, protiucet, nazev_protiuctu, vs) values
    (9001, $1::date + 40, 1800, '111/0100', 'SYNTHOS KRALUPY A.S.', '20260491'),
    (9002, $1::date + 41, 450, '222/0300', 'Synthos S.A.', '20260492'),
    (9003, $1::date + 42, 999, '333/0800', 'Neznámý plátce', null),
    (9004, $1::date + 70, 900, '222/0300', 'SYNTH. SA účtárna', null),
    (9005, $1::date + 5, -500, '111/0100', 'SYNTHOS KRALUPY A.S.', null),
    (9006, $1::date + 45, 300, '444/0100', 'ELEKTROMONTÁŽE KALCŮ', null)`, [`${od}-01`]);
  r = await jako(null, 'select public.flotily_z_a5($1, $2::jsonb) as v', [vyzva, JSON.stringify(data)]);
  over(r.rows && r.rows[0].v.ok, 'server zapíše data s výzvou', JSON.stringify(r));
  r = await jako(null, 'select public.flotily_z_a5($1, $2::jsonb) as v', [vyzva, JSON.stringify(data)]);
  over(r.chyba, 'výzva platí jen jednou', JSON.stringify(r));
  const karty = (await db.query('select count(*)::int as n from public.flotila_karta')).rows[0].n;
  over(karty === 8, 'karty zapsané (i neznámá s osobním číslem)', String(karty));
  const bezNul = (await db.query("select karta from public.flotila_karta where osobni = '859126'")).rows[0]?.karta;
  over(bezNul === '859126', 'číslo karty bez úvodních nul', String(bezNul));
  const fakt = (await db.query('select array_agg(klic order by klic) as a from public.flotila_fakturovane')).rows[0].a;
  over(JSON.stringify(fakt) === JSON.stringify(['elekromontaze kalcu', 'elektromontaze kalcu', 'synthos', 'synthos kralupy']),
    'fakturuje se jen fakturovaným skupinám, vouchery ne', JSON.stringify(fakt));
  const par = Object.fromEntries((await db.query('select pohyb, firma from public.flotila_platba')).rows.map((x) => [x.pohyb, x.firma]));
  over(par[9001] === 'synthos kralupy', 'platba podle názvu → Synthos Kralupy', JSON.stringify(par));
  over(par[9002] === 'synthos', 'platba podle názvu → Synthos S.A.', JSON.stringify(par));
  over(par[9003] === undefined, 'neznámý plátce zůstane nepřiřazený', JSON.stringify(par));
  over(par[9004] === 'synthos', 'další platba ze známého účtu se přiřadí sama', JSON.stringify(par));
  over(par[9005] === undefined, 'odchozí platba se nepáruje', JSON.stringify(par));
  over(par[9006] === 'elektromontaze kalcu', 'zkrácený název plátce podle prvního slova', JSON.stringify(par));

  // appka: přehled a ruční opravy
  r = await jako(S, 'select public.flotily_data() as v');
  const d = r.rows?.[0]?.v;
  over(d && d.utrata.length === 9 && [9001, 9002, 9003, 9004, 9006].every((id) => d.platby.some((p) => Number(p.id) === id)) && !d.platby.some((p) => Number(p.id) === 9005) && d.stav.a5_stazeno && d.karty.length === 8, 'přehled pro správce', JSON.stringify(d?.utrata?.length) + JSON.stringify(d?.platby?.length) + JSON.stringify(d?.karty?.length));
  over(d && d.karty.find((x) => x.osobni === '2025201777')?.klic === 'vouchery', 'vouchery dohromady', JSON.stringify(d?.karty?.find((x) => x.osobni === '2025201777')));
  r = await jako(S, "select public.flotily_sloucit('elekromontaze kalcu', 'elektromontaze kalcu')");
  over(!r.chyba, 'sloučit překlep', JSON.stringify(r));
  const fakt3 = (await db.query('select array_agg(klic order by klic) as a from public.flotila_fakturovane')).rows[0].a;
  over(JSON.stringify(fakt3) === JSON.stringify(['elektromontaze kalcu', 'synthos', 'synthos kralupy']), 'sloučená firma jednou', JSON.stringify(fakt3));
  r = await jako(A, "select public.flotily_sloucit('synthos', 'synthos kralupy')");
  over(r.chyba, 'zaměstnanec neslučuje', JSON.stringify(r));
  r = await jako(S, "select public.flotily_prirad_platbu(9003, 'synthos kralupy')");
  over(!r.chyba, 'správce přiřadí platbu', JSON.stringify(r));
  const ucty = (await db.query("select ucty from public.flotila_firma where klic = 'synthos kralupy'")).rows[0].ucty;
  over(ucty.includes('333/0800') && ucty.includes('111/0100'), 'firma si pamatuje účty', JSON.stringify(ucty));
  r = await jako(A, "select public.flotily_prirad_platbu(9003, null)");
  over(r.chyba, 'zaměstnanec platby nepřiřazuje', JSON.stringify(r));
  r = await jako(S, "select public.flotily_mesic('synthos', $1::date, 'zaplaceno', 'hotově')", [`${od}-01`]);
  over(!r.chyba, 'ručně zaplacený měsíc', JSON.stringify(r));
  r = await jako(S, "select public.flotily_fakturovat('jan', true)");
  over(!r.chyba, 'fakturovat ručně', JSON.stringify(r));
  const fakt2 = (await db.query('select count(*)::int as n from public.flotila_fakturovane')).rows[0].n;
  over(fakt2 === 4, 'ručně zapnutá firma se fakturuje', String(fakt2));
  r = await jako(S, "select public.flotily_import($1::jsonb) as v", [JSON.stringify([{ osobni: 'x1', karta: '09799999', jmeno: 'MATPRO s.r.o.', prijmeni: '1AB 2345', skupina: 'Firemní flotily fakturované no limit' }])]);
  const imp = (await db.query("select firma, karta from public.flotila_karta where osobni = 'X1'")).rows[0];
  over(!r.chyba && imp?.firma === 'MATPRO s.r.o.' && imp?.karta === '9799999', 'import z exportu A5Web doplní neznámou osobu', JSON.stringify(r) + JSON.stringify(imp));
  r = await jako(S, "select public.flotily_fakturovat('neexistuje', true)");
  over(r.chyba, 'neznámá firma', JSON.stringify(r));
  r = await jako(S, "select public.flotily_nastav(null, 30, null)");
  const sp = (await db.query('select splatnost_dni from public.flotila_stav')).rows[0].splatnost_dni;
  over(!r.chyba && sp === 30, 'nastavení splatnosti', JSON.stringify(r));
  // plánovač mimo 20. hodinu nic nedělá
  r = await jako(null, 'select public.flotily_stahni_planovane()');
  over(r.chyba, 'plánovač nejde zavolat veřejným klíčem', JSON.stringify(r));
}
await db.exec(sql('db/015_flotily.sql'));
ok++;

// ---------- Úpravy docházky se záznamem změn (018) ----------
{
  await db.exec(sql('db/018_dochazka_zmeny.sql'));   // jde pustit znovu i po testech výš
  const cas = async (dni, hodiny) => (await db.query(
    "select (((public.dnes() + $1::int)::timestamp + make_interval(mins => $2::int)) at time zone 'Europe/Prague') as t", [dni, Math.round(hodiny * 60)])).rows[0].t.toISOString();
  const zmeny = async (podminka = 'true', par = []) => (await db.query(`select * from public.dochazka_zmena where ${podminka} order by kdy, id`, par)).rows;
  const zTlacitek = (await zmeny('osoba_id = $1 and kdo = $1', [A])).length;
  over(zTlacitek === 0, 'tlačítka PŘÍCHOD/ODCHOD se do změn nezapisují', String(zTlacitek));
  const odSpravce = await zmeny('osoba_id = $1', [B]);
  over(odSpravce.length >= 1 && odSpravce.every((z) => z.kdo === S && z.videno && z.videl === S), 'přímá úprava správcem se zapíše jako viděná', JSON.stringify(odSpravce));

  let r = await jako(A, 'select * from public.dochazka_pridej($1, $2, null)', [await cas(-3, 8), await cas(-3, 12)]);
  over(r.chyba?.includes('proč'), 'oprava bez důvodu se odmítne', r.chyba);
  r = await jako(A, 'select * from public.dochazka_pridej($1, $2, $3)', [await cas(-3, 8), await cas(-3, 12), '  Zapomněl jsem ťuknout  ']);
  const usekA = r.rows?.[0];
  over(usekA?.osoba_id === A && usekA?.rucne_upraveno === true, 'zaměstnanec přidá zapomenutý úsek', r.chyba);
  let z = (await zmeny('usek_id = $1', [usekA?.id]))[0];
  over(z?.akce === 'pridano' && z.kdo === A && z.videno === null && z.duvod === 'Zapomněl jsem ťuknout' && z.nove?.prichod,
    'přidání se zapíše jako nová změna pro správce', JSON.stringify(z));
  r = await jako(A, 'select * from public.dochazka_pridej($1, null, $2)', [await cas(-2, 8), 'Bez odchodu']);
  over(r.chyba?.includes('odchodu'), 'zaměstnanec nepřidá úsek bez odchodu', r.chyba);

  r = await jako(A, 'select * from public.dochazka_uprav($1, $2, $3, $4)', [usekA.id, await cas(-3, 8), await cas(-3, 12.5), 'Odcházel jsem až 12:30']);
  over(r.rows?.[0]?.odchod && !r.chyba, 'zaměstnanec upraví svůj úsek', r.chyba);
  z = (await zmeny("usek_id = $1 and akce = 'upraveno'", [usekA.id]))[0];
  over(z && Date.parse(z.puvodne.odchod) === Date.parse(await cas(-3, 12)) && Date.parse(z.nove.odchod) === Date.parse(await cas(-3, 12.5)),
    'úprava má co bylo před a po', JSON.stringify(z));
  r = await jako(A, 'select * from public.dochazka_uprav($1, $2, null, $3)', [usekA.id, await cas(-3, 8), 'Smazat odchod']);
  over(r.chyba?.includes('odchodu'), 'zaměstnanec odchod nesmaže', r.chyba);
  r = await jako(A, 'select * from public.dochazka_uprav($1, $2, $3, $4)', [usekA.id, await cas(-9, 8), await cas(-9, 12), 'Posunout']);
  over(r.chyba?.includes('7 dní'), 'zaměstnanec nepřesune úsek dál než 7 dní', r.chyba);

  // starší úsek (10 dní) zapíše správce – zaměstnanec ho nevidí a neopraví
  r = await jako(S, 'insert into public.dochazka (osoba_id, den, prichod, odchod) values ($1, $2, $3, $4) returning id', [A, den(-10), await cas(-10, 8), await cas(-10, 12)]);
  const starsi = r.rows?.[0]?.id;
  over(starsi, 'správce přidá starší úsek přímo', r.chyba);
  z = (await zmeny('usek_id = $1', [starsi]))[0];
  over(z?.akce === 'pridano' && z.kdo === S && z.videno, 'správcovo přidání je v záznamu, ale bez upozornění', JSON.stringify(z));
  r = await jako(A, 'select * from public.dochazka_uprav($1, $2, $3, $4)', [starsi, await cas(-10, 8), await cas(-10, 13), 'Oprava']);
  over(r.chyba, 'starší než 7 dní zaměstnanec neopraví', r.chyba);
  r = await jako(A, 'select id, den from public.dochazka');
  over(r.rows?.some((x) => x.id === usekA.id) && !r.rows?.some((x) => x.id === starsi), 'zaměstnanec vidí svoje úseky za 7 dní, starší ne', JSON.stringify(r.rows));

  // cizí úsek ani přidání za někoho jiného
  const usekB = (await db.query('select id, prichod, odchod from public.dochazka where osoba_id = $1 limit 1', [B])).rows[0];
  r = await jako(A, 'select * from public.dochazka_uprav($1, $2, $3, $4)', [usekB.id, usekB.prichod, usekB.odchod, 'Cizí']);
  over(r.chyba?.includes('nenašel'), 'cizí úsek zaměstnanec neopraví', r.chyba);
  r = await jako(A, 'select * from public.dochazka_pridej($1, $2, $3, $4)', [await cas(-2, 8), await cas(-2, 9), 'Za Béďu', B]);
  over(r.rows?.[0]?.osoba_id === A, 'zaměstnanec přidává jen sobě', JSON.stringify(r));
  const zaBedu = r.rows?.[0]?.id;
  r = await jako(A, 'select * from public.dochazka_zmena');
  over(r.rows?.length > 0 && r.rows.every((x) => x.osoba_id === A), 'zaměstnanec vidí jen změny své docházky', JSON.stringify(r));
  r = await jako(A, 'insert into public.dochazka_zmena (usek_id, osoba_id, akce) values ($1, $2, $3)', [usekA.id, A, 'pridano']);
  over(r.chyba, 'do záznamu změn nikdo nezapisuje přímo', r.chyba);
  r = await jako(A, 'update public.dochazka_zmena set duvod = $1', ['přepsáno']);
  over(r.chyba || r.pocet === 0, 'záznam změn nejde přepsat', JSON.stringify(r));

  // vyplacený úsek
  const predVyplatou = (await zmeny()).length;
  await jako(S, 'update public.dochazka set vyplaceno = true where id = $1', [usekA.id]);
  over((await zmeny()).length === predVyplatou, 'vyplacení není změna času');
  r = await jako(A, 'select * from public.dochazka_uprav($1, $2, $3, $4)', [usekA.id, await cas(-3, 8), await cas(-3, 13), 'Ještě oprava']);
  over(r.chyba?.includes('vyplacený'), 'vyplacený úsek zaměstnanec neopraví', r.chyba);
  r = await jako(S, 'select * from public.dochazka_uprav($1, $2, $3, null)', [usekA.id, await cas(-3, 8), await cas(-3, 13)]);
  over(!r.chyba && r.rows?.[0]?.odchod, 'správce opraví i vyplacený úsek bez důvodu', r.chyba);
  // Upravit docházku komukoli (Michal 23. 12. 2026): i starý den, přesun na jiný den, příchod bez odchodu za někoho
  r = await jako(S, 'select * from public.dochazka_pridej($1, null, null, $2)', [await cas(-40, 9), B]);
  const zaB = r.rows?.[0];
  over(!r.chyba && zaB?.osoba_id === B && zaB.odchod === null, 'správce zapíše příchod za někoho jiného i zpětně', r.chyba);
  r = await jako(S, 'select * from public.dochazka where odchod is null order by prichod');
  over(r.rows?.some((x) => x.id === zaB.id), 'správce vidí chybějící odchod bez ohledu na stáří', JSON.stringify(r.rows?.length));
  over((await jako(A, 'select * from public.dochazka where odchod is null and osoba_id <> $1', [A])).rows?.length === 0, 'zaměstnanec cizí chybějící odchody nevidí');
  r = await jako(S, 'select * from public.dochazka_uprav($1, $2, $3, $4)', [zaB.id, await cas(-39, 9), await cas(-39, 15), 'Bylo to o den později']);
  over(!r.chyba && (await db.query("select (den = public.dnes() - 39) as v from public.dochazka where id = $1", [zaB.id])).rows[0].v, 'přesun na jiný den: den se dopočítá z příchodu', r.chyba);
  z = (await zmeny("usek_id = $1 and akce = 'upraveno'", [zaB.id]))[0];
  over(z?.kdo === S && z.osoba_id === B && z.duvod === 'Bylo to o den později' && z.videno, 'přesun je v záznamu změn', JSON.stringify(z));
  over((await jako(A, 'select * from public.dochazka_uprav($1, $2, $3, $4)', [zaB.id, await cas(-1, 9), await cas(-1, 15), 'Cizí úsek'])).chyba, 'zaměstnanec cizí docházku neupraví');
  await jako(S, 'select public.dochazka_smaz($1, null) as v', [zaB.id]);

  // smazání
  r = await jako(A, 'select public.dochazka_smaz($1, null) as v', [zaBedu]);
  over(r.chyba?.includes('proč'), 'smazání bez důvodu se odmítne', r.chyba);
  r = await jako(A, 'select public.dochazka_smaz($1, $2) as v', [zaBedu, 'Ťukl jsem omylem']);
  over(r.rows?.[0]?.v?.ok, 'zaměstnanec smaže omylem přidaný úsek', r.chyba);
  z = (await zmeny("usek_id = $1 and akce = 'smazano'", [zaBedu]))[0];
  over(z?.puvodne?.prichod && z.nove === null && z.duvod === 'Ťukl jsem omylem', 'smazání je v záznamu', JSON.stringify(z));

  // potvrzení správcem
  const nove = await zmeny('videno is null');
  over(nove.length >= 4 && nove.every((x) => x.kdo === A), 'nové změny čekají na správce', JSON.stringify(nove.map((x) => x.akce)));
  r = await jako(A, 'select public.dochazka_zmeny_videno($1) as n', [nove.map((x) => x.id)]);
  over(r.chyba, 'zaměstnanec změny nepotvrdí', r.chyba);
  r = await jako(S, 'select public.dochazka_zmeny_videno($1) as n', [nove.map((x) => x.id)]);
  over(r.rows?.[0]?.n === nove.length && (await zmeny('videno is null')).length === 0, 'správce vezme změny na vědomí', JSON.stringify(r));
  r = await jako(null, 'select public.dochazka_uprav($1, now(), null, null)', [usekA.id]);
  over(r.chyba, 'veřejný klíč docházku neopraví', r.chyba);

  // brigádník si opraví svoje
  r = await jako(BR, 'select * from public.dochazka_pridej($1, $2, $3)', [await cas(-1, 6), await cas(-1, 7), 'Zapomněl jsem PŘÍCHOD']);
  over(r.rows?.[0]?.osoba_id === BR, 'brigádník přidá zapomenutý úsek', r.chyba);
  over((await zmeny('osoba_id = $1', [BR])).length === 1, 'brigádníkova změna je v záznamu');
}

// ---------- Oznámení v telefonu na závady od zákazníků a opravy docházky (019) ----------
{
  const upoz = async (id) => (await db.query('select upozorneni from public.osoba where id = $1', [id])).rows[0].upozorneni;
  // výchozí pro lidi, kteří už v appce jsou (jen poprvé): vrátit značku a pustit znovu
  await db.query("update public.osoba set upozorneni = '{firma}' where id = $1", [A]);
  await db.query("update public.osoba set upozorneni = '{firma,klub}' where id = $1", [S]);
  await db.query("delete from public.nastaveni where klic = 'oznameni_vychozi_019'");
  await db.exec(sql('db/019_oznameni_zavady.sql'));
  over((await upoz(A)).join() === 'firma' && (await upoz(S)).join() === 'dochazka,firma,klub',
    'poprvé: opravy docházky správci, zaměstnancům nic navíc', JSON.stringify([await upoz(A), await upoz(S)]));
  let r = await jako(A, "select public.nastav_moje_upozorneni(array['firma', 'dochazka', 'zavada']) as v");
  over(r.rows?.[0]?.v?.join() === 'firma', 'zaměstnanec si opravy docházky nezapne, závady se nezapínají (chodí všem)', JSON.stringify(r));
  r = await jako(S, "select public.nastav_moje_upozorneni(array['firma', 'klub']) as v");
  await db.exec(sql('db/019_oznameni_zavady.sql'));
  over((await upoz(S)).join() === 'firma,klub', 'druhé spuštění skriptu vypnuté opravy docházky nezapne', JSON.stringify(await upoz(S)));
  r = await jako(S, "select public.nastav_moje_upozorneni(array['zavada', 'dochazka', 'nesmysl', 'firma', 'klub']) as v");
  over(r.rows?.[0]?.v?.join() === 'dochazka,firma,klub', 'správce si opravy docházky zapne', JSON.stringify(r));

  // nový správce opravy docházky zapnuté nemá (chodí jen Michalovi)
  const N2 = '00000000-0000-4000-8000-0000000000a2';
  await db.query('insert into auth.users (id, email) values ($1, $2) on conflict do nothing', [N2, `${N2}@test`]);
  await db.query('insert into public.osoba (id, jmeno, email, role, aktivni) values ($1, $2, $3, $4, true)', [N2, 'Nový správce', `${N2}@test`, 'spravce']);
  over(!(await upoz(N2)).includes('dochazka'), 'nový správce opravy docházky zapnuté nemá', JSON.stringify(await upoz(N2)));
  await db.query('delete from public.osoba where id = $1', [N2]);

  // komu poslat: závadu celému týmu povinně a i mimo směnu, opravu docházky jen správci
  const prijemci2 = async (druh, lide) => {
    const q = await jako(null, `select * from public.oznameni_prijemci($1, $2::uuid[])`, [druh, lide]);
    return q.chyba ? q : Object.fromEntries(q.rows.map((x) => [x.osoba_id, x]));
  };
  await db.query("update public.osoba set upozorneni = '{}' where id = $1", [A]);
  await db.query("update public.osoba set upozorneni = '{zavada,dochazka}' where id = $1", [B]);   // i kdyby si to někdo zapsal
  await db.query("delete from public.smena where osoba_id = $1 and den = (now() at time zone 'Europe/Prague')::date", [A]);
  r = await prijemci2('zavada', [S, A, B, X, BR]);
  over(r[S]?.chce === true && r[A]?.chce === true && r[B]?.chce === true && r[X]?.chce === false && r[BR]?.chce === false,
    'závada od zákazníka: celý tým i bez přepínače, vypnutý člověk ani brigádník ne', JSON.stringify(r));
  over([S, A, B].every((id) => r[id]?.smena === true), 'závada chodí i mimo směnu (i do telefonu „Jen na směně“)', JSON.stringify(r));
  await db.query("update public.osoba set upozorneni = '{firma}' where id = $1", [A]);
  r = await prijemci2('firma', [A]);
  over(r[A]?.chce === true && r[A]?.smena === false, 'nové firmy dál jen na směně (A teď směnu nemá)', JSON.stringify(r));
  r = await prijemci2('dochazka', [S, A, B]);
  over(r[S]?.chce === true && r[A]?.chce === false && r[B]?.chce === false, 'oprava docházky: jen správce', JSON.stringify(r));

  // oprava docházky od zaměstnance odejde webu hotovým textem, správcova ne
  const posledni = async () => (await db.query('select body from net.odeslane order by id desc limit 1')).rows[0]?.body;
  const casD = async (dni, hodiny) => (await db.query(
    "select (((public.dnes() + $1::int)::timestamp + make_interval(mins => $2::int)) at time zone 'Europe/Prague') as t", [dni, Math.round(hodiny * 60)])).rows[0].t.toISOString();
  const predA = (await db.query('select count(*)::int n from net.odeslane')).rows[0].n;
  r = await jako(A, 'select * from public.dochazka_pridej($1, $2, $3)', [await casD(-1, 13), await casD(-1, 14.5), 'Zapomněl jsem ťuknout']);
  const usek = r.rows?.[0];
  let b = await posledni();
  const den1 = (await db.query("select to_char(public.dnes() - 1, 'FMDD. FMMM.') d, extract(dow from public.dnes() - 1)::int w")).rows[0];
  const dny = ['ne', 'po', 'út', 'st', 'čt', 'pá', 'so'];
  over(usek && (await db.query('select count(*)::int n from net.odeslane')).rows[0].n === predA + 1 && b?.table === 'dochazka_zmena' && b?.type === 'INSERT'
    && b.record?.nazev === 'Oprava docházky: Ádám'
    && b.record?.text === `${dny[den1.w]} ${den1.d} · přidaný úsek 13:00 – 14:30 · „Zapomněl jsem ťuknout“`
    && Object.keys(b.record).sort().join() === 'id,nazev,text',
  'oprava docházky jde webu jen jako krátký text pro oznámení', JSON.stringify(b));
  await jako(A, 'select * from public.dochazka_uprav($1, $2, $3, $4)', [usek.id, await casD(-1, 13), await casD(-1, 15), 'Odcházel jsem ve tři']);
  b = await posledni();
  over(b?.record?.text?.includes('· odchod 14:30 → 15:00 · „Odcházel jsem ve tři“'), 'úprava: co bylo a co je', JSON.stringify(b));
  const predS = (await db.query('select count(*)::int n from net.odeslane')).rows[0].n;
  await jako(S, 'select * from public.dochazka_uprav($1, $2, $3, null)', [usek.id, await casD(-1, 12.5), await casD(-1, 15)]);
  over((await db.query('select count(*)::int n from net.odeslane')).rows[0].n === predS, 'správcova oprava se webu neposílá (vidí ji sám)');
  b = (await db.query("select public.dochazka_zmena_text(z) t from public.dochazka_zmena z where z.usek_id = $1 and z.kdo = $2 order by kdy desc limit 1", [usek.id, S])).rows[0]?.t;
  over(b?.endsWith('· příchod 13:00 → 12:30'), 'text i pro změnu příchodu', b);
  await jako(A, 'select public.dochazka_smaz($1, $2)', [usek.id, 'Omyl']);
  b = await posledni();
  over(b?.record?.text?.includes('smazaný úsek 12:30 – 15:00 · „Omyl“'), 'smazání', JSON.stringify(b));
  r = await jako(A, "select public.dochazka_zmena_text(z) from public.dochazka_zmena z limit 1");
  over(r.chyba || !r.rows?.length, 'text pro oznámení nejde skládat z appky', JSON.stringify(r).slice(0, 200));
}


// ---------- Zápisník: úkoly a poznámky, sdílení a připomínky (db/020) ----------
{
  const zapis = async (kdo, z) => jako(kdo, `insert into public.zapisnik (id, osoba_id, text, ukol, viditelnost, komu, pripomenout)
    values ($1, $2, $3, $4, $5, $6, $7)
    on conflict (id) do update set text = excluded.text, ukol = excluded.ukol, viditelnost = excluded.viditelnost,
      komu = excluded.komu, pripomenout = excluded.pripomenout returning *`,
    [z.id, z.osoba_id ?? kdo, z.text, z.ukol ?? true, z.viditelnost ?? 'ja', z.komu ?? [], z.pripomenout ?? null]);
  const vidi = async (kdo) => ((await jako(kdo, 'select id from public.zapisnik')).rows || []).map((x) => x.id);
  const Z1 = 'aaaaaaaa-0000-4000-8000-000000000201';
  const Z2 = 'aaaaaaaa-0000-4000-8000-000000000202';
  const Z3 = 'aaaaaaaa-0000-4000-8000-000000000203';
  const Z4 = 'aaaaaaaa-0000-4000-8000-000000000204';
  let r = await zapis(A, { id: Z1, text: '  Koupit žárovky do boxu 2  ' });
  over(r.rows?.[0]?.text === 'Koupit žárovky do boxu 2' && r.rows[0].osoba_id === A, 'zápisník: vlastní úkol', JSON.stringify(r));
  over((await vidi(A)).includes(Z1) && !(await vidi(B)).includes(Z1) && !(await vidi(S)).includes(Z1), 'soukromý zápis vidí jen autor (ani správce)');
  r = await zapis(A, { id: Z2, osoba_id: B, text: 'Za někoho' });
  over(r.chyba, 'za jiného zapsat nejde', JSON.stringify(r));
  r = await zapis(A, { id: Z2, text: 'Objednat šampon\nOd Kärcheru, 2 kanystry', viditelnost: 'vybrani', komu: [B, A, B] });
  over(r.rows?.[0]?.komu?.join() === B, 'vybraní: bez autora a bez dvojic', JSON.stringify(r.rows));
  over((await vidi(B)).includes(Z2) && !(await vidi(S)).includes(Z2), 'vybranému se ukáže, ostatním ne');
  r = await zapis(A, { id: Z3, text: 'Prázdný výběr', viditelnost: 'vybrani', komu: [A] });
  over(r.rows?.[0]?.viditelnost === 'ja', 'vybraní bez lidí = jen já', JSON.stringify(r.rows));
  r = await zapis(S, { id: Z4, text: 'Porada v pondělí v 8:00', ukol: false, viditelnost: 'vsichni' });
  over(r.rows?.length === 1, 'správce zapíše poznámku pro všechny', JSON.stringify(r));
  over((await vidi(A)).includes(Z4) && (await vidi(B)).includes(Z4) && (await vidi(BR)).includes(Z4), 'pro všechny: i zaměstnanci a brigádník');
  over(!(await vidi(N)).length && (await jako(null, 'select * from public.zapisnik')).chyba, 'nahlížející ani veřejný klíč nic');

  // jen autor upravuje a maže, odškrtnout smí i ti, komu je úkol ukázaný
  r = await jako(B, "update public.zapisnik set text = 'Přepsáno' where id = $1", [Z2]);
  over((await db.query('select text from public.zapisnik where id = $1', [Z2])).rows[0].text.startsWith('Objednat'), 'cizí zápis přepsat nejde', JSON.stringify(r));
  r = await jako(B, 'delete from public.zapisnik where id = $1', [Z2]);
  over((await db.query('select count(*)::int n from public.zapisnik where id = $1', [Z2])).rows[0].n === 1, 'cizí zápis smazat nejde');
  r = await jako(B, 'select public.zapisnik_hotovo($1, true)', [Z2]);
  let z = (await db.query('select hotovo, hotovo_kdo from public.zapisnik where id = $1', [Z2])).rows[0];
  over(!r.chyba && z.hotovo && z.hotovo_kdo === B, 'vybraný úkol odškrtne a ví se kdo', JSON.stringify([r, z]));
  r = await jako(S, 'select public.zapisnik_hotovo($1, false)', [Z2]);
  over(r.chyba, 'kdo úkol nevidí, neodškrtne', JSON.stringify(r));
  r = await jako(A, 'select public.zapisnik_hotovo($1, true)', [Z4]);
  over(r.chyba, 'poznámka se neodškrtává', JSON.stringify(r));
  r = await zapis(A, { id: Z2, text: 'Objednat šampon\nOd Kärcheru, 3 kanystry', viditelnost: 'vybrani', komu: [B] });
  z = (await db.query('select hotovo, hotovo_kdo from public.zapisnik where id = $1', [Z2])).rows[0];
  over(z.hotovo && z.hotovo_kdo === B, 'úprava textu odškrtnutí nezruší', JSON.stringify(z));
  await jako(A, 'select public.zapisnik_hotovo($1, false)', [Z2]);
  over((await db.query('select hotovo from public.zapisnik where id = $1', [Z2])).rows[0].hotovo === null, 'autor úkol zase otevře');

  // připomínky: v čas webu (oznámení do telefonu) všem, kdo zápis vidí; jen jednou; po změně času znovu
  const odeslane = async () => (await db.query("select body from net.odeslane where body->>'table' = 'zapisnik_pripominka' order by id")).rows.map((x) => x.body);
  const pred = (await odeslane()).length;
  await zapis(A, { id: Z1, text: 'Koupit žárovky do boxu 2', pripomenout: new Date(Date.now() - 60e3).toISOString() });
  await zapis(A, { id: Z2, text: 'Objednat šampon\nOd Kärcheru,\n3 kanystry', viditelnost: 'vybrani', komu: [B], pripomenout: new Date(Date.now() - 30e3).toISOString() });
  await zapis(S, { id: Z4, text: 'Porada v pondělí v 8:00', ukol: false, viditelnost: 'vsichni', pripomenout: new Date(Date.now() + 3600e3).toISOString() });
  let n = (await db.query('select public.zapisnik_pripominky() n')).rows[0].n;
  let nove = (await odeslane()).slice(pred);
  const p1 = nove.find((x) => x.record?.id === Z1);
  const p2 = nove.find((x) => x.record?.id === Z2);
  const jmenoA = (await db.query('select jmeno from public.osoba where id = $1', [A])).rows[0].jmeno;
  const otiskZ2 = (await db.query("select to_char(vytvoreno at time zone 'Europe/Prague', 'FMDD. FMMM. FMHH24:MI') t from public.zapisnik where id = $1", [Z2])).rows[0].t;
  over(n === 2 && nove.length === 2 && p1?.record?.osoby?.join() === A && p1.record.nazev === 'Koupit žárovky do boxu 2' && p1.record.text === ''
    && /^[0-9a-f-]{36}@\d+$/.test(p1.record.klic), 'připomínka v čas: jen autorovi', JSON.stringify(nove));
  over(p2?.record?.osoby?.slice().sort().join() === [A, B].sort().join() && p2.record.nazev === 'Objednat šampon'
    && p2.record.text === `Od Kärcheru, · 3 kanystry · ✍️ ${jmenoA} ${otiskZ2}`, 'sdílená: autorovi i vybranému, s textem a otiskem kdo a kdy', JSON.stringify(p2));
  over((await db.query('select public.zapisnik_pripominky() n')).rows[0].n === 0, 'každá připomínka jen jednou');
  await jako(A, "update public.zapisnik set pripomenuto = null where id = $1", [Z1]);
  over((await db.query('select public.zapisnik_pripominky() n')).rows[0].n === 0, 'appka odeslání připomínky nezruší');
  await jako(A, "update public.zapisnik set pripomenout = now() - interval '10 seconds' where id = $1", [Z1]);
  n = (await db.query('select public.zapisnik_pripominky() n')).rows[0].n;
  nove = (await odeslane()).slice(pred);
  over(n === 1 && nove.length === 3 && nove[2].record.klic !== p1.record.klic, 'nový čas = nová připomínka', JSON.stringify(nove.map((x) => x.record.klic)));
  await jako(S, "update public.zapisnik set pripomenout = now() - interval '1 minute' where id = $1", [Z4]);
  await db.query("update public.osoba set aktivni = false where id = $1", [B]);
  n = (await db.query('select public.zapisnik_pripominky() n')).rows[0].n;
  const p4 = (await odeslane()).slice(pred)[3];
  await db.query("update public.osoba set aktivni = true where id = $1", [B]);
  over(n === 1 && p4?.record?.osoby?.includes(S) && p4.record.osoby.includes(A) && !p4.record.osoby.includes(B) && !p4.record.osoby.includes(X)
    && !p4.record.osoby.includes(N), 'pro všechny: jen kdo v myčce pracuje', JSON.stringify(p4));
  // hotový úkol ani stará připomínka (telefon dlouho bez signálu) nepřijde
  await zapis(A, { id: Z3, text: 'Hotové předem', pripomenout: new Date(Date.now() + 60e3).toISOString() });
  await jako(A, 'select public.zapisnik_hotovo($1, true)', [Z3]);
  await db.query("update public.zapisnik set pripomenout = now() - interval '1 minute' where id = $1", [Z3]);
  const Z5 = 'aaaaaaaa-0000-4000-8000-000000000205';
  await zapis(B, { id: Z5, text: 'Stará', pripomenout: new Date(Date.now() - 8 * 3600e3).toISOString() });
  n = (await db.query('select public.zapisnik_pripominky() n')).rows[0].n;
  over(n === 0 && (await db.query('select pripomenuto from public.zapisnik where id = $1', [Z5])).rows[0].pripomenuto,
    'hotový úkol a připomínka starší 6 hodin se neposílají', String(n));
  r = await jako(A, 'select public.zapisnik_pripominky()');
  over(r.chyba, 'plánovač připomínek nejde spustit z appky', JSON.stringify(r));
  r = await jako(A, 'delete from public.zapisnik where id = $1', [Z1]);
  over(r.pocet === 1, 'autor svůj zápis smaže', JSON.stringify(r));
  r = await jako(A, "insert into public.zapisnik (osoba_id, text) values ($1, '   ')", [A]);
  over(r.chyba, 'prázdný zápis nejde', JSON.stringify(r));
}


// ---------- Odložení servisního úkonu (db/022) ----------
{
  const pp = async (plan, misto) => (await db.query('select * from public.plan_posledni where plan_id = $1 and misto_id = $2', [plan, misto])).rows[0];
  const odloz = async (kdo, radek) => jako(kdo, 'insert into public.odklad (plan_id, misto_id, o_dni, o_mth, duvod) values ($1, $2, $3, $4, $5) returning *',
    [radek.plan, radek.misto, radek.dni ?? null, radek.mth ?? null, radek.duvod ?? null]);
  await db.query("delete from public.zaznam where plan_id in ('vys_filtr', 'olej') and 'vys3' = any (mista) or (plan_id = 'olej' and 'box5' = any (mista))");
  let r = await jako(S, "insert into public.zaznam (plan_id, mista, datum) values ('vys_filtr', '{vys3}', public.dnes() - 20) returning id");
  const Z1 = r.rows?.[0]?.id;
  over(Z1 && (await pp('vys_filtr', 'vys3'))?.odlozeno_dni === null, 'bez odkladu: odloženo nic', JSON.stringify(r));
  r = await odloz(A, { plan: 'vys_filtr', misto: 'vys3', dni: 7 });
  over(r.chyba, 'zaměstnanec úkon neodloží', JSON.stringify(r));
  r = await odloz(S, { plan: 'vys_filtr', misto: 'vys3', dni: 7, duvod: '  Filtr je ještě čistý  ' });
  const o1 = r.rows?.[0];
  over(o1?.zaznam_id === Z1 && o1.kdo === S && o1.duvod === 'Filtr je ještě čistý', 'správce odloží: k poslednímu zápisu, podepsaný', JSON.stringify(r));
  await odloz(S, { plan: 'vys_filtr', misto: 'vys3', dni: 3 });
  let p = await pp('vys_filtr', 'vys3');
  over(p.odlozeno_dni === 10 && p.odlozeno_mth === null && p.odklady?.length === 2 && p.odklady[0].duvod === 'Filtr je ještě čistý',
    'odklady se sčítají a jsou vidět i s důvodem', JSON.stringify(p));
  r = await jako(A, "select odlozeno_dni, odklady from public.plan_posledni where plan_id = 'vys_filtr' and misto_id = 'vys3'");
  over(r.rows?.[0]?.odlozeno_dni === 10, 'zaměstnanec odklad vidí', JSON.stringify(r));
  over((await odloz(S, { plan: 'vys_filtr', misto: 'vys3', mth: 100 })).chyba?.includes('na dny'), 'plán na dny se odkládá o dny');
  over((await odloz(S, { plan: 'kloub', misto: 'box1', dni: 5 })).chyba?.includes('podle potřeby'), 'úkon podle potřeby nemá co odložit');
  over((await odloz(S, { plan: 'olej', misto: 'box5', mth: 100 })).chyba?.includes('ještě není žádný zápis'), 'bez zápisu není od čeho odkládat');
  over((await odloz(S, { plan: 'vys_filtr', misto: 'vys3', dni: 0 })).chyba, 'odklad aspoň o den');
  // motohodiny
  await jako(S, "insert into public.zaznam (plan_id, mista, datum, mth) values ('olej', '{box5}', public.dnes() - 10, 1000)");
  r = await odloz(S, { plan: 'olej', misto: 'box5', mth: 150 });
  p = await pp('olej', 'box5');
  over(!r.chyba && p.odlozeno_mth === 150 && p.odlozeno_dni === null, 'plán na motohodiny: odklad o motohodiny', JSON.stringify([r, p]));
  // nový zápis úkonu: odklad přestane platit (zůstane v historii)
  await jako(S, "insert into public.zaznam (plan_id, mista, datum) values ('vys_filtr', '{vys3}', public.dnes())");
  p = await pp('vys_filtr', 'vys3');
  over(p.odlozeno_dni === null && p.odklady === null, 'po dalším zápisu úkonu se počítá zase od nového', JSON.stringify(p));
  over((await db.query('select count(*)::int n from public.odklad where zaznam_id = $1', [Z1])).rows[0].n === 2, 'staré odklady zůstanou v historii');
  // zrušit odklad smí jen správce
  const olej = (await db.query("select id from public.odklad where plan_id = 'olej' and misto_id = 'box5'")).rows[0].id;
  r = await jako(A, 'delete from public.odklad where id = $1', [olej]);
  over(r.pocet === 0, 'zaměstnanec odklad nezruší', JSON.stringify(r));
  r = await jako(S, 'delete from public.odklad where id = $1', [olej]);
  over(r.pocet === 1 && (await pp('olej', 'box5')).odlozeno_mth === null, 'správce odklad zruší', JSON.stringify(r));
  over((await jako(null, 'select * from public.odklad')).chyba, 'veřejný klíč odklady nevidí');
}


// ---------- Tržby: automatické ukládání a Google tabulky obousměrně (db/023) ----------
{
  const historie = async () => (await db.query('select count(*)::int n from public.trzba_historie where rok = 2026 and mesic = 9')).rows[0].n;
  await jako(S, `insert into public.trzba (rok, mesic, vstup) values (2026, 9, '{"bankovky":{"100":"5"},"rozdeleni":{"rucne":"1000"}}')`);
  await db.exec("alter table public.trzba disable trigger trzba_zmena; update public.trzba set zmeneno = now() - interval '1 hour' where rok = 2026 and mesic = 9; alter table public.trzba enable trigger trzba_zmena;");
  const h0 = await historie();
  await jako(S, `update public.trzba set vstup = '{"bankovky":{"100":"5+1"},"rozdeleni":{"rucne":"1000"}}' where rok = 2026 and mesic = 9`);
  await jako(S, `update public.trzba set vstup = '{"bankovky":{"100":"5+1+2"},"rozdeleni":{"rucne":"1000"}}' where rok = 2026 and mesic = 9`);
  await jako(S, `update public.trzba set vstup = '{"bankovky":{"100":"5+1+2+3"},"rozdeleni":{"rucne":"1000"}}' where rok = 2026 and mesic = 9`);
  over(await historie() === h0 + 1, 'rozepsaná výčetka: jedna verze do historie, ne každé uložení', String(await historie() - h0));
  // Google → appka: jen Rozdělení financí (db/025 – výčetka a náklady zůstávají jen v appce)
  const klic = 'tajny-klic-google-0123456789abcdef';
  await jako(S, "insert into public.nastaveni (klic, hodnota) values ('spravce_trzby_google', $1) on conflict (klic) do update set hodnota = excluded.hodnota",
    [JSON.stringify({ url: 'https://script.google.com/macros/s/x/exec', klic })]);
  await jako(S, "update public.trzba set google_odeslano = now() where rok = 2026 and mesic = 9");
  const zGoogle = (k, vstup, rok = 2026, mesic = 9) => jako(null, 'select public.trzba_z_google($1, $2, $3, $4) v', [k, rok, mesic, JSON.stringify(vstup)]);
  const t9 = async () => (await db.query('select vstup, zmenil, google_odeslano, z_google from public.trzba where rok = 2026 and mesic = 9')).rows[0];
  r = await zGoogle('spatny-klic-0000000000000000', { rozdeleni: { zaklad: '7' } });
  over(r.chyba?.includes('Špatný klíč'), 'bez správného klíče nic', JSON.stringify(r));
  r = await zGoogle(klic, { bankovky: { 100: '7' } });
  over(r.chyba?.includes('jen rozdělení') && (await t9()).vstup.bankovky['100'] === '5+1+2+3', 'výčetku z tabulky appka nepřevezme', JSON.stringify(r));
  r = await zGoogle(klic, { rozdeleni: { zaklad: '52000' }, poznamka: 'x' });
  over(r.chyba?.includes('jen rozdělení') && !('poznamka' in (await t9()).vstup), 'ani přibalenou k rozdělení', JSON.stringify(r));
  r = await zGoogle(klic, { rozdeleni: { zaklad: '52000', jine: 'x', odecet: 300 } });
  let t = await t9();
  over(r.rows?.[0]?.v?.zmena === true && t.vstup.rozdeleni.zaklad === '52000' && t.vstup.rozdeleni.rucne === '1000' && !('odecet' in t.vstup.rozdeleni)
    && !('jine' in t.vstup.rozdeleni) && t.vstup.bankovky['100'] === '5+1+2+3' && t.zmenil === null && t.google_odeslano === null && t.z_google === true,
  'z Rozdělení financí tržba minus náklad (jen text, nic navíc), zbytek měsíce zůstane; podepsané jako tabulka', JSON.stringify([r, t]));
  over(await historie() === h0 + 2, 'úprava z Google: předchozí verze appky do historie');
  await jako(S, `update public.trzba set vstup = jsonb_set(vstup, '{terminal}', '"100"') where rok = 2026 and mesic = 9`);
  r = await db.query('select (select z_google from public.trzba where rok = 2026 and mesic = 9) ted, (select z_google from public.trzba_historie where rok = 2026 and mesic = 9 order by nahrazeno desc limit 1) predtim');
  over(r.rows[0].ted === false && r.rows[0].predtim === true, 'změna v appce: značka Google pryč, v historii zůstane u verze z tabulky', JSON.stringify(r.rows));
  r = await zGoogle(klic, { rozdeleni: { zaklad: '52000' } });
  over(r.rows?.[0]?.v?.zmena === false, 'stejné číslo z tabulky nic nemění', JSON.stringify(r));
  r = await zGoogle(klic, { rozdeleni: { odecet: '300' } });
  t = await t9();
  over(t.vstup.rozdeleni.odecet === '300' && t.vstup.rozdeleni.zaklad === '52000', 'odečet ze vzorce 15 %', JSON.stringify(t.vstup.rozdeleni));
  await zGoogle(klic, { rozdeleni: { zaklad: '', odecet: '' } });
  t = await t9();
  over(t.vstup.rozdeleni.zaklad === '' && t.vstup.rozdeleni.odecet === '', 'smazaná buňka = zpátky podle pravidla, bez odečtu', JSON.stringify(t.vstup.rozdeleni));
  r = await zGoogle(klic, { rozdeleni: { zaklad: '52 000 Kč' } });
  over(r.chyba?.includes('celé číslo'), 'rozdělení z tabulky jen jako celé číslo', JSON.stringify(r));
  r = await zGoogle(klic, { rozdeleni: { zaklad: '-1500' } });
  over(r.rows?.[0]?.v?.zmena === true && (await t9()).vstup.rozdeleni.zaklad === '-1500', 'i záporná tržba minus náklad', JSON.stringify(r));
  r = await zGoogle(klic, { rozdeleni: { zaklad: '1' } }, 2026, 13);
  over(r.chyba, 'nesmyslný měsíc se odmítne');
  r = await zGoogle(klic, { rozdeleni: { zaklad: '1'.repeat(3000) } });
  over(r.chyba, 'obří vstup se odmítne');
  r = await zGoogle(klic, { rozdeleni: { zaklad: '1000' } }, 2025, 5);
  over(r.chyba?.includes('ještě není') && !(await db.query('select 1 from public.trzba where rok = 2025 and mesic = 5')).rows.length,
    'měsíc, který v appce není, tabulka nezaloží', JSON.stringify(r));
  over((await db.query("select to_regprocedure('public.naklady_z_google(text,integer,integer,jsonb,jsonb)') f")).rows[0].f === null, 'náklady z tabulky už nejdou (jsou jen v appce)');
  over((await jako(A, 'select public.google_trzby_over($1)', [klic])).chyba, 'ověření klíče nejde volat z appky');
}


// ---------- Robot tržeb: tlačítko v appce a konec měsíce ve 23:30 (db/026) ----------
{
  const behy = async () => (await db.query('select * from public.robot_beh order by spusteno desc, zmeneno desc')).rows;
  const github = async () => (await db.query("select * from net.odeslane where url like 'https://api.github.com/%' order by id")).rows;
  let r = await jako(S, 'select public.stav_robota() v');
  over(r.rows?.[0]?.v?.token === false && r.rows[0].v.behy.length === 0, 'robot: zatím bez tokenu a bez běhů', JSON.stringify(r));
  r = await jako(S, 'select public.spustit_robota() v');
  let b = (await behy())[0];
  over(r.rows?.[0]?.v === b?.id && b.stav === 'chyba' && b.zprava.includes('chybí GitHub token') && !(await github()).length,
    'bez tokenu se robot nespustí, appka ukáže proč', JSON.stringify([r, b]));
  over((await jako(A, 'select public.spustit_robota()')).chyba?.includes('jen správce'), 'zaměstnanec robota nespustí');
  over((await jako(null, 'select public.spustit_robota()')).chyba, 'bez přihlášení robota nikdo nespustí');
  over((await jako(A, "select public.robot_nastav_token('github_pat_" + 'A'.repeat(40) + "')")).chyba?.includes('jen správce'), 'token vkládá jen správce');
  over((await jako(S, "select public.robot_nastav_token('heslo123')")).chyba?.includes('nevypadá jako token'), 'nesmyslný token se odmítne');
  const token = 'github_pat_' + 'Ab1_'.repeat(20);
  await jako(S, 'select public.robot_nastav_token($1)', [` ${token} `]);
  r = await jako(S, 'select public.stav_robota() v');
  over(r.rows?.[0]?.v?.token === true && !JSON.stringify(r).includes(token), 'token uložený v trezoru, appka ho zpátky nedostane', JSON.stringify(r).slice(0, 200));
  over((await jako(T, 'select public.stav_robota() v')).rows?.[0]?.v?.token === true, 'nahlížející do tržeb stav robota vidí');
  over((await jako(T, 'select public.spustit_robota()')).chyba, 'nahlížející robota nespustí');

  r = await jako(S, 'select public.spustit_robota() v');
  const id1 = r.rows?.[0]?.v;
  b = (await behy())[0];
  const g = (await github()).at(-1);
  over(b?.id === id1 && b.stav === 'ceka' && b.duvod === 'rucne' && b.spustil === S && b.pozadavek === Number(g?.id)
    && g?.url === 'https://api.github.com/repos/myckakralupy-coder/mycka-servis/actions/workflows/panel-robot.yml/dispatches'
    && g.body.ref === 'main' && g.body.inputs.beh === id1 && g.body.inputs.duvod === 'rucne'
    && g.headers.Authorization === `Bearer ${token}` && g.headers['User-Agent'] === 'mycka-servis',
  'tlačítko: databáze řekne GitHubu, ať robota spustí (s číslem běhu)', JSON.stringify([b, g]).slice(0, 400));
  over((await jako(S, 'select public.spustit_robota()')).chyba?.includes('už běží'), 'když robot běží, druhý se nespustí');

  // hlášení robota s klíčem bota
  const klic = (await jako(S, 'select public.novy_klic_bota() k')).rows[0].k;
  const odkaz = 'https://github.com/myckakralupy-coder/mycka-servis/actions/runs/123456';
  r = await jako(null, 'select public.robot_stav($1, $2, $3, $4, $5)', [klic, id1, 'bezi', 'Přihlašuji se k panelu…', odkaz]);
  b = (await behy()).find((x) => x.id === id1);
  over(!r.chyba && b.stav === 'bezi' && b.zprava === 'Přihlašuji se k panelu…' && b.odkaz === odkaz, 'robot hlásí, že běží (i s odkazem na GitHub)', JSON.stringify([r, b]));
  over((await jako(null, 'select public.robot_stav($1, $2, $3)', ['mkb_' + '0'.repeat(64), id1, 'hotovo'])).chyba?.includes('Špatný klíč'), 'bez klíče bota nic');
  over((await jako(null, 'select public.robot_stav($1, $2, $3, $4, $5)', [klic, id1, 'bezi', null, 'https://zlo.example/x'])).rows
    && (await behy()).find((x) => x.id === id1).odkaz === odkaz, 'cizí odkaz se nezapíše');
  await jako(null, 'select public.robot_stav($1, $2, $3, $4)', [klic, id1, 'hotovo', 'Zapsáno do Počítadel (přečteno 10 z 10).']);
  over((await behy()).find((x) => x.id === id1).stav === 'hotovo', 'robot hlásí hotovo');
  over((await jako(null, 'select public.robot_stav($1, $2, $3)', [klic, id1, 'chyba'])).chyba?.includes('už skončil'), 'hotový běh už nic nepřepíše');

  // GitHub odmítl (token vypršel) a robot se neozval
  r = await jako(S, 'select public.spustit_robota() v');
  const id2 = r.rows[0].v;
  await db.query('insert into net._http_response (id, status_code) values ($1, 401)', [(await behy()).find((x) => x.id === id2).pozadavek]);
  await jako(S, 'select public.stav_robota()');
  b = (await behy()).find((x) => x.id === id2);
  over(b.stav === 'chyba' && b.zprava.includes('HTTP 401') && b.zprava.includes('token neplatí'), 'GitHub odmítl token: appka řekne proč', JSON.stringify(b));
  await db.query("insert into public.robot_beh (spusteno, duvod, stav, zmeneno) values (now() - interval '11 minutes', 'rucne', 'ceka', now() - interval '11 minutes')");
  await db.query("insert into public.robot_beh (spusteno, duvod, stav, zmeneno) values (now() - interval '1 hour', 'rucne', 'bezi', now() - interval '21 minutes')");
  await jako(S, 'select public.stav_robota()');
  r = (await behy()).filter((x) => x.spusteno < new Date(Date.now() - 5 * 60000));
  over(r.length === 2 && r.every((x) => x.stav === 'chyba'), 'robot, který se neozval, se po čase označí jako chyba', JSON.stringify(r.map((x) => [x.stav, x.zprava])));

  // konec měsíce: ve 23:30 pražského času, ve 23:45 jen když první nedopadl (budoucí data, ať je dorovnání nechá být)
  // pg_cron volá funkci jako vlastník databáze
  const konec = async (ted) => (await db.query('select public.robot_konec_mesice($1::timestamptz) v', [ted])).rows[0].v;
  over(await konec('2027-12-30T23:30:00+01:00') === null, 'konec měsíce: předposlední den nic');
  over(await konec('2027-12-31T22:30:00+01:00') === null, 'konec měsíce: ve 22:30 ještě nic');
  const zima = await konec('2027-12-31T23:30:00+01:00');
  b = (await behy()).find((x) => x.id === zima);
  over(b?.duvod === 'konec_mesice' && b.stav === 'ceka' && (await github()).at(-1).body.inputs.duvod === 'konec_mesice', 'poslední den v zimě ve 23:30: robot se spustí', JSON.stringify(b));
  over(await konec('2027-12-31T23:45:00+01:00') === null, 've 23:45 nic, když první běh běží');
  await db.query("update public.robot_beh set stav = 'chyba' where id = $1", [zima]);
  const znovu = await konec('2027-12-31T23:45:00+01:00');
  over(typeof znovu === 'string' && znovu !== zima, 've 23:45 znovu, když první nedopadl');
  await db.query("update public.robot_beh set stav = 'hotovo' where id = $1", [znovu]);
  over(await konec('2027-12-31T23:59:00+01:00') === null, 'hotovo → už nic');
  const leto = await konec('2027-07-31T23:30:00+02:00');
  over(typeof leto === 'string' && (await behy()).find((x) => x.id === leto)?.duvod === 'konec_mesice', 'v létě ve 23:30 taky (UTC 21:30)');
  over(await konec('2027-08-01T00:30:00+02:00') === null, 'po půlnoci (1. den) už nic');
  over(await konec('2028-02-29T23:30:00+01:00') !== null, 'přestupný únor: 29. je poslední');
  over((await jako(null, 'select public.robot_konec_mesice()')).chyba, 'konec měsíce nejde zavolat zvenku');
  over((await jako(A, 'select * from public.robot_beh')).rows?.length === 0, 'zaměstnanec běhy robota nevidí');
  over((await jako(S, "update public.robot_beh set stav = 'hotovo'")).chyba || (await behy()).some((x) => x.stav !== 'hotovo'), 'běhy robota appka přímo nepřepíše');
}

// ---------- Výplata pro každého a zálohy s datem (027) ----------
{
  await db.exec(sql('db/027_vyplaty_zalohy.sql'));   // jde pustit znovu i po testech výš
  const iso = (x) => (x instanceof Date ? x.toISOString().slice(0, 10) : String(x ?? '').slice(0, 10));
  const vidiOd = iso((await db.query('select public.dochazka_vidi_od() as d')).rows[0].d);
  const [rok, mesic] = dnes.split('-').map(Number);
  const prvniMinulehoMesice = mesic === 1 ? `${rok - 1}-12-01` : `${rok}-${String(mesic - 1).padStart(2, '0')}-01`;
  over(vidiOd === prvniMinulehoMesice, 'svou docházku vidí každý od začátku minulého měsíce', vidiOd);

  // sazba: každý vidí jen svou a nezmění ji
  await db.query("insert into public.osoba_sazba (osoba_id, sazba_kc_h, vyplata) values ($1, 200, 'mesic'), ($2, 150, 'tyden') "
    + 'on conflict (osoba_id) do update set sazba_kc_h = excluded.sazba_kc_h, vyplata = excluded.vyplata', [A, B]);
  let r = await jako(A, 'select osoba_id, sazba_kc_h, vyplata from public.osoba_sazba');
  over(r.rows?.length === 1 && r.rows[0].osoba_id === A && Number(r.rows[0].sazba_kc_h) === 200, 'zaměstnanec vidí jen svou sazbu', JSON.stringify(r));
  r = await jako(A, 'update public.osoba_sazba set sazba_kc_h = 999 where osoba_id = $1', [A]);
  over((r.chyba || r.pocet === 0)
    && Number((await db.query('select sazba_kc_h from public.osoba_sazba where osoba_id = $1', [A])).rows[0].sazba_kc_h) === 200,
  'svou sazbu si zaměstnanec nezmění', JSON.stringify(r));
  over((await jako(N, 'select * from public.osoba_sazba')).rows?.length === 0, 'nahlížející sazby nevidí');
  over((await jako(S, 'select * from public.osoba_sazba')).rows?.length >= 2, 'správce vidí sazby všech');

  // docházka: svoje úseky od začátku minulého měsíce (opravit dál jen 7 dní), cizí ne
  const usekNaDen = async (osoba, d) => (await jako(S, 'insert into public.dochazka (osoba_id, den, prichod, odchod) values ($1, $2::date, '
    + "($2::date + time '08:00') at time zone 'Europe/Prague', ($2::date + time '12:00') at time zone 'Europe/Prague') returning id", [osoba, d])).rows?.[0]?.id;
  const predDen = new Date(`${vidiOd}T12:00:00Z`);
  predDen.setUTCDate(predDen.getUTCDate() - 1);
  const uPrvni = await usekNaDen(A, vidiOd);
  const uPred = await usekNaDen(A, predDen.toISOString().slice(0, 10));
  r = await jako(A, 'select id from public.dochazka where id = any($1)', [[uPrvni, uPred]]);
  over(uPrvni && uPred && r.rows?.length === 1 && r.rows[0].id === uPrvni, 'zaměstnanec vidí svůj úsek od začátku minulého měsíce, starší ne', JSON.stringify(r));
  r = await jako(A, 'select * from public.dochazka_uprav($1, now() - interval \'40 days\', now() - interval \'39 days 20 hours\', $2)', [uPrvni, 'Oprava']);
  over(r.chyba?.includes('7 dní'), 'starší úsek si zaměstnanec pořád neopraví', r.chyba);
  over((await jako(B, 'select id from public.dochazka where id = $1', [uPrvni])).rows?.length === 0, 'cizí docházku zaměstnanec nevidí');
  over((await jako(N, 'select id from public.dochazka')).rows?.length === 0, 'nahlížející docházku nevidí');

  // zálohy: zaměstnanec sobě, nejvýš 7 dní zpátky, podpis doplní databáze
  const zaloha = (uid, osoba, d, castka, poznamka = null) => jako(uid,
    'insert into public.vyplata_zaloha (osoba_id, den, castka, poznamka) values ($1, $2, $3, $4) returning *', [osoba, d, castka, poznamka]);
  r = await zaloha(A, A, dnes, 1500, '  hotově   z pokladny ');
  const zA = r.rows?.[0];
  over(zA?.zapsal === A && zA?.poznamka === 'hotově z pokladny' && zA?.vyplaceno === false && Number(zA?.castka) === 1500,
    'zaměstnanec si zapíše zálohu (podpis a uklizená poznámka)', JSON.stringify(r));
  r = await jako(A, 'insert into public.vyplata_zaloha (osoba_id, den, castka, zapsal, zapsano) values ($1, $2, 100, $3, $4) returning id, zapsal, zapsano',
    [A, dnes, S, '2020-01-01T00:00:00Z']);
  const zPodvrh = r.rows?.[0];
  over(zPodvrh?.zapsal === A && Date.parse(zPodvrh?.zapsano) > Date.now() - 60000, 'podpis zálohy nejde podvrhnout', JSON.stringify(r));
  r = await zaloha(A, B, dnes, 500);
  over(r.chyba?.includes('jen sobě'), 'zálohu si zaměstnanec zapíše jen sobě', r.chyba);
  r = await zaloha(A, A, den(1), 500);
  over(r.chyba?.includes('budoucnosti'), 'datum zálohy ne do budoucna', r.chyba);
  r = await zaloha(A, A, den(-8), 500);
  over(r.chyba?.includes('7 dní'), 'zaměstnanec zálohu nejvýš 7 dní zpátky', r.chyba);
  r = await zaloha(A, A, den(-7), 500);
  over(!r.chyba && r.rows?.length === 1, 'přesně 7 dní zpátky ještě jde', r.chyba);
  r = await zaloha(A, A, dnes, 0);
  over(r.chyba, 'nulová záloha ne', r.chyba);
  r = await jako(A, 'insert into public.vyplata_zaloha (osoba_id, den, castka, vyplaceno) values ($1, $2, 100, true)', [A, dnes]);
  over(r.chyba?.includes('Michal'), 'vyplaceno si zaměstnanec neoznačí', r.chyba);
  r = await jako(B, 'select * from public.vyplata_zaloha');
  over(r.rows && !r.rows.some((z) => z.osoba_id !== B), 'cizí zálohy zaměstnanec nevidí', JSON.stringify(r));
  over((await jako(N, 'select * from public.vyplata_zaloha')).rows?.length === 0, 'nahlížející zálohy nevidí');
  over((await zaloha(N, N, dnes, 100)).chyba, 'nahlížející zálohu nezapíše');
  over((await jako(null, 'select * from public.vyplata_zaloha')).chyba, 'veřejný klíč zálohy nečte');
  r = await zaloha(BR, BR, dnes, 300);
  over(r.rows?.[0]?.zapsal === BR, 'brigádník si zapíše svou zálohu', r.chyba);
  over((await zaloha(BX, BX, dnes, 300)).chyba, 'po konci přístupu zálohu nezapíše');

  // oprava a smazání vlastní zálohy do 24 hodin
  r = await jako(A, 'update public.vyplata_zaloha set castka = 1600, poznamka = $2 where id = $1 returning castka, zmenil, zapsal', [zA?.id, 'oprava']);
  over(Number(r.rows?.[0]?.castka) === 1600 && r.rows[0].zmenil === A && r.rows[0].zapsal === A, 'zaměstnanec opraví svou zálohu', JSON.stringify(r));
  r = await jako(A, 'insert into public.vyplata_zaloha (id, osoba_id, den, castka, poznamka) values ($1, $2, $3, 1700, null) on conflict (id) do update set '
    + 'osoba_id = excluded.osoba_id, den = excluded.den, castka = excluded.castka, poznamka = excluded.poznamka returning castka, zapsal, zapsano', [zA?.id, A, dnes]);
  over(Number(r.rows?.[0]?.castka) === 1700 && r.rows[0].zapsal === A && Date.parse(r.rows[0].zapsano) === Date.parse(zA?.zapsano),
    'oprava přes upsert (jako appka) nechá podpis zápisu', JSON.stringify(r));
  await db.query("update public.vyplata_zaloha set zapsano = now() - interval '25 hours' where id = $1", [zA?.id]);
  r = await jako(A, 'delete from public.vyplata_zaloha where id = $1', [zA?.id]);
  over(r.chyba?.includes('24 hodin'), 'po 24 hodinách zaměstnanec zálohu nesmaže', JSON.stringify(r));
  r = await jako(A, 'update public.vyplata_zaloha set castka = 1 where id = $1', [zA?.id]);
  over(r.chyba?.includes('24 hodin'), '… ani neopraví', JSON.stringify(r));

  // správce: komukoli, i starší, opraví cokoli
  r = await zaloha(S, A, den(-20), 2000, 'převodem');
  const zS = r.rows?.[0];
  over(zS?.zapsal === S && zS?.osoba_id === A, 'správce zapíše zálohu komukoli, i starší', r.chyba);
  r = await jako(A, 'delete from public.vyplata_zaloha where id = $1', [zS?.id]);
  over(!r.chyba && (await db.query('select 1 from public.vyplata_zaloha where id = $1', [zS?.id])).rows.length === 1,
    'zálohu od správce zaměstnanec nesmaže', JSON.stringify(r));
  r = await jako(S, 'update public.vyplata_zaloha set castka = 1800 where id = $1 returning zmenil', [zA?.id]);
  over(r.rows?.[0]?.zmenil === S, 'správce opraví i starší zálohu', JSON.stringify(r));
  over((await zaloha(S, A, den(1), 100)).chyba?.includes('budoucnosti'), 'ani správce zálohu do budoucna');

  // vyplaceno za celé období: jen správce, úseky i zálohy najednou, do záznamu změn nic
  const zmenPred = (await db.query('select count(*)::int n from public.dochazka_zmena')).rows[0].n;
  r = await jako(A, 'select public.vyplata_vyplaceno($1, $2, $3, true) as v', [A, den(-25), dnes]);
  over(r.chyba?.includes('správce'), 'vyplaceno označí jen správce', r.chyba);
  r = await jako(S, 'select public.vyplata_vyplaceno($1, $2, $3, true) as v', [A, den(-60), dnes]);
  over(r.chyba?.includes('nejvýš měsíc'), 'výplatní období nejvýš měsíc', r.chyba);
  r = await jako(S, 'select public.vyplata_vyplaceno($1, $2, $3, true) as v', [A, den(-25), dnes]);
  over(r.rows?.[0]?.v?.useku > 0 && r.rows[0].v.zaloh >= 3, 'správce označí období jako vyplacené (úseky i zálohy)', JSON.stringify(r));
  const nevyplaceno = async (t) => (await db.query(`select count(*)::int n from public.${t} where osoba_id = $1 and den between $2 and $3 and not vyplaceno`, [A, den(-25), dnes])).rows[0].n;
  over(await nevyplaceno('dochazka') === 0 && await nevyplaceno('vyplata_zaloha') === 0, 'všechno v období je vyplacené');
  over((await db.query('select count(*)::int n from public.dochazka_zmena')).rows[0].n === zmenPred, 'vyplacení se do záznamu změn nepíše');
  over((await db.query('select zmenil from public.vyplata_zaloha where id = $1', [zS?.id])).rows[0]?.zmenil === null, 'vyplacení není změna zálohy');
  r = await jako(A, 'delete from public.vyplata_zaloha where id = $1', [zPodvrh?.id]);
  over(r.chyba?.includes('vyplacená'), 'vyplacenou zálohu zaměstnanec nesmaže', JSON.stringify(r));
  r = await jako(S, 'select public.vyplata_vyplaceno($1, $2, $3, false) as v', [A, den(-25), dnes]);
  over(r.rows?.[0]?.v?.useku > 0 && await nevyplaceno('vyplata_zaloha') >= 3, 'vyplacení jde zrušit', JSON.stringify(r));

  // starší verze appky zapíše zálohu k úseku → převede se do záloh
  const usekB = (await db.query('select id, den from public.dochazka where osoba_id = $1 order by prichod desc limit 1', [B])).rows[0];
  r = await jako(S, 'update public.dochazka set zaloha_kc = 700 where id = $1 returning zaloha_kc', [usekB.id]);
  const prevedena = (await db.query('select * from public.vyplata_zaloha where osoba_id = $1 and castka = 700', [B])).rows[0];
  over(r.rows?.[0]?.zaloha_kc === null && iso(prevedena?.den) === iso(usekB.den) && prevedena?.zapsal === S && prevedena?.poznamka === 'zapsáno u docházky',
    'záloha ze starší verze appky se převede', JSON.stringify([r, prevedena]));
  // migrace převede zálohy, které už u úseků jsou (stará data)
  await db.query('alter table public.dochazka disable trigger dochazka_zaloha_prevod');
  await db.query('update public.dochazka set zaloha_kc = 450 where id = $1', [usekB.id]);
  await db.query('alter table public.dochazka enable trigger dochazka_zaloha_prevod');
  await db.exec(sql('db/027_vyplaty_zalohy.sql'));
  over((await db.query('select count(*)::int n from public.dochazka where zaloha_kc is not null')).rows[0].n === 0
    && (await db.query('select count(*)::int n from public.vyplata_zaloha where osoba_id = $1 and castka = 450 and zapsal is null', [B])).rows[0].n === 1,
  'migrace převede zálohy zapsané u docházky');
  await db.exec(sql('db/027_vyplaty_zalohy.sql'));
  over((await db.query('select count(*)::int n from public.vyplata_zaloha where castka = 450')).rows[0].n === 1, 'znovu puštěná migrace zálohy nezdvojí');
}

// ---------- Velín (029): posyp „Není třeba sypat“, druhy karet flotil, A5 po dnech, robot s příkazy ----------
{
  await db.exec(sql('db/029_velin.sql'));   // jde pustit znovu i po testech výš (015 se tam pouštělo znovu)
  const jakoSluzba = async (dotaz, par = []) => {
    try {
      return await db.transaction(async (tx) => { await tx.query('set local role service_role'); return { rows: (await tx.query(dotaz, par)).rows }; });
    } catch (e) { return { chyba: e.message }; }
  };

  // posyp: „Není třeba sypat“ jako třetí druh zápisu
  let r = await jako(A, "insert into public.posyp (druh, duvod, teplota) values ('nesypat', 'mrzne', -2) returning druh, zapsal");
  over(r.rows?.[0]?.druh === 'nesypat' && r.rows[0].zapsal === A, 'posyp: zaměstnanec odklikne „Není třeba sypat“ (podepíše databáze)', JSON.stringify(r));
  r = await jako(A, "insert into public.posyp (druh) values ('nevim')");
  over(r.chyba, 'posyp: jiný druh nejde', JSON.stringify(r));

  // flotily: druh karty (flotila / QR kód / zdarma)
  const druhy = async () => Object.fromEntries((await db.query('select klic, druh, rucne from public.flotila_druhy')).rows.map((x) => [x.klic, [x.druh, x.rucne]]));
  const fakturovane = async () => (await db.query('select array_agg(klic order by klic) a from public.flotila_fakturovane')).rows[0].a || [];
  over((await druhy())['synthos kralupy']?.[0] === 'flotila', 'bez nastavení je firma flotila', JSON.stringify(await druhy()));
  r = await jako(S, "select public.flotily_druh('synthos kralupy', 'zdarma')");
  over(!r.chyba && JSON.stringify((await druhy())['synthos kralupy']) === '["zdarma",true]' && !(await fakturovane()).includes('synthos kralupy'),
    'karty zdarma se nefakturují (a platby se k nim nepárují)', JSON.stringify([r, await fakturovane()]));
  r = await jako(S, "select public.flotily_druh('synthos', 'qr')");
  over(!r.chyba && (await druhy()).synthos?.[0] === 'qr' && (await fakturovane()).includes('synthos'), 'QR kód se fakturuje, jen zvlášť od firem', JSON.stringify(await fakturovane()));
  over((await jako(A, "select public.flotily_druh('synthos', 'flotila')")).chyba?.includes('jen správce'), 'druh mění jen správce');
  over((await jako(S, "select public.flotily_druh('synthos', 'darek')")).chyba?.includes('Neznámý druh'), 'neznámý druh nejde');
  over((await jako(S, "select public.flotily_druh('neexistuje', 'qr')")).chyba?.includes('nenalezena'), 'neznámá firma nejde');
  r = await jako(S, 'select public.flotily_data() v');
  over(r.rows?.[0]?.v?.druhy?.synthos === 'qr' && r.rows[0].v.firmy.some((f) => f.klic === 'synthos kralupy' && f.druh === 'zdarma'),
    'přehled flotil nese druh každé firmy', JSON.stringify(r.rows?.[0]?.v?.druhy));
  await jako(S, "select public.flotily_druh('synthos kralupy', null)");
  over((await druhy())['synthos kralupy']?.[0] === 'flotila', 'null = zase podle skupiny v A5');
  await db.query("insert into public.flotila_karta (osobni, karta, firma, skupina, zdroj) values ('BEN1', 'BEN1', 'Vašek Benefit', 'Benefity', 'import')");
  over((await druhy())['vasek benefit']?.[0] === 'zdarma', 'skupina Benefity v A5 = zdarma');
  over(JSON.stringify((await db.query("select druh from public.flotila_firma where klic in ('jana kralupy', 'petr gabco') order by klic")).rows.map((x) => x.druh)) === '["zamestnanci","qr"]',
    'výchozí druhy: zaměstnanci (od 030 vlastní skupina), soukromé osoby QR kódy');
  await db.query("update public.flotila_firma set druh = null where klic = 'jana kralupy'");
  await db.exec(sql('db/029_velin.sql'));
  over((await db.query("select druh from public.flotila_firma where klic = 'jana kralupy'")).rows[0].druh === null, 'znovu puštěná migrace ruční změnu nepřepíše');

  // karta bez jména v A5: pojmenovat a určit druh
  await db.query("insert into public.flotila_karta (osobni, karta, zdroj) values ('2026427626', '2026427626', 'a5') on conflict do nothing");
  r = await jako(S, "select public.flotily_pojmenuj('2026427626', 'ČENĚK Kralupy', 'zdarma') v");
  over(r.rows?.[0]?.v === 'cenek kralupy' && (await druhy())['cenek kralupy']?.[0] === 'zdarma', 'neznámá karta: jméno a druh', JSON.stringify(r));
  over((await jako(A, "select public.flotily_pojmenuj('2026427626', 'Kdokoli')")).chyba?.includes('jen správce'), 'pojmenovat smí jen správce');
  over((await jako(S, "select public.flotily_pojmenuj('2026427626', '   ')")).chyba?.includes('Napiš jméno'), 'prázdné jméno nejde');

  // A5: výzva, útrata a nově platby po dnech (vysavače kartou)
  await db.exec('delete from net.odeslane');
  await db.query('update public.flotila_stav set pozadano = null');
  await db.query('select public.flotily_pozadej()');
  const vyzva = (await db.query("select body from net.odeslane where url like '%/api/servis/flotily' order by id desc limit 1")).rows[0]?.body?.vyzva;
  const od = (await db.query("select to_char(od, 'YYYY-MM-DD') as d from public.flotila_stav")).rows[0].d;
  await db.query("insert into public.a5_den (den, zarizeni, karta) values ($1::date - 30, 'vys1', 99), ($1::date - 1, 'vys1', 77)", [dnes]);
  const dny = [
    { den: den(-1), zarizeni: 'vys1', karta: 120, osobni: 20, pocet_karta: 6, pocet_osobni: 1 },
    { den: den(-1), zarizeni: 'vys2', karta: 40, osobni: 0, pocet_karta: 2, pocet_osobni: 0 },
    { den: den(-1), zarizeni: 'box3', karta: 300, osobni: 150, pocet_karta: 3, pocet_osobni: 2 },
    { den: den(-2), zarizeni: 'vys1', karta: 60, osobni: 0, pocet_karta: 3, pocet_osobni: 0 },
    { den: den(-1), zarizeni: 'tiskarna', karta: 5 },
    { den: den(3), zarizeni: 'vys1', karta: 999 },
  ];
  r = await jako(null, 'select public.flotily_z_a5($1, $2::jsonb) v', [vyzva, JSON.stringify({ od, osoby: 'ok', karty: [{ osobni: '2026427626', jmeno: null }], utrata: [], dny_od: den(-7), dny })]);
  const a5 = (await db.query('select to_char(den, \'YYYY-MM-DD\') den, zarizeni, karta::float, osobni::float, pocet_karta from public.a5_den order by den, zarizeni')).rows;
  over(r.rows?.[0]?.v?.ok && r.rows[0].v.dnu === 4 && a5.length === 5 && a5.find((x) => x.den === den(-1) && x.zarizeni === 'vys1')?.karta === 120
    && a5.some((x) => x.den === den(-30) && x.karta === 99) && !a5.some((x) => x.karta === 999 || x.karta === 5),
  'platby po dnech: nahradí se dny od „dny_od“, starší zůstanou, cizí zařízení ani budoucnost ne', JSON.stringify([r, a5]));
  over((await db.query("select firma from public.flotila_karta where osobni = '2026427626'")).rows[0].firma === 'ČENĚK Kralupy', 'ruční jméno A5 nepřepíše');
  over((await db.query("select to_char(a5_dny_od, 'YYYY-MM-DD') d from public.flotila_stav")).rows[0].d === den(-7), 'databáze ví, od kdy platby po dnech má');
  over((await jako(A, 'select * from public.a5_den')).rows?.length === 0, 'zaměstnanec platby z A5 nevidí');
  over((await jako(S, 'select * from public.a5_den')).rows?.length === 5 && (await jako(T, 'select * from public.a5_den')).rows?.length === 5, 'správce a náhled tržeb je vidí');
  over((await jako(S, "insert into public.a5_den (den, zarizeni) values (now(), 'vys1')")).chyba, 'platby z A5 appka nezapíše');

  // robot s příkazy
  await db.query("update public.robot_beh set stav = 'chyba' where stav in ('ceka', 'bezi')");
  const github = async () => (await db.query("select * from net.odeslane where url like 'https://api.github.com/%' order by id desc limit 1")).rows[0];
  r = await jako(S, "select public.spustit_robota('motohodiny') v");
  const beh = r.rows?.[0]?.v;
  let b = (await db.query('select * from public.robot_beh where id = $1', [beh])).rows[0];
  over(b?.prikaz === 'motohodiny' && b.duvod === 'rucne' && (await github())?.body?.inputs?.prikaz === 'motohodiny', 'tlačítko Přečíst motohodiny: GitHub dostane příkaz', JSON.stringify([r, b]));
  over((await jako(S, "select public.spustit_robota('snimek')")).chyba?.includes('už běží'), 'dokud robot běží, další příkaz nejde');
  over((await jako(S, "select public.spustit_robota('smazat_vse')")).chyba?.includes('neumí'), 'neznámý příkaz nejde');
  over((await jako(A, "select public.spustit_robota('snimek')")).chyba?.includes('jen správce'), 'zaměstnanec robota nespustí');

  // motohodiny od robota (jen schránka klíčem služby): pravidla jako v appce
  await db.query("delete from public.odecet where misto_id like 'box%' and datum >= $1::date - 3", [dnes]);
  await db.query("insert into public.odecet (misto_id, datum, mth) values ('box1', $1::date - 1, 2550), ('box2', $1::date - 1, 3300), ('box3', $1::date - 1, 3300), ('box5', $1::date - 1, 2500) on conflict (misto_id, datum) do update set mth = excluded.mth", [dnes]);
  await db.query("insert into public.odecet (misto_id, datum, mth, zapsal) values ('box4', $1, 2700, $2) on conflict (misto_id, datum) do update set mth = excluded.mth, zdroj = null", [dnes, A]);
  over((await jako(null, 'select public.robot_motohodiny($1, $2::jsonb, null)', [beh, '{"box1": 2560}'])).chyba, 'veřejný klíč motohodiny nezapíše');
  over((await jako(S, 'select public.robot_motohodiny($1, $2::jsonb, null)', [beh, '{"box1": 2560}'])).chyba, 'ani správce z appky (jen schránka robota)');
  r = await jakoSluzba('select public.robot_motohodiny($1, $2::jsonb, $3) v', [beh, JSON.stringify({ box1: 2560, box2: 3290, box3: 3400, box4: 2710, box5: '2516; drop' }), 'motohodiny/robot-2026-12-05-210500-abc123.jpg']);
  const odecty = Object.fromEntries((await db.query('select misto_id, mth::float, zdroj, fotky, zapsal from public.odecet where datum = $1', [dnes])).rows.map((x) => [x.misto_id, x]));
  over(JSON.stringify(r.rows?.[0]?.v?.ulozeno) === '["box1"]' && odecty.box1?.mth === 2560 && odecty.box1.zdroj === 'robot' && odecty.box1.zapsal === null
    && odecty.box1.fotky[0] === 'motohodiny/robot-2026-12-05-210500-abc123.jpg',
  'robot zapíše jen čísla, která sedí (box 1, s fotkou obrazovky)', JSON.stringify([r, odecty]));
  const pres = r.rows?.[0]?.v?.preskoceno || {};
  over(pres.box2?.includes('nesedí') && pres.box3?.includes('nesedí') && pres.box4 === 'dnes už zapsal člověk' && pres.box5 === 'nesmyslné číslo' && odecty.box4.mth === 2700,
    'menší než minule, víc než 24 h za den, dnešní ruční odečet a nesmysl robot nezapíše', JSON.stringify(pres));
  r = await jakoSluzba('select public.robot_motohodiny($1, $2::jsonb, null) v', [beh, JSON.stringify({ box1: 2561 })]);
  over((await db.query("select mth::float from public.odecet where misto_id = 'box1' and datum = $1", [dnes])).rows[0].mth === 2561, 'svůj dnešní odečet robot přepíše');
  b = (await db.query('select * from public.robot_beh where id = $1', [beh])).rows[0];
  over(b.vysledek?.ulozeno?.[0] === 'box1' && b.obrazky?.[0]?.startsWith('motohodiny/'), 'běh si pamatuje, co zapsal, a fotku', JSON.stringify(b));
  r = await jako(A, 'insert into public.odecet (misto_id, datum, mth) values ($1, $2, $3) on conflict (misto_id, datum) do update set mth = excluded.mth returning zdroj, zapsal', ['box1', dnes, 2562]);
  over(r.rows?.[0]?.zapsal === A, 'robotův odečet člověk přepsat smí', JSON.stringify(r));
  await db.query("update public.robot_beh set stav = 'hotovo' where id = $1", [beh]);
  over((await jakoSluzba('select public.robot_motohodiny($1, $2::jsonb, null)', [beh, '{"box1": 2570}'])).chyba?.includes('už skončil'), 'hotový běh už nic nezapíše');

  // každý večer ve 21:00 (zkouší se v budoucnu, ať dorovnání stavů běhy nechá být)
  const denne = async (ted) => (await db.query('select public.robot_denne($1::timestamptz) v', [ted])).rows[0].v;
  over(await denne('2027-03-10T20:45:00+01:00') === null, 'motohodiny: ve 20:45 ještě ne');
  const v1 = await denne('2027-03-10T21:00:00+01:00');
  b = (await db.query('select * from public.robot_beh where id = $1', [v1])).rows[0];
  over(b?.prikaz === 'motohodiny' && b.duvod === 'denne' && (await github())?.body?.inputs?.prikaz === 'motohodiny', 've 21:00 robot čte motohodiny', JSON.stringify(b));
  over(await denne('2027-03-10T21:15:00+01:00') === null, 'když běží, další čtvrthodinu nic');
  await db.query("update public.robot_beh set stav = 'chyba' where id = $1", [v1]);
  const v2 = await denne('2027-03-10T21:15:00+01:00');
  over(typeof v2 === 'string' && v2 !== v1, 'nevyšlo → ještě jednou');
  await db.query("update public.robot_beh set stav = 'chyba' where id = $1", [v2]);
  over(await denne('2027-03-10T21:30:00+01:00') === null, 'nejvýš dva pokusy za večer');
  over(await denne('2027-03-10T22:00:00+01:00') === null, 'po 22. hodině už ne');
  const leto = await denne('2027-07-10T21:00:00+02:00');
  over(typeof leto === 'string', 'v létě taky ve 21:00 (UTC 19:00)');
  await db.query("update public.robot_beh set stav = 'hotovo' where id = $1", [leto]);
  await db.query("insert into public.nastaveni (klic, hodnota) values ('robot_motohodiny', 'false') on conflict (klic) do update set hodnota = excluded.hodnota");
  over(await denne('2027-07-11T21:00:00+02:00') === null, 'vypnuté v appce → večer nic');
  await db.query("update public.nastaveni set hodnota = 'true' where klic = 'robot_motohodiny'");
  await db.query("insert into public.robot_beh (spusteno, duvod, prikaz, stav) values ('2027-07-12T20:59:00+02:00', 'rucne', 'snimek', 'bezi')");
  over(await denne('2027-07-12T21:00:00+02:00') === null, 'běží jiný příkaz → počká na další čtvrthodinu');
  r = await jako(S, 'select public.stav_robota() v');
  over(r.rows?.[0]?.v?.motohodiny_vecer === true && r.rows[0].v.behy.length === 10 && r.rows[0].v.behy.every((x) => x.prikaz && !('pozadavek' in x)),
    'stav robota: příkazy u běhů a jestli čte motohodiny večer', JSON.stringify(r.rows?.[0]?.v).slice(0, 300));
  const konecMesice = (await db.query("select public.robot_konec_mesice('2027-11-30T23:30:00+01:00') v")).rows[0].v;
  over((await db.query('select prikaz from public.robot_beh where id = $1', [konecMesice])).rows[0]?.prikaz === 'ekonomika', 'konec měsíce dál fotí Ekonomiku');
}

// ---------- Zaměstnanci a mytí zdarma (030): druh „zaměstnanci“, platby z A5 jednotlivě, karty pro galerii ve výzvě ----------
{
  await db.exec(sql('db/030_zamestnanci_zdarma.sql'));   // po znovu puštěné 029 výš
  const druhy = async () => Object.fromEntries((await db.query('select klic, druh from public.flotila_druhy')).rows.map((x) => [x.klic, x.druh]));
  const fakturovane = async () => (await db.query('select array_agg(klic order by klic) a from public.flotila_fakturovane')).rows[0].a || [];
  await db.query(`insert into public.flotila_karta (osobni, karta, firma, spz, skupina, zdroj) values
    ('2026330999', '2026330999', 'JANA Kralupy', 'ŠKODA', 'Firemní flotily fakturované no limit', 'import'),
    ('2026314552', '2026314552', 'MICHAL Kralupy', 'TESLA', 'Firemní flotily fakturované no limit', 'import'),
    ('RADEK1', 'RADEK1', 'Radek Kralupy', null, 'Zaměstnanci', 'a5'),
    ('ERIK1', '2026999001', 'Erik Šrámek', '1', 'Erikova skupina', 'a5')
    on conflict (osobni) do update set firma = excluded.firma, spz = excluded.spz, skupina = excluded.skupina`);
  over((await db.query("select druh from public.flotila_firma where klic = 'michal kralupy'")).rows[0]?.druh === 'zamestnanci',
    'pracovní QR kódy (v 029 „zdarma“) jsou mezi zaměstnanci');
  let r = await jako(S, "select public.flotily_druh('jana kralupy', 'zamestnanci')");
  const d = await druhy();
  over(!r.chyba && d['jana kralupy'] === 'zamestnanci' && d['radek kralupy'] === 'zamestnanci' && d['erik sramek'] === 'zdarma',
    'zaměstnanci ručně i podle skupiny v A5, Erikova skupina = mytí zdarma', JSON.stringify([r, d]));
  over(d['vasek benefit'] === 'flotila' && !(await fakturovane()).includes('vasek benefit'),
    'Benefity nejsou Erikova skupina: karta zůstane nezařazená (nefakturuje se, jako v A5)', JSON.stringify(d['vasek benefit']));
  over(!(await fakturovane()).some((k) => ['jana kralupy', 'michal kralupy', 'erik sramek'].includes(k)), 'zaměstnancům ani mytí zdarma se nefakturuje', JSON.stringify(await fakturovane()));
  over((await jako(S, "select public.flotily_druh('jana kralupy', 'darek')")).chyba?.includes('Neznámý druh'), 'neznámý druh dál nejde');
  await db.query("insert into public.flotila_karta (osobni, karta, zdroj) values ('2026342895', '2026342895', 'a5') on conflict do nothing");
  r = await jako(S, "select public.flotily_pojmenuj('2026342895', 'ČENĚK Kralupy', 'zamestnanci') v");
  over(r.rows?.[0]?.v === 'cenek kralupy' && (await druhy())['cenek kralupy'] === 'zamestnanci', 'neznámou kartu jde rovnou dát mezi zaměstnance', JSON.stringify(r));

  // výzva pro server: karty zaměstnanců a mytí zdarma (galerie fotek z kamer), firmy ne
  await db.exec('delete from net.odeslane');
  await db.query('update public.flotila_stav set pozadano = null');
  await db.query('select public.flotily_pozadej()');
  const vyzva = (await db.query("select body from net.odeslane where url like '%/api/servis/flotily' order by id desc limit 1")).rows[0]?.body?.vyzva;
  r = await jako(null, 'select public.flotily_vyzva($1) v', [vyzva]);
  const sled = r.rows?.[0]?.v?.sledovat || [];
  const jana = sled.find((x) => x.osobni === '2026330999');
  over(r.rows?.[0]?.v?.ok && jana?.skupina === 'zamestnanci' && jana.jmeno === 'JANA Kralupy · ŠKODA' && sled.some((x) => x.osobni === 'ERIK1' && x.skupina === 'zdarma' && x.jmeno === 'Erik Šrámek')
    && sled.some((x) => x.osobni === '2026342895' && x.skupina === 'zamestnanci') && !sled.some((x) => /synthos|benefit/i.test(x.jmeno)),
  'výzva nese karty zaměstnanců a mytí zdarma (jméno, SPZ), firmy ne', JSON.stringify(sled));
  over((await jako(null, 'select public.flotily_vyzva($1) v', ['x'.repeat(64)])).rows?.[0]?.v?.sledovat === undefined, 'cizí výzva karty nedostane');

  // platby jednotlivě: nahradí se od „pouziti_od“, starší zůstanou, zařízení se neztratí
  await db.query("insert into public.a5_pouziti (id, cas, osobni, zarizeni, castka) values (1, now() - interval '200 days', 'ERIK1', 'box1', 100), (2, now() - interval '3 days', 'ERIK1', 'box2', 50), (3, now() - interval '2 days', '2026330999', 'box3', 80)");
  const od = (await db.query("select to_char(od, 'YYYY-MM-DD') as d from public.flotila_stav")).rows[0].d;
  const iso = (dny, h = 10) => { const t = new Date(`${den(dny)}T${String(h).padStart(2, '0')}:15:00Z`); return t.toISOString(); };
  const pouziti = [
    { id: 3, cas: iso(-2), osobni: '2026330999', zarizeni: null, castka: 80 },          // server už zařízení nezná → zůstane box3
    { id: 4, cas: iso(-1, 18), osobni: '2026330999', zarizeni: 'box4', castka: 120 },
    { id: 4, cas: iso(-1, 18), osobni: '2026330999', zarizeni: 'box4', castka: 120 },   // dvakrát stejná
    { id: 5, cas: iso(-1, 19), osobni: 'erik1', zarizeni: 'tiskarna', castka: 40 },      // cizí zařízení → bez zařízení
    { id: 6, cas: 'včera', osobni: 'ERIK1', castka: 40 },                               // nesmyslný čas → nic
    { id: 7, cas: iso(-1, 20), osobni: 'ERIK1', castka: '40; drop' },                   // nesmyslná částka → nic
  ];
  r = await jako(null, 'select public.flotily_z_a5($1, $2::jsonb) v', [vyzva, JSON.stringify({ od, osoby: 'ok', karty: [], utrata: [], pouziti_od: den(-10), pouziti })]);
  const pou = Object.fromEntries((await db.query('select id, osobni, zarizeni, castka::float from public.a5_pouziti order by id')).rows.map((x) => [x.id, x]));
  over(r.rows?.[0]?.v?.ok && r.rows[0].v.pouziti === 3 && pou[1]?.castka === 100 && !pou[2] && pou[3]?.zarizeni === 'box3' && pou[4]?.zarizeni === 'box4' && pou[5]?.zarizeni === null && pou[5]?.osobni === 'ERIK1' && !pou[6] && !pou[7],
    'platby jednotlivě: od „pouziti_od“ se nahradí, starší zůstanou, známé zařízení se neztratí, nesmysly ne', JSON.stringify([r, pou]));
  over((await db.query("select to_char(pouziti_od, 'YYYY-MM-DD') d from public.flotila_stav")).rows[0].d === den(-10), 'databáze ví, od kdy platby jednotlivě má');
  r = await jako(S, 'select public.flotily_data() v');
  over(r.rows?.[0]?.v?.stav?.pouziti_od === den(-10) && r.rows[0].v.druhy['jana kralupy'] === 'zamestnanci', 'přehled flotil ví, od kdy jsou platby jednotlivě', JSON.stringify(r.rows?.[0]?.v?.stav));
  over((await jako(A, 'select * from public.a5_pouziti')).rows?.length === 0, 'zaměstnanec platby jednotlivě nevidí');
  over((await jako(S, 'select * from public.a5_pouziti')).rows?.length === 4 && (await jako(T, 'select * from public.a5_pouziti')).rows?.length === 4, 'správce a náhled tržeb je vidí');
  over((await jako(S, "insert into public.a5_pouziti (id, cas, osobni) values (99, now(), 'X')")).chyba, 'platby jednotlivě appka nezapíše');
  over((await jako(null, 'select public.flotily_z_a5($1, $2::jsonb) v', [vyzva, '{}'])).chyba?.includes('výzva'), 'výzva platí jen jednou');
}

// ---------- Kontrola chyb panelu (031): výsledek od robota, upozornění všem, jen když nikdo není v práci ----------
{
  await db.exec(sql('db/031_kontrola_panelu.sql'));   // po znovu puštěné 029 výš
  await db.exec(sql('db/031_kontrola_panelu.sql'));   // jde pustit znovu
  const jakoSluzba = async (dotaz, par = []) => {
    try {
      return await db.transaction(async (tx) => { await tx.query('set local role service_role'); return { rows: (await tx.query(dotaz, par)).rows }; });
    } catch (e) { return { chyba: e.message }; }
  };
  const beh = async (id) => (await db.query('select * from public.robot_beh where id = $1', [id])).rows[0];
  const github = async () => (await db.query("select * from net.odeslane where url like 'https://api.github.com/%' order by id desc limit 1")).rows[0];
  const webu = async () => (await db.query("select body from net.odeslane where url like '%/api/servis/udalost' order by id")).rows.map((x) => x.body).filter((x) => x.table === 'panel_chyba');
  const aktivni = async () => (await db.query('select * from public.panel_chyba where vyreseno is null order by zjisteno')).rows;
  const novyBeh = async (duvod = 'rucne') => {
    await db.query("update public.robot_beh set stav = 'hotovo' where stav in ('ceka', 'bezi')");
    return (await db.query("select public.robot_spust($1, null, now(), 'kontrola') v", [duvod])).rows[0].v;
  };
  const kontrola = (id, vysledek, fotka = null) => jakoSluzba('select public.robot_kontrola($1, $2::jsonb, $3) v', [id, JSON.stringify(vysledek), fotka]);
  // lidé s opravdovými e-maily: aktivní zaměstnanec dostane e-mail, vypnutý a nahlížející ne
  const P = '00000000-0000-4000-8000-000000000031';
  const P2 = '00000000-0000-4000-8000-000000000032';
  const P3 = '00000000-0000-4000-8000-000000000033';
  for (const [id, jmeno, email, role, aktivni] of [[P, 'Pavel', 'Pavel@Mycka.Test', 'zamestnanec', true], [P2, 'Starý', 'stary@mycka.test', 'zamestnanec', false],
    [P3, 'Olga', 'olga@mycka.test', 'nahled', true]]) {
    await db.query('insert into auth.users (id, email) values ($1, $2) on conflict do nothing', [id, email]);
    await db.query('insert into public.osoba (id, jmeno, email, role, aktivni) values ($1, $2, $3, $4, $5) on conflict do nothing', [id, jmeno, email, role, aktivni]);
  }

  // tlačítko „Zkontrolovat teď“ (jen správce)
  await db.query("update public.robot_beh set stav = 'chyba' where stav in ('ceka', 'bezi')");
  let r = await jako(S, "select public.spustit_robota('kontrola') v");
  const b1 = r.rows?.[0]?.v;
  let b = await beh(b1);
  over(b?.prikaz === 'kontrola' && b.duvod === 'rucne' && (await github())?.body?.inputs?.prikaz === 'kontrola', 'kontrola: tlačítko spustí robota s příkazem kontrola', JSON.stringify([r, b]));
  over((await jako(A, "select public.spustit_robota('kontrola')")).chyba?.includes('jen správce'), 'kontrolu z appky spouští jen správce');

  // výsledek od robota: MOTOVLOD a pole pod WSPMP přeskočit, nesmysl zahodit, nová chyba → panel_chyba a jedna zpráva webu
  const FRWAT = { x: 1226, y: 98, w: 52, h: 20, nazev: 'FRWAT', text: 'LOW' };
  const vysledek = { prehled: true, chyby: [FRWAT, { x: 700, y: 400, w: 110, h: 25, nazev: '', text: 'M0T0VL0D' }, { x: 443, y: 210, w: 109, h: 25, nazev: '', text: '' },
    { x: 10, y: 300, w: 60, h: 20, nazev: 'WSPMP', text: 'ERR' }, { x: 'zlo', y: 1, w: 1, h: 1, text: 'X' }, { x: 5000, y: 1, w: 1, h: 1 }], preskoceno: [{ nazev: 'WSPMP', text: 'MOTOVLOD' }] };
  over((await jako(null, 'select public.robot_kontrola($1, $2::jsonb, null)', [b1, JSON.stringify(vysledek)])).chyba, 'kontrola: veřejný klíč výsledek nezapíše');
  over((await jako(S, 'select public.robot_kontrola($1, $2::jsonb, null)', [b1, JSON.stringify(vysledek)])).chyba, 'kontrola: ani správce z appky (jen schránka robota)');
  await db.exec('delete from net.odeslane');
  r = await kontrola(b1, vysledek, 'panel/chyby/2026-12-05-230712-abc123.jpg');
  let ch = await aktivni();
  let w = await webu();
  over(r.rows?.[0]?.v?.nove === 1 && r.rows[0].v.preskoceno === 4 && ch.length === 1 && ch[0].nazev === 'FRWAT' && ch[0].text === 'LOW' && ch[0].x === 1226
    && ch[0].fotka === 'panel/chyby/2026-12-05-230712-abc123.jpg' && ch[0].beh === b1 && ch[0].oznameno === true,
  'kontrola: nová chyba se zapíše (MOTOVLOD, pole pod WSPMP a nesmysly ne)', JSON.stringify([r, ch]));
  const rec = w[0]?.record || {};
  over(w.length === 1 && rec.id === b1 && JSON.stringify(rec.chyby) === '["FRWAT – LOW"]' && rec.emaily.includes('pavel@mycka.test')
    && !rec.emaily.includes('stary@mycka.test') && !rec.emaily.includes('olga@mycka.test') && rec.odkaz === 'https://myckakralupy-coder.github.io/mycka-servis/',
  'kontrola: webu jde jedna zpráva – chyby, e-maily členů týmu a odkaz do appky', JSON.stringify(w));
  b = await beh(b1);
  over(b.vysledek?.nove === 1 && b.vysledek.chyby.length === 1 && b.obrazky[0] === 'panel/chyby/2026-12-05-230712-abc123.jpg', 'kontrola: běh si pamatuje výsledek a fotku', JSON.stringify(b));
  over((await jako(A, 'select nazev from public.panel_chyba')).rows?.length === 1 && (await jako(S, 'select nazev from public.panel_chyba')).rows?.length === 1,
    'chybu panelu vidí celý tým (zaměstnanec i správce)');
  over((await jako(T, 'select * from public.panel_chyba')).rows?.length === 0 && (await jako(null, 'select * from public.panel_chyba')).chyba,
    'nahlížející bez servisu ani veřejný klíč chyby nevidí');
  const zmena = await jako(S, 'update public.panel_chyba set vyreseno = now()');
  over((zmena.chyba || zmena.pocet === 0) && (await aktivni()).length === 1 && (await jako(A, 'insert into public.panel_chyba (x, y, w, h) values (1, 1, 1, 1)')).chyba,
    'chyby zapisuje jen robot (appka ne)', JSON.stringify(zmena));
  over((await jako(A, "select public.oznameni_prijemci('panel', $1) x", [[S, A, X, P3]])).rows?.length === 4, 'příjemci: funkce běží');
  const prij = Object.fromEntries((await db.query("select * from public.oznameni_prijemci('panel', $1)", [[S, A, X, P3]])).rows.map((x) => [x.osoba_id, [x.chce, x.smena]]));
  over(JSON.stringify([prij[S], prij[A], prij[X], prij[P3]]) === '[[true,true],[true,true],[false,true],[false,true]]',
    'oznámení o chybě panelu: celý tým povinně a i mimo směnu, vypnutý a nahlížející ne', JSON.stringify(prij));

  // stejná chyba znovu → trvá, znovu se nehlásí; zmizí → vyřešeno; do 2 hodin zpátky → svítí, nehlásí se
  await db.exec('delete from net.odeslane');
  const b2 = await novyBeh();
  r = await kontrola(b2, { prehled: true, chyby: [{ ...FRWAT, x: 1227, text: '' }], preskoceno: [] }, 'panel/chyby/2026-12-05-233712-def456.jpg');
  ch = await aktivni();
  over(r.rows?.[0]?.v?.nove === 0 && r.rows[0].v.trvaji === 1 && ch.length === 1 && ch[0].text === 'LOW' && ch[0].beh === b2 && ch[0].fotka.endsWith('def456.jpg') && !(await webu()).length,
    'kontrola: chyba, která na panelu zůstává, se znovu nehlásí (nápis zůstane, fotka nejnovější)', JSON.stringify([r, ch]));
  const b3 = await novyBeh('kontrola');
  r = await kontrola(b3, { prehled: true, chyby: [], preskoceno: [{ text: 'MOTOVLOD' }] });
  over(r.rows?.[0]?.v?.vyreseno === 1 && !(await aktivni()).length, 'kontrola: chyba zmizela z panelu → zmizí i z appky', JSON.stringify(r));
  const b4 = await novyBeh('kontrola');
  r = await kontrola(b4, { prehled: true, chyby: [FRWAT], preskoceno: [] });
  ch = await aktivni();
  over(r.rows?.[0]?.v?.nove === 0 && ch.length === 1 && !(await webu()).length && (await db.query('select count(*)::int n from public.panel_chyba')).rows[0].n === 1,
    'kontrola: blikající chyba (zpátky do 2 hodin) zase svítí, ale znovu se nehlásí', JSON.stringify([r, ch]));
  const b5 = await novyBeh('kontrola');
  r = await kontrola(b5, { prehled: false, proc: 'Panel ukazuje obrazovku, kterou robot nezná.' });
  over(r.rows?.[0]?.v?.prehled === false && (await aktivni()).length === 1 && (await beh(b5)).vysledek?.prehled === false,
    'kontrola: když se robot na přehled nedostal, chyby v appce zůstanou, jak jsou', JSON.stringify(r));
  const b6 = await novyBeh('kontrola');
  r = await kontrola(b6, { prehled: true, chyby: [FRWAT, { x: 300, y: 500, w: 80, h: 20, nazev: 'ROWAT', text: 'LEVEL' }], preskoceno: [] }, '../spravce/x.jpg');
  ch = await aktivni();
  w = await webu();
  over(r.rows?.[0]?.v?.nove === 1 && ch.length === 2 && w.length === 1 && JSON.stringify(w[0].record.chyby) === '["ROWAT – LEVEL"]' && ch.every((x) => !String(x.fotka).includes('..')),
    'kontrola: další nová chyba se ohlásí (jen ona), cizí cesta k fotce se nezapíše', JSON.stringify([r, ch, w]));
  const zk = await novyBeh('zkouska');
  r = await kontrola(zk, { prehled: true, chyby: [{ x: 50, y: 700, w: 60, h: 20, nazev: 'NOVA', text: 'ERR' }], preskoceno: [] });
  over(r.rows?.[0]?.v?.zkouska === true && (await aktivni()).length === 2 && (await webu()).length === 1 && (await beh(zk)).vysledek?.chyby?.length === 1,
    'zkouška: výsledek u běhu, chyby ani upozornění ne', JSON.stringify(r));
  await db.query("update public.robot_beh set stav = 'hotovo' where id = $1", [zk]);
  over((await kontrola(zk, { prehled: true, chyby: [] })).chyba?.includes('už skončil'), 'hotový běh už nic nezapíše');
  await db.query("update public.robot_beh set stav = 'hotovo' where stav in ('ceka', 'bezi')");
  const mth = (await db.query("select public.robot_spust('rucne', null, now(), 'motohodiny') v")).rows[0].v;
  over((await kontrola(mth, { prehled: true, chyby: [] })).chyba?.includes('není'), 'výsledek kontroly k jinému příkazu nejde');

  // stav pro appku: kontrola (zapnutá, poslední, chyby), plánované kontroly mezi běhy nejsou
  r = await jako(S, 'select public.stav_robota() v');
  const k = r.rows?.[0]?.v?.kontrola;
  over(k?.zapnuto === false && k.chyby.length === 2 && k.posledni?.prikaz === 'kontrola' && k.za_den >= 6 && k.nevyslo_za_den === 1 && k.vyresene.length === 0
    && !r.rows[0].v.behy.some((x) => x.prikaz === 'kontrola' && x.duvod !== 'rucne'),
  'stav robota: souhrn kontrol a chyby; plánované kontroly mezi posledními příkazy nejsou', JSON.stringify(k).slice(0, 400));

  // plán: každou půlhodinu, jen když je zapnutá, nikdo není v práci a robot nic nedělá
  await db.query("update public.robot_beh set stav = 'hotovo' where stav in ('ceka', 'bezi')");
  await db.query('delete from public.dochazka where odchod is null');
  const plan = async () => (await db.query('select public.robot_kontrola_plan() v')).rows[0].v;
  over(await plan() === null, 'plán: vypnutá kontrola nic nespustí');
  await db.query("update public.nastaveni set hodnota = 'true' where klic = 'robot_kontrola'");
  await db.query("insert into public.dochazka (osoba_id, den, prichod) values ($1, $2, now() - interval '1 hour')", [P, dnes]);
  over(await plan() === null, 'plán: někdo je v práci (otevřená docházka) → nic');
  await db.query("update public.dochazka set odchod = now() - interval '5 minutes' where osoba_id = $1 and odchod is null", [P]);
  await db.query("insert into public.robot_beh (spusteno, duvod, prikaz, stav) values (now() - interval '15 days', 'kontrola', 'kontrola', 'hotovo'), (now() - interval '15 days', 'rucne', 'kontrola', 'hotovo')");
  const pb = await plan();
  b = await beh(pb);
  const g = await github();
  over(b?.prikaz === 'kontrola' && b.duvod === 'kontrola' && g?.body?.inputs?.prikaz === 'kontrola' && g.body.inputs.duvod === 'kontrola',
    'plán: nikdo v práci → robot kontroluje', JSON.stringify([b, g?.body]));
  over((await db.query("select count(*)::int n from public.robot_beh where spusteno < now() - interval '14 days' and prikaz = 'kontrola'")).rows[0].n === 1,
    'plán: staré plánované kontroly se uklidí (ručně spuštěné zůstanou)');
  over(await plan() === null, 'plán: robot zrovna pracuje → nic');
  await db.query("update public.robot_beh set stav = 'hotovo' where id = $1", [pb]);
  await db.query("insert into public.dochazka (osoba_id, den, prichod) values ($1, $2::date - 1, now() - interval '30 hours')", [P, dnes]);   // den si dopočítá kontrola úseku
  over(typeof await plan() === 'string', 'plán: včerejší zapomenutý odchod kontrolu nezastaví');
  await db.query("update public.robot_beh set stav = 'hotovo' where stav in ('ceka', 'bezi')");
  await db.query("update vault.secrets set name = 'github_robot_token_x' where name = 'github_robot_token'");
  over(await plan() === null, 'plán: bez GitHub tokenu nic (ať se každou půlhodinu nezapisuje chyba)');
  await db.query("update vault.secrets set name = 'github_robot_token' where name = 'github_robot_token_x'");
  over((await jako(A, 'select public.robot_kontrola_plan()')).chyba, 'plán nejde volat z appky');
}

// ---------- Hlídač (032): co se nepovede, oznámení jen správci ----------
{
  await db.exec(sql('db/032_hlidac.sql'));   // po znovu puštěných migracích výš
  await db.exec(sql('db/032_hlidac.sql'));   // jde pustit znovu
  const hlidac = async () => (await db.query('select * from public.hlidac order by vytvoreno, nazev')).rows;
  const doWebu = async (tabulka) => (await db.query("select body from net.odeslane where url like '%/api/servis/udalost' order by id")).rows.map((x) => x.body).filter((b) => b.table === tabulka);
  const kontroluj = async () => (await db.query('select public.hlidac_kontrola() v')).rows[0].v;
  const odted = async () => db.query("update public.hlidac_stav set kontrolovano = now() - interval '1 minute'");
  await db.exec('delete from public.hlidac; delete from net.odeslane; delete from public.web_odeslano;');
  await db.query("update public.robot_beh set stav = 'hotovo' where stav in ('ceka', 'bezi')");
  await db.query("update public.robot_beh set zmeneno = now() - interval '1 day'");   // běhy z testů výš jsou staré
  await db.query("insert into public.ucet_fio (id) values (1) on conflict (id) do nothing");
  await db.query("update public.ucet_fio set pripojeno = null");
  await db.query('update public.flotila_stav set pozadano = null, a5_chyba = null');
  await db.query("update public.zaloha_stav set posledni_pokus = null, chyba = null, disk_chyba = null");
  await odted();
  over(await kontroluj() === 0 && !(await hlidac()).length, 'hlídač: když je všechno v pořádku, nic');

  // ohlásit: zápis a jedna událost pro web; stejný problém v pauze znovu ne
  let r = await db.query("select public.hlidac_ohlas('test:a', 'Něco nevyšlo', 'podrobnosti') v");
  let h = await hlidac();
  over(r.rows[0].v && h.length === 1 && h[0].odeslano === true && (await doWebu('hlidac'))[0]?.record?.nazev === 'Něco nevyšlo',
    'hlídač: problém se zapíše a server webu dostane oznámení', JSON.stringify(h));
  r = await db.query("select public.hlidac_ohlas('test:a', 'Něco nevyšlo znovu') v");
  over(r.rows[0].v === null && (await hlidac()).length === 1, 'hlídač: stejný problém v pauze podruhé ne');
  over((await jako(S, 'select * from public.hlidac')).rows?.length === 1 && (await jako(A, 'select * from public.hlidac')).rows?.length === 0,
    'hlídače vidí jen správce');
  over((await jako(S, "select public.hlidac_ohlas('x', 'y')")).chyba && (await jako(A, 'select public.hlidac_videno()')).chyba,
    'z appky hlídač nic neohlásí a zaměstnanec nic nepotvrdí');
  r = await jako(S, 'select public.hlidac_videno() v');
  over(r.rows?.[0]?.v === 1 && (await hlidac())[0].videno, 'správce hlášení vezme na vědomí');
  const prij = Object.fromEntries((await db.query("select * from public.oznameni_prijemci('hlidac', $1)", [[S, A, X]])).rows.map((x) => [x.osoba_id, [x.chce, x.smena]]));
  over(JSON.stringify([prij[S], prij[A], prij[X]]) === '[[true,true],[false,true],[false,true]]', 'oznámení hlídače: jen správce, vždycky', JSON.stringify(prij));
  const zav = Object.fromEntries((await db.query("select * from public.oznameni_prijemci('panel', $1)", [[S, A]])).rows.map((x) => [x.osoba_id, x.chce]));
  over(zav[S] === true && zav[A] === true, 'chyby panelu dál dostávají všichni');

  // robot: večerní motohodiny, které nevyšly; kontrola panelu až dvakrát po sobě
  await db.exec("delete from public.hlidac; delete from public.robot_beh where prikaz = 'kontrola';");
  await odted();
  await db.query("insert into public.robot_beh (spusteno, duvod, prikaz, stav, zprava, zmeneno) values (now() - interval '5 minutes', 'denne', 'motohodiny', 'chyba', 'Na záložce OPH jsem motohodiny nepřečetl.', now())");
  await db.query("insert into public.robot_beh (spusteno, duvod, prikaz, stav, zprava, zmeneno) values (now() - interval '40 minutes', 'kontrola', 'kontrola', 'hotovo', 'Panel bez chyb.', now() - interval '39 minutes')");
  await db.query("update public.robot_beh set vysledek = '{\"prehled\": true}' where duvod = 'kontrola' and zprava = 'Panel bez chyb.'");
  await db.query("insert into public.robot_beh (spusteno, duvod, prikaz, stav, zprava, zmeneno) values (now() - interval '3 minutes', 'kontrola', 'kontrola', 'chyba', 'Přihlášení do M2Web nevyšlo.', now())");
  over(await kontroluj() === 1, 'hlídač: počet nových hlášení');
  h = await hlidac();
  over(h.length === 1 && h[0].nazev === 'Robot: večerní motohodiny nevyšly' && h[0].text.includes('OPH'), 'večerní motohodiny nevyšly → hlídač; jedna nepovedená kontrola ještě ne', JSON.stringify(h));
  await odted();
  await db.query("insert into public.robot_beh (spusteno, duvod, prikaz, stav, zprava, zmeneno, vysledek) values (now() - interval '1 minute', 'kontrola', 'kontrola', 'chyba', 'Kontrola nevyšla: Panel ukazuje obrazovku, kterou robot nezná.', now(), '{\"prehled\": false}')");
  await kontroluj();
  h = await hlidac();
  over(h.some((x) => x.klic === 'robot:kontrola' && x.nazev === 'Kontrola panelu nevyšla 2× po sobě' && x.text.includes('nehlídají')), 'kontrola panelu nevyšla dvakrát po sobě → hlídač', JSON.stringify(h.map((x) => x.nazev)));
  await odted();
  await db.query("insert into public.robot_beh (spusteno, duvod, prikaz, stav, zprava, zmeneno) values (now() - interval '1 minute', 'kontrola', 'kontrola', 'chyba', 'Zase nic.', now())");
  await kontroluj();
  over((await hlidac()).filter((x) => x.klic === 'robot:kontrola').length === 1, 'potřetí v pauze už ne');
  await db.query("update public.robot_beh set stav = 'hotovo' where stav in ('ceka', 'bezi', 'chyba') and duvod = 'kontrola'");
  await db.query("update public.robot_beh set zmeneno = now() - interval '1 day'");

  // web: událost, kterou server webu nepřijal → hlídač (jednou za hodinu); hlídačovo vlastní oznámení se jen označí
  await db.exec('delete from public.hlidac');
  await odted();
  const poz = (await db.query("select public.web_poslat('INSERT', 'odstavka', '{\"id\": \"o1\"}'::jsonb, null) v")).rows[0].v;
  const poz2 = (await db.query("select public.web_poslat('INSERT', 'zapisnik_pripominka', '{\"id\": \"z1\", \"klic\": \"z1@1\"}'::jsonb, null) v")).rows[0].v;
  over((await db.query('select count(*)::int n from public.web_odeslano where pozadavek in ($1, $2)', [poz, poz2])).rows[0].n === 2, 'web_poslat si zapíše, co poslal');
  await db.query("insert into net._http_response (id, status_code, created) values ($1, 401, now()), ($2, 200, now())", [poz, poz2]);
  await kontroluj();
  h = await hlidac();
  over(h.length === 1 && h[0].klic === 'web' && h[0].text.includes('odstávka') && h[0].text.includes('HTTP 401'), 'událost, kterou web nepřijal → hlídač', JSON.stringify(h));
  const vlastni = (await db.query("select id from public.hlidac where klic = 'web'")).rows[0].id;
  const pozH = (await db.query("select pozadavek from public.web_odeslano where tabulka = 'hlidac' and ref = $1", [vlastni])).rows[0]?.pozadavek;
  await odted();
  await db.query("insert into net._http_response (id, status_code, error_msg, created) values ($1, null, 'Timeout of 5000 ms reached', now())", [pozH]);
  await kontroluj();
  h = await hlidac();
  over(h.length === 1 && h[0].odeslano === false, 'hlídačovo oznámení, které na web nedošlo: jen označené v appce (žádná smyčka)', JSON.stringify(h));

  // Fio, data z A5 a záloha
  await db.exec("delete from public.hlidac; update net._http_response set created = now() - interval '1 day';");
  await odted();
  await db.query("update public.ucet_fio set pripojeno = now() - interval '5 days', chyba = 'Fio odmítlo token', posledni_pokus = now(), posledni_uspech = now() - interval '2 days'");
  await db.query("update public.flotila_stav set pozadano = now() - interval '1 hour', a5_stazeno = now() - interval '25 hours', a5_chyba = null");
  await db.query("update public.zaloha_stav set posledni_pokus = now(), chyba = 'Google Disk neodpověděl', disk_chyba = null, posledni_uspech = now() - interval '3 days'");
  await kontroluj();
  const klice = (await hlidac()).map((x) => x.klic).sort();
  over(JSON.stringify(klice) === '["fio","fio:stare","flotily:nedorazilo","zaloha","zaloha:stare"]', 'Fio, data z A5 a záloha: chyba i dlouho nic → hlídač', JSON.stringify(klice));
  await odted();
  over(await kontroluj() === 0, 'další kontrola totéž znovu neohlásí');
  await db.query('update public.ucet_fio set pripojeno = null');
  await db.query('update public.flotila_stav set pozadano = null');
  await db.query('update public.zaloha_stav set posledni_pokus = null, chyba = null');

  // zkouška z appky: mně (hlídač) a všem (upozornění na chybu panelu, zkouška)
  await db.exec('delete from public.hlidac; delete from net.odeslane;');
  over((await jako(A, "select public.vyzkouset_upozorneni('mne')")).chyba?.includes('jen správce'), 'zkoušku nepošle zaměstnanec');
  r = await jako(S, "select public.vyzkouset_upozorneni('mne') v");
  over(r.rows?.[0]?.v?.ok === true && (await hlidac())[0]?.nazev === 'Zkouška hlídače' && (await doWebu('hlidac')).length === 1, 'zkouška hlídače: oznámení jen správci', JSON.stringify(r));
  r = await jako(S, "select public.vyzkouset_upozorneni('vsem') v");
  const zk = (await doWebu('panel_chyba'))[0]?.record;
  over(r.rows?.[0]?.v?.ok === true && zk?.chyby?.[0]?.startsWith('ZKOUŠKA') && zk.emaily.includes('pavel@mycka.test') && !(await db.query('select 1 from public.panel_chyba where nazev like $1', ['ZKOUŠKA%'])).rows.length,
    'zkouška upozornění všem: událost se zkouškou a e-maily, v appce žádná chyba', JSON.stringify([r, zk]));
  over((await jako(S, "select public.vyzkouset_upozorneni('vsem')")).chyba?.includes('před chvílí'), 'zkouška všem nejvýš jednou za 10 minut');

  // server webu hlásí svůj problém (s klíčem propojení)
  const hlavicka = (await db.query("select decrypted_secret from vault.decrypted_secrets where name = 'web_servis_hlavicka'")).rows[0].decrypted_secret;
  over((await jako(null, "select public.hlidac_z_webu('spatny', 'oznameni:email', 'Upozornění se nedoručilo')")).chyba?.includes('Neplatný'), 'web bez klíče nic nezapíše');
  r = await jako(null, "select public.hlidac_z_webu($1, 'oznameni:email', 'Upozornění se nepodařilo doručit', 'e-mail: Resend 500') v", [hlavicka.replace(/^Bearer /, '')]);
  h = (await hlidac()).find((x) => x.zdroj === 'web');
  over(r.rows?.[0]?.v === true && h?.klic === 'web:oznameni:email' && h.odeslano === true, 'web zapíše svůj problém do seznamu (oznámení posílá sám)', JSON.stringify([r, h]));
  over((await jako(A, 'select public.hlidac_kontrola()')).chyba, 'hlídače nejde spustit z appky');
}

// ---------- Posyp dvakrát denně (033): výzvy po příchodu a před odchodem, Později, připomínky tomu, kdo je v práci ----------
{
  await db.exec(sql('db/033_posyp_dvakrat.sql'));   // po znovu puštěných migracích výš
  await db.exec(sql('db/033_posyp_dvakrat.sql'));   // jde pustit znovu
  const klidPred = (await db.query("select hodnota from public.nastaveni where klic = 'nocni_klid'")).rows[0]?.hodnota ?? null;
  await db.query("insert into public.nastaveni (klic, hodnota) values ('nocni_klid', '{\"od\": \"00:00\", \"do\": \"00:00\"}') on conflict (klic) do update set hodnota = excluded.hodnota");
  await db.exec(`delete from public.posyp_vyzva; delete from public.posyp; delete from net.odeslane;
    delete from public.dochazka where odchod is null; delete from public.smena where den = public.dnes();`);
  const vyzva = async (slot) => (await db.query('select * from public.posyp_vyzva where den = public.dnes() and slot = $1', [slot])).rows[0];
  const pripomen = async () => (await db.query('select public.posyp_pripominky() v')).rows[0].v;
  const doWebu = async () => (await db.query("select body from net.odeslane where url like '%/api/servis/udalost' order by id")).rows.map((x) => x.body).filter((b) => b.table === 'posyp_vyzva');

  let r = await jako(A, 'select public.posyp_dnes() v');
  over(r.rows?.[0]?.v?.ja_v_praci === false && Object.keys(r.rows[0].v.sloty).length === 0, 'posyp: stav dne bez výzev, Áda není v práci', JSON.stringify(r));
  over((await jako(null, 'select public.posyp_dnes()')).chyba, 'posyp: veřejný klíč stav dne nevidí');
  await db.query("insert into public.dochazka (osoba_id, den, prichod) values ($1, public.dnes(), now() - interval '5 minutes')", [A]);
  r = await jako(A, 'select public.posyp_dnes() v');
  over(r.rows?.[0]?.v?.ja_v_praci === true && r.rows[0].v.posledni === true && r.rows[0].v.prvni_prichod, 'posyp: po příchodu je Áda v práci a jediná', JSON.stringify(r));

  r = await jako(A, "select public.posyp_vyzvat('prichod', -2.74, 'Mrzne') v");
  over(r.rows?.[0]?.v?.stav === 'ceka' && Number(r.rows[0].v.teplota) === -2.7 && r.rows[0].v.zalozil === A, 'posyp: výzva po příchodu založená', JSON.stringify(r));
  r = await jako(B, "select public.posyp_vyzvat('prichod', -5) v");
  over(Number(r.rows?.[0]?.v?.teplota) === -2.7 && r.rows[0].v.zalozil === A, 'posyp: druhé založení vrátí tutéž výzvu');
  over((await jako(A, "select public.posyp_vyzvat('obed')")).chyba?.includes('Neznámá'), 'posyp: jiná chvíle než po příchodu / před odchodem nejde');
  over((await jako(N, "select public.posyp_vyzvat('odchod')")).chyba, 'posyp: nahlížející výzvu nezaloží');
  over((await jako(A, "insert into public.posyp_vyzva (den, slot) values (public.dnes(), 'odchod')")).chyba, 'posyp: výzvy přímo do tabulky ne');
  over((await jako(A, 'select * from public.posyp_vyzva')).rows?.length === 1 && (await jako(null, 'select * from public.posyp_vyzva')).chyba,
    'posyp: výzvy vidí tým, veřejný klíč ne');

  // připomínky do telefonu: 10 minut po vzniku, pak po 30 minutách
  over(await pripomen() === 0, 'posyp: hned po vzniku ještě žádné oznámení (stačí hláška v appce)');
  await db.query("update public.posyp_vyzva set vznik = now() - interval '11 minutes'");
  over(await pripomen() === 1, 'posyp: po 10 minutách oznámení');
  let w = (await doWebu())[0]?.record;
  over(w?.nazev === 'Posyp po příchodu' && w.osoby?.length === 1 && w.osoby[0] === A && w.text.includes('−2,7 °C'), 'posyp: oznámení jen tomu, kdo je v práci, s teplotou', JSON.stringify(w));
  over(await pripomen() === 0, 'posyp: další oznámení až za 30 minut');
  await db.query("update public.posyp_vyzva set upozorneno = now() - interval '31 minutes'");
  over(await pripomen() === 1 && (await vyzva('prichod')).upozorneni === 2, 'posyp: po 30 minutách znovu');

  // Později: odloží, po odkladu hned připomene
  r = await jako(B, "select public.posyp_odlozit('prichod', 30) v");
  over(r.rows?.[0]?.v?.odlozil === B && Date.parse(r.rows[0].v.odlozeno_do) > Date.now() + 25 * 60000, 'posyp: Později odloží o 30 minut', JSON.stringify(r));
  await db.query("update public.posyp_vyzva set upozorneno = now() - interval '2 hours'");
  over(await pripomen() === 0, 'posyp: během odkladu nic');
  await db.query("update public.posyp_vyzva set odlozeno_do = now() - interval '1 minute', upozorneno = now() - interval '10 minutes'");
  over(await pripomen() === 1 && (await doWebu()).at(-1)?.record?.nazev === 'Posyp po příchodu (odložený)', 'posyp: po odkladu hned připomenutí');
  over((await jako(A, "select public.posyp_odlozit('odchod')")).chyba?.includes('neplatí'), 'posyp: odložit jde jen čekající výzvu');

  // Posypáno vyřídí výzvu, zrušení omylem ji zase otevře, Není třeba ji vyřídí taky
  r = await jako(A, "insert into public.posyp (druh, duvod, teplota) values ('posyp', 'mrzne', -2.7) returning id");
  const posId = r.rows?.[0]?.id;
  let x = await vyzva('prichod');
  over(x.stav === 'posypano' && x.vyridil === A && x.posyp_id === posId, 'posyp: Posypáno výzvu vyřídí (kdo a kdy)', JSON.stringify(x));
  over(await pripomen() === 0, 'posyp: vyřízená výzva už nepřipomíná');
  await jako(A, 'delete from public.posyp where id = $1', [posId]);
  over((await vyzva('prichod')).stav === 'ceka', 'posyp: zrušené ťuknutí (omyl) výzvu zase otevře');
  await jako(B, "insert into public.posyp (druh, duvod) values ('nesypat', 'mrzne')");
  over((await vyzva('prichod')).stav === 'nesypat', 'posyp: Není třeba sypat výzvu vyřídí');
  await jako(B, "insert into public.posyp (druh, duvod) values ('odhrnuti', 'snezi')");
  r = await jako(A, "select public.posyp_vyzvat('odchod', -3) v");
  over(r.rows?.[0]?.v?.stav === 'nesypat', 'posyp: před odchodem, když se před chvílí kontrolovalo, je výzva hned vyřízená (odhrnutí se nepočítá)', JSON.stringify(r));

  // kdo je v práci: docházka i rozpis směn; bez nikoho v práci nic, včerejší výzvy propadnou
  await db.query("insert into public.smena (osoba_id, den, zacatek, konec) values ($1, public.dnes(), (now() at time zone 'Europe/Prague')::time - interval '1 minute', least((now() at time zone 'Europe/Prague')::time + interval '1 hour', '23:59'::time))", [B]);
  r = await jako(A, 'select public.posyp_dnes() v');
  over(r.rows?.[0]?.v?.v_praci?.length === 2 && r.rows[0].v.posledni === false, 'posyp: v práci je i ten, kdo má podle rozpisu směnu – Áda už není poslední', JSON.stringify(r?.rows?.[0]?.v));
  await db.exec('delete from public.smena where den = public.dnes(); delete from public.dochazka where odchod is null;');
  await db.query("update public.posyp_vyzva set stav = 'ceka', vznik = now() - interval '1 hour', upozorneno = null, odlozeno_do = null where slot = 'prichod'");
  over(await pripomen() === 0, 'posyp: když nikdo není v práci, oznámení nechodí');
  await db.query("insert into public.posyp_vyzva (den, slot) values (public.dnes() - 1, 'odchod')");
  await pripomen();
  over((await db.query("select stav from public.posyp_vyzva where den = public.dnes() - 1")).rows[0].stav === 'propadlo', 'posyp: včerejší nevyřízená výzva propadne');
  over((await jako(A, 'select public.posyp_pripominky()')).chyba, 'posyp: připomínky nejde spustit z appky');

  // noční klid: do telefonu nic
  await db.query("insert into public.dochazka (osoba_id, den, prichod) values ($1, public.dnes(), now() - interval '5 minutes')", [A]);
  await db.query("update public.nastaveni set hodnota = jsonb_build_object('od', to_char((now() at time zone 'Europe/Prague') - interval '1 hour', 'HH24:MI'), 'do', to_char((now() at time zone 'Europe/Prague') + interval '1 hour', 'HH24:MI')) where klic = 'nocni_klid'");
  over(await pripomen() === 0, 'posyp: v nočním klidu do telefonu nic');
  await db.exec('delete from public.dochazka where odchod is null; delete from public.posyp_vyzva;');
  if (klidPred == null) await db.query("delete from public.nastaveni where klic = 'nocni_klid'");
  else await db.query("update public.nastaveni set hodnota = $1 where klic = 'nocni_klid'", [klidPred]);
}

// ---------- AI konektor (034): přístupy, nástroje číst i zapisovat, podpis a značka 🤖, záznam volání ----------
{
  await db.exec(sql('db/034_ai.sql'));   // po znovu puštěných migracích výš
  await db.exec(sql('db/034_ai.sql'));   // jde pustit znovu
  await db.exec('delete from public.ai_zaznam; delete from public.ai_pristup;');
  const ai = async (klic, nastroj, vstup = {}) => (await db.query('select public.ai($1, $2, $3::jsonb) v', [klic, nastroj, JSON.stringify(vstup)])).rows[0].v;

  over((await jako(A, "select public.ai_pristup_novy('Grok')")).chyba?.includes('jen správce'), 'AI: přístup nevytvoří zaměstnanec');
  let r = await jako(S, "select public.ai_pristup_novy('Grok') v");
  const klic = r.rows?.[0]?.v?.klic;
  over(/^mai_[0-9a-f]{64}$/.test(klic || ''), 'AI: správce vytvoří přístup, klíč se ukáže jednou', JSON.stringify(r));
  const ulozeno = (await db.query('select * from public.ai_pristup')).rows[0];
  over(ulozeno.otisk !== klic && ulozeno.otisk.length === 64 && ulozeno.zacatek === klic.slice(0, 10) && ulozeno.vytvoril === S, 'AI: v databázi jen otisk klíče');
  over((await jako(A, 'select * from public.ai_pristup')).rows?.length === 0 && (await jako(S, 'select * from public.ai_pristup')).rows?.length === 1, 'AI: přístupy vidí jen správce');
  over((await jako(S, 'select public.ai($1, $2, $3)', [klic, 'prehled', '{}'])).chyba, 'AI: funkci ai() z appky volat nejde (jen konektor)');

  let v = await ai(klic, '_over');
  over(v.ok && v.pristup === 'Grok' && v.jmenem === 'Správce', 'AI: klíč platí, jedná jménem správce', JSON.stringify(v));
  v = await ai('mai_' + '0'.repeat(64), 'prehled');
  over(v.ok === false && v.pristup === false, 'AI: cizí klíč neprojde');
  v = await ai(klic, 'prehled');
  over(v.ok && 'v_praci' in v.vysledek && 'zavady_a_ukoly' in v.vysledek && 'posyp' in v.vysledek, 'AI: přehled', JSON.stringify(v).slice(0, 300));

  // zápisy: podpis správce, značka 🤖 AI (Grok)
  v = await ai(klic, 'zalozit_ukol', { nazev: 'Box 3 – červená pistole kape', mista: ['Box 3'], urgentni: 'ano', popis: 'Kape u spojky' });
  let u = (await db.query('select * from public.ukol where id = $1', [v.vysledek?.id])).rows[0];
  over(v.ok && u?.zalozil === S && u.mista[0] === 'box3' && u.urgentni && u.popis.includes('🤖 AI (Grok)') && u.druh === 'zavada', 'AI: založí závadu (podpis správce, značka)', JSON.stringify([v, u]));
  v = await ai(klic, 'zmenit_ukol', { id: u.id, stav: 'hotovo', poznamka: 'Vyměněné těsnění' });
  u = (await db.query('select * from public.ukol where id = $1', [u.id])).rows[0];
  over(v.ok && u.stav === 'hotovo' && u.vyresil === S && u.popis.includes('Vyměněné těsnění'), 'AI: vyřeší závadu s poznámkou', JSON.stringify(v));
  over((await ai(klic, 'zalozit_ukol', { nazev: 'x' })).ok === false, 'AI: bez pořádného názvu ne');
  over((await ai(klic, 'zalozit_ukol', { nazev: 'Něco', mista: ['box 9'] })).chyba?.includes('Neznámé místo'), 'AI: neznámé místo odmítne');

  const plan = (await db.query("select id from public.plan where typ = 'dny' and aktivni order by poradi limit 1")).rows[0].id;
  v = await ai(klic, 'zapsat_servis', { plan_id: plan, mista: ['box1'], kdo: 'Áda', poznamka: 'Hotovo' });
  let z = (await db.query('select * from public.zaznam where id = $1', [v.vysledek?.id])).rows[0];
  over(v.ok && z?.provedl === A && z.poznamka.includes('🤖 AI (Grok)'), 'AI: servisní úkon za někoho jiného podepíše on', JSON.stringify(v));
  over((await ai(klic, 'zapsat_servis', { plan_id: 'neni' })).chyba?.includes('Neznámý plán'), 'AI: neznámý plán odmítne');
  over((await ai(klic, 'zapsat_servis', { nazev: 'Úklid', kdo: 'Nikdo' })).chyba?.includes('Lidé:'), 'AI: neznámý člověk – chyba se seznamem lidí');

  const mth = Number((await db.query("select coalesce(max(mth), 1000) m from public.odecet where misto_id = 'box2'")).rows[0].m);
  await db.query("delete from public.odecet where misto_id = 'box2' and datum = public.dnes()");
  const predtim = Number((await db.query("select coalesce(max(mth), 1000) m from public.odecet where misto_id = 'box2'")).rows[0].m);
  v = await ai(klic, 'zapsat_motohodiny', { box: 'Box 2', mth: String(predtim + 3).replace('.', ',') });
  over(v.ok && v.vysledek?.mth === predtim + 3, 'AI: motohodiny (i s čárkou)', JSON.stringify([v, mth]));
  over((await ai(klic, 'zapsat_motohodiny', { box: 'box2', mth: predtim - 50 })).ok === false, 'AI: menší motohodiny než minule odmítne databáze');
  over((await ai(klic, 'zapsat_motohodiny', { box: 'vys1', mth: 5 })).chyba?.includes('jen u boxů'), 'AI: motohodiny jen u boxů');

  v = await ai(klic, 'zapisnik_pridat', { text: 'Koupit sůl na posyp', pripomenout: `${den(1)}T08:00` });
  z = (await db.query('select * from public.zapisnik where id = $1', [v.vysledek?.id])).rows[0];
  over(v.ok && z?.osoba_id === S && z.text.startsWith('🤖') && z.viditelnost === 'vsichni'
    && new Date(z.pripomenout).toISOString() === new Date(`${den(1)}T07:00:00Z`).toISOString(), 'AI: zápisník s připomínkou (pražský čas)', JSON.stringify([v, z?.pripomenout]));
  v = await ai(klic, 'pridat_nakup', { co: 'Sůl na posyp', kolik: '5 pytlů', kategorie: 'drogerie' });
  over(v.ok && v.vysledek?.stav === 'k_nakupu', 'AI: nákupní seznam');

  // docházka: doplnit a opravit, do záznamu změn s důvodem a značkou
  v = await ai(klic, 'dochazka_pridat', { osoba: 'adam', den: den(-2), od: '08:00', do: '12:00', duvod: 'Zapomněla ťuknout' });
  const usek = v.vysledek?.id;
  let zm = (await db.query('select * from public.dochazka_zmena where usek_id = $1', [usek])).rows;
  over(v.ok && v.vysledek.od === '08:00' && zm.length === 1 && zm[0].kdo === S && zm[0].duvod.includes('🤖 AI (Grok)'), 'AI: doplní docházku, zapíše se do záznamu změn', JSON.stringify([v, zm]));
  v = await ai(klic, 'dochazka_upravit', { id: usek, do: '12:30', duvod: 'Odcházela později' });
  over(v.ok && v.vysledek.do === '12:30' && (await db.query('select count(*)::int n from public.dochazka_zmena where usek_id = $1', [usek])).rows[0].n === 2, 'AI: opraví úsek');
  over((await ai(klic, 'dochazka_pridat', { osoba: 'Áda', od: '08:00', do: '09:00', duvod: 'x' })).chyba?.includes('důvod'), 'AI: docházka jen s důvodem');
  v = await ai(klic, 'dochazka', { osoba: 'Ádám', od: den(-3) });
  over(v.ok && v.vysledek.lide.length === 1 && v.vysledek.lide[0].kdo === 'Ádám' && v.vysledek.lide[0].useky.some((x) => x.id === usek), 'AI: čte docházku člověka', JSON.stringify(v).slice(0, 300));

  // rutina, posyp, ostatní čtení
  v = await ai(klic, 'rutina_odskrtnout', { zapisy: [{ polozka: 'qr' }, { polozka: 'olej', misto: 'box1' }, { polozka: 'tepla', hodnota: '35', problem: 'Málo teplá' }] });
  const rz = (await db.query("select * from public.rutina_zapis where den = public.dnes() and polozka_id in ('qr', 'olej', 'tepla') order by polozka_id")).rows;
  over(v.ok && v.vysledek.zapsano === 3 && rz.every((x) => x.zapsal === S) && rz.find((x) => x.polozka_id === 'tepla')?.vysledek === 'problem' && rz.find((x) => x.polozka_id === 'tepla').poznamka.startsWith('35 °C Málo teplá 🤖'), 'AI: odškrtne rutinu (i problém)', JSON.stringify(v));
  over((await ai(klic, 'rutina_odskrtnout', { zapisy: [{ polozka: 'olej' }] })).chyba?.includes('každý box'), 'AI: položku pro každý box bez místa odmítne');
  v = await ai(klic, 'posyp_zapsat', { druh: 'nesypat' });
  over(v.ok && (await db.query("select zapsal from public.posyp where druh = 'nesypat' order by zapsano desc limit 1")).rows[0].zapsal === S, 'AI: posyp (není třeba sypat)');
  for (const n of ['ukoly', 'servis', 'motohodiny', 'rutina', 'zapisnik', 'nakupy', 'sklad', 'kontakty', 'navody', 'trzby', 'lide', 'panel']) {
    const x = await ai(klic, n);
    over(x.ok, `AI: čtení ${n}`, JSON.stringify(x).slice(0, 200));
  }
  await db.query("insert into public.naklad (rok, mesic, druh, castka) values (2026, 1, 'voda', '100+50,5+x')").catch(() => {});
  v = await ai(klic, 'trzby', { rok: 2026 });
  over(v.ok && !JSON.stringify(v.vysledek.naklady).includes('"kc":null') || v.vysledek.naklady.length === 0, 'AI: tržby – náklady se sečtou (i s čárkou)', JSON.stringify(v.vysledek?.naklady).slice(0, 200));
  v = await ai(klic, 'panel');
  over(v.ok && !('token' in v.vysledek) && v.vysledek.poznamka.includes('MOTOVLOD'), 'AI: panel bez tokenu robota', JSON.stringify(v).slice(0, 200));
  over((await ai(klic, 'robot', { prikaz: 'ekonomika' })).chyba?.includes('jen na snimek'), 'AI: robota jen na snímek nebo kontrolu');
  over((await ai(klic, 'smazat_vse')).chyba?.includes('Neznámý nástroj'), 'AI: neznámý nástroj (mazání žádné není)');

  // záznam volání, přehled přístupů, limit, zrušení
  const zaznam = (await db.query('select * from public.ai_zaznam order by id')).rows;
  over(zaznam.length > 20 && zaznam.some((x) => !x.ok && x.nastroj === 'smazat_vse') && zaznam.every((x) => x.nastroj !== '_over'), 'AI: každé volání v záznamu (i chyby)');
  r = await jako(S, 'select public.ai_pristupy() v');
  over(r.rows?.[0]?.v?.pristupy?.[0]?.pouziti > 20 && r.rows[0].v.zaznam.length > 0 && !JSON.stringify(r.rows[0].v).includes(klic), 'AI: správce vidí přístupy a záznam, klíč ne');
  over((await jako(A, 'select public.ai_pristupy()')).chyba, 'AI: zaměstnanec přístupy nevidí');
  await db.query("insert into public.ai_zaznam (pristup_id, nastroj, ok) select id, 'prehled', true from public.ai_pristup, generate_series(1, 60)");
  over((await ai(klic, 'prehled')).chyba?.includes('Moc dotazů'), 'AI: nejvýš 60 volání za minutu');
  await db.query("update public.ai_zaznam set kdy = now() - interval '2 minutes'");
  r = await jako(S, 'select public.ai_pristup_zrusit(id) v from public.ai_pristup');
  over(r.rows?.[0]?.v === true && (await ai(klic, 'prehled')).pristup === false, 'AI: zrušený přístup neplatí');
}

// ---------- Galerie panelu a interval kontroly (035): fotka přehledu při každé kontrole, záložky, úklid po 40 ----------
{
  await db.exec(sql('db/035_galerie_panelu.sql'));   // po znovu puštěných migracích výš
  await db.exec(sql('db/035_galerie_panelu.sql'));   // jde pustit znovu
  const jakoSluzba = async (dotaz, par = []) => {
    try {
      return await db.transaction(async (tx) => { await tx.query('set local role service_role'); return { rows: (await tx.query(dotaz, par)).rows }; });
    } catch (e) { return { chyba: e.message }; }
  };
  const hotovo = () => db.query("update public.robot_beh set stav = 'hotovo' where stav in ('ceka', 'bezi')");
  const nastav = (klic, hodnota) => db.query('insert into public.nastaveni (klic, hodnota) values ($1, $2::jsonb) on conflict (klic) do update set hodnota = excluded.hodnota', [klic, hodnota]);
  await hotovo();
  await db.exec('delete from public.panel_chyba; delete from public.robot_beh; delete from public.dochazka where odchod is null;');

  // interval kontroly: povolené hodnoty, jinak 30 min
  const interval = async () => (await db.query('select public.robot_kontrola_interval() v')).rows[0].v;
  over(await interval() === 30, 'interval kontroly: výchozí 30 min');
  await nastav('robot_kontrola_interval', '15');
  over(await interval() === 15, 'interval kontroly: 15 min');
  await nastav('robot_kontrola_interval', '7');
  over(await interval() === 30, 'interval kontroly: nepovolená hodnota → 30 min');
  await nastav('robot_kontrola_interval', '"nesmysl"');
  over(await interval() === 30, 'interval kontroly: nesmysl → 30 min');

  // plán v mřížce od 0:07
  await nastav('robot_kontrola', 'true');
  await nastav('robot_kontrola_interval', '30');
  const den2 = (await db.query("select (public.dnes() - 2)::text d")).rows[0].d;   // předevčírem: docházka ani běhy z testů výš nepřekáží
  const planV = async (kdy) => (await db.query("select public.robot_kontrola_plan(($1::timestamp at time zone 'Europe/Prague')) v", [kdy])).rows[0].v;
  over(await planV(`${den2} 10:12`) === null, 'plán: mimo mřížku (30 min → 7. a 37. minuta) nic');
  const k1 = await planV(`${den2} 10:07`);
  over(typeof k1 === 'string', 'plán: v 10:07 kontrola začne');
  await hotovo();
  over(await planV(`${den2} 10:09`) === null, 'plán: ve stejném okénku podruhé ne');
  await nastav('robot_kontrola_interval', '15');
  over(await planV(`${den2} 10:17`) === null && typeof await planV(`${den2} 10:22`) === 'string', 'plán: 15 min → 7., 22., 37., 52. minuta');
  await hotovo();
  over(await planV(`${den2} 20:52`) === null, 'plán: kolem večerních motohodin (20:50–21:30) ne');
  await nastav('robot_motohodiny', 'false');
  over(typeof await planV(`${den2} 20:52`) === 'string', 'plán: večerní motohodiny vypnuté → kontrola smí');
  await hotovo();
  await nastav('robot_motohodiny', 'true');
  over(await planV('2026-11-30 23:22') === null, 'plán: poslední den v měsíci po 23:20 ne (Ekonomika)');
  over(typeof await planV('2026-11-29 23:22') === 'string', 'plán: jiný den v 23:22 ano');
  await hotovo();
  await db.query("insert into public.robot_beh (spusteno, duvod, prikaz, stav, obrazky) values (now() - interval '20 days', 'kontrola', 'kontrola', 'hotovo', '{}'), (now() - interval '20 days', 'kontrola', 'kontrola', 'hotovo', '{spravce/panel/system/stara.jpg}')");
  await planV(`${den2} 11:07`);
  await hotovo();
  // „Staré“ jako v úklidu: o 14 dní starší než plánovaná kontrola, ne než dnešek – jinak se po čase započítá i kontrola
  // z pevného data výš (29. 11. 23:22, test Ekonomiky) a test od 14. 12. padal.
  over((await db.query("select count(*)::int n from public.robot_beh where spusteno < ($1::timestamp at time zone 'Europe/Prague') - interval '14 days'",
    [`${den2} 11:07`])).rows[0].n === 1,
    'plán: staré kontroly bez fotky se uklidí, s fotkou počká na úklid galerie');
  await db.exec("delete from public.robot_beh");

  // výsledek kontroly: fotka přehledu i bez chyby
  const kontrolaBeh = async () => { await hotovo(); return (await db.query("select public.robot_spust('kontrola', null, now(), 'kontrola') v")).rows[0].v; };
  const beh = async (id) => (await db.query('select * from public.robot_beh where id = $1', [id])).rows[0];
  let kb = await kontrolaBeh();
  let r = await jakoSluzba('select public.robot_kontrola($1, $2::jsonb, $3) v', [kb, JSON.stringify({ prehled: true, chyby: [] }), 'spravce/panel/system/2026-12-07-100700-abc123.jpg']);
  over(r.rows?.[0]?.v?.prehled === true && (await beh(kb)).obrazky[0] === 'spravce/panel/system/2026-12-07-100700-abc123.jpg',
    'kontrola bez chyby: fotka přehledu je u běhu', JSON.stringify(r));
  kb = await kontrolaBeh();
  await jakoSluzba('select public.robot_kontrola($1, $2::jsonb, $3) v', [kb, JSON.stringify({ prehled: true, chyby: [{ x: 600, y: 300, w: 80, h: 30, nazev: 'FRWAT', text: 'LOW' }] }), 'panel/chyby/2026-12-07-103700-def456.jpg']);
  const ch = (await db.query('select * from public.panel_chyba where vyreseno is null')).rows;
  over(ch.length === 1 && ch[0].fotka === 'panel/chyby/2026-12-07-103700-def456.jpg' && (await beh(kb)).obrazky[0] === ch[0].fotka,
    'kontrola s chybou: fotka u chyby i u běhu');
  kb = await kontrolaBeh();
  await jakoSluzba('select public.robot_kontrola($1, $2::jsonb, $3) v', [kb, JSON.stringify({ prehled: true, chyby: [] }), 'motohodiny/cizi.jpg']);
  over((await beh(kb)).obrazky.length === 0, 'kontrola: fotka z jiné složky se nepřijme');
  await db.query("update public.robot_beh set spusteno = now() + interval '1 minute' where id = $1", [kb]);   // nejnovější, ale bez fotky

  // stav robota: interval a nejnovější fotka přehledu (snímek i kontrola)
  r = await jako(S, 'select public.stav_robota() v');
  const st = r.rows?.[0]?.v;
  over(st?.kontrola?.interval === 15 && st?.prehled_foto?.prikaz === 'kontrola' && st.prehled_foto.obrazky[0] === 'panel/chyby/2026-12-07-103700-def456.jpg',
    'stav robota: interval kontroly a nejnovější fotka přehledu', JSON.stringify(st?.prehled_foto));

  // galerie: Systém po stránkách, nejnovější první
  await db.query(`insert into public.robot_beh (spusteno, duvod, prikaz, stav, obrazky)
    select now() - make_interval(mins => i * 30), case when i % 10 = 0 then 'rucne' else 'kontrola' end, case when i % 10 = 0 then 'snimek' else 'kontrola' end, 'hotovo',
           array[case when i % 10 = 0 then 'spravce/panel/snimek/s' else 'spravce/panel/system/k' end || lpad(i::text, 3, '0') || '.jpg']
      from generate_series(1, 45) i`);
  await db.query("insert into public.robot_beh (spusteno, duvod, prikaz, stav, obrazky) values (now() - interval '5 minutes', 'rucne', 'snimek', 'chyba', '{spravce/panel/robot/diag.jpg}')");
  r = await jako(S, "select public.galerie_panelu('system') v");
  let g = r.rows?.[0]?.v;
  over(g?.polozky?.length === 40 && g.dalsi === true && g.drzi === 40 && g.polozky[0].obrazky[0] === 'panel/chyby/2026-12-07-103700-def456.jpg'
    && g.polozky.some((x) => x.prikaz === 'snimek') && !g.polozky.some((x) => x.obrazky.some((c) => c.includes('diag'))),
  'galerie Systém: 40 nejnovějších (snímky i kontroly, bez nepovedených), další stránka existuje', JSON.stringify(g?.polozky?.slice(0, 2)));
  r = await jako(S, "select public.galerie_panelu('system', $1::timestamptz) v", [g.polozky[39].cas]);
  over(r.rows?.[0]?.v?.polozky?.length === 7 && r.rows[0].v.dalsi === false, 'galerie Systém: druhá stránka', JSON.stringify(r).slice(0, 200));

  // galerie: Motohodiny (robot, s hodnotami)
  await db.query(`insert into public.robot_beh (spusteno, duvod, prikaz, stav, obrazky, vysledek)
    select now() - make_interval(days => i), 'denne', 'motohodiny', 'hotovo', array['motohodiny/robot-m' || lpad(i::text, 3, '0') || '.jpg'],
           jsonb_build_object('hodnoty', jsonb_build_object('box1', 2500 + i), 'ulozeno', '["box1"]'::jsonb)
      from generate_series(1, 42) i`);
  await db.query(`insert into public.odecet (misto_id, datum, mth, fotky, zdroj)
    select 'box5', date '2020-01-01' + i, 100 + i, array['motohodiny/robot-m' || lpad(i::text, 3, '0') || '.jpg', 'motohodiny/telefon-' || i || '.jpg'], 'robot'
      from generate_series(1, 42) i`);
  r = await jako(S, "select public.galerie_panelu('motohodiny', null, 10) v");
  g = r.rows?.[0]?.v;
  over(g?.polozky?.length === 10 && g.polozky[0].obrazky[0] === 'motohodiny/robot-m001.jpg' && g.polozky[0].hodnoty?.box1 === 2501 && g.dalsi === true,
    'galerie Motohodiny: od robota s přečtenými hodnotami', JSON.stringify(g?.polozky?.[0]));

  // galerie: Ekonomika (Počítadla i schránka bota)
  await db.exec('delete from public.panel_bot; delete from public.panel_odecet;');
  await db.query("insert into public.panel_odecet (cas, hodnoty, fotky, poznamka) values (now() - interval '3 days', '{}', '{spravce/panel/bot/e1.jpg}', '🤖 Obrazovka panelu od bota'), (now() - interval '40 days', '{}', '{panel/telefon-e2.jpg}', ''), (now() - interval '1 day', '{}', '{}', 'bez fotky')");
  await db.query("insert into public.panel_bot (cas, obrazky, stav) values (now() - interval '2 hours', '{spravce/panel/bot/e3.jpg}', 'zkontrolovat'), (now() - interval '3 days', '{spravce/panel/bot/e1.jpg}', 'zapsano')");
  r = await jako(S, "select public.galerie_panelu('ekonomika') v");
  g = r.rows?.[0]?.v;
  over(g?.polozky?.length === 3 && g.polozky[0].prikaz === 'schranka' && g.polozky[0].stav === 'zkontrolovat' && g.polozky[1].robot === true
    && g.polozky[2].robot === false && g.drzi === null, 'galerie Ekonomika: Počítadla s fotkou i čekající ve schránce, nic se nemaže', JSON.stringify(g?.polozky));
  over((await jako(S, "select public.galerie_panelu('neco')")).chyba?.includes('záložky'), 'galerie: neznámá záložka');
  over((await jako(A, "select public.galerie_panelu('system')")).chyba?.includes('jen správce'), 'galerie: zaměstnanec ne');
  over((await jako(T, "select public.galerie_panelu('ekonomika') v")).rows?.[0]?.v?.polozky?.length === 3, 'galerie: nahlížející do tržeb ano');

  // úklid: Systém a Motohodiny po 40, svítící chyba zůstane, „co robot viděl“ u 10 běhů, Ekonomika nic
  await db.query("update public.panel_chyba set fotka = 'panel/chyby/stara-svitici.jpg', vyreseno = null");
  await db.query("insert into public.robot_beh (spusteno, duvod, prikaz, stav, obrazky) values (now() - interval '400 days', 'kontrola', 'kontrola', 'hotovo', '{panel/chyby/stara-svitici.jpg}')");
  await db.query(`insert into public.robot_beh (spusteno, duvod, prikaz, stav, obrazky)
    select now() - make_interval(hours => i), 'rucne', 'snimek', 'chyba', array['spravce/panel/robot/d' || lpad(i::text, 2, '0') || '.jpg'] from generate_series(1, 11) i`);
  over((await jako(S, 'select public.robot_galerie_uklid()')).chyba, 'úklid galerie nejde z appky');
  r = await jakoSluzba('select public.robot_galerie_uklid() v');
  const pryc = r.rows?.[0]?.v || [];
  const systemPryc = pryc.filter((c) => /^(spravce\/panel\/(snimek|system)|panel\/chyby)\//.test(c));
  over(systemPryc.length === 7 && systemPryc.includes('spravce/panel/system/k045.jpg') && systemPryc.includes('spravce/panel/system/k039.jpg')
    && !pryc.includes('panel/chyby/stara-svitici.jpg') && !systemPryc.includes('spravce/panel/snimek/s030.jpg'),
  'úklid: Systém drží 40 nejnovějších, fotka svítící chyby zůstane', JSON.stringify(systemPryc));
  over(pryc.filter((c) => c.startsWith('motohodiny/')).sort().join() === 'motohodiny/robot-m041.jpg,motohodiny/robot-m042.jpg',
    'úklid: Motohodiny drží 40 nejnovějších (fotky z telefonu nechá)', JSON.stringify(pryc.filter((c) => c.startsWith('motohodiny/'))));
  over(pryc.filter((c) => c.startsWith('spravce/panel/robot/')).sort().join() === 'spravce/panel/robot/d10.jpg,spravce/panel/robot/d11.jpg',
    'úklid: „co robot viděl“ jen u 10 posledních běhů', JSON.stringify(pryc.filter((c) => c.startsWith('spravce/panel/robot/'))));
  over(!pryc.some((c) => c.includes('/bot/') || c.includes('telefon')), 'úklid: Ekonomika a fotky z telefonu zůstávají');
  const odecet41 = (await db.query("select fotky from public.odecet where misto_id = 'box5' and datum = date '2020-01-01' + 41")).rows[0].fotky;
  over(odecet41.length === 1 && odecet41[0] === 'motohodiny/telefon-41.jpg', 'úklid: smazaná fotka zmizí i od odečtu', JSON.stringify(odecet41));
  over((await db.query("select count(*)::int n from public.robot_beh where obrazky && $1::text[]", [pryc])).rows[0].n === 0, 'úklid: odkazy u běhů zmizely');
  over((await db.query("select count(*)::int n from public.panel_odecet where cardinality(fotky) > 0")).rows[0].n === 2, 'úklid: Počítadla beze změny');
  r = await jakoSluzba('select public.robot_galerie_uklid() v');
  over((r.rows?.[0]?.v || []).length === 0, 'úklid podruhé: nic dalšího');
  await db.exec("delete from public.panel_chyba; delete from public.robot_beh;");
}

// ---------- Zápisník: připomínka při příchodu do práce (036) ----------
{
  await db.exec(sql('db/036_zapisnik_prichod.sql'));   // po znovu puštěných migracích výš
  await db.exec(sql('db/036_zapisnik_prichod.sql'));   // jde pustit znovu
  const P1 = 'aaaaaaaa-0000-4000-8000-000000000361';
  const P2 = 'aaaaaaaa-0000-4000-8000-000000000362';
  const P3 = 'aaaaaaaa-0000-4000-8000-000000000363';
  // jako appka: upsert jen s tím, co nese formulář (prichod_videli ne)
  const uloz = async (kdo, z) => jako(kdo, `insert into public.zapisnik (id, osoba_id, text, ukol, viditelnost, komu, pripomenout, pri_prichodu)
    values ($1, $2, $3, $4, $5, $6, $7, $8)
    on conflict (id) do update set text = excluded.text, ukol = excluded.ukol, viditelnost = excluded.viditelnost,
      komu = excluded.komu, pripomenout = excluded.pripomenout, pri_prichodu = excluded.pri_prichodu returning *`,
    [z.id, kdo, z.text, z.ukol ?? true, z.viditelnost ?? 'ja', z.komu ?? [], z.pripomenout ?? null, z.pri_prichodu ?? false]);
  const videli = async (id) => (await db.query('select prichod_videli from public.zapisnik where id = $1', [id])).rows[0]?.prichod_videli || [];
  const videno = async (kdo, idy) => jako(kdo, 'select public.zapisnik_prichod_videno($1::uuid[]) n', [idy]);

  let r = await uloz(S, { id: P1, text: 'Zkontrolovat sůl ve změkčovači\nKdyž je pod ryskou, doplnit.', viditelnost: 'vsichni', pri_prichodu: true });
  over(r.rows?.[0]?.pri_prichodu === true && r.rows[0].prichod_videli.length === 0, 'při příchodu: zápis s připomínkou při příchodu', JSON.stringify(r));
  r = await jako(A, 'select id, pri_prichodu, prichod_videli from public.zapisnik where id = $1', [P1]);
  over(r.rows?.[0]?.pri_prichodu === true, 'při příchodu: zaměstnanec ji vidí (sloupce čte appka)', JSON.stringify(r));
  r = await videno(A, [P1]);
  over(r.rows?.[0]?.n === 1 && (await videli(P1)).join() === A, 'při příchodu: vyskočilo Ádovi', JSON.stringify(r));
  r = await videno(A, [P1, P1]);
  over(r.rows?.[0]?.n === 0 && (await videli(P1)).length === 1, 'při příchodu: podruhé nic (každému jednou)', JSON.stringify(r));
  const upraveno = async () => +(await db.query('select upraveno from public.zapisnik where id = $1', [P1])).rows[0].upraveno;
  const predB = await upraveno();
  await new Promise((res) => setTimeout(res, 20));
  await videno(B, [P1]);
  over((await videli(P1)).slice().sort().join() === [A, B].sort().join(), 'při příchodu: každý zvlášť');
  over(await upraveno() === predB, 'při příchodu: „vyskočilo“ nemění čas úpravy');

  // úprava textu nechá, kdo už viděl; vypnout a zapnout = vyskočí znovu všem
  await uloz(S, { id: P1, text: 'Zkontrolovat sůl ve změkčovači\nDoplnit 2 pytle.', viditelnost: 'vsichni', pri_prichodu: true });
  over((await videli(P1)).length === 2, 'při příchodu: úprava textu „vyskočilo“ nezruší');
  await uloz(S, { id: P1, text: 'Zkontrolovat sůl ve změkčovači', viditelnost: 'vsichni', pri_prichodu: false });
  over((await videli(P1)).length === 0, 'při příchodu: vypnutím se zapomene, komu vyskočilo');
  await uloz(S, { id: P1, text: 'Zkontrolovat sůl ve změkčovači', viditelnost: 'vsichni', pri_prichodu: true });
  over((await videli(P1)).length === 0 && (await videno(A, [P1])).rows?.[0]?.n === 1, 'při příchodu: po zapnutí vyskočí znovu');

  // podvrhnout „vyskočilo“ z appky nejde: autor ho přes tabulku nezmění, cizí člověk do cizího zápisu nesáhne
  await jako(S, 'update public.zapisnik set prichod_videli = $2::uuid[] where id = $1', [P1, [S, B, X]]);
  over((await videli(P1)).join() === A, 'při příchodu: autor seznam přes tabulku nepřepíše', JSON.stringify(await videli(P1)));
  r = await jako(A, "update public.zapisnik set prichod_videli = '{}' where id = $1", [P1]);
  over((await videli(P1)).join() === A, 'při příchodu: cizí zápis nejde (RLS)', JSON.stringify(r));
  r = await jako(A, `insert into public.zapisnik (id, osoba_id, text, pri_prichodu, prichod_videli) values ($1, $2, 'Nový', true, $3::uuid[]) returning prichod_videli`, [P3, A, [B]]);
  over(r.rows?.[0]?.prichod_videli?.length === 0, 'při příchodu: nový zápis začíná bez „vyskočilo“', JSON.stringify(r));

  // soukromý a vybraní: kdo zápis nevidí, nemůže ho ani označit
  await uloz(A, { id: P2, text: 'Moje: vzít klíče od kompresoru', pri_prichodu: true });
  r = await videno(B, [P2]);
  over(r.rows?.[0]?.n === 0 && (await videli(P2)).length === 0, 'při příchodu: cizí soukromý zápis neoznačí', JSON.stringify(r));
  r = await videno(A, [P2, P3, 'aaaaaaaa-0000-4000-8000-000000000999']);
  over(r.rows?.[0]?.n === 2, 'při příchodu: více najednou, neexistující nevadí', JSON.stringify(r));
  over((await videno(N, [P1])).chyba && (await jako(null, 'select public.zapisnik_prichod_videno($1::uuid[])', [[P1]])).chyba,
    'při příchodu: nahlížející ani veřejný klíč nic');
  over((await videno(A, null)).rows?.[0]?.n === 0, 'při příchodu: prázdný seznam nic');
  // bez připomínky při příchodu se „vyskočilo“ nezapisuje; hotový úkol se v appce neukazuje (logika), databáze ho nechá být
  await uloz(A, { id: P2, text: 'Moje: vzít klíče od kompresoru', pri_prichodu: false });
  over((await videno(A, [P2])).rows?.[0]?.n === 0 && (await videli(P2)).length === 0, 'při příchodu: bez připomínky se nic nezapíše');
  // příznak plánovače z funkce nezůstane zapnutý pro zbytek transakce (hlídání zápisů dál platí)
  r = await jako(A, `select public.zapisnik_prichod_videno(array[$1]::uuid[]) n, current_setting('mycka.zapisnik_planovac', true) p`, [P1]);
  over(!r.chyba && (r.rows?.[0]?.p ?? '') === '', 'při příchodu: hlídání zápisů zůstane zapnuté', JSON.stringify(r));

  // AI konektor: zápis s připomínkou při příchodu; čas a příchod najednou ne
  await db.exec('delete from public.ai_zaznam; delete from public.ai_pristup;');
  const klic = (await jako(S, "select public.ai_pristup_novy('Test příchodu') v")).rows?.[0]?.v?.klic;
  const ai = async (nastroj, vstup = {}) => (await db.query('select public.ai($1, $2, $3::jsonb) v', [klic, nastroj, JSON.stringify(vstup)])).rows[0].v;
  let v = await ai('zapisnik_pridat', { text: 'Až přijdete, zkontrolujte sůl', pri_prichodu: true });
  let z = (await db.query('select * from public.zapisnik where id = $1', [v.vysledek?.id])).rows[0];
  over(v.ok && z?.pri_prichodu === true && z.pripomenout === null && z.viditelnost === 'vsichni' && v.vysledek.pri_prichodu === true,
    'AI: zápis s připomínkou při příchodu', JSON.stringify(v));
  v = await ai('zapisnik_pridat', { text: 'Obojí', pri_prichodu: 'ano', pripomenout: `${den(1)}T08:00` });
  over(v.ok === false && v.chyba?.includes('obojí'), 'AI: čas a příchod najednou ne', JSON.stringify(v));
  v = await ai('zapisnik_pridat', { text: 'Jen čas', pripomenout: `${den(1)}T08:00` });
  z = (await db.query('select * from public.zapisnik where id = $1', [v.vysledek?.id])).rows[0];
  over(v.ok && z?.pri_prichodu === false && z.pripomenout, 'AI: připomínka v čas dál jako dřív', JSON.stringify(v));
  v = await ai('zapisnik');
  over(v.ok && v.vysledek.some((x) => x.pri_prichodu === true) && v.vysledek.every((x) => 'pri_prichodu' in x), 'AI: výpis zápisníku ukazuje připomínku při příchodu');
  over((await jako(A, "select public.ai_n_zapisnik_pridat('{\"text\": \"x\"}'::jsonb)")).chyba, 'AI: nástroj zápisníku z appky volat nejde');
  await db.exec("delete from public.zapisnik where id in ('aaaaaaaa-0000-4000-8000-000000000361', 'aaaaaaaa-0000-4000-8000-000000000362', 'aaaaaaaa-0000-4000-8000-000000000363'); delete from public.ai_zaznam; delete from public.ai_pristup;");
}

// ---------- Zápisník: připomínka při odchodu z práce (040) ----------
{
  await db.exec(sql('db/040_zapisnik_odchod.sql'));   // jde pustit znovu
  const O1 = 'aaaaaaaa-0000-4000-8000-000000000401';
  const O2 = 'aaaaaaaa-0000-4000-8000-000000000402';
  const O3 = 'aaaaaaaa-0000-4000-8000-000000000403';
  // jako appka: upsert jen s tím, co nese formulář (odchod_videli ne)
  const uloz = async (kdo, z) => jako(kdo, `insert into public.zapisnik (id, osoba_id, text, ukol, viditelnost, komu, pripomenout, pri_prichodu, pri_odchodu)
    values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
    on conflict (id) do update set text = excluded.text, ukol = excluded.ukol, viditelnost = excluded.viditelnost,
      komu = excluded.komu, pripomenout = excluded.pripomenout, pri_prichodu = excluded.pri_prichodu, pri_odchodu = excluded.pri_odchodu returning *`,
    [z.id, kdo, z.text, z.ukol ?? true, z.viditelnost ?? 'ja', z.komu ?? [], z.pripomenout ?? null, z.pri_prichodu ?? false, z.pri_odchodu ?? false]);
  const videli = async (id) => (await db.query('select odchod_videli from public.zapisnik where id = $1', [id])).rows[0]?.odchod_videli || [];
  const videno = async (kdo, idy) => jako(kdo, 'select public.zapisnik_odchod_videno($1::uuid[]) n', [idy]);

  let r = await uloz(S, { id: O1, text: 'Zavřít okno v technické místnosti\nV noci mrzne.', viditelnost: 'vsichni', pri_odchodu: true });
  over(r.rows?.[0]?.pri_odchodu === true && r.rows[0].odchod_videli.length === 0 && r.rows[0].pri_prichodu === false,
    'při odchodu: zápis s připomínkou při odchodu', JSON.stringify(r));
  r = await jako(A, 'select id, pri_odchodu, odchod_videli from public.zapisnik where id = $1', [O1]);
  over(r.rows?.[0]?.pri_odchodu === true, 'při odchodu: zaměstnanec ji vidí (sloupce čte appka)', JSON.stringify(r));
  r = await videno(A, [O1]);
  over(r.rows?.[0]?.n === 1 && (await videli(O1)).join() === A, 'při odchodu: vyskočilo Ádovi', JSON.stringify(r));
  r = await videno(A, [O1, O1]);
  over(r.rows?.[0]?.n === 0 && (await videli(O1)).length === 1, 'při odchodu: podruhé nic (každému jednou)', JSON.stringify(r));
  over((await jako(A, 'select public.zapisnik_prichod_videno($1::uuid[]) n', [[O1]])).rows?.[0]?.n === 0
    && (await db.query('select prichod_videli from public.zapisnik where id = $1', [O1])).rows[0].prichod_videli.length === 0,
  'při odchodu: „vyskočilo při příchodu“ se u připomínky při odchodu nezapíše');
  const upraveno = async () => +(await db.query('select upraveno from public.zapisnik where id = $1', [O1])).rows[0].upraveno;
  const predB = await upraveno();
  await new Promise((res) => setTimeout(res, 20));
  await videno(B, [O1]);
  over((await videli(O1)).slice().sort().join() === [A, B].sort().join(), 'při odchodu: každý zvlášť');
  over(await upraveno() === predB, 'při odchodu: „vyskočilo“ nemění čas úpravy');

  // úprava textu nechá, kdo už viděl; vypnout a zapnout = vyskočí znovu všem; přepnout na příchod = při odchodu se zapomene
  await uloz(S, { id: O1, text: 'Zavřít okno v technické místnosti\nA zhasnout.', viditelnost: 'vsichni', pri_odchodu: true });
  over((await videli(O1)).length === 2, 'při odchodu: úprava textu „vyskočilo“ nezruší');
  await uloz(S, { id: O1, text: 'Zavřít okno v technické místnosti', viditelnost: 'vsichni', pri_prichodu: true });
  over((await videli(O1)).length === 0, 'při odchodu: přepnutím na příchod se zapomene, komu vyskočilo');
  await uloz(S, { id: O1, text: 'Zavřít okno v technické místnosti', viditelnost: 'vsichni', pri_odchodu: true });
  over((await videli(O1)).length === 0 && (await videno(A, [O1])).rows?.[0]?.n === 1, 'při odchodu: po zapnutí vyskočí znovu');

  // podvrhnout „vyskočilo“ z appky nejde: autor ho přes tabulku nezmění, cizí člověk do cizího zápisu nesáhne
  await jako(S, 'update public.zapisnik set odchod_videli = $2::uuid[] where id = $1', [O1, [S, B, X]]);
  over((await videli(O1)).join() === A, 'při odchodu: autor seznam přes tabulku nepřepíše', JSON.stringify(await videli(O1)));
  r = await jako(A, "update public.zapisnik set odchod_videli = '{}' where id = $1", [O1]);
  over((await videli(O1)).join() === A, 'při odchodu: cizí zápis nejde (RLS)', JSON.stringify(r));
  r = await jako(A, `insert into public.zapisnik (id, osoba_id, text, pri_odchodu, odchod_videli) values ($1, $2, 'Nový', true, $3::uuid[]) returning odchod_videli`, [O3, A, [B]]);
  over(r.rows?.[0]?.odchod_videli?.length === 0, 'při odchodu: nový zápis začíná bez „vyskočilo“', JSON.stringify(r));

  // soukromý: kdo zápis nevidí, nemůže ho ani označit
  await uloz(A, { id: O2, text: 'Moje: vypnout kompresor', pri_odchodu: true });
  r = await videno(B, [O2]);
  over(r.rows?.[0]?.n === 0 && (await videli(O2)).length === 0, 'při odchodu: cizí soukromý zápis neoznačí', JSON.stringify(r));
  r = await videno(A, [O2, O3, 'aaaaaaaa-0000-4000-8000-000000000999']);
  over(r.rows?.[0]?.n === 2, 'při odchodu: více najednou, neexistující nevadí', JSON.stringify(r));
  over((await videno(N, [O1])).chyba && (await jako(null, 'select public.zapisnik_odchod_videno($1::uuid[])', [[O1]])).chyba,
    'při odchodu: nahlížející ani veřejný klíč nic');
  over((await videno(A, null)).rows?.[0]?.n === 0, 'při odchodu: prázdný seznam nic');
  await uloz(A, { id: O2, text: 'Moje: vypnout kompresor', pri_odchodu: false });
  over((await videno(A, [O2])).rows?.[0]?.n === 0 && (await videli(O2)).length === 0, 'při odchodu: bez připomínky se nic nezapíše');
  r = await jako(A, `select public.zapisnik_odchod_videno(array[$1]::uuid[]) n, current_setting('mycka.zapisnik_planovac', true) p`, [O1]);
  over(!r.chyba && (r.rows?.[0]?.p ?? '') === '', 'při odchodu: hlídání zápisů zůstane zapnuté', JSON.stringify(r));
  // připomínka při příchodu dál funguje jako dřív (trigger je společný)
  await uloz(S, { id: O1, text: 'Zavřít okno', viditelnost: 'vsichni', pri_prichodu: true });
  over((await jako(A, 'select public.zapisnik_prichod_videno($1::uuid[]) n', [[O1]])).rows?.[0]?.n === 1, 'při odchodu: příchod dál funguje');
  await db.exec("delete from public.zapisnik where id in ('aaaaaaaa-0000-4000-8000-000000000401', 'aaaaaaaa-0000-4000-8000-000000000402', 'aaaaaaaa-0000-4000-8000-000000000403');");
}

// ---------- Chat s AI v appce (037) ----------
{
  await db.exec(sql('db/037_ai_chat.sql'));   // po znovu puštěných migracích výš (034 vrací starou ai())
  await db.exec(sql('db/037_ai_chat.sql'));   // jde pustit znovu
  await db.exec('delete from public.ai_zaznam; delete from public.ai_pristup;');
  // klíč Gemini: ukládá jen funkce (service_role), appka vidí jen „připojeno“
  let r = await jako(S, "select public.ai_gemini_stav() v");
  over(r.rows?.[0]?.v?.pripojeno === false, 'chat: bez klíče nepřipojeno', JSON.stringify(r));
  over((await jako(S, "select public.ai_gemini_nastav('AIzaSyTESTTESTTESTTESTTESTTESTTEST12345')")).chyba, 'chat: klíč z appky uložit nejde');
  await db.query("select public.ai_gemini_nastav('AIzaSyTESTTESTTESTTESTTESTTESTTEST12345')");
  await db.query("select public.ai_gemini_nastav('AIzaSyTESTTESTTESTTESTTESTTESTTEST99999')");
  over((await db.query("select count(*)::int n from vault.secrets where name = 'gemini_klic'")).rows[0].n === 1
    && (await db.query('select public.ai_gemini_klic() k')).rows[0].k.endsWith('99999'), 'chat: klíč ve Vault, přepíše se');
  r = await jako(S, "select public.ai_gemini_stav() v");
  over(r.rows?.[0]?.v?.pripojeno === true && !JSON.stringify(r.rows[0].v).includes('AIza'), 'chat: správce vidí jen připojeno', JSON.stringify(r));
  over((await jako(S, 'select public.ai_gemini_klic()')).chyba && (await jako(A, 'select public.ai_gemini_stav()')).chyba
    && (await jako(null, 'select public.ai_gemini_stav()')).chyba, 'chat: klíč nikdo z appky, stav jen správce');
  let chyba = null;
  try { await db.query("select public.ai_gemini_nastav('kratky klic')"); } catch (e) { chyba = e.message; }
  over(chyba?.includes('klíč Gemini'), 'chat: nesmysl jako klíč neprojde', chyba);

  // nástroje jménem správce, se značkou chatu a záznamem
  const chat = async (osoba, nastroj, vstup = {}) => (await db.query('select public.ai_chat($1, $2, $3::jsonb) v', [osoba, nastroj, JSON.stringify(vstup)])).rows[0].v;
  let v = await chat(S, 'prehled');
  over(v.ok && v.vysledek && typeof v.vysledek === 'object', 'chat: přehled', JSON.stringify(v).slice(0, 200));
  v = await chat(S, 'zapisnik_pridat', { text: 'Objednat sůl do změkčovače', jen_pro_me: true });
  const z = (await db.query('select * from public.zapisnik where id = $1', [v.vysledek?.id])).rows[0];
  over(v.ok && z?.osoba_id === S && z.viditelnost === 'ja', 'chat: zápis jménem správce', JSON.stringify(v));
  v = await chat(S, 'zalozit_ukol', { nazev: 'Box 4 – kape pistole', mista: ['box4'] });
  over(v.ok, 'chat: založit závadu', JSON.stringify(v));
  const zz = (await db.query("select * from public.ai_zaznam where osoba_id = $1 and pristup_id is null order by id", [S])).rows;
  over(zz.length === 3 && zz.every((x) => x.ok), 'chat: každé volání v záznamu s osobou, bez přístupu', JSON.stringify(zz.map((x) => x.nastroj)));
  v = await chat(S, 'smazat_vse');
  over(v.ok === false && v.chyba.includes('Neznámý nástroj'), 'chat: neznámý nástroj ne', JSON.stringify(v));
  over((await db.query("select ok from public.ai_zaznam where nastroj = 'smazat_vse'")).rows[0]?.ok === false, 'chat: i chyba je v záznamu');
  v = await chat(A, 'prehled');
  over(v.ok === false && v.chyba.includes('jen správce'), 'chat: zaměstnanec zatím ne', JSON.stringify(v));
  v = await chat(null, 'prehled');
  over(v.ok === false, 'chat: bez osoby nic', JSON.stringify(v));
  over((await jako(S, "select public.ai_chat($1, 'prehled', '{}'::jsonb)", [S])).chyba && (await jako(S, "select public.ai_proved('prehled', '{}'::jsonb)")).chyba,
    'chat: z appky přímo volat nejde (jen funkce ai-chat)');
  r = await jako(S, 'select public.ai_pristupy() v');
  over(r.rows?.[0]?.v?.zaznam?.some((x) => x.pristup === '💬 chat v appce' && x.nastroj === 'zapisnik_pridat'), 'chat: Moje AI ukazuje i chat', JSON.stringify(r).slice(0, 300));

  // konektor (ai) dál funguje přes ai_proved
  const klic = (await jako(S, "select public.ai_pristup_novy('Test chatu') v")).rows?.[0]?.v?.klic;
  const ai = async (nastroj, vstup = {}) => (await db.query('select public.ai($1, $2, $3::jsonb) v', [klic, nastroj, JSON.stringify(vstup)])).rows[0].v;
  v = await ai('prehled');
  over(v.ok && typeof v.vysledek === 'object', 'konektor: přehled dál funguje', JSON.stringify(v).slice(0, 200));
  v = await ai('navody');
  over(v.ok, 'konektor: návody bez id dál fungují', JSON.stringify(v).slice(0, 200));
  v = await ai('neznamy');
  over(v.ok === false && v.chyba.includes('Neznámý'), 'konektor: neznámý nástroj dál chyba', JSON.stringify(v));
  over((await db.query("select count(*)::int n from public.ai_zaznam where pristup_id is not null")).rows[0].n === 3, 'konektor: záznam s přístupem');

  await db.query('select public.ai_gemini_nastav(null)');
  over((await db.query("select count(*)::int n from vault.secrets where name = 'gemini_klic'")).rows[0].n === 0, 'chat: odpojit smaže klíč');
  await db.exec("delete from public.ai_zaznam; delete from public.ai_pristup; delete from public.zapisnik where text like 'Objednat sůl%'; delete from public.ukol where nazev like 'Box 4 – kape%';");
}

// ---------- Robot panelu jako hlídač, který zůstává přihlášený (038) ----------
{
  await db.exec(sql('db/038_robot_hlidac.sql'));   // po znovu puštěných migracích výš (035 vrací staré funkce)
  await db.exec(sql('db/038_robot_hlidac.sql'));   // jde pustit znovu
  const nastav = (klic, hodnota) => db.query('insert into public.nastaveni (klic, hodnota) values ($1, $2::jsonb) on conflict (klic) do update set hodnota = excluded.hodnota', [klic, hodnota]);
  const github = async () => (await db.query("select * from net.odeslane where url like 'https://api.github.com/%' order by id")).rows;
  const beh = async (id) => (await db.query('select * from public.robot_beh where id = $1', [id])).rows[0];
  const hlidac = async (id) => (await db.query('select * from public.robot_hlidac where id = $1', [id])).rows[0];
  const spust = async (duvod, prikaz) => (await db.query('select public.robot_spust($1, null, now(), $2) v', [duvod, prikaz])).rows[0].v;
  await db.exec("delete from public.robot_beh; delete from public.robot_hlidac; update public.dochazka set odchod = prichod + interval '1 hour' where odchod is null;");
  await nastav('robot_kontrola', 'true');
  await nastav('robot_kontrola_interval', '5');
  over((await db.query('select public.robot_kontrola_interval() v')).rows[0].v === 5, 'hlídač: interval kontroly i 5 minut');
  const kb = (await jako(S, 'select public.novy_klic_bota() k')).rows[0].k;
  const dalsi = async (id, klic = kb) => jako(null, 'select public.robot_hlidac_dalsi($1, $2) v', [klic, id]);

  // plánovaná kontrola spustí hlídače; běh jen zapíše pro něj
  let pred = (await github()).length;
  const k1 = await spust('kontrola', 'kontrola');
  let b = await beh(k1);
  const hid = b?.hlidac;
  let g = (await github()).slice(pred);
  let h = await hlidac(hid);
  over(hid && b.stav === 'ceka' && b.pozadavek === null && g.length === 1 && g[0].body.inputs.prikaz === 'hlidac' && g[0].body.inputs.beh === hid
    && h.stav === 'ceka' && h.pozadavek === Number(g[0].id), 'hlídač: plánovaná kontrola ho spustí, běh čeká na něj', JSON.stringify([b, g, h]).slice(0, 500));
  // ruční snímek jde rovnou hlídači (GitHub se nevolá)
  pred = (await github()).length;
  const s1 = await spust('rucne', 'snimek');
  over((await beh(s1)).hlidac === hid && (await github()).length === pred, 'hlídač: snímek z appky jde přihlášenému hlídači');

  // hlídač se ptá: nejdřív nejstarší běh, pak další, pak čekat
  over((await dalsi(hid, 'mkb_' + '0'.repeat(64))).chyba?.includes('Špatný klíč'), 'hlídač: bez klíče bota nic');
  let r = await dalsi(hid);
  over(r.rows?.[0]?.v?.akce === 'beh' && r.rows[0].v.id === k1 && r.rows[0].v.prikaz === 'kontrola' && (await beh(k1)).stav === 'bezi',
    'hlídač: dostane kontrolu', JSON.stringify(r));
  h = await hlidac(hid);
  over(h.stav === 'bezi' && h.signal && h.behu === 1, 'hlídač: ozval se, běží', JSON.stringify(h));
  r = await dalsi(hid);
  over(r.rows?.[0]?.v?.akce === 'beh' && r.rows[0].v.id === s1 && r.rows[0].v.prikaz === 'snimek', 'hlídač: pak snímek', JSON.stringify(r));
  r = await dalsi(hid);
  over(r.rows?.[0]?.v?.akce === 'cekej' && r.rows[0].v.s === 20, 'hlídač: nic nečeká → počkat', JSON.stringify(r));
  over((await db.query('select public.robot_hlidac_zivy() v')).rows[0].v === hid, 'hlídač: je živý');
  // výsledek kontroly hlásí běh jako dřív
  await jako(null, 'select public.robot_stav($1, $2, $3, $4)', [kb, k1, 'hotovo', 'Panel bez chyb.']);
  over((await beh(k1)).stav === 'hotovo', 'hlídač: běh hlásí hotovo jako dřív');

  // stav pro appku
  r = await jako(S, 'select public.stav_robota() v');
  over(r.rows?.[0]?.v?.hlidac?.id === hid && r.rows[0].v.hlidac.zivy === true && r.rows[0].v.hlidac.behu === 2, 'hlídač: appka vidí, že robot je přihlášený', JSON.stringify(r.rows?.[0]?.v?.hlidac));
  over((await jako(A, 'select * from public.robot_hlidac')).rows?.length === 0, 'hlídač: zaměstnanec ho nevidí');
  over((await jako(S, "select public.robot_hlidac_spust()")).chyba && (await jako(null, "select public.robot_github(gen_random_uuid(), 'x', 'y')")).chyba,
    'hlídač: spustit z appky přímo nejde');

  // někdo přišel do práce → hlídač skončí; další příkaz jde samostatně
  const dId = (await db.query("insert into public.dochazka (osoba_id, den, prichod) values ($1, public.dnes(), now() - interval '5 minutes') returning id", [A])).rows[0].id;
  r = await dalsi(hid);
  over(r.rows?.[0]?.v?.akce === 'konec' && r.rows[0].v.proc.includes('v práci') && (await hlidac(hid)).konec, 'hlídač: někdo je v práci → konec', JSON.stringify(r));
  over((await db.query('select public.robot_hlidac_zivy() v')).rows[0].v === null, 'hlídač: už není živý');
  pred = (await github()).length;
  const s2 = await spust('rucne', 'snimek');
  g = (await github()).slice(pred);
  over((await beh(s2)).hlidac === null && g.length === 1 && g[0].body.inputs.prikaz === 'snimek' && g[0].body.inputs.beh === s2, 'hlídač: bez hlídače snímek samostatně jako dřív', JSON.stringify(g));
  await db.query("update public.robot_beh set stav = 'hotovo' where stav in ('ceka', 'bezi')");
  await db.query('delete from public.dochazka where id = $1', [dId]);

  // hlídač skončí, když mu něco zůstalo → pošle se GitHubu samostatně
  const k2 = await spust('kontrola', 'kontrola');
  const hid2 = (await beh(k2)).hlidac;
  over(hid2 && hid2 !== hid, 'hlídač: další kontrola spustí nového');
  await dalsi(hid2);   // vezme si kontrolu
  const s3 = await spust('rucne', 'snimek');
  pred = (await github()).length;
  await jako(null, 'select public.robot_hlidac_konec($1, $2, $3)', [kb, hid2, 'Hlídač spadl.']);
  b = await beh(s3);
  g = (await github()).slice(pred);
  over(b.hlidac === null && b.stav === 'ceka' && b.pozadavek === Number(g[0]?.id) && g[0]?.body.inputs.prikaz === 'snimek' && (await hlidac(hid2)).zprava === 'Hlídač spadl.',
    'hlídač: co mu zůstalo, jde samostatně', JSON.stringify([b, g]).slice(0, 400));
  await db.query("update public.robot_beh set stav = 'hotovo' where stav in ('ceka', 'bezi')");

  // odmlčený hlídač: dorovnání ho uzavře; po 5 h 40 min skončí sám
  const k3 = await spust('kontrola', 'kontrola');
  const hid3 = (await beh(k3)).hlidac;
  await dalsi(hid3);
  // dělá dlouhý běh (hlásí se) → pořád živý, i když se sám 4 minuty neozval
  await db.query("update public.robot_hlidac set signal = now() - interval '4 minutes' where id = $1", [hid3]);
  over((await db.query('select public.robot_hlidac_zivy() v')).rows[0].v === hid3, 'hlídač: při dlouhém běhu pořád živý (nový běh nejde samostatně)');
  await db.query("update public.robot_beh set zmeneno = now() - interval '11 minutes' where id = $1", [k3]);
  over((await db.query('select public.robot_hlidac_zivy() v')).rows[0].v === null, 'hlídač: běh se dlouho nehlásí a hlídač mlčí → není živý');
  await db.query("update public.robot_hlidac set signal = now() - interval '6 minutes' where id = $1", [hid3]);
  await jako(S, 'select public.stav_robota()');
  over((await hlidac(hid3)).konec && (await hlidac(hid3)).zprava.includes('ozývat'), 'hlídač: odmlčený se uzavře');
  await db.query("update public.robot_beh set stav = 'hotovo' where stav in ('ceka', 'bezi')");
  const k4 = await spust('kontrola', 'kontrola');
  const hid4 = (await beh(k4)).hlidac;
  await dalsi(hid4);
  await db.query("update public.robot_hlidac set spusteno = now() - interval '5 hours 41 minutes' where id = $1", [hid4]);
  r = await dalsi(hid4);
  over(r.rows?.[0]?.v?.akce === 'konec' && r.rows[0].v.proc.includes('vypršel'), 'hlídač: po 5 h 40 min skončí', JSON.stringify(r));
  await db.query("update public.robot_beh set stav = 'hotovo' where stav in ('ceka', 'bezi')");

  // vypnutý hlídač = všechno jako dřív
  await nastav('robot_hlidac', 'false');
  pred = (await github()).length;
  const k5 = await spust('kontrola', 'kontrola');
  g = (await github()).slice(pred);
  over((await beh(k5)).hlidac === null && g.length === 1 && g[0].body.inputs.prikaz === 'kontrola', 'hlídač vypnutý: kontrola samostatně jako dřív', JSON.stringify(g));
  await nastav('robot_hlidac', 'true');
  await db.exec("delete from public.robot_beh; delete from public.robot_hlidac; delete from public.nastaveni where klic in ('robot_hlidac', 'robot_kontrola', 'robot_kontrola_interval');");
}

// ---------- Chat s AI pro všechny (039) ----------
{
  await db.exec(sql('db/037_ai_chat.sql'));
  await db.exec(sql('db/039_ai_chat_vsichni.sql'));   // po 037 (znovu puštěné výš) – chat pro všechny
  await db.exec(sql('db/039_ai_chat_vsichni.sql'));   // jde pustit znovu
  await db.exec("delete from public.ai_zaznam; update public.dochazka set odchod = prichod + interval '1 hour' where odchod is null;");
  const chat = async (osoba, nastroj, vstup = {}) => (await db.query('select public.ai_chat($1, $2, $3::jsonb) v', [osoba, nastroj, JSON.stringify(vstup)])).rows[0].v;
  const jmeno = async (id) => (await db.query('select jmeno from public.osoba where id = $1', [id])).rows[0].jmeno;
  // dnešní docházka: Áda a Bára v práci
  await db.query("insert into public.dochazka (osoba_id, den, prichod) values ($1, public.dnes(), now() - interval '2 hours'), ($2, public.dnes(), now() - interval '3 hours')", [A, B]);

  let v = await chat(A, 'prehled');
  const jmenoA = await jmeno(A);
  over(v.ok && !('hlidac_nevideno' in v.vysledek) && v.vysledek.dochazka_dnes.length >= 1 && v.vysledek.dochazka_dnes.every((x) => x.kdo === jmenoA),
    'chat pro všechny: zaměstnanec vidí v přehledu jen svoji docházku a bez hlídače', JSON.stringify(v).slice(0, 300));
  v = await chat(S, 'prehled');
  over(v.ok && 'hlidac_nevideno' in v.vysledek && v.vysledek.dochazka_dnes.some((x) => x.kdo !== jmenoA), 'chat pro všechny: správce vidí všechno');
  v = await chat(A, 'trzby');
  over(v.ok === false && v.chyba.includes('jen správce'), 'chat pro všechny: tržby zaměstnanec ne', JSON.stringify(v));
  for (const n of ['panel', 'robot', 'dochazka_pridat', 'dochazka_upravit']) {
    over((await chat(A, n, {})).ok === false, `chat pro všechny: zaměstnanec nesmí ${n}`);
  }
  v = await chat(A, 'dochazka', { osoba: await jmeno(B) });
  over(v.ok === false && v.chyba.includes('svoji'), 'chat pro všechny: cizí docházku ne', JSON.stringify(v));
  v = await chat(A, 'dochazka', {});
  over(v.ok && v.vysledek.lide.length === 1 && v.vysledek.lide[0].kdo === jmenoA, 'chat pro všechny: svoji docházku ano', JSON.stringify(v).slice(0, 300));
  v = await chat(A, 'pridat_nakup', { co: 'Sůl do změkčovače', kolik: '2 pytle' });
  over(v.ok, 'chat pro všechny: zaměstnanec dá věc na nákup', JSON.stringify(v));
  v = await chat(A, 'zalozit_ukol', { nazev: 'Box 2 – kape pistole', druh: 'ukol' });
  over(v.ok && v.vysledek.druh === 'ukol', 'chat pro všechny: zaměstnanec založí úkol');

  // brigádník: méně nástrojů, nahlásí jen závadu
  v = await chat(BR, 'zalozit_ukol', { nazev: 'Box 5 – nejde vysavač', druh: 'ukol' });
  over(v.ok && v.vysledek.druh === 'zavada', 'chat pro všechny: brigádník nahlásí jen závadu', JSON.stringify(v));
  for (const n of ['zapsat_servis', 'pridat_nakup', 'zapsat_motohodiny', 'zmenit_ukol', 'sklad', 'lide']) {
    over((await chat(BR, n, {})).ok === false, `chat pro všechny: brigádník nesmí ${n}`);
  }
  v = await chat(BR, 'rutina', {});
  over(v.ok, 'chat pro všechny: brigádník vidí rutinu', JSON.stringify(v).slice(0, 200));
  // nahlížející, vypnutý a brigádník s prošlým přístupem nic
  for (const [kdo, popis] of [[N, 'nahlížející'], [X, 'vypnutý'], [BX, 'brigádník po konci přístupu']]) {
    over((await chat(kdo, 'prehled')).ok === false, `chat pro všechny: ${popis} ne`);
  }
  over(!(await db.query("select 1 from public.ai_zaznam where nastroj in ('trzby', 'panel')")).rows.length
    || (await db.query("select bool_and(not ok) b from public.ai_zaznam where nastroj in ('trzby', 'panel')")).rows[0].b !== false, 'chat pro všechny: zakázané se nezapíše jako hotové');

  // denní limit zpráv: ostatní 30, správce bez limitu
  const zprava = async (osoba) => (await db.query('select public.ai_chat_zprava($1) v', [osoba])).rows[0].v;
  let posledni;
  for (let i = 0; i < 30; i++) posledni = await zprava(A);
  over(posledni.ok && posledni.zbyva === 0, 'chat pro všechny: 30 zpráv za den', JSON.stringify(posledni));
  v = await zprava(A);
  over(v.ok === false && v.chyba.includes('30 zpráv'), 'chat pro všechny: 31. zpráva ne', JSON.stringify(v));
  for (let i = 0; i < 31; i++) posledni = await zprava(S);
  over(posledni.ok && posledni.zbyva === null, 'chat pro všechny: správce bez limitu');
  over((await zprava(N)).ok === false, 'chat pro všechny: nahlížející nepíše');
  await db.query("update public.ai_zaznam set kdy = kdy - interval '1 day' where osoba_id = $1 and nastroj = '_zprava'", [A]);
  over((await zprava(A)).ok, 'chat pro všechny: další den zase');

  // stav chatu a Moje AI
  await db.query("select public.ai_gemini_nastav('AIzaSyTESTTESTTESTTESTTESTTESTTEST12345')");
  let r = await jako(A, 'select public.ai_gemini_stav() v');
  over(r.rows?.[0]?.v?.pripojeno === true && r.rows[0].v.zmeneno === null, 'chat pro všechny: zaměstnanec ví, že je chat připojený', JSON.stringify(r));
  over((await jako(BR, 'select public.ai_gemini_stav() v')).rows?.[0]?.v?.pripojeno === true, 'chat pro všechny: brigádník taky');
  over((await jako(N, 'select public.ai_gemini_stav()')).chyba, 'chat pro všechny: nahlížející ne');
  over((await jako(S, 'select public.ai_gemini_stav() v')).rows?.[0]?.v?.zmeneno, 'chat pro všechny: správce vidí, kdy se klíč měnil');
  r = await jako(S, 'select public.ai_pristupy() v');
  const zaznam = r.rows?.[0]?.v?.zaznam || [];
  over(zaznam.length && !zaznam.some((z) => z.nastroj === '_zprava') && zaznam.some((z) => z.pristup === `💬 ${jmenoA}`),
    'chat pro všechny: Moje AI ukazuje, kdo co dělal, bez počtů zpráv', JSON.stringify(zaznam.slice(0, 3)));
  over((await jako(A, 'select public.ai_chat_zprava($1)', [A])).chyba && (await jako(A, "select public.ai_chat($1, 'prehled', '{}'::jsonb)", [A])).chyba,
    'chat pro všechny: z appky přímo volat nejde');
  // správce chat člověku vypne a zapne
  r = await jako(S, 'update public.osoba set ai_chat = false where id = $1', [B]);
  v = await chat(B, 'prehled');
  over(!r.chyba && v.ok === false && v.chyba.includes('nezapnul'), 'chat pro všechny: vypnutý člověk nechatuje', JSON.stringify(v));
  over((await zprava(B)).ok === false && (await jako(B, 'select public.ai_gemini_stav() v')).rows?.[0]?.v?.smim === false, 'chat pro všechny: vypnutý ani nepíše, appka to ví');
  over((await jako(A, 'update public.osoba set ai_chat = true where id = $1 returning id', [B])).rows?.length === 0, 'chat pro všechny: zapnout smí jen správce');
  await jako(S, 'update public.osoba set ai_chat = true where id = $1', [B]);
  over((await chat(B, 'prehled')).ok && (await jako(B, 'select public.ai_gemini_stav() v')).rows?.[0]?.v?.smim === true, 'chat pro všechny: zapnutý zase ano');
  await jako(S, 'update public.osoba set ai_chat = false where id = $1', [S]);
  over((await chat(S, 'prehled')).ok, 'chat pro všechny: správce má chat vždycky');
  await jako(S, 'update public.osoba set ai_chat = true where id = $1', [S]);
  await db.query('select public.ai_gemini_nastav(null)');
  await db.exec("delete from public.ai_zaznam; update public.dochazka set odchod = prichod + interval '1 hour' where odchod is null; delete from public.nakup where co = 'Sůl do změkčovače';");
}

// ---------- Sklad chemie, katalog zařízení, vodoměr a vyúčtování energií (db/041, Michal 12. 12.) ----------
{
  const NS = '00000000-0000-4000-8000-000000000041'; // nahlíží servis a sklad
  const BG = '00000000-0000-4000-8000-000000000042'; // brigádník
  await db.query('insert into auth.users (id, email) values ($1, $2), ($3, $4)', [NS, 'ns041@test', BG, 'bg041@test']);
  await db.query("insert into public.osoba (id, jmeno, email, role, oblasti, platnost_do) values ($1, 'Nahlížející 41', 'ns041@test', 'nahled', '{servis,sklad}', null)", [NS]);
  await db.query("insert into public.osoba (id, jmeno, role, platnost_do) values ($1, 'Brigádník 41', 'brigada', now() + interval '7 days')", [BG]);

  // Chemie = díl s okruhem chemie; pohyby s druhem
  let r = await jako(S, "insert into public.dil (nazev, okruh, skladem, jednotka, min_zasoba) values ('Pěna', 'chemie', 5, 'ks', 4) returning id");
  const pena = r.rows?.[0]?.id;
  over(pena, 'správce založí chemii jako díl', JSON.stringify(r));
  r = await jako(A, "select public.sklad_zapis($1, spocitano => 3, poznamka => 'Inventura') as v", [pena]);
  over(Number(r.rows?.[0]?.v?.skladem) === 3, 'inventura nastaví stav na spočítané', JSON.stringify(r));
  r = await jako(A, "select zmena, stav_po, druh, zapsal from public.sklad_pohyb where dil_id = $1 order by zapsano desc limit 1", [pena]);
  over(Number(r.rows?.[0]?.zmena) === -2 && Number(r.rows[0].stav_po) === 3 && r.rows[0].druh === 'inventura' && r.rows[0].zapsal === A,
    'inventura zapíše rozdíl a podpis', JSON.stringify(r.rows));
  r = await jako(A, "select public.sklad_zapis($1, spocitano => 3) as v", [pena]);
  over(!r.chyba && await pocet(A, `select * from public.sklad_pohyb where dil_id = '${pena}' and druh = 'inventura' and zmena = 0`) === 1,
    'inventura bez rozdílu se zapíše taky (kdy se naposledy počítalo)', JSON.stringify(r));
  r = await jako(A, "select public.sklad_zapis($1, 4, 'Dodávka', null, 'prijem', null, 250) as v", [pena]);
  over(Number(r.rows?.[0]?.v?.skladem) === 7 && Number(r.rows[0].v.cena_kc) === 250, 'příjem s cenou přičte a uloží cenu za kus', JSON.stringify(r));
  r = await jako(A, "select public.sklad_zapis($1, 1, druh => 'vydej') as v", [pena]);
  over(Number(r.rows?.[0]?.v?.skladem) === 6, 'výdej odečte i kladné číslo', JSON.stringify(r));
  r = await jako(A, "select public.sklad_zapis($1, -2) as v", [pena]);
  over(Number(r.rows?.[0]?.v?.skladem) === 4, 'pohyb bez druhu jako dřív (záporný = výdej)', JSON.stringify(r));
  over((await jako(A, "select public.sklad_zapis($1, spocitano => -1)", [pena])).chyba, 'záporná inventura neprojde');
  over((await jako(A, "select public.sklad_zapis($1, 1, druh => 'podvrh')", [pena])).chyba, 'neznámý druh pohybu neprojde');
  over((await jako(NS, "select public.sklad_zapis($1, spocitano => 9)", [pena])).chyba, 'nahlížející sklad nespočítá');
  over((await jako(BG, "select public.sklad_zapis($1, -1)", [pena])).chyba, 'brigádník ze skladu nebere');
  r = await jako(A, "select druh, count(*)::int n from public.sklad_pohyb where dil_id = $1 group by druh order by druh", [pena]);
  over(JSON.stringify(r.rows) === JSON.stringify([{ druh: 'inventura', n: 2 }, { druh: 'prijem', n: 1 }, { druh: 'vydej', n: 2 }]), 'druhy pohybů', JSON.stringify(r.rows));

  // Katalog zařízení: čte tým (a nahlížející servis), mění správce
  r = await jako(S, "insert into public.zarizeni (nazev, okruh, vyrobce, mista) values ('Čerpadlo WS201', 'vt_voda', 'Interpump', '{box4}') returning id, zmenil");
  const zar = r.rows?.[0]?.id;
  over(zar && r.rows[0].zmenil === S, 'správce zapíše zařízení s podpisem', JSON.stringify(r));
  over(await pocet(A, 'select * from public.zarizeni') === 1 && await pocet(NS, 'select * from public.zarizeni') === 1, 'zařízení vidí tým i nahlížející servis');
  over(await pocet(BG, 'select * from public.zarizeni') === 0, 'brigádník katalog nevidí');
  over((await jako(A, "insert into public.zarizeni (nazev) values ('Podvrh')")).chyba, 'zaměstnanec zařízení nezaloží');
  r = await jako(A, "update public.zarizeni set nazev = 'Podvrh' where id = $1", [zar]);
  over(r.pocet === 0, 'zaměstnanec zařízení nezmění', JSON.stringify(r));
  over((await jako(S, "insert into public.zarizeni (nazev, okruh) values ('Divné', 'kosmos')")).chyba, 'neznámý okruh neprojde');

  // Vodoměr: zapíše tým, smaže správce, den jen jednou
  r = await jako(A, "insert into public.meridlo_odecet (datum, stav, poznamka) values (current_date - 7, 8585, 'test') returning id, zapsal, meridlo");
  const odecet = r.rows?.[0]?.id;
  over(odecet && r.rows[0].zapsal === A && r.rows[0].meridlo === 'voda', 'zaměstnanec zapíše stav vodoměru s podpisem', JSON.stringify(r));
  over((await jako(A, "insert into public.meridlo_odecet (datum, stav) values (current_date - 7, 8600)")).chyba, 'stejný den podruhé jen opravou');
  r = await jako(B, "insert into public.meridlo_odecet (datum, stav) values (current_date - 7, 8590) on conflict (meridlo, datum) do update set stav = excluded.stav returning zapsal, stav");
  over(r.rows?.[0]?.zapsal === B && Number(r.rows[0].stav) === 8590, 'oprava stavu podepíše toho, kdo opravil', JSON.stringify(r));
  over((await jako(NS, "insert into public.meridlo_odecet (datum, stav) values (current_date, 9000)")).chyba, 'nahlížející vodoměr nezapíše');
  over((await jako(BG, "insert into public.meridlo_odecet (datum, stav) values (current_date, 9000)")).chyba, 'brigádník vodoměr nezapíše');
  over(await pocet(NS, 'select * from public.meridlo_odecet') === 1, 'nahlížející servis odečty vidí');
  over((await jako(A, 'delete from public.meridlo_odecet where id = $1', [odecet])).pocet === 0, 'zaměstnanec odečet nesmaže');
  over((await jako(S, 'delete from public.meridlo_odecet where id = $1 returning id', [odecet])).rows?.length === 1, 'správce odečet smaže');
  over((await jako(A, "insert into public.meridlo_odecet (datum, stav) values (current_date, -5)")).chyba, 'záporný stav neprojde');

  // Vyúčtování energií: jen správce
  r = await jako(S, `insert into public.vyuctovani (cislo, obdobi, voda_m3, voda_kc, zdroj, polozky) values ('2026999', '2026-10-01', 285, 3785.09, 'rucne', '[{"nazev":"říční voda"}]') returning id, zmenil`);
  over(r.rows?.[0]?.id && r.rows[0].zmenil === S, 'správce zapíše vyúčtování', JSON.stringify(r));
  over(await pocet(A, 'select * from public.vyuctovani') === 0 && await pocet(NS, 'select * from public.vyuctovani') === 0, 'vyúčtování nevidí zaměstnanec ani nahlížející');
  over((await jako(A, "insert into public.vyuctovani (cislo, obdobi) values ('x', '2026-10-01')")).chyba, 'zaměstnanec vyúčtování nezapíše');
  over((await jako(S, "insert into public.vyuctovani (cislo, obdobi) values ('2026998', '2026-10-15')")).chyba, 'období je vždy první den měsíce');
  over((await jako(S, "insert into public.vyuctovani (cislo, obdobi) values ('2026999', '2026-11-01')")).chyba, 'číslo faktury jen jednou');

  // Klíč skriptu s e-maily: jen správce, v databázi jen otisk; klíč bota tržeb dál funguje
  over((await jako(A, 'select public.vyuctovani_novy_klic()')).chyba && (await jako(A, 'select public.vyuctovani_stav()')).chyba, 'klíč a stav vyúčtování jen správce');
  r = await jako(S, 'select public.vyuctovani_novy_klic() as k');
  const klicV = r.rows?.[0]?.k || '';
  const hashV = (await db.query("select hash from public.vyuctovani_klic where id = 'email'")).rows[0]?.hash;
  over(/^mkv_[0-9a-f]{64}$/.test(klicV) && hashV === createHash('sha256').update(klicV).digest('hex'), 'klíč pro vyúčtování: v databázi jen otisk', klicV);
  r = await jako(S, 'select public.vyuctovani_stav() as v');
  over(r.rows?.[0]?.v?.klic === true && r.rows[0].v.pocet === 1 && r.rows[0].v.posledni_obdobi === '2026-10-01', 'stav vyúčtování pro správce', JSON.stringify(r));
  over(!(await jako(S, 'select public.novy_klic_bota()')).chyba && (await db.query("select count(*)::int n from public.bot_klic where id = 'panel'")).rows[0].n === 1,
    'klíč bota tržeb funguje dál vedle klíče vyúčtování');
  over((await jako(A, 'select * from public.vyuctovani_klic')).chyba && (await jako(S, 'select * from public.vyuctovani_klic')).chyba, 'klíč skriptu nikdo nepřečte (ani správce)');
  // stará funkce sklad_pohyb zůstává (starší verze appky) a stejný pohyb_id nezapíše podruhé ani novou funkcí
  const pid = '00000000-0000-4000-8000-0000000000aa';
  await jako(A, 'select public.sklad_pohyb($1, -1, null, $2)', [pena, pid]);
  r = await jako(A, 'select public.sklad_zapis($1, -1, null, $2) as v', [pena, pid]);
  over(Number(r.rows?.[0]?.v?.skladem) === 3 && await pocet(A, `select * from public.sklad_pohyb where id = '${pid}'`) === 1, 'stará i nová funkce: pohyb jen jednou', JSON.stringify(r));

  // Od koho chodí faktury (db/042): adresa jen v databázi, vidí a mění ji správce
  over((await jako(A, 'select public.vyuctovani_odesilatel()')).chyba && (await jako(A, "select public.vyuctovani_odesilatel('x@y.cz')")).chyba, 'odesílatele faktur zaměstnanec nevidí ani nemění');
  over((await jako(S, 'select public.vyuctovani_odesilatel() as v')).rows?.[0]?.v === null, 'odesílatel zatím není');
  over((await jako(S, "select public.vyuctovani_odesilatel('  Faktury@Dodavatel.TEST ') as v")).rows?.[0]?.v === 'faktury@dodavatel.test', 'správce odesílatele uloží (malými písmeny)');
  over((await jako(S, 'select public.vyuctovani_odesilatel() as v')).rows?.[0]?.v === 'faktury@dodavatel.test', 'uložený odesílatel se vrátí');
  over((await jako(S, "select public.vyuctovani_odesilatel('neni adresa')")).chyba, 'nesmyslná adresa neprojde');
  over((await jako(S, 'select * from public.vyuctovani_nastaveni')).chyba, 'tabulku nastavení nikdo nečte přímo');

  // PDF faktur ve vlastním úložišti jen pro správce
  over((await db.query("select allowed_mime_types, file_size_limit from storage.buckets where id = 'doklady'")).rows.every((x) => x.allowed_mime_types.join() === 'application/pdf,image/jpeg,image/png,image/webp,application/xml,text/xml' && Number(x.file_size_limit) === 20971520), 'úložiště doklady: PDF, fotky a ISDOC do 20 MB');
  over((await jako(A, "insert into storage.objects (bucket_id, name) values ('doklady', 'vyuctovani/2026999.pdf')")).chyba, 'zaměstnanec do dokladů nenahraje');
  over(!(await jako(S, "insert into storage.objects (bucket_id, name) values ('doklady', 'vyuctovani/2026999.pdf')")).chyba, 'správce do dokladů nahraje');
  over(await pocet(A, "select * from storage.objects where bucket_id = 'doklady'") === 0 && await pocet(S, "select * from storage.objects where bucket_id = 'doklady'") === 1, 'doklady vidí jen správce');

  await db.exec(`delete from public.vyuctovani; delete from public.zarizeni; delete from public.meridlo_odecet; delete from public.vyuctovani_klic; delete from public.vyuctovani_nastaveni;
    delete from storage.objects where bucket_id = 'doklady'; delete from public.dil where okruh = 'chemie';`);
}

// ---------- Upozornění na nestandardní výkyvy energií (db/043, Michal 12. 12.) ----------
{
  const d = (await db.query(`select current_date::text dnes,
      (current_date - 40)::text m40, (current_date - 30)::text m30, (current_date - 23)::text m23, (current_date - 16)::text m16,
      (current_date - 9)::text m9, (current_date - 2)::text m2, (current_date - 1)::text m1,
      (date_trunc('month', current_date) - interval '2 months')::date::text m0,
      (date_trunc('month', current_date) - interval '1 month')::date::text m0p1,
      (date_trunc('month', current_date) - interval '3 months')::date::text m0m1,
      (date_trunc('month', current_date) - interval '6 months')::date::text m0m4,
      (date_trunc('month', current_date) - interval '14 months')::date::text loni,
      (date_trunc('month', current_date) - interval '13 months')::date::text lonip1`)).rows[0];
  const vymaz = () => db.exec('delete from public.hlidac; delete from public.vyuctovani; delete from public.meridlo_odecet; delete from public.odecet;');
  const klice = async () => (await db.query('select klic from public.hlidac order by klic')).rows.map((r) => r.klic);
  over((await db.query("select public.cislo_cs(4.326) a, public.cislo_cs(905, 0) b, public.cislo_cs(6.1) c, public.cislo_cs(null) e")).rows[0].a === '4,33', 'čísla česky');
  over(JSON.stringify((await db.query("select public.cislo_cs(905.4, 0) b, public.cislo_cs(6.10) c")).rows[0]) === '{"b":"905","c":"6,1"}', 'čísla česky bez nul');

  // Vodoměr: neobvykle vysoká spotřeba mezi odečty a voda bez provozu
  await vymaz();
  await db.query("insert into public.odecet (misto_id, datum, mth) values ('box1', $1, 0), ('box1', $2, 500), ('box1', $3, 500)", [d.m40, d.m1, d.dnes]);
  for (const [datum, stav] of [[d.m30, 2000], [d.m23, 2070], [d.m16, 2140], [d.m9, 2210], [d.m2, 2420], [d.m1, 2425], [d.dnes, 2428]]) {
    await db.query("insert into public.meridlo_odecet (meridlo, datum, stav) values ('voda', $1, $2)", [datum, stav]);
  }
  over(JSON.stringify(await klice()) === JSON.stringify([`vykyv:bezprovozu:${d.dnes}`, `vykyv:voda:${d.m2}`]), 'vodoměr: víc vody, než odpovídá provozu, a voda bez provozu se ohlásí', JSON.stringify(await klice()));
  const t = (await db.query("select nazev, text from public.hlidac where klic like 'vykyv:voda:%'")).rows[0];
  over(t?.nazev === '💧 Voda navíc: o 140 m³ víc, než odpovídá provozu' && /: 210 m³ při 90 mth, podle provozu by to mělo být 70 m³\. Zkontroluj únik/.test(t.text), 'text výkyvu vodoměru', JSON.stringify(t));
  over((await db.query("select count(*)::int n from public.hlidac where odeslano = false or odeslano = true")).rows[0].n === 2, 'výkyvy jsou v hlídači');

  // Vyúčtování: zdražení, spotřeba na motohodinu proti loňsku, faktura proti vodoměru
  await vymaz();
  await db.query("insert into public.odecet (misto_id, datum, mth) values ('box1', $1, 0), ('box1', $2, 100), ('box1', $3, 1000), ('box1', $4, 1100)", [d.loni, d.lonip1, d.m0, d.m0p1]);
  await db.query("insert into public.meridlo_odecet (meridlo, datum, stav) values ('voda', $1, 5000), ('voda', $2, 5100)", [d.m0, d.m0p1]);
  const faktura = (cislo, obdobi, kwh, cena, m3) => db.query(`insert into public.vyuctovani (cislo, obdobi, elektrina_kwh, elektrina_kc, elektrina_sprava_kc, voda_m3, voda_kc, teplo_gj, teplo_kc)
    values ($1, $2::date, $3::numeric, $3::numeric * $4::numeric, $3::numeric * 1.75, $5::numeric, $5::numeric * 13.33, 3, 1830)`, [cislo, obdobi, kwh, cena, m3]);
  await faktura('L', d.loni, 500, 4, 60);
  await faktura('P', d.m0m1, 600, 4, 60);
  over((await klice()).length === 0, 'starší vyúčtování bez výkyvů nic nehlásí', JSON.stringify(await klice()));
  const vykyvy = (await db.query("select public.vykyvy_vyuctovani((select id from public.vyuctovani where cislo = 'L')) v")).rows[0].v;
  over(Array.isArray(vykyvy) && vykyvy.length === 0, 'vyúčtování bez předchozích: žádný výkyv', JSON.stringify(vykyvy));
  await faktura('N', d.m0, 800, 4.6, 60);
  over(JSON.stringify(await klice()) === JSON.stringify([`vykyv:cena:elektrina:${d.m0}`, `vykyv:spotreba:kwh:${d.m0}`, `vykyv:vodomer:${d.m0}`]),
    'nové vyúčtování: zdražení, spotřeba proti loňsku a nesedící vodoměr', JSON.stringify(await klice()));
  const texty = Object.fromEntries((await db.query('select klic, nazev, text from public.hlidac')).rows.map((r) => [r.klic.split(':')[1], `${r.nazev} | ${r.text}`]));
  over(/^⚡ Silová elektřina zdražila o 15 % \| .*: 4,6 Kč\/kWh, předtím 4 Kč\/kWh\./.test(texty.cena), 'text zdražení', texty.cena);
  over(/^⚡ Elektřina: o 60 % víc na motohodinu \| .*: 8 kWh\/mth, loni 5 kWh\/mth\./.test(texty.spotreba), 'text spotřeby proti loňsku', texty.spotreba);
  over(/^💧 Faktura za vodu nesedí s vodoměrem \| .*: fakturováno 60 m³, vodoměr 100 m³ \(o 40 m³ míň\)\./.test(texty.vodomer), 'text faktury proti vodoměru', texty.vodomer);
  // Stejná čísla znovu (skript Gmailu pošle fakturu podruhé) nic nehlásí; starší měsíc zpětně taky ne
  await db.exec('delete from public.hlidac');
  await db.query("update public.vyuctovani set pdf = 'vyuctovani/N.pdf', zdroj = 'email' where cislo = 'N'");
  await faktura('S', d.m0m4, 600, 9, 60);
  over((await klice()).length === 0, 'opakovaná faktura a starší měsíc zpětně nic nehlásí', JSON.stringify(await klice()));
  // Chyba ve výpočtu výkyvů zápis nezastaví
  over(!(await jako(S, "insert into public.vyuctovani (cislo, obdobi, elektrina_kwh, elektrina_kc) values ('X', $1, 0, 100)", [d.m0p1])).chyba, 'vyúčtování s nulou se zapíše');
  await vymaz();
}

// ---------- Hlídání vody: test úniku a odečty proti provozu (db/044, Michal 12. 12.) ----------
{
  const vymaz = () => db.exec('delete from public.hlidac; delete from public.vodomer_test; delete from public.meridlo_odecet; delete from public.odecet;');
  const klice = async () => (await db.query('select klic from public.hlidac order by klic')).rows.map((x) => x.klic);
  const D = {};
  for (let k = -30; k <= 0; k += 1) D[k] = (await db.query('select (current_date + $1::int)::text d', [k])).rows[0].d;

  // Test úniku: zaměstnanec začne a ukončí, teče → hlídač; podpis
  await vymaz();
  const t1 = '00000000-0000-4000-8000-00000000a001';
  let q = await jako(A, "insert into public.vodomer_test (id, zacatek, stav_zacatek) values ($1, now() - interval '40 minutes', 8000)", [t1]);
  over(!q.chyba, 'zaměstnanec začne test úniku', q.chyba);
  q = await jako(A, "update public.vodomer_test set konec = now() - interval '10 minutes', stav_konec = 8000.025, boxy_staly = true, poznamka = 'zavřená osmóza' where id = $1", [t1]);
  over(!q.chyba, 'zaměstnanec ukončí test úniku', q.chyba);
  const h1 = (await db.query('select klic, nazev, text from public.hlidac')).rows;
  over(h1.length === 1 && h1[0].klic === `vykyv:test:${t1}` && h1[0].nazev === '🚨 Test úniku: teče 50 l za hodinu'
    && /: 25 l za 30 min, i když nic nejelo \(≈ 1,2 m³ za den\)\. zavřená osmóza\. Zavírej postupně/.test(h1[0].text), 'test úniku, kde teče, se ohlásí', JSON.stringify(h1));
  const p1 = (await db.query('select zapsal, ukoncil from public.vodomer_test where id = $1', [t1])).rows[0];
  over(p1.zapsal === A && p1.ukoncil === A, 'podpis testu úniku', JSON.stringify(p1));
  await db.exec('delete from public.hlidac');
  q = await jako(B, "update public.vodomer_test set poznamka = 'zavřená osmóza a změkčovač' where id = $1", [t1]);
  const p2 = (await db.query('select zapsal, ukoncil, poznamka from public.vodomer_test where id = $1', [t1])).rows[0];
  over(!q.chyba && (await klice()).length === 0 && p2.zapsal === A && p2.ukoncil === A && p2.poznamka === 'zavřená osmóza a změkčovač',
    'oprava poznámky hotového testu nic nehlásí a podpis nemění', JSON.stringify([q.chyba, p2, await klice()]));
  await jako(B, "insert into public.vodomer_test (zacatek, stav_zacatek, konec, stav_konec, boxy_staly) values (now() - interval '30 minutes', 8001, now(), 8001.2, false)");
  q = await jako(B, "insert into public.vodomer_test (zacatek, stav_zacatek, konec, stav_konec, boxy_staly) values (now() - interval '30 minutes', 8002, now(), 8002.002, true)");
  over(!q.chyba && (await klice()).length === 0, 'test, kde někdo myl nebo skoro neteče, nic nehlásí', JSON.stringify([q.chyba, await klice()]));
  over(Boolean((await jako(B, "insert into public.vodomer_test (zacatek, stav_zacatek, konec, stav_konec, boxy_staly) values (now(), 8003, now() - interval '1 minute', 8003, true)")).chyba), 'konec testu před začátkem neprojde');
  over(Boolean((await jako(B, "insert into public.vodomer_test (zacatek, stav_zacatek, konec, stav_konec, boxy_staly) values (now() - interval '10 minutes', 8003, now(), 8002, true)")).chyba), 'stav na konci menší než na začátku neprojde');
  const oblastiN = (await db.query('select oblasti from public.osoba where id = $1', [N])).rows[0].oblasti;
  await db.query("update public.osoba set oblasti = '{servis}' where id = $1", [N]);
  const nNahled = await jako(N, 'select count(*)::int n from public.vodomer_test');
  over(nNahled.rows?.[0]?.n === 3, 'nahlížení servisu testy vidí', JSON.stringify(nNahled));
  await db.query("update public.osoba set oblasti = '{kalendar}' where id = $1", [N]);
  over((await jako(N, 'select count(*)::int n from public.vodomer_test')).rows?.[0]?.n === 0, 'nahlížení bez servisu testy nevidí');
  over(Boolean((await jako(N, 'insert into public.vodomer_test (zacatek, stav_zacatek) values (now(), 1)')).chyba), 'nahlížení test nezapíše');
  await db.query('update public.osoba set oblasti = $2 where id = $1', [N, oblastiN]);
  over(Boolean((await jako(BR, 'insert into public.vodomer_test (zacatek, stav_zacatek) values (now(), 1)')).chyba), 'brigádník test nezapíše');
  over((await jako(BR, 'select * from public.vodomer_test')).rows?.length === 0, 'brigádník testy nevidí');
  over(Boolean((await jako(null, 'select * from public.vodomer_test')).chyba), 'veřejný klíč testy nevidí');
  const t2 = '00000000-0000-4000-8000-00000000a002';
  await jako(B, 'insert into public.vodomer_test (id, zacatek, stav_zacatek) values ($1, now(), 8004)', [t2]);
  over((await jako(A, 'delete from public.vodomer_test where id = $1', [t2])).pocet === 0, 'cizí rozběhnutý test nesmaže');
  over((await jako(B, 'delete from public.vodomer_test where id = $1', [t2])).pocet === 1, 'svůj rozběhnutý test zruší');
  over((await jako(A, 'delete from public.vodomer_test where id = $1', [t1])).pocet === 0, 'hotový test zaměstnanec nesmaže');
  over((await jako(S, 'delete from public.vodomer_test where id = $1', [t1])).pocet === 1, 'správce test smaže');

  // Odečty proti provozu: 14 čistých dní (mytí 500 l na motohodinu, mimo mytí 1 m³ za den), motohodiny denně od robota
  await vymaz();
  const zapisDen = async (k, mth, stav, { motohodiny = true, voda = true } = {}) => {
    if (motohodiny) await db.query("insert into public.odecet (misto_id, datum, mth, zdroj) values ('box1', $1, $2, 'robot')", [D[k], mth]);
    if (voda) await db.query("insert into public.meridlo_odecet (meridlo, datum, stav) values ('voda', $1, $2)", [D[k], stav]);
  };
  const mthDen = [10, 20, 15, 25, 12, 18, 30, 8, 22, 16, 14, 26, 11, 19];
  let mth = 1000;
  let stav = 5000;
  await zapisDen(-20, mth, stav);
  for (let k = 0; k < mthDen.length; k += 1) {
    mth += mthDen[k];
    stav += 1 + 0.5 * mthDen[k];
    await zapisDen(-19 + k, mth, stav);
  }
  over((await klice()).length === 0, 'čisté dny nic nehlásí', JSON.stringify(await klice()));
  const md = (await db.query('select round(zaklad, 6)::text zaklad, round(na_mth, 6)::text na_mth, n, dni, spolehlive from public.voda_model($1::date, 90)', [D[-6]])).rows[0];
  over(Number(md.zaklad) === 1 && Number(md.na_mth) === 0.5 && md.n === 14 && md.dni === 14 && md.spolehlive === true, 'model vody v databázi', JSON.stringify(md));
  over((await db.query('select spolehlive from public.voda_model($1::date, 90)', [D[-15]])).rows[0].spolehlive === false, 'model z málo dní není spolehlivý');
  // Den s vodou navíc, motohodiny už jsou → hned
  mth += 15;
  stav += 1 + 7.5 + 6;
  await zapisDen(-5, mth, stav);
  over(JSON.stringify(await klice()) === JSON.stringify([`vykyv:voda:${D[-5]}`]), 'víc vody, než odpovídá provozu, se ohlásí hned', JSON.stringify(await klice()));
  const t3 = (await db.query('select nazev, text from public.hlidac')).rows[0];
  over(t3.nazev === '💧 Voda navíc: o 6 m³ víc, než odpovídá provozu' && /: 14,5 m³ při 15 mth, podle provozu by to mělo být 8,5 m³\. Zkontroluj únik/.test(t3.text), 'text vody navíc', JSON.stringify(t3));
  await db.exec('delete from public.hlidac');
  for (const [k, m] of [[-4, 18], [-3, 12]]) {
    mth += m;
    stav += 1 + 0.5 * m;
    await zapisDen(k, mth, stav);
  }
  over((await klice()).length === 0, 'běžné dny po výkyvu nic nehlásí', JSON.stringify(await klice()));
  // Ráno odečet vody, motohodiny ještě nejsou (robot čte večer): nic; večerní kontrola už s motohodinami ohlásí
  mth += 16;
  stav += 1 + 8 + 8;
  await zapisDen(-2, mth, stav, { motohodiny: false });
  over((await klice()).length === 0, 'ráno bez motohodin nic (není to skok)', JSON.stringify(await klice()));
  await zapisDen(-2, mth, stav, { voda: false });
  over((await db.query('select public.voda_kontrola() n')).rows[0].n === 2, 'večerní kontrola s motohodinami ohlásí den i týden');
  over(JSON.stringify(await klice()) === JSON.stringify(['vykyv:tyden', `vykyv:voda:${D[-2]}`]), 'klíče večerní kontroly', JSON.stringify(await klice()));
  const t4 = (await db.query("select nazev, text from public.hlidac where klic = 'vykyv:tyden'")).rows[0];
  over(t4.nazev === '📈 Posledních 6 dní teče o 14 m³ víc vody, než odpovídá provozu' && /: 65,5 m³ při 91 mth, podle provozu 51,5 m³ \(≈ 2,3 m³ za den navíc\)\./.test(t4.text),
    'text týdne', JSON.stringify(t4));
  over((await db.query('select public.voda_kontrola() n')).rows[0].n === 0, 'podruhé večerní kontrola nic nehlásí');
  // Bez motohodin: skok proti obvyklé spotřebě za den
  await vymaz();
  for (const [k, s_] of [[-10, 100], [-9, 110], [-8, 120], [-7, 130], [-6, 160]]) await db.query("insert into public.meridlo_odecet (meridlo, datum, stav) values ('voda', $1, $2)", [D[k], s_]);
  over(JSON.stringify(await klice()) === JSON.stringify([`vykyv:interval:${D[-6]}`]), 'bez motohodin se ohlásí 3× víc vody za den', JSON.stringify(await klice()));
  over((await db.query('select nazev from public.hlidac')).rows[0].nazev === '💧 Vodoměr: 3× víc vody za den než obvykle', 'text skoku');
  // Odečty starší než 14 dní nic nehlásí ani večer
  await vymaz();
  for (const [k, s_] of [[-30, 100], [-29, 110], [-28, 120], [-27, 130], [-26, 160]]) await db.query("insert into public.meridlo_odecet (meridlo, datum, stav) values ('voda', $1, $2)", [D[k], s_]);
  over((await klice()).length === 0 && (await db.query('select public.voda_kontrola() n')).rows[0].n === 0, 'staré odečty zpětně nic nehlásí');
  await vymaz();
}

// ---------- 045: kdo byl který den v práci (hříšníci rutiny pro všechny, Michal 12. 12.) ----------
{
  const vPraci = async (uid, od = den(-60)) => jako(uid, 'select den::text as den, osoba_id from public.rutina_v_praci($1, $2)', [od, dnes]);
  for (const [kdo, posun] of [[B, -3], [B, -50], [A, -4]]) {
    await db.query("insert into public.dochazka (osoba_id, den, prichod, odchod) values ($1, $2::date, ($2::date + time '08:00') at time zone 'Europe/Prague', ($2::date + time '12:00') at time zone 'Europe/Prague')", [kdo, den(posun)]);
  }
  let v = await vPraci(A);
  over(!v.chyba && v.rows.some((x) => x.osoba_id === B && x.den === den(-3)), 'zaměstnanec vidí, kdy byl v práci kolega', v.chyba || JSON.stringify(v.rows));
  over(!v.chyba && v.rows.every((x) => Object.keys(x).join() === 'den,osoba_id'), 'jen den a člověk, žádné časy', JSON.stringify(v.rows?.[0]));
  over(!v.chyba && !v.rows.some((x) => x.den === den(-50)), 'nejvýš 40 dní dozadu', JSON.stringify(v.rows));
  over(!v.chyba && v.rows.filter((x) => x.osoba_id === B && x.den === den(-3)).length === 1, 'každý den a člověk jen jednou');
  v = await vPraci(S);
  over(!v.chyba && v.rows.some((x) => x.osoba_id === A && x.den === den(-4)), 'správce taky', v.chyba);
  for (const [uid, popis] of [[N, 'nahlížející bez rutiny'], [T, 'nahlížející tržeb'], [E, 'prošlý přístup'], [Z, 'čekající žádost']]) {
    v = await vPraci(uid);
    over(!v.chyba && v.rows.length === 0, `${popis} nic nevidí`, v.chyba || JSON.stringify(v.rows));
  }
  v = await vPraci(null);
  over(Boolean(v.chyba), 'veřejný klíč funkci nezavolá', JSON.stringify(v.rows));
  await db.query('delete from public.dochazka where den in ($1, $2, $3) and osoba_id in ($4, $5)', [den(-3), den(-50), den(-4), A, B]);
}

// ---------- 046: záloha dat webu (Michal 12. 12.: „Udělej to neprůstřelný i s daty“, „účty všech lidí a flotil s galeriemi“) ----------
{
  await db.exec(sql('db/046_zaloha_webu.sql'));   // po znovu puštěné 014 výš (vrací starou zaloha_zapis a zaloha_data)
  await db.exec(sql('db/046_zaloha_webu.sql'));   // jde pustit znovu
  const zapis = (p) => jakoSluzba('select public.zaloha_zapis($1::jsonb)', [JSON.stringify(p)]);
  const odeslane = async () => (await db.query("select body, headers from net.odeslane where body ->> 'akce' = 'zalohuj_web' order by id")).rows;
  const spust = async (dohnat) => (await db.query('select public.zaloha_web_spust_planovane($1) as id', [dohnat])).rows[0].id;
  let r = await zapis({ web_data_pokus: '2026-12-12T02:47:00Z', web_data_uspech: '2026-12-12T02:48:30Z', web_data_radku: 1234, web_data_tabulek: 29,
    web_data_velikost: 456789, web_data_disk: '2026-12-12T02:48:20Z', web_data_supabase: '2026-12-12T02:48:10Z', web_fotky: 812, web_fotky_zbyva: 300,
    web_fotky_chyba: null, web_data_chyba: null, web_server: '1.43.0', disk_verze: 2 });
  over(!r.chyba, 'funkce zaloha zapíše stav dat webu', r.chyba);
  r = await jako(S, 'select web_data_radku, web_fotky, web_fotky_zbyva, web_server, disk_verze from public.zaloha_stav');
  over(JSON.stringify(r.rows?.[0]) === JSON.stringify({ web_data_radku: 1234, web_fotky: 812, web_fotky_zbyva: 300, web_server: '1.43.0', disk_verze: 2 }), 'správce vidí stav dat webu', JSON.stringify(r));
  r = await jako(A, 'select web_data_radku from public.zaloha_stav');
  over(!r.chyba && !r.rows.length, 'zaměstnanec stav záloh nevidí', JSON.stringify(r));
  r = await jako(S, "select public.zaloha_zapis('{}'::jsonb)");
  over(Boolean(r.chyba), 'appka stav záloh sama nezapíše');
  // úložiště „zalohy“: soukromé, a jeho soubory nejdou do zálohy servisu (jinak by se zálohovaly dvakrát)
  const b = (await db.query("select public from storage.buckets where id = 'zalohy'")).rows[0];
  over(b && b.public === false, 'úložiště zalohy je soukromé', JSON.stringify(b));
  await db.query("insert into storage.objects (bucket_id, name, metadata) values ('zalohy', 'web/web-zaloha-2026-12-12-0347.json.gz', '{\"size\": 5}')");
  r = await jakoSluzba('select public.zaloha_data() as z');
  over(!r.rows[0].z.soubory.some((x) => x.bucket === 'zalohy') && r.rows[0].z.soubory.some((x) => x.bucket === 'fotky'), 'zálohy webu nejdou do seznamu souborů servisu', JSON.stringify(r.rows[0].z.soubory.map((x) => x.bucket)));
  await db.query("delete from storage.objects where bucket_id = 'zalohy'");
  // plánovač: celá záloha v noci, dohánění jen když je co
  if (!(await db.query("select 1 from vault.secrets where name = 'zaloha_planovac'")).rows.length) {
    await db.query("select vault.create_secret($1, 'zaloha_planovac', '')", ['p'.repeat(64)]);
  }
  const klicPlanovace = (await db.query("select decrypted_secret k from vault.decrypted_secrets where name = 'zaloha_planovac'")).rows[0].k;
  const pred = (await odeslane()).length;
  over(Boolean(await spust(false)), 'noční záloha dat webu se zavolá');
  let o = (await odeslane()).slice(pred);
  over(o.length === 1 && JSON.stringify(o[0].body) === JSON.stringify({ akce: 'zalohuj_web', dohnat: false, planovane: true }) && o[0].headers.Authorization === `Bearer ${klicPlanovace}`,
    'volá funkci zaloha s klíčem plánovače', JSON.stringify(o));
  const nastav = (p) => db.query('update public.zaloha_stav set web_data_pokus = $1, web_data_uspech = $2, web_fotky_zbyva = $3 where id = 1', p);
  const hod = (h) => new Date(Date.now() - h * 3600e3).toISOString();
  await nastav([hod(2), hod(2), 300]);
  over(Boolean(await spust(true)), 'fotky zbývají → dohánění');
  o = (await odeslane()).at(-1);
  over(o.body.dohnat === true, 'dohánění jen fotky', JSON.stringify(o.body));
  await nastav([hod(0.2), hod(0.2), 300]);
  over((await spust(true)) === null, 'těsně po noční záloze se nedohání');
  await nastav([hod(2), hod(2), 0]);
  over((await spust(true)) === null, 'nic nezbývá → nic se nevolá');
  await nastav([hod(7), hod(31), 0]);
  over(Boolean(await spust(true)) && (await odeslane()).at(-1).body.dohnat === false, 'noční nevyšla → celá znovu (nejdřív po 6 hodinách)');
  await nastav([hod(2), hod(31), 0]);
  over((await spust(true)) === null, 'nevyšla, ale zkoušelo se před 2 hodinami → zatím ne');
  r = await jako(S, 'select public.zaloha_web_spust_planovane(false)');
  over(Boolean(r.chyba), 'appka plánovač zálohy webu přímo nespustí');
  // hlídač záloh: jednou denně jedno upozornění se vším, co nejde
  const hlidac = async () => (await db.query("select nazev, text from public.hlidac where klic = 'zaloha:denni' order by vytvoreno")).rows;
  await db.query("delete from public.hlidac where klic = 'zaloha:denni'");
  await db.query("update public.zaloha_stav set posledni_pokus = now() - interval '5 hours', web_chyba = null, web_data_pokus = now() - interval '5 hours', web_data_uspech = now() - interval '5 hours', web_data_chyba = null, web_fotky_chyba = null where id = 1");
  over((await db.query('select public.zaloha_kontrola() n')).rows[0].n === 0 && !(await hlidac()).length, 'všechno v pořádku → nic');
  const STARY = 'Skript zálohy na Google Disku je starý – data webu a fotky z galerií na Disk zatím nejdou.';
  await db.query("update public.zaloha_stav set web_chyba = 'Server webu zálohy zatím nepřijímá (čeká se na novou verzi serveru).', web_data_chyba = $1, web_fotky_chyba = $1 where id = 1", [STARY]);
  over((await db.query('select public.zaloha_kontrola() n')).rows[0].n === 1, 'něco nejde → jedno upozornění');
  let h = await hlidac();
  over(h.length === 1 && h[0].nazev === 'Zálohy: něco nejde' && h[0].text === `Kopie zálohy servisu na serveru webu: Server webu zálohy zatím nepřijímá (čeká se na novou verzi serveru). · ${STARY}`,
    'text: co nejde, stejné věci jen jednou', JSON.stringify(h));
  over((await db.query('select public.zaloha_kontrola() n')).rows[0].n === 0 && (await hlidac()).length === 1, 'podruhé do 20 hodin nic');
  await db.query("delete from public.hlidac where klic = 'zaloha:denni'");
  await db.query("update public.zaloha_stav set web_chyba = null, web_data_chyba = null, web_fotky_chyba = null, web_data_uspech = now() - interval '40 hours' where id = 1");
  await db.query('select public.zaloha_kontrola()');
  h = await hlidac();
  over(h.length === 1 && /^Data webu \(Klub, firmy, galerie\) se nezálohují, poslední povedená \d+\. \d+\.\.$/.test(h[0].text), 'data webu se 40 hodin nezálohují → upozornění', JSON.stringify(h));
  await db.query("delete from public.hlidac where klic = 'zaloha:denni'");
  await db.query("update public.zaloha_stav set web_data_pokus = null, web_data_uspech = null where id = 1");
  over((await db.query('select public.zaloha_kontrola() n')).rows[0].n === 0, 'záloha dat webu ještě nikdy neběžela → nic');
  r = await jako(S, 'select public.zaloha_kontrola()');
  over(Boolean(r.chyba), 'appka kontrolu záloh přímo nespustí');
}

// ---------- 048: posyp jen jednou – karta Posyp a „Posypat kolem boxů“ v rutině se odkliknou navzájem (Michal 12. 12.) ----------
{
  await db.exec(sql('db/048_rutina_posyp_jednou.sql'));
  await db.exec(sql('db/048_rutina_posyp_jednou.sql'));   // jde pustit znovu
  await db.exec(`delete from public.posyp_vyzva; delete from public.posyp;
    delete from public.rutina_zapis where polozka_id in ('posyp_boxy', 'posyp_box5', 'kose') and den = public.dnes();
    update public.rutina_polozka set aktivni = true where id = 'posyp_boxy';`);
  const tik = async (id = 'posyp_boxy') => (await db.query('select * from public.rutina_zapis where den = public.dnes() and polozka_id = $1', [id])).rows[0];
  const posypy = async () => (await db.query("select * from public.posyp where druh = 'posyp' order by kdy")).rows;
  await db.query("insert into public.dochazka (osoba_id, den, prichod) values ($1, public.dnes(), now() - interval '5 minutes')", [A]);
  let r = await jako(A, "select public.posyp_vyzvat('prichod', -3) v");
  over(r.rows?.[0]?.v?.stav === 'ceka', 'posyp+rutina: výzva čeká', JSON.stringify(r));

  // Posypáno na kartě → v rutině odkliknuté „Posypat kolem boxů“ (Box 5 zůstává)
  r = await jako(A, "insert into public.posyp (druh, duvod, teplota) values ('posyp', 'mrzne', -3) returning id, kdy");
  const pos = r.rows?.[0];
  let t = await tik();
  over(t?.vysledek === 'ok' && t.zapsal === A && t.poznamka === 'Posypáno na kartě Posyp' && +new Date(t.odklik) === +new Date(pos.kdy),
    'posyp+rutina: Posypáno na kartě odklikne v rutině Posypat kolem boxů (kdo a kdy)', JSON.stringify(t));
  over(!(await tik('posyp_box5')), 'posyp+rutina: Box 5 se neodklikne (jiné místo)');
  over((await posypy()).length === 1, 'posyp+rutina: odkliknutí z karty nezaloží druhý posyp');
  await jako(A, 'delete from public.posyp where id = $1', [pos.id]);
  over(!(await tik()), 'posyp+rutina: zrušený posyp zruší i odkliknutí v rutině');

  // Odkliknutí v rutině → posyp (vyřídí výzvu), zrušené odkliknutí ho smaže
  r = await jako(B, "insert into public.rutina_zapis (den, polozka_id, misto_id, vysledek) values (public.dnes(), 'posyp_boxy', 'mycka', 'ok')");
  over(!r.chyba, 'posyp+rutina: odkliknutí v rutině projde', r.chyba);
  let p = await posypy();
  let v = (await db.query("select * from public.posyp_vyzva where den = public.dnes() and slot = 'prichod'")).rows[0];
  over(p.length === 1 && p[0].duvod === 'rutina' && p[0].zapsal === B && v.stav === 'posypano' && v.vyridil === B,
    'posyp+rutina: odkliknutí v rutině zapíše posyp a vyřídí výzvu na kartě', JSON.stringify({ p, v }));
  over(!(await tik()).poznamka, 'posyp+rutina: odkliknutí v rutině zůstane, jak bylo');
  await jako(B, "delete from public.rutina_zapis where den = public.dnes() and polozka_id = 'posyp_boxy'");
  v = (await db.query("select * from public.posyp_vyzva where den = public.dnes() and slot = 'prichod'")).rows[0];
  over((await posypy()).length === 0 && v.stav === 'ceka', 'posyp+rutina: zrušené odkliknutí smaže posyp a výzva zase čeká');

  // Problém v rutině posyp nezapíše, oprava na ✓ ano; posyp před chvílí → druhý nevznikne
  await jako(B, "insert into public.rutina_zapis (den, polozka_id, misto_id, vysledek, poznamka) values (public.dnes(), 'posyp_boxy', 'mycka', 'problem', 'Došla sůl')");
  over((await posypy()).length === 0, 'posyp+rutina: problém (došla sůl) posyp nezapíše');
  await jako(B, "update public.rutina_zapis set vysledek = 'ok' where den = public.dnes() and polozka_id = 'posyp_boxy'");
  over((await posypy()).length === 1, 'posyp+rutina: oprava na ✓ posyp zapíše');
  await jako(B, "update public.rutina_zapis set poznamka = 'jo' where den = public.dnes() and polozka_id = 'posyp_boxy'");
  over((await posypy()).length === 1, 'posyp+rutina: další úprava odkliknutí druhý posyp nezaloží');
  await db.exec("delete from public.rutina_zapis where den = public.dnes() and polozka_id = 'posyp_boxy'; delete from public.posyp;");
  await jako(A, "insert into public.posyp (druh, duvod) values ('posyp', 'snezi')");
  await db.query("delete from public.rutina_zapis where den = public.dnes() and polozka_id = 'posyp_boxy'");
  await jako(B, "insert into public.rutina_zapis (den, polozka_id, misto_id, vysledek) values (public.dnes(), 'posyp_boxy', 'mycka', 'ok')");
  over((await posypy()).length === 1, 'posyp+rutina: posyp před chvílí už je → z rutiny druhý nevznikne');

  // Není třeba sypat ani odhrnutí rutinu neodklikají; vypnutá položka taky ne; jiné položky nic
  await db.exec("delete from public.rutina_zapis where den = public.dnes() and polozka_id = 'posyp_boxy'; delete from public.posyp;");
  await jako(A, "insert into public.posyp (druh, duvod) values ('nesypat', 'mrzne')");
  await jako(A, "insert into public.posyp (druh, duvod) values ('odhrnuti', 'snezi')");
  over(!(await tik()), 'posyp+rutina: Není třeba sypat ani odhrnutí rutinu neodkliknou');
  await jako(A, "insert into public.rutina_zapis (den, polozka_id, misto_id, vysledek) values (public.dnes(), 'kose', 'mycka', 'ok')");
  over((await posypy()).length === 0, 'posyp+rutina: jiná položka rutiny posyp nezapíše');
  await db.query("update public.rutina_polozka set aktivni = false where id = 'posyp_boxy'");
  await jako(A, "insert into public.posyp (druh, duvod) values ('posyp', 'mrzne')");
  over(!(await tik()), 'posyp+rutina: vypnutou položku rutiny posyp neodklikne');
  await db.query("update public.rutina_polozka set aktivni = true where id = 'posyp_boxy'");

  // Nahlížející posyp nezapíše a odkliknutí mu neprojde – spojení nic neobchází
  await db.exec("delete from public.posyp; delete from public.rutina_zapis where den = public.dnes() and polozka_id in ('posyp_boxy', 'kose');");
  over(Boolean((await jako(N, "insert into public.posyp (druh, duvod) values ('posyp', 'mrzne')")).chyba) && !(await tik()), 'posyp+rutina: nahlížející nic nezapíše');
  await db.exec(`delete from public.posyp_vyzva; delete from public.posyp; delete from public.dochazka where odchod is null;
    delete from public.rutina_zapis where den = public.dnes() and polozka_id in ('posyp_boxy', 'kose');`);
}

// ---------- 049: náklady, archiv faktur, model spotřeby a trh (Michal 15. 12.) ----------
{
  const { VYCHOZI_SPOTREBA } = await import('../js/spotreba.js');
  const radky = (await db.query('select * from public.spotreba order by poradi')).rows;
  const cislo = (x) => (x == null ? null : Number(x));
  over(JSON.stringify(radky.map((r) => [r.klic, r.typ, r.skupina, r.nazev, cislo(r.hodnota), r.vzorec, r.mesice?.map(Number) ?? null, r.jednotka, r.medium, r.podle, cislo(r.prah), Number(r.kusu), Number(r.podil), r.voda_druh, r.zmekcena, r.zdroj, r.poznamka]))
    === JSON.stringify(VYCHOZI_SPOTREBA.map((r) => [r.klic, r.typ, r.skupina, r.nazev, r.hodnota, r.vzorec, r.mesice, r.jednotka, r.medium, r.podle, r.prah, r.kusu, r.podil, r.voda_druh, r.zmekcena, r.zdroj, r.poznamka])), 'výchozí model v databázi je stejný jako v appce');
  const tabulky = ['dodavatel', 'faktura', 'platba_zarazeni', 'spotreba', 'trh_cena', 'nalez', 'trh_den', 'trh_stav', 'faktura_posta'];
  for (const t of tabulky) {
    over((await jako(A, `select * from public.${t}`)).rows?.length === 0, `zaměstnanec nevidí ${t}`);
    over((await jako(null, `select * from public.${t}`)).chyba, `veřejný klíč nečte ${t}`);
  }
  over((await jako(A, "insert into public.faktura (doklad) values ('x|1')")).chyba, 'zaměstnanec fakturu nezapíše');
  over((await jako(S, "insert into public.dodavatel (klic, nazev, kategorie) values ('12345679', 'Hadice Test', 'servis')")).pocet === 1, 'správce zapíše dodavatele');
  r = await jako(S, "insert into public.faktura (doklad, dodavatel, cislo, obdobi, mena, kurz, zaklad, dph, celkem) values ('12345679|1', '12345679', '1', '2099-04-01', 'EUR', 25, 100, 0, 100), ('12345679|2', '12345679', '2', '2099-04-01', 'CZK', 1, null, null, 1210) returning zaklad_kc, celkem_kc, zmenil");
  over(r.rows?.[0] && Number(r.rows[0].celkem_kc) === 2500 && Number(r.rows[1].zaklad_kc) === 1210 && r.rows[0].zmenil === S, 'částky v korunách se spočítají samy, bez základu platí celá částka', JSON.stringify(r));
  over((await jako(S, "insert into public.faktura (doklad) values ('12345679|1')")).chyba?.includes('faktura_doklad_key'), 'stejná faktura se nezapíše dvakrát');
  over((await jako(S, "insert into public.faktura (doklad, obdobi) values ('a|1', '2099-04-15')")).chyba, 'období je první den měsíce');
  over((await jako(S, "insert into public.spotreba (klic, nazev) values ('Špatný klíč', 'x')")).chyba, 'klíč proměnné jen malá písmena, číslice a podtržítko');
  over((await jako(S, "update public.spotreba set hodnota = 12, zdroj = 'mereni' where klic = 'prutok'")).pocet === 1, 'správce změní proměnnou');
  await db.exec(sql('db/049_naklady_faktury.sql'));
  over(Number((await db.query("select hodnota from public.spotreba where klic = 'prutok'")).rows[0].hodnota) === 12, 'migrace podruhé Michalovu hodnotu nepřepíše');
  over((await jako(S, "insert into public.trh_den (den) values ('2099-01-01')")).chyba, 'denní data zapisuje jen funkce');
  over((await jako(A, "insert into public.meridlo_odecet (meridlo, datum, stav) values ('bouda', '2026-12-15', 100)")).pocet === 1, 'elektroměr v boudě jde zapsat');
  over((await jako(S, 'select public.faktury_stav() as v')).rows?.[0]?.v?.pocet === 2, 'stav archivu pro správce');
  over((await jako(A, 'select public.faktury_stav()')).chyba, 'stav archivu zaměstnanec nevidí');
  over((await jako(S, "select public.trh_spust('{}')")).chyba, 'plánované spuštění z appky nejde přímo');
  over(typeof (await jako(S, 'select public.trh_ted() as v')).rows?.[0]?.v !== 'undefined', 'správce spustí srovnání hned');
  const odeslano = (await db.query("select url, body, headers from net.odeslane where url like '%/trh' order by id desc limit 1")).rows[0];
  over(odeslano?.body?.planovane === true && /^Bearer [0-9a-f]{64}$/.test(odeslano?.headers?.Authorization || ''), 'spuštění jde do funkce trh s klíčem z trezoru', JSON.stringify(odeslano));
  over((await db.query('select public.trh_klic_plati($1) as v', [odeslano.headers.Authorization.slice(7)])).rows[0].v === true && (await db.query("select public.trh_klic_plati('nesmysl') as v")).rows[0].v === false, 'klíč plánovače se ověří');
}

// ---------- Modem na myčce a jeho data (053, Michal 15. 12.: „modem se vždy po několika přihlášeních deaktivuje“) ----------
{
  await db.exec(sql('db/053_modem_data.sql'));
  await db.exec(sql('db/053_modem_data.sql'));   // jde pustit znovu
  const nastav = (klic, hodnota) => db.query('insert into public.nastaveni (klic, hodnota) values ($1, $2::jsonb) on conflict (klic) do update set hodnota = excluded.hodnota', [klic, hodnota]);
  const modem = async () => (await db.query('select * from public.robot_modem where id = 1')).rows[0];
  const hotovo = () => db.query("update public.robot_beh set stav = 'hotovo' where stav in ('ceka', 'bezi')");
  const hlaseni = async () => (await db.query("select klic, nazev, text from public.hlidac order by vytvoreno")).rows;
  const ohlas = async (klic, nazev) => (await db.query("select public.hlidac_ohlas($1, $2, 'x', interval '0') v", [klic, nazev])).rows[0].v;
  await db.exec("delete from public.robot_beh; delete from public.robot_hlidac; delete from public.robot_data; delete from public.hlidac; update public.robot_modem set stav = null, od = null, zjisteno = null; update public.dochazka set odchod = prichod + interval '1 hour' where odchod is null;");
  await nastav('robot_kontrola', 'true');
  await nastav('robot_motohodiny', 'true');
  await nastav('robot_kontrola_interval', '120');
  const kb = (await jako(S, 'select public.novy_klic_bota() k')).rows[0].k;
  const spojeni = (stav, od = null, bajtu = 0, sekund = 0, klic = kb) => jako(null, 'select public.robot_spojeni($1, $2, $3, $4, $5)', [klic, stav, od, bajtu, sekund]);
  const plan = async (kdy) => (await db.query('select public.robot_kontrola_plan($1::timestamptz) v', [kdy])).rows[0].v;

  over((await spojeni('online', null, 1, 1, 'mkb_' + '0'.repeat(64))).chyba?.includes('Špatný klíč'), 'modem: bez klíče bota nic');
  over((await spojeni('spi')).chyba?.includes('Špatný stav'), 'modem: neznámý stav ne');
  over(!(await spojeni('online', null, 4_000_000, 40)).chyba && !(await spojeni('online', null, 2_000_000, 20)).chyba, 'modem: robot hlásí spojení');
  let d = (await db.query('select * from public.robot_data')).rows;
  over(d.length === 1 && Number(d[0].bajtu) === 6_000_000 && d[0].sekund === 60 && d[0].spojeni === 2, 'modem: data se za měsíc sčítají', JSON.stringify(d));
  over((await modem()).stav === 'online' && !(await hlaseni()).length, 'modem online: žádné oznámení');

  // výpadek: jedno oznámení, robot se dívá jen jednou za 6 hodin, jednotlivé kontroly a motohodiny už nic nehlásí
  const od = new Date(Date.now() - 3 * 864e5).toISOString();
  await spojeni('offline', od);
  await spojeni('offline', od);
  let hl = await hlaseni();
  over(hl.length === 1 && hl[0].nazev === 'Modem na myčce je bez internetu' && hl[0].text.includes('SIM'), 'modem offline: jedno oznámení s důvodem', JSON.stringify(hl));
  over(new Date((await modem()).od).toISOString() === od, 'modem offline: od kdy podle M2Web');
  over(await ohlas('robot:kontrola', 'Kontrola panelu nevyšla 2× po sobě') === null && await ohlas('robot:abc', 'Robot: večerní motohodiny nevyšly') === null,
    'modem offline: nepovedené kontroly a motohodiny už zvlášť nechodí');
  over(await ohlas('robot:eko', 'Robot: tržby z Ekonomiky na konci měsíce nevyšly') !== null && await ohlas('zaloha', 'Noční záloha nevyšla') !== null,
    'modem offline: tržby konce měsíce a ostatní hlídání chodí dál');
  // okénko kontroly à 2 h: nejbližší další 0:07 + n × 2 h v Praze za 6 hodin a víc
  const okenko = async (posun) => (await db.query(`select (d + make_interval(hours => h * 2, mins => 7)) at time zone 'Europe/Prague' v from (select (now() at time zone 'Europe/Prague')::date::timestamp d) x,
    generate_series(0, 60) h where (d + make_interval(hours => h * 2, mins => 7)) at time zone 'Europe/Prague' > now() + $1::interval and extract(hour from d + make_interval(hours => h * 2)) between 2 and 18
      and extract(day from d + make_interval(hours => h * 2) + interval '1 day') <> 1 order by 1 limit 1`, [posun])).rows[0].v;
  const brzy = await okenko('1 minute');
  const pozdeji = await okenko('6 hours');
  await db.query('update public.robot_modem set zjisteno = $1::timestamptz - interval \'2 hours\'', [brzy]);
  over(await plan(brzy) === null, 'modem offline: další kontrola za 2 hodiny se přeskočí');
  await db.query('update public.robot_modem set zjisteno = $1::timestamptz - interval \'6 hours\'', [pozdeji]);
  over(typeof await plan(pozdeji) === 'string', 'modem offline: po 6 hodinách se robot podívá znovu');
  over((await db.query('select hlidac from public.robot_beh')).rows.every((b) => b.hlidac === null), 'kontrola à 2 hodiny: robot nezůstává trvale přihlášený');
  await hotovo();
  const vecer = async (cas) => (await db.query(`select public.robot_denne((((now() at time zone 'Europe/Prague')::date + 1)::text || ' ${cas}')::timestamp at time zone 'Europe/Prague') v`)).rows[0].v;
  await db.query(`update public.robot_modem set zjisteno = (((now() at time zone 'Europe/Prague')::date + 1)::text || ' 21:01')::timestamp at time zone 'Europe/Prague'`);
  over(await vecer('21:15') === null, 'modem offline: druhý pokus o motohodiny ve 21:15 se vynechá');
  await db.query("update public.robot_modem set zjisteno = now() - interval '20 hours'");
  over(typeof await vecer('21:00') === 'string', 'modem offline: jeden večerní pokus zůstává');
  await hotovo();

  // modem naskočil
  await db.query("delete from public.hlidac");
  await spojeni('online', null, 3_000_000, 30);
  hl = await hlaseni();
  over(hl.length === 1 && hl[0].nazev === 'Modem na myčce zase běží' && (await modem()).od === null, 'modem zase online: oznámení a konec výpadku', JSON.stringify(hl));
  over(await ohlas('robot:kontrola', 'Kontrola panelu nevyšla 2× po sobě') !== null, 'modem online: nepovedené kontroly se zase hlásí');

  // příděl dat
  await db.query('delete from public.hlidac');
  over((await db.query('select public.robot_data_limit_mb() v')).rows[0].v === 1500, 'příděl dat: výchozí 1500 MB');
  await nastav('robot_data_limit_mb', '9');
  await db.query('delete from public.robot_data');
  await db.query("insert into public.robot_data (mesic, bajtu, spojeni) values (date_trunc('month', $1::timestamptz at time zone 'Europe/Prague')::date, 9000000, 3)", [pozdeji]);
  over(await plan(pozdeji) === null, 'příděl dat vyčerpaný: pravidelná kontrola počká');
  hl = await hlaseni();
  over(hl.length === 1 && hl[0].klic.startsWith('robot-data:') && hl[0].text.includes('9 MB'), 'příděl dat vyčerpaný: oznámení jednou', JSON.stringify(hl));
  await db.exec('delete from public.robot_beh');
  over(typeof await vecer('21:00') === 'string', 'příděl dat: motohodiny jedou dál');
  await hotovo();
  await nastav('robot_data_limit_mb', '0');
  await db.exec('delete from public.robot_beh');
  over(typeof await plan(pozdeji) === 'string', 'příděl dat 0 = bez limitu');
  await hotovo();
  await nastav('robot_data_limit_mb', '"nesmysl"');
  over((await db.query('select public.robot_data_limit_mb() v')).rows[0].v === 1500, 'příděl dat: nesmysl → 1500 MB');

  // appka
  let r = await jako(S, 'select public.stav_modemu() v');
  over(r.rows?.[0]?.v?.modem?.stav === 'online' && r.rows[0].v.limit_mb === 1500, 'stav modemu pro správce', JSON.stringify(r));
  over((await jako(A, 'select public.stav_modemu()')).chyba && (await jako(A, 'select * from public.robot_modem')).rows?.length === 0 && (await jako(A, 'select * from public.robot_data')).rows?.length === 0,
    'stav modemu zaměstnanec nevidí');
  over((await jako(null, 'select public.stav_modemu()')).chyba, 'stav modemu bez přihlášení nejde');
  over((await jako(S, "update public.robot_data set bajtu = 0")).chyba, 'data modemu appka nepřepíše');
  await db.exec("delete from public.robot_beh; delete from public.robot_data; delete from public.hlidac; update public.robot_modem set stav = null, od = null, zjisteno = null; delete from public.nastaveni where klic in ('robot_kontrola', 'robot_kontrola_interval', 'robot_data_limit_mb', 'robot_motohodiny');");
}

// ---------- Denní odečty v rutině (054, Michal 15. 12.: „dodělej do rutin každý den zápis nebo focení elektroměru a vodoměru a motohodin“) ----------
{
  const { RUTINA } = await import('../js/vychozi.js');
  await db.exec(sql('db/054_rutina_odecty.sql'));   // jde pustit znovu
  const odecty = (await db.query("select id, sekce, nazev, poradi, napoveda, pro_kazdy_box, jen_zima, aktivni from public.rutina_polozka where sekce = 'odecty' order by poradi")).rows;
  over(JSON.stringify(odecty.map((o) => o.id)) === '["odecet_elektro","odecet_voda","odecet_mth"]', 'tři odečty v rutině', JSON.stringify(odecty));
  over((await db.query('select id from public.rutina_polozka where aktivni order by poradi limit 3')).rows.every((x) => x.id.startsWith('odecet_')), 'odečty jsou v rutině první');
  for (const o of odecty) { const v = RUTINA.find((x) => x.id === o.id); over(v && ['sekce', 'nazev', 'poradi', 'napoveda', 'pro_kazdy_box', 'jen_zima'].every((k) => v[k] === o[k]), `${o.id}: v databázi stejně jako v appce`, JSON.stringify([o, v])); }
  await db.exec("delete from public.nastaveni where klic = 'rutina_odecty'");
  await db.exec(sql('db/054_rutina_odecty.sql'));
  const n = (await db.query("select hodnota, (now() at time zone 'Europe/Prague')::date::text as dnes from public.nastaveni where klic = 'rutina_odecty'")).rows[0];
  over(n.hodnota.bez.length === 0 && n.hodnota.vypnute.length === 0 && n.hodnota.od > n.dnes, 'začíná se zítra, mají je všichni', JSON.stringify(n));
  // Zaměstnanec zapíše elektroměr i vodoměr a odškrtne rutinu; nastavení mění jen správce, číst ho smí každý
  const den = '2027-01-05';
  over(!(await jako(A, `insert into public.meridlo_odecet (meridlo, datum, stav) values ('bouda', '${den}', 6500.25)`)).chyba, 'elektroměr v boudě zapíše i zaměstnanec');
  over((await jako(A, `select stav from public.meridlo_odecet where meridlo = 'bouda' and datum = '${den}'`)).rows?.length === 1, 'a vidí ho');
  over(!(await jako(A, `insert into public.rutina_zapis (den, polozka_id, misto_id, vysledek) values ('${den}', 'odecet_elektro', 'mycka', 'ok')`)).chyba, 'odečet jde v rutině odškrtnout');
  over((await jako(A, "select hodnota from public.nastaveni where klic = 'rutina_odecty'")).rows?.length === 1, 'nastavení odečtů čte i zaměstnanec');
  await jako(A, "update public.nastaveni set hodnota = '{}' where klic = 'rutina_odecty'");
  over((await db.query("select hodnota from public.nastaveni where klic = 'rutina_odecty'")).rows[0].hodnota.od === n.hodnota.od, 'ale nezmění ho');
  await db.exec(`delete from public.rutina_zapis where den = '${den}'; delete from public.meridlo_odecet where datum = '${den}';`);
}

// ---------- Vypínače připojování k panelu (055, Michal 15. 12.: „Potřebuji mít vypínací a zapínací všechny připojování k panelu u sebe“) ----------
{
  await db.exec(sql('db/055_pripojovani_panelu.sql'));
  await db.exec(sql('db/055_pripojovani_panelu.sql'));   // jde pustit znovu
  const { PRIPOJENI_PANELU, stavPripojeni } = await import('../js/logika.js');
  const nastav = (klic, hodnota) => db.query('insert into public.nastaveni (klic, hodnota) values ($1, $2::jsonb) on conflict (klic) do update set hodnota = excluded.hodnota', [klic, hodnota]);
  const smi = async () => { const v = {}; for (const [duvod, klic] of [['kontrola', 'robot_kontrola'], ['denne', 'robot_motohodiny'], ['konec_mesice', 'robot_ekonomika'], ['rucne', 'robot_rucne']]) v[klic] = (await db.query('select public.robot_smi($1) v', [duvod])).rows[0].v; return JSON.stringify(v); };
  const uklid = () => db.exec("delete from public.robot_beh; delete from public.robot_hlidac;");
  const behu = async () => (await db.query('select count(*)::int n from public.robot_beh')).rows[0].n;
  const konec = async () => (await db.query("select public.robot_konec_mesice('2026-12-31 23:31+01') v")).rows[0].v;
  await uklid();
  await db.exec("delete from public.nastaveni where klic in ('robot_kontrola', 'robot_motohodiny', 'robot_ekonomika', 'robot_rucne')");
  over(await smi() === JSON.stringify(stavPripojeni({})), 'vypínače: výchozí stejně jako v appce', await smi());
  over(typeof await konec() === 'string' && await behu() === 1, 'tržby konce měsíce: zapnuté se spustí');
  await uklid();
  for (const p of PRIPOJENI_PANELU) await nastav(p.klic, 'false');
  over(await smi() === JSON.stringify(stavPripojeni(Object.fromEntries(PRIPOJENI_PANELU.map((p) => [p.klic, false])))), 'vypínače: všechno vypnuté');
  over(await konec() === null && await behu() === 0, 'tržby konce měsíce: vypnuté se nespustí a nic se nezapíše');
  const rucne = await jako(S, "select public.spustit_robota('snimek') v");
  over(rucne.chyba?.includes('na tlačítko je vypnuté') && await behu() === 0, 'tlačítko vypnuté: srozumitelná hláška', JSON.stringify(rucne));
  over((await db.query("select public.robot_denne('2026-12-16 21:01+01') v")).rows[0].v === null && (await db.query("select public.robot_kontrola_plan('2026-12-16 02:07+01') v")).rows[0].v === null && await behu() === 0, 'motohodiny ani kontrola se vypnuté nespustí');
  await nastav('robot_rucne', 'true');
  over(typeof (await jako(S, "select public.spustit_robota('snimek') v")).rows?.[0]?.v === 'string', 'tlačítko zapnuté: robot se spustí');
  over((await jako(S, "select public.robot_smi('rucne')")).chyba && (await jako(A, "select public.robot_smi('rucne')")).chyba, 'robot_smi appka přímo nevolá');
  await uklid();
  await db.exec("delete from public.nastaveni where klic in ('robot_kontrola', 'robot_motohodiny', 'robot_ekonomika', 'robot_rucne')");
}

// ---------- Podněty ke zlepšení, nápady (db/056) ----------
{
  const P1 = 'aaaaaaaa-0000-4000-8000-000000005601';
  const zprava = async () => (await db.query("select body->'record' r from net.odeslane where body->>'table' = 'zapisnik_pripominka' order by id desc limit 1")).rows[0]?.r;
  const kolik = async () => (await db.query('select count(*)::int n from net.odeslane')).rows[0].n;
  const pise = (kdo, id, text, osoba = kdo) => jako(kdo, 'insert into public.podnet (id, osoba_id, text) values ($1, $2, $3) returning *', [id, osoba, text]);
  let r = await pise(A, P1, '  Větší koš k vysavačům\nV sobotu přetéká.  ');
  over(r.rows?.[0]?.text.startsWith('Větší koš') && r.rows[0].osoba_id === A && r.rows[0].stav === 'novy', 'podnět: zaměstnanec napíše', JSON.stringify(r));
  let z = await zprava();
  const jmenoAutora = (await db.query('select jmeno from public.osoba where id = $1', [A])).rows[0].jmeno;
  over(z?.id === P1 && z.nazev === `Nový podnět: ${jmenoAutora}` && z.text === 'Větší koš k vysavačům · V sobotu přetéká.' && z.osoby.join() === S && /^[0-9a-f-]{36}@\d+$/.test(z.klic),
    'podnět: do telefonu jen správci', JSON.stringify(z));
  const vidi = async (kdo) => ((await jako(kdo, 'select id from public.podnet')).rows || []).map((x) => x.id);
  over((await Promise.all([A, B, S, BR].map(vidi))).every((x) => x.includes(P1)), 'podnět vidí celý tým, ať je jasné, kdo s čím přišel');
  over(!(await vidi(N)).length && !(await vidi(X)).length && (await jako(null, 'select * from public.podnet')).chyba, 'nahlížející, vypnutý člověk ani veřejný klíč ne');
  over((await jako(B, "update public.podnet set text = 'Můj nápad' where id = $1", [P1])).pocet === 0 && (await jako(B, 'delete from public.podnet where id = $1', [P1])).pocet === 0, 'cizí podnět nikdo nepřepíše ani nesmaže');
  r = await jako(B, "insert into public.podnet (osoba_id, text, stav, odpoved) values ($1, 'Podvrh', 'hotovo', 'Jo') returning osoba_id, stav, odpoved", [A]);
  over(r.rows?.[0]?.osoba_id === B && r.rows[0].stav === 'novy' && r.rows[0].odpoved === null, 'podepíše databáze, stav a odpověď si autor nedá', JSON.stringify(r));
  over((await pise(BR, 'aaaaaaaa-0000-4000-8000-000000005602', 'Od brigádníka')).rows?.length === 1 && (await pise(N, 'aaaaaaaa-0000-4000-8000-000000005603', 'x')).chyba, 'brigádník smí, nahlížející ne');
  over((await jako(A, "update public.podnet set stav = 'hotovo' where id = $1", [P1])).chyba?.includes('nemáš oprávnění'), 'stav mění jen správce');
  over((await jako(S, "update public.podnet set text = 'Jinak' where id = $1", [P1])).chyba?.includes('kdo ho napsal'), 'cizí text nepřepíše ani správce');
  over((await jako(A, "update public.podnet set text = 'Větší koš k vysavačům' where id = $1", [P1])).pocet === 1, 'autor nový podnět upraví');
  const pred = await kolik();
  r = await jako(S, "update public.podnet set stav = 'resime', odpoved = ' Objednám dva. ' where id = $1 returning *", [P1]);
  over(r.rows?.[0]?.odpoved === 'Objednám dva.' && r.rows[0].vyridil === S && r.rows[0].vyrizeno && r.rows[0].videl_autor === null, 'správce odpoví', JSON.stringify(r));
  z = await zprava();
  over(await kolik() === pred + 1 && z.nazev === 'Odpověď na tvůj podnět' && z.text === 'Objednám dva.' && z.osoby.join() === A, 'odpověď do telefonu jen autorovi', JSON.stringify(z));
  over((await jako(A, "update public.podnet set text = 'Už ne' where id = $1", [P1])).chyba?.includes('už se řeší'), 'řešený podnět autor nezmění');
  over((await jako(A, 'delete from public.podnet where id = $1', [P1])).pocet === 0, 'řešený podnět autor nesmaže');
  over((await jako(A, 'select public.podnet_videno() n')).rows?.[0]?.n === 1 && (await jako(A, 'select public.podnet_videno() n')).rows[0].n === 0 && await kolik() === pred + 1, 'autor odpověď viděl (jednou, bez oznámení)');
  over((await jako(S, 'delete from public.podnet where id = $1', [P1])).pocet === 1, 'správce smaže');
  over((await jako(A, "insert into public.podnet (osoba_id, text) values ($1, '  ')", [A])).chyba, 'prázdný podnět nejde');

  // Jen pro Michala (Michal 19. 12.: „aby to nikdo neviděl, jen mě“)
  const P4 = 'aaaaaaaa-0000-4000-8000-000000005604';
  const soukromy = (kdo, id, text) => jako(kdo, 'insert into public.podnet (id, text, soukromy) values ($1, $2, true) returning *', [id, text]);
  r = await soukromy(A, P4, 'Béďa chodí pozdě');
  over(r.rows?.[0]?.soukromy === true && r.rows[0].osoba_id === A, 'soukromý podnět: autor napíše a hned ho vidí', JSON.stringify(r));
  z = await zprava();
  over(z.id === P4 && z.osoby.join() === S && z.nazev === 'Podnět jen pro tebe' && !JSON.stringify(z).includes('Béďa') && !JSON.stringify(z).includes(jmenoAutora),
    'soukromý podnět: oznámení jen správci, bez jména a bez textu', JSON.stringify(z));
  over((await vidi(A)).includes(P4) && (await vidi(S)).includes(P4) && !(await vidi(B)).includes(P4) && !(await vidi(BR)).includes(P4) && !(await vidi(N)).includes(P4) && !(await vidi(X)).includes(P4),
    'soukromý podnět vidí jen autor a správce');
  over((await jako(B, 'select count(*)::int n from public.podnet where soukromy')).rows[0].n === 0, 'kolega nepozná ani to, že nějaký soukromý je');
  over((await jako(B, "update public.podnet set soukromy = false where id = $1 returning id", [P4])).pocet === 0 && (await jako(B, 'delete from public.podnet where id = $1', [P4])).pocet === 0, 'kolega ho neodkryje ani nesmaže');
  r = await jako(B, "insert into public.podnet (id, text) values ($1, 'zkouška') on conflict (id) do update set soukromy = false returning *", [P4]);
  over(r.chyba && !JSON.stringify(r).includes('Béďa'), 'kolega ho neodkryje ani přepsáním se stejným id', JSON.stringify(r));
  over((await jako(S, 'update public.podnet set soukromy = false where id = $1', [P4])).chyba?.includes('kdo ho napsal'), 'odkrýt ho týmu nemůže ani správce');
  over((await jako(A, 'update public.podnet set soukromy = null where id = $1 returning soukromy', [P4])).rows?.[0]?.soukromy === true, 'prázdná hodnota ho neodkryje');
  over((await jako(A, 'update public.podnet set soukromy = false where id = $1 returning soukromy', [P4])).rows?.[0]?.soukromy === false && (await vidi(B)).includes(P4), 'autor ho může ukázat týmu, dokud je nový');
  over((await jako(A, 'update public.podnet set soukromy = true where id = $1 returning soukromy', [P4])).rows?.[0]?.soukromy === true && !(await vidi(B)).includes(P4), 'a zase schovat');
  r = await jako(S, "update public.podnet set stav = 'resime', odpoved = 'Promluvím s Béďou.' where id = $1 returning *", [P4]);
  z = await zprava();
  over(r.rows?.[0]?.soukromy === true && z.osoby.join() === A && z.nazev === 'Odpověď na tvůj podnět' && !JSON.stringify(z).includes('Béď'), 'odpověď na soukromý: do telefonu jen autorovi a bez textu', JSON.stringify(z));
  over(!(await vidi(B)).includes(P4) && (await vidi(A)).includes(P4), 'po odpovědi ho kolega pořád nevidí');
  over((await jako(A, 'update public.podnet set soukromy = false where id = $1', [P4])).chyba?.includes('už se řeší'), 'řešený soukromý podnět už týmu neukáže nikdo');
  over((await jako(A, "insert into public.podnet (text) values ('Pro všechny') returning soukromy")).rows?.[0]?.soukromy === false, 'bez volby ho vidí tým jako dřív');
  // Skript pustěný znovu nesmí soukromé podněty odkrýt.
  await db.exec(sql('db/056_podnety.sql'));
  over(!(await vidi(B)).includes(P4) && (await vidi(S)).includes(P4), 'znovu puštěný skript soukromé neodkryje');
  // Obnova zálohy z doby před touhle volbou (sloupec chybí) projde.
  await db.query("insert into public.podnet (id, osoba_id, text, soukromy) values ('aaaaaaaa-0000-4000-8000-000000005605', $1, 'Ze zálohy', null)", [A]);
  over((await db.query("select soukromy from public.podnet where id = 'aaaaaaaa-0000-4000-8000-000000005605'")).rows[0].soukromy === false, 'obnova zálohy bez volby projde');
}

// ---------- Prodej QR a voucherů s vyúčtováním (db/057) ----------
{
  const id = (n) => `aaaaaaaa-0000-4000-8000-0000000057${String(n).padStart(2, '0')}`;
  const prodej = (kdo, n, x) => jako(kdo, 'insert into public.prodej (id, osoba_id, druh, kusu, castka, platba, komu, den) values ($1, $2, $3, $4, $5, $6, $7, $8) returning *',
    [id(n), x.osoba_id ?? kdo, x.druh, x.kusu ?? 1, x.castka ?? 1, x.platba ?? 'hotove', x.komu ?? null, x.den ?? dnes]);
  const zbyva = async (kdo) => ((await jako(kdo, 'select * from public.prodeje_zbyva()')).rows || []).map((x) => `${x.druh}:${x.prodano}/${x.celkem}`).sort().join();
  over(await zbyva(A) === 'voucher1000:0/50,voucher500:0/50', 'na začátku 50 + 50 voucherů', await zbyva(A));
  let r = await prodej(A, 1, { druh: 'voucher500', kusu: 2, castka: 1 });
  over(Number(r.rows?.[0]?.castka) === 1000 && r.rows[0].zapsal === A && r.rows[0].vyuctovano === null, 'cenu voucherů počítá databáze, ne telefon', JSON.stringify(r));
  r = await prodej(A, 1, { druh: 'voucher500' });
  over(r.chyba, 'stejný zápis podruhé nic nezdvojí', JSON.stringify(r));
  over((await prodej(A, 2, { druh: 'qr', castka: 800 })).chyba?.includes('komu ho dobíjíš'), 'QR bez jména nejde');
  over((await prodej(A, 2, { druh: 'qr', castka: 20, komu: 'Novák' })).chyba?.includes('aspoň 50'), 'QR pod 50 Kč nejde');
  r = await prodej(A, 2, { druh: 'qr', castka: 800, komu: '  Novák   2026 ', kusu: 9, platba: 'ucet' });
  over(Number(r.rows?.[0]?.castka) === 800 && r.rows[0].kusu === 1 && r.rows[0].komu === 'Novák 2026', 'QR: částka od zákazníka, jeden kus', JSON.stringify(r));
  over((await prodej(A, 3, { druh: 'voucher1000', osoba_id: B })).chyba?.includes('jen svůj prodej'), 'za kolegu zaměstnanec nezapíše');
  over((await prodej(S, 3, { druh: 'voucher1000', osoba_id: B })).rows?.[0]?.osoba_id === B, 'správce zapíše i za jiného');
  over((await prodej(S, 4, { druh: 'voucher1000' })).rows?.[0]?.vyuctovano, 'prodej správce je vyúčtovaný rovnou');
  over((await prodej(BR, 5, { druh: 'voucher500' })).rows?.length === 1 && (await prodej(N, 6, { druh: 'voucher500' })).chyba, 'brigádník zapíše, nahlížející ne');
  over((await prodej(A, 7, { druh: 'voucher500', den: den(1) })).chyba?.includes('budoucnosti') && (await prodej(A, 7, { druh: 'voucher500', den: den(-40) })).chyba?.includes('měsíc zpátky'), 'datum jen rozumné');
  over((await prodej(A, 7, { druh: 'voucher500', kusu: 0 })).chyba && (await prodej(A, 7, { druh: 'neco' })).chyba, 'nesmyslný zápis nejde');
  const vidi = async (kdo) => ((await jako(kdo, 'select id from public.prodej')).rows || []).length;
  over(await vidi(A) === 2 && await vidi(B) === 1 && await vidi(S) === 5 && await vidi(N) === 0 && (await jako(null, 'select * from public.prodej')).chyba, 'každý vidí svoje, správce všechno');
  over(await zbyva(B) === 'voucher1000:2/50,voucher500:3/50' && await zbyva(N) === '', 'kolik zbývá, vidí celý tým', await zbyva(B));
  over((await jako(A, 'update public.prodej set castka = 1 where id = $1', [id(1)])).chyba && (await jako(S, 'update public.prodej set vyuctovano = null')).chyba
    && (await jako(A, 'delete from public.prodej')).chyba && (await jako(S, 'delete from public.prodej')).chyba, 'zápis nejde přepsat ani smazat');
  over((await jako(A, 'select public.prodeje_vyuctuj($1)', [[id(1)]])).chyba?.includes('jen Michal'), 'vyúčtuje jen správce');
  r = await jako(S, 'select public.prodeje_vyuctuj($1) n', [[id(1), id(2)]]);
  over(r.rows?.[0]?.n === 2 && (await jako(A, 'select vyuctovano, vyuctoval from public.prodej where id = $1', [id(1)])).rows[0].vyuctoval === S, 'správce vyúčtuje víc prodejů najednou, zaměstnanec to vidí', JSON.stringify(r));
  over((await jako(S, 'select public.prodeje_vyuctuj($1) n', [[id(1)]])).rows[0].n === 0, 'podruhé už nic');
  over((await jako(A, 'select public.prodej_zrus($1)', [id(1)])).chyba?.includes('už je vyúčtovaný'), 'vyúčtovaný prodej zaměstnanec nezruší');
  over((await jako(S, 'select public.prodeje_vyuctuj($1, true) n', [[id(1)]])).rows?.[0]?.n === 1, 'vyúčtování jde vrátit');
  over((await jako(B, 'select public.prodej_zrus($1)', [id(1)])).chyba?.includes('tu není'), 'cizí prodej nezruší');
  r = await jako(A, 'select public.prodej_zrus($1, $2)', [id(1), 'Omyl']);
  const zruseny = (await jako(S, 'select zrusil, zruseno_proc from public.prodej where id = $1', [id(1)])).rows[0];
  over(!r.chyba && zruseny.zrusil === A && zruseny.zruseno_proc === 'Omyl', 'omyl se zruší a správci zůstane vidět', JSON.stringify([r, zruseny]));
  over(await zbyva(A) === 'voucher1000:2/50,voucher500:1/50', 'zrušený se do prodaných nepočítá', await zbyva(A));
  over((await jako(S, 'select public.prodeje_vyuctuj($1) n', [[id(1)]])).rows[0].n === 0, 'zrušený se nevyúčtuje');
  // Čísla voucherů (Michal 19. 12.: „dodělej číslo voucheru“)
  const scisly = (kdo, n, druh, kusu, cisla) => jako(kdo, 'insert into public.prodej (id, druh, kusu, castka, cisla) values ($1, $2, $3, 1, $4) returning *', [id(n), druh, kusu, cisla]);
  r = await scisly(A, 20, 'voucher500', 2, [' 012 ', '7']);
  over(r.rows?.[0]?.cisla?.join() === '12,7' && Number(r.rows[0].castka) === 1000, 'čísla voucherů se uloží jednotně (012 = 12)', JSON.stringify(r));
  over((await scisly(B, 21, 'voucher500', 1, ['12'])).chyba?.includes('č. 12 už je zapsaný'), 'stejný voucher podruhé neprodá ani kolega');
  over((await scisly(B, 21, 'voucher500', 2, ['13', '013'])).chyba?.includes('dvakrát'), 'stejné číslo dvakrát v jednom prodeji nejde');
  over((await scisly(B, 21, 'voucher500', 1, ['13', '14'])).chyba?.includes('víc než'), 'víc čísel než kusů nejde');
  over((await scisly(B, 21, 'voucher500', 1, ['64'])).chyba?.includes('Číslo 64 má voucher za 1 000 Kč') && (await scisly(B, 21, 'voucher1000', 1, ['50'])).chyba?.includes('500 Kč'), 'číslo musí sedět k hodnotě voucheru');
  over((await scisly(B, 21, 'voucher1000', 3, ['64', ' ', '65'])).rows?.[0]?.cisla?.join() === '64,65', 'chybějící číslo prodej nezastaví');
  over((await scisly(B, 22, 'voucher500', 1, null)).rows?.[0]?.cisla === null && (await scisly(B, 23, 'voucher500', 1, ['', ' '])).rows?.[0]?.cisla === null, 'bez čísla se prodej zapíše taky');
  over((await jako(A, "insert into public.prodej (id, druh, castka, komu, cisla) values ($1, 'qr', 500, 'Novák', array['5']) returning cisla", [id(24)])).rows?.[0]?.cisla === null, 'u QR se číslo voucheru nepoužije');
  const prodana = async (kdo) => ((await jako(kdo, 'select * from public.vouchery_prodane()')).rows || []).map((x) => `${x.druh}:${x.cislo}`).sort().join();
  over(await prodana(BR) === 'voucher1000:64,voucher1000:65,voucher500:12,voucher500:7' && await prodana(N) === '' && (await jako(null, 'select * from public.vouchery_prodane()')).chyba, 'prodaná čísla vidí celý tým (bez jmen), nahlížející ne', await prodana(BR));
  over(!(await jako(A, 'select public.prodej_zrus($1)', [id(20)])).chyba && (await scisly(B, 25, 'voucher500', 1, ['12'])).rows?.length === 1, 'po zrušení omylu jde číslo prodat znovu');
  // Telefon pošle tentýž prodej znovu (odpověď se ztratila): nesmí to skončit chybou „už je prodaný“.
  r = await jako(B, "insert into public.prodej (id, druh, kusu, castka, cisla) values ($1, 'voucher500', 1, 1, array['12']) on conflict (id) do nothing returning id", [id(25)]);
  over(!r.chyba && !r.rows?.length, 'znovu poslaný stejný prodej nevadí', JSON.stringify(r));
  const predtim = (await db.query('select count(*)::int n from public.prodej')).rows[0].n;
  await db.exec("update public.nastaveni set hodnota = '{\"voucher500\": 47, \"voucher1000\": 44}'::jsonb where klic = 'vouchery_pocty'");
  await db.exec(sql('db/057_prodeje.sql'));
  over((await db.query('select count(*)::int n from public.prodej')).rows[0].n === predtim && (await zbyva(A)).includes('/44') && (await zbyva(A)).includes('/47'), 'migrace puštěná znovu nechá prodeje i upravené počty být', await zbyva(A));
}

// ---------- Proplácí se nejvýš 8 hodin za den, víc jen se schválením (db/058) ----------
{
  await db.exec(sql('db/058_pretazeni.sql'));   // po znovu puštěných migracích výš (007 vrací starou dochazka_duvod)
  await db.query('delete from public.dochazka');
  await db.query('delete from public.pretazeni');
  await db.query("update public.nastaveni set hodnota = to_jsonb($1::text) where klic = 'pretazeni_od'", [den(-20)]);
  const usek = async (kdo, posun, od, do_) => (await db.query(`insert into public.dochazka (osoba_id, den, prichod, odchod)
    values ($1, $2::date, $3::timestamp at time zone 'Europe/Prague', $4::timestamp at time zone 'Europe/Prague') returning id`,
  [kdo, den(posun), `${den(posun)} ${od}`, do_ ? `${den(posun)} ${do_}` : null])).rows[0].id;
  const prehled = async (kdo, od = den(-20)) => ((await jako(kdo, 'select * from public.pretazeni_prehled($1, null)', [od])).rows || [])
    .map((x) => ({ ...x, den: x.den.toISOString ? new Date(x.den.getTime() - x.den.getTimezoneOffset() * 60000).toISOString().slice(0, 10) : x.den, minut: Number(x.minut), proplatit: Number(x.proplatit) }));
  const kratce = (v) => v.map((x) => `${x.osoba_id === A ? 'A' : x.osoba_id === B ? 'B' : x.osoba_id === BR ? 'BR' : '?'}${x.minut}/${x.proplatit}:${x.stav}`).sort().join(' ');
  const jeden = async (kdo, posun) => kratce((await prehled(kdo)).filter((x) => x.den === den(posun)));
  const zprava = async () => (await db.query("select body->'record' r from net.odeslane where body->>'table' = 'zapisnik_pripominka' order by id desc limit 1")).rows[0]?.r;
  const kolik = async () => (await db.query('select count(*)::int n from net.odeslane')).rows[0].n;
  const jmenoA = (await db.query('select jmeno from public.osoba where id = $1', [A])).rows[0].jmeno;

  const usekA = await usek(A, -1, '07:39', '16:07');
  over(await jeden(S, -1) === 'A28/0:ceka', 'přetažení: 7:39–16:07 je o 28 minut přes 8 hodin a samo se neproplatí', await jeden(S, -1));
  await usek(A, -2, '07:00', '12:00'); await usek(B, -2, '12:00', '17:00');
  over(await jeden(S, -2) === 'B120/0:ceka', 'strop je pro všechny dohromady: přetáhl ten, kdo pracoval po jeho vyčerpání', await jeden(S, -2));
  await usek(A, -3, '08:00', '14:00'); await usek(B, -3, '10:00', '14:00');
  over(await jeden(S, -3) === 'A60/0:ceka B60/0:ceka', 'dva najednou: od vyčerpání stropu přetahují oba', await jeden(S, -3));
  await usek(A, -4, '07:30', '11:30'); await usek(A, -4, '12:00', '16:00'); await usek(S, -4, '06:00', '20:00');
  over(await jeden(S, -4) === '', 'přesně 8 hodin s přestávkou není přetažení, správce se nepočítá', await jeden(S, -4));
  await usek(A, -5, '07:00:00', '15:00:40');
  over(await jeden(S, -5) === '', 'pár vteřin přes se neřeší');
  await usek(A, -6, '07:00', '14:00'); await usek(BR, -6, '13:00', '15:30'); await usek(B, -6, '16:00', null);
  over(await jeden(S, -6) === 'BR90/0:ceka', 'brigádník se počítá taky, zapomenutý odchod ne', await jeden(S, -6));
  await usek(A, -21, '06:00', '18:00');
  over(await jeden(S, -21) === '' && !(await prehled(S, den(-40))).some((x) => x.den === den(-21)), 'dny před začátkem pravidla se proplácejí celé');

  over((await prehled(A)).every((x) => x.osoba_id === A) && (await prehled(A)).length === 2 && (await prehled(S)).length === 5 && (await prehled(N)).length === 0 && (await prehled(X)).length === 0, 'zaměstnanec vidí svoje, správce všechny, nahlížející a vypnutý nic');
  over((await jako(null, 'select * from public.pretazeni_prehled()')).chyba && (await jako(A, 'select * from public.pretazeni_minuty($1, $2)', [den(-9), dnes])).chyba && (await jako(null, 'select * from public.pretazeni')).chyba, 'veřejný klíč nic a vnitřní výpočet appka nevolá');
  over((await jako(A, "insert into public.pretazeni (osoba_id, den, schvaleno_min) values ($1, $2, 600)", [A, den(-1)])).chyba && (await jako(A, 'update public.pretazeni set schvaleno_min = 600')).chyba && (await jako(S, 'delete from public.pretazeni')).chyba, 'zapsat si přetažení přímo do tabulky nejde');
  over((await jako(A, 'select public.pretazeni_rozhodni($1, $2, true)', [A, den(-1)])).chyba?.includes('jen Michal'), 'sám sobě si ho zaměstnanec neschválí');

  const duvod = (kdo, posun, text) => jako(kdo, 'select public.pretazeni_duvod($1, $2)', [den(posun), text]);
  const rozhodni = (posun, ano, kdo = A) => jako(S, 'select public.pretazeni_rozhodni($1, $2, $3)', [kdo, den(posun), ano]);
  over((await duvod(A, -1, '  ')).chyba?.includes('Napiš') && (await duvod(B, -1, 'x')).chyba?.includes('nic') && (await duvod(A, -4, 'x')).chyba?.includes('nepřetáhlo') && (await duvod(N, -1, 'x')).chyba
    && (await duvod(S, -1, 'x')).chyba?.includes('schvaluješ') && (await duvod(A, 1, 'x')).chyba?.includes('budoucnosti'), 'důvod jen k vlastnímu přetažení');
  let r = await duvod(A, -1, '  Čekala jsem na servis \n kompresoru ');
  let z = await zprava();
  over(!r.chyba && z.nazev === `Přetažení: ${jmenoA} +28 min` && z.text === 'Čekala jsem na servis kompresoru' && z.osoby.join() === S, 'důvod přijde správci do telefonu', JSON.stringify([r, z]));
  let k = await kolik();
  over(!(await duvod(A, -1, 'Čekala jsem na servis kompresoru')).chyba && await kolik() === k, 'stejný důvod podruhé nikoho neruší');
  over((await prehled(A)).find((x) => x.den === den(-1)).duvod === 'Čekala jsem na servis kompresoru' && (await db.query('select prescas_duvod d from public.dochazka where id = $1', [usekA])).rows[0].d.startsWith('Čekala'), 'důvod je v přehledu i u docházky');

  over(!(await rozhodni(-1, true)).chyba && await jeden(A, -1) === 'A28/28:schvaleno', 'správce schválí: přetažení se proplatí', await jeden(A, -1));
  z = await zprava();
  over(z.nazev === 'Přetažení se proplatí' && z.text.endsWith(': 28 min') && z.osoby.join() === A, 'rozhodnutí přijde zaměstnanci', JSON.stringify(z));
  over((await duvod(A, -1, 'Ještě něco')).chyba?.includes('rozhodl'), 'po rozhodnutí se důvod nemění');
  await db.query("update public.dochazka set odchod = odchod + interval '1 hour' where id = $1", [usekA]);
  over(await jeden(S, -1) === 'A88/28:ceka', 'docházka se po schválení prodloužila: přibylý čas čeká znovu, schválený platí', await jeden(S, -1));
  over(!(await rozhodni(-1, false)).chyba && await jeden(S, -1) === 'A88/28:castecne', 'neschválit jde jen ten přibylý', await jeden(S, -1));
  z = await zprava();
  over(z.nazev === 'Přetažení se proplatí zčásti' && z.text.endsWith('28 min z 1 h 28 min'), 'zčásti', JSON.stringify(z));
  over(!(await rozhodni(-1, true)).chyba && await jeden(S, -1) === 'A88/88:schvaleno' && !(await rozhodni(-1, false)).chyba && await jeden(S, -1) === 'A88/0:neschvaleno', 'rozhodnutí jde změnit oběma směry', await jeden(S, -1));
  k = await kolik();
  over(!(await rozhodni(-1, null)).chyba && await jeden(S, -1) === 'A88/0:ceka' && await kolik() === k, 'a vrátit mezi nevyřízené (bez oznámení)', await jeden(S, -1));
  over(!(await rozhodni(-2, true, B)).chyba && await jeden(B, -2) === 'B120/120:schvaleno', 'správce schválí i bez důvodu', await jeden(B, -2));
  await db.query("update public.dochazka set odchod = odchod - interval '90 minutes' where osoba_id = $1 and den = $2", [B, den(-2)]);
  over(await jeden(B, -2) === 'B30/30:schvaleno', 'když se docházka zkrátí, proplatí se jen to, co zbylo', await jeden(B, -2));
  over((await rozhodni(-4, true)).chyba?.includes('nepřetáhlo'), 'co se nepřetáhlo, nejde schválit');
  await db.query('update public.dochazka set vyplaceno = true where den = $1', [den(-3)]);
  over((await rozhodni(-3, true)).chyba?.includes('vyplacené') && (await duvod(A, -3, 'x')).chyba?.includes('vyplacený'), 'vyplacený den je zamčený');

  // Dnes: běžící docházka a důvod předem; starší verze appky píše důvod původní funkcí.
  await db.query("insert into public.dochazka (osoba_id, den, prichod) values ($1, $2, now() - interval '10 minutes')", [A, dnes]);
  r = await jako(A, "select * from public.dochazka_duvod('Dnes budu déle kvůli odstávce')");
  over(r.rows?.[0]?.prescas_duvod === 'Dnes budu déle kvůli odstávce' && (await prehled(A)).find((x) => x.den === dnes)?.stav === 'zadne', 'důvod dopředu ze starší verze appky se taky zapíše', JSON.stringify(r));
  await db.query("update public.nastaveni set hodnota = '0.05' where klic = 'limit_hodin_den'");
  over((await prehled(A)).find((x) => x.den === dnes)?.minut > 6.5 && (await prehled(A)).find((x) => x.den === dnes)?.stav === 'ceka', 'běžící docházka se počítá do teď', JSON.stringify((await prehled(A)).find((x) => x.den === dnes)));
  await db.query("update public.nastaveni set hodnota = '10' where klic = 'limit_hodin_den'");
  over(await jeden(S, -3) === '' && await jeden(S, -6) === '', 'strop jde změnit v nastavení');
  await db.query("update public.nastaveni set hodnota = '8' where klic = 'limit_hodin_den'");
  await db.query("update public.nastaveni set hodnota = '\"nesmysl\"' where klic = 'pretazeni_od'");
  over((await prehled(S)).every((x) => x.minut === 0), 'bez platného začátku se nic neškrtá');
  await db.query("update public.nastaveni set hodnota = to_jsonb($1::text) where klic = 'pretazeni_od'", [den(-20)]);
  await db.exec(sql('db/058_pretazeni.sql'));
  over(await jeden(B, -2) === 'B30/30:schvaleno' && (await db.query("select hodnota #>> '{}' v from public.nastaveni where klic = 'pretazeni_od'")).rows[0].v === den(-20), 'migrace puštěná znovu rozhodnutí i začátek nechá být');
  await db.query('delete from public.dochazka');
}

// ---------- A5 má prohozené názvy Boxu 4 a 5 (db/059) ----------
{
  await db.exec(sql('db/059_a5_prohozene_boxy.sql'));
  await db.query('delete from public.a5_den');
  const dnes = (await db.query('select public.dnes()::text d')).rows[0].d;
  const den = (n) => new Date(Date.parse(`${dnes}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
  const od = (await db.query("select to_char(od, 'YYYY-MM-DD') as d from public.flotila_stav")).rows[0].d;
  const poslat = async (dny) => {
    await db.exec('delete from net.odeslane');
    await db.query('update public.flotila_stav set pozadano = null');
    await db.query('select public.flotily_pozadej()');
    const vyzva = (await db.query("select body from net.odeslane where url like '%/api/servis/flotily' order by id desc limit 1")).rows[0]?.body?.vyzva;
    const r = await jako(null, 'select public.flotily_z_a5($1, $2::jsonb) v', [vyzva, JSON.stringify({ od, osoby: 'ok', karty: [], utrata: [], dny_od: den(-5), dny })]);
    const v = (await db.query("select to_char(den, 'YYYY-MM-DD') || ' ' || zarizeni || ' ' || karta::float as x from public.a5_den order by den, zarizeni")).rows.map((x) => x.x);
    return r.rows?.[0]?.v?.ok ? v : r;
  };
  // historie je srovnaná: včera Box 4 vydělal 400 a Box 5 500
  await db.query("insert into public.a5_den (den, zarizeni, karta) values ($1::date, 'box4', 400), ($1::date, 'box5', 500)", [den(-1)]);
  let v = await poslat([{ den: den(-1), zarizeni: 'box5', karta: 400 }, { den: den(-1), zarizeni: 'box4', karta: 500 }, { den: den(0), zarizeni: 'box5', karta: 40 }, { den: den(0), zarizeni: 'box3', karta: 30 }]);
  over(JSON.stringify(v) === JSON.stringify([`${den(-1)} box4 400`, `${den(-1)} box5 500`, `${den(0)} box3 30`, `${den(0)} box4 40`]), 'A5 posílá boxy 4 a 5 prohozené: uloží se srovnané', JSON.stringify(v));
  v = await poslat([{ den: den(-1), zarizeni: 'box4', karta: 400 }, { den: den(-1), zarizeni: 'box5', karta: 500 }, { den: den(0), zarizeni: 'box4', karta: 40 }]);
  over(JSON.stringify(v) === JSON.stringify([`${den(-1)} box4 400`, `${den(-1)} box5 500`, `${den(0)} box4 40`]), 'po opravě názvů v A5 se prohazování samo vypne', JSON.stringify(v));
  await db.query('delete from public.a5_den');
}

// ---------- Ohlasy z Instagramu a Facebooku (db/061) ----------
{
  const T0 = '2026-12-28T12:00:00+01:00';   // poledne, mimo noční klid
  const uloz = async (p, t = T0) => (await jakoSluzba('select public.ohlasy_uloz($1::jsonb, $2::timestamptz) v', [JSON.stringify(p), t])).rows?.[0]?.v;
  const oznam = async (t = T0) => (await jakoSluzba('select public.ohlasy_oznam($1::timestamptz) v', [t])).rows?.[0]?.v;
  const radek = async (id, druh = 'komentar') => (await db.query('select * from public.ohlas where externi_id = $1 and druh = $2', [id, druh])).rows[0];
  const zprava = async () => (await db.query("select body->'record' r from net.odeslane where body->>'table' = 'zapisnik_pripominka' order by id desc limit 1")).rows[0]?.r;
  const kolik = async () => (await db.query('select count(*)::int n from net.odeslane')).rows[0].n;
  const kom = (id, navic = {}) => ({ sit: 'ig', druh: 'komentar', externi_id: id, prispevek_id: 'p1', odpovedet_na: id, autor: '@ridic', text: 'Super pěna!',
    prispevek: 'Zimní mytí', odkaz: 'https://www.instagram.com/p/x/', kdy: '2026-12-28T10:00:00Z', vyrizeno: false, ...navic });

  // majitel: jediný správce se jím stane sám, při dvou se nehádá nikdo; jednou nastavený už se nemění
  const S2 = '00000000-0000-4000-8000-0000000000f2';
  await db.query('insert into auth.users (id, email) values ($1, $2)', [S2, 'druhy-spravce@test']);
  await db.query("insert into public.osoba (id, jmeno, email, role, aktivni) values ($1, 'Druhý správce', 'druhy-spravce@test', 'spravce', true)", [S2]);
  const majitel = async () => (await db.query('select majitel from public.ohlas_napojeni')).rows[0]?.majitel ?? null;
  const ohlasySkripty = async () => { for (const f of ['db/061_ohlasy.sql', 'db/062_ohlasy_tri_navrhy.sql', 'db/063_ohlasy_zpravy.sql']) await db.exec(sql(f)); };
  await db.exec('delete from public.ohlas_napojeni');
  await ohlasySkripty();
  over(await majitel() === null, 'ohlasy: když je správců víc, majitel se neurčí sám (nevidí to nikdo)');
  await db.query('update public.osoba set aktivni = false where role = \'spravce\' and id <> $1', [S]);
  await ohlasySkripty();
  over(await majitel() === S, 'ohlasy: jediný správce se stane majitelem');
  await db.query('update public.osoba set aktivni = true where id = $1', [S2]);
  await ohlasySkripty();
  over(await majitel() === S, 'ohlasy: nový správce majitelství nezíská');

  // bez tokenu plánovač nic nevolá; token appka zpátky nedostane
  await db.exec('delete from net.odeslane');
  const planovane = async (t) => (await db.query('select public.ohlasy_stahni_planovane($1::timestamptz) v', [t])).rows[0].v;
  over(await planovane(T0) === null && await kolik() === 0, 'ohlasy: bez tokenu se nic nevolá');
  over((await jakoSluzba("select public.ohlasy_nastav_tajne('meta', 'krátký')")).chyba?.includes('nevypadá jako') && (await jakoSluzba(`select public.ohlasy_nastav_tajne('jine', '${'x'.repeat(60)}')`)).chyba, 'ohlasy: nesmyslný token se odmítne');
  await jakoSluzba("select public.ohlasy_nastav_tajne('meta', $1)", [`EAA${'x'.repeat(180)}`]);
  await jakoSluzba("select public.ohlasy_nastav_tajne('claude', $1)", [`sk-ant-${'y'.repeat(90)}`]);
  over((await jakoSluzba("select public.ohlasy_tajne('meta') v")).rows[0].v.startsWith('EAA') && (await jakoSluzba("select public.ohlasy_tajne('claude') v")).rows[0].v.startsWith('sk-ant-')
    && (await jakoSluzba("select public.ohlasy_tajne('web_servis_hlavicka') v")).rows[0].v === null, 'ohlasy: funkce dostane jen svoje dva klíče');
  // každou minutu rychle, každou patnáctou všechno, v noci po pěti minutách, a když Meta brzdí, vůbec
  const posledniVolani = async () => (await db.query('select url, body, headers from net.odeslane order by id desc limit 1')).rows[0];
  await planovane('2026-12-28T12:03:00+01:00');
  const volani = await posledniVolani();
  const klicP = volani?.headers.Authorization.replace('Bearer ', '');
  over(volani?.url.endsWith('/functions/v1/ohlasy') && volani.body.akce === 'stahni' && volani.body.rychle === true && !JSON.stringify(volani).includes('EAA'), 'ohlasy: plánovač zavolá funkci, token v tom není', JSON.stringify(volani));
  await planovane('2026-12-28T12:26:00+01:00');
  over((await posledniVolani()).body.rychle === false, 'ohlasy: každou patnáctou minutu se stáhne všechno');
  over(await planovane('2026-12-28T23:33:00+01:00') === null && await planovane('2026-12-29T03:26:00+01:00') !== null && await planovane('2026-12-29T03:31:00+01:00') !== null, 'ohlasy: v noci stačí jednou za pět minut');
  await db.query("update public.ohlas_napojeni set brzda_do = '2026-12-28T12:30:00+01:00'");
  over(await planovane('2026-12-28T12:29:00+01:00') === null && await planovane('2026-12-28T12:31:00+01:00') !== null, 'ohlasy: když Meta omezuje dotazy, chvíli se neptá');
  over((await jakoSluzba('select public.ohlasy_planovac_plati($1) v', [klicP])).rows[0].v === true && (await jakoSluzba("select public.ohlasy_planovac_plati('') v")).rows[0].v === false, 'ohlasy: klíč plánovače');
  for (const [kdo, jm] of [[S, 'majitel'], [A, 'zaměstnanec'], [null, 'veřejný klíč']]) {
    const zakazane = await Promise.all(["ohlasy_tajne('meta')", "ohlasy_nastav_tajne('meta', null)", "ohlasy_planovac_plati('x')", 'ohlasy_stahni_planovane()', "ohlasy_uloz('{}')", 'ohlasy_oznam()', 'ohlasy_majitel()',
      "ohlasy_nevyslo('x')", 'ohlasy_k_napsani()', `ohlasy_uloz_navrh('${S}', array['x','y','z'])`, `ohlasy_jinde('${S}', 'x')`, `ohlasy_posli('${S}', 'x', 'x', now())`,
      `ohlasy_zamkni('${S}', '${S}', 'x')`, `ohlasy_odeslano('${S}', 'odpovezeno')`, `ohlasy_vrat('${S}')`].map((f) => jako(kdo, `select public.${f}`)));
    over(zakazane.every((x) => x.chyba), `ohlasy: ${jm} nezavolá funkce pro stahování ani klíče`, JSON.stringify(zakazane.map((x) => !!x.chyba)));
  }

  // první stažení: nové čekají, staré a zodpovězené ne
  let v = await uloz({ polozky: [kom('k1'), kom('k2', { vyrizeno: true, nase_odpoved: 'Díky!', nase_kdy: '2026-12-28T10:20:00Z' }), kom('k3', { kdy: '2026-10-01T10:00:00Z' }),
    kom('k3b', { kdy: '2026-10-01T10:00:00Z', vyrizeno: true, nase_odpoved: 'Kdysi' }), kom('k1'),
    { sit: 'ig', druh: 'pozvanka', externi_id: 'm9', autor: '@auto', text: 'Collab', kdy: null },
    { sit: 'ig', druh: 'oznaceni', externi_id: 'm9', odpovedet_na: null, autor: '@auto', text: 'Fotka', kdy: '2026-12-27T10:00:00Z' },
    { sit: 'ig', druh: 'oznaceni', externi_id: 'm9', odpovedet_na: 'm9', autor: '@auto', text: 'Fotka', kdy: '2026-12-27T10:00:00Z' }],
  prispevky: [{ sit: 'ig', prispevek_id: 'p1', komentaru: 3 }], pozvanky: ['m9'] });
  over(v?.novych === 3, 'ohlasy: nové jsou komentář, pozvánka a označení', JSON.stringify(v));
  over((await radek('k1')).stav === 'novy' && (await radek('k3')).stav === 'stary' && (await radek('k3b')).stav === 'stary', 'ohlasy: starší než 30 dní nečekají, ani zodpovězené');
  let o = await radek('k2');
  over(o.stav === 'jinde' && o.odpoved === 'Díky!' && new Date(o.vyrizeno).toISOString() === '2026-12-28T10:20:00.000Z' && o.vyridil === null, 'ohlasy: zodpovězené na síti: co a kdy', JSON.stringify(o));
  over((await radek('m9', 'oznaceni')).odpovedet_na === 'm9', 'ohlasy: ze dvou stejných platí ten, na který jde odpovědět');
  over(new Date((await radek('m9', 'pozvanka')).kdy).toISOString() === new Date(T0).toISOString(), 'ohlasy: pozvánka má čas, kdy ji appka poprvé viděla');
  over((await db.query("select komentaru from public.ohlas_prispevek where prispevek_id = 'p1'")).rows[0].komentaru === 3, 'ohlasy: počet komentářů u příspěvku');

  // vidí je jen majitel a nikdo je nepřepíše přímo
  over((await jako(S, 'select id from public.ohlas')).rows?.length === 6 && (await jako(S, 'select * from public.ohlas_napojeni')).rows?.length === 1
    && (await jako(S, 'select public.ohlasy_jsem_majitel() v')).rows[0].v === true, 'ohlasy: majitel vidí');
  for (const [kdo, jm] of [[S2, 'druhý správce'], [A, 'zaměstnanec'], [BR, 'brigádník'], [N, 'nahlížející'], [X, 'vypnutý']]) {
    over(!(await jako(kdo, 'select id from public.ohlas')).rows?.length && !(await jako(kdo, 'select * from public.ohlas_napojeni')).rows?.length
      && (await jako(kdo, 'select public.ohlasy_jsem_majitel() v')).rows?.[0]?.v !== true, `ohlasy: ${jm} nevidí nic`);
  }
  over((await jako(null, 'select id from public.ohlas')).chyba && (await jako(null, 'select public.ohlasy_jsem_majitel()')).chyba && (await jako(S, 'select * from public.ohlas_prispevek')).chyba, 'ohlasy: veřejný klíč ne, pomocná tabulka není pro appku');
  over((await jako(S, "update public.ohlas set stav = 'rucne'")).chyba && (await jako(S, 'delete from public.ohlas')).chyba && (await jako(S, 'update public.ohlas_napojeni set majitel = null')).chyba
    && (await jako(S, "insert into public.ohlas (sit, druh, externi_id, kdy) values ('ig', 'komentar', 'x', now())")).chyba, 'ohlasy: z appky nejde přepsat, smazat ani podstrčit');
  const zal = (await jakoSluzba('select public.zaloha_data() z')).rows[0].z;
  over(zal.tabulky.osoba?.length && !Object.keys(zal.tabulky).some((t) => t.startsWith('ohlas')) && !JSON.stringify(zal).includes('Super pěna!'), 'ohlasy: do zálohy na Disk nejdou');

  // do telefonu: hned, i v noci; když si majitel noc vypne, přijde ráno jeden souhrn
  let pred = await kolik();
  over((await jako(S2, 'select public.ohlasy_v_noci(false)')).chyba && !(await jako(S, 'select public.ohlasy_v_noci(false)')).chyba, 'ohlasy: noční oznámení vypne jen majitel');
  over(await oznam('2026-12-28T23:30:00+01:00') === 0 && await kolik() === pred, 'ohlasy: s vypnutou nocí telefon mlčí');
  over(await oznam('2026-12-29T08:00:00+01:00') === 3 && await kolik() === pred + 1, 'ohlasy: ráno jedna zpráva za všechno');
  let z = await zprava();
  over(z.osoby.join() === S && z.nazev === '3 nové ohlasy z Instagramu a Facebooku' && z.text.includes('@ridic: Super pěna!'), 'ohlasy: souhrn jen majiteli, druhému správci ne', JSON.stringify(z));
  over(await oznam('2026-12-29T09:00:00+01:00') === 0, 'ohlasy: podruhé se totéž nehlásí');
  await jako(S, 'select public.ohlasy_v_noci(true)');
  await uloz({ polozky: [kom('k4', { autor: null, text: 'Kolik stojí\nprogram?', kdy: '2026-12-29T21:10:00Z' })] }, '2026-12-29T22:11:00+01:00');
  over(await oznam('2026-12-29T22:11:00+01:00') === 1, 'ohlasy: jinak se hlásí i večer');
  z = await zprava();
  over(z.nazev === 'Komentář na Instagramu' && z.text === 'Někdo: Kolik stojí program?' && z.id === (await radek('k4')).id, 'ohlasy: jeden nový se hlásí podle druhu', JSON.stringify(z));

  // odeslání: zámek proti dvojímu ťuknutí, zápis, vrácení po chybě
  const k1 = (await radek('k1')).id;
  over((await jakoSluzba('select public.ohlasy_zamkni($1, $2, $3) v', [k1, S, 'Díky!'])).rows?.[0]?.v?.stav === 'odesila', 'ohlasy: odpověď se zamkne');
  over((await jakoSluzba('select public.ohlasy_zamkni($1, $2, $3) v', [k1, S, 'Díky!'])).chyba?.includes('právě odesílá'), 'ohlasy: podruhé se neodešle');
  over((await jako(S, "select public.ohlas_vyrid($1, 'preskoceno')", [k1])).chyba?.includes('už odešla'), 'ohlasy: odesílaný nejde odklidit');
  await jakoSluzba('select public.ohlasy_vrat($1)', [k1]);
  o = await radek('k1');
  over(o.stav === 'novy' && o.navrh === 'Díky!' && o.odpoved === null && o.vyridil === null, 'ohlasy: po chybě zůstane rozepsaný text', JSON.stringify(o));
  await jakoSluzba('select public.ohlasy_zamkni($1, $2, $3)', [k1, S, 'Díky moc!']);
  await jakoSluzba("select public.ohlasy_odeslano($1, 'odpovezeno', 'r1')", [k1]);
  o = await radek('k1');
  over(o.stav === 'odpovezeno' && o.odpoved === 'Díky moc!' && o.odpoved_id === 'r1' && o.vyridil === S && o.vyrizeno, 'ohlasy: odeslaná odpověď je podepsaná', JSON.stringify(o));
  over((await jakoSluzba('select public.ohlasy_zamkni($1, $2, $3)', [k1, S, 'Ještě'])).chyba?.includes('vyřízené') && (await jako(S, "select public.ohlas_vyrid($1, 'novy')", [k1])).chyba, 'ohlasy: na vyřízený už se neodpovídá');
  await uloz({ polozky: [kom('k1', { vyrizeno: true, text: 'Super pěna!!', nase_odpoved: 'Díky moc!' })] });
  o = await radek('k1');
  over(o.stav === 'odpovezeno' && o.text === 'Super pěna!!', 'ohlasy: další stažení doplní text a stav nechá');

  // Meta neodpověděla: když se odpověď najde, je vyřízeno; když ne, za 10 minut se vrátí
  const za = (minut) => new Date(Date.now() + minut * 60e3).toISOString();
  const k4 = (await radek('k4')).id;
  await jakoSluzba('select public.ohlasy_zamkni($1, $2, $3)', [k4, S, 'Od 40 Kč [doplň]']);
  await uloz({ polozky: [kom('k4', { vyrizeno: true, nase_odpoved: 'Starší odpověď', nase_kdy: za(-30) })] }, za(5));
  over((await radek('k4')).stav === 'odesila', 'ohlasy: nejistá odpověď chvíli čeká na ověření (cizí starší se nepočítá)');
  await uloz({ polozky: [] }, za(11));
  o = await radek('k4');
  over(o.stav === 'novy' && o.navrh === 'Od 40 Kč [doplň]', 'ohlasy: nenašla se, vrátí se i s textem', JSON.stringify(o));
  await jakoSluzba('select public.ohlasy_zamkni($1, $2, $3)', [k4, S, 'Napiš nám']);
  await uloz({ polozky: [kom('k4', { vyrizeno: true, nase_odpoved: 'Napiš nám', nase_kdy: za(0) })] }, za(1));
  o = await radek('k4');
  over(o.stav === 'odpovezeno' && o.odpoved === 'Napiš nám' && o.vyridil === S, 'ohlasy: našla se, je odpovězeno', JSON.stringify(o));

  // odpověď vznikla přímo na síti: ohlas zmizí z čekajících a je vidět, co napsal; vrácený už to samé neodklidí
  await uloz({ polozky: [kom('j1', { autor: '@rychlik' })] });
  await uloz({ polozky: [kom('j1', { vyrizeno: true, nase_odpoved: 'Děkujeme!', nase_kdy: '2026-12-28T11:30:00Z' })] }, '2026-12-28T12:31:00+01:00');
  o = await radek('j1');
  over(o.stav === 'jinde' && o.odpoved === 'Děkujeme!' && o.vyridil === null, 'ohlasy: odpověděl někdo přímo na Instagramu', JSON.stringify(o));
  await jako(S, "select public.ohlas_vyrid($1, 'novy')", [o.id]);
  await uloz({ polozky: [kom('j1', { vyrizeno: true, nase_odpoved: 'Děkujeme!', nase_kdy: '2026-12-28T11:30:00Z' })] });
  o = await radek('j1');
  over(o.stav === 'novy' && o.odpoved === null, 'ohlasy: vrácený zůstane čekat, i když tam ta odpověď pořád je', JSON.stringify(o));
  await jakoSluzba('select public.ohlasy_jinde($1, $2, $3)', [o.id, 'Druhá odpověď', za(0)]);
  over((await radek('j1')).stav === 'jinde' && (await radek('j1')).odpoved === 'Druhá odpověď', 'ohlasy: zjištěno těsně před odesláním');

  // návrhy: každý se píše jen jednou, po třech nezdarech už ne; na přání znovu
  const kNapsani = async (...a) => (await jakoSluzba(`select * from public.ohlasy_k_napsani(${a.map((_, i) => `$${i + 1}`).join(', ')})`, a)).rows;
  await db.exec("update public.ohlas set stav = 'preskoceno' where stav = 'novy'");
  await uloz({ polozky: [kom('n1', { text: 'Berete karty?' }), { sit: 'ig', druh: 'pozvanka', externi_id: 'n2', autor: '@b' }], pozvanky: ['n2'] });
  over((await kNapsani(null, null, T0)).map((x) => x.externi_id).join() === 'n1' && (await kNapsani(null, null, T0)).length === 0, 'ohlasy: návrh se píše jednou a pozvánka ho nepotřebuje');
  over((await kNapsani(null, null, '2026-12-28T12:05:00+01:00')).length === 1 && (await kNapsani(null, null, '2026-12-28T12:10:00+01:00')).length === 1 && (await kNapsani(null, null, '2026-12-28T12:15:00+01:00')).length === 0, 'ohlasy: nevyšlo to třikrát, dost');
  const n1 = (await radek('n1')).id;
  const ulozNavrhy = async (...a) => jakoSluzba(`select public.ohlasy_uloz_navrh(${a.map((_, i) => `$${i + 1}`).join(', ')}) v`, a);
  for (const malo of [['Jasně.'], ['Jasně.', 'Kartou i mincí.'], ['Jasně.', ' Jasně. ', 'Kartou.', ''], ['', ' ']]) {
    over((await ulozNavrhy(n1, malo, null)).chyba?.includes('aspoň tři') && (await radek('n1')).navrhy === null, 'ohlasy: méně než tři různé návrhy se neuloží', JSON.stringify(malo));
  }
  over((await ulozNavrhy(n1, [' Jasně, i kartou. ', 'Kartou i mincí 💦', 'Bereme. Co jezdíš?\n'], '')).rows[0].v === true, 'ohlasy: návrhy se uloží');
  o = await radek('n1');
  over(o.navrhy.join('|') === 'Jasně, i kartou.|Kartou i mincí 💦|Bereme. Co jezdíš?' && o.navrh === null && o.rada === null && o.navrh_od === null && o.stav === 'novy', 'ohlasy: tři návrhy v pořadí, samy nic neodešlou', JSON.stringify(o));
  over((await kNapsani(null, null, '2026-12-28T13:00:00+01:00')).length === 0 && (await kNapsani(n1, 'kratší', T0))[0]?.navrh_prani === 'kratší', 'ohlasy: hotový se nepíše znovu, na přání ano');
  over((await ulozNavrhy(n1, null, null)).rows[0].v === true && (await radek('n1')).navrhy === null && (await kNapsani(null, null, '2026-12-28T13:00:00+01:00')).length === 1, 'ohlasy: když se k nim vrátí prázdno, napíšou se znovu');
  over((await ulozNavrhy(k1, ['Pozdě', 'Ještě později', 'Nikdy'])).rows[0].v === false && (await radek('k1')).odpoved === 'Díky moc!', 'ohlasy: k vyřízenému se návrh nezapíše');

  // pozvánka zmizela u Mety = vyřízená jinde; přijatá z appky zůstane přijatá
  await uloz({ polozky: [{ sit: 'ig', druh: 'pozvanka', externi_id: 'm11', autor: '@c' }], pozvanky: ['m11'] });
  await uloz({ polozky: [], pozvanky: null });
  over((await radek('m11', 'pozvanka')).stav === 'novy', 'ohlasy: když se pozvánky nepodaří zjistit, nic se nemění');
  await uloz({ polozky: [], pozvanky: [] });
  over((await radek('m11', 'pozvanka')).stav === 'jinde', 'ohlasy: pozvánka vyřízená v Instagramu zmizí z čekajících');
  await uloz({ polozky: [{ sit: 'ig', druh: 'pozvanka', externi_id: 'm10', autor: '@b' }], pozvanky: ['m10'] });
  await jakoSluzba('select public.ohlasy_zamkni($1, $2, $3)', [(await radek('m10', 'pozvanka')).id, S, 'prijmout']);
  await uloz({ polozky: [], pozvanky: [] });
  over((await radek('m10', 'pozvanka')).stav === 'prijato', 'ohlasy: nejistá pozvánka, která u Mety zmizela, je přijatá');

  // majitel v appce: nechat být, vrátit; ostatní ne
  const ozn = (await radek('m9', 'oznaceni')).id;
  for (const kdo of [A, S2, null]) over((await jako(kdo, "select public.ohlas_vyrid($1, 'rucne')", [ozn])).chyba, 'ohlasy: vyřídit smí jen majitel');
  over(!(await jako(S, "select public.ohlas_vyrid($1, 'rucne')", [ozn])).chyba && (await radek('m9', 'oznaceni')).vyridil === S, 'ohlasy: vyřízeno ručně');
  await oznam('2026-12-30T07:59:00+01:00');
  over(!(await jako(S, "select public.ohlas_vyrid($1, 'novy')", [ozn])).chyba && (await radek('m9', 'oznaceni')).stav === 'novy' && await oznam('2026-12-30T08:00:00+01:00') === 0, 'ohlasy: vrácený čeká dál, jako nový se znovu nehlásí');
  over((await jako(S, "select public.ohlas_vyrid($1, 'odpovezeno')", [ozn])).chyba, 'ohlasy: „odpovězeno“ si appka sama nenapíše');

  // co leží déle než den, připomene se jednou denně (Michal: „prehlizim co se v nem deje“)
  await db.exec("delete from public.ohlas; update public.ohlas_napojeni set pripomenuto = null, pripojeno = now()");
  await uloz({ polozky: [kom('c1', { kdy: '2026-12-28T10:00:00Z' }), kom('c2', { kdy: '2026-12-28T10:30:00Z', autor: '@druhy' })] });
  over(await oznam() === 2, 'ohlasy: dva nové');
  over(await oznam('2026-12-29T11:00:00+01:00') === 0, 'ohlasy: do dne se nepřipomíná');
  pred = await kolik();
  over(await oznam('2026-12-30T07:30:00+01:00') === 0 && await oznam('2026-12-30T10:00:00+01:00') === 2 && await kolik() === pred + 1, 'ohlasy: po dni připomínka, až po deváté');
  z = await zprava();
  over(z.nazev === 'Na reakci čekají 2 ohlasy, nejdéle 2 dny' && z.text.startsWith('@ridic') && z.id === (await radek('c1')).id, 'ohlasy: připomínka řekne kolik a jak dlouho', JSON.stringify(z));
  over(await oznam('2026-12-30T15:00:00+01:00') === 0 && await oznam('2026-12-31T10:00:00+01:00') === 2, 'ohlasy: připomínka jen jednou denně');
  for (const id of ['c1', 'c2']) await jako(S, "select public.ohlas_vyrid($1, 'preskoceno')", [(await radek(id)).id]);
  over(await oznam('2027-01-02T10:00:00+01:00') === 0, 'ohlasy: co nechá být, se nepřipomíná');

  // stahování nejde: neplatný token hned, jinak až po hodině, nejvýš jednou denně, v noci nikdy; jen majiteli, ne přes hlídače
  const nevyslo = async (text, vazna, t) => (await jakoSluzba('select public.ohlasy_nevyslo($1, $2, $3::timestamptz) v', [text, vazna, t])).rows[0].v;
  await db.query("update public.ohlas_napojeni set pripojeno = '2026-12-01', posledni_uspech = '2026-12-28T11:30:00+01:00', chyba_ohlasena = null");
  over(await nevyslo('Meta teď neodpovídá.', false, T0) === false, 'ohlasy: krátký výpadek Mety nikoho nebudí');
  over(await nevyslo('Meta teď neodpovídá.', false, '2026-12-28T22:00:00+01:00') === false, 'ohlasy: výpadek v noci počká do rána');
  over(await nevyslo('Meta teď neodpovídá.', false, '2026-12-29T08:00:00+01:00') === true && await nevyslo('Meta teď neodpovídá.', false, '2026-12-29T08:01:00+01:00') === false, 'ohlasy: po hodině bez stažení jedna zpráva');
  z = await zprava();
  over(z.nazev === 'Instagram a Facebook se nestahují' && z.osoby.join() === S && (await db.query("select count(*)::int n from public.hlidac where klic = 'ohlasy'")).rows[0].n === 0, 'ohlasy: zpráva o výpadku jde jen majiteli', JSON.stringify(z));
  await db.exec('update public.ohlas_napojeni set chyba_ohlasena = null, posledni_uspech = now()');
  over(await nevyslo('Token neplatí.', true, '2026-12-30T12:00:00+01:00') === true, 'ohlasy: neplatný token se ohlásí hned');
  await jakoSluzba("select public.ohlasy_nastav_tajne('meta', null)");
  await jakoSluzba("select public.ohlasy_nastav_tajne('claude', null)");
  over((await db.query("select count(*)::int n from vault.secrets where name in ('meta_token', 'ohlasy_claude')")).rows[0].n === 0, 'ohlasy: odpojení klíče smaže');
  // majitel přestal být správcem nebo je vypnutý: nevidí nic nikdo a nic se neposílá
  await db.query("update public.osoba set role = 'zamestnanec' where id = $1", [S]);
  await uloz({ polozky: [kom('x1')] });
  over(!(await jako(S, 'select id from public.ohlas')).rows?.length && await oznam() === 0, 'ohlasy: kdo přestane být správcem, o ohlasy přijde');
  await db.query("update public.osoba set role = 'spravce' where id = $1", [S]);
}

// ---------- Ohlasy: soukromé zprávy (db/063) ----------
{
  const uloz = async (konverzace, t) => (await jakoSluzba('select public.ohlasy_uloz_zpravy($1::jsonb, $2::timestamptz) v', [JSON.stringify({ konverzace }), t])).rows?.[0]?.v?.novych;
  const ulozKomentare = async (t) => jakoSluzba("select public.ohlasy_uloz('{}'::jsonb, $1::timestamptz)", [t]);
  const oznam = async (t) => (await jakoSluzba('select public.ohlasy_oznam($1::timestamptz) v', [t])).rows?.[0]?.v;
  const radky = async (konv) => (await db.query("select * from public.ohlas where druh = 'zprava' and prispevek_id = $1 order by kdy", [konv])).rows;
  const zprava = async () => (await db.query("select body->'record' r from net.odeslane where body->>'table' = 'zapisnik_pripominka' order by id desc limit 1")).rows[0]?.r;
  const T = (hm, den = 28) => `2026-12-${den}T${hm}:00+01:00`;
  const k = (konv, id, text, kdy, navic = {}) => ({ sit: 'ig', konverzace_id: konv, zmeneno: kdy || navic.nase_kdy, komu: `u-${konv}`, autor: `@${konv}`, odkaz: `https://ig.me/m/${konv}`,
    konverzace: [{ my: false, text, kdy }], externi_id: id, text, kdy, uzavreno: false, nase_odpoved: null, nase_kdy: null, ...navic });
  await db.exec("delete from public.ohlas; delete from net.odeslane; update public.ohlas_napojeni set pripomenuto = null, v_noci = true");

  // první stažení: čeká jen to z posledního týdne; „díky“ po naší odpovědi a zodpovězené konverzace neruší
  over(await uloz([k('a', 'a1', 'Tajná zpráva: jde u vás umýt karavan?', T('11:00')), k('b', 'b1', 'Dávná otázka', '2026-12-10T10:00:00Z'), k('c', 'c1', 'Díky 👍', T('10:00'), { uzavreno: true }),
    k('d', null, null, null, { nase_odpoved: 'Jasně, přijeď.', nase_kdy: T('09:00') })], T('12:00')) === 1, 'zprávy: při prvním stažení čeká jen nezodpovězená z posledního týdne');
  over((await radky('a'))[0]?.stav === 'novy' && !(await radky('b')).length && (await radky('c'))[0]?.stav === 'preskoceno' && !(await radky('d')).length
    && (await db.query('select count(*)::int n from public.ohlas_konverzace')).rows[0].n === 4, 'zprávy: poděkování je mezi vyřízenými, staré a zodpovězené se neukládají, ale ví se o nich');
  let a = (await radky('a'))[0];
  over(a.odpovedet_na === 'u-a' && a.konverzace.length === 1 && a.autor === '@a' && a.externi_id === 'a1', 'zprávy: komu poslat a co si psali', JSON.stringify(a));
  over((await jako(S, "select id from public.ohlas where druh = 'zprava'")).rows?.length === 2 && !(await jako(A, "select id from public.ohlas where druh = 'zprava'")).rows?.length, 'zprávy: vidí je jen majitel');
  for (const kdo of [S, A, null]) over((await jako(kdo, 'select * from public.ohlas_konverzace')).chyba && (await jako(kdo, "select public.ohlasy_uloz_zpravy('{}')")).chyba, 'zprávy: appka na konverzace a ukládání nedosáhne');
  over(!JSON.stringify((await jakoSluzba('select public.zaloha_data() z')).rows[0].z).includes('Tajná zpráva'), 'zprávy: do zálohy na Disk nejdou');
  over(await oznam(T('12:00')) === 1 && (await zprava()).nazev === 'Zpráva na Instagramu' && (await zprava()).text === '@a: Tajná zpráva: jde u vás umýt karavan?' && (await zprava()).osoby.join() === S, 'zprávy: do telefonu jen majiteli', JSON.stringify(await zprava()));

  // další zpráva v téže konverzaci: pořád jeden ohlas, znovu se ohlásí a návrhy se napíšou znovu
  const kNapsani = async (t) => (await jakoSluzba('select * from public.ohlasy_k_napsani(null, null, $1::timestamptz)', [t])).rows;
  over((await kNapsani(T('12:01'))).map((x) => x.externi_id).join() === 'a1', 'zprávy: návrhy se píšou i ke zprávám');
  await jakoSluzba('select public.ohlasy_uloz_navrh($1, $2)', [a.id, ['Jde, v boxu 5.', 'Jasně, box 5', 'Jde! Jak je vysoký?']]);
  over(await uloz([k('a', 'a1', 'Tajná zpráva: jde u vás umýt karavan?', T('11:00'))], T('12:02')) === 0 && (await radky('a'))[0].navrhy.length === 3, 'zprávy: beze změny se nic neděje');
  over(await uloz([k('a', 'a2', 'Tajná zpráva: jde u vás umýt karavan?\nMá 3 metry.', T('12:05'))], T('12:06')) === 1, 'zprávy: přidal další zprávu');
  const dve = await radky('a');
  over(dve.length === 1 && dve[0].id === a.id && dve[0].text.endsWith('Má 3 metry.') && dve[0].navrhy === null && dve[0].oznameno === null && dve[0].navrh_pokusu === 0, 'zprávy: jeden ohlas, doplněný text, nové návrhy', JSON.stringify(dve));
  over(await oznam(T('12:06')) === 1 && (await kNapsani(T('12:06'))).length === 1, 'zprávy: znovu se ohlásí a píšou se nové návrhy');

  // odpověď z appky, další zpráva od něj je nový ohlas; přímá odpověď na síti ohlas odklidí
  await jakoSluzba('select public.ohlasy_zamkni($1, $2, $3)', [a.id, S, 'Jde, zajeď do boxu 5.']);
  await jakoSluzba("select public.ohlasy_odeslano($1, 'odpovezeno', 'm1')", [a.id]);
  over(await uloz([k('a', null, null, null, { nase_odpoved: 'Jde, zajeď do boxu 5.', nase_kdy: T('12:10') })], T('12:11')) === 0 && (await radky('a')).length === 1, 'zprávy: vlastní odpověď nic nezaloží');
  over(await uloz([k('a', 'a3', 'A kolik to bude stát?', T('12:20'), { nase_odpoved: 'Jde, zajeď do boxu 5.', nase_kdy: T('12:10') })], T('12:21')) === 1 && (await radky('a')).map((x) => x.stav).join() === 'odpovezeno,novy', 'zprávy: další otázka je nový ohlas');
  await uloz([k('a', null, null, null, { nase_odpoved: 'Zhruba dvě stovky.', nase_kdy: T('12:25') })], T('12:26'));
  a = (await radky('a'))[1];
  over(a.stav === 'jinde' && a.odpoved === 'Zhruba dvě stovky.' && a.vyridil === null, 'zprávy: někdo odpověděl přímo na Instagramu', JSON.stringify(a));
  await jako(S, "select public.ohlas_vyrid($1, 'novy')", [a.id]);
  await db.query('update public.ohlas set vraceno = $1 where id = $2', [T('12:30'), a.id]);
  await uloz([k('a', null, null, null, { nase_odpoved: 'Zhruba dvě stovky.', nase_kdy: T('12:25') })], T('12:31'));
  over((await radky('a'))[1].stav === 'novy', 'zprávy: vrácená mezi čekající tam zůstane');
  await jako(S, "select public.ohlas_vyrid($1, 'preskoceno')", [a.id]);
  over(await uloz([k('a', 'a3', 'A kolik to bude stát?', T('12:20'))], T('12:32')) === 0 && (await radky('a')).length === 2, 'zprávy: co nechal být, se znovu neobjeví');

  // vrátí mezi čekající starší zprávu a člověk mezitím smaže obě novější: nic nespadne
  await uloz([k('s', 's1', 'První', T('12:40'))], T('12:41'));
  await jako(S, "select public.ohlas_vyrid($1, 'preskoceno')", [(await radky('s'))[0].id]);
  await uloz([k('s', 's2', 'Druhá', T('12:42'))], T('12:43'));
  await jako(S, "select public.ohlas_vyrid($1, 'novy')", [(await radky('s'))[0].id]);
  over(await uloz([k('s', 's1', 'První', T('12:40'))], T('12:44')) === 0 && (await radky('s')).map((x) => x.externi_id).join() === 's1,s2', 'zprávy: smazané novější zprávy nic nerozbijí');
  await db.exec("delete from public.ohlas where prispevek_id = 's'");

  // Meta při odesílání neodpověděla
  const zamkni = async (id, t) => { await jakoSluzba('select public.ohlasy_zamkni($1, $2, $3)', [id, S, 'Odpověď']); await db.query('update public.ohlas set odesila_od = $1 where id = $2', [t, id]); };
  await uloz([k('e', 'e1', 'Máte vysavač?', T('13:00')), k('f', 'f1', 'Máte měničku?', T('13:00'), { sit: 'fb' })], T('13:01'));
  const [e1, f1] = [(await radky('e'))[0], (await radky('f'))[0]];
  over(await oznam(T('13:01')) === 2, 'zprávy: dvě najednou v jedné zprávě');
  await zamkni(e1.id, T('13:05')); await zamkni(f1.id, T('13:05'));
  await uloz([k('e', 'e2', 'A kartou?', T('13:06'), { nase_odpoved: 'Odpověď', nase_kdy: T('13:05') }), k('f', 'f2', 'Máte měničku?\nHaló?', T('13:06'), { sit: 'fb', nase_odpoved: 'Dávno', nase_kdy: T('08:00') })], T('13:07'));
  over((await radky('e')).map((x) => x.stav).join() === 'odpovezeno,novy' && (await radky('e'))[0].odpoved === 'Odpověď', 'zprávy: odeslaná se našla a jeho další zpráva čeká zvlášť');
  over((await radky('f')).length === 1 && (await radky('f'))[0].stav === 'odesila' && (await radky('f'))[0].text.endsWith('Haló?'), 'zprávy: nejistá čeká na ověření, i když mezitím psal dál');
  await ulozKomentare(T('13:16'));
  over((await radky('f'))[0].stav === 'novy' && (await radky('f'))[0].navrh === 'Odpověď', 'zprávy: nenašla se, vrátí se i s rozepsaným textem');

  // připomínka, než skončí 24 hodin: jednou, jen přes den; večer i kvůli těm, které to skončí v noci
  await db.exec("delete from public.ohlas; update public.ohlas_napojeni set pripomenuto = null");
  await uloz([k('g', 'g1', 'Jedete na Silvestra?', T('14:30'), { sit: 'fb', autor: 'Pavel' })], T('14:31'));
  over(await oznam(T('14:31')) === 1 && (await zprava()).nazev === 'Zpráva v Messengeru', 'zprávy: Messenger');
  over(await oznam(T('09:00', 29)) === 0 && await oznam(T('10:29', 29)) === 0, 'zprávy: dokud je času dost, telefon mlčí');
  over(await oznam(T('11:00', 29)) === 1 && (await zprava()).nazev === 'Na zprávu jde odpovědět ještě 3 hodiny' && (await zprava()).text === 'Pavel: Jedete na Silvestra?', 'zprávy: připomínka před koncem 24 hodin', JSON.stringify(await zprava()));
  over(await oznam(T('11:01', 29)) === 0, 'zprávy: připomene se jen jednou');
  await jako(S, "select public.ohlas_vyrid($1, 'preskoceno')", [(await radky('g'))[0].id]);
  await uloz([k('h', 'h1', 'Noční dotaz', T('02:00', 29))], T('02:01', 29));
  await oznam(T('02:01', 29));
  over(await oznam(T('17:00', 29)) === 0 && await oznam(T('18:00', 29)) === 1 && (await zprava()).nazev === 'Na zprávu jde odpovědět ještě 8 hodin', 'zprávy: co skončí v noci, připomene se večer', JSON.stringify(await zprava()));

  // vyřízené zprávy se po 90 dnech mažou, komentáře zůstávají
  await db.exec("update public.ohlas set stav = 'odpovezeno', kdy = '2026-09-01T10:00:00Z', prijato = '2026-09-01T10:00:00Z' where prispevek_id = 'h'");
  await jakoSluzba('select public.ohlasy_uloz($1::jsonb, $2::timestamptz)', [JSON.stringify({ polozky: [{ sit: 'ig', druh: 'komentar', externi_id: 'z1', kdy: '2026-08-01T10:00:00Z', text: 'x' }] }), '2026-08-01T11:00:00Z']);
  await db.exec("update public.ohlas set stav = 'odpovezeno' where externi_id = 'z1'");
  await uloz([], T('20:00', 29));
  over(!(await radky('h')).length && (await db.query("select count(*)::int n from public.ohlas where externi_id = 'z1'")).rows[0].n === 1, 'zprávy: vyřízené se po 90 dnech smažou');
}

console.log(`Testy databáze: ${ok} v pořádku, ${chyby.length} chyb.`);
if (chyby.length) { console.log(chyby.join('\n')); process.exit(1); }
