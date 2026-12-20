import AppKit
import SwiftUI

// Renders the app's own SwiftUI views with bundled teaching examples only.
// This test never reads the display or modifies the user's vocabulary.
enum Auditor {
    static var root=URL(fileURLWithPath:FileManager.default.currentDirectoryPath).appendingPathComponent("Verification")
    static func snap(_ view:NSView,_ name:String) {
        view.layoutSubtreeIfNeeded()
        let rect=view.bounds
        guard let buf=view.bitmapImageRepForCachingDisplay(in:rect) else {fatalError("cannot render")}
        view.cacheDisplay(in:rect,to:buf)
        try! buf.representation(using:.png,properties:[:])!.write(to:root.appendingPathComponent(name+".png"))
        print("Snapshot",name,Int(rect.width),Int(rect.height))
    }
    @MainActor static func wait(_ r:Reader,_ i:Int=0) async{
        for _ in 0..<180 {
            if r.active != nil && r.translation != nil && r.index==i && r.loading.isEmpty {return}
            try? await Task.sleep(for:.milliseconds(50))
        }
        fatalError("No translation")
    }
    static func run(_ c:Controller) {
        Task { @MainActor in
            guard CommandLine.arguments.contains("--verify") else {NSApp.terminate(nil);return}
            setbuf(stdout,nil)
            if CommandLine.arguments.contains("--tabs") {
                do {
                    try await WorkspaceTests.run(c)
                    print("Workspace QA OK")
                } catch {
                    print("FAILED",error.localizedDescription)
                    exit(1)
                }
                NSApp.terminate(nil)
                return
            }
            let r=c.reader!
            let win=c.window!
            let content=win.contentView!
            await wait(r)
            try? await Task.sleep(for:.milliseconds(150))
            print(r.active!.term,r.translation!)
            precondition(r.active?.gloss.zh=="外键" && r.translation?.contains("外键")==true)
            snap(content,"01-阅读器")
            let term=r.active!
            let record=r.savedForm(term)
            c.workspace.save(record);precondition(c.workspace.saved.count==1)
            c.workspace.save(record);precondition(c.workspace.saved.isEmpty)
            let words=r.page!.text.words
            let hit=words.firstIndex(where:{$0.key=="primary"})!
            let p=CGPoint(x:words[hit].rect.midX,y:words[hit].rect.midY)
            r.point(p)
            try? await Task.sleep(for:.milliseconds(500))
            precondition(r.active?.gloss.zh=="主键")
            snap(content,"02-悬停取词")
            r.click(p);precondition(r.pinned)
            r.point(.zero);precondition(r.active?.gloss.zh=="主键")
            r.pinned=false
            r.rail = .page
            r.translatePage()
            for _ in 0..<100{
                if r.pageTranslations.count==r.page!.text.sentences.count{break}
                try? await Task.sleep(for:.milliseconds(50))
            }
            precondition(r.pageTranslations.count==r.page!.text.sentences.count)
            print("page translations",r.pageTranslations.count)
            try? await Task.sleep(for:.milliseconds(150))
            snap(content,"03-重点词汇")
            r.rail = .word
            for i in 1...3 {
                r.go(i);await wait(r,i)
                try? await Task.sleep(for:.milliseconds(150))
                print(r.active!.term,r.translation!)
                if i==1{
                    win.setContentSize(NSSize(width:980,height:650))
                    try? await Task.sleep(for:.milliseconds(200))
                    snap(content,"04-小窗口")
                }
            }
            r.go(0)
            await wait(r,0)
            r.trackReader(p)
            r.previewFlags([.option])
            try? await Task.sleep(for:.milliseconds(80))
            precondition(r.previewing && r.localPreview.qaEntry?.gloss.zh=="主键")
            let popup=r.localPreview.qaPanel!
            precondition(popup.ignoresMouseEvents && popup.isVisible && !popup.isKeyWindow)
            snap(popup.contentView!,"05-指词浮窗")
            r.previewFlags([.option,.shift])
            for _ in 0..<60 {
                if !r.localPreview.qaTranslation.isEmpty {break}
                try? await Task.sleep(for:.milliseconds(50))
            }
            precondition(r.localPreview.qaTranslation.contains("主键"))
            snap(popup.contentView!,"06-整句浮窗")
            r.previewFlags([])
            precondition(!popup.isVisible && !r.previewing)
            r.trackReader(p)
            r.previewFlags([.option,.shift]); r.previewFlags([])
            try? await Task.sleep(for:.milliseconds(180))
            precondition(!popup.isVisible)
            print("Panel word, sentence, non-activation, release and cancellation: OK")
            r.turn(1);r.turn(1);r.turn(1)
            await wait(r,3)
            precondition(r.index==3 && r.active?.gloss.zh=="不一定")
            r.turn(-1);r.turn(-1);r.turn(-1)
            await wait(r,0)
            precondition(r.index==0 && r.active?.gloss.zh=="外键")
            print("Three rapid forward/back key presses: OK")
            // Feed values directly into the input state machine. Nothing is
            // posted to macOS, and this fixture does not read any window.
            let right=CGEventFlags(rawValue:CGEventFlags.maskAlternate.rawValue | 0x40)
            let mock=ScreenLens()
            let sample=r.page!.text
            let firstWord=sample.words.first(where:{$0.key=="foreign"})!
            let rect=CGRect(x:0,y:0,width:1000,height:700)
            let pos=ScreenLens.globalPoint(CGPoint(x:firstWord.rect.midX*1000,y:firstWord.rect.midY*700))
            @MainActor @discardableResult func feed(_ keys:CGEventFlags, mouse:Int=0, host:String="com.apple.Preview")->Bool {
                mock.acceptInput(flags:keys,buttons:mouse,pid:99,id:host,name:"test",at:pos)
            }
            precondition(!feed(right))
            try? await Task.sleep(for:.milliseconds(210))
            precondition(feed(right))
            mock.presentRecognition((rect,sample),at:pos,started:ProcessInfo.processInfo.systemUptime)
            precondition(mock.qaEntry?.gloss.zh=="外键" && mock.panelVisible)
            feed(right.union(.maskShift))
            for _ in 0..<50 {
                if !mock.qaTranslation.isEmpty {break}
                try? await Task.sleep(for:.milliseconds(50))
            }
            precondition(mock.qaTranslation.contains("另一个表的主键") && mock.panelVisible)
            feed(right)
            let current=mock.qaPanel!.contentView as! NSHostingView<LensCard>
            precondition(current.rootView.term=="foreign key" && current.rootView.extra==nil)
            feed([])
            precondition(!mock.panelVisible && mock.feedback.contains("取词和整句已收起"))
            precondition(!feed(right,mouse:1))
            precondition(!feed(right,host:"com.apple.finder"))
            precondition(!feed(right,host:"com.kingsoft.wpsoffice.mac"))
            try? await Task.sleep(for:.milliseconds(210))
            precondition(feed(right,host:"com.kingsoft.wpsoffice.mac"))
            mock.presentRecognition((rect,sample),at:pos,started:ProcessInfo.processInfo.systemUptime)
            precondition(mock.panelVisible)
            feed(right.union(.maskCommand),host:"com.kingsoft.wpsoffice.mac")
            precondition(!mock.panelVisible)
            print("In-process input sequence: hold, Shift, collapse, release, host filters, mouse/Command cancellation OK")
            print("QA OK")
            NSApp.terminate(nil)
        }
    }
}
