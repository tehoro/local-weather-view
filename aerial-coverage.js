import canada from "./canada.js?v=70624ab96c65";
import {surveyDetails} from "./survey-details.js?v=70624ab96c65";
import boundaries, {extra} from "./orthoborders.js?v=70624ab96c65";
import usa from "./us-border.js?v=70624ab96c65";
import swiss from "./border.js?v=70624ab96c65";
import nz from "./nz-coast.js?v=70624ab96c65";
import england from "./ea-index.js?v=70624ab96c65";
import index from "./aerial-index.js?v=70624ab96c65";

const national = "#008472",
  local = "#bc276f";
const mercator = (lat) =>
  0.5 -
  Math.asinh(
    Math.tan((Math.min(85.05113, Math.max(-85.05113, lat)) * Math.PI) / 180),
  ) /
    (2 * Math.PI);
const extent = ([w, s, e, n]) => [
  w / 360 + 0.5,
  mercator(n),
  e / 360 + 0.5,
  mercator(s),
];
const overview = [];
for (let i = 0; i < index.length; i += 4)
  overview.push(extent(index.slice(i, i + 4).map((v) => v / 1e5)));
const ea = Object.keys(england)
  .filter((k) => k.startsWith("17-"))
  .map((k) => {
    const [, x, y] = k.split("-").map(Number);
    return [x, y, x + 1, y + 1].map((v) => v / 2 ** 17);
  });

export function overlay(map, notice, expand) {
  const pane = map.createPane("aerialSurveys");
  pane.style.zIndex = 365;
  pane.style.pointerEvents = "none";
  const layer = L.layerGroup();
  const renderer = L.svg({ pane: "aerialSurveys", padding: 0.2 });
  layer.addLayer(renderer);
  for (const rings of [...Object.values(boundaries), ...Object.values(extra), swiss, nz, usa, ...Object.values(canada).map(row => row[3])]) {
    L.polygon(
      rings.map((r) => r.map(([lon, lat]) => [lat, lon])),
      {
        pane: "aerialSurveys",
        renderer,
        interactive: false,
        color: national,
        weight: 1.5,
        fillOpacity: 0.36,
      },
    ).addTo(layer);
  }
  const canvas = L.DomUtil.create("canvas", "leaflet-zoom-animated");
  const ctx = canvas.getContext("2d");
  const attribution =
    '<a href="./about.html#map-sources" target="_blank" rel="noopener">Aerial coverage · OIN contributors CC BY 4.0 &amp; others</a>';
  let timer,
    version = 0;
  const cache = new Map();
  async function cell(col, row) {
    const key = (((col % 1024) + 1024) % 1024) + "/" + row;
    if (!cache.has(key)) {
      if (cache.size >= 32) cache.delete(cache.keys().next().value);
      cache.set(
        key,
        fetch("https://lwv-oam.neilgordon.workers.dev/v3/" + key, {
          signal: AbortSignal.timeout(12000),
        })
          .then((r) => {
            if (!r.ok) throw Error();
            return r.json();
          })

          .catch(() => {
            cache.delete(key);
            return null;
          }),
      );
    }
    return cache.get(key);
  }
  const key = notice.parentElement;
  const card = L.DomUtil.create("div", "surveyDetails", key.parentElement);
  card.hidden = true;
  card.innerHTML = `<button type="button" aria-label="Close survey details">×</button>
    <div aria-live="polite"></div>`;
  const content = card.lastElementChild;
  let selection = 0,
    hits = [],
    enabled = false;
  const highlight = L.rectangle(
    [
      [0, 0],
      [0, 0],
    ],
    {
      color: local,
      weight: 3,
      fill: false,
      interactive: false,
    },
  );
  function dismiss() {
    selection++;
    highlight.remove();
    card.hidden = true;
    key.hidden = !enabled;
  }
  card.querySelector("button").onclick = dismiss;
  function nearest(point) {
    let best,
      limit = L.Browser.touch ? 16 : 9;
    for (const hit of hits) {
      const distance = Math.hypot(hit.x - point.x, hit.y - point.y);
      if (distance < limit) {
        limit = distance;
        best = hit;
      }
    }
    return best;
  }
  function hover(e) {
    map
      .getContainer()
      .classList.toggle(
        "overSurvey",
        document.getElementById("aim").getAttribute("aria-pressed") !==
          "true" && !!nearest(e.containerPoint),
      );
  }
  function inspect(point) {
    if (!enabled) return false;
    const hit = nearest(point);
    if (!hit) {
      dismiss();
      return false;
    }
    const { box, copy } = hit;
    const [w, n, e, s] = box;
    const bounds = L.latLngBounds(
      map.unproject([(w + copy) * 256, n * 256], 0),
      map.unproject([(e + copy) * 256, s * 256], 0),
    );
    // A second tap on the highlighted footprint can place the camera.
    if (!card.hidden && highlight.getBounds().equals(bounds, 0.000011)) {
      dismiss();
      return false;
    }
    const token = ++selection;
    expand();
    key.hidden = true;
    card.hidden = false;
    content.textContent = "Checking survey…";
    highlight.setBounds(bounds).addTo(map);
    requestAnimationFrame(() => {
      if (token !== selection) return;
      map.invalidateSize({ animate: false });
      const size = map.getSize();
      map.fitBounds(bounds, {
        animate: false,
        maxZoom: 17,
        paddingTopLeft: [26, size.x < 620 ? Math.min(218, size.y * 0.4) : 48],
        paddingBottomRight: [size.x < 620 ? 26 : 245, 65],
      });
    });
    const col = Math.floor((w + e) * 512),
      row = Math.floor((n + s) * 512);
    cell(col, row).then((rows) => {
      if (token !== selection) return;
      // The overview rounds coordinates to five decimal places. Match the
      // footprint, not the nearest neighbouring flight in a dense cluster.
      const matches = rows?.filter(
        ([west, south, east, north]) =>
          Math.abs(bounds.getWest() - copy * 360 - west) < 0.0000051 &&
          Math.abs(bounds.getEast() - copy * 360 - east) < 0.0000051 &&
          Math.abs(bounds.getNorth() - north) < 0.0000051 &&
          Math.abs(bounds.getSouth() - south) < 0.0000051,
      );
      if (!matches?.length) {
        content.textContent = rows
          ? "Survey details no longer listed."
          : "Survey details unavailable.";
        return;
      }
      content.innerHTML = `<strong></strong><dl><dt>Reported capture (UTC)</dt><dd></dd>
        <dt>Ground resolution</dt><dd></dd></dl>`;
      const display = (i) => {
        const info = surveyDetails(matches[i]);
        content.querySelector("strong").textContent = info.title;
        const fields = content.querySelectorAll("dd");
        fields[0].textContent = info.date;
        fields[1].textContent = info.resolution;
      };
      if (matches.length > 1) {
        const menu = document.createElement("select");
        menu.setAttribute("aria-label", "Surveys covering this area");
        matches.forEach((r, i) =>
          menu.add(new Option(i + 1 + " · " + surveyDetails(r).date, i)),
        );
        menu.onchange = () => display(menu.selectedIndex);
        content.prepend(menu);
      }
      display(0);
    });
    return true;
  }
  // Keep the painted pixels anchored in projected space until moveend.
  // Pinches send zoom events, animated steps supply their target in zoomanim.
  let paintedOrigin, paintedZoom;
  function transform(e) {
    const zoom = e.zoom ?? map.getZoom();
    const scale = map.getZoomScale(zoom, paintedZoom);
    const target = map.getPixelBounds(e.center, zoom).min;
    const offset = paintedOrigin.multiplyBy(scale).subtract(target);
    L.DomUtil.setTransform(canvas, map.containerPointToLayerPoint(offset), scale);
  }
  function refresh() {
    const current = ++version;
    clearTimeout(timer);
    const size = map.getSize(),
      zoom = map.getZoom(),
      scale = map.options.crs.scale(zoom);
    const origin = map.getPixelBounds().min;
    paintedOrigin = origin;
    paintedZoom = zoom;
    const left = origin.x / scale,
      top = origin.y / scale;
    const right = left + size.x / scale,
      bottom = top + size.y / scale;
    const ratio = Math.min(devicePixelRatio, 2);
    canvas.width = size.x * ratio;
    canvas.height = size.y * ratio;
    canvas.style.width = size.x + "px";
    canvas.style.height = size.y + "px";
    L.DomUtil.setPosition(canvas, map.containerPointToLayerPoint([0, 0]));
    ctx.scale(ratio, ratio);
    function paint(rows) {
      hits = [];
      ctx.clearRect(0, 0, size.x, size.y);
      function draw(boxes, color) {
        const dots = new Set();
        ctx.beginPath();
        for (const box of boxes) {
          const [w, n, e, s] = box;
          if (n > bottom || s < top) continue;
          for (let copy = Math.ceil(left - e); copy <= right - w; copy++) {
            const x = (w + copy - left) * scale,
              y = (n - top) * scale;
            const width = (e - w) * scale,
              height = (s - n) * scale;
            if (Math.max(width, height) < 6) {
              const a = x + width / 2,
                b = y + height / 2,
                key = Math.round(a / 6) + ":" + Math.round(b / 6);
              if (dots.has(key)) continue;
              dots.add(key);
              const radius = zoom < 5 ? 1.7 : 3;
              ctx.moveTo(a + radius, b);
              ctx.arc(a, b, radius, 0, Math.PI * 2);
            } else ctx.rect(x, y, width, height);
            if (color === local)
              hits.push({
                x: x + width / 2,
                y: y + height / 2,
                box,
                copy,
                large: Math.max(width, height) >= 6,
              });
          }
        }
        ctx.fillStyle = color;
        ctx.globalAlpha = zoom < 8 ? 0.82 : 0.32;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = color;
        ctx.lineWidth = zoom < 8 ? 0.6 : 1.3;
        ctx.stroke();
      }
      draw(ea, national);
      draw(rows, local);
      for (const hit of hits) {
        if (!hit.large) continue;
        ctx.beginPath();
        ctx.arc(hit.x, hit.y, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = "white";
        ctx.stroke();
      }
    }
    paint(overview);
    notice.textContent = "Tap a dot for details";
    if (zoom < 11) return;
    const cells = [];
    for (let x = Math.floor(left * 1024); x <= right * 1024; x++)
      for (
        let y = Math.max(0, Math.floor(top * 1024));
        y <= Math.min(1023, bottom * 1024);
        y++
      )
        cells.push([x, y]);
    if (!cells.length || cells.length > 12) return;
    notice.textContent = "Checking surveys…";
    timer = setTimeout(async () => {
      const groups = await Promise.all(cells.map(([x, y]) => cell(x, y)));
      if (current !== version) return;
      if (groups.some((group) => !group)) {
        notice.textContent = "Saved overview";
        return;
      }
      // Adjacent catalogue cells overlap around their edges.
      paint([
        ...new Map(
          groups
            .flat()
            .map(extent)
            .map((box) => [box.join(), box]),
        ).values(),
      ]);
      notice.textContent = "Tap a dot for details";
    }, 260);
  }
  function show(visible) {
    enabled = visible;
    if (visible) {
      map.on("mousemove", hover);
      layer.addTo(map);
      pane.append(canvas);
      map.attributionControl.addAttribution(attribution);
      map.on("zoom zoomanim", transform);
      map.on("moveend resize", refresh);
      refresh();
    } else {
      dismiss();
      map.off("mousemove", hover);
      map.getContainer().classList.remove("overSurvey");
      version++;
      clearTimeout(timer);
      map.off("zoom zoomanim", transform);
      map.off("moveend resize", refresh);
      layer.remove();
      canvas.remove();
      map.attributionControl.removeAttribution(attribution);
    }
  }
  return { show, inspect, dismiss };
}
