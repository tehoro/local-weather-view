"""Build public map labels from GeoNames country downloads (CC BY).
Run from the repo root. Remove .cache/peaks to refresh the source files.
"""
import json
import socket
import re
import urllib.request
import zipfile
from pathlib import Path

socket.setdefaulttimeout(120)  # Bound every download.

cache = Path(".cache/peaks")
cache.mkdir(exist_ok=True, parents=True)
# Give recognisable summits priority over neighbouring peaks at small scales.
priority = [2191423, 2192136, 2659729, 3181986, 6249360, 6248901, 2777697,
            2760454, 2660928, 2660209, 6226812, 6226817, 2181817]
for region, countries in [('nz','NZ'), ('eu','CH AT IT FR DE SI LI CZ BE LU HR MC SM HU SK ES AD')]:
    rows = []
    for country in countries.split():
        path = cache / (country + '.zip')
        if not path.exists():
            urllib.request.urlretrieve('https://download.geonames.org/export/dump/' + path.name, path)
        with zipfile.ZipFile(path) as z, z.open(country+'.txt') as source:
            for line in source:
                fields = line.decode().split('\t')
                if fields[7] not in ('MT', 'PK', 'VLC') and not (
                    country == 'NZ' and fields[7] == 'HLL' and
                    (fields[1].startswith('Mount ') or float(fields[16]) > 500)):
                    continue
                uid, name = int(fields[0]), fields[1]
                y, x = map(float, fields[4:6])
                if not ((-49<=y<=-33 and 165<=x<=180) if region=='nz' else
                        (42<=y<=50.52 and -.84<=x<=17.72)):
                    continue
                if uid == 2191423:
                    # GeoNames rounded to arc minutes. Summit per ClimbNZ
                    # https://climbnz.org.nz/nz/ni/taranaki/taranaki-maunga
                    name,y,x = 'Taranaki Maunga',-39.29587,174.06381
                if uid in (2180968,2183134,2186129,2193757):
                    continue
                score = 100000-priority.index(uid) if uid in priority else int(fields[15] or fields[16])
                rows.append((score,name,y,x))
    peaks, seen = [], {}
    for score,name,y,x in sorted(rows,reverse=True):
        key=re.sub(r'^(mount |mt |monte )','',name.casefold())
        near=seen.setdefault(key,[])
        if any(abs(y-a)<.015 and abs(x-b)<.02 for a,b in near):
            continue
        near.append((y,x))
        peaks.append([name,y,x])
    print(region,len(peaks),peaks[:9])
    Path('selector/peaks-'+region+'.json').write_text(
        json.dumps(peaks, ensure_ascii=False, separators=(',',':')).replace('],[','],\n[')+'\n')
