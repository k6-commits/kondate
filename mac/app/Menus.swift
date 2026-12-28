import AppKit

/// 上のメニュー。
@MainActor
enum Menus {
    static func make(for main: MainWindow) -> NSMenu {
        let bar = NSMenu()
        func add(_ title: String, _ items: [NSMenuItem]) -> NSMenu {
            let menu = NSMenu(title: title)
            menu.items = items
            let head = NSMenuItem()
            head.submenu = menu
            bar.addItem(head)
            return menu
        }
        func screen(_ title: String, _ name: String, _ key: String) -> NSMenuItem {
            let item = NSMenuItem(title: title, action: #selector(MainWindow.go(_:)), keyEquivalent: key)
            item.target = main
            item.representedObject = name
            return item
        }
        func own(_ title: String, _ action: Selector, _ key: String) -> NSMenuItem {
            let item = NSMenuItem(title: title, action: action, keyEquivalent: key)
            item.target = main
            return item
        }
        func usual(_ title: String, _ action: Selector, _ key: String = "", _ keys: NSEvent.ModifierFlags = .command) -> NSMenuItem {
            let item = NSMenuItem(title: title, action: action, keyEquivalent: key)
            item.keyEquivalentModifierMask = keys
            return item
        }

        let services = NSMenuItem(title: "サービス", action: nil, keyEquivalent: "")
        services.submenu = NSMenu(title: "サービス")
        NSApp.servicesMenu = services.submenu
        _ = add(
            "きめとく",
            [
                usual("きめとくについて", #selector(NSApplication.orderFrontStandardAboutPanel(_:))),
                .separator(),
                screen("設定…", "household", ","),
                .separator(),
                services,
                .separator(),
                usual("きめとくを隠す", #selector(NSApplication.hide(_:)), "h"),
                usual("ほかを隠す", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]),
                usual("すべてを表示", #selector(NSApplication.unhideAllApplications(_:))),
                .separator(),
                usual("きめとくを終了", #selector(NSApplication.terminate(_:)), "q"),
            ])
        _ = add("ファイル", [usual("閉じる", #selector(NSWindow.performClose(_:)), "w")])
        _ = add(
            "編集",
            [
                usual("取り消す", Selector(("undo:")), "z"),
                usual("やり直す", Selector(("redo:")), "z", [.command, .shift]),
                .separator(),
                usual("カット", #selector(NSText.cut(_:)), "x"),
                usual("コピー", #selector(NSText.copy(_:)), "c"),
                usual("ペースト", #selector(NSText.paste(_:)), "v"),
                usual("すべてを選択", #selector(NSText.selectAll(_:)), "a"),
            ])
        _ = add(
            "表示",
            [
                own("実際のサイズ", #selector(MainWindow.zoomReset(_:)), "0"),
                own("拡大", #selector(MainWindow.zoomIn(_:)), "+"),
                own("縮小", #selector(MainWindow.zoomOut(_:)), "-"),
                .separator(),
                usual("フルスクリーンにする", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control]),
            ])
        _ = add(
            "移動",
            [
                screen("トーク", "talk", "1"),
                screen("今週の献立", "week", "2"),
                screen("買い物リスト", "shopping", "3"),
                screen("家族と設定", "household", "4"),
                .separator(),
                screen("今週のおすすめ", "osusume", "5"),
                screen("いまある物で作る", "fridge", "6"),
                screen("世界の料理", "world", "7"),
                screen("料理パスポート", "passport", "8"),
                .separator(),
                own("戻る", #selector(MainWindow.goBack(_:)), "["),
            ])
        NSApp.windowsMenu = add(
            "ウインドウ",
            [
                usual("しまう", #selector(NSWindow.performMiniaturize(_:)), "m"),
                usual("拡大／縮小", #selector(NSWindow.performZoom(_:))),
                .separator(),
                usual("すべてを手前に移動", #selector(NSApplication.arrangeInFront(_:))),
            ])
        NSApp.helpMenu = add("ヘルプ", [own("きめとくの使い方", #selector(MainWindow.openHelp(_:)), "?")])
        return bar
    }
}
