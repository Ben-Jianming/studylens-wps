import AppKit

/// The engine responds to the signed-in user's local WPS panes only. A short
/// lease protects against stale highlights if a pane is hidden or destroyed.
final class ReadingBridge {
    private let overlay=Highlight()
    private var watchdog:Timer?
    private var scan:Task<Void,Never>?
    private var generation=0
    private var session=""
    private var target:ReadingWindow?
    private var words=[VisibleWord]()
    private var width:CGFloat=0
    private var sampleTime=0.0
    private var lastAction=0.0
    private var moved=0.0
    private var anchor=CGPoint(x:-100000,y:-100000)
    private var reverse=false
    private var writer=false
    private var ticket=0
    private var hover = -1
    private var failed=false
    private var snooze=false
    var paused:Bool {
        get{snooze}
        set{snooze=newValue;reset()}
    }

    private var now:TimeInterval { ProcessInfo.processInfo.systemUptime }
    private func advance(){
        ticket=ticket>=2_147_483_646 ? 1:ticket+1
    }
    private var pointer:CGPoint {
        let p=NSEvent.mouseLocation
        return CGPoint(x:p.x,y:(NSScreen.screens.first?.frame.height ?? 0)-p.y)
    }
    private func invalidate(){
        generation += 1
        scan?.cancel();scan=nil
        words=[];sampleTime=0;hover = -1;failed=false
        overlay.hide()
    }
    func reset(){
        invalidate()
        session="";target=nil;writer=false;anchor=CGPoint(x:-100000,y:-100000)
        watchdog?.invalidate();watchdog=nil
    }
    private func alive(_ window:ReadingWindow)->Bool {
        guard NSWorkspace.shared.frontmostApplication?.processIdentifier==window.pid else {return false}
        return ReadingWindow.current(doc:window.doc,width:width)==window
    }
    private func motion(_ p:CGPoint)->Bool {
        abs(p.x-anchor.x)>4 || abs(p.y-anchor.y)>4
    }
    private func scrolled(since:TimeInterval)->Bool {
        CGEventSource.secondsSinceLastEventType(.combinedSessionState,eventType:.scrollWheel)<max(0,now-since)
    }
    private func tick(){
        guard let current=target else {reset();return}
        if now-lastAction>1.5 || NSWorkspace.shared.frontmostApplication?.processIdentifier != current.pid { reset();return }
        guard overlay.visible||scan != nil else {return}
        // Clear faster than the network polling loop, including while typing,
        // moving, scrolling or switching applications.
        if !alive(current) || scrolled(since:sampleTime) ||
           CGEventSource.secondsSinceLastEventType(.combinedSessionState,eventType:.keyDown)<0.095 {
            invalidate();moved=now;return
        }
        if motion(pointer)||NSEvent.pressedMouseButtons != 0 {
            overlay.hide();hover = -1
        }
    }
    private func capture(_ window:ReadingWindow,writer:Bool){
        invalidate()
        let gen=generation
        sampleTime=now
        scan=Task { @MainActor [weak self] in
            let result=try? await window.words(writer:writer)
            guard let self,self.generation==gen else {return}
            self.scan=nil
            guard self.target==window,self.alive(window),!self.scrolled(since:self.sampleTime) else {
                self.invalidate();return
            }
            self.words=result ?? []
            self.failed=result==nil
            self.advance()
        }
    }
    static func hit(_ p:CGPoint,words:[VisibleWord])->Int?{
        var best:Int?
        var score=CGFloat.greatestFiniteMagnitude
        for (k,word) in words.enumerated() {
            let r=word.rect
            let dx=max(0,max(p.x-r.maxX,r.minX-p.x)),dy=max(0,max(p.y-r.maxY,r.minY-p.y))
            guard dx<=min(6,max(2,r.height*0.23)),dy<=min(5,max(2,r.height*0.18)) else {continue}
            let cost=dx+dy*2+abs(r.midY-p.y)/max(1,r.height)
            if cost<score {score=cost;best=k}
        }
        return best
    }
    static func checkedRects(_ input:[[Int]],area:CGRect)->[CGRect]? {
        guard (1...72).contains(input.count) else {return nil}
        var boxes=[CGRect]()
        for r in input {
            guard r.count==4,(1...1024).contains(r[2]),(4...140).contains(r[3]) else{return nil}
            let b=CGRect(x:r[0],y:r[1],width:r[2],height:r[3])
            guard area.contains(b) else {return nil}
            boxes.append(b)
        }
        // A line of words cannot cover an entire document. Refuse oversized
        // or disjoint drawing requests even from a paired pane.
        guard boxes.reduce(CGFloat(0),{ $0+$1.width*$1.height })<=area.width*area.height*0.30 else{return nil}
        return boxes
    }
    private func mark(_ msg:[String:Any])->[String:Any]{
        guard let window=target,alive(window),ticket==msg["ticket"] as? Int,scan==nil,
              sampleTime>0,let strong=msg["strong"] as? [Int],
              !scrolled(since:sampleTime),!motion(pointer),NSEvent.pressedMouseButtons==0,
              CGEventSource.secondsSinceLastEventType(.combinedSessionState,eventType:.keyDown)>=0.36,
              CGPreflightScreenCaptureAccess() else { return ["state":"stale"] }
        let lines:[CGRect],terms:[CGRect]
        if writer {
            guard msg["op"] as? String=="wordMark",let input=msg["boxes"] as? [[Int]],
                  let boxes=Self.checkedRects(input,area:window.area),
                  strong.allSatisfy({boxes.indices.contains($0)}),
                  reverse || strong.contains(where:{ boxes[$0].insetBy(dx:-3,dy:-2).contains(pointer) })
            else {return ["state":"stale"]}
            lines=boxes;terms=strong.sorted().map{boxes[$0]}
        }else{
            guard msg["op"] as? String=="mark",let ids=msg["ids"] as? [Int],
                  ids.count<=128,!ids.isEmpty,ids.allSatisfy({words.indices.contains($0)}),
                  strong.allSatisfy({ids.contains($0)}),
                  reverse || (hover>=0 && ids.contains(hover)) else {return ["state":"stale"]}
            lines=ids.sorted().map{words[$0].rect};terms=strong.sorted().map{words[$0].rect}
        }
        let hint = reverse ? "" : (msg["hint"] as? String ?? "")
        overlay.show(lines,terms,in:window.area,hint:hint,obstacles:writer ? lines:words.map{$0.rect})
        return ["state":"marked","count":lines.count]
    }
    func handle(_ msg:[String:Any]) -> [String:Any] {
        guard let token=msg["session"] as? String,let op=msg["op"] as? String else{return ["state":"invalid"]}
        if op=="close" || op=="clear" {
            if session==token {
                if op=="close" { reset() } else { overlay.hide();hover = -1 }
            }
            return ["state":"idle"]
        }
        if paused {return ["state":"paused"]}
        if op=="mark" || op=="wordMark" { return session==token ? mark(msg):["state":"stale"] }
        let direct=op=="wordPoint" || op=="wordFind"
        guard op=="watch" || op=="find" || (direct && msg["host"] as? String=="wps"),
              let doc=(msg["doc"] as? NSNumber)?.uint32Value,
              let paneWidth=msg["width"] as? Int,let delay=msg["delay"] as? Int else{return ["state":"invalid"]}
        guard CGPreflightScreenCaptureAccess() else{return ["state":"permission"]}
        guard NSWorkspace.shared.frontmostApplication?.bundleIdentifier=="com.kingsoft.wpsoffice.mac" else {
            if !session.isEmpty {reset()}
            return ["state":"away"]
        }
        guard let window=ReadingWindow.current(doc:doc,width:CGFloat(paneWidth)) else {
            if token==session {reset()}
            return ["state":"different"]
        }
        let fromPanel=op=="find" || op=="wordFind",point=pointer
        let changed=target != window || session != token || writer != direct
        if changed {
            reset()
            session=token;target=window;width=CGFloat(paneWidth);writer=direct
            watchdog=Timer.scheduledTimer(withTimeInterval:0.083,repeats:true){ [weak self] _ in self?.tick() }
        }
        lastAction=now
        let moving=motion(point) || reverse != fromPanel
        if moving {anchor=point;moved=now;overlay.hide();hover = -1}
        reverse=fromPanel
        if scrolled(since:sampleTime), sampleTime>0 {invalidate();moved=now}
        if !fromPanel && !window.area.contains(point) {
            overlay.hide();hover = -1
            return ["state":"outside"]
        }
        if NSEvent.pressedMouseButtons != 0 || scrolled(since:now-0.19) ||
            CGEventSource.secondsSinceLastEventType(.combinedSessionState,eventType:.keyDown)<0.36 {
            if sampleTime>0{invalidate()}
            moved=now;return ["state":"moving"]
        }
        if !fromPanel && now-moved<Double(delay)/1000{return ["state":"moving"]}
        if writer {
            // For Writer, ask WPS to resolve a stationary in-document point
            // before using any pixels. Never disclose points outside the
            // document or when the user is pointing inside the pane.
            if sampleTime==0 || moving || sampleTime<moved {advance();sampleTime=now}
            var data:[String:Any]=["state":"position","ticket":ticket,"shown":overlay.visible]
            if !reverse {
                data["x"]=Int(point.x.rounded());data["y"]=Int(point.y.rounded())
            }
            data["area"]=[Int(window.area.minX.rounded(.up)),Int(window.area.minY.rounded(.up)),
                          Int(window.area.maxX.rounded(.down)),Int(window.area.maxY.rounded(.down))]
            return data
        }
        // A stationary pointer never starts a stream. Reuse only indices, not
        // images, until a new view, scroll or later movement requires a refresh.
        if scan != nil {return ["state":"waiting"]}
        if sampleTime==0 || (now-sampleTime>5 && (fromPanel && moving || sampleTime<moved)) {
            capture(window,writer:msg["host"] as? String=="wps")
            return ["state":"waiting"]
        }
        if failed{return ["state":"failed"]}
        hover=fromPanel ? -1:Self.hit(point,words:words) ?? -1
        if hover<0 && !fromPanel{return ["state":"blank"]}
        var result:[String:Any]=["state":"ready","ticket":ticket,"hit":hover,"shown":overlay.visible]
        if (msg["known"] as? Int) != ticket {
            result["keys"]=words.map{$0.key}
            result["breaks"]=words.indices.filter { i in
                i>0 && abs(words[i].rect.midY-words[i-1].rect.midY)>min(words[i].rect.height,words[i-1].rect.height)*0.53
            }
        }
        return result
    }
}

/// Fixed stdin/stdout protocol to the engine's own Python child. There is no
/// UI automation, clipboard transfer, global keyboard hook or file-based IPC.
final class PanePipes {
    let input=Pipe(),output=Pipe()
    private let writer=DispatchQueue(label:"StudyLens.Replies")
    func start(_ reader:ReadingBridge) {
        let incoming=output.fileHandleForReading,outgoing=input.fileHandleForWriting
        DispatchQueue.global(qos:.utility).async { [weak self] in
            var buffer=Data()
            while true {
                let data=incoming.availableData
                if data.isEmpty{return}
                buffer.append(data)
                while let end=buffer.firstIndex(of:10) {
                    let line=buffer.prefix(upTo:end)
                    defer { buffer.removeSubrange(...end) }
                    guard let msg=(try? JSONSerialization.jsonObject(with:line)) as? [String:Any],
                          let serial=msg["serial"] as? Int else {continue}
                    DispatchQueue.main.async { [weak self] in
                        var result=reader.handle(msg)
                        result["serial"]=serial
                        guard var response=try? JSONSerialization.data(withJSONObject:result) else {return}
                        response.append(10)
                        let bytes=response
                        self?.writer.async { try? outgoing.write(contentsOf:bytes) }
                    }
                }
                if buffer.count>65536{return}
            }
        }
    }
}
