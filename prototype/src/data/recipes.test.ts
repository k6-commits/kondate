import type { Dish, Ingredient, RecipeStep } from '../engine/types';
import { ALL_DISHES, ALL_INGREDIENTS, RECIPES } from './index';
import { parseRecipes } from './recipes/format';

// 作り方（recipes/）の検査。料理マスタの材料と、手順の材料・分量・時間が合っていることを、全部の料理で確かめる。
// 決まりは recipes/format.ts。文章のおいしさや手際は、ここでは分からない（人が読んで直す）。

const ingredientById = new Map(ALL_INGREDIENTS.map((i) => [i.id, i]));
const ing = (id: string): Ingredient => {
  const found = ingredientById.get(id);
  if (!found) throw new Error(`unknown ingredient: ${id}`);
  return found;
};

/** 辛みのもと（食材マスタの hot）。入れる前に、子どもの分を取り分ける手順がいる。 */
const HOT = ALL_INGREDIENTS.filter((i) => i.hot).map((i) => i.id);

/** 買ってきて盛るだけなので、1手順でよい料理。 */
const ONE_STEP = ['deli_potato_salad_side'];

/** 材料の名前と同じ字が、ほかの意味で出てくるところ（「フライパン」の「パン」、「わいたら」の「たら」、「少しおいて」の「しお」、「ないか」の「いか」など）。 */
const NOT_INGREDIENTS = /フライパン|フォーク|さわらず|かぶせ|少しおい|塩水|ないか|ごま油をたら|(?<=[いしっれけめ出])たら/g;

const dinners = ALL_DISHES;
const stepsOf = (d: Dish): RecipeStep[] => RECIPES.get(d.id) ?? [];
const each = (check: (d: Dish, steps: RecipeStep[]) => string[]): string[] =>
  dinners.flatMap((d) => check(d, stepsOf(d)).map((x) => `${d.id}: ${x}`));

/** 食材の呼び方（正式名、（…）をとった名前、別名）。 */
const wordsOf = (i: Ingredient): string[] => [i.name, i.name.replace(/（.*?）/g, ''), ...i.aliases];
const ALL_WORDS: [word: string, id: string][] = ALL_INGREDIENTS.flatMap((i) => wordsOf(i).map((w): [string, string] => [w, i.id])).sort(
  (a, b) => b[0].length - a[0].length,
);

/** 文に出てくる食材（長い名前から順に当てて、当てたところは消す。「ごま油」を「ごま」と「油」に読まない）。 */
function mentioned(text: string): { word: string; id: string }[] {
  let rest = text.replace(NOT_INGREDIENTS, (w) => '　'.repeat(w.length));
  const out: { word: string; id: string }[] = [];
  for (const [word, id] of ALL_WORDS) {
    if (!rest.includes(word)) continue;
    out.push({ word, id });
    rest = rest.split(word).join('　'.repeat(word.length));
  }
  return out;
}

/** その料理の材料のことか（「絹ごし豆腐」を「豆腐」と短く書いたときも）。 */
const isOf = (d: Dish, m: { word: string; id: string }): boolean =>
  d.ingredients.some((x) => x.ingredientId === m.id || ing(x.ingredientId).name.includes(m.word));

/** 総称（「鶏肉」「豚肉」「きのこ」など）と、その食材の種類。「ひき肉」は名前に入っているので、ここでは見ない。 */
const GENERIC = ALL_INGREDIENTS.flatMap((i) => (i.genericAliases ?? []).map((word) => ({ word, kind: i.kind }))).filter(
  (g) => !/ひき|ミンチ|挽き/.test(g.word),
);

/** 文の中の時間（「3分の2」のような割合は除く）。 */
const minutesIn = (text: string): number[] => [...text.matchAll(/(\d+)分(?!の)/g)].map((m) => Number(m[1]));

describe('RECIPES', () => {
  it('has steps for every dinner dish, and only for known dishes', () => {
    const ids = new Set(dinners.map((d) => d.id));
    expect(dinners.filter((d) => stepsOf(d).length === 0).map((d) => d.id)).toEqual([]);
    expect([...RECIPES.keys()].filter((id) => !ids.has(id))).toEqual([]);
    expect(each((d, steps) => (steps.length >= 2 || ONE_STEP.includes(d.id) ? [] : [`${steps.length}手順`]))).toEqual([]);
    expect(each((_, steps) => (steps.length <= 9 ? [] : [`${steps.length}手順は長い`]))).toEqual([]);
  });

  it('uses exactly the ingredients of the dish, each one completely', () => {
    expect(
      each((d, steps) => {
        const inDish = new Set(d.ingredients.map((x) => x.ingredientId));
        const total = new Map<string, number>();
        const bad: string[] = [];
        for (const s of steps) {
          for (const u of s.use) {
            if (!inDish.has(u.ingredientId)) bad.push(`料理にない材料 ${u.ingredientId}`);
            if (!(u.share > 0 && u.share <= 1)) bad.push(`割合 ${u.ingredientId}*${u.share}`);
            total.set(u.ingredientId, (total.get(u.ingredientId) ?? 0) + u.share);
          }
        }
        for (const id of inDish) {
          const sum = total.get(id) ?? 0;
          if (Math.abs(sum - 1) > 0.011) bad.push(`${id} の合計が ${sum.toFixed(2)}`);
        }
        return bad;
      }),
    ).toEqual([]);
  });

  it('names every ingredient of a step in its text, and shows it where it is first mentioned', () => {
    expect(
      each((d, steps) => {
        const bad: string[] = [];
        const shown = new Set<string>();
        for (const [n, s] of steps.entries()) {
          for (const u of s.use) {
            if (!wordsOf(ing(u.ingredientId)).some((w) => s.text.includes(w))) bad.push(`${n + 1}に ${ing(u.ingredientId).name} がない「${s.text}」`);
            shown.add(u.ingredientId);
          }
          if (s.kids) continue;
          const inDish = new Set(d.ingredients.map((x) => x.ingredientId));
          for (const m of mentioned(s.text)) {
            if (inDish.has(m.id) && !shown.has(m.id)) bad.push(`${n + 1}で ${m.word} が先に出る「${s.text}」`);
          }
        }
        return bad;
      }),
    ).toEqual([]);
  });

  it('never mentions an ingredient that is not in the dish (allergies are checked by the ingredient list)', () => {
    expect(
      each((d, steps) =>
        steps.flatMap((s) =>
          [s.text, s.tip ?? '', s.kidTip ?? ''].flatMap((t) => mentioned(t).filter((m) => !isOf(d, m)).map((m) => `${m.word}（${m.id}）「${t}」`)),
        ),
      ),
    ).toEqual([]);
    // 「鶏肉」「きのこ」などの総称も、その料理の材料のことだけを言う。
    expect(
      each((d, steps) =>
        steps.flatMap((s) =>
          GENERIC.filter((g) => `${s.text}${s.tip ?? ''}${s.kidTip ?? ''}`.replace('ビーフン', '').includes(g.word))
            .filter((g) => !d.ingredients.some((x) => ing(x.ingredientId).kind === g.kind))
            .map((g) => `${g.word}「${s.text}」`),
        ),
      ),
    ).toEqual([]);
  });

  it('writes the time of the timer in the text, at most one a step', () => {
    expect(
      each((_, steps) =>
        steps.flatMap((s) => {
          const found = minutesIn(s.text);
          const want = s.minutes === undefined ? [] : [s.minutes];
          return JSON.stringify(found) === JSON.stringify(want) ? [] : [`min ${s.minutes ?? 'なし'}・文 ${found.join('と') || 'なし'}「${s.text}」`];
        }),
      ),
    ).toEqual([]);
  });

  it('splits only what can be split, and says so', () => {
    expect(
      each((_, steps) =>
        steps.flatMap((s) =>
          s.use
            .filter((u) => u.share < 1)
            .flatMap((u) => [
              ...(ing(u.ingredientId).whole ? [`${u.ingredientId} は分けない`] : []),
              ...(/半分|分の|残り/.test(s.text) ? [] : [`分け方がない「${s.text}」`]),
            ]),
        ),
      ),
    ).toEqual([]);
  });

  it('adds water only in a step that says so', () => {
    expect(
      each((_, steps) =>
        steps.flatMap((s) => {
          if (s.water === undefined) return [];
          return s.water > 0 && s.water <= 400 && /水|湯/.test(s.text) ? [] : [`水 ${s.water}「${s.text}」`];
        }),
      ),
    ).toEqual([]);
  });

  it('serves the children before anything hot goes in', () => {
    expect([...HOT].sort()).toEqual(['chili_powder', 'doubanjiang', 'gochujang', 'green_curry_paste', 'kimchi', 'red_chili', 'tom_yum_paste']);
    const hotDishes = dinners.filter((d) => d.ingredients.some((x) => HOT.includes(x.ingredientId)));
    expect(hotDishes.length).toBeGreaterThan(10);
    expect(
      hotDishes.flatMap((d) => {
        const steps = stepsOf(d);
        const kids = steps.findIndex((s) => s.kids);
        const hot = steps.findIndex((s) => s.use.some((u) => HOT.includes(u.ingredientId)));
        return kids >= 0 && kids < hot ? [] : [`${d.id}: 取り分け ${kids + 1}・辛み ${hot + 1}`];
      }),
    ).toEqual([]);
    // 辛い料理（献立の注意を出すもの）には、必ず取り分けの手順がある。
    expect(dinners.filter((d) => d.spicy && !stepsOf(d).some((s) => s.kids)).map((d) => d.id)).toEqual([]);
    // 取り分けの手順は、材料も時間も持たない（子どもが食べない日は、出さない）。
    expect(each((_, steps) => steps.filter((s) => s.kids && (s.use.length > 0 || s.minutes || s.water)).map((s) => s.text))).toEqual([]);
  });

  it('keeps each step short enough for the large type', () => {
    expect(
      each((_, steps) =>
        steps.flatMap((s) => [
          ...(s.text.length <= 60 ? [] : [`${s.text.length}字「${s.text}」`]),
          ...(s.text.endsWith('。') ? [`文の終わりに「。」「${s.text}」`] : []),
          ...[s.tip, s.kidTip].flatMap((t) => [
            ...(t !== undefined && !t.endsWith('。') ? [`ひとことに「。」がない「${t}」`] : []),
            ...(t !== undefined && t.length > 45 ? [`ひとことが${t.length}字「${t}」`] : []),
          ]),
          // 子どものことだけを言うひとことは、kidTip に書く（大人だけの家には出さない）。
          ...(s.tip !== undefined && /^(小さい子どもの|幼児|子どもの)/.test(s.tip) ? [`kidTip に書く「${s.tip}」`] : []),
        ]),
      ),
    ).toEqual([]);
  });

  it('cooks meat, fish, shellfish and eggs through', () => {
    const RAW: Record<string, RegExp> = {
      chicken: /火を通|火が通|中まで|かためる/,
      pork: /火を通|火が通|中まで|色が変わ[るっ]|こんがり|赤いところ/,
      beef: /火を通|火が通|中まで|色が変わ[るっ]/,
      seafood: /火を通|火が通|中まで|口が開|ゆで/,
    };
    const PRECOOKED = ['octopus', 'shirasu', 'crab_stick', 'mackerel_can', 'tuna_can', 'chikuwa', 'kamaboko'];
    expect(
      each((d, steps) =>
        d.ingredients.flatMap(({ ingredientId }) => {
          const i = ing(ingredientId);
          const rule = RAW[i.kind];
          if (!rule || PRECOOKED.includes(ingredientId) || i.id === 'bacon' || i.id === 'ham') return [];
          const from = steps.findIndex((s) => s.use.some((u) => u.ingredientId === ingredientId));
          const after = steps.slice(from).map((s) => `${s.text}${s.tip ?? ''}`).join('\n');
          return rule.test(after) ? [] : [`${i.name}（${i.kind}）に火を通す手順がない`];
        }),
      ),
    ).toEqual([]);
  });

  it('says how to handle what is risky for small children, and what must be cut away', () => {
    /** その食材を使う料理は、どこかの手順か、ひとことで、ここの言葉を言う。 */
    const RULES: [ids: string[], says: RegExp][] = [
      // のどに詰まりやすいもの（小さく切る・つぶす・のぞく）
      [['cherry_tomato'], /ミニトマトは、?4つに切/],
      [['mixed_beans'], /豆をつぶ/],
      [['edamame'], /刻むかつぶ/],
      [['peanuts'], /5歳以下/],
      [['konnyaku', 'squid', 'octopus'], /幼児の分は、(こんにゃく|いか|たこ)を/],
      // 骨のある魚（骨のない切り身のめかじきは入れない）
      [['salmon', 'mackerel', 'yellowtail', 'sawara', 'cod', 'flounder', 'saury', 'horse_mackerel'], /骨/],
      // 切り落とすところ
      [['potato'], /芽と緑色のところを取る/],
      [['shimeji', 'enoki'], /石づき/],
      [['clam'], /砂抜き/],
      [['clam'], /口が開かない貝は、食べずに捨てる/],
      [['shrimp'], /背わた/],
    ];
    expect(
      each((d, steps) => {
        const all = steps.map((s) => `${s.text}\n${s.tip ?? ''}\n${s.kidTip ?? ''}`).join('\n');
        return RULES.flatMap(([ids, says]) => {
          const found = d.ingredients.find((x) => ids.includes(x.ingredientId));
          return found && !says.test(all) ? [`${ing(found.ingredientId).name}: ${says} がない`] : [];
        });
      }),
    ).toEqual([]);
  });

  it('refuses two recipes for the same dish', () => {
    expect(() => parseRecipes({ a: [['切る']] }, { a: [['焼く']] })).toThrow('a');
  });
});

describe('counters', () => {
  /** 「個」で数えてよいもの。ここにない「個」の食材は、counters.ts に数え方を書く。 */
  const KO = [
    'onion', 'potato', 'tomato', 'cherry_tomato', 'green_pepper', 'paprika', 'avocado', 'lemon', 'egg', 'frozen_gyoza', 'koya_dofu',
  ];

  it('knows how to count every ingredient of the dinner dishes that is bought by the piece', () => {
    const used = new Set(dinners.flatMap((d) => d.ingredients.map((x) => x.ingredientId)));
    expect(
      ALL_INGREDIENTS.filter((i) => used.has(i.id) && i.unit === 'piece' && !i.counter && !KO.includes(i.id)).map((i) => `${i.id} ${i.name}`),
    ).toEqual([]);
  });
});
