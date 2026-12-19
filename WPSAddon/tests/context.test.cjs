'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=f=>fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
function setup(component='pdf',options={}){
  const c=vm.createContext({StudyTerms:read('../Resources/Terms.txt').split(/\r?\n/).filter(x=>x&&!x.startsWith('#')).map(x=>x.split('|')),
    StudyLensComponent:component==='wpp'?undefined:component,...options});
  c.window=c;
  for(const file of ['src/language','src/linkage','src/host',...(component==='wpp'?[]:['hosts/document'])])
    vm.runInContext(read(file+'.js'),c,{filename:file});
  return c;
}
const prompt='The domain is finite.';
const db={before:'Relational databases',after:'SQL keywords'},math={before:'Discrete mathematics',after:'Probability'};
const sample='A foreign key references the primary key of another table.';
test('Two identical English prompts use only their local adjacent pages and keep the original intact',async()=>{
  const {Language:L}=setup(), t=async (near,manual='auto')=>{
    const r=L.sentences([prompt,'What is the domain?'],'Questions.pdf',manual,[],near);
    const out=await L.translateRows(r,async lines=>lines.map(()=>'域名有限度。'));
    assert.equal(r[0].text,prompt);
    return [r[0].tag,L.lookup(r[0],1).zh,...out];
  };
  assert.deepEqual(await t(db),['db','值域','值域是有限的。','什么是值域？']);
  assert.deepEqual(await t(math),['math','定义域','定义域是有限的。','什么是定义域？']);
  assert.deepEqual(await t(db,'math'),await t(math));
  assert.equal((await t(math,'general'))[0],'general');
  assert.equal((await t({before:'SQL',after:'Java'}))[0],'general');
  assert.equal((await t({}))[0],'general');
});
test('Course ID aliases, mixed lectures, verbs and ordinary collocations overrule ambiguous nouns',()=>{
  const {Language:L}=setup();
  for(const [name,tag] of [['ADS 102','math'],['SOE-104','java'],['soe101','db'],['CSI101a','os']])
    assert.equal(L.course(name+'_w2.pdf'),tag);
  const rows=L.sentences(['A thread holds the lock.','A database has tables.','Set the table in the kitchen.'],'CSI101.pdf','auto');
  assert.deepEqual(Array.from(rows,r=>r.tag),['os','db','general']);
  assert.equal(L.lookup(rows[2],2).zh,'桌子');
  const r=L.sentences(['We must process the data.','Register for the exam.'],'CSI101','auto');
  assert.equal(L.lookup(r[0],2).zh,'处理');
  assert.equal(L.lookup(r[1],0).zh,'报名、登记');
  assert.equal(L.polish('The domain name has changed.','域名改变了。','db'),'域名改变了。');
  assert.equal(L.polish('The index starts at zero.','指数从零开始。','java'),'下标从零开始。');
  assert.equal(L.polish('A page table maps virtual addresses.','页面表映射虚拟地址。','os'),'页表映射虚拟地址。');
});
test('Context peeks are bounded, page-local and read-only for PDF, Writer and slides',()=>{
  const full='a'.repeat(2000),access=[];
  const p=setup('pdf').Slides;
  let ctx=p.nearby({slide:{index:2,total:3,doc:{PageText:n=>{access.push(n);return n===0?full+'SQL':'Java'+full}}}});
  assert.deepEqual(access,[0,2]);assert.equal(ctx.before.length,1500);assert.ok(ctx.before.endsWith('SQL'));
  assert.ok(ctx.after.startsWith('Java'));assert.equal(ctx.after.length,1500);
  assert.equal(p.nearby({slide:{index:1,total:2,doc:{PageText:()=>{throw Error('unreadable')}}}}).after,'');
  const ranges=[];
  const w=setup('wps').Slides;
  w.nearby({slide:{index:2,total:3,doc:{Content:{End:9000},GoTo:(a,b,p)=>({Start:3000*(p-1)}),
    Range:(a,b)=>{ranges.push([a,b]);return {Text:full.slice(0,b-a)}}}}});
  assert.deepEqual(ranges,[[1500,3000],[6000,7500]]);
  const slides=[];
  const s=setup('wpp',{Application:{ActivePresentation:{Slides:{Item:n=>{
    slides.push(n);return {Shapes:{Count:2,Item:i=>({Visible:i===1?-1:0,HasTextFrame:-1,TextFrame:{TextRange:{Text:i===1?'Java':'hidden'}}})}};
  }}}}}).Slides;
  const adjacent=s.nearby({index:2,total:3});
  assert.deepEqual(slides,[1,3]);assert.equal(adjacent.after,'Java');assert.equal(adjacent.before,'Java');
});
test('Links follow translated word order and reject repeated or negated fragments',()=>{
  const {Language:L}=setup(),row=L.sentences([sample],'SQL','auto')[0];
  const zh='一个外键引用了另一个表的主键。';
  const pairs=L.align(row,zh);
  assert.deepEqual(Array.from(pairs,p=>[row.words[p.first].text,zh.slice(p.start,p.stop)]),
    [['foreign','外键'],['references','引用'],['another','另一个'],['table','表'],['primary','主键']]);
  assert.equal(L.align(row,'另一个人举了另一个例子。').length,0);
  assert.equal(L.align(row,'外键与外键。').length,0);
  const [two]=L.sentences(['The first is case-sensitive and the second is case-insensitive.'],'SQL','auto');
  assert.deepEqual(Array.from(L.align(two,'第一个区分大小写，第二个不区分大小写。'),p=>two.words[p.first].key),
    ['case-sensitive','case-insensitive']);
  const [s]=L.sentences(['This is case-sensitive.'],'SQL','auto');
  assert.equal(L.align(s,'不区分大小写').length,0);
  assert.equal(L.align(row,'保留原文').length,0);
  assert.equal(L.align(row,row.text).length,0);
});
test('Document and sidebar can resolve either key, a wrapped hyphen and reverse sentence location',()=>{
  const {Language:L,Linkage:A}=setup(),rows=L.sentences([sample,'SQL keywords are case-insensitive.'],'SQL','auto');
  const page=A.anchors(rows),keys=Array.from(page.items,w=>w.hash);
  const m=A.match(page,keys,[10]);
  assert.equal(L.lookup(rows[m.get(2).n],m.get(2).i).zh,'外键');
  assert.equal(L.lookup(rows[m.get(6).n],m.get(6).i).zh,'主键');
  const q=L.lookup(rows[1],3);
  assert.equal(q.zh,'不区分大小写');
  assert.equal(m.get(keys.length-1).i,3);assert.equal(m.get(keys.length-2).i,3);
  assert.deepEqual(Array.from(m.band(1,q).strong),[keys.length-2,keys.length-1]);
  assert.equal(m.band(0,null).ids.length,10);
  keys[8]=A.key('misread');assert.equal(A.match(page,keys).get(8),undefined);
  assert.equal(A.match(page,[A.key('key')]).get(0),undefined);
  assert.equal(A.match(page,[A.key('toolbar')]).get(0),undefined);
  assert.equal(A.key('E\u0301.pdf'),A.key('é.PDF'));
});
test('A slow match from the previous page cannot draw after navigation or pause',async()=>{
  let timer,complete,marks=0,bodies=0;
  const {Language:L,Linkage:A}=setup('pdf',{setTimeout:f=>{timer=f;return 1},clearTimeout:()=>{timer=null}});
  const rows=L.sentences([sample],'SQL','auto'),h={id:'aa',name:'lecture.pdf'};
  const response={state:'ready',ticket:2,keys:Array.from(A.anchors(rows).items,w=>w.hash),hit:1};
  const bridge=A.connect({host:{visible:()=>true,current:()=>h},model:{reader:async m=>{
    if(m.op==='watch')return new Promise(f=>{complete=f});
    if(m.op==='mark')marks++;
    return {state:'marked'};
  }},enabled:()=>430,onBody:()=>bodies++,onExit(){},onState(){}});
  bridge.reset(h,rows);
  const pending=timer();bridge.reset({...h,id:'bb'},rows);complete(response);await pending;
  assert.equal(marks,0);assert.equal(bodies,0);
  bridge.reset(h,rows);
  const p=timer();complete(response);await p;
  assert.equal(marks,1);assert.equal(bodies,1);
  const q=timer();bridge.pause();complete(response);await q;
  assert.equal(marks,1);bridge.destroy();assert.equal(timer,null);
});
test('Scanned diagram labels use their neighbours without stealing the same words from a sentence',()=>{
  const {Language:L,Linkage:A}=setup();
  const rows=L.sentences(['A process may enter the critical section only if it holds the lock.',
    'Process A','Lock','Critical section','Process B'],'test.pdf','os');
  const page=A.anchors(rows,true),keys=page.items.map(w=>w.hash);
  const m=A.match(page,keys,[13,15,18]);
  const ids=(n,i,match=m)=>Array.from(match.band(n,L.lookup(rows[n],i),true).strong);
  assert.deepEqual(ids(0,5),[5,6]);
  assert.deepEqual(ids(0,12),[10,11,12]);
  assert.deepEqual(ids(2,0),[15]);assert.deepEqual(ids(3,0),[16,17]);
  assert.equal(m.get(16).n,3);assert.equal(m.get(5).n,0);
  const cropped=A.match(page,keys.slice(5,7));
  assert.deepEqual(ids(3,0,cropped),[]);assert.deepEqual(ids(0,5,cropped),[]);
  const small=keys.slice();
  small[6]=A.key('seclion');small[16]=A.key('Crilical');small[17]=A.key('seclion');
  const fixed=A.match(page,small,[13,15,18]);
  assert.deepEqual(ids(0,5,fixed),[5,6]);assert.deepEqual(ids(3,0,fixed),[16,17]);
  assert.equal(A.match(page,small.slice(16,18)).get(0),undefined);
  assert.equal(A.match(A.anchors(rows),small).get(16),undefined);
  const split=A.match(page,small,[6,7,13,15,17,18]);
  assert.deepEqual(ids(0,5,split),[]);assert.deepEqual(ids(3,0,split),[]);
  // A fragment appearing twice in identical surroundings can be a thumbnail.
  const duplicate=A.match(page,[...keys,...keys],[13,15,18,20,33,35,38]);
  assert.deepEqual(ids(3,0,duplicate),[]);assert.deepEqual(ids(2,0,duplicate),[]);
});
test('Unknown, interrupted or incomplete scan phrases cannot produce partial yellow highlights',()=>{
  const {Language:L,Linkage:A}=setup();
  const rows=L.sentences([sample],'test.pdf','db'),q=L.lookup(rows[0],5);
  const page=A.anchors(rows,true),keys=page.items.map(w=>w.hash);
  keys[6]=A.key('kcy');
  const m=A.match(page,keys);
  assert.deepEqual(Array.from(m.band(0,q,true).strong),[]);
  assert.equal(m.get(6),undefined);
  assert.deepEqual(Array.from(m.band(0,L.lookup(rows[0],6,true),true).strong),[]);
  assert.deepEqual(Array.from(A.match(page,keys,[6]).band(0,q,true).strong),[]);
  keys[6]=A.key('references');
  assert.deepEqual(Array.from(A.match(page,keys).band(0,q,true).strong),[]);
  keys[5]=A.key('unreadable');keys[6]=A.key('kcy');
  assert.deepEqual(Array.from(A.match(page,keys).band(0,q,true).strong),[]);
  const partial=A.match(page,page.items.slice(0,6).map(w=>w.hash));
  assert.deepEqual(Array.from(partial.band(0,q,true).strong),[]);
  assert.ok(partial.band(0,q,true).ids.length>2);
  const split=page.items.map(w=>w.hash);split.splice(6,0,A.key('other'));
  assert.deepEqual(Array.from(A.match(page,split).band(0,q,true).strong),[]);
});
test('Changing PDF scale with the pointer held invalidates only the canvas and keeps the translated target',async()=>{
  let timer,zoom=1.5,ticket=8,shown=false;
  const states=[],requests=[];
  const win={get ActiveView(){return {Zoom:zoom,ViewRotation:0,PageDisplayMode:0,ContinuousRead:true}}};
  const {Language:L,Linkage:A,Slides:H}=setup('pdf',{Application:{ActiveWindow:win,ActiveDocument:{Name:'x.pdf',PageCount:1}},
    setTimeout:f=>{timer=f;return 1},clearTimeout:()=>{timer=null}});
  const rows=L.sentences([sample],'x.pdf','db'),keys=A.anchors(rows).items.map(w=>w.hash);
  const doc=H.current(),bridge=A.connect({host:{...H,visible:()=>true},model:{reader:async m=>{
    requests.push(m);
    if(m.op==='close'){shown=false;ticket++;return {state:'idle'}}
    if(m.op==='mark'){shown=true;return {state:'marked'}}
    return {state:'ready',keys:m.known===ticket?undefined:keys,ticket,shown};
  }},enabled:()=>430,onBody(){assert.fail('Unexpected body hover')},onExit(){},onState:s=>states.push(s)});
  bridge.reset(doc,rows,{},true);bridge.point({n:0,i:5});
  await timer();await timer();assert.equal(states.at(-1),'reverse');
  const first=requests.find(m=>m.op==='mark');
  zoom=1;assert.equal(H.current().id,doc.id);
  await timer();assert.equal(requests.at(-1).op,'close');assert.equal(shown,false);
  await timer();await timer();assert.equal(states.at(-1),'reverse');
  const marks=requests.filter(m=>m.op==='mark');
  assert.equal(marks.length,2);assert.notEqual(marks[1].session,first.session);
  assert.equal(marks[1].ticket,9);assert.deepEqual(Array.from(marks[1].strong),[5,6]);
  assert.equal(requests.filter(m=>m.op==='watch').length,0);
  bridge.destroy();
});
test('A partial scan reports only a sentence, and losing the zoom API does not prevent lookup',async()=>{
  let timer,shown=false;
  const states=[],marks=[];
  const {Language:L,Linkage:A,Slides:H}=setup('pdf',{
    Application:{ActiveDocument:{Name:'test.pdf',PageCount:1},ActiveWindow:{
      get ActiveView(){throw Error('Unsupported')}
    }},setTimeout:f=>{timer=f;return 1},clearTimeout:()=>{timer=null}});
  assert.equal(H.pdfViewport(),null);
  const rows=L.sentences([sample],'test.pdf','db'),keys=A.anchors(rows).items.map(w=>w.hash);
  keys[5]=A.key('unreadable');
  const bridge=A.connect({host:{...H,visible:()=>true},model:{reader:async request=>{
    if(request.op==='mark'){marks.push(request);shown=true;return {state:'marked'}}
    if(request.op==='close')return {state:'idle'};
    return {state:'ready',ticket:7,shown,keys};
  }},enabled:()=>430,onBody(){assert.fail('Unexpected body lookup')},onExit(){},onState:s=>states.push(s)});
  bridge.reset(H.current(),rows,{},true);bridge.point({n:0,i:5});
  await timer();
  assert.equal(marks.length,1);assert.ok(marks[0].ids.length>0);
  assert.deepEqual(Array.from(marks[0].strong),[]);
  assert.ok(!states.includes('sentence'));
  await timer();assert.equal(states.at(-1),'sentence');
  assert.ok(!states.includes('reverse'));assert.equal(marks.length,1);
  bridge.destroy();
});
test('Writer handles UTF-16 offsets, the second copy of a sentence and the two ends of a phrase without Selection',()=>{
  const {Language:L,Slides:H}=setup('wps'),start=85;
  const raw='📘\r'+sample+'\r'+sample+'\r';
  const rows=L.sentences([raw],'SQL.docx','auto');
  const layout=H.writerLayout(rows,{raw,start}),after=start+raw.lastIndexOf(sample);
  const where=after+sample.indexOf('primary');
  let at=where+3;
  const ctx={doc:{Range:(a,b)=>({a,b})},view:{
    RangeFromPoint:()=>({Start:at}),
    GetPoint:({a,b})=>({ScreenPixelsLeft:(a-after)*7+100,ScreenPixelsTop:210,ScreenPixelsWidth:(b-a)*7,ScreenPixelsHeight:14})
  }};
  const pt={area:[0,80,1050,530],x:100+(where-after+3)*7,y:215};
  const result=layout(ctx,pt,null);
  assert.equal(result.hit.n,1);
  assert.equal(result.hit.i,5);
  assert.deepEqual(Array.from(result.strong),[5,6]);
  assert.equal(result.boxes[result.strong[0]][0],100+(where-after)*7);
  assert.deepEqual(Array.from(layout(ctx,pt,{n:1,i:1}).strong),[1,2]);
  assert.equal(layout(ctx,{...pt,y:50},null).blank,true);
  assert.equal(layout(ctx,{...pt,area:[0,0,23,30]},{n:1,i:1}),null);
  at=where+'primary'.length;
  assert.equal(layout(ctx,pt,null).hit.i,5);
  assert.equal(layout({doc:ctx.doc,view:{}},pt,null),null);
  assert.equal(H.writerLayout(rows,{raw:'older text',start}),null);
});
test('Writer follows verified words on another visible sheet while leaving the actual caret and scroll position alone',async()=>{
  let timer,caret=1,end=1,pointX=790,realPage=2,scrolls=0,selects=0;
  const source='\r'+sample+'\r',at=source.indexOf('primary')+2,requests=[],hits=[];
  const doc={Name:'Parallel.docx',FullName:'A/Parallel.docx',Content:{End:source.length},
    GoTo:(_a,_b,n)=>({Start:n===1?0:1,Select(){selects++}}),
    Range:(a,b)=>({Text:source.slice(a,b),a,b})};
  const view={Selection:{get Start(){return caret},get End(){return end},Information:n=>n===4?2:1},
    RangeFromPoint:()=>({Start:at,Information:()=>realPage}),
    ScrollIntoView(){scrolls++},
    GetPoint:({a,b})=>({ScreenPixelsLeft:400+a*7,ScreenPixelsTop:204,ScreenPixelsWidth:(b-a)*7,ScreenPixelsHeight:14})};
  const {Linkage:A,Language:L,Slides:H}=setup('wps',{Application:{ActiveDocument:doc,ActiveWindow:view},
    setTimeout:f=>{timer=f;return 1},clearTimeout:()=>{timer=null}});
  const render=()=>{
    const h=H.current(),data=H.readSlide(h.slide),r=L.sentences(data.blocks,h.name,'auto');
    bridge.reset(h,r,data);
    return r;
  };
  const bridge=A.connect({host:{...H,visible:()=>true},model:{reader:async m=>{
    requests.push(m);
    if(m.op==='wordPoint')return {state:'position',ticket:17,x:pointX,y:210,area:[10,80,1080,500]};
    if(m.op==='wordMark')return {state:'marked'};
    return {state:'idle'};
  }},enabled:()=>430,onBody:hit=>hits.push(hit),onPage:()=>render(),onExit(){},onState(){}});
  assert.equal(render().length,0);
  await timer(); // WPS snapped an empty part of the sheet to a word
  assert.equal(H.current().index,1);
  pointX=400+at*7;
  realPage=3;await timer(); // invalid host page
  assert.equal(H.current().index,1);
  pointX++;realPage=2;await timer();
  assert.equal(H.current().index,2);
  assert.equal(H.current().slide.cursor,-1);
  await timer();
  assert.equal(hits.length,1);assert.equal(hits[0].i,5);
  assert.equal(requests.at(-1).op,'wordMark');
  assert.equal(requests.at(-1).hint,'主键');
  assert.equal(new Set(requests.map(m=>m.session)).size,1);
  assert.equal(selects+scrolls,0);
  end=2;
  assert.equal(H.current().index,1);
  assert.equal(H.current().slide.cursor,caret);
  end=1;realPage=0;render();await timer();assert.equal(H.current().index,2);
  doc.FullName='B/Parallel.docx';
  assert.equal(H.current().index,1);
  bridge.destroy();
});
test('Confirmed overlay feedback and asynchronous dictionary gloss use the current hit only',async()=>{
  let timer,visible=false,gloss='',n=0,enabled=true;
  const messages=[],states=[];
  const {Language:L,Linkage:A}=setup('pdf',{setTimeout:f=>{timer=f;return 1},clearTimeout:()=>{timer=null}});
  const doc={name:'practice.pdf',id:'p1'},rows=L.sentences(['Eventually the exam ends.'],'practice','auto');
  const keys=Array.from(A.anchors(rows).items,w=>w.hash);
  const bridge=A.connect({host:{current:()=>doc,visible:()=>true},model:{reader:async m=>{
    messages.push(m);
    if(m.op==='mark'){visible=true;return {state:'marked'}}
    if(m.op==='clear'){visible=false;return {state:'idle'}}
    return {state:'ready',keys,ticket:16,hit:0,shown:visible};
  }},enabled:()=>enabled?430:0,onState:s=>states.push(s),onBody:()=>n++,onExit(){},gloss:()=>gloss});
  bridge.reset(doc,rows);await timer();
  assert.equal(n,1);assert.equal(messages.at(-1).hint,'');assert.ok(!states.includes('body'));
  gloss='最终';await timer();assert.equal(states.at(-1),'body');assert.equal(messages.at(-1).hint,'最终');
  await timer();assert.equal(messages.filter(m=>m.op==='mark').length,2);assert.equal(n,1);
  bridge.point({n:0,i:2});await timer();await timer();
  assert.equal(states.at(-1),'reverse');assert.equal(messages.filter(m=>m.op==='mark').at(-1).hint,'');
  enabled=false;await timer();assert.equal(messages.at(-1).op,'close');
  bridge.destroy();
});
test('Writer native rectangle mode has no image request and gracefully falls back when the host does not support it',async()=>{
  let timer,working=true,reads=0;
  const ops=[],states=[];
  const {Language:L,Linkage:A}=setup('wps',{setTimeout:f=>{timer=f;return 1},clearTimeout:()=>{timer=null}});
  const doc={name:'practice.docx',id:'p1',slide:{}},rows=L.sentences([sample],'SQL','auto');
  const native=()=>{reads++;return working?{hit:{n:0,i:1},boxes:[[132,181,33,12],[170,181,20,12]],strong:[0,1]}:null};
  const bridge=A.connect({host:{writerLayout:()=>native,current:()=>doc,visible:()=>true},model:{reader:async m=>{
    ops.push(m.op);
    if(m.op==='wordMark')return {state:'marked'};
    if(m.op==='wordPoint')return {state:'position',ticket:1,shown:ops.includes('wordMark')};
    return {state:'waiting'};
  }},enabled:()=>430,onState:s=>states.push(s),onBody(){},onExit(){}});
  bridge.reset(doc,rows);await timer();await timer();
  assert.equal(reads,1);assert.equal(states.at(-1),'wordBody');
  assert.deepEqual(ops,['wordPoint','wordMark','wordPoint']);
  working=false;bridge.reset(doc,rows);await timer();await timer();
  assert.equal(ops.at(-1),'watch');bridge.destroy();
});
test('Ordinary phrases and a course header do not become a mathematical or database domain',async()=>{
  const {Language:L}=setup('wps');
  for(const tag of ['db','math']){
    const [row]=L.sentences(['The domain name has changed.'],'Question',tag);
    assert.equal(L.lookup(row,1).zh,'域名');
    let calls=0;
    const result=await L.translateRows([row],async()=>{calls++;return ['域名已更改。']});
    assert.equal(calls,1);assert.equal(result[0],'域名已更改。');
  }
  assert.equal(L.literal('Define the domain.','math'),'给出定义域的定义。');
  assert.equal(L.literal('STUDYLENS / READING LAB','math'),'STUDYLENS / READING LAB');
});

test('SQL labels, lists, syntax and DBMS names bypass open-ended translation',async()=>{
  const {Language:L}=setup();
  const cases=[
    ['NOT NULL:','NOT NULL（非空）'],['UNIQUE:','UNIQUE（唯一）'],['DEFAULT value:','DEFAULT value（默认值）'],
    ['UPDATE, DELETE, INSERT','UPDATE（更新）、DELETE（删除）、INSERT（插入）'],
    ['INSERT and DELETE','INSERT（插入）和DELETE（删除）'],
    ['PL/SQL and Transact-SQL.','PL/SQL and Transact-SQL.'],['PostgreSQL','PostgreSQL'],
    ['MySQL, MariaDB, Oracle…','MySQL, MariaDB, Oracle…'],
    ['Syntax of “CREATE TABLE”','CREATE TABLE 的语法'],['Syntax for DROP TABLE','DROP TABLE 的语法'],
    ['Keys in a relational database','关系型数据库中的键'],
    ['Data types in SQL','SQL 中的数据类型'],
    ['Example: level INT DEFAULT 20','示例　level INT DEFAULT 20'],
    ['The range of N is 0 to 65,535.','N 的取值范围为 0 至 65,535。']
  ];
  const rows=L.sentences(cases.map(x=>x[0]),'database.pdf','db');
  const out=await L.translateRows(rows,async()=>assert.fail('labels sent to the model'));
  assert.deepEqual(Array.from(out),cases.map(x=>x[1]));
  assert.match(L.polish('A value cannot be null.','一个价值不能为无效值。','db'),/值不能为 NULL/);
  assert.equal(L.literal('Update the tables and delete the records.','db'),'');
});
test('SQL product cards use the complete name, including slash, star and hyphen, even when a sentence is verbatim',async()=>{
  const {Language:L}=setup();
  const examples=[
    ['PL/SQL','Oracle'],['PL / SQL','Oracle'],['Transact-SQL','SQL Server'],['T-SQL','SQL Server'],
    ['SQL*Plus','数据库工具'],['MySQL Workbench','数据库工具'],['Microsoft SQL Server','关系型'],
    ['PostgreSQL','关系型'],['DBeaver','数据库工具'],['MariaDB','关系型']
  ];
  const rows=L.sentences(examples.map(x=>x[0]),'Week 1.pdf','auto');
  const out=await L.translateRows(rows,()=>assert.fail('name sent for free translation'));
  for(const [n,row] of rows.entries()){
    const [name,explanation]=examples[n];assert.equal(out[n],name);
    for(const [i] of row.words.entries()){
      const q=L.lookup(row,i);
      assert.equal(q.term,name);assert.equal(q.proper,true);assert.ok(q.zh.includes(explanation));
      assert.equal(q.first,0);assert.equal(q.end,row.words.length);assert.ok(!q.machine);
    }
  }
  const [names]=L.sentences(['PL/SQL and Transact-SQL.'],'Intro.pdf','auto');
  assert.equal(L.lookup(names,1).term,'PL/SQL');
  assert.equal(L.lookup(names,1,true).term,'SQL');
  assert.equal(L.lookup(names,3).zh,'SQL Server 使用的 SQL 扩展');
  const [usage]=L.sentences(['MySQL is a relational database management system.'],'Intro.pdf','auto');
  const zh='MySQL 是一个关系型数据库管理系统。';
  const pairs=L.align(usage,zh);
  assert.equal(zh.slice(pairs[0].start,pairs[0].stop),'MySQL');
  assert.equal(pairs[0].first,0);assert.ok(pairs.some(p=>p.first===3));
  assert.ok(!L.align(usage,'关系型数据库管理系统').some(p=>p.first===0));
  assert.ok(!L.align(usage,'非 MySQLX 系统').some(p=>p.first===0));
  const [plain]=L.sentences(['The oracle is a character in the story.'],'Reading.pdf','auto');
  assert.ok(!L.lookup(plain,1).proper);
  const [command,placeholders,code]=L.sentences(['You can use the keyword USE.','val1, val2, column3','SELECT (sName) FROM Student;'],'SQL','auto');
  assert.notEqual(L.lookup(command,2).zh,'选择当前数据库');
  assert.equal(L.lookup(command,5).zh,'选择当前数据库');
  assert.equal(L.lookup(placeholders,0).zh,'值占位符');
  assert.equal(L.lookup(placeholders,2).zh,'列名占位符');
  assert.equal(L.lookup(code,1).zh,'代码标识符');
});
test('Quoted padding, incomplete data rows and underscored identifiers retain exact spelling',async()=>{
  const {Language:L}=setup();
  const padded="If you store 'AB' in CHAR(6), it will be 'AB    ' in memory.";
  const rows=L.sentences(['ID Name Age','1 Jo 18','2 Li',padded,'AUTO_INCREMENT','user_id'],'db','db');
  assert.equal(rows[3].text,padded);
  assert.equal(L.lookup(rows[4],0).zh,'自动递增');
  assert.equal(L.lookup(rows[5],0).term,'user_id');
  const out=await L.translateRows(rows,async()=>assert.fail('literal sent to the model'));
  assert.deepEqual(Array.from(out.slice(0,3)),['编号 ｜ 姓名 ｜ 年龄','1 Jo 18','2 Li']);
  assert.ok(out[3].includes("'AB    '"));
  assert.equal(L.sentences(['7 Questions'],'SQL','db')[0].verbatim,undefined);
  const [s]=L.sentences(['Open my_example now.'],'Training','db');
  let calls=0;
  const ok=await L.translateRows([s],async ([text])=>{
    calls++;
    if(calls===1)return ['现在打开我的例子。'];
    assert.equal(text,'Open X1 now.');return ['立即打开 X1。'];
  });
  assert.equal(ok[0],'立即打开 my_example。');assert.equal(calls,2);
  const lost=await L.translateRows([s],async()=>['丢失标识符。']);
  assert.equal(lost[0],s.text);assert.match(s.review,/identifier/);
});
test('Unprompted dates, foreign metadata and changed numbers cannot silently become study notes',async()=>{
  const {Language:L}=setup();
  const cases=[['System software.','系统软件。互联网档案馆的存檔，存档日期2013-09-02.'],
               ['User guide.','用户指南（英语）。'],['Class begins soon.','课程将在 2028 年开始。'],
               ['Specify 16 bytes.','指定 160 字节。']];
  const rows=L.sentences(cases.map(x=>x[0]),'lecture','general');
  const out=await L.translateRows(rows,async()=>cases.map(x=>x[1]));
  assert.deepEqual(Array.from(out),cases.map(x=>x[0]));
  for(const r of rows)assert.match(r.review,/retained/);
  const [good]=await L.translateRows([rows[3]],async()=>['指定 16 字节。']);
  assert.equal(good,'指定 16 字节。');assert.equal(rows[3].review,'');
  assert.equal(L.warning('Enter 65,535 bytes.','输入 65535 字节。'),'');
  assert.ok(L.warning('Use 9 and 9.','使用 9。'));
  assert.equal(L.warning('Two rows were added.','已添加 2 行。'),'');
});
