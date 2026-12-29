#!/bin/bash
# 調べ物：アプリの返事が遅れても、通知が画面の右上に出るか（app/Notices.swift の出し直し。調べ終わったら消す）。
# 返事をわざと遅らせて（probe-late.m）、何回に何回出るかを数える。
# 使い方：bash checks/probe-late.sh きめとく.app 出す所
set -u
APP_PATH=$1
OUT=$2
HERE=$(cd "$(dirname "$0")" && pwd)
ID=app.netlify.kimetoku.mac
CENTER=com.apple.notificationcenterui
KIT=$(mktemp -d)
T=$KIT/touch
mkdir -p "$OUT"
: > "$OUT/results.txt"
say() { echo "$(date +%H:%M:%S) $1" | tee -a "$OUT/results.txt"; }
xcrun swiftc -O -swift-version 5 "$HERE/touch.swift" -o "$T" || exit 1
xcrun clang -dynamiclib -fobjc-arc -O1 -mmacosx-version-min=13.3 -arch arm64 -arch x86_64 -framework AppKit -framework UserNotifications \
  "$HERE/probe-late.m" -o "$KIT/late.dylib" || exit 1
(cd "$HERE/.." && node checks/seed.mjs "$KIT/seed") || exit 1
codesign --force --sign - "$KIT/late.dylib"
# ほかの部品を入れられるように、Hardened Runtime なしで署名し直す（アプリの中身は、渡した物と同じ）。
codesign --force --sign - "$APP_PATH" || exit 1

pkill -x kimetoku
sleep 2
defaults delete "$ID" > /dev/null 2>&1
rm -rf "$HOME/Library/WebKit/$ID" "$HOME/Library/Caches/$ID"
rm -f /tmp/kimetoku-late /tmp/kimetoku-late.txt
defaults write "$ID" kept:kimetoku:v1:mirror -string "$(cat "$KIT/seed/mirror")"
open --env "DYLD_INSERT_LIBRARIES=$KIT/late.dylib" "$APP_PATH"
"$T" wait 作り方を見る 30 > /dev/null || { say "NG  開かない"; exit 1; }
sleep 4
cat /tmp/kimetoku-late.txt || { say "NG  道具が入らない"; exit 1; }
for _ in 1 2 3 4 5 6; do APP=$CENTER "$T" act 閉じる 2> /dev/null || break; sleep 1; done
"$T" click 受け取る
APP=$CENTER "$T" wait 'きめとく”の通知' 60 > /dev/null
APP=$CENTER "$T" act 許可 || { say "NG  通知の許しがもらえない"; screencapture -x "$OUT/refused.png"; exit 1; }
sleep 4

n=0
# once 遅らせるミリ秒 出し直した分も遅らせるか 写真を続けて撮るか：窓を閉じたまま、2秒後の通知を予約して、右上に出るか。
once() {
  local front shot
  n=$((n + 1))
  echo "$1 $2" > /tmp/kimetoku-late
  open "$APP_PATH"
  sleep 1
  "$T" key cmd+w
  sleep 0.7
  front=$(lsappinfo info -only name "$(lsappinfo front)")
  notifyutil -p kimetoku.book
  if [ "$3" = 1 ]; then
    # 2つ重なって見えないか。
    sleep 1.9
    for shot in 1 2 3 4 5 6; do screencapture -x -t jpg "$OUT/series-$n-$shot.jpg"; done
  fi
  if APP=$CENTER "$T" wait 時間です 7 > /dev/null 2>&1; then
    good=$((good + 1))
  else
    screencapture -x -t jpg "$OUT/missing-$n.jpg"
  fi
  case "$front" in *kimetoku* | *きめとく*) ;; *) echo "    手前にあったのは：$front" | tee -a "$OUT/results.txt" ;; esac
  for _ in 1 2 3; do
    APP=$CENTER "$T" act 閉じる 2> /dev/null || break
    sleep 0.6
  done
}
# many 回数 何 遅らせるミリ秒 出し直した分も遅らせるか 写真を続けて撮るか
many() {
  local times=$1 what=$2
  good=0
  for _ in $(seq "$times"); do once "$3" "$4" "$5"; done
  say "${what}：${times}回のうち、${good}回出た"
}
for late in 0 5 10 15 20 40 160 320; do many 6 "返事を ${late} ミリ秒遅らせる" "$late" 0 0; done
many 3 "返事を 40 ミリ秒遅らせて、写真を続けて撮る" 40 0 1
many 3 "出し直した分も、ずっと 40 ミリ秒遅れる（右上には出ないはず。音は鳴る）" 40 1 0

cp /tmp/kimetoku-late.txt "$OUT/late.txt"
sudo log show --last 20m --info --style compact --predicate 'process == "usernoted" OR process == "NotificationCenter"' 2> /dev/null | grep -a 'app.netlify.kimetoku' | gzip > "$OUT/notice-log.txt.gz"
pkill -x kimetoku
exit 0
