require('./harness.cjs')(async({p,assert,dir,fs})=>{
 const result=[]
 await p.click('#galleryOpen')
 await p.click('#roomNew')
 const card=p.locator('[data-suite="suite18"] .roomArt')
 await card.click()
 await p.waitForFunction(()=>!$('space').hidden&&layoutOnly()&&docState.template?.id==='suite18'&&out?.grid.length===1681)
 await p.click('#focusScene')
 for(let start=18;start<42;start+=6){
  const values=await p.evaluate(async first=>{
   const sheet=document.createElement('canvas')
   sheet.width=1440;sheet.height=3*474
   const c=sheet.getContext('2d'),rows=[],pics=[]
   c.fillStyle='#fcffff';c.fillRect(0,0,sheet.width,sheet.height)
   for(let i=first;i<first+6;i++){
    await load('suite'+i)
    if(!out||docState.template?.id!=='suite'+i||conflicts().length)throw Error(i+' '+$('error').textContent)
    if(!layoutOnly())throw Error('not in layout view')
    if($('editInfo').textContent)throw Error('stale label')
    const image=$('space'),x=(i-first)%2*720,y=Math.floor((i-first)/2)*474
    const width=Math.min(image.width,image.height*1.69),h=image.height
    const crop=document.createElement('canvas');crop.width=width;crop.height=h
    crop.getContext('2d').drawImage(image,(image.width-width)/2,0,width,h,0,0,width,h)
    c.drawImage(crop,x+8,y+8,704,417)
    c.fillStyle='#0f424a';c.font='bold 19px Microsoft YaHei';c.fillText(String(i+1)+'   '+studioRooms[i][0],x+19,y+454)
    c.font='15px Microsoft YaHei';c.fillStyle='#527078'
    c.fillText(s.room.size.join(' × ')+' m    /   '+s.sources.length+' 个声源    /   '+docState.furniture.length+' 件陈设',x+370,y+454)
    const png=crop.toDataURL().split(',')[1];pics.push(png)
    const fullHash=await checksum(out.grid),effectiveHash=await checksum(effective())
    const mode=MeshRender.status().mode
    await load('suite'+i,null,'bare')
    if(!out||docState.template.id!=='suite'+i||docState.furniture.length||out.grid.length!==1681)throw Error('bare '+i)
    rows.push({i,name:studioRooms[i][0],room:s.room.size,mode,fullHash,effectiveHash,sourceCount:s.sources.length,receivers:s.receivers.length,bareHash:await checksum(out.grid)})
   }
   return {sheet:sheet.toDataURL().split(',')[1],rows,pics}
  },start)
  for(let i=0;i<6;i++)fs.writeFileSync(dir+'/room-'+(start+i+1)+'.png',Buffer.from(values.pics[i],'base64'))
  fs.writeFileSync(dir+'/spaces-'+(start+1)+'.png',Buffer.from(values.sheet,'base64'))
  result.push(...values.rows)
  console.log('saved',start+1,'through',start+6)
 }
 fs.writeFileSync(dir+'/all-spaces.json',JSON.stringify(result,null,2))
 assert.equal(result.length,24);assert.equal(new Set(result.map(r=>r.fullHash)).size,24)
 assert(result.every(r=>r.bareHash!==r.fullHash&&r.mode==='WebGL2'))
 await p.click('#focusScene');await p.click('#layoutLook');await p.click('#dimension')
 for(const plane of ['xy','xz','yz']){
  await p.evaluate(async plane=>{await load('suite26');$('plane').value=plane;$('plane').dispatchEvent(new Event('change'));await solve()},plane)
  await p.locator('#map').screenshot({path:dir+'/jazz-'+plane+'.png'})
 }
})
