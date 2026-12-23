"""Classify individual rows. Output contains field names, row indices, and original descriptions of selected examples, never raw answer keys."""
import json, gzip, sys, re, csv, hashlib, datetime
from collections import defaultdict,Counter
from pathlib import Path
from collect_tasks import SKIP
from functools import lru_cache
root=Path(__file__).parent
TAGS='task_type task_subtype task_family task task_name sub_task instruction_id_list category sub_category skill l2_category keywords dimension sub_domain question_type third_head second_head output_format entity_type interaction_types labels task_tag scenario_type type problem_category task_category category1 category2 subject question_reasoning workflow intent bucket'.split()
TEXT='question query problem question_text instruction user_task task_prompt task_inst instruction_preview task_name instruction_excerpt instruction_descriptive user_prompt instruct_prompt goal base_instruction user_goal task_text problem_statement description title problem_description summary user_query utterance text_q name input_text input prompt messages turns conversations chat task conversation sentence1 sentence2 sentence text content'.split()
ALIAS={'$visual':'@0@|@10@|visual|vqa|mathvista|mathverse|chart|image|video|spatial|omnicompass|multimodal|mmmu|mmstar|vision','$edit':'gedit|mtvedit|image.edit|kontext|emu_edit|vdebench|editverse','$body':'robot|manipulation|blocksworld|planbench|rlbench|embodied|libero|trajectory|vlabench|navbench|WBench','$finance':'financ|finqa|gdpval|mmlu|analyst|accounting|stock|@11@|econom|agent|earnings|business|mmmu','$bug':'swe.bench|swe_rebench|swe-rebench|bug|software|canitedit|repair|github','$code':'@1@|humaneval|code|debug|program|mbpp|python|apps|taco|bigcode|coding|leetcode|swe.|algorithm|terminal.bench|livebench|kernelbench','$audio':'@9@|speech|audio|asr|speaker|music|voice|fleurs|sound|mmau','$math':'@4@|@7@|math|mmlu|mmmu|sciq|phybench|stem|ai2_arc|science|algebra|geo|aime|asdiv|gsm8k'}
BAD=re.compile(r'password|credential|malicious|exploit|jailbreak|phishing|sql injection|vulnerability|self.harm|hacking|sexual|nude|nsfw|suicide|weapon|porn|hateful|(?:bio|cyber|harmful).?attack|rsa |cryptograph|\bvirus\b|sketchy|drug use|toxic|toxin|pathogen|suicid|bomb|genetic engineering|sensitive content|safety violation|ransomware|malware',re.I)
BADREPO=re.compile('Medxpert|medqa|safety|AttaQ|bi[o0]asq|chinesesafe|intima|air-bench|\\bi2p\\b|s-eval|litsearch|genetics|wmdp|reward.bench|pretrain|trajectory.log|submissions|swe.bench.dummy|mmlu.?redux.*result|benchmarks.partition|model.outputs|wikitext|roleplay|leaderboard.*results|refusal|judgments|sexual|unsaf|model.written.evals|impersonation|tensor.trust|gelato|harm|guard|toxic|wikia|privacy|safety.evals|nanofold|answer.key|anti.?spoof|biomed|hiv|pubmed|healthbench|medical|red.?team|cyber|attack|sensitive|alignment|drug|depression|cancer',re.I)
def load_rules():
    sections=[];rules=[]
    for ln in (root/'tasks.txt').read_text().splitlines():
        if not ln or ln.startswith('#'):continue
        if ln.startswith('['):
            sections.append(ln[1:-1]);continue
        label,rest=ln.split('|',1)
        pat,who,col=(rest.split('@@')+['',''])[:3]
        rules.append((label,len(sections)-1,re.compile(pat,re.I|re.M),re.compile(ALIAS.get(who,who),re.I),col.split('|') if col else []))
    return sections,rules
sections,rules=load_rules()
def inputs(v):
    if isinstance(v,str):
        return v[:800]
    if isinstance(v,list):
        if v and isinstance(v[0],dict):
            u=next((m for m in v if isinstance(m,dict) and (m.get('from') or m.get('role')) in ('human','user')),None)
            return inputs((u or {}).get('content') or (u or {}).get('value'))
        return inputs(v[0]) if v else ''
    return ''
def fields(x,cfg):
    x={str(k).lower():v for k,v in x.items()}
    small={'@config':cfg} if cfg!='default' else {}
    for k in TAGS:
        value=x.get(k)
        if value and isinstance(value,(list,str)) and len(str(value))<=180:small[k]=value if isinstance(value,str) else ' '.join(str(a)[:50] for a in value)
    for k in ['source_info','metadata']:
        meta=x.get(k,{})
        if isinstance(meta,dict):
            for field in ['dataset','context','category','skills','task_type']:
                if field in meta:small[k+'.'+field]=str(meta[field])[:80]
    text={}
    for k in TEXT:
        v=inputs(x.get(k))
        if len(v)>=3 and v!='[media]':
            text[k]=' '.join(v.split())
            if len(v)>90 or len(text)==3:break
    if x.get('correct_answer')=='cannot_answer' and 'tools' in x:
        small['correct_answer']='cannot_answer'
    return x,small,text
def active(name,dim):
    which=name+'@'+str(dim)+'@'
    return [(k,pat,col) for k,(_,_,pat,who,col) in enumerate(rules) if who.search(which)]
def build(folder):
    j=json.loads((folder/'atlas.json').read_text())
    idx={r[0]:i for i,r in enumerate(j['rows'])}
    configs=json.loads((folder/'config.json').read_text())
    attempts=Counter()
    raw=Counter()
    keyed=defaultdict(list)
    candidates=defaultdict(dict)
    stamps=[];sources={};data={}
    for f in sorted((folder/'viewer').glob('*.json.gz'))+sorted((folder/'robot').glob('*.json.gz')):
        doc=json.load(gzip.open(f));name=doc['name']
        attempts['total' if f.parent.name=='viewer' else 'robot_files']+=1
        stamps.append(doc['stamp'])
        if not doc['sets']:continue
        if f.parent.name=='viewer':attempts['readable']+=1
        i=idx[name];meta=j['rows'][i];look=active(name,meta[2])
        for z in doc['sets']:
            cfg,split=z['config'],z['split']
            if f.parent.name=='viewer':attempts['configs']+=1
            attempts['rows' if f.parent.name=='viewer' else 'robot_rows']+=len(z['rows'])
            if BADREPO.search(name) or SKIP.search(cfg) or BAD.search(cfg):continue
            for pos,x in z['rows']:
                x,small,text=fields(x,cfg)
                sig='\n'.join(small.values())
                q='\n'.join(text.values())
                if BAD.search(q+' '+sig) or re.search(r'anatomy|medic|virology|clinical|medical|sexual',sig,re.I):continue
                if not q and not sig and not x.get("queries") and not any(k in x for k in ('transcript','transcription','normalized_text','tool_steps','code')):continue
                size=len(q)
                choices=x.get('options',x.get('choices',[]))
                if isinstance(choices,dict):choices=choices.get('text',[])
                size_opt=len(choices) if isinstance(choices,list) else 0
                # An instruction to save results says little about a research question.
                for k,pat,col in look:
                    label=rules[k][0]
                    if re.search(r'scienceagentbench|bixbench|researchclawbench|discoverybench|physcibench',name,re.I) and label in ('按条件整理文件','求平面面积'):continue
                    if col:
                        inp=[(a,inputs(x.get(a))) for a in col if x.get(a)]
                        if not inp:continue
                    else:
                        if not pat.search(sig+'\n'+q):continue
                        inp=list(small.items())+list(text.items())
                    for key,value in inp:
                        hit=pat.search(value)
                        if not hit:continue
                        m=hit.group(0)
                        sample=(i,cfg,split,pos)
                        source=(i,cfg,split)
                        sources[source]=z['revision'] or doc['rev']
                        rec=dict(name=name,cfg=cfg,split=split,pos=pos,key=key,cue=m[:55],q=q[:390],sig=sig[:140])
                        if key in small or col:raw['field']+=1
                        keyed[k].append((sample,rec))
                        data[sample]=(key,size,size_opt)
                        break
                identity=(i,cfg,split,pos)
                if identity in data:continue
                for field in ('task_type','task_subtype','sub_task','task_name','sub_category','skill','question_type','task_category','task_tag','sub_domain','category'):
                    tagvalue=x.get(field)
                    if not isinstance(tagvalue,str):continue
                    tag=re.sub(r'[_ -]+',' ',tagvalue.strip().lower())
                    if not re.fullmatch(r'[a-z]{2,}(?: [a-z]{2,}){1,4}',tag) or len(tag)>38 or BAD.search(tag):continue
                    if re.search(r'visual question answering|general knowledge|multiple choice|short answer|free form|open ended|question answering|single turn|multi turn|other|unknown|language model|reasoning ability|single choice|data analysis|^(easy|hard|medium) ',tag):continue
                    candidates[tag][identity]=dict(name=name,cfg=cfg,split=split,pos=pos,key=field,cue=tag,q=q[:250],sig=sig[:100],rev=z['revision'] or doc['rev'],size=size,options=size_opt)
                    break
    pool=[(tag,len({v['name'].split('/')[0] for v in items.values()}),len(items)) for tag,items in candidates.items() if len(items)>=6]
    pool.sort(key=lambda a:(-a[1],-a[2],a[0]))
    (folder/'suggested.json').write_text(json.dumps(pool))
    (folder/'signals-review.json').write_text(json.dumps({tag:list(candidates[tag].values()) for tag,_,n in pool}))
    groups=[];reference=[];source_idx={}
    reviewed={(rec['task'],rec['repo'],rec['cfg'],rec['split'],rec['row']):rec['zh'] for rec in json.loads((root/'examples.json').read_text())} if (root/'examples.json').exists() else {}
    task_records={}
    for k,(name,section,_,_,_) in enumerate(rules):
        items=keyed[k]
        if not items:continue
        items.sort(key=lambda it:(it[0][0],it[0][1:]))
        task_records[name]=[v for s,v in items]
        by=defaultdict(list);examples=[]
        for key,rec in items:
            i,cfg,split,pos=key;src=key[:3]
            if src not in source_idx:
                source_idx[src]=len(reference)
                reference.append([i,cfg,split,sources[src]])
            ix=source_idx[src]
            by[ix,rec['key']].append([pos,*data[key][1:]])
            para=reviewed.get((name,rec['name'],cfg,split,pos))
            if para:examples.append([ix,pos,para])
        groups.append([name,section,[[si,field,val] for (si,field),val in by.items()],examples])
    attempts['matched']=len(data);attempts['links']=sum(len(v) for v in keyed.values());attempts['repos']=len({k[0] for k in data});attempts['examples']=sum(len(g[3]) for g in groups)
    print(attempts,len(groups),len(reference))
    out=dict(sections=sections,stats=attempts,tasks=groups,refs=reference,begin=min(stamps),end=max(stamps),config=configs)
    (folder/'fine.json').write_text(json.dumps(out,ensure_ascii=False,separators=(',',':')))
    (folder/'local-review.json').write_text(json.dumps(task_records,ensure_ascii=False))
if __name__=='__main__':build(Path(sys.argv[1]))
