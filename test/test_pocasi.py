#!/usr/bin/env python3
"""Testy skriptu scripts/pocasi.py bez internetu: umělé soubory GRIB, výpisy adresářů, stanice a výstrahy ČHMÚ.
Část s GRIBem se přeskočí, když není nainstalovaný eccodes (pip install eccodes)."""
import json
import sys
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'scripts'))
import pocasi as P  # noqa: E402

ok, chyby = 0, []


def over(popis, je, ma_byt):
    global ok
    if je == ma_byt:
        ok += 1
    else:
        chyby.append(f'✗ {popis}\n   je:     {je!r}\n   má být: {ma_byt!r}')


TED = datetime(2026, 11, 30, 11, 20, tzinfo=timezone.utc)

# ---------- Hledání běhu ve výpisech adresářů ----------
def vypis_lambert(url):
    if url == f'{P.ALADIN}Lambert_2.3km/06/':
        return [f'{url}ALADLAMB4opendata_2026113006_{v}.grb.bz2' for v in P.VELICINY.values()]
    if url == f'{P.ALADIN}Lambert_2.3km/12/':  # běh 12 UTC ještě není celý
        return [f'{url}ALADLAMB4opendata_2026113012_CLSTEMPERATURE.grb.bz2']
    return None


n = P.nejnovejsi_beh(datetime(2026, 11, 30, 13, 5, tzinfo=timezone.utc), vypis_lambert)
over('bez CZ 1 km vezme Lambert 2,3 km, neúplný běh 12 UTC přeskočí', (n[0], n[2], len(n[3])), ('Lambert_2.3km', '2026113006', 7))
over('adresa souboru', n[3]['t'], f'{P.ALADIN}Lambert_2.3km/06/ALADLAMB4opendata_2026113006_CLSTEMPERATURE.grb.bz2')


def vypis_cz(url):
    if url == f'{P.ALADIN}CZ_1km/':
        return [f'{url}ALADCS1K4opendata_2026113006_{v}.grb' for v in P.VELICINY.values()]
    return vypis_lambert(url)


def vypis_cz_s_dohlednosti(url):
    zaklad = vypis_cz(url)
    return zaklad + [f'{url}ALADCS1K4opendata_2026113006_CLS_VISICLD.grb', f'{url}ALADCS1K4opendata_2026113006_CLS_VISIPRE.grb'] if zaklad and 'CZ_1km' in url else zaklad


over('nepovinná dohlednost se přibere, když ji běh má', P.nejnovejsi_beh(TED, vypis_cz_s_dohlednosti)[3].get('vid'),
     f'{P.ALADIN}CZ_1km/ALADCS1K4opendata_2026113006_CLS_VISICLD.grb')
over('bez dohlednosti je běh pořád celý', 'vid' in P.nejnovejsi_beh(TED, vypis_cz)[3], False)
over('přednostně CZ 1 km (i když jsou soubory rovnou v adresáři oblasti)', P.nejnovejsi_beh(TED, vypis_cz)[:3],
     ('CZ_1km', 'ALADIN CZ 1 km', '2026113006'))
over('žádný běh → None', P.nejnovejsi_beh(TED, lambda u: None), None)

# ---------- Hodiny z řad veličin ----------
c = [datetime(2026, 11, 30, h, tzinfo=timezone.utc) for h in (6, 7, 8)]
rady = {
    't': [(c[0], 272.15), (c[1], 273.65), (c[2], 271.0)],
    'srazky': [(c[0], 0.0), (c[1], 0.4), (c[2], 0.4)],
    'snih': [(c[0], 0.0), (c[1], 0.3), (c[2], 0.35)],
    'mraky': [(c[0], 0.9), (c[1], 1.0), (c[2], 0.25)],
    'vitr': [(c[0], 2.04), (c[1], 3.0), (c[2], 4.4)],
    'naraz_u': [(c[0], 3.0), (c[1], 0.0), (c[2], 6.0)],
    'naraz_v': [(c[0], 4.0), (c[1], 5.0), (c[2], 8.0)],
    'vid': [(c[0], 20123.4), (c[1], 640.2)],
}
h = P.hodiny_z_rad(rady)
over('dohlednost v m (na desítky), kde chybí, tam není', [x.get('vid') for x in h], [20120, 640, None])
over('dohlednost v km se převede na m', [x.get('vid') for x in P.hodiny_z_rad({**rady, 'vid': [(c[0], 20.0), (c[1], 0.64)]})], [20000, 640, None])
over('teplota v °C', [x['t'] for x in h], [-1.0, 0.5, -2.1])
over('srážky po hodinách ze součtu od začátku běhu', [x['srazky'] for x in h], [0.0, 0.4, 0.0])
over('sníh po hodinách (nejvýš srážky)', [x['snih'] for x in h], [0.0, 0.3, 0.0])
over('oblačnost v %', [x['mraky'] for x in h], [90, 100, 25])
over('nárazy z obou složek', [x['naraz'] for x in h], [5.0, 5.0, 10.0])
over('čas v UTC se Z', h[0]['cas'], '2026-11-30T06:00:00Z')

# ---------- Předpověď: stejný běh jako minule se nestahuje ----------
minule = {'model': {'nazev': 'ALADIN 2,3 km', 'oblast': 'Lambert_2.3km', 'beh': '2026-11-30T06:00:00Z', 'bod_km': 1.1},
          'hodiny': [{'cas': '2026-11-30T11:00:00Z', 't': 1.0}]}
stazeno = []
m, hod = P.predpoved(datetime(2026, 11, 30, 13, 5, tzinfo=timezone.utc), minule, vypis=vypis_lambert,
                     stahovani=lambda u, d: stazeno.append(u) or Path(d) / 'x')
over('stejný běh: nic se nestahuje, hodiny z minula', (stazeno, hod), ([], minule['hodiny']))

# ---------- Ořez hodin ----------
hodiny = [{'cas': P.iso(TED + timedelta(hours=k)), 't': 0} for k in range(-5, 60)]
o = P.oriznout(hodiny, TED)
over('ořez: od hodiny zpět do 48 h dopředu', (o[0]['cas'], o[-1]['cas']), (P.iso(TED - timedelta(hours=1)), P.iso(TED + timedelta(hours=48))))

# ---------- Proběhlé hodiny dneška ----------
hod = lambda hh, t: {'cas': f'2026-11-30T{hh:02d}:00:00Z', 't': t}  # noqa: E731
minule_p = {'probehle': [hod(0, 'stará'), hod(1, 'stará'), hod(2, 'stará')], 'hodiny': [hod(9, 'minule'), hod(10, 'minule'), hod(11, 'minule')]}
novy_beh = [hod(6, 'nový'), hod(7, 'nový'), hod(10, 'nový'), hod(11, 'nový'), hod(12, 'nový')]
pr = P.probehle_hodiny(TED, novy_beh, minule_p)   # 11:20 UTC = 12:20 SEČ, půlnoc SEČ = 23:00 UTC
over('proběhlé: do hodiny zpět, nový běh má přednost', [(x['cas'][11:13], x['t']) for x in pr],
     [('00', 'stará'), ('01', 'stará'), ('02', 'stará'), ('06', 'nový'), ('07', 'nový'), ('09', 'minule'), ('10', 'nový')])
over('proběhlé: od včerejší půlnoci SEČ (23:00 UTC předevčírem)', [x['cas'] for x in P.probehle_hodiny(TED, [
    {'cas': '2026-11-28T23:00:00Z'}, {'cas': '2026-11-29T00:00:00Z'}, {'cas': '2026-11-29T23:00:00Z'}], {})],
     ['2026-11-29T00:00:00Z', '2026-11-29T23:00:00Z'])
over('proběhlé a ořezané hodiny na sebe navazují', (pr[-1]['cas'], P.oriznout(novy_beh, TED)[0]['cas']),
     ('2026-11-30T10:00:00Z', '2026-11-30T11:00:00Z'))

# ---------- Stanice ----------
meta = {'data': {'type': 'DataCollection', 'data': {
    'header': 'WSI,GH_ID,BEGIN_DATE,END_DATE,FULL_NAME,GEOGR1,GEOGR2,ELEVATION',
    'values': [
        ['0-20000-0-11518', 'P1PRUZ01', '1950-01-01T00:00Z', '3999-12-31T23:59Z', 'Praha, Ruzyně', 14.2556, 50.1003, 364],
        ['0-203-0-11999', 'XX', '1990-01-01T00:00Z', '2001-12-31T23:59Z', 'Zrušená u myčky', 14.33, 50.24, 180],
        ['0-20000-0-11406', 'O1CHEB01', '1950-01-01T00:00Z', '3999-12-31T23:59Z', 'Cheb', 12.3913, 50.0683, 483],
        ['0-20000-0-11509', 'U1DOKS01', '1950-01-01T00:00Z', '3999-12-31T23:59Z', 'Doksany', 14.1700, 50.4589, 158],
    ]}}}


def data_stanice(wsi, hodnoty):
    return {'data': {'data': {'header': 'STATION,ELEMENT,DT,VAL,FLAG,QUALITY', 'values': [
        [wsi, el, dt, v, None, 0.0] for el, dt, v in hodnoty]}}}


soubory = {
    f'{P.STANICE_NOW}metadata/meta1-20261130.json': meta,
    f'{P.STANICE_NOW}data/10m-0-20000-0-11518-20261130.json': data_stanice('0-20000-0-11518', [
        ('T', '2026-11-30T07:50:00Z', -2.6), ('T', '2026-11-30T08:00:00Z', -2.5), ('T', '2026-11-30T08:30:00Z', -2.0),
        ('T', '2026-11-30T09:00:00Z', -1.6), ('T', '2026-11-30T09:30:00Z', -1.1), ('T', '2026-11-30T09:50:00Z', -0.9),
        ('T', '2026-11-30T10:00:00Z', -0.7), ('T', '2026-11-30T10:30:00Z', -0.5),
        ('T', '2026-11-30T10:40:00Z', -0.3), ('T', '2026-11-30T10:50:00Z', -0.4), ('H', '2026-11-30T10:50:00Z', 93)]),
    f'{P.STANICE_NOW}data/10m-0-20000-0-11518-20261129.json': data_stanice('0-20000-0-11518', [
        ('T', '2026-11-29T23:30:00Z', -4.0), ('T', '2026-11-30T05:00:00Z', -3.4)]),
}


def cti(url, timeout=60):
    if url in soubory:
        return json.dumps(soubory[url]).encode()
    raise FileNotFoundError(url)


def vypis_stanic(url):
    return [f'{url}meta1-20261129.json', f'{url}meta1-20261130.json'] if url.endswith('metadata/') else None


s = P.stanice_v_okoli(TED, vypis_stanic, cti)
over('stanice do 40 km, nejbližší první, zrušená a Cheb ne', [x[2] for x in s], ['Praha, Ruzyně', 'Doksany'])
over('vzdálenost Ruzyně', round(s[0][0]), 17)
nam = P.namerena_teplota(TED, vypis_stanic, cti)
over('naměřeno: poslední T z nejbližší stanice', {k: nam[k] for k in ('stanice', 'wsi', 'km', 'cas', 't')},
     {'stanice': 'Praha, Ruzyně', 'wsi': '0-20000-0-11518', 'km': round(s[0][0], 1), 'cas': '2026-11-30T10:50:00Z', 't': -0.4})
over('trend: změna za hodinu a za 3 hodiny', (nam['zmena_1h'], nam['zmena_3h']), (0.5, 2.2))
over('průběh 6 hodin po půlhodinách (i ze včerejška) a poslední hodnota', [x[0][11:16] for x in nam['prubeh']],
     ['05:00', '08:00', '08:30', '09:00', '09:30', '10:00', '10:30', '10:50'])
over('bez hodnoty před hodinou změna není', P.zmena_za([(TED, 1.0)], TED, 1), None)
try:
    P.namerena_teplota(TED + timedelta(hours=5), vypis_stanic, cti)
    over('stará teplota se nepoužije', 'bez chyby', 'chyba')
except RuntimeError:
    over('stará teplota se nepoužije', True, True)

# ---------- Výstrahy (CAP) ----------
CAPXML = '''<?xml version="1.0" encoding="UTF-8"?>
<alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">
 <identifier>2.49.0.0.203.0.CZ.261130090000.XOCZ50_123</identifier><sender>chmi@chmi.cz</sender>
 <sent>2026-11-30T10:00:00+01:00</sent><status>Actual</status><msgType>Alert</msgType>
 <info><language>cs</language><event>Náledí</event><severity>Moderate</severity>
  <onset>2026-11-30T21:00:00+01:00</onset><expires>2026-12-01T09:00:00+01:00</expires>
  <description>Ojediněle náledí.</description><instruction>Pozor na kluzké plochy.</instruction>
  <area><areaDesc>Kladno; Kralupy nad Vltavou; Mělník</areaDesc></area></info>
 <info><language>en-GB</language><event>Glaze</event><severity>Moderate</severity>
  <area><areaDesc>Kralupy nad Vltavou</areaDesc></area></info>
 <info><language>cs</language><event>Silný vítr</event><severity>Severe</severity>
  <onset>2026-11-30T12:00:00+01:00</onset><expires>2026-11-30T20:00:00+01:00</expires>
  <area><areaDesc>Liberecký</areaDesc></area></info>
 <info><language>cs</language><event>Sněhové jazyky</event><severity>Severe</severity>
  <onset>2026-11-30T18:00:00+01:00</onset><expires>2026-12-01T06:00:00+01:00</expires>
  <area><areaDesc>Středočeský</areaDesc></area></info>
 <info><language>cs</language><event>Žádná výstraha před suchem</event><severity>Minor</severity>
  <onset>2026-11-24T13:00:00+01:00</onset><area><areaDesc>Kralupy nad Vltavou</areaDesc></area></info>
 <info><language>cs</language><event>Stav sucha</event><severity>Minor</severity>
  <onset>2026-11-24T13:00:00+01:00</onset><area><areaDesc>Kralupy nad Vltavou</areaDesc></area></info>
 <info><language>cs</language><event>Mráz (prošlá)</event><severity>Minor</severity>
  <onset>2026-11-29T18:00:00+01:00</onset><expires>2026-11-30T09:00:00+01:00</expires>
  <area><areaDesc>Kralupy nad Vltavou</areaDesc></area></info>
</alert>'''
v = P.vystrahy_z_cap(CAPXML.encode(), TED)
over('výstrahy pro Kralupsko (ORP nebo celý kraj), česky, platné, bez sucha a „Žádná výstraha“', [(x['udalost'], x['stupen']) for x in v],
     [('Sněhové jazyky', 'oranzova'), ('Náledí', 'zluta')])
over('časy výstrahy v UTC', (v[1]['od'], v[1]['do']), ('2026-11-30T20:00:00Z', '2026-12-01T08:00:00Z'))
over('zrušení = žádné výstrahy', P.vystrahy_z_cap(CAPXML.replace('<msgType>Alert', '<msgType>Cancel').encode(), TED), [])

# ---------- Návštěvnost z kamer (scripts/navstevnost.py) ----------
import navstevnost as N  # noqa: E402
minule_n = {'na_den': 78.7, 'hodiny': [1] * 24, 'dny': [
    {'den': '2026-11-05', 'cely': False, 'hodin': 9, 'aut': 14},
    {'den': '2026-11-28', 'cely': True, 'hodin': 24, 'aut': 97},
    {'den': '2026-11-29', 'cely': False, 'hodin': 11, 'aut': 9}]}
osa = [{'cas': (datetime(2026, 11, 28, 12) + timedelta(hours=i)).strftime('%Y-%m-%dT%H:00:00'), 'pocet': 2} for i in range(49)]
stav_kamer = {'aktualizovano': '2026-11-30T12:05:45', 'dnes': {'prumer_aut_den': 77.82}, 'auta_osa': osa, 'profil': [],
              'dny': [{'den': '2026-11-30', 'prijezdy': 25}, {'den': '2026-11-29', 'prijezdy': 66},
                      {'den': '2026-11-28', 'prijezdy': 96}, {'den': '2026-11-05', 'prijezdy': 14}]}
nv = N.sloucit(minule_n, stav_kamer, TED)
dny_n = {d['den']: d for d in nv['dny']}
over('včerejšek se po dni doplní na celý', dny_n['2026-11-29'], {'den': '2026-11-29', 'cely': True, 'hodin': 24, 'aut': 66})
over('dnešek je rozdělaný', (dny_n['2026-11-30']['cely'], dny_n['2026-11-30']['hodin']), (False, 13))
over('den, kterým osa začíná v poledne, zůstane celý', (dny_n['2026-11-28']['cely'], dny_n['2026-11-28']['aut']), (True, 96))
over('výpadek kamer z minula zůstane necelý', dny_n['2026-11-05']['cely'], False)
over('průměr a profil', (nv['na_den'], nv['hodiny']), (77.8, [1] * 24))

# ---------- Skutečný GRIB (eccodes) ----------
try:
    import eccodes as ec
except ImportError:
    ec = None
if ec:
    with tempfile.TemporaryDirectory() as tmp:
        cesta = Path(tmp) / 'CLSTEMPERATURE.grb'
        with open(cesta, 'wb') as f:
            for krok in range(3):
                gid = ec.codes_grib_new_from_samples('regular_ll_sfc_grib2')
                ec.codes_set(gid, 'dataDate', 20261130)
                ec.codes_set(gid, 'dataTime', 600)
                ec.codes_set(gid, 'stepUnits', 1)
                ec.codes_set(gid, 'step', krok)
                ec.codes_set_key_vals(gid, {'Ni': 11, 'Nj': 11, 'latitudeOfFirstGridPointInDegrees': 50.5,
                                            'longitudeOfFirstGridPointInDegrees': 14.0, 'latitudeOfLastGridPointInDegrees': 50.0,
                                            'longitudeOfLastGridPointInDegrees': 14.5, 'iDirectionIncrementInDegrees': 0.05,
                                            'jDirectionIncrementInDegrees': 0.05})
                # hodnota = 270 + krok + index bodu / 1000, ať jde poznat, který bod se přečetl
                ec.codes_set_values(gid, [270 + krok + i / 1000 for i in range(121)])
                ec.codes_write(gid, f)
                ec.codes_release(gid)
        rada, km = P.bod_z_gribu(cesta)
        over('GRIB: časy platnosti po krocích', [P.iso(x[0]) for x in rada],
             ['2026-11-30T06:00:00Z', '2026-11-30T07:00:00Z', '2026-11-30T08:00:00Z'])
        # nejbližší bod k 50.2416, 14.3293 je 50.25, 14.35: řádek (50.5−50.25)/0.05 = 5, sloupec (14.35−14.0)/0.05 = 7 → index 62
        over('GRIB: hodnota v nejbližším bodě sítě', round(rada[0][1], 3), 270.062)
        over('GRIB: vzdálenost bodu v km', round(km, 1), round(P.km_mezi(50.2416, 14.3293, 50.25, 14.35), 1))
else:
    print('(eccodes chybí – část s GRIBem přeskočena)')

print(f'Testy počasí: {ok} v pořádku, {len(chyby)} chyb.')
if chyby:
    print('\n'.join(chyby))
    sys.exit(1)
