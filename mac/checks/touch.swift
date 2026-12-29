// 動いている Mac のアプリを、人と同じように触る道具（読み上げの機能と、本物のマウス・キーボードの合図を使う）。checks/walk.sh が使う。
//   touch wait|gone 名前 [秒]     その名前の物が出る・消えるのを待つ（だめなら失敗で終わる）
//   touch press 名前              読み上げの機能で押す       touch click 名前 | X Y    マウスで押す
//   touch double X Y              2回続けて押す              touch drag X Y DX DY      つかんで動かす
//   touch tap 名前                トラックパッドに軽く触れたように押す（押す合図と離す合図が、ほとんど同時に来る）
//   touch input ja|us             文字の入力を、日本語（ひらがな）か、英字のキーボードにする
//   touch hover 名前              マウスを重ねる
//   touch type 文字               文字を打つ                 touch key cmd+v           キーを押す
//   touch menu 編集 ペースト      上のメニューを選ぶ         touch size 幅 高さ [X Y]   窓の大きさと場所を変える
//   touch window                  窓の場所と大きさ           touch list                画面にある物をぜんぶ書き出す
//   touch value 名前              欄の中身                    touch act 許可           その名前の付いた「動作」をする（通知の［許可］など）
//   touch lights                  窓の丸（閉じる・しまう・広げる）が、帯の高さの真ん中にあるか
//   touch drawn 写真.png          その写真に、窓の中身が描けているか（色の数で見る）
//   touch aside                   この Mac が自分で出している問い（GitHub の Mac では、ローカルネットワークの許可）を、答えずに、画面の隅へよける
// APP に bundle id を入れると、ほかのアプリ（通知の画面など）を触る。
import AppKit
import ApplicationServices
import Carbon
import ImageIO

func fail(_ message: String, _ code: Int32 = 1) -> Never {
    FileHandle.standardError.write(Data("touch: \(message)\n".utf8))
    exit(code)
}

let args = Array(CommandLine.arguments.dropFirst())
let bundle = ProcessInfo.processInfo.environment["APP"] ?? "app.netlify.kimetoku.mac"
guard AXIsProcessTrusted() else { fail("読み上げの機能を使う許しがない", 3) }
guard let app = NSRunningApplication.runningApplications(withBundleIdentifier: bundle).first else { fail("\(bundle) が動いていない", 2) }
let mine = app.processIdentifier
let root = AXUIElementCreateApplication(mine)

func attribute(_ element: AXUIElement, _ name: String) -> AnyObject? {
    var value: CFTypeRef?
    return AXUIElementCopyAttributeValue(element, name as CFString, &value) == .success ? value : nil
}

func text(_ element: AXUIElement, _ name: String) -> String {
    attribute(element, name) as? String ?? ""
}

func frame(_ element: AXUIElement) -> CGRect {
    var place = CGPoint.zero
    var size = CGSize.zero
    if let value = attribute(element, kAXPositionAttribute) { AXValueGetValue(value as! AXValue, .cgPoint, &place) }
    if let value = attribute(element, kAXSizeAttribute) { AXValueGetValue(value as! AXValue, .cgSize, &size) }
    return CGRect(origin: place, size: size)
}

struct Item {
    let element: AXUIElement
    let role: String
    let names: [String]
    let depth: Int
}

/// 画面にある物を、上から順に集める（上のメニューの中身は、メニューから集めるときだけ）。
func items(in top: AXUIElement, deepest: Int = 60) -> [Item] {
    var found: [Item] = []
    func visit(_ element: AXUIElement, _ depth: Int) {
        let role = text(element, kAXRoleAttribute)
        let names = [kAXTitleAttribute, kAXDescriptionAttribute, kAXValueAttribute, kAXPlaceholderValueAttribute, kAXHelpAttribute]
            .map { text(element, $0) }.filter { !$0.isEmpty }
        found.append(Item(element: element, role: role, names: names, depth: depth))
        guard depth < deepest, depth == 0 || role != kAXMenuBarRole, let children = attribute(element, kAXChildrenAttribute) as? [AXUIElement] else { return }
        for child in children { visit(child, depth + 1) }
    }
    visit(top, 0)
    return found
}

/// その物にできる動作の、名前と説明。
func actions(_ element: AXUIElement) -> [(name: String, about: String)] {
    var names: CFArray?
    guard AXUIElementCopyActionNames(element, &names) == .success, let list = names as? [String] else { return [] }
    return list.map { name in
        var about: CFString?
        AXUIElementCopyActionDescription(element, name as CFString, &about)
        return (name, about as String? ?? "")
    }
}

/// 動作の、見える名前（通知の動作の名前は「Name:許可」で始まる、何行かの文字）。
func label(_ action: (name: String, about: String)) -> String {
    let first = action.name.split(separator: "\n").first.map(String.init) ?? ""
    return first.hasPrefix("Name:") ? String(first.dropFirst(5)) : action.about
}

func flat(_ name: String) -> String {
    name.filter { !$0.isWhitespace && $0 != "\u{200b}" }
}

/// 名前がちょうど同じ物を先に、なければ、名前を含む物。ボタンを先にする。
func find(_ name: String) -> Item? {
    let wanted = flat(name)
    let all = items(in: root).filter { $0.role != kAXApplicationRole && $0.role != kAXWindowRole }
    let same = all.filter { $0.names.contains { flat($0) == wanted } }
    let near = same.isEmpty ? all.filter { $0.names.contains { flat($0).contains(wanted) } } : same
    return near.first { $0.role == kAXButtonRole } ?? near.last
}

func wait(_ name: String, _ seconds: Double, there: Bool = true) -> Item? {
    let end = Date().addingTimeInterval(seconds)
    while true {
        let item = find(name)
        if (item != nil) == there { return item ?? Item(element: root, role: "", names: [], depth: 0) }
        if Date() > end { return nil }
        usleep(250_000)
    }
}

func need(_ name: String) -> Item {
    guard let item = wait(name, 15) else { fail("「\(name)」がない") }
    return item
}

func windows(of owner: AXUIElement) -> [AXUIElement] {
    attribute(owner, kAXWindowsAttribute) as? [AXUIElement] ?? []
}

/// アプリの窓（いちばん大きい物）。日本語を打っているあいだは、候補の小さい窓も、アプリの窓に数えられる。
func mainWindow() -> AXUIElement {
    func area(_ window: AXUIElement) -> CGFloat { frame(window).width * frame(window).height }
    guard let window = windows(of: root).max(by: { area($0) < area($1) }) else { fail("窓がない") }
    return window
}

/// この Mac が自分で出している問いを、画面の右下の隅へよける。よけた窓があれば true。
func aside() -> Bool {
    var moved = false
    let screen = CGDisplayBounds(CGMainDisplayID())
    for asker in NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.UserNotificationCenter") {
        let element = AXUIElementCreateApplication(asker.processIdentifier)
        for window in windows(of: element) {
            let before = frame(window)
            if before.width == 0 || before.minX > screen.maxX - 60 { continue }
            var corner = CGPoint(x: screen.maxX - 30, y: screen.maxY - 30)
            AXUIElementSetAttributeValue(window, kAXPositionAttribute as CFString, AXValueCreate(.cgPoint, &corner)!)
            usleep(300_000)
            // 動かせない窓なら、しまう。
            if frame(window).minX < screen.maxX - 60 { AXUIElementSetAttributeValue(element, kAXHiddenAttribute as CFString, kCFBooleanTrue) }
            print("この Mac の問いをよけた：\(before) → \(frame(window))")
            moved = true
        }
    }
    return moved
}

/// その場所のいちばん手前にある窓の、アプリ。
func front(_ at: CGPoint) -> NSRunningApplication? {
    var hit: AXUIElement?
    guard AXUIElementCopyElementAtPosition(AXUIElementCreateSystemWide(), Float(at.x), Float(at.y), &hit) == .success else { return nil }
    for _ in 0..<80 {
        guard let element = hit else { return nil }
        if text(element, kAXRoleAttribute) == kAXApplicationRole {
            var pid: pid_t = 0
            return AXUIElementGetPid(element, &pid) == .success ? NSRunningApplication(processIdentifier: pid) : nil
        }
        hit = attribute(element, kAXParentAttribute).map { $0 as! AXUIElement }
    }
    return nil
}

/// 押す場所：見えていなければ、見える所まで送ってもらう。ほかのアプリの窓がかぶさっていれば、押さずに失敗で終わる。
func spot(_ name: String) -> CGPoint {
    let item = need(name)
    AXUIElementPerformAction(item.element, "AXScrollToVisible" as CFString)
    usleep(300_000)
    var place = frame(item.element)
    for _ in 0..<20 {
        usleep(100_000)
        let now = frame(item.element)
        if now == place { break }
        place = now
    }
    let at = CGPoint(x: place.midX, y: place.midY)
    let window = frame(mainWindow())
    guard window.contains(at) else { fail("「\(name)」が、窓の外にある（\(place)、窓は \(window)）") }
    for again in [true, false] {
        guard let other = front(at), other.processIdentifier != mine else { break }
        if again, aside() { continue }
        fail("「\(name)」の上に、ほかの窓がある（\(other.bundleIdentifier ?? other.localizedName ?? "?")）")
    }
    return at
}

/// 調べ物：本物のマウスの合図のように、押すたびに違う番号を付ける（NUMBERED）、合図の出どころを付ける（HID）。
let pressNumber: Int64 = ProcessInfo.processInfo.environment["NUMBERED"] == nil ? 0 : Int64(Date().timeIntervalSince1970 * 20) % 30000 + 1
let pressSource: CGEventSource? = ProcessInfo.processInfo.environment["HID"] == nil ? nil : CGEventSource(stateID: .hidSystemState)
func mouse(_ type: CGEventType, _ at: CGPoint, clicks: Int64 = 1) {
    let event = CGEvent(mouseEventSource: pressSource, mouseType: type, mouseCursorPosition: at, mouseButton: .left)
    event?.setIntegerValueField(.mouseEventClickState, value: clicks)
    if pressNumber > 0 { event?.setIntegerValueField(.mouseEventNumber, value: pressNumber) }
    event?.post(tap: .cghidEventTap)
    usleep(60_000)
}

func click(_ at: CGPoint, times: Int64 = 1) {
    mouse(.mouseMoved, at)
    for n in 1...times {
        mouse(.leftMouseDown, at, clicks: n)
        mouse(.leftMouseUp, at, clicks: n)
    }
}

/// 文字の入力の種類を選ぶ。選べたら、いまの種類の名前を出す。
func input(_ kind: String) {
    func value(_ source: TISInputSource, _ key: CFString) -> String {
        guard let raw = TISGetInputSourceProperty(source, key) else { return "" }
        return Unmanaged<CFString>.fromOpaque(raw).takeUnretainedValue() as String
    }
    let all = (TISCreateInputSourceList(nil, true).takeRetainedValue() as NSArray) as? [TISInputSource] ?? []
    let wanted = kind == "ja" ? "com.apple.inputmethod.Kotoeri.RomajiTyping" : "com.apple.keylayout.US"
    let mine = all.filter { value($0, kTISPropertyInputSourceID).hasPrefix(wanted) }
    // 日本語の入力は、大もとと、その中の種類（ひらがな・英字など）に分かれている。大もとから順に、使えるようにする。
    for source in mine.sorted(by: { value($0, kTISPropertyInputSourceID).count < value($1, kTISPropertyInputSourceID).count }) { TISEnableInputSource(source) }
    let last = kind == "ja" ? "com.apple.inputmethod.Japanese" : ""
    guard let chosen = mine.first(where: { value($0, kTISPropertyInputModeID) == last }) ?? mine.first else {
        fail("入力の種類「\(wanted)」がない（あるのは \(all.map { value($0, kTISPropertyInputSourceID) })）")
    }
    let result = TISSelectInputSource(chosen)
    usleep(500_000)
    let now = TISCopyCurrentKeyboardInputSource().takeRetainedValue()
    print(result, value(now, kTISPropertyInputSourceID), value(now, kTISPropertyInputModeID))
    if value(now, kTISPropertyInputSourceID) != value(chosen, kTISPropertyInputSourceID) { fail("選べない") }
}

let keys: [String: CGKeyCode] = [
    "a": 0, "s": 1, "h": 4, "z": 6, "x": 7, "c": 8, "v": 9, "q": 12, "w": 13, "y": 16, "1": 18, "2": 19, "3": 20, "4": 21, "+": 24, "-": 27, "0": 29,
    "[": 33, "return": 36, "comma": 43, "m": 46, "tab": 48, "space": 49, "delete": 51, "escape": 53, "f": 3, "left": 123, "right": 124,
    "i": 34, "u": 32, "o": 31, "n": 45, "k": 40, "r": 15, "e": 14, "t": 17,
]

func press(_ spec: String) {
    let parts = spec == "cmd++" ? ["cmd", "+"] : spec.split(separator: "+").map(String.init)
    guard let code = keys[parts.last ?? ""] else { fail("知らないキー：\(spec)") }
    var flags: CGEventFlags = []
    for part in parts.dropLast() {
        switch part {
        case "cmd": flags.insert(.maskCommand)
        case "shift": flags.insert(.maskShift)
        case "ctrl": flags.insert(.maskControl)
        case "opt": flags.insert(.maskAlternate)
        default: fail("知らないキー：\(spec)")
        }
    }
    if spec == "cmd++" { flags.insert(.maskShift) }
    for down in [true, false] {
        let event = CGEvent(keyboardEventSource: nil, virtualKey: code, keyDown: down)
        event?.flags = flags
        event?.post(tap: .cghidEventTap)
        usleep(30_000)
    }
}

func number(_ index: Int) -> CGFloat {
    guard args.count > index, let value = Double(args[index]) else { fail("数字が足りない") }
    return value
}

let name = args.count > 1 ? args[1] : ""
switch args.first {
case "wait", "gone":
    let there = args[0] == "wait"
    guard let item = wait(name, args.count > 2 ? Double(args[2]) ?? 15 : 15, there: there) else { fail("「\(name)」が\(there ? "出ない" : "消えない")") }
    if there { print(item.role, frame(item.element)) }
case "press":
    let item = need(name)
    let result = AXUIElementPerformAction(item.element, kAXPressAction as CFString)
    if result != .success { fail("「\(name)」を押せない（\(item.role)、\(result.rawValue)）") }
case "click":
    click(args.count > 2 ? CGPoint(x: number(1), y: number(2)) : spot(name))
case "tap":
    let at = spot(name)
    mouse(.mouseMoved, at)
    for type in [CGEventType.leftMouseDown, .leftMouseUp] {
        let event = CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: at, mouseButton: .left)
        event?.setIntegerValueField(.mouseEventClickState, value: 1)
        event?.post(tap: .cghidEventTap)
    }
    usleep(60_000)
case "input":
    input(name)
case "hover":
    let place = frame(need(name).element)
    for x in [place.midX - 40, place.midX - 20, place.midX] { mouse(.mouseMoved, CGPoint(x: x, y: place.midY)) }
case "double":
    click(CGPoint(x: number(1), y: number(2)), times: 2)
case "drag":
    let from = CGPoint(x: number(1), y: number(2))
    mouse(.mouseMoved, from)
    mouse(.leftMouseDown, from)
    usleep(200_000)
    for step in 1...20 {
        mouse(.leftMouseDragged, CGPoint(x: from.x + number(3) * CGFloat(step) / 20, y: from.y + number(4) * CGFloat(step) / 20))
    }
    usleep(300_000)
    mouse(.leftMouseUp, CGPoint(x: from.x + number(3), y: from.y + number(4)))
case "type":
    for letter in name {
        let units = Array(String(letter).utf16)
        for down in [true, false] {
            let event = CGEvent(keyboardEventSource: nil, virtualKey: 0, keyDown: down)
            event?.keyboardSetUnicodeString(stringLength: units.count, unicodeString: units)
            event?.post(tap: .cghidEventTap)
            usleep(15_000)
        }
    }
case "key":
    press(name)
case "menu":
    guard let bar = attribute(root, kAXMenuBarAttribute) else { fail("上のメニューがない") }
    var place = bar as! AXUIElement
    for (level, title) in args.dropFirst().enumerated() {
        // 奥まで探すと、りんごのメニューの［最近使った項目］にある「きめとく」などを選んでしまうので、すぐ下に並ぶ物だけを見る。
        guard let next = items(in: place, deepest: level == 0 ? 1 : 2).first(where: { $0.depth > 0 && $0.names.contains(title) }) else {
            fail("メニュー「\(title)」がない")
        }
        place = next.element
    }
    let result = AXUIElementPerformAction(place, kAXPressAction as CFString)
    if result != .success { fail("メニューを押せない（\(result.rawValue)）") }
case "size", "window":
    let window = mainWindow()
    if args[0] == "size" {
        if args.count > 4 {
            var place = CGPoint(x: number(3), y: number(4))
            AXUIElementSetAttributeValue(window, kAXPositionAttribute as CFString, AXValueCreate(.cgPoint, &place)!)
        }
        var size = CGSize(width: number(1), height: number(2))
        AXUIElementSetAttributeValue(window, kAXSizeAttribute as CFString, AXValueCreate(.cgSize, &size)!)
        usleep(300_000)
    }
    let now = frame(window)
    print(Int(now.minX), Int(now.minY), Int(now.width), Int(now.height))
case "lights":
    let window = mainWindow()
    let box = frame(window)
    let places = [kAXCloseButtonAttribute, kAXMinimizeButtonAttribute, kAXZoomButtonAttribute].compactMap { attribute(window, $0) }
        .map { frame($0 as! AXUIElement).offsetBy(dx: -box.minX, dy: -box.minY) }
    let said = places.map { "\(Int($0.minX.rounded()))〜\(Int($0.maxX.rounded())), \(Int($0.midY.rounded()))" }.joined(separator: " / ")
    // 帯の高さは 52（app/MainWindow.swift の bar）。右端は、画面のほうであけてある幅（mac.css の --lights）に収まっているか。
    guard places.count == 3, places.allSatisfy({ abs($0.midY - 26) <= 1.5 && $0.maxX < 86 }) else { fail("丸の場所が違う：\(said)") }
    print(said)
case "drawn":
    guard let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: name) as CFURL, nil),
        let photo = CGImageSourceCreateImageAtIndex(source, 0, nil)
    else { fail("写真が読めない：\(name)") }
    let scale = CGFloat(photo.width) / CGDisplayBounds(CGMainDisplayID()).width
    let box = frame(mainWindow())
    // 帯より下だけを見る。
    let area = CGRect(x: box.minX * scale, y: (box.minY + 60) * scale, width: box.width * scale, height: (box.height - 60) * scale)
    guard let part = photo.cropping(to: area.integral) else { fail("写真に窓が写っていない") }
    let bitmap = NSBitmapImageRep(cgImage: part)
    var colours = Set<Int>()
    for y in stride(from: 0, to: bitmap.pixelsHigh, by: 4) {
        for x in stride(from: 0, to: bitmap.pixelsWide, by: 4) {
            guard let c = bitmap.colorAt(x: x, y: y)?.usingColorSpace(.sRGB) else { continue }
            let parts = [c.redComponent, c.greenComponent, c.blueComponent].map { Int($0 * 15) }
            colours.insert(parts[0] * 256 + parts[1] * 16 + parts[2])
        }
    }
    // 何も描けていないと、地の色と、上にかぶさった物の色だけで、60 くらいまで。絵のある画面は、200 をこえる。
    if colours.count < 120 { fail("窓の中身が描けていない（色の数は \(colours.count)）") }
    print("色の数は \(colours.count)")
case "aside":
    if !aside() { print("よける物はない") }
case "value":
    print(text(need(name).element, kAXValueAttribute))
case "act":
    // ボタンになっていれば、押す。
    var seen: [String] = []
    for item in items(in: root) {
        let own = actions(item.element)
        seen += own.map(label)
        let button = item.role == kAXButtonRole && item.names.contains(name)
        guard let action = own.first(where: { label($0) == name || button && $0.name == kAXPressAction }) else { continue }
        let result = AXUIElementPerformAction(item.element, action.name as CFString)
        if result != .success { fail("「\(name)」の動作ができない（\(result.rawValue)）") }
        exit(0)
    }
    fail("「\(name)」の動作がない（あるのは \(Set(seen).sorted())）")
case "list":
    for item in items(in: root) {
        let kind = text(item.element, kAXSubroleAttribute)
        // 決まった動作（押す・送って見せるなど）のほかに、名前の付いた動作があれば、それも出す。
        let own = actions(item.element).filter { !$0.name.hasPrefix("AX") }.map(label)
        if item.names.isEmpty, own.isEmpty, !kind.hasSuffix("Button") { continue }
        let place = frame(item.element)
        let box = [place.minX, place.minY, place.width, place.height].map { String(Int($0)) }.joined(separator: " ")
        print(String(repeating: " ", count: item.depth) + item.role, kind, item.names, own, box)
    }
default:
    fail("知らない頼み：\(args)")
}
