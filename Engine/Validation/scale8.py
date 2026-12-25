"""Run a duct case without changing the original 1e-9 gate. Exact plane-wave pressure."""
import subprocess as sp, json,sys,cmath,math,time,hashlib
from pathlib import Path
exe=Path(sys.argv[1]).resolve()
dest=Path(sys.argv[2]); dest.mkdir(parents=True,exist_ok=False)
cases=[('fem',20),('fem',28),('bem',14),('bem',21)]
for method,n in cases:
 q=dict(schema='roomtone.compute/2.0',method=method,options=dict(max_work=20000000000,memory_mib=768,timeout_ms=300000),input=dict(domain=dict(kind='box',size_m=[2,1,1],divisions=[2*n,n,n]),speed_m_s=340,density_kg_m3=1.2,hz=[40],boundaries={'box.west':{'pressure_pa':[[1,0]]},'box.east':{'impedance_pa_s_m':[[408,0]]}},probes_m=[[.73,.5,.5],[1.25,.55,.34]]))
 t=time.monotonic()
 proc=sp.run([exe,'v2','-'],input=json.dumps(q).encode(),stdout=sp.PIPE,timeout=340)
 y=json.loads(proc.stdout); elapsed=time.monotonic()-t
 data=dict(request=q,response=y,sha256=hashlib.sha256(exe.read_bytes()).hexdigest(),elapsed_s=elapsed)
 fname=dest/f'{method}-{n}.json'
 fname.write_text(json.dumps(data,indent=2),'utf8')
 assert y['ok'],y['error']
 a=y['result'];band=a['bands'][0]
 expected=[cmath.exp(-2j*math.pi*40*p[0]/340) for p in q['input']['probes_m']]
 err=[abs(complex(*pair)-ref) for pair,ref in zip(band['pressure_pa'],expected)]
 data.update(errors_pa=err,expected_pa=[[z.real,z.imag] for z in expected])
 fname.write_text(json.dumps(data,indent=2),'utf8')
 print(method,n,a['unknowns'],max(err),band['residual'],elapsed,y['audit']['run']['largest_kernel_estimate_bytes'],flush=True)
 assert band['residual']<=1e-9 and max(err)<.002

