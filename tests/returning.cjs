// Simulate a browser retaining the scripts and shader from before playback.
const { chromium } = require("playwright-core");
const { execFileSync } = require("node:child_process");
const assert = require("node:assert/strict");
(async () => {
  const base = process.argv[2] || "http://127.0.0.1:18749/";
  const b = await chromium.launch({
    channel: "chrome",
    args: ["--enable-gpu"],
  });
  try {
    const p = await b.newPage({ viewport: { width: 1510, height: 1040 } });
    const old = [],
      errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.context().route("**/*", async (route) => {
      const url = new URL(route.request().url());
      const name = url.pathname.split("/").pop();
      if (
        url.href.startsWith(base) &&
        !url.search &&
        [
          "view.js",
          "app.js",
          "ray.wgsl",
          "weather.js",
          "view.mjs",
          "aerial.js",
          "border.js",
          "terrain.js",
        ].includes(name)
      ) {
        old.push(name);
        return route.fulfill({
          contentType: name.endsWith("wgsl") ? "text/plain" : "text/javascript",
          body: execFileSync("git", [
            "-C",
            "dist/site",
            "show",
            "d6aab58:" + name,
          ]),
        });
      }
      return route.continue();
    });
    await p.goto(
      base +
        "view.html?lat=46.624&lon=8.041&axis=208&step=7&name=Grindelwald&fine=1&height=260&bearing=278&pitch=-4&fov=68" +
        (process.argv[3] ? "&v=" + process.argv[3] : ""),
    );
    await p.waitForFunction(
      () => document.getElementById("msg")?.textContent === "",
      null,
      { timeout: 60000 },
    );
    const play = p.locator("#play");
    console.log({
      old,
      disabled: await play.isDisabled(),
      columns: await p.locator(".metCols div").count(),
      clock: await p.innerText("#clock"),
      errors,
    });
    assert.equal(await play.isEnabled(), true);
    await p.waitForFunction(
      () => document.querySelectorAll(".metCols em").length === 15,
    );
    await p.click("#graph");
    await p.locator("#met").screenshot({ path: "dist/return-chart.png" });
    await play.click();
    await p.waitForFunction(
      () => document.getElementById("clock").textContent.startsWith("09:"),
      null,
      { timeout: 45000 },
    );
    console.log(
      "Reached",
      await p.innerText("#clock"),
      await p.innerText("#metReadout"),
    );
    assert.deepEqual(old, []);
    assert.deepEqual(errors, []);
  } finally {
    await b.close();
  }
})();
