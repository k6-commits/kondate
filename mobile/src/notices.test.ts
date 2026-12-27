// 端末の通知：予約の入れかえ・許しがないとき・Android の「通知の種類」・押したとき。端末の部品（Capacitor）は偽物に差し替える。
import type { ActionPerformed } from '@capacitor/local-notifications';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { DeviceNotice } from '../../prototype/src/device';
import { TIMER_NOTICE_ID } from '../../prototype/src/device';
import { CHANNELS, createNotices } from './notices';
import { AppSettings, TimerAlarm } from './parts';

vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: Object.fromEntries(
    [
      'checkPermissions',
      'requestPermissions',
      'checkExactNotificationSetting',
      'changeExactNotificationSetting',
      'createChannel',
      'getAll',
      'cancel',
      'schedule',
      'getDeliveredNotifications',
      'removeDeliveredNotificationsById',
      'addListener',
    ].map((name) => [name, vi.fn()]),
  ),
}));
vi.mock('./parts', () => ({ AppSettings: { openNotifications: vi.fn() }, TimerAlarm: { set: vi.fn() } }));

const N = vi.mocked(LocalNotifications);
const NOW = Date.UTC(2026, 10, 9, 0, 0);
const MIN = 60_000;
const daily = (id: number, at = NOW + 60 * MIN): DeviceNotice => ({
  id,
  at,
  title: '今日の夕食',
  body: '肉じゃが',
  kind: 'daily',
  target: { open: 'dinner', date: '2026-11-09' },
});
const timer = (i: number, at = NOW + 5 * MIN): DeviceNotice => ({
  id: TIMER_NOTICE_ID + i,
  at,
  title: '時間です',
  body: '肉じゃが：煮る',
  kind: 'timer',
  target: { open: 'timer', date: null, dishId: 'nikujaga', step: 2 },
});
/** 予約の入れ物（偽物）。 */
const booked = new Map<number, { id: number }>();
const log: string[] = [];

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ now: NOW });
  booked.clear();
  log.length = 0;
  N.createChannel.mockResolvedValue(undefined);
  N.checkPermissions.mockResolvedValue({ display: 'granted' });
  N.checkExactNotificationSetting.mockResolvedValue({ exact_alarm: 'denied' });
  N.getAll.mockImplementation(async () => ({ notifications: [...booked.values()] }) as never);
  N.cancel.mockImplementation(async ({ notifications }) => {
    log.push(`cancel ${notifications.map((n) => n.id).join(',')}`);
    for (const n of notifications) booked.delete(n.id);
  });
  N.schedule.mockImplementation(async ({ notifications }) => {
    log.push(`schedule ${notifications.map((n) => n.id).join(',')}`);
    for (const n of notifications) booked.set(n.id, { id: n.id });
    return { notifications: notifications.map(({ id }) => ({ id })) };
  });
  vi.mocked(TimerAlarm.set).mockImplementation(async ({ times }) => void log.push(`alarm ${times.map((t) => (t - NOW) / MIN).join(',')}`));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('予約を入れかえる', () => {
  test('その種類の、list にない予約だけを取り消して、list の物を頼む', async () => {
    for (const id of [1_020_001, 1_020_002, 2_020_003, TIMER_NOTICE_ID]) booked.set(id, { id });
    await createNotices('android').replace('daily', [daily(1_020_002), daily(1_020_004)]);
    expect(log).toEqual(['cancel 1020001,2020003', 'schedule 1020002,1020004']);
    expect([...booked.keys()].sort()).toEqual([1_020_002, 1_020_004, TIMER_NOTICE_ID]);
    // もう出ている通知は、数えない（消さない）。
    expect(N.getAll).toHaveBeenCalledWith({ state: 'SCHEDULED' });
  });

  test('頼む中身：時刻・種類・行き先', async () => {
    await createNotices('android').replace('daily', [daily(1_020_001)]);
    expect(N.schedule.mock.calls[0]![0].notifications).toEqual([
      {
        id: 1_020_001,
        title: '今日の夕食',
        body: '肉じゃが',
        largeBody: '肉じゃが',
        schedule: { at: new Date(NOW + 60 * MIN), allowWhileIdle: true },
        channelId: 'daily',
        sound: 'default',
        isExactNotification: false,
        extra: { open: 'dinner', date: '2026-11-09' },
      },
    ]);
  });

  test('許しがあるときだけ「時刻どおり」で頼む（ないのに頼むと、設定の画面が勝手に開く）', async () => {
    const android = createNotices('android');
    await android.replace('timer', [timer(0)]);
    N.checkExactNotificationSetting.mockResolvedValue({ exact_alarm: 'granted' });
    await android.replace('timer', [timer(0)]);
    await android.replace('daily', [daily(1_020_001)]);
    await createNotices('ios').replace('timer', [timer(0)]);
    const sent = N.schedule.mock.calls.map(([o]) => o.notifications[0]!);
    expect(sent.map((n) => n.isExactNotification)).toEqual([false, true, true, true]);
    expect(sent.map((n) => [n.channelId, n.sound])).toEqual([['timer', 'timer.wav'], ['timer', 'timer.wav'], ['daily', 'default'], ['timer', 'timer.wav']]);
  });

  test('過ぎた時刻の物は、頼まない（頼むと、その場で出てしまう）', async () => {
    await createNotices('android').replace('daily', [daily(1_020_001, NOW - MIN), daily(1_020_002, NOW + 200), daily(1_020_003)]);
    expect(log).toEqual(['schedule 1020003']);
  });

  test('許しがなければ頼まない（確認の画面を、いきなり出さない）。いらなくなった予約は取り消す', async () => {
    booked.set(1_020_001, { id: 1_020_001 });
    for (const display of ['prompt', 'denied', 'prompt-with-rationale'] as const) {
      N.checkPermissions.mockResolvedValue({ display });
      await createNotices('android').replace('daily', [daily(1_020_002)]);
    }
    expect(log).toEqual(['cancel 1020001']);
    expect(N.requestPermissions).not.toHaveBeenCalled();
  });

  test('空の list は、取り消すだけ。予約がなければ、何もしない', async () => {
    const notices = createNotices('ios');
    await notices.replace('timer', []);
    expect(log).toEqual([]);
    booked.set(TIMER_NOTICE_ID + 1, { id: TIMER_NOTICE_ID + 1 });
    await notices.replace('timer', []);
    expect(log).toEqual([`cancel ${TIMER_NOTICE_ID + 1}`]);
  });

  test('Android で時刻どおりの許しがないタイマーは、その時刻に起こしてもらう。許しがあるとき・タイマーがないとき・通知の許しがないときは、やめる', async () => {
    const android = createNotices('android');
    await android.replace('timer', [timer(0), timer(1, NOW + 20 * MIN), timer(2, NOW + 200)]);
    expect(log).toEqual([`schedule ${TIMER_NOTICE_ID},${TIMER_NOTICE_ID + 1}`, 'alarm 5,20']);
    log.length = 0;
    N.checkExactNotificationSetting.mockResolvedValue({ exact_alarm: 'granted' });
    await android.replace('timer', [timer(0)]);
    expect(log).toEqual([`cancel ${TIMER_NOTICE_ID + 1}`, `schedule ${TIMER_NOTICE_ID}`, 'alarm ']);
    log.length = 0;
    await android.replace('timer', []);
    expect(log).toEqual([`cancel ${TIMER_NOTICE_ID}`, 'alarm ']);
    log.length = 0;
    N.checkPermissions.mockResolvedValue({ display: 'denied' });
    await android.replace('timer', [timer(0)]);
    expect(log).toEqual(['alarm ']);
  });

  test('起こしてもらうのは、Android の料理のタイマーだけ。頼めなくても、通知は予約する', async () => {
    await createNotices('android').replace('daily', [daily(1_020_001)]);
    await createNotices('ios').replace('timer', [timer(0)]);
    expect(TimerAlarm.set).not.toHaveBeenCalled();
    vi.mocked(TimerAlarm.set).mockRejectedValue(new Error('not implemented'));
    await expect(createNotices('android').replace('timer', [timer(1)])).resolves.toBeUndefined();
    expect(booked.has(TIMER_NOTICE_ID + 1)).toBe(true);
  });

  test('続けて頼んでも、順に1つずつ（前の取り消しが、あとの予約を消さない）。1つ失敗しても、次は進む', async () => {
    const notices = createNotices('android');
    N.getAll.mockRejectedValueOnce(new Error('busy'));
    const first = notices.replace('daily', [daily(1_020_001)]);
    const second = notices.replace('daily', [daily(1_020_002)]);
    const third = notices.replace('daily', [daily(1_020_003)]);
    await expect(first).rejects.toThrow('busy');
    await Promise.all([second, third]);
    expect(log).toEqual(['schedule 1020002', 'cancel 1020002', 'schedule 1020003']);
  });
});

describe('Android の「通知の種類」', () => {
  test('はじめに2つ作ってから、予約する。iPhone にはない', async () => {
    const order: string[] = [];
    N.createChannel.mockImplementation(async (c) => void order.push(c.id));
    N.getAll.mockImplementation(async () => {
      order.push('getAll');
      return { notifications: [] } as never;
    });
    await createNotices('android').replace('daily', []);
    expect(order).toEqual(['daily', 'timer', 'getAll']);
    N.createChannel.mockClear();
    await createNotices('ios').replace('daily', []);
    expect(N.createChannel).not.toHaveBeenCalled();
  });

  test('音のファイルの名前は、Android が読める形（小文字・数字・_）', () => {
    for (const c of CHANNELS) if (c.sound) expect(c.sound).toMatch(/^[a-z0-9_]+\.wav$/);
  });

  test('作れなくても（古い端末など）、予約は進める', async () => {
    N.createChannel.mockRejectedValue(new Error('unsupported'));
    await createNotices('android').replace('daily', [daily(1_020_001)]);
    expect(log).toEqual(['schedule 1020001']);
  });
});

describe('許し・設定・片づけ・押したとき', () => {
  test('許しは3つに読む', async () => {
    const notices = createNotices('ios');
    for (const [display, want] of [['granted', 'granted'], ['denied', 'denied'], ['prompt', 'prompt'], ['prompt-with-rationale', 'prompt']] as const) {
      N.checkPermissions.mockResolvedValueOnce({ display });
      await expect(notices.permission()).resolves.toBe(want);
      N.requestPermissions.mockResolvedValueOnce({ display });
      await expect(notices.ask()).resolves.toBe(want);
    }
  });

  test('許しの答えが来ないときは、5秒ごとに聞き直す。来たら、もう聞かない', async () => {
    const silent = () => new Promise<never>(() => undefined);
    N.checkPermissions.mockImplementationOnce(silent).mockImplementationOnce(silent);
    const got = vi.fn();
    void createNotices('ios').permission().then(got);
    await vi.advanceTimersByTimeAsync(9_900);
    expect(got).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(got).toHaveBeenCalledWith('granted');
    await vi.advanceTimersByTimeAsync(5 * MIN);
    expect(N.checkPermissions).toHaveBeenCalledTimes(3);
  });

  test('ずっと答えが来なければ、12回でやめる。はじめに聞いた答えが遅れて来ても、使う', async () => {
    let late: (r: { display: 'denied' }) => void = () => undefined;
    N.checkPermissions.mockImplementation(() => new Promise(() => undefined)).mockImplementationOnce(() => new Promise((r) => void (late = r)));
    const got = vi.fn();
    void createNotices('ios').permission().then(got);
    await vi.advanceTimersByTimeAsync(5 * MIN);
    expect(N.checkPermissions).toHaveBeenCalledTimes(12);
    expect(got).not.toHaveBeenCalled();
    late({ display: 'denied' });
    await vi.advanceTimersByTimeAsync(0);
    expect(got).toHaveBeenCalledWith('denied');
  });

  test('聞けなければ（部品の失敗）、すぐに失敗を返して、聞き直さない', async () => {
    N.checkPermissions.mockRejectedValue(new Error('no plugin'));
    await expect(createNotices('ios').permission()).rejects.toThrow('no plugin');
    await vi.advanceTimersByTimeAsync(5 * MIN);
    expect(N.checkPermissions).toHaveBeenCalledTimes(1);
  });

  test('時刻どおりの許しは Android だけ。iPhone はいつも true で、設定の画面も開かない', async () => {
    await expect(createNotices('android').exact()).resolves.toBe(false);
    const ios = createNotices('ios');
    await expect(ios.exact()).resolves.toBe(true);
    await ios.askExact();
    expect(N.changeExactNotificationSetting).not.toHaveBeenCalled();
    await createNotices('android').askExact();
    expect(N.changeExactNotificationSetting).toHaveBeenCalledTimes(1);
  });

  test('通知の設定の画面は、足した部品で開く', async () => {
    await createNotices('android').openSettings();
    expect(AppSettings.openNotifications).toHaveBeenCalledTimes(1);
  });

  test('出ている通知の片づけは、その種類の物だけ', async () => {
    N.getDeliveredNotifications.mockResolvedValue({ notifications: [{ id: 1_020_001 }, { id: TIMER_NOTICE_ID }, { id: 2_020_001 }] } as never);
    const notices = createNotices('android');
    await notices.clear('timer');
    await notices.clear('daily');
    expect(N.removeDeliveredNotificationsById.mock.calls.map(([o]) => o.ids)).toEqual([[TIMER_NOTICE_ID], [1_020_001, 2_020_001]]);
    N.getDeliveredNotifications.mockResolvedValue({ notifications: [] });
    N.removeDeliveredNotificationsById.mockClear();
    await notices.clear('daily');
    expect(N.removeDeliveredNotificationsById).not.toHaveBeenCalled();
  });

  test('押したら、行き先を渡す。形の違う物・ほかの操作では、何もしない。やめたら、聞くのをやめる', async () => {
    let fire: (a: ActionPerformed) => void = () => undefined;
    const remove = vi.fn(async () => undefined);
    N.addListener.mockImplementation(((_: string, f: (a: ActionPerformed) => void) => {
      fire = f;
      return Promise.resolve({ remove });
    }) as never);
    const got: unknown[] = [];
    const stop = createNotices('android').onTap((t) => got.push(t));
    const tap = (actionId: string, extra: unknown) => fire({ actionId, notification: { extra } } as ActionPerformed);
    tap('tap', { open: 'shopping', date: '2026-11-14' });
    tap('tap', { open: 'なにか' });
    tap('tap', undefined);
    tap('dismiss', { open: 'dinner', date: '2026-11-14' });
    expect(got).toEqual([{ open: 'shopping', date: '2026-11-14' }]);
    stop();
    await vi.advanceTimersByTimeAsync(0);
    expect(remove).toHaveBeenCalledTimes(1);
  });
});
