#!/bin/bash
# 調べ物：macOS 27 で、しばらく使ったあとに、マウスで押しても効かなくなったのはなぜか（調べ終わったら消す）。
# はじめて開いてから、walk.sh と同じ手順をした（途中では押さない）あとで、1回だけ押して、効くかを見る。手順を1つずつ抜いて、どれのせいかを探す。
# それを、macOS 27 の新しい決まり（NSViewGestureRecognizerIsExclusive）を使うときと、使わないときで比べる。
# 使い方：bash checks/probe.sh きめとく.app 出す所
set -u
APP_PATH=$1
OUT=$2
HERE=$(cd "$(dirname "$0")" && pwd)
ID=app.netlify.kimetoku.mac
TOOLS=$(mktemp -d)
T=$TOOLS/touch
P=$TOOLS/probe
mkdir -p "$OUT"
: > "$OUT/results.txt"
xcrun swiftc -O -swift-version 5 "$HERE/touch.swift" -o "$T" || exit 1
xcrun swiftc -O -swift-version 5 "$HERE/probe.swift" -o "$P" || exit 1

say() { echo "$1" | tee -a "$OUT/results.txt"; }
# はじめて開いて、家族を決めるところまで。通知の問いには、答えない（前に押せなくなったときと同じ）。
begin() {
  pkill -9 -x kimetoku
  sleep 1
  defaults delete "$ID" > /dev/null 2>&1
  rm -rf "$HOME/Library/WebKit/$ID" "$HOME/Library/Caches/$ID"
  open "$APP_PATH"
  "$T" wait 自分の家族で始める 30 > /dev/null || return 1
  sleep 1
  "$T" aside > /dev/null 2>&1
  "$T" click 自分の家族で始める
  sleep 1
  "$T" click ニックネーム
  "$T" type ママ
  sleep 0.5
  for _ in 1 2 3 4; do "$T" click 次へ; sleep 0.7; done
  "$T" click この内容で始める
  "$T" wait 受け取る 30 > /dev/null
  sleep 1
}
step_write() {
  "$T" click きめとくへの書き込み
  "$T" type 明日は飲み会
  sleep 0.5
  "$T" key cmd+a
  "$T" key cmd+x
  sleep 0.3
  "$T" key cmd+v
  sleep 0.5
  "$T" click 送る
  sleep 2
}
step_menus() {
  local name
  for name in 買い物リスト 家族と設定 今週のおすすめ いまある物で作る 世界の料理 料理パスポート 今週の献立 トーク; do
    "$T" menu 移動 "$name"
    sleep 1.2
  done
}
step_help() { "$T" menu ヘルプ きめとくの使い方; sleep 1; "$T" key escape; sleep 0.5; }
step_about() { "$T" menu きめとく きめとくについて; sleep 1; "$T" key cmd+w; sleep 0.5; }
step_key() { "$T" key cmd+3; sleep 1; }
# 左の並びの［家族と設定］（画面に1つだけの名前）を押して、その画面が出るか。はじめに、キーで今週の献立へ戻しておく。
works() {
  "$T" key cmd+2
  "$T" gone 家族を加える 5 > /dev/null 2>&1
  sleep 0.7
  "$T" click 家族と設定
  "$T" wait 家族を加える 3 > /dev/null 2>&1
}
look() {
  "$P" state 60 360 > "$OUT/state-$1.txt" 2>&1
  screencapture -x "$OUT/$1.png"
}
bad=0
# path 名前 手順…
path() {
  local name=$1 step again
  shift
  begin >> "$OUT/steps.txt" 2>&1 || { say "--  ${name}：始められない"; look "$name-stuck"; return; }
  for step in "$@"; do "step_$step" >> "$OUT/steps.txt" 2>&1; done
  look "$name"
  if works >> "$OUT/steps.txt" 2>&1; then say "OK  ${name}（$*）"; return; fi
  bad=$((bad + 1))
  say "NG  ${name}（$*）：押しても、効かない"
  look "$name-dead"
  sudo sample "$(pgrep -x kimetoku)" 1 -file "$OUT/sample-$name.txt" > /dev/null 2>&1
  for again in plain numbered waited other reopened; do
    case $again in
      numbered) export NUMBERED=1 HID=1 ;;
      waited) sleep 12 ;;
      other) open -a Finder; sleep 1; open "$APP_PATH"; sleep 1 ;;
      reopened) "$T" key cmd+w; sleep 1; open "$APP_PATH"; sleep 2 ;;
    esac
    if works >> "$OUT/steps.txt" 2>&1; then say "    直る：$again"; unset NUMBERED HID; return; fi
    unset NUMBERED HID
  done
  say "    どれでも直らない（もう一度・番号付き・12秒待つ・ほかのアプリから戻る・窓を閉じて開く）"
}
rule() {
  pkill -9 -x kimetoku
  /usr/libexec/PlistBuddy -c "Set :NSViewGestureRecognizerIsExclusive $1" "$APP_PATH/Contents/Info.plist"
  codesign --force --options runtime --sign - "$APP_PATH"
}

for exclusive in true false; do
  say "== 新しい決まり：$exclusive"
  rule "$exclusive"
  before=$bad
  path "$exclusive-all" write menus help about key
  path "$exclusive-all-again" write menus help about key
  if [ "$bad" != "$before" ]; then
    path "$exclusive-no-write" menus help about key
    path "$exclusive-no-menus" write help about key
    path "$exclusive-no-help" write menus about key
    path "$exclusive-no-about" write menus help key
    path "$exclusive-only-write" write
    path "$exclusive-only-menus" menus
  fi
done
log show --last 30m --style compact --predicate 'process == "kimetoku" AND subsystem == "com.apple.AppKit"' 2> /dev/null | gzip > "$OUT/appkit-log.txt.gz"
pkill -x kimetoku
say "NG は $bad"
exit 0
