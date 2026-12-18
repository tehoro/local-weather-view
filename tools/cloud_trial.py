"""One independent 36h diagnostic overlay. Never update production pointers."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import gzip, json, tempfile, time
import numpy as np
import icon_eu_source as dwd
from export_icon_eu import partition, write_tiles
from fields import pack, send

RUN = "2026121800"
LEVELS = (69,64,60,54,50,44,38,32,26,20)
ICE = tuple(range(42,9,-3))
SINGLE = "CLCL CLCM CLCH HBAS_CON HTOP_CON TQC TQI RAIN_CON".split()
dwd.SHORT.update({k:k for k in SINGLE[:-1]}, CLC="ccl")


def encode(x, scale=1000):
    return np.rint(25*np.log1p(np.maximum(x,0)*scale)).clip(0,255).astype("u1")


def build():
    started = time.monotonic()
    size = total = 0
    grid = None
    def get(key):
        name, _, lev = key.partition("-")
        level = int(lev) if lev else None
        url = dwd.prefix(name,level)+dwd.stamp(RUN)+f"/s/PT{hour:03}H00M.grib2"
        raw = dwd.fetch(url)
        ident, x = dwd.decode(raw,RUN,hour,name,level,dwd.N)
        return key, ident, len(raw), x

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
                tiles = partition(lat,lon)
                root = f"eu/{RUN}/"
                m = json.loads(send(root+"manifest.json"))
                if set(m["tiles"]) != set(tiles) or m["steps"] != list(range(1,37)): raise ValueError("EU manifest")
                def verify(name):
                    raw = gzip.decompress(send(root+"grid/"+name+".bin"))
                    coords = np.frombuffer(raw,"<f4",len(tiles[name])*2).reshape(2,-1)
                    if not np.allclose(coords,[lat[tiles[name]],lon[tiles[name]]],rtol=0,atol=1e-5): raise ValueError(name)
                list(pool.map(verify,list(tiles)[::50]))
                groups = {root:tiles}
                before = 0
                continue
            cover = np.stack([np.rint(data[k]).clip(0,100).astype("u1") for k in jobs if k.startswith("CLC")])
            heights = np.stack([np.rint(data[k]/5).clip(-32768,32767).astype("<i2") for k in SINGLE[3:5]])
            # EU supplies resolved column totals only. Keep a reserved byte
            # in place of diagnostic ice. Infer optical fill in the trial worker.
            water = np.stack([encode(data["TQC"]),encode(data["TQI"]),
                              np.zeros_like(cover[0]),encode(data["RAIN_CON"]-before)])
            before = data["RAIN_CON"]
            ice = np.stack([encode(data[f"QI-{k}"],1e7) for k in ICE])
            uploads = {}
            for root, tiles in groups.items():
                folder = Path(tmp)/root.split("/")[0]
                write_tiles(folder,tiles,cover,heights,water,ice)
                for part in range(8):
                    paths = [folder/(k+".bin") for k in tiles if abs(int(k.split("_")[0]))//2%8==part]
                    if paths: uploads[root+f"{100+hour}/{part}.pack"] = pack(paths)
            list(pool.map(send, uploads, uploads.values()))
            size += sum(map(len,uploads.values()))
            for root,tiles in groups.items():
                name = next(iter(tiles))
                if send(root+f"{100+hour}/{name}.bin") != (Path(tmp)/root.split("/")[0]/(name+".bin")).read_bytes(): raise ValueError(name)
            print(hour,"elapsed",round(time.monotonic()-started),"input",total,"R2",size,flush=True)

if __name__ == "__main__":
    build()
