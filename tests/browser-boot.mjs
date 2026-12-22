// Exercise the generated viewer in Chrome without external services or a GPU.
import {chromium} from "playwright-core";
import assert from "node:assert/strict";
import {resolve, sep} from "node:path";
import {existsSync} from "node:fs";

const root = resolve(process.env.LWV_SITE_DIR || "dist/site");
const browser = await chromium.launch({channel:"chrome", args:["--disable-gpu"]});
try {
  const tab = await browser.newPage({hasTouch:true, viewport:{width:390,height:844}});
  const origin = "https://viewer.test/";
  let attempts = 0, version;
  const errors = [];
  tab.on("pageerror", e => errors.push(e.message));
  await tab.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin + "/" !== origin) return route.abort();
    if (url.pathname === "/view.js") {
      version = url.searchParams.get("v");
      if (++attempts === 1) return route.fulfill({status:503});
      return route.fulfill({contentType:"text/javascript",
        body:'document.querySelector("#msg").textContent="Ready for test";'});
    }
    const file = resolve(root, url.pathname.slice(1));
    if (!file.startsWith(root + sep) || !existsSync(file)) return route.abort();
    return route.fulfill({path:file});
  });
  await tab.goto(origin + "view.html?step=7&bearing=145");
  await tab.getByRole("button", {name:"Retry this view"}).tap({timeout:5000});
  await tab.getByText("Ready for test", {exact:true}).waitFor({state:"attached",timeout:5000});
  assert.equal(attempts,2);
  assert.match(version,/^[0-9a-f]{12}$/);
  assert.equal(new URL(tab.url()).search,"?step=7&bearing=145");
  await tab.evaluate(async version => {
    const load = name => import("./" + name + "?v=" + version);
    const [night, lights, terrain] = await Promise.all(
      ["night-sky.mjs","night-lights.mjs","stationary-terrain.mjs"].map(load));
    await Promise.all(["adaptive.mjs","precipitation.mjs","recovery.mjs","buildings.js","optics.mjs"].map(load));
    for (const kind of ["ray","woods-ray","storm","woods-storm"]) {
      const shader = await (await fetch("./" + kind + ".wgsl?v=" + version)).text();
      terrain.terrainSource(lights.composeSky(shader, night.withStars));
    }
  }, version);
  assert.deepEqual(errors,[]);
  console.log("PASS viewer retry, retained URL, modules and four shader variants");
} finally {
  await browser.close();
}
