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
  'instagram_basic', 'instagram_manage_comments'];

const zkrat = (t: unknown, n: number): string | null => {
  const s = String(t ?? '').replace(/\s+/g, ' ').trim();
  if (!s) return null;
  return s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s;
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

/** Kolik komentářů Meta u příspěvků hlásí a kolik jich opravdu poslala. Nula z několika = něco jí brání. */
export function kontrolaKomentaru(sit: string, hlasi: number, poslala: number): string | null {
  if (hlasi < 1 || poslala > 0) return null;
  return `${sit} hlásí komentáře (${hlasi}), ale žádný neposlal. Nejčastěji to znamená, že aplikace u Mety ještě není zveřejněná (Publish), nebo tokenu chybí oprávnění.`;
}

export type DruhChyby = 'token' | 'opravneni' | 'limit' | 'docasna' | 'neexistuje' | 'jina';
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
  if (kod === 10 || kod === 3 || (kod >= 200 && kod <= 299)) {
    const chybi = OPRAVNENI.filter((n) => zprava.includes(n));
    return { druh: 'opravneni', zprava: chybi.length ? `Tokenu chybí oprávnění ${chybi.join(', ')}.` : `Meta to nedovolila: ${zprava}` };
  }
  if (kod === 1 || kod === 2 || status >= 500) return { druh: 'docasna', zprava: 'Meta teď neodpovídá. Appka to zkusí znovu za chvíli.' };
  return { druh: 'jina', zprava: `Meta vrátila chybu: ${zprava}` };
}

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
