/* Match a visible, ephemeral WPS canvas index with the pane's exact English
   text. Neither pixels nor OCR prose cross the local window boundary. */
(function(g){
  'use strict';
  function key(s){
    let value=2166136261;
    s=String(s).normalize('NFC').toLowerCase();
    for(let i=0;i<s.length;i++)value=Math.imul(value^s.charCodeAt(i),16777619);
    return value>>>0;
  }
  function anchors(rows,scan=false){
    const items=[],index=new Map();
    const variants=scan?new Map():null;
    function add(hash,pos){
      if(!index.has(hash))index.set(hash,[]);
      index.get(hash).push(pos);
    }
    rows.forEach((row,n)=>row.words.forEach((word,i)=>{
      const parts=word.key.match(/[a-z]+[a-z0-9]*/g)||[];
      if(parts.length>1)add(key(parts.join('')),items.length);
      for(const part of parts){
        const hash=key(part);
        // Small printed t's often lose the crossbar in the faster, on-screen
        // OCR. Keep only single-glyph alternatives of longer known words.
        if(scan&&!index.has(hash)&&part.length>=5&&part.length<=28){
          for(let p=0;p<part.length;p++){
            const glyph=({t:'l',l:'i',i:'l',e:'8'})[part[p]];
            if(!glyph)continue;
            const alt=key(part.slice(0,p)+glyph+part.slice(p+1));
            variants.set(alt,!variants.has(alt)||variants.get(alt)===hash?hash:null);
          }
        }
        add(hash,items.length);
        items.push({n,i,hash,len:part.length});
      }
    }));
    return {items,index,scan,variants,short:scan?rows.map(row=>row.words.length<=4):null};
  }
  function scanKeys({items,index,variants,short},keys,lines){
    const candidates=keys.map(h=>index.has(h)?h:variants.get(h)??h);
    return keys.map((h,b)=>{
      const hash=candidates[b],options=index.get(hash);
      if(hash===h||!options||options.length>160)return h;
      // Require a second word in the same row and two exact neighbours.
      // Adjacent short diagram labels may supply context, but an unrelated
      // line of prose, a lone lookalike or a real page word never does.
      for(const a of options){
        let same=false,exact=0;
        for(const d of [-1,1]){
          for(let k=1;k<=4;k++){
            const p=a+d*k,q=b+d*k;
            if(!items[p]||items[p].hash!==candidates[q])break;
            if(items[p].n!==items[a].n&&!(short[items[a].n]&&short[items[p].n]))break;
            if(items[p].n===items[p-d].n&&lines.has(d>0?q:q+1))break;
            if(items[p].n===items[a].n)same=true;
            if(candidates[q]===keys[q])exact++;
          }
        }
        if(same&&exact>=2)return hash;
      }
      return h;
    });
  }
  function match(page,keys,breaks=[]){
    const {items,index}=page,lines=new Set(breaks);
    if(page.scan)keys=scanKeys(page,keys,lines);
    const links=new Map(),byRow=new Map();
    const frequency=new Map();
    for(const hash of keys)frequency.set(hash,(frequency.get(hash)||0)+1);
    // An isolated diagram label can also occur inside the paragraph above it.
    // Only use neighbouring short labels as a tie breaker if at least three
    // consecutive words agree across a label boundary. Never prefer a label
    // merely because it is shorter or appears earlier on the page.
    function labelSupport(a,b){
      if(!page.short[items[a].n]||items[a].hash!==keys[b])return 0;
      let other=false,count=1;
      for(const d of [-1,1]){
        for(let k=1;k<=4;k++){
          const p=a+k*d,q=b+k*d;
          if(!items[p]||!page.short[items[p].n]||items[p].hash!==keys[q])break;
          if(items[p].n===items[p-d].n&&lines.has(d>0?q:q+1))break;
          if(items[p].n!==items[a].n)other=true;
          count++;
        }
      }
      return other&&count>=3?count:0;
    }
    function flank(a,b,d){
      let score=0,skips=0;
      // Neighbours on the same visual line carry more weight. A missed
      // letter elsewhere on a line need not defeat an exact match here.
      for(let k=1;k<=5;k++){
        const p=a+d*k,q=b+d*k;
        if(!items[p]||q<0||q>=keys.length||items[p].n!==items[a].n)break;
        if(items[p].hash===keys[q]){
          score+= (6-k)*(skips?1:2);
          if(k===1&&!lines.has(d>0?q:b))score+=2;
        }else if(++skips>1)break;
      }
      return score;
    }
    for(let b=0;b<keys.length;b++){
      const options=index.get(keys[b]);
      if(!options||options.length>160)continue;
      let best=null,score=-1,tie=false,support=0,offset=-1;
      for(const a of options){
        const value=flank(a,b,1)+flank(a,b,-1);
        const extra=page.scan&&options.length>1?labelSupport(a,b):0;
        if(value>score||(value===score&&extra>support)){
          score=value;support=extra;best=items[a];offset=a;tie=false;
        }else if(value===score&&support===extra&&best&&(best.i!==items[a].i||best.n!==items[a].n))tie=true;
      }
      if(!best||tie||(!score&&!support&&(best.len<4||options.length>1||frequency.get(keys[b])>1)))continue;
      const hit={n:best.n,i:best.i,id:b,score,offset};
      links.set(b,hit);
      if(!byRow.has(best.n))byRow.set(best.n,[]);
      byRow.get(best.n).push(hit);
    }
    // Repeated copies in a thumbnail strip or adjacent pages must not
    // produce two highlights. Prefer a single well-supported occurrence.
    for(const [n,hits] of byRow){
      const groups=[];
      for(const hit of hits){
        const group=groups[groups.length-1],last=group?.[group.length-1];
        if(!last||hit.id-last.id>5||hit.i<last.i||(page.scan&&hit.offset===last.offset))groups.push([hit]);
        else group.push(hit);
      }
      const weight=x=>x.reduce((s,w)=>s+1+w.score,0);
      groups.sort((a,b)=>weight(b)-weight(a));
      const keep=groups.length>1&&weight(groups[0])===weight(groups[1])?[]:groups[0];
      for(const hit of hits)if(!keep.includes(hit))links.delete(hit.id);
      byRow.set(n,keep);
    }
    return {get:id=>links.get(id),band(n,span,reverse=false){
      const row=byRow.get(n)||[],center=span?Math.max(0,row.findIndex(w=>w.i>=span.first)):0;
      const start=Math.min(Math.max(0,row.length-128),Math.max(0,center-55));
      const group=row.slice(start,start+128);
      const selected=span?group.filter(w=>w.i>=span.first&&w.i<span.end).slice(0,20):[];
      // Never show a yellow "key" alone for the requested "foreign key".
      if(page.scan&&reverse&&span&&(new Set(selected.map(w=>w.i)).size<span.end-span.first||
         selected.some((w,j)=>j&&w.id!==selected[j-1].id+1)))selected.length=0;
      return {ids:group.map(w=>w.id),strong:selected.map(w=>w.id)};
    }};
  }

  function connect({model,host,enabled,onState,onBody,onExit,onPage,gloss}){
    const id=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
    let number=0,timer=0,page=null,session='',ticket=0,matched=null;
    let pointing=null,revision=0,busy=false,live=true,engaged=false,last='',lease=false,lastHint='';
    const post=packet=>model.reader({session,...packet});
    function schedule(ms){
      clearTimeout(timer);
      if(live&&page)timer=setTimeout(check,ms);
    }
    function leave(){
      if(engaged){engaged=false;onExit()}
      last='';lastHint='';
    }
    function stop(){
      clearTimeout(timer);revision++;
      if(lease&&session)post({op:'close'}).catch(()=>{});
      lease=false;pointing=null;matched=null;ticket=0;leave();
    }
    function reset(doc,rows,data,scan=false){
      // A verified Writer hit on another visible sheet has already waited
      // for the dwell delay. Reuse only the pointer session for this switch.
      const anchor=g.StudyLensComponent==='wps'?doc?.slide?.anchor:null;
      const continuing=!!(anchor&&page?.next===doc.index&&page.anchor===anchor&&lease);
      if(continuing)lease=false;
      stop();page=null;
      if(!doc?.name||doc.error||!model?.reader)return;
      const layout=host.writerLayout?.(rows,data);
      if(!rows.length&&!layout)return;
      if(!continuing)session=id+'-'+(++number);
      lease=continuing;
      page={doc:key(doc.name),identity:doc.id,index:anchors(rows,scan),rows,layout,anchor,viewport:host.pdfViewport?.()};
      schedule(continuing?0:250);
    }
    function point(hit){
      const same=pointing===hit||pointing&&hit&&pointing.n===hit.n&&pointing.i===hit.i&&!!hit.single===!!pointing.single;
      if(same||!page)return;
      revision++;
      if(lease&&last)post({op:'clear'}).catch(()=>{});
      leave();pointing=hit;
      if(lease)onState('idle');
      schedule(hit?195:110);
    }
    function resume(){revision++;schedule(50)}
    async function check(){
      if(!page||!live)return;
      if(busy){schedule(85);return}
      const delay=enabled();
      if(!delay||!host.visible()){
        if(lease)stop();
        schedule(680);return;
      }
      const seq=revision,requested=page,fromPanel=pointing;
      const valid=()=>live&&seq===revision&&requested===page;
      const width=Math.max(180,Math.min(4096,Math.round(g.innerWidth||300)));
      busy=true;
      let wait=155;
      try{
        const op=page.layout?(fromPanel?'wordFind':'wordPoint'):(fromPanel?'find':'watch');
        const response=await post({op,host:g.StudyLensComponent||'wpp',
          doc:page.doc,width,delay,known:ticket});
        if(!valid())return;
        const state=response.state;
        lease=!['unavailable','away','permission','different','paused'].includes(state);
        if(state==='delayed'&&page.layout){
          page.layout=null;ticket=0;leave();wait=110;return;
        }
        const direct=state==='position'&&page.layout;
        if(!direct&&state!=='ready'){
          onState(state);
          if(state!=='waiting'){page.location=null;leave()}
          wait=({away:650,different:640,paused:1800,unavailable:2600,permission:2600,delayed:1250,failed:1100,
            outside:220,blank:230,waiting:96,moving:97})[state]||250;
          return;
        }
        let native=null;
        if(direct){
          const location=[response.ticket,response.x,response.y,fromPanel?.n,fromPanel?.i,fromPanel?.single].join('|');
          if(page.location!==location||!page.boxes){
            const current=host.current();
            if(current.id!==page.identity){leave();return}
            const boxes=page.layout(current.slide,response,fromPanel);
            if(boxes?.newPage){
              page.next=boxes.newPage;
              leave();onPage?.();return;
            }
            if(!boxes){
              if(page.rows.length){page.layout=null;ticket=0;wait=90}
              else wait=680;
              leave();return;
            }
            page.boxes=boxes;page.location=location;
          }
          ticket=response.ticket;
          native=page.boxes;
          if(native.blank){leave();onState('blank');wait=200;return}
        }else{
          // Check before reusing a visible mark too. A stationary pointer
          // generates no new mouse event on programmatic zoom / fit changes.
          const view=host.pdfViewport?.();
          if(view!=null&&view!==page.viewport){
            page.viewport=view;
            post({op:'close'}).catch(()=>{});
            session=id+'-'+(++number);
            ticket=0;matched=null;lease=false;leave();onState('moving');
            wait=125;return;
          }
        }
        if(!direct&&response.ticket!==ticket){
          if(!Array.isArray(response.keys)||response.keys.length>2400)return;
          ticket=response.ticket;
          matched=match(page.index,response.keys,response.breaks||[]);
        }
        const hit=fromPanel||native?.hit||matched?.get(response.hit);
        if(!hit){onState('unmatched');leave();wait=245;return}
        const row=page.rows[hit.n];
        if(!row)return;
        const q=hit.i==null?null:g.Language.lookup(row,hit.i,!!hit.single);
        const identity=[ticket,hit.n,q?.first,q?.end,fromPanel?'panel':'body'].join('|');
        wait=fromPanel?370:180;
        const range=direct?{boxes:native.boxes,strong:native.strong}:matched.band(hit.n,q,!!fromPanel);
        const message=direct?(fromPanel?'wordReverse':'wordBody'):
          (fromPanel?(q&&page.index.scan&&!range.strong.length?'sentence':'reverse'):'body');
        // A dictionary lookup can finish after the first highlight. Only
        // update the same term, without jumping the list or restarting OCR.
        const hint=fromPanel?'':String(q?.zh||gloss?.(hit)||'')
          .replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,' ').trim().slice(0,28);
        if(last===identity&&response.shown){
          onState(message);
          if(hint===lastHint)return;
        }
        if(!enabled()||!host.visible()||host.current().id!==page.identity){leave();return}
        if(!fromPanel&&(!engaged||last!==identity)){
          engaged=true;
          onBody(hit);
        }
        if(!direct&&!range.ids.length){
          onState('offscreen');last='';wait=420;return;
        }
        const result=await post({op:direct?'wordMark':'mark',ticket,...range,hint});
        if(valid()){
          last=result.state==='marked'?identity:'';
          lastHint=last?hint:'';
          // Only a later poll of the native panel can confirm visibility.
          if(!last)onState('idle');
        }
      }catch(_){if(valid()){onState('delayed');leave()}wait=1100}
      finally{busy=false;if(valid())schedule(wait)}
    }
    return {reset,point,resume,pause:()=>{stop();schedule(680)},destroy:()=>{live=false;stop()}};
  }
  g.Linkage={key,anchors,match,connect};
})(window);
