require('./harness.cjs')(async({p,dir,assert,fs})=>{
 const results=[]
 assert.equal(await p.evaluate(()=>studioRooms.length),42)
 for(let i=0;i<42;i++){
 const r=await p.evaluate(async i=>{
 await load('suite'+i)
 if(!out||docState.template?.id!=='suite'+i)throw Error(i+' '+$('error').textContent)
 const full=out.grid,input=effective(),project=await packProject(),prior=JSON.stringify(input)
 const reopened=await unpackProject(project)
 const restored=JSON.stringify(Coupling.compile(reopened.scene,reopened.meta))===prior
 const summary={i,title:docState.title,parts:docState.furniture.length,patch:input.physics.patches.length,screen:input.screens.length,sources:input.sources.length,points:input.receivers.length,grid:full.length,restored,collisions:conflicts()}
 for(const tier of ['pro','basic','advanced']){$('tier').value=tier;$('tier').dispatchEvent(new Event('change'));if(prior!==JSON.stringify(effective()))throw Error('tier loss')}
 await load('suite'+i,null,'visual')
 if(!out)throw Error('visual '+$('error').textContent)
 summary.changed=full.filter((x,n)=>JSON.stringify(x?.total)!==JSON.stringify(out.grid[n]?.total)).length
 return summary
 },i)
 console.log(r.i,r.title,r.parts,r.patch,r.screen,r.sources,r.points,r.changed,r.collisions.slice(0,4))
 results.push(r);fs.writeFileSync(dir+'/templates.json',JSON.stringify(results,null,2))
 assert(r.restored&&r.grid===1681&&r.changed>0);assert.deepEqual(r.collisions,[])
 }
})
