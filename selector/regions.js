// Coordinates and polygons are [latitude, longitude]. The NZ grid crosses 180°.
export function contains(points, lat, lon) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [y, x] = points[i],
      [y2, x2] = points[j];
    if (y > lat !== y2 > lat && lon < ((x2 - x) * (lat - y)) / (y2 - y) + x)
      inside = !inside;
  }
  return inside;
}

export function available(areas, lat, lon) {
  return ["cook", "nz", "iconz", "iconau", "ch", "eu", "hrrr", "amps"].filter(
    (key) =>
      areas[key] &&
      contains(areas[key], lat, key === "nz" && lon < 0 ? lon + 360 : lon),
  );
}

export function origin(run) {
  return Date.UTC(
    +run.slice(0, 4),
    +run.slice(4, 6) - 1,
    +run.slice(6, 8),
    +run.slice(8),
  );
}

export function validTime(run, step) {
  return origin(run.run) + step * (run.minutes || 60) * 60000;
}

export function nearest(run, target) {
  return run.steps.reduce((a, b) =>
    Math.abs(validTime(run, a) - target) <= Math.abs(validTime(run, b) - target)
      ? a
      : b,
  );
}
