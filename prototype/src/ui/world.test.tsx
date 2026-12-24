// @vitest-environment jsdom
// 世界の料理（国をえらぶ）と料理パスポートの画面。どの国の料理がいつ入るか・スタンプの数え方は、エンジンの側
// （acceptance/country.test.ts）で確かめる。ここでは、札・言い方・押したときに何が変わって、どの画面に移るかを確かめる。
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { Action, AppState, CountryId, MealRecord, OnboardingInput, Weekday } from '../engine';
import { COUNTRIES, COUNTRY_LABEL, applyAction, countryDishes, createInitialState, findDish, formatJa, nextStamp, planDishDate, recipeOfDish } from '../engine';
import { DEMO_ONBOARDING, defaultCatalog } from '../data';
import { App } from './App';
import { STORAGE_KEY } from './storage';
import {
  COUNTRY_FACE,
  countriesText,
  countryChoices,
  countryDays,
  fewDishesNote,
  newStamps,
  shortDishName,
  stampDate,
  stampToast,
  worldText,
  worldToast,
} from './world';

const MONDAY = '2026-11-09';
const todayFn = () => MONDAY;

const demo = (input: OnboardingInput = DEMO_ONBOARDING) => createInitialState(input, defaultCatalog, MONDAY);
const act = (s: AppState, a: Action) => applyAction(s, defaultCatalog, a).state;
const nameOf = (s: AppState, id: string) => findDish(s, defaultCatalog, id)?.name ?? id;

/** 作った記録（日付と主菜）。 */
const cooked = (rows: readonly (readonly [string, string])[]): MealRecord[] =>
  rows.map(([date, id]) => ({ date, dishIds: [id], status: 'cooked', reactions: [] }));

function open(s: AppState, hash = '') {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  window.location.hash = hash;
  return render(<App todayFn={todayFn} />);
}

const saved = () => JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null') as AppState;
const sheet = (id: string) => document.querySelector(`[data-sheet="${id}"]`) as HTMLElement;
const toast = () => document.querySelector('.toast-region')?.textContent ?? '';
const land = (name: string) => within(sheet('world')).getByRole('button', { name: new RegExp(`^${name}`) }) as HTMLButtonElement;
const picked = () => [...sheet('world').querySelectorAll('.land[aria-pressed="true"] .land-name')].map((e) => e.textContent);
const stamp = (c: CountryId) => sheet('passport').querySelector(`.stamp[data-country="${c}"]`) as HTMLElement;

beforeEach(() => {
  window.localStorage.clear();
  window.location.hash = '';
});

describe('言い方', () => {
  it('国の名前の並べ方：2つは「と」、3つは「・」、4つからは数で言う', () => {
    expect(countriesText([])).toBe('');
    expect(countriesText(['kr'])).toBe('韓国');
    expect(countriesText(['th', 'vn'])).toBe('タイとベトナム');
    expect(countriesText(['th', 'in', 'vn'])).toBe('タイ・インド・ベトナム');
    expect(countriesText(['chu', 'kr', 'it', 'th'])).toBe('中国など4か国');
  });

  it('今の選び方：使っていなければ null', () => {
    expect(worldText({})).toBeNull();
    expect(worldText({ world: { countries: [], days: 1, access: 'near' } })).toBe('週に1日・おまかせ');
    expect(worldText({ world: { countries: ['th', 'vn'], days: 7, access: 'near' } })).toBe('1週間ぜんぶ・タイとベトナム');
  });

  it('短い料理の名前：かっこの中をとる。かっこだけの名前は、そのまま', () => {
    expect(shortDishName('かに玉（あんかけ）')).toBe('かに玉');
    expect(shortDishName('ほうれん草と豆腐のカレー（サグパニール風）')).toBe('ほうれん草と豆腐のカレー');
    expect(shortDishName('（なぞ）')).toBe('（なぞ）');
    // どの料理も、短い名前が空にならず、同じ画面で見分けられる
    const names = defaultCatalog.dishes.map((d) => shortDishName(d.name));
    expect(names.every((n) => n.trim().length > 0)).toBe(true);
  });

  it('料理が足りないときだけ、断りを出す', () => {
    const counts = [
      { country: 'kr' as const, count: 2 },
      { country: 'th' as const, count: 1 },
    ];
    const settings = { dinnerWeekdays: [1, 2, 3, 4, 5] as Weekday[], rakuPerWeek: 1 };
    expect(fewDishesNote(counts, ['kr'], 2, settings)).toBeNull();
    expect(fewDishesNote(counts, ['th'], 2, settings)).toBe('タイの料理は1品なので、ほかの日はいつもの料理になります。');
    // 1週間ぜんぶ：ラクする日を除いた4日に、3品では足りない（おまかせなら国の名前は言わない）
    expect(fewDishesNote(counts, [], 7, settings)).toBe('料理は3品なので、ほかの日はいつもの料理になります。');
    expect(fewDishesNote([{ country: 'kr', count: 0 }], [], 1, settings)).toBe('今の家族に出せる料理が、見つかりませんでした。');
  });

  it('献立を組んだあとの知らせ：どの日がどの国かを言う（4日からは、はじめの3日と日数）', () => {
    const s = demo();
    const withDays = (n: number): AppState => ({ ...s, meals: s.meals.map((m, i) => (i < n ? { ...m, country: COUNTRIES[i] } : m)) });
    expect(worldToast(withDays(0))).toBe('今の献立には入れられる日がないので、次の週の献立から入れます。');
    expect(worldToast(withDays(2))).toBe('11/9(月)は中国、11/10(火)は韓国の料理にしました。');
    expect(worldToast(withDays(4))).toBe('11/9(月)は中国、11/10(火)は韓国、11/11(水)はイタリアなど、4日を国の料理にしました。');
    // 作った日・みんな外で食べる日は数えない
    const everyone = s.household.members.map((m) => m.id);
    const two = withDays(2);
    expect(countryDays({ ...two, meals: two.meals.map((m, i) => (i === 0 ? { ...m, status: 'cooked' } : i === 1 ? { ...m, absentMemberIds: everyone } : m)) })).toEqual([]);
  });

  it('スタンプの知らせ：はじめての国のときだけ。最後の国なら「世界一周しました。」', () => {
    const s = demo();
    const one = { ...s, history: cooked([['2026-11-02', 'gyoza']]) };
    expect(newStamps(s, one, defaultCatalog)).toEqual(['chu']);
    expect(stampToast(['chu'], one, defaultCatalog)).toBe('料理パスポートに、中国のスタンプを押しました。あと6か国で、世界一周です。');
    const again = { ...s, history: cooked([['2026-11-02', 'gyoza'], ['2026-11-03', 'subuta']]) };
    expect(newStamps(one, again, defaultCatalog)).toEqual([]);
    // 和食・ラクする日の料理では押さない
    const wa = { ...one, history: [...one.history, ...cooked([['2026-11-04', 'shogayaki'], ['2026-11-05', 'shirasu_don']])] };
    expect(newStamps(one, wa, defaultCatalog)).toEqual([]);
    const all = { ...s, history: cooked(COUNTRIES.map((c, i) => [`2026-11-0${i + 1}`, COUNTRY_FACE[c]] as const)) };
    expect(stampToast(['vn'], all, defaultCatalog)).toBe('料理パスポートに、ベトナムのスタンプを押しました。世界一周しました。');
    expect(stampDate('2026-12-05')).toBe('12/5');
  });
});

describe('国の札（countryChoices）', () => {
  it('決まった順に7か国。札の料理は、その国の、家族に出せる主菜', () => {
    const s = demo();
    const choices = countryChoices(s, defaultCatalog);
    expect(choices.map((c) => c.country)).toEqual([...COUNTRIES]);
    for (const c of choices) {
      expect(c.near.length, c.label).toBeGreaterThan(0);
      expect(c.near.map((d) => d.id)).toContain(c.dish?.id);
      expect(c.dish?.genre).toBe(c.country);
      expect(c.near.every((d) => c.large.some((x) => x.id === d.id)), c.label).toBe(true);
    }
    // 除外のない家族では、札の料理は決まった代表の料理
    const free = countryChoices(demo({ ...DEMO_ONBOARDING, members: [{ nickname: 'わたし', ageBand: 'adult', role: 'parent', exclusions: [] }] }), defaultCatalog);
    for (const c of free) expect(c.dish?.id, c.label).toBe(COUNTRY_FACE[c.country]);
  });

  it('代表の料理は、その国の主菜で、近所のスーパーで買え、絵がある', () => {
    const solo = demo({ ...DEMO_ONBOARDING, members: [{ nickname: 'わたし', ageBand: 'adult', role: 'parent', exclusions: [] }] });
    for (const c of COUNTRIES) {
      const dish = defaultCatalog.dishById.get(COUNTRY_FACE[c])!;
      expect([dish.genre, dish.role]).toEqual([c, 'main']);
      expect(countryDishes(solo, defaultCatalog, c, { access: 'near' }).map((d) => d.id)).toContain(dish.id);
    }
  });
});

describe('世界の料理の画面', () => {
  it('今週の献立から開く。はじめは「おまかせ・週に1日・近所のスーパーだけ」で、選んだだけでは何も変わらない', () => {
    const s = demo();
    open(s, '#week');
    fireEvent.click(within(sheet('week')).getByRole('button', { name: /^世界の料理/ }));
    expect(window.location.hash).toBe('#world');
    expect(document.activeElement).toBe(document.querySelector('.sheet-title'));
    expect(picked()).toEqual(['おまかせ']);
    expect((screen.getByRole('radio', { name: '週に1日' }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole('radio', { name: '近所のスーパーだけ' }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(land('韓国'));
    fireEvent.click(land('インド'));
    expect(picked()).toEqual(['韓国', 'インド']);
    expect(saved().household.settings.world).toBeUndefined();
    expect(saved().meals.map((m) => m.dishIds)).toEqual(s.meals.map((m) => m.dishIds));
    // ［おまかせ］で、選んだ国をぜんぶ外す。もう一度押しても、1つずつ外せる
    fireEvent.click(land('おまかせ'));
    expect(picked()).toEqual(['おまかせ']);
    fireEvent.click(land('韓国'));
    fireEvent.click(land('韓国'));
    expect(picked()).toEqual(['おまかせ']);
    fireEvent.click(screen.getByRole('button', { name: '戻る' }));
    expect(sheet('week')).toBeTruthy();
    expect(saved().household.settings.world).toBeUndefined();
  });

  it('［この国で献立を組む］：設定に残し、選んだ数だけ国の料理の日にして、その日を見せる。買い物リストも変わる', () => {
    const s = demo();
    open(s, '#world');
    // 押した順ではなく、決まった順に保存する
    fireEvent.click(land('インド'));
    fireEvent.click(land('韓国'));
    fireEvent.click(screen.getByRole('radio', { name: '週に2日' }));
    fireEvent.click(screen.getByRole('button', { name: 'この国で献立を組む' }));
    const after = saved();
    expect(after.household.settings.world).toEqual({ countries: ['kr', 'in'], days: 2, access: 'near' });
    const days = countryDays(after);
    expect(days.map((d) => d.country).sort()).toEqual(['in', 'kr']);
    expect(toast()).toBe(worldToast(after));
    const week = sheet('week');
    for (const d of days) {
      const card = week.querySelector(`[data-date="${d.date}"]`) as HTMLElement;
      expect(within(card).getByText(`${COUNTRY_LABEL[d.country]}の日`)).toBeTruthy();
      expect(card.textContent).toContain(nameOf(after, after.meals.find((m) => m.date === d.date)!.dishIds[0]));
    }
    expect(week.contains(document.activeElement)).toBe(true);
    expect(after.shopping).not.toEqual(s.shopping);
    expect(within(week).getByRole('button', { name: /^世界の料理/ }).textContent).toContain('週に2日・韓国とインド');
  });

  it('使っているあいだは「今の選び方」を出し、［世界の料理をやめる］で、設定と国の料理の日がなくなる', () => {
    const s = demo();
    const on = act(
      { ...s, household: { ...s.household, settings: { ...s.household.settings, world: { countries: ['it'], days: 1, access: 'near' } } } },
      { type: 'regenerate_week', weekStart: MONDAY },
    );
    expect(countryDays(on)).toHaveLength(1);
    open(on, '#world');
    expect(picked()).toEqual(['イタリア']);
    expect(sheet('world').querySelector('.world-now')?.textContent).toContain('週に1日・イタリア');
    fireEvent.click(screen.getByRole('button', { name: '世界の料理をやめる' }));
    expect(saved().household.settings).not.toHaveProperty('world');
    expect(countryDays(saved())).toEqual([]);
    expect(toast()).toBe('世界の料理をやめました。献立も作り直しました。');
    expect(sheet('week')).toBeTruthy();
  });

  it('家族に合う料理のない国は、理由を書いて、選べないようにする。どの国にもなければ、組むボタンも押せない', () => {
    // 小麦・大豆・乳を避ける人がいる家族
    const s = demo();
    const strict: AppState = {
      ...s,
      household: {
        ...s.household,
        members: s.household.members.map((m, i) => (i === 0 ? { ...m, exclusions: [{ type: 'allergen' as const, id: 'wheat' as const }, { type: 'allergen' as const, id: 'soy' as const }, { type: 'allergen' as const, id: 'milk' as const }] } : m)),
      },
    };
    const choices = countryChoices(strict, defaultCatalog);
    const none = choices.filter((c) => c.near.length === 0);
    expect(none.length).toBeGreaterThan(0);
    open(strict, '#world');
    for (const c of none) {
      expect(land(c.label).disabled, c.label).toBe(true);
      expect(land(c.label).textContent).toContain('家族に合う料理がありません');
    }
    const apply = screen.getByRole('button', { name: 'おまかせで献立を組む' }) as HTMLButtonElement;
    expect(apply.disabled).toBe(none.length === COUNTRIES.length);
  });

  it('［大きめの店も］：ふえる料理の名前と数を書く。ふえなければ、そう書く', () => {
    const first = open(demo(), '#world');
    fireEvent.click(screen.getByRole('radio', { name: '大きめの店も' }));
    expect(sheet('world').textContent).toContain('今の家族に合う料理は、近所のスーパーだけのときと同じです。');
    first.unmount();
    window.localStorage.clear();

    const solo = demo({ ...DEMO_ONBOARDING, members: [{ nickname: 'わたし', ageBand: 'adult', role: 'parent', exclusions: [] }] });
    const choices = countryChoices(solo, defaultCatalog);
    const more = choices.flatMap((c) => c.large.filter((d) => !c.near.includes(d)));
    expect(more.length).toBeGreaterThan(0);
    open(solo, '#world');
    fireEvent.click(screen.getByRole('radio', { name: '大きめの店も' }));
    expect(sheet('world').textContent).toContain(`${shortDishName(more[0].name)}`);
    expect(sheet('world').textContent).toContain(`${more.length}品がふえます。大きめの店で買う材料を使います。`);
  });

  it('家族と設定の「好み」からも開ける（［戻る］で設定に戻る）', () => {
    open(demo(), '#household');
    fireEvent.click(within(sheet('household')).getByRole('button', { name: /^世界の料理/ }));
    expect(sheet('world')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '戻る' }));
    expect(sheet('household')).toBeTruthy();
  });
});

describe('料理パスポートの画面', () => {
  it('まだ作っていなければ、7つとも灰色。読み上げでも「まだ」と分かる', () => {
    open(demo(), '#passport');
    const list = screen.getByRole('list', { name: '国のスタンプ' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(COUNTRIES.length);
    expect(list.querySelectorAll('.is-done')).toHaveLength(0);
    expect(within(list).getAllByText('スタンプはまだありません')).toHaveLength(COUNTRIES.length);
    expect(sheet('passport').textContent).toContain('国の料理を作ると、スタンプがたまります');
    expect(within(sheet('passport')).queryByText('作った国の料理')).toBeNull();
  });

  it('作った国には、はじめて作った日のスタンプ。作った料理の名前と回数も出す', () => {
    const s = { ...demo(), history: cooked([['2026-10-20', 'gyoza'], ['2026-10-27', 'subuta'], ['2026-11-02', 'bulgogi']]) };
    open(s, '#passport');
    expect(sheet('passport').querySelector('.pass-count')?.textContent).toBe('2か国 めぐりました');
    expect(sheet('passport').querySelector('.pass-rest')?.textContent).toBe('あと5か国で、世界一周');
    expect(stamp('chu').classList.contains('is-done')).toBe(true);
    expect(stamp('chu').textContent).toContain('10/20にスタンプを押しました');
    expect(stamp('it').classList.contains('is-done')).toBe(false);
    const rows = [...sheet('passport').querySelectorAll('.pass-log li')].map((li) => li.textContent);
    expect(rows).toEqual([`中国${nameOf(s, 'gyoza')}・${nameOf(s, 'subuta')}2回`, `韓国${nameOf(s, 'bulgogi')}1回`]);
  });

  it('次の国の料理をすすめ、作り方を見てから、そのまま献立に入れられる', () => {
    const s = { ...demo(), history: cooked([['2026-11-02', 'gyoza']]) };
    const next = nextStamp(s, defaultCatalog)!;
    const date = planDishDate(s, defaultCatalog, next.dish.id)!;
    expect([next.country, next.date]).toEqual(['kr', undefined]);
    open(s, '#passport');
    expect(screen.getByRole('heading', { name: 'つぎは 韓国 はどうですか' })).toBeTruthy();
    fireEvent.click(within(sheet('passport')).getByRole('button', { name: '作り方を見る' }));
    expect(document.querySelector('#cook-title')?.textContent).toBe(shortDishName(next.dish.name));
    // 献立の前なので、家族みんなの分の量で出す
    expect(document.querySelector('.cook')?.textContent).toContain(recipeOfDish(s, defaultCatalog, next.dish.id)!.ingredients[0].amount);
    fireEvent.click(within(document.querySelector('.cook') as HTMLElement).getByRole('button', { name: '戻る' }));
    fireEvent.click(within(sheet('passport')).getByRole('button', { name: `${formatJa(date)}の献立に入れる` }));
    const meal = saved().meals.find((m) => m.date === date)!;
    expect(meal.dishIds[0]).toBe(next.dish.id);
    // 副菜も、その国のもの（韓国の副菜は家族に出せる）
    expect(meal.dishIds.slice(1).map((id) => findDish(s, defaultCatalog, id)?.genre)).toEqual(['kr']);
    expect(sheet('week')).toBeTruthy();
    expect(toast()).toMatch(new RegExp(`を${next.dish.name}／.+にしました。買い物リストも直しました。$`));
    // ほかの日は変わらない
    expect(saved().meals.filter((m) => m.date !== date).map((m) => m.dishIds)).toEqual(s.meals.filter((m) => m.date !== date).map((m) => m.dishIds));
  });

  it('次の国の料理が、もう献立にあれば、その日を知らせる（献立に入れるボタンは出さない）', () => {
    const s = { ...demo(), history: cooked([['2026-11-02', 'gyoza']]) };
    const planned = act(s, { type: 'plan_dish', dishId: 'bulgogi' });
    const date = planned.meals.find((m) => m.dishIds[0] === 'bulgogi')!.date;
    open(planned, '#passport');
    expect(screen.getByRole('heading', { name: `${formatJa(date)}は 韓国 の料理です` })).toBeTruthy();
    expect(within(sheet('passport')).queryByRole('button', { name: /献立に入れる/ })).toBeNull();
    fireEvent.click(within(sheet('passport')).getByRole('button', { name: `${formatJa(date)}の献立を見る` }));
    expect(sheet('week').querySelector(`[data-date="${date}"]`)?.textContent).toContain(nameOf(planned, 'bulgogi'));
    expect(document.activeElement).toBe(document.querySelector('.sheet-title'));
  });

  it('料理モードの外で［作った］を押しても、はじめての国の料理なら、スタンプを知らせる。次にパスポートを開くと、押す動きが付く', () => {
    const s = demo();
    const planned: AppState = { ...s, meals: s.meals.map((m, i) => (i === 0 ? { ...m, dishIds: ['bulgogi'] } : m)) };
    open(planned, '#week');
    fireEvent.click(within(sheet('week').querySelector(`[data-date="${MONDAY}"]`) as HTMLElement).getByRole('button', { name: '作った' }));
    expect(toast()).toBe('料理パスポートに、韓国のスタンプを押しました。あと6か国で、世界一周です。');
    fireEvent.click(within(sheet('week')).getByRole('button', { name: /^料理パスポート/ }));
    expect(stamp('kr').classList.contains('is-fresh')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '戻る' }));
    fireEvent.click(within(sheet('week')).getByRole('button', { name: /^料理パスポート/ }));
    expect(stamp('kr').classList.contains('is-done')).toBe(true);
    expect(stamp('kr').classList.contains('is-fresh')).toBe(false);
  });
});
