"""Build an independent OpenAlex comparison. Join only the taxonomy, never the records."""
from pathlib import Path
import sys,json,csv,calendar
root=Path(__file__).parent
cache=Path(sys.argv[1])
src=cache/'context'
get=lambda name:json.loads((src/(name+'.json')).read_text())
num=lambda url:int(url.split('/')[-1])
labels={int(k):[cn,' '.join(v)] for k,cn,*v in [line.split() for line in (root/'fields.txt').read_text().splitlines() if line]}
fields={num(f['id']):[*labels[num(f['id'])],f['display_name'],f['domain']['display_name']] for f in get('fields')['results']}
sub={num(s['id']):[num(s['field']['id']),s['display_name']] for i in [1,2] for s in get('subfields'+str(i))['results']}
assert len(fields)==26 and len(sub)==252
hub=json.loads((cache/'hub-fields.json').read_text())
dates=[]
data={}
for y,annual in hub.items():
    co={int(i):[0,0,*v] for i,v in annual.items()}
    subs={i:[0,0] for i in sub}
    for j,kind in enumerate(['article','dataset']):
        part=f'{kind}-{y}-'
        f=get(part+'field')
        dates.append(f['retrieved'][:10])
        co[0][j]=f['meta']['count']
        co[1][j]=co[0][j]-sum(item['count'] for item in f['group_by'])
        for it in f['group_by']:co[num(it['key'])][j]=it['count']
        for block in ['part0','part1']:
            split=get(part+block)
            assert split['meta']['count']==sum(t['count'] for t in split['group_by'])
            for it in split['group_by']:subs[num(it['key'])][j]=it['count']
        for i in fields:
            assert sum(subs[k][j] for k,(field,_) in sub.items() if field==i)==co[i][j],(y,i,kind)
    data[y]=[co,subs]
months=[]
for row in csv.reader((src/'mlo.csv').read_text().splitlines()):
    if not row or not row[0].isdigit() or int(row[0])<1975:continue
    y,m=map(int,row[:2]);n=int(row[5])
    assert 12*(y-1975)+m-1==len(months)
    assert n<=calendar.monthrange(y,m)[1]
    months.append([max(0,n),float(row[3])])
res={'fields':fields,'sub':sub,'years':data,'months':months,'accessed':max(dates)}
(cache/'context.json').write_text(json.dumps(res,ensure_ascii=False,separators=(',',':')))
print('OpenAlex date',max(dates),'monthly values',len(months),'sampled days',sum(n for n,_ in months),'of',sum(calendar.monthrange(1975+i//12,1+i%12)[1]for i in range(len(months))))
for i in [0,1,11,17,19,23,26,29]:
    print(i,[sum(annual[0][i][j]for annual in data.values()) for j in range(5)])
