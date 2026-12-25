require('./harness.cjs')(async({p,assert,dir,fs})=>{
 const r=await p.evaluate(async()=>{
  await load('suite0')
  docState.furniture=[]
  s.room.size=[8,6,3]
  s.grid.n=21;s.grid.fixed=1.5
  s.physics.air_mode='off';s.physics.patches=[]
  s.algorithms=['direct@1']
  s.sources.length=1
  const a=s.sources[0]
  a.device.pattern='omni';a.pos=[1,3,1.5];a.level_db=0
  for(const [i,v] of s.receivers.entries()){v.pos=[2+i,3,1.5];v.device.pattern='omni'}
  controls();update();await solve()
  const power=out.receivers.map(v=>v.total.map(db))
  const delta=power[0].map((v,i)=>v-power[1][i])
  const b=Coupling.part('wall','V1',[2.5,3,1.5],[.1,1.4,3])
  b.binding.tl=[3,10,18]
  docState.furniture.push(b);controls();update();await solve()
  const shield=out.receivers[1].total.map((v,i)=>power[1][i]-db(v))
  const hits=out.pairs.map(v=>v.direct.hits)
  b.binding.role='visual';await solve()
  const visual=out.receivers.map(v=>v.total.map(db))
  docState.furniture=[];const second=structuredClone(a);second.id='S2';second.pos=[3,3,1.5];s.receivers.length=1
  async function spl(scene,rho,inv){
   const drives=scene.sources.map((a,i)=>({id:a.id,axis:0,elevation:0,spl:85,m:1,phase:0,delay:0,invert:!!(inv&&i===1),origin:'模拟',condition:'单音',scene_trim:true}))
   let j=await api('/v1/jobs',{tones_v1:{scene,drives,rho,z:1.5,n:32,history:[]}})
   while(['queued','running'].includes(j.state)){await new Promise(resolve=>setTimeout(resolve,12));j=await api('/v1/jobs/'+j.id)}
   if(j.state!=='done')throw Error(j.error)
   return (await api('/v1/jobs/'+j.id+'/result')).rows[0].bands.map(x=>x.z)
  }
  const single=await spl(effective(),1)
  s.sources.push(second)
  const coherent=await spl(effective(),1),independent=await spl(effective(),0),cancelled=await spl(effective(),1,true)
  s.sources.pop();s.algorithms=['direct@1','image1@1']
  const rug=Coupling.part('rug','V2',[1.5,3,.01],[2,1,.02])
  docState.furniture.push(rug)
  const calc=async()=>{controls();update();await solve();const resp=await api('/v1/analyze',analysisBody());return {grid:out.grid[218]?.total,early:out.receivers[0].early,rt:resp.rt60_s,spl:await spl(effective(),1),reflection:out.pairs[0].early.map(v=>v.bounces[0]?.patch)}}
  const wet=await calc()
  rug.binding.role='visual'
  const base=await calc()
  await load('suite3');const frame=await packProject()
  const same=JSON.stringify(effective())
  await load('custom',frame)
  if(JSON.stringify(effective())!==same)throw Error('reopen mismatch')
  return {power,delta,shield,hits,visual,single,coherent,independent,cancelled,wet,base}
 })
 console.log(JSON.stringify(r))
 fs.writeFileSync(dir+'/analytical.json',JSON.stringify(r,null,2))
 const close=(v,t)=>assert(Math.abs(v-t)<1e-8,'expected '+t+' got '+v)
 r.delta.forEach(v=>close(v,20*Math.log10(2)))
 r.shield.forEach((v,i)=>close(v,[3,10,18][i]))
 assert.deepEqual(r.hits,[0,1]);assert.deepEqual(r.visual,r.power)
 for(let i=0;i<3;i++){
 close(r.single[i],85);close(r.coherent[i]-r.single[i],20*Math.log10(2));close(r.independent[i]-r.single[i],10*Math.log10(2))
 assert(r.cancelled[i]==null||r.cancelled[i]<-100)
 }
 for(const k of ['early','rt','spl','grid'])assert.notDeepEqual(r.wet[k],r.base[k],k)
 assert(r.wet.reflection.some(Boolean))
})
