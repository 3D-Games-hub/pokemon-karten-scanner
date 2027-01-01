# Aufbau des Netzes
import torch,torch.nn as nn
A=' -/0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'  # index 0 = blank, char i -> i+1
W,H=224,40
def cb(i,o,k=3,p=None,**a): return nn.Sequential(nn.Conv2d(i,o,k,padding=p if p is not None else k//2,bias=False,**a),nn.BatchNorm2d(o),nn.ReLU())
class N(nn.Module):
    def __init__(s):
        super().__init__()
        s.c=nn.ModuleList([cb(1,16),cb(16,24),cb(24,40),cb(40,64),cb(64,96,(5,3),(0,1)),cb(96,96,(1,5),(0,2)),cb(96,96,(1,5),(0,2))])
        s.pool=[(2,2),None,(2,1),(2,1),None,None,None]
        s.o=nn.Conv2d(96,len(A)+1,1)
    def forward(s,x):
        for c,p in zip(s.c,s.pool):
            x=c(x)
            if p: x=nn.functional.max_pool2d(x,p)
        return s.o(nn.functional.dropout(x,.1,s.training))[:,:,0]
def dec(l):
    r='';v=0
    for i in l.argmax(0).tolist():
        if i and i!=v: r+=A[i-1]
        v=i
    return r
