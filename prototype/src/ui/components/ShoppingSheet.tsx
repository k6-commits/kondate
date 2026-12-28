// 買い物リスト：買い物日ごとのタブ、のこりと進みぐあい、売り場順、チェック、常備品の確認、テキストでコピー、合計の目安。
import { useEffect, useRef, useState } from 'react';
import type { Action, AppState, Catalog, ISODate, ShoppingList } from '../../engine';
import { AISLE_LABEL, AISLE_ORDER, WEEKDAY_JA, addDays, formatJa, listCost, renderCardText, weekdayOf, yenText } from '../../engine';
import { clipboard, device, sendLabel, shareText } from '../../device';
import { ingredientArt } from '../art';
import { cls, leftCount, quantityOf } from '../lib';
import { Art } from './Art';
import { Breaks } from './Breaks';
import { Icon } from './Icon';
import { NameText } from './NameText';
import { PACK_COST_NOTE, PRICE_SHORT_NOTE } from './SettingsFields';
import { Sheet } from './Sheet';

const FREEZE = '買ったら冷凍';

/** 買い物リストを［LINE などで送る］で送れなかったとき（スマホアプリ）。 */
export const LIST_SHARE_FAILED_TOAST = '送れませんでした。［テキストでコピー］を押して、LINE などに貼り付けて送ってください。';

/**
 * 買い物リストの合計の目安（買う量＝パックの数で数える。チェックした物も含める）。値段のわからない品は数えず、その数を添える。
 * 値段のわかる品がひとつもなければ、出せないと言う（「約0円」と言わない）。
 */
export function listCostText(list: ShoppingList, catalog: Catalog): { total: string; note: string | null } {
  const { yen, missing } = listCost(list, catalog);
  if (missing >= list.items.length) return { total: '合計の目安：まだ出せません', note: '値段の目安がわかる品がありません' };
  return { total: `合計の目安：${yenText(yen)}`, note: missing > 0 ? `値段のわからない品${missing}点は含みません` : null };
}

/**
 * 使う日の書き方：「火・木に使う」。買い物の日から1週間のうちなら曜日だけ（同じ曜日は1つしかない）。それより先の日があれば、
 * 日付も書く（「12/22(火)・12/31(木)に使う」）。
 */
export function useDaysText(shoppingDate: ISODate, dates: ISODate[]): string {
  const near = dates.every((d) => d >= shoppingDate && d <= addDays(shoppingDate, 6));
  return `${dates.map((d) => (near ? WEEKDAY_JA[weekdayOf(d)] : formatJa(d))).join('・')}に使う`;
}

export function ShoppingSheet({
  state,
  catalog,
  date,
  onDateChange,
  onAction,
  onBack,
  onToast,
}: {
  state: AppState;
  catalog: Catalog;
  date: ISODate | null;
  onDateChange: (date: ISODate) => void;
  onAction: (action: Action) => void;
  onBack: () => void;
  onToast: (text: string) => void;
}) {
  const lists = [...state.shopping].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const current = lists.find((l) => l.date === date) ?? lists.find((l) => l.date >= state.today) ?? lists[0];
  const [copyFallback, setCopyFallback] = useState<string | null>(null);
  const fallbackRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setCopyFallback(null);
  }, [current?.date]);

  useEffect(() => {
    const el = fallbackRef.current;
    if (copyFallback !== null && el) {
      el.focus();
      el.select();
    }
  }, [copyFallback]);

  // クリップボードへの書き込みは、クリックの中で呼ぶ。だめなら、テキスト欄を選択状態にして案内する。
  const copy = () => {
    if (!current) return;
    const text = renderCardText(state, catalog, { kind: 'shopping', date: current.date });
    const fail = () => setCopyFallback(text);
    try {
      const clip = clipboard();
      if (!clip || typeof clip.writeText !== 'function') {
        fail();
        return;
      }
      clip.writeText(text).then(() => {
        setCopyFallback(null);
        onToast('買い物リストをコピーしました');
      }, fail);
    } catch {
      fail();
    }
  };

  const send = () => {
    if (!current) return;
    const text = renderCardText(state, catalog, { kind: 'shopping', date: current.date });
    shareText(`${formatJa(current.date)}の買い物`, text, () => onToast(LIST_SHARE_FAILED_TOAST));
  };

  const copyButton = (
    <button type="button" className="btn btn--small" onClick={copy}>
      <Icon name="copy" size={18} />
      テキストでコピー
    </button>
  );

  return (
    <Sheet id="shopping" title="買い物リスト" onBack={onBack}>
      {lists.length === 0 || !current ? (
        <p className="empty">今は買い物リストはありません。献立ができると、買い物の日ごとに作ります。</p>
      ) : (
        <>
          <div className="tabs" role="group" aria-label="買い物の日">
            {lists.map((l) => {
              const left = leftCount(state, l);
              return (
                <button
                  key={l.date}
                  type="button"
                  className="tab"
                  aria-pressed={l.date === current.date}
                  onClick={() => onDateChange(l.date)}
                >
                  <span className="num">{formatJa(l.date)}の買い物</span>
                  <span className="tab-note num">
                    {l.date === state.today ? '今日・' : l.date < state.today ? '済んだ日・' : ''}のこり{left}品
                  </span>
                </button>
              );
            })}
          </div>

          <div className="buy-card">
            <BuyProgress state={state} list={current} />
            <div className="buy-foot">
              {current.items.length > 0 ? <ListCost list={current} catalog={catalog} /> : null}
              {/* 端末に入れるアプリ：買い物を頼む人に、そのまま送れる。 */}
              {device() ? (
                <div className="buy-send">
                  <button type="button" className="btn btn--small" onClick={send}>
                    <Icon name="share" size={18} />
                    {sendLabel()}
                  </button>
                  {copyButton}
                </div>
              ) : (
                copyButton
              )}
            </div>
          </div>
          {current.date < state.today ? (
            <p className="hint">済んだ買い物日のリストです。「のこり」は、まだチェックしていない物のうち、これからの献立に使う物の数です。</p>
          ) : null}
          {copyFallback !== null ? (
            <div className="copy-fallback">
              <label htmlFor="shopping-copy-text">コピーできませんでした。下のテキストを選択してコピーしてください。</label>
              <textarea id="shopping-copy-text" ref={fallbackRef} readOnly rows={8} value={copyFallback} />
            </div>
          ) : null}

          <div className="memo-paper" hidden={current.items.length === 0}>
            {AISLE_ORDER.map((aisle) => {
              const items = current.items.filter((i) => i.aisle === aisle);
              if (items.length === 0) return null;
              const headingId = `aisle-${current.date}-${aisle}`;
              return (
                <section key={aisle} className="aisle" aria-labelledby={headingId}>
                  <h3 className="aisle-title" id={headingId} data-aisle={aisle}>
                    {AISLE_LABEL[aisle]}
                    <span className="aisle-count num">{items.length}品</span>
                  </h3>
                  <ul className="items">
                    {items.map((item) => {
                      const inputId = `item-${current.date}-${item.ingredientId}`;
                      return (
                        <li key={item.ingredientId} className={cls('item', item.checked && 'is-checked')}>
                          <input
                            id={inputId}
                            type="checkbox"
                            className="item-check"
                            checked={item.checked}
                            onChange={(e) =>
                              onAction({
                                type: 'check_item',
                                shoppingDate: current.date,
                                ingredientId: item.ingredientId,
                                checked: e.target.checked,
                              })
                            }
                          />
                          <Art name={ingredientArt(item.ingredientId)} size={42} className="item-art" />
                          <label htmlFor={inputId} className="item-label">
                            <span className="item-name">
                              <NameText name={item.name} />
                            </span>
                            <span className="item-qty num">{quantityOf(item.name, item.label)}</span>
                          </label>
                          {item.notes.length > 0 || item.uncertain || item.forDates.length > 0 ? (
                            <span className="item-tags">
                              {item.forDates.length > 0 ? (
                                <span className="item-for num">{useDaysText(current.date, item.forDates)}</span>
                              ) : null}
                              {item.uncertain ? (
                                <span className="badge badge--uncertain">
                                  <Icon name="alert" size={13} />
                                  要確認
                                </span>
                              ) : null}
                              {item.notes.map((n) => (
                                <span key={n} className={cls('badge', n.startsWith(FREEZE) ? 'badge--freeze' : 'badge--note')}>
                                  {n.startsWith(FREEZE) ? <Icon name="snow" size={13} /> : null}
                                  {n}
                                </span>
                              ))}
                            </span>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </div>

          {current.pantry.length > 0 ? (
            <section className="pantry" aria-labelledby="pantry-title">
              <h3 className="aisle-title" id="pantry-title">
                家にあるか確認
              </h3>
              <p className="hint">調味料などの常備品です。切れていたら、いっしょに買ってください。</p>
              <ul className="pantry-list">
                {current.pantry.map((p) => (
                  <li key={p}>
                    <Art name={pantryArt(p, catalog)} size={24} />
                    {p}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {current.items.some((i) => i.uncertain) ? (
            <p className="hint">「要確認」は、銘柄で原材料が違う加工品です。買うときにパッケージの表示を確かめてください。</p>
          ) : null}
        </>
      )}
    </Sheet>
  );
}

/** 常備品の絵（リストには名前だけが入っている）。 */
function pantryArt(name: string, catalog: Catalog): string | null {
  const ing = catalog.ingredients.find((i) => i.name === name);
  return ing ? ingredientArt(ing.id) : null;
}

/** のこりの数と、買った数の棒。棒は見た目だけ（同じ数を文字で書く）。 */
function BuyProgress({ state, list }: { state: AppState; list: ShoppingList }) {
  const total = list.items.length;
  const bought = list.items.filter((i) => i.checked).length;
  const done = total > 0 && bought === total;
  return (
    <div className={cls('buy-progress', done && 'is-done')}>
      <Art name="basket" size={64} />
      <div className="buy-main">
        <p className="buy-left num">
          {total === 0 ? (
            '買う物はありません'
          ) : done ? (
            'ぜんぶ買いました'
          ) : (
            <>
              のこり<strong>{leftCount(state, list)}</strong>品
            </>
          )}
        </p>
        {total > 0 ? (
          <>
            <span className="buy-bar" aria-hidden="true">
              <span style={{ width: `${Math.round((bought / total) * 100)}%` }} />
            </span>
            <p className="list-sum num">{bought > 0 ? `${total}品のうち${bought}品を買いました` : `全部で${total}品`}</p>
          </>
        ) : null}
      </div>
    </div>
  );
}

function ListCost({ list, catalog }: { list: ShoppingList; catalog: Catalog }) {
  const { total, note } = listCostText(list, catalog);
  return (
    <p className="list-cost num">
      <span className="list-cost-total">
        <Breaks text={total} />
      </span>
      {note ? <span className="list-cost-note">（{note}）</span> : null}
      <span className="list-cost-note">{PACK_COST_NOTE}</span>
      <span className="list-cost-note">{PRICE_SHORT_NOTE}</span>
    </p>
  );
}
