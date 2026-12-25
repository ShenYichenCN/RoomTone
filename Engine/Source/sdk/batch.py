"""Experimental Windows x64 scalar batch. Ten doubles per row, v1 units."""
import ctypes as c
from pathlib import Path
def direct_batch(dll,rows):
    n=len(rows)
    if not 1<=n<=65536 or any(len(row)!=10 for row in rows):
        raise ValueError("1..65536 rows of 10 doubles required")
    lib=c.CDLL(str(Path(dll).resolve()))
    func=lib.roomtone_direct_batch_v1
    D=c.c_double
    inputs=(D*(n*10))(*(v for row in rows for v in row))
    outputs=(D*(n*4))()
    statuses=(c.c_int32*n)()
    func.argtypes=[c.POINTER(D),c.c_size_t,c.POINTER(D),c.POINTER(c.c_int32)]
    func.restype=c.c_int32
    result=func(inputs,n,outputs,statuses)
    if result: raise ValueError(f"ABI status {result}")
    return [(status,tuple(outputs[4*i:4*i+4])) for i,status in enumerate(statuses)]
if __name__=='__main__':
    import sys
    print(direct_batch(sys.argv[1],[[8,9,3,2,4,1.5,6,4,1.5,20],[8,9,3,2,4,1.5,4,4,1.5,20]]))
