import UniformTypeIdentifiers
import WebKit

/// アプリの中の画面のファイル（Contents/Resources/web）を、kimetoku://app/… で出す。
/// ファイルのまま（file:）で開くと、画面の部品の読み込みと、記録の保存ができないので、名前の付いた場所にする。
final class WebFiles: NSObject, WKURLSchemeHandler {
    static let scheme = "kimetoku"
    static let start = URL(string: "kimetoku://app/index.html")!

    private let root = Bundle.main.resourceURL!.appendingPathComponent("web", isDirectory: true).standardizedFileURL

    func webView(_ webView: WKWebView, start task: any WKURLSchemeTask) {
        guard let url = task.request.url, let file = file(for: url), let data = try? Data(contentsOf: file),
            let head = HTTPURLResponse(
                url: url, statusCode: 200, httpVersion: "HTTP/1.1",
                headerFields: ["Content-Type": Self.type(of: file), "Content-Length": String(data.count)])
        else {
            task.didFailWithError(URLError(.fileDoesNotExist))
            return
        }
        task.didReceive(head)
        task.didReceive(data)
        task.didFinish()
    }

    /// ファイルは、頼まれたその場で全部渡しているので、途中でやめることはない。
    func webView(_ webView: WKWebView, stop task: any WKURLSchemeTask) {}

    /// web/ の中のファイルだけを出す。
    private func file(for url: URL) -> URL? {
        let file = root.appendingPathComponent(url.path).standardizedFileURL
        return file.path.hasPrefix(root.path + "/") ? file : nil
    }

    private static func type(of file: URL) -> String {
        switch file.pathExtension {
        // JS と CSS は、この型でないと、画面が読まない。
        case "html": return "text/html; charset=utf-8"
        case "js": return "text/javascript; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case let other: return UTType(filenameExtension: other)?.preferredMIMEType ?? "application/octet-stream"
        }
    }
}
