import {paint} from './street-engine.mjs?v=638ce7848409';
self.onmessage=async ({data:{id,image,args}})=>{
  let painting=false;
  try{
    const canvas=new OffscreenCanvas(image.width,image.height);
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(image,0,0);
    image.close();
    painting=true;
    const stats=await paint(canvas,...args);
    painting=false;
    const result=stats.changed?canvas.transferToImageBitmap():null;
    self.postMessage({id,stats,result},result?[result]:[]);
  }catch(e){
    image.close();
    self.postMessage({id,error:String(e),unsupported:!painting});
  }
};
