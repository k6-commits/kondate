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
CENTER=com.apple.notificationcenterui # Mac の通知を、画面に出す係
TOOLS=$(mktemp -d)
T=$TOOLS/touch
mkdir -p "$OUT"
: > "$OUT/results.txt"
count=0
bad=0
photo=

xcrun swiftc -O -swift-version 5 "$HERE/touch.swift" -o "$T" || exit 1
(cd "$HERE/.." && node checks/seed.mjs "$TOOLS/seed") || exit 1

say() { echo "$1" | tee -a "$OUT/results.txt"; }
shot() {
  count=$((count + 1))
  photo=$OUT/$(printf %02d "$count")-$1.png
  # この Mac が自分で出した問いが、窓の上に出ていたら、よけてから写す。
  "$T" aside 2> /dev/null | grep -v 'よける物はない' | tee -a "$OUT/results.txt"
  screencapture -x "$photo"
}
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
    return 1
  fi
}
# 出た物が、決まった物と同じか・前と変わったか。
same() { echo "$1" && [ "$1" = "$2" ]; }
changed() { echo "$1 → $2" && [ "$1" != "$2" ]; }
# 写して、窓の中身が描けているかも見る（絵のある画面だけ）。
drawn() {
  shot "$1"
  check "画面が描けている：$1" "$T" drawn "$photo"
}
lights() { check "窓の丸は、帯の真ん中：$1" "$T" lights; }
now() { perl -MTime::HiRes=time -e 'printf "%.1f", time'; }
since() { perl -e 'printf "%.1f", $ARGV[1] - $ARGV[0]' "$1" "$(now)"; }
running() { pgrep -f "$APP_PATH/Contents/MacOS/kimetoku" > /dev/null; }
# いちばん手前にいるのが、ほかのアプリか。
behind() {
  local front
  front=$(lsappinfo info -only bundleid "$(lsappinfo front)")
  echo "$front"
  case $front in *"$ID"*) return 1 ;; esac
}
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
# 通知の画面にある物を、書き出す（動いていなければ、失敗で終わる）。
center() { APP=$CENTER "$T" list > "$OUT/list-$1.txt" 2>&1; }
# この Mac が自分で出している知らせ（GitHub の Mac では、「App Background Activity」や「ヒント」）は、小さい画面だと窓のボタンにかぶさるので、閉じる。
quiet() {
  for _ in 1 2 3 4 5 6; do
    APP=$CENTER "$T" act 閉じる 2> /dev/null || break
    sleep 1
  done
}
# 本物のマウスの合図が、画面に届いているか：キーで今週の献立にしてから、並びの［家族と設定］を押す。
pressed() {
  "$T" key cmd+2
  "$T" gone 家族を加える 5 > /dev/null && sleep 0.5 && "$T" click 家族と設定 && "$T" wait 家族を加える 5
}
# ［終了］して、終わるのを待つ。
quit() {
  local began
  began=$(now)
  "$T" key cmd+q
  while running && [ "$(perl -e 'print $ARGV[0] < 10 ? 1 : 0' "$(since "$began")")" = 1 ]; do sleep 0.1; done
  since "$began"
  ! running
}
# 帯の、つかめる所（題の右の、何もない所）。
bar() { "$T" window | awk '{ print int($1 + $3 / 2), $2 + 20 }'; }

echo "== はじめて開く"
fresh
began=$(now)
start
check "はじめの画面が出る" "$T" wait 自分の家族で始める 30
say "    開いてから $(since "$began")秒"
sleep 1
drawn welcome
lights 開いたとき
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
drawn talk-first
"$T" list > "$OUT/list-talk.txt" 2>&1

echo "== 通知の許し"
notices=yes
allowed= # 通知を出してよいと、答えられたか
if ! center notice-none; then
  notices=
  say "--  この Mac では、通知を画面に出す係（NotificationCenter）が動いていない。通知が出るところは、見ていない"
fi
quiet
check "［受け取る］" "$T" click 受け取る
check "どこで答えるかを伝える" "$T" wait 画面の右上に出た 10
if [ "$notices" ]; then
  check "右上に知らせが出る" env APP="$CENTER" "$T" wait 'きめとく”の通知' 60
fi
sleep 1
shot notice-ask
center notice-ask
if [ "$notices" ]; then
  # 人がするように、マウスを重ねて、選ぶボタンを出してみる（出方は Mac の版でちがうので、写しておく）。
  APP=$CENTER "$T" hover 'きめとく”の通知' 2> /dev/null
  sleep 1
  shot notice-hover
  center notice-hover
  if APP=$CENTER "$T" click オプション 2> /dev/null; then
    sleep 1
    shot notice-options
    center notice-options
    "$T" key escape
    sleep 0.5
  fi
  check "右上の知らせで［許可］" env APP="$CENTER" "$T" act 許可 && allowed=yes
else
  check "答える前でも［いらない］でやめられる" "$T" click いらない
fi
check "通知の案内が消える" "$T" gone 通知の案内 10
sleep 1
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
check "切り取って貼っても、同じ文" same "$("$T" value きめとくへの書き込み)" 明日は飲み会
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
check "コピーした文に、買う物がある" grep -m1 '・' "$OUT/copied.txt"
check "［メールなどで送る］" "$T" click メールなどで送る
sleep 3
shot share
"$T" list > "$OUT/list-share.txt" 2>&1
"$T" key escape
sleep 1
shot share-closed

echo "== 窓"
before=$("$T" window)
"$T" drag $(bar) 40 30
sleep 0.5
after=$("$T" window)
check "帯をつかむと、窓が動く" changed "$before" "$after"
"$T" double $(bar)
sleep 1
check "帯を2回押すと、広がる" changed "$after" "$("$T" window)"
shot zoomed
lights 広げたとき
"$T" double $(bar)
sleep 1
check "もう一度2回押すと、元の大きさに戻る" same "$("$T" window)" "$after"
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
lights フルスクリーンから戻ったとき
check "フルスクリーンから戻っても、押せる" pressed
check "いちばん小さい窓は 400×560" same "$("$T" size 200 200 | cut -d' ' -f3-)" "400 560"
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
check "閉じたら、前に使っていたアプリに譲る" behind
start
sleep 1.5
shot reopened
lights 閉じて、また開いたとき
check "閉じて、また開いても、押せる" pressed
"$T" key cmd+w
sleep 1
check "閉じてから、Dock の絵を押す" env APP=com.apple.dock "$T" press きめとく
sleep 1.5
check "Dock から開いても、押せる" pressed
"$T" key cmd+m
sleep 2
shot minimized
APP=com.apple.dock "$T" list > "$OUT/list-dock.txt" 2>&1
check "しまったら、前に使っていたアプリに譲る" behind
# Dock には、アプリの絵と、しまった窓が並ぶ（どちらも同じ名前。しまった窓は右のほう）。
check "Dock の、しまった窓を押す" env APP=com.apple.dock "$T" press きめとく
sleep 2
lights しまって、戻したとき
check "しまって、戻しても、押せる" pressed
"$T" key cmd+m
sleep 2
start
sleep 2
check "しまってから、アプリの絵を押しても、戻る" pressed
before=$("$T" window)
"$T" key ctrl+cmd+f
sleep 3
"$T" key cmd+w
sleep 3
shot closed-full
check "フルスクリーンのまま閉じても、前に使っていたアプリに譲る" behind
start
sleep 3
shot reopened-full
say "    フルスクリーンのまま閉じて、また開いた窓：$("$T" window)（前は ${before}）"
check "フルスクリーンのまま閉じて、また開いても、押せる" pressed
if [ "$("$T" window)" != "$before" ]; then
  "$T" key ctrl+cmd+f
  sleep 3
fi
# フルスクリーンのまま終わっても、次は、いつもの窓で開く。
before=$("$T" window)
"$T" key ctrl+cmd+f
sleep 3
check "フルスクリーンのまま、［終了］で終わる" quit
start
"$T" wait 今週の献立 30 > /dev/null
sleep 1
check "次に開いた窓は、フルスクリーンの前の大きさ" same "$("$T" window)" "$before"
lights フルスクリーンのまま終わって、また開いたとき
check "［終了］で終わる" quit
defaults read "$ID" > "$OUT/defaults.txt" 2>&1
began=$(now)
start
check "もう一度開くと、記録が残っている" "$T" wait 今週の献立 30
say "    開いてから $(since "$began")秒"
sleep 1
drawn again

echo "== 控えから戻す・料理のタイマー"
fresh
defaults write "$ID" kept:kimetoku:v1:mirror -string "$(cat "$TOOLS/seed/mirror")"
start
check "画面の保存が消えても、控えから戻る" "$T" wait 作り方を見る 30
sleep 1
drawn seeded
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
check "料理モードのあいだは、画面が消えない" grep -o -E 'kimetoku.*PreventUserIdleDisplaySleep' "$OUT/awake.txt"
check "［はかる］" "$T" click はかる
sleep 1
shot timer-running
sleep 49
# 窓を閉じて待つ。
"$T" key cmd+w
if [ ! "$allowed" ]; then
  sleep 15
  start
elif check "窓を閉じていても、時間になったら通知が出る" env APP="$CENTER" "$T" wait 時間です 40; then
  shot timer-notice
  center timer-notice
  check "通知を押すと、窓が開く" env APP="$CENTER" "$T" click 時間です || start
else
  center timer-missing
  start
fi
check "画面でも、時間になっている" "$T" wait 時間です 15
sleep 1
shot timer-window

echo "== 暗い見た目"
osascript -e 'tell application "System Events" to tell appearance preferences to set dark mode to true' || defaults write -g AppleInterfaceStyle Dark
sleep 2
drawn dark
lights 暗い見た目に変わったとき
stop
start
"$T" wait 今週の献立 30
sleep 1
drawn dark-again
lights 暗い見た目で開いたとき
ps -A -o rss,%cpu,comm | grep -i -E 'kimetoku|WebKit' > "$OUT/memory.txt"
osascript -e 'tell application "System Events" to tell appearance preferences to set dark mode to false' || defaults delete -g AppleInterfaceStyle
sleep 1
lights 明るい見た目に戻ったとき

echo "== Intel の Mac の分"
stop
open --arch x86_64 "$APP_PATH"
check "Intel の Mac の分も開く" "$T" wait 今週の献立 60
sleep 1
drawn intel
stop

log show --last 20m --style compact --predicate 'process == "kimetoku"' > "$OUT/app-log.txt" 2>&1
# 通知の係が、このアプリの通知をどう扱ったか。
log show --last 20m --info --style compact --predicate 'process == "usernoted" OR process == "NotificationCenter"' 2>&1 | grep -a "$ID" > "$OUT/notice-log.txt"
ls "$HOME/Library/Logs/DiagnosticReports" > "$OUT/crashes.txt" 2>&1
cp "$HOME"/Library/Logs/DiagnosticReports/kimetoku* "$OUT/" 2> /dev/null

say "$count 枚の写真、NG は $bad"
[ "$bad" = 0 ]
