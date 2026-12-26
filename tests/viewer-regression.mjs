// Exercise local Pages output in Chrome. Forecast, terrain and imagery data
// still come from their ordinary providers. No publication or usage counts.
import {chromium} from "playwright-core";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import {resolve,sep} from "node:path";

const root=resolve(process.env.LWV_SITE_DIR || "dist/site");
const scenes=[
  ["Queenstown","icon=nz&lat=-45.031&lon=168.662&axis=110&height=250&pitch=5","woods-storm"],
  ["Zermatt","lat=46.0207&lon=7.7491&axis=245&height=30&pitch=8","ray"],
  ["Wellington","icon=nz&enhancedClouds=0&lat=-41.2848&lon=174.7795&axis=160&height=120","woods-ray"],
  ["Adriatic","icon=eu&lat=42.81&lon=17.089&axis=16&height=6000","storm"],
  ["Tokyo","global=1&noon=1&lat=35.68&lon=139.69&axis=250&height=200","ray"],
];
for (const name of process.argv.slice(2)) assert.ok(scenes.some(s=>s[0]===name),"Unknown scene "+name);
const browser=await chromium.launch({channel:"chrome",args:["--enable-gpu"]});
try {
 for(const [name,query,variant] of scenes){
  if(process.argv.length>2 && !process.argv.includes(name))continue;
  const page=await browser.newPage({viewport:{width:1024,height:768},hasTouch:true});
  page.setDefaultTimeout(15000);
  const errors=[],shaders=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{if(/GPUValidationError|invalid bind group|Using full cloud detail/i.test(m.text()))errors.push(m.text())});
  await page.route("https://lwv-counts.neilgordon.workers.dev/**",r=>r.fulfill({status:204}));
  const origin="https://viewer.test/";
  await page.route(origin+"**",route=>{
    const file=resolve(root,new URL(route.request().url()).pathname.slice(1));
    if(file.endsWith(".wgsl"))shaders.push(file);
    if(!file.startsWith(root+sep)||!existsSync(file))return route.fulfill({status:404});
    if(name==="Wellington" && file===resolve(root,"app.js")){
      // Observe the phase passed to the water shader without exposing a test API.
      const body=readFileSync(file,"utf8").replace("waves=sea.frame(",
        "(window.waveSamples??=[]).push({playing,waveClock,w}); waves=sea.frame(");
      return route.fulfill({body,contentType:"text/javascript"});
    }
    return route.fulfill({path:file});
  });
  try{
    await page.goto(origin+"view.html?name="+name+"&step=10&"+query);
    await page.waitForFunction(()=>document.querySelector("#snapshot")?.disabled===false,null,{timeout:45000});
    assert.ok(shaders.includes(resolve(root,variant+".wgsl")),shaders.join(","));
    const toggle=async id=>{
      const before=await page.isChecked(id);
      await page.evaluate(id=>document.querySelector(id).click(),id);
      assert.equal(await page.isChecked(id),!before);
    };
    assert.ok(await page.isHidden("#layerRow"));
    await page.tap("#layersSwitch");
    const layer=async (id,input)=>{
      const previous=await page.isChecked(input);
      await page.tap(id);
      assert.equal(await page.isChecked(input),!previous);
      assert.equal(await page.getAttribute(id,"aria-pressed"),String(!previous));
      await toggle(input);
      assert.equal(await page.getAttribute(id,"aria-pressed"),String(previous));
    };
    assert.equal(await page.isChecked("#nightSky"),true);
    assert.equal(await page.getAttribute("#starsSwitch","aria-pressed"),"true");
    assert.equal(await page.inputValue("#nightMode"),"eye");
    await layer("#starsSwitch","#nightSky");
    await layer("#lightsSwitch","#artificialLights");
    if(variant.startsWith("woods"))await layer("#treesSwitch","#showTrees");
    if(name==="Wellington")await layer("#buildingsSwitch","#buildings");
    if(name!=="Tokyo"){
      for(const expected of ["false","true"]){
        await page.tap("#skySwitch");
        await page.waitForFunction(value=>document.querySelector("#skySwitch").getAttribute("aria-pressed")===value,expected);
      }
    }
    await page.tap("#nameSwitch");
    assert.equal(await page.getAttribute("#nameSwitch","aria-pressed"),"true");
    if(name==="Queenstown"){
      await page.waitForFunction(()=>document.querySelector("#landmarks")?.childElementCount>0);
    }
    if(name==="Wellington"){
      if(!await page.isChecked("#waterMotion"))await toggle("#waterMotion");
      assert.equal(await page.inputValue("#quality"),"auto");
    }
    const before=await page.inputValue("#progress");
    await page.tap("#play");
    await page.waitForFunction(v=>document.querySelector("#progress").value!==v,before);
    await page.waitForTimeout(800);
    await page.tap("#play");
    if(name==="Wellington"){
      await page.waitForFunction(()=>window.waveSamples?.some(s=>s.playing && s.waveClock>0));
      await page.waitForFunction(()=>window.waveSamples.at(-1).w===1920 && !window.waveSamples.at(-1).playing);
      const frozen=await page.evaluate(()=>window.waveSamples.at(-1).waveClock);
      await page.waitForTimeout(500);
      // Force another redraw with animation enabled while the forecast is paused.
      const count=await page.evaluate(()=>{
        const before=window.waveSamples.length;
        document.querySelector("#quality").dispatchEvent(new Event("change"));
        return before;
      });
      await page.waitForFunction(n=>window.waveSamples.length>n,count);
      assert.equal(await page.evaluate(()=>window.waveSamples.at(-1).waveClock),frozen);
      assert.equal(await page.evaluate(()=>document.querySelector("#view").width),1920);
    }
    assert.ok(await page.isVisible("#layerRow"));
    await page.tap("#layersSwitch");
    assert.ok(await page.isHidden("#layerRow"));
    assert.equal(await page.getAttribute("#nameSwitch","aria-pressed"),"true");
    const target=await page.evaluate(()=>{
      const bar=document.querySelector("#progress");
      bar.value=Number(bar.value)+3;
      for(const event of ["input","change"])bar.dispatchEvent(new Event(event,{bubbles:true}));
      return bar.value;
    });
    await page.waitForFunction(v=>!document.querySelector("#progress").disabled && document.querySelector("#progress").value===v,target);
    await page.tap("#snapshot");
    const [download]=await Promise.all([page.waitForEvent("download"),page.tap("#savePhoto")]);
    const bytes=readFileSync(await download.path());
    const spread=await page.evaluate(async base64=>{
      const img=new Image();
      img.src="data:image/png;base64,"+base64;
      await img.decode();
      const c=document.createElement("canvas");c.width=96;c.height=54;
      const ctx=c.getContext("2d");
      ctx.drawImage(img,0,0,96,54);
      // Ignore the footer. Captions can make blank exports look valid.
      const a=ctx.getImageData(0,0,96,40).data;
      const light=[];
      for(let i=0;i<a.length;i+=4)light.push((a[i]+2*a[i+1]+a[i+2])/4);
      light.sort((a,b)=>a-b);
      return light[Math.floor(.99*light.length)]-light[Math.floor(.01*light.length)];
    },bytes.toString("base64"));
    assert.ok(spread>3,"blank snapshot");
    assert.deepEqual(errors,[]);
    assert.equal(await page.textContent("#msg"),"");
    console.log("PASS",name,variant,bytes.length,"bytes, range",spread);
  }catch(e){
    console.error("FAIL",name,e.message.slice(0,330),errors.slice(0,2),await page.textContent("#msg",{timeout:500}).catch(()=>""));
    process.exitCode=1;
  }finally{await page.close()}
 }
}finally{await browser.close()}
