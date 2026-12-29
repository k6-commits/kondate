#!/bin/bash
# 配る形（kimetoku.dmg）を、受け取った人と同じように使ってみる：ブラウザで受け取った印を付けて開く → 右のフォルダに移す → 開く。
# 公証の付いていない練習の物なら、Mac に止められることを確かめてから、印を外して開く。Mac だけ（.github/workflows/mac-release.yml が動かす）。
# 使い方：bash checks/disk.sh kimetoku.dmg 出す所 [practice]
set -u
DMG=$1
OUT=$2
PRACTICE=${3:-}
HERE=$(cd "$(dirname "$0")" && pwd)
DISK=/Volumes/きめとく
APP=/Applications/きめとく.app
GATE=com.apple.coreservices.uiagent # 開いてよいかを聞く係
FINDER=com.apple.finder
T=$(mktemp -d)/touch
mkdir -p "$OUT"
bad=0
xcrun swiftc -O -swift-version 5 "$HERE/touch.swift" -o "$T" || exit 1

shot() {
  APP=$FINDER "$T" aside > /dev/null 2>&1
  screencapture -x "$OUT/disk-$1.png"
}
# check 何を … 命令 … 命令の言うことは、記録に出さずに、写真といっしょに置く（記録はだれでも見られ、署名の名前が入ることがある）。
check() {
  local what=$1
  shift
  echo "== $what" >> "$OUT/disk-said.txt"
  if "$@" >> "$OUT/disk-said.txt" 2>&1; then
    echo "OK  $what"
  else
    echo "NG  $what"
    bad=$((bad + 1))
    shot "x$bad"
  fi
}
# until_ok 秒 命令 … うまくいくまで、くり返す。
until_ok() {
  local left=$1
  shift
  while [ "$left" -gt 0 ]; do
    "$@" && return 0
    sleep 1
    left=$((left - 1))
  done
  return 1
}
marked() { xattr -p com.apple.quarantine "$1"; }
judged() { spctl -a -t exec -vv "$APP" 2>&1 | grep -q "$1"; }
# 人と同じように、マウスでつかんで、右のフォルダの上で離す（並べた場所は scripts/release.sh。窓の題の帯は 28）。
into_applications() {
  local x y
  # Finder の窓は、題で選ぶ（macOS 26 からは、デスクトップも窓に数えられる）。
  read -r x y _ <<< "$(APP=$FINDER "$T" window "$(basename "$DISK")")"
  [ "$y" ] || return 1
  APP=$FINDER "$T" drag $((x + 150)) $((y + 28 + 190)) 260 0
  until_ok 30 diff -rq "$DISK/きめとく.app" "$APP"
}
# asked 日本語 英語 … 開いてよいかの問いが出ていて、その名前のボタンがあるか（この係は、GitHub の Mac では英語で聞くことがある）。あれば、名前を出す。
# ボタンだけを数える（「Not Opened」のような、名前を含むだけの文は、数えない）。
asked() {
  local name
  for name in "$@"; do
    [[ $(APP=$GATE "$T" wait "$name" 1 2> /dev/null) == AXButton* ]] && echo "$name" && return 0
  done
  return 1
}
# answer 日本語 英語 … そのボタンを、マウスで押す。
answer() {
  local name
  name=$(asked "$@") && APP=$GATE "$T" click "$name"
}
# 「確かめられないので、開きません」の知らせを読んで、閉じる（残っていると、次に触る窓にかぶさる）。
told() {
  APP=$GATE "$T" list > "$OUT/disk-asked-$1.txt" 2>&1
  answer 完了 Done && sleep 1
}
quit() {
  pkill -x kimetoku
  sleep 2
}
# Finder がまだ使っていると、すぐには閉じられない。
ejected() { hdiutil detach "$DISK" || [ ! -d "$DISK" ]; }

rm -rf "$APP"
MARK="0083;$(printf %08x "$(date +%s)");Safari;$(uuidgen)"
xattr -w com.apple.quarantine "$MARK" "$DMG"
open "$DMG" &
if [ "$PRACTICE" ] && ! until_ok 40 test -d "$DISK/きめとく.app"; then
  # 公証がないと、dmg を開くところで止められる。印を外して、もういちど開く。
  shot stopped
  check "知らせを閉じられる" told dmg
  pkill -f DiskImageMounter
  xattr -d com.apple.quarantine "$DMG"
  open "$DMG" &
fi
check "dmg が開く" until_ok 60 test -d "$DISK/きめとく.app"
sleep 3
shot window
# 暗い見た目の Mac でも、絵の下の名前が読めるか（写して、目で見る）。
dark() { osascript -e "tell application \"System Events\" to tell appearance preferences to set dark mode to $1" > /dev/null; }
dark true
sleep 2
shot window-dark
dark false
check "右に「アプリケーション」がある" test "$(readlink "$DISK/アプリケーション")" = /Applications
check "右のフォルダに移せる" into_applications
[ -z "$PRACTICE" ] || xattr -w com.apple.quarantine "$MARK" "$APP"
check "移したアプリにも、ブラウザで受け取った印が付いている" marked "$APP"
check "dmg を閉じられる" until_ok 30 ejected
check "署名がこわれていない" codesign --verify --strict --deep "$APP"

open "$APP" &
if [ "$PRACTICE" ]; then
  check "公証がないので、Mac に止められる" judged rejected
  sleep 6
  shot asked
  check "知らせを閉じられる" told app
  quit
  xattr -dr com.apple.quarantine "$APP"
  open "$APP"
else
  check "Apple の公証が付いている" judged 'source=Notarized Developer ID'
  check "「開く」を選べる" until_ok 30 asked 開く Open
  shot asked
  check "［開く］" answer 開く Open
fi
check "はじめの画面が出る" until_ok 20 "$T" wait 自分の家族で始める 2
sleep 2
shot app
check "画面が描けている" "$T" drawn "$OUT/disk-app.png"
quit
echo "NG は $bad"
[ "$bad" = 0 ]
