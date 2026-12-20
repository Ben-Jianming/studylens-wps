import SwiftUI
import ScreenCaptureKit

/// Explicit, one-shot, sample-only integration check. No keyboard events are
/// posted, no documents are opened and no screenshots are saved.
enum SampleWindow: String, CaseIterable {
    case slides = "StudyLens-WPS.pptx"
    case preview = "StudyLens-Preview.pdf"
    case word = "StudyLens-Word.docx"

    var label: String {
        switch self {
        case .preview: return "预览 · PDF"
        case .slides: return "WPS · PPT"
        case .word: return "WPS · Word"
        }
    }
    func accepts(_ title:String, bundle:String) -> Bool {
        let name=title.clean.lowercased(), exact=rawValue.lowercased()
        let allowed = self == .preview ? bundle.lowercased()=="com.apple.preview" :
            bundle.lowercased().hasPrefix("com.kingsoft.wpsoffice")
        return allowed && (name==exact || name.hasPrefix(exact+" – ") ||
                           name.hasPrefix(exact+" - ") || name.hasPrefix(exact+" — "))
    }
    func find() async throws -> WindowText {
        let content=try await SCShareableContent.excludingDesktopWindows(true,onScreenWindowsOnly:true)
        let matches=content.windows.filter { w in
            w.windowLayer==0 && w.isOnScreen && accepts(w.title ?? "", bundle:w.owningApplication?.bundleIdentifier ?? "")
        }
        guard matches.count==1,let w=matches.first,
              let d=content.displays.max(by: {
                $0.frame.intersection(w.frame).width * $0.frame.intersection(w.frame).height <
                    $1.frame.intersection(w.frame).width * $1.frame.intersection(w.frame).height
              }),w.frame.intersects(d.frame) else { throw WindowText.Failure.disappeared }
        return WindowText(window:w,display:d)
    }

    // Locate words from live pixels, then make a fresh, narrow capture at the
    // estimated pointer position. Never feed the locator's text to the lookup.
    static func targets(_ page:WordPage, rect:CGRect) -> [(String,CGPoint)] {
        let groups=[["foreign","references","primary"],["critical","process","lock"],
                    ["overloading","different"],["sample","deviation"],["necessarily","true"]]
        var best:[(String,CGPoint)]=[], score:CGFloat=0
        for sentence in page.sentences {
            let words=page.words[sentence.words]
            for group in groups {
                var found:[(String,CGPoint)]=[]
                var height:CGFloat=0
                for key in group {
                    guard let word=words.first(where:{$0.key==key}) else {continue}
                    let point=CGPoint(x:rect.minX+word.rect.midX*rect.width,
                                      y:rect.minY+word.rect.midY*rect.height)
                    found.append((key,point));height += word.rect.height
                }
                if found.count>best.count || (found.count==best.count && height>score) {best=found;score=height}
            }
        }
        return best
    }
}

@MainActor
final class WindowCheck: ObservableObject {
    @Published private(set) var status="选择已在当前桌面打开的同名样例。"
    @Published private(set) var pairs:[String]=[]
    @Published private(set) var original=""
    @Published private(set) var translated=""
    @Published private(set) var detail=""
    @Published private(set) var busy=false
    @Published private(set) var selected:SampleWindow = .slides
    private var task: Task<Void,Never>?
    private let lens=ScreenLens()

    func stop() { task?.cancel();lens.clear() }
    func run(_ sample:SampleWindow) {
        guard !busy, CGPreflightScreenCaptureAccess() else {return}
        selected=sample;busy=true;status="正在查找 "+sample.rawValue
        pairs=[];original="";translated="";detail=""
        task=Task { @MainActor [weak self] in
            guard let self else{return}
            defer {self.lens.clear();self.busy=false;self.task=nil}
            do {
                let source=try await sample.find()
                let frame=source.frame
                guard let pid=source.owner else {throw WindowText.Failure.disappeared}
                // Leave out tab names, sidebars, toolbars and the bottom status bar.
                let body=CGRect(x:frame.minX+frame.width*0.12,y:frame.minY+frame.height*0.12,
                                width:frame.width*0.87,height:frame.height*0.82).integral.intersection(frame)
                let image=try await source.image(in:body)
                try Task.checkCancellation()
                let layout=try await Task.detached(priority:.userInitiated) {
                    try TextLayout.ocr(image,hint:.general)
                }.value
                try Task.checkCancellation()
                let points=SampleWindow.targets(layout,rect:body)
                guard !points.isEmpty else {throw WindowText.Failure.noText}
                var positions=[String]()
                var shown=true,hidden=true,unchanged=true,complete=true
                let option=CGEventFlags(rawValue:CGEventFlags.maskAlternate.rawValue | 0x40)
                var times=[Int]()
                for (index,target) in points.enumerated() {
                    let (word,global)=target
                    status="正在识别 "+word+" · \(index+1)/\(points.count)"
                    try Task.checkCancellation()
                    let latest=try await sample.find()
                    guard latest.window.windowID==source.window.windowID,latest.frame==frame else {
                        throw WindowText.Failure.disappeared
                    }
                    let pt=ScreenLens.globalPoint(global)
                    let before=NSWorkspace.shared.frontmostApplication?.processIdentifier
                    guard let host=latest.window.owningApplication else {throw WindowText.Failure.disappeared}
                    @MainActor @discardableResult func input(_ flags:CGEventFlags)->Bool {
                        lens.acceptInput(flags:flags,buttons:0,pid:pid,id:host.bundleIdentifier,
                                         name:host.applicationName,at:pt)
                    }
                    guard !input(option) else {throw WindowText.Failure.noText}
                    try await Task.sleep(for:.milliseconds(200))
                    guard input(option) else {throw WindowText.Failure.noText}
                    let start=ProcessInfo.processInfo.systemUptime
                    let checked=try await sample.find()
                    guard checked.window.windowID==latest.window.windowID,checked.frame==frame else {
                        throw WindowText.Failure.disappeared
                    }
                    let read=try await checked.recognize(at:global,fast:false)
                    try Task.checkCancellation()
                    lens.presentRecognition(read,at:pt,started:start)
                    times.append(Int((ProcessInfo.processInfo.systemUptime-start)*1000))
                    try await Task.sleep(for:.milliseconds(420))
                    guard let first=lens.cardOnScreen else {throw WindowText.Failure.noText}
                    if !first.term.key.split(separator:" ").contains(Substring(word)) {shown=false}
                    pairs.append(first.term+"  ·  "+first.gloss)
                    positions.append("\(word) (\(Int(global.x-frame.minX)), \(Int(global.y-frame.minY)))")
                    if index==0 {
                        input(option.union(.maskShift))
                        for _ in 0..<180 {
                            if let text=lens.cardOnScreen?.extra,!text.isEmpty,text != "正在本机翻译…" {break}
                            try await Task.sleep(for:.milliseconds(70))
                        }
                        guard let full=lens.cardOnScreen,let translation=full.extra,
                              !translation.isEmpty,translation != "正在本机翻译…",
                              !translation.hasPrefix("这句未能翻译") else {throw Offline.LocalFailure.worker}
                        original=full.term;translated=translation
                        // A visible panel alone is not enough. All targeted words
                        // should remain in the line, including its last word.
                        let received=Set(original.key.groups(#"[a-z]+"#))
                        complete=points.allSatisfy {received.contains($0.0)} && original.matches(#"[.?!]$"#)
                        try await Task.sleep(for:.milliseconds(850))
                        input(option)
                        shown = shown && lens.cardOnScreen?.term == first.term
                    }
                    input([])
                    try await Task.sleep(for:.milliseconds(120))
                    hidden = hidden && !lens.panelVisible
                    unchanged = unchanged && before==NSWorkspace.shared.frontmostApplication?.processIdentifier
                }
                let timing=times.map(String.init).joined(separator:" / ")
                let observations=[shown ? "": "词条位置",complete ? "":"原句完整性",hidden ? "":"收起",unchanged ? "":"前台焦点"].filter{!$0.isEmpty}
                status=observations.isEmpty ? "已显示词义和整句，浮窗已收起，焦点未变" : "需要复核 · "+observations.joined(separator:"、")
                detail="\(Int(frame.width)) × \(Int(frame.height))  ·  识别 \(timing) 毫秒\n"+positions.joined(separator:"  ")
            } catch WindowText.Failure.disappeared {
                status="未找到唯一的示例窗口。请打开对应文件，保持该标签可见。"
            } catch WindowText.Failure.noText {
                status="未能定位示例正文。请放大课件，确认文字可见后重试。"
            } catch is CancellationError {
                status="测试已取消"
            } catch Offline.LocalFailure.worker {
                status="已取词，未能获得完整的离线翻译。"
            } catch {
                status="无法读取示例窗口。"+error.localizedDescription
            }
        }
    }
}

struct WindowCheckPane: View {
    @ObservedObject var check:WindowCheck
    let back:()->Void
    var body:some View {
        VStack(alignment:.leading,spacing:17) {
            HStack {LensLogo();Text("示例窗口自检").font(.system(size:22,weight:.bold))
                Spacer(); Button("返回"){check.stop();back()}.buttonStyle(SoftPress())}
            Text("仅读取所选样例窗口。根据画面定位英文，在应用内模拟按住右 ⌥、加按 ⇧ 和松开。不会向系统发送按键。")
                .font(.system(size:14)).foregroundStyle(Palette.muted).lineSpacing(4).fixedSize(horizontal:false,vertical:true)
            VStack(alignment:.leading,spacing:9) {
                ForEach(SampleWindow.allCases,id:\.self) { sample in
                    HStack {
                        Button(sample.label){check.run(sample)}.buttonStyle(SoftPress(primary:check.selected==sample))
                        Text(sample.rawValue).font(.system(size:13)).foregroundStyle(Palette.muted)
                    }
                }
            }.disabled(check.busy)
            VStack(alignment:.leading,spacing:10){
                HStack {if check.busy {ProgressView().controlSize(.small)}
                    Text(check.status).font(.system(size:14,weight:.medium))}
                if !check.pairs.isEmpty {
                    Text(check.pairs.joined(separator:"\n")).font(.system(size:15,weight:.semibold)).lineSpacing(4).foregroundStyle(Palette.pine)
                }
                if !check.original.isEmpty {
                    Divider()
                    Text(check.original).font(.system(size:15)).lineSpacing(3)
                    Text(check.translated).font(.system(size:15,weight:.medium)).foregroundStyle(Palette.pine).lineSpacing(3)
                }
                if !check.detail.isEmpty {Text(check.detail).font(.system(size:12)).foregroundStyle(Palette.muted).lineSpacing(3)}
            }.frame(maxWidth:.infinity,alignment:.leading).fixedSize(horizontal:false,vertical:true)
            .padding(16).background(Palette.gray,in:RoundedRectangle(cornerRadius:12))
        }.onDisappear{check.stop()}
    }
}
