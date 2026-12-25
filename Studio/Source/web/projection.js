'use strict'
// Exact inverse of the projected affine slice. Keep the heat grid and probe values intact.
// Rasterising by screen pixel avoids thousands of individual paths and antialias seams.
const HeatPlane=(()=>{
 const buffer=document.createElement('canvas'),context=buffer.getContext('2d')
 let frame,key,source
 const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
 function draw(c,image,point,projection,ratio){
  const {dist,depth,pos}=projection, n=image.tile.width
  const corner=(i,j)=>{
   const p=point(i,j), weight=1-depth(p)/dist
   const [x,y]=pos(p)
   return [x*weight*ratio,y*weight*ratio,weight]
  }
  const o=corner(0,0),x=corner(n,0),y=corner(0,n)
  const corners=[o,x,y,corner(n,n)],width=c.canvas.width,height=c.canvas.height
  const next=[width,height,...o,...x,...y].join('/')
  const limit=(i,size)=>[Math.max(0,Math.floor(Math.min(...corners.map(p=>p[i]/p[2])))),Math.min(size,Math.ceil(Math.max(...corners.map(p=>p[i]/p[2]))))]
  const [left,right]=limit(0,width),[top,bottom]=limit(1,height)
  const w=right-left,h=bottom-top
  if(w<=0||h<=0)return
  if(source!==image.tile||key!==next){
   const a=x.map((v,i)=>v-o[i]),b=y.map((v,i)=>v-o[i])
   const U=cross(b,o),V=cross(o,a),W=cross(a,b)
   if(Math.abs(a[0]*U[0]+a[1]*U[1]+a[2]*U[2])<1e-10)return
   if(!frame||frame.width!==w||frame.height!==h){
    buffer.width=w;buffer.height=h
    frame=context.createImageData(w,h)
   }
   const write=new Uint32Array(frame.data.buffer),read=image.pixels
   for(let row=0,index=0;row<h;row++){
    const X=left+.5,Y=top+row+.5
    let u=X*U[0]+Y*U[1]+U[2],v=X*V[0]+Y*V[1]+V[2],d=X*W[0]+Y*W[1]+W[2]
    for(let col=0;col<w;col++,u+=U[0],v+=V[0],d+=W[0]){
     const i=u/d,j=v/d
     write[index++]=i>=0&&i<1&&j>=0&&j<1?read[Math.floor(j*n)*n+Math.floor(i*n)]:0
    }
   }
   context.putImageData(frame,0,0)
   source=image.tile;key=next
  }
  c.save();c.setTransform(1,0,0,1,0,0);c.drawImage(buffer,left,top);c.restore()
 }
 return {draw}
})()
