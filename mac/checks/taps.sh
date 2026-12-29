#!/bin/bash
# 日本語入力のままで、トラックパッドに軽く触れても（押す合図と離す合図が、ほとんど同時に来る）、押したことになるか（app/MainWindow.swift の PageView）。
# 自分の Mac では動かさない：アプリの記録を消し、文字の入力の種類も変える。
#
# 使い方：bash checks/taps.sh きめとく.app 出す所
# 出す所に、写真と、結果（results.txt。OK か NG で始まる行）を残す。NG が1つでもあれば、失敗で終わる。
set -u
APP_PATH=$1
OUT=$2
HERE=$(cd "$(dirname "$0")" && pwd)
ID=app.netlify.kimetoku.mac
TOOLS=$(mktemp -d)
T=$TOOLS/touch
FIELD=きめとくへの書き込み
mkdir -p "$OUT"
: > "$OUT/results.txt"
bad=0

xcrun swiftc -O -swift-version 5 "$HERE/touch.swift" -o "$T" || exit 1
(cd "$HERE/.." && node checks/seed.mjs "$TOOLS/seed") || exit 1

say() { echo "$1" | tee -a "$OUT/results.txt"; }
ng() {
  say "NG  $1"
  bad=$((bad + 1))
  screencapture -x "$OUT/ng-$bad.png"
}
# try 回数 何を 命令…：同じことを何回もして、毎回うまくいけば OK。
try() {
  local n good=0 times=$1 what=$2
  shift 2
  for n in $(seq "$times"); do
    if "$@" 2>> "$OUT/errors.txt"; then good=$((good + 1)); fi
  done
  if [ "$good" = "$times" ]; then say "OK  ${what}：$times 回とも効いた"; else ng "${what}：$times 回のうち、$good 回だけ効いた"; fi
}

# 書く所にカーソルを置く。カーソルが書く所にあるときだけ、WebKit は、マウスの合図を入力の仕組みにも見せる（順番が入れかわるのは、このとき）。
caret() { "$T" click "$FIELD" && sleep 0.4; }
# 「あいう」と打って、まだ決めないでおく。
unsettled() {
  local letter
  "$T" key cmd+1
  sleep 0.7
  caret || return 1
  for letter in a i u; do
    "$T" key "$letter"
    sleep 0.15
  done
  sleep 0.3
}
# 書く所を空に戻す。
clear() {
  "$T" key return
  sleep 0.3
  "$T" key cmd+a
  "$T" key delete
  sleep 0.2
}

# 今週の献立にしてから、並びの［家族と設定］を押すと、その画面が出るか。
turn() {
  "$T" key cmd+2
  "$T" gone 家族を加える 5 > /dev/null && caret || return 1
  "$T" "$1" 家族と設定 && "$T" wait 家族を加える 1.5 > /dev/null 2>&1
}
# 書きかけの文字があるまま［送る］を押すと、送れるか。
send() {
  local left
  unsettled || return 1
  "$T" "$1" 送る
  sleep 1.2
  left=$("$T" value "$FIELD")
  [ -z "$left" ] && return
  echo "のこった文字：$left" >&2
  clear
  return 1
}
# 書きかけの文字があるまま、書く所の中を押して、続けて「え」と打てるか（文字が消えたり、二重になったりしない）。
go_on() {
  local got
  unsettled || return 1
  "$T" "$1" "$FIELD"
  sleep 0.5
  "$T" key e
  sleep 0.4
  got=$("$T" value "$FIELD")
  clear
  case "$got" in
    あいうえ | あいえう | あえいう | えあいう) ;;
    *) echo "続けて打つと：$got" >&2 && return 1 ;;
  esac
}

pkill -x kimetoku
sleep 1
defaults delete "$ID" > /dev/null 2>&1
rm -rf "$HOME/Library/WebKit/$ID" "$HOME/Library/Caches/$ID"
defaults write "$ID" kept:kimetoku:v1:mirror -string "$(cat "$TOOLS/seed/mirror")"
"$T" input us > /dev/null 2>&1
open "$APP_PATH"
"$T" wait 今週の献立 30 > /dev/null || { ng "開かない"; exit 1; }
sleep 1

echo "== 英字の入力"
say "    $("$T" input us 2>&1)"
try 5 "［家族と設定］に軽く触れる（英字の入力）" turn tap

echo "== 日本語の入力"
say "    $("$T" input ja 2>&1)"
# 選んだ入力は、アプリが手前に出直してから効く。
open -a Finder
sleep 1
open "$APP_PATH"
sleep 1
"$T" key cmd+1
sleep 1
caret
"$T" key a
sleep 1
typed=$("$T" value "$FIELD" 2>&1)
screencapture -x "$OUT/typed.png"
if [ "$typed" = あ ]; then say "OK  a と打つと、「あ」になる"; else ng "a と打つと、「あ」にならない：$typed"; fi
clear
try 5 "［家族と設定］をふつうに押す" turn click
try 20 "［家族と設定］に軽く触れる" turn tap
try 5 "書きかけの文字があるまま、［送る］をふつうに押す" send click
try 10 "書きかけの文字があるまま、［送る］に軽く触れる" send tap
screencapture -x "$OUT/sent.png"
try 5 "書きかけの文字があるまま、書く所を押して、続けて打つ" go_on click
try 5 "書きかけの文字があるまま、書く所に軽く触れて、続けて打つ" go_on tap

"$T" input us > /dev/null 2>&1
pkill -x kimetoku
say "NG は $bad"
[ "$bad" = 0 ]
