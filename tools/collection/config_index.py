"""Read repository config names and per-split sizes from the pinned Hub snapshot."""
from pathlib import Path
import sys,json,re
import pyarrow.parquet as pq,pyarrow as pa,pyarrow.compute as pc
from collections import Counter
def configs(folder):
    j=json.loads((folder/'atlas.json').read_text())
    idx={r[0]:i for i,r in enumerate(j['rows'])}
    keys=pa.array(list(idx),type=pa.large_string())
    result={}
    for b in pq.ParquetFile(folder/'datasets.parquet').iter_batches(columns=['id','cardData'],batch_size=4000):
        values=b.filter(pc.is_in(b.column(0),value_set=keys)).to_pylist()
        for r in values:
            try:d=json.loads(r['cardData'])
            except:continue
            if not isinstance(d,dict):continue
            c={}
            for name in ['configs','dataset_info']:
                subs=d.get(name,[])
                if isinstance(subs,dict):subs=[subs]
                if not isinstance(subs,list):continue
                for sub in subs:
                    if not isinstance(sub,dict):continue
                    label=str(sub.get('config_name','default'))[:130]
                    if not re.fullmatch(r'[\w .:()/-]+',label):continue
                    splits=[[v['name'][:90],v.get('num_examples',-1)] for v in (sub.get('splits') or []) if isinstance(v,dict) and isinstance(v.get('name'),str)]
                    if label!='default' or splits:c[label]=splits
            if c:result[idx[r['id']]]=list(c.items())
    out={k:[len(v),v[:128]] for k,v in result.items()}
    print(len(out),sum(len(v) for v in result.values()),sum(len(v[1]) for v in out.values()))
    (folder/'config.json').write_text(json.dumps(out,ensure_ascii=False,separators=(',',':')))
if __name__=='__main__':configs(Path(sys.argv[1]))
