/** その欄が、上から下まで見えているか（画面の外や、下のボタンの帯のうしろに、入っていないか）。 */
function inSight(field: Element): boolean {
  const { left, width, top, bottom } = field.getBoundingClientRect();
  return [top + 2, bottom - 2].every((y) => document.elementFromPoint(left + width / 2, y) === field);
}

/**
 * 書く所を押して、キーボードの分だけ画面が縮んだとき、その欄が見えなくなっていたら、画面の真ん中まで動かす。
 * iPhone では、だれも動かしてくれない（キーボードの部品が、画面を縮める代わりに、WebView にキーボードのことを知らせなくする）。
 * 返した関数で、やめる。
 */
export function followField(): () => void {
  const follow = () => {
    const at = document.activeElement;
    if ((at instanceof HTMLInputElement || at instanceof HTMLTextAreaElement) && !inSight(at)) at.scrollIntoView({ block: 'center' });
  };
  window.addEventListener('resize', follow);
  return () => window.removeEventListener('resize', follow);
}
