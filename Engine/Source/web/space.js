'use strict';
let turn=-.62,tilt=.57,zoom3=1,hits3=[],grab3=null,volume=null,sampling=0,sampleJob=null,focus3=null,probePosition=null;
function spaceDraw(){
 const canvas=$('space');if(canvas.hidden||!s)return;
 const c=canvas.getContext('2d'),w=canvas.clientWidth,h=canvas.clientHeight,ratio=devicePixelRatio||1;
 canvas.width=w*ratio;canvas.height=h*ratio;c.scale(ratio,ratio);
 const size=s.room.size;if(!size.every(x=>x>=1&&x<=60))return;
 const [a,b,z]=size,cs=Math.cos(turn),sn=Math.sin(turn),ct=Math.cos(tilt),st=Math.sin(tilt);
 const k=zoom3*Math.min((w-76)/(a*Math.abs(cs)+b*Math.abs(sn)),(h-54)/((a*Math.abs(sn)+b*Math.abs(cs))*st+z*ct));
 const perspective=$('perspective').checked,dist=2*Math.hypot(...size);
 const depth=([x,y,t])=>((x-a/2)*sn+(y-b/2)*cs)*ct+(t-z/2)*st;
 const scale=p=>perspective?dist/(dist-depth(p)):1;
 const pos=p=>{const [x,y,t]=p,f=k*scale(p);return [w/2+f*((x-a/2)*cs-(y-b/2)*sn),h/2+f*(((x-a/2)*sn+(y-b/2)*cs)*st-(t-z/2)*ct)]};
 focus3={cs,sn,ct,st,k,pos,depth,perspective,dist,w,h};
 const line=(points,stroke,width=1,fill)=>{c.beginPath();for(const p of points)c.lineTo(...pos(p));if(fill){c.closePath();c.fillStyle=fill;c.fill()}c.strokeStyle=stroke;c.lineWidth=width;c.stroke()};
 const box=(center,dim,yaw,tint,base)=>{
 const [x,y,t]=center,[dx,dy,dz]=dim,theta=yaw*Math.PI/180,co=Math.cos(theta),si=Math.sin(theta);
 const corner=v=>[[1,1],[-1,1],[-1,-1],[1,-1]].map(([i,j])=>[x+.5*(i*dx*co-j*dy*si),y+.5*(i*dx*si+j*dy*co),t+v*dz/2]);
 const l=corner(-1),u=corner(1);line([...l,l[0]],tint,1,base?'#dae7e9':tint+'55');
 for(let i=0;i<4;i++)line([l[i],u[i],u[(i+1)%4],l[(i+1)%4]],tint,1,base?null:tint+'47');
 line([...u,u[0]],tint,1,base?null:tint+'a0')
 };
 box(size.map(x=>x/2),size,0,'#73909b',true);
 for(let i=1;i<a;i++)line([[i,0,0],[i,b,0]],'#bcced3');
 for(let i=1;i<b;i++)line([[0,i,0],[a,i,0]],'#bcced3');
 const [u,v,f]=axes[s.grid.plane],place=(x,y)=>{const p=[];p[u]=x;p[v]=y;p[f]=s.grid.fixed;return p};
 if(out&&bitmap&&!volume){
 const n=s.grid.n,du=(size[u]-.3)/(n-1),dv=(size[v]-.3)/(n-1),o=pos(place(.15-du/2,.15-dv/2)),x=pos(place(.15+du/2,.15-dv/2)),y=pos(place(.15-du/2,.15+dv/2));
 c.save();c.globalAlpha=+$('opacity').value;
 if(perspective){
 const tile=bitmap.tile.getContext('2d').getImageData(0,0,n,n).data,edge=(i,j)=>pos(place(.15+(i-.5)*du,.15+(j-.5)*dv));
 for(let j=0;j<n;j++){for(let i=0;i<n;i++){const ix=4*(j*n+i);c.fillStyle='rgb('+tile[ix]+','+tile[ix+1]+','+tile[ix+2]+')';c.beginPath();for(const v of [edge(i,j),edge(i+1,j),edge(i+1,j+1),edge(i,j+1)])c.lineTo(...v);c.closePath();c.fill()}}
 c.restore()
 }else{c.transform(x[0]-o[0],x[1]-o[1],y[0]-o[0],y[1]-o[1],...o);c.imageSmoothingEnabled=false;c.drawImage(bitmap.tile,0,0);c.restore()}
 }
 for(const p of s.physics.patches){
 const axis=[0,0,1,1,2,2][p.face],q=[...p.center],d=[...p.size];q.splice(axis,0,[1,2,5].includes(p.face)?size[axis]:0);d.splice(axis,0,.035);box(q,d,0,'#b37835')
 }
 for(const p of [...docState.furniture,...s.screens])box(p.pos,p.size,p.yaw,selection===p.id?'#cb633e':p.material?'#27506c':'#78908a');
 if($('showRays').checked&&analysed?.transport)for(const ray of analysed.transport.rays)line(ray,'#08766f47',1);
 hits3=[];
 if(volume){const src=volume;c.globalAlpha=+$('opacity').value;
 for(const layer of src)layer.grid.forEach((q,i)=>{if(!q)return;
 const n=layer.n,p=[.15+(i%n)*(a-.3)/(n-1),.15+Math.floor(i/n)*(b-.3)/(n-1),layer.z],xy=pos(p);
 const value=db(q[mode()][band]);c.fillStyle='hsl('+Math.max(5,Math.min(225,225-220*(value-low)/(high-low)))+' 68% 48%)';
 c.beginPath();c.arc(...xy,2.9,0,Math.PI*2);c.fill();hits3.push({xy,p,q})});
 c.globalAlpha=1}
 const source=s.sources.find(o=>o.id===sourceId)||s.sources[0],rx=s.receivers[$('rx').selectedIndex]||s.receivers[0];
 if($('pathsOn').checked){c.setLineDash([5,4]);line([source.pos,...(projection?.bounces||[]).map(v=>v.point),rx.pos],'#143747',2);c.setLineDash([])}
 for(const o of groups().sort((p,q)=>depth(p.pos)-depth(q.pos))){
 const xy=pos(o.pos);const [x,y]=xy;hits3.push({xy,o});
 line([[o.pos[0],o.pos[1],0],o.pos],'#163a49a0',1.2);
 c.beginPath();c.arc(x,y,selection===o.id?9:6,0,Math.PI*2);c.fillStyle=s.sources.includes(o)?'#b14421':'#12334d';c.fill();c.strokeStyle='white';c.lineWidth=2;c.stroke();c.fillStyle='#112d3b';c.font='bold 12px Segoe UI';c.fillText(o.id,x+9,y-8)
 }
 for(const [i,t] of ['X','Y','Z'].entries()){const q=[0,0,0];q[i]=size[i];c.fillText(t+' '+size[i]+'m',...pos(q))}
}
function near3(e){return hits3.slice().reverse().find(v=>Math.hypot(e.offsetX-v.xy[0],e.offsetY-v.xy[1])<(v.o?13:4))}
function wireSpace(){
 const c=$('space');
 $('dimension').onclick=()=>{c.hidden=!c.hidden;$('dimension').textContent=c.hidden?'3D 空间':'2D 平面';$('spaceTools').hidden=c.hidden;map.style.visibility=c.hidden?'visible':'hidden';for(const key of ['zoomOut','zoomIn','zoomReset','region','opacity2'])$(key).disabled=!c.hidden;draw()};
 $('home3').onclick=()=>{turn=-.62;tilt=.57;zoom3=1;spaceDraw()};
 $('opacity').oninput=spaceDraw;
 c.onwheel=e=>{e.preventDefault();zoom3=Math.max(.45,Math.min(3,zoom3*Math.exp(-e.deltaY/800)));spaceDraw()};
 c.onpointerdown=e=>{
 const hit=near3(e);const o=hit?.o;c.setPointerCapture(e.pointerId);
 if(hit?.q){probePosition=hit.p;$('cursor').textContent=hit.p.map(v=>v.toFixed(2)).join(' / ')+' m · '+fmt(hit.q[mode()][band])+' dB';return}
 grab3={o,x:e.offsetX,y:e.offsetY,turn,tilt,pos:o?.pos.slice(),yaw:o?.yaw||0,size:o?.size?.slice()};
 if(o){$('object').value=o.id;$('object').dispatchEvent(new Event('change'))}
 };
 c.onpointermove=e=>{
 const g=grab3;if(!g||!focus3)return;
 const dx=e.offsetX-g.x,dy=e.offsetY-g.y;
 if(!g.o){turn=g.turn+dx/175;tilt=Math.max(.16,Math.min(1.46,g.tilt+dy/170));spaceDraw();return}
 const {cs,sn,st,ct,k}=focus3,o=g.o,m=$('manipulate').value;
 const clip=(i,v)=>+Math.max(.15,Math.min(s.room.size[i]-.15,v)).toFixed(3);
 if(focus3.perspective&&!['rotate','scale'].includes(m)){
 const {w,h,dist}=focus3,xx=(e.offsetX-w/2)/k,yy=(e.offsetY-h/2)/k,[a,b,z]=s.room.size,along=(g.pos[0]-a/2)*sn+(g.pos[1]-b/2)*cs;
 if(m==='height'||e.shiftKey){
 const divisor=ct-yy*st/dist;if(Math.abs(divisor)<1e-5)return;
 o.pos[2]=clip(2,z/2+(along*st-yy*(1-along*ct/dist))/divisor)
 }else{
 const dz=g.pos[2]-z/2,divisor=st+yy*ct/dist;if(Math.abs(divisor)<1e-5)return;
 const y=(yy*(1-dz*st/dist)+dz*ct)/divisor,x=xx*(1-(y*ct+dz*st)/dist);
 o.pos[0]=clip(0,a/2+cs*x+sn*y);o.pos[1]=clip(1,b/2-sn*x+cs*y)
 }
 }else if(m==='height'||e.shiftKey)o.pos[2]=clip(2,g.pos[2]-dy/k/ct);
 else if(m==='rotate'&&o.size)o.yaw=Math.max(-360,Math.min(360,Math.round(g.yaw+dx)));
 else if(m==='scale'&&o.size)o.size=g.size.map(x=>Math.max(.001,+(x*Math.exp(dx/160)).toFixed(3)));
 else{o.pos[0]=clip(0,g.pos[0]+(cs*dx+sn*dy/st)/k);o.pos[1]=clip(1,g.pos[1]+(-sn*dx+cs*dy/st)/k)}
 if(o.size)RoomScene.fit({...o,acoustic:{mode:'screen'}},s.room.size);editor();update()
 };
 c.onpointerup=c.onpointercancel=c.onlostpointercapture=()=>{grab3=null};
 $('sample3').onclick=sampleSpace;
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
