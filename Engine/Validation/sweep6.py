from pathlib import Path
import json,sys,subprocess,math,statistics
p=Path('examples/v2')
exe=sys.argv[1]
def compute(q):
 y=json.loads(subprocess.check_output([exe,'v2','-'],input=json.dumps(q).encode()))
 assert y['ok'],y.get('error')
 return y['result']
q=json.loads((p/'13-tune.json').read_text())
q['input']['model']['scene']['receivers']+=[dict(id='other',pos_m=[4,2,1.3])]
q['input']['model']['scene']['hz']=[250,1000]
q['input']['target_db']=[72,74]
out=compute(q)
z=out['initial']['mean_db']
optimum=(72+74-sum(z))/2
print('analytic optimum',optimum,'selected',out['values'],'steps',out['evaluations'])
assert abs(out['values'][0]-optimum)<.01
b=json.loads((p/'11-echogram.json').read_text())
for n in (8192,16384,32768,65536):
 b['input']['config']['rays']=n
 a=compute(b);r=a['rows'][0]
 print('echo',n,a['max_change_db'],r['c50_db'],r['c80_db'],r['cutoff_power_fraction'])
 assert abs(r['total_pa2']-sum(r['bins_pa2']))<1e-9

