/* Read-only adapters for WPS Writer and the local WPS PDF component.
   The only commands that change the viewport are in go(), called by the arrows. */
(function(g){
  'use strict';
  const H=g.Slides, pdf=g.StudyLensComponent==='pdf', limit=14000;
  const label=pdf?'WPS PDF':'WPS Writer';
  function read(fn,fallback=null){
    try{const v=fn();return v==null?fallback:v}catch(_){return fallback}
  }
  function string(v){return typeof v==='string'?v:''}
  function integer(v){
    const n=Number(v);
    return v!=null && v!=='' && Number.isSafeInteger(n) && n>=0 ? n : -1;
  }
  function page(fn){return Math.max(0,integer(read(fn)))}
  function info(s,n){return page(()=>s.Information(n))||page(()=>s.Range.Information(n))}
  // A PDF can be rescaled while the pointer remains on the same translation.
  // Keep geometry out of the page ID. Changing it only expires the on-screen
  // word boxes, never the user's explicit image recognition or translation.
  function pdfViewport(){
    const app=H.api();
    const win=read(()=>app.ActiveWindow)||read(()=>app.ActiveDocument.ActiveWindow);
    const view=read(()=>win.ActiveView);
    if(!view)return null;
    const zoom=Number(read(()=>view.Zoom));
    if(!Number.isFinite(zoom)||zoom<=0)return null;
    return [Math.round(zoom*10000),read(()=>view.ViewRotation),read(()=>view.PageDisplayMode),
      read(()=>view.ContinuousRead),read(()=>win.ShowRibbon),g.innerWidth,g.innerHeight].join('|');
  }
  function pdfSelection(doc){
    const s=read(()=>doc.Selection);
    let raw=read(()=>s.Text(false,480));
    if(typeof raw!=='string')raw=read(()=>s.Text())||read(()=>s.Text);
    const selected=string(raw).trim().slice(0,480);
    if(!selected)return null;
    const r=read(()=>s.Range.Item(1));
    return {page:integer(read(()=>r.PageIndex))+1,start:integer(read(()=>r.StartIndex)),selected};
  }
  // Selecting on the other visible page in continuous/two-page mode does not
  // always advance the WPS status bar. Only a *new* selection takes precedence.
  // On scroll or page navigation WPS can retain an old selection indefinitely.
  let pdfFocus=null,writerFocus=null;
  function readingPage(path,viewPage,total,selection){
    const previous=pdfFocus;
    const mark=selection&&JSON.stringify([selection.page,selection.start,selection.selected]);
    let index=viewPage;
    if(previous&&previous.path===path&&previous.viewPage===viewPage&&selection&&
       selection.page>0&&(!total||selection.page<=total)&&Math.abs(selection.page-viewPage)===1&&
       (previous.mark!==mark||previous.index===selection.page))index=selection.page;
    pdfFocus={path,viewPage,index,mark};
    return index;
  }
  function current(){
    const app=H.api();
    if(!app){pdfFocus=writerFocus=null;return {error:'host'}}
    const doc=read(()=>app.ActiveDocument);
    if(!doc){pdfFocus=writerFocus=null;return {error:'document'}}
    const view=read(()=>app.ActiveWindow)||read(()=>doc.ActiveWindow);
    const name=string(read(()=>doc.Name));
    const path=string(read(()=>doc.FullName))||name;
    let index,total,sel,cursor,anchor;
    if(pdf){
      total=page(()=>doc.PageCount)||page(()=>doc.Pages.Count);
      index=page(()=>view.CurrentViewPageIndex)||page(()=>view.ActiveView.CurrentPageIndex);
      if(!index && total===1)index=1;
      if(!index || (total && index>total)){pdfFocus=null;return {error:'page',total}}
      sel=pdfSelection(doc);
      index=readingPage(path,index,total,sel);
    }else{
      sel=read(()=>view.Selection)||read(()=>app.Selection);
      if(!sel){writerFocus=null;return {error:'selection'}}
      cursor=integer(read(()=>sel.Start,read(()=>sel.Range.Start)));
      index=info(sel,3); // wdActiveEndPageNumber
      total=info(sel,4); // wdNumberOfPagesInDocument
      if(!total && index)total=page(()=>doc.ComputeStatistics(2));
      if(index>total)total=0;
      // An on-screen sheet need not contain the insertion point. Keep the
      // reading page separate until the actual selection or document changes.
      anchor=JSON.stringify([path,index,total,cursor,integer(read(()=>sel.End))]);
      if(writerFocus?.anchor!==anchor)writerFocus=null;
      if(writerFocus){
        index=writerFocus.index;
        cursor=-1;
      }
    }
    const ctx={doc,view,index,total,sel,cursor,anchor};
    const key=!pdf && !(index && total)?cursor:'';
    return {slide:ctx,win:ctx,index,total,name,id:[path,index,total,key].join('|')};
  }
  function section(doc,n){return read(()=>doc.GoTo(1,1,n))} // wdGoToPage, wdGoToAbsolute
  function pageBounds(doc,index,total){
    const start=index===1?0:integer(read(()=>section(doc,index).Start));
    const end=index<total?integer(read(()=>section(doc,index+1).Start)):integer(read(()=>doc.Content.End));
    return {start,end};
  }
  function writerPageAt(ctx,position,p){
    const {doc,total}=ctx;
    let next=info(position,3)||info(read(()=>doc.Range(p,p)),3);
    if(next>total)return null;
    if(!next){
      // Some Mac versions expose Information on Selection only. Search
      // read-only page starts, never call Select or ScrollIntoView here.
      let lo=1,hi=total;
      for(let i=0;lo<hi&&i<14;i++){
        const mid=Math.ceil((lo+hi)/2),offset=integer(read(()=>section(doc,mid).Start));
        if(offset<0)return null;
        if(offset<=p)lo=mid;else hi=mid-1;
      }
      if(lo!==hi)return null;
      next=lo;
    }
    if(next===ctx.index)return null;
    const {start,end}=pageBounds(doc,next,total);
    return start>=0&&p>=start&&p<Math.min(end,start+limit)?{next,start,end}:null;
  }
  function readWriter(ctx){
    const {doc,index,total,sel,cursor}=ctx;
    let start=-1,end=-1,partial='';
    if(index && total){
      ({start,end}=pageBounds(doc,index,total));
    }
    if(start<0 || end<=start || (cursor>=0 && (cursor<start || cursor>end))){
      // Avoid showing a different page when WPS cannot resolve this layout.
      const p=read(()=>sel.Paragraphs.Item(1).Range)||read(()=>sel.Range.Paragraphs.Item(1).Range);
      start=integer(read(()=>p.Start));
      end=integer(read(()=>p.End));
      partial='Current paragraph';
    }
    if(start<0 || end<=start)return {blocks:[],partial:'Body',errors:1};
    const truncated=end-start>limit;
    if(truncated && cursor>=start+limit)start=Math.min(cursor-600,end-limit);
    const v=read(()=>doc.Range(start,Math.min(end,start+limit)).Text);
    if(typeof v!=='string')return {blocks:[],partial:partial||'Body',errors:1};
    // Preserve UTF-16 offsets, including the cell terminator and paragraph break.
    const raw=v.slice(0,limit).replace(/[\u0000-\u0008\u000e-\u001f]/g,' ').replace(/\v/g,' ');
    return {raw,start,partial,blocks:[raw],truncated:truncated||v.length>limit,errors:0};
  }
  function pdfLines(text,separateLabels=false){
    // PDF runs often end at the right margin rather than at a sentence boundary.
    const blocks=[];
    let hard=true,sqlBlock='';
    const bullet=/^(?:[•●▪◦➢➤◆■\uf0b7\uf06c\uf0a7\u2023]|\d{1,2}[.)]\s+|[-–]\s+)/;
    const code=/^(?:(?:SELECT|CREATE|ALTER|DROP|INSERT|DELETE|UPDATE|FROM|WHERE|GROUP BY|ORDER BY|JOIN|VALUES|SET|USE)\s|--|[(){};])/;
    const physical=text.replace(/\r\n?/g,'\n').replace(/\u00ad[\t ]*\n(?=[a-z])/g,'')
      .replace(/(\d{4}-\d\d-\d\d)[ \t]*\n\s*(?=\d\d:\d\d:\d\d)/g,'$1 ')
      .split(/[\n\f\v\u2028\u2029]/);
    for(const [pos,source] of physical.entries()){
      let line=source.replace(/[\u0000-\u0008\u000e-\u001f\u200B\uFEFF]/g,'').trim();
      if(!line){hard=true;continue}
      const prev=blocks[blocks.length-1]||'';
      const list=bullet.test(line);
      line=line.replace(/^[•●▪◦➢➤◆■\uf0b7\uf06c\uf0a7\u2023]\s*/,'');
      if(!line){hard=true;continue}
      const change=sqlBlock==='UPDATE'||sqlBlock==='DELETE';
      const predicate=change&&(/^(?:SET\b|\[?WHERE\b|[\w.\x60]+\s*(?:[<>=!+*/-]|IS\b|IN\b))/i.test(line)||
        (sqlBlock==='DELETE'&&/^DELETE\s+FROM$/i.test(prev)&&/^[\w.\x60-]+(?:\s+WHERE\b.*|;?)$/i.test(line)));
      const fragment=/^(?:\)|\(|VALUES\b|PRIMARY KEY\b|FOREIGN KEY\b|CONSTRAINT\b|UNIQUE\b|,|:|\.{3}$|…$|col-name\s+datatype\b|\[constraint-)/i.test(line);
      if(sqlBlock && !list && (predicate||fragment||g.Language.sqlCode(line))
          && !/^(?:CREATE|INSERT|DELETE|UPDATE|ALTER|DROP|SELECT)\b/i.test(line)){
        // A slide may place an explanatory note next to the closing semicolon.
        const close=line.match(/^(\)\s*;)\s+([A-Za-z].*)$/);
        blocks[blocks.length-1]=prev+'\n'+(close?close[1]:line);
        if(close)blocks.push(close[2]);
        if(close||/;\s*$/.test(line))sqlBlock='';
        hard=true;
        continue;
      }
      sqlBlock='';
      const first=/^(?:CREATE\s+TABLE|INSERT\s+INTO)\s+\S/i.test(line)||
        /^DELETE\s+FROM(?:\s+[\w.\x60-]+)?$/i.test(line)||
        (/^UPDATE\s+[\w.\x60-]+$/i.test(line)&&/^\s*SET\b/i.test(physical[pos+1]||''));
      if(first&&!line.endsWith(';')){
        blocks.push(line);
        sqlBlock=line.split(/\s+/)[0].toUpperCase();
        hard=true;
        continue;
      }
      // Course slides sometimes put the font name or style in its own sub-bullet.
      const style=/\b(?:written|printed|shown|displayed|appear|presented) in$/i.test(prev)&&
                  /^(?:(?:bold|italic|regular|courier|monospace|arial|times|new|roman|font|type|sans|serif)\b\s*){1,6}[.]?$/i.test(line);
      const nested=/^\((?:that|which|where|if|for|such as|e\.g\.)\b/i.test(line);
      const fresh=(list&&!style)||(code.test(line)&&!nested)||g.Language.sqlCode(line);
      const wrap=nested||/^[a-z]/.test(line)||/(?:[,(/]|\b(?:in|and|or|of|by|as|is|to|an?|the|with|that|for|if|from|on))$/i.test(prev);
      const footer=/^(?:[a-z]{2,7}\d{0,4}\s+)?part\s+\d+\s+\d+$/i.test(prev);
      if(prev && !footer && !fresh && (!separateLabels||prev.length>40||/-$/.test(prev)) && (!hard||style) && !code.test(prev) && !g.Language.sqlCode(prev) && !/[.?!;:。！？：]$/.test(prev) &&
         (wrap || /-$/.test(prev)) && prev.length+line.length<520){
        blocks[blocks.length-1]=prev+(/[-/]$/.test(prev)?'':' ')+line;
      }else blocks.push(line);
      hard=false;
    }
    return blocks;
  }
  function scanBlocks(lines){
    // In a capture of an app toolbar or menu, neighbouring labels are not
    // consecutive lines of one sentence. Keep short labels separate.
    const labels=lines.filter(s=>s.trim().split(/\s+/).length<=2).length;
    return pdfLines(lines.join('\n'),lines.length>=8 && labels>=lines.length*0.4);
  }
  function readPDF({doc,index}){
    // PageText takes a zero-based index. Page collections and the UI are one-based.
    let text=read(()=>doc.PageText(index-1));
    if(!string(text).trim()){
      const alt=read(()=>doc.Pages.Item(index).Text);
      if(typeof alt==='string')text=alt;
    }
    if(typeof text!=='string')return {blocks:[],errors:1};
    const raw=text.slice(0,limit);
    return {raw,index,blocks:pdfLines(raw),truncated:text.length>limit,errors:0};
  }
  function nearby(page){
    const {doc,index,total}=page.slide;
    if(!total||!index)return {};
    function peek(n,tail){
      if(n<1||n>total)return '';
      if(pdf){
        const text=string(read(()=>doc.PageText(n-1)));
        return tail?text.slice(-1500):text.slice(0,1500);
      }
      const a=n===1?0:integer(read(()=>section(doc,n).Start));
      const b=n===total?integer(read(()=>doc.Content.End)):integer(read(()=>section(doc,n+1).Start));
      if(a<0||b<=a)return '';
      return string(read(()=>doc.Range(tail?Math.max(a,b-1500):a,tail?b:Math.min(b,a+1500)).Text)).slice(0,1500);
    }
    return {before:peek(index-1,true),after:peek(index+1,false)};
  }
  // Enumerate the current page only after the student requests image reading.
  // Do not invoke WPS's editing, document OCR or file export commands.
  function pictures({doc,index}){
    const page=read(()=>doc.Pages.Item(index));
    const images=read(()=>page.Images), count=integer(read(()=>images.Count));
    if(count<0)return null;
    const width=Number(read(()=>page.Width)),height=Number(read(()=>page.Height));
    const candidates=[];
    for(let i=1;i<=Math.min(36,count);i++){
      const img=read(()=>images.Item(i));
      if(!img)continue;
      const w=Number(read(()=>img.Width)),h=Number(read(()=>img.Height));
      if(w>0 && h>0 && width>0 && height>0 && (w*h<width*height*0.012 || h<height*0.03))continue;
      candidates.push({i,top:Number(read(()=>img.Top)),left:Number(read(()=>img.Left)),area:w*h});
    }
    const list=candidates.sort((a,b)=>b.area-a.area).slice(0,6)
      .sort((a,b)=>a.top-b.top||a.left-b.left).map(x=>x.i);
    return {list,partial:count>36||candidates.length>list.length};
  }
  function picture(ctx,i){
    if(!Number.isInteger(i)||i<1||i>36)return '';
    const b=string(read(()=>ctx.doc.Pages.Item(ctx.index).Images.Item(i).GetBase64()));
    if(!b || b.length>9*1024*1024)return '';
    const raw=b.replace(/^data:image\/(?:png|jpeg|bmp|tiff|webp);base64,/i,'').replace(/\s/g,'');
    return raw.length<=8*1024*1024 && /^[a-zA-Z0-9+/]+={0,2}$/.test(raw)?raw:'';
  }
  function caret(ctx,data){
    if(!data||!data.raw)return null;
    if(pdf){
      const s=ctx.sel;
      if(!s || data.index!==ctx.index || (s.page && s.page!==ctx.index))return null;
      return {start:s.start,selected:s.selected,all:data.raw};
    }
    if(ctx.cursor<data.start || ctx.cursor>data.start+data.raw.length)return null;
    return {start:ctx.cursor-data.start,all:data.raw,selected:''};
  }
  // Match each token to its UTF-16 position once. Window.GetPoint reads a
  // Range without selecting it. Do not keep COM objects across page changes.
  function writerLayout(rows,data){
    if(pdf||typeof data?.raw!=='string'||!Number.isInteger(data.start))return null;
    const tokens=g.Language.tokens(data.raw);
    let offset=0;
    const ranges=rows.map(row=>row.words.map(word=>{
      const t=tokens[offset++];
      if(!t||t.text!==word.text)return null;
      return {start:data.start+t.start,end:data.start+t.end};
    }));
    if(offset!==tokens.length||ranges.some(row=>row.includes(null)))return null;
    function resolve(ctx,point,fromPanel){
      if(!ctx?.view||!ctx.doc||!Array.isArray(point.area)||point.area.length!==4)return null;
      const {view,doc}=ctx;
      const [l,t,r,b]=point.area;
      const cache=new Map();
      let available=false;
      const box=(range)=>{
        if(cache.has(range))return cache.get(range);
        const v=read(()=>view.GetPoint(doc.Range(range.start,range.end)));
        if(!v)return null;
        const rect=read(()=>[v.ScreenPixelsLeft,v.ScreenPixelsTop,v.ScreenPixelsWidth,v.ScreenPixelsHeight].map(Number).map(Math.round));
        if(!rect||!rect.every(Number.isSafeInteger))return null;
        const [x,y,w,h]=rect;
        if(w<1||h<4||w>1024||h>140)return null;
        available=true;
        const safe=x>=l&&x+w<=r&&y>=t&&y+h<=b?rect:null;
        cache.set(range,safe);
        return safe;
      };
      const contains=q=>q&&q[0]-2<=point.x&&point.x<=q[0]+q[2]+2&&q[1]-1<=point.y&&point.y<=q[1]+q[3]+1;
      let hit=fromPanel;
      if(!hit){
        if(!Number.isSafeInteger(point.x)||!Number.isSafeInteger(point.y))return null;
        if(!read(()=>typeof view.RangeFromPoint==='function'&&typeof view.GetPoint==='function',false))return null;
        const position=read(()=>view.RangeFromPoint(point.x,point.y),false);
        if(position===false)return null;
        const p=integer(read(()=>position.Start));
        if(p<0)return {blank:true};
        if((p<data.start||p>=data.start+data.raw.length)&&ctx.anchor&&ctx.total>1&&!data.partial){
          // RangeFromPoint may snap from the gutter to the closest paragraph.
          // Verify an English word at the pointer before changing the pane.
          const destination=writerPageAt(ctx,position,p);
          if(!destination)return {blank:true};
          const {next,start,end}=destination;
          const left=Math.max(start,p-80),right=Math.min(end,p+80);
          const text=string(read(()=>doc.Range(left,right).Text));
          const token=g.Language.tokens(text).find(w=>left+w.start<=p&&p<=left+w.end);
          if(!token||!contains(box({start:left+token.start,end:left+token.end})))return {blank:true};
          writerFocus={index:next,anchor:ctx.anchor};
          return {newPage:next};
        }
        // An insertion point may lie at the right edge of the hovered word.
        for(const [n,line] of ranges.entries()){
          const i=line.findIndex(q=>q.start<=p&&p<=q.end);
          if(i<0)continue;
          if(contains(box(line[i])))hit={n,i};
          else if(!available)return null;
          break;
        }
        if(!hit)return {blank:true};
      }
      const row=rows[hit.n],line=ranges[hit.n];
      if(!row||!line?.length)return null;
      const q=hit.i==null?null:g.Language.lookup(row,hit.i,!!hit.single);
      const start=Math.max(0,Math.min(line.length-72,(q?.first||0)-30));
      const boxes=[],strong=[];
      for(let j=start;j<Math.min(line.length,start+72);j++){
        const rect=box(line[j]);
        if(!rect)continue;
        if(q&&j>=q.first&&j<q.end)strong.push(boxes.length);
        boxes.push(rect);
      }
      return boxes.length&&(!q||strong.length)?{hit,boxes,strong}:null;
    }
    return resolve;
  }
  function atCaret(rows,c){
    if(!pdf)return g.Language.atCaret(rows,c);
    // A word double-click is sufficient. Prefer the occurrence at the selection offset.
    const token=g.Language.tokens(c.selected)[0];
    if(!token)return null;
    let best=null,score=Infinity,offset=0;
    const body=c.all.replace(/\s+/g,' ');
    const target=c.start>=0?c.all.slice(0,c.start).replace(/\s+/g,' ').length:-1;
    for(const [n,row] of rows.entries()){
      const normalized=row.text.replace(/\s+/g,' ');
      let from=body.indexOf(normalized,offset);
      if(from<0)from=offset;
      for(const [i,w] of row.words.entries()){
        // WPS selects only one component when the source contains a hyphen.
        // Match whole components only. "sensitive" must never match "insensitive".
        const parts=w.key.split(/[-_]/),part=parts.indexOf(token.key);
        if(w.key!==token.key && part<0)continue;
        const within=part>0?parts.slice(0,part).join('-').length+1:0;
        const distance=target<0?(w.key===token.key?0:1):Math.abs(from+w.start+within-target);
        if(distance<score){best={n,i};score=distance}
      }
      offset=from+normalized.length;
    }
    return best;
  }
  function go(ctx,n){
    if(!Number.isInteger(n) || n<1 || n>ctx.total)return false;
    if(pdf){
      pdfFocus=null;
      return read(()=>ctx.view.GoToPage(n)!==false,false)||
             read(()=>ctx.view.ActiveView.GoToPage(n)!==false,false);
    }
    const r=section(ctx.doc,n);
    if(!r || !read(()=>r.Select()!==false,false))return false;
    writerFocus=null;
    read(()=>ctx.view.ScrollIntoView(r,true));
    return true;
  }
  function listen(fn){
    const app=H.api();
    const events=pdf?['WindowActivate','DocumentOpen']:['WindowSelectionChange','WindowActivate','DocumentOpen','DocumentViewFocusIn'];
    events.forEach(name=>read(()=>app.ApiEvent.AddApiEventListener(name,fn)));
    return ()=>events.forEach(name=>read(()=>app.ApiEvent.RemoveApiEventListener(name,fn)));
  }
  const hint=pdf?'Double-click a word or hover in the pane':'Click a word or hover in the pane';
  function unavailable(doc){
    if(doc&&doc.error==='page')return ['Page unavailable','Turn the page in WPS PDF and refresh.'];
    if(doc&&doc.error==='selection')return ['Click in the document','StudyLens follows your insertion point in WPS Writer.'];
    return ['Waiting for '+label+'','Open a file in '+label+' and refresh when it finishes loading.'];
  }
  function empty(data){
    if(data&&data.errors)return ['Text unavailable','Check that WPS can read text from this file and refresh.'];
    return ['No English text found',pdf?'For a scan, choose Scan page. Protected pages and some embedded images may be unavailable.':
           'Click a paragraph with English text. Images in Writer are unsupported.'];
  }
  Object.assign(H,{current,readSlide:pdf?readPDF:readWriter,caret,atCaret,go,listen,hint,unavailable,empty,nearby,
      goHint:pdf?'Use the WPS page number box':'Click the page you want to read'});
  if(pdf)Object.assign(H,{pictures,picture,scanBlocks,pdfViewport});
  else H.writerLayout=writerLayout;
})(window);
