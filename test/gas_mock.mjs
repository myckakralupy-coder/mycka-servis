// Napodobenina služeb Google Apps Script pro testy skriptu zálohy (google/zaloha.gs.txt) bez Googlu: Disk (složky,
// soubory, koš – výčty jako na Disku vrací i věci v koši), vlastnosti skriptu, zámek, Utilities (base64 a SHA-256
// jako bajty se znaménkem jako v Javě, formátování data), e-mail a spouštěče. nactiSkript(kod) vrátí funkce skriptu.
import { createHash, randomUUID } from 'node:crypto';

const naZnamenko = (buf) => Array.from(buf, (x) => (x > 127 ? x - 256 : x));
const naBajty = (pole) => Buffer.from(Array.from(pole, (x) => (x + 256) % 256));

export function napodobGoogle({ ted = () => Date.now() } = {}) {
  let cislo = 0;
  const veci = new Map();
  const vycet = (pole) => {
    let i = 0;
    return { hasNext: () => i < pole.length, next: () => pole[i++] };
  };
  const blob = (bajty, typ, jmeno) => ({
    bajty: naBajty(bajty), typ, jmeno,
    getBytes() { return naZnamenko(this.bajty); },
    getDataAsString() { return this.bajty.toString('utf8'); },
    getName() { return this.jmeno; },
    getContentType() { return this.typ; },
  });
  class Soubor {
    constructor(rodic, jmeno, bajty, typ) {
      Object.assign(this, { id: `soubor-${++cislo}`, rodic, jmeno, bajty, typ, popis: '', kos: false, vytvoren: new Date(ted() + cislo) });
      veci.set(this.id, this);
    }
    getId() { return this.id; }
    getName() { return this.jmeno; }
    getSize() { return this.bajty.length; }
    getDescription() { return this.popis || null; }
    setDescription(t) { this.popis = String(t); return this; }
    isTrashed() { return this.kos; }
    setTrashed(k) { this.kos = Boolean(k); return this; }
    getDateCreated() { return this.vytvoren; }
    getUrl() { return `https://drive.google.com/file/d/${this.id}`; }
    getBlob() { return blob(naZnamenko(this.bajty), this.typ, this.jmeno); }
    setContent(text) { this.bajty = Buffer.from(String(text), 'utf8'); return this; }
  }
  class Slozka {
    constructor(rodic, jmeno) {
      Object.assign(this, { id: `slozka-${++cislo}`, rodic, jmeno, kos: false });
      veci.set(this.id, this);
    }
    deti(trida) { return [...veci.values()].filter((x) => x instanceof trida && x.rodic === this); }
    getId() { return this.id; }
    getName() { return this.jmeno; }
    getUrl() { return `https://drive.google.com/drive/folders/${this.id}`; }
    isTrashed() { return this.kos; }
    setTrashed(k) { this.kos = Boolean(k); return this; }
    getFiles() { return vycet(this.deti(Soubor)); }
    getFolders() { return vycet(this.deti(Slozka)); }
    getFilesByName(n) { return vycet(this.deti(Soubor).filter((x) => x.jmeno === n)); }
    getFoldersByName(n) { return vycet(this.deti(Slozka).filter((x) => x.jmeno === n)); }
    createFolder(n) { return new Slozka(this, n); }
    createFile(a, obsah, typ) {
      if (typeof a === 'string') return new Soubor(this, a, Buffer.from(String(obsah), 'utf8'), typ || 'text/plain');
      return new Soubor(this, a.jmeno, Buffer.from(a.bajty), a.typ);
    }
  }
  const koren = new Slozka(null, 'Můj disk');
  const vlastnosti = new Map();
  const maily = [];
  const DriveApp = {
    getFolderById(id) { const x = veci.get(id); if (!(x instanceof Slozka)) throw new Error('Složka nenalezena'); return x; },
    getFileById(id) { const x = veci.get(id); if (!(x instanceof Soubor)) throw new Error('Soubor nenalezen'); return x; },
    getFoldersByName(n) { return vycet([...veci.values()].filter((x) => x instanceof Slozka && x.jmeno === n)); },
    createFolder(n) { return koren.createFolder(n); },
  };
  const formatDate = (d, tz, vzor) => {
    const c = {};
    for (const p of new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d)) c[p.type] = p.value;
    if (vzor === 'yyyy-MM-dd') return `${c.year}-${c.month.padStart(2, '0')}-${c.day.padStart(2, '0')}`;
    if (vzor === 'd. M. yyyy H:mm') return `${Number(c.day)}. ${Number(c.month)}. ${c.year} ${Number(c.hour)}:${c.minute}`;
    throw new Error(`formát ${vzor} napodobenina neumí`);
  };
  const sluzby = {
    DriveApp,
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (vlastnosti.has(k) ? vlastnosti.get(k) : null),
        setProperty: (k, v) => { vlastnosti.set(k, String(v)); },
        setProperties: (o) => { for (const [k, v] of Object.entries(o)) vlastnosti.set(k, String(v)); },
        deleteProperty: (k) => { vlastnosti.delete(k); },
      }),
    },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (text) => ({ text, setMimeType() { return this; }, getContent() { return this.text; } }),
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      base64Decode: (t) => naZnamenko(Buffer.from(String(t), 'base64')),
      computeDigest: (alg, bajty) => naZnamenko(createHash(alg).update(naBajty(bajty)).digest()),
      newBlob: (bajty, typ, jmeno) => blob(bajty, typ, jmeno),
      getUuid: () => randomUUID(),
      formatDate,
    },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'myckakralupy@gmail.com' }) },
    MailApp: { sendEmail: (komu, predmet, text) => { maily.push({ komu, predmet, text }); } },
    ScriptApp: {
      getProjectTriggers: () => [],
      deleteTrigger: () => {},
      newTrigger: () => ({ timeBased: () => ({ everyHours: () => ({ create: () => ({}) }) }) }),
    },
  };
  return { sluzby, koren, veci, vlastnosti, maily, Soubor, Slozka };
}

/** Pustí kód skriptu nad napodobeninou; vrátí jeho funkce a pomocníky na čtení Disku. */
export function nactiSkript(kod, moznosti = {}) {
  const g = napodobGoogle(moznosti);
  const jmena = Object.keys(g.sluzby);
  const fce = new Function(...jmena, `${kod}\nreturn { doPost, doGet, hlidej, odpojit };`)(...jmena.map((k) => g.sluzby[k]));
  const posli = (telo) => JSON.parse(fce.doPost({ postData: { contents: JSON.stringify(telo) } }).getContent());
  const slozka = (...cesta) => {
    let s = null;
    for (const jmeno of cesta) {
      s = [...g.veci.values()].find((x) => x instanceof g.Slozka && x.jmeno === jmeno && !x.kos && (s ? x.rodic === s : true));
      if (!s) return null;
    }
    return s;
  };
  const soubory = (s) => (s ? [...g.veci.values()].filter((x) => x instanceof g.Soubor && x.rodic === s) : []);
  return { ...fce, posli, g, slozka, soubory };
}
