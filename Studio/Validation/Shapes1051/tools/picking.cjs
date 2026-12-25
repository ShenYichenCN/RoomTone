require('./harness.cjs')(async({p,fs,dir,assert})=>{
 const result=await p.evaluate(()=>{
  const cv=document.createElement('canvas')
  cv.width=440;cv.height=400
  const ctx=cv.getContext('2d',{willReadFrequently:true})
  const what=(kind,pos,yaw=0,tiltX=0)=>({kind,id:kind,size:RoomScene.library[kind][1],pos,yaw,tiltX})
  const test={}
  for(const perspective of [false,true]){
   const cam=MeshRender.frame([4,3,3],440,400,Math.PI,0,.89,[0,0,1.3],perspective)
   const parts=[what('arch',[0,0,1.325]),what('vase',[0,.75,1.3])]
   const jobs=MeshRender.draw(ctx,parts,cam,{shadow:false})
   const name=(x,z)=>MeshRender.hit(jobs,cam,...cam.pos([x,0,z]))?.o.kind||'empty'
   test[perspective?'perspective':'orthographic']=[name(0,1.3),name(.46,.91),name(.953,1),name(0,2.54)]
  }
  const truth=[]
  for(const [kind,angle] of [['arch',0],['turntable',0],['conch',-.55],['horn',.47],['guitar',0],['helix',0],['crescent',0],['planar',1.03],['lineArray',-.71]]){
   for(const perspective of [false,true]){
    const obj=what(kind,[2,3,1.5],29,angle)
    const cam=MeshRender.frame(obj.size,cv.width,cv.height,2.39,.217,.721,obj.pos,perspective)
    for(const software of [true,false]){
     ctx.clearRect(0,0,cv.width,cv.height)
     const jobs=MeshRender.draw(ctx,[obj],cam,{shadow:false,software,level:1})
     const mask=ctx.getImageData(0,0,cv.width,cv.height).data
     let solid=0,air=0,errors=0
     for(let y=7;y<395;y+=17)for(let x=9;x<432;x+=17){
      const op=mask[(y*440+x)*4+3]
      if(op>0&&op<255)continue
      const pixel=!!op,hit=!!MeshRender.hit(jobs,cam,x+.5,y+.5)
      if(pixel)solid++;else air++
      if(hit!==pixel)errors++
     }
     truth.push({kind,perspective,software,errors,solid,air})
    }
   }
  }
  const seat=what('sectional',[0,0,0])
  const plan=[[-118,-70],[114,-70],[0,57]].map(([x,y])=>ModelView.contains(seat,x,y,305,192))
  return {test,truth,plan,status:MeshRender.status()}
 })
 fs.writeFileSync(dir+'/rays.json',JSON.stringify(result,null,2))
 assert.deepEqual(result.plan,[false,true,true])
 for(const items of Object.values(result.test))assert.deepEqual(items,['vase','empty','arch','arch'])
 for(const t of result.truth)assert.ok(t.solid>4&&t.air>4&&t.errors===0,JSON.stringify(t))
 const angles=await p.evaluate(async()=>{
  const rows=[]
  await load('blank');Catalog.place('arch',[5,3.5,1.325])
  for(const plane of ['xz','yz','xy']){
   s.grid.plane=plane;s.grid.fixed=plane==='xy'?1.31:3
   selection='S1';controls();draw()
   const g=geometry
   const at=pos=>EditSpace.hit2({offsetX:g.X(pos),offsetY:g.Y(pos)})?.kind
   rows.push([plane,at([5,3.5,1.17])||null,at([5.95,3.5,1.17])||null])
  }
  return rows
 })
 assert.deepEqual(angles[0],['xz',null,'arch']);assert.equal(angles[1][1],'arch')
 const hit=await p.evaluate(async()=>{
  await load('blank');Catalog.place('arch',[5,3.5,1.325])
  $('dimension').click();$('layoutLook').click();turn=Math.PI;tilt=.17;spaceDraw()
  const g=p=>{const [offsetX,offsetY]=focus3.pos(p);return near3({offsetX,offsetY})?.o.kind||null}
  return [g([5,3.5,1.15]),g([5.95,3.5,1.15])]
 })
 assert.deepEqual(hit,[null,'arch'])
 await p.screenshot({path:dir+'/opening.png'})
 const before=await p.evaluate(async()=>{
  await load('suite18');$('home3').click()
  const obj=s.sources[0]
  const xy=focus3.pos(obj.pos)
  return {xy,id:obj.id,actual:near3({offsetX:xy[0],offsetY:xy[1]})?.o.id,position:obj.pos,original:ModelView.dimensions(obj,docState)}
 })
 assert.equal(before.id,before.actual)
 await p.selectOption('#manipulate','scale')
 const bounds=await p.locator('#space').boundingBox()
 await p.mouse.move(bounds.x+before.xy[0],bounds.y+before.xy[1])
 await p.mouse.down();await p.mouse.move(bounds.x+before.xy[0]-42,bounds.y+before.xy[1],{steps:8});await p.mouse.up()
 const shrunk=await p.evaluate(()=>[docState.rigSizes.S1,s.sources[0].pos])
 assert.equal(shrunk[0].length,3);assert.ok(shrunk[0].every((n,i)=>n<before.original[i]&&n>0));assert.deepEqual(shrunk[1],before.position)
 const fallback=await p.evaluate(async()=>{
  MeshRender.forceCPU(true);await load('suite26');$('perspective').click();$('seeCeiling').click()
  spaceDraw()
  return {mode:MeshRender.status(),checksum:(await packProject()).checksum,grids:await checksum(out.grid)}
 })
 assert.equal(fallback.mode.mode,'software')
 await p.screenshot({path:dir+'/software.png'})
 const next=await p.evaluate(async()=>{
  MeshRender.forceCPU(false);spaceDraw()
  return {mode:MeshRender.status(),checksum:(await packProject()).checksum,grids:await checksum(out.grid)}
 })
 assert.equal(next.mode.mode,'WebGL2')
 assert.equal(next.checksum,fallback.checksum);assert.equal(next.grids,fallback.grids)
 fs.writeFileSync(dir+'/pick.json',JSON.stringify({angles,hit,before,shrunk,fallback,next},null,2))
 console.log('Openings, foreground ordering, plan mask, side elevations and '+result.truth.reduce((s,t)=>s+t.air+t.solid,0)+' pixel-centre ray checks OK. GPU and software grids match.')
})
