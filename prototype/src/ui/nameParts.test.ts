// 料理の名前の切れ目（nameParts）。本物のマスタの全品と、家族が自由に書く名前で確かめる。
import { defaultCatalog } from '../data';
import { nameParts } from './nameParts';

const split = (name: string) => nameParts(name).join('|');

describe('nameParts', () => {
  it('「の」「と」のあとと、つながった語の間で分ける', () => {
    expect(split('さばの味噌煮')).toBe('さばの|味噌煮');
    expect(split('鶏むねとブロッコリーの塩炒め')).toBe('鶏むねと|ブロッコリーの|塩炒め');
    expect(split('キーマカレー')).toBe('キーマ|カレー');
    expect(split('カレーライス')).toBe('カレー|ライス');
    expect(split('ロールキャベツ')).toBe('ロール|キャベツ');
    expect(split('ミートソーススパゲッティ')).toBe('ミート|ソース|スパゲッティ');
    expect(split('バターチキンカレー')).toBe('バター|チキン|カレー');
    expect(split('豆腐ハンバーグ')).toBe('豆腐|ハンバーグ');
    expect(split('鮭のちゃんちゃん焼き')).toBe('鮭の|ちゃんちゃん|焼き');
    expect(split('ほうれん草のおひたし')).toBe('ほうれん草の|おひたし');
    expect(split('いんげんのごま和え')).toBe('いんげんの|ごま和え');
    expect(split('豚肉のアドボ（フィリピン風煮込み）')).toBe('豚肉の|アドボ|（フィリピン風|煮込み）');
    expect(split('ベトナム風なます')).toBe('ベトナム風|なます');
    expect(split('豚バラと白菜のミルフィーユ鍋')).toBe('豚バラと|白菜の|ミルフィーユ|鍋');
  });

  it('短い語と、語の中の「の」「と」では分けない', () => {
    for (const name of ['肉じゃが', 'とんかつ', '酢豚', 'かに玉', 'ハンバーグ', '麻婆豆腐', 'ぶり大根', 'すき焼き', 'オムライス', 'きのこ', '酢の物', 'とん汁']) {
      expect(split(name)).toBe(name);
    }
    expect(split('きのこの味噌汁')).toBe('きのこの|味噌汁');
    expect(split('えのきと三つ葉のすまし汁')).toBe('えのきと|三つ葉の|すまし汁');
    expect(split('卵とじうどん（冷凍うどん）')).toBe('卵とじ|うどん|（冷凍|うどん）');
    expect(split('きゅうりとわかめの酢の物')).toBe('きゅうりと|わかめの|酢の物');
  });

  it('どの料理も、つなぐと元の名前に戻り、1文字だけの切れ端ができない（ミルフィーユ鍋の「鍋」だけは別）', () => {
    for (const dish of defaultCatalog.dishes) {
      const parts = nameParts(dish.name);
      expect(parts.join(''), dish.name).toBe(dish.name);
      expect(parts.filter((p) => p.length < 2 && p !== '鍋'), dish.name).toEqual([]);
    }
  });

  it('主菜は、ひと切れが7文字まで（週の一覧の1行にほぼ入る長さ。長いカタカナの途中で折れない）', () => {
    const long = defaultCatalog.dishes.filter((d) => d.role === 'main').flatMap((d) => nameParts(d.name)).filter((p) => p.replace(/[（）]/g, '').length > 7);
    expect(long).toEqual([]);
  });

  it('自由に書いた名前・空の名前・記号だけの名前でも、こわれない', () => {
    expect(nameParts('')).toEqual([]);
    expect(split('おばあちゃんの煮物')).toBe('おばあちゃんの|煮物');
    expect(split('うちのカレー')).toBe('うちの|カレー');
    expect(split('さばの塩焼き／豚汁')).toBe('さばの|塩焼き／|豚汁');
    expect(split('Taco night')).toBe('Taco night');
    expect(split('（）')).toBe('（）');
    expect(split('の')).toBe('の');
  });
});
