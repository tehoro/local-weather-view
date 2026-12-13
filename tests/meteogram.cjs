const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({
    channel: "chrome",
    args: ["--enable-gpu"],
  });
  try {
    const page = await b.newPage({
      reducedMotion: "reduce",
      viewport: { width: 1280, height: 960 },
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const base = process.argv[2] || "http://127.0.0.1:18749/";
    const local = base.includes("/v/");
    await page.goto(
      local
        ? base
        : base +
            "view.html?lat=46.624&lon=8.041&axis=208&step=16&name=Grindelwald&fine=1",
    );
    await page.waitForSelector("#play:enabled", { timeout: 60000 });
    await page.waitForFunction(
      () => document.querySelectorAll(".metCols em").length === 15,
    );
    if (!local) await page.click("#graph");
    const col = page.locator(".metCols div").nth(local ? 15 : 11);
    console.log("17:00", await col.innerText());
    assert.match(await col.innerText(), /1\.7\s+0\.4$/);
    if (!local) {
      assert.match(
        await page.innerText("#metReadout"),
        /Rain 1\.7 · Snow 0\.4 mm\/h/,
      );
    }
    await page.locator("#met").screenshot({ path: "dist/meteogram.png" });
    const plot = page.locator("#metPlot");
    if (!local) {
      const rect = await plot.boundingBox();
      const x = (i) => rect.x + (rect.width * (i + 0.5)) / 15;
      await page.mouse.move(x(11), rect.y + 52);
      await page.mouse.down();
      await page.mouse.move(x(6), rect.y + 52, { steps: 10 });
      await page.mouse.up();
      await page.waitForFunction(
        () => document.querySelector("#clock").textContent === "12:00 CET",
      );
      await plot.press("ArrowRight");
      await page.waitForFunction(
        () => document.querySelector("#clock").textContent === "13:00 CET",
      );
      await page.click("#play");
      await page.waitForFunction(() =>
        document
          .querySelector("#playNote")
          .textContent.includes("Interpolated"),
      );
      await plot.press("Home");
      await page.waitForFunction(
        () => document.querySelector("#clock").textContent === "06:00 CET",
      );
      assert.match(await page.innerText("#play"), /Play/);
      console.log("Verified drag, keyboard and playback interruption");
    }
    assert.deepEqual(errors, []);
  } finally {
    await b.close();
  }
})();
