// Chrome integration test. Use "live" for Pages, otherwise route app files to dist/site.
const { chromium } = require("playwright-core"),
  fs = require("node:fs"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-gpu"],
  });
  try {
    const p = await browser.newPage({
      viewport: { width: 1190, height: 815 },
      hasTouch: true,
      reducedMotion: "reduce",
    });
    const base = "https://localweatherview.neilgordon.me/";
    if (process.argv[2] !== "live")
      await p.route(base + "**", (r) => {
        const path = "dist/site" + new URL(r.request().url()).pathname;
        return fs.existsSync(path) ? r.fulfill({ path }) : r.continue();
      });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    const counts = { terrain: 0, photo: 0 };
    p.on("response", (r) => {
      if (r.ok() && /tiles.mapterhorn.com\/15\//.test(r.url()))
        counts.terrain++;
      if (
        r.ok() &&
        /wmts.geo.admin.ch|lwv-linz.neilgordon.workers.dev/.test(r.url())
      )
        counts.photo++;
    });
    await p.addInitScript(() => {
      window.patches = 0;
      window.layers = 0;
      navigator.clipboard.writeText = async (s) => (window.link = s);
      const q = GPUQueue.prototype,
        write = q.writeTexture,
        copy = q.copyExternalImageToTexture;
      q.writeTexture = function (target, ...args) {
        if (target.texture.label === "Flight terrain") window.patches++;
        return write.call(this, target, ...args);
      };
      q.copyExternalImageToTexture = function (src, dest, ...args) {
        if (dest.texture.label === "Aerial imagery" && !dest.mipLevel)
          window.layers++;
        return copy.call(this, src, dest, ...args);
      };
    });
    const nz = process.argv[3] === "nz";
    const place = nz
      ? "nz=1&lat=-40.76&lon=175.15&axis=95&step=11&name=Otaki"
      : "lat=46.624&lon=8.041&axis=208&step=6&minute=49&name=Grindelwald";
    await p.goto(base + "view.html?" + place + "&height=20000&pitch=-45.6", {
      waitUntil: "domcontentloaded",
    });
    const wait = (fn) =>
      p.waitForFunction(fn, null, { timeout: 55000 }).catch(async (e) => {
        console.log(
          errors,
          counts,
          await p.innerText("#msg"),
          await p.innerText("#photoNote"),
          await p.evaluate(() => [
            patches,
            layers,
            document.getElementById("notice").value,
          ]),
        );
        throw e;
      });
    await wait(
      () => !document.querySelector("#play").disabled && window.layers >= 3,
    );
    console.log("start", await p.innerText("#clock"), { ...counts });
    const before = { ...counts };
    await p.mouse.move(610, 400);
    await p.keyboard.down("Space");
    await p.mouse.wheel(0, 34);
    await p.waitForTimeout(120);
    await p.keyboard.up("Space");
    await wait(() => window.patches > 0 && window.layers > 3);
    const link = await p.evaluate(() => {
      document.getElementById("share").click();
      return window.link;
    });
    console.log("flight", link, { ...counts }, await p.innerText("#eye"));
    assert(+new URL(link).searchParams.get("flyX") < -1000);
    assert(counts.terrain > before.terrain && counts.photo > before.photo);
    const rect = await p.locator("#progress").boundingBox();
    const c = await p.context().newCDPSession(p);
    const touch = (type, frac) =>
      c.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: frac
          ? [{ x: rect.x + rect.width * frac, y: rect.y + rect.height / 2 }]
          : [],
      });
    const start = await p.innerText("#clock");
    await touch("touchStart", 0.13);
    await p.evaluate(() => {
      const message =
        "TypeError: undefined is not an object (evaluating 'this.pageConfig.config.disabledUntilTimestamp')";
      dispatchEvent(
        new ErrorEvent("error", {
          message,
          filename: "safari-web-extension://test/content.js",
        }),
      );
      dispatchEvent(
        new PromiseRejectionEvent("unhandledrejection", {
          reason: message,
          promise: Promise.resolve(),
        }),
      );
    });
    for (let i = 14; i <= 23; i++) await touch("touchMove", i / 100);
    await touch("touchEnd");
    await p.waitForTimeout(1300);
    await wait(() => !document.querySelector("#play").disabled);
    assert.notEqual(await p.innerText("#clock"), start);
    assert.equal(await p.innerText("#msg"), "");
    assert.deepEqual(errors, []);
    console.log(
      "scrub",
      await p.innerText("#clock"),
      await p.evaluate(() => [patches, layers]),
    );
    await wait(() =>
      document
        .querySelector("#photoNote")
        .textContent.includes("Simulated lighting"),
    );
    const outbound = { ...counts };
    const layerCount = await p.evaluate(() => window.layers);
    await p.evaluate(() => document.activeElement.blur());
    await p.keyboard.press("r");
    await p.waitForFunction((n) => window.layers >= n + 1, layerCount);
    assert.deepEqual(counts, outbound);
    assert.equal(await p.innerText("#msg"), "");
    console.log("return", counts);
  } finally {
    await browser.close();
  }
})();
