# Beispiele holen: die Zeile unten links von rund 9000 Kartenbildern, beschriftet aus den Kartendaten
import json,re,random,io,urllib.request as u,pickle,collections
from concurrent.futures import ThreadPoolExecutor as T
from PIL import Image
random.seed(1)
S=json.load(open('sets.json'));d=json.load(open('../../daten/karten.json'));Q=d['quellen']
plan=[]
by=collections.defaultdict(list)
for k in d['karten']:
    if k[1] in S and k[6] and not(len(k)>8): by[k[1]].append(k)
def west(k,l):
    s=k[1];a=(S[s][0] or {}).get('official');n=k[2];tot=d['sets'][s][1]
    if s in('svp','mep'): return f'{a}{l} {int(n):03d}' if n.isdigit() else None
    if re.match(r'(sv|me)\d',s) and a: return f'{a}{l} {int(n):03d}/{tot:03d}' if n.isdigit() else None
    if s in('swshp','smp'): return n if re.match(r'(SWSH|SM)\d+$',n) else None
    if s[-2:] in('tg','gg','sv') and s.startswith('swsh'): return f'{n}/{n[:2]}{tot if tot>99 else tot}'
    if re.match(r'swsh\d',s): return f'{int(n):03d}/{tot:03d}' if n.isdigit() else None
    if re.match(r'sm\d',s): return f'{int(n)}/{tot}' if n.isdigit() else None
for s,l in by.items():
    neu=re.match('(sv|me)',s)
    for lang in (['en','de','fr','es','it','pt'] if neu else ['en','de']):
        for k in random.sample(l,min(len(l),45 if s in('svp','mep') else 22 if neu else 30)):
            t=west(k,lang); 
            if not t: continue
            p=Q[k[6][0]]; 
            if p.startswith('eigen'): continue
            plan.append((lang+p[2:],t))
ost=collections.defaultdict(list)
for k in d['asien']:
    if k[6] and re.match(r'(SV|SM|S|M)\d',k[1]) and k[2].isdigit() and Q[k[6][0]][:2] in('ja','zh'): ost[k[1]].append(k)
for s,l in ost.items():
    tot=d['setsAsien'][s][1];c=re.match(r'(SV|SM|S|M)',s)[1].lower()+re.sub(r'^(SV|SM|S|M)','',s)
    for k in random.sample(l,min(len(l),45)): 
        p=Q[k[6][0]]
        if p.startswith('ja'): plan.append((p,f'{c} {int(k[2]):03d}/{tot:03d}'))
        if k[7] and s.startswith(('SV','M')): plan.append(('zh-tw'+p[p.index('/'):],f'{c}F {int(k[2]):03d}/{tot:03d}'))
random.shuffle(plan);print(len(plan),[x for x in plan[:8]])
def hol(a):
    p,t=a
    for _ in range(2):
        try:
            b=u.urlopen(u.Request(f'https://assets.tcgdex.net/{p}/high.webp',headers={'User-Agent':'x'}),timeout=20).read()
            m=Image.open(io.BytesIO(b)).convert('RGBA');g=Image.new('RGBA',m.size,(110,110,110,255));g.alpha_composite(m);m=g.convert('RGB').resize((600,825))
            return p,t,m.crop((0,742,320,825)).tobytes()
        except u.HTTPError: return None
        except Exception: pass
import time;t0=time.time()
with T(48) as t: r=[x for x in t.map(hol,plan) if x]
pickle.dump(r,open('strips.pkl','wb'));print(len(r),time.time()-t0)
print(collections.Counter(x[0].split('/')[0] for x in r))
