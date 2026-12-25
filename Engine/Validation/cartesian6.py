"""Separate synthetic reference lattice. No field measurement claim."""
from pathlib import Path
import subprocess,json,math,sys,statistics
exe=sys.argv[1]
q=json.loads(Path('examples/v2/05-array.json').read_text())
s=q['input']['scene'];s['sources']=s['sources'][:1]
a=s['sources'][0]
a.pop('group',None);a.pop('shared_fraction',None);a['pos_m']=[.8,1.1,1.4];s['hz']=[1000]
s['environment']['ignore_attenuation']=True
q['method']='field';q['input'].update(min_m=[1.5,.5,.5],max_m=[6.5,5.5,2.5],grid=[31,31,9],settings=dict(order=0,method='geometric'))
def solve(q):
 r=json.loads(subprocess.check_output([exe,'v2','-'],input=json.dumps(q).encode()))
 assert r['ok'],r.get('error')
 print(r['audit']['result_sha256'],r['audit']['run']['elapsed_ms'])
 return r['result']
volume=solve(q)
rows=volume['samples']
assert len(rows)==8649 and volume['masked']==0
deltas=[]
for pos,pa2 in rows:
 ref=(2e-5*10**(a['drive']['db_spl']/20)*a['drive']['distance_m']/math.dist(pos,a['pos_m']))**2
 deltas.append(abs(pa2[0]/ref-1))
print('points',len(rows),'max relative energy error',max(deltas),'mean',statistics.mean(deltas))
assert max(deltas)<1e-10
for k in range(3):
 x=json.loads(json.dumps(q));f=x['input'];f['grid'][k]=1
 f['min_m'][k]=f['max_m'][k]=rows[len(rows)//2][0][k]
 selected=[v for v in rows if v[0][k]==f['min_m'][k]]
 sub=solve(x)
 assert selected==sub['samples']
 print('fixed axis',k,len(selected),'exact')

