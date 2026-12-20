"""Build 3 degree VIIRS tiles. uv run --with rasterio python tools/night-lights.py CACHE DEST"""
import gzip,sys,urllib.request
from pathlib import Path
import numpy as np
import rasterio
cache,dest=map(Path,sys.argv[1:])
for folder in (cache,dest):folder.mkdir(exist_ok=True,parents=True)
base='https://assets.science.nasa.gov/content/dam/science/esd/eo/images/imagerecords/144000/144897/'
for name in ['D2','A1','B1','C1','D1','A2','B2','C2']:
 path=cache/(name+'.tif')
 if not path.exists():urllib.request.urlretrieve(base+'BlackMarble_2016_'+name+'_geo_gray.tif',path)
 with rasterio.open(path) as src:
  assert src.shape==(21600,21600) and abs(src.res[0]*240-1)<1e-6
  x=round((180+src.bounds.left)/3)
  y=round((90-src.bounds.top)/3)
  print(name,x,y,flush=True)
  for j in range(30):
   row=src.read(1,window=((720*j,720*j+720),(0,21600)))
   # Remove the faintest background, retaining small settlements.
   row[row<4]=0
   for i in range(30):
    tile=dest/f'{x+i}-{y+j}.bin'
    tile.write_bytes(gzip.compress(row[:,720*i:720*i+720].tobytes(),compresslevel=4,mtime=0))
