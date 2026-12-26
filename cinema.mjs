import {groundPick,project,makeFlight} from './flight-path.mjs?v=72f41a4133dc';

export function cinema({canvas,home,key,pose,base,terrain,allowed,apply,ready,brake,record,map,openMap}){
  const $=id=>document.getElementById(id), deck=$('pilot');
  const toggle=document.createElement('button');
  toggle.id='cinemaToggle';
  toggle.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="5" cy="18" r="2.5"/><circle cx="19" cy="6" r="2.5"/><path d="M7 18h8a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7"/></svg> Flights';
  toggle.setAttribute('aria-expanded','false');
  $('deckHandle').after(toggle);
  const box=document.createElement('section');
  box.id='cinema'; box.hidden=true;
  box.setAttribute('aria-label','Cinematic flights');
  box.innerHTML=`
    <div class="cineHead"><strong>Cinematic flight</strong><button id="cineClose" aria-label="Close flight planner">×</button></div>
    <div id="cineEdit">
    <div class="cineRow cineTabs"><button id="circleTab">Orbit</button><button id="pathTab">Waypoints</button></div>
    <div id="circleEditor">
      <p id="circleHint"></p>
      <button id="pickPoint">Tap a centre</button>
      <div id="orbitOptions">
        <label>Radius <input type="range" id="orbitRadius" min="20" max="2000" step="5"><output id="radiusText"></output></label>
        <label>Height <input type="range" id="orbitHeight" min="5" max="1000" step="5"><output id="heightAbove"></output></label>
        <div class="cineRow"><select id="arc" aria-label="Orbit angle"><option value="90">90° turn</option><option value="180">180° turn</option><option value="360">Full circle</option></select>
        <button id="directionBtn"></button></div>
      </div>
    </div>
    <div id="wayEditor" hidden>
      <p id="wayHint">Add two or more views or plot on the map.</p>
      <div id="shots"></div><div class="cineRow"><button id="addShot">＋ Add view</button><button id="plotShots">Plot on map</button></div>
      <label id="levelRow" hidden>Altitude <input id="shotLevel" type="number" min="-500" max="20000" step="1" inputmode="numeric"> m MSL</label>
      <div id="shotActions" class="cineRow" hidden><button id="replaceShot">Replace</button><button id="earlier" aria-label="Move earlier">↑</button><button id="later" aria-label="Move later">↓</button><button id="removeShot">Remove</button></div>
    </div>
    <div id="durationRow"><label>Duration <select id="cineDuration" aria-label="Flight duration">${[5,10,15,20,30,45,60,90,120,180,240].map(n=>'<option value="'+n+'">'+n+' s</option>').join('')}</select></label><span id="cineDistance"></span></div>
    <p id="cineMessage" role="status"></p>
    <div class="cineRow" id="flightActions"><button id="previewPath">▶ Preview</button><button id="recordPath">● Record video</button></div>
    <small>Fixed forecast time · Saved on this device · Video adds 4 s of credits</small>
    </div>
    <div id="cinePlay" hidden>
      <label><input type="range" id="cineSeek" min="0" max="1000" aria-label="Flight position"><output id="cineTime"></output></label>
      <div class="cineRow"><button id="pausePath">Pause</button><button id="endPath">Edit</button><button id="savePath">● Record</button></div>
    </div>`;
  const marker=document.createElement('div');
  marker.id='cineTarget'; marker.hidden=true;
  deck.append(box,marker);
  const storeKey='lwv:flight:1:'+key;
  let plan={mode:'orbit',views:[],radius:150,arc:90,sign:1,seconds:20};
  const valid=v=>v&&['x','y','z','az','pitch','fov'].every(k=>Number.isFinite(v[k])) && v.fov>=16 && v.fov<=95;
  try{
    const data=JSON.parse(localStorage.getItem(storeKey));
    if(data && ['orbit','path'].includes(data.mode) && Array.isArray(data.views) && data.views.length<=16 &&
       data.views.every(valid) && (!data.point || (valid(data.start)&&['x','y','z'].every(k=>Number.isFinite(data.point[k])))) &&
       [1,-1].includes(data.sign)&&[90,180,360].includes(data.arc)&&data.radius>=20&&data.radius<=6000&&
       [...$('cineDuration').options].some(o=>+o.value===data.seconds))plan=data;
  }catch{}
  let path,selected=plan.views.length-1,picking=false,preview=false,raf=0,position=0,prior;
  function note(text=''){$('cineMessage').textContent=text}
  function pin(){
    if(box.hidden||preview||picking||!plan.point||plan.mode!=='orbit'){
      if(!marker.hidden)marker.hidden=true;
      return;
    }
    marker.hidden=true;
    const uv=project(pose(),home,plan.point);
    if(!uv)return;
    const [x,y]=uv;
    if(Math.abs(x)>.49||Math.abs(y)*canvas.clientWidth>canvas.clientHeight*.49)return;
    marker.style.left=(.5+x)*canvas.clientWidth+'px';
    marker.style.top=(.5*canvas.clientHeight+y*canvas.clientWidth)+'px';
    marker.hidden=false;
  }
  function trace(){
    const points=plan.mode==='orbit'?[plan.point].filter(Boolean):plan.views;
    map(box.hidden?[]:path?.route||[],box.hidden?[]:points,plan.mode==='orbit');
  }
  function build(){
    note();path=null;
    try{path=makeFlight(plan,home,terrain,allowed)}catch(e){note(e.message)}
    if(path?.lift>1)note('Raised '+Math.ceil(path.lift)+' m to clear terrain. Check buildings in preview.');
    else if(path && path.length/plan.seconds>65)note('Fast flight. Try a longer duration for smoother scenery.');
    $('previewPath').disabled=$('recordPath').disabled=!path||picking;
    $('cineDistance').textContent=path?(path.length>999?(path.length/1000).toFixed(1)+' km':Math.round(path.length)+' m')+' · '+Math.round(3.6*path.length/plan.seconds)+' km/h':'';
    trace();pin();
  }
  function show(){
    box.scrollLeft=0;
    const circle=plan.mode==='orbit';
    $('circleTab').setAttribute('aria-pressed',circle);
    $('pathTab').setAttribute('aria-pressed',!circle);
    $('circleEditor').hidden=!circle;
    $('wayEditor').hidden=circle;
    $('circleHint').textContent=picking?'Tap the ground in the scene. Drag to look around first.':'Height is measured above the marked centre. The camera keeps it in view.';
    $('pickPoint').textContent=picking?(plan.point?'Cancel new centre':'Tap the landscape to begin'):'Choose a new centre';
    $('pickPoint').disabled=picking&&!plan.point;
    $('orbitOptions').hidden=!plan.point;
    $('orbitRadius').max=Math.max(1000,Math.ceil(plan.radius/500)*500);
    $('orbitRadius').value=plan.radius;
    $('radiusText').textContent=plan.radius+' m';
    if(plan.point){
      const height=Math.round(plan.start.z-plan.point.z);
      $('orbitHeight').max=Math.max(1000,Math.ceil(height/500)*500);
      $('orbitHeight').value=height;
      $('heightAbove').textContent=height+' m';
    }
    $('arc').value=plan.arc;
    $('directionBtn').textContent=plan.sign>0?'↻ Clockwise':'↺ Anticlockwise';
    $('cineDuration').value=plan.seconds;
    const scroll=$('shots').scrollTop;
    $('wayHint').hidden=plan.views.length>1;
    $('shots').replaceChildren();
    plan.views.forEach((v,i)=>{
      const b=document.createElement('button');
      b.innerHTML='<b>'+(i+1)+'</b><span>'+Math.round(v.az)+'° · '+Math.round(v.pitch)+'° tilt</span><small>'+Math.round(v.z+base)+' m MSL</small>';
      b.setAttribute('aria-pressed',i===selected);
      b.onclick=async()=>{
        if(!ready()||!allowed(v))return note('View outside flight limits.');
        brake();selected=i;show();
        await visit(v);
      };
      $('shots').append(b);
    });
    $('shots').scrollTop=scroll;
    $('levelRow').hidden=$('shotActions').hidden=selected<0;
    if(selected>=0)$('shotLevel').value=Math.round(plan.views[selected].z+base);
    $('earlier').disabled=selected<=0;
    $('later').disabled=selected===plan.views.length-1;
    $('addShot').disabled=plan.views.length>=16;
    build();
    try{localStorage.setItem(storeKey,JSON.stringify(plan))}catch{note('Storage unavailable. Keep this view open.')}
  }
  function pick(event){
    if(box.hidden||!picking||preview)return false;
    if(!ready()){note('Wait for the landscape to load.');return true;}
    brake();
    const rect=canvas.getBoundingClientRect(),start=pose();
    const pt=groundPick(start,home,(event.clientX-rect.left)/rect.width-.5,(event.clientY-rect.top-rect.height*.5)/rect.width,terrain);
    if(!pt||!allowed(pt)){note('Tap a nearer patch of ground below the skyline.');return true}
    plan.point=pt;plan.start={...start,z:Math.max(start.z,pt.z+5)};
    plan.radius=Math.max(20,5*Math.round(Math.hypot(start.x-pt.x,start.y-pt.y)/5));
    picking=false;show();return true;
  }
  let epoch=0;
  const report=e=>globalThis.viewerUI.feedback(e.message);
  function pause(){
    epoch++;
    cancelAnimationFrame(raf);raf=0;
    $('pausePath').textContent=position>=1?'Replay':'Resume';
  }
  function seek(t){
    position=t;
    const task=apply(path.at(t),true);
    $('cineSeek').value=Math.round(t*1000);
    const stamp=(plan.seconds*t).toFixed(1)+' / '+plan.seconds+' s';
    $('cineTime').textContent=task?'Loading…':stamp;
    if(task)return task.then(()=>{if(position===t)$('cineTime').textContent=stamp});
  }
  function run(){
    if(position>=1)position=0;
    const id=++epoch;
    let start=performance.now()-position*plan.seconds*1000;
    $('pausePath').textContent='Pause';
    async function frame(now){
      if(!ready()||document.hidden){pause();return}
      try{
        const task=seek(Math.min(1,Math.max(0,(now-start)/(plan.seconds*1000))));
        if(task){await task;start+=performance.now()-now}
      }catch(e){if(id===epoch){pause();report(e);$('cineTime').textContent='Retry'}return}
      if(id!==epoch)return;
      if(position>=1){pause();return}
      raf=requestAnimationFrame(frame);
    }
    raf=requestAnimationFrame(frame);
  }
  function playback(on){
    document.body.classList.remove('clearView');
    preview=on;
    deck.classList.toggle('cinematic',on);
    box.classList.toggle('transport',on);
    $('cinePlay').hidden=!on;
    $('cineEdit').hidden=on;
    pin();
  }
  function edit(){
    if(!preview)return;
    pause();playback(false);show();
    return visit(prior);
  }
  let visiting;
  async function visit(view){
    try{
      const pending=visiting=apply(view,false);
      if(pending){note('Loading view…');await pending;if(visiting===pending)build()}
      return true;
    }catch(e){note(e.message);return false}
  }
  function close(){
    if(box.hidden)return;
    edit();picking=false;box.hidden=true;
    toggle.setAttribute('aria-expanded','false');
    trace();pin();
  }
  toggle.onclick=()=>{
    if(!box.hidden)return close();
    if(!ready()){globalThis.viewerUI.feedback('Wait for the landscape to load.');return}
    brake();box.hidden=false;toggle.setAttribute('aria-expanded','true');
    picking=plan.mode==='orbit'&&!plan.point;show();
  };
  $('cineClose').onclick=close;
  $('circleTab').onclick=()=>{plan.mode='orbit';picking=!plan.point;show()};
  $('pathTab').onclick=()=>{plan.mode='path';picking=false;show()};
  $('pickPoint').onclick=()=>{picking=!picking;show()};
  $('orbitRadius').oninput=e=>{plan.radius=+e.target.value;$('radiusText').textContent=plan.radius+' m'};
  $('orbitRadius').onchange=show;
  $('orbitHeight').oninput=e=>{plan.start.z=plan.point.z+Number(e.target.value);$('heightAbove').textContent=e.target.value+' m'};
  $('orbitHeight').onchange=show;
  $('arc').onchange=e=>{plan.arc=+e.target.value;show()};
  $('directionBtn').onclick=()=>{plan.sign*=-1;show()};
  $('cineDuration').onchange=e=>{plan.seconds=+e.target.value;show()};
  $('addShot').onclick=()=>{
    if(!ready())return;
    brake();
    const v=pose(),last=plan.views.at(-1);
    if(last&&Object.keys(v).every(k=>Math.abs(last[k]-v[k])<.01))return note('Move, turn or zoom before adding the next view.');
    selected=plan.views.push(v)-1;show();$('shots').scrollTop=$('shots').scrollHeight;
  };
  $('plotShots').onclick=()=>{
    if(!ready())return;
    brake();
    if(!openMap())note('Waiting for the drone map. Try again or add a view here.');
  };
  function addPin(q){
    if(!ready() || !allowed(q))return 'Choose a point nearer the flight area.';
    if(plan.views.length>=16)return 'Maximum of 16 views. Remove one in the editor.';
    const cam=pose(), start=plan.views.at(-1) || cam;
    if(Math.hypot(q.x-start.x,q.y-start.y)<2)return 'Tap a different point on the map.';
    if(!plan.views.length)plan.views.push(cam);
    selected=plan.views.push({...start,x:q.x,y:q.y})-1;
    show();
    $('shots').scrollTop=$('shots').scrollHeight;
    return 'Waypoint '+(selected+1)+' added. Tap another point or go back to the flight plan.';
  }
  $('shotLevel').onchange=e=>{
    if(selected<0)return;
    const field=e.target;
    if(!field.value || !field.checkValidity()){
      field.value=Math.round(plan.views[selected].z+base);
      return note('Enter a whole number from −500 to 20000 m MSL.');
    }
    const view=plan.views[selected];
    view.z=field.valueAsNumber-base;
    show();visit(view);
  };
  $('replaceShot').onclick=()=>{if(ready()){brake();plan.views[selected]=pose();show()}};
  $('removeShot').onclick=()=>{plan.views.splice(selected,1);selected=Math.min(selected,plan.views.length-1);show()};
  function swap(offset){
    const next=selected+offset;
    [plan.views[next],plan.views[selected]]=[plan.views[selected],plan.views[next]];
    selected=next;show();$('shots').children[selected].scrollIntoView({block:'nearest'});
  }
  $('earlier').onclick=()=>swap(-1);$('later').onclick=()=>swap(1);
  $('previewPath').onclick=()=>{
    if(!ready())return;
    brake();build();if(!path)return;
    prior=pose();position=0;playback(true);run();
  };
  $('pausePath').onclick=()=>raf?pause():run();
  $('endPath').onclick=edit;
  $('cineSeek').oninput=e=>{
    pause();
    try{seek(+e.target.value/1000)?.catch(report)}catch(err){report(err)}
    pause();
  };
  $('recordPath').onclick=$('savePath').onclick=async()=>{
    if(!ready())return;
    brake();
    if(preview && !await edit())return;
    try{await visiting}catch(e){return note(e.message)}
    build();if(!path||!ready())return;
    record({at:path.at,seconds:plan.seconds,title:plan.mode==='orbit'?'Orbit':'Waypoint flight'});
  };
  for(const id of ['play','prev','next','progress','snapshot','gear','help','book','graph','reset','fly']){
    $(id)?.addEventListener('pointerdown',()=>{if(preview)edit()},true);
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&preview)pause()});
  addEventListener('blur',()=>{if(preview)pause()});
  addEventListener('keydown',e=>{
    if(!preview||document.querySelector("dialog[open]")||e.target=== $('cineSeek')&&e.code!=='Escape')return;
    if(e.code==='Escape'||e.code==='Space'){
      e.preventDefault();e.stopImmediatePropagation();
      if(e.code==='Escape')edit();else $('pausePath').click();
    }
  },true);
  return {pick,pin,close,trace,edit,addPin,get previous(){return plan.views.at(-1)??pose()},get level(){return Math.round(this.previous.z+base)},get plotting(){return !box.hidden && plan.mode==='path' && !preview},get playing(){return preview}};
}
