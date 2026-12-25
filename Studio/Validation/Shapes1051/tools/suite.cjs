'use strict'
const fs=require('node:fs'),cp=require('node:child_process'),path=require('node:path')
const id=process.argv[2]||('batch-'+Date.now())
const dir='Validation/Shapes1051/evidence/'+id
const cases=(process.argv[3]||'perf,layouts,editor,decisions,edge,resources,mix,array,model,interop,acoustic,logbook,recovery,volume,visual,guide,parity,mesh-audit,roomcheck,showroom,picking,old-cases,spaces,tour,shape-links').split(',')
if(!process.env.STUDIO_URL)throw Error('Set STUDIO_URL to the running Studio address')
fs.mkdirSync(path.dirname(dir),{recursive:true})
fs.mkdirSync(dir)
const summary={}
for(const test of cases){
 const start=Date.now()
 const proc=cp.spawnSync(process.execPath,[path.join(__dirname,test+'.cjs'),id+'/'+test],{timeout:95000,windowsHide:true,encoding:'utf8',env:process.env})
 const res={code:proc.status,ms:Date.now()-start,signal:proc.signal}
 summary[test]=res
 const body=(proc.stdout||'')+(proc.stderr||'')+(proc.error?.message||'')+'\n'+JSON.stringify(res)
 fs.writeFileSync(dir+'/'+test+'.txt',body)
 fs.writeFileSync(dir+'/results.json',JSON.stringify(summary,null,2))
 console.log(test,res.code,res.ms,proc.status===0?'':body.slice(-700))
 if(proc.status!==0)process.exitCode=1
}
