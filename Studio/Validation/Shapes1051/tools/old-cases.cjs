require('./harness.cjs')(async({p,dir,fs,assert})=>{
 const old=__dirname+'/../evidence/original-cases'
 const catalog=JSON.parse(fs.readFileSync(old+'/catalog.json','utf8'))
 assert.equal(catalog.length,18)
 const results=[]
 for(const r of catalog){
  const path=old+'/Examples/'+r.file
  const project=JSON.parse(fs.readFileSync(path,'utf8'))
  assert.equal(project.checksum,r.checksum)
  await p.setInputFiles('#file',path)
  await p.waitForFunction(id=>$('preset').value==='custom'&&docState.template?.id===id&&out?.grid?.length===1681,r.id)
  const actual=await p.evaluate(async()=>{
   const packed=await packProject()
   return {grid:await checksum(out.grid),checksum:packed.checksum,room:s.room.size,parts:docState.furniture.length,issues:conflicts()}
  })
  const generated=await p.evaluate(async id=>{
   await load(id)
   return {checksum:(await packProject()).checksum,grid:await checksum(out.grid)}
  },r.id)
  results.push({name:r.name,original:r.checksum,originalGrid:r.gridHash,actual,generated})
  fs.writeFileSync(dir+'/backward.json',JSON.stringify(results,null,2))
  assert.equal(actual.grid,r.gridHash,r.id)
  assert.equal(actual.checksum,r.checksum,r.id)
  assert.deepEqual(actual.room,r.room);assert.equal(actual.parts,r.parts);assert.deepEqual(actual.issues,[])
  assert.equal(generated.grid,r.gridHash,r.id)
  assert.equal(generated.checksum,r.checksum,r.id)
 }
 console.log('Original Studio 1.0.5 × 18 .rtp files and freshly instantiated templates: same checksums, same 1681-grid hashes')
})
