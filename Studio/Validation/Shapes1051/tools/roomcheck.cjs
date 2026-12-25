require('./harness.cjs')(async({p,dir,fs,assert})=>{
 const results=await p.evaluate(async()=>{
  const used=new Set(),issues=[],rows=[]
  const old=s,oldMeta=docState
  for(let i=18;i<studioRooms.length;i++)for(const mode of ['full','visual','bare','legacy']){
   try{
    const {scene,meta}=Layouts.sceneAt(i,mode)
    s=scene;docState=meta
    const rig=s.sources.map(src=>ModelView.rig(src,meta,s.room.size)).filter(Boolean)
    const input=Coupling.compile(s,meta)
    if(mode==='full')for(const o of [...meta.furniture,...rig])used.add(o.kind)
    await api('/v1/validate',input)
    const check=()=>{
     const clashes=conflicts().map(t=>t.replace(/V\d+|S\d+/g,id=>docState.furniture.find(o=>o.id===id)?.kind||id))
     if(clashes.length)issues.push([i,mode,clashes])
    }
    if(mode==='full'){
     docState={...meta,furniture:[...meta.furniture,...rig]};check()
    }else if(mode==='legacy')check()
    rows.push([i,mode,meta.furniture.length,s.sources.length,s.receivers.length])
   }catch(e){issues.push([i,mode,e.message])}
   finally{s=old;docState=oldMeta}
  }
  return {rows,issues,missing:[...Collection.entries].filter(([id,item])=>item.newPart&&!used.has(id)).map(([id])=>id)}
 })
 fs.writeFileSync(dir+'/rooms.json',JSON.stringify(results,null,2))
 console.log(JSON.stringify(results.issues),results.missing)
 assert.deepEqual(results.issues,[]);assert.deepEqual(results.missing,[]);assert.equal(results.rows.length,96)
})
