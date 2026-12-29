#!/bin/bash
# 調べ物：Mac が忙しいときも、通知が画面の右上に出るか（調べ終わったら消す）。
# 窓を閉じて（または、しまって）、通知の時刻のまわりだけ Mac をわざと忙しくして（probe-busy.c）、何回に何回出るかを数える。
# アプリの返事だけを遅らせる回もある（probe-late.m）。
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
xcrun clang -O1 "$HERE/probe-busy.c" -o "$KIT/busy" || exit 1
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

BUSY=$(($(sysctl -n hw.ncpu) * 4))
n=0
# once キー 忙しくするか 返事を遅らせるミリ秒：窓を閉じて（しまって）、2秒後の通知を予約して、右上に出るか。
once() {
  n=$((n + 1))
  echo "$3 0" > /tmp/kimetoku-late
  open "$APP_PATH"
  sleep 1.2
  "$T" key "$1"
  sleep 1.2
  case $(lsappinfo info -only bundleid "$(lsappinfo front)") in *"$ID"*) front=$((front + 1)) ;; esac
  [ "$2" = 0 ] || "$KIT/busy" "$BUSY" 5 &
  notifyutil -p kimetoku.book
  sleep 3
  if APP=$CENTER "$T" wait 時間です 6 > /dev/null 2>&1; then
    good=$((good + 1))
  else
    screencapture -x -t jpg "$OUT/missing-$n.jpg"
  fi
  wait
  for _ in 1 2 3; do
    APP=$CENTER "$T" act 閉じる 2> /dev/null || break
    sleep 0.6
  done
}
# many 回数 何 キー 忙しくするか 返事を遅らせるミリ秒
many() {
  local times=$1 what=$2 asked
  good=0
  front=0
  asked=$(grep -c '^timer' /tmp/kimetoku-late.txt)
  for _ in $(seq "$times"); do once "$3" "$4" "$5"; done
  say "${what}：${times}回のうち、${good}回出た（きめとくが手前のままだったのは ${front}回、アプリが聞かれたのは $(($(grep -c '^timer' /tmp/kimetoku-late.txt) - asked))回）"
}
many 6 "窓を閉じる・ふつう" cmd+w 0 0
many 20 "窓を閉じる・Mac が忙しい" cmd+w 1 0
many 20 "窓をしまう・Mac が忙しい" cmd+m 1 0
many 6 "窓を閉じる・返事を 320 ミリ秒遅らせる" cmd+w 0 320
many 6 "窓をしまう・返事を 320 ミリ秒遅らせる" cmd+m 0 320

cp /tmp/kimetoku-late.txt "$OUT/late.txt"
sudo log show --last 25m --info --style compact --predicate 'process == "usernoted" OR process == "NotificationCenter"' 2> /dev/null | grep -a 'app.netlify.kimetoku' | gzip > "$OUT/notice-log.txt.gz"
pkill -x kimetoku
exit 0
