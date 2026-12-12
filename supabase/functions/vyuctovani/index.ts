// Supabase Edge Function „vyuctovani“: vyúčtování energií z faktur v PDF (Michal 12. 12. 2026).
// Faktury za elektřinu, vodu a teplo posílá pronajímatel e-mailem jako PDF z účetního programu POHODA. Skript
// v Google Apps Script u schránky myčky (google/vyuctovani.gs.txt) je sem pošle; funkce přečte text PDF (pdf.js
// přes unpdf), z položek složí vyúčtování (kWh, m³, GJ a Kč bez DPH) a zapíše ho do public.vyuctovani.
// PDF uloží do soukromého úložiště „doklady“ (vidí jen správce). Faktury, které nejsou za energie (nájem), přeskočí.
// Stejná faktura podruhé (stejné číslo) jen přepíše čísla – ruční poznámka u vyúčtování zůstane.
//
// Přihlášení: klíč skriptu (Správa → Nastavení → 🧾 Vyúčtování energií z e-mailu) v hlavičce
// „Authorization: Bearer mkv_…“ (v databázi jen otisk), nebo přihlášený správce z appky (ruční nahrání PDF).
// verify_jwt je vypnuté, klíč i přihlášení ověřuje funkce sama.
//
// POST JSON { soubory: [{ nazev, pdf (base64), email_id?, prijato? }], zkouska? }
//   → { ok, vysledky: [{ nazev, stav, cislo?, obdobi?, zprava? }] }
//   stav: 'zapsano' | 'aktualizovano' | 'preskoceno' (není za energie) | 'precteno' (zkouska: nic se neuloží) | 'chyba'
// POST JSON { akce: 'test' } → { ok }   jen ověří klíč

import { getDocumentProxy } from 'npm:unpdf@2.2.3';   // ověřená verze (ne nejčerstvější) – na ní jdou testy čtení
import { radkyZTextu, ctiFakturu, kontrolaFaktury } from './cteni.js';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const KLIC = /^mkv_[0-9a-f]{64}$/;
const MAX_PDF = 10 * 1024 * 1024;
const MAX_SOUBORU = 20;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const odpoved = (telo: unknown, status = 200) =>
  new Response(JSON.stringify(telo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const chyba = (zprava: string, status = 400) => odpoved({ message: zprava }, status);

async function rest(cesta: string, metoda = 'GET', telo?: unknown, prefer = 'return=representation') {
  const r = await fetch(`${URL_}/rest/v1/${cesta}`, {
    method: metoda,
    headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: prefer },
    body: telo === undefined ? undefined : JSON.stringify(telo),
  });
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error(d?.message || `Chyba databáze ${r.status}`);
  return d;
}

async function sha256(text: string) {
  const b = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

// Stejně dlouhé řetězce porovná vždy celé (z doby odpovědi nejde hádat, kolik znaků sedí).
function stejne(a: string, b: string) {
  if (a.length !== b.length) return false;
  let rozdil = 0;
  for (let i = 0; i < a.length; i += 1) rozdil |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return rozdil === 0;
}

type Kdo = { zdroj: 'email' | 'rucne' } | { chyba: string; status: number };
async function kdo(req: Request): Promise<Kdo> {
  // Klíč bez okolních mezer, uvozovek a nadbytečného „Bearer“ (častá chyba při vkládání).
  const token = String(req.headers.get('Authorization') || '').trim().replace(/^(bearer\s+)+/i, '').replace(/^["']|["']$/g, '').trim();
  if (!token) return { chyba: 'Chybí klíč nebo přihlášení.', status: 401 };
  if (KLIC.test(token)) {
    const [ulozeny] = await rest('vyuctovani_klic?select=hash&id=eq.email');
    if (!ulozeny?.hash || !stejne(await sha256(token), ulozeny.hash)) return { chyba: 'Neplatný klíč.', status: 401 };
    await rest('vyuctovani_klic?id=eq.email', 'PATCH', { naposledy: new Date().toISOString() }, 'return=minimal').catch(() => {});
    return { zdroj: 'email' };
  }
  if (!token.includes('.')) return { chyba: 'Neplatný klíč.', status: 401 };
  const ja = await fetch(`${URL_}/auth/v1/user`, { headers: { apikey: SERVICE, Authorization: `Bearer ${token}` } })
    .then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!ja?.id) return { chyba: 'Přihlášení vypršelo, přihlas se znovu.', status: 401 };
  const [osoba] = await rest(`osoba?select=role,aktivni&id=eq.${ja.id}`);
  if (!osoba?.aktivni || osoba.role !== 'spravce') return { chyba: 'Vyúčtování nahrává jen správce.', status: 403 };
  return { zdroj: 'rucne' };
}

function zBase64(text: string): Uint8Array {
  const cisty = String(text || '').replace(/^data:[^,]*,/, '').replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(cisty);
  const b = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) b[i] = bin.charCodeAt(i);
  return b;
}

/** Kousky textu všech stránek s polohou (stránky pod sebou, ať se řádky nepomíchají). */
async function textPdf(bajty: Uint8Array) {
  const pdf = await getDocumentProxy(bajty.slice());   // kopie: pdf.js si buffer přivlastní (odpojí) a PDF se pak ukládá
  const kousky: { s: string; x: number; y: number; w: number }[] = [];
  for (let i = 1; i <= pdf.numPages; i += 1) {
    const obsah = await (await pdf.getPage(i)).getTextContent();
    for (const it of obsah.items as { str?: string; transform: number[]; width: number }[]) {
      if (typeof it.str === 'string') kousky.push({ s: it.str, x: it.transform[4], y: it.transform[5] - (i - 1) * 10000, w: it.width });
    }
  }
  return kousky;
}

type Soubor = { nazev?: string; pdf?: string; email_id?: string; prijato?: string };
async function zpracuj(s: Soubor, zdroj: 'email' | 'rucne', zkouska: boolean) {
  const nazev = String(s.nazev || 'faktura.pdf').slice(0, 120);
  let bajty: Uint8Array;
  try { bajty = zBase64(String(s.pdf || '')); } catch { return { nazev, stav: 'chyba', zprava: 'Soubor nejde přečíst (čekám PDF v base64).' }; }
  if (!bajty.length) return { nazev, stav: 'chyba', zprava: 'Prázdný soubor.' };
  if (bajty.length > MAX_PDF) return { nazev, stav: 'chyba', zprava: 'PDF je větší než 10 MB.' };
  if (!(bajty[0] === 0x25 && bajty[1] === 0x50 && bajty[2] === 0x44 && bajty[3] === 0x46)) return { nazev, stav: 'chyba', zprava: 'Není to PDF.' };
  let f;
  try { f = ctiFakturu(radkyZTextu(await textPdf(bajty))); } catch (e) {
    return { nazev, stav: 'chyba', zprava: `PDF nejde přečíst: ${String((e as Error).message || e).slice(0, 200)}` };
  }
  if (!f.energie) return { nazev, stav: 'preskoceno', cislo: f.cislo, zprava: 'Faktura není za energie (třeba nájem).' };
  const chyby = kontrolaFaktury(f);
  const obdobi = f.obdobi || (f.plneni ? `${f.plneni.slice(0, 7)}-01` : null);
  if (!obdobi) chyby.push('chybí období (za jaký měsíc)');
  if (f.cislo && !/^[\w/-]{1,40}$/.test(f.cislo)) chyby.push('divné číslo faktury');
  if (chyby.length) return { nazev, stav: 'chyba', cislo: f.cislo, zprava: `Fakturu se nepodařilo přečíst celou: ${chyby.join('; ')}` };
  const pdf = `vyuctovani/${String(f.cislo).replace(/[^\w-]/g, '_')}.pdf`;
  const radek = {
    cislo: f.cislo, dodavatel: f.dodavatel, obdobi, vystaveno: f.vystaveno, splatnost: f.splatnost,
    ...f.souhrn,
    zaklad_kc: f.zaklad_kc, dph_kc: f.dph_kc, celkem_kc: f.celkem_kc, k_uhrade_kc: f.k_uhrade_kc,
    polozky: f.polozky, pdf, email_id: s.email_id ? String(s.email_id).slice(0, 100) : null, zdroj,
    prijato: s.prijato && !Number.isNaN(Date.parse(s.prijato)) ? new Date(s.prijato).toISOString() : new Date().toISOString(),
  };
  if (zkouska) return { nazev, stav: 'precteno', cislo: f.cislo, obdobi, vyuctovani: radek };

  const ulozeni = await fetch(`${URL_}/storage/v1/object/doklady/${pdf}`, {
    method: 'POST',
    headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/pdf', 'x-upsert': 'true' },
    body: bajty,
  });
  if (!ulozeni.ok) radek.pdf = null as unknown as string;   // čísla se zapíšou i tak, PDF zkusí příště
  const [stary] = await rest(`vyuctovani?select=id&cislo=eq.${encodeURIComponent(f.cislo)}`);
  await rest('vyuctovani?on_conflict=cislo', 'POST', radek, 'resolution=merge-duplicates,return=minimal');
  return { nazev, stav: stary ? 'aktualizovano' : 'zapsano', cislo: f.cislo, obdobi, ...(ulozeni.ok ? {} : { zprava: 'PDF se nepodařilo uložit, čísla ano.' }) };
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
    const soubory = Array.isArray(telo.soubory) ? telo.soubory : [];
    if (!soubory.length) return chyba('Chybí soubory (pole „soubory“: [{ nazev, pdf v base64 }]).');
    if (soubory.length > MAX_SOUBORU) return chyba(`Najednou nejvýš ${MAX_SOUBORU} souborů.`);
    const vysledky = [];
    for (const s of soubory) {
      try { vysledky.push(await zpracuj(s || {}, ja.zdroj, telo.zkouska === true)); } catch (e) {
        vysledky.push({ nazev: String(s?.nazev || ''), stav: 'chyba', zprava: String((e as Error).message || e).slice(0, 300) });
      }
    }
    return odpoved({ ok: vysledky.every((v) => v.stav !== 'chyba'), vysledky });
  } catch (e) {
    return chyba(String((e as Error).message || e), 500);
  }
});
