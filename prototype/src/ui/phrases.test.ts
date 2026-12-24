// 大きな字で出す文の、折り返してよい所（phrases.ts）。言葉の途中で折り返すと読みにくいので、作り方のすべての文で確かめる。
import { RECIPES } from '../data';
import { phrases } from './phrases';

/** 作り方のすべての文（手順・子どもの分・ヒント）。 */
const TEXTS = [...RECIPES.values()].flatMap((steps) => steps.flatMap((s) => [s.text, s.tip, s.kidTip].filter((t): t is string => !!t)));

describe('phrases：折り返してよい所で分ける', () => {
  it('つなげると、もとの文と同じ（空の切れ端もない）', () => {
    expect(TEXTS.length).toBeGreaterThan(900);
    for (const t of TEXTS) {
      const parts = phrases(t);
      expect(parts.join('')).toBe(t);
      expect(parts.every((p) => p.length > 0), t).toBe(true);
    }
  });

  it('言葉のまとまりで分ける', () => {
    expect(phrases('フライパンに油を熱し、豚肉を中火で3分焼く')).toEqual(['フライパンに', '油を', '熱し、', '豚肉を', '中火で', '3分', '焼く']);
    expect(phrases('')).toEqual(['']);
  });

  it('続けて読む言葉の途中では分けない', () => {
    const inside = [
      '4分の3', '3分の1', 'ざく切り', 'ひと口', 'ゆで卵', 'しょうが汁', 'さいの目', 'まな板', 'ふた切れ', 'にんにく', 'しょうゆ', 'こしょう', 'じゃがいも', 'さつまいも', 'ほうれん草',
    ];
    for (const t of TEXTS) {
      const marked = phrases(t).join('|');
      for (const w of inside) {
        if (!t.includes(w)) continue;
        const count = (s: string) => s.split(w).length - 1;
        expect(count(marked), `${w}：${marked}`).toBe(count(t));
      }
      // 「〜ないか」を「な／いか」にしない。行の頭に、句読点・閉じるかっこ・小さい字を置かない。
      expect(marked, marked).not.toMatch(/な\|いか/);
      expect(marked, marked).not.toMatch(/\|[、。）」ーぁぃぅぇぉっゃゅょァィゥェォッャュョ]/);
    }
  });

  it('いちばん小さい画面でも1行に収まる長さで分ける（まとまりは14字まで）', () => {
    const long = [...new Set(TEXTS.flatMap(phrases).filter((p) => p.replace(/[、。]$/, '').length > 14))];
    expect(long).toEqual([]);
  });
});
