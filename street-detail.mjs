let worker,disabled=false,next=0;
const pending=new Map();
function stop(){
  disabled=true;
  worker?.terminate();
  worker=null;
  for(const job of pending.values())job.reject(Error('Street worker unavailable'));
  pending.clear();
}
function create(){
  const w=new Worker(new URL('./street-worker.mjs?v=517d1846d0ce',import.meta.url),{type:'module'});
  w.onerror=stop;
  w.onmessageerror=stop;
  w.onmessage=({data})=>{
    const job=pending.get(data.id);
    if(!job){data.result?.close();return}
    pending.delete(data.id);
    if(data.unsupported){stop();job.reject(Error(data.error))}
    else if(data.error)job.reject(Error(data.error));
    else job.resolve(data);
  };
  return w;
}
export async function streets(canvas,scene,z,west,north,side,signal,region="nz"){
  const args=[scene.lat,z,west,north,side,region];
  if(!disabled && typeof Worker==='function'){
    let image;
    try{
      worker??=create();
      image=await createImageBitmap(canvas);
      signal.throwIfAborted();
      const id=next++;
      const timeout=setTimeout(stop,27000);
      let response;
      try{
        response=await new Promise((resolve,reject)=>{
          pending.set(id,{resolve,reject});
          worker.postMessage({id,image,args},[image]);
        });
      }finally{
        clearTimeout(timeout);
        pending.delete(id);
      }
      if(response.result){
        try{
          signal.throwIfAborted();
          const ctx=canvas.getContext('2d');
          ctx.save();ctx.globalCompositeOperation='copy';
          ctx.drawImage(response.result,0,0);
          ctx.restore();
        }finally{response.result.close()}
      }
      return response.stats;
    }catch(e){
      image?.close();
      signal.throwIfAborted();
      if(!disabled && worker && e.name==='Error')throw e;
      stop();
    }
  }
  const {paint}=await import('./street-engine.mjs?v=517d1846d0ce');
  return paint(canvas,...args);
}
