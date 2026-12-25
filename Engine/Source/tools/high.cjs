const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{spawnSync}=require('node:child_process'),assert=require('node:assert/strict');
const dest=process.argv[3],to=f=>path.join(dest,f),F=require('../reference/field.js'),L=require('../reference/acoustic-lab.js'),ctx={RoomField:F};
const code=fs.readFileSync(require.resolve('../reference/engine.js'),'utf8');
vm.runInNewContext(code.replace('const api={solve,preview,','const api={imagePaths,solve,preview,'),ctx);
const cases=fs.readFileSync(to('physics-inputs.ndjson'),'utf8').trim().split('\n').map(JSON.parse).slice(25);
assert.equal(cases.length,60);
for(const s of cases)s.algorithms.push('image3@1','image4@1');
const extra=structuredClone(cases[0]);extra.screens=[];extra.physics.air_mode='off';extra.physics.patches=[];extra.materials[0].scatter=0;
cases.push(extra);
const batch=cases.map(s=>JSON.stringify(s)).join('\n')+'\n';
fs.writeFileSync(to('high-inputs.ndjson'),batch);
const r=spawnSync(process.argv[2],['batch'],{input:batch,maxBuffer:128e6,encoding:'utf8'});
assert.equal(r.status,0,r.stderr);
const results=r.stdout.trim().split('\n').map(JSON.parse),trace=[],counts=[0,0,0,0,0];
const faces=p=>[p[0],p[0]-8,p[1]-9,p[1],p[2],p[2]-3].findIndex(x=>x===0);
const tol=1e-12,rows=[],unit=(from,to)=>{const d=to.map((t,i)=>t-from[i]);return d.map(t=>t/Math.hypot(...d))};
for(const [i,s]of cases.entries()){
 const e=s.physics,temp=s.room.temperature_c,M=id=>s.materials.find(x=>x.id===id),air=e.air_mode==='off'?[0,0,0]:L.airLoss(temp,e.humidity_pct,e.pressure_kpa);
 const field={air,source:s.sources[0].device,receiver:s.receivers[0].device,faceScatter:s.room.walls.map(x=>M(x).scatter),screens:s.screens.map(o=>({...o,acoustic:{tl:M(o.material).tl_db}})),patches:e.patches.map(p=>({pos:[0,...p.center],size:[1,...p.size],acoustic:{face:p.face,alpha:M(p.material).alpha}}))};
 const cfg={size:s.room.size,listener:s.receivers[0].pos,temp,bounces:4,walls:s.room.walls.map(x=>M(x).alpha),field,yaw:0};
 const js=ctx.RoomEngine.imagePaths(cfg,s.sources[0].pos,ctx.RoomEngine.speedOfSound(temp)),paths=results[i].pairs[0].early;
 const seen=new Set(),errors=[],laws=[];
 for(const q of js){
  const key=q.points.slice(1,-1).map(faces).join('-'),p=paths.find(x=>x.bounces.map(b=>b.face).join('-')===key);
  if(!p||seen.has(key)){trace.push({i,key,missing:true});errors.push(Infinity);continue}
  seen.add(key);counts[q.order]++;
  const a=[q.gain,q.ms,...q.points.slice(1,-1).flat(),...q.absorb.map(x=>x/Math.max(.7,q.gain))];
  const b=[p.geometric_m,p.delay_ms,...p.bounces.flatMap(v=>v.point),...p.pressure];
  const delta=a.map((v,j)=>Math.abs(v-b[j])),error=Math.max(...delta);
  errors.push(error);
  const pts=[s.sources[0].pos,...p.bounces.map(v=>v.point),cfg.listener];
  for(let j=1;j<pts.length-1;j++){
   const axis=Math.floor(p.bounces[j-1].face/2),u=unit(pts[j-1],pts[j]),v=unit(pts[j],pts[j+1]);
   u[axis]=-u[axis];laws.push(...u.map((t,k)=>Math.abs(t-v[k])))
  }
  trace.push({i,key,a,b,error,relative:delta.map((v,j)=>a[j]?v/Math.abs(a[j]):null)})
 }
 const max=Math.max(...errors),law=Math.max(...laws);
 rows.push({case:i,count:paths.length,matches:seen.size,law,max,pass:seen.size===paths.length&&max<tol&&law<tol})
}
const last=results.at(-1).pairs[0],analytic=[];
for(const [seq,d] of [['0-1-0',2+2*8+6],['1-0-1-0',(8-2)+3*8+6],['0-1-0-1',2+3*8+(8-6)]]){
 const p=last.early.find(x=>x.bounces.map(b=>b.face).join('-')===seq);
 const expected=(1-extra.materials[0].alpha[1])**(p.bounces.length/2)/d;
 analytic.push({seq,d,actual:p.geometric_m,expected,pressure:p.pressure[1],pass:Math.abs(p.geometric_m-d)<tol&&Math.abs(expected-p.pressure[1])<tol})
}
const data={tol,counts,analytic,rows,max:Math.max(...rows.map(v=>v.max)),reflectionLaw:Math.max(...rows.map(v=>v.law))};
fs.writeFileSync(to('high.ndjson'),trace.map(x=>JSON.stringify(x)).join('\n'));
fs.writeFileSync(to('high.json'),JSON.stringify(data,null,2));
console.log(counts,analytic,data.max,data.reflectionLaw,rows.filter(r=>!r.pass).slice(0,3));
assert.ok([...rows,...analytic].every(r=>r.pass))
