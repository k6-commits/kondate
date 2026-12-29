// 調べ物のための道具（checks/probe-late.sh が使う。調べ終わったら消す）。
// アプリの中に入って、「この通知を画面に出してよいか」と Mac に聞かれたときの返事を、わざと遅らせる。聞かれた時刻などを /tmp/kimetoku-late.txt に書き出す。
#import <AppKit/AppKit.h>
#import <UserNotifications/UserNotifications.h>
#import <notify.h>
#import <objc/runtime.h>

typedef void (^Answer)(UNNotificationPresentationOptions);
typedef void (*Present)(id, SEL, UNUserNotificationCenter *, UNNotification *, Answer);
static Present original;
static FILE *out;

// /tmp/kimetoku-late の中身：遅らせるミリ秒・もう一度出すか（0 か 1）・2回目の返事も遅らせるか（0 か 1）
static void plan(int *late, int *again, int *both) {
    *late = *again = *both = 0;
    FILE *file = fopen("/tmp/kimetoku-late", "r");
    if (!file) return;
    if (fscanf(file, "%d %d %d", late, again, both) != 3) *late = 0;
    fclose(file);
}

static void present(id self, SEL name, UNUserNotificationCenter *center, UNNotification *note, Answer done) {
    NSDate *asked = NSDate.date;
    NSString *identifier = note.request.identifier;
    BOOL second = [identifier hasSuffix:@"-again"];
    int late, again, both;
    plan(&late, &again, &both);
    if (!second || both) usleep((useconds_t) late * 1000);
    original(self, name, center, note, done);
    fprintf(out, "%s late=%d again=%d both=%d main=%d active=%d asked=%.0fms answered=%.0fms\n", identifier.UTF8String, late, again, both, NSThread.isMainThread,
            NSApp.active, [asked timeIntervalSinceDate:note.date] * 1000, -note.date.timeIntervalSinceNow * 1000);
    fflush(out);
    if (!again || second) return;
    UNMutableNotificationContent *content = [note.request.content mutableCopy];
    content.sound = nil;
    UNNotificationRequest *request = [UNNotificationRequest requestWithIdentifier:[identifier stringByAppendingString:@"-again"] content:content trigger:nil];
    [center addNotificationRequest:request
             withCompletionHandler:^(NSError *error) {
                 [center removeDeliveredNotificationsWithIdentifiers:@[ identifier ]];
             }];
}

static void book(void) {
    static int number = 9000000;
    number += 1;
    UNMutableNotificationContent *content = [UNMutableNotificationContent new];
    content.title = @"時間です";
    content.body = [NSString stringWithFormat:@"調べ物 %d", number];
    content.sound = [UNNotificationSound soundNamed:@"timer.wav"];
    UNNotificationRequest *request = [UNNotificationRequest requestWithIdentifier:[NSString stringWithFormat:@"timer-%d", number]
                                                                          content:content
                                                                          trigger:[UNTimeIntervalNotificationTrigger triggerWithTimeInterval:2 repeats:NO]];
    [UNUserNotificationCenter.currentNotificationCenter addNotificationRequest:request withCompletionHandler:nil];
}

__attribute__((constructor)) static void begin(void) {
    if (![NSBundle.mainBundle.bundleIdentifier isEqualToString:@"app.netlify.kimetoku.mac"]) return;
    out = fopen("/tmp/kimetoku-late.txt", "a");
    if (!out) return;
    static int token;
    notify_register_dispatch("kimetoku.book", &token, dispatch_get_main_queue(), ^(int which) {
        book();
    });
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 3 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
        NSObject *delegate = (NSObject *) UNUserNotificationCenter.currentNotificationCenter.delegate;
        Method method = class_getInstanceMethod(delegate.class, @selector(userNotificationCenter:willPresentNotification:withCompletionHandler:));
        if (method) original = (Present) method_setImplementation(method, (IMP) present);
        fprintf(out, "%s %s\n", original ? "入った" : "入れない", delegate.className.UTF8String);
        fflush(out);
    });
}
