from pathlib import Path
import datetime as dt, numpy as np,calendar
p=Path('data')
for yr in range(1963,2027):
 d,h,dst=np.loadtxt(f'o{yr}.gz',usecols=[1,2,40],unpack=True)
 n=(365+calendar.isleap(yr))*24
 out=np.zeros(n,np.uint8)
 # Extreme storms only. Broad midnight equatorward edge estimate.
 use=(dst< -90)&(dst> -1000)
 edge=np.degrees(np.arccos(((60-dst[use])/3400)**(1/6)))
 out[((d[use]-1)*24+h[use]).astype(int)]=np.rint(3*edge)
 out.tofile(p/f'edge{yr}.bin')
