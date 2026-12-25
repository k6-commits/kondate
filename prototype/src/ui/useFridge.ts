// 「いまある物で作る」を動かす React の道具：札の答え、選んだ日・料理・買う物。
// 画面を閉じても続きが残るように、App がいつも持っている。計算（作れる料理）は、画面を開いているあいだだけ、画面がする。
import { useEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { AppState, Catalog, FridgeBuy, FridgeDish, FridgeFood, FridgeGroup, ISODate, StockLevel } from '../engine';
import { isRecord, keptDraft, useKeepDraft } from './drafts';
import type { Fits } from './drafts';
import { addFoodText, isFridgeEdits, withLevel } from './fridge';
import type { FridgeEdits } from './fridge';

export interface FridgeTools {
  /** 札を押して変えた答え。 */
  edits: FridgeEdits;
  /** 押して選んだ日・料理・買う物（まだなら null。画面が、はじめの物を選ぶ）。 */
  date: ISODate | null;
  dishId: string | null;
  buyId: string | null;
  setLevel: (food: FridgeFood, level: StockLevel) => void;
  /** 書いてもらった食材を足す（date・groups は、いま札を出している日と、その札）。返事（1文ずつ）を返す。 */
  addText: (catalog: Catalog, date: ISODate, groups: readonly FridgeGroup[], text: string) => string[];
  pickDate: (date: ISODate | null) => void;
  pickDish: (dishId: string | null) => void;
  /** 買う物を選ぶ。now は、いま選んでいる料理：ほかの物を買う料理なら、画面から消えるので、この物の料理に移る。 */
  pickBuy: (buy: FridgeBuy, now: FridgeDish | null) => void;
  /** 決めたあと：答えを忘れる（在庫に入ったので、次に開いたときは、はじめから選んである）。 */
  clear: () => void;
}

/** 次の版へ渡す書きかけ。日付が変わっていたら使わない。 */
interface Kept {
  today: ISODate;
  edits: FridgeEdits;
}
const isKept: Fits<Kept> = (v): v is Kept => isRecord(v) && typeof v.today === 'string' && isFridgeEdits(v.edits);

const NOTHING: FridgeEdits = {};

export function useFridge({
  state,
  epochRef,
}: {
  state: AppState;
  /** 家族や記録を丸ごと入れ替えた回数。変わったら、選びかけを捨てる。 */
  epochRef: RefObject<number>;
}): FridgeTools {
  const { today } = state;
  const [edits, setEdits] = useState<FridgeEdits>(() => {
    const kept = keptDraft('fridge', isKept);
    return kept?.today === today ? kept.edits : NOTHING;
  });
  useKeepDraft(
    'fridge',
    useMemo(() => (Object.keys(edits).length > 0 ? { today, edits } : undefined), [today, edits]),
  );
  const [date, setDate] = useState<ISODate | null>(null);
  const [dishId, setDishId] = useState<string | null>(null);
  const [buyId, setBuyId] = useState<string | null>(null);

  const clear = () => {
    setEdits(NOTHING);
    setDate(null);
    setDishId(null);
    setBuyId(null);
  };

  // 家族ごと入れ替わったら、選びかけを捨てる。日が変わったときも（きのう「ある」と答えた物は、もう使ったかもしれない）。
  const seen = useRef({ epoch: epochRef.current, today });
  useEffect(() => {
    if (seen.current.epoch === epochRef.current && seen.current.today === today) return;
    seen.current = { epoch: epochRef.current, today };
    clear();
  }, [state]);

  return {
    edits,
    date,
    dishId,
    buyId,
    setLevel: (food, level) => setEdits((cur) => withLevel(cur, food, level)),
    addText: (catalog, date, groups, text) => {
      const r = addFoodText(state, catalog, date, groups, edits, text);
      setEdits(r.edits);
      return r.reply;
    },
    pickDate: setDate,
    pickDish: setDishId,
    pickBuy: (buy, now) => {
      setBuyId(buy.ingredientId);
      if (now?.buy && now.buy.ingredientId !== buy.ingredientId) setDishId(buy.dishIds[0] ?? null);
    },
    clear,
  };
}
