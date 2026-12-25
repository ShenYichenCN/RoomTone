import {calculate} from './client.mjs';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const scene=JSON.parse(readFileSync(new URL('../examples/screen.json',import.meta.url)));
const r=await calculate(process.argv[2],scene);
assert.equal(r.schema,'roomtone.result/1.0');
assert.ok(Math.abs(r.pairs[0].direct.pressure[1]-.0627971607877395)<1e-12);
await assert.rejects(calculate(process.argv[2],{...scene,threads:0}),{code:'invalid_input'});
console.log(r.schema,r.grid.length,r.pairs[0].direct.pressure[1]);
