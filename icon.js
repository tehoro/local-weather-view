// Deployment opt-in. Only the publisher changes latest.json. An open view
// reads all fields from the immutable cycle selected on the map.
export const roots = {"amps":"https://lwv-fields.neilgordon.workers.dev/amps/","hrrr":"https://lwv-fields.neilgordon.workers.dev/hrrr/","iconau":"https://lwv-fields.neilgordon.workers.dev/iconau/","iconz":"https://lwv-fields.neilgordon.workers.dev/iconz/","preview":"","ch":"https://lwv-fields.neilgordon.workers.dev/ch1/","eu":"https://lwv-fields.neilgordon.workers.dev/eu/"};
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
  // The demonstration archive lives with the live runs in R2. Local builds
  // without a data root still read a copy in weather/.
  const base = demo && !root ? "weather/" : root + run + "/";
  const manifest = await json(base + "manifest.json" + (model==="amps" ? "?erebus=1" : ""));
  if (
    manifest.run !== run ||
    !manifest.steps?.length ||
    !manifest.tiles?.length ||
    manifest.steps.some(
      (k, i, a) => !Number.isInteger(k) || (i && k !== a[i - 1] + 1),
    ) ||
    (manifest.minutes ?? 60) !== 60 ||
    manifest.km ||
    (model === "amps" && (manifest.model !== "amps" || manifest.spacingKm !== .89 ||
      manifest.levels !== 18 || manifest.steps[0] !== 1 || manifest.steps.at(-1) !== 39)) ||
    (model === "hrrr" && (manifest.model !== "hrrr" || manifest.spacingKm !== 3 ||
      manifest.levels !== 50 || manifest.steps[0] !== 1 || manifest.steps.at(-1) !== 36)) ||
    (["iconz", "iconau"].includes(model) && (manifest.model !== (model === "iconau" ? "icon-au" : "icon-nz") || manifest.levels !== 74 || manifest.spacingKm !== 13 || manifest.steps[0] !== 1 || manifest.steps.at(-1) !== 36)) ||
    (model !== "ch" && !(manifest.spacingKm > 0 && manifest.levels > 1))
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
      if (model !== "ch") throw e;
    }
  }
  if (model === "ch" && !runs.some((m) => m.run === archive)) {
    try {
      runs.push(await iconRun("ch", archive, root));
    } catch (e) {
      if (!runs.length) throw e;
    }
  }
  if (!runs.length) throw Error("No complete ICON run available.");
  return runs;
}

// Do not pair different initialisations even if their valid times coincide.
// Keep the original manifests for decoding surface series and wind strides.
export function pairRuns(ch, eu, preview = false) {
  return ch.flatMap((left) => {
    const right = eu.find((m) => m.run === left.run);
    if (!right || left.run === archive || left.steps[0] !== right.steps[0])
      return [];
    const steps = left.steps.filter((k) => right.steps.includes(k));
    return steps.length
      ? [{ run: left.run, steps, ch: left, eu: right, preview }]
      : [];
  });
}

export async function pairedRuns(preview = false) {
  const root = (model) =>
    preview ? roots.preview + model + "/" : roots[model];
  if (preview && !roots.preview) throw Error("Preview unavailable");
  const lists = await Promise.all(
    ["ch", "eu"].map((model) => iconRuns(model, root(model)).catch(() => [])),
  );
  const matches = pairRuns(...lists, preview);
  if (!matches.length && !preview && roots.preview) return pairedRuns(true);
  if (!matches.length)
    throw Error(
      "Waiting for a complete run shared by both models. Reload to check again.",
    );
  return matches;
}

export async function pairedRun(run, preview) {
  if (preview && !roots.preview) throw Error("Preview unavailable");
  const [left, right] = await Promise.all(
    ["ch", "eu"].map((model) =>
      iconRun(model, run, preview ? roots.preview + model + "/" : roots[model]),
    ),
  );
  const [pair] = pairRuns([left], [right], preview);
  if (!pair) throw Error("The two models have no common hours.");
  return pair;
}
