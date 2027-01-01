// OpenMapTiles data rendered locally. Keep text and geometry on the same zooming canvas.
export const credit='<a href="https://openfreemap.org/">OpenFreeMap</a> · <a href="https://openmaptiles.org/">© OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>'
let loading
export async function englishMap(L){
 loading??=Promise.all([new Promise((resolve,reject)=>{
 const script=document.createElement('script');script.src='./eclipse/protomaps.js?v=c3af044889a1';script.onload=resolve;script.onerror=reject;document.head.append(script)
 }),fetch('https://tiles.openfreemap.org/planet',{signal:AbortSignal.timeout(6500)}).then(r=>r.json())])
 const [,meta]=await loading,P=window.protomapsL,url=meta.tiles[0]
 if(!url.startsWith('https://tiles.openfreemap.org/planet/'))throw Error('Map source changed')
 const paintRules=[],labelRules=[]
 const area=(dataLayer,fill,filter,minzoom=0)=>paintRules.push({dataLayer,filter,minzoom,symbolizer:new P.PolygonSymbolizer({fill})})
 const line=(dataLayer,color,width,filter,minzoom=0)=>paintRules.push({dataLayer,minzoom,filter,symbolizer:new P.LineSymbolizer({color,width})})
 const classes=(...values)=>(z,f)=>values.includes(f.props.class)
 area('landcover','#c7dfbf',classes('wood','grass','forest','scrub'))
 area('landuse','#e1ded6',classes('residential','commercial','industrial'))
 area('park','#cfe6bc',undefined,8)
 area('water','#a1cde1');line('waterway','#98c6df',1.5,undefined,9)
 area('building','#d2c5bb',undefined,15)
 line('transportation','#fff',z=>z<11?.85:z<15?2:4,classes('minor','tertiary','residential','service','path'),9)
 line('transportation','#d6b877',z=>z<9?1.6:4,classes('motorway','trunk','primary','secondary'))
 line('transportation','#ffe9a6',z=>z<9?.85:2.5,classes('motorway','trunk','primary','secondary'))
 line('boundary','#b19ab6',1,(z,f)=>+f.props.admin_level<=4)
 const labelProps=['name:en','name_en','name:latin','name']
 const text={labelProps,fill:'#1c3548',stroke:'#fff',width:2}
 for(const [type,z,font] of [['country',2,'bold 15px sans-serif'],['city',4,'bold 14px sans-serif'],['town',7,'bold 13px sans-serif'],['village',10,'12px sans-serif'],['suburb',11,'12px sans-serif'],['neighbourhood',13,'12px sans-serif'],['hamlet',13,'12px sans-serif']]){
 labelRules.push({dataLayer:'place',minzoom:z,filter:classes(type),symbolizer:new P.CenteredTextSymbolizer({...text,font})})
 }
 labelRules.push({dataLayer:'transportation_name',minzoom:13,symbolizer:new P.LineLabelSymbolizer({...text,font:'11px sans-serif',width:1.6})})
 return P.leafletLayer({url,maxDataZoom:14,maxZoom:18,paintRules,labelRules,backgroundColor:'#f4efe5',attribution:credit,devicePixelRatio:Math.min(2,devicePixelRatio),keepBuffer:1,updateWhenIdle:true})
}
