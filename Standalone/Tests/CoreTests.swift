import AppKit
import Foundation
import PDFKit
enum F:Error{case fail}
@main struct Tests {
    static var checks=0
    static var failed=0
    static func verify(_ ok:Bool,_ msg:String){
        checks+=1
        if !ok {failed+=1; print("FAIL",msg)}
    }
    static let lex=Lexicon.shared
    static func center(_ w:WordBox)->CGPoint {CGPoint(x:w.rect.midX,y:w.rect.midY)}
    static func phrase(_ page:WordPage,_ term:String,_ translation:String) {
        let hits=lex.highlights(page).filter{$0.term.key==term}
        verify(!hits.isEmpty,"missing phrase "+term)
        for hit in hits {
            for i in hit.indices{
                let point=center(page.words[i])
                let id=page.hit(point)
                let q=id.flatMap{lex.resolve(page,at:$0)}
                verify(q?.term.key==term && q?.gloss.zh==translation,"phrase \(term) at \(page.words[i].text) returned \(q?.term ?? "nil")")
            }
        }
    }
    static func checkGeometry(_ data:WordPage) {
        for (i,word) in data.words.enumerated(){
            verify(data.sentences.indices.contains(word.sentence),"sentence id \(i)")
            guard data.sentences.indices.contains(word.sentence) else{continue}
            let s=data.sentences[word.sentence]
            verify(s.words.contains(i),"noncontiguous words")
            let ns=s.text as NSString
            let range=NSRange(location:word.start,length:(word.text as NSString).length)
            verify(NSMaxRange(range)<=ns.length && ns.substring(with:range)==word.text,"invalid offset \(word.text) \(s.text.prefix(32))")
            verify(word.rect.minX>=0 && word.rect.maxX<=1.0001 && word.rect.minY>=0 && word.rect.maxY<=1.0001,"word outside page")
        }
    }
    static func makePage(_ s:String,_ hint:Course)->WordPage {
        let line=TextLayout.line(s,fallback:.null){ r in
            CGRect(x:CGFloat(r.location)/100,y:0.1,width:CGFloat(r.length)/100,height:0.05)
        }
        return TextLayout.combine([line!],aspect:1,hint:hint,explicit:hint)
    }
    static func lookup(_ text:String,_ search:String,_ course:Course,_ zh:String) {
        let page=makePage(text,course)
        let index=page.words.firstIndex(where:{$0.key==search})!
        verify(lex.resolve(page,at:index)?.gloss.zh==zh,"\(search) -> \(zh)")
    }
    static func main()throws{
        setbuf(stdout,nil)
        let root=URL(fileURLWithPath:FileManager.default.currentDirectoryPath)
        let demo=try StudyDocument(file:root.appendingPathComponent("Resources/Tutorial.pdf"),demo:true)
        verify(demo.count==4,"demo count")
        verify(lex.entryCount>395,"term count")
        print("Aliases",lex.entryCount)
        let expected:[(Course,String,String)]=[(.db,"foreign key","外键"),(.os,"critical section","临界区"),(.java,"method overloading","方法重载"),(.math,"not necessarily","不一定")]
        for (i,(course,term,value)) in expected.enumerated(){
            let p=try demo.render(i)
            checkGeometry(p.text)
            verify(p.text.course==course,"wrong subject \(p.text.course)")
            phrase(p.text,term,value)
            verify(p.text.hit(.zero)==nil,"page margin falsely captured a word")
            let start=Date()
            let ocr=try demo.render(i,ocr:true)
            let elapsed=Date().timeIntervalSince(start)
            print("Demo",i+1,"words",p.text.words.count,"ocr",ocr.text.words.count,String(format:"%.3fs",elapsed))
            checkGeometry(ocr.text)
            phrase(ocr.text,term,value)
            if let h=lex.highlights(p.text).first(where:{$0.term.key==term}){
                for index in h.indices {
                    let pt=center(p.text.words[index])
                    verify(ocr.text.hit(pt).flatMap{lex.resolve(ocr.text,at:$0)}?.gloss.zh==value,"OCR coordinates disagree: "+term)
                    let single=lex.resolve(p.text,at:index,single:true)
                    verify(single?.indices.count==1,"single override")
                }
            }
        }
        let right=CGEventFlags(rawValue:CGEventFlags.maskAlternate.rawValue | 0x40)
        let left=CGEventFlags(rawValue:CGEventFlags.maskAlternate.rawValue | 0x20)
        verify(ScreenLens.held(right,either:false),"right Option")
        verify(ScreenLens.held(right.union(.maskShift),either:false),"right Option with Shift")
        verify(!ScreenLens.held(left,either:false) && ScreenLens.held(left,either:true),"left Option only if enabled")
        verify(!ScreenLens.held(right.union(.maskCommand),either:true),"ignore Command")
        verify(!ScreenLens.held(right.union(.maskControl),either:true),"ignore Control")
        verify(!ScreenLens.held(.maskShift,either:true),"ignore Shift by itself")
        let frames:[(CGFloat,CGFloat,CGFloat,CGFloat,CGFloat,CGFloat)]=[
            (2560,1440,840,543,725,1905),(1849,1289,433,481,315,1345)]
        for (w,h,x,y,first,last) in frames {
            for origin in [CGPoint.zero,CGPoint(x:-2800,y:-340)] {
                let rect=CGRect(origin:origin,size:CGSize(width:w,height:h))
                let target=CGRect(x:first+origin.x,y:y+origin.y-20,width:last-first,height:40)
                for px in [x, first+6, last-6] {
                    let band=WindowText.band(at:CGPoint(x:px+origin.x,y:y+origin.y),in:rect)
                    verify(band.contains(target),"full visible sentence at \(w)x\(h)")
                    verify(rect.contains(band) && band.height<=321 && band.width<=3001,"bounded capture")
                }
            }
        }
        var screenMatches=0
        var screenLookups=0
        for w in [840,1280,1580,1849,2190] {
            for (i,(_,term,zh)) in expected.enumerated(){
                let view=try demo.render(i)
                guard let h=lex.highlights(view.text).first(where:{$0.term.key==term}) else{continue}
                let height=Int(Double(w)/Double(view.text.aspect))
                let frame=CGRect(x:0,y:0,width:w,height:height)
                let context=CGContext(data:nil,width:w,height:height,bitsPerComponent:8,bytesPerRow:0,space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue)!
                context.interpolationQuality = .high
                context.draw(view.image,in:frame)
                let first=center(view.text.words[h.indices.lowerBound])
                let region=WindowText.band(at:CGPoint(x:first.x*frame.width,y:first.y*frame.height),in:frame)
                let image=context.makeImage()!.cropping(to:region)!
                let (sample,read)=try WindowText.read(image,area:region,at:CGPoint(x:first.x*frame.width,y:first.y*frame.height),fast:false)
                if i==0 {
                    let line=read.sentences.first(where:{$0.text.lowercased().contains("foreign key")})
                    verify(line?.text.lowercased().contains("references the primary key of another table") == true,"truncated sentence at width \(w)")
                }
                for n in h.indices{
                    let point=center(view.text.words[n])
                    let local=CGPoint(x:(point.x*frame.width-sample.minX)/sample.width,y:(point.y*frame.height-sample.minY)/sample.height)
                    let query=read.hit(local,tolerance:5/sample.width).flatMap{read.screenLookup(at:$0)}
                    let ok=query?.gloss.zh==zh
                    screenLookups+=1;if ok{screenMatches+=1}
                    verify(ok,"crop at width \(w): \(term) -> \(query?.term ?? "nil")")
                }
            }
        }
        print("Controlled screen-size crops (not a live app):",screenMatches,"/",screenLookups)
        let mixed=makePage("A process may enter the critical section only if it holds the lock.",.db)
        let focus=mixed.words.firstIndex(where:{$0.key=="process"})!
        verify(mixed.screenLookup(at:focus)?.course == .os,"critical section dominates background database page")
        verify(mixed.screenLookup(at:focus)?.gloss.zh=="进程","process in a critical section")
        verify(mixed.screenLookup(at:focus,manual:.general)?.gloss.zh=="过程、处理","manual selection has priority")
        let neighboring=makePage("A foreign key references the primary key of another table.",.os)
        verify(neighboring.screenLookup(at:1)?.course == .db,"foreign key dominates background operating systems page")
        lookup("Which of the following statements is not necessarily true?","true",.math,"正确的、成立的")
        lookup("Which of the following statements is false?","false",.exam,"错误的、不成立的")
        lookup("The operating system creates a process.","process",.os,"进程")
        lookup("The CPU processes instructions.","processes",.os,"处理")
        lookup("What does this statement mean?","mean",.math,"意思是、意味着")
        lookup("Calculate the sample mean.","mean",.math,"样本均值")
        lookup("If and only if the condition holds.","if",.math,"当且仅当")
        lookup("Consider the relation.","relation",.math,"关系")
        lookup("Consider the relation.","relation",.db,"关系")
        lookup("Use at least one example.","least",.math,"至少")
        let split=makePage("Test it. A foreign key references another table.",.db)
        verify(split.sentences.count==2,"sentence splitting")
        checkGeometry(split)
        let list=["advantages","requirements","involves","artificial","existence","implementations","stability","feasible","satisfies","preliminary","respect","coherent","allocate","relevant","inaccurate","minimised","evaluate"]
        let tic=Date()
        let missing=list.filter{lex.dictionary($0).zh.isEmpty}
        print("Mac dictionary",list.count-missing.count,"/",list.count,"missing",missing,"time",Date().timeIntervalSince(tic))
        if missing.count == list.count {
            print("Optional English–Chinese dictionary unavailable, skipping coverage check.")
        } else {
            verify(missing.count<=2,"dictionary coverage")
        }
        print("RESULT:",checks,"assertions,",failed,"failed")
        if failed>0{exit(1)}
    }
}
