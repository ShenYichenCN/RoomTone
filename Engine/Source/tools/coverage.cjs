const {spawn}=require('node:child_process'),{once}=require('node:events'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),C=require('../reference/coverage.js'),L=require('../reference/acoustic-lab.js');
(async()=>{
 const p=spawn(path.resolve(process.argv[2]),['serve','0'],{windowsHide:true}),rows=[],cases=[];
 try{
 const base=String((await once(p.stdout,'data'))[0]).trim();
 for(const [pattern,recv]of [['omni','omni'],['speaker','omni'],['cardioid','super']]){
 const scene=structuredClone(require('../examples/patches.json')),point=[2.85,4,1.5],src=scene.sources[0],rx=scene.receivers[0];
 scene.screens[0].yaw=35;src.device.pattern=pattern;rx.device.pattern=recv;rx.device.yaw=136;
 const room={temp:20,size:scene.room.size,field:{air:L.airLoss(20,50,101.325),source:{...src.device,beamBands:src.device},receiver:rx.device,screens:scene.screens.map(o=>({...o,acoustic:{tl:scene.materials[1].tl_db}}))}};
 const body={scene,source:src.id,receiver:rx.id,point},request=async x=>fetch(base+'v1/coverage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(x)});
 cases.push(body);
 const res=await request(body);assert.ok(res.ok);const rust=await res.json();assert.equal(rust.cells.length,1176);
 const source={...src,enabled:true,level:0};
 const grid=C.grid(room,source,point[2]),probe=C.at(room,source,point);
 assert.equal(C.csv(grid,probe).trim().split('\r\n').length,1178);
 const old=[probe,...grid.cells];
 for(const [i,a] of [rust.probe,...rust.cells].entries()){
 const ref=old[i],flat=v=>[...v.point,...v.levels,...v.loss,v.hits,v.distance,v.delayMs,v.status];
 const actual=flat(a),target=flat(ref),errors=target.map((v,j)=>actual[j]===v?0:Number.isFinite(actual[j])&&Number.isFinite(v)?Math.abs(v-actual[j]):Infinity);
 const max=Math.max(...errors);rows.push({pattern,i,max,pass:max<1e-12,actual,target,relative:errors.map((v,j)=>typeof target[j]==='number'&&target[j]?v/Math.abs(target[j]):null)})
 }
 assert.deepEqual((await (await request({...body,probe_only:true})).json()).probe,rust.probe);
 assert.equal((await request({...body,point:[-1,2,3]})).status,400)
 }
 }finally{p.kill();fs.writeFileSync(process.argv[3],JSON.stringify({cases,rows}));const bad=rows.filter(r=>!r.pass);console.log(rows.length,'bad',bad.length,bad.slice(0,1));if(bad.length)process.exitCode=1}
})().catch(e=>{console.error(e);process.exitCode=1})
