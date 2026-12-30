// はじめる前に：食べる量・回数を減らす物と、筋トレ（たんぱく質が増える）を選んだとき、1人に1度だけ確かめる。
import { Panel } from './Panel';

export function CheckPanel({ onGo, onStop, onClose }: { onGo: () => void; onStop: () => void; onClose: () => void }) {
  return (
    <Panel
      title="はじめる前に"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onStop}>
            やめておく
          </button>
          <button type="button" className="btn btn--primary pick-go" onClick={onGo}>
            あてはまらない
          </button>
        </>
      }
    >
      <ul className="check-list">
        <li>薬をのんでいる</li>
        <li>持病がある（腎臓病・糖尿病など）</li>
        <li>摂食障害があった</li>
      </ul>
      <p className="check-note">あてはまる人は、先に医師へ。</p>
    </Panel>
  );
}
