import { zone as localZone, localClock } from "./global.js?v=75c0c1cf55ab";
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
function jump(start, p, key, halos) {
  const url = new URL(start),
    q = url.searchParams;
  for (const name of [
    "haloSet","bowSet","runTest",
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
    fov: halos ? 82 : 95,
    ...(halos ? {halos:1,haloSet:key} : {rainbows:1,bowSet:key}),
  }))
    q.set(k, v);
  return url.href;
}
export function mount(context,archive=false) {
  const button = document.createElement("button");
  button.id = "findRainbow";
  button.className = "orb";
  button.title = "Atmospheric optics";
  button.setAttribute("aria-label", button.title);
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("aria-controls", "bows");
  button.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round"><circle cx="12" cy="11" r="8.5" stroke="#ffe2a2" stroke-width="1.5"/><circle cx="12" cy="11" r="3" fill="#ffe2a2" stroke="none"/><path d="M3 20 Q12 8 21 20" stroke="#fa977e" stroke-width="1.8"/><path d="M6 21 Q12 13 18 21" stroke="#80e5ff" stroke-width="1.8"/></svg>';
  document.getElementById("layersSwitch").before(button);
  const panel = document.createElement("section");
  panel.id = "bows";
  panel.setAttribute("aria-label", button.title);
  panel.hidden = true;
  panel.innerHTML =
    '<header><strong>Atmospheric optics</strong><button aria-label="Close optics">×</button></header><small></small><p role="status"></p><div></div><footer></footer>';
  document.body.append(panel);
  const [header, info, status, list, foot] = panel.children;
  let worker, set;
  let halos=false, key,kind;
  const cache=new Map();
  const menu=document.createElement("nav");
  header.after(menu);
  function choose(isHalo,mode) {
    worker?.terminate();
    worker=null;
    halos=isHalo;kind=mode;
    key=new URL(location.href).searchParams.get(kind?"mistSet":halos?"haloSet":"bowSet");
    set=cache.get(kind||halos);
    try {
      if(!set && key) set=JSON.parse(sessionStorage.getItem("bows:"+key));
      if(set?.kind!==kind || set?.previewVersion!==(halos?3:context().m.rainColumns?4:2) || !!set?.halos!==halos)set=null;
    }catch{set=null}
    menu.hidden=true;
    header.querySelector("strong").textContent=kind?({bow:"Nearest fogbows",person:"Nearest Brocken spectres",glory:"Nearest glories"})[kind]:halos?"Find halos & sundogs":"Find a rainbow";
    open();
  }
  function dropdown(){
    panel.hidden=false;
    button.setAttribute("aria-expanded","true");
    header.querySelector("strong").textContent=button.title;
    menu.hidden=false;
    menu.replaceChildren();
    for(const [id,title,mode] of [...(archive?[]:[["rainbows","Rainbows"],["halos","Halos & sundogs"]]),["glorySwitch","Fogbows","bow"],["glorySwitch","Glories","glory"],["glorySwitch","Brocken spectres","person"]]){
      const row=document.createElement("section");
      const toggle=document.createElement("button"), find=document.createElement("button");
      const input=document.getElementById(id);
      function sync(){
        toggle.textContent=(input.checked?"✓ ":"○ ")+title;
        toggle.setAttribute("aria-pressed",String(input.checked));
        toggle.disabled=input.disabled;
      }
      toggle.onclick=()=>{input.click();dropdown()};
      sync();
      find.textContent=mode?"Find nearest ›":"Find ›";
      find.setAttribute("aria-label",(mode?"Find nearest ":"Find ")+title);
      find.onclick=()=>choose(id==="halos",mode);
      row.append(toggle,find);menu.append(row);
    }
    info.replaceChildren();list.replaceChildren();foot.replaceChildren();
    status.textContent="The three mist effects share one switch. Find nearest checks model clouds and sunlight.";
    position();
  }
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
    if(halos)status.textContent=(missed?"Incomplete search. ":"")+
      (results.length?"Lunar results favour thin, widespread cloud. Crystal orientation is uncertain.":"No promising cold cloud found.")+
      (limited?" Sampled times and areas.":"");
    if(kind)status.textContent=(missed?"Incomplete search. ":"")+(results.length?"Possible viewpoints, nearest first. Cloud and terrain may hide the effect.":"No promising sunlit cloud found.")+(limited?" Sampled forecast times and areas.":"");
    for (const p of results) {
      const a = document.createElement("a");
      a.href = jump(start, p, id, halos);
      if(kind){
        const url=new URL(a.href);url.searchParams.delete("rainbows");
        for(const k of ["bowSet","haloSet","drone","mist","flights"])url.searchParams.delete(k);
        url.searchParams.set("mistSet",id);url.searchParams.set("fov",kind==="bow"?95:24);
        url.searchParams.set("glories",1);
        a.href=url.href;
        if(archive){a.href="#";a.onclick=e=>{e.preventDefault();close();context().visit({...p,mode:kind})}}
      }
      a.innerHTML = "<b></b><span></span><small></small>";
      a.children[0].textContent = fmt(p).option(
        Date.parse(run) + p.step * minutes * 60000,
      );
      a.children[1].textContent = (halos?(p.night?"Lunar · ":"Solar · "):"")+p.name;
      const dir = compass(
        p.lat - origin.lat,
        (((p.lon - origin.lon + 540) % 360) - 180) *
          Math.cos((origin.lat * Math.PI) / 180),
      );
      a.children[2].textContent =
        (p.dist<.05?"Here":(p.dist<1?Math.round(1000*p.dist)+" m ":Math.round(p.dist)+" km ")+dir) +
        " · Look " +
        p.bearing +
        "° · " +
        p.height +
        " m AGL";
      list.append(a);
    }
    if (!archive && key === id && new URL(start).origin === location.origin) {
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
    const title = archive?"ERA5":m.km ? "WRF " + m.km + " km" : model.toUpperCase();
    panel.hidden = false;
    button.setAttribute("aria-expanded", "true");
    position();
    list.replaceChildren();
    foot.replaceChildren();
    panel.scrollTop = 0;
    info.textContent = title + (!kind && !halos && m.rainColumns ? " · Estimated rain" : "") + " · " + (archive?14:radius) + " km · ";
    const range = document.createElement("button");
    range.id = "bowRange";
    range.textContent = radius === 50 ? "Extend to 80 km" : "Limit to 50 km";
    range.title = radius === 50 ? "Extend to 80 km" : "Reduce to 50 km";
    range.setAttribute("aria-label", range.title);
    range.disabled = true;
    range.onclick = () => open(true, true);
    info.append(range);range.hidden=archive;if(current.pending){status.textContent="Wait for the full ERA5 day to load, then try again.";return;}
    if (!kind && !halos && m.precipitationProfiles === false && !m.rainColumns) {
      status.textContent =
        "This run has no 3D rain data. Try a newer forecast or another model.";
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
    status.textContent = kind?"Looking for sunlit cloud…":halos?"Checking ice cloud…":"Looking for sun and showers…";
    const places = fetch(m.km ? "towns-nz.json" : "towns.json", {
      signal: AbortSignal.timeout(7000),
    })
      .then((r) => r.json())
      .catch(() => []);
    const w = (worker = new Worker(
      new URL("./rainbow-worker.js?v=75c0c1cf55ab", import.meta.url),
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
      if(data.hour!=null){
        status.textContent="Checking loaded ERA5 clouds · "+data.hour+" / "+steps.at(-1);
        try{const air=current.sample(data.hour);w.postMessage(air,[air.raw]);}catch{failed();}
        return;
      }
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
        kind,halos,previewVersion: halos?3:m.rainColumns?4:2,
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
        cache.set(kind||halos,set);
        sessionStorage.setItem("bows:" + id, JSON.stringify(set));
      } catch {}
      render();
    };
    if (previous && radius === 80) {
      w.postMessage({ kind,halos,m, origin, steps, run, radius, prior: previous.results });
    } else w.postMessage({ kind,halos,m, origin, steps, run, radius });
  }
  button.onclick = () => (panel.hidden ? dropdown() : close());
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
