#!/bin/bash
# 日本語入力のままで、トラックパッドに軽く触れても（押す合図と離す合図が、ほとんど同時に来る）、押したことになるか。
# WebKit では、日本語などの入力を使っていると、2つの合図の順番が入れかわって、押したことにならないことがある（https://bugs.webkit.org/show_bug.cgi?id=219670）。
# 使い方：bash checks/taps.sh きめとく.app 出す所
set -u
APP_PATH=$1
OUT=$2
HERE=$(cd "$(dirname "$0")" && pwd)
ID=app.netlify.kimetoku.mac
TOOLS=$(mktemp -d)
T=$TOOLS/touch
EACH=${EACH:-15}
mkdir -p "$OUT"
: > "$OUT/results.txt"
xcrun swiftc -O -swift-version 5 "$HERE/touch.swift" -o "$T" || exit 1
(cd "$HERE/.." && node checks/seed.mjs "$TOOLS/seed") || exit 1

say() { echo "$1" | tee -a "$OUT/results.txt"; }
bad=0
# 今週の献立にして、書く所にカーソルを置いてから、並びの［家族と設定］を押して、その画面が出るか。
# カーソルが書く所にあるときだけ、WebKit は、マウスの合図を入力の仕組みに見せる。
once() {
  "$T" key cmd+2
  "$T" gone 家族を加える 5 > /dev/null || return 1
  "$T" click きめとくへの書き込み || return 1
  sleep 0.5
  "$T" "$1" 家族と設定 && "$T" wait 家族を加える 1.5 > /dev/null 2>&1
}
# 書きかけ（確定する前）の文字があるまま、［送る］を押して、送れるか。
compose() {
  local left
  "$T" key cmd+1
  sleep 0.7
  "$T" click きめとくへの書き込み
  sleep 0.3
  for letter in a i u; do "$T" key "$letter"; sleep 0.15; done
  sleep 0.3
  screencapture -x "$OUT/composing-$MODE.png"
  "$T" "$1" 送る
  sleep 1.2
  left=$("$T" value きめとくへの書き込み)
  screencapture -x "$OUT/composed-$MODE.png"
  [ -z "$left" ] && return
  echo "のこった文字：$left" >&2
  "$T" key cmd+a
  "$T" key delete
  return 1
}
# try 回数 何 命令…：何回やって、何回効いたか。
try() {
  local n good=0 times=$1 what=$2
  shift 2
  for n in $(seq "$times"); do
    if "$@" 2>> "$OUT/errors.txt"; then good=$((good + 1)); fi
  done
  if [ "$good" = "$times" ]; then say "OK  ${what}：$times 回とも効いた"; return; fi
  say "NG  ${what}：$times 回のうち、$good 回だけ効いた"
  bad=$((bad + 1))
  screencapture -x "$OUT/taps-$bad.png"
}

MODES=now
# 直した版なら、渡し方を3通りくらべる（前のまま・書きかけの文字がないときだけそのまま渡す・いつもそのまま渡す）。
grep -qE "[\"'\`]composing[\"'\`]" "$APP_PATH"/Contents/Resources/web/assets/*.js && MODES='none idle always'
for MODE in $MODES; do
  say "== $MODE"
  pkill -x kimetoku
  sleep 1
  defaults delete "$ID" > /dev/null 2>&1
  rm -rf "$HOME/Library/WebKit/$ID" "$HOME/Library/Caches/$ID"
  defaults write "$ID" kept:kimetoku:v1:mirror -string "$(cat "$TOOLS/seed/mirror")"
  defaults write "$ID" direct "$MODE"
  "$T" input us > /dev/null 2>&1
  open "$APP_PATH"
  "$T" wait 今週の献立 30 > /dev/null || { say "NG  開かない"; exit 1; }
  sleep 1
  say "    英字：$("$T" input us 2>&1)"
  try "$EACH" "英字の入力・軽く触れる" once tap
  say "    日本語：$("$T" input ja 2>&1)"
  # 選んだ入力は、アプリが手前に出直してから効く。
  open -a Finder
  sleep 1
  open "$APP_PATH"
  sleep 1
  # ひらがなになっているか：書く所に a と打つと「あ」になる。
  "$T" key cmd+1
  sleep 1
  "$T" click きめとくへの書き込み
  sleep 0.5
  "$T" key a
  sleep 1
  say "    a と打つと：$("$T" value きめとくへの書き込み 2>&1)"
  screencapture -x "$OUT/typed-$MODE.png"
  "$T" key delete
  sleep 0.5
  try "$EACH" "日本語の入力・ふつうに押す" once click
  try "$EACH" "日本語の入力・軽く触れる" once tap
  try 8 "書きかけの文字があるまま、［送る］をふつうに押す" compose click
  try 8 "書きかけの文字があるまま、［送る］に軽く触れる" compose tap
done
"$T" input us > /dev/null 2>&1
pkill -x kimetoku
say "NG は $bad"
[ "$bad" = 0 ]
