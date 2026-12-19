import AppKit

/// Temporary, click-through ink, owned only by a live task pane. It never
/// becomes the key window and has no text input, selection or save operation.
final class ReadingInk: NSView {
    var lines=[CGRect]()
    var terms=[CGRect]()
    var hint=""
    var chip=CGRect.zero
    var label:[NSAttributedString.Key:Any] = [:]
    override var isFlipped:Bool { true }
    override func draw(_ dirtyRect:NSRect){
        for r in lines {
            NSColor(calibratedRed:0.16,green:0.82,blue:0.64,alpha:0.17).setFill()
            NSBezierPath(roundedRect:r,xRadius:4,yRadius:4).fill()
        }
        for r in terms {
            NSColor(calibratedRed:1,green:0.76,blue:0.18,alpha:0.39).setFill()
            NSBezierPath(roundedRect:r,xRadius:4,yRadius:4).fill()
            NSColor(calibratedRed:0.72,green:0.42,blue:0.03,alpha:0.86).setFill()
            NSBezierPath(roundedRect:CGRect(x:r.minX,y:r.maxY-2,width:r.width,height:2),xRadius:1,yRadius:1).fill()
        }
        guard !hint.isEmpty else {return}
        NSColor(calibratedRed:0.024,green:0.28,blue:0.24,alpha:0.97).setFill()
        NSBezierPath(roundedRect:chip,xRadius:7,yRadius:7).fill()
        (hint as NSString).draw(at:NSPoint(x:chip.minX+11,y:chip.minY+6),withAttributes:label)
    }
}
final class Highlight {
    private var panel:NSPanel?
    private let ink=ReadingInk()
    var visible:Bool { panel?.isVisible == true }
    func hide(){
        panel?.orderOut(nil)
        ink.lines=[];ink.terms=[];ink.hint=""
    }
    // One band per visual line. Do not bridge columns, tables or distant words.
    static func bands(_ rects:[CGRect]) -> [CGRect]{
        var merged=[CGRect]()
        for r in rects {
            if let p=merged.last, abs(p.midY-r.midY)<min(p.height,r.height)*0.58,
               r.minX>=p.minX, r.minX-p.maxX<max(25,min(p.height,r.height)*1.8) {
                merged[merged.count-1]=p.union(r)
            } else {merged.append(r)}
        }
        return merged.map{$0.insetBy(dx:-3,dy:-max(2,min(5,$0.height*0.12)))}
    }
    // Prefer a clear gap beside the word over obscuring the next line.
    // On a dense page the pane can show the definition on its own.
    static func place(_ size:CGSize,near target:CGRect,within bounds:CGRect,avoiding text:[CGRect])->CGRect? {
        let w=size.width,h=size.height
        guard w<bounds.width-8,h<bounds.height-8 else{return nil}
        let x=max(4,min(bounds.width-w-4,target.midX-w/2))
        let below=target.maxY+6,above=target.minY-h-6
        let sides=[target.maxX+8,target.minX-w-8]
        var candidates=[CGPoint(x:x,y:below),CGPoint(x:x,y:above)]
        for left in sides {
            for top in [target.midY-h/2,below,above] {candidates.append(CGPoint(x:left,y:top))}
        }
        for shift in [24,48,72,96] {
            candidates.append(CGPoint(x:x,y:below+CGFloat(shift)))
            candidates.append(CGPoint(x:x,y:above-CGFloat(shift)))
        }
        for p in candidates {
            let box=CGRect(origin:p,size:size)
            if bounds.insetBy(dx:3,dy:2).contains(box) &&
               !text.contains(where:{box.insetBy(dx:-3,dy:-3).intersects($0)}) {return box}
        }
        return nil
    }
    func show(_ lines:[CGRect],_ terms:[CGRect],in area:CGRect,hint:String,obstacles:[CGRect]=[]){
        guard !lines.isEmpty,let height=NSScreen.screens.first?.frame.height else {hide();return}
        let box=CGRect(x:area.minX,y:height-area.maxY,width:area.width,height:area.height)
        if panel==nil {
            let p=NSPanel(contentRect:box,styleMask:[.borderless,.nonactivatingPanel],backing:.buffered,defer:false)
            p.level = .floating
            p.hidesOnDeactivate=false;p.becomesKeyOnlyIfNeeded=true
            p.isOpaque=false;p.backgroundColor = .clear;p.ignoresMouseEvents=true;p.hasShadow=false
            p.isReleasedWhenClosed=false;p.isMovable=false;p.isExcludedFromWindowsMenu=true
            p.collectionBehavior=[.transient,.ignoresCycle,.fullScreenAuxiliary]
            p.contentView=ink
            panel=p
        }
        guard let p=panel else{return}
        if p.frame != box {p.setFrame(box,display:false)}
        func local(_ r:CGRect)->CGRect{r.offsetBy(dx:-area.minX,dy:-area.minY)}
        ink.frame=CGRect(origin:.zero,size:box.size)
        ink.lines=Self.bands(lines).map(local)
        ink.terms=Self.bands(terms).map(local)
        ink.hint=""
        if !hint.isEmpty,let target=ink.terms.first {
            let size=max(15,min(19,round(target.height*0.57)))
            ink.label=[.font:NSFont.systemFont(ofSize:size,weight:.semibold),.foregroundColor:NSColor.white]
            let measure=(hint as NSString).size(withAttributes:ink.label)
            let w=ceil(measure.width)+22,h=ceil(measure.height)+13
            if let slot=Self.place(CGSize(width:w,height:h),near:target,within:ink.bounds,
                                   avoiding:ink.lines+obstacles.map(local)) {
                ink.chip=slot
                ink.hint=hint
            }
        }
        ink.needsDisplay=true
        if !p.isVisible {p.orderFrontRegardless()}
    }
}
