from pathlib import Path
import subprocess,sys,hashlib,json
exe=Path(sys.argv[1]).resolve()
root=Path(__file__).resolve().parents[1]
with subprocess.Popen([exe,'serve-session'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True) as p:
 try:
  address=p.stdout.readline().strip()
  assert address.startswith("http://127.0.0.1:")
  print(json.dumps(dict(server=address,binary=hashlib.sha256(exe.read_bytes()).hexdigest())),flush=True)
  for f in ['sdk.mjs','q6sdk.mjs']:
   subprocess.run(['node','Validation/'+f,address],cwd=root,check=True,timeout=45)
 finally:
  p.stdin.close()
  assert p.wait(timeout=10)==0

