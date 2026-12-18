import test from "node:test";
import assert from "node:assert/strict";
import { combine, validate } from "../pages/library.mjs";
import { reconcile } from "../pages/sync.mjs";

const view = {name:"Test",params:"lat=-41&lon=174&bearing=90&cycle=2026121800",offset:60};
const backup = (...views) => ({format:"LWV1",views});

test("import preserves direction and lead and skips duplicate locations with the same pose", async () => {
  const target = backup(view);
  const same = {...view,params:"lon=174&lat=-41&cycle=2026121812&bearing=90"};
  assert.equal(await combine(target,backup(same,{...view,offset:120},{...view,params:view.params.replace("90","91")})),2);
  assert.equal(target.views.length,3);
  assert.throws(()=>validate(backup({...view,params:"lat=0&lon=0&unknown=x"})));
});

test("private saved-view round trip preserves local removals", async () => {
  const records = new Map(), local = new Map();
  const db = {
    async fetchRecords({recordName}) {return {records:records.has(recordName)?[records.get(recordName)]:[]}},
    async saveRecords(r) {records.set(r.recordName,r);return {records:[r]}}
  };
  globalThis.localStorage = {getItem:k=>local.get(k),setItem:(k,v)=>local.set(k,v)};
  globalThis.window = new EventTarget();
  local.set("lwv.views.1", JSON.stringify([view]));
  await reconcile(db,"user");
  local.clear();
  await reconcile(db,"user");
  assert.deepEqual(JSON.parse(local.get("lwv.views.1")),[view]);
  local.set("lwv.views.1","[]");
  await reconcile(db,"user");
  assert.equal(local.get("lwv.views.1"),"[]");
  assert.equal(records.size,2);
});
