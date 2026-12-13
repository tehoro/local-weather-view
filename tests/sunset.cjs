// Exercise the Zermatt sunset when the sun crosses the old haze sample angle.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const base = process.argv[2] || "http://127.0.0.1:18749/";
  const b = await chromium.launch({
    channel: "chrome",
    args: ["--enable-gpu"],
  });
  try {
    const p = await b.newPage({
      viewport: { width: 1510, height: 1000 },
      reducedMotion: "reduce",
    });
    p.on("pageerror", (e) => console.log(e.message));
    await p.goto(
      base +
        "view.html?lat=46.0195&lon=7.7484&axis=235&step=15&name=Zermatt&fine=1&fov=43",
    );
    await p.waitForFunction(
      () =>
        document.querySelector("#photoNote").textContent.includes("Buildings"),
      null,
      { timeout: 60000 },
    );
    await p.addStyleTag({
      content: ".hud{visibility:hidden} #view,#flakes{height:526px}",
    });
    await p.evaluate(() => {
      const play = document.querySelector("#play"),
        clock = document.querySelector("#clock");
      const observer = new MutationObserver(() => {
        if (clock.textContent.startsWith("16:16")) {
          observer.disconnect();
          play.click();
        }
      });
      observer.observe(clock, { childList: true });
      play.click();
    });
    await p.waitForFunction(
      () => document.querySelector("#play").textContent.includes("Resume"),
      null,
      { timeout: 45000 },
    );
    await p.waitForTimeout(700);
    const png = await p
      .locator("#view")
      .screenshot({ path: "dist/sunset.png" });
    const result = await p.evaluate(async (encoded) => {
      const img = await createImageBitmap(
        await (await fetch("data:image/png;base64," + encoded)).blob(),
      );
      const w = img.width,
        h = img.height,
        ctx = new OffscreenCanvas(w, h).getContext("2d");
      ctx.drawImage(img, 0, 0);
      const a = ctx.getImageData(0, 0, w, h).data;
      // Look for a narrow bright column crossing both the clouds and the ridge.
      const mean = (x) => {
        let s = 0,
          n = 0;
        for (let y = Math.floor(h * 0.35); y < h * 0.93; y++) {
          s += a[4 * (y * w + x)];
          n++;
        }
        return s / n;
      };
      const dx = Math.round(w * 0.019);
      let peak = 0,
        at;
      for (let i = Math.round(w * 0.39); i < w * 0.48; i++) {
        const delta = mean(i) - (mean(i - dx) + mean(i + dx)) / 2;
        if (delta > peak) {
          peak = delta;
          at = i;
        }
      }
      return { peak, at, w, h };
    }, png.toString("base64"));
    console.log(await p.innerText("#clock"), result);
    assert.ok(result.peak < 20, "Unexpected vertical solar streak");
  } finally {
    await b.close();
  }
})();
