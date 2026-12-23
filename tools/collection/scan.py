"""Project columns, reconcile by stable Hub ID, count by year and cache candidates."""
import collections, json, sys, re, pickle
from pathlib import Path
import pyarrow.parquet as pq

def scan(folder):
    upd=json.loads((folder/'update.json').read_text())
    delta={d['_id']:d for d in upd.pop('rows')}
    info=json.loads((folder/'info.json').read_text())
    table=pq.ParquetFile(folder/'datasets.parquet')
    cols=['_id','id','private','disabled','createdAt','gated','likes','downloads','description','tags']
    def rows():
        for batch in table.iter_batches(columns=cols,batch_size=20000):
            for r in batch.to_pylist():
                if r['_id'] not in delta:
                    yield r
        yield from delta.values()
    seen=set()
    annual=collections.Counter()
    ytd=collections.Counter()
    candidates=[]
    coarse=re.compile('^mteb/|^beir/|gaia-benchmark/gaia|gdpval|fleurs|belebele|lighteval/|musr|bigcodebench|lambada|mm-vet|mmmu|charxiv|frames|mmlu|musr|clue$|sciq|wsc$|judgebench|humaneval|mifeval|gaokao|taubench|mathverse|mrcr|bfcl|aider|humansignal|visdial|trec|qmsum|asdiv|openai/simpleqa|nocha|swebench|tau-bench|lmsys/mt|hle|terminalbench|mgsm|bfcl|indommlu|hellaswag|hle$|bench|eval|评测|测评|基准|test set|test suite|testset|leaderboard|challenge|mmlu|gpqa|gsm8k|big.?bench|hellaswag|squad|winogrande|truthfulqa|arc.challenge|humaneval|mbpp|commonsenseqa|lambada|hotpotqa|natural.questions|wikihow|wmt[0-9]|aime|ai2.arc|drop$|boolq|openbookqa|piqa|glue|math.500|mmmu|vqa|mteb|bbh|ifeval|c-eval|cmmlu|tau2|lmsys|hle$|arc.agi|mathqa|lmarena|alpaca.?eval|arena.hard|mathvista|mm.star|beir|olympiadbench|livecode|swe.bench|wildbench|mathvision|simpleqa|triviaqa|ruler$|cmath|musique|multirc|hella.swag|xnli|xquad|flores|mgsm|xstorycloze|competition_math|snli|nq.open|wili.2018|conll|coco$|imagenet|wikitext|librispeech|common.voice|coqa|babi|llava.w|quac|pubmedqa|race$|adversarial.qa|tau.bench|obqa|hpqa|humaneval|medqa|mmed|mgsm|qasper|quoref|bigcode|scifact|social.i.qa')
    desc=re.compile(r'bench|evaluat|评测|测评|基准|test (?:data)?set|test suite|leaderboard|challenge')
    for d in rows():
        if d.get('private') or d.get('disabled') or not d.get('createdAt') or d['id'].lower() in seen: continue
        seen.add(d['id'].lower())
        d['createdAt']=str(d['createdAt'])[:10]
        annual[d['createdAt'][:4]]+=1
        if d['createdAt'][5:] < upd['end'][5:10]: ytd[d['createdAt'][:4]]+=1
        tags=d['tags'] or []
        description=(d.get('description') or '').split('… See the full description')[0]
        if coarse.search(d['id'].lower()) or desc.search(description.lower()) or any('bench' in t.lower() or 'eval' in t.lower() for t in tags):
            candidates.append((d['id'],d['createdAt'],d['likes'] or 0,d['downloads'] or 0,str(d['gated']).lower() not in ['false','none',''],tags,' '.join(description.split())))
    meta=dict(ytd=dict(sorted(ytd.items())),annual=dict(sorted(annual.items())),sha=info['sha'],modified=info['lastModified'],raw=table.metadata.num_rows,updates=len(delta),begin=upd['begin'],end=upd['end'],groups={k:len(v) for k,v in upd['groups'].items()})
    print(meta,len(candidates))
    with open(folder/'scan.pkl','wb') as f:pickle.dump((meta,candidates),f)

if __name__=='__main__': scan(Path(sys.argv[1]))
