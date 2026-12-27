import UIKit
import Capacitor

/// スマホの設定の、このアプリの通知の画面を開く（画面からは mobile/src/settings.ts で呼ぶ）。
@objc(SettingsPlugin)
public class SettingsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SettingsPlugin"
    public let jsName = "AppSettings"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "openNotifications", returnType: CAPPluginReturnPromise)
    ]

    @objc func openNotifications(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let url = URL(string: UIApplication.openNotificationSettingsURLString) else {
                call.reject("No settings screen")
                return
            }
            UIApplication.shared.open(url, options: [:]) { opened in
                if opened {
                    call.resolve()
                } else {
                    call.reject("No settings screen")
                }
            }
        }
    }
}
