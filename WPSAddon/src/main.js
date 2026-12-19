/* WPS ribbon entry point. No file writes, network calls, or edits to documents. */
var SLHost = (function () {
  var ref = null, shown = false, lastDoc = null, timer = 0, sequence = 0, loaded = false;
  var instance = Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
  var component = window.StudyLensComponent || 'wpp';
  var key = 'studylens.'+component+'.';
  function read(fn, fallback) { try { var r = fn(); return r == null ? fallback : r; } catch (_) { return fallback; } }
  function app() {
    return read(function(){return window.Application}, null) || window.wps;
  }
  function get(k) {
    var shared = read(function(){return app().PluginStorage.getItem(key+k)}, null);
    return shared != null && shared !== '' ? shared : read(function(){return localStorage.getItem(key+k)},null);
  }
  function save(k, value) {
    read(function(){app().PluginStorage.setItem(key+k,String(value))});
    if (k.indexOf('pane.')!==0 && k.indexOf('command.')!==0)
      read(function(){localStorage.setItem(key+k,String(value))});
  }
  function url(mode, standalone) {
    var path = String(document.location.href).split(/[?#]/)[0];
    return path.slice(0,path.lastIndexOf('/') + 1) + 'panel.html?mode=' + mode +
           (standalone ? '&dialog=1' : '') + '&host=' + instance + '&id=' + Date.now();
  }
  function pane() {
    // Extra workspaces can share PluginStorage but their panes have separate owners.
    if (!ref) return null;
    var id=read(function(){return ref.ID},null);
    if(id==null)return null;
    // A supported lookup can return null after the original pane was disposed.
    // Only retain the cached reference if the host has no lookup method.
    return read(function(){
      var a=app();
      if(!a.GetTaskPane)return ref;
      return a.GetTaskPane(Number(id)) || false;
    },component==='wpp'?ref:null) || null;
  }
  function dialog(mode) {
    var scale = Math.min(2, window.devicePixelRatio || 1);
    app().ShowDialog(url(mode,true), 'StudyLens · Read', Math.round(410*scale), Math.round(640*scale), false);
  }
  function open(mode, auto) {
    var a = app(), obj = pane();
    if (auto && get('auto') === '0') return;
    try {
      if (!obj) {
        obj = a.CreateTaskPane(url(mode,false), 'StudyLens');
        if (!obj) throw Error('missing pane');
        ref = obj;
        save('pane.'+instance, obj.ID);
        read(function(){obj.MinWidth=285});
        read(function(){obj.Width=372});
      } else if (!auto) {
        save('command.'+instance, JSON.stringify({mode:mode, nonce:Date.now()+'-'+(++sequence)}));
      }
      obj.Visible = true;
      shown = true;
    } catch (_) {
      ref=null;
      save('pane.'+instance,'');
      if (!auto) { try {dialog(mode)} catch(e) {alert('Open StudyLens in the normal editing view in WPS.')} }
    }
  }
  function automatic() {
    if (get('auto') === '0') return;
    var a = app(), doc = read(function(){return component==='wpp' ? a.ActivePresentation : a.ActiveDocument},null);
    if (!doc || (component==='wpp' && !read(function(){return doc.Slides.Count},0))) return;
    var id=read(function(){return String(doc.FullName || doc.Name)},'document');
    if (shown && lastDoc===id) return;
    lastDoc=id;
    open('read',true);
  }
  function schedule() {
    clearTimeout(timer);
    timer=setTimeout(automatic,360);
  }
  function closed(doc) {
    var id=read(function(){return String(doc.FullName || doc.Name)},null);
    if (!id || id===lastDoc) {
      clearTimeout(timer);
      shown=false;
      lastDoc=null;
    }
  }
  function onLoad() {
    if (loaded) return true;
    loaded=true;
    var events = component==='wpp' ? ['PresentationOpen','AfterPresentationOpen','NewPresentation','WindowActivate']
      : ['DocumentOpen','DocumentNew','WindowActivate','DocumentViewFocusIn'];
    events.forEach(function(name){
      read(function(){app().ApiEvent.AddApiEventListener(name, schedule)});
    });
    read(function(){app().ApiEvent.AddApiEventListener(component==='wpp'?'PresentationClose':'DocumentAfterClose',closed)});
    schedule();
    [1300,3100,5600].forEach(function(delay){setTimeout(function(){if (!shown) automatic()},delay)});
    // Some PDF workspaces don't report activation to the ribbon.
    if(component==='pdf')setInterval(automatic,2400);
    return true;
  }
  return {onLoad:onLoad,open:open,dialog:dialog};
}());
function StudyLensLoad(ribbonUI) { return SLHost.onLoad(); }
function StudyLensIcon(control) {
  return {slRead:'lens.png',slTerms:'icons/book-open-text.svg',slSaved:'icons/bookmark-simple.svg',
    slRefresh:'icons/arrows-clockwise.svg',slOptions:'icons/gear-six.svg',slWindow:'icons/arrow-square-out.svg'}[control.Id] || 'lens.png';
}
function StudyLensAction(control) {
  var mode = {slTerms:'terms',slSaved:'saved',slRefresh:'refresh',slOptions:'settings'}[control.Id] || 'read';
  if (control.Id === 'slWindow') SLHost.dialog('read');
  else SLHost.open(mode,false);
  return true;
}
