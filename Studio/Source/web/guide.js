;(()=>{
const terms=[
 [/听点阵列|起始 [XY]|结束 [XY]|听点排序|听点高度|搜索听点/,'听点阵列','以相同指向性在不同位置比较声级。点位越密，越容易识别局部起伏，计算负担也会增加。','区间包含两端。单行或单列使用中点。位置用 m，最小墙距为 0.15 m。每个听点计算全部启用源的合计。相对声级按能量比折算，缺值不参与极差。'],
 [/控制层级|使用模式/,'普通、进阶与专业','三种模式使用同一个工程。普通模式侧重摆位和读图，进阶模式调整参数，专业模式提供扫描和诊断。','切换模式不会重置已选算法、统计种子或房间状态。模式和展开面板可通过布局偏好保存。'],
 [/装修方式|成品模板|示例场景|已存模板|模板名称/,'房间模板与对照','完整布置包含声学绑定。切换到仅视觉可以单独比较陈设影响。空房对照保留设备和表面用料。','载入模板会替换当前工作区。切换前另存工程。我的模板保存在当前浏览器和端口，跨设备请带走 .rtp。'],
 [/参考来源|参考工况|适用条件|数据条目|证据级别|许可|文献/,'参考来源与工况','查验测量位置、信号、带宽、安装条件与许可。不同工况的读数不宜直接混用。','场景内估值、设备厂商曲线、用户输入值和现场实测分开记录。核验状态由填写者确认，本程序不鉴定仪器。'],
 [/听点优化|优化目标|联动重算/,'多点优化与联动','自动试算可寻找覆盖更均匀或最弱听点更响的布置。联动重算会在修改后重新提交任务。','目标函数不同可能给出不同取舍。候选数量有限，检查每个听点的频带、延时、极性和峰值，不能据此保证全局最优。'],
 [/观看切片|读数模式|色标|切面|透明度|标注|图像导出/,'视图与读数方式','读数可选直达声、反射声或两者之和。颜色变深表示接近当前色标下限。换色标、透视和透明度不改变计算。','固定轴决定切片位置。XY 固定 Z，XZ 固定 Y，YZ 固定 X。三带是离散频带，不代表连续声谱。区域平均先按能量计算。'],
 [/所属声源|切片声源|路径声源|反射点选择/,'分源查看与传播路径','单源切片便于分辨每只音箱的覆盖区域。右侧听点总读数始终按全部已启用声源计算。','直达和早期反射按路径分列。上方切片、听点读数、收发对路径各有独立选择。相干干涉请进入 SPL 页。'],
 [/分析目标|目标函数/,'方案试算','选择主要问题后，工作台会在同一工程中试算小范围调整。优先比较标有改善的方案。','覆盖差采用 P90−P10。语音使用 C50 或直达反射比。SPL 按最弱点，混响按目标偏差，低频按首听点起伏。全部为模型内比较。'],
 [/操作位置|中心 [XYZ]|旋转 °|场景工具|当前对象|陈设列表/,'放置、旋转与组合','坐标指物体中心，沿 Z 轴转动会改变朝向。切换移动、调高、旋转或缩放后，在图中拖动物体。','X、Y、Z 单位为 m。Ctrl 点击多选陈设。绕组中心旋转，等比缩放以地面为高度基准。按 Esc 放弃拖动。'],
 [/所在面|贴片材料|当前贴片|应用表面|参考材料|数值材料|编辑材料|材料分类|匹配的材料/,'材料、安装面与优先级','先分配房间表面材料，再用局部贴片表达窗、门和吸声处理。同一位置命中手动贴片时以手动贴片为准。','手动贴片自后向前匹配。吸声系数为能量吸收比例，0.80 表示 80%。贴片不增加额外反射几何。三带系数要分别填写。'],
 [/保存的探针|听点选择|探针列表/,'听点与探针','听点参与求解。探针用于快速定位，可以收藏并转为听点，比较多个座位。','位于屏障内的点可能无有效值。主切片取最近格点，精确坐标要设置为听点重新计算。房间坐标为 m。'],
 [/波形|起点方式|耳侧/,'波形起点与通道','手动起点适合已知脉冲到达时间的录音。自动起点受噪声和早期峰值影响。','统一采样率、左右声道与时间零点。时间轴缩放和平移只改变显示窗口。手动起点用重采样后的采样点编号表示。'],
 [/模拟信号|试听源|播放进度|原文件读数/,'试听与文件读数','文件声级取决于输入通道、分析范围和标定系数。试听音量只影响播放。','未提供可追溯标定时应使用相对读数。文件输入与工程内预测分开解读，避免把数字满量程当作声压级。'],
 [/物件预设|物件来源|已存陈设|筛选部件|工程设备|部件分类|搜索模型|模型分类|模型造型|模型放置位置|模型[宽深高]|声源外形|吊顶|近墙饰面/,'部件和设备预设','在模型库的「全部造型」中选择「异形精选」，或筛选弧线、折面等造型。可同时限定分类、搜索词和收藏。点「查看布置」可查找使用该模型的完整空间。','造型标签可重叠，筛选不改变工程。桌面设备可选桌柜、支架或舞台放置。三维外形用于显示与选取。吸声投影和透射隔挡使用等效矩形，扬声器按点声源计算，线阵外形也只对应一个点源。'],
 [/取值序列/,'单参数扫描','从一组数值开始，每行只改变一个输入。重复相同种子可复核统计输出。','最多输入 32 个值。横向比较必须固定频带、源与听点。无效行保留原因，计算极差时仅使用有限数值。'],
 [/相关系数|相干|ρ/,'多源相关系数 ρ','决定声源之间的相位联系。设为 0 时按能量相加，接近 1 时对相位更敏感。用同一信号驱动多只音箱时比较这两个极端。','范围 0–1。预测能量为 (1−ρ)Σ|pᵢ|² + ρ|Σpᵢ|²。此处对所有源对使用同一相关系数。'],
 [/反极性|极性/,'反极性','将单一声源的波形翻转。对齐两路信号时先比较多个听点，避免一个位置改善、另一个恶化。','等效单音相位增加 180°，不同于固定毫秒延时。'],
 [/Leq|工况|时间加权/,'等效声级与工况','较响或较长的一段对总能量影响更大。评估多段条件时填入实际持续时间。','Leq = 10 log₁₀(Σ tᵢ 10^(Lᵢ/10) / Σ tᵢ)。F、S 为快、慢时间计权，Z 为不施加频率计权。参考 IEC 61672-1 的概念，本工具没有仪器认证。'],
 [/刚壁|模态|驻波/,'矩形房间模态','平行反射面间会出现有规律的共振。尺寸越长，对应轴向基频越低。移动声源或听点检查耦合。','f = c/2 × √[(i/Lx)²+(j/Ly)²+(k/Lz)²]。刚壁近似，单独诊断，不直接叠加进能量图。'],
 [/吸附|边缘|陈设|几何遮挡|最近墙|投影吸声/,'陈设与投影','仅视觉不改变声场。吸声投影按反射点替换表面吸声系数。遮挡按穿越隔断的次数扣减透射损失。','地面投影采用保面积的轴对齐矩形。手动贴片优先于自动投影。散射为整墙近似，不模拟任意曲面绕射。吸附值越大，位置变化的步长越大。'],
 [/参考数据|参考来源|参考距离|距离 m/,'声源基准','将声级和标定距离配对填写。相同参考声级对应的测量距离越大，推算的源强越大。','点源自由场远场距离加倍，声压约降 6.02 dB。SPL 工具近距离设下限；模拟参考须保留来源标记。'],
 [/响应模型|输运|镜像/,'镜像与统计输运','镜像法查早期反射，双向输运估计更多散射路径。射线越多，耗时通常越长。','统计参数作用于选定的收发对，主切片仍按选定镜像阶数计算。用多个种子复核波动。'],
 [/D50|C50|C80|EDT|T20|DRR/,'清晰度与衰减读数','早到声占比越高，语音通常越清楚。比较语音看 C50，音乐参考 C80。空值表示时窗或衰减区间不足。','C 为早晚能量比的 10 log₁₀。D50 为前 50 ms 能量占比。DRR 比较直达与反射。EDT、T20 对应 0 到 −10 和 −5 到 −25 dB 的外推。术语参照 ISO 3382-1、3382-2。'],
 [/响应窗|直达起点/,'时间窗与起点','增大窗口会纳入更晚的到达声。比较录音和预测需统一起点。','样本位置除以采样率得到秒数，48 kHz 时每毫秒 48 点。'],
 [/RT60|混响时间/,'混响时间 RT60','声能衰减 60 dB 所需时间。延长混响可能让声音更丰满，也可能遮蔽语音。','Eyring 由房间体积和平均吸声估算，依赖扩散场假设。统计估算与从有限时窗拟合的 T20 不同。'],
 [/相对声级|分源与直达/,'相对声级','当前参考下的强弱差异。越大表示预测能量越高。比较多个听点时固定信号、频带和算法。','能量比用 10 log₁₀，声压比用 20 log₁₀。主图不是校准 dB SPL，不能用于安全判定。'],
 [/当量|声学用途|等效参数/,'等效声学参数','声学用途决定模型是否参与求解。更高的吸声使反射更弱，更高的 TL 使透过声更弱。','三带中心为 125、1000、4000 Hz。投影只替换反射点，不会产生新的反射几何面。'],
 [/专业详情|进程资源|实验记录/,'实验记录与资源','开启实验才会记录任务。附加采样读取当前宿主和引擎的工作集、线程与 CPU 时间，默认关闭。','工作集和 JS 堆是不同口径。CPU 为进程累计毫秒数，不能直接当作百分比；平均任务耗时包含本地传输。'],
 [/仰角|方位|俯仰/,'方向与角度','水平转向改变朝向，垂直角度越大越向上。检查听音区是否位于主波束内。','方位角以 −Y 为 0°，+X 为 90°，角度按度输入。'],
 [/探针|空间声场|热力图|切片|格点/,'切片、探针与覆盖差','在一个平面上比较空间强弱。探针读取单点；固定色标后移动切片，检查低谷是否持续。','P90−P10 由有效正能量格点计算，越大说明分布越不均匀。格点间距为 (轴长−0.3)/(n−1) m。'],
 [/收敛|扫描参数|计算日志/,'参数扫描与计算成本','只改变一个参数并比较结果。极差变小常提示读数更稳定。','同一场景的重复结果可以复用缓存。种子扫描反映数值波动，不等价于真实物理误差。'],
 [/Pa\/FS|参考 RMS/,'声压标定','把数字振幅换算为物理声压。系数加倍时同一录音的预测声级增加约 6 dB。','用同增益、同通道参考录音校准。Pa/FS 为每满量程单位对应的帕斯卡，RMS 为均方根。'],
 [/窗口 ms|时长 s|起点 s/,'分析时间范围','起点避开准备噪声。窗口越长，读数越平滑，也更容易错过短峰。','录音起点和时长用秒，分析窗用毫秒。对比时使用相同时间范围。'],
 [/输入声道|循环/,'音频播放','选择连接测量麦克风的通道。循环重复播放所选片段，使用前先调低音量。','左右通道可能有不同的校准系数。循环不改变声场求解。'],
 [/线程/,'并行线程','线程较多可能加速大任务，也会占用更多 CPU。试听卡顿时调低。','1–8 为上限，实际并行度受硬件和任务规模限制。'],
 [/一阶|二阶/,'镜面反射','一阶反射经过一次表面，二阶经过两次。逐阶启用可以比较早期声场。','阶数增加会增加路径数，不代表已模拟全部混响。'],
 [/透视|路径投影/,'视图辅助','透视帮助观察远近，路径投影帮助定位反射点。测距请以坐标为准。','显示切换不改变模型坐标或声学计算。'],
 [/墙|地面|天花板/,'房间表面','为对应表面分配材料。增大吸声通常降低反射能量。比较装修方案时逐面替换。','局部贴片可覆盖反射点吸声，散射仍使用整面设置。'],
 [/可信度|证据类型|数据来源|适用条件/,'数据证据','查验测试方法、安装方式和频率范围。可信度越高代表填写者越有把握。','0–1 为主观标记，不是统计置信区间，不参与能量计算。'],
 [/名称|材料 ID/,'名称与标识','名称用于识别对象，材料 ID 用于关联表面。更换材料后核对墙面引用。','文字标识没有大小关系，也不改变声压。'],
 [/种子/,'随机种子','固定种子有助复现统计路径。改变种子检查结果波动。','整数大小与精度无单调关系。'],
 [/响应窗|起点|样本|双耳/,'脉冲响应','响应窗越长可观察越晚的反射。比较两次结果应统一起点，避免把直接声切掉。','48 kHz 下每毫秒 48 样本。双耳结果按左右耳分别记录。'],
 [/阈值/,'覆盖阈值','提高门槛后达标面积通常减小。比较方案时使用相同参考源和阈值。','相对 dB，不能替代绝对 SPL 测量。'],
 [/图层|音量/,'显示与试听','提高图层浓度使热图更显眼。提高音量增加试听响度，请从低音量开始。','两者都不改变求解结果。'],
 [/频率|频带|Hz/,'频率','频率越高，波长越短。处理低频峰谷时单独比较低频带。','单位 Hz，波长为声速除以频率。'],
 [/声速|速度/,'声速','声速越高，相同距离到达时间越短。对齐实测脉冲前核对温度。','m/s，传播时间为距离除以声速。'],
 [/相位|延时|延迟/,'相位与延时','延时会改变多源叠加的峰谷位置。对齐两只音箱时逐频率复核。','相差 180° 且等幅时理想相消。相位随时间和频率周期变化。'],
 [/功率|灵敏度/,'电功率与灵敏度','同一线性音箱功率加倍约提高 3 dB，超过线性范围时不成立。','1 W/1 m 与 2.83 V/1 m 基准需区分，后者依赖阻抗。'],
 [/DRR|C50|C80|D50|EDT|T20/,'清晰度与衰减','较高的清晰度通常意味着早到能量占比更大。比较语音选 50 ms，音乐选 80 ms。','DRR 为直达与反射能量比。D50 是前 50 ms 能量占比，EDT 与 T20 依赖不同衰减区间拟合。'],
 [/散射/,'散射率','反射中向不同方向扩散的能量份额。增大时镜面分量减少。比较粗糙墙面时调整，不能替代吸声。','无量纲，0–1，作用于未吸收能量。'],
 [/吸声|α/,'吸声','材料消耗入射能量的比例。越大通常衰减越快。处理拖尾时逐频带比较。','α 范围 0–0.98，三带为 125、1000、4000 Hz。'],
 [/空气|湿度|气压|温度/,'空气与气象','长距离高频传播对气象更敏感。升温通常提高声速。固定衰减越大，远处越弱。复现实验时保持环境一致。','温度 °C，相对湿度 %，气压 kPa，固定衰减 dB/m。湿度影响随频率改变。'],
 [/统计|射线|采样|格数|网格/,'计算精度','网格越密，越能分辨局部变化。射线越多通常波动越小。先粗查再加密复算。','每轴 n 点对应 n² 个平面格点。统计路径应更换种子检查收敛。'],
 [/反射|阶数|算法/,'反射路径','阶数代表声音弹回的次数。增加阶数会纳入更多晚到路径，也增加计算成本。比较直达与早期反射时逐阶开启。','镜像法描述镜面路径，有限阶响应不能代表完整混响尾部。'],
 [/朝向|俯仰|覆盖|指向/,'指向性','覆盖角越小，能量越集中。调整音箱朝向后检查听音区边缘。','偏航 0° 指向 −Y，90° 指向 +X，俯仰向上为正。'],
 [/增益|声级|SPL|声压/,'声压与多源叠加','提高增益会提升该源电平。多源相位不同可能局部抵消。逐源静音比较，未标定时只比较相对变化。','声压级为 20 log₁₀(p rms / 20 µPa)。相对 dB 无法直接用于听力安全判定。'],
 [/透射|TL/,'透射损失','数值越大，穿过隔断的声音越弱。比较屏障材料时检查各频段。','单位 dB，压力比 10^(−TL/20)，此模型忽略绕射。'],
 [/尺寸|宽|长|高|坐标|^[XYZ]/,'位置与尺寸','房间越大，反射通常越晚到达。调整声源和听点时先核对朝向，再比较距离变化。','单位 m，X 向右、Y 向后、Z 向上。'],
 [/探针|热力图/,'热力图与探针','颜色展示切片上的空间差异。探针读单点。比较摆位时固定色标，移动听点复核峰谷。','色标上限增大时同一颜色对应的读数可能改变。区域平均应在能量域计算。'],
 [/混响|RT60|衰减/,'混响与清晰度','拖尾越长，连续语音越容易互相遮蔽。比较吸声前后各频段，结合听感判断。','Eyring 估算依赖扩散场。C50 为前 50 ms 与后续能量之比，单位 dB，越高通常语音越清晰。']
]
const d=document.createElement('dialog')
d.id='termsDB'
d.innerHTML='<button style="float:right">关闭</button><h2>声学参数指南</h2><p>查阅单位、调整建议与适用条件。聚焦参数后按 F1 可直接查阅。</p><input aria-label="搜索声学术语" type="search" placeholder="搜索 RT60、声压、相位…"><output></output><section></section>'
const find=d.querySelector('input')
const depth=document.createElement('button')
depth.type='button';depth.id='guideLevel';depth.setAttribute('aria-pressed','false')
function level(pro){
 d.classList.toggle('simpleGuide',!pro);depth.textContent=pro?'收起技术说明':'展开技术说明'
 depth.setAttribute('aria-pressed',String(pro))
}
depth.onclick=()=>level(d.classList.contains('simpleGuide'))
find.after(depth)
function lookup(){
 let count=0
 for(const row of d.querySelectorAll('details')){
  row.hidden=!row.textContent.toLowerCase().includes(find.value.trim().toLowerCase());if(!row.hidden)count++
 }
 d.querySelector('output').textContent=count?'匹配 '+count+' 项':'尝试更短的词，或清空关键词。'
}
find.oninput=lookup
document.body.append(d)
d.querySelector('button').onclick=()=>d.close()
for(const [,name,plain,tech] of terms){
 const row=document.createElement('details')
 for(const [tag,text] of [['summary',name],['p',plain],['small',tech]]){
  const el=document.createElement(tag);el.textContent=text;row.append(el)
 }
 d.querySelector('section').append(row)
}
function explain(i){
 if(d.open)return
 find.value='';lookup();level($('tier').value==='pro')
 const rows=d.querySelectorAll('details')
 rows.forEach((r,j)=>r.open=j===i)
 d.showModal();d.scrollTop=0;rows[i]?.scrollIntoView({block:'nearest'})
}
function help(parent,i){
 const b=document.createElement('button');b.className='termHelp';b.type='button';b.textContent='?'
 b.setAttribute('aria-label',i<0?'声学参数指南':terms[i][1]+'帮助')
 b.onclick=e=>{e.preventDefault();e.stopPropagation();explain(i)}
 if(parent.tagName==='LABEL'&&parent.querySelector('input,select'))parent.insertBefore(b,parent.querySelector('input,select'));else parent.append(b)
}
help(document.querySelector('header'),-1)
const targets={arrayQuery:'搜索听点',findMat:'参考材料',mSearch:'参考材料',pcmMode:'原文件读数',projectTitle:'名称',tier:'使用模式',mode:'读数模式',plane:'切面',fixed:'切面',higher:'镜像',path:'反射点选择',source:'路径声源',rx:'听点选择',stim:'模拟信号',finish:'装修方式',opacity:'透明度',manipulate:'场景工具',sourceMap:'切片声源',tgoal:'优化目标',scanValues:'取值序列'}
const floating=document.createElement('button')
floating.id='fieldGuide';floating.className='termHelp';floating.type='button';floating.textContent='?';floating.hidden=true
let field,hideTimer
function hide(){clearTimeout(hideTimer);floating.hidden=true;field=null}
function show(n){
 if(!n||n===floating)return
 if(!n.dataset?.glossary||n.closest('label')?.querySelector('.termHelp')||d.open)return hide()
 const i=+n.dataset.glossary,box=n.getBoundingClientRect()
 const host=n.closest('dialog')||document.body
 field=n;clearTimeout(hideTimer)
 if(floating.parentElement!==host)host.append(floating)
 floating.setAttribute('aria-label',terms[i][1]+'帮助')
 floating.style.top=Math.min(innerHeight-26,Math.max(2,box.top-12))+'px'
 floating.style.left=Math.min(innerWidth-27,Math.max(3,box.right-16))+'px'
 floating.hidden=false
}
floating.onclick=e=>{e.preventDefault();const i=field?.dataset.glossary;hide();if(i!=null)explain(+i)}
document.addEventListener('focusin',e=>show(e.target))
document.addEventListener('pointerover',e=>{
 if(e.target===floating){clearTimeout(hideTimer);return}
 if(e.target.matches('select,input'))show(e.target)
 else if(!floating.hidden){clearTimeout(hideTimer);hideTimer=setTimeout(hide,180)}
})
document.addEventListener('scroll',hide,true)
document.addEventListener('keydown',e=>{
 if(e.key!=='F1'||d.open)return
 e.preventDefault();const i=e.target.dataset?.glossary;hide();explain(i==null?-1:+i)
})
function scan(){
 document.querySelectorAll('label:not([data-guide])').forEach(l=>{
  if(!l.querySelector('input,select'))return
  const raw=Array.from(l.childNodes).filter(n=>n.nodeType===3).map(n=>n.textContent).join('')||l.textContent
  const label=/Hz/.test(raw)&&l.closest('.fields')?(l.parentElement.previousElementSibling?.textContent||'')+' '+raw:raw
  let i=terms.findIndex(([re])=>re.test(label))
  if(/吸声|TL|透射|覆盖角|增益/.test(label))i=terms.findIndex(([re])=>re.test(label.replace(/\d+\s*k?Hz/g,'')))
  const input=l.querySelector('input,select')
  if(input.id==='transportMode')i=terms.findIndex(([re])=>re.test('输运'))
  if(input.id==='heat3')i=terms.findIndex(([re])=>re.test('观看切片'))
  if(i>=0){l.dataset.guide='1';input.dataset.glossary=i;help(l,i)}
 })
 document.querySelectorAll('input:not([data-glossary]):not([type=file]):not([type=button]),select:not([data-glossary])').forEach(n=>{
  if(n.closest('#termsDB'))return
  const word=targets[n.id]||(n.closest('#labHistory')?'实验记录':n.closest('#registry')?'数据条目':n.closest('#gallery')?'成品模板':n.getAttribute('aria-label')||n.placeholder)
  if(!word)return
  const i=terms.findIndex(([re])=>re.test(word))
  if(i<0)return
  n.dataset.glossary=i;n.setAttribute('aria-keyshortcuts','F1')
  if(!n.title)n.title=terms[i][1]+' · 按 F1 查看说明'
 })
}
for(const [selector,key] of [['.center h2','空间声场'],['.right h2','相对声级'],['#labHistory h2','实验记录'],['#labHistory label','专业详情']]){
 const el=document.querySelector(selector)
 if(el&&el.tagName!=='LABEL')help(el,terms.findIndex(([re])=>re.test(key)))
}
for(const [id,key] of [['rtValue','RT60'],['metricText','C50'],['modal','刚壁'],['jobNote','计算日志'],['transportRead','输运']]){
 const el=document.getElementById(id);if(!el)continue
 const holder=document.createElement('span');el.before(holder);help(holder,terms.findIndex(([re])=>re.test(key)))
}
let queued=false
new MutationObserver(records=>{
 if(!queued&&records.some(r=>[...r.addedNodes].some(n=>n.nodeType===1&&(n.matches('label,select,input')||n.querySelector('label,select,input'))))){
 queued=true;requestAnimationFrame(()=>{queued=false;scan()})
 }
}).observe(document.body,{childList:true,subtree:true})
scan()
})()



