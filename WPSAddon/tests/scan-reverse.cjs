'use strict';
// No WPS or screen permission needed. The two scan pages are rendered by
// PDFKit. Fixed text pairs and hand-checked boxes are independent of Vision.
const {execFileSync}=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),
  vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
process.chdir(path.resolve(__dirname,'..'));
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'studylens-scan-'));
const read=f=>fs.readFileSync(f,'utf8');
const ctx=vm.createContext({StudyLensComponent:'pdf',
  StudyTerms:read('../Resources/Terms.txt').split(/\r?\n/).filter(s=>s&&!s.startsWith('#')).map(s=>s.split('|'))});
ctx.window=ctx;
for(const f of ['src/host.js','hosts/document.js','src/language.js','src/linkage.js'])
  vm.runInContext(read(f),ctx,{filename:f});
const {Slides:H,Language:L,Linkage:A}=ctx;
// English, Chinese, and expected extents in the 725 x 493.5 point image.
const pages=[
  [
    ['DATABASE SYSTEMS'],['Keys in a relational database'],
    ['A primary key uniquely identifies each row in a table.','一个主键在表中唯一标识每行。',
      {'主键':[62,158,155,175],'唯一标识':[161,158,304,175],'表':[422,158,461,171]}],
    ['A foreign key references the primary key of another table.','一个外键引用了另一个表的主键。',
      {'外键':[61,193,150,210],'主键':[277,193,369,210],'另一个':[395,193,456,207]}],
    ['Enrolments'],['Students'],['StudentID'],['Module'],['Name']
  ],[
    ['COMPUTER SYSTEMS'],['Process synchronization'],
    ['A process may enter the critical section only if it holds the lock.','一个进程只有在持有锁时才能进入临界区。',
      {'进程':[62,161,124,175],'进入':[169,158,210,171],'临界区':[246,158,359,171],'持有锁':[432,158,541,171]}],
    ['Mutual exclusion protects a shared resource.','互斥保护共享资源。',
      {'互斥':[45,193,178,207],'共享资源':[269,193,399,207]}],
    ['Process A'],['Lock','锁',{'锁':[354,322,390,335]}],
    ['Critical section','临界区',{'临界区':[527,322,645,335]}],['Process B'],['Waiting']
  ]
];
try{
  const binary=path.join(tmp,'scan-reverse');
  execFileSync('swiftc',['-O','-swift-version','5','native/WordMap.swift','tests/ScanReverse.swift','-o',binary]);
  const maps=JSON.parse(execFileSync(binary,process.argv.slice(2,3),{encoding:'utf8'}));
  let checked=0,maxError=0;
  assert.equal(maps.length,10);
  for(const {page,zoom,keys,breaks,rects} of maps){
    const source=pages[page-1],rows=L.sentences(H.scanBlocks(source.map(s=>s[0])),'StudyLens-Scan.pdf','auto');
    const map=A.match(A.anchors(rows,true),keys,breaks);
    for(const [text,zh,expect] of source){
      if(!expect)continue;
      const n=rows.findIndex(r=>r.text===text);
      assert.ok(n>=0,text);
      for(const [label,box] of Object.entries(expect)){
        const where='p'+page+' x'+zoom+' '+text+' -> '+label;
        const term=L.align(rows[n],zh).find(p=>zh.slice(p.start,p.stop)===label);
        assert.ok(term,where);
        const ids=Array.from(map.band(n,term,true).strong);
        assert.equal(ids.length,term.end-term.first,where);
        const actual=box.map((_,axis)=>(axis<2?Math.min:Math.max)(...ids.map(i=>rects[i][axis])));
        const err=Math.max(...box.map((v,i)=>Math.abs(actual[i]-v)));
        assert.ok(err<=4,where+' '+actual.join(','));
        maxError=Math.max(err,maxError);checked++;
      }
    }
    console.log('Scan page',page,'zoom',zoom,'verified');
  }
  assert.equal(checked,70);
  console.log(checked,'reverse term boxes matched. Maximum edge difference in PDF points:',maxError.toFixed(2));
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
