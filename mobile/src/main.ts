// スマホアプリの入口：端末の機能を画面に渡して、いつもの画面（../prototype/src/ui）を出す。
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Keyboard } from '@capacitor/keyboard';
import { SplashScreen } from '@capacitor/splash-screen';
import { setDevice } from '../../prototype/src/device';
import { pressBack } from '../../prototype/src/device/back';
import { followField } from '../../prototype/src/device/field';
import { createMirror } from '../../prototype/src/device/mirror';
import { mount } from '../../prototype/src/ui/mount';
import { STORED_KEYS } from '../../prototype/src/ui/storage';
import { createDevice, mirrorStore, within } from './device';
import './fonts';

/** はじめの画面の書体を待つ長さ（起動の絵を出したまま待つ。過ぎたら、待たずに出す）。 */
const FONT_WAIT_MS = 700;

const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/** 画面が描けて、書体もそろったら、起動の絵を消す（文字の形が、目の前で入れ替わらないように）。 */
async function showScreen(): Promise<void> {
  await frame();
  await frame();
  await within(document.fonts.ready, FONT_WAIT_MS).catch(() => undefined);
  await SplashScreen.hide();
}

async function start(root: HTMLElement): Promise<void> {
  const mirror = createMirror(mirrorStore, localStorage, STORED_KEYS);
  const [version] = await Promise.all([App.getInfo().then((info) => info.version, () => ''), mirror.restore()]);
  const ios = Capacitor.getPlatform() === 'ios';
  setDevice(createDevice(ios ? 'ios' : 'android', version, mirror.write));
  if (ios) {
    // キーボードの上に、閉じるボタンを出す（部品は、消してしまう。数字のキーボードには、ほかに閉じるキーがない）。
    void Keyboard.setAccessoryBarVisible({ isVisible: true }).catch(() => undefined);
    // キーボードを出したとき、押した欄がそのうしろに隠れないようにする（Android は、WebView が自分でそうする）。
    followField();
  }

  // 裏に回るとき：ためている控えを、すぐに書く（このあと、いつ終わらされるか分からない）。
  void App.addListener('pause', () => void mirror.flush());
  // Android の［戻る］：開いている物を閉じる。何も開いていなければ、アプリを下げる（終わらせない）。
  void App.addListener('backButton', () => {
    if (!pressBack()) void App.minimizeApp();
  });

  mount(root);
  void showScreen().catch(() => undefined);
}

const root = document.getElementById('root');
if (root) void start(root);
