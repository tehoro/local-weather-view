const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
(async () => {
  const b = await chromium.launch({
    channel: "chrome",
    args: ["--enable-gpu"],
  });
  try {
    const site = process.argv[2] || "http://127.0.0.1:18749/";
    const offline = site === "offline";
    const first = offline ? 8 : 6;
    const time = (h) => String(h).padStart(2, "0") + ":00 CET";
    const last = time(offline ? 18 : 20);
    const page = await b.newPage({
      reducedMotion: "reduce",
      offline,
      viewport: { width: 1280, height: 940 },
    });
    const errors = [],
      requests = [];
    page.on("pageerror", (e) => {
      console.log(String(e));
      errors.push(String(e));
    });
    page.on("console", (m) => {
      if (m.type() === "error") console.log(m.text().slice(0, 240));
    });
    page.on("request", (r) => requests.push(r.url()));
    await page.goto(
      offline
        ? pathToFileURL("dist/local-weather-view-zermatt.html").href
        : site +
            "view.html?lat=46.624&lon=8.041&axis=208&step=16&name=Grindelwald&fine=1&height=260&bearing=278&pitch=-4&fov=68",
    );
    const clock = () => page.innerText("#clock");
    const wait = async (text) =>
      page.waitForFunction(
        (t) => document.querySelector("#clock").textContent === t,
        text,
        { timeout: 90000 },
      );
    await page.waitForSelector("#play:enabled", { timeout: 90000 });
    if (offline) await page.click("#hours button:nth-child(10)");
    else
      await page.waitForFunction(() =>
        document.querySelector("#photoNote").textContent.includes("Buildings"),
      );
    assert.equal(await clock(), "17:00 CET");
    assert.equal(await page.inputValue("#speed"), "3");
    await page.addStyleTag({ content: ".hud{visibility:hidden}" });
    const shot = async () => {
      await page.waitForTimeout(450);
      return page
        .locator("#view")
        .screenshot({
          style: "#top,#bottom,#notice{visibility:hidden!important}",
        });
    };
    const before = await shot();
    requests.length = 0;
    await page.click("#play");
    await page.waitForFunction(
      () => document.querySelector("#clock").textContent.startsWith("17:2"),
      null,
      { timeout: 60000 },
    );
    await page.click("#play");
    const paused = await clock();
    assert.match(await page.innerText("#play"), /Resume/);
    const middle = await shot();
    assert.ok(!middle.equals(before));
    assert.equal(paused, await clock());
    assert.match(await page.innerText("#playNote"), /Interpolated/);
    await page.screenshot({ path: "dist/playback.jpg" });
    console.log("Paused", paused, await page.innerText("#playNote"));
    await page.click("#play");
    await wait(last);
    const end = await shot();
    assert.ok(!end.equals(middle));
    assert.match(await page.innerText("#play"), /Replay/);
    if (offline) await page.click("#prev");
    else {
      await page.click("#gear");
      await page.click("#weather>summary");
      await page.selectOption('select[aria-label="Forecast hour"]', "16");
      await page.click("#dismiss");
    }
    await wait("17:00 CET");
    assert.ok(before.equals(await shot()));
    if (offline) await page.click("#next");
    else {
      await page.click("#gear");
      await page.selectOption('select[aria-label="Forecast hour"]', "19");
      await page.click("#dismiss");
    }
    await wait(last);
    assert.ok(end.equals(await shot()));
    assert.ok(
      !requests.some((url) => /swissimage|terrain|alps|peak/.test(url)),
    );
    if (!offline) await page.click("#gear");
    await page.click("#playback summary");
    await page.selectOption("#speed", "1");
    if (!offline) await page.click("#dismiss");
    await page.click("#play");
    await wait(time(first));
    const start = Date.now();
    await wait(last);
    console.log(
      "Full playback in",
      Date.now() - start,
      "ms",
      await page.innerText("#rate"),
    );
    if (!offline) await page.click("#gear");
    await page.uncheck("#smooth");
    if (!offline) await page.click("#dismiss");
    await page.click("#play");
    await wait(time(first));
    await page.waitForTimeout(420);
    assert.equal(await clock(), time(first));
    await wait(time(first + 1));
    await page.click("#next");
    await wait(time(first + 2));
    assert.match(await page.innerText("#play"), /Play/);
    await page.waitForTimeout(1100);
    assert.equal(await clock(), time(first + 2));
    await page.setViewportSize({ width: 390, height: 850 });
    await page.waitForTimeout(300);
    await page.screenshot({ path: "dist/playback-phone.jpg" });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
    assert.deepEqual(errors, []);
    console.log("Verified hourly mode, manual interrupt and mobile layout");
  } finally {
    await b.close();
  }
})();
