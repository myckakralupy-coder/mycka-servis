// ⏰ Odklady jen v tomhle telefonu (Michal 7. 12. 2026: „Dej všude Odložit, ale chtělo by to víc možností odkladu“):
// tam, kde odklad nejde do databáze – připomínka ze zápisníku od někoho jiného, připomínka při příchodu, posyp a sníh
// bez výzvy. Každý člověk má svoje (klíč podle id), drží se nejvýš den.
import { pridejOdklad, platnyOdklad, splatneOdklady, uklidOdklady } from './logika.js';

const klic = (kdo) => `mycka.odklady.${kdo || 'nikdo'}`;
const nacti = (kdo) => { try { return JSON.parse(localStorage.getItem(klic(kdo))) || {}; } catch { return {}; } };
const uloz = (kdo, m) => { try { localStorage.setItem(klic(kdo), JSON.stringify(m)); } catch { /* bez úložiště */ } };

/** Odložit `co` o `minut`; vrací, do kdy (ms). */
export function odloz(kdo, co, minut) {
  const m = pridejOdklad(nacti(kdo), co, minut);
  uloz(kdo, m);
  return m[co];
}
/** Do kdy je `co` odložené (ms), nebo null. */
export const odlozeno = (kdo, co) => platnyOdklad(nacti(kdo), co);
/** Co s předponou se má teď připomenout (čas odkladu právě vypršel). */
export const splatne = (kdo, predpona) => splatneOdklady(nacti(kdo), predpona);
/** Zrušit odklad (připomnělo se, nebo je hotovo). */
export function zrusOdklad(kdo, co) {
  const m = uklidOdklady(nacti(kdo));
  delete m[co];
  uloz(kdo, m);
}
