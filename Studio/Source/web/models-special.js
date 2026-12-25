'use strict'
// Local measurements in metres, normalized by MeshKit to the edited dimensions.
;(()=>{
 const define=MeshKit.define,both=[-1,1],{PI,sin,cos}=Math
 define('rocker',({curve,post,cushion,box,rich})=>{
  for(const side of both){
   const x=side*.324
   curve([[x,-.558,.112],[x,-.415,.055],[x,-.031,.025],[x,.321,.047],[x,.547,.148]],.026,'walnut')
   curve([[x,-.34,.061],[x,-.229,.407],[x,-.198,.579],[x,.227,.574],[x,.377,.845]],.026,'honey')
   curve([[x,.289,.061],[x,.15,.369],[x,.325,.722],[x,.491,1.005]],.024,'walnut')
   post([x,-.235,.359],[x,.247,.344],.027,'walnut')
  }
  for(const [y,z] of [[-.231,.364],[.249,.355],[.456,.956]])post([-.34,y,z],[.34,y,z],.019,'walnut')
  cushion(0,-.022,.404,.618,.59,.139,'sage',.41)
  cushion(0,.313,.732,.618,.136,.678,'moss',.51,.41)
  if(rich)cushion(0,.314,.935,.429,.112,.186,'sage',.55,.35)
 })
 define('wheelchair',({box,cushion,post,ring,cyl,curve,many,tau,fine,rich})=>{
  for(const side of both){
   const x=.285*side,u=.22*side
   ring(x,.151,.309,.282,.026,'rubber','x')
   ring(x,.151,.309,.259,.008,'steel','x')
   ring(x+side*.042,.151,.309,.242,.012,'chrome','x')
   cyl(x,.151,.309,.041,.108,'slate','x')
   many(rich?20:fine?12:6,i=>{
    const a=i*tau/(rich?20:fine?12:6),p=[x,.151+.267*cos(a),.309+.267*sin(a)]
    post([x,.151,.309],p,.0036,'steel',.0036,4)
    if(i%3===0)post(p,[x+side*.042,.151+.242*cos(a),.309+.242*sin(a)],.006,'chrome',.006,5)
   })
   curve([[u,-.43,.126],[u,-.295,.44],[u,.192,.45],[u,.273,.874],[u,.308,.937],[u,.43,.93]],.018,'blue')
   post([u,.319,.936],[u,.455,.93],.025,'rubber')
   post([u,.184,.452],[u,.187,.273],.017,'chrome')
   curve([[u,.184,.273],[u,-.264,.221],[u,-.214,.087]],.016,'slate')
   cyl(u,-.225,.087,.077,.039,'rubber','x');cyl(u,-.225,.087,.043,.044,'steel','x')
   post([u,-.215,.428],[u,-.197,.66],.013,'chrome')
   box(u,0,.665,.061,.45,.042,'rubber',.025)
   box(u*.56,-.51,.132,.207,.172,.021,'coal',.026)
  }
  cushion(0,-.031,.47,.429,.482,.075,'slate',.31)
  cushion(0,.223,.7,.447,.061,.411,'ink',.34,.186)
  for(const side of both)post([.223*side,.18,.243],[-.223*side,.17,.434],.013,'chrome')
 })
 define('cornerDesk',({prism,arc,box,post})=>{
  const outline=[[-.94,-.785],[-.4,-.785],[-.4,-.06],...arc(-.16,-.06,.24,.24,8,PI,PI/2,false).slice(1),[.955,.18],[.955,.8],[-.94,.8]]
  prism(outline,.712,.758,'maple','z',false,'oak')
  for(const [x,y,dx,dy] of [[-.661,-.711,.417,0],[-.671,.694,.417,0]]){
   for(const s of both)post([x+s*dx/2,y,.031],[x+s*dx/2,y,.721],.024,'ink')
   box(x,y,.029,dx+.056,.053,.058,'coal')
  }
  box(.653,.51,.357,.513,.499,.714,'walnut',.025)
  for(let i=0;i<3;i++){
   box(.653,.241,.152+.219*i,.49,.038,.207,'linen',.013,'y')
   box(.653,.217,.193+.219*i,.14,.024,.017,'brass')
  }
 })
 define('bench',({band,turnZ,box,many,fine})=>{
  for(let n=0;n<5;n++)band(0,-1.763,1.86+.096*n,1.86+.096*n,.083,.418,.063,.963,2.179,n%2?'oak':'honey',fine?26:8)
  many(4,(_,u)=>turnZ((-31+62*u),[0,-1.763,0],()=>{
   box(0,2,.379,.093,.522,.088,'coal')
   for(const y of [1.824,2.169])box(0,y,.176,.066,.07,.352,'slate')
   box(0,2,.025,.081,.494,.05,'coal')
  }))
 })
 define('planar',({band,post,box,many,fine,rich})=>{
  const y=1.235,r=1.327
  for(const x of both){
   box(.231*x,0,.043,.132,.435,.084,'walnut',.042)
   post([x*.316,-.05,.075],[x*.316,-.05,1.69],.024,'bronze')
   box(x*.254,.012,.146,.133,.091,.178,'coal')
  }
  band(0,y,r,r,.038,.173,1.517,4.47,4.955,'rubber')
  for(const z of [.17,.67,1.161,1.677])band(0,y,r+.005,r+.005,.047,z,.028,4.47,4.955,'brass')
  many(rich?30:fine?16:8,(_,u)=>{
   const a=4.489+.448*u
   post([r*cos(a),y+r*sin(a),.207],[r*cos(a),y+r*sin(a),1.668],.004,'slate',.004,4)
  })
 })
 define('conch',({seq,N,tau,post,disk,lathe,ring,surface,oval,cyl,fine})=>{
  // Cross sections follow a shrinking logarithmic spiral in the vertical plane.
  const strips=seq(2*N+1,(i)=>{
   const t=i/(2*N),theta=t*2.19*PI-.87,r=.395*Math.exp(-1.42*t)
   const p=[0,.168+r*sin(theta),.312+r*cos(theta)*.728]
   const width=.16*(1-t)**1.74+.009
   return seq(N,(_,u)=>[p[0]+width*cos(tau*u),p[1]+width*sin(tau*u)*sin(theta),p[2]+width*sin(tau*u)*cos(theta)])
  })
  surface(strips,'honey',true)
  oval(0,-.096,.457,.471,.337,.432,'linen')
  cyl(0,-.239,.462,.189,.12,'coal','y',.196)
  lathe(0,-.302,.462,[[.189,0],[.173,-.032],[.154,-.029],[.139,-.033],[.059,.033],[0,.022]],'slate','y')
  ring(0,-.312,.462,.176,.01,'bronze','y');oval(0,-.319,.462,.128,.092,.128,'gold')
  disk(0,.015,.028,.393,.485,.056,'coal')
  for(const x of both)post([.114*x,-.027,.056],[.16*x,-.073,.331],.024,'bronze',.017)
 })
 define('stand',({box,cyl,post,curve,fine})=>{
  for(const a of both)for(const b of both){
   cyl(.205*a,.19*b,.021,.013,.042,'steel','z',.026)
   cyl(.16*a,.14*b,.902,.024,.036,'rubber')
  }
  box(0,0,.056,.48,.46,.048,'coal',.052)
  box(0,0,.085,.38,.36,.031,'slate',.04)
  cyl(0,0,.343,.061,.516,'ink')
  cyl(0,0,.722,.047,.318,'steel')
  cyl(0,0,.583,.076,.086,'rubber')
  post([.057,0,.578],[.124,0,.578],.017,'bronze',.027)
  box(0,0,.871,.394,.368,.033,'slate',.031)
  if(fine)curve([[0,.154,.872],[0,.147,.727],[0,.08,.59],[0,.071,.095],[0,.225,.067]],.009,'black')
 })
 define('micShield',({post,many,turnZ,box,ring,cyl,oval,fine,tau})=>{
  for(let i=0;i<3;i++)post([0,0,.22],[.316*cos(i*tau/3+.31),.266*sin(i*tau/3+.31),.021],.016,'slate')
  cyl(0,0,.696,.021,1.234,'coal')
  cyl(0,0,1.435,.016,.33,'steel')
  many(7,(_,u)=>turnZ(-72+144*u,[0,-.153,0],()=>{
   box(0,.339,1.497,.14,.024,.441,'slate',.016,'y')
   box(0,.307,1.497,.125,.052,.414,'petrol')
   if(fine)for(const x of [-.04,0,.04])box(x,.273,1.497,.017,.025,.391,'teal')
  }))
  post([0,.174,1.305],[0,-.061,1.305],.013,'steel')
  ring(0,-.061,1.416,.064,.008,'gold');cyl(0,-.061,1.408,.03,.192,'coal')
  oval(0,-.061,1.534,.076,.078,.102,'brass')
 })

 define('bassGuitar',({prism,smooth,post,curve,cyl,box,many,M,fine})=>{
  const rim=smooth([[-.067,.081],[-.181,.113],[-.207,.236],[-.14,.351],[-.172,.454],[-.134,.581],[-.097,.515],[-.049,.475],[.05,.453],[.108,.427],[.182,.452],[.154,.361],[.143,.31],[.217,.201],[.163,.112],[.074,.076]],M)
  prism(rim,-.083,-.018,'rouge','y',true,'brick')
  prism(smooth([[-.042,.234],[.079,.212],[.149,.214],[.112,.313],[.128,.391],[.021,.354],[-.077,.39]],M),-.088,-.084,'linen','y')
  box(0,-.051,.737,.069,.059,.646,'maple',.009)
  box(0,-.086,.717,.068,.015,.671,'edge')
  prism([[-.033,1.029],[.031,1.026],[.089,1.15],[.083,1.206],[.04,1.226],[-.017,1.169]],-.08,-.047,'honey','y')
  for(const z of [.255,.354])box(0,-.092,z,.101,.02,.033,'coal',.005)
  box(0,-.099,.164,.105,.025,.038,'chrome')
  many(4,(i,t)=>{
   const x=(t-.5)*.061
   post([x,-.12,.167],[x*.746,-.103,1.071+.131*t],.0027,'chrome',.0023,5)
   post([t*.053,-.054,1.078+.121*t],[-.069+.053*t,-.054,1.078+.121*t],.008,'steel',.015)
   cyl(.086+.063*t,-.102,.154+.131*t,.014,.021,'black','y')
  })
  if(fine)many(19,(_,t)=>box(0,-.096,.418+.613*t**1.34,.068,.008,.004,'steel'))
  for(const s of both){
   curve([[.148*s,-.173,.018],[.176*s,.16,.018],[.091*s,.12,.171],[.035*s,.066,.657]],.014,'rubber')
   post([.143*s,.121,.086],[.143*s,-.119,.086],.014,'black')
  }
 })
 define('marimba',({box,post,cyl,many,fine})=>{
  for(const x of [-.836,.836]){
   const d=x<0?.35:.212
   for(const s of both){
    cyl(x,s*d,.057,.052,.04,'coal','x')
    post([x,s*d,.079],[x,-s*d,.761],.03,'slate')
   }
   box(x,0,.114,.092,2*d+.04,.052,'ink')
  }
  for(const s of both)post([-1,s*.32,.754],[1,s*.195,.754],.023,'ink')
  box(0,0,.375,1.69,.031,.047,'walnut')
  many(fine?28:16,(i,t)=>{
   const x=2*t-1,w=fine?.066:.115,H=.54-.351*t
   box(x,-.138,.793,w,.556-.267*t,.046,i%3?'walnut':'edge',.007)
   cyl(x,-.102,.758-H/2,w*.417,H,'brass','z',w*.441,8)
   if(![2,6].includes(i%7)){
    box(x+w*.5,.175,.854,w,.5-.231*t,.048,'oak',.006)
    cyl(x+w*.5,.157,.803-H*.44,w*.424,.88*H,'bronze','z',w*.458,8)
   }
  })
 })
 define('foldCloud',({tri,post})=>{
  const p=(i,j)=>[(i-2)*.646+(j%2)*.082,(j-1.5)*.6,(i+j)%2?.174:.04]
  for(let i=0;i<4;i++)for(let j=0;j<3;j++){
   const a=p(i,j),b=p(i+1,j),c=p(i+1,j+1),d=p(i,j+1)
   tri(a,b,c,['sea','mist','teal'][(i*2+j)%3])
   tri(c,d,a,['aqua','sage','linen'][(i+j)%3])
  }
  for(const i of [0,2,4])for(const j of [0,3]){
   const a=p(i,j);post(a,[a[0],a[1],.48],.006,'steel')
  }
 })
 define('elliptic',({box,prism,arc,curve,many,fine,N})=>{
  const cap=arc(0,.136,.72,.273,N,PI,2*PI,false)
  prism(cap,.023,1.014,'oak','z',true,'maple')
  box(0,.151,.519,1.457,.042,1.04,'walnut',.017,'y')
  many(fine?11:5,(_,u)=>{
   const t=PI+.154+(PI-.308)*u,x=.72*cos(t),y=.136+.273*sin(t)
   curve([[x,y,.028],[x,y-.005,.521],[x,y,1.012]],.009,'walnut')
  })
 })
 define('vine',({post,lathe,ring,many,tau,seq,tube,tri,cyl,fine})=>{
  cyl(0,0,1.423,.058,.039,'slate')
  for(let j=0;j<3;j++)post([0,0,1.421],[.222*cos(j*tau/3),.222*sin(j*tau/3),.829],.005,'honey')
  lathe(0,0,.522,[[0,0],[.086,.008],[.176,.069],[.211,.148],[.221,.27],[.223,.316],[.191,.319],[.195,.196],[0,.19]],'terracotta')
  ring(0,0,.831,.223,.012,'gold')
  cyl(0,0,.806,.205,.018,'walnut')
  many(9,(i,t)=>{
   const a=i*tau/9,l=.416+.406*(.5+.5*cos(3*a)),dx=cos(a),dy=sin(a)
   const stalk=seq(fine?17:9,(_,u)=>{
    const r=.278*(1-Math.exp(-10*u))+.025*sin(11*u+i)
    return [dx*r,dy*r,.843+.163*sin(Math.min(1,u*2.4)*PI)-l*u*u]
   })
   tube(stalk,.007,'fern')
   for(const [j,p] of stalk.entries()){
    if(j<2)continue
    const s=(j%2?1:-1),[x,y,z]=p
    const mid=[x-dy*.064*s+dx*.035,y+dx*.064*s+dy*.035,z-.031]
    const tip=[x-dy*.102*s+dx*.047,y+dx*.102*s+dy*.047,z-.103]
    for(const h of both){
     const q=[mid[0]+h*dy*.03,mid[1]-h*dx*.03,mid[2]-h*.039]
     const col=['moss','leaf','fern'][(i+j+(h+1)/2)%3]
     tri(p,mid,q,col);tri(mid,tip,q,col)
    }
   }
  })
 })
 define('mobile',({post,prism,smooth,M,turnZ,cyl})=>{
  cyl(0,0,1.34,.054,.026,'brass')
  const drop=(a,b,r=.005)=>post(a,b,r,'bronze')
  drop([0,0,1.344],[0,0,1.066])
  drop([-.674,.257,1.107],[.578,-.22,1.031],.013)
  drop([-.674,.257,1.107],[-.674,.257,.881])
  drop([.578,-.22,1.031],[.578,-.22,.741])
  drop([-.327,.079,1.088],[-.327,.079,.539])
  drop([-.589,-.224,.53],[-.073,.375,.55],.01)
  drop([.578,-.22,.741],[.25,.233,.63],.013)
  for(const [x,y,z,w,h,color,a] of [[-.674,.257,.881,.319,.288,'ochre',-15],[.578,-.22,.741,.397,.511,'terracotta',18],[-.589,-.224,.53,.262,.305,'ink',-21],[-.073,.375,.55,.313,.521,'teal',33],[.25,.233,.63,.223,.239,'sage',-8]]){
   turnZ(a,[x,y,z],()=>prism(smooth([[0,0],[w*.464,-h*.286],[w*.172,-h*.902],[-w*.214,-h],[-w*.514,-h*.647],[-w*.32,-h*.209]],M),-.007,.007,color,'y',true))
  }
 })
 define('ledWall',({turnZ,box,prism,many,fine})=>{
  for(let j=-2;j<=2;j++){
   turnZ(-j*9.4,[j*.863,-.073*j*j,0],()=>{
    box(0,0,1.278,.884,.099,2.097,'coal',.031,'y')
    box(0,-.055,1.278,.861,.022,2.055,'ink')
    many(fine?13:6,(i,t)=>{
     const h=.226+1.209*(.5+.5*sin((t+j)*3.04))**4+.316*cos((t+j)*1.47)**2
     box((t-.5)*.795,-.075,.33+h*.5,.623/(fine?13:6),.014,h,['aqua','sea','blue','teal'][j+2===4?0:j+2])
    })
    for(const x of [-.312,.312]){
     box(x,.076,1.181,.069,.071,2.23,'slate')
     box(x,.033,.042,.119,.584,.084,'coal',.021)
    }
   })
  }
 })
 define('movingHead',({box,cyl,lathe,ring,turnX,turnZ,post,many,tau,fine})=>{
  box(0,0,.071,.396,.318,.142,'coal',.057)
  box(0,-.159,.068,.097,.01,.038,'blue')
  cyl(0,0,.153,.133,.057,'rubber')
  turnZ(-14,[0,0,.164],()=>{
   for(const x of both){
    box(.177*x,0,.15,.046,.119,.316,'mesh',.051,'x')
    cyl(.179*x,0,.254,.061,.058,'coal','x')
   }
   turnX(-27,[0,0,.24],()=>{
    lathe(0,0,0,[[0,-.216],[.156,-.216],[.164,-.198],[.142,-.101],[.134,.086],[.113,.146],[0,.147]],'coal','y')
    ring(0,-.218,0,.142,.011,'slate','y')
    cyl(0,-.221,0,.066,.017,'glow','y')
    many(fine?9:6,i=>{
     const a=i*tau/(fine?9:6)
     cyl(.104*cos(a),-.221,.104*sin(a),.028,.017,'gold','y')
    })
    for(let j=0;j<4;j++)ring(0,.026+j*.028,0,.137-j*.004,.007,'mesh','y')
   })
  })
 })
})()
