import test from "node:test";
import assert from "node:assert/strict";
import {recoverView} from "../web/recovery.mjs";
test("loss retries once with current view and cannot loop or interrupt export",()=>{
  let last, reloads=0, target;
  const browser={
    sessionStorage:{getItem:()=>last||null, setItem:(_,s)=>last=s},
    history:{replaceState:(_,title,url)=>target=url},
    location:{reload:()=>++reloads},
  };
  const url=()=>"?step=6&minute=8&bearing=150";
  assert.equal(recoverView({reason:"destroyed"},true,url,browser),false);
  assert.equal(recoverView({},false,url,browser),false);
  assert.equal(recoverView({},true,url,browser),true);
  assert.equal(target,url());
  assert.equal(recoverView({},true,url,browser),false);
  assert.equal(reloads,1);
  last=String(Date.now()-100000);
  assert.equal(recoverView({},true,url,browser),true);
  assert.equal(recoverView({},true,url,{get sessionStorage(){throw Error()}}),false);
});
