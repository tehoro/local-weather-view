"""Build night.bin with uv run --with OpenEXR --with numpy python tools/night-atlas.py.
Run in a scratch directory. Source files and generated tiles stay outside Git.
"""
from pathlib import Path
import gzip,itertools,math,json,urllib.request
import OpenEXR,numpy as np

# Milky Way map without the bright Hipparcos stars. NASA SVS / Ernie Wright,
# Deep Star Maps 2020 https://svs.gsfc.nasa.gov/4851/
if not Path('milky.exr').exists():
    urllib.request.urlretrieve('https://assets.science.nasa.gov/content/dam/science/cds/svs/a000000/a004800/a004851/milkyway_2020_4k.exr','milky.exr')
if not Path('stars.6.json').exists():
    urllib.request.urlretrieve('https://raw.githubusercontent.com/ofrohn/d3-celestial/master/data/stars.6.json','stars.6.json')
rgb=OpenEXR.File('milky.exr').channels()['RGB'].pixels.astype('f')
assert rgb.shape==(2048,4096,3)
flux=rgb @ np.array([.26,.64,.10],dtype='f')
luminance=np.round(255*np.sqrt(np.clip(flux,0,1))).astype('u1')
# XHIP positions via D3 Celestial. Include a halo around each unit vector
# so a star's point spread function is continuous across bins.
bins=[[] for i in range(32768)]
for star in json.load(open('stars.6.json'))['features']:
    a,b=np.deg2rad(star['geometry']['coordinates'])
    m=star['properties']['mag']
    xyz=np.array([math.cos(a)*math.cos(b),math.sin(a)*math.cos(b),math.sin(b)])
    for i,j,k in itertools.product(*(range(max(0,int(t-.36)),min(32,int(t+.36)+1)) for t in (xyz+1)*16)):
        bins[i+j*32+k*1024].append([*xyz,m])
index=np.cumsum([0]+list(map(len,bins)),dtype='<u4')
data=np.array(list(itertools.chain.from_iterable(bins)),dtype='<f4')
blob=luminance.tobytes()+index.tobytes()+data.tobytes()
assert len(blob)==8910420, 'Check catalog and GPU buffer layout'
Path('night.bin').write_bytes(gzip.compress(blob,compresslevel=3,mtime=0))
