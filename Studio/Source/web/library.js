'use strict';
const studioRooms=[
 ['客厅',6,5,2.8,'sofa','rug',3],['卧室',4,5,2.7,'bed','cabinet',4],['书房',4,4,2.8,'table','shelf',3],
 ['Hi-Fi 听音室',5,7,3,'sofa','amp',4],['家庭影院',6,9,3,'sofa','sub',5],['录音棚',7,9,4,'rack','monitor',6],
 ['混音室',5,6,3,'table','monitor',5],['音乐监听室',6,8,3.3,'chair','rack',4],['广播室',4,5,3,'chair','table',6],
 ['办公室',8,10,3,'table','cabinet',3],['会议室',8,12,3.6,'table','chair',4],['教室',9,10,3.6,'table','shelf',3],
 ['报告厅',14,20,6,'stage','chair',4],['礼堂',18,25,8,'stage','curtain',3],['音乐厅',22,32,12,'stage','chair',2],
 ['剧院',20,24,10,'stage','curtain',4],['教堂',16,30,14,'stage','pillar',1],['排练室',8,12,4,'monitor','amp',5]
]
if(studioRooms.length!==ExtraSpaces.base)throw Error('内置模板编号冲突')
for(const spec of ExtraSpaces.list)studioRooms.push([spec.name,...spec.size,...spec.legacy])
const extraParts={
 wall:['墙体',3,.16,2.5],pillar:['柱子',.4,.4,2.5],stairs:['楼梯包络',1,2,1.4],ceiling:['吊顶',2,2,.1],
 sofa:['沙发',2,.85,.82],bed:['床',1.6,2,.52],cabinet:['储物柜',1,.5,1.6],shelf:['书架',1,.32,2],
 floor:['地板',2,2,.03],finish:['墙面饰材',1,.04,1],rug:['地毯',2,1.4,.02],curtain:['窗帘',2,.08,2.2],decor:['装饰板',1,.05,.7],
 diffuser:['扩散板外形',.6,.15,1.2],speaker:['音箱',.32,.4,.95],sub:['低音炮',.5,.52,.5],amp:['功放',.45,.38,.15],
 monitor:['监听音箱',.25,.28,.42],lamp:['落地灯',.3,.3,1.5],art:['摆件',.25,.25,.4],plant:['绿植',.45,.45,1.2]
}
for(const [id,[name,...size]] of Object.entries(extraParts))RoomScene.library[id]=[name,size,'visual','#698591']
RoomScene.library.isolation=['隔音结构',[2,.15,2.2],'screen','#786658',[8,16,24]]
Collection.register()
studioRooms.forEach(([name,x,y,z,a,b,k],i)=>{
 const id='suite'+i
 rooms[id]=[[x,y,z],[x/2,y*.68,1.2],[['左声源',x*.3,y*.2,1.3],['右声源',x*.7,y*.2,1.3]],[k,k,Math.max(1,k-1),k,2,Math.min(8,k+1)]]
 document.getElementById('preset').add(new Option(name+' · 模拟',id))
})
function furnish(id,scene,meta){
 const spec=studioRooms[+id.slice(5)]
 if(!id.startsWith('suite')||!spec)return
 const [name,x,y,z,a,b]=spec
 for(const o of [...scene.sources,...scene.receivers])o.pos=o.pos.map(v=>+v.toFixed(6))
 meta.furniture=[a,b,'plant','speaker','speaker'].map((kind,i)=>{
  const obj=RoomScene.add({objects:[]},kind,scene.room.size)
  const [u,v]=[[.5,a==='stage'?.15:.7],[.5,.39],[.1,.9],[.3,.2],[.7,.2]][i]
  obj.id='V'+(i+1);obj.pos=[u*x,v*y,obj.size[2]/2]
  if(+id.slice(5)>=ExtraSpaces.base)RoomScene.fit(obj,scene.room.size)
  return obj
 })
 meta.notes.push(name+' · Studio 1.0.5 模拟参考，家具仅作视觉布置。声源和房间表面参与计算。')
 scene.sources.forEach(o=>o.device.origin='Studio 1.0.5 · 模拟全向源，未校准')
}

