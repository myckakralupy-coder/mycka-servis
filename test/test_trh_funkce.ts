// Funkce trh celá, bez sítě: burza, kurz, ČHMÚ i databáze jsou podvržené (fetch). Pouští test/test_spotreba.mjs přes Deno.
// deno-lint-ignore-file no-explicit-any
import { pridejDny, dnesISO } from '../js/logika.js';
import { VYCHOZI_SPOTREBA } from '../js/spotreba.js';
Deno.env.set('SUPABASE_URL', 'https://projekt.test');
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'servisni');
let obsluha: any = null;
(Deno as any).serve = (h: any) => { obsluha = h; return {}; };
let ok = 0;
const chyby: string[] = [];
const over = (popis: string, je: unknown, ma: unknown) => { const [a, b] = [JSON.stringify(je), JSON.stringify(ma)]; if (a === b) ok += 1; else chyby.push(`✗ ${popis}\n   je:     ${a}\n   má být: ${b}`); };

const dnes = dnesISO();
const minuly = `${pridejDny(`${dnes.slice(0, 7)}-01`, -1).slice(0, 7)}-01`;
const db: Record<string, any[]> = { trh_den: [], trh_stav: [], faktura: [{ id: 'f1', dodavatel: 'A', druh: 'faktura', cislo: '2099000006', vs: null, odkaz: 'https://x.test', celkem: null, rucne: false, stav: 'kontrola', chyby: ['chybí částka'], upozorneni: [] },
    { id: 'f2', dodavatel: 'B', druh: 'faktura', cislo: '77', vs: '77', vystaveno: `${dnes.slice(0, 7)}-01`, obdobi: minuly, mena: 'CZK', kurz: 1, zaklad_kc: 20000, celkem_kc: 20000, k_uhrade: 20000, mesicu: 1, zaplaceno: true, rucne: false, stav: 'ok', chyby: [], upozorneni: [], polozky: [] }],
  ucet_pohyb: [{ id: 1, datum: dnes, castka: -12345, vs: '2099000006', typ: 'Platba' }], vyuctovani: [{ cislo: '1', obdobi: minuly, elektrina_kwh: 9000, elektrina_kc: 90000, elektrina_sprava_kc: 16200, voda_m3: 300, voda_kc: 3900, teplo_gj: 20, teplo_kc: 12000 }],
  odecet: [1, 2, 3, 4, 5].flatMap((b) => [0, 1, 2].map((i) => ({ misto_id: `box${b}`, datum: i === 2 ? dnes : i ? `${dnes.slice(0, 7)}-01` : minuly, mth: 1000 + i * 80 }))), meridlo_odecet: [], trzba: [], nastaveni: [{ klic: 'vyplata', hodnota: { zaokrouhleni_min: 15 } }, { klic: 'limit_hodin_den', hodnota: 8 }, { klic: 'pretazeni_od', hodnota: '2000-01-01' }, { klic: 'spravce_lide_naklady', hodnota: { lide: { 'osoba-00001': [{ od: '2000-01', zpusob: 'faktura', dodavatel: 'B', fix: 1000 }] } } }], trh_cena: [{ klic: 'el_prirazka', plati_od: '2020-01-01', hodnota: 1.3 }],
  spotreba: VYCHOZI_SPOTREBA, zaznam: [], dodavatel: [{ klic: 'A', nazev: 'A', kategorie: 'lide' }], platba_zarazeni: [], ucet_fio: [{ historie_od: '2020-01-01' }], naklad: [], nalez: [], osoba: [{ id: 'osoba-00001', jmeno: 'Alena', role: 'zamestnanec', aktivni: true }], osoba_sazba: [{ osoba_id: 'osoba-00001', sazba_kc_h: 200 }],
  pretazeni: [],
  dochazka: [{ osoba_id: 'osoba-00001', den: `${minuly.slice(0, 7)}-05`, prichod: `${minuly.slice(0, 7)}-05T06:00:00Z`, odchod: `${minuly.slice(0, 7)}-05T16:00:00Z` }] };
const hlaseni: any[] = [];
const dotazy: string[] = [];
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status });
globalThis.fetch = (async (vstup: any, o: any = {}) => {
  const u = new URL(String(vstup)); dotazy.push(u.hostname);
  if (u.hostname === 'api.energy-charts.info') {
    const s: number[] = []; const c: number[] = [];
    for (let t = Date.parse(`${u.searchParams.get('start')}T00:00:00Z`); t < Date.parse(`${pridejDny(u.searchParams.get('end')!, 1)}T00:00:00Z`); t += 3600e3) { s.push(t / 1000); c.push(100); }
    return json({ unix_seconds: s, price: c });
  }
  if (u.hostname === 'api.frankfurter.dev') return json({ rates: { [pridejDny(dnes, -50)]: { CZK: 25 } } });
  if (u.hostname === 'opendata.chmi.cz') {
    const m = u.pathname.match(/-(\d{6,8})\.json$/)![1]; const od = `${m.slice(0, 4)}-${m.slice(4, 6)}-${m.slice(6, 8) || '01'}`; const values: unknown[] = [];
    for (let i = 0; i < (m.length === 8 ? 24 : 31 * 24); i += 1) { const t = new Date(Date.parse(`${od}T00:00:00Z`) + i * 3600e3); if (t.toISOString().slice(0, 10) < dnes && t.toISOString().slice(0, m.length === 8 ? 10 : 7) === od.slice(0, m.length === 8 ? 10 : 7)) values.push(['s', 'T', t.toISOString(), 5], ['s', 'H', t.toISOString(), 80]); }
    return json({ data: { data: { values } } });
  }
  if (u.pathname === '/rest/v1/rpc/trh_klic_plati') return json(JSON.parse(o.body).p_klic === 'x'.repeat(64));
  if (u.pathname === '/rest/v1/rpc/hlidac_ohlas') { hlaseni.push(JSON.parse(o.body)); return json('id'); }
  const t = db[u.pathname.replace('/rest/v1/', '')];
  if (!t) throw new Error(`neznámé ${u}`);
  if (!o.method || o.method === 'GET') return json(t.filter((r) => [...u.searchParams].every(([k, v]) => (v === 'is.null' ? r[k] == null : v === 'not.is.null' ? r[k] != null : k === 'vs' || k === 'stav' ? String(r[k]) === v.slice(3) : true))));
  const telo = JSON.parse(o.body);
  if (o.method === 'PATCH') { const id = u.searchParams.get('id')!.slice(3); Object.assign(t.find((r) => r.id === id), telo); return json([]); }
  for (const r of Array.isArray(telo) ? telo : [telo]) { const pk = 'den' in r ? 'den' : 'id'; const s = t.find((x) => x[pk] === r[pk]); if (s) Object.assign(s, r); else t.push(r); }
  return json([], 201);
}) as typeof fetch;
await import('../supabase/functions/trh/index.ts');
const volej = async (telo: unknown, klic = 'x'.repeat(64)) => { const r = await obsluha(new Request('https://f.test/', { method: 'POST', headers: { Authorization: `Bearer ${klic}` }, body: JSON.stringify(telo) })); return { status: r.status, ...(await r.json()) }; };

over('bez klíče nic', (await volej({}, 'y'.repeat(64))).status, 403);
let v = await volej({});
over('doplní 45 dní burzy a kurzu a teploty do včerejška', [v.ok, v.chyby, v.spot, v.kurz, v.teploty], [true, [], 46, 46, 45]);
const d = db.trh_den.find((x) => x.den === pridejDny(dnes, -3));
over('den: Kč za MWh a 24 teplot', [d.spot_kc, d.teploty.length, d.teploty[12]], [2500, 24, 5]);
over('částka faktury z odkazu podle platby', [db.faktura[0].celkem, db.faktura[0].stav, db.faktura[0].chyby], [12345, 'ok', []]);
over('víc nových podezřelostí najednou = jedno souhrnné oznámení', [hlaseni.length >= 1 && hlaseni.length <= 3, v.ohlaseno.length >= 2, db.trh_stav[0].vysledek.ohlaseno.length], [true, true, v.ohlaseno.length]);
over('lidé: faktura proti hodinám z docházky', v.ohlaseno.filter((k: string) => k.startsWith('lide-')), [`lide-vic:osoba-00:${minuly.slice(0, 7)}`]);
const pred = hlaseni.length;
dotazy.length = 0;
v = await volej({});
over('podruhé nic nehlásí a nestahuje, co už má', [hlaseni.length, v.ohlaseno, dotazy.some((x) => x !== 'projekt.test')], [pred, [], false]);
console.log(`Funkce trh: ${ok} v pořádku, ${chyby.length} chyb.`);
if (chyby.length) { console.log(chyby.join('\n')); Deno.exit(1); }
