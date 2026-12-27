package app.netlify.kimetoku;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import java.util.Arrays;

/**
 * 料理のタイマーの通知を、時刻どおりに出すための、もう1つの目覚まし。
 *
 * 「アラームとリマインダー」の許しがないと（Android 14 からは、はじめは出ていない）、Android は通知の目覚ましを、待つ長さの4分の3まで
 * 遅らせてよいことにしている（長くて1時間）。20分のタイマーなら、15分遅れることがある。ただし、どれか1つの目覚ましが、待たせてよい
 * 限りまで来ると、時刻の来ているほかの目覚ましも、いっしょに出す。そこで、限りがちょうどタイマーの時刻になる目覚ましを、もう1つ
 * 頼んでおく。それより早く起こされたときは、残りの長さで頼み直す。
 * この決まりの違う端末では、効かないだけで、通知はいままでどおりに出る。
 */
public class TimerAlarm extends BroadcastReceiver {

    private static final String TIMES = "times";
    /** 待つ長さがこれより短い目覚ましは、遅れない。 */
    private static final long ON_TIME_MS = 10_000;
    /** 遅れは、長くてもこれまで。 */
    private static final long MOST_MS = 60 * 60_000;
    /** 起きたときに、タイマーの時刻が、もう来ているように。 */
    private static final long AFTER_MS = 800;

    /** times：動いているタイマーの終わる時刻（ミリ秒）。先の時刻がなければ、目覚ましをやめる。 */
    static void set(Context context, long[] times) {
        long now = System.currentTimeMillis();
        long[] next = Arrays.stream(times).filter((t) -> t > now).sorted().toArray();
        Intent intent = new Intent(context, TimerAlarm.class).putExtra(TIMES, next);
        PendingIntent pending = PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        alarms.cancel(pending);
        if (next.length == 0) return;
        long left = next[0] + AFTER_MS - now;
        // ここから4分の3まで遅らせると、ちょうど left になる長さ。
        long wait = left < ON_TIME_MS ? left : Math.max((left * 4) / 7, left - MOST_MS);
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, now + wait, pending);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        long[] times = intent.getLongArrayExtra(TIMES);
        if (times != null) set(context, times);
    }
}
