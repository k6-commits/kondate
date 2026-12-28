// ほかの所（ホーム画面・スマホ）の「きめとく」を先に使っていた人が、家族と記録を移す所（はじめの画面の中。端末に入れるアプリだけ）。
// 前の版で書き出した文（家族と設定 → データ）を、ここに貼り付けてもらう。ふだんは1行だけ出し、押したら開く。
import { useEffect, useRef, useState } from 'react';
import type { AppState } from '../../engine';
import { onMac } from '../../device';
import { BACK_LEVEL, useDeviceBack } from '../../device/back';
import { parseImportedState } from '../storage';
import { Icon } from './Icon';

export const MOVE_IN_TEXT = {
  open: 'ホーム画面の「きめとく」から記録を移す',
  title: '家族と記録を移す',
  step1: '前からの「きめとく」を開き、［家族と設定］の［データ］で［書き出す（JSON）］→［コピー］と押します。',
  step2: 'このアプリに戻り、下の欄に貼り付けて［移す］を押します。',
  placeholder: 'コピーした文を貼り付けてください',
  empty: 'コピーした文を、欄に貼り付けてください。',
  /** Mac のアプリ：移す元は、スマホか、ブラウザの「きめとく」。 */
  openMac: 'スマホなどの「きめとく」から記録を移す',
  sendMac: 'スマホから移すときは、コピーした文をメールなどで自分に送り、Mac でコピーします。',
} as const;

export function MoveIn({ onMove }: { /** 移す。移せなければ、わけを返す（その場で出す。貼り付けた文は消さない）。 */ onMove: (state: AppState) => string | null }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const openRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  // 開いたら見出しへ、閉じたら元のボタンへ、フォーカスを移す（押したボタンは消えるので）。
  useEffect(() => {
    if (open) titleRef.current?.focus();
    else if (wasOpen.current) openRef.current?.focus();
    wasOpen.current = open;
  }, [open]);

  const close = () => {
    setOpen(false);
    setError(null);
  };
  useDeviceBack(BACK_LEVEL.screen, () => {
    if (!open) return false;
    close();
    return true;
  });

  const move = () => {
    if (!text.trim()) {
      setError(MOVE_IN_TEXT.empty);
      return;
    }
    const r = parseImportedState(text);
    setError(r.ok ? onMove(r.state) : r.error);
  };

  if (!open) {
    return (
      <button type="button" className="text-btn move-open" ref={openRef} onClick={() => setOpen(true)}>
        {onMac() ? MOVE_IN_TEXT.openMac : MOVE_IN_TEXT.open}
        <Icon name="next" size={16} />
      </button>
    );
  }
  return (
    <section className="install-guide move-in" aria-labelledby="move-title">
      <h2 className="install-title" id="move-title" tabIndex={-1} ref={titleRef}>
        {MOVE_IN_TEXT.title}
      </h2>
      <ol className="install-steps">
        <li>{MOVE_IN_TEXT.step1}</li>
        {onMac() ? <li>{MOVE_IN_TEXT.sendMac}</li> : null}
        <li>{MOVE_IN_TEXT.step2}</li>
      </ol>
      <label className="sr-only" htmlFor="move-text">
        書き出した文
      </label>
      <textarea
        id="move-text"
        className="code-area"
        rows={4}
        placeholder={MOVE_IN_TEXT.placeholder}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setError(null);
        }}
      />
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="row-actions">
        <button type="button" className="btn btn--primary btn--small" onClick={move}>
          移す
        </button>
        <button type="button" className="btn btn--small" onClick={close}>
          やめる
        </button>
      </div>
    </section>
  );
}
