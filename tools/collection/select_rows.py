import pickle, sys, collections
from pathlib import Path
from identify import evidence

def select(folder):
    meta, rows = pickle.load(open(folder/'scan.pkl','rb'))
    selected = [(r,key) for r in rows if (key:=evidence(r))]
    selected.sort(key=lambda x:x[0][0].lower())
    pickle.dump((meta,selected),open(folder/'selected.pkl','wb'))
    print(len(selected),collections.Counter(k for r,k in selected))
    print(collections.Counter(r[0].split('/')[0] for r,k in selected).most_common(25))
    print(collections.Counter(r[1][:4] for r,k in selected))
if __name__=='__main__':select(Path(sys.argv[1]))
