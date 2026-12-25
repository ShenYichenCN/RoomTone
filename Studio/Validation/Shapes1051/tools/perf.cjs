const {performance}=require('node:perf_hooks')
require('./harness.cjs')(async({p,base,fs,dir,assert,b,c})=>{
 const boot=[]
 for(let n=0;n<5;n++){
  const t=performance.now()
  await p.reload()
  await p.waitForFunction(()=>out?.grid.length===6561)
  boot.push(performance.now()-t)
 }
 const metrics=await p.evaluate(async()=>{
  const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve))
  const lists={};const add=(k,t)=>(lists[k]??=[]).push(+(performance.now()-t).toFixed(3))
  async function measure(key,count,fn){
   for(let i=0;i<count;i++){await frame();const t=performance.now();await fn(i);add(key,t)}
  }
  const nav=performance.getEntriesByType('navigation')[0]
  const tick=()=>new Promise(resolve=>setTimeout(resolve,30))
  const checks={}
  await measure('switchMode',24,i=>{$('tier').value=['basic','advanced','pro'][i%3];$('tier').dispatchEvent(new Event('change'));document.body.getBoundingClientRect()})
  await measure('catalog',10,()=>{$('galleryOpen').click();$('gallery').getBoundingClientRect();$('galleryExit').click()})
  await measure('roomSwitch',8,i=>load(i%2?'suite14':'suite4'))
  await load('suite3',null,'legacy')
  for(let i=0;i<300;i++){
   const o=RoomScene.add({objects:[]},'chair',s.room.size)
   o.id='C'+i;o.pos=[.3+i%10*.48,.3+Math.floor(i/10)%14*.48,.45+Math.floor(i/140)]
   docState.furniture.push(o)
  }
  const before=conflicts()
  await measure('collisions305',20,()=>conflicts())
  checks.pairs=before.length;checks.seats=docState.furniture.length
  await measure('draw305',20,()=>draw())
  $('dimension').click()
  await measure('orbit305',20,i=>{turn=-.62+i/20;spaceDraw()})
  $('dimension').click()
  await load('studio')
  s.grid.n=201;await solve()
  if(!out?.grid.length)throw Error($('error').textContent)
  checks.grid=out.grid.length;checks.sum=out.grid.reduce((v,z)=>v+(z?.total[1]||0),0)
  await measure('grid201repaint',10,i=>{band=i%3;draw()})
  $('dimension').click()
  $('perspective').checked=true
  await measure('perspective201',15,i=>{turn=-.62+i/20;spaceDraw()})
  $('dimension').click()
  await load('suite4')
  await tick()
  let t=performance.now(),run=true;const gaps=[],heap=[],jobs=[]
  const watch=now=>{if(!run)return;if(now>t)gaps.push(now-t);t=now;requestAnimationFrame(watch)}
  requestAnimationFrame(watch)
  async function batch(tag,start){
   for(let i=0;i<32;i++){
    s.sources[0].pos[0]=1.3+(start+i)*.001
    const begin=performance.now()
    await solve()
    if(!out||out.grid.length!==1681)throw Error($('error').textContent)
    if(i>1)add(tag,begin)
    jobs.push([tag,i,lastTiming.cache,lastTiming.draw_ms,lastTiming.total_ms,out.compute_ms])
    if(i%5===0)heap.push(performance.memory?.usedJSHeapSize)
   }
  }
  await batch('noLog',0);$('labOpen').click();$('labSwitch').click();$('labClose').click()
  await batch('log',32);await batch('log',64)
  $('labOpen').click();$('labSwitch').click();$('labClose').click()
  await batch('noLog',96);run=false
  return {checks,nav:nav.toJSON(),lists:{...lists,frameIntervals:gaps},heap,jobs}
 })
 const stats={}
 for(const [key,values] of Object.entries({boot,...metrics.lists})){
  const sorted=values.slice().sort((a,b)=>a-b)
  const q=r=>+sorted[Math.ceil(r*sorted.length)-1].toFixed(2)
  stats[key]=[values.length,q(.5),q(.95),q(1)]
 }
 console.log('samples · median · p95 · max ms',stats,metrics.checks)
 console.log('cache hits',metrics.jobs.filter(x=>x[2]).length)
 fs.writeFileSync(dir+'/performance.json',JSON.stringify({stats,boot,...metrics},null,2))
 assert.equal(metrics.checks.grid,40401)
 assert.equal(metrics.checks.seats,305)
})
