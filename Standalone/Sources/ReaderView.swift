import SwiftUI
import AppKit

struct SoftPress:ButtonStyle {
    var primary=false
    func makeBody(configuration:Configuration)->some View {
        configuration.label.font(.system(size:14,weight:.medium))
            .foregroundStyle(primary ? Color.white : Palette.ink)
            .padding(.horizontal,14).frame(height:37)
            .background(primary ? Palette.pine : Color.white,in:RoundedRectangle(cornerRadius:10))
            .overlay(RoundedRectangle(cornerRadius:10).strokeBorder(Palette.line))
            .opacity(configuration.isPressed ? 0.76:1)
            .scaleEffect(configuration.isPressed ? 0.97:1)
            .contentShape(Rectangle())
    }
}
struct IconButton:View {
    var icon:String
    var hint:String
    var active=false
    var disabled=false
    var action:()->Void
    @State private var hovering=false
    var body:some View {
        Button(action:action){
            Image(systemName:icon).font(.system(size:15,weight:.medium)).frame(width:34,height:34)
                .foregroundStyle(active ? Palette.pine:Palette.muted)
                .background(active ? Palette.mint:hovering ? Palette.gray:Color.clear,in:RoundedRectangle(cornerRadius:9))
                .contentShape(Rectangle())
        }.buttonStyle(.plain).disabled(disabled).opacity(disabled ? 0.32:1)
        .onHover{hovering=$0}.help(hint).accessibilityLabel(hint)
    }
}
struct LensLogo:View {
    var body:some View {
        ZStack{
            RoundedRectangle(cornerRadius:10).fill(LinearGradient(colors:[Palette.pine,Palette.sea],startPoint:.topLeading,endPoint:.bottomTrailing))
            Image(systemName:"text.magnifyingglass").font(.system(size:20,weight:.semibold)).foregroundStyle(.white)
        }.frame(width:35,height:35)
    }
}
struct Header:View {
    @EnvironmentObject var workspace:Workspace
    @ObservedObject var lens:ScreenLens
    var body:some View {
        HStack(spacing:12) {
            LensLogo()
            Text("StudyLens").font(.system(size:21,weight:.bold)).tracking(-0.65)
            Divider().frame(height:20).padding(.horizontal,4)
            Label("本机离线",systemImage:"checkmark.shield").font(.system(size:13)).foregroundStyle(Palette.muted)
            Spacer()
            Button{ workspace.screenSheet=true } label: {
                HStack(spacing:8){
                    Image(systemName:"macwindow.on.rectangle")
                    Text("跨应用取词")
                    Circle().fill(lens.enabled ? Palette.pine:Color.orange).frame(width:7,height:7)
                    Text(lens.enabled ? lens.hotkey:"未开启").foregroundStyle(lens.enabled ? Palette.pine:Palette.muted).font(.system(size:12))
                }
            }.buttonStyle(SoftPress()).help("在 WPS、预览等软件中按住 Option 取词")
            Button { workspace.openPanel(weeks: true) } label: {
                Label(workspace.scanning ? "查找周次…" : "按周打开", systemImage: "calendar")
            }.buttonStyle(SoftPress()).disabled(workspace.scanning)
                .help("选一个课程总目录，一次打开各科同一周的课件")
            Button{ workspace.openPanel() } label:{Label("打开课件",systemImage:"folder.badge.plus")}
                .buttonStyle(SoftPress(primary:true)).disabled(workspace.scanning)
                .help("一次选择多份课件，也可以直接拖入 · ⌘O")
        }.foregroundStyle(Palette.ink).padding(.leading,84).padding(.trailing,22).frame(height:64).background(.white)
    }
}
struct SubHeader:View {
    @EnvironmentObject var workspace:Workspace
    @ObservedObject var reader:Reader
    var body:some View {
        HStack(spacing:10) {
            Image(systemName:reader.doc?.demo == true ? "book.closed":"doc.text").foregroundStyle(Palette.pine)
            Text(reader.doc?.title ?? reader.title).font(.system(size:15,weight:.semibold)).lineLimit(1).truncationMode(.middle)
            if let doc=reader.doc,!doc.demo {Text(doc.kind).font(.system(size:12)).foregroundStyle(Palette.muted)}
            else if reader.doc?.demo == true {
                Text("按住 ⌥ 试用浮窗，加按 ⇧ 看整句").font(.system(size:12)).foregroundStyle(Palette.muted).lineLimit(1)
            }
            Spacer(minLength:6)
            Menu{
                Button(reader.manual==nil ? "✓  自动识别":"自动识别"){reader.manual=nil}
                ForEach(Course.academic+[.general],id:\.self){c in
                    Button((reader.manual==c ? "✓  ":"")+c.label){reader.manual=c}
                }
            } label: {
                HStack(spacing:5){Text(reader.course.label);Image(systemName:"chevron.down").font(.system(size:10,weight:.semibold))}
            }.menuStyle(.borderlessButton).menuIndicator(.hidden).fixedSize()
            .help("切换课程语境，同时用于跨应用取词")
            Divider().frame(height:18)
            if reader.doc?.pdf != nil {
                Button {
                    reader.go(reader.index,ocr:!reader.isOCR)
                } label:{Label(reader.isOCR ? "恢复原文":"识别图片",systemImage:"viewfinder")}
                .buttonStyle(.plain).help("用本机 OCR 重新识别本页，适合图片和扫描件")
            }
            Menu{
                Button("查看示例课件"){workspace.sample()}
                Button("重新载入原文件"){
                    reader.reload()
                }
                Button("跨应用取词设置"){workspace.screenSheet=true}
            }label:{Image(systemName:"ellipsis.circle").font(.system(size:16))}
            .menuStyle(.borderlessButton).menuIndicator(.hidden).fixedSize().help("更多操作")
        }.font(.system(size:13,weight:.medium)).foregroundStyle(Palette.muted).padding(.horizontal,26).frame(height:56)
    }
}

struct Paper:View {
    @EnvironmentObject var workspace:Workspace
    @ObservedObject var reader:Reader
    let page:CanvasPage
    let size:CGSize
    func rect(_ index:Int)->CGRect {
        let r=page.text.words[index].rect
        return CGRect(x:r.minX*size.width,y:r.minY*size.height,width:r.width*size.width,height:r.height*size.height)
    }
    var body:some View{
        ZStack(alignment:.topLeading){
            Image(decorative:page.image,scale:1).resizable().interpolation(.high)
                .frame(width:size.width,height:size.height)
            Canvas{ctx,_ in
                if reader.rail == .page {
                    for item in reader.highlights {
                        for i in item.indices where page.text.words.indices.contains(i) {
                            let r=rect(i)
                            ctx.fill(Path(roundedRect:CGRect(x:r.minX,y:r.maxY-3,width:r.width,height:3),cornerRadius:1),with:.color(Palette.pine.opacity(0.54)))
                        }
                    }
                }
                if let active=reader.active,reader.rail != .book {
                    for i in active.indices where page.text.words.indices.contains(i) {
                        let r=rect(i)
                        ctx.fill(Path(roundedRect:r.insetBy(dx:-1.8,dy:-1.2),cornerRadius:3),with:.color(Color(red:0.20,green:0.84,blue:0.64).opacity(0.30)))
                        ctx.fill(Path(CGRect(x:r.minX,y:r.maxY,width:r.width,height:1.6)),with:.color(Palette.pine.opacity(0.85)))
                    }
                }
            }.allowsHitTesting(false)
            if reader.rail == .word, !reader.previewing, !reader.pinned,let p=reader.pointer,
               page.text.words.indices.contains(p),let l=reader.active, l.indices.contains(p),l.known {
                let hit=rect(p)
                Text(l.gloss.zh).font(.system(size:15,weight:.semibold)).lineLimit(2).multilineTextAlignment(.center)
                    .foregroundStyle(.white).padding(.horizontal,13).padding(.vertical,8)
                    .background(Palette.sea,in:RoundedRectangle(cornerRadius:10))
                    .shadow(color:.black.opacity(0.15),radius:5,y:3)
                    .frame(width:228)
                    .position(x:max(118,min(size.width-118,hit.midX)),y:hit.minY>59 ? hit.minY-30:hit.maxY+30).allowsHitTesting(false)
            }
        }.frame(width:size.width,height:size.height)
        .contentShape(Rectangle())
        .onContinuousHover {phase in
            switch phase {
            case .active(let pt):
                let pos=CGPoint(x:pt.x/size.width,y:pt.y/size.height)
                reader.trackReader(pos)
                reader.point(pos,hoverMode:workspace.hoverMode)
            case .ended:reader.leave()
            }
        }
        .onTapGesture(coordinateSpace:.local){pt in reader.click(CGPoint(x:pt.x/size.width,y:pt.y/size.height))}
        .clipShape(RoundedRectangle(cornerRadius:6))
        .overlay(RoundedRectangle(cornerRadius:6).strokeBorder(Palette.line).allowsHitTesting(false))
        .shadow(color:.black.opacity(0.075),radius:12,y:4)
    }
}

struct DocumentArea:View {
    @EnvironmentObject var workspace:Workspace
    @ObservedObject var reader:Reader
    @State private var jumping=false
    @State private var dest=""
    @State private var scroll = ScrollPosition()
    var body:some View {
        VStack(spacing:0) {
            SubHeader(reader:reader)
            GeometryReader{g in
                if let page=reader.page {
                    let ratio=CGFloat(page.image.width)/CGFloat(page.image.height)
                    let width=min(max(1,g.size.width-48),max(1,g.size.height-34)*ratio)*reader.zoom
                    let size=CGSize(width:width,height:width/ratio)
                    ScrollView([.horizontal,.vertical]){
                        Paper(reader:reader,page:page,size:size)
                          .padding(.horizontal,24).padding(.vertical,16)
                          .frame(minWidth:g.size.width,minHeight:g.size.height)
                    }
                    .scrollPosition($scroll)
                    .onScrollGeometryChange(for: CGPoint.self) { $0.contentOffset } action: { _, point in
                        if reader === workspace.current { reader.scrollOffset = point }
                    }
                    .onAppear {
                        if reader.scrollOffset != .zero { scroll.scrollTo(point: reader.scrollOffset) }
                    }
                    .id(reader.index)
                }
            }.overlay {
                if let problem = reader.error {
                    VStack(spacing: 14) {
                        Label("无法读取课件", systemImage: "exclamationmark.triangle").font(.headline)
                        Text(problem).multilineTextAlignment(.center).foregroundStyle(Palette.muted)
                        HStack {
                            Button("关闭标签") { workspace.close(reader) }.buttonStyle(SoftPress())
                            if reader.page != nil {
                                Button("返回原页") { reader.error = nil }.buttonStyle(SoftPress())
                            }
                            Button("重新载入") { reader.reload() }.buttonStyle(SoftPress(primary: true))
                        }
                    }.padding(22).frame(maxWidth: 425).background(.white, in: RoundedRectangle(cornerRadius: 14))
                } else if !reader.loading.isEmpty {
                    HStack(spacing:12){ProgressView().controlSize(.small);Text(reader.loading)}.padding(18).background(.regularMaterial,in:RoundedRectangle(cornerRadius:14))
                }
            }
            HStack(spacing:6) {
                IconButton(icon:"chevron.left",hint:"上一页  ←",disabled:reader.index==0){reader.turn(-1)}
                Button {
                    dest=String(reader.index+1);jumping=true
                } label: {
                    HStack(spacing:7){
                        Text("\(reader.index+1)").fontWeight(.semibold).foregroundStyle(Palette.ink)
                        Text("/  \(reader.doc?.count ?? 0)").foregroundStyle(Palette.muted)
                    }.monospacedDigit().padding(.horizontal,4).frame(height:32).contentShape(Rectangle())
                }.buttonStyle(.plain)
                .popover(isPresented:$jumping){
                    HStack{
                        Text("跳至")
                        TextField("页码",text:$dest).frame(width:62).onSubmit{jump()}
                        Button("前往"){jump()}.keyboardShortcut(.defaultAction)
                    }.padding()
                }
                IconButton(icon:"chevron.right",hint:"下一页  →",disabled:reader.index >= (reader.doc?.count ?? 0)-1){reader.turn(1)}
                Spacer(minLength:1)
                IconButton(icon:"minus",hint:"缩小",disabled:reader.zoom <= 0.6){reader.zoom=max(0.6,reader.zoom-0.2)}
                Button("\(Int((reader.zoom*100).rounded()))%"){reader.zoom=1}.buttonStyle(.plain).monospacedDigit().frame(width:51).help("适合窗口")
                IconButton(icon:"plus",hint:"放大",disabled:reader.zoom >= 3){reader.zoom=min(3,reader.zoom+0.2)}
                Spacer(minLength:1)
                Toggle("悬停查词",isOn:$workspace.hoverMode).toggleStyle(.switch).controlSize(.small).tint(Palette.pine)
                    .onChange(of:workspace.hoverMode){_,_ in reader.pinned=false;reader.leave()}
            }.padding(.horizontal,24).foregroundStyle(Palette.muted).font(.system(size:14)).frame(height:64)
            .disabled(reader.doc == nil || !reader.loading.isEmpty)
        }.background(Palette.gray)
    }
    private func jump(){
        guard let i=Int(dest),i>0,i<=(reader.doc?.count ?? 0) else{NSSound.beep();return}
        jumping=false;reader.go(i-1)
    }
}
