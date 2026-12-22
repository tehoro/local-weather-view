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
    await p.click("#fly");
    assert(await p.isVisible("#pilot"));
    assert(await p.isVisible("#cruiseSpeed"));
    // A scenery tap should hide the instruments without leaving drone mode.
    for (const visible of [false, true]) {
      await p.touchscreen.tap(220, 250);
      await p.locator("#pilot").waitFor({state: visible ? "visible" : "hidden"});
      assert.equal(await pressed(), "true");
      for (const id of ["top", "bottom", "cruiseSpeed", "navDock"])
        assert.equal(await p.isVisible("#" + id), visible, id);
    }
    assert.equal(await p.locator("#pace,#brake").count(),0);
    const speed = kph => p.locator("#cruiseSpeed").evaluate((slider,kph)=>{
      slider.value=kph;
      slider.dispatchEvent(new Event("input"));
    },kph);
    await p.tap("#cruise");
    assert.equal(await p.inputValue("#cruiseSpeed"), "100");
    await p.locator("#cruiseSpeed").press("End");
    await p.waitForTimeout(600);
    assert.equal(await p.inputValue("#cruiseSpeed"), "2000");
    assert(+(await state()).get("flyX") > 50);
    await p.tap("#cruise");
    assert.equal(await p.getAttribute("#cruise","aria-pressed"),"false");
    assert.equal(await p.innerText("#flightSpeed"), "Hover");
    await p.click("#pilotHome");
    if(await p.isVisible("#layersSwitch")) await p.tap("#layersSwitch");
    const haze = () => p.getAttribute("#hazeSwitch", "aria-pressed");
    assert.equal(await haze(), "true");
    await p.tap("#hazeSwitch");
    assert.equal(await haze(), "false");
    assert.equal((await state()).get("haze"), "0");
    assert.equal(await p.getAttribute("#skySwitch", "aria-pressed"), "true");
    await p.click("#skySwitch");
    assert.equal(await haze(), "false");
    await p.click("#hazeSwitch");
    assert.equal(await haze(), "true");
    assert.equal((await state()).has("haze"), false);
    assert.equal(await p.getAttribute("#skySwitch", "aria-pressed"), "false");
    await p.waitForFunction(() => document.querySelector("#flakes").hidden);
    const hold = async (key, ms = 650) => {
      await p.keyboard.down(key);
      await p.waitForTimeout(ms);
      await p.keyboard.up(key);
      await p.keyboard.press("Space");
    };
    await hold("r");
    assert(+(await state()).get("height") > 30);
    await p.keyboard.press("Home");
    assert.equal(+(await state()).get("height"), 30);
    await speed(360);
    await hold("r", 950);
    const msl = await p.innerText("#msl");
    await speed(10);
    await hold("w");
    assert.equal(await p.innerText("#msl"), msl);
    assert(+(await state()).get("flyX") > 0);
    await speed(72);
    await p.selectOption("#hold", "agl");
    const agl = await p.innerText("#elevation");
    await hold("d");
    assert(+(await state()).get("flyY") < 0);
    assert.equal(await p.innerText("#elevation"), agl);
    await p.keyboard.down("w");
    await p.waitForTimeout(400);
    await p.keyboard.press("c");
    await p.keyboard.up("w");
    assert.equal(await p.getAttribute("#cruise", "aria-pressed"), "true");
    const cruise = await state();
    await p.waitForTimeout(500);
    assert(+(await state()).get("flyX") > +cruise.get("flyX"));
    await p.keyboard.press("Space");
    assert.equal(await p.getAttribute("#cruise", "aria-pressed"), "false");
    await drag();
    const stop = await state();
    await p.keyboard.press("Escape");
    assert.equal(await pressed(), "false");
    await p.waitForTimeout(350);
    assert.equal((await state()).toString(), stop.toString());
    assert.notEqual(stop.get("pitch"), start.get("pitch"));
    await p.keyboard.press("r");
    await p.setViewportSize({ width: 1194, height: 834 });
    await p.tap("#fly");
    assert.equal(await pressed(), "true");
    const c = await p.context().newCDPSession(p);
    const touch = (type, ...points) =>
      c.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: points.map(([x, y], id) => ({ x, y, id })),
      });
    async function stick(id, x, y) {
      const r = await p.locator("#" + id + "Stick").boundingBox();
      return [
        r.x + r.width * (0.5 + x * 0.37),
        r.y + r.height * (0.5 - y * 0.37),
      ];
    }
    await touch(
      "touchStart",
      await stick("left", 0, 0),
      await stick("right", 0, 0),
    );
    await touch(
      "touchMove",
      await stick("left", 0.5, 0.8),
      await stick("right", 0, 1),
    );
    await p.waitForTimeout(900);
    await touch("touchEnd");
    await p.waitForTimeout(1600);
    s = await state();
    console.log("iPad", s.toString());
    assert(
      +s.get("flyX") > 0 && +s.get("height") > 30 && +s.get("bearing") > 208,
    );
    assert.equal(s.get("pitch"), start.get("pitch"));
    await p.waitForTimeout(180);
    assert.equal((await state()).toString(), s.toString());
    await touch("touchStart", [450, 400], [640, 400]);
    await touch("touchMove", [400, 400], [690, 400]);
    await touch("touchEnd");
    assert(+(await state()).get("fov") < +s.get("fov"));
    await p.setViewportSize({ width: 820, height: 1180 });
    await p.waitForTimeout(250);
    await p.tap("#skySwitch");
    assert.equal(await p.getAttribute("#skySwitch", "aria-pressed"), "true");
    await speed(360);
    await touch("touchStart", await stick("right", 1, 0));
    await p.waitForTimeout(4800);
    console.log("Full travel", await p.innerText("#flightSpeed"));
    await touch("touchEnd");
    await p.waitForTimeout(180);
    const fast = await state();
    assert(Math.hypot(+fast.get("flyX"), +fast.get("flyY")) > 250);
    await p.waitForTimeout(320);
    assert.equal((await state()).toString(), fast.toString());
    await touch("touchStart", await stick("right", 1, 0));
    await p.waitForTimeout(620);
    await touch("touchEnd");
    await p.tap("#cruise");
    assert.equal(await p.getAttribute("#cruise", "aria-pressed"), "true");
    await p.tap("#fly");
    s = await state();
    await p.waitForTimeout(450);
    assert.equal((await state()).toString(), s.toString());
    assert.equal(await pressed(), "false");
    assert(!(await p.isVisible("#pilot")));
    if (process.env.FLIGHT_PREVIEW)
      await p.screenshot({ path: process.env.FLIGHT_PREVIEW });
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
