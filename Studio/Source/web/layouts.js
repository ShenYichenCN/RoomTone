'use strict';
const Layouts=(()=>{
 const categories=['住宅','制作与监听','教学与办公','演出与公共空间']
 const focus=[
 '沙发区与靠窗副座，比较软装影响','床头双点与床侧单声源','书桌近场与背墙书架','内倾双声道，对称侧墙处理','前置三声道、两只环绕与低音炮',
 '录音区与控制位，以透射屏近似观察窗','近场三角摆位与顶棚吸声','主、副监听位及后墙扩散','两名播音员与对坐工位',
 '两排工位和中隔断','长桌、两端发言与四个听点','讲台与前中后三排听点',
 '主扩与后场补声，三排覆盖','礼台、幕布与双侧观众席','舞台三声部与两侧听区','台口分区、侧翼与乐池前排',
 '中轴讲坛、长椅与两列柱子','分声部占位与侧墙处理']
 for(const item of ExtraSpaces.list)focus.push(item.focus)
 const cat=i=>ExtraSpaces.list[i-ExtraSpaces.base]?.category||categories[i<3?0:(i<9||i===17)?1:i<12?2:3]
 function sceneAt(i,finish='full'){
  const id='suite'+i,scene=presetScene(id),meta=pristine(studioRooms[i][0])
  build(id,scene,meta,finish)
  return {scene,meta}
 }
 function build(id,scene,meta,finish='full'){
  const i=Number(id.slice(5)),label=studioRooms[i][0],[w,d,h]=scene.room.size
  if(finish==='legacy'){
   furnish(id,scene,meta)
   rooms[id][2].forEach((v,j)=>meta.names['S'+(j+1)]=v[0]);return
  }
  Surfaces.apply(scene,i)
  const device=structuredClone(scene.receivers[0].device)
  device.origin=Coupling.about;device.yaw=0
  meta.rigs={};meta.template={id,finish}
  scene.receivers=[];scene.sources=[]
  const fixed=x=>+x.toFixed(5)
  const add=(kind,x,y,size,z,yaw=0,role)=>{
   const dims=size||RoomScene.library[kind][1]
   const p=Coupling.part(kind,'V'+(meta.furniture.length+1),[x*w,y*d,z??dims[2]/2],dims,yaw,role)
   RoomScene.fit(p,[w,d,h]);meta.furniture.push(p);return p
  }
  const point=(x,y,z=1.2)=>scene.receivers.push({id:'R'+(scene.receivers.length+1),pos:[fixed(x*w),fixed(y*d),z],device:structuredClone(device)})
  const source=(x,y,z,title,kind='speaker',yaw=180,pitch=0)=>{
   const key='S'+(scene.sources.length+1)
   const src=Coupling.emit(kind,key,[x*w,y*d,z],yaw,pitch)
   if(kind==='voice'){src.device.pattern='cardioid';src.device.origin=Coupling.about+' · 语音指向近似'}
   if(kind==='instrument')src.device.pattern='omni'
   scene.sources.push(src);meta.rigs[key]=kind;meta.names[key]=title
  }
  const pair=(x=.27,y=.19,z=1.18,kind='monitor',toe=18,pitch=0)=>{
   source(x,y,z,'左声道',kind,180-toe,pitch);source(1-x,y,z,'右声道',kind,180+toe,pitch)
  }
  const row=(y,count,spread=.7,center=.5)=>{
   for(let j=0;j<count;j++)add('chair',center+spread*((j+.5)/count-.5),y)
  }
  const curtain=(x,width,z=h*.8)=>add('curtain',x,.986,[width,.08,z],h-z/2-.05)
  const sides=(y=.42)=>{for(const x of [.014,.986])add('finish',x,y,[.08,Math.min(d*.34,2.6),1.5],1.3).binding.alpha=[.23,.7,.83]}
  const rug=(y=.48)=>add('rug',.5,y,[w*.51,d*.28,.02])
  const desk=(x,y)=>add('table',x,y,[1.5,.68,.74])
  const stage=(width=.7,depth=.2)=>add('stage',.5,.04+depth/2,[w*width,d*depth,.62])
  const seats=(rows,n)=>{
   for(let k=0;k<rows;k++){
    const y=.35+k*(.5/(rows-1))
    row(y,n,.34,.27);row(y,n,.34,.73)
   }
   for(const y of [.38,.6,.84])for(const x of [.27,.73])point(x,y)
  }
  switch(i){
   case 0:
    pair(.22,.12,1,'speaker');point(.5,.73);point(.78,.59)
    add('sofa',.5,.74,[2.65,.95,.88]);add('chair',.82,.58,null,null,32);rug();curtain(.54,3.1)
    add('cabinet',.5,.07,[1.9,.45,.52]);add('plant',.09,.87);break
   case 1:
    source(.19,.49,.96,'床侧音箱','speaker',125);point(.43,.79,.87);point(.64,.79,.87)
    add('bed',.54,.73,[1.85,2.1,.56]);add('cabinet',.91,.47,[.59,1.9,2.25]);curtain(.31,1.6)
    add('lamp',.21,.85);add('rug',.45,.33);break
   case 2:
    pair(.37,.18,1.08);point(.5,.42);desk(.5,.23);add('chair',.5,.42)
    add('shelf',.5,.95,[2.95,.3,2]);add('plant',.89,.77);add('lamp',.16,.32);break
   case 3:
    pair(.24,.22,1.16,'speaker',24);point(.5,.61);point(.36,.61);point(.64,.61)
    add('sofa',.5,.62,[2.4,.9,.88]);add('amp',.5,.12);add('rack',.14,.85);rug(.37);sides(.38)
    add('diffuser',.5,.979,[2.4,.15,1.65],1.4);break
   case 4:
    pair(.22,.11,1.32,'speaker',16);source(.5,.1,1,'中置');source(.11,.82,1.65,'左环绕','speaker',51)
    source(.89,.82,1.65,'右环绕','speaker',-51);source(.12,.1,.36,'低音炮','sub')
    for(const y of [.49,.73]){row(y,4,.62);point(.42,y);point(.58,y)}
    add('decor',.5,.036,[4.4,.08,2.1],1.75);curtain(.5,5);sides(.51);rug(.26);break
   case 5:
    source(.48,.2,1.55,'人声','voice');source(.71,.29,1.04,'乐器','instrument')
    point(.48,.25,1.55);point(.5,.79);add('wall',.5,.55,[6.7,.12,2.75]).binding.tl=[7,14,21]
    desk(.5,.68);add('chair',.5,.79);add('rack',.19,.72);add('sofa',.73,.91);sides(.27)
    add('ceiling',.5,.3,[3,2.4,.12],h-.11);add('rug',.5,.29);break
   case 6:
    pair(.31,.27,1.22,'monitor',30);point(.5,.54);point(.5,.82)
    add('table',.5,.3,[2.4,.84,.78]);add('chair',.5,.54);add('sofa',.5,.84);add('rack',.84,.37)
    add('ceiling',.5,.44,[2.8,1.8,.12],h-.11);sides(.37);break
   case 7:
    pair(.23,.2,1.22,'monitor',23);point(.5,.58);point(.5,.75)
    add('chair',.5,.58);add('sofa',.5,.76);rug(.37);sides()
    for(const x of [.25,.5,.75])add('diffuser',x,.98,[1.3,.21,1.6],1.45)
    break
   case 8:
    source(.32,.5,1.22,'主持','voice',90);source(.68,.5,1.22,'嘉宾','voice',-90)
    point(.4,.5,1.18);point(.6,.5,1.18)
    add('table',.5,.5,[1.15,1.9,.75]);add('chair',.29,.5,null,null,90);add('chair',.71,.5,null,null,-90)
    add('ceiling',.5,.5,[2.3,2.35,.12],h-.09);add('rack',.16,.82);sides();curtain(.5,3.5);break
   case 9:
    source(.29,.23,1.24,'开放工位','voice',145);add('wall',.5,.5,[.1,5.8,1.62]).binding.tl=[2,6,9]
    for(const x of [.29,.71])for(const y of [.18,.45,.72]){desk(x,y);add('chair',x,y+.09);point(x,y+.09)}
    add('shelf',.5,.97,[4,.35,1.8]);add('plant',.92,.09);break
   case 10:
    source(.5,.17,1.28,'主持位','voice');source(.5,.83,1.28,'对席','voice',0)
    add('table',.5,.5,[2.4,6.4,.76]);add('chair',.5,.17);add('chair',.5,.83,null,null,180)
    for(const x of [.28,.72])for(const y of [.29,.43,.57,.71]){add('chair',x,y,null,null,x<.5?90:270);if(y===.29||y===.71)point(x,y)}
    add('ceiling',.5,.5,[2.9,7,.12],h-.15);curtain(.5,5.1);break
   case 11:
    source(.5,.13,1.6,'教师','voice');desk(.48,.18);add('decor',.5,.02,[4.2,.1,1.4],1.52)
    for(const y of [.34,.55,.76])for(const x of [.22,.5,.78]){desk(x,y);add('chair',x,y+.081);point(x,y+.081)}
    add('cabinet',.94,.55,[.55,2.8,1.6]);break
   case 12:
    stage();pair(.21,.21,3.3,'speaker',12,-14);source(.5,.66,4.15,'后场补声','speaker',180,-34)
    seats(5,4);add('table',.5,.14,[2,.9,.91],1.075);curtain(.5,9);break
   case 13:
    stage(.84,.21);pair(.15,.22,4,'speaker',16,-14);seats(6,5)
    for(const x of [.08,.92])add('curtain',x,.14,[.15,4.4,5.6],3.5)
    add('ceiling',.5,.45,[11,7,.2],h-.4);break
   case 14:
    stage(.76,.23);for(const x of [.31,.5,.69])source(x,.15,1.84,['弦乐','木管','铜管'][[.31,.5,.69].indexOf(x)],'instrument')
    seats(6,6);for(const x of [.015,.985])for(const y of [.37,.62,.87])add('diffuser',x,y,[.25,5,3],2.4)
    break
   case 15:
    stage(.69,.24);source(.5,.205,2.14,'台口人声','voice');pair(.16,.19,4.5,'speaker',16,-16)
    for(const x of [.105,.895])add('wall',x,.14,[.22,5,6.2]);seats(5,6);point(.5,.31,1.15)
    add('curtain',.5,.02,[14,.16,6.8],4.1);break
   case 16:
    source(.5,.13,2,'讲坛','voice');stage(.42,.13)
    for(const x of [.28,.72]){
     for(let k=0;k<9;k++)add('sofa',x,.29+.069*k,[4.65,.65,.88]).name='长椅'
     for(const y of [.29,.56,.83]){point(x,y);add('pillar',x<.5?.093:.907,y,[.72,.72,13.5])}
    }
    add('rug',.5,.57,[1.8,21,.02]);break
   case 17:
    for(const [x,y,title] of [[.22,.28,'节奏'],[.51,.19,'人声'],[.78,.31,'键盘']])source(x,y,1.4,title,'instrument')
    for(const x of [.24,.5,.76]){point(x,.66);add('chair',x,.67);add('amp',x,.23)}
    add('rug',.5,.418,[5,3.2,.03]);curtain(.5,6);sides(.56);break
   default:
    if(!ExtraSpaces.list[i-ExtraSpaces.base])throw Error('未知模板')
    ExtraSpaces.furnish(i,{w,d,h,add,point,source})
  }
  scene.grid.fixed=scene.receivers[0].pos[2]
  if(finish==='bare')meta.furniture=[]
  if(finish==='visual')for(const p of meta.furniture)p.binding.role='visual'
  meta.notes.push(label+' · '+focus[i]+'。模拟参考，声级未标定。')
 }
 return {cat,focus,sceneAt,build}
})()
