const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const base = process.argv[2] || "http://127.0.0.1:18749/";
  const b = await chromium.launch({
    channel: "chrome",
    args: ["--enable-gpu"],
  });
  try {
    const page = await b.newPage({
      viewport: { width: 1100, height: 800 },
      reducedMotion: "reduce",
    });
    let requests = 0;
    const errors = [];
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 840 });
      await page.goto(base);
      await page.click('header a[href="./about.html"]');
      assert.match(await page.innerText("main"), /CC BY 4.0/);
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        true,
      );
    }
    await page.setViewportSize({ width: 1100, height: 800 });
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => {
      if (r.url().includes("wmts.geo.admin.ch")) requests++;
    });
    page.on("console", (m) => {
      if (m.type() === "error" || m.type() === "warning")
        console.log(m.text().slice(0, 150));
    });
    for (const [name, lat, lon, axis, swiss] of [
      ["Zermatt", 46.0195, 7.7484, 235.37672, true],
      ["Lugano", 46.0037, 8.9511, 160, true],
      ["Geneva", 46.2044, 6.1432, 40, true],
      ["Chamonix", 45.92381, 6.89769, 180, false],
    ]) {
      requests = 0;
      await page.goto(
        base +
          "view.html?lat=" +
          lat +
          "&lon=" +
          lon +
          "&axis=" +
          axis +
          "&step=9&name=" +
          name +
          "&fine=0&height=260&pitch=-4",
      );
      await page.waitForFunction(
        () => document.querySelector("#msg").textContent === "",
        null,
        { timeout: 90000 },
      );
      assert.equal(await page.isVisible("#photo"), true);
      if (swiss) {
        await page.waitForFunction(
          () =>
            /Buildings|unavailable|Partial/.test(
              document.querySelector("#photoNote").textContent,
            ),
          null,
          { timeout: 45000 },
        );
        console.log(name, requests, await page.innerText("#photoNote"));
        assert.match(await page.innerText("#photoNote"), /©swisstopo/);
        assert.ok(requests > 0 && requests <= 108);
        await page.waitForTimeout(600);
        const shot = () =>
          page.locator("#view").screenshot({ path: "dist/" + name + ".jpg" });
        const before = await shot();
        await page.uncheck("#photo");
        await page.waitForTimeout(600);
        assert.ok(
          !before.equals(
            await page.locator("#view").screenshot({ type: "jpeg" }),
          ),
        );
        const count = requests;
        await page.check("#photo");
        await page.click("#next");
        await page.waitForFunction(() =>
          document.querySelector("#clock").textContent.includes("11:00"),
        );
        assert.equal(requests, count);
      } else {
        assert.equal(requests, 0);
        await page.waitForFunction(() =>
          document
            .querySelector("#photoNote")
            .textContent.includes("EOxCloudless"),
        );
        console.log(name, "Sentinel imagery without Swiss tile requests");
      }
    }
    await page.route("https://wmts.geo.admin.ch/**", (route) => route.abort());
    await page.goto(
      base + "view.html?lat=46.0195&lon=7.7484&axis=235&step=9&fine=0&photo=0",
    );
    await page.waitForSelector("#photo");
    assert.equal(requests, 0);
    await page.check("#photo");
    await page.waitForFunction(() =>
      document.querySelector("#photoNote").textContent.includes("unavailable"),
    );
    assert.equal(await page.isChecked("#photo"), false);
    assert.equal(await page.innerText("#msg"), "");
    console.log("Verified fallback when photography is unavailable");
    assert.deepEqual(errors, []);
  } finally {
    await b.close();
  }
})();
