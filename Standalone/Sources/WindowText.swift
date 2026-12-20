import AppKit
import ScreenCaptureKit

/// A single reading window. A display filter prevents pixels from other apps
/// (e.g. a message on top of the slide) from being sent to recognition.
struct WindowText {
    let window: SCWindow
    let display: SCDisplay
    var frame: CGRect { window.frame.intersection(display.frame) }
    var owner: pid_t? { window.owningApplication?.processID }

    enum Failure: Error { case disappeared, outside, noText }
    static func at(_ point: CGPoint, pid: pid_t) async throws -> WindowText {
        guard let id = topWindow(at: point, pid: pid) else { throw Failure.outside }
        let content = try await SCShareableContent.excludingDesktopWindows(true, onScreenWindowsOnly: true)
        guard let window = content.windows.first(where: {
            $0.windowID == id && $0.owningApplication?.processID == pid && $0.frame.contains(point)
        }), let display = content.displays.first(where: { $0.frame.contains(point) }) else {
            throw Failure.disappeared
        }
        return WindowText(window: window, display: display)
    }

    static func topWindow(at point: CGPoint, pid: pid_t) -> CGWindowID? {
        guard let rows = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements],
                                                     kCGNullWindowID) as? [[String:Any]] else { return nil }
        for row in rows {
            guard (row[kCGWindowLayer as String] as? Int) == 0,
                  let rect = row[kCGWindowBounds as String] as? NSDictionary,
                  let frame = CGRect(dictionaryRepresentation: rect), frame.contains(point) else { continue }
            guard row[kCGWindowOwnerPID as String] as? pid_t == pid else { return nil }
            return row[kCGWindowNumber as String] as? CGWindowID
        }
        return nil
    }

    // Include the far end of an enlarged line even if pointing at its first
    // or last word. The vertical extent remains a small strip around the line.
    static func band(at point: CGPoint, in frame: CGRect) -> CGRect {
        let strip = CGRect(x: point.x - 1500, y: point.y - 160, width: 3000, height: 320)
        return strip.intersection(frame).integral.intersection(frame)
    }

    func image(in area: CGRect) async throws -> CGImage {
        let clipped = area.intersection(frame)
        guard !clipped.isNull, clipped.width > 60, clipped.height > 25 else { throw Failure.outside }
        let filter = SCContentFilter(display: display, including: [window])
        let config = SCStreamConfiguration()
        config.showsCursor = false
        config.capturesAudio = false
        config.ignoreShadowsDisplay = true
        config.sourceRect = clipped.offsetBy(dx: -display.frame.minX, dy: -display.frame.minY)
        let scale = min(2, max(1, CGFloat(filter.pointPixelScale)))
        config.width = Int((clipped.width * scale).rounded())
        config.height = Int((clipped.height * scale).rounded())
        return try await SCScreenshotManager.captureImage(contentFilter: filter, configuration: config)
    }

    func recognize(at point: CGPoint, fast: Bool) async throws -> (CGRect, WordPage) {
        let area = Self.band(at: point, in: frame)
        let cg = try await image(in: area)
        try Task.checkCancellation()
        return try await Task.detached(priority: .userInitiated) {
            try Self.read(cg, area: area, at: point, fast: fast)
        }.value
    }

    // With side-by-side pages, a word at either end of the same sentence
    // should produce the same crop. Find sustained changes in paper colour
    // across a strip, ignoring isolated glyphs and thin table borders.
    static func paperColumn(in cg:CGImage, area:CGRect, at point:CGPoint) -> CGRect? {
        let w=Int(area.width.rounded()),h=Int(area.height.rounded())
        let x=Int((point.x-area.minX).rounded()),y=Int((point.y-area.minY).rounded())
        guard w>650,h>60,x>=0,x<w,y>=0,y<h,
              let ctx=CGContext(data:nil,width:w,height:h,bitsPerComponent:8,bytesPerRow:w,
                                space:CGColorSpaceCreateDeviceGray(),bitmapInfo:CGImageAlphaInfo.none.rawValue),
              let bytes=ctx.data?.assumingMemoryBound(to:UInt8.self) else {return nil}
        ctx.draw(cg,in:CGRect(x:0,y:0,width:w,height:h))
        func tone(_ a:Int,_ b:Int,_ column:Bool)->Int {
            let span=column ? 40:85
            let end=min(column ? h:w,b+span)
            let first=max(0,b-span)
            var sum=0,count=0
            for k in stride(from:first,to:end,by:3) {
                sum+=Int(bytes[column ? k*w+a:a*w+k]);count+=1
            }
            return sum/max(count,1)
        }
        func edge(_ direction:Int,_ column:Bool)->Int {
            let center=column ? x:y
            let side=column ? y:x
            let limit=column ? w:h
            let mids=(-10...10).map{tone(min(limit-1,max(0,center+$0)),side,column)}.sorted()
            let mid=mids[10]
            var streak=0,j=center
            while j>=0 && j<limit {
                let different=abs(tone(j,side,column)-mid)>72
                streak=different ? streak+1 : 0
                if streak==6 {return direction>0 ? j-5:j+6}
                j+=direction
            }
            return direction>0 ? limit:0
        }
        let left=edge(-1,true),right=edge(1,true)
        guard right-left>=240,right-left<=1250,(left>0 || right<w),
              x-left>=10,right-x>=10 else {return nil}
        let top=max(y-100,edge(-1,false)),bottom=min(y+100,edge(1,false))
        guard bottom-top>44,y-top>10,bottom-y>10 else {return nil}
        return CGRect(x:area.minX+CGFloat(left),y:area.minY+CGFloat(top),
                      width:CGFloat(right-left),height:CGFloat(bottom-top)).intersection(area)
    }

    static func read(_ cg: CGImage, area: CGRect, at point: CGPoint, fast: Bool) throws -> (CGRect,WordPage) {
        func target(_ rect: CGRect, _ page: WordPage) -> WordBox? {
            let relative=CGPoint(x:(point.x-rect.minX)/rect.width,y:(point.y-rect.minY)/rect.height)
            return page.hit(relative,tolerance:5/rect.width).map {page.words[$0]}
        }
        let ratio=CGFloat(cg.width)/area.width
        let scaleY=CGFloat(cg.height)/area.height
        func focused(_ inner:CGRect, factor:Int) -> WordPage? {
            let crop=CGRect(x:(inner.minX-area.minX)*ratio,y:(inner.minY-area.minY)*scaleY,
                            width:inner.width*ratio,height:inner.height*scaleY)
            guard let part=cg.cropping(to:crop) else {return nil}
            let zoom=ScreenLens.enlarge(part,factor:factor)
            return try? TextLayout.ocr(zoom,hint:.general)
        }
        // Split clearly separated pages before estimating type size. With
        // multiple pages Vision can return boxes spanning two lines.
        if !fast,area.width>1250,let sheet=paperColumn(in:cg,area:area,at:point),
           sheet.width<area.width*0.90,
           let local=focused(sheet,factor:ratio>=1.5 ? 1 : (sheet.width<=780 ? 3:2)),
           target(sheet,local) != nil {
            return (sheet,local)
        }
        let initial=try TextLayout.ocr(ScreenLens.resample(cg,logicalWidth:area.width),hint:.general,fast:fast)
        let first=target(area,initial)
        let height=(first?.rect.height ?? 0)*area.height
        // Re-read small print from the same pixels, never from a later frame.
        guard !fast,first==nil || height*ratio<18 else {return (area,initial)}
        let halfWidth:CGFloat=height<13 ? 542:700
        let inner=CGRect(x:point.x-halfWidth,y:point.y-100,width:halfWidth*2,height:200)
            .integral.intersection(area)
        let factor=(ratio<1.5 && height<13) ? 3 : 2
        guard let better=focused(inner,factor:factor),
              let selected=target(inner,better) else {return (area,initial)}
        let detail=better.sentences[selected.sentence]
        if let first {
            let previous=initial.sentences[first.sentence]
            let oldLine=initial.words[previous.words].reduce(CGRect.null){$0.union($1.rect)}
            let fits=oldLine.minX*area.width+area.minX >= inner.minX-3 &&
                     oldLine.maxX*area.width+area.minX <= inner.maxX+3
            // Never replace a known long line with a clipped end.
            if !fits && detail.words.count<previous.words.count {return (area,initial)}
            if detail.words.count<previous.words.count && previous.text.matches(#"[.?!]$"#) &&
               !detail.text.matches(#"[.?!]$"#) {return (area,initial)}
        }
        return (inner,better)
    }
}
