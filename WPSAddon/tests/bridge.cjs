// Integration check for the already-running, local menu-bar app. Never starts
// WPS or touches a personal file. All inputs below are synthetic test strings.
const assert=require('node:assert/strict');
const {getContext}=require('./smoke.cjs');
const c=getContext();
const helper={hidden:true},message={};
Object.assign(c,{
  WebAssembly:undefined, AbortController, Event,
  Slides:{api:()=>({}),visible:()=>true},
  document:{getElementById:id=>id==='helper'?helper:message},
  fetch:(url,opts)=>{
    const dest=new URL(url);
    assert.equal(dest.protocol,'http:');
    assert.equal(dest.hostname,'127.0.0.1');
    assert.ok(['/v1/ready','/v1/translate','/v1/word'].includes(dest.pathname));
    assert.equal(dest.search,'');
    assert.equal(opts.redirect,'error');
    assert.equal(opts.credentials,'omit');
    return fetch(url,{...opts,headers:{...opts.headers,Origin:'null'}});
  }
});
for(const f of ['terms.js','language.js','native-link.js','native.js'])c.load(f);
const engine=c.LocalModel,L=c.Language;
const prompts=[
  ['SOE101','A foreign key references the primary key of another table.',/外键.*主键/],
  ['CSI101','A process may enter the critical section only if it holds the lock.',/进程.*只有.*持有锁.*临界区/],
  ['SOE104','Method overloading allows different parameter lists.',/方法重载.*参数列表/],
  ['ADS102','Calculate the sample mean and the standard deviation.',/样本均值.*标准差/],
  ['ADS102','The sample mean is an unbiased estimator of the population mean.',/样本均值.*总体均值.*无偏估计量/],
  ['SOE101','A unique key may contain null values.',/唯一键.*空值/],
  ['SOE104','A class can implement multiple interfaces.',/类.*实现.*接口/],
  ['ADS102','Calculate the test statistic.',/检验统计量/],
  ['CSI101','A thread cannot enter the critical section unless it holds the lock.',/线程.*不.*临界区.*除非.*持有锁/],
  ['CSI101','Register for the exam.',/报名.*考试/],
  ['CSI101','A register stores a value.',/寄存器/],
  ['CSI101','A page table maps virtual addresses to physical addresses.',/页表.*虚拟地址.*物理地址/],
  ['SOE104','Override the method in the subclass.',/重写.*子类.*方法/],
  ['SOE104','The index starts at zero.',/下标/],
  ['SOE101','An index can speed up a query.',/索引.*查询/],
  ['SOE101','The transaction cannot be committed unless all constraints are satisfied.',/除非.*约束.*事务.*提交/],
  ['SOE101','Click on my_table to see its new content.',/my_table.*内容/],
  ['ADS102','A graph consists of vertices and edges.',/图.*顶点.*边(?!缘)/],
  ['ADS102','The sample variance is not necessarily zero.',/样本方差.*不一定/]
];
async function verify(){
  const readyStart=performance.now();
  await engine.wake();
  assert.ok(helper.hidden);
  console.log('Matching local engine ready in',Math.round(performance.now()-readyStart),'ms');
  const rows=prompts.map(([course,text])=>L.sentences([text],course+'_test.pptx','auto')[0]);
  const start=performance.now();
  const output=await L.translateRows(rows,engine.translate);
  for(let i=0;i<prompts.length;i++){
    console.log(rows[i].tag, prompts[i][1],output[i]);
    assert.match(output[i],prompts[i][2]);
    assert.equal(L.warning(rows[i].text,output[i]),'');
    assert.doesNotMatch(output[i],/机车|\bX\d+/);
  }
  console.log(prompts.length,'sentences with terminology checks in',Math.round(performance.now()-start),'ms');
  const table=[
    ['Key Time Point','Request'],
    ['The first 10 minutes','Visitors are not allowed to leave the exam room'],
    ['The last 25 minutes','Students could submit the answers and leave'],
    ['This is a 70-min exam','Students are not allowed to use the washroom.']
  ];
  const ex=L.sentences(table.map(t=>t.join('   |   ')),'ADS102_test.pptx','auto',table);
  const cells=await L.translateRows(ex,engine.translate);
  console.log('Table translations',...cells);
  assert.equal(cells[0],'关键时间点 ｜ 要求');
  assert.match(cells[1],/前 10 分钟 ｜ .*不.*离开考场/);
  assert.match(cells[2],/最后 25 分钟 ｜ .*提交答案/);
  assert.match(cells[3],/70 分钟 .*不.*洗手间/);
  const word=await engine.dictionary('eventually');
  assert.match(word.zh,/最终/);assert.match(word.ipa,/^\/.+\/$/);
  console.log('Local dictionary eventually',word.zh,word.ipa);
  console.log('All bridge checks passed');
}
verify().catch(err=>{console.error('Bridge check failed:',err.name,err.message);process.exitCode=1})
  .finally(()=>engine?.release());
