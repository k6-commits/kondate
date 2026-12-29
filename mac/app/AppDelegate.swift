import AppKit

/// きめとくの Mac アプリ。画面と計算は ../prototype のもの（アプリの中の web/）で、ここは窓・メニューと、Mac の機能だけを受け持つ。
@main
@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate {
    /// NSApplication は delegate を持ち続けないので、ここで持っておく。
    private static let shared = AppDelegate()

    private let notices = Notices()
    private lazy var window = MainWindow(notices: notices)
    private var asked: (any DispatchSourceSignal)?

    static func main() {
        NSApplication.shared.delegate = shared
        NSApplication.shared.run()
    }

    func applicationWillFinishLaunching(_ notification: Notification) {
        // 通知を押して起動したときも受け取れるように、起動が終わる前に用意する。
        notices.start()
        NSApp.mainMenu = Menus.make(for: window)
        // ほかのプログラム（新しい版を入れるときの scripts/install.sh）に閉じるように言われたときも、［終了］と同じように終わる。
        signal(SIGTERM, SIG_IGN)
        asked = DispatchSource.makeSignalSource(signal: SIGTERM, queue: .main)
        // この知らせの中でそのまま終わらせると、あとの用事がみな待たされて、終わりきらない（macOS 27 では、押しても効かないまま動き続けた）。
        // いったん戻ってから、終わらせる。
        asked?.setEventHandler { RunLoop.main.perform(inModes: [.common]) { MainActor.assumeIsolated { NSApp.terminate(nil) } } }
        asked?.resume()
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        window.open()
    }

    /// Dock の絵を押した：閉じてあった窓を、もう一度出す。
    func applicationShouldHandleReopen(_ app: NSApplication, hasVisibleWindows: Bool) -> Bool {
        window.show()
        return false
    }

    /// 窓を閉じても、終わらない（通知を押したときに、すぐ開ける）。
    func applicationShouldTerminateAfterLastWindowClosed(_ app: NSApplication) -> Bool {
        false
    }

    /// 終わる前に、画面がためている物（通知の予約・記録の控え）を済ませる。
    func applicationShouldTerminate(_ app: NSApplication) -> NSApplication.TerminateReply {
        window.finish { app.reply(toApplicationShouldTerminate: true) }
        return .terminateLater
    }

    func applicationSupportsSecureRestorableState(_ app: NSApplication) -> Bool {
        true
    }
}
