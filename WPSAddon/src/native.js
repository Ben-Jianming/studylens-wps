/* The pane only talks to the paired loopback endpoint. Never put document text or credentials in a URL. */
(function(g){
  'use strict';
  const link=g.StudyLensLink;
  delete g.StudyLensLink;
  if(!link || !g.Slides.api())return;
  if(!/^http:\/\/127\.0\.0\.1:\d{4,5}$/.test(link.endpoint))return;
  const helper=document.getElementById('helper');
  const message=document.getElementById('helperMessage');
  let pending=null,alive=true,imageReader=false,hasPane=false,checked=0;
  async function call(path,payload){
    const ctrl=new AbortController();
    const handle=setTimeout(()=>ctrl.abort(),path==='reader'?2300:payload?22000:1050);
    const opts={method:payload?'POST':'GET',headers:{'X-StudyLens':payload?link.key:'check'},
        credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',signal:ctrl.signal};
    if(payload){opts.headers['Content-Type']='application/json';opts.body=JSON.stringify(payload)}
    try{
      const r=await fetch(link.endpoint+'/v1/'+path,opts);
      if(!r.ok)throw Error('native-'+r.status);
      return await r.json();
    }finally{clearTimeout(handle)}
  }
  async function ready(){
    try{
      const r=await call('ready');
      const valid=r.engine==='studylens'&&r.proof===link.proof;
      imageReader=valid&&r.imageReader===true;
      hasPane=valid&&r.reader===true;
      checked=valid?Date.now():0;
      return valid;
    }catch(_){return false}
  }
  async function connect(){
    if(await ready()){helper.hidden=true;return}
    if(!alive)throw Error('closed');
    message.textContent='Open StudyLens for WPS in Applications. Translations will resume automatically.';
    helper.hidden=false;
    watchForEngine();
    throw Error('native-offline');
  }
  let recovery=0;
  function watchForEngine(){
    if(recovery||!alive)return;
    recovery=setTimeout(async()=>{
      recovery=0;
      if(!alive||helper.hidden)return;
      if(g.Slides.visible()&&await ready()){
        helper.hidden=true;
        g.dispatchEvent(new Event('studylens-ready'));
      }else watchForEngine();
    },2500);
  }
  function wake(){
    if(!pending)pending=connect().finally(()=>{pending=null});
    return pending;
  }
  async function translate(lines,subjects=lines.map(()=>'general')){
    await wake();
    if(!alive)throw Error('closed');
    let r;
    try{r=await call('translate',{lines,subjects})}
    catch(error){await wake();throw error}
    if(!Array.isArray(r.lines)||r.lines.length!==lines.length||r.lines.some(v=>typeof v!=='string'))throw Error('invalid');
    return r.lines;
  }
  async function dictionary(word){
    if(!/^[A-Za-z][A-Za-z'’-]{0,79}$/.test(word))return null;
    await wake();
    if(!alive)return null;
    const answer=await call('word',{word});
    return answer&&typeof answer.zh==='string'&&answer.zh?answer:null;
  }
  async function readImage(image){
    if(g.StudyLensComponent!=='pdf'||!image||image.length>8*1024*1024)throw Error('image-invalid');
    await wake();
    if(!alive||!imageReader)throw Error('image-reader-missing');
    const r=await call('read-image',{image});
    if(!Array.isArray(r.lines)||r.lines.length>160||r.lines.some(s=>typeof s!=='string'||s.length>600))
      throw Error('image-invalid');
    return r.lines;
  }
  async function reader(request){
    if(!alive)return {state:'closed'};
    if(Date.now()-checked>6000&&!await ready())return {state:'unavailable'};
    if(!hasPane||!alive)return {state:'unavailable'};
    try{return await call('reader',request)}
    catch(_){checked=0;return {state:'delayed'}}
  }
  const release=()=>{alive=false;clearTimeout(recovery);};
  g.LocalModel={translate,dictionary,readImage,reader,wake,release,diagnosis:e=>/^native-\d+$/.test(e.message)?e.message:'The local engine is unavailable.'};
})(window);
