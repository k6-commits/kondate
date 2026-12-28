import UIKit
import XCTest

/// iPhone・iPad のシミュレーターで、アプリを人と同じように触って確かめる（GitHub の .github/workflows/mobile-ios.yml から、scripts/ios-check.mjs が動かす）。
/// 名前の順に走り、前の試験で作った家族と献立を、次の試験でも使う（前の試験が途中で止まっていたら、そこで作る）。
/// 写真（picture）と、測った数字（note）は、結果のファイルに残る。
final class AppUITests: XCTestCase {
    @MainActor private var app: XCUIApplication { XCUIApplication() }
    /// ホーム画面・通知・許可の確認。
    @MainActor private var phone: XCUIApplication { XCUIApplication(bundleIdentifier: "com.apple.springboard") }

    override func setUpWithError() throws {
        continueAfterFailure = true
    }

    // MARK: - 触る

    @MainActor private var page: XCUIElement { app.webViews.firstMatch }

    /// 名前が同じ物。字のあいだの空白（折り返してよい所の印）は、比べない。
    private func named(_ name: String) -> NSPredicate {
        NSPredicate(format: "label MATCHES %@", name.map { NSRegularExpression.escapedPattern(for: String($0)) }.joined(separator: "\\s*"))
    }

    @MainActor private func button(_ name: String) -> XCUIElement {
        page.buttons.matching(named(name)).firstMatch
    }

    /// 下のメニューのボタン（同じ名前のボタンがトークにもあるので、いちばん後ろの物）。
    @MainActor private func tile(_ name: String) -> XCUIElement {
        let all = page.buttons.matching(named(name))
        return all.element(boundBy: max(0, all.count - 1))
    }

    @MainActor private func words(_ text: String, in place: XCUIElement? = nil) -> XCUIElement {
        (place ?? page).descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
    }

    private func flat(_ name: String) -> String {
        name.filter { !$0.isWhitespace }
    }

    /// いま画面にあるボタンの名前。1回の読み取りで全部（ボタンを1つずつ読むと、とても遅い）。
    @MainActor private func buttonNames() throws -> Set<String> {
        var names: Set<String> = []
        var rest: [any XCUIElementSnapshot] = [try page.snapshot()]
        while let next = rest.popLast() {
            if next.elementType == .button { names.insert(flat(next.label)) }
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

    /// 測った数字など。結果の表に書き写される。
    @MainActor private func note(_ text: String) {
        let note = XCTAttachment(string: text)
        note.name = "note"
        note.lifetime = .keepAlways
        add(note)
    }

    @discardableResult
    @MainActor private func tap(_ element: XCUIElement, _ what: String, within seconds: TimeInterval = 20) -> Bool {
        guard element.waitForExistence(timeout: seconds) else {
            picture("x-\(what)")
            XCTFail("\(what) が出ない")
            return false
        }
        element.tap()
        return true
    }

    /// 押して、次の画面の物（next）が出るのを待つ。iOS 16 では、画面の外から自動で送ってきた直後の1回めが効かないことがあるので、出なければ、もう1回だけ押す。
    @MainActor private func tap(_ element: XCUIElement, _ what: String, opens next: XCUIElement) -> Bool {
        guard tap(element, what) else { return false }
        if next.waitForExistence(timeout: 10) { return true }
        if element.exists { element.tap() }
        if next.waitForExistence(timeout: 20) { return true }
        picture("x-\(what)")
        XCTFail("\(what) を押しても、次の画面が出ない")
        return false
    }

    /// 動いている物（シートが開くところ・文字の知らせ）が止まるのを待つ。
    @MainActor private func settle(_ seconds: TimeInterval = 1) {
        Thread.sleep(forTimeInterval: seconds)
    }

    /// キーボードの上に、ちゃんと見えているか（画面が、キーボードの分だけ縮んでいるか）。
    @MainActor private func aboveKeyboard(_ element: XCUIElement, _ what: String) {
        let keys = app.keyboards.firstMatch
        guard keys.waitForExistence(timeout: 20) else { return XCTFail("キーボードが出ない") }
        let top = keys.frame.minY
        let end = page.frame.maxY
        let place = element.frame
        note("キーボードの上の端 \(Int(top))、画面の下の端 \(Int(end))、\(what)は \(Int(place.minY)) から \(Int(place.maxY))")
        XCTAssertLessThanOrEqual(end, top + 1, "画面が、キーボードの分だけ縮まない")
        XCTAssertLessThanOrEqual(place.maxY, end + 1, "\(what)が、キーボードに隠れている")
        XCTAssertTrue(element.isHittable, "\(what)に、ほかの物がかぶっている")
    }

    /// はじめの画面から、家族を決めて、献立を組むところまで。
    @MainActor private func register(pictures: Bool = false) {
        tap(button("自分の家族で始める"), "自分の家族で始める")
        let name = page.textFields.firstMatch
        guard tap(name, "ニックネーム") else { return }
        // はじめてキーボードを出すと、使い方の案内がかぶさることがある。
        let intro = app.buttons.matching(NSPredicate(format: "label IN %@", ["続ける", "Continue"])).firstMatch
        if intro.waitForExistence(timeout: 2) { intro.tap() }
        name.typeText("ママ")
        if pictures {
            settle()
            picture("keyboard")
            aboveKeyboard(button("次へ"), "［次へ］")
        }
        for step in 1...4 {
            tap(button("次へ"), "次へ（\(step)）")
            settle(0.7)
            if pictures && step == 2 { picture("onboarding") }
            // 画面の下のほうにある欄。押すと、キーボードの上まで動いてくる。iOS 16 は、欄の名前を別の部品として伝えてくるので、中に出ている例でも探す。
            let price = page.textFields.matching(NSCompoundPredicate(orPredicateWithSubpredicates: [named("ほかの金額"), NSPredicate(format: "placeholderValue == %@", "例：12000")])).firstMatch
            if pictures && step == 3, tap(price, "ほかの金額") {
                settle()
                picture("keyboard-low")
                aboveKeyboard(price, "［ほかの金額］")
            }
        }
        tap(button("この内容で始める"), "この内容で始める")
    }

    /// アプリを開いて、トークを出す。家族がまだなら（前の試験が途中で止まったとき）、ここで決める。
    @MainActor private func enter() -> Bool {
        app.launch()
        let first = page.buttons.matching(NSCompoundPredicate(orPredicateWithSubpredicates: [named("自分の家族で始める"), named("今週の献立")])).firstMatch
        if first.waitForExistence(timeout: 60), button("自分の家族で始める").exists { register() }
        if button("今週の献立").waitForExistence(timeout: 20) { return true }
        picture("x-トーク")
        XCTFail("トークが出ない")
        return false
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

    /// いまの画面全体の明るさ（0 が黒、1 が白）。
    @MainActor private func brightness() -> Double {
        guard let image = XCUIScreen.main.screenshot().image.cgImage else { return -1 }
        var pixel: [UInt8] = [0, 0, 0, 0]
        pixel.withUnsafeMutableBytes { bytes in
            let one = CGContext(data: bytes.baseAddress, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
            one?.interpolationQuality = .high
            one?.draw(image, in: CGRect(x: 0, y: 0, width: 1, height: 1))
        }
        return Double(Int(pixel[0]) + Int(pixel[1]) + Int(pixel[2])) / 765
    }

    // MARK: - 確認

    /// はじめて開いて、家族を決めて、通知を受け取る。
    @MainActor func test1FirstRun() {
        app.launch()
        picture("start")
        XCTAssertTrue(button("自分の家族で始める").waitForExistence(timeout: 60), "はじめの画面が出ない")
        settle()
        picture("welcome")
        register(pictures: true)

        // 起動したばかりのシミュレーターは、通知のことを聞いても、しばらく答えないことがある（scripts/ios-check.mjs が、答えるのを待ってから始める）。
        let accept = button("受け取る")
        let ready = Date()
        guard tap(accept, "通知の案内の［受け取る］", within: 120) else { return }
        note("通知の案内を押せたのは、献立ができてから \(Int(Date().timeIntervalSince(ready).rounded()))秒あと")
        let alert = phone.alerts.firstMatch
        XCTAssertTrue(alert.waitForExistence(timeout: 20), "許可の確認が出ない")
        picture("notice-permission")
        tap(alert.buttons.matching(NSPredicate(format: "label IN %@", ["許可", "Allow"])).firstMatch, "許可")
        // 「通知で知らせます」は、数秒で消える（探すほうが遅くて、間に合わない）ので、案内が片づいたことを見る。通知を予約したかは、scripts/ios-check.mjs が、アプリの記録で確かめる。
        XCTAssertTrue(accept.waitForNonExistence(timeout: 20), "許可したのに、通知の案内が残っている")
        picture("notice-on")

        screens("light")
    }

    /// トークに書き込む。書く所と［送る］がキーボードの上に見えていて、送ると、書いたことが載る。
    @MainActor func test2Talk() {
        guard enter() else { return }
        let field = page.textFields.matching(named("きめとくへの書き込み")).firstMatch
        guard tap(field, "書く所") else { return }
        field.typeText("明日は飲み会")
        settle()
        picture("talk-keyboard")
        aboveKeyboard(button("送る"), "［送る］")
        tap(button("送る"), "送る")
        // 宛名（@きめとく）と文は、1つの文として読まれる iOS と、2つに分かれる iOS がある。
        let sent = NSCompoundPredicate(orPredicateWithSubpredicates: [named("@きめとく明日は飲み会"), named("明日は飲み会")])
        XCTAssertTrue(page.staticTexts.matching(sent).firstMatch.waitForExistence(timeout: 20), "送った書き込みが、トークに載らない")
        settle(2)
        picture("talk-sent")
    }

    private struct ShortTimer: Decodable {
        let name: String
        let step: Int
        let minutes: Int
    }

    /// 料理のタイマーを動かして、ホーム画面に戻る。時間になったら通知が出て、押すとその手順に戻る（アプリを終わらせたあとでも）。
    @MainActor func test3Timer() throws {
        let short = try JSONDecoder().decode([ShortTimer].self, from: Data((ProcessInfo.processInfo.environment["TIMERS"] ?? "[]").utf8))
        guard enter() else { return }
        tap(tile("今週の献立"), "今週の献立")
        let days = page.buttons.matching(named("作り方を見る"))
        XCTAssertTrue(days.firstMatch.waitForExistence(timeout: 20), "作り方を見る が出ない")

        // 今週の料理の中で、いちばん短いタイマーを探す（short は、短い順）。
        var best: (day: Int, timer: ShortTimer)?
        let start = button("作りはじめる")
        for day in 0..<days.count {
            guard tap(days.element(boundBy: day), "\(day + 1)日目の作り方", opens: start) else { return }
            settle(0.5)
            if day == 0 { picture("cook") }
            let names = try buttonNames()
            let least = best?.timer.minutes ?? Int.max
            if let timer = short.first(where: { names.contains(flat($0.name)) }), timer.minutes < least {
                best = (day, timer)
            }
            tap(button("戻る"), "戻る")
            settle(0.5)
            if best?.timer.minutes == 1 { break }
        }
        guard let best else { return XCTFail("時間をはかる手順がない") }

        guard tap(days.element(boundBy: best.day), "作り方", opens: start) else { return }
        tap(button(best.timer.name), best.timer.name)
        settle(0.5)
        tap(start, "作りはじめる")
        for _ in 0..<best.timer.step {
            tap(button("次へ"), "次へ")
            settle(0.5)
        }
        for closed in [false, true] {
            let how = closed ? "アプリを終わらせたあと" : "ホーム画面に戻ったあと"
            guard tap(button("はかる"), "はかる") else { return }
            let end = Date().addingTimeInterval(Double(best.timer.minutes) * 60)
            XCTAssertTrue(button("止める").waitForExistence(timeout: 20), "タイマーが動かない")
            settle()
            if !closed { picture("timer") }

            XCUIDevice.shared.press(.home)
            if closed {
                settle(2)
                app.terminate()
            }
            let notice = words("時間です", in: phone)
            let came = notice.waitForExistence(timeout: end.timeIntervalSinceNow + 40)
            if came { note("\(best.timer.minutes)分のタイマーの通知（\(how)）：時間から \(Int(Date().timeIntervalSince(end).rounded()))秒までに出た（見に行く間隔を含む）") }
            picture(closed ? "timer-notice-closed" : "timer-notice")
            XCTAssertTrue(came, "「時間です」の通知が出ない（\(best.timer.minutes)分、\(how)）")
            guard came else { return }
            notice.tap()
            let tapped = Date()
            // ふつうは4秒までに開くが、混んだ Mac では、30秒あまりかかったことがある。長く待って、かかった時間を残す。
            XCTAssertTrue(app.wait(for: .runningForeground, timeout: 60), "通知を押しても、アプリが開かない（\(how)）")
            XCTAssertTrue(words("時間です").waitForExistence(timeout: 30), "通知を押しても、その手順に戻らない（\(how)）")
            note("通知を押してから、その手順が見えるまで \(Int(Date().timeIntervalSince(tapped).rounded()))秒（\(how)）")
            settle(closed ? 4 : 1) // 起動したばかりだと、絵は文字より少しあとに出る。
            picture(closed ? "timer-opened-closed" : "timer-opened")
            tap(button("止める"), "止める")
        }
    }

    /// 買い物リストを、iPhone の共有の画面で送る。閉じたら、何も起きない。
    /// 共有の画面は、端末の別の部品が出すので、中身が出るまで待つ。開いて閉じたことは、scripts/ios-check.mjs が、アプリの記録で確かめる。
    @MainActor func test4Share() {
        guard enter() else { return }
        tap(tile("買い物リスト"), "買い物リスト")
        tap(button("LINE などで送る"), "LINE などで送る")
        let copy = app.descendants(matching: .any).matching(NSPredicate(format: "label IN %@", ["コピー", "Copy"])).firstMatch
        let seen = copy.waitForExistence(timeout: 30)
        note(seen ? "共有の画面に、［コピー］が見えた" : "共有の画面の中を、読み取れなかった（写真で見る）")
        settle(2)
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
        guard enter() else { return }
        XCUIDevice.shared.orientation = .landscapeLeft
        settle(2)
        picture("turned")
        let size = app.frame.size
        if UIDevice.current.userInterfaceIdiom == .pad {
            XCTAssertGreaterThan(size.width, size.height, "iPad なのに、横にならない")
            screens("turned")
        } else {
            XCTAssertLessThan(size.width, size.height, "iPhone なのに、横になった")
        }
        XCUIDevice.shared.orientation = .portrait
        settle()
    }

    /// 終わらせて、もう一度開く。家族と献立が残っている。scripts/ios-check.mjs は、画面の保存を消したあとに、これを走らせる（端末の控えから戻るはず）。
    @MainActor func test6Again() {
        app.launch()
        XCTAssertTrue(button("今週の献立").waitForExistence(timeout: 60), "家族と献立が残っていない")
        XCTAssertFalse(button("自分の家族で始める").exists, "はじめの画面に戻ってしまった")
        settle()
        picture("again")
    }

    /// 暗い画面。scripts/ios-check.mjs が、端末の設定を暗くしてから走らせる。
    @MainActor func test7Dark() {
        guard enter() else { return }
        let light = brightness()
        note("画面全体の明るさ \(Int(light * 100))%")
        XCTAssertLessThan(light, 0.4, "暗くならない")
        screens("dark")
    }
}
