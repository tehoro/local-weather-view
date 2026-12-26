import archive,json,datetime as dt
from model import surface
from pathlib import Path
Path('surface-examples').mkdir(exist_ok=True)
archive.PL=[]
archive.FIX=['172_lsm']
for path in (Path(__file__).resolve().parents[1]/'examples').glob('*.json'):
 d=json.loads(path.read_text())
 lat,lon=d['lat'],d['lon']
 dest=Path('surface-examples')/path.name
 if dest.exists():continue
 times=[dt.datetime.fromtimestamp(d['start']/1000,dt.timezone.utc)+dt.timedelta(hours=i) for i in range(25)]
 obs,stats=archive.extract(lat,lon,times,10)
 d['surfaces']=[surface(lat,lon,f) for f in obs]
 print(path,stats,flush=True)
 dest.write_text(json.dumps(d,separators=(',',':')))
