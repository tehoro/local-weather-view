"""Single NOAA HRRR 3km native model-level regional extraction. No publication."""
import sys, subprocess, hashlib, time, json
from pathlib import Path
import numpy as np
import eccodes as ec

base="https://noaa-hrrr-bdp-pds.s3.amazonaws.com/hrrr.20261217/conus/hrrr.t12z.wrfnatf"
native="PRES CLMR CIMIXR RWMR SNMR GRLE FRACCC HGT TMP SPFH UGRD VGRD VVEL".split()
ground="HGT SNOD PRATE CSNOW CRAIN ASNOW".split()
def get(url,path):
    subprocess.run(["curl","-fsSL","--retry","4","--retry-all-errors","--max-time","240",url,"-o",path],check=True)
def run(h):
    start=time.monotonic()
    name=f"f{h:02d}"
    url=base+f"{h:02d}.grib2"
    get(url+".idx","fields.idx")
    get(url,"fields.grib2")
    mid=time.monotonic()
    size=Path("fields.grib2").stat().st_size
    print(name, "download", size, "bytes in", round(mid-start,1), "s")
    out={}
    meta=dict(source=url,xy=[528,464],width=256,height=256,levels="1-50 in NOAA hybrid order",units={})
    with open("fields.grib2","rb") as fp:
        for line in Path("fields.idx").read_text().splitlines():
            _,offset,cycle,var,level,step,*_=line.split(":")
            assert cycle=="d=2026121712"
            k=None
            if "hybrid" in level and var in native:
                key=var
                k=int(level.split()[0])-1
            elif level=="surface" and var in ground:
                key=var+"_sfc"
            elif level=="surface" and var in ("APCP","WEASD") and step.startswith(f"{h-1}-{h} hour acc"):
                key=var+"_hourly"
            elif (level=="2 m above ground" and var in ("TMP","DPT")) or (level=="10 m above ground" and var in ("UGRD","VGRD")):
                key=var+"_sfc"
            else:
                continue
            fp.seek(int(offset))
            gid=ec.codes_grib_new_from_file(fp)
            try:
                value=lambda field: ec.codes_get(gid,field)
                if not out:
                    meta["grid"]={f:value(f) for f in "Nx Ny scanningMode latitudeOfFirstGridPointInDegrees longitudeOfFirstGridPointInDegrees LoVInDegrees Latin1InDegrees Latin2InDegrees DxInMetres DyInMetres".split()}
                    assert value("Nx")==1799 and value("Ny")==1059 and value("scanningMode")==64
                if key not in out:
                    meta["units"][key]=value("units")
                    if k is not None:
                        out[key]=np.full((50,256,256),np.nan,dtype="f4")
                slab=ec.codes_get_values(gid).reshape(1059,1799)[464:720,528:784]
                if k is not None:
                    out[key][k]=slab
                else:
                    out[key]=slab.astype("f4")
            finally:
                ec.codes_release(gid)
    assert len(out)==len(native)+12, list(out)
    assert all(np.isfinite(a).all() for a in out.values())
    assert np.all(np.diff(out["HGT"],axis=0)>0)
    assert 1300<out["HGT_sfc"][131,151]<2200
    if h==1: print(meta)
    path=name+".npz"
    np.savez_compressed(path,metadata=json.dumps(meta),**out)
    with np.load(path,allow_pickle=False) as check:
        assert all(np.array_equal(a,check[key]) for key,a in out.items())
    subprocess.run(["openssl","cms","-encrypt","-binary","-aes256","-in",path,"-out",path+".der","-outform","DER","tools/hrrr-recipient.pem"],check=True)
    print("CHECK",name,size,Path(path).stat().st_size,round(time.monotonic()-start,2),hashlib.sha256(Path(path).read_bytes()).hexdigest())
    print("Denver, Boulder",out["TMP_sfc"][120,158],out["TMP_sfc"][131,151])
first=int(sys.argv[1])
for hour in (first, first+1):
    run(hour)
