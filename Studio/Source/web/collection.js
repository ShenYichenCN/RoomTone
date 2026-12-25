'use strict'
// The first four values in each part row are its stable key, display name, physical
// envelope (m) and acoustic proxy. The actual silhouette is defined in models-*.js.
const Collection=(()=>{
 const groups=[
  ['沙发与座椅',['sofa','chair','bed'],[
   ['crescent','月牙沙发',[2.85,1.28,.85],'upholstery','弯曲连续靠背、三段弧形坐垫','曲面 弧形'],
   ['sectional','转角组合沙发',[3.05,1.92,.87],'upholstery','不等长 L 形贵妃位与独立靠包','L型 拐角'],
   ['chaise','波浪躺椅',[.76,1.68,.9],'upholstery','S 形承托面与弯管底架','休闲椅'],
   ['egg','蛋壳休闲椅',[.88,.89,1.18],'upholstery','向前敞开的包裹椅壳与旋转脚','单人椅'],
   ['butterfly','蝴蝶椅',[.83,.79,.92],'fabric','马鞍形悬布和交叉弯架','折叠椅'],
   ['taskChair','人体工学椅',[.69,.68,1.23],'upholstery','五爪脚轮、腰靠与独立头枕','办公椅 电脑'],
   ['pouf','鹅卵石脚凳',[.77,.6,.4],'upholstery','偏心软墩和环形滚边','坐墩 懒人'],
   ['cinemaSeat','影院折叠座',[.68,.78,1.1],'upholstery','钣金侧架、翻折座垫与高靠背','剧院座椅'],
   ['barStool','曲木吧凳',[.46,.47,.79],'timber','凹面圆凳、外撇脚与环形脚踏','高脚凳'],
   ['swing','吊篮藤椅',[1.13,1.2,1.98],'upholstery','弧形悬架、编笼和坐垫','鸟巢 吊椅']
  ]],
  ['桌台与收纳',['table','shelf','cabinet','rack'],[
   ['kidney','肾形茶几',[1.33,.74,.38],'timber','内凹边缘、三支点低桌','咖啡桌'],
   ['tulip','郁金香圆桌',[1.16,1.16,.74],'timber','圆形桌面与收腰喇叭底座','餐桌'],
   ['nest','高低套几',[1.18,.72,.49],'timber','两片错位的三叶圆角桌面','边几'],
   ['mixDesk','环抱式录音桌',[2.42,1.01,.79],'timber','两侧斜切翼台和双设备柜','工作台 调音台'],
   ['counter','弧形接待台',[2.65,1.25,1.1],'solid','双层弧形台面与竖向木条','吧台 前台'],
   ['liveEdge','原木长桌',[2.6,1.04,.76],'timber','自由木边与梯形钢架','会议桌 餐桌'],
   ['lectern','悬挑演讲台',[.72,.58,1.18],'timber','倾斜讲稿台与偏置弧形支柱','讲桌 讲坛'],
   ['spiralShelf','螺旋展架',[.93,.93,1.8],'display','错层旋转扇形搁板','书柜 展柜'],
   ['vinylCab','黑胶唱片柜',[1.68,.48,.67],'solid','圆角箱体、竖放唱片与倾斜支脚','唱机柜 LP'],
   ['archCab','拱形玻璃柜',[1.02,.4,1.98],'solid','拱顶框、层板与窄边柜门','书架 展示柜']
  ]],
  ['扬声器',['speaker','monitor','sub'],[
   ['horn','木号角音箱',[.77,.62,1.2],'horn','多层外扩曲面号角、圆形低音单元','号筒 Hi-Fi'],
   ['orb','球形同轴音箱',[.42,.41,.48],'orb','圆球箱体、同轴振膜与倾斜支架','监听 球体'],
   ['lineArray','弧形线阵列',[.82,.77,1.72],'array','渐变下倾的六段吊挂阵列','演出 主扩 line array'],
   ['columnPA','柱式扩声音箱',[.41,.49,2.04],'column','宽底低音箱、连接杆与垂直单元列','音柱 便携 PA'],
   ['wedge','舞台返听音箱',[.64,.55,.35],'wedge','楔形箱体与上倾同轴单元','监听 地返 monitor'],
   ['soundbar','回音壁',[1.18,.145,.11],'bar','胶囊形箱体、宽面网罩和多路单元','电视 条形音箱'],
   ['pendant','吊球扬声器',[.34,.34,.46],'pendant','吊扣、梨形后腔与下射扩口','吊挂 吸顶'],
   ['dualSub','双单元低音箱',[1.05,.71,.61],'bass','双大口径振膜、低位矩形导管','超低频 低音炮 sub'],
   ['bookspeaker','复古书架箱',[.35,.32,.55],'books','胡桃木箱、偏轴高音与前倒相孔','音响 Hi-Fi'],
   ['combo','吉他音箱',[.64,.33,.55],'combo','斜面旋钮板、编织网、皮质提手','吉他放大器 箱头']
  ]],
  ['音响与录音',['amp'],[
   ['mixConsole','调音台',[1.15,.76,.24],'visual','倾斜台面、通道推子、旋钮与母线表头','录音 混音 mixer'],
   ['turntable','黑胶唱机',[.48,.4,.145],'visual','唱盘、唱片、弯折唱臂与配重','LP 唱片机'],
   ['reel','开盘录音机',[.52,.32,.53],'visual','双三辐卷盘、磁头与穿带路径','磁带 开盘机'],
   ['tubeAmp','电子管功放',[.47,.39,.23],'visual','裸露管泡、输出变压器与档位旋钮','胆机 放大器'],
   ['headphones','头戴耳机与支架',[.24,.2,.35],'visual','弧形头梁、转轴和中空耳垫','监听 耳麦'],
   ['boomMic','悬臂播客麦克风',[.72,.23,.64],'visual','平行连杆悬臂、转轴与防喷网','话筒 podcast'],
   ['studioMic','电容麦克风架',[.58,.53,1.76],'visual','立式支架、弹性防震篮与电容咪头','录音话筒'],
   ['shotgun','指向话筒吊杆',[1.28,.58,1.94],'visual','长吊臂与开槽干涉管','枪式 麦克风'],
   ['interface','桌面音频接口',[.28,.19,.065],'visual','楔面旋轮、双输入与电平指示','声卡 控制器'],
   ['djDeck','双盘 DJ 控制台',[.83,.46,.12],'visual','双碟盘、交叉推子与打击垫','打碟机']
  ]],
  ['乐器与演奏',[],[
   ['grand','三角钢琴',[1.56,2.2,1.54],'timber','弯曲琴身、掀盖、弦列、踏板与独立黑白键','大钢琴 piano'],
   ['upright','立式钢琴',[1.5,.65,1.24],'solid','立式共鸣箱、突出的键床与踏板','钢琴 piano'],
   ['guitar','民谣吉他与琴架',[.48,.39,1.08],'visual','双弧腰身、音孔、琴颈、弦与琴头','木吉他 弦乐 吉它'],
   ['cello','大提琴与支架',[.55,.45,1.45],'visual','双肩共鸣腔、C 形腰、琴桥与尾杆','弦乐 提琴'],
   ['kit','爵士鼓组',[2.04,1.57,1.45],'fabric','底鼓、军鼓、通鼓、踩镲及铜镲','架子鼓 鼓套件'],
   ['sax','萨克斯与支座',[.39,.42,.82],'visual','U 形管、翻口号筒与按键','铜管 木管 萨克斯风'],
   ['harp','音乐会竖琴',[1,.56,1.84],'visual','弯颈、斜共鸣箱与渐变琴弦','弦乐'],
   ['djembe','非洲手鼓',[.39,.39,.65],'visual','杯形鼓腔、蒙皮与张力绳','金贝鼓 打击乐'],
   ['synth','合成器与 X 架',[1.2,.48,1.02],'visual','交叉支架、琴键和分区旋钮','电子琴 键盘 MIDI'],
   ['musicStand','折叠谱架',[.59,.5,1.39],'visual','穿孔谱板、折边及三脚架','乐谱架 指挥']
  ]],
  ['声学与建筑',['panel','cloud','trap','diffuser','curtain','isolation','partition','wall','pillar','door','window','stairs','stage','ceiling','floor','finish'],[
   ['scatter','起伏扩散墙',[2,.27,1.25],'diffuse','不同深度的方柱序列','二维 扩散板'],
   ['corner','三棱低频陷阱',[.56,.56,2.05],'absorb','切角三棱柱和织物蒙面','低音陷阱 bass trap'],
   ['slats','曲木格栅屏风',[2.08,.54,1.82],'screen','沿波浪导轨排列的竖向弧形叶片','隔断 百叶'],
   ['wavePanel','波纹吸声板',[1.78,.17,1.22],'absorb','连续曲面波纹与背架','墙面 软包'],
   ['fins','悬吊吸声片组',[2.6,1.6,.64],'ceiling','错落的六片悬吊波形吸声体','吊顶 baffle'],
   ['petal','花瓣吸声云',[2.25,2.08,.24],'ceiling','围绕中心交叠的花瓣形吸声体','天花板 云朵'],
   ['fanStage','扇形小舞台',[4.8,2.4,.45],'timber','弧形台沿、前缘踏步与木饰条','舞台 讲台'],
   ['arch','圆拱门洞',[2.22,.32,2.65],'visual','保留中空通道的拱券和侧柱','拱门 建筑'],
   ['helix','旋转楼梯',[2.22,2.22,2.85],'visual','螺旋踏步、立柱与连续扶手','旋梯 楼梯'],
   ['gobo','折叠隔音屏',[1.85,.66,1.8],'screen','三扇折板、织物内衬与铰接支脚','录音屏风 隔断']
  ]],
  ['软装与照明',['rug','lamp','decor','art','plant'],[
   ['arcLamp','弧形钓鱼灯',[1.42,.44,1.98],'visual','偏心石座、长弧悬臂和半球灯罩','落地灯'],
   ['tripod','三脚落地灯',[.59,.59,1.65],'visual','三根交叉木脚和截锥灯罩','灯具'],
   ['lantern','纸艺吊灯',[.63,.63,.9],'visual','偏心折褶灯笼与细长吊线','灯具 纸灯'],
   ['halo','双环吊灯',[1.34,1.1,.68],'visual','错层相交的两圈发光环与吊线','灯具 环形'],
   ['palm','散尾葵',[1.02,.98,1.81],'visual','斜向羽状叶片与弧形茎秆','绿植 盆栽'],
   ['cactus','仙人掌盆栽',[.57,.43,1.04],'visual','不对称分枝与凸棱陶盆','绿植 沙漠'],
   ['vase','异形陶瓷瓶',[.35,.32,.55],'visual','偏心颈口与中空瓶腹','摆件 花瓶'],
   ['knot','纽结雕塑',[.87,.65,1.31],'visual','连续穿插的曲管与石质基座','艺术摆件'],
   ['islandRug','流线地毯',[2.62,1.82,.024],'carpet','不对称流线外轮廓与嵌套色块','地垫 软装'],
   ['mirror','水滴装饰镜',[.88,.055,1.47],'visual','不对称水滴形镜面与金属包边','挂镜 墙饰']
  ]],
  ['影像与舞台设备',[],[
   ['curvedTV','曲面显示器',[1.32,.34,.72],'visual','凹弧宽屏、后壳与分叉支座','电视 电脑屏幕'],
   ['projection','弧面电影幕',[3.2,.52,1.83],'visual','宽幅内弯幕布与黑色弧边','投影幕 银幕'],
   ['projector','投影机',[.46,.39,.17],'visual','偏置镜头、同心镜筒与散热格栅','投影仪'],
   ['camera','电影摄影机',[.87,.89,1.76],'visual','遮光斗、镜头、取景器与伸缩脚架','摄像机 录像'],
   ['softbox','八角柔光箱',[.93,.82,2.04],'visual','八角锥罩、扩散面与灯架','摄影灯'],
   ['fresnel','舞台聚光灯',[.44,.59,.61],'visual','圆筒透镜、四片遮扉与 U 形轭架','灯光 菲涅尔'],
   ['laptop','笔记本电脑',[.36,.275,.255],'visual','后倾薄屏、键区和触控板','电脑 笔电'],
   ['screenDesk','超宽显示器支臂',[.96,.29,.54],'visual','悬浮宽屏与多关节桌夹支臂','电脑屏幕'],
   ['consoleSeat','赛车模拟座舱',[.89,1.81,1.24],'visual','桶形椅、倾斜踏板、轮圈和底架','游戏 电竞'],
   ['truss','三角灯光桁架',[3,.36,.34],'visual','三弦管与交替斜撑的中空桁架','舞台 吊装']
  ]]
 ]
 // Stage, accessibility, small-room and organic forms.
 const additions=[
  [
   ['rocker','曲木摇椅',[.72,1.13,1.07],'upholstery','弓形摇杆、弯木扶手和后仰靠垫','安乐椅 摇摇椅'],
   ['wheelchair','手动轮椅',[.7,1.06,.96],'upholstery','双大轮与手圈、万向前轮、折叠脚托','无障碍 轮椅座位']
  ],[
   ['cornerDesk','转角写字台',[1.93,1.61,.76],'timber','内凹圆弧转角、回形框腿和侧抽屉柜','L形 办公桌 电脑桌'],
   ['bench','弧形长凳',[2.42,.9,.49],'timber','同心弯曲坐板与放射状底撑','长椅 候场 休息区']
  ],[
   ['planar','曲面平板音箱',[.64,.43,1.71],'planar','弧形网屏、窄边立柱和双脚底座','静电 平面 扬声器'],
   ['conch','海螺形音箱',[.49,.64,.68],'conch','渐缩的卷曲后腔、锥盆和流线底托','蜗牛 音响 监听 螺旋']
  ],[
   ['stand','升降音箱架',[.48,.46,.92],'visual','脚钉、双层底板、伸缩立柱和防滑托盘','监听 支架 音响架'],
   ['micShield','弧面话筒屏',[.69,.43,1.72],'visual','半包围吸音折面、镂空背板和话筒','录音 麦克风 防反射罩']
  ],[
   ['bassGuitar','电贝斯与支架',[.44,.38,1.23],'visual','不对称双缺角琴体、拾音器与斜列旋钮','电吉他 Bass 贝司'],
   ['marimba','马林巴木琴',[2.12,.88,.9],'timber','两级错位木条、渐短金属共鸣管和脚轮','打击乐 木琴 键盘 Marimba']
  ],[
   ['foldCloud','折纸吸声顶棚',[2.7,1.9,.44],'ceiling','多片分色三角面折叠连接成不等高吊顶','吊顶 折面 吸声体'],
   ['elliptic','椭圆扩散体',[1.46,.31,1.04],'diffuse','弯曲半椭圆外壳与波峰压条','曲面 声学 漫反射']
  ],[
   ['vine','垂蔓吊盆',[.71,.61,1.45],'visual','悬绳花盆和多股错落的心形叶蔓','绿植 吊兰 植物'],
   ['mobile','平衡吊饰',[1.68,.83,1.35],'visual','多层偏置横杆和大小不一的叶形吊片','天花 装置艺术 雕塑']
  ],[
   ['ledWall','折面 LED 背景墙',[4.4,.84,2.33],'visual','五片错角拼接屏、背面加强筋与折脚','大屏 视频墙 影棚 舞台'],
   ['movingHead','摇头舞台灯',[.4,.49,.6],'visual','双臂旋转支架、斜置镜筒与环形灯珠','演出 灯光 摇头灯 光束灯']
  ]
 ]
 groups.forEach((g,i)=>g[2].push(...additions[i]))
 const profiles={
  upholstery:['floor',[.19,.53,.67]],fabric:['floor',[.10,.26,.38]],timber:['floor',[.10,.08,.07]],
  carpet:['floor',[.06,.31,.62]],solid:['barrier',[.12,.12,.15],[3,7,12]],screen:['barrier',[.12,.29,.35],[2,5,8]],
  diffuse:['wall',[.12,.17,.21],null,.63],absorb:['wall',[.24,.60,.78],null,.14],
  ceiling:['ceiling',[.19,.65,.79]],visual:['visual',[.1,.1,.1]],display:['visual',[.09,.08,.08]]
 }
 // Angles in degrees at 125 / 1000 / 4000 Hz. A single source at the device
 // centre, including for the line array. Never infer measured polar data.
 const emitters={
  planar:[[138,73,49],[105,61,40],.855],conch:[[158,106,82],[152,96,71],.34],
  horn:[[135,82,58],[120,60,41],.6],orb:[[163,120,99],[154,110,94],1.2],
  array:[[148,105,82],[77,42,24],2.65,-12],column:[[159,121,98],[100,52,33],1.02],
  wedge:[[155,102,85],[147,83,59],.18,35],bar:[[161,130,114],[145,79,61],.86],
  pendant:[[156,112,91],[155,114,93],2.42,-90],bass:[null,null,.31,0,[0,-26,-46]],
  books:[[157,105,74],[137,88,66],1.15],combo:[[151,99,72],[138,88,53],.28,0,[-3,0,-4]]
 }
 const mount={vine:'top',mobile:'top',lantern:'top',halo:'top',truss:'top',mirror:'back',projection:'back',fresnel:'top'}
 const entries=new Map()
 const tags={speaker:'落地音箱 扬声器',sub:'超低音 bass',monitor:'近场 扬声器',chair:'椅子',lamp:'灯具',amp:'放大器',cabinet:'柜子',rack:'机柜',trap:'低频陷阱',table:'桌子',stage:'演出',isolation:'隔断'}
 for(const [category,old,items] of groups){
  for(const id of old)entries.set(id,{category,keywords:tags[id]||'',newPart:false})
  for(const [id,name,dims,type,feature,keywords] of items){
   if(entries.has(id))throw Error('部件编号重复 '+id)
   entries.set(id,{category,name,dims,type,feature,keywords,newPart:true,mount:mount[id],emitter:emitters[type]})
  }
 }
 // These are overlapping visual themes. They never change bindings, dimensions
 // or persisted project fields. A kind is counted once in the combined selection.
 const themes=[
  ['曲面与弧线','crescent chaise egg butterfly rocker kidney tulip counter bench horn pendant planar micShield slats wavePanel fins fanStage elliptic arcLamp curvedTV projection grand sax djembe','弧形 曲线 弯曲 曲面 流线'],
  ['不对称与错层','sectional pouf nest mixDesk lectern spiralShelf cornerDesk grand bassGuitar arcLamp halo vase mobile screenDesk scatter islandRug liveEdge','不对称 非对称 错层'],
  ['镂空与框架','butterfly swing rocker wheelchair archCab headphones boomMic harp synth musicStand arch helix truss consoleSeat movingHead softbox studioMic knot','镂空 框架 骨架'],
  ['折面与拼接','mixDesk lineArray wedge gobo corner foldCloud petal ledWall softbox fresnel lantern','折面 分段 拼接'],
  ['螺旋与环形','spiralShelf conch helix headphones halo knot swing reel wheelchair','环形'],
  ['自然轮廓','pouf kidney liveEdge islandRug palm cactus vase mirror vine petal guitar cello bassGuitar conch','有机 自由曲线 自然形态']
 ]
 const shapeNames=themes.map(([label])=>label)
 for(const [label,keys,aliases] of themes)for(const id of keys.split(' ')){
  const row=entries.get(id)
  if(!row)throw Error('造型索引中没有此部件 '+id)
  ;(row.shapes??=[]).push(label)
  row.shapeTerms=[row.shapeTerms||'异形 异型 不规则 非规则',label,aliases].join(' ')
 }
 const byShape=(kind,pick)=>{
  if(!pick)return true
  const shapes=entries.get(kind)?.shapes||[]
  return pick==='异形精选'?shapes.length>0:shapes.includes(pick)
 }
 const profile=id=>{
  const entry=entries.get(id)
  return entry?.emitter?['source',[.1,.1,.1]]:profiles[entry?.type]
 }
 function register(){
  for(const [id,item] of entries)if(item.newPart){
   if(Object.hasOwn(RoomScene.library,id))throw Error('重复部件 '+id)
   RoomScene.library[id]=[item.name,item.dims,'visual',item.emitter?'#304552':'#558783']
  }
 }
 return {entries,profile,register,shapeNames,byShape,groups:groups.map(x=>x[0])}
})()
