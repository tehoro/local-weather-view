import boundaries from "./orthoborders.js";
import swiss from "./border.js";
import nz from "./nz-coast.js";
import england from "./ea-index.js";
import index from "./aerial-index.js";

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

export function overlay(map, notice) {
  const pane = map.createPane("aerialSurveys");
  pane.style.zIndex = 365;
  pane.style.pointerEvents = "none";
  const layer = L.layerGroup();
  const renderer = L.svg({ pane: "aerialSurveys", padding: 0.2 });
  layer.addLayer(renderer);
  for (const rings of [...Object.values(boundaries), swiss, nz]) {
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
  const canvas = L.DomUtil.create("canvas", "leaflet-zoom-hide");
  const ctx = canvas.getContext("2d");
  const attribution =
    '<a href="./about.html#sources" target="_blank" rel="noopener">Aerial coverage · OIN contributors CC BY 4.0 &amp; others</a>';
  let timer,
    version = 0;
  const cache = new Map();
  async function cell(col, row) {
    const key = (((col % 1024) + 1024) % 1024) + "/" + row;
    if (!cache.has(key)) {
      if (cache.size >= 32) cache.delete(cache.keys().next().value);
      cache.set(
        key,
        fetch("https://lwv-oam.neilgordon.workers.dev/v2/" + key, {
          signal: AbortSignal.timeout(12000),
        })
          .then((r) => {
            if (!r.ok) throw Error();
            return r.json();
          })
          .then((rows) => rows.map(extent))
          .catch(() => {
            cache.delete(key);
            return null;
          }),
      );
    }
    return cache.get(key);
  }
  function refresh() {
    const current = ++version;
    clearTimeout(timer);
    const size = map.getSize(),
      zoom = map.getZoom(),
      scale = map.options.crs.scale(zoom);
    const origin = map.getPixelBounds().min;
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
      ctx.clearRect(0, 0, size.x, size.y);
      function draw(boxes, color) {
        const dots = new Set();
        ctx.beginPath();
        for (const [w, n, e, s] of boxes) {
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
    }
    paint(overview);
    notice.textContent = "Zoom for detail";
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
        ...new Map(groups.flat().map((box) => [box.join(), box])).values(),
      ]);
      notice.textContent = "Approximate areas";
    }, 260);
  }
  return (visible) => {
    if (visible) {
      layer.addTo(map);
      pane.append(canvas);
      map.attributionControl.addAttribution(attribution);
      map.on("moveend resize", refresh);
      refresh();
    } else {
      version++;
      clearTimeout(timer);
      map.off("moveend resize", refresh);
      layer.remove();
      canvas.remove();
      map.attributionControl.removeAttribution(attribution);
    }
  };
}
