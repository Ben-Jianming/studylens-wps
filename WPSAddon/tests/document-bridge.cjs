'use strict';
// Packaged Writer/PDF readers against the real local engine. The two active
// documents are synthetic JS objects. WPS UI coverage is logged separately.
const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const dir=process.env.STUDYLENS_ADDINS;
assert.ok(dir, 'Run tools/verify.py to create an isolated WPS add-in directory.');
const read=file=>fs.readFileSync(file,'utf8');
const xml=read(path.join(dir,'publish.xml'));
assert.equal((xml.match(/name="StudyLensWPP" type="wpp"/g)||[]).length,1);
function packageFor(component,doc,view){
  const type=component==='PDF'?'pdf':'wps';
  const entry=new RegExp('name="StudyLens'+component+'" type="'+type+'" url="(StudyLens'+component+'_[0-9.]+)"');
  const hit=xml.match(entry);
  assert.ok(hit,'Missing component '+component);
  const base=path.join(dir,hit[1]);
  const panel=read(path.join(base,'panel.html')),ribbon=read(path.join(base,'ribbon.xml'));
  assert.equal(panel.includes('id="scan"'),type==='pdf');
  assert.equal(panel.includes('src="document.js"'),true);
  assert.equal(panel.includes('src="engine.js"'),false);
  assert.match(panel,/connect-src http:\/\/127\.0\.0\.1:\d+;/);
  assert.doesNotMatch(panel,/Open with presentations|Reading slide/);
  assert.match(ribbon,/label="StudyLens"/);
  assert.match(ribbon,/label="Pop out"/);
  for(const tag of panel.matchAll(/(?:src|href)="([^"]+)"/g)){
    assert.ok(/^[\w./-]+$/.test(tag[1])&&!tag[1].includes('..'));
    assert.ok(fs.existsSync(path.join(base,tag[1])));
  }
  const requests=[];
  const c=vm.createContext({
    Application:{ActiveDocument:doc,ActiveWindow:view},
    location:{search:''},document:{getElementById:()=>({hidden:true})},
    setTimeout,clearTimeout,AbortController,URLSearchParams,Event,WebAssembly,
    fetch:(url,opts)=>{
      const u=new URL(url);
      assert.equal(u.protocol,'http:');assert.equal(u.hostname,'127.0.0.1');
      assert.ok(['/v1/ready','/v1/translate','/v1/word','/v1/read-image','/v1/reader'].includes(u.pathname));
      assert.equal(u.search,'');assert.equal(opts.redirect,'error');assert.equal(opts.credentials,'omit');
      if(opts.body){
        const keys=Object.keys(JSON.parse(opts.body)).sort();
        const want={'/v1/word':['word'],'/v1/translate':['lines','subjects'],'/v1/read-image':['image'],
          '/v1/reader':['delay','doc','host','known','op','session','width']};
        assert.deepEqual(keys,want[u.pathname]);
        assert.equal(opts.body.includes('private-file-test'),false);
        assert.equal(opts.body.includes('private-neighbour'),false);
      }
      requests.push(u.pathname);
      return fetch(url,{...opts,headers:{...opts.headers,Origin:'null'}});
    }
  });
  c.window=c;
  const scripts=Array.from(panel.matchAll(/<script src="([^"]+)"/g),m=>m[1]);
  for(const name of scripts.filter(s=>s!=='panel.js')){
    vm.runInContext(read(path.join(base,name)),c,{filename:name});
  }
  assert.equal(c.StudyLensComponent,type);
  assert.ok(c.LocalModel&&c.Slides&&c.Language&&c.Linkage);
  const H=c.Slides,L=c.Language,model=c.LocalModel;
  function current(){
    const doc=H.current(),{slide,win,name,index}=doc,data=H.readSlide(slide);
    const rows=L.sentences(data.blocks,name,'auto',[],H.nearby(doc));
    const caret=H.caret(win,data);
    const hit=caret&&H.atCaret(rows,caret);
    const word=hit&&L.lookup(rows[hit.n],hit.i);
    return {rows,word,slide,index};
  }
  return {H,L,model,current,requests,link:c.Linkage};
}
async function verify(){
  const name='private-file-test';
  const text='A foreign key references the primary key of another table.\r';
  const writer=packageFor('Writer',Object.freeze({Name:name+'.docx',Content:{End:text.length},
    Range:(a,b)=>({Text:text.slice(a,b)})}),{Selection:{Start:text.indexOf('foreign')+1,Information:()=>1}});
  const sample='SQL keywords are case-insensitive.\nSELECT name FROM Students;';
  let page=1,readCount=0;
  const pdf=packageFor('PDF',Object.freeze({Name:name+'.pdf',PageCount:2,PageText:i=>[sample,''][i],
    Selection:{Text:()=>page===1?'insensitive':'',Range:{Item:()=>({PageIndex:0,StartIndex:sample.indexOf('insensitive')})}},
    Pages:{Item:i=>{
      assert.equal(i,2);
      return {Width:960,Height:540,Text:'',Images:{Count:1,Item:n=>{
        assert.equal(n,1);
        return {Width:960,Height:540,Top:0,Left:0,GetBase64:()=>{
          readCount++;
          return fs.readFileSync(process.env.STUDYLENS_SCAN_TEST).toString('base64');
        }};
      }}};
    }}
  }),{get CurrentViewPageIndex(){return page},GoToPage:n=>{page=n}});
  try{
    for(const item of [writer,pdf])await item.model.wake();
    const a=writer.current();
    assert.equal(a.word.zh,'外键');
    const w=await writer.L.translateRows(a.rows,writer.model.translate);
    assert.match(w[0],/外键.*主键/);
    console.log('Writer caret + whole sentence',a.word.zh,w[0]);
    await assert.rejects(()=>writer.model.readImage('invalid'),/image-invalid/);
    const b=pdf.current();
    assert.equal(b.word.zh,'不区分大小写');
    const out=await pdf.L.translateRows(b.rows,pdf.model.translate);
    assert.match(out[0],/不区分大小写/);
    assert.equal(out[1],'SELECT name FROM Students;');
    console.log('PDF selection + whole sentence + verbatim SQL',b.word.zh,...out);
    assert.equal(pdf.H.go(b.slide,2),true);
    const scan=pdf.current();
    assert.equal(scan.rows.length,0);assert.equal(readCount,0);
    assert.equal(pdf.requests.includes('/v1/read-image'),false);
    assert.equal(writer.requests.includes('/v1/read-image'),false);
    if(process.env.STUDYLENS_SCAN_TEST){
      const files=pdf.H.pictures(scan.slide);
      assert.equal(files.list.length,1);assert.equal(readCount,0);
      const lines=await pdf.model.readImage(pdf.H.picture(scan.slide,files.list[0]));
      assert.equal(readCount,1);
      const rows=pdf.L.sentences(pdf.H.scanBlocks(lines),'SOE101','auto').filter(r=>/A foreign key/i.test(r.text));
      assert.equal(rows.length,1);
      const translations=await pdf.L.translateRows(rows,pdf.model.translate);
      assert.match(translations[0],/外键.*主键/);
      assert.equal(pdf.requests.filter(k=>k==='/v1/read-image').length,1);
      console.log('Opt-in image reader + whole sentence',rows[0].text,translations[0]);
    }else console.log('Image round-trip skipped (set STUDYLENS_SCAN_TEST to practice page 1 PNG)');
    const d=await pdf.model.dictionary('eventually');
    assert.match(d.zh,/最终/);
    console.log('Local dictionary',d.zh);
    const fallback={host:'pdf',session:'offline-bridge-test',op:'watch',doc:pdf.link.key(name+'.pdf'),delay:430,width:285,known:0};
    // A mismatching synthetic document must never receive a real page map.
    const safe=await pdf.model.reader(fallback);
    assert.ok(['permission','away','different','paused','unavailable'].includes(safe.state));
    assert.deepEqual(Object.keys(safe),['state']);
    console.log('Unrelated or unavailable foreground document',safe.state,'no coordinates or word map');
    let n=2;
    const test='The domain is finite.\nWhat is the domain?';
    const pages=['Relational databases private-neighbour',test,'SQL keywords private-neighbour',
      'Discrete mathematics private-neighbour',test,'Probability private-neighbour'];
    const adjacent=packageFor('PDF',{Name:name+'.pdf',PageCount:pages.length,PageText:i=>pages[i]},
      {get CurrentViewPageIndex(){return n}});
    try{
      for(const [page,term] of [[2,'值域'],[5,'定义域'],[2,'值域']]){
        n=page;
        const {rows}=adjacent.current();
        assert.equal(rows.length,2);
        const output=await adjacent.L.translateRows(rows,adjacent.model.translate);
        assert.equal(output[0],term+'是有限的。');
        assert.equal(output[1],'什么是'+term+'？');
        const [link]=adjacent.L.align(rows[1],output[1]);
        assert.equal(output[1].slice(link.start,link.stop),term);
        assert.equal(rows[1].words[link.first].key,'domain');
        console.log('Current page',n,'course',rows.subject.tag,output.join(' '));
      }
    }finally{adjacent.model.release()}
    console.log('Packaged document reader checks passed');
  }finally{writer.model.release();pdf.model.release()}
}
verify().catch(e=>{console.error(e.name,e.message);process.exitCode=1});
