// 料理モードのタイマーの音と振動。音はここで作る（音のファイルは置かない）。
//
// 音は <audio> で鳴らす：iPhone は、画面を押したときに一度 play() を呼んだ <audio> だけを、あとから鳴らせる。
// ［はかる］を押したときに unlock() を呼び、音を出さずに一度だけ鳴らしておく。
// どの操作も失敗してよい（音を鳴らせない所でも、画面の「時間です」は出る）。
// 振動は、スマホアプリでは端末の機能で頼む（iPhone のアプリの中では、ブラウザの振動を使えない）。
import { device } from '../device';

const RATE = 11025;
const LOOP_SECONDS = 1.3;
/** 「ピピピッ」の、音の始まり（秒）。 */
const BEEPS = [0, 0.17, 0.34];
const BEEP_SECONDS = 0.11;
const VIBRATE = [250, 120, 250, 120, 250];

/** 画面にまだ一度もさわっていないか（開き直した直後）。そのあいだは振動を頼めず、ブラウザが注意を記録するだけなので、頼まない。 */
const untouched = () => navigator.userActivation?.hasBeenActive === false;

let audio: HTMLAudioElement | null = null;
let ringing = false;
let buzz: ReturnType<typeof setInterval> | undefined;

/** 「ピピピッ」と鳴って、少し休む、くり返しの音（WAV、16ビット、モノラル）。 */
export function beepWav(): string {
  const n = Math.round(RATE * LOOP_SECONDS);
  const bytes = new Uint8Array(44 + n * 2);
  const v = new DataView(bytes.buffer);
  const text = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  v.setUint32(4, 36 + n * 2, true);
  text(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, RATE, true);
  v.setUint32(28, RATE * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  text(36, 'data');
  v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    const start = BEEPS.find((b) => t >= b && t < b + BEEP_SECONDS);
    if (start === undefined) continue;
    // 音の始まりと終わりを、なめらかにする（プツッと鳴らないように）。
    const edge = Math.min(1, (t - start) / 0.008, (start + BEEP_SECONDS - t) / 0.02);
    const wave = Math.sin(2 * Math.PI * 1318 * t) + 0.35 * Math.sin(2 * Math.PI * 2637 * t);
    v.setInt16(44 + i * 2, Math.round(wave * edge * 0.62 * 32767), true);
  }
  let bin = '';
  for (let i = 0; i < bytes.length; i += 4096) bin += String.fromCharCode(...bytes.subarray(i, i + 4096));
  return `data:audio/wav;base64,${btoa(bin)}`;
}

function element(): HTMLAudioElement {
  if (!audio) {
    audio = new Audio(beepWav());
    audio.loop = true;
    audio.preload = 'auto';
  }
  return audio;
}

/** あとで鳴らせるようにする（［はかる］を押した、その中で呼ぶ）。 */
export function unlock(): void {
  if (ringing) return;
  try {
    const a = element();
    a.muted = true;
    const settle = () => {
      if (!ringing) {
        a.pause();
        a.currentTime = 0;
      }
      a.muted = false;
    };
    Promise.resolve(a.play()).then(settle, () => {
      a.muted = false;
    });
  } catch {
    // 音を使えない。
  }
}

export function ring(): void {
  if (ringing) return;
  ringing = true;
  try {
    const a = element();
    a.muted = false;
    a.currentTime = 0;
    Promise.resolve(a.play()).catch(() => undefined);
  } catch {
    // 音を使えない。
  }
  const shake = () => {
    const d = device();
    if (!d && untouched()) return;
    try {
      if (d) d.vibrate();
      else navigator.vibrate?.(VIBRATE);
    } catch {
      // 振動を使えない（iPhone・パソコン）。
    }
  };
  shake();
  buzz = setInterval(shake, 2000);
}

export function quiet(): void {
  if (!ringing) return;
  ringing = false;
  clearInterval(buzz);
  try {
    audio?.pause();
    if (!device() && !untouched()) navigator.vibrate?.(0);
  } catch {
    // 止められなくても、画面は進める。
  }
}
