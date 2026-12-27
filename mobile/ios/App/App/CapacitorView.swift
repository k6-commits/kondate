import SwiftUI
import Capacitor

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        AppViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

/// 画面は1つだけ（中身は WebView で、mobile/dist を出す）。
class AppViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        // このアプリだけの部品（画面からは mobile/src/settings.ts で呼ぶ）。
        bridge?.registerPluginInstance(SettingsPlugin())
        // 画面が描けるまでに見える、うしろの色。明るい・暗いは、スマホの設定に合わせて切り替わる。
        let window = UIColor(named: "Window")
        webView?.backgroundColor = window
        webView?.scrollView.backgroundColor = window
    }
}
