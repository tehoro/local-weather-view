import numpy as np,datetime as dt,json,aacgmv2 as mag
from pathlib import Path
p=Path('data');p.mkdir(exist_ok=True)
data=bytearray()
for row in open('gfz.txt'):
 if row.startswith('#'):continue
 a=row.split()
 day=dt.date(*map(int,a[:3]))
 if day.year<1939:continue
 assert len(data)==(day-dt.date(1939,1,1)).days*8
 data.extend(round(float(v)*3) if 0<=float(v)<=9 else 255 for v in a[7:15])
(p/'kp.bin').write_bytes(data)
print(day,len(data),data.count(255))
for year in range(1940,2031,5):
 lat,lon=np.mgrid[-90:91:2,-180:180:2].reshape(2,-1)
 m=[]
 for h in [100,400]:
  a,b,_=mag.convert_latlon_arr(lat.astype(float),lon.astype(float),h,dt.datetime(2029,12,30) if year==2030 else dt.datetime(year,1,1),method_code='G2A')
  a,b=np.radians(a),np.radians(b)
  m.append(np.stack([np.cos(a)*np.cos(b),np.cos(a)*np.sin(b),np.sin(a)],axis=1))
 grid=np.nan_to_num(np.stack(m,axis=1))
 print(year,np.degrees(np.arcsin(grid[22,0,-1])))
 np.round(grid*32767).astype('<i2').tofile(p/f'mag{year}.bin')
