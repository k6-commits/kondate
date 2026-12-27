package app.netlify.kimetoku;

import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;

/** 画面は1つだけ（中身は WebView で、mobile/dist を出す）。 */
public class MainActivity extends BridgeActivity {

    /** 狭いほうの幅がこれより小さい端末は、電話。電話では縦向きだけで使う（タブレットは、横でも使える）。 */
    private static final int TABLET_DP = 600;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(SettingsPlugin.class);
        registerPlugin(TimerAlarmPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        fit(getResources().getConfiguration());
    }

    /** 開いているあいだに、明るい・暗いが切り替わった、折りたたみの端末を開いたとき。 */
    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        fit(newConfig);
    }

    private void fit(Configuration config) {
        boolean phone = config.smallestScreenWidthDp < TABLET_DP;
        setRequestedOrientation(phone ? ActivityInfo.SCREEN_ORIENTATION_PORTRAIT : ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        // 画面が描けるまで・画面を引っぱったときに見える、うしろの色。
        int window = ContextCompat.getColor(this, R.color.window);
        getWindow().getDecorView().setBackgroundColor(window);
        if (getBridge() != null) getBridge().getWebView().setBackgroundColor(window);
    }
}
