import AppKit
import Vision
import PDFKit

struct PrintLine {
    var text:String
    var words:[WordBox]
    var rect:CGRect
}
enum TextLayout {
    static let token=try! NSRegularExpression(pattern:#"(?i)\b(?:[0-9]+[A-Za-z]+|[A-Za-z][A-Za-z0-9]*(?:[-’'‑/][a-zA-Z0-9]+)*(?:\+\+|#)?)(?![a-zA-Z0-9])"#)
    static let sentenceEnd=try! NSRegularExpression(pattern:#"(?<=[.!?。！？])\s+(?=[A-Z0-9•])"#)
    static func line(_ text:String, fallback:CGRect, at: (NSRange)->CGRect?) -> PrintLine? {
        let ns=text as NSString
        let matches=token.matches(in:text,range:NSRange(location:0,length:ns.length))
        var words=[WordBox]()
        for match in matches {
            let r=match.range
            guard let rect=at(r), rect.width>0,rect.height>0,rect.minX.isFinite,rect.minY.isFinite else {continue}
            let cut=rect.intersection(CGRect(x:0,y:0,width:1,height:1))
            if cut.isNull {continue}
            words.append(WordBox(text:ns.substring(with:r),rect:cut,sentence:0,start:r.location))
        }
        guard !words.isEmpty else {return nil}
        return PrintLine(text:text,words:words,rect:fallback.isNull ? words.reduce(CGRect.null){$0.union($1.rect)} : fallback)
    }
    // PDFKit can group two unrelated columns into one string. Preserve the
    // original word coordinates and cut only at a large horizontal gap.
    static func columns(_ row:PrintLine,aspect:CGFloat)->[PrintLine] {
        guard row.words.count>1 else{return [row]}
        var cuts=[0]
        for i in 1..<row.words.count {
            let prev=row.words[i-1].rect,next=row.words[i].rect
            let height=max(prev.height,next.height)
            if (next.minX-prev.maxX)*aspect > max(height*1.65,0.028*aspect) && abs(prev.midY-next.midY)<height*0.6 {cuts.append(i)}
        }
        if cuts.count==1{return [row]}
        cuts.append(row.words.count)
        let ns=row.text as NSString
        var lines=[PrintLine]()
        for k in 1..<cuts.count {
            let a=cuts[k-1],b=cuts[k]
            let start=a==0 ? 0:row.words[a].start
            let end=b==row.words.count ? ns.length:row.words[b].start
            guard start>=0,end<=ns.length,end>start else {return [row]}
            var words=Array(row.words[a..<b])
            for i in words.indices {words[i].start-=start}
            lines.append(PrintLine(text:ns.substring(with:NSRange(location:start,length:end-start)),words:words,rect:words.reduce(CGRect.null){$0.union($1.rect)}))
        }
        return lines
    }
    static func combine(_ lines:[PrintLine],aspect:CGFloat,hint:Course,explicit:Course?=nil) -> WordPage {
        var words=[WordBox](), passages=[Passage]()
        var last:PrintLine?
        var groupText="", groupStart=0
        func flush() {
            if words.count>groupStart {
                passages.append(Passage(text:groupText,words:groupStart..<words.count))
            }
            groupStart=words.count;groupText=""
        }
        for item in lines.flatMap({columns($0,aspect:aspect)}) {
            let clean=item.text.clean
            guard !clean.isEmpty else {continue}
            if let prev=last {
                let h=max(0.001,max(prev.rect.height,item.rect.height))
                let gap=item.rect.minY-prev.rect.maxY
                let aligned = abs(prev.rect.minX-item.rect.minX)*aspect < max(1.9*h,0.015) || (item.rect.minX>prev.rect.minX && (item.rect.minX-prev.rect.minX)*aspect<h*3)
                let close=gap<h*0.89 && gap > -h*0.55
                let compatible = min(prev.rect.height,item.rect.height)>h*0.66
                let bullet=clean.matches(#"^(?:[◆❖✓➢➤►■●•▪◦▶–—☐]|[-*]\s|\(?[a-zA-Z0-9]{1,3}[\.\)]\s)"#)
                let end=prev.text.clean.matches(#"[.!?;:。？！；：][”')\]]*$"#)
                let continuation=clean.first?.isLowercase == true || prev.text.clean.hasSuffix(",") || prev.text.clean.matches(#"\b(the|to|and|with|of|a|an|for|from|by|in|or|at|is|are)$"#)
                if !(aligned && close && compatible && !bullet && !end && continuation && groupText.count < 470) {flush()}
            }
            let ns=item.text as NSString
            var slices=[NSRange](),offset=0
            for split in sentenceEnd.matches(in:item.text,range:NSRange(location:0,length:ns.length)) {
                let before=ns.substring(to:split.range.location).lowercased()
                if ["e.g.","i.e.","dr.","mr.","vs.","fig."].contains(where:{before.hasSuffix($0)}){continue}
                slices.append(NSRange(location:offset,length:split.range.location-offset))
                offset=NSMaxRange(split.range)
            }
            slices.append(NSRange(location:offset,length:ns.length-offset))
            for (si,range) in slices.enumerated() {
                if si>0 {flush()}
                let block=ns.substring(with:range)
                let content=block.clean
                let indent=(block as NSString).range(of:content).location
                guard !content.isEmpty,indent != NSNotFound else {continue}
                if !groupText.isEmpty {groupText += " "}
                let base=(groupText as NSString).length-range.location-indent
                groupText+=content
                for var w in item.words where NSLocationInRange(w.start,range) {
                    w.sentence=passages.count;w.start=max(0,w.start+base)
                    words.append(w)
                }
            }
            last=item
        }
        flush()
        let body=passages.prefix(30).map(\.text).joined(separator:" ")
        let inferred=Course.infer(body,fallback:hint)
        return WordPage(words:words,sentences:passages,course:explicit ?? inferred,aspect:aspect)
    }

    static func pdf(_ page: PDFPage, hint: Course) -> WordPage {
        let box=page.bounds(for:.cropBox), aspect=box.width/box.height
        guard page.rotation%360==0,let text=page.string,!text.isEmpty,(text as NSString).length<=60000 else {return WordPage(words:[],sentences:[],course:hint,aspect:aspect)}
        let ns=text as NSString
        var out=[PrintLine]()
        let ranges=(try! NSRegularExpression(pattern:#"[^\r\n\u2028\u2029]+"#)).matches(in:text,range:NSRange(location:0,length:ns.length))
        for match in ranges {
            let str=ns.substring(with:match.range)
            if let line=line(str,fallback:.null,at:{ sub in
                let r=NSRange(location:match.range.location+sub.location,length:sub.length)
                guard NSMaxRange(r)<=page.numberOfCharacters, let sel=page.selection(for:r) else {return nil}
                let b=sel.bounds(for:page)
                guard !b.isEmpty,b.width <= box.width*1.01,b.height<=box.height*0.4 else{return nil}
                return CGRect(x:(b.minX-box.minX)/box.width, y:(box.maxY-b.maxY)/box.height, width:b.width/box.width,height:b.height/box.height)
            }) { out.append(line) }
        }
        return combine(out,aspect:aspect,hint:hint)
    }

    static func ocr(_ image:CGImage,hint:Course,fast:Bool=false) throws ->WordPage {
        let request=VNRecognizeTextRequest()
        request.recognitionLevel=fast ? .fast:.accurate
        request.recognitionLanguages=["en-US"]
        request.usesLanguageCorrection = !fast
        request.minimumTextHeight=0.006
        try VNImageRequestHandler(cgImage:image,orientation:.up).perform([request])
        var lines=[PrintLine]()
        func flip(_ rect:CGRect)->CGRect {CGRect(x:rect.minX,y:1-rect.maxY,width:rect.width,height:rect.height)}
        for item in request.results ?? [] {
            guard let candidate=item.topCandidates(1).first else{continue}
            let text=candidate.string
            if let l=line(text,fallback:flip(item.boundingBox),at:{ r in
                guard let sub=Range(r,in:text),let b=try? candidate.boundingBox(for:sub) else {return nil}
                return flip(b.boundingBox)
            }) {lines.append(l)}
        }
        return combine(lines,aspect:CGFloat(image.width)/CGFloat(image.height),hint:hint)
    }
}
