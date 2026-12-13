// Generate a single offline file from the same viewer and data as the static site.
import { readFileSync as read, writeFileSync, mkdirSync } from "node:fs";
import { scene } from "../web/view.mjs";
const text = (name) => read("web/" + name, "utf8");
const root = "examples/zermatt/";
const bundle = { shader: text("ray.wgsl") };
for (const id of [
  "peak",
  "alps",
  "noise",
  ...scene.times.map((_, i) => "h" + i),
]) {
  bundle[id] = read("web/" + root + id + ".gz").toString("base64");
}
const header = text("index.html").split("<script")[0];
const js = [
  text(root + "data.js"),
  "const bundle=" + JSON.stringify(bundle) + ";",
  text("view.mjs").replace(/^export /gm, ""),
  text("app.js").replace(/^import [^;]+;/m, ""),
].join("\n");
if (/\bimport\s|<\/script/i.test(js))
  throw Error("Check offline script dependencies");
mkdirSync("dist", { recursive: true });
writeFileSync(
  "dist/local-weather-view-zermatt.html",
  header +
    "<!--\n" +
    read("LICENSE", "utf8") +
    "-->\n" +
    '<script type="module">' +
    js +
    "</script></body></html>",
);
