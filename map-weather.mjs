import {weatherText} from "./meteogram.js?v=1e3b83b6a825";

// Lighter tones indicate lower rates. The surface wash sits over cloud.
function paint(image,options,first){
  const {width,height,sums}=image;
  const canvas=document.createElement("canvas");
  canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext("2d"), pixels=ctx.createImageData(width,height);
  const out=pixels.data;
  let missing=0;
  for(let i=0;i<width*height;i++){
    const r=sums[i*3],s=sums[i*3+1],c=sums[i*3+2],j=i*4;
    const wet=options.rain && !first, total=r+s;
    const unavailable=(wet && !Number.isFinite(total)) || (options.cloud && !Number.isFinite(c));

    if(options.cloud && c>.01){
      out[j]=242;out[j+1]=246;out[j+2]=255;out[j+3]=200*c;
    }
    if(wet && total>.025){
      const mix=s/total, strength=Math.min(1,Math.log1p(total*3)/Math.log(25));
      // Fade drizzle into the cloud wash without punching holes in it.
      const t=Math.min(1,(total-.025)/.075);
      const a=(125+130*strength)*t,b=out[j+3]*(1-t);
      out[j]=((29+124*mix-23*strength)*a+out[j]*b)/(a+b);
      out[j+1]=((162-96*mix-62*strength)*a+out[j+1]*b)/(a+b);
      out[j+2]=((255-32*strength)*a+out[j+2]*b)/(a+b);
      out[j+3]=a+b;
    }
    if(unavailable){
      missing++;
      if(!out[j+3] || (i%width+Math.floor(i/width))%10<3){
        out[j]=52;out[j+1]=66;out[j+2]=82;
        out[j+3]=(i%width+Math.floor(i/width))%10<3 ? 95 : 28;
      }
    }
  }
  ctx.putImageData(pixels,0,0);
  return {canvas,missing};
}

export function weatherLayers({L,map,$,presented,inside,area}){
  const panel=$("navWeather"),clock=$("navTime"),status=$("navStatus"),sample=$("navSample");
  const pane=map.createPane("weather");
  pane.style.cssText="z-index:320;pointer-events:none";
  const opacity=$("navOpacity");
  opacity.oninput=()=>{pane.style.opacity=opacity.value/100;};
  opacity.oninput();
  let worker,session,options,point,timer,id=0,image,initial,first;
  let frame,requested,zooming=false;
  // A pan already translates the parent map pane. During a pinch Leaflet
  // also changes the projected pixel origin and scale at fractional zooms.
  // Move the existing bitmap in that same coordinate system each frame.
  function position(){
    if(!frame)return;
    const scale=map.getZoomScale(map.getZoom(),frame.zoom);
    const offset=frame.origin.multiplyBy(scale).subtract(map.getPixelOrigin());
    L.DomUtil.setTransform(frame.canvas,offset,scale);
  }
  function zoomStart(){zooming=true;}
  const pressed=k=>$(k).getAttribute("aria-pressed")==="true";
  function pin(ll){
    point=ll;
    sample.textContent="";
    if(!ll || !session)return;
    if(!inside(ll)){sample.textContent="No forecast here";return;}
    if(!image)return;
    const {bounds}=frame;
    ll=L.latLng(ll.lat,ll.lng+360*Math.round((bounds.getCenter().lng-ll.lng)/360));
    if(!bounds.contains(ll))return;
    const {samples}=image;
    const km=session.m.km||session.m.spacingKm||1;
    let j=-1,limit=(.94*km)**2;
    const scale=111.32*Math.cos(ll.lat*Math.PI/180);
    for(let i=0;i<samples.length;i+=8){
      const d=((samples[i+6]-ll.lat)*111.16)**2+((samples[i+7]-ll.lng)*scale)**2;
      if(d<limit){limit=d;j=i;}
    }
    if(!(j>=0)){sample.textContent="No data here";return;}
    const row=samples.subarray(j,j+6),parts=[];
    if(options.rain && Number.isFinite(row[0])){
      const w=weatherText(row);
      parts.push(w.temp,w.wind);
      if(!first)parts.push("Rain "+w.rain,"Snow "+w.snow);
    }
    if(options.cloud && Number.isFinite(row[5]))parts.push("Cloud est. "+Math.round(100*row[5])+"%");
    sample.textContent=parts.join(" · ")||"No data here";
  }
  function clip(){
    const outline=area();
    if(!frame || !outline?.length)return;
    const {canvas,size,zoom,origin}=frame;
    const ctx=canvas.getContext("2d");
    ctx.save();
    ctx.scale(canvas.width/size.x,canvas.height/size.y);
    ctx.beginPath();
    ctx.rect(0,0,size.x,size.y);
    for(const [i,ll] of outline.entries()){
      const {x,y}=map.project(ll,zoom).subtract(origin);
      if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
    }
    ctx.closePath();
    ctx.clip("evenodd");
    ctx.clearRect(0,0,size.x,size.y);
    ctx.fillStyle="#2a415427";
    ctx.fillRect(0,0,size.x,size.y);
    ctx.beginPath();
    for(let x=0;x<size.x+size.y;x+=18){
      ctx.moveTo(x,0);ctx.lineTo(x-size.y,size.y);
    }
    ctx.strokeStyle="#2a415453";ctx.lineWidth=4;ctx.stroke();
    ctx.restore();
  }
  let loadedStep,queued,previewTimer,inFlight=false;
  function clearQueue(){
    clearTimeout(previewTimer);
    previewTimer=null;queued=null;
  }
  function reset(keep=false){
    clearTimeout(timer);
    inFlight=false;
    id++;
    requested=null;
    if(!keep){frame=image=null;pane.replaceChildren();}
  }
  async function update(){
    if(zooming)return;
    const token=id;
    try {
      inFlight=true;
      timer=null;
      const {step,f,m,model}=session;
      const local=session.local && (!worker || (options.rain && loadedStep!==step))
        ? await session.local(step,!worker).catch(()=>null) : null;
      if(id!==token || zooming)return;
      if(loadedStep!==step)loadedStep=local ? step : undefined;
      if(!worker){
        initial={m,model};
        worker=new Worker(new URL("./map-weather-worker.mjs?v=1e3b83b6a825",import.meta.url),{type:"module"});
        worker.onerror=()=>{unavailable("Weather unavailable");worker?.terminate();worker=null;};
        worker.onmessage=({data})=>{
          if(data.id!==id)return;
          if(data.progress){status.textContent="Loading "+data.progress+" / "+data.total;return;}
          inFlight=false;
          if(data.message){unavailable(data.message);return;}
          first=!!session.m.km && session.step===0;
          clock.textContent=label(session);
          image=data.image;
          const {canvas,missing}=paint(image,options,first);
          const {size}=requested;
          canvas.style.width=size.x+"px";canvas.style.height=size.y+"px";
          canvas.style.transformOrigin="0 0";
          frame={...requested,canvas};
          position();
          pane.replaceChildren(canvas);
          clip();
          panel.dataset.stats=JSON.stringify(data.stats);
          const messages=[];
          if(first && options.rain)messages.push("No rates at run start");
          if(data.missed)messages.push("Some tiles unavailable");
          if(missing)messages.push(missing===image.sums.length/3?"No data here":"Hatched · no data");
          status.textContent=messages.join(" · ");
          pin(point);
          presented(!data.missed && missing<image.sums.length/3);
          if(queued)schedulePreview();
        };
      }
      // The map may have moved by the time this particular raster arrives.
      const bounds=map.getBounds();
      requested={bounds,zoom:map.getZoom(),origin:map.getPixelBounds().min,size:map.getSize()};
      worker.postMessage({id,initial,step,f,local,options,bounds:{
        west:bounds.getWest(),east:bounds.getEast(),south:bounds.getSouth(),north:bounds.getNorth()
      }});
      initial=null;
    }catch{if(id===token)unavailable("Weather unavailable");}
  }
  function unavailable(message){
    reset();
    clock.textContent=label(session);
    sample.textContent="";
    status.textContent=message;
    presented(false);
    if(queued)schedulePreview();
  }
  function label({m,clock,fieldTime}){
    const run=String(m.run);
    return clock+(fieldTime && options.rain?" · Surface "+fieldTime:"")+
      (/^\d{10}$/.test(run)?" · Run "+run.slice(6,8)+"/"+run.slice(4,6)+" "+run.slice(8)+" UTC":"");
  }
  // Sample a long drag at most once per 100 ms, with one unfinished frame
  // at most. On release, skip directly to the final requested step.
  function schedulePreview(){
    if(!inFlight && !previewTimer)previewTimer=setTimeout(settle,100);
  }
  function preview(config,dragging=false){
    queued=config;
    if(dragging)schedulePreview();
    else settle();
  }
  function settle(){
    if(!queued || !session)return;
    session=queued;
    clearQueue();
    if(inFlight)worker?.postMessage({cancel:true});
    // Keep the last rendered frame, its timestamp and its pin values together.
    reset(true);
    delete panel.dataset.stats;
    status.textContent="Updating…";
    timer=setTimeout(update,0);
  }
  function refresh(event){
    if(queued)session=queued;
    clearQueue();
    // Keep coverage anchored through the snap and the replacement fetch.
    zooming=false;
    const keep=!!event && !!frame;
    reset(keep);
    if(keep)position();
    else clock.textContent=label(session);
    delete panel.dataset.stats;
    status.textContent="Loading weather…";
    // Wait for consecutive pan or zoom events. Layer taps should respond immediately.
    timer=setTimeout(update,event ? 165 : 0);
  }
  function open(config,ll){
    const start=!session;
    clearQueue();
    session=config;
    point=ll;
    options={rain:pressed("navRain"),cloud:pressed("navCloud")};
    const {m}=session;
    $("navCloudKey").hidden=!options.cloud;
    $("navRainKey").hidden=$("navSnowKey").hidden=!options.rain;
    clock.textContent=label(session);
    panel.hidden=clock.hidden=false;
    if(start){
      map.on("zoomstart",zoomStart);
      map.on("zoom viewreset",position);
      map.on("moveend",refresh);
      const regional=Math.max(m.km?8:m.tileDegrees>=2?9:10,11-Math.round(Math.log2(m.km||m.spacingKm||1)));
      if(map.getZoom()>regional)map.setZoom(regional,{animate:false});
    }
    refresh();
  }
  function close(){
    clearQueue();
    delete panel.dataset.stats;
    session=point=initial=null;loadedStep=undefined;
    sample.textContent="";
    reset();
    zooming=false;
    map.off("zoomstart",zoomStart);
    map.off("zoom viewreset",position);
    map.off("moveend",refresh);
    worker?.terminate();worker=null;
    panel.hidden=clock.hidden=true;
  }
  return {open,close,pin,clip,preview,settle};
}
