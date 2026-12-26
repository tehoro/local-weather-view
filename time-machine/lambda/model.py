"""The private Time Machine projection and encoder, adapted to NCAR arrays."""
import math,datetime as dt
import numpy as np
from archive import PRESS
def encode(q):
 return np.clip(np.rint(np.log1p(np.maximum(q,0)*1e4)*20),0,255).astype('u1')
def encode_hour(lat,lon,axis,fields_in):
 mid=fields_in['sp'].shape[-1]//2
 width=mid*2+1
 z=np.r_[0:8000:100,8000:16001:200]
 lat0=round(lat*4)/4;lon0=round(lon*4)/4
 # Reproject onto the viewer's local forward/left grid in kilometres.
 l,f=np.mgrid[-32:32,-32:32];a=math.radians(axis)
 x=mid+4*(lon-lon0+(f*math.sin(a)-l*math.cos(a))/(111.32*math.cos(math.radians(lat))))
 y=mid-4*(lat-lat0+(f*math.cos(a)+l*math.sin(a))/111.16)
 nodes=np.unique(np.stack([np.floor(y).astype(int)+dy + (np.floor(x).astype(int)+dx)*width for dy in (0,1) for dx in (0,1)]))
 def resample(array):
  out=0
  for dx in (0,1):
   for dy in (0,1):
    col=x.astype(int)+dx;row=y.astype(int)+dy
    out=out+array[...,row,col]*(1-abs(x-col))*(1-abs(y-row))
  return out
 pressure=PRESS
 p=fields_in['sp']/100
 liquid,ice,c=[fields_in[v] for v in ('clwc','ciwc','cc')]
 fields=[fields_in[v] for v in ('z','t','cswc','crwc')]
 volume=np.zeros((3,len(z),width,width),dtype='f')
 thermal=np.zeros((len(z),width,width),dtype='f')
 for node in nodes:
  col,row=divmod(int(node),width)
  above=pressure<=p[row,col]
  heights,temp,snow,rain=[v[:,row,col][above] for v in fields]
  heights=heights/9.80665
  assert (np.diff(heights)>0).all()
  thermal[:,row,col]=np.interp(z,heights,temp)-273.15
  rho=pressure[above]*100/(287.05*temp)
  # Grid-mean condensate already accounts for partial cloud cover.
  cloud=np.where(c[:,row,col]>0,liquid[:,row,col]+.23*ice[:,row,col],0)[above]
  for j,mass in enumerate((cloud,snow,rain)):
   density=mass*rho*1000
   volume[j,:,row,col]=np.interp(z,heights,density,left=0 if j==0 else density[0],right=0)
 assert np.isfinite(volume).all()
 # Compact local sounding grid every 8 km, in tenths of a degree.
 idx=[0,8,16,24,32,40,48,56,63]
 profile=np.rint(resample(thermal)[:,idx,:][:,:,idx]*10).astype('<i2')
 ground=np.zeros((6,64,64),dtype='<f2')
 terrain=fields_in['orog']/9.80665
 land=fields_in['lsm']
 sd=fields_in['sd']
 density=fields_in['rsn']
 sc=np.clip(np.divide(sd*10000,density,out=np.zeros_like(sd),where=(density>0)&(land>.05)),0,1)
 ground[0]=resample(sc)
 ground[5]=resample(terrain)/1000
 # Local 7x7 neighbourhood on the original grid. Only infer an upslope
 # transition if several independent cells bracket it on both sides.
 lines=np.zeros_like(sd)
 confidence=np.zeros_like(sd)
 for node in nodes:
  col,row=divmod(int(node),width)
  box=np.s_[row-3:row+4,col-3:col+4]
  valid=land[box]>.5
  high=terrain[box][valid & (sc[box]>=.5)]
  low=terrain[box][valid & (sc[box]<=.05)]
  if min(high.size,low.size)<3:continue
  upper,lower=np.median(high),np.median(low)
  if upper-lower<=300:continue
  w=min(1.,min(high.size,low.size)/7,(upper-lower-300)/300)
  lines[row,col]=w*(upper+lower)/2000
  confidence[row,col]=w
 ground[3]=resample(lines)
 ground[4]=resample(confidence)
 assert np.isfinite(ground).all()
 q,s,r=encode(resample(volume))
 raw=np.stack([q,s],axis=-1).tobytes()+ground.tobytes()+r.tobytes()
 def center(v):return float(fields_in[v][mid,mid])
 snow=max(0,center('sf')*1000)
 rain=max(0,(center('cp')+center('lsp'))*1000-snow)
 vals=[center('2t')-273.15,center('10u'),center('10v'),rain,snow,center('tcc')*100,0.,0.,float(sc[mid,mid])*100,float(sd[mid,mid])*1000]
 return raw,profile.tobytes(),vals

def surface(lat,lon,f):
 import base64
 # Native 0.25 degree nodes enclosing the rotated 64 km square.
 cy,cx=round(lat*4),round(lon*4)
 ry=3
 rx=math.ceil(46*4/(111.32*math.cos(math.radians(lat)))+.5)
 m=f['sp'].shape[-1]//2
 assert m>=max(ry,rx)
 def get(k): return f[k][m-ry:m+ry+1,m-rx:m+rx+1]
 snow=np.maximum(0,get('sf')*1000)
 rain=np.maximum(0,(get('cp')+get('lsp'))*1000-snow)
 sd,rho=get('sd'),get('rsn')
 cover=np.clip(np.divide(sd*10000,rho,out=np.zeros_like(sd),where=(rho>0)&(get('lsm')>.05)),0,1)
 values=np.stack([get('2t')-273.15,get('10u'),get('10v'),rain,snow,get('tcc')*100,cover*100,sd*1000],axis=-1).astype('<f4')
 assert np.isfinite(values).all()
 return dict(x=cx-rx,y=cy+ry,w=2*rx+1,h=2*ry+1,data=base64.b64encode(values.tobytes()).decode())
