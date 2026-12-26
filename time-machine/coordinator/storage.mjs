export {ReplayDays} from './control.mjs';
async function deliver(req,env,path){
 const parts=path.match(/^\/replay\/([a-f0-9]{64})\/(index|legacy|[a-f0-9]{16}\/(?:state|[0-9]{1,2}))$/);
 if(!parts||!env.KEY)return new Response(null,{status:403});
 const origin=req.headers.get('Origin'),allowed='https://preview.invalid';
 if(origin&&origin!==allowed)return new Response(null,{status:403});
 const headers={'Cache-Control':'private, no-store','Access-Control-Allow-Origin':allowed,
   'Access-Control-Allow-Methods':'GET, HEAD, OPTIONS','Access-Control-Allow-Headers':'Authorization',
   'Access-Control-Max-Age':'600','Content-Type':'application/json','Vary':'Origin'};
 const reply=(status,body=null)=>new Response(body,{status,headers});
 if(req.method==='OPTIONS')return reply(204);
 const auth=(req.headers.get('Authorization')||'').match(/^Bearer (\d{10})\.([a-f0-9]{64})$/);
 if(!auth||Number(auth[1])*1000<Date.now())return reply(403);
 const enc=new TextEncoder();
 const key=await crypto.subtle.importKey('raw',enc.encode(env.KEY),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 const op=req.method==='PUT'?'write':'read',token=Uint8Array.from(auth[2].match(/../g),b=>parseInt(b,16));
 if(!await crypto.subtle.verify('HMAC',key,token,enc.encode([op,parts[1],auth[1]].join('/'))))return reply(403);
 const id='day/'+parts[1]+(parts[2]==='legacy'?'':'/'+parts[2]);
 if(req.method==='PUT'){
   const length=Number(req.headers.get('Content-Length'));
   if(origin||parts[2]==='legacy'||!(length>0&&length<=20000000))return reply(400);
   await env.REPLAYS.put(id,req.body);
   return reply(204);
 }
 if(!['GET','HEAD'].includes(req.method))return reply(405);
 const obj=await (req.method==='HEAD'?env.REPLAYS.head(id):env.REPLAYS.get(id));
 if(!obj||Date.now()-obj.uploaded.getTime()>7*86400000-900000)return reply(404);
 return reply(200,req.method==='HEAD'?null:obj.body);
}
// A private object relay. No AWS credentials, public listings or compute triggers.
export default {
 async fetch(req, env) {
  const path=new URL(req.url).pathname;
  if(path.startsWith("/control/"))return new Response(null,{status:403});
  if(path.startsWith("/replay/"))return deliver(req,env,path);
  const auth=req.headers.get("Authorization")||"";
  const enc=new TextEncoder();
  const expected=enc.encode("Bearer "+env.KEY), supplied=enc.encode(auth);
  if (!env.KEY || !/^\/day\/[a-f0-9]{64}$/.test(path) || supplied.length!==expected.length ||
      !crypto.subtle.timingSafeEqual(supplied,expected)) return new Response(null,{status:403});
  const key=path.slice(1);
  if(req.method==="PUT" && Number(req.headers.get('Content-Length'))>0 && Number(req.headers.get('Content-Length'))<=30000000){
    await env.REPLAYS.put(key,req.body);
    return new Response(null,{status:204});
  }
  if(req.method!=="GET")return new Response(null,{status:405});
  const obj=await env.REPLAYS.get(key);
  if(!obj||Date.now()-obj.uploaded.getTime()>7*86400000)return new Response(null,{status:404});
  return new Response(obj.body,{headers:{"Content-Type":"application/octet-stream","Cache-Control":"private, no-store"}});
 }
};
