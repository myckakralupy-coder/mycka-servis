// Zimní položky Denní rutiny (podlahové topení, posyp): ukážou se, když má během příštích 24 hodin mrznout
// (Michal 30. 11.). Rozhoduje předpověď ČHMÚ (pocasi.json) a teplota z kamer, správce může přepnout na Vždy / Nikdy.
import { zimaVRutine, zimaUzDnes, pocasiZKamer, formatTeplota, formatTeplotaPresne, formatCas, dnesISO, pridejDny } from './logika.js';

const CEKAT_MS = 2500;       // déle na počasí rutina nečeká
const PLATI_MS = 10 * 60000; // rozhodnutí se pamatuje 10 minut, ať se počasí nestahuje u každé obrazovky
let pamet = null;
let probiha = null;

const sLimitem = (slib) => Promise.race([
  Promise.resolve().then(slib).catch(() => null),
  new Promise((hotovo) => setTimeout(() => hotovo(null), CEKAT_MS)),
]);

/** Rozhodnutí podle počasí (bez ohledu na to, co už dnes v rutině bylo). Nikdy nevyhodí chybu. */
export function zimaPodlePocasi(ctx) {
  const rezim = ctx.zaklad.nastaveni.zimni_rutina || 'auto';
  if (rezim !== 'auto') return Promise.resolve(zimaVRutine({ rezim }));
  if (pamet && Date.now() - pamet.kdy < PLATI_MS) return Promise.resolve(pamet.vysledek);
  if (!probiha) {
    probiha = Promise.all([sLimitem(() => ctx.data.pocasi()), sLimitem(() => ctx.data.provoz?.())])
      .then(([predpoved, provoz]) => {
        const vysledek = zimaVRutine({ rezim, predpoved, kamery: pocasiZKamer(provoz?.pocasi) });
        if (predpoved || provoz) pamet = { kdy: Date.now(), vysledek };
        return vysledek;
      })
      .catch(() => zimaVRutine({ rezim }))
      .finally(() => { probiha = null; });
  }
  return probiha;
}

/**
 * Patří dnes do rutiny zimní položky? Když už dnes v rutině byly (nebo je někdo odklikl), zůstanou do konce dne,
 * i kdyby se předpověď mezitím změnila – jinak by se rutina během dne přepočítávala.
 */
export async function zimaDnes(ctx, { denZaznam = null, zapisy = [] } = {}) {
  const rezim = ctx.zaklad.nastaveni.zimni_rutina || 'auto';
  const podlePocasi = await zimaPodlePocasi(ctx);
  if (!podlePocasi.zima && rezim === 'auto' && zimaUzDnes({ polozky: ctx.zaklad.rutina, denZaznam, zapisy })) {
    return { zima: true, duvod: 'uz_dnes' };
  }
  return podlePocasi;
}

const kdy = (ts) => {
  const den = dnesISO(new Date(ts));
  const dnes = dnesISO();
  return den === dnes ? `v ${formatCas(ts)}` : den === pridejDny(dnes, 1) ? `zítra v ${formatCas(ts)}` : formatCas(ts);
};

/** Proč jsou v rutině zimní položky – krátká věta do pruhu nad rutinou (null = nic neukazovat). */
export function popisZimy(z) {
  if (!z?.zima) return null;
  if (z.duvod === 'namereno') {
    return `Naměřeno ${formatTeplotaPresne(z.teplota)} (stanice ČHMÚ ${z.stanice}). Proto jsou v rutině zimní položky ❄️.`;
  }
  if (z.duvod === 'kamery') return `Podle počasí teď mrzne (${formatTeplota(z.teplota)}). Proto jsou v rutině zimní položky ❄️.`;
  if (z.duvod === 'predpoved') {
    return `Do 24 hodin má mrznout${z.min ? `, nejníž ${formatTeplota(z.min.t)} ${kdy(z.min.cas)}` : ''}. Proto jsou v rutině zimní položky ❄️.`;
  }
  if (z.duvod === 'bez_dat') return 'Předpověď počasí teď appka nemá, proto jsou zimní položky ❄️ v rutině pro jistotu.';
  if (z.duvod === 'uz_dnes') return 'Zimní položky ❄️ už dnes v rutině byly, zůstávají do konce dne.';
  return null;
}
