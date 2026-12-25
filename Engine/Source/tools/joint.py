"""1.0.4 analytic, profile and wave tests. Run in Source. Inputs synthetic."""
from pathlib import Path
import sys, math, cmath, time, json, uuid, subprocess, hashlib, urllib.request as http, urllib.error,copy
app=Path(sys.argv[1] if len(sys.argv)>1 else 'target/release/roomtone-engine.exe')
print(app,hashlib.sha256(app.read_bytes()).hexdigest(),flush=True)
p=subprocess.Popen([app,'serve','0'],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
base=p.stdout.readline().decode().strip().rstrip('/')+'/v1/'
def api(endpoint,data=None):
    req=http.Request(base+endpoint,json.dumps(data).encode() if data is not None else None,{'Content-Type':'application/json'})
    return json.load(http.urlopen(req,timeout=25))
def reject(endpoint,data):
    try:api(endpoint,data)
    except urllib.error.HTTPError as e:
        assert e.code==400
        print('expected rejection',json.load(e)['error'])
        return
    raise AssertionError('accepted invalid data')
def check(tag,out,expected,tol=1e-8):
    err=abs(out-expected)
    print(tag,'actual',out,'expected',expected,'absolute',err,'relative',err/abs(expected) if expected else 'n/a','tolerance',tol,flush=True)
    assert err<tol,tag
def calc(f,bad=False):
    j=api('jobs',{'tones_v1':f})
    path='jobs/'+str(j['id'])
    while j['state'] in ('queued','running'):
        time.sleep(.01);j=api(path)
    if bad:
        assert j['state']=='failed',j
        print('rejected',j['error']);return
    assert j['state']=='done' and j['done']==j['total'],j
    return api(path+'/result')
def stream(channels,block,**cfg):
    k=str(uuid.uuid4())
    q=api('stream',dict(stream=k,start=dict(rate=48000,window_ms=125,**cfg)))
    h=[]
    for i in range(0,len(channels[0]),block):
        q=api('stream',dict(stream=k,offset=i,last=i+block>=len(channels[0]),pcm=[x[i:i+block] for x in channels]))
        h.extend(q['history'])
    assert len(h)==math.ceil(q['samples']/6000)
    q['history']=h
    return q
def read(file):return json.loads(Path('examples/'+file+'.json').read_text(encoding='utf8'))
try:
    s=read('screen');walls=s['screens'];s.update(screens=[],grid=None,algorithms=['direct@1'])
    a=s['sources'][0];a['device']['pattern']='super'
    rec=s['receivers'][0];rec['pos']=[3,4,1.5]
    s['receivers']=[rec,dict(rec,id='Side',pos=[2,5,1.5])]
    d=read('reference-polar');d['ref_hz']=d.pop('hz');d.update(id='S1',phase=0,delay=0,invert=False)
    f=dict(scene=s,drives=[d],rho=1,n=5,z=1.5,history=[[.125,80],[.125,90]])
    r=calc(f)
    check('F at 250 ms',r['envelopes'][-1][1],10*math.log10(1e9-(1e9-1e8)*math.exp(-1)))
    for i,expected in enumerate([[82,85,83],[80,79,67]]):
        for j,e in enumerate(expected):check(f'polar seat {i} band {j}',r['rows'][i]['bands'][j]['z'],e)
        check('2kHz non-anchor',r['rows'][i]['sweep'][198][1],[91,79][i])
    check('log interpolation',r['rows'][0]['sweep'][148][1],85+6*math.log2(1.5))
    a['level_db']=-3
    check('original drive ignores trim',calc(f)['rows'][0]['bands'][1]['z'],85)
    d.update(scene_trim=True)
    check('scene trim',calc(f)['rows'][0]['bands'][1]['z'],82)
    d.update(scene_trim=False);a['level_db']=0
    d.update(axis=90,watts=4)
    check('off-axis 4W',calc(f)['rows'][0]['bands'][1]['z'],91+10*math.log10(4))
    d.update(axis=0,watts=None)
    for key,value in [('hz',[20,125,125,2000,4000]),('attribution',''),('polar_db',[[0.]]),('angles_deg',[0,45,90,135,175])]:
        b=copy.deepcopy(f);b['drives'][0]['profile'][key]=value;calc(b,True)
    s['algorithms'].append('image1@1')
    s['materials'][0].update(alpha=[1,1,1],scatter=0)
    reject('jobs',dict(tones_v1=f))
    s['materials'][0].update(alpha=[0,0,0],scatter=1)
    s['materials'].append(dict(s['materials'][0],id='rear',alpha=[0,0,0],scatter=0))
    s['room']['walls'][0]='rear'
    h=cmath.exp(-2j*math.pi*1000/343.42)+10**(-12/20)*cmath.exp(-2j*math.pi*5000/343.42)/5
    z=85+20*math.log10(abs(h))
    check('rear wall 180 degrees',calc(f)['rows'][0]['bands'][1]['z'],z)
    s['screens']=walls
    assert any(t.get('invalid')=='screen' for t in calc(f)['rows'])
    s['screens']=[]
    wave=[math.sin(2*math.pi*i/48)*.5 for i in range(125777)]
    level=10*math.log10(sum(v*v for v in wave)/len(wave))
    un=stream([wave],17431)
    check('fragmented file',un['leq'],level)
    calibrated=stream([wave],192000,pa_per_fs=2.)
    check('user calibration',calibrated['leq'],level+100)
    check('user peak',calibrated['sample_peak'],20*math.log10(.5)+100)
    model=dict(scene=s,drives=[d],pos=rec['pos'],channels=[0],rms_fs=.5/math.sqrt(2))
    first=stream([wave],15721,spatial=model)
    other=stream([wave],192000,spatial=model)
    check('wave reblock Leq',first['leq'],other['leq'])
    check('wave reblock peak',first['sample_peak'],other['sample_peak'])
    check('wave reblock windows',max(abs(x-y) for x,y in zip(first['history'],other['history'],strict=True)),0)
    check('wave vs reflected tone in steady window',first['history'][5],z,0.05)
    s.update(algorithms=['direct@1'])
    s['sources'].append(dict(copy.deepcopy(a),id='S2'));f['drives'].append(dict(d,id='S2'))
    model['channels']=[0,1]
    reject('stream',dict(stream=str(uuid.uuid4()),start=dict(rate=48000,window_ms=125,spatial=model)))
    model['drives']=f['drives']
    check('stereo measured input shape',stream([wave,wave],192000,spatial=model)['history'][4],85+20*math.log10(2),.05)
    opposite=stream([wave,[-x for x in wave]],192000,spatial=model)
    assert opposite['leq'] is None and opposite['sample_peak'] is None
    model['channels']=[0,0]
    f['drives'][1]['delay']=1
    x=stream([wave],192000,spatial=model)
    assert x['samples']==len(wave)+math.ceil(48000*(1/343.42+.001)),x
    check('1ms delay and tail',x['history'][4],85+20*math.log10(2),.05)
    f.update(optimize=True,objective='uniformity')
    opt=calc(f)['optimization']
    assert max(opt['spread_after'])<max(opt['spread_before']) and all(x+1>=y for x,y in zip(opt['after'],opt['before'])),opt
    print('uniformity',opt)
    again=copy.deepcopy(f);assert again['scene']['sources'][0]['device'] is not again['scene']['sources'][1]['device'];again.update(optimize=False)
    for src,drv,(_,pos,yaw,delay,inv) in zip(again['scene']['sources'],again['drives'],opt['settings']):
        src['pos']=pos;src['device']['yaw']=yaw;drv.update(delay=delay,invert=inv)
    confirmed=[b['z'] for row in calc(again)['rows'][:2] for b in row['bands']]
    check('independent resubmit',max(abs(x-y) for x,y in zip(confirmed,opt['after'],strict=True)),0)
    for dur in (0,1,2):
        s['room']['size']=[8+dur*4,9+dur*2,3+dur]
        s['room']['air_db_m']=[.01,.04,.07]
        f.update(optimize=False);s['sources']=s['sources'][:1];f['drives']=[d]
        d.update(spl=70+dur*15,m=1+dur)
        check('distance '+str(dur),calc(f)['rows'][0]['bands'][1]['z'],d['spl']+20*math.log10(d['m'])+dur*.04)
    k=str(uuid.uuid4());q=dict(stream=k,start=dict(rate=48000,window_ms=50))
    api('stream',q);reject('stream',q)
    reject('stream',dict(stream=k,offset=1,pcm=[[0]]))
    reject('stream',dict(stream=k,pcm=[[0]]))
    api('stream',q);api('stream',dict(stream=k,cancel=True))
    reject('stream',dict(stream=k,pcm=[[0]]))
    print('PASS joint')
finally:
    p.terminate();p.wait()
