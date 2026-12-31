import datetime as dt, calendar, numpy as np, gzip, aacgmv2 as mag
from pathlib import Path
p=Path('data')
def coupling(v,y,z):
 b=np.hypot(y,z)
 return np.where((v>0)&(v<3000)&(np.abs(y)<900)&(np.abs(z)<900),np.abs(v)**(4/3)*b**(2/3)*np.abs(np.sin(np.arctan2(y,z)*.5))**(8/3),np.nan)
prev=np.full(48,np.nan)
quality=np.zeros(48)
for yr in range(1939,2027):
 n=(365+calendar.isleap(yr))*24
 out=np.zeros((n*4,2),np.uint8)
 if yr>=1963:
  high=np.full(n*12,np.nan)
  low=high.copy()
  for t in ['o','h']:
   if t=='h' and yr<1981:continue
   fn=Path(f'{t}{yr}.gz')
   if not fn.exists():print('missing',fn);continue
   if t=='h':
    d,hr,m,by,bz,v=np.loadtxt(fn,usecols=[1,2,3,17,18,21],unpack=True)
    index=((d-1)*288+hr*12+m/5).astype(int)
    high[index]=coupling(v,by,bz)
   else:
    d,hr,by,bz,v=np.loadtxt(fn,usecols=[1,2,15,16,24],unpack=True)
    index=((d-1)*24+hr).astype(int)
    low.reshape(-1,12)[index]=coupling(v,by,bz)[:,None]
  src=np.where(np.isfinite(high),2,np.isfinite(low).astype(int))
  x=np.r_[prev,np.where(src==2,high,low)]
  q=np.r_[quality,src];w=.65**np.repeat(np.arange(4),12)
  def rolling(a):return np.convolve(a,w,'valid')[:-1:3]
  den=rolling(q>0)
  ec=rolling(np.nan_to_num(x))/np.maximum(1,den)
  enough=(den>=sum(w)*.75)&(np.convolve((q>0)*1.,np.ones(12),'valid')[36:-1:3]>=8)
  out[:,0]=np.clip(np.round(ec/200),0,255)
  out[:,1]=np.where(enough,1+(rolling(q==2)>0)+(rolling(q==2)==den),0)
  prev=x[-48:];quality=q[-48:]
  out.tofile(p/f'wind{yr}.bin')
  print(yr,np.bincount(out[:,1]),np.percentile(ec,95))
 if not (p/f'mlt{yr}.bin').exists():
  times=[dt.datetime(yr,1,1)+dt.timedelta(hours=k*3) for k in range(n//3+1)]
  m=mag.convert_mlt(np.zeros(len(times)),times)
  assert np.isfinite(m).all()
  np.round(m*2400).astype('<u2').tofile(p/f'mlt{yr}.bin')
