// Run against the built map with Playwright. No external address requests.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({channel:"chrome"});
  try {
    const p = await browser.newPage({viewport:{width:1024,height:768},hasTouch:true});
    const requests = [], errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.route("**/lwv-counts.neilgordon.workers.dev/**", r=>r.abort());
    await p.route("https://photon.komoot.io/**", r=>{
      requests.push(r.request().url());
      return r.fulfill({json:{features:[]}});
    });
    await p.goto(process.argv[2],{waitUntil:"domcontentloaded"});
    const q = p.locator("#query");
    const cases = [
      ["42.24N 18.35E",42.24,18.35],
      ["42.24° N, 18.35° E",42.24,18.35],
      ["42.24 °n   18.35 ºe",42.24,18.35],
      ["N42.24 E18.35",42.24,18.35],
      ["41.29S,174.78E",-41.29,174.78],
      ["40.02°N 105.27°W",40.02,-105.27],
      ["-41.29, 174.78",-41.29,174.78],
      ["−41.29  +174.78",-41.29,174.78],
      ["42N18E",42,18],
    ];
    for (const [i,[text,lat,lon]] of cases.entries()) {
      await q.fill(text);
      if (!i) await p.waitForTimeout(900);
      if (i%2) await q.press("Enter");
      else await p.getByRole("button",{name:"Search",exact:true}).tap();
      await p.waitForFunction(expected=>document.querySelector("#coords").textContent===expected,
        lat.toFixed(5)+", "+lon.toFixed(5),{timeout:4000});
    }
    for(const bad of ["-42N 18E","42.24N 181E","42.24E 18.35N"]) {
      await q.fill(bad);
      await q.press("Enter");
      assert.match(await p.innerText("#search-note"),/latitude/i);
    }
    assert.deepEqual(requests,[]);
    assert.deepEqual(errors,[]);
    console.log("Passed",cases.length,"coordinate pairs, 3 invalid entries, no Photon requests");
  } finally {await browser.close()}
})();
