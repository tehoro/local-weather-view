// A tab remembers only the UTC day it was counted. Never send a session ID.
function allowed() {
  if (location.origin !== "https://localweatherview.neilgordon.me" ||
      navigator.webdriver || navigator.globalPrivacyControl || navigator.doNotTrack === "1" ||
      new URLSearchParams(location.search).has("study")) return false;
  return true;
}
function send(event) {
  fetch("https://lwv-counts.neilgordon.workers.dev/count", {
    method: "POST", credentials: "omit", referrerPolicy: "no-referrer",
    keepalive: true, body: JSON.stringify(event),
  }).catch(() => {});
}
export function countPhoton(outcome) {
  if (!allowed()) return;
  const known = ["ok", "cancelled", "throttled", "failed"].includes(outcome);
  send([known ? "photon." + outcome : "photon"]);
}
export function countVisit(scene) {
  if (!allowed()) return;
  const day = new Date().toISOString().slice(0, 10);
  let visit = false;
  try {
    if (sessionStorage.getItem("lwv.visitDay") !== day) {
      sessionStorage.setItem("lwv.visitDay", day);
      visit = true;
    }
  } catch { /* With storage disabled only count model opens. */ }
  if (!scene && !visit) return;
  const model = scene?.km ? "wrf" + scene.km : scene?.model;
  // Reduce the selected destination to a 0.05° grid before sending.
  const event = scene ? [model, Math.round(scene.lat * 20), Math.round(scene.lon * 20)] : [];
  send([Number(visit), ...event]);
}
