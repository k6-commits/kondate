#!/bin/bash
# 調べ物：macOS 27 で、［きめとくについて］を閉じたあとに、マウスで押しても効かなくなるのはなぜか（調べ終わったら消す）。
# 使い方は walk.sh と同じ：bash checks/probe.sh きめとく.app 出す所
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
(cd "$HERE/.." && node checks/seed.mjs "$TOOLS/seed") || exit 1
sudo log config --subsystem com.apple.AppKit --mode "level:debug,persist:debug"

say() { echo "$1" | tee -a "$OUT/results.txt"; }
fresh() {
  pkill -9 -x kimetoku
  sleep 1
  defaults delete "$ID" > /dev/null 2>&1
  rm -rf "$HOME/Library/WebKit/$ID" "$HOME/Library/Caches/$ID"
  defaults write "$ID" kept:kimetoku:v1:mirror -string "$(cat "$TOOLS/seed/mirror")"
  open "$APP_PATH"
  "$T" wait 作り方を見る 30 > /dev/null
  sleep 1.5
  "$T" aside > /dev/null 2>&1
}
# 左の並びの［買い物リスト］を押して、買い物の画面が出るか（はじめに、キーで今週の献立へ戻しておく）。
works() {
  "$T" key cmd+2
  "$T" gone テキストでコピー 5 > /dev/null 2>&1
  sleep 0.5
  "$T" click 買い物リスト
  "$T" wait テキストでコピー 3 > /dev/null 2>&1
}
place() { "$T" window; }
look() {
  "$P" state 60 360 > "$OUT/state-$1.txt" 2>&1
  screencapture -x "$OUT/$1.png"
}
try() {
  local name=$1 at=${2:-} before
  fresh
  "$P" spy 60 > "$OUT/spy-$at$name.txt" 2>&1 &
  local spy=$!
  "steps_$name" >> "$OUT/steps.txt" 2>&1
  sleep 1
  look "$at$name-1"
  if works; then
    say "OK  ${name}：1回目で効く"
  else
    say "NG  ${name}：1回目は効かない"
    sudo sample "$(pgrep -x kimetoku)" 1 -file "$OUT/sample-$at$name.txt" > /dev/null 2>&1
    look "$at$name-2"
    if works; then
      say "    2回目は効く"
    elif NUMBERED=1 HID=1 works; then
      say "    2回目も効かないが、番号と出どころを付けた合図なら効く"
    elif sleep 12 && works; then
      say "    12秒さわらずに待つと、効く"
    else
      say "    番号を付けても、12秒待っても、効かない"
      before=$(place)
      "$T" drag 420 61 30 20
      sleep 1
      say "    帯をつかむ：$before → $(place)"
      open -a Finder
      sleep 1
      open "$APP_PATH"
      sleep 1
      look "$at$name-3"
      if works; then say "    ほかのアプリに移って戻ると、効く"; else say "    ほかのアプリに移って戻っても、効かない"; fi
    fi
    look "$at$name-4"
  fi
  kill "$spy" 2> /dev/null
  unset NUMBERED HID
}

steps_none() { :; }
steps_about_menu_key() { "$T" menu きめとく きめとくについて; sleep 1; "$T" key cmd+w; sleep 1; }
steps_about_menu_mouse() { "$T" menu きめとく きめとくについて; sleep 1; "$P" close other; sleep 1; }
steps_about_mouse_mouse() { "$P" pick きめとく きめとくについて; sleep 1; screencapture -x "$OUT/about-mouse.png"; "$P" close other; sleep 1; }
steps_about_mouse_key() { "$P" pick きめとく きめとくについて; sleep 1; "$T" key cmd+w; sleep 1; }
steps_about_numbered() { export NUMBERED=1 HID=1; "$T" menu きめとく きめとくについて; sleep 1; "$T" key cmd+w; sleep 1; }
steps_about_open() { "$T" menu きめとく きめとくについて; sleep 1; }
steps_help_key() { "$T" menu ヘルプ きめとくの使い方; sleep 1; "$T" key escape; sleep 1; }
steps_go_mouse() { "$P" pick 移動 今週の献立; sleep 1; }
steps_main_key() { "$T" key cmd+w; sleep 1; open "$APP_PATH"; sleep 2; }
steps_main_mouse() { "$P" close main; sleep 1; open "$APP_PATH"; sleep 2; }
steps_hide() { "$T" key cmd+h; sleep 1; open "$APP_PATH"; sleep 1; }
steps_mini() { "$T" key cmd+m; sleep 2; open "$APP_PATH"; sleep 2; }
steps_drag() { "$T" drag 420 61 30 20; sleep 1; "$T" drag 450 81 -30 -20; sleep 0.5; }
steps_full() { "$T" key ctrl+cmd+f; sleep 4; "$T" key ctrl+cmd+f; sleep 4; }

# macOS 27 の新しい決まり：1つの所の動作が終わるまで、ほかの所の動作を受け付けない（NSViewGestureRecognizerIsExclusive、書かなければ YES）。
cp -R "$APP_PATH" "$TOOLS/as-is.app"
rule() {
  pkill -9 -x kimetoku
  /usr/libexec/PlistBuddy -c "Set :NSViewGestureRecognizerIsExclusive $1" "$APP_PATH/Contents/Info.plist"
  codesign --force --options runtime --sign - "$APP_PATH"
}
say "［1］決まりのとおり"
rule true
for name in none drag about_menu_key about_numbered about_menu_mouse about_mouse_key main_key main_mouse full; do
  try "$name"
done

say "［2］終わらない動作があったら、わざと落とす（NSCrashOnStuckGestureTimeout）"
defaults write -g NSCrashOnStuckGestureTimeout -int 2
for name in drag about_menu_key; do
  fresh
  "steps_$name"
  works && say "    ${name}：1回目で効いた"
  sleep 15
  if pgrep -x kimetoku > /dev/null; then say "    ${name}：落ちない（終わらない動作はない）"; else say "    ${name}：落ちた（終わらない動作がある）"; fi
done
defaults delete -g NSCrashOnStuckGestureTimeout
sleep 5
find ~/Library/Logs/DiagnosticReports -name 'kimetoku*' -exec cp {} "$OUT/" \;

say "［3］決まりを使わない（いまのアプリ）"
rule false
for name in none drag about_menu_key about_menu_mouse main_key main_mouse full; do
  try "$name" free-
done
log show --last 15m --debug --info --style compact --predicate 'process == "kimetoku" AND subsystem == "com.apple.AppKit"' > "$OUT/appkit-log.txt" 2>&1
pkill -x kimetoku
sleep 2

# いつもの確かめも、続けてする。
rm -rf "$APP_PATH"
cp -R "$TOOLS/as-is.app" "$APP_PATH"
bash "$HERE/walk.sh" "$APP_PATH" "$OUT/walk"
exit 0
