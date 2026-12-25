"""Validate a tiled cuboid and intersecting or broken surfaces. No external model files."""
from pathlib import Path
import json,sys,hashlib,statistics,subprocess
root=Path(__file__).resolve().parents[1]
dest=Path(sys.argv[1]);dest.mkdir(parents=True,exist_ok=False)
q=json.loads((root/'Source/examples/v2/01-validate.json').read_text())
s=q['input']['scene'];surfaces=[]
n=26
s['room']={'size_m':[n]*3,'shell':surfaces}
for axis in range(3):
 for side in (0,n):
  for i in range(n):
   for j in range(n):
    v=[]
    for x,y in ((0,0),(1,0),(1,1),(0,1)):
     a=[side,i+x,j+y];v.append(a[-axis:]+a[:-axis])
    surfaces.append(dict(id='p'+str(len(surfaces)),material='surface',vertices_m=v if side else v[::-1]))
assert len(surfaces)==4056
report={}
def run(exe,q):
 p=subprocess.run([exe,'v2','-'],input=json.dumps(q).encode(),capture_output=True,timeout=90)
 return json.loads(p.stdout)
for i,src in enumerate(sys.argv[2:]):
 exe=Path(src).resolve()
 item=dict(sha=hashlib.sha256(exe.read_bytes()).hexdigest(),ms=[])
 report[str(i)]=item
 for _ in range(4):
  r=run(exe,q)
  assert r['ok'] and abs(r['result']['volume_m3']-n**3)<1e-7,r.get('error')
  item['ms'].append(r['audit']['run']['elapsed_ms'])
  if not i:ref=r['result']
  assert ref==r['result']
 item['median']=statistics.median(item['ms'][1:])
 item['hash']=r['audit']['result_sha256']
 for k in ['missing','overlap','crossing']:
  invalid=json.loads(json.dumps(q));room=invalid['input']['scene']['room']
  if k=='missing':room['shell'].pop()
  elif k=='overlap':room['partitions']=[dict(id='repeat',material='surface',vertices_m=[[0,.1,.1],[0,.9,.1],[0,.9,.9],[0,.1,.9]])]
  else:room['partitions']=[dict(id='a',material='surface',vertices_m=[[1,2,3],[9,2,3],[9,2,8],[1,2,8]]),dict(id='b',material='surface',vertices_m=[[2,1,4],[2,5,4],[2,5,7],[2,1,7]])]
  result=run(exe,invalid)
  assert not result['ok']
  item[k]=result['error']
 print(item,flush=True)
(dest/'results.json').write_text(json.dumps(report,indent=2))

