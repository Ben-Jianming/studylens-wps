'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
function context(component,doc,view){
  const storage=new Map();
  const Application={ActiveDocument:doc,ActiveWindow:view,PluginStorage:{
    getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)
  }};
  const c=vm.createContext({Application,StudyLensComponent:component,storage});
  c.window=c;
  const run=(s,file)=>vm.runInContext(s,c,{filename:file});
  const read=f=>fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
  const terms=read('../Resources/Terms.txt').split(/\r?\n/).filter(s=>s&&!s.startsWith('#')).map(s=>s.split('|'));
  run('window.StudyTerms='+JSON.stringify(terms),'terms.js');
  for(const f of ['src/language.js','src/host.js','hosts/document.js'])run(read(f),f);
  return c;
}
function slice(c){
  const H=c.Slides,L=c.Language,h=H.current(),data=H.readSlide(h.slide);
  const rows=L.sentences(data.blocks,h.name,'auto');
  function term(){
    const point=H.caret(H.current().win,data);
    const hit=point&&H.atCaret(rows,point);
    return hit&&L.lookup(rows[hit.n],hit.i);
  }
  return {H,L,h,data,rows,term};
}
test('Writer uses current range only, keeps source, follows caret and navigates only on request',()=>{
  const p1='Database systems\rA foreign key references the primary key of another table.\r\f';
  const p2='Computer systems\rA process may enter the critical section only if it holds the lock.\r';
  const source=p1+p2,events=[],reads=[];
  let position=source.indexOf('foreign')+2;
  const sel={get Start(){return position},Information:n=>n===4?2:position>=p1.length?2:1};
  const doc=Object.freeze({Name:'Study.docx',Content:{End:source.length},
    GoTo:(what,which,index)=>{
      assert.equal(what,1);assert.equal(which,1);
      const Start=index===1?0:p1.length;
      return {Start,Select:()=>{position=Start;events.push('select')}};
    },
    Range:(start,end)=>{reads.push([start,end]);return Object.freeze({Text:source.slice(start,end)})}
  });
  const c=context('wps',doc,{Selection:sel,ScrollIntoView:()=>events.push('scroll')});
  const a=slice(c);
  assert.equal(a.h.index,1);assert.equal(a.h.total,2);assert.equal(a.rows.length,2);
  assert.equal(a.term().zh,'外键');
  position=source.indexOf('primary')+1;
  assert.equal(a.term().zh,'主键');
  assert.deepEqual(reads,[[0,p1.length]]);assert.deepEqual(events,[]);
  assert.equal(a.H.go(a.h.win,3),false);
  assert.equal(a.H.go(a.h.win,2),true);
  assert.deepEqual(events,['select','scroll']);
  position=source.indexOf('critical')+2;
  const b=slice(c);
  assert.equal(b.term().zh,'临界区');assert.equal(b.h.index,2);assert.notEqual(a.h.id,b.h.id);
  assert.equal(b.rows[0].tag,'os');assert.deepEqual(reads[1],[p1.length,source.length]);
  assert.equal(c.Application.ActiveDocument,doc);
  c.Slides.set('auto','0');assert.equal(c.storage.get('studylens.wps.auto'),'0');
  assert.equal(c.storage.has('studylens.wpp.auto'),false);
});
test('Writer unsupported layout is explicitly a paragraph, no background selection or file read',()=>{
  const text='Sample\vmean\r\u0007用例 🚀 standard deviation.\r',base=50;
  const sel={Start:base+text.indexOf('deviation')+2,Paragraphs:{Item:()=>({Range:{Start:base,End:base+text.length}})}};
  const doc={Name:'ADS102.doc',Range:(a,b)=>({Text:text.slice(a-base,b-base)})};
  const c=context('wps',doc,{Selection:sel});
  const x=slice(c);assert.equal(x.data.partial,'Current paragraph');
  assert.equal(x.data.raw.length,text.length);
  assert.equal(x.term().zh,'标准差');assert.equal(x.rows[0].text,'Sample mean');
  delete c.Application.ActiveWindow;
  assert.equal(c.Slides.current().error,'selection');
  delete c.Application.ActiveDocument;
  assert.equal(c.Slides.current().error,'document');
});
test('PDF uses correct zero-based text / one-based UI, follows page, matches hyphen parts and ignores stale selections',()=>{
  const pages=['Intro','SQL keywords are case-insensitive, but\nwe show them in uppercase.\n• Column names are case-\nsensitive.\nSELECT name FROM People;',''];
  const reads=[],nav=[];let active=2,selected='insensitive',selPage=1;
  const doc=Object.freeze({Name:'SQL.pdf',PageCount:pages.length,PageText:i=>{reads.push(i);return pages[i]},
    Selection:{Text:()=>selected,Range:{Item:()=>({PageIndex:selPage,StartIndex:pages[1].indexOf(selected)})}}});
  const view={get CurrentViewPageIndex(){return active},GoToPage:n=>{nav.push(n);active=n}};
  const c=context('pdf',doc,view),x=slice(c);
  assert.deepEqual(reads,[1]);assert.deepEqual(nav,[]);
  assert.equal(x.h.index,2);assert.equal(x.h.total,3);assert.equal(x.rows.length,3);
  assert.equal(x.term().zh,'不区分大小写');
  selected='sensitive';assert.equal(x.term().zh,'区分大小写');
  selected='keywords';assert.equal(x.term().zh,'SQL 关键字');
  selected='sens';assert.equal(x.term(),null);
  selected='keywords';selPage=0;assert.equal(x.term(),null);
  assert.equal(x.H.go(x.h.win,0),false);assert.equal(x.H.go(x.h.win,4),false);
  assert.equal(x.H.go(x.h.win,3),true);
  const y=slice(c);assert.deepEqual(nav,[3]);assert.deepEqual(reads,[1,2]);assert.equal(y.rows.length,0);
  assert.equal(y.data.errors,0);assert.match(y.H.empty(y.data)[1],/scan/i);
  c.Slides.set('auto','0');assert.equal(c.storage.get('studylens.pdf.auto'),'0');
});
test('PDF follows a fresh adjacent-page selection without changing the viewport or sticking after scroll',()=>{
  const pages=['A foreign key references the primary key of another table.',
    'A process must hold the lock in the critical section.','Method overloading allows different parameter lists.'];
  let viewport=1,selected='',selectionPage=1;
  const doc=Object.freeze({Name:'Course.pdf',PageCount:3,PageText:i=>pages[i],
    Selection:{Text:()=>selected,Range:{Item:()=>({PageIndex:selectionPage,StartIndex:pages[selectionPage].indexOf(selected)})}}});
  const c=context('pdf',doc,{get CurrentViewPageIndex(){return viewport}});
  const first=slice(c);
  selected='critical';
  assert.equal(first.term(),null);
  const next=slice(c);assert.equal(next.h.index,2);assert.equal(next.term().zh,'临界区');
  assert.equal(viewport,1);
  viewport=3;
  const end=slice(c);assert.equal(end.h.index,3);assert.equal(end.term(),null);
  assert.equal(slice(c).h.index,3);
  viewport=1;assert.equal(slice(c).h.index,1);
  selected='';assert.equal(slice(c).h.index,1);
  selectionPage=0;selected='primary';assert.equal(slice(c).term().zh,'主键');
});
test('PDF page collection fallback, protected text, view navigation and size cap',()=>{
  const indexes=[];let page=1;
  const doc={Name:'Handout.pdf',Pages:{Count:3,Item:i=>{
    indexes.push(i);if(i===3)throw Error('unavailable');
    return {Text:i===1?'Database systems':'A long sentence. '.repeat(900)};
  }}};
  const view={ActiveView:{get CurrentPageIndex(){return page},GoToPage:n=>{page=n}}};
  const c=context('pdf',doc,view);
  const x=slice(c);assert.equal(x.rows[0].text,'Database systems');
  assert.equal(x.H.go(x.h.win,2),true);const y=slice(c);
  assert.equal(y.data.raw.length,14000);assert.equal(y.data.truncated,true);
  page=3;const z=slice(c);assert.equal(z.data.errors,1);assert.equal(z.rows.length,0);
  assert.deepEqual(indexes,[1,2,3]);page=0;
  assert.equal(c.Slides.current().error,'page');
});
test('PDF keeps SQL separate from paragraphs, including closing punctuation, while translating normal instructions',async()=>{
  const raw='• Enter this command:\nCREATE TABLE book (\ncode int,\ntitle varchar(50)\n);\n• Select the answer from the following choices.\nUSE school;\nSELECT code FROM book;';
  const c=context('pdf',{Name:'SQL.pdf',PageCount:1,PageText:()=>raw},{});
  const {L,rows}=slice(c);
  assert.equal(rows.length,5);
  const text=rows[1].text;
  assert.match(text,/^CREATE TABLE book \(\ncode int,\ntitle varchar\(50\)\n\);$/);
  assert.equal(L.literal('Select the answer from the following choices.','db'),'');
  const out=await L.translateRows(rows,async lines=>{
    assert.deepEqual([...lines],['Enter this command:','Select the answer from the following choices.']);
    return ['输入此命令：','请从下列选项中选择答案。'];
  });
  assert.equal(out[1],text);assert.equal(out[3],'USE school;');assert.equal(out[4],'SELECT code FROM book;');
});
test('Split update, delete, quoted identifiers and table data survive without being sent through the model',async()=>{
  const code=[
    "CREATE TABLE items (\n\x60item label\x60 CHAR(12),\nfee DECIMAL(5,2)\n);",
    "UPDATE items\nSET\nfee = 201.07,\nlabel = 'a  b'\nWHERE id = 5;",
    'UPDATE items\nSET fee =\nfee * 1.15;',
    'DELETE FROM\nitems WHERE\nfee > 250;',
    'DELETE FROM\nitems;'
  ];
  const records=['5 Lee 26000','6 Jo NULL 3330000'];
  const text=[...code,'ID Name Salary',...records,'When date values change, the client updates the view.'];
  const {L,rows}=slice(context('pdf',{Name:'SQL.pdf',PageCount:1,PageText:()=>text.join('\n')},{}));
  assert.equal(rows.length,text.length);
  assert.deepEqual(Array.from(rows.slice(0,code.length),r=>r.text),code);
  const result=await L.translateRows(rows,async lines=>{
    assert.deepEqual([...lines],[text.at(-1)]);
    return ['日期值更改时，客户端会更新视图。'];
  });
  assert.deepEqual([...result],[...code,'编号 ｜ 姓名 ｜ 工资',...records,'日期值更改时，客户端会更新视图。']);
  assert.equal(L.literal('Delete from the list any answers you know are wrong.','db'),'');
});
test('SQL dates and type declarations retain exact source precision, delimiters and format strings',async()=>{
  const raw="The supported range is '1000-01-01 00:00:00.000000' to '9999-12-31 \n23:59:59.999999’\n• MySQL displays DATE values in 'YYYY-MM-DD' format.\n• Display format in MySQL: 'YYYY-MM-DD hh:mm:ss[.fraction]'\n• BIGINT";
  const {L,rows}=slice(context('pdf',{Name:'SQL.pdf',PageCount:1,PageText:()=>raw},{}));
  const out=await L.translateRows(rows,()=>{throw Error('corruptible literal sent to the model')});
  assert.equal(out.length,4);
  assert.equal(out[0],'支持范围为 1000-01-01 00:00:00.000000 至 9999-12-31 23:59:59.999999。');
  assert.match(out[1],/YYYY-MM-DD。$/);
  assert.match(out[2],/YYYY-MM-DD hh:mm:ss\[\.fraction\]。$/);
  assert.equal(out[3],'BIGINT · 大整数类型');
  assert.equal(L.literal('Range: -63 to +63.','db'),'范围为 -63 至 +63。');
});
test('Translation keeps original clipped words visible and labels a strictly page-supported repair',async()=>{
  const lines=['SQL statements use a terminator.','tatements should end with a semicolon.'];
  const {Language:L}=context('pdf',{},{}),r=L.sentences(lines,'SQL.pdf','auto');
  assert.equal(r[1].text,lines[1]);assert.match(r[1].inference.note,/statements/);
  assert.equal(L.lookup(r[1],0).zh,'语句');
  assert.equal(L.sentences(lines.slice(1),'SQL.pdf','auto')[0].inference,undefined);
  assert.equal(L.sentences(lines,'quiz.pdf','general')[1].inference,undefined);
  assert.equal(L.glossary(r).some(q=>q.term==='tatements'),false);
  const out=await L.translateRows(r,async lines=>{
    assert.equal(lines[1],'Statements should end with a semicolon.');
    return ['SQL 语句使用结束符。','发言应以分号结尾。'];
  });
  assert.equal(out[1],'语句应以分号结尾。');assert.equal(r[1].text,lines[1]);
});
test('Image reading is opt-in, page-local and bounded, with no Image or page writes',()=>{
  const reads=[],images=Array.from({length:10},(_,i)=>Object.freeze({
    Width:i===0?10:500,Height:i===0?12:355,Top:20*i,Left:0,
    GetBase64:()=>{reads.push(i);return 'data:image/png;base64,YWJjZA==\n'}
  }));
  const doc=Object.freeze({Name:'Scan.pdf',PageCount:2,PageText:()=>'',Pages:{Item:i=>{
    assert.equal(i,2);
    return {Width:720,Height:540,Images:{Count:images.length,Item:n=>images[n-1]}};
  }}});
  const {H,h}=slice(context('pdf',doc,{CurrentViewPageIndex:2}));
  assert.deepEqual(reads,[]);
  const sources=H.pictures(h.slide);
  assert.equal(sources.partial,true);
  assert.deepEqual([...sources.list],[2,3,4,5,6,7]);
  assert.deepEqual(reads,[]);
  assert.equal(H.picture(h.slide,0),'');
  assert.equal(H.picture(h.slide,sources.list[0]),'YWJjZA==');
  assert.deepEqual(reads,[1]);
  assert.equal(H.scanBlocks(['A foreign key references','the primary key of another table.']).length,1);
  const labels=['Databases','Export','More','mysql','information_schema','phpmyadmin','Enable foreign key checks','Go'];
  assert.deepEqual(Array.from(H.scanBlocks(labels)),labels);
});
for(const component of ['wps','pdf']){
  test(component+' ribbon uses the active document and component settings, reopens and falls back to a WPS dialog',()=>{
    const c=context(component,{Name:'One.'+(component==='wps'?'docx':'pdf')},{}),a=c.Application;
    const timers=[],events={},panes=[],dialogs=[];
    const prefix='studylens.'+component+'.';
    c.storage.set('studylens.wpp.auto','0');
    c.document={location:{href:'file:///test/index.html'}};
    c.setTimeout=cb=>timers.push(cb);c.clearTimeout=()=>{};
    c.setInterval=cb=>{c.periodic=cb};
    a.ApiEvent={AddApiEventListener:(event,cb)=>{events[event]=cb}};
    a.CreateTaskPane=(url,title)=>{
      assert.match(url,/^file:\/\/\/test\/panel\.html\?mode=read&host=/);
      assert.equal(title,'StudyLens');
      const obj={ID:panes.length+1};panes.push(obj);return obj;
    };
    a.GetTaskPane=id=>panes[id-1];
    a.ShowDialog=(url,title)=>dialogs.push({url,title});
    const flush=()=>timers.splice(0).forEach(fn=>fn());
    vm.runInContext(fs.readFileSync(path.resolve(__dirname,'../src/main.js'),'utf8'),c);
    c.StudyLensLoad();c.StudyLensLoad();flush();
    assert.equal(panes.length,1);assert.equal(panes[0].Visible,true);
    c.StudyLensAction({Id:'slTerms'});
    const key=[...c.storage.keys()].find(k=>k.startsWith(prefix+'command.'));
    assert.equal(JSON.parse(c.storage.get(key)).mode,'terms');
    assert.equal(c.storage.has('studylens.wpp.vocab'),false);
    panes[0].Visible=false;events.WindowActivate();flush();c.periodic?.();
    assert.equal(panes[0].Visible,false);
    a.ActiveDocument={Name:'Two'};events.DocumentOpen();flush();
    assert.equal(panes[0].Visible,true);assert.equal(panes.length,1);
    c.storage.set(prefix+'auto','0');panes[0].Visible=false;
    a.ActiveDocument={Name:'Three'};events.DocumentOpen();flush();c.periodic?.();
    assert.equal(panes[0].Visible,false);
    c.StudyLensAction({Id:'slRead'});assert.equal(panes[0].Visible,true);
    c.StudyLensAction({Id:'slWindow'});assert.match(dialogs[0].url,/panel\.html\?mode=read&dialog=1/);
    assert.equal(dialogs[0].title,'StudyLens · Read');
    a.GetTaskPane=()=>null;a.CreateTaskPane=()=>{throw Error('no pane')};
    c.StudyLensAction({Id:'slSaved'});assert.match(dialogs[1].url,/mode=saved&dialog=1/);
  });
}
