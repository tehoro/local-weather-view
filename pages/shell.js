import {organize} from "./settings.mjs";
import { pilotControls } from "./pilot.js";
import "./display.js";
import { saved } from "./saved.js";
const $ = (id) => document.getElementById(id);
const path = {
  expand: "M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5",
  shrink: "M9 4v5H4m16 0h-5V4m0 16v-5h5M4 15h5v5",
  map: "M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z M9 3v15 M15 6v15",
  layers: "M2 7l10-5 10 5-10 5z M2 12l10 5 10-5 M2 17l10 5 10-5",
  constellation: "M5 16L9 5L19 10L15 19L5 16 M3 16a2 2 0 1 0 4 0a2 2 0 1 0-4 0 M7 5a2 2 0 1 0 4 0a2 2 0 1 0-4 0 M17 10a2 2 0 1 0 4 0a2 2 0 1 0-4 0 M13 19a2 2 0 1 0 4 0a2 2 0 1 0-4 0",
  stars: "M10 3l2.2 6.8L19 12l-6.8 2.2L10 21l-2.2-6.8L1 12l6.8-2.2z M19 2v6m-3-3h6 M19 17v4m-2-2h4",
  bulb: "M9 17h6M10 21h4M9 17c0-4-4-4-4-9a7 7 0 0 1 14 0c0 5-4 5-4 9 M12 17v-6l-2-2m2 2 2-2",
  city: "M2 21h20M4 21V3h10v18m0-12h6v12M7 7h.5m3 0h.5M7 11h.5m3 0h.5M7 15h.5m3 0h.5",
  tree: "M12 2L5 11h3l-5 7h18l-5-7h3zM12 18v4",
  cloud: "M6 19a5 5 0 1 1 1-10 6 6 0 0 1 11.8 1A4.5 4.5 0 0 1 18 19Z",
  haze: "M3 9h18M6 13h12M3 17h18M8 9a4 4 0 0 1 8 0",
  tag: "M3 4h9l10 10-8 8L3 11z M9 8a1 1 0 1 1-2 0 1 1 0 1 1 2 0",
  drone:
    "M8 10h8v5H8z M8 11H4V7m12 4h4V7M1 6h6m10 0h6M10 15l-2 4m6-4 2 4M12 12.5h.1",
  camera: "M3 7h4l2-3h6l2 3h4v13H3z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
  gear: "M10 2h4l.6 2.6 2 .9 2.5-1.1 2 3.4-2 1.9.1 3.4 2.1 1.9-2 3.6-2.7-.9-2 1.3-.6 3h-4l-.6-3-2-1.3-2.7.9-2-3.6 2.1-1.9.1-3.4-2-1.9 2-3.4 2.5 1.1 2-.9z M15.5 12a3.5 3.5 0 1 0-7 0 3.5 3.5 0 1 0 7 0",
  close: "M5 5l14 14M5 19L19 5",
  temp: "M9 14V5a3 3 0 1 1 6 0v9a5 5 0 1 1-6 0M12 11v7",
  wind: "M2 8h11a3 3 0 1 0-3-3M2 12h17a2 2 0 1 0-2-2M4 16h10a3 3 0 1 1-3 3",
  rain: "M12 2C9 7 5 11 5 15a7 7 0 1 0 14 0c0-4-4-8-7-13Z",
  snow: "M12 2v20M3 7l18 10M3 17L21 7M9 4l3 3 3-3M9 20l3-3 3 3M4 11l4-1-1-4M17 18l-1-4 4-1M4 13l4 1-1 4M17 6l-1 4 4 1",
  chart: "M3 4v16h18M6 15l5-6 4 3 6-8",
};
const icon = (k) =>
  '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="' +
  path[k] +
  '"/></svg>';
const button = (id, k, title) =>
  '<button class="orb" id="' +
  id +
  '" title="' +
  title +
  '" aria-label="' +
  title +
  '">' +
  icon(k) +
  "</button>";
const pref = (key, value) => {
  try {
    if (value === undefined) return localStorage.getItem("lwv." + key);
    localStorage.setItem("lwv." + key, value);
  } catch {}
};
const back = $("back"),
  header = document.querySelector("header"),
  nav = document.querySelector("nav"),
  [direction, quality] = document.querySelectorAll("body>.row");
const [about] = document.querySelectorAll("body>a:not(#back)");
const extra = $("device").parentElement;
const intro = document.createElement("div");
intro.id = "top";
intro.innerHTML =
  '<div id="titleBlock"><strong id="placeTitle">Local Weather View</strong><span id="model"></span></div>' +
  button("layersSwitch", "layers", "Display layers") +
  '<div id="layerRow" role="group" aria-label="Display layers" hidden></div>' +
  button("fly", "drone", "Drone mode") +
  '<button type="button" class="orb" id="qualitySwitch">A</button>' +
  button("snapshot", "camera", "Save photo or record video") +
  button("screenSwitch", "expand", "Enter full screen") +
  '<button type="button" class="orb" id="help" aria-label="Controls guide" title="Controls guide" aria-haspopup="dialog">?</button>' +
  button("gear", "gear", "Settings");
intro.querySelector("#snapshot").disabled = true;
intro.querySelector("#fly").disabled = true;
intro.querySelector("#fly").setAttribute("aria-pressed", "false");
back.innerHTML = icon("map");
back.className = "orb";
back.title = "Choose location";
back.setAttribute("aria-label", back.title);
intro.prepend(back);
const bottom = document.createElement("div");
bottom.id = "bottom";
bottom.innerHTML =
  '<div id="stripCredits"></div><div id="strip"><div id="when"><span id="day"></span></div><div id="readings">' +
  ["temp", "wind", "rain", "snow"]
    .map(
      (k) =>
        '<span title="' +
        {
          temp: "Surface air temperature",
          wind: "Surface wind from",
          rain: "Surface rain rate",
          snow: "Surface snow rate in water equivalent",
        }[k] +
        '">' +
        icon(k) +
        '<b id="wx' +
        k +
        '">—</b></span>',
    )
    .join("") +
  '</div><div id="direction"><div id="flightReadings" role="group" aria-label="At drone height">' +
  '<span><span id="elevation"></span> · <span id="msl"></span></span><span id="flightWeather"><b id="flightTemp">—</b> · <b id="flightWind">—</b></span></div></div>' +
  button("graph", "chart", "Meteogram") +
  '</div><div id="transport"></div>';
$("met").open = false;
bottom.querySelector("#readings").setAttribute("aria-label","Surface weather");
bottom.querySelector("#direction").prepend($("angle"));
bottom.querySelector("#transport").append(nav, $("seek"));
bottom.append($("met"));
const panel = document.createElement("dialog");
panel.id = "panel";
panel.innerHTML =
  '<div id="cap"><strong id="panelTitle">Settings</strong>' +
  button("dismiss", "close", "Close") +
  '</div><section class="saved"></section><section id="options"><div id="quick"><label><input type="checkbox" id="chartSwitch"> Show meteogram</label><label><input type="checkbox" id="motion"> Use device motion</label><label><input type="checkbox" id="full"> Use full screen</label></div><small id="motionNote"></small><small>Tap the image to hide or restore the controls. Drag to look around. Pinch or scroll to zoom. Slide two fingers down to rise or up to descend by default. Shift-drag does the same. Slide two fingers sideways to change time.</small><small>Tap the drone to fly. The left stick changes height and turns. The right stick moves forward, back and sideways. Drag the view to aim, pinch to zoom or double-tap to level. Tap the drone again to stay here and watch the weather.</small><small>Use WASD to move, Q/E to turn and R/F to climb or descend. Hold full lift to climb or descend faster. Shift temporarily boosts manual travel. C toggles cruise, Space brakes, Home resets and Esc leaves flight. Outside Drone mode, hold Space and drag to reposition or scroll to travel.</small><small>Hold MSL keeps altitude above sea level, climbing if needed to clear terrain. Follow terrain keeps height above ground. Tap Cruise to fly straight ahead or keep your current movement. Tap Cruise again to hover. The slider sets horizontal speed for cruise and manual flight in your selected wind units. AGL is height above ground. MSL is altitude above mean sea level. Release the height slider at its upper end to extend the range. Terrain loads ahead as you fly. Flight range depends on terrain and forecast coverage. Surface readings follow the nearest forecast cell below you. The temperature and wind beside AGL follow the drone. ≈ marks a temperature estimated from the surface. Wind is interpolated between model levels. Reset returns you to your starting viewpoint.</small><details id="units"><summary>Units</summary></details><details id="camera"><summary>Camera &amp; imagery</summary><label><input type="checkbox" id="invertAltitude"> Invert altitude gesture (drag up to rise)</label></details><details id="weather"><summary>Weather &amp; playback</summary></details><details id="more"><summary>Forecast &amp; performance</summary></details></section>';
const toast = document.createElement("output");
toast.id = "notice";
toast.hidden = true;
let hideToast;
document.body.append(intro, bottom, panel, toast);
// The row is independent of the transient quality and capture menus.
const layers=$("layersSwitch"), row=$("layerRow");
layers.setAttribute("aria-controls",row.id);
function expandLayers(open){
  row.hidden=!open;
  layers.setAttribute("aria-expanded",String(open));
  layers.title=open?"Collapse display layers":"Show display layers";
}
expandLayers(false);
layers.onclick=()=>expandLayers(row.hidden);
intro.addEventListener("keydown",event=>{
  if(event.key==="Escape" && !row.hidden && (event.target===layers || row.contains(event.target))){
    expandLayers(false);
    layers.focus();
  }
});
for(const [id,key,label,title] of [
  ["skySwitch","cloud","Clouds","Clouds and precipitation"],
  ["hazeSwitch","haze","Haze","Atmospheric haze"],
  ["starsSwitch","stars","Stars","Stars, planets and Milky Way · visible after dark"],
  ["guideSwitch","constellation","Sky labels","Label visible planets and constellations"],
  ["lightsSwitch","bulb","Lights","Artificial lighting · visible after dark"],
  ["buildingsSwitch","city","Buildings","3D buildings"],
  ["treesSwitch","tree","Trees","Trees"],
  ["nameSwitch","tag","Labels","Peak and place names"],
]){
  row.insertAdjacentHTML("beforeend",button(id,key,title));
  const item=$(id);
  item.insertAdjacentHTML("beforeend","<span>"+label+"</span>");
  item.hidden=!["skySwitch","hazeSwitch","nameSwitch"].includes(id);
}
// Use the original input so settings, keyboard shortcuts and rendering agree.
function bindLayer(id,input){
  const item=$(id);
  const sync=()=>{
    item.setAttribute("aria-pressed",String(input.checked));
    item.disabled=input.disabled;
  };
  input.addEventListener("change",sync);
  item.onclick=()=>input.click();
  sync();
  item.hidden=false;
}
// Keep the full-resolution reference off the initial weather download.
const guideItems = [
['map','Map','Return to your map and view setup.'],
['layers','Layers','Open the display row. Leave it open during playback or tap Layers again to collapse it. Blue means on.'],
['stars','Stars','Show stars, planets and the Milky Way at night.'],
['bulb','Lights','Show city lights, reflections and skyglow at night. Nearby water outlines load automatically.'],
['city','Buildings','Show 3D buildings and nearby New Zealand bridges where available.'],
['tree','Trees','Show trees where available.'],
['cloud','Clouds','Show or hide clouds, rain and falling snow.'],
['haze','Haze','Toggle atmospheric haze.'],
['tag','Labels','Identify visible peaks and places.'],
['drone','Drone','Tap to fly. Tap again to stay at this viewpoint.'],
['A','Quality','Choose adaptive (A) or a fixed resolution.'],
['camera','Photo & video','Save a photo or record a video over a chosen time range.'],
['expand','Full screen','Enter or exit full screen on supported browsers.'],
['?','Help','Open this guide, enlarge it or save a copy.'],
['gear','Settings','Choose units, imagery and playback options.'],
['chart','Forecast chart','Show or hide the forecast graph.']];
const guide = document.createElement("dialog");
guide.id = "guide";
guide.setAttribute("aria-label", "Main screen and drone controls");
guide.innerHTML = `<div><strong>Controls</strong><button id="zoomGuide">Enlarge</button>
<a href="controls.jpg" download="Local Weather View controls.jpg">Save</a>
<button id="closeGuide" autofocus>Close</button></div>
<section><img alt="Local Weather View main screen and drone controls cheat sheet">
<article id="guideText">
<p><b>Version 0.8.0 · Time Machine</b> · Choose an example or pick a place and a local date. Custom dates open at local noon. Examples open at a time chosen for the event. ERA5 estimates weather on a roughly 31 km grid. Buildings and terrain are modern. Clear sky lets you explore the Sun and stars without fetching weather. <a href="./era5.html">Examples, limits and sources</a></p>
<p><b>Version 0.7.6 · New Zealand shorelines</b> · Wide views from the coast keep detailed LINZ imagery nearby. Zoom in to focus on the opposite shore. A sea-level filter reduces stray shrubs in the water.</p>
<p><b>Night reflections</b> · After dark, turn on <b>Layers → Lights</b> and <b>Buildings</b>. Look across a harbour or lake and press Play to see waterfront reflections move with the waves.</p>
<p><b>Pause for a sharper view</b> · Pausing the timeline freezes wave motion so Adaptive can sharpen the scene and save battery. Press Play to resume.</p>
<p><b>Offshore waves and reflections</b> · Look out to sea from a headland or across a mapped New Zealand lake. The wind over the water can differ from the surface reading below the camera. Try facing the setting Sun and stepping through the last hour of daylight to see its reflection move out towards the horizon. A long stretch of open water upwind gives waves room to grow. Strong winds bring whitecaps, streaks of foam and blowing spray. These are visual estimates of local wind waves. Swell, tides and breaking surf at the shore are excluded.</p>
<p>Turn off <b>Settings → Animate wind waves</b> to keep wave motion off during playback and in exported videos. Reduced motion starts with waves paused.</p>
<p><b>Falling snow</b> · Near the ground, the forecast snowfall rate helps set how many flakes you see. Fine snow softens distant hills. As you climb, the view follows the snow and temperature at the camera.</p>
<p><b>Cinematic flights</b> · Tap <b>Drone → Flights</b>. For an <b>Orbit</b>, tap the ground to choose a centre, then set the radius, height and direction. For <b>Waypoints</b>, use <b>Add view</b> as you fly or <b>Plot on map</b>. Map points inherit the last altitude above sea level.</p>
<p>Choose a duration and <b>Preview</b> the route. Pause or scrub to check clearance, especially near buildings. <b>Record video</b> follows the route at the selected forecast time. Your plan stays in this browser for this view.</p>
<p><b>Export credits</b> · Photos and videos show a short credit. Both flight and forecast videos add four seconds of credits at the end. Keep these when sharing. <a href="./about.html#sources">Full sources</a></p>
<p><b>New Zealand roads and bridges</b> · Fly low over Transmission Gully to see smoother approaches. Turn on <b>Aerial imagery</b> for photographic road decks. <b>Layers → Buildings</b> shows or hides the bridges. Allow a moment for nearby details to load.</p>
<p><b>Drone map</b> · Tap the drone, then the inset above the controls to hover and pause the clock. North stays up. The arrow shows your heading and the blue fan shows your field of view. Drag or pinch to explore. Choose <b>Centre</b> to return to the drone.</p>
<p><b>Weather along your route</b> · Choose <b>Cloud</b> for estimated cloud overhead or <b>Rain &amp; snow</b> for surface rates. Blue shows rain and purple shows snow. Darker shades mean heavier precipitation. Hatching means missing data. Adjust <b>Opacity</b> to see the map beneath. Tap a point for readings. Zoom in if the area is too large.</p>
<p><b>Choose a time</b> · With a weather layer on, scrub, step or play through the current forecast run. The map shows the last loaded time while updating. Choose <b>Back to flight</b> to use the selected time or tap a destination and choose <b>Move here</b> to jump there at the same height above ground. <b>Reset time</b> restores the time when you opened the map.</p>
<p><b>Playback and recording</b> · Drag the timeline to see the local date and time. Tap <b>Now</b> or a sunrise or sunset symbol to jump to that minute. The times use the Sun’s centre at a level horizon. Hills and clouds can hide it. In <b>Camera → Record video</b>, choose <b>Next 6 h</b> from the selected time, <b>Today</b> at the viewpoint or <b>Full timeline</b>.</p>
<p><b>Playback and video</b> · Hold a view steady while playing or recording to let the viewer reuse the terrain. Weather and lighting still change with time. For a smooth movie, choose <b>Camera → Record video → High</b> where available and keep the tab visible.</p>
<p><b>Atmospheric optics</b> · Tap the ring and rainbow beside Layers. Tap <b>Rainbows</b> or <b>Halos &amp; sundogs</b> to switch that effect on or off. Keep clouds on.</p>
<p>Tap <b>Find ›</b> beside either layer to search within 50 km of your camera, or <b>Extend to 80 km</b>. Tap a result to jump to its local time and view. Heights are metres above ground (AGL). Reopen the same finder for <b>Original view</b> or <b>Search from here</b>.</p>
<p>In the simulated sky, look for a 22° ring around the Sun or Moon and bright sundogs either side of the Sun. Lunar results favour thin, widespread ice cloud. Searches sample the forecast and cannot predict crystal orientation.</p>
<p>Rainbows appear opposite the Sun in sunlit showers. Enable rain under <b>Settings → Weather &amp; sky</b>. <b>Estimated rain</b> marks ICON-EU and global ICON results over Australia and New Zealand. These use column rainwater, temperature, clouds and hourly rain to estimate where drops occur. The forecast rain field controls how dense the rain looks across the sky. The finder uses the same profiles and favours low viewpoints. Trees or buildings may block a suggested view.</p>
<p>Turn on <b>Layers → Buildings</b> and fly low over a New Zealand suburb to see roof slopes estimated from LiDAR. Pause to restore full detail. Where a fit was uncertain, the previous roof remains.</p>
<p>Try <b>Layers → Sky labels</b> at night to identify constellations and planets. Fly low in New Zealand and use <b>Layers → Buildings</b> and <b>Trees</b>. With Trees on, compare gardens and hedges using <b>Settings → Terrain &amp; imagery → Residential greenery</b>. Survey dates and coverage vary.</p>
<p>Open the Ōtaki Health Camp building pin on the map for a view of the whole camp or a close look at its octagonal rotunda.</p>
<p><b>Shorelines</b> · Try <b>Layers → Lights</b> after dark beside a lake or harbour. Lights follow mapped shorelines and their reflections break up as the wind rises.</p>
<p>In <b>Settings → Display quality</b>, choose Adaptive and enable <b>Playback → Smooth transitions</b>. Detailed (default) aims for 20 fps, Balanced for 24 and Smooth for 30. During playback, Detailed can reach 1280 pixels wide when the device has spare capacity. Balanced and Smooth can reach 1080 pixels. The view sharpens to 1920 pixels when paused and stationary. Adaptive can soften clouds during motion. Pause to restore full detail. Artificial lighting under Terrain &amp; imagery shows satellite-derived settlement lights and skyglow. Fixed quality, snapshots and videos keep full cloud detail.</p>
<p>The timeline speed controls seconds per forecast hour. The thin blue line shows downloaded weather. Leave preloading off to save memory on long forecasts. You can change <b>Preload entire forecast</b> separately for each supported model and grid under Playback.</p>
<p><b>Sky labels</b> in Layers adds faint dotted lines and names for constellations. Gold rings identify planets. Look up after dark. Clouds, haze, twilight and the skyline can hide them. Switching Stars off hides the guide too.</p>
<p><b>Layers</b> stays open while you play. The Stars layer starts on in Naked eye mode. Toggle Stars and Lights independently. Artificial lighting is under Settings → Terrain &amp; imagery. With Stars on, use Settings → Weather &amp; sky to choose Naked eye or Astrophotography.</p>
<p>The map icon returns to your last setup. On the map, <b>Home</b> restores the opening sidebar and world view. Choose another location keeps your zoom. After flying you can start again from the drone position.</p>
<p>Shared links keep the original forecast while available. When it expires, the same view opens with the latest available forecast at a similar local time.</p>
<p>In Settings, use <b>Saved views &amp; sharing</b> for bookmarks, export, import and optional iCloud sync. Use <b>Playback</b> for transitions and <b>Display quality</b> for resolution.</p>
<p>Enhanced ICON clouds illustrate storm structure from model estimates. Individual towers and anvils are approximate.</p>
<p>Tap the scenery to hide or restore the toolbar, timeline, drone controls and inset map. Cruise continues while the controls are hidden. Drag to look around, pinch or scroll to zoom, and double-tap in drone mode to level the view.</p>
<p><b>Flight limits</b> · Tap <b>Limits</b> on the expanded map to see the forecast boundary in orange and the flight limit in dashed blue. Tap beyond either line and choose <b>Options</b>, or use <b>Model</b> anywhere to change forecast or fly under clear skies at the selected time. The drone hovers at a limit and offers the same choices. Switching starts a new flight and sets a new Home.</p>
<p>Restart Cruise when ready. Use the minus button to tuck the inset away.</p>
<p>Swipe the drone handle down to fold the panel or up to reopen it. You can also click or tap the handle.</p>
<h2>Buttons</h2>
${guideItems.map(([key,title,desc]) =>
  `<p><span>${["A","?"].includes(key) ? key : icon(key)}</span><b>${title}</b> ${desc}</p>`
).join("")}
<article><h2>Set up your flight</h2>
<p><b>Speed slider</b> Set manual and cruise speed up to 2,000 km/h or 1,250 mph. Uses wind units.</p>
<p><b>Hold MSL</b> Keep altitude above mean sea level. The drone climbs to clear terrain.</p>
<p><b>Hold AGL</b> Follow the broad shape of the terrain. The drone smooths out small bumps and dips, so the actual height shown can vary around your chosen height.</p>
<p><b>Cruise</b> Fly straight ahead from hover or continue moving. Tap again to hover.</p>
<p><b>Home</b> Return to your starting view.</p></article>
<article><h2>Fly and aim</h2>
<p><b>Left stick</b> Drag up or down to climb or descend. Drag sideways to turn.</p>
<p><b>Right stick</b> Drag to fly forward, backward or sideways without turning.</p>
<p><b>Tilt</b> Point the camera up or down without changing altitude.</p>
<p><b>Below the sticks</b> Read your heading, AGL and MSL, flight speed, and the temperature and wind at drone height.</p>
<p><b>≈</b> Temperature estimated from the surface.</p></article>
<article><h2>Explore the forecast</h2>
<p>For Ross Island, open Featured locations on the map and choose one of the eight Antarctic views. AMPS shows hours 1–39 in New Zealand time. The hourly rain and snow split is estimated from air temperature. Sea ice and surface reflectivity stay fixed at hour six. Choose Erebus crater to watch an illustrative steam plume follow the summit wind. The cloud button also hides the plume.</p>
<p><b>Clock</b> Local date and time at the viewpoint. The model run at top left uses UTC.</p>
<p><b>Surface</b> Temperature, wind, rain and snow below you. Snow rate shows how much water the snow would yield if melted, averaged over the preceding interval. Snow at the camera can differ from this surface reading.</p>
<p><b>▶ / Ⅱ</b> Play or pause the forecast. Tap the speed beside the timeline to set seconds per forecast hour. Use the − and + buttons to step back or forward by the interval shown.</p>
<p><b>Timeline</b> Drag the white handle to a time. The thin blue line underneath shows downloaded weather data.</p></article>
<p>Slide two fingers sideways on the scenery to change time.</p>
</article></section>`;
document.body.append(guide);
const paper = guide.querySelector("section");
$("help").onclick = () => {
  paper.firstElementChild.src = guide.querySelector("a").href;
  guide.showModal();
  zoomGuide(false);
};
function zoomGuide(large) {
  paper.classList.toggle("large",large);
  $("zoomGuide").textContent = large ? "Fit" : "Enlarge";
  paper.scrollTo(0,0);
}
$("zoomGuide").onclick = () => zoomGuide(!paper.classList.contains("large"));
$("closeGuide").onclick = () => guide.close();
guide.onclick = e => { if(e.target === guide) guide.close(); };

const options = $("options"),
  quick = $("quick");
$("when").prepend($("clock"));

// On narrow screens group live credits in their own row above the readings.
const narrowView = matchMedia("(max-width:960px)");
const sceneFrame = $("view").parentElement;
function placeCredits() {
  const inline = narrowView.matches && !document.body.classList.contains("clearView");
  const target = inline ? $("stripCredits") : sceneFrame;
  for (const id of ["linzCredit", "aerialCredit", "buildingCredit", "waterCredit"]) {
    const credit = $(id);
    if (credit && credit.parentElement !== target) target.append(credit);
  }
}
narrowView.addEventListener("change", placeCredits);
const creditsObserver = new MutationObserver(placeCredits);
creditsObserver.observe(sceneFrame, {childList:true});
creditsObserver.observe(document.body, {attributeFilter:["class"]});
creditsObserver.observe($("met"), {attributeFilter:["open"]});
placeCredits();
// Allow for wrapped credits, the safe area and the shorter Global footer.
new ResizeObserver(() => {
  const strip = $("strip");
  const credits=$("stripCredits");
  const edge=credits.offsetHeight && matchMedia("(orientation:portrait)").matches ? credits : strip;
  if (strip.offsetHeight)
    document.body.style.setProperty("--flight-bottom", (bottom.offsetHeight - edge.offsetTop + 10) + "px");
}).observe(bottom);

quick.insertAdjacentHTML("afterbegin", '<button id="book">Saved views, iCloud &amp; case studies</button>');
quick.append($("share"), $("reset"));
quick.insertAdjacentHTML("afterend", '<label><input type="checkbox" id="names"> Show mountain peaks and place names</label>');
$("view").insertAdjacentHTML("afterend", '<div id="landmarks" hidden aria-hidden="true"></div>');
quick.after($("camsOption"), $("camsNote"), $("ifsOption"), $("ifsNote"));
$("camera").append(direction, $("trial"));
$("camera").prepend(quality.firstElementChild);
$("camera").append($("camera").firstElementChild);
$("weather").append($("clouds").parentElement, $("village").lastElementChild, $("playback"));
$("more").append(
  header,
  $("village"),
  $("testInfo"),
  quality,
  $("stats"),
  extra,
  document.querySelector("footer"),
);

options.append(about);
$("weather").prepend($("hours"));

$("rain").parentElement.lastChild.textContent = " Show rain haze and drops";
$("weather").append($("label"), $("rate"));
document.body.append($("movieDialog"));
$("movie").insertAdjacentHTML(
  "beforebegin",
  `<form id="clip" hidden>
${[
  ["start", "Start"],
  ["stop", "End"],
]
  .map(
    ([name, label]) => `<div class="bound">
<label for="clip${name}">${label}</label>
<button type="button" name="${name}Current">Use current time</button>
<select id="clip${name}" name="${name}"></select>
<input type="range" name="${name}Minute" aria-label="Adjust ${label.toLowerCase()} time" min="0">
</div>`,
  )
  .join("")}
<div class="actions"><button type="button" id="sixMovie">Next 6 h</button><button type="button" id="dayMovie">Today</button><button type="button" id="allMovie">Full timeline</button><button type="submit" id="startMovie">Start recording</button></div></form>`,
);
$("movieDialog").setAttribute("aria-label", "Record video");
$("quick").append($("record"));
$("record").insertAdjacentHTML(
  "afterend",
  '<button type="button" id="lastMovie" hidden>Last video</button>',
);
$("lastMovie").addEventListener("click", () => panel.close());
function openPanel(book) {
  if(!panel.open)panel.showModal();
  panel.scrollTop=0;
  if(book && $("savedGroup"))$("savedGroup").open=true;
}
$("gear").onclick = () => openPanel(false);
$("book").onclick = () => openPanel(true);
$("dismiss").onclick = () => panel.close();
panel.onclick = (e) => {
  if (e.target === panel && e.clientX < panel.getBoundingClientRect().left)
    panel.close();
};
$("record").addEventListener("click", () => panel.close());
const met = $("met");
function showGraph(on, save = true) {
  met.hidden = !on;
  met.open = on;
  $("graph").setAttribute("aria-pressed", on);
  $("chartSwitch").checked = on;
  if (save) pref("graph", on ? "1" : "0");
}
showGraph(pref("graph") === "1");
$("graph").onclick = () => showGraph(!met.open);
$("chartSwitch").onchange = () => showGraph($("chartSwitch").checked);
met.addEventListener("toggle", () => {
  if (!met.open && !met.hidden) showGraph(false);
});
const root = document.documentElement;
const standard = document.fullscreenEnabled && root.requestFullscreen && document.exitFullscreen;
const supported = standard || (document.webkitFullscreenEnabled &&
  root.webkitRequestFullscreen && document.webkitExitFullscreen);
const screenButton = $("screenSwitch");
const isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
function syncScreen() {
  const active=isFull();
  root.classList.toggle("viewerFullscreen",active);
  const label=active ? "Exit full screen" : "Enter full screen";
  screenButton.title = label;
  $("full").checked = active;
  screenButton.setAttribute("aria-label",label);
  screenButton.innerHTML=icon(active ? "shrink" : "expand");
}
screenButton.hidden = $("full").parentElement.hidden = !supported;
if (supported) {
  screenButton.onclick = $("full").onclick = async () => {
    if (panel.open) panel.close();
    try {
      if (isFull()) await (standard ? document.exitFullscreen() : document.webkitExitFullscreen());
      else await (standard ? root.requestFullscreen() : root.webkitRequestFullscreen());
    } catch {
      globalThis.viewerUI.feedback("Full screen unavailable");
    }
    syncScreen();
  };
  document.addEventListener("fullscreenchange",syncScreen);
  document.addEventListener("webkitfullscreenchange",syncScreen);
  syncScreen();
}
for (const [k, title] of Object.entries({
  temperature: "Temperature",
  rain: "Rain & snow",
  wind: "Wind & drone speed",
  height: "Height",
})) {
  const label = document.createElement("label"),
    select = document.createElement("select");
  label.dataset.unit = k;
  label.textContent = title;
  const choices = Units.CHOICES[k];
  select.add(
    new Option(
      "Auto · " + choices.find(([v]) => v === Units.DEVICE[k])[1],
      "auto",
    ),
  );
  for (const [v, name] of choices) select.add(new Option(name, v));
  select.value = Units.choice(k);
  select.onchange = () => {
    Units.setChoice(k, select.value);
    dispatchEvent(new Event("unitschange"));
  };
  label.append(select);
  $("units").append(label);
}
function rememberSetting(key, el) {
  const field = el.type === "checkbox" ? "checked" : "value",
    val = pref(key);
  if (val != null) {
    // Assigning a stale option to a select clears its current selection.
    if (el.options && !Array.from(el.options).some((o) => o.value === val))
      pref(key, el.value);
    else el[field] = field === "checked" ? val === "true" : val;
  }
  el.addEventListener("change", () => pref(key, el[field]));
}
$("camera").querySelector("summary").insertAdjacentHTML(
  "afterend",
  '<label>Photo format <select id="photoFormat"><option value="png">PNG · lossless</option><option value="jpeg">JPEG · 95% quality</option></select></label>',
);
for (const key of [
  "photoFormat",
  "names",
  "invertAltitude",
  "speed",
  "quality",
  "smooth",
  "spectral",
  "cams",
  "ifsCover",
  "drift",
]) {
  rememberSetting(key, $(key));
}
// Keep 640 and 960 available in Settings and for older saved studies.
const qualityMenu=$("quality"),qualitySwitch=$("qualitySwitch");
function showQuality(){
 const value=qualityMenu.value;
 qualitySwitch.textContent=value==="auto"?"A":value;
 qualitySwitch.title="Display quality · "+qualityMenu.selectedOptions[0].text;
 qualitySwitch.setAttribute("aria-label",qualitySwitch.title);
 qualitySwitch.classList.toggle("adaptive",value==="auto");
}
qualityMenu.addEventListener("change",showQuality);
showQuality();
function showNamesState() {
  const enabled = $("names").checked;
  $("nameSwitch").setAttribute("aria-pressed", String(enabled));
  $("nameSwitch").title = enabled ? "Hide peak and place names" : "Show peak and place names";
}
showNamesState();
$("names").addEventListener("change", showNamesState);
$("nameSwitch").onclick = () => {
  $("names").click();
  globalThis.viewerUI.feedback($("names").checked ? "Peak and place names on" : "Names off");
};
$("book").disabled = true;
globalThis.viewerUI = {
  rememberSetting,
  bindLayer,
  pilotControls,
  showNamesState,
  graphForFlight(active) {
    if (active) {
      this.restoreGraph = met.open;
      if (met.open) showGraph(false, false);
    } else if (this.restoreGraph && pref("graph") === "1")
      showGraph(true, false);
  },
  sky(show, haze) {
    const mist = $("hazeSwitch");
    if (mist.getAttribute("aria-pressed") !== String(haze)) {
      mist.setAttribute("aria-pressed", String(haze));
      mist.title = haze ? "Hide atmospheric haze" : "Show atmospheric haze";
    }
    const btn = $("skySwitch");
    if (btn.getAttribute("aria-pressed") === String(show)) return;
    btn.setAttribute("aria-pressed", String(show));
    btn.title = show
      ? "Hide clouds, rain and falling snow"
      : "Restore forecast weather";
  },
  init(scene, snapshot, rotate) {
    showQuality();
    $("book").disabled = false;
    saved(panel.querySelector(".saved"), snapshot, !scene.day);
    organize(scene);
    motion(rotate);
    const fmt = new Intl.DateTimeFormat("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: scene.zone,
    });
    this.time = (ms, alt, msl) => {
      const date = fmt.format(ms);
      if ($("day").textContent !== date) $("day").textContent = date;
      $("elevation").textContent = alt + " AGL";
      $("msl").textContent = msl + " MSL";
    };
  },
  feedback(msg, duration = 1100) {
    toast.textContent = msg;
    toast.hidden = false;
    clearTimeout(hideToast);
    hideToast = setTimeout(() => (toast.hidden = true), duration);
  },
  time() {},
};
function motion(rotate) {
  const btn = $("motion"),
    note = $("motionNote"),
    sensor = window.DeviceOrientationEvent;
  let prev,
    timeout,
    active = false;
  function stop(msg = "") {
    active = false;
    prev = null;
    clearTimeout(timeout);
    window.removeEventListener("deviceorientation", orient);
    btn.checked = false;
    note.textContent = msg;
  }
  function orient({ alpha, beta, gamma }) {
    if (!active || ![alpha, beta, gamma].every(Number.isFinite)) return;
    const r = Math.PI / 180,
      a = alpha * r,
      b = beta * r,
      g = gamma * r;
    // Rear camera looks along the negative screen normal, independent of screen rotation.
    const x =
        -Math.cos(a) * Math.sin(g) - Math.sin(a) * Math.sin(b) * Math.cos(g),
      y = -Math.sin(a) * Math.sin(g) + Math.cos(a) * Math.sin(b) * Math.cos(g);
    const yaw = Math.atan2(x, y) / r,
      tilt =
        Math.asin(Math.max(-1, Math.min(1, -Math.cos(b) * Math.cos(g)))) / r;
    if (Math.abs(tilt) > 83) {
      prev = null;
      return;
    }
    if (!prev) {
      clearTimeout(timeout);
      prev = [yaw, tilt];
      note.textContent = "Motion on. Turn or tilt to look around.";
      panel.close();
      return;
    }
    if (document.querySelector("dialog[open]") || document.hidden) {
      prev = [yaw, tilt];
      return;
    }
    const dx = ((yaw - prev[0] + 540) % 360) - 180,
      dy = tilt - prev[1];
    if (Math.hypot(dx, dy) < 0.25) return;
    prev = [yaw, tilt];
    if (Math.abs(dx) < 45) rotate(dx, dy);
  }
  btn.onclick = async () => {
    if (active) return stop();
    if (!sensor) return stop("Motion sensors unavailable on this device.");
    try {
      if (
        sensor.requestPermission &&
        (await sensor.requestPermission()) !== "granted"
      )
        return stop(
          "Motion permission declined. Tap the image to hide or restore the controls. Drag to look around.",
        );
      active = true;
      btn.checked = true;
      note.textContent = "Hold the device upright…";
      timeout = setTimeout(
        () => stop("No orientation readings. Try holding the device upright."),
        5000,
      );
      window.addEventListener("deviceorientation", orient);
    } catch {
      stop(
        "Motion unavailable. Tap the image to hide or restore the controls. Drag to look around.",
      );
    }
  };
}
