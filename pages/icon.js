// Deployment opt-in. Only the publisher changes latest.json. An open view
// reads all fields from the immutable cycle selected on the map.
export const roots = { ch: "", eu: "" };
export const archive = "2026121300";
async function json(path) {
  const response = await fetch(path, {
    cache: "no-cache",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok)
    throw Error("Forecast unavailable. Choose another run on the map.");
  return response.json();
}

export async function iconRun(model, run, root = roots[model]) {
  const demo = model === "ch" && run === archive;
  if (!/^\d{10}$/.test(run) || (!demo && !root))
    throw Error("This forecast is unavailable. Choose a run on the map.");
  const base = demo ? "weather/" : root + run + "/";
  const manifest = await json(
    demo ? "weather/manifest.json" : base + "manifest.json",
  );
  if (
    manifest.run !== run ||
    !manifest.steps?.length ||
    !manifest.tiles?.length ||
    manifest.steps.some(
      (k, i, a) => !Number.isInteger(k) || (i && k !== a[i - 1] + 1),
    ) ||
    (manifest.minutes ?? 60) !== 60 ||
    manifest.km ||
    (model === "eu" && !(manifest.spacingKm > 0 && manifest.levels > 1))
  )
    throw Error("Inconsistent forecast manifest. Choose another run.");
  return { ...manifest, base };
}

export async function iconRuns(model, root = roots[model]) {
  const runs = [];
  if (root) {
    try {
      const { run, previous } = await json(root + "latest.json");
      const cycles = [...new Set([run, previous].filter(Boolean))];
      const available = await Promise.allSettled(
        cycles.map((k) => iconRun(model, k, root)),
      );
      for (const item of available)
        if (item.status === "fulfilled") runs.push(item.value);
    } catch (e) {
      if (model === "eu") throw e;
    }
  }
  if (model === "ch" && !runs.some((m) => m.run === archive)) {
    try {
      runs.push(await iconRun("ch", archive));
    } catch (e) {
      if (!runs.length) throw e;
    }
  }
  if (!runs.length) throw Error("No complete ICON run available.");
  return runs;
}
