// LINZ Topo50 lake outlines, CC BY 4.0. See tools/lakes.py.
// Work in the same launch-relative coordinates as the DEM and labels.
import { position } from "./landmarks.js?v=517d1846d0ce";

export function nearbyLakes(scene, lakes) {
  const result = [];
  for (const [[w,s,e,n], rings] of lakes) {
    if (w > scene.lon+3 || e < scene.lon-3 ||
        s > scene.lat+2 || n < scene.lat-2) continue;
    let left=Infinity, bottom=Infinity, right=-Infinity, top=-Infinity;
    const paths = rings.map(ring => {
      const path = [];
      for (let i=0; i<ring.length; i+=2) {
        const {x,y} = position(scene, ring[i+1]/1e5, ring[i]/1e5);
        left=Math.min(left,x); right=Math.max(right,x);
        bottom=Math.min(bottom,y); top=Math.max(top,y);
        path.push([x,y]);
      }
      return path;
    });
    result.push({paths, edge:Math.max(left,-right,bottom,-top)});
  }
  return result;
}

// Pack four nested masks into one RGBA layer without using another GPU
// texture binding. The outermost mask includes the 16 km flight margin.
export function lakeMask(scene, lakes, size) {
  const nearby = nearbyLakes(scene, lakes);
  if (!nearby.length) return null;
  const ctx = new OffscreenCanvas(size,size).getContext("2d",{willReadFrequently:true});
  const mask = new Uint8Array(size*size*4);
  for (const [channel,span] of [6,40,160,360].entries()) {
    ctx.clearRect(0,0,size,size);
    const pixel = v => size*(.5+v/span);
    for (const {paths,edge} of nearby) {
      // Even if its shores are distant, a large lake can enclose the view.
      if (edge > span/2) continue;
      ctx.beginPath();
      for (const ring of paths) {
        ctx.moveTo(pixel(ring[0][0]),pixel(ring[0][1]));
        for (let i=1;i<ring.length;i++)
          ctx.lineTo(pixel(ring[i][0]),pixel(ring[i][1]));
        ctx.closePath();
      }
      ctx.fill("evenodd");
    }
    const data = ctx.getImageData(0,0,size,size).data;
    for (let i=0;i<data.length;i+=4) mask[i+channel] = data[i+3];
  }
  return mask;
}

export async function loadLakes(dev,texture,scene,retain) {
  const response = await fetch("./nz-lakes.bin",{signal:AbortSignal.timeout(10000)});
  if (!response.ok) throw Error("Lake outlines unavailable");
  const lakes = await new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).json();
  const size = texture.width;
  const mask = lakeMask(scene,lakes,size);
  if (!mask) return false;
  retain?.(mask,size);
  dev.queue.writeTexture({texture,origin:[0,0,texture.depthOrArrayLayers-1]},mask,{bytesPerRow:size*4},[size,size]);
  return true;
}
