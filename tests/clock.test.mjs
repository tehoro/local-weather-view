import test from "node:test";
import assert from "node:assert/strict";
import { playbackClock } from "../web/view.mjs";

test("forecast time tracks real time across uneven animation frames", () => {
  for (const interval of [10, 20, 60]) {
    for (const speed of [1, 3, 5]) {
      const clock = playbackClock(interval);
      clock.start(0);
      let minutes = 0;
      for (let ms = 37; ms < 30000; ms += 37) {
        const fraction = clock.advance(ms, speed);
        if (fraction === 1) minutes += interval;
        else
          assert.ok(
            Math.abs(minutes + fraction * interval - (ms * 0.06) / speed) <
              1e-7,
          );
      }
    }
  }
});
test("six ten-minute intervals take three seconds, including resume", () => {
  const clock = playbackClock(10);
  clock.start(0);
  for (let i = 1; i <= 6; i++) assert.equal(clock.advance(i * 500, 3), 1);
  const resume = playbackClock(10, 0.4);
  resume.start(7000);
  assert.equal(resume.advance(7300, 3), 1);
  resume.start(18000);
  assert.equal(resume.advance(18250, 3), 0.5);
});
