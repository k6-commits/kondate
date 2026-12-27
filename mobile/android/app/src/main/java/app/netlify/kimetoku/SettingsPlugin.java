package app.netlify.kimetoku;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** スマホの設定の、このアプリの画面を開く（画面からは mobile/src/settings.ts で呼ぶ）。 */
@CapacitorPlugin(name = "AppSettings")
public class SettingsPlugin extends Plugin {

    /** 通知の画面。端末にそれがなければ、このアプリの設定の画面。 */
    @PluginMethod
    public void openNotifications(PluginCall call) {
        String app = getContext().getPackageName();
        Intent notifications = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, app);
        Intent details = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", app, null));
        if (open(notifications) || open(details)) {
            call.resolve();
        } else {
            call.reject("No settings screen");
        }
    }

    private boolean open(Intent intent) {
        try {
            getActivity().startActivity(intent);
            return true;
        } catch (ActivityNotFoundException e) {
            return false;
        }
    }
}
