const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({
    channel: "chrome",
    args: ["--enable-gpu"],
  });
  try {
    const page = await b.newPage({
      viewport: { width: 1280, height: 960 },
      reducedMotion: "reduce",
      permissions: ["clipboard-read", "clipboard-write"],
    });
    const errors = [],
      requests = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => {
      if (r.url().includes("swissimage-")) requests.push(r.url());
    });
    const base = process.argv[2] || "http://127.0.0.1:18749/";
    const local = base.includes("/v/");
    const url = local
      ? base
      : base +
        "view.html?lat=46.624&lon=8.041&axis=208&step=8&name=Grindelwald&fine=1";
    async function ready() {
      await page.waitForFunction(
        () =>
          document
            .querySelector("#photoNote")
            ?.textContent.includes("Buildings and trees"),
        null,
        { timeout: 45000 },
      );
      assert.equal(await page.locator("#msg").textContent(), "");
    }
    await page.goto(url);
    await ready();
    assert.equal(requests.length, 3);
    async function openCamera() {
      if (!local) {
        await page.click("#gear");
        if (!(await page.isVisible("#height")))
          await page.click("#camera summary");
      }
    }
    await openCamera();
    await page.locator("#height").press("End");
    assert.equal(await page.locator("#height").inputValue(), "1000");
    assert.equal(await page.innerText("#heightReadout"), "1000 m");
    await page.click("#villageView");
    assert.equal(await page.locator("#height").inputValue(), "260");
    await page.addStyleTag({ content: ".hud{visibility:hidden}" });
    async function shot(name) {
      if (!local) await page.click("#dismiss");
      await page.waitForTimeout(450);
      const frame = await page
        .locator("#view")
        .screenshot({
          path: "dist/" + name + ".png",
          style: "#top,#bottom,#notice{visibility:hidden!important}",
        });
      await openCamera();
      return frame;
    }
    const valley = await shot("valley");
    await page.uncheck("#photo");
    assert.ok(!valley.equals(await shot("plain")));
    await page.check("#photo");
    assert.ok(valley.equals(await shot("restored")));
    await page.fill("#height", "100");
    assert.ok(!valley.equals(await shot("lower")));
    await page.click("#share");
    const link = await page.evaluate(() => navigator.clipboard.readText());
    console.log("Shared", link);
    const prev = await page.locator("#clock").innerText();
    if (await page.isVisible("#dismiss")) await page.click("#dismiss");
    await page.click("#next");
    await page.waitForFunction(
      (t) => document.querySelector("#clock").innerText !== t,
      prev,
      { timeout: 45000 },
    );
    assert.equal(await page.locator("#height").inputValue(), "100");
    assert.equal(requests.length, 3);
    await page.goto(link);
    await ready();
    assert.equal(await page.locator("#height").inputValue(), "100");
    assert.equal(await page.locator("#az").inputValue(), "278");
    await openCamera();
    await page.click("#summitView");
    assert.equal(await page.locator("#height").inputValue(), "4");
    assert.deepEqual(errors, []);
    console.log(
      "Verified imagery toggle, altitude, cached stepping and shared view",
    );
  } finally {
    await b.close();
  }
})();
