import AppKit
import PDFKit

@main struct VisibleWordsTest {
    static func main() throws {
        guard let path=CommandLine.arguments.dropFirst().first,let doc=PDFDocument(url:URL(fileURLWithPath:path)) else {fatalError("PDF fixture required")}
        var hits=0,checked=0
        for (index,expected) in [(0,["foreign","primary","domain","columns"]),(1,["finite","example"]),(2,["keywords","insensitive","sensitive"]),(5,["mean","deviation"])]{
            let p=doc.page(at:index)!,box=p.bounds(for:.mediaBox)
            for scale: CGFloat in [1,1.95] {
                let area=CGRect(x:180,y:160,width:box.width*scale,height:box.height*scale)
                let image=p.thumbnail(of:area.size,for:.mediaBox)
                guard let cg=image.cgImage(forProposedRect:nil,context:nil,hints:nil) else{fatalError("Image missing")}
                let start=Date()
                let words=try VisibleWord.read(cg,in:area,fast:true)
                let text=p.string! as NSString
                var missed=[String]()
                for term in expected {
                    let range=term=="sensitive" ? text.range(of:term,options:.backwards):text.range(of:term)
                    precondition(range.location != NSNotFound)
                    let r=p.selection(for:range)!.bounds(for:p)
                    let sourcePoint=CGPoint(x:area.minX+scale*r.midX,y:area.minY+scale*(box.height-r.midY))
                    checked+=1
                    if let hit=ReadingBridge.hit(sourcePoint,words:words),words[hit].key==VisibleWord.key(term){hits+=1}
                    else{missed.append(term)}
                }
                precondition(ReadingBridge.hit(.zero,words:words)==nil)
                print("Synthetic PDF",index+1,"scale",scale,"words",words.count,"ms",Int(-start.timeIntervalSinceNow*1000),"missed",missed)
            }
        }
        let bands=Highlight.bands([CGRect(x:20,y:20,width:55,height:18),CGRect(x:81,y:21,width:82,height:18),
                                   CGRect(x:190,y:76,width:75,height:18),CGRect(x:420,y:77,width:46,height:18)])
        precondition(bands.count==3)
        let a=CGRect(x:0,y:0,width:900,height:500)
        let target=CGRect(x:225,y:200,width:88,height:23)
        let lines=[CGRect(x:20,y:200,width:790,height:23),CGRect(x:20,y:228,width:680,height:23)]
        let bubble=Highlight.place(CGSize(width:112,height:32),near:target,within:a,avoiding:lines)!
        precondition(bubble.maxY<target.minY && !lines.contains{ $0.intersects(bubble) })
        precondition(Highlight.place(CGSize(width:140,height:30),near:target,within:a,avoiding:[a])==nil)
        precondition(ReadingBridge.checkedRects([[155,165,45,22],[202,165,47,22]],area:a)?.count==2)
        precondition(ReadingBridge.checkedRects([[-2,0,400,12]],area:a)==nil)
        precondition(ReadingBridge.checkedRects([[150,470,50,60]],area:a)==nil)
        precondition(ReadingBridge.checkedRects([[103,204,40,3]],area:a)==nil)
        precondition(ReadingBridge.checkedRects([[200,375,45,22]],area:a)?.first?.minX==200)
        precondition(ReadingBridge.checkedRects([],area:a)==nil)
        precondition(ReadingBridge.checkedRects([[30,10,870,113],[30,130,870,113]],area:a)==nil)
        let docHash=VisibleWord.key("Lesson.pdf")
        precondition(ReadingWindow.nameMatches("Lesson.pdf - WPS Office",hash:docHash))
        precondition(!ReadingWindow.nameMatches("Other Lesson.pdf",hash:docHash))
        print("PDF text coordinates resolved",hits,"of",checked)
        if hits<checked-2 {exit(1)}
    }
}
