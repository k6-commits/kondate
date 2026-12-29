// 調べ物のための道具（checks/probe.sh が使う。調べ終わったら消す）。
//   probe state [X Y]        手前のアプリ、窓の様子、その場所に重なっている窓
//   probe spy 秒             マウスのボタンの合図が、どのアプリのどの窓に届くか
//   probe pick 上 下         上のメニューを、マウスで開いて選ぶ
//   probe close main|other   窓の赤い丸を、マウスで押す（main はアプリの窓、other はそれ以外の窓）
import AppKit
import ApplicationServices

func fail(_ message: String) -> Never {
    FileHandle.standardError.write(Data("probe: \(message)\n".utf8))
    exit(1)
}

let args = Array(CommandLine.arguments.dropFirst())
let bundle = "app.netlify.kimetoku.mac"
guard let app = NSRunningApplication.runningApplications(withBundleIdentifier: bundle).first else { fail("動いていない") }
let mine = app.processIdentifier
let root = AXUIElementCreateApplication(mine)

func attribute(_ element: AXUIElement, _ name: String) -> AnyObject? {
    var value: CFTypeRef?
    return AXUIElementCopyAttributeValue(element, name as CFString, &value) == .success ? value : nil
}

func text(_ element: AXUIElement, _ name: String) -> String { attribute(element, name) as? String ?? "" }

func frame(_ element: AXUIElement) -> CGRect {
    var place = CGPoint.zero
    var size = CGSize.zero
    if let value = attribute(element, kAXPositionAttribute) { AXValueGetValue(value as! AXValue, .cgPoint, &place) }
    if let value = attribute(element, kAXSizeAttribute) { AXValueGetValue(value as! AXValue, .cgSize, &size) }
    return CGRect(origin: place, size: size)
}

func children(_ element: AXUIElement) -> [AXUIElement] { attribute(element, kAXChildrenAttribute) as? [AXUIElement] ?? [] }

func mouse(_ type: CGEventType, _ at: CGPoint) {
    let event = CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: at, mouseButton: .left)
    event?.setIntegerValueField(.mouseEventClickState, value: 1)
    event?.post(tap: .cghidEventTap)
    usleep(60_000)
}

func click(_ box: CGRect) {
    guard box.width > 0 else { fail("場所がわからない") }
    let at = CGPoint(x: box.midX, y: box.midY)
    mouse(.mouseMoved, at)
    mouse(.leftMouseDown, at)
    mouse(.leftMouseUp, at)
}

func says(_ element: AXUIElement) -> String {
    let flags = [kAXMainAttribute, kAXFocusedAttribute, kAXMinimizedAttribute].map { "\($0.dropFirst(2))=\((attribute(element, $0) as? Bool).map { "\($0)" } ?? "-")" }
    return "「\(text(element, kAXTitleAttribute))」 \(text(element, kAXRoleAttribute)) \(text(element, kAXSubroleAttribute)) \(frame(element)) \(flags.joined(separator: " "))"
}

switch args.first {
case "state":
    let front = NSWorkspace.shared.frontmostApplication
    print("手前のアプリ：\(front?.bundleIdentifier ?? "-")、きめとくは active=\(app.isActive) hidden=\(app.isHidden)")
    for name in [kAXFocusedWindowAttribute, kAXMainWindowAttribute, kAXFocusedUIElementAttribute] {
        print("\(name)：\(attribute(root, name).map { says($0 as! AXUIElement) } ?? "ない")")
    }
    for window in attribute(root, kAXWindowsAttribute) as? [AXUIElement] ?? [] { print("窓：\(says(window))") }
    let list = CGWindowListCopyWindowInfo([.optionAll], kCGNullWindowID) as? [[String: Any]] ?? []
    for window in list where window[kCGWindowOwnerPID as String] as? Int32 == mine {
        print("アプリの窓ぜんぶ：#\(window[kCGWindowNumber as String] ?? "") 層\(window[kCGWindowLayer as String] ?? "") 濃さ\(window[kCGWindowAlpha as String] ?? "") 見える\(window[kCGWindowIsOnscreen as String] ?? 0) \((window[kCGWindowBounds as String] as? [String: Any] ?? [:]).map { "\($0.key)=\($0.value)" }.sorted().joined(separator: " "))")
    }
    if args.count > 2, let x = Double(args[1]), let y = Double(args[2]) {
        let shown = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? []
        for window in shown {
            guard let bounds = window[kCGWindowBounds as String] as? NSDictionary, let box = CGRect(dictionaryRepresentation: bounds as CFDictionary), box.contains(CGPoint(x: x, y: y)) else { continue }
            print("(\(x), \(y)) に重なる窓：#\(window[kCGWindowNumber as String] ?? "") \(window[kCGWindowOwnerName as String] ?? "") 層\(window[kCGWindowLayer as String] ?? "") 濃さ\(window[kCGWindowAlpha as String] ?? "") \(box)")
        }
    }
case "spy":
    let kinds: [CGEventType] = [.leftMouseDown, .leftMouseUp]
    let mask = kinds.reduce(CGEventMask(0)) { $0 | (1 << $1.rawValue) }
    guard let tap = CGEvent.tapCreate(
        tap: .cgAnnotatedSessionEventTap, place: .tailAppendEventTap, options: .listenOnly, eventsOfInterest: mask,
        callback: { _, type, event, _ in
            let pid = event.getIntegerValueField(.eventTargetUnixProcessID)
            let under = event.getIntegerValueField(.mouseEventWindowUnderMousePointer)
            let handles = event.getIntegerValueField(.mouseEventWindowUnderMousePointerThatCanHandleThisEvent)
            let clock = DateFormatter()
            clock.dateFormat = "HH:mm:ss.SSS"
            print("\(clock.string(from: Date())) \(type == .leftMouseDown ? "押す" : "離す") \(event.location) → pid \(pid)（きめとくは \(mine)）窓 #\(under) / #\(handles)")
            fflush(stdout)
            return Unmanaged.passUnretained(event)
        }, userInfo: nil)
    else { fail("合図をのぞけない") }
    CFRunLoopAddSource(CFRunLoopGetCurrent(), CFMachPortCreateRunLoopSource(nil, tap, 0), .commonModes)
    CGEvent.tapEnable(tap: tap, enable: true)
    CFRunLoopRunInMode(.defaultMode, args.count > 1 ? Double(args[1]) ?? 10 : 10, false)
case "pick":
    guard args.count > 2, let bar = attribute(root, kAXMenuBarAttribute) else { fail("上のメニューがない") }
    guard let head = children(bar as! AXUIElement).first(where: { text($0, kAXTitleAttribute) == args[1] }) else { fail("「\(args[1])」がない") }
    click(frame(head))
    usleep(700_000)
    guard let menu = children(head).first, let item = children(menu).first(where: { text($0, kAXTitleAttribute) == args[2] }) else { fail("「\(args[2])」がない") }
    click(frame(item))
case "close":
    let windows = attribute(root, kAXWindowsAttribute) as? [AXUIElement] ?? []
    let wide: (AXUIElement) -> Bool = { frame($0).width >= 390 }
    guard let window = windows.first(where: { args.last == "main" ? wide($0) : !wide($0) }) else { fail("窓がない") }
    guard let button = attribute(window, kAXCloseButtonAttribute) else { fail("赤い丸がない") }
    click(frame(button as! AXUIElement))
default:
    fail("知らない頼み：\(args)")
}
