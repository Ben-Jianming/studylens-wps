import SwiftUI

private struct CourseTab: View {
    @EnvironmentObject var workspace: Workspace
    @ObservedObject var tab: Reader
    let label: String
    @State private var hovering = false
    @State private var onClose = false
    var selected: Bool { workspace.current === tab }
    var symbol: String {
        if tab.error != nil { return "exclamationmark.triangle" }
        if tab.demo { return "book.closed" }
        switch tab.file.pathExtension.lowercased() {
        case "ppt", "pptx": return "rectangle.on.rectangle"
        case "doc", "docx": return "doc.richtext"
        case "pdf": return "doc.text"
        default: return "photo"
        }
    }

    var body: some View {
        HStack(spacing: 2) {
            Button { workspace.select(tab) } label: {
                HStack(spacing: 7) {
                    if !tab.loading.isEmpty {
                        ProgressView().controlSize(.mini).frame(width: 15)
                    } else {
                        Image(systemName: symbol).frame(width: 15)
                    }
                    Text(label).fontWeight(selected ? .semibold : .regular)
                        .lineLimit(1).truncationMode(.middle)
                }
                .padding(.leading, 10).frame(maxWidth: .infinity, minHeight: 32, alignment: .leading)
                .contentShape(Rectangle())
            }
            .help(tab.demo ? tab.title : tab.file.path)
            .accessibilityLabel(tab.demo ? tab.title : label == tab.title ? tab.file.lastPathComponent : label)
            .accessibilityAddTraits(selected ? .isSelected : [])
            Button { workspace.close(tab) } label: {
                Image(systemName: "xmark").font(.system(size: 10, weight: .semibold))
                    .frame(width: 21, height: 21)
                    .background(onClose ? Palette.muted.opacity(0.15) : .clear, in: RoundedRectangle(cornerRadius: 5))
                    .contentShape(Rectangle())
            }
            .onHover { onClose = $0 }
            .accessibilityLabel("关闭 \(label)").help("关闭 \(label)")
            .padding(.trailing, 5)
        }
        .buttonStyle(.plain).font(.system(size: 13))
        .foregroundStyle(selected ? Palette.pine : Palette.muted)
        .frame(minWidth: 126, maxWidth: 212)
        .background(selected ? Palette.mint : hovering ? Palette.gray : .clear,
                    in: RoundedRectangle(cornerRadius: 8))
        .onHover { hovering = $0 }
    }
}

struct TabStrip: View {
    @EnvironmentObject var workspace: Workspace
    @State private var showList = false
    private func label(_ tab: Reader, peers: [Reader]) -> String {
        guard peers.count > 1 else { return tab.title }
        let folder = tab.file.deletingLastPathComponent()
        if peers.allSatisfy({ $0.file.deletingLastPathComponent() == folder }) {
            return tab.file.lastPathComponent
        }
        let course = tab.location.components(separatedBy: " / ").first ?? tab.location
        let sameCourse = peers.filter { $0.location.components(separatedBy: " / ").first == course }
        return (sameCourse.count > 1 ? tab.location : course) + " · " + tab.title
    }
    var body: some View {
        let titles = Dictionary(grouping: workspace.tabs, by: { $0.title.lowercased() })
        HStack(spacing: 10) {
            Button { showList.toggle() } label: {
                HStack(spacing: 6) {
                    Image(systemName: "list.bullet")
                    Text("课件 \(workspace.tabs.count)").monospacedDigit()
                    Image(systemName: "chevron.down").font(.system(size: 10, weight: .medium))
                }
                .font(.system(size: 13, weight: .medium)).foregroundStyle(Palette.ink)
                .frame(height: 32).contentShape(Rectangle())
            }.buttonStyle(.plain).help("查看所有已打开的课件")
                .popover(isPresented: $showList, arrowEdge: .bottom) {
                    OpenFilesList().environmentObject(workspace)
                }
            Divider().frame(height: 19)
            ScrollViewReader { proxy in
                ScrollView(.horizontal) {
                    HStack(spacing: 4) {
                        ForEach(workspace.tabs) { tab in
                            CourseTab(tab: tab, label: label(tab, peers: titles[tab.title.lowercased()] ?? [])).id(tab.id)
                        }
                    }.frame(height: 44)
                }
                .scrollIndicators(.never)
                .onChange(of: workspace.current?.id, initial: true) { _, id in
                    if let id { proxy.scrollTo(id) }
                }
                .onGeometryChange(for: CGFloat.self, of: { $0.size.width }) { _ in
                    if let id = workspace.current?.id { proxy.scrollTo(id) }
                }
            }
        }
        .padding(.leading, 22).padding(.trailing, 12).frame(height: 44)
        .background(.white)
    }
}

private struct OpenFilesList: View {
    @EnvironmentObject var workspace: Workspace
    @Environment(\.dismiss) private var dismiss
    @State private var query = ""
    var results: [Reader] {
        workspace.tabs.filter {
            query.isEmpty || $0.title.localizedCaseInsensitiveContains(query)
                || $0.location.localizedCaseInsensitiveContains(query)
                || $0.file.lastPathComponent.localizedCaseInsensitiveContains(query)
        }
    }
    var body: some View {
        VStack(spacing: 8) {
            TextField("搜索课件名称或科目", text: $query)
                .textFieldStyle(.roundedBorder).controlSize(.large)
                .onSubmit { if let tab = results.first { workspace.select(tab); dismiss() } }
            if results.isEmpty {
                Text("没有匹配的课件").foregroundStyle(Palette.muted).padding()
            } else {
                ScrollView {
                    LazyVStack(spacing: 3) {
                        ForEach(results) { tab in
                            let selected = workspace.current === tab
                            Button {
                                workspace.select(tab)
                                dismiss()
                            } label: {
                                HStack(spacing: 10) {
                                    Image(systemName: selected ? "checkmark" : "doc")
                                        .foregroundStyle(Palette.pine).frame(width: 18)
                                    VStack(alignment: .leading, spacing: 4) {
                                        Text(tab.demo ? tab.title : tab.file.lastPathComponent)
                                            .font(.system(size: 14, weight: .medium)).lineLimit(1).truncationMode(.middle)
                                        Text(tab.demo ? "StudyLens" : tab.location)
                                            .font(.system(size: 12)).foregroundStyle(Palette.muted).lineLimit(1).truncationMode(.middle)
                                    }
                                    Spacer()
                                    if tab.index > 0 {
                                        Text("第 \(tab.index + 1) 页").font(.system(size: 12)).foregroundStyle(Palette.muted)
                                    }
                                }.padding(.horizontal, 10).frame(height: 51)
                                .background(selected ? Palette.mint : Color.clear, in: RoundedRectangle(cornerRadius: 8))
                                .contentShape(Rectangle())
                            }.buttonStyle(.plain).help(tab.file.path)
                        }
                    }
                }.frame(height: min(378, CGFloat(results.count) * 54))
            }
        }.padding(12).frame(width: 425).foregroundStyle(Palette.ink).background(.white)
    }
}

struct WeekPicker: View {
    @EnvironmentObject var workspace: Workspace
    let catalog: WeekCatalog
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Text("按周打开").font(.system(size: 21, weight: .bold))
                Spacer()
                Button("取消") { workspace.catalog = nil }.keyboardShortcut(.cancelAction)
            }
            Text("选择周次，将「\(catalog.root.lastPathComponent)」中该周支持的课件加入标签栏。")
                .foregroundStyle(Palette.muted).lineLimit(2)
            Divider()
            ScrollView {
                VStack(spacing: 7) {
                    ForEach(catalog.weeks) { week in
                        Button {
                            workspace.catalog = nil
                            workspace.open(week.files)
                        } label: {
                            HStack(spacing: 12) {
                                VStack(alignment: .leading, spacing: 6) {
                                    Text("Week \(week.id)").font(.system(size: 16, weight: .semibold))
                                    Text(week.summary).font(.system(size: 12)).foregroundStyle(Palette.muted)
                                        .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                                }
                                Spacer()
                                Text("打开 \(week.files.count) 份").fontWeight(.medium).foregroundStyle(Palette.pine)
                                Image(systemName: "chevron.right").foregroundStyle(Palette.pine)
                            }.padding(13).frame(maxWidth: .infinity, alignment: .leading)
                            .background(Palette.gray, in: RoundedRectangle(cornerRadius: 10))
                            .contentShape(Rectangle())
                        }.buttonStyle(.plain)
                    }
                }
            }.frame(height: min(380, CGFloat(catalog.weeks.count) * 85))
            Text(catalog.skippedFolders > 0 ? "有 \(catalog.skippedFolders) 个文件夹无法读取，已跳过。" :
                    "只打开 PDF、PPT、Word 和常见图片。已打开的文件不会重复添加。")
                .font(.system(size: 12)).foregroundStyle(Palette.muted)
        }.padding(22).frame(width: 520).foregroundStyle(Palette.ink).background(.white)
    }
}
