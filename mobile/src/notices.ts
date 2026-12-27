// 端末の通知（予約・取り消し・押したとき）。いつ・どんな文で出すかは、画面のほう（../prototype/src/ui/notices.ts）が決める。
import type { Channel, LocalNotificationSchema } from '@capacitor/local-notifications';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { DeviceNotice, DeviceNotices, NoticeKind, NoticePermission } from '../../prototype/src/device';
import { noticeKind, readNoticeTarget } from '../../prototype/src/device';
import { AppSettings, TimerAlarm } from './parts';

/**
 * Android の「通知の種類」。スマホの設定に、この名前で並び、種類ごとに音などを変えられる。
 * 一度作った種類の音・強さは、アプリからは変えられない（変えるときは、id も新しくする）。
 */
export const CHANNELS: readonly Channel[] = [
  { id: 'daily', name: '今日の夕食・買い物の日', description: '夕食を作る日の夕方と、買い物の日の朝の知らせ', importance: 3, visibility: 0 },
  {
    id: 'timer',
    name: '料理のタイマー',
    description: 'ほかのアプリを開いているあいだに、［はかる］の時間が終わったとき',
    importance: 4,
    visibility: 1,
    sound: 'timer.wav',
    vibration: true,
  },
];

/** iPhone の音の名前（Android は、上の「通知の種類」の音が鳴る）。daily の 'default' は、iPhone のいつもの音。 */
const SOUND: Record<NoticeKind, string> = { daily: 'default', timer: 'timer.wav' };

/** これより先の物だけを頼む（過ぎた時刻で頼むと、その場ですぐに出てしまう）。 */
const MARGIN_MS = 500;

/** 許しを聞いても端末が答えないときに、聞き直すまでの長さと、聞く回数。 */
const ASK_AGAIN_MS = 5000;
const ASK_TIMES = 12;

/** 通知の許し。起動したばかりの端末は、しばらく答えないことがある（iPad のシミュレーターで見た）ので、答えが来るまで聞き直す。 */
function permission(): Promise<NoticePermission> {
  return new Promise((answer, fail) => {
    let again: ReturnType<typeof setTimeout> | undefined;
    const ask = (times: number) => {
      LocalNotifications.checkPermissions()
        .then(({ display }) => answer(readPermission(display)), fail)
        .finally(() => clearTimeout(again));
      if (times > 1) again = setTimeout(ask, ASK_AGAIN_MS, times - 1);
    };
    ask(ASK_TIMES);
  });
}

function readPermission(state: string): NoticePermission {
  if (state === 'granted' || state === 'denied') return state;
  // まだ聞いていない・一度断ったあとで、もう一度聞ける。
  return 'prompt';
}

/** もう一方の端末にない機能・一時の失敗で、画面を止めない。 */
const quietly = (work: Promise<unknown>): Promise<void> => work.then(() => undefined, () => undefined);

export function createNotices(platform: 'android' | 'ios'): DeviceNotices {
  const android = platform === 'android';

  // 頼みごとは1つずつ順に（あとから頼んだ予約を、前の取り消しが消さないように）。
  let last: Promise<void> = android ? quietly(Promise.all(CHANNELS.map((c) => LocalNotifications.createChannel(c)))) : Promise.resolve();
  const inTurn = (work: () => Promise<void>): Promise<void> => {
    const done = last.then(work);
    last = quietly(done);
    return done;
  };

  const exact = async (): Promise<boolean> => {
    if (!android) return true;
    return (await LocalNotifications.checkExactNotificationSetting()).exact_alarm === 'granted';
  };

  const schema = (n: DeviceNotice, onTime: boolean): LocalNotificationSchema => ({
    id: n.id,
    title: n.title,
    body: n.body,
    // 長い文（献立と解凍の知らせ）は、通知を広げると全部読める。
    largeBody: n.body,
    // 画面を消しているあいだも、待たせずに出す。
    schedule: { at: new Date(n.at), allowWhileIdle: true },
    channelId: n.kind,
    sound: SOUND[n.kind],
    // true にすると、許しがないとき、押してもいないのにスマホの設定の画面が開く。許しがあるときだけにする。
    isExactNotification: onTime,
    extra: n.target,
  });

  return {
    permission,
    async ask() {
      return readPermission((await LocalNotifications.requestPermissions()).display);
    },
    replace: (kind, list) =>
      inTurn(async () => {
        // まだ出ていない予約だけ（もう出ている通知は、そのままにする）。
        const booked = (await LocalNotifications.getAll({ state: 'SCHEDULED' })).notifications.filter((n) => noticeKind(n.id) === kind);
        const wanted = new Set(list.map((n) => n.id));
        const gone = booked.filter((n) => !wanted.has(n.id)).map(({ id }) => ({ id }));
        if (gone.length > 0) await LocalNotifications.cancel({ notifications: gone });
        // 許しがないまま頼むと、いきなり確認の画面が出る（聞くのは、画面で［受け取る］などを押したときだけ）。
        const allowed = list.length > 0 && (await permission()) === 'granted';
        const soon = Date.now() + MARGIN_MS;
        const next = allowed ? list.filter((n) => n.at > soon) : [];
        const onTime = next.length > 0 && (await exact());
        if (next.length > 0) await LocalNotifications.schedule({ notifications: next.map((n) => schema(n, onTime)) });
        // 時刻どおりに出す許しがなくても、料理のタイマーは遅らせない。
        if (android && kind === 'timer') await quietly(TimerAlarm.set({ times: onTime ? [] : next.map((n) => n.at) }));
      }),
    clear: (kind) =>
      inTurn(async () => {
        const shown = (await LocalNotifications.getDeliveredNotifications()).notifications.map((n) => n.id).filter((id) => noticeKind(id) === kind);
        if (shown.length > 0) await LocalNotifications.removeDeliveredNotificationsById({ ids: shown });
      }),
    exact,
    async askExact() {
      if (android) await LocalNotifications.changeExactNotificationSetting();
    },
    openSettings: () => AppSettings.openNotifications(),
    onTap(handle) {
      const listening = LocalNotifications.addListener('localNotificationActionPerformed', ({ actionId, notification }) => {
        const target = actionId === 'tap' ? readNoticeTarget(notification.extra) : null;
        if (target) handle(target);
      });
      return () => void quietly(listening.then((l) => l.remove()));
    },
  };
}
