import base64,gzip,time,resource,math,datetime as dt
from model import encode_hour,surface
from archive import extract

def run(event,context):
    lat,lon,axis=[float(event[k]) for k in ('lat','lon','axis')]
    hours=event['hours']
    assert -85<=lat<=85 and -180<=lon<=180 and 0<=axis<=360
    assert 1<=len(hours)<=6 and all(type(k)==int and 0<=k<=52 for k in hours)
    minutes=event['minutes']
    assert minutes in (30,60)
    start=dt.datetime.fromtimestamp(event['start']/1000,dt.timezone.utc)
    times=[start+dt.timedelta(minutes=k*minutes) for k in hours]
    assert min(times)>=dt.datetime(1940,1,1,6,tzinfo=dt.timezone.utc) and max(times)<=dt.datetime(2026,9,1,6,tzinfo=dt.timezone.utc)
    unique=set()
    moments=[]
    for d in times:
        left=d.replace(minute=0,second=0,microsecond=0)
        f=(d-left).total_seconds()/3600
        right=left+dt.timedelta(hours=int(f>0))
        unique.update((left,right))
        moments.append((left,right,f))
    assert len(unique)<=8
    ticks=sorted(unique)
    radius=max(10,math.ceil(1.65/math.cos(math.radians(lat)))+4)
    # Latitude only spans about 45 km. Keep the longitude margin at high latitudes.
    t0=time.monotonic()
    arrays,metrics=extract(lat,lon,ticks,radius)
    obs=dict(zip(ticks,arrays))
    t1=time.monotonic()
    frames=[]
    for h,(left,right,f) in zip(hours,moments):
        fields=obs[left] if not f else {k:v*(1-f)+obs[right][k]*f for k,v in obs[left].items()}
        raw,profile,values=encode_hour(lat,lon,axis,fields)
        assert len(raw)==1536000 and len(profile)==19602
        data=gzip.compress(raw+profile,compresslevel=3,mtime=0)
        frames.append(dict(hour=h,values=values,surface=surface(lat,lon,fields),data=base64.b64encode(data).decode()))
    metrics.update(encode=time.monotonic()-t1,compute=time.monotonic()-t0,rss=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss)
    return dict(metrics=metrics,frames=frames)
