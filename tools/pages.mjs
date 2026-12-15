import { createHash } from "node:crypto";
import {
  existsSync,
  cpSync,
  mkdirSync,
  copyFileSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
const root = (process.env.LWV_SITE_DIR || "dist/site") + "/";
mkdirSync(root, { recursive: true });
// Generate with uv run tools/buildings.py. Keep pre-existing Pages
// tiles when rebuilding without a local copy of the source extracts.
if (existsSync(".cache/cities/buildings-v1/index.json")) {
  cpSync(".cache/cities/buildings-v1", root+"buildings-v1", {recursive:true});
  copyFileSync("tools/buildings.py",root+"buildings-v1/buildings.py");
}
const text = (f) => readFileSync(f, "utf8"),
  put = (f, t) => writeFileSync(root + f, t);
put("zones.js",text("node_modules/tz-lookup/tz.js")+"\nexport default tzlookup;\n");
for (const path of [
  "pages/global.js",
  "pages/fields.js",
  "pages/study.js",
  "web/favicon.svg",
  "web/favicon.ico",
  "web/apple-touch-icon.png",
  ...[
    "icon.js",
    "nz.js",
    "shell.js",
    "pilot.js",
    "landmarks.js",
    "shell.css",
    "display.js",
    "saved.js",
    "saved.css",
  ].map((f) => "pages/" + f),
  "web/app.js",
  "web/time.mjs",
  "web/meteogram.js",
  "web/movie.js",
  "web/aerial.js",
  "web/border.js",
  "web/orthoborders.js",
  "selector/about.html",
  "web/view.mjs",
  "web/ray.wgsl",
  "web/examples/zermatt/noise.gz",
  "pages/view.js",
  "pages/wrf.js",
  "pages/weather.js",
  "pages/forecast-worker.js",
  "pages/terrain.js",
  "pages/paris.js",
  "pages/buildings.js",
  "selector/area.json",
  "selector/towns.json",
  "selector/peaks-nz.json",
  "selector/peaks-eu.json",
  "selector/selector.js",
  "selector/style.css",
  "node_modules/mp4-muxer/build/mp4-muxer.mjs",
  "node_modules/leaflet/dist/leaflet.css",
  "node_modules/leaflet/dist/leaflet.js",
  "LICENSE",
])
  copyFileSync(path, root + path.split("/").at(-1));
put("mp4-muxer-license.txt", text("node_modules/mp4-muxer/LICENSE"));
put("leaflet-license.txt", text("node_modules/leaflet/LICENSE"));
// Hosts may use same-origin paths or a separate HTTPS object store with CORS.
function dataRoot(value) {
  if (!value) return "";
  if (!/^(https:\/\/|\.\/|\/(?!\/))/.test(value) || /[?#]/.test(value))
    throw Error("Expected HTTPS or a site-relative ICON data directory");
  return value.replace(/\/+$/, "") + "/";
}
const roots = {preview:dataRoot(process.env.LWV_PAIR_PREVIEW),ch:dataRoot(process.env.LWV_CH1_ROOT ?? "https://lwv-fields.neilgordon.workers.dev/ch1/"),eu:dataRoot(process.env.LWV_EU_ROOT)};
put("icon.js", text("pages/icon.js").replace('{ ch: "", eu: "" }', JSON.stringify(roots)));
put(".nojekyll", "");
put("CNAME", "localweatherview.neilgordon.me");
put(
  "weather/README.txt",
  "Source: MeteoSwiss. Derived ICON-CH1-EPS control fields for 13 December 2026 00 UTC. https://opendatadocs.meteoswiss.ch/general/terms-of-use",
);
for (const [name, path] of [
  ["zermatt", "web/examples/zermatt"],
  ["grindelwald", ".cache/maps/46.62400_8.04100_208_1"],
]) {
  if (existsSync(path + "/peak.gz")) {
    mkdirSync(root + name, { recursive: true });
    for (const file of ["peak", "alps"])
      copyFileSync(
        path + "/" + file + ".gz",
        root + name + "/" + file + ".bin",
      );
  }
}
const credit = '<a href="https://mapterhorn.com/attribution">© Mapterhorn</a>';
put(
  "index.html",
  text("selector/index.html")
    .replace(
      "</head>",
      '<link rel="stylesheet" href="./saved.css"><script type="module" src="./saved.js"></script></head>',
    )
    .replace("<body>", "<body data-hosted>")
    .replaceAll('="/', '="./')
    .replace("Terrain ©swisstopo and Copernicus GLO-30", "Terrain " + credit)
    .replace(
      /<small>Only the selected[\s\S]*?<\/small>/,
      "<small>Archived forecast for 13 December 2026, 06:00–20:00 CET. The browser loads nearby tiles for the selected hour. Requires WebGPU.</small>",
    ),
);
put(
  "view.html",
  text("web/index.html")
    .replace("initial-scale=1", "initial-scale=1,viewport-fit=cover")
    .replace(
      "</head>",
      '<link rel="stylesheet" href="./saved.css"><link rel="stylesheet" href="./shell.css"></head>',
    )
    .replace(
      "<header>",
      '<a href="./" id="back">← Choose location and hour</a><a href="./about.html">About &amp; credits</a><header>',
    )
    .replace(
      "https://localweatherview.neilgordon.me/about.html",
      "./about.html",
    )
    .replace("Zermatt village", "Camera")
    .replaceAll("Zermatt", "Selected location")
    .replaceAll("Matterhorn", "Initial view")
    .replace("1,609 m", '<span id="eye"></span>')
    .replace("nearest village", "nearest model")
    .replace("eleven forecast hours", "forecast")
    .replace(
      /Snow shading uses hourly snow cover.[\s\S]*?Initial view\./,
      "Snow shading uses model snow cover, elevation and slope. Terrain detail varies by region.",
    )
    .replace(
      /<a href="https:\/\/www.swisstopo[\s\S]*?all rights reserved\. ·/,
      credit +
        " · " +
        text("web/index.html").match(
          /<a href="https:\/\/www.swisstopo[\s\S]*?all rights reserved\. ·/,
        )[0],
    )
    .replace(
      /<script src="examples[\s\S]*?<\/body>/,
      () =>
        '<script type="module">' + text("pages/boot.js") + "</script></body>",
    ),
);

// GitHub Pages caches each URL independently. Change every code URL together
// when the HTML, shader, worker or one of the modules changes. Keep the large
// immutable weather, terrain and imagery files at their original URLs.
const entryPoints = ["index.html", "view.html", "about.html"];
for (const file of entryPoints) {
  put(
    file,
    text(root + file)
      // Keep the layout with its HTML even when the CDN misses a stylesheet.
      .replace(
        /<link rel="stylesheet" href="\.\/([\w-]+\.css)">/g,
        (_, name) =>
          "<style>" +
          text(root + name)
            .replaceAll("\r\n", "\n")
            .replace(/[ \t]+$/gm, "") +
          "</style>",
      )
      .replace(
        /<link rel="icon" href="data:,"\s*\/?>/,
        '<link rel="icon" href="./favicon.ico" sizes="16x16 32x32 48x48">' +
          '<link rel="icon" href="./favicon.svg" type="image/svg+xml" sizes="any">' +
          '<link rel="apple-touch-icon" href="./apple-touch-icon.png">',
      ),
  );
}
const code = [
  "fields.js", "study.js",
  "icon.js",
  "nz.js",
  "shell.js",
  "pilot.js",
  "landmarks.js",
  "shell.css",
  "display.js",
  "saved.js",
  "saved.css",
  "selector.js",
  "style.css",
  "view.js",
  "app.js",
  "time.mjs",
  "view.mjs",
  "forecast-worker.js",
  "wrf.js",
  "weather.js",
  "terrain.js",
  "paris.js",
  "buildings.js", "global.js", "zones.js",
  "ray.wgsl",
  "meteogram.js",
  "movie.js",
  "mp4-muxer.mjs",
  "aerial.js",
  "border.js",
  "orthoborders.js",
];
const files = [...entryPoints, ...code];
const hash = createHash("sha256");
for (const name of [...files, "weather/manifest.json"])
  hash
    .update(name)
    .update("\0")
    .update(text(root + name))
    .update("\0");
const release = hash.digest("hex").slice(0, 12);
for (const name of files) {
  const source = text(root + name);
  const updated = source
    .replaceAll(
      '"weather/manifest.json"',
      '"weather/manifest.json?v=' + release + '"',
    )
    .replace(
      /(["'])(\.\/)?([\w-]+\.(?:js|mjs|wgsl|css))\1/g,
      (match, quote, prefix, file) =>
        code.includes(file)
          ? quote + (prefix || "") + file + "?v=" + release + quote
          : match,
    );
  if (source !== updated) put(name, updated);
}
console.log("Viewer version", release);
