# Aufgedruckte Kürzel und Kartenzahlen der westlichen Sets
import json,urllib.request as u
from concurrent.futures import ThreadPoolExecutor as T
def j(p): return json.load(u.urlopen(u.Request('https://api.tcgdex.net/v2/'+p,headers={'User-Agent':'x'}),timeout=30))
r={}
for s in('sm','swsh','sv','me'):
    for x in j('en/series/'+s)['sets']: 
        d=j('en/sets/'+x['id']);r[x['id']]=(d.get('abbreviation'),d['cardCount'].get('official'))
print(r);json.dump(r,open('sets.json','w'))
