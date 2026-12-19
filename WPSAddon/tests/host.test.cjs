const {test}=require('node:test'),assert=require('node:assert/strict');
const {getContext}=require('./smoke.cjs');
const list=items=>({Count:items.length, Item:i=>items[i-1]});
function text(s,y=0){return {Type:17,Top:y,Left:50,HasTextFrame:-1,TextFrame:{TextRange:{Text:s}}}}
function setup(){
 const c=getContext();
 const slides=[{SlideIndex:1,Shapes:list([text('Body.',50),text('Introduction',2)])},{SlideIndex:2,Shapes:list([text('Page two',30)])}];
 const doc={Name:'Lecture.pptx',Slides:list(slides)};
 let page=0;
 c.Application={ActivePresentation:doc,ActiveWindow:{View:{get Slide(){return slides[page]},GotoSlide:n=>page=n-1},Selection:{Type:1}}};
 c.load('host.js');return c;
}
test('follows active slide, preserves source and handles selection fallback',()=>{
 const c=setup(),H=c.Slides;
 const original=JSON.stringify(c.Application.ActivePresentation);
 let page=H.current();
 assert.equal(page.index,1);assert.equal(page.total,2);
 const got=H.readSlide(page.slide);
 assert.deepEqual([...got.blocks],['Introduction','Body.']);
 H.go(page.win,2);assert.equal(H.current().index,2);
 assert.equal(original,JSON.stringify(c.Application.ActivePresentation));
 c.Application.ActiveWindow.View={};
 c.Application.ActiveWindow.Selection={SlideRange:{SlideIndex:2}};
 assert.equal(H.current().index,2);
 delete c.Application.ActivePresentation;
 assert.equal(H.current().error,'document');
 delete c.Application;
 assert.equal(H.current().error,'host');
});
test('grouped text, tables, hidden shapes, pictures and bounds',()=>{
 const H=setup().Slides;
 const group={Type:6,GroupItems:list([text('Grouped A',3),text('Grouped B',4)])};
 const table={Type:19,Top:12,Table:{Rows:{Count:2},Columns:{Count:2},Cell:(r,c)=>({Shape:text('row '+r+' col '+c)})}};
 const got=H.readSlide({Shapes:list([{Type:13},{...text('secret'),Visible:0},table,group,text('中文跳过')])});
 assert.deepEqual([...got.blocks],['Grouped A','Grouped B','row 1 col 1   |   row 1 col 2','row 2 col 1   |   row 2 col 2']);
 assert.equal(got.tableCells[0],null);
 assert.deepEqual([...got.tableCells[2]],['row 1 col 1','row 1 col 2']);
 assert.equal(got.images,1);
 const large=H.readSlide({Shapes:list(Array.from({length:300},()=>text('Some text')))});
 assert.ok(large.truncated);assert.ok(large.blocks.length<=200);
});
test('caret without dragging a selection',()=>{
 const H=setup().Slides;
 const all='A foreign key references the primary key of another table.';
 const range={Start:5,Length:0,Text:'',Parent:{TextRange:{Text:all}}};
 const p=H.caret({Selection:{Type:3,TextRange:range}});
 assert.equal(p.start,4);assert.equal(p.all,all);
});
test('autostart reuses a mocked task pane and respects opt-out',()=>{
 const c=setup(), store=new Map(),pending=[],handlers={};let count=0,pane;
 c.document={location:{href:'file:///jsaddons/StudyLensWPP_1.0.0/index.html'}};
 const a=c.Application;
 a.PluginStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};
 a.ApiEvent={AddApiEventListener:(e,f)=>handlers[e]=f};
 a.CreateTaskPane=(url)=>{assert.match(url,/panel\.html\?mode=read/);return pane={ID:++count}};
 a.GetTaskPane=id=>id===count?pane:null;
 c.setTimeout=fn=>pending.push(fn);c.clearTimeout=()=>{};
 c.load('main.js');
 c.StudyLensLoad();pending.splice(0).forEach(fn=>fn());
 assert.equal(pane.Visible,true);assert.equal(count,1);
 c.StudyLensAction({Id:'slTerms'});assert.equal(count,1);
 const command=[...store.keys()].find(k=>k.startsWith('studylens.wpp.command.'));
 assert.equal(JSON.parse(store.get(command)).mode,'terms');
 pane.Visible=false;
 handlers.WindowActivate();pending.splice(0).forEach(fn=>fn());
 assert.equal(pane.Visible,false,'keep manually closed panes hidden on the same deck');
 handlers.PresentationClose(a.ActivePresentation);
 handlers.PresentationOpen();pending.splice(0).forEach(fn=>fn());
 assert.equal(pane.Visible,true,'a reopened deck can auto-open the pane');
 assert.equal(count,1);
 const c2=setup();
 c2.document=c.document;c2.Application=a;c2.setTimeout=c.setTimeout;c2.clearTimeout=c.clearTimeout;
 c2.load('main.js');c2.StudyLensLoad();pending.splice(0).forEach(fn=>fn());
 assert.equal(count,2,'a separate ribbon context gets its own pane');
 store.set('studylens.wpp.auto','0');pane.Visible=false;
 a.ActivePresentation.Name='Another.pptx';handlers.PresentationOpen();pending.splice(0).forEach(fn=>fn());
 assert.equal(pane.Visible,false);
 c2.StudyLensAction({Id:'slRead'});assert.equal(pane.Visible,true);
});
