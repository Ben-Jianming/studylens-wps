(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const H=window.Slides, L=window.Language, engine=window.LocalModel;
  const scanButton=$('scan'),scanMessage=$('scanState');
  let imageView=false,readingImages=false,scanGeneration=0,imageBlocks=null;
  const validModes=['read','terms','saved'];
  let mode='read', active=null, data=null, rows=[], terms=[], version=0, showing=null, pinned=false;
  const commandName='command.'+(new URLSearchParams(location.search).get('host')||'');
  let wordRequest=0, waitWord=0, refreshTimer=0, lastCaret='', lastCommand=H.get(commandName,'');
  let manual=H.get('course','auto'), bilingual=H.get('bilingual','1')!=='0';
  let hovering=H.get('hover','1')!=='0',neighbours=H.get('neighbours','1')!=='0';
  let dwell=Number(H.get('dwell','430')),bridgeState='',linked=null,fromBody=false;
  if(![250,430,750].includes(dwell))dwell=430;
  const docked=!location.search.includes('dialog=1');
  const bridge=window.Linkage?.connect({
    model:engine,host:H,
    enabled:()=>docked&&hovering&&mode==='read'&&!pinned&&$('config').hidden&&!readingImages?dwell:0,
    onState:state=>{if(state!==bridgeState){bridgeState=state;hint()}},
    onPage:()=>sync(),
    gloss:hit=>showing?.index===hit.n&&showing.word===hit.i&&intact(showing)?showing.zh:'',
    onBody:hit=>{
      if(pinned||mode!=='read')return;
      fromBody=true;
      inputWord(hit,false,false);
      linkRow(hit.n);
      scrollWord();
    },
    onExit:()=>{if(fromBody&&!pinned){fromBody=false;linkRow(null)}}
  });
  const memo=new Map();
  const marked=[];
  let cache=[],context='',autoRefresh=0;
  let saved=[],savedText='',vocabVersion=H.get('vocabVersion','');
  function loadSaved(){
    const value=H.get('vocab','[]');
    if(savedText===value)return false;
    try{
      const parsed=JSON.parse(value);
      if(!Array.isArray(parsed))return false;
      saved=parsed.filter(v=>v&&typeof v.term==='string'&&typeof v.zh==='string').slice(0,500);
      savedText=value;
      return true;
    }catch(_){return false}
  }
  loadSaved();
  function make(tag,cls,text){
    const el=document.createElement(tag);
    if(cls)el.className=cls;
    if(text!=null)el.textContent=text;
    return el;
  }
  function status(message,bad=false){$('status').textContent=message;$('status').classList.toggle('warn',bad)}
  function blank(title,description,picture='book-open-text'){
    const box=make('div','empty'), icon=make('img');
    icon.alt='';icon.src='icons/'+picture+'.svg';
    box.append(icon,make('strong','',title),make('p','',description));
    $('list').replaceChildren(box);
  }
  function intact(q){return q && q.zh && q.zh!=='…' && q.zh!=='No definition found'}
  const vocabKey=q=>L.normal(q.term)+'|'+q.zh;
  function isSaved(q){return saved.some(s=>vocabKey(s)===vocabKey(q))}
  function starState(button,img,q){
    const yes=isSaved(q);
    button.title=yes?'Unsave':'Save';
    button.setAttribute('aria-label',button.title+' '+q.term);
    button.setAttribute('aria-pressed',String(yes));
    button.disabled=!intact(q);
    img.src='icons/bookmark-simple'+(yes?'-fill':'')+'.svg';
  }
  function toggleSave(q){
    if(!intact(q))return;
    loadSaved();
    const exists=isSaved(q);
    if(exists)saved=saved.filter(v=>vocabKey(v)!==vocabKey(q));
    else {
      if(saved.length>=500){status('500 terms saved. Remove one before adding more.',true);return}
      const {term,zh,tag,note,source}=q;
      saved.unshift({term,zh,tag,note,source});
    }
    const next=JSON.stringify(saved);
    const result=H.set('vocab',next);
    if(!result.shared&&!result.stored){savedText='';loadSaved();status('Could not save. Check local storage in WPS.',true);return}
    savedText=next;
    vocabVersion=String(Date.now());
    H.set('vocabVersion',vocabVersion,true);
    if(showing)starState($('star'),$('starIcon'),showing);
    if(mode!=='read')drawList();
    if(!result.stored)$('storage-note').textContent='This WPS version keeps bookmarks for this session only.';
    status((exists?'Removed':'Saved')+(result.stored?' · On this Mac':' · This session'));
  }
  function config(open){
    $('config').hidden=!open;
    $('options').setAttribute('aria-expanded',String(open));
    if(open){bridge?.pause();if(!pinned)linkRow(null)}
    else bridge?.resume();
  }
  function choose(next){
    if(next==='settings'){config(true);return}
    config(false);
    if(next==='refresh'){sync(true);return}
    mode=validModes.includes(next)?next:'read';
    bridge?.pause();linkRow(null);
    validModes.forEach(m=>$(m).setAttribute('aria-pressed',String(mode===m)));
    $('word').hidden=mode!=='read'||!showing;
    $('position').hidden=mode==='saved';
    $('bilingual').hidden=mode!=='read';
    $('hint').hidden=mode!=='read'||!showing;
    $('helper').classList.toggle('notReading',mode!=='read');
    if(mode==='read'&&!showing&&rows.length)pickWord();
    drawList();
  }
  function unmark(){while(marked.length)marked.pop().classList.remove('mark')}
  function hint(){
    const reason=({permission:'For document hover, choose Check Screen Recording in the StudyLens menu bar icon.',
      unavailable:'Open the latest StudyLens for WPS.',paused:'Resume hover from the StudyLens menu bar icon.',
      delayed:'Waiting for the local engine. Retrying shortly.',
      failed:'Cannot locate text. Move the pointer or refresh.'})[bridgeState];
    const fallback=imageView?'Hover over recognized English':H.hint||'Hover here or click a word on the slide';
    const live=docked&&hovering&&engine?.reader&&!reason&&!['different','away','closed'].includes(bridgeState)&&!!bridgeState;
    const detail=({reverse:'Highlighted in WPS · Move away to clear',body:'English and Chinese highlighted together',
      sentence:'Sentence only · Zoom in to match the phrase',
      wordBody:'Linked to text in WPS Writer',wordReverse:'Highlighted in Writer · Move away to clear',
      offscreen:'Pane only · Bring the sentence into view',unmatched:'No match on this page · Try zooming in'})[bridgeState];
    $('hint').dataset.state=pinned?'':live?'ready':reason&&hovering&&docked?'notice':'';
    $('hint').textContent=pinned?'Pinned · Click again or press Esc':
      !hovering||!docked?fallback:reason?'Document hover is off · View settings':live?detail||'Hover over Chinese to find the English':fallback;
    $('hoverNote').textContent=!docked?'Dock the pane on the right for document highlights. In this window you can hover over either language.':
      !hovering?'You can still hover over words in the pane.':reason||
      'Only visible text in the active WPS window is matched. Images stay in memory. The pane still works if a match is uncertain.';
    $('dwell').disabled=!hovering||!docked;
    $('hover').disabled=!docked;
  }
  function linkRow(n){
    const article=n!=null&&mode==='read'?$('list').querySelector('[data-row="'+n+'"]'):null;
    if(linked===article)return;
    linked?.classList.remove('linked');linked=article;
    if(linked)linked.classList.add('linked');
  }
  function scrollWord(){
    if(!marked[0])return;
    const article=marked[0].closest('article');
    (article && article.offsetHeight<=$('list').clientHeight?article:marked[0]).scrollIntoView({block:'nearest'});
  }
  function mark(){
    unmark();
    if(!showing||mode!=='read')return;
    const box=$('list').querySelector('[data-row="'+showing.index+'"]');
    if(!box)return;
    const nodes=box.querySelectorAll('.token');
    for(let i=showing.first;i<showing.end;i++)if(nodes[i]){nodes[i].classList.add('mark');marked.push(nodes[i])}
    for(const el of box.querySelectorAll('.pair')){
      if(Number(el.dataset.word)===showing.first&&Number(el.dataset.end)===showing.end){
        el.classList.add('mark');marked.push(el);
      }
    }
  }
  function showWord(n,i,lock=false,single=false){
    const s=rows[n];
    if(!s||!s.words[i])return;
    const q=L.lookup(s,i,single);
    const id=++wordRequest;
    clearTimeout(waitWord);
    pinned=lock;
    showing=Object.assign(q,{index:n,word:i,single});
    $('word').hidden=mode!=='read';
    $('hint').hidden=mode!=='read';
    hint();
    if(lock){bridge?.pause();linkRow(n)}
    const prefix=lock?'Pinned · ':'';
    $('wordKind').textContent=prefix+(q.machine?'Local lookup':L.labels[q.tag]||'Glossary');
    $('wordKind').title=(L.labels[s.tag]||'General English')+' · '+s.reason;
    $('term').textContent=q.term;
    $('gloss').textContent=q.zh || 'Looking up…';
    $('word').scrollTop=0;
    $('note').textContent=q.note||'';
    $('unpin').hidden=!lock;
    $('single').hidden=q.end-q.first===1&&!single;
    $('single').textContent=single?'Whole phrase':'Single word';
    starState($('star'),$('starIcon'),q);
    $('word').scrollTop=0;
    mark();
    if(q.machine) {
      waitWord=setTimeout(async()=>{
        if(id!==wordRequest)return;
        try{
          if(engine.dictionary){
            const entry=await engine.dictionary(q.term).catch(()=>null);
            if(id!==wordRequest)return;
            if(entry){
              q.zh=entry.zh;
              q.note=entry.ipa?'UK '+entry.ipa:'';
              $('wordKind').textContent=prefix+'Mac dictionary';
              $('gloss').textContent=q.zh;
              $('note').textContent=q.note;
              starState($('star'),$('starIcon'),q);
              return;
            }
          }
          const text=(await plain([q.term],[q.tag]))[0];
          if(id!==wordRequest)return;
          $('wordKind').textContent=prefix+'Offline translation';
          q.zh=text&&L.normal(text)!==L.normal(q.term)?L.polish(q.term,text,q.tag):'No definition found';
          $('gloss').textContent=q.zh;
          starState($('star'),$('starIcon'),q);
        } catch(_) {if(id===wordRequest)$('gloss').textContent='No local result. Refresh to try again.'}
      },lock?0:90);
    }
  }
  function wordAt(element){
    const target=element.closest('.token,.pair');
    if(!target)return null;
    return {n:Number(target.closest('[data-row]').dataset.row),i:Number(target.dataset.word)};
  }
  function inputWord(hit,clicked,single){
    if(!hit||mode!=='read'||(!clicked&&pinned))return;
    const {n,i}=hit;
    const same=showing && showing.index===n&&showing.word===i&&showing.single===single;
    if(!clicked && same)return;
    showWord(n,i,clicked&&!(same&&pinned),single);
  }
  async function plain(lines,subjects=lines.map(()=>'general')){
    const keys=lines.map((text,i)=>subjects[i]+'\n'+text);
    const batch=new Map(), prior=keys.map(k=>memo.get(k));
    keys.forEach((key,i)=>{if(!prior[i]&&!batch.has(key))batch.set(key,i)});
    if(batch.size) {
      const indexes=[...batch.values()];
      const out=await engine.translate(indexes.map(i=>lines[i]),indexes.map(i=>subjects[i]));
      indexes.forEach((n,i)=>{
        if(memo.size>=360)memo.delete(memo.keys().next().value);
        if(out[i])memo.set(keys[n],out[i]);
      });
    }
    return keys.map((k,i)=>prior[i]||memo.get(k)||'');
  }
  function doneStatus(){
    if(mode==='saved'){status('Saved · '+saved.length);return}
    if(mode==='terms'){status('Terms · '+terms.length);return}
    if(!rows.length){status('On this Mac');return}
    if(cache.some(x=>x.error))status('Some lines failed. Refresh to retry.',true);
    else if(cache.some(x=>x.busy))status('Translating…');
    else if(!bilingual)status('Practice · Reveal a line');
    else status('Offline · '+rows.length);
  }
  function renderTranslation(n){
    const row=rows[n], slot=cache[n];
    const box=$('list').querySelector('[data-row="'+n+'"]');
    if(!box||mode!=='read')return;
    const zh=box.querySelector('.zh'),reveal=box.querySelector('.reveal'),alert=box.querySelector('.warning');
    const visible=bilingual||slot.exposed;
    reveal.hidden=bilingual; reveal.textContent=visible?'Hide Chinese':'Reveal Chinese';
    zh.lang='zh-Hans';
    zh.hidden=!visible;
    zh.classList.toggle('pending',!slot.done);
    const warn=[row.inference?.note,row.review||(slot.zh?L.warning(row.text,slot.zh):'')].filter(Boolean).join(' · ');
    alert.hidden=!visible||!warn;alert.textContent=warn;
    const pairs=slot.done&&!slot.error?L.align(row,slot.zh):[];
    if(pairs.length){
      zh.replaceChildren();
      let first=0;
      for(const p of pairs){
        const label=slot.zh.slice(p.start,p.stop);
        const span=make('span','pair',label);
        span.dataset.word=String(p.first);span.dataset.end=String(p.end);
        span.tabIndex=0;span.setAttribute('role','button');
        const term=row.text.slice(row.words[p.first].start,row.words[p.end-1].end);
        span.setAttribute('aria-label',label+' · '+term);
        zh.append(document.createTextNode(slot.zh.slice(first,p.start)),span);
        first=p.stop;
      }
      zh.append(document.createTextNode(slot.zh.slice(first)));
    }else zh.textContent=slot.error?($('helper').hidden?'Offline translation failed ('+(slot.reason||'no result')+')':'Waiting for StudyLens'):slot.zh===row.text?'Original retained':slot.zh||'Translating…';
    if(showing?.index===n)mark();
  }
  async function translate(){
    if(mode!=='read'||!rows.length)return;
    const session=version;
    for(;;){
      const indexes=[];
      for(let i=0;i<cache.length&&indexes.length<6;i++){
        const x=cache[i];
        if(!(bilingual||x.exposed)||x.busy||x.error||x.done)continue;
        const fixed=rows[i].verbatim?rows[i].text:!rows[i].cells&&L.literal(rows[i].text,rows[i].tag);
        if(fixed){x.done=true;x.zh=fixed;renderTranslation(i);continue}
        x.busy=true;indexes.push(i);
      }
      doneStatus();
      if(!indexes.length)break;
      try {
        const out=await L.translateRows(indexes.map(i=>rows[i]),plain,()=>session===version);
        if(session!==version)return;
        indexes.forEach((n,i)=>{
          cache[n].busy=false;
          cache[n].zh=out[i];
          cache[n].done=!!cache[n].zh;
          cache[n].error=!cache[n].done;
          renderTranslation(n);
        });
      }catch(e){
        if(session!==version)return;
        const reason=engine&&engine.diagnosis?engine.diagnosis(e):'Engine unavailable';
        indexes.forEach(n=>{cache[n].busy=false;cache[n].error=true;cache[n].reason=reason;renderTranslation(n)});
        doneStatus();return;
      }
      if(mode!=='read' || session!==version) return;
    }
  }
  function reading(){
    const list=$('list');
    const firstKeys=new Set();
    for(const q of terms)for(let i=q.first;i<q.end;i++)firstKeys.add(q.index+'/'+i);
    rows.forEach((s,n)=>{
      const article=make('article');
      article.dataset.row=String(n);
      const source=make('div','source');source.lang='en';
      if(gotCode(s))source.classList.add('code');
      let at=0;
      s.words.forEach((w,i)=>{
        source.append(document.createTextNode(s.text.slice(at,w.start)));
        const span=make('span','token',w.text);
        span.dataset.word=String(i);
        span.tabIndex=i===0?0:-1;
        span.setAttribute('role','button');
        if(firstKeys.has(n+'/'+i))span.classList.add('key');
        source.append(span);
        at=w.end;
      });
      source.append(document.createTextNode(s.text.slice(at)));
      const zh=make('div','zh'), reveal=make('button','reveal'), warn=make('div','warning');
      zh.lang='zh-CN';zh.tabIndex=0;
      reveal.onclick=()=>{cache[n].exposed=!cache[n].exposed;renderTranslation(n);translate()};
      article.append(source,zh,warn,reveal);
      list.append(article);
      renderTranslation(n);
    });
    if(!imageView && data && data.truncated)list.append(make('p','info','Only part of this long page is available.'));
    if(data && data.images)list.append(make('p','info','Text in images may be unavailable.'));
    mark();translate();
  }
  function gotCode(row){return !!window.StudyLensComponent && L.sqlCode(row.text)}
  function drawList(){
    linkRow(null);
    const list=$('list');list.replaceChildren();list.scrollTop=0;
    $('eye').src='icons/'+(bilingual?'eye-slash':'eye')+'.svg';
    $('filterText').textContent=bilingual?'Hide Chinese':'Show Chinese';
    if(mode==='saved'||mode==='terms'){
      const items=mode==='saved'?saved:terms;
      if(!items.length)blank(mode==='saved'?'No saved words yet':'No glossary matches',mode==='saved'?'Use the bookmark icon to save a definition with its sentence.':'Hover over any English word in Read.',mode==='saved'?'bookmark-simple':'book-open-text');
      items.forEach(q=>{
        const entry=make('div','entry');
        const content=make(mode==='terms'?'button':'div','entryMain');
        content.append(make('strong','',q.term),make('span','',q.zh));
        if(q.note)content.append(make('small','',q.note));
        if(mode==='saved'&&q.source)content.append(make('span','example',q.source));
        if(mode==='terms')content.onclick=()=>{
          choose('read');showWord(q.index,q.word,true);
          if(marked[0])marked[0].scrollIntoView({block:'nearest'});
        };
        const star=make('button','icon'),img=make('img');img.alt='';star.append(img);
        starState(star,img,q);star.onclick=()=>toggleSave(q);
        entry.append(content,star);list.append(entry);
      });
    } else if(!active||active.error) {
      const missing=active&&active.error==='host';
      if(H.unavailable)blank(...H.unavailable(active));
      else blank(missing?'Open a slide deck':'Waiting for a slide',missing?'Open this pane in WPS Presentation.':'Use the normal editing view to read a slide.');
    } else if(!rows.length) {
      if(H.empty)blank(...H.empty(data));
      else blank(data&&data.images?'This slide contains images':'No English text found','StudyLens reads text boxes, grouped shapes and tables. It cannot locate text inside slide images.');
    } else reading();
    if(pinned&&showing)linkRow(showing.index);
    doneStatus();
  }
  function updatePage(doc){
    const ok=doc && !doc.error;
    const partial=ok&&data&&data.partial;
    $('counter').textContent=ok?(partial||doc.index+' / '+(doc.total||'–')):'—';
    $('counter').title=window.StudyLensComponent==='wps'&&doc?.slide?.anchor&&doc.slide.cursor===-1?'Reading the hovered page without moving the insertion point':'Current page';
    $('prev').disabled=!ok||!!partial||doc.index<=1;
    $('next').disabled=!ok||!!partial||doc.index>=doc.total;
    $('courseName').textContent=manual==='auto'?(L.labels[context]||'Auto'):(L.labels[manual]||'General English');
    const explanation=(rows.subject?.reason||'')+(context?' · '+(L.labels[context]||''):'');
    $('contextNote').textContent=explanation?'Based on '+explanation:'Choose a subject to adjust terminology.';
    $('domain').title=explanation||'Change subject';
    $('neighbours').disabled=manual!=='auto';
  }
  function updateCaret(doc){
    if(mode!=='read'||pinned||!rows.length||imageView)return;
    const c=H.caret(doc.win,data);
    if(!c){lastCaret='';return}
    const pointer=[c.all,c.start,c.selected].join('|');
    if(lastCaret===pointer)return;
    lastCaret=pointer;
    const hit=H.atCaret?H.atCaret(rows,c):L.atCaret(rows,c);
    if(hit){
      showWord(hit.n,hit.i);
      scrollWord();
    }
  }
  function pickWord(){
    const pick=terms.find(q=>q.term.includes(' ') && rows[q.index].words.length>3) ||
               terms.find(q=>rows[q.index].words.length>3) || terms[0];
    const n=pick?pick.index:0;
    const i=pick?pick.word:Math.max(0,rows[n].words.findIndex(w=>w.text.length>4));
    showWord(n,i);
  }
  function sync(force=false){
    if(!force && !H.visible()) return;
    const doc=H.current();
    const now=Date.now();
    const token=doc.id||doc.error;
    const previous=active&&(active.id||active.error);
    const same=previous===token;
    active=doc;
    if(!force && same && (doc.error||now-autoRefresh<3800)){if(!doc.error)updateCaret(doc);return}
    autoRefresh=now;
    const fresh=!doc.error ? H.readSlide(doc.slide) : null;
    if(!force && same && fresh && data && fresh.images===data.images && fresh.truncated===data.truncated &&
       fresh.partial===data.partial && fresh.start===data.start && fresh.raw===data.raw && fresh.errors===data.errors &&
       JSON.stringify(data.blocks)===JSON.stringify(fresh.blocks)){updateCaret(doc);return}
    data=fresh;
    resetScan();
    present(doc,data?.blocks||[]);
  }
  function present(doc,blocks){
    version++; wordRequest++; pinned=false;showing=null;lastCaret='';
    clearTimeout(waitWord);unmark();
    const near=neighbours&&manual==='auto'&&data&&blocks.length&&!data.partial?H.nearby?.(doc):{};
    rows=data?L.sentences(blocks,doc.name,manual,data.tableCells,near):[];
    context=rows.subject?.tag||'';
    bridgeState='';fromBody=false;bridge?.reset(doc,rows,data,imageView);hint();
    terms=L.glossary(rows);
    cache=rows.map(()=>({done:false,busy:false,zh:'',exposed:false,error:false}));
    updatePage(doc);
    $('word').hidden=true;$('hint').hidden=true;
    if(rows.length && mode==='read')pickWord();
    drawList();updateCaret(doc);
  }
  function scanState(message,bad=false){
    if(!scanButton)return;
    scanButton.disabled=!active||!!active.error;
    scanButton.textContent=imageView?'Text layer':readingImages?'Cancel scan':'Scan page';
    scanMessage.hidden=!message;
    scanMessage.textContent=message||'';
    scanMessage.classList.toggle('warn',bad);
  }
  function resetScan(){
    ++scanGeneration;
    readingImages=imageView=false;
    imageBlocks=null;
    if(!scanButton)return;
    const sparse=data&&!data.errors&&data.blocks.length&&data.blocks.join(' ').length<40;
    scanState(sparse?'Very little text. Choose Scan page to read images.':'');
  }
  async function scan(){
    if(!active||active.error)return;
    config(false);
    if(imageView||readingImages){
      sync(true);
      if(mode!=='read')choose('read');
      return;
    }
    const doc=H.current();
    if(!doc.id||doc.id!==active.id){sync(true);return}
    if(mode!=='read')choose('read');
    const id=++scanGeneration;
    const current=()=>id===scanGeneration && H.visible() && doc.id===H.current().id;
    const files=H.pictures(doc.slide);
    if(!files){scanState('WPS did not expose the images. The text layer is available.',true);return}
    if(!files.list.length){scanState('No large images found. Try the text layer.');return}
    readingImages=true;
    const blocks=[],seen=new Set();
    let missing=0,available=0,remaining=12000,partial=files.partial;
    try{
      for(const [i,k] of files.list.entries()){
        if(!current())return;
        if(remaining<=0){partial=true;break}
        scanState('Scanning locally '+(i+1)+' / '+files.list.length+'…');
        const content=H.picture(doc.slide,k);
        if(!content){missing++;continue}
        available++;
        let lines;
        try{lines=await engine.readImage(content)}
        catch(e){
          if(!current())return;
          if(e.message==='image-reader-missing'||e.message==='native-offline')throw e;
          missing++;continue;
        }
        if(!current())return;
        for(const text of H.scanBlocks(lines)){
          if(text.length>remaining){partial=true;break}
          if(!/[a-z]{2}/i.test(text)||seen.has(text))continue;
          remaining-=text.length;seen.add(text);blocks.push(text);
        }
      }
      if(!current())return;
      readingImages=false;
      if(!blocks.length){
        scanState(!available?'WPS could not read the image, or it exceeds 6 MiB.':
          missing?'Some images failed. Retry or use the text layer.':'No clear English text found.',true);
        return;
      }
      imageView=true;
      imageBlocks=blocks;
      scanState((missing||partial?'Partial scan':'Scan')+' · Check small text, numbers and code.');
      present(doc,blocks);
    }catch(e){
      if(!current())return;
      readingImages=false;
      scanState(e.message==='image-reader-missing'?'Update StudyLens to scan images.':'Scan failed. Check that StudyLens is running.',true);
    }finally{
      if(id===scanGeneration&&readingImages)resetScan();
    }
  }
  if(scanButton)scanButton.onclick=scan;
  function poll(){
    const revision=H.get('vocabVersion','');
    if(revision!==vocabVersion){
      vocabVersion=revision;
      if(loadSaved()){
        if(showing)starState($('star'),$('starIcon'),showing);
        if(mode!=='read')drawList();
      }
    }
    const command=H.get(commandName,'');
    if(command&&lastCommand!==command&&!location.search.includes('dialog=1')){
      lastCommand=command;
      try{choose(JSON.parse(command).mode)}catch(_){}
    }
    sync();
  }
  function schedule(){clearTimeout(refreshTimer);refreshTimer=setTimeout(poll,95)}
  function arrow(delta){
    if(!active || active.error)return;
    const n=active.index+delta;
    if(n<1||n>active.total)return;
    if(!H.go(active.win,n)){status(H.goHint||'Use the WPS thumbnails to change slides',true);return}
    schedule();
  }
  function follow(el,single=false){
    if(mode!=='read'||pinned)return;
    const article=el?.closest('article[data-row]');
    fromBody=false;
    if(!article){linkRow(null);bridge?.point(null);return}
    const n=Number(article.dataset.row),hit=wordAt(el);
    if(hit)inputWord(hit,false,single);
    linkRow(n);
    bridge?.point({n,i:hit?.i,single});
  }
  $('list').addEventListener('mouseover',e=>follow(e.target,!!e.shiftKey));
  $('list').addEventListener('mouseleave',()=>follow(null));
  $('list').addEventListener('focusin',e=>{if(e.target.matches(':focus-visible'))follow(e.target)});
  $('list').addEventListener('focusout',e=>{if(!e.relatedTarget||!$('list').contains(e.relatedTarget))follow(null)});
  $('list').addEventListener('click',e=>{
    const hit=wordAt(e.target);
    if(hit)inputWord(hit,true,!!e.shiftKey);
    if(!pinned)follow(e.target,!!e.shiftKey);
  });
  $('list').addEventListener('keydown',e=>{
    if(!e.target.matches('.token,.pair'))return;
    if(e.key==='Enter'||e.key===' '){e.preventDefault();inputWord(wordAt(e.target),true,e.shiftKey)}
    if(e.target.classList.contains('token')&&(e.key==='ArrowLeft'||e.key==='ArrowRight')){
      const dir=e.key==='ArrowLeft'?-1:1;
      const words=Array.from(e.target.parentElement.querySelectorAll('.token'));
      const next=words[words.indexOf(e.target)+dir];
      if(next){e.preventDefault();e.target.tabIndex=-1;next.tabIndex=0;next.focus()}
    }
  });
  function release(){
    if(showing)showWord(showing.index,showing.word,false);
    linkRow(null);bridge?.point(null);bridge?.resume();
  }
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(!$('config').hidden)config(false);else release()}});
  $('unpin').onclick=release;
  $('star').onclick=()=>toggleSave(showing);
  $('single').onclick=()=>{if(showing)showWord(showing.index,showing.word,true,!showing.single)};
  $('prev').onclick=()=>arrow(-1);
  $('next').onclick=()=>arrow(1);
  $('reload').onclick=()=>{config(false);sync(true)};
  window.addEventListener('studylens-ready',()=>sync(true));
  $('wake').onclick=async()=>{
    if(!engine.wake)return;
    $('wake').disabled=true;
    try{await engine.wake();sync(true)}catch(_){}
    finally{$('wake').disabled=false}
  };
  $('options').onclick=()=>config($('config').hidden);
  $('domain').onclick=()=>config(true);
  $('hint').onclick=()=>config(true);
  $('configClose').onclick=()=>config(false);
  $('auto').checked=H.get('auto','1')!=='0';
  $('auto').onchange=()=>H.set('auto',$('auto').checked?'1':'0');
  $('hover').checked=hovering;
  $('hover').onchange=()=>{
    hovering=$('hover').checked;H.set('hover',hovering?'1':'0');
    bridge?.pause();bridgeState='';hint();
  };
  $('dwell').value=String(dwell);
  $('dwell').onchange=()=>{dwell=Number($('dwell').value);H.set('dwell',dwell)};
  $('neighbours').checked=neighbours;
  $('neighbours').onchange=()=>{
    neighbours=$('neighbours').checked;H.set('neighbours',neighbours?'1':'0');
    if(active&&!active.error)present(active,imageView&&imageBlocks?imageBlocks:data?.blocks||[]);
  };
  $('course').value=manual;
  $('course').onchange=()=>{
    manual=$('course').value;H.set('course',manual);config(false);
    // Changing the subject should not throw away a scan or read the image twice.
    if(imageView && imageBlocks && active?.id && H.current().id===active.id)present(active,imageBlocks);
    else sync(true);
  };
  $('size').value=H.get('size','normal');
  document.body.dataset.size=$('size').value;
  $('size').onchange=()=>{document.body.dataset.size=$('size').value;H.set('size',$('size').value)};
  $('bilingual').onclick=()=>{
    bilingual=!bilingual;H.set('bilingual',bilingual?'1':'0');
    const offset=$('list').scrollTop;
    cache.forEach(x=>{x.exposed=false});
    drawList();
    $('list').scrollTop=offset;
  };
  validModes.forEach(m=>$(m).onclick=()=>choose(m));
  const initial=new URLSearchParams(location.search).get('mode')||'read';
  mode=validModes.includes(initial)?initial:'read';
  sync(true);
  choose(initial);
  const unsubscribe=H.listen(schedule);
  const heartbeat=setInterval(poll,680);
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)bridge?.pause(); else bridge?.resume();
    schedule();
  });
  window.addEventListener('pagehide',()=>{
    clearInterval(heartbeat);clearTimeout(waitWord);clearTimeout(refreshTimer);
    ++version;++wordRequest;++scanGeneration;
    bridge?.destroy();unsubscribe();engine?.release();memo.clear();
  });
})();
