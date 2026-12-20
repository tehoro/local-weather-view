import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../web/app.js", import.meta.url), "utf8");
const controller = new Function(app.slice(app.indexOf("const cruise="),
  app.indexOf("function autoWidth(")) + "\nreturn { cruise, steer };");

test("adaptive playback ignores stalls, backs off under load and restores detail", () => {
  const { cruise, steer } = controller();
  assert.equal(cruise.target, 20);
  let now = 10000;
  function sample(n, cost, gap) {
    for (let i = 0; i < n; i++) steer(cost, now += gap);
  }
  sample(15, 20, 100);
  sample(1, 240, 250);
  sample(10, 20, 33);
  assert.equal(cruise.width, 720);
  sample(50, 81, 89);
  assert.equal(cruise.width, 320);
  sample(16, 15, 19);
  assert.equal(cruise.width, 320);
  sample(1000, 12, 17);
  assert.equal(cruise.width, 1080);
});

test("the same sustained workload gives Detailed the largest width", () => {
  const widths = [30, 24, 20].map(target => {
    const { cruise, steer } = controller();
    cruise.target = target;
    let now = 10000;
    for (let i = 0; i < 300; i++) {
      const cost = 65 * (cruise.width / 720) ** 2;
      steer(cost, now += cost + 7);
    }
    return cruise.width;
  });
  assert.ok(widths[0] < widths[1] && widths[1] < widths[2]);
});
