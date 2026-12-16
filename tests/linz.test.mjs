import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker/linz.mjs";

const base = "https://lwv-linz.neilgordon.workers.dev/aerial/";
const tile = "14/16163/10226.webp";
const site = "https://localweatherview.neilgordon.me";
const env = { LINZ_API_KEY: "test-secret" };
function request(path = tile, Origin = site) {
  return worker.fetch(new Request(base + path, { headers: { Origin } }), env);
}
test("LINZ service limits origins, tile coordinates and formats", async () => {
  assert.equal((await request(tile, "https://other.example")).status, 403);
  for (const path of [
    tile + "?url=test",
    "14/1/2.webp",
    "17/16163/10226.webp",
    "14/16163/10226.jpg",
  ])
    assert.equal((await request(path)).status, 404);
});
test("LINZ returns only imagery and safe headers", async (t) => {
  const mock = t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(url.hostname, "basemaps.linz.govt.nz");
    assert.equal(url.searchParams.get("api"), env.LINZ_API_KEY);
    return new Response("tile", {
      headers: { "content-type": "image/webp", "X-Internal": env.LINZ_API_KEY },
    });
  });
  const result = await request();
  assert.equal(result.headers.get("access-control-allow-origin"), site);
  assert.equal(result.headers.get("X-Internal"), null);
  assert.equal(await result.text(), "tile");
  mock.mock.mockImplementation(
    async () => new Response(env.LINZ_API_KEY, { status: 403 }),
  );
  assert.equal(await (await request()).text(), "");
});
test("Both viewers can access wide imagery and only Local Weather View can access z18", async (t) => {
  const explore = "https://weatherexplorer.neilgordon.me";
  t.mock.method(globalThis, "fetch", async (_, init) => {
    assert.ok([site, explore].includes(init.headers.Origin));
    return new Response("tile", { headers: { "content-type": "image/webp" } });
  });
  const path = "10/1010/639.webp";
  for (const wide of [path, "12/4040/2556.webp"])
    assert.equal((await request(wide)).headers.get("access-control-allow-origin"), site);
  const detail = "18/258608/163616.webp";
  assert.equal((await request(detail)).status, 200);
  assert.equal((await request(detail, explore)).status, 404);
  assert.equal(
    (await request(path, explore)).headers.get("access-control-allow-origin"),
    explore,
  );
  assert.equal((await request(path, explore)).status, 200);
});

test("rate-limited clients get 429 before any upstream request", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response(null));
  const env = { LINZ_API_KEY: "key", LIMIT: { limit: async () => ({ success: false }) } };
  const response = await worker.fetch(new Request("https://example.org/aerial/14/16158/10225.webp", {
    headers: { Origin: "https://localweatherview.neilgordon.me" },
  }), env);
  assert.equal(response.status, 429);
  assert.equal(fetch.mock.callCount(), 0);
});
