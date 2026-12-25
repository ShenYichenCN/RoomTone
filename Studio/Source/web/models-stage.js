'use strict'
;(()=>{
 const {sin,cos,PI}=Math
 const both=[-1,1]
 function make(id,f){MeshKit.define(id,g=>{
  const {box,cyl,post,curve,prism,ring,seq,many,tau,fine,rich,arc,turnX,lathe,N,oval,disk,tube}=g
  const tripod=(x,y,z,s=.39,col='slate')=>{
   for(let i=0;i<3;i++){
    const t=tau*i/3+.32,u=s*cos(t),v=s*sin(t)
    post([x,y,z*.861],[x+u,y+v,.044],.019,col,.013,7)
    post([x+u,y+v,.044],[x+u*1.029,y+v*1.029,.019],.024,'black',.024,7)
    post([x,y,z*.235],[x+u*.684,y+v*.684,z*.291],.009,'steel',.009,6)
   }
   cyl(x,y,z*.616,.029,z*.777,col)
   cyl(x,y,z*.818,.067,z*.118,'coal')
  }
  const keys=(x,y,z,w,d,h,count=42)=>{
   box(x,y,z-h*.65,w+.03,d+.022,h*1.19,'black')
   const n=rich?count:fine?28:14
   many(n,i=>{
    const a=x+w*((i+.5)/n-.5)
    box(a,y,z,.91*w/n,d,h,'white')
    if(i!==n-1&&![2,6].includes(i%7))box(a+.5*w/n,y+d*.191,z+h*.729,.55*w/n,d*.621,h*.82,'black')
   })
  }
  const pedals=(y,z)=>{
   for(const x of [-.046,.046])post([x,y,z],[x,y,.093],.019,'black')
   box(0,y,.093,.18,.066,.067,'edge')
   for(const x of [-.053,0,.053])box(x,y-.051,.059,.031,.116,.022,'brass',.009)
  }
  const instrumentStand=()=>{
   for(const x of both)curve([[x*.421,-.412,.018],[x*.398,.301,.018],[x*.211,.379,.39],[x*.127,.171,.66]],.026,'black')
   post([-.33,.314,.041],[.33,.314,.041],.024,'black')
   for(const x of both)curve([[x*.278,.318,.115],[x*.278,-.268,.087],[x*.278,-.333,.173]],.024,'rubber')
  }
  f({...g,keys,pedals,tripod,instrumentStand})
 })}
 make('grand',({box,cyl,post,curve,prism,keys,pedals,smooth,seq,many,N,M,rich,fine,tri,quad,ears})=>{
  const outline=[[-.476,-.398],[-.476,.239],...smooth([[-.476,.239],[-.43,.416],[-.25,.488],[-.053,.432],[.086,.222],[.232,.07],[.424,.002],[.492,-.128]],M,false).slice(1),[.492,-.398]]
  prism(outline,.399,.573,'black')
  const inner=outline.map(([x,y])=>[x*.948,y*.954])
  prism(inner,.574,.59,'honey')
  for(const [x,y] of [[-.411,-.364],[.416,-.364],[-.249,.393]]){
   post([x,y,.061],[x,y,.424],.027,'coal',.051);cyl(x,y,.036,.031,.046,'brass','x')
  }
  pedals(-.231,.412)
  box(0,-.432,.424,.995,.139,.099,'black')
  keys(0,-.451,.485,.905,.102,.023,52)
  if(fine){
   many(rich?34:14,(i,u)=>{
    const x=-.418+.809*u
    const y=.422-.17*Math.max(0,-x-.28)-.541/(1+Math.exp(-14*(x-.061)))
    post([x,-.344,.601],[x-.021,y,.601],.002,'brass',.002,4)
   })
   for(const x of [-.276,-.094,.122])post([x,-.343,.615],[x-.087,.123-.62*x,.613],.012,'oak')
  }
  // Ear-clip both faces to preserve the concave rim at any viewing angle.
  const cap=outline.map(([x,y])=>[x*.894-.049,y])
  const start=cap.map(([x,y])=>[x,y,.606+.397*(x+.478)/.894])
  const upper=start.map(([x,y,z])=>[x,y,z+.018])
  for(const [a,b,c] of ears(cap)){
   tri(start[a],start[b],start[c],'walnut')
   tri(upper[c],upper[b],upper[a],'coal')
  }
  for(let i=0;i<cap.length;i++){
   const j=(i+1)%cap.length
   quad(start[i],start[j],upper[j],upper[i],'black')
  }
  post([.251,-.248,.591],[.341,-.094,.965],.009,'brass')
 })
 make('upright',({box,post,keys,pedals,turnX,many})=>{
  box(0,.195,.501,.971,.593,.989,'walnut',.032)
  box(0,-.108,.754,.881,.041,.403,'edge',.017,'y')
  box(0,-.109,.263,.872,.042,.398,'oak')
  box(0,.168,.989,1,.649,.037,'edge',.034)
  box(0,-.273,.497,.982,.439,.063,'edge')
  keys(0,-.31,.548,.91,.29,.035,52)
  for(const x of both){
   box(x*.468,-.292,.275,.054,.117,.482,'walnut',.02)
   box(x*.452,-.149,.05,.092,.691,.066,'edge')
  }
  pedals(-.17,.181)
  turnX(-12,[0,-.193,.747],()=>box(0,0,0,.414,.062,.23,'walnut',.014,'y'))
  box(0,-.249,.647,.455,.099,.022,'brass')
 })
 for(const kind of ['guitar','cello'])make(kind,({box,post,curve,prism,disk,ring,cyl,seq,many,oval,instrumentStand,fine,rich,M,smooth,turnZ})=>{
  const cello=kind==='cello'
  const half=cello?[[0,.116],[.23,.133],[.398,.183],[.421,.251],[.231,.294],[.217,.332],[.303,.383],[.359,.435],[.313,.501],[.145,.545],[0,.548]]:
   [[0,.089],[.247,.105],[.424,.165],[.447,.228],[.368,.283],[.286,.327],[.358,.405],[.309,.464],[.158,.512],[0,.516]]
  const body=smooth(half.concat(half.slice(1,-1).reverse().map(([x,y])=>[-x,y])),M)
  instrumentStand()
  prism(body,-.252,.156,cello?'copper':'maple','y',true,'walnut')
  if(fine)curve(half.concat(half.slice(1,-1).reverse().map(([x,y])=>[-x,y])).map(([x,z])=>[x,-.26,z]),.008,'edge',true)
  if(cello){
   for(const x of both)curve([[x*.276,-.27,.338],[x*.202,-.27,.345],[x*.185,-.27,.272],[x*.104,-.27,.28]],.013,'edge')
   prism([[-.027,.119],[.027,.119],[.082,.245],[-.082,.245]],-.31,-.26,'coal','y')
   post([0,-.12,.028],[0,-.12,.135],.013,'chrome')
   oval(0,-.021,.963,.176,.22,.074,'walnut')
  }else{
   disk(0,-.264,.373,.251,.103,.023,'edge','y')
   disk(0,-.277,.373,.196,.083,.019,'black','y')
  }
  prism([[-.092,.461],[.092,.461],[.058,.874],[-.058,.874]],-.252,-.05,'edge','y')
  box(0,-.258,.66,.135,.059,.442,'coal')
  box(0,-.121,.921,.167,.105,.127,cello?'walnut':'edge',.033,'y')
  box(0,-.283,cello?.27:.224,.315,.097,.027,cello?'maple':'walnut')
  if(!cello)many(fine?14:6,(i,t)=>box(0,-.294,.482+.376*Math.pow(t,1.34),.142,.012,.004,'steel'))
  for(const x of both)many(cello?2:3,(i,t)=>post([.045*x,-.124,.891+.065*t],[.14*x,-.124,.891+.065*t],.013,'chrome',.021,7))
  if(fine)many(cello?4:6,(_,t)=>post([-.08+.16*t,-.348,cello?.264:.224],[-.047+.094*t,-.296,.889],.003,'chrome',.003,4))
 })
 make('kit',({cyl,ring,post,many,turnX,box,lathe,tau,rich,fine})=>{
  function drum(x,y,z,r,h,angle){
   turnX(angle,[x,y,z],()=>{
    cyl(0,0,0,r,h,'terracotta')
    for(const k of both){
     cyl(0,0,k*h/2,r*.97,.018,k===1?'linen':'coal')
     ring(0,0,k*h/2,r,.011,'steel')
    }
    many(fine?8:4,i=>{const a=tau*i/(fine?8:4),p=[r*cos(a),r*sin(a)];post([...p,-h/2],[...p,h/2],.007,'chrome',.007,5)})
   })
  }
  drum(0,-.16,.231,.211,.296,90)
  drum(-.136,-.084,.576,.13,.192,-14);drum(.15,-.061,.581,.141,.213,-11)
  drum(-.268,.209,.469,.142,.114,-7);drum(.291,.197,.35,.176,.223,0)
  post([0,-.086,.283],[0,-.086,.56],.013,'steel')
  post([-.269,.209,.014],[-.269,.209,.422],.016,'steel')
  for(const x of [.199,.389])post([x,.186,.014],[x,.176,.283],.014,'steel')
  for(const [x,y,z,r] of [[-.293,-.194,.934,.194],[.311,-.166,.87,.186],[-.431,.051,.73,.126],[.025,.12,.776,.094]]){
   post([x,y,.022],[x,y,z+.043],.009,'steel')
   for(let i=0;i<3;i++)post([x,y,.181],[x+.119*cos(i*tau/3),y+.117*sin(i*tau/3),.009],.006,'steel',.006,5)
   lathe(x,y,z,[[r,-.039],[r*.219,0],[r*.146,.032],[0,.026]],'gold')
   cyl(x,y,z+.03,.014,.039,'rubber')
  }
  cyl(0,.365,.335,.118,.073,'black');cyl(0,.365,.159,.021,.319,'slate')
 })
 make('sax',({curve,cyl,post,ring,lathe,box,seq,many,fine,N})=>{
  cyl(0,0,.043,.436,.078,'slate')
  post([0,.158,.057],[.072,.158,.595],.028,'coal')
  curve([[.15,0,.813],[.149,0,.279],[.045,0,.133],[-.158,0,.139],[-.246,-.041,.273],[-.26,-.051,.404]],.073,'brass')
  curve([[.15,0,.81],[.143,0,.94],[.032,-.033,.968],[-.182,-.143,.904]],.037,'brass')
  post([-.152,-.13,.91],[-.316,-.178,.879],.039,'black',.028)
  lathe(-.255,-.043,.289,[[.065,0],[.089,.072],[.114,.149],[.207,.18],[.211,.188],[.184,.199],[.092,.146],[.048,.04]],'gold')
  post([.211,-.095,.284],[.211,-.095,.812],.011,'chrome')
  many(fine?9:5,(i,t)=>{
   const x=.149+.057*sin(i*1.2),z=.305+t*.49
   post([x,-.069,z],[x,-.158,z],.013,'brass')
   cyl(x,-.171,z,.029,.021,'linen','y')
  })
 })
 make('harp',({post,box,curve,prism,many,cyl,rich,fine})=>{
  box(0,0,.035,.948,.883,.073,'walnut',.149)
  post([-.373,0,.052],[-.391,0,.943],.052,'oak',.039)
  curve([[-.401,0,.917],[-.228,0,.968],[.139,0,.842],[.426,0,.93]],.042,'honey')
  prism([[.261,.071],[.472,.068],[.43,.921],[.391,.931]],-.206,.206,'maple','y',false,'walnut')
  for(const n of both)post([-.35,n*.19,.058],[-.404,n*.19,.946],.014,'brass')
  many(rich?26:fine?16:9,(i,t)=>{
   const z=.925-.064*t+.048*sin(t*PI*2)
   post([-.309+.345*t,0,.069],[-.325+.673*t,0,z],.0035,i%6?'brass':'brick',.003,4)
  })
 })
 make('djembe',({lathe,cyl,ring,post,many,fine,tau})=>{
  lathe(0,0,0,[[.27,0],[.32,.042],[.183,.35],[.203,.422],[.431,.671],[.481,.859],[.472,.981]],'walnut')
  for(const [z,r] of [[.036,.301],[.436,.235],[.927,.47]])ring(0,0,z,r,.018,'coal')
  cyl(0,0,.971,.484,.054,'linen')
  const n=fine?16:9
  many(n,i=>{
   const t=i*tau/n
   for(const side of both)post([.239*cos(t),.239*sin(t),.43],[.496*cos(t+side*PI/n),.496*sin(t+side*PI/n),.941],.009,'honey',.009,4)
  })
 })
 make('synth',({post,box,cyl,keys,many,rich})=>{
  for(const k of both){
   post([k*.33,0,.022],[-k*.288,0,.818],.024,'black')
   for(const [x,z] of [[.33,.026],[.288,.812]])post([x*k,-.402,z],[x*k,.402,z],.025,'rubber')
  }
  cyl(0,0,.451,.049,.092,'steel','y')
  box(0,0,.89,1,1,.131,'brick',.035)
  keys(0,-.181,.943,.908,.607,.031,36)
  many(rich?18:9,(i,t)=>cyl(-.418+.822*t,.323,.979,.016,.038,i===2?'brass':'rubber','z',.016,7))
  box(.024,.21,.972,.207,.121,.017,'coal')
 })
 make('musicStand',({tripod,box,cyl,turnX,many})=>{
  tripod(0,0,.784,.43)
  turnX(-19,[0,0,.847],()=>{
   box(0,-.075,-.133,1,.292,.016,'rubber')
   for(const x of [-.484,-.241,0,.241,.484])box(x,.038,0,.039,.049,.296,'coal')
   many(4,(i,t)=>box(0,.038,-.132+t*.264,.993,.049,.039,'coal'))
  })
 })
 make('curvedTV',({surface,seq,N,post,cyl,box})=>{
  const row=(z,d=0,w=1)=>seq(N+1,i=>{const u=i/N-.5;return [w*u,.216-1.28*u*u+d,z]})
  const a=row(.157),b=row(1),c=row(.157,.105),d=row(1,.105)
  surface([a,b,d,c],'coal',false,true,false)
  surface([row(.192,-.009,.972),row(.968,-.009,.972)],'ocean')
  surface([row(.209,-.012,.964),row(.237,-.012,.964)],'blue')
  post([0,.276,.032],[0,.278,.501],.046,'slate')
  for(const x of both)post([0,.274,.032],[x*.279,-.38,.019],.026,'coal')
 })
 make('projection',({surface,seq,N,post})=>{
  const row=(z,r,w=1)=>seq(N+1,i=>{const theta=(i/N-.5)*1.12;return [.951*w*sin(theta),r-4.97*(1-cos(theta)),z]})
  surface([row(0,.45),row(1,.45),row(1,.535),row(0,.535)],'rubber',false,true,false)
  surface([row(.033,.427,.967),row(.969,.427,.967)],'white')
  surface([row(.569,.418,.964),row(.944,.418,.964)],'mist')
 })
 make('projector',({cyl,box,disk,ring,many,fine})=>{
  box(0,.044,.521,1,.899,.889,'linen',.116)
  box(0,-.405,.531,.903,.038,.7,'mist',.049,'y')
  for(const [y,r,col] of [[-.412,.169,'coal'],[-.442,.145,'steel'],[-.478,.13,'black'],[-.49,.107,'blue']])disk(.216,y,.552,r*2,r*5,.059,col,'y')
  many(7,(_,t)=>box(-.238,-.429,.281+t*.452,.363,.033,.029,'slate'))
  cyl(.202,-.174,.967,.083,.068,'steel')
  for(const x of both)for(const y of both)cyl(x*.368,y*.271,.065,.063,.124,'rubber')
 })
 make('camera',({tripod,box,disk,post,curve,ring,cyl,fine})=>{
  tripod(0,.063,.707,.445,'coal')
  box(0,.059,.691,.319,.404,.069,'black')
  box(0,.148,.801,.333,.366,.175,'coal',.037)
  for(const [y,r,c] of [[-.044,.148,'slate'],[-.156,.124,'black'],[-.222,.13,'rubber'],[-.286,.124,'copper'],[-.34,.143,'black'],[-.414,.118,'blue']])disk(0,y,.808,r*2,r,.095,c,'y')
  for(const x of both)box(x*.162,-.405,.807,.021,.146,.166,'rubber')
  box(0,-.421,.901,.381,.177,.018,'coal')
  curve([[-.125,.023,.893],[-.128,.031,.965],[-.111,.295,.966],[-.106,.292,.871]],.022,'rubber')
  box(.208,.263,.935,.202,.047,.107,'slate')
  box(.208,.236,.935,.166,.013,.091,'ocean')
  post([.093,.144,.703],[.253,.433,.609],.019,'black')
 })
 make('softbox',({tripod,box,disk,surface,seq,tau,prism,turnX,post})=>{
  tripod(0,.146,.757,.461)
  turnX(-8,[0,.003,.764],()=>{
   const ring=(r,y)=>seq(8,(i,t)=>[r*cos(t*tau+PI/8),y,.476*r*sin(t*tau+PI/8)])
   const a=ring(.507,-.376),b=ring(.141,.277)
   surface([a,b],'coal',true,false,false)
   for(let i=0;i<8;i++)post(a[i],b[i],.008,'slate',.008,5)
   prism(a.map(([x,y,z])=>[x,z]),-.388,-.37,'white','y')
   box(0,.316,0,.226,.25,.113,'slate',.041)
  })
 })
 make('fresnel',({box,cyl,disk,prism,turnX,post,many})=>{
  disk(0,.082,.59,.737,.581,.648,'coal','y')
  many(6,(i,t)=>disk(0,-.11+.477*t,.59,.764,.61,.035,'slate','y'))
  disk(0,-.281,.59,.811,.607,.104,'black','y')
  disk(0,-.335,.59,.639,.481,.033,'glow','y')
  for(const s of both){
   prism([[s*.321,-.31],[s*.364,-.31],[s*.519,-.496],[s*.487,-.496]],.374,.824,'coal')
   turnX(-s*31,[0,-.402,.584+s*.329],()=>box(0,0,0,.681,.273,.018,'rubber'))
   post([.434*s,.075,.027],[.434*s,.075,.59],.034,'rubber')
   cyl(.456*s,.075,.59,.065,.048,'brass','x')
  }
  post([-.434,.075,.036],[.434,.075,.036],.038,'slate')
 })
 make('laptop',({box,turnX,many,fine})=>{
  box(0,-.078,.036,1,.817,.065,'steel',.036)
  turnX(-10,[0,.329,.511],()=>{
   box(0,0,0,.998,.032,.956,'coal',.037,'y')
   box(0,-.018,0,.944,.015,.834,'ocean')
   box(-.287,-.029,-.012,.279,.009,.703,'petrol')
   for(let i=0;i<4;i++)box(.085,-.03,.261-i*.146,.396-i*.043,.009,.039,i?'mist':'led')
  })
  box(0,.06,.071,.912,.423,.014,'slate')
  many(fine?12:8,(i,t)=>many(4,(j,v)=>box(-.409+.818*t,-.081+.297*v,.089,fine?.064:.102,.084,.025,'rubber',.009)))
  box(0,-.311,.073,.321,.211,.017,'mist',.017)
 })
 make('screenDesk',({box,post,cyl,many})=>{
  box(-.393,.301,.041,.144,.321,.072,'steel',.014)
  cyl(-.393,.302,.339,.031,.659,'coal')
  post([-.387,.301,.416],[-.166,.44,.632],.041,'slate')
  post([-.166,.44,.632],[.018,-.136,.625],.038,'coal')
  box(0,-.189,.617,1,.19,.77,'rubber',.022,'y')
  box(0,-.294,.617,.961,.024,.708,'ink')
  many(10,(i,t)=>box(-.417+.838*t,-.323,.588,.054,.039,.08+.374*Math.abs(sin(i*.7)),i>6?'blue':'aqua'))
  box(0,-.326,.322,.889,.027,.012,'steel')
 })
 make('consoleSeat',({cushion,post,box,ring,turnX,cyl,many})=>{
  for(const n of both){
   box(n*.395,0,.052,.068,.994,.084,'rubber')
   post([.395*n,-.231,.087],[.373*n,-.099,.65],.041,'coal')
   cushion(.313*n,.264,.539,.152,.29,.574,'rouge',.47,.29)
  }
  box(0,-.101,.646,.779,.141,.058,'rubber')
  cushion(0,.211,.291,.736,.401,.209,'coal',.46)
  cushion(0,.381,.681,.662,.149,.652,'mesh',.39,.183)
  cushion(0,.389,.914,.404,.127,.186,'black',.416,.184)
  turnX(14,[0,-.006,.654],()=>{
   ring(0,0,0,.234,.023,'rubber','y',.171)
   cyl(0,0,0,.077,.194,'slate','y')
   for(const n of both)post([0,0,0],[n*.219,0,.031],.026,'chrome')
   post([0,0,0],[0,0,-.166],.022,'slate')
  })
  turnX(-27,[0,-.369,.181],()=>{box(0,0,0,.744,.05,.284,'coal');many(3,(_,t)=>box(-.205+.41*t,.053,.032,.143,.028,.155,'steel'))})
 })
 make('truss',({post,cyl,many})=>{
  const vertices=[[-.438,.046],[.438,.046],[0,.941]]
  for(const [y,z] of vertices)post([-.5,y,z],[.5,y,z],.029,'steel')
  many(11,(i,t)=>{
   for(let j=0;j<3;j++){
    const p=vertices[j],q=vertices[(j+1)%3]
    post([t-.5,...p],[t-.5,...q],.011,'slate',.011,6)
    if(i<10)post([t-.5,...(i%2?p:q)],[t-.4,...(i%2?q:p)],.012,'chrome',.012,6)
   }
  })
 })
})()
