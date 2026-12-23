"""Produce a deterministic topic layout and a compact, static, offline dataset."""
import math, sys, re, json, pickle, collections
from pathlib import Path
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.decomposition import TruncatedSVD
from sklearn.cluster import KMeans
from sklearn.preprocessing import normalize
from scipy.cluster.hierarchy import linkage, leaves_list
from topics import DOMAINS,TOPICS
from identify import norm

# Each anchor encodes layout only. Semantics are local to one domain.
ANCHORS=[
 (339,112,116,63,-.24),(722,224,100,51,-.62),(309,266,76,46,.18),
 (588,91,99,48,.26),(565,331,81,41,-.22),(491,215,76,44,-.31),
 (856,120,79,50,.70),(726,418,87,46,-.46),(241,419,112,55,-.26),
 (123,309,74,40,.72),(131,154,80,50,-.60),(886,317,77,42,.68),
 (448,445,94,41,.27)]
EVIDENCE={'official':'HF 官方标记','yaml':'eval.yaml 标记','tag':'Benchmark 标签','name':'仓库名称','intro':'简介中的评测声明','suite':'MTEB / BEIR 系列','classic':'经典评测名称','tag-eval':'评测集标签','eval':'Eval 名称与说明'}
STOP='the for and to of a an at with in that on by from or is are it data dataset datasets llm llms model models evaluation eval benchmark benchmarks evaluating test tasks can this these as task we which you has using your have be than set based more huggingface contains all use ai repository used language new about first its large their our how through performance designed'.split()

def vocab(row):
    r,k,t=row
    title=r[0].split('/')[-1]
    clean=norm(re.sub('([a-z])([A-Z])',r'\1 \2',title))
    words=[s for s in r[5] if ':' not in s][:20]
    return ' '.join([clean,clean,title,*words,r[-1][:255]]+['topic'+str(i) for i in t]*2)

def place(i,rs):
    rng=np.random.default_rng(465+i)
    size=len(rs)
    cx,cy,rx,ry,tilt=ANCHORS[i]
    count=min(max(int(size**.5),22),90)
    m=TfidfVectorizer(stop_words=STOP,min_df=2,max_features=11000,sublinear_tf=True).fit_transform(map(vocab,rs))
    features=normalize(TruncatedSVD(70,n_iter=5,random_state=2).fit_transform(m))
    km=KMeans(count,n_init=3,random_state=137).fit(features)
    # Radial distance encodes no ranking. Similar subclusters are placed on the same arm.
    order=leaves_list(linkage(km.cluster_centers_,method='average',optimal_ordering=True))
    arms=6
    coords=np.zeros((size,2))
    groups=np.bincount(km.labels_,minlength=count)
    starts=np.cumsum([0]+[len(a) for a in np.array_split(order,arms)])
    for arm,ids in enumerate(np.array_split(order,arms)):
        angle=math.tau*(arm+rng.uniform(-.28,.28))/arms
        extent=rng.uniform(.68,1.23)
        stretch=rng.uniform(.25,.85)
        # Larger clusters sit closer to the center, retaining ordering for neighbors.
        ids=np.roll(ids,-int(np.argmax(groups[ids])))
        for rank,j in enumerate(ids):
            idx=np.flatnonzero(km.labels_==j)
            n=len(idx)
            if not n: continue
            f=(rank+.35)/len(ids)
            radius=extent*(.10+.96*f)+rng.uniform(-.11,.08)
            a=angle+stretch*(radius-.5)+rng.uniform(-.16,.16)
            # Seeded jitter avoids coincident points for copies and sparse records.
            spread=(n/size*count)**.26
            u,v=rng.normal(size=(2,n))*np.where(rng.random(n)<.15,2.3,1.)
            u*=spread*rng.uniform(.09,.24)
            v*=spread*rng.uniform(.05,.145)
            xx=radius+u
            ang=a+u*stretch
            coords[idx]=np.array([xx*np.cos(ang)-v*np.sin(ang),xx*np.sin(ang)+v*np.cos(ang)]).T
    x,y=coords.T
    x,y=(x-np.median(x))*rx,(y-np.median(y))*ry
    x,y=x*np.cos(tilt)-y*np.sin(tilt),x*np.sin(tilt)+y*np.cos(tilt)
    x+=cx
    y+=cy
    for axis,dim in ((x,1000),(y,530)):
        lo=axis<25
        axis[lo]=25-19*np.tanh((25-axis[lo])/30)
        hi=axis>dim-25
        axis[hi]=dim-25+19*np.tanh((axis[hi]-dim+25)/30)
    return np.round(x*10).astype(int),np.round(y*10).astype(int),km.labels_

def build(folder):
    meta,grouped=pickle.load(open(folder/'grouped.pkl','rb'))
    data={**meta,'domains':[[name,color,*anchor[:2]] for (name,color,_),anchor in zip(DOMAINS,ANCHORS)],'topics':TOPICS,'topicDomains':[i for i,(_,_,ps) in enumerate(DOMAINS) for p in ps],'evidence':EVIDENCE}
    rows=[]
    for i,rs in enumerate(grouped):
        x,y,sub=place(i,rs)
        print(i,len(rs),flush=True)
        for j,(r,k,t) in enumerate(rs):
            rid,date,likes,dl,gated,tags,desc=r
            lang=','.join(s[9:] for s in tags if s.startswith('language:') and len(s)<19)
            rows.append([rid,int(date.replace('-','')),i,list(EVIDENCE).index(k),likes,dl,int(gated),t,int(x[j]),int(y[j]),int(sub[j]),lang[:100],int('benchmark' in tags),int('benchmark:eval-yaml' in tags)])
    data['rows']=sorted(rows,key=lambda r:r[1])
    (folder/'atlas.json').write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')))
if __name__=='__main__':build(Path(sys.argv[1]))
