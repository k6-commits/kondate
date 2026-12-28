// 動いている Mac のアプリを、人と同じように触る道具（読み上げの機能と、本物のマウス・キーボードの合図を使う）。checks/walk.sh が使う。
//   touch wait|gone 名前 [秒]     その名前の物が出る・消えるのを待つ（だめなら失敗で終わる）
//   touch press 名前              読み上げの機能で押す       touch click 名前 | X Y    マウスで押す
//   touch double X Y              2回続けて押す              touch drag X Y DX DY      つかんで動かす
//   touch type 文字               文字を打つ                 touch key cmd+v           キーを押す
//   touch menu 編集 ペースト      上のメニューを選ぶ         touch size 幅 高さ [X Y]   窓の大きさと場所を変える
//   touch window                  窓の場所と大きさ           touch list                画面にある物をぜんぶ書き出す
//   touch value 名前              欄の中身                    touch act 許可           名前か説明にその文字がある「動作」をする（通知の［許可］など）
// APP に bundle id を入れると、ほかのアプリ（通知の画面など）を触る。
import AppKit
import ApplicationServices

func fail(_ message: String, _ code: Int32 = 1) -> Never {
    FileHandle.standardError.write(Data("touch: \(message)\n".utf8))
    exit(code)
}

let args = Array(CommandLine.arguments.dropFirst())
let bundle = ProcessInfo.processInfo.environment["APP"] ?? "app.netlify.kimetoku.mac"
guard AXIsProcessTrusted() else { fail("読み上げの機能を使う許しがない", 3) }
guard let app = NSRunningApplication.runningApplications(withBundleIdentifier: bundle).first else { fail("\(bundle) が動いていない", 2) }
let root = AXUIElementCreateApplication(app.processIdentifier)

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
func items(in top: AXUIElement) -> [Item] {
    var found: [Item] = []
    func visit(_ element: AXUIElement, _ depth: Int) {
        let role = text(element, kAXRoleAttribute)
        let names = [kAXTitleAttribute, kAXDescriptionAttribute, kAXValueAttribute, kAXPlaceholderValueAttribute, kAXHelpAttribute]
            .map { text(element, $0) }.filter { !$0.isEmpty }
        found.append(Item(element: element, role: role, names: names, depth: depth))
        guard depth < 60, depth == 0 || role != kAXMenuBarRole, let children = attribute(element, kAXChildrenAttribute) as? [AXUIElement] else { return }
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

func mouse(_ type: CGEventType, _ at: CGPoint, clicks: Int64 = 1) {
    let event = CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: at, mouseButton: .left)
    event?.setIntegerValueField(.mouseEventClickState, value: clicks)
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
    if args.count > 2 {
        click(CGPoint(x: number(1), y: number(2)))
    } else {
        let place = frame(need(name).element)
        click(CGPoint(x: place.midX, y: place.midY))
    }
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
    for title in args.dropFirst() {
        guard let next = items(in: place).first(where: { $0.depth > 0 && $0.names.contains(title) }) else {
            fail("メニュー「\(title)」がない")
        }
        place = next.element
    }
    let result = AXUIElementPerformAction(place, kAXPressAction as CFString)
    if result != .success { fail("メニューを押せない（\(result.rawValue)）") }
case "size", "window":
    guard let window = (attribute(root, kAXWindowsAttribute) as? [AXUIElement])?.first else { fail("窓がない") }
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
case "value":
    print(text(need(name).element, kAXValueAttribute))
case "act":
    for item in items(in: root) {
        guard let action = actions(item.element).first(where: { $0.name.contains(name) || $0.about.contains(name) }) else { continue }
        let result = AXUIElementPerformAction(item.element, action.name as CFString)
        if result != .success { fail("「\(name)」の動作ができない（\(result.rawValue)）") }
        exit(0)
    }
    fail("「\(name)」の動作がない")
case "list":
    for item in items(in: root) {
        let kind = text(item.element, kAXSubroleAttribute)
        // 決まった動作（押す・送って見せるなど）のほかに、名前の付いた動作があれば、それも出す。
        let own = actions(item.element).filter { !$0.name.hasPrefix("AX") }.map(\.about)
        if item.names.isEmpty, own.isEmpty, !kind.hasSuffix("Button") { continue }
        let place = frame(item.element)
        let box = [place.minX, place.minY, place.width, place.height].map { String(Int($0)) }.joined(separator: " ")
        print(String(repeating: " ", count: item.depth) + item.role, kind, item.names, own, box)
    }
default:
    fail("知らない頼み：\(args)")
}
