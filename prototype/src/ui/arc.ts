// 円の絵（きょうの輪・食べる時間の時計・フライパンの分け方）の形。角度は、上を 0 として時計回りの度。

export const pointAt = (cx: number, cy: number, r: number, angle: number): [number, number] => {
  const t = ((angle - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(t), cy + r * Math.sin(t)];
};

const at = (cx: number, cy: number, r: number, angle: number): string =>
  pointAt(cx, cy, r, angle)
    .map((v) => v.toFixed(2))
    .join(' ');

/** from から to までの弧（線だけ）。 */
export const arcPath = (cx: number, cy: number, r: number, from: number, to: number): string =>
  `M${at(cx, cy, r, from)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${at(cx, cy, r, to)}`;

/** from から to までの、中心からの一切れ。 */
export const wedgePath = (cx: number, cy: number, r: number, from: number, to: number): string =>
  `M${cx} ${cy}L${at(cx, cy, r, from)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${at(cx, cy, r, to)}Z`;

/** 24時間の時計の角度（昼の12時が上、夜の12時が下）。 */
export const hourAngle = (hour: number): number => (hour - 12) * 15;

/** 円の線のうち、はじまりから share（0〜1）だけを描く（丸い端の分も入れて、ちょうどその長さに見せる）。1周なら、切れ目を作らない。 */
export function ringDash(share: number, r: number, width: number): { strokeDasharray?: string; strokeDashoffset?: number } {
  if (share >= 0.999) return {};
  const length = 2 * Math.PI * r;
  const line = Math.max(0.01, share * length - width);
  return { strokeDasharray: `${line.toFixed(2)} ${(length * 2).toFixed(2)}`, strokeDashoffset: -width / 2 };
}
