// きめとくの Mac アプリ。画面と計算は ../prototype のもの（アプリの中の web/）で、ここは窓・メニューと、Mac の機能だけを受け持つ。
import AppKit

let delegate = AppDelegate()
NSApplication.shared.delegate = delegate
NSApplication.shared.run()
