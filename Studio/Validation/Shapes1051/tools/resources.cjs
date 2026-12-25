require('./harness.cjs')(async({p,fs,assert,dir})=>{
 const ev=(fn,arg)=>p.evaluate(fn,arg)
 const data=await ev(async()=>{
  const inventory=Catalog.inventory,rows=[]
  for(const entry of inventory){
   await load('blank')
   const previous=effective(),original=JSON.stringify(previous)
   Catalog.place(entry.id.slice(6))
   const a=effective(),item=await packProject(),copy=await unpackProject(item)
   if(!selection||original===JSON.stringify(a)!==(entry.role==='visual'))throw Error('link '+entry.id+' '+$('error').textContent)
   if(JSON.stringify(Coupling.compile(copy.scene,copy.meta))!==JSON.stringify(a))throw Error(entry.id)
   const impact=['sources','screens','materials'].map(k=>a[k].length-previous[k].length)
   impact.push(a.physics.patches.length-previous.physics.patches.length)
   await solve()
   if(!out)throw Error(entry.id+' '+$('error').textContent)
   rows.push([entry.id,entry.name,entry.role,impact,selection,out.grid.length])
  }
  const materials=Object.keys(Surfaces.assets).map(k=>Surfaces.material(k))
  return {inventory,materials,rows}
 })
 const prior=JSON.parse(fs.readFileSync(__dirname+'/../evidence/original-cases/presets.json','utf8')).presets
 assert.equal(prior.length,32)
 for(const old of prior){
  const next=data.inventory.find(o=>o.id===old.id)
  for(const key of ['name','role','size_m','alpha','tl_dB','band_gain_dB','device','scatter'])assert.deepEqual(next[key],old[key])
 }
 assert.equal(data.inventory.length,128);assert.equal(data.materials.length,12)
 fs.writeFileSync(dir+'/inventory.json',JSON.stringify(data,null,2));console.log('128× individual placement, validate, effective, project import, compute')
 await ev(()=>load('blank'))
 const bound=await ev(async()=>{
  const scene=s.room.size
  for(const [k,pt] of [['panel',[0,1,1]],['door',[scene[0],4,2]],['window',[4,scene[1],1]],['trap',[4,0,1]],['cloud',[5,3,.5]]])Catalog.place(k,pt,'xy')
  await solve()
  return s.physics.patches.map(q=>[q.id,q.face,q.center,q.size])
 })
 console.log(bound)
 assert.deepEqual(bound.map(x=>x[1]),[0,1,2,3,5])
 assert.equal(bound[1][2][1],1.05)
 await p.selectOption('#tier','pro')
 await p.selectOption('#object','T1')
 await p.selectOption('#plane','yz')
 await p.evaluate(()=>solve())
 const pt=await ev(()=>{
   map.scrollIntoView({block:'center'})
   const r=map.getBoundingClientRect(),o=SurfaceEdit.items()[0]
   return [r.left+geometry.X(o.pos),r.top+geometry.Y(o.pos)]
 })
 async function drag([x,y],u,v){
  await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+u,y+v,{steps:9});await p.mouse.up()
 }
 await drag(pt,18,-14)
 const first=await ev(()=>structuredClone(s.physics.patches[0]))
 assert(first.center[0]>bound[0][2][0]&&first.center[1]>bound[0][2][1])
 await p.click('#undo');assert.deepEqual(await ev(()=>s.physics.patches[0].center),bound[0][2])
 await p.click('#redo');assert.deepEqual(await ev(()=>s.physics.patches[0]),first)
 await p.selectOption('#object','T1');await p.click('#turnPatch')
 assert.deepEqual(await ev(()=>s.physics.patches[0].size),first.size.slice().reverse())
 await p.click('#copyPatch');assert.equal(await ev(()=>s.physics.patches.length),6)
 await p.click('#remove');assert.equal(await ev(()=>s.physics.patches.length),5)
 await p.click('#dimension');await p.click('#perspective');await p.selectOption('#object','T1')
 const point=await ev(()=>{
  $('space').scrollIntoView({block:'center'})
  const r=$('space').getBoundingClientRect(),o=SurfaceEdit.items()[0]
  const [x,y]=focus3.pos(o.pos)
  return [r.left+x,r.top+y]
 })
 await drag(point,8,4);const second=await ev(()=>structuredClone(s.physics.patches[0]))
 assert.notDeepEqual(second.center,first.center);assert.equal(second.face,0)
 await ev(()=>solve());assert.equal(await ev(()=>out.grid.length),6561)
 await p.screenshot({path:dir+'/panels.png'})
 console.log('surface-space 2D/3D drag, rotate, undo+redo, duplicate+remove')
 await ev(()=>{document.querySelector('#mat').open=true})
 const entries=[]
 for(const m of data.materials){
  await p.selectOption('#surfaceBank [aria-label="参考材料"]',m.id.slice(3))
  await p.click('#surfaceBank button:text-is("应用到该面")')
  const v=await ev(async()=>{await api('/v1/validate',effective());return s.materials.find(m=>m.id===s.room.walls[0])})
  assert.deepEqual(v.alpha,m.alpha);entries.push(v.id)
 }
 assert.equal(new Set(entries).size,12)
 console.log('12 wall material applications validated')
 const check=await ev(async()=>{
  await load('suite0')
  await api('/v1/validate',effective())
  const records=[]
  for(let i=0;i<14;i++)Catalog.place('speaker')
  const f=await packProject();Catalog.place('speaker')
  records.push([s.sources.length,$('error').textContent,(await packProject()).checksum===f.checksum])
  await load('suite0')
  for(let i=0;i<23;i++)Catalog.place('wall')
  const g=await packProject();Catalog.place('wall')
  records.push([effective().screens.length,$('error').textContent,(await packProject()).checksum===g.checksum])
  await load('suite14')
  for(let i=0;i<17;i++)Catalog.place('rug')
  const h=await packProject();Catalog.place('panel')
  records.push([effective().physics.patches.length,$('error').textContent,(await packProject()).checksum===h.checksum])
  return records
 })
 console.log('limits',check)
 assert(check.every(x=>x[2]&&x[1]))
 assert.deepEqual(check.map(x=>x[0]),[16,24,96])
})
