const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
export function surveyDetails([, , , , , end, start, gsd, title]) {
  const first = start || end;
  const date = !first
    ? "Not reported"
    : end > first
      ? dateFormat.formatRange(first, end)
      : dateFormat.format(first);
  const resolution = !(gsd > 0)
    ? "Not reported"
    : gsd < 1
      ? Number((gsd * 100).toPrecision(2)) + " cm/pixel"
      : Number(gsd.toPrecision(3)) + " m/pixel";
  return { title: title || "OpenAerialMap survey", date, resolution };
}
