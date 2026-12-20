import AppKit
import AVFoundation
import UniformTypeIdentifiers

/// Only enumerate names inside a folder explicitly chosen by the user.
/// Recognizes both Course/Week N and Week N without following directory links.
struct WeekCatalog: Identifiable {
    struct Group: Identifiable {
        let id: Int
        let folders: [(name: String, files: [URL])]
        var files: [URL] { folders.flatMap(\.files) }
        var summary: String { folders.map { "\($0.name) · \($0.files.count)" }.joined(separator: "     ") }
    }
    let id = UUID()
    let root: URL
    let weeks: [Group]
    let skippedFolders: Int

    init(root: URL) throws {
        self.root = root
        let keys: Set<URLResourceKey> = [.isDirectoryKey, .isRegularFileKey, .isSymbolicLinkKey, .isPackageKey]
        func children(of folder: URL, directories: Bool) throws -> [URL] {
            try FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: Array(keys),
                                                        options: [.skipsHiddenFiles])
                .filter { url in
                    guard let meta = try? url.resourceValues(forKeys: keys),
                          meta.isSymbolicLink != true, meta.isPackage != true else { return false }
                    if directories { return meta.isDirectory == true }
                    return meta.isRegularFile == true && !url.lastPathComponent.hasPrefix("~$")
                        && StudyDocument.supports(url)
                }
                .sorted { $0.lastPathComponent.localizedStandardCompare($1.lastPathComponent) == .orderedAscending }
        }
        func number(of url: URL) -> Int? {
            let name = url.lastPathComponent.lowercased().clean
            guard name.matches(#"^week\s*[0-9]+$"#) else { return nil }
            return Int(name.dropFirst(4).trimmingCharacters(in: .whitespaces))
        }
        var grouped: [Int: [(name: String, files: [URL])]] = [:]
        var skipped = 0
        func include(_ week: URL, _ number: Int) {
            do {
                let files = try children(of: week, directories: false)
                if !files.isEmpty {
                    grouped[number, default: []].append((week.deletingLastPathComponent().lastPathComponent, files))
                }
            } catch { skipped += 1 }
        }
        if let n = number(of: root) {
            include(root, n)
        } else {
            for course in try children(of: root, directories: true) {
                if let n = number(of: course) {
                    include(course, n)
                } else {
                    do {
                        for week in try children(of: course, directories: true) {
                            if let n = number(of: week) { include(week, n) }
                        }
                    } catch { skipped += 1 }
                }
            }
        }
        weeks = grouped.keys.sorted().map { Group(id: $0, folders: grouped[$0]!) }
        skippedFolders = skipped
        if weeks.isEmpty {
            throw DocError("没有找到支持的课件。请选择包含「科目/Week 2」或「Week 2」等文件夹的目录，并检查读取权限。")
        }
    }
}

/// Owns the window's ordered tabs and shared tools. Document contents and
/// translation callbacks always belong to a single Reader.
final class Workspace: ObservableObject {
    @Published private(set) var tabs: [Reader] = []
    @Published private(set) var current: Reader?
    @Published var screenSheet = false
    @Published var hoverMode = true
    @Published var error: String?
    @Published var catalog: WeekCatalog?
    @Published private(set) var scanning = false
    @Published private(set) var saved: [Saved] = []
    let lens = ScreenLens()
    private lazy var speaker = AVSpeechSynthesizer()
    private let bookURL = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first!
        .appendingPathComponent("StudyLens/vocabulary.json")
    private let testing = ProcessInfo.processInfo.arguments.contains("--verify")
    private var recent: [UUID] = []
    private var startupSample: UUID?
    weak var window: NSWindow?
    private var panel: NSOpenPanel?
    static let residentLimit = 4

    init() {
        if !testing, let data = try? Data(contentsOf: bookURL),
           let entries = try? JSONDecoder().decode([Saved].self, from: data) { saved = entries }
    }

    func speak(_ text: String) {
        if speaker.isSpeaking { speaker.stopSpeaking(at: .immediate) }
        let phrase = AVSpeechUtterance(string: text)
        phrase.voice = AVSpeechSynthesisVoice(language: "en-US")
        phrase.rate = 0.44
        speaker.speak(phrase)
    }

    func save(_ value: Saved) {
        if let i = saved.firstIndex(where: { $0.id == value.id }) { saved.remove(at: i) }
        else { saved.insert(value, at: 0) }
        guard !testing else { return }
        do {
            try FileManager.default.createDirectory(at: bookURL.deletingLastPathComponent(),
                                                    withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
            try JSONEncoder().encode(saved).write(to: bookURL, options: .atomic)
        } catch { self.error = "生词本暂时无法保存到本机。" }
    }

    static func makePanel(weeks: Bool) -> NSOpenPanel {
        let chooser = NSOpenPanel()
        chooser.title = weeks ? "按周打开" : "打开课件"
        chooser.prompt = weeks ? "查看周次" : "打开"
        chooser.canChooseFiles = !weeks
        chooser.canChooseDirectories = weeks
        chooser.canCreateDirectories = false
        chooser.allowsMultipleSelection = !weeks
        if weeks {
            chooser.message = "选择课程总目录（如「Courses」）或某个科目文件夹，下一步选择周次。"
        } else {
            chooser.message = "可一次打开多份课件。按住 ⌘ 点选，按住 ⇧ 连选，或在文件列表里按 ⌘A 全选。"
            chooser.allowedContentTypes = StudyDocument.types
            let select = NSButton(title: "全选", target: nil, action: #selector(NSResponder.selectAll(_:)))
            select.sizeToFit()
            chooser.accessoryView = select
            chooser.isAccessoryViewDisclosed = true
        }
        return chooser
    }

    func openPanel(weeks: Bool = false) {
        guard panel == nil, !scanning, catalog == nil, !screenSheet else { return }
        let chooser = Self.makePanel(weeks: weeks)
        guard let window, window.attachedSheet == nil else { return }
        panel = chooser
        chooser.beginSheetModal(for: window) { [weak self] response in
            guard let self, let panel = self.panel else { return }
            self.panel = nil
            guard response == .OK else { return }
            if weeks, let folder = panel.urls.first {
                self.scan(folder)
            } else {
                self.open(panel.urls)
            }
        }
    }

    func scan(_ folder: URL) {
        guard !scanning else { return }
        scanning = true
        DispatchQueue.global(qos: .userInitiated).async {
            let result = Result { try WeekCatalog(root: folder) }
            DispatchQueue.main.async {
                self.scanning = false
                switch result {
                case .success(let catalog): self.catalog = catalog
                case .failure(let problem): self.error = problem.localizedDescription
                }
            }
        }
    }

    func sample(startup: Bool = false) {
        guard let url = Bundle.main.url(forResource: "Tutorial", withExtension: "pdf") else { return }
        open([url], demo: true)
        startupSample = startup ? current?.id : nil
    }

    func open(_ urls: [URL], demo: Bool = false) {
        var byPath = Dictionary(uniqueKeysWithValues: tabs.map { ($0.file.path, $0) })
        var additions: [Reader] = []
        var existing: Reader?
        var unsupported = 0
        for source in urls {
            guard source.isFileURL else { unsupported += 1; continue }
            let url = source.standardizedFileURL.resolvingSymlinksInPath()
            guard StudyDocument.supports(url), !url.hasDirectoryPath else { unsupported += 1; continue }
            if let tab = byPath[url.path] {
                if existing == nil { existing = tab }
            } else {
                let tab = Reader(file: url, demo: demo)
                byPath[url.path] = tab
                additions.append(tab)
            }
        }
        guard let target = additions.first ?? existing else {
            error = "没有可打开的课件。请选择 PDF、PPT、Word 或常见图片。"
            return
        }
        // Only replace the automatic welcome example. Explicitly opened
        // examples are tabs just like any other file.
        if let startupSample, !demo, target.id != startupSample {
            if let welcome = tabs.first(where: { $0.id == startupSample }) { close(welcome) }
            self.startupSample = nil
        }
        tabs.append(contentsOf: additions)
        select(target)
        if unsupported > 0 { error = "已跳过 \(unsupported) 个不支持的项目。其余课件已加入标签栏。" }
    }

    func select(_ tab: Reader) {
        guard current !== tab, tabs.contains(where: { $0 === tab }) else { return }
        current?.deactivate()
        current = tab
        recent.removeAll { $0 == tab.id }
        recent.append(tab.id)
        if recent.count > Self.residentLimit {
            let oldest = recent.removeFirst()
            tabs.first { $0.id == oldest }?.unload()
        }
        tab.activate(lens: lens)
    }

    func cycle(_ direction: Int) {
        guard tabs.count > 1, let index = tabs.firstIndex(where: { $0 === current }) else { return }
        select(tabs[(index + direction + tabs.count) % tabs.count])
    }

    func close(_ tab: Reader) {
        guard let index = tabs.firstIndex(where: { $0 === tab }) else { return }
        if tab.id == startupSample { startupSample = nil }
        let wasCurrent = current === tab
        if wasCurrent { current = nil; lens.courseOverride = nil }
        recent.removeAll { $0 == tab.id }
        tabs.remove(at: index)
        tab.unload()
        if wasCurrent, !tabs.isEmpty { select(tabs[min(index, tabs.count - 1)]) }
    }

    // Providers may complete out of order. Collect indexed results first
    // so a slow provider never changes the user's selection later.
    @discardableResult
    func drop(_ providers: [NSItemProvider]) -> Bool {
        let type = UTType.fileURL.identifier
        let files = providers.filter { $0.hasItemConformingToTypeIdentifier(type) }
        guard !files.isEmpty else { return false }
        let group = DispatchGroup()
        var urls = [URL?](repeating: nil, count: files.count)
        for (index, provider) in files.enumerated() {
            group.enter()
            provider.loadDataRepresentation(forTypeIdentifier: type) { data, _ in
                let url = data.flatMap { URL(dataRepresentation: $0, relativeTo: nil) }
                DispatchQueue.main.async {
                    urls[index] = url
                    group.leave()
                }
            }
        }
        group.notify(queue: .main) { [weak self] in
            self?.open(urls.compactMap { $0 })
        }
        return true
    }
}
