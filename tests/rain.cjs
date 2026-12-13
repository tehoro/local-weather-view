const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({
    channel: "chrome",
    args: ["--enable-gpu"],
  });
  try {
    const p = await b.newPage({
      reducedMotion: "reduce",
      viewport: { width: 1120, height: 870 },
    });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => {
      if (m.type() === "error") console.log(m.text().slice(0, 160));
    });
    const base = process.argv[2] || "http://127.0.0.1:18749/";
    await p.goto(
      base.includes("/v/")
        ? base
        : base +
            "view.html?lat=46.624&lon=8.041&axis=208&step=16&name=Grindelwald&fine=1&height=260&bearing=278&pitch=-4&fov=68",
    );
    await p.waitForFunction(
      () =>
        document.querySelector("#msg").textContent === "" &&
        document.querySelector("#photoNote").textContent.includes("Buildings"),
      null,
      { timeout: 60000 },
    );
    const hosted = !!(await p.locator("#gear").count());
    if (hosted) {
      await p.click("#gear");
      await p.click("#camera summary");
    }
    assert.ok(await p.isChecked("#rain"));
    assert.ok(await p.isVisible("#rain"));
    await p.addStyleTag({ content: ".hud{visibility:hidden}" });
    async function shot(name) {
      if (hosted) await p.click("#dismiss");
      await p.waitForTimeout(650);
      const frame = await p
        .locator("#view")
        .screenshot({
          path: "dist/rain-" + name + ".jpg",
          quality: 94,
          style: "#top,#bottom{visibility:hidden!important}",
        });
      if (hosted) await p.click("#gear");
      return frame;
    }
    const rain = await shot("on");
    await p.uncheck("#rain");
    const clear = await shot("off");
    assert.ok(!rain.equals(clear));
    await p.check("#rain");
    assert.ok(rain.equals(await shot("again")));
    console.log(
      "Rain attenuation toggled and restored exactly",
      await p.innerText("#clock"),
    );
    assert.deepEqual(errors, []);
  } finally {
    await b.close();
  }
})();
