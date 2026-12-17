// Run against the built selector. Simulated outcomes never reach production.
const {chromium} = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({channel:"chrome"});
  try {
    const p = await browser.newPage();
    await p.route("**/usage.js*", route => route.fulfill({contentType:"text/javascript",
      body:"export function countVisit(){}; export function countPhoton(x){(window.reports??=[]).push(x)}"}));
    let status;
    await p.route("https://photon.komoot.io/**", async route => {
      if (status === "network") return route.abort();
      if (status === "slow") await new Promise(resolve => setTimeout(resolve,9000));
      await route.fulfill({status:typeof status === "number"?status:200,
        json:status==="bad"?{}:{features:[]}}).catch(()=>{});
    });
    const url = process.argv[2];
    for (const [code,expected] of [[200,"ok"],[429,"throttled"],[503,"failed"],
        ["bad","failed"],["network","failed"],["slow","cancelled"],["slow","failed"]]) {
      status=code;
      await p.goto(url,{waitUntil:"domcontentloaded"});
      const q=p.locator("#query");
      await q.fill("1 Sample Street");
      const dispatched=p.waitForRequest("https://photon.komoot.io/**");
      await q.press("Enter");
      await dispatched;
      if (expected==="cancelled") await q.fill("");
      await p.waitForFunction(()=>window.reports?.length);
      assert.deepEqual(await p.evaluate(()=>window.reports),[expected]);
      console.log(code,expected);
    }
  } finally { await browser.close(); }
})();
