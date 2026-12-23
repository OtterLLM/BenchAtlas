"""Reconcile the checked sample coordinates and record denominators by year."""
import json,sys,gzip
from pathlib import Path
from collections import defaultdict
root=Path(__file__).parent
def check(folder):
 read=lambda fp:json.loads(fp.read_text())
 db=read(folder/'atlas.json');f=read(folder/'fine.json')
 rule=read(root/'audit.json')
 ids={r[0]:r[1]//10000 for r in db['rows']}
 if (folder/'viewer').exists():
  seen=defaultdict(set);coverage={year:[0,0,0] for year in db['annual']}
  for n in ['viewer','robot']:
   for fp in (folder/n).glob('*.json.gz'):
    d=json.load(gzip.open(fp));name=d['name'];year=str(ids[name])
    coverage[year][0]+=1
    if d['sets']:seen[year].add(name)
    coverage[year][2]+=sum(len(z['rows']) for z in d['sets'])
  for year,b in coverage.items():b[1]=len(seen[year])
  f['coverage']=coverage
 # ARC Challenge #3 asks which variable the experimenter changes, not for a speed.
 for repo,cfg,split,pos,old,new in rule.get('move',[]):
  by_title={t[0]:t[2] for t in f['tasks']}
  for si,field,values in by_title[old]:
   ref=f['refs'][si]
   if [db['rows'][ref[0]][0],*ref[1:3]]!=[repo,cfg,split]:continue
   for row in values[:]:
    if row[0]!=pos:continue
    target=next(g for g in by_title[new] if g[:2]==[si,field])
    values.remove(row)
    target[2].append(row);target[2].sort()
 blocked=set(tuple(a) for a in rule['exclude'])
 points=set();links=0
 for title,_,groups,_ in f['tasks']:
  for s,k,v in groups:
   idx,cfg,sp,rev=f['refs'][s];repo=db['rows'][idx][0]
   v[:]=[row for row in v if (title,repo,cfg,sp,row[0]) not in blocked]
   points.update((s,r[0]) for r in v)
   links+=len(v)
  groups[:]=[g for g in groups if g[2]]
 f['stats'].update(matched=len(points),repos=len({f['refs'][s][0] for s,p in points}),links=links)
 (folder/'fine.json').write_text(json.dumps(f,ensure_ascii=False,separators=(',',':')))
 print(f['stats'],f.get('coverage'))
if __name__=='__main__':check(Path(sys.argv[1]))
