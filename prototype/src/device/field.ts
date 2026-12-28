/** その欄が、上から下まで見えているか（画面の外や、下のボタンの帯のうしろに、入っていないか）。 */
function inSight(field: Element): boolean {
  const { left, width, top, bottom } = field.getBoundingClientRect();
  return [top + 2, bottom - 2].every((y) => document.elementFromPoint(left + width / 2, y) === field);
}

/** その欄を上下に動かせる箱（いちばん近い、縦に送れる親）。 */
function scrollerOf(field: Element): Element | null {
  let at = field.parentElement;
  while (at && !/auto|scroll/.test(getComputedStyle(at).overflowY)) at = at.parentElement;
  return at;
}

/**
 * 書く所を押して、キーボードの分だけ画面が縮んだとき、その欄が見えなくなっていたら、画面の真ん中まで動かす。
 * iPhone では、だれも動かしてくれない（キーボードの部品が、画面を縮める代わりに、WebView にキーボードのことを知らせなくする）。
 * 見張るのは、その欄が入っている箱の高さ。window の resize は、iOS 17 では、箱が縮む前に届く（縮む前の真ん中へ動かして、隠れたままになる）。
 * 返した関数で、やめる。
 */
export function followField(): () => void {
  let field: Element | null = null;
  let height = 0;
  const box = new ResizeObserver(([{ target }]) => {
    const before = height;
    height = target.clientHeight;
    if (field && height < before && !inSight(field)) field.scrollIntoView({ block: 'center' });
  });
  const leave = () => {
    field = null;
    box.disconnect();
  };
  const enter = ({ target }: FocusEvent) => {
    leave();
    if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;
    const scroller = scrollerOf(target);
    if (!scroller) return;
    field = target;
    height = scroller.clientHeight;
    box.observe(scroller);
  };
  document.addEventListener('focusin', enter);
  document.addEventListener('focusout', leave);
  return () => {
    leave();
    document.removeEventListener('focusin', enter);
    document.removeEventListener('focusout', leave);
  };
}
