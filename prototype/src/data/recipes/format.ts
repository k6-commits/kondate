// 作り方の書き方。1手順を [すること, 使う材料, そのほか] で書き、parseRecipes で RecipeStep にする。
//
// 決まり（recipes.test.ts で確かめる）
// - 文章は自分たちで書く（ほかのサイトや本から写さない）。「〜する」の形で、1手順に1つか2つの動作。
// - 使う材料は、名前（か別の呼び方）を文の中にはっきり書く。量は書かない（人数分の量を、材料の札で出す）。
// - 使う材料は、料理マスタの材料と同じ id。分けて使うときは「salad_oil*0.5」のように割合を付け、全部の手順で合わせて1にする。
// - 火にかける・待つ時間は min（分）。文の中の時間と同じにする（料理モードのタイマーになる）。
// - 水は water（大人1人分の ml）。だし汁は材料にあるので書かない。
// - 辛い料理は、辛みを入れる前に、子どもの分を取り分ける手順（kids）を入れる。kids の手順は、子どもが食べる日だけ出す。
// - ひとことは tip。子どものことだけを言うものは kidTip（子どもが食べる日だけ出す）。どちらも「。」で終える。
// - 肉・魚・卵・貝は、中まで火を通すことを書く。電子レンジの時間は600Wのもの。
import type { RecipeStep } from '../../engine/types';

export interface StepMore {
  min?: number;
  water?: number;
  kids?: true;
  tip?: string;
  kidTip?: string;
}

export type StepLine = [text: string, use?: string, more?: StepMore];

/** 料理の id → 手順。 */
export type RecipeTable = Record<string, StepLine[]>;

function parseStep([text, use = '', more = {}]: StepLine): RecipeStep {
  const step: RecipeStep = {
    text,
    use: use
      .split(' ')
      .filter(Boolean)
      .map((part) => {
        const [ingredientId, share] = part.split('*');
        return { ingredientId, share: share === undefined ? 1 : Number(share) };
      }),
  };
  if (more.min !== undefined) step.minutes = more.min;
  if (more.water !== undefined) step.water = more.water;
  if (more.kids) step.kids = true;
  if (more.tip !== undefined) step.tip = more.tip;
  if (more.kidTip !== undefined) step.kidTip = more.kidTip;
  return step;
}

export function parseRecipes(...tables: RecipeTable[]): ReadonlyMap<string, RecipeStep[]> {
  const out = new Map<string, RecipeStep[]>();
  for (const t of tables) {
    for (const [id, steps] of Object.entries(t)) {
      if (out.has(id)) throw new Error(`作り方が2つあります: ${id}`);
      out.set(id, steps.map(parseStep));
    }
  }
  return out;
}
