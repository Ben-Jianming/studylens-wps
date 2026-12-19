import AppKit
import Foundation

// WPS owns the reader. This menu bar application manages the local engine,
// the user's add-in registration and temporary marks in the active window.
final class Engine: NSObject, NSApplicationDelegate {
    private let reader = ReadingBridge()
    private let resources = Bundle.main.resourceURL!
    private var pipes: PanePipes?
    private var server: Process?
    private var status: NSStatusItem?
    private var configuring = false
    private var stopping = false
    private let wpsID = "com.kingsoft.wpsoffice.mac"

    @discardableResult
    func ask(_ title: String, _ detail: String, _ buttons: [String] = ["OK"]) -> Int {
        let alert = NSAlert()
        alert.messageText = title
        alert.informativeText = detail
        for name in buttons { alert.addButton(withTitle: name) }
        NSApp.activate()
        return alert.runModal().rawValue - NSApplication.ModalResponse.alertFirstButtonReturn.rawValue
    }

    func process(_ script: String, _ args: [String]) -> Process {
        let task = Process()
        task.executableURL = resources.appendingPathComponent("python/bin/python3.12")
        task.arguments = ["-IBS", resources.appendingPathComponent(script).path] + args
        task.environment = ["PATH":"/usr/bin:/bin", "HOME":NSHomeDirectory(), "LANG":"en_US.UTF-8",
                            "STUDYLENS_PANE":"1", "VECLIB_MAXIMUM_THREADS":"4", "OMP_NUM_THREADS":"4"]
        task.standardError = FileHandle.nullDevice
        return task
    }

    func setup(_ operation: String, retry: Bool = true) -> String? {
        let task = process("Setup.py", [operation])
        let output = Pipe()
        task.standardInput = FileHandle.nullDevice
        task.standardOutput = output
        do {
            try task.run()
            let data = output.fileHandleForReading.readDataToEndOfFile()
            task.waitUntilExit()
            let result = String(decoding: data, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
            if task.terminationStatus == 0 { return result }
            if !result.isEmpty {
                if retry && task.terminationStatus == 2 && operation != "check" {
                    let folder = FileManager.default.homeDirectoryForCurrentUser
                        .appendingPathComponent("Library/Containers/com.kingsoft.wpsoffice.mac/Data/.kingsoft/wps")
                    let panel = NSOpenPanel()
                    panel.message = "Choose the WPS settings folder to allow StudyLens to manage its add-ins."
                    panel.prompt = "Use WPS Folder"
                    panel.canChooseDirectories = true
                    panel.canChooseFiles = false
                    panel.directoryURL = folder
                    NSApp.activate()
                    if panel.runModal() == .OK, panel.url?.standardizedFileURL.path == folder.standardizedFileURL.path {
                        return setup(operation, retry: false)
                    }
                }
                ask("StudyLens could not finish setup", result)
                return nil
            }
        } catch {}
        ask("The local runtime could not start", "Keep the complete app in Applications. Check the installation guide and the macOS security notice.")
        return nil
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        if let image = NSImage(systemSymbolName: "character.book.closed", accessibilityDescription: "StudyLens for WPS") {
            image.isTemplate = true
            item.button?.image = image
        } else { item.button?.title = "SL" }
        item.button?.toolTip = "StudyLens for WPS"
        let menu = NSMenu()
        func entry(_ title: String, _ selector: Selector?) {
            menu.addItem(withTitle: title, action: selector, keyEquivalent: "").target = self
        }
        entry("StudyLens for WPS · 1.3 Beta", nil)
        entry("Offline English to Chinese", nil)
        menu.addItem(.separator())
        entry("Pause document hover", #selector(toggleHover(_:)))
        entry("Check Screen Recording…", #selector(authorize))
        entry("Open example folder", #selector(examples))
        menu.addItem(.separator())
        entry("Repair WPS add-ins…", #selector(repair))
        entry("Remove WPS add-ins…", #selector(remove))
        entry("Quit StudyLens", #selector(stop))
        item.menu = menu
        status = item
        guard let current = setup("check") else { stop(); return }
        if current == "ready" { start() }
        else if !configure(false, firstRun: true) { stop() }
    }

    @objc func toggleHover(_ item: NSMenuItem) {
        reader.paused.toggle()
        item.title = reader.paused ? "Resume document hover" : "Pause document hover"
    }

    @objc func examples() {
        NSWorkspace.shared.open(resources.appendingPathComponent("Examples"))
    }

    @objc func authorize() {
        if !CGPreflightScreenCaptureAccess() {
            _ = CGRequestScreenCaptureAccess()
            return
        }
        ask("Screen Recording is enabled", "StudyLens only matches text in the foreground WPS document. Images stay in memory. Turn off document hover from the menu bar or reading settings.")
    }

    @objc func repair() { _ = configure(false) }
    @objc func remove() { _ = configure(true) }

    func configure(_ remove: Bool, firstRun: Bool = false) -> Bool {
        if configuring { return false }
        configuring = true
        defer { configuring = false }
        let title = remove ? "Remove the StudyLens add-ins?" : "Read English inside WPS Office"
        let details = remove
            ? "Unregister the StudyLens add-ins for this account and remove their local pairing. WPS preferences, saved terms and registry backups may remain."
            : "Install a reading pane in Presentation, Writer and PDF for this Mac account. Translations run offline. Keep this menu bar app open while reading. Screen Recording for document hover is optional."
        let confirm = remove ? "Remove add-ins" : firstRun ? "Install add-ins" : "Repair add-ins"
        guard ask(title, details, [confirm, "Cancel"]) == 0 else { return false }
        while !NSRunningApplication.runningApplications(withBundleIdentifier: wpsID).isEmpty {
            if ask("Quit WPS Office first", "Save your work, quit WPS Office with ⌘Q, then try again. StudyLens will not close any documents.", ["Try Again", "Cancel"]) != 0 { return false }
        }
        guard setup(remove ? "remove" : "install") == "ok" else { return false }
        stopServer()
        if remove {
            ask("Add-ins removed", "You can now move StudyLens for WPS to the Trash.")
            stop()
        } else {
            start()
            let choice = ask("Your reading pane is ready", "Open WPS and choose StudyLens → Read. Approve the StudyLens add-ins if prompted. To highlight words in the document, use Check Screen Recording in the menu bar.", ["Done", "Show Examples"])
            if choice == 1 { examples() }
        }
        return true
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if !configuring && server?.isRunning == true {
            ask("StudyLens is running", "Choose StudyLens → Read in WPS Office. Use the book icon in your menu bar for permissions and setup.")
        }
        return false
    }

    func start() {
        guard server?.isRunning != true else { return }
        let child = process("Server.py", [])
        let bridge = PanePipes()
        child.standardInput = bridge.input
        child.standardOutput = bridge.output
        child.terminationHandler = { [weak self] ended in
            DispatchQueue.main.async {
                guard let self, !self.stopping, self.server === ended else { return }
                self.server = nil
                self.status?.button?.toolTip = "StudyLens could not start"
                self.ask("The local engine stopped", "Use Repair WPS add-ins from the StudyLens menu to pair again. Quit other copies of StudyLens first.")
            }
        }
        do {
            try child.run()
            server = child
            pipes = bridge
            bridge.start(reader)
        } catch {
            ask("The local engine could not start", "Check that the application is complete, then reopen StudyLens.")
        }
    }

    func stopServer() {
        reader.reset()
        let child = server
        server = nil
        if child?.isRunning == true { child?.terminate() }
        pipes = nil
    }

    @objc func stop() { NSApp.terminate(nil) }
    func applicationWillTerminate(_ notification: Notification) {
        stopping = true
        stopServer()
    }
}

let app = NSApplication.shared
let delegate = Engine()
app.delegate = delegate
app.setActivationPolicy(.accessory)
app.run()
