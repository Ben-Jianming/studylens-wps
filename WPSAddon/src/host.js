/* The only WPS properties used for slide content are read-only.
   GotoSlide is used for explicit navigation. No selection is changed. */
(function(g){
  'use strict';
  const key='studylens.'+(g.StudyLensComponent||'wpp')+'.';
  function safe(fn,fallback=null){ try{const v=fn();return v==null?fallback:v}catch(_){return fallback} }
  function api(){return safe(()=>g.Application)||g.wps}
  function get(name,fallback=null){
    const value=safe(()=>api().PluginStorage.getItem(key+name));
    return value!=null && value!==''?value:safe(()=>g.localStorage.getItem(key+name),fallback);
  }
  function set(name,value,sessionOnly=false) {
    let shared=safe(()=>{api().PluginStorage.setItem(key+name,String(value));return true},false);
    let stored=!sessionOnly&&safe(()=>{g.localStorage.setItem(key+name,String(value));return true},false);
    return {shared,stored};
  }
  function item(list,i){
    return safe(()=>list.Item(i))||safe(()=>list(i))||safe(()=>list[i]);
  }
  function count(list){return Math.max(0,Number(safe(()=>list.Count,0)) || 0)}
  function current(){
    const a=api();
    if(!a) return {error:'host'};
    const doc=safe(()=>a.ActivePresentation);
    if(!doc) return {error:'document'};
    const win=safe(()=>a.ActiveWindow) || item(safe(()=>doc.Windows),1);
    const slides=safe(()=>doc.Slides);
    const total=count(slides);
    let slide=safe(()=>win.View.Slide);
    let index=Number(safe(()=>slide.SlideIndex,0));
    if(!index) {
      const selected=safe(()=>win.Selection.SlideRange);
      const s=item(selected,1)||selected;
      index=Number(safe(()=>s.SlideIndex,0));
      if(index) slide=item(slides,index)||s;
    }
    if(!index && total===1){index=1;slide=item(slides,1)}
    if(!index || !slide)return {error:'slide',total};
    const name=safe(()=>String(doc.Name),'');
    const identity=safe(()=>String(doc.FullName),name);
    return {slide,win,total,index,name,id:[identity,index,total,safe(()=>slide.SlideID,0)].join('|')};
  }
  function readSlide(slide) {
    const blocks=[];
    let left=200, truncated=false, images=0, remaining=14000, errors=0;
    function add(text,y,x,cells){
      text=String(text||'').replace(/[\u0000-\u0008\u000e-\u001f]/g,'').trim();
      if(!text || !/[a-zA-Z]/.test(text)) return;
      if(remaining<text.length){
        const last=text.slice(0,remaining).search(/[\r\n.!?]\s*[^.?!\r\n]*$/);
        text=last>0?text.slice(0,last+1):'';
        truncated=true;cells=null;
      }
      if(!text)return;
      remaining-=text.length;
      blocks.push({text,y,x,cells,order:blocks.length});
    }
    function walk(shape,level,baseY,baseX){
      if(!shape||level>7||left<=0||remaining<=0){truncated=true;return}
      left--;
      const type=Number(safe(()=>shape.Type,0));
      if (safe(()=>shape.Visible,-1)===0) return;
      const y=safe(()=>Number(shape.Top),baseY), x=safe(()=>Number(shape.Left),baseX);
      if(type===6) {
        const sub=safe(()=>shape.GroupItems), n=count(sub);
        for(let j=1;j<=n && left>0;j++) walk(item(sub,j),level+1,y,x);
        if(n && !left)truncated=true;
        return;
      }
      if(type===19||safe(()=>Boolean(shape.HasTable),false)){
        const t=safe(()=>shape.Table);
        if(t){
          const rows=count(safe(()=>t.Rows)),cols=count(safe(()=>t.Columns));
          for(let r=1;r<=rows && left>0;r++){
            const row=[];
            for(let c=1;c<=cols && left>0;c++){
              left--;
              let cell=safe(()=>String(t.Cell(r,c).Shape.TextFrame.TextRange.Text),'')
                .replace(/[\u0000-\u0008\u000e-\u001f]/g,'').trim();
              if(cell)row.push(cell);
            }
            add(row.join('   |   '),y+r*0.01,x,row);
          }
          if(left<=0) truncated=true;
          return;
        }
      }
      if(type===13||type===11){images++;return}
      const hasFrame=safe(()=>shape.HasTextFrame,null);
      if(hasFrame===0||hasFrame===false)return;
      const body=safe(()=>shape.TextFrame.TextRange.Text) || safe(()=>shape.TextFrame2.TextRange.Text);
      if(body) add(body,y,x);
      else if(hasFrame && safe(()=>Boolean(shape.TextFrame.HasText)))errors++;
    }
    const shapes=safe(()=>slide.Shapes), total=count(shapes);
    for(let i=1;i<=total && left>0 && remaining>0;i++) walk(item(shapes,i),0,i,0);
    if(total>200||left<=0)truncated=true;
    blocks.sort((a,b)=>Math.abs(a.y-b.y)<0.001 ? a.x-b.x || a.order-b.order : a.y-b.y);
    return {blocks:blocks.map(x=>x.text),tableCells:blocks.map(x=>x.cells||null),truncated,images,errors,shapes:total};
  }
  function caret(win) {
    const s=safe(()=>win.Selection);
    if(Number(safe(()=>s.Type,0))!==3) return null;
    const range=safe(()=>s.TextRange);
    if(!range)return null;
    const all=safe(()=>range.Parent.TextRange.Text,'')||safe(()=>item(s.ShapeRange,1).TextFrame.TextRange.Text,'');
    const selected=safe(()=>range.Text,'');
    const start=Math.max(0,Number(safe(()=>range.Start,1))-1);
    return {all,selected,start};
  }
  // Text only, with a strict work budget. Never select or display a neighbour.
  function nearby(page){
    const slides=safe(()=>api().ActivePresentation.Slides);
    function peek(index,tail){
      if(!slides || index<1 || index>page.total)return '';
      const shapes=safe(()=>item(slides,index).Shapes),n=count(shapes);
      const lines=[];
      for(let k=0;k<Math.min(n,12);k++){
        const s=item(shapes,tail?n-k:k+1);
        if(!s||safe(()=>s.Visible,-1)===0||!safe(()=>s.HasTextFrame))continue;
        const text=safe(()=>s.TextFrame.TextRange.Text,'');
        if(typeof text==='string'&&text)lines.push(tail?text.slice(-650):text.slice(0,650));
        if(lines.join(' ').length>=1500)break;
      }
      return tail?lines.reverse().join(' ').slice(-1500):lines.join(' ').slice(0,1500);
    }
    return {before:peek(page.index-1,true),after:peek(page.index+1,false)};
  }
  function go(win,n) {return safe(()=>{win.View.GotoSlide(n);return true},false)}
  function visible(){
    if (safe(()=>document.hidden,false)) return false;
    if (safe(()=>location.search.includes('dialog=1'),false))return true;
    const id=get('pane.'+safe(()=>new URLSearchParams(location.search).get('host'),''));
    if(id==null || id==='')return true;
    return safe(()=>api().GetTaskPane(Number(id)).Visible,true)!==false;
  }
  function listen(fn){
    const a=api(), events=['SlideSelectionChanged','WindowSelectionChange','WindowActivate','AfterPresentationOpen','PresentationClose'];
    events.forEach(name=>safe(()=>a.ApiEvent.AddApiEventListener(name,fn)));
    return ()=>events.forEach(name=>safe(()=>a.ApiEvent.RemoveApiEventListener(name,fn)));
  }
  g.Slides={api,get,set,current,readSlide,caret,go,visible,listen,nearby};
})(window);
