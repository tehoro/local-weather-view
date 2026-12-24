import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {wmo} from '../pages/landmark-meshes.js';
import {withoutWmo} from '../pages/buildings.js';
const survey=name=>JSON.parse(gunzipSync(readFileSync('pages/swiss/'+name+'.bin')));
test('WMO and Marchissy use complete finite station triangles',()=>{
 const village=survey('marchissy');
 assert.equal(village.length,271);
 const [[,,glass]]=wmo();
 assert.ok(glass.length>12000);
 for(const [x,y,mesh] of [...village,...wmo()]){
  assert.ok(Number.isFinite(x+y)&&mesh.length>0&&mesh.length%12===0);
  assert.ok(mesh.every(Number.isSafeInteger));
  for(let i=3;i<mesh.length;i+=12)assert.ok(mesh[i]===mesh[i+4]&&mesh[i]===mesh[i+8]);
 }
});
test('Geneva replacement keeps neighbouring buildings',()=>{
 const other=[1,3,3,90,0,3,0,0,1,0,1,1,0,1,2];
 const w=[1,17,3,140,0,17,340,2300,1560,2700,...Array(15).fill([950,2500]).flat(),0,1,2];
 const d=Int16Array.from([...other,...w,...other]);
 assert.deepEqual([...withoutWmo(d)],[...other,...other]);
 d[other.length+3]=135;
 assert.equal(withoutWmo(d),d);
});
test('Marchissy map data has local names, surveyed widths and continuous pairs',()=>{
 const roads=survey('marchissy-streets');
 assert.ok(roads.length>380);
 for(const [kind,width,xy] of roads){
  assert.ok(['road','service','path'].includes(kind)&&width>=1&&width<=6);
  assert.ok(xy.length>=4&&xy.length%2===0&&xy.every(Number.isInteger));
 }
 const labels=JSON.parse(readFileSync('pages/swiss/marchissy-names.json'));
 assert.equal(new Set(labels.map(r=>r[0])).size,14);
});
