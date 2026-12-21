"""Convert D3 Celestial lines to exact indices in the XHIP catalogue used by night-atlas.py.
Use constellations.lines.json, constellations.json and stars.6.json from
https://github.com/ofrohn/d3-celestial/tree/master/data in .cache. See web/stars-LICENSE.txt.
"""
import json,math
def features(name):
 return json.load(open('.cache/'+name+'.json'))['features']
stars={tuple(f['geometry']['coordinates']):f['properties']['mag'] for f in features('stars.6')}
names={f['id']:f['properties']['name'] for f in features('constellations')}
names['Cru']='Southern Cross'
out=[]
for f in features('constellations.lines'):
 pts=[];edges=[]
 for line in f['geometry']['coordinates']:
  last=None
  for coord in line:
   pt=tuple(coord)
   if pt not in stars:
    last=None
    continue
   if pt not in pts:pts.append(pt)
   i=pts.index(pt)
   if last is not None and i!=last:edges.append([last,i])
   last=i
 if edges:
  name=names[f['id']]
  if f['id']=='Ser':name='Serpens'
  out.append([name,[[*p,stars[p]] for p in pts],edges])
print(len(out),sum(len(x[2]) for x in out))
json.dump(out,open('web/sky-figures.json','w'),separators=(',',':'))
