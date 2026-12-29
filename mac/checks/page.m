// この Mac の WebKit でページを開き、そのページの measure() の答えを書き出す（lines.sh が使う）。
// 使い方：page URL
#import <AppKit/AppKit.h>
#import <WebKit/WebKit.h>

@interface Probe : NSObject <WKNavigationDelegate>
@end

@implementation Probe
- (void)webView:(WKWebView *)view didFinishNavigation:(WKNavigation *)navigation {
  [view callAsyncJavaScript:@"return await measure()" arguments:nil inFrame:nil inContentWorld:WKContentWorld.pageWorld
          completionHandler:^(id value, NSError *error) {
            printf("%s%s\n", error ? "NG  " : "", (error ? error.description : [value description]).UTF8String);
            exit(error ? 1 : 0);
          }];
}
@end

int main(int argc, const char *argv[]) {
  @autoreleasepool {
    [NSApplication sharedApplication];
    NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 1000, 700)
                                                   styleMask:NSWindowStyleMaskTitled
                                                     backing:NSBackingStoreBuffered
                                                       defer:NO];
    WKWebView *view = [[WKWebView alloc] initWithFrame:NSMakeRect(0, 0, 1000, 700)];
    Probe *probe = [Probe new];
    view.navigationDelegate = probe;
    window.contentView = view;
    // ほかの窓に隠れると、ページの時計がゆっくりになるので、いちばん上に出しておく。
    window.level = NSFloatingWindowLevel;
    [window orderFront:nil];
    [view loadRequest:[NSURLRequest requestWithURL:[NSURL URLWithString:@(argv[1])]]];
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 600 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
      printf("NG  時間切れ\n");
      exit(1);
    });
    [NSApp run];
    (void)probe;
  }
  return 0;
}
