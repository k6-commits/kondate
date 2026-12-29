// 調べ物のための道具（checks/probe-inside.sh が使う。調べ終わったら消す）。
// アプリの中に入って、マウスの合図・合図を読み取る部品（NSGestureRecognizer）の様子・画面の要素に届いた合図を、/tmp/kimetoku-inside.txt に書き出す。
#import <AppKit/AppKit.h>
#import <WebKit/WebKit.h>
#import <notify.h>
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

static NSString *const earsOnPage =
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

// その物の中の値を、ぜんぶ書き出す（16進。名前だけがわかれば、どの印が立ったままかを見くらべられる）。
static void insideOf(id thing) {
    NSUInteger whole = class_getInstanceSize([thing class]);
    const unsigned char *start = (__bridge const void *)thing;
    for (Class kind = [thing class]; kind && kind != NSObject.class && kind != NSView.class && kind != NSGestureRecognizer.class; kind = class_getSuperclass(kind)) {
        unsigned count = 0;
        Ivar *kept = class_copyIvarList(kind, &count);
        for (unsigned i = 0; i < count; i++) {
            NSUInteger at = (NSUInteger)ivar_getOffset(kept[i]);
            NSUInteger end = i + 1 < count ? (NSUInteger)ivar_getOffset(kept[i + 1]) : whole;
            if (end <= at || end > whole) end = MIN(at + 8, whole);
            NSMutableString *value = [NSMutableString string];
            for (NSUInteger k = at; k < end && k < at + 24; k++) [value appendFormat:@"%02x", start[k]];
            say([NSString stringWithFormat:@"    %s %s = %@", class_getName(kind), ivar_getName(kept[i]) ?: "-", value]);
        }
        free(kept);
    }
}

static void deep(void) {
    say(@"== くわしく");
    say(situation());
    NSMutableSet<NSValue *> *seen = [NSMutableSet set];
    everyView(^(NSView *view) {
        for (NSGestureRecognizer *one in view.gestureRecognizers) {
            say([NSString stringWithFormat:@"  %@ > %@", view.className, one.description]);
            for (NSObject *owner in [NSArray arrayWithObjects:(id)one.delegate ?: NSNull.null, one.target ?: NSNull.null, nil]) {
                NSValue *mark = [NSValue valueWithNonretainedObject:owner];
                if (owner == NSNull.null || [seen containsObject:mark] || ![owner.className containsString:@"Gesture"]) continue;
                [seen addObject:mark];
                say([NSString stringWithFormat:@"  受け持ち %@ %p", owner.className, (__bridge void *)owner]);
                insideOf(owner);
            }
        }
    });
    heard();
}

// 押せなくなったときの手当て（notifyutil -p kimetoku.try.番号 で頼む）。
static void mend(int way) {
    NSWindow *window = page().window;
    say([NSString stringWithFormat:@"== 手当て %d", way]);
    switch (way) {
    case 1: // 合図を読み取る部品を、いったん使わないことにして、戻す
        everyView(^(NSView *view) {
            for (NSGestureRecognizer *one in view.gestureRecognizers) {
                if (!one.enabled) continue;
                one.enabled = NO;
                one.enabled = YES;
            }
        });
        break;
    case 2: // 文字を受け取る所を、外して戻す
        [window makeFirstResponder:nil];
        [window makeFirstResponder:page()];
        break;
    case 3: // 窓を、しまって出す
        [window orderOut:nil];
        [window makeKeyAndOrderFront:nil];
        break;
    case 4: { // 画面の部品を、窓から外して戻す
        NSView *whole = window.contentView;
        window.contentView = [NSView new];
        window.contentView = whole;
        break;
    }
    case 5: // 画面を読み直す
        [page() reload];
        break;
    }
    say(situation());
}

static void onNotice(const char *name, void (^act)(void)) {
    int token = 0;
    notify_register_dispatch(name, &token, dispatch_get_main_queue(), ^(int given) {
        act();
    });
}

static void begin(void) {
    onNotice("kimetoku.deep", ^{
        deep();
    });
    for (int way = 1; way <= 5; way++) {
        onNotice([NSString stringWithFormat:@"kimetoku.try.%d", way].UTF8String, ^{
            mend(way);
        });
    }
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
        [page() evaluateJavaScript:earsOnPage completionHandler:nil];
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
