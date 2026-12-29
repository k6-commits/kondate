// 料理と食材の名前の切れ目（nameParts）。本物のマスタの全品と、家族が自由に書く名前で確かめる。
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
    // ひらがなで始まる食材の前（じゃがいもと｜ひき肉の）、閉じかっこの前では分けない
    expect(split('じゃがいもとひき肉のカレー（アルーキーマ）')).toBe('じゃがいもと|ひき肉の|カレー|（アルーキーマ）');
    expect(split('豚肉とじゃがいものトマト煮')).toBe('豚肉と|じゃがいもの|トマト煮');
    expect(split('ひき肉入り卵焼き（カイジアオ）')).toBe('ひき肉入り|卵焼き|（カイジアオ）');
    expect(split('ほうれん草と豆腐のカレー（サグパニール風）')).toBe('ほうれん草と|豆腐の|カレー|（サグパニール風）');
    // 夕食がない日の札（MealCards.tsx）
    expect(split('夕食なし（みんな外で食べる）')).toBe('夕食なし|（みんな外で|食べる）');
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
    const long = defaultCatalog.dishes.filter((d) => d.role === 'main').flatMap((d) => nameParts(d.name)).filter((p) => p.replace(/[（）・]/g, '').length > 7);
    expect(long).toEqual([]);
  });

  it('食材の名前（買い物リスト・料理モード）も、語の途中で分けない', () => {
    expect(split('プレーンヨーグルト')).toBe('プレーン|ヨーグルト');
    expect(split('ピザ用チーズ')).toBe('ピザ用|チーズ');
    expect(split('グリーンカレーペースト')).toBe('グリーン|カレー|ペースト');
    expect(split('豚バラ薄切り肉')).toBe('豚バラ|薄切り肉');
    expect(split('鶏ガラスープの素')).toBe('鶏ガラ|スープの素');
    // 「いまある物で作る」の札（1行に5〜6字）でも、語の途中で折れない
    expect(split('牛こま切れ肉')).toBe('牛こま|切れ肉');
    expect(split('スナップえんどう')).toBe('スナップ|えんどう');
    expect(split('さやいんげん')).toBe('さや|いんげん');
    expect(split('冷凍ミックスベジタブル')).toBe('冷凍|ミックス|ベジタブル');
    expect(split('ライスペーパー')).toBe('ライス|ペーパー');
    for (const i of defaultCatalog.ingredients) {
      const parts = nameParts(i.name);
      expect(parts.join(''), i.name).toBe(i.name);
      expect(parts.length > 1 && parts.some((p) => p.length < 2), i.name).toBe(false);
      // 料理モードの2列の札（1行に8字）に入る
      expect(parts.filter((p) => p.replace(/[（）・]/g, '').length > 9), i.name).toEqual([]);
    }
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
