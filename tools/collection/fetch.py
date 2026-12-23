"""Pin an entire Hub dataset index and collect the public Hub changes since that snapshot."""
import argparse
import datetime as dt
import json
import time
from pathlib import Path

import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

BASE = 'https://huggingface.co'
SOURCE = 'cfahlgren1/hub-stats'
s = requests.Session()
s.mount('https://', HTTPAdapter(max_retries=Retry(total=5, backoff_factor=1, status_forcelist=[429,500,502,503,504])))
s.headers.update({'User-Agent':'bench-frontier-metadata-research/1.0'})

def get(url, **args):
    r=s.get(url, timeout=90, **args)
    r.raise_for_status()
    return r

def fetch(folder, reuse):
    folder.mkdir(parents=True, exist_ok=True)
    def write(name, data):
        (folder/name).write_text(json.dumps(data,ensure_ascii=False))
    if reuse:
        info=json.loads((folder/'info.json').read_text())
    else:
        info=get(f'{BASE}/api/datasets/{SOURCE}').json()
        url=f"{BASE}/datasets/{SOURCE}/resolve/{info['sha']}/datasets.parquet"
        tmp=folder/'download.tmp'
        with tmp.open('wb') as out, get(url,stream=True) as r:
            for piece in r.iter_content(1024*1024):
                out.write(piece)
        tmp.replace(folder/'datasets.parquet')
        write('info.json', info)
    def query(label,**params):
        link=f'{BASE}/api/datasets'
        while link:
            r=get(link,params=params)
            params={}
            rows=r.json()
            print(label,len(rows),rows[-1]['createdAt'] if rows else '',flush=True)
            yield from rows
            link=r.links.get('next',{}).get('url')
            time.sleep(.3)
    begin=dt.datetime.now(dt.timezone.utc)
    since=(dt.datetime.fromisoformat(info['lastModified'].replace('Z','+00:00'))-dt.timedelta(days=2)).isoformat()[:10]
    delta={}
    groups={}
    for field in ['createdAt','lastModified']:
        for d in query(field,limit=1000,sort=field,direction=-1):
            if d[field][:10]<since:
                break
            delta[d['id']]=d
    for tag in ['benchmark:official','benchmark:eval-yaml','benchmark']:
        found=[]
        for d in query(tag,filter=tag,limit=1000,sort='createdAt',direction=-1):
            delta[d['id']]=d
            found.append(d['id'])
        groups[tag]=found
    write('update.json', dict(begin=begin.isoformat(),end=dt.datetime.now(dt.timezone.utc).isoformat(),since=since,groups=groups,rows=list(delta.values())))

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('folder',type=Path)
    p.add_argument('--reuse',action='store_true',help='Keep existing info.json and datasets.parquet, refresh API only')
    a=p.parse_args()
    fetch(a.folder,a.reuse)
