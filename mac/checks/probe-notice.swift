// 調べ物：時間になっても、通知が画面に出ないときがあるのはなぜか（調べ終わったら消す）。
// 決まった間隔で出る通知をまとめて予約して、1つめの時刻を書き出すだけのアプリ。checks/probe-notice.sh が使う。
//   probe 書き出す所 個数 間隔（秒）
import AppKit
import UserNotifications

final class Probe: NSObject, NSApplicationDelegate, UNUserNotificationCenterDelegate {
    let args = CommandLine.arguments

    func write(_ name: String, _ text: String) {
        let file = URL(fileURLWithPath: args[1]).appendingPathComponent(name)
        let before = (try? String(contentsOf: file, encoding: .utf8)) ?? ""
        try? (before + text + "\n").write(to: file, atomically: true, encoding: .utf8)
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        guard args.count > 3, let count = Int(args[2]), let gap = Double(args[3]) else { exit(2) }
        let center = UNUserNotificationCenter.current()
        center.delegate = self
        center.requestAuthorization(options: [.alert, .sound]) { granted, error in
            guard granted else { return self.write("refused", String(describing: error)) }
            let first = Date().addingTimeInterval(15)
            for n in 0..<count {
                let content = UNMutableNotificationContent()
                content.title = "知らせ\(n)です"
                content.body = "時間になりました"
                content.sound = .default
                let wait = first.timeIntervalSinceNow + Double(n) * gap
                center.add(UNNotificationRequest(identifier: "timer-\(n)", content: content, trigger: UNTimeIntervalNotificationTrigger(timeInterval: wait, repeats: false)))
            }
            self.write("first", String(first.timeIntervalSince1970))
        }
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter, willPresent notification: UNNotification,
        withCompletionHandler done: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        write("asked", "\(notification.request.identifier) \(Date().timeIntervalSince1970)")
        done([.banner, .list, .sound])
    }
}

let probe = Probe()
NSApplication.shared.setActivationPolicy(.regular)
NSApplication.shared.delegate = probe
NSApplication.shared.run()
