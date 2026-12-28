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
  /** 時刻どおりに知らせる許しがない Android：毎日の通知は、ほかの用事とまとめて出されるので、遅れることがある。 */
  late: '通知が遅れるときは、スマホの設定で「アラームとリマインダー」を許可してください。',
  note: 'このスマホの中だけで知らせます。アプリを2週間開かないと、通知は止まります。',
  /** Mac は、閉じているあいだは動かない。 */
  noteMac: 'この Mac の中だけで、Mac を開いているあいだに知らせます。アプリを2週間開かないと、通知は止まります。',
} as const;

/** はじめの1回だけ出す札。押すまで出しておく（ほかの操作は止めない）。 */
export function NoticeCard({ inert = false, onAccept, onDecline }: { inert?: boolean; onAccept: () => Promise<unknown>; onDecline: () => void }) {
  /** スマホの確認の画面を出しているあいだ（重ねて押さない）。 */
  const [asking, setAsking] = useState(false);
  return (
    <section className="update-banner notice-card" aria-label="通知の案内" inert={inert}>
      <Art name="bell" size={44} />
      <p className="update-text">{forDevice(NOTICE_CARD_TEXT)}</p>
      <div className="update-actions">
        <button type="button" className="btn btn--small" aria-disabled={asking ? 'true' : undefined} onClick={() => !asking && onDecline()}>
          いらない
        </button>
        <button
          type="button"
          className="btn btn--small btn--primary"
          aria-disabled={asking ? 'true' : undefined}
          onClick={() => {
            if (asking) return;
            setAsking(true);
            void onAccept().finally(() => setAsking(false));
          }}
        >
          受け取る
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
  return (
    <section className="block" aria-labelledby="push-title">
      <BlockTitle id="push-title" art="bell">
        通知
      </BlockTitle>
      {tools.permission === 'denied' ? (
        <div className="notice-help" role="note">
          <p>{forDevice(NOTICE_TEXT.denied)}</p>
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
