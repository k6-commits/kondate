import AppKit

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate {
    private let notices = Notices()
    private lazy var main = MainWindow(notices: notices)
    private var asked: DispatchSourceSignal?

    func applicationWillFinishLaunching(_ notification: Notification) {
        // 通知を押して起動したときも受け取れるように、起動が終わる前に用意する。
        notices.start()
        NSApp.mainMenu = Menus.make(for: main)
        // ほかのプログラム（新しい版を入れるときの scripts/install.sh）に閉じるように言われたときも、［終了］と同じように終わる。
        signal(SIGTERM, SIG_IGN)
        asked = DispatchSource.makeSignalSource(signal: SIGTERM, queue: .main)
        asked?.setEventHandler { MainActor.assumeIsolated { NSApp.terminate(nil) } }
        asked?.resume()
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        main.open()
    }

    /// Dock の絵を押した：閉じてあった窓を、もう一度出す。
    func applicationShouldHandleReopen(_ app: NSApplication, hasVisibleWindows: Bool) -> Bool {
        main.show()
        return false
    }

    /// 窓を閉じても、終わらない（通知を押したときに、すぐ開ける）。
    func applicationShouldTerminateAfterLastWindowClosed(_ app: NSApplication) -> Bool {
        false
    }

    /// 終わる前に、画面がためている物（通知の予約・記録の控え）を済ませる。
    func applicationShouldTerminate(_ app: NSApplication) -> NSApplication.TerminateReply {
        main.finish { app.reply(toApplicationShouldTerminate: true) }
        return .terminateLater
    }

    func applicationSupportsSecureRestorableState(_ app: NSApplication) -> Bool {
        true
    }
}
