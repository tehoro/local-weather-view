const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({
    channel: "chrome",
    args: ["--enable-gpu"],
  });
  try {
    const p = await b.newPage({ viewport: { width: 1280, height: 940 } });
    const errors = [];
    p.on("pageerror", (e) => {
      errors.push(e.message);
      console.log(e.message);
    });
    p.on("console", (m) => {
      if (m.type() === "error") console.log(m.text().slice(0, 200));
    });
    await p.addInitScript(() => localStorage.setItem("lwv.speed", "0"));
    await p.goto(
      process.argv[2] ||
        "http://127.0.0.1:18749/view.html?lat=46.624&lon=8.041&axis=208&step=16&name=Grindelwald&fine=1",
    );
    await p.waitForSelector("#play:enabled", { timeout: 60000 });
    await p.click("#gear");
    await p.click("#weather>summary");
    await p.click("#playback summary");
    assert.equal(await p.inputValue("#speed"), "3");
    assert.equal(
      await p.evaluate(() => localStorage.getItem("lwv.speed")),
      "3",
    );
    await p.locator("#speed").evaluate((s) => (s.selectedIndex = -1));
    const clock = await p.innerText("#clock");
    await p.click("#record");
    await p.waitForSelector("#clipstart");
    const high = !(await p.locator("#clipQuality option").first().isDisabled());
    assert.equal(await p.inputValue("#clipQuality"), high ? "high" : "quick");
    const expectedDuration = Number(await p.getAttribute("#progress","max")) / 60 + 4;
    assert.equal(await p.inputValue("#clipSpeed"), "3");
    assert.match(await p.innerText("#movieNote"), /3 s per forecast hour/);
    await p.selectOption("#clipSpeed", "1");
    assert.match(await p.innerText("#movieNote"), /1 s per forecast hour/);
    assert.equal(await p.inputValue("#speed"), "3");
    assert.equal(await p.inputValue("#clipstart"),await p.inputValue("#progress"));
    await p.click("#allMovie");
    assert.equal(await p.inputValue("#clipstart"), "0");
    assert.equal(
      await p.inputValue("#clipstop"),
      await p.getAttribute("#progress", "max"),
    );
    await p.click("[name=startCurrent]");
    await p.click("[name=stopCurrent]");
    assert(await p.isDisabled("#startMovie"));
    await p.click("#allMovie");
    assert(!(await p.isDisabled("#startMovie")));
    await p.click("#startMovie");
    await p.waitForFunction(
      () =>
        !document.querySelector("#saveMovie").hidden ||
        document.querySelector("#cancelMovie").textContent === "Close",
      null,
      { timeout: 150000 },
    );
    console.log(await p.innerText("#movieDialog"));
    assert(await p.isVisible("#saveMovie"));
    const [width, height] = await p
      .locator("#movie")
      .evaluate((c) => [c.width, c.height]);
    assert(Math.abs(width / height - 1280 / 940) < 0.003);
    const url = await p.getAttribute("#saveMovie", "href");
    if (high) {
      assert.match(await p.innerText("#movieNote"), /30 fps/);
      const duration = await p.evaluate((src) => new Promise((resolve, reject) => {
        const video = document.createElement("video");
        video.onloadedmetadata = () => resolve(video.duration);
        video.onerror = () => reject(Error("Cannot read MP4"));
        video.src = src;
      }), url);
      assert(Math.abs(duration - expectedDuration) < 1 / 30);
    }
    for (const viewport of [
      { width: 320, height: 568 },
      { width: 568, height: 280 },
    ]) {
      await p.setViewportSize(viewport);
      const save = await p.locator("#saveMovie").boundingBox();
      assert(save.y >= 0 && save.y + save.height <= viewport.height);
      assert(
        save.y + save.height <= (await p.locator("#movie").boundingBox()).y,
      );
    }
    await p.click("#cancelMovie");
    await p.click("#gear");
    await p.click("#lastMovie");
    assert.equal(await p.getAttribute("#saveMovie", "href"), url);
    const job = p.waitForEvent("download");
    await p.click("#saveMovie");
    const download = await job;
    await download.saveAs("dist/" + download.suggestedFilename());
    console.log(download.suggestedFilename());
    await p.click("#cancelMovie");
    assert.equal(await p.innerText("#clock"), clock);
    assert.deepEqual(errors, []);
  } finally {
    await b.close();
  }
})();
