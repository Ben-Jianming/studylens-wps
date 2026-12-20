import SwiftUI
import ScreenCaptureKit
import AppKit
import PDFKit

enum Palette {
    static let ink=Color(red:0.10,green:0.17,blue:0.20)
    static let muted=Color(red:0.34,green:0.41,blue:0.45)
    static let pine=Color(red:0.0,green:0.42,blue:0.37)
    static let mint=Color(red:0.88,green:0.955,blue:0.927)
    static let sea=Color(red:0.06,green:0.29,blue:0.27)
    static let gray=Color(red:0.944,green:0.953,blue:0.954)
    static let line=Color.black.opacity(0.095)
}

struct LensCard:View {
    var term:String
    var gloss:String
    var origin:String
    var extra:String?
    var body:some View {
        VStack(alignment:.leading,spacing:9) {
            HStack(spacing:6) {
                Image(systemName:"text.magnifyingglass").foregroundStyle(Palette.pine).font(.system(size:14,weight:.semibold))
                Text(origin).font(.system(size:12,weight:.medium)).foregroundStyle(Palette.muted)
                Spacer(minLength:4)
                Text("StudyLens").font(.system(size:12,weight:.semibold)).foregroundStyle(Palette.pine)
            }
            Text(term).font(.system(size:20,weight:.semibold)).foregroundStyle(Palette.ink).lineLimit(3)
            Text(gloss).font(.system(size:17,weight:.medium)).lineSpacing(3).lineLimit(4).foregroundStyle(Palette.pine)
            if let extra,!extra.isEmpty {
                Divider()
                Text(extra).font(.system(size:14)).foregroundStyle(Palette.ink).lineSpacing(4).lineLimit(8)
            }
        }.frame(width:322,alignment:.leading).padding(17)
        .background(.white,in:RoundedRectangle(cornerRadius:16,style:.continuous))
        .overlay(RoundedRectangle(cornerRadius:16,style:.continuous).strokeBorder(Palette.line))
        .fixedSize()
        .environment(\.colorScheme,.light)
    }
}

final class FloatingLens {
    private(set) var panel:NSPanel?
    func show(_ card:LensCard, near anchor:NSPoint, avoid:CGFloat=16) {
        let host=NSHostingView(rootView:card)
        let panel=self.panel ?? {
            let p=NSPanel(contentRect:.zero,styleMask:[.nonactivatingPanel,.borderless],backing:.buffered,defer:false)
            p.isOpaque=false;p.hasShadow=true;p.backgroundColor = .clear;p.ignoresMouseEvents=true
            p.hidesOnDeactivate=false;p.isFloatingPanel=true;p.isReleasedWhenClosed=false
            p.level = .popUpMenu;p.animationBehavior = .none
            p.collectionBehavior=[.canJoinAllSpaces,.fullScreenAuxiliary,.transient,.ignoresCycle]
            self.panel=p;return p
        }()
        guard let screen=NSScreen.screens.first(where:{$0.frame.contains(anchor)}) ?? NSScreen.main else{return}
        let visible=screen.visibleFrame.insetBy(dx:10,dy:10)
        let size=host.fittingSize
        var pos=NSPoint(x:min(anchor.x-14,visible.maxX-size.width),y:anchor.y-avoid-size.height)
        if pos.y<visible.minY {pos.y=anchor.y+avoid}
        pos.x=max(pos.x,visible.minX);pos.y=min(pos.y,visible.maxY-size.height)
        panel.contentView=host
        panel.setFrame(NSRect(origin:pos,size:size),display:true)
        #if QA
        panel.setFrameOrigin(NSPoint(x:-4800,y:-4500))
        panel.orderBack(nil)
        #else
        panel.orderFrontRegardless()
        #endif
    }
    func hide(){panel?.orderOut(nil)}
}

final class ScreenLens:ObservableObject {
    @Published var enabled=false
    @Published var permission=false
    @Published var status=""
    @Published var feedback="还没有触发跨应用取词"
    private var startedAt:TimeInterval=0
    @Published private(set) var warming=false
    private var attemptedWarmup=false
    func prepareRecognition() {
        guard !attemptedWarmup,let file=Bundle.main.url(forResource:"Tutorial",withExtension:"pdf") else{return}
        attemptedWarmup=true;warming=true
        // Apple may compile the local recognition model once for a new application.
        // Warm from an included exercise, never from another application's screen.
        DispatchQueue.global(qos:.utility).async { [weak self] in
            autoreleasepool {
                if let doc=PDFDocument(url:file), let page=doc.page(at:0),
                   let image=page.thumbnail(of:CGSize(width:800,height:540),for:.cropBox).cgImage(forProposedRect:nil,context:nil,hints:nil) {
                    _=try? TextLayout.ocr(image,hint:.db)
                }
            }
            DispatchQueue.main.async {
                self?.warming=false;self?.cache=nil;self?.lastPoint=NSPoint(x:-1e8,y:-1e8)
            }
        }
    }
    @Published var holdOptionOnly = UserDefaults.standard.bool(forKey:"useLeftOption") {
        didSet { UserDefaults.standard.set(holdOptionOnly,forKey:"useLeftOption"); clear() }
    }
    var courseOverride:Course?
    static let allowedPrefixes = [
        "com.kingsoft.wpsoffice","com.apple.preview","com.apple.iwork.keynote","com.apple.iwork.pages",
        "com.microsoft.powerpoint","com.microsoft.word","com.microsoft.onenote","com.adobe.reader","com.adobe.acrobat",
        "com.readdle.pdfexpert","com.goodnotes","com.goodnotesapp","net.sourceforge.skim-app.skim",
        "com.apple.safari","com.google.chrome","com.microsoft.edgemac","org.mozilla.firefox","com.apple.textedit"
    ]
    private var timer:Timer?
    private let popup=FloatingLens()
    #if QA
    var qaPanel:NSPanel? {popup.panel}
    var qaEntry:Lookup? {current}
    var qaTranslation:String {translation}
    #endif
    private var began:TimeInterval=0
    private var stableSince:TimeInterval=0
    private var observedPoint=NSPoint.zero
    private var generation=0
    private var activePID:pid_t?
    private var busy=false, expanded=false, holding=false, hasCard=false
    private var lastPoint=NSPoint(x:-1e8,y:-1e8)
    private var current:Lookup?
    private var anchor=NSPoint.zero
    private var translation=""
    private var captureTime:TimeInterval=0
    private var captureTask:Task<Void,Never>?
    private var cacheWindow:CGWindowID?
    private var showedTranslation=false
    private var reportedTime:String?
    private var hostName=""
    private var cache:(CGRect,WordPage)?

    var hotkey:String { holdOptionOnly ? "⌥" : "右 ⌥" }
    func refresh() {
        permission=CGPreflightScreenCaptureAccess()
        if UserDefaults.standard.bool(forKey:"screenLensOn") && permission && !enabled {start()}
        if !permission && enabled {stop()}
    }
    func request() {
        UserDefaults.standard.set(true,forKey:"screenLensOn")
        if CGPreflightScreenCaptureAccess() || CGRequestScreenCaptureAccess() {
            permission=true;start()
        } else {
            status="请在系统设置中允许 StudyLens 录制屏幕，再切回这里。"
        }
    }
    func start() {
        guard CGPreflightScreenCaptureAccess() else{return}
        permission=true;enabled=true;status="";prepareRecognition()
        UserDefaults.standard.set(true,forKey:"screenLensOn")
        if timer==nil {
            let t=Timer(timeInterval:0.04,repeats:true){[weak self] _ in self?.tick()}
            t.tolerance=0.007;RunLoop.main.add(t,forMode:.common);timer=t
        }
    }
    func stop() {
        UserDefaults.standard.set(false,forKey:"screenLensOn")
        timer?.invalidate();timer=nil;enabled=false;clear()
    }
    func clear(){
        captureTask?.cancel();captureTask=nil;busy=false
        generation+=1;holding=false;activePID=nil;current=nil;cache=nil;expanded=false;hasCard=false
        cacheWindow=nil;showedTranslation=false;reportedTime=nil
        translation="";lastPoint=NSPoint(x:-1e8,y:-1e8);popup.hide()
    }
    static func held(either:Bool)->Bool {
        held(CGEventSource.flagsState(.combinedSessionState),either:either)
    }
    static func held(_ flags:CGEventFlags,either:Bool)->Bool {
        guard flags.contains(.maskAlternate), !flags.contains(.maskCommand), !flags.contains(.maskControl) else{return false}
        // NX_DEVICERALTKEYMASK. No key-down hooks or input-monitoring permission.
        return either || (flags.rawValue & 0x40) != 0
    }
    private func beginLookup(pid:pid_t, point:NSPoint) {
        clear()
        holding=true;activePID=pid;observedPoint=point
        began=ProcessInfo.processInfo.systemUptime;stableSince=began
        feedback="已检测到 Option 键"
    }
    private func expand(_ shift:Bool) {
        guard shift != expanded else {return}
        expanded=shift
        if let look=current {display(look)}
    }
    private func endLookup() {
        let time=reportedTime, expandedOnce=showedTranslation
        clear()
        if let time {
            let modes=expandedOnce ? "取词和整句":"取词"
            feedback="\(hostName) · \(modes)已收起 · \(time)"
        }
    }
    // State transitions are shared by the live timer and the sample check.
    // The latter supplies input values locally and never posts any system event.
    @discardableResult
    func acceptInput(flags:CGEventFlags,buttons:Int,pid:pid_t,id:String,name:String,at pt:NSPoint)->Bool {
        guard Self.held(flags,either:holdOptionOnly),buttons==0,
              Self.allowedPrefixes.contains(where:{ id.lowercased().hasPrefix($0) }) else {
            if holding {endLookup()}
            return false
        }
        if !holding || activePID != pid {
            beginLookup(pid:pid,point:pt)
            hostName=name
        }
        expand(flags.contains(.maskShift))
        let now=ProcessInfo.processInfo.systemUptime
        if hypot(pt.x-observedPoint.x,pt.y-observedPoint.y)>3 {
            observedPoint=pt;stableSince=now
        }
        return now-began>0.17 && now-stableSince>0.055 && !busy && hypot(pt.x-lastPoint.x,pt.y-lastPoint.y)>=4
    }
    func tick() {
        guard enabled else {return}
        let flags=CGEventSource.flagsState(.combinedSessionState)
        if !holding && !flags.contains(.maskAlternate) {return}
        let pt=NSEvent.mouseLocation
        let app=NSWorkspace.shared.frontmostApplication
        guard acceptInput(flags:flags,buttons:NSEvent.pressedMouseButtons,pid:app?.processIdentifier ?? -1,
                          id:app?.bundleIdentifier ?? "",name:app?.localizedName ?? "阅读窗口",at:pt),
              let app else {return}
        let now=ProcessInfo.processInfo.systemUptime
        let point=Self.globalPoint(pt)
        guard let windowID=WindowText.topWindow(at:point,pid:app.processIdentifier) else {
            if hasCard {popup.hide();hasCard=false}
            current=nil;translation="";cache=nil;lastPoint=pt;return
        }
        if let (r,words)=cache,cacheWindow==windowID,now-captureTime<1.3,r.insetBy(dx:36,dy:20).contains(point) {
            startedAt=now;present(words,at:pt,in:r);lastPoint=pt;return
        }
        let request=generation
        startedAt=now
        lastPoint=pt;busy=true;popup.hide();hasCard=false
        current=nil;translation=""
        captureTask=Task { @MainActor [weak self] in
            guard let self else{return}
            defer {if generation==request {busy=false;captureTask=nil}}
            do {
                let region=try await WindowText.at(point,pid:app.processIdentifier)
                guard generation==request,holding,region.window.windowID==windowID,
                      NSWorkspace.shared.frontmostApplication?.processIdentifier==activePID,
                      Self.held(either:holdOptionOnly),NSEvent.pressedMouseButtons==0 else{return}
                let (area,words)=try await region.recognize(at:point,fast:warming)
                guard generation==request,holding,NSWorkspace.shared.frontmostApplication?.processIdentifier==activePID,
                      Self.held(either:holdOptionOnly),NSEvent.pressedMouseButtons==0 else{return}
                let p=NSEvent.mouseLocation
                guard WindowText.topWindow(at:Self.globalPoint(p),pid:app.processIdentifier)==windowID else{return}
                captureTime=ProcessInfo.processInfo.systemUptime;cache=(area,words);cacheWindow=windowID
                if area.contains(Self.globalPoint(p)){present(words,at:p,in:area);lastPoint=p}
            } catch WindowText.Failure.outside, WindowText.Failure.disappeared, is CancellationError {
                return
            } catch {
                guard generation==request,holding,NSWorkspace.shared.frontmostApplication?.processIdentifier==activePID else{return}
                feedback="未能读取或识别窗口，请检查权限"
                popup.show(LensCard(term:"暂时无法读取屏幕",gloss:"请检查录屏权限，或在阅读器中打开文档。",origin:"跨应用取词"),near:pt)
                hasCard=true
            }
        }
    }
    static func resample(_ image:CGImage,logicalWidth:CGFloat)->CGImage {
        guard CGFloat(image.width)<1.45*logicalWidth, image.width<1700 else{return image}
        return enlarge(image,factor:2)
    }
    static func enlarge(_ image:CGImage,factor:Int)->CGImage {
        guard factor>1,image.width*factor<=4500,
              let ctx=CGContext(data:nil,width:image.width*factor,height:image.height*factor,bitsPerComponent:8,bytesPerRow:0,space:CGColorSpaceCreateDeviceRGB(), bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue) else{return image}
        ctx.interpolationQuality = .high
        ctx.draw(image,in:CGRect(x:0,y:0,width:ctx.width,height:ctx.height))
        return ctx.makeImage() ?? image
    }
    static func globalPoint(_ pt:NSPoint)->CGPoint { CGPoint(x:pt.x,y:(NSScreen.screens.first?.frame.height ?? 0)-pt.y) }
    // The sample check reads the real panel contents after layout, not a second translation.
    var cardOnScreen:LensCard? {
        guard let p=popup.panel,p.isVisible,p.ignoresMouseEvents,!p.isKeyWindow,
              p.frame.width>0,p.frame.height>0,
              NSScreen.screens.contains(where: { $0.frame.intersects(p.frame) }),
              let host=p.contentView as? NSHostingView<LensCard> else{return nil}
        return host.rootView
    }
    var panelVisible:Bool {popup.panel?.isVisible == true}
    func presentRecognition(_ read:(CGRect,WordPage),at pt:NSPoint,started:TimeInterval) {
        startedAt=started;present(read.1,at:pt,in:read.0)
    }
    private func present(_ data:WordPage,at pt:NSPoint,in rect:CGRect) {
        let point=Self.globalPoint(pt)
        let unit=CGPoint(x:(point.x-rect.minX)/rect.width,y:(point.y-rect.minY)/rect.height)
        guard let i=data.hit(unit,tolerance:5/rect.width),let look=data.screenLookup(at:i,manual:courseOverride) else {
            feedback="未识别到指向的英文，请把鼠标移到文字中间"
            current=nil;popup.hide();hasCard=false;translation="";return
        }
        if current?.id==look.id && current?.sentence==look.sentence && hasCard {return}
        if current?.sentence != look.sentence || current?.course != look.course {translation=""}
        current=look;anchor=pt
        let millis=Int(1000*(ProcessInfo.processInfo.systemUptime-startedAt))
        if reportedTime==nil {reportedTime="识别耗时 \(millis) 毫秒"}
        feedback="已识别英文 · "+(millis==0 ? "复用本次识别结果" : "本机识别耗时 \(millis) 毫秒")
        display(look)
    }
    // The reader can demonstrate the same panel using its own text coordinates,
    // with no screen capture and no system permissions.
    func preview(_ q:Lookup?,at pt:CGPoint,expanded:Bool) {
        guard let q else {if holding {clear()};return}
        if holding && current?.id==q.id && current?.sentence==q.sentence && self.expanded==expanded {return}
        if !holding || current?.id != q.id || current?.sentence != q.sentence {clear()}
        holding=true;current=q;anchor=pt;self.expanded=expanded;display(q)
    }
    private func display(_ look:Lookup) {
        let pending=look.gloss.zh.isEmpty
        let message=pending ? "正在查译…" : look.gloss.zh
        let source=look.course == .general ? "本地取词" : look.course.label
        let label = expanded ? source+"  ·  离线机译" : source+"  ·  加按 ⇧ 看整句"
        let extra:String? = expanded ? (translation.isEmpty ? "正在本机翻译…" : translation) : (look.gloss.subject == .exam ? look.gloss.note : nil)
        if expanded && !translation.isEmpty && !translation.hasPrefix("这句未能翻译") {showedTranslation=true}
        popup.show(LensCard(term:expanded ? look.sentence : look.term,gloss:message,origin:label,extra:extra),near:anchor,avoid:26);hasCard=true
        guard pending || (expanded && translation.isEmpty) else{return}
        let request=generation,needsSentence=expanded
        let strings=(pending ? [look.term] : [])+(needsSentence ? [look.sentence] : [])
        Offline.shared.translate(strings,course:look.course){ [weak self] lines in
            guard let self,self.generation==request,self.current?.id==look.id,self.current?.sentence==look.sentence,self.holding else{return}
            var modified=look
            if pending {modified.gloss.zh=lines.first.flatMap{$0.isEmpty || $0.key==look.term.key ? nil : $0} ?? "词典未收录"}
            if needsSentence {self.translation=lines.last.flatMap{$0.isEmpty ? nil : $0} ?? "这句未能翻译，请在阅读器中查看。"}
            self.current=modified;self.display(modified)
        }
    }
}
