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
    // GPU samples veto growth under load. Never infer spare CPU capacity
    // from the GPU alone, especially when work is limited by the display.
    c.samples.push([Math.max(ms,gpuMs),gap]);
    if(c.samples.length<7)return;
    const median=i=>c.samples.map(v=>v[i]).sort((a,b)=>a-b)[3];
    const cost=median(0), cadence=median(1), budget=1000/c.target;
    c.samples=[];
    const late=cost>budget*1.01 || (cadence>budget*1.12 && cost>budget*.65);
    // Cross 1080 only in Detailed after sustained spare capacity. The
    // extra split targets and cached normals cost up to 12.2 MiB at 4:3.
    const extra=c.width>=1080;
    const spare=extra ? c.target===20 && cost<budget*.50 && cadence<budget*.65
                      : cost<budget*.78 && cadence<budget*1.02;
    c.fast=spare ? c.fast+1 : 0;
    let next=c.width;
    if(late){
      const factor=Math.max(.76,Math.min(.92,Math.sqrt(.84*budget/cost)));
      next=Math.max(floor,Math.round(c.width*factor/16)*16);
    }else if(c.fast>=(extra?8:3) && now-c.changed>(extra?2700:1450)){
      const factor=Math.min(1.20,Math.sqrt(.85*budget/Math.max(1,cost)));
      next=Math.min(extra?c.limit:Math.min(c.limit,1080),Math.round(c.width*factor/8)*8);
    }
    if(next!==c.width){c.width=next;c.changed=now;c.fast=0}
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
