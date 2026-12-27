// 端末の［戻る］（Android の戻るボタンと、画面の端からのスワイプ）。開いている物を、手前から1つずつ閉じる。
// ブラウザで動く版では、だれも pressBack を呼ばない（ブラウザの「戻る」は、これまでどおり画面の名前（ハッシュ）の履歴で動く）。
import { useEffect, useRef } from 'react';

/** 閉じる・戻る物があれば、そうして true。なければ false。 */
export type BackHandler = () => boolean;

/** 手前にある物ほど大きい。同じなら、あとから出した物が先。 */
export const BACK_LEVEL = { app: 0, screen: 1, dialog: 2 } as const;

interface Entry {
  level: number;
  order: number;
  run: BackHandler;
}

const entries = new Set<Entry>();
let order = 0;

/** ［戻る］が押された。手前から順に聞いて、どれかが閉じたら true。閉じる物がなければ false（アプリを下げてよい）。 */
export function pressBack(): boolean {
  const list = [...entries].sort((a, b) => b.level - a.level || b.order - a.order);
  return list.some((e) => e.run());
}

/** この部品が画面に出ているあいだ、［戻る］を受け取る。 */
export function useDeviceBack(level: number, run: BackHandler): void {
  const latest = useRef(run);
  latest.current = run;
  useEffect(() => {
    order += 1;
    const entry: Entry = { level, order, run: () => latest.current() };
    entries.add(entry);
    return () => {
      entries.delete(entry);
    };
  }, [level]);
}
