"""Build the NZ street overlay from a Geofabrik NZ PBF.
© OpenStreetMap contributors, Open Database Licence 1.0.
Run with uv run --with osmium python tools/nz-streets.py new-zealand-latest.osm.pbf
"""
import sys, time, json, gzip, math, collections, resource, hashlib
from pathlib import Path
import osmium as o
start=time.perf_counter()
def stamp(label):
 print(label,round(time.perf_counter()-start,2),'s',round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss/2**20),'MiB',flush=True)
from math import asinh, tan, radians
types='residential living_street unclassified primary secondary tertiary motorway trunk primary_link motorway_link trunk_link secondary_link tertiary_link pedestrian service footway path cycleway'.split()
proc=(o.FileProcessor(sys.argv[1]).with_locations('flex_mem').with_filter(o.filter.EntityFilter(o.osm.WAY)).with_filter(o.filter.TagFilter(*[('highway',t) for t in types])))
def xy(x,y):
    return round((.5+x/360)*2**26),round((.5-asinh(tan(radians(y)))/(2*math.pi))*2**26)
ways=collections.Counter()
flags=collections.Counter()
km=collections.Counter()
raw=0
data=collections.defaultdict(bytearray)
tile=8192 # z13
pad=32
def var(i):
 b=bytearray()
 while i>=128:
    b.append((i&127)|128);i>>=7
 b.append(i)
 return b
def zz(i):return var(i*2 if i>=0 else -2*i-1)
def add(k,pts,cat,width):
    a=data[k]
    a.extend(bytes([{'road':1,'service':2,'path':3}[cat],round(10*width),meta]))
    a.extend(var(len(pts)))
    x,y=k[0]*tile,k[1]*tile
    for u,v in pts:
        a.extend(zz(u-x));a.extend(zz(v-y));x,y=u,v
def record(points,kind,t,cat,width):
    global raw
    ways[cat]+=1;flags[kind]+=1;flags['points']+=len(points)
    if t.get('width'):flags[cat+'Width']+=1
    if t.get('surface'):flags[cat+'Surface']+=1
    if t.get('footway')=='sidewalk':flags['explicitSidewalk']+=1
    if cat=='road' and any(t.get(key) in ['both','yes','left','right'] for key in ('sidewalk','sidewalk:left','sidewalk:right','sidewalk:both')):flags['sidewalkOnRoad']+=1
    pts=[xy(x,y) for x,y in points]
    raw+=len(json.dumps([cat,width,*[v for pair in pts for v in pair]],separators=(',',':')))+1
    active={}
    length=0
    for (x,y),(u,v) in zip(pts,pts[1:]):
        if abs(x-u)>2**25:
            flags['wrap']+=1
            for k,s in active.items():add(k,s,cat,width)
            active={};continue
        length+=math.hypot(x-u,y-v)
        keys={(i,j) for i in range((min(x,u)-pad)//tile,(max(x,u)+pad)//tile+1) for j in range((min(y,v)-pad)//tile,(max(y,v)+pad)//tile+1)}
        for k in active.keys()-keys:add(k,active.pop(k),cat,width)
        for k in keys:
            if k not in active:active[k]=[(x,y)]
            active[k].append((u,v))
    for k,s in active.items():add(k,s,cat,width)
    metres=length*40075016.69/2**26*math.cos(radians(points[0][1]))
    km[cat]+=metres/1000
    if t.get('footway')=='sidewalk':km['sidewalk']+=metres/1000
    if kind=='path' and not t.get('surface'):km['unspecifiedPath']+=metres/1000
    if cat=='road' and not t.get('width'):km['withoutWidth']+=metres/1000
stamp('initialise')
for w in proc:
    if len(w.nodes)<2 or not w.nodes[0].location.valid():continue
    t=w.tags
    if t.get('tunnel','no')!='no' or t.get('bridge','no')!='no' or t.get('area')=='yes' or t.get('access')=='private' or t.get('service') in ('driveway','parking_aisle') or t.get('surface') in ('unpaved','gravel','grass','dirt','ground','sand'):continue
    points=[(n.lon,n.lat) for n in w.nodes if n.location.valid()]
    if len(points)<2:continue
    kind=t['highway']
    try: width=float(t.get('width','0').strip(' m'))
    except ValueError: width=0
    lanes=t.get('lanes','')
    if kind in ['footway','cycleway','path','pedestrian']: cat='path'; default=1.55
    elif kind=='service':cat='service';default=4.2
    else:
        cat='road'
        default=6.6 if kind in ['residential','living_street','unclassified'] else 8.4
        if lanes.isdigit():default=3.2*int(lanes)+.5
    width=round(min(14,max(1,width or default)),1)
    # Conservative alternative. Retain untagged footways only if explicitly
    # mapped as sidewalks, crossings or accompanied by paving information.
    surf=t.get('surface')
    sealed=surf in ('asphalt','concrete','concrete:plates','concrete:lanes','paved','paving_stones','sett','cobblestone','chipseal','bricks')
    if surf and not sealed:continue
    if cat=='path' and not sealed and t.get('footway') not in ('sidewalk','crossing'):continue
    meta=(int(sealed)<<7) | (int(bool(t.get('width')))<<6) | (int(t.get('footway')=='sidewalk')<<5) | (int(t.get('sidewalk') in ('both','left','yes') or t.get('sidewalk:left')=='yes')<<4) | (int(t.get('sidewalk') in ('both','right','yes') or t.get('sidewalk:right')=='yes')<<3) | (int(kind=='cycleway')<<2) | (int(kind in ('motorway','trunk','primary'))<<1) | int(t.get('footway')=='crossing')
    record(points,kind,t,cat,width)
stamp('extract and tile')
print(ways,flags,km,'rawJSON',raw,'tiles',len(data),flush=True)
sizes={}
pack=bytearray()
index={}
for k,a in sorted(data.items()):
    b=gzip.compress(a,compresslevel=6,mtime=0)
    sizes[k]=len(b)
    index[str(k[0])+'_'+str(k[1])]=[len(pack),len(b)]
    pack.extend(b)
stamp('compression')
idx=json.dumps(index,separators=(',',':')).encode()
print('pack',len(pack),'index',len(idx),'compactindex',12*len(sizes),'uncompressed binary',sum(map(len,data.values())))
def getbyte(a,k):
    n=s=0
    while True:
        c=a[k];k+=1;n|=(c&127)<<s
        if c<128:return n,k
        s+=7
def decode(a):
    k=0;count=0
    while k<len(a):
        assert a[k] in (1,2,3) and 10<=a[k+1]<=140
        n,k=getbyte(a,k+3)
        assert n>=2
        for i in range(n*2):v,k=getbyte(a,k)
        count+=1
    assert k==len(a)
    return count
records=0
for k,a in data.items():
    o,l=index[str(k[0])+'_'+str(k[1])]
    g=gzip.decompress(pack[o:o+l]);assert g==a
    records+=decode(g)
stamp('verify')
print('records inc overlaps',records)
s=sorted(sizes.values())
print('quantiles',[s[int(q*(len(s)-1))] for q in (.5,.9,.95,.99,1)])

out=Path('.cache/streets')
out.mkdir(parents=True,exist_ok=True)
name=hashlib.sha256(pack).hexdigest()[:32]
(out/(name+'.bin')).write_bytes(pack)
(out/'streets-index.json').write_text(json.dumps({
    'packs':[name],'tiles':{k:[0,*v] for k,v in index.items()}
},separators=(',',':'))+'\n')
