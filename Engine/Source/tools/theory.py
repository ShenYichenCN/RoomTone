"""Closed-form checks, in metres, milliseconds, pressure ratios or relative power."""
from accept import *
import math
rows=[]
def check(name,theory,rust,unit):
 err=abs(theory-rust)
 rows.append(dict(name=name,unit=unit,expected=theory,actual=rust,absolute=err,relative=err/abs(theory) if theory else None,tolerance=1e-12,passed=err<1e-12))
def solve(s):
 return json.loads(subprocess.check_output([exe,'solve'],input=json.dumps(s).encode()))
s=read(G/'examples/patches.json');s['grid']=None;s['physics']['air_mode']='off';s['materials'][0]['scatter']=0
a=solve(s);pair=a['pairs'][0]
check('one screen',10**(-12/20)/4,pair['direct']['pressure'][1],'p')
p=next(p for p in pair['early']if [q['face']for q in p['bounces']]==[1,0])
check('folded path',6+8+6,p['geometric_m'],'m')
check('two patches three crossings',math.sqrt(.25)*math.sqrt(.25)*10**(-36/20)/20,p['pressure'][1],'p')
check('propagation time',20000/(331.3+.606*20),p['delay_ms'],'ms')
s['screens']=[];s['physics']['patches']=[]
s['materials'].append(dict(s['materials'][0],id='silent',scatter=1))
s['room']['walls']=['wall']+['silent']*5
b=solve(s);p=b['pairs'][0]
check('direct 4m',.25,p['direct']['pressure'][1],'p')
check('one reflecting wall',.64/8**2,b['receivers'][0]['early'][1],'p²')
check('all paths',1/16+.64/64,b['receivers'][0]['total'][1],'p²')
s['receivers'][0]['pos'][0]=4
c=solve(s);check('distance doubling',-6.020599913279624,10*math.log10(b['receivers'][0]['direct'][0]/c['receivers'][0]['direct'][0]),'dB')
s['materials'][0]['alpha'][1]=.84
d=solve(s);check('alpha trend',.25,d['receivers'][0]['early'][1]/c['receivers'][0]['early'][1],'power ratio')
s['sources'].append(dict(s['sources'][0],id='S2'))
e=solve(s);check('two independent sources',3.010299956639812,10*math.log10(e['receivers'][0]['total'][1]/d['receivers'][0]['total'][1]),'dB')
s['receivers'][0]['device']['pattern']='cardioid'
check('rear null',0,solve(s)['receivers'][0]['direct'][1],'p²')
s['receivers'][0]['device']['yaw']=-90
check('front lobe',.5,solve(s)['receivers'][0]['direct'][1],'p²')
save('theory.json',rows);assert all(row['passed']for row in rows)
print('PASS',len(rows),'max',max(row['absolute']for row in rows))
