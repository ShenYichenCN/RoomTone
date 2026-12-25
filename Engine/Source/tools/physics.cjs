// Exercise the frozen JS paths on the test side only. No reference file is changed.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
const crypto=require('node:crypto'),path=require('node:path'),F=require('../reference/field.js'),L=require('../reference/acoustic-lab.js');
const out=process.argv[3]||'evidence',save=(k,x)=>fs.writeFileSync(path.join(out,k),typeof x==='string'?x:JSON.stringify(x,null,2));
fs.mkdirSync(out,{recursive:true});
const raw=fs.readFileSync(require.resolve('../reference/AE-02-js-only.json'));
assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),'f7f2a2d06be220dd1c8b5cc34a059a8fed875721bcee3fd5787960ccdefbccc1');
const {records,room,src}=JSON.parse(raw),base=require('../examples/patches.json'),ctx={RoomField:F};
const code=fs.readFileSync(require.resolve('../reference/engine.js'),'utf8');
vm.runInNewContext(code.replace('const api={solve,preview,','const api={imagePaths,solve,preview,'),ctx);
const cases=records.map(r=>{
 const s=structuredClone(base);
 s.room.size=room.size;s.sources[0].pos=src;s.receivers[0].pos=room.listener;s.room.temperature_c=room.temp;
 s.screens=[];s.grid=null;s.materials[0].scatter=0;s.physics.air_mode='off';s.algorithms.pop();
 s.physics.patches=r.patches.map(({pos,size,acoustic:{face,alpha}},i)=>{
  let material='M'+i;s.materials.push({...s.materials[0],id:material,alpha});
  return {id:'T'+i,face,material,center:F.uv(face).map(j=>pos[j]),size:F.uv(face).map(j=>size[j])}
 });
 return s;
});
assert.equal(new Set(records.map(r=>r.face+r.kind)).size,24);
const control=structuredClone(cases[0]);control.physics.patches=[];cases.push(control);
for(let i=0;i<60;i++){
 const s=structuredClone(base),e=s.physics;s.grid=null;
 e.humidity_pct=[0,20,50,85,100][i%5];e.pressure_kpa=[80,101.325,110][i%3];s.room.temperature_c=[-10,0,20,40][Math.floor(i/15)];
 if(i%4!==0){
 s.sources[0].pos=[0.18+i*.018,1.73+i*.036,.41+i*.007];s.receivers[0].pos=[7.8-i*.019,6.23-i*.061,2.77-i*.014];
 s.screens[0].yaw=i*.44;s.sources[0].device.pattern='cardioid';s.receivers[0].device.pattern='super'
 }
 cases.push(s)
}
const batch=cases.map(x=>JSON.stringify(x)).join('\n')+'\n';
const proc=spawnSync(process.argv[2],['batch'],{input:batch,maxBuffer:20e6,encoding:'utf8'});assert.equal(proc.status,0,proc.stderr);
const rust=proc.stdout.trim().split('\n').map(JSON.parse);assert.equal(rust.length,cases.length);
save('physics-inputs.ndjson',batch);
const tol=1e-12,delta=(a,b)=>Math.max(...a.map((x,i)=>Math.abs(x-b[i]))),rows=[],orders=[];
for(const [i,r]of records.entries()){
 const p=rust[i].pairs[0].early[r.face],b=p.bounces[0];
 const errors=[delta(r.point,b.point),Math.abs(p.delay_ms-r.ms),delta(r.pressure,p.pressure),delta(r.reference,b.reflection)];
 const untouched=rust[i].pairs[0].early.every((q,f)=>f===r.face||delta(q.pressure,rust[24].pairs[0].early[f].pressure)<tol);
 const id=r.kind==='outside'?null:'T'+(r.patches.length-1);
 rows.push({face:r.face,kind:r.kind,hit:b.patch,js:r.pressure,rust:p.pressure,position:errors[0],delay:errors[1],pressure:errors[2],reflection:errors[3],relative:delta(r.pressure.map((v,j)=>p.pressure[j]/v),[1,1,1]),untouched,pass:b.patch===id&&untouched&&Math.max(...errors)<tol})
}
save('patches.json',rows);save('patches.csv',['face,kind,patch,point_m,delay_ms,pressure,reflection,relative,other5,pass',...rows.map(r=>[r.face,r.kind,r.hit,r.position,r.delay,r.pressure,r.reflection,r.relative,r.untouched,r.pass].join(','))].join('\n'));
const trace=[];
for(let i=25;i<cases.length;i++){
 const s=cases[i],e=s.physics,temp=s.room.temperature_c,M=id=>s.materials.find(x=>x.id===id),air=L.airLoss(temp,e.humidity_pct,e.pressure_kpa);
 const field={air,source:s.sources[0].device,receiver:s.receivers[0].device,faceScatter:s.room.walls.map(x=>M(x).scatter),screens:s.screens.map(o=>({...o,acoustic:{tl:M(o.material).tl_db}})),patches:e.patches.map(p=>({pos:[0,...p.center],size:[1,...p.size],acoustic:{face:p.face,alpha:M(p.material).alpha}}))};
 const cfg={size:s.room.size,listener:s.receivers[0].pos,temp,bounces:2,walls:s.room.walls.map(x=>M(x).alpha),field,yaw:0};
 const js=ctx.RoomEngine.imagePaths(cfg,s.sources[0].pos,ctx.RoomEngine.speedOfSound(temp)),paths=rust[i].pairs[0].early;
 const key=p=>[p[0],p[0]-8,p[1]-9,p[1],p[2],p[2]-3].findIndex(x=>x===0);
 const errs=[delta(rust[i].derived.air_db_m,air)];const seen=new Set();
 for(const q of js){
  const faces=q.points.slice(1,-1).map(key).join('-'),p=paths.find(x=>x.bounces.map(b=>b.face).join('-')===faces);
  assert.ok(p&&!seen.has(faces),i+' '+faces);seen.add(faces);
  const a=[q.gain,q.ms,...q.points.slice(1,-1).flat(),...q.absorb.map(x=>x/Math.max(.7,q.gain))];
  const b=[p.geometric_m,p.delay_ms,...p.bounces.flatMap(v=>v.point),...p.pressure];
  const error=delta(a,b);errs.push(error);trace.push([i,faces,a,b,error])
 }
 orders.push({case:i,count:paths.length,second:paths.length-6,air:errs[0],max:Math.max(...errs),pass:seen.size===paths.length&&Math.max(...errs)<tol})
}
save('paths.ndjson',trace.map(x=>JSON.stringify(x)).join('\n'));save('image2.json',orders);
console.log({patches:rows.filter(x=>x.pass).length,patchMax:Math.max(...rows.map(r=>r.pressure)),cases:orders.length,paths:trace.length,second:orders.reduce((r,x)=>r+x.second,0),airMax:Math.max(...orders.map(x=>x.air)),max:Math.max(...orders.map(x=>x.max)),tol});
assert.ok([...rows,...orders].every(x=>x.pass))
