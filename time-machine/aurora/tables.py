import numpy as np
from pathlib import Path
# Independent numerical evaluation of Zhang & Paxton's published Fourier tables.
a=np.loadtxt(next(Path('.').glob('pyepp*/src/epp*/models/data/Zhang2008.txt')),usecols=(1,2,3,4)).reshape(2,6,13,4)
theta=np.arange(96)[:,None]*np.arange(1,7)*np.pi/48
F=np.c_[np.ones(96),np.cos(theta),np.sin(theta)]
A,B,C,D=np.moveaxis(F@a,-1,0)[...,None].transpose(0,1,2,3,4)
u=90-np.arange(40,90,.5)-B
M=A*np.exp(np.clip(u/C-2*np.logaddexp(0,u/D),-50,30))
k=np.array([.75,2.25,3.75,5.25,7.,9.])
def power(v):return np.where(v<=5,38.66*np.exp(.1967*v)-33.99,4.592*np.exp(.4731*v)+20.47)
def pack(x):return np.round(np.sqrt(np.clip(x,0,16))*63.75).astype('u1')
def lerp(table,x,xs):
 i=np.clip(np.searchsorted(xs,x),1,len(xs)-1)
 return table[i-1]+(table[i]-table[i-1])*np.clip((x-xs[i-1])/(xs[i]-xs[i-1]),0.,1.)
with open('data/zp.bin','wb') as f:
 for n in range(28):
  q=lerp(M[0],power(n/3),power(k))
  E=lerp(M[1],n/3,k)
  if n in [0,6,12,25,27]:print(n/3,40+q[0].argmax()/2,q[0].max(),E[0,q[0].argmax()],40+q[12].argmax()/2,q[12].max())
  pack(np.stack([q,E],-1)).tofile(f)
# Seasonal OVATION Prime electron regressions. Smooth sparse bins, preserve local time wrapping.
def smooth(a):
 for axis in [0,1,0,1]:
  b=np.pad(a,((1,1),(0,0)),mode='wrap') if axis==0 else np.pad(a,((0,0),(1,1)),mode='edge')
  a=.5*a+.25*(np.take(b,range(a.shape[axis]),axis=axis)+np.take(b,range(2,a.shape[axis]+2),axis=axis))
 return a
for season in ('winter','spring','summer','fall'):
 for hemi in [0,1]:
  es=np.arange(17)[:,None,None]*1105.25
  tot=0;number=0;disc=0
  for typ in ['diff','mono','wave']:
   def coef(n):
    a=np.loadtxt(season+'_'+n+'.txt',skiprows=1)
    assert np.array_equal(a[:,1],np.arange(len(a))%160)
    return a.reshape(96,2,80,5)[:,hemi,:,2:4].transpose(2,0,1)
   b,c=coef(typ);d,e=coef(typ+'_n')
   fn=season+'_prob_b_'+typ+'.txt'
   p,s=np.loadtxt(fn,skiprows=1,max_rows=15360).reshape(96,2,80,2)[:,hemi].transpose(2,0,1)
   hist=np.loadtxt(fn,skiprows=15361).reshape(12,96,2,80)[:,:,hemi]
   prob=np.where((p==0)&(s==0),hist[np.minimum(np.arange(17)*2,11)],p+es*s).clip(0,1)
   flux=(b+c*es)*prob
   flux=np.where((flux>10)|(flux<0),0,np.minimum(5,flux))
   count=np.where(flux>0,np.maximum(0,d+e*es)*prob,0)
   count=np.minimum(count,flux*6.242e9)
   tot+=flux;number+=count
   if typ!='diff':disc+=flux
  for idx,flux in enumerate(tot):
   n=number[idx];a=disc[idx]
   # Fill DMSP's pre-dawn wedge only between observed local time bins.
   for j in range(50):
    ok=flux[:,j]>0
    if not ok.any():continue
    z=np.arange(96);bad=~ok&((z>=92)|(z<=16))
    for g in [flux,n,a]:g[bad,j]=np.interp(z[bad],z[ok],g[ok,j],period=96)
   q=smooth(flux)
   # 1 erg = 6.24151e8 keV
   en=q*6.24151e8/np.maximum(1,smooth(n))
   frac=smooth(a)/np.maximum(.00001,q)
   if idx==4:print(season,hemi,q[0].max(),50+.5*q[0].argmax(),en[0,q[0].argmax()],frac[0,q[0].argmax()])
   if not idx:buf=[]
   buf.append(np.stack([pack(q),pack(en),np.round(255*frac).astype('u1')],-1))
  np.array(buf).tofile('data/'+season+str(hemi)+'.bin')
