const {chromium}=require('playwright-core'),fs=require('fs')
;(async()=>{
const host=await require('../Source/browser/serve.cjs').start(0)
let b
try{
b=await chromium.launch({channel:process.argv[2]||'chrome'})
const p=await b.newPage({viewport:{width:1440,height:900}})
p.on('pageerror',console.error)
await p.goto(host.url)
await p.waitForFunction(()=>typeof out!=='undefined'&&out?.grid)
console.log(await p.evaluate(()=>{const a=effective();return JSON.stringify([a.room,a.sources[0],a.materials[0],a.grid,a.physics,a.screens[0],a.receivers[0]])}))
if(fs.existsSync('Test/check.js')){
await p.evaluate(x=>{window.cases=x},fs.readdirSync('Examples').filter(x=>x.endsWith('.rtp')).map(x=>JSON.parse(fs.readFileSync('Examples/'+x,'utf8').replace(/^\uFEFF/,''))))
fs.writeFileSync('Test/'+process.argv[2]+'.json',JSON.stringify(await p.evaluate(fs.readFileSync('Test/check.js','utf8')),null,2))
await p.screenshot({path:'Test/'+(process.argv[2]||'chrome')+'.png'})
}
const dl=p.waitForEvent('download',{timeout:5000})
await p.click('#aeSave')
const data=JSON.parse(fs.readFileSync(await (await dl).path()))
const assert=require('node:assert/strict')
assert.equal(data.response.result.samples.length,6561)
const rows=JSON.parse(fs.readFileSync('Test/'+process.argv[2]+'.json'))
assert.equal(rows.length,45)
assert(rows.every(x=>x[1].startsWith('完成')))
const extra=await p.evaluate(async()=>{
 const t={}
 $('aeField').click();$('aeCancel').click()
 await new Promise(r=>setTimeout(r,300))
 t.cancel=$('aeState').textContent
 for(const plane of ['xz','yz']){
 const a=effective();a.grid={plane,n:21,fixed:1}
 await studio7(a,'field');t[plane]=$('aeScale').textContent
 }
 const a=effective();a.sources[0].device.pattern='speaker'
 await studio7(a);t.speaker=$('aeState').textContent
 await unpackProject(await packProject());t.project=true
 signalScene();t.stale=$('aeSave').disabled
 return t
})
fs.writeFileSync('Test/'+process.argv[2]+'-extra.json',JSON.stringify({extra,hash:data.response.audit.result_sha256}))
assert(extra.stale&&extra.cancel.includes('取消')&&extra.xz.includes('441')&&extra.yz.includes('441')&&extra.speaker.startsWith('完成'))

}finally{await b?.close();host.close()}
})()


