// Verify that stepping changes only the weather, with no navigation or terrain upload.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-gpu"],
  });
  try {
    const page = await browser.newPage({
      reducedMotion: "reduce",
      viewport: { width: 1200, height: 900 },
    });
    const errors = [],
      requests = [];
    page.on("pageerror", (e) => {
      console.log(e);
      errors.push(e.message);
    });
    page.on("request", (r) => {
      // Chrome may revalidate the tab icon after a history change.
      const path = new URL(r.url()).pathname;
      if (!/\/favicon\.(svg|ico)$/.test(path)) requests.push(path);
    });
    await page.addInitScript(() => {
      const create = GPUDevice.prototype.createTexture;
      window.largeTextures = 0;
      GPUDevice.prototype.createTexture = function (opts) {
        if (opts.size[0] >= 1024 && opts.size[2] === 1) window.largeTextures++;
        return create.call(this, opts);
      };
    });
    const base = process.argv[2] || "http://127.0.0.1:18749/site/";
    const local = base.includes("/v/");
    await page.goto(
      local
        ? base
        : base +
            "view.html?lat=46.624&lon=8.041&axis=208&step=16&name=Grindelwald&fine=1",
    );
    await page.waitForFunction(
      () =>
        document.querySelector("#msg").textContent === "" &&
        !document.querySelector("#prev").disabled,
    );
    if (!local || (await page.locator("#trial").isVisible()))
      await page.waitForFunction(() =>
        document
          .querySelector("#photoNote")
          .textContent.includes("Buildings and trees"),
      );
    const canvas = await page.locator("#view").elementHandle();
    assert.equal(
      await page.evaluate(() => window.largeTextures),
      local ? 2 : 3,
    );
    const initial = await page.locator("#clock").innerText();
    if (!local) {
      await page.click("#gear");
      await page.click("#camera summary");
    }
    await page.fill("#az", "239");
    await page.fill("#zoom", "47");
    if (!local) await page.click("#weather>summary");
    await page.click("#fall");
    if (!local) await page.click("#dismiss");
    await page.waitForTimeout(350);
    await page.addStyleTag({ content: ".hud{visibility:hidden}" });
    const image = () =>
      page
        .locator("#view")
        .screenshot({
          style: "#top,#bottom,#notice{visibility:hidden!important}",
        });
    const before = await image();
    async function change(id, expected) {
      requests.length = 0;
      const start = Date.now();
      await page.click(id);
      await page.waitForFunction(
        (t) => document.querySelector("#clock").innerText === t,
        expected,
        { timeout: 60000 },
      );
      console.log(expected, Date.now() - start, "ms", requests);
      assert.ok(
        await canvas.evaluate((c) => c === document.querySelector("#view")),
      );
      assert.equal(
        await page.evaluate(() => window.largeTextures),
        local ? 2 : 3,
      );
      assert.equal(await page.locator("#zoom").inputValue(), "47");
      assert.equal(await page.locator("#az").inputValue(), "239");
      assert.equal(
        await page.locator("#fall").innerText(),
        "Show falling snow",
      );
    }
    const hour = parseInt(initial);
    await change("#prev", String(hour - 1).padStart(2, "0") + initial.slice(2));
    assert.ok(requests.length > 0);
    if (!local) assert.ok(requests.every((s) => s.includes("/weather/15/")));
    else
      assert.ok(
        requests.every((s) =>
          /^\/(runs|build|status\/.*|v\/[^/]+\/(frame.json|h0.gz))$/.test(s),
        ),
      );
    await page.waitForTimeout(320);
    assert.ok(!before.equals(await image()));
    await change("#next", initial);
    assert.equal(requests.length, 0);
    await page.waitForTimeout(320);
    assert.ok(before.equals(await image()));
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})();
