#!/bin/bash
# 調べ物：時間になっても、通知が画面に出ないときがあるのはなぜか（調べ終わったら消す）。
# 疑い：ちょうどそのとき画面を写していると、Mac が「画面を見せているところ」とみて、通知を出さない。写すときと写さないときを、交互に試す。
# 使い方：bash checks/probe-notice.sh きめとく.app（使わない） 出す所
set -u
OUT=$2
HERE=$(cd "$(dirname "$0")" && pwd)
CENTER=com.apple.notificationcenterui
TOOLS=$(mktemp -d)
T=$TOOLS/touch
APP=/Applications/Probe.app
COUNT=24
GAP=15
mkdir -p "$OUT"
: > "$OUT/results.txt"
say() { echo "$1" | tee -a "$OUT/results.txt"; }
# 決めた時刻まで待つ。
until_time() { perl -MTime::HiRes=time,sleep -e 'my $w = $ARGV[0] + $ARGV[1] - time; sleep $w if $w > 0' "$1" "$2"; }

pkill -f 'screencapture -x -t jpg' # japanese.sh の、10秒ごとの写真を止める
xcrun swiftc -O -swift-version 5 "$HERE/touch.swift" -o "$T" || exit 1
mkdir -p "$APP/Contents/MacOS"
xcrun swiftc -O -swift-version 5 "$HERE/probe-notice.swift" -o "$APP/Contents/MacOS/probe" || exit 1
cat > "$APP/Contents/Info.plist" << 'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>CFBundleIdentifier</key>
	<string>app.netlify.kimetoku.probe</string>
	<key>CFBundleExecutable</key>
	<string>probe</string>
	<key>CFBundleName</key>
	<string>Probe</string>
	<key>CFBundlePackageType</key>
	<string>APPL</string>
	<key>CFBundleShortVersionString</key>
	<string>1.0</string>
	<key>CFBundleVersion</key>
	<string>1</string>
</dict>
</plist>
PLIST
codesign --force --sign - "$APP"
open "$APP" --args "$TOOLS" "$COUNT" "$GAP"
for _ in $(seq 30); do
  [ ! -s "$TOOLS/first" ] || break
  APP=$CENTER "$T" act 許可 > /dev/null 2>&1
  sleep 1
done
[ -s "$TOOLS/first" ] || { say "NG  通知の許しがもらえない"; screencapture -x "$OUT/probe-refused.png"; exit 1; }
first=$(cat "$TOOLS/first")

shown=(0 0 0)
tried=(0 0 0)
names=("写さない" "1秒前から3秒後まで、続けて写す" "1秒後に、1回写す")
for n in $(seq 0 $((COUNT - 1))); do
  due=$(perl -e 'printf "%.2f", $ARGV[0] + $ARGV[1] * $ARGV[2]' "$first" "$n" "$GAP")
  kind=$((n % 3))
  until_time "$due" -4
  APP=$CENTER "$T" wait "知らせ${n}です" 13 > "$TOOLS/seen" 2>&1 &
  waiting=$!
  case $kind in
    1)
      until_time "$due" -1
      while perl -MTime::HiRes=time -e 'exit(time < $ARGV[0] + 3 ? 0 : 1)' "$due"; do screencapture -x -t jpg "$OUT/probe-$n.jpg"; done
      ;;
    2)
      until_time "$due" 1
      screencapture -x -t jpg "$OUT/probe-$n.jpg"
      ;;
  esac
  tried[$kind]=$((tried[kind] + 1))
  if wait $waiting; then
    shown[$kind]=$((shown[kind] + 1))
    say "出た    ${n}（${names[kind]}）"
  else
    say "出ない  ${n}（${names[kind]}）：$(cat "$TOOLS/seen")"
  fi
done
for kind in 0 1 2; do say "${names[kind]}：${tried[kind]}回のうち、${shown[kind]}回出た"; done
cp "$TOOLS/asked" "$OUT/probe-asked.txt" 2> /dev/null
say "はじめの時刻：$first"
sudo log show --last 9m --info --style compact --predicate 'process == "usernoted" OR process == "NotificationCenter" OR process == "donotdisturbd"' 2> /dev/null | gzip > "$OUT/notice-log.txt.gz"
pkill -x probe
exit 0
