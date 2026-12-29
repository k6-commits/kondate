#!/bin/bash
# 調べ物：料理のタイマーの通知が、画面に出ないときがあるのはなぜか（調べ終わったら消す）。
# 本物のアプリで、walk.sh の「料理のタイマー」と同じ手順をくり返して、何回に何回出るかを数え、Mac の通知の係の記録を残す。
# 使い方：bash checks/probe-notice.sh きめとく.app 出す所
set -u
APP_PATH=$1
OUT=$2
HERE=$(cd "$(dirname "$0")" && pwd)
ID=app.netlify.kimetoku.mac
CENTER=com.apple.notificationcenterui
TOOLS=$(mktemp -d)
T=$TOOLS/touch
UNTIL=$((SECONDS + 34 * 60))
mkdir -p "$OUT"
: > "$OUT/results.txt"
say() { echo "$(date +%H:%M:%S) $1" | tee -a "$OUT/results.txt"; }
xcrun swiftc -O -swift-version 5 "$HERE/touch.swift" -o "$T" || exit 1
(cd "$HERE/.." && node checks/seed.mjs "$TOOLS/seed") || exit 1

stop() { pkill -f "$APP_PATH/Contents/MacOS/kimetoku"; sleep 2; }
seeded() {
  stop
  defaults delete "$ID" > /dev/null 2>&1
  rm -rf "$HOME/Library/WebKit/$ID" "$HOME/Library/Caches/$ID"
  defaults write "$ID" kept:kimetoku:v1:mirror -string "$(cat "$TOOLS/seed/mirror")"
  open "$APP_PATH"
  "$T" wait 作り方を見る 30 > /dev/null
  sleep 1
}
# はじめに、通知を出してよいと答える。
seeded
for _ in 1 2 3 4 5 6; do APP=$CENTER "$T" act 閉じる 2> /dev/null || break; sleep 1; done
"$T" click 受け取る
APP=$CENTER "$T" wait 'きめとく”の通知' 60 > /dev/null
APP=$CENTER "$T" act 許可 || { say "NG  通知の許しがもらえない"; screencapture -x "$OUT/refused.png"; exit 1; }
sleep 4

tried=0
shown=0
while [ "$SECONDS" -lt "$UNTIL" ]; do
  tried=$((tried + 1))
  # 1つおきに、夕食と買い物の日の通知を予約してから、記録を消して始める（walk.sh と同じ）。
  kind=記録を消したところから
  open=20
  if [ $((tried % 2)) = 0 ]; then
    kind=2週間分の予約を取り消してから
    open=50
    seeded
    "$T" click 受け取る
    sleep 4
  fi
  seeded
  "$T" click 作り方を見る
  sleep 1
  "$T" click 作りはじめる
  sleep 0.7
  for _ in $(seq "$(cat "$TOOLS/seed/step")"); do "$T" click 次へ; sleep 0.5; done
  "$T" click はかる
  began=$(perl -MTime::HiRes=time -e 'print time')
  sleep "$open"
  "$T" key cmd+w
  if APP=$CENTER "$T" wait 時間です 60 > /dev/null 2>&1; then
    shown=$((shown + 1))
    say "出た    ${tried}（${kind}、$(perl -MTime::HiRes=time -e 'printf "%.1f", time - $ARGV[0]' "$began")秒後）"
    APP=$CENTER "$T" act 閉じる 2> /dev/null
  else
    say "出ない  ${tried}（${kind}）"
    screencapture -x "$OUT/missing-$tried.png"
    APP=$CENTER "$T" list > "$OUT/missing-$tried.txt" 2>&1
  fi
done
say "${tried}回のうち、${shown}回出た"
sudo log show --last 38m --info --style compact --predicate 'process == "usernoted" OR process == "NotificationCenter" OR process == "kimetoku" AND subsystem == "com.apple.UserNotifications"' 2> /dev/null | grep -a 'app.netlify.kimetoku' | gzip > "$OUT/notice-log.txt.gz"
ls "$HOME/Library/Logs/DiagnosticReports" /Library/Logs/DiagnosticReports > "$OUT/crashes.txt" 2>&1
stop
exit 0
