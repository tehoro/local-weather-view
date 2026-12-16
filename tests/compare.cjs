const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({
    channel: "chrome",
    args: ["--enable-gpu"],
  });
  try {
    const p = await b.newPage({ viewport: { width: 1250, height: 760 } }),
      errors = [];
    p.setDefaultTimeout(15000);
    p.on("pageerror", (e) => {
      console.error(e.stack);
      errors.push(e.message);
    });
    p.on("console", (m) => {
      if (m.type() === "warning") console.log(m.text().slice(0, 90));
    });
    await p.goto(process.argv[2] + "?pair=1", {
      waitUntil: "domcontentloaded",
    });
    await p.waitForSelector("#go:enabled");
    console.log(await p.innerText("#step"));
    assert.ok(await p.isChecked("#compare"));
    await p.click("#reset");
    await p.click('[data-site="1"]');
    await p.waitForSelector("#go:enabled");
    await p.check("#compare");
    await p.waitForSelector("#go:enabled");
    await p.selectOption("#step", { index: 0 });
    await p.click("#go");
    await p.waitForSelector("#fly:enabled", { timeout: 60000 });
    await p.click("#fly");
    await p.keyboard.down("w");
    await p.keyboard.down("r");
    await p.waitForTimeout(1700);
    await p.keyboard.up("w");
    await p.keyboard.up("r");
    await p.waitForTimeout(700);
    const seek = async (n) => {
      await p.locator("#progress").evaluate((el, n) => {
        el.value = n;
        el.dispatchEvent(new Event("change"));
      }, n);
      await p.waitForFunction(
        (n) =>
          new URL(location.href).searchParams.get("step") ==
            String(1 + Math.floor(n / 60)) &&
          Number(new URL(location.href).searchParams.get("minute")) === n % 60,
        n,
      );
    };
    const toggle = async (i) => {
      const button = p.locator("#modelPair button").nth(i);
      await button.click();
      await p.waitForFunction(
        (i) =>
          document
            .querySelectorAll("#modelPair button")
            [i].getAttribute("aria-pressed") === "true",
        i,
      );
      await p.waitForTimeout(300);
    };
    const sample = async () =>
      await p.evaluate(() =>
        ["clock", "angle", "elevation", "msl"].map(
          (id) => document.getElementById(id).innerText,
        ),
      );
    await seek(77);
    const before = await sample();
    const camera = () =>
      [
        "flyX",
        "flyY",
        "height",
        "fov",
        "bearing",
        "pitch",
        "step",
        "minute",
      ].map((k) => new URL(p.url()).searchParams.get(k));
    const position = camera();
    assert.ok(+position[0] > 0);
    const readings = await p.innerText("#readings");
    for (const i of [1, 0, 1]) {
      await toggle(i);
      console.log(
        await sample(),
        await p.innerText("#model"),
        await p.innerText("#readings"),
        p.url(),
      );
      assert.deepEqual(await sample(), before);
      assert.deepEqual(camera(), position);
      if (!i) assert.equal(await p.innerText("#readings"), readings);
      assert.equal(
        await p.locator("#fly").getAttribute("aria-pressed"),
        "true",
      );
    }
    await p.reload({ waitUntil: "domcontentloaded" });
    await p.waitForSelector("#fly:enabled", { timeout: 60000 });
    await p.waitForFunction(
      (t) => document.querySelector("#clock").innerText === t,
      before[0],
    );
    assert.ok((await p.innerText("#model")).includes("ICON-EU"));
    const max = Number(await p.getAttribute("#progress", "max"));
    await seek(max);
    await toggle(0);
    await seek(0);
    await toggle(1);
    await p.click("#play");
    await p.waitForTimeout(750);
    await toggle(0);
    assert.equal(await p.getAttribute("#play", "data-state"), "pause");
    await p.click("#play");
    console.log("Playback switch OK", await p.innerText("#clock"));
    assert.deepEqual(errors, []);
  } finally {
    await b.close();
  }
})();
