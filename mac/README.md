# きめとくの Mac アプリ

ホーム画面に置く版（[../prototype/README.md](../prototype/README.md)）や、スマホアプリ（[../mobile/README.md](../mobile/README.md)）と同じ画面・同じ計算を、Mac のアプリにしたもの。画面のファイルはアプリの中に全部入っていて、インターネットにつながっていなくても開く。画面を別に作らないので、`prototype/src` を直せば、Mac のアプリも同じだけ変わる。

土台は、Swift で書いた小さな窓（`app/`）。画面は、Mac に入っている Safari の部品（WebKit）が出すので、アプリは小さい。macOS 13.3 からの Mac で動く（Apple のチップの Mac も、Intel の Mac も）。

## Mac アプリだけにあること

| | Mac アプリ |
|---|---|
| 画面 | 広い窓では、左にメニュー、まん中にトーク、右に献立・買い物リストなどを並べて出す。窓を細くすると、スマホと同じ1列になる |
| メニューとキー | 画面の上のメニューから、どの画面にも行ける（⌘1〜⌘8）。文字の大きさは ⌘+ と ⌘- |
| 通知 | 今日の夕食（16:00）・買い物の日の朝（8:00）・料理のタイマー。Mac が動いているあいだだけ出る |
| 送る | 買い物リストを、Mac の共有のメニューからメールなどへ |
| 記録の置き場 | アプリの中と、その控え（この Mac の中だけ） |
| 記録の引っ越し | スマホの「家族と設定」→「データ」で書き出して、Mac で読み込む（逆もできる） |

- 窓を閉じても、アプリは終わらない（前に使っていたアプリに切り替わる。Dock の絵を押すと、また開く）。終わるのは［きめとく］→［きめとくを終了］。
- 記録は、その Mac の中だけにある（スマホや、ホーム画面に置く版とは、つながらない）。
- AI（書き込みの読み取りと「今週のおすすめ」）は、ホーム画面に置く版と同じサーバー（`https://kimetoku.netlify.app/`）に頼む。
- 通知は、アプリを開くたび・献立や設定を変えるたびに、14日先までの分を予約し直す。14日のあいだ一度も開かなければ、通知は止まる。

## 入れ方（使う人）

`kimetoku-mac-2.zip`（きめとく・スマホの試し用の APK・入れる係などが入っている）を「ダウンロード」に受け取って、［ターミナル］に、次の1行を貼り付けて Return を押す。

```sh
cd ~/Downloads && { [ -d kimetoku-mac-2 ] || ditto -xk kimetoku-mac-2.zip .; } && bash kimetoku-mac-2/install.sh
```

入れる係（[scripts/install.sh](scripts/install.sh)）がすること：

1. きめとくを「アプリケーション」に入れ、デスクトップにアイコン（そこへのリンク）を置いて、開く。前に入れた物があれば、入れ替える（記録は残る）。
2. ケーブルでつないだ Android のスマホに、試し用の「きめとくβ」を入れて開く。そのために、Google の道具（Platform-Tools）を、[使う決まり](https://developer.android.com/studio/terms)に同意したあとで一時の場所に取ってきて、終わったら消す。スマホでは、先に「USB デバッグ」を入れておく。

ターミナルをふだん使わない Mac では、貼り付けたときに「[マルウェアの可能性があるため、ペーストはブロックされました](https://support.apple.com/ja-jp/127377)」と出る（macOS 26.4 から。ブラウザなどから写した1行には、中身に関係なく出る）。この1行がすることは上のとおりなので、それでよければ［このままペースト］を押す。

はじめに、ターミナルが「ダウンロード」や「デスクトップ」を使ってよいかを Mac が聞いてきたら、許可する。Apple のチップのノートの Mac は、スマホをつなぐと「[このUSBアクセサリをこのMacに接続しますか？](https://support.apple.com/ja-jp/102282)」と聞いてくるので、許可する。

ターミナルを使わないなら：zip を開いて、中の「きめとく」を「アプリケーション」に移し、ダブルクリックする。Apple の開発者の署名がないので、はじめは止められる。［システム設定］→［プライバシーとセキュリティ］のいちばん下の［このまま開く］で開く（[Apple の説明](https://support.apple.com/ja-jp/102445)）。入れる係で入れると止められないのは、置いたアプリから「インターネットから取ってきた」印を取るため。

スマホだけ、あとから入れるとき：`bash ~/Downloads/kimetoku-mac-2/install.sh phone`

やめるとき：「アプリケーション」の「きめとく」と、デスクトップのアイコンを、ゴミ箱に入れる。記録も消すなら、その前に「家族と設定」→「データ」→［リセット］。

## ほかの人に配る（署名と公証）

Apple の開発者の署名と公証を付けると、受け取った人は、ターミナルも［システム設定］も使わずに開ける（はじめの1回だけ、開いてよいかを聞かれる）。配るのは `kimetoku.dmg` の1つだけで、開くと「きめとくを、右のフォルダに移してください」と出る。いるのは、[Apple Developer Program](https://developer.apple.com/jp/programs/enroll/) の登録（年 US$99）。

1. **はじめの1回だけの準備**。登録した本人（Account Holder）が、自分の Mac の［ターミナル］で、次の1行を動かす。

   ```sh
   bash ~/Downloads/kimetoku-mac-2/signing-setup.sh
   ```

   [scripts/signing-setup.sh](scripts/signing-setup.sh) が、順に案内する：署名の証明書（Developer ID Application）を作る → Apple のアプリ用パスワードを作る → 1つにまとめた値を、GitHub のシークレット `MAC_SIGNING` に入れる。鍵はその Mac で作り、GitHub のほかには送らない。
2. **配る形にする**。Actions → [Mac アプリを配る形にする](../.github/workflows/mac-release.yml) → Run workflow。GitHub の Mac が、署名して、Apple の検査（公証）に出し、受け取った人と同じように開いてみる（`checks/disk.sh`）。
   - `seal`：このリポジトリの実行の結果は、だれでも取れる。公開すると決めるまでは、受け取る人の鍵をかけて置く。
   - `publish`：公開する。GitHub の Release に置いて、いつも同じリンク（`https://github.com/k6-commits/kondate/releases/latest/download/kimetoku.dmg`）で取れるようにする。
   - `practice`：練習。その場で作った証明書で署名して、Apple には送らない。

- 署名には、登録した名前が入る。受け取った人は、その名前を見ることができる。
- 証明書の期限が切れても、それまでに配った物は動く（[Apple の説明](https://developer.apple.com/support/developer-id/)）。新しく配るには、準備をもう一度する。
- やめるとき：GitHub の `MAC_SIGNING` を消し、Apple のアプリ用パスワード `kimetoku` を消す。

## 作り方

画面だけなら、どのパソコンでも作れる。Node.js 24 以上がいる。先に `prototype/` の部品も入れておく。

```sh
npm ci --prefix ../prototype
npm ci
npm run check         # 型の検査・テスト・画面のビルド（dist/）と、その検査
```

アプリにするのは、Mac だけ（Xcode か、その Command Line Tools がいる）。

```sh
npm run app           # out/きめとく.app（Apple のチップと Intel の両方が入る）
bash scripts/make-package.sh out/きめとく.app kimetoku-trial.apk 出す所   # 渡す zip
```

- Mac がなくても、GitHub で作れる（下の「確かめ方」）。できた `app-macos-15` を取ってきて、`make-package.sh` にかける（`make-package.sh` は Linux でも動く）。
- 版は、`package.json` の `version` だけに書く。
- 絵（`app/AppIcon.icns` と、配る dmg のうしろの `app/disk.png`）は [scripts/make-icon.mjs](scripts/make-icon.mjs) で作って、リポジトリに入れてある。

## 中身

| 所 | 中身 |
|---|---|
| `src/main.ts` | 入口。Mac の機能を渡して、`prototype/src/ui` の画面を出す |
| `src/device.ts` | Mac の機能（通信・共有・コピー・控え・通知）。画面との約束は `prototype/src/device/index.ts` |
| `src/bridge.ts` | 窓のほう（Swift）との話し方。頼む言葉と、知らせてもらう言葉は、ここと `app/Bridge.swift` にだけ書く |
| `src/window.ts` | 窓の題の帯（つかむと窓が動く）と、文字の大きさ |
| `app/` | Swift で書いた窓：`MainWindow`（窓と画面）・`Menus`（上のメニュー）・`Notices`（通知）・`Bridge`（頼まれごと）・`WebFiles`（アプリの中の画面のファイルを出す） |
| `scripts/` | 作る係（`build-app.sh`・`make-package.sh`・`make-icon.mjs`）、画面の検査（`check-dist.mjs`）、入れる係（`install.sh`）、署名して配る係（`signing-setup.sh`・`signing-keys.sh`・`release.sh`） |
| `checks/` | 下の「確かめ方」で動かす物。自分の Mac では動かさない（記録や Mac の設定を変える） |

画面の Mac だけの決まりは `prototype/src/ui/mac.css` と、`onMac()` を使っている所にある。

## 確かめ方（GitHub）

`mac/` を変えて push すると、GitHub の Mac で、テストと組み立てが動く。手で動かすと（Actions → [Mac アプリ](../.github/workflows/mac.yml) → Run workflow）、続けて次の4つも、3種類の Mac（macOS 15・26 と、Intel の macOS 15）でする。

- 渡す zip にして、使う人と同じ手順（上の1行）で入れてみる（`checks/installer.sh`）。スマホの分は偽物の道具で。本物の道具とエミュレーターの Android で試すのは、[スマホアプリ（Android）](../.github/workflows/mobile-android.yml)の中。
- 入れたアプリを開いて、本物のマウスとキーボードの合図で触る（`checks/walk.sh`）：はじめの設定、通知の許可、トーク、上のメニュー、共有とコピー、窓の大きさ、閉じる・開く・終わる、控えから戻す、料理のタイマーの通知、暗い見た目、Intel の Mac の分。
- 日本語入力のまま、トラックパッドに軽く触れたときと同じ合図（押す・離すが、ほとんど同時）を何回も送って、毎回効くかを見る（`checks/taps.sh`）。書きかけの文字があるときも。
- その Mac の WebKit で、画面をいろいろな幅で開いて、変な所（かっこのすぐあと、言葉や数の途中）で折れている行がないか探す（`checks/lines.sh`）。折り返しの決まりは、macOS の版で変わる。

写真と結果は、実行の画面のいちばん下の Artifacts にある（14日で消える）。

- macOS 27 の Mac は、GitHub では `xcode-27` という名前。空くまで長く待つことがあるので、はじめの並びには入れていない（`macs` に `["xcode-27"]` と書いて、別に動かす）。
- `macos-26-intel` は使わない。Mac の係のほうがくり返し落ちていて、アプリのせいかどうかを見分けられない。
