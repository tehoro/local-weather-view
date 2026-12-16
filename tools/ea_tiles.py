"""Prepare small transparent tiles from local Environment Agency survey ZIPs.

Use ecw2tiff (Itamar Weiss, MIT, 20aab5cb82c010cf23fbdd37fece1a4c97bd3b9b)
on PATH and Python with pyproj, numpy and Pillow. No remote downloads.
Pass the three local archives in order (RGB 2008 TQ3075, RGB 2018 TA0530,
RGBN 2022 ST4585). See selector/about.html for licensing and attribution.
"""
import json
import shutil
import struct
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image
from pyproj import Transformer

# 17 is about 70 cm per pixel here. Render at that scale once, then
# downsample the mosaic for wider shots. Preserve gaps between flight lines.
world = 40075016.68557849
scale = world / (256 * 2**17)
project = Transformer.from_crs(27700, 3857, always_xy=True)
unproject = Transformer.from_crs(3857, 27700, always_xy=True)


def composite(tiles, image, x, y, width, height):
    corners = [project.transform(x + i, y - j) for i in (0, width) for j in (0, height)]
    u, v = np.array(corners).T
    left, right = (world/2 + u.min()) / scale, (world/2 + u.max()) / scale
    top, bottom = (world/2 - v.max()) / scale, (world/2 - v.min()) / scale
    for tx in range(int(left//256), int(right//256)+1):
        for ty in range(int(top//256), int(bottom//256)+1):
            quad = []
            for i, j in ((0,0), (0,1), (1,1), (1,0)):
                e, n = unproject.transform((tx+i)*256*scale-world/2, world/2-(ty+j)*256*scale)
                quad.extend([(e-x)*image.width/width, (y-n)*image.height/height])
            part = image.transform((256,256), Image.Transform.QUAD, quad, Image.Resampling.BILINEAR)
            if part.getbbox():
                if (tx,ty) not in tiles:
                    tiles[tx,ty] = Image.new('RGBA',(256,256))
                tiles[tx,ty].alpha_composite(part)


def survey(path, tmp):
    tiles = {}
    with zipfile.ZipFile(path) as archive:
        for name in sorted(archive.namelist()):
            if not name.lower().endswith('.ecw'):
                continue
            ecw, tif = tmp/'photo.ecw', tmp/'photo.tif'
            with archive.open(name) as src, ecw.open('wb') as dst:
                shutil.copyfileobj(src, dst)
            with ecw.open('rb') as src:
                dx, dy, x, y = struct.unpack_from('<4d', src.read(57), 25)
            factor = 4 if dx <= .12 else 2 if dx <= .25 else 1
            subprocess.run(['ecw2tiff','--scale',str(factor),'--compress','none',ecw,tif],check=True)
            with Image.open(tif) as photo:
                rgb = np.asarray(photo)
                image = photo.convert('RGBA')
                image.putalpha(Image.fromarray(np.where(rgb.max(axis=2)>6,255,0).astype('uint8')))
                composite(tiles,image,x,y,dx*factor*photo.width,-dy*factor*photo.height)
    return tiles


def save(tiles, directory, year, index):
    for z in (17,16,15):
        parents = {}
        for (x,y), tile in tiles.items():
            key = f'{z}-{x}-{y}'
            assert key not in index
            index[key] = year
            tile.save(directory/(key+'.webp'),quality=80,method=4)
            if z>15:
                parent = (x//2,y//2)
                if parent not in parents:
                    parents[parent] = Image.new('RGBA',(256,256))
                parents[parent].paste(tile.resize((128,128),Image.Resampling.LANCZOS),(128*(x%2),128*(y%2)))
        tiles = parents


if __name__ == '__main__':
    if len(sys.argv)!=4:
        sys.exit(__doc__)
    out = Path('.cache/ea-v1')
    out.mkdir(parents=True, exist_ok=True)
    index = {}
    with tempfile.TemporaryDirectory() as temp:
        for year, archive in zip((2008,2018,2022),sys.argv[1:]):
            save(survey(archive,Path(temp)),out,year,index)
    Path('web/ea-index.js').write_text('export default '+json.dumps(index,sort_keys=True)+';\n')
