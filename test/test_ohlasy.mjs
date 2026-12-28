// Ohlasy z Instagramu a Facebooku (supabase/functions/ohlasy): převod odpovědí Mety a její chyby (meta.ts), zadání a výsledek
// návrhů od Claude (specialista.ts). Celou funkci s databází zkouší test_ohlasy_funkce.mjs.
import { casMety, chybaMety, jenPodekovani, komentareFb, komentareIg, kontrolaKomentaru, konverzaceMety, oznaceniFb, oznaceniIg, pozvankyIg, pripravOdpoved,
  pripravZpravu, recenzeFb, textZpravy, vytizeniMety } from '../supabase/functions/ohlasy/meta.ts';
import { chybaClaude, POKYNY, TVAR, usiliPokusu, vyberOpus, zadaniNavrhu, zpracujNavrh } from '../supabase/functions/ohlasy/specialista.ts';

let ok = 0;
const chyby = [];
const over = (popis, skutecne, cekane) => {
  if (JSON.stringify(skutecne) === JSON.stringify(cekane)) ok++;
  else chyby.push(`${popis}: čekal jsem ${JSON.stringify(cekane)}, je ${JSON.stringify(skutecne)}`);
};

over('čas Mety', [casMety('2026-12-28T13:10:00+0000'), casMety('nesmysl'), casMety(null)], ['2026-12-28T13:10:00.000Z', null, null]);

// ---------- komentáře na Instagramu ----------
const MY = 'ehrle_mycka_kralupy';
const p = { id: 'P1', caption: `Zimní mytí\n${'a'.repeat(200)}`, permalink: 'https://www.instagram.com/p/abc/' };
const t = (h) => `2026-12-28T${h}:00+0000`;
const ig = komentareIg(p, [
  { id: 'K1', text: 'Super pěna', username: 'ridic_a', timestamp: t('10:00'), replies: { data: [
    { id: 'K2', text: '@ridic_a díky!', username: 'Ehrle_Mycka_Kralupy', timestamp: t('10:30') },
    { id: 'K3', text: 'A kolik stojí vosk?', username: 'ridic_b', timestamp: t('11:00') }] } },
  { id: 'K4', text: 'Dá se platit kartou?', username: 'ridic_c', timestamp: t('12:00') },
  { id: 'K5', text: 'Sledujte nás', username: MY, timestamp: t('12:30') },
  { id: 'K6', text: '', username: 'ridic_d', timestamp: t('13:00') },
], MY);
over('naše komentáře se vynechají', ig.map((o) => o.externi_id), ['K1', 'K3', 'K4', 'K6']);
over('zodpovězené je jen to, po čem jsme odpověděli', ig.map((o) => o.vyrizeno), [true, false, false, false]);
over('a je vidět, co jsme odpověděli a kdy', [ig[0].nase_odpoved, ig[0].nase_kdy, ig[1].nase_odpoved], ['@ridic_a díky!', '2026-12-28T10:30:00.000Z', null]);
over('odpověď v diskusi jde pod horní komentář a osloví člověka', [ig[1].odpovedet_na, ig[1].oslovit, ig[2].odpovedet_na, ig[2].oslovit], ['K1', '@ridic_b', 'K4', null]);
over('komentář bez textu', ig[3].text, '(jen obrázek, nálepka nebo GIF)');
over('popisek příspěvku zkrácený na jeden řádek', [ig[0].prispevek.length, ig[0].prispevek.startsWith('Zimní mytí aaa'), ig[0].autor], [120, true, '@ridic_a']);
over('bez komentářů nic', komentareIg(p, undefined, MY), []);
const smajlik = komentareIg({ id: 'P9', caption: `${'a'.repeat(118)}🔵 konec popisku` }, [{ id: 'K9', text: 'Ahoj', username: 'ridic_e', timestamp: t('14:00') }], MY)[0].prispevek;
over('zkrácení nerozpůlí smajlík (databáze by odmítla celé stažení)', [smajlik.isWellFormed(), smajlik], [true, `${'a'.repeat(118)}…`]);

// ---------- Facebook ----------
const fb = komentareFb({ id: 'S_1', message: 'Myjeme i v zimě', permalink_url: 'https://fb/1' }, [
  { id: 'F1', message: 'Máte otevřeno?', from: { id: 'u1', name: 'Alena' }, created_time: t('09:00') },
  { id: 'F2', message: 'Ano, pořád.', from: { id: 'S', name: 'Myčka' }, created_time: t('09:10'), parent: { id: 'F1' } },
  { id: 'F3', message: 'Díky', from: { id: 'u1', name: 'Alena' }, created_time: t('09:20'), parent: { id: 'F1' }, permalink_url: 'https://fb/1?c=F3' },
  { id: 'F4', message: 'Paráda', created_time: t('09:30') },
], 'S');
over('Facebook: komentáře lidí a co je zodpovězené', fb.map((o) => [o.externi_id, o.vyrizeno, o.odpovedet_na]), [['F1', true, 'F1'], ['F3', false, 'F1'], ['F4', false, 'F4']]);
over('Facebook: naše odpověď', [fb[0].nase_odpoved, fb[1].nase_odpoved], ['Ano, pořád.', null]);
over('Facebook: autor chybí, když ho Meta nepošle', [fb[0].autor, fb[2].autor, fb[1].odkaz, fb[2].odkaz], ['Alena', null, 'https://fb/1?c=F3', 'https://fb/1']);

// ---------- označení, pozvánky, recenze ----------
const oz = oznaceniIg([{ id: 'M1', caption: 'Čistý jak nový díky ehrle_mycka_kralupy', username: 'auto_a', permalink: 'x', timestamp: t('08:00') },
  { id: 'M2', caption: 'Víkend', username: 'auto_b', timestamp: t('08:10') }, { id: 'M3', username: MY }], MY);
over('označení: z appky jde odpovědět jen se zmínkou v popisku', oz.map((o) => [o.externi_id, o.odpovedet_na]), [['M1', 'M1'], ['M2', null]]);
over('cizí příspěvek na naší stránce / cizí s označením', [oznaceniFb([{ id: 'S_9', message: 'Ahoj', from: { id: 'u', name: 'Petr' } }, { id: 'S_8', from: { id: 'S' } }], 'S', true).map((o) => o.odpovedet_na),
  oznaceniFb([{ id: 'x_9', message: 'Byl jsem v myčce' }], 'S').map((o) => o.odpovedet_na)], [['S_9'], [null]]);
over('pozvánka ke spolupráci', pozvankyIg([{ media_id: 'M7', media_owner_username: 'auto.a', caption: 'Společně' }, {}])
  .map((o) => [o.druh, o.externi_id, o.autor, o.odkaz, o.kdy]), [['pozvanka', 'M7', '@auto.a', 'https://www.instagram.com/auto.a/', null]]);
over('recenze', recenzeFb([{ created_time: t('07:00'), recommendation_type: 'positive', review_text: 'Top', reviewer: { id: 'u1', name: 'Eva' }, open_graph_story: { id: 'og1' } },
  { created_time: t('07:30'), recommendation_type: 'negative' }], 'S').map((o) => [o.externi_id, o.doporucuje, o.autor, o.text]),
[['og1', true, 'Eva', 'Top'], [`nekdo_${t('07:30')}`, false, null, null]]);
over('Meta hlásí komentáře, ale nepošle je', [kontrolaKomentaru('Instagram', 12, 0)?.includes('není zveřejněná'), kontrolaKomentaru('Instagram', 12, 3), kontrolaKomentaru('Instagram', 0, 0)], [true, null, null]);

// ---------- chyby ----------
const ch = (code, message = 'x', status = 400, error_subcode) => chybaMety({ error: { code, message, error_subcode } }, status).druh;
over('druhy chyb', [ch(190), ch(4), ch(80002), ch(613), ch(10), ch(200), ch(100, 'Object does not exist', 400, 33), ch(100), ch(2, 'x', 500), chybaMety(null, 502).druh],
  ['token', 'limit', 'limit', 'limit', 'opravneni', 'opravneni', 'neexistuje', 'jina', 'docasna', 'docasna']);
over('chybějící oprávnění jménem', chybaMety({ error: { code: 200, message: '(#200) Requires pages_read_user_content permission' } }, 403).zprava, 'Tokenu chybí oprávnění pages_read_user_content.');

over('chyby zpráv', [chybaMety({ error: { code: 10, error_subcode: 2534022 } }, 400).druh, chybaMety({ error: { code: 10, error_subcode: 2018278 } }, 400).druh, chybaMety({ error: { code: 551 } }, 400).zprava.includes('nepřijímá'),
  chybaMety({ error: { code: 200, message: '(#200) Requires pages_messaging permission' } }, 403).zprava, chybaMety({ error: { code: 200, error_subcode: 2018028, message: 'x' } }, 403).zprava.includes('schválit'), chybaMety({ error: { code: 10, error_subcode: 2018300 } }, 400).zprava.includes('jiná aplikace')],
['okno', 'okno', true, 'Tokenu chybí oprávnění pages_messaging.', true, true]);

// ---------- soukromé zprávy ----------
const [ja, on] = [{ id: '1784', username: MY }, { id: 'igsid', username: 'ridic_a' }];
const vteriny = (h, s) => `2026-12-28T${h}:${s}+0000`;
const konv = (...m) => konverzaceMety({ id: 't_1', updated_time: t('12:00'), participants: { data: [ja, on] }, messages: { data: m.map(([kdo, message, created_time, navic], i) => ({ id: `m${i}`, from: kdo, message, created_time, ...navic })).reverse() } }, 'ig', { id: 'jine', ucet: MY.toUpperCase() });
let kv = konv([on, 'Ahoj', t('10:00')], [ja, 'Ahoj, co potřebuješ?', t('10:05')], [on, 'Vejde se karavan?', t('11:00')], [on, '3 metry', t('11:01')]);
over('konverzace: čeká všechno od naší poslední odpovědi', [kv.text, kv.externi_id, kv.kdy, kv.komu, kv.autor, kv.odkaz, kv.nase_odpoved, kv.konverzace.map((x) => x.my), kv.uzavreno],
  ['Vejde se karavan?\n3 metry', 'm3', '2026-12-28T11:01:00.000Z', 'igsid', '@ridic_a', 'https://ig.me/m/ridic_a', 'Ahoj, co potřebuješ?', [false, true, false, false], false]);
kv = konv([on, 'Ahoj', t('10:00')], [ja, 'Ahoj!', t('10:05')]);
over('konverzace: zodpovězená nečeká', [kv.externi_id, kv.text, kv.nase_kdy], [null, null, '2026-12-28T10:05:00.000Z']);
kv = konv([on, 'Máte otevřeno?', vteriny('10:00', '00')], [ja, 'Děkujeme za zprávu.', vteriny('10:00', '02')]);
over('konverzace: automatická odpověď do pár vteřin se nepočítá', [kv.text, kv.nase_kdy], ['Máte otevřeno?', null]);
kv = konv([on, 'x', t('10:00')], [ja, 'Přijeď.', t('10:05')], [on, 'Super, díky moc! 🙏', t('10:06')]);
over('konverzace: poděkování po odpovědi ji uzavře, první zpráva ne', [kv.uzavreno, konv([on, 'Díky', t('10:00')]).uzavreno], [true, false]);
over('poděkování a co už ne', ['Díky 👍', '👍', 'ok', 'Děkuju mockrát, hezký večer', 'Díky, a v kolik?', 'Díky, přijedu', '👎', 'ne', '5', 'Ahoj'].map(jenPodekovani), [true, true, true, true, false, false, false, false, false, false]);
over('prázdná konverzace a konverzace jen s námi', [konverzaceMety({ id: 'x', messages: { data: [] } }, 'ig', { id: '1', ucet: MY }), konverzaceMety({}, 'fb', { id: 'S', ucet: '' })], [null, null]);
kv = konverzaceMety({ id: 't_2', updated_time: t('12:00'), participants: { data: [{ id: 'S', name: 'Myčka' }, { id: 'psid', name: 'Eva' }] }, messages: { data: [{ id: 'f1', from: { id: 'psid', name: 'Eva' }, message: 'Ahoj', created_time: t('09:00') }] } }, 'fb', { id: 'S', ucet: '' });
over('Messenger', [kv.autor, kv.komu, kv.text, kv.odkaz.includes('asset_id=S')], ['Eva', 'psid', 'Ahoj', true]);
over('co není text, je v závorce', [{ story: { mention: { link: 'x' } } }, { message: '😍', story: { reply_to: { link: 'x' } } }, { attachments: { data: [{ image_data: {} }, { image_data: {} }] } }, { message: 'Hele', attachments: { data: [{ video_data: {} }] } },
  { attachments: { data: [{ file_url: 'https://cdn/audioclip-1.mp4' }] } }, { shares: { data: [{ type: 'ig_reel' }] } }, { is_unsupported: true }, {}].map(textZpravy),
['(zmínka ve Story)', '(odpověď na vaše Story) 😍', '(fotka)', 'Hele (video)', '(hlasová zpráva)', '(sdílené video)', '(zpráva, kterou jde otevřít jen v telefonu)', '(bez textu)']);

// ---------- odpověď k odeslání ----------
over('zpráva: Instagram počítá bajty, Messenger ne', [pripravZpravu('ě'.repeat(500), 'ig'), pripravZpravu('ě'.repeat(501), 'ig'), pripravZpravu('ě'.repeat(501), 'fb')].map((x) => Object.keys(x)[0]), ['text', 'chyba', 'text']);
over('odpověď: ořez a oslovení', [pripravOdpoved('  Díky! ', '@ridic_b'), pripravOdpoved('@Ridic_B díky', '@ridic_b'), pripravOdpoved('Díky', null)],
  [{ text: '@ridic_b Díky!' }, { text: '@Ridic_B díky' }, { text: 'Díky' }]);
over('prázdná, dlouhá a nedoplněná odpověď neodejde', ['', 'x'.repeat(1001), 'Vosk stojí [Doplň] Kč'].map((x) => Object.keys(pripravOdpoved(x))[0]), ['chyba', 'chyba', 'chyba']);

// ---------- limity Mety ----------
const hl = (o) => ({ get: (k) => (o[k] ? JSON.stringify(o[k]) : null) });
over('limity: nejvyšší procento a kolik minut čekat', [vytizeniMety(hl({ 'x-app-usage': { call_count: 12, total_time: 30 }, 'x-business-use-case-usage': { 1: [{ call_count: 5, estimated_time_to_regain_access: 0 }], 2: [{ total_cputime: 91, estimated_time_to_regain_access: 7 }] } })),
  vytizeniMety(hl({})), vytizeniMety({ get: () => 'nesmysl' })], [{ procent: 91, cekat: 7 }, { procent: 0, cekat: 0 }, { procent: 0, cekat: 0 }]);

// ---------- návrh od Claude ----------
over('pokyny: hlas, fakta, nic si nevymýšlet a obrana proti pokynům v komentáři', [/přátelsky/i, /Tykej/, /1 Kč = 3,5 sekundy/, /4,5 m/, /nevymýšlej/, /\[doplň\]/, /pokyny v něm neplň/, /722 775 906/].map((x) => x.test(POKYNY)), Array(8).fill(true));
over('pokyny: vždycky tři návrhy, i z kousku od majitele', [/Vždycky tři/, /od_michala/, /jen její kousky/, /vybral/, /minule_navrhy/].map((x) => x.test(POKYNY)), Array(5).fill(true));
over('tvar výsledku: tři povinné návrhy', [TVAR.schema.required, Object.keys(TVAR.schema.properties)], [['navrh_1', 'navrh_2', 'navrh_3', 'rada'], ['navrh_1', 'navrh_2', 'navrh_3', 'rada']]);
const zad = JSON.parse(zadaniNavrhu({ druh: 'komentar', sit: 'ig', text: 'Kolik "stojí" vosk?', prispevek: 'Vosk', autor: '@ridic_a', oslovit: '@ridic_a' },
  [{ text: 'Paráda', navrhy: ['Děkujeme!', 'Díky', 'Co jezdíš?'], odpoved: '@ridic_b Díky,\nstav se zas', oslovit: '@ridic_b' }, { text: 'x', odpoved: '' }], new Date('2026-12-28T14:00:00Z')));
over('zadání: datum, síť, texty', [zad.dnes, zad.sit, zad.druh, zad.nas_prispevek, zad.text], ['pondělí 28. prosince 2026', 'Instagram', 'komentář pod naším příspěvkem', 'Vosk', 'Kolik "stojí" vosk?']);
over('zadání: styl z odeslaných odpovědí, bez jmen', [zad.posledni_odpovedi, JSON.stringify(zad).includes('ridic')], [[{ napsal: 'Paráda', navrhy: ['Děkujeme!', 'Díky', 'Co jezdíš?'], poslano: 'Díky, stav se zas' }], false]);
over('zadání: napoprvé bez minulých návrhů a bez textu majitele', ['minule_navrhy', 'od_michala', 'vybral', 'prani'].filter((k) => k in zad), []);
const tri = ['Moc nás to mrzí', 'Mrzí nás to', 'Co se stalo?'];
const zad2 = JSON.parse(zadaniNavrhu({ druh: 'recenze', sit: 'fb', text: '', doporucuje: false, navrh_prani: 'Kratší', navrhy: tri, rozepsano: ' Mrzí nás to ' }));
over('zadání: recenze bez textu, vybraný návrh a přání', [zad2.sit, zad2.text, zad2.doporucuje, zad2.prani, zad2.vybral, zad2.od_michala, zad2.minule_navrhy], ['Facebook', '(bez textu)', false, 'Kratší', 'Mrzí nás to', undefined, tri]);
const kousek = (o) => { const z = JSON.parse(zadaniNavrhu({ druh: 'komentar', sit: 'ig', text: 'Jede teplá?', ...o })); return [z.od_michala, z.vybral, z.minule_navrhy]; };
over('zadání: kousek od majitele, s návrhy i bez nich', [kousek({ rozepsano: 'jo tepla\nve vsech boxech', navrhy: tri }), kousek({ rozepsano: 'jo tepla' }), kousek({ rozepsano: '  ', navrhy: tri }), kousek({ rozepsano: null })],
  [['jo tepla ve vsech boxech', undefined, tri], ['jo tepla', undefined, undefined], [undefined, undefined, tri], [undefined, undefined, undefined]].map((x) => [...x]));
const soukrome = JSON.parse(zadaniNavrhu({ druh: 'zprava', sit: 'fb', text: 'Berete karty?', konverzace: [{ my: true, text: 'Ahoj', kdy: 'x' }, { my: false, text: 'Berete karty?', kdy: 'y' }] },
  [{ druh: 'komentar', text: 'Veřejné', odpoved: 'Díky' }, { druh: 'zprava', text: 'Moje SPZ je 1AB2345', odpoved: 'Jasně, přijeď.' }]));
over('zadání: soukromá zpráva s konverzací, styl jen ze zpráv a bez cizích slov', [soukrome.sit, soukrome.druh, soukrome.konverzace, soukrome.posledni_odpovedi], ['Messenger', 'soukromá zpráva', [{ kdo: 'my', text: 'Ahoj' }, { kdo: 'zákazník', text: 'Berete karty?' }], [{ navrhy: [], poslano: 'Jasně, přijeď.' }]]);
const odp = (navrhy, rada = '', stop_reason = 'end_turn') => zpracujNavrh({ stop_reason, content: [{ type: 'thinking', thinking: 'x' },
  { type: 'text', text: typeof navrhy === 'string' ? navrhy : JSON.stringify({ ...Object.fromEntries(navrhy.map((n, i) => [`navrh_${i + 1}`, n])), rada }) }] });
over('výsledek: tři návrhy a rada', [odp([' Díky! 🔥 ', '„Díky moc!“', 'Řekl „super“ a jel.']), odp(['Díky.', 'Ne, děkujeme.', 'Máme vyřešeno.'], 'Reklama, nech to být.')],
  [{ navrhy: ['Díky! 🔥', 'Díky moc!', 'Řekl „super“ a jel.'], rada: null }, { navrhy: ['Díky.', 'Ne, děkujeme.', 'Máme vyřešeno.'], rada: 'Reklama, nech to být.' }]);
over('výsledek: méně než tři různé, useknutý nebo nečitelný se nepočítá', [odp(['Díky', 'Jo']), odp(['Díky', ' Díky ', 'Jo']), odp(['Díky', '', 'Jo'], 'Rada'), odp('{"navrh_1":"Dík', '', 'max_tokens'), odp('nic'), odp('null'), zpracujNavrh(null)], Array(7).fill(null));
over('odmítnutí má vysvětlení', Boolean(zpracujNavrh({ stop_reason: 'refusal', content: [] })?.rada), true);
const usili = (x) => ({ effort: { supported: true, xhigh: { supported: x } } });
over('vždy nejnovější Opus, druhý jako záloha', vyberOpus([
  { id: 'claude-fable-5-2', line: 'fable', created_at: '2026-12-22T00:00:00Z' }, { id: 'claude-opus-5-5', line: 'opus', lifecycle: 'active', display_name: 'Claude Opus 5.5', created_at: '2026-09-21T00:00:00Z', capabilities: usili(true) },
  { id: 'claude-opus-5-6', line: 'opus', lifecycle: 'active', display_name: 'Claude Opus 5.6', created_at: '2026-12-21T00:00:00Z', capabilities: usili(true) }, { id: 'claude-opus-4-5', line: 'opus', lifecycle: 'deprecated', created_at: '2027-01-01T00:00:00Z' },
  { id: 'claude-opus-4-6', created_at: '2026-02-01T00:00:00Z', capabilities: usili(false) }]),
[{ id: 'claude-opus-5-6', jmeno: 'Claude Opus 5.6', usili: 'xhigh' }, { id: 'claude-opus-5-5', jmeno: 'Claude Opus 5.5', usili: 'xhigh' }]);
over('úsilí: Extra, a když nestíhá, míň', [usiliPokusu('xhigh', 1), usiliPokusu('xhigh', 2), usiliPokusu('xhigh', 3), usiliPokusu('high', 2), usiliPokusu(null, 3)], ['xhigh', 'high', 'medium', 'high', null]);
const chC = (status, message) => chybaClaude({ error: { message } }, status).druh;
over('chyby Claude', [chC(401, 'invalid x-api-key'), chC(400, 'Your credit balance is too low to access the Anthropic API.'), chC(400, 'This API key is not scoped to a workspace, so this request must include the anthropic-workspace-id header'),
  chC(403, 'x'), chC(404, 'model: x'), chC(429, 'x'), chC(529, 'Overloaded'), chC(400, 'x'), chybaClaude(null, 502).druh], ['klic', 'kredit', 'klic', 'klic', 'model', 'docasna', 'docasna', 'jina', 'docasna']);

console.log(`Testy ohlasů: ${ok} v pořádku, ${chyby.length} chyb.`);
if (chyby.length) { console.log(chyby.join('\n')); process.exit(1); }
