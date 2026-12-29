import {library} from './library.mjs?v=42e963cdd4f3';
const $=id=>document.getElementById(id);
function menu(button,control,title,top){
 const box=document.createElement('div');
 box.className='directMenu'; box.hidden=true;
 button.parentNode.append(box);
 const heading=document.createElement('strong');heading.textContent=title;box.append(heading);
 const close=()=>{box.hidden=true;button.setAttribute('aria-expanded','false')};
 for(const opt of control?.options||[]){
   const item=document.createElement('button');
   item.type='button';item.value=opt.value;
   item.textContent=opt.text+(top?'':' s');
   item.onclick=()=>{control.value=opt.value;control.dispatchEvent(new Event('change',{bubbles:true}));close();button.focus()};
   box.append(item)
 }
 button.setAttribute('aria-expanded','false');
 button.onclick=()=>{
   if(!box.hidden)return close();
   if(control)for(const item of box.querySelectorAll('button'))item.setAttribute('aria-pressed',item.value===control.value);
   if(!control){
     $('savePhoto').textContent='Save photo · '+($('photoFormat').value==='jpeg'?'JPEG':'PNG');
     $('startVideo').hidden=$('record').hidden;
     $('startVideo').disabled=$('record').disabled;
     $('recentVideo').hidden=$('lastMovie').hidden;
   }
   box.hidden=false;button.setAttribute('aria-expanded','true');
   const r=button.getBoundingClientRect();
   box.style.left=Math.max(6,Math.min(innerWidth-box.offsetWidth-6,r.left+r.width/2-box.offsetWidth/2))+'px';
   box.style.top=(top?r.bottom+6:r.top-box.offsetHeight-6)+'px';
 };
 document.addEventListener('pointerdown',e=>{if(!box.contains(e.target)&&!button.contains(e.target))close()},true);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!box.hidden){close();button.focus()}});
 addEventListener('resize',close);
 if(!control){
   box.id='captureMenu';
   button.setAttribute('aria-controls',box.id);
   for(const [id,text,target] of [['savePhoto','Save photo'],['startVideo','Record video','record'],['recentVideo','Last video','lastMovie']]){
     const item=document.createElement('button');
     item.type='button';item.id=id;item.textContent=text;
     item.addEventListener('click',()=>{close();button.focus();if(target)$(target).click()});
     box.append(item)
   }
 }
}
export function organize(scene){
 if($('savedGroup'))return;
 const options=$('options'),root=$('panel').querySelector('.saved');
 const help=document.createElement('details');help.innerHTML='<summary>More about controls and flight</summary>';
 help.append(...options.querySelectorAll(':scope > small:not([id])'));
 const summaries=[];
 function group(id,title,read){
   const el=$(id)||document.createElement('details');el.id=id;
   const summary=el.querySelector(':scope > summary')||document.createElement('summary');
   summary.textContent=title;el.prepend(summary);options.append(el);
   if(read){
     const note=document.createElement('span');note.className='summaryNote';summary.append(note);
     summaries.push(()=>{const text=read();if(note.textContent!==text)note.textContent=text});
   }
   return el
 }
 const parent=id=>$(id).closest('label'),on=(id,txt)=>$(id).checked&&!parent(id).hidden?txt:'';
 const saved=group('savedGroup','Saved views & sharing',()=>'Bookmarks, iCloud and case studies');
 root.hidden=false;saved.append(root);
 $('book').hidden=true;
 saved.addEventListener('toggle',()=>{if(saved.open)$('book').click()});
 root.querySelector('form')?.after($('share'));
 library(root,true);
 const sync=$('sync');
 root.append(sync,$('transfer'));
 queueMicrotask(()=>{
   for(const item of root.querySelectorAll('.studyOpen,.study'))root.append(item);
 });
 const play=group('playGroup','Playback',()=> $('speed').value+' s per hour · '+($('smooth').checked?'Smooth transitions':'Forecast steps'));
 const nested=$('playback').querySelector('details');
 nested.replaceWith(...nested.children);$('playback').querySelector('summary').remove();
 play.append($('playback'));
 const quality=group('displayGroup','Display quality',()=>$('quality').selectedOptions[0].text+' · Test performance');
 quality.append($('quality').closest('.row'),$('rate'),$('stats'));
 const preference=document.createElement('div');
 preference.innerHTML=`<label>Adaptive playback
   <select id="playbackTarget">
     <option value="30">Smooth · 30 fps</option>
     <option value="24">Balanced · 24 fps</option>
     <option value="20" selected>Detailed · 20 fps</option>
   </select></label><small id="playbackHint"></small>`;
 $('quality').closest('.row').after(preference);
 const target=$('playbackTarget');
 globalThis.viewerUI.rememberSetting('playbackTarget',target);
 function refreshTarget(){
   const auto=$('quality').value==='auto', smooth=$('smooth').checked;
   target.disabled=!auto||!smooth;
   $('playbackHint').textContent=!auto?'Select Adaptive quality to use this setting.':
     !smooth?'Enable Smooth transitions under Playback.':
     target.value==='20'?'Detailed · up to 1280 px during playback':'Up to 1080 px during playback';
 }
 for(const id of ['quality','smooth','playbackTarget'])$(id).addEventListener('change',refreshTarget);
 refreshTarget();
 const weather=group('weather','Weather & sky',()=>[$('skySwitch').getAttribute('aria-pressed')==='true'&&!document.body.classList.contains('globalView')?'Clouds':'',$('hazeSwitch').getAttribute('aria-pressed')==='true'?'Haze':'',on('spectral','Twilight'),$('nightSky')?.checked?'Stars':'',$('skyLabels')?.checked?'Sky labels':''].filter(Boolean).join(' · ')||'Clear sky');
 const haze=document.createElement('input'), hazeLabel=document.createElement('label');
 haze.type='checkbox';haze.id='showHaze';
 hazeLabel.append(haze,' Show haze');
 const syncHaze=()=>{haze.checked=$('hazeSwitch').getAttribute('aria-pressed')==='true'};
 haze.onchange=()=>{$('hazeSwitch').click();syncHaze()};
 const particles=$('fall').closest('.group');
 particles.replaceWith(...particles.children);
 weather.append($('rainOption'),$('bowOption'),$('haloOption'),hazeLabel,$('camsOption'),$('camsNote'),parent('spectral'));
 const terrain=group('landGroup','Terrain & imagery',()=>[on('photo','Aerial imagery'),on('buildings','Buildings'),$('treeOption').hidden?'':on('showTrees','Trees'),$('artificialLights')?.checked?'Lights':''].filter(Boolean).join(' · ')||'Terrain');
 terrain.append(parent('photo'),$('photoNote'),$('eox'),$('cityOption'),$('treeOption'),$('ifsOption'),$('ifsNote'));
 $('quick').append(parent('names'));
 const camera=group('camera','Camera & controls',()=>[$('bearing').textContent,$('fov').textContent+' field of view',$('heightReadout').textContent].join(' · '));
 camera.append($('reset'),parent('motion'),$('motionNote'),parent('full'),parent('photoFormat'),$('record'),$('lastMovie'));
 group('units','Units',()=>[...$('units').querySelectorAll('select')].filter(el=>getComputedStyle(el.parentNode).display!=='none').map(el=>el.selectedOptions[0]?.text.replace('Auto · ','')).join(' · '));
 const info=group('more',scene.global?'View information':'Forecast information',()=>$('model').textContent);
 const about=group('aboutGroup','About & credits');
 about.append(options.querySelector(':scope > a'),$('device').parentElement,$('testInfo'),info.querySelector('footer'));
 info.querySelector('header').hidden=true;
 $('village').remove();
 const timeline=weather.querySelector(':scope > select');
 if(timeline){
   timeline.setAttribute('aria-label','Forecast time');
   play.append(timeline);
 }
 play.append($('hours'));
 const facts=document.createElement('div');
 facts.id='forecastFacts';
 facts.innerHTML='<strong id="factPlace"></strong><span id="factGround"></span><dl></dl>';
 const fields=facts.querySelector('dl');
 function row(key,title){
   const line=document.createElement('div'),name=document.createElement('dt'),value=document.createElement('dd');
   name.textContent=title;value.id=key;line.append(name,value);fields.append(line)
 }
 row('factModel',scene.global?'View':'Model');
 if(!scene.global)row('factRun','Model run');
 row('factValid',scene.global?'Local time':'Valid time');
 if(!scene.global){
   row('factSurface','Surface');
   row('factRain','Rain rate');
   row('factSnow','Snow rate');
   row('factDepth','Snow depth');
 }
 row('factCamera','Camera');
 info.append(facts);
 if(!scene.global){
   const tech=document.createElement('details');
   tech.id='microphysics';tech.innerHTML='<summary>Technical details</summary>';
   tech.append($('label'));
   info.append(parent('chartSwitch'),tech);
 }
 let ground='',depth='';
 const put=(id,value)=>{
   const el=$(id);
   if(el.textContent!==value)el.textContent=value;
 };
 function renderFacts(){
   if(!info.open||!$('panel').open)return;
   const text=id=>$(id).textContent;
   put('factPlace',text('placeTitle'));
   put('factGround',ground?'Ground elevation · '+ground+' MSL':'');
   const model=text('model').split(' · ')[0];
   const km=model.includes('ICON-EU')?6.5:model.includes('CH1')?1:scene.km||scene.spacingKm;
   put('factModel',scene.global?text('model'):model+(km&&!model.includes(' km')?' · '+km+' km':'')+' · '+(scene.minutes||60)+' min');
   if(!scene.global){
     put('factRun',scene.run.slice(0,13).replace('T',' ')+':00 UTC');
     put('factSurface',text('wxtemp')+' · '+text('wxwind'));
     put('factRain',text('wxrain'));
     $('factSnow').parentElement.hidden=$('wxsnow').parentElement.hidden||!(parseFloat(text('wxsnow'))>0);
     put('factSnow',text('wxsnow'));
     $('factDepth').parentElement.hidden=!depth;
     put('factDepth',depth);
   }
   put('factValid',text('day')+' · '+text('clock'));
   const height=[text('elevation'),text('msl')].filter(Boolean).join(' · ');
   put('factCamera',scene.global?height:height+'\n'+[text('flightTemp'),text('flightWind')].join(' · '));
 }
 globalThis.viewerUI.setGround=(g,d)=>{ground=g;depth=d;renderFacts()};
 const updates=new MutationObserver(renderFacts);
 for(const id of ['placeTitle','model','day','clock','readings','flightReadings'])
   updates.observe($(id),{subtree:true,childList:true,attributes:true,attributeFilter:['hidden']});
 updates.observe($('panel'),{attributes:true,attributeFilter:['open']});
 info.addEventListener('toggle',renderFacts);
 if(help.querySelector('small'))options.append(help);
 $('quick').hidden=true;
 const speed=document.createElement('button');speed.id='speedButton';speed.title='Playback speed · seconds per forecast hour';
 $('play').parentNode.append(speed);
 menu($('snapshot'),null,'Photo & video',true);
 menu(speed,$('speed'),'Seconds per forecast hour',false);
 menu($('qualitySwitch'),$('quality'),'Display quality',true);
 function refresh(){
   const val=$('speed').value+'s/h';
   if(speed.textContent!==val)speed.textContent=val;
   speed.hidden=play.hidden=$('play').hidden;
   syncHaze();
   for(const update of summaries)update()
 }
 options.addEventListener('change',refresh);
 const observer=new MutationObserver(refresh);
 for(const id of ['skySwitch','hazeSwitch','play','bearing','fov','heightReadout','model','driftOption','cityOption','panel'])
   observer.observe($(id),{attributes:true,attributeFilter:['aria-pressed','hidden','open'],childList:true});
 refresh();
}
