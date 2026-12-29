// 端末の通知（端末に入れるアプリだけ）：はじめの1回だけ、受け取るかを聞く札と、「家族と設定」の通知の欄。
// 文は「スマホ」で書いておき、Mac のアプリでは forDevice が「Mac」にする。
import { useEffect, useRef, useState } from 'react';
import { device, forDevice, onMac } from '../../device';
import { cls } from '../lib';
import type { NoticePrefs } from '../notices';
import { NOTICE_DEFAULTS, isNoticeTime } from '../notices';
import type { NoticeTools } from '../useNotices';
import { Art } from './Art';
import { BlockTitle } from './Sheet';

export const NOTICE_CARD_TEXT = '夕方に今日の夕食、買い物の日の朝に買う物を、スマホの通知で知らせます。';

export const NOTICE_TEXT = {
  dinner: '夕食を作る日に、献立と、かかる時間を知らせます。',
  /** 有料版：解凍の連絡も、同じ通知で出す。 */
  dinnerPaid: '夕食を作る日に、献立と、かかる時間を知らせます。冷凍の食材を使う日の前の日には、解凍も知らせます。',
  shopping: '買い物の日に、買う物の数と、目安の金額を知らせます。',
  timer: 'ほかのアプリを開いていても、時間になったら知らせます。',
  denied: 'スマホの設定で、きめとくの通知が止まっています。受け取るには、設定で通知を許可してください。',
  /** Mac の確認は、画面の右上に小さく出るだけなので、見のがすことがある。 */
  waitingMac: '画面の右上に出た「きめとく」の知らせにマウスを重ねて、［オプション］の［許可］を選んでください。',
  /** 時刻どおりに知らせる許しがない Android：毎日の通知は、ほかの用事とまとめて出されるので、遅れることがある。 */
  late: '通知が遅れるときは、スマホの設定で「アラームとリマインダー」を許可してください。',
  note: 'このスマホの中だけで知らせます。アプリを2週間開かないと、通知は止まります。',
  /** Mac は、閉じているあいだは動かない。 */
  noteMac: 'この Mac の中だけで、Mac を開いているあいだに知らせます。アプリを2週間開かないと、通知は止まります。',
} as const;

/** はじめの1回だけ出す札。押すまで出しておく（ほかの操作は止めない）。 */
export function NoticeCard({
  inert = false,
  asking,
  onAccept,
  onDecline,
  onSettings,
}: {
  inert?: boolean;
  /** 端末が、通知を出してよいかを聞いている途中か。 */
  asking: boolean;
  onAccept: () => void;
  onDecline: () => void;
  onSettings: () => void;
}) {
  // スマホの確認の画面は、答えるまで上に重なっているので、下のボタンは止めておく。Mac では、画面の右上に小さく出るだけで、
  // 見のがすことがあるので、どこで答えるかを伝えて、やめることも、設定で答えることもできるようにする。
  const waiting = asking && onMac();
  const stopped = asking && !waiting;
  return (
    <section className="update-banner notice-card" aria-label="通知の案内" inert={inert}>
      <Art name="bell" size={44} />
      <p className="update-text" aria-live="polite">
        {waiting ? NOTICE_TEXT.waitingMac : forDevice(NOTICE_CARD_TEXT)}
      </p>
      <div className="update-actions">
        <button type="button" className="btn btn--small" aria-disabled={stopped ? 'true' : undefined} onClick={() => !stopped && onDecline()}>
          いらない
        </button>
        <button
          type="button"
          className={cls('btn btn--small', !waiting && 'btn--primary')}
          aria-disabled={stopped ? 'true' : undefined}
          onClick={() => {
            if (waiting) onSettings();
            else if (!stopped) onAccept();
          }}
        >
          {waiting ? forDevice('スマホの設定を開く') : '受け取る'}
        </button>
      </div>
    </section>
  );
}

/** 「家族と設定」の通知の欄。 */
export function NoticeSettings({ tools, paid, onDenied }: { tools: NoticeTools; /** 有料版か。 */ paid: boolean; /** 入れようとしたが、許可がなくて入れられなかった。 */ onDenied: () => void }) {
  const prefs = tools.prefs;
  const change = (patch: Partial<NoticePrefs>) => {
    void tools.change(patch).then((ok) => {
      if (!ok) onDenied();
    });
  };
  /** スマホが許可していなければ、設定が入っていても知らせられないので、切ってある形で見せる（入れると、許可を聞く）。 */
  const allowed = tools.permission === 'granted';
  const some = allowed && (prefs?.dinner || prefs?.shopping || tools.timer === 'on');
  const mayBeLate = some && !tools.exact && device()?.platform === 'android';
  const help = tools.permission === 'denied' ? forDevice(NOTICE_TEXT.denied) : tools.asking && onMac() ? NOTICE_TEXT.waitingMac : null;
  return (
    <section className="block" aria-labelledby="push-title">
      <BlockTitle id="push-title" art="bell">
        通知
      </BlockTitle>
      {help ? (
        <div className="notice-help" role="note">
          <p>{help}</p>
          <button type="button" className="btn btn--small" onClick={tools.openSettings}>
            {forDevice('スマホの設定を開く')}
          </button>
        </div>
      ) : null}
      <NoticeRow
        id="push-dinner"
        name="今日の夕食"
        note={paid ? NOTICE_TEXT.dinnerPaid : NOTICE_TEXT.dinner}
        on={allowed && (prefs?.dinner ?? false)}
        onToggle={(dinner) => change({ dinner })}
        time={prefs?.dinnerAt ?? NOTICE_DEFAULTS.dinnerAt}
        onTime={(dinnerAt) => change({ dinnerAt })}
      />
      <NoticeRow
        id="push-shopping"
        name="買い物の日"
        note={NOTICE_TEXT.shopping}
        on={allowed && (prefs?.shopping ?? false)}
        onToggle={(shopping) => change({ shopping })}
        time={prefs?.shoppingAt ?? NOTICE_DEFAULTS.shoppingAt}
        onTime={(shoppingAt) => change({ shoppingAt })}
      />
      <NoticeRow id="push-timer" name="料理のタイマー" note={NOTICE_TEXT.timer} on={tools.timer !== 'app'} onToggle={(timer) => change({ timer })} />
      {mayBeLate ? (
        <div className="notice-late" role="note">
          <p className="field-note">{NOTICE_TEXT.late}</p>
          <button type="button" className="text-btn" onClick={tools.openExact}>
            スマホの設定を開く
          </button>
        </div>
      ) : null}
      <p className="field-note">{onMac() ? NOTICE_TEXT.noteMac : NOTICE_TEXT.note}</p>
    </section>
  );
}

/** 通知1つの行：入れる・切ると、知らせる時刻（切ってあるあいだは出さない）。 */
function NoticeRow({
  id,
  name,
  note,
  on,
  onToggle,
  time,
  onTime,
}: {
  id: string;
  name: string;
  note: string;
  on: boolean;
  onToggle: (on: boolean) => void;
  time?: string;
  onTime?: (time: string) => void;
}) {
  return (
    <div className={cls('notice-row', on && 'is-on')}>
      <label className="toggle-row" htmlFor={id}>
        <input id={id} type="checkbox" checked={on} onChange={(e) => onToggle(e.target.checked)} />
        <span>
          <span className="setting-name">{name}</span>
          <span className="field-note">{note}</span>
        </span>
      </label>
      {on && time && onTime ? <TimeField label={`${name}を知らせる時刻`} value={time} onChange={onTime} /> : null}
    </div>
  );
}

/** 時刻を選ぶ欄（スマホの時刻の選び方が出る）。空にしたときは、前の時刻のまま。 */
function TimeField({ label, value, onChange }: { label: string; value: string; onChange: (time: string) => void }) {
  const [text, setText] = useState(value);
  const given = useRef(value);
  useEffect(() => {
    if (given.current === value) return;
    given.current = value;
    setText(value);
  }, [value]);
  return (
    <input
      type="time"
      className="time-field num"
      aria-label={label}
      value={text}
      onChange={(e) => {
        const next = e.target.value;
        setText(next);
        if (!isNoticeTime(next)) return;
        given.current = next;
        onChange(next);
      }}
      onBlur={() => setText(given.current)}
    />
  );
}
