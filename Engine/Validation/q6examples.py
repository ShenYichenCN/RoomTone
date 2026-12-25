from pathlib import Path
import math,copy,json,subprocess,sys,hashlib,time
exe=Path(sys.argv[1]).resolve()
out=Path(sys.argv[2]);out.mkdir(exist_ok=False,parents=True)
p=Path('examples/v2')
failed=[]
for f in sorted(p.glob('*.json')):
 t=time.perf_counter()
 r=subprocess.run([exe,'v2',f],capture_output=True)
 (out/(f.stem+'.log')).write_bytes(r.stdout+r.stderr)
 try:
  o=json.loads(r.stdout);assert o['ok'],o.get('error')
  a=o['result']
  if f.name.startswith('10-'):
   assert abs(a['input_standard_db'][0]-.25)<1e-9
  if f.name.startswith('11-'):
   z=a['rows'][0];e=z['bins_pa2']
   assert abs(sum(e)-z['total_pa2'])<1e-10
   for ms in [50,80]:
    assert abs(10*math.log10(sum(e[:ms])/sum(e[ms:]))-z['c%d_db'%ms])<1e-8
   print('clarity change',a['max_change_db'],z['cutoff_power_fraction'],z['c50_db'],z['c80_db'])
  if f.name.startswith('12-'):
   scores=[]
   for v in a['rows']:
    row=v['clarity']['rows'][0]
    score=((row['c50_db']-8)**2+(row['c80_db']-12)**2)/18+((v['mean_db']-78)/4)**2+((v['eyring_s'][0]-.35)/.05)**2
    assert abs(score-v['score'])<1e-9
    scores.append(score)
   assert scores.index(min(scores))==a['best_index']
   print('score',scores)
  print(f.stem,o['audit']['result_sha256'],round(time.perf_counter()-t,4),flush=True)
 except Exception as e:print('FAILED',f,e);failed.append(f.name)
assert not failed,failed

