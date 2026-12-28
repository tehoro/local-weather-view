// Keep independent budgets for steady playback and active camera motion.
// A resize has a real cost. Require several consistent windows before raising quality.
export function motionController(target=20, limit=1080, floor=320) {
  const cruise={width:720, samples:[], last:0, fast:0, changed:0, target, limit};
  function reset(){
    cruise.fast=cruise.last=0;
    cruise.samples=[];
  }
  function steer(ms, now, gpuMs=0){
    const c=cruise, gap=now-c.last;
    c.last=now;
    if(gap>1000 || gap<=0){c.samples=[];c.fast=0;return}
    if(now-c.changed<350 || !Number.isFinite(ms) || ms<=0)return;
    // Fast reduction for overload, slower growth to avoid resolution hunting.
    const budget=1000/c.target;
    const cost=Math.max(ms,gpuMs);
    c.samples.push([cost,gap]);
    const n=cost>1.5*budget?4:8;
    if(c.samples.length<n)return;
    const sort=i=>c.samples.map(v=>v[i]).sort((a,b)=>a-b);
    const mid=Math.floor(c.samples.length/2);
    const load=sort(0)[mid], cadence=sort(1)[mid];
    c.samples=[];
    const pressure=Math.max(load,Math.min(cadence,1.2*load))/budget;
    let next=c.width;
    if(pressure>1.06){
      next=Math.max(floor,16*Math.floor(c.width*Math.max(.62,Math.min(.93,Math.sqrt(.90/pressure)))/16));
      c.fast=0;
    }else if(pressure<.78 && cadence<budget*1.06){
      if(++c.fast>=4 && now-c.changed>1450){
        const cap=c.target===20 && pressure<.50?c.limit:Math.min(1080,c.limit);
        next=Math.min(cap,8*Math.round(c.width*Math.min(1.17,Math.sqrt(.88/pressure))/8));
        c.fast=0;
      }
    }else c.fast=0;
    if(next!==c.width){c.width=next;c.changed=now}
  }
  return {cruise,steer,reset};
}

export function motionWidth(width,w,h,dpr) {
  return Math.max(160,8*Math.floor(Math.min(width,width*Math.sqrt(.75*w/Math.max(1,h)),w*dpr)/8));
}

// Sample submission time on the GPU without waiting on the rendering path.
// Independent readbacks avoid mapping a buffer still in flight.
export function frameTimer(dev) {
  if(!dev.features?.has('timestamp-query'))return null;
  const storage=GPUBufferUsage, slots=[];
  let counter=0, latest, disabled=false;
  function begin(cmd,width,height){
    if(disabled || ++counter%8)return;
    let slot=slots.find(s=>!s.pending);
    if(!slot){
      if(slots.length>=2)return;
      slot={query:dev.createQuerySet({type:'timestamp',count:6}),
        result:dev.createBuffer({size:256,usage:storage.QUERY_RESOLVE|storage.COPY_SRC}),
        read:dev.createBuffer({size:256,usage:storage.COPY_DST|storage.MAP_READ})};
      slots.push(slot);
    }
    let count=0;
    return {
      pass(){
        if(count>=6)return;
        return {querySet:slot.query,beginningOfPassWriteIndex:count++,endOfPassWriteIndex:count++};
      },
      resolve(){
        if(!count)return;
        cmd.resolveQuerySet(slot.query,0,count,slot.result,0);
        cmd.copyBufferToBuffer(slot.result,0,slot.read,0,8*count);
        slot.pending=true;
      },
      async read(){
        if(!count)return;
        try{
          await slot.read.mapAsync(GPUMapMode.READ);
          const values=new BigUint64Array(slot.read.getMappedRange());
          const ms=Number(values[count-1]-values[0])/1e6;
          if(ms>0 && ms<300)latest={ms,width,height,at:performance.now()};
        }catch{disabled=true}
        finally{if(slot.read.mapState==='mapped')slot.read.unmap();slot.pending=false}
      }
    };
  }
  function recent(w,h,now){
    return latest?.width===w && latest.height===h && now-latest.at<450 ? latest.ms : 0;
  }
  return {begin,recent};
}

// Integer water sampling strides. Filter one-off stalls and only restore
// detail when the larger pixel count is likely to fit the render budget.
export function waterStride(stride, samples, ms) {
  if(!Number.isFinite(ms) || ms<=0)return stride;
  samples.push(ms);
  if(samples.length<5)return stride;
  const median=samples.sort((a,b)=>a-b)[2];
  samples.length=0;
  if(median>56)return Math.min(3,stride+1);
  if(median<(stride===3?18:10))return Math.max(1,stride-1);
  return stride;
}
