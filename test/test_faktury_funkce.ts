// Funkce faktury celá, bez sítě: databáze, úložiště i registr firem jsou podvržené (fetch). Pouští test/test_faktury.mjs přes Deno.
// Faktury jsou vymyšlené; PDF se tu vyrobí z textu (skutečné faktury do repozitáře nepatří).
// deno run --allow-env --allow-read test/test_faktury_funkce.ts
// deno-lint-ignore-file no-explicit-any
Deno.env.set('SUPABASE_URL', 'https://projekt.test');
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'servisni');
let obsluha: ((req: Request) => Promise<Response>) | null = null;
(Deno as any).serve = (h: any) => { obsluha = h; return {}; };

let ok = 0;
const chyby: string[] = [];
const over = (popis: string, je: unknown, ma: unknown) => {
  const [a, b] = [JSON.stringify(je), JSON.stringify(ma)];
  if (a === b) ok += 1; else chyby.push(`✗ ${popis}\n   je:     ${a}\n   má být: ${b}`);
};

// ---------- podvržená databáze (jen co funkce používá) ----------
const KLIC = `mkv_${'ab'.repeat(32)}`;
const otisk = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(KLIC)))].map((x) => x.toString(16).padStart(2, '0')).join('');
export const db: Record<string, any[]> = { vyuctovani_klic: [{ id: 'email', hash: otisk }], osoba: [{ id: 'spravce-id', role: 'spravce', aktivni: true }, { id: 'zam-id', role: 'zamestnanec', aktivni: true }],
  faktura: [], dodavatel: [], faktura_posta: [], vyuctovani: [], trh_den: [{ den: '2099-01-01', kurz: 25 }] };
export const ulozeno: string[] = [];
const PK: Record<string, string> = { dodavatel: 'klic', faktura_posta: 'email_id', vyuctovani: 'cislo' };
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status });
globalThis.fetch = (async (vstup: any, moznosti: any = {}) => {
  const u = new URL(String(vstup?.url || vstup));
  if (u.hostname === 'ares.gov.cz') return json({ obchodniJmeno: `Firma ${u.pathname.split('/').pop()} s.r.o.` });
  if (u.hostname === 'api.frankfurter.dev') return json({ rates: { CZK: 24.5 } });
  if (u.pathname === '/auth/v1/user') { const t = String(moznosti.headers?.Authorization || '').replace('Bearer ', ''); return t.startsWith('jwt.') ? json({ id: t.slice(4) }) : json({}, 401); }
  if (u.pathname.startsWith('/storage/v1/object/doklady/')) { ulozeno.push(u.pathname.slice(27)); return json({}); }
  const tab = u.pathname.replace('/rest/v1/', '');
  const t = db[tab];
  if (!t) throw new Error(`neznámá tabulka ${tab}`);
  const filtr = (r: any) => [...u.searchParams].every(([k, v]) => {
    if (['select', 'order', 'limit', 'on_conflict'].includes(k)) return true;
    if (k === 'or') return v.slice(1, -1).split(',').some((p) => { const [s, , ...z] = p.split('.'); return String(r[s] ?? '') === decodeURIComponent(z.join('.')).replace(/^"|"$/g, ''); });
    if (v === 'not.is.null') return r[k] != null;
    if (v.startsWith('eq.')) return String(r[k]) === v.slice(3);
    if (v.startsWith('lte.')) return r[k] <= v.slice(4);
    if (v.startsWith('in.')) return v.slice(4, -1).split(',').includes(String(r[k]));
    throw new Error(`filtr ${k}=${v}`);
  });
  if (!moznosti.method || moznosti.method === 'GET') return json(t.filter(filtr));
  const telo = JSON.parse(moznosti.body);
  if (Array.isArray(telo)) { for (const x of telo) t.push(x); return json([], 201); }
  if (moznosti.method === 'PATCH') { for (const r of t.filter(filtr)) Object.assign(r, telo); return json([]); }
  const pk = PK[tab];
  const stary = pk ? t.find((r) => r[pk] === telo[pk]) : null;
  if (stary) { if (!String(moznosti.headers?.Prefer).includes('ignore')) Object.assign(stary, telo); } else t.push({ id: `${tab}-${t.length + 1}`, rucne: false, ...telo });
  return json([], 201);
}) as typeof fetch;

await import('../supabase/functions/faktury/index.ts');
export async function volej(telo: unknown, klic = KLIC) {
  const r = await obsluha!(new Request('https://f.test/', { method: 'POST', headers: { Authorization: `Bearer ${klic}` }, body: JSON.stringify(telo) }));
  return { status: r.status, ...(await r.json()) };
}

/** Jednoduché PDF z řádků [y, [x, text], …] – písmo Helvetica, texty bez háčků. */
export function vyrobPdf(radky: [number, ...[number, string][]][]): string {
  const obsah = radky.flatMap(([y, ...b]) => b.map(([x, s]) => `BT /F1 9 Tf ${x} ${y} Td (${s.replace(/[()\\]/g, '\\$&')}) Tj ET`)).join('\n');
  const obj = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${obsah.length} >>\nstream\n${obsah}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let pdf = '%PDF-1.4\n';
  const mista = obj.map((o, i) => { const m = pdf.length; pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; return m; });
  const xref = pdf.length;
  pdf += `xref\n0 ${obj.length + 1}\n0000000000 65535 f \n${mista.map((m) => `${String(m).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${obj.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return btoa(pdf);
}

if (import.meta.main) {
  const faktura = (cislo: string, cena = '1 000,00', dph = '210,00', celkem = '1 210,00') => vyrobPdf([
    [800, [40, 'Dodavatel:'], [330, 'Faktura - danovy doklad c. ' + cislo]], [785, [40, 'Hadice Test s.r.o.'], [330, 'Odberatel:']], [770, [40, 'ICO: 12345679'], [330, 'Wash Technology 1 s.r.o.']],
    [755, [40, 'DIC: CZ12345679'], [330, 'ICO: 17757100']], [740, [40, 'Cislo uctu: 123456789/0100'], [330, 'Variabilni symbol: ' + cislo]],
    [725, [330, 'Datum vystaveni: 05.04.2099']], [710, [330, 'Datum splatnosti: 19.04.2099']],
    [650, [40, 'Oznaceni dodavky'], [300, 'Mnozstvi'], [380, 'Cena'], [450, 'DPH'], [520, 'Celkem']],
    [635, [40, 'Hadice vysokotlaka'], [300, '2 ks'], [380, '500,00'], [430, cena], [470, '21 %'], [490, dph], [540, celkem]],
    [600, [40, 'Celkem k uhrade:'], [540, celkem]]]);
  let v = await volej({ akce: 'test' });
  over('klíč skriptu projde', [v.status, v.ok], [200, true]);
  over('cizí klíč neprojde', (await volej({ akce: 'test' }, `mkv_${'00'.repeat(32)}`)).status, 401);
  over('zaměstnanec faktury nenahraje', (await volej({ soubory: [] }, 'jwt.zam-id')).status, 403);
  v = await volej({ akce: 'nove', ids: ['mail-1', 'mail-2', 'nesmysl !'] });
  over('nové e-maily', v.nove, ['mail-1', 'mail-2']);

  v = await volej({ zprava: { id: 'mail-1', prijato: '2099-04-05T08:00:00Z', od: 'fakturace@hadice.test', predmet: 'Faktura 2099001' }, soubory: [{ nazev: 'Faktura_2099001.pdf', data: faktura('2099001') }] });
  over('faktura z PDF se zapíše', v.vysledky.map((x: any) => [x.stav, x.cislo, x.dodavatel, x.castka]), [['zapsano', '2099001', 'Firma 12345679 s.r.o.', 1210]]);
  const f = db.faktura[0];
  over('údaje faktury', [f.dodavatel, f.vs, f.ucet, f.vystaveno, f.splatnost, f.obdobi, f.zaklad, f.dph, f.celkem, f.stav, f.email_id], ['12345679', '2099001', '123456789/0100', '2099-04-05', '2099-04-19', '2099-04-01', 1000, 210, 1210, 'ok', 'mail-1']);
  over('položka faktury', f.polozky.map((p: any) => [p.nazev, p.mnozstvi, p.jednotka, p.cena_j, p.zaklad]), [['Hadice vysokotlaka', 2, 'ks', 500, 1000]]);
  over('soubor je v úložišti a faktura na něj ukazuje', [ulozeno.length, ulozeno[0] === f.soubor, f.soubor_typ], [1, true, 'application/pdf']);
  over('nový dodavatel je v adresáři se jménem z registru', db.dodavatel.map((d) => [d.klic, d.nazev, d.kategorie, d.ucty]), [['12345679', 'Firma 12345679 s.r.o.', 'nezarazeno', ['123456789/0100']]]);
  over('vyřízený e-mail se podruhé nepošle', (await volej({ akce: 'nove', ids: ['mail-1', 'mail-2'] })).nove, ['mail-2']);

  v = await volej({ zprava: { id: 'mail-3' }, soubory: [{ nazev: 'kopie.pdf', data: faktura('2099001') }] });
  over('stejná faktura podruhé jen doplní, nezaloží druhou', [v.vysledky[0].stav, db.faktura.length], ['doplneno', 1]);
  Object.assign(db.faktura[0], { rucne: true, celkem: 999 });
  await volej({ zprava: { id: 'mail-4' }, soubory: [{ nazev: 'kopie.pdf', data: faktura('2099001') }] });
  over('ručně opravenou fakturu skript nepřepíše', db.faktura[0].celkem, 999);

  v = await volej({ zprava: { id: 'mail-5', predmet: 'Faktura' }, soubory: [{ nazev: 'foto.jpg', data: btoa('\xff\xd8\xff\xe0 obrazek') }] });
  over('fotka bez textu si řekne o přečtení', [v.vysledky[0].stav, (await volej({ akce: 'nove', ids: ['mail-5'] })).nove], ['ocr', ['mail-5']]);
  v = await volej({ zprava: { id: 'mail-5', predmet: 'Faktura', prijato: '2099-05-02T08:00:00Z', od: 'jana@uklid.test' }, soubory: [{ nazev: 'foto.jpg', data: btoa('\xff\xd8\xff\xe0 obrazek'),
    text: 'FAKTURA - DOKLAD č. 209904\nDodavatel:\nJana Uklízečka\nIČO: 12345679\nneplátce DPH\nČíslo účtu: 123456789/0100\nDatum vystavení: 01.05.2099\nDatum splatnosti: 15.05.2099\nVariabilní symbol: 209904\nÚklid | 10 | 200 Kč | 2 000 Kč\nCELKEM K ÚHRADĚ 2 000 Kč' }] });
  const foto = db.faktura[1];
  over('fotka s textem se přečte a čeká na kontrolu', [v.vysledky[0].stav, foto.cislo, foto.celkem, foto.dph, foto.stav, foto.obdobi], ['zapsano', '209904', 2000, 0, 'kontrola', '2099-04-01']);

  const isdoc = `<?xml version="1.0" encoding="utf-8"?><Invoice xmlns="http://isdoc.cz/namespace/2013" version="6.0.1"><DocumentType>1</DocumentType><ID>2099077</ID><IssueDate>2099-06-01</IssueDate><LocalCurrencyCode>CZK</LocalCurrencyCode>
    <AccountingSupplierParty><Party><PartyIdentification><ID>12345679</ID></PartyIdentification><PartyName><Name>Hadice Test s.r.o.</Name></PartyName></Party></AccountingSupplierParty>
    <InvoiceLines><InvoiceLine><InvoicedQuantity unitCode="ks">3</InvoicedQuantity><LineExtensionAmount>300</LineExtensionAmount><LineExtensionAmountTaxInclusive>363</LineExtensionAmountTaxInclusive><LineExtensionTaxAmount>63</LineExtensionTaxAmount><UnitPrice>100</UnitPrice><ClassifiedTaxCategory><Percent>21</Percent></ClassifiedTaxCategory><Item><Description>Tryska &amp; těsnění</Description></Item></InvoiceLine></InvoiceLines>
    <LegalMonetaryTotal><TaxExclusiveAmount>300</TaxExclusiveAmount><TaxInclusiveAmount>363</TaxInclusiveAmount><PayableAmount>363</PayableAmount></LegalMonetaryTotal><PaymentMeans><Payment><Details><PaymentDueDate>2099-06-15</PaymentDueDate><ID>123456789</ID><BankCode>0100</BankCode><VariableSymbol>2099077</VariableSymbol></Details></Payment></PaymentMeans></Invoice>`;
  v = await volej({ zprava: { id: 'mail-6', predmet: 'Faktura 2099077' }, soubory: [{ nazev: 'f.pdf', data: faktura('2099077', '300,00', '63,00', '363,00') }, { nazev: 'f.isdoc', data: btoa(unescape(encodeURIComponent(isdoc))) }] });
  const iso = db.faktura[2];
  over('strojová faktura má přednost, PDF se přidá jako soubor', [v.vysledky.map((x: any) => x.stav), iso.polozky[0].nazev, iso.celkem, iso.soubor_typ], [['zapsano', 'doplneno'], 'Tryska & těsnění', 363, 'application/pdf']);

  v = await volej({ zprava: { id: 'mail-7', predmet: 'Nová faktura č. 2099-0014', od: 'info@sluzba.test', prijato: '2099-07-02T08:00:00Z', odkaz: 'https://sluzba.test/f/1', text: 'Faktura č. 2099-0014\nCelkem k úhradě: 16 010,00 Kč\nDatum splatnosti: 16. 7. 2099' }, soubory: [] });
  const odkaz = db.faktura[3];
  over('faktura jako odkaz v e-mailu čeká na kontrolu', [v.vysledky[0].stav, odkaz.cislo, odkaz.celkem, odkaz.odkaz, odkaz.stav], ['zapsano', '2099-0014', 16010, 'https://sluzba.test/f/1', 'kontrola']);

  db.faktura[0].email_od = 'info@sluzba.test';   // odesílatel, od kterého chodí faktury jediného dodavatele
  await volej({ zprava: { id: 'mail-7b', predmet: 'Faktura 2099-0015', od: 'info@sluzba.test', odkaz: 'https://sluzba.test/f/2', text: 'vystavila jsem fakturu' }, soubory: [] });
  over('odkaz bez částky: dodavatel podle odesílatele, částka chybí', [db.faktura[4].dodavatel, db.faktura[4].cislo, db.faktura[4].chyby], ['12345679', '2099-0015', ['chybí částka']]);
  db.faktura.pop();
  await volej({ akce: 'preskocit', ids: ['mail-90'] });
  over('přeskočený e-mail už není nový', (await volej({ akce: 'nove', ids: ['mail-90', 'mail-91'] })).nove, ['mail-91']);

  v = await volej({ zprava: { id: 'mail-8', predmet: 'Smlouva' }, soubory: [{ nazev: 'smlouva.pdf', data: vyrobPdf([[800, [40, 'Dohoda o provedeni prace uzavrena mezi stranami, ktere se dohodly na nasledujicim zneni teto dohody.']]]) }] });
  over('smlouva není faktura', [v.vysledky[0].stav, db.faktura.length], ['preskoceno', 4]);

  const podminky = vyrobPdf([[800, [40, 'Obchodni podminky. Faktura je splatna do 14 dnu, jinak se uctuje urok z prodleni podle techto podminek.']]]);
  v = await volej({ zprava: { id: 'mail-10', predmet: 'Faktura 2099500' }, soubory: [{ nazev: 'podminky.pdf', data: podminky }, { nazev: 'Faktura.pdf', data: faktura('2099500') }] });
  over('obchodní podmínky vedle faktury se přeskočí', [v.vysledky.map((x: any) => x.stav), db.faktura.length], [['preskoceno', 'zapsano'], 5]);
  v = await volej({ zprava: { id: 'mail-11', predmet: 'Faktura prosinec' }, soubory: [{ nazev: 'foto2.jpg', data: btoa('\xff\xd8\xff\xe0 rozmazane'), text: 'Faktura (na obrázku není text)' }] });
  over('nečitelná fotka faktury se neztratí, čeká na kontrolu', [v.vysledky[0].stav, db.faktura[5].stav, Boolean(db.faktura[5].soubor)], ['zapsano', 'kontrola', true]);
  db.faktura.splice(4);

  const energie = vyrobPdf([
    [801, [28, 'Pronajimatel Test s.r.o.'], [332, 'FAKTURA - DANOVY DOKLAD č. 2099900'.replace('č', 'c')]], [719, [43, 'IC: 12345679']], [591, [43, 'Datum vystaveni:'], [250, '05.08.2099']]]);
  v = await volej({ zprava: { id: 'mail-9', predmet: 'x' }, soubory: [{ nazev: 'energie.pdf', data: energie }], zkouska: true });
  over('zkouška nic nezapíše', [v.vysledky[0].stav, db.faktura.length], ['precteno', 4]);
  console.log(`Funkce faktury: ${ok} v pořádku, ${chyby.length} chyb.`);
  if (chyby.length) { console.log(chyby.join('\n')); Deno.exit(1); }
}
