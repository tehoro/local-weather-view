const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({
    channel: "chrome",
    args: ["--enable-gpu"],
  });
  try {
    const p = await b.newPage({
      viewport: { width: 1290, height: 970 },
      reducedMotion: "reduce",
      permissions: ["clipboard-write", "clipboard-read"],
    });
    const errors = [];
    p.on("pageerror", (e) => {
      console.log(e);
      errors.push(e.message);
    });
    const base = process.argv[2] || "http://127.0.0.1:18749/";
    const url =
      base +
      "view.html?lat=45.91&lon=7.93&axis=97&step=15&fine=0&height=240&name=Alps&pitch=22&fov=83&bearing=97";
    await p.goto(url);
    const bar = p.locator("#progress");
    const wait = async (time) =>
      p.waitForFunction(
        (t) =>
          document.querySelector("#clock").textContent.startsWith(t) &&
          !document.querySelector("#play").disabled,
        time,
        { timeout: 60000 },
      );
    await wait("16:00");
    let r = await bar.boundingBox(),
      y = r.y + r.height / 2,
      x = (m) => r.x + 8 + ((r.width - 16) * m) / 840;
    await p.mouse.click(x(644), y);
    await p.waitForSelector("#play:enabled");
    console.log("Click", await bar.inputValue(), await p.innerText("#clock"));
    const diff = 644 - Number(await bar.inputValue());
    assert.ok(Math.abs(diff) <= 2);
    for (let i = 0; i < Math.abs(diff); i++)
      await bar.press(diff > 0 ? "ArrowRight" : "ArrowLeft");
    await wait("16:44");
    await p.waitForTimeout(450);
    await p.locator("#seek").screenshot({ path: "dist/seek.png" });
    await p.click("#gear");
    await p.click("#share");
    const link = await p.evaluate(() => navigator.clipboard.readText());
    assert.equal(new URL(link).searchParams.get("minute"), "44");
    if (await p.isVisible("#dismiss")) await p.click("#dismiss");
    await p.click("#play");
    await wait("16:5");
    r = await bar.boundingBox();
    y = r.y + r.height / 2;
    await p.mouse.move(x(+(await bar.inputValue())), y);
    await p.mouse.down();
    await p.mouse.move(x(210), y, { steps: 12 });
    await p.mouse.move(x(44), y, { steps: 6 });
    await p.mouse.up();
    const n = Number(await bar.inputValue());
    console.log("Dragged", n, await p.innerText("#seekTime"));
    assert.ok(Math.abs(n - 44) <= 2);
    await wait("06:" + n);
    console.log("Scrubbed back", await p.innerText("#clock"));
    await bar.press("ArrowRight");
    await wait("06:" + (n + 1));
    await bar.press("End");
    await wait("20:00");
    await bar.press("Home");
    await wait("06:00");
    await p.click("#gear");
    await p.click("#weather>summary");
    await p.click("#playback summary");
    await p.uncheck("#smooth");
    await p.click("#dismiss");
    await bar.press("ArrowRight");
    await wait("07:00");
    await p.goto(link);
    await wait("16:44");
    assert.equal(await bar.inputValue(), "644");
    await p.setViewportSize({ width: 390, height: 844 });
    await p.locator("#seek").screenshot({ path: "dist/seek-mobile.png" });
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    assert.deepEqual(errors, []);
    console.log(
      "Verified keyboard, hour-only steps, minute links and mobile width",
    );
  } finally {
    await b.close();
  }
})();
