#!/bin/bash
# 調べる用：印を取ったアプリが、置く場所のちがいで、何かを聞かれずに開き終わるかを見る（GitHub の Mac だけ）。
# 使い方：bash checks/try-open.sh きめとく.app 出す所
set -u
FROM=$1
mkdir -p "$2"
OUT=$(cd "$2" && pwd)

# try 名前 開く物
try() {
  local name=$1 app=$2 began=$SECONDS op
  echo "=== ${name}：$app"
  echo "印のある物の数：$(xattr -lr "$app" 2> /dev/null | grep -c com.apple.quarantine)"
  open "$app" &
  op=$!
  for _ in $(seq 20); do kill -0 $op 2> /dev/null && sleep 1 || break; done
  if kill -0 $op 2> /dev/null; then
    echo "NG  open が、$((SECONDS - began)) 秒たっても終わらない"
    kill $op
  else
    wait $op
    echo "OK  open は $((SECONDS - began)) 秒で終わった（$?）"
  fi
  sleep 4
  ps -A -o pid,ppid,stat,etime,comm | grep -E -i 'kimetoku|CoreServicesUIAgent|UserNotificationCenter' | grep -v grep
  screencapture -x "$OUT/try-$name.png"
  osascript -e 'tell application "System Events" to get {name, value of static texts of windows, name of buttons of windows} of (every process whose name is "UserNotificationCenter" or name is "CoreServicesUIAgent")' 2>&1
  pkill -x kimetoku
  sleep 3
  pgrep -x kimetoku > /dev/null && echo "NG  閉じるように言っても、終わらない" && pkill -9 -x kimetoku
  log show --last 30s --style compact --predicate 'process == "tccd" AND eventMessage CONTAINS[c] "kimetoku"' > "$OUT/try-$name-log.txt" 2>&1
  grep -o 'kTCCService[A-Za-z]*' "$OUT/try-$name-log.txt" | sort | uniq -c
}
# put 場所 … 印の付いたアプリを置いて、印を取る（scripts/install.sh と同じ）。
put() {
  mkdir -p "$(dirname "$1")"
  ditto "$marked" "$1"
  xattr -dr com.apple.quarantine "$1"
  echo "印を取る：$?"
}

marked=$(mktemp -d)/きめとく.app
ditto "$FROM" "$marked"
xattr -r -w com.apple.quarantine "0083;$(printf %x "$(date +%s)");Safari;$(uuidgen)" "$marked"

put "$HOME/Desktop/きめとく.app"
try desktop "$HOME/Desktop/きめとく.app"
try desktop-again "$HOME/Desktop/きめとく.app"
rm -rf "$HOME/Desktop/きめとく.app"
put /Applications/きめとく.app
try applications /Applications/きめとく.app
ln -s /Applications/きめとく.app "$HOME/Desktop/きめとく"
try link "$HOME/Desktop/きめとく"
