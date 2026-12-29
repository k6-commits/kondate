// @vitest-environment jsdom
// 言葉の途中で折らない箱（CSS の word-break: keep-all）の文に、折ってよい所（<wbr> か空白）が置いてあるか。
// iPhone は、keep-all の文を「、」や「：」のあとでは折らない（Chrome は折るので、パソコンで見ても気づかない）。置き忘れると、1文字だけが
// 次の行に落ちたり、買い物の合計がとなりのボタンの下に入ったりする（jsdom では測れないので、置いてあることを確かめる）。
import { readFileSync, readdirSync } from 'node:fs';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { advanceDay, createInitialState } from '../engine';
import { DEMO_ONBOARDING, defaultCatalog } from '../data';
import { App } from './App';
import { breakParts, joined } from './components/Breaks';
import { NameText } from './components/NameText';
import { STORAGE_KEY, UI_STORAGE_KEY } from './storage';

const MONDAY = '2026-11-09';

/** keep-all を使っているセレクタ。 */
const KEEP_ALL = readdirSync(import.meta.dirname)
  .filter((f) => f.endsWith('.css'))
  .flatMap((f) => [...readFileSync(`${import.meta.dirname}/${f}`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)])
  .filter(([, , body]) => /word-break\s*:\s*keep-all/.test(body))
  .flatMap(([, selectors]) => selectors.split(',').map((s) => s.trim()));

/** その箱の文を、折ってよい所で分けたもの。 */
function pieces(box: Element): string[] {
  const text = (node: Node): string =>
    node.nodeName === 'WBR' ? ' ' : node.nodeType === Node.TEXT_NODE ? (node.nodeValue ?? '') : [...node.childNodes].map(text).join('');
  return text(box).split(/\s+/);
}

/**
 * 句読点・かっこのすぐあとに、同じ文字のかたまり（テキストノード）の中で、文字が続いている所。新しい WebKit は、keep-all でもここで折る
 * （「夕食なし（」で行が終わる）。joined（components/Breaks.tsx）で出せば、折れない。
 */
function loose(box: Element): string[] {
  const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
  const out: string[] = [];
  while (walker.nextNode()) {
    const text = walker.currentNode.nodeValue ?? '';
    if (/[\p{Ps}\p{Pe}\p{Pi}\p{Pf}\p{Po}]\S/u.test(text) && !walker.currentNode.parentElement?.closest('.together')) out.push(text);
  }
  return out;
}

const DISHES = [...defaultCatalog.dishes, ...defaultCatalog.extras].map((d) => d.name);

/**
 * 料理の名前のすぐあとに、折ってよい所がないまま続く文（「さばの味噌煮／豆腐と…」）。名前は NameText で出すと、意味の切れ目で折れる。
 * トークのふきだしは、ふつうの文なので見ない。
 */
function runTogether(): string[] {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const out: string[] = [];
  while (walker.nextNode()) {
    const text = walker.currentNode.nodeValue ?? '';
    if (walker.currentNode.parentElement?.closest('.bubble')) continue;
    if (DISHES.some((name) => ['／', '・', '（'].some((mark) => text.includes(name + mark) && !text.endsWith(name + mark)))) out.push(text);
  }
  return out;
}

it('breakParts：「、」「。」「：」「・」のあとと、「（」「［」の前で分ける。つなげると、もとの文と同じ', () => {
  expect(breakParts('買い物リストも、いっしょにできる')).toEqual(['買い物リストも、', 'いっしょにできる']);
  expect(breakParts('合計の目安：約1,420円')).toEqual(['合計の目安：', '約1,420円']);
  expect(breakParts('材料費です（買い物では、多くなります）。')).toEqual(['材料費です', '（買い物では、', '多くなります）。']);
  expect(breakParts('（メキシコ・タイ）')).toEqual(['（メキシコ・', 'タイ）']);
  expect(breakParts('案が3つ出ます。選ぶだけで、決まります。')).toEqual(['案が3つ出ます。', '選ぶだけで、', '決まります。']);
  expect(breakParts('「作った。」と書く')).toEqual(['「作った。」と書く']);
  expect(breakParts('今週の献立の［今週のおすすめ］を押す')).toEqual(['今週の献立の', '［今週のおすすめ］を押す']);
  expect(breakParts('')).toEqual([]);
});

it('joined：句読点とかっこのあとで分け、数は分けずに折れない箱に入れる。つなげると、もとの文と同じ', () => {
  const shown = (text: string) => {
    const { container } = render(<p>{joined(text)}</p>);
    expect(container.textContent).toBe(text);
    return [...container.firstElementChild!.childNodes].map((n) => (n instanceof Element && n.className === 'together' ? [n.textContent] : n.nodeValue));
  };
  expect(shown('（みんな外で')).toEqual(['（', 'みんな外で']);
  expect(shown('「作った。」と書く')).toEqual(['「', '作った。', '」', 'と書く']);
  expect(shown('約1,420円')).toEqual([['約1,420円']]);
  expect(shown('来週 11/16〜')).toEqual(['来週 ', ['11/16〜']]);
  expect(shown('厚さ1.5cmの')).toEqual([['厚さ1.5cmの']]);
  expect(shown('サラダ')).toEqual(['サラダ']);
  expect(shown('')).toEqual([]);
  expect(readFileSync(`${import.meta.dirname}/styles.css`, 'utf8')).toMatch(/\.together \{\s*white-space: nowrap;/);
});

it('NameText：せまい所に入らないことがある長い言葉は、行のはじめに「）」や「ー」が来ない箱に入れる', () => {
  const long = (name: string) => {
    const { container } = render(<NameText name={name} />);
    expect(container.textContent).toBe(name);
    return [...container.querySelectorAll('.name-text > .name-long')].map((el) => el.textContent);
  };
  expect(long('厚揚げのトマト煮（ダウソットカー）')).toEqual(['（ダウソットカー）']);
  expect(long('スパゲッティ')).toEqual(['スパゲッティ']);
  expect(long('豚肉のしょうが焼き')).toEqual([]);
  for (const name of DISHES) {
    const { container } = render(<NameText name={name} />);
    expect(loose(container), name).toEqual([]);
  }
  expect(readFileSync(`${import.meta.dirname}/styles.css`, 'utf8')).toMatch(
    /\.name-long \{\s*display: inline-block;\s*max-width: 100%;\s*word-break: normal;\s*text-wrap: wrap;/,
  );
});

it('どの画面でも、言葉の途中で折らない箱の文には、折ってよい所がある', async () => {
  const seen = new Set<string>();
  const run = new Set<string>();
  const look = (where: string) => {
    const missing = [...document.querySelectorAll(KEEP_ALL.join(','))].flatMap(pieces).filter((p) => /[、。：・][^」』）］]/.test(p) || /.[（［]/.test(p));
    expect(missing, where).toEqual([]);
    for (const text of [...document.querySelectorAll(KEEP_ALL.join(','))].flatMap(loose)) run.add(text);
    expect(runTogether(), `${where}（続けて書いた料理の名前）`).toEqual([]);
    for (const s of KEEP_ALL) if (document.querySelector(s)) seen.add(s);
  };
  const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
  const open = async (hash: string, target?: 'pwa') => {
    cleanup();
    window.location.hash = hash;
    await act(async () => render(<App target={target} todayFn={() => MONDAY} />));
    look(hash);
  };

  // はじめの画面と、初回設定
  window.localStorage.clear();
  await open('', 'pwa');
  press('自分の家族で始める');
  fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: 'みどり' } });
  for (let step = 1; step < 5; step++) {
    look(`初回設定の${step}`);
    press('次へ');
  }
  expect(screen.getByRole('button', { name: 'この内容で始める' })).toBeTruthy();
  look('初回設定の5');

  // 予算とお弁当のある家族の、2週目
  let s = createInitialState(DEMO_ONBOARDING, defaultCatalog, '2026-11-02');
  s = { ...s, household: { ...s.household, settings: { ...s.household.settings, meals: 'dinner_bento', lunchCount: 2, weeklyBudget: 30000 } } };
  for (let day = 0; day < 7; day++) s = advanceDay(s, defaultCatalog).state;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  window.localStorage.setItem(UI_STORAGE_KEY, JSON.stringify({ clock: 'calendar' }));
  for (const hash of ['talk', 'today', 'week', 'shopping', 'household', 'fridge', 'fridge-dishes', 'world', 'passport']) await open(`#${hash}`);
  await open('#week');
  fireEvent.click(screen.getAllByRole('button', { name: '差し替え' })[0]);
  expect(document.querySelectorAll('.alt-names').length).toBeGreaterThan(0);
  look('別の案');
  await open('#cook');
  press('作りはじめる');
  for (let step = 1; screen.queryByRole('button', { name: 'できた' }) === null; step++) {
    look(`作り方の${step}`);
    press('次へ');
  }
  look('作り方の終わり');
  await open('#osusume');
  press('3つの案を見る');
  const plan = await screen.findByRole('button', { name: /^「.+」を見る$/ });
  look('3つの案');
  fireEvent.click(plan);
  look('案の1週間');

  expect(KEEP_ALL.filter((x) => !seen.has(x)), '見ていない箱').toEqual([]);
  expect([...run], '句読点のあとで分けていない文（joined で出す）').toEqual([]);
});
