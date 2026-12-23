"""Chinese names and reproducible lexical signals. Rows may match several topics."""
import re
from identify import norm

DOMAINS = [
('视觉与多模态','#ab8aff',{
'图像理解':'image|images|visual|vision|imagenet|coco|photograph|picture|clip|图像|图片|视觉',
'多模态问答':'multi ?modal|vlm|mllm|mllms|vqa|mmmu|mmbench|mmstar|llava|multimodality|visdial|多模态',
'视频理解':'video|videos|temporal grounding|motion|action recognition|egocentric|视频',
'文档与图表':'ocr|document understanding|document parsing|docvqa|omnidoc|chart|handwriting|handwritten|infographic|图表|文档',
'检测与分割':'segmentation|object detection|bounding box|object tracking|visual grounding|pose estimation|depth estimation|分割|目标检测'}),
('代码与工程','#65a2ff',{
'编程与算法':'code|coding|programming|humaneval|human eval|mbpp|leetcode|bigcode|livecode|python|javascript|compiler|clang|angha|x86|risc|rust|编程|代码',
'软件维护':'swe|software|github issues|repository level|pull requests|bug fix|patches|debugging|unit tests|repo level|debug|软件',
'数据与查询':'sql|database|databases|data analysis|text2sql|data science|数据分析|数据库',
'系统性能':'gpu|kernel|hardware|latency|inference speed|throughput|cpu|cuda|inference performance|memory usage|inference engine|verilog|hdl|硬件'}),
('语言与翻译','#f9be55',{
'跨语言理解':'multi ?lingual|cross lingual|low resource|languages|xnli|language understanding|language proficiency|dialect|grammar|xtreme|lambada|glue|wikitext|linguistic|多语言|小语种|语法',
'机器翻译':'translat(?:e|ion|ions|ing)|wmt[0-9]*|flores|xquad|翻译',
'文本理解':'nlp|text classification|sentiment|ner|named entity|entailment|textual|linguistics|snli|conll|natural language inference|anaphora|sequence labeling|token classification|text generation|emotion|情感|自然语言',
'对话与写作':'role play|role playing|roleplay|role bench|dialogue|conversation|conversations|chatbot|multi turn|creative writing|writing|summari[zs]ation|summaries|story generation|dialog|poetry|对话|写作|摘要'}),
('智能体与工具','#40e2ba',{
'智能体任务':'agent|agents|agentic|gaia|claw|τ bench|tau2|tau bench|agentbench|terminal bench|智能体',
'工具调用':'tool use|tool calling|tool learning|tools|function calling|api calling|toolathlon|mcp|bfcl|toolcall|api calls|工具调用|函数调用',
'网页与界面':'web navigation|web browsing|website navigation|browser|gui|computer use|screen ?spot|web agent|mobile agent|webarena|osworld|网页|界面操作',
'长程规划':'planning|long horizon|multi step tasks|workflow|workflows|task completion|decision making|game playing|规划|决策'}),
('数学与推理','#fa826b',{
'数学解题':'math|mathematical|mathematics|maths|gsm8k|gsm 8k|mgsm|aime|algebra|competition math|arithmetic|geometry|hmmt|olympiad|calculus|numina|数学|算术|几何',
'形式证明':'theorem|proofs?|lean4|formal verification|formal reasoning|定理|证明',
'逻辑与抽象':'logic|logical|arc agi|abstract reasoning|deductive|puzzles?|bbh|big bench hard|causal reasoning|逻辑|谜题|抽象',
'通用推理':'reasoning|chain of thought|problem solving|推理'}),
('常识与问答','#67cee9',{
'知识考试':'mmlu|cmmlu|mmlu pro|hle|last exam|gpqa|subject knowledge|academic|exam|examination|multiple choice|education|gaokao|ai2 arc|arc challenge|考试|学科',
'开放问答':'qa|question answering|openbookqa|boolq|squad|musique|triviaqa|hotpotqa|coqa|simpleqa|trivia|natural questions|reading comprehension|knowledge|quiz|问答|知识',
'常识判断':'commonsense|common sense|hellaswag|winogrande|social i qa|piqa|commonsenseqa|常识',
'指令遵循':'instruction following|ifbench|ifeval|instruction adherence|instruction compliance|指令遵循'}),
('安全与对齐','#ff7dba',{
'风险与越狱':'safety|safe|jailbreaks?|red teaming|red team|toxicity|toxic|harmful|harmbench|advbench|refusal|guardrails?|unsafe|misuse|harm|安全|越狱',
'隐私与安全':'cyber|cybersecurity|security|injection|vulnerabilit(?:y|ies)|privacy|malware|phishing|pii|cve|隐私|注入',
'公平与偏见':'bias|biased|fairness|discrimination|stereotypes?|ethics|ethical|偏见|公平',
'事实与幻觉':'hallucinations?|fact checking|fact verification|factuality|truthfulqa|misinformation|faithfulness|truthfulness|fake news|幻觉|事实',
'偏好与对齐':'alignment|preference|preferences|reward model|robustness|adversarial|sycophancy|对齐|偏好|鲁棒性'}),
('科学与医疗','#85dc72',{
'医学诊断':'medical|med|medicine|health|clinical|healthcare|patient|diagnosis|medqa|medmcqa|pubmedqa|radiology|healthbench|ehr|cancer|disease|surgery|cardiac|pathology|biomedical|hospital|医疗|医学|临床',
'生命科学':'biology|biological|protein|proteins|molecular|molecule|molecules|drug|genomics|bioinformatics|dna|genome|chemistry|biochemistry|生物|化学|药物',
'自然科学':'physics|science|scientific|stem|astronomy|climate|weather|geoscience|earth observation|material science|scientists|科学|物理|气候'}),
('检索与记忆','#b4db50',{
'搜索与排序':'retrieval|search|reranking|re ranking|ranking|msmarco|ir|beir|information access|query|queries|bright|搜索|检索',
'向量表示':'embedding|embeddings|sentence similarity|semantic similarity|clustering|mteb|sts|pairclassification|向量',
'检索增强':'rag|retrieval augmented|grounded generation|evidence retrieval|检索增强',
'长文本与记忆':'long context|longbench|long bench|long document|long text|long range|long term|memory|needle|mrcr|ruler|context length|记忆|长文本|长上下文'}),
('语音与音频','#f8a26a',{
'语音识别':'(?<!of )speech|asr|stt|spoken|librispeech|voice|speaker|fleurs|whisper|语音',
'语音合成':'tts|text to speech|speech synthesis|voice cloning|语音合成',
'音乐与声音':'music|audio|sound|acoustic|song|melody|音频|声音|音乐'}),
('具身与空间','#4ed5eb',{
'机器人操作':'robot|robotics|robots|robotic|embodied|lerobot|franka|rlbench|vla|vlabench|manipulation|robomind|agibot|agilex|3rgb|locomotion|grasping|机器人|具身',
'导航与驾驶':'autonomous driving|driving|navigation|trajectory prediction|autonomous vehicles|self driving|nuScenes|lidar|drone|bev|导航|驾驶',
'空间理解':'spatial|3d|point cloud|scene understanding|physical reasoning|world model|空间|三维'}),
('社会与行业','#d094ee',{
'法律与政策':'legal|law|laws|judicial|regulatory|regulation|contract|legislation|policy|compliance|lexam|法律|司法|政策',
'经济与金融':'financial|finance|banking|stock|accounting|trading|economic|economics|fintech|finqa|finbench|investment|insurance|金融|经济|财务',
'商业与职业':'business|shopping|ecommerce|e commerce|customer support|customer service|retail|enterprise|professional tasks|occupations|gdpval|workplace|jobs|商业|职业|客服',
'文化与社会':'culture|cultural|political|politics|social science|sociology|humanities|social norms|history|religion|文化|社会|历史'}),
('综合与其他','#95a6c2',{})
]
# Prefer specific signals over broad "reasoning", "text" and "QA".
WEAK={'通用推理','开放问答','长程规划','跨语言理解','文本理解','图像理解','对话与写作'}
PATTERNS=[(i,label,re.compile(r'(?<![a-z0-9])(?:'+pat.lower()+r')(?![a-z0-9])')) for i,(_,_,patterns) in enumerate(DOMAINS) for label,pat in patterns.items()]
TOPICS=[p[1] for p in PATTERNS]
def signals(r):
    rid,_,_,_,_,tags,desc=r
    owner=rid.split('/')[0].lower()
    title=rid.split('/')[-1]
    title=re.sub('([a-z])([A-Z])',r'\1 \2',title)
    title=norm(title+' '+rid.split('/')[-1])
    title=re.sub(r'(?<=[a-z])bench(?:mark)?s?\b',' bench',title)
    cleaned=[t.split(':')[-1] for t in tags if ':' not in t or t.startswith(('task_categories:','task_ids:'))]
    subjects=norm(' '.join(cleaned[:50]))
    desc=norm(desc[:420])
    scores=[0.0]*len(DOMAINS)
    topics=[]
    for j,(i,label,pattern) in enumerate(PATTERNS):
        score=(5 if pattern.search(title) else 0)+(3 if pattern.search(subjects) else 0)+(1.8 if pattern.search(desc) else 0)
        if score:
            topics.append(j)
            scores[i]+=score*(.52 if label in WEAK else 1)
    if owner in ['mteb','beir']:scores[8]+=9
    if owner in ['baai-datacube','vlabench']:scores[10]+=8
    if owner=='openvoiceos':scores[9]+=7
    if owner in ['thefinai','finos']:scores[11]+=8
    if owner=='openphysics-bench':scores[7]+=7
    if re.search(r'\b(?:swe|humaneval|livecode|bigcode|mbpp|python|angha)\b',title):scores[1]+=7
    if re.search(r'\b(?:gsm8k|mgsm|math|aime|hmmt|arc agi)\b',title):scores[4]+=7
    if re.search(r'\b(?:mmmu|vqa|vqa2|vlm|mmbench|omnidoc|ocr)\b',title):scores[0]+=7
    if re.search(r'\b(?:mmlu|cmmlu|mmlu pro|gpqa|hle|ifbench|ifeval|squad|hellaswag|winogrande|commonsenseqa|arc challenge)\b',title):scores[5]+=9
    if re.search(r'\b(?:agent|agents|agentic|terminal bench|gaia)\b',title):scores[3]+=4
    if re.search(r'\b(?:med|health|pubmed|medqa|medical)\b',title):scores[7]+=6
    if re.search(r'\b(?:legal|finance|fin|lexam)\b',title):scores[11]+=6
    if re.search(r'\b(?:safety|harm|adv|truthful|cyber|jailbreak)\b',title):scores[6]+=6
    if re.search(r'\b(?:long bench|mrcr|context length)\b',title):scores[8]+=7
    if re.search(r'\b(?:conll2003|conll|wikitext|jfleg|xnli|flores|glue)\b',title):scores[2]+=7
    if re.search(r'\b(?:tmmluplus|mmlu|mmmlu|cmmlu)\b',title):scores[5]+=8
    if rid in {'harborframework/terminal-bench-science','google/physical-engineerings-last-exam','futurehouse/BixBench'}:scores[7]+=16
    if rid in {'Lego-X/UXInteract','perplexity-ai/draco'}:scores[3]+=16
    if max(scores)==0:
        for i,m in [(10,'3d'),(0,'image'),(0,'video'),(9,'audio')]:
            if 'modality:'+m in tags:scores[i]=1;break
    domain=scores.index(max(scores)) if max(scores) else len(DOMAINS)-1
    return domain,topics
