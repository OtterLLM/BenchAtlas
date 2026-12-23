"""Download only public aggregate counts, taxonomic labels and a monthly observation series."""
from pathlib import Path
import sys,time,requests,json,datetime
from concurrent.futures import ThreadPoolExecutor
cache=Path(sys.argv[1])/'context'
cache.mkdir(parents=True,exist_ok=True)
jobs={'fields':'fields?per_page=50','subfields1':'subfields?per_page=200&page=1','subfields2':'subfields?per_page=200&page=2'}
for kind in ('article','dataset'):
    for y in range(2022,datetime.date.today().year+1):
        base=f'works?filter=publication_year:{y},type:{kind}'
        jobs[f'{kind}-{y}-field']=base+'&group_by=primary_topic.field.id&per_page=200'
        for block,fields in enumerate((range(11,24),range(24,37))):
            keys='|'.join(map(str,fields))
            jobs[f'{kind}-{y}-part{block}']=base+f',primary_topic.field.id:{keys}&group_by=primary_topic.subfield.id&per_page=200'
def fetch(tup):
    key,query=tup
    out=cache/(key+'.json')
    if out.exists():return
    url='https://api.openalex.org/'+query
    if key=='noaa':
        url=query;out=cache/'mlo.csv'
    for n in range(4):
        try:
            response=requests.get(url,timeout=25)
            response.raise_for_status()
            if key=='noaa':out.write_bytes(response.content);return
            doc=response.json()
            if key.startswith(('article-', 'dataset-')):
                assert 0<len(doc['group_by'])<200
                if doc['meta']['groups_count']>len(doc['group_by']):
                    page=requests.get(url+'&page=2',timeout=25)
                    page.raise_for_status()
                    doc['group_by'].extend(page.json()['group_by'])
                print(key,len(doc['group_by']),doc['meta']['groups_count'],flush=True)
            doc['source']=url
            doc['retrieved']=datetime.datetime.now(datetime.timezone.utc).isoformat()
            out.write_text(json.dumps(doc,ensure_ascii=False))
            time.sleep(.3)
            return
        except Exception as err:
            print(key,str(err)[:120],flush=True)
            time.sleep(2+n)
    raise RuntimeError(key)
jobs['noaa']='https://gml.noaa.gov/webdata/ccgg/trends/co2/co2_mm_mlo.csv'
with ThreadPoolExecutor(max_workers=2) as pool:list(pool.map(fetch,jobs.items()))
