#!/bin/bash
# 調べる用：置く場所と印のちがいで、アプリが開き終わるかを見る（GitHub の Mac だけ）。
# 使い方：bash checks/try-open.sh きめとく.app 出す所
set -u
FROM=$1
mkdir -p "$2"
OUT=$(cd "$2" && pwd)

try() {
  local name=$1 app=$2 began=$SECONDS op pid
  echo "=== ${name}：$app"
  echo "-- 印："
  xattr -lr "$app" 2>&1 | head -12
  spctl -a -vv "$app" 2>&1
  open -g "$app" &
  op=$!
  for _ in $(seq 25); do kill -0 $op 2> /dev/null && sleep 1 || break; done
  if kill -0 $op 2> /dev/null; then
    echo "NG  open が、$((SECONDS - began)) 秒たっても終わらない"
  else
    wait $op
    echo "OK  open は $((SECONDS - began)) 秒で終わった（$?）"
  fi
  sleep 3
  ps -A -o pid,ppid,stat,etime,comm | grep -E -i 'kimetoku|CoreServicesUIAgent|UserNotificationCenter' | grep -v grep
  screencapture -x "$OUT/try-$name.png"
  osascript -e 'tell application "System Events" to get {name, value of static texts of windows, name of buttons of windows} of (every process whose name is "UserNotificationCenter" or name is "CoreServicesUIAgent")' 2>&1
  pid=$(pgrep -x kimetoku | head -1)
  [ -n "$pid" ] && sudo sample "$pid" 1 -mayDie -file "$OUT/try-$name-sample.txt" > /dev/null 2>&1
  pkill -x kimetoku
  sleep 3
  pgrep -x kimetoku > /dev/null && echo "NG  閉じるように言っても、終わらない" && pkill -9 -x kimetoku
  kill $op 2> /dev/null
  killall UserNotificationCenter CoreServicesUIAgent 2> /dev/null
  log show --last 45s --style compact --predicate '(process == "tccd" OR process == "syspolicyd" OR process == "CoreServicesUIAgent" OR process == "lsd" OR process == "kernel") AND (eventMessage CONTAINS[c] "kimetoku" OR eventMessage CONTAINS[c] "きめとく")' > "$OUT/try-$name-log.txt" 2>&1
  log show --last 45s --style compact --predicate 'process == "kimetoku"' > "$OUT/try-$name-app.txt" 2>&1
  sleep 1
}

marked=$(mktemp -d)/きめとく.app
ditto "$FROM" "$marked"
xattr -r -w com.apple.quarantine "0083;$(printf %x "$(date +%s)");Safari;$(uuidgen)" "$marked"

mkdir -p "$HOME/Applications" "$HOME/Desktop"
ditto --noqtn "$marked" "$HOME/Desktop/きめとく.app"
try desktop "$HOME/Desktop/きめとく.app"
try desktop-again "$HOME/Desktop/きめとく.app"
rm -rf "$HOME/Desktop/きめとく.app"
ditto --noqtn "$marked" /Applications/きめとく.app
try applications /Applications/きめとく.app
try applications-again /Applications/きめとく.app
rm -rf /Applications/きめとく.app
ditto "$FROM" "$HOME/Applications/きめとく.app"
try home-applications "$HOME/Applications/きめとく.app"
rm -rf "$HOME/Applications/きめとく.app"
