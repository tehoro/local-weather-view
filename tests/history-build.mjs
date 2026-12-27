import {readFileSync,existsSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const root=process.env.LWV_SITE_DIR||'dist/site';
const read=file=>readFileSync(root+'/'+file,'utf8');
const hash=read('index.html').match(/name="viewer-build" content="([0-9a-f]{12})"/)[1];
for(const file of readdirSync(root).filter(n=>/\.(m?js|html)$/.test(n))){
 const text=read(file);
 assert.doesNotMatch(text,/tm72|704265eee056|private (preview|archive|trial)/i,file);
 for(const [,path,version] of text.matchAll(/["']\.\/((?:eclipse\/)?[\w-]+\.m?js)(?:\?v=([\w-]+))?["']/g)){
   assert.ok(existsSync(root+'/'+path),file+' -> '+path);
   if(path!=='leaflet.js')assert.equal(version,hash,file+' -> '+path);
 }
}
for(const f of ['eclipse.html','wave-compare.mjs','reflection-compare.mjs','live-sea.mjs'])assert.ok(!existsSync(root+'/'+f),f);
for(const f of ['eclipse/protomaps.js','eclipse/protomaps-license.txt','era5.html','sky.html'])assert.ok(existsSync(root+'/'+f),f);
// The guide is shared by the map and viewer and uses the same release hash.
assert.ok(read('index.html').includes('id="mapGuide"'));
assert.ok(read('shell.js').includes('attachGuide($("help"))'));
assert.ok(read('help.mjs').includes('guide.html?v='+hash));
const manual=read('guide.html');
assert.ok(manual.includes('controls.jpg?v='+hash));
assert.ok(manual.includes('type="search"'));
const illustrations=[...manual.matchAll(/src="(guide[/][a-z]+[.]jpg)[?]v=([a-f0-9]+)" data-shot/g)];
assert.ok(illustrations.length>=12);
for(const [,file,revision] of illustrations){
 assert.equal(revision,hash);
 assert.ok(existsSync(root+'/'+file),file);
}
console.log('Time Machine release files checked',hash);
