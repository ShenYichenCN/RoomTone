const crypto=require('node:crypto')
require('./harness.cjs')(async({p,assert,dir,fs})=>{
 const alerts=[]
 p.on('console',m=>{if(m.type()==='error'||m.type()==='warning')alerts.push(m.text().slice(0,450))})
 const groups=await p.evaluate(()=>Collection.groups)
 const records=[],unique=[new Set(),new Set(),new Set()]
 for(const [index,group] of groups.entries()){
  const file='models-'+(index+1)
  const {rows,png,mode}=await p.evaluate(async group=>{
   const cat=[...Collection.entries].filter(([k,x])=>x.category===group)
   const cvs=document.createElement('canvas'),sample=document.createElement('canvas'),C=cvs.getContext('2d')
   cvs.width=1250;cvs.height=Math.ceil(cat.length/5)*226+72
   sample.width=236;sample.height=180;const S=sample.getContext('2d',{willReadFrequently:true})
   C.fillStyle='#e6eeed';C.fillRect(0,0,cvs.width,cvs.height)
   C.fillStyle='#163e43';C.font='bold 25px Microsoft YaHei';C.fillText(group+'     /     '+cat.length+' 件',18,42)
   C.font='600 15px Microsoft YaHei';C.textAlign='center'
   const rows=[]
   for(const [i,[kind,x]] of cat.entries()){
    const [name,dims]=RoomScene.library[kind],lods=[]
    if(!MeshKit.has(kind))throw Error('missing '+kind)
    for(let k=0;k<3;k++){
     const m=MeshKit.build(kind,k),v=m.values,xyz=new Float32Array(v.length*3/10),min=[1,1,1],max=[-1,-1,-1]
     for(let j=0;j<v.length;j+=10)for(let a=0;a<3;a++){
      xyz[j*.3+a]=v[j+a];min[a]=Math.min(min[a],v[j+a]);max[a]=Math.max(max[a],v[j+a])
     }
     const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',xyz))].map(x=>x.toString(16).padStart(2,'0')).join('')
     lods.push({triangles:m.triangles,hash,ok:v.every(Number.isFinite)&&v.length===m.triangles*30&&min.every(x=>Math.abs(x+.5)<1e-4)&&max.every(x=>Math.abs(x-.5)<1e-4)})
    }
    const x0=i%5*250+7,y0=Math.floor(i/5)*226+60
    C.fillStyle='#fcfdfc';C.beginPath();C.roundRect(x0,y0,236,216,10);C.fill()
    const counts=[]
    for(const sw of [true,false]){
     const cam=MeshRender.frame(dims,236,180,2.63,.39,.86,[0,0,dims[2]/2])
     S.clearRect(0,0,236,180)
     MeshRender.draw(S,[{kind,size:dims,pos:cam.center,yaw:0}],cam,{level:2,software:sw,shadow:false})
     const b=S.getImageData(0,0,236,180).data
     let pixels=0;for(let j=3;j<b.length;j+=4)if(b[j]>120)pixels++
     counts.push(pixels)
    }
    C.drawImage(sample,x0,y0);C.fillStyle=x.newPart?'#164e50':'#506473';C.fillText(name,x0+118,y0+201)
    rows.push({kind,group,name,dims,added:x.newPart,feature:x.feature,lods,counts,gpu:MeshRender.status().mode})
   }
   return {rows,png:cvs.toDataURL(),mode:MeshRender.status()}
  },group)
  fs.writeFileSync(dir+'/'+file+'.png',Buffer.from(png.split(',')[1],'base64'))
  records.push(...rows);console.log(group,rows.length,mode)
 }
 fs.writeFileSync(dir+'/mesh.json',JSON.stringify({records,alerts},null,2))
 assert.equal(records.length,128)
 assert.equal(records.filter(x=>x.added).length,96)
 assert.equal(await p.evaluate(()=>Object.keys(RoomScene.library).length),128)
 for(const row of records){
  for(const [k,lod] of row.lods.entries()){
   assert.ok(lod.ok&&lod.triangles>=12,row.kind+' '+k)
   assert.ok(!unique[k].has(lod.hash),'duplicate '+row.kind+' at '+k)
   unique[k].add(lod.hash)
  }
  assert.equal(row.gpu,'WebGL2')
  assert.ok(Math.min(...row.counts)>100,row.kind+' blank')
  assert.ok(Math.abs(row.counts[0]/row.counts[1]-1)<.09,row.kind+' area '+row.counts)
 }
 console.log('OK',records.length,records.reduce((s,r)=>s+r.lods[2].triangles,0),alerts.slice(0,2))
})
