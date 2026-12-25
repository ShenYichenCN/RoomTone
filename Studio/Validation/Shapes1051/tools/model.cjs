require('./harness.cjs')(async({p,assert,fs,dir})=>{
 const raw=await p.evaluate(async()=>{
  const details=[]
  await load('suite4')
  $('dimension').click();$('perspective').click()
  for(const plane of ['xy','xz','yz']){
   $('plane').value=plane;$('plane').dispatchEvent(new Event('change'))
   s.grid.n=41;await solve()
   for(const t of [-.62,.5,1.37]){
    turn=t;tilt=.77;spaceDraw()
    const c=document.createElement('canvas');c.width=$('space').width;c.height=$('space').height
    const [u,v,f]=axes[s.grid.plane],n=s.grid.n,du=(s.room.size[u]-.3)/(n-1),dv=(s.room.size[v]-.3)/(n-1)
    const point=(i,j)=>{let a=[];a[u]=.15+(i-.5)*du;a[v]=.15+(j-.5)*dv;a[f]=s.grid.fixed;return a}
    const g=c.getContext('2d')
    HeatPlane.draw(g,bitmap,point,focus3,devicePixelRatio)
    const pixels=new Uint32Array(g.getImageData(0,0,c.width,c.height).data.buffer)
    let valid=0,mismatches=0
    const project=(i,j)=>focus3.pos(point(i,j)).map(v=>v*devicePixelRatio)
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
     const [x,y]=project(i+.5,j+.5),a=Math.floor(x),b=Math.floor(y)
     if(a<0||a>=c.width||b<0||b>=c.height)continue
     const edges=[project(i,j),project(i+1,j),project(i+1,j+1),project(i,j+1)]
     const side=edges.map(([l,m],q)=>{const [r,t]=edges[(q+1)%4];return (r-l)*(b+.5-m)-(t-m)*(a+.5-l)})
     if(!side.every(x=>x>1e-8)&&!side.every(x=>x< -1e-8))continue
     ++valid;if(pixels[b*c.width+a]!==bitmap.pixels[j*n+i])mismatches++
    }
    details.push([plane,t,valid,mismatches])
   }
  }
  return details
 })
 console.log(raw);assert(raw.every(x=>x[2]>0&&!x[3]))
 fs.writeFileSync(dir+'/perspective.json',JSON.stringify(raw))
 await p.click('#home3');await p.click('#focusScene')
 for(const [i,name] of [[4,'cinema'],[14,'hall'],[3,'listening'],[11,'school'],[0,'living']]){
  await p.evaluate(async i=>{await load('suite'+i);$('heat3').checked=i===14;$('labels3').checked=i!==11;spaceDraw()},i)
  await p.waitForTimeout(180)
  const [file]=await Promise.all([p.waitForEvent('download'),p.click('#savePlot')])
  await file.saveAs(dir+'/'+name+'.png')
  if(i===4||i===14)await p.screenshot({path:dir+'/'+name+'-ui.png'})
 }
 await p.keyboard.press('Escape')
 assert(!(await p.evaluate(()=>document.body.classList.contains('drawingMode'))))
 await p.click('#dimension');await p.waitForSelector('#map')
 const [file]=await Promise.all([p.waitForEvent('download'),p.click('#savePlot')])
 await file.saveAs(dir+'/plan.png')
 console.log('2D and 3D PNG exported')
})
