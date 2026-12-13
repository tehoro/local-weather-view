// Hold camera and particle time constant while adaptive terrain resolution changes.
const { chromium } = require("playwright-core"),
  { pathToFileURL } = require("node:url"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({
    channel: "chrome",
    args: ["--enable-gpu"],
  });
  try {
    const p = await b.newPage({
      offline: true,
      reducedMotion: "reduce",
      viewport: { width: 1280, height: 960 },
    });
    p.on("pageerror", (e) => console.error(e.message));
    await p.goto(
      pathToFileURL("dist/local-weather-view-grindelwald.html").href,
    );
    await p.waitForFunction(() => !document.querySelector("#msg").textContent);
    await p.getByRole("button", { name: "17:00", exact: true }).click();
    await p.waitForTimeout(500);
    const layer = p.locator("#flakes");
    await p.locator("figure").screenshot({ path: "dist/snow.png" });
    await p.addStyleTag({
      content: "#view,.hud,#label {visibility:hidden} figure{background:black}",
    });
    const size = () =>
      p.evaluate(() => [
        document.querySelector("#view").width,
        document.querySelector("#flakes").width,
      ]);
    await p.evaluate(() => {
      const z = document.querySelector("#zoom");
      z.value = 42;
      window.repeatZoom = setInterval(
        () => z.dispatchEvent(new Event("input")),
        65,
      );
    });
    await p.waitForFunction(
      () => document.querySelector("#view").width === 720,
    );
    await p.waitForTimeout(220);
    const preview = await size();
    const a = await layer.screenshot({ path: "dist/preview-snow.png" });
    await p.evaluate(() => clearInterval(window.repeatZoom));
    await p.waitForFunction(
      () => document.querySelector("#view").width === 1440,
    );
    await p.waitForTimeout(220);
    const still = await size();
    const c = await layer.screenshot({ path: "dist/still-snow.png" });
    console.log({ preview, still, identical: a.equals(c) });
    assert.equal(preview[1], still[1]);
    assert.ok(a.equals(c));
    await p.locator("#pause").click();
    await p.waitForTimeout(450);
    const moving = await layer.screenshot();
    assert.ok(!moving.equals(c), "Snow moves after resuming");
    await p.addStyleTag({ content: "#view,.hud,#label {visibility:visible}" });
    await p.mouse.move(550, 350);
    await p.mouse.wheel(0, -85);
    await p.waitForTimeout(900);
    await p.locator("figure").screenshot({ path: "dist/snow-moving.png" });
    assert.equal(await p.locator("#msg").innerText(), "");
  } finally {
    await b.close();
  }
})();
