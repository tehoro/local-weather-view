import { streets } from "./street-detail.mjs?v=75c0c1cf55ab";
// Bias only the finest mosaic towards the foreground. Preserve the original
// aim for wider layers so the far side of the street stays in focus.
export function fineSide(target){
  // A narrower footprint near the ground preserves more photographic detail.
  return target.height<170 ? 5 : 6;
}
export function detailAim(target){
  const {east,north,focus}=target;
  if(!focus)return target;
  const dx=focus.east-east,dy=focus.north-north;
  const retreat=Math.min(.20,.105/Math.max(.001,Math.hypot(dx,dy)));
  return {east:focus.east-dx*retreat,north:focus.north-dy*retreat};
}
import canada from "./canada.js?v=75c0c1cf55ab";
// SWISSIMAGE ©swisstopo. See about.html for source details.
import { discover, nearSurvey, surveyTile, surveyTiles } from "./surveys.js?v=75c0c1cf55ab";
import usa from "./us-border.js?v=75c0c1cf55ab";
import borders, {extra} from "./orthoborders.js?v=75c0c1cf55ab";
import rings from "./border.js?v=75c0c1cf55ab";
const rad = Math.PI / 180;
const mercator = (lat) => 0.5 - Math.asinh(Math.tan(lat * rad)) / (2 * Math.PI);
export function inSwitzerland({ lat, lon }) {
  return containsPoint(rings,lon,lat);
}
function containsPoint(rings,lon,lat) {
  let inside = false;
  for (const ring of rings) {
    let [x, y] = ring.at(-1);
    for (const [u, v] of ring) {
      if (y > lat != v > lat && lon < x + ((u - x) * (lat - y)) / (v - y))
        inside = !inside;
      x = u;
      y = v;
    }
  }
  return inside;
}
function mask(z, west, north, size, paths) {
  const canvas = new OffscreenCanvas(size, size);
  const ctx = canvas.getContext("2d");
  ctx.beginPath();
  for (const ring of paths) {
    for (const [i, [lon, lat]] of ring.entries()) {
      const x = 256 * ((0.5 + lon / 360) * 2 ** z - west),
        y = 256 * (mercator(lat) * 2 ** z - north);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }
  ctx.fill("evenodd");
  return canvas;
}
async function packed(z, paris) {
  const url = new URL(
    (paris ? "./paris/ign-" : "./grindelwald/swissimage-") + z + ".bin",
    import.meta.url,
  );
  const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw Error("Missing aerial image pack");
  const data = await response.arrayBuffer();
  const length = paris ? 39 : 67;
  const [zoom, west, north, ...sizes] = new Uint32Array(data, 0, length);
  if (
    zoom !== z ||
    sizes.reduce((s, n) => s + n, length * 4) !== data.byteLength
  )
    throw Error("Invalid imagery");
  let offset = length * 4;
  const tiles = sizes.map((size) => {
    const bytes = new Uint8Array(data, offset, size);
    offset += size;
    return new Blob([bytes], { type: "image/jpeg" });
  });
  return { west, north, tiles };
}
function upload(dev, texture, layer, canvas) {
  let source = canvas;
  for (let mipLevel = 0; mipLevel < 5; mipLevel++) {
    const width = canvas.width >> mipLevel;
    if (mipLevel) {
      const smaller = new OffscreenCanvas(width, width);
      smaller.getContext("2d").drawImage(source, 0, 0, width, width);
      source = smaller;
    }
    dev.queue.copyExternalImageToTexture(
      { source },
      { texture, mipLevel, origin: [0, 0, layer] },
      [width, width],
    );
  }
}
// Dunedin's 512 px files each cover a 2 x 2 square of standard XYZ tiles.
// Composite the regional mosaic under the outer layer to fill survey gaps.
export function inDunedin({ lat, lon }) {
  return Math.abs(lat + 45.87416) < 0.04 && Math.abs(lon - 170.50362) < 0.057;
}
async function dunedin(dev, texture, scene, progress, signal, tile, target) {
  const base =
    (location.hostname === "localweatherview.neilgordon.me"
      ? "https://tehoro.github.io"
      : "") + "/local-weather-view-nz/dunedin-v1/";
  const maps = Array(12).fill(0);
  let failures = 0,
    total = 0,
    detailed = 0;
  async function get(file) {
    const response = await fetch(base + file, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(9000)]),
    });
    if (!response.ok) throw Error("Dunedin imagery unavailable");
    return response;
  }
  let index;
  try {
    index = await (await get("tiles.json")).json();
  } catch {
    signal.throwIfAborted();
    failures++;
  }
  for (const [layer, z] of [14, 16, 18].entries()) {
    const n = 2 ** z,
      x = (0.5 + scene.lon / 360) * n,
      y = mercator(scene.lat) * n;
    const shift = n / (360 * Math.cos(scene.lat * rad));
    const west = 2 * Math.round((x + (target.east * shift) / 111.32) / 2) - 4,
      north =
        2 *
          Math.round(
            (y -
              (target.north * (1 + target.north * 0.000083) * shift) / 111.16) /
              2,
          ) -
        4;
    const canvas = new OffscreenCanvas(2048, 2048),
      ctx = canvas.getContext("2d");
    const jobs = [];
    let count = 0;
    for (let i = 0; i < 16; i++) {
      const col = i % 4,
        row = i >> 2,
        tx = west + 2 * col,
        ty = north + 2 * row;
      const name = tx + "-" + ty;
      const available = index?.[z]?.includes(name);
      if (layer && !available) continue;
      jobs.push(async () => {
        async function paint(source, isSurvey) {
          try {
            const img = await createImageBitmap(await source());
            ctx.drawImage(img, 512 * col, 512 * row, 512, 512);
            img.close();
            count++;
            if (isSurvey) detailed++;
          } catch {
            signal.throwIfAborted();
            failures++;
          }
        }
        if (!layer) await paint(() => tile(13, tx / 2, ty / 2), false);
        if (available)
          await paint(
            async () => (await get(z + "/" + name + ".webp")).blob(),
            true,
          );
      });
    }
    await Promise.all(
      Array.from({ length: 6 }, async () => {
        while (jobs.length) {
          signal.throwIfAborted();
          await jobs.pop()();
        }
      }),
    );
    signal.throwIfAborted();
    if (!count) continue;
    total += count;
    // The nationwide fallback uses a smaller texture than the original survey.
    if (texture.width < canvas.width) {
      const reduced = new OffscreenCanvas(texture.width, texture.width);
      reduced
        .getContext("2d")
        .drawImage(canvas, 0, 0, texture.width, texture.width);
      upload(dev, texture, layer, reduced);
    } else upload(dev, texture, layer, canvas);
    const scale = n / (8 * 360 * Math.cos(scene.lat * rad));
    maps.splice(
      4 * layer,
      4,
      (x - west) / 8,
      (y - north) / 8,
      scale / 111.32,
      scale / 111.16,
    );
    progress([...maps], layer, !!detailed);
  }
  if (!total && !info.some((layer) => layer.sources.length))
    throw Error("No aerial tiles available");
  return failures;
}

// Store compressed source blobs only. A moving mosaic mostly reuses its
// neighbours, including tiles from the initial Swiss and Paris packs.
const recent = new Map();
let bytes = 0;
function remember(key, blob) {
  if (recent.has(key)) {
    bytes -= recent.get(key).size;
    recent.delete(key);
  }
  recent.set(key, blob);
  bytes += blob.size;
  while (recent.size > 240 || bytes > 16 * 1024 * 1024) {
    const oldest = recent.keys().next().value;
    bytes -= recent.get(oldest).size;
    recent.delete(oldest);
  }
  return blob;
}
// Distance along the view to the visible terrain, in metres. Look slightly
// below the horizon for level views. Ignore open water in front of a shore.
export function aerialFocus(eye, pitch, fov, ground, nz = false) {
  const slope = Math.tan(Math.min(pitch, -0.12 * fov) * rad);
  const reach = 1800;
  let firstLand;
  for (let d = 10; d <= reach; d += 10) {
    const z = ground(d);
    if (z <= 1) {
      // A wide coastal view can see the beach below even when the centre
      // ray hits sea. Don't move both LINZ mosaics to a distant wharf.
      if (nz && fov >= 45 && firstLand <= 150 && eye + slope * d <= 0)
        return Math.min(d, firstLand + 180);
      if (eye + slope * d < 0 && pitch < -0.45 * fov) return d;
      continue;
    }
    firstLand ??= d;
    if (z + 0.001 >= eye + slope * d) return d;
  }
  // Keep nearby ground detailed when looking over a valley or into sky.
  return firstLand === undefined ? 0 : Math.min(firstLand + 120, reach);
}

// Keep wide layers through zoom 14 centred on the flight. The two detail
// layers share a focus so their edges blend into overlapping imagery.
function layerTarget(target, z, nz = false) {
  if (nz && z === 18) return detailAim(target);
  return z >= 15 && target.focus ? target.focus : target;
}
// North is in km from the launch latitude. Expand the Web Mercator
// displacement there, normalised by the launch scale already in the maps.
// Keep the same coefficients for tile selection, terrain and raised decks.
const defaultCurve = [0.000083, 0, 0];
export function aerialCurve(scene) {
  if (scene.imagery !== "Basemaps" || !Number.isFinite(scene.lat)) return defaultCurve;
  const t = Math.tan(scene.lat * rad), k = rad / 111.16;
  return [t * k / 2, (1 + 2*t*t) * k**2 / 6, t * (5 + 6*t*t) * k**3 / 24];
}
export function aerialNorth(n, [a,b,c]) {
  return n * (1 + n * (a + n * (b + n * c)));
}
function centred(maps, layer, target, curve) {
  const i = layer * 4;
  if (!maps?.[i + 2]) return false;
  const x = maps[i] + target.east * maps[i + 2],
    y =
      maps[i + 1] - aerialNorth(target.north, curve) * maps[i + 3];
  return Math.max(Math.abs(x - 0.5), Math.abs(y - 0.5)) < 0.22;
}
// Regional orthophoto services. Natural Earth admin-1 outlines (public domain).
const states={
 WAL:["https://geoservices.wallonie.be/arcgis/services/IMAGERIE/ORTHO_LAST/MapServer/WmsServer?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&FORMAT=image/jpeg&CRS=EPSG:3857&WIDTH=256&HEIGHT=256&STYLES=&LAYERS=0&BBOX={bbox}","SPW \u00b7 Orthophotos de Wallonie (adapted), CC BY 4.0","https://geoportail.wallonie.be/"],
  "BB": [
    "https://isk.geobasis-bb.de/mapproxy/dop20c/service/wms?FORMAT=image/png&TRANSPARENT=TRUE&VERSION=1.3.0&SERVICE=WMS&REQUEST=GetMap&LAYERS=bebb_dop20c&STYLES=&crs=EPSG:3857&WIDTH=256&HEIGHT=256&BBOX={bbox}",
    "GeoBasis-DE/LGB / BB-BE DOP20c, dl-de/by-2-0; Geoportal Berlin / DOP20, dl-de/by-2-0",
    ""
  ],
  "HE": [
    "https://www.gds-srv.hessen.de/cgi-bin/lika-services/ogc-free-images.ows?LAYERS=he_dop20_rgb&STYLES=default&FORMAT=image/jpeg&CRS=EPSG:3857&WIDTH=256&HEIGHT=256&BBOX={bbox}&VERSION=1.3.0&SERVICE=WMS&REQUEST=GetMap",
    "Geobasisdaten © Hessische Verwaltung für Bodenmanagement und Geoinformation: Digitale Orthophotos",
    "https://hvbg.hessen.de"
  ],
  "MV": [
    "https://www.geodaten-mv.de/dienste/adv_dop?LAYERS=mv_dop&STYLES=&CRS=EPSG:3857&BBOX={bbox}&FORMAT=image/png&WIDTH=256&HEIGHT=256&TRANSPARENT=TRUE&VERSION=1.3.0&SERVICE=WMS&REQUEST=GetMap",
    "© GeoBasis-DE/MV <YEAR>, CC-by 4.0, www.laiv-mv.de",
    "https://www.laiv-mv.de/"
  ],
  "NI": [
    "https://opendata.lgln.niedersachsen.de/doorman/noauth/dop_wms?FORMAT=image/png&TRANSPARENT=TRUE&VERSION=1.3.0&SERVICE=WMS&REQUEST=GetMap&LAYERS=ni_dop20&STYLES=&CRS=EPSG:3857&WIDTH=256&HEIGHT=256&BBOX={bbox}",
    "© GeoBasis-DE/LGLN YEAR",
    "https://ni-lgln-opengeodata.hub.arcgis.com/"
  ],
  "RP": [
    "https://geo4.service24.rlp.de/wms/rp_dop20.fcgi?LAYERS=rp_dop20&STYLES=&CRS=EPSG:3857&BBOX={bbox}&FORMAT=image/png&WIDTH=256&HEIGHT=256&TRANSPARENT=TRUE&VERSION=1.3.0&SERVICE=WMS&REQUEST=GetMap",
    "©GeoBasis-DE / LVermGeoRP<YEAR>, dl-de/by-2-0, www.lvermgeo.rlp.de",
    "https://www.lvermgeo.rlp.de/"
  ],
  "SL": [
    "https://geoportal.saarland.de/freewms/truedop?LAYERS=sl_dop20_rgb&STYLES=&CRS=EPSG:3857&BBOX={bbox}&FORMAT=image/png&WIDTH=256&HEIGHT=256&TRANSPARENT=TRUE&VERSION=1.3.0&SERVICE=WMS&REQUEST=GetMap",
    "© Saarländer Landesamt für Vermessung, Geoinformation und Landentwicklung - dl-de/by-2-0 (https://www.govdata.de/dl-de/by-2-0)",
    ""
  ],
  "TH": [
    "https://www.geoproxy.geoportal-th.de/geoproxy/services/DOP?LAYERS=th_dop&STYLES=&CRS=EPSG:3857&BBOX={bbox}&FORMAT=image/png&WIDTH=256&HEIGHT=256&TRANSPARENT=TRUE&VERSION=1.3.0&SERVICE=WMS&REQUEST=GetMap",
    "© Thüringer Landesamt für Bodenmanagement und Geoinformation - dl-de/by-2-0 (https://www.govdata.de/dl-de/by-2-0)",
    "https://inspire-geoportal.ec.europa.eu/srv/api/records/10cbd9e4-8a84-4771-8ed1-a3cf66a01766"
  ],
  "BE": [
    "https://isk.geobasis-bb.de/mapproxy/dop20c/service/wms?FORMAT=image/png&TRANSPARENT=TRUE&VERSION=1.3.0&SERVICE=WMS&REQUEST=GetMap&LAYERS=bebb_dop20c&STYLES=&crs=EPSG:3857&WIDTH=256&HEIGHT=256&BBOX={bbox}",
    "GeoBasis-DE/LGB / BB-BE DOP20c, dl-de/by-2-0; Geoportal Berlin / DOP20, dl-de/by-2-0",
    ""
  ]
};
const regions = { ...extra, ...borders, Swiss: rings, USA: usa };
for (const [name, survey] of Object.entries(canada)) regions[name] = survey[3];
// Reject distant countries before allocating a full-size mask on mobile.
const bounds = Object.entries(regions).map(([source, paths]) => {
  let left = 1,
    right = 0,
    top = 1,
    bottom = 0;
  for (const ring of paths)
    for (const [lon, lat] of ring) {
      const x = 0.5 + lon / 360,
        y = mercator(lat);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  return { source, paths, left, right, top, bottom };
});
export function discoverSurveys(scene,target,changed) {
  const scale = 1 / (360 * Math.cos(scene.lat * rad));
  return discover(0.5 + scene.lon/360 + target.east*scale/111.32,
    mercator(scene.lat) - target.north*(1+target.north*0.000083)*scale/111.16, changed);
}
// Skip terrain tracing and detail refreshes far from aerial surveys in
// Global mode. Use the same projected coordinates as the tile requests,
// with space for the look-ahead and the wider of the two detail layers.
export function nearAerialSurvey(scene, target) {
  if (scene.imagery === "Basemaps") return true;
  if (scene.imagery !== "Europe") return false;
  const scale = 1 / (360 * Math.cos(scene.lat * rad));
  const x = 0.5 + scene.lon / 360 + target.east * scale / 111.32;
  const y = mercator(scene.lat) - target.north * (1 + target.north * 0.000083) * scale / 111.16;
  const margin = 1.8 * scale / 111.16 + 5 / 2 ** 15;
  return nearSurvey(x,y,margin) || bounds.some(b => x >= b.left - margin && x <= b.right + margin &&
    y >= b.top - margin && y <= b.bottom + margin);
}

const eaSource = "https://environment.data.gov.uk/dataset/dae203a8-ba24-4c54-bab0-866b9faadb58";
export const credits = {
 NL:['Kadaster / Beeldmateriaal.nl · CC BY 4.0 · adapted','https://www.pdok.nl/'],
 BY:['Bayerische Vermessungsverwaltung · DOP20 · CC BY 4.0','https://geodaten.bayern.de/opengeodata/'],
 VL:['Bron: Digitaal Vlaanderen · bewerkt','https://www.vlaanderen.be/'],
 LU:['ACT Luxembourg · 2025 · CC0','https://data.public.lu/'],
  USA: ["USDA NAIP · USGS The National Map", "https://www.usgs.gov/programs/national-geospatial-program/national-map"],
  EA2008: ["© Environment Agency 2022 · 2007–08 survey · OGL v3", eaSource],
  EA2018: ["© Environment Agency 2022 · 2018 survey · OGL v3", eaSource],
  EA2022: ["© Environment Agency 2022 · 2022 survey · OGL v3", eaSource],
  OAM: ["© Open Imagery Network contributors · adapted · CC BY 4.0", "https://openaerialmap.org/about/"],
  FRA: ["© IGN France · BD ORTHO®", "https://www.data.gouv.fr/datasets/bd-ortho-r"],
  ESP: [
    "PNOA © Instituto Geográfico Nacional de España",
    "https://pnoa.ign.es/",
  ],
  AUT: ["Data source: basemap.at", "https://basemap.at/"],
  Swiss: [
    "SWISSIMAGE ©swisstopo · CNES, Spot Image, NPOC",
    "https://www.swisstopo.admin.ch/",
  ],
  EOX: [
    "EOxCloudless by EOX IT Services GmbH · modified Copernicus Sentinel data 2016 · CC BY 4.0",
    "https://cloudless.eox.at/",
  ],
};
for(const [k,[url,name,link]] of Object.entries(states)){
 credits[k]=[name.replace(/<YEAR>|YEAR/g,'2026')+' · adapted',link||'https://www.govdata.de/dl-de/by-2-0'];
}
for (const [key, [layer, provider, slug]] of Object.entries(canada)) {
  credits[key] = key === "VAN"
    ? ["City of Vancouver · VanMap 2018 · Contains information licensed under the Open Government Licence – Vancouver.", "https://opendata.vancouver.ca/pages/licence/"]
    : key.startsWith("ON")
    ? ["Contains information licensed under the Open Government Licence – Ontario.", "https://www.ontario.ca/page/open-government-licence-ontario"]
    : [provider + " · " + layer.split("_")[1] + " · adapted · CC BY 4.0", "https://www.donneesquebec.ca/recherche/dataset/" + slug];
}

function canadaURL(source, z, x, y) {
  if (source === "VAN") return `https://lwv-vanmap.neilgordon.workers.dev/tile/${z}/${y}/${x}`;
  const layer = canada[source][0];
  const edge = 20037508.342789244, span = 2 * edge / 2 ** z;
  const bbox = [x*span-edge, edge-(y+1)*span, (x+1)*span-edge, edge-y*span].join(",");
  if (source.startsWith("ON"))
    return `https://ws.geoservices.lrc.gov.on.ca/arcgis5/rest/services/AerialImagery/GEO_Imagery_Data_Service_${layer}/ImageServer/exportImage?bboxSR=3857&imageSR=3857&size=256,256&format=png32&f=image&bbox=${bbox}`;
  return `https://servicesmatriciels.mern.gouv.qc.ca/erdas-iws/ogc/wms/Imagerie?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&STYLES=&CRS=EPSG:3857&WIDTH=256&HEIGHT=256&FORMAT=image/png&TRANSPARENT=TRUE&LAYERS=${layer}&BBOX=${bbox}`;
}
export function tileURL(source, z, x, y) {
  x=((x%2**z)+2**z)%2**z;
  if(source==='NL')return `https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/Actueel_orthoHR/EPSG:3857/${z}/${x}/${y}.jpeg`;
  if(source==='VL')return `https://geo.api.vlaanderen.be/OMWRGBMRVL/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=omwrgbmrvl&STYLE=&FORMAT=image/png&TILEMATRIXSET=GoogleMapsVL&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}`;
  if(source==='LU')return './lux-2025/lu-'+z+'-'+x+'-'+y+'.jpg';
  if(extra[source]){
   const s=40075016.68557849/2**z,l=(x-2**(z-1))*s,t=(2**(z-1)-y)*s;
   if(states[source])return states[source][0].replace('{bbox}',[l,t-s,l+s,t].join(','));
   const [base,layer]=['https://geoservices.bayern.de/od/wms/dop/v1/dop20','by_dop20c'];
   return base+'?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&FORMAT=image/jpeg&CRS=EPSG:3857&WIDTH=256&HEIGHT=256&STYLES=&LAYERS='+layer+'&BBOX='+[l,t-s,l+s,t];
  }
  if (Object.hasOwn(canada, source)) return canadaURL(source,z,x,y);
  if (source === "OAM" || source.startsWith("EA")) return surveyTile(z,x,y)?.url;
  const query = `&SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&FORMAT=image/jpeg&TILEMATRIX=${z}&TILECOL=${x}&TILEROW=${y}`;
  switch (source) {
    case "USA":
      return `https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/${z}/${y}/${x}`;
    case "FRA":
      return (
        "https://data.geopf.fr/wmts?LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM" +
        query
      );
    case "ESP":
      return (
        "https://www.ign.es/wmts/pnoa-ma?LAYER=OI.OrthoimageCoverage&STYLE=default&TILEMATRIXSET=GoogleMapsCompatible" +
        query
      );
    case "AUT":
      return `https://maps.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/${z}/${y}/${x}.jpeg`;
    case "Swiss":
      return `https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/${z}/${x}/${y}.jpeg`;
    case "Basemaps":
      return `https://lwv-linz.neilgordon.workers.dev/aerial/${z}/${x}/${y}.webp`;
    default:
      return `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/GoogleMapsCompatible/${z}/${y}/${x}.jpg`;
  }
}
// Hysteresis avoids swapping the inner mosaic repeatedly over uneven ground.
export function detailZoom(height, last) {
  if (height < (last === 19 ? 145 : 110)) return 19;
  if (height < (last >= 18 ? 360 : 300)) return 18;
  return 16;
}
function levels(scene, target, previous) {
  if (scene.imagery === "EOX") return [13];
  // Load the distant landscape first. Each finer mosaic can then move
  // independently without uncovering bare terrain during flight.
  if (scene.imagery === "Basemaps") return [10, 12, 14, 16, 18];
  if (scene.imagery !== "Europe") return [14, 16, 18];
  const last = previous?.info?.[2]?.z;
  const z = detailZoom(target.height, last === 17 ? 18 : last);
  if (z > 16) {
    const aim = target.focus ?? target;
    const scale = 1 / (360 * Math.cos(scene.lat * rad));
    const x=0.5 + scene.lon/360 + aim.east*scale/111.32;
    const y=mercator(scene.lat) - aim.north*(1+aim.north*0.000083)*scale/111.16;
    if (bounds.some(b => canada[b.source] && x>=b.left && x<=b.right && y>=b.top && y<=b.bottom &&
      containsPoint(b.paths, (x-.5)*360, Math.atan(Math.sinh(Math.PI*(1-2*y)))/rad))) return [13,16,z];
    // The National Map tile cache ends at 1:9028 (zoom 16).
    // Keep z17 for higher-resolution OpenAerialMap flights where available.
    if (bounds.some(b=>b.source==="USA" && x>=b.left && x<=b.right && y>=b.top && y<=b.bottom))
      return nearSurvey(x,y,5/2**16) ? [13,16,17] : [13,15,16];
    if (nearSurvey(x,y,5/2**16) && !bounds.some(b=>x>=b.left && x<=b.right && y>=b.top && y<=b.bottom))
      return [13,16,17];
  }
  return [13, z === 16 ? 15 : 16, z];
}
function reusable(previous, layer, z, target, nz, curve) {
  if (nz && z >= 16 && (target.bridgeRevision || 0) !== (previous?.bridgeRevision || 0)) return false;
  if (nz && z === 18 && !!target.deckPhoto !== !!previous?.deckRequested) return false;
  if (nz && z === 18 && previous?.fineSide && previous.fineSide !== fineSide(target)) return false;
  const info = previous?.info?.[layer];
  if (z >= 15 && (info?.revision ?? 0) !== (target.revision ?? 0)) return false;
  return (!info || info.z === z) && centred(previous, layer, layerTarget(target, z, nz), curve);
}

// IGN returns valid JPEGs with opaque white margins over Lac Léman.
// SWISSIMAGE extends across the water. Check only the affected lake area,
// before clipping to the international boundary, so snow stays untouched.
export function overlapsLeman(z, x, y) {
  const n = 2 ** z;
  return x < n*(.5+6.91/360) && x+1 > n*(.5+6.13/360) &&
    y < n*mercator(46.20) && y+1 > n*mercator(46.54);
}

export function blankMargin(data) {
  // Four consecutive pure white samples along a 32 px thumbnail edge.
  for (const [start, step] of [[0,1],[992,1],[0,32],[31,32]]) {
    let run = 0;
    for (let i=0; i<32; i++) {
      const k = (start+i*step)*4;
      run = data[k]===255 && data[k+1]===255 && data[k+2]===255 ? run+1 : 0;
      if (run >= 4) return true;
    }
  }
  return false;
}

// Clip each provider independently. A border tile may need two photographs
// and a satellite background. Upper layers leave holes for the wider layer.
async function europeanLayer(
  z,
  west,
  north,
  side,
  pack,
  packedSource,
  tile,
  signal,
) {
  const width = side * 256;
  const canvas = new OffscreenCanvas(width, width);
  const ctx = canvas.getContext("2d");
  const probe = new OffscreenCanvas(32, 32).getContext("2d", {
    willReadFrequently: true,
  });
  const jobs = Array.from({ length: side * side }, (_, i) => ({
    i,
    x: i % side,
    y: Math.floor(i / side),
    sources: [],
  }));
  const n = 2 ** z;
  for (const { source, paths, left, right, top, bottom } of bounds) {
    if (
      (source in extra && z===13) || (source === "USA" && z > 16) ||
      left * n >= west + side ||
      right * n <= west ||
      top * n >= north + side ||
      bottom * n <= north
    )
      continue;
    const coverage = mask(z, west, north, width, paths);
    for (const job of jobs) {
      if(source==='LU'){
        const [x,y,n]=({16:[33883,22334,2],18:[135534,89341,4],19:[271069,178684,6]})[z]||[0,0,0];
        if(west+job.x<x||west+job.x>=x+n||north+job.y<y||north+job.y>=y+n)continue;
      }
      probe.clearRect(0, 0, 32, 32);
      probe.drawImage(
        coverage,
        job.x * 256,
        job.y * 256,
        256,
        256,
        0,
        0,
        32,
        32,
      );
      const data = probe.getImageData(0, 0, 32, 32).data;
      let full = true,
        any = false;
      for (let i = 3; i < data.length; i += 4) {
        if (data[i]) any = true;
        if (data[i] !== 255) full = false;
      }
      if (any)
        job.sources.push({ source, coverage: full ? null : coverage, full: full && !canada[source] });
    }
  }
  for (const job of jobs) {
    if (!job.sources.some(s=>s.full))
      job.surveys = surveyTiles(z,west+job.x,north+job.y);
  }
  let surveyTimeouts = 0;
  const used = new Set(),
    errors = new Map();
  async function worker() {
    const scratch = new OffscreenCanvas(256, 256).getContext("2d");
    while (jobs.length) {
      signal.throwIfAborted();
      const { i, x, y, sources, surveys } = jobs.shift();
      async function draw(source, clip) {
        if (errors.get(source) >= 5) return false;
        try {
          const blob =
            pack && source === packedSource
              ? remember(
                  [source, z, west + x, north + y].join("/"),
                  pack.tiles[i],
                )
              : await tile(z, west + x, north + y, source);
          const image = await createImageBitmap(blob);
          scratch.globalCompositeOperation = "copy";
          scratch.drawImage(image, 0, 0, 256, 256);
          image.close();
          if (canada[source]) {
            probe.clearRect(0,0,32,32);
            probe.drawImage(scratch.canvas,0,0,32,32);
            if (!probe.getImageData(0,0,32,32).data.some((v,j) => j%4===3 && v)) return false;
          }
          if (source === "USA" || extra[source]) {
            probe.clearRect(0,0,32,32);
            probe.drawImage(scratch.canvas, 0, 0, 32, 32);
            const pixels = probe.getImageData(0,0,32,32).data;
            if (blankMargin(pixels) || !pixels.some((v,i) => i%4 === 3 && v)) return false;
          }
          if (source === "FRA" && overlapsLeman(z, west+x, north+y)) {
            probe.drawImage(scratch.canvas, 0, 0, 32, 32);
            if (blankMargin(probe.getImageData(0,0,32,32).data)) {
              // Reuse the normal tile cache, attribution and satellite fallback.
              return draw("Swiss", clip);
            }
          }
          if (clip) {
            scratch.globalCompositeOperation = "destination-in";
            scratch.drawImage(clip, x * 256, y * 256, 256, 256, 0, 0, 256, 256);
          }
          ctx.drawImage(scratch.canvas, x * 256, y * 256);
          used.add(source);
          return true;
        } catch {
          signal.throwIfAborted();
          errors.set(source, (errors.get(source) || 0) + 1);
          return false;
        }
      }
      // Newer flights fill first. Older flights can show through gaps.
      // Draw official country imagery last so it always has priority.
      if (surveys?.length) {
        const mosaic = scratch;
        mosaic.clearRect(0,0,256,256);
        mosaic.globalCompositeOperation = "destination-over";
        for (const {source,url} of surveys) {
          if (source === "OAM" && surveyTimeouts >= 4) break;
          try {
            const image = await createImageBitmap(await tile(z,west+x,north+y,source,url));
            mosaic.drawImage(image,0,0,256,256);
            image.close();
            probe.clearRect(0,0,32,32);
            probe.drawImage(mosaic.canvas,0,0,32,32);
            const data = probe.getImageData(0,0,32,32).data;
            let any=false, full=true;
            for (let k=3;k<data.length;k+=4) {
              if (data[k]) any=true;
              if (data[k]!==255) full=false;
            }
            if (any) used.add(source);
            if (full) break;
          } catch (error) {
            signal.throwIfAborted();
            if (source !== "OAM") errors.set(source,1);
            else if (error.name === "TimeoutError" || error.name === "TypeError") surveyTimeouts++;
          }
        }
        ctx.drawImage(mosaic.canvas,x*256,y*256);
      }
      if (sources.length === 1 && sources[0].full) {
        if (!(await draw(sources[0].source)) && z === 13) await draw("EOX");
      } else {
        if (z === 13) await draw("EOX");
        for (const { source, coverage } of sources)
          await draw(source, coverage);
      }
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker));
  signal.throwIfAborted();
  return { canvas, sources: [...used].sort(), missing: errors.size };
}
export function needsAerial(scene, maps, target) {
  const curve = aerialCurve(scene);
  return levels(scene, target, maps).some(
    (z, i) => !reusable(maps, i, z, target, scene.imagery === "Basemaps", curve),
  );
}

export async function loadAerial(
  dev,
  texture,
  scene,
  usePack,
  progress,
  signal,
  target = { east: 0, north: 0 },
  previous = null,
) {
  const europe = scene.imagery === "Europe";
  const info = [...(previous?.info || [])];
  const basemaps = scene.imagery === "Basemaps";
  const curve = aerialCurve(scene);
  let wideMissing = 0;
  const satellite = [...(previous?.satellite ?? [])];
  const width = texture.width;
  const maps = previous ? [...previous] : Array(basemaps ? 20 : 12).fill(0);
  let next = 0,
    total = 0,
    failures = 0;
  // Keep request starts below the WMTS fair-use rate, including near tile boundaries.
  async function tile(z, x, y, source = scene.imagery, url) {
    const key = url ?? [source, z, x, y].join("/");
    if (recent.has(key)) return remember(key, recent.get(key));
    const start = Math.max(performance.now(), next);
    next = start + 70;
    await new Promise((resolve) =>
      setTimeout(resolve, start - performance.now()),
    );
    signal.throwIfAborted();
    if (basemaps && failures >= 10) throw Error("LINZ unavailable");
    const r = await fetch(url ?? tileURL(source, z, x, y), {
      signal: AbortSignal.any([signal, AbortSignal.timeout(source in extra ? 5000 : 9000)]),
    });
    if (source === "Basemaps" && [400, 401, 403, 429].includes(r.status)) failures = 10;
    if (!r.ok) throw Error("Imagery " + r.status);
    return remember(key, await r.blob());
  }
  if (scene.imagery === "LINZ")
    return dunedin(dev, texture, scene, progress, signal, tile, target);
  for (const [layer, z] of levels(scene, target, previous).entries()) {
    signal.throwIfAborted();
    const n = 2 ** z,
      x = (0.5 + scene.lon / 360) * n,
      y = mercator(scene.lat) * n;
    if (reusable(previous, layer, z, target, basemaps, curve)) continue;
    const wider = basemaps && z === 18;
    const side = wider ? fineSide(target) : width / 256;
    const scale = n / (side * 360 * Math.cos(scene.lat * rad));
    const aim = layerTarget(target, z, basemaps);
    const cx = x + (aim.east * side * scale) / 111.32,
      cy =
        y -
        (aerialNorth(aim.north, curve) * side * scale) / 111.16;
    const paris = europe && scene.lat === 48.86255 && scene.lon === 2.288;
    const pack =
      (usePack || paris) &&
      z <= 16 &&
      !previous &&
      Math.max(Math.abs(cx - x), Math.abs(cy - y)) < 1
        ? await packed(z, paris).catch(() => null)
        : null;
    const west = pack?.west ?? Math.round(cx - side / 2),
      north = pack?.north ?? Math.round(cy - side / 2);
    if (europe) {
      const result = await europeanLayer(
        z,
        west,
        north,
        side,
        pack,
        paris ? "FRA" : "Swiss",
        tile,
        signal,
      );
      failures += result.missing;
      // Only process SWISSIMAGE mosaics intersecting the Marchissy survey.
      if(z>=16 && result.sources.includes("Swiss") &&
          west/n<.51742 && (west+side)/n>.51720 &&
          north/n<mercator(46.475) && (north+side)/n>mercator(46.529)){
        try{await streets(result.canvas,scene,z,west,north,side,signal,"marchissy")}
        catch(error){signal.throwIfAborted();console.warn("Using unmodified aerial imagery.",error)}
        signal.throwIfAborted();
      }
      // Clear stale detail on crossing out of coverage. Empty layers still
      // have a centre so flight over satellite-only areas does not poll.
      if (
        result.sources.length ||
        previous?.info?.[layer]?.sources.length ||
        !previous
      )
        upload(dev, texture, layer, result.canvas);
      total += result.sources.length;
      info[layer] = { z, sources: result.sources, revision: target.revision };
      maps.splice(
        4 * layer,
        4,
        (x - west) / side,
        (y - north) / side,
        scale / 111.32,
        scale / 111.16,
      );
      progress(Object.assign([...maps], { info: [...info] }), layer);
      continue;
    }
    const wide = basemaps && z < 14;
    let usedSatellite = false;
    const canvas = new OffscreenCanvas(side * 256, side * 256),
      ctx = canvas.getContext("2d");
    const queue = Array.from({ length: side * side }, (_, i) => ({
      col: i % side,
      row: Math.floor(i / side),
    }));
    let count = 0;
    await Promise.all(
      Array.from({ length: 6 }, async () => {
        while (queue.length && failures < 10 && !signal.aborted) {
          const { col, row } = queue.shift();
          try {
            const x = west + col, y = north + row;
            let blob;
            try {
              blob = await tile(z, x, y);
            } catch (error) {
              if (!wide || signal.aborted || failures >= 10) throw error;
              blob = await tile(z, x, y, "EOX");
              usedSatellite = true;
            }
            const image = await createImageBitmap(blob);
            ctx.drawImage(image, col * 256, row * 256);
            image.close();
            count++;
          } catch {
            failures++;
          }
        }
      }),
    );
    signal.throwIfAborted();
    if (count) {
      let surface = canvas;
      if (wider) {
        // Stitch before scaling so tile edges agree. Keep the GPU allocation fixed.
        surface = new OffscreenCanvas(width, width);
        surface.getContext("2d", { willReadFrequently: true }).drawImage(canvas, 0, 0, width, width);
      }
      if (basemaps && z >= 16) {
        try {
          await streets(surface, scene, z, west, north, side, signal);
        } catch (error) {
          signal.throwIfAborted();
          console.warn("Using unmodified aerial imagery.", error);
        }
        signal.throwIfAborted();
      }
      let deckImage=z===18 ? null : previous?.deckImage;
      if(basemaps && z>=16 && target.bridgeLayer){
        const {repair,decks}=target.bridgeLayer;
        // Reuse the street-adjusted snapshot that repair already takes.
        // Upload synchronously with the matching z18 map transform.
        const deck=wider && count===side*side && target.deckPhoto;
        const capture=deck ? source=>{
          try{
            upload(dev,deck.texture,0,source);
            deckImage=++deck.uploads;
          }catch(e){console.warn("Using painted decks",e)}
        } : null;
        repair(surface,decks,z,west,north,side,capture);
      }
      upload(dev, texture, layer, surface);

      maps.splice(
        4 * layer,
        4,
        (x - west) / side,
        (y - north) / side,
        scale / 111.32,
        scale / 111.16,
      );
      total += count;
      satellite[layer] = usedSatellite;
      progress(Object.assign([...maps], { satellite: [...satellite], deckImage, deckRequested:z===18 ? !!target.deckPhoto : previous?.deckRequested, bridgeRevision: z===18 ? target.bridgeRevision : previous?.bridgeRevision, fineSide: wider ? side : previous?.fineSide }), layer);
    }
    // Keep loading the local survey after isolated gaps in the outer layer.
    if (wide && failures < 10) {
      wideMissing += failures;
      failures = 0;
    } else if (failures >= 10) break;
  }
  if (!total && !info.some((layer) => layer.sources.length))
    throw Error("No imagery available");
  return failures + wideMissing;
}
