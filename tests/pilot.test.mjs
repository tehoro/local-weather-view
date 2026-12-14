import test from "node:test";
import assert from "node:assert/strict";
import { advance, deflection } from "../pages/pilot.js";
const rest = () => ({ right: 0, forward: 0, up: 0, turn: 0 });
test("sticks centre cleanly and preserve diagonal direction at the rim", () => {
  assert.deepEqual(deflection(0.03, 0.04), [0, 0]);
  const [x, y] = deflection(3, -4);
  assert(Math.abs(x - 0.6) < 1e-9 && Math.abs(y + 0.8) < 1e-9);
  assert(deflection(0.5, 0)[0] < 0.5);
});
test("flight integrates consistently at different frame rates", () => {
  function run(fps) {
    const v = rest(),
      d = rest();
    for (let i = 0; i < fps; i++) {
      const move = advance(
        v,
        { right: 1, forward: 1, up: 1, turn: -1 },
        "normal",
        1 / fps,
      );
      for (const k of Object.keys(d)) d[k] += move[k];
    }
    assert(d.turn < 0 && d.up > 0 && d.right > 0 && d.right === d.forward);
    return d;
  }
  const a = run(15),
    b = run(60);
  for (const k of Object.keys(a)) assert(Math.abs(a[k] - b[k]) < 1e-9);
});
test("diagonal speed respects each preset and release settles to hover", () => {
  for (const [mode, cap] of Object.entries({
    cine: 5,
    normal: 20,
    explore: 100,
  })) {
    const v = rest();
    for (let i = 0; i < 60; i++)
      advance(v, { right: 1, forward: 1, up: -1, turn: 1 }, mode, 0.1);
    assert(Math.abs(Math.hypot(v.right, v.forward) - cap) < 1e-5);
    for (let i = 0; i < 20; i++) advance(v, rest(), mode, 0.1);
    assert.deepEqual(v, rest());
  }
});
