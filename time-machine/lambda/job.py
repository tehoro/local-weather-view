# Each signed AWS invocation returns metadata and uses separate HDF5
# library locks. Storing each batch in R2 avoids Lambda response size limits.
import concurrent.futures,subprocess,sys,json,os,re,urllib.request,time,threading
from handler import run as extract
def execute(event,context):
 if 'destination' not in event:return extract(event,context)
 dest=event.pop('destination')
 key,run,grant=(dest[k] for k in ('key','run','grant'))
 assert re.fullmatch('[0-9a-f]{64}',key) and re.fullmatch('[0-9a-f]{16}',run)
 assert re.fullmatch(r'\d{10}\.[a-f0-9]{64}',grant)
 def put(path,data):
  body=json.dumps(data,separators=(',',':'),allow_nan=False).encode()
  for attempt in range(3):
   try:
    req=urllib.request.Request('https://REPLACE_WITH_RELAY_HOST/replay/'+key+'/'+path,data=body,headers={'Authorization':'Bearer '+grant,'Content-Type':'application/octet-stream','User-Agent':'TimeMachine/3'},method='PUT')
    with urllib.request.urlopen(req,timeout=12) as r:assert r.status==204
    return
   except Exception:
    if attempt==2:raise
    time.sleep(.25*(attempt+1))
 t=time.monotonic()
 i=event.pop("part")
 assert type(i)==int and 0<=i<10
 try:
  frames=extract(event,context)['frames']
  assert [f['hour'] for f in frames]==event['hours']
  put(run+'/'+str(i),frames)
  return dict(state='ready',part=i,hours=event['hours'],elapsed=round(time.monotonic()-t,2))
 except Exception as e:
  return dict(state='error',reason=str(e)[:200])
