import UIKit
import Capacitor

/// アプリの窓。Capacitor のひな形は SwiftUI で作るが、ここでは使わない（SwiftUI を使うと、iOS 18 からしかない部品 SwiftUICore に
/// つながることがあり、iOS 17 までの iPhone で起動できない）。
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: windowScene)
        // キーボードの角のうしろに見える色。
        window.backgroundColor = UIColor(named: "Window")
        window.rootViewController = AppViewController()
        window.makeKeyAndVisible()
        self.window = window
        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}
