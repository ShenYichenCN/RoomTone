require('./harness.cjs')(async({p,assert,fs,dir})=>{
 const prev=__dirname+'/../evidence/'+(process.env.DESKTOP_RESULT||'DesktopFull')
 const ref=JSON.parse(fs.readFileSync(prev+'/desktop.json'))
 assert.equal(ref.default,6561);assert(!ref.error)
 assert.equal(ref.log.completed,11)
 assert(ref.log.events.some(v=>v.engine?.workingSet>0))
 assert.deepEqual(ref.cloud,Array(9).fill(225))
 assert.equal(ref.frames.length,6)
 assert.equal(ref.models.count,128)
 const report=[]
 for(const expected of ref.frames){
  const actual=await p.evaluate(async id=>{
   await load(id)
   const packed=await packProject()
   while(!analysed)await new Promise(r=>setTimeout(r,20))
   return {id,grid:out.grid,receivers:out.receivers,points:out.pairs.length,rt:analysed.rt60_s,metrics:analysed.ir.metrics,scene:effective(),checksum:packed.checksum,items:docState.furniture.length}
  },expected.id)
  fs.writeFileSync(dir+'/'+expected.id+'.json',JSON.stringify(actual))
  assert.deepEqual(actual,expected)
  report.push({id:actual.id,checksum:actual.checksum,grid:actual.grid.length,receivers:actual.receivers.length,pairs:actual.points,rt60:actual.rt,allFieldsMatch:true})
 }
 await p.setInputFiles('#file',prev+'/desktop.rtp')
 await p.waitForFunction(()=>docState.template?.id==='suite3'&&out?.grid.length===1681)
 assert.deepEqual(await p.evaluate(()=>out.grid),ref.frames[0].grid)
 await p.setInputFiles('#file',prev+'/desktop-extension.rtp')
 await p.waitForFunction(()=>docState.template?.id==='suite18'&&out?.grid.length===1681)
 assert.deepEqual(await p.evaluate(()=>out.grid),ref.frames[2].grid)
 assert.equal(await p.evaluate(async()=>(await packProject()).checksum),ref.frames[2].checksum)
 console.log('WebView2 / browser exact equality',report)
 const idle=await p.evaluate(()=>{
  // Virtual clock only for the idle threshold. No solver values are used or changed.
  const original=performance.now.bind(performance)
  const id=2147483630
  checkJobProgress('/v1/jobs',{id,state:'queued',done:0,total:200})
  const now=original()
  try{
   performance.now=()=>now+299000
   checkJobProgress('/v1/jobs/'+id,{id,state:'queued',done:0,total:200})
   performance.now=()=>now+301000
   checkJobProgress('/v1/jobs/'+id,{id,state:'queued',done:0,total:200})
  }catch(e){return e.name}finally{performance.now=original}
 })
 assert.equal(idle,'TimeoutError')
 fs.writeFileSync(dir+'/parity.json',JSON.stringify({report,idleGuardWithVirtualClock:idle,desktopFileImport:true},null,2))
 console.log('periodic unchanged job state stops at 5 min (test clock).')
})
