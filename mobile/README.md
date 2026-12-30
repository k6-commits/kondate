# きめとくのスマホアプリ（Android・iPhone）

ホーム画面に置く版（[../prototype/README.md](../prototype/README.md)）と同じ画面・同じ計算を、Android と iPhone のアプリにしたもの。画面のファイルはアプリの中に全部入っていて、電波がなくても開く。画面を2つ作らないので、`prototype/src` を直せば、アプリも同じだけ変わる。

土台は [Capacitor](https://capacitorjs.com/)（画面をアプリに入れ、スマホの機能とつなぐ部品）。

## アプリだけにあること

| | スマホアプリ | ホーム画面に置く版 |
|---|---|---|
| 通知 | 今日の夕食（16:00）・買い物の日の朝（8:00）・料理のタイマー。時刻は変えられる | なし |
| 記録の置き場 | アプリの中と、その控え（スマホのバックアップにも入る） | ブラウザの中だけ |
| 送る | 買い物リストも、スマホの共有の画面から LINE などへ | 試用の記録だけ |
| Android の［戻る］ | 開いている物を1つずつ閉じ、最後はアプリを下げる | ブラウザの動き |
| 記録の引っ越し | ホーム画面の版の「データ」で書き出して、アプリで読み込む（逆もできる） | 同じ |
| 新しい版 | ダウンロードのリンクから、上から入れる（記録は残る。ストアに出したら、ストアから） | 開くと自分で確かめる |

- AI（書き込みの読み取りと「今週のおすすめ」）は、ホーム画面に置く版と同じサーバー（`https://kimetoku.netlify.app/`）に頼む。サーバーに AI の鍵がないあいだと、電波がないときは、アプリの計算だけで動く。
- 記録は、そのスマホの中だけにある（ほかの家族のスマホや、ホーム画面に置く版とは、つながらない）。

### 通知の決まり

- 通知は、スマホの中だけで予約する（サーバーは使わない）。無料版でも有料版でも届く。冷凍の食材を出しておく知らせだけは、有料版。食べる時間を決めた人がいれば、夕食の通知に「ママは20時まで」と添える。
- アプリを開くたび・献立や設定を変えるたびに、14日先までの分を予約し直す。14日のあいだ一度も開かなければ、通知は止まる。
- はじめて献立ができたときに、受け取るかを1回だけ聞く。あとからは「家族と設定」→「通知」で、種類ごとに入れる・切る・時刻を変える。
- Android 14 からは、時刻ちょうどに出す許し（アラームとリマインダー）が、はじめは出ていない。許しがないあいだ、毎日の通知は、スマホがほかの用事とまとめて出すので、遅れることがある（長くて1時間）。料理のタイマーだけは、許しがなくても遅れないようにしてある（`TimerAlarm.java`）。許しは、「家族と設定」→「通知」のボタンから出せる。
- iPhone で「集中モード」や「時刻指定要約」（通知をまとめて届ける設定）を使っているあいだは、通知が出なかったり、あとでまとめて届いたりする。料理のタイマーも同じ（[iPhone の通知の設定](https://support.apple.com/ja-jp/guide/iphone/iph7c3d96bab/27/ios/27)）。

## 動かし方

Node.js 24 以上がいる。先に `prototype/` の部品も入れておく。

```sh
npm ci --prefix ../prototype
npm ci
npm run check         # 型の検査・テスト・画面のビルド（dist/）と、その検査
npm run sync          # 画面を作って、Android と iPhone のプロジェクトに入れる（sync:android・sync:ios で片方だけ）
```

**Android**（JDK 21 と Android SDK 37）：

```sh
cd android
./gradlew assembleTrial    # スマホに入れて試すアプリ：app/build/outputs/apk/trial/app-trial.apk
./gradlew bundleRelease    # ストアに出す形：app/build/outputs/bundle/release/app-release.aab（鍵がなければ、鍵なし）
```

**iPhone**（Mac と Xcode 27）：`npm run sync:ios` のあと、`ios/App/App.xcodeproj` を Xcode で開いて動かす。

- アプリの版は、`package.json` の `version` だけに書く（1.2.3 → 番号は 10203。Android も iPhone も、ここから決まる）。ストアに出すたびに上げる。
- アイコン・起動の絵・タイマーの音は、[scripts/make-assets.mjs](scripts/make-assets.mjs) で作って、リポジトリに入れてある。

## 中身

| 所 | 中身 |
|---|---|
| `src/main.ts` | 入口。端末の機能を渡して、`prototype/src/ui` の画面を出す |
| `src/device.ts`・`src/notices.ts`・`src/parts.ts` | 端末の機能（通信・共有・コピー・控え・通知・スマホの設定を開く）。画面との約束は `prototype/src/device/index.ts` |
| `src/fonts.ts` | 書体（アプリの中に入れる。`public/licenses/` に、その許諾の文） |
| `public/unsupported.html` | Android の画面を出す部品が古すぎるとき（WebView 105 より前）の案内（Android 9 までは、Chrome が画面を出す部品も兼ねている）。部品がまったくないときは、`android/app/src/main/res/layout/no_webview.xml` の文だけの案内 |
| `android/`・`ios/` | それぞれのアプリ。自分で書いた所は、`SettingsPlugin`（スマホの通知の設定を開く）、Android の `TimerAlarm`（料理のタイマーの通知を遅らせない）、iPhone の `SceneDelegate`（窓を作って画面を出す。iOS 18 からしかない部品に頼らない作り）と、色・アイコン・起動の絵 |
| `scripts/check-dist.mjs` | アプリに入れる画面の検査（外から読む物がないか・大きさ） |
| `scripts/android-check.mjs`・`scripts/ios-check.mjs` | 下の「確かめ方」 |
| `scripts/publish-android.mjs` | Android のダウンロードのリンクの中身を入れ替える（下の「確かめ方」の `publish`） |

## 確かめ方（GitHub）

`mobile/` か `prototype/src/` を変えて push すると、GitHub で Android の組み立てとテストが動く。iPhone の組み立ては、`mobile/ios/` などを変えたときだけ。触って確かめるところまでは、手で動かす（GitHub の Actions で、下のどちらかを選んで［Run workflow］）。鍵や秘密は使わない。

GitHub の Mac は数が少なく、15分待っても空かないと取り消される（アプリのせいではない）。そのときは、あとでもう一度動かす。

- **[スマホアプリ（Android）](../.github/workflows/mobile-android.yml)**：組み立てて、エミュレーター（Android 17・14・16のタブレットと、画面を出す部品が古い11・8）に入れ、人と同じように触って確かめる（はじめの設定、前の版の上から入れても記録が残ること、体に合わせる設定、通知の許可、タイマーの通知が何秒おくれるか、［戻る］、暗い画面、大きな文字、電波なし、共有、再起動のあとの予約など）。手で動かすときに選べる物は2つ：`before`（先に入れておく前の版。コミットの番号。空なら、いまダウンロードできる版）と、`publish`（全部通ったら、下のダウンロードのリンクの中身を、その版に入れ替える）。入れ替えは `scripts/publish-android.mjs`：新しいファイルが届いて、中身が同じと分かってから入れ替え、途中で失敗したら前のファイルに戻す（リンクが切れない）。
- **[スマホアプリ（iPhone）](../.github/workflows/mobile-ios.yml)**：実機に入れる形で組み立ててから、シミュレーター（iPhone と iPad）で触って確かめる。起動したばかりのシミュレーターは、見えない所の支度で忙しく、通知の問い合わせに10分より長く答えないことがある。答えて、Mac が落ち着くのを待ってから始める（待たないと、アプリと関係なく、通知も画面も何十秒もおくれる）。古い iOS（使える中でいちばん古い 16.4 と、17.5）の小さい iPhone でも、同じように触る（新しい iOS では起きない不具合を見つけるため）。
- 写真と結果は、実行の画面のいちばん下の Artifacts にある（14日で消える）。
- 画面の流れだけなら、手もとの Chrome でも同じ確かめが走る：`dist/` を開けるようにして（`python3 -m http.server 5460 -d dist`）、`--remote-debugging-port=9334` を付けた Chrome に `node scripts/android-check.mjs --web http://127.0.0.1:5460/ --port 9334 --out shots`（`--size 1280x800` で画面の大きさを変える）。
- つまみや時計は、かならず指の動き（タッチ）で確かめる。マウスだと動くのに、指だと画面の送りに取られて動かない、ということがある（食べる時間の時計で、実際にあった）。

エミュレーターとシミュレーターは、本物のスマホとは違う（メーカーごとの省電力の決まりで、通知が遅れたり止まったりする機種がある）。

## Android に入れる

**[きめとくをダウンロードする](https://github.com/k6-commits/kondate/releases/download/android/kimetoku.apk)**（Android 8 から。約13MB。リンクはいつも同じで、中身は新しい版）

1. Android のスマホで、上のリンクを開く。
2. ダウンロードしたファイルを開いて、［インストール］を押す。「この提供元のアプリを許可」と出たら、許可する。Google Play プロテクトが確かめると言ったら、そのまま進める。
3. ホーム画面の「きめとくβ」を開く。

前の版が入っていたら、消さずに、そのまま上から入れる（記録は残る）。

- リンクを知っている人は、だれでもダウンロードできる。家族の記録は入っていない（記録は、入れたスマホの中だけ）。
- 入れるのは、このリンクの物だけにする。鍵（`android/app/trial.keystore`）はリポジトリに入れてあり、秘密ではないので、ほかの人が作った物でも、同じ「きめとくβ」として上から入ってしまう。
- Galaxy で入らないときは、［セキュリティおよびプライバシー］→［自動ブロッカー］を、入れるあいだだけ切る（[Samsung の説明](https://www.samsung.com/us/support/answer/ANS10003636)）。
- Mac があれば、ケーブルでつないで入れることもできる（[../mac/README.md](../mac/README.md) の入れる係。スマホの「USB デバッグ」を使う）。
- 名前は「きめとくβ」、番号は `app.netlify.kimetoku.trial`。ストアに出すアプリとは別になる（並べて入れられる）。

**次の版を出すとき**：`package.json` の `version` を上げて push し、GitHub の Actions で「スマホアプリ（Android）」を、`publish` に印を付けて動かす。全部通ると、リンクの中身が替わる。

### Google の「開発者の確認」

Google は、名乗り出ていない開発者のアプリを、ストアの外から入れにくくする決まり（[developer verification](https://developer.android.com/developer-verification/guides)）を広げている。いまはブラジル・インドネシア・シンガポール・タイのストアだけで、[リンクから入れるアプリは、まだ対象になっていない](https://developer.android.com/developer-verification/guides/faq)。[2027年1月から、数か月かけて、すべての国と、すべての入れ方に広がる](https://developer.android.com/blog/posts/android-developer-verification-2027)（日本の日付は、まだ出ていない。2026年12月29日に確かめた）。

日本でも始まったら、スマホの持ち主が一度だけ手続き（開発者向けの設定 → 再起動 → 1日待つ → 指紋や暗証で本人の確認）をしないと、新しく入れることも、上から入れることもできなくなる。続ける道は、次のどれか：

- ストアに出す（下の「ストアに出すまで」）。
- [限られた配布のアカウント](https://developer.android.com/developer-verification/guides/limited-distribution)を作る。無料で、身分証明書はいらない。50台まで、スマホを1台ずつ登録する。[だれも使ったことのないアプリの番号が要る](https://support.google.com/android-developer-console/answer/17131204?hl=en)ので、いまの「きめとくβ」とは別のアプリになりそう（記録は、「データ」の書き出しと読み込みで移す）。
- ケーブルでつないで入れる（この決まりの外）。

## iPhone に入れる

iPhone には、APK のような入れ方がない。下の TestFlight か、Mac の Xcode からつないで入れる（無料の Apple Account だけだと、入れたアプリは7日で開けなくなる）。

## ストアに出すまで

まだ、どちらのストアにも出していない。登録とお金の支払いは、持ち主が自分の名前で行う（2026年12月に、公式のページで確かめた。変わることがある）。

| | Google Play（Android） | App Store（iPhone） |
|---|---|---|
| 登録料 | 25米ドル（1回だけ） | 年99米ドル |
| 出す前のテスト | 個人のアカウントは、12人以上に14日間続けて試してもらってから、公開を申し込める | TestFlight で、チーム100人・ほかの人1万人まで（ほかの人に配る最初の版は、審査がある） |
| 登録に要る物 | 本人の名義のクレジットカード（身分証明書を求められることがある） | 2ファクタ認証を入れた Apple Account と、本人の名義のクレジットカード（組織は D-U-N-S 番号も） |
| アプリに要る物 | プライバシーポリシー（ストアの説明と、アプリの中の両方に）・説明の文・画面の写真・年齢についての質問への答え | 同じ |

もと：[Google Play の登録](https://support.google.com/googleplay/android-developer/answer/6112435?hl=ja)・[新しい個人アカウントのテスト](https://support.google.com/googleplay/android-developer/answer/14151465?hl=ja)・[Google Play のユーザーデータの決まり](https://support.google.com/googleplay/android-developer/answer/10144311?hl=ja)・[Apple Developer Program](https://developer.apple.com/jp/programs/enroll/)・[TestFlight](https://developer.apple.com/jp/testflight/)・[App Store の審査の決まり](https://developer.apple.com/jp/app-store/review/guidelines/)

まだ作っていない物：

- **プライバシーポリシー**：運営する人の名前と連絡先が要る。できたら、アプリの「きめとくについて」からも開けるようにする。
- **ストアの鍵**：Android は、アップロード用の鍵を作り、`android/keystore.properties`（リポジトリに入れない）に書く。Google Play の「Play アプリ署名」を使えば、なくしても作り直せる。iPhone は、Xcode で Apple のチームを選ぶ。鍵とその暗証は、リポジトリにもチャットにも書かない。
- **集中モードのあいだも出るタイマー（iPhone）**：Xcode で「Time Sensitive Notifications」を足し、料理のタイマーに `interruptionLevel: 'timeSensitive'` を付ける。Apple のチームを選んだあとの仕事。
- **アプリの番号**：いまは `app.netlify.kimetoku`。ストアに一度出すと、もう変えられない（変えるなら、その前に）。

App Store の審査には「再パッケージした Web サイトの域を超える」こと（4.2）という決まりがある。通知・電波なしで動くこと・共有・控えは、そのための理由にもなる。通るかどうかは、Apple が決める。

## 確かめたこと（2026年12月30日）

どれも疑似の端末（エミュレーターとシミュレーター）の中で、人と同じように触って確かめた。配っている Android のアプリは 1.1.3（「体に合わせる」の見直しで見つけた所を直した版）。

| 端末 | 版 | 確かめたこと | 結果 |
|---|---|---|---|
| Android 17・14 | 1.1.3 | 前の版（1.1.1）の上から入れる（記録が残る）・はじめの設定・キーボード・通知の許可・体に合わせる設定（つまみと時計を指でなぞる）・食べた物・盛りつけ・タイマー（アプリが終わらされたあとも）・［戻る］・暗い画面・大きな文字・電波なし・共有・控え・再起動など 26個 | どちらも26個とも通った |
| Android 16 のタブレット | 1.1.3 | 縦と横の画面・前の版の上から入れる・体に合わせる設定・暗い画面など 11個 | 11個とも通った |
| Android 11・8（画面を出す部品が古い） | 1.1.3 | 更新のしかたの案内 | どちらも出た |
| Android 13〜8（Google のサービスなし） | 1.0.0 | 上のスマホと同じ流れ 21〜23個 | すべて通った |
| iPhone 18 Pro（iOS 27） | 1.1.2 | はじめの設定・キーボード・通知の許可・体に合わせる設定・トーク・タイマー（アプリを終わらせたあとも）・共有・向き・控え・暗い画面など 10個 | 10個とも通った |
| iPad mini（iOS 27） | 1.1.2 | はじめの設定・キーボード・通知の許可・体に合わせる設定・トーク・共有・横の画面・控え・暗い画面など 9個 | 9個とも通った |
| iPhone SE（iOS 17・16.4） | 1.1.2 | 上の iPhone と同じ 10個 | どちらも10個とも通った |
| iPhone SE（iOS 26・18） | 1.0.0 | 上の iPhone と同じ流れ（体に合わせる設定を除く）9個 | どちらも9個とも通った |

- 通知のおくれ（Android）：料理のタイマーは 0〜1.8秒、夕食の通知は 0秒（1秒に満たない）。スマホを再起動しても、予約（13〜14件）はそのまま残った。
- 通知のおくれ（iPhone）：Mac が落ち着くのを待って測った22回（iOS 27・17・16.4）は、どれも時間から1〜3秒までに出た（見に行く間隔を含む）。待たずに測った24回では、20回が1〜4秒、4回が8〜23秒（iOS 26 と 27）。
- 通知を押してから、その手順が見えるまで（iPhone）：待って測った回では、アプリが後ろにあるとき1〜2秒、終わらせてあったとき2〜9秒。混んだ Mac では、30秒あまりかかったことが1回ある。
- 疑似の Android は、絵を描く部品がなく、計算だけで描くので遅い。タブレットでは、開いて最初の1枚に2〜6秒かかり（ホーム画面も2〜4秒止まる）、5秒を超えた2回は「応答していません」として終わらされた。Android の、遅い疑似端末のための設定で、見なすまでを20秒に延ばして確かめている（[scripts/check/adb.mjs](scripts/check/adb.mjs) の `patient`）。本物のタブレットの速さは、まだ測っていない。

## まだ確かめていないこと

- 本物の iPhone と Android での動き（通知・音・振動・画面を消さない設定・共有の相手のアプリ）。
- 本物の AI の答え（サーバーに鍵が入ってから）。
- ストアの審査。
