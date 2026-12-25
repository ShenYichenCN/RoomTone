'use strict'
;(()=>{
 const {sin,cos,PI}=Math
 const both=[-1,1]
 function make(name,design){MeshKit.define(name,g=>{
  const {N,M,fine,rich,seq,tau,box,cyl,disk,ring,curve,post,lathe,surface,many,prism,tube,arc,turnX}=g
  const emitter=(x,y,z,rx,rz,color='mesh',dome='black',depth=.041)=>{
   // Front baffle faces −Y. Elliptical in normalized model space, round in metres.
   const profile=[[1,0],[.99,.39],[.91,.48],[.86,.365],[.782,.532],[.713,.398],[.295,-.01],[.251,.128],[.196,.237],[.095,.312],[.002,.331]]
   const ringRow=([r,t])=>seq(N,(_,q)=>[x+rx*r*cos(q*tau),y-depth*t,z+rz*r*sin(q*tau)])
   const rows=profile.map(ringRow)
   surface(rows,(i,j)=>['coal','slate','coal','black','rubber',color,dome,dome,dome,dome][j],true)
   if(rich&&rx>.22)for(const s of both)for(const u of both)disk(x+rx*.659*s,y-depth*.52,z+rz*.659*u,rx*.046,rz*.046,.007,'steel','y')
  }
  const knob=(x,y,z,r,rz=r,col='chrome')=>{
   disk(x,y,z,r*2,rz*2,.052,col,'y')
   if(fine)box(x,y-.028,z+.49*rz,r*.17,.007,rz*.83,'black')
  }
  const grille=(x,y,z,w,h,n,col='mesh')=>{
   box(x,y,z,w,.018,h,'rubber',.016,'y')
   many(fine?n:4,(i,t)=>box(x,y-.013,z+(t-.5)*.914*h,w*.954,.02,.44*h/(fine?n:4),col))
  }
  const keys=(x,y,z,w,d,n=12)=>{
   box(x,y,z-.026,w+.024,d+.018,.033,'coal')
   many(n,(i,t)=>{
    const a=x+w*((i+.5)/n-.5)
    box(a,y,z,w*.924/n,d,.047,'white')
    if(i<n-1&&![2,6].includes(i%7))box(a+.5*w/n,y+d*.172,z+.037,w*.531/n,d*.659,.059,'black')
   })
  }
  const stand=(z,x=0,y=0,col='coal')=>{
   cyl(x,y,z/2,.023,z,col,'z',.016)
   for(let i=0;i<3;i++){
    const a=i*tau/3+.5,end=[x+.455*cos(a),y+.442*sin(a),.021]
    post([x,y,.18],end,.018,col,.015,7)
    post([x,y,.054],[x*.45+end[0]*.55,y*.45+end[1]*.55,.092],.008,'steel',.008,6)
   }
   cyl(x,y,z*.68,.034,.038,'slate')
  }
  const meter=(x,y,z,w,h)=>{
   box(x,y,z,w,.034,h,'black',.018,'y')
   box(x,y-.021,z,w*.831,.014,h*.725,'glow',.01,'y')
   if(fine)post([x,y-.031,z-.353*h],[x+.199*w,y-.031,z+.181*h],.006,'brick')
  }
  const vent=(x,y,z,w,d,n=9)=>many(fine?n:3,(i,t)=>box(x-.44*w+t*.88*w,y,z,.47*w/(fine?n:3),d,.009,'black',.008))
  design({...g,emitter,knob,grille,keys,stand,meter,vent})
 })}
 make('speaker',({prism,rounded,emitter,box,cyl,fine})=>{
  prism([[-.462,-.418],[-.411,-.47],[.411,-.47],[.462,-.418],[.396,.449],[-.396,.449]],.082,1,'walnut')
  box(0,-.451,.545,.85,.067,.91,'coal',.038,'y')
  box(0,0,.048,1,1,.054,'rubber',.072)
  for(const x of both)for(const y of both)cyl(.393*x,.389*y,.04,.046,.083,'brass')
  for(const z of [.335,.62])emitter(0,-.488,z,.38,.13,'mesh','black')
  emitter(0,-.488,.849,.236,.08,'slate','brass')
  box(0,-.488,.153,.611,.025,.04,'black')
 })
 make('monitor',({cushion,emitter,disk,box})=>{
  cushion(0,.021,.504,1,.923,.989,'coal',.199)
  box(0,-.404,.496,.926,.14,.913,'rubber',.126,'y')
  emitter(0,-.477,.365,.438,.264,'linen','rubber')
  emitter(0,-.477,.769,.248,.149,'slate','black')
  disk(.317,-.485,.793,.037,.022,.03,'led','y')
 })
 make('sub',({box,emitter,cyl})=>{
  box(0,.041,.537,.997,.919,.926,'black',.056)
  box(0,-.422,.54,.957,.065,.875,'mesh',.041,'y')
  emitter(0,-.464,.537,.408,.409,'rubber','coal',.085)
  for(const a of both)for(const b of both)cyl(.384*a,.361*b,.052,.069,.104,'rubber')
 })
 make('amp',({box,knob,vent,meter,cyl})=>{
  box(0,.02,.493,.946,.933,.833,'slate',.019)
  box(0,-.462,.499,1,.076,.928,'steel',.031,'y')
  knob(.317,-.536,.508,.105,.308,'chrome')
  meter(-.09,-.513,.612,.28,.391)
  for(const x of [-.393,-.292])knob(x,-.509,.412,.03,.088,'coal')
  for(const x of [-.251,.251])vent(x,.039,.917,.337,.605,14)
  for(const a of both)for(const b of both)cyl(a*.392,b*.334,.055,.044,.109,'black')
 })
 make('horn',({box,emitter,surface,seq,N,tau,post,prism,cyl,fine})=>{
  box(0,.024,.323,.917,.93,.645,'walnut',.03)
  box(0,-.446,.319,.857,.047,.568,'edge',.021,'y')
  emitter(0,-.47,.328,.372,.24,'sand','coal',.047)
  const pipe=(z,t,r)=>seq(N,(_,q)=>{
   const f=a=>Math.sign(a)*Math.abs(a)**.54
   return [r*.5*f(cos(tau*q)),t,z+.158*r*f(sin(tau*q))]
  })
  const profile=[[.16,.34],[.2,.087],[.255,-.073],[.406,-.229],[.614,-.359],[.916,-.446],[1,-.47]]
  surface(profile.map(([r,y])=>pipe(.832,y,r)),'honey',true)
  surface(profile.map(([r,y])=>pipe(.832,y+.044,r*1.01)),'walnut',true)
  surface([pipe(.832,-.47,1),pipe(.832,-.426,1.01)],'brass',true)
  emitter(0,.327,.832,.093,.037)
  cyl(0,.316,.837,.104,.329,'coal','y')
  for(const x of both)post([x*.271,.024,.635],[x*.278,-.38,.713],.023,'brass')
 })
 make('orb',({oval,disk,emitter,lathe,post,ring})=>{
  oval(0,0,.571,1,1,.873,'linen')
  disk(0,-.375,.56,.693,.601,.079,'rubber','y')
  emitter(0,-.42,.56,.339,.297,'ocean','brass',.093)
  disk(0,-.482,.56,.113,.102,.026,'brass','y')
  lathe(0,0,0,[[.32,0],[.326,.041],[.163,.093],[.129,.195]],'slate')
 })
 make('lineArray',({turnX,prism,box,grille,post,cyl,many,fine})=>{
  many(6,(i,t)=>{
   const a=.936*t
   turnX(-4-t*28,[0,.06-.53*(1-cos(a)),.893-.837*sin(a)/sin(.934)],()=>{
    prism([[-.356,-.069],[-.356,.069],[.328,.056],[.328,-.055]],-.494,.494,'coal','x')
    grille(0,-.361,0,.937,.119,6,'slate')
    for(const k of both){
     box(k*.47,-.394,0,.031,.047,.13,'black')
     box(k*.496,.165,0,.033,.107,.136,'steel')
     if(fine)cyl(k*.516,.165,0,.019,.012,'brass','x')
    }
    box(0,-.399,0,.07,.017,.04,'black')
   })
  })
  for(const d of both)post([.467*d,-.28,.965],[.467*d,.392,.965],.028,'steel')
  post([-.48,-.217,.98],[.48,-.217,.98],.022,'steel')
 })
 make('columnPA',({box,cyl,emitter,many})=>{
  box(0,0,.114,1,1,.228,'rubber',.09)
  emitter(0,-.505,.114,.406,.083,'mesh','coal')
  cyl(0,.02,.44,.045,.453,'slate')
  box(0,.01,.802,.356,.31,.396,'coal',.061)
  many(7,(_,q)=>emitter(0,-.152,.64+q*.323,.117,.024,'slate','black'))
 })
 make('wedge',({prism,turnX,box,emitter})=>{
  prism([[-.48,.028],[.453,.028],[.478,.752],[.227,1],[-.48,.345]],-.49,.49,'coal','x')
  turnX(42,[0,-.141,.674],()=>{
   box(0,0,.01,.944,.855,.036,'slate',.031)
   turnX(-90,[0,0,.035],()=>emitter(-.117,0,0,.313,.379,'rubber','black',.082))
   box(.29,0,.049,.151,.626,.028,'black',.027)
  })
  for(const x of both)box(x*.493,.149,.263,.031,.344,.151,'mesh')
 })
 make('soundbar',({box,many,emitter,cyl})=>{
  box(0,.016,.494,1,.921,.922,'coal',.049)
  for(const s of both)box(.389*s,.051,.053,.093,.668,.105,'black')
  many(7,(i,t)=>emitter((t-.5)*.851,-.451,.495,i===3?.027:.032,i===3?.29:.351,'slate','rubber'))
  box(0,-.489,.095,.047,.023,.044,'led')
 })
 make('pendant',({lathe,ring,post,cyl,disk})=>{
  lathe(0,0,0,[[.021,.911],[.16,.835],[.333,.737],[.44,.59],[.493,.35],[.478,.16],[.425,.037],[.393,.004],[.378,.065],[.197,.147],[0,.159]],'teal')
  ring(0,0,.089,.441,.021,'brass')
  cyl(0,0,.046,.375,.028,'rubber')
  ring(0,0,.026,.237,.013,'mesh')
  ring(0,0,.927,.079,.022,'coal','y')
 })
 make('dualSub',({box,emitter,many,post})=>{
  box(0,0,.5,1,.982,.994,'rubber',.032)
  box(0,-.487,.501,.943,.038,.915,'mesh')
  for(const x of both)emitter(.236*x,-.512,.569,.218,.378,'coal','black',.073)
  box(0,-.516,.113,.829,.034,.066,'black')
  for(const x of [-.2,0,.2])box(x,-.537,.114,.016,.022,.067,'slate')
  for(const x of both)box(x*.497,.02,.687,.019,.339,.148,'black')
 })
 make('bookspeaker',({box,emitter,disk,knob})=>{
  box(0,0,.5,1,.951,1,'oak',.035)
  box(0,-.475,.5,.909,.032,.935,'ink',.014,'y')
  emitter(0,-.501,.331,.402,.249,'sand','edge')
  emitter(-.177,-.501,.762,.202,.13,'slate','brass')
  disk(.229,-.501,.792,.246,.159,.023,'black','y')
  for(const x of [.155,.29])knob(x,-.51,.629,.029,.02)
 })
 make('combo',({box,curve,grille,many,knob,turnX,post,fine})=>{
  box(0,0,.449,1,.975,.886,'edge',.068,'y')
  grille(0,-.49,.382,.892,.621,25,'sand')
  for(const x of both)box(x*.463,-.496,.37,.041,.049,.664,'oak')
  turnX(-17,[0,-.455,.762],()=>{
   box(0,0,0,.883,.05,.121,'black')
   many(7,(i,t)=>knob(-.358+.695*t,-.047,0,.024,.031,i===6?'signal':'brass'))
  })
  curve([[-.215,0,.88],[-.132,0,.98],[.132,0,.98],[.215,0,.88]],.027,'coal')
  box(.295,-.531,.598,.195,.014,.067,'brass')
 })
 make('mixConsole',({prism,box,turnX,many,cyl,post,fine,rich,meter})=>{
  prism([[-.5,.015],[.5,.015],[.5,.927],[-.5,.28]],-.5,.5,'rubber','x')
  for(const x of both)prism([[-.5,.02],[.5,.02],[.5,1],[-.5,.327]],x*.459,x*.502,'walnut','x')
  const z=y=>.609+y*.647
  many(rich?13:9,(i,t)=>{
   const x=-.411+t*.671
   turnX(33,[x,-.221,z(-.221)],()=>box(0,0,.019,.009,.435,.022,'black'))
   const p=-.233+.129*sin(1+i*1.79)
   turnX(33,[x,p,z(p)],()=>box(0,0,.066,.036,.055,.093,i===0?'signal':'white'))
   if(fine)many(4,(j,f)=>{const y=.067+.29*f;cyl(x,y,z(y)+.042,.016,.115,['teal','steel','blue','terracotta'][j],'z',.014,7)})
  })
  turnX(33,[.359,.191,z(.191)],()=>{
   box(0,0,.031,.158,.484,.064,'coal')
   box(0,0,.078,.132,.381,.026,'blue')
   if(fine)many(5,(i,t)=>box((t-.5)*.106,-.048,.1,.009,.16+.13*sin(i),.016,'led'))
  })
  for(const x of [.337,.389]){
   box(x,-.22,.5,.017,.263,.039,'black')
   box(x,-.128,.555,.037,.053,.114,'signal')
  }
 })
 make('turntable',({box,cyl,ring,post,curve,knob,many,fine})=>{
  box(0,0,.325,1,.979,.482,'walnut',.034)
  box(0,0,.56,.994,.971,.104,'coal',.039)
  for(const a of both)for(const b of both)cyl(a*.402,b*.386,.069,.062,.14,'rubber')
  cyl(-.083,-.003,.641,.376,.091,'steel')
  cyl(-.083,-.003,.702,.353,.045,'black')
  if(fine)many(5,(i,t)=>ring(-.083,0,.726,.14+.177*t,.002,'mesh'))
  cyl(-.083,-.003,.736,.105,.023,'terracotta')
  cyl(-.083,-.003,.794,.011,.096,'chrome')
  cyl(.349,.287,.749,.069,.285,'slate')
  curve([[.416,.403,.94],[.347,.27,.945],[.297,.069,.97],[.178,-.117,.935],[.143,-.206,.851]],.018,'chrome')
  box(.137,-.217,.825,.049,.073,.163,'brass')
  cyl(-.421,-.381,.69,.04,.128,'chrome')
 })
 make('reel',({box,ring,cyl,post,disk,many,meter,knob,curve,fine,tau})=>{
  box(0,.196,.488,1,.608,.972,'walnut',.027)
  box(0,-.135,.5,.954,.073,.936,'steel',.039,'y')
  for(const x of both){
   const a=x*.238
   cyl(a,-.242,.716,.221,.167,'edge','y')
   cyl(a,-.344,.716,.188,.055,'walnut','y')
   ring(a,-.401,.716,.204,.019,'chrome','y')
   cyl(a,-.404,.716,.048,.093,'coal','y')
   many(3,i=>post([a,-.398,.716],[a+.193*cos(i*tau/3),-.398,.716+.193*sin(i*tau/3)],.031,'chrome'))
   meter(a*.5,-.2,.186,.207,.103)
   knob(.356*x,-.205,.17,.049)
   cyl(.344*x,-.274,.369,.041,.165,'slate','y')
  }
  box(0,-.265,.38,.463,.19,.133,'rubber',.021,'y')
  curve([[-.421,-.29,.603],[-.368,-.297,.349],[0,-.31,.297],[.369,-.297,.344],[.421,-.29,.603]],.011,'edge')
 })
 make('tubeAmp',({box,lathe,knob,cyl,meter,vent,ring,fine,many})=>{
  box(0,0,.174,1,.995,.316,'walnut',.042)
  box(0,0,.334,.977,.964,.063,'steel',.021)
  box(0,-.506,.171,.986,.03,.246,'coal')
  for(const x of both){
   knob(x*.354,-.551,.181,.054,.101,'brass')
   meter(x*.111,-.537,.191,.158,.119)
   box(x*.23,.274,.616,.366,.337,.519,'coal',.047)
   vent(x*.23,.254,.876,.24,.246,7)
  }
  many(4,(i,t)=>{
   const x=-.333+.666*t,y=-.065
   cyl(x,y,.421,.087,.129,'black')
   lathe(x,y,0,[[.069,.445],[.078,.564],[.081,.85],[.061,.962],[.014,.995],[.001,1]],'bronze')
   ring(x,y,.571,.08,.006,'glow')
   if(fine)box(x,y-.081,.757,.025,.014,.211,'glow')
  })
  for(const x of [-.21,0,.21])cyl(x,-.332,.531,.057,.305,'slate')
 })
 make('headphones',({disk,curve,ring,oval,box,cyl,post,tube,seq,pi,fine})=>{
  disk(0,0,.037,.876,.887,.076,'walnut')
  cyl(0,.089,.494,.047,.867,'brass')
  box(0,.021,.863,.419,.44,.081,'walnut',.066)
  for(const x of both){
   disk(x*.425,.031,.472,.566,.406,.133,'coal','x')
   ring(x*.306,0,.472,.246,.085,'rubber','x',.154)
   disk(x*.49,.031,.472,.437,.313,.052,'oak','x')
   disk(x*.519,.031,.472,.255,.176,.029,'brass','x')
   curve([[x*.409,-.214,.472],[x*.453,0,.694],[x*.421,.252,.472]],.024,'steel')
  }
  for(const y of [-.084,.084])tube(seq(19,i=>[.439*cos(i*pi/18),y,.601+.366*sin(i*pi/18)]),.034,'coal')
  curve([[-.386,0,.751],[-.189,0,.9],[.189,0,.9],[.386,0,.751]],.068,'rubber')
 })
 make('boomMic',({post,cyl,ring,curve,box,turnX,oval,lathe})=>{
  box(-.446,0,.044,.119,.627,.089,'rubber',.025)
  cyl(-.442,0,.167,.058,.199,'coal')
  for(const z of [.015,.074]){
   post([-.45,0,.164+z],[-.114,0,.902+z],.016,'slate')
   post([-.114,0,.902+z],[.358,0,.618+z],.017,'coal')
  }
  for(const [x,z] of [[-.442,.216],[-.114,.931],[.358,.661]])cyl(x,0,z,.041,.314,'rubber','y')
  post([.358,0,.636],[.329,0,.458],.022,'steel')
  turnX(-28,[.339,-.06,.426],()=>{
   cyl(0,0,0,.102,.313,'coal')
   oval(0,0,-.156,.187,.189,.197,'mesh')
   ring(0,0,-.059,.115,.013,'copper')
  })
  ring(.363,-.323,.337,.137,.012,'black','y',.149)
  post([.363,-.344,.192],[.355,.013,.17],.012,'black')
 })
 make('studioMic',({stand,post,cyl,lathe,ring,many,tau,box,fine})=>{
  stand(.789)
  cyl(0,0,.841,.071,.222,'slate')
  lathe(0,0,0,[[.075,.907],[.096,.923],[.094,.978],[.06,.995],[0,1]],'steel')
  ring(0,0,.903,.08,.009,'brass')
  for(const z of [.79,.873])ring(0,0,z,.189,.01,'coal')
  many(9,i=>post([.189*cos(tau*i/9),.189*sin(tau*i/9),.79],[.139*cos(tau*(i+1)/9),.139*sin(tau*(i+1)/9),.875],.009,'black',.007,5))
  if(fine)many(5,(_,t)=>ring(0,0,.932+.041*t,.095,.003,'mesh'))
 })
 make('shotgun',({post,cyl,ring,curve,box,many,fine})=>{
  for(let i=0;i<3;i++)post([-.206,0,.123],[-.216+.242*cos(i*2.094),.423*sin(i*2.094),.01],.014,'slate')
  post([-.206,0,.032],[-.206,0,.824],.017,'coal')
  post([-.487,0,.723],[.358,0,.979],.011,'steel')
  cyl(-.206,0,.814,.037,.139,'black','y')
  post([.354,0,.977],[.342,0,.918],.016,'coal')
  post([.232,0,.907],[.51,0,.89],.034,'rubber')
  many(fine?10:5,(_,t)=>ring(.337+.143*t,0,.901-.009*t,.034,.004,'steel','x'))
 })
 make('interface',({box,cyl,disk,knob,many,turnX})=>{
  box(0,0,.461,1,.977,.795,'terracotta',.056)
  box(0,-.489,.427,.956,.041,.624,'coal')
  for(const x of [-.336,-.123]){
   disk(x,-.517,.44,.149,.535,.031,'steel','y')
   disk(x,-.536,.44,.101,.371,.023,'black','y')
   for(const d of [-1,1])disk(x+d*.023,-.553,.446,.013,.052,.009,'brass','y')
  }
  knob(.368,-.536,.433,.069,.253)
  cyl(.24,.021,.944,.164,.169,'slate')
  many(7,(i,t)=>box(-.352+t*.334,.075,.88,.023,.184,.013,i<5?'led':'signal'))
 })
 make('djDeck',({box,cyl,many,ring,fine})=>{
  box(0,0,.41,1,.98,.817,'coal',.044)
  for(const x of both){
   const u=x*.287
   cyl(u,.081,.877,.185,.138,'steel');cyl(u,.081,.957,.154,.054,'black')
   ring(u,.081,.977,.09,.009,'teal')
   many(4,(i,t)=>{for(const y of [-.314,-.416])box(u-.107+.214*t,y,.862,.057,.074,.113,['signal','ice','led','blue'][i])})
   many(4,(i,t)=>cyl(x*.06,.072+t*.31,.907,.021,.174,'chrome','z',.021,8))
   box(x*.063,-.117,.858,.016,.214,.061,'slate')
   box(x*.063,-.09,.956,.061,.037,.132,'linen')
  }
  box(0,-.346,.86,.164,.036,.048,'slate')
  box(-.032,-.346,.941,.026,.132,.107,'white')
 })
})()
