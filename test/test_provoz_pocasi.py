#!/usr/bin/env python3
"""Testy skriptu scripts/provoz_pocasi.py bez internetu: kalendář, rysy počasí z měření ČHMÚ, výběr souborů,
kalibrace modelu (znaménka, sníh méně než déšť), úroveň, ověření a celý běh s umělými soubory."""
import json
import math
import random
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'scripts'))
import provoz_pocasi as R  # noqa: E402

ok, chyby = 0, []


def over(popis, je, ma_byt):
    global ok
    if je == ma_byt:
        ok += 1
    else:
        chyby.append(f'✗ {popis}\n   je:     {je!r}\n   má být: {ma_byt!r}')


def utc(*a):
    return datetime(*a, tzinfo=timezone.utc)


# ---------- Kalendář ----------
over('Velikonoce 2026, 2027', (R.velikonoce(2026), R.velikonoce(2027)), (date(2026, 4, 5), date(2027, 3, 28)))
over('svátky: Velký pátek, Velikonoční pondělí, 28. října, Štědrý den', [R.je_svatek(date(2026, 4, 3)), R.je_svatek(date(2026, 4, 6)),
     R.je_svatek(date(2026, 10, 28)), R.je_svatek(date(2026, 12, 24))], [True, True, True, True])
over('obyčejné dny nejsou svátky', [R.je_svatek(date(2026, 4, 4)), R.je_svatek(date(2026, 11, 30))], [False, False])
over('volno: čtvrtek ne, pátek až neděle ano, svátek v úterý ano',
     [R.je_volno(date(2026, 11, 26)), R.je_volno(date(2026, 11, 27)), R.je_volno(date(2026, 11, 29)), R.je_volno(date(2026, 11, 17))],
     [False, True, True, True])

# ---------- Rysy jedné hodiny ----------
over('slabý déšť poměrnou částí', R.rysy_hodiny({'srazky': 0.2, 'ww': 61, 'vv': 8, 'n': 8}),
     {'dest': 0.4, 'snih': 0.0, 'mlha': 0.0, 'jasno': 0.0})
over('déšť od 0,5 mm celou hodinou', R.rysy_hodiny({'srazky': 2.4, 'ww': 63, 'vv': 3, 'n': 7})['dest'], 1.0)
over('sněžení: déšť 0, sníh 1, mlha 0', R.rysy_hodiny({'srazky': 0.6, 'ww': 71, 'vv': 2, 'n': 8}),
     {'dest': 0.0, 'snih': 1.0, 'mlha': 0.0, 'jasno': 0.0})
over('sněžilo v minulé hodině (ww 26) je taky sníh, podle síly', R.rysy_hodiny({'srazky': 0.2, 'ww': 26, 'vv': 20, 'n': 6})['snih'], 0.4)
over('slabé sněžení se počítá stejně jako slabý déšť (ne celou hodinou)', (R.rysy_hodiny({'srazky': 0.1, 'ww': 71, 'vv': 5, 'n': 8})['snih'],
     R.rysy_hodiny({'srazky': 0.1, 'ww': 61, 'vv': 5, 'n': 8})['dest']), (0.2, 0.2))
over('poprašek bez měřitelných srážek se nepočítá', R.rysy_hodiny({'srazky': 0.0, 'ww': 70, 'vv': 8, 'n': 8})['snih'], 0.0)
over('mlha za sucha z dohlednosti, zakryté nebe (9) je zataženo', R.rysy_hodiny({'srazky': 0, 'ww': 45, 'vv': 0.5, 'n': 9}),
     {'dest': 0.0, 'snih': 0.0, 'mlha': 0.9, 'jasno': 0.0})
over('mrholení s dohledností 2 km není mlha', R.rysy_hodiny({'srazky': 0.0, 'ww': 51, 'vv': 2, 'n': 8})['mlha'], 0.0)
over('srážky v Ruzyni, když Kralupy chybí; jasno z osmin', R.rysy_hodiny({'srazky_r': 0.1, 'ww': 508, 'vv': 30, 'n': 2}),
     {'dest': 0.2, 'snih': 0.0, 'mlha': 0.0, 'jasno': 0.75})
over('neměřeno → None', R.rysy_hodiny({'ww': 508}), {'dest': None, 'snih': None, 'mlha': None, 'jasno': None})

# ---------- Rysy dne: pražský čas a váhy podle provozu ----------
profil = [0] * 24
profil[9], profil[10] = 1, 3
mereni = {
    utc(2026, 11, 30, 10): {'srazky': 0.5, 'ww': 61, 'vv': 10, 'n': 8},  # měření v 10 UTC = 9–10 UTC = 10–11 SEČ → hodina 10, váha 3
    utc(2026, 11, 30, 9): {'srazky': 0.0, 'ww': 508, 'vv': 1, 'n': 0},   # 8–9 UTC = 9–10 SEČ → hodina 9, váha 1
    utc(2026, 11, 30, 0): {'srazky': 0.0, 'ww': 508, 'vv': 50, 'n': 4},  # 23–24 UTC = 0–1 SEČ 30. 11., váha 0
    utc(2026, 11, 29, 23): {'srazky': 3.0, 'ww': 63, 'vv': 5, 'n': 8},   # 22–23 UTC = 23–24 SEČ → ještě 29. 11.
}
dny = R.rysy_dnu(mereni, profil)
over('hodina měření patří do pražského dne podle začátku hodiny', sorted(dny), ['2026-11-29', '2026-11-30'])
over('průměry vážené provozem', dny['2026-11-30'], {'den': '2026-11-30', 'hodin': 3, 'dest': 0.75, 'snih': 0.0, 'mlha': 0.2, 'jasno': 0.25})
over('letní čas: 22–23 UTC je už další den od 0 h', sorted(R.rysy_dnu({utc(2026, 7, 1, 23): {'srazky': 0, 'ww': 508, 'vv': 50, 'n': 0}}, None)),
     ['2026-07-02'])

# ---------- Tabulka ČHMÚ ----------
def soubor(wsi, radky):
    return {'zaznamID': 'x', 'data': {'type': 'DataCollection', 'data': {'header': 'STATION,ELEMENT,DT,VAL,FLAG,QUALITY',
            'values': [[wsi, el, dt, v, '', 0] for el, dt, v in radky]}}}


m = R.pridej_mereni(R.P.tabulka(soubor(R.RUZYNE, [('ww', '2026-11-30T09:00:00Z', 61), ('VV', '2026-11-30T09:00:00Z', 12),
                                                    ('N', '2026-11-30T09:00:00Z', ''), ('T', '2026-11-30T09:00:00Z', 3.1)])), {})
over('prvky Ruzyně (ww malými písmeny), prázdná hodnota a jiné prvky se přeskočí', m, {utc(2026, 11, 30, 9): {'ww': 61.0, 'vv': 12.0}})

# ---------- Výběr souborů ----------
H, C = R.HODINOVA, R.CERSTVA
vypisy = {
    H: [f'{H}{m}/' for m in ('09', '10', '11')] + [f'{H}1h-{w}-202611{d:02d}.json' for w in (R.KRALUPY, R.RUZYNE) for d in range(1, 30)],
    C: [f'{C}1h-{w}-202611{d}.json' for w in (R.KRALUPY, R.RUZYNE) for d in (28, 29, 30)],
    f'{H}10/': [f'{H}10/1h-{w}-202610.json' for w in (R.KRALUPY, R.RUZYNE)],
    f'{H}09/': [f'{H}09/1h-{R.KRALUPY}-202609.json'],
    f'{H}11/': [f'{H}11/1h-{w}-202511.json' for w in (R.KRALUPY, R.RUZYNE)],
}
adresy, chybi = R.soubory_pro_dny([date(2026, 10, 31), date(2026, 11, 1), date(2026, 11, 30), date(2026, 9, 30)], vypisy.get)
over('měsíční soubor, denní letošní, dnešní z „now“', adresy, [
    f'{H}09/1h-{R.KRALUPY}-202609.json', f'{H}10/1h-{R.KRALUPY}-202610.json', f'{H}10/1h-{R.RUZYNE}-202610.json',
    f'{H}1h-{R.KRALUPY}-20261101.json', f'{H}1h-{R.RUZYNE}-20261101.json',
    f'{C}1h-{R.KRALUPY}-20261130.json', f'{C}1h-{R.RUZYNE}-20261130.json'])
over('chybějící soubor se nahlásí', chybi, [(R.RUZYNE, '2026-09-30')])
over('loňský listopad v 11/ se za letošní nevezme', R.soubory_pro_dny([date(2026, 11, 15)], lambda u: vypisy.get(u) if u != H else [])[1],
     [(R.KRALUPY, '2026-11-15'), (R.RUZYNE, '2026-11-15')])

# ---------- Kalibrace na umělých datech ----------
PRAVDA = {'volno': 0.18, 'dest': -1.5, 'dest2': -0.9, 'snih': -0.2, 'mlha': -1.0, 'jasno': 0.4}


def umele_dny(pocet, pravda=PRAVDA, sigma=0.08, seed=3, dest=(0, 0, 0, 0.1, 0.3, 0.6, 0.9)):
    rnd = random.Random(seed)
    vysledek = []
    for i in range(pocet):
        d = date(2026, 1, 1) + timedelta(days=i)
        x = {'den': d.isoformat(), 'volno': 1.0 if R.je_volno(d) else 0.0, 'dest': rnd.choice(dest),
             'snih': rnd.choice([0] * 9 + [0.3]), 'mlha': rnd.choice([0] * 5 + [0.2, 0.4]), 'jasno': rnd.random()}
        x['dest2'] = x['dest'] ** 2
        x['aut'] = max(1, round(80 * math.exp(sum(pravda[k] * x[k] for k in R.RYSY) + rnd.gauss(0, sigma))))
        vysledek.append(x)
    return vysledek


uceni = umele_dny(240)
model = R.kalibruj(uceni, jasny_den=None)
over('kalibrace najde vlivy (±0,25)', {k: abs(model['koef'][k] - PRAVDA[k]) < 0.25 for k in R.RYSY}, {k: True for k in R.RYSY})
# Jasno podle Michala: celý jasný den bez srážek a mlhy +30 % proti běžnému dni (data jako u nás: prší málokdy)
suchsi = umele_dny(240, {**PRAVDA, 'jasno': 0.6}, dest=(0,) * 12 + (0.1, 0.3, 0.6))
z_dat, jasny = R.kalibruj(suchsi, jasny_den=None), R.kalibruj(suchsi)
den_jasno = {'volno': jasny['stred']['volno'], 'dest': 0, 'dest2': 0, 'snih': 0, 'mlha': 0, 'jasno': 1}
over('celý jasný den bez srážek a mlhy je +30 % proti běžnému dni', round(R.faktor(jasny, den_jasno, None), 4), 1.3)
over('jasno dál přidává, jen méně, než by dala data', 0 < jasny['koef']['jasno'] < z_dat['koef']['jasno'], True)
over('ostatní vlivy zůstanou z dat', abs(jasny['koef']['dest'] - z_dat['koef']['dest']) < 0.3, True)
over('když sucho samo dá víc než +30 %, jasno nic nepřidá (ani neubere)', R.kalibruj(uceni)['koef']['jasno'], 0.0)
over('koeficient jasna z cíle', round(R.jasno_pro_den({'dest': -1.4, 'dest2': -0.9, 'snih': -0.2, 'mlha': -0.9},
     {'dest': 0.05, 'dest2': 0.016, 'snih': 0.0, 'mlha': 0.023, 'jasno': 0.28}), 3), round((math.log(1.3) - (0.07 + 0.0144 + 0.0207)) / 0.72, 3))
over('kalibrace: šum', 0.05 < model['sigma'] < 0.15, True)
model_malo = R.kalibruj(uceni[:5])
over('málo dnů → výchozí odhady (jasno dopočítané)', model_malo['koef'],
     {**{k: R.PRIOR[k][0] for k in R.RYSY}, 'jasno': R.jasno_pro_den(R.vychozi_koef(), model_malo['stred'])})
spatne = R.kalibruj(umele_dny(200, {**PRAVDA, 'jasno': -0.5}))
over('jasno nesmí ubírat → 0', spatne['koef']['jasno'], 0.0)
snih_vic = R.kalibruj(umele_dny(300, {**PRAVDA, 'snih': -3.0, 'dest': -1.0, 'dest2': 0.0}))
over('sníh neubere víc než déšť', snih_vic['koef']['snih'] >= snih_vic['koef']['dest'] - 1e-9, True)
suchy = {'volno': model['stred']['volno'], 'dest': 0, 'dest2': 0, 'snih': 0, 'mlha': 0, 'jasno': model['stred']['jasno']}
proti_suchu = lambda **x: R.faktor(model, {**suchy, **x}, None) / R.faktor(model, suchy, None)  # noqa: E731
over('celý den liják: skoro nikdo (pod 15 % suchého dne), půl dne déšť zhruba třetina až polovina',
     (proti_suchu(dest=1, dest2=1) < 0.15, 0.3 < proti_suchu(dest=0.5, dest2=0.25) < 0.55), (True, True))
over('celý den silně sněží: auta celkem jezdí (nad 70 % suchého dne)', proti_suchu(snih=1) > 0.7, True)

zaklad = R.uroven(model, uceni)
pravy = 80 * math.exp(sum(PRAVDA[k] * model['stred'][k] for k in R.RYSY))
over('úroveň běžného dne (průměrné počasí a den) sedí na pravdu ±10 %', abs(zaklad / pravy - 1) < 0.1, True)
over('faktor průměrného dne je 1', round(R.faktor(model, {k: model['stred'][k] for k in R.RYSY}), 6), 1.0)
over('faktor je omezený mezemi', R.faktor(model, {'volno': 0, 'dest': 5, 'dest2': 25, 'snih': 0, 'mlha': 0, 'jasno': 0}), R.MEZE[0])
ov = R.overeni(uceni)
over('ověření: 60 dnů, s počasím menší chyba', (ov['dnu'], ov['chyba_s'] < ov['chyba_bez'] * 0.7), (60, True))

# ---------- Celý běh s umělými soubory ČHMÚ ----------
TED = utc(2026, 11, 30, 12, 7)
navst = {'na_den': 77.8, 'hodiny': [1] * 24, 'dny': [
    {'den': '2026-11-27', 'cely': True, 'hodin': 24, 'aut': 71},
    {'den': '2026-11-28', 'cely': True, 'hodin': 24, 'aut': 96},
    {'den': '2026-11-29', 'cely': True, 'hodin': 24, 'aut': 66},
    {'den': '2026-11-30', 'cely': False, 'hodin': 13, 'aut': 25}]}


def hodinova(wsi, den, prvky):
    zacatek = datetime.combine(den, datetime.min.time(), timezone.utc)
    return soubor(wsi, [(el, P_iso(zacatek + timedelta(hours=h)), v) for h in range(24) for el, v in prvky(h)])


P_iso = R.P.iso
soubory_chmu = {}
for d in (date(2026, 11, 26) + timedelta(days=i) for i in range(5)):
    prsi = d == date(2026, 11, 29)
    soubory_chmu[f'{H}1h-{R.KRALUPY}-{d:%Y%m%d}.json'] = hodinova(R.KRALUPY, d, lambda h, p=prsi: [('SRA1H', 1.0 if p else 0.0), ('E', 5)])
    soubory_chmu[f'{H}1h-{R.RUZYNE}-{d:%Y%m%d}.json'] = hodinova(R.RUZYNE, d, lambda h, p=prsi: [
        ('ww', 61 if p else 508), ('VV', 10), ('N', 8 if p else 4), ('SRA1H', 0.0)])
vypis_behu = {H: list(soubory_chmu), C: []}
nacteno = []


def cti(u, timeout=60):
    nacteno.append(u)
    return json.dumps(soubory_chmu[u]).encode()


v = R.spocitej(TED, {}, navst, vypis_behu.get, cti)
over('běh: dny počasí jen do včerejška', [d['den'] for d in v['dny']], ['2026-11-27', '2026-11-28', '2026-11-29'])
over('běh: deštivý den', (v['dny'][2]['dest'], v['dny'][2]['jasno']), (1.0, 0.0))
over('běh: suchý den má všech 24 hodin', (v['dny'][1]['dest'], v['dny'][1]['jasno'], v['dny'][1]['hodin']),
     (0.0, 0.5, 24))
over('běh: málo dnů → výchozí koeficienty (jasno dopočítané), úroveň z dat', (v['koef'], v['dnu'], v['uroven'] is not None), (
    {**{k: R.PRIOR[k][0] for k in R.RYSY}, 'jasno': round(R.jasno_pro_den(R.vychozi_koef(), v['stred']), 3)}, 3, True))
over('běh: parametry pro appku', (v['meze'], v['dest_plny_mm'], v['mlha_km'], v['spocitano']), ([0.05, 1.8], 0.5, 5, '2026-11-30'))
over('běh: soubory jen kolem chybějících dnů', len(nacteno), 10)
over('dnes už spočítané a nový den nepřibyl → nic', R.spocitej(TED + timedelta(hours=5), v, navst, vypis_behu.get, cti), None)
over('nová verze modelu se přepočítá hned', R.spocitej(TED + timedelta(hours=5), {**v, 'verze_modelu': 1}, navst, vypis_behu.get, cti) is not None, True)
znovu = R.spocitej(TED + timedelta(hours=5), v, navst, vypis_behu.get, cti, znovu=True)
over('--znovu přepočítá bez stahování', (znovu is not None, len(nacteno)), (True, 10))
nacteno.clear()
stara_verze = R.spocitej(TED + timedelta(hours=5), {**v, 'verze_rysu': 1}, navst, vypis_behu.get, cti)
over('jiná verze rysů: dny se spočítají znovu', (stara_verze['verze_rysu'], len(stara_verze['dny']), len(nacteno)), (R.VERZE_RYSU, 3, 10))
druhy_den = R.spocitej(TED + timedelta(days=1), v, {**navst, 'dny': navst['dny'][:3] + [{**navst['dny'][3], 'cely': True, 'hodin': 24, 'aut': 80}]},
                       vypis_behu.get, cti)
over('další den se stáhne jen nový den', [d['den'] for d in druhy_den['dny']][-1], '2026-11-30')
stary = R.spocitej(utc(2026, 12, 9, 12), v, {**navst, 'dny': navst['dny'] + [{'den': '2026-12-02', 'cely': True, 'hodin': 24, 'aut': 50}]},
                   lambda u: [], cti)
over('starý den bez dat ČHMÚ se označí a znovu nezkouší', {d['den']: d.get('neuplny') for d in stary['dny']}.get('2026-12-02'), True)
over('chybějící data jsou v chybách', any('chybí data ČHMÚ' in c for c in stary['chyby']), True)

# ---------- Předpověď proti měření ----------
over('hodina předpovědi jako v appce', [R.rysy_hodiny_predpovedi({'srazky': 0.2, 'snih': 0, 'mraky': 100, 'vid': 20000}),
     R.rysy_hodiny_predpovedi({'srazky': 0.4, 'snih': 0.3, 'mraky': 100}), R.rysy_hodiny_predpovedi({'srazky': 0, 'snih': 0, 'vid': 500, 'mraky': 25}),
     R.rysy_hodiny_predpovedi({'t': 3})], [
    {'dest': 0.4, 'snih': 0.0, 'mlha': 0.0, 'jasno': 0.0}, {'dest': 0.0, 'snih': 0.8, 'mlha': 0.0, 'jasno': 0.0},
    {'dest': 0.0, 'snih': 0.0, 'mlha': 0.9, 'jasno': 0.75}, {'dest': None, 'snih': None, 'mlha': None, 'jasno': None}])
pocasi_json = {'probehle': [{'cas': P_iso(utc(2026, 11, 29, 23) + timedelta(hours=i + 1)), 'srazky': 0, 'snih': 0, 'mraky': 25, 'vid': 30000}
                            for i in range(20)],
               'hodiny': [{'cas': P_iso(utc(2026, 11, 29, 23) + timedelta(hours=i + 1)), 'srazky': 0, 'snih': 0, 'mraky': 75} for i in range(18, 30)]}
pd = R.rysy_predpovedi_dnu(pocasi_json, [1] * 24)
over('rysy předpovědi po pražských dnech, probehle mají přednost', (sorted(pd), pd['2026-11-30']['hodin'], pd['2026-11-30']['jasno'], pd['2026-12-01']['hodin']),
     (['2026-11-30', '2026-12-01'], 24, 0.6667, 6))
dny_posun = [{'den': f'2026-11-{i + 1:02d}', 'dest': 0.1, 'snih': 0.0, 'mlha': 0.0, 'jasno': 0.3,
              'predpoved': {'dest': 0.15, 'snih': 0.0, 'mlha': None, 'jasno': 0.2}} for i in range(14)]
over('posun předpovědi od 14 dnů (mlha bez předpovědi ne)', R.posun_predpovedi(dny_posun), {'dest': 0.05, 'snih': 0.0, 'jasno': -0.1})
over('posun z méně dnů není', R.posun_predpovedi(dny_posun[:13]), None)
vp = R.spocitej(TED, {}, navst, vypis_behu.get, cti, pocasi={'probehle': [
    {'cas': P_iso(utc(2026, 11, 28, 23) + timedelta(hours=i + 1)), 'srazky': 2, 'snih': 0, 'mraky': 100} for i in range(24)]})
over('k uloženému dni se přidá předpověď (29. 11. pršelo)', [(d['den'], (d.get('predpoved') or {}).get('dest')) for d in vp['dny']],
     [('2026-11-27', None), ('2026-11-28', None), ('2026-11-29', 1.0)])

print(f'Testy provozu a počasí: {ok} v pořádku, {len(chyby)} chyb.')
if chyby:
    print('\n'.join(chyby))
    sys.exit(1)
