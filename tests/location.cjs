// Exercise the hosted picker with real regional manifests.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const base = process.argv[2] || "http://127.0.0.1:18769/";
    const p = await browser.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
    });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.setDefaultTimeout(15000);
    await p.goto(base, { waitUntil: "domcontentloaded" });
    await p.waitForSelector("#legend button");
    await p.tap("#handle");
    assert.ok(await p.isHidden("#discover"));
    await p.tap("#handle");
    await p.tap('[data-site="0"]');
    const ready = () => p.waitForSelector("#go:enabled");
    await ready();
    const options = () =>
      p
        .locator("#models button")
        .evaluateAll((bs) => bs.map((b) => b.dataset.model));
    assert.deepEqual(await options(), ["ch", "eu", "global"]);
    await p.fill("#bearing", "123");
    const local = () => p.locator("#step option:checked").textContent();
    const time = await local();
    await p.tap('[data-model="eu"]');
    await ready();
    assert.equal(await local(), time);
    assert.equal(await p.inputValue("#bearing"), "123");
    await p.tap("#reset");
    await p.tap('[data-site="5"]');
    await ready();
    assert.deepEqual(await options(), ["cook", "nz", "global"]);
    await p.tap('[data-model="nz"]');
    await ready();
    assert.equal(await p.inputValue("#bearing"), "48");
    await p.fill("#query", "1.29, 103.85");
    await p.press("#query", "Enter");
    await p.waitForSelector("#clearTime");
    assert.ok(await p.isHidden("#choices"));
    console.log("Global", await p.innerText("#clearTime option:checked"));
    await p.tap("#reset");
    await p.tap("#cameraList summary");
    await p.selectOption("#webcam", "gornergrat");
    await ready();
    assert.equal(await p.inputValue("#bearing"), "265.5");
    await p.click("#latest");
    await p.waitForFunction(
      () => document.querySelector("#status").textContent.length > 0,
    );
    console.log("Gornergrat", await p.innerText("#status"));
    await p.click("#go");
    await p.waitForURL("**/view.html?**", { waitUntil: "domcontentloaded" });
    assert.equal(new URL(p.url()).searchParams.get("webcam"), "gornergrat");
    assert.deepEqual(errors, []);
    console.log("Location picker passed");
  } finally {
    await browser.close();
  }
})();
