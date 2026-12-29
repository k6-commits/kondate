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
# 今週の献立にしてから、並びの［家族と設定］を押して、その画面が出るか。
once() {
  "$T" key cmd+2
  "$T" gone 家族を加える 5 > /dev/null || return 1
  sleep 0.5
  "$T" "$1" 家族と設定 && "$T" wait 家族を加える 1.5 > /dev/null 2>&1
}
# try 何 押し方：何回押して、何回効いたか。
try() {
  local n good=0
  for n in $(seq "$EACH"); do
    if once "$2" 2>> "$OUT/errors.txt"; then good=$((good + 1)); fi
  done
  if [ "$good" = "$EACH" ]; then say "OK  ${1}：$EACH 回とも効いた"; return; fi
  say "NG  ${1}：$EACH 回のうち、$good 回だけ効いた"
  bad=$((bad + 1))
  screencapture -x "$OUT/taps-$bad.png"
}

pkill -x kimetoku
sleep 1
defaults delete "$ID" > /dev/null 2>&1
rm -rf "$HOME/Library/WebKit/$ID" "$HOME/Library/Caches/$ID"
defaults write "$ID" kept:kimetoku:v1:mirror -string "$(cat "$TOOLS/seed/mirror")"
open "$APP_PATH"
"$T" wait 今週の献立 30 > /dev/null || { say "NG  開かない"; exit 1; }
sleep 1
say "    英字：$("$T" input us 2>&1)"
try "英字の入力・ふつうに押す" click
try "英字の入力・軽く触れる" tap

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
screencapture -x "$OUT/taps-typed.png"
"$T" key delete
sleep 0.5
try "日本語の入力・ふつうに押す" click
try "日本語の入力・軽く触れる" tap
# 書きかけ（確定する前）の文字があるときに、ほかの所を押しても、文字が消えたり、2つになったりしないか。
"$T" key cmd+1
sleep 1
"$T" click きめとくへの書き込み
sleep 0.5
for letter in a i u; do "$T" key "$letter"; sleep 0.2; done
screencapture -x "$OUT/taps-composing.png"
"$T" tap 今週の献立
sleep 1
"$T" key cmd+1
sleep 1
say "    「あいう」を確定する前に、ほかの所を押したあと：$("$T" value きめとくへの書き込み 2>&1)"
screencapture -x "$OUT/taps-composed.png"
say "    英字に戻す：$("$T" input us 2>&1)"
pkill -x kimetoku
say "NG は $bad"
[ "$bad" = 0 ]
