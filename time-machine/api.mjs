const enc=new TextEncoder();
const denied=()=>new Response("Forbidden",{status:403,headers:{'Cache-Control':'no-store'}});
async function token(secret,label){
 const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const bytes=await crypto.subtle.sign('HMAC',key,enc.encode(label));
 return [...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
async function validReader(id,signature,secret){
 const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 return crypto.subtle.verify('HMAC',key,Uint8Array.from(signature.match(/../g),x=>parseInt(x,16)),enc.encode('browser:'+id));
}
async function visitor(r,e){
 const match=/(?:^|; *)__Host-reader=([a-f0-9]{32})\.([a-f0-9]{64})(?:;|$)/.exec(r.headers.get('cookie')||'');
 if(match&&await validReader(match[1],match[2],e.READER_SECRET))return match[1];
}
function network(ip){
 if(!ip.includes(':'))return ip;
 const [a,b]=ip.split('::'),l=a?a.split(':'):[],r=b?b.split(':'):[];
 return [...l,...Array(Math.max(0,8-l.length-r.length)).fill('0'),...r].slice(0,4).map(h=>parseInt(h,16).toString(16)).join(':');
}
export async function validChallenge(value,secret,hostname,diag={}){
 if(!secret||!value||value.length>2048){diag.reason='configuration-or-token';return false;}
 try{
  const res=await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{
   method:"POST",body:new URLSearchParams({secret,response:value}),signal:AbortSignal.timeout(9000),redirect:"manual"});
  const answer=await res.json();
  if(!res.ok||answer.success!==true){
   const code=answer['error-codes']?.[0];
   diag.reason=['invalid-input-secret','invalid-input-response','timeout-or-duplicate','bad-request','internal-error','missing-input-secret','missing-input-response'].includes(code)?code:'provider';
   return false;
  }
  if(answer.hostname!==hostname){diag.reason='site';return false}
  if(answer.action!=='new_day'){diag.reason='action';return false}
  return true;
 }catch(err){diag.reason=err.name;return false}
}

// The gated preview uses same-origin requests. Production accepts only the Pages origin.
async function serve(r,e){
 const u=new URL(r.url),p=u.pathname;
 if(u.search || u.protocol!=='https:')return denied();
 if(r.method==='GET' && /^\/replay\/[a-f0-9]{64}\/(?:legacy|[a-f0-9]{16}\/\d{1,2})$/.test(p)){
   const auth=r.headers.get('Authorization')||'';
   if(!/^Bearer \d{10}\.[a-f0-9]{64}$/.test(auth))return denied();
   return e.RELAY.fetch('https://relay.invalid'+p,{headers:{Authorization:auth},redirect:'manual'});
 }
 const api='/time-machine/api3/';
 if(!p.startsWith(api))return denied();
 const part=p.slice(api.length);
 const day=r.method==='POST' && part==='day';
 if(!day && !(r.method==='GET' && /^[a-f0-9]{64}\/\d{1,2}$/.test(part)))return denied();
 const headers=new Headers();
 let cookie,body;
 if(day){
   const size=Number(r.headers.get('content-length'));
   if(!e.READER_SECRET || r.headers.get('origin')!==(e.VIEWER_ORIGIN||u.origin) || r.headers.get('x-replay')!=='3' ||
     !(size>0 && size<=1000) || !/^application\/json(?:;|$)/i.test(r.headers.get('content-type')||''))return denied();
   const now=Math.floor(Date.now()/1000);
   const date=new Date(now*1000).toISOString().slice(0,10);
   const ip=network(r.headers.get('cf-connecting-ip')||'unknown');
   const net=(await token(e.READER_SECRET,'net:'+date+':'+ip)).slice(0,32);
   if(!(await e.STARTS.limit({key:net})).success)return Response.json({state:'slow'});
   const proof=r.headers.get('x-turnstile-response');
   if(proof!==null){
     if(!await validChallenge(proof,e.TM_TURNSTILE,new URL(e.VIEWER_ORIGIN||u.origin).hostname))return Response.json({state:'invalidProof'});
     headers.set('x-day-verified','1');
   }
   let id=await visitor(r,e);
   if(!id){
     id=crypto.randomUUID().replaceAll('-','');
     const sig=await token(e.READER_SECRET,'browser:'+id);
     cookie='__Host-reader='+id+'.'+sig+'; Secure; HttpOnly; SameSite=Lax; Max-Age='+(86400-now%86400)+'; Path=/';
   }
   headers.set('x-network',net);
   headers.set('x-reader',(await token(e.READER_SECRET,'reader:'+date+':'+id)).slice(0,32));
   body=await r.text();
 }
 // Preserve the existing ledger and cache renewal alarms on cutover.
 const days=e.METER.get(e.METER.idFromName('private-archive-metered'));
 const response=await days.fetch('https://internal/control/'+part,{headers,method:r.method,body});
 const out=new Response(response.body,response);
 if(cookie)out.headers.set('Set-Cookie',cookie);
 return out;
}
export default {async fetch(r,e){
 const origin=e.VIEWER_ORIGIN;
 if(origin && r.headers.get('origin')!==origin)return denied();
 const preflight=origin && r.method==='OPTIONS';
 if(preflight){
   const {pathname,search,protocol}=new URL(r.url);
   const method=r.headers.get('access-control-request-method');
   if(search || protocol!=='https:' || !(
     (method==='POST' && pathname==='/time-machine/api3/day') ||
     (method==='GET' && /^\/replay\/[a-f0-9]{64}\/(?:legacy|[a-f0-9]{16}\/\d{1,2})$/.test(pathname))
   ))return denied();
 }
 const res=preflight?new Response(null,{status:204}):await serve(r,e),out=new Response(res.body,res);
 if(origin){
   out.headers.set('Vary','Origin');
   out.headers.set('Access-Control-Allow-Origin',origin);
   out.headers.set('Access-Control-Allow-Credentials','true');
   if(preflight){
     out.headers.set('Access-Control-Allow-Methods','GET, POST');
     out.headers.set('Access-Control-Allow-Headers','Authorization, Content-Type, X-Replay, X-Turnstile-Response');
     out.headers.set('Access-Control-Max-Age','600');
   }
 }
 out.headers.set('Cache-Control','private, no-store');
 return out;
}};
