"""One independent 36h diagnostic overlay. Never update production pointers."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import gzip, json, tempfile, time
import numpy as np
import icon_nz as nz
from icon_nz import dwd
from export_icon_eu import partition, write_tiles
from fields import pack, send

RUN = "2026121800"
LEVELS = (115,110,106,100,96,90,84,78,72,66)
ICE = tuple(range(88,55,-3))
SINGLE = "CLCL CLCM CLCH HBAS_CON HTOP_CON TQC TQI TQC_DIA TQI_DIA RAIN_CON".split()
dwd.SHORT.update({k:k for k in SINGLE[:-1]}, CLC="ccl")


def encode(x, scale=1000):
    return np.rint(25*np.log1p(np.maximum(x,0)*scale)).clip(0,255).astype("u1")


def build():
    started = time.monotonic()
    size = total = 0
    grid = indices = None
    def get(key):
        name, _, lev = key.partition("-")
        level = int(lev) if lev else None
        url = dwd.prefix(name,level).replace("/icon-eu/", "/icon/")+dwd.stamp(RUN)+f"/s/PT{hour:03}H00M.grib2"
        raw = dwd.fetch(url)
        ident, x = dwd.decode(raw,RUN,hour,name,level,nz.POINTS)
        return key, ident, len(raw), x if indices is None else x[indices]

    jobs = SINGLE+[f"CLC-{k}" for k in LEVELS]+[f"QI-{k}" for k in ICE]
    with ThreadPoolExecutor(5) as pool, tempfile.TemporaryDirectory() as tmp:
        for hour in range(37):
            data = {}
            for k, ident, length, x in pool.map(get,jobs if hour else ["CLAT","CLON"]):
                if grid is None: grid = ident
                if grid != ident: raise ValueError("Grid changed")
                total += length
                data[k] = x
            if not hour:
                lat, lon = data["CLAT"],data["CLON"]
                indices = np.r_[nz.subset(lat,lon),nz.australia(lat,lon)]
                groups = {}
                for model, ix in [("iconz",nz.subset(lat,lon)),("iconau",nz.australia(lat,lon))]:
                    tiles = partition(lat[ix],lon[ix])
                    if model=="iconau":
                        tiles = {k:v+len(indices)-len(ix) for k,v in tiles.items()}
                    root = f"{model}/{RUN}/"
                    m = json.loads(send(root+"manifest.json"))
                    if set(m["tiles"]) != set(tiles) or m["steps"] != list(range(1,37)): raise ValueError(model)
                    for name in list(tiles)[::50]:
                        raw = gzip.decompress(send(root+"grid/"+name+".bin"))
                        coords = np.frombuffer(raw,"<f4",len(tiles[name])*2).reshape(2,-1)
                        if not np.allclose(coords,[lat[indices[tiles[name]]],lon[indices[tiles[name]]]],rtol=0,atol=1e-5): raise ValueError(name)
                    groups[root] = tiles
                before = 0
                continue
            cover = np.stack([np.rint(data[k]).clip(0,100).astype("u1") for k in jobs if k.startswith("CLC")])
            heights = np.stack([np.rint(data[k]/5).clip(-32768,32767).astype("<i2") for k in SINGLE[3:5]])
            water = np.stack([encode(data[k+"_DIA"]-data[k]) for k in ("TQC","TQI")]+[encode(data["TQI_DIA"]),encode(data["RAIN_CON"]-before)])
            before = data["RAIN_CON"]
            ice = np.stack([encode(data[f"QI-{k}"],1e7) for k in ICE])
            uploads = {}
            for root, tiles in groups.items():
                folder = Path(tmp)/root.split("/")[0]
                write_tiles(folder,tiles,cover,heights,water,ice)
                for part in range(8):
                    paths = [folder/(k+".bin") for k in tiles if int(k.split("_")[0])//2%8==part]
                    if paths: uploads[root+f"{100+hour}/{part}.pack"] = pack(paths)
            list(pool.map(send, uploads, uploads.values()))
            size += sum(map(len,uploads.values()))
            for root,tiles in groups.items():
                name = next(iter(tiles))
                if send(root+f"{100+hour}/{name}.bin") != (Path(tmp)/root.split("/")[0]/(name+".bin")).read_bytes(): raise ValueError(name)
            print(hour,"elapsed",round(time.monotonic()-started),"input",total,"R2",size,flush=True)

if __name__ == "__main__":
    build()
