import {client} from '../Source/sdk/v2.mjs'
import fs from 'node:fs'
import assert from 'node:assert/strict'
let api=client(process.argv[2]),{input}=JSON.parse(fs.readFileSync('Source/examples/v2/01-validate.json'))
let q={...input,grid:[20,20,1],min_m:[.1,.1,1],max_m:[6,5,1]}
let r=await api.compute("field",q);assert.equal(r.result.samples.length,400)
let job=await api.submit({schema:"roomtone.compute/2.0",method:"field",input:{...q,grid:[300,300,1]}})
await api.cancel(job.id)
for(let i=0;i<100;i++){if((await api.status(job.id)).state==="cancelled")break;await new Promise(r=>setTimeout(r,10))}
assert.equal((await api.status(job.id)).state,"cancelled")
assert.equal((await api.compute("solve",input)).ok,true)
console.log("400 samples, cancel and recovery passed")