'use strict'
// Procedural mesh toolkit. Local model space is +X right, −Y front, +Z up.
// Each generator authors a true mesh once per level of detail. A final affine
// normalization matches the editable envelope, including nonuniform resizing.
const MeshKit=(()=>{
 const palette={
  linen:'#eee3cb',white:'#f5f6ed',mist:'#cad9d9',sage:'#95b9a0',moss:'#457b5c',leaf:'#619957',fern:'#1e6549',
  ice:'#adc4dc',ocean:'#376186',ink:'#1c344a',teal:'#248580',aqua:'#50aca4',sea:'#326a69',petrol:'#154e52',
  sand:'#d6ae82',maple:'#e4bc8a',oak:'#b87f52',honey:'#c99455',walnut:'#754532',edge:'#4f3027',
  terracotta:'#c26043',brick:'#9b4537',plum:'#844961',rouge:'#b64138',rose:'#ce8d82',ochre:'#d99b3c',
  coal:'#17222e',black:'#0c131b',rubber:'#26323a',mesh:'#39444c',slate:'#526573',steel:'#94a9b5',chrome:'#d6e2e4',
  brass:'#d1a04d',gold:'#e7bb66',bronze:'#aa7340',copper:'#c4794a',glow:'#fff1bb',led:'#42eed2',signal:'#ff764d',blue:'#509eb9'
 }
 const TAU=2*Math.PI,PI=Math.PI,{sin,cos,abs,max,min,pow,sqrt}=Math
 const signPow=(v,n)=>Math.sign(v)*pow(abs(v),n)
 const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
 const mul=(v,n)=>[v[0]*n,v[1]*n,v[2]*n]
 const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
 const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
 const unit=p=>{const l=Math.hypot(...p);return l>1e-10?mul(p,1/l):[0,0,0]}
 const seq=(n,fn)=>Array.from({length:n},(_,i)=>fn(i,i/n))
 const plane=(v,axis)=>axis==='y'?[v[0],v[2],v[1]]:axis==='x'?[v[2],v[0],v[1]]:v
 const pigments=new Map()
 function pigment(label){
  if(pigments.has(label))return pigments.get(label)
  const hex=palette[label]||label
  if(!/^#[\da-f]{6}$/i.test(hex))throw Error('Unknown pigment '+label)
  const n=parseInt(hex.slice(1),16),shine=['brass','gold','steel','chrome','bronze','copper'].includes(label)?.78:
    ['led','signal','glow'].includes(label)?-1:['black','ink','blue'].includes(label)?.31:.06
  const p=[(n>>16)/255,((n>>8)&255)/255,(n&255)/255,shine];pigments.set(label,p);return p
 }
 function arc(cx,cy,rx,ry,n,a=0,b=TAU,closed=true){
  return seq(n+(closed?0:1),i=>{const t=a+(b-a)*i/n;return [cx+rx*cos(t),cy+ry*sin(t)]})
 }
 function rounded(x,y,w,d,r,n=4){
  const s=min(w/2,d/2,r)
  if(s<.0001)return [[x+w/2,y+d/2],[x-w/2,y+d/2],[x-w/2,y-d/2],[x+w/2,y-d/2]]
  return [[1,1],[-1,1],[-1,-1],[1,-1]].flatMap(([i,j],q)=>arc(x+i*(w/2-s),y+j*(d/2-s),s,s,n,q*PI/2,(q+1)*PI/2,false))
 }
 // Catmull–Rom interpolation, with optional open endpoints.
 function smooth(p,steps=4,closed=true){
  const l=p.length,get=i=>p[closed?(i+l)%l:max(0,min(l-1,i))]
  const points=seq((l-(closed?0:1))*steps,i=>{
   const k=Math.floor(i/steps),u=i/steps-k,a=get(k-1),b=get(k),c=get(k+1),d=get(k+2)
   return b.map((v,j)=>.5*(2*v+u*((c[j]-a[j])+u*((2*a[j]-5*v+4*c[j]-d[j])+u*(-a[j]+3*v-3*c[j]+d[j])))))
  })
  if(!closed)points.push(p.at(-1))
  return points
 }
 // Triangulate a simple outline, including concave tabletops and instrument waists.
 function ears(poly){
  const area=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
  const result=[],ix=poly.map((p,i)=>i)
  const sum=poly.reduce((s,p,i)=>s+area([0,0],p,poly[(i+1)%poly.length]),0)
  if(sum<0)ix.reverse()
  const eps=1e-10
  while(ix.length>2){
   let found=false
   for(let k=0;k<ix.length;k++){
    const i=ix[(k+ix.length-1)%ix.length],j=ix[k],l=ix[(k+1)%ix.length],a=poly[i],b=poly[j],c=poly[l]
    const v=area(a,b,c)
    if(abs(v)<eps){ix.splice(k,1);found=true;break}
    if(v<0||ix.some(m=>m!==i&&m!==j&&m!==l&&area(a,b,poly[m])>eps&&area(b,c,poly[m])>eps&&area(c,a,poly[m])>eps))continue
    result.push([i,j,l]);ix.splice(k,1);found=true;break
   }
   if(!found)throw Error('Outline self-intersection')
  }
  return result
 }
 const sources=new Map(),cache=new Map()
 function define(id,fn){if(sources.has(id))throw Error(id+' already defined');sources.set(id,fn)}
 function build(kind,lod){
  const label=kind+':'+lod
  if(cache.has(label))return cache.get(label)
  const fn=sources.get(kind)
  if(!fn)throw Error('Missing mesh '+kind)
  const raw=[],lo=[Infinity,Infinity,Infinity],hi=lo.map(v=>-v)
  const fine=lod>0,rich=lod>1,N=[8,16,32][lod],M=[2,4,7][lod],R=[1,3,6][lod]
  let pieces=0
  function vertex(p,n,col){
   for(let i=0;i<3;i++){if(p[i]<lo[i])lo[i]=p[i];if(p[i]>hi[i])hi[i]=p[i]}
   raw.push(p[0],p[1],p[2],n[0],n[1],n[2],col[0],col[1],col[2],col[3])
  }
  function tri(a,b,c,color,na,nb,nc){
   const flat=unit(cross(sub(b,a),sub(c,a)))
   if(!Number.isFinite(flat[0]+flat[1]+flat[2]))throw Error('Non-finite triangle coordinates')
   if(!dot(flat,flat))return
   const p=pigment(color)
   vertex(a,na||flat,p);vertex(b,nb||flat,p);vertex(c,nc||flat,p)
  }
  function quad(a,b,c,d,col){tri(a,b,c,col);tri(c,d,a,col)}
  function surface(rows,col,wrap=false,loop=false,smooth=true){
   pieces++
   const v=rows.length,u=rows[0].length
   const at=(j,i)=>rows[loop?(j+v)%v:max(0,min(v-1,j))][wrap?(i+u)%u:max(0,min(u-1,i))]
   const normals=smooth?rows.map((row,j)=>row.map((_,i)=>{
    const n=unit(cross(sub(at(j,i+1),at(j,i-1)),sub(at(j+1,i),at(j-1,i))))
    return dot(n,n)>.5?n:undefined
   })):null
   for(let j=0;j<v-(loop?0:1);j++)for(let i=0;i<u-(wrap?0:1);i++){
    const k=(i+1)%u,l=(j+1)%v,a=rows[j][i],b=rows[j][k],c=rows[l][k],d=rows[l][i]
    const color=typeof col==='function'?col(i,j):col
    if(!normals)quad(a,b,c,d,color)
    else{
     const na=normals[j][i],nb=normals[j][k],nc=normals[l][k],nd=normals[l][i]
     tri(a,b,c,color,na,nb,nc);tri(c,d,a,color,nc,nd,na)
    }
   }
  }
  function prism(path,from,to,col,axis='z',smoothSides=false,side=col){
   const poly=path.filter((p,i)=>Math.hypot(p[0]-path[(i+path.length-1)%path.length][0],p[1]-path[(i+path.length-1)%path.length][1])>1e-8)
   if(poly.length<3)return
   const rows=[from,to].map(t=>poly.map(([x,y])=>plane([x,y,t],axis)))
   for(const [a,b,c] of ears(poly)){
    tri(rows[1][a],rows[1][b],rows[1][c],col);tri(rows[0][b],rows[0][a],rows[0][c],col)
   }
   surface(rows,side,true,false,smoothSides)
  }
  function box(x,y,z,w,d,h,col,r=0,axis='z'){
   const [a,b,c]=axis==='y'?[x,z,y]:axis==='x'?[y,z,x]:[x,y,z]
   const [u,v,t]=axis==='y'?[w,h,d]:axis==='x'?[d,h,w]:[w,d,h]
   prism(rounded(a,b,u,v,r,R),c-t/2,c+t/2,col,axis,r>0&&r>=min(u,v)*.39)
  }
  function lathe(x,y,z,profile,col,axis='z',n=N,smoothNormals=true){
   const row=([r,t])=>seq(n,(i,u)=>add([x,y,z],plane([r*cos(u*TAU),r*sin(u*TAU),t],axis)))
   const strips=profile.map(row)
   if(smoothNormals)surface(strips,col,true)
   else for(let j=1;j<strips.length;j++)surface([strips[j-1],strips[j]],col,true)
  }
  function post(a,b,r,col,end=r,n=N){
   const forward=unit(sub(b,a))
   if(dot(forward,forward)<.5)return
   const axis=unit(cross(forward,abs(forward[2])>.9?[0,1,0]:[0,0,1])),up=cross(forward,axis)
   const ring=(p,h)=>seq(n,(_,u)=>add(p,add(mul(axis,h*cos(u*TAU)),mul(up,h*sin(u*TAU)))))
   const lower=ring(a,r),upper=ring(b,end)
   surface([lower,upper],col,true)
   for(let i=1;i<n-1;i++){tri(lower[0],lower[i+1],lower[i],col);tri(upper[0],upper[i],upper[i+1],col)}
  }
  const cyl=(x,y,z,r,h,col,axis='z',end=r,n=N)=>{
   const delta=plane([0,0,h/2],axis)
   post(sub([x,y,z],delta),add([x,y,z],delta),r,col,end,n)
  }
  function tube(path,r,col,loop=false,n=rich?9:fine?6:4){
   let up
   const line=path.map((p,i)=>{
    const a=path[i-1]||(loop?path.at(-1):p),b=path[i+1]||(loop?path[0]:p),t=unit(sub(b,a))
    const temp=up|| (abs(t[2])>.87?[0,1,0]:[0,0,1])
    let side=unit(cross(t,temp))
    if(!dot(side,side))side=unit(cross(t,[1,0,0]))
    up=unit(cross(side,t))
    return seq(n,(_,u)=>add(p,add(mul(side,r*cos(TAU*u)),mul(up,r*sin(TAU*u)))))
   })
   surface(line,col,true,loop)
   if(!loop)for(const row of [line[0],line.at(-1)])for(let k=1;k<n-1;k++)tri(row[0],row[k],row[k+1],col)
  }
  const ring=(x,y,z,r,s,col,axis='z',ry=r,n=N)=>tube(seq(n,(i,u)=>add([x,y,z],plane([r*cos(TAU*u),ry*sin(TAU*u),0],axis))),s,col,true)
  function cushion(x,y,z,w,d,h,col,p=.45,slant=0,rot=0,n=N){
   const a=cos(rot),b=sin(rot),steps=max(4,n/2)
   const row=seq(steps+1,i=>{
    const t=PI*(i/steps-.5),r=signPow(cos(t),p),zz=.5*h*signPow(sin(t),p)
    return seq(n,(_,u)=>{
     const dx=.5*w*r*signPow(cos(u*TAU),p),dy=.5*d*r*signPow(sin(u*TAU),p)
     return [x+a*dx-b*dy,y+b*dx+a*dy+zz*slant,z+zz]
    })
   })
   surface(row,col,true)
  }
  const oval=(x,y,z,w,d,h,col)=>cushion(x,y,z,w,d,h,col,1)
  const curve=(pts,r,col,loop=false)=>tube(smooth(pts,M,loop),r,col,loop)
  const disk=(x,y,z,w,d,h,col,axis='z')=>{
   const [a,b,c]=axis==='y'?[x,z,y]:axis==='x'?[y,z,x]:[x,y,z]
   prism(arc(a,b,w/2,d/2,N),c-h/2,c+h/2,col,axis,true)
  }
  const sweep=(profile,travel,col,axis='x',smoothSides=false)=>{
   const rows=travel.map(t=>profile.map(([a,b])=>plane([a,b,t],axis)))
   surface(rows,col,false,false,smoothSides)
  }
  const band=(x,y,rx,ry,r,z,h,a,b,col,n=N)=>{
   if(!Number.isFinite(a)||!Number.isFinite(b))throw Error('Invalid band angles')
   const outer=arc(x,y,rx,ry,n,a,b,false),inner=arc(x,y,rx-r,ry-r,n,b,a,false)
   prism([...outer,...inner],z,z+h,col)
  }
  const many=(n,f)=>{for(let i=0;i<n;i++)f(i,n===1?.5:i/(n-1))}
  function tilt(p,angle,shift=[0,0,0]){
   const [x,y,z]=p
   return add([x,y*cos(angle)-z*sin(angle),y*sin(angle)+z*cos(angle)],shift)
  }
  const transform=(move,make)=>{
   const start=raw.length;make()
   for(let i=start;i<raw.length;i+=10){
    const p=move(raw.slice(i,i+3)),a=move(raw.slice(i+3,i+6)),b=move([0,0,0])
    raw[i]=p[0];raw[i+1]=p[1];raw[i+2]=p[2];raw[i+3]=a[0]-b[0];raw[i+4]=a[1]-b[1];raw[i+5]=a[2]-b[2]
   }
  }
  const turnX=(deg,origin,fn)=>transform(p=>tilt(p,deg*PI/180,origin),fn)
  const turnZ=(deg,origin,fn)=>{const t=deg*PI/180;transform(([x,y,z])=>[origin[0]+x*cos(t)-y*sin(t),origin[1]+y*cos(t)+x*sin(t),origin[2]+z],fn)}
  const ops={kind,fine,rich,N,M,R,ears,pi:PI,tau:TAU,seq,many,arc,rounded,smooth,surface,prism,box,lathe,post,cyl,tube,ring,cushion,oval,curve,disk,sweep,band,turnX,turnZ,quad,tri,tilt,add,sub,unit,mul,cross}
  try{fn(ops)}catch(e){throw Error(kind+' L'+lod+' '+e.message,{cause:e})}
  if(!raw.length)throw Error('Empty mesh '+kind)
  lo.fill(Infinity);hi.fill(-Infinity)
  for(let i=0;i<raw.length;i+=10)for(let j=0;j<3;j++){lo[j]=min(lo[j],raw[i+j]);hi[j]=max(hi[j],raw[i+j])}
  const spans=hi.map((v,i)=>v-lo[i])
  if(!spans.every(v=>v>1e-6))throw Error(kind+' invalid span')
  const values=new Float32Array(raw)
  for(let i=0;i<values.length;i+=10){
   const len=Math.hypot(raw[i+3]*spans[0],raw[i+4]*spans[1],raw[i+5]*spans[2])||1
   for(let j=0;j<3;j++){
    values[i+j]=(raw[i+j]-lo[j])/spans[j]-.5
    values[i+j+3]=raw[i+j+3]*spans[j]/len
   }
  }
  if(!values.every(Number.isFinite))throw Error(kind+' non-finite coordinates')
  const built={kind,lod,parts:pieces,values,triangles:values.length/30}
  cache.set(label,built)
  if(cache.size>200)cache.delete(cache.keys().next().value)
  return built
 }
 return {define,build,has:id=>sources.has(id),keys:()=>[...sources.keys()],palette}
})()
