'use strict';
const db=p=>p>0?10*Math.log10(p):-Infinity,fmt=p=>p>0?db(p).toFixed(2):'−∞';
let low=-42,high=6,visiblePaths=[],projection;
function selectPath(){
 projection=visiblePaths[+$('path').value];
 const p=projection;
 $('pathNote').textContent=p?p.geometric_m.toFixed(2)+' m · '+p.delay_ms.toFixed(2)+' ms · '+p.hits+' 次穿屏'+(p.bounces?' · '+p.bounces.map(b=>b.patch||b.material).join(' → '):''):''
}
function readings(){
 $('revision').textContent='r'+revision+(out?' · 已计算':' · 待计算');
 $('revision').setAttribute('aria-busy',!out);
 $('velocity').textContent=out?out.derived.speed_m_s.toFixed(2)+' m/s':'—';
 $('loss').textContent=out?out.derived.air_db_m[band].toFixed(5)+' dB/m':'—';
 $('when').textContent=out?new Date(out.generated_unix_ms).toLocaleTimeString('zh-CN',{hour12:false}):'—';
 $('path').disabled=!out;
 if(!out){visiblePaths=[];$('path').replaceChildren();selectPath()}

 window.refreshInterpretation?.();const el=$('results');el.replaceChildren();
 if(!out){subhead('results','计算后可查看三频带读数、距离与传播时间。');return}
 const i=$('rx').selectedIndex,r=out.receivers[i],powers=r[mode()];
 const paths=out.pairs.filter(p=>p.receiver===$('rx').value);
 const chosen=paths.find(x=>x.source===sourceId)||paths[0],v=chosen.direct;sourceId=chosen.source;
 visiblePaths=[v,...chosen.early];
 const prior=Number($('path').value)||0;
 opts($('path'),visiblePaths.map((_,idx)=>idx),prior<visiblePaths.length?prior:0,i=>i?visiblePaths[i].bounces.map(b=>names[b.face]).join(' → '):'直达路径');
 selectPath();
 const meter=freq.map((t,i)=>'<div class="meter '+(i===band?'active':'')+'"><span>'+t+'</span><i><u style="width:'+Math.max(0,Math.min(100,(db(powers[i])+42)/48*100))+'%"></u></i><strong>'+fmt(powers[i])+'</strong></div>').join('');
 const rows=[['直达声',fmt(r.direct[band])+' dB'],['合并反射',fmt(r.early[band])+' dB'],['合计',fmt(r.total[band])+' dB']];
 const pathRows=[['该源贡献 · 当前模式',fmt(chosen.contribution[mode()][band])+' dB'],['几何距离',v.geometric_m.toFixed(3)+' m'],['传播时间',v.delay_ms.toFixed(3)+' ms'],['穿越隔断',v.hits+' 次'],['隔断损失',v.loss_db[band].toFixed(1)+' dB'],['相对声压',v.pressure[band].toPrecision(5)]];
 const list=a=>'<div class="metrics">'+a.map(([l,x])=>'<div><span>'+l+'</span><b>'+x+'</b></div>').join('')+'</div>';
 el.innerHTML='<div class="read"><div>'+freq[band]+' · '+$('mode').selectedOptions[0].textContent+'</div><strong>'+fmt(powers[band])+'</strong><b>dB</b>'+meter+'</div><h3>全部声源</h3>'+list(rows)+'<div class="advanced"><div class="pair"><b>分源与直达路径</b><select id="source" aria-label="路径声源"></select></div>'+list(pathRows)+'</div>';
 opts($('source'),paths.map(x=>x.source),chosen.source);$('source').onchange=()=>{sourceId=$('source').value;readings();draw();refreshAnalysis()}
}
function paint(tile){
 const c=tile.getContext('2d'),n=tile.width,pic=c.createImageData(n,n),data=pic.data;
 const palette=[[40,55,120],[27,124,164],[38,180,151],[240,202,97],[255,105,70]],layer=mode();
 const grid=gridRows();for(let i=0;i<grid.length;i++){
  const p=grid[i],j=i*4;data[j+3]=255;
  if(!p){data[j]=221;data[j+1]=228;data[j+2]=230;continue}
  const x=Math.min(3.99999,Math.max(0,(db(p[layer][band])-low)*4/(high-low))),a=Math.floor(x);
  for(let b=0;b<3;b++)data[j+b]=Math.round(palette[a][b]+(palette[a+1][b]-palette[a][b])*(x-a))
 }
 c.putImageData(pic,0,0);return new Uint32Array(data.buffer)
}
let bitmap=null,prev;
function draw(){drawMap();showRegion();if(geometry&&$('space').hidden&&window.EditSpacePlan)EditSpace.axisHandles(ctx,p=>[geometry.X(p),geometry.Y(p)],[geometry.u,geometry.v]);spaceDraw()}
function drawMap(){
 if(!s)return;
 if(!out)bitmap=null;
 const w=map.clientWidth,h=map.clientHeight,dpr=window.devicePixelRatio||1;
 map.width=w*dpr;map.height=h*dpr;ctx.scale(dpr,dpr);
 const [u,v,z]=axes[s.grid.plane],width=s.room.size[u],height=s.room.size[v];
 if(!(width>=1&&width<=60&&height>=1&&height<=60)){geometry=null;return}
 const k=planeZoom*Math.min((w-64)/width,(h-52)/height),x=(w-width*k)/2+8,y=(h-height*k)/2;
 const X=p=>x+k*p[u],Y=p=>y+k*(v===2?height-p[v]:p[v]);
 geometry={x,y,k,u,v,z,width,height,X,Y};
 ctx.fillStyle='#e3ecef';ctx.fillRect(x,y,k*width,k*height);
 if(out){
 const n=s.grid.n,tag=String(out.generated_unix_ms)+'/'+band+'/'+mode()+'/'+n+'/'+low+'/'+high;
 if(prev!==tag||bitmap?.output!==out){
 const tile=document.createElement('canvas');tile.width=tile.height=n;const pixels=paint(tile);bitmap={tile,pixels,output:out};prev=tag
 }
 ctx.save();ctx.beginPath();ctx.rect(x,y,k*width,k*height);ctx.clip();
 if(v===2){ctx.translate(0,2*y+k*height);ctx.scale(1,-1)}
 const dx=(width-.3)/(n-1),dy=(height-.3)/(n-1);
 ctx.globalAlpha=+$('opacity2').value;ctx.imageSmoothingEnabled=false;ctx.drawImage(bitmap.tile,x+(.15-dx/2)*k,y+(.15-dy/2)*k,dx*n*k,dy*n*k);ctx.restore()
 }
 ctx.font='12px Segoe UI';ctx.strokeStyle='#173545';ctx.lineWidth=2;ctx.strokeRect(x,y,k*width,k*height);
 ctx.lineWidth=.65;ctx.fillStyle='#405967';
 for(let a=0;a<2;a++){
 const len=a?height:width,step=Math.max(1,Math.ceil(33/k));
 for(let t=0;t<=len;t+=step){
 let xx=x+t*k,yy=y+(v===2?height-t:t)*k;
 ctx.beginPath();ctx.strokeStyle=out?'#ffffff42':'#8caaae80';
 if(!a){ctx.moveTo(xx,y);ctx.lineTo(xx,y+height*k);ctx.textAlign='center';ctx.fillText(t,xx,y-7)}
 else{ctx.moveTo(x,yy);ctx.lineTo(x+width*k,yy);ctx.textAlign='right';ctx.fillText(t,x-7,yy+4)}
 ctx.stroke()
 }}
 ctx.textAlign='center';ctx.fillText(abc[u]+' / m',x+k*width/2,y+k*height+19);
 ctx.save();ctx.translate(x-26,y+k*height/2);ctx.rotate(-Math.PI/2);ctx.fillText(abc[v]+' / m',0,0);ctx.restore();
 ctx.save();ctx.beginPath();ctx.rect(x,y,width*k,height*k);ctx.clip();
 window.EditSpacePlan?.();SurfaceEdit.draw();
 if(v!==2)for(const b of s.screens){
 if(Math.abs(b.pos[2]-s.grid.fixed)>b.size[2]/2)continue;
 ctx.save();ctx.translate(X(b.pos),Y(b.pos));ctx.rotate(b.yaw*Math.PI/180);
 const bw=Math.max(4,Math.abs(k*b.size[0])),bh=k*b.size[1];
 ctx.fillStyle='#152d3b';ctx.strokeStyle=selection===b.id?'#ffca55':'#feffff';ctx.lineWidth=1.7;
 ctx.fillRect(-bw/2,-bh/2,bw,bh);ctx.strokeRect(-bw/2,-bh/2,bw,bh);
 ctx.restore()
 }
 const a=s.sources.find(a=>a.id===sourceId)||s.sources[0],r=s.receivers[$('rx').selectedIndex];
 if(r&&$('pathsOn').checked){ctx.strokeStyle='#142b38';ctx.lineWidth=1.6;ctx.setLineDash([5,5]);ctx.beginPath();ctx.moveTo(X(a.pos),Y(a.pos));for(const node of projection?.bounces||[])ctx.lineTo(X(node.point),Y(node.point));
 ctx.lineTo(X(r.pos),Y(r.pos));ctx.stroke();ctx.setLineDash([]);
 for(const node of projection?.bounces||[]){ctx.fillStyle='#f8c457';ctx.beginPath();ctx.arc(X(node.point),Y(node.point),4,0,Math.PI*2);ctx.fill();ctx.stroke()}}
 ctx.restore();
 for(const item of [...s.sources,...s.receivers]){
 const source=s.sources.includes(item),dense=!source&&s.receivers.length>60&&selection!==item.id&&item!==r;
 ctx.save();ctx.translate(X(item.pos),Y(item.pos));ctx.lineWidth=dense?1:2;ctx.strokeStyle='#fff';ctx.fillStyle=source?(docState.muted.includes(item.id)?'#6b7a81':'#9a361f'):'#0b3249';
 ctx.beginPath();if(source){ctx.moveTo(-10,0);ctx.lineTo(0,-10);ctx.lineTo(10,0);ctx.lineTo(0,10);ctx.closePath()}else ctx.arc(0,0,dense?2.2:8,0,2*Math.PI);
 ctx.fill();ctx.stroke();
 if(!source&&!dense){ctx.beginPath();ctx.arc(0,0,3,0,2*Math.PI);ctx.fillStyle='white';ctx.fill()}
 if(selection===item.id){ctx.beginPath();ctx.arc(0,0,14,0,2*Math.PI);ctx.stroke()}
 if(!$('labels3').checked||(!source&&s.receivers.length>60&&item.id!==selection&&item!==r)){ctx.restore();continue}
 ctx.font='bold 12px Segoe UI';ctx.lineWidth=3;ctx.strokeStyle='#163347';ctx.strokeText(item.id,0,-18);ctx.fillStyle='#fff';ctx.fillText(item.id,0,-18);ctx.restore()
 }
}
function bindMap(){
map.onpointerdown=e=>{
 if(out&&geometry&&$('region').getAttribute('aria-pressed')==='true'){markRegion(e);return}
 if(!geometry)return;
 EditSpace.start(e,EditSpace.hit2(e),false)
};
map.onpointerup=map.onpointercancel=map.onlostpointercapture=e=>{EditSpace.end(e.type==='pointercancel');marking=false};
map.onpointermove=e=>{
 if(marking){markRegion(e);return}
 if(!geometry)return;
 const {x,y,k,width,height,v}=geometry,px=(e.offsetX-x)/k,py=v===2?height-(e.offsetY-y)/k:(e.offsetY-y)/k;
 if(drag){EditSpace.move(e);return}
 if(out&&px>=0&&px<=width&&py>=0&&py<=height){
 const n=s.grid.n,ix=(p,l)=>Math.max(0,Math.min(n-1,Math.round((p-.15)/(l-.3)*(n-1))));
 const col=ix(px,width),row=ix(py,height),p=gridRows()[row*n+col];
 probePosition=null;if(p){probePosition=[];const [u,v,z]=axes[s.grid.plane];probePosition[u]=.15+col/(n-1)*(width-.3);probePosition[v]=.15+row/(n-1)*(height-.3);probePosition[z]=s.grid.fixed}
 $('cursor').textContent=(.15+col/(n-1)*(width-.3)).toFixed(2)+', '+(.15+row/(n-1)*(height-.3)).toFixed(2)+' m　'+(p?fmt(p[mode()][band])+' dB':'隔断内')
 }
};
map.onpointerleave=()=>{$('cursor').textContent=s.grid.plane.toUpperCase()+' 平面可拖动标记'};
}

