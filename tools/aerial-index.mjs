// Generate the optional world overview using metadata only. At close zoom
// the map also reads current local coverage directly from the viewer service.
import { readFileSync, writeFileSync } from "node:fs";
import { photograph } from "../worker/oam.mjs";

const boxes = new Set(),
  ids = new Set();
let total;
for (let page = 1; ; page++) {
  const data = process.argv[2]
    ? JSON.parse(readFileSync(process.argv[2] + "/" + page + ".json"))
    : await fetch(
        "https://api.openaerialmap.org/meta?limit=1000&page=" + page,
      ).then((r) => r.json());
  const { meta, results } = data;
  if (meta.license !== "CC-BY 4.0" || !results.length)
    throw Error("Unexpected catalogue page " + page);
  total ??= meta.found;
  for (const row of results) {
    ids.add(row._id);
    const flight = photograph(row);
    if (!flight) continue;
    boxes.add(
      flight
        .slice(0, 4)
        .map((v) => Math.round(v * 1e5))
        .join(","),
    );
  }
  if (page * 1000 >= total) break;
}
if (ids.size < total * 0.98) throw Error("Incomplete catalogue");
console.log(ids.size, "records,", boxes.size, "distinct eligible extents");
writeFileSync(
  "selector/aerial-index.js",
  "// Derived Open Imagery Network survey bounds via OpenAerialMap, CC BY 4.0. Units 1e-5 degrees.\n" +
    "export default [" +
    [...boxes].sort().join(",") +
    "];\n",
);
