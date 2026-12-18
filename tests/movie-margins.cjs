const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");

(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage();
    await page.goto(process.argv[2] || "http://127.0.0.1:18749/movie.js");
    const results = await page.evaluate(async () => {
      const { movie } = await import(location.href);
      return [[1730, 1198], [1920, 900], [900, 1920]].map(([width, height]) => {
        const canvas = Object.assign(document.createElement("canvas"), { width, height });
        const view = canvas.cloneNode();
        const draw = movie(canvas, {
          place: "Grindelwald", coordinates: "46.624° N, 8.041° E", zone: "Europe/Zurich", run: "2026-12-13T00:00Z",
        }, [[0.5, 1, 0, 0, 0]], "190.5° S  ·  +16.6°  ·  24 m AGL",
          "Local Weather View · MeteoSwiss CC BY 4.0 · ©swisstopo · Modified Copernicus CAMS 2026");
        draw(view, { hidden: true }, 0, Date.UTC(2026, 11, 13, 7), "08:00 CET");
        // On a black scene, only caption pixels exceed the dark gradient.
        const pixels = canvas.getContext("2d").getImageData(0, 0, width, height).data;
        let xMargin = width, yMargin = height;
        for (let i = 0; i < width * height; i++) {
          if (pixels[4 * i] < 80) continue;
          const x = i % width, y = Math.floor(i / width);
          xMargin = Math.min(xMargin, x, width - x - 1);
          yMargin = Math.min(yMargin, y, height - y - 1);
        }
        // Sample a clear strip of white sky away from the lettering.
        const sky = view.getContext("2d");
        sky.fillStyle = "white";
        sky.fillRect(0, 0, width, height);
        draw(view, { hidden: true }, 0, Date.UTC(2026, 11, 13, 7), "08:00 CET");
        const strip = canvas.getContext("2d").getImageData(0, 0, 1, Math.floor(height / 2)).data;
        const red = strip.filter((_, i) => i % 4 === 0);
        const end = red.findIndex(value => value >= 254);
        return { width, height, xMargin, yMargin, top: red[0], tail: red[Math.floor(end * 0.9)] };
      });
    });
    for (const { width, height, xMargin, yMargin, top, tail } of results) {
      console.log(width, height, xMargin, yMargin, top, tail);
      assert(top > 120 && top < 190, "Title backing should remain translucent");
      assert(tail >= 242, "Title shading should taper gently into the sky");
      assert(xMargin >= Math.floor(width * 0.05) && xMargin < width);
      assert(yMargin >= Math.floor(height * 0.05) && yMargin < height);
    }
  } finally {
    await browser.close();
  }
})();
