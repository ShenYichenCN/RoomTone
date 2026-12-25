(async()=>{
const rows=[]
for(const file of window.cases||[]){
 const {scene,meta}=await unpackProject(file)
 await studio7(Coupling.compile(scene,meta))
 rows.push([file.checksum,$('aeState').textContent,$('aeInfo').textContent])
}
await load('patches')
await new Promise(r=>setTimeout(r,400))
rows.push(['patches',$('aeState').textContent,JSON.stringify(s.physics.patches[0])])
await load('studio')
await new Promise(r=>setTimeout(r,500))
rows.push(['default',$('aeState').textContent,$('aeTable').textContent])
await studio7(null,'field')
$('aeOpen').click()
return [...rows,['field',$('aeState').textContent,$('aeScale').textContent]]
})()
