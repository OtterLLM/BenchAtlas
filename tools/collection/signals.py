"""Separate, overlapping lenses for the ten islands in the Dataset view."""
from pathlib import Path
import collections,json,sys,re
from hub_fields import records
folder=Path(sys.argv[1])
atlas=json.loads((folder/'atlas.json').read_text())
bench={r[0].lower():r[3] for r in atlas['rows']}
labels={}
token_map=collections.defaultdict(list)
zh_map={}
for line in (Path(__file__).parent/'signals.txt').read_text().splitlines():
    key,name,*words=line.split()
    labels[key]={'label':name,'terms':words,'years':{y:[0,0,0,[],[]] for y in atlas['annual']}}
    for term in words:
        if term.isascii():
            parts=term.split('-');token_map[parts[0]].append((parts,key))
        else:zh_map[term]=key
zh=re.compile('|'.join(zh_map))
cjk=re.compile('[\u4e00-\u9fff]')
camel=re.compile('(?<=[a-z])(?=[A-Z])')
words=re.compile('[a-z0-9]+')
def hits(d):
    found={}
    text=[camel.sub(' ',d['id'].split('/')[-1])]+[v for v in d.get('tags') or [] if ':' not in v]+[(d.get('description') or '')[:360]]
    for raw in text:
        tokens=words.findall(raw.lower())
        for n,word in enumerate(tokens):
            if word in token_map:
                for parts,key in token_map[word]:
                    if key not in found and tokens[n:n+len(parts)]==parts:found[key]=' '.join(parts)
        if cjk.search(raw):
            for word in zh.findall(raw):found.setdefault(zh_map[word],word)
    return found
seen=set()
tot=collections.Counter()
for d in records():
    name=d['id'];k=name.lower()
    if d.get('private') or d.get('disabled') or not d.get('createdAt') or k in seen:continue
    seen.add(k)
    y=str(d['createdAt'])[:4]
    tot[y]+=1
    for key,term in hits(d).items():
        v=labels[key]['years'][y];is_bench=k in bench
        v[0]+=1
        v[1]+=int(is_bench)
        v[2]+=int(is_bench and bench[k]<=2)
        if str(d.get('gated')).lower() in ('false','none','') and re.fullmatch('[a-zA-Z0-9_./-]+',name):
            pool=v[3+int(is_bench)]
            pool.append([d.get('likes') or 0,d.get('downloads') or 0,name,term])
            pool.sort(reverse=True)
            del pool[4:]
assert tot==atlas['annual']
for i,lens in labels.items():
    print(i,[sum(x[k] for x in lens['years'].values()) for k in range(3)])
(folder/'signals.json').write_text(json.dumps(labels,ensure_ascii=False,separators=(',',':')))
