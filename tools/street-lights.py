"""Regional street lighting. Source: OpenStreetMap contributors, ODbL.
uv run --with osmium --with pillow --with numpy --with scipy python tools/street-lights.py nz.osm.pbf DEST
Input from https://download.geofabrik.de/australia-oceania/new-zealand.html
"""
import gzip
import json
import math
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np
import osmium
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, maximum_filter

source, dest = map(Path, sys.argv[1:])
dest.mkdir(parents=True, exist_ok=True)
# Roughly 3.5 m samples. Leave a margin for density and illumination filters.
size, pad = 1024, 64
regions = [(174.55, -41.45, 175.39, -40.54), (174.52, -37.2, 175.1, -36.58),
           (172.4, -43.7, 172.86, -43.39)]
ways = defaultdict(list)
types = ['residential', 'living_street', 'primary', 'secondary', 'tertiary',
         'motorway', 'trunk', 'unclassified', 'pedestrian', 'motorway_link']
roads = (osmium.FileProcessor(str(source)).with_locations('flex_mem')
         .with_filter(osmium.filter.EntityFilter(osmium.osm.WAY))
         .with_filter(osmium.filter.TagFilter(*[('highway', t) for t in types])))
for road in roads:
    if road.tags.get('lit') == 'no' or len(road.nodes) < 2:
        continue
    start = road.nodes[0].location
    if not start.valid() or not any(w <= start.lon <= e and s <= start.lat <= n for w,s,e,n in regions):
        continue
    pts = [(round(node.lon*24000), round(-node.lat*31200)) for node in road.nodes if node.location.valid()]
    if len(pts) < 2:
        continue
    residential = road.tags['highway'] in types[:2]
    lit = road.tags.get('lit') == 'yes'
    x, y = zip(*pts)
    for i in range((min(x)-pad)//size, (max(x)+pad)//size+1):
        for j in range((min(y)-pad)//size, (max(y)+pad)//size+1):
            ways[i,j].append((road.id, pts, residential, lit))
print(len(ways), 'candidate tiles', flush=True)
index = []
counts = defaultdict(int)
for (i,j), segments in ways.items():
    shape = (size+2*pad,)*2
    roads, homes, lamps, explicit = [Image.new('L', shape) for _ in range(4)]
    for ident, points, residential, lit in segments:
        path = [(x-i*size+pad,y-j*size+pad) for x,y in points]
        ImageDraw.Draw(roads).line(path, 36 if residential else 56, 2)
        if residential or lit:
            ImageDraw.Draw(homes).line(path, 1)
        # Use the way id for repeatable phase across neighbouring tiles.
        spacing = 12 if residential else 10
        phase = ident % spacing
        dots = ImageDraw.Draw(explicit if lit else lamps)
        for (x,y),(u,v) in zip(path,path[1:]):
            length = math.hypot(u-x,v-y)
            while phase < length:
                dots.point((round(x+(u-x)*phase/length),round(y+(v-y)*phase/length)),
                           195 if residential else 250)
                phase += spacing
            phase -= length
    if not homes.getbbox():
        continue
    # Keep rural highways dark away from housing unless tagged as lit.
    urban = maximum_filter(np.asarray(homes), size=81)
    dots = np.maximum(np.asarray(lamps)*urban,np.asarray(explicit)).astype('f')
    line = np.asarray(roads)*urban
    pool = gaussian_filter(dots,1.65)*3.2 + gaussian_filter(line.astype('f'),1.2)
    out = np.clip(dots+pool,0,255).astype('u1')[pad:-pad,pad:-pad]
    if out.any():
        # Aggregate street density to the 240 samples/degree satellite grid.
        # This also covers newer subdivisions as local street tiles fade out.
        yy, xx = np.nonzero(line[pad:-pad,pad:-pad])
        cells = ((yy+j*size)//130)*65536 + (xx+i*size)//100
        keys, number = np.unique(cells,return_counts=True)
        for cell,count in zip(keys,number):
            counts[int(cell)] += int(count)
        key = f'{i}-{j}'
        index.append(key)
        (dest/(key+'.bin')).write_bytes(gzip.compress(out.tobytes(),mtime=0,compresslevel=5))
patch = [(cell%65536,cell//65536,min(126,round(3*math.sqrt(count))))
         for cell,count in counts.items() if count >= 80]
(dest/'density.bin').write_bytes(gzip.compress(np.asarray(patch,dtype='<u2').tobytes(),mtime=0))
(dest/'index.json').write_text(json.dumps(sorted(index)))
print(len(index), 'street tiles')
