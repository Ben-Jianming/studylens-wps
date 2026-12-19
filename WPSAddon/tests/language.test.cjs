const {test}=require('node:test'), assert=require('node:assert/strict');
const {getContext,translate}=require('./smoke.cjs');
function load(){
 const c=getContext();c.load('terms.js');c.load('language.js');return c;
}
const cases=[
 ['A foreign key references the primary key of another table.', 'db', ['外键','主键'],['外键','引用','主键','表']],
 ['A process may enter the critical section only if it holds the lock.', 'os',['进程','只有','持有锁','临界区'],['临界区','进程','只有…才…','持有锁']],
 ['Method overloading allows different parameter lists.', 'java',['方法重载','参数列表'],['方法重载','参数列表']],
 ['Calculate the sample mean and the standard deviation.', 'math',['样本均值','标准差'],['样本均值','标准差']],
 ['Which of the following statements is not necessarily true?', 'general',['不一定'],['不一定','正确的、成立的']],
 ['A thread cannot enter the critical section unless it holds the lock.', 'os',['线程','持有锁','除非','临界区'],['临界区','线程']]
];
test('course judgment, terms and sentence boundaries',()=>{
 const {Language:L}=load();
 for(const [text,tag,,meanings] of cases){
    const lines=L.sentences([text],'StudyLens-WPS.pptx','auto');
    assert.equal(lines.length,1);assert.equal(lines[0].tag,tag);
    for(const meaning of meanings)assert.ok(L.glossary(lines).some(x=>x.zh===meaning),meaning);
 }
 assert.equal(L.split('Use e.g. 3.14 as the value. Find the mean.').length,2);
 assert.equal(L.split('Question 1\r\nChoose at least two options.\vFind the probability.').length,3);
 assert.equal(L.split('成绩：90').length,0);
 assert.ok(L.warning('It is not necessarily true.','这个陈述成立。'));
 assert.ok(!L.warning('Only if it holds the lock.','只有它持有锁才行。'));
 assert.equal(L.literal('public class Box {','java'),'public class Box {');
});
test('terms cover the whole phrase, honor single-word requests and punctuation',()=>{
 const {Language:L}=load();
 const [s]=L.sentences([cases[0][0]],'','db');
 for(const [i,zh] of [[1,'外键'],[2,'外键'],[3,'引用'],[5,'主键'],[6,'主键']])assert.equal(L.lookup(s,i).zh,zh);
 assert.equal(L.lookup(s,2,true).zh,'键');
 const [t]=L.sentences(['Foreign, key.'],'test','db');
 assert.notEqual(L.lookup(t,0).zh,'外键');
 const [p]=L.sentences(['A computer must process data.'],'CSI101','auto');
 assert.equal(L.lookup(p,3).zh,'处理');
 const exam=L.sentences(['Choose the answer if and only if all conditions hold.'],'','auto')[0];
 assert.equal(L.lookup(exam,6).zh,'当且仅当');
});
test('single-click caret on a repeated sentence, a table cell, or a hidden word',()=>{
 const {Language:L}=load();
 const all='A foreign key.    A foreign key.';
 const rows=L.sentences([all],'SOE101_lecture.pptx','auto');
 const hit=L.atCaret(rows,{all,start:all.lastIndexOf('foreign')+3});
 assert.equal(L.lookup(rows[hit.n],hit.i).zh,'外键');
 assert.equal(L.atCaret(rows,{all:'',start:0}),null);
 const cells=['The first 45 minutes','Students are not allowed to leave the exam room'];
 const table=L.sentences([cells.join('   |   ')],'ADS102_test.pptx','auto',[cells]);
 const position=L.atCaret(table,{all:cells[1],start:cells[1].indexOf('allowed')+1});
 assert.equal(L.lookup(table[0],position.i).zh,'不允许');
 assert.equal(L.lookup(table[0],position.i,true).zh,'允许、使得');
 assert.equal(L.course('Week_3_ADS102_lecture.pptx'),'math');
 assert.equal(L.course('SOE104_Lecture_5.pptx'),'java');
});
test('table headers, times and requirements stay separate, code is not split',async()=>{
 const {Language:L}=load();
 const table=[['Key Time Point','Request'],['The last 20 minutes','Students are not allowed to leave the exam room'],
   ['The first 5 minutes','Students could submit the answers and leave'],['This is a 75-min exam','10:30']];
 const rows=L.sentences(table.map(a=>a.join('   |   ')),'ADS102_exam.pptx','auto',table);
 assert.equal(rows.length,4);
 const out=await L.translateRows(rows,async(lines)=>{
  assert.equal(lines.length,3);
  assert.ok(lines.every(l=>!l.includes('|')));
  return ['学生不得离开考试室','学生可以提出答案并离开','这是75分的考试'];
 });
 assert.deepEqual([...out],['关键时间点 ｜ 要求','最后 20 分钟 ｜ 学生不得离开考场','前 5 分钟 ｜ 学生可以提交答案并离开','考试时长为 75 分钟 ｜ 10:30']);
 assert.equal(L.literal('In-Class Test 3 for CSI101','os'),'CSI101 第 3 次随堂测验');
 assert.equal(L.literal('45 minutes after start time','math'),'开始 45 分钟后');
 assert.equal(L.sentences(['a || b   |   c'],'SOE104','auto')[0].cells,undefined);
 const many=Array.from({length:16},(_,i)=>'Lecture '+i);
 const sizes=[];
 const parts=await L.translateRows(L.sentences([many.join('   |   ')],'','auto',[many]),async lines=>{sizes.push(lines.length);return lines.map(l=>'第'+l.slice(8)+'讲')});
 assert.deepEqual(sizes,[6,6,4]);
 assert.equal(parts[0].split(' ｜ ').length,16);
});
test('technical vocabulary and safe fallback for damaged markers',async()=>{
 const {Language:L}=load();
 const sentence='The sample mean is an unbiased estimator of the population mean.';
 assert.equal(L.polish(sentence,'样本均值是对人口平均值的无偏见估计。','math'),'样本均值是对总体均值的无偏估计量。');
 assert.equal(L.polish('A class implements an interface.','一个类执行一个接口。','java'),'一个类实现一个接口。');
 assert.equal(L.polish('Each row has a unique key.','每排有一个独特的键。','db'),'每行有一个唯一键。');
 const rows=L.sentences([sentence],'','math');
 for(const bad of ['X1型是X3型的X2型电力机车。','X1是X2的X2。','X1是X3的X2，42。','X1是X3的X20。']){
   let i=0;
   const result=await L.translateRows(rows,async()=>[i++===0?'初始译文。':bad]);
   assert.equal(i,2);assert.equal(result[0],'初始译文。');
 }
 const ok=await L.translateRows(rows,async lines=>[lines[0].includes('X1')?'X1是X3的X2。':'初始译文。']);
 assert.equal(ok[0],'样本均值是总体均值的无偏估计量。');
 assert.ok(L.warning('Do not leave before 10:30.','10:30 之前可以离开。'));
 assert.ok(L.warning('Submit in 15 minutes.','五分钟内提交。'));
});
test('packaged model preserves local terminology across repeated requests',
     {skip:!process.env.STUDYLENS_OUTPUT},()=>{
 const c=load(), L=c.Language;
 const requests=cases.map(([text,domain])=>({texts:[text],domain}));
 requests.push({texts:['A lock protects a shared resource from concurrent access.'],domain:'os'},
               {texts:['The probability of an impossible event is zero.'],domain:'math'});
 for(let n=0;n<8;n++)requests.push(requests[0]);
 const responses=translate(requests);
 assert.equal(responses.length,requests.length);
 for(let i=0;i<cases.length;i++){
   const [source,tag,terms]=cases[i];
   const zh=L.polish(source,responses[i][0],tag);
   for(const sub of terms)assert.ok(zh.includes(sub),zh+' missing '+sub);
 }
 assert.ok(responses[cases.length][0].includes('共享资源'));
 assert.ok(responses[cases.length+1][0].includes('概率'));
 for(const r of responses.slice(-8))assert.deepEqual(r,responses[0]);
});
