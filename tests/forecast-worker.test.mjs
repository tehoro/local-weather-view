import assert from "node:assert/strict";
import test from "node:test";
import worker from "../worker/fields.mjs";

test("hosted publishing key cannot change WRF or delete an index", async () => {
  const env = { FORECAST: "hosted", WRITE: "local", DATA: { put: () => ({ size: 1 }) } };
  const write = (path, token, method = "PUT") => worker.fetch(
    new Request("https://example.org/" + path, {
      method, headers: { Authorization: "Bearer " + token, "X-Checksum": "0".repeat(64) },
    }), env);
  assert.equal((await write("eu/2026121512/area.json", "hosted")).status, 200);
  assert.equal((await write("nz/latest.json", "hosted")).status, 403);
  assert.equal((await write("nz/latest.json", "local")).status, 200);
  assert.equal((await write("eu/latest.json", "hosted", "DELETE")).status, 403);
  assert.equal((await write("cams/latest.json", "unknown")).status, 403);
});

test("European two-degree tiles use all eight packs including west of Greenwich", async () => {
  for (const [model, x, part] of [["eu", -26, 5], ["eu", 14, 7], ["ch1", 7, 7], ["cams", 17, 1]]) {
    const name = x + "_46.bin";
    const env = { DATA: { get(key, {range}) {
      assert.equal(key, model + "/2026121512/grid/" + part + ".pack");
      if (range.offset === 0) return Response.json({[name]: [8192, 2]});
      assert.deepEqual(range, {offset: 8192, length: 2});
      return new Response("ok");
    } } };
    const response = await worker.fetch(new Request("https://example.org/" + model + "/2026121512/grid/" + name), env);
    assert.equal(await response.text(), "ok");
  }
});

test("uploads need a checksum and failures keep CORS headers", async () => {
  const env = { WRITE: "local", DATA: {
    put: () => { throw Error("checksum mismatch"); },
    get: () => { throw Error("storage offline"); },
  } };
  const put = (headers) => worker.fetch(new Request("https://example.org/ch1/2026121512/manifest.json", {
    method: "PUT", headers: { Authorization: "Bearer local", ...headers },
  }), env);
  assert.equal((await put({})).status, 400);
  assert.equal((await put({ "X-Checksum": "0".repeat(64) })).status, 400);
  const read = await worker.fetch(new Request("https://example.org/ch1/2026121512/grid/7_46.bin"), env);
  assert.equal(read.status, 500);
  assert.equal(read.headers.get("Access-Control-Allow-Origin"), "*");
  const wrong = await worker.fetch(new Request("https://example.org/ch1/latest.json", {
    method: "PUT", headers: { Authorization: "Bearer locaX", "X-Checksum": "0".repeat(64) },
  }), env);
  assert.equal(wrong.status, 403);
});
