const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
const convert=require('../web/convert.js'),E=require('../reference/engine.js'),F=require('../reference/field.js'),S=require('../reference/scene-model.js'),L=require('../reference/acoustic-lab.js');
const limit=Number(process.argv[5]||2);
const base=process.argv[3]||path.resolve(__dirname,'../reference/legacy'),log=[];
const ctx={RoomField:F};require('node:vm').runInNewContext(fs.readFileSync(require.resolve('../reference/engine.js'),'utf8').replace('const api={solve,preview,','const api={imagePaths,solve,preview,'),ctx);
for(const name of fs.readdirSync(base,{recursive:true}).filter(n=>n.endsWith('.roomtone'))){
 const raw=JSON.parse(fs.readFileSync(path.join(base,name),'utf8').replace(/^\ufeff/,''));
 try{
 const {scene,note}=convert(raw,limit);
 const result=spawnSync(process.argv[2],['solve'],{input:JSON.stringify(scene),encoding:'utf8',maxBuffer:8e6});
 assert.equal(result.status,0,result.stderr);const rust=JSON.parse(result.stdout);
 const old=S.load(raw);const err=[],reflected=[];let pathCount=0;
 old.sources.filter(t=>t.enabled).forEach((src,i)=>{
 const room={...old.room,walls:old.room.walls.map(w=>w.alpha),field:F.prepare(old,src,L)};
 const d=E.direct(room,src.pos);
 const paths=ctx.RoomEngine.imagePaths({...room,bounces:Math.min(limit,room.bounces)},src.pos,E.speedOfSound(room.temp));
 assert.equal(paths.length,rust.pairs[i].early.length);
 for(const q of paths){
   const points=q.points.slice(1,-1);
   const matches=rust.pairs[i].early.filter(p=>p.bounces.length===points.length&&p.bounces.every((b,u)=>b.point.every((x,j)=>Math.abs(points[u][j]-x)<1e-12)));
   assert.equal(matches.length,1);
   const p=matches[0];pathCount++;
   reflected.push(Math.abs(q.ms-p.delay_ms),...q.absorb.map((v,k)=>Math.abs(v*10**(src.level/20)/Math.max(.7,q.gain)-p.pressure[k])));
 }
 err.push(...d.bands.map((b,j)=>Math.abs(b*Math.max(d.left,d.right)*10**(src.level/20)-rust.pairs[i].direct.pressure[j])));
 });
 assert.ok(Math.max(...err)<1e-12);
 assert.ok(Math.max(0,...reflected)<1e-12);log.push({name,pathCount,reflectedMax:Math.max(0,...reflected),enabled:scene.sources.length,note,algorithms:scene.algorithms,max:Math.max(...err)})
 }catch(e){log.push({name,error:e.message})}
}
fs.writeFileSync(path.join(process.argv[4]||'evidence',limit===2?'legacy.json':'legacy4.json'),JSON.stringify(log,null,2));
console.table(log.map(({name,enabled,max,error})=>({name,enabled,max,error})));assert.equal(log.length,8);assert.ok(log.every(row=>!row.error))
