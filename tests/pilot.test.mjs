import test from "node:test";
import assert from "node:assert/strict";
import { advance, deflection, flightStep } from "../pages/pilot.js";
const rest = () => ({ right: 0, forward: 0, up: 0, turn: 0 });
test("sticks centre cleanly and preserve diagonal direction at the rim", () => {
  assert.deepEqual(deflection(0.03, 0.04), [0, 0]);
  const [x, y] = deflection(3, -4);
  assert(Math.abs(x - 0.6) < 1e-9 && Math.abs(y + 0.8) < 1e-9);
  assert(deflection(0.5, 0)[0] < 0.5);
});
test("gentle turns scale equally left and right at all speeds", () => {
  for (const kph of [10,72,2000]) {
    for (const turn of [-1, -0.5, 0.5, 1]) {
      const v = rest();
      advance(v, { ...rest(), turn }, kph, 3);
      assert(Math.abs(v.turn - 19 * turn) < 1e-6);
      assert.equal(v.right, 0);
    }
  }
});
test("flight integrates consistently at different frame rates", () => {
  function run(fps) {
    const v = rest(),
      d = rest();
    for (let i = 0; i < fps; i++) {
      const move = advance(
        v,
        { right: 1, forward: 1, up: 1, turn: -1 },
        72,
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
test("diagonal speed respects the selected speed and release settles to hover", () => {
  for (const kph of [10,72,360,2000]) {
    const cap=kph/3.6;
    const v = rest();
    for (let i = 0; i < 60; i++)
      advance(v, { right: 1, forward: 1, up: -1, turn: 1 }, kph, 0.1);
    assert(Math.abs(Math.hypot(v.right, v.forward) - cap) < 1e-5);
    for (let i = 0; i < 20; i++) advance(v, rest(), kph, 0.1);
    assert.deepEqual(v, rest());
  }
});
test("full lift accelerates without overriding travel speed or yaw", () => {
  for (const fps of [15, 60]) {
    const v = rest(),
      held = { z: 0 };
    const run = (input, secs, cruise) => {
      let result;
      for (let i = 0; i < Math.round(fps * secs); i++)
        result = flightStep(
          v,
          held,
          { ...rest(), ...input },
          72,
          1 / fps,
          cruise,
        );
      return result;
    };
    const cmd = { forward: 1, right: 1, up: -1, turn: 1 };
    const start = run(cmd, 0.4).speed;
    assert(Math.hypot(start.forward, start.right) <= 20 && start.up >= -6);
    const fast = run(cmd, 5).speed;
    assert(Math.abs(Math.hypot(fast.forward, fast.right) - 20) < 0.001);
    assert(
      Math.abs(fast.up + 120) < 0.001 &&
        fast.turn === undefined &&
        v.turn <= 19,
    );
    const eased = run({ forward: 0.7 }, 0.2).speed;
    assert(eased.forward <= 20 && eased.up === 0);
    const locked = run({}, 6, fast).speed;
    assert(locked.forward === fast.forward && locked.up === 0);
    const stopped = run({}, 1 / fps);
    assert.equal(stopped.delta.forward, 0);
    assert.equal(stopped.delta.right, 0);
  }
});
test("small inputs stay precise and releasing full lift stops at once", () => {
  const v = rest(),
    held = { z: 0 };
  let result;
  for (let i = 0; i < 100; i++)
    result = flightStep(
      v,
      held,
      { ...rest(), forward: 0.6, up: 1 },
      360,
      0.1,
    );
  assert(result.speed.forward <= 60 && result.speed.up > 119);
  assert.deepEqual(flightStep(v, held, rest(), 360, 0.1).delta, rest());
});
