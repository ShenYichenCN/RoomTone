'use strict'
// Coordinates and dimensions in metres. B uses height above the floor at its base,
// S and P use the acoustic centre. Every part remains separately editable.
const ExtraSpaces=(()=>{
 const list=[],base=18
 const add=(name,size,category,focus,surfaces,legacy,arrange)=>{
  const finishes=surfaces.split(' ')
  if(finishes.length!==6)throw Error('模板缺少表面 '+name)
  list.push({name,size,category,focus,finishes,legacy,arrange})
 }
 function furnish(index,helpers){
  const {w,d,h,add,point,source}=helpers
  const dims=k=>RoomScene.library[k][1]
  const B=(kind,x,y,yaw=0,z=0,size=dims(kind),role)=>add(kind,x/w,y/d,size,z+size[2]/2,yaw,role)
  const C=(k,x,y,yaw=0,size=dims(k),drop=0)=>B(k,x,y,yaw,h-size[2]-drop,size)
  const W=(k,side,u,center=1.49,size=dims(k))=>{
   const [x,y,angle]={left:[size[1]/2,u,90],right:[w-size[1]/2,u,270],front:[u,size[1]/2,180],rear:[u,d-size[1]/2,0]}[side]
   return B(k,x,y,angle,center-size[2]/2,size)
  }
  const S=(k,x,y,z,name,angle=180,pitch=Collection.entries.get(k)?.emitter?.[3]||0)=>source(x/w,y/d,z,name,k,angle,pitch)
  const A=(k,x,y,z,toe=18,pitch,tag='主')=>{
   S(k,x,y,z,tag+'左',180-toe,pitch);S(k,w-x,y,z,tag+'右',180+toe,pitch)
  }
  const P=(x,y,z=1.2)=>point(x/w,y/d,z)
  const dual=(k,x,y,a=0,z=0,size)=>{B(k,x,y,a,z,size);B(k,w-x,y,(360-a)%360,z,size)}
  const seats=(kind,x,y,count,gap=.85,z=0,angle=0)=>{
   for(let j=0;j<count;j++)B(kind,x+(j-(count-1)/2)*gap,y,angle,z)
  }
  const near=(k,x,y,toe=22,height=.92)=>{
   dual('stand',x,y,180-toe,0,[.48,.46,height])
   A(k,x,y,height+dims(k)[2]/2,toe)
  }
  const hanging=(x,y,name)=>S('pendant',x,y,h-.23,name,0,-90)
  const vocal=(x,y,z,name,angle=180)=>S('voice',x,y,z,name,angle)
  const play=(x,y,z,name)=>S('instrument',x,y,z,name)
  list[index-base].arrange({w,d,h,B,C,W,S,A,P,dual,seats,near,hanging,vocal,play})
 }
 add('黑胶鉴赏室',[6.4,7.4,3.25],'住宅','木号角与黑胶系统，月牙沙发三处听位',
  'timber timber slat felt wood gypsum',['crescent','vinylCab',4],
  ({B,C,W,A,P,dual})=>{
   B('vinylCab',3.2,.67,180)
   B('turntable',3.71,.67,180,.67);B('tubeAmp',3.15,.67,180,.67);B('reel',2.63,.67,180,.67)
   A('horn',1.49,1.52,.6,25)
   B('crescent',3.2,5.01);B('islandRug',3.2,3.24,0,0,[3.21,1.92,.024])
   B('kidney',3.13,3.57,8,.024);B('headphones',3.35,3.59,8,.404)
   for(const x of [3.2,2.37,4.03])P(x,4.91,1.12)
   B('palm',.77,6.55);B('arcLamp',5.35,6.08);B('archCab',5.17,.43,180)
   dual('corner',.32,.31,0);C('halo',3.15,3.69);W('scatter','rear',3.2,1.41,[2.6,.27,1.48])
   for(const side of ['left','right'])W('wavePanel',side,3.22)
  })
 add('弧幕家庭影厅',[6.8,9.5,3.7],'住宅','前方弧幕、两级观众席与环绕声，后排抬高 32 厘米',
  'felt felt curtain wool carpet tile',['cinemaSeat','projection',6],
  ({B,C,W,S,A,P,seats,dual})=>{
   W('projection','front',3.4,1.96,[4.1,.65,2.15])
   A('planar',.82,1.08,.855,13)
   B('cabinet',3.4,.83,180,0,[1.62,.43,.5])
   S('soundbar',3.4,.87,.555,'中置回音壁')
   S('dualSub',2.04,1.14,.305,'前低频')
   dual('stand',.83,7.73,35,0,[.48,.46,1.21])
   S('bookspeaker',.83,7.73,1.485,'左环绕',35);S('bookspeaker',5.97,7.73,1.485,'右环绕',325)
   B('stage',3.4,6.98,0,0,[4.21,2.14,.32])
   for(const [y,z] of [[4.43,0],[6.84,.32]]){
    seats('cinemaSeat',3.4,y,4,.85,z)
    for(const x of [2.975,3.825])P(x,y,1.21+z)
   }
   C('projector',3.4,8.38,0,undefined,.16);C('fins',3.4,3.65)
   for(const side of ['left','right'])for(const y of [3.12,5.85])W('wavePanel',side,y)
   W('curtain','rear',3.4,1.66,[5.6,.12,3.18])
  })
 add('挑高起居室',[8.2,7.5,4.9],'住宅','旋转楼梯、转角沙发与独立吊椅区',
  'glass gypsum plaster timber wood gypsum',['sectional','nest',3],
  ({B,C,W,S,P})=>{
   B('helix',6.89,1.44,20,0,[2.16,2.16,3.88])
   B('vinylCab',3.33,.63,180,0,[2.42,.54,.67])
   B('curvedTV',3.33,.55,180,.67,[1.76,.28,.96])
   S('soundbar',3.33,.804,.725,'屏前回音壁')
   B('sectional',3.4,4.99);B('islandRug',3.36,3.02,0,0,[2.91,1.82,.024])
   B('nest',3.06,3.35,0,.024);B('swing',6.75,5.73,310)
   B('rocker',.83,3.29,45);B('arcLamp',1.01,5.96,12);B('palm',.73,.82)
   W('mirror','rear',2.71,1.82);W('curtain','left',3.74,2.62,[4.87,.1,4.22])
   C('mobile',3.32,3.36,12,[2.46,1.12,2.08]);C('vine',7.47,4.43)
   P(3.04,5.27,1.1);P(4.51,4.73,1.01);P(6.74,5.72,1.27)
  })
 add('双人播客间',[5.2,4.8,3.1],'制作与监听','面对面双话筒，独立近讲声源与收音点',
  'felt timber wool slat carpet tile',['tulip','taskChair',6],
  ({B,C,W,P,vocal})=>{
   B('tulip',2.63,2.4,0,0,[1.83,1.83,.76])
   B('boomMic',2.13,2.18,0,.76);B('boomMic',3.13,2.62,180,.76)
   B('interface',2.64,2.38,90,.76);B('headphones',2.62,1.83,20,.76)
   B('laptop',2.39,2.89,82,.76)
   B('taskChair',1.27,2.4,90);B('taskChair',3.99,2.4,270)
   vocal(1.42,2.4,1.28,'主持',90);vocal(3.83,2.4,1.25,'嘉宾',270)
   P(1.77,2.21,1.24);P(3.49,2.58,1.21)
   C('petal',2.63,2.4);W('wavePanel','front',2.6);W('scatter','rear',2.6)
   B('rack',.58,.54);B('tripod',4.63,.62);B('cactus',.54,4.2);B('camera',4.5,4.12,332)
  })
 add('直播摄影棚',[7.6,8.4,4.2],'制作与监听','折面屏、双机位与主辅灯，比较吊杆和近讲收音',
  'plaster felt curtain wool wood tile',['counter','camera',5],
  ({B,C,W,P,vocal})=>{
   B('ledWall',3.8,.65,180)
   B('counter',3.8,2.85,180);B('laptop',3.95,3.24,0,1.1)
   B('barStool',3.74,1.71,180);B('shotgun',2.46,1.67,180)
   B('softbox',1.16,3.67,119);B('softbox',6.4,3.95,249)
   B('camera',3.71,5.9);B('camera',5.47,5.13,334)
   B('liveEdge',3.92,7.51)
   B('screenDesk',3.46,7.72,0,.76);B('interface',3.73,7.29,0,.76);B('mixConsole',4.63,7.43,0,.76,[.91,.63,.19])
   B('palm',6.72,1.31);B('spiralShelf',.96,1.25,180)
   C('truss',3.8,4.45,0,[5.8,.36,.34])
   for(const x of [2.3,3.8,5.3])B('fresnel',x,4.44,0,3.25)
   W('curtain','left',5.41,1.96,[3.6,.13,3.72])
   vocal(3.75,1.91,1.51,'主播');P(3.83,2.19,1.49);P(3.02,1.73,1.83);P(3.71,5.93,1.68)
  })
 add('母带工作室',[6,7.2,3.45],'制作与监听','双海螺监听、环抱录音桌与侧墙扩散体',
  'timber timber wool felt wood tile',['mixDesk','rack',5],
  ({B,C,W,P,near,dual})=>{
   near('conch',1.72,1.74,29,.91)
   B('mixDesk',3,2.75)
   B('mixConsole',3,2.76,0,.79,[1.02,.639,.22]);B('headphones',3.87,2.92,0,.79)
   B('interface',2.18,2.66,0,.79)
   B('taskChair',3,3.84);B('rack',.87,2.92,24);B('rack',5.13,2.92,336)
   B('sofa',3,5.84);B('tripod',4.91,5.79);B('palm',.79,6.36)
   dual('corner',.34,.34);W('scatter','rear',3,1.57,[2.7,.32,1.46])
   for(const side of ['left','right'])W('elliptic',side,3.46)
   C('fins',3,3.32);P(3,3.74);P(3,5.75,1.12)
  })
 add('DJ 练习间',[5.8,6.1,3.35],'制作与监听','双盘控制台、两侧唱机和独立低频声源',
  'felt timber slat wool wood tile',['liveEdge','vinylCab',5],
  ({B,C,W,P,near,S})=>{
   B('liveEdge',2.9,1.97,0,0,[2.57,.93,.96])
   B('djDeck',2.9,1.88,0,.96)
   for(const x of [2.11,3.69])B('turntable',x,1.89,0,.96)
   B('headphones',4.01,2.218,0,.96);B('laptop',2.91,2.27,0,.96)
   near('orb',1.04,1.45,32,1.24);S('dualSub',2.99,.59,.305,'地面低频')
   W('scatter','front',2.91,1.63);C('foldCloud',2.9,2.97)
   B('vinylCab',.46,3.85,90);B('vinylCab',5.34,3.85,270);B('crescent',2.9,5.11)
   W('wavePanel','rear',2.9,1.62,[2.65,.16,1.14])
   P(2.9,2.96,1.61);P(2.94,5.08,1.16)
  })
 add('三角钢琴室',[6.9,7.2,3.9],'演奏与排练','掀盖钢琴、立式话筒和听众位的距离对照',
  'timber glass slat plaster wood gypsum',['grand','chair',3],
  ({B,C,W,P,play})=>{
   B('grand',3.18,2.66,203);B('pouf',2.48,4.03,19,0,[.67,.456,.48])
   B('studioMic',4.83,2.75,215);B('musicStand',1.39,2.23,236)
   B('egg',4.4,5.69,338);B('rocker',1.9,5.82,22)
   B('palm',.77,.8);B('tripod',5.99,5.51);B('archCab',5.72,.44,180)
   W('curtain','right',3.46,2.12,[3.4,.09,3.3]);W('elliptic','rear',3.13,1.61)
   C('halo',3.15,2.67);play(3.19,2.65,1.04,'琴弦与音板等效点')
   P(4.83,2.72,1.64);P(4.41,5.65);P(1.9,5.82,1.08)
  })

 add('爵士俱乐部',[10.6,13.2,5.1],'演出与公共空间','扇形舞台、鼓组与萨克斯，桌席和吧台分别设听点',
  'timber felt plaster curtain wood slat',['fanStage','tulip',4],
  ({B,C,W,P,play,A,S})=>{
   B('fanStage',5.3,2.25,180,0,[7.72,3.64,.48])
   B('kit',5.18,1.79,183,.48);B('sax',6.63,3.16,169,.48)
   B('bassGuitar',3.27,2.27,204,.48);B('studioMic',4.73,3.15,179,.48)
   B('musicStand',6.98,2.31,7,.48);B('barStool',3.834,2.36,183,.48)
   B('movingHead',2.55,1.29,204,.48);B('movingHead',8.09,1.29,156,.48)
   A('columnPA',.901,3.23,1.02,15)
   S('wedge',5.53,3.71,.655,'舞台返听',0)
   play(5.17,1.79,1.28,'鼓组');play(6.68,3.17,1.36,'萨克斯')
   for(const x of [2.34,5.27,8.22])for(const y of [6.13,8.92]){
    B('tulip',x,y);B('vase',x,y,0,.74,[.174,.159,.268])
    B('chair',x-.97,y+.23,62);B('chair',x+.97,y+.23,298);B('chair',x,y+.92)
    if(y<7)P(x,y+.91)
   }
   B('counter',4.78,12.25);for(const x of [3.96,4.78,5.6])B('barStool',x,11.23,180)
   P(4.78,11.23,1.49);P(8.22,9.84)
   C('truss',5.3,4.28,0,[7,.36,.34])
   for(const x of [3.1,5.3,7.5])B('fresnel',x,4.28,0,4.15)
   for(const x of [2.34,5.27,8.22])C('lantern',x,7.46)
   W('curtain','front',5.3,2.34,[9.2,.12,4.36])
  })
 add('室内乐小厅',[9.2,12.4,5.8],'演奏与排练','竖琴、大提琴与钢琴三声部，前后排和轮椅位',
  'timber plaster slat timber wood plaster',['grand','harp',3],
  ({B,C,W,P,play,seats})=>{
   B('stage',4.6,2.4,0,0,[7.8,3.8,.43])
   B('grand',2.41,2.35,206,.43);B('harp',6.81,2.25,143,.43)
   B('cello',4.77,2.6,182,.43);B('chair',4.7,1.86,180,.43)
   for(const x of [4.12,5.61,6.94])B('musicStand',x,3.34,0,.43)
   play(2.41,2.35,1.45,'钢琴');play(6.81,2.25,1.53,'竖琴');play(4.77,2.6,1.16,'大提琴')
   for(const y of [5.93,7.46,8.99,10.52]){
    seats('chair',2.59,y,4,.74)
    if(y===5.93){seats('chair',6.16,y,3,.74);B('wheelchair',7.98,y)}
    else seats('chair',6.61,y,4,.74)
   }
   for(const x of [2.59,6.61])for(const y of [5.93,10.52])P(x,y)
   P(7.98,5.93,1.16)
   for(const side of ['left','right'])for(const y of [3.37,7.89])W('elliptic',side,y,2.23,[2.51,.33,2.11])
   C('foldCloud',4.6,3.08,0,[5.22,3.17,.68]);W('scatter','rear',4.6,2.04,[4.21,.33,2.22])
  })
 add('黑匣子剧场',[12.4,16.6,7.2],'演出与公共空间','双线阵、灯光桁架与折面屏，比较走道两侧覆盖',
  'felt felt wool curtain wood tile',['stage','cinemaSeat',5],
  ({B,C,W,A,P,seats,dual,vocal})=>{
   B('stage',6.2,3.29,0,0,[9.65,5.26,.78])
   B('ledWall',6.2,1.46,180,.78,[7.12,1.18,3.24])
   A('lineArray',1.51,5.85,4.63,12,-14)
   A('dualSub',2.09,6.39,.305,6,0,'低频')
   B('lectern',4.72,4.54,0,.78);B('studioMic',7.15,4.66,180,.78)
   vocal(4.72,4.05,2.36,'台上发言')
   for(const y of [3.26,6.93]){
    C('truss',6.2,y,0,[10.9,.43,.48],.32)
    for(const x of [2.21,4.89,7.51,10.19])B('fresnel',x,y,0,5.79)
   }
   dual('movingHead',2.07,4.87,194,.78)
   for(const y of [8.14,9.6,11.06,12.52,13.98]){
    seats('cinemaSeat',3.44,y,5,.835);seats('cinemaSeat',8.96,y,5,.835)
   }
   for(const y of [8.14,11.06,13.98])for(const x of [3.44,8.96])P(x,y)
   B('mixDesk',6.2,15.66);B('mixConsole',6.2,15.68,0,.79)
   for(const side of ['left','right'])W('curtain',side,3.33,3.17,[5.88,.156,5.72])
  })
 add('当代艺术展厅',[11.3,12.8,5.5],'展陈与商业','拱门分区、悬挂装置与四只下射扬声器',
  'glass plaster plaster gypsum stone gypsum',['knot','arch',2],
  ({B,C,W,P,hanging})=>{
   B('arch',5.65,6.62,0,0,[3.28,.42,3.43])
   B('slats',2.58,6.61,0,0,[2.64,.54,2.75]);B('slats',8.72,6.61,180,0,[2.64,.54,2.75])
   B('knot',5.72,3.03,28,0,[1.83,1.4,2.68])
   B('bench',5.62,5.19,180);B('spiralShelf',1.53,2.49);B('archCab',9.77,1.8,212)
   B('vase',2.4,9.06,0,0,[.89,.84,1.51]);B('palm',1.07,11.49)
   B('bench',7.99,9.58,32);B('counter',3.51,11.45,194)
   C('mobile',7.72,9.24,16,[3.18,1.93,2.63])
   W('decor','front',5.65,2.51,[3.88,.079,2.39]);W('mirror','right',4.33,2.02,[1.86,.085,2.29])
   for(const x of [2.62,9.92])for(const y of [3.71,9.21])hanging(x,y,(x<5?'西':'东')+(y<6?'展区':'门厅'))
   P(5.65,5.19,1.12);P(5.65,6.62,1.62);P(8.64,9.73,1.16);P(4.77,10.75,1.54)
  })
 add('唱片咖啡馆',[8.8,11.5,4.1],'展陈与商业','唱片陈列墙、卡座和双吊球扬声器',
  'plaster glass timber plaster wood gypsum',['counter','tulip',3],
  ({B,C,W,P,hanging,vocal})=>{
   B('counter',4.4,1.84,180,0,[3.64,1.32,1.08])
   B('vinylCab',4.4,.42,180,0,[3.1,.48,.67])
   B('turntable',4.4,.42,180,.67);B('tubeAmp',3.74,.42,180,.67)
   for(const x of [3.39,4.39,5.39])B('barStool',x,2.99)
   for(const y of [5.28,8.05]){
    B('tulip',2.14,y);B('chair',1.17,y,90);B('chair',3.11,y,270)
    B('vase',2.14,y,0,.74,[.18,.17,.25]);C('lantern',2.14,y)
   }
   B('crescent',6.47,7.21,270);B('kidney',5.11,7.2,90)
   B('spiralShelf',7.86,3.11);B('palm',.74,1.17);B('palm',7.92,10.47)
   B('shelf',4.47,11.21,0,0,[5.24,.33,2.21]);B('slats',4.56,9.76,0,0,[3.42,.54,1.62])
   C('vine',7.89,5.44);C('vine',7.89,8.83)
   W('decor','left',5.22,1.75,[1.91,.06,1.12])
   hanging(4.32,4.61,'吧台上方');hanging(4.32,8.51,'后区')
   vocal(4.4,1.04,1.58,'吧台对话')
   P(4.39,2.99,1.49);P(1.17,5.28);P(6.47,7.21,1.08);P(3.11,8.05)
  })
 add('共享阅览室',[9.6,11.4,3.8],'教学与办公','曲木格栅划分长桌与单人区，比较交谈外溢',
  'glass gypsum timber felt carpet tile',['liveEdge','shelf',5],
  ({B,C,W,P,vocal,seats})=>{
   for(const x of [2.89,6.71]){
    B('liveEdge',x,3.21);seats('chair',x,2.27,3,.83,0,180);seats('chair',x,4.15,3,.83)
    B('laptop',x+.57,3.42,0,.76);C('fins',x,3.21)
    B('slats',x,5.79,0,0,[3.06,.54,1.72])
    B('shelf',x,10.99,0,0,[3.27,.39,2.46])
    P(x,4.15);P(x,8.07,1.1)
   }
   B('egg',2.9,8.07,22);B('chaise',6.71,8.12,341)
   B('arcLamp',1.31,8.33,288);B('tripod',8.06,7.94)
   B('archCab',4.78,.46,180);B('palm',.78,9.92);B('palm',8.85,.93)
   W('wavePanel','right',4.52)
   vocal(2.86,2.22,1.2,'讨论区发言');P(4.83,5.8,1.6)
  })
 add('赛车模拟室',[5.4,5.8,2.95],'住宅','赛车座舱、弧面屏与双近场球形音箱',
  'felt gypsum timber felt carpet tile',['consoleSeat','curvedTV',5],
  ({B,C,W,P,near,S})=>{
   B('table',2.7,1.17,0,0,[1.91,.64,.72]);B('curvedTV',2.7,1.16,180,.72,[1.74,.4,.872])
   B('consoleSeat',2.7,2.79,0);near('orb',1.384,1.47,36,.84)
   S('sub',4.83,.65,.25,'座舱低频')
   B('sectional',2.72,4.68,0,0,[2.51,1.51,.79]);B('cactus',.6,.68)
   B('rack',4.76,2.46,270);B('headphones',4.76,2.46,270,1.1)
   W('wavePanel','rear',2.67,1.61);C('foldCloud',2.7,2.57)
   P(2.7,3.28,1.06);P(2.7,4.95,1.12)
  })
 add('品牌接待厅',[10.8,9.5,4.7],'展陈与商业','弧形前台、展示屏与等候岛，比较服务和等候区',
  'glass timber plaster slat stone tile',['counter','bench',3],
  ({B,C,W,P,vocal,hanging})=>{
   B('ledWall',5.4,.69,180,0,[4.8,.76,2.74])
   B('counter',5.4,2.94,180,0,[3.82,1.32,1.12]);B('laptop',5.02,3.36,0,1.12)
   for(const x of [4.55,6.25])B('taskChair',x,1.78,180)
   B('crescent',3.26,7.37,17);B('islandRug',3.72,5.63,10,0,[2.61,1.23,.02])
   B('kidney',3.69,5.63,10,.02);B('vase',3.69,5.63,10,.4)
   B('bench',8.35,6.17,260);B('knot',7.09,7.61,341)
   B('palm',.92,8.28);B('palm',9.87,1.04);B('archCab',1.32,.53,180)
   C('halo',5.4,2.93,0,[2.45,1.76,1.26]);C('petal',3.21,7.14)
   W('mirror','right',4.31,1.77)
   vocal(4.55,1.92,1.39,'前台');hanging(8.39,6.14,'等候区播报')
   P(4.65,3.97,1.57);P(3.26,7.37,1.08);P(8.35,6.17)
  })

 add('家庭合奏室',[6.7,6.5,3.1],'演奏与排练','立式钢琴、手鼓和民谣吉他的三处发声位置',
  'gypsum timber felt plaster wood gypsum',['upright','sofa',4],
  ({B,C,W,P,play})=>{
   B('upright',2.31,.487,180);B('pouf',2.31,1.37,0,0,[.692,.431,.459])
   B('guitar',4.71,1.59,141);B('butterfly',5.57,1.12,221)
   B('musicStand',5.37,2.52,329);B('djembe',1.31,3.38);B('barStool',.73,3.18,102)
   B('islandRug',3.45,3.6,0,0,[2.96,1.67,.024]);B('pouf',3.39,3.59,0,.024)
   B('sofa',3.34,5.61);B('rocker',5.65,4.88,323);B('cactus',.56,5.65)
   B('tripod',1.32,5.48);C('petal',3.23,2.98);W('curtain','rear',3.35,1.48,[3.64,.08,2.76])
   play(2.31,.88,.87,'立式钢琴');play(4.71,1.67,.69,'吉他');play(1.31,3.38,.66,'手鼓')
   P(2.31,1.37,1.19);P(3.39,3.59,1.03);P(3.34,5.61,1.09)
  })
 add('电声乐队排练棚',[9.4,10.4,4.45],'演奏与排练','鼓组、合成器、吉他音箱与可移动隔音屏',
  'timber wool felt slat wood tile',['kit','synth',5],
  ({B,C,W,P,play,vocal,S})=>{
   B('kit',4.72,2.04,181);B('gobo',2.77,2.14,87);B('gobo',6.62,2.08,274)
   B('synth',1.64,4.05,132);B('barStool',.96,3.47,132)
   B('bassGuitar',7.21,3.97,161);B('guitar',8.27,4.01,193)
   S('combo',7.96,2.29,.275,'吉他音箱',213);S('wedge',4.69,6.41,.175,'人声返听',0)
   play(4.72,2.04,.89,'鼓组');play(1.64,4.05,.973,'合成器')
   B('studioMic',4.69,5.52,180);vocal(4.69,5.07,1.63,'主唱')
   B('marimba',1.62,6.84,144);play(1.62,6.84,.82,'马林巴');B('mixDesk',4.64,8.21);B('mixConsole',4.58,8.18,0,.79)
   B('rack',6.66,8.32);B('taskChair',4.64,9.37);B('sofa',1.8,9.61)
   for(const y of [4.11,7.41])for(const side of ['left','right'])W('wavePanel',side,y,1.56)
   C('fins',4.72,2.04);C('foldCloud',4.69,5.37);W('scatter','rear',4.87,1.68)
   P(4.69,5.51,1.63);P(4.64,9.3);P(1.8,9.58,1.12)
  })
 add('临窗茶室',[6.2,6.7,3.45],'住宅','低座、纸灯与靠窗躺椅，比较近距谈话和背景声',
  'glass timber plaster timber wood gypsum',['kidney','pouf',3],
  ({B,C,W,P,vocal,hanging})=>{
   B('islandRug',3.36,3.35,0,0,[3.3,2.91,.024])
   B('kidney',3.36,3.35,8,.024,[1.58,.88,.381])
   B('vase',3.55,3.44,0,.405,[.207,.198,.36])
   for(const [x,y,a] of [[3.25,2.31,180],[3.55,4.41,0],[2.16,3.22,90],[4.61,3.42,270]])B('pouf',x,y,a,.024,[.62,.54,.331])
   B('chaise',.879,3.52,11);B('palm',.8,.86);B('cactus',5.69,6.12)
   B('slats',3.47,5.63,0,0,[3.11,.52,1.69]);B('spiralShelf',5.37,.84)
   B('archCab',2.34,.36,180);C('lantern',3.38,3.42);C('vine',.72,5.47)
   W('curtain','left',3.56,1.76,[4.73,.08,3.26]);W('decor','front',3.76,1.54)
   vocal(3.23,2.4,.993,'茶席对话');hanging(5.27,4.98,'背景声')
   P(3.55,4.37,1);P(2.19,3.21,1);P(.879,3.84,.92)
  })
 add('开放式路演厅',[10.8,14.4,5.4],'展陈与商业','弧形台沿、便携柱式扩声与站席后场',
  'glass glass gypsum curtain stone tile',['fanStage','lectern',3],
  ({B,C,W,A,P,seats,vocal})=>{
   B('fanStage',5.4,2.71,180,0,[7.45,4.24,.54])
   B('projection',5.41,1.22,180,.55,[4.14,.56,2.331])
   B('lectern',4.11,3.19,0,.54)
   A('columnPA',1.37,4.28,1.02,13);vocal(4.11,2.64,2.11,'讲者')
   for(const y of [6.41,7.83,9.25]){
    seats('chair',3.19,y,4,.818);seats('chair',7.61,y,4,.818)
   }
   B('camera',5.4,10.72);B('counter',8.32,12.86)
   B('truss',5.4,5.42,0,4.83,[7.51,.37,.338])
   for(const x of [3.42,7.38])B('fresnel',x,5.42,0,4.22)
   C('projector',5.4,8.11,0,undefined,.49)
   W('curtain','front',5.4,2.55,[8.96,.1,4.71]);B('palm',.86,12.83)
   for(const x of [3.59,7.22])for(const y of [6.41,9.25])P(x,y)
   P(2.46,12.66,1.63);P(5.4,12.61,1.63)
  })
 add('多媒体阶梯教室',[10.2,13.6,5.9],'教学与办公','三级抬升平台与无障碍前排，按坐席高度布点',
  'plaster gypsum felt wool wood tile',['lectern','table',4],
  ({B,C,W,P,vocal,A})=>{
   W('projection','front',5.1,2.43,[4.9,.67,2.69])
   B('lectern',2.62,2.36);B('table',5.09,2.16);B('laptop',5.09,2.16,0,.78)
   vocal(2.62,1.91,1.61,'授课');A('columnPA',1.03,1.1,1.02,14)
   for(let i=0;i<4;i++){
    const y=4.69+i*2,z=.193*i
    if(i)B('stage',5.1,y+.57,0,0,[8.72,1.99,z])
    for(const x of [3.13,7.07]){
     B('table',x,y,0,z,[3.22,.57,.75])
     for(const offset of [-.96,0,.96])B(!i&&x<4&&offset<0?'wheelchair':'chair',x+offset,y+.91,0,z)
     P(x,y+.91,+(z+1.18).toFixed(3))
    }
   }
   P(2.17,5.6,1.11)
   C('projector',5.1,6.68,0,undefined,.31);C('fins',5.1,10.38,0,[5.72,2.09,.81])
   for(const side of ['left','right'])W('wavePanel',side,7.83,2.01,[3.15,.17,1.67])
  })
 add('有声书录制间',[4.4,5.3,2.88],'制作与监听','包围式话筒屏、折叠隔音屏与剪辑工位',
  'felt wool felt timber carpet tile',['micShield','cornerDesk',6],
  ({B,C,W,P,vocal})=>{
   B('micShield',1.68,1.37,180);B('musicStand',2.46,1.55,180)
   B('gobo',3.36,1.83,83);B('barStool',1.68,2.56)
   B('cornerDesk',2.92,4.35,0)
   B('screenDesk',3.14,4.86,0,.76);B('interface',3.61,4.61,0,.76);B('headphones',2.24,4.11,0,.76)
   B('taskChair',3.19,3.137,180);B('rack',.46,3.37);B('tripod',.57,4.73)
   W('wavePanel','front',1.79);W('elliptic','left',1.69)
   C('petal',1.71,1.82,0,[1.78,1.63,.24])
   vocal(1.68,1.97,1.52,'朗读者',0)
   P(1.68,1.53,1.52);P(3.19,3.137,1.19)
  })
 add('无障碍客厅',[7.4,6.8,3.2],'住宅','保留通道与轮椅听位，比较沙发和侧向听点',
  'glass plaster gypsum timber wood gypsum',['sofa','wheelchair',3],
  ({B,C,W,P,near})=>{
   near('bookspeaker',1.92,1.22,24,.834)
   B('vinylCab',3.7,.681,180);B('curvedTV',3.7,.681,180,.67)
   B('sofa',3.01,4.93,0,0,[2.46,.97,.826])
   B('wheelchair',5.22,4.87,340);B('nest',2.88,3.42)
   B('arcLamp',1.09,5.51,305);B('cactus',6.86,.65);B('archCab',.82,.41,180)
   C('halo',3.63,3.36);C('vine',1.12,3.16)
   W('mirror','right',2.93,1.5);W('curtain','rear',3.88,1.59,[4.9,.09,2.96])
   P(2.37,4.91,1.1);P(3.65,4.91,1.1);P(5.22,4.87,1.16)
  })
 add('环绕声审片室',[7.8,10.4,4.2],'制作与监听','七路平面扬声器、独立低频与双顶置声源',
  'felt felt slat wool carpet tile',['mixDesk','cinemaSeat',5],
  ({B,C,W,P,S,A,dual,seats,hanging})=>{
   W('projection','front',3.9,2.17,[4.26,.61,2.43])
   A('planar',1.31,1.49,.855,21)
   B('cabinet',3.9,.91,180,0,[1.73,.44,.623])
   S('soundbar',3.9,.93,.678,'前中置')
   S('dualSub',2.39,1.21,.305,'低频')
   for(const [x,y,a,tag] of [[.635,5.6,90,'侧'],[1.81,9.31,32,'后']]){
    dual('stand',x,y,a,0,[.47,.46,1.24])
    S('orb',x,y,1.48,tag+'左',a);S('orb',7.8-x,y,1.48,tag+'右',360-a)
   }
   hanging(2.71,5.42,'顶左');hanging(5.09,5.42,'顶右')
   B('mixDesk',3.9,4.11);B('mixConsole',3.9,4.09,0,.79)
   B('taskChair',3.9,5.38);B('rack',5.69,4.06)
   seats('cinemaSeat',3.9,7.58,4,.91)
   C('projector',3.9,8.34,0,undefined,.35);C('fins',3.9,3.24)
   for(const side of ['left','right'])for(const y of [3.21,7.63])W('wavePanel',side,y)
   W('scatter','rear',3.9,1.59)
   P(3.9,5.38);P(3.445,7.58);P(4.355,7.58)
  })
 return {list,base,furnish}
})()

