"""Run against a built executable on Windows. No external packages."""
from pathlib import Path
import subprocess,sys,json,ctypes as ct,urllib.request as req,urllib.error,time,threading,statistics,copy,platform,os,hashlib
from contextlib import contextmanager
G=Path(__file__).resolve().parents[1]
exe=Path(sys.argv[1]).resolve()
out=Path(sys.argv[2]) if len(sys.argv)>2 else G/'evidence'
read=lambda f:json.loads(f.read_text('utf-8'))
screen=read(G/'examples/screen.json')
heavy=read(G/'examples/studio.json')
heavy['threads']=1
heavy['grid']['n']=201
heavy['sources']=[{**heavy['sources'][0],'id':'P'+str(i),'level_db':-i}for i in range(16)]
def ms():return time.perf_counter_ns()/1e6
def save(n,d):(out/n).write_text(json.dumps(d,ensure_ascii=False,indent=2),encoding='utf-8')
def counters(proc):
 h=ct.c_void_p(proc._handle);v=[ct.c_uint64() for i in range(4)]
 if not ct.windll.kernel32.GetProcessTimes(h,*[ct.byref(i)for i in v]):raise OSError(ct.get_last_error())
 class PMC(ct.Structure):
  _fields_=[('cb',ct.c_ulong),('faults',ct.c_ulong)]+[(n,ct.c_size_t)for n in ('peak','current','a','b','c','d','e','f')]
 m=PMC();m.cb=ct.sizeof(m)
 if not ct.windll.psapi.GetProcessMemoryInfo(h,ct.byref(m),m.cb):raise OSError(ct.get_last_error())
 return ((v[2].value+v[3].value)/10000,m.current/2**20,m.peak/2**20)
@contextmanager
def runner():
 with subprocess.Popen([exe,'serve','0'],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,creationflags=subprocess.CREATE_NO_WINDOW) as proc:
  try:
   url=proc.stdout.readline().decode().strip()
   assert url.startswith('http://127.0.0.1:')
   opener=req.build_opener(req.ProxyHandler({}))
   def call(route,data=None,prio=0,timeout=120000):
    q=req.Request(url+'v1/'+route,None if data is None else json.dumps(data).encode(),{'Content-Type':'application/json','X-Priority':str(prio),'X-Timeout-Ms':str(timeout)})
    try:
     with opener.open(q,timeout=25)as r:return json.load(r)
    except req.URLError as error:
     print("request failed",url,route,"engine pid",proc.pid,"exit",proc.poll(),"time",time.monotonic(),"reason",error,flush=True)
     raise
   yield call,proc
  finally:proc.terminate();proc.wait(5)
def route(job):return 'jobs/'+str(job['id'])
def wait(call,j):
 events=[];t=ms()
 while j['state']in ('queued','running'):
  assert ms()-t<20000
  events.append([j['state'],j['done']]);time.sleep(.002)
  j=call(route(j))
 return j,events
def must_fail(fn):
 try:fn()
 except urllib.error.HTTPError as ex:
  msg=json.loads(ex.read())['error'];assert ex.code==400;return msg
 raise AssertionError('accepted invalid input')
def test():
 with runner() as (api,p):
  info=api('info');assert [v['id'] for v in info['algorithms']]==['direct@1','image1@1','image2@1','image3@1','image4@1']
  assert api('validate',screen)=={'valid':True}
  bad=copy.deepcopy(screen);bad['sources'][0]['pos'][0]=.1
  errors=[must_fail(lambda:api('jobs',bad)),must_fail(lambda:api('jobs',dict(screen,junk=True))),must_fail(lambda:api('jobs',dict(screen,schema='future/2')))]
  first=api('jobs',heavy);second=api('jobs',dict(heavy,threads=2));queued=api('jobs',screen,2)
  assert queued['state']=='queued'
  assert api(route(queued)+'/cancel',{})['state']=='cancelled'
  time.sleep(.015)
  progress=api(route(first));assert progress['state']=='running' and 0<progress['done']<progress['total']
  cancelled,events=wait(api,api(route(first)+'/cancel',{}))
  assert cancelled['state']=='cancelled'
  errors.append(must_fail(lambda:api(route(first)+'/result')))
  finished,evt=wait(api,second);assert finished['state']=='done' and finished['done']==finished['total']
  j,_=wait(api,api('jobs',screen));r=api(route(j)+'/result')
  again=api('jobs',screen);assert again['cache_hit'] and api(route(again)+'/result')==r
  new=copy.deepcopy(screen);new['materials'][1]['tl_db'][1]=18
  other=api('jobs',new);assert not other['cache_hit']
  other,_=wait(api,other);result=api(route(other)+'/result');assert result['pairs'][0]['direct']['pressure'][1]<r['pairs'][0]['direct']['pressure'][1]
  assert r==dict(json.loads(subprocess.check_output([exe,'solve',G/'examples/screen.json'])),compute_ms=r['compute_ms'],generated_unix_ms=r['generated_unix_ms'])
  for i in range(24):api('jobs',screen)
  errors.append(must_fail(lambda:api(route(j))))
  save('jobs.json',dict(info=info,progress=progress,cancelled=cancelled,concurrent=finished,invalid=errors,cache=again,changed=other,queued=queued))
  print('PASS API integration, overlap, queued + active cancellation, no stale result, cache + invalidation, expiry, CLI parity',progress)
def bench():
 results=[]
 for n in [0,11,41,101,201]:
  for threads in ([1] if n<=11 else [1,4]):
   with runner()as(api,p):
    s=copy.deepcopy(screen);s['threads']=threads
    if n:s['grid']['n']=n
    else:s['grid']=None
    def run():
     t=ms();j=api('jobs',s)
     while j['state'] in ('queued','running'):j=api(route(j))
     assert j['state']=='done'
     raw=api(route(j)+'/result')
     return dict(wall_ms=ms()-t,solver_ms=raw['compute_ms'],queue_ms=j['queue_ms'],encode_ms=j['encode_ms'],bytes=j['bytes'],service_ms=j['elapsed_ms'],cache=j['cache_hit'],workers=raw['workers'])
    s['sources'][0]['device']['origin']='warm';run()
    start=counters(p);t=ms();arr=[]
    for j in range(7):
     s['sources'][0]['device']['origin']='fixture '+str(j);arr.append(run())
    elapsed=ms()-t;end=counters(p);cached=[run()for i in range(5)]
    assert all(a['cache'] for a in cached) and not any(a['cache'] for a in arr)
    median=lambda a,k:round(statistics.median(r[k]for r in a),5)
    row=dict(n=n,points=1+n*n,workers=arr[0]['workers'],kernel=median(arr,'solver_ms'),service=median(arr,'service_ms'),encode=median(arr,'encode_ms'),queue=median(arr,'queue_ms'),bytes=median(arr,'bytes'),wall=median(arr,'wall_ms'),cacheWall=median(cached,'wall_ms'),CPU_ms_7=end[0]-start[0],cpu_pct_1core=round(100*(end[0]-start[0])/elapsed,1),rss_end_MiB=round(end[1],2),peak_MiB=round(end[2],2))
    print(row);results.append(dict(**row,trials=arr,cached=cached))
 save('performance.json',dict(platform=platform.platform(),logical=os.cpu_count(),engine_sha256=hashlib.sha256(exe.read_bytes()).hexdigest(),results=results))
if __name__=='__main__':
 assert __debug__;test();bench()
