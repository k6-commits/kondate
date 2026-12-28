// 画面の下のメニュー（トークの下のリッチメニューを、どの画面からも押せるようにしたもの）。今の画面には印を付ける。
// ［今日のごはん］だけは画面を開かず、今日の献立のカードをトークに出す（LINE のリッチメニューと同じ）。
import { Fragment } from 'react';
import { Art } from './Art';

export type NavScreen = 'talk' | 'week' | 'shopping' | 'household';

export function Nav({
  current,
  beside = false,
  busy,
  inert,
  onTalk,
  onToday,
  onWeek,
  onShopping,
  onHousehold,
}: {
  /** 今の画面（印を付ける）。メニューにない画面（世界の料理・料理パスポート）では null。 */
  current: NavScreen | null;
  /** トークを横に並べて、いつも出しているか（Mac のアプリの広い窓）。そのときは、［トーク］はいらない。 */
  beside?: boolean;
  /** AI の読み取り中。トークに書き込む［今日のごはん］は押せない。 */
  busy: boolean;
  /** 案内を重ねて開いているあいだは、外へフォーカスが出ないようにする。 */
  inert: boolean;
  onTalk: () => void;
  onToday: () => void;
  onWeek: () => void;
  onShopping: () => void;
  onHousehold: () => void;
}) {
  /** 名前は、1行に入らないとき（スマホの文字を大きくしているとき）に、分けた所で折る。 */
  const tiles: { screen: NavScreen | null; label: string[]; art: string; onClick: () => void; disabled?: boolean }[] = [
    { screen: 'talk', label: ['トーク'], art: 'talk', onClick: onTalk },
    { screen: null, label: ['今日の', 'ごはん'], art: 'dinner', onClick: onToday, disabled: busy },
    { screen: 'week', label: ['今週の', '献立'], art: 'calendar', onClick: onWeek },
    { screen: 'shopping', label: ['買い物', 'リスト'], art: 'basket', onClick: onShopping },
    { screen: 'household', label: ['家族と', '設定'], art: 'cups', onClick: onHousehold },
  ];
  return (
    <nav className="menu" aria-label="メニュー" inert={inert}>
      {(beside ? tiles.filter((t) => t.screen !== 'talk') : tiles).map((t) => (
        <button
          key={t.art}
          type="button"
          className="tile"
          aria-current={t.screen !== null && t.screen === current ? 'page' : undefined}
          disabled={t.disabled}
          onClick={t.onClick}
        >
          <span className="tile-art">
            <Art name={t.art} size={34} />
          </span>
          <span className="tile-label">
            {t.label.map((part, i) => (
              <Fragment key={part}>
                {i > 0 ? <wbr /> : null}
                {part}
              </Fragment>
            ))}
          </span>
        </button>
      ))}
    </nav>
  );
}
