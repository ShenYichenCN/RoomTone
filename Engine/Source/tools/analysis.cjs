const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{spawn}=require('node:child_process'),{once}=require('node:events');
const lab=require('../reference/acoustic-lab.js'),E=require('../reference/engine.js'),F=require('../reference/field.js');
const rows=[],inputs=[];
function compare(name,ref,value,tol=1e-12){
 if(Array.isArray(ref))assert.equal(ref.length,value.length);
 if(ref&&typeof ref==='object'){for(const k in ref)compare(name+'.'+k,ref[k],value[k],tol);return}
 const error=typeof ref==='number'&&typeof value==='number'?Math.abs(ref-value):ref===value?0:Infinity;
 rows.push({name,ref,value,error,relative:typeof ref==='number'&&ref!==0?error/Math.abs(ref):null,tol,pass:error<tol})
}
(async()=>{
 const p=spawn(path.resolve(process.argv[2]),['serve','0'],{windowsHide:true});
 try{
 const base=(await once(p.stdout,'data'))[0].toString().trim();
 async function post(route,data){inputs.push(data);const res=await fetch(base+'v1/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const o=await res.json();assert.ok(res.ok,o.error);return o}
 for(const test of ['unit','window','decay','silent']){
 const a=new Float32Array(8000);a[0]=1;if(test==='window'){a[400]=.5;a[640]=.25}
 if(test==='decay')for(let i=0;i<a.length;i++)a[i]=10**(-6*i/a.length);
 if(test==='silent')a.fill(0);
 const o=await post('ir',{left:[...a],right:[...a],fs:8000,direct_ms:0});
 compare(test,lab.metrics(a,a,8000),o.metrics);
 compare(test+'.spectrum',lab.frequencyResponse(a,a,8000),o.spectrum,1e-7);
 if(test==='decay'){compare('exp.T20',.5,o.metrics.t20,1e-6);compare('exp.EDT',.5,o.metrics.edt,1e-6)}
 if(test==='window'){compare('theory.c50',10*Math.log10(1/.3125),o.metrics.c50);compare('theory.c80',10*Math.log10(1.25/.0625),o.metrics.c80)}
 if(test==='unit')compare('impulse',Array(192).fill(0),o.spectrum.map(q=>q.db))
 }
 for(const [i,yaw] of [[0,90],[0,0],[0,180],[1,90],[2,90]]){
 const s=structuredClone(require('../examples/patches.json'));s.algorithms.length=i+1;s.grid=null;s.receivers[0].device.yaw=yaw;
 const r=await post('analyze',{scene:s,source:'S1',receiver:'R1'});
 const opt={size:s.room.size,listener:s.receivers[0].pos,temp:20,walls:s.room.walls.map(()=>s.materials[0].alpha),field:{air:lab.airLoss(20,50,101.325),patches:s.physics.patches.map(p=>({pos:[0,...p.center],size:[1,...p.size],acoustic:{face:p.face,alpha:s.materials[2].alpha}}))}};
 compare('rt'+i,E.rt60(opt),r.rt60_s);compare('mode'+i,lab.modes(opt.size,343.42,s.sources[0].pos,opt.listener),r.modes);
 compare('axial',343.42/18,r.modes[0].hz);
 assert.ok(r.arrivals.length>=[1,7,19][i]);
 if(i===0){
 const expected=[new Float64Array(4800),new Float64Array(4800)];
 const direct=E.direct({...opt,yaw,field:{...opt.field,source:{pattern:'omni'},receiver:{pattern:'omni'},screens:s.screens.map(o=>({...o,acoustic:{tl:s.materials[1].tl_db}}))}},s.sources[0].pos);
 F.directFIR(...expected,4/343.42*1000,direct,48000);
 for(let ear=0;ear<2;ear++){const side=ear?'right':'left';compare('direct.'+yaw+'.'+side,Array.from(expected[ear]),r[side])}
 }
 }
 }finally{p.kill();const bad=rows.filter(r=>!r.pass);fs.mkdirSync(process.argv[3],{recursive:true});fs.writeFileSync(path.join(process.argv[3],'analysis.json'),JSON.stringify({inputs,rows,failures:bad}));console.log('metrics',rows.length,'failed',bad.length,bad.slice(0,3));assert.equal(bad.length,0)}
})().catch(e=>{console.error(e);process.exitCode=1})
