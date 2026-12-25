"""Exercise one engine process using offline JSONL only. No system audio or user files."""
import ctypes,sys,json,time,subprocess,platform,hashlib,os,statistics,datetime
from pathlib import Path
exe=Path(sys.argv[1]).resolve()
d=Path(sys.argv[2]).resolve()
seconds=float(sys.argv[3])
d.mkdir(exist_ok=False,parents=True)
def dump(file,x):(d/file).write_text(json.dumps(x,ensure_ascii=False,indent=2))
def digest(b):return hashlib.sha256(b).hexdigest()
inputs=sorted(f for f in Path('examples/v2').glob('*.json') if f.name[:2] in ['01','02','03','04','05','06','07','08','09','10'] or f.name=='review_geometry.json')
records=[json.loads(f.read_bytes()) for f in inputs]
records.append(dict(schema='roomtone.compute/2.0',method='field',input=dict(records[0]['input'],min_m=[.1,.1,1.],max_m=[6.,5.,1.],grid=[20,20,1])))
bad=dict(records[0],method='no_such_method')
names=[f.stem for f in inputs]+['400_receiver_grid']
dump('workload.json',dict(executable=str(exe),sha256=digest(exe.read_bytes()),duration_target_s=seconds,platform=platform.platform(),started=datetime.datetime.now().astimezone().isoformat(),inputs=records,bad=bad))
child=subprocess.Popen([exe,'v2-batch'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=(d/'stderr.log').open('wb'))
def run(q):
 child.stdin.write(json.dumps(q,separators=(',',':')).encode()+b'\n');child.stdin.flush()
 v=json.loads(child.stdout.readline())
 if q is bad:
  assert not v['ok'] and v['error']['code']=='unsupported',v.get('error')
  return
 assert v['ok'],v.get('error')
 return v['audit']['result_sha256']
def memory():
 buf=(ctypes.c_uint64*12)()
 assert ctypes.windll.psapi.GetProcessMemoryInfo(ctypes.c_void_p(int(child._handle)),ctypes.byref(buf),ctypes.sizeof(buf))
 return list(map(int,(buf[1],buf[2],buf[9])))
try:
 ref=list(map(run,records));dump('reference.json',dict(zip(names,ref)))
 n=errors=0
 start=time.monotonic();prev=-100;trace=[];lat=[]
 with (d/'series.jsonl').open('w',encoding='utf-8') as log:
  while True:
   if n%40==0:
    run(bad);errors+=1
   i=n%len(records)
   t=time.monotonic()
   assert run(records[i])==ref[i],(n,i)
   lat.append((time.monotonic()-t)*1000)
   n+=1
   elapsed=time.monotonic()-start
   if elapsed-prev>=30 or elapsed>=seconds:
    peak,ws,private=memory()
    row=dict(elapsed_s=elapsed,calls=n,recoveries=errors,peak_working_set=peak,working_set=ws,private_bytes=private,mean_wall_ms=statistics.mean(lat),max_wall_ms=max(lat))
    print(json.dumps(row),file=log,flush=True);prev=elapsed;trace.append(row);lat=[]
   if elapsed>=seconds:break
   time.sleep(.04)
 child.stdin.close()
 assert child.wait(timeout=20)==0
 delta=trace[-1]['private_bytes']-trace[min(2,len(trace)-1)]['private_bytes']
 ok=delta<16*1024*1024
 dump('outcome.json',dict(ok=ok,gate='identical result hashes, recovery after rejected requests, private bytes net growth after warmup below 16 MiB',private_growth=delta,final=trace[-1],closed_normally=True))
 assert ok,delta
finally:
 if not child.stdin.closed:child.stdin.close()
 child.wait(timeout=30)

