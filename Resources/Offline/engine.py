"""Local translation. Run under the bundled CPython with -IBS."""
import json
import os
from pathlib import Path
import re
import sys

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / 'lib'))
import ctranslate2
import sentencepiece

# Match a source expression and an observed mistranslation. Do not force a
# replacement into unrelated sections such as "the key issue" or "table tennis".
FIXES = [
    ("*", r"foreign keys?", r"(?:外国的?|外来|外部|异地|外籍)(?:密[钥鑰]|键|钥匙|关键字|关键|金钥)", "外键"),
    ("*", r"primary keys?", r"(?:首要|首选|初级|第一|原始|主要|主|基本)的?(?:密钥|键|钥匙|关键字|关键|金钥)", "主键"),
    ("*", r"candidate keys?", r"候选(?:人)?(?:密钥|钥匙|关键字|关键)", "候选键"),
    ("*", r"functional dependenc(?:y|ies)", r"功能(?:性|上的?)?依赖(?:关系|性)?", "函数依赖"),
    ("*", r"mutual exclusion", r"(?:相互|互相)(?:排斥|排除|排他)(?:性)?", "互斥"),
    ("*", r"critical sections?", r"(?:关键|重要|临界|危急)(?:的)?(?:区段|部分|部门|节|段|区域|截面|章节)", "临界区"),
    ("*", r"operating systems?", r"运行系统", "操作系统"),
    ("*", r"page faults?", r"(?:页面|网页|页)(?:故障|错误|失效)", "缺页异常"),
    ("*", r"random variables?", r"随机变数", "随机变量"),
    ("*", r"null hypothes[ei]s", r"(?:零|无效|空白|空)假[设說说]", "原假设"),
    ("db",r"(?:foreign|primary|candidate|unique) keys?",r"(?:密钥|钥匙)", "键"),
    ("db",r"tables?", r"表格", "表"),
    ("db",r"rows?",r"横列","行"),
    ("db",r"normali[sz]ation",r"(?:正常|标准|正规)化","规范化"),
    ("db",r"attributes?",r"特性|特征","属性"),
    ("db",r"transact(?:ion|ions)",r"交易","事务"),
    ("os",r"(?:a |the |each |two |multiple |every )process(?:es)?", r"过程|进程程序","进程"),
    ("os",r"holds? (?:a |the )?lock",r"(?:拥有|握有|拿着|保有)(?:一把|这把|该)?锁","持有锁"),
    ("os",r"critical sections?",r"关键区(?!域)","临界区"),
    ("os",r"threads?",r"螺纹|线条|丝线","线程"),
    ("os",r"registers?",r"登记册|登记簿","寄存器"),
    ("java",r"inheritance",r"遗产|继承权","继承"),
    ("java",r"interfaces?",r"界面","接口"),
    ("java",r"classes|class",r"班级","类"),
    ("math",r"expected values?",r"预期价值|预期值|预期数值","期望值"),
    ("math",r"independent events?",r"独立活动","独立事件"),
]
def clean(source, raw, domain):
    zh = raw.replace("▁"," ").replace("<unk>", "□").strip()
    zh = re.sub(r"(?<=[\u3400-\u9fff])\s+(?=[\u3400-\u9fff])","",zh)
    zh = re.sub(r"\s+(?=[，。、！？：；,.?!;:])","",zh)
    zh = re.sub(r"(?<=[\u3400-\u9fff])([,.?!:;])(?=\s|$|[\u3400-\u9fff])",lambda m: "，。？！：；"[",.?!:;".index(m[1])],zh)
    zh = re.sub(r"(?<=[，。！？：；])\s+(?=[\u3400-\u9fff])","",zh)
    for scope, match, pattern, replacement in FIXES:
        if scope in ("*",domain) and re.search(r"\b(?:"+match+r")\b",source,flags=re.I):
            zh = re.sub(pattern,replacement,zh)
    if "主键" in zh and "标识" not in zh:
        zh=zh.replace("唯一地识别","唯一标识").replace("唯一识别","唯一标识")
    return zh

def load():
    root = HERE / "en-zh"
    sp = sentencepiece.SentencePieceProcessor(model_file=str(root/"sentencepiece.model"))
    model = ctranslate2.Translator(str(root/"model"), device="cpu", intra_threads=4, inter_threads=1)
    return sp,model


# Glossary-constrained translation: try the natural rendering first.
# Only retry missing technical nouns with markers, and use the result solely
# when all markers occur once, including those reordered by the decoder.
VOCAB = {}
for row in (HERE.parent/"Terms.txt").read_text(encoding='utf-8').splitlines():
    arr=row.split('|')
    if len(arr)<3 or row.startswith('#'): continue
    for form in arr[1].split(','):
        VOCAB.setdefault(arr[0],{})[form]=arr[2]
PROTECTED={
    "db": {"主键","外键","候选键","组合键","超键","函数依赖","部分依赖","传递依赖","参照完整性","实体完整性","数据完整性","数据冗余","关系型数据库","关系模型","规范化","第三范式","第二范式","第一范式","范式","更新异常","插入异常","删除异常","事务","原子性","持久性","属性","模式","关系","元组","约束","列","数据库管理系统","实体","键","数据库系统","索引","完整性约束","唯一性约束"},
    "java":{"类","方法重载","方法重写","垃圾回收","抽象类","接口","多态","封装","构造器","数组","返回类型","异常","实例","参数列表","形参","实参","递归","基本情形","继承","子类","父类","实例方法","分治法","记忆化","动态规划","链表","二分查找","算法","数据结构"},
    "os":{"死锁","饥饿","互斥","进程同步","竞态条件","共享资源","缺页异常","主存","虚拟内存","物理内存","高速缓存","缓存命中","缓存未命中","寄存器","指令集","汇编语言","程序计数器","内存","输入与输出","时钟周期","算术逻辑单元","中央处理器","局部性","时间局部性","空间局部性","存储层次结构"},
    "math":{"标准差","样本均值","原假设","备择假设","期望值","概率","条件概率","置信区间","显著性水平","等价关系","等价类","方差","单射的","满射的","命题","谓词逻辑","命题逻辑","量词","合取","析取","交集","并集","离散数学","有序对","笛卡尔积","样本空间","随机变量"}
}
NOUN={}
for scope,allowed in PROTECTED.items():
    forms=[x for x,y in VOCAB[scope].items() if y in allowed and x not in ('override','overrides','reference','references','fd','fds','cpu','ram','3nf','2nf','1nf','pk','fk')]
    NOUN[scope]=re.compile(r"(?<!\w)(?:"+"|".join(map(re.escape,sorted(forms,key=len,reverse=True)))+r")(?!\w)",re.I)
def keep(source, domain):
    text=source.strip()
    if len(text)>480: return None
    clean=re.sub(r'\s+\d+\s*/\s*\d+\s*$', '',text).strip().lower()
    if text.startswith("StudyLens /") or text.startswith("StudyLens  "):return text
    if domain in ("java","os","db") and (
        re.search(r"^(?:public\s+|private\s+|protected\s+|(?:int|float|void|String|boolean|double)\s+[A-Za-z_]\w*\s*[\[\(;=]|[A-Za-z_]\w*:\s*[A-Za-z_]\w*\(.*\)$|[A-Za-z_$]\w*(?:\.\w+)*\(.*\)[;]?$|#include|[a-zA-Z]+\d*\[\d*\]\s*=|CREATE TABLE\b|INSERT INTO\b|SELECT .+ FROM\b|PRIMARY KEY\s*\(|\x60.+\x60\s+(?:char|varchar|int|date))",text,re.I)
        or re.match(r'(?i)^(mov|lea|sub|jmp|inc|dec|add|push|pop|cmp)\s+\w+[,;\s]',text)):
        return text
    known=VOCAB.get(domain,{}).get(clean)
    if known: return known
    if clean in VOCAB['exam']:return VOCAB['exam'][clean]
    if domain=='java' and re.fullmatch(r'(?:method )?overloading (?:and|vs\.?|&) (?:method )?overriding',clean):
        return '方法重载与方法重写'
    if domain=='math' and clean in ('probability and statistics','probability & statistics'):return '概率与统计'
    if domain=='db' and re.fullmatch(r'\d+\s+\w+',text):
        num,label=text.split()
        return num+'  ·  '+VOCAB['db'].get(label.lower(),{'statistics':'统计学'}.get(label.lower(),label))
    if domain=='db' and re.match('^studentid ',clean):
        return '  ·  '.join(VOCAB['db'].get(x.lower(),x) for x in text.split())
    return None

def decode(sp,model,texts,domain):
    inputs=[sp.encode(x,out_type=str) for x in texts]
    if not inputs:return []
    if any(len(x)>480 for x in inputs):raise ValueError('too long')
    results=model.translate_batch(inputs,beam_size=4,max_decoding_length=min(512,max(48,2*max(map(len,inputs))+20)),no_repeat_ngram_size=5)
    return [clean(x,"".join(r.hypotheses[0]),domain) for x,r in zip(texts,results)]

def polish(source, zh, domain):
    if domain=="math" and re.search(r'\bgraphs?\b',source,re.I):
        zh=zh.replace("图表","图")
        zh=zh.replace("图是连接的","图是连通的").replace("图才会被连接","图才是连通的")
    if "if and only if" in source.lower():zh=zh.replace("如果并且只有在","当且仅当").replace("如果而且仅当","当且仅当")
    if domain=="java":
        if re.search(r'\boverrid',source,re.I):
            zh=re.sub(r"覆盖|压倒|凌驾于|否决|覆写","重写",zh)
        if re.search('overload',source,re.I):zh=zh.replace('超载','重载').replace('过载','重载')
    if domain=="db" and re.search(r'\bkeys?\b',source,re.I) and not re.search(r'crypto|encryption|security|public key|private key',source,re.I):
        zh=zh.replace('密钥','键').replace('钥匙','键')
    if domain=="os" and re.search('deadlock',source,re.I):zh=zh.replace('僵局','死锁')
    if domain=="os" and re.search(r'\benter(?:s)? the critical section',source,re.I):
        zh=zh.replace('输入临界区','进入临界区')
    if domain=='math':
        if 'standard deviation' in source.lower():zh=zh.replace('标准偏差','标准差')
        if 'sample mean' in source.lower():zh=zh.replace('样本平均值','样本均值')
    if re.search(r'\buniquely identif',source,re.I):
        zh=re.sub(r"单独(?:识别|指定|确定)|唯一地(?:识别|确定)|独具特色地识别出?", "唯一标识", zh)
    if source.startswith("A "):zh=re.sub(r"^A\s+(?=[\u3400-\u9fff])","",zh)
    return re.sub(r'(?<=[\u3400-\u9fff])\.$','。',zh)

def translate(sp,model,texts,domain):
    if len(texts)>32 or any(not isinstance(s,str) or len(s)>2500 for s in texts):raise ValueError('invalid batch')
    output=[keep(x,domain) for x in texts]
    indexes=[i for i,o in enumerate(output) if o is None]
    free=decode(sp,model,[texts[i] for i in indexes],domain)
    retry=[]
    for idx,raw in zip(indexes,free):
        source=texts[idx]
        zh=polish(source,raw,domain)
        output[idx]=zh
        if domain not in NOUN or re.search(r'\bX\s*\d',source,re.I):continue
        pairs=[]
        def protect(match):
            target=VOCAB[domain][match.group().lower()]
            pairs.append(target)
            return 'X'+str(len(pairs))
        masked=NOUN[domain].sub(protect,source)
        if 0<len(pairs)<=6 and any(zh.count(n)<pairs.count(n) for n in set(pairs)):retry.append((idx,pairs,masked))
    restored=decode(sp,model,[v for _,_,v in retry],domain)
    for (idx,pairs,masked),zh in zip(retry,restored):
        zh=re.sub(r'\bX\s+(\d)',r'X\1',zh)
        ids=sorted(int(x) for x in re.findall(r'X(\d+)',zh))
        if ids!=list(range(1,len(pairs)+1)): continue
        if re.search(r'\bnot\b',texts[idx],re.I) and not re.search('[不没无未非否]',zh):continue
        fixed=re.sub(r'X(\d+)',lambda m:pairs[int(m[1])-1],zh)
        fixed=clean(texts[idx],fixed,domain)
        output[idx]=polish(texts[idx],fixed,domain)
    return output
if __name__=="__main__":
    sp,model=load()
    for line in sys.stdin.buffer:
        try:
            msg=json.loads(line)
            out={"texts":translate(sp,model,msg["texts"],msg.get("domain","general"))}
        except Exception as exc:
            out={"error":type(exc).__name__}
        print(json.dumps(out,ensure_ascii=True),flush=True)
