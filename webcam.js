// Roundshot settings.json coordinates. Fit centre, horizon and roll to
// 15 Dec 2026 skylines. Estimated heights use terrain plus ~8 m where
// provider altitude conflicts with the camera site.
export const gorn = {
  id:"gornergrat",lat:45.98314,lon:7.78331,msl:3110,bearing:265.5,pitch:-1.3,fov:66,
  title:"Gornergrat · Matterhorn",site:"https://gornergrat.roundshot.com/",
  credit:"MGB",owner:"Matterhorn Gotthard Bahn",folder:"654a1a9541a1f0.15183569",
  centre:2269.3/4877,width:4877,horizon:426.1,roll:0,
};
export const cameras = [
  {
    id:"kirchbuehl",lat:46.627035,lon:8.046107,msl:1110,estimated:true,bearing:202,pitch:13,fov:72,
    title:"Grindelwald · Kirchbühl – Eiger",site:"https://kirchbuehl.roundshot.com/",
    credit:"Hotel Kirchbühl",folder:"53a9904e274b39.54073038",
    centre:2708.5/5718,width:5718,horizon:684.8,roll:16.2,
  },{
    id:"maennlichen",lat:46.610971,lon:7.942,msl:2233,estimated:true,bearing:159,pitch:2,fov:72,
    title:"Männlichen · Eiger to Jungfrau",site:"https://maennlichen.roundshot.com/",
    credit:"GGM",owner:"Grindelwald-Männlichen Gondelbahn AG",folder:"5dea20fe356da5.66127651",
    centre:790/5376,width:5376,horizon:439.7,roll:-1.2,
  },{
    id:"birg",lat:46.56235,lon:7.85823,msl:2670,bearing:96,pitch:1,fov:72,
    title:"Birg · Bernese Alps",site:"https://schilthorn.roundshot.com/birg/",
    credit:"Schilthorn",folder:"5639f2324797c3.98380703",
    centre:941.9/5952,width:5952,horizon:505.4,roll:9.5,
  },{
    id:"allmendhubel",lat:46.56413,lon:7.887601,msl:1939,estimated:true,bearing:117,pitch:2,fov:72,
    title:"Mürren · Allmendhubel – Jungfrau",site:"https://schilthorn.roundshot.com/allmendhubel/",
    credit:"Schilthorn",folder:"5639f2dbddec02.49212452",
    centre:3959.4/7840,width:7840,horizon:512.1,roll:13.9,
  },gorn,
];
// Keep the initial rectilinear view inside the cylindrical image vertically,
// including on taller tablet displays. Manual zoom remains unrestricted.
export function openingFov(camera,aspect) {
  const rad=Math.PI/180, focal=camera.width/(2*Math.PI);
  const margin=Math.abs(camera.roll)+3;
  const top=Math.atan((camera.horizon-margin)/focal)-camera.pitch*rad;
  const bottom=Math.atan((1024-camera.horizon-margin)/focal)+camera.pitch*rad;
  return Math.min(camera.fov,2*Math.atan(aspect*Math.tan(Math.min(top,bottom)))/rad);
}

// The public Roundshot viewer takes the panorama's left/top offset in
// thousandths of the displayed image. At zoom 0 it fills the window.
export function cameraURL(camera, aspect, imageId) {
  const fraction = Math.min(1, aspect * 1024 / camera.width);
  const x = Math.round(1000 * (fraction / 2 - camera.centre));
  const id = Number.isSafeInteger(imageId) && imageId > 0 ? "&imgid=" + imageId : "";
  return camera.site + "#/?x=" + x + "&y=0&zoom=0" + id;
}

const zone = "Europe/Zurich";
const swiss = new Intl.DateTimeFormat("sv-SE", {
  timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit",
});
const caption = new Intl.DateTimeFormat("en-GB", {
  timeZone: zone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZoneName:"short",
});
const limit = 15 * 60000;

// Roundshot's numeric timestamps encode Swiss wall time as if it were UTC.
// Reject nonexistent times and the ambiguous autumn hour.
export function closestImage(items, target) {
  let best;
  for (const {status, id, datetime} of items) {
    if (status !== "finished" || !Number.isSafeInteger(id) || id <= 0 ||
        !Number.isSafeInteger(datetime)) continue;
    const wall = datetime * 1000;
    const times = [wall - 3600000, wall - 7200000];
    if (!times.some(t => Math.abs(t - target) <= limit)) continue;
    const label = new Date(wall).toISOString().slice(0,16).replace("T"," ");
    const valid = times.filter(t => swiss.format(t) === label);
    if (valid.length !== 1) continue;
    const t = valid[0], diff = Math.abs(t - target);
    if (diff <= limit && (!best || diff < best.diff || (diff === best.diff && t < best.t)))
      best = {id, t, diff};
  }
  return best;
}

// Look up metadata only. Imagery remains on the official site.
async function listing(camera,date) {
  const [year, month, day] = date.split("-");
  const url = new URL("archive_sliderfeed.json", camera.site);
  url.search = new URLSearchParams({range:"d", year, month:+month, day:+day});
  const response = await fetch(url, {credentials:"omit", cache:"no-store", signal:AbortSignal.timeout(8000)});
  if (!response.ok) throw Error("Archive unavailable");
  return (await response.json()).slider_feed;
}

export async function latestImageTime(camera,now=Date.now()) {
  for (const offset of [0,86400000]) {
    const items = await listing(camera,swiss.format(now-offset).slice(0,10));
    for (const item of items.sort((a,b)=>b.datetime-a.datetime)) {
      for (const hours of [1,2]) {
        const target=item.datetime*1000-hours*3600000;
        if (target<=now && closestImage([item],target)?.t===target) return target;
      }
    }
  }
  throw Error("No recent webcam image available.");
}

async function lookup(camera, target) {
  if (!Number.isFinite(target) || target > Date.now()) return;
  const days = new Set([-limit, limit].map(offset => swiss.format(target + offset).slice(0,10)));
  const results = await Promise.allSettled([...days].map(date => listing(camera,date)));
  return closestImage(results.flatMap(r => Array.isArray(r.value) ? r.value : []), target);
}

// Open synchronously during the click. Only the provider displays the image.
export function cameraLink(camera, getTime) {
  const link = document.createElement("a");
  link.href = cameraURL(camera, innerWidth / innerHeight);
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  const label = "Open webcam in new window ↗";
  link.textContent = label;
  link.title = camera.title + " · " + (camera.owner || camera.credit) +
    " · Closest image within 15 minutes, otherwise latest";
  let reset;
  link.addEventListener("click", async event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const target = getTime();
    const width = Math.min(960, Math.round(screen.availWidth * .55));
    const height = Math.min(680, Math.round(screen.availHeight * .75));
    const popup = window.open("", "_blank", "popup,width=" + width + ",height=" + height)
      || window.open("", "_blank");
    if (!popup) return;
    event.preventDefault();
    popup.opener = null;
    popup.document.title = camera.title;
    popup.document.body.textContent = "Opening official webcam…";
    const image = await lookup(camera, target).catch(() => null);
    if (popup.closed) return;
    const aspect = popup.innerWidth / popup.innerHeight || width / height;
    popup.location.replace(cameraURL(camera, aspect, image?.id));
    link.textContent = image ? "Webcam · " + caption.format(image.t) + " ↗" :
      "Webcam · Latest image ↗";
    clearTimeout(reset);
    reset = setTimeout(() => { link.textContent = label; }, 9000);
  });
  return link;
}
