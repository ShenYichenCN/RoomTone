"""Python 3, local HTTP with no dependencies. Pass http://127.0.0.1:PORT/."""
import json,sys,time,urllib.request as request
from pathlib import Path
def calculate(base,scene):
    client=request.build_opener(request.ProxyHandler({}))
    def call(path,data=None):
        req=request.Request(base.rstrip('/')+'/v1/'+path,None if data is None else json.dumps(data).encode(),{'Content-Type':'application/json','X-Timeout-Ms':'30000'})
        with client.open(req,timeout=34) as res:
            return json.load(res)
    job=call('jobs',scene)
    key='jobs/'+str(job['id'])
    while job['state'] in ('running','queued'):
        time.sleep(.01)
        job=call(key)
    if job['state']!='done':
        raise RuntimeError(job['error'] or job['state'])
    return call(key+'/result')
if __name__=='__main__':
    value=calculate(sys.argv[1],json.loads((Path(__file__).resolve().parents[1]/'examples/patches.json').read_text('utf8')))
    assert value['derived']['air_mode']=='auto' and len(value['grid'])==1681
    assert any(p['hits']==3 for p in value['pairs'][0]['early'])
    print(value['schema'],len(value['grid']),value['pairs'][0]['direct']['pressure'][1])
