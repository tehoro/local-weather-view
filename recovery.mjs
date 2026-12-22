// A lost device invalidates every WebGPU resource. Reopen the shareable
// camera once per tab, preserving a pending download for manual recovery.
export function recoverView(info, safe, url, browser = window) {
  if (!safe || info.reason === "destroyed") return false;
  try {
    const key = "lwv:gpu-retry", now = Date.now();
    const storage = browser.sessionStorage;
    const last = Number(storage.getItem(key));
    if (!Number.isFinite(last) || now - last < 90000) return false;
    const target = url();
    storage.setItem(key, String(now));
    if (storage.getItem(key) !== String(now)) return false;
    browser.history.replaceState(browser.history.state, "", target);
    browser.location.reload();
    return true;
  } catch {
    return false;
  }
}
