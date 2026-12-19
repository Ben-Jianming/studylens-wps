// Simulate the panel's event loop without opening WPS or using personal data.
// Only nodes and DOM methods used by panel.js are represented here.
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {test}=require('node:test'),assert=require('node:assert/strict');
const read=f=>fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
class View {
  constructor(tag='div',text=''){
    this.tag=tag;this.dataset={};this.children=[];this.textContent=text;this.attrs={};
    this.classList={toggle(){},add(){},remove(){}};
  }
  append(...nodes){nodes.forEach(n=>{n.parent=this;this.children.push(n)})}
  replaceChildren(...nodes){this.children=[];this.append(...nodes)}
  setAttribute(k,v){this.attrs[k]=v}
  addEventListener(){}
  all(){return this.children.flatMap(e=>[e,...e.all()])}
  get words(){return [this,...this.all()].map(e=>e.textContent).join('')}
  querySelectorAll(q){return this.all().filter(e=>q==='[data-row="'+e.dataset.row+'"]'||(e.className&&q==='.'+e.className))}
  querySelector(q){return this.querySelectorAll(q)[0]}
  closest(q){return this.tag===q?this:this.parent?.closest(q)}
  scrollIntoView(){}
}
function setup(){
  const views=new Map(),listeners={},settings=new Map();
  const get=id=>{if(!views.has(id))views.set(id,new View());return views.get(id)};
  let page=1,pictures=0,calls=0,next,interval,translations=0;
  const text=['','A process may enter the critical section only if it holds the lock.'];
  const doc={Name:'practice.pdf',PageCount:2,PageText:n=>text[n],
    Pages:{Item:n=>({Text:text[n-1],Images:{Count:1,Item:i=>({GetBase64(){
      assert.equal(i,1);assert.equal(n,1);pictures++;return 'YWJjZA==';
    }})}})}};
  const c=vm.createContext({
    StudyLensComponent:'pdf',StudyTerms:read('../Resources/Terms.txt').split(/\r?\n/).filter(s=>s&&!s.startsWith('#')).map(s=>s.split('|')),
    Application:{ActiveDocument:doc,ActiveWindow:{get CurrentViewPageIndex(){return page},GoToPage:n=>{page=n}},
      PluginStorage:{getItem:k=>settings.get(k),setItem:(k,v)=>settings.set(k,v)}},
    document:{getElementById:get,createElement:t=>new View(t),createTextNode:s=>new View('text',s),body:new View('body'),addEventListener(){}},
    addEventListener:(name,fn)=>listeners[name]=fn,
    URLSearchParams,location:{search:'?host=mock'},setTimeout,clearTimeout,
    setInterval:fn=>{interval=fn},clearInterval(){},
    LocalModel:{release(){},translate:async lines=>{translations++;return lines.map(s=>s.includes('critical')?'一个进程只有在持有锁时才能进入临界区。':'一个外键引用了另一个表的主键。')},
      readImage:async data=>{assert.equal(data,'YWJjZA==');calls++;return new Promise(resolve=>{next=resolve})}}
  });
  c.window=c;
  for(const f of ['src/language.js','src/host.js','hosts/document.js','src/panel.js'])vm.runInContext(read(f),c,{filename:f});
  return {get,load:()=>get('scan').onclick(),refresh:()=>interval(),turn:n=>{page=n;interval()},
    finish:()=>next(['A foreign key references the primary key of another table.']),
    close:()=>listeners.pagehide(),counts:()=>({pictures,calls,translations})};
}
const idle=()=>new Promise(resolve=>setImmediate(resolve));
test('The image button is explicit, course changes retain a scan, and returning from terms restores the text tab',async()=>{
  const x=setup(),v=x.get;
  try{
    assert.deepEqual(x.counts(),{pictures:0,calls:0,translations:0});
    assert.match(v('list').words,/scan/i);
    const pending=x.load();
    assert.equal(v('scan').textContent,'Cancel scan');
    x.finish();await pending;await idle();
    assert.match(v('list').words,/foreign key/);assert.match(v('list').words,/主键/);
    assert.equal(v('scan').textContent,'Text layer');
    v('course').value='db';v('course').onchange();await idle();
    assert.equal(x.counts().pictures,1);
    assert.match(v('list').words,/foreign key/);assert.equal(v('courseName').textContent,'Databases');
    v('terms').onclick();assert.equal(v('terms').attrs['aria-pressed'],'true');
    await x.load();assert.equal(v('read').attrs['aria-pressed'],'true');
    assert.match(v('list').words,/scan/i);assert.equal(v('scan').textContent,'Scan page');
  }finally{x.close()}
});
test('Delayed image results cannot overwrite another page, a cancellation, or a closed pane',async()=>{
  for(const action of ['navigate','cancel','close']){
    const x=setup(),v=x.get;
    const pending=x.load();
    if(action==='navigate')x.turn(2);
    else if(action==='cancel')await x.load();
    else x.close();
    x.finish();await pending;await idle();
    assert.doesNotMatch(v('list').words,/foreign key|外键/);
    if(action==='navigate'){
      assert.equal(v('counter').textContent,'2 / 2');
      assert.match(v('list').words,/临界区/);
    }
    if(action!=='close'){
      assert.equal(v('scan').textContent,'Scan page');
      x.close();
    }
  }
});
