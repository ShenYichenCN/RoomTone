import subprocess,sys,json
from pathlib import Path
base=Path(__file__).resolve().parents[1]
with subprocess.Popen([sys.argv[1],'serve','0'],stdout=subprocess.PIPE,creationflags=subprocess.CREATE_NO_WINDOW) as p:
    try:
        url=p.stdout.readline().decode().strip()
        assert url.startswith('http://127.0.0.1:')
        results={}
        for name,run in [('example.py',[sys.executable,'-B']),('example.mjs',['node']),('example.mts',['node'])]:
            results[name]=subprocess.check_output([*run,base/'sdk'/name,url],timeout=40).decode().strip()
        assert results['example.py']==results['example.mts']
        print(json.dumps(results,indent=2))
    finally:
        p.terminate()
        p.wait(timeout=5)
