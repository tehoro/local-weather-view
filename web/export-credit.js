// Identify the rendering software without asserting authorship of the scene.
const software = "Local Weather View by Neil Gordon | https://localweatherview.neilgordon.me/";
const bytes = (text) => new TextEncoder().encode(text);
const uint32 = (x) => new Uint8Array([x >>> 24, x >>> 16, x >>> 8, x]);

function pngChunk(body) {
  let crc = 0xffffffff;
  for (const b of body) {
    crc ^= b;
    for (let i = 0; i < 8; i++)
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return new Blob([uint32(body.length - 4), body, uint32(~crc)]);
}

function png(blob, description) {
  // Canvas always writes the 8-byte signature and 25-byte IHDR first.
  return new Blob([
    blob.slice(0, 33), pngChunk(bytes("tEXtSoftware\0" + software)),
    description ? pngChunk(bytes("iTXtDescription\0\0\0\0\0" + description)) : "",
    blob.slice(33),
  ], { type: blob.type });
}

function metadata(description) {
  const safe = description?.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
  return bytes(`<x:xmpmeta xmlns:x="adobe:ns:meta/">
<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmp:CreatorTool="${software}"/>
${safe ? `<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:description><rdf:Alt><rdf:li xml:lang="x-default">${safe}</rdf:li></rdf:Alt></dc:description></rdf:Description>` : ""}
</rdf:RDF></x:xmpmeta>`);
}

async function jpeg(blob, description) {
  // One big-endian EXIF directory entry, tag Software (ASCII).
  const text = bytes(software + "\0");
  const tiff = new Uint8Array(26 + text.length);
  const view = new DataView(tiff.buffer);
  tiff.set([0x4d, 0x4d, 0, 42]);
  view.setUint32(4, 8);
  view.setUint16(8, 1);
  view.setUint16(10, 0x0131);
  view.setUint16(12, 2);
  view.setUint32(14, text.length);
  view.setUint32(18, 26);
  tiff.set(text, 26);
  const header = new DataView(await blob.slice(0, 6).arrayBuffer());
  const start = header.getUint16(2) === 0xffe0 ? 4 + header.getUint16(4) : 2;
  const size = tiff.length + 8;
  const xmp = description && new Blob(["http://ns.adobe.com/xap/1.0/\0",metadata(description)]);
  const length = xmp && xmp.size + 2;
  return new Blob([
    blob.slice(0, start), new Uint8Array([0xff, 0xe1, size >> 8, size]),
    "Exif\0\0", tiff,
    ...(xmp && length <= 65535 ? [new Uint8Array([0xff,0xe1,length >> 8,length]),xmp] : []),
    blob.slice(start),
  ], { type: blob.type });
}

export async function encodePhoto(canvas, format, description) {
  const blob = await new Promise(resolve =>
    canvas.toBlob(resolve, format === "jpeg" ? "image/jpeg" : "image/png", 0.95));
  if (blob?.type === "image/jpeg") return jpeg(blob, description);
  if (blob?.type === "image/png") return png(blob, description);
  throw Error("Could not encode photo");
}

// Adobe's top-level XMP UUID works for both fragmented MediaRecorder output
// and regular MP4. Append without shifting any existing media offsets.
export async function creditVideo(blob, description) {
  if (blob.type.split(";")[0] !== "video/mp4") return blob;
  const uuid = new Uint8Array([
    0xbe, 0x7a, 0xcf, 0xcb, 0x97, 0xa9, 0x42, 0xe8,
    0x9c, 0x71, 0x99, 0x94, 0x91, 0xe3, 0xaf, 0xac,
  ]);
  const xmp = metadata(description);
  // A zero-sized box extends to EOF. Give it its actual size before appending.
  // Read only box headers, keeping even long videos in Blob storage.
  let insert = blob.size;
  for (let pos = 0; pos < blob.size;) {
    const header = new DataView(await blob.slice(pos, pos + 16).arrayBuffer());
    if (header.byteLength < 8) return blob;
    // Keep a terminal movie fragment random access index at EOF.
    if (header.getUint32(4) === 0x6d667261) {
      insert = pos;
      break;
    }
    let size = header.getUint32(0);
    if (size === 0) {
      if (blob.size - pos > 0xffffffff) return blob;
      blob = new Blob([blob.slice(0, pos), uint32(blob.size - pos), blob.slice(pos + 4)], {type: blob.type});
      break;
    }
    if (size === 1) {
      if (header.byteLength < 16) return blob;
      size = Number(header.getBigUint64(8));
      if (size < 16) return blob;
    }
    if (size < 8 || pos + size > blob.size) return blob;
    pos += size;
  }
  return new Blob([
    blob.slice(0, insert), uint32(24 + xmp.length), "uuid", uuid, xmp, blob.slice(insert),
  ], {type: blob.type});
}

// The footer travels with a cropped clip or a shared photo. Collect the union
// of sources across the actual rendered frames for the end card and metadata.
const about = "localweatherview.neilgordon.me/about.html";
const osm = "© OpenStreetMap contributors";
const osmURL = "openstreetmap.org/copyright";
const linz = "© LINZ CC BY 4.0 © Imagery Basemap contributors";
const join = parts => parts.filter(Boolean).join(" · ");
export const creditSeconds = 4;

export function exportSources(scene, still = false) {
  const year = scene.run.slice(0, 4);
  const weather = scene.era ? "ERA5 · Modified Copernicus C3S 2026 CC BY 4.0" : scene.global ? "" : scene.km ? "WRF by Neil Gordon" :
    scene.model === "amps" ? "NSF NCAR AMPS · Polar WRF · adapted" :
    scene.model === "hrrr" ? "NOAA · HRRR 3 km" :
    ["icon-nz","icon-au"].includes(scene.model) ? "Modified DWD ICON · CC BY 4.0" :
    scene.model === "icon-eu" ? "Modified DWD ICON-EU" : "Source: MeteoSwiss · adapted ICON-CH1-EPS · CC BY 4.0";
  const terrain = scene.preparedTerrain ? "©swisstopo / COP-DEM" : "© Mapterhorn";
  const images = new Set(), cities = new Set();
  let swell, coastalDepth, trees, lakes, lights, stars, cams, ifs, basemap, mapped;
  let footer, previous;
  function observe(frame) {
    // Avoid measuring text on every frame. Keep each immutable footer with
    // its own GPU readback, even if the next frame changes the active sources.
    if (previous && frame.swell === previous.swell && frame.coastalDepth === previous.coastalDepth && frame.image === previous.image && frame.city === previous.city &&
        frame.trees === previous.trees && frame.lakes === previous.lakes &&
        frame.stars === previous.stars && frame.lights === previous.lights &&
        frame.cams === previous.cams && frame.ifs === previous.ifs) return footer;
    previous = frame;
    swell ||= frame.swell;
    coastalDepth ||= frame.coastalDepth;
    trees ||= frame.trees;
    lakes ||= frame.lakes;
    stars ||= frame.stars;
    lights ||= frame.lights;
    cams ||= frame.cams;
    ifs ||= frame.ifs;
    const image = frame.image || "";
    const city = frame.city || "";
    const usesOSM = frame.lights || image.includes(osm) || city.includes(osm);
    mapped ||= usesOSM;
    basemap ||= image.includes(linz);
    // Only collapse known duplicate notices. Keep regional wording and URLs.
    const extra = image.split(" · ").filter(s => s !== linz && s !== "Streets " + osm + ", ODbL").join(" · ");
    if (extra) images.add(extra);
    const building = city.replace(osm + ", ", "").split(" · ").filter(s => s !== osm).join(" · ");
    if (building) cities.add(building);
    const labels = [
      "Local Weather View by Neil Gordon",
      image.includes(linz) ? linz : (frame.coastalDepth || frame.trees || frame.lakes || city.includes("LINZ")) && "© LINZ CC BY 4.0",
      frame.swell && (scene.era ? "ERA5-Ocean" : "Météo-France MFWAM swell") + " via Open-Meteo CC BY 4.0",
      usesOSM && osm + " (ODbL)",
      still && usesOSM && osmURL,
      extra,
      (scene.preparedTerrain || city.includes("swisstopo")) && !image.includes("swisstopo") && "©swisstopo",
      scene.km || frame.ifs ? "Modified ECMWF data © ECMWF " + year : weather,
      frame.cams && "Modified Copernicus CAMS " + year,
      (scene.km || frame.ifs || frame.cams) && "CC BY 4.0",
      !image.includes(about) && about,
    ];
    footer = join(labels);
    return footer;
  }
  function groups() {
    const weatherSources = [weather, swell && (scene.era ? "ERA5-Ocean" : "Météo-France MFWAM swell") + " adapted via Open-Meteo CC BY 4.0 · Marine sources at "+about+"#marine", (scene.km || ifs) && "Modified ECMWF data © ECMWF " + year + " CC BY 4.0",
      cams && "Contains modified Copernicus Atmosphere Monitoring Service information (" + year + "), CC BY 4.0"];
    return [
      ["Weather", join(weatherSources)],
      ["Landscape", join([scene.day && "Modern terrain and buildings", terrain, coastalDepth && "Depths adapted from LINZ NZ Coastal Elevation CC BY 4.0", lakes && "Lake outlines adapted from LINZ Topo50 CC BY 4.0",
        basemap && linz, ...images])],
      ["Structures", join([...cities])],
      ["Vegetation", trees && "Canopy adapted from LINZ LiDAR CC BY 4.0 · © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium"],
      ["Map data", mapped && join([osm + " (ODbL)", osmURL, lights && "Water via OpenMapTiles / OpenFreeMap"])],
      ["Lighting", lights && "Adapted from NASA Earth Observatory Black Marble 2016 / VIIRS"],
      ["Night sky", stars && "© NASA SVS / E. Wright · XHIP / D3 Celestial"],
    ].filter(([,value]) => value);
  }
  function description() {
    return [...groups().map(([k,v]) => k+" · "+v), "https://"+about,
      "https://creativecommons.org/licenses/by/4.0/"].join("\n");
  }
  return {observe, groups, description};
}
