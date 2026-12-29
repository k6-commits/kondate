import AppKit
import WebKit

/// 画面を出す WKWebView。ほかのアプリを使っているときでも、いちばん上の帯は、1回目に押したところから窓を動かせる。
final class PageView: WKWebView {
    /// 明るい・暗いの見た目が変わった。
    var onLook: (() -> Void)?
    /// 押した・離したの合図を、そのまま画面に渡しているところか。
    private var isDirect = false

    /// 書く所にカーソルがあると、WebKit は、マウスの合図を先に文字の入力の仕組みに見せて、答えが返ってから画面に渡す。
    /// トラックパッドに軽く触れたとき（押す・離すが、ほとんど同時に来る）は、日本語などの入力だと答えの順番が入れかわって、押したことに
    /// ならないことがある（https://bugs.webkit.org/show_bug.cgi?id=219670）。それで、押す・離すは、入力の仕組みに見せずに、そのまま渡す。
    /// 書きかけの文字があるときに押すと、文字はそのまま決まる（画面のほうが決めて、入力の仕組みにも知らせる）。
    override var inputContext: NSTextInputContext? { isDirect ? nil : super.inputContext }

    private func direct(_ pass: () -> Void) {
        isDirect = true
        pass()
        isDirect = false
    }

    override func mouseDown(with event: NSEvent) { direct { super.mouseDown(with: event) } }
    override func mouseDragged(with event: NSEvent) { direct { super.mouseDragged(with: event) } }
    override func mouseUp(with event: NSEvent) { direct { super.mouseUp(with: event) } }

    override func acceptsFirstMouse(for event: NSEvent?) -> Bool {
        guard let event else { return false }
        return convert(event.locationInWindow, from: nil).y < MainWindow.bar
    }

    override func viewDidChangeEffectiveAppearance() {
        super.viewDidChangeEffectiveAppearance()
        onLook?()
    }
}

/// アプリの窓（1つだけ）。画面を窓いっぱいに出し、窓の題の帯は、画面のいちばん上の帯（../prototype/src/ui/mac.css）が兼ねる。
@MainActor
final class MainWindow: NSObject, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate {
    /// いちばん上の帯の高さ（mac.css の --bar と同じ）。
    static let bar: CGFloat = 52
    /// 閉じる・しまう・広げるの丸の、左端からの場所（mac.css の --lights は、その右まで）。
    private static let lightsLeft: CGFloat = 20
    /// 画面の文字の大きさ（［表示］の［拡大］［縮小］）。
    private static let zooms: [CGFloat] = [0.8, 0.9, 1, 1.1, 1.25, 1.5]
    private static let zoomKey = "zoom"
    /// 画面から合図が来なくても、画面を見せるまでの長さと、終わるのを待つ長さ（秒）。
    private static let showAfter = 6.0
    private static let finishWithin = 1.5

    private let window: NSWindow
    private let page: PageView
    private let bridge: Bridge
    /// 画面が描けて、知らせを受け取れるか。
    private var isReady = false
    /// 画面が描ける前に来た知らせ（通知を押して起動したときの、行き先など）。
    private var waiting: [(String, Any)] = []
    /// フルスクリーンにする前の、窓の場所と大きさ。
    private var usual: NSRect?

    init(notices: Notices) {
        bridge = Bridge(notices: notices)
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(WebFiles(), forURLScheme: WebFiles.scheme)
        config.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: "kimetoku")
        // 料理のタイマーの音を、押さなくても鳴らせるようにする。
        config.mediaTypesRequiringUserActionForPlayback = []
        page = PageView(frame: .zero, configuration: config)
        window = NSWindow(
            contentRect: Self.firstFrame(), styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
            backing: .buffered, defer: false)
        super.init()

        bridge.main = self
        notices.onTap = { [weak self] target in
            self?.show()
            // ほかのアプリを使っているときに押された：手前に出す。
            NSApp.activate(ignoringOtherApps: true)
            self?.tell("tap", target)
        }

        page.navigationDelegate = self
        page.uiDelegate = self
        // 見た目が変わると、Mac が丸を元の場所に戻す。題の帯が描き直されたあとに、置き直す。
        page.onLook = { [weak self] in
            for wait in [0, 0.05, 0.3] {
                DispatchQueue.main.asyncAfter(deadline: .now() + wait) { self?.placeLights() }
            }
        }
        page.underPageBackgroundColor = Self.door
        page.pageZoom = Self.zooms.first { $0 == CGFloat(UserDefaults.standard.double(forKey: Self.zoomKey)) } ?? 1

        window.title = "きめとく"
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.backgroundColor = Self.door
        window.contentMinSize = NSSize(width: 400, height: 560)
        window.contentView = page
        window.delegate = self
        window.isReleasedWhenClosed = false
        window.tabbingMode = .disallowed
        window.collectionBehavior.insert(.fullScreenPrimary)
        // 窓の場所と大きさは、次に開いたときも同じにする。
        if !window.setFrameUsingName("main") { window.center() }
        window.setFrameAutosaveName("main")
    }

    /// はじめて開くときの大きさ：トークとほかの画面を並べられる幅で、画面に収まるように。
    private static func firstFrame() -> NSRect {
        let room = NSScreen.main?.visibleFrame.size ?? NSSize(width: 1280, height: 800)
        return NSRect(x: 0, y: 0, width: min(1180, room.width - 40), height: min(820, room.height - 40))
    }

    /// 画面が描けるまでの地の色（styles.css の --door）。
    private static let door = NSColor(name: nil) { look in
        look.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua
            ? NSColor(srgbRed: 0x14 / 255, green: 0x12 / 255, blue: 0x10 / 255, alpha: 1)
            : NSColor(srgbRed: 0xe7 / 255, green: 0xe3 / 255, blue: 0xdb / 255, alpha: 1)
    }

    // MARK: - 出す・しまう

    func open() {
        // 書体がそろうまで、地の色だけを見せる（文字の形が、目の前で入れ替わらないように）。
        page.alphaValue = 0
        page.load(URLRequest(url: WebFiles.start))
        show()
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.showAfter) { self.page.alphaValue = 1 }
    }

    func show() {
        // 窓を閉じたとき・しまったときに、隠してある。
        NSApp.unhideWithoutActivation()
        restoreTop()
        if window.isMiniaturized { window.deminiaturize(nil) }
        window.makeKeyAndOrderFront(nil)
        placeLights()
    }

    /// 画面が描けた。
    func ready() {
        isReady = true
        page.alphaValue = 1
        window.makeFirstResponder(page)
        tellLook()
        for (name, detail) in waiting { tell(name, detail) }
        waiting = []
    }

    /// 終わる前に、窓をしまって、画面がためている物を済ませてもらう。
    func finish(_ done: @escaping () -> Void) {
        var told = false
        let once = {
            if !told { done() }
            told = true
        }
        window.orderOut(nil)
        run("quit", NSNull(), once)
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.finishWithin, execute: once)
    }

    // MARK: - 画面への知らせ

    /// 画面に知らせる（まだ描けていなければ、描けてから）。
    func tell(_ name: String, _ detail: Any = NSNull()) {
        if isReady { run(name, detail) } else { waiting.append((name, detail)) }
    }

    private func run(_ name: String, _ detail: Any, _ done: @escaping () -> Void = {}) {
        page.callAsyncJavaScript(
            "await window.kimetoku?.(name, detail); return true", arguments: ["name": name, "detail": detail], in: nil, in: .page
        ) { _ in done() }
    }

    /// 画面の拡大と、フルスクリーンかどうか（いちばん上の帯の高さと、丸の場所をあけるかが変わる）。
    private func tellLook() {
        tell("look", ["zoom": Double(page.pageZoom), "full": window.styleMask.contains(.fullScreen)] as [String: Any])
    }

    // MARK: - 上のメニュー

    @objc func go(_ item: NSMenuItem) {
        show()
        tell("go", item.representedObject ?? NSNull())
    }

    @objc func goBack(_ sender: Any?) {
        show()
        tell("back")
    }

    @objc func openHelp(_ sender: Any?) {
        show()
        tell("help")
    }

    @objc func zoomIn(_ sender: Any?) {
        zoom(to: Self.zooms.first { $0 > page.pageZoom })
    }

    @objc func zoomOut(_ sender: Any?) {
        zoom(to: Self.zooms.last { $0 < page.pageZoom })
    }

    @objc func zoomReset(_ sender: Any?) {
        zoom(to: 1)
    }

    private func zoom(to zoom: CGFloat?) {
        guard let zoom else { return }
        page.pageZoom = zoom
        UserDefaults.standard.set(Double(zoom), forKey: Self.zoomKey)
        tellLook()
    }

    // MARK: - 窓の題の帯

    /// いちばん上の帯がつかまれた：窓を動かす。2回押されたら、Mac の設定のとおりに、広げる・しまう。
    func grab(twice: Bool) {
        if twice {
            switch UserDefaults.standard.string(forKey: "AppleActionOnDoubleClick") {
            case "None": break
            case "Minimize": window.performMiniaturize(nil)
            default: window.performZoom(nil)
            }
            return
        }
        // 頼みごとが届くまでに、もう離していたら、動かさない。
        guard NSEvent.pressedMouseButtons & 1 == 1,
            let press = NSEvent.mouseEvent(
                with: .leftMouseDown, location: window.mouseLocationOutsideOfEventStream, modifierFlags: [],
                timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber, context: nil, eventNumber: 0, clickCount: 1,
                pressure: 1)
        else { return }
        window.performDrag(with: press)
    }

    /// 閉じる・しまう・広げるの丸を、帯の高さの真ん中にそろえる。窓の大きさなどが変わると、Mac が元の場所に戻すので、そのたびに置き直す。
    private func placeLights() {
        let kinds: [NSWindow.ButtonType] = [.closeButton, .miniaturizeButton, .zoomButton]
        let lights = kinds.compactMap { window.standardWindowButton($0) }
        guard !window.styleMask.contains(.fullScreen), lights.count == 3, let box = lights[0].superview?.superview else { return }
        let step = lights[1].frame.minX - lights[0].frame.minX
        box.frame = NSRect(x: 0, y: window.frame.height - Self.bar, width: window.frame.width, height: Self.bar)
        for (i, light) in lights.enumerated() {
            light.setFrameOrigin(NSPoint(x: Self.lightsLeft + CGFloat(i) * step, y: (Self.bar - light.frame.height) / 2))
        }
    }

    /// 窓を閉じたら・しまったら、前に使っていたアプリに譲る。窓が見えないのに手前に残っていると、Mac は、通知を出してよいかをきめとくに聞いてきて、
    /// そのやりとりが少し遅れただけで、画面の右上に出さないことがある（Notices.swift）。手前にいなければ、聞かずに出す。
    private func giveWay() {
        DispatchQueue.main.async { if self.window.isMiniaturized || !self.window.isVisible { NSApp.hide(nil) } }
    }

    func windowWillClose(_ notification: Notification) { giveWay() }
    func windowDidMiniaturize(_ notification: Notification) { giveWay() }
    func windowDidResize(_ notification: Notification) { placeLights() }
    func windowDidBecomeKey(_ notification: Notification) { placeLights() }
    func windowDidResignKey(_ notification: Notification) { placeLights() }
    func windowDidDeminiaturize(_ notification: Notification) { placeLights() }
    func windowDidChangeBackingProperties(_ notification: Notification) { placeLights() }
    func windowWillEnterFullScreen(_ notification: Notification) { usual = window.frame }
    func windowDidEnterFullScreen(_ notification: Notification) { tellLook() }
    func windowDidExitFullScreen(_ notification: Notification) {
        restoreTop()
        placeLights()
        tellLook()
    }

    /// フルスクリーンのまま閉じると、Mac は、窓の上のほうを少し削ってしまう。それだけが違っていたら、前の大きさに戻す。
    private func restoreTop() {
        guard let usual, !window.styleMask.contains(.fullScreen) else { return }
        self.usual = nil
        let now = window.frame
        if now.origin == usual.origin, now.width == usual.width, now.height < usual.height { window.setFrame(usual, display: true) }
    }

    // MARK: - 共有の画面

    /// 押したボタンの所に、共有の画面を出す（場所がわからなければ、窓の真ん中）。
    func present(_ picker: NSSharingServicePicker, at spot: [String: Double]?) {
        var rect = NSRect(x: page.bounds.midX, y: page.bounds.midY, width: 1, height: 1)
        if let spot, let x = spot["x"], let y = spot["y"], let width = spot["width"], let height = spot["height"] {
            let zoom = page.pageZoom
            rect = NSRect(x: x * zoom, y: y * zoom, width: width * zoom, height: height * zoom)
        }
        picker.show(relativeTo: rect, of: page, preferredEdge: .maxY)
    }

    // MARK: - 画面の読み込み

    /// アプリの中の画面だけを開く。ほかの場所へのリンクは、いつものブラウザで開く。
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let url = action.request.url, url.scheme != WebFiles.scheme else { return .allow }
        if action.navigationType == .linkActivated { Self.openOutside(url) }
        return .cancel
    }

    func webView(
        _ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        if let url = action.request.url { Self.openOutside(url) }
        return nil
    }

    private static func openOutside(_ url: URL) {
        if url.scheme == "https" || url.scheme == "http" { NSWorkspace.shared.open(url) }
    }

    /// 画面を描く部品が落ちたら、読み直す（記録は残っている）。
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        isReady = false
        page.load(URLRequest(url: WebFiles.start))
    }
}
