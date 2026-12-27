package app.netlify.kimetoku;

import com.getcapacitor.JSArray;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** 画面から TimerAlarm を使う口（mobile/src/parts.ts で呼ぶ）。 */
@CapacitorPlugin(name = "TimerAlarm")
public class TimerAlarmPlugin extends Plugin {

    @PluginMethod
    public void set(PluginCall call) {
        JSArray given = call.getArray("times", new JSArray());
        long[] times = new long[given.length()];
        for (int i = 0; i < times.length; i++) times[i] = given.optLong(i);
        TimerAlarm.set(getContext(), times);
        call.resolve();
    }
}
