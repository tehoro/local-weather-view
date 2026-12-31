from pathlib import Path
import requests,concurrent.futures as cf,gzip
def fetch(pair):
 f,u=pair
 if Path(f).exists():return
 for i in range(3):
  try:
   r=requests.get(u,timeout=70);r.raise_for_status()
   b=r.content
   if f[0] in 'ho' and f[1].isdigit():
    assert b[:4]==f[1:5].encode()
    b=gzip.compress(b,2)
   Path(f).write_bytes(b);print(f,len(b));return
  except Exception as e:
   if i==2: print('FAILED',f,str(e)[:70])
base='https://spdf.gsfc.nasa.gov/pub/data/omni/'
jobs=[('omni2.txt',base+'low_res_omni/omni2.text')]
for season in ['winter','spring','summer','fall']:
 for tp in ['diff','wave','mono']:
  for n in [tp,'prob_b_'+tp,tp+'_n']:
   f=season+'_'+n+'.txt'
   jobs.append((f,'https://raw.githubusercontent.com/helioforecast/auroramaps/master/data/premodel/'+f))
for y in range(2026,1962,-1):
 jobs.append((f'o{y}.gz',base+f'low_res_omni/omni2_{y}.dat'))
 if y>=1981:
  jobs.append((f'h{y}.gz',base+f'high_res_omni/omni_5min{y}.asc'))
with cf.ThreadPoolExecutor(3) as ex:list(ex.map(fetch,jobs))
