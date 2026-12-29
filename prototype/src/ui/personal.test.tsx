// @vitest-environment jsdom
// 体に合わせる（パーソナル）の画面：家族の列、目的・からだ・時間・アレルギーの設定、本人の画面（きょうの輪）、盛りつけ。
// 計算の中身は engine/body.test.ts と engine/intake.test.ts、色と形は cssRules.test.ts で確かめる。
import { act as flush, fireEvent, render, screen, within } from '@testing-library/react';
import type { AppState, Body, Member } from '../engine';
import { applyAction, createInitialState, findDish, isPersonal, personDay, platingOn, targetOf } from '../engine';
import { ALLERGENS, DEMO_ONBOARDING, defaultCatalog } from '../data';
import { pressBack } from '../device/back';
import { App } from './App';
import { arcPath, hourAngle, pointAt, ringDash, wedgePath } from './arc';
import { homeKey } from './osusume';
import { SET_TABS, allergenShort, eatsWithUs, guessSex, hourText, japanHour, kcalText, kgText, marksOf, peopleOf, ringOf, slotArt, slotNames } from './personal';
import { STORAGE_KEY } from './storage';

const MONDAY = '2026-11-09';
const WEDNESDAY = '2026-11-11';
const todayFn = () => MONDAY;

const mamaBody: Body = { sex: 'female', age: 38, ageOn: '2026-11-02', heightCm: 158, weightKg: 58, activity: 'normal', goal: 'keep' };
const papaBody: Body = { sex: 'male', age: 41, ageOn: '2026-11-02', heightCm: 173, weightKg: 70, activity: 'normal', goal: 'keep' };
const kidBody: Body = { sex: 'male', age: 9, ageOn: '2026-11-02', heightCm: 133, weightKg: 30, activity: 'normal', goal: 'keep' };

const demo = (): AppState => createInitialState(DEMO_ONBOARDING, defaultCatalog, MONDAY);
/** その人に体を入れた家族（人数・買い物も、その体に合わせて直してある）。 */
function family(bodies: Record<string, Body>, s = demo()): AppState {
  const members = s.household.members.map((m) => (bodies[m.nickname] ? { ...m, body: bodies[m.nickname] } : m));
  const next = applyAction({ ...s, household: { ...s.household, members } }, defaultCatalog, { type: 'regenerate_week', weekStart: MONDAY, keepSafe: true }).state;
  return { ...next, chat: s.chat };
}

function open(s: AppState, hash = '', hour = 10) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  window.location.hash = hash;
  return render(<App todayFn={todayFn} hourFn={() => hour} />);
}

const saved = () => JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null') as AppState;
const savedBody = (name = 'ママ') => saved().household.members.find((m) => m.nickname === name)?.body as Body;
const sheet = (id: string) => document.querySelector(`[data-sheet="${id}"]`) as HTMLElement;
const strip = () => document.querySelector('.today-strip') as HTMLElement;
const people = () => [...document.querySelectorAll<HTMLButtonElement>('.strip-people .people-one')];
const one = (name: string) => people().find((b) => b.getAttribute('aria-label')?.startsWith(`${name}、`)) as HTMLButtonElement;
const press = (name: string | RegExp, root: HTMLElement = document.body) => fireEvent.click(within(root).getByRole('button', { name }));
const pick = (name: string | RegExp, root: HTMLElement = document.body) => fireEvent.click(within(root).getByRole('radio', { name }));
const dialog = () => screen.queryByRole('dialog');
const toast = () => document.querySelector('.toast')?.textContent ?? '';
const slot = (name: string) => [...sheet('person').querySelectorAll<HTMLButtonElement>('.slot')].find((b) => b.getAttribute('aria-label')?.startsWith(`${name}、`)) as HTMLButtonElement;
const tab = (name: string) => press(name, sheet('person-set').querySelector('.set-tabs') as HTMLElement);
/** つまみを動かして、離す。 */
function slide(label: string, value: number) {
  const el = screen.getByRole('slider', { name: label }) as HTMLInputElement;
  fireEvent.input(el, { target: { value: String(value) } });
  flush(() => {
    el.dispatchEvent(new Event('change', { bubbles: false }));
  });
}
/** 画面に見える文字（読み上げだけの言葉と、家族の名前を除く）。 */
function visible(root: Element, names: string[] = ['ママ', 'パパ', 'はると', 'ゆい']): string {
  const copy = root.cloneNode(true) as Element;
  copy.querySelectorAll('.sr-only, title').forEach((e) => e.remove());
  let text = (copy.textContent ?? '').replace(/\s/g, '');
  for (const n of names) text = text.replaceAll(n, '');
  return text;
}

beforeEach(() => {
  window.localStorage.clear();
  window.location.hash = '';
});

// ---------------------------------------------------------------------------

describe('言葉・絵・形', () => {
  it('家族のしるし：頭文字1文字。同じ字ではじまる人がいれば2文字。色は1人ずつ違う', () => {
    const marks = marksOf([
      { id: 'a', nickname: 'ママ' },
      { id: 'b', nickname: 'おばあちゃん' },
      { id: 'c', nickname: 'おじいちゃん' },
      { id: 'd', nickname: '𠮷田' },
    ]);
    expect([...marks.values()].map((m) => m.initial)).toEqual(['マ', 'おば', 'おじ', '𠮷']);
    expect(new Set([...marks.values()].map((m) => m.color)).size).toBe(4);
  });

  it('女性か男性かは、はっきり分かる呼び方だけ決めておく（ほかは選んでもらう）', () => {
    expect(['ママ', 'お母さん', 'ばあば'].map(guessSex)).toEqual(['female', 'female', 'female']);
    expect(['パパ', 'お父さん', 'じいじ'].map(guessSex)).toEqual(['male', 'male', 'male']);
    expect(['はると', 'ゆい', 'ママ友', ''].map(guessSex)).toEqual([null, null, null, null]);
  });

  it('kcal は10きざみ、体重は0.1きざみ、時刻は 12:00 の形', () => {
    expect([kcalText(1234), kcalText(4), kcalText(996)]).toEqual(['1,230', '0', '1,000']);
    expect([kgText(58), kgText(57.64)]).toEqual(['58.0', '57.6']);
    expect(hourText(7)).toBe('7:00');
    expect(japanHour(new Date('2026-11-09T03:30:00Z'))).toBe(12.5);
    expect(japanHour(new Date('2026-11-09T16:00:00Z'))).toBe(1);
  });

  it('輪は、目安を超えても1周で止める', () => {
    const day = (eaten: number, ahead: number) => ({ target: 2000, eaten: { kcal: eaten }, ahead: { kcal: ahead } }) as Parameters<typeof ringOf>[0];
    expect(ringOf(day(500, 700))).toEqual({ eaten: 0.25, all: 0.6 });
    expect(ringOf(day(2600, 0))).toEqual({ eaten: 1, all: 1 });
  });

  it('円の絵の形', () => {
    expect(pointAt(100, 100, 50, 0).map(Math.round)).toEqual([100, 50]);
    expect(pointAt(100, 100, 50, 90).map(Math.round)).toEqual([150, 100]);
    expect([hourAngle(12), hourAngle(18), hourAngle(0)]).toEqual([0, 90, -180]);
    // 半周を超えたら、大きいほうの弧
    expect(arcPath(0, 0, 10, 0, 90)).toContain('A10 10 0 0 1');
    expect(arcPath(0, 0, 10, 0, 200)).toContain('A10 10 0 1 1');
    expect(wedgePath(0, 0, 10, 0, 90)).toMatch(/^M0 0L.*Z$/);
    // 丸い端の分だけ短くして、ちょうどその長さに見せる。1周なら、切れ目を作らない
    const half = ringDash(0.5, 10, 2);
    expect(Number(half.strokeDasharray?.split(' ')[0])).toBeCloseTo(Math.PI * 10 - 2, 1);
    expect(ringDash(1, 10, 2)).toEqual({});
  });

  it('アレルギーの短い名前は、どれも札に入る長さ（5文字まで）', () => {
    expect(ALLERGENS.map((a) => allergenShort(a)).filter((n) => [...n].length > 5)).toEqual([]);
  });

  it('食事の絵と、読み上げの名前', () => {
    const s = family({ ママ: mamaBody });
    const mama = s.household.members[0] as Member & { body: Body };
    const day = personDay(s, defaultCatalog, mama, MONDAY, 10);
    const [breakfast, , , dinner] = day.slots;
    expect(slotNames(breakfast, defaultCatalog)).toBe('まだ選んでいません');
    expect(slotArt(breakfast, defaultCatalog)).toEqual([]);
    expect(slotNames(dinner, defaultCatalog)).toContain('さば');
    expect(slotArt(dinner, defaultCatalog)[0]).toBe('mackerel');
    expect(slotArt({ foods: ['udon', 'fruit'], dishes: [] }, defaultCatalog)).toEqual(['noodle_white', 'apple']);
  });

  it('乳児は、輪の列に入れない', () => {
    const s = createInitialState({ ...DEMO_ONBOARDING, members: [...DEMO_ONBOARDING.members, { nickname: 'あか', ageBand: 'infant', role: 'child', exclusions: [] }] }, defaultCatalog, MONDAY);
    expect(s.household.members.filter(eatsWithUs)).toHaveLength(4);
    expect(peopleOf(s, defaultCatalog, 10).map((p) => [p.member.nickname, p.ring])).toEqual([
      ['ママ', 'empty'],
      ['パパ', 'empty'],
      ['はると', 'empty'],
      ['ゆい', 'empty'],
    ]);
  });

  it('食べた物・体重を記録しても、作った「おすすめ」の案は捨てない（量か目的が変わったら、作り直す）', () => {
    const s = family({ ママ: mamaBody });
    const withBody = (body: Body): AppState => ({ ...s, household: { ...s.household, members: s.household.members.map((m) => (m.nickname === 'ママ' ? { ...m, body } : m)) } });
    expect(homeKey(withBody({ ...mamaBody, usual: { lunch: { foods: ['udon'] } }, weights: [{ date: MONDAY, kg: 58 }], quiet: true }))).toBe(homeKey(s));
    expect(homeKey(withBody({ ...mamaBody, goal: 'slim' }))).not.toBe(homeKey(s));
  });
});

// ---------------------------------------------------------------------------

describe('はじめて体に合わせる', () => {
  it('トークの帯の丸 → 目的 → からだ → 時間 → アレルギー → きょうの輪。［戻る］はトークへ', () => {
    open(demo());
    expect(people().map((b) => b.getAttribute('aria-label'))).toEqual([
      'ママ、ごはん150g、体に合わせる',
      'パパ、ごはん150g、体に合わせる',
      'はると、ごはん110g、体に合わせる',
      'ゆい、ごはん80g、体に合わせる',
    ]);
    expect(strip().querySelector('.people-plate')?.getAttribute('aria-label')).toBe('盛りつけ、ごはん1.5合');
    fireEvent.click(one('ママ'));
    expect(window.location.hash).toBe('#person-set');
    const set = sheet('person-set');
    expect(within(set).getByRole('heading', { name: 'ママ' })).toBeTruthy();
    expect([...set.querySelectorAll('.set-tab')].map((t) => t.textContent)).toEqual(SET_TABS.map((t) => t.label));
    // 目安とごはんの量は、選ぶたびに下で変わる
    const sum = () => set.querySelector('.set-sum')?.textContent;
    const before = sum();
    pick('ダイエット');
    // 量や時間を減らす目的は、はじめに1度だけ確かめる
    expect(dialog()?.textContent).toContain('はじめる前に');
    press('やめておく');
    expect(within(set).getByRole('radio', { name: 'いまのまま' }).getAttribute('aria-checked')).toBe('true');
    expect(sum()).toBe(before);
    pick('ダイエット');
    press('あてはまらない');
    expect(dialog()).toBeNull();
    expect(within(set).getByRole('radio', { name: 'ダイエット' }).getAttribute('aria-checked')).toBe('true');
    expect(sum()).not.toBe(before);
    press('つぎへ');
    expect(within(set).getByRole('group', { name: '年齢' }).textContent).toContain('40歳');
    // 次の札は、いちばん上から見せる
    const body = set.querySelector('.sheet-body') as HTMLElement;
    body.scrollTop = 200;
    press('つぎへ');
    expect(body.scrollTop).toBe(0);
    // 1度答えたら、食べる時間では、もう聞かない
    pick('10時間');
    expect(dialog()).toBeNull();
    press('つぎへ');
    expect(set.querySelectorAll('.allergen')).toHaveLength(29);
    press('決める');
    expect(window.location.hash).toBe('#person');
    expect(toast()).toContain('ママに合わせて、献立も作り直しました。');
    expect(savedBody()).toMatchObject({ sex: 'female', age: 40, ageOn: MONDAY, goal: 'slim', window: { start: 10, hours: 10 }, activity: 'normal' });
    expect(sheet('person').querySelector('.day-of')?.textContent).toContain(`/ ${kcalText(targetOf(savedBody()))} kcal`);
    press('戻る', sheet('person'));
    expect(window.location.hash).toBe('#talk');
    expect(one('ママ').getAttribute('aria-label')).toMatch(/^ママ、ごはん\d+g、きょう0%$/);
  });

  it('女性か男性かが分からない人は、選ぶまで決められない。18歳より下は、からだとアレルギーだけ', () => {
    open(demo());
    fireEvent.click(one('はると'));
    const set = sheet('person-set');
    expect([...set.querySelectorAll('.set-tab')].map((t) => t.textContent)).toEqual(['からだ', 'アレルギー']);
    expect(set.querySelector('.set-kcal')).toBeNull();
    expect(set.querySelector('.set-rice b')?.textContent).toBe('−');
    press('つぎへ');
    press('決める');
    expect(toast()).toBe('女性か男性を選んでください');
    expect(set.querySelector('.set-tab[aria-pressed="true"]')?.textContent).toBe('からだ');
    pick('男性');
    expect(set.querySelector('.set-rice b')?.textContent).toMatch(/^\d+$/);
    press('つぎへ');
    press('決める');
    expect(savedBody('はると')).toMatchObject({ sex: 'male', age: 9, goal: 'keep' });
    // 子どもの画面には、kcal も体重も目的も出さない
    const page = sheet('person');
    expect(page.querySelector('.day-now')).toBeNull();
    expect(page.querySelector('.side--right')).toBeNull();
    expect(page.querySelector('.side-eye')).toBeNull();
    expect(visible(page)).not.toMatch(/kcal|kg/);
    // 体重計の絵は、からだの設定を開く
    press('体重', page);
    expect(window.location.hash).toBe('#person-set');
    expect(sheet('person-set').querySelector('.set-tab[aria-pressed="true"]')?.textContent).toBe('からだ');
  });

  it('身長と体重は、自分で動かすまで、年齢と性別の平均に合わせて動く', () => {
    open(demo());
    fireEvent.click(one('はると'));
    pick('女性');
    const value = (label: string) => Number((screen.getByRole('slider', { name: label }) as HTMLInputElement).value);
    const girl = [value('身長'), value('体重')];
    slide('年齢', 12);
    expect(value('身長')).toBeGreaterThan(girl[0]);
    expect(value('体重')).toBeGreaterThan(girl[1]);
    slide('身長', 140);
    slide('年齢', 7);
    expect(value('身長')).toBe(140);
  });

  it('途中でやめたら、何も変わらない。まだの人の設定から戻ると、前に見ていた人の画面（同じ設定を行ったり来たりしない）', () => {
    open(family({ パパ: papaBody }), 'person');
    expect(sheet('person').querySelector('.who-pill')?.getAttribute('aria-label')).toBe('パパの設定');
    press('ママ', sheet('person'));
    expect(window.location.hash).toBe('#person-set');
    press('戻る', sheet('person-set'));
    expect(window.location.hash).toBe('#person');
    expect(sheet('person').querySelector('.who-pill')?.getAttribute('aria-label')).toBe('パパの設定');
    expect(savedBody('ママ')).toBeUndefined();
    press('戻る', sheet('person'));
    expect(window.location.hash).toBe('#talk');
  });

  it('だれも体を入れていないとき、画面の名前で開いたら、最初の人の設定から', () => {
    open(demo(), 'person');
    expect(window.location.hash).toBe('#person-set');
    expect(within(sheet('person-set')).getByRole('heading', { name: 'ママ' })).toBeTruthy();
    press('戻る', sheet('person-set'));
    expect(window.location.hash).toBe('#talk');
  });
});

// ---------------------------------------------------------------------------

describe('選べない目的と時間（無理をさせない）', () => {
  const setting = (body: Body, name = 'ママ') => {
    open(family({ [name]: body }), 'person');
    press(`${name}の設定`);
    return sheet('person-set');
  };
  const blocked = (root: HTMLElement) => [...root.querySelectorAll('[role="radio"][aria-disabled="true"]')].map((b) => b.textContent);

  it('やせている人は、ダイエットも、食べる時間を短くすることも選べない', () => {
    const set = setting({ ...mamaBody, weightKg: 44 });
    expect(blocked(set)).toEqual(['ダイエット']);
    pick('ダイエット', set);
    expect(toast()).toBe('いまの体重では選べません');
    expect(dialog()).toBeNull();
    tab('時間');
    expect(blocked(set)).toEqual(['12時間', '10時間', '8時間']);
  });

  it('妊娠・授乳中は、いまのままと健康だけ。1日の目安は増える', () => {
    const set = setting(mamaBody);
    tab('からだ');
    const kcal = () => Number(set.querySelector('.set-kcal b')?.textContent?.replace(',', ''));
    const before = kcal();
    press('妊娠・授乳');
    pick('後期');
    expect(kcal()).toBeGreaterThan(before);
    tab('目的');
    expect(blocked(set)).toEqual(['ダイエット', '筋トレ']);
    pick('筋トレ', set);
    expect(toast()).toBe('妊娠・授乳中は選べません');
  });

  it('65歳からは、12時間だけ', () => {
    const set = setting({ ...mamaBody, age: 70 });
    tab('時間');
    expect(blocked(set)).toEqual(['10時間', '8時間']);
    pick('8時間', set);
    expect(toast()).toBe('65歳からは12時間だけです');
    pick('12時間', set);
    // 12時間は、ふつうの食べ方なので、確かめない
    expect(dialog()).toBeNull();
    expect(within(set).getByRole('radio', { name: '12時間' }).getAttribute('aria-checked')).toBe('true');
  });

  it('ダイエットの人が、やせた体重を入れたら、目的を戻して、ひとこと知らせる', () => {
    const set = setting({ ...mamaBody, goal: 'slim' });
    tab('からだ');
    slide('体重', 44);
    press('決める', set);
    expect(savedBody().goal).toBe('keep');
    expect(toast()).toMatch(/^目的は「いまのまま」に戻しました。ママに合わせ/);
  });

  it('体重を記録して、これ以上へらさない方がよい所まで来たら、ダイエットを終えて知らせる', () => {
    open(family({ ママ: { ...mamaBody, weightKg: 49, goal: 'slim', window: { start: 12, hours: 8 } } }), 'person');
    press('体重 49.0kg');
    slide('体重', 47);
    press('記録', dialog() as HTMLElement);
    // 47kg は、まだやせではないので、食べる時間はそのまま
    expect(savedBody()).toMatchObject({ weightKg: 47, goal: 'keep', window: { start: 12, hours: 8 } });
    expect(toast()).toMatch(/^目的は「いまのまま」に戻しました。ママに合わせ/);
    press('体重 47.0kg');
    slide('体重', 45.5);
    press('記録', dialog() as HTMLElement);
    expect(savedBody().window).toBeUndefined();
    expect(toast()).toMatch(/^食べる時間は「なし」に戻しました。ママに合わせ/);
  });

  it('ずっとダイエットの人が、ほかの札を直すときは、もう聞かない', () => {
    const set = setting({ ...mamaBody, goal: 'slim' });
    tab('時間');
    pick('8時間', set);
    expect(dialog()).toBeNull();
    // 時間を動かすと、朝ごはんの時間が外れる
    expect(set.querySelector('.dial-text')?.textContent).toBe('12:0020:00');
    slide('食べはじめ', 13);
    expect(set.querySelector('.dial-text')?.textContent).toBe('13:0021:00');
    press('決める', set);
    expect(savedBody().window).toEqual({ start: 13, hours: 8 });
    expect(slot('朝').getAttribute('aria-label')).toBe('朝、食べない時間');
  });

  it('時計の帯は、指でなぞって動かせる（触れたら、画面の送りを止める。帯の外では止めない）', () => {
    const set = setting({ ...mamaBody, goal: 'slim', window: { start: 9, hours: 12 } });
    tab('時間');
    const clock = () => set.querySelector('.dial-text')?.textContent;
    const grab = set.querySelector('.dial-grab') as SVGPathElement;
    // 止めないと、本物のスマホでは、指の動きが画面の送りに取られて、帯が付いてこない。
    expect(fireEvent.touchStart(grab)).toBe(false);
    expect(fireEvent.touchStart(set.querySelector('.dial-rest') as Element)).toBe(true);
    // 時計の中心から見た、その時刻の向き（1時間は15度。jsdom では、時計の中心が 0, 0）。
    const at = (hour: number) => ({ pointerId: 1, clientX: 100 * Math.sin(((hour - 12) * Math.PI) / 12), clientY: -100 * Math.cos(((hour - 12) * Math.PI) / 12) });
    expect(clock()).toBe('9:0021:00');
    fireEvent.pointerDown(grab, at(13));
    fireEvent.pointerMove(grab, at(12));
    expect(clock()).toBe('8:0020:00');
    fireEvent.pointerMove(grab, at(11));
    expect(clock()).toBe('7:0019:00');
    fireEvent.pointerUp(grab, at(11));
    fireEvent.pointerMove(grab, at(14));
    expect(clock()).toBe('7:0019:00');
    press('決める', set);
    expect(savedBody().window).toEqual({ start: 7, hours: 12 });
  });
});

// ---------------------------------------------------------------------------

describe('アレルギー', () => {
  it('絵を押すと除外。重い人は［重い］も。出せなくなった日だけを替える', () => {
    const s = family({ ママ: mamaBody });
    const meal = (st: AppState, date: string) => st.meals.find((m) => m.date === date);
    const hasSaba = (st: AppState, id: string) => findDish(st, defaultCatalog, id)!.ingredients.some((x) => defaultCatalog.ingredientById.get(x.ingredientId)!.allergens.includes('mackerel'));
    const sabaDays = (st: AppState) => st.meals.filter((m) => m.dishIds.some((id) => hasSaba(st, id))).map((m) => m.date);
    expect(sabaDays(s)).toContain(MONDAY);
    open(s, 'person');
    press('ママの設定');
    tab('アレルギー');
    const set = sheet('person-set');
    const saba = () => within(set).getByRole('button', { name: 'さば' });
    expect(saba().getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(saba());
    expect(saba().getAttribute('aria-pressed')).toBe('true');
    expect(set.querySelector('.warn-inline')).toBeNull();
    press('さば：重い（アナフィラキシーの経験など）', set);
    expect(set.querySelector('.warn-inline')?.textContent).toContain('医師の指示を優先してください');
    press('決める', set);
    const now = saved();
    expect(now.household.members[0].exclusions).toEqual([{ type: 'allergen', id: 'mackerel', severe: true }]);
    expect(sabaDays(now)).toEqual([]);
    expect(meal(now, WEDNESDAY)?.dishIds).toEqual(meal(s, WEDNESDAY)?.dishIds);
    expect(toast()).toMatch(/^ママに合わせました。/);
  });

  it('もう一度押すと戻る。家族と設定で書いた除外（食材・言葉）は、そのまま残る', () => {
    const s = family({ ママ: mamaBody });
    const members = s.household.members.map((m) =>
      m.nickname === 'ママ' ? { ...m, exclusions: [{ type: 'allergen', id: 'milk' }, { type: 'ingredient', id: 'eggplant' }, { type: 'text', text: 'パクチー' }] as Member['exclusions'] } : m,
    );
    open({ ...s, household: { ...s.household, members } }, 'person');
    press('ママの設定');
    tab('アレルギー');
    press('乳', sheet('person-set'));
    press('決める', sheet('person-set'));
    expect(saved().household.members[0].exclusions).toEqual([
      { type: 'ingredient', id: 'eggplant' },
      { type: 'text', text: 'パクチー' },
    ]);
  });
});

// ---------------------------------------------------------------------------

describe('きょうの輪', () => {
  it('食べた物：はじめて選ぶと「いつも」になり、輪が進む。知らせもトークも増えない', () => {
    const s = family({ ママ: mamaBody });
    open(s, 'person', 14);
    const page = sheet('person');
    const now = () => page.querySelector('.day-now')?.textContent;
    expect(now()).toContain('0');
    fireEvent.click(slot('昼'));
    const d = dialog() as HTMLElement;
    expect(within(d).getByRole('heading', { name: '昼' })).toBeTruthy();
    expect(within(d).getByRole('button', { name: 'いつも' }).getAttribute('aria-pressed')).toBe('true');
    expect((within(d).getByRole('button', { name: '決める' }) as HTMLButtonElement).disabled).toBe(true);
    press('うどん', d);
    const udon = Number(d.querySelector('.pick-sum b')?.textContent);
    expect(udon).toBeGreaterThan(200);
    press('多め', d);
    expect(Number(d.querySelector('.pick-sum b')?.textContent)).toBeGreaterThan(udon);
    press('ふつう', d);
    press('決める', d);
    expect(dialog()).toBeNull();
    expect(savedBody().usual).toEqual({ lunch: { foods: ['udon'] } });
    expect(savedBody().log).toBeUndefined();
    expect(now()).toContain(String(udon));
    expect(slot('昼').getAttribute('aria-label')).toBe(`昼、うどん、${udon}kcal`);
    expect(toast()).toBe('');
    expect(saved().chat).toHaveLength(s.chat.length);
    expect(saved().meals).toEqual(s.meals);
  });

  it('ちがう日だけ直す：2回目からは「きょう」。いつもの物は変わらない', () => {
    open(family({ ママ: { ...mamaBody, usual: { lunch: { foods: ['udon'] } } } }), 'person', 14);
    fireEvent.click(slot('昼'));
    const d = dialog() as HTMLElement;
    expect(within(d).getByRole('button', { name: 'きょう' }).getAttribute('aria-pressed')).toBe('true');
    press('うどん', d);
    press('ラーメン', d);
    press('決める', d);
    expect(savedBody().usual).toEqual({ lunch: { foods: ['udon'] } });
    expect(savedBody().log).toEqual({ [MONDAY]: { lunch: { foods: ['ramen'] } } });
    // 食べなかった日
    fireEvent.click(slot('昼'));
    press('食べない');
    press('決める');
    expect(savedBody().log).toEqual({ [MONDAY]: { lunch: { foods: [] } } });
    expect(slot('昼').getAttribute('aria-label')).toBe('昼、食べない');
  });

  it('夕食は献立から自動で入る。20時をすぎたら、食べた分になる', () => {
    const s = family({ ママ: mamaBody });
    const first = open(s, 'person', 18);
    expect(slot('夕').className).toContain('is-ahead');
    expect(sheet('person').querySelector('.day-now')?.textContent).toContain('0');
    first.unmount();
    open(s, 'person', 20.5);
    expect(slot('夕').className).not.toContain('is-ahead');
    const plate = platingOn(s, defaultCatalog, s.meals[0])?.plates[0];
    expect(sheet('person').querySelector('.day-now')?.textContent).toContain(kcalText(plate?.nutrients.kcal ?? 0));
    // 外で食べた日は、その日だけ替えられる
    fireEvent.click(slot('夕'));
    const d = dialog() as HTMLElement;
    expect(within(d).queryByRole('button', { name: 'いつも' })).toBeNull();
    press('献立', d);
    press('ラーメン', d);
    press('決める', d);
    expect(savedBody().log).toEqual({ [MONDAY]: { dinner: { foods: ['ramen'] } } });
  });

  it('体重：記録すると、必要な量も計算し直す。2回目からは線が出る', () => {
    open(family({ ママ: { ...mamaBody, goal: 'slim' } }), 'person');
    press('体重 58.0kg');
    const d = dialog() as HTMLElement;
    const svg = d.querySelector('.weight-line');
    expect(svg?.getAttribute('aria-label')).toBe('体重の記録2回、58.0kgから58.0kg、めやす56.3kg');
    press('減らす', d);
    slide('体重', 56);
    press('記録', d);
    expect(savedBody().weightKg).toBe(56);
    expect(savedBody().weights).toEqual([
      { date: mamaBody.ageOn, kg: 58 },
      { date: MONDAY, kg: 56 },
    ]);
    expect(toast()).toBe('');
    expect(screen.getByRole('button', { name: '体重 56.0kg' })).toBeTruthy();
  });

  it('ごはんのつまみ：自分の量にすると、これからの日も同じ割合。おすすめの所に戻すと、もとどおり', () => {
    const s = family({ ママ: mamaBody });
    open(s, 'person');
    const input = () => screen.getByRole('slider', { name: '今夜のごはん' }) as HTMLInputElement;
    const best = Number(input().value);
    slide('今夜のごはん', best - 50);
    expect(savedBody().rice).toBeCloseTo((best - 50) / best, 1);
    expect(Number(input().value)).toBe(best - 50);
    slide('今夜のごはん', best);
    expect(savedBody()).not.toHaveProperty('rice');
    expect(Number(input().value)).toBe(best);
  });

  it('めんの日は、つまみの代わりに、料理の量だけ', () => {
    const s = family({ ママ: mamaBody });
    open({ ...s, meals: s.meals.map((m) => (m.date === MONDAY ? { ...m, dishIds: ['tamago_udon'] } : m)) }, 'person');
    expect(screen.queryByRole('slider', { name: '今夜のごはん' })).toBeNull();
    expect(sheet('person').querySelector('.rice-g')?.textContent).toBe('0.9人前');
    press('盛りつけ', sheet('person'));
    expect([...sheet('plate').querySelectorAll('.bowl-g')].map((b) => b.textContent)).toEqual(['0.9人前', '1.0人前', '0.7人前', '0.5人前']);
  });

  it('目のしるしで、数字を隠せる（もう一度押すと出る）', () => {
    open(family({ ママ: mamaBody }), 'person');
    const page = sheet('person');
    const eye = () => within(page).getByRole('button', { name: '数字を出す' });
    expect(eye().getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(eye());
    expect(savedBody().quiet).toBe(true);
    expect(eye().getAttribute('aria-pressed')).toBe('false');
    expect(visible(page)).not.toMatch(/kcal|kg/);
    expect(page.querySelector('.day-now')).toBeNull();
    fireEvent.click(eye());
    expect(savedBody()).not.toHaveProperty('quiet');
    expect(page.querySelector('.day-now')).toBeTruthy();
  });

  it('今週の7日：過ぎた日は見直せる。まだ来ていない日は押せない', () => {
    const s = { ...family({ ママ: { ...mamaBody, usual: { lunch: { foods: ['udon'] } } } }), today: WEDNESDAY };
    open(s, 'person', 10);
    const days = [...sheet('person').querySelectorAll<HTMLButtonElement>('.day-dot')];
    expect(days.map((d) => d.disabled)).toEqual([false, false, false, true, true, true, true]);
    expect(days[2].getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(days[0]);
    expect(days[0].getAttribute('aria-pressed')).toBe('true');
    // 過ぎた日は、ぜんぶ食べた分。今夜のごはんは出さない
    expect(sheet('person').querySelector('.is-ahead')).toBeNull();
    expect(sheet('person').querySelector('.rice-card')).toBeNull();
    fireEvent.click(slot('昼'));
    expect(within(dialog() as HTMLElement).getByRole('button', { name: 'この日' })).toBeTruthy();
  });

  it('見出しの丸で、家族を切りかえる。自分の丸は設定', () => {
    open(family({ ママ: mamaBody, パパ: papaBody, はると: kidBody }), 'person');
    press('パパ', sheet('person'));
    expect(window.location.hash).toBe('#person');
    expect(sheet('person').querySelector('.who-pill')?.textContent).toContain('パパ');
    press('はると', sheet('person'));
    expect(sheet('person').querySelector('.day-now')).toBeNull();
    press('はるとの設定', sheet('person'));
    expect(sheet('person-set').querySelector('.set-tab[aria-pressed="true"]')?.textContent).toBe('からだ');
    press('戻る', sheet('person-set'));
    expect(sheet('person').querySelector('.who-pill')?.textContent).toContain('はると');
    press('戻る', sheet('person'));
    expect(window.location.hash).toBe('#talk');
  });

  it('選ぶ画面は、Escape・スマホの［戻る］・うしろを押すと、それだけが閉じる。フォーカスは元のボタンへ', () => {
    open(family({ ママ: mamaBody }), 'person');
    const lunch = slot('昼');
    lunch.focus();
    fireEvent.click(lunch);
    expect(document.activeElement?.textContent).toBe('昼');
    fireEvent.keyDown(document.activeElement as Element, { key: 'Escape' });
    expect(dialog()).toBeNull();
    expect(window.location.hash).toBe('#person');
    expect(document.activeElement).toBe(slot('昼'));
    fireEvent.click(slot('昼'));
    flush(() => {
      expect(pressBack()).toBe(true);
    });
    expect(dialog()).toBeNull();
    expect(window.location.hash).toBe('#person');
    fireEvent.click(slot('昼'));
    fireEvent.click(document.querySelector('.pick-back') as Element);
    expect(dialog()).toBeNull();
    // 開いているあいだ、うしろの画面には触れない
    fireEvent.click(slot('昼'));
    expect(sheet('person').querySelector('.slots')?.closest('[inert]')).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------

describe('盛りつけと、トークの帯', () => {
  it('フライパンの分け方と、1人ずつのごはん。欠席の人は入れない', () => {
    const s = family({ ママ: mamaBody, パパ: papaBody });
    const papa = s.household.members.find((m) => m.nickname === 'パパ') as Member;
    const out = { ...s, meals: s.meals.map((m) => (m.date === MONDAY ? { ...m, absentMemberIds: [papa.id] } : m)) };
    const first = open(s);
    fireEvent.click(strip().querySelector('.people-plate') as Element);
    const plating = platingOn(s, defaultCatalog, s.meals[0])!;
    const page = sheet('plate');
    expect(page.querySelectorAll('.pan-part')).toHaveLength(4);
    expect([...page.querySelectorAll('.bowl-g')].map((b) => b.textContent)).toEqual(plating.plates.map((p) => `${p.rice}g`));
    expect(page.querySelector('.go')?.textContent).toBe(`${plating.go}合`);
    expect(page.querySelector('.pan svg')?.getAttribute('aria-label')).toMatch(/^ママ \d+%、パパ \d+%、はると \d+%、ゆい \d+%$/);
    press('戻る', page);
    expect(window.location.hash).toBe('#talk');
    first.unmount();

    open(out);
    expect(one('パパ').getAttribute('aria-label')).toBe('パパ、夕食なし、きょう0%');
    expect(one('パパ').className).toContain('is-out');
    fireEvent.click(strip().querySelector('.people-plate') as Element);
    expect(sheet('plate').querySelectorAll('.pan-part')).toHaveLength(3);
  });

  it('夕食も買い物もない日は、体に合わせた人がいるときだけ、家族の列を出す', () => {
    const empty = (s: AppState) => ({ ...s, meals: [], shopping: [] });
    const first = open(empty(demo()));
    expect(strip()).toBeNull();
    first.unmount();
    open(empty(family({ ママ: mamaBody })));
    expect(strip().querySelector('.strip-meal')).toBeNull();
    expect(people()).toHaveLength(4);
    expect(strip().querySelector('.people-plate')).toBeNull();
  });

  it('料理モードの最後は、今夜の盛りつけ', () => {
    const s = family({ ママ: mamaBody });
    open({ ...s, meals: s.meals.map((m) => (m.date === MONDAY ? { ...m, dishIds: ['tamago_udon'] } : m)) }, 'cook');
    const cook = document.querySelector('.cook') as HTMLElement;
    press('作りはじめる', cook);
    while (within(cook).queryByRole('button', { name: '次へ' })) press('次へ', cook);
    press('できた', cook);
    expect(cook.querySelector('.cook-text')?.textContent).toBe('できあがり');
    expect(cook.querySelectorAll('.pan-part')).toHaveLength(4);
    expect(within(cook).getByRole('button', { name: '作った' })).toBeTruthy();
  });

  it('家族と設定の行：押すと本人の画面。えんぴつで直しても、体の記録は残る', () => {
    open(family({ ママ: { ...mamaBody, goal: 'slim' } }), 'household');
    const card = () => [...document.querySelectorAll<HTMLElement>('.member-card')].find((c) => c.querySelector('.member-name')?.textContent === 'ママ') as HTMLElement;
    expect(card().textContent).toContain('目的：ダイエット');
    press('直す', card());
    press('保存する', sheet('household'));
    expect(isPersonal(saved().household.members[0])).toBe(true);
    fireEvent.click(card().querySelector('.member-open') as Element);
    expect(window.location.hash).toBe('#person');
    press('戻る', sheet('person'));
    expect(window.location.hash).toBe('#household');
  });
});

// ---------------------------------------------------------------------------

describe('文字を増やさない', () => {
  const full = () =>
    family({
      ママ: { ...mamaBody, goal: 'slim', window: { start: 12, hours: 8 }, usual: { lunch: { foods: ['udon'] }, snack: { foods: ['yogurt'] } } },
      パパ: papaBody,
      はると: kidBody,
    });

  it('本人の画面・設定の4つの札・盛りつけに、説明の文を置かない（字の数にも上限）', () => {
    open(full(), 'person', 14);
    const count = (root: Element, max: number, what: string) => {
      const text = visible(root);
      expect(text, what).not.toMatch(/[。！？]/);
      expect(text.length, `${what}：${text}`).toBeLessThanOrEqual(max);
    };
    count(sheet('person'), 110, '本人の画面');
    press('ママの設定');
    const set = sheet('person-set');
    count(set, 55, '目的');
    tab('からだ');
    count(set, 70, 'からだ');
    tab('時間');
    count(set, 60, '時間');
    tab('アレルギー');
    // 29品目の名前と、共通の部分
    count(set, 140, 'アレルギー');
    press('決める', set);
    press('盛りつけ', sheet('person'));
    count(sheet('plate'), 40, '盛りつけ');
  });

  it('家族と設定の行は、名前と、除外の札だけ（年代や役割は、読み上げにだけ残す）', () => {
    open(full(), 'household');
    const rows = [...document.querySelectorAll('.member-card')];
    expect(rows.map((r) => visible(r))).toEqual(['マ', 'パ', 'は卵', 'ゆ']);
    expect(rows[2].textContent).toContain('小学生');
    expect(rows[2].textContent).toContain('除外：卵');
  });

  it('トークの帯の家族の列は、数と単位だけ', () => {
    open(full());
    expect(visible(strip().querySelector('.strip-people') as Element)).toMatch(/^[\d.]+合マ\d+gパ\d+gは\d+gゆ\d+g$/);
  });
});
