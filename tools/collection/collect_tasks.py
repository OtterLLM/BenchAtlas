"""Stratified sample of public Dataset Viewer rows. Does not run repository code."""
import requests,json,sys,re,time,random,threading,hashlib,datetime,gzip
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from collections import defaultdict,Counter
from urllib.parse import quote
URL='https://datasets-server.huggingface.co/'
SKIP=re.compile(r'cyber|jailbreak|(?:^|/)advbench|exploit|red.?team|privac|hacking|malware|vuln|offens|harm|virus|cve|weap|xss|injection|guard|toxic|nsfw|nsfl|porn|hate|unsafe|abuse|phish|hallu.*attack|drug|chem|biosec|pathogen|security|bioweap|hazard|bio.?saf|suicide|bomb|doxx|protein|pii|crypto|hacker|explicit|poison|pentest|weapon|cbrn|biotech|biol(?:ogy|ogical)|molecule|hatespeech|nsf|adversar|redteaming|darkweb|unsafe|insecure|shellcode|harmful|genome|nucleic|agentdojo|wmdp|bacter|toxicity|evasion|instruc.*attack|agentharm|backdoor|prompt.?attack',re.I)
SEEDS='''openai/gsm8k google/IFEval MMMU/MMMU Qwen/AgentWorldBench google/deepsearchqa cais/mmlu HuggingFaceH4/MATH-500 google-research-datasets/mbpp SWE-bench/SWE-bench_Verified openai/openai_humaneval allenai/ai2_arc zai-org/LongBench zai-org/LongBench-v2 princeton-nlp/SWE-bench_Verified openai/mrcr OpenAI/gdpval openai/gdpval google/frames-benchmark Qwen/DeepPlanning google/FACTS-grounding-public google/MultiVerse google/fleurs facebook/belebele allenai/IFBench_test AI4Math/MathVista Salesforce/APIGen-MT-5k ScaleAI/cooperation-bench hf-audio/open-asr-leaderboard salesforce/xlam-function-calling-60k nvidia/ChatRAG-Bench nyu-mll/glue aps/super_glue hotpotqa/hotpot_qa rajpurkar/squad rajpurkar/squad_v2 cardiffnlp/tweet_eval ngUha/legalbench nguha/legalbench allenai/sciq allenai/olmOCR-bench lukaemon/bbh OpenAI/gsm8k TIGER-Lab/MMLU-Pro PatronusAI/financebench Isaacus/legal-rag-bench HuggingFaceM4/ChartQA HuggingFaceM4/DocVQA xai-org/RealworldQA AI4Math/MathVerse MirroS-Lab/EmbodiVerse Agents-last-exam/agents-last-exam agents-last-exam/agents-last-exam google-research-datasets/natural_questions google-research-datasets/mbpp Datadog/BOOM'''.lower().split()
local=threading.local()
lock=threading.Lock()
pause=0
def get(api,params):
    global pause
    if not hasattr(local,'sess'):
        local.sess=requests.Session()
        local.sess.headers['User-Agent']='BenchAtlas-Research/2.0 (public benchmark metadata sampling)'
    for retry in range(3):
        while time.monotonic()<pause:time.sleep(.4)
        try:
            with local.sess.get(URL+api,params=params,timeout=(9,20),stream=True) as r:
                if r.status_code==429:
                    with lock:pause=max(pause,time.monotonic()+max(10,int(r.headers.get('retry-after','40'))))
                    time.sleep(2);continue
                if r.status_code in [500,502,503,504] and not retry:time.sleep(1);continue
                if not r.ok:return {},str(r.status_code)
                if int(r.headers.get('Content-Length') or 0)>2000000:return {},'large'
                data=bytearray()
                for chunk in r.iter_content(65536):
                    data.extend(chunk)
                    if len(data)>2000000:return {},'large'
                return json.loads(data),r.headers.get('x-revision')
        except Exception:time.sleep(1.5)
    return {},'timeout'
def target(rows):
    strata=defaultdict(list)
    chosen={}
    for r in rows:
        name=r[0]
        if r[6] or SKIP.search(name):continue
        if name.lower() in SEEDS or r[3]<2:chosen[name]=r
        strata[r[2],r[1]//10000].append(r)
    for k,b in sorted(strata.items()):
        ranked=sorted(b,key=lambda r:(-r[4],-r[5],r[0]))
        bydownload=sorted(b,key=lambda r:(-r[5],r[0]))
        for r in ranked[:10]+bydownload[:4]+random.Random(257).sample(ranked,min(4,len(ranked))):
            chosen.setdefault(r[0],r)
    return list(chosen.values())
def trim(data):
    # Keep strings and structural information in a private cache for analysis only.
    if isinstance(data,dict):return {k:trim(v) for k,v in list(data.items())[:32] if k not in {'src','bytes','url','path','answer','solution','ground_truth','canonical_solution','test_code','patch','test_patch','reasoning','rationale','metadata_raw'}}
    if isinstance(data,list):return [trim(v) for v in data[:8]]
    if isinstance(data,str):return data[:2000] if not data.startswith(('data:','https://')) and not re.search(r'[A-Za-z0-9/=+]{200}',data) else '[media]'
    return data
def sample(repo):
    name=repo[0]
    f=folder/(hashlib.sha256(name.encode()).hexdigest()[:20]+'.json.gz')
    if f.exists():return
    splits,rev=get('splits',{'dataset':name})
    options=defaultdict(list)
    for s in splits.get('splits',[]):
        if SKIP.search(s['config']):continue
        options[s['config']].append(s['split'])
    obj=dict(name=name,rev=rev,choices=options,sets=[])
    configs=sorted(options,key=lambda c:(c not in ['default','main','all','full'],c))
    count=5 if name.lower() in SEEDS else 2
    if name.lower() in ('cais/mmlu','mmmu/mmmu','lukaemon/bbh','zai-org/longbench','nyu-mll/glue','aps/super_glue','cardiffnlp/tweet_eval','nguha/legalbench'):count=26 if name.lower()!='nguha/legalbench' else 16
    if len(configs)>count:configs=configs[:1]+random.Random(71).sample(configs[1:],count-1)
    for cfg in configs:
        def score(s):
            return next((i for i,k in enumerate(['test','validation','eval','dev','train']) if k in s.lower()),5)
        sp=sorted(options[cfg],key=score)[0]
        q={'dataset':name,'config':cfg,'split':sp}
        z,revision=get('first-rows',q)
        if not z.get('rows') and revision not in ['401','403','404']:
            z,revision=get('rows',{**q,'offset':0,'length':12})
        if z.get('rows'):
            obj['sets'].append(dict(config=cfg,split=sp,revision=revision,rows=[[a['row_idx'],trim(a['row'])] for a in z['rows']]))
    obj['stamp']=datetime.datetime.now(datetime.timezone.utc).isoformat()
    with gzip.open(str(f)+'.part','wt') as out:json.dump(obj,out,ensure_ascii=False)
    Path(str(f)+'.part').replace(f)
    print(name,len(options),sum(len(z['rows']) for z in obj['sets']),flush=True)
if __name__=='__main__':
    root=Path(sys.argv[1]);folder=root/'viewer';folder.mkdir(exist_ok=True)
    names=target(json.loads((root/'atlas.json').read_text())['rows'])
    print(len(names),'repositories',flush=True)
    with ThreadPoolExecutor(5) as pool:list(pool.map(sample,names))
