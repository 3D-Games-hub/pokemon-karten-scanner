# Trainieren: python3 2_trainieren.py <Runden> [weiter]. Schriften (Cabin, Lato, Oswald u. a. von Fontsource) als TTF in f/
import pickle,random,math,time,sys,numpy as np,torch,glob
from PIL import Image,ImageDraw,ImageFont
from netz import *
torch.manual_seed(0);random.seed(0);np.random.seed(0);torch.set_num_threads(4)
R=pickle.load(open('strips.pkl','rb'))
X=torch.from_numpy(np.stack([np.frombuffer(r[2],np.uint8).reshape(83,320,3) for r in R])).permute(0,3,1,2);Y=[r[1] for r in R]
n=len(Y);test=list(range(0,n,25));tr=[i for i in range(n) if i%25]
F='node_modules/@fontsource/'
num=['f/cabin-latin-700-italic.ttf','f/lato-latin-700-italic.ttf','f/cabin-latin-600-italic.ttf','f/open-sans-latin-700-italic.ttf'];box=[p for p in glob.glob('f/*-normal.ttf') if 'cabin-latin' not in p]
def synth():
    bg=X[random.choice(tr)].float().mul(random.uniform(.5,1)).add(random.uniform(0,60)).clamp(0,255).byte().permute(1,2,0).numpy()
    bg=np.roll(bg,random.randint(40,280),1);bg=np.array(Image.fromarray(bg).resize((20,6)).resize((320,83)));m=Image.fromarray(bg);d=ImageDraw.Draw(m)
    a=random.random();tot=random.randint(20,260);nr=random.randint(1,260)
    if a<.6: code=random.choice(['csv']*5+['cs','csm'])+str(random.randint(1,10))+random.choice(['','','','a','b'])+'C';t=f'{nr:03d}/{tot:03d}'
    elif a<.7: code='PROMO';t=f'{nr:03d}/'+random.choice(['30th-P','30th-P','SV-P','M-P','S-P','SM-P'])
    elif a<.85: code=random.choice(['sv','m','m','m','s','sm'])+str(random.randint(1,12))+random.choice(['','a','b','L','S','F']);t=f'{nr:03d}/{tot:03d}'
    else: code=''.join(random.choices('ABCDEFGHIJKLMNOPQRSTUVWXYZ',k=3))+random.choice(['de','en','fr','it','es','pt']);t=f'{nr:03d}/{tot:03d}'
    y=random.randint(38,46);x=random.randint(33,42);f=ImageFont.truetype(random.choice(num),random.choice([14,15,16]));fb=ImageFont.truetype(random.choice(box),random.choice([13,14,15]))
    d.rounded_rectangle((x,y-9,x+11,y+9),2,fill='white',outline='black');d.text((x+6,y),random.choice('GHIJ'),font=fb,fill='black',anchor='mm');x+=18
    if random.random()<.15: x-=18
    # lower-case letters are printed as small capitals
    if a<.6 or .7<=a<.85: teile=[(c.upper() if c!='a' and c!='b' else c, .78 if c.islower() else 1.) for c in code]
    elif a<.7: teile=[(c,.9) for c in code]
    else: teile=[(c,1.) for c in code[:3]]+[(c.upper(),.72) for c in code[3:]]
    bp=fb.path;gr=random.choice([14,15,16]);ff=[ImageFont.truetype(bp,round(gr*g)) for _,g in teile];ws=[d.textlength(c,font=q) for (c,_),q in zip(teile,ff)]
    bw=max(35,sum(ws)+6);d.rounded_rectangle((x,y-9,x+bw,y+9),2,fill=(20,20,20),outline='white');s=x+(bw-sum(ws))/2
    for (c,_),q,w in zip(teile,ff,ws): d.text((s,y+6),c,font=q,fill='white',anchor='ls');s+=w
    x+=bw+random.randint(6,10);o=random.random()<.7
    d.text((x,y+4),t,font=f,fill='black',anchor='lm',stroke_width=1 if o else 0,stroke_fill='white')
    if random.random()<.5:d.text((x+d.textlength(t,font=f)+5,y+4),random.choice(['AR','SR','C','R','SAR','U']),font=fb,fill='black',anchor='lm',stroke_width=1,stroke_fill='white')
    return torch.from_numpy(np.array(m)).permute(2,0,1),code+' '+t
print('synth',time.time());t0=time.time();S=[synth() for _ in range(6000)];print(time.time()-t0)
for i in range(4): Image.fromarray(S[i][0].permute(1,2,0).numpy()).save(f'beispiel{i}.png')
def aug(x,an=True):
    b=x.shape[0];x=x.float()/255
    if an:
        w=torch.rand(b,3)+.15;w=w/w.sum(1,keepdim=True)
    else: w=torch.tensor([[.3,.59,.11]]).expand(b,3)
    x=(x*w[:,:,None,None]).sum(1,keepdim=True)
    r=lambda a,c:torch.rand(b)*(c-a)+a
    if an: sx,sy,rot,dx,dy,sh=r(.92,1.08),r(.9,1.1),r(-.035,.035),r(-9,9),r(-7,7),r(-.06,.06)
    else: sx=sy=torch.ones(b);rot=dx=dy=sh=torch.zeros(b)
    gy,gx=torch.meshgrid(torch.arange(H)-H/2+.5,torch.arange(W)-W/2+.5,indexing='ij')
    px=gx[None]*sx[:,None,None]-gy[None]*(rot+sh)[:,None,None]+10+W/2+dx[:,None,None];py=gx[None]*rot[:,None,None]+gy[None]*sy[:,None,None]+42+dy[:,None,None]
    if an and random.random()<.5:
        k=random.uniform(.3,1.5);z=torch.arange(-4,5).float();g=torch.exp(-z*z/2/k/k);g/=g.sum();x=nn.functional.conv2d(nn.functional.conv2d(x,g[None,None,None],padding=(0,4)),g[None,None,:,None],padding=(4,0))
    x=nn.functional.grid_sample(x,torch.stack([(px+.5)/160-1,(py+.5)/41.5-1],3),align_corners=False,padding_mode='border')
    if an:
        # glare bands, lighting, noise
        for _ in range(random.randint(0,3)):
            an_=r(0,3.14);p=gx[None]*torch.cos(an_)[:,None,None]+gy[None]*torch.sin(an_)[:,None,None]-r(-100,100)[:,None,None]
            x=x+(r(-.1,.6)*(torch.rand(b)<.5))[:,None,None,None]*torch.exp(-(p/r(3,40)[:,None,None])**2)[:,None]
        x=x.clamp(0,1.1)**r(.6,1.6)[:,None,None,None];x=x*r(.35,1.05)[:,None,None,None]+r(0,.15)[:,None,None,None]
        x=x+torch.randn_like(x)*r(0,.07)[:,None,None,None]
    return norm(x.clamp(0,1))
def norm(x):
    m=x.mean((2,3),keepdim=True);s=x.std((2,3),keepdim=True);return (x-m)/(s+.03)
if __name__=='__main__':
    net=N();net.load_state_dict(torch.load('netz.pt')) if len(sys.argv)>2 else None;print('params',sum(p.numel() for p in net.parameters()))
    EP=int(sys.argv[1]);BS=64;steps=EP*(len(tr)+2600)//BS;opt=torch.optim.AdamW(net.parameters(),1e-4,weight_decay=1e-3);sch=torch.optim.lr_scheduler.OneCycleLR(opt,2.5e-3,steps,pct_start=.1);ctc=nn.CTCLoss(zero_infinity=True);st=0;t0=time.time()
    for ep in range(EP):
        idx=tr+[n+random.randrange(len(S)) for _ in range(2600)];random.shuffle(idx);net.train();L=0
        for i in range(0,len(idx)-BS+1,BS):
            j=idx[i:i+BS];x=aug(torch.stack([X[k] if k<n else S[k-n][0] for k in j]));y=[Y[k] if k<n else S[k-n][1] for k in j]
            p=net(x).log_softmax(1).permute(2,0,1);l=ctc(p,torch.tensor([A.index(c)+1 for s in y for c in s]),torch.full((BS,),p.shape[0]),torch.tensor([len(s) for s in y]))
            opt.zero_grad();l.backward();nn.utils.clip_grad_norm_(net.parameters(),5);opt.step();st+=1
            if st<steps: sch.step()
            L+=l.item()
        net.eval()
        with torch.no_grad():
            torch.manual_seed(5);a=net(aug(X[test],False));b=net(aug(X[test],True));ga=sum(dec(a[i])==Y[k] for i,k in enumerate(test));gb=sum(dec(b[i])==Y[k] for i,k in enumerate(test));torch.manual_seed(ep+100)
        print(ep,round(L/(len(idx)//BS),3),'sauber',round(ga/len(test),3),'gestört',round(gb/len(test),3),int(time.time()-t0),flush=True);torch.save(net.state_dict(),'netz.pt')
    for i,k in enumerate(test):
        if dec(a[i])!=Y[k]: print(Y[k],'->',dec(a[i]),R[k][0])
