'use strict'
;(()=>{
 const demand=(ok,msg)=>{if(!ok)throw Error(msg)}
 const units={Meters:1,Centimeters:.01,Millimeters:.001,Feet:.3048,Inches:.0254,Millimetres:.001,Metres:1}
 const num=x=>{demand(typeof x==='number'||typeof x==='string'&&x.trim().length,'坐标缺失');const v=Number(x);demand(Number.isFinite(v),'坐标必须为有限数');return v}
 const triple=p=>{demand(Array.isArray(p)&&p.length===3,'需要三维坐标');return p.map(num)}
 function obj(text){
  let material='default';const vertices=[],faces=[]
  for(const line of text.split(/\r?\n/)){
   const [k,...v]=line.split('#',1)[0].trim().split(/\s+/)
   if(k==='v'){demand(v.length===3,'请导出无顶点色的三坐标 OBJ');vertices.push(triple(v));demand(vertices.length<=262144,'顶点过多')}
   else if(k==='usemtl')material=v.join(' ')||'default'
   else if(k==='f'){
    const points=v.map(t=>{
     const i=num(t.split('/')[0]),p=vertices[i<0?vertices.length+i:i-1]
     demand(Number.isInteger(i)&&i&&p,'OBJ 索引越界');return p
    })
    faces.push([material,points]);demand(faces.length<=4096,'面数超过 4096，请先简化')
   }else demand(['','g','o','s','vt','vn','mtllib'].includes(k),'不支持的 OBJ 记录 '+k.slice(0,32))
  }
  return {faces,scale:1}
 }
 function dxf(text){
  const lines=text.trim().split(/\r?\n/).map(x=>x.trim()),faces=[]
  let unit=0,section='',type='',fields,awaitUnit=false
  const flush=()=>{
   if(section!=='ENTITIES'||type!=='3DFACE')return
   const points=[]
   for(let k=0;k<4;k++){
    if(k===3&&![13,23,33].some(c=>fields.has(c)))break
    points.push(triple([10,20,30].map(c=>fields.get(c+k))))
   }
   if(points.length===4&&points[3].every((x,i)=>x===points[2][i]))points.pop()
   faces.push([fields.get(8)||'0',points]);demand(faces.length<=4096,'面数超限')
  }
  demand(lines.length%2===0,'DXF 组码不完整')
  for(let i=0;i<lines.length;i+=2){
   const code=num(lines[i]),val=lines[i+1]
   if(code===0){
    flush();type=val;fields=new Map()
    if(type==='ENDSEC')section=''
    if(section==='ENTITIES')demand(type==='3DFACE','请只导出 3DFACE，发现 '+val.slice(0,32))
   }else if(code===2&&type==='SECTION')section=val
   else if(code===9)awaitUnit=val==='$INSUNITS'
   else if(awaitUnit&&code===70){unit=num(val);awaitUnit=false}
   else if(type==='3DFACE')fields.set(code,val)
  }
  flush()
  return {faces,scale:({1:.0254,2:.3048,4:.001,5:.01,6:1,7:1000})[unit],unit}
 }
 function gb(text,space){
  demand(!/<!DOCTYPE|<!ENTITY/i.test(text),'不接受 DTD 或实体')
  const d=new DOMParser().parseFromString(text,'application/xml')
  const root=d.documentElement,all=(el,k)=>Array.from(el.getElementsByTagNameNS('*',k))
  demand(root.localName==='gbXML'&&!all(d,'parsererror').length,'需要 gbXML 建筑文档')
  const spaces=all(d,'Space').filter(t=>all(t,'ClosedShell').length)
  const chosen=space?spaces.find(x=>x.getAttribute('id')===space):spaces.length===1&&spaces[0]
  demand(chosen,'请填写有封闭外壳的 Space ID，可选 '+spaces.slice(0,24).map(x=>x.getAttribute('id')).join(' / '))
  const shells=all(chosen,'ClosedShell');demand(shells.length===1,'仅支持单一 ClosedShell')
  const faces=all(shells[0],'PolyLoop').map((loop,j)=>{
   const pts=all(loop,'CartesianPoint').map(p=>triple(all(p,'Coordinate').map(x=>x.textContent)))
   const plane=pts.every(p=>Math.abs(p[2]-pts[0][2])<1e-7)
   return [plane?'Horizontal':'Wall_or_slope',pts]
  })
  const unit=shells[0].parentNode.getAttribute('unit')||root.getAttribute('lengthUnit')
  return {faces,scale:Object.hasOwn(units,unit)?units[unit]:null,unit}
 }
 const sub=(p,q)=>p.map((x,i)=>x-q[i]),cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a],dot=(p,q)=>p.reduce((s,x,i)=>s+x*q[i],0)
 function shell(raw,axis='Z',scale=raw.scale){
  demand(scale>0&&Number.isFinite(scale),'请指定长度单位，原单位 '+(raw.unit??'未知'))
  demand(raw.faces.length>=4&&raw.faces.length<=4096,'需要 4 至 4096 个凸面')
  const pts=[],ids=new Map(),edges=new Map(),adj=raw.faces.map(()=>[]),lo=[Infinity,Infinity,Infinity],hi=lo.map(x=>-x)
  function index(p){
   const [x,y,z]=triple(p),v=(axis==='Y'?[x,-z,y]:[x,y,z]).map(t=>Math.round(t*scale*1e7))
   demand(v.every(Number.isSafeInteger),'坐标过大，请靠近原点')
   const key=v.join(',')
   if(!ids.has(key)){
    ids.set(key,pts.length);pts.push(v)
    v.forEach((t,j)=>{lo[j]=Math.min(t,lo[j]);hi[j]=Math.max(t,hi[j])})
   }
   return ids.get(key)
  }
  const polygons=raw.faces.map(([,points],f)=>{
   const ids=points.map(index);if(ids[0]===ids.at(-1))ids.pop()
   demand(ids.length>=3&&ids.length<=64&&new Set(ids).size===ids.length,'面 '+(f+1)+' 顶点数错误或重复')
   ids.forEach((a,k)=>{
    const b=ids[(k+1)%ids.length],key=Math.min(a,b)+','+Math.max(a,b),pair=edges.get(key)
    if(!pair)edges.set(key,{a,f})
    else{
     demand(!pair.done,'非流形边 '+key);pair.done=true
     adj[f].push([pair.f,pair.a===a]);adj[pair.f].push([f,pair.a===a])
    }
   })
   return ids
  })
  demand([...edges.values()].every(x=>x.done),'外壳有开口或未匹配边')
  const flips=[false],visit=[0]
  for(const j of visit)for(const [k,toggle] of adj[j]){
   const flip=flips[j]!==toggle
   if(flips[k]===undefined){flips[k]=flip;visit.push(k)}else demand(flips[k]===flip,'无法统一面法线')
  }
  demand(visit.length===polygons.length,'外壳不连通，请按房间分别导入')
  const size_m=sub(hi,lo).map(x=>x/1e7)
  demand(size_m.every(x=>x>=.05&&x<=10000),'各轴必须在 0.05 至 10000 m 内，请检查单位')
  const points=pts.map(p=>sub(p,lo).map(x=>x/1e7)),tags=[]
  let volume=0
  const faces=polygons.map((ids,j)=>{
   if(flips[j])ids.reverse()
   const v=ids.map(i=>points[i]),tag=String(raw.faces[j][0])
   demand(tag.length<=128,'材质名称过长')
   if(!tags.includes(tag))tags.push(tag)
   demand(tags.length<=2048,'材质过多')
   for(let k=2;k<v.length;k++)volume+=dot(v[0],cross(v[k-1],v[k]))/6
   return {id:'face'+j,vertices_m:v,material:'mat'+tags.indexOf(tag)}
  })
  demand(Math.abs(volume)>1e-6,'退化几何')
  if(volume<0)faces.forEach(f=>f.vertices_m.reverse())
  return {size_m,shell:faces,tags,report:{vertices:pts.length,faces:faces.length,scale,axis,origin_m:lo.map(x=>x/1e7),volume_m3:Math.abs(volume),reoriented:flips.filter(x=>x!==(volume<0)).length}}
 }
 function parse(format,text,{axis='Z',scale,space}={}){
  demand(text.length<=16*1024*1024,'文件超过 16 MiB')
  const raw=format==='obj'?obj(text):format==='dxf'?dxf(text):gb(text,space)
  return shell(raw,axis,scale||raw.scale)
 }
 function write(room,names={}){
  demand(room.shell?.length,'仅导出封闭多面体外壳')
  const rows=['# RoomTone, Z up, metres, shell only'];let n=1
  for(const f of room.shell){
   rows.push('usemtl '+(names[f.material]||f.material).replace(/[\r\n#]/g,'_'))
   for(const p of f.vertices_m)rows.push('v '+p.join(' '))
   rows.push('f '+f.vertices_m.map(()=>n++).join(' '))
  }
  return rows.join('\n')+'\n'
 }
 function prism([x,y,z],roof=false){
  const section=roof?[[0,0],[x,0],[x,.65*z],[x/2,z],[0,.65*z]]:[[0,0],[x,0],[x,z],[0,z]]
  const end=t=>section.map(([a,b])=>[a,t,b]),a=end(0),b=end(y)
  return shell({scale:1,faces:[['Wall',a],['Wall',b],...a.map((p,i)=>{
   const j=(i+1)%a.length;return [!i?'Floor':i===1||j===0?'Wall':'Roof',[p,a[j],b[j],b[i]]]
  })]})
 }
 const lib={parse,shell,write,prism,triple,demand}
 if(typeof module!=='undefined')module.exports=lib;else window.RoomExchange=lib
})()
