// Pass "live" to check the published selector and a legacy hourly link.
const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict"),
  fs = require("node:fs");
(async () => {
  const b = await chromium.launch({
    channel: "chrome",
    args: ["--enable-gpu"],
  });
  try {
    const p = await b.newPage();
    const base = "https://localweatherview.neilgordon.me/";
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    if (process.argv[2] !== "live") {
      await p.route(base + "**", (r) => {
        let path = "dist/site" + new URL(r.request().url()).pathname;
        return fs.existsSync(path) ? r.fulfill({ path }) : r.continue();
      });
      const root = "https://tehoro.github.io/local-weather-view-nz/";
      await p.route(root + "**", (r) =>
        r.fulfill({
          path:
            process.env.WRF_SITE +
            "/" +
            r.request().url().slice(root.length).split("?")[0],
          headers: { "access-control-allow-origin": "*" },
        }),
      );
    }
    await p.goto(base + "index.html?nz=5", { waitUntil: "domcontentloaded" });
    await p.waitForSelector("#go:enabled");
    const options = await p.locator("#step option").allTextContents();
    console.log(options.length, options.slice(0, 4), options.at(-1));
    assert(options.length >= 91 && options.length <= 163);
    assert.match(options[1], /:20/);
    assert.match(options[2], /:40/);
    await p.goto(
      base +
        "view.html?nz=5&lat=-43.595&lon=170.142&axis=42&step=11&name=Aoraki&photo=0",
      { waitUntil: "domcontentloaded" },
    );
    await p.waitForSelector("#fly:enabled", { timeout: 60000 });
    assert.equal(new URL(p.url()).searchParams.get("step"), "33");
    assert.match(await p.innerText("#next"), /20/);
    for (let step = 34; step <= 36; step++) {
      await p.click("#next");
      await p.waitForFunction(
        (i) => Number(new URL(location.href).searchParams.get("step")) === i,
        step,
      );
      console.log(step, await p.innerText("#readings"));
    }
    assert.deepEqual(errors, []);
  } finally {
    await b.close();
  }
})();
