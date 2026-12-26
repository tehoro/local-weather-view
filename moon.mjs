import { lunarAstro, lunarMap } from "./moon-data.mjs?v=638ce7848409";

// One byte per texel, packed four per storage word. The weather pass already
// uses all 16 standard sampled texture slots.
export function lunarPixels() {
  return Uint8Array.from(atob(lunarMap), c => c.charCodeAt(0));
}

const rad = Math.PI / 180;
const dot = (a,b) => a.reduce((s,v,i) => s + v*b[i], 0);
const difference = (a,b) => new lunarAstro.Vector(a.x-b.x,a.y-b.y,a.z-b.z,a.t);

// J2000 equatorial -> north, west, up -> the viewer's forward, left, up.
export function lunarSky(ms, {lat,lon}, height, bearing) {
  const observer = new lunarAstro.Observer(Math.max(-90, Math.min(90,lat)),lon,height);
  const moon = lunarAstro.GeoMoon(new Date(ms));
  const time = moon.t;
  const rotation = lunarAstro.Rotation_EQJ_HOR(time,observer);
  const c = Math.cos(bearing*rad), s = Math.sin(bearing*rad);
  function local(vector) {
    const {x,y,z} = lunarAstro.RotateVector(rotation,vector);
    const r = vector.Length();
    return [(x*c-y*s)/r,(x*s+y*c)/r,z/r];
  }
  const relative = difference(moon,lunarAstro.ObserverVector(time,observer,false));
  const radius = 1737.4 / (relative.Length()*149597870.7);
  const center = local(relative);
  const sun = lunarAstro.GeoVector("Sun",time,true);
  const solarRadius = 695700 / (sun.Length()*149597870.7);
  const light = local(difference(sun,moon));
  const fraction = Math.max(0,Math.min(1,(1-dot(center,light))/2));

  // IAU lunar pole and prime meridian. The changing viewpoint produces
  // libration and rotates the surface along with the terminator.
  const axis = lunarAstro.RotationAxis("Moon",time);
  const ra = axis.ra*15*rad, dec = axis.dec*rad, w = axis.spin*rad;
  const prime = local(new lunarAstro.Vector(
    -Math.sin(ra)*Math.cos(w)-Math.cos(ra)*Math.sin(dec)*Math.sin(w),
    Math.cos(ra)*Math.cos(w)-Math.sin(ra)*Math.sin(dec)*Math.sin(w),
    Math.cos(dec)*Math.sin(w), time));
  const pole = local(axis.north);
  // Refract the whole disc together, preserving the illuminated fraction.
  const correction = lunarAstro.Refraction("normal",Math.asin(center[2])/rad)*rad;
  const h = Math.hypot(center[0],center[1]) || 1;
  const x = center[0]/h, y = center[1]/h;
  function apparent(v) {
    const a = v[0]*x+v[1]*y;
    const delta = a*(Math.cos(correction)-1)-v[2]*Math.sin(correction);
    return [v[0]+x*delta,v[1]+y*delta,a*Math.sin(correction)+v[2]*Math.cos(correction)];
  }
  return [...apparent(center),radius,...apparent(light),fraction,...apparent(pole),0,...apparent(prime),solarRadius];
}
