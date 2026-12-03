#!/usr/bin/env python3
"""Počasí pro myčku (U Dýhárny 1162, Kralupy nad Vltavou) z otevřených dat ČHMÚ → pocasi.json.

Spouští ho GitHub Actions každou hodinu (.github/workflows/data.yml). Bere jen opendata.chmi.cz (licence CC BY 4.0):
  • model ALADIN po hodinách v nejbližším bodě sítě: teplota 2 m, srážky, sníh, oblačnost, vítr a nárazy,
    a když ji běh má, dohlednost v mlze (pro odhad provozu). Přednostně oblast CZ 1 km, když ji nenajde, tak
    Lambert 2,3 km. Nový běh modelu je 4× denně (00, 06, 12, 18 UTC); mezi běhy se hodiny převezmou z minulého
    pocasi.json. Hodiny od včerejší půlnoci, které už proběhly, zůstanou v „probehle“ (appka podle nich čistí tempo
    provozu, scripts/provoz_pocasi.py z nich porovná předpověď s měřením).
  • výstrahy ČHMÚ (CAP) platné pro Kralupsko (ORP Kralupy nad Vltavou nebo celý Středočeský kraj),
  • naměřená teplota z nejbližší automatické stanice (10minutová data, ČHMÚ je zveřejňuje jednou za hodinu).
Každá část je samostatná: když jedna selže, ostatní se zapíšou, z minula zůstane, co šlo, a chyba je v poli „chyby“.

    python scripts/pocasi.py
"""
import bz2
import json
import math
import re
import sys
import tempfile
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urljoin
from zoneinfo import ZoneInfo

MISTO = {'nazev': 'U Dýhárny 1162, Kralupy nad Vltavou', 'lat': 50.2416, 'lon': 14.3293}
KOREN = Path(__file__).resolve().parent.parent
VYSTUP = KOREN / 'pocasi.json'
UA = 'mycka-servis (https://github.com/myckakralupy-coder/mycka-servis)'
OPENDATA = 'https://opendata.chmi.cz'
ALADIN = f'{OPENDATA}/meteorology/weather/nwp_aladin/'
OBLASTI = [('CZ_1km', 'ALADIN CZ 1 km'), ('Lambert_2.3km', 'ALADIN 2,3 km')]
# Veličiny ALADINu (názvy souborů ČHMÚ). Srážky a sníh jsou součty od začátku běhu v kg/m² (= mm vody).
VELICINY = {
    't': 'CLSTEMPERATURE',          # teplota 2 m, K
    'srazky': 'SURFPREC_TOTAL',     # srážky celkem, kg/m² od začátku běhu
    'snih': 'SURFSNOWFALL',         # sníh, kg/m² od začátku běhu
    'mraky': 'SURFNEBUL_TOTALE',    # oblačnost celkem, 0–1
    'vitr': 'CLSWIND_SPEED',        # vítr 10 m, m/s
    'naraz_u': 'CLSU_RAF_MOD_XFU',  # náraz větru, složka u, m/s
    'naraz_v': 'CLSV_RAF_MOD_XFU',  # náraz větru, složka v, m/s
}
# Nepovinné veličiny: když je běh nemá, předpověď se zapíše bez nich.
NEPOVINNE = {
    'vid': 'CLS_VISICLD',           # dohlednost v oblačnosti a mlze, m
}
HODIN_DOPREDU = 48
PRAHA = ZoneInfo('Europe/Prague')
STANICE_NOW = f'{OPENDATA}/meteorology/climate/now/'
STANICE_MAX_KM = 40
STANICE_MAX_STARI_MIN = 150
VYSTRAHY = f'{OPENDATA}/meteorology/weather/alerts/'
CAP = '{urn:oasis:names:tc:emergency:cap:1.2}'


# ---------- Stahování ----------
def stahni(url, timeout=60, pokusu=3):
    chyba = None
    for i in range(pokusu):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=timeout) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code in (403, 404):
                raise
            chyba = e
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            chyba = e
        time.sleep(3 * (i + 1))
    raise chyba


_vypisy = {}


def odkazy(url):
    """Odkazy z výpisu adresáře (absolutní adresy), každý výpis se stahuje jen jednou."""
    if url not in _vypisy:
        try:
            html = stahni(url, timeout=30).decode('utf-8', 'replace')
            _vypisy[url] = [urljoin(url, h) for h in re.findall(r'href="([^"?#]+)"', html)
                            if not h.startswith(('..', '/?', 'mailto:'))]
        except Exception:
            _vypisy[url] = None
    return _vypisy[url]


def km_mezi(lat1, lon1, lat2, lon2):
    f1, f2 = math.radians(lat1), math.radians(lat2)
    a = math.sin((f2 - f1) / 2) ** 2 + math.cos(f1) * math.cos(f2) * math.sin(math.radians(lon2 - lon1) / 2) ** 2
    return 6371.0 * 2 * math.asin(math.sqrt(a))


def iso(cas):
    return cas.astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')


def z_iso(text):
    if not text:
        return None
    t = datetime.fromisoformat(str(text).strip().replace('Z', '+00:00'))
    return t if t.tzinfo else t.replace(tzinfo=timezone.utc)


# ---------- Model ALADIN ----------
def soubory_behu(oblast, beh, vypis=odkazy):
    """{klíč: adresa} všech veličin běhu (YYYYMMDDHH), nebo None, když běh ještě není celý zveřejněný."""
    zaklad = f'{ALADIN}{oblast}/'
    for adresar in (f'{zaklad}{beh[-2:]}/', zaklad, f'{zaklad}{beh}/'):
        seznam = vypis(adresar)
        if not seznam:
            continue
        nalez = {}
        for klic, nazev in VELICINY.items():
            vzor = re.compile(rf'_{beh}_{re.escape(nazev)}\.grb(\.bz2)?$')
            adresa = next((u for u in seznam if vzor.search(u)), None)
            if adresa:
                nalez[klic] = adresa
        if len(nalez) == len(VELICINY):
            for klic, nazev in NEPOVINNE.items():
                vzor = re.compile(rf'_{beh}_{re.escape(nazev)}\.grb(\.bz2)?$')
                adresa = next((u for u in seznam if vzor.search(u)), None)
                if adresa:
                    nalez[klic] = adresa
            return nalez
    return None


def nejnovejsi_beh(ted, vypis=odkazy):
    """(oblast, název, běh, soubory) nejnovějšího celého běhu za posledních 36 hodin."""
    hodina = ted.replace(minute=0, second=0, microsecond=0)
    zacatek = hodina - timedelta(hours=hodina.hour % 6)
    for oblast, nazev in OBLASTI:
        for zpet in range(0, 36, 6):
            beh = (zacatek - timedelta(hours=zpet)).strftime('%Y%m%d%H')
            soubory = soubory_behu(oblast, beh, vypis)
            if soubory:
                return oblast, nazev, beh, soubory
    return None


def stahni_grib(url, slozka):
    cesta = Path(slozka) / url.rsplit('/', 1)[1].removesuffix('.bz2')
    dekomprese = bz2.BZ2Decompressor() if url.endswith('.bz2') else None
    with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=900) as r, open(cesta, 'wb') as out:
        while kus := r.read(1 << 20):
            out.write(dekomprese.decompress(kus) if dekomprese else kus)
    return cesta


def bod_z_gribu(cesta, lat=MISTO['lat'], lon=MISTO['lon']):
    """[(čas platnosti UTC, hodnota v nejbližším bodě sítě)] a vzdálenost toho bodu v km."""
    import eccodes as ec
    rada, index, km = [], None, None
    with open(cesta, 'rb') as f:
        while (gid := ec.codes_grib_new_from_file(f)) is not None:
            try:
                if index is None:
                    blizko = ec.codes_grib_find_nearest(gid, lat, lon)[0]
                    index, km = blizko['index'], blizko['distance']
                den, hhmm = ec.codes_get(gid, 'validityDate'), ec.codes_get(gid, 'validityTime')
                cas = datetime.strptime(f'{den}{int(hhmm):04d}', '%Y%m%d%H%M').replace(tzinfo=timezone.utc)
                rada.append((cas, ec.codes_get_double_element(gid, 'values', index)))
            finally:
                ec.codes_release(gid)
    return sorted(rada), km


def hodiny_z_rad(rady):
    """Řady veličin ({klíč: [(čas, hodnota)]}) → hodiny ve tvaru pocasi.json. Součty od začátku běhu → po hodinách."""
    podle = {k: dict(v) for k, v in rady.items()}
    # Dohlednost má být v metrech; kdyby přišla v km (za 48 h nikdy nad 100), převede se.
    vidy = [x for x in podle.get('vid', {}).values() if x is not None and math.isfinite(x)]
    if vidy and max(vidy) <= 100:
        podle['vid'] = {c: x * 1000 for c, x in podle['vid'].items()}
    casy = sorted(podle['t'])
    hodiny = []
    for i, cas in enumerate(casy):
        pred = casy[i - 1] if i else None

        def za_hodinu(klic):
            r = podle.get(klic, {})
            if cas not in r:
                return None
            if pred is None or pred not in r:
                return 0.0
            return max(0.0, r[cas] - r[pred])

        h = {'cas': iso(cas), 't': round(podle['t'][cas] - 273.15, 1)}
        srazky, snih = za_hodinu('srazky'), za_hodinu('snih')
        if srazky is not None:
            h['srazky'] = round(srazky, 1)
        if snih is not None:
            h['snih'] = round(min(snih, srazky if srazky is not None else snih), 1)
        mraky = podle.get('mraky', {}).get(cas)
        if mraky is not None:
            h['mraky'] = round(mraky * 100 if mraky <= 1.5 else mraky)
        vitr = podle.get('vitr', {}).get(cas)
        if vitr is not None:
            h['vitr'] = round(vitr, 1)
        u, v = podle.get('naraz_u', {}).get(cas), podle.get('naraz_v', {}).get(cas)
        if u is not None and v is not None:
            h['naraz'] = round(math.hypot(u, v), 1)
        vid = podle.get('vid', {}).get(cas)
        if vid is not None and math.isfinite(vid):
            h['vid'] = int(round(max(0.0, vid), -1))
        hodiny.append(h)
    return hodiny


def predpoved(ted, minule, cteni=bod_z_gribu, vypis=odkazy, stahovani=stahni_grib):
    """(model, hodiny). Když je nejnovější běh stejný jako minule, převezme minulé hodiny bez stahování."""
    nalez = nejnovejsi_beh(ted, vypis)
    if not nalez:
        raise RuntimeError('na opendata.chmi.cz není celý běh ALADINu za posledních 36 hodin')
    oblast, nazev, beh, soubory = nalez
    cas_behu = iso(datetime.strptime(beh, '%Y%m%d%H').replace(tzinfo=timezone.utc))
    stary = (minule or {}).get('model') or {}
    if stary.get('beh') == cas_behu and stary.get('oblast') == oblast and (minule or {}).get('hodiny'):
        return stary, minule['hodiny']
    rady, km = {}, None
    with tempfile.TemporaryDirectory() as tmp:
        for klic, adresa in soubory.items():
            cesta = stahovani(adresa, tmp)
            rady[klic], k = cteni(cesta)
            km = k if km is None else km
            Path(cesta).unlink(missing_ok=True)
    model = {'nazev': nazev, 'oblast': oblast, 'beh': cas_behu, 'bod_km': round(km, 1) if km is not None else None}
    return model, hodiny_z_rad(rady)


def oriznout(hodiny, ted):
    od, do = ted - timedelta(hours=1), ted + timedelta(hours=HODIN_DOPREDU)
    return [h for h in hodiny if od <= z_iso(h['cas']) <= do]


def probehle_hodiny(ted, hodiny, minule):
    """Hodiny od včerejší pražské půlnoci, které „hodiny“ už nemají (před hodinou zpět): z nového běhu, jinak z minula."""
    vcera = ted.astimezone(PRAHA).date() - timedelta(days=1)
    pulnoc = datetime(vcera.year, vcera.month, vcera.day, tzinfo=PRAHA).astimezone(timezone.utc)
    od = ted - timedelta(hours=1)
    vse = {}
    for h in ((minule or {}).get('probehle') or []) + ((minule or {}).get('hodiny') or []) + (hodiny or []):
        if h.get('cas'):
            vse[h['cas']] = h
    return [vse[c] for c in sorted(vse) if pulnoc < z_iso(c) < od]


# ---------- Naměřená teplota ze stanice ----------
def tabulka(data):
    """Tabulka z JSONu ČHMÚ ({header: 'A,B,…', values: [[…]]} kdekoli uvnitř) jako seznam slovníků."""
    def hledej(x):
        if isinstance(x, dict):
            if isinstance(x.get('header'), str) and isinstance(x.get('values'), list):
                return x
            x = list(x.values())
        if isinstance(x, list):
            for v in x:
                if isinstance(v, (dict, list)) and (r := hledej(v)):
                    return r
        return None
    t = hledej(data)
    if not t:
        raise ValueError('v souboru ČHMÚ není tabulka header/values')
    hlavicka = [h.strip().upper() for h in t['header'].split(',')]
    return [dict(zip(hlavicka, r)) for r in t['values']]


def sloupec(radek, *jmena):
    for j in jmena:
        if j in radek:
            return radek[j]
    return None


def souradnice(radek):
    """(lat, lon) stanice: GEOGR1/GEOGR2 (který je která se pozná podle rozsahu ČR)."""
    cisla = []
    for k in ('GEOGR1', 'GEOGR2', 'LAT', 'LATITUDE', 'LON', 'LONGITUDE'):
        try:
            cisla.append(float(radek[k]))
        except (KeyError, TypeError, ValueError):
            pass
    lat = next((c for c in cisla if 48.4 <= c <= 51.2), None)
    lon = next((c for c in cisla if 12.0 <= c <= 19.0), None)
    return (lat, lon) if lat is not None and lon is not None else None


def stanice_v_okoli(ted, vypis=odkazy, cti=stahni):
    """Stanice do 40 km od myčky, nejbližší první: [(km, WSI, název)]."""
    adresy = [u for u in (vypis(f'{STANICE_NOW}metadata/') or []) if re.search(r'meta1-\d{8}\.json$', u)]
    if not adresy:
        dny = [ted.strftime('%Y%m%d'), (ted - timedelta(days=1)).strftime('%Y%m%d')]
        adresy = [f'{STANICE_NOW}metadata/meta1-{d}.json' for d in dny]
    adresy.sort(key=lambda u: re.search(r'(\d{8})\.json$', u).group(1), reverse=True)
    for adresa in adresy[:3]:
        try:
            radky = tabulka(json.loads(cti(adresa)))
        except Exception:
            continue
        stanice = {}
        for r in radky:
            konec = str(sloupec(r, 'END_DATE', 'DO') or '')
            if konec[:4].isdigit() and konec[:4] < ted.strftime('%Y'):
                continue
            wsi, poloha = sloupec(r, 'WSI'), souradnice(r)
            if not wsi or not poloha:
                continue
            km = km_mezi(MISTO['lat'], MISTO['lon'], *poloha)
            if km <= STANICE_MAX_KM and (wsi not in stanice or km < stanice[wsi][0]):
                stanice[wsi] = (km, wsi, str(sloupec(r, 'FULL_NAME', 'NAME') or wsi).strip())
        if stanice:
            return sorted(stanice.values())
    raise RuntimeError('seznam stanic ČHMÚ (meta1) se nepodařilo načíst')


PRUBEH_H = 6   # kolik hodin naměřené teploty zpátky ukázat (trend, Michal 3. 12.)


def teploty_stanice(wsi, den, cti=stahni):
    """Všechny 10minutové teploty stanice za den (UTC): [(čas, °C)] seřazené podle času."""
    radky = tabulka(json.loads(cti(f'{STANICE_NOW}data/10m-{wsi}-{den.strftime("%Y%m%d")}.json')))
    out = {}
    for r in radky:
        if str(sloupec(r, 'ELEMENT', 'EL') or '').strip().upper() != 'T':
            continue
        try:
            hodnota = float(sloupec(r, 'VAL', 'VALUE'))
            cas = z_iso(sloupec(r, 'DT', 'DATE', 'TIME'))
        except (TypeError, ValueError):
            continue
        if cas:
            out[cas] = hodnota
    return sorted(out.items())


def zmena_za(rada, cas, hodin, tolerance_min=20):
    """O kolik °C se teplota změnila za posledních N hodin (hodnota nejblíž času před N hodinami, ±20 min)."""
    cil = cas - timedelta(hours=hodin)
    blizko = [(abs((c - cil).total_seconds()), t) for c, t in rada if abs((c - cil).total_seconds()) <= tolerance_min * 60]
    if not blizko:
        return None
    return round(rada[-1][1] - min(blizko)[1], 1)


def namerena_teplota(ted, vypis=odkazy, cti=stahni):
    """Poslední 10minutová teplota z nejbližší stanice, která ji měří, a její průběh za posledních 6 hodin:
    {stanice, wsi, km, cas, t, zmena_1h, zmena_3h, prubeh: [[čas, °C] po půlhodinách]}."""
    for km, wsi, nazev in stanice_v_okoli(ted, vypis, cti)[:8]:
        rada = []
        for den in (ted, ted - timedelta(days=1)):
            try:
                rada = teploty_stanice(wsi, den, cti) + rada
            except Exception:
                continue
            # dnešek stačí, když sahá dost daleko zpátky (jinak se doplní včerejšek)
            if rada and rada[0][0] <= ted - timedelta(hours=PRUBEH_H):
                break
        rada = [(c, t) for c, t in rada if c <= ted + timedelta(minutes=10)]
        if not rada or (ted - rada[-1][0]) > timedelta(minutes=STANICE_MAX_STARI_MIN):
            continue
        cas, t = rada[-1]
        od = cas - timedelta(hours=PRUBEH_H)
        prubeh = [[iso(c), round(v, 1)] for c, v in rada if c >= od and (c.minute % 30 == 0 or c == cas)]
        return {'stanice': nazev, 'wsi': wsi, 'km': round(km, 1), 'cas': iso(cas), 't': round(t, 1),
                'zmena_1h': zmena_za(rada, cas, 1), 'zmena_3h': zmena_za(rada, cas, 3), 'prubeh': prubeh}
    raise RuntimeError('žádná stanice do 40 km nemá čerstvou teplotu')


# ---------- Výstrahy ----------
STUPNE = {'Extreme': 'cervena', 'Severe': 'oranzova'}
# Hydrologické informace o suchu a „Žádná výstraha …“ nejsou výstrahy na počasí – na kartě by jen strašily.
NEZOBRAZOVAT = re.compile(r'^\s*žádn|such[oa]', re.IGNORECASE)


def plati_pro_kralupy(info):
    for oblast in info.iter(f'{CAP}area'):
        popis = (oblast.findtext(f'{CAP}areaDesc') or '').strip()
        nazvy = [x.strip() for x in popis.split(';')]
        if any(n.startswith('Kralupy') for n in nazvy) or any(n in ('Středočeský', 'Středočeský kraj') for n in nazvy):
            return True
    return False


def vystrahy_z_cap(xml, ted):
    koren = ET.fromstring(xml)
    alerty = [koren] if koren.tag == f'{CAP}alert' else list(koren.iter(f'{CAP}alert'))
    vysledek, videno = [], set()
    for alert in alerty:
        if (alert.findtext(f'{CAP}msgType') or '').strip() == 'Cancel':
            continue
        for info in alert.findall(f'{CAP}info'):
            if not (info.findtext(f'{CAP}language') or 'cs').lower().startswith('cs') or not plati_pro_kralupy(info):
                continue
            if NEZOBRAZOVAT.search(info.findtext(f'{CAP}event') or ''):
                continue
            od, do = z_iso(info.findtext(f'{CAP}onset')), z_iso(info.findtext(f'{CAP}expires'))
            if do and do <= ted:
                continue
            x = {
                'udalost': (info.findtext(f'{CAP}event') or 'Výstraha').strip(),
                'stupen': STUPNE.get((info.findtext(f'{CAP}severity') or '').strip(), 'zluta'),
                'od': iso(od) if od else None, 'do': iso(do) if do else None,
                'popis': (info.findtext(f'{CAP}description') or '').strip() or None,
                'pokyny': (info.findtext(f'{CAP}instruction') or '').strip() or None,
            }
            klic = (x['udalost'], x['od'], x['do'])
            if klic not in videno:
                videno.add(klic)
                vysledek.append(x)
    return sorted(vysledek, key=lambda x: x['od'] or '')


def vystrahy(ted, vypis=odkazy, cti=stahni):
    """Výstrahy z nejnovější zprávy CAP ČHMÚ (zpráva obsahuje všechny právě platné výstrahy)."""
    kandidati, adresare = [], [VYSTRAHY]
    for u in vypis(VYSTRAHY) or []:
        if u.endswith('/') and u.startswith(VYSTRAHY) and u != VYSTRAHY and 'metadata' not in u:
            adresare.append(u)
    for a in adresare[:6]:
        kandidati += [u for u in (vypis(a) or []) if u.lower().endswith('.xml')]
    if not kandidati:
        raise RuntimeError('na opendata.chmi.cz nejsou soubory výstrah (CAP)')
    nejnovejsi = None
    for u in sorted(set(kandidati))[-12:]:
        try:
            xml = cti(u, timeout=30)
            odeslano = z_iso(ET.fromstring(xml).findtext(f'.//{CAP}sent'))
        except Exception:
            continue
        if odeslano and (nejnovejsi is None or odeslano > nejnovejsi[0]):
            nejnovejsi = (odeslano, xml)
    if not nejnovejsi:
        raise RuntimeError('žádnou zprávu CAP se nepodařilo přečíst')
    return vystrahy_z_cap(nejnovejsi[1], ted)


# ---------- Hlavní běh ----------
def main():
    ted = datetime.now(timezone.utc)
    try:
        minule = json.loads(VYSTUP.read_text(encoding='utf-8'))
    except Exception:
        minule = {}
    chyby = []
    model, hodiny = minule.get('model'), minule.get('hodiny') or []
    try:
        model, hodiny = predpoved(ted, minule)
    except Exception as e:
        chyby.append(f'předpověď: {e}')
    namereno = None
    try:
        namereno = namerena_teplota(ted)
    except Exception as e:
        chyby.append(f'naměřená teplota: {e}')
    try:
        seznam_vystrah = vystrahy(ted)
    except Exception as e:
        chyby.append(f'výstrahy: {e}')
        seznam_vystrah = [x for x in minule.get('vystrahy') or [] if not x.get('do') or z_iso(x['do']) > ted]
    vysledek = {
        'verze': 1, 'vytvoreno': iso(ted), 'misto': MISTO, 'zdroj': 'ČHMÚ', 'licence': 'CC BY 4.0',
        'model': model, 'hodiny': oriznout(hodiny, ted), 'probehle': probehle_hodiny(ted, hodiny, minule),
        'text': [], 'vystrahy': seznam_vystrah,
        'namereno': namereno, 'chyby': chyby,
    }
    VYSTUP.write_text(json.dumps(vysledek, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    print(f'pocasi.json: {len(vysledek["hodiny"])} hodin ({(model or {}).get("nazev")}, běh {(model or {}).get("beh")}), '
          f'výstrah {len(seznam_vystrah)}, naměřeno {namereno and namereno["t"]} °C ({namereno and namereno["stanice"]})')
    for c in chyby:
        print(f'POZOR {c}', file=sys.stderr)


if __name__ == '__main__':
    main()
