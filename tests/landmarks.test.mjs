import test from "node:test";
import assert from "node:assert/strict";
import { position, project, layout } from "../pages/landmarks.js";

const view = {
  x: 0,
  y: 0,
  z: 1,
  w: 1400,
  h: 800,
  fov: Math.PI / 2,
  pitch: 0,
  turn: 0,
};
test("Geneva to Mont Blanc projects at the southeast skyline", () => {
  const p = position(
    { lat: 46.23028, lon: 6.15337, bearing: 128.6 },
    45.833,
    6.864,
  );
  assert(p.x > 69 && p.x < 72 && Math.abs(p.y) < 1);
  const pixel = project({ ...p, z: 4.8 - p.x ** 2 / 12742 }, view);
  assert(Math.abs(pixel.x - 700) < 12 && pixel.y < 370);
  assert.equal(project({ ...p, z: 4.8 }, { ...view, turn: Math.PI }), null);
});
test("names share six slots, avoid controls and keep existing labels on small turns", () => {
  const points = Array.from({ length: 10 }, (_, i) => ({
    name: String(i),
    rank: i,
    peak: i % 2 === 0,
    x: 10,
    y: i * 1.8 - 8,
    z: 1,
    width: 70,
    visible: true,
  }));
  const first = layout(points, view, new Map(), []);
  assert.equal(first.size, 6);
  const next = layout(points, { ...view, turn: 0.001 }, first, []);
  assert.deepEqual([...next.keys()], [...first.keys()]);
  const blocked = [{ top: 300, bottom: 430, left: 0, right: 700 }];
  points[0].visible = false;
  const rest = layout(points, view, next, blocked);
  assert(!rest.has(points[0]));
  assert([...rest.values()].every((p) => p.x > 735));
  assert(layout(points, { ...view, w: 390 }, first, []).size <= 2);
});
