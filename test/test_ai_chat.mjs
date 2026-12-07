// Chat s AI v appce (supabase/functions/ai-chat): pomocníci, stejné nástroje jako konektor a celá funkce bez sítě (Deno).
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { seradModely, mysleni, schemaProGemini, deklaraceNastroju, rozhovor, textOdpovedi, vysledekProGemini, pokyny, jeZapis, doPulnociLimitu }
  from '../supabase/functions/ai-chat/pomocnici.ts';
import { NASTROJE, NASTROJE_ROLE } from '../supabase/functions/ai-chat/nastroje.ts';

const koren = join(dirname(fileURLToPath(import.meta.url)), '..');
let ok = 0;
const chyby = [];
const over = (popis, skutecne, cekane) => {
  if (JSON.stringify(skutecne) === JSON.stringify(cekane)) ok++;
  else chyby.push(`${popis}: čekal jsem ${JSON.stringify(cekane)}, je ${JSON.stringify(skutecne)}`);
};

// ---------- výběr modelu ----------
over('nejnovější verze, Pro → Flash → Lite, bez obrázků, řeči a náhledů navíc',
  seradModely(['models/gemini-2.5-flash', 'models/gemini-3.8-flash', 'models/gemini-3.8-flash-lite', 'models/gemini-3.8-pro',
    'models/gemini-3.8-flash-image', 'models/gemini-3.8-flash-tts', 'models/gemini-3.6-flash', 'models/text-embedding-004',
    'models/gemini-3.8-flash-live-preview', 'models/gemma-4-27b-it', 'models/gemini-3.9-flash-preview-11-2026']),
  ['gemini-3.9-flash-preview-11-2026', 'gemini-3.8-pro', 'gemini-3.8-flash', 'gemini-3.8-flash-lite', 'gemini-3.6-flash', 'gemini-2.5-flash']);
over('stabilní před náhledem stejné řady', seradModely(['gemini-3-flash-preview', 'gemini-3-flash', 'gemini-3-flash-latest']),
  ['gemini-3-flash', 'gemini-3-flash-latest', 'gemini-3-flash-preview']);
over('experimenty a aliasy bez verze ne', seradModely(['gemini-flash-latest', 'gemini-2.0-flash-thinking-exp-01-21', 'gemini-exp-1206']), []);
over('nejvýš 6', seradModely(Array.from({ length: 10 }, (_, i) => `gemini-3.${i}-flash`)).length, 6);
over('myšlení Gemini 3+', mysleni('gemini-3.8-flash'), { thinkingLevel: 'HIGH' });
over('myšlení 2.5 Pro', mysleni('gemini-2.5-pro'), { thinkingBudget: 32768 });
over('myšlení 2.5 Flash', mysleni('gemini-2.5-flash'), { thinkingBudget: 24576 });

// ---------- nástroje ----------
over('schéma bez additionalProperties, prázdný objekt pryč',
  schemaProGemini({ type: 'object', properties: { a: { type: 'array', items: { type: 'object', properties: { x: { type: 'string' } }, additionalProperties: false } } }, additionalProperties: false }),
  { type: 'object', properties: { a: { type: 'array', items: { type: 'object', properties: { x: { type: 'string' } } } } } });
over('bez parametrů', schemaProGemini({ type: 'object', properties: {}, additionalProperties: false }), undefined);
const decl = deklaraceNastroju();
over('25 nástrojů pro Gemini', decl.length, 25);
over('nástroj bez parametrů nemá parameters', 'parameters' in decl.find((x) => x.name === 'prehled'), false);
over('povinné parametry zůstanou', decl.find((x) => x.name === 'zapsat_motohodiny').parameters.required, ['box', 'mth']);
over('zápis vs čtení', [jeZapis('zapsat_servis'), jeZapis('servis'), jeZapis('neznamy')], [true, false, false]);

// stejné nástroje: konektor (ai/index.ts), chat (nastroje.ts) a databáze (ai_proved)
const jmena = (text) => [...text.matchAll(/\{ name: '([a-z_]+)'/g)].map((m) => m[1]).filter((n) => n !== 'navod').sort();
const konektor = readFileSync(join(koren, 'supabase/functions/ai/index.ts'), 'utf8');
over('chat má stejné nástroje jako konektor', NASTROJE.map((n) => n.name).sort(), jmena(konektor));
const sqlProved = readFileSync(join(koren, 'db/037_ai_chat.sql'), 'utf8').split('create or replace function public.ai_proved')[1].split('end $$;')[0];
over('databáze umí všechny nástroje', [...sqlProved.matchAll(/when '([a-z_]+)' then/g)].map((m) => m[1]).sort(), NASTROJE.map((n) => n.name).sort());
const popisy = (text) => Object.fromEntries([...text.matchAll(/\{ name: '([a-z_]+)', title: '([^']*)', description: '((?:[^'\\]|\\.)*)'/g)].map((m) => [m[1], `${m[2]}|${m[3]}`]));
const pk = popisy(konektor);
over('stejné popisy nástrojů jako konektor', NASTROJE.filter((n) => pk[n.name] !== `${n.title}|${n.description}`).map((n) => n.name), []);

// co kdo smí: chat (nastroje.ts) = databáze (db/039, ai_chat_nastroje)
const sql039 = readFileSync(join(koren, 'db/039_ai_chat_vsichni.sql'), 'utf8');
const sqlRole = (role) => (new RegExp(`when '${role}' then array\\[([^\\]]*)\\]`).exec(sql039)?.[1] || '').match(/'([a-z_]+)'/g)?.map((x) => x.slice(1, -1)) || [];
over('zaměstnanec: stejné nástroje v chatu i v databázi', [...NASTROJE_ROLE.zamestnanec].sort(), sqlRole('zamestnanec').sort());
over('brigádník: stejné nástroje v chatu i v databázi', [...NASTROJE_ROLE.brigada].sort(), sqlRole('brigada').sort());
over('nástroje rolí existují', [...NASTROJE_ROLE.zamestnanec, ...NASTROJE_ROLE.brigada].filter((n) => !NASTROJE.some((x) => x.name === n)), []);
over('deklarace podle role', [deklaraceNastroju('spravce').length, deklaraceNastroju('zamestnanec').length, deklaraceNastroju('brigada').length, deklaraceNastroju('nahled').length], [25, 20, 12, 0]);
const pz = pokyny({ jmeno: 'Ráďa', role: 'zamestnanec', navod: '' });
const pb = pokyny({ jmeno: 'Péťa', role: 'brigada', navod: '' });
over('pokyny pro zaměstnance a brigádníka', [pz.includes('Ráďa – zaměstnanec myčky'), pz.includes('raď, co má teď dělat'), pz.includes('Brigádník dělá'),
  pb.includes('Péťa – brigádník na myčce'), pb.includes('Brigádník dělá'), p0().includes('raď, co má teď dělat')], [true, true, false, true, true, false]);
function p0() { return pokyny({ jmeno: 'Michal', navod: '' }); }
// denní limity Google se obnovují o půlnoci v Kalifornii (PST = UTC−8 v prosinci)
over('do půlnoci v Kalifornii', [doPulnociLimitu(new Date('2026-12-07T08:00:00Z')), doPulnociLimitu(new Date('2026-12-07T07:00:00Z')), doPulnociLimitu(new Date('2026-12-07T20:00:00Z')), doPulnociLimitu(new Date('2026-12-08T07:59:50Z'))],
  [24 * 3600_000, 3600_000, 12 * 3600_000, 60_000]);

// ---------- rozhovor ----------
over('jen text, role se střídají, začíná a končí člověkem', rozhovor([
  { role: 'ai', text: 'Ahoj, co potřebuješ?' }, { role: 'ja', text: 'Zapiš olej' }, { role: 'ja', text: 'na boxu 2' },
  { role: 'ai', text: 'Zapsáno.' }, { role: 'ja', text: '  Díky  ' }, { role: 'ai', text: '' }, { role: 'x', text: 'nic' }, null, 'text',
]), [
  { role: 'user', parts: [{ text: 'Zapiš olej\n\nna boxu 2' }] }, { role: 'model', parts: [{ text: 'Zapsáno.' }] }, { role: 'user', parts: [{ text: 'Díky' }] },
]);
over('nekončí-li člověkem, poslední AI pryč', rozhovor([{ role: 'ja', text: 'A' }, { role: 'ai', text: 'B' }]), [{ role: 'user', parts: [{ text: 'A' }] }]);
over('posledních 30 zpráv', rozhovor(Array.from({ length: 50 }, (_, i) => ({ role: i % 2 ? 'ai' : 'ja', text: `z${i}` }))).length, 29);
over('dlouhá zpráva zkrácená', rozhovor([{ role: 'ja', text: 'x'.repeat(9000) }])[0].parts[0].text.length, 8000);
over('nesmysl = prázdný rozhovor', rozhovor('ahoj'), []);
over('text bez myšlenek', textOdpovedi([{ text: 'mysli', thought: true }, { text: 'Ahoj ' }, { functionCall: {} }, { text: 'Michale' }]), 'Ahoj Michale');
over('výsledek nástroje', vysledekProGemini({ ok: true, vysledek: { a: 1 } }), { vysledek: { a: 1 } });
over('chyba nástroje', vysledekProGemini({ ok: false, chyba: 'Box 9 neexistuje' }), { chyba: 'Box 9 neexistuje' });
over('dlouhý výsledek zkrácený', Object.keys(vysledekProGemini({ ok: true, vysledek: 'x'.repeat(50) }, 20)), ['vysledek_zkraceny', 'poznamka']);
const p = pokyny({ jmeno: 'Michal', ted: new Date('2026-12-07T15:30:00Z'), navod: '# Návod\nServis' });
over('pokyny: kdo, kdy (Praha), návod', [p.includes('Píše ti Michal'), p.includes('pondělí 7. 12. 2026, 16:30'), p.includes('dnes = 2026-12-07'), p.endsWith('# Návod\nServis')],
  [true, true, true, true]);

// ---------- celá funkce bez sítě (Deno) ----------
const deno = spawnSync('deno', ['--version'], { encoding: 'utf8' });
if (deno.status === 0) {
  const r = spawnSync('deno', ['run', '--quiet', '--no-check', '--allow-env', '--allow-read', join(koren, 'test/test_ai_chat_funkce.ts')], { encoding: 'utf8', timeout: 120000 });
  let v = null;
  try { v = JSON.parse((r.stdout || '').trim().split('\n').pop()); } catch { v = null; }
  if (!v) chyby.push(`funkce v Deno nedoběhla: ${r.stderr || r.stdout}`);
  else { ok += v.ok; chyby.push(...v.chyby.map((c) => `funkce: ${c}`)); }
} else {
  console.log('(Deno chybí – celá funkce chatu se netestuje)');
}

for (const c of chyby) console.log(`✗ ${c}`);
console.log(`Testy chatu s AI: ${ok} v pořádku, ${chyby.length} chyb.`);
process.exit(chyby.length ? 1 : 0);
