import {windSea as createSea, vectors as windSlots} from './wind-water.mjs?v=972ad781ff09';
export {groundOnly} from './wind-water.mjs?v=972ad781ff09';
export const vectors=windSlots+6;
export const windSea=(scene,refresh)=>createSea(scene,refresh,vectors);
// Reflection and slope shading at the actual terrain intersection. No
// displacement of shorelines, depth buffers, sea ice or silhouettes.
const source=`
@group(0) @binding(24) var<storage,read> beach:array<vec4f>;


// Shared across the water and sand. Anchor the pulse to the closest point
// on the beach so its leading edge advances and recedes as a single sheet.
fn shoreWash(xy:vec2f,metres:f32,normalOut:vec2f,hs:f32,phaseOffset:f32)->vec2f {
 let coastPoint=xy-normalOut*metres;
 let tWash=s.windSea.x-1.;
 let carrier=s.swell[0];
 let groups=surfNoise(coastPoint*.011+vec2f(.024,-.013)*tWash);
 let shortSet=surfNoise(coastPoint*.039+vec2f(-.059,.04)*tWash);
 let packet=smoothstep(-.36,.38,groups+.54*shortSet);
 let roughEdge=surfNoise(xy*.19+vec2f(.22,.16)*tWash);
 let kCoast=length(carrier.xy);
 let nearDelay=mix(phaseOffset*kCoast,finiteDepth(kCoast*.22).y*50.,
   smoothstep(-.15,.35,-dot(carrier.xy/kCoast,normalOut)));
 let arrival=dot(carrier.xy,coastPoint)+carrier.z+nearDelay+.18*(3.2*groups+2.12*shortSet+.41*roughEdge);
 let pulse=.5+.5*sin(arrival);
 // Arrival decreases in time. Positive cosine means decreasing run-up.
 let retreat=smoothstep(-.68,.68,cos(arrival));
 let size=clamp(sqrt(hs)*(.79+.56*packet),.06,1.47);
 let edgeM=(mix(2.2,-2.7-4.*packet,pulse)+1.1*roughEdge)*size;
 let delta=metres-edgeM;
 let outline=1.-smoothstep(1.,4.+3.*size,abs(delta));
 let wet=smoothstep(-2.,2.,delta);
 let streak=surfNoise((xy-normalOut*edgeM)*.14+vec2f(groups,shortSet));
 let washFoam=outline*(.36+.31*pulse+.18*packet)*smoothstep(-.51,.13,shortSet+.6*streak+.35*roughEdge+.16*packet)*(1.-.89*retreat)*clamp(.77+.65*streak+.39*roughEdge,.12,1.);
 let film=washFoam+.12*wet*(.5+streak);
 return vec2f(film*(1.-smoothstep(1.,5.,metres))*(.42+.58*packet),wet);
}

fn surfNoise(coord:vec2f)->f32 {
 let cell=vec2u(vec2i(floor(coord)));
 let f=fract(coord);
 let u=f*f*(3.-2.*f);
 // Last corner uses (1597334677 + 3812015801) modulo 2^32. Avoid overflow during pipeline specialization.
 let prime=vec2u(1597334677u,3812015801u);
 var h=vec4u(cell.x*prime.x+cell.y*prime.y)+vec4u(0u,prime.x,prime.y,1114383182u);
 h=(h^(h>>vec4u(16u)))*2246822519u;
 let v=vec4f(h^(h>>vec4u(13u)))*2.3283064e-10;
 return mix(mix(v.x,v.y,u.x),mix(v.z,v.w,u.x),u.y)-.5;
}
fn upwindMetres(ij:vec2u)->f32 {
 let j=ij.y*32u+ij.x;
 return s.upwind[j>>2u][j&3u];
}
// At low viewing angles even a nearby pixel spans several crests.
// Keep their average light and foam, and resolve larger groups only.
fn waveShape(p:vec2f)->vec4f {
 let wide=vec2f(noise(vec3f(p*2.41,.33)),noise(vec3f(p*2.41,.74)));
 let fine=vec2f(noise(vec3f(p*9.2,.04)),noise(vec3f(p*9.2,.53)));
 return vec4f(wide,fine);
}
fn waveTrain(i:u32,dir:vec2f)->vec4f {
 let v=s.trains[i];
 let alignment=dot(v.xy,dir)*v.w;
 let a=abs(alignment);
 return vec4f(v.xy*select(-1.,1.,alignment>=0.),v.z,a*a*sqrt(a)*select(1.,a,i<18u));
}
// Keep wave phase physical. Trade unresolved slopes for variance rather
// than drawing crests that jump or reverse at the water refresh rate.
// Table follows the two 224-square pairs of bed and ray grids.
// xy = k/kDeep and integrated excess phase. z = group/phase speed.
fn finiteDepth(z:f32)->vec3f{
 if(z>=4.){return vec3f(1.,0.,.5);}
 let u=512.*sqrt(max(.0001,z));
 let j=200704u+min(1023u,u32(u));
 return mix(beach[j].xyz,beach[j+1u].xyz,fract(u));
}
fn sampleWidth()->f32{return max(1.,-s.localSnow.w-1.);}
fn timeFilter(k:f32)->f32{
 return 1.-smoothstep(1.57,3.14,s.transport.z*sqrt(9.81*k));
}
fn distantSea(dir:vec2f,wind:f32,reach:f32,shape:vec4f,base:vec3f,p:vec2f,d:vec3f,t:f32,day:f32,beam:f32,lakeWater:bool,area:f32)->vec3f {

 let time=s.windSea.x-1.;
 let q=p-.00021*s.transport.xy;
 let groups=noise(vec3f(q*vec2f(.21,.29),.006*time))*(1.-smoothstep(90.,380.,area));
 let foamGroup=noise(vec3f(q*1.07,.03*time+.54))*(1.-smoothstep(22.,95.,area));
 let bands=noise(vec3f(q*1.85,.038*time));
 let visibility=inverseSqrt(1.+area*.018)*(1.-smoothstep(110.,480.,area));
 // Foam persists in narrow clusters. The radial footprint grows much
 // faster than the transverse one, so attenuate the two axes separately.
 let pixel=t*1000.*s.cam.z/s.screen.x*sampleWidth();
 let fleckVisibility=(1.-smoothstep(4.,16.,pixel))*inverseSqrt(1.+area*.046);
 let eddies=noise(vec3f(q*5.7,.073*time+.37));
 let ripple=noise(vec3f(q*7.5,.14*time));
 let mottling=eddies*(1.-smoothstep(.12,.43,s.transport.z))+.62*ripple*(1.-smoothstep(.075,.24,s.transport.z));
 let chop=smoothstep(.4,8.,wind);
 let whitecaps=smoothstep(3.8,12.,wind)*(.12+.88*sqrt(reach/(reach+2500.)));
 let illum=clamp(beam/max(.035,s.sun.z),0.,1.);
 let white=day*vec3f(.715,.782,.82)*(.52+.48*illum);
 let grazing=pow(1.-clamp(abs(d.z),0.,1.),5.);
 let sky=mix(vec3f(.205,.245,.295),vec3f(.31,.45,.57),illum)*day*(.63+.37*illum);
 let sea=mix(base,sky,(.025+.33*grazing)*(.7+.3*chop));
 // Carry the same six longest waves through the resolution transition.
 // Filter along each wave vector, retaining side-on crests for longer.
 var carrier=0.;
 var power=.0001;
 if(area<160. && t<5. && wind>1.){
   let warped=p*1000.+shape.xy*15.+shape.zw*3.2+smoothstep(5.,32.,area)*vec2f(groups,foamGroup)*18.;
   for(var i=0u;i<6u;i++){
     let c=waveTrain(i,dir);
     let span=length(vec2f(area*dot(c.xy,d.xy),pixel*dot(c.xy,vec2f(-d.y,d.x))))+pixel*length(c.xy)*abs(d.z);
     let w=c.w*(1.-smoothstep(.8,3.4,span))*timeFilter(length(c.xy));
     carrier+=w*sin(dot(warped,c.xy)+c.z);
     power+=c.w*c.w;
   }
 }
 let resolved=(1.-smoothstep(45.,160.,area))*(1.-smoothstep(2.,5.,t));
 let ridge=carrier*inverseSqrt(power)*resolved;
 if(s.sun.z<.025){
   let amount=chop*(.46+.54*sqrt(reach/(reach+2500.)));
   let crossSea=vec2f(-dir.y,dir.x);
   let slope=dir*(.025*ridge+.024*bands*visibility)+crossSea*.026*fleckVisibility*mottling;
   waveMirror=vec4f(amount*slope,amount,.038*amount);
 }
 let rough=sea*(1.+chop*(.23*groups+.29*foamGroup+.39*visibility*bands+.43*fleckVisibility*mottling+.085*ridge));
 // Thresholding the six crossing carriers creates regular dots. Keep
 // their slopes for light, but let irregular groups decide where foam breaks.
 let flecks=smoothstep(.19,.57,1.03*mottling+.36*bands+.32*foamGroup+.17*groups)*fleckVisibility+
            .29*smoothstep(.17,.42,bands+.51*foamGroup+.31*groups)*visibility;
 let foam=whitecaps*(.015+.062*smoothstep(11.,25.,wind)+.06*groups+.09*foamGroup+.69*flecks);
 // Integrate unresolved slopes around the mirror direction. At low
 // sun angles the reflected path is narrower across than along the view.
 var glitter=vec3f(0.);
 let sun=s.sun.xyz;
 let alignment=dot(vec3f(d.xy,-d.z),sun);
 if(sun.z>0. && illum>0. && alignment>.68){
   let tint=mix(vec3f(1.,.96,.83),vec3f(1.,.46,.19),exp(-7.*sun.z));
   let lateral=d.x*sun.y-d.y*sun.x;
   let spread=.003+chop*(.008+.014*sqrt(reach/(reach+2500.)));
   let response=exp((min(1.,alignment)-1.-1.5*grazing*lateral*lateral)/spread);
   let sparkle=clamp(1.+.38*groups+.38*foamGroup+.24*ridge+visibility*1.1*bands+fleckVisibility*2.1*mottling,.06,2.7);
   glitter=tint*illum*smoothstep(0.,.06,sun.z)*response*(.14+.86*(.025+.71*grazing))*.021/spread*sparkle;
 }
 return mix(base,mix(rough+glitter,white,clamp(foam,0.,.8)),smoothstep(.1,2.,wind)*select(.96,.76,lakeWater));
}
fn localWaves(base:vec3f,p:vec2f,d:vec3f,t:f32,day:f32,beam:f32,lakeWater:bool)->vec3f{
 // Extend along the offshore bearing beyond the outer grid.
 let rel=(p-s.seaGrid.xy)*2.-16.;
 let coord=vec2f(16.)+rel*min(1.,14.999/max(.01,max(abs(rel.x),abs(rel.y))));
 let a=vec2u(coord);
 let f=fract(coord);
 let fetchLength=mix(mix(upwindMetres(a),upwindMetres(a+vec2u(1,0)),f.x),
                mix(upwindMetres(a+vec2u(0,1)),upwindMetres(a+vec2u(1,1)),f.x),f.y);
 let uv=coord*.25;
 let ij=vec2u(uv);
 let offset=ij.x+9u*ij.y;
 let b=fract(uv);
 let flow4=mix(mix(s.ocean[offset],s.ocean[offset+1u],b.x),mix(s.ocean[offset+9u],s.ocean[offset+10u],b.x),b.y);
 let duration=mix(mix(s.durationGrid[offset].x,s.durationGrid[offset+1u].x,b.x),mix(s.durationGrid[offset+9u].x,s.durationGrid[offset+10u].x,b.x),b.y);
 let vel=length(flow4.xy);
 let meanSpeed=length(flow4.zw);
 let wind=min(vel,28.);
 let developed=min(meanSpeed,26.);
 let dir=flow4.zw/max(.001,meanSpeed);
 let localDown=flow4.xy/max(.001,vel);
 let reach=min(fetchLength,duration);
 let projected=t*1000.*s.cam.z/s.screen.x*sampleWidth()/max(.012,abs(d.z));
 let irregular=smoothstep(7.,11.5,wind);
 // Bound phase changes over steep depth gradients in strong winds.
 let adjust=irregular;
 let coarse=max(smoothstep(1.15,2.8,t),smoothstep(3.,15.,projected));
 var shape=vec4f(0.);
 if(projected<160. && t<5.){shape=waveShape(p);}
 var distant=base;
 if(coarse>0.){distant=distantSea(dir,min(wind,developed*1.35),reach,shape,base,p,d,t,day,beam,lakeWater,projected);}

 var roll=vec2f(0.);var lift=0.;
 var whitewater=0.;
 var bank=0.;
 var windBed=vec3f(100.,0.,0.);
 if(!lakeWater && s.swell[0].w>0. && projected<310. && s.shore.z>.002){
   let atSea=p*1000.;
   let grid=(atSea-s.shore.xy)*.1+112.;
   let edge=max(abs(grid.x-112.),abs(grid.y-112.));
   var bed=vec4f(70.,1400.,0.,0.);
   var rayBed=vec4f(0.);
   // A coarser ring extends shore coverage out to 3.2 km.
   let outer=smoothstep(78.,104.,edge);
   if(edge>78. && edge<324.){
     let farUV=(grid-112.)/3.+112.;
     let cell=vec2u(farUV);
     let id=100352u+cell.y*224u+cell.x;
     let f=fract(farUV);
     let j=id+50176u;
     let cover=1.-smoothstep(285.,324.,edge);
     rayBed=mix(mix(beach[j],beach[j+1u],f.x),mix(beach[j+224u],beach[j+225u],f.x),f.y)*cover;
     bed=mix(bed,mix(mix(beach[id],beach[id+1u],f.x),mix(beach[id+224u],beach[id+225u],f.x),f.y),cover);
   }
   if(edge<104.){
     let cell=vec2u(grid);
     let id=cell.y*224u+cell.x;
     let frac=fract(grid);
     let j=id+50176u;
     rayBed=mix(rayBed,mix(mix(beach[j],beach[j+1u],frac.x),mix(beach[j+224u],beach[j+225u],frac.x),frac.y),1.-outer);
     bed=mix(bed,mix(mix(beach[id],beach[id+1u],frac.x),mix(beach[id+224u],beach[id+225u],frac.x),frac.y),1.-outer);
   }
   let depthM=max(.22,bed.x);
   let offshore=bed.zw/max(.5,length(bed.zw));
   let k0=length(s.swell[0].xy);
   let swellDir=s.swell[0].xy/k0;
   // Allow weak spill around oblique headlands, retaining a lee behind them.
   let shadow=smoothstep(.05,.86,dot(swellDir,offshore))*(1.-smoothstep(120.,520.,bed.y));
   // Preserve long-period head-on waves. Short seas lose coherence
   // near shallow reefs and waves arriving obliquely carry less shoreward flux.
   let shortBand=max(0.,s.transport.w-1.);
   let coastalFade=(1.-smoothstep(35.,420.,bed.y))*smoothstep(.3,.85,length(offshore));
   let glancing=1.-smoothstep(.05,.85,-dot(swellDir,offshore));
   let shelter=max(glancing*.44,clamp(rayBed.w,0.,1.)*.6);
   let transmission=(1.-.33*shortBand)*(1.-min(1.,s.transport.w)*coastalFade*
      (shelter+.34*shortBand*(1.-shelter)));
   let exposed=s.shore.z*(1.-.79*rayBed.w)*(1.-.93*shadow)*transmission;
   let hs=s.shore.w*exposed;
   let kd=k0*depthM;
   // Approximate finite-depth dispersion. Increase the shore-normal
   // wavenumber, preserving alongshore phase as the waves turn.
   let dispersion=finiteDepth(kd);
   let ratioK=min(5.,dispersion.x);
   // Local plane approximation on a gently sloping beach. On steep or
   // poorly resolved coasts retain the bounded terrain correction.
   let r=max(0.,bed.y);
   let slope=(max(0.,bed.x)+.8)/(r+40.);
   let shelf=smoothstep(.007,.015,slope)*(1.-smoothstep(.028,.06,slope))*
     (1.-smoothstep(400.,800.,r))*smoothstep(.35,.8,length(offshore));
   let onshore=smoothstep(-.15,.35,-dot(swellDir,offshore));
   let weight=shelf*onshore;
   let invSlope=1./clamp(slope,.015,.035);
   windBed=vec3f(depthM,shelf*invSlope,-dot(dir,offshore));
   let shoal=clamp(sqrt(.5*ratioK/dispersion.z),.9,1.8);
   let hLocal=hs*shoal;
   let energy=exposed*shoal*min(1.,.68*depthM/max(hLocal,.01));
   let seconds=s.windSea.x-1.;
   // The group envelope is carried by the five interfering trains.
   // Short-lived foam drifts locally instead of accumulating a
   // depth-dependent position error as the clock runs.
   let travel=p-.000035*s.transport.xy;
   let group=surfNoise(travel*30.);

   // Long swell can break on shallow reefs even in light local winds.
   let incoming=smoothstep(.08,.46,s.shore.w);
   let bound=mix(adjust,1.,incoming);
   let limitPhase=mix(2.4,7.,incoming*(1.-irregular));
   let phaseGain=limitPhase/(limitPhase+dispersion.y*invSlope);
   let slopeGrad=mix(rayBed.yz,-offshore*(ratioK-1.)*mix(1.,phaseGain*phaseGain,incoming),weight);
   var signal=0.;
   var facing=0.;
   var carrier=vec2f(0.);
   for(var i=0u;i<5u;i++){
     let train=s.swell[i];
     let k=length(train.xy);
     let footprintS=t*1000.*s.cam.z/s.screen.x*sampleWidth();
     let spanS=length(vec2f(projected*dot(train.xy,d.xy),footprintS*k));
     let resolved=1.-smoothstep(1.25,3.35,spanS*ratioK);
     let depthPhase=finiteDepth(k*depthM).y*invSlope;
     let delay=mix(k*rayBed.x,mix(depthPhase,limitPhase*depthPhase/(limitPhase+abs(depthPhase)),bound),weight);
     let phaseS=dot(train.xy,atSea)+train.z+delay;
     let wt=train.w*resolved;
     let c=cos(phaseS)*wt;
     let h=sin(phaseS)*wt;
     if(i==0u){carrier=vec2f(h,c);}
     signal+=h;
     facing+=c;
     roll+=(train.xy+k*slopeGrad)*c*energy;
     lift+=h*energy;
   }
   bank=.12*tanh(lift*k0*min(2.,ratioK)*5.);
   // The analytic signal gives the age since each local crest passed.
   // Spatial fluctuations ride with the wash rather than flickering per frame.
   if(depthM<5.*hs && hs>.035 && bed.y<480.){
     let envelope=length(vec2f(signal,facing))/max(.02,s.shore.w);
     // Group cancellation can reverse the apparent progress of the foam.
     // Keep the principal crest dominant while retaining groups for intensity.
     let crest=mix(carrier,vec2f(signal,facing),.22);
     let phi=atan2(crest.y,crest.x+.000001);
     let phaseAge=select(phi,phi+6.283185,phi< -1.25);
     let age=phaseAge/sqrt(9.81*k0);
     let along=vec2f(dot(swellDir,travel),dot(vec2f(-swellDir.y,swellDir.x),travel));
     let patchFoam=surfNoise(along*vec2f(38.,68.)+vec2f(group*.75,.012*seconds));
     let froth=surfNoise(along*vec2f(179.,242.)+vec2f(patchFoam,group)*1.8);
     let fineWash=surfNoise(travel*630.+vec2f(froth,patchFoam)*1.4)*(1.-smoothstep(1.5,8.,projected));
     let tear=patchFoam+.55*froth+.25*fineWash;
     let activeBreak=smoothstep(.12,.42,envelope+.36*group+.66*patchFoam+.25*froth);
     let limited=smoothstep(.48,1.04,hLocal/depthM*(.84+.55*envelope+.55*group));
     let broken=max(incoming,irregular);
     // Shift the fine breakup with the crest. The phase wrap falls outside the wake gate.
     let boreSpeed=min(6.,sqrt(9.81*depthM));
     let boreDir=normalize(swellDir-offshore*min(.78,onshore*.78));
     let movingFoam=surfNoise((atSea-boreDir*(age*boreSpeed))*.23+vec2f(froth,group));
     let elapsedWash=age+.32*patchFoam+.2*movingFoam;
     let startWash=smoothstep(-.52,.04,elapsedWash);
     let lip=exp(-(4.6+incoming*3.)*elapsedWash*elapsedWash);
     let remain=exp(-max(0.,elapsedWash)*(.88-.28*group));
     // The wake is faded on both sides of the phase wrap. The background
     // foam survives it, so its coverage must also be continuous there.
     let gate=smoothstep(-1.25,-.18,phaseAge)*(1.-smoothstep(3.4,5.,phaseAge));
     let tailFoam=remain*gate;
     let lace=smoothstep(-.35,.34,tear+.29*tailFoam-.14);
     let bubbles=clamp(.55+.64*froth+.48*fineWash+.24*patchFoam,.04,1.);
     let wake=remain*lace*(.4+.65*bubbles)*(.84+.52*movingFoam);
     let gust=smoothstep(5.,17.,wind);
     let drift=noise(vec3f(p*3.-localDown*wind*.002*seconds,.71));
     let spray=gust*lip*smoothstep(-.31,.36,drift+shape.z);
     let fade=smoothstep(-1.25,-.4,phaseAge)*(1.-smoothstep(3.4,5.,phaseAge))*(1.-smoothstep(3.,6.,age));
     whitewater=mix(1.,.12+.88*smoothstep(-.37,.24,tear+.42*group),broken)*limited*(.13+.87*activeBreak)*startWash*fade*min(.96,lip*(.27+.73*bubbles)+.86*wake+.25*spray);
     // A distant pixel covers many fragments of a breaking crest. Preserve
     // mean foam coverage with slower variation alongshore as details vanish.
     let blur=smoothstep(4.,22.,projected);
     let washLimit=smoothstep(.38,.96,hLocal/depthM*(.96+.48*group));
     let setWave=surfNoise(along*vec2f(12.,24.)+vec2f(-.018*seconds,0.));
     let sets=smoothstep(-.31,.34,setWave+.74*group+.28*patchFoam);
     let surge=smoothstep(-.24,.42,patchFoam+.72*group+.48*froth);
     let coverage=washLimit*(.14+.46*sets+.14*surge);
     let residual=washLimit*(.05+.24*surge+.12*sets)*mix(1.,.16+.73*lace,incoming);
     whitewater=mix(whitewater+.56*residual*(1.-whitewater),coverage,max(blur,.16*outer))*smoothstep(.0,.16,hs)*(1.-smoothstep(42.,160.,projected));
   }
   if(bed.y<34. && edge<104. && depthM<3. && projected<45.){
     let w=shoreWash(atSea,bed.y,offshore,hs,rayBed.x);
     let zone=smoothstep(.16,.65,hs)*(1.-outer)*(1.-smoothstep(15.,34.,bed.y))*(1.-smoothstep(1.,3.,depthM))*(1.-smoothstep(15.,45.,projected));
     // Keep the advancing crest intact. A small receding film remains at the waterline.
     let film=w.x*(1.-smoothstep(1.,10.,abs(bed.y)))*smoothstep(.12,.52,hs);
     let retained=whitewater*mix(.55,1.,smoothstep(-2.,9.,bed.y));
     whitewater=mix(whitewater,max(retained,film*.57),zone);
   }
   if(coarse>0.){
     distant*=clamp(1.+5.2*dot(roll,d.xy)+1.5*dot(roll,s.sun.xy)+2.4*bank,.55,1.5);
     waveMirror=vec4f(waveMirror.xy-roll,waveMirror.zw);
   }
 }
 let wash=vec3f(.78,.85,.88)*day*(.57+.43*clamp(beam/max(.035,s.sun.z),0.,1.));
 if(coarse>=1.){return mix(distant,wash,whitewater);}
 let growth=sqrt(max(0.,reach)/(reach+2500.));
 let cap=min(75.,.6+developed*developed*(.032+.57*growth));
 let breaking=smoothstep(3.8,12.,min(wind,developed*1.35))*(.22+.78*growth);
 let time=s.windSea.x-1.;
 let spindrift=smoothstep(10.,20.,wind)*growth;
 var oldCrest=0.;
 var plume=0.;
 var wavePower=.0001;
 let windChop=smoothstep(.25,7.5,wind);
 let steepness=(.117*sqrt(windChop)+.033*spindrift)*(.46+.54*growth);
 let footprint=max(.001,t*1000.*s.cam.z/s.screen.x*sampleWidth());
 let grazing=1./max(.045,abs(d.z));
 var grad=vec2f(0.);
 var crest=0.;
 var foamCrest=0.;
 var variance=0.;
 // First order displacement along the sightline, bounded at grazing angles.
 // One Newton correction of the sightline, combined with a
 // grazing-angle visibility estimate on back-facing facets.
 let face=-d.z+dot(roll,d.xy);
 let shift=lift/max(.036,face);
 let hiddenFace=(1.-smoothstep(-.012,.019,face))*(1.-smoothstep(.02,.1,-d.z));
 let metres=p*1000.-d.xy*clamp(shift,-15.,15.)*smoothstep(.01,.06,-d.z);
 // Modulate phase and amplitude over different distances to break up
 // long parallel crests. The existing 64³ weather texture is world fixed.
 let wide=shape.xy;let fine=shape.zw;let warp=wide*15.+fine*3.2;
 // Moving wave groups disrupt the repeating intersections of the six
 // longest wind trains. Independent phase shifts avoid bending all
 // wavelengths into the same parallel rows. Keep spectral speeds intact.
 var breakerNoise=vec3f(0.);
 if(irregular>0.){
   let adv=metres-.16*s.transport.xy;
   let uv=vec2f(dot(adv,dir),dot(adv,vec2f(-dir.y,dir.x)));
   let curl=surfNoise(adv*.023+vec2f(6.3,2.1));
   let knots=surfNoise(uv*vec2f(.074,.042)+vec2f(curl,1.8*curl));
   let tears=surfNoise((adv+vec2f(knots,curl)*5.)*.21);
   breakerNoise=vec3f(curl,knots,tears)*irregular;
 }
 let textureStrength=clamp(.95+.49*wide.x+.32*fine.y,.55,1.4);
 for(var i=0u;i<30u;i++){
    let c=waveTrain(i,dir);
    let k=length(c.xy);
    let ka=k*cap;

    let archive=select(s.seaGrid.z,0.,lakeWater);
    let energy=smoothstep(1.9,7.2,ka)*mix(1.,smoothstep(.55,2.8,k/max(.001,length(s.swell[0].xy))),archive);
    let slope=steepness*c.w*energy;
    // Project one pixel along the wave vector. Short unresolved waves
    // broaden highlights instead of aliasing into moving stripes.
    let area=footprint*length(vec2f(dot(c.xy,d.xy)*grazing,dot(c.xy,vec2f(-d.y,d.x))))+footprint*k*abs(d.z);
    let vis=(1.-smoothstep(.65,3.5,area))*timeFilter(k);
    variance+=slope*slope*(1.-vis*vis);
    if(vis*slope>.0002){
      var phase=dot(metres,c.xy)+c.z+dot(warp,c.xy)*min(1.,1.4/k);
      if(irregular>0. && i<12u){
        let v=select(breakerNoise.xy,breakerNoise.yx,(i&1u)==0u);
        phase+=v.x*select(-2.9,2.9,(i&2u)==0u)+v.y*1.65;
      }
      if(windBed.y>0. && k*windBed.x<4.){
        let turn=finiteDepth(k*windBed.x).y*windBed.y;
        phase+=mix(turn,turn/(1.+abs(turn)*.6),adjust)*clamp(3.*windBed.z,-1.,1.);
      }

      let w=slope*vis;
      grad+=c.xy*(w*cos(phase)/k);
      let rise=sin(phase);
      crest+=w*rise;
      // Suppress repeated long-wave intersections as short waves disappear.
      let foamWeight=w*mix(.42,1.,smoothstep(.31,.64,k));
      foamCrest+=foamWeight*rise;
      wavePower+=w*w;
      // Re-evaluate crests a fraction of a second earlier to leave
      // foam behind them. Spindrift comes from a source upwind.
      if(breaking>.04){
        let omega=sqrt(9.81*k);
        oldCrest+=foamWeight*sin(phase+.44*omega);
        if(spindrift>.005){
          plume+=w*sin(phase+.31*(omega-dot(c.xy,localDown)*wind*.63));
        }
      }
    }
 }
 let compression=clamp(.98-crest*1.3,.53,1.42);
 let n=normalize(vec3f(-grad*textureStrength/compression-roll-d.xy*hiddenFace*.04,1.));
 if(s.sun.z<.025){
   let detailMirror=vec4f(n.xy/max(.5,n.z),windChop*(.46+.54*growth),sqrt(variance));
   waveMirror=mix(detailMirror,waveMirror,coarse);
 }
 let eyeDot=clamp(dot(n,-d),.0,1.);
 let reflected=reflect(d,n);
 let viewZ=max(.0,reflected.z);
 let fresnel=.025+.71*pow(1.-eyeDot,5.);
 let sun=s.sun.xyz;
 let direct=clamp(beam/max(.035,sun.z),0.,1.);
 let glow=exp(-abs(sun.z)*7.);
 let colour=mix(vec3f(1.,.96,.83),vec3f(1.,.46,.19),glow);
 let skyTint=mix(vec3f(.31,.45,.57),vec3f(.12,.29,.48),smoothstep(.05,.8,viewZ));
 let skyAmbient=mix(vec3f(.205,.245,.295),skyTint,direct);
 let sunset=glow*smoothstep(-.14,.06,sun.z)*pow(max(0.,dot(reflected,sun)),6.);
 let skylightRef=day*(skyAmbient*(.63+.37*direct)+sunset*vec3f(.38,.17,.055));
 let spread=.0025+.005*windChop+.29*variance;
 let spec=exp((min(1.,dot(reflected,sun))-1.)/spread);
 let lunar=exp((min(1.,dot(reflected,s.moon.xyz))-1.)/spread)*pow(s.lunarSun.w,4.)*
            smoothstep(.01,.2,s.moon.z)*(1.-smoothstep(-.13,-.03,sun.z));
 let reflection=(colour*direct*spec*smoothstep(.0,.08,sun.z)*.033+
             vec3f(.0016,.0019,.0024)*lunar)/spread;
 let tint=select(vec3f(.011,.046,.065),vec3f(.011,.064,.083),lakeWater);
 let depth=mix(base,tint*day*(.46+.65*direct),select(.4,.76,lakeWater));
 let modulated=depth*clamp(.95+1.7*dot(n.xy,sun.xy)+.8*crest,.43,1.63);
 let lit=mix(modulated,skylightRef,fresnel)+reflection*(.14+.86*fresnel);
 var waterColour=lit;
 if(wind>3.8 && breaking>.001){
   let gain=inverseSqrt(wavePower+.0025)*(.98+wide.y*.39+fine.x*.55);
   let breakup=breakerNoise.y+.68*breakerNoise.z+.46*breakerNoise.x;
   let threshold=mix(1.64,.63,sqrt(breaking))+.12*irregular-.83*breakup;
   let front=smoothstep(threshold,threshold+.46,foamCrest*gain);
   let trail=smoothstep(threshold-.09,threshold+.48,oldCrest*gain);
   let fade=1.-smoothstep(.7,2.35,footprint*grazing*.16);
   let foam=(front+.39*trail)*smoothstep(0.,.15,breaking)*min(1.,wavePower*180.);
   let white=vec3f(.715,.782,.82)*day*(.52+.48*direct);
   waterColour=mix(lit,white,clamp(foam*fade*mix(1.,.13+.85*smoothstep(-.35,.23,breakup),irregular),0.,.95));
   if(wind>9.){
     // Short, evolving foam ribbons and faster spindrift. The broad gust
     // bends each patch and finer eddies shear its edges. Sample in world
     // metres so the streaks stay on the water when the camera moves.
     let down=localDown;
     let crossWind=vec2f(-down.y,down.x);
     let tearing=smoothstep(8.7,14.,wind)*growth*fade;
     var spray=0.;
     var stream=0.;
     if(spindrift>.005 && footprint<1.9){
       // World-space noise travels downwind. Elongate a local patch
       // by filtering either side of it, never rotate world coordinates.
       let flow=metres-.30*s.transport.xy;
       let gust=noise(vec3f(flow*.0042,.021*time));
       let eddy=noise(vec3f((metres-.43*s.transport.xy)*.010,.038*time+.51));
       let bend=crossWind*(3.8*gust+1.35*eddy);
       let mistUV=(metres-.60*s.transport.xy+bend)*.017;
       let frothUV=(flow+bend)*.013;
       let mist=.5*noise(vec3f(mistUV,.043*time))+
         .32*(noise(vec3f(mistUV-down*.015,.043*time))+noise(vec3f(mistUV+down*.015,.043*time)));
       let froth=.5*noise(vec3f(frothUV,.029*time+.23))+
         .32*(noise(vec3f(frothUV-down*.016,.029*time+.23))+noise(vec3f(frothUV+down*.016,.029*time+.23)));
       let plumeSource=smoothstep(.34,1.5,plume*gain+mist*1.7);
       let breakup=clamp(.61+1.05*eddy+.87*gust,.10,1.);
       spray=plumeSource*spindrift*breakup*(1.-smoothstep(.8,1.9,footprint));
       let fragments=smoothstep(.085,.38,froth+.5*mist+.28*eddy);
       let sourceWeight=clamp(.22+.57*trail+.56*plumeSource+.19*front,.22,1.);
       stream=fragments*sourceWeight*smoothstep(13.,22.,wind)*growth;
     }
     let veil=smoothstep(17.,32.,wind)*growth*smoothstep(.018,.35,t);
     waterColour=mix(waterColour,white,clamp(.20*tearing*front+.54*spray*fade+
                 stream*.53*(1.-smoothstep(.45,1.9,footprint))+.62*veil,0.,.91));
   }
 }
 return mix(mix(mix(base,waterColour,.94)*clamp(1.+2.4*bank+4.5*dot(roll,d.xy),.55,1.5),distant,coarse),wash,whitewater);
}
`;
export function compose(code){
 const settings='localSnow:vec4f }',sea='let pos=eye.xy+d.xy*stop;',land='+moonlight(hit,n));';
 if(![settings,sea,land].every(part=>code.includes(part)))throw Error('Water shader changed');
 // Standalone shader checks may omit night lighting.
 if(!code.includes("var<private> waveMirror:")) code+="\nvar<private> waveMirror:vec4f;";
 return code.replace(settings,'localSnow:vec4f,windSea:vec4f,seaGrid:vec4f,trains:array<vec4f,30>,upwind:array<vec4f,256>,transport:vec4f,ocean:array<vec4f,81>,durationGrid:array<vec4f,81>,swell:array<vec4f,5>,shore:vec4f }')
  .replaceAll(land,land+`
   waveMirror=vec4f(0.,0.,-1.,0.);
   if(s.windSea.x>0. && s.shore.z>.02 && s.shore.w>.03 && lake<.01 && surface<1. && hit.z>=0. && hit.z<.0018 && n.z>.982 && stop<1.5){
     let gridSand=(x*1000.-s.shore.xy)*.1+112.;
     let sep=max(abs(gridSand.x-112.),abs(gridSand.y-112.));
     if(sep<104.){
       let cellSand=vec2u(gridSand);
       let idSand=cellSand.y*224u+cellSand.x;
       let fSand=fract(gridSand);
       let sand=mix(mix(beach[idSand],beach[idSand+1u],fSand.x),mix(beach[idSand+224u],beach[idSand+225u],fSand.x),fSand.y);
       if(sand.y> -49. && sand.y<40.){
         let outward=sand.zw/max(.5,length(sand.zw));
         // The 18 m coastline grid and 2 m beach heights can disagree.
         // Fit the wash to the local sea-level contour on nearly flat sand.
         let runDistance=clamp((.0005-hit.z)*12500.,-18.,6.);
         let shoreN=mix(outward,n.xy/max(.01,length(n.xy)),.65);
         let sj=idSand+50176u;
         let delay=mix(mix(beach[sj].x,beach[sj+1u].x,fSand.x),mix(beach[sj+224u].x,beach[sj+225u].x,fSand.x),fSand.y);
         let sandLee=mix(mix(beach[sj].w,beach[sj+1u].w,fSand.x),mix(beach[sj+224u].w,beach[sj+225u].w,fSand.x),fSand.y);
         let sandShort=max(0.,s.transport.w-1.);
         let washHeight=s.shore.w*s.shore.z*(1.-.33*sandShort)*(1.-.34*sandShort)*
           (1.-min(1.,s.transport.w)*max(.9*sandLee,.44*(1.-smoothstep(.05,.85,-dot(shoreN,normalize(s.swell[0].xy))))));
         let front=shoreWash(x*1000.,runDistance,shoreN,washHeight,delay);
         let runup=(1.-smoothstep(78.,104.,sep))*(1.-smoothstep(.0004,.0018,hit.z))*smoothstep(.18,.7,washHeight)*(1.-smoothstep(.52,.99,dot(shoreN,normalize(s.swell[0].xy))));
         let sunWash=vec3f(.78,.85,.88)*day*(.57+.43*clamp(directSun/max(.035,s.sun.z),0.,1.));
         // Attenuate bright breakers frozen into the aerial photograph.
         let marginSand=smoothstep(-49.,-27.,sand.y)*(1.-smoothstep(22.,40.,sand.y));
         let film=runup*marginSand;
         let satSand=max(.001,max(bg.r,max(bg.g,bg.b)));
         let neutral=smoothstep(.56,.85,min(bg.r,min(bg.g,bg.b))/satSand);
         let tone=vec3f(.054,.079,.091)*day*(.7+.3*clamp(directSun/max(.035,s.sun.z),0.,1.));
         bg=mix(bg,min(bg,tone),film*neutral*.88);
         bg=mix(bg,vec3f(.04,.085,.098)*day,film*front.y*.58);
         bg=mix(bg,sunWash,film*front.x);
       }
     }
   }
   if(s.windSea.x>0. && lake>.001 && surface<1.){
     bg=mix(bg,localWaves(bg,x,d,stop,day,directSun,true),lake);
   }`)
  .replaceAll(sea,sea+`
  waveMirror=vec4f(0.,0.,-1.,0.);
  if(s.windSea.x>0.){water=localWaves(water,pos,d,stop,day,seaLight,false);}`)+source;
}
