// Preserve the exact ground intersection and terrain normal at the
// current resolution. Weather, imagery, foliage and lighting stay live.
export function terrainSource(code) {
  function segment(start,end) {
    const i=code.indexOf(start), j=code.indexOf(end,i+start.length);
    if(i<0 || j<0)throw Error("Missing terrain section "+start);
    return code.slice(i,j);
  }
  const camera=segment(" let uv=(pix.xy-.5*s.screen.xy)"," // Above the boundary");
  const march=segment(" var t=entry+.003;", "   stop=t;");
  const point=segment("   let point=eye+d*t;","   // Imagery may end");
  const normal=segment("   let delta=mix(.005,.016,", "   surface=shore*");

  const tail=segment("   break;\n  }\n  var stride=clamp(gap*.35", " // The planet continues");
  const advance=tail.slice(tail.indexOf("  var stride="));
  const setup=segment(" var entry=0.;"," let airEnd=entry+30.;");
  for(const block of [march,normal,tail])
    if(code.split(block).length!==3)throw Error("Unexpected terrain variant");
  const cached=code.replaceAll(march,`
 let extent=select(horizonRange(),182.,horizonRange()>100.);
 let cached=bitcast<vec4f>(textureLoad(fixedGround,vec2i(pix.xy),0));
 let t=cached.x;
 if(t>0.){
`).replaceAll(normal,"   let n=cached.yzw;\n").replaceAll(tail," }\n");
  return cached+`
@group(1) @binding(2) var fixedGround:texture_2d<u32>;
@fragment fn traceGround(@builtin(position) pix:vec4f)->@location(0) vec4u{
`+camera+setup+march+point+normal+`
   return bitcast<vec4u>(vec4f(t,n));
  }
${advance} return vec4u(0u);
}`;
}

export function stationaryTerrain(dev,code,sceneLayout,constants,format) {
  const layout=dev.createBindGroupLayout({entries:[{binding:2,visibility:GPUShaderStage.FRAGMENT,texture:{sampleType:"uint"}}]});
  let pipes, stored, failed=false;
  const complete=(async()=>{
    const module=dev.createShaderModule({code:terrainSource(code)});
    const errors=(await module.getCompilationInfo()).messages.filter(m=>m.type==="error");
    if(errors.length)throw Error(errors.map(m=>m.lineNum+" "+m.message).join("; "));
    const pipe=(entryPoint,format,bindGroupLayouts)=>dev.createRenderPipelineAsync({
      layout:dev.createPipelineLayout({bindGroupLayouts}),vertex:{module,entryPoint:"vs"},
      fragment:{module,entryPoint,constants:{...constants},targets:entryPoint==='fs'?[{format},{format:'rg16float'}]:[{format}]},
    });
    pipes=await Promise.all([pipe("traceGround","rgba32uint",[sceneLayout]),
      pipe("plainFS",format,[sceneLayout,layout]),pipe("fs",format,[sceneLayout,layout]),pipe("backdropPass","rgba32uint",[sceneLayout,layout])]);
  })().catch(error=>{failed=true;console.warn("Terrain cache unavailable",error)});
  function clear(){
    stored?.texture.destroy();stored=null;
  }
  function select(cmd,group,w,h,key){
    if(!pipes || failed || !key || w*h>2400000){clear();return}
    if(stored && (stored.w!==w || stored.h!==h))clear();
    if(!stored){
      const texture=dev.createTexture({label:"Stationary terrain",size:[w,h],format:"rgba32uint",
        usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING});
      const view=texture.createView();
      const binding=dev.createBindGroup({layout,entries:[{binding:2,resource:view}]});
      stored={texture,view,binding,w,h,key:null};
    }
    if(stored.key!==key){
      const pass=cmd.beginRenderPass({label:"Ground fill",colorAttachments:[{
        view:stored.view,loadOp:"clear",storeOp:"store",clearValue:[0,0,0,0]}]});
      pass.setPipeline(pipes[0]);pass.setBindGroup(0,group);pass.draw(3);pass.end();
      stored.key=key;
    }
    return {plain:pipes[1],full:pipes[2],backdrop:pipes[3],binding:stored.binding};
  }
  return {select,clear,complete};
}
