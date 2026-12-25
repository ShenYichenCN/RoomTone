"""Time limits, saturation, partial reuse, source accounting, failure recovery."""
from accept import *
assert __debug__
with runner() as (api,p):
 def done(s):
  j,_=wait(api,api('jobs',s));assert j['state']=='done',j
  return j,api(route(j)+'/result')
 a=read(G/'examples/patches.json')
 a['sources'].append(dict(a['sources'][0],id='S2',pos=[2,2,1]))
 j,x=done(a)
 for i in range(3):
  assert abs(sum(z['contribution']['total'][i] for z in x['pairs'])-x['receivers'][0]['total'][i])<1e-12
 a['receivers'][0]['pos'][1]+=.4
 k,y=done(a);assert k['grid_hit'] and not k['cache_hit'] and x['grid']==y['grid'] and x['receivers']!=y['receivers']
 changes=[]
 for field in ['pressure_kpa','humidity_pct','patch','source','thread','plane']:
  if field in a['physics']:a['physics'][field]-=3
  elif field=='patch':a['physics']['patches'][0]['center'][0]-=.3
  elif field=='source':a['sources'][0]['pos'][1]-=.2
  elif field=='thread':a['threads']=2
  else:a['grid']['plane']='xz'
  cold,r=done(a);assert not cold['cache_hit'] and not cold['grid_hit']
  cli=json.loads(subprocess.check_output([exe,'solve'],input=json.dumps(a).encode()))
  assert r['grid']==cli['grid'] and r['pairs']==cli['pairs']
  changes.append([field,cold])
 timeout,_=wait(api,api('jobs',heavy,timeout=1));assert timeout['state']=='timed_out',timeout
 fail=must_fail(lambda:api('jobs',a,timeout=0))
 big=[api('jobs',heavy) for _ in range(2)]
 timed=api('jobs',screen,timeout=2);time.sleep(.01);t=api(route(timed));assert t['state']=='timed_out',t
 queued=[api('jobs',dict(heavy,threads=2),2 if i==4 else 0)for i in range(6)]
 overflow=must_fail(lambda:api('jobs',heavy));assert '已满' in overflow
 wait(api,api(route(big[0])+'/cancel',{}));time.sleep(.015)
 pick=api(route(queued[4]));assert pick['state']=='running',pick
 cancelled=[wait(api,api(route(j)+'/cancel',{}))[0] for j in queued+[big[1]]]
 assert all(j['state']=='cancelled'for j in cancelled),cancelled
 normal,_=done(screen)
 save('scheduler.json',dict(receivers=k,cold=j,invalidations=changes,timeout=timeout,invalid_timeout=fail,queued_timeout=t,overflow=overflow,priority=pick,stops=cancelled,recovered=normal))
 print("PASS grid reuse, 6 invalidations + CLI, contribution, 2 timeouts, priority, 8 active limit, cancel and recovery")
