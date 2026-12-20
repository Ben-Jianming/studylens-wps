import SwiftUI
import UniformTypeIdentifiers

struct ScreenSetup:View{
    @ObservedObject var lens:ScreenLens
    @State private var requested=false
    @State private var checking=false
    @StateObject private var check=WindowCheck()
    @Environment(\.dismiss) private var dismiss
    func step(_ id:String,_ title:String,_ tip:String)->some View {
        HStack(alignment:.top,spacing:13) {
            Text(id).font(.system(size:15,weight:.semibold)).foregroundStyle(Palette.pine).frame(width:30,height:30).background(Palette.mint,in:Circle())
            VStack(alignment:.leading,spacing:5){
                Text(title).font(.system(size:16,weight:.semibold))
                Text(tip).font(.system(size:14)).foregroundStyle(Palette.muted).fixedSize(horizontal:false,vertical:true).lineSpacing(4)
            }
        }
    }
    var body:some View {
        VStack(alignment:.leading,spacing:21) {
            if checking && lens.enabled {
                WindowCheckPane(check:check,back:{checking=false})
            } else {
                HStack{LensLogo();Text("跨应用取词").font(.system(size:24,weight:.bold));Spacer()
                    IconButton(icon:"xmark",hint:"关闭"){dismiss()}}
                step("1","允许 StudyLens 读取屏幕","在「系统设置 → 隐私与安全性 → 屏幕与系统音频录制」中开启 StudyLens。若系统提示重新打开，请按提示操作。")
                step("2","在 WPS 或预览中，指向一个英文词","保持原窗口在最前面，按住\(lens.holdOptionOnly ? "任一":"右侧") Option（⌥）键。沿文字移动即可连续查词，松开收起。")
                step("3","加按 Shift（⇧）看整句","适合读长句。识别范围受当前画面限制，句子太长时可以在阅读器中打开原文件。")
                Toggle("左右两侧的 Option 都可以触发",isOn:$lens.holdOptionOnly).toggleStyle(.switch).tint(Palette.pine)
                VStack(alignment:.leading,spacing:7){
                    Label("日常查词仅在按住快捷键时读取指针附近的文字",systemImage:"lock.shield").font(.system(size:14,weight:.semibold))
                    Text("支持 WPS、预览、Word、PowerPoint、Safari、Chrome 等前台窗口。识别与翻译留在本机，不保存截图或使用剪贴板。").font(.system(size:13)).foregroundStyle(Palette.muted).lineSpacing(3)
                }.padding(15).frame(maxWidth:.infinity,alignment:.leading).background(Palette.gray,in:RoundedRectangle(cornerRadius:12))
                if lens.warming {Text("正在后台准备高精度识别，此时使用快速识别。").font(.system(size:13)).foregroundStyle(Palette.muted)}
                if lens.enabled {Label(lens.feedback,systemImage:"checkmark.circle.fill").font(.system(size:13)).foregroundStyle(Palette.pine)}
                if !lens.status.isEmpty {Text(lens.status).font(.system(size:13)).foregroundStyle(.orange)}
                HStack{
                    if lens.enabled {
                        Button("暂停跨应用取词"){lens.stop()}.buttonStyle(SoftPress())
                        Button("示例自检"){checking=true}.buttonStyle(SoftPress())
                        Spacer();Button("完成"){dismiss()}.buttonStyle(SoftPress(primary:true))
                    } else {
                        Button("稍后再说"){dismiss()}.buttonStyle(SoftPress());Spacer()
                        if requested && !lens.permission {
                            Button("打开系统设置"){
                                if let url=URL(string:"x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture"){NSWorkspace.shared.open(url)}
                            }.buttonStyle(SoftPress(primary:true))
                            Button("重新检查"){lens.refresh();if lens.permission{lens.start()}}.buttonStyle(SoftPress())
                        } else {
                            Button(lens.permission ? "启用取词":"请求授权并启用"){requested=true;lens.request()}.buttonStyle(SoftPress(primary:true))
                        }
                    }
                }
            }
        }.padding(28).frame(width:505).background(.white).foregroundStyle(Palette.ink).onAppear{lens.refresh();lens.prepareRecognition()}
    }
}

struct Root: View {
    @ObservedObject var workspace: Workspace
    @State private var targeted = false
    var body: some View {
        VStack(spacing: 0) {
            Header(lens: workspace.lens)
            Divider()
            if let reader = workspace.current {
                TabStrip()
                Divider()
                GeometryReader { g in
                    HStack(spacing: 0) {
                        DocumentArea(reader: reader)
                        Divider()
                        RailView(reader: reader).frame(width: min(421, max(332, g.size.width * 0.302)))
                    }.id(reader.id)
                }
            } else {
                ContentUnavailableView {
                    Label("打开课件开始阅读", systemImage: "doc.on.doc")
                } description: {
                    Text("将多份 PDF、PPT、Word 或图片拖到这里，也可以从课程目录按周打开。")
                } actions: {
                    Button("查看示例课件") { workspace.sample() }.buttonStyle(SoftPress())
                    Button("打开课件") { workspace.openPanel() }.buttonStyle(SoftPress(primary: true))
                }.frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }.environmentObject(workspace)
        .background(.white).tint(Palette.pine).environment(\.colorScheme, .light)
        .frame(minWidth: 930, minHeight: 596)
        .overlay {
            if targeted {
                RoundedRectangle(cornerRadius: 14).fill(Palette.mint.opacity(0.89)).overlay {
                    Label("松开以加入课件标签栏", systemImage: "arrow.down.doc").font(.title).foregroundStyle(Palette.pine)
                }.allowsHitTesting(false)
            }
        }
        .onDrop(of: [UTType.fileURL], isTargeted: $targeted) { workspace.drop($0) }
        .sheet(isPresented: $workspace.screenSheet) {
            ScreenSetup(lens: workspace.lens).preferredColorScheme(.light)
        }
        .sheet(item: $workspace.catalog) { catalog in
            WeekPicker(catalog: catalog).environmentObject(workspace).preferredColorScheme(.light)
        }
        .alert("StudyLens", isPresented: Binding(get: { workspace.error != nil }, set: { if !$0 { workspace.error = nil } })) {
            Button("知道了") { workspace.error = nil }
        } message: { Text(workspace.error ?? "") }
        .ignoresSafeArea(.container, edges: .top)
    }
}
