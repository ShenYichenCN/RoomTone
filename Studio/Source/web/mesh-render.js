'use strict'
// Shared display engine for cards, plan masks and room geometry. No external assets,
// no server-side drawing. Heatmaps and numeric overlays remain on the editing canvas.
const MeshRender=(()=>{
 const {abs,min,max,sin,cos,PI,hypot}=Math
 const output=document.createElement('canvas'),cpu=document.createElement('canvas')
 const pixels=cpu.getContext('2d',{willReadFrequently:true})
 const vertex=`#version 300 es
 precision highp float;
 layout(location=0) in vec3 p;
 layout(location=1) in vec3 normal;
 layout(location=2) in vec4 tint;
 layout(location=3) in vec3 center;
 layout(location=4) in vec3 scale;
 layout(location=5) in vec4 angle;
 uniform vec4 camera,frame;
 uniform vec2 depthRange;
 out vec3 eyeNormal;
 out vec4 surfaceColour;
 out vec3 v;
 out float elevation;
 out float alpha;
 vec3 cameraSpace(vec3 q){
   float k=q.x*camera.y+q.y*camera.x;
   return vec3(q.x*camera.x-q.y*camera.y,q.z*camera.z-k*camera.w,k*camera.z+q.z*camera.w);
 }
 void main(){
   mat2 turn=mat2(angle.x,angle.y,-angle.y,angle.x);
   vec3 loc=p*scale;
   vec3 norm=normal/scale;
   float cp=cos(angle.w),sp=sin(angle.w);
   mat2 pitch=mat2(cp,sp,-sp,cp);
   loc.yz=pitch*loc.yz;
   norm.yz=pitch*norm.yz;
   vec3 world=vec3(turn*loc.xy,loc.z)+center;
   vec3 eye=cameraSpace(world);
   float weight=1.-eye.z*depthRange.x;
   gl_Position=vec4(eye.xy*frame.xy+weight*frame.zw,-eye.z*depthRange.y,weight);
   eyeNormal=normalize(cameraSpace(vec3(turn*norm.xy,norm.z)));
   surfaceColour=tint;
   elevation=p.z+.5;
   v=vec3(-eye.xy*depthRange.x,weight);
   alpha=angle.z;
 }`
 const fragment=`#version 300 es
 precision highp float;
 in vec3 eyeNormal;
 in vec4 surfaceColour;
 in vec3 v;
 in float elevation;
 in float alpha;
 out vec4 rgba;
 void main(){
   vec3 n=normalize(eyeNormal);
   vec3 eye=normalize(v);
   if(dot(n,eye)<0.)n=-n;
   vec3 key=normalize(vec3(-.52,.75,.48));
   vec3 fill=normalize(vec3(.84,.29,.33));
   float diffuse=.54+.51*max(dot(key,n),0.)+.205*max(dot(fill,n),0.)+.085*n.y;
   float rim=pow(max(0.,1.-dot(n,eye)),3.);
   float gloss=max(surfaceColour.a,0.);
   float spec=pow(max(dot(normalize(key+eye),n),0.),20.+gloss*28.)*(.07+.41*gloss);
   vec3 c=surfaceColour.rgb*diffuse*(.87+.13*smoothstep(0.,.48,elevation));
   c+=vec3(.024,.032,.041)+rim*vec3(.036,.057,.073)+spec*vec3(1.,.958,.84);
   if(surfaceColour.a<0.)c=surfaceColour.rgb;
   rgba=vec4(clamp(c,0.,1.)*alpha,alpha);
 }`
 let gpu,reason='',forced=false,lastMode='pending',frameCount=0
 function init(){
  const gl=output.getContext('webgl2',{alpha:true,premultipliedAlpha:true,antialias:true,depth:true,preserveDrawingBuffer:false})
  if(!gl)throw Error('WebGL2 unavailable')
  const program=gl.createProgram()
  for(const [kind,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
   const sh=gl.createShader(kind);gl.shaderSource(sh,src);gl.compileShader(sh)
   if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh))
   gl.attachShader(program,sh);gl.deleteShader(sh)
  }
  gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
  gl.useProgram(program);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.disable(gl.CULL_FACE)
  const uni=id=>gl.getUniformLocation(program,id)
  const uniforms=['camera','frame','depthRange'].map(uni)
  return {gl,uniforms,buffers:new Map(),dynamic:gl.createBuffer()}
 }
 output.addEventListener('webglcontextlost',e=>{e.preventDefault();reason='WebGL2 context lost';gpu=null})
 output.addEventListener('webglcontextrestored',()=>{gpu=undefined;reason=''})
 const norm=p=>{const n=hypot(...p)||1;return p.map(v=>v/n)}
 const dot=(x,y)=>x[0]*y[0]+x[1]*y[1]+x[2]*y[2]
 function pose(cam,o){
  const p=o.pos.map((v,i)=>v-cam.center[i]),angle=o.yaw*PI/180
  return [...p,...o.size,cos(angle),sin(angle),o.opacity??1,o.tiltX||0]
 }
 function project(cam,m,x,y,z){
  const [ox,oy,oz,w,d,h,c,s]=m,{cs,sn,ct,st,dist,k,cx,cy,perspective}=cam
  const cp=cos(m[9]),sp=sin(m[9]),v=y*d*cp-z*h*sp
  const px=ox+x*w*c-v*s,py=oy+x*w*s+v*c,pz=oz+y*d*sp+z*h*cp,b=px*sn+py*cs
  const depth=b*ct+pz*st,f=perspective?dist/(dist-depth):1
  return [cx+k*f*(px*cs-py*sn),cy+k*f*(b*st-pz*ct),depth*f]
 }
 function glDraw(ctx,jobs,cam,w,h){
  if(gpu===undefined)gpu=init()
  if(!gpu||gpu.gl.isContextLost())return false
  const {gl,uniforms,buffers,dynamic}=gpu
  // Grow only on demand. The scissor keeps small previews cheap after a large scene.
  if(output.width<w||output.height<h){output.width=max(w,output.width);output.height=max(h,output.height)}
  if(w>gl.drawingBufferWidth||h>gl.drawingBufferHeight)return false
  gl.viewport(0,0,w,h);gl.enable(gl.SCISSOR_TEST);gl.scissor(0,0,w,h)
  gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
  const {cs,sn,ct,st,cx,cy,k,dist,perspective}=cam
  gl.uniform4f(uniforms[0],cs,sn,ct,st)
  gl.uniform4f(uniforms[1],2*k/cam.w,2*k/cam.h,2*cx/cam.w-1,1-2*cy/cam.h)
  gl.uniform2f(uniforms[2],perspective?1/dist:0,1/max(.001,dist*.88))
  const groups=new Map()
  for(const obj of jobs){
   let batch=groups.get(obj.mesh)
   if(!batch){batch=[];groups.set(obj.mesh,batch)}
   batch.push(...obj.pose)
  }
  const bind=(num,size,offset,divisor=0)=>{
   gl.enableVertexAttribArray(num);gl.vertexAttribPointer(num,size,gl.FLOAT,false,40,offset)
   gl.vertexAttribDivisor(num,divisor)
  }
  gl.bindBuffer(gl.ARRAY_BUFFER,dynamic)
  bind(3,3,0,1);bind(4,3,12,1);bind(5,4,24,1)
  for(const [mesh,batch] of groups){
   let buf=buffers.get(mesh)
   if(!buf){
    buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buf)
    gl.bufferData(gl.ARRAY_BUFFER,mesh.values,gl.STATIC_DRAW)
    if(buffers.size>=140){
     const oldest=buffers.keys().next().value
     gl.deleteBuffer(buffers.get(oldest));buffers.delete(oldest)
    }
    buffers.set(mesh,buf)
   }else gl.bindBuffer(gl.ARRAY_BUFFER,buf)
   bind(0,3,0);bind(1,3,12);bind(2,4,24)
   gl.bindBuffer(gl.ARRAY_BUFFER,dynamic)
   gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(batch),gl.STREAM_DRAW)
   gl.drawArraysInstanced(gl.TRIANGLES,0,mesh.triangles*3,batch.length/10)
  }
  if(gl.isContextLost())return false
  ctx.drawImage(output,0,output.height-h,w,h,0,0,cam.w,cam.h)
  return true
 }
 // Software fallback for GPU-disabled WebView2. All parts use the same triangle data
 // and camera. Depth interpolation in projected coordinates preserves openings.
 let rgba,zbuffer
 function cpuDraw(ctx,jobs,cam,w,h){
  if(!rgba||w!==cpu.width||h!==cpu.height){
   cpu.width=w;cpu.height=h;rgba=pixels.createImageData(w,h);zbuffer=new Float32Array(w*h)
  }
  const bytes=rgba.data,ratio=w/cam.w,sy=h/cam.h
  zbuffer.fill(-Infinity);bytes.fill(0)
  for(const job of jobs){
   const v=job.mesh.values,m=job.pose,alpha=m[8]*255
   const [x0,y0,z0,width,depth,height,c,s]=m
   const {cs,sn,ct,st,k,perspective,dist,cx,cy}=cam
   const ax=c*cs-s*sn,ay=c*sn+s*cs,cp=cos(m[9]),sp=sin(m[9])
   const forward=x0*sn+y0*cs,side=x0*cs-y0*sn
   const rot=new Float64Array(12)
   for(let j=0;j<v.length;j+=30){
    for(let a=0;a<3;a++){
     const i=j+a*10,l=a*4
     const x=v[i]*width,dy=v[i+1]*depth,dz=v[i+2]*height
     const y=dy*cp-dz*sp,z=z0+dy*sp+dz*cp
     const b=forward+x*ay+y*ax,d=b*ct+z*st,f=perspective?dist/(dist-d):1
     rot[l]=(cx+k*f*(side+x*ax-y*ay))*ratio
     rot[l+1]=(cy+k*f*(b*st-z*ct))*sy
     rot[l+2]=d*f
     const nx=v[i+3]/width,sy0=v[i+4]/depth,sz0=v[i+5]/height
     const ny=sy0*cp-sz0*sp,nz=sy0*sp+sz0*cp
     const nr=nx*ax-ny*ay,nu=nz*ct-(nx*ay+ny*ax)*st,nd=(nx*ay+ny*ax)*ct+nz*st
     const n=(nd>=0?1:-1)/(sqrt(nr*nr+nu*nu+nd*nd)||1)
     rot[l+3]=v[i+9]<0?1:.58+.5*max(0,(-nr*.52+nu*.75+nd*.48)*n)+.19*max(0,(nr*.84+nu*.29+nd*.33)*n)
    }
    const [x,y,z,q,X,Y,Z,Q,a,b,t,r]=rot
    const lowX=max(0,Math.ceil(min(x,X,a)-.5)),highX=min(w-1,Math.floor(max(x,X,a)-.5))
    if(lowX>highX)continue
    const lowY=max(0,Math.ceil(min(y,Y,b)-.5)),highY=min(h-1,Math.floor(max(y,Y,b)-.5))
    if(lowY>highY)continue
    const area=(X-x)*(b-y)-(a-x)*(Y-y)
    if(abs(area)<1e-9)continue
    const dx=(b-y)/area,dy=(x-a)/area,ex=(y-Y)/area,ey=(X-x)/area
    for(let py=lowY;py<=highY;py++){
     let l=dx*(lowX+.5-x)+dy*(py+.5-y),u=ex*(lowX+.5-x)+ey*(py+.5-y)
     for(let px=lowX,id=lowX+py*w;px<=highX;px++,id++,l+=dx,u+=ex){
      if(l< -1e-6||u< -1e-6||l+u>1.000001)continue
      const zz=z+l*(Z-z)+u*(t-z)
      if(zz<zbuffer[id])continue
      zbuffer[id]=zz
      const ii=id*4,shade=(q+l*(Q-q)+u*(r-q))*242
      bytes[ii]=6+v[j+6]*shade;bytes[ii+1]=8+v[j+7]*shade;bytes[ii+2]=10+v[j+8]*shade;bytes[ii+3]=alpha
     }
    }
   }
  }
  pixels.putImageData(rgba,0,0);ctx.drawImage(cpu,0,0,cam.w,cam.h)
 }
 const sqrt=Math.sqrt
 const valid=o=>o?.size?.length===3&&o?.pos?.length===3&&o.size.every(v=>v>0&&Number.isFinite(v))&&o.pos.every(Number.isFinite)&&Number.isFinite(o.yaw)
 function draw(ctx,items,cam,options={}){
  const jobs=[]
  if(!cam.w||!cam.h||!items.length)return jobs
  const factor=options.ratio||ctx.canvas.width/cam.w
  const w=max(1,Math.round(cam.w*factor)),h=max(1,Math.round(cam.h*factor))
  for(const o of items){
   if(!valid(o))continue
   const id=MeshKit.has(o.kind)?o.kind:'untyped'
   const m=pose(cam,o),p=project(cam,m,0,0,0),r=hypot(...o.size)*cam.k
   if(p[0]+r<0||p[0]-r>cam.w||p[1]+r<0||p[1]-r>cam.h)continue
   const level=options.level??(r<65||items.length>180?0:r<219?1:2)
   const mesh=MeshKit.build(id,level)
   jobs.push({o,mesh,pose:m,center:p})
  }
  if(!jobs.length)return jobs
  if(options.shadow!==false)shadows(ctx,cam,jobs)
  const render=list=>{
   if(!list.length)return
   let done=false
   if(!forced&&!options.software&&gpu!==null){
    try{done=glDraw(ctx,list,cam,w,h)}
    catch(e){reason=e.message;gpu=null;console.warn('切换到软件绘制',reason)}
   }
   if(!done)cpuDraw(ctx,list,cam,w,h)
   lastMode=done?'WebGL2':'software';frameCount++
  }
  render(jobs.filter(j=>j.pose[8]>.6));render(jobs.filter(j=>j.pose[8]<=.6))
  return jobs
 }
 const shade=document.createElement('canvas');shade.width=shade.height=128
 const sc=shade.getContext('2d'),gr=sc.createRadialGradient(64,64,0,64,64,64)
 gr.addColorStop(0,'rgba(12,37,43,.39)');gr.addColorStop(.59,'rgba(12,37,43,.17)');gr.addColorStop(1,'rgba(12,37,43,0)')
 sc.fillStyle=gr;sc.fillRect(0,0,128,128)
 function shadows(c,cam,jobs){
  for(const {o,pose:m} of jobs){
   if(o.tiltX)continue
   const gap=o.pos[2]-o.size[2]/2
   if(gap>.32||o.size[2]<.054||o.native||m[8]<.61)continue
   const p=project(cam,m,0,0,-.5),a=project(cam,m,.695,0,-.5),b=project(cam,m,0,.695,-.5)
   c.save()
   c.globalAlpha*=max(.16,1-gap*1.93)
   c.transform(a[0]-p[0],a[1]-p[1],b[0]-p[0],b[1]-p[1],p[0],p[1])
   c.drawImage(shade,-.954,-.958,2,2);c.restore()
  }
 }
 // Pixel-accurate ray / triangle tests. Empty areas inside an arch or a handle
 // fall through to the next visible mesh, even in perspective.
 function hit(jobs,cam,x,y){
  const {cs,sn,ct,st,k,dist,cx,cy,perspective}=cam
  const dx=(x-cx)/k,dy=(y-cy)/k
  const onPlane=[dx*cs+dy*st*sn,-dx*sn+dy*st*cs,-dy*ct]
  const dir=[sn*ct,cs*ct,st].map((v,i)=>v-(perspective?onPlane[i]/dist:0))
  let best=-Infinity,what,translucent
  for(const entry of jobs){
   const {o,mesh,pose:m}=entry,[x0,y0,z0,w,d,h,c,s]=m
   const ox=onPlane[0]-x0,oy=onPlane[1]-y0
   const cy0=c*oy-s*ox,cz0=onPlane[2]-z0,vy=c*dir[1]-s*dir[0],vz=dir[2]
   const cp=cos(m[9]),sp=sin(m[9])
   const a=(c*ox+s*oy)/w,b=(cp*cy0+sp*cz0)/d,l=(cp*cz0-sp*cy0)/h
   const i=(c*dir[0]+s*dir[1])/w,j=(cp*vy+sp*vz)/d,q=(cp*vz-sp*vy)/h
   let lower=-Infinity,upper=Infinity
   for(const [p,v] of [[a,i],[b,j],[l,q]]){
    if(abs(v)<1e-10){if(abs(p)>.501){upper=-Infinity;break}continue}
    const L=(-.501-p)/v,H=(.501-p)/v
    lower=max(lower,min(L,H));upper=min(upper,max(L,H))
   }
   const soft=m[8]<=.6
   if(upper===-Infinity||upper<lower||(!translucent&&what&&soft)||((!translucent||soft)&&upper<best))continue
   const p=mesh.values
   for(let n=0;n<p.length;n+=30){
    const x=p[n],y=p[n+1],z=p[n+2],ex=p[n+10]-x,ey=p[n+11]-y,ez=p[n+12]-z
    const fx=p[n+20]-x,fy=p[n+21]-y,fz=p[n+22]-z
    const px=j*fz-q*fy,py=q*fx-i*fz,pz=i*fy-j*fx
    const det=ex*px+ey*py+ez*pz
    if(abs(det)<1e-11)continue
    const tx=a-x,ty=b-y,tz=l-z
    const u=(tx*px+ty*py+tz*pz)/det
    if(u< -1e-6||u>1.000001)continue
    const nx=ty*ez-tz*ey,ny=tz*ex-tx*ez,nz=tx*ey-ty*ex
    const v=(i*nx+j*ny+q*nz)/det
    if(v< -1e-6||v+u>1.000001)continue
    const t=(fx*nx+fy*ny+fz*nz)/det
    if(t>best||translucent&&!soft){best=t;what=entry;translucent=soft}
   }
  }
  return what?{o:what.o.actual||what.o,xy:what.center.slice(0,2)}:null
 }
 function frame(size,width,height,angle=2.68,elev=.44,margin=.82,center=[0,0,0],perspective=false){
  const cs=cos(angle),sn=sin(angle),ct=cos(elev),st=sin(elev)
  const w=size[0]*abs(cs)+size[1]*abs(sn),h=size[2]*abs(ct)+(size[0]*abs(sn)+size[1]*abs(cs))*abs(st)
  const k=min(width/w,height/h)*margin,cx=width/2,cy=height*.5,dist=2*hypot(...size)
  const camera={cs,sn,ct,st,k,cx,cy,dist,w:width,h:height,center,perspective}
  const loc=[0,0,0,1,1,1,1,0,1,0]
  camera.pos=p=>project(camera,loc,p[0]-center[0],p[1]-center[1],p[2]-center[2]).slice(0,2)
  return camera
 }
 function portrait(canvas,kind,dims,angle=2.63,elev=.39,margin=.83,level=1,software=false){
  const w=canvas.width,h=canvas.height,center=[0,0,dims[2]/2]
  const ctx=canvas.getContext('2d'),cam=frame(dims,w,h,angle,elev,margin,center)
  ctx.clearRect(0,0,w,h)
  return draw(ctx,[{kind,size:dims,pos:center,yaw:0}],cam,{level,software})
 }
 return {draw,pose,hit,project,frame,portrait,valid,forceCPU:v=>forced=!!v,status:()=>({mode:lastMode,frames:frameCount,reason})}
})()
