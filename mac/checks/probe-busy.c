// 調べ物のための道具（checks/probe-late.sh が使う。調べ終わったら消す）。Mac を、しばらくのあいだ、わざと忙しくする。
// 使い方：busy 本数 秒
#include <pthread.h>
#include <pthread/qos.h>
#include <stdlib.h>
#include <unistd.h>

static void *spin(void *unused) {
    // 画面の係（通知の画面など）と同じ順番で、CPU を取り合う。
    pthread_set_qos_class_self_np(QOS_CLASS_USER_INTERACTIVE, 0);
    volatile unsigned long n = 0;
    while (1) n++;
    return unused;
}

int main(int argc, char **argv) {
    if (argc < 3) return 1;
    for (int i = atoi(argv[1]); i > 0; i--) {
        pthread_t thread;
        pthread_create(&thread, NULL, spin, NULL);
    }
    sleep((unsigned) atoi(argv[2]));
    return 0;
}
