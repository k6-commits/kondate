#!/bin/bash
# 調べ物：macOS 27 で、マウスで押しても効かなくなったのはなぜか（調べ終わったら消す）。
# アプリの中に、様子を書き出す道具（probe-inside.m）を入れて、walk.sh と同じことをする。書き出した物（inside.txt）と、手順の時刻（steps.txt）を見くらべる。
# 使い方：bash checks/probe-inside.sh きめとく.app 出す所
set -u
APP_PATH=$1
OUT=$2
HERE=$(cd "$(dirname "$0")" && pwd)
KIT=$(mktemp -d)
mkdir -p "$OUT"

xcrun clang -dynamiclib -fobjc-arc -O1 -mmacosx-version-min=13.3 -arch arm64 -arch x86_64 -framework AppKit -framework WebKit \
  "$HERE/probe-inside.m" -o "$KIT/inside.dylib" || exit 1
codesign --force --sign - "$KIT/inside.dylib"
# ほかの部品を入れられるように、Hardened Runtime なしで署名し直す（アプリの中身は、渡した物と同じ）。
codesign --force --sign - "$APP_PATH" || exit 1
rm -f /tmp/kimetoku-inside.txt /tmp/kimetoku-features.txt
sudo log config --mode "level:debug" --subsystem com.apple.WebKit

export INSIDE=$KIT/inside.dylib
open() { command open --env "DYLD_INSERT_LIBRARIES=$INSIDE" "$@"; }
export -f open
# 道具が、アプリの中に入るか（入らなければ、アプリの説明書き（Info.plist）に書いて、もう一度）。
open "$APP_PATH"
for _ in 1 2 3 4 5 6 7 8 9 10; do [ -s /tmp/kimetoku-inside.txt ] && break; sleep 1; done
pkill -x kimetoku
sleep 2
if [ ! -s /tmp/kimetoku-inside.txt ]; then
  echo "    道具が入らないので、別の入れ方にする" | tee -a "$OUT/steps.txt"
  plutil -insert LSEnvironment -json "{\"DYLD_INSERT_LIBRARIES\":\"$INSIDE\"}" "$APP_PATH/Contents/Info.plist"
  codesign --force --sign - "$APP_PATH"
  /System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$APP_PATH"
  open() { command open "$@"; }
  export -f open
fi
bash "$HERE/walk.sh" "$APP_PATH" "$OUT" 2>&1 | while IFS= read -r line; do echo "$(date +%H:%M:%S) $line"; done >> "$OUT/steps.txt"

cp /tmp/kimetoku-inside.txt "$OUT/inside.txt" || echo "--  道具が、アプリの中に入っていない" | tee -a "$OUT/results.txt"
cp /tmp/kimetoku-features.txt "$OUT/features.txt"
sudo log show --last 30m --info --debug --style compact --predicate 'process == "kimetoku"' 2> /dev/null | gzip > "$OUT/debug-log.txt.gz"
exit 0
