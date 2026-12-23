from topics import DOMAINS,TOPICS,signals
import pickle,sys,collections
from pathlib import Path

def classify(folder):
    meta, selected=pickle.load(open(folder/'selected.pkl','rb'))
    grouped=[[] for _ in DOMAINS]
    for r,key in selected:
        i,topics=signals(r)
        grouped[i].append((r,key,topics))
    for (name,*_),rs in zip(DOMAINS,grouped):
        print(name,len(rs),' · '.join(x[0][0] for x in sorted(rs,key=lambda x:-x[0][2])[:10]),flush=True)
    pickle.dump((meta,grouped),open(folder/'grouped.pkl','wb'))

if __name__=='__main__':classify(Path(sys.argv[1]))
