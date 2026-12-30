// @vitest-environment jsdom
// 体に合わせる（パーソナル）の画面：家族の列、目的・からだ・時間・アレルギーの設定、本人の画面（きょうの輪）、盛りつけ。
// 計算の中身は engine/body.test.ts と engine/intake.test.ts、色と形は cssRules.test.ts で確かめる。
import { act as flush, fireEvent, render, screen, within } from '@testing-library/react';
import type { AppState, Body, Member } from '../engine';
import { addDays, applyAction, createInitialState, extrasOn, findDish, isPersonal, personDay, platingOn, targetOf } from '../engine';
import { ALLERGENS, DEMO_ONBOARDING, defaultCatalog } from '../data';
import { pressBack } from '../device/back';
import { App } from './App';
import { arcPath, hourAngle, pointAt, ringDash, wedgePath } from './arc';
import { homeKey } from './osusume';
import { SET_TABS, allergenShort, eatsWithUs, guessSex, hourText, japanHour, kcalText, keepExclusions, kgText, marksOf, peopleOf, ringOf, slotArt, slotNames } from './personal';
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
/** 食べた物の画面で、選んである物。 */
const chosen = (root: HTMLElement) => [...root.querySelectorAll('.food-tile[aria-pressed="true"]')].map((b) => b.textContent);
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
    expect(homeKey(withBody({ ...mamaBody, checked: true, sizeOn: MONDAY, slimKg: 60 }))).toBe(homeKey(s));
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

  it('年齢は、区分の上限（小学生の12歳・中高生の18歳）で止まらない。区分も合わせて直す', () => {
    const s = family({ はると: { ...kidBody, age: 12, sizeOn: addDays(MONDAY, -200) } });
    const first = open(s);
    // 半年たったら、身長と体重を見てもらう
    expect(one('はると').querySelector('.ask-dot')).toBeTruthy();
    fireEvent.click(one('はると'));
    expect(sheet('person').querySelector('.side--left .ask-dot')).toBeTruthy();
    press('体重、確かめることがあります', sheet('person'));
    const set = sheet('person-set');
    const age = () => within(set).getByRole('group', { name: '年齢' });
    press('増やす', age());
    expect(age().textContent).toContain('13歳');
    slide('身長', 150);
    press('決める', set);
    const kid = () => saved().household.members[2];
    expect(kid()).toMatchObject({ ageBand: 'teen', role: 'child', body: { age: 13, heightCm: 150, sizeOn: MONDAY } });
    expect(sheet('person').querySelector('.ask-dot')).toBeNull();
    first.unmount();
    // 18歳をこえたら大人（続柄は子どものまま）。目的と時間の札も出る
    open(family({ はると: { ...kidBody, age: 17, heightCm: 170, weightKg: 60 } }, { ...s, household: { ...s.household, members: s.household.members.map((m) => (m.nickname === 'はると' ? { ...m, ageBand: 'teen' } : m)) } }), 'person');
    press('はるとの設定');
    press('増やす', within(sheet('person-set')).getByRole('group', { name: '年齢' }));
    press('増やす', within(sheet('person-set')).getByRole('group', { name: '年齢' }));
    expect(sheet('person-set').querySelectorAll('.set-tab')).toHaveLength(4);
    press('決める');
    expect(kid()).toMatchObject({ ageBand: 'adult', role: 'child', body: { age: 19 } });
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

  it('ダイエットが終わっても、もう買ってある献立は替えない（量だけ直す）。目的を自分で選び直したら、作り直す', () => {
    const s = family({ ママ: { ...mamaBody, weightKg: 49, goal: 'slim' } });
    const first = open(s, 'person');
    press('体重 49.0kg');
    slide('体重', 47);
    press('記録', dialog() as HTMLElement);
    const dishes = (st: AppState) => st.meals.map((m) => m.dishIds.join('+'));
    expect(savedBody().goal).toBe('keep');
    expect(dishes(saved())).toEqual(dishes(s));
    expect(saved().meals[1].servings).toBeGreaterThan(s.meals[1].servings);
    expect(saved().chat).toHaveLength(s.chat.length);
    expect(toast()).toBe('目的は「いまのまま」に戻しました。ママに合わせました。');
    first.unmount();
    // 設定で、やせた体重を入れたときも同じ
    open(s, 'person');
    press('ママの設定');
    tab('からだ');
    slide('体重', 47);
    press('決める');
    expect(savedBody().goal).toBe('keep');
    expect(dishes(saved())).toEqual(dishes(s));
  });

  it('筋トレ（たんぱく質が増える）も、はじめに1度だけ確かめる。答えは覚えておく', () => {
    const set = setting(mamaBody);
    pick('筋トレ', set);
    expect(dialog()?.textContent).toContain('腎臓病');
    press('あてはまらない');
    press('決める', set);
    expect(savedBody()).toMatchObject({ goal: 'build', checked: true });
    expect(dialog()).toBeNull();
    // やめて、また選んでも、もう聞かない
    press('ママの設定');
    pick('いまのまま');
    press('決める');
    press('ママの設定');
    pick('筋トレ');
    expect(dialog()).toBeNull();
  });

  it('前の版で、確かめずに筋トレを選んだ人には、本人の画面で確かめる。閉じたら、次に開いたときにまた聞く', () => {
    const s = family({ ママ: { ...mamaBody, goal: 'build' } });
    const first = open(s);
    expect(one('ママ').getAttribute('aria-label')).toMatch(/、きょう0%、確かめることがあります$/);
    expect(one('ママ').querySelector('.ask-dot')).toBeTruthy();
    expect(one('パパ').querySelector('.ask-dot')).toBeNull();
    fireEvent.click(one('ママ'));
    expect(dialog()?.textContent).toContain('はじめる前に');
    press('閉じる', dialog() as HTMLElement);
    expect(dialog()).toBeNull();
    expect(savedBody()).not.toHaveProperty('checked');
    press('戻る', sheet('person'));
    fireEvent.click(one('ママ'));
    press('あてはまらない');
    expect(savedBody()).toMatchObject({ goal: 'build', checked: true });
    expect(toast()).toBe('');
    press('戻る', sheet('person'));
    expect(one('ママ').querySelector('.ask-dot')).toBeNull();
    first.unmount();
    // あてはまる人が「やめておく」を押したら、目的を戻す（献立は替えない）
    open(s, 'person');
    expect(sheet('person').querySelector('.sheet-body')?.hasAttribute('inert')).toBe(true);
    press('やめておく');
    expect(savedBody()).toMatchObject({ goal: 'keep' });
    expect(dialog()).toBeNull();
    // ひとりでに開いた札なので、フォーカスは、下の画面の見出しへ
    expect(document.activeElement).toBe(sheet('person').querySelector('.sheet-title'));
    expect(saved().meals.map((m) => m.dishIds)).toEqual(s.meals.map((m) => m.dishIds));
  });

  it('めやすの線は、ダイエットをはじめたときの体重から。健康な体重の下限より下には引かない', () => {
    const weights = [{ date: '2026-05-01', kg: 50.5 }, { date: '2026-11-02', kg: 58 }];
    const line = (body: Body) => {
      const { unmount } = open(family({ ママ: body }), 'person');
      press(/^体重 /);
      const text = (dialog() as HTMLElement).querySelector('.weight-line')?.getAttribute('aria-label') ?? '';
      unmount();
      return Number(text.match(/めやす([\d.]+)kg/)?.[1]);
    };
    const tall: Body = { ...mamaBody, heightCm: 165, weightKg: 58, weights, goal: 'slim' };
    // 58kg の3%減。前にやせていたときの記録（50.5kg）からは引かない
    expect(line(tall)).toBe(56.3);
    expect(line({ ...tall, slimKg: 58 })).toBe(56.3);
    // 165cm の下限は 50.4kg
    expect(line({ ...tall, weightKg: 51.5, slimKg: 51.5, weights: [{ date: '2026-11-02', kg: 51.5 }] })).toBeGreaterThanOrEqual(50.3);
  });

  it('妊娠・授乳の人には、いまの時期を、いつも見せる。4週間たったら、押すだけで直せる札を出す', () => {
    const s = family({ ママ: { ...mamaBody, age: 31, care: 'early', careOn: addDays(MONDAY, -28) } });
    open(s);
    expect(one('ママ').querySelector('.ask-dot')).toBeTruthy();
    fireEvent.click(one('ママ'));
    const page = sheet('person');
    const ask = () => within(page).queryByRole('group', { name: 'いまの時期' });
    expect(within(page).getByRole('button', { name: '妊娠初期' })).toBeTruthy();
    const target = () => Number(page.querySelector('.day-of')?.textContent?.replace(/\D/g, ''));
    const early = target();
    press('後期', ask() as HTMLElement);
    expect(savedBody()).toMatchObject({ care: 'late', careOn: MONDAY });
    expect(target()).toBeGreaterThan(early);
    expect(ask()).toBeNull();
    // 押した札が消えても、フォーカスは、いまの時期の名前にある
    expect(document.activeElement?.textContent).toBe('妊娠後期');
    expect(toast()).toBe('');
    // 札の名前を押すと、からだの設定
    press('妊娠後期', page);
    expect(sheet('person-set').querySelector('.set-tab[aria-pressed="true"]')?.textContent).toBe('からだ');
    // 時期を変えずに決めても、選んだ日はそのまま
    press('決める', sheet('person-set'));
    expect(savedBody()).toMatchObject({ care: 'late', careOn: MONDAY });
    press('戻る', sheet('person'));
    expect(one('ママ').querySelector('.ask-dot')).toBeNull();
  });

  it('いまの時期は、変わっていなくても1回押す。「なし」にすれば、もう聞かない', () => {
    const s = family({ ママ: { ...mamaBody, age: 31, care: 'mid', careOn: addDays(MONDAY, -30) } });
    const first = open(s, 'person');
    press('中期');
    expect(savedBody()).toMatchObject({ care: 'mid', careOn: MONDAY });
    first.unmount();
    open(s, 'person');
    press('なし');
    expect(savedBody()).not.toHaveProperty('care');
    expect(savedBody()).not.toHaveProperty('careOn');
    expect(sheet('person').querySelector('.care-now')).toBeNull();
    expect(sheet('person').querySelector('.care-ask')).toBeNull();
    expect(document.activeElement).toBe(sheet('person').querySelector('.sheet-title'));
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

  describe('［決める］を押さずに離れても、足した物は消えない', () => {
    const egg = { type: 'allergen', id: 'egg' };
    const start = (s = family({ ママ: { ...mamaBody } })) => {
      const r = open(s, 'person');
      press('ママの設定');
      tab('アレルギー');
      return r;
    };
    const mine = () => saved().household.members[0].exclusions;

    it.each<[string, () => void]>([
      ['［戻る］', () => press('戻る', sheet('person-set'))],
      ['スマホの［戻る］', () => flush(() => void pressBack())],
      ['下のメニュー', () => press('買い物リスト', document.querySelector('.menu') as HTMLElement)],
      ['画面の名前', () => flush(() => {
        window.location.hash = 'week';
        window.dispatchEvent(new HashChangeEvent('hashchange'));
      })],
    ])('%s', (_, leave) => {
      start();
      press('卵', sheet('person-set'));
      expect(mine()).toEqual([]);
      leave();
      expect(sheet('person-set')).toBeNull();
      expect(mine()).toEqual([egg]);
      expect(toast()).toMatch(/^アレルギーを保存しました。/);
    });

    it('当たる料理の日は、その日だけ替える。目的やからだは、［決める］を押すまで変えない', () => {
      const s = family({ ママ: mamaBody });
      start(s);
      press('さば', sheet('person-set'));
      tab('からだ');
      slide('体重', 70);
      press('戻る', sheet('person-set'));
      expect(mine()).toEqual([{ type: 'allergen', id: 'mackerel' }]);
      expect(savedBody().weightKg).toBe(58);
      expect(saved().meals[0].dishIds).not.toEqual(s.meals[0].dishIds);
      expect(saved().meals[1].dishIds).toEqual(s.meals[1].dishIds);
      expect(toast()).toMatch(/^アレルギーを保存しました。11\/9\(月\)は、家族の変更に合わせて作り直しました。/);
    });

    it('まだ体を入れていない人も同じ', () => {
      open(demo());
      fireEvent.click(one('ママ'));
      press('つぎへ');
      press('つぎへ');
      press('つぎへ');
      press('卵', sheet('person-set'));
      press('戻る', sheet('person-set'));
      expect(mine()).toEqual([egg]);
      expect(savedBody()).toBeUndefined();
    });

    it('押して、もう一度押したら、何も変わらない。［決める］なら、これまでどおり', () => {
      start();
      press('卵', sheet('person-set'));
      press('卵', sheet('person-set'));
      press('戻る', sheet('person-set'));
      expect(mine()).toEqual([]);
      expect(toast()).toBe('');
      press('ママの設定');
      tab('アレルギー');
      press('乳', sheet('person-set'));
      press('決める', sheet('person-set'));
      expect(mine()).toEqual([{ type: 'allergen', id: 'milk' }]);
      expect(toast()).toMatch(/^ママに合わせました。/);
    });

    it('外した物は、［決める］を押すまで、除いたまま（危ない方へは、だまって変えない）', () => {
      const s = family({ ママ: mamaBody });
      const with2 = { ...s, household: { ...s.household, members: s.household.members.map((m) => (m.nickname === 'ママ' ? { ...m, exclusions: [egg, { type: 'text', text: 'パクチー' }] as Member['exclusions'] } : m)) } };
      start(with2);
      press('卵', sheet('person-set'));
      press('戻る', sheet('person-set'));
      expect(mine()).toEqual([egg, { type: 'text', text: 'パクチー' }]);
      expect(toast()).toBe('卵は、除いたままです。変えるときは、［決める］を押してください。');
      press('ママの設定');
      tab('アレルギー');
      press('卵', sheet('person-set'));
      press('決める', sheet('person-set'));
      expect(mine()).toEqual([{ type: 'text', text: 'パクチー' }]);
    });

    it('設定の途中で、ほかのアプリへ移ったら、その場で保存する（そのまま閉じられても残る）。戻って外せば、もとどおり', () => {
      start();
      const hide = (state: 'hidden' | 'visible') => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
        fireEvent(document, new Event('visibilitychange'));
      };
      try {
        press('卵', sheet('person-set'));
        hide('hidden');
        expect(mine()).toEqual([egg]);
        expect(toast()).toBe('');
        hide('visible');
        // 画面は、選んでいる途中のまま
        expect(within(sheet('person-set')).getByRole('button', { name: '卵' }).getAttribute('aria-pressed')).toBe('true');
        press('卵', sheet('person-set'));
        press('乳', sheet('person-set'));
        press('戻る', sheet('person-set'));
        expect(mine()).toEqual([{ type: 'allergen', id: 'milk' }]);
        expect(toast()).toMatch(/^アレルギーを保存しました。/);
      } finally {
        Reflect.deleteProperty(document, 'visibilityState');
      }
    });

    it('除外の足し方：ほかの所で足した物は残す。［重い］は、付けたら残し、外しただけでは消さない', () => {
      const a = (id: string, severe?: boolean) => ({ type: 'allergen', id, ...(severe ? { severe } : {}) }) as Member['exclusions'][number];
      const keep = (stored: Member['exclusions'], base: Member['exclusions'], value: Member['exclusions'], early: Member['exclusions'] = []) => keepExclusions(stored, { base, value, early });
      expect(keep([a('milk')], [], [a('egg')]).exclusions).toEqual([a('milk'), a('egg')]);
      expect(keep([a('egg')], [a('egg')], [a('egg', true)]).exclusions).toEqual([a('egg', true)]);
      expect(keep([a('egg', true)], [a('egg', true)], [a('egg')])).toMatchObject({ exclusions: [a('egg', true)], added: [], dropped: [a('egg', true)] });
      expect(keep([a('egg')], [a('egg')], [])).toMatchObject({ exclusions: [a('egg')], added: [], dropped: [a('egg')] });
      // 先に保存した物は、外せばもとに戻る
      expect(keep([a('egg'), a('milk')], [], [], [a('egg')])).toEqual({ exclusions: [a('milk')], added: [], dropped: [] });
    });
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
    expect(savedBody().usual).toEqual({ lunch: { foods: ['udon'], from: MONDAY } });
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
    // いつもの物は、別の食事を押すと入れ替わる
    press('ラーメン', d);
    expect(chosen(d)).toEqual(['ラーメン']);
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
    press('ラーメン', d);
    press('決める', d);
    expect(savedBody().log).toEqual({ [MONDAY]: { dinner: { foods: ['ramen'] } } });
    // もう作って食べる時刻なので、作る量は変えない
    expect(saved().meals[0].absentMemberIds).toEqual([]);
    expect(toast()).toBe('');
  });

  it('はじめから選んである献立は、別の食事を押すと入れ替わる（足した2食分にならない）。両方食べた日は、もう一度押す', () => {
    open(family({ ママ: mamaBody }), 'person', 20.5);
    fireEvent.click(slot('夕'));
    const d = dialog() as HTMLElement;
    const kcal = () => Number(d.querySelector('.pick-sum b')?.textContent?.replace(',', ''));
    const plan = kcal();
    expect(chosen(d)).toEqual(['献立']);
    press('ラーメン', d);
    expect(chosen(d)).toEqual(['ラーメン']);
    const ramen = kcal();
    // 押しまちがいを取り消すと、献立に戻る
    press('ラーメン', d);
    expect(chosen(d)).toEqual(['献立']);
    press('ラーメン', d);
    press('献立', d);
    expect(chosen(d)).toEqual(['献立', 'ラーメン']);
    expect(Math.abs(kcal() - plan - ramen)).toBeLessThanOrEqual(10);
    // サラダや飲み物は、献立に足す
    press('食べない', d);
    expect(chosen(d)).toEqual(['食べない']);
    press('食べない', d);
    press('献立', d);
    press('サラダ', d);
    expect(chosen(d)).toEqual(['献立', 'サラダ']);
    // 両方食べた日を開き直したときは、そのまま足せる
    press('ラーメン', d);
    press('決める', d);
    expect(savedBody().log?.[MONDAY]?.dinner?.foods).toEqual(['plan', 'salad', 'ramen']);
    fireEvent.click(slot('夕'));
    press('丼');
    expect(chosen(dialog() as HTMLElement)).toEqual(['献立', 'ラーメン', '丼', 'サラダ']);
  });

  it('献立の夕食も、少なめ・多めで、食べた量が変わる', () => {
    open(family({ ママ: mamaBody }), 'person', 20.5);
    const eaten = () => Number(sheet('person').querySelector('.day-now')?.textContent?.replace(/\D/g, ''));
    const usual = eaten();
    fireEvent.click(slot('夕'));
    press('多め');
    press('決める');
    expect(savedBody().log).toEqual({ [MONDAY]: { dinner: { foods: ['plan'], size: 'l' } } });
    expect(eaten() / usual).toBeCloseTo(1.5, 1);
  });

  it('食べる時間に朝が入らない人も、食べた朝を記録できる（その日だけ。「いつも」は出さない）', () => {
    open(family({ ママ: { ...mamaBody, goal: 'slim', window: { start: 12, hours: 8 } } }), 'person', 10);
    expect(slot('朝').getAttribute('aria-label')).toBe('朝、食べない時間');
    fireEvent.click(slot('朝'));
    const d = dialog() as HTMLElement;
    expect(within(d).queryByRole('button', { name: 'いつも' })).toBeNull();
    press('パン', d);
    const bread = Number(d.querySelector('.pick-sum b')?.textContent);
    expect(bread).toBeGreaterThan(100);
    press('決める', d);
    expect(savedBody().log).toEqual({ [MONDAY]: { breakfast: { foods: ['toast'] } } });
    expect(savedBody().usual).toBeUndefined();
    expect(slot('朝').getAttribute('aria-label')).toBe(`朝、パン、${bread}kcal`);
  });

  it('「いつも」を変えても、過ぎた日は変わらない', () => {
    const s = { ...family({ ママ: { ...mamaBody, usual: { lunch: { foods: ['bento'] } } } }), today: WEDNESDAY };
    const first = open(s, 'person', 14);
    const monday = () => fireEvent.click(sheet('person').querySelectorAll('.day-dot')[0]);
    monday();
    const before = slot('昼').getAttribute('aria-label');
    expect(before).toContain('弁当');
    first.unmount();
    open(s, 'person', 14);
    fireEvent.click(slot('昼'));
    const d = dialog() as HTMLElement;
    press('ラーメン', d);
    press('いつも', d);
    press('決める', d);
    expect(savedBody().usual).toEqual({ lunch: { foods: ['ramen'], from: WEDNESDAY } });
    expect(slot('昼').getAttribute('aria-label')).toContain('ラーメン');
    monday();
    expect(slot('昼').getAttribute('aria-label')).toBe(before);
  });

  it('今夜の夕食を「食べない」にすると、作る量・買い物・盛りつけから外れる。献立に戻すと、もとどおり', () => {
    const s = family({ ママ: mamaBody });
    open(s, 'person');
    fireEvent.click(slot('夕'));
    press('食べない');
    press('決める');
    expect(toast()).toBe('今夜の夕食から、ママの分を減らしました。');
    expect(slot('夕').getAttribute('aria-label')).toBe('夕、食べない');
    const out = saved();
    expect(out.meals[0].absentMemberIds).toEqual([out.household.members[0].id]);
    expect(out.meals[0].servings).toBeLessThan(s.meals[0].servings);
    expect(out.shopping).not.toEqual(s.shopping);
    expect(out.chat).toHaveLength(s.chat.length);
    press('戻る', sheet('person'));
    expect(one('ママ').getAttribute('aria-label')).toBe('ママ、夕食なし、きょう0%');
    fireEvent.click(one('ママ'));
    fireEvent.click(slot('夕'));
    press('献立');
    press('決める');
    expect(toast()).toBe('今夜の夕食に、ママの分を戻しました。');
    expect(saved().meals.map(({ changedBy: _, ...m }) => m)).toEqual(s.meals.map(({ changedBy: _, ...m }) => m));
    expect(saved().shopping).toEqual(s.shopping);
    expect(savedBody().log).toBeUndefined();
    expect(slot('夕').className).toContain('is-ahead');
  });

  it('家で食べる昼の量は、その人の体に合わせて作る。いつもの昼が変わったら、買い物も直す', () => {
    const base = createInitialState({ ...DEMO_ONBOARDING, extras: { ...DEMO_ONBOARDING.extras, meals: 'three', lunchStyle: 'home', lunchCount: 4 } }, defaultCatalog, MONDAY);
    const s = family({ ママ: mamaBody, パパ: { ...papaBody, goal: 'build', activity: 'high', checked: true } }, base);
    const lunch = (st: AppState, date = MONDAY) => extrasOn(st.household, defaultCatalog, date).find((x) => x.slot === 'lunch')!;
    const first = open(s, 'person', 14);
    const kcal = () => Number(slot('昼').getAttribute('aria-label')?.match(/、([\d,]+)kcal/)?.[1].replace(',', ''));
    const mama = kcal();
    press('パパ', sheet('person'));
    expect(kcal()).toBeGreaterThan(mama * 1.3);
    first.unmount();
    open(s, 'person', 14);
    const before = lunch(saved()).servings;
    fireEvent.click(slot('昼'));
    press('丼');
    press('いつも');
    press('決める');
    expect(lunch(saved(), addDays(MONDAY, 1)).people).toBe(4);
    expect(lunch(saved(), addDays(MONDAY, 1)).servings).not.toBe(before);
    expect(saved().shopping).not.toEqual(s.shopping);
    expect(saved().meals).toEqual(s.meals);
    expect(toast()).toBe('');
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

  it('しばらくたって、いまの時期を聞く札が出ているときも、短い言葉だけ', () => {
    open(family({ ママ: { ...mamaBody, age: 31, care: 'nursing', careOn: addDays(MONDAY, -84) } }), 'person', 14);
    const text = visible(sheet('person'));
    expect(text).toContain('いまの時期初期中期後期授乳なし');
    expect(text).not.toMatch(/[。！？]/);
    expect(text.length, text).toBeLessThanOrEqual(110);
    expect(visible(sheet('person').querySelector('.care-now') as Element)).toBe('授乳中');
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
