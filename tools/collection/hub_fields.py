"""Descriptive keyword lenses on all visible Hub dataset repos, not a formal field classifier."""
import collections,re,json,sys
from pathlib import Path
import pyarrow.parquet as pq
root=Path(__file__).parent
cache=Path(sys.argv[1])
db=json.loads((cache/'atlas.json').read_text())
update=json.loads((cache/'update.json').read_text())
by_id={r[0].lower():r[3] for r in db['rows']}
terms=collections.defaultdict(set)
for line in (root/'fields.txt').read_text().strip().splitlines():
    i,cn,*keys=line.split()
    for word in keys:terms[word.replace('-',' ')].add(int(i))
letters=re.compile('[a-z0-9]+')
camel=re.compile('(?<=[a-z])(?=[A-Z])')
chinese=re.compile('|'.join(t for t in terms if not t.isascii()))
cjk=re.compile('[\u4e00-\u9fff]')
# Match whole English terms and individual Chinese phrases. No publisher identifiers.
multi=collections.defaultdict(list)
for key in terms:
    if ' ' in key:multi[key.split()[0]].append(key.split())
def matches(doc):
    name=doc['id'].split('/')[-1]
    text=' '.join((camel.sub(' ',name),*(k for k in doc.get('tags') or [] if ':' not in k),(doc.get('description') or '')[:360])).lower()
    found={}
    tokens=letters.findall(text)
    for idx,w in enumerate(tokens):
        if w in terms:
            for i in terms[w]:found.setdefault(i,w)
        if w in multi:
            for parts in multi[w]:
                if tokens[idx:idx+len(parts)]==parts:
                    key=' '.join(parts)
                    for i in terms[key]:found.setdefault(i,key)
    if cjk.search(text):
        for key in chinese.findall(text):
            for i in terms[key]:found.setdefault(i,key)
    return found
delta={r['_id']:r for r in update['rows']}
def records():
    cols=['_id','id','private','disabled','createdAt','description','tags','likes','gated']
    for batch in pq.ParquetFile(cache/'datasets.parquet').iter_batches(columns=cols,batch_size=12000):
        yield from (r for r in batch.to_pylist() if r['_id'] not in delta)
    yield from delta.values()
if __name__=='__main__':
    seen=set()
    data={y:{str(i):[0,0,0,[],[],[]] for i in [0,1,*range(11,37)]} for y in db['annual']}
    for d in records():
        name=d['id']
        k=name.lower()
        if d.get('private') or d.get('disabled') or not d.get('createdAt') or k in seen:continue
        seen.add(k)
        year=str(d['createdAt'])[:4]
        fields=matches(d)
        bench=k in by_id
        marked=bench and by_id[k]<=2
        for i,word in [(0,''),*list(fields.items() or [(1,'')])]:
            v=data[year][str(i)]
            v[0]+=1
            v[1]+=int(bench)
            v[2]+=int(marked)
            if i>1 and str(d.get('gated')).lower() in ('false','none','') and re.fullmatch(r'[a-zA-Z0-9._/-]+',name):
                examples=v[3+int(bench)+int(marked)]
                example=[d.get('likes') or 0,name,word]
                if not examples or example>examples[0]:examples[:]=[example]
    for y,v in data.items():
        assert v['0'][0]==db['annual'][y],(y,v['0'])
        print(y,v['0'][:3],v['1'][:3])
    assert sum(v['0'][1] for v in data.values())==len(by_id)
    (cache/'hub-fields.json').write_text(json.dumps(data,ensure_ascii=False))
