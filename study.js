import { volumeRoot, surfaceRoot } from "./fields.js?v=04bd86476b5f";

// The native grid and surface series keep their original time indices.
// Fetch one extra cloud sample either side of a smooth interval.
export function windowFor(steps, step, minute, interval, mode) {
  const i = steps.indexOf(step);
  if (i < 0) throw Error("This forecast time is unavailable.");
  const span =
    mode === "all"
      ? steps.length - 1
      : mode === "six"
        ? 360 / interval
        : minute
          ? 1
          : 0;
  const first = Math.max(0, Math.min(i, steps.length - 1 - span));
  const visible = steps.slice(first, first + span + 1);
  const padding = visible.length > 1 ? 1 : 0;
  return {
    visible,
    support: steps.slice(
      Math.max(0, first - padding),
      first + visible.length + padding,
    ),
  };
}

export function planFields(m, sizes, support) {
  const jobs = [];
  const add = (key, url, estimate) =>
    jobs.push({ key, url, estimate: sizes[key] || estimate });
  if (m.km) {
    add("grid.bin", m.base + "grid.bin", m.nx * m.ny * 8);
    const chunks = new Set(support.map((k) => Math.floor(k / m.interval)));
    for (const key of Object.keys(sizes).filter((k) => k.startsWith("s-"))) {
      const tile = key.slice(2);
      add(key, surfaceRoot(m) + key, m.size ** 2 * m.steps.length * 18);
      const sample = Object.keys(sizes).find(
        (k) => /^\d+-/.test(k) && k.endsWith("-" + tile),
      );
      for (const chunk of chunks) {
        const name = chunk + "-" + tile;
        add(
          name,
          volumeRoot(m, chunk) + name,
          sizes[sample] || m.size ** 2 * m.interval * 63,
        );
      }
    }
  } else {
    // HRRR or AMPS embeds its moving grid and rain profile in each hourly frame.
    const hourly = ["amps","hrrr"].includes(m.model);
    if(m.model==="amps") add("ground.bin",m.base+"ground.bin",601*601*2);
    const tiles = new Set(Object.keys(sizes)
      .filter(k => hourly ? /^\d+\/-?\d+_-?\d+\.bin$/.test(k) : k.startsWith("grid/"))
      .map(k => k.split("/")[1]));
    for (const tile of tiles) {
      const key = "grid/" + tile;
      const cells =
        (8000 * (m.tileDegrees || 1) ** 2) / (m.spacingKm || 1) ** 2;
      if (!hourly) add(key, m.base + key, cells * 100);
      if (m.rainColumns) add("200/" + tile, m.base + "200/" + tile, cells * 6 * m.steps.length);
      for (const dir of ["wind/", "series/"]) {
        const name = dir + tile;
        add(
          name,
          m.base + name + "?hours=" + m.steps.join("-"),
          m.steps.length *
            (dir === "wind/" ? (m.wind === "f16" ? 1200 : 2400) : cells * 6),
        );
      }
      for (const prefix of hourly || m.precipitationProfiles === false
        ? [""]
        : ["", "rain-"]) {
        const sample = Object.keys(sizes).find(
          (k) => /^\d+\//.test(k) && k.endsWith("/" + prefix + tile),
        );
        for (const step of support) {
          const name = step + "/" + prefix + tile;
          add(name, m.base + name, sizes[sample] || cells * (prefix ? 10 : 65));
        }
      }
    }
  }
  if (jobs.length < 2) throw Error("Waiting for the forecast grid.");
  return jobs;
}

const magic = "LWV1";
const limit = 512 * 1024 * 1024;
async function digest(blob) {
  const bytes = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return Array.from(new Uint8Array(bytes), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
}
export async function encodeStudy(meta, files) {
  const index = [];
  for (const [name, blob] of files)
    index.push([name, blob.size, await digest(blob)]);
  const header = new Blob([JSON.stringify({ meta, index })]);
  const blob = new Blob(
    [
      magic,
      String(header.size).padStart(8, "0"),
      await digest(header),
      header,
      ...files.values(),
    ],
    { type: "application/octet-stream" },
  );
  if (blob.size > limit)
    throw Error("Choose a shorter period. The file exceeds 512 MB.");
  return blob;
}
function check(ok) {
  if (!ok) throw Error("Invalid or incomplete .lwv case study.");
}
const allowed =
  "lat lon axis step minute height flyX flyY bearing pitch fov photo haze buildings".split(
    " ",
  );
export function cameraParams(url) {
  const q = new URL(url).searchParams;
  return Object.fromEntries(
    allowed.filter((k) => q.has(k)).map((k) => [k, +q.get(k)]),
  );
}
export function studyURL(meta, id, base) {
  const url = new URL("view.html", base),
    q = url.searchParams;
  for (const key of allowed)
    if (key in meta.camera) q.set(key, meta.camera[key]);
  q.set("name", meta.title);
  q.set("study", id);
  const m = meta.manifest;
  if (!m) {
    q.set("global", "1");
    q.set("start", meta.start);
  } else {
    q.set("cycle", m.run);
    if (m.km) {
      q.set("nz", m.km);
      q.set("spacing", m.minutes);
    } else if (["amps","hrrr"].includes(meta.model)) q.set("model", meta.model);
    else if (meta.model === "icon-au") q.set("icon", "au");
    else if (meta.model === "icon-nz") q.set("icon", "nz");
    else if (meta.model === "icon-eu") q.set("icon", "eu");
  }
  return url;
}
function validate(meta, files) {
  const { manifest: m, camera: c, visible, model } = meta;
  const timeline = (a) =>
    Array.isArray(a) &&
    a.length > 0 &&
    a.length <= 400 &&
    a.every(
      (k, i) =>
        Number.isInteger(k) && k >= 0 && k < 1000 && (!i || k === a[i - 1] + 1),
    );
  check(
    typeof meta.title === "string" &&
      meta.title.length <= 80 &&
      timeline(visible),
  );
  check(
    Object.values(c).every(Number.isFinite) &&
      visible.includes(c.step) &&
      Math.abs(c.lat) <= 85 &&
      Math.abs(c.lon) <= 180 &&
      c.axis >= 0 &&
      c.axis <= 360,
  );
  check(
    Number.isSafeInteger(meta.start) && meta.start > 0 && meta.start < 8e15,
  );
  if (meta.center !== undefined)
    check(["wrf","icon-ch1","icon-nz","icon-au","amps","hrrr"].includes(model) && ["x","y"].every(k =>
      Number.isInteger(meta.center?.[k]) && Math.abs(meta.center[k]) <= 144000));
  check(files.has("preview.jpg"));
  check(
    ["now", "six", "all"].includes(meta.mode) &&
      meta.settings &&
      typeof meta.settings === "object",
  );
  check(Array.isArray(meta.cams) && meta.cams.length <= 1);
  if (meta.camsProfiles !== undefined)
    check(Array.isArray(meta.camsProfiles) && meta.camsProfiles.length <= 1 &&
      meta.camsProfiles.every(run => meta.cams.includes(run) &&
        [...files.keys()].some(k => k.startsWith(run + "/2/"))));
  for (const run of meta.cams)
    check(
      /^\d{10}$/.test(run) &&
        [...files.keys()].some((k) => k.startsWith(run + "/tiles/")),
    );
  check(
    c.minute === undefined ||
      (Number.isInteger(c.minute) &&
        c.minute > 0 &&
        c.minute < (m?.minutes || 60) &&
        c.step < visible.at(-1)),
  );
  if (!m) {
    check(model === "global" && visible.at(-1) <= 36);
    if (meta.cover)
      check(
        /^\d{10}$/.test(meta.cover) &&
          visible.every((k) => files.has("cover/" + k)),
      );
    return;
  }
  check(/^\d{10}$/.test(m.run) && timeline(m.steps));
  // Never take fetch destinations from a file. These paths only index local blobs.
  m.base = "https://archive.invalid/run/grid/" + (m.km || "icon") + "/";
  const integer = (x, max) => Number.isInteger(x) && x > 0 && x <= max;
  if (m.km) {
    check(
      model === "wrf" &&
        [5, 1].includes(m.km) &&
        [10, 20, 60].includes(m.minutes) &&
        integer(m.nx, 1500) &&
        integer(m.ny, 1500) &&
        integer(m.size, 128) &&
        integer(m.interval, 24) &&
        m.steps[0] === 0,
    );
  } else {
    check(
      ["icon-ch1", "icon-eu", "icon-nz", "icon-au", "amps", "hrrr"].includes(model) &&
        (model !== "amps" || (m.model==="amps" && m.levels===18 && m.spacingKm===.89)) &&
        (model !== "hrrr" || (m.model === "hrrr" && m.levels === 50 && m.spacingKm === 3)) &&
        Array.isArray(m.tiles) &&
        m.tiles.length <= (model === "hrrr" ? 1844 : ["icon-eu","icon-au"].includes(model) ? 1080 : 500) &&
        m.tiles.every((k) => /^-?\d+(?:\.\d+)?_-?\d+(?:\.\d+)?$/.test(k)) &&
        integer(m.levels ?? 80, 160) &&
        (m.minutes ?? 60) === 60,
    );
  }
  check(visible.every((k) => m.steps.includes(k)));
  const support = m.steps.slice(
    Math.max(0, m.steps.indexOf(visible[0]) - (visible.length > 1 ? 1 : 0)),
    m.steps.indexOf(visible.at(-1)) + (visible.length > 1 ? 2 : 1),
  );
  const sizes = Object.fromEntries([...files.keys()].map((k) => [k, 1]));
  for (const { key } of planFields(m, sizes, support)) check(files.has(key));
}
export async function decodeStudy(blob, verify = true) {
  check(blob.size <= limit);
  const prefix = await blob.slice(0, 76).text();
  check(prefix.startsWith(magic));
  const size = Number(prefix.slice(4, 12));
  check(Number.isInteger(size) && size > 0 && size <= 1e6);
  const header = blob.slice(76, 76 + size);
  check((await digest(header)) === prefix.slice(12));
  const { meta, index } = JSON.parse(await header.text());
  check(Array.isArray(index) && index.length < 10000);
  let offset = 76 + size;
  const files = new Map();
  for (const [key, n, hash] of index) {
    check(
      typeof key === "string" &&
        !files.has(key) &&
        Number.isInteger(n) &&
        n > 0 &&
        n <= 32 * 1024 * 1024,
    );
    const data = blob.slice(offset, offset + n);
    if (verify) check((await digest(data)) === hash);
    files.set(key, data);
    offset += n;
  }
  check(offset === blob.size);
  validate(meta, files);
  return { meta, files };
}

// Temporary handoff between the picker and viewer, also allowing a refresh.
// Only the downloaded file is intended as long-term storage.
async function handoff(id, file) {
  const db = await new Promise((ok, fail) => {
    const req = indexedDB.open("lwv-replay", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("cases");
    req.onerror = () => fail(req.error);
    req.onsuccess = () => ok(req.result);
  });
  try {
    return await new Promise((ok, fail) => {
      const tx = db.transaction("cases", "readwrite"),
        store = tx.objectStore("cases");
      const old = store.getAllKeys();
      old.onsuccess = () =>
        old.result.forEach((k) => {
          if (k !== id && Number(k.split("-")[0]) < Date.now() - 86400000)
            store.delete(k);
        });
      if (file) store.put(file, id);
      const req = store.get(id);
      tx.oncomplete = () => ok(req.result);
      tx.onabort = () => fail(tx.error);
    });
  } finally {
    db.close();
  }
}
export async function resumeStudy(id) {
  const file = await handoff(id);
  if (!file) throw Error("Reopen the .lwv file from the map.");
  return decodeStudy(file, false);
}
export function openStudies(root) {
  const box = document.createElement("div");
  box.className = "studyOpen";
  box.innerHTML =
    '<button type="button">Open case study…</button><input hidden type="file" accept=".lwv"><small role="status"></small>';
  root.prepend(box);
  const input = box.querySelector("input"),
    button = box.querySelector("button"),
    note = box.querySelector("small");
  async function open(file) {
    if (!file || button.disabled) return;
    button.disabled = true;
    note.textContent = "Checking case study…";
    try {
      const { meta } = await decodeStudy(file);
      const id = Date.now() + "-" + crypto.randomUUID();
      await handoff(id, file);
      location.assign(studyURL(meta, id, location.href));
    } catch (e) {
      button.disabled = false;
      input.value = "";
      note.textContent =
        e.name === "QuotaExceededError"
          ? "Insufficient browser storage."
          : "Cannot open this file. Choose a complete .lwv case study.";
      if (!box.getClientRects().length) alert(note.textContent);
    }
  }
  button.onclick = () => input.click();
  input.onchange = () => open(input.files[0]);
  for (const type of ["dragover", "drop"])
    window.addEventListener(
      type,
      (e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        if (type === "drop") open(e.dataTransfer.files[0]);
      },
      true,
    );
}

export async function replayCover({ meta, files }) {
  if (!meta.cover) return null;
  const frames = new Map();
  for (const k of meta.visible) {
    const raw = await new Response(
      files
        .get("cover/" + k)
        .stream()
        .pipeThrough(new DecompressionStream("gzip")),
    ).arrayBuffer();
    check(raw.byteLength === 129 * 129 * 7 * 2);
    frames.set(k, new Uint16Array(raw));
  }
  return { run: meta.cover, side: 129, at: (k) => frames.get(k) };
}

const settings = [
  "names",
  "smooth",
  "spectral",
  "cams",
  "ifsCover",
  "drift",
  "rain",
  "quality",
  "speed",
];
const $ = (id) => document.getElementById(id);
export function restoreStudy(scene, study) {
  scene.study = study;
  scene.steps = study.meta.visible;
  const saved = study.meta.settings;
  for (const key of settings) {
    const el = $(key);
    if (el.type === "checkbox") el.checked = saved[key] === true;
    else if ([...el.options].some((o) => o.value === saved[key]))
      el.value = saved[key];
  }
  globalThis.viewerUI.showNamesState();
  $("placeTitle").textContent = "Case study · " + study.meta.title;
}

const camsRoot = "https://lwv-fields.neilgordon.workers.dev/cams/";
async function aerosolJobs(scene, visible, signal) {
  const start = Date.parse(scene.run),
    from = start + visible[0] * scene.minutes * 60000;
  const { runs, profiles = [] } = scene.camsIndex ?? await (await fetch(camsRoot + "latest.json", { signal })).json();
  // Prefer a complete profile, provided it covers the saved interval.
  const end = start + visible.at(-1) * scene.minutes * 60000;
  const timestamp = run => Date.UTC(+run.slice(0,4), +run.slice(4,6)-1, +run.slice(6,8), +run.slice(8));
  const rank = run => (end - timestamp(run) <= 60 * 3600000 ? 2 : 0) + Number(profiles.includes(run));
  for (const run of [...runs].sort((a,b) => rank(b) - rank(a))) {
    const stamp = timestamp(run);
    if (stamp > start || from - stamp > 60 * 3600000) continue;
    // Include every 10 degree tile touching the rotated flight square.
    const keys = new Set();
    const r = (scene.global ? 144 : 28) * Math.SQRT2,
      dx = r / (111.32 * Math.cos((scene.lat * Math.PI) / 180)),
      segments = Math.max(1,Math.ceil(2*dx/10));
    for (const y of [-1, 1])
      for (let i=0; i<=segments; i++) {
        const x = 2*i/segments - 1;
        const { tile } = scene.camsPoint(
          scene.lat + (y * r) / 111.16,
          scene.lon + x * dx,
        );
        keys.add(run + "/tiles/" + tile + ".bin");
        if (profiles.includes(run)) keys.add(run + "/2/" + tile + ".bin");
      }
    return {
      runs: [run],
      profiles: profiles.includes(run) ? [run] : [],
      jobs: [...keys].map((key) => ({ key, url: camsRoot + key })),
    };
  }
  return { runs: [], jobs: [] };
}
async function collect(jobs, files, signal, progress) {
  let index = 0,
    done = 0,
    total = 0;
  async function lane() {
    while (index < jobs.length) {
      const { key, url } = jobs[index++];
      const r = await fetch(url, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(45000)]),
      });
      if (!r.ok)
        throw Error("Missing weather data. This run may have expired.");
      const blob = await r.blob();
      if (
        !blob.size ||
        (!key.startsWith("wind/") &&
          new DataView(await blob.slice(0, 2).arrayBuffer()).getUint16(0) !==
            0x1f8b)
      )
        throw Error("Incomplete weather data. Retry the download.");
      total += blob.size;
      if (total > limit)
        throw Error("Choose a shorter period. The file exceeds 512 MB.");
      files.set(key, blob);
      progress(++done, jobs.length);
    }
  }
  await Promise.all(Array.from({ length: 4 }, lane));
}

const mb = (n) => (n / 1e6).toFixed(1) + " MB";
async function compressedCover(scene, k) {
  const raw = scene.coverFrames.at(k);
  return new Response(
    new Blob([raw]).stream().pipeThrough(new CompressionStream("gzip")),
  ).blob();
}
export function studyControls(scene, readCamera, preview) {
  const root = document.querySelector(".saved");
  const box = document.createElement("section");
  box.className = "study";
  (root.querySelector("#sync") || root.querySelector("form")).after(box);
  if (scene.study) {
    box.innerHTML =
      "<strong>Archived weather</strong><p>Terrain and imagery load online. A bookmark opens the live view. Keep the .lwv file to replay this case.</p>";
    const img = document.createElement("img");
    img.src = URL.createObjectURL(scene.study.files.get("preview.jpg"));
    img.alt = "Original view";
    box.prepend(img);
    return;
  }
  box.innerHTML = `<strong>Save weather case study</strong>
    <p>Save the weather and camera for a 32 × 32 km flight area. Terrain and imagery load online.</p>
    <input aria-label="Case study title" placeholder="Optional title" maxlength="76">
    <select aria-label="Case study period"><option value="now">Current time</option><option value="six" selected>Six hours</option><option value="all">Entire forecast</option></select>
    <small class="estimate"></small>
    <button type="button" id="saveStudy">Download .lwv</button>
    <small role="status"></small>`;
  const select = box.querySelector("select"),
    name = box.querySelector("input"),
    button = $("saveStudy"),
    estimate = box.querySelector(".estimate"),
    note = box.querySelector("[role=status]");
  let task,
    coverSize = 100000;
  function plan() {
    const { url, show, drone } = readCamera(),
      camera = {lat:scene.lat,lon:scene.lon,axis:scene.bearing,...cameraParams(url)};
    const mode = select.value;
    const { visible, support } = windowFor(
      scene.steps,
      camera.step,
      camera.minute,
      scene.minutes,
      mode,
    );
    const { manifest, sizes } = scene.sources?.[scene.model] || {};
    const jobs = manifest ? planFields(manifest, sizes, support) : [];
    const start = Date.parse(scene.run);
    const title = name.value.trim() || scene.place;
    const prefs = Object.fromEntries(
      settings.map((key) => [
        key,
        $(key).type === "checkbox" ? $(key).checked : $(key).value,
      ]),
    );
    const meta = {
      title,
      model: scene.model,
      mode,
      camera,
      center: scene.center,
      start,
      settings: { ...prefs, show, drone, cruiseSpeed: $("cruiseSpeed").valueAsNumber, hold: $("hold").value },
      visible,
      manifest: manifest ? { ...manifest, base: undefined } : null,
    };
    const time = (k) => scene.caseLabel(start + k * scene.minutes * 60000);
    const bytes =
      jobs.reduce((n, j) => n + j.estimate, 100000) +
      (scene.global ? visible.length * coverSize : 0);
    estimate.textContent =
      (mode === "now"
        ? time(camera.step + (camera.minute || 0) / scene.minutes)
        : time(visible[0]) + " – " + time(visible.at(-1))) +
      " · About " +
      mb(bytes);
    return { meta, jobs };
  }
  function refresh() {
    if (task) return;
    try {
      plan();
      button.disabled = false;
    } catch (e) {
      estimate.textContent = e.message;
      button.disabled = true;
    }
  }
  scene.refreshStudy = refresh;
  select.onchange = refresh;
  $("book").addEventListener("click", async () => {
    refresh();
    if (scene.global) {
      await scene.coverReady;
      coverSize = scene.coverFrames
        ? (await compressedCover(scene, scene.request.step)).size
        : 0;
      refresh();
    }
  });
  button.onclick = async () => {
    if (task) {
      task.abort();
      return;
    }
    task = new AbortController();
    const signal = task.signal;
    button.textContent = "Cancel download";
    name.disabled = select.disabled = true;
    try {
      const { meta, jobs } = plan();
      note.textContent = "Preparing case study…";
      const files = new Map([["preview.jpg", await preview()]]);
      signal.throwIfAborted();
      if (scene.global) {
        await scene.coverReady;
        if (scene.coverFrames) {
          meta.cover = scene.coverFrames.run;
          for (const k of meta.visible) {
            signal.throwIfAborted();
            files.set("cover/" + k, await compressedCover(scene, k));
          }
        }
      }
      const cams = await aerosolJobs(scene, meta.visible, signal).catch(
        (err) => {
          if (meta.settings.cams && $("camsNote").textContent.startsWith("AOD"))
            throw err;
          return { runs: [], jobs: [] };
        },
      );
      meta.credits = [
        "Local Weather View by Neil Gordon · https://localweatherview.neilgordon.me/about.html#sources",
        ...(["icon-nz", "icon-au", "icon-eu"].includes(meta.model) ? ["Modified DWD " + (meta.model !== "icon-eu" ? "ICON" : "ICON-EU") + " · https://www.dwd.de/copyright · https://creativecommons.org/licenses/by/4.0/"] : []),
        ...(meta.model === "amps" ? ["NSF NCAR AMPS · https://www2.mmm.ucar.edu/rt/amps/"] : []),
        ...(meta.model === "hrrr" ? ["NOAA HRRR · https://registry.opendata.aws/noaa-hrrr-pds/"] : []),
        ...(meta.model === "icon-ch1" ? ["Source: MeteoSwiss · adapted ICON-CH1-EPS · https://opendatadocs.meteoswiss.ch/general/terms-of-use · https://creativecommons.org/licenses/by/4.0/"] : []),
        ...(cams.runs.length ? ["Modified Copernicus CAMS · https://doi.org/10.24381/04a0b097 · https://creativecommons.org/licenses/by/4.0/"] : []),
      ];
      meta.cams = cams.runs;
      meta.camsProfiles = cams.profiles ?? [];
      await collect(
        [...jobs, ...cams.jobs],
        files,
        signal,
        (i, n) => (note.textContent = "Saving weather · " + i + " / " + n),
      );
      note.textContent = "Checking file…";
      const blob = await encodeStudy(meta, files);
      await decodeStudy(blob, false);
      signal.throwIfAborted();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      const date = new Date(
        meta.start +
          (meta.camera.step * scene.minutes + (meta.camera.minute || 0)) *
            60000,
      )
        .toISOString()
        .slice(0, 16)
        .replace(":", "");
      link.download =
        meta.title.replace(/[^\p{L}\p{N}_-]+/gu, "-") + "-" + date + "Z.lwv";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      note.textContent =
        "Download ready · " +
        mb(blob.size) +
        (meta.cams.length ? "" : " · Fixed haze only") +
        (scene.global && !meta.cover ? " · No IFS cover" : "");
    } catch (e) {
      note.textContent = signal.aborted ? "Cancelled." : e.message;
      task.abort();
    } finally {
      task = null;
      button.textContent = "Download .lwv";
      name.disabled = select.disabled = false;
      refresh();
    }
  };
}
