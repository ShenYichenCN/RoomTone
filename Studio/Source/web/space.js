'use strict';
let turn=-.62,tilt=.57,zoom3=1,hits3=[],grab3=null,volume=null,sampling=0,sampleJob=null,focus3=null,probePosition=null;
function layoutOnly(){return $('layoutLook').getAttribute('aria-pressed')==='true'}
function spaceDraw(){
 const canvas=$('space');if(canvas.hidden||!s)return;
 const c=canvas.getContext('2d'),w=canvas.clientWidth,h=canvas.clientHeight,ratio=devicePixelRatio||1;
 canvas.width=w*ratio;canvas.height=h*ratio;c.scale(ratio,ratio);
 const size=s.room.size;if(!size.every(x=>x>=1&&x<=60))return;
 const [a,b,z]=size,cs=Math.cos(turn),sn=Math.sin(turn),ct=Math.cos(tilt),st=Math.sin(tilt);
 let k=1,cx=0,cy=0;
 const perspective=$('perspective').checked,dist=2*Math.hypot(...size);
 const depth=([x,y,t])=>((x-a/2)*sn+(y-b/2)*cs)*ct+(t-z/2)*st;
 const scale=p=>perspective?dist/(dist-depth(p)):1;
 const pos=p=>{const [x,y,t]=p,f=k*scale(p);return [cx+f*((x-a/2)*cs-(y-b/2)*sn),cy+f*(((x-a/2)*sn+(y-b/2)*cs)*st-(t-z/2)*ct)]};
 const corners=[]
 for(const x of [0,a])for(const y of [0,b])for(const t of [0,z])corners.push(pos([x,y,t]))
 const ext=i=>{const arr=corners.map(p=>p[i]);return [Math.min(...arr),Math.max(...arr)]}
 const [left,right]=ext(0),[top,bottom]=ext(1)
 k=zoom3*Math.min((w-72)/(right-left),(h-56)/(bottom-top))
 cx=w/2-k*(left+right)/2;cy=h/2-k*(top+bottom)/2
 focus3={cs,sn,ct,st,k,pos,depth,perspective,dist,w,h,cx,cy};
 const line=(points,stroke,width=1,fill)=>{c.beginPath();for(const p of points)c.lineTo(...pos(p));if(fill){c.closePath();c.fillStyle=fill;c.fill()}c.strokeStyle=stroke;c.lineWidth=width;c.stroke()};
 const box=(center,dim,yaw,tint,base)=>{
 const [x,y,t]=center,[dx,dy,dz]=dim,theta=yaw*Math.PI/180,co=Math.cos(theta),si=Math.sin(theta);
 const corner=v=>[[1,1],[-1,1],[-1,-1],[1,-1]].map(([i,j])=>[x+.5*(i*dx*co-j*dy*si),y+.5*(i*dx*si+j*dy*co),t+v*dz/2]);
 const l=corner(-1),u=corner(1);line([...l,l[0]],tint,1,base?'#dae7e9':tint+'55');
 for(let i=0;i<4;i++)line([l[i],u[i],u[(i+1)%4],l[(i+1)%4]],tint,1,base?null:tint+'47');
 line([...u,u[0]],tint,1,base?null:tint+'a0')
 };
 const clean=layoutOnly()
 if(clean)Previews.environment(c,focus3,s)
 else {
 box(size.map(x=>x/2),size,0,'#73909b',true);
 for(let i=1;i<a;i++)line([[i,0,0],[i,b,0]],'#bcced3');
 for(let i=1;i<b;i++)line([[0,i,0],[a,i,0]],'#bcced3');
 }
 const [u,v,f]=axes[s.grid.plane],place=(x,y)=>{const p=[];p[u]=x;p[v]=y;p[f]=s.grid.fixed;return p};
 if(!clean&&out&&bitmap&&!volume&&$('heat3').checked){
 const n=s.grid.n,du=(size[u]-.3)/(n-1),dv=(size[v]-.3)/(n-1),o=pos(place(.15-du/2,.15-dv/2)),x=pos(place(.15+du/2,.15-dv/2)),y=pos(place(.15-du/2,.15+dv/2));
 c.save();c.globalAlpha=+$('opacity').value;
 if(perspective){
 HeatPlane.draw(c,bitmap,(i,j)=>place(.15+(i-.5)*du,.15+(j-.5)*dv),focus3,ratio)
 c.restore()
 }else{c.transform(x[0]-o[0],x[1]-o[1],y[0]-o[0],y[1]-o[1],...o);c.imageSmoothingEnabled=false;c.drawImage(bitmap.tile,0,0);c.restore()}
 }
 const panels=SurfaceEdit.items()
 const show=$('showParts')?.checked!==false
 const things=[...(show?docState.furniture:[]),...s.screens,...panels]
 if(show)for(const src of s.sources){
  const model=ModelView.rig(src,docState,size)
  if(model)things.push(model)
 }
 const arranged=things.filter(o=>{
  if(Previews.suspended(o))return $('seeCeiling').checked
  return !clean||$('seeFront').checked||o.id===selection||!Previews.onNearWall(o,focus3,size)
 })
 ModelView.draw(c,arranged,focus3,clean)
 if(clean){hits3=[];return}
 if($('showRays').checked&&analysed?.transport)for(const ray of analysed.transport.rays)line(ray,'#08766f47',1);
 hits3=[];
 if(volume){const src=volume;c.globalAlpha=+$('opacity').value;
 for(const layer of src)layer.grid.forEach((q,i)=>{if(!q)return;
 const n=layer.n,p=[.15+(i%n)*(a-.3)/(n-1),.15+Math.floor(i/n)*(b-.3)/(n-1),layer.z],xy=pos(p);
 const value=db(q[mode()][band]);c.fillStyle='hsl('+Math.max(5,Math.min(225,225-220*(value-low)/(high-low)))+' 68% 48%)';
 c.beginPath();c.arc(...xy,2.9,0,Math.PI*2);c.fill();hits3.push({xy,p,q})});
 c.globalAlpha=1}
 const source=s.sources.find(o=>o.id===sourceId)||s.sources[0],rx=s.receivers[$('rx').selectedIndex]||s.receivers[0];
 if($('pathsOn').checked&&$('labels3').checked&&source&&rx){c.setLineDash([5,4]);line([source.pos,...(projection?.bounces||[]).map(v=>v.point),rx.pos],'#143747',2);c.setLineDash([])}
 for(const o of [...groups(),...panels].filter(o=>show||o.device||o.material).sort((p,q)=>depth(p.pos)-depth(q.pos))){
 const xy=pos(o.pos);const [x,y]=xy;hits3.push({xy,o});
 const active=selection===o.id,source=s.sources.includes(o),muted=source&&docState.muted.includes(o.id)
 if(!o.device&&!active||!$('labels3').checked)continue
 const tint=muted?'#6b7a81':source?'#ae451e':o.device?'#103653':'#975023'
 if(o.device)line([[o.pos[0],o.pos[1],0],o.pos],'#163a4985',1);
 c.beginPath();c.arc(x,y,active?8:s.receivers.length>60&&!source&&o!==rx?2.5:5,0,Math.PI*2);c.fillStyle=tint;c.fill();c.strokeStyle='white';c.lineWidth=1.8;c.stroke()
 if((o.device||active)&&$('labels3').checked&&(active||source||s.receivers.length<=60||o===rx))label(o.id+(muted?' 关':''),x+8,y-8,tint)
 }
 if(window.EditSpacePlan)EditSpace.axisHandles(c,pos,[0,1,2]);
 function label(txt,x,y,ink){
  c.font='600 12px Segoe UI, Microsoft YaHei UI';c.lineWidth=3;c.lineJoin='round';c.strokeStyle='#ffffffea';c.strokeText(txt,x,y);c.fillStyle=ink;c.fillText(txt,x,y)
 }
 if($('labels3').checked)for(const [i,t] of ['X','Y','Z'].entries()){
  const q=[0,0,0];q[i]=size[i];const [x,y]=pos(q)
  label(t+' '+size[i]+' m',Math.max(5,Math.min(w-54,x+(x<w/2?-43:6))),Math.max(14,Math.min(h-4,y+(y<h/2?-6:15))),'#254353')
 }
}
function near3(e){
 const x=e.offsetX,y=e.offsetY
 const marks=hits3.filter(v=>v.o?.device&&$('labels3').checked).map(v=>({...v,d:Math.hypot(x-v.xy[0],y-v.xy[1])})).sort((a,b)=>a.d-b.d)
 return marks.find(v=>v.d<=11)||hits3.find(v=>v.q&&Math.hypot(x-v.xy[0],y-v.xy[1])<4)||ModelView.hit(x,y)
}
function wireSpace(){
 const c=$('space');
 $('dimension').onclick=()=>{c.hidden=!c.hidden;$('dimension').textContent=c.hidden?'3D 空间':'2D 平面';$('spaceTools').hidden=c.hidden;map.style.visibility=c.hidden?'visible':'hidden';$('cursor').textContent=c.hidden?s.grid.plane.toUpperCase()+' 平面可拖动标记':layoutOnly()?'布置视图 · 拖动物件编辑，按 Alt 拖动旋转房间':'空白处拖动旋转 · 滚轮缩放 · Shift 调高度';for(const key of ['zoomOut','zoomIn','zoomReset','region','opacity2'])$(key).disabled=!c.hidden;draw()};
 $('layoutLook').onclick=()=>{
  const clean=!layoutOnly()
  $('layoutLook').setAttribute('aria-pressed',clean)
  for(const key of ['heat3','opacity','sample3'])$(key).disabled=clean
  $('cursor').textContent=clean?'布置视图 · 拖动物件编辑，按 Alt 拖动旋转房间':'空白处拖动旋转 · 滚轮缩放 · Shift 调高度'
  if(clean&&!$('showParts').checked)$('showParts').checked=true
  draw()
 }
 $('seeFront').onchange=$('seeCeiling').onchange=spaceDraw
 $('home3').onclick=()=>{turn=-.62;tilt=.57;zoom3=1;spaceDraw()};
 $('labels3').onchange=draw;$('heat3').onchange=$('opacity').oninput=spaceDraw;
 c.onwheel=e=>{e.preventDefault();zoom3=Math.max(.45,Math.min(3,zoom3*Math.exp(-e.deltaY/800)));spaceDraw()};
 c.onpointerdown=e=>{
 const hit=near3(e);const o=hit?.o;c.setPointerCapture(e.pointerId);
 if(hit?.q){probePosition=hit.p;$('cursor').textContent=hit.p.map(v=>v.toFixed(2)).join(' / ')+' m · '+fmt(hit.q[mode()][band])+' dB';return}
 if(e.altKey||!EditSpace.start(e,o,true))grab3={x:e.offsetX,y:e.offsetY,turn,tilt}
 };
 c.onpointermove=e=>{
 const g=grab3;if(!g||!focus3)return;
 if(g.o){EditSpace.move(e);return}
 turn=g.turn+(e.offsetX-g.x)/175;tilt=Math.max(.16,Math.min(1.46,g.tilt+(e.offsetY-g.y)/170));spaceDraw()
 };
 c.onpointerup=c.onpointercancel=c.onlostpointercapture=e=>{EditSpace.end(e.type==='pointercancel')};
 $('sample3').onclick=sampleSpace;wirePlotTools()
 $('pin').onclick=()=>{if(!probePosition)return err('请先在平面悬停，或点选空间云中的格点');docState.bookmarks.push([...probePosition]);refreshExtras();changed();queueDraft()};
 $('applyPin').onclick=()=>{const p=docState.bookmarks[+$('pins').value];if(!p)return;const rx=s.receivers[$('rx').selectedIndex];rx.pos=[...p];selection=rx.id;controls();update()};
 $('newPin').onclick=()=>{const p=docState.bookmarks[+$('pins').value];if(!p)return;const o=structuredClone(s.receivers[0]);o.id=nextId('R');o.pos=[...p];s.receivers.push(o);selection=o.id;controls();update()};
}
function clearVolume(){sampling++;cancel(sampleJob);sampleJob=null;volume=null;probePosition=null;$('sample3').textContent='采样体网格';$('sampleInfo').textContent=''}
async function sampleSpace(){
 if(soloId)return err('请等待单源切片完成后再采样');
 if(volume||sampleJob||$('sample3').textContent==='停止采样'){clearVolume();draw();return}
 const token=++sampling,stack=[],n=15;
 try{
 const a=effective();if(solo)a.sources=a.sources.filter(o=>o.id===solo.id);$('sample3').textContent='停止采样';
 for(let i=0;i<9;i++){
 const z=.15+i/8*(s.room.size[2]-.3);a.grid={plane:'xy',fixed:z,n};
 let j=await api('/v1/jobs',a);if(token!==sampling){cancel(j.id);return}sampleJob=j.id;
 while(['running','queued'].includes(j.state)){await new Promise(r=>setTimeout(r,12));if(token!==sampling)return;j=await api('/v1/jobs/'+j.id)}
 if(j.state!=='done')throw Error(j.error||j.state);const q=await api('/v1/jobs/'+j.id+'/result');if(token!==sampling)return;
 stack.push({z,grid:q.grid,n});$('sampleInfo').textContent=(i+1)+' / 9 层'
 }
 sampleJob=null;volume=stack;$('sample3').textContent='返回单层';$('sampleInfo').textContent='15 × 15 × 9 · 点击探针';spaceDraw()
 }catch(e){if(token===sampling){clearVolume();err(e.message)}}
}


function wirePlotTools(){
 const focus=$('focusScene'),plot=$('space').parentElement
 let prior
 focus.onclick=()=>{
  const enabled=document.body.classList.toggle('drawingMode')
  focus.setAttribute('aria-pressed',String(enabled))
  focus.textContent=enabled?'返回工作台':'放大视图'
  if(enabled){prior=scrollY;document.querySelector('.center').scrollIntoView({block:'start'})}
  else scrollTo(0,prior||0)
  draw()
 }
 document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!document.querySelector('dialog[open]')&&!EditSpace.isActive()&&document.body.classList.contains('drawingMode'))focus.click()
 },true)
 $('savePlot').onclick=()=>{
  const two=$('space').hidden,src=two?map:$('space')
  if(!s||!src.width||!geometry)return err('请先确认工程和房间尺寸')
  const heat=out&&(two||!layoutOnly()&&(volume||$('heat3').checked)),unit=devicePixelRatio||1
  const page=document.createElement('canvas'),c=page.getContext('2d')
  const w=Math.max(src.width/unit,580),h=src.height/unit
  page.width=w*unit;page.height=(h+116)*unit
  c.scale(unit,unit)
  c.fillStyle='#f3f8fa';c.fillRect(0,0,w,h+116)
  c.fillStyle='#102e3f';c.fillRect(0,0,w,52)
  c.font='bold 17px Segoe UI';c.fillStyle='#fff'
  c.fillText('RoomTone   /   Studio 1.0.5.1',20,32)
  c.font='14px Microsoft YaHei UI';c.textAlign='right'
  c.fillText(s.room.size.join(' × ')+' m · '+(two?'平面':layoutOnly()?'三维布置':volume?'三维体网格':'三维空间'),w-20,31)
  c.drawImage(src,(w-src.width/unit)/2,52,src.width/unit,h)
  c.fillStyle='#153748';c.textAlign='left';c.font='13px Microsoft YaHei UI'
  const plane=volume&&!two&&!layoutOnly()?'15 × 15 × 9':s.grid.plane.toUpperCase()+' · '+abc[geometry.z]+' = '+s.grid.fixed+' m'
  c.fillText(plane+'   /   '+(heat?[solo?.id||'全部声源',freq[band],$('mode').selectedOptions[0].textContent].join(' · '):'空间布置'),20,h+79)
  c.fillText('模拟参考 · 未标定',20,h+100)
  if(heat){
   const grad=c.createLinearGradient(w-275,0,w-60,0)
   for(let i=0;i<=4;i++)grad.addColorStop(i/4,!two&&volume?'hsl('+(225-220*i/4)+' 68% 48%)':['#283778','#1b7ca4','#26b497','#f0ca61','#ff6946'][i])
   c.fillStyle=grad;c.fillRect(w-275,h+91,215,9);c.fillStyle='#153748';c.fillText(low+' dB',w-325,h+100);c.fillText(high+' dB',w-51,h+100)
  }
  page.toBlob(file=>file?download('RoomTone-'+(two?'2D':'3D')+'.png',file):err('导出图像失败，请缩小窗口重试'),'image/png')
 }
 plot.title='拖动物件可调整位置。三维视图按 Alt 拖动可从任意位置旋转相机。'
}

