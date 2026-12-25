"""Offline integrity, provenance and numerical range checks. Python 3.11+."""
import sys, hashlib, json, tomllib, math, re
from pathlib import Path
root=Path(__file__).resolve().parents[1]
engine=root/'Engine/Source'
def require(ok,reason):
    if not ok: raise ValueError(str(reason))
def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest()
def read(p): return json.loads(p.read_bytes())
def write(p,s):
    if '--write' in sys.argv: p.write_text(s,'utf-8',newline='\n')
    else: require(p.read_text('utf-8')==s, 'Regenerate and review '+p.name)
def vendor():
    notices=[]
    index={}
    lock=tomllib.loads((engine/'Cargo.lock').read_text('utf-8'))
    hashes={(p['name'],p['version']):p['checksum'] for p in lock['package'] if 'source' in p}
    checked=0
    for folder in sorted((engine/'vendor').iterdir(),key=lambda p:p.name.lower()):
        m=tomllib.loads((folder/'Cargo.toml').read_text('utf-8'))['package']
        tag=(m['name'],m['version'])
        checks=read(folder/'.cargo-checksum.json')
        require(hashes.pop(tag)==checks['package'],tag)
        listed=set(checks['files'])
        actual={f.relative_to(folder).as_posix() for f in folder.rglob('*') if f.is_file()}
        require(actual==listed|{'.cargo-checksum.json'},(folder,actual^listed))
        for name,h in checks['files'].items():
            require(sha(folder/name)==h,(folder,name))
            checked+=1
        files=sorted(p for p in folder.iterdir() if p.name.lower().startswith(('licen','notice','copying')) and p.is_file())
        require(files,tag)
        label=folder.name
        index[label]=dict(name=m['name'],version=m['version'],license=m['license'],url='https://crates.io/crates/'+m['name']+'/'+m['version'],crate_sha256=checks['package'],licenses=[p.name for p in files],files=len(listed))
        notices.append('\n'+label+'\n'+m['license']+'\n'+index[label]['url']+'\n')
        for p in files:
            notices.extend([p.name+'\n',p.read_text('utf-8').strip()+'\n'])
    require(not hashes,hashes)
    w=read(root/'evidence/WebView2.json')
    for name,obj in w['files'].items():
        require(sha(root/'Studio/Source/desktop/webview2'/name)==obj['sha256'],name)
    notices.extend(['\nMicrosoft.Web.WebView2 1.0.3967.48\n',w['url']+'\n',(root/'Studio/Source/desktop/webview2/LICENSE.txt').read_text('utf-8')])
    write(root/'NOTICE.txt','\n'.join(notices).rstrip()+'\n')
    write(root/'data/dependencies.json',json.dumps(index,sort_keys=True,indent=2)+'\n')
    print('Cargo packages:',len(index),'files:',checked,'WebView2 files:',len(w['files']))
def catalog():
    registry=read(root/'data/catalog.json')
    items=registry['records']
    require(len({m['uid'] for m in items})==len(items),'duplicate id')
    for m in items:
        require(m['source'] and m['license'] and m['revision'] and m['conditions'] and m['verification'],m['uid'])
        require(m['evidence'] in ('simulation','estimate','theory') and m['measured'] is False,m['uid'])
        record=m['parameters']
        require(m['bands_hz']==[125,1000,4000],m['uid'])
        for name,lo,hi in [('alpha',0,1),('tl_db',0,120),('tl_dB',0,120),('band_gain_dB',-180,180),('horizontal',0,360),('vertical',0,360)]:
            seq=record.get(name)
            if seq is not None: require(len(seq)==3 and all(math.isfinite(x) and lo<=x<=hi for x in seq),(m['uid'],name))
        if record.get('scatter') is not None: require(0<=record['scatter']<=1,m['uid'])
    samples={p.name:sha(p) for p in (root/'Studio/Examples').glob('*.rtp')}
    require(samples==registry['projects'],'example files have changed')
    for proj in (root/'Studio/Examples').glob('*.rtp'):
        q=read(proj)['scene']
        for m in q['materials']:
            require(any(item['parameters']==m for item in items if item['category']=='material'),(proj,m['id']))
    print('Catalog:',len(items),'unique records,',len(samples),'example projects')
if __name__=='__main__':
    vendor()
    catalog()
