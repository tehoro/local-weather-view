// R2 expires day/ objects seven days after upload. Record use separately
// and refresh only revisited days approaching their physical expiry.
const day=86400000, week=7*day, queue='replay-renewals';
export class SlidingDays {
 constructor(ctx,bucket){this.store=ctx.storage;this.db=this.store.kv;this.bucket=bucket}
 async schedule(){
   const entries=Object.values(this.db.get(queue)||{});
   if(!entries.length)return;
   const next=Math.max(Date.now()+1000,Math.min(...entries.map(x=>x.due)));
   const current=await this.store.getAlarm();
   if(!current||current>next)await this.store.setAlarm(next);
 }
 async touch(key,run,uploaded){
   const all=this.db.get(queue)||{},old=all[key],now=Date.now();
   if(old?.run===run)uploaded=old.due-6*day;
   all[key]={run,used:now,due:old?.run===run?old.due:uploaded+6*day};
   this.db.put(queue,all);
   if(now-uploaded>week-3600000){
     // A first revisit just before physical expiry must be safe to stream.
     await this.renew(key,all[key]);
     const current=this.db.get(queue);
     if(current?.[key]?.run===run){
       current[key].due=now+6*day;
       this.db.put(queue,current);
     }
   }
   await this.schedule();
 }
 async lookup(key,n){
   const base='day/'+key, index=await this.bucket.get(base+'/index');
   const hit=index?await index.json():null;
   const old=this.db.get(queue)?.[key];
   const eligible=(run,last)=>Date.now()-Math.max(last,old?.run===run?old.used:0)<week;
   if(hit){
     const hours=hit.parts.flatMap(t=>t[1]).sort((a,b)=>a-b);
     if(!eligible(hit.run,hit.used??hit.created*1000)||hours.length!==n||!hours.every((h,i)=>h===i))return;
     const uploaded=hit.renewed??hit.created*1000;
     if(Date.now()-uploaded>=6*day){
       const parts=await Promise.all(hit.parts.map(([id])=>this.bucket.head(base+'/'+hit.run+'/'+id)));
       if(parts.some(x=>!x))return;
     }
     await this.touch(key,hit.run,uploaded);
     return hit;
   }
   const obj=await this.bucket.head(base);
   if(obj&&eligible('',Number(obj.customMetadata?.used||obj.uploaded.getTime()))){
     await this.touch(key,'',obj.uploaded.getTime());
     return {run:'',renewed:obj.uploaded.getTime(),parts:[['legacy',Array.from({length:n},(_,i)=>i)]]};
   }
 }
 async renew(key,item){
   const base='day/'+key, bucket=this.bucket, now=Date.now();
   if(now-item.used>=week)return;
   if(!item.run){
     const obj=await bucket.get(base);
     if(obj)await bucket.put(base,obj.body,{customMetadata:{...obj.customMetadata,used:String(item.used)}});
     return;
   }
   const index=await bucket.get(base+'/index');
   if(!index)return;
   const hit=await index.json();
   if(hit.run!==item.run)return;
   for(const [id] of hit.parts){
     const path=base+'/'+hit.run+'/'+id;
     const part=await bucket.get(path);
     if(!part)return;
     await bucket.put(path,part.body);
   }
   // Commit freshness last, and never replace a newer generation.
   await bucket.put(base+'/index',JSON.stringify({...hit,used:item.used,renewed:now}),
     {onlyIf:{etagMatches:index.etag}});
 }
 async alarm(){
   const due=Object.entries(this.db.get(queue)||{}).filter(([,v])=>v.due<=Date.now()).slice(0,4);
   for(const [key,item] of due){
     let failed=false;
     try{await this.renew(key,item)}catch{failed=true}
     const all=this.db.get(queue)||{},current=all[key];
     if(current?.run!==item.run)continue;
     if(failed&&Date.now()-current.used<week)current.due=Date.now()+900000;
     else if(current.used!==item.used)current.due=Date.now()+6*day;
     else delete all[key];
     this.db.put(queue,all);
   }
   await this.schedule();
 }
}
