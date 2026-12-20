import AppKit
import SwiftUI
@main struct StudyLens {
    static var delegate:Controller?
    static func main() {
        let app=NSApplication.shared
        #if QA
        app.setActivationPolicy(.accessory)
        #else
        app.setActivationPolicy(.regular)
        #endif
        let controller=Controller();delegate=controller
        app.delegate=controller;app.run()
    }
}

final class Controller:NSObject,NSApplicationDelegate,NSMenuDelegate,NSWindowDelegate {
    let workspace = Workspace()
    var reader: Reader? { workspace.current }
    var window:NSWindow!
    var status:NSStatusItem!
    var monitor:Any?
    var flagsMonitor:Any?
    private var pendingURLs: [URL] = []
    func applicationDidFinishLaunching(_ notification:Notification) {
        NSApp.appearance=NSAppearance(named:.aqua)
        signal(SIGPIPE,SIG_IGN)
        setupMenus()
        let frame=NSScreen.main?.visibleFrame ?? NSRect(x:0,y:0,width:1400,height:860)
        let size=NSSize(width:min(1420,frame.width*0.94),height:min(850,frame.height*0.93))
        let win=NSWindow(contentRect:NSRect(origin:.zero,size:size),styleMask:[.titled,.closable,.miniaturizable,.resizable,.fullSizeContentView],backing:.buffered,defer:false)
        win.title="StudyLens";win.titleVisibility = .hidden;win.titlebarAppearsTransparent=true
        win.titlebarSeparatorStyle = .none
        win.isReleasedWhenClosed=false;win.isMovableByWindowBackground=true;win.delegate=self
        win.acceptsMouseMovedEvents=true
        win.contentMinSize=NSSize(width:942,height:612)
        win.contentView=NSHostingView(rootView:Root(workspace:workspace))
        win.setContentSize(size);window=win;workspace.window=win;win.center()
        workspace.lens.refresh()
        openInitialDocuments()
        #if QA
        win.setFrameOrigin(NSPoint(x:-5500,y:-4500))
        win.orderBack(nil)
        #else
        show()
        #endif
        flagsMonitor=NSEvent.addLocalMonitorForEvents(matching:.flagsChanged){[weak self] event in
            if let self, self.window.isKeyWindow && self.window.attachedSheet==nil {self.reader?.previewFlags(event.modifierFlags)}
            return event
        }
        monitor=NSEvent.addLocalMonitorForEvents(matching:.keyDown){ [weak self] event in
            guard let self, event.window === self.window, self.window.attachedSheet == nil,
                  NSApp.modalWindow == nil else { return event }
            let flags = event.modifierFlags.intersection([.command, .option, .control, .shift])
            if event.keyCode == 48 && (flags == .control || flags == [.control, .shift]) {
                self.workspace.cycle(flags.contains(.shift) ? -1 : 1)
                return nil
            }
            guard !(self.window.firstResponder is NSTextView),
                  flags.intersection([.command, .option, .control]).isEmpty else { return event }
            switch event.keyCode {
            case 123:self.reader?.turn(-1)
            case 124:self.reader?.turn(1)
            case 125:self.reader?.step(1)
            case 126:self.reader?.step(-1)
            case 53:self.reader?.pinned=false;self.reader?.leave()
            default:return event
            }
            return nil
        }
        #if QA
        Auditor.run(self)
        #endif
    }
    func openInitialDocuments() {
        if pendingURLs.isEmpty { workspace.sample(startup: true) }
        else { workspace.open(pendingURLs); pendingURLs.removeAll() }
    }
    func application(_ application:NSApplication,open urls:[URL]){
        guard !urls.isEmpty else { return }
        if window == nil { pendingURLs.append(contentsOf: urls) }
        else { show(); workspace.open(urls) }
    }
    func applicationDidResignActive(_ notification:Notification){reader?.leave()}
    func windowDidResignKey(_ notification:Notification){reader?.leave()}
    func applicationDidBecomeActive(_ notification:Notification){if window != nil {workspace.lens.refresh()}}
    func applicationWillTerminate(_ notification:Notification){Offline.shared.stop()}
    func applicationShouldHandleReopen(_ sender:NSApplication,hasVisibleWindows flag:Bool)->Bool{show();return true}
    @objc func show(){window?.makeKeyAndOrderFront(nil);NSApp.activate(ignoringOtherApps:true)}
    @objc func openDoc(){show();workspace.openPanel()}
    @objc func openWeek(){show();workspace.openPanel(weeks: true)}
    @objc func nextTab(){workspace.cycle(1)}
    @objc func previousTab(){workspace.cycle(-1)}
    @objc func closeTab(){
        if let reader { workspace.close(reader) } else { close() }
    }
    @objc func openSample(){show();workspace.sample()}
    @objc func screen(){show();workspace.screenSheet=true}
    @objc func pause(){workspace.lens.stop()}
    @objc func close(){window.performClose(nil)}
    @objc func quit(){NSApp.terminate(nil)}
    func item(_ name:String,_ action:Selector,_ key:String="")->NSMenuItem{
        let it=NSMenuItem(title:name,action:action,keyEquivalent:key);it.target=self;return it
    }
    func setupMenus(){
        let bar=NSMenu()
        let main=NSMenu(title:"StudyLens")
        main.addItem(item("显示阅读器",#selector(show)))
        main.addItem(item("跨应用取词…",#selector(screen),","))
        main.addItem(.separator())
        main.addItem(withTitle:"隐藏 StudyLens",action:#selector(NSApplication.hide(_:)),keyEquivalent:"h")
        main.addItem(item("退出 StudyLens",#selector(quit),"q"))
        let file=NSMenu(title:"文件")
        file.addItem(item("打开课件…",#selector(openDoc),"o"))
        file.addItem(item("按周打开…",#selector(openWeek)))
        file.addItem(item("示例课件",#selector(openSample),"1"))
        file.addItem(.separator())
        file.addItem(item("上一个标签页",#selector(previousTab),"{"))
        file.addItem(item("下一个标签页",#selector(nextTab),"}"))
        file.addItem(item("关闭当前标签页",#selector(closeTab),"w"))
        let closeWindow = item("关闭窗口",#selector(close),"w")
        closeWindow.keyEquivalentModifierMask = [.command,.shift]
        file.addItem(closeWindow)
        let edit=NSMenu(title:"编辑")
        edit.addItem(withTitle:"复制",action:#selector(NSText.copy(_:)),keyEquivalent:"c")
        edit.addItem(withTitle:"粘贴",action:#selector(NSText.paste(_:)),keyEquivalent:"v")
        edit.addItem(withTitle:"全选",action:#selector(NSResponder.selectAll(_:)),keyEquivalent:"a")
        for m in [main,file,edit] {let it=NSMenuItem();bar.addItem(it);it.submenu=m}
        NSApp.mainMenu=bar
        status=NSStatusBar.system.statusItem(withLength:NSStatusItem.squareLength)
        status.button?.image=NSImage(systemSymbolName:"text.magnifyingglass", accessibilityDescription:"StudyLens")
        status.button?.toolTip="StudyLens · 按住右侧 Option 取词"
        let menu=NSMenu();menu.delegate=self;status.menu=menu
    }
    func menuNeedsUpdate(_ menu:NSMenu) {
        menu.removeAllItems()
        let lens=workspace.lens
        let label=NSMenuItem(title:lens.enabled ? "取词已开启 · 按住 "+lens.hotkey:"StudyLens · 本地离线",action:nil,keyEquivalent:"")
        label.isEnabled=false;menu.addItem(label)
        menu.addItem(item("显示阅读器",#selector(show)))
        menu.addItem(item("打开课件…",#selector(openDoc)))
        menu.addItem(item("按周打开…",#selector(openWeek)))
        menu.addItem(.separator())
        menu.addItem(item("跨应用取词…",#selector(screen)))
        if lens.enabled {menu.addItem(item("暂停跨应用取词",#selector(pause)))}
        menu.addItem(.separator())
        menu.addItem(item("退出 StudyLens",#selector(quit)))
    }
}
