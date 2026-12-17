const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({ channel: "chrome" });
  try {
    for (const base of process.argv.slice(2)) {
      const p = await b.newPage({
        viewport: { width: 1200, height: 900 },
        hasTouch: true,
      });
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      await p.goto(base, { waitUntil: "domcontentloaded" });
      const q = p.locator("#query"),
        list = p.locator("#results"),
        matches = list.getByRole("option");
      const place = p.locator("#place");
      await q.fill("Lau");
      await matches
        .filter({ hasText: /Lausanne/i })
        .first()
        .waitFor({ timeout: 14000 });
      await q.pressSequentially("sann");
      await matches
        .filter({ hasText: /Lausanne/i })
        .first()
        .waitFor({ timeout: 14000 });
      console.log(base, (await matches.allInnerTexts()).slice(0, 3));
      await p.locator("#results").screenshot({ path: "dist/search.png" });
      await q.press("ArrowDown");
      assert.equal(await q.getAttribute("aria-activedescendant"), "place-0");
      await q.press("Enter");
      assert.match(await place.innerText(), /Lausanne/i);
      assert.equal(await list.isVisible(), false);
      await q.fill("Grin");
      await matches.first().waitFor();
      await q.press("Escape");
      assert.equal(await list.isVisible(), false);
      await q.fill("Pilatus");
      await matches
        .filter({ hasText: /Pilatus/i })
        .first()
        .waitFor({ timeout: 14000 });
      await matches
        .filter({ hasText: /Pilatus/i })
        .first()
        .click();
      assert.match(await place.innerText(), /Pilatus/i);
      await q.fill("46.02, 7.75");
      await q.press("Enter");
      assert.match(await p.locator("#coords").innerText(), /46.02000, 7.75000/);
      await p.setViewportSize({ width: 390, height: 844 });
      await q.fill("Interlak");
      await p.waitForTimeout(310);
      await q.fill("Chamon");
      await matches.first().tap();
      await p.waitForTimeout(400);
      assert.match(await place.innerText(), /Chamonix/);
      assert.equal(await list.isVisible(), false);
      if (await p.locator("body[data-hosted]").count()) {
        let lookups = 0;
        await p.route("https://photon.komoot.io/api/**", route => {
          lookups++;
          const features = [["Other", "1"], ["Zurich", "12"], ["Zurich", null], ["Zurich", "1"]]
            .map(([city, housenumber]) => ({
              properties: { city, housenumber, street: "Bahnhofstrasse", type: housenumber ? "house" : "street" },
              geometry: { type: "Point", coordinates: [8.54, 47.37] },
            }));
          return route.fulfill({ json: { features } });
        });
        await q.fill("Bahnhofstrasse 1, Zürich");
        await p.waitForTimeout(400);
        assert.equal(lookups, 0);
        await matches.first().waitFor();
        assert.equal(lookups, 1);
        await q.fill("Bahn 1");
        await q.fill("Bahnhofstrasse 1, Zürich");
        await q.press("Enter");
        await matches.first().waitFor();
        assert.equal(lookups, 1);
        assert.deepEqual(await matches.allInnerTexts(), [
          "1 Bahnhofstrasse, Zurich", "1 Bahnhofstrasse, Other", "Street only · Bahnhofstrasse, Zurich",
        ]);
        await matches.first().tap();
        assert.match(await p.locator("#coords").innerText(), /47.37000, 8.54000/);
      }
      assert.deepEqual(errors, []);
      console.log("Verified keyboard, mouse, coordinates and touch", base);
      await p.close();
    }
  } finally {
    await b.close();
  }
})();
