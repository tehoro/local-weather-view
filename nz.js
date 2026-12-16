// Pin both grids to one forecast snapshot per navigation. Public data live
// separately from the UI so publishing a forecast never rebuilds the app.
const root = "https://lwv-fields.neilgordon.workers.dev/nz/";
export async function dataset(requested) {
  const r = await fetch(
    root + "latest.json?v=" + Math.floor(Date.now() / 180000),
    { cache: "no-store" },
  );
  if (!r.ok) throw Error("NZ forecast index unavailable. Reload to retry.");
  const { run, previous, hours, previousHours, minutes, previousMinutes } =
    await r.json();
  const cycle =
    requested && requested === previous && previous !== "2026121218"
      ? previous
      : run;
  if (!/^\d{10}$/.test(cycle)) throw Error("Invalid forecast cycle");
  const end = cycle === run ? hours : previousHours;
  if (end != null && !(Number.isInteger(end) && end >= 30 && end <= 54))
    throw Error("Invalid forecast length");
  return {
    cycle,
    latest: run,
    previous,
    base:
      root +
      cycle +
      "/" +
      ((cycle === run ? minutes : previousMinutes) === 20 ? "m20/" : "") +
      (end ? "h" + end + "/" : ""),
  };
}
