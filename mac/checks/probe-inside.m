// 調べ物のための道具（checks/probe-inside.sh が使う。調べ終わったら消す）。
// アプリの中に入って、マウスの合図・合図を読み取る部品（NSGestureRecognizer）の様子・画面の要素に届いた合図を、/tmp/kimetoku-inside.txt に書き出す。
#import <AppKit/AppKit.h>
#import <WebKit/WebKit.h>
#import <objc/message.h>
#import <objc/runtime.h>

static FILE *out;

static void say(NSString *line) {
    static NSDateFormatter *clock;
    if (!clock) {
        clock = [NSDateFormatter new];
        clock.dateFormat = @"HH:mm:ss.SSS";
    }
    fprintf(out, "%s %s\n", [clock stringFromDate:NSDate.date].UTF8String, line.UTF8String);
    fflush(out);
}

static void walk(NSView *view, void (^each)(NSView *)) {
    if (!view) return;
    each(view);
    for (NSView *child in view.subviews.copy) walk(child, each);
}

static void everyView(void (^each)(NSView *)) {
    for (NSWindow *window in NSApp.windows.copy) walk(window.contentView.superview ?: window.contentView, each);
}

static WKWebView *page(void) {
    __block WKWebView *found = nil;
    everyView(^(NSView *view) {
        if (!found && [view isKindOfClass:WKWebView.class]) found = (WKWebView *)view;
    });
    return found;
}

// 合図を読み取る部品。busy だけなら、待っていない物（state が 0 でない・使わない）だけ。
static NSString *recognizers(BOOL busy) {
    NSMutableArray<NSString *> *parts = [NSMutableArray array];
    everyView(^(NSView *view) {
        for (NSGestureRecognizer *one in view.gestureRecognizers) {
            if (busy && one.state == NSGestureRecognizerStatePossible && one.enabled) continue;
            [parts addObject:[NSString stringWithFormat:@"%@>%@ %p state=%ld%@", view.className, one.className, (__bridge void *)one, (long)one.state, one.enabled ? @"" : @" off"]];
        }
    });
    return [parts componentsJoinedByString:@" | "];
}

static NSString *situation(void) {
    NSWindow *key = NSApp.keyWindow, *front = NSApp.mainWindow, *modal = NSApp.modalWindow;
    return [NSString stringWithFormat:@"active=%d key=%@#%ld main=%@#%ld modal=%@ focus=%@ buttons=%lu ｜ %@", NSApp.active, key.className, (long)key.windowNumber,
                                      front.className, (long)front.windowNumber, modal.className, key.firstResponder.class, (unsigned long)NSEvent.pressedMouseButtons, recognizers(YES)];
}

static NSString *const listen =
    @"(() => { if (window.__seen) return; window.__seen = [];"
     "for (const t of ['pointerdown', 'pointerup', 'pointercancel', 'mousedown', 'mouseup', 'click', 'dragstart', 'contextmenu'])"
     " addEventListener(t, (e) => window.__seen.push(t + '(' + Math.round(e.clientX) + ',' + Math.round(e.clientY) + ' ' + (e.target?.closest?.('button,a,input,textarea')?.textContent?.slice(0, 12) || e.target?.tagName) + ')'), true); })()";

// 画面の要素に届いた合図を、書き出す。
static void heard(void) {
    [page() evaluateJavaScript:@"[document.visibilityState, document.hasFocus(), document.readyState, ...(window.__seen ?? ['まだ']).splice(0)].join(' ')"
             completionHandler:^(id result, NSError *error) {
                 say([NSString stringWithFormat:@"  画面：%@", result ?: error.localizedDescription]);
             }];
}

static void features(void) {
    FILE *file = fopen("/tmp/kimetoku-features.txt", "w");
    if (!file) return;
    WKPreferences *now = page().configuration.preferences;
    SEL on = NSSelectorFromString(@"_isEnabledForFeature:");
    for (NSString *name in @[ @"_features", @"_internalDebugFeatures", @"_experimentalFeatures" ]) {
        SEL list = NSSelectorFromString(name);
        if (![WKPreferences respondsToSelector:list]) continue;
        fprintf(file, "== %s\n", name.UTF8String);
        for (NSObject *one in ((NSArray * (*)(id, SEL)) objc_msgSend)(WKPreferences.class, list)) {
            @try {
                BOOL set = [now respondsToSelector:on] ? ((BOOL(*)(id, SEL, id))objc_msgSend)(now, on, one) : NO;
                fprintf(file, "%s\t%s\tdefault=%s\tnow=%d\n", [[one valueForKey:@"key"] description].UTF8String, [[one valueForKey:@"name"] description].UTF8String,
                        [[one valueForKey:@"defaultValue"] description].UTF8String, set);
            } @catch (NSException *problem) {
                fprintf(file, "%s\n", problem.reason.UTF8String);
            }
        }
    }
    // WebKit の中の、合図を読み取る部品の名前と中身。
    for (NSString *image in @[ @"/System/Library/Frameworks/WebKit.framework/Versions/A/WebKit", @"/System/Library/Frameworks/AppKit.framework/Versions/C/AppKit" ]) {
        unsigned count = 0;
        const char **names = objc_copyClassNamesForImage(image.UTF8String, &count);
        fprintf(file, "== %s（%u）\n", image.lastPathComponent.UTF8String, count);
        for (unsigned i = 0; i < count; i++) {
            if (!strstr(names[i], "Gesture")) continue;
            Class one = objc_getClass(names[i]);
            fprintf(file, "%s : %s\n", names[i], one ? class_getName(class_getSuperclass(one)) : "-");
            if (![image hasSuffix:@"WebKit"] || !one) continue;
            unsigned n = 0;
            Ivar *kept = class_copyIvarList(one, &n);
            for (unsigned k = 0; k < n; k++) fprintf(file, "    %s\n", ivar_getName(kept[k]) ?: "-");
            free(kept);
            Method *methods = class_copyMethodList(one, &n);
            for (unsigned k = 0; k < n; k++) fprintf(file, "    -%s\n", sel_getName(method_getName(methods[k])));
            free(methods);
        }
        free((void *)names);
    }
    fclose(file);
}

static void begin(void) {
    say([NSString stringWithFormat:@"== 始まり pid %d", getpid()]);
    static NSString *before;
    [NSRunLoop.mainRunLoop addTimer:[NSTimer timerWithTimeInterval:0.1
                                                           repeats:YES
                                                             block:^(NSTimer *timer) {
                                                                 NSString *now = situation();
                                                                 if ([now isEqualToString:before]) return;
                                                                 before = now;
                                                                 say(now);
                                                             }]
                            forMode:NSRunLoopCommonModes];
    [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskLeftMouseDown | NSEventMaskLeftMouseUp | NSEventMaskLeftMouseDragged
                                          handler:^NSEvent *(NSEvent *event) {
                                              NSString *kind = event.type == NSEventTypeLeftMouseDown ? @"押す" : event.type == NSEventTypeLeftMouseUp ? @"離す" : @"引く";
                                              NSView *hit = [event.window.contentView.superview hitTest:event.locationInWindow];
                                              say([NSString stringWithFormat:@"%@ 窓 %@#%ld %@ 番号%ld 回%ld 圧%.1f → %@", kind, event.window.className, (long)event.windowNumber,
                                                                             NSStringFromPoint(event.locationInWindow), (long)event.eventNumber, (long)event.clickCount, event.pressure,
                                                                             hit.className]);
                                              if (event.type == NSEventTypeLeftMouseUp) {
                                                  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 600 * NSEC_PER_MSEC), dispatch_get_main_queue(), ^{
                                                      heard();
                                                  });
                                              }
                                              return event;
                                          }];
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 4 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
        [page() evaluateJavaScript:listen completionHandler:nil];
        say([NSString stringWithFormat:@"部品：%@", recognizers(NO)]);
        features();
    });
}

__attribute__((constructor)) static void inside(void) {
    out = fopen("/tmp/kimetoku-inside.txt", "a");
    if (!out) return;
    [NSNotificationCenter.defaultCenter addObserverForName:NSApplicationDidFinishLaunchingNotification
                                                    object:nil
                                                     queue:NSOperationQueue.mainQueue
                                                usingBlock:^(NSNotification *note) {
                                                    begin();
                                                }];
}
