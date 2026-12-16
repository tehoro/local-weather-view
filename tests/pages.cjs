// Run against a built site with Chrome and playwright-core. The third test
// deliberately selects a site outside both bundled Swiss terrain patches.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({
    channel: "chrome",
    args: ["--enable-gpu"],
  });
  const base = process.argv[2] || "http://127.0.0.1:18749/site/";
  try {
    const p = await b.newPage({
      viewport: { width: 1280, height: 900 },
      permissions: ["clipboard-read", "clipboard-write"],
    });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => {
      if (m.type() === "error") console.error(m.text().slice(0, 200));
    });
    async function ready() {
      await p.waitForFunction(
        () =>
          document.querySelector("#msg")?.textContent === "" ||
          document.querySelector("#msg")?.textContent.includes("Return to"),
        null,
        { timeout: 90000 },
      );
      assert.equal(await p.locator("#msg").innerText(), "");
      console.log(
        await p.title(),
        await p.locator("#clock").innerText(),
        await p.locator("#angle").innerText(),
      );
    }
    await p.goto(base+"?cycle=2026121300");
    await p.waitForSelector("#go:enabled");
    await p.selectOption("#step", "16");
    await p.click("#go");
    await p.waitForURL("**/view.html?**");
    await ready();
    assert.equal(await p.locator("#clock").innerText(), "17:00 CET");
    assert.ok(await p.locator("#flakes").isVisible());
    await p.click("#gear");
    await p.click("#camera summary");
    await p.fill("#az", "215");
    await p.fill("#zoom", "41");
    await p.click("#share");
    const link = await p.evaluate(() => navigator.clipboard.readText());
    console.log(link);
    await p.goto(link);
    await ready();
    assert.equal(await p.locator("#zoom").inputValue(), "41");
    assert.equal(await p.locator("#az").inputValue(), "215");
    await p.click("#prev");
    await p.waitForURL((u) => u.searchParams.get("step") === "15");
    await ready();
    await p.click("#back");
    await p.click("#reset");
    await p.click('[data-site="1"]');
    await p.waitForSelector("#go:enabled");
    await p.selectOption("#run","2026121300");
    await p.selectOption("#step", "8");
    await p.click("#go");
    await p.waitForURL("**/view.html?**");
    await ready();
    assert.match(await p.title(), /Zermatt/);
    await p.click("#back");
    await p.fill("#query", "Chamonix");
    await p.click("#lookup button");
    await p.locator("#results button").first().click();
    assert.match(await p.locator("#place").innerText(), /Chamonix/);
    const rect = await p.locator("#map").boundingBox();
    await p.mouse.click(rect.x + rect.width * 0.55, rect.y + rect.height * 0.5);
    assert.equal(await p.locator("#place").innerText(), "Map point");
    await p.click("#aim");
    await p.mouse.click(
      rect.x + rect.width * 0.55,
      rect.y + rect.height * 0.67,
    );
    assert.equal(await p.locator("#bearing").inputValue(), "180");
    await p.selectOption("#step", "10");
    await p.click("#go");
    await p.waitForURL("**/view.html?**");
    await ready();
    console.log(p.url());
    assert.deepEqual(errors, []);
  } finally {
    await b.close();
  }
})();
