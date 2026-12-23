"""Derive a common plane from sample links, co-publication and question language.
No sector names, coordinates, release dates or preassigned topics enter the projection.
"""
from pathlib import Path
import json,sys,itertools
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.preprocessing import normalize
from sklearn.manifold import TSNE
from scipy.spatial.distance import cdist
from collections import defaultdict
root=Path(__file__).parent
def build(path):
 f=json.loads((path/'fine.json').read_text());db=json.loads((path/'atlas.json').read_text());r=f['refs']
 data=f['tasks']+[[name,-1,groups,[]] for name,groups in f['extra']]
 n=len(data)
 docs=[]
 def affinity(kind):
  buckets=defaultdict(set)
  for i,(title,_,groups,ex) in enumerate(data):
   for si,field,values in groups:
    if kind=='row':
     for pos,*_ in values:buckets[si,pos].add(i)
    elif kind=='repo':buckets[r[si][0]].add(i)
    else:buckets[si].add(i)
  sim=np.zeros((n,n))
  for items in buckets.values():
   if len(items)<2:continue
   w=len(items)**(-.65)
   for a,b in itertools.combinations(items,2):sim[a,b]+=w;sim[b,a]+=w
  return 1-np.exp(-sim/(2 if kind=='row' else .62))
 def language(texts):
  x=TfidfVectorizer(analyzer='char',ngram_range=(2,4),sublinear_tf=True).fit_transform(texts)
  return (x @ x.T).toarray()
 for title,_,groups,ex in data:
  docs.append((title+' ')*2+' '.join(z[-1] for z in ex))
 s=.49*affinity('row')+.25*affinity('split')+.28*affinity('repo')+.48*language(docs)+.23*language([t[0] for t in data])
 # Avoid inventing anchors for nodes without any neighbours.
 d=1/(.06+s)**.36
 np.fill_diagonal(d,0)
 xy=TSNE(metric='precomputed',init='random',perplexity=6,random_state=27,learning_rate=50,method='exact').fit_transform(d).astype(float)
 xy=xy@np.linalg.svd(xy-xy.mean(0),full_matrices=False)[-1].T
 xy=(xy-xy.min(0))/np.ptp(xy,axis=0)
 wh=np.array([1000.,625.])
 xy*=wh
 # Reserve a readable space around each task. Orientation carries no meaning.
 base=xy.copy()
 for k in range(360):
  norm=cdist(xy,xy)
  gap=np.maximum(0,38-norm)
  np.fill_diagonal(gap,0)
  push=gap/(norm+.0001)
  xy+=.30*(xy*push.sum(1)[:,None]-push@xy)+.021*(base-xy)
 xy-=xy.min(0)
 xy*=wh/xy.max(0)
 out=dict(proofs=json.loads((root/'audit.json').read_text())['pairs'],xy=[[t[0],*p] for t,p in zip(data,xy.round(2).tolist())])
 (path/'shore.json').write_text(json.dumps(out,ensure_ascii=False,separators=(',',':')))
 z=cdist(xy[:156],xy[:156])+np.eye(156)*10000
 print('nearest',np.percentile(z.min(0),[0,25,50,75,90,100]),'pairs within 54',int((z<54).sum()/2))
 for i,(name,*_) in enumerate(data):
  if i in [0,14,24,49,65,82,114,120,134,139,142,143]:
   print(name,' '.join(data[j][0] for j in z[i].argsort()[:4]))
if __name__=='__main__':build(Path(sys.argv[1]))
