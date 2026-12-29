import {bounds} from './history.mjs?v=00527e6425ec';
import {localClock,zone} from './global.js?v=00527e6425ec';
import {civilDay} from './civil.mjs?v=00527e6425ec';
const $=id=>document.getElementById(id);
const pad=n=>String(n).padStart(2,'0');
const dateText=key=>new Date(key+'T12:00Z').toLocaleDateString('en-NZ',{timeZone:'UTC',day:'numeric',month:'long',year:'numeric'});
export function configure(point,position,go,saved){
 const tz=zone(point.lat,point.lng),[min,max]=bounds(tz);
 const year=$('tmYear'),month=$('tmMonth'),day=$('tmDay'),note=$('eraNote'),open=$('eraOpen'),clear=$('tmClear');
 const clock=localClock(tz);
 let stored;
 try{stored=localStorage.getItem('tm-last-day')}catch{}
 const previous=saved?.historyDate||open.dataset.day||stored||'1968-04-10';
 function years(sky,selected){
   const lo=sky?1800:+min.slice(0,4),hi=sky?2200:+max.slice(0,4);
   if(year.length!==hi-lo+1)year.replaceChildren(...Array.from({length:hi-lo+1},(_,i)=>new Option(lo+i,lo+i)));
   year.value=Math.min(hi,Math.max(lo,Number(selected)||1968));
 }
 if(!month.length)for(let i=1;i<=12;i++)month.add(new Option(new Date(2000,i-1,1).toLocaleDateString('en-GB',{month:'short'}),pad(i)));
 function update(want=day.value){
   const y=year.value,m=month.value,sky=clear.checked;
   open.disabled=true;
   open.textContent=sky?'Open clear sky →':'Open Time Machine →';
   const valid=/^[0-9]{4}$/.test(y)&&+y>=1800&&+y<=2200;
   const n=valid?new Date(Date.UTC(+y,+m,0)).getUTCDate():31;
   if(day.length!==n){
     day.replaceChildren(...Array.from({length:n},(_,i)=>new Option(i+1,pad(i+1))));
   }
   day.value=pad(Math.min(n,+want||1));
   const date=y+'-'+m+'-'+day.value;
   $('tmPrev').disabled=!valid||date<=(sky?'1800-01-01':min);
   $('tmNext').disabled=!valid||date>=(sky?'2200-12-31':max);
   if(!valid){note.textContent='Enter a four-digit year.';return}
   if(!sky&&(date<min||date>max)){note.textContent='Choose a date from '+dateText(min)+' to '+dateText(max)+'.';return}
   try{
     const d=civilDay(date,tz);
     if(!sky&&(d.length<1380||d.length>1500))throw Error('Choose a neighbouring date.');
     const when=d.start+d.noon*60000;
     note.textContent=new Date(when).toLocaleDateString('en-NZ',{timeZone:tz,weekday:'short',day:'numeric',month:'short',year:'numeric'})+' · Noon '+clock.zoneAt(when);

     open.dataset.day=date;open.disabled=false;
   }catch(e){note.textContent=e.message}
 }
 function set(key){
   const [y,m,d]=key.split('-');years(clear.checked,y);month.value=m;update(d);
 }
 function bump(n){if(!open.disabled)set(new Date(Date.parse(open.dataset.day+'T00:00Z')+n*86400000).toISOString().slice(0,10))}
 $('tmPrev').onclick=()=>bump(-1);$('tmNext').onclick=()=>bump(1);
 year.onchange=month.onchange=day.onchange=()=>update();
 clear.onchange=()=>{years(clear.checked,year.value);update()};
 year.onpointerdown=e=>{
   if(e.pointerType!=='mouse'||!matchMedia('(pointer:fine)').matches||!('showPopover' in HTMLElement.prototype))return;
   e.preventDefault();
   const list=year.cloneNode(true);list.id='yearList';list.size=8;list.popover='auto';
   list.value=year.value;document.body.append(list);
   const rect=year.getBoundingClientRect();
   list.style.left=Math.min(innerWidth-110,rect.left)+'px';
   list.style.top=Math.max(4,Math.min(innerHeight-252,rect.top-100))+'px';
   list.addEventListener('toggle',()=>{if(!list.matches(':popover-open'))list.remove()});
   function choose(){year.value=list.value;update();list.hidePopover();year.focus()}
   list.onclick=e=>{if(e.target.tagName==='OPTION')choose()};
   list.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();choose()}};
   list.showPopover();list.focus();list.selectedOptions[0]?.scrollIntoView({block:'center'});
 };
 clear.checked=saved?.clearDay??clear.checked;
 set(previous);

 open.onclick=()=>{
  update();if(open.disabled)return;
  const p=position(),date=open.dataset.day;
  try{localStorage.setItem('tm-last-day',date)}catch{}
  const q=new URLSearchParams({global:1,day:date,lat:p.lat,lon:p.lon,name:p.name,axis:p.bearing,height:60,pitch:6,fov:82,photo:1});
  if(!clear.checked)q.set('era','archive');
  go(q);
 };
}
