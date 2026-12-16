const { chromium } = require("playwright-core"),
  fs = require("fs"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({ channel: "chrome" });
  try {
    const base = "https://localweatherview.neilgordon.me/";
    for (const mobile of [false, true]) {
      const p = await b.newPage({
        viewport: mobile
          ? { width: 390, height: 844 }
          : { width: 1200, height: 760 },
        isMobile: mobile,
        hasTouch: mobile,
      });
      if (!process.argv[2])
        await p.route(base + "**", (r) => {
          const path = "dist/site" + new URL(r.request().url()).pathname;
          return fs.existsSync(path) ? r.fulfill({ path }) : r.continue();
        });
      const errors = [],
        requests = [];
      p.on("pageerror", (e) => errors.push(e.message));
      p.on("request", (r) => requests.push(r.url()));
      await p.goto(base + "index.html?v=" + Date.now(), {
        waitUntil: "domcontentloaded",
      });
      const t = p.locator("#showSurveys");
      await t.waitFor({ timeout: 10000 });
      assert(!requests.some((u) => u.includes("aerial-index.js")));
      await t.click();
      await p.waitForSelector(".leaflet-aerialSurveys-pane canvas", {
        timeout: 8000,
      });
      assert.equal(await t.getAttribute("aria-pressed"), "true");
      assert.equal(
        await p.locator(".leaflet-aerialSurveys-pane svg path").count(),
        5,
      );
      console.log(mobile, await p.innerText("#surveyKey"), errors);
      await t.click();
      assert.equal(
        await p.locator(".leaflet-aerialSurveys-pane canvas").count(),
        0,
      );
      await t.click();
      await p.fill("#query", "54.175, -6.338");
      await p.keyboard.press("Enter");
      await p.waitForFunction(
        () =>
          document.querySelector("#surveyKey small").textContent ===
          "Approximate areas",
        null,
        { timeout: 18000 },
      );
      assert(requests.some((u) => u.includes("lwv-oam")));
      assert.deepEqual(errors, []);
      assert(
        await p.locator(".leaflet-aerialSurveys-pane canvas").evaluate((c) => {
          const ctx = c.getContext("2d");
          return ctx.getImageData(c.width / 2, c.height / 2, 1, 1).data[3] > 0;
        }),
      );
      console.log(
        await p.innerText("#surveyKey"),
        await p.innerText("#coords"),
        requests.filter((u) => u.includes("lwv-oam")),
        errors,
      );
      assert(!requests.some((u) => u.includes("titiler.hotosm.org")));
      const rect = await p.locator("#map").boundingBox();
      const before = await p.innerText("#coords");
      await p.mouse.click(
        rect.x + rect.width * 0.4,
        rect.y + rect.height * 0.55,
      );
      await p.waitForTimeout(250);
      console.log(before, await p.innerText("#coords"));
      assert.notEqual(before, await p.innerText("#coords"));
      await p.close();
    }
  } finally {
    await b.close();
  }
})();
