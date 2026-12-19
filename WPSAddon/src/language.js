(function(g){
  'use strict';
  const labels={db:'Databases',os:'Computer systems',java:'Java',math:'Math and statistics',exam:'Exam language',general:'General English'};
  const hints={
    db:/\b(?:soe101|sql|primary keys?|foreign keys?|candidate keys?|unique keys?|composite keys?|dbms|databases?|functional dependenc\w+|schema|tuples?|relational|normali[sz]ation|join query|transaction)\b/ig,
    os:/\b(?:csi101|operating systems?|computer systems?|threads?|critical section|holds? the lock|semaphore|deadlock|synchroni[sz]ation|mutex|mutual exclusion|cpu|virtual memory|page fault|memory hierarchy|registers?)\b/ig,
    java:/\b(?:soe104|java|(?:method )?overload\w*|overrid\w*|constructors?|inheritance|superclass|subclass|instance methods?|parameter lists?|polymorphism|linked lists?|recursion|implements|fields? of a class|boolean)\b/ig,
    math:/\b(?:ads102|probability|statistics|(?:sample|population) mean|standard deviation|random variables?|expected value|unbiased estimator|median|variance|hypothesis|distribution|mathematical induction|discrete|quantifier|equivalence relation|vertices|proposition|set theory)\b/ig
  };
  const entries=new Map();
  const notes={
    '样本均值':'把样本中的数值相加，再除以样本量。常用 x̄ 表示，用来估计总体均值 μ。',
    '标准差':'描述数据围绕均值的分散程度。它是方差的平方根，与原数据的单位相同。',
    '参数列表':'方法声明中的一组形参。判断 Java 方法是否重载时，要看参数的个数、类型和顺序。',
    '进程':'一个正在运行的程序实例。进程拥有自己的地址空间，一个进程可以包含多个线程。',
    '持有锁':'某个线程或进程已经获得锁，还没有释放。这里的 lock 指用于控制并发访问的锁。'
  };
  let maxSpan=1;
  const extras=[
    ['exam','provided that,providing that','前提是、只要'],['exam','how many','多少个'],
    ['exam','in-class quiz,in class quiz,in class test','随堂测验'],
    ['exam','exam room,examination room,exam hall,examination hall','考场'],
    ['exam','late arrivals,latecomers','迟到者'],['exam','key time point,key time points','关键时间点'],
    ['exam','start time','开始时间'],['exam','marks','分数、分值'],
    ['general','leave','离开、留下'],['general','washroom,restroom','洗手间'],
    ['general','allows,allow,allowed','允许、使得'],['general','may','可以、可能'],
    ['general','enter,enters','进入'],['general','another','另一个'],
    ['general','usually','通常'],['general','uniquely','唯一地'],['general','identifies','识别、标识'],
    ['general','following','下列的'],['general','without','没有、不使用'],
    ['db','uniquely identifies,uniquely identify','唯一标识'],['db','null values,null value','空值'],
    ['db','case-insensitive,case insensitive','不区分大小写','例如 SELECT 和 select 作为 SQL 关键字时含义相同。'],
    ['db','case-sensitive,case sensitive','区分大小写','大小写不同的名称可能指向不同对象。表名是否区分大小写取决于数据库与配置。'],
    ['db','sql statement,sql statements','SQL 语句'],['db','statement,statements','语句'],
    ['db','sql keyword,sql keywords','SQL 关键字'],['db','keyword,keywords','关键字'],
    ['db','table name,table names','表名'],['db','column name,column names','列名'],
    ['db','uppercase,upper case','大写字母'],['db','lowercase,lower case','小写字母'],
    ['db','comment out,comments out,commented out','注释掉','把代码标为注释，让数据库跳过这部分。'],
    ['db','semicolon,semicolons,semi-colon,semi-colons','分号'],['db','dash,dashes','短横线'],
    ['db','character set,character sets','字符集'],['db','view,views','视图'],['db','collation,collations','排序规则'],
    ['db','data retrieval','数据检索'],['db','index,indexes,indices','索引'],
    ['db','relational database management system,relational database management systems,rdbms','关系型数据库管理系统'],
    ['db','default value,default values','默认值'],['db','data type,data types','数据类型'],
    ['db','implicit default value,implicit default values','隐式默认值'],
    ['db','explicit default value,explicit default values','显式默认值'],
    ['db','implicit,implicitly','隐式'],['db','explicit,explicitly','显式'],
    ['db','unique','唯一','列选项 UNIQUE 要求值不重复，与主键约束的语义有区别。'],
    ['db','default','默认值'],['db','clause,clauses','子句'],['db','default clause','DEFAULT 子句'],
    ['db','default null clause','DEFAULT NULL 子句'],['db','strict mode','严格模式'],
    ['db','missing values,missing value','缺失值'],['db','special value,special values','特殊值'],
    ['db','stored value,stored values','存储的值'],['db','value,values','值'],
    ['db','assertion,assertions','断言'],['db','syntax','语法'],['db','documentation','文档'],
    ['db','data definition language,ddl','数据定义语言'],
    ['db','data manipulation language,dml','数据操纵语言'],
    ['db','data control language,dcl','数据控制语言'],
    ['db','structured query language','结构化查询语言'],
    ['db','db','数据库'],['db','id','编号'],['db','employee,employees,staff','员工'],
    ['db','salary,salaries','工资'],['db','user,users','用户'],['db','client,clients','客户端'],
    ['db','flow control','流程控制'],['db','condition,conditions','条件'],
    ['db','col-name','列名'],['db','col-options','列选项'],
    ['db','datatype,datatypes','数据类型'],['db','tablename','表名'],
    ['db','utc','协调世界时'],['db','memory','内存'],['db','string,strings','字符串'],
    ['db','server application,server applications','服务器应用程序'],
    ['db','client application,client applications','客户端应用程序'],
    ['db','database server,database servers','数据库服务器'],['db','server,servers','服务器'],
    ['db','fixed point number,fixed-point number,fixed point numbers,fixed-point numbers','定点数'],
    ['db','floating point number,floating-point number,floating point numbers,floating-point numbers','浮点数'],
    ['db','fixed-length string,fixed-length strings','定长字符串'],
    ['db','variable-length string,variable-length strings','变长字符串'],
    ['db','trailing space,trailing spaces','尾随空格'],['db','leading space,leading spaces','前导空格'],
    ['db','precision','精度'],['db','byte,bytes','字节'],['db','bit,bits','位'],
    ['db','exponent','指数'],['db','mantissa','尾数'],['db','time zone,time zones,timezone,timezones','时区'],
    ['db','date','日期类型'],['db','time','时间'],['db','tuple manipulation','元组操作'],
    ['db','alter table','修改表'],['db','drop table','删除表'],['db','check','检查约束'],
    ['db','relationship,relationships','联系'],
    ['db','server-side','服务器端'],['db','sql syntax','SQL 语法'],
    ['db','information_schema','元数据模式'],['db','performance_schema','性能模式'],
    ['db','column options,column option','列选项'],['db','key column,key columns','键列'],
    ['db','single quote,single quotes','单引号'],['db','double quote,double quotes','双引号'],
    ['db','empty string,empty strings','空字符串'],['db','string value,string values','字符串值'],
    ['db','insert into','插入数据'],['db','sql command,sql commands','SQL 命令'],
    ['db','select','查询'],['db','insert','插入'],['db','update','更新'],['db','delete','删除'],
    ['db','where clause','WHERE 子句'],['db','backtick,backticks','反引号'],
    ['db','smallint','小整数类型'],['db','bigint','大整数类型'],['db','int,integer','整数类型'],
    ['db','decimal,numeric','定点数类型'],['db','float','浮点数类型'],
    ['db','char','定长字符串类型'],['db','varchar','变长字符串类型'],
    ['db','datetime','日期时间类型'],['db','timestamp','时间戳类型'],
    ['db','not null','非空'],['db','auto_increment','自动递增'],['db','fixed point,fixed-point','定点数'],
    ['db','empty result set','空结果集'],['db','result set','结果集'],
    ['db','create schema','创建模式'],['db','create database','创建数据库'],['db','create table','创建表'],
    ['db','unique keys,unique key','唯一键','用于限制重复值。是否允许空值要看数据库的具体规则。'],
    ['math','population mean','总体均值','总体的平均值，常用 μ 表示。样本均值是根据抽取的样本计算的。'],
    ['math','unbiased estimator,unbiased estimators','无偏估计量','如果估计量的期望等于要估计的参数，就称它为无偏估计量。'],
    ['math','sample size,sample sizes','样本量'],['math','test statistic,test statistics','检验统计量'],
    ['math','sample variance','样本方差'],['math','population variance','总体方差'],
    ['math','inverse relation,inverse relations','逆关系'],['math','symmetric','对称的'],
    ['math','inverse function,inverse functions','反函数'],['math','graph vertex','图的顶点'],
    ['os','process scheduling','进程调度'],['os','schedule,schedules','调度'],
    ['db','committed,commits,committing','提交'],['db','unique constraint,unique constraints','唯一性约束'],
    ['java','multiple inheritance','多重继承'],['java','field,fields','字段'],
    ['math','probability and statistics','概率与统计'],['java','java programming','Java 编程'],
    ['db','domain,domains','值域','数据库中一个属性允许取的值的集合。'],
    ['math','domain,domains','定义域','函数允许输入的所有自变量组成的集合。'],
    ['db','field,fields','字段','一条记录中的一项，例如学生表中的学号。'],
    ['db','cardinality','基数','在关系表中，基数通常指记录的条数。'],
    ['db','degree','度','关系中的属性数，也就是列数。'],
    ['db','projection','投影','关系代数中只保留指定的属性。'],
    ['db','selection','选择','在关系代数中按条件筛选元组。'],
    ['db','relation schema,relation schemas','关系模式'],
    ['db','outer join','外连接'],['db','right join,right outer join','右外连接'],
    ['db','foreign key constraint,foreign key constraints','外键约束'],
    ['db','stored procedure,stored procedures','存储过程'],
    ['db','join condition,join conditions','连接条件'],['db','subquery,subqueries','子查询'],
    ['java','index,indices,indexes','下标','数组和列表的第一个元素位于下标 0。'],
    ['java','array index,array indices','数组下标'],['java','class variable,class variables','类变量'],
    ['java','instance variable,instance variables','实例变量'],['java','exception handler,exception handlers','异常处理器'],
    ['java','heap','堆'],['java','call stack','调用栈'],['java','node,nodes','节点'],
    ['os','page,pages','页','虚拟内存按固定大小划分的单位。'],
    ['os','page table,page tables','页表'],['os','address space,address spaces','地址空间'],
    ['os','context switch,context switches','上下文切换'],['os','scheduler','调度器'],
    ['os','scheduling','调度'],['os','pipeline,pipelines','流水线'],
    ['os','cache line,cache lines','缓存行'],['os','word,words','字','计算机可作为一个单位处理的一组二进制位。'],
    ['os','bus,buses','总线'],['os','flag,flags','标志位'],['os','kernel','内核'],
    ['math','degree,degrees','度','在图论中，顶点的度与连接该顶点的边有关。'],
    ['math','cardinality','基数','集合中元素的个数。'],
    ['math','range','值域'],
    ['math','event,events','事件'],['math','set,sets','集合'],['math','function,functions','函数'],
    ['math','complement','补集'],['math','distribution,distributions','分布'],
    ['math','degrees of freedom','自由度'],['math','power set','幂集'],
    ['math','finite set,finite sets','有限集'],['math','empty set','空集'],
    ['math','graph theory','图论'],['math','connected graph,connected graphs','连通图'],
    ['general','key idea,key ideas','核心思想'],['general','key point,key points','要点'],
    ['general','domain name,domain names','域名'],['general','public domain','公有领域'],
    ['general','field of study,field of research','研究领域'],['general','page number,page numbers','页码'],
    ['general','word processor,word processors','文字处理软件'],
    ['java','thread,threads','线程'],['java','local variable,local variables','局部变量'],
    ['java','return value,return values','返回值'],['java','linked list,linked lists','链表'],
    ['java','binary search','二分查找'],['java','data structure,data structures','数据结构'],
    ['os','instruction set,instruction sets','指令集'],['os','memory address,memory addresses','内存地址'],
    ['db','domain constraint,domain constraints','域约束'],['db','check constraint,check constraints','检查约束'],
    ['math','domain of a function,domain of the function','函数的定义域'],
    ['math','codomain,codomains','陪域','函数声明中指定的目标集合，可能包含函数取不到的值。'],
    ['math','equivalence relation,equivalence relations','等价关系'],
    ['general','table of contents','目录'],['general','for example','例如']
  ];
  const normal=s=>s.toLowerCase().replace(/’/g,"'").replace(/[‑‐]/g,'-');
  for(const [tag,forms,zh,note] of g.StudyTerms.concat(extras)) {
    for(const form of forms.split(',')) {
      const key=normal(form.trim());
      if(!entries.has(key))entries.set(key,[]);
      entries.get(key).push({tag,zh,note:note||notes[zh]||''});
      maxSpan=Math.max(maxSpan,key.split(' ').length);
    }
  }
  // A product label must have the same spelling in text and on the hover card.
  // Do not let a generic dictionary or single-word translator interpret its name.
  const dbNames=new Map();
  for(const [forms,zh,note=''] of [
    ['Transact-SQL,T-SQL','SQL Server 使用的 SQL 扩展','常缩写为 T-SQL，可用 IF 和 WHILE 控制执行流程。'],
    ['PL/SQL','Oracle 的过程式 SQL 扩展','可以在 SQL 操作之外编写条件判断和循环。'],
    ['MySQL,MariaDB,DB2,SQLite,PostgreSQL,Postgres,Oracle,Oracle DB,Ingres,SQL Server,Microsoft SQL Server,MS Access,Microsoft Access','关系型数据库管理系统'],
    ['MongoDB,Redis','数据库系统'],
    ['MySQL Workbench,phpMyAdmin,DBeaver,SQL Developer,SQL*Plus','数据库工具'],
    ['sys','系统模式']
  ]){
    for(const name of forms.split(','))dbNames.set(normal(name),{zh,note});
  }
  // The slash and asterisk are meaningful only inside known names. Keep
  // the two token ranges so WPS can still position each end of the phrase.
  const dbName=key=>dbNames.get(/[/*]/.test(key)?key.replace(/\s*([/*])\s*/g,'$1'):key);
  const dbSyntax=new Map([
    ['USE','选择当前数据库'],['SET','设置值'],['EXISTS','存在性判断'],
    ['YYYY-MM-DD','年、月、日'],['KB','千字节']
  ]);
  // Context stays in the pane. Never join adjacent pages into the translated
  // text. A lecture about several subjects can still switch at a sentence.
  const topics={
    db:/\b(?:mysql|nosql|postgres(?:ql)?|mariadb|sqlite|db2|phpmyadmin|dbeaver|mongodb|relational algebra|er diagram|inner join|select\s+.+?\s+from|create table|entity integrity|referential integrity|sql statements?|join conditions?)\b/ig,
    os:/\b(?:page table|assembly language|arithmetic logic unit|machine code|instruction set|program counter|address bus|cache miss|physical memory|process scheduling|context switch|interrupts?)\b/ig,
    java:/\b(?:arraylist|public static|instance variables?|abstract class|static method|object[- ]oriented|exception handling|array index|garbage collection|data structures?|binary search)\b/ig,
    math:/\b(?:set theory|probability|graph theory|hypothesis testing|set of vertices|equivalence class|ordered pair|power set|injective|bijection|cartesian product|degrees of freedom|mathematical logic|discrete mathematics)\b/ig
  };
  function signals(text){
    text=String(text||'').replace(/_/g,' ').replace(/\b(soe|ads|csi)[ -]?(\d{3})(?=[a-z]?\b)/ig,'$1$2 ');
    text=text.replace(/\bregister(?= for\b)/ig,'enrol');
    const scores={};
    for(const key of Object.keys(hints)) {
      const hits=[...new Set([...(text.match(hints[key])||[]),...(text.match(topics[key])||[])].map(normal))];
      scores[key]=hits.reduce((s,hit)=>s+(/^(?:soe|ads|csi)\d/i.test(hit)?6:hit.includes(' ')?3:2),0);
    }
    return scores;
  }
  function strongest(scores,fallback='general'){
    let chosen=fallback,score=0;
    for(const [tag,value] of Object.entries(scores)){
      if(value>score || (value>0 && value===score && tag===fallback)){score=value;chosen=tag}
    }
    return chosen;
  }
  function course(text,fallback='general'){return strongest(signals(text),fallback)}
  function subject(blocks,name,manual,near={}){
    if(manual && manual!=='auto'&&labels[manual])return {tag:manual,reason:'manual selection'};
    const page=signals(blocks.join(' ')),file=signals(name);
    const before=signals(near.before),after=signals(near.after);
    const scores={};
    for(const key of Object.keys(page)){
      const evidence=[Math.min(14,page[key]*3),Math.min(7,file[key]),Math.min(4,before[key]),Math.min(4,after[key])];
      scores[key]=evidence.reduce((s,x)=>s+x,0);
    }
    const tag=strongest(scores,course(name));
    // If unrelated topics flank an otherwise anonymous page, don't guess.
    if(tag==='general'||(!file[tag]&&!page[tag]&&Object.values(scores).filter(v=>v===scores[tag]).length>1))
      return {tag:'general',reason:'general language'};
    const why=[page[tag]?'this page':'',file[tag]?'file name':'',before[tag]&&after[tag]?'adjacent pages':before[tag]?'previous page':after[tag]?'next page':''].filter(Boolean);
    return {tag,reason:why.join(', ')};
  }
  function ordinary(text){
    // Do not force course vocabulary onto an unrelated example or instruction.
    return /\b(?:table tennis|dining table|set the table|tables? (?:in|at) (?:the )?(?:kitchen|restaurant)|key (?:ideas?|issues?|points?|questions?|takeaways?)|keys? to (?:success|the (?:door|car))|register for|class (?:begins|starts|ends|attendance)|attend (?:a |the )?class|field of (?:study|research)|[a-z]+ degree in|on page \d+|turn to page|table of contents)\b/i.test(text);
  }
  function known(key,tag,sentence){
    if(tag==='java'&&/^(?:override|overrides)$/.test(key)&&/\boverrides?\s+(?:a |the |an |this )?(?:method|function)\b/i.test(sentence))
      return {tag:'java',zh:'重写',note:'子类在保留方法签名的情况下，给出自己的实现。'};
    if(tag==='db'&&key==='where'&&/\bWHERE\b/.test(sentence))return {tag:'db',zh:'筛选条件'};
    if(tag==='db'&&key==='check'&&!/\bCHECK\b/.test(sentence))return {tag:'general',zh:'检查、核对'};
    if((key==='true'||key==='false')&&/\b(statements?|assertions?|propositions?|following|necessarily)\b/i.test(sentence))
      return {tag:'exam',zh:key==='true'?'正确的、成立的':'错误的、不成立的',note:'这里在判断陈述是否成立。'};
    if(key==='process'&&/\b(?:to|will|must|can)\s+process\b/i.test(sentence))return {tag:'general',zh:'处理'};
    if(key==='mean'&&/\b(?:does|do|did|could|you|they|we)\b.*?\bmean\b/i.test(sentence))return {tag:'general',zh:'意思是、意味着'};
    if(key==='register'&&/\bregister for\b/i.test(sentence))return {tag:'general',zh:'报名、登记'};
    if(key==='domain'&&/\b(?:domain names?|internet domain|public domain|domain controllers?)\b/i.test(sentence))
      return {tag:'general',zh:/public domain/i.test(sentence)?'领域':'域'};
    if(key==='range'&&/\b(?:price|age|wide|supported) range\b|\brange of (?:types|options|values)\b/i.test(sentence))
      return {tag:'general',zh:'范围'};
    if(key==='key'&&/\bkey (?:issue|question|idea|point|takeaway)/i.test(sentence))return {tag:'general',zh:'关键的'};
    if(key==='table'&&/\b(?:dining table|set the table|table (?:in|at) (?:the )?(?:kitchen|restaurant))\b/i.test(sentence))return {tag:'general',zh:'桌子'};
    const list=entries.get(key)||[];
    return list.find(v=>v.tag===tag)||list.find(v=>v.tag==='exam'||v.tag==='general')||
           (list.length===1&&key.includes(' ')?list[0]:null);
  }
  function tokens(text){
    const words=[], re=/[A-Za-z]+[A-Za-z0-9]*(?:['’_‑-][a-zA-Z0-9]+)*/g;
    let m;
    while((m=re.exec(text)))words.push({text:m[0],start:m.index,end:re.lastIndex,key:normal(m[0])});
    return words;
  }
  function lookup(sentence,i,single=false){
    const {text,words,tag}=sentence;
    if(!words[i])return null;
    if(i===0 && sentence.inference){
      const info=sentence.inference;
      return {term:words[0].text,first:0,end:1,source:text,tag,zh:info.zh,note:info.note,inferred:true};
    }
    for(let length=single?1:Math.min(maxSpan,words.length);length>=1;length--) {
      const first=Math.max(0,i-length+1),last=Math.min(i,words.length-length);
      for(let j=first;j<=last;j++){
        const end=j+length;
        const term=text.slice(words[j].start,words[end-1].end);
        const k=normal(term).replace(/\s+/g,' ');
        const named=tag==='db'&&dbName(k);
        if(named)return {term,first:j,end,source:text,tag,...named,proper:true};
        if(tag==='db'&&dbSyntax.has(term))return {term,first:j,end,source:text,tag,zh:dbSyntax.get(term),note:''};
        if(length>1 && !/^[a-z0-9' -]+$/i.test(k))continue;
        const match=known(k,tag,text);
        if(match)return Object.assign({term,first:j,end,source:text},match);
      }
    }
    if(tag==='db'&&/^(?:val|col|column|time)\d+$/i.test(words[i].text)){
      const label=/^col/i.test(words[i].text)?'列名':/^val/i.test(words[i].text)?'值':'时间';
      return {term:words[i].text,first:i,end:i+1,source:text,tag,zh:label+'占位符',note:'数字表示示例中的编号。'};
    }
    if((tag==='db'||tag==='java')&&(words[i].key.includes('_')||
        (sqlCode(text)&&/^[a-z]+[A-Z][A-Za-z0-9]*$/.test(words[i].text)))){
      return {term:words[i].text,first:i,end:i+1,source:text,tag:'general',zh:'代码标识符',note:'请保留原文的拼写、大小写和下划线。'};
    }
    return {term:words[i].text,first:i,end:i+1,source:text,tag,zh:'',note:'',machine:true};
  }
  function glossary(sentences){
    const seen=new Set(),out=[];
    sentences.forEach((s,n)=>{
      for(let i=0;i<s.words.length;){
        const q=lookup(s,i);
        const key=normal(q.term)+'|'+q.zh;
        if(q.zh && q.tag!=='general' && !q.inferred && !seen.has(key)) {
          seen.add(key);
          out.push(Object.assign(q,{index:n,word:i}));
        }
        i=q.end;
      }
    });
    return out;
  }
  function split(text){
    const chunks=[];
    for(let paragraph of text.split(/[\r\n\v\f\u2028\u2029]+/)){
      // Spaces inside SQL string literals are data, including trailing spaces.
      paragraph=paragraph.replace(/^[•●▪◦➢]\s*/,'')
        .replace(/(?<!\w)'(?:''|\\'|[^'])*'(?!\w)|\s+/g,s=>s[0]==="'"?s:' ').trim();
      if(!/[a-zA-Z]/.test(paragraph))continue;
      let start=0;
      function add(end){
        let unit=paragraph.slice(start,end).trim();
        if(!unit)return;
        while(unit.length>520){
          let at=unit.lastIndexOf(' ',520);
          if(at<180) at=520;
          chunks.push(unit.slice(0,at));
          unit=unit.slice(at).trim();
        }
        if(unit && /[a-zA-Z]/.test(unit))chunks.push(unit);
      }
      for(let i=0;i<paragraph.length-1;i++){
        if(!/[?!\.]/.test(paragraph[i])||paragraph[i+1]!==' ')continue;
        if(/(?:\b(?:e\.g|i\.e|etc|Dr|Prof|Fig|Mr|Mrs|Ms|vs|No)|\b[A-Z])\.$/i.test(paragraph.slice(start,i+1)))continue;
        add(i+1); start=i+1;
      }
      add(paragraph.length);
    }
    return chunks;
  }
  // Only infer a clipped initial when an unambiguous subject term appears intact
  // elsewhere on this page. Keep the source text and show the inference to readers.
  function clippedInitial(row,pageWords){
    const first=row.words[0];
    if(!first || first.start || first.text.length<6 || first.text!==first.key ||
       known(first.key,row.tag,row.text)||!/^ (?:should|can|must|may|shall|are|is|will|cannot|have|has)\b/i.test(row.text.slice(first.end)))return;
    const allowed=/^(?:statements?|columns?|databases?|schemas?|constraints?|attributes?|transactions?|parameters?|variables?|constructors?|methods?|processes|distributions?)$/;
    const options=[];
    for(const term of pageWords){
      if(!allowed.test(term)||term.slice(1)!==first.key)continue;
      const entry=known(term,row.tag,row.text);
      if(entry&&entry.tag===row.tag)options.push({term,zh:entry.zh});
    }
    if(options.length!==1)return;
    const {term,zh}=options[0];
    return {zh,text:term[0].toUpperCase()+term.slice(1)+row.text.slice(first.end),
            note:'A first letter may be missing. Interpreted as '+term+'.'};
  }
  function sentences(blocks,hint,manual,tableCells=[],near={}){
    const domain=subject(blocks,hint,manual,near);
    const fixed=manual&&manual!=='auto'&&labels[manual];
    const rows=[];
    for (const [index,b] of blocks.entries()) {
      const fallback=course(b,domain.tag);
      const add=(text,cells)=>{
        const tag=fixed?manual:ordinary(text)&&course(text)==='general'?'general':course(text,fallback);
        const words=tokens(text);
        if(words.length)rows.push({text,tag,words,cells,block:index,reason:tag===domain.tag?domain.reason:'this sentence'});
      };
      // Only a real WPS table is split into cells. Pipes in prose or code are text.
      const cells=tableCells[index]?.map(c=>c.replace(/\s+/g,' ').trim()).filter(Boolean);
      if(g.StudyLensComponent==='pdf'&&sqlCode(b))add(b);
      else if(cells?.length>1){
        const joined=cells.join(' | ');
        if(joined.length<=520)add(joined,cells);
        else for(const cell of cells)for(const text of split(cell))add(text);
      }else for(const text of split(b))add(text);
    }
    // A short record may have a missing final field. Only treat a lone
    // number + name as a record while reading an actual ID/name table.
    let inRecords=false;
    for(const row of rows){
      if(row.tag==='db'&&/^id\s+name(?:\s+(?:salary|age|tel|mobile))*$/i.test(row.text))inRecords=true;
      else if(inRecords&&/^\d+\s+[A-Za-z][\w'-]*(?:\s+(?:NULL|[-+]?\d+(?:[.,]\d+)*))*$/.test(row.text))row.verbatim=true;
      else inRecords=false;
    }
    if(g.StudyLensComponent){
      const pageWords=new Set(rows.flatMap(row=>row.words.map(w=>w.key)));
      for(const row of rows)if(!row.cells)row.inference=clippedInitial(row,pageWords);
    }
    Object.defineProperty(rows,'subject',{value:domain});
    return rows;
  }
  function atCaret(rows,caret){
    const body=String(caret.all||'');
    const text=body.replace(/\s+/g,' ').trim();
    const at=body.slice(0,caret.start).replace(/\s+/g,' ').trimStart().length;
    if(!text)return null;
    for(const [n,s] of rows.entries()){
      let start=-1;
      // A frame may contain several sentences, including identical sentences.
      while((start=text.indexOf(s.text,start+1))>=0){
        const cursor=at-start;
        if(cursor<0)break;
        if(cursor>s.text.length)continue;
        const i=s.words.findIndex(w=>w.start<=cursor&&cursor<=w.end);
        if(i>=0)return {n,i};
      }
      // Inside an editable table WPS can return just the active cell's text.
      let offset=0;
      for(const cell of s.cells||[]){
        if(cell===text){
          const i=s.words.findIndex(w=>w.start<=offset+at&&offset+at<=w.end);
          if(i>=0)return {n,i};
        }
        offset+=cell.length+3;
      }
    }
    return null;
  }
  function sqlCode(source){
    // Keep statements, literals, column declarations and common continuation lines
    // intact. Do not classify ordinary prose like "Select the best answer" as code.
    return /^(?:(?:CREATE|ALTER|DROP)\s+(?:TABLE|SCHEMA|DATABASE|VIEW|INDEX|PROCEDURE|TRIGGER)\s+\S|UPDATE\s+\S+\s+SET\b|SELECT\s+.*;|USE\s+[\x60"[\]\w.]+;|--\s)/i.test(source)||
           /^(?:DELETE\s+FROM|INSERT\s+INTO)\s+(?:\x60[^\x60]+\x60|"[^"]+"|\[[^\]]+\]|[\w.-]+)(?=\s*(?:;?$|\(|\[?(?:WHERE|VALUES|SELECT|SET|ORDER|LIMIT|USING|AS)\b))/i.test(source)||
           /^(?:SELECT|select)\s+(?:DISTINCT\s+)?[\w*.,\x60()\[\]]+(?:\s*,\s*[\w*.,\x60()\[\]]+)*\s+(?:FROM|from)\s+\S/.test(source)||
           /^(?:VALUES\s*\(|(?:WHERE|FROM|JOIN|GROUP BY|ORDER BY|HAVING|SET)\s+.*[;=]|(?:UNIQUE|PRIMARY KEY|FOREIGN KEY|CONSTRAINT)\s*\()/i.test(source)||
           /^(?:\x60[^\x60]+\x60|"[^"]+"|\[[^\]]+\]|[\w.]+)\s+(?:INT(?:EGER)?|BIGINT|SMALLINT|(?:VAR)?CHAR|TEXT|BOOLEAN|DECIMAL|TIMESTAMP|DATETIME|DATE|FLOAT|REAL)\b(?:\s*\(\d+(?:,\s*\d+)?\))?(?:\s+(?:PRIMARY KEY|NOT NULL|NULL|UNIQUE|DEFAULT|UNSIGNED|AUTO_INCREMENT|REFERENCES|CHECK|COMMENT|COLLATE)\b.*)?[,;]?$/i.test(source)||
           /^(?:'[^'\n]*(?:(?:''|\\')[^'\n]*)*'|\x60[^\x60]+\x60|[\w]+_[\w_]+|\([^)]*\)(?:,\s*\([^)]*\))*[,;]?)$/.test(source);
  }
  // Do not ask a sentence model to guess the meaning of product names,
  // fragments of SQL syntax, or a list of keywords on a slide.
  const sqlKeyword=/^(?:SELECT|INSERT|UPDATE|DELETE|INSERT INTO|ALTER TABLE|DROP TABLE|CREATE TABLE|CREATE DATABASE|CREATE SCHEMA|WHERE|JOIN|GROUP BY|ORDER BY|PRIMARY KEY|FOREIGN KEY|NOT NULL|NULL|UNIQUE|DEFAULT|CHECK|AUTO_INCREMENT)$/i;
  function databaseLiteral(source,key){
    const bare=source.replace(/[.…]+$/,'').trim(),parts=bare.split(/\s*,\s*|\s+(?:and|or)\s+/i).filter(Boolean);
    if(parts.length&&parts.every(x=>dbName(normal(x))))return source;
    const title=bare.match(/^(?:the )?(?:general )?syntax (?:of|for)\s+["“'\x60]?([a-z _]+)["”'\x60]?:?$/i);
    if(title&&sqlKeyword.test(title[1]))return title[1].toUpperCase()+' 的语法';
    if(parts.length>1&&parts.every(x=>sqlKeyword.test(x))){
      return bare.split(/(\s*,\s*|\s+(?:and|or)\s+)/i).map(word=>{
        if(word.includes(','))return '、';
        if(/^\s+and\s+$/i.test(word))return '和';
        if(/^\s+or\s+$/i.test(word))return '或';
        const term=known(normal(word),'db',source);
        return term?word.toUpperCase()+'（'+term.zh+'）':word;
      }).join('');
    }
    const option=source.match(/^([A-Z_]+(?: [a-zA-Z]+){0,3})\s*[:：]$/);
    if(option){
      const entry=known(normal(option[1]),'db',source);
      if(entry&&entry.tag==='db')return option[1]+'（'+entry.zh+'）';
    }
    const example=source.match(/^(?:Example|E\.g\.)\s*[:：]\s*(.+)$/i);
    if(example&&sqlCode(example[1]))return '示例　'+example[1];
    if(/^col(?:umn)?[-_]name\s+data\s*type\s+\[[\w-]+\]$/i.test(source))return source;
    if(/^default value for (?:this|the|a) column if not specified by (?:the |a )?user$/.test(key))
      return '用户未指定值时，该列使用的默认值。';
    if(/^sign\s+exponent\s+mantissa$/.test(key))return '符号位 ｜ 指数 ｜ 尾数';
    const padding=source.match(/^(?:e\.g\.\s*|for example,?\s*)?if you store ('(?:[^']|'')*') (?:in|to|into) ((?:var)?char\(\d+\)),? it will (?:actually )?be ('(?:[^']|'')*')(?: (?:inside|in) (?:the )?memory)?\.?$/i);
    if(padding)return '将 '+padding[1]+' 存入 '+padding[2]+' 时，实际存储的是 '+padding[3]+'。';
    const note=key.match(/^(?:please )?(?:see|check|refer to|consult) (?:the )?(?:official )?(documentation|manual) for (?:more )?details:?$/);
    if(note)return '详情请参阅'+(key.includes('official')?'官方':'')+(note[1]==='manual'?'手册':'文档')+'。';
    if(/^(?:Tuple \d+\s*){1,8}$/i.test(bare))return bare.replace(/Tuple/ig,'元组');
    const noun=key.match(/^(keys?|tables?|fields?|columns?|rows?|values?|data types?|constraints?|indexes|queries|views|relationships?) in (?:a |the )?([a-z ]+)$/);
    if(noun){
      const subject=known(noun[1],'db',source),object=known(noun[2],'db',source);
      if(subject?.tag==='db'&&object?.tag==='db')return (noun[2]==='sql'?'SQL ':object.zh)+'中的'+subject.zh;
    }
    const type=key.match(/^(?:numeric|numerical) data types?\s*\((integers?|fixed[- ]point|float|floating[- ]point|decimal)\)$/);
    if(type)return '数值数据类型（'+(/integer/.test(type[1])?'整数':/float/.test(type[1])?'浮点数':'定点数')+'）';
    const unit=source.match(/^use[s]?\s+(\d+)\s+(bits?|bytes?) of memory\.?$/i);
    if(unit)return '占用 '+unit[1]+' '+known(normal(unit[2]),'db',source).zh+'内存';
    const range=source.match(/^the range of (\w+) is ([+-]?[\d,.]+) to ([+-]?[\d,]+(?:\.\d+)?)\.?$/i);
    if(range)return range[1]+' 的取值范围为 '+range[2]+' 至 '+range[3]+'。';
    if(/^(contents?|things?|items?) between \[\] (?:are|is) optional$/.test(key))return '方括号 [] 中的内容可省略。';
    const sqlType=source.match(/^(?:a |an )?(variable-length string|fixed-length string|fixed[- ]point number|floating[- ]point number)\.?$/i);
    if(sqlType)return known(normal(sqlType[1]),'db',source).zh;
    return '';
  }
  function literal(source,tag){
    const key=normal(source.trim()).replace(/[.?!]$/,'');
    if(sqlCode(source))return source;
    const register=key.match(/^(?:please )?register for (?:the |an? )?(exam|examination|course|class|test|quiz|workshop|module)$/);
    if(register)return '报名参加'+({course:'课程',module:'课程',class:'课程',workshop:'研讨会',quiz:'测验',test:'测验'}[register[1]]||'考试')+'。';
    if(/^[A-Z][A-Z0-9.-]{2,20}\s+\/\s+[A-Z][A-Z0-9 -]{1,36}(?:\s+\d+\s*\/\s*\d+)?$/.test(source))return source;
    // Short headings and exercises often have no grammatical context of
    // their own. Resolve the noun with the same course as its word card.
    const ask=key.match(/^(what is|define|find|calculate|compute|determine|describe|explain|identify) (?:the |an? )?([a-z -]+)$/);
    if(ask){
      const q=known(ask[2],tag,source);
      if(q&&q.tag===tag&&tag!=='general'&&tag!=='exam'&&/^[一-鿿A-Za-z ]{1,18}$/.test(q.zh)){
        if(ask[1]==='define')return '给出'+q.zh+'的定义。';
        const verbs={find:'求',calculate:'计算',compute:'计算',determine:'确定',describe:'描述',explain:'解释',identify:'指出'};
        return ask[1]==='what is'?'什么是'+q.zh+'？':verbs[ask[1]]+q.zh+'。';
      }
    }
    if(tag==='db'){
      const phrase=databaseLiteral(source,key);
      if(phrase)return phrase;
      // Preserve record values exactly. Translating a whole record as prose
      // can invent units, round an amount or change a phone number.
      if(/^\d+\s+[A-Za-z][\w'-]*(?:\s+(?:NULL|[-+]?\d+(?:[.,]\d+)*)){1,12}$/.test(source))return source;
      const header=key.split(/\s+/);
      const fields={id:'编号',name:'姓名',salary:'工资',age:'年龄',tel:'电话',mobile:'手机号码'};
      if(header.length>=2&&header[0]==='id'&&header.every(k=>Object.prototype.hasOwnProperty.call(fields,k)))return header.map(k=>fields[k]).join(' ｜ ');
      if(/^[A-Z]$/.test(source))return source;
      const command=source.match(/^(INSERT|UPDATE|DELETE|SELECT)\s*[:：]\s*Example$/i);
      if(command)return known(normal(command[1]),tag,source).zh+'示例（'+command[1].toUpperCase()+'）';
      const type=source.match(/^(SMALLINT|INT|INTEGER|BIGINT|DECIMAL|NUMERIC|CHAR|VARCHAR|DATETIME|TIMESTAMP|FLOAT)(?:\([^)]*\)|\[[^()]*\]|\[\([^)]*\)\])?(?: or (?:INTEGER|NUMERIC)(?:\[\([^)]*\)\])?)?$/);
      if(type)return source+' · '+known(normal(type[1]),tag,source).zh;
      const range=source.match(/^(?:the\s+)?(?:supported\s+)?range\s*(?:is|:)\s*['‘’"]?([-+]?\d+(?:[.:-]\d+)*(?: \d+(?:[.:]\d+)*)?)['‘’"]?\s+to\s+['‘’"]?([-+]?\d+(?:[.:-]\d+)*(?: \d+(?:[.:]\d+)*)?)['‘’"]?\.?$/i);
      if(range)return (/supported/i.test(source)?'支持范围':'范围')+'为 '+range[1]+' 至 '+range[2]+'。';
      const format=source.match(/^(?:([A-Za-z]+) displays (\w+) values in|Display format in ([A-Za-z]+):)\s*['‘’"]([YMDhms.:[\]\s-]+(?:\[\.fraction\])?)['‘’"](?: format)?\.?$/i);
      if(format)return (format[1]?format[1]+' 中 '+format[2]+' 值':format[3]+' 中')+'的显示格式为 '+format[4]+'。';
    }
    const part=key.match(/^([a-z]{2,7}\d{0,4}\s+)?part\s+(\d+)(?:\s+(\d+))?$/);
    if(part)return (part[1]||'').toUpperCase()+'第 '+part[2]+' 部分'+(part[3]?' · 第 '+part[3]+' 页':'');
    const quiz=key.match(/^(in[- ]class (?:test|quiz)|quiz)(?:\s*(?:no\.?\s*)?(\d+))?(?:\s+for\s+([a-z]{2,5}\d{3,4}[a-z]?))?$/);
    if(quiz)return (quiz[3]?quiz[3].toUpperCase()+' ':'')+(quiz[2]?'第 '+quiz[2]+' 次':'')+(quiz[1]==='quiz'?'小测验':'随堂测验');
    const section=key.match(/^(?:the )?(first|last) (\d+) (?:minutes?|mins?)$/);
    if(section)return (section[1]==='first'?'前':'最后')+' '+section[2]+' 分钟';
    const after=key.match(/^(\d+) (?:minutes?|mins?) after (?:the )?start(?: time)?$/);
    if(after)return '开始 '+after[1]+' 分钟后';
    if(!/[a-z]/.test(key)||/^[a-z]{2,5}\d{3,4}[a-z]?$/.test(key))return source;
    const entry=known(key,tag,source);
    if(entry && entry.tag!=='general')return entry.zh;
    if(/^(?:(?:public|private|protected) (?:static |class |interface |final |void |\w+ \w+\s*[({;=])|#include|int \w+[\s(;=]|import [a-z]+\.\w+|[A-Za-z_]\w*\(.*\);?$)/i.test(source)||
       /^https?:\/\/\S+$/i.test(source)) return source;
    return '';
  }
  function polish(source,raw,tag){
    let zh=String(raw||'').trim().replace(/([一-鿿])\s+(?=[一-鿿])/g,'$1')
      .replace(/([一-鿿])[,:?!;](?=\s|$|[一-鿿])/g,(s,h)=>h+'，：？！；'[',:?!;'.indexOf(s[1])])
      .replace(/([一-鿿])\.$/,'$1。').replace(/([，。！？]) +/g,'$1');
    const fix=(src,wrong,correct)=>{if(src.test(source))zh=zh.replace(wrong,correct)};
    fix(/\bforeign keys?\b/i,/(?:外国|外来|外部|外籍)的?(?:密钥|键|关键字|钥匙)/g,'外键');
    fix(/\bprimary keys?\b/i,/(?:主要|首要|主|第一|初级)的?(?:密钥|键|关键字|关键|钥匙)/g,'主键');
    if(tag==='db'){
      if(/\btransactions?\b/i.test(source)){
        fix(/\bcommitted\b/i,/被执行|被承诺|已承诺/g,'提交');
        fix(/\bcommits?\b/i,/承诺|犯下/g,'提交');
      }
      fix(/\b(?:sql )?keywords?\b/i,/关键词/g,'关键字');
      fix(/\bWHERE clause\b/i,/(?:具体|所在|地点|何地|哪里|WHERE\s*)(?:条款|子句)/gi,'WHERE 子句');
      fix(/\bDEFAULT clause\b/i,/DEFAULT\s*条款/gi,'DEFAULT 子句');
      fix(/\bDEFAULT NULL clause\b/i,/DEFAULT NULL\s*条款/gi,'DEFAULT NULL 子句');
      fix(/\bCREATE TABLE\b/i,/CREATE\s*表(?:说明)?|计算表|[“"]创建表[”"]/gi,'CREATE TABLE');
      fix(/\b(?:implicit|implicitly)\b/i,/隐性|暗示|含蓄/g,'隐式');
      fix(/\b(?:explicit|explicitly)\b/i,/明确的?|显性/g,'显式');
      fix(/\bExtended reading\b/i,/扩展读取/g,'拓展阅读');
      fix(/\bcolumn data type\b/i,/列数据类型/g,'列的数据类型');
      fix(/\bimplicit default values?\b/i,/(?<!隐式)默认值/g,'隐式默认值');
      fix(/\b(?:can(?:not|'t)|must not) be null\b/i,/不能为(?:无效值?|空白|零值)|不能是无效的/g,'不能为 NULL');
      fix(/\b(?:be|is) unique\b/i,/是独有的|是唯一的/g,'唯一');
      fix(/\bvalues?\b/i,/价值/g,'值');
      fix(/\b(?:store|more|less|of) memory\b/i,/记忆(?:力)?/g,'内存');
      fix(/\bdouble precision\b/i,/双倍精度/g,'双精度');
      fix(/\bprecision in bits\b/i,/以位数表示精确度/g,'精度以位为单位表示');
      fix(/\bif,\s*else\b/i,/如果，其他/g,'if、else');
      fix(/\b(?:rights?, permissions?)\b/i,/权限，权限/g,'权利、权限');
      fix(/\btrailing spaces?\b/i,/后导的?空格|后面的空格/g,'尾随空格');
      fix(/\bsingle quotes?\b/i,/单个引号|单个引用/g,'单引号');
      fix(/\bquote character\b/i,/引用字符/g,'引号字符');
      fix(/\buser interface\b/i,/精致的用户界面/g,'复杂的用户界面');
      fix(/\bMariaDB\b/i,/马里亚\s*DB|玛丽亚\s*DB/gi,'MariaDB');
      fix(/\bPostgreSQL\b/i,/邮递\s*SQL/gi,'PostgreSQL');
      fix(/\bMySQL Workbench\b/i,/MySQL\s*工作(?:台|板)/gi,'MySQL Workbench');
      fix(/\bOracle\b/i,/甲骨文语?/g,'Oracle');
      fix(/\bSQL Server\b/i,/SQL\s*服务器/gi,'SQL Server');
      fix(/\bMS Access\b/i,/MS\s*访问/gi,'MS Access');
      fix(/\b(?:lookup|looked up)\b/i,/向上查找/g,'查询');
      fix(/\b(?:not always informative)\b/i,/不总是信息化的/g,'不一定能清楚地说明问题');
      fix(/\b(?:Playing with SQL)\b/i,/玩\s*SQL\s*游戏/g,'动手练习 SQL');
      fix(/\bbackticks?\b/i,/背影|反斜线|反勾|反标记/g,'反引号');
      fix(/\bsql\b/i,/SQL\s*关键词/g,'SQL 关键字');
      fix(/\bcase[- ]insensitive\b/i,/对?大小写不敏感/g,'不区分大小写');
      fix(/\bcase[- ]sensitive\b/i,/对?大小写敏感/g,'区分大小写');
      fix(/\btable names?\b/i,/表名称/g,'表名');
      fix(/\bcolumn names?\b/i,/列名称/g,'列名');
      fix(/\bstatements?\b/i,/发言|声明|陈述/g,'语句');
      fix(/\bcomment out\b/i,/评论|发表意见/g,'注释掉');
      fix(/\b(?:this|that) line\b/i,/这条线|那条线/g,'这一行');
      fix(/\bdashes?\b/i,/破折叠|破折号/g,'短横线');
      fix(/\bcollations?\b/i,/整理|校对/g,'排序规则');
      fix(/\bbold courier font\b/i,/BOLD COURIER FONT|博德·库里尔基金/gi,'Courier 粗体');
      fix(/\b(?:written|printed|shown|displayed) in\b/i,/将用\s*(Courier 粗体)\s*撰写/g,'将用 $1显示');
      fix(/\bsame owners?\b/i,/所有人都一样/g,'所有者相同');
      fix(/\bescaped\b/i,/逃脱/g,'转义');
      fix(/\bfor clarity\b/i,/以便清晰/g,'以便看清');
      fix(/\btable names?, column names?\b/i,/表名，列名/g,'表名、列名');
      fix(/\b(?:two|2) dashes followed by a space\b/i,/有?两个短横线，然后一个空格/g,'两个短横线后跟一个空格');
      fix(/\btables?\b/i,/(?:一张|一个)?桌子|表格/g,'表');
      fix(/\bkeys?\b/i,/一把键/g,'一个键');
      fix(/\bfields?\b/i,/田地|田野|领域/g,'字段');
      fix(/\bindexes?\b|\bindex\b|\bindices\b/i,/指数|指标/g,'索引');
      fix(/\bqueries\b|\bquery\b/i,/询问|质询/g,'查询');
      fix(/\bunique keys?\b/i,/(?:唯一|独特)的?(?:密钥|关键字|关键|钥匙|键)/g,'唯一键');
      fix(/\bnull values?\b/i,/无效值|零值/g,'空值');
      fix(/\brows?\b/i,/每(?:一)?排/g,'每行');
      fix(/\bcandidate keys?\b/i,/候选的?(?:密钥|关键字|关键|钥匙)/g,'候选键');
      fix(/\bcomposite keys?\b/i,/(?:复合|组合)的?(?:密钥|关键字|钥匙|键)/g,'组合键');
      fix(/\bnormali[sz]ation\b/i,/标准化|归一化/g,'规范化');
      fix(/\breferenced table\b/i,/参考表|被参照的表/g,'被引用的表');
      // Recover an identifier split by the model only when the exact name
      // appears in the source. Do not invent a missing object name.
      for(const [name] of source.matchAll(/\b[A-Za-z]\w*_\w+\b/g)){
        zh=zh.replace(new RegExp('\\b'+name.split('_').join('\\s*_\\s*')+'\\b','gi'),name);
      }
    }
    fix(/\bfunctional dependenc/i,/功能(?:性)?依赖(?:关系)?/g,'函数依赖');
    fix(/\bcritical sections?\b/i,/(?:重要|关键|临界|危急)的?(?:部分|区段|区域|区|段|章节|截面)/g,'临界区');
    fix(/\bholds? (?:a |the )?lock\b/i,/(?:握持|握着|握有|拿着|拥有|持有|抓住)(?:一把|这把|该)?锁/g,'持有锁');
    fix(/\bmutual exclusion\b/i,/相互排斥|互相排斥/g,'互斥');
    if(tag==='os'){
      fix(/\bpage tables?\b/i,/页面表|网页表/g,'页表');
      fix(/\bcontext switches?\b/i,/上下文开关|环境切换/g,'上下文切换');
      fix(/\b(?:a|the|each) page is in memory\b/i,/页面?(?:为|在)内存(?:里|中)?/g,'页在内存中');
      fix(/\b(?:a|the|each) process\b/i,/一个过程|该过程|每个过程/g,a=>a.replace('过程','进程'));
      fix(/\bthreads?\b/i,/螺纹|线条/g,'线程');
      fix(/\bschedules? processes\b/i,/调度程序|安排流程|调度流程/g,'调度进程');
      fix(/\bregister for\b/i,/寄存器为|寄存器用于/g,'报名参加');
      fix(/\bdeadlock/i,/僵局/g,'死锁');
      fix(/\benforce mutual exclusion\b/i,/执行互斥/g,'实现互斥');
    }
    if(tag==='java'){
      fix(/\boverload/i,/过载|超载|超负荷|过度加载/g,'重载');
      fix(/\boverrid/i,/覆盖|压倒|覆写|超越/g,'重写');
      fix(/\bsuperclass(?:es)?\b/i,/超级类/g,'父类');
      fix(/\bmultiple inheritance\b/i,/多个类的继承|多重遗传/g,'多重继承');
      fix(/\bclasses?\b|\bclass\b/i,/班级/g,'类');
      fix(/\binterfaces?\b/i,/界面/g,'接口');
      fix(/\bimplement(?:s|ing|ed)?\b/i,/执行(?=(?:一个|多个|该|此|这些)?接口)/g,'实现');
      fix(/\bfields?\b/i,/田地|田野|领域|田(?!字)/g,'字段');
      fix(/\bfields?\b/i,/二字段/g,'两个字段');
      fix(/\b(?:indexes|index|indices)\b/i,/指数|索引|指标/g,'下标');
    }
    if(tag==='math') {
      fix(/\bmean\b/i,/平均值/g,'均值');
      fix(/\bsample variance\b/i,/方差样本|抽样方差|样品方差/g,'样本方差');
      fix(/\bpopulation variance\b/i,/人口方差/g,'总体方差');
      fix(/\b(?:graph|vertices|edges?)\b/i,/边缘/g,'边');
      if(/\brelation\b/i.test(source))fix(/\binverse\b/i,/反面|反向关系|反关系/g,'逆关系');
      fix(/\bhypothesis\b/i,/否决/g,'拒绝');
      fix(/\bmean\b(?!\s+(?:by|that|to))(?!.+\bmeaning\b)/i,/刻薄的?|卑鄙的?|吝啬的?/g,'均值');
      fix(/\bsample mean\b/i,/样本平均值|样品平均值/g,'样本均值');
      fix(/\bpopulation mean\b/i,/(?:人口|总体)(?:平均值|均值)/g,'总体均值');
      fix(/\bunbiased estimators?\b/i,/无偏(?:见|差)?的?估计(?:值|器|量)?/g,'无偏估计量');
      fix(/\bnormal distribution\b/i,/正常的?分布/g,'正态分布');
      fix(/\bhas a normal distribution\b/i,/有(?:一个)?正态分布/g,'服从正态分布');
      fix(/^suppose\b/i,/^如果/,'假设');
      fix(/^find\b/i,/^寻找/,'求');
      fix(/\btest statistics?\b/i,/(?:测试|检验)统计(?:数据|数字|量)?/g,'检验统计量');
      fix(/\bstandard deviation\b/i,/标准偏差/g,'标准差');
      fix(/\bnull hypothes/i,/(?:零|无效|空白|空)假设/g,'原假设');
    }
    if((tag==='db'||tag==='math') && /\bdomains?\b/i.test(source) &&
       !/\b(?:domain names?|internet domains?|public domain|domain controllers?|domain[- ]specific|domain constraints?)\b/i.test(source)){
      const value=tag==='math'?'定义域':'值域';
      zh=zh.replace(/域名|领域|(?<!值|义|区|范|领|地|网|流|海|空)域(?!名)/g,value)
        .replace(/(定义域|值域)有限度/g,'$1是有限的').replace('查找函数定义域','求函数的定义域');
    }
    fix(/\bexam(?:ination)? (?:room|hall)\b/i,/考试(?:室|大厅|房间)/g,'考场');
    fix(/\bsubmit (?:the |your )?answers?\b/i,/提出(?=(?:你的|您的)?答案)/g,'提交');
    fix(/\b\d+[- ]min(?:ute)?s? exam(?:ination)?\b/i,/(\d+)分(?:钟)?的考试/g,'$1 分钟的考试');
    fix(/^this is an? \d+[- ]min(?:ute)?s? exam(?:ination)?\.?$/i,/^这是\s*(\d+) 分钟的考试/,'考试时长为 $1 分钟');
    fix(/\b\d+ marks?\b/i,/(\d+)马克/g,'$1 分');
    fix(/^time\s*:/i,/^时间\s*:\s*/,'时间：');
    fix(/^time\s*:/i,/(\d{1,2}:\d{2})\s*-+\s*(\d{1,2}:\d{2})\s*[,，]\s*(\d{4}年\d{1,2}月\d{1,2}日)/,'$3 $1–$2');
    fix(/\bif and only if\b/i,/如果(?:而且|并且)?只有在|如果且只有当/g,'当且仅当');
    fix(/\bcannot be both true and false\b/i,/不能既为真又不为假|不能同时同时为真和假/g,'不能同时为真和假');
    return zh;
  }
  // Retry only when the first translation lost a key technical noun.
  // Restore on an exact one-to-one match. Never guess which missing token went where.
  const protectedNouns=new Set(('主键 外键 唯一键 候选键 组合键 被引用的表 函数依赖 参照完整性 数据冗余 '+
    '临界区 互斥 竞态条件 共享资源 信号量 死锁 缺页异常 虚拟内存 程序计数器 '+
    '方法重载 方法重写 参数列表 抽象类 多重继承 垃圾回收 下标 定义域 值域 字段 页表 寄存器 调度器 上下文切换 外键约束 '+
    '样本均值 总体均值 样本量 无偏估计量 方差 样本方差 总体方差 标准差 置信区间 原假设 检验统计量 正态分布 随机变量 期望值').split(' '));
  function repairPlan(row,zh){
    if(!zh || /\bX\s*\d+\b/i.test(row.text))return null;
    const replacements=[];
    let end=0,masked='',missing=false;
    if(row.tag==='db'&&inlineSql(row.text).some(id=>!zh.includes(id))){
      const masked=row.text.replace(sqlNames,(id)=>{
        const key='X'+(1+replacements.length);
        replacements.push({key,zh:id});return key;
      });
      if(replacements.length<=6)return {masked,replacements};
    }
    for(let i=0;i<row.words.length;){
      const q=lookup(row,i);
      if(q.tag===row.tag && protectedNouns.has(q.zh) && !/^(?:overloading|overriding|overload|override)$/i.test(q.term)){
        if(!zh.includes(q.zh))missing=true;
        const key='X'+(1+replacements.length);
        masked+=row.text.slice(end,row.words[i].start)+key;
        end=row.words[q.end-1].end;
        replacements.push({key,zh:q.zh});
      }
      i=q.end;
    }
    if(!missing||!replacements.length||replacements.length>6)return null;
    return {masked:masked+row.text.slice(end),replacements};
  }
  function restore(row,plan,translated,original){
    let out=String(translated||'');
    if(/X\s*\d+\s*(?:型|号|系列|机车|列车)|机车|列车|缩写/.test(out))return original;
    const keys=out.match(/\bX\d+\b/g)||[];
    if(keys.length!==plan.replacements.length)return original;
    for(const entry of plan.replacements){
      if(keys.filter(k=>k===entry.key).length!==1)return original;
      out=out.replace(new RegExp('\\b'+entry.key+'\\b'),entry.zh);
    }
    if(/\bX\s*\d+/i.test(out))return original;
    out=polish(row.text,out,row.tag);
    const digits=s=>(s.match(/\d+(?:\.\d+)?/g)||[]).sort().join(',');
    if(!out||warning(row.text,out)||digits(out)!==digits(row.text))return original;
    return out;
  }
  async function translateLines(rows,run,valid){
    const raw=await run(rows.map(r=>r.text),rows.map(r=>r.tag));
    const results=rows.map((r,i)=>polish(r.text,raw[i],r.tag));
    if(!valid())return results;
    const candidates=[];
    rows.forEach((r,i)=>{const plan=repairPlan(r,results[i]);if(plan)candidates.push({i,plan})});
    if(!candidates.length)return results;
    try{
      const retry=await run(candidates.map(x=>x.plan.masked),candidates.map(x=>rows[x.i].tag));
      candidates.forEach(({i,plan},j)=>{results[i]=restore(rows[i],plan,retry[j],results[i])});
    }catch(_){/* The first pass is still usable if a retry is unavailable. */}
    return results;
  }
  async function translateRows(rows,run,valid=()=>true){
    const parts=[], pending=[];
    for(const [n,row] of rows.entries()){
      parts[n]=[];
      row.review='';
      if(row.verbatim){parts[n].push(row.text);continue}
      const header=row.cells?.some(s=>/^key time points?$/i.test(s));
      for(const [c,text] of (row.cells||[row.text]).entries()){
        const fixed=header&&/^requests?$/i.test(text)?'要求':literal(text,row.tag);
        parts[n].push(fixed);
        const input=row.inference?.text||text;
        if(!fixed)pending.push({n,c,line:row.cells||row.inference?{text:input,tag:row.tag,words:tokens(input)}:row});
      }
    }
    for(let start=0;start<pending.length&&valid();start+=6){
      const batch=pending.slice(start,start+6);
      const values=await translateLines(batch.map(item=>item.line),run,valid);
      batch.forEach(({n,c,line},i)=>{
        const issue=unreliable(line.text,values[i],line.tag);
        if(issue)rows[n].review=issue+'. Original retained.';
        parts[n][c]=issue?line.text:values[i];
      });
    }
    return parts.map(group=>group.every(Boolean)?group.join(' ｜ '):'');
  }
  const sqlNames=/\b[A-Za-z]\w*_\w+\b|(?<!\w)'(?:''|\\'|[^'])*'(?!\w)/g;
  function inlineSql(text){return text.match(sqlNames)||[]}
  function numbers(text){
    return (text.replace(/(\d),(?=\d{3}\b)/g,'$1').match(/\d+(?:\.\d+)?/g)||[]).sort();
  }
  function unreliable(source,zh,tag){
    if(!zh||source===zh)return '';
    if(/互联网档案馆|存[檔档]日期|维基百科|维基文库|[（(](?:英语|韩语|英文|简体中文|繁体中文)[)）][。.]?$/.test(zh)&&
       !/archive|wikipedia|wikimedia|english|korean|chinese/i.test(source))return 'Unrelated text detected';
    // Numbers expressed as words may legitimately become digits. A date
    // or number with no corresponding input, though, is unsafe to study.
    const src=numbers(source),out=numbers(zh);
    if((out.some(n=>!src.includes(n))||out.length>src.length)&&
        !/\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|first|second|third|hundred|thousand|million)\b/i.test(source))
      return 'Unexpected number detected';
    if(tag==='db'){
      if(inlineSql(source).some(name=>!zh.includes(name)))return 'Changed identifier or string';
    }
    return '';
  }
  function warning(source,zh) {
    if(!zh||zh===source)return '';
    const missed=[[/\bnot necessarily\b/i,/不一定|未必|并非必然|不必然/],[/\bonly if\b/i,/只有|仅当|只在|当且仅当/],
      [/\bunless\b/i,/除非|如果不|若不/],[/\b(?:cannot|not|never|no)\b/i,/不|非|无|未|否|没|切勿|禁止|无法/]];
    if(missed.some(([p,q])=>p.test(source)&&!q.test(zh)))return 'Check the condition or negation against the original.';
    const original=numbers(source);
    if(original.length&&original.join('|')!==numbers(zh).join('|'))return 'Check numbers against the English.';
    const issue=unreliable(source,zh);
    if(issue)return issue;
    return '';
  }
  // Exact glossary spans only. Longer translations claim their characters
  // first; repeating or ambiguous terms keep a sentence-level link.
  function align(row,zh){
    if(!zh||zh===row.text||row.cells||sqlCode(row.text)||!/[一-鿿]/.test(zh))return [];
    const groups=new Map(),pairs=[];
    for(let i=0;i<row.words.length;){
      const q=lookup(row,i);
      const target=q.proper?q.term:q.zh;
      if(target&&!q.inferred&&(q.tag!=='general'||target.length>=2)&&(q.proper||/^[A-Za-z 一-鿿]{1,36}$/.test(target))){
        if(!groups.has(target))groups.set(target,[]);
        groups.get(target).push(q);
      }
      i=Math.max(i+1,q.end);
    }
    for(const [label,terms] of [...groups].sort((a,b)=>b[0].length-a[0].length)){
      if(terms.length!==1)continue;
      const offsets=[];
      for(let start=zh.indexOf(label);start>=0;start=zh.indexOf(label,start+label.length)){
        const stop=start+label.length;
        if(pairs.some(p=>start<p.stop&&stop>p.start))continue;
        if((terms[0].proper&&(/[A-Za-z0-9_]/.test(zh[start-1]||'')||/[A-Za-z0-9_]/.test(zh[stop]||'')))||
           (label==='区分大小写'&&zh[start-1]==='不')||
           (label==='键'&&/[主外按]/.test(zh[start-1]||''))||
           (label==='表'&&(/^[示达明现演格名]/.test(zh.slice(stop))||/[列图]/.test(zh[start-1]||'')))||
           (label==='行'&&/[执运银进]/.test(zh[start-1]||'')))continue;
        offsets.push(start);
      }
      if(offsets.length===1){
        const {first,end}=terms[0],start=offsets[0];
        pairs.push({first,end,start,stop:start+label.length});
      }
    }
    return pairs.sort((a,b)=>a.start-b.start);
  }
  g.Language={labels,normal,course,subject,tokens,lookup,glossary,split,sentences,atCaret,sqlCode,literal,polish,warning,translateRows,align};
})(window);
