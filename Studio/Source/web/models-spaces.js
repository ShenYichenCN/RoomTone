'use strict'
;(()=>{
 const {PI,cos,sin,sqrt}=Math,both=[-1,1]
 const make=(key,fn)=>MeshKit.define(key,fn)
 make('panel',({box,many})=>{
  box(0,.126,.5,.957,.725,.939,'walnut',.037,'y')
  box(0,-.254,.5,1,.498,1,'teal',.056,'y')
  many(3,(i,t)=>box(-.25+t*.5,-.51,.5,.007,.013,.916,'sea'))
 })
 make('cloud',({box,many,post})=>{
  box(0,0,.343,1,1,.686,'mist',.097)
  many(7,(i,t)=>box(-.407+.814*t,0,.024,.084,.897,.049,'sage',.04))
  for(const x of both)for(const y of both)post([x*.376,y*.338,.678],[x*.376,y*.338,1],.009,'black')
 })
 make('trap',({box,prism,many})=>{
  prism([[-.48,-.46],[.48,-.46],[.32,.46],[-.32,.46]],0,1,'ocean')
  many(5,(_,t)=>box(0,-.475,.126+.75*t,.866,.063,.117,'ink',.046,'y'))
  box(0,-.521,.042,.942,.04,.034,'steel')
 })
 make('window',({box,many})=>{
  box(0,0,.5,1,.589,1,'blue')
  for(const x of [-.475,-.117,.475])box(x,0,.5,.048,.973,.994,'linen')
  for(const z of [.027,.749,.973])box(0,0,z,1,.865,.044,'white')
  box(0,0,.017,1,1,.031,'slate')
 })
 make('door',({box,post,cyl})=>{
  box(0,.083,.502,1,.712,.996,'oak')
  for(const x of both)box(x*.467,-.103,.5,.065,.796,1,'walnut')
  for(const [z,h] of [[.219,.302],[.636,.42]])box(0,-.304,z,.724,.069,h,'sand',.047,'y')
  for(const z of [.956,.017])box(0,-.109,z,.986,.748,.038,'walnut')
  post([.347,-.319,.496],[.347,-.511,.496],.027,'brass')
  post([.214,-.512,.496],[.352,-.512,.496],.019,'brass')
 })
 make('partition',({box})=>{
  box(0,0,.5,.958,.37,.887,'teal',.052,'y')
  for(const x of both){
   box(x*.485,0,.507,.023,.716,.986,'steel')
   box(x*.455,0,.024,.086,1,.034,'slate')
  }
  box(0,0,.777,.971,.511,.021,'chrome')
 })
 make('isolation',({box,many})=>{
  box(0,0,.5,1,.991,.997,'slate')
  for(const x of both)for(const y of both)box(x*.233,y*.471,.5,.438,.083,.933,'rubber',.021,'y')
  many(3,(i,t)=>box(0,0,.096+t*.809,.979,1.052,.022,'steel'))
 })
 make('wall',({box,many,fine})=>{
  box(0,0,.5,1,1,1,'mist')
  for(const y of both){
   box(0,.512*y,.039,1,.061,.078,'slate')
   if(fine)many(3,(i,t)=>box(-.25+t*.5,.501*y,.557,.002,.019,.886,'steel'))
  }
 })
 make('pillar',({cyl,lathe,many,tau,post,fine})=>{
  lathe(0,0,0,[[.5,0],[.5,.054],[.424,.061],[.376,.119],[.341,.892],[.432,.938],[.49,.947],[.49,1]],'linen','z',fine?22:10,false)
  if(fine)many(12,i=>{
   const x=cos(tau*i/12),y=sin(tau*i/12)
   post([x*.375,y*.375,.123],[x*.343,y*.343,.891],.022,'sand',.019,6)
  })
 })
 make('stairs',({box,post,many})=>{
  many(9,(i,t)=>{
   const y=(i+.5)/9-.5,h=(i+1)*.079
   box(0,y,h/2,.949,.1114,h,'walnut')
   box(0,y,h,.982,.117,.018,'maple')
   if(!(i%2))post([.443,y,h],[.443,y,h+.27],.013,'slate')
  })
  post([.443,-.447,.349],[.443,.447,.983],.017,'walnut')
 })
 make('stage',({box,many,fine})=>{
  box(0,0,.433,.984,.96,.849,'edge')
  box(0,0,.887,1,1,.213,'oak')
  many(fine?14:6,(i,t)=>box(0,(t-.5)*.98,.997,1,.004,.01,'walnut'))
  for(const x of [-.359,0,.359])box(x,-.485,.393,.021,.03,.74,'walnut')
 })
 make('ceiling',({box,many})=>{
  for(let x=0;x<3;x++)for(let y=0;y<3;y++)box((x-1)/3,(y-1)/3,.529,.322,.321,.925,'white',.013)
  box(0,0,.872,.986,.99,.244,'steel')
 })
 make('floor',({box,many,fine})=>{
  const n=fine?9:4
  many(n,(i,t)=>box(0,(i+.5)/n-.5,.5,1,.974/n,1,['oak','honey','sand','maple'][i%4]))
 })
 make('finish',({box,many})=>{
  box(0,.141,.5,.98,.71,1,'walnut')
  many(7,(i,t)=>box(-.432+.864*t,-.162,.5,.121,.643,.99,i%2?'sand':'oak'))
 })
 make('curtain',({surface,seq,N,many,post})=>{
  const n=N*3
  const cloth=seq(5,j=>seq(n+1,i=>{
   const x=i/n-.5,s=j/4
   return [x*(1-.073*s),(.321+.138*s)*cos(7*x*2*PI+s*.4)+.031*sin(9*x),s*.949+.019*(1-s)*sin(7*x*2*PI)]
  }))
  surface(cloth,(i,j)=>j===3?'sea':'teal')
  post([-.533,0,.982],[.533,0,.982],.018,'brass')
  many(8,(i,t)=>post([-.47+.94*t,0,.99],[-.47+.94*t,.006,.908],.012,'steel',.012,5))
 })
 make('diffuser',({box,many})=>{
  box(0,.442,.5,1,.114,1,'walnut')
  many(13,i=>{
   const d=.17+.768*((i*i)%13)/12
   box((i+.5)/13-.5,.403-d/2,.5,.072,d,.951,i%2?'maple':'oak')
  })
 })
 make('scatter',({box,fine})=>{
  box(0,.437,.5,.996,.118,1,'edge')
  const n=fine?11:7,m=fine?7:5
  for(let i=0;i<n;i++)for(let j=0;j<m;j++){
   const k=(i*i+3*j*j+i*j+2)%13,d=.145+k*.061
   box((i+.5)/n-.5,.411-d/2,(j+.5)/m,.963/n,d,.962/m,['maple','oak','honey','walnut'][k%4])
  }
 })
 make('corner',({prism,box,many,post})=>{
  const p=[[-.47,-.479],[.476,-.479],[-.41,.46],[-.472,.468]]
  prism(p,0,1,'teal')
  for(const z of [.012,.988])prism(p.map(([x,y])=>[x*1.02,y*1.02]),z-.014,z+.014,'maple')
  many(7,(i,t)=>{const x=-.32+t*.726,y=.462-(x+.393)*1.05;post([x,y,.026],[x,y,.973],.013,'aqua',.013,5)})
 })
 make('slats',({post,many,curve,tube,box,turnZ,fine,seq})=>{
  const p=t=>[t-.5,.345*sin(t*PI*2)]
  for(const z of [.018,.979])tube(seq(31,i=>[...p(i/30),z]),.019,'walnut')
  many(fine?17:11,(i,t)=>turnZ(14+21*cos(PI*2*t),[...p(t),.5],()=>box(0,0,0,.034,.161,.952,i%3?'oak':'honey',.012)))
 })
 make('wavePanel',({surface,box,seq,N,tau})=>{
  box(0,.429,.5,.995,.127,1,'petrol')
  const m=N*3
  const shape=seq(N/2+1,j=>seq(m+1,i=>{
   const x=i/m-.5,z=2*j/N
   return [x,-.073+.356*cos(7*x*tau+sin(z*PI*1.45)*1.5)+.042*sin(3*z*PI),z]
  }))
  surface(shape,'aqua')
  for(const row of [shape[0],shape.at(-1)])surface([row,row.map(([x,y,z])=>[x,.438,z])],'sea')
  for(const i of [0,m])surface([shape.map(r=>r[i]),shape.map(r=>[r[i][0],.438,r[i][2]])],'sea')
 })
 make('fins',({prism,seq,N,many,post})=>{
  many(6,(i,t)=>{
   const x=(t-.5)*.937
   const bottom=seq(N+1,j=>[j/N-.5,.165+.141*cos(PI*(j/N*2+t))])
   const profile=bottom.concat([[.5,.807],[-.5,.807]])
   prism(profile,x-.024,x+.024,i%2?'teal':'mist','x')
   for(const y of both)post([x,y*.32,.749],[x,y*.32,1],.006,'slate',.006,5)
  })
 })
 make('petal',({turnZ,prism,smooth,M,cyl,many,post})=>{
  many(6,i=>turnZ(i*60,[0,0,i%2*.134],()=>{
   prism(smooth([[-.04,0],[.103,.092],[.129,.25],[.04,.467],[-.052,.46],[-.125,.252]],M),.035,.486,i%2?'mist':'sage','z',true)
   if(i%2===0)post([0,.247,.442],[0,.247,.971],.006,'slate',.006,5)
  }))
  cyl(0,0,.381,.129,.692,'teal')
 })
 make('fanStage',({prism,arc,N,box})=>{
  const profile=(w,y)=>[[-w,-.32],[w,-.32],...arc(0,.019,w,y,N,0,PI,false)]
  prism(profile(.459,.387),.026,.874,'walnut')
  prism(profile(.473,.418),.874,1,'honey')
  for(const [r,z] of [[.497,.278],[.486,.537],[.473,.794]])prism(profile(r,r),z-.266,z,'oak','z',false,'edge')
 })
 make('arch',({prism,arc,N,box,many})=>{
  const arch=(r,t,d)=>prism([...arc(0,.56,r,t,N,0,PI,false),...arc(0,.56,r-.112,t-.094,N,PI,0,false)],-d,d,'linen','y')
  arch(.494,.445,.414)
  for(const x of both){
   box(x*.438,0,.28,.112,.824,.56,'linen')
   for(const z of [.038,.546])box(x*.438,0,z,.159,1,.067,'sand')
  }
  prism([[-.084,1],[.084,1],[.052,.889],[-.052,.889]],-.492,.49,'sand','y')
 })
 make('helix',({prism,arc,cyl,post,tube,seq,many,N,tau,fine})=>{
  const n=16,step=tau/18
  cyl(0,0,.473,.043,.946,'slate')
  many(n,i=>{
   const t=i*step,z=.035+i*.048
   prism([[0,0],...arc(0,0,.488,.488,fine?6:3,t,t+step*.99,false)],z-.031,z,'honey','z',false,'walnut')
   const u=t+step/2
   post([.461*cos(u),.461*sin(u),z],[.461*cos(u),.461*sin(u),z+.222],.01,'steel',.01,6)
  })
  tube(seq(n*3+1,i=>[.461*cos(i*step/3),.461*sin(i*step/3),.233+i*.016]),.017,'walnut')
 })
 make('gobo',({box,turnZ,post})=>{
  for(const i of [-1,0,1]){
   turnZ(-i*29,[i*.29,i===0?.201:-.062,.53],()=>{
    box(0,0,0,.324,.13,.93,'oak',.02,'y')
    for(const s of both)box(0,.067*s,0,.294,.039,.876,i?'teal':'aqua',.015,'y')
    for(const t of [-.149,.149])post([t,0,-.526],[t,0,-.411],.013,'slate')
   })
  }
 })
 make('rug',({box,many,fine})=>{
  box(0,0,.29,1,.943,.58,'sand',.026)
  box(0,0,.671,.948,.888,.363,'ink',.023)
  box(0,0,.877,.91,.833,.193,'sage',.016)
  if(fine)for(const y of both)many(24,(i,t)=>box((t-.5)*.96,y*.478,.275,.012,.043,.276,'linen'))
 })
 make('decor',({box,prism,disk,arc})=>{
  box(0,0,.5,1,1,1,'walnut')
  for(const y of both){
   box(0,y*.464,.5,.943,.117,.91,'linen')
   disk(.166,y*.552,.636,.252,.353,.062,'ochre','y')
   prism([[-.456,.067],[-.456,.368],[-.225,.67],[.027,.31],[.25,.412],[.456,.232],[.456,.067]],y*.55,y*.601,'teal','y')
  }
 })
 make('art',({lathe,ring,cyl,turnX,box})=>{
  box(0,0,.086,.731,.689,.173,'walnut')
  turnX(24,[0,0,.588],()=>ring(0,0,0,.437,.054,'brass','y',.349))
  turnX(-32,[0,0,.551],()=>ring(0,0,0,.354,.046,'steel','x',.316))
  cyl(0,0,.34,.064,.442,'slate')
 })
 make('lamp',({lathe,cyl,ring})=>{
  cyl(0,0,.025,.321,.05,'coal')
  cyl(0,0,.438,.037,.869,'brass')
  lathe(0,0,0,[[.505,.799],[.356,.997],[.338,.993],[.472,.806]],'linen','z',undefined,false)
  ring(0,0,.807,.483,.018,'honey')
 })
 make('arcLamp',({disk,curve,lathe,cyl,ring})=>{
  disk(-.39,0,.032,.298,.784,.066,'mist')
  curve([[-.391,0,.048],[-.368,0,.601],[-.192,0,.891],[.064,0,.991],[.319,0,.979],[.373,0,.928]],.013,'chrome')
  lathe(.372,0,0,[[0,.943],[.069,.934],[.122,.893],[.141,.826],[.137,.809],[0,.81]],'ochre')
  cyl(.372,0,.806,.126,.014,'glow')
 })
 make('tripod',({post,lathe,tau,cyl})=>{
  for(let i=0;i<3;i++){
   const t=i*tau/3+.365
   post([.494*cos(t),.494*sin(t),0],[-.109*cos(t),-.109*sin(t),.819],.028,'oak',.041)
  }
  cyl(0,0,.737,.141,.058,'brass')
  lathe(0,0,0,[[.484,.792],[.391,.998],[.378,.994],[.454,.805]],'linen','z',undefined,false)
 })
 make('lantern',({lathe,seq,ring,cyl,pi,fine,many})=>{
  const n=fine?21:11
  const r=u=>.109+.372*pow(Math.sin(PI*u),.716)
  function pow(a,b){return Math.max(0,a)**b}
  lathe(0,0,0,seq(n+1,i=>[r(i/n)+(i%2?.021:0),i/n*.701]),'glow','z',undefined,false)
  many(7,(i,t)=>ring(0,0,t*.701,r(t)+.011,.009,'oak'))
  cyl(0,0,.861,.013,.29,'black')
  cyl(0,0,.727,.097,.068,'walnut')
 })
 make('halo',({turnX,ring,post,cyl,seq,tau})=>{
  for(const [r,z,t] of [[.466,.37,9],[.318,.146,-16]]){
   turnX(t,[0,0,z],()=>{
    ring(0,0,0,r,.027,'bronze')
    ring(0,0,-.024,r,.02,'glow')
   })
   for(const a of [0,2.094,4.188])post([r*cos(a),r*sin(a),z+r*sin(a)*sin(t*PI/180)],[.08*cos(a),.08*sin(a),.985],.004,'slate',.004,4)
  }
  cyl(0,0,.968,.101,.065,'coal')
 })
 for(const type of ['plant','palm'])make(type,({lathe,seq,surface,cyl,post,tube,N,many,fine,rich,tau,oval})=>{
  const palm=type==='palm',n=palm?(fine?9:6):(fine?15:8),h=palm?.281:.32,r=palm?.227:.305
  lathe(0,0,0,[[.72*r,0],[r*.84,.056],[r,.89*h],[1.05*r,.98*h],[r,h],[r*.915,.951*h]],palm?'linen':'terracotta')
  cyl(0,0,h*.955,r*.957,.026,'edge')
  many(n,(i,t)=>{
   const a=i*2.4+.33,u=cos(a),v=sin(a)
   if(palm){
    const m=fine?14:8
    const frond=seq(m+1,j=>{
     const f=j/m,k=(.105+.396*(1-.59*t))*f**1.715
     return [k*u,k*v,h*.937+(.657+.321*t)*f-.388*(1-t*.748)*f**4]
    })
    tube(frond,.0067,'fern',false,4)
    for(let j=3;j<m;j++)for(const dir of both){
     const [x,y,z]=frond[j],s=.099*sin(PI*j/m)+.041
     const tip=[x+dir*v*s+.042*u,y-dir*u*s+.042*v,z-.081*(j/m)-.01]
     const mid=[(x+tip[0])/2,(y+tip[1])/2,(z+tip[2])/2+.031]
     surface([[frond[j],frond[j+1]],[mid,[mid[0]+u*.037,mid[1]+v*.037,mid[2]+.012]],[tip,tip]],(i%3)?'leaf':'fern')
    }
   }else{
    const p=[.145*u,.145*v,.376+.485*t]
    post([0,0,.27],p,.011,'fern',.006,5)
    const rows=seq(9,j=>{
     const f=j/8,k=.143+(.314-.165*t)*f,w=.126*sin(f*PI)**.619,z=p[2]+.22*f-.235*f*f+.093*t*f
     return [[u*k-v*w,v*k+u*w,z],[u*k,v*k,z+.027*sin(f*PI)],[u*k+v*w,v*k-u*w,z]]
    })
    surface(rows,i%3===0?'moss':i%2?'leaf':'fern')
   }
  })
 })
 make('cactus',({cyl,ring,lathe,curve,oval,many,fine,tau})=>{
  lathe(0,0,0,[[.209,0],[.266,.226],[.302,.254],[.248,.258]],'terracotta')
  cyl(0,0,.24,.255,.025,'edge')
  const arm=(x,z,h,r)=>{
   cyl(x,0,z+h/2,r,h,'fern')
   oval(x,0,z+h,r*2,r*2,.112,'moss')
   if(fine)many(8,i=>cyl(x+r*cos(i*tau/8),r*sin(i*tau/8),z+h*.51,.013,h*.957,'leaf','z',.013,5))
  }
  arm(0,.231,.72,.144)
  curve([[0,0,.521],[-.316,0,.546],[-.376,0,.652]],.089,'moss')
  arm(-.377,.649,.152,.093)
  curve([[0,0,.42],[.285,0,.439],[.317,0,.525]],.087,'moss')
  arm(.318,.515,.143,.087)
  oval(.334,.082,.707,.109,.099,.083,'signal')
 })
 make('vase',({surface,seq,N,tau})=>{
  const profile=[[.313,0],[.44,.148],[.498,.423],[.454,.617],[.285,.764],[.152,.896],[.167,.979],[.204,.998],[.135,.992],[.097,.892],[.254,.717],[.001,.453]]
  const rows=profile.map(([r,z])=>seq(N,(i,u)=>[.152*sin(6*z)+r*cos(tau*u),r*sin(tau*u),z]))
  surface(rows,(i,j)=>[2,6,7].includes(j)?'brass':j>=8?'edge':'aqua',true)
 })
 make('knot',({box,tube,seq,tau,N,post})=>{
  box(0,0,.105,.677,.751,.209,'mist',.044)
  post([0,0,.197],[0,0,.349],.043,'bronze')
  tube(seq(N*4,(i,t)=>{const a=t*tau;return [(.29+.143*cos(3*a))*cos(2*a),.278*sin(3*a),.607+(.216+.131*cos(3*a))*sin(2*a)]}),.058,'brass',true)
 })
 make('islandRug',({smooth,prism,M})=>{
  const path=smooth([[-.485,.039],[-.372,-.369],[-.179,-.464],[.063,-.316],[.319,-.374],[.472,-.178],[.385,.107],[.367,.354],[.116,.464],[-.139,.364],[-.402,.395]],M)
  for(const [s,z,c] of [[1,.5,'linen'],[.908,.61,'terracotta'],[.844,.728,'sand'],[.532,.911,'sea'],[.327,1,'sage']])prism(path.map(([x,y])=>[x*s-(1-s)*.157,y*s+(1-s)*.104]),z-.497,z,c)
 })
 make('mirror',({smooth,prism,M})=>{
  const p=smooth([[-.448,.259],[-.326,.552],[-.27,.878],[-.068,.991],[.235,.861],[.474,.403],[.415,.131],[.071,.003],[-.273,.049]],M)
  prism(p,-.328,.472,'brass','y',true)
  prism(p.map(([x,z])=>[x*.914,.025+.946*z]),-.489,-.334,'mist','y',true)
  prism(p.map(([x,z])=>[x*.871,.036+.925*z]),-.508,-.487,'ice','y',true)
 })
 // Fallback for unlabelled native patches, old imports and custom user data.
 make('treatment',({box})=>box(0,0,.5,1,1,1,'terracotta'))
 make('untyped',({box})=>box(0,0,.5,1,1,1,'slate'))
})()
