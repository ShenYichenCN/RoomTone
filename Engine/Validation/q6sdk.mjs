import {client} from '../Source/sdk/v2.mjs'
import fs from 'node:fs'
import assert from 'node:assert/strict'
let base=process.argv[2],api=client(base)
let js=await (await fetch(new URL('v2/sdk.mjs',base))).text()
assert.equal(js,fs.readFileSync('Source/sdk/v2.mjs','utf8'))
let meta=await api.compute('catalog',{})
assert.equal(meta.ok,true);assert.ok(meta.result.builtins.length>=28)
let x=JSON.parse(fs.readFileSync('Source/examples/v2/13-tune.json'))
let t=await api.compute('tune',x.input)
assert.ok(t.ok&&t.result.improvement>0&&t.result.local_resolution_reached)
let group=await Promise.all(Array.from({length:8},()=>api.compute("solve",x.input.model)))
assert.ok(group.every(a=>a.ok&&a.audit.result_sha256===group[0].audit.result_sha256))
let bad=await api.compute('no_such_method',{})
assert.equal(bad.ok,false);assert.equal(bad.error.code,'unsupported')
assert.ok((await api.compute('catalog',{})).ok)
console.log('embedded SDK bytes match, catalog, tuning, parallel batch, failure and recovery passed')

