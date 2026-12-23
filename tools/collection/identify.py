"""Visible evidence for candidate selection. Labels describe evidence, not quality."""
import re
import unicodedata as ud

def norm(s):
    return ' '.join(re.sub(r'[\W_]+',' ',ud.normalize('NFKC',s).casefold()).split())

classic=re.compile(r'(?:(?:tiny|mini|multi|open|c|x|mm|cm|m|zh|en|cn|big|hard|human) )?(?:gdpval|fleurs|belebele|musr|mm vet|charxiv|clue|sciq|wsc|mifeval|gaokao|mathverse|mrcr|bfcl|visdial|qmsum|asdiv|nocha|mmlu|cmmlu|gpqa|gsm8k|gsm 8k|mgsm|hella ?swag|squad|squad v2|winogrande|truthful ?qa|arc challenge|human ?eval|mbpp|commonsense ?qa|lambada|hotpot ?qa|natural questions|wmt\d\d|aime(?: 20\d\d)?|ai2 arc|drop|boolq|openbookqa|piqa|glue|super ?glue|math ?500|mmmu|vqa ?v2|mteb|bbh|ifeval|cmmlu|tau2|hle|arc agi|mathqa|arena hard|mathvista|mm ?star|beir|livecodebench|mathvision|simpleqa|trivia ?qa|ruler|cmath|musique|multirc|xnli|xquad|flores 200|xstorycloze|competition math|snli|nq open|wili 2018|conll2003|imagenet 1k|wikitext|librispeech asr|coqa|babi qa|quac|pubmedqa|race|adversarial qa|social i qa|medqa|qasper|quoref|scifact)(?: (?:pro|test|eval|dev|validation|plus|verified|hard|v?\d{1,4}|diamond|redux|multilingual|full|easy|challenge|en|zh|cn|hf|clean|instruct))*')
badname=re.compile(r'(?:^| )(?:precomputed|step\d+|steps\d+|epoch\d*|ckpt\d*|checkpoints?|experiment|ablation|generat(?:ed|ion) tests|distill|qwen\d*|llama\d*|claude \d|gpt \d|\d+b|\d{8,}|(?:19|20)\d{6}[a-z0-9]*|runs?|results?|predictions?|responses?|scores?|outputs?|submissions?|runs?|logs?|leaderboard results|traces|sft|pretrain|train|training|finetuning|trajectories|solutions|rollouts|generations|completions|contamination|rewards|rlvr|distilled)(?: |$)')
baddesc=re.compile(r'^.{0,100}?(?:(?:results|predictions|traces|model outputs|trajectories|responses|scores|submissions) (?:of|for|from|on|to)|(?:fine tuning|training|distillation|pretraining) (?:data|corpus)|(?:data|dataset|corpus) (?:used |designed )?for (?:training|fine tuning))')
bench=re.compile(r'bench(?:marks?|es)?(?:[0-9]+|v\d+)?\b|评测集|测评集|评测基准')
evalname=re.compile(r'(?<!retr)(?<!medie)(?<!inter)eval(?:s|uation|uations)?(?:[0-9]+)?\b|^eval(?:set|data|suite)')
statement=re.compile(r'(?:\b(?:a|an|the|is|introduce|present|release|new|first|this|for|as)\b(?: [a-z0-9]+){0,6} (?:benchmarks?(?: dataset| suite| for| of| designed| to| that| consist\w*)|evaluation (?:dataset|set|suite|corpus|benchmark))\b|\bbenchmark (?:for|of|designed to|comprises|consists|contains)|\b(?:dataset|set|suite|corpus|tasks) (?:that |specifically |is |designed |aims |used |created |built |developed |intended |curated |to |for )+(?:evaluat(?:e|ing|ion)|benchmark(?:ing)?)\b|评测集|评测基准|测评集|基准测试|评估基准)')
def evidence(r):
    rid,date,likes,downloads,gated,tags,desc=r
    title=norm(rid.split('/')[-1])
    owner=rid.split('/')[0].lower()
    t={x.lower() for x in tags}
    if 'benchmark:official' in t: return 'official'
    if 'benchmark:eval-yaml' in t: return 'yaml'
    if 'benchmark' in t or 'benchmarks' in t: return 'tag'
    if re.search(r'mortgage trust|answers?$|ppo att|iter[0-9]+|qwen[0-9]+b|routerbench [0-9]+shot|benchmarks partition|shake4it bench|booster seed[0-9]+|^eval act |testbench|^bench press',title): return
    if owner in {'autoevaluate','taur-dev','agent-distillation-hf','maanas-writer','test-gen','chengfu0118'} or (owner.startswith('dcagent') and title not in ('terminal bench 2','terminal bench')): return
    if t.intersection({'eval-run','evaluation-results','benchmark-results','model-outputs','model-predictions'}) or re.search(r'workbench|precomputed model outputs|this repository contains (?:the )?(?:evaluation|benchmark) results',desc[:180].lower()+' '+title): return
    if badname.search(title) or baddesc.search(norm(desc[:210])) or owner in {'open-llm-leaderboard','open-llm-leaderboard-old','open-llm-leaderboard-v2','open-llm-leaderboard-details'}: return
    if owner in {'mteb','beir'}: return 'suite'
    if bench.search(title): return 'name'
    if rid.lower() in {'gaia-benchmark/gaia','openai/openai_humaneval','ceval/ceval-exam','openai/mmmlu','facebook/flores','facebook/flores_plus','google/fleurs','openai/gdpval','yale-nlp/webshop','openlanguagedata/flores_plus','openai/simpleqa'} or classic.fullmatch(title): return 'classic'
    if t.intersection({'evaluation-dataset','evaluation-benchmark','eval-dataset','benchmark-dataset','benchmarking-dataset','eval-suite','evaluation-suite','eval-set'}): return 'tag-eval'
    if statement.search(norm(desc[:350])): return 'intro'
    if (evalname.search(title) and t.intersection({'evaluation','eval','evals','evaluation-data','benchmarking'})) or re.search(r'^(?:[a-z0-9]+ ){0,4}(?:eval|evals|evaluation)(?: (?:suite|dataset|eval|set|test|v?\d+|[a-z]{2}))?$',title.replace('retrieval','search').replace('medieval','historical')) and re.search(r'\bevaluat|\bbenchmark|评测',desc.lower()): return 'eval'

if __name__=='__main__':
    import pickle,sys,collections
    meta,rows=pickle.load(open(sys.argv[1]+'/scan.pkl','rb'))
    groups=collections.defaultdict(list)
    for row in rows:groups[evidence(row)].append(row)
    for k,rs in groups.items():
        print(k,len(rs),collections.Counter(r[0].split('/')[0] for r in rs).most_common(7))
        print(' '.join(i[0] for i in sorted(rs,key=lambda x:-x[2])[:15]))
