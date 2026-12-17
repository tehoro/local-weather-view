import { countVisit } from "./usage.js?v=3dc202e2ba1f";
countVisit();
import {
  available,
  footprints,
  validTime,
  nearest,
  origin,
} from "./regions.js?v=3dc202e2ba1f";
import { iconRuns, pairedRuns, archive, roots } from "./icon.js?v=3dc202e2ba1f";
import { dataset } from "./nz.js?v=3dc202e2ba1f";
import { localClock, zone, picker, applyLandmarkView } from "./global.js?v=3dc202e2ba1f";
import { cameras, cameraLink, latestImageTime } from "./webcam.js?v=3dc202e2ba1f";

const $ = (id) => document.getElementById(id);
const tour = $("tour");
if (tour?.showModal) {
  const video = tour.querySelector("video");
  $("tourLink").onclick = (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    tour.showModal();
    video.src = $("tourLink").href;
    video.play().catch(() => {}); // Native controls remain available if playback needs another tap.
  };
  tour.onclose = () => {
    video.pause();
    video.removeAttribute("src");
    video.load();
  };
}

const models = {
  hrrr: ["HRRR", "3 km", "US & southern Canada", "#b12e61"],
  iconz: ["ICON", "13 km", "New Zealand", "#6939b8"],
  eu: ["ICON-EU", "6.5 km", "Europe", "#1468be"],
  ch: ["ICON-CH1", "1 km", "Swiss Alps", "#8835b8"],
  nz: ["WRF", "5 km", "New Zealand", "#007756"],
  cook: ["WRF", "1 km", "Lower North Island", "#c45307"],
  global: ["Global", "Clear sky"],
};
const grids = { cook: 1, nz: 5 };
const keys = {
  hrrr: "hrrr",
  cook: "1",
  nz: "5",
  ch: "",
  iconz: "iconz",
  eu: "eu",
  pair: "pair",
  global: "global",
};
const build = new URL(import.meta.url).searchParams.get("v");
const small = matchMedia("(max-width: 830px)");
const query = new URLSearchParams(location.search);
const requested = query.has("global")
  ? "global"
  : query.get("nz") === "1"
    ? "cook"
    : query.get("nz") === "5"
      ? "nz"
      : query.get("model") === "hrrr" ? "hrrr"
      : query.has("pair")
        ? "pair"
        : query.get("icon") === "nz" ? "iconz"
        : query.get("icon") === "eu"
          ? "eu"
          : query.has("cycle") || query.get("icon") === "ch"
            ? "ch"
            : null;

function sheet(open) {
  $("sheet").classList.toggle("collapsed", !open);
  $("handle").setAttribute("aria-expanded", open);
  $("sheetBody").scrollTop = 0;
}

function button(parent, text, click) {
  const b = document.createElement("button");
  b.textContent = text;
  b.onclick = click;
  parent.append(b);
  return b;
}

export function init({ map, choose, sites, api, message, dot, cone, aim }) {
  let point,
    camera,
    choices = [],
    mode,
    runList = [],
    generation = 0,
    clearTime;
  const areas = { ...footprints };
  if (!roots.hrrr) delete areas.hrrr;
  if (!roots.iconz) delete areas.iconz;
  if (!roots.eu) delete areas.eu;
  const boundaries = [];
  const cameraPins = L.layerGroup();
  function focus(bounds) {
    sheet(!small.matches);
    map.fitBounds(bounds, { padding: [25, 35], maxZoom: 12, animate: false });
  }
  function world() {
    map.invalidateSize({ animate: false });
    const { x, y } = map.getSize();
    const width = Math.min(x, 1.85 * y);
    map.setView([19, 13], Math.log2(width / 256), {
      animate: false,
    });
  }
  function position() {
    return {
      lat: camera?.lat ?? point.lat,
      lon: camera?.lon ?? point.lng,
      webcam: camera?.id,
      name: $("place").textContent,
      bearing: +$("bearing").value,
    };
  }
  function clear() {
    surveys?.dismiss();
    generation++;
    camera = point = mode = clearTime = null;
    runList = [];
    cameraPins.remove();
    dot.remove();
    cone.setLatLngs([]);
    $("webcam").value = "";
    $("cameraList").open = false;
    $("selection").hidden = true;
    $("discover").hidden = false;
    $("handle").textContent = "Explore";
    $("coverage").open = true;
    $("bearing").value = 180;
    message("");
    aim(false);
    sheet(true);
    $("hint").textContent = "Search or choose a point";
  }
  let surveys;
  function start(earlyChoice) {
    const aerial = L.control({position:"topright"});
    aerial.onAdd = () => {
      const box = L.DomUtil.create("div","surveyControl");
      L.DomEvent.disableClickPropagation(box);
      L.DomEvent.disableScrollPropagation(box);
      box.innerHTML = `<button id="showSurveys" aria-pressed="false" aria-controls="surveyKey">Aerial coverage</button>
        <div id="surveyKey" hidden><span>National &amp; regional</span><span>OpenAerialMap</span>
        <small role="status"></small></div>`;
      const toggle = box.querySelector("button"), key = box.querySelector("#surveyKey");
      const notice = key.querySelector("small");

      toggle.onclick = async () => {
        key.hidden = toggle.getAttribute("aria-pressed") === "true";
        if (!key.hidden && small.matches) sheet(false);
        toggle.setAttribute("aria-pressed", String(!key.hidden));
        if (!key.hidden && !surveys) {
          notice.textContent = "Loading overview…";
          toggle.disabled = true;
          try {
            const {overlay} = await import("./aerial-coverage.js?v=3dc202e2ba1f");
            surveys = overlay(map,notice, () => { if (small.matches) sheet(false); });
          } catch {
            notice.textContent = "Coverage unavailable";
          } finally { toggle.disabled = false; }
        }
        surveys?.show(!key.hidden);
      };
      return box;
    };
    aerial.addTo(map);
    new ResizeObserver(() =>
      map.invalidateSize({ pan: true, animate: false }),
    ).observe($("map"));
    if (!earlyChoice) {
      clear();
      world();
    }
    $("reset").onclick = clear;
    $("extent").onclick = () => {
      clear();
      world();
    };
    $("handle").onclick = () =>
      sheet($("sheet").classList.contains("collapsed"));
    let startY;
    $("handle").onpointerdown = (e) => {
      startY = e.clientY;
      e.currentTarget.setPointerCapture(e.pointerId);
    };
    $("handle").onpointerup = (e) => {
      if (Math.abs(e.clientY - startY) > 12) {
        $("handle").addEventListener(
          "click",
          (e) => e.stopImmediatePropagation(),
          { capture: true, once: true },
        );
        sheet(e.clientY < startY);
      }
    };
    $("query").addEventListener("focus", () => {
      if (small.matches) sheet(false);
    });
    for (const [key, polygon] of Object.entries(areas)) {
      const [name, res, region, color] = models[key];
      const shape = L.polygon(polygon, {
        color,
        weight: 2,
        fillOpacity: 0.14,
        interactive: false,
      }).addTo(map);
      shape.bringToBack();
      boundaries.push(shape);
      shape.bindTooltip(name + " · " + res, {
        permanent: true,
        direction: key === "iconz" ? "bottom" : "top",
        className: "coverageLabel",
        opacity: 0.95,
      });
      const showLabel = () => {
        const bounds = shape.getBounds();
        const width =
          map.latLngToLayerPoint(bounds.getNorthEast()).x -
          map.latLngToLayerPoint(bounds.getNorthWest()).x;
        if (width > 105 && map.getZoom() < 8)
          shape.openTooltip([key === "iconz" ? bounds.getSouth() : bounds.getNorth(), bounds.getCenter().lng]);
        else shape.closeTooltip();
      };
      map.on("zoomend", showLabel);
      showLabel();
      if (key === "nz") {
        boundaries.push(
          L.polygon(
            polygon.map(([y, x]) => [y, x - 360]),
            shape.options,
          ).addTo(map),
        );
      }
      const link = button($("legend"), region, () => focus(shape.getBounds()));
      link.style.setProperty("--area", color);
      const detail = document.createElement("span");
      detail.textContent = name + " · " + res;
      link.append(detail);
    }
    function updateLayers() {
      for (const layer of boundaries)
        layer.setStyle({ fillOpacity: map.getZoom() >= 8 ? 0 : 0.14 });
      if (map.getZoom() >= 8 && !camera) {
        cameraPins.addTo(map);
        for (const marker of cameraPins.getLayers()) {
          const near =
            point &&
            map
              .latLngToLayerPoint(point)
              .distanceTo(map.latLngToLayerPoint(marker.getLatLng())) < 28;
          marker.getElement().hidden = !!near;
        }
      } else cameraPins.remove();
    }
    for (const c of cameras) {
      $("webcam").add(new Option(c.title, c.id));
      const icon = L.divIcon({
        className: "cameraPin",
        iconSize: [28, 28],
        html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 6h5l2-3h6l2 3h5v15H2Z"/><circle cx="12" cy="13" r="4"/></svg>',
      });
      L.marker([c.lat, c.lon], { icon, title: c.title })
        .bindTooltip(c.title)
        .addTo(cameraPins)
        .on("click", () => useCamera(c));
    }
    $("cameraList").ontoggle = () => {
      if ($("cameraList").open && !point) {
        map.fitBounds(
          cameras.map((c) => [c.lat, c.lon]),
          { padding: [40, 45], animate: false },
        );
        cameraPins.addTo(map);
      }
    };
    $("webcam").onchange = () => {
      const c = cameras.find((c) => c.id === $("webcam").value);
      if (c) useCamera(c);
    };
    map.on("zoomend moveend", updateLayers);
    updateLayers();
    $("compare").onchange = () =>
      switchModel($("compare").checked ? "pair" : mode);
    $("run").onchange = () => {
      message("");
      populateSteps();
    };
    $("step").onchange = () => message("");
    $("latest").onclick = matchLatest;
    if (earlyChoice) {
      select(...earlyChoice);
      return;
    }
    if (requested) {
      restore(requested);
    } else {
      try {
        const key = sessionStorage.getItem("lastViewpointKey");
        const model = Object.keys(keys).find((id) => keys[id] === key);
        if (model && sessionStorage.getItem("viewpoint" + key))
          button($("shortcuts"), "Last location", () => restore(model));
      } catch {} // The full chooser is available without session storage.
    }
    function restore(requested) {
      const saved = JSON.parse(
        sessionStorage.getItem("viewpoint" + keys[requested]) || "null",
      );
      const c = cameras.find(
        (c) =>
          c.lat === saved?.lat &&
          c.lon === saved?.lon &&
          c.title === saved?.name,
      );
      const [name, lat, lon, bearing] =
        sites[{ cook: 4, nz: 8, iconz: 8, hrrr: 25, global: 13 }[requested] ?? 0];
      const p = saved || { name, lat, lon, bearing };
      choose(p.name, p.lat, p.lon, p.bearing, true, {
        model: requested,
        saved,
        camera: c,
      });
    }
  }
  function useCamera(c) {
    choose(c.title, c.lat, c.lon, c.bearing, true, { camera: c });
  }
  function select(pin, options) {
    surveys?.dismiss();
    camera = options.camera;
    point = pin;
    $("selection").hidden = false;
    $("discover").hidden = true;
    $("coverage").open = false;
    $("handle").textContent = $("place").textContent;
    $("cameraTools").hidden = !camera;
    $("latest").disabled = false;
    $("officialWebcam")?.remove();
    if (camera) {
      cameraPins.remove();
      $("coords").textContent +=
        " · " + (camera.estimated ? "≈" : "") + camera.msl + " m MSL";
      const link = cameraLink(camera, currentTime);
      link.id = "officialWebcam";
      $("cameraTools").prepend(link);
    } else if (map.getZoom() >= 8) cameraPins.addTo(map);
    choices = available(areas, pin.lat, pin.lng);
    $("choices").hidden = !choices.length;
    $("compareRow").hidden = !(
      choices.includes("ch") && choices.includes("eu")
    );
    $("models").replaceChildren();
    for (const key of [...choices, "global"]) {
      const [name, res] = models[key];
      const b = button($("models"), name, () => switchModel(key));
      b.dataset.model = key;
      const sub = document.createElement("span");
      sub.textContent = res;
      b.append(sub);
    }
    const preferred = options.model;
    const key =
      preferred === "global" ||
      choices.includes(preferred) ||
      (preferred === "pair" && !$("compareRow").hidden)
        ? preferred
        : choices[0] || "global";
    runList = [];
    clearTime = null;
    sheet(true);
    switchModel(key, options);
  }

  function active() {
    return runList.find((r) => r.run === $("run").value);
  }
  function currentTime() {
    if (mode === "global") return clearTime?.();
    const run = active();
    return (
      run && validTime(run, parseInt($("step").value, 10)) + minute() * 60000
    );
  }
  const minute = () => Number($("step").value.split("m")[1] || 0);
  const format = (t) => localClock(zone(point.lat, point.lng)).option(t);
  function populateSteps(target) {
    const r = active();
    const clock = localClock(zone(point.lat, point.lng)).option;
    $("step").replaceChildren(
      ...r.steps.map((k) => new Option(clock(validTime(r, k)), k)),
    );
    const explicit = Number.isFinite(target);
    if (!Number.isFinite(target))
      target = r.run === archive ? validTime(r, 8) : Date.now();
    const k = nearest(r, target);
    $("step").value = k;
    if (
      target < validTime(r, r.steps[0]) ||
      target > validTime(r, r.steps.at(-1))
    )
      return;
    const base = r.steps.filter((i) => validTime(r, i) <= target).at(-1);
    const minutes = Math.floor((target - validTime(r, base)) / 60000);
    if (minutes && explicit) {
      const option = new Option(
        clock(validTime(r, base) + minutes * 60000),
        base + "m" + minutes,
      );
      $("step").add(option, r.steps.indexOf(base) + 1);
      $("step").value = option.value;
    }
  }
  function switchModel(key, options = {}) {
    const target = currentTime(),
      previous = active()?.run;
    const ticket = ++generation;
    const pair = key === "pair";
    if (!pair) mode = key;
    else if (!["ch", "eu"].includes(mode)) mode = "ch";
    $("compare").checked = pair;
    for (const b of $("models").children)
      b.setAttribute("aria-pressed", b.dataset.model === mode);
    $("forecast").hidden = mode === "global";
    $("clear").hidden = mode !== "global";
    $("description").textContent = pair
      ? "Same viewpoint and time on both ICON grids. Switch models in the viewer."
      : mode === "global"
        ? choices.length
          ? "Clear sky · Sun, shadows and snow cover"
          : "Global · Clear sky only. No regional forecast here."
        : mode === "hrrr" ? "NOAA HRRR · Hourly to 36 h · Updated every 6 hours"
        : mode === "iconz" ? "DWD global ICON · Hourly to 36 h · Surface rain and snow rates only"
        : mode === "eu"
          ? "Hourly · Surface rain and snow rates only"
          : grids[mode]
            ? "WRF · 20-minute forecast steps"
            : "Hourly · Swiss high-resolution forecast";
    message("");
    runList = [];
    clearTime = null;
    $("latest").disabled = true;
    if (mode === "global") {
      clearTime = picker(position, build, target);
      return;
    }
    $("go").textContent = "Open weather view →";
    $("go").disabled = true;
    $("step").replaceChildren();
    $("run").replaceChildren(new Option("Checking forecasts…"));
    const km = grids[mode];
    async function forecasts() {
      if (pair) return pairedRuns();
      if (!km) return iconRuns(mode);
      const current = await dataset();
      const manifest = (source) => api(source.base + km + "/manifest.json");
      const list = [await manifest(current)];
      if (current.previous) {
        try {
          const older = await dataset(current.previous);
          if (older.cycle === current.previous)
            list.push(await manifest(older));
        } catch {} // Previous cycles can expire during an update.
      }
      return list;
    }
    forecasts()
      .then((list) => {
        if (ticket !== generation) return;
        runList = list;
        $("run").replaceChildren(
          ...list.map(
            ({ run, preview }, i) =>
              new Option(
                new Date(origin(run))
                  .toISOString()
                  .slice(0, 13)
                  .replace("T", " ") +
                  ":00" +
                  (preview
                    ? " · preview"
                    : run === archive
                      ? " · demo archive"
                      : i
                        ? ""
                        : " · latest"),
                run,
              ),
          ),
        );
        if (!list.length) throw Error("No published runs available.");
        const wanted = options.model
          ? query.get("cycle") || options.saved?.run
          : previous;
        if (list.some((r) => r.run === wanted)) $("run").value = wanted;
        else if (Number.isFinite(target)) {
          const covering = list.find(
            (r) =>
              validTime(r, r.steps[0]) <= target &&
              target <= validTime(r, r.steps.at(-1)),
          );
          if (covering) $("run").value = covering.run;
        }
        const saved = options.saved;
        populateSteps(
          saved && saved.run === active().run
            ? origin(saved.run) +
                (saved.step * (saved.spacing || active().minutes || 60) +
                  (saved.minute || 0)) *
                  60000
            : target,
        );
        $("go").disabled = false;
        $("go").onclick = launch;
        $("latest").disabled = false;
      })
      .catch((e) => {
        if (ticket !== generation) return;
        $("run").replaceChildren(new Option("Unavailable"));
        message(e.message + " Choose another model or clear sky.");
      });
  }
  async function matchLatest() {
    const ticket = generation;
    $("latest").disabled = true;
    try {
      const t = await latestImageTime(camera);
      if (ticket !== generation) return;
      const r = runList.find(
        (r) =>
          validTime(r, r.steps[0]) <= t && t <= validTime(r, r.steps.at(-1)),
      );
      if (!r)
        throw Error("Latest image falls outside the available forecasts.");
      $("run").value = r.run;
      populateSteps(t);
      message("Matched webcam · " + format(t));
    } catch (e) {
      if (ticket === generation) message(e.message);
    } finally {
      if (ticket === generation) $("latest").disabled = false;
    }
  }
  function launch() {
    const r = active(),
      p = {
        ...position(),
        run: r.run,
        spacing: r.minutes || 60,
        minute: minute(),
        step: parseInt($("step").value, 10),
      };
    const pair = $("compare").checked;
    const km = grids[mode];
    const key = keys[pair ? "pair" : mode];
    try {
      sessionStorage.setItem("viewpoint" + key, JSON.stringify(p));
      sessionStorage.setItem("lastViewpointKey", key);
    } catch {}
    const q = new URLSearchParams({
      lat: p.lat,
      lon: p.lon,
      name: p.name,
      axis: p.bearing,
      cycle: p.run,
      step: p.step,
    });
    if (km) {
      q.set("nz", km);
      q.set("spacing", p.spacing);
    }
    if (mode === "hrrr") q.set("model","hrrr");
    applyLandmarkView(q,p);
    if (mode === "iconz") q.set("icon", "nz");
    if (mode === "eu") q.set("icon", "eu");
    if (pair) {
      q.set("pair", 1);
      if (r.preview) q.set("preview", 1);
    }
    if (minute()) q.set("minute", minute());
    if (camera) q.set("webcam", camera.id);
    if (p.lat === -45.87416 && p.lon === 170.50362) q.set("pitch", -10);
    if (p.lat === 48.86255 && p.lon === 2.288) {
      q.set("pitch", 8);
      q.set("fov", 72);
    }
    if (build) q.set("v", build);
    location.href = "view.html?" + q;
  }
  return { start, select, inspectSurvey: point => surveys?.inspect(point) };
}
