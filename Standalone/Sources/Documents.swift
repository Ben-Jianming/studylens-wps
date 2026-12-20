import AppKit
import PDFKit
import UniformTypeIdentifiers

struct DocError:LocalizedError {
    var message:String
    init(_ text:String) {message=text}
    var errorDescription:String? { message }
}
struct CanvasPage {
    var image:CGImage
    var text:WordPage
    var source:String
}

/// A document is used by one serial queue only. No annotations are saved to the file.
final class StudyDocument {
    static let extensions=["pdf","pptx","ppt","docx","doc","png","jpg","jpeg","heic","tif","tiff","webp"]
    static let types = extensions.compactMap{UTType(filenameExtension:$0)}
    static func supports(_ url: URL) -> Bool {
        url.isFileURL && extensions.contains(url.pathExtension.lowercased())
    }
    let file:URL
    let title:String
    let count:Int
    let course:Course
    let kind:String
    let demo:Bool
    let pdf:PDFDocument?
    private let bitmap:CGImage?
    init(file:URL,demo:Bool=false)throws {
        self.file=file;self.demo=demo
        let ext=file.pathExtension.lowercased()
        guard Self.supports(file) else {throw DocError("请打开 PDF、PPT、Word 文档或常见图片。")}
        let title=demo ? "英文课件体验" : file.deletingPathExtension().lastPathComponent
        self.title=title
        course=demo ? .general:Course.infer(file.path)
        var doc:PDFDocument?
        if ext=="pdf" {
            doc=PDFDocument(url:file)
            kind=demo ? "示例课件":"PDF"
            bitmap=nil
        } else if ["ppt","pptx","doc","docx"].contains(ext) {
            doc=try Self.office(file)
            kind=ext.uppercased()+" · 阅读副本"
            bitmap=nil
        } else {
            guard let src=CGImageSourceCreateWithURL(file as CFURL,nil),
                  let image=CGImageSourceCreateThumbnailAtIndex(src,0,[kCGImageSourceCreateThumbnailFromImageAlways:true,kCGImageSourceCreateThumbnailWithTransform:true,kCGImageSourceThumbnailMaxPixelSize:3300] as CFDictionary) else {throw DocError("图片无法读取，请换一张清晰的图片。")}
            kind="图片";bitmap=image
        }
        if let doc {
            if doc.isLocked {throw DocError("文档已加密。请在原软件解锁并确认文档可用于学习。")}
            if !doc.allowsCopying && !doc.allowsContentAccessibility {throw DocError("这份 PDF 限制读取文字，请使用有读取权限的版本。")}
            if doc.pageCount==0 {throw DocError("没有可阅读的页面。")}
        } else if bitmap==nil {throw DocError("文件无法打开，请检查格式或在原软件中导出 PDF。")}
        count=doc?.pageCount ?? 1
        pdf=doc
    }
    static var officePath:URL? {
        #if QA
        if let path = ProcessInfo.processInfo.environment["STUDYLENS_TEST_SOFFICE"],
           FileManager.default.isExecutableFile(atPath: path) { return URL(fileURLWithPath: path) }
        #endif
        let candidates = ["/Applications/LibreOffice.app/Contents/MacOS/soffice",
                          NSHomeDirectory() + "/Applications/LibreOffice.app/Contents/MacOS/soffice"]
        return candidates.first(where:{FileManager.default.isExecutableFile(atPath:$0)}).map{URL(fileURLWithPath:$0)}
    }
    static func office(_ file:URL)throws ->PDFDocument {
        guard let tool=officePath else {throw DocError("打开 Word 或 PPT 需要本机应用程序目录中的 LibreOffice。也可以先将课件导出为 PDF 再打开。")}
        let fm=FileManager.default, temp=fm.temporaryDirectory.appendingPathComponent("StudyLens-"+UUID().uuidString,isDirectory:true)
        try fm.createDirectory(at:temp,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
        defer {try? fm.removeItem(at:temp)}
        let profile=temp.appendingPathComponent("profile",isDirectory:true)
        let user=profile.appendingPathComponent("user",isDirectory:true)
        try fm.createDirectory(at:user,withIntermediateDirectories:true)
        let config="""
        <?xml version="1.0" encoding="UTF-8"?>
        <oor:items xmlns:oor="http://openoffice.org/2001/registry">
        <item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="MacroSecurityLevel" oor:op="fuse"><value>3</value></prop></item>
        <item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="DisableMacrosExecution" oor:op="fuse"><value>true</value></prop></item>
        </oor:items>
        """
        try config.write(to:user.appendingPathComponent("registrymodifications.xcu"), atomically:true,encoding:.utf8)
        let local=temp.appendingPathComponent("source."+file.pathExtension.lowercased())
        try fm.copyItem(at:file,to:local)
        let p=Process()
        p.executableURL=tool
        p.arguments=["-env:UserInstallation="+profile.absoluteString,"--headless","--norestore","--nodefault","--nolockcheck","--convert-to","pdf","--outdir",temp.path,local.path]
        p.standardOutput=FileHandle.nullDevice;p.standardError=FileHandle.nullDevice
        try p.run()
        let timeout=DispatchWorkItem { [weak p] in if let p,p.isRunning {p.terminate()} }
        DispatchQueue.global().asyncAfter(deadline:.now()+65,execute:timeout)
        p.waitUntilExit();timeout.cancel()
        guard p.terminationStatus==0,let data=try? Data(contentsOf:temp.appendingPathComponent("source.pdf")),let doc=PDFDocument(data:data) else {throw DocError("无法生成本地阅读副本。请检查文件是否加密，或在原软件导出 PDF。")}
        return doc
    }
    func render(_ index:Int,ocr:Bool=false)throws ->CanvasPage {
        if let image=bitmap {
            return CanvasPage(image:image,text:try TextLayout.ocr(image,hint:course),source:"图片识字")
        }
        guard let page=pdf?.page(at:index) else{throw DocError("这一页无法载入。")}
        let b=page.bounds(for:.cropBox)
        guard b.width>0,b.height>0,b.width/b.height<25,b.height/b.width<25 else {throw DocError("页面尺寸不正常。")}
        let scale=CGFloat(2360)/max(b.width,b.height)
        let rotated=page.rotation%180 != 0
        let size=CGSize(width:(rotated ? b.height:b.width)*scale,height:(rotated ? b.width:b.height)*scale)
        let rendered=page.thumbnail(of:size,for:.cropBox)
        guard let image=rendered.cgImage(forProposedRect:nil,context:nil,hints:nil) else{throw DocError("页面渲染失败，请重新打开文档。")}
        var items=TextLayout.pdf(page,hint:course)
        var label="原文取词"
        if items.empty || ocr || rotated {
            items=try TextLayout.ocr(image,hint:course)
            label="图片识字"
        }
        return CanvasPage(image:image,text:items,source:label)
    }
}
