// Optional Chromium smoke test. Start npm run serve first.
const { chromium } = require("playwright-core");
const { pathToFileURL } = require("node:url");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--enable-gpu"],
  });
  try {
    for (const url of [
      "http://127.0.0.1:18746/",
      pathToFileURL("dist/local-weather-view-zermatt.html").href,
      ...(process.argv.includes("--grindelwald")
        ? [pathToFileURL("dist/local-weather-view-grindelwald.html").href]
        : []),
    ]) {
      const eiger = url.endsWith("grindelwald.html");
      const offline = url.startsWith("file:");
      const page = await browser.newPage({
        offline,
        viewport: { width: 1440, height: 1080 },
        permissions: ["clipboard-write", "clipboard-read"],
      });
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(url);
      await page.waitForFunction(
        () => document.querySelector("#msg").textContent === "",
        null,
        { timeout: 15000 },
      );
      await page.waitForTimeout(500);
      assert.equal(await page.locator("#clock").innerText(), "09:00 CET");
      assert.equal(await page.locator("#share").isVisible(), !offline);
      if (!offline)
        await page
          .locator("figure")
          .screenshot({ path: "dist/preview.jpg", quality: 90 });
      for (let i = 0; i < 11; i++) {
        await page.locator("#hours button").nth(i).click();
        await page.waitForTimeout(100);
        assert.equal(
          await page.locator("#flakes").isVisible(),
          i >= (eiger ? 4 : 8),
        );
        assert.equal(
          await page.locator("#clock").innerText(),
          String(i + 8).padStart(2, "0") + ":00 CET",
        );
        if (eiger && i === 3)
          assert.equal(
            await page.locator("#label").innerText(),
            "Trace of village snowfall",
          );
        assert.equal(await page.locator("#msg").innerText(), "");
      }
      if (!offline) {
        await page.locator("#share").click();
        const link = await page.evaluate(() => navigator.clipboard.readText());
        assert.equal(
          new URL(link).searchParams.get("time"),
          "2026-12-13T17:00:00Z",
        );
        await page.goto(link);
        await page.waitForFunction(
          () => document.querySelector("#msg").textContent === "",
        );
        assert.equal(await page.locator("#clock").innerText(), "18:00 CET");
      }
      assert.deepEqual(errors, []);
      console.log("Verified", url);
      await page.close();
    }
  } finally {
    await browser.close();
  }
})();
