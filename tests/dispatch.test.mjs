import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker, { model } from "../worker/dispatch.mjs";

const env = {
  GITHUB_TOKEN: "test-token",
  REPO: "tehoro/local-weather-view",
  WORKFLOW: "forecast.yml",
  BRANCH: "main",
};
const crons = (path) =>
  [...readFileSync(path, "utf8").matchAll(/'([\d,* ]+)'|"([\d,* ]+)"/g)]
    .map((m) => m[1] || m[2])
    .filter((c) => c.trim().split(/\s+/).length === 5);

test("Cloudflare and GitHub schedules match and each names a model", () => {
  const cloudflare = crons("worker/dispatch.toml");
  assert.deepEqual(cloudflare, [...crons(".github/workflows/forecast.yml"), ...crons(".github/workflows/hrrr.yml")]);
  assert.deepEqual(cloudflare.map(model), ["eu", "ch1", "cams", "iconz", "hrrr"]);
});

test("a scheduled event dispatches its model on main", async (t) => {
  const mock = t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(
      url,
      "https://api.github.com/repos/tehoro/local-weather-view/actions/workflows/forecast.yml/dispatches",
    );
    assert.equal(init.method, "POST");
    assert.equal(init.headers.Authorization, "Bearer test-token");
    assert.deepEqual(JSON.parse(init.body), { ref: "main", inputs: { model: "ch1" } });
    return new Response(null, { status: 204 });
  });
  t.mock.method(console, "log", () => {});
  await worker.scheduled({ cron: "37 2,3,4,6,9,14,15,16,18,21 * * *" }, env);
  assert.equal(mock.mock.callCount(), 1);
});

test("dispatch failures and missing setup fail the invocation", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    new Response('{"message":"Bad credentials"}', { status: 401 }),
  );
  await assert.rejects(
    worker.scheduled({ cron: "17 4 * * *" }, env),
    /refused eu dispatch: 401 .*Bad credentials/,
  );
  await assert.rejects(
    worker.scheduled({ cron: "17 4 * * *" }, { ...env, GITHUB_TOKEN: "" }),
    /GITHUB_TOKEN/,
  );
  await assert.rejects(worker.scheduled({ cron: "5 4 * * *" }, env), /No model/);
});

test("HRRR dispatch uses its own workflow with the normal retention policy", async t => {
  const mock = t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.ok(url.endsWith("/workflows/hrrr.yml/dispatches"));
    assert.deepEqual(JSON.parse(init.body), {ref:"main",inputs:{}});
    return new Response(null,{status:204});
  });
  t.mock.method(console, "log", () => {});
  await worker.scheduled({cron:"13 2 * * *"},env);
  assert.equal(mock.mock.callCount(),1);
});
