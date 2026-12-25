'use strict'
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{spawn}=require('node:child_process'),{once}=require('node:events');
const T=require('../reference/transport.js'),O=require('../reference/onset.js'),L=require('../reference/acoustic-lab.js'),E=require('../reference/engine.js');
const rows=[],inputs=[],stats=[],convergence=[];
function check(name,ref,out){
 if(ref&&typeof ref==='object'){if(Array.isArray(ref))assert.equal(out.length,ref.length);for(const k in ref)check(name+'.'+k,ref[k],out[k]);return}
 const error=typeof ref==='number'&&Number.isFinite(out)?Math.abs(ref-out):ref===out?0:Infinity;
 rows.push({name,ref,out,error,relative:typeof ref==='number'&&ref?error/Math.abs(ref):null,pass:error<1e-12})
}
(async()=>{
 const p=spawn(path.resolve(process.argv[2]),['serve','0'],{windowsHide:true});
 try{
 const base=(await once(p.stdout,'data'))[0].toString().trim();
 async function post(data,route='analyze',ok=true){const res=await fetch(base+'v1/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const o=await res.json();assert.equal(res.ok,ok,o.error);return o}
 for(const kind of ['smooth','mixed','uneven','diffuse','patches','screen','flush','directional','short','absorber','spectral','swap','beam']){
 const s=structuredClone(require('../examples/patches.json')),m=s.materials;s.algorithms.push('image3@1','image4@1');s.grid=null;
 s.sources[0].pos=[2.1,4.1,1.15];s.receivers[0].pos=[5.4,6,1.91];
 if(!['screen','flush','directional'].includes(kind))s.screens=[];
 if(kind==='flush')Object.assign(s.screens[0],{pos:[.05,4,1.5],size:[.1,7,3]});
 if(kind==='screen')s.screens[0].yaw=37;
 if(kind!=='patches')s.physics.patches=[];
 if(kind==='swap')[s.sources[0].pos,s.receivers[0].pos]=[s.receivers[0].pos,s.sources[0].pos];
 if(kind==='smooth')m[0].scatter=0;
 if(kind==='diffuse')m[0].scatter=1;
 if(kind==='absorber')m[0].alpha=[1,1,1];
 if(kind==='spectral')s.sources[0].spectrum_db=[-6,0,3];
 if(kind==='uneven'){m[1].scatter=.82;m[2].scatter=0;s.room.walls=['wall','panel','felt','wall','panel','wall']}
 if(['directional','beam'].includes(kind))s.sources[0].device.pattern='speaker';
 const e=s.physics,temp=s.room.temperature_c,M=id=>m.find(x=>x.id===id),air=L.airLoss(temp,e.humidity_pct,e.pressure_kpa);
 const field={air,source:{...s.sources[0].device,beamBands:{horizontal:s.sources[0].device.horizontal,vertical:s.sources[0].device.vertical}},receiver:s.receivers[0].device,faceScatter:s.room.walls.map(x=>M(x).scatter),screenPaths:true,screens:s.screens.map(o=>({...o,acoustic:{tl:M(o.material).tl_db}})),patches:e.patches.map(p=>({pos:[0,...p.center],size:[1,...p.size],acoustic:{face:p.face,alpha:M(p.material).alpha}}))};
 const cfg={rays:512,orders:20,seconds:kind==='short'?.15:.6,seed:33};
 const body={scene:s,source:'S1',receiver:'R1',transport:cfg,fast:kind!=='beam'};inputs.push(structuredClone(body));
 if(kind==='absorber'){await post(body,'analyze',false);m[0].alpha=[.98,.98,.98];inputs.push(structuredClone(body))}
 const r=await post(body),t=r.transport,js=T.trace({field,size:s.room.size,rays:cfg.rays,bounces:cfg.orders,source:s.sources[0].pos,listener:s.receivers[0].pos,walls:s.room.walls.map(x=>M(x).alpha)},E.speedOfSound(temp),cfg.seconds,()=>{},cfg.seed);
 for(const k of ['forward','earlyByOrder','byOrder','mirror','scattered','estimates'])check(kind+'.'+k,js.diagnostics[k],t[k]);
 check(kind+'.cut',js.truncated,t.truncated);
 for(const side of t.before_crossover)check(kind+'.synthesis',t.bin_energy,side);
 for(let i=0;i<3;i++){
 const v=t.earlyByOrder.concat(t.byOrder).reduce((sum,a)=>sum+a[i],0)*10**(s.sources[0].spectrum_db[i]/10);
 check(kind+'.account'+i,v,t.bin_energy[i]);
 if(kind==='smooth')check('noMixed',0,t.scattered[i]);
 if(kind==='diffuse')check('noMirror',0,t.mirror[i]);
 }
 if(kind==='absorber'){assert.ok(t.bin_energy.every((v,i)=>v<stats[1].energy[i]));assert.ok(r.drr_db>stats[1].drr)}
 else check(kind+'.DRR',10*Math.log10(r.response_energy.dry/r.response_energy.wet),r.drr_db);
 if(kind==='short')assert.ok(t.truncated);
 if(kind==='beam'){check('beam.axis',[1,1,1],r.beam[180].horizontal);check('beam.half',.5,r.beam[225].horizontal[1]);check('beam.rear',[0,0,0],r.beam[0].vertical)}
 if(kind==='swap'){const orig=stats.find(x=>x.kind==='mixed');check('reciprocity',orig.energy,t.bin_energy)}
 stats.push({kind,drr:r.drr_db,cut:t.truncated,energy:t.bin_energy,gap:t.directional_relative_gap});
 if(kind==='mixed'){
  for(const rays of [128,1024,4096])for(let seed=0;seed<4;seed++){
   const a=(await post({...body,transport:{...cfg,rays,seed}})).transport;convergence.push({rays,seed,energy:a.bin_energy,gap:a.directional_relative_gap})
  }
  for(const invalid of [{orders:2},{rays:0},{seconds:1e10}])await post({...body,transport:{...cfg,...invalid}},'analyze',false);
  await post({...body,scene:{...s,algorithms:['direct@1']}},'analyze',false)
 }
 }
 // Independent fifth-order lattice sum. Uniform walls, no air, source or receiver gain.
 {
 const s=structuredClone(inputs[0].scene);s.physics.air_mode='off';s.materials[0].alpha=[.2,.2,.2];s.grid=null;
 const req={scene:s,source:'S1',receiver:'R1',fast:true,transport:{rays:256,orders:5,seconds:1,seed:0}};
 inputs.push(structuredClone(req));const response=await post(req);
 let total=0,count=0;
 for(let x=-5;x<=5;x++)for(let y=-5;y<=5;y++)for(let z=-5;z<=5;z++){
 if(Math.abs(x)+Math.abs(y)+Math.abs(z)!==5)continue;
 const d=[x,y,z].map((n,i)=>{const side=s.room.size[i],u=s.sources[0].pos[i];return (Math.abs(n)%2?side-u:u)+n*side-s.receivers[0].pos[i]});
 total+=.8**5/d.reduce((a,x)=>a+x*x,0);count++
 }
 check('analytical.lattice.count',102,count);
 check('analytical.order5',Array(3).fill(total),response.transport.mirror);
 const dry=await post({...req,transport:undefined,scene:{...s,algorithms:['direct@1']}});
 let direct=0,wet=0;
 for(const key of ['left','right'])for(let i=0;i<response[key].length;i++){
 const a=dry[key][i]||0;direct+=a*a;wet+=(response[key][i]-a)**2
 }
 check('independent.channel.DRR',10*Math.log10(direct/wet),response.drr_db);
 const pane={...require('../examples/patches.json').screens[0],size:[.1,9,3]};
 s.screens=Array.from({length:24},(_,i)=>({...pane,id:'B'+i}));s.materials[1].tl_db=[120,120,120];
 await post(req,'analyze',false);
 for(const o of s.screens)o.pos=[4,4.5,1.5];
 inputs.push(structuredClone(req));
 const under=await post(req);
 assert.ok(under.transport.screen_air_underflows.every(x=>x>0));check('TL.underflow',true,under.transport.screen_air_underflows.every(x=>x>0));
 }
 for(const name of ['short','dc','loud','weak','isolated','early','direct','long']){
 const a=new Float32Array(name==='long'?480000:name==='short'?4000:12000),b=a.slice();
 if(name==='dc')a.fill(.025);if(name==='loud'||name==='weak')for(let j=0;j<900;j++)b[j]=Math.sin(j)*(name==='loud'?.03:.00001);
 a[name==='direct'?6:1200]=1;if(name!=='direct'){b[name==='early'?20:550]=.02;if(name!=='isolated')b[551]=.01}
 const info=O.inspect({left:a,right:b,fs:48000});
 for(const choice of ['candidate','legacy']){
 const r=await post({left:[...a],right:[...b],fs:48000,onset_mode:choice},'ir');check(name,info,r.onset);check(name+'.ms',info[choice]*1000/48000,r.direct_ms)
 }}
 await post({left:[0],right:[0],fs:48000,onset_mode:'candidate'},'ir',false);
 }finally{p.kill();const bad=rows.filter(r=>!r.pass);fs.writeFileSync(process.argv[3],JSON.stringify({inputs,rows,stats,convergence,bad}));console.log(rows.length,'failed',bad.length,bad.slice(0,3));if(bad.length)process.exitCode=1}
})().catch(e=>{console.error(e);process.exitCode=1})
