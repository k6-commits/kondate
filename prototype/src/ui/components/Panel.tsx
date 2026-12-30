// 画面の下から出る、小さな選ぶ画面（食べた物・体重・はじめる前の確かめ）。シートの上に重なる（Sheet の over）。
import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import { BACK_LEVEL, useDeviceBack } from '../../device/back';
import { Icon } from './Icon';

export function Panel({
  title,
  onClose,
  children,
  footer,
  className,
}: {
  title: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  // 開いたら見出しへ、閉じたら、開いたときのボタンへ、フォーカスを移す（ひとりでに開いたときは、下の画面の見出しへ）。
  useEffect(() => {
    const from = document.activeElement;
    const sheet = heading.current?.closest('.sheet');
    heading.current?.focus({ preventScroll: true });
    return () => {
      if (from instanceof HTMLElement && from.isConnected) from.focus({ preventScroll: true });
      if (sheet?.isConnected && !sheet.contains(document.activeElement)) sheet.querySelector<HTMLElement>('.sheet-title')?.focus({ preventScroll: true });
    };
  }, []);
  // Escape：この画面だけを閉じる（App は、下の画面まで閉じるので、先に受け取る）。
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing) return;
      e.stopPropagation();
      close.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
  useDeviceBack(BACK_LEVEL.dialog, () => {
    close.current();
    return true;
  });
  return (
    <div className="pick-back" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <section className={`pick ${className ?? ''}`} role="dialog" aria-modal="true" aria-labelledby={id}>
        <header className="pick-head">
          <h3 className="pick-title" id={id} tabIndex={-1} ref={heading}>
            {title}
          </h3>
          <button type="button" className="icon-btn" aria-label="閉じる" onClick={onClose}>
            <Icon name="close" size={20} />
          </button>
        </header>
        <div className="pick-body">{children}</div>
        {footer ? <footer className="pick-foot">{footer}</footer> : null}
      </section>
    </div>
  );
}
