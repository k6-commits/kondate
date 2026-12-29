import type { CapacitorConfig } from '@capacitor/cli';
import { KeyboardResize } from '@capacitor/keyboard';
import pkg from './package.json' with { type: 'json' };

// スマホアプリの土台（Capacitor）の設定。画面は dist/（npm run build）を、アプリの中に入れて使う（サーバーからは読まない）。
const config: CapacitorConfig = {
  // ストアでのアプリの番号（Android の Application ID・iPhone の Bundle ID）。ストアに一度出したら、もう変えられない。
  appId: 'app.netlify.kimetoku',
  appName: 'きめとく',
  webDir: 'dist',
  android: {
    // 画面で使う CSS（:has()・@container）がそろうのは 105 から（vite.config.ts の target と同じ）。
    minWebViewVersion: 105,
    // キーボードの部品は、iPhone でだけ使う（下の Keyboard と src/main.ts）。Android のアプリには入れない：入れると、画面がまだ
    // 開いていないときにも、キーボードの出入りを知らせようとして、画面の中で失敗する（Android で画面を縮めるのは、SystemBars）。
    includePlugins: Object.keys(pkg.dependencies).filter((name) => name !== '@capacitor/keyboard'),
    // GitHub での確認（scripts/android-check.mjs）のときだけ、画面の中を外から見られるようにする。人に渡すアプリには付けない。
    ...(process.env.KIMETOKU_INSPECT === '1' ? { webContentsDebuggingEnabled: true } : {}),
  },
  server: {
    // 端末の WebView が古すぎるときに出すページ（public/）。
    errorPath: 'unsupported.html',
  },
  plugins: {
    // 画面を出せたら src/main.ts が消す。何かで消せなくても、この時間で消える。
    SplashScreen: { launchShowDuration: 4000 },
    // Android：画面を、上下のバーの下まで広げる（余白は CSS の env(safe-area-inset-*)）。
    SystemBars: { initialViewportFitValueHint: 'cover' },
    // iPhone：キーボードを出したら、画面をその分だけ縮める（Android は、いつもそう動く）。
    Keyboard: { resize: KeyboardResize.Native },
    // Android の通知の、白い小さな絵と、その色。
    LocalNotifications: { smallIcon: 'ic_notice', iconColor: '#B8511C' },
  },
};

export default config;
