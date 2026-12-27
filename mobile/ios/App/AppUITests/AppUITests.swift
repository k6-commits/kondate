import UIKit
import XCTest

/// iPhone のシミュレーターで、アプリを人と同じように触って確かめる（GitHub の .github/workflows/mobile-ios.yml から、scripts/ios-check.mjs が動かす）。
/// 名前の順に走り、前の試験で作った家族と献立を、次の試験でも使う。写真は、結果のファイルに残る。
final class AppUITests: XCTestCase {
    @MainActor private var app: XCUIApplication { XCUIApplication() }
    /// ホーム画面・通知・許可の確認。
    @MainActor private var phone: XCUIApplication { XCUIApplication(bundleIdentifier: "com.apple.springboard") }

    override func setUpWithError() throws {
        continueAfterFailure = true
    }

    // MARK: - 触る

    @MainActor private var page: XCUIElement { app.webViews.firstMatch }

    @MainActor private func button(_ name: String) -> XCUIElement {
        page.buttons.matching(NSPredicate(format: "label == %@", name)).firstMatch
    }

    /// 下のメニューのボタン（同じ名前のボタンがトークにもあるので、いちばん後ろの物）。
    @MainActor private func tile(_ name: String) -> XCUIElement {
        let all = page.buttons.matching(NSPredicate(format: "label == %@", name))
        return all.element(boundBy: max(0, all.count - 1))
    }

    @MainActor private func words(_ text: String, in place: XCUIElement? = nil) -> XCUIElement {
        (place ?? page).descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
    }

    /// いま画面にあるボタンの名前。1回の読み取りで全部（ボタンを1つずつ読むと、とても遅い）。
    @MainActor private func buttonNames() throws -> Set<String> {
        var names: Set<String> = []
        var rest: [any XCUIElementSnapshot] = [try page.snapshot()]
        while let next = rest.popLast() {
            if next.elementType == .button { names.insert(next.label) }
            rest += next.children
        }
        return names
    }

    @MainActor private func picture(_ name: String) {
        let picture = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        picture.name = name
        picture.lifetime = .keepAlways
        add(picture)
    }

    @discardableResult
    @MainActor private func tap(_ element: XCUIElement, _ what: String, within seconds: TimeInterval = 10) -> Bool {
        guard element.waitForExistence(timeout: seconds) else {
            picture("x-\(what)")
            XCTFail("\(what) が出ない")
            return false
        }
        element.tap()
        return true
    }

    /// アプリを開く。家族を決めてあれば、トークが出る。
    @MainActor private func enter(_ first: String = "トーク") {
        app.launch()
        XCTAssertTrue(button(first).waitForExistence(timeout: 30), "\(first) が出ない")
    }

    /// 動いている物（シートが開くところ・文字の知らせ）が止まるのを待つ。
    @MainActor private func settle(_ seconds: TimeInterval = 1) {
        Thread.sleep(forTimeInterval: seconds)
    }

    @MainActor private func screens(_ tag: String) {
        for name in ["今週の献立", "買い物リスト", "家族と設定"] {
            tap(tile(name), name)
            settle()
            picture("\(tag)-\(name)")
        }
        tap(tile("トーク"), "トーク")
        settle()
        picture("\(tag)-トーク")
    }

    // MARK: - 確認

    /// はじめて開いて、家族を決めて、通知を受け取る。
    @MainActor func test1FirstRun() {
        app.launch()
        picture("start")
        XCTAssertTrue(button("自分の家族で始める").waitForExistence(timeout: 30), "はじめの画面が出ない")
        settle()
        picture("welcome")

        tap(button("自分の家族で始める"), "自分の家族で始める")
        let name = page.textFields.firstMatch
        if tap(name, "ニックネーム") {
            // はじめてキーボードを出すと、使い方の案内がかぶさることがある。
            let intro = app.buttons.matching(NSPredicate(format: "label IN %@", ["続ける", "Continue"])).firstMatch
            if intro.waitForExistence(timeout: 2) { intro.tap() }
            name.typeText("ママ")
            settle()
            picture("keyboard")
            XCTAssertTrue(name.isHittable, "書く所が、キーボードに隠れている")
        }
        for step in 1...4 {
            tap(button("次へ"), "次へ（\(step)）")
            settle(0.7)
            if step == 2 { picture("onboarding") }
        }
        tap(button("この内容で始める"), "この内容で始める")

        XCTAssertTrue(button("受け取る").waitForExistence(timeout: 15), "通知の案内が出ない")
        settle()
        picture("notice-card")
        tap(button("受け取る"), "受け取る")
        let alert = phone.alerts.firstMatch
        XCTAssertTrue(alert.waitForExistence(timeout: 10), "許可の確認が出ない")
        picture("notice-permission")
        tap(alert.buttons.matching(NSPredicate(format: "label IN %@", ["許可", "Allow"])).firstMatch, "許可")
        XCTAssertTrue(words("通知で知らせます").waitForExistence(timeout: 10), "「通知で知らせます」が出ない")
        picture("notice-on")

        screens("light")
    }

    private struct ShortTimer: Decodable {
        let name: String
        let step: Int
        let minutes: Int
    }

    /// 料理のタイマーを動かして、ホーム画面に戻る。時間になったら通知が出て、押すとその手順に戻る。
    @MainActor func test2Timer() throws {
        let short = try JSONDecoder().decode([ShortTimer].self, from: Data((ProcessInfo.processInfo.environment["TIMERS"] ?? "[]").utf8))
        enter()
        tap(tile("今週の献立"), "今週の献立")
        let days = page.buttons.matching(NSPredicate(format: "label == %@", "作り方を見る"))
        XCTAssertTrue(days.firstMatch.waitForExistence(timeout: 10), "作り方を見る が出ない")

        // 今週の料理の中で、いちばん短いタイマーを探す（short は、短い順）。
        var best: (day: Int, timer: ShortTimer)?
        for day in 0..<days.count {
            tap(days.element(boundBy: day), "\(day + 1)日目の作り方")
            XCTAssertTrue(button("作りはじめる").waitForExistence(timeout: 10), "料理モードが開かない")
            settle(0.5)
            if day == 0 { picture("cook") }
            let names = try buttonNames()
            let least = best?.timer.minutes ?? Int.max
            if let timer = short.first(where: { names.contains($0.name) }), timer.minutes < least {
                best = (day, timer)
            }
            tap(button("戻る"), "戻る")
            settle(0.5)
            if best?.timer.minutes == 1 { break }
        }
        guard let best else { return XCTFail("時間をはかる手順がない") }

        tap(days.element(boundBy: best.day), "作り方")
        tap(button(best.timer.name), best.timer.name)
        settle(0.5)
        tap(button("作りはじめる"), "作りはじめる")
        for _ in 0..<best.timer.step {
            tap(button("次へ"), "次へ")
            settle(0.5)
        }
        tap(button("はかる"), "はかる")
        XCTAssertTrue(button("止める").waitForExistence(timeout: 5), "タイマーが動かない")
        settle()
        picture("timer")

        XCUIDevice.shared.press(.home)
        let notice = words("時間です", in: phone)
        let came = notice.waitForExistence(timeout: Double(best.timer.minutes) * 60 + 40)
        picture("timer-notice")
        XCTAssertTrue(came, "「時間です」の通知が出ない（\(best.timer.minutes)分）")
        guard came else { return }
        notice.tap()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 10), "通知を押しても、アプリが開かない")
        XCTAssertTrue(words("時間です").waitForExistence(timeout: 10), "通知を押しても、その手順に戻らない")
        settle()
        picture("timer-opened")
        tap(button("止める"), "止める")
    }

    /// 開いたまま、暗い画面に切り替える。
    @MainActor func test3Dark() {
        enter()
        XCUIDevice.shared.appearance = .dark
        settle(1.5)
        screens("dark")
        XCUIDevice.shared.appearance = .light
        settle()
    }

    /// 買い物リストを、iPhone の共有の画面で送る。閉じたら、何も起きない。
    @MainActor func test4Share() {
        enter()
        tap(tile("買い物リスト"), "買い物リスト")
        tap(button("LINE などで送る"), "LINE などで送る")
        settle(4)
        picture("share")
        let close = app.buttons.matching(NSPredicate(format: "label IN %@", ["閉じる", "Close", "キャンセル"])).firstMatch
        if close.exists {
            close.tap()
        } else {
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.08)).tap()
        }
        settle(1.5)
        picture("share-closed")
        XCTAssertFalse(words("送れません").exists, "閉じただけなのに、失敗と出ている")
        tap(button("テキストでコピー"), "テキストでコピー")
        settle()
        picture("copied")
    }

    /// 横に倒す。電話は縦のまま、iPad は横に広がる。
    @MainActor func test5Turned() {
        enter()
        XCUIDevice.shared.orientation = .landscapeLeft
        settle(2)
        picture("turned")
        let size = app.frame.size
        if UIDevice.current.userInterfaceIdiom == .pad {
            XCTAssertGreaterThan(size.width, size.height, "iPad なのに、横にならない")
        } else {
            XCTAssertLessThan(size.width, size.height, "iPhone なのに、横になった")
        }
        XCUIDevice.shared.orientation = .portrait
        settle()
    }

    /// 終わらせて、もう一度開く。家族と献立が残っている（scripts/ios-check.mjs は、画面の保存を消したあとにも、これを走らせる）。
    @MainActor func test6Again() {
        app.launch()
        XCTAssertTrue(button("今週の献立").waitForExistence(timeout: 30), "家族と献立が残っていない")
        XCTAssertFalse(button("自分の家族で始める").exists, "はじめの画面に戻ってしまった")
        settle()
        picture("again")
    }
}
