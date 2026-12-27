import { openStudies } from "./study.js?v=3f4824adf9c6";
import { pairedRuns, iconRuns, iconRun, archive } from "./icon.js?v=3f4824adf9c6";
import { dataset } from "./nz.js?v=3f4824adf9c6";
const key = "lwv.views.1";
function views() {
  try {
    const a = JSON.parse(localStorage.getItem(key));
    return Array.isArray(a) ? a : [];
  } catch {
    return [];
  }
}
function polygonContains(lat, lon, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [a, b] = points[i],
      [c, d] = points[j];
    if (a > lat != c > lat && lon < ((d - b) * (lat - a)) / (c - a) + b)
      inside = !inside;
  }
  return inside;
}
async function resolve(view) {
  const url = new URL("view.html", location.href);
  url.search = new URLSearchParams(view.params);
  const q = url.searchParams;
  if(q.get("global")==="1"){
    if(q.has("day"))return url.href;
    const offset=Math.max(0,Math.min(2160,view.offset||0));
    q.set("step",Math.floor(offset/60));
    q.set("minute",offset%60);
    return url.href;
  }
  const lat = +q.get("lat"),
    lon = +q.get("lon");
  const source = q.has("nz") ? await dataset() : null;
  for (const km of q.has("nz") ? [1, 5] : [0]) {
    try {
      const dir = km ? source.base + km + "/" : "";
      const key = q.get("model") === "amps" ? "amps" : q.get("model") === "hrrr" ? "hrrr" : q.get("icon") === "au" ? "iconau" : q.get("icon") === "nz" ? "iconz" : q.get("icon") === "eu" ? "eu" : "ch";
      const m = km
        ? await (
            await fetch(dir + "manifest.json", { cache: "no-cache" })
          ).json()
        : q.has("pair")
          ? (await pairedRuns())[0]
          : key === "ch" && q.get("cycle") === archive
            ? await iconRun("ch", archive)
            : (await iconRuns(key))[0];
      if (!km) q.set("cycle", m.run);
      if (m.preview) q.set("preview", "1");
      else q.delete("preview");
      if (km === 1) {
        const { nx, ny } = m;
        const r = await fetch(dir + "grid.bin");
        const g = new Float32Array(
          await new Response(
            r.body.pipeThrough(new DecompressionStream("gzip")),
          ).arrayBuffer(),
        );
        if (g.length !== nx * ny * 3) continue;
        const edge = [],
          add = (x, y) => {
            const i = x + y * nx;
            edge.push([g[i], (360 + g[i + nx * ny]) % 360]);
          };
        for (let i = 0; i < nx; i++) add(i, 0);
        for (let i = 1; i < ny; i++) add(nx - 1, i);
        for (let i = nx - 2; i >= 0; i--) add(i, ny - 1);
        for (let i = ny - 2; i > 0; i--) add(0, i);
        if (!polygonContains(lat, lon, edge)) continue;
      }
      if (km) {
        q.set("nz", km);
        q.set("cycle", m.run);
        q.set("spacing", m.minutes);
      }
      const mins = m.minutes || 60;
      const offset = Math.max(0, Math.min(view.offset, m.steps.at(-1) * mins));
      const step =
        m.steps.filter((k) => k * mins <= offset).at(-1) ?? m.steps[0];
      q.set("step", step);
      q.set("minute", Math.min(mins - 1, Math.max(0, offset - step * mins)));
      return url.href;
    } catch {}
  }
  throw Error("Forecast unavailable. Please try again.");
}
export function saved(root, snapshot, allowStudies=true) {
  root.innerHTML =
    '<p>Saved views use available forecasts. Time Machine keeps the local date and time. Other global bookmarks reopen at the same offset from now.</p><div class="entries"></div><small role="status"></small>';
  const note = root.querySelector("small"),
    list = root.querySelector(".entries");
  function store(items) {
    try {
      localStorage.setItem(key, JSON.stringify(items));window.dispatchEvent(new Event("librarychange"));
      draw();
      return true;
    } catch {
      note.textContent = "Browser storage unavailable.";
      return false;
    }
  }
  if (snapshot) {
    const form = document.createElement("form");
    form.innerHTML =
      '<input aria-label="Bookmark name" required maxlength="80"><button>Save view</button>';
    const field = form.querySelector("input");
    field.value = new URLSearchParams(location.search).get("name") || "My view";
    form.onsubmit = (e) => {
      e.preventDefault();
      const name = field.value.trim();
      if (name && store([{ name, ...snapshot() }, ...views()]))
        note.textContent = "Saved " + name;
    };
    const sync=document.createElement("div");
    sync.id="sync";
    sync.style.cssText="margin:12px 0;padding:12px;border:1px solid #365468;border-radius:12px;background:#102637";
    root.prepend(form,sync);
    import("./sync.mjs?v=3f4824adf9c6").then(m=>m.init(sync)).catch(()=>{
      sync.textContent="iCloud controls unavailable. Reopen this page to retry.";
    });
  }
  function draw() {
    list.replaceChildren();
    for (const [i, v] of views().entries()) {
      const row = document.createElement("div"),
        open = document.createElement("button"),
        remove = document.createElement("button");
      open.textContent = v.name;
      open.onclick = async () => {
        open.disabled = true;
        note.textContent = "Checking coverage…";
        try {
          location.assign(await resolve(v));
        } catch (e) {
          note.textContent = e.message;
          open.disabled = false;
        }
      };
      remove.textContent = "Remove";
      remove.onclick = () => {
        const items = views();
        items.splice(i, 1);
        if (store(items)) {
          note.textContent = "Removed. ";
          const undo = document.createElement("button");
          undo.textContent = "Undo";
          undo.onclick = () => {
            store([v, ...views()]);
            note.textContent = "";
          };
          note.append(undo);
        }
      };
      row.append(open, remove);
      list.append(row);
    }
  }
  window.addEventListener("librarydraw",draw);draw();
  if(snapshot && allowStudies)openStudies(root);
}
if (document.querySelector("#lookup")) {
  const d = document.createElement("details");
  d.innerHTML =
    '<summary style="cursor:pointer;color:#9fe2ff;padding:8px 0">Saved views</summary><div class="saved"></div>';
  document.querySelector("#library").append(d);
  saved(d.lastChild);import("./library.mjs?v=3f4824adf9c6").then(m=>m.library(d));
  const slot = document.createElement("div");
  d.after(slot);
  openStudies(slot);
}
