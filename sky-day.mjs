import {civilDay,dateAt} from './civil.mjs?v=965d55be876a';
import {localClock} from './time.mjs?v=965d55be876a';
import {lunarAstro as A} from './moon-data.mjs?v=965d55be876a';
import {lunarSky} from './moon.mjs?v=965d55be876a';
const rad=Math.PI/180, sin=Math.sin,cos=Math.cos;
function frame(ms,p,z=0){
  const o=new A.Observer(p.lat,p.lon,z),t=new Date(ms);
  const rot=A.Rotation_EQJ_HOR(t,o);
  return {rot,body(name){
    const g=A.GeoVector(name,t,true),v=A.ObserverVector(g.t,o,false);
    const d=A.RotateVector(rot,new A.Vector(g.x-v.x,g.y-v.y,g.z-v.z,g.t));
    const az=Math.atan2(-d.y,d.x),el=Math.asin(d.z/d.Length())/rad;
    return [az,el+A.Refraction('normal',el)];
  }};
}
export function sunAt(ms,lat,lon,home){
  const [az,h]=frame(ms,{lat,lon}).body('Sun'),a=home*rad-az;
  return [cos(a)*cos(h*rad),sin(a)*cos(h*rad),sin(h*rad)];
}
function bodies(ms,p,z){
  const m=lunarSky(ms,p,z,0);
  return [frame(ms,p,z).body('Sun'),[Math.atan2(-m[1],m[0]),Math.asin(m[2])/rad,m[7]]];
}
const colour=['#ffd186','#b2e5ff'],names=['Sun','Moon'];
export function solarCrossings(start,length,p){
  const up=m=>frame(start+m*60000,p).body('Sun')[1]+.26>0;
  const events=[];
  let prev=up(-1);
  for(let m=0;;m=Math.min(length,m+5)){
    const next=up(m);
    if(next!==prev){
      let lo=Math.max(-1,m-5),hi=m;
      while(hi-lo>1){const mid=Math.floor((hi+lo)/2);if(up(mid)===prev)lo=mid;else hi=mid}
      events.push({minute:hi,rise:next});
    }
    if(m>=length)return events;
    prev=next;
  }
}
export function mount(scene,{aim,go,link,refresh,terrain,origin,endMinute,syncSun}){
  let {day,start,length}=scene.day||civilDay(dateAt(scene.zone,origin),scene.zone);
  let position=scene;

  const clock=new Intl.DateTimeFormat('en-GB',{timeZone:scene.zone,hourCycle:'h23',hour:'2-digit',minute:'2-digit'});
  const {zoneAt}=localClock(scene.zone);
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  canvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:1';
  document.querySelector('figure').append(canvas);
  const panel=document.createElement('div');
  panel.id='skyDay';
  panel.innerHTML=`<style>
  #top #skyDay{position:fixed;top:calc(env(safe-area-inset-top) + 68px);right:var(--side);width:min(345px,92vw);pointer-events:auto;font-size:14px;text-shadow:none;z-index:22}
  #skyDay section{max-height:calc(100dvh - 145px)!important;box-shadow:0 8px 30px #0006}
  #day[role=button]{pointer-events:auto;cursor:pointer;color:#adeaff;display:inline-flex;align-items:center;min-height:30px}
  #day[role=button]::after{content:' ▾';margin-left:5px}
  body>dialog#changeDay[open]{display:block!important;pointer-events:auto} #changeDay{border:1px solid #ffffff35;border-radius:18px;background:#0b2133;color:white;width:min(350px,85vw);padding:20px;font:16px system-ui}
  #changeDay::backdrop{background:#0006}
  #changeDay :is(button,input){min-height:44px;background:#1c394d;border:1px solid #ffffff30;border-radius:12px;color:white;font:inherit;padding:6px 12px;color-scheme:dark}
  #changeDay small{display:block;color:#b8cede;line-height:1.4;margin:12px 0}
  #changeDay #applyDay{color:#072333;background:#a2e5ff}
  #skyDay button:disabled{opacity:.55}
  #sunMoon[aria-expanded=true]{background:#a5e6ff;color:#102536}
  @media(max-width:520px){#top{gap:3px!important}#top>.orb{width:calc((100vw - 65px)/9)!important;max-width:36px}}
  #skyDay button,#skyDay input{font:inherit;min-height:39px;border:1px solid #ffffff35;border-radius:12px;background:#112433eb;padding:6px 10px;color:white;cursor:pointer}
  #skyDay button:first-child{color:#ffda9b}
  #skyDay section{padding:13px;background:#091b29ef;border:1px solid #ffffff35;border-radius:15px;margin-top:6px;max-height:calc(100dvh - 300px);overflow:auto}
  #skyDay label{display:inline-flex;align-items:center;gap:4px;margin-right:10px}
  #skyDay button:hover{background:#315062}
  #skyDay small{color:#c0d4df;display:block;line-height:1.45;margin:6px 0}
  #skyDay article{border-top:1px solid #ffffff29;padding:8px 0}
  #skyDay article div{display:flex;align-items:center;justify-content:space-between;gap:5px}
  #skyDay article div button{font-size:13px;flex:1}
  #skyDay a{color:#abdfff}
  </style><section hidden><strong>Sun and Moon</strong>
  <small></small><label><input type="checkbox" checked> Paths</label><label><input type="checkbox" checked> Night sky</label>
  <article></article><article></article>
  <small>↑ Rise · ↓ Set. Tap a time to look that way. Hills use nearby terrain up to 16 km away, excluding trees and buildings. Times are approximate.</small>
  <small>Terrain and buildings show the modern landscape, even for historical dates. Paths are guides. Stars and Milky Way from <a href="https://svs.gsfc.nasa.gov/4851/" target="_blank">NASA SVS / Ernie Wright</a>, Hipparcos, Tycho-2 and Gaia · <a href="./stars-LICENSE.txt" target="_blank">XHIP / D3 Celestial</a>. <a href="./sky.html" target="_blank">Night sky guide</a>.</small></section>`;
  document.getElementById('top').append(panel);
  const menu=document.createElement('button');
  menu.id='sunMoon';menu.className='orb';menu.type='button';menu.title='Sun and Moon';
  menu.setAttribute('aria-label',menu.title);menu.setAttribute('aria-expanded','false');menu.setAttribute('aria-controls','skyDay');
  menu.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" width="21" height="21"><circle cx="8" cy="8" r="3.5"/><path d="M8 1v1M1 8h1M3 3l1 1m8 0 1-1M3 13l1-1M8 14v1m6-7h1M16 9a7 7 0 0 0 6 9 7 7 0 1 1-6-9Z"/></svg>';
  document.getElementById('layersSwitch').before(menu);
  const [paths,night]=panel.querySelectorAll('input');
  if(scene.day){
    const trigger=document.getElementById('day');
    trigger.tabIndex=0;trigger.setAttribute('role','button');trigger.setAttribute('aria-haspopup','dialog');trigger.title='Change local date';
    const dialog=document.createElement('dialog');dialog.id='changeDay';dialog.setAttribute('aria-label','Change local date');
    dialog.innerHTML='<strong>Local date</strong><small></small><div style="display:flex;gap:6px"><button aria-label="Previous day">‹</button><input type="date" required aria-label="Local date" min="1800-01-01" max="2200-12-31" style="flex:1;min-width:0"><button aria-label="Next day">›</button></div><small></small><div style="display:flex;justify-content:space-between"><button>Cancel</button><button id="applyDay">Open day</button></div>';
    document.body.append(dialog);
    const [prev,next,cancel,apply]=dialog.querySelectorAll('button'),pick=dialog.querySelector('input');
    const [zoneLabel,note]=dialog.querySelectorAll('small');
    zoneLabel.textContent=scene.zone+' · Opens at local noon';
    note.textContent=scene.era?'A new date loads historical weather and may use one new request. Terrain and buildings are modern.':'Clear sky · Terrain and buildings are modern.';
    const update=()=>{prev.disabled=pick.value<=pick.min;next.disabled=pick.value>=pick.max;apply.disabled=!pick.validity.valid};
    trigger.onclick=async e=>{
      e.stopPropagation();
      if(scene.era){const {bounds}=await import('./history.mjs?v=965d55be876a');[pick.min,pick.max]=bounds(scene.zone)}
      pick.value=day;update();dialog.showModal();
    };
    trigger.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();trigger.click()}};
    pick.oninput=update;prev.onclick=()=>{pick.stepDown();update()};next.onclick=()=>{pick.stepUp();update()};
    cancel.onclick=()=>dialog.close();
    apply.onclick=()=>{
      if(!pick.reportValidity())return;
      const url=link(),q=url.searchParams;
      if(pick.value===day){go(scene.day.noon);dialog.close();return}
      if(scene.era)q.set('era','archive');
      q.set('day',pick.value);q.set('global','1');q.set('lat',position.lat.toFixed(5));q.set('lon',position.lon.toFixed(5));q.set('axis',scene.bearing);
      for(const k of ['step','minute','start','flyX','flyY','name','contacts','eclipse','rise','set'])q.delete(k);
      location.href=url;
    };
  }
  const box=panel.querySelector('section'),cards=panel.querySelectorAll('article');
  panel.onclick=e=>e.stopPropagation();
  menu.onclick=e=>{e.stopPropagation();const layers=document.getElementById('layersSwitch');if(layers.getAttribute('aria-expanded')==='true')layers.click();box.hidden=!box.hidden;menu.setAttribute('aria-expanded',!box.hidden);refresh()};
  paths.checked=!!scene.day&&!scene.era&&!new URLSearchParams(location.search).has('eclipse');
  document.addEventListener('click',e=>{if(!box.hidden&&!panel.contains(e.target)&&!menu.contains(e.target)){box.hidden=true;menu.setAttribute('aria-expanded','false');refresh()}},true);
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!box.hidden)menu.click()});
  paths.onchange=refresh;
  const stars=document.getElementById('nightSky');
  night.checked=stars.checked;night.onchange=()=>{if(stars.checked!==night.checked)stars.click()};
  stars.addEventListener('change',()=>night.checked=stars.checked);
  let key='',tracks,now,profile,previous,delay;
  const ridge=a=>profile[(Math.round(a/rad*2)+720)%720];
  function calculate(p,z){if(!box.hidden)syncSun?.();
    profile=Array.from({length:720},(_,i)=>{
      const a=(scene.bearing-i/2)*rad;
      let h=0;
      for(let d=10;d<16000;d=d*1.055+10){
        const ground=terrain(a,d);
        if(ground===null)break;
        h=Math.max(h,Math.atan2(ground-z-d*d/12742000,d)/rad);
      }
      return h;
    });
    tracks=[[],[]];
    for(let m=0;m<=length;m+=5){
      const t=start+m*60000;
      bodies(t,p,z).forEach(([a,h],i)=>tracks[i].push({a,h,m,label:clock.format(t)}));
    }
    cards.forEach((card,i)=>{
      card.innerHTML='<div><button>Find '+names[i]+'</button><b></b></div>';
      card.querySelector('b').style.color=colour[i];
      card.querySelector('button').onclick=()=>{aim(now[i][0]/rad,now[i][1]);menu.click()};
      const add=(line,k,rise,a)=>{
        const btn=document.createElement('button'),m=(start-origin)/60000+k;
        btn.textContent=(rise?'↑ ':'↓ ')+clock.format(start+k*60000);
        btn.disabled=m<0||m>endMinute;
        if(btn.disabled)btn.title='Outside forecast period';
        btn.onclick=()=>{go(m);aim(a/rad,6);menu.click()};
        line.append(btn);
      };
      for(const hills of [false,true]){
        const line=document.createElement('div');
        line.textContent=hills?'Hills':'Open';
        const above=({a,h})=>h+.26>(hills?ridge(a):0);
        const list=tracks[i];
        if(!i&&!hills){
          for(const {minute,rise} of solarCrossings(start,length,p))add(line,minute,rise,frame(start+minute*60000,p).body('Sun')[0]);
        }else for(let j=1;j<list.length;j++){
          const u=list[j-1],v=list[j];
          if(above(u)===above(v))continue;
          let k=u.m;
          for(;k<v.m;k++){
            const [a,h]=bodies(start+k*60000,p,z)[i];
            if(above({a,h})===above(v))break;
          }
          add(line,k,above(v),bodies(start+k*60000,p,z)[i][0]);
          if(line.children.length>=3)break;
        }
        if(!line.children.length)line.append(above(list[0])?' · Above all day':' · Below all day');
        card.append(line);
      }
    });
  }
  return (ms,p,z,bearing,pitch,fov,sun,detail)=>{
    position=p;
    if(!paths.checked&&box.hidden){if(canvas.width)canvas.width=0;return}
    if(!scene.day&&(ms<start||ms>=start+length*60000)){
      ({day,start,length}=civilDay(dateAt(scene.zone,ms),scene.zone));profile=null;clearTimeout(delay);
    }
    const id=[day,p.lat.toFixed(4),p.lon.toFixed(4),Math.round(z)].join();
    if(!profile){calculate(p,z);key=id;previous=detail}
    else if(id!==key||previous!==detail){
      key=id;previous=detail;clearTimeout(delay);
      delay=setTimeout(()=>{calculate(p,z);refresh()},300);
    }
    now=bodies(ms,p,z);
    if(!box.hidden){
      panel.querySelector('small').textContent=day+' · '+zoneAt(ms)+' · '+length/60+' h';
      cards.forEach((c,i)=>{
        const [a,e,f]=now[i];
        c.querySelector('b').textContent=Math.round((a/rad+360)%360)%360+'° · '+e.toFixed(1)+'°'+(i?' · '+Math.round(f*100)+'%':'');
      });
    }
    if(!paths.checked){if(canvas.width)canvas.width=0;return}
    const w=canvas.clientWidth,h=canvas.clientHeight,r=Math.min(devicePixelRatio,2);
    if(canvas.width!==Math.round(w*r)||canvas.height!==Math.round(h*r)){canvas.width=Math.round(w*r);canvas.height=Math.round(h*r)}
    ctx.setTransform(r,0,0,r,0,0);ctx.clearRect(0,0,w,h);
    const scale=w/(2*Math.tan(fov*rad/2)),cp=cos(pitch*rad),sp=sin(pitch*rad);
    function project(a,e){
      const d=a-bearing*rad,u=cos(d)*cos(e*rad),v=sin(e*rad),depth=u*cp+v*sp;
      if(depth<=.01)return;
      return [w/2+scale*sin(d)*cos(e*rad)/depth,h/2+scale*(u*sp-v*cp)/depth];
    }
    ctx.font='600 12px system-ui';ctx.shadowColor='#001020';ctx.shadowBlur=3;
    tracks.forEach((track,i)=>{
      ctx.fillStyle=ctx.strokeStyle=colour[i];ctx.lineWidth=1.4;
      ctx.beginPath();let last;
      for(const {a,h,m,label} of track){
        const pos=h>=ridge(a)?project(a,h):null;
        if(pos&&last){ctx.moveTo(...last);ctx.lineTo(...pos)}
        last=pos;
      }
      ctx.globalAlpha=.68;ctx.stroke();ctx.globalAlpha=1;
      for(const {a,h,label} of track){
        if(h<ridge(a)||!label.endsWith(':00'))continue;
        const pos=project(a,h);if(!pos)continue;
        ctx.beginPath();ctx.arc(...pos,3,0,7);ctx.fill();ctx.fillText(label,pos[0]+5,pos[1]+(i?16:-8));
      }
      const [a,e]=now[i],pos=project(a,e);
      if(pos&&e>=ridge(a)){ctx.beginPath();ctx.arc(...pos,12,0,7);ctx.stroke()}
    });
    ctx.shadowBlur=0;
  };
}
