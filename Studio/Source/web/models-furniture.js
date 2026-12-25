'use strict'
;(()=>{
 const {sin,cos,PI,pow,abs}=Math
 const both=[-1,1]
 function make(id,fn){MeshKit.define(id,g=>{
  const {box,post,cyl,many,ring,curve,tube,rich,fine,seq,arc,smooth,prism,cushion,oval,surface,lathe,turnZ,turnX,N,M,tau}=g
  const foot=(x,y,h,c='walnut',flare=.04,r=.022)=>{for(const a of both)for(const b of both)post([a*(x+flare),b*(y+flare),.01],[a*x,b*y,h],r,c,r*1.22,fine?9:5)}
  const panel=(z,w,d,h,c)=>box(0,0,z,w,d,h,c,.04)
  const pillow=(x,y,z,c,angle=0)=>cushion(x,y,z,.22,.27,.38,c,.61,.29,angle)
  const plank=(pts,z,t,col,side)=>prism(smooth(pts,M),z,z+t,col,'z',true,side||col)
  const seam=(x,y,z,w,d,col)=>{if(fine)tube(g.rounded(x,y,w,d,.068,M).map(([u,v])=>[u,v,z]),.007,col,true)}
  fn({...g,foot,panel,pillow,plank,seam})
 })}
 make('chair',({post,cushion,curve,tube,foot,fine})=>{
  foot(.35,.32,.45,'walnut',.09,.038)
  cushion(0,-.015,.504,.98,.97,.148,'teal')
  for(const x of [-.397,.397])post([x,.305,.39],[x,.44,.93],.035,'walnut')
  cushion(0,.4,.811,1,.183,.389,'aqua',.38,.13)
  if(fine)curve([[-.45,.36,.97],[0,.44,.996],[.45,.36,.97]],.016,'sea')
 })
 make('sofa',({cushion,box,foot,pillow,seam,fine})=>{
  foot(.405,.34,.14,'walnut',.015,.024)
  cushion(0,0,.22,.986,.986,.29,'petrol',.34)
  cushion(0,.38,.61,.988,.21,.7,'sea',.27,.1)
  for(const x of both){
   cushion(x*.448,-.04,.475,.116,.92,.55,'teal',.34)
   cushion(x*.199,-.09,.42,.39,.778,.207,'aqua',.32)
   cushion(x*.198,.258,.733,.392,.243,.54,'teal',.42,.17)
   seam(x*.199,-.09,.43,.386,.774,'sage')
  }
  if(fine){pillow(-.26,.023,.68,'ochre',.31);pillow(.275,.044,.674,'linen',-.34)}
 })
 make('bed',({box,cushion,foot,fine,many})=>{
  foot(.416,.396,.175,'walnut',.004,.025)
  box(0,0,.29,1,.997,.355,'walnut',.04)
  cushion(0,0,.568,.984,.973,.312,'linen',.29)
  cushion(0,-.135,.701,1,.73,.246,'ocean',.28)
  cushion(0,.16,.835,1,.134,.094,'ice',.42)
  for(const x of both)cushion(x*.237,.357,.86,.425,.237,.26,'white',.56,.07,.07*x)
  if(fine)many(8,(_,t)=>box(-.403+t*.806,-.138,.825,.005,.438,.003,'blue'))
 })
 make('crescent',({surface,seq,arc,band,cushion,tube,prism,turnZ,rich,fine,N,pi})=>{
  const outline=(r,y,t)=>[r*sin(t),y+.88*r*cos(t)]
  const arcSlab=(inside,outside,from,to,z,h,col)=>{
   const rings=[[-.03,.08],[.01,.23],[.01,.77],[-.03,.98],[-.18,1],[-.83,1],[-.982,.98],[-1,.8],[-1,.21],[-.98,.04],[-.82,0],[-.18,0]]
   const rows=seq(N+1,j=>{
    const t=from+(to-from)*j/N
    return rings.map(([v,l])=>[...outline(outside+(outside-inside)*v,-.56,t),z+l*h])
   })
   surface(rows,col,true)
   for(const row of [rows[0],rows.at(-1)])for(let k=1;k<row.length-1;k++)gcap(row[0],row[k],row[k+1],col)
  }
  function gcap(a,b,c,col){surface([[a,b],[c,c]],col,false,false,false)}
  arcSlab(.39,.922,-1.16,1.16,.018,.158,'walnut')
  arcSlab(.348,.984,-1.17,1.17,.143,.265,'sea')
  arcSlab(.847,1,-1.18,1.18,.32,.666,'teal')
  for(let k=0;k<3;k++){
   const a=-1.165+k*.777
   arcSlab(.334,.847,a,a+.765,.363,.224,'aqua')
  }
  if(fine)for(const sign of both)cushion(sign*.47,-.085,.72,.278,.22,.34,sign>0?'ochre':'linen',.54,.2,-sign*.64)
 })
 make('sectional',({cushion,box,post,foot,seam,fine})=>{
  for(const [x,y] of [[-.425,.423],[.034,.423],[.423,.423],[-.425,.055],[.084,.055],[.211,-.431],[.429,-.431]])post([x,y,0],[x,y,.165],.018,'coal')
  for(const [x,y,w,d] of [[-.17,.244,.66,.5],[.326,0,.33,.99]]){
   cushion(x,y,.243,w,d,.318,'walnut',.18)
   for(const s of (w>.4?[-.321,.001]:[x]))cushion(s,y-.038,.404,.31,d-.073,.238,'sand',.31)
  }
  for(const x of [-.333,0,.333])cushion(x,.406,.669,.323,.155,.666,'linen',.39,.086)
  for(const x of [-.476,.476])cushion(x,.224,.502,.064,.434,.548,'sand',.37)
  if(fine){cushion(.31,.23,.695,.152,.112,.356,'terracotta',.45,.14,-.23);cushion(-.35,.226,.697,.16,.106,.374,'sage',.5,.2,.3)}
 })
 make('chaise',({smooth,surface,curve,post,cushion,M,rich})=>{
  const profile=smooth([[-.48,.368],[-.338,.49],[-.04,.349],[.146,.356],[.306,.75],[.42,.956]],M,false)
  for(const x of [-.408,.408]){
   curve([[x,-.448,.04],[x,-.32,.44],[x,.29,.658],[x,.415,.028],[x,-.446,.028]],.024,'walnut')
   curve(profile.filter((p,i)=>i%M===0).map(([y,z])=>[x,y,z-.036]),.017,'walnut')
  }
  surface(profile.map(([y,z])=>[[-.488,y,z],[-.453,y,z+.057],[0,y,z+.04],[.453,y,z+.057],[.488,y,z],[.449,y,z-.056],[-.449,y,z-.056]]),'sea',true)
  cushion(0,.312,.839,.745,.14,.162,'sand',.79,.11)
  for(const y of [-.4,.37])post([-.412,y,.043],[.412,y,.043],.024,'walnut')
 })
 make('egg',({surface,seq,N,pi,cushion,lathe,curve,post})=>{
  lathe(0,0,0,[[.36,0],[.355,.031],[.128,.055],[.05,.129],[.044,.25]],'slate')
  const bowl=seq(N+1,i=>{
   const u=i/N,phi=(.56+u*.89)*pi,r=Math.sin(u*pi)**.6
   return seq(N+1,j=>{
    const v=(j/N-.5)*pi*1.36
    return [.524*r*sin(v),.529*r*cos(v)-.084+.164*(u-.5),.217+u*.789-.154*(1-cos(v))*u*r]
   })
  })
  surface(bowl,'ocean')
  for(const i of [0,N])gEdge(i)
  function gEdge(i){curve(bowl.filter((p,j)=>j%2===0).map(row=>row[i]),.015,'ice')}
  cushion(0,-.139,.359,.834,.739,.198,'ice',.55)
  cushion(0,.181,.589,.754,.253,.579,'blue',.65,.37)
 })
 make('butterfly',({seq,surface,curve,post,tube,N})=>{
  const cloth=seq(N+1,i=>{
   const u=2*i/N-1
   return seq(N+1,j=>{
    const v=2*j/N-1
    return [.496*v*(.74+.26*u*u),.477*u,.314+.192*v*v+.247*u+.236*u*u+.013*sin(4*u)]
   })
  })
  surface(cloth,'terracotta')
  const edges=[cloth[0],cloth.at(-1),cloth.map(v=>v[0]),cloth.map(v=>v.at(-1))]
  for(const path of edges)tube(path,.014,'edge')
  for(const sign of both){
   const a=sign===1?N:0
   curve([cloth[0][a],[sign*.205,.063,.024],[sign*.379,.431,.022],[sign*.379,.448,.29],cloth.at(-1)[a]],.018,'coal')
   curve([[sign*.418,-.395,.018],[sign*.42,.29,.22],[sign*.458,.43,.658],cloth.at(-1)[a]],.018,'coal')
   post([sign*.418,-.395,.018],[sign*.379,.431,.022],.014,'coal')
  }
  for(const sign of both)post([sign*.362,.417,.048],[-sign*.455,.46,.846],.014,'coal')
 })
 make('taskChair',({cyl,post,many,cushion,box,curve,turnZ,rich,fine})=>{
  cyl(0,0,.208,.053,.334,'steel')
  cyl(0,0,.167,.072,.19,'slate')
  many(5,i=>turnZ(i*72,[0,0,0],()=>{
   post([0,0,.124],[0,.435,.073],.04,'coal',.031)
   cyl(0,.434,.043,.058,.092,'rubber','x',.058,10)
  }))
  cushion(0,-.06,.393,.802,.784,.132,'slate',.36)
  for(const x of [-.392,.392]){
   post([x,0,.351],[x,.04,.59],.024,'steel')
   box(x,-.03,.588,.108,.35,.039,'coal',.042)
  }
  curve([[0,.234,.34],[0,.403,.419],[0,.365,.746],[0,.429,.955]],.045,'coal')
  cushion(0,.318,.659,.727,.124,.427,'coal',.42,.14)
  cushion(0,.258,.665,.66,.102,.372,'slate',.46,.14)
  cushion(0,.186,.547,.6,.139,.107,'teal',.46)
  cushion(0,.348,.934,.499,.156,.132,'rubber',.47)
  if(fine)many(5,(_,v)=>box(0,.201+.032*v,.639+.143*v,.545,.007,.005,'mesh'))
 })
 make('pouf',({cushion,ring,surface,seq,N,tau,fine})=>{
  const contour=t=>[.482*cos(t)+.045*cos(2*t),.484*sin(t)-.057*cos(3*t)]
  surface(seq(N/2+1,i=>{
   const t=Math.PI*(i*2/N-.5),r=pow(Math.max(0,cos(t)),.43)
   return seq(N,(_,u)=>{const [x,y]=contour(tau*u);return [r*x,r*y,.5+.5*Math.sign(t)*pow(abs(sin(t)),.43)]})
  }),'rose',true)
  if(fine)gTrim()
  function gTrim(){const a=seq(N,(_,u)=>contour(tau*u));surface([.473,.499].map(z=>a.map(([x,y])=>[1.005*x,1.005*y,z])),'plum',true)}
 })
 make('cinemaSeat',({box,post,cushion,curve,cyl,ring})=>{
  for(const x of [-.44,.44]){
   box(x,0,.328,.097,.446,.576,'rubber',.038)
   box(x,.01,.048,.144,.657,.096,'black',.046)
   cushion(x,-.011,.612,.133,.729,.081,'plum',.34)
   ring(x,-.236,.652,.041,.011,'coal')
  }
  cushion(0,-.069,.406,.783,.72,.174,'brick',.37)
  cushion(0,.334,.652,.827,.248,.702,'plum',.36,.15)
  cushion(0,.204,.658,.734,.145,.55,'rouge',.47,.16)
  cushion(0,.197,.914,.638,.131,.128,'brick',.5,.12)
 })
 make('barStool',({post,ring,cyl,lathe})=>{
  for(const x of both)for(const y of both)post([x*.36,y*.36,0],[x*.23,y*.23,.924],.041,'walnut',.06)
  ring(0,0,.323,.437,.021,'brass')
  lathe(0,0,0,[[0,.864],[.4,.864],[.49,.907],[.5,.988],[.426,1],[.284,.975],[0,.958]],'oak')
 })
 make('swing',({curve,tube,ring,cushion,cyl,post,seq,N,pi,tau,fine,many})=>{
  ring(0,0,.027,.465,.028,'slate')
  curve([[0,.428,.031],[0,.486,.592],[0,.42,.819],[0,.234,.952],[0,.005,.982]],.029,'coal')
  post([0,.005,.974],[0,.005,.849],.016,'brass')
  const ribs=fine?13:7
  many(ribs,(_,q)=>{
   const a=(q-.5)*4.05
   tube(seq(N+1,i=>{const u=i/N,t=pi*u;return [.426*sin(a)*sin(t),.358*cos(a)*sin(t)-.04,.866-.687*u]}),.011,'oak')
  })
  many(6,(_,q)=>{
   const u=.16+.71*q
   tube(seq(N+1,i=>{const a=(i/N-.5)*4.05;return [.426*sin(a)*sin(pi*u),.358*cos(a)*sin(pi*u)-.04,.866-.687*u]}),.009,'honey')
  })
  cushion(0,-.073,.315,.745,.666,.219,'linen',.51)
  cushion(0,.113,.512,.578,.278,.36,'sage',.63,.3)
 })
 make('table',({box,foot,panel,post})=>{
  foot(.39,.34,.925,'slate',.035,.031)
  box(0,.364,.822,.849,.043,.152,'walnut')
  panel(.945,1,1,.11,'maple')
 })
 make('kidney',({plank,post})=>{
  const p=[[-.482,.205],[-.43,-.202],[-.204,-.423],[.039,-.263],[.395,-.314],[.485,.046],[.33,.383],[-.093,.482]]
  plank(p,.853,.147,'honey','walnut')
  for(const [x,y] of [[-.299,-.172],[-.144,.279],[.323,.02]])post([1.28*x,1.28*y,.012],[x,y,.87],.024,'walnut',.049)
 })
 make('tulip',({lathe,cyl})=>{
  lathe(0,0,0,[[0,0],[.268,0],[.285,.025],[.282,.045],[.2,.067],[.107,.12],[.073,.196],[.044,.52],[.071,.79],[.138,.887],[.247,.929]],'linen')
  cyl(0,0,.955,.48,.078,'maple','z',.5)
 })
 make('nest',({plank,post,seq,tau})=>{
  for(const [x,y,z,w,d,c] of [[-.15,.123,.97,.355,.367,'oak'],[.25,-.166,.695,.226,.301,'sage']]){
   const f=t=>[x+w*(.97+.16*sin(3*t))*cos(t),y+d*(.97+.16*sin(3*t))*sin(t)]
   plank(seq(15,i=>f(tau*i/15)),z-.1,.1,c)
   for(const t of [.5,2.6,4.7])post([x+.7*w*cos(t),y+.7*d*sin(t),.01],[x+.55*w*cos(t),y+.55*d*sin(t),z-.09],.022,'edge',.029)
  }
 })
 make('mixDesk',({prism,box,turnZ,many,fine})=>{
  const p=[[-.496,.252],[-.339,.476],[.339,.476],[.496,.252],[.487,-.426],[.303,-.502],[.234,-.212],[-.234,-.212],[-.303,-.502],[-.487,-.426]]
  prism(p,.877,1,'walnut')
  prism(p.map(([a,b])=>[a*.964,b*.953]),.996,1.013,'slate')
  for(const n of both){
   turnZ(n*13,[n*.365,.031,0],()=>{
    box(0,0,.443,.177,.677,.865,'edge',.025)
    many(fine?6:3,(i,t)=>box(0,-.343,.137+t*.593,.147,.019,fine?.077:.151,'coal'))
    if(fine)many(5,(i,t)=>box(-.049,-.36,.247+t*.148,.014,.011,.021,i%2?'signal':'led'))
   })
  }
  box(0,.318,.615,.615,.043,.455,'coal')
 })
 make('counter',({band,post,many,fine})=>{
  const a=-2.75,b=-.392
  band(0,.49,.502,.955,.12,.055,.884,a,b,'teal')
  band(0,.49,.522,.989,.168,.911,.089,a-.045,b+.045,'maple')
  band(0,.49,.51,.958,.15,.01,.078,a,b,'brass')
  many(fine?29:15,(_,u)=>{
   const t=a+(b-a)*u,x=.506*cos(t),y=.49+.96*sin(t)
   post([x,y,.087],[x,y,.92],.009,'honey',.009,5)
  })
 })
 make('liveEdge',({plank,post,curve,fine})=>{
  const p=[[-.486,.414],[-.503,.045],[-.481,-.458],[-.311,-.486],[-.169,-.402],[.037,-.479],[.286,-.423],[.477,-.478],[.48,.462],[.243,.418],[.193,.489],[-.018,.446],[-.287,.504]]
  plank(p,.886,.11,'honey','walnut')
  for(const x of [-.323,.323]){
   for(const y of both)post([x,.413*y,.023],[x,.258*y,.912],.029,'coal')
   post([x,-.413,.023],[x,.413,.023],.028,'coal')
  }
  if(fine)for(const u of [-.22,.201])curve([[-.42,u,.997],[-.2,u+.03,.997],[.138,u-.03,.997],[.418,u+.051,.997]],.003,'oak')
 })
 make('lectern',({box,prism,smooth,turnX,post})=>{
  box(0,.04,.04,.853,.719,.08,'walnut',.052)
  const side=[[-.229,.064],[.28,.064],[.319,.172],[-.08,.636],[-.021,.917],[-.379,.907],[-.414,.704],[.006,.151]]
  prism(side,-.286,.286,'oak','x',false,'walnut')
  turnX(13,[0,0,.897],()=>{box(0,0,0,1,.872,.061,'maple',.04);box(0,-.406,.054,.866,.046,.063,'walnut')})
 })
 make('spiralShelf',({band,cyl,many,box,turnZ})=>{
  cyl(0,0,.04,.39,.08,'walnut')
  cyl(0,0,.495,.065,.97,'brass')
  many(8,(i,t)=>turnZ(i*52,[0,0,.14+t*.8],()=>{
   band(0,0,.49,.49,.445,0,.034,-1.02,1.02,i%2?'honey':'oak',9)
   box(.12,0,-.028,.16,.079,.06,'brass')
  }))
 })
 make('vinylCab',({box,foot,many,fine,turnZ})=>{
  foot(.397,.32,.23,'walnut',.043,.024)
  for(const z of [.238,.94])box(0,0,z,.998,1,.106,'oak',.026)
  box(0,.445,.578,.944,.063,.65,'edge')
  for(const x of [-.48,-.184,.18,.48])box(x,0,.584,.034,.99,.65,'walnut')
  box(0,-.45,.57,.323,.084,.54,'honey',.03)
  box(0,-.503,.812,.089,.023,.027,'brass')
  for(const sign of both)many(fine?12:5,(i,t)=>box(sign*.329+.21*(t-.5),-.022,.568,fine?.016:.04,.86,.523+.061*sin(i),['coal','brick','petrol','linen','ink'][i%5]))
 })
 make('archCab',({prism,arc,box,cyl,post,tube,N,fine})=>{
  const path=[[.494,.04],...arc(0,.74,.494,.265,N/2,0,PI,false),[-.494,.04]]
  prism(path,-.436,.5,'walnut','y')
  const pane=path.map(([x,z])=>[x*.884,.118+.816*z])
  prism(pane,-.459,-.441,'sea','y')
  for(const z of [.242,.475,.69])box(0,-.466,z,.878,.024,.019,'honey')
  for(const x of [-.036,.036]){
   box(x,-.47,.481,.029,.029,.886,'oak')
   cyl(x*1.88,-.496,.466,.02,.096,'brass')
  }
  if(fine)tube(arc(0,.72,.436,.221,N,0,PI,false).map(([x,z])=>[x,-.461,z]),.015,'honey')
 })
 make('cabinet',({box,foot,post})=>{
  foot(.414,.333,.103,'edge',.02)
  box(0,0,.529,1,.93,.942,'oak',.043)
  for(const x of both){
   box(x*.241,-.462,.527,.464,.064,.875,x>0?'sand':'maple',.017,'y')
   post([x*.06,-.51,.402],[x*.06,-.51,.66],.014,'brass')
  }
 })
 make('shelf',({box,many,fine})=>{
  for(const x of both)box(x*.476,0,.5,.05,.998,1,'walnut')
  for(const z of [0,.247,.496,.747,.975])box(0,0,z+.012,.96,.98,.025,'oak')
  box(0,.467,.5,.95,.056,.98,'edge')
  for(let i=0;i<4;i++)many(fine?11:5,(j,t)=>{
   const h=.115+.068*abs(sin(j*2.71+i))
   box(-.397+t*.794,-.001,i*.247+.026+h/2,fine?.076:.168,.695+.161*sin(i*2+j),h,['brick','linen','teal','ice','ochre','petrol','walnut'][(i*3+j)%7])
  })
 })
 make('rack',({box,many,fine,cyl})=>{
  box(0,0,.5,1,.95,1,'rubber',.046)
  many(6,(i,t)=>{
   const z=.106+t*.785
   box(0,-.483,z,.913,.046,.134,i%2?'slate':'coal')
   box(-.158,-.513,z,.377,.013,.047,'black')
   box(-.183,-.527,z,.225,.014,.018,i%3?'led':'signal')
   if(fine)for(const x of [.171,.293])cyl(x,-.517,z,.041,.062,'chrome','y')
  })
 })
})()
