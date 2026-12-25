"""Offline numerical and interoperability checks, Windows x64, Python 3.11+, Node 24+."""
from pathlib import Path
import sys, subprocess as sp, json, hashlib, os, datetime, time
if not __debug__: raise RuntimeError('Remove -O. The tests require assertions.')
root=Path(__file__).resolve().parents[1]
src=root/'Engine/Source'
exe=root/'build/cargo/release/roomtone-engine.exe'
assert exe.is_file(), 'Run build.ps1 first'
tests=root/'Engine/Validation'
out=root/'build'/('check-'+datetime.datetime.now().strftime('%Y%m%d-%H%M%S-%f'))
out.mkdir(parents=True,exist_ok=False)
log={'binary':hashlib.sha256(exe.read_bytes()).hexdigest(),'cases':{}}
def run(name,*args):
    start=time.perf_counter()
    with (out/(name+'.log')).open('wb') as f:
        rc=sp.run(args,cwd=src,stderr=sp.STDOUT,stdout=f,timeout=480,env={**os.environ,'PYTHONUTF8':'1','PYTHONDONTWRITEBYTECODE':'1'}).returncode
    log['cases'][name]=dict(rc=rc,seconds=time.perf_counter()-start)
    (out/'report.json').write_text(json.dumps(log,indent=2),'utf8')
    print(name,rc,flush=True)
def py(name,f,*a):run(name,sys.executable,'-B','-X','utf8',f,*a)
py('audit',root/'tools/audit.py')
for script in ('compare','physics','high','analysis','coverage','transport'):
    run(script,'node','tools/'+script+'.cjs',exe,out/(script+'.json') if script in ('coverage','transport') else out)
for order in ['2','4']:
    run('legacy'+order,'node','tools/legacy.cjs',exe,'reference/legacy',out,order)
for script in ('theory','scheduler','limits','sdk','abi','joint'):
    py(script,'tools/'+script+'.py',exe,out)
for script in ('cartesian6','q6sdk','volume','sweep6'):
    py(script,tests/(script+'.py'),exe)
for script in ('q6examples','scale8'):
    py(script,tests/(script+'.py'),exe,out/script)
py('mesh',tests/'mesh.py',out/'mesh',exe)
for f in sorted((root/'Studio/Exchange').glob('sim-*.json')):
    run(f.stem,exe,'v2',f)
    if log['cases'][f.stem]['rc']==0:
        result=json.loads((out/(f.stem+'.log')).read_bytes())
        assert result['ok'] and len(result['result']['receivers'])==12
if '--gpu' in sys.argv:
    run('gpu','cargo','test','--release','--frozen','--target-dir',root/'build/cargo','--test','v2_fdtd','--','--include-ignored','--nocapture')
if '--audio' in sys.argv:
    run('audio','node','tools/soak-clock.cjs',exe,out/'audio.json')
if '--soak' in sys.argv:
    sp.run([sys.executable,'-B',tests/'q6soak.py',exe,out/'soak','1200'],check=True,cwd=src,timeout=1300)
print(out)
sys.exit(int(any(row['rc'] for row in log['cases'].values())))
