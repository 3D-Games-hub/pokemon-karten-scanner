# Gewichte für die App: python3 3_ausgeben.py ../../daten/leser.bin
import torch,json,struct,sys
from netz import *
n=N();n.load_state_dict(torch.load('netz.pt'));n.eval();L=[];B=b''
def add(w,b,relu,pool,pad):
    global B
    s=w.abs().amax((1,2,3))/127+1e-12;B+=(w/s[:,None,None,None]).round().to(torch.int8).numpy().tobytes()
    L.append(dict(aus=w.shape[0],ein=w.shape[1],kh=w.shape[2],kb=w.shape[3],ph=pad[0],pb=pad[1],relu=relu,pool=pool,skala=[float('%.6g'%v) for v in s],b=[float('%.5g'%v) for v in b]))
with torch.no_grad():
    for c,p in zip(n.c,n.pool):
        k,bn=c[0],c[1];f=bn.weight/torch.sqrt(bn.running_var+bn.eps);add(k.weight*f[:,None,None,None],bn.bias-bn.running_mean*f,True,p,k.padding)
    add(n.o.weight,n.o.bias,False,None,n.o.padding)
h=json.dumps(dict(zeichen=A,lagen=L),separators=(',',':')).encode();open(sys.argv[1],'wb').write(struct.pack('<I',len(h))+h+B);print(len(h)+len(B))
