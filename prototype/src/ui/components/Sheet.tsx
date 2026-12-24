// トークの上に重なる全画面のシート（LIFF に似せた画面）。
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { Art } from './Art';
import { Icon } from './Icon';

/** シートの中を、要素が上に来るところまで送る（画面のほかの部分は動かさない）。instant：動きを付けずに送る。 */
export function scrollInSheet(el: HTMLElement | null, instant = false): void {
  const body = el?.closest('.sheet-body');
  if (!el || !body) return;
  const top = body.scrollTop + el.getBoundingClientRect().top - body.getBoundingClientRect().top - 10;
  if (typeof body.scrollTo === 'function') body.scrollTo({ top, behavior: instant ? 'instant' : 'auto' });
  else body.scrollTop = top;
}

/**
 * シートの中身が入れ替わったとき（押したボタンも消えたとき）：いちばん上から見せる。フォーカスが落ちていたら、シートの見出しへ移す。
 * el は、シートの中の要素。
 */
export function toSheetTop(el: HTMLElement | null): void {
  const sheet = el?.closest('.sheet');
  const body = el?.closest('.sheet-body');
  if (body) body.scrollTop = 0;
  if (!sheet || (document.activeElement && document.activeElement !== document.body)) return;
  sheet.querySelector<HTMLElement>('.sheet-title')?.focus({ preventScroll: true });
}

/** 設定のまとまりの見出し（絵つき）。目次から送るときのフォーカスの行き先にもする（tabindex=-1）。 */
export function BlockTitle({ id, art, children }: { id: string; art?: string; children: ReactNode }) {
  return (
    <h3 className="block-title" id={id} tabIndex={-1}>
      {art ? <Art name={art} size={36} /> : null}
      {children}
    </h3>
  );
}

export function Sheet({
  id,
  title,
  onBack,
  children,
  footer,
  backLabel = '戻る',
}: {
  id: string;
  title: string;
  onBack: () => void;
  children: ReactNode;
  /** いつも下に出しておくボタン（中身を送っても動かない）。 */
  footer?: ReactNode;
  backLabel?: string;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, [id]);
  return (
    <section className="sheet" data-sheet={id} aria-labelledby={`${id}-title`}>
      <header className="sheet-head">
        <button type="button" className="back-btn" onClick={onBack}>
          <Icon name="back" size={20} />
          {backLabel}
        </button>
        <h2 id={`${id}-title`} className="sheet-title" tabIndex={-1} ref={headingRef}>
          {title}
        </h2>
      </header>
      <div className="sheet-body">{children}</div>
      {footer ? <footer className="sheet-foot">{footer}</footer> : null}
    </section>
  );
}
