// Pomocníci funkce ohlasy (bez sítě, ať jdou otestovat: test/test_ohlasy.mjs): z odpovědí Mety udělají ohlasy pro databázi
// (db/061) a přeloží její chyby do češtiny. Používá je index.ts. Návrhy odpovědí má na starosti specialista.ts.
import { DOPLN } from './specialista.ts';

export type Ohlas = {
  sit: 'ig' | 'fb'; druh: 'komentar' | 'oznaceni' | 'pozvanka' | 'recenze'; externi_id: string;
  prispevek_id?: string | null; odpovedet_na?: string | null; oslovit?: string | null; autor?: string | null; text?: string | null;
  prispevek?: string | null; odkaz?: string | null; doporucuje?: boolean | null; kdy?: string | null;
  vyrizeno?: boolean; nase_odpoved?: string | null; nase_kdy?: string | null;   // na síti už je naše odpověď
};
// deno-lint-ignore no-explicit-any
type Zaznam = Record<string, any>;

/** Oprávnění, bez kterých něco nepůjde. Token má mít ještě business_management a ads_read (Meta je chce u stránek ve
 *  firemním účtu, reklamy appka nečte), ale když chybí a všechno jde, není proč na to upozorňovat. */
export const OPRAVNENI = ['pages_show_list', 'pages_read_engagement', 'pages_read_user_content', 'pages_manage_engagement',
  'instagram_basic', 'instagram_manage_comments', 'instagram_manage_messages', 'pages_messaging', 'pages_manage_metadata'];

/** Prvních n znaků, ale nikdy půlka smajlíku: rozpůlený znak databáze odmítne i s celým stažením. */
export const useknout = (t: string, n: number): string => t.slice(0, n).replace(/[\uD800-\uDBFF]$/, '');
const zkrat = (t: unknown, n: number): string | null => {
  const s = String(t ?? '').replace(/\s+/g, ' ').trim();
  if (!s) return null;
  return s.length > n ? `${useknout(s, n - 1).trimEnd()}…` : s;
};
const text = (t: unknown): string | null => String(t ?? '').trim() || null;
/** „2026-12-28T13:10:00+0000“ → ISO s dvojtečkou v pásmu (všechny prohlížeče i databáze mu rozumí). */
export const casMety = (t: unknown): string | null => {
  const s = String(t ?? '').replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
  const ms = Date.parse(s);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
};
const stejne = (a: unknown, b: unknown) => String(a ?? '').toLowerCase() === String(b ?? '').toLowerCase() && Boolean(a);
export const zavinac = (jmeno: unknown): string | null => (jmeno ? `@${String(jmeno).replace(/^@/, '')}` : null);
const PRAZDNY_KOMENTAR = '(jen obrázek, nálepka nebo GIF)';

/** Komentář je vyřízený, když je ve stejné diskusi naše pozdější odpověď (z appky, nebo ji někdo napsal přímo na síti). */
const nase = (diskuse: { nas: boolean; kdy: string | null; text: string | null }[], kdy: string | null) => {
  const [o] = diskuse.filter((x) => x.nas && x.kdy && (!kdy || x.kdy > kdy)).sort((a, b) => (a.kdy! < b.kdy! ? -1 : 1));
  return { vyrizeno: Boolean(o), nase_odpoved: o?.text ?? null, nase_kdy: o?.kdy ?? null };
};

/** Komentáře pod naším příspěvkem na Instagramu (horní + odpovědi v diskusi). Naše vlastní vynechá. */
export function komentareIg(prispevek: Zaznam, komentare: Zaznam[], nasUcet: string): Ohlas[] {
  return (komentare || []).flatMap((horni) => {
    const vse = [horni, ...(horni.replies?.data || [])].map((k: Zaznam) => {
      const autor = k.username || k.from?.username || null;
      return { k, autor, nas: stejne(autor, nasUcet), kdy: casMety(k.timestamp), text: text(k.text) };
    });
    return vse.filter((x) => !x.nas && x.k.id).map(({ k, autor, kdy }): Ohlas => ({
      sit: 'ig', druh: 'komentar', externi_id: String(k.id), prispevek_id: String(prispevek.id),
      // Instagram má jen dvě úrovně: na odpověď v diskusi se píše pod horní komentář a člověk se osloví @jménem
      odpovedet_na: String(horni.id), oslovit: k === horni ? null : zavinac(autor),
      autor: zavinac(autor), text: text(k.text) || PRAZDNY_KOMENTAR, prispevek: zkrat(prispevek.caption, 120),
      odkaz: prispevek.permalink || null, kdy, ...nase(vse, kdy),
    }));
  });
}

/** Komentáře pod příspěvkem na facebookové stránce (filter=stream vrací všechny úrovně najednou). */
export function komentareFb(prispevek: Zaznam, komentare: Zaznam[], stranka: string): Ohlas[] {
  const diskuse = new Map<string, { k: Zaznam; nas: boolean; kdy: string | null; text: string | null }[]>();
  for (const k of komentare || []) {
    const horni = String(k.parent?.id || k.id || '');
    if (!horni) continue;
    diskuse.set(horni, [...(diskuse.get(horni) || []), { k, nas: String(k.from?.id || '') === String(stranka), kdy: casMety(k.created_time), text: text(k.message) }]);
  }
  return [...diskuse].flatMap(([horni, vse]) => vse.filter((x) => !x.nas).map(({ k, kdy }): Ohlas => ({
    sit: 'fb', druh: 'komentar', externi_id: String(k.id), prispevek_id: String(prispevek.id), odpovedet_na: horni, oslovit: null,
    autor: text(k.from?.name), text: text(k.message) || PRAZDNY_KOMENTAR, prispevek: zkrat(prispevek.message, 120),
    odkaz: k.permalink_url || prispevek.permalink_url || null, kdy, ...nase(vse, kdy),
  })));
}

/**
 * Cizí příspěvky, kde je náš účet označený. Komentovat pod nimi dovolí Meta appce jen tehdy, když nás autor zmíní i v popisku
 * (POST /mentions); u pouhého označení na fotce se odpovídá ručně v Instagramu. Zavináč v popisku Meta někdy vynechá.
 */
export const oznaceniIg = (prispevky: Zaznam[], nasUcet: string): Ohlas[] => (prispevky || [])
  .filter((m) => m.id && !stejne(m.username, nasUcet))
  .map((m) => ({ sit: 'ig', druh: 'oznaceni', externi_id: String(m.id),
    odpovedet_na: nasUcet && String(m.caption || '').toLowerCase().includes(nasUcet.toLowerCase()) ? String(m.id) : null,
    autor: zavinac(m.username), text: text(m.caption), odkaz: m.permalink || null, kdy: casMety(m.timestamp) }));

/** Příspěvky lidí na naší stránce (naStrance: jde pod nimi odpovědět) a cizí příspěvky, kde je stránka označená (nejde). */
export const oznaceniFb = (prispevky: Zaznam[], stranka: string, naStrance = false): Ohlas[] => (prispevky || [])
  .filter((m) => m.id && String(m.from?.id || '') !== String(stranka))
  .map((m) => ({ sit: 'fb', druh: 'oznaceni', externi_id: String(m.id), odpovedet_na: naStrance ? String(m.id) : null,
    autor: text(m.from?.name), text: text(m.message), odkaz: m.permalink_url || null, kdy: casMety(m.created_time) }));

/** Pozvánky ke spolupráci (collab). Čas Meta neposílá, doplní ho databáze. */
export const pozvankyIg = (pozvanky: Zaznam[]): Ohlas[] => (pozvanky || []).filter((p) => p.media_id).map((p) => ({
  sit: 'ig', druh: 'pozvanka', externi_id: String(p.media_id), autor: zavinac(p.media_owner_username), text: text(p.caption),
  odkaz: p.media_owner_username ? `https://www.instagram.com/${encodeURIComponent(p.media_owner_username)}/` : null, kdy: null,
}));

export const recenzeFb = (recenze: Zaznam[], stranka: string): Ohlas[] => (recenze || []).map((r) => ({
  sit: 'fb' as const, druh: 'recenze' as const,
  externi_id: String(r.open_graph_story?.id || `${r.reviewer?.id || 'nekdo'}_${r.created_time || ''}`),
  autor: text(r.reviewer?.name), text: text(r.review_text),
  odkaz: `https://www.facebook.com/${encodeURIComponent(stranka)}/reviews`,
  doporucuje: r.recommendation_type ? r.recommendation_type === 'positive' : null, kdy: casMety(r.created_time),
}));

// ---------- Soukromé zprávy ----------
export type Zprava = { my: boolean; text: string; kdy: string };
export type Konverzace = {
  sit: 'ig' | 'fb'; konverzace_id: string; zmeneno: string | null; komu: string | null; autor: string | null; odkaz: string | null;
  konverzace: Zprava[]; externi_id: string | null; text: string | null; kdy: string | null; uzavreno: boolean;   // co od něj čeká (null = nic)
  nase_odpoved: string | null; nase_kdy: string | null;
};
const PRO_SOUVISLOST = 10;            // kolik posledních zpráv se ukládá a ukazuje
const AUTOMAT_MS = 4_000;             // naše odpověď do 4 vteřin je automatická (uvítání, mimo provoz), člověk tak rychle nepíše

/** Text zprávy; fotku, hlasovku, zmínku ve Story a podobně popíše v závorce (samotné soubory appka nestahuje). */
export function textZpravy(m: Zaznam): string {
  const t = text(m.message);
  const pole = (x: Zaznam | undefined): Zaznam[] => (Array.isArray(x) ? x : Array.isArray(x?.data) ? x!.data : x ? [x] : []);
  const [story] = pole(m.story);
  if (story) return t && !story.mention ? `(odpověď na vaše Story) ${t}` : ['(zmínka ve Story)', t].filter(Boolean).join(' ');
  const prilohy = pole(m.attachments).map((a) => (a.image_data ? (a.image_data.render_as_sticker ? '(nálepka)' : '(fotka)') : a.video_data ? '(video)'
    : /audio|voice|\.(mp4a?|aac|ogg|opus|m4a|wav)\b/i.test(`${a.mime_type || ''} ${a.name || ''} ${a.file_url || ''}`) ? '(hlasová zpráva)' : '(příloha)'));
  const sdileni = pole(m.shares).map((s) => (/reel/i.test(String(s.type)) ? '(sdílené video)' : '(sdílený příspěvek)'));
  const ven = [t, ...new Set([...prilohy, ...(t ? [] : sdileni)])].filter(Boolean).join(' ');
  return ven || (m.is_unsupported ? '(zpráva, kterou jde otevřít jen v telefonu)' : '(bez textu)');
}
const ZDVORILOST = new Set(('diky dik dekuju dekuji dekujeme moc mockrat vam ti za info informaci informace odpoved rychlou ok oki okej okey super jasne parada perfektni '
  + 'rozumim dobre tak v pohode hezky pekny den vecer vikend preju preji i mejte mej se zatim cau ahoj nashledanou na shledanou').split(' '));
const KONEC = new Set('diky dik dekuju dekuji dekujeme ok oki okej okey super jasne parada perfektni rozumim dobre'.split(' '));
/** „Díky moc 👍“ nebo jen palec: konverzace skončila a odpověď nečeká. Cokoli navíc (otázka, číslo, slovo) už se počítá jako zpráva. */
export function jenPodekovani(t: string): boolean {
  if (/[?\d()👎😡🤬😠😤😞🙁😢😭💩🖕]/u.test(t) || t.length > 80) return false;
  const slova = t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/\p{L}+/gu) || [];
  return slova.every((s) => ZDVORILOST.has(s)) && (!slova.length || slova.some((s) => KONEC.has(s)));
}
/** Konverzace z Mety → co v ní čeká na odpověď: všechno, co člověk napsal od naší poslední (ne automatické) zprávy. */
export function konverzaceMety(k: Zaznam, sit: 'ig' | 'fb', my: { id: string | null; ucet: string }): Konverzace | null {
  const jsme = (kdo: Zaznam | undefined) => String(kdo?.id || '') === String(my.id || '-') || stejne(kdo?.username, my.ucet);
  const clovek = ((k.participants?.data || []) as Zaznam[]).find((x) => !jsme(x));
  const zpravy = ((k.messages?.data || []) as Zaznam[]).filter((m) => m.id && casMety(m.created_time))
    .map((m) => ({ id: String(m.id), my: jsme(m.from), kdo: m.from as Zaznam, text: useknout(textZpravy(m), 1000), kdy: casMety(m.created_time)! }))
    .reverse().sort((a, b) => (a.kdy < b.kdy ? -1 : a.kdy > b.kdy ? 1 : 0));   // Meta je posílá od nejnovější; dvě ve stejné vteřině zůstanou v pořadí
  const jeho = zpravy.filter((z) => !z.my).at(-1);
  if (!k.id || !zpravy.length || !(clovek || jeho)) return null;
  const rucni = zpravy.filter((z, i) => {
    if (!z.my) return false;
    const pred = zpravy.slice(0, i).findLast((x) => !x.my);
    return !pred || Date.parse(z.kdy) - Date.parse(pred.kdy) > AUTOMAT_MS;
  });
  const nase = rucni.at(-1);
  const ceka = zpravy.filter((z) => !z.my && (!nase || z.kdy > nase.kdy));
  const posledni = ceka.at(-1);
  const jmeno = clovek?.username || jeho?.kdo?.username || null;
  return {
    sit, konverzace_id: String(k.id), zmeneno: casMety(k.updated_time) || zpravy.at(-1)!.kdy, komu: String(clovek?.id || jeho?.kdo?.id || '') || null,
    autor: sit === 'ig' ? zavinac(jmeno) : text(clovek?.name || jeho?.kdo?.name),
    odkaz: sit === 'ig' ? (jmeno ? `https://ig.me/m/${encodeURIComponent(jmeno)}` : 'https://www.instagram.com/direct/inbox/') : `https://business.facebook.com/latest/inbox/messenger?asset_id=${encodeURIComponent(String(my.id || ''))}`,
    konverzace: zpravy.slice(-PRO_SOUVISLOST).map(({ my: nas, text: t, kdy }) => ({ my: nas, text: t, kdy })),
    externi_id: posledni?.id ?? null, text: posledni ? ceka.map((z) => z.text).join('\n') : null, kdy: posledni?.kdy ?? null,
    uzavreno: Boolean(nase) && ceka.length > 0 && ceka.every((z) => jenPodekovani(z.text)),
    nase_odpoved: nase?.text ?? null, nase_kdy: nase?.kdy ?? null,
  };
}

/** Kolik komentářů Meta u příspěvků hlásí a kolik jich opravdu poslala. Nula z několika = něco jí brání. */
export function kontrolaKomentaru(sit: string, hlasi: number, poslala: number): string | null {
  if (hlasi < 1 || poslala > 0) return null;
  return `${sit} hlásí komentáře (${hlasi}), ale žádný neposlal. Nejčastěji to znamená, že aplikace u Mety ještě není zveřejněná (Publish), nebo tokenu chybí oprávnění.`;
}

export type DruhChyby = 'token' | 'opravneni' | 'limit' | 'docasna' | 'neexistuje' | 'okno' | 'jina';
/** Chyba Graph API → česky a co s tím. */
export function chybaMety(telo: unknown, status: number): { druh: DruhChyby; zprava: string } {
  const e: Zaznam = (telo as Zaznam)?.error || {};
  const kod = Number(e.code) || 0;
  const pod = Number(e.error_subcode) || 0;
  const zprava = String(e.message || `chyba ${status}`).slice(0, 300);
  if (kod === 190 || kod === 102 || status === 401) {
    return { druh: 'token', zprava: 'Meta token už neplatí. Vytvoř nový a vlož ho ve Více → Instagram a Facebook → Připojení.' };
  }
  if ([4, 17, 32, 613].includes(kod) || (kod >= 80000 && kod <= 80014) || status === 429) {
    return { druh: 'limit', zprava: 'Meta teď omezuje počet dotazů. Appka to zkusí znovu za chvíli.' };
  }
  if (kod === 100 && pod === 33) return { druh: 'neexistuje', zprava: 'Tohle už u Mety není, autor to nejspíš smazal.' };
  // zprávy (docs: Messenger Platform → Error codes)
  if ([2534022, 2018278, 2018065].includes(pod)) return { druh: 'okno', zprava: PO_OKNU };
  if (kod === 551 || [2018108, 1545041].includes(pod)) return { druh: 'jina', zprava: 'Tenhle člověk teď od vás zprávy nepřijímá. Možná vás zablokoval nebo zrušil účet.' };
  if ([2018300, 2534037].includes(pod)) return { druh: 'jina', zprava: 'Konverzaci teď u Mety drží jiná aplikace, třeba automatické odpovědi. Odpověz přímo tam.' };
  if (pod === 2534041) return { druh: 'opravneni', zprava: 'Instagram má vypnutý přístup ke zprávám. Zapni ho v aplikaci Instagram: Nastavení → Zprávy a odpovědi na příběhy → Propojené nástroje.' };
  if ([2018027, 2018028].includes(pod) || /advanced access|until .*(approved|reviewed)|message (admins|people who have a role)/i.test(zprava)) return { druh: 'opravneni', zprava: 'Meta chce pro zprávy nejdřív schválit aplikaci (App Review).' };
  if (kod === 10 || kod === 3 || (kod >= 200 && kod <= 299)) {
    const chybi = OPRAVNENI.filter((n) => zprava.includes(n));
    return { druh: 'opravneni', zprava: chybi.length ? `Tokenu chybí oprávnění ${chybi.join(', ')}.` : `Meta to nedovolila: ${zprava}` };
  }
  if (kod === 1 || kod === 2 || status >= 500) return { druh: 'docasna', zprava: 'Meta teď neodpovídá. Appka to zkusí znovu za chvíli.' };
  return { druh: 'jina', zprava: `Meta vrátila chybu: ${zprava}` };
}

export const PO_OKNU = 'Od poslední zprávy uplynulo víc než 24 hodin a Meta už odpověď z appky nepustí. Odpověz přímo tam.';
export const OKNO_MS = 24 * 3600_000;

/** Jak blízko jsou limity Mety (nejvyšší procento z hlaviček odpovědi) a za kolik minut se případně uvolní. */
export function vytizeniMety(hlavicky: { get(nazev: string): string | null }): { procent: number; cekat: number } {
  let procent = 0; let cekat = 0;
  const pocitej = (u: Zaznam) => {
    procent = Math.max(procent, Number(u?.call_count) || 0, Number(u?.total_time) || 0, Number(u?.total_cputime) || 0);
    cekat = Math.max(cekat, Number(u?.estimated_time_to_regain_access) || 0);
  };
  try { pocitej(JSON.parse(hlavicky.get('x-app-usage') || '{}')); } catch { /* bez hlavičky nic */ }
  try { (Object.values(JSON.parse(hlavicky.get('x-business-use-case-usage') || '{}')).flat() as Zaznam[]).forEach(pocitej); } catch { /* bez hlavičky nic */ }
  return { procent, cekat };
}

export const MAX_ODPOVED = 1000;
/** Text k odeslání, nebo chyba pro člověka. */
export function pripravOdpoved(vstup: unknown, oslovit?: string | null): { text: string } | { chyba: string } {
  const t = String(vstup ?? '').replace(/\r\n?/g, '\n').trim();
  if (!t) return { chyba: 'Napiš odpověď.' };
  if (t.length > MAX_ODPOVED) return { chyba: `Odpověď je moc dlouhá (nejvýš ${MAX_ODPOVED} znaků).` };
  if (t.toLowerCase().includes(DOPLN)) return { chyba: `V odpovědi ještě zbývá ${DOPLN}. Přepiš to, pak ji pošli.` };
  return { text: oslovit && !t.toLowerCase().includes(oslovit.toLowerCase()) ? `${oslovit} ${t}` : t };
}
/** Zpráva: Instagram vezme 1000 bajtů (s háčky zhruba 850 znaků), Messenger 2000 znaků. */
export function pripravZpravu(vstup: unknown, sit: string): { text: string } | { chyba: string } {
  const t = pripravOdpoved(vstup);
  if ('text' in t && sit === 'ig' && new TextEncoder().encode(t.text).length > 1000) return { chyba: 'Na zprávu v Instagramu je to moc dlouhé (vejde se zhruba 850 znaků).' };
  return t;
}
