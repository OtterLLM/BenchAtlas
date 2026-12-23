"""Attach verified paraphrases by exact source coordinates. Check that no example loses its trace."""
import json,sys,csv,collections,urllib.parse
from pathlib import Path
root=Path(__file__).parent
folder=Path(sys.argv[1])
d=json.loads((folder/'fine.json').read_text())
rows=json.loads((folder/'atlas.json').read_text())['rows']
notes=json.loads((root/'examples.json').read_text())
examples={(e['task'],e['repo'],e['cfg'],e['split'],e['row']):e['zh'] for e in notes}
repos=set()
matched=set()
def url(ref,pos):
    r,cfg,split,rev=ref
    base='https://huggingface.co/datasets/'+rows[r][0]
    if cfg=='meta/tasks.jsonl':return base+'/blob/'+(rev or 'main')+'/meta/tasks.jsonl#L'+str(pos+1)
    return base+'/viewer/'+urllib.parse.quote(cfg,safe='()')+'/'+urllib.parse.quote(split,safe='()')+'?row='+str(pos)
def protect(value):
    if isinstance(value,str) and value.startswith(('=', '+', '-', '@', '\t', '\r')):
        return "'"+value
    return value
with (folder/'instances.csv').open('w',encoding='utf-8-sig',newline='') as f:
    writer=csv.writer(f,quoting=csv.QUOTE_ALL)
    writer.writerow(['领域','能力','方法','候选原标签','具体任务','仓库','创建年','配置或任务文件','切分','行号（从 0 起）','匹配字段','选择项数（预览）','中文题意摘述','来源','版本'])
    for idx,t in enumerate(d['tasks']):
        label,sector,groups,ex=t
        ex.clear()
        for si,field,values in groups:
            r,cfg,split,rev=d['refs'][si];repo=rows[r][0]
            for pos,size,n in values:
                k=(label,repo,cfg,split,pos)
                zh=examples.get(k)
                if zh:ex.append([si,pos,zh])
                repos.add(r);matched.add((r,cfg,split,pos))
                writer.writerow(map(protect,[d['sections'][sector],*d['coords'][idx],d['novel'].get(label,''),label,repo,rows[r][1]//10000,cfg,split,pos,'配置名' if field=='@config' else field,'8+' if n==8 else n or '',zh,url(d['refs'][si],pos),rev]))
        if not ex:print('NO SAMPLE',label)
        ex.sort(key=lambda x:(-rows[d['refs'][x[0]][0]][1],-len(x[2])))
d['stats']['examples']=sum(len(t[3]) for t in d['tasks'])
assert len(repos)==d['stats']['repos'] and len(matched)==d['stats']['matched']
print(d['stats'],len(d['tasks']))
assert all(t[3] for t in d['tasks'])
assert d['stats']['examples']==len(notes)
(folder/'fine.json').write_text(json.dumps(d,ensure_ascii=False,separators=(',',':')))
