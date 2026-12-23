"""Index task instructions in LeRobot v2 metadata, without video or trajectories."""
import datetime,gzip,hashlib,json,re,sys,requests
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
def add(folder):
    rows=json.loads((folder/'atlas.json').read_text())['rows']
    names=[r[0] for r in rows if not r[6] and re.search(r'(?=.*lerobot)(?=.*(?:rlbench|vlabench|furniture.bench|libero|robomind))',r[0],re.I)]
    def load(n):
        path=folder/'robot'/(hashlib.sha256(n.encode()).hexdigest()[:20]+'.json.gz')
        if path.exists():return
        try:
            with requests.get('https://huggingface.co/datasets/'+n+'/resolve/main/meta/tasks.jsonl',timeout=15,stream=True) as r:
                if not r.ok:return
                stamp=datetime.datetime.now(datetime.timezone.utc).isoformat()
                rev=next((p.headers.get('x-repo-commit') for p in [r]+r.history if p.headers.get('x-repo-commit')),'main')
                rows=[]
                for pos,b in enumerate(r.iter_lines()):
                    if pos>=700:break
                    if len(b)>1000:continue
                    obj=json.loads(b)
                    if isinstance(obj.get('task'),str):rows.append([pos,{'task':obj['task'][:350]}])
            if not rows:return
            with gzip.open(path,'wt') as out:json.dump(dict(name=n,rev=rev,stamp=stamp,sets=[dict(config='meta/tasks.jsonl',split='task',revision=rev,rows=rows)]),out)
            print(n,len(rows),flush=True)
        except Exception as e:print(n,str(type(e)))
    (folder/'robot').mkdir(exist_ok=True)
    print('selected',len(names),flush=True)
    with ThreadPoolExecutor(4) as pool:list(pool.map(load,names))
if __name__=='__main__':add(Path(sys.argv[1]))
