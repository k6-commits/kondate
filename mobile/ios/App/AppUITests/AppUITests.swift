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

    /// その名前の物（ボタンでない札なども）。
    @MainActor private func thing(_ name: String) -> XCUIElement {
        page.descendants(matching: .any).matching(named(name)).firstMatch
    }

    private func flat(_ name: String) -> String {
        name.filter { !$0.isWhitespace }
    }

    /// いま画面にあるつまみの、場所と、読み上げの値（同じ名前の、左右の［−］［＋］の囲みは、値がない）。
    @MainActor private func slider(_ name: String) -> (frame: CGRect, value: String)? {
        guard let whole = try? page.snapshot() else { return nil }
        var rest: [any XCUIElementSnapshot] = [whole]
        while let next = rest.popLast() {
            if flat(next.label) == name, let value = next.value as? String, value.contains(where: { $0.isNumber }) { return (next.frame, value) }
            rest += next.children
        }
        return nil
    }

    /// 画面の上を、指でなぞる。
    @MainActor private func drag(_ from: CGPoint, _ to: CGPoint) {
        let corner = app.coordinate(withNormalizedOffset: .zero)
        let origin = app.frame.origin
        let start = corner.withOffset(CGVector(dx: from.x - origin.x, dy: from.y - origin.y))
        let end = corner.withOffset(CGVector(dx: to.x - origin.x, dy: to.y - origin.y))
        start.press(forDuration: 0.05, thenDragTo: end, withVelocity: .slow, thenHoldForDuration: 0.1)
        settle(0.5)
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
            // 止めたことは、0.3秒ためてから端末に書く。次の確認は、アプリをいきなり終わらせて始まるので、書き終わるまで待つ。
            settle()
            XCTAssertFalse(words("時間です").exists, "［止める］を押しても、タイマーが止まらない（\(how)）")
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

    /// 体に合わせる：家族の丸から、目的・からだ・時間・アレルギーを選ぶ。つまみと、時計の帯は、指でなぞって動かす。
    @MainActor func test5Body() {
        guard enter() else { return }
        tap(tile("トーク"), "トーク")
        let me = page.buttons.matching(NSPredicate(format: "label CONTAINS %@", "体に合わせる")).firstMatch
        guard tap(me, "家族の丸", opens: thing("ダイエット")) else { return }
        guard tap(thing("ダイエット"), "ダイエット", opens: button("あてはまらない")) else { return }
        settle()
        picture("body-check")
        tap(button("あてはまらない"), "あてはまらない")
        settle()
        tap(button("つぎへ"), "つぎへ（からだ）")
        settle()

        guard var weight = slider("体重") else { return XCTFail("体重のつまみが、読み取れない") }
        // 小さい iPhone では、下のバーに隠れているので、指で送って出す。
        if weight.frame.maxY > button("つぎへ").frame.minY - 12 {
            drag(CGPoint(x: weight.frame.midX, y: page.frame.midY), CGPoint(x: weight.frame.midX, y: page.frame.midY - 150))
            settle()
            weight = slider("体重") ?? weight
        }
        // つまみ（37〜97kg）の丸（幅 28）を、いまの所から、まん中まで。
        func number(_ text: String) -> Double { Double(text.replacingOccurrences(of: "kg", with: "")) ?? 0 }
        let track = weight.frame.insetBy(dx: 14, dy: 0)
        drag(CGPoint(x: track.minX + track.width * CGFloat((number(weight.value) - 37) / 60), y: track.midY), CGPoint(x: track.midX, y: track.midY))
        let kg = slider("体重")?.value ?? "なし"
        note("体重のつまみ：\(weight.value) → \(kg)")
        XCTAssertTrue((64.0...70.0).contains(number(kg)), "体重のつまみが、指に付いてこない（\(weight.value) → \(kg)）")
        picture("body")

        tap(button("つぎへ"), "つぎへ（時間）")
        settle()
        tap(thing("12時間"), "12時間")
        settle()
        guard let start = slider("食べはじめ") else { return XCTFail("食べはじめのつまみが、読み取れない") }
        XCTAssertEqual(start.value, "7:00から19:00まで")
        // 時計は、読み上げに出ない（下のつまみが、同じことを伝える）。［12時間］とつまみのあいだの、四角の中にある（上に 18、下に 14 あく）。
        let top = thing("12時間").frame.maxY + 18
        let size = start.frame.minY - 14 - top
        let middle = CGPoint(x: start.frame.midX, y: top + size / 2)
        // 輪（半径 122、太さ 34）の下の端が、下の段（［つぎへ］の 11 上から）に隠れていない。小さい iPhone では、時計のほうが小さくなる。
        let ringEnd = middle.y + size * 139 / 300
        let footTop = button("つぎへ").frame.minY - 11
        note("時計の輪の下の端 \(Int(ringEnd))、下の段の上の端 \(Int(footTop))")
        XCTAssertLessThanOrEqual(ringEnd, footTop, "時計の輪が、下の段に隠れている")
        /// 帯の上の、その時刻の所（昼の12時が上。1時間は15度）。
        func spot(_ hour: Double) -> CGPoint {
            let turn = CGFloat((hour - 12) * Double.pi / 12)
            return CGPoint(x: middle.x + sin(turn) * size * 122 / 300, y: middle.y - cos(turn) * size * 122 / 300)
        }
        for (what, from, to, want) in [("帯", 13.0, 14.0, "8:00から20:00まで"), ("終わりの丸の外側", 20.4, 21.4, "9:00から21:00まで")] {
            drag(spot(from), spot(to))
            let now = slider("食べはじめ")?.value ?? "なし"
            note("時計（大きさ \(Int(size))）の\(what)をなぞる → \(now)")
            XCTAssertEqual(now, want, "時計の\(what)が、指に付いてこない")
        }
        picture("hours")

        tap(button("つぎへ"), "つぎへ（アレルギー）")
        settle()
        picture("allergy")
        let lunch = page.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "昼、")).firstMatch
        guard tap(button("決める"), "決める", opens: lunch) else { return }
        settle(5) // 「合わせました」の知らせが消えるまで。
        picture("person")
        tap(tile("トーク"), "トーク")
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
        tap(page.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "ママ、")).firstMatch, "家族の丸")
        settle()
        picture("dark-本人")
    }
}
