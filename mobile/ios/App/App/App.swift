import SwiftUI
import Capacitor

@main
struct CapacitorApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var appDelegate

    var body: some Scene {
        WindowGroup {
            CapacitorView()
                // 画面の端まで使う。引数なしの ignoresSafeArea() は、キーボードの分まで無視するので、使わない
                // （［次へ］や、トークの書く所が、キーボードに隠れたままになる）。
                .ignoresSafeArea(.container)
                // キーボードの角のうしろに見える色。
                .background(Color("Window").ignoresSafeArea())
                .onOpenURL { url in
                    SceneDelegateProxy.shared.handle(openURL: url)
                }
                .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
                    SceneDelegateProxy.shared.handle(userActivity: activity)
                }
        }
    }
}
