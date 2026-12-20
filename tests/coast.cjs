const { chromium } = require("playwright-core"),
  fs = require("fs");
(async () => {
  const b = await chromium.launch({
    channel: "chrome",
    args: ["--enable-gpu"],
  });
  try {
    const p = await b.newPage({ viewport: { width: 1440, height: 704 } });
    const base = "https://localweatherview.neilgordon.me/";
    if (process.argv[2] !== "live")
      await p.route(base + "**", (r) => {
        const path = "dist/site" + new URL(r.request().url()).pathname;
        return fs.existsSync(path) ? r.fulfill({ path }) : r.continue();
      });
    await p.goto(
      base +
        "view.html?nz=5&lat=-39.296&lon=174.064&axis=20&bearing=19.5&step=16&name=Taranaki&photo=0&height=23&pitch=-11.4&fov=77",
    );
    await p.waitForSelector("#fly:enabled", { timeout: 60000 });
    if(await p.isVisible("#layersSwitch")) await p.tap("#layersSwitch");
    await p.click("#skySwitch");
    await p.waitForTimeout(1800);
    // At 2529 m MSL the old DEM cutoff left a vertical step around x=1080.
    // Measure the horizon in the clear band above the actual distant ridge.
    const png = await p.screenshot({
      path: process.env.COAST_PREVIEW,
      clip: { x: 0, y: 140, width: 1440, height: 155 },
    });
    const jump = await p.evaluate(
      async (src) => {
        const image = new Image();
        image.src = src;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = image.width;
        canvas.height = image.height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(image, 0, 0);
        const { data } = ctx.getImageData(990, 0, 200, image.height);
        let biggest = 0,
          prev;
        for (let x = 0; x < 200; x++) {
          const green = (y) => data[4 * (200 * y + x) + 1];
          const threshold = (green(25) + green(105)) / 2;
          let y = 25;
          while (y < 105 && green(y) > threshold) y++;
          if (y === 25 || y === 105) throw Error("No horizon contrast");
          if (x) biggest = Math.max(biggest, Math.abs(y - prev));
          prev = y;
        }
        return biggest;
      },
      "data:image/png;base64," + png.toString("base64"),
    );
    console.log("Taranaki maximum horizon step", jump, "px");
    require("node:assert/strict")(jump <= 2);
  } finally {
    await b.close();
  }
})();
