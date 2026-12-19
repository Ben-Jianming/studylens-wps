import AppKit
import ScreenCaptureKit
import Vision

/// A transient index of the document canvas. Pixels and recognized strings
/// never leave this function. The WPS pane matches these IDs to its own text.
struct VisibleWord {
    let key: UInt32
    let rect: CGRect

    static func key(_ string: String) -> UInt32 {
        string.precomposedStringWithCanonicalMapping.lowercased().utf16.reduce(UInt32(2166136261)) {
            ($0 ^ UInt32($1)) &* 16777619
        }
    }
    static let pattern = try! NSRegularExpression(pattern:"[A-Za-z]+[A-Za-z0-9]*")
    static func read(_ image: CGImage, in area: CGRect, fast: Bool) throws -> [VisibleWord] {
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = fast ? .fast : .accurate
        request.recognitionLanguages = ["en-US"]
        request.usesLanguageCorrection = false
        request.minimumTextHeight = 0.004
        try VNImageRequestHandler(cgImage:image,orientation:.up).perform([request])
        func convert(_ r:CGRect) -> CGRect {
            CGRect(x:area.minX+r.minX*area.width, y:area.minY+(1-r.maxY)*area.height,
                   width:r.width*area.width,height:r.height*area.height).intersection(area)
        }
        var pieces = [(CGRect,[VisibleWord])]()
        for result in (request.results ?? []).prefix(700) {
            guard let line=result.topCandidates(1).first else { continue }
            let text = line.string
            let lineRect = convert(result.boundingBox)
            guard !lineRect.isNull, lineRect.height>=6, !text.isEmpty else { continue }
            let matches = pattern.matches(in:text,range:NSRange(text.startIndex...,in:text))
            var entries=[VisibleWord]()
            for match in matches {
                guard let span=Range(match.range,in:text) else {continue}
                var box = lineRect
                if let observation=try? line.boundingBox(for:span) { box=convert(observation.boundingBox) }
                // Some Vision models return the whole line for a short range.
                // Measure proportional advances instead of overlapping all words.
                if (matches.count>1 && box.width >= lineRect.width*0.98) || box.isNull {
                    let attrs:[NSAttributedString.Key:Any]=[.font:NSFont.systemFont(ofSize:18)]
                    let factor = lineRect.width / max(1,(text as NSString).size(withAttributes:attrs).width)
                    let left=(String(text[..<span.lowerBound]) as NSString).size(withAttributes:attrs).width
                    let w=(String(text[span]) as NSString).size(withAttributes:attrs).width
                    box=CGRect(x:lineRect.minX+left*factor,y:lineRect.minY,width:w*factor,height:lineRect.height)
                }
                if box.width>=1 && box.height>=4 && box.height<210 {
                    entries.append(VisibleWord(key:key(String(text[span])),rect:box))
                }
            }
            if !entries.isEmpty { pieces.append((lineRect,entries)) }
        }
        // Keep text split into separate Vision observations on the same baseline
        // together. A stable sort is important for repeated tokens such as key.
        var lines=[(CGRect,[VisibleWord])]()
        for (rect,entries) in pieces.sorted(by:{$0.0.midY<$1.0.midY}) {
            if let last=lines.last,abs(last.0.midY-rect.midY)<min(rect.height,last.0.height)*0.45 {
                lines[lines.count-1].1.append(contentsOf:entries)
            }else{ lines.append((rect,entries)) }
        }
        return Array(lines.flatMap{$0.1.sorted{$0.rect.minX<$1.rect.minX}}.prefix(2400))
    }

    // Some Writer builds lack GetPoint. In a multi-page layout Vision then
    // sees 9–14 pixel letters on a very wide canvas. Split light sheets at the
    // dark gutters and enlarge only their text bands, using the same frame.
    static func writerFallback(_ image:CGImage,in area:CGRect) throws -> [VisibleWord] {
        let w=image.width,h=image.height
        guard w>=500,h>=160,let ctx=CGContext(data:nil,width:w,height:h,bitsPerComponent:8,bytesPerRow:w,
                  space:CGColorSpaceCreateDeviceGray(),bitmapInfo:CGImageAlphaInfo.none.rawValue),
              let pixels=ctx.data?.assumingMemoryBound(to:UInt8.self) else {return try read(image,in:area,fast:true)}
        ctx.draw(image,in:CGRect(x:0,y:0,width:w,height:h))
        func runs(_ count:Int,over:Int,gap:Int,check:(Int)->Bool)->[Range<Int>] {
            var first = -1,end = -1,out=[Range<Int>]()
            for i in 0...count {
                if i<count && check(i) {
                    if first<0 {first=i}
                    end=i+1
                }else if first>=0 && (i==count || i-end>=gap) {
                    if end-first>=over {out.append(first..<end)}
                    first = -1
                }
            }
            return out
        }
        let sheets=runs(w,over:230,gap:5){ x in
            var light=0,count=0
            for y in stride(from:h/8,to:7*h/8,by:11){
                count+=1
                if pixels[y*w+x]>=194 {light+=1}
            }
            return light*10>=count*6
        }
        var results=[VisibleWord](),budget=12_000_000
        for sheet in sheets.prefix(4) {
            if sheet.count>1850 {continue}
            let bands=runs(h,over:4,gap:18){ y in
                var ink=0
                for x in stride(from:sheet.lowerBound+5,to:sheet.upperBound-5,by:2) {
                    if pixels[y*w+x]<152 {ink+=1}
                    if ink>=5 {return true}
                }
                return false
            }
            let factor=sheet.count<780 ? 3:2
            for band in bands.prefix(12) {
                let y=max(0,band.lowerBound-8)
                let bottom=min(h,band.upperBound+8)
                let rectangle=CGRect(x:sheet.lowerBound,y:y,width:sheet.count,height:bottom-y)
                let width=sheet.count*factor,height=(bottom-y)*factor
                guard width*height<=budget,
                      let fragment=image.cropping(to:rectangle),
                      let zoom=CGContext(data:nil,width:width,height:height,bitsPerComponent:8,bytesPerRow:0,
                          space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue) else {continue}
                budget-=width*height
                zoom.interpolationQuality = .high
                zoom.draw(fragment,in:CGRect(x:0,y:0,width:width,height:height))
                let local=rectangle.applying(CGAffineTransform(scaleX:area.width/CGFloat(w),y:area.height/CGFloat(h)))
                    .offsetBy(dx:area.minX,dy:area.minY)
                if let fragment=zoom.makeImage(),let section=try? read(fragment,in:local,fast:true){
                    results.append(contentsOf:section)
                }
            }
        }
        let original=try read(image,in:area,fast:true)
        if results.isEmpty{return original}
        // Keep normal sized words and dark pages where there was no retry.
        let missing=original.filter { box in
            !results.contains(where: { $0.rect.intersects(box.rect) })
        }
        return Array((results+missing).prefix(2400))
    }
}

struct ReadingWindow: Equatable {
    let pid: pid_t
    let id: CGWindowID
    let frame: CGRect
    let area: CGRect
    let doc: UInt32

    static func nameMatches(_ title:String, hash:UInt32) -> Bool {
        var s=title.trimmingCharacters(in:CharacterSet.whitespacesAndNewlines.union(CharacterSet(charactersIn:"*•")))
        if VisibleWord.key(s)==hash { return true }
        for suffix in [" - WPS Office"," - WPS 文字"," - WPS 演示"," - WPS PDF"," [只读]","（只读）"," [Read-Only]"," (Read-Only)"] where s.hasSuffix(suffix) {
            s=String(s.dropLast(suffix.count))
            if VisibleWord.key(s)==hash{return true}
        }
        return false
    }

    /// Match the front application's front document by owner AND file name.
    /// Never fall through to the window behind a sheet, a menu or another app.
    static func current(doc:UInt32, width:CGFloat) -> ReadingWindow? {
        guard let app=NSWorkspace.shared.frontmostApplication,
              app.bundleIdentifier=="com.kingsoft.wpsoffice.mac",
              let rows=CGWindowListCopyWindowInfo([.optionOnScreenOnly,.excludeDesktopElements],kCGNullWindowID)
                as? [[String:Any]] else { return nil }
        for row in rows {
            guard row[kCGWindowOwnerPID as String] as? pid_t == app.processIdentifier,
                  row[kCGWindowLayer as String] as? Int == 0,
                  let raw = row[kCGWindowBounds as String] as? NSDictionary,
                  let frame=CGRect(dictionaryRepresentation:raw),frame.width>160,frame.height>120 else {continue}
            guard let title=row[kCGWindowName as String] as? String, nameMatches(title,hash:doc),
                  let id=row[kCGWindowNumber as String] as? CGWindowID else {return nil}
            // WPS docks the task pane on the right. Also omit the tab bar,
            // status strip, and the outer edges of a Mac window.
            let canvas=CGRect(x:frame.minX+12,y:frame.minY+71,width:frame.width-width-23,height:frame.height-103)
            guard canvas.width>=100,canvas.height>=80 else {return nil}
            return ReadingWindow(pid:app.processIdentifier,id:id,frame:frame,area:canvas,doc:doc)
        }
        return nil
    }
    func words(writer:Bool=false) async throws -> [VisibleWord] {
        let content=try await SCShareableContent.excludingDesktopWindows(true,onScreenWindowsOnly:true)
        guard let window=content.windows.first(where:{$0.windowID==id && $0.owningApplication?.processID==pid}),
              window.owningApplication?.bundleIdentifier=="com.kingsoft.wpsoffice.mac",
              let title=window.title,Self.nameMatches(title,hash:doc),
              abs(window.frame.width-frame.width)<3,abs(window.frame.height-frame.height)<3 else {throw CancellationError()}
        try Task.checkCancellation()
        let filter=SCContentFilter(desktopIndependentWindow:window)
        let config=SCStreamConfiguration()
        config.ignoreShadowsSingleWindow=true
        config.showsCursor=false
        config.capturesAudio=false
        config.includeChildWindows=false
        let scale=min(2.0,max(1.0,CGFloat(filter.pointPixelScale)),2900/frame.width,2200/frame.height)
        config.width=Int((frame.width*scale).rounded())
        config.height=Int((frame.height*scale).rounded())
        let image=try await SCScreenshotManager.captureImage(contentFilter:filter,configuration:config)
        try Task.checkCancellation()
        let local=area.offsetBy(dx:-frame.minX,dy:-frame.minY)
        let pixel=local.applying(CGAffineTransform(scaleX:CGFloat(image.width)/frame.width,y:CGFloat(image.height)/frame.height)).integral
        guard let canvas=image.cropping(to:pixel) else {throw CancellationError()}
        return try await Task.detached(priority:.userInitiated) {
            if writer {return try VisibleWord.writerFallback(canvas,in:area)}
            return try VisibleWord.read(canvas,in:area,fast:true)
        }.value
    }
}
