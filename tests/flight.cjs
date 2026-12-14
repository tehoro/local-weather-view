// Run with playwright-core and Chrome. Pass "live" to exercise the public site.
const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict"),
  fs = require("node:fs");
(async () => {
  const browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-gpu"],
  });
  try {
    const p = await browser.newPage({
      viewport: { width: 1280, height: 780 },
      hasTouch: true,
      reducedMotion: "reduce",
    });
    const base = "https://localweatherview.neilgordon.me/";
    if (process.argv[2] !== "live")
      await p.route(base + "**", (route) => {
        const file = "dist/site" + new URL(route.request().url()).pathname;
        return fs.existsSync(file)
          ? route.fulfill({ path: file })
          : route.continue();
      });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.addInitScript(
      () =>
        (navigator.clipboard.writeText = async (url) => (window.link = url)),
    );
    const go = async (url) => {
      await p.goto(url, { waitUntil: "domcontentloaded" });
      await p
        .waitForFunction(
          () =>
            document.querySelector("#play")?.disabled === false &&
            !document.querySelector("#msg").textContent,
          null,
          { timeout: 60000 },
        )
        .catch(async (e) => {
          console.log(errors, await p.innerText("#msg"));
          throw e;
        });
    };
    const state = async () =>
      new URL(
        await p.evaluate(async () => {
          document.getElementById("share").click();
          return window.link;
        }),
      ).searchParams;
    const drag = async () => {
      await p.mouse.move(640, 360);
      await p.mouse.down();
      await p.mouse.move(790, 450, { steps: 6 });
      await p.mouse.up();
    };
    const pressed = () => p.getAttribute("#fly", "aria-pressed");
    await go(
      base +
        (process.argv[3] ||
          "view.html?lat=46.624&lon=8.041&axis=208&step=16&name=Grindelwald&fine=1"),
    );
    await p.click("#gear");
    if (!(await p.isVisible("#height"))) await p.click("#camera summary");
    await p.locator("#height").press("End");
    await p.locator("#height").press("End");
    assert.equal(await p.inputValue("#height"), "2000");
    await p.click("#dismiss");
    await p.evaluate(() => document.activeElement.blur());
    const start = await state();
    await p.keyboard.down("Space");
    assert.equal(await pressed(), "true");
    await drag();
    await p.mouse.wheel(0, -100);
    await p.waitForTimeout(450);
    let s = await state();
    console.log("desktop", s.toString());
    assert(+s.get("flyX") > 0 && +s.get("flyY") > 0 && +s.get("height") > 2000);
    for (const key of ["bearing", "pitch", "fov"])
      assert.equal(s.get(key), start.get(key));
    await p.keyboard.up("Space");
    assert.equal(await pressed(), "false");
    await go(base + "view.html?" + s);
    assert.equal((await state()).get("flyX"), s.get("flyX"));
    assert.equal((await state()).get("height"), s.get("height"));
    await p.keyboard.press("r");
    assert.equal(+(await state()).get("flyX"), 0);
    await p.setViewportSize({ width: 390, height: 844 });
    await p.tap("#fly");
    assert.equal(await pressed(), "true");
    const c = await p.context().newCDPSession(p);
    const touch = (type, ...points) =>
      c.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: points.map(([x, y], id) => ({ x, y, id })),
      });
    await touch("touchStart", [190, 440]);
    await touch("touchMove", [120, 520]);
    await touch("touchEnd");
    await touch("touchStart", [140, 430], [250, 430]);
    await touch("touchMove", [80, 430], [310, 430]);
    await touch("touchEnd");
    await p.waitForTimeout(450);
    s = await state();
    if (process.env.FLIGHT_PREVIEW)
      await p.screenshot({ path: process.env.FLIGHT_PREVIEW });
    console.log("touch", s.toString());
    assert(+s.get("flyX") > 0 && +s.get("flyY") < 0 && +s.get("height") > 4);
    assert.equal(s.get("fov"), start.get("fov"));
    await p.tap("#fly");
    assert.equal(await pressed(), "false");
    await p.mouse.move(170, 300);
    await p.mouse.wheel(0, -90);
    await p.waitForTimeout(300);
    assert(+(await state()).get("fov") < +s.get("fov"));
    assert.deepEqual(errors, []);
    assert.equal(await p.innerText("#msg"), "");
    console.log("OK");
  } finally {
    await browser.close();
  }
})();
