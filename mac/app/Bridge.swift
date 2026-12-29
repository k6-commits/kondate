import AppKit
import WebKit

/// 画面からの頼みごとに答える（頼みごとの名前と中身は ../src/bridge.ts）。
@MainActor
final class Bridge: NSObject, WKScriptMessageHandlerWithReply, NSSharingServicePickerDelegate {
    /// AI の口があるサーバー。画面が頼めるのは、ここだけ。
    private static let server = "kimetoku.netlify.app"
    /// 保存した物の控えの名前の頭（ほかの設定と混ざらないように）。
    private static let kept = "kept:"

    weak var main: MainWindow?

    private let notices: Notices
    private let session = URLSession(configuration: .ephemeral)
    /// 画面が消えないようにしているあいだの印。
    private var awake: (any NSObjectProtocol)?
    /// 共有の画面を出しているあいだ、答えを待っている画面と、その共有の画面。
    private var sharing: CheckedContinuation<String, Never>?
    private var picker: NSSharingServicePicker?

    struct Refused: LocalizedError {
        let errorDescription: String?
        init(_ call: String) { errorDescription = "できない頼みごとです：\(call)" }
    }

    init(notices: Notices) {
        self.notices = notices
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) async -> (Any?, String?) {
        // このアプリの画面からの頼みごとだけを聞く。
        guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.protocol == WebFiles.scheme,
            let args = message.body as? [String: Any], let call = args["call"] as? String
        else { return (nil, "refused") }
        do {
            return (try await answer(call, args), nil)
        } catch {
            return (nil, error.localizedDescription)
        }
    }

    private func answer(_ call: String, _ args: [String: Any]) async throws -> Any {
        let refused = Refused(call)
        func text(_ name: String) throws -> String {
            guard let text = args[name] as? String else { throw refused }
            return text
        }
        switch call {
        case "version":
            return Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") ?? ""
        case "read":
            return UserDefaults.standard.string(forKey: Self.kept + (try text("key"))) ?? NSNull()
        case "write":
            UserDefaults.standard.set(try text("value"), forKey: Self.kept + (try text("key")))
        case "request":
            return try await request(try text("url"), try text("method"), args["body"] as? String, args["timeoutMs"] as? Double ?? 10_000)
        case "share":
            return await share(try text("text"), args["spot"] as? [String: Double])
        case "copy":
            NSPasteboard.general.clearContents()
            NSPasteboard.general.setString(try text("text"), forType: .string)
        case "awake":
            return stayAwake(args["on"] as? Bool ?? false)
        case "attention":
            NSApp.requestUserAttention(.informationalRequest)
        case "permission":
            return await notices.permission()
        case "ask":
            return await notices.ask()
        case "replace":
            guard let list = args["list"] as? [[String: Any]] else { throw refused }
            await notices.replace(try text("kind"), list)
        case "clear":
            await notices.clear(try text("kind"))
        case "noticeSettings":
            notices.openSettings()
        case "grab":
            main?.grab(twice: args["twice"] as? Bool ?? false)
        case "composing":
            main?.composing(args["on"] as? Bool ?? false)
        case "ready":
            main?.ready()
        default:
            throw refused
        }
        return NSNull()
    }

    private func request(_ address: String, _ method: String, _ body: String?, _ timeout: Double) async throws -> Any {
        guard let url = URL(string: address), url.scheme == "https", url.host == Self.server else { throw Refused("request") }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: timeout / 1000)
        request.httpMethod = method
        if let body {
            request.httpBody = Data(body.utf8)
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        let (data, response) = try await session.data(for: request)
        return ["status": (response as? HTTPURLResponse)?.statusCode ?? 0, "text": String(decoding: data, as: UTF8.self)] as [String: Any]
    }

    private func stayAwake(_ on: Bool) -> Bool {
        if on, awake == nil {
            awake = ProcessInfo.processInfo.beginActivity(options: [.userInitiated, .idleDisplaySleepDisabled], reason: "料理モード")
        } else if !on, let activity = awake {
            ProcessInfo.processInfo.endActivity(activity)
            awake = nil
        }
        return on
    }

    /// Mac の共有の画面を、押したボタンの所に出す。
    private func share(_ text: String, _ spot: [String: Double]?) async -> String {
        guard let main else { return "failed" }
        settle("cancelled")
        return await withCheckedContinuation { answer in
            sharing = answer
            let picker = NSSharingServicePicker(items: [text])
            picker.delegate = self
            self.picker = picker
            main.present(picker, at: spot)
        }
    }

    func sharingServicePicker(_ picker: NSSharingServicePicker, didChoose service: NSSharingService?) {
        settle(service == nil ? "cancelled" : "shared")
    }

    private func settle(_ result: String) {
        sharing?.resume(returning: result)
        sharing = nil
        picker = nil
    }
}
