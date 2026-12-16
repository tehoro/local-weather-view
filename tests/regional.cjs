// Run against a local Pages build with LWV_EU_ROOT and LWV_CH1_ROOT set.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-gpu"],
  });
  try {
    const base = process.argv[2] || "http://127.0.0.1:18768/";
    const p = await browser.newPage();
    p.setDefaultTimeout(30000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("response", (r) => {
      if (r.url().startsWith(base) && r.status() >= 400)
        console.log(r.status(), r.url());
    });
    for (const model of process.argv.slice(3)) {
      const eu = model === "eu",
        demo = model === "demo";
      await p.goto(base + (eu ? "?icon=eu" : demo ? "?cycle=2026121300" : "?icon=ch"), {
        waitUntil: "domcontentloaded",
      });
      await p.waitForSelector("#go:enabled");
      const cycle = await p.inputValue("#run");
      console.log(
        model,
        cycle,
        await p.innerText("#step").then((s) => s.slice(0, 60)),
      );
      assert.equal(cycle === "2026121300", demo);
      if (!eu)
        assert.ok(await p.locator('#run option[value="2026121300"]').count());
      if (eu) {
        await p.fill("#query", "53.35, -6.26");
        await p.press("#query", "Enter");
        await p.waitForFunction(() =>
          document.querySelector("#coords").textContent.includes("53.35"),
        );
      }
      await p.selectOption("#step", { index: 0 });
      await p.click("#go");
      await p.waitForURL("**/view.html?**");
      await p.waitForFunction(
        () =>
          document.querySelector("#msg").textContent.includes("Return to") ||
          document.body.classList.contains("rendered"),
      );
      assert.equal(await p.innerText("#msg"), "");
      await p.waitForFunction(() =>
        document.querySelector("#readings").innerText.includes("°"),
      );
      console.log(
        await p.innerText("#model"),
        await p.innerText("#clock"),
        await p.innerText("#readings"),
      );
      assert.ok(
        (await p.innerText("#model")).includes(eu ? "ICON-EU" : "ICON-CH1"),
      );
      assert.ok(p.url().includes("cycle=" + cycle));
      if (await p.isEnabled("#next")) {
        const old = await p.innerText("#clock");
        await p.click("#next");
        await p.waitForFunction(
          (t) => document.querySelector("#clock").innerText !== t,
          old,
        );
        console.log("Next", await p.innerText("#clock"));
      }
      await p.click("#fly");
      await p.keyboard.down("w");
      await p.waitForTimeout(600);
      await p.keyboard.up("w");
      await p.click("#back");
      await p.waitForSelector("#go:enabled");
      assert.equal(await p.inputValue("#run"), cycle);
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})();
