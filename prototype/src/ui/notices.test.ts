// スマホの通知（スマホアプリだけ）の中身：いつ・どんな文で出すか。予約と許可のやりとりは native.test.tsx で確かめる。
import type { AppState } from '../engine';
import { addDays, advanceDay, createInitialState, handleUserText, listCost, mealLine, yenText } from '../engine';
import { DEMO_ONBOARDING, defaultCatalog } from '../data';
import { TIMER_NOTICE_ID, noticeKind, readNoticeTarget } from '../device';
import type { CookTimer } from './cook';
import {
  NOTICE_DAYS,
  NOTICE_DEFAULTS,
  dailyNotices,
  isNoticeTime,
  noticeAt,
  readNoticePrefs,
  timerNotices,
} from './notices';

const MON = '2026-11-09';
const demo = () => createInitialState(DEMO_ONBOARDING, defaultCatalog, MON);
const withPlan = (s: AppState, plan: 'free' | 'paid'): AppState => ({
  ...s,
  household: { ...s.household, settings: { ...s.household.settings, plan } },
});
/** その日の朝6時。 */
const early = noticeAt(MON, '06:00');
const all = (s: AppState, now = early, prefs = NOTICE_DEFAULTS) => dailyNotices(s, defaultCatalog, prefs, now);
const later = (s: AppState, days: number): AppState => {
  let next = s;
  for (let i = 0; i < days; i++) next = advanceDay(next, defaultCatalog).state;
  return next;
};
const TITLES = { dinner: '今日の夕食', prepare: '明日の準備', shopping: '今日は買い物の日' };

describe('通知の設定を読む', () => {
  test('覚え書きになければ、まだ決めていない。形の違う項目は、はじめの設定にする', () => {
    for (const v of [undefined, null, 'はい', 3, [], [1]]) expect(readNoticePrefs(v)).toBeUndefined();
    expect(readNoticePrefs({})).toEqual(NOTICE_DEFAULTS);
    expect(readNoticePrefs({ dinner: false, dinnerAt: '18:30', shopping: 'no', shoppingAt: '25:00', timer: false, extra: 1 })).toEqual({
      dinner: false,
      dinnerAt: '18:30',
      shopping: true,
      shoppingAt: '08:00',
      timer: false,
    });
  });

  test('時刻は 00:00 から 23:59 まで', () => {
    for (const ok of ['00:00', '08:05', '19:59', '23:59']) expect(isNoticeTime(ok)).toBe(true);
    for (const ng of ['', '8:00', '24:00', '12:60', '12:00:00', ' 12:00', 1200, null]) expect(isNoticeTime(ng)).toBe(false);
  });

  test('時刻は、スマホの時計の国によらず、日本時間', () => {
    expect(noticeAt(MON, '16:00')).toBe(Date.UTC(2026, 10, 9, 7, 0));
    expect(noticeAt(MON, '08:00')).toBe(Date.UTC(2026, 10, 8, 23, 0));
  });
});

describe('今日の夕食・買い物の日', () => {
  test('今日の夕食は、作る日の夕方に、献立と、かかる時間を知らせる', () => {
    const s = demo();
    const today = s.meals.find((m) => m.date === MON)!;
    const [n] = all(s).filter((x) => x.title === TITLES.dinner);
    expect(n).toEqual({
      id: expect.any(Number),
      at: noticeAt(MON, '16:00'),
      title: '今日の夕食',
      body: mealLine(s, defaultCatalog, today),
      kind: 'daily',
      target: { open: 'dinner', date: MON },
    });
    expect(n.body).toMatch(/（\d+分）$/);
  });

  test('先の日は、アプリを毎日開いて、何も変えなかったときの献立。2週間先まで', () => {
    const s = demo();
    const list = all(s);
    const last = addDays(MON, NOTICE_DAYS - 1);
    expect(list.every((n) => n.at >= early && n.at < noticeAt(addDays(last, 1), '00:00'))).toBe(true);
    for (const days of [1, 3, 8, 13]) {
      const then = later(s, days);
      const meal = then.meals.find((m) => m.date === then.today && m.status === 'planned' && m.dishIds.length > 0);
      const got = list.find((n) => n.title === TITLES.dinner && n.at === noticeAt(then.today, '16:00'));
      expect(got?.body.split('\n')[0]).toBe(meal ? mealLine(then, defaultCatalog, meal) : undefined);
    }
    // 作る日は、平日の5日（デモの家族）× 2週間。
    expect(list.filter((n) => n.title === TITLES.dinner)).toHaveLength(10);
  });

  test('番号は重ならず、日付ごとに決まっている（頼み直すと、置き換わる）', () => {
    const s = demo();
    const list = all(s);
    expect(new Set(list.map((n) => n.id)).size).toBe(list.length);
    const next = all(later(s, 1), noticeAt(addDays(MON, 1), '06:00'));
    const byKey = new Map(list.map((n) => [`${n.at}${n.title}`, n.id]));
    const same = next.filter((n) => byKey.has(`${n.at}${n.title}`));
    expect(same.length).toBeGreaterThan(8);
    for (const n of same) expect(n.id).toBe(byKey.get(`${n.at}${n.title}`));
  });

  test('過ぎた時刻の分は出さない（過ぎた物を頼むと、すぐに出てしまう）', () => {
    const s = demo();
    const at4 = noticeAt(MON, '16:00');
    expect(all(s, at4 - 1).some((n) => n.at === at4)).toBe(true);
    expect(all(s, at4).some((n) => n.at === at4)).toBe(false);
  });

  test('知らせる時刻を変えられ、切った物は出さない', () => {
    const s = demo();
    const list = all(s, early, { ...NOTICE_DEFAULTS, dinnerAt: '17:45', shopping: false });
    expect(list.find((n) => n.title === TITLES.dinner)?.at).toBe(noticeAt(MON, '17:45'));
    expect(list.some((n) => n.title === TITLES.shopping)).toBe(false);
    expect(all(s, early, { ...NOTICE_DEFAULTS, dinner: false }).every((n) => n.title === TITLES.shopping)).toBe(true);
    expect(all(s, early, { ...NOTICE_DEFAULTS, dinner: false, shopping: false })).toEqual([]);
  });

  test('作らない日・全員が外で食べる日には、知らせない', () => {
    const s = demo();
    const off: AppState = { ...s, meals: s.meals.map((m) => (m.date === MON ? { ...m, status: 'skipped' } : m)) };
    expect(all(off).some((n) => n.at === noticeAt(MON, '16:00'))).toBe(false);
    const fri = addDays(MON, 4);
    const at = noticeAt(fri, '16:00');
    expect(all(s).some((n) => n.at === at)).toBe(true);
    const out = handleUserText(s, defaultCatalog, '金曜はみんな外食').state;
    expect(all(out).some((n) => n.at === at)).toBe(false);
  });

  test('食べる時間を決めている人には、食べ終わる時刻も添える。その日に家で食べない人の分は出さない', () => {
    const s = demo();
    const window = (hours: 8 | 10 | 12, start: number) => ({ sex: 'female', age: 40, ageOn: MON, heightCm: 158, weightKg: 58, activity: 'normal', goal: 'keep', window: { hours, start } }) as const;
    const bodies: Record<string, ReturnType<typeof window>> = { ママ: window(8, 12), パパ: window(10, 9), ばあば: window(12, 8) };
    const members = [...s.household.members, { ...s.household.members[0], id: 'member_9', nickname: 'ばあば' }].map((m) => ({ ...m, body: bodies[m.nickname] }));
    const timed: AppState = { ...s, household: { ...s.household, members } };
    const body = (x: AppState) => all(x).find((n) => n.at === noticeAt(MON, '16:00'))?.body.split('\n');
    expect(body(timed)).toEqual([mealLine(timed, defaultCatalog, timed.meals[0]), 'パパは19時まで、ママ・ばあばは20時まで']);
    const out = { ...timed, meals: timed.meals.map((m) => (m.date === MON ? { ...m, absentMemberIds: [members[1].id] } : m)) };
    expect(body(out)?.[1]).toBe('ママ・ばあばは20時まで');
    expect(body(s)).toHaveLength(1);
  });

  test('買い物の日は、その朝に、買う物の数と目安の金額を知らせる。買った物は数えない', () => {
    const s = demo();
    const list = s.shopping.find((l) => l.date >= MON)!;
    const at = noticeAt(list.date, '08:00');
    const get = (x: AppState) => all(x, early).find((n) => n.at === at && n.title === TITLES.shopping);
    const cost = listCost(list, defaultCatalog).yen;
    expect(cost).toBeGreaterThan(0);
    if (list.date === MON) {
      expect(get(s)).toMatchObject({
        body: `買う物は${list.items.length}品、目安は${yenText(cost)}です。`,
        target: { open: 'shopping', date: list.date },
      });
      const checked = (n: number): AppState => ({
        ...s,
        shopping: s.shopping.map((l) => (l === list ? { ...l, items: l.items.map((it, i) => (i < n ? { ...it, checked: true } : it)) } : l)),
      });
      // 半分買ったあとは、数だけを言う（金額はリスト全体の合計なので、残りの分とは合わない）。
      expect(get(checked(2))?.body).toBe(`買う物は${list.items.length - 2}品です。`);
      expect(get(checked(list.items.length))).toBeUndefined();
    } else {
      const then = later(s, 1);
      expect(then.today).toBe(list.date);
      expect(get(s)?.body).toContain('買う物は');
    }
  });
});

describe('冷凍の食材を使う日の前の日（有料版だけ）', () => {
  /** 日曜だけ買い物する家族（週の後半の肉・魚を、冷凍することになる）。 */
  const SUN = '2026-11-15';
  const sunday = (plan: 'free' | 'paid') =>
    withPlan(createInitialState({ ...DEMO_ONBOARDING, shoppingWeekdays: [0] }, defaultCatalog, SUN), plan);
  const FROZEN = '冷凍室から冷蔵室へ';
  const list = (s: AppState) => dailyNotices(s, defaultCatalog, NOTICE_DEFAULTS, noticeAt(SUN, '06:00'));

  test('有料版は、解凍の連絡を、同じ通知に足す。トークに届く文と同じ', () => {
    const paid = sunday('paid');
    const told = list(paid).flatMap((n) => n.body.split('\n').filter((line) => line.includes(FROZEN)));
    expect(told.length).toBeGreaterThan(1);
    for (const line of told) expect(line).toMatch(/^明日の.+用に、.+を冷凍室から冷蔵室へ移しておいてください。$/);
    let s = paid;
    const talk: string[] = [];
    for (let i = 1; i < NOTICE_DAYS; i++) {
      const r = advanceDay(s, defaultCatalog);
      s = r.state;
      talk.push(...r.replies.filter((m) => m.push && m.text.includes(FROZEN)).map((m) => m.text));
    }
    expect(told).toEqual(talk);
    // 1行目は、その日の献立。
    const both = list(paid).find((n) => n.title === TITLES.dinner && n.body.includes(FROZEN))!;
    expect(both.body.split('\n')).toHaveLength(2);
    expect(both.body.split('\n')[0]).toMatch(/（\d+分）$/);
  });

  test('その日の夕食がなくても、前の日の連絡は出す（行き先は、明日の献立）', () => {
    const paid = sunday('paid');
    const n = list(paid).find((x) => x.title === TITLES.dinner && x.body.includes(FROZEN))!;
    const date = n.target.open === 'dinner' ? n.target.date : '';
    const skipped: AppState = { ...paid, meals: paid.meals.map((m) => (m.date === date ? { ...m, status: 'skipped' } : m)) };
    const got = list(skipped).find((x) => x.at === n.at)!;
    expect(got).toMatchObject({ id: n.id, title: TITLES.prepare, target: { open: 'dinner', date: addDays(date, 1) } });
    expect(got.body).toContain(FROZEN);
    expect(got.body).not.toContain('\n');
  });

  test('無料版には出さない', () => {
    const got = list(sunday('free'));
    expect(got.length).toBeGreaterThan(0);
    expect(got.some((n) => n.body.includes('冷凍室') || n.title === TITLES.prepare)).toBe(false);
  });
});

describe('料理のタイマー', () => {
  const timer = (name: string, endsAt: number, step = 1): CookTimer => ({ date: MON, dishId: 'd1', step, name, endsAt });

  test('終わる順に、まだ終わっていない物だけ', () => {
    const list = timerNotices([timer('みそ汁', 9000, 2), timer('から揚げ', 5000), timer('ごはん', 1000)], 1000);
    expect(list.map((n) => [n.at, n.title, n.body])).toEqual([
      [5000, '時間です', 'から揚げのタイマーが終わりました。'],
      [9000, '時間です', 'みそ汁のタイマーが終わりました。'],
    ]);
    expect(list[1].target).toEqual({ open: 'timer', date: MON, dishId: 'd1', step: 2 });
    expect(new Set(list.map((n) => n.id)).size).toBe(2);
    // 今日の夕食・買い物の日の番号とは、重ならない。番号だけから、種類が分かる（もう出ている通知を片づけるとき）。
    expect(Math.min(...list.map((n) => n.id))).toBeGreaterThan(Math.max(...all(demo()).map((n) => n.id)));
    for (const n of [...list, ...all(demo())]) expect(noticeKind(n.id)).toBe(n.kind);
    expect([noticeKind(TIMER_NOTICE_ID - 1), noticeKind(TIMER_NOTICE_ID)]).toEqual(['daily', 'timer']);
  });
});

describe('通知に付けた行き先を読む', () => {
  test('予約に付けた形だけを読み、違う物は null', () => {
    for (const t of [
      { open: 'dinner', date: MON },
      { open: 'shopping', date: MON },
      { open: 'timer', date: MON, dishId: 'd1', step: 0 },
      { open: 'timer', date: null, dishId: 'd1', step: 3 },
    ]) {
      expect(readNoticeTarget(JSON.parse(JSON.stringify(t)))).toEqual(t);
    }
    for (const v of [null, undefined, 'dinner', {}, { open: 'dinner' }, { open: 'settings', date: MON }, { open: 'timer', step: 1 }]) {
      expect(readNoticeTarget(v)).toBeNull();
    }
  });
});
