// Pomocníci chatu s AI (bez sítě, ať jdou otestovat: test/test_ai_chat.mjs). Používá je index.ts.
import { NASTROJE, nastrojeProRoli, type Nastroj } from './nastroje.ts';

export type Zprava = { role: 'ja' | 'ai'; text: string };
type Cast = Record<string, unknown>;

/**
 * Modely Gemini od nejlepšího: nejnovější verze, v ní Pro → Flash → Flash-Lite, stabilní před náhledem.
 * Pro bývá jen placený – když ho klíč zdarma nesmí, funkce ho přeskočí (Gemini vrátí 429/403) a vezme další.
 * Bere jen textové modely Gemini (ne obrázky, řeč, živé vysílání, embeddingy…).
 */
export function seradModely(nazvy: string[], max = 6): string[] {
  const kandidati: { id: string; verze: number; rada: number; druh: number }[] = [];
  for (const plny of nazvy) {
    const id = String(plny).replace(/^models\//, '');
    if (/(tts|image|live|audio|embed|vision|computer|robotics|customtools|learnlm|aqa|native|nano|banana|veo|imagen|gemma|thinking-exp)/i.test(id)) continue;
    const m = /^gemini-(\d+(?:\.\d+)?)-(pro|flash-lite|flash)(?:-(.+))?$/.exec(id);
    if (!m) continue;
    const zbytek = m[3] || '';
    if (zbytek && !/^(preview(-[\w-]+)?|latest|\d{3}|\d{2}-\d{4})$/.test(zbytek)) continue;
    kandidati.push({
      id,
      verze: Number(m[1]),
      rada: m[2] === 'pro' ? 3 : m[2] === 'flash' ? 2 : 1,
      druh: !zbytek || /^\d{3}$/.test(zbytek) ? 3 : zbytek === 'latest' ? 2 : 1,
    });
  }
  kandidati.sort((a, b) => b.verze - a.verze || b.rada - a.rada || b.druh - a.druh || a.id.localeCompare(b.id));
  return [...new Set(kandidati.map((k) => k.id))].slice(0, max);
}

/** Nejvyšší myšlení, které model umí (Gemini 3 a novější úrovní, 2.5 počtem tokenů). */
export function mysleni(model: string): Record<string, unknown> {
  const m = /^gemini-(\d+(?:\.\d+)?)-(pro|flash-lite|flash)/.exec(model);
  const verze = m ? Number(m[1]) : 0;
  if (verze >= 3) return { thinkingLevel: 'HIGH' };
  if (m?.[2] === 'pro') return { thinkingBudget: 32768 };
  return { thinkingBudget: 24576 };
}

/** JSON schéma nástroje → parametry pro Gemini (OpenAPI podmnožina: bez additionalProperties, bez prázdných objektů). */
export function schemaProGemini(s: unknown): Record<string, unknown> | undefined {
  if (!s || typeof s !== 'object') return undefined;
  const v: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(s as Record<string, unknown>)) {
    if (k === 'additionalProperties') continue;
    if (k === 'properties' && x && typeof x === 'object') {
      v.properties = Object.fromEntries(Object.entries(x as Record<string, unknown>).map(([n, p]) => [n, schemaProGemini(p)]));
    } else if (k === 'items') {
      v.items = schemaProGemini(x);
    } else {
      v[k] = x;
    }
  }
  if (v.type === 'object' && (!v.properties || !Object.keys(v.properties as object).length)) return undefined;
  return v;
}

export function deklaraceNastroju(nastroje: Nastroj[] | string = NASTROJE) {
  if (typeof nastroje === 'string') nastroje = nastrojeProRoli(nastroje);
  return nastroje.map((n) => {
    const parametry = schemaProGemini(n.inputSchema);
    return { name: n.name, description: `${n.title}: ${n.description}`, ...(parametry ? { parameters: parametry } : {}) };
  });
}

export const jeZapis = (nazev: string) => NASTROJE.find((n) => n.name === nazev)?.annotations?.readOnlyHint === false;
export const nazevNastroje = (nazev: string) => NASTROJE.find((n) => n.name === nazev)?.title || nazev;

/**
 * Rozhovor z appky → contents pro Gemini: jen text, posledních 30 zpráv, každá nejvýš 8000 znaků; začíná a končí
 * zprávou člověka, role se střídají (víc zpráv za sebou od stejného se spojí).
 */
export function rozhovor(zpravy: unknown): { role: 'user' | 'model'; parts: { text: string }[] }[] {
  const vstup = Array.isArray(zpravy) ? zpravy : [];
  const ciste = vstup
    .filter((z): z is Zprava => !!z && typeof z === 'object' && ((z as Zprava).role === 'ja' || (z as Zprava).role === 'ai')
      && typeof (z as Zprava).text === 'string' && (z as Zprava).text.trim() !== '')
    .slice(-30)
    .map((z) => ({ role: z.role === 'ja' ? 'user' as const : 'model' as const, text: z.text.trim().slice(0, 8000) }));
  const vysledek: { role: 'user' | 'model'; parts: { text: string }[] }[] = [];
  for (const z of ciste) {
    const posledni = vysledek[vysledek.length - 1];
    if (posledni && posledni.role === z.role) posledni.parts[0].text += `\n\n${z.text}`;
    else vysledek.push({ role: z.role, parts: [{ text: z.text }] });
  }
  while (vysledek.length && vysledek[0].role !== 'user') vysledek.shift();
  while (vysledek.length && vysledek[vysledek.length - 1].role !== 'user') vysledek.pop();
  return vysledek;
}

/** Text odpovědi bez myšlenek. */
export function textOdpovedi(casti: Cast[] = []): string {
  return casti.filter((c) => typeof c.text === 'string' && !c.thought).map((c) => c.text as string).join('').trim();
}

/** Výsledek nástroje pro Gemini – dlouhé výpisy se zkrátí, ať se vejdou. */
export function vysledekProGemini(v: { ok?: boolean; vysledek?: unknown; chyba?: string } | null, max = 40000): Record<string, unknown> {
  if (!v?.ok) return { chyba: v?.chyba || 'Nástroj se nepovedl.' };
  const json = JSON.stringify(v.vysledek ?? null);
  if (json.length <= max) return { vysledek: v.vysledek ?? null };
  return { vysledek_zkraceny: `${json.slice(0, max)}…`, poznamka: 'Výpis je dlouhý, zkrácen. Zeptej se úžeji (kratší období, jeden člověk…).' };
}

const DNY = ['neděle', 'pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota'];

/** Za kolik ms je půlnoc v Kalifornii – tehdy Google obnovuje denní limity zdarma. */
export function doPulnociLimitu(ted = new Date()): number {
  const c = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .formatToParts(ted).filter((x) => x.type !== 'literal').map((x) => [x.type, Number(x.value)]));
  const uplynulo = ((c.hour % 24) * 3600 + c.minute * 60 + c.second) * 1000;
  return Math.max(60_000, 24 * 3600_000 - uplynulo);
}

const ROLE = { spravce: 'správce myčky', zamestnanec: 'zaměstnanec myčky', brigada: 'brigádník na myčce' } as Record<string, string>;

/** Pokyny pro Gemini: kdo píše (a s jakými právy), kdy, pravidla a celý návod k appce. */
export function pokyny({ jmeno, role = 'spravce', ted = new Date(), navod = '' }: { jmeno: string; role?: string; ted?: Date; navod?: string }): string {
  const praha = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('cs-CZ', { timeZone: 'Europe/Prague', ...o }).format(ted);
  const den = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague' }).format(ted);
  const denTydne = DNY[new Date(`${den}T12:00:00Z`).getUTCDay()];
  const spravce = role === 'spravce';
  const radit = spravce ? '' : `
- Píše ti ${role === 'brigada' ? 'brigádník' : 'zaměstnanec'}, ne správce. Hlavně mu raď, co má teď dělat a jak: co je dnes na řadě (prehled – posyp,
  závady, chyby panelu; rutina – co zbývá odškrtnout; servis – co je po termínu nebo se blíží), seřaď to podle důležitosti (nejdřív to,
  co stojí provoz) a postup popiš krok za krokem podle návodů v appce (nástroj navody). U úkonů, které vyžadují odborníka (červená
  náročnost), napiš, ať to nechá na Michalovi nebo servisu.${role === 'brigada' ? `
  Brigádník dělá hlavně denní rutinu a jednoduché (zelené) činnosti; servisní úkony nezapisuje a závadu jen nahlásí.
  V appce má jen úvod, rutinu, servis (číst), docházku, zápisník, hledání a Více – odkazy dávej jen tam.` : ''}
- Tržby, docházku ostatních, sazby, panel myčky a robota, nastavení ani doplňování docházky nevidí ani nemění – na to nástroj
  nemá; když se na to ptá, pošli ho za Michalem (správcem). Svoji docházku vidí.`;
  return `Jsi asistent přímo v servisní appce samoobslužné myčky aut Myčka Kralupy (Kralupy nad Vltavou). Píše ti ${jmeno} – ${ROLE[role] || 'člen týmu'} – v chatu v appce.
Teď je ${denTydne} ${praha({ day: 'numeric', month: 'numeric', year: 'numeric' })}, ${praha({ hour: '2-digit', minute: '2-digit' })} (pražský čas, dnes = ${den}).

Pravidla:
- Data o myčce ber jen z nástrojů (začni třeba nástrojem prehled). Nic si nevymýšlej: čísla, jména, stavy a id jen z nástrojů.
- Když tě o zápis výslovně požádá (třeba „zapiš výměnu oleje na boxu 2“, „dej na nákup sůl“), rovnou to zapiš a pak krátce potvrď, co přesně jsi zapsal (co, kde, kdy).
  Když něco podstatného chybí nebo je víc možností (které místo, který den, kolik, kdo), nejdřív se krátce zeptej – nehádej.
  Když chce něco víc najednou, udělej to všechno.
- Mazat, vyplácet, měnit lidi, sazby, nastavení, odstávky na webu a tržby nesmíš – na to nástroj není; řekni, kde to v appce udělá sám.
- Zápisy z chatu nesou značku 🤖 AI (chat v appce) a jsou vidět v Moje AI.
- Když se ptá, jak se něco v appce dělá nebo kde to najde, popiš kroky podle návodu níž (co ťuknout) a přidej odkaz na místo v appce ve tvaru [Zapsat úkon](#/servis/zapsat) – jen odkazy začínající #/ z návodu.
- MOTOVLOD na panelu myčky není chyba (myčka nemá kotel) – nehlas ji.${radit}
- Odpovídej česky, stručně a věcně, jako kolega z myčky. Bez nadpisů a tabulek; krátký seznam s pomlčkami jen když je víc položek. Tučně (**takhle**) jen to nejdůležitější.
- Časy a data piš česky (7. 12., 14:30). Částky v Kč.

Úplný návod k myčce a appce (pojmy, kde co je, postupy, nástroje):

${navod.trim()}`;
}
