import AppKit
import PDFKit

// Render the bundled *image-only* fixture without opening a window. Feed the
// actual Vision index to scan-reverse.cjs. No installed add-in or TCC required.
@main struct ScanReverseTest {
    static func main() throws {
        let fixture = URL(fileURLWithPath:"Verification/StudyLens-Scan.pdf")
        guard let pdf = PDFDocument(url:fixture),pdf.pageCount==2 else {fatalError("Missing two-page scan")}
        var result = [[String:Any]]()
        for pageIndex in 0..<2 {
            let page = pdf.page(at:pageIndex)!
            precondition((page.string ?? "").trimmingCharacters(in:.whitespacesAndNewlines).isEmpty)
            let box = page.bounds(for:.mediaBox)
            for zoom: CGFloat in [1,1.25,1.5,2,2.2655] {
                let w = Int((box.width*zoom).rounded()),h = Int((box.height*zoom).rounded())
                let canvas = CGContext(data:nil,width:w,height:h,bitsPerComponent:8,bytesPerRow:w*4,
                    space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue)!
                canvas.setFillColor(CGColor(gray:1,alpha:1))
                canvas.fill(CGRect(x:0,y:0,width:w,height:h))
                canvas.scaleBy(x:CGFloat(w)/box.width,y:CGFloat(h)/box.height)
                canvas.interpolationQuality = .high
                page.draw(with:.mediaBox,to:canvas)
                let area = CGRect(x:0,y:0,width:w,height:h)
                let image = canvas.makeImage()!
                if pageIndex == 0, zoom == 2, let dest = CommandLine.arguments.dropFirst().first {
                    let data = NSBitmapImageRep(cgImage:image).representation(using:.png, properties:[:])!
                    try data.write(to:URL(fileURLWithPath:dest), options:.withoutOverwriting)
                }
                let words = try VisibleWord.read(image,in:area,fast:true)
                let breaks = words.indices.filter { i in
                    i>0 && abs(words[i].rect.midY-words[i-1].rect.midY)>min(words[i].rect.height,words[i-1].rect.height)*0.53
                }
                result.append(["page":pageIndex+1,"zoom":zoom,"keys":words.map{$0.key},"breaks":breaks,
                    "rects":words.map{[$0.rect.minX/zoom,$0.rect.minY/zoom,$0.rect.maxX/zoom,$0.rect.maxY/zoom]}])
            }
        }
        FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject:result))
    }
}
