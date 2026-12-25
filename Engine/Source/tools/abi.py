"""Check the versioned scalar ABI. Requires an x64 Windows build. Optional archived C consumer and probe paths."""
from pathlib import Path
import subprocess,sys,csv,ctypes as c,json,os,hashlib,tempfile,shutil
g=Path(__file__).resolve().parents[1]
exe=Path(sys.argv[1]).resolve()
dll=exe.with_name('roomtone_acoustic.dll')
dest=Path(sys.argv[2]) if len(sys.argv)>2 else g/'evidence'
sha=lambda f:hashlib.sha256(f.read_bytes()).hexdigest()
rec={'dll':sha(dll),'exe':sha(exe),'python':sys.version.split()[0]}
with tempfile.TemporaryDirectory(prefix='rt-check-') as wd:
 d=Path(wd)
 shutil.copyfile(dll,d/dll.name)
 shutil.copyfile(g/'compat/vectors.csv',d/'vectors.csv')
 def run(*cmd):
  return subprocess.check_output(cmd,cwd=d,timeout=12).decode().strip()
 if len(sys.argv)>3:
  consumer=Path(sys.argv[3])
  assert sha(consumer)=='4b14e063ea0251d4ebb3b126481b9e3d1c8f773a7431a82d069f108c5bbebf1d'
  shutil.copyfile(consumer,d/'consumer.exe')
  rec['C']=run(d/'consumer.exe',dll.name,'vectors.csv')
 compiler=Path(os.environ['WINDIR'])/'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
 run(compiler,'/nologo','/platform:x64','/warnaserror+','/out:test.exe',g/'compat/ConsumerFix.cs')
 rec['C#']=run(d/'test.exe',dll.name,'vectors.csv')
def abi(path):
 lib=c.CDLL(str(path))
 assert lib.roomtone_acoustic_abi_version()==65536
 f=lib.roomtone_direct_v1;f.argtypes=[c.POINTER(c.c_double)]*2;f.restype=c.c_int32
 def invoke(vals):
  inp=(c.c_double*10)(*vals);out=(c.c_double*4)()
  rc=f(inp,out)
  return rc,list(out)
 assert f(None,None)==-1
 return invoke
fn=abi(dll)
with (g/'compat/vectors.csv').open(encoding='utf-8-sig')as file:
 rows=list(csv.reader(file))[1:];assert len(rows)==11
 for r in rows:
  rc,v=fn(list(map(float,r[1:11])));assert rc==0 and max(abs(u-float(w))for u,w in zip(v,r[11:],strict=True))<1e-12
rec['python_count']=len(rows)
from importlib.util import spec_from_file_location,module_from_spec
spec=spec_from_file_location("batch",g/"sdk"/"batch.py")
mod=module_from_spec(spec);spec.loader.exec_module(mod)
items=[list(map(float,r[1:11])) for r in rows]
bad=items[0].copy();bad[-1]=float('nan')
fields=mod.direct_batch(dll,[items[0],bad,*items])
assert fields[1]==(-4,(0.,0.,0.,0.)) and fields[0]==fields[2]
for row,(rc,result) in zip(rows,fields[2:],strict=True):
 assert rc==0 and max(abs(u-float(w))for u,w in zip(result,row[11:],strict=True))<1e-12
assert len(mod.direct_batch(dll,[items[0]]*65536))==65536
batch_fn=c.CDLL(str(dll)).roomtone_direct_batch_v1
assert batch_fn(None,1,None,None)==-1 and batch_fn(None,0,None,None)==-5 and batch_fn(None,65537,None,None)==-5
rec['batch']={'count':len(fields),'statuses':[r[0] for r in fields],'max_count_test':65536}
assert fn([8,9,3,.1,2,1,4,4,2,20])[0]==-3
data=(g/'examples/screen.json').read_bytes()
batch=subprocess.run([exe,'batch'],input=b'x'*1100000+b'\n'+json.dumps(json.loads(data)).encode()+b'\n',capture_output=True,check=True)
first,second=map(json.loads,batch.stdout.splitlines())
assert 'error' in first and 'pairs'in second
rec['bounded_batch_recovery']=True
if len(sys.argv)>4:
 old=Path(sys.argv[4])
 assert sha(old)=='3ee35fdfb568f7bb1077ed3ebecee78ff492e8ccf7dbc9f77bef3ceec837501b'
 rec['old_probe']=sha(old)
 vals=[8,9,3,2,4,1.5,6,4,1.5,20]
 rec['old_pressure']=abi(old)(vals)[1][-1];rec['compat_pressure']=fn(vals)[1][-1]
 rec['actual_scene_pressure']=second['pairs'][0]['direct']['pressure'][1]
 assert rec['old_pressure']==rec['compat_pressure']==.25
 assert abs(rec['actual_scene_pressure']-.25*10**(-12/20))<1e-12
(dest/'abi.json').write_text(json.dumps(rec,indent=2),encoding='utf-8');print(rec)
