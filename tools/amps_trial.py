"""One private Ross Island AMPS WRF d05 forecast. Do not advance any operational pointer."""
import concurrent.futures as pool
import hashlib, json, os, time, threading
from pathlib import Path
import numpy as np
import requests, eccodes as ec
from isal import igzip
from temperature import encode_temperature
from wind_tiles import encode

RUN = "2026121800"
SRC = f"https://www2.mmm.ucar.edu/rt/amps/wrf_grib/{RUN}/{RUN}_WRF_d5_f"
DEST = f"https://lwv-amps-trial.neilgordon.workers.dev/{RUN}/"
PRESS = [100,150,200,250,300,400,500,600,700,800,850,875,900,925,950,975,1000]
HOURS = list(range(1,40))
local = threading.local()

def request(url, data=None):
    if not hasattr(local,"client"):
        local.client=requests.Session()
    for k in range(5):
        try:
            if data is None:
                r=local.client.get(url,timeout=(15,180))
            else:
                assert url.startswith(DEST)
                r=local.client.put(url,headers={"Authorization":"Bearer "+os.environ["AMPS_TRIAL_WRITE"],
                    "X-Checksum":hashlib.sha256(data).hexdigest()},data=data,timeout=60,allow_redirects=False)
            r.raise_for_status()
            if data is not None and r.text!=str(len(data)): raise ValueError("Short upload")
            return r.content
        except (requests.RequestException, ValueError) as e:
            print(url,str(e)[:120],flush=True)
            if k==4:raise
            time.sleep(2**k)

def compress(x):
    return igzip.compress(x,compresslevel=2,mtime=0)

def process(h):
    url=SRC+f"{h:03d}"
    idx=request(url+".idx").decode().splitlines()
    offsets={}
    for line in idx:
        f=line.split(":")
        assert f[2]=="d="+RUN[2:]
        if f[3]=="APCP" and f[7:10]!=["TR=4",f"P1={h-1}",f"P2={h}"]:continue
        offsets[f[3],f[11]]=int(f[1])
    raw=request(url+".grb")
    assert raw.endswith(b"7777")
    def get(var,lev="sfc",ix=None):
        off=offsets[var,lev]
        size=int.from_bytes(raw[off+4:off+7],"big")
        g=ec.codes_new_from_message(raw[off:off+size])
        try:
            assert ec.codes_get(g,"dataDate")==int(RUN[:8]) and ec.codes_get(g,"dataTime")==0
            if var in ("UGRD","VGRD"): assert ec.codes_get(g,"uvRelativeToGrid")==1
            a=ec.codes_get_values(g)
            assert len(a)==768*900
            return a.astype("f4") if ix is None else a[ix].astype("f4")
        finally:ec.codes_release(g)
    lat,lon=get("NLAT"),get("ELON")
    ix=np.flatnonzero((lat>=-79)&(lat< -76)&(lon>=162)&(lon<173))
    lat,lon=lat[ix],lon[ix]
    n=len(ix)
    assert 50000<n<200000
    def read(v,l="sfc"):return get(v,l,ix)
    z0=np.rint(read("HGT")).clip(0,5000).astype("<i2")
    land=(read("LAND")>.5).astype("u1")
    assert 3000<z0.max()<4200
    c,s=np.cos(np.radians(lon-180)),np.sin(np.radians(lon-180))
    def wind(l):
        u,v=read("UGRD",l),read("VGRD",l)
        return c*u-s*v,s*u+c*v
    low="2 m above gnd"
    t=read("TMP",low)-273.15
    u,v=wind("10 m above gnd")
    total=np.maximum(read("APCP"),0)
    # Hourly APCP has no phase partition. Estimate using near-surface temperature.
    solid=total*np.clip((2-t)/2,0,1)
    series=np.array([t,u,v,total-solid,solid],dtype="<f2")
    zero=np.zeros_like(t)
    surface=np.array([t,u,v,zero,zero,zero,zero,solid],dtype="<f2")
    assert np.isfinite(series).all() and np.max(np.abs(t))<95 and total.max()<200
    z=np.empty((18,n),"<u2")
    cloud,snow,temp,rain=[np.empty_like(z,dtype="u1") for _ in range(4)]
    def enc(a):return np.rint(20*np.log1p(1e4*np.maximum(a,0))).clip(0,255).astype("u1")
    for i,p in enumerate(PRESS+[None]):
        l=f"{p} mb" if p else low
        a=read("HGT",l) if p else z0+2
        above=a>z0+2
        z[i]=np.maximum(z0+2,np.rint(a))
        T=read("TMP",l)
        rho=(p*100 if p else read("PRES"))/(287.05*T)*1000
        temp[i]=encode_temperature(T)
        cloud[i]=enc(rho*(read("CLWMR",l)+.23*read("ICMR",l)))
        snow[i]=enc(rho*read("SNMR",l))
        rain[i]=enc(rho*read("RWMR",l))
    for a in (cloud,snow,rain,temp):
        np.copyto(a,a[-1:],where=z==z[-1])
    assert (z[:-1]>=z[1:]).all() and z.max()<22000
    w=np.empty((9,n),"f4")
    for j,level in enumerate([850,600,300]):
        l=f"{level} mb"
        w[j]=z[PRESS.index(level)]/1000
        w[3+2*j:5+2*j]=np.where(w[j]>(z0+2)/1000,wind(l),[u,v])
    assert np.abs(w).max()<180
    names=[]
    key=1000*np.floor(lat)+np.floor(lon)
    for k in np.unique(key):
        b=np.flatnonzero(key==k)
        x,y=int(lon[b[0]]),int(np.floor(lat[b[0]]))
        name=f"{x}_{y}"
        names.append(name)
        frame=compress(b"".join(a[...,b].tobytes() for a in (lat,lon,z0,land,z,surface,cloud,snow,temp,rain)))
        Path(f"{h}-{name}").write_bytes(frame)
        code=np.floor((lon[b]-x)*10)+10*np.floor((lat[b]-y)*10)
        cells,bins,counts=np.unique(code,return_inverse=True,return_counts=True)
        rows=np.zeros((len(cells),10),"f4")
        rows[:,0]=cells
        np.add.at(rows[:,1:],bins,w[:,b].T)
        rows[:,1:]/=counts[:,None]
        np.save(f"{h}-{name}.wind",rows)
        Path(f"{h}-{name}.series").write_bytes(series[:,b].tobytes())
    scott=np.argmin(((lon-166.76)*.21)**2+(lat+77.85)**2)
    print("Hour",h,"cells",n,"Scott Base: T,U,V,rain,snow",series[:,scott].tolist(),"cloud",int(cloud[:,scott].max()),"max precipitation",float(total.max()),flush=True)
    return names,len(raw),hashlib.sha256(ix.tobytes()+lat.tobytes()+lon.tobytes()).hexdigest()

def upload(name):
    wind=np.stack([np.load(f"{h}-{name}.wind.npy") for h in HOURS])
    rows=np.column_stack([wind[0,:,0],wind[:,:,1:4].mean(0),wind[:,:,4:].transpose(1,0,2).reshape(wind.shape[1],-1)])
    series=compress(b"".join(Path(f"{h}-{name}.series").read_bytes() for h in HOURS))
    total=0
    for part in [*HOURS,"series","wind"]:
        data=series if part=="series" else encode(rows) if part=="wind" else Path(f"{part}-{name}").read_bytes()
        request(DEST+f"{part}/{name}.bin",data)
        total+=len(data)
    print("Verified",name,total,flush=True)
    return total

if __name__=="__main__":
    with pool.ThreadPoolExecutor(3) as executor:
        results=list(executor.map(process,HOURS))
    tiles=results[0][0]
    assert all(r[0]==tiles and r[2]==results[0][2] for r in results)
    with pool.ThreadPoolExecutor(8) as executor:
        size=sum(executor.map(upload,tiles))
    manifest=dict(run=RUN,model="amps",levels=18,tileDegrees=1,spacingKm=.89,minutes=60,steps=HOURS,
        tiles=tiles,hourlyGrid=True,precipitationProfiles=True,wind="f16",source="NSF NCAR AMPS Polar WRF d05",
        packedBytes=size,inputBytes=sum(r[1] for r in results))
    request(DEST+"manifest.json",json.dumps(manifest).encode())
    print(manifest)
