// Mac アプリの画面の入口：Mac の機能を画面に渡して、いつもの画面（../prototype/src/ui）を出す。
import { setDevice } from '../../prototype/src/device';
import { pressBack } from '../../prototype/src/device/back';
import { createMirror } from '../../prototype/src/device/mirror';
import { mount } from '../../prototype/src/ui/mount';
import { STORED_KEYS } from '../../prototype/src/ui/storage';
import '../../prototype/src/ui/mac.css';
import { call, listen, openBridge } from './bridge';
import { createDevice, createNotices, mirrorStore, rememberPress, within } from './device';
import './fonts';
import { holdBar, setLook, tellComposing } from './window';

/** はじめの画面の書体を待つ長さ（過ぎたら、待たずに見せる）。 */
const FONT_WAIT_MS = 700;
/** 終わる前に、画面が裏に回るのを待つ長さ。 */
const HIDE_WAIT_MS = 600;

const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/** 画面が描けて、書体もそろったら、見せる（それまで、窓は地の色だけ。文字の形が、目の前で入れ替わらないように）。 */
async function show(): Promise<void> {
  // 窓が隠れているあいだは、描く合図（requestAnimationFrame）が来ない。
  await within(frame().then(frame), FONT_WAIT_MS).catch(() => undefined);
  await within(document.fonts.ready, FONT_WAIT_MS).catch(() => undefined);
  await call('ready');
}

/** 画面が裏に回るまで待つ（裏に回ると、画面は、ためている通知の予約を済ませる）。 */
function hidden(): Promise<void> {
  if (document.visibilityState === 'hidden') return Promise.resolve();
  return new Promise((resolve) => {
    document.addEventListener('visibilitychange', () => resolve(), { once: true });
  });
}

/** 上のメニューで選べる画面（読み込みの失敗などで、知らない名前が来ても動かない）。 */
const SCREENS = ['talk', 'week', 'shopping', 'household', 'osusume', 'fridge', 'world', 'passport'];

async function start(root: HTMLElement): Promise<void> {
  openBridge();
  rememberPress();
  holdBar();
  tellComposing();
  const mirror = createMirror(mirrorStore, localStorage, STORED_KEYS);
  const [version] = await Promise.all([call('version').catch(() => ''), mirror.restore()]);
  const notices = createNotices();
  setDevice(createDevice(version, mirror.write, notices));

  listen('go', (screen) => {
    // 初回設定の途中では、移らない（入れた物が消える）。
    if (typeof screen !== 'string' || !SCREENS.includes(screen) || location.hash === '#start') return;
    location.hash = screen;
  });
  listen('back', () => void pressBack());
  listen('look', setLook);
  listen('help', () => document.querySelector<HTMLElement>('.about-toggle')?.click());
  listen('quit', async () => {
    await within(hidden(), HIDE_WAIT_MS).catch(() => undefined);
    await Promise.all([mirror.flush(), notices.idle()]);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void mirror.flush();
  });

  mount(root);
  void show().catch(() => undefined);
}

const root = document.getElementById('root');
if (root) void start(root);
