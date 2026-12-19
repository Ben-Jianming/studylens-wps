import AppKit
let dir=URL(fileURLWithPath:".build/StudyLens.iconset")
try FileManager.default.createDirectory(at:dir,withIntermediateDirectories:true)
for s in [16,32,128,256,512] {
    for scale in [1,2] {
        let n=s*scale
        let bmp=NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:n,pixelsHigh:n,bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current=NSGraphicsContext(bitmapImageRep:bmp)
        let ctx=NSGraphicsContext.current!.cgContext
        ctx.scaleBy(x:CGFloat(n)/1024,y:CGFloat(n)/1024)
        let path=NSBezierPath(roundedRect:NSRect(x:72,y:72,width:880,height:880),xRadius:205,yRadius:205)
        NSGradient(starting:NSColor(srgbRed:0.03,green:0.54,blue:0.46,alpha:1),ending:NSColor(srgbRed:0.03,green:0.25,blue:0.25,alpha:1))!.draw(in:path,angle:285)
        ctx.setLineCap(.round);ctx.setLineJoin(.round)
        func bar(_ x:Int,_ y:Int,_ a:Int,_ b:Int,_ w:CGFloat,_ color:NSColor = .white){
            ctx.setStrokeColor(color.cgColor);ctx.setLineWidth(w);ctx.move(to:CGPoint(x:x,y:y));ctx.addLine(to:CGPoint(x:a,y:b));ctx.strokePath()
        }
        bar(250,731,722,731,65);bar(249,575,433,575,65);bar(249,417,357,417,65);bar(249,260,395,260,65)
        let mint=NSColor(srgbRed:0.68,green:1,blue:0.86,alpha:1)
        bar(707,324,813,214,77,mint)
        ctx.setStrokeColor(mint.cgColor);ctx.setLineWidth(65);ctx.strokeEllipse(in:CGRect(x:466,y:278,width:290,height:290))
        NSGraphicsContext.restoreGraphicsState()
        let dest=dir.appendingPathComponent("icon_\(s)x\(s)"+(scale==1 ? "":"@2x")+".png")
        try bmp.representation(using:.png,properties:[:])!.write(to:dest)
    }
}
