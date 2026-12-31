import {shader} from "./shaders.mjs";
// Generate a single offline file from the same viewer and data as the static site.
import { readFileSync as read, writeFileSync, mkdirSync } from "node:fs";
import { scene as archive } from "../web/view.mjs";
const text = (name) => read("web/" + name, "utf8");
const input = process.argv[2];
const scene = input ? JSON.parse(read(input + "/scene.json", "utf8")) : archive;
const root = "web/examples/zermatt/";
const bundle = { scene, shader: shader("ray.wgsl") };
for (const id of [
  "peak",
  "alps",
  "noise",
  ...scene.times.map((_, i) => "h" + i),
]) {
  bundle[id] = read(
    (!input || id === "noise"
      ? root
      : id.startsWith("h")
        ? input + "/"
        : ".cache/terrain/") +
      id +
      ".gz",
  ).toString("base64");
}
let header = text("index.html").split("<script")[0];
if (input) {
  const dates = scene.times.map((t) =>
    new Date(t).toLocaleDateString("en-GB", {
      timeZone: scene.zone,
      dateStyle: "medium",
    }),
  );
  const run = scene.run.slice(0, 10) + " " + scene.run.slice(11, 13) + " UTC";
  header = header
    .replaceAll("Zermatt", scene.place)
    .replaceAll("Matterhorn", scene.target)
    .replace("1,609 m", scene.eye + " m")
    .replace(
      "00 UTC forecast · Sunday 13 December 2026",
      run + " run · " + [...new Set(dates)].join(" – "),
    )
    .replace("13 Dec 2026 00 UTC", run)
    .replace("eleven forecast hours", "forecast data");
}
const js = [
  read((input ? input + "/" : root) + "data.js", "utf8"),
  "const bundle=" + JSON.stringify(bundle) + ";",
  text("moon-data.mjs").replace("export { lunarAstro };", "").replace(/^export /gm, ""),
  text("moon.mjs").replace(/^import .*;/gm, "").replace(/^export /gm, ""),
  "const historicName=(()=>{"+text("iana.mjs").replace(/^export /gm,"")+"\nreturn historicName})();",
  text("time.mjs").replace(/^import .*;/gm,"").replace(/^export /gm, ""),
  text("view.mjs").replace(/^export /gm, ""),
  text("meteogram.js").replace(/^export /gm, ""),
  text("precipitation.mjs").replace(/^export /gm, ""),
  text("recovery.mjs").replace(/^export /gm, ""),
  "const solarCrossings = ((A)=>{"+text("sky-day.mjs").replace(/^import .*;/gm, "").replace(/^export /gm, "")+"\nreturn solarCrossings})(lunarAstro);",
  text("timeline.mjs").replace(/^import .*;/gm, "").replace(/^export /gm, ""),
  text("adaptive.mjs").replace(/^export /gm, ""),
  "const {midnight,display,prepareFireworks}=(()=>{"+text("fireworks.mjs").replace(/^export /gm,"")+"\nreturn {midnight,display,prepareFireworks}})();",
  text("app.js").replace(/^import [^;]+;/gm, ""),
].join("\n");
if (/\bimport\s|<\/script/i.test(js))
  throw Error("Check offline script dependencies");
mkdirSync("dist", { recursive: true });
writeFileSync(
  "dist/local-weather-view-" + scene.id + ".html",
  header +
    "<!--\n" +
    read("LICENSE", "utf8") +
    "-->\n" +
    '<script type="module">' +
    js +
    "</script></body></html>",
);
