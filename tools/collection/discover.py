"""Let structured labels in unmatched rows contribute peaks without an existing rule."""
import json,re,sys
from pathlib import Path
from collections import defaultdict
ROOT=Path(__file__).parent
def read(p):return json.loads(p.read_text())
def discover(folder):
    f=read(folder/'fine.json')
    db=read(folder/'atlas.json')
    ids={r[0]:i for i,r in enumerate(db['rows'])}
    pool=read(folder/'suggested.json')
    records=read(folder/'signals-review.json')
    glossary=read(ROOT/'glossary.json')
    labels=read(ROOT/'coordinates.json')
    refs=f['refs']
    sources={tuple(row[:3]):i for i,row in enumerate(refs)}
    used={(s,pos) for name,sector,groups,ex in f['tasks'] for s,k,values in groups for pos,_,_ in values}
    f['novel']={}
    f['extra']=[]
    f['sections'].append('候选方向')
    for raw,owners,n in pool:
        if re.search(r'multi choice|difficulty|drift|common queries|closed qa|open books|safety|logical reasoning|complex reasoning|public figure|medical|clinical|cohort|selectivity',raw):continue
        preview=len(f['novel'])>=12
        if preview and re.search(r'select$|answer$|banking rbi|pathway|knowledge iii|domain relevant|social science|coarse perception|eval gaming|tree pie|atomic|meme vedio|multi swe|business finance|perforated plate|technique queries|shaped block|bent part|einstein toolkit|null query|computing math|direct attributes|language ability|text rich understanding|company overview|virtual creation',raw):continue
        title,cap,method=glossary.get(raw,[raw,'待判定','待判定'])
        if title in labels:continue
        groups=defaultdict(list)
        for r in records[raw]:
            key=(ids[r['name']],r['cfg'],r['split'])
            if key not in sources:
                sources[key]=len(refs)
                refs.append([*key,r['rev']])
            si=sources[key]
            assert (si,r['pos']) not in used
            if not preview:used.add((si,r['pos']))
            groups[si,r['key']].append([r['pos'],r['size'],r['options']])
        if preview:
            f['extra'].append([raw,[[si,field,v] for (si,field),v in groups.items()]])
            continue
        f['tasks'].append([title,len(f['sections'])-1,[[si,field,values] for (si,field),values in groups.items()],[]])
        labels[title]=[cap,method]
        f['novel'][title]=raw
    f['coords']=[labels[t[0]] for t in f['tasks']]
    f['stats'].update(matched=len(used),repos=len({refs[si][0] for si,_ in used}),links=sum(len(v) for _,_,groups,_ in f['tasks'] for si,k,v in groups),pool=len(pool))
    (folder/'fine.json').write_text(json.dumps(f,ensure_ascii=False,separators=(',',':')))
    print(f['novel'])
if __name__=='__main__':discover(Path(sys.argv[1]))
