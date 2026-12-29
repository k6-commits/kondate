// 案内パネル「このプロトタイプについて」（本番の版は「きめとくについて」）。PC では左に、スマホでは「?」で開く。
import { useEffect, useRef } from 'react';
import { device, onMac } from '../../device';
import type { AppTarget } from '../../pwa';
import type { AiMode, AiStatus } from '../ai';
import { OSUSUME_AI_PRIVACY_TEXT, PWA_AI_PRIVACY_TEXT, READ_AI_PRIVACY_TEXT, RULES_ONLY_TEXT } from '../ai';
import { artUrl } from '../art';
import { isLive } from '../lib';
import type { ClockMode } from '../storage';
import { Breaks } from './Breaks';
import { aiStatusText } from './HouseholdSheet';
import { Icon } from './Icon';

/** 体に合わせる・今週のおすすめ・いまある物で作る・世界の料理・作り方の案内（どちらの版にも出す）。 */
const NEW_THESE: { action: string; result: string }[] = [
  { action: 'トークの上の、家族の丸を押す', result: '目的や体を選ぶと、1日の目安と、その人の分量が出ます。' },
  { action: '今週の献立の［今週のおすすめ］を押す', result: '予算や国を選ぶと、1週間の案が3つ出ます。選ぶだけで、献立と買い物リストが決まります。' },
  { action: '今週の献立の［いまある物で作る］を押す', result: '家にある食材を選ぶと、作れる料理と、あと1品買えば作れる料理が出ます。' },
  { action: '献立の［作り方を見る］を押す', result: '大きな字の手順が、1つずつ出ます。タイマーつきです。' },
  { action: '今週の献立の［世界の料理］を押す', result: '国をえらぶと、その国の料理の日が入ります。作ると、料理パスポートのスタンプが増えます。' },
];

/**
 * 試してほしいこと。文は、デモの家族での実際の返事に合わせる（エンジンの動きが変わったら直す）。
 * 本物の日付で進める（試用）ときは［翌日へ進む］がないので、日付を進める2つは「次の日」の言い方にする。
 * 本番の版は、自分の家族での使い方の例（USE_THESE）にする。
 */
function tryThese(clock: ClockMode): { action: string; result: string }[] {
  const calendar = clock === 'calendar';
  return [
    { action: '「今日は無理」と送る', result: '今日がラク日になり、元の料理は後ろの日に回ります。' },
    { action: '「鶏むねが安い」と送る', result: '鶏肉の日（なければほかの肉の日）を、鶏むねを使う料理に替える提案をします。' },
    { action: '「水曜は夫が飲み会」と送る', result: '水曜の人数が減り、買い物リストの量も直ります。' },
    { action: calendar ? '次の日に［作った］→ ◎○△' : '［翌日へ進む］→［作った］→ ◎○△', result: '家族の反応が、次の週の献立に効きます。' },
    { action: '買い物リストでチェックする', result: '買った物は在庫として覚えます。' },
    ...NEW_THESE,
    { action: calendar ? '有料に切り替えて、次の日を待つ' : '有料に切り替えて［翌日へ進む］', result: '「今日はこれ」などの配信のメッセージが届きます。' },
  ];
}

/**
 * 本番の版（ホーム画面に置く版と、スマホアプリ）の使い方の例。自分の家族で、本物の日付で使う人向け（デモの家族の名前や「夫」に頼らない）。
 * 文は、エンジンの実際の返事に合わせる（家族への案内のドキュメントの「書き方の例」と同じ）。
 */
export const USE_THESE: { action: string; result: string }[] = [
  { action: '「今日は無理」と書く', result: '今日がラク日になり、元の料理は後ろの日に回ります。' },
  { action: '「明日飲み会」と書く', result: '送った人の分を減らし、買い物リストも直します。' },
  { action: '「鶏むねが安い」と書く', result: '鶏むねを使う料理に替える案が、［替える］［そのまま］つきで出ます。' },
  { action: '作ったら［作った］→ ◎○△', result: '家族の反応が、次の週の献立に効きます。' },
  ...NEW_THESE,
  { action: '買い物リストでチェックする', result: '買った物は在庫として覚えます。' },
];

/** AI を使わない設定のときの説明（どちらの版でも同じ）。 */
const AI_OFF_TEXT = 'AI は使いません。書き込みはルールだけで読み取り、「今週のおすすめ」はアプリの計算で選びます（「家族と設定」で変えられます）。';

/** AI の説明のうち、書き込みの読み取り（「家族と設定」の AI の設定に合わせる）。 */
function aiModeText(mode: AiMode): string {
  switch (mode) {
    case 'always':
      return `書き込みは、claude.ai で開いているときは、毎回 Claude に読み取りを頼みます（見ている人の Claude の利用枠を使います）。${READ_AI_PRIVACY_TEXT}`;
    case 'off':
      return AI_OFF_TEXT;
    default:
      return `書き込みは、ふだんはルールで読み取ります。claude.ai で開いているときは、ルールで読めない書き込みだけ Claude に読み取りを頼みます（見ている人の Claude の利用枠を使います）。${READ_AI_PRIVACY_TEXT}`;
  }
}

/** 本番の版で、AI（Netlify の関数）が使えるときの、書き込みの読み取りの説明。claude.ai の話はしない。 */
function pwaAiModeText(mode: AiMode): string {
  switch (mode) {
    case 'always':
      return `書き込みは、毎回 AI（Claude）に読み取りを頼みます。${PWA_AI_PRIVACY_TEXT}`;
    case 'off':
      return AI_OFF_TEXT;
    default:
      return `書き込みは、ふだんはルールで読み取り、ルールで読めない書き込みだけ AI（Claude）に読み取りを頼みます。${PWA_AI_PRIVACY_TEXT}`;
  }
}

/**
 * 案内の文のうち、本番の版（ホーム画面に置く版と、スマホアプリ。pwa）で言い方を変えるもの。claude.ai やブラウザのタブの中でしか合わない言い方
 * （「ブラウザだけで再現」「このブラウザの中だけに保存」）を、この端末・このアプリの言い方にする。
 */
export const ABOUT_TEXT = {
  kicker: { web: '試作・きめとく（仮）', pwa: 'うちの献立当番' },
  title: { web: 'このプロトタイプについて', pwa: 'きめとくについて' },
  lead: {
    web: '家族の平日の夕食と買い物リストを、買い物の日に合わせて先に決めておく「献立当番」の試作です。何もしなければそのまま確定し、予定が崩れたら1タップで組み直します。',
    pwa: '家族の平日の夕食と買い物リストを、買い物の日に合わせて先に決めておく「献立当番」です。何もしなければそのまま確定し、予定が崩れたら1タップで組み直します。',
  },
  scope: {
    web: 'LINE のグループで使う想定のトーク画面（試作）と、今週の献立・買い物リスト・家族と設定の画面を、ブラウザだけで再現しています。はじめは、デモの家族（大人2人、小学生1人、幼児1人。小学生の子が卵アレルギー）で動きます。',
    pwa: '予定や特売はトークに書いてください。今週の献立・買い物リスト・家族と設定は、下のメニューから開けます。',
    /** Mac のアプリ（広い窓では、メニューが左に出る）。 */
    mac: '予定や特売はトークに書いてください。今週の献立・買い物リスト・家族と設定は、絵のメニューから開けます。',
  },
  /** 使い方の見出し。 */
  tryTitle: { web: '試してほしいこと', pwa: '使い方の例' },
  /** 献立の計算の注意。 */
  estimate: {
    web: '献立・分量・在庫は試作の計算です。消費期限を優先してください。',
    pwa: '献立・分量・在庫は目安です。消費期限を優先してください。',
  },
  /** 1日の目安（体に合わせる）の、もとと限り。画面には置かず、ここだけに書く。 */
  body: '1日の目安は、国の「日本人の食事摂取基準（2025年版）」からの計算です。病気の治療には使えません。',
  storageCalendar: {
    web: '状態はこのブラウザの中だけに保存します。日付は、本物の日付（日本時間）に合わせて進みます。',
    pwa: '家族と記録は、この端末のこのアプリの中だけに保存します。日付は、本物の日付（日本時間）に合わせて進みます。',
  },
  storageDemo: {
    web: '状態はこのブラウザの中だけに保存します。日付は［翌日へ進む］で動かします。',
    pwa: '家族と記録は、この端末のこのアプリの中だけに保存します。日付は［翌日へ進む］で動かします。',
  },
} as const;

export function AboutPanel({
  aiStatus,
  aiMode = 'auto',
  clock = 'demo',
  target = 'web',
  onStartOver,
  onClose,
}: {
  aiStatus: AiStatus;
  aiMode?: AiMode;
  /** 日付の進め方（本物の日付で進めるときは、［翌日へ進む］の案内を出さない）。 */
  clock?: ClockMode;
  /** アプリの版。本番の版（ホーム画面に置く版と、スマホアプリ）では、記録はこの端末のこのアプリの中だけ。 */
  target?: AppTarget;
  onStartOver: () => void;
  onClose?: () => void;
}) {
  const live = isLive(target);
  const version = live ? 'pwa' : 'web';
  /** 端末に入れるアプリだけ：アプリの版の番号を出す（困ったときに、どの版かわかるように）。 */
  const app = device();
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div className="about">
      <div className="about-head">
        <p className="about-kicker">{ABOUT_TEXT.kicker[version]}</p>
        {/* 左に出す案内の見出しは、幅が広がって重ねた案内が閉じたときのフォーカスの行き先（tabindex=-1）。 */}
        <h2 className="about-title" id={onClose ? 'about-overlay-title' : 'about-title'} tabIndex={onClose ? undefined : -1}>
          {ABOUT_TEXT.title[version]}
        </h2>
        {onClose ? (
          <button type="button" ref={closeRef} className="icon-btn about-close" aria-label="閉じる" onClick={onClose}>
            <Icon name="close" size={20} />
          </button>
        ) : null}
      </div>
      <img className="about-hero" src={artUrl('hero')} alt="" width={1120} height={623} draggable={false} />
      <p>{ABOUT_TEXT.lead[version]}</p>
      <p>{ABOUT_TEXT.scope[onMac() ? 'mac' : version]}</p>

      <h3 className="about-sub">{ABOUT_TEXT.tryTitle[version]}</h3>
      <ul className="try-list">
        {/* 本番の版は、ここから「はじめから設定する」を勧めない（家族と記録が置き換わるため。家族と設定にある）。 */}
        {live ? null : (
          <li className="try-start">
            <span className="try-action">自分の家族で始めてみる</span>
            <span className="try-result">
              <Breaks text="家族・買い物の曜日・定番の料理を答えると、すぐに献立ができます。" />
            </span>
            <span className="try-button">
              <button type="button" className="btn btn--small" onClick={onStartOver}>
                はじめから設定する
              </button>
            </span>
          </li>
        )}
        {(live ? USE_THESE : tryThese(clock)).map((t) => (
          <li key={t.action}>
            <span className="try-action">
              <Breaks text={t.action} />
            </span>
            <span className="try-result">
              <Breaks text={t.result} />
            </span>
          </li>
        ))}
      </ul>
      {/* デモの家族（小学生の子が卵アレルギー）での動きの説明。本物の日付で試す家族は自分の家族なので出さない。 */}
      {clock === 'calendar' || live ? null : (
        <p className="hint">
          「金曜はカレーがいい」は、アレルギーの判定を見る例です。卵アレルギーの家族がいるので、市販のルウ（銘柄で原材料が違います）を使うカレーライスは「要確認」として出さず、ルウを使わないキーマカレーを代わりに提案します。
        </p>
      )}

      <h3 className="about-sub">AI</h3>
      {/* 本番の版は、AI（Netlify の関数）が使えるときだけ設定の説明を出す。使えるかの様子の行は出さない。 */}
      <p data-testid="about-ai-mode">{live ? (aiStatus === 'server' ? pwaAiModeText(aiMode) : RULES_ONLY_TEXT) : aiModeText(aiMode)}</p>
      {aiMode !== 'off' && (!live || aiStatus === 'server') ? <p data-testid="about-ai-osusume">{OSUSUME_AI_PRIVACY_TEXT}</p> : null}
      {live ? null : <p className="about-status">{aiStatusText(aiStatus)}</p>}

      <h3 className="about-sub">注意</h3>
      <ul className="about-notes">
        <li>アプリは除外の補助で、アレルギーの安全を保証するものではありません。重い食物アレルギーは対象外です。</li>
        <li>{ABOUT_TEXT.estimate[version]}</li>
        <li>{ABOUT_TEXT.body}</li>
        <li>{(clock === 'calendar' || live ? ABOUT_TEXT.storageCalendar : ABOUT_TEXT.storageDemo)[version]}</li>
      </ul>
      {app ? <p className="about-status num">きめとく {app.version}</p> : null}
    </div>
  );
}
