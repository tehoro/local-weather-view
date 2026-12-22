import { zone as localZone, localClock } from "./global.js?v=07424c091912";
const compass = (dy, dx) =>
  ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][
    (Math.round((Math.atan2(dx, dy) * 4) / Math.PI) + 8) % 8
  ];
function label(p, towns) {
  let name = p.lat.toFixed(3) + ", " + p.lon.toFixed(3),
    best = 60;
  for (const [town, lat, lon] of towns) {
    const x = (p.lon - lon) * 111.2 * Math.cos((p.lat * Math.PI) / 180),
      y = (p.lat - lat) * 111.2;
    const d = Math.hypot(x, y);
    if (d < best) {
      best = d;
      name =
        d < 2 ? town : Math.round(d) + " km " + compass(y, x) + " of " + town;
    }
  }
  return name;
}
function jump(start, p, key) {
  const url = new URL(start),
    q = url.searchParams;
  for (const name of [
    "flyX",
    "flyY",
    "minute",
    "name",
    "pair",
    "flightTest",
    "motion",
    "target",
  ])
    q.delete(name);
  for (const [k, v] of Object.entries({
    lat: p.lat.toFixed(6),
    lon: p.lon.toFixed(6),
    step: p.step,
    height: p.height,
    bearing: p.bearing,
    axis: p.bearing,
    pitch: p.pitch,
    fov: 95,
    rainbows: 1,
    bowSet: key,
  }))
    q.set(k, v);
  return url.href;
}
export function mount(context) {
  const button = document.createElement("button");
  button.id = "findRainbow";
  button.className = "orb";
  button.title = "Find a rainbow";
  button.setAttribute("aria-label", button.title);
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("aria-controls", "bows");
  button.innerHTML =
    '<svg viewBox="0 0 24 24" fill="none" stroke-width="2.1" stroke-linecap="round">' +
    ["#ff997e", "#ffe28c", "#82edcb", "#94bcff"]
      .map((c, i) => {
        const r = 10 - i * 2.8;
        return (
          '<path stroke="' +
          c +
          '" d="M' +
          (12 - r) +
          " 17 a" +
          r +
          " " +
          r +
          " 0 0 1 " +
          2 * r +
          ' 0"/>'
        );
      })
      .join("") +
    "</svg>";
  document.getElementById("layersSwitch").before(button);
  const panel = document.createElement("section");
  panel.id = "bows";
  panel.setAttribute("aria-label", "Find a rainbow");
  panel.hidden = true;
  panel.innerHTML =
    '<header><strong>Find a rainbow</strong><button aria-label="Close rainbow search">×</button></header><small></small><p role="status"></p><div></div><footer></footer>';
  document.body.append(panel);
  const [header, info, status, list, foot] = panel.children;
  let worker, set;
  const key = new URL(location.href).searchParams.get("bowSet");
  try {
    if (key) set = JSON.parse(sessionStorage.getItem("bows:" + key));
    if (set?.previewVersion !== 2) set = null;
  } catch {}
  function close() {
    worker?.terminate();
    worker = null;
    panel.hidden = true;
    button.setAttribute("aria-expanded", "false");
  }
  function position() {
    if (!panel.hidden)
      panel.style.top = button.getBoundingClientRect().bottom + 9 + "px";
  }
  function render() {
    document.getElementById("bowRange").disabled = false;
    const { results, origin, missed, limited, start, id, run, minutes } = set;
    const fmt = (p) =>
      localClock(
        localZone(p.lat, p.lon),
        set.model === "wrf" ? "en-NZ" : "en-GB",
      );
    status.textContent =
      (missed ? "Incomplete search. " : "") +
      (results.length
        ? "Nearby, low viewpoints preferred."
        : "No clear arc found in the sky check.") +
      (limited ? " Sky check limited to shortlisted showers." : "");
    for (const p of results) {
      const a = document.createElement("a");
      a.href = jump(start, p, id);
      a.innerHTML = "<b></b><span></span><small></small>";
      a.children[0].textContent = fmt(p).option(
        Date.parse(run) + p.step * minutes * 60000,
      );
      a.children[1].textContent = p.name;
      const dir = compass(
        p.lat - origin.lat,
        (((p.lon - origin.lon + 540) % 360) - 180) *
          Math.cos((origin.lat * Math.PI) / 180),
      );
      a.children[2].textContent =
        Math.round(p.dist) +
        " km " +
        dir +
        " · Look " +
        p.bearing +
        "° · " +
        p.height +
        " m AGL";
      list.append(a);
    }
    if (key === id && new URL(start).origin === location.origin) {
      const back = document.createElement("a");
      back.href = start;
      back.textContent = "↶ Original view";
      foot.append(back);
    }
    const again = document.createElement("button");
    again.textContent = "Search from here";
    again.onclick = () => open(true);
    foot.append(again);
  }
  function open(fresh = false, resize = false) {
    const { m, steps, run, zone, model, ...current } = context();
    const same = set && set.model === model && set.base === m.base;
    const { origin, start } = resize && same ? set : current;
    const radius = resize
      ? set?.radius === 80
        ? 50
        : 80
      : same && !fresh
        ? set.radius || 50
        : 50;
    const previous = resize && same ? set : null;
    const title = m.km ? "WRF " + m.km + " km" : model.toUpperCase();
    panel.hidden = false;
    button.setAttribute("aria-expanded", "true");
    position();
    list.replaceChildren();
    foot.replaceChildren();
    panel.scrollTop = 0;
    info.textContent = title + " · " + radius + " km · ";
    const range = document.createElement("button");
    range.id = "bowRange";
    range.textContent = radius === 50 ? "Extend to 80 km" : "Limit to 50 km";
    range.title = radius === 50 ? "Extend to 80 km" : "Reduce to 50 km";
    range.setAttribute("aria-label", range.title);
    range.disabled = true;
    range.onclick = () => open(true, true);
    info.append(range);
    if (m.precipitationProfiles === false) {
      status.textContent =
        "This forecast has no native 3D rain profiles. Switch to ICON-CH1 to search.";
      return;
    }
    if (
      !fresh &&
      set &&
      set.model === model &&
      set.base === m.base &&
      (key === set.id ||
        Math.hypot(origin.lat - set.origin.lat, origin.lon - set.origin.lon) <
          0.0001)
    )
      return render();
    set = null;
    status.textContent = "Looking for sun and showers…";
    const places = fetch(m.km ? "towns-nz.json" : "towns.json", {
      signal: AbortSignal.timeout(7000),
    })
      .then((r) => r.json())
      .catch(() => []);
    const w = (worker = new Worker(
      new URL("./rainbow-worker.js?v=07424c091912", import.meta.url),
      { type: "module" },
    ));
    function failed() {
      if (worker !== w) return;
      w.terminate();
      status.textContent = "Couldn’t load forecast data. Close and try again.";
    }
    w.onerror = failed;
    w.onmessage = async ({ data }) => {
      if (w !== worker) return;
      if (data.error) return failed();
      if (data.progress) {
        status.textContent = data.progress;
        return;
      }
      w.terminate();
      const towns = await places;
      if (w !== worker) return;
      for (const p of data.results) p.name = label(p, towns);
      const id = previous?.id || crypto.randomUUID();
      set = {
        ...data,
        previewVersion: 2,
        radius,
        id,
        start,
        origin,
        run,
        zone,
        model,
        base: m.base,
        minutes: m.minutes || 60,
      };
      try {
        sessionStorage.setItem("bows:" + id, JSON.stringify(set));
      } catch {}
      render();
    };
    if (previous && radius === 80) {
      w.postMessage({ m, origin, steps, run, radius, prior: previous.results });
    } else w.postMessage({ m, origin, steps, run, radius });
  }
  button.onclick = () => (panel.hidden ? open() : close());
  header.querySelector("button").onclick = close;
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (
        !panel.hidden &&
        !panel.contains(e.target) &&
        !button.contains(e.target)
      )
        close();
    },
    true,
  );
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !panel.hidden) {
      close();
      button.focus();
    }
  });
  window.addEventListener("resize", position);
}
