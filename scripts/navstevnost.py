#!/usr/bin/env python3
"""Návštěvnost z kamer po dnech (MyckaCam /api/stav) → navstevnost.json pro spotřebu RIMu a trend provozu.

Spouští ho GitHub Actions každou hodinu (.github/workflows/data.yml). MyckaCam čtení z jiné stránky nedovolí,
proto data připravuje GitHub. Soubor drží historii: dny z MyckaCam (posledních 30) se slučují s tím, co už v souboru je.
U každého dne: aut = příjezdy, hodin = kolik hodin dne mají kamery data (podle hodinové osy posledních 48 h),
cely = měřeno všech 24 hodin. Den s výpadkem kamer appka v odhadu spotřeby nahradí průměrem.

MyckaCam pouští jen s přístupem: adresa s klíčem je v tajném údaji repozitáře MYCKACAM_STAV. Do kódu nepatří,
repozitář je veřejný. Bez něj se zkusí obyčejná adresa.

    python scripts/navstevnost.py
"""
import json
import os
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ZDROJ = os.environ.get('MYCKACAM_STAV', '').strip() or 'https://myckacam.nextup.workers.dev/api/stav'
KOREN = Path(__file__).resolve().parent.parent
VYSTUP = KOREN / 'navstevnost.json'
UA = 'mycka-servis (https://github.com/myckakralupy-coder/mycka-servis)'
MAX_DNU = 400


def stahni():
    with urllib.request.urlopen(urllib.request.Request(ZDROJ, headers={'User-Agent': UA}), timeout=60) as r:
        return json.loads(r.read())


def sloucit(minule, stav, ted=None):
    """Nový obsah navstevnost.json z minulého souboru a odpovědi MyckaCam /api/stav."""
    ted = ted or datetime.now(timezone.utc)
    aktualizovano = str(stav.get('aktualizovano') or '')[:19]  # pražský čas, jak ho posílá MyckaCam
    dnes = aktualizovano[:10]
    # Kolik hodin každého dne mají kamery data (hodinová osa příjezdů za posledních 48 h).
    hodin_dne = {}
    osa = [x for x in stav.get('auta_osa') or [] if x.get('pocet') is not None and x.get('cas')]
    for x in osa:
        hodin_dne[x['cas'][:10]] = hodin_dne.get(x['cas'][:10], 0) + 1
    # Den, kterým osa začíná (např. od poledne předevčírem), není pokrytý celý – jeho hodiny se nepočítají.
    zacatek_osy = min((x['cas'][:13] for x in osa), default=None)
    if zacatek_osy and not zacatek_osy.endswith('T00'):
        hodin_dne.pop(zacatek_osy[:10], None)
    dny = {d['den']: dict(d) for d in (minule or {}).get('dny') or [] if d.get('den')}
    for d in stav.get('dny') or []:
        den, aut = d.get('den'), d.get('prijezdy')
        if not den or aut is None:
            continue
        stary = dny.get(den)
        if den == dnes:
            hodin = min(24, hodin_dne.get(den) or int(aktualizovano[11:13] or 0) + 1)
            cely = False
        elif den in hodin_dne:
            hodin = min(24, hodin_dne[den])
            cely = hodin >= 24
        elif stary:
            hodin, cely = stary.get('hodin', 24), stary.get('cely', True)
        else:
            hodin, cely = 24, True
        dny[den] = {'den': den, 'cely': cely, 'hodin': hodin, 'aut': int(aut)}
    seznam = sorted(dny.values(), key=lambda d: d['den'])[-MAX_DNU:]
    na_den = (stav.get('dnes') or {}).get('prumer_aut_den')
    if not na_den:
        cele = [d['aut'] for d in seznam[-30:] if d['cely']]
        na_den = sum(cele) / len(cele) if cele else (minule or {}).get('na_den')
    # Průběh dne (auta po hodinách, průměr): z minula; když chybí, z obsazenosti po hodinách v MyckaCam.
    hodiny = (minule or {}).get('hodiny')
    if not (isinstance(hodiny, list) and len(hodiny) == 24):
        profil = {int(x['h']): float(x['prumer']) for x in stav.get('profil') or [] if 'h' in x and 'prumer' in x}
        soucet = sum(profil.values())
        hodiny = [round((na_den or 0) * profil.get(h, 0) / soucet, 2) if soucet else 0 for h in range(24)]
    return {
        'verze': 1, 'vytvoreno': ted.strftime('%Y-%m-%dT%H:%M:%SZ'), 'zdroj': 'MyckaCam',
        'aktualizovano': aktualizovano, 'na_den': round(float(na_den), 1) if na_den else None,
        'hodiny': hodiny, 'dny': seznam,
    }


def main():
    try:
        minule = json.loads(VYSTUP.read_text(encoding='utf-8'))
    except Exception:
        minule = {}
    novy = sloucit(minule, stahni())
    VYSTUP.write_text(json.dumps(novy, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    posledni = novy['dny'][-1] if novy['dny'] else None
    print(f'navstevnost.json: {len(novy["dny"])} dnů, průměr {novy["na_den"]} aut/den, poslední {posledni}', file=sys.stdout)


if __name__ == '__main__':
    main()
