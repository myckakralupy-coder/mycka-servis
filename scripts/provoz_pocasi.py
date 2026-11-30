#!/usr/bin/env python3
"""Vliv počasí na provoz myčky → provoz_pocasi.json (koeficienty pro odhad dne v appce).

Spouští ho GitHub Actions s ostatními daty (.github/workflows/data.yml); počítá jen jednou za den, když přibude den.
Bere hodinová měření z otevřených dat ČHMÚ (licence CC BY 4.0):
  • srážky ze stanice Kralupy nad Vltavou (0-203-0-11510), když chybí, tak z Ruzyně,
  • jev (ww), dohlednost a oblačnost ze stanice Praha-Ruzyně (0-20000-0-11518).
Z nich pro každý den rysy počasí jako průměr hodin vážený průběhem provozu (kolik aut v kterou hodinu přijede):
  déšť  – v každé hodině min(1, srážky / 0,5 mm): slabý déšť se počítá poměrnou částí, od 0,5 mm celou hodinou,
  sníh  – stejně jako déšť, jen v hodinách, kdy sněží (ww 68–79, 83–88, nebo sněžilo v minulé hodině 22, 26);
          při stejné síle sníh nikdy neubere víc než déšť,
  mlha  – za sucha 1 − dohlednost / 5 km (pod 5 km dohlednosti),
  jasno – 1 − oblačnost v osminách / 8.
K počtu aut za den (navstevnost.json) se pak přizpůsobí model

    ln(aut) = a + b_volno·(pátek až neděle nebo svátek) + b_dest·déšť + b_dest2·déšť² + b_snih·sníh + b_mlha·mlha + b_jasno·jasno

s výchozími odhady, které data postupně upřesní: déšť ubírá nejvíc a s délkou čím dál víc (déšť² – když prší celý den,
skoro nikdo nepřijede, když půl dne, jezdí se v suchu), sníh jen málo (když sněží, auta celkem jezdí), mlha trochu,
jasno přidává – podle Michala (30. 11.) jen tolik, aby celý jasný den (sucho, bez mlhy) byl +30 % proti běžnému dni
(samotná data by dala kolem +50 %), proto je koeficient jasna dopočítaný z ostatních (JASNY_DEN).
Appka pak počítá odhad dne = úroveň × exp(Σ b·(rys z předpovědi − posun − průměrný rys)). Úroveň je průměr posledních
28 dnů očištěných o počasí. Ověření: každý z posledních dnů se odhadne jen z dnů před ním a porovná se skutečností.
Ke každému dni se uloží i rysy z předpovědi ALADIN (pocasi.json, hodiny „probehle“); posun = o kolik předpověď
v průměru ujíždí proti měření (od 14 dnů), appka o něj rysy z předpovědi opraví.

    python scripts/provoz_pocasi.py            # jen když přibyl den
    python scripts/provoz_pocasi.py --znovu    # spočítat znovu i dnes
"""
import json
import math
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pocasi as P  # noqa: E402  (stahování, výpisy adresářů a tabulky ČHMÚ)

KOREN = Path(__file__).resolve().parent.parent
VYSTUP = KOREN / 'provoz_pocasi.json'
NAVSTEVNOST = KOREN / 'navstevnost.json'
POCASI_JSON = KOREN / 'pocasi.json'
HODINOVA = f'{P.OPENDATA}/meteorology/climate/recent/data/1hour/'   # letošní měsíc po dnech, starší v MM/
CERSTVA = f'{P.OPENDATA}/meteorology/climate/now/data/'             # poslední dny
KRALUPY, RUZYNE = '0-203-0-11510', '0-20000-0-11518'
PRAHA = ZoneInfo('Europe/Prague')
PRVKY = {(KRALUPY, 'SRA1H'): 'srazky', (RUZYNE, 'SRA1H'): 'srazky_r', (RUZYNE, 'WW'): 'ww',
         (RUZYNE, 'VV'): 'vv', (RUZYNE, 'N'): 'n'}

DEST_PLNY_MM = 0.5     # hodina s aspoň 0,5 mm srážek je celá deštivá, slabší déšť poměrnou částí
MLHA_KM = 5            # mlha: za sucha 1 − dohlednost / 5 km
MIN_HODIN = 22         # den počasí se bere, když má aspoň 22 změřených hodin
UROVEN_DNU = 28        # úroveň provozu z posledních čtyř týdnů očištěných o počasí
OVERENI_DNU = 60       # ověření na nejvýš 60 posledních dnech
OVERENI_UCENI = 20     # každý ověřovaný den se odhadne aspoň z 20 dnů před ním
MEZE = (0.05, 1.8)     # počasí a den v týdnu odhadem dne nepohnou pod 5 % (celý den liják) ani nad 1,8násobek
VERZE_RYSU = 2         # při změně definic rysů se uložené dny spočítají znovu (2: sníh podle síly jako déšť)
VERZE_MODELU = 3       # při změně modelu se koeficienty přepočítají hned, ne až s dalším dnem (3: jasný den +30 %)
JASNY_DEN = math.log(1.3)   # celý jasný den (bez deště, sněhu a mlhy) zatím +30 % proti běžnému dni (Michal 30. 11.)
POSUN_DNU = 14         # posun předpovědi proti měření až z 14 dnů
RYSY = ('volno', 'dest', 'dest2', 'snih', 'mlha', 'jasno')   # dest2 = déšť² (počítá se z deště)
POCASI = ('dest', 'snih', 'mlha', 'jasno')
# Výchozí odhad vlivu (ln aut na plnou jednotku rysu) a jeho nejistota. Pátek až neděle a svátky bývá víc aut.
# Celý den liják: déšť + déšť² ≈ −2,5 → asi 8 % běžného dne. Celý den silně sněží: ≈ −0,2 → asi −18 %.
PRIOR = {'volno': (0.15, 0.15), 'dest': (-1.4, 0.5), 'dest2': (-1.0, 0.5), 'snih': (-0.2, 0.15), 'mlha': (-0.6, 0.4),
         'jasno': (0.3, 0.2)}
ZNAMENKO = {'dest': -1, 'dest2': -1, 'snih': -1, 'mlha': -1, 'jasno': 1}
SNIH_WW = set(range(68, 80)) | set(range(83, 89)) | {22, 26}
SVATKY = {'01-01', '05-01', '05-08', '07-05', '07-06', '09-28', '10-28', '11-17', '12-24', '12-25', '12-26'}
DEFINICE = {
    'volno': 'pátek až neděle nebo státní svátek (1), jinak 0',
    'dest': f'průměr hodin min(1, srážky / {DEST_PLNY_MM} mm), hodiny se sněžením 0',
    'dest2': 'déšť na druhou (celodenní déšť ubere víc než dvakrát půldenní)',
    'snih': f'průměr hodin se sněžením min(1, srážky / {DEST_PLNY_MM} mm), jinak 0',
    'mlha': f'průměr hodin bez srážek max(0, 1 − dohlednost / {MLHA_KM} km)',
    'jasno': 'průměr hodin 1 − oblačnost / 8 osmin (předpověď: 1 − oblačnost v %); koeficient dopočítaný tak, '
             'aby celý jasný den bez srážek a mlhy byl +30 % proti běžnému dni',
    'vazeni': 'hodiny váží podle průběhu provozu (navstevnost.json hodiny), hodina měření končící v T patří do hodiny od T − 1 h',
}


# ---------- Kalendář ----------
def velikonoce(rok):
    """Velikonoční neděle (gregoriánský kalendář)."""
    a, (b, c) = rok % 19, divmod(rok, 100)
    d, e = divmod(b, 4)
    g = (b - (b + 8) // 25 + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i, k = divmod(c, 4)
    l = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * l) // 451
    mesic, den = divmod(h + l - 7 * m + 114, 31)
    return date(rok, mesic, den + 1)


def je_svatek(d):
    if d.strftime('%m-%d') in SVATKY:
        return True
    v = velikonoce(d.year)
    return d in (v - timedelta(days=2), v + timedelta(days=1))   # Velký pátek, Velikonoční pondělí


def je_volno(d):
    return d.weekday() >= 4 or je_svatek(d)


# ---------- Měření ČHMÚ ----------
def soubory_pro_dny(dny_utc, vypis=P.odkazy):
    """(adresy, chybí) hodinových souborů obou stanic pro dané dny UTC. Den se bere z denního souboru
    (recent/1hour – letošní měsíc, now – poslední dny), jinak z měsíčního recent/1hour/MM/."""
    koren, cerstve, mesicni = set(vypis(HODINOVA) or []), set(vypis(CERSTVA) or []), {}
    adresy, chybi = [], []
    for d in sorted(set(dny_utc)):
        for wsi in (KRALUPY, RUZYNE):
            jmeno = f'1h-{wsi}-{d:%Y%m%d}.json'
            adresa = next((u for u in (HODINOVA + jmeno, CERSTVA + jmeno) if u in koren or u in cerstve), None)
            if not adresa:
                mm = f'{d:%m}/'
                if mm not in mesicni:
                    mesicni[mm] = set(vypis(HODINOVA + mm) or [])
                u = f'{HODINOVA}{mm}1h-{wsi}-{d:%Y%m}.json'
                adresa = u if u in mesicni[mm] else None
            if adresa:
                adresy.append(adresa)
            else:
                chybi.append((wsi, d.isoformat()))
    return list(dict.fromkeys(adresy)), chybi


def pridej_mereni(radky, mereni):
    """Řádky tabulky ČHMÚ (STATION, ELEMENT, DT, VAL) do {čas UTC: {klíč: hodnota}}."""
    for r in radky:
        klic = PRVKY.get((str(P.sloupec(r, 'STATION') or '').strip(), str(P.sloupec(r, 'ELEMENT') or '').strip().upper()))
        if not klic:
            continue
        try:
            hodnota = float(P.sloupec(r, 'VAL', 'VALUE'))
            cas = P.z_iso(P.sloupec(r, 'DT', 'DATE'))
        except (TypeError, ValueError):
            continue
        if cas and math.isfinite(hodnota):
            mereni.setdefault(cas, {})[klic] = hodnota
    return mereni


def rysy_hodiny(m):
    """Rysy počasí jedné hodiny z měření {'srazky', 'srazky_r', 'ww', 'vv' (km), 'n' (osminy)}; None = neměřeno."""
    ww = m.get('ww')
    snih = ww is not None and int(ww) in SNIH_WW
    mm = m.get('srazky') if m.get('srazky') is not None else m.get('srazky_r')
    pada = snih or any((x or 0) >= 0.1 for x in (m.get('srazky'), m.get('srazky_r'))) or (ww is not None and 50 <= ww <= 99)
    sila = None if mm is None else min(1.0, max(0.0, mm) / DEST_PLNY_MM)
    return {
        'dest': None if sila is None else 0.0 if snih else sila,
        'snih': None if sila is None else sila if snih else 0.0,
        'mlha': None if m.get('vv') is None else 0.0 if pada else max(0.0, 1 - m['vv'] / MLHA_KM),
        'jasno': None if m.get('n') is None else 1 - min(8.0, max(0.0, m['n'])) / 8,
    }


def rysy_dnu(mereni, profil):
    """{den: {den, hodin, dest, snih, mlha, jasno}} – průměry hodin pražského dne vážené průběhem provozu."""
    vahy, soucty = vahy_profilu(profil), {}
    for cas, m in mereni.items():
        mistni = (cas - timedelta(hours=1)).astimezone(PRAHA)
        r = rysy_hodiny(m)
        s = soucty.setdefault(mistni.date().isoformat(), {'hodin': 0, **{k: [0.0, 0.0] for k in POCASI}})
        if all(r[k] is not None for k in POCASI):
            s['hodin'] += 1
        for k in POCASI:
            if r[k] is not None:
                s[k][0] += vahy[mistni.hour] * r[k]
                s[k][1] += vahy[mistni.hour]
    return {den: {'den': den, 'hodin': s['hodin'], **{k: round(s[k][0] / s[k][1], 4) if s[k][1] else None for k in POCASI}}
            for den, s in soucty.items()}


def vahy_profilu(profil):
    vahy = [max(0.0, float(x or 0)) for x in profil] if isinstance(profil, list) and len(profil) == 24 else [1.0] * 24
    return vahy if sum(vahy) else [1.0] * 24


def rysy_hodiny_predpovedi(h):
    """Rysy jedné hodiny předpovědi (pocasi.json) – stejně jako appka (js/logika.js rysyHodiny)."""
    def cislo(x):
        try:
            x = float(x)
            return x if math.isfinite(x) else None
        except (TypeError, ValueError):
            return None
    srazky, snih, vid, mraky = (cislo(h.get(k)) for k in ('srazky', 'snih', 'vid', 'mraky'))
    pada = (srazky or 0) >= 0.1
    snezi = pada and (snih or 0) >= 0.5 * srazky
    sila = None if srazky is None else min(1.0, max(0.0, srazky) / DEST_PLNY_MM)
    return {
        'dest': None if sila is None else 0.0 if snezi else sila,
        'snih': None if sila is None else sila if snezi else 0.0,
        'mlha': 0.0 if pada else None if vid is None else max(0.0, 1 - vid / 1000 / MLHA_KM),
        'jasno': None if mraky is None else 1 - min(100.0, max(0.0, mraky)) / 100,
    }


def rysy_predpovedi_dnu(pocasi, profil):
    """{den: {hodin, dest, snih, mlha, jasno}} z hodin předpovědi (probehle + hodiny), vážené průběhem provozu."""
    vahy, soucty, videno = vahy_profilu(profil), {}, set()
    for h in ((pocasi or {}).get('probehle') or []) + ((pocasi or {}).get('hodiny') or []):
        cas = P.z_iso(h.get('cas')) if isinstance(h, dict) else None
        if not cas or cas in videno:
            continue
        videno.add(cas)
        mistni = (cas - timedelta(hours=1)).astimezone(PRAHA)
        r = rysy_hodiny_predpovedi(h)
        s = soucty.setdefault(mistni.date().isoformat(), {'hodin': 0, **{k: [0.0, 0.0] for k in POCASI}})
        s['hodin'] += 1
        for k in POCASI:
            if r[k] is not None:
                s[k][0] += vahy[mistni.hour] * r[k]
                s[k][1] += vahy[mistni.hour]
    return {den: {'hodin': s['hodin'], **{k: round(s[k][0] / s[k][1], 4) if s[k][1] else None for k in POCASI}}
            for den, s in soucty.items()}


def posun_predpovedi(dny):
    """O kolik rysy z předpovědi v průměru ujíždí proti měření (stejné dny), až od 14 dnů; jinak None."""
    vysledek = {}
    for k in POCASI:
        rozdily = [d['predpoved'][k] - d[k] for d in dny if not d.get('neuplny') and d.get(k) is not None
                   and (d.get('predpoved') or {}).get(k) is not None]
        if len(rozdily) >= POSUN_DNU:
            vysledek[k] = round(sum(rozdily) / len(rozdily), 4)
    return vysledek or None


def stahni_rysy(dny, profil, vypis=P.odkazy, cti=P.stahni):
    """Rysy počasí pro pražské dny (seznam date) z hodinových souborů ČHMÚ. Vrací ({den: rysy}, chybějící soubory)."""
    dny_utc = {d + timedelta(days=k) for d in dny for k in (-1, 0, 1)}
    adresy, chybi = soubory_pro_dny(dny_utc, vypis)
    mereni = {}
    for u in adresy:
        try:
            pridej_mereni(P.tabulka(json.loads(cti(u, timeout=120))), mereni)
        except Exception as e:  # jeden vadný soubor nezastaví ostatní dny
            chybi.append((u.rsplit('/', 1)[-1], str(e)[:80]))
    vse = rysy_dnu(mereni, profil)
    return {d.isoformat(): vse[d.isoformat()] for d in dny if d.isoformat() in vse}, chybi


# ---------- Model ----------
def resit(M, v):
    """Řešení soustavy M·x = v (Gaussova eliminace s výběrem hlavního prvku), pro pár neznámých stačí."""
    n = len(v)
    a = [list(map(float, M[i])) + [float(v[i])] for i in range(n)]
    for s in range(n):
        p = max(range(s, n), key=lambda i: abs(a[i][s]))
        if abs(a[p][s]) < 1e-12:
            raise ValueError('soustava nemá řešení')
        a[s], a[p] = a[p], a[s]
        for i in range(n):
            if i != s and a[i][s]:
                f = a[i][s] / a[s][s]
                a[i] = [x - f * y for x, y in zip(a[i], a[s])]
    return [a[i][n] / a[i][i] for i in range(n)]


def vychozi_koef():
    return {k: v[0] for k, v in PRIOR.items()}


def jasno_pro_den(koef, stred, jasny_den=JASNY_DEN):
    """Koeficient jasna, se kterým je celý jasný den bez deště, sněhu a mlhy přesně `jasny_den` (ln) nad běžným dnem."""
    sucho = sum(koef[k] * (0.0 - stred[k]) for k in ('dest', 'dest2', 'snih', 'mlha'))
    return max(0.0, (jasny_den - sucho) / max(1e-6, 1.0 - stred['jasno']))


def kalibruj(dny, prior=PRIOR, jasny_den=JASNY_DEN):
    """Bayesovská regrese ln(aut) na rysy (střed = průměr rysů v datech) s výchozími odhady a hlídanými znaménky:
    déšť, sníh a mlha nesmí auta přidávat, jasno ubírat a sníh neubere víc než déšť (oba rysy jsou na stejné stupnici).
    Jasno se neučí, dopočítá se tak, aby celý jasný den byl `jasny_den` nad běžným (None = učit z dat).
    dny: [{aut, volno, dest, snih, mlha, jasno}] → {koef, stred, sigma}."""
    n = len(dny)
    stred = {k: sum(d[k] for d in dny) / n if n else 0.0 for k in RYSY}
    koef = {k: prior[k][0] for k in RYSY}
    if n < 8:
        if jasny_den is not None:
            koef['jasno'] = jasno_pro_den(koef, stred, jasny_den)
        return {'koef': koef, 'stred': stred, 'sigma': None}
    y = [math.log(max(1, d['aut'])) for d in dny]
    radky = [[1.0] + [d[k] - stred[k] for k in RYSY] for d in dny]
    s2, pevne, b = 0.03, {}, None
    for _ in range(5):
        pevne = {}
        if jasny_den is not None:
            pevne['jasno'] = jasno_pro_den(b or koef, stred, jasny_den)
        for _ in range(3 * len(RYSY)):
            volne = [0] + [j for j, k in enumerate(RYSY, 1) if k not in pevne]
            M = [[0.0] * len(volne) for _ in volne]
            v = [0.0] * len(volne)
            for r, yy in zip(radky, y):
                zbytek = yy - sum(pevne[k] * r[j] for j, k in enumerate(RYSY, 1) if k in pevne)
                for a, ja in enumerate(volne):
                    v[a] += r[ja] * zbytek
                    for c, jc in enumerate(volne):
                        M[a][c] += r[ja] * r[jc]
            for a, ja in enumerate(volne):
                if ja:
                    stredni, sd = prior[RYSY[ja - 1]]
                    M[a][a] += s2 / sd ** 2
                    v[a] += s2 / sd ** 2 * stredni
            x = dict(zip(volne, resit(M, v)))
            b = {k: pevne.get(k, x.get(j)) for j, k in enumerate(RYSY, 1)}
            spatne = [k for k, z in ZNAMENKO.items() if k not in pevne and b[k] * z < 0]
            if not spatne and 'snih' not in pevne and b['snih'] < b['dest']:
                spatne = ['snih']
            if not spatne:
                break
            for k in spatne:
                pevne[k] = b['dest'] if k == 'snih' and b['snih'] * ZNAMENKO['snih'] >= 0 else 0.0
        a0 = x[0]
        b['snih'] = max(b['snih'], b['dest'])   # sníh pevně nastavený podle dřívějšího deště
        rss = sum((yy - a0 - sum(b[k] * r[j] for j, k in enumerate(RYSY, 1))) ** 2 for r, yy in zip(radky, y))
        s2 = max(0.004, rss / max(1, n - 1 - len(RYSY)))
    if jasny_den is not None:
        b['jasno'] = jasno_pro_den(b, stred, jasny_den)   # přesně na cíl i s posledními koeficienty
    return {'koef': b, 'stred': stred, 'sigma': math.sqrt(s2)}


def faktor(model, d, meze=MEZE):
    f = math.exp(sum(model['koef'][k] * (d[k] - model['stred'][k]) for k in RYSY))
    return min(meze[1], max(meze[0], f)) if meze else f


def uroven(model, dny):
    """Kolik aut má běžný den (průměrné počasí i den v týdnu) – z posledních dnů očištěných o počasí."""
    posledni = dny[-UROVEN_DNU:]
    jmenovatel = sum(faktor(model, d, None) for d in posledni)
    return sum(d['aut'] for d in posledni) / jmenovatel if jmenovatel else None


def overeni(dny):
    """Odhad každého z posledních dnů jen z dnů před ním: průměrná chyba s počasím a bez něj (průměr 28 dnů)."""
    zacatek = max(OVERENI_UCENI, len(dny) - OVERENI_DNU)
    s, bez = [], []
    for i in range(zacatek, len(dny)):
        uceni, d = dny[:i], dny[i]
        model = kalibruj(uceni)
        zaklad = uroven(model, uceni)
        if not zaklad:
            continue
        posledni = uceni[-UROVEN_DNU:]
        s.append(abs(zaklad * faktor(model, d) - d['aut']))
        bez.append(abs(sum(x['aut'] for x in posledni) / len(posledni) - d['aut']))
    if not s:
        return None
    return {'dnu': len(s), 'od': dny[zacatek]['den'], 'do': dny[-1]['den'],
            'chyba_s': round(sum(s) / len(s), 1), 'chyba_bez': round(sum(bez) / len(bez), 1)}


def platny_den(d):
    return d.get('aut') is not None and (bool(d.get('cely')) or (d.get('hodin') or 0) >= 20)


def spoj(navstevnost, pocasi_dnu):
    """Dny s auty i počasím, seřazené: [{den, aut, volno, dest, dest2, snih, mlha, jasno}]."""
    vysledek = []
    for d in sorted((navstevnost or {}).get('dny') or [], key=lambda x: x.get('den') or ''):
        r = pocasi_dnu.get(d.get('den'))
        if not platny_den(d) or not r or r.get('neuplny') or any(r.get(k) is None for k in POCASI):
            continue
        x = {'den': d['den'], 'aut': int(d['aut']), 'volno': 1.0 if je_volno(date.fromisoformat(d['den'])) else 0.0,
             **{k: float(r[k]) for k in POCASI}}
        x['dest2'] = x['dest'] ** 2
        vysledek.append(x)
    return vysledek


# ---------- Hlavní běh ----------
def spocitej(ted, minule, navstevnost, vypis=P.odkazy, cti=P.stahni, znovu=False, pocasi=None):
    """Nový obsah provoz_pocasi.json, nebo None, když dnes už spočítaný je a nový den nepřibyl."""
    dnes = ted.astimezone(PRAHA).date()
    stejne_rysy = (minule or {}).get('verze_rysu') == VERZE_RYSU
    ulozene = {d['den']: d for d in (minule or {}).get('dny') or [] if d.get('den')} if stejne_rysy else {}
    chybi = sorted({date.fromisoformat(d['den']) for d in (navstevnost or {}).get('dny') or []
                    if platny_den(d) and d['den'] not in ulozene and (dnes - timedelta(days=360)).isoformat() <= d['den'] < dnes.isoformat()})
    spocitano = str((minule or {}).get('spocitano') or '')
    if not chybi and spocitano == dnes.isoformat() and (minule or {}).get('verze_modelu') == VERZE_MODELU and not znovu:
        return None
    chyby = []
    if chybi:
        try:
            nove, nenalezeno = stahni_rysy(chybi, (navstevnost or {}).get('hodiny'), vypis, cti)
            z_predpovedi = rysy_predpovedi_dnu(pocasi, (navstevnost or {}).get('hodiny'))
            for d in chybi:
                r = nove.get(d.isoformat())
                if r and r['hodin'] >= MIN_HODIN:
                    p = z_predpovedi.get(r['den'])
                    if p and p['hodin'] >= 20 and all(p[k] is not None for k in ('dest', 'snih', 'jasno')):
                        r = {**r, 'predpoved': p}
                    ulozene[r['den']] = r
                elif (dnes - d).days > 3:   # starší den bez dat ČHMÚ už se znovu nezkouší
                    ulozene[d.isoformat()] = {**(r or {'den': d.isoformat(), 'hodin': 0}), 'neuplny': True}
            if nenalezeno:
                chyby.append(f'chybí data ČHMÚ: {len(nenalezeno)} souborů (např. {nenalezeno[0]})')
        except Exception as e:
            chyby.append(f'měření ČHMÚ: {e}')
    dny = spoj(navstevnost, ulozene)
    model = kalibruj(dny)
    zaklad = uroven(model, dny) if dny else None
    if not zaklad:
        zaklad = (navstevnost or {}).get('na_den')
    return {
        'verze': 1, 'verze_rysu': VERZE_RYSU, 'verze_modelu': VERZE_MODELU, 'vytvoreno': P.iso(ted), 'spocitano': dnes.isoformat(),
        'zdroj': 'ČHMÚ (CC BY 4.0) a MyckaCam', 'stanice': {'srazky': f'Kralupy nad Vltavou {KRALUPY}', 'jev': f'Praha-Ruzyně {RUZYNE}'},
        'model': 'odhad dne = uroven × exp(Σ koef·(rys − stred)), omezeno mezemi',
        'koef': {k: round(v, 3) for k, v in model['koef'].items()},
        'stred': {k: round(v, 4) for k, v in model['stred'].items()},
        'uroven': round(zaklad, 1) if zaklad else None, 'uroven_dnu': min(UROVEN_DNU, len(dny)),
        'sigma': round(model['sigma'], 3) if model['sigma'] else None, 'dnu': len(dny),
        'meze': list(MEZE), 'dest_plny_mm': DEST_PLNY_MM, 'mlha_km': MLHA_KM,
        'posun_predpovedi': posun_predpovedi(list(ulozene.values())),
        'overeni': overeni(dny), 'definice': DEFINICE, 'chyby': chyby,
        'dny': sorted(ulozene.values(), key=lambda d: d['den'])[-400:],
    }


def main(argv):
    ted = datetime.now(timezone.utc)
    try:
        minule = json.loads(VYSTUP.read_text(encoding='utf-8'))
    except Exception:
        minule = {}
    navstevnost = json.loads(NAVSTEVNOST.read_text(encoding='utf-8'))
    try:
        pocasi = json.loads(POCASI_JSON.read_text(encoding='utf-8'))
    except Exception:
        pocasi = None
    vysledek = spocitej(ted, minule, navstevnost, znovu='--znovu' in argv, pocasi=pocasi)
    if vysledek is None:
        print('provoz_pocasi.json: dnes už spočítané, nový den nepřibyl')
        return
    bez_casu = lambda x: {k: v for k, v in (x or {}).items() if k != 'vytvoreno'}  # noqa: E731
    if bez_casu(vysledek) == bez_casu(minule):
        print('provoz_pocasi.json: beze změny')
        return
    VYSTUP.write_text(json.dumps(vysledek, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    k, o = vysledek['koef'], vysledek['overeni'] or {}
    print(f'provoz_pocasi.json: {vysledek["dnu"]} dnů, úroveň {vysledek["uroven"]} aut/den; '
          f'déšť {k["dest"]:+.2f} a déšť² {k["dest2"]:+.2f}, sníh {k["snih"]:+.2f}, mlha {k["mlha"]:+.2f}, jasno {k["jasno"]:+.2f}, pá–ne a svátky {k["volno"]:+.2f}; '
          f'ověření {o.get("dnu", 0)} dnů: chyba {o.get("chyba_s")} aut (bez počasí {o.get("chyba_bez")})')
    for c in vysledek['chyby']:
        print(f'POZOR {c}', file=sys.stderr)


if __name__ == '__main__':
    main(sys.argv[1:])
