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
// Use the current aspect as an estimate for the new tab.
export function cameraURL(camera, aspect) {
  const fraction = Math.min(1, aspect * 1024 / camera.width);
  const x = Math.round(1000 * (fraction / 2 - camera.centre));
  return camera.site + "#/?x=" + x + "&y=0&zoom=0";
}

// Only link to the official site. No image downloads or archive queries.
export function cameraLink(camera) {
  const link = document.createElement("a");
  const aim = () => { link.href = cameraURL(camera, innerWidth / innerHeight); };
  aim();
  link.addEventListener("click", aim);
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = "Open official webcam ↗";
  link.title = camera.title + " · " + (camera.owner || camera.credit);
  return link;
}
