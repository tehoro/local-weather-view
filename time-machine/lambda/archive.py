"""Bounded anonymous NCAR reads. Assemble selected cells even across HDF5 chunk edges."""
import datetime as dt, io, http.client, threading, time, zlib, calendar
from concurrent.futures import ThreadPoolExecutor
import numpy as np
import h5py

HOST='nsf-ncar-era5.s3.us-west-2.amazonaws.com'
PL='129_z 130_t 075_crwc 076_cswc 246_clwc 247_ciwc 248_cc'.split()
SUR='033_rsn 134_sp 141_sd 164_tcc 165_10u 166_10v 167_2t'.split()
ACC='142_lsp 143_cp 144_sf'.split()
FIX='129_orog 172_lsm'.split()
PRESS=np.array(list(range(1000,750,-25))+list(range(750,99,-50)),dtype='f')
threads=threading.local()

class Source(io.RawIOBase):
    def __init__(self,path):
        self.path=path
        self.pos=0
        self.total=0
        self.calls=0
        self.pages={0:self.get(0,65536)}
    def get(self,pos,count):
        for attempt in range(3):
            if not getattr(threads,'conn',None):
                threads.conn=http.client.HTTPSConnection(HOST,timeout=15)
            try:
                conn=threads.conn
                conn.request('GET','/'+self.path,headers={'Range':f'bytes={pos}-{pos+count-1}'})
                resp=conn.getresponse()
                if resp.status!=206:raise ValueError((self.path,resp.status,resp.read(150)))
                self.size=int(resp.getheader('Content-Range').split('/')[-1])
                b=resp.read()
                if len(b)!=min(count,self.size-pos):raise IOError('short read')
                self.total+=len(b)
                self.calls+=1
                return b
            except Exception:
                threads.conn.close()
                threads.conn=None
                if attempt==2:raise
                time.sleep(.12*(1+attempt))
    def seek(self,offset,whence=0):
        self.pos=(0,self.pos,self.size)[whence]+offset
        return self.pos
    def tell(self):return self.pos
    def readinto(self,buf):
        n=len(buf)
        if n>131072:raise ValueError('metadata only')
        for start,piece in self.pages.items():
            if start<=self.pos and self.pos+n<=start+len(piece):break
        else:
            start=self.pos
            piece=self.pages[start]=self.get(start,max(n,32768))
        buf[:]=piece[self.pos-start:self.pos-start+n]
        self.pos+=n
        return n

def spec(var,d):
    month=d.strftime('%Y%m')
    end=calendar.monthrange(d.year,d.month)[1]
    if var in PL:
        group='an.pl'
        dates=d.strftime('%Y%m%d00_%Y%m%d23')
        a=(d.hour,0)
    elif var in SUR:
        group='an.sfc'
        dates=f'{month}0100_{month}{end:02}23'
        a=((d.day-1)*24+d.hour,)
    elif var in ACC:
        group='fc.sfc.accumu'
        # NCAR stores one-hour totals with each 06/18 UTC forecast.
        hours=(d.day-1)*24+d.hour-6
        begin=1 if hours<=360 else 16
        if hours<=0:
            d=d.replace(day=1)-dt.timedelta(days=1)
            month=d.strftime('%Y%m')
            end=d.day
            begin=16
            hours+=24*end
        a=divmod(hours-1-(begin-1)*24,12)
        stop=month+'16' if begin==1 else (d.replace(day=end)+dt.timedelta(days=1)).strftime('%Y%m01')
        dates=f'{month}{begin:02}06_{stop}06'
    else:
        group='invariant'
        dates='1979010100_1979010100'
        a=(0,)
    g='e5.oper.'+group
    path=g+'/'+(month+'/' if var not in FIX else '197901/')+g+'.128_'+var.replace('129_orog','129_z')+'.ll025sc.'+dates+'.nc'
    return path,a

def read_chunk(job):
    src,pos,size,shape,shuffle,slices,pick=job
    data=zlib.decompress(src.get(pos,size))
    if shuffle:
        # Unshuffle only the NZ cutout rather than the whole globe.
        arr=np.frombuffer(data,'u1').reshape((4,*shape))[(slice(None),*slices)]
        arr=np.moveaxis(arr,0,-1).copy().view('<f4')[...,0]
    else:
        arr=np.frombuffer(data,'<f4').reshape(shape)[slices].copy()
    if pick is not None:arr=arr[:,pick]
    return arr

def extract(lat,lon,times,radius):
    start=time.monotonic()
    y,x=360-round(lat*4),round(lon*4)
    paths={}
    for v in PL+SUR+ACC+FIX:
        for i,d in enumerate(times):
            name,a=spec(v,d)
            paths.setdefault(name,(v,[]))[1].append((i,a))
    with ThreadPoolExecutor(10) as pool:
        sources=dict(zip(paths,pool.map(Source,paths)))
    ready=time.monotonic()
    with ThreadPoolExecutor(3) as pool:
        return gather(paths,sources,y,x,times,pool,start,ready,radius)

def gather(paths,sources,y,x,times,pool,start,ready,radius):
    jobs={}
    rows=np.arange(y-radius,y+radius+1).clip(0,720)
    cols=np.arange(x-radius,x+radius+1)%1440
    assert rows.min()>=0 and rows.max()<721
    dst={}
    for name,(v,items) in paths.items():
        k=v.split('_')[1]
        if v in FIX:k='orog' if k=='z' else k
        src=sources[name]
        with h5py.File(src,'r') as f:
            key='Z' if k=='orog' else k.upper()
            var=f[key if key in f else 'VAR_'+key]
            assert var.dtype=='<f4' and var.compression=='gzip'
            c=var.chunks
            assert var.shape[-2:]==(721,1440)
            pick=None
            if v in PL:
                assert c[:2]==(1,37)
                levels=list(f['level'][:])
                pick=[levels.index(p) for p in PRESS]
            for i,a in items:
                dst[i,k]=[]
                for oy in np.unique(rows//c[-2]*c[-2]):
                    ys=np.flatnonzero(rows//c[-2]*c[-2]==oy)
                    for ox in np.unique(cols//c[-1]*c[-1]):
                        xs=np.flatnonzero(cols//c[-1]*c[-1]==ox)
                        offsets=tuple((u//w)*w for u,w in zip(a,c))+(int(oy),int(ox))
                        jk=(name,offsets)
                        if jk not in jobs:
                            info=var.id.get_chunk_info_by_coord(offsets)
                            assert info.filter_mask==0 and info.size>0
                            rr=rows[ys]-oy
                            cc=cols[xs]-ox
                            slices=(slice(None),)*(len(c)-2)+(slice(rr.min(),rr.max()+1),slice(cc.min(),cc.max()+1))
                            jobs[jk]=pool.submit(read_chunk,(src,info.byte_offset,info.size,c,var.shuffle,slices,pick))
                        ix=tuple(b-o for b,o in zip(a,offsets)) if v not in PL else (0,)
                        dst[i,k].append((jk,ix,ys,xs,rows[ys]-rows[ys].min(),cols[xs]-cols[xs].min()))
    meta=time.monotonic()
    chunks={k:j.result() for k,j in jobs.items()}
    out=[{} for _ in times]
    for (i,k),parts in dst.items():
        for jk,ix,ys,xs,rr,cc in parts:
            chunk=chunks[jk][ix]
            if k not in out[i]:
                out[i][k]=np.empty(chunk.shape[:-2]+(len(rows),len(cols)),dtype='f')
            out[i][k][...,ys[:,None],xs]=chunk[...,rr[:,None],cc]
    for obs in out:
        for key,part in obs.items():
            if not np.isfinite(part).all() or np.max(np.abs(part))>=1e10:raise ValueError("Missing "+key)
    return out,dict(headers=ready-start,index=meta-ready,read=time.monotonic()-meta,bytes=sum(o.total for o in sources.values()),ranges=sum(o.calls for o in sources.values()),chunks=len(jobs))
