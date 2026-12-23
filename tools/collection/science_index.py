"""Preserve row IDs when adding the cross-disciplinary science cluster."""
import json,re,sys,pickle
from atlas import place,ANCHORS
from pathlib import Path
def science_index(folder):
    file=folder/'atlas.json'
    db=json.loads(file.read_text())
    if db['domains'][-1][0]=='AI for Science':return
    d=len(db['domains'])
    db['domains'].append(['AI for Science','#44e9e1',415,354])
    rules={
      '科研构想与假说':r'liveideabench|hypothesis generation|hypothesis driven experiment|hypothesisdrivenexperiment|generating scientific hypotheses|scientific idea generation|research idea generation|科研假设|科学假说',
      '科学发现与实验':r'\bdiscoverybench\b|lab[-_ ]?bench\b|bixbench|scientific discovery|scientific experiment|scientific data analysis|scientific research tasks|scienceagentbench|researchclawbench|\bai for science\b|科学发现|科学实验',
      '研究复现与文献':r'\bsc(iarena|icode)\b|\breplicationbench\b|paperbench|arxivresearchbench|paper replication|replicating scientific|reproduce scientific|scientific literature|科研复现',
      '物理与地球建模':r'nasa-ibm-ai4science/|physcibench|weather forecasting|climate modeling|earth system model|physical simulation|材料性质预测|气象预报'}
    base=len(db['topics'])
    db['topics'].extend(rules);db['topicDomains'].extend([d]*len(rules))
    lookup={r[0]:r for r in db['rows']}
    _,selected=pickle.load(open(folder/'selected.pkl','rb'))
    samples=[]; cluster=[]
    for meta,evidence in selected:
        r=lookup[meta[0]]
        s=(meta[0]+' '+' '.join(meta[5][:30])+' '+meta[-1][:450]).lower()
        s=s.replace('lab-bench','lab bench') if meta[0].lower().startswith('futurehouse/') else re.sub(r'lab[-_ ]?bench','lab suite',s)
        hits=[i for i,p in enumerate(rules.values()) if re.search(p,s)]
        if not hits:continue
        samples.append([meta[0],hits])
        r[7].extend([i+base for i in hits])
        r[2]=d;r[10]=hits[0]
        cluster.append((meta,evidence,r[7]))
    ANCHORS.append((415,354,58,34,-.23))
    try:
        x,y,sub=place(d,cluster)
    finally:
        ANCHORS.pop()
    for i,(meta,_,_) in enumerate(cluster):
        lookup[meta[0]][8:11]=[int(x[i]),int(y[i]),int(sub[i])]
    (folder/'science-repos.json').write_text(json.dumps(samples))
    file.write_text(json.dumps(db,ensure_ascii=False,separators=(',',':')))
    print(len(samples),'scientific candidates')
if __name__=='__main__':science_index(Path(sys.argv[1]))
