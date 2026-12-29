import AppKit
import UserNotifications

/// Mac の通知（予約・取り消し・押したとき）。いつ・どんな文で出すかは、画面のほう（../prototype/src/ui/notices.ts）が決める。
@MainActor
final class Notices: NSObject, UNUserNotificationCenterDelegate {
    /// 通知が押された（どの画面を開くか）。
    var onTap: (([String: Any]) -> Void)?

    private let center = UNUserNotificationCenter.current()

    func start() {
        center.delegate = self
    }

    func permission() async -> String {
        switch await center.notificationSettings().authorizationStatus {
        case .notDetermined: return "prompt"
        case .denied: return "denied"
        default: return "granted"
        }
    }

    func ask() async -> String {
        _ = try? await center.requestAuthorization(options: [.alert, .sound])
        return await permission()
    }

    /// その種類の、まだ出ていない予約を、list に入れかえる（もう出ている通知は、そのままにする）。
    func replace(_ kind: String, _ list: [[String: Any]]) async {
        let requests = list.compactMap { Self.request(kind, $0) }
        let wanted = Set(requests.map(\.identifier))
        let booked = await center.pendingNotificationRequests().map(\.identifier)
        center.removePendingNotificationRequests(withIdentifiers: booked.filter { Self.isKind(kind, $0) && !wanted.contains($0) })
        for request in requests {
            // 許しがないときは、予約できないだけ（画面は止めない）。
            try? await center.add(request)
        }
    }

    /// その種類の、もう出ている通知を片づける。
    func clear(_ kind: String) async {
        let shown = await center.deliveredNotifications().map(\.request.identifier)
        center.removeDeliveredNotifications(withIdentifiers: shown.filter { Self.isKind(kind, $0) })
    }

    /// Mac の設定の、このアプリの通知の画面を開く。
    func openSettings() {
        let app = Bundle.main.bundleIdentifier ?? ""
        if let url = URL(string: "x-apple.systempreferences:com.apple.Notifications-Settings.extension?id=\(app)") {
            NSWorkspace.shared.open(url)
        }
    }

    private static func isKind(_ kind: String, _ identifier: String) -> Bool {
        identifier.hasPrefix(kind + "-")
    }

    private static func request(_ kind: String, _ notice: [String: Any]) -> UNNotificationRequest? {
        guard let id = notice["id"] as? Int, let at = notice["at"] as? Double, let title = notice["title"] as? String,
            let body = notice["body"] as? String, let target = notice["target"] as? [String: Any]
        else { return nil }
        let wait = at / 1000 - Date().timeIntervalSince1970
        // 過ぎた時刻で頼むと、その場ですぐに出てしまう。
        guard wait > 0 else { return nil }
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        // アプリの中の timer.wav（「ピピピッ」を5回）。
        content.sound = kind == "timer" ? UNNotificationSound(named: UNNotificationSoundName("timer.wav")) : UNNotificationSound.default
        // 予約には null を入れられない（入れると、頼んだときに落ちる）。
        content.userInfo = ["target": target.filter { !($0.value is NSNull) }]
        return UNNotificationRequest(
            identifier: "\(kind)-\(id)", content: content, trigger: UNTimeIntervalNotificationTrigger(timeInterval: wait, repeats: false))
    }

    /// アプリを使っているあいだも、通知を出す（ほかのアプリを使っているあいだは、聞かれずに、そのまま出る。窓を閉じたあとも：MainWindow）。
    ///
    /// ここの返事が 0.01 秒くらい遅れると、Mac は音だけを鳴らして、画面の右上には出さない（一覧には残る）。アプリや Mac が忙しいと起きるので、
    /// 遅れたときは、これは出さずに、少し待って、同じ物を出し直す。出し直すたびに、名前のうしろに + を付けて、3回まで（最後は、遅れていても出す）。
    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter, willPresent notification: UNNotification,
        withCompletionHandler done: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        let request = notification.request
        // 時刻を決めて予約した物は、Mac の通知の係が、時刻から 0.1 秒待って聞いてくる。
        let late = -notification.date.timeIntervalSinceNow - (request.trigger == nil ? 0 : 0.1)
        guard late > 0.015, !request.identifier.hasSuffix("+++") else {
            done([.banner, .list, .sound])
            return
        }
        done([])
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
            center.add(UNNotificationRequest(identifier: request.identifier + "+", content: request.content, trigger: nil)) { _ in
                center.removeDeliveredNotifications(withIdentifiers: [request.identifier])
            }
        }
    }

    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
        withCompletionHandler done: @escaping () -> Void
    ) {
        let pressed = response.actionIdentifier == UNNotificationDefaultActionIdentifier
        let target = response.notification.request.content.userInfo["target"] as? [String: Any]
        DispatchQueue.main.async {
            if pressed, let target { self.onTap?(target) }
            done()
        }
    }
}
