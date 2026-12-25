// 書いてもらった食材の読み取り（fridge-words.ts）。本物のマスタの名前と別名、量・「もうない」・読めない語・話し言葉。
import { describe, expect, it } from 'vitest';
import { defaultCatalog } from '../data';
import { readFoodText } from './index';

const read = (text: string) => readFoodText(text, defaultCatalog);
/** 「キャベツ、にんじん(少し)、卵(ない)」の形にそろえる。 */
const foods = (text: string) =>
  read(text)
    .foods.map((f) => f.name + { plenty: '', some: '(少し)', none: '(ない)' }[f.level])
    .join('、');

describe('食材を読む', () => {
  it('読点・空白・改行・「と」で並べた食材を、いつもの名前にする（ひらがな・カタカナ・漢字・半角でも）', () => {
    expect(foods('キャベツ、にんじん、豚こま')).toBe('キャベツ、にんじん、豚こま切れ肉');
    expect(foods('きゃべつ 人参\n玉葱')).toBe('キャベツ、にんじん、玉ねぎ');
    expect(foods('とうもろこしとトマト')).toBe('とうもろこし、トマト');
    expect(foods('いかとたこ')).toBe('いか、ゆでだこ');
    expect(foods('鶏もも肉/玉ねぎ/じゃがいも')).toBe('鶏もも肉、玉ねぎ、じゃがいも');
    expect(foods('長ネギ、小ネギ')).toBe('長ねぎ、小ねぎ');
    expect(foods('油揚げ、厚揚げ')).toBe('油揚げ、厚揚げ');
  });

  it('少しだけある物：「少し」「半分」「残り」「使いかけ」「1/2」。数や重さだけなら「ある」', () => {
    expect(foods('にんじん少し')).toBe('にんじん(少し)');
    expect(foods('にんじん 少し、しめじ')).toBe('にんじん(少し)、しめじ');
    expect(foods('大根の残りとにんじん')).toBe('大根(少し)、にんじん');
    expect(foods('使いかけの玉ねぎ、残ったキャベツ')).toBe('玉ねぎ(少し)、キャベツ(少し)');
    expect(foods('キャベツ1/2玉、もやし残り半分')).toBe('キャベツ(少し)、もやし(少し)');
    expect(foods('キャベツが少しと豚こまがたくさん')).toBe('キャベツ(少し)、豚こま切れ肉');
    expect(foods('ほうれん草1束、しめじ1パック、豚バラ300g')).toBe('ほうれん草、しめじ、豚バラ薄切り肉');
  });

  it('もうない物：「ない」「切れた」「使った」。同じ物を2回書いたら、あとに書いた方', () => {
    expect(foods('牛乳は切れた、豆腐は使っちゃった')).toBe('牛乳(ない)、木綿豆腐(ない)');
    expect(foods('卵がなくなった')).toBe('卵(ない)');
    expect(foods('キャベツ、にんじん、キャベツはもうない')).toBe('にんじん、キャベツ(ない)');
  });

  it('話し言葉でも、食材だけを読む', () => {
    expect(foods('冷蔵庫にキャベツとにんじんがあります')).toBe('キャベツ、にんじん');
    expect(foods('あとは玉ねぎ')).toBe('玉ねぎ');
    expect(read('何か作れる料理ありますか')).toEqual({ foods: [], dishes: [], unknown: [] });
    expect(read('')).toEqual({ foods: [], dishes: [], unknown: [] });
    expect(read('、、')).toEqual({ foods: [], dishes: [], unknown: [] });
  });

  it('知らない物は、書かれたとおりに返す。長い文は短くする', () => {
    expect(read('キャベツ、グァバ、ドラゴンフルーツ2個')).toMatchObject({ foods: [{ id: 'cabbage' }], unknown: ['グァバ', 'ドラゴンフルーツ'] });
    const long = read('とても長くて何のことだか分からない言葉をここに書いてみました').unknown;
    expect(long.every((w) => w.length <= 14)).toBe(true);
  });

  it('できあがった料理は、食材と分けて返す（食材の名前と同じなら、食材）', () => {
    expect(read('ぶり大根')).toEqual({ foods: [], dishes: ['ぶり大根'], unknown: [] });
    expect(foods('ごはん')).toBe('米');
  });

  it('マスタのどの食材も、名前をそのまま書けば、その食材になる', () => {
    const wrong = defaultCatalog.ingredients.filter((i) => {
      const r = read(i.name);
      return r.foods.length !== 1 || r.foods[0].id !== i.id || r.foods[0].level !== 'plenty' || r.unknown.length > 0 || r.dishes.length > 0;
    });
    expect(wrong.map((i) => i.name)).toEqual([]);
  });
});
