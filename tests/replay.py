"""Check the 39 v2 requests and time a multiple-source volume.
Usage: python tests/replay.py [path-to-roomtone-engine.exe] [--bench]
"""
import sys, json, subprocess, hashlib, time, statistics
from pathlib import Path
root = Path(__file__).resolve().parents[1]
source = root/'Engine/Source/examples/v2'
evidence = root/'evidence'
def load(path):
    return json.loads(path.read_bytes())
def run(request):
    proc = subprocess.run([exe, 'v2', '-'], input=json.dumps(request).encode(), capture_output=True, timeout=120)
    if proc.returncode:
        raise RuntimeError((proc.returncode, proc.stderr[:1024]))
    data = json.loads(proc.stdout)
    if not data.get('ok'):
        raise ValueError(data.get('error'))
    return data
def verify():
    expected = load(evidence/'v2-hashes.json')['identical_results']
    if {p.stem for p in source.glob('*.json')} != set(expected):
        raise RuntimeError('The example set differs from the release.')
    failed = []
    for name, digest in expected.items():
        data = run(load(source/(name+'.json')))
        actual = data['audit']['result_sha256']
        if digest != actual:
            failed.append((name, actual, digest))
    print('Examples', len(expected), 'digest differences', len(failed))
    if failed:
        raise RuntimeError(failed)
def benchmark():
    fixture = load(evidence/'grid-times.json')
    req = fixture['request']
    first = None
    for workers in (1, 4):
        req['options']['workers'] = workers
        times, wall = [], []
        for i in range(6):
            start = time.perf_counter()
            data = run(req)
            total = (time.perf_counter()-start)*1000
            first = data['result'] if first is None else first
            if first != data['result'] or data['audit']['result_sha256'] != fixture['cases']['final4']['result_hash']:
                raise RuntimeError('Volume differed from reference or between workers')
            if i:
                times.append(data['audit']['run']['elapsed_ms'])
                wall.append(total)
        print(workers, 'worker(s), median ms, kernel', statistics.median(times), 'wall', statistics.median(wall))
if __name__ == '__main__':
    args = [p for p in sys.argv[1:] if p != '--bench']
    exe = Path(args[0]).resolve() if args else root/'build/Windows/roomtone-engine.exe'
    print('SHA-256', hashlib.sha256(exe.read_bytes()).hexdigest())
    verify()
    if '--bench' in sys.argv:
        benchmark()
