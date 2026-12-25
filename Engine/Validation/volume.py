import json,subprocess,copy,math,statistics,time,sys
from pathlib import Path
p=subprocess.Popen([sys.argv[1] if len(sys.argv)>1 else '../Target/release/roomtone-engine.exe','v2-batch'],stdin=subprocess.PIPE,stdout=subprocess.PIPE)
q=json.loads(Path('examples/v2/05-array.json').read_text())
def run(m,x):
 p.stdin.write((json.dumps(dict(schema=q['schema'],method=m,input=x))+'\n').encode());p.stdin.flush()
 a=json.loads(p.stdout.readline());assert a['ok'],a.get('error')
 r=a['audit']['run']
 print(m,round(r['elapsed_ms'],3),r['path_cache_hits'],r['largest_kernel_estimate_bytes'],a['audit']['result_sha256'],flush=True)
 return a['result']
try:
 s=q['input']['scene'];s['sources']=s['sources'][:1];s['sources'][0]['pos_m']=[1,1,1];s['hz']=[250]
 model=dict(scene=s,settings=dict(method='geometric',order=0))
 pts=[[1.3+4.5*((i*k)%101)/101 for k in [7,13]]+[1.1+1.7*((i*23)%101)/101] for i in range(1,101)]
 ref=run('solve',dict(model,scene=dict(s,receivers=[dict(id='r'+str(i),pos_m=v) for i,v in enumerate(pts)])))['receivers']
 wall=run('field',dict(model,min_m=[1.2,6,1],max_m=[6,6,3],grid=[4,1,4]));assert wall['masked']==16
 prev=1e9
 for depth in [1,2,3]:
  z=run('field',dict(model,min_m=[1.2,1.2,1],max_m=[6,5.9,3],depth=depth,threshold_db=0.001))
  errors=[]
  for pt,r in zip(pts,ref):
   lo,hi,_,ids,*_=next(l for l in z['leaves'] if all(a<=b<=c for a,b,c in zip(l[0],pt,l[1])))
   v=sum(z['samples'][i][1][0]*math.prod(1-abs(a-b)/(h-l) for a,b,l,h in zip(z['samples'][i][0],pt,lo,hi)) for i in ids)
   errors.append(abs(10*math.log10(v/r['bands'][0]['mean_square_pa2'])))
  avg=statistics.mean(errors);print(depth,len(z['samples']),avg,max(errors),z['unresolved']);assert avg<prev;prev=avg
 s['room']['size_m']=[80,55,18]
 s['sources']=[dict(s['sources'][0],id='a'+str(i),pos_m=[3,5+6*i,7]) for i in range(8)]
 model['settings']['order']=1
 x=dict(model,min_m=[8,2,1],max_m=[78,53,3],grid=[32,16,2])
 a=run('field',x);b=run('field',x);assert a==b
finally:
 p.stdin.close();p.wait(timeout=10)


