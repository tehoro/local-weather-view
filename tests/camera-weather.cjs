// Chrome integration test. Use "live" for Pages, otherwise route app files to dist/site.
const { chromium } = require("playwright-core"),
  fs = require("node:fs"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-gpu"],
  });
  try {
    const p = await browser.newPage({
      viewport: { width: 1190, height: 815 },
      hasTouch: true,
      reducedMotion: "reduce",
    });
    const base = "https://localweatherview.neilgordon.me/";
    if (process.argv[2] !== "live")
      await p.route(base + "**", (r) => {
        const path = "dist/site" + new URL(r.request().url()).pathname;
        return fs.existsSync(path) ? r.fulfill({ path }) : r.continue();
      });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));

    const nz = process.argv[3];
    // Optionally route NZ requests to a locally assembled Pages snapshot.
    const snapshot = process.env.WRF_SITE;
    if (nz && snapshot)
      await p.route(
        "https://tehoro.github.io/local-weather-view-nz/**",
        (r) => {
          const path = new URL(r.request().url()).pathname.slice(
            "/local-weather-view-nz/".length,
          );
          return r.fulfill({
            path: snapshot + "/" + path,
            headers: { "access-control-allow-origin": "*" },
          });
        },
      );
    const place = nz
      ? "nz=" + nz + "&lat=-40.76&lon=175.15&axis=95&step=11&name=Otaki"
      : "lat=46.624&lon=8.041&axis=208&step=16&name=Grindelwald";
    await p.goto(base + "view.html?" + place + "&photo=0", {
      waitUntil: "domcontentloaded",
    });
    const state = () =>
      p.evaluate(() => ({
        cell: document.querySelector("#readings").dataset.cell,
        row: document.querySelector("#readings").textContent,
        met: document.querySelector(".metCols")?.textContent,
        camera: document.querySelector("#label").textContent,
        flight: document.querySelector("#flightWeather").innerText,
        height: document.querySelector("#elevation").innerText,
        msl: document.querySelector("#msl").innerText,
        particles: !document.querySelector("#flakes").hidden,
        error: document.querySelector("#msg").textContent,
      }));
    const wait = (fn) =>
      p.waitForFunction(fn, null, { timeout: 30000 }).catch(async (e) => {
        console.log(errors, await state());
        throw e;
      });
    await wait(
      () =>
        !document.querySelector("#play").disabled &&
        document.querySelector("#wxtemp").textContent !== "—",
    );
    const height = async (v) => {
      await p.evaluate((v) => {
        const el = document.getElementById("height");
        el.max = 20000;
        el.value = v;
        el.dispatchEvent(new Event("input"));
      }, v);
      await p.waitForTimeout(320);
      const w = await state();
      console.log(v, w.msl, w.cell, w.row, w.camera, w.particles);
      assert(Math.abs(parseFloat(w.row)) < 80);
      assert.equal(w.height, v + " m AGL");
      assert.match(w.msl, /^-?\d+ m MSL$/);
      if (v >= 16000) assert.equal(w.flight, "— · —");
      if (v < 16000) {
        assert.match(w.camera, /Estimated wind (?!unavailable)/);
        assert.match(w.camera, /°[CF] \(?(model profile|lapse-rate estimate)/);
        const estimate = w.camera.includes("lapse-rate estimate") ? "≈" : "";
        const temp = w.camera.split(" · ")[1].split(" ")[0];
        assert.equal(
          w.flight,
          estimate + temp + " · " + w.camera.split("Estimated wind ")[1],
        );
        if (nz && snapshot && v < 6000) assert.match(w.camera, /model profile/);
      }
      if (w.camera.includes("Snow 0.000 g/m³ · Rain 0.000"))
        assert(!w.particles);
      if (!nz && v === 1500) {
        assert(w.particles);
        assert.match(w.camera, /Rain 0.000/);
      }
      return w;
    };
    const initial = await height(4);
    assert(initial.cell && initial.met.length > 100);
    for (const z of [500, 1500, 3500, 6000, 12000, 17000]) {
      const s = await height(z);
      assert.equal(parseInt(s.msl) - parseInt(initial.msl), z - 4);
      assert.equal(initial.met, s.met);
      assert.equal(initial.row, s.row);
      if (z === 17000) assert(!s.particles);
      if (z === 3500) assert.notEqual(initial.camera, s.camera);
    }
    await height(4000);
    await p.mouse.move(600, 380);
    await p.keyboard.down("Space");
    await p.mouse.wheel(0, -120);
    await p.waitForTimeout(140);
    await p.mouse.wheel(0, -120);
    await p.waitForTimeout(140);
    await p.mouse.wheel(0, -120);
    await p.waitForTimeout(140);
    await p.keyboard.up("Space");
    await wait(() => document.querySelector("#wxtemp").textContent !== "—");
    const moved = await height(4);
    if (!nz) assert.notEqual(moved.msl, initial.msl);
    assert.notEqual(moved.cell, initial.cell);
    assert.notEqual(moved.met, initial.met);
    assert.notEqual(moved.row, initial.row);
    await p.keyboard.press("r");
    await wait(() => document.querySelector("#wxtemp").textContent !== "—");
    const reset = await height(4);
    assert.equal(reset.msl, initial.msl);
    assert.equal(reset.met, initial.met);
    assert.equal(reset.row, initial.row);
    assert.equal(reset.error, "");
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})();
