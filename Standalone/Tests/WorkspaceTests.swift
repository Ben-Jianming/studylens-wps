import AppKit
import UniformTypeIdentifiers

// Offscreen QA. Only the synthetic fixtures may be included in snapshots.
// All input files are generated examples or copies of the built-in tutorial.
@MainActor
enum WorkspaceTests {
    static func check(_ ok: Bool, _ description: String, line: Int = #line) throws {
        if !ok { throw DocError("WorkspaceTests line \(line): \(description)") }
    }

    static func wait(_ reason: String, seconds: Int = 25, until: () -> Bool) async throws {
        for _ in 0..<(seconds * 40) {
            if until() { return }
            try await Task.sleep(for: .milliseconds(25))
        }
        throw DocError("Timed out: \(reason)")
    }

    static func ready(_ tab: Reader, _ index: Int = 0) async throws {
        try await wait("render page \(index + 1)", seconds: 145) {
            tab.error != nil || (tab.loading.isEmpty && tab.page != nil && tab.index == index)
        }
        try check(tab.error == nil, "page could not open: \(tab.error ?? "")")
        try check(tab.doc?.file == tab.file, "incorrect document")
    }

    static func translated(_ tab: Reader) async throws {
        try await wait("local translation") { tab.active?.known == true && tab.translation != nil }
        try check(tab.translation?.isEmpty == false && tab.translation?.hasPrefix("未能翻译") == false,
                  "missing translation")
    }

    static func run(_ controller: Controller) async throws {
        let ws = controller.workspace
        guard let sample = ws.current else { throw DocError("Missing sample") }
        try await ready(sample)
        if CommandLine.arguments.contains("--tabs") {
            try await synthetic(controller)
        }
    }

    static func synthetic(_ controller: Controller) async throws {
        let ws = controller.workspace
        let filePanel = Workspace.makePanel(weeks: false)
        try check(filePanel.allowsMultipleSelection && filePanel.canChooseFiles && !filePanel.canChooseDirectories,
                  "file panel must allow multiple files")
        try check(Set(filePanel.allowedContentTypes) == Set(StudyDocument.types), "file type filter")
        let folderPanel = Workspace.makePanel(weeks: true)
        try check(!folderPanel.allowsMultipleSelection && !folderPanel.canChooseFiles && folderPanel.canChooseDirectories,
                  "folder panel")
        let fm = FileManager.default
        let project = URL(fileURLWithPath: fm.currentDirectoryPath)
        let fixtures = project.appendingPathComponent("Fixtures")
        let pdf = fixtures.appendingPathComponent("Reading Lab.pdf")
        let office = CommandLine.arguments.contains("--office")
        let word = fixtures.appendingPathComponent(office ? "Workbook.docx" : "Workbook.pdf")
        let ppt = fixtures.appendingPathComponent(office ? "Slides.pptx" : "Slides.pdf")
        let temp = project.appendingPathComponent("StudyLens-tabs-" + UUID().uuidString)
        try fm.createDirectory(at: temp, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        defer { try? fm.removeItem(at: temp) }
        let names = ["Analysis/Week 2/Lecture.PDF", "Computing/Week 2/Lecture.PDF",
                     "Databases/Week 2/Relational databases.pdf", "Programming/Week 2/Java programming.pdf",
                     "Analysis/Week 10/Probability and statistics.pdf", "Analysis/Week 2/~$Draft.pdf",
                     "Analysis/Week 2/.hidden.pdf", "Analysis/Week 2/Notes.txt"]
        let files = names.map { temp.appendingPathComponent($0) }
        for file in files {
            try fm.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
            try fm.copyItem(at: pdf, to: file)
        }
        let link = temp.appendingPathComponent("Analysis/Week 2/alias.pdf")
        try fm.createSymbolicLink(at: link, withDestinationURL: files[0])
        let broken = temp.appendingPathComponent("Bad.pdf")
        try Data("invalid".utf8).write(to: broken)
        let catalog = try WeekCatalog(root: temp)
        try check(catalog.weeks.map(\.id) == [2, 10], "week order")
        try check(catalog.weeks.first?.files == Array(files.prefix(4)), "week isolation, ordering and filtering")
        try check(try WeekCatalog(root: temp.appendingPathComponent("Analysis")).weeks.first?.files == [files[0]], "course root")
        try check(try WeekCatalog(root: files[0].deletingLastPathComponent()).weeks.first?.files == [files[0]], "week root")
        let menu = NSApp.mainMenu!.items.compactMap(\.submenu).flatMap(\.items)
        try check(menu.contains { $0.keyEquivalent == "a" && $0.keyEquivalentModifierMask == .command
            && $0.action == #selector(NSResponder.selectAll(_:)) && $0.target == nil }, "responder chain for Cmd-A")
        try check((filePanel.accessoryView as? NSButton)?.action == #selector(NSResponder.selectAll(_:)),
                  "panel select all button")
        let launch = Controller()
        launch.application(NSApp, open: [pdf, word])
        launch.application(NSApp, open: [ppt, pdf])
        launch.openInitialDocuments()
        try check(launch.workspace.tabs.map(\.file) == [pdf, word, ppt], "batched Finder launch")
        for tab in launch.workspace.tabs { launch.workspace.close(tab) }
        print("Panels, standard menu shortcut, batched Finder launch, week discovery and filtering OK")
        ws.open([pdf, word, ppt, pdf])
        try check(ws.tabs.map(\.file) == [pdf, word, ppt], "batch order, deduplication and welcome sample")
        let a = ws.tabs[0], b = ws.tabs[1], c = ws.tabs[2]
        try check(ws.current === a && b.doc == nil && c.doc == nil, "first tab and lazy load")
        try await ready(a)
        try await translated(a)
        a.go(1)
        try await ready(a, 1)
        a.zoom = 1.6
        a.manual = .os
        let critical = a.page!.text.words.firstIndex { $0.key == "critical" }!
        let rect = a.page!.text.words[critical].rect
        let point = CGPoint(x: rect.midX, y: rect.midY)
        a.point(point)
        try await wait("hover critical section") { a.active?.gloss.zh == "临界区" }
        a.click(point)
        try await translated(a)
        try check(a.pinned && a.translation?.contains("临界区") == true, "pin and translate in PDF")
        a.trackReader(point)
        a.previewFlags([.option, .shift])
        try check(a.previewing, "preview is visible")
        let record = a.savedForm(a.active!)
        ws.save(record)
        ws.select(b)
        try check(!a.previewing && a.localPreview.qaPanel?.isVisible != true, "stale hover popup")
        try check(ws.lens.courseOverride == nil && ws.saved.map(\.id) == [record.id], "shared book and independent subject")
        try await ready(b)
        b.go(2)
        try await ready(b, 2)
        guard let method = b.highlights.first(where: { $0.gloss.zh == "方法重载" }) else { throw DocError("missing Word term") }
        b.follow(method)
        try await translated(b)
        try check(b.translation?.contains("重载") == true && b.course == .java, "Word reading")
        b.rail = .page
        b.showingPageTranslation = true
        ws.select(c)
        try await ready(c)
        guard let key = c.highlights.first(where: { $0.gloss.zh == "外键" }) else { throw DocError("missing PPT term") }
        c.follow(key)
        try await translated(c)
        try check(c.translation?.contains("外键") == true && c.course == .db, "PowerPoint reading")
        ws.cycle(1)
        try check(ws.current === a && a.index == 1 && a.zoom == 1.6 && ws.lens.courseOverride == .os
                  && a.pinned && a.active?.gloss.zh == "临界区", "wrap around and restore state")
        ws.cycle(-1)
        try check(ws.current === c, "cycle backwards")
        ws.open([word])
        try check(ws.current === b && ws.tabs.count == 3 && b.index == 2 && b.rail == .page && b.showingPageTranslation,
                  "reopen an existing tab")
        try await wait("page translation resumes") { b.pageTranslations.count == b.page!.text.sentences.count }
        ws.save(record)
        try check(ws.saved.isEmpty, "shared vocabulary removal")
        print(office ? "PDF + DOCX + PPTX" : "PDFs only", "tabs, hover, pin, courses, saved terms and offline translations OK")
        ws.open([files[0], link, files[1]])
        try check(ws.tabs.count == 5 && ws.tabs[3].file != ws.tabs[4].file, "same filename in different folders")
        ws.select(ws.tabs[4])
        try await ready(ws.tabs[4])
        ws.open([files[2], files[3], files[4]])
        try check(ws.tabs.count == 8 && a.doc == nil && a.page == nil, "oldest page evicted")
        ws.select(a)
        try await ready(a, 1)
        try await translated(a)
        try check(a.zoom == 1.6 && a.pinned && a.active?.gloss.zh == "临界区" && a.manual == .os, "evicted tab restoration")
        a.go(1, ocr: true)
        try await ready(a, 1)
        try check(a.isOCR && a.page?.source == "图片识字", "forced OCR")
        ws.select(c)
        ws.select(a)
        try check(a.isOCR && a.index == 1, "OCR survives tab changes")
        a.go(1)
        try await ready(a, 1)
        try check(!a.isOCR, "restore original text")
        a.zoom = 1
        a.go(0)
        try await ready(a)
        a.manual = nil
        guard let foreign = a.highlights.first(where: { $0.gloss.zh == "外键" }) else { throw DocError("missing PDF term") }
        a.follow(foreign)
        try await translated(a)
        try check(a.translation?.contains("主键") == true, "PDF term and sentence pair")
        try await wait("finish offscreen Office import") { c.loading.isEmpty }
        try await Task.sleep(for: .milliseconds(250))
        Auditor.snap(controller.window.contentView!, "reader-tabs")
        ws.select(ws.tabs.last!)
        try await ready(ws.current!)
        try await translated(ws.current!)
        if let item = ws.current!.highlights.first(where: { $0.gloss.zh == "主键" }) {
            ws.current!.follow(item)
            try await translated(ws.current!)
        }
        controller.window.setContentSize(NSSize(width: 942, height: 612))
        try await Task.sleep(for: .milliseconds(280))
        Auditor.snap(controller.window.contentView!, "reader-compact")
        ws.open([broken, files[7]])
        guard let bad = ws.current else { throw DocError("missing bad tab") }
        try await wait("corrupt file") { bad.error != nil }
        try check(ws.error != nil && bad.page == nil && ws.tabs.count == 9, "isolate skipped and corrupt files")
        ws.error = nil
        ws.close(bad)
        try check(ws.tabs.count == 8 && ws.current?.file == files[4], "close last and focus neighbor")
        ws.close(b)
        try check(ws.current?.file == files[4] && !ws.tabs.contains(where: { $0 === b }), "close inactive tab")
        for tab in ws.tabs { ws.close(tab) }
        try check(ws.tabs.isEmpty && ws.current == nil, "close all")
        print("Eviction, OCR, invalid files, duplicate paths, closing and tab selection OK")

        // Asynchronous file providers finish in reverse order.
        let providers: [NSItemProvider] = [pdf, files[0], files[1]].enumerated().map { index, url in
            let provider = NSItemProvider()
            provider.registerDataRepresentation(forTypeIdentifier: UTType.fileURL.identifier, visibility: .all) { done in
                DispatchQueue.global().asyncAfter(deadline: .now() + .milliseconds((3 - index) * 60)) {
                    done(url.dataRepresentation, nil)
                }
                return nil
            }
            return provider
        }
        try check(ws.drop(providers), "drop accepted")
        try await wait("multi-file drop") { ws.tabs.count == 3 }
        try check(ws.tabs.map(\.file) == [pdf, files[0], files[1]], "provider order")
        let first = ws.tabs[0]
        try await ready(first)
        first.go(2)
        ws.cycle(1)
        ws.cycle(1)
        ws.cycle(1)
        try await ready(first, 2)
        guard let restored = first.highlights.first(where: { $0.gloss.zh == "方法重载" }) else { throw DocError("missing PDF term") }
        first.follow(restored)
        try await translated(first)
        try check(first.translation?.contains("重载") == true, "page navigation while switching")
        ws.open([word, ppt])
        guard let closing = ws.current else { throw DocError("missing tab") }
        ws.close(closing)
        try await ready(ws.current!)
        try await translated(ws.current!)
        try check(ws.current?.file == ppt && ws.tabs.count == 4 && closing.doc == nil, "closed tab stayed closed")
        for tab in ws.tabs { ws.close(tab) }
        print("Reversed drops, rapid tab changes and closing during loading OK")

        let imageURL = temp.appendingPathComponent("Slide.png")
        let image = try StudyDocument(file: pdf).render(0).image
        try NSBitmapImageRep(cgImage: image).representation(using: .png, properties: [:])!.write(to: imageURL)
        ws.open([imageURL, pdf])
        let scan = ws.tabs[0]
        try await ready(scan)
        try check(scan.page?.source == "图片识字", "image OCR")
        guard let keyOnImage = scan.highlights.first(where: { $0.gloss.zh == "外键" }) else {
            throw DocError("OCR terminology missing")
        }
        scan.follow(keyOnImage)
        try await translated(scan)
        try check(scan.translation?.contains("外键") == true, "local OCR sentence")
        ws.cycle(1)
        try await ready(ws.current!)
        ws.cycle(-1)
        try check(ws.current === scan && scan.pinned && scan.active?.gloss.zh == "外键", "return to OCR image")
        for tab in ws.tabs { ws.close(tab) }
        print("Standalone PNG OCR alongside a PDF, term, sentence and pin OK")
    }
}
