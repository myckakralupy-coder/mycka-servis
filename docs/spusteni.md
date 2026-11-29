# Spuštění zkušebního provozu

Pořadí kroků. **M** = dělá Michal, **C** = dělá Claude.

## 1. Databáze (Supabase, zdarma, server v EU)
- [ ] **M**: v claude.ai připojit konektor Supabase (přihlásit se nebo založit účet, potvrdit *Authorize*).
- [ ] **C**: založit projekt v EU (Frankfurt), spustit `db/001_schema.sql`, `db/002_data.sql`, `db/003_storage.sql`.
- [ ] **C**: nasadit funkci `supabase/functions/sprava-lidi` (přidání lidí a reset hesla).
- [ ] **C**: v nastavení přihlášení vypnout registrace (účty zakládá jen správce) a nastavit adresu appky.
- [ ] **C**: do `config.js` doplnit adresu projektu a veřejný klíč (publishable / anon – je veřejný z principu, data chrání pravidla v databázi).

## 2. Adresa appky (GitHub Pages, zdarma)
- [ ] **M**: v nastavení claude.ai připojit GitHub (účet na github.com, pokud ještě není).
- [ ] **C**: založit veřejný repozitář, nahrát kód, zapnout GitHub Pages. Adresa zatím `….github.io`, později `servis.myckakralupy.cz`.

## 3. Účet správce
- [ ] **M**: v Supabase → Authentication → Users → *Add user*: vlastní e-mail a heslo, zaškrtnout *Auto Confirm User*. Heslo zná jen Michal.
- [ ] **C**: nastavit mu práva správce (`insert into osoba … role = 'spravce'`).

## 4. Fotky návodů
- [ ] Domluvit později (4 MB, 41 fotek). Do té doby se návody ukážou bez fotek.

## 5. Server webu (kamery naživo, závady a odstávky)
- [ ] Nasadit verzi z artefaktu „Kód serveru mycka-api“ (1.11.2 – obsahuje `/api/kamery` i odstávky). Řeší chat o webu.
- [ ] Propojení se servisní appkou podle [hlaseni-zavad.md](hlaseni-zavad.md).

## 6. Data z Notionu
- [ ] **C**: těsně před rozesláním adresy stáhnout čerstvá data z Notionu, převést (`scripts/import_sql.mjs`) a nahrát.
- [ ] Od toho dne se zapisuje jen do appky, Notion zůstane jen pro čtení.

## 7. Zaměstnanci
- [ ] **M**: v appce Více → Správa → *Přidat člověka* (každý dostane dočasné heslo, při prvním přihlášení si ho změní).
- [ ] **M**: poslat jim adresu appky (na iPhonu: Sdílet → Přidat na plochu).
