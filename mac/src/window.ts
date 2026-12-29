// 窓の題の帯（../prototype/src/ui/mac.css の .demo-bar など）：つかむと窓が動く。画面の拡大とフルスクリーンも、ここで画面に伝える。
// 書きかけの文字があるかは、ここから窓のほうに伝える。
import { call } from './bridge';

/** 帯の高さ（窓の大きさの数え方で。mac.css の --bar、app/MainWindow.swift の bar と同じ）。 */
const BAR = 52;
/** 帯の中の、押せる物（つかんでも、窓は動かさない）。 */
const PRESSABLE = 'button, a, input, select, textarea, label, summary, [role="button"]';

let zoom = 1;

/** いちばん上の帯をつかんだら、窓を動かしてもらう（起動のとき、1回だけ）。 */
export function holdBar(): void {
  document.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || e.clientY * zoom >= BAR) return;
    if (!(e.target instanceof Element) || e.target.closest(PRESSABLE)) return;
    // 文字を選び始めない。
    e.preventDefault();
    void call('grab', { twice: e.detail === 2 }).catch(() => undefined);
  });
}

/** 書きかけ（確定する前）の文字があるあいだを、窓のほうに伝える（app/MainWindow.swift の PageView が使う。起動のとき、1回だけ）。 */
export function tellComposing(): void {
  const tell = (on: boolean) => () => void call('composing', { on }).catch(() => undefined);
  document.addEventListener('compositionstart', tell(true));
  document.addEventListener('compositionend', tell(false));
}

/** 画面の拡大と、フルスクリーンかどうか（帯の高さは、拡大しても変えない。フルスクリーンには、窓の丸がない）。 */
export function setLook(detail: unknown): void {
  const look = detail as { zoom?: unknown; full?: unknown } | null;
  if (typeof look?.zoom === 'number' && look.zoom > 0) zoom = look.zoom;
  const root = document.documentElement;
  root.style.setProperty('--zoom', String(zoom));
  root.toggleAttribute('data-full', look?.full === true);
}
