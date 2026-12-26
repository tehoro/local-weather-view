// The source wind components point east and north. Meteorological bearings
// describe where the wind comes from. The arrow shows where the air goes.
export function windFrom(u, v) {
  const degrees = ((Math.atan2(-u, -v) * 180) / Math.PI + 360) % 360;
  const speed = Math.hypot(u, v) * 3.6;
  return {
    speed,
    degrees,
    direction:
      speed < 0.5
        ? "Calm"
        : [
            "N",
            "NNE",
            "NE",
            "ENE",
            "E",
            "ESE",
            "SE",
            "SSE",
            "S",
            "SSW",
            "SW",
            "WSW",
            "W",
            "WNW",
            "NW",
            "NNW",
          ][Math.round(degrees / 22.5) % 16],
  };
}
export const unit = (k) =>
  globalThis.Units?.unit(k) ?? (k === "m/s" ? "km/h" : k);
export const tempText = (n) =>
  String(Math.round(globalThis.Units?.convert(n, "°C") ?? n));
export function speedText(kph) {
  const value = globalThis.Units?.convert(kph / 3.6, "m/s") ?? kph;
  return value < 5 ? Math.round(value) : 5 * Math.round(value / 5);
}
export function heightText(metres) {
  if (!Number.isFinite(metres)) return "—";
  return Math.round(globalThis.Units?.convert(metres, "m") ?? metres) + " " + unit("m");
}
// Only round the readouts. Bar heights and rendering retain model precision.
export function rate(n) {
  if (unit("mm/h") === "in/h")
    return Number.isFinite(n) ? (Math.max(0, n) / 25.4).toFixed(3) : "—";
  return Number.isFinite(n)
    ? (Math.round(Math.max(0, n) * 10) / 10).toFixed(1)
    : "—";
}

// Use the same rounding as the displayed units, over the full cell forecast.
export function hasSnowRate(rows) {
  return rows.some(row => Number(rate(row?.[4])) > 0);
}

export function weatherText(current) {
  const [t, u, v, rain, snow] = current;
  const wind = windFrom(u, v);
  return {
    temp: tempText(t) + unit("°C"),
    wind: wind.direction + " " + speedText(wind.speed) + " " + unit("m/s"),
    rain: rate(rain) + " " + unit("mm/h"),
    snow: rate(snow) + " " + unit("mm/h"),
  };
}

export function meteogram(times, zone, seek, preview, zoneAt) {
  const viewport = document.querySelector("#metScroll"),
    surface = document.querySelector("#metPlot"),
    pointer = document.querySelector("#metMarker"),
    output = document.querySelector("#metReadout");
  const timestr = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    hour: "2-digit",
    minute: "2-digit",
  });
  const label = times.map((t) => timestr.format(new Date(t)));
  const data = new Map();
  let showSnow = false;
  let position = 0,
    drag = null,
    hover = null;
  const x = (i) => ((i + 0.5) * 100) / times.length + "%";
  surface.style.minWidth = times.length * 59 + "px";
  surface.setAttribute("aria-valuemax", times.length - 1);
  function describe(i) {
    const point = data.get(i);
    const t = label[i] + " " + zoneAt(times[i]);
    if (!point) return t + " · No point data loaded";
    const [temp, u, v, rain, snow] = point;
    const { direction, speed } = windFrom(u, v);
    return (
      t +
      " · " +
      tempText(temp) +
      " " +
      unit("°C") +
      " · " +
      direction +
      " " +
      speedText(speed) +
      " " +
      unit("m/s") +
      " · Rain " +
      rate(rain) +
      (showSnow ? " · Snow " + rate(snow) : "") +
      " " +
      unit("mm/h")
    );
  }
  let local=false, refresh;
  function mark(value, follow = false) {
    const chartWidth=follow && hover===null ? surface.clientWidth:0;
    position = value;
    let current = data.get(Math.floor(value));
    const f=value%1,next=data.get(Math.ceil(value));
    if(local&&current&&next&&f)current=current.map((v,k)=>v+(next[k]-v)*f);
    if (!current && globalThis.viewerUI) {
      document
        .querySelectorAll("#readings b")
        .forEach((el) => (el.textContent = "—"));
    }
    if (current && globalThis.viewerUI) {
      const readings = weatherText(current);
      for (const [key, val] of Object.entries(readings)) {
        const el = document.getElementById("wx" + key);
        if (el.textContent !== val) el.textContent = val;
      }
    }
    const i =
      follow && drag === null
        ? Math.floor(value)
        : (hover ?? Math.floor(value));
    const pos=x(drag===null?value:hover);
    if(pointer.style.left!==pos)pointer.style.left=pos;
    const text = describe(i);
    if (output.textContent !== text) output.textContent = text;
    const stepText=String(Math.floor(value));
    if(surface.getAttribute("aria-valuenow")!==stepText)surface.setAttribute("aria-valuenow",stepText);
    const desc=i===Math.floor(value)?text:describe(Math.floor(value));
    if(surface.getAttribute("aria-valuetext")!==desc)surface.setAttribute("aria-valuetext",desc);
    if(chartWidth>0) {
      const px = ((value + 0.5) * chartWidth) / times.length;
      if (
        px < viewport.scrollLeft + 24 ||
        px > viewport.scrollLeft + viewport.clientWidth - 24
      )
        viewport.scrollLeft = Math.max(0, px - viewport.clientWidth / 2);
    }
  }
  function plot() {
    if (globalThis.Units) {
      const axis = document.querySelectorAll("#metAxis span");
      axis[1].textContent = "Temp · " + unit("°C");
      axis[2].textContent = "Wind · " + unit("m/s");
      axis[4].textContent = unit("mm/h");
    }
    const points = [...data.values()];
    showSnow = hasSnowRate(points);
    const strip = document.getElementById("wxsnow")?.parentElement;
    if (strip) strip.hidden = !showSnow;
    document.getElementById("metGrid").classList.toggle("noSnow", !showSnow);
    const min = Math.min(...points.map((p) => p[0])),
      max = Math.max(...points.map((p) => p[0]));
    const peak = Math.max(
      0.01,
      ...points.flatMap((p) => [p[3] ?? 0, showSnow ? p[4] ?? 0 : 0]),
    );
    const ty = (t) => 49 - ((t - min) * 20) / Math.max(0.1, max - min);
    let svg = "";
    for (let i = 0; i < times.length; i++) {
      const p = data.get(i),
        prev = data.get(i - 1);
      const tx = x(i);
      svg +=
        '<line x1="' +
        tx +
        '" x2="' +
        tx +
        '" y1="0" y2="181" stroke="#294354"/>';
      if (!p) continue;
      if (prev)
        svg +=
          '<line x1="' +
          x(i - 1) +
          '" y1="' +
          ty(prev[0]) +
          '" x2="' +
          tx +
          '" y2="' +
          ty(p[0]) +
          '" stroke="#ffbe70" stroke-width="2"/>';
    }
    const columns = times.map((time, i) => {
      const p = data.get(i);
      const hour = "<b>" + label[i] + "</b>";
      if (!p) return "<div>" + hour + '<span style="top:79px">—</span></div>';
      const [t, u, v, rain, snow] = p;
      const { speed, direction, degrees } = windFrom(u, v);
      const bar = (n, color) =>
        '<i style="background:' +
        color +
        ";height:" +
        (n > 0 ? Math.max(2, (27 * n) / peak) : 0) +
        'px"></i>';
      return (
        "<div>" +
        hour +
        '<span style="top:' +
        (ty(t) - 7) +
        'px;color:#ffcc8d">' +
        tempText(t) +
        "°</span>" +
        '<span style="top:61px">' +
        speedText(speed) +
        ' <strong style="transform:rotate(' +
        (degrees + 180) +
        'deg)">' +
        (speed < 0.5 ? "" : "↑") +
        "</strong></span>" +
        '<span style="top:83px;color:#afcddb">' +
        direction +
        "</span>" +
        "<em>" +
        bar(rain, "#44d1c2") +
        (showSnow ? bar(snow, "#bce0ff") : "") +
        "</em>" +
        '<span style="top:140px;color:#67e4d5">' +
        rate(rain) +
        "</span>" +
        (showSnow ? '<span style="top:161px;color:#c6e6ff">' + rate(snow) + "</span>" : "") +
        "</div>"
      );
    });
    surface.querySelector("svg").innerHTML = svg;
    surface.querySelector(".metCols").innerHTML = columns.join("");
    mark(position);
  }
  const index = (e) => {
    const r = surface.getBoundingClientRect();
    return Math.max(
      0,
      Math.min(
        times.length - 1,
        Math.floor(((e.clientX - r.left) / r.width) * times.length),
      ),
    );
  };
  surface.onpointerdown = (e) => {
    if (e.button !== 0) return;
    drag = e.pointerId;
    surface.setPointerCapture(drag);
    hover = index(e);
    if (e.pointerType !== "touch") preview(hover);
    mark(position);
  };
  surface.onpointermove = (e) => {
    if (e.pointerType === "touch") return;
    const i = index(e);
    if (i === hover) return;
    hover = i;
    if (drag !== null) preview(i);
    mark(position);
  };
  surface.onpointerup = (e) => {
    if (e.pointerId !== drag) return;
    drag = null;
    hover = null;
    seek(index(e));
    mark(position);
  };
  surface.onpointercancel = () => {
    drag = hover = null;
    mark(position);
  };
  surface.onpointerleave = () => {
    if (drag === null) {
      hover = null;
      mark(position);
    }
  };
  surface.onkeydown = (e) => {
    const k = e.key;
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(k)) return;
    e.preventDefault();
    e.stopPropagation();
    hover = null;
    const i =
      k === "Home"
        ? 0
        : k === "End"
          ? times.length - 1
          : Math.floor(position) + (k === "ArrowLeft" ? -1 : 1);
    if (i >= 0 && i < times.length) seek(i);
  };
  window.addEventListener("unitschange", plot);
  plot();
  return {
    mark,
    readings: () => label.map((_, i) => data.get(i)),
    labels: label,
    followLocal(){
      // Rows are shared with the surface sampler. Throttle SVG work only.
      mark(position);
      if(!refresh)refresh=setTimeout(()=>{refresh=null;plot()},200);
    },
    replace(rows, interpolate=local) {
      local=interpolate;
      data.clear();
      rows?.forEach((row, i) => data.set(i, row));
      plot();
    },
    add(rows) {
      for (const [i, values] of rows)
        if (i >= 0 && i < times.length) {
          if (values[3] == null && data.has(i)) values[3] = data.get(i)[3];
          data.set(i, values);
        }
      plot();
    },
  };
}
