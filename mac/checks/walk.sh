#!/bin/bash
# 組み立てた Mac のアプリを開いて、人と同じように触って確かめる（GitHub の .github/workflows/mac.yml が動かす。Mac だけ）。
# 自分の Mac では動かさない：アプリの記録を消し、Mac の見た目の設定も変える。
#
# 使い方：bash checks/walk.sh きめとく.app 出す所
# 出す所に、写真（番号-名前.png）と、結果（results.txt。OK か NG で始まる行）を残す。NG が1つでもあれば、失敗で終わる。
set -u
APP_PATH=$1
OUT=$2
HERE=$(cd "$(dirname "$0")" && pwd)
ID=app.netlify.kimetoku.mac
TOOLS=$(mktemp -d)
T=$TOOLS/touch
mkdir -p "$OUT"
: > "$OUT/results.txt"
count=0
bad=0

xcrun swiftc -O -swift-version 5 "$HERE/touch.swift" -o "$T" || exit 1
(cd "$HERE/.." && node checks/seed.mjs "$TOOLS/seed") || exit 1

shot() {
  count=$((count + 1))
  screencapture -x "$OUT/$(printf %02d "$count")-$1.png"
}
say() { echo "$1" | tee -a "$OUT/results.txt"; }
ok() { say "OK  $1"; }
ng() {
  say "NG  $1"
  bad=$((bad + 1))
  shot "x"
}
# check 何を … 命令 … 命令がうまくいけば OK、だめなら NG。
check() {
  local what=$1 said
  shift
  if said=$("$@" 2>&1); then
    [ -z "$said" ] || said="（${said}）"
    ok "$what$said"
  else
    ng "${what}：$said"
  fi
}
now() { perl -MTime::HiRes=time -e 'printf "%.1f", time'; }
since() { perl -e 'printf "%.1f", $ARGV[1] - $ARGV[0]' "$1" "$(now)"; }
running() { pgrep -f "$APP_PATH/Contents/MacOS/kimetoku" > /dev/null; }
start() { open "$APP_PATH"; }
# 閉じるように言って、終わるのを待つ。
stop() {
  pkill -f "$APP_PATH/Contents/MacOS/kimetoku"
  for _ in $(seq 50); do
    running || break
    sleep 0.1
  done
  sleep 0.5
}
# 終わらせて、記録を全部消す。
fresh() {
  stop
  defaults delete "$ID" > /dev/null 2>&1
  rm -rf "$HOME/Library/WebKit/$ID" "$HOME/Library/Caches/$ID"
}

echo "== はじめて開く"
fresh
began=$(now)
start
check "はじめの画面が出る" "$T" wait 自分の家族で始める 30
say "    開いてから $(since "$began")秒"
sleep 1
shot welcome
say "    窓：$("$T" window)"
"$T" list > "$OUT/list-welcome.txt" 2>&1

echo "== 家族を決める"
check "［自分の家族で始める］" "$T" click 自分の家族で始める
sleep 1
"$T" list > "$OUT/list-onboarding.txt" 2>&1
check "ニックネームの欄" "$T" click ニックネーム
check "ニックネームを打つ" "$T" type ママ
sleep 0.5
shot onboarding
for n in 1 2 3 4; do
  check "［次へ］$n" "$T" click 次へ
  sleep 0.7
done
shot onboarding-last
check "［この内容で始める］" "$T" click この内容で始める
check "通知の案内が出る" "$T" wait 受け取る 30
sleep 1
shot talk-first
"$T" list > "$OUT/list-talk.txt" 2>&1

echo "== 通知の許し"
check "［受け取る］" "$T" click 受け取る
sleep 3
shot notice-ask
APP=com.apple.notificationcenterui "$T" list > "$OUT/list-notice-ask.txt" 2>&1
APP=com.apple.notificationcenterui "$T" act 許可 || APP=com.apple.notificationcenterui "$T" act Allow
sleep 2
shot notice-asked
"$T" list > "$OUT/list-after-ask.txt" 2>&1

echo "== トーク"
check "書く所" "$T" click きめとくへの書き込み
"$T" type 明日は飲み会
sleep 0.5
"$T" key cmd+a
"$T" key cmd+x
sleep 0.3
"$T" key cmd+v
sleep 0.5
check "切り取って貼っても、同じ文" test "$("$T" value きめとくへの書き込み)" = 明日は飲み会
check "［送る］" "$T" click 送る
sleep 2
shot talk-sent

echo "== 上のメニュー"
for name in 買い物リスト 家族と設定 今週のおすすめ いまある物で作る 世界の料理 料理パスポート 今週の献立 トーク; do
  check "メニューの［${name}］" "$T" menu 移動 "$name"
  sleep 1.2
  shot "menu-$name"
done
check "［きめとくの使い方］" "$T" menu ヘルプ きめとくの使い方
sleep 1
shot help
"$T" key escape
sleep 0.5
check "［きめとくについて］" "$T" menu きめとく きめとくについて
sleep 1
shot about
"$T" key cmd+w
sleep 0.5
"$T" key cmd+3
sleep 1
shot key-3

echo "== 共有とコピー"
check "［テキストでコピー］" "$T" click テキストでコピー
sleep 0.5
pbpaste > "$OUT/copied.txt"
check "［メールなどで送る］" "$T" click メールなどで送る
sleep 3
shot share
"$T" list > "$OUT/list-share.txt" 2>&1
"$T" key escape
sleep 1
shot share-closed

echo "== 窓"
read -r x y w h < <("$T" window)
"$T" drag $((x + w / 2)) $((y + 20)) 40 30
sleep 0.5
say "    帯をつかんで (40, 30) 動かす：$x $y → $("$T" window)"
"$T" double $((x + 40 + w / 2)) $((y + 50))
sleep 1
say "    帯を2回押す：$("$T" window)"
shot zoomed
"$T" double $((x + 40 + w / 2)) $((y + 50))
sleep 1
say "    もう一度：$("$T" window)"
"$T" key cmd++
"$T" key cmd++
sleep 1
shot bigger
"$T" key cmd+0
sleep 0.5
"$T" key ctrl+cmd+f
sleep 3
shot full
"$T" list > "$OUT/list-full.txt" 2>&1
"$T" key ctrl+cmd+f
sleep 3
say "    いちばん小さく：$("$T" size 200 200)"
sleep 1
shot small
say "    細い窓：$("$T" size 480 760)"
sleep 1
shot narrow
say "    広い窓：$("$T" size 1100 700 40 40)"
sleep 1
shot wide
"$T" list > "$OUT/list-wide.txt" 2>&1

echo "== 閉じる・開く・終わる"
"$T" key cmd+w
sleep 1
shot closed
check "閉じても、動いている" running
start
sleep 1.5
shot reopened
began=$(now)
"$T" key cmd+q
while running && [ "$(perl -e 'print $ARGV[0] < 10 ? 1 : 0' "$(since "$began")")" = 1 ]; do sleep 0.1; done
if running; then ng "［終了］しても、終わらない"; else ok "［終了］で終わる（$(since "$began")秒）"; fi
defaults read "$ID" > "$OUT/defaults.txt" 2>&1
began=$(now)
start
check "もう一度開くと、記録が残っている" "$T" wait 今週の献立 30
say "    開いてから $(since "$began")秒"
sleep 1
shot again

echo "== 控えから戻す・料理のタイマー"
fresh
defaults write "$ID" kept:kimetoku:v1:mirror -string "$(cat "$TOOLS/seed/mirror")"
start
check "画面の保存が消えても、控えから戻る" "$T" wait 作り方を見る 30
sleep 1
shot seeded
check "［作り方を見る］" "$T" click 作り方を見る
sleep 1
shot recipe
check "［作りはじめる］" "$T" click 作りはじめる
sleep 0.7
for _ in $(seq "$(cat "$TOOLS/seed/step")"); do
  "$T" click 次へ
  sleep 0.5
done
shot cook
pmset -g assertions > "$OUT/awake.txt"
check "［はかる］" "$T" click はかる
sleep 55
"$T" key cmd+w
check "時間になる" "$T" wait 時間です 30
sleep 1
shot timer
APP=com.apple.notificationcenterui "$T" list > "$OUT/list-notice.txt" 2>&1
sleep 5
start
sleep 1
shot timer-window

echo "== 暗い見た目"
osascript -e 'tell application "System Events" to tell appearance preferences to set dark mode to true' || defaults write -g AppleInterfaceStyle Dark
sleep 2
shot dark
stop
start
"$T" wait 今週の献立 30
sleep 1
shot dark-again
ps -A -o rss,%cpu,comm | grep -i -E 'kimetoku|WebKit' > "$OUT/memory.txt"
osascript -e 'tell application "System Events" to tell appearance preferences to set dark mode to false' || defaults delete -g AppleInterfaceStyle

echo "== Intel の Mac の分"
stop
open --arch x86_64 "$APP_PATH"
check "Intel の Mac の分も開く" "$T" wait 今週の献立 60
sleep 1
shot intel
stop

log show --last 20m --style compact --predicate 'process == "kimetoku"' > "$OUT/app-log.txt" 2>&1
ls "$HOME/Library/Logs/DiagnosticReports" > "$OUT/crashes.txt" 2>&1
cp "$HOME"/Library/Logs/DiagnosticReports/kimetoku* "$OUT/" 2> /dev/null

say "$count 枚の写真、NG は $bad"
[ "$bad" = 0 ]
