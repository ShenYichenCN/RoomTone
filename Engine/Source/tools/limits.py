import tomllib
from pathlib import Path
expected_version=tomllib.loads((Path(__file__).resolve().parents[1]/"Cargo.toml").read_text(encoding="utf8"))["package"]["version"]
"""Resource and numeric boundaries. No modification of the reference cases."""
from accept import *
import math
assert __debug__
def valid(s):
 d=json.loads(subprocess.check_output([exe,'solve'],input=json.dumps(s).encode()))
 assert all(math.isfinite(x) for r in d['receivers'] for k in r for x in r[k])
 return d
s=read(G/'examples/patches.json');s['grid']=None;s['receivers']=[dict(s['receivers'][0],id='R'+str(i))for i in range(1024)]
def require_invalid(v):
 a=subprocess.run([exe,'solve'],input=json.dumps(v).encode(),capture_output=True)
 assert a.returncode==2
 return json.loads(a.stderr.decode())['error']
r=valid(s);assert len(r['pairs'])==1024
bad=[require_invalid(dict(s,receivers=s['receivers']+[dict(s['receivers'][0],id='extra')]))]
s['sources']=[dict(s['sources'][0],id='S'+str(i))for i in range(4)]
bad.append(require_invalid(s));s['algorithms'].pop()
d=valid(s);assert len(d['pairs'])==4096
s['sources'].append(dict(s['sources'][0],id='S5'));bad.append(require_invalid(s))
s=read(G/'examples/patches.json');s['grid']=None
s['screens']=[dict(s['screens'][0],id='B'+str(i),pos=[3+i*.08,4,1.5],size=[.001,4.,2.])for i in range(24)]
s['materials'][1]['tl_db']=[120]*3
r=valid(s);q=next(p for p in r['pairs'][0]['early'] if p['hits']==72)
assert q['loss_db']==[8640]*3 and q['pressure']==[0]*3
assert all(v['code']=='pressure_underflow' and v['log_pressure_db']<-8640 for v in q['diagnostics']) and len(q['diagnostics'])==3
s['screens'].append(dict(s['screens'][0],id='BX'));bad.append(require_invalid(s))
s=read(G/'examples/patches.json');s['grid']=None
s['physics']['patches']=[dict(s['physics']['patches'][0],id='T'+str(i))for i in range(96)]
r=valid(s);assert r['pairs'][0]['early'][0]['bounces'][0]['patch']=='T95'
s['physics']['patches'].append(dict(s['physics']['patches'][0],id='TX'));bad.append(require_invalid(s))
s=read(G/'examples/patches.json');s['grid']=None
for edit in [dict(frequencies_hz=[0,1,100000]),dict(sources=[]),dict(materials=[]),dict(threads=-1)]:
 bad.append(require_invalid(dict(s,**edit)))
for token in ('NaN','Infinity','-Infinity','1e999'):
 a=json.dumps(s).replace('"temperature_c": 20','"temperature_c": '+token)
 ans=subprocess.run([exe,'batch'],input=(a+'\n'+json.dumps(s)+'\n').encode(),capture_output=True,check=True)
 v,w=map(json.loads,ans.stdout.splitlines());assert 'error'in v and w['engine']==expected_version
 bad.append(v['error'])
save('limits.json',dict(highestReceivers=1024,firstOrderPairs=4096,transmissions=72,tl=8640,underflow=q['pressure'],priority='T95',rejected=bad))
print('PASS',len(bad),'invalid, 1024 receivers, 4096 pairs, 72 TL crossings, f64 underflow at 8640 dB, 96 patches')
