// Supabase Edge Function „faktury“: archiv všech faktur (Michal 15. 12. 2026: „udělej skript na vytahování všech faktur
// z emailu, ať vyčítá z faktur všechny údaje, a udělej na to archiv“ a „ať to běží trvale bez tokenů“ – žádná AI).
// Skript v Google Apps Script u schránky myčky (google/faktury.gs.txt) sem každou hodinu pošle nové přílohy; funkce
// přečte PDF (pdf.js), strojovou fakturu ISDOC nebo text fotky, který přečetl Google, zapíše fakturu do public.faktura
// a soubor uloží do soukromého úložiště „doklady“. Faktury za energie zapíše i do public.vyuctovani (rozbor spotřeby).
// Co nejde přečíst celé, dostane stav „kontrola“ a Michal to v appce doplní. Ručně opravenou fakturu už nepřepisuje.
//
// Přihlášení jako u funkce vyuctovani: klíč skriptu „Bearer mkv_…“ (v databázi jen otisk) nebo přihlášený správce.
//
// POST JSON { akce: 'test' } → { ok }
//           { akce: 'nove', ids: [e-mail…] } → { nove: [e-mail…] }   které e-maily ještě appka nemá
//           { akce: 'preskocit', ids: [e-mail…], chyba? } → { ok }   už se na ně neptat
//           { zprava?: { id, prijato, od, predmet, text?, odkaz? }, soubory: [{ nazev, data (base64), text? }], posledni? }
//             → { ok, vysledky: [{ nazev, stav, cislo?, dodavatel?, castka?, mena?, obdobi?, zprava? }] }
//   stav: 'zapsano' | 'doplneno' (už v archivu je) | 'preskoceno' (není to faktura) | 'ocr' (sken bez textu: poslat znovu
//   s textem) | 'chyba'

import { getDocumentProxy } from 'npm:unpdf@2.2.3';
import { radkyFaktury, radkyZHolehoTextu, ctiObecnouFakturu, ctiIsdoc, jeIsdoc } from './faktura.js';
import { radkyZTextu, ctiFakturu, kontrolaFaktury } from '../vyuctovani/cteni.js';
import { klicDokladu } from '../../../js/naklady.js';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const KLIC = /^mkv_[0-9a-f]{64}$/;
const VLASTNI_ICO = '17757100';
const MAX_SOUBOR = 18 * 1024 * 1024;
const CORS = {
  'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const odpoved = (telo: unknown, status = 200) => new Response(JSON.stringify(telo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const chyba = (zprava: string, status = 400) => odpoved({ message: zprava }, status);

async function rest(cesta: string, metoda = 'GET', telo?: unknown, prefer = 'return=representation') {
  const r = await fetch(`${URL_}/rest/v1/${cesta}`, {
    method: metoda, headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: prefer },
    body: telo === undefined ? undefined : JSON.stringify(telo),
  });
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error(d?.message || `Chyba databáze ${r.status}`);
  return d;
}
async function sha256(data: Uint8Array | string) {
  const b = new Uint8Array(await crypto.subtle.digest('SHA-256', typeof data === 'string' ? new TextEncoder().encode(data) : data as unknown as ArrayBuffer));
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}
function stejne(a: string, b: string) {   // porovná vždy celé, z doby odpovědi nejde hádat
  if (a.length !== b.length) return false;
  let rozdil = 0;
  for (let i = 0; i < a.length; i += 1) rozdil |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return rozdil === 0;
}

type Kdo = { zdroj: 'email' | 'rucne' } | { chyba: string; status: number };
async function kdo(req: Request): Promise<Kdo> {
  const token = String(req.headers.get('Authorization') || '').trim().replace(/^(bearer\s+)+/i, '').replace(/^["']|["']$/g, '').trim();
  if (!token) return { chyba: 'Chybí klíč nebo přihlášení.', status: 401 };
  if (KLIC.test(token)) {
    const [ulozeny] = await rest('vyuctovani_klic?select=hash&id=eq.email');
    if (!ulozeny?.hash || !stejne(await sha256(token), ulozeny.hash)) return { chyba: 'Neplatný klíč.', status: 401 };
    await rest('vyuctovani_klic?id=eq.email', 'PATCH', { naposledy: new Date().toISOString() }, 'return=minimal').catch(() => {});
    return { zdroj: 'email' };
  }
  if (!token.includes('.')) return { chyba: 'Neplatný klíč.', status: 401 };
  const ja = await fetch(`${URL_}/auth/v1/user`, { headers: { apikey: SERVICE, Authorization: `Bearer ${token}` } }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!ja?.id) return { chyba: 'Přihlášení vypršelo, přihlas se znovu.', status: 401 };
  const [osoba] = await rest(`osoba?select=role,aktivni&id=eq.${ja.id}`);
  if (!osoba?.aktivni || osoba.role !== 'spravce') return { chyba: 'Faktury nahrává jen správce.', status: 403 };
  return { zdroj: 'rucne' };
}

function zBase64(text: string): Uint8Array {
  const bin = atob(String(text || '').replace(/^data:[^,]*,/, '').replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/'));
  const b = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) b[i] = bin.charCodeAt(i);
  return b;
}
type Kousek = { s: string; x: number; y: number; w: number };
async function textPdf(bajty: Uint8Array): Promise<Kousek[]> {
  const pdf = await getDocumentProxy(bajty.slice());   // kopie: pdf.js si buffer přivlastní a soubor se pak ukládá
  const kousky: Kousek[] = [];
  for (let i = 1; i <= Math.min(pdf.numPages, 12); i += 1) {
    const obsah = await (await pdf.getPage(i)).getTextContent();
    for (const it of obsah.items as { str?: string; transform: number[]; width: number }[]) {
      if (typeof it.str === 'string') kousky.push({ s: it.str, x: it.transform[4], y: it.transform[5] - (i - 1) * 10000, w: it.width });
    }
  }
  return kousky;
}
function typSouboru(b: Uint8Array): { typ: string; pripona: string } | null {
  const zacatek = new TextDecoder().decode(b.subarray(0, 300));
  if (zacatek.startsWith('%PDF')) return { typ: 'application/pdf', pripona: 'pdf' };
  if (b[0] === 0xff && b[1] === 0xd8) return { typ: 'image/jpeg', pripona: 'jpg' };
  if (b[0] === 0x89 && b[1] === 0x50) return { typ: 'image/png', pripona: 'png' };
  if (/^﻿?\s*<\?xml|<Invoice/i.test(zacatek)) return { typ: 'application/xml', pripona: 'isdoc' };
  return null;
}

/** Kurz ČNB/ECB ke dni faktury: ze stažených dnů (trh_den), jinak z veřejného rozhraní ECB; null = neznám. */
async function kurzKeDni(mena: string, den: string | null): Promise<number | null> {
  if (mena === 'CZK') return 1;
  if (!den) return null;
  if (mena === 'EUR') {
    const [k] = await rest(`trh_den?select=kurz&den=lte.${den}&kurz=not.is.null&order=den.desc&limit=1`).catch(() => []);
    if (k?.kurz) return Number(k.kurz);
  }
  const d = await fetch(`https://api.frankfurter.dev/v1/${den}?base=${mena}&symbols=CZK`, { signal: AbortSignal.timeout(5000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return Number(d?.rates?.CZK) || null;
}
/** Úřední jméno firmy podle IČO z registru ARES (zdarma, bez klíče). */
async function jmenoZAresu(ico: string | null): Promise<string | null> {
  if (!ico || !/^\d{8}$/.test(ico)) return null;
  const d = await fetch(`https://ares.gov.cz/ekonomicke-subjekty-v-be/rest/ekonomicke-subjekty/${ico}`, { signal: AbortSignal.timeout(5000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return d?.obchodniJmeno ? String(d.obchodniJmeno).slice(0, 120) : null;
}

type Zprava = { id?: string; prijato?: string; od?: string; predmet?: string; text?: string; odkaz?: string };
type Soubor = { nazev?: string; data?: string; pdf?: string; text?: string };
// deno-lint-ignore no-explicit-any
type Faktura = any;

async function najdiDodavatele(f: Faktura, od: string | null) {
  if (f.klic) {
    const [d] = await rest(`dodavatel?select=klic,nazev,kategorie&klic=eq.${encodeURIComponent(f.klic)}`);
    if (d) return d;
    const nazev = (await jmenoZAresu(f.ico)) || f.dodavatel || f.klic;
    const novy = { klic: f.klic, nazev, kategorie: f.druh === 'vydana' ? 'neni_naklad' : 'nezarazeno', ucty: f.ucet ? [f.ucet] : [] };
    await rest('dodavatel?on_conflict=klic', 'POST', novy, 'resolution=ignore-duplicates,return=minimal');
    return novy;
  }
  // Bez IČO (fotka, odkaz v e-mailu): stejný účet nebo odesílatel jako dřív – jen když od něj chodí faktury jediného
  // dodavatele (Michal přeposílá faktury od všech)
  for (const podminka of [f.ucet ? `ucet=eq.${encodeURIComponent(f.ucet)}` : null, od ? `email_od=eq.${encodeURIComponent(od)}` : null]) {
    if (!podminka) continue;
    const r = await rest(`faktura?select=dodavatel,dodavatel_nazev&dodavatel=not.is.null&${podminka}&order=vystaveno.desc&limit=50`);
    if (r.length && new Set(r.map((x: { dodavatel: string }) => x.dodavatel)).size === 1) return { klic: r[0].dodavatel, nazev: r[0].dodavatel_nazev, kategorie: null };
  }
  return null;
}

/** Fakturu za energie zapíše i do vyúčtování (rozbor spotřeby a cen). Vrátí true, když to faktura za energie je. */
async function zapisEnergie(kousky: Kousek[], soubor: string | null, z: Zprava | null, zdroj: string): Promise<{ energie: boolean; chyba?: string }> {
  const e: Faktura = ctiFakturu(radkyZTextu(kousky));
  if (!e.energie || !/přenechán|spotřeb|energi/i.test(`${e.popis || ''} ${e.polozky.map((p: { nazev: string }) => p.nazev).join(' ')}`)) return { energie: false };
  const chyby = kontrolaFaktury(e);
  const obdobi = e.obdobi || (e.plneni ? `${e.plneni.slice(0, 7)}-01` : null);
  if (chyby.length || !obdobi) return { energie: true, chyba: chyby.join('; ') || 'chybí období' };
  await rest('vyuctovani?on_conflict=cislo', 'POST', {
    cislo: e.cislo, dodavatel: e.dodavatel, obdobi, vystaveno: e.vystaveno, splatnost: e.splatnost, ...e.souhrn,
    zaklad_kc: e.zaklad_kc, dph_kc: e.dph_kc, celkem_kc: e.celkem_kc, k_uhrade_kc: e.k_uhrade_kc, polozky: e.polozky,
    ...(soubor ? { pdf: soubor } : {}), email_id: z?.id || null, zdroj, prijato: casNebo(z?.prijato),
  }, 'resolution=merge-duplicates,return=minimal');
  return { energie: true };
}
const casNebo = (s?: string) => (s && !Number.isNaN(Date.parse(s)) ? new Date(s).toISOString() : new Date().toISOString());

async function ulozSoubor(bajty: Uint8Array, typ: { typ: string; pripona: string }, otisk: string, rok: string): Promise<string | null> {
  const cesta = `faktury/${rok}/${otisk.slice(0, 24)}.${typ.pripona === 'isdoc' ? 'xml' : typ.pripona}`;
  const r = await fetch(`${URL_}/storage/v1/object/doklady/${cesta}`, {
    method: 'POST', headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': typ.typ, 'x-upsert': 'true' }, body: bajty as unknown as BodyInit,
  });
  return r.ok ? cesta : null;
}

/** Přečtenou fakturu zapíše do archivu (nová, nebo doplní stávající). */
async function zapis(f: Faktura, o: { nazev: string; z: Zprava | null; zdroj: 'email' | 'rucne'; soubor: string | null; typ: string | null; otisk: string | null; energie: boolean; odkaz?: string | null }) {
  const d = await najdiDodavatele(f, o.z?.od || null);
  const klic = f.klic || d?.klic || null;
  if (d && !f.klic) f.chyby = f.chyby.filter((x: string) => x !== 'chybí IČO dodavatele');
  const kurz = await kurzKeDni(f.mena, f.vystaveno);
  if (!kurz) f.chyby.push(`neznám kurz ${f.mena}`);
  const doklad = f.cislo ? klicDokladu(klic, f.cislo) : `soubor|${(o.otisk || crypto.randomUUID()).slice(0, 40)}`;
  const stavy = f.chyby.length || f.jistota === 'nizka' || o.odkaz || f.zeSkenu ? 'kontrola' : 'ok';
  const udaje = {
    dodavatel: klic, dodavatel_nazev: f.dodavatel || d?.nazev || null, druh: f.druh, cislo: f.cislo?.slice(0, 60) || null, vs: f.vs, ucet: f.ucet, vystaveno: f.vystaveno, splatnost: f.splatnost,
    plneni: f.plneni, obdobi: f.obdobi, mena: f.mena, kurz: kurz || 1, zaklad: f.zaklad, dph: f.dph, celkem: f.celkem, k_uhrade: f.k_uhrade, zaplaceno: Boolean(f.zaplaceno), preneseni: Boolean(f.preneseni),
    sazby: f.sazby || [], polozky: f.polozky || [], stav: stavy, chyby: f.chyby, upozorneni: f.upozorneni, text: f.text || null, ...(o.energie ? { kategorie: 'energie' } : {}),
  };
  const puvod = {
    ...(o.soubor ? { soubor: o.soubor, soubor_typ: o.typ, soubor_nazev: o.nazev.slice(0, 160), otisk: o.otisk } : {}),
    ...(o.z?.id ? { email_id: o.z.id.slice(0, 100), email_od: o.z.od?.slice(0, 200) || null, email_predmet: o.z.predmet?.slice(0, 300) || null, prijato: casNebo(o.z.prijato) } : {}), ...(o.odkaz ? { odkaz: o.odkaz.slice(0, 500) } : {}),
  };
  const vypis = { cislo: f.cislo, dodavatel: d?.nazev || f.dodavatel, castka: f.celkem, mena: f.mena, obdobi: f.obdobi, kontrola: stavy === 'kontrola' ? f.chyby : undefined };
  const [stara] = await rest(`faktura?select=id,rucne,stav,soubor,soubor_typ,email_id,polozky,druh,odkaz&or=(doklad.eq.${encodeURIComponent(`"${doklad.replace(/"/g, '')}"`)}${o.otisk ? `,otisk.eq.${o.otisk}` : ''})&limit=1`);
  if (!stara) {
    await rest('faktura', 'POST', { doklad, ...udaje, ...puvod, zdroj: o.zdroj }, 'return=minimal');
    return { nazev: o.nazev, stav: 'zapsano', ...vypis };
  }
  // PDF je na čtení lepší než XML: soubor se vymění jen za PDF, údaje z ISDOC se nepřepíšou horšími z PDF
  const { soubor: s1, soubor_typ: s2, soubor_nazev: s3, otisk: s4, ...zbytekPuvodu } = puvod as Record<string, unknown>;
  const lepsiSoubor = s1 && (!stara.soubor || (stara.soubor_typ !== 'application/pdf' && o.typ === 'application/pdf'));
  const zIsdocu = stara.soubor_typ === 'application/xml' && o.typ === 'application/pdf';
  const prepsat = !stara.rucne && !zIsdocu && !o.odkaz;
  const { stav: novyStav, ...bezStavu } = udaje;
  await rest(`faktura?id=eq.${stara.id}`, 'PATCH', {
    ...(prepsat ? { ...bezStavu, ...(stara.stav === 'vyrazeno' ? {} : { stav: novyStav }) } : o.energie ? { kategorie: 'energie' } : {}),
    ...(zIsdocu ? { text: f.text || null } : {}), ...(stara.email_id ? {} : zbytekPuvodu), ...(lepsiSoubor ? { soubor: s1, soubor_typ: s2, soubor_nazev: s3, otisk: s4 } : {}),
  }, 'return=minimal');
  return { nazev: o.nazev, stav: 'doplneno', ...vypis };
}

async function zpracujSoubor(s: Soubor, z: Zprava | null, zdroj: 'email' | 'rucne', zkouska: boolean, povinne = false) {
  const nazev = String(s.nazev || 'faktura.pdf').slice(0, 160);
  let bajty: Uint8Array;
  try { bajty = zBase64(String(s.data || s.pdf || '')); } catch { return { nazev, stav: 'chyba', zprava: 'Soubor nejde přečíst.' }; }
  if (!bajty.length) return { nazev, stav: 'chyba', zprava: 'Prázdný soubor.' };
  if (bajty.length > MAX_SOUBOR) return { nazev, stav: 'chyba', zprava: 'Soubor je větší než 18 MB.' };
  const typ = typSouboru(bajty);
  if (!typ) return { nazev, stav: 'preskoceno', zprava: 'Tenhle typ souboru faktura nebývá.' };
  const volby = { vlastniIco: VLASTNI_ICO, predmet: z?.predmet || '', soubor: nazev };
  let f: Faktura;
  let kousky: Kousek[] = [];
  if (typ.pripona === 'isdoc') {
    const xml = new TextDecoder().decode(bajty);
    if (!jeIsdoc(xml)) return { nazev, stav: 'preskoceno', zprava: 'XML není strojová faktura.' };
    f = ctiIsdoc(xml, volby);
  } else {
    if (typ.pripona === 'pdf') kousky = await textPdf(bajty);
    const znaku = kousky.reduce((a, k) => a + k.s.trim().length, 0);
    if (znaku < 80 && !s.text) return { nazev, stav: 'ocr', zprava: 'Sken nebo fotka bez textu.' };
    f = znaku >= 80 ? ctiObecnouFakturu(radkyFaktury(kousky), volby) : { ...ctiObecnouFakturu(radkyZHolehoTextu(String(s.text)), { ...volby, zeSkenu: true }), zeSkenu: true };
  }
  const jmenoRika = /(faktur|invoice|vy[uú][cč]tov|doklad)/i.test(`${nazev} ${z?.predmet || ''}`);
  const udaju = [f.cislo, f.celkem, f.klic].filter((x: unknown) => x != null).length;
  if (f.druh === 'jine' || (udaju < 2 && !jmenoRika)) return { nazev, stav: 'preskoceno', zprava: 'Není to faktura.' };
  if (udaju < 2 && !povinne) return { nazev, stav: 'nejasne', zprava: 'Nejde poznat, jestli je to faktura.' };
  if (f.zeSkenu) f.upozorneni.push('Přečteno z fotky nebo skenu, zkontroluj částky.');
  if (zkouska) return { nazev, stav: 'precteno', faktura: { ...f, text: undefined } };
  const otisk = await sha256(bajty);
  const soubor = await ulozSoubor(bajty, typ, otisk, (f.vystaveno || new Date().toISOString()).slice(0, 4));
  let energie = false;
  if (kousky.length && f.druh === 'faktura') {
    const e = await zapisEnergie(kousky, soubor, z, zdroj).catch((x) => ({ energie: false, chyba: String(x?.message || x) }));
    energie = e.energie;
    if (e.energie && e.chyba) f.upozorneni.push(`Energie se nepodařilo rozepsat: ${e.chyba}`);
  }
  const v = await zapis(f, { nazev, z, zdroj, soubor, typ: soubor ? typ.typ : null, otisk, energie });
  return soubor ? v : { ...v, zprava: 'Soubor se nepodařilo uložit, údaje ano.' };
}

/** E-mail bez přílohy, kde je faktura jen jako odkaz (Fakturoid, ÚOL…): přečte se text e-mailu, fakturu potvrdí Michal. */
async function zpracujOdkaz(z: Zprava, zdroj: 'email' | 'rucne') {
  const f: Faktura = ctiObecnouFakturu(radkyZHolehoTextu(`Faktura\n${z.predmet || ''}\n${z.text || ''}`), { vlastniIco: VLASTNI_ICO, predmet: z.predmet || '' });
  if (f.druh === 'jine' || !f.cislo) return { nazev: z.predmet || 'e-mail', stav: 'preskoceno', zprava: 'V e-mailu není číslo faktury.' };
  f.text = null;
  f.vystaveno ||= casNebo(z.prijato).slice(0, 10);
  f.obdobi ||= `${f.vystaveno.slice(0, 7)}-01`;
  f.chyby = f.chyby.filter((x: string) => x !== 'chybí datum vystavení');
  f.upozorneni.push('Faktura chodí jen jako odkaz v e-mailu. Otevři ji, zkontroluj údaje, případně nahraj PDF.');
  return zapis(f, { nazev: z.predmet || 'e-mail', z, zdroj, soubor: null, typ: null, otisk: null, energie: false, odkaz: z.odkaz });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return chyba('Čekám POST.', 405);
  try {
    const ja = await kdo(req);
    if ('chyba' in ja) return chyba(ja.chyba, ja.status);
    const telo = await req.json().catch(() => null);
    if (!telo || typeof telo !== 'object') return chyba('Čekám JSON.');
    if (telo.akce === 'test') return odpoved({ ok: true });
    if (telo.akce === 'nove') {
      const ids = (Array.isArray(telo.ids) ? telo.ids : []).map(String).filter((x: string) => /^[\w-]{4,100}$/.test(x)).slice(0, 300);
      if (!ids.length) return odpoved({ nove: [] });
      const mam = new Set((await rest(`faktura_posta?select=email_id&email_id=in.(${ids.join(',')})`)).map((r: { email_id: string }) => r.email_id));
      return odpoved({ nove: ids.filter((x: string) => !mam.has(x)) });
    }
    if (telo.akce === 'preskocit') {   // e-maily, které s fakturou nesouvisí, nebo je skript ani napotřetí neposlal
      const ids = (Array.isArray(telo.ids) ? telo.ids : []).map(String).filter((x: string) => /^[\w-]{4,100}$/.test(x)).slice(0, 300);
      const vysledek = telo.chyba ? { chyba: String(telo.chyba).slice(0, 300) } : { preskoceno: 1 };
      if (ids.length) await rest('faktura_posta?on_conflict=email_id', 'POST', ids.map((email_id: string) => ({ email_id, vysledek })), 'resolution=ignore-duplicates,return=minimal');
      return odpoved({ ok: true });
    }
    const z: Zprava | null = telo.zprava && typeof telo.zprava === 'object' ? telo.zprava : null;
    const soubory: Soubor[] = Array.isArray(telo.soubory) ? telo.soubory.slice(0, 20) : [];
    if (!soubory.length && !z?.odkaz) return chyba('Chybí soubory.');
    // ISDOC napřed: má přesné údaje, PDF ke stejné faktuře pak jen přidá soubor
    const poradi = (s: Soubor) => (/\.(isdoc|xml)$/i.test(s?.nazev || '') ? 0 : /\.pdf$/i.test(s?.nazev || '') ? 1 : 2);
    const vysledky = [];
    for (const s of [...soubory].sort((a, b) => poradi(a) - poradi(b))) {
      try { vysledky.push(await zpracujSoubor(s || {}, z, ja.zdroj, telo.zkouska === true)); } catch (e) {
        vysledky.push({ nazev: String(s?.nazev || ''), stav: 'chyba', zprava: String((e as Error).message || e).slice(0, 300) });
      }
    }
    // Nejasná příloha (obchodní podmínky, nečitelná fotka) jde do archivu na kontrolu, jen když v e-mailu jiná faktura není
    const nejasne = vysledky.find((v) => v.stav === 'nejasne');
    if (nejasne && telo.posledni !== false && !vysledky.some((v) => ['zapsano', 'doplneno', 'ocr', 'chyba'].includes(v.stav))) {
      const s = soubory.find((x) => String(x?.nazev || '') === nejasne.nazev) || soubory[0];
      Object.assign(nejasne, await zpracujSoubor(s, z, ja.zdroj, telo.zkouska === true, true).catch((e) => ({ stav: 'chyba', zprava: String(e?.message || e).slice(0, 300) })));
    }
    for (const v of vysledky) if (v.stav === 'nejasne') v.stav = 'preskoceno';
    if (!soubory.length && z) vysledky.push(await zpracujOdkaz(z, ja.zdroj));
    // E-mail je vyřízený, když nečeká na text skenu a nic nespadlo (jinak ho skript pošle příště znovu)
    if (z?.id && telo.posledni !== false && telo.zkouska !== true && !vysledky.some((v) => v.stav === 'ocr' || v.stav === 'chyba')) {
      const pocty: Record<string, number> = {};
      for (const v of vysledky) pocty[v.stav] = (pocty[v.stav] || 0) + 1;
      await rest('faktura_posta?on_conflict=email_id', 'POST', { email_id: z.id.slice(0, 100), prijato: casNebo(z.prijato), vysledek: pocty }, 'resolution=merge-duplicates,return=minimal');
    }
    return odpoved({ ok: vysledky.every((v) => v.stav !== 'chyba'), vysledky });
  } catch (e) {
    return chyba(String((e as Error).message || e), 500);
  }
});
